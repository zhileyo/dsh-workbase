import type { Context } from '@deepseek-ai/cordis';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { WorkbaseError } from '../shared/model.js';
import { optionalService, type SessionDataLike, type SessionProjectionCacheLike, type SessionProjectionsLike } from './host-contract.js';
import { diagnosticRepairResult, type DiagnosticCandidate, type DiagnosticRepairResult,
  type HostDiagnosis, type HostDiagnosticIssue, type ResidueCandidate, type ResidueGroupSummary } from '../shared/diagnostics.js';
import { createSessionMaintenance, type DeleteTarget } from './session-maintenance.js';
import { collectResidueGroups } from './workspace-residue.js';

// 不绑定某个 JSONL 后端或缓存插件版本；兼容边界只接受检测实际用到的能力。
const headerSchema = z.object({
  id: z.string().min(1), version: z.number(), createdAt: z.number(), isSeeded: z.boolean(),
  cwd: z.string().optional(), origin: z.string().optional(), parentSession: z.string().optional(),
}).passthrough();
type Header = z.infer<typeof headerSchema>;
const storedSchema = z.array(z.object({ header: headerSchema, sizeBytes: z.number().nonnegative().optional(),
  revision: z.string().optional(), eventCount: z.number().int().nonnegative().optional() }));
