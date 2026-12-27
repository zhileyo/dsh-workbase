import type { Context } from '@deepseek-ai/cordis';
import { createHash } from 'node:crypto';
import { lstat, readdir, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { WorkbaseError } from '../shared/model.js';
import type { DiagnosticRepairResult, ResidueCandidate } from '../shared/diagnostics.js';
import { isDeepStrictEqual } from 'node:util';
import { sessionStorageDirectory } from './session-paths.js';
import { collectResidueGroups } from './workspace-residue.js';

import { optionalService,
  type MaintenancePersistence as Persistence, type MaintenanceRegistry as Registry,
  type ProjectionCacheRow, type SessionDataLike, type SessionHeader as Header,
  type SessionProjectionCacheLike as ProjectionCache, type SessionProjectionsLike as Projections,
  type SessionRow as Row, type SessionsStore as Sessions } from './host-contract.js';
export { sessionStorageDirectory } from './session-paths.js';
export interface DeleteOptions {
  expectedIdentity?: string;
  coldOnly?: boolean;
  /** 允许删除「已加载但空闲」的会话：先 flush 再驱逐，仍拒绝有活动的会话。 */
  evict?: boolean;
  validate?(stage?: { evicted: boolean }): Promise<boolean>;
  authorize?(target: DeleteTarget): Promise<void>;
}
export interface DeleteTarget { sessionId: string; path?: string; identity: string }
export const sessionIdentity = (h: Header) => JSON.stringify([h.version, h.createdAt, h.cwd ?? null, h.isSeeded]);

async function safeDirectory(directory: string, levels = 2) {
  let target = directory;
  for (let level = 0; level < levels; level++, target = path.dirname(target)) {
    try {
      const entry = await lstat(target);
      if (entry.isSymbolicLink() || !entry.isDirectory())
        throw new WorkbaseError('unsafe-storage', '会话存储目录含符号链接或布局异常，已停止清理');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

/** 0.4.0 优先走官方 workspaceRegistry.deleteSession；旧宿主保留私有维护适配。 */
export function createSessionMaintenance(ctx: Context) {
  const get = <T>(name: string) => optionalService<T>(ctx, name);
  const registry = () => ctx.workspaceRegistry as unknown as Registry;
  const unsupported = () => new WorkbaseError('unsupported', '宿主缺少会话维护所需的底层能力，请更新宿主');
  const supportsQueue = () => typeof registry()?.enqueueOperation === 'function';
  const officialDeleteAvailable = () => {
    const p = get<Persistence>('sessionPersistence'), s = get<Sessions>('sessions');
    if (typeof registry()?.deleteSession !== 'function'
      || typeof p?.list !== 'function' || typeof p?.stat !== 'function'
      || typeof s?.list !== 'function' || typeof s?.get !== 'function'
      || typeof ctx.waterfall !== 'function') return false;
    if (typeof p.capabilities === 'function') {
      try { if (p.capabilities().delete === false) return false; } catch { return false; }
    }
    return true;
  };
  const supportsLegacyDelete = () => {
    const r = registry(), p = get<Persistence>('sessionPersistence'), s = get<Sessions>('sessions');
    const root = p?.root ?? p?.config?.root;
    const available = supportsQueue() && !!r?.headers && !!r.entities && !!r.sessionPaths
      && typeof r.requireState === 'function' && typeof r.setState === 'function'
      && typeof r.requireTable === 'function' && typeof p?.list === 'function'
      && typeof root === 'string' && path.isAbsolute(root)
      && typeof p.locate === 'function' && typeof p.stat === 'function'
      && typeof s?.get === 'function' && typeof s.list === 'function'
      && typeof s.flush === 'function' && typeof s.liveEntryFor === 'function'
      && typeof s.detachEntered === 'function' && typeof p.flush === 'function'
      && typeof ctx.waterfall === 'function';
    if (!available) return false;
    try {
      const table = r.requireTable();
      return typeof table.get === 'function' && typeof table.update === 'function';
    } catch { return false; }
  };
  const supportsDelete = () => officialDeleteAvailable() || supportsLegacyDelete();
  const supportsCache = () => {
    const p = get<Persistence>('sessionPersistence'), s = get<Sessions>('sessions');
    const cache = get<ProjectionCache>('sessionProjectionCache'), data = get<SessionDataLike>('sessionData');
    const projections = get<Projections>('sessionProjections');
    return (officialDeleteAvailable() || supportsQueue()) && !!p && typeof p.stat === 'function'
      && typeof cache?.write === 'function' && typeof cache?.checkpointRowsForHeader === 'function'
      && typeof data?.open === 'function' && typeof projections?.getProjectionsFromCache === 'function'
      && typeof s?.get === 'function' && typeof ctx.waterfall === 'function';
  };
  const supportsResidue = () => {
    const p = get<Persistence>('sessionPersistence'), s = get<Sessions>('sessions');
    return supportsDelete() && !!p && typeof p.list === 'function'
      && !!s && typeof s.list === 'function' && typeof ctx.waterfall === 'function';
  };
  const capabilities = () => ({
    cache: supportsCache(),
    orphan: supportsDelete(), empty: supportsDelete(), residue: supportsResidue(),
  });
  let localTail: Promise<unknown> = Promise.resolve();
  const serialized = <T>(operation: () => Promise<T>): Promise<T> => {
    const run = localTail.then(operation, operation);
    localTail = run.then(() => undefined, () => undefined);
    return run;
  };
  const exclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    // 官方 deleteSession 内部会进入注册表写队列，不能再被 enqueueOperation 包住，否则死锁。
    if (officialDeleteAvailable() && !supportsLegacyDelete()) return serialized(operation);
    if (supportsQueue()) return registry().enqueueOperation(operation);
    if (officialDeleteAvailable()) return serialized(operation);
    return Promise.reject(unsupported());
  };
  const readRow = async (id: string) => {
    const p = get<Persistence>('sessionPersistence');
    if (!p) throw unsupported();
    const row = typeof p.stat === 'function' ? await p.stat(id) : (await p.list()).find(row => row.header.id === id);
    return row && structuredClone(row);
  };
  // `s.get()` 只说明会话已加载进内存（当前打开的工作区全都在里面），不代表正在使用；
  // `evictLoaded` 走 deleteCore 的 flush→detachEntered 驱逐路径，活动的会话仍由水位判断拒绝。
  // 三种用法：requireCold=false 只看活动水位；requireCold=true 要求会话未加载；
  // requireCold=true 且 evictLoaded=true 允许「已加载但空闲」，由调用方先 flush 再驱逐。
  const inactive = async (id: string, requireCold: boolean, evictLoaded = false) => {
    const s = get<Sessions>('sessions');
    if (!s || typeof ctx.waterfall !== 'function') throw unsupported();
    if (requireCold && !evictLoaded && s.get(id) !== undefined) return false;
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId: id as never }, () => Promise.resolve([]));
    // 第三个析取项只在「水位判定期间会话又被加载」的竞态窗口里起作用，不能省。
    return activity.length === 0 && (!requireCold || evictLoaded || s.get(id) === undefined);
  };
  // 已加载但没在跑的会话可以先 flush 再驱逐，重建缓存才能读到日志；
  // 真正在跑的会话仍由水位判断拒绝，不在这里放行。
  /** 驱逐时序只留一份：flush → 复查活动与身份 → detachEntered → p.flush → 复查已卸载。
   * 失败原因返回给调用方翻译成具体文案，能力缺失仍就地抛出。 */
  const evictLoadedSession = async (id: string, live: NonNullable<ReturnType<Sessions['get']>>,
    options: { precheck: boolean }): Promise<'busy' | 'changed' | 'unreleased' | null> => {
    const s = get<Sessions>('sessions')!, p = get<Persistence>('sessionPersistence')!;
    if (!s.flush || !s.liveEntryFor || !s.detachEntered || !p.flush) throw unsupported();
    if (options.precheck && !await inactive(id, false)) return 'busy';
    await s.flush(live);
    if (!await inactive(id, false) || s.get(id) !== live) return 'changed';
    s.detachEntered(s.liveEntryFor(live));
    await p.flush();
    // 0.4.0 的 session/disposed 监听器异步 writer.close()，flushAll 不会等待 closeCompletion；
    // 紧接着 reserveDeletion.claimWrite 会看到仍在关闭中的 writer 并报 active write handle。
    // 只读 open 会先等待 closeCompletion，再打开并关闭一个只读句柄，确认写入句柄已释放。
    if (typeof p.open === 'function') {
      try {
        const reader = await p.open(id, 'read');
        await reader.close?.();
      } catch { /* 日志缺失或旧宿主无 open 时交由后续删除判定。 */ }
    }
    return s.get(id) === undefined ? null : 'unreleased';
  };
  const sameRow = (a: Row, b: Row) => sessionIdentity(a.header) === sessionIdentity(b.header)
    && a.revision === b.revision && a.header.origin === b.header.origin && a.header.parentSession === b.header.parentSession;
  const sameHeader = (a: Row, b: Row) => sessionIdentity(a.header) === sessionIdentity(b.header)
    && a.header.origin === b.header.origin && a.header.parentSession === b.header.parentSession;
  const removeProjectionCache = async (id: string) => {
    const cache = get<ProjectionCache>('sessionProjectionCache');
    if (!cache) return;
    try {
      if (typeof cache.delete === 'function') { await cache.delete(id); return; }
      const table = cache.requireTable?.();
      if (table && typeof table.delete === 'function') await table.delete(id);
    } catch (error) {
      ctx.logger?.warn?.(`workbase: 会话投影缓存清理失败：${String(error)}`);
    }
  };
  const removeAccounts = async (id: string) => {
    const r = registry(), table = r.requireTable(), state = r.requireState();
    for (const workspaceId of state.workspaceIds) {
      if (!table.get(workspaceId)?.sessionIds.includes(id)) continue;
      const record = await table.update(workspaceId, row => ({
        ...row, sessionIds: row.sessionIds.filter(value => value !== id), updatedAt: new Date().toISOString(),
      }));
      const entity = r.entities.get(workspaceId);
      if (entity) entity.record = record;
    }
    await r.setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter(value => value !== id),
      ...(state.pinnedSessionIds ? { pinnedSessionIds: state.pinnedSessionIds.filter(value => value !== id) } : {}) });
    await removeProjectionCache(id);
    r.headers.delete(id); r.sessionPaths?.delete(id);
    r.invalidSessionPaths?.delete(id); r.missingSessionPaths?.delete(id);
    try { ctx.emit('api-session/removed', id as never); }
    catch (error) { ctx.logger?.warn(`workbase: 会话删除通知失败：${String(error)}`); }
  };
  /** 0.4.0 官方删除：先完成工作台自己的全集合授权、冷态与身份复核，再交给 workspaceRegistry.deleteSession。 */
  const deleteOfficial = async (id: string, options: DeleteOptions): Promise<boolean> => {
    const p = get<Persistence>('sessionPersistence')!, s = get<Sessions>('sessions')!, r = registry();
    const byId = new Map((await p.list()).map(row => [row.header.id, structuredClone(row)]));
    for (const live of s.list()) if (!byId.has(live.id)) byId.set(live.id, { header: live.header });
    if (!byId.has(id)) {
      const stored = await p.stat(id);
      if (stored) byId.set(id, structuredClone(stored));
    }
    const root = byId.get(id);
    if (!root) throw new WorkbaseError('not-found', '会话已不存在，请刷新列表');
    if (options.expectedIdentity !== undefined && sessionIdentity(root.header) !== options.expectedIdentity)
      throw new WorkbaseError('conflict', '删除回执的会话生命周期已变化，请核对后重试');
    const ordered: Row[] = [], seen = new Set<string>();
    const collect = (row: Row) => {
      if (seen.has(row.header.id)) throw new WorkbaseError('invalid-lineage', '会话父子关系存在循环，已停止删除');
      seen.add(row.header.id);
      for (const child of byId.values())
        if ((child.header.origin === 'subagent' || child.header.origin === 'side')
          && child.header.parentSession === row.header.id) collect(child);
      ordered.push(row);
    };
    collect(root);
    // 全集合授权先于驱逐和物理删除，不能删了一部分才发现归档后代。
    for (const row of ordered) await options.authorize?.({
      sessionId: row.header.id, path: row.header.cwd, identity: sessionIdentity(row.header),
    });
    for (const row of ordered) {
      if (!await inactive(row.header.id, !!options.coldOnly, !!options.evict)) {
        if (options.coldOnly) return false;
        throw new WorkbaseError('running', '会话或子 Agent 正在使用，请先停止再永久删除');
      }
    }
    if (options.validate && !await options.validate({ evicted: false })) return false;
    let evicted = false;
    for (const row of ordered) {
      const live = s.get(row.header.id);
      if (!live) continue;
      const failure = await evictLoadedSession(row.header.id, live, { precheck: false });
      if (failure === 'changed') throw new WorkbaseError('running', '会话状态已变化，已停止删除');
      if (failure === 'unreleased') throw new WorkbaseError('running', '会话未能释放，已停止删除');
      evicted = true;
    }
    if (options.validate && !await options.validate({ evicted })) return false;
    for (const row of ordered) {
      const current = await readRow(row.header.id);
      if (current && !sameHeader(row, current)) return false;
      if (!await inactive(row.header.id, true)) return false;
    }
    let deleted: readonly string[];
    try {
      deleted = await r.deleteSession!(id as never);
    } catch (error) {
      const text = error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message : String(error);
      if (/already owned by an active write handle|SESSION_ALREADY_OWNED/i.test(text))
        throw new WorkbaseError('running', '会话正被其他窗口或进程占用，请关闭该会话后重试');
      throw error;
    }
    const removed = deleted.length ? deleted : ordered.map(row => row.header.id);
    for (const sessionId of removed) {
      await removeProjectionCache(sessionId);
      try { ctx.emit('api-session/removed', sessionId as never); }
      catch (error) { ctx.logger?.warn?.(`workbase: 会话删除通知失败：${String(error)}`); }
    }
    return true;
  };
  const deleteCore = async (id: string, options: DeleteOptions): Promise<boolean> => {
    if (officialDeleteAvailable()) return deleteOfficial(id, options);
    return deleteLegacy(id, options);
  };
  const deleteLegacy = async (id: string, options: DeleteOptions): Promise<boolean> => {
    const p = get<Persistence>('sessionPersistence')!, s = get<Sessions>('sessions')!;
    const byId = new Map((await p.list()).map(row => [row.header.id, structuredClone(row)]));
    for (const live of s.list()) if (!byId.has(live.id)) byId.set(live.id, { header: live.header });
    const indexed = registry().headers.get(id);
    if (!byId.has(id) && indexed) byId.set(id, { header: indexed });
    if (!byId.has(id)) throw new WorkbaseError('not-found', '会话已不存在，请刷新列表');
    if (options.expectedIdentity !== undefined && sessionIdentity(byId.get(id)!.header) !== options.expectedIdentity)
      throw new WorkbaseError('conflict', '删除回执的会话生命周期已变化，请核对后重试');
    const ordered: Row[] = [], seen = new Set<string>();
    const collect = (row: Row) => {
      if (seen.has(row.header.id)) throw new WorkbaseError('invalid-lineage', '会话父子关系存在循环，已停止删除');
      seen.add(row.header.id);
      for (const child of byId.values())
        if (child.header.origin === 'subagent' && child.header.parentSession === row.header.id) collect(child);
      ordered.push(row);
    };
    collect(byId.get(id)!);
    // 全集合授权先于 flush、驱逐、缓存和日志删除，不能删了一部分才发现归档后代。
    for (const row of ordered) await options.authorize?.({
      sessionId: row.header.id, path: row.header.cwd, identity: sessionIdentity(row.header),
    });
    const targets = new Map<string, string>();
    const evicted = new Set<string>();
    for (const row of ordered) {
      if (!await inactive(row.header.id, !!options.coldOnly, !!options.evict)) {
        if (options.coldOnly) return false;
        throw new WorkbaseError('running', '会话或子 Agent 正在使用，请先停止再永久删除');
      }
      const location = p.locate(row.header);
      const directory = location && sessionStorageDirectory(p, row.header, location);
      if (!directory) throw new WorkbaseError('unsupported-storage', '无法确认会话日志目录归属，已停止删除');
      await safeDirectory(directory, 3);
      targets.set(row.header.id, directory);
    }
    if (options.validate && !await options.validate()) return false;
    // 提交前再复查一次全集合的身份与冷态：此时还没有任何物理副作用，失败可以整体按「跳过」处理。
    for (const row of ordered) {
      const sessionId = row.header.id, live = s.get(sessionId);
      if (live && sessionIdentity(live.header) !== sessionIdentity(row.header)) return false;
      const current = await readRow(sessionId);
      if (current && !sameRow(row, current)) return false;
      if (!await inactive(sessionId, !!options.coldOnly, !!options.evict)) {
        if (options.coldOnly) return false;
        throw new WorkbaseError('running', '会话状态已变化，已停止删除');
      }
    }
    const committed: string[] = [];
    // 已物理删除的会话无法回滚：此后再有变化只能如实报出已完成的部分，不能谎称整体跳过。
    const stop = (sessionId: string): false => {
      if (committed.length === 0) return false;
      throw new WorkbaseError('delete-partial',
        `已删除 ${committed.join('、')}，${sessionId} 在删除过程中发生变化，请重新检测后重试`);
    };
    for (const row of ordered) {
      const sessionId = row.header.id, live = s.get(sessionId);
      if (live) {
        // 共用的驱逐时序；失败原因在这里翻译成阻断文案。
        const failure = await evictLoadedSession(sessionId, live, { precheck: false });
        if (failure === 'changed') throw new WorkbaseError('running', '会话状态已变化，已停止删除');
        if (failure === 'unreleased') throw new WorkbaseError('running', '会话未能释放，已停止删除');
        evicted.add(sessionId);
      }
      const current = await readRow(sessionId);
      if (current && !sameRow(row, current)) return stop(sessionId);
      await safeDirectory(targets.get(sessionId)!, 3);
      const spill = get<{ root?: string }>('spillStore');
      let spillDirectory: string | undefined;
      if (spill?.root) {
        if (!path.isAbsolute(spill.root)) throw new WorkbaseError('unsafe-storage', '溢出缓存根目录不是绝对路径');
        spillDirectory = path.join(spill.root, `session-${createHash('sha256').update(sessionId).digest('hex').slice(0, 12)}`);
        await safeDirectory(spillDirectory);
      }
      if (!await inactive(sessionId, true) || options.validate && !await options.validate({ evicted: evicted.has(sessionId) })) return stop(sessionId);
      await options.authorize?.({ sessionId, path: row.header.cwd, identity: sessionIdentity(row.header) });
      const finalRow = await readRow(sessionId);
      if (finalRow && !sameRow(current ?? row, finalRow) || !await inactive(sessionId, true)) return stop(sessionId);
      await rm(targets.get(sessionId)!, { recursive: true, force: true });
      if (await p.stat(sessionId) !== undefined)
        throw new WorkbaseError('delete-unconfirmed', '日志删除未能确认，列表记录保留以便重试');
      if (spillDirectory) await rm(spillDirectory, { recursive: true, force: true });
      await removeAccounts(sessionId);
      committed.push(sessionId);
    }
    return true;
  };
  return {
    capabilities, exclusive,
    async deletionIdentity(id: string) {
      return exclusive(async () => {
        const row = await readRow(id);
        const header = row?.header ?? get<Sessions>('sessions')?.get(id)?.header;
        return header && sessionIdentity(header);
      });
    },
    async deleteSession(id: string, options: DeleteOptions = {}) {
      if (!supportsDelete()) throw unsupported();
      return exclusive(() => deleteCore(id, options));
    },
    async deleteWithinQueue(id: string, options: DeleteOptions) {
      if (!supportsDelete()) throw unsupported();
      return deleteCore(id, options);
    },
    /** 在队列内清理未关联目录残留：只删 DSH 会话日志、索引和缓存，永不删除本地目录。 */
    async cleanResiduesWithinQueue(candidates: ResidueCandidate[], options: { authorize?(target: DeleteTarget): Promise<void> } = {})
      : Promise<DiagnosticRepairResult> {
      if (!supportsResidue()) throw unsupported();
      const p = get<Persistence>('sessionPersistence')!;
      const scan = await collectResidueGroups(ctx);
      const result: DiagnosticRepairResult = { succeeded: [], skipped: [], failures: [], removedSessionIds: [] };
      const seenKeys = new Set<string>();
      const unique = [...new Map(candidates.map(item => [item.cwd, item])).values()];
      const sessionExists = async (id: string) => {
        const row = await readRow(id);
        return row !== undefined || registry().headers?.has(id) === true || !!get<Sessions>('sessions')?.get(id);
      };
      for (const candidate of unique) {
        let group = scan.groups.find(item => item.cwd === candidate.cwd);
        if (!group) {
          const info = await scan.resolvePath(candidate.cwd);
          group = scan.groups.find(item => item.key === info.canonicalKey || item.lexicalKey === info.lexicalKey);
        }
        if (!group || group.witness !== candidate.witness || seenKeys.has(group.key)) {
          result.skipped.push(candidate.cwd);
          continue;
        }
        seenKeys.add(group.key);
        if (group.hasActive) {
          result.failures.push({ sessionId: candidate.cwd,
            message: `目录下存在 ${group.activeCount} 个活动会话，已停止清理` });
          continue;
        }
        const bucketDirs = new Set<string>();
        for (const header of group.headers) {
          try {
            const location = typeof p.locate === 'function' ? p.locate(header) : undefined;
            if (location && typeof location.path === 'string') {
              const directory = sessionStorageDirectory(p, header, location);
              if (directory) {
                const bucket = path.dirname(directory), name = path.basename(bucket);
                if (name.startsWith('--') && name.endsWith('--')) bucketDirs.add(bucket);
              }
            }
          } catch { /* 仅用于清理空项目桶，定位失败不影响删除。 */ }
        }
        const ordered = [...group.headers].sort((a, b) => Number(a.origin === 'subagent') - Number(b.origin === 'subagent'));
        let groupFailed = false;
        for (const header of ordered) {
          try {
            if (!await sessionExists(header.id)) continue;
            const deleted = await deleteCore(header.id, {
              expectedIdentity: sessionIdentity(header), coldOnly: true, evict: true, authorize: options.authorize,
            });
            if (!deleted) {
              result.failures.push({ sessionId: candidate.cwd, message: `会话 ${header.id} 状态已变化，已停止清理` });
              groupFailed = true;
              break;
            }
          } catch (error) {
            const message = (error instanceof Error ? error.message : String(error)).slice(0, 400);
            result.failures.push({ sessionId: candidate.cwd, message });
            groupFailed = true;
            break;
          }
        }
        if (!groupFailed) {
          for (const bucket of bucketDirs) {
            try { if ((await readdir(bucket)).length === 0) await rmdir(bucket); } catch { /* 保留非空桶。 */ }
          }
          result.succeeded.push(candidate.cwd);
        }
        for (const header of group.headers) {
          try {
            if (!await sessionExists(header.id) && !result.removedSessionIds?.includes(header.id))
              result.removedSessionIds?.push(header.id);
          } catch { /* 无法确认是否已删时由重新检测核对。 */ }
        }
      }
      if (!result.removedSessionIds?.length) delete result.removedSessionIds;
      return result;
    },
    /** 仅重建普通冷会话缺失的官方列表缓存；复用官方缓存 write 写入链并回读确认。 */
    async rebuildWithinQueue(id: string, identity: string) {
      if (!supportsCache()) throw unsupported();
      const p = get<Persistence>('sessionPersistence')!, s = get<Sessions>('sessions')!;
      const cache = get<ProjectionCache>('sessionProjectionCache')!;
      const data = get<SessionDataLike>('sessionData')!;
      const projections = get<Projections>('sessionProjections')!;
      const cacheEligible = async (header: Header) => {
        if ((header.origin !== undefined && header.origin !== 'rewind') || header.id.startsWith('im:')) return false;
        if (s.get(header.id) !== undefined) return false;
        const activity = await ctx.waterfall('workspace/session-activity', { sessionId: header.id as never }, () => Promise.resolve([]));
        return activity.length === 0 && s.get(header.id) === undefined;
      };
      const readSnapshot = (header: Header) => {
        try {
          const snapshot = projections.getProjectionsFromCache(header);
          if (snapshot !== undefined) return snapshot;
        } catch { /* 回退官方缓存表读取。 */ }
        const rows = cache.checkpointRowsForHeader!(header);
        if (!rows) return undefined;
        let asOfSeq = -1;
        const values: Record<string, unknown> = {};
        for (const [key, row] of Object.entries(rows)) {
          if (typeof row.seq === 'number' && row.seq > asOfSeq) asOfSeq = row.seq;
          values[key] = row.val;
        }
        return { asOfSeq, values };
      };
      const row = await readRow(id);
      if (!row || sessionIdentity(row.header) !== identity || !await cacheEligible(row.header)) return false;
      if (Object.hasOwn(readSnapshot(row.header)?.values ?? {}, 'title')) return false;
      const opened = await data.open(id, { mode: 'read' });
      let confirmed = false;
      try {
        const header = opened.header;
        if (!header || typeof opened.inheritedEventCount !== 'number' || typeof opened.getStates !== 'function')
          throw unsupported();
        if (sessionIdentity(header) !== identity) return false;
        const snapshot = opened.getStates();
        if (!snapshot?.states || !snapshot.meta) throw unsupported();
        const expected: Record<string, { ver: number; val: unknown }> = {};
        for (const [key, info] of Object.entries(snapshot.meta)) {
          if (typeof info?.stateVersion !== 'number' || !Object.hasOwn(snapshot.states, key)) continue;
          expected[key] = { ver: info.stateVersion, val: snapshot.states[key] };
        }
        const current = await readRow(id);
        if (!current || sessionIdentity(current.header) !== identity || !await cacheEligible(current.header)
            || Object.hasOwn(readSnapshot(current.header)?.values ?? {}, 'title')) return false;
        let settled = false, failed = false, failure: unknown;
        const write = Promise.resolve(cache.write!({
          id, header, inheritedEventCount: opened.inheritedEventCount, readonlyView: () => opened,
        })).then(() => { settled = true; }, error => { settled = true; failed = true; failure = error; });
        for (let attempt = 0; attempt < 100; attempt++) {
          if (!settled) await Promise.race([write, new Promise(resolve => setTimeout(resolve, 20))]);
          if (settled) {
            if (failed) throw failure;
            const rows: Record<string, ProjectionCacheRow> | undefined = cache.checkpointRowsForHeader!(header);
            const matches = rows !== undefined && Object.entries(expected).every(([key, item]) => {
              const actual = rows[key];
              return actual !== undefined && actual.ver === item.ver && isDeepStrictEqual(actual.val, item.val);
            });
            if (matches && Object.hasOwn(readSnapshot(header)?.values ?? {}, 'title')) { confirmed = true; break; }
            if (attempt + 1 < 100) await new Promise(resolve => setTimeout(resolve, 20));
          }
        }
      } finally {
        const close = (opened as { close?: () => Promise<void> }).close;
        if (typeof close === 'function') await close.call(opened);
      }
      if (!confirmed) throw new WorkbaseError('cache-unconfirmed', '列表缓存持久化未能确认，请重新检测后重试');
      const finalRow = await readRow(id);
      if (!finalRow || sessionIdentity(finalRow.header) !== identity || !await cacheEligible(finalRow.header)) return false;
      return true;
    },
  };
}