const emptyMetadata = z.object({ blank: z.boolean(), lastPromptAt: z.number().nullable() });
interface Persistence {
  list(): Promise<unknown>;
  stat?(id: string): Promise<unknown>;
  findLog?(id: string): Promise<unknown>;
  root?: string; config?: { root?: string };
}
interface Sessions { get(id: string): unknown; list(): { id: string }[] }
/** 宿主 `sessionController.list()` 的条目；官方用它同时给出空会话与运行状态。 */
interface ControllerItem { sessionId?: unknown; blank?: unknown; running?: unknown; updatedAt?: unknown }
interface Controller { list(query: object, signal: AbortSignal): Promise<{ items?: ControllerItem[] }> }
interface BlankState { blank: boolean; running: boolean; updatedAt: number | null }
const identity = (h: Header) => JSON.stringify([h.version, h.createdAt, h.cwd ?? null, h.isSeeded]);
const detail = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 500);
const segment = (id: string) => id === '.' ? '~002E' : id === '..' ? '~002E~002E'
  : id.replace(/[^A-Za-z0-9._-]/g, ch => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
async function exists(target: string) {
  try { await stat(target); return true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** 检测只读头部与官方投影；缓存缺失的冷会话为复核空会话状态按官方 sessionData 只读打开折叠日志。修复在工作台自己的维护模块中复查候选并持久化。 */
export function createDiagnostics(ctx: Context, maintenance = createSessionMaintenance(ctx)) {
  const get = <T>(name: string) => optionalService<T>(ctx, name);
  // 旧 `sessions` 服务是「已加载会话的内存缓存」，含当前打开工作区的全部会话；
  // 只有宿主会话控制器的 `running` 才代表正在使用，空会话判定以它为准。
  const blankIndex = async (signal: AbortSignal): Promise<Map<string, BlankState> | undefined> => {
    const service = (ctx as unknown as { sessionController?: Partial<Controller> }).sessionController;
    if (!service || typeof service.list !== 'function') return undefined;
    const listed = await service.list({}, signal);
    signal.throwIfAborted();
    if (!Array.isArray(listed?.items))
      throw new WorkbaseError('diagnostic-incomplete', '宿主空会话列表结果不完整，已停止修复');
    const index = new Map<string, BlankState>();
    for (const item of listed.items) {
      if (typeof item?.sessionId !== 'string')
        throw new WorkbaseError('diagnostic-incomplete', '宿主空会话列表条目无效，已停止修复');
      index.set(item.sessionId, { blank: item.blank === true, running: item.running === true,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : null });
    }
    return index;
  };
  /** 与官方归档插件同口径读取零 I/O 列表缓存；旧缓存服务仅作回退。 */
  const readCachedProjections = (h: Header, keys?: readonly string[]) => {
    const projections = get<SessionProjectionsLike>('sessionProjections');
    if (typeof projections?.getProjectionsFromCache === 'function') {
      try {
        const snapshot = projections.getProjectionsFromCache(h, keys);
        if (snapshot !== undefined) return snapshot;
      } catch { /* 回退到官方缓存表读取。 */ }
    }
    const cache = get<SessionProjectionCacheLike>('sessionProjectionCache');
    if (typeof cache?.cachedSnapshot === 'function') return cache.cachedSnapshot(h);
    const rows = cache?.checkpointRowsForHeader?.(h);
    if (!rows) return undefined;
    let asOfSeq = -1;
    const values: Record<string, unknown> = {};
    for (const [key, row] of Object.entries(rows)) {
      if (typeof row.seq === 'number' && row.seq > asOfSeq) asOfSeq = row.seq;
      values[key] = row.val;
    }
    return { asOfSeq, values };
  };
  /** 缓存缺失时用官方 sessionProjections 折叠只读会话数据复核空会话状态；返回空会话元数据，能力缺失时返回 undefined。 */
  const foldEmptyMetadata = async (h: Header, signal: AbortSignal): Promise<unknown> => {
    const projections = get<SessionProjectionsLike>('sessionProjections');
    const data = get<SessionDataLike>('sessionData');
    if (!projections || typeof projections.getProjections !== 'function'
        || !data || typeof data.open !== 'function') return undefined;
    signal.throwIfAborted();
    const opened = await data.open(h.id, { mode: 'read', signal });
    signal.throwIfAborted();
    return projections.getProjections(opened, ['sessionListMetadata']).values.sessionListMetadata;
  };
  /** 三条判定路径共用的候选构造：identity 的字段构成只在这里拼，检测与复查才能得到同一结果。 */
  const emptyCandidate = (h: Header, row: z.infer<typeof storedSchema>[number],
    witness: readonly unknown[]): HostDiagnosticIssue => ({
    kind: 'empty', sessionId: h.id, identity: JSON.stringify([identity(h), ...witness]), path: h.cwd ?? '',
    ...(row.sizeBytes === undefined ? {} : { sizeBytes: row.sizeBytes }),
  });
  /** 空会话的官方投影判定：blank 且没有首轮提示；两条路径共用，避免判定口径分叉。 */
  const isBlank = (metadata: { blank: boolean; lastPromptAt: number | null }) =>
    metadata.blank && metadata.lastPromptAt === null;
  const emptyIssue = async (row: z.infer<typeof storedSchema>[number], parents: ReadonlySet<string>,
    signal: AbortSignal, index?: Map<string, BlankState>): Promise<HostDiagnosticIssue | undefined> => {
    signal.throwIfAborted();
    const h = row.header;
    if (h.origin !== undefined || h.parentSession || h.isSeeded || h.id.startsWith('im:') || parents.has(h.id)) return;
    if (index) {
      // 宿主不认识的会话宁可不报；blank 来自宿主投影，running 才是「正在使用」。
      const state = index.get(h.id);
      if (!state || state.running) return;
      if (state.blank) return emptyCandidate(h, row, [state.updatedAt]);
      // 宿主冷列表在缓存缺失时保守显示非空；缓存已证明非空的会话直接跳过，
      // 其余按官方投影折叠只读会话数据复核。
      const cached = emptyMetadata.safeParse(get<SessionProjectionsLike>('sessionProjections')
        ?.getProjectionsFromCache?.(h, ['sessionListMetadata'])?.values.sessionListMetadata);
      if (cached.success && !isBlank(cached.data)) return;
      const folded = await foldEmptyMetadata(h, signal);
      if (folded === undefined) return;
      const metadata = emptyMetadata.safeParse(folded);
      if (!metadata.success)
        throw new WorkbaseError('unknown-empty', `会话 ${h.id} 缺少可用的官方空会话投影`);
      if (!isBlank(metadata.data)) return;
      // 空会话的 updatedAt 即 createdAt，这里与索引路径的身份保持一致。
      return emptyCandidate(h, row, [h.createdAt]);
    }
    const sessions = get<Sessions>('sessions'), projections = get<SessionProjectionsLike>('sessionProjections');
    if (!sessions || !projections || typeof projections.getProjectionsFromCache !== 'function'
        || typeof ctx.waterfall !== 'function')
      throw new WorkbaseError('unsupported', '宿主未提供空会话投影或活动检测能力');
    if (sessions.get(h.id) !== undefined) return;
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId: h.id as never }, () => Promise.resolve([]));
    signal.throwIfAborted();
    if (activity.length || sessions.get(h.id) !== undefined) return;
    const snapshot = projections.getProjectionsFromCache(h, ['sessionListMetadata']);
    const metadata = emptyMetadata.safeParse(snapshot?.values.sessionListMetadata);
    if (!metadata.success)
      throw new WorkbaseError('unknown-empty', `会话 ${h.id} 缺少可用的官方空会话投影`);
    if (!isBlank(metadata.data)) return;
    const asOfSeq = snapshot?.asOfSeq;
    if (row.eventCount !== undefined && asOfSeq !== row.eventCount - 1)
      throw new WorkbaseError('stale-empty', `会话 ${h.id} 的官方空会话投影尚未覆盖当前日志`);
    return emptyCandidate(h, row, [row.revision ?? null, asOfSeq ?? null]);
  };
  const diagnostics = {
    sessionDeletionIdentity: (id: string) => maintenance.deletionIdentity(id),
    async diagnose(signal: AbortSignal): Promise<HostDiagnosis> {
      signal.throwIfAborted();
      const repair = maintenance.capabilities();
      const persistence = get<Persistence>('sessionPersistence');
      const projections = get<SessionProjectionsLike>('sessionProjections');
      const sessions = get<Sessions>('sessions');
      const report: HostDiagnosis = { checks: [], issues: [], repair, residues: [] };
      // 一次诊断内同一会话的活动检测结果复用：缓存检查与残留扫描会查同一批冷会话。
      const activities = new Map<string, Promise<readonly unknown[]>>();
      const activityOf = (id: string): Promise<readonly unknown[]> => {
        const existing = activities.get(id);
        if (existing) return existing;
        const pending: Promise<readonly unknown[]> = typeof ctx.waterfall === 'function'
          ? ctx.waterfall('workspace/session-activity', { sessionId: id as never }, () => Promise.resolve([]))
          : Promise.resolve([]);
        activities.set(id, pending);
        return pending;
      };
      let index: Map<string, BlankState> | undefined;
      let indexError = '';
      try { index = await blankIndex(signal); }
      catch (error) { signal.throwIfAborted(); indexError = detail(error); }
      if (!persistence || typeof persistence.list !== 'function') {
        report.checks = (['residue', 'cache', 'orphan', 'empty'] as const).map(kind => ({
          kind, status: 'unsupported', message: '宿主未提供会话存储检测能力',
        }));
        return report;
      }
      let stored: z.infer<typeof storedSchema>;
      try { stored = storedSchema.parse(await persistence.list()); }
      catch (error) {
        signal.throwIfAborted();
        report.checks = (['residue', 'cache', 'orphan', 'empty'] as const).map(kind => ({
          kind, status: 'error', message: `读取会话头部失败：${detail(error)}`,
        }));
        return report;
      }
      signal.throwIfAborted();
      // 与官方归档插件同口径：普通冷会话缺少可用 title 列表缓存时报告异常；
      // 活跃、子代理、IM 等不参与重建的会话不报。
      const cacheReadable = !!projections && typeof projections.getProjectionsFromCache === 'function';
      const cacheEligibleAvailable = !!sessions && typeof sessions.get === 'function' && typeof ctx.waterfall === 'function';
      if (cacheReadable && cacheEligibleAvailable) {
        let errorMessage = '';
        for (const { header: h, sizeBytes } of stored) {
          signal.throwIfAborted();
          try {
            if (h.origin !== undefined && h.origin !== 'rewind' || h.id.startsWith('im:')) continue;
            if (sessions!.get(h.id) !== undefined) continue;
            const activity = await activityOf(h.id);
            signal.throwIfAborted();
            if (activity.length || sessions!.get(h.id) !== undefined) continue;
            const snapshot = readCachedProjections(h, ['title']);
            if (snapshot === undefined || !Object.hasOwn(snapshot.values ?? {}, 'title'))
              report.issues.push({ kind: 'cache', sessionId: h.id, identity: identity(h), path: h.cwd ?? '',
                ...(sizeBytes === undefined ? {} : { sizeBytes }) });
          } catch (error) { signal.throwIfAborted(); errorMessage = detail(error); }
        }
        report.checks.push({ kind: 'cache', status: errorMessage ? 'error' : 'ok',
          ...(errorMessage ? { message: `部分缓存未能检查：${errorMessage}` } : {}) });
      } else report.checks.push({ kind: 'cache', status: 'unsupported', message: '宿主未提供官方会话缓存或活动检测能力' });

      const emptyFallback = !!projections && typeof projections.getProjectionsFromCache === 'function' && !!sessions
        && typeof sessions.get === 'function' && typeof ctx.waterfall === 'function';
      if (index || emptyFallback) {
        const parents = new Set(stored.flatMap(row => row.header.parentSession ? [row.header.parentSession] : []));
        let errorMessage = indexError;
        for (const row of stored) {
          try {
            const issue = await emptyIssue(row, parents, signal, index);
            if (issue) report.issues.push(issue);
          } catch (error) { signal.throwIfAborted(); errorMessage = detail(error); }
        }
        report.checks.push({ kind: 'empty', status: errorMessage ? 'error' : 'ok',
          ...(errorMessage ? { message: `部分空会话未能检查：${errorMessage}` } : {}) });
      } else report.checks.push({ kind: 'empty', status: 'unsupported', message: '宿主未提供空会话投影或活动检测能力' });

      if (repair.residue) {
        try {
          const scan = await collectResidueGroups(ctx, { signal, storedHeaders: stored.map(row => row.header), activity: activityOf });
          report.residues = scan.groups.map(({ headers: _headers, lexicalKey: _lexicalKey, ...summary }): ResidueGroupSummary => summary);
          report.checks.push({ kind: 'residue', status: 'ok' });
        } catch (error) {
          signal.throwIfAborted();
          report.checks.push({ kind: 'residue', status: 'error', message: `未关联目录残留检查不完整：${detail(error)}` });
        }
      } else report.checks.push({ kind: 'residue', status: 'unsupported', message: '宿主未提供未关联目录残留检测能力' });

      const root = persistence.root ?? persistence.config?.root;
      const physicalRoot = typeof root === 'string' && path.isAbsolute(root) ? root : undefined;
      const physicalLookup = typeof persistence.findLog === 'function';
      if (!sessions || typeof sessions.get !== 'function' || typeof sessions.list !== 'function'
          || (!physicalLookup && !(physicalRoot && typeof persistence.stat === 'function'))) {
        report.checks.push({ kind: 'orphan', status: 'unsupported', message: '宿主未提供可确证日志物理存在的检测能力' });
        return report;
      }
      try {
        const known = new Set([...stored.map(row => row.header.id), ...sessions.list().map(s => s.id)]);
        // 一次扫描项目目录；目录枚举失败整项报错，绝不回退为仅stat判缺失。
        const projects = physicalRoot ? (await readdir(physicalRoot, { withFileTypes: true }))
          .filter(entry => entry.isDirectory() || entry.isSymbolicLink()).map(entry => entry.name) : [];
        const missing = new Map<string, boolean>();
        const artifactMissing = async (id: string): Promise<boolean> => {
          signal.throwIfAborted();
          if (missing.has(id)) return missing.get(id)!;
          let absent = true;
          if (physicalLookup && await persistence.findLog!(id) !== undefined) absent = false;
          if (absent && physicalRoot) {
            for (const project of projects) {
              if (await exists(path.join(physicalRoot, project, segment(id)))) { absent = false; break; }
            }
          }
          if (absent && typeof persistence.stat === 'function' && await persistence.stat(id) !== undefined) absent = false;
          missing.set(id, absent);
          return absent;
        };
        for (const { header: h, sizeBytes } of stored) {
          signal.throwIfAborted();
          if (h.origin !== 'subagent' || !h.parentSession || sessions.get(h.id) !== undefined
              || known.has(h.parentSession) || sessions.get(h.parentSession) !== undefined) continue;
          if (!(await artifactMissing(h.parentSession)) || await artifactMissing(h.id)) continue;
          // 探测期间母会话可能重新加载，子会话也可能变活跃。
          if (sessions.get(h.id) !== undefined || sessions.get(h.parentSession) !== undefined) continue;
          report.issues.push({ kind: 'orphan', sessionId: h.id, identity: identity(h), path: h.cwd ?? '',
            parentSessionId: h.parentSession, ...(sizeBytes === undefined ? {} : { sizeBytes }) });
        }
        report.checks.push({ kind: 'orphan', status: 'ok' });
      } catch (error) {
        signal.throwIfAborted();
        report.checks.push({ kind: 'orphan', status: 'error', message: `孤儿子代理检查不完整：${detail(error)}` });
      }
      return report;
    },
    async repairDiagnostics(kind: HostDiagnosticIssue['kind'], items: DiagnosticCandidate[],
      authorize?: (target: DeleteTarget) => Promise<void>): Promise<DiagnosticRepairResult> {
      if (kind === 'residue') return diagnostics.cleanResidue(items as unknown as ResidueCandidate[], authorize);
      if (!maintenance.capabilities()[kind])
        throw new WorkbaseError('unsupported', '宿主缺少诊断修复所需的底层能力，请更新宿主');
      const result = await maintenance.exclusive(async () => {
        const value: DiagnosticRepairResult = { succeeded: [], skipped: [], failures: [] };
        for (const item of [...new Map(items.map(i => [i.sessionId, i])).values()]) {
          try {
            let witness: z.infer<typeof storedSchema>[number] | undefined;
            let controllerWitness = false;
            const validate = async (stage?: { evicted: boolean }) => {
              if (kind === 'empty') {
                const persistence = get<Persistence>('sessionPersistence');
                if (!persistence) throw new WorkbaseError('unsupported', '宿主未提供会话存储检测能力');
                const rows = storedSchema.parse(await persistence.list());
                const row = rows.find(row => row.header.id === item.sessionId);
                if (!row) return false;
                const parents = new Set(rows.flatMap(row => row.header.parentSession ? [row.header.parentSession] : []));
                if (witness && (!isDeepStrictEqual(row, witness) || parents.has(item.sessionId))) return false;
                const inner = new AbortController().signal;
                const index = await blankIndex(inner);
                // 控制器明确给出的变化永远不能由驱逐兜底放行；服务消失也不是驱逐见证。
                if (controllerWitness && !index) return false;
                if (witness && index && !index.has(item.sessionId)) {
                  // 驱逐后宿主空会话列表少掉这一条属预期；空结论已由 witness 见证，仍要复核已卸载且无活动。
                  if (!stage?.evicted || (row.revision === undefined && row.eventCount === undefined)) return false;
                  const sessions = get<Sessions>('sessions');
                  if (!sessions || sessions.get(item.sessionId) !== undefined || typeof ctx.waterfall !== 'function') return false;
                  const activity = await ctx.waterfall('workspace/session-activity',
                    { sessionId: item.sessionId as never }, () => Promise.resolve([]));
                  return activity.length === 0;
                }
                const issue = await emptyIssue(row, parents, inner, index);
                if (issue?.identity !== item.identity) return false;
                if (!witness) { witness = structuredClone(row); controllerWitness = index !== undefined; }
                return true;
              }
              const report = await diagnostics.diagnose(new AbortController().signal);
              if (report.issues.some(issue => issue.kind === kind && issue.sessionId === item.sessionId && issue.identity === item.identity))
                return true;
              if (report.issues.some(issue => issue.kind === kind && issue.sessionId === item.sessionId))
                return false;
              if (report.checks.find(check => check.kind === kind)?.status !== 'ok')
                throw new WorkbaseError('diagnostic-incomplete', '候选复查未完成，已停止修复');
              return false;
            };
            if (!await validate()) { value.skipped.push(item.sessionId); continue; }
            const succeeded = kind === 'cache'
              ? typeof maintenance.rebuildWithinQueue === 'function'
                && await maintenance.rebuildWithinQueue(item.sessionId, item.identity)
              // 空会话常已加载在当前工作区的内存里；`evict` 先 flush 再驱逐，活动会话仍被拒绝。
              : await maintenance.deleteWithinQueue(item.sessionId,
                { coldOnly: true, evict: kind === 'empty', validate, authorize });
            if (succeeded) value.succeeded.push(item.sessionId);
            else value.skipped.push(item.sessionId);
          } catch (error) { value.failures.push({ sessionId: item.sessionId, message: detail(error) }); }
        }
        return value;
      });
      const parsed = diagnosticRepairResult.parse(result);
      const ids = [...parsed.succeeded, ...parsed.skipped, ...parsed.failures.map(f => f.sessionId)];
      const requested = new Set(items.map(i => i.sessionId));
      if (ids.length !== requested.size || new Set(ids).size !== ids.length || ids.some(id => !requested.has(id)))
        throw new WorkbaseError('repair-unconfirmed', '宿主未完整确认修复结果，请重新检测后再操作');
      return parsed;
    },
    async cleanResidue(items: ResidueCandidate[],
      authorize?: (target: DeleteTarget) => Promise<void>): Promise<DiagnosticRepairResult> {
      if (!maintenance.capabilities().residue)
        throw new WorkbaseError('unsupported', '宿主缺少诊断修复所需的底层能力，请更新宿主');
      const result = await maintenance.exclusive(() => maintenance.cleanResiduesWithinQueue(items, { authorize }));
      const parsed = diagnosticRepairResult.parse(result);
      const ids = [...parsed.succeeded, ...parsed.skipped, ...parsed.failures.map(f => f.sessionId)];
      const requested = new Set(items.map(i => i.cwd));
      if (ids.length !== requested.size || new Set(ids).size !== ids.length || ids.some(id => !requested.has(id)))
        throw new WorkbaseError('repair-unconfirmed', '宿主未完整确认修复结果，请重新检测后再操作');
      return parsed;
    },
  };
  return diagnostics;
}
