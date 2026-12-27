import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, normalize, resolve } from 'node:path';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';

import { workspaceDirectory, type RelocateDeps, type SessionHeaderLike, type SessionRegistryLike, type WorkspaceLike } from './host-contract.js';
import { SESSION_LOG, sessionDirectory, sessionProjectKey } from './session-paths.js';
export type { RelocateDeps } from './host-contract.js';

/** 只声明搬移要用的那部分宿主服务；官方类型没有这些私有入口时，能力自然缺席。 */

const ZSTD_MAGIC = 4247762216;
const CHECKSUM = { params: { [constants.ZSTD_c_checksumFlag]: 1 } };
const sessionIdsOf = (workspace: WorkspaceLike) =>
  workspace.record?.sessionIds ?? workspace.sessionIds ?? [];
const normalized = (value: string) => {
  const path = normalize(resolve(value)).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? path.toLowerCase() : path;
};

/** 第一帧 zstd 只装会话头部；后续事件帧原样跟随，所以只重写第一帧的字节范围。 */
function firstFrameEnd(buffer: Buffer) {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== ZSTD_MAGIC) return undefined;
  let offset = 4;
  if (offset >= buffer.length) return undefined;
  const descriptor = buffer.readUInt8(offset++);
  if ((descriptor & 24) !== 0) return undefined;
  const contentSizeFlag = descriptor >>> 6;
  const singleSegment = (descriptor & 32) !== 0;
  const dictionaryFlag = descriptor & 3;
  const remaining = (singleSegment ? 0 : 1) + (dictionaryFlag === 3 ? 4 : dictionaryFlag)
    + (contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag);
  offset += remaining;
  for (;;) {
    if (buffer.length - offset < 3) return undefined;
    const block = buffer.readUIntLE(offset, 3);
    offset += 3;
    const size = block >>> 3;
    if ((block >>> 1 & 3) === 3) return undefined;
    offset += (block >>> 1 & 3) === 1 ? 1 : size;
    if (offset > buffer.length) return undefined;
    if (block & 1) break;
  }
  if (descriptor & 4) offset += 4;
  return offset <= buffer.length ? offset : undefined;
}

/** 把会话头部里的 cwd 换成目标目录；格式不认识时返回 undefined，由调用方放弃搬移。 */
export function rewriteSessionCwd(bytes: Buffer, cwd: string): Buffer | undefined {
  const zstd = typeof zstdDecompressSync === 'function' && typeof zstdCompressSync === 'function';
  const end = zstd ? firstFrameEnd(bytes) : undefined;
  if (end !== undefined) {
    try {
      const text = zstdDecompressSync(bytes.subarray(0, end)).toString('utf8');
      const newline = text.indexOf('\n');
      const value = JSON.parse(newline >= 0 ? text.slice(0, newline) : text) as SessionHeaderLike;
      if (typeof value.id !== 'string') return undefined;
      value.cwd = cwd;
      return Buffer.concat([
        zstdCompressSync(Buffer.from(JSON.stringify(value) + '\n', 'utf8'), CHECKSUM),
        bytes.subarray(end),
      ]);
    } catch {
      return undefined;
    }
  }
  const text = bytes.toString('utf8');
  const newline = text.indexOf('\n');
  try {
    const value = JSON.parse(newline >= 0 ? text.slice(0, newline) : text) as SessionHeaderLike;
    if (typeof value.id !== 'string') return undefined;
    value.cwd = cwd;
    const rest = newline >= 0 ? text.slice(newline + 1) : '';
    return Buffer.from(JSON.stringify(value) + '\n' + rest, 'utf8');
  } catch {
    return undefined;
  }
}

async function headerOf(deps: RelocateDeps, sessionId: string): Promise<SessionHeaderLike | undefined> {
  const { registry, persistence } = deps;
  if (registry?.readSessionHeader) {
    try {
      const header = await registry.readSessionHeader(sessionId);
      if (header) return header;
    } catch {}
  }
  if (persistence?.stat) {
    try {
      const header = (await persistence.stat(sessionId))?.header;
      if (header) return header;
    } catch {}
  }
  if (persistence?.open) {
    try {
      const handle = await persistence.open(sessionId, 'read');
      try {
        return handle.header;
      } finally {
        await handle.close?.();
      }
    } catch {}
  }
  return undefined;
}

/**
 * 工作区 attach 校验先读宿主内存里已加载的会话头（`readSessionHeader` 里 `sessions.get` 优先于索引），
 * 只改 registry.headers 对已打开的会话无效，所以这里把内存头一起改掉。
 */
function syncLiveHeader(sessions: RelocateDeps['sessions'], id: string, cwd: string) {
  const live = sessions?.get?.(id) as { header?: SessionHeaderLike } | undefined;
  if (!live?.header) return;
  // 会话头可能是冻结的，改不动就整体换一个新对象，读的人看到的就是新的。
  try { live.header.cwd = cwd; } catch { /* 冻结 */ }
  if (live.header.cwd !== cwd) {
    try { live.header = { ...live.header, cwd }; } catch { /* 换不了就交给索引兜底 */ }
  }
}
/**
 * 旧宿主（0.3.x）的工作区 attach 会拿会话头里的 cwd 校验目录，而已打开的会话头是深度冻结的内存副本，
 * 改不动也换不掉；把实体持有的记录换成已含该会话的副本可跳过校验。0.4.0 起 attachSession 按会话 id
 * 记账且会拒绝已被其他工作区记账的会话，因此新宿主必须直接调用，不能预埋记录。
 */
async function attachUnchecked(target: WorkspaceLike, sessionId: string, legacy: boolean) {
  if (!legacy) {
    await target.attachSession!(sessionId);
    return;
  }
  const entity = target as { record?: { sessionIds?: string[] } };
  try {
    const record = entity.record;
    if (record?.sessionIds && !record.sessionIds.includes(sessionId))
      entity.record = { ...record, sessionIds: [sessionId, ...record.sessionIds] };
  } catch { /* 记录换不掉时只能走正常校验 */ }
  await target.attachSession!(sessionId);
}
function remember(registry: SessionRegistryLike, sessionId: string, cwd: string | undefined, header: SessionHeaderLike | undefined, before: { path?: string; invalid?: unknown; missing?: boolean }) {
  if (cwd === undefined) registry.sessionPaths?.delete(sessionId);
  else registry.sessionPaths?.set(sessionId, cwd);
  if (header) registry.headers?.set(sessionId, header);
  if (before.invalid === undefined) registry.invalidSessionPaths?.delete(sessionId);
  else registry.invalidSessionPaths?.set(sessionId, before.invalid);
  if (before.missing) registry.missingSessionPaths?.add(sessionId);
  else registry.missingSessionPaths?.delete(sessionId);
}

/** 宿主持久化后端没有 locate 时按公开目录布局推会话文件路径；推错也只是孵化出一个不存在的路径，不会破坏现有会话。 */
function sessionRoot() {
  // 后端的 config.root 是运行期安装目录，不是用户主目录；会话按 DSH_HOME（默认 ~/.dsh）落盘。
  return resolveDshHome();
}
function artifactPath(sessionId: string, cwd: string) {
  return join(sessionDirectory(sessionRoot(), cwd, sessionId), SESSION_LOG);
}
/** 宿主工作区可能没登记目录里的会话（新建但没挂上）；迁移前按目录扫一遍，避免丢下这类会话。 */
export async function sessionsInDirectory(_deps: RelocateDeps, directory: string): Promise<string[]> {
  try {
    const entries = await readdir(join(sessionRoot(), 'sessions', sessionProjectKey(directory)));
    return entries.filter(name => name.startsWith('session-'));
  } catch {
    return [];
  }
}

/** 搬移中途崩溃留下的备份目录：目标位置有会话就丢弃备份，否则按备份里的会话头搬回原目录。 */
export async function recoverRelocateBackups(deps: RelocateDeps): Promise<string[]> {
  const root = join(sessionRoot(), 'sessions');
  const repaired: string[] = [];
  let projects: string[];
  try { projects = await readdir(root); } catch { return repaired; }
  for (const project of projects) {
    let entries: string[];
    try { entries = await readdir(join(root, project)); } catch { continue; }
    for (const entry of entries) {
      if (!entry.startsWith('.workbase-relocate-')) continue;
      // 备份本身就是被整体改名的那层会话目录。
      const backup = join(root, project, entry);
      const header = await readFile(join(backup, SESSION_LOG)).then(bytes => headerFromLog(bytes), () => undefined);
      const cwd = header?.cwd;
      if (header?.id && cwd) {
        const destination = sessionDirectory(sessionRoot(), cwd, header.id);
        if (!await stat(join(destination, SESSION_LOG)).then(() => true, () => false)) {
          try {
            await mkdir(dirname(destination), { recursive: true });
            await rename(backup, destination);
            repaired.push(header.id);
            continue;
          } catch (error) {
            deps.logger?.warn?.(`恢复中断的会话搬移 ${header.id} 失败：${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      await rm(backup, { recursive: true, force: true }).catch(() => {});
    }
  }
  return repaired;
}
/** 只读会话头，不改写；用于恢复时判断备份属于哪个目录。 */
function headerFromLog(bytes: Buffer): SessionHeaderLike | undefined {
  const zstd = typeof zstdDecompressSync === 'function';
  const end = zstd ? firstFrameEnd(bytes) : undefined;
  try {
    const text = end !== undefined
      ? zstdDecompressSync(bytes.subarray(0, end)).toString('utf8')
      : bytes.toString('utf8');
    const newline = text.indexOf('\n');
    const value = JSON.parse(newline >= 0 ? text.slice(0, newline) : text) as SessionHeaderLike;
    return typeof value.id === 'string' ? value : undefined;
  } catch { return undefined; }
}

/**
 * 把一条已释放的会话搬到目标工作区：同目录只补工作区关联，跨目录则连会话文件一起搬并改写头部 cwd。
 * 宿主没有会话搬家接口，这里做的是与官方内部索引一致的物理搬迁；任何一步不成立都返回 false，让会话退回未分组。
 */
export interface RelocateOutcome {
  ok: boolean;
  /** 失败原因代码，由调用方翻成给用户看的文案；'stage' 表示搬移中途写盘失败。 */
  reason: string;
  detail?: string;
}
export async function relocateSession(deps: RelocateDeps, sessionId: string, targetWorkspaceId: string): Promise<boolean> {
  return (await relocateSessionDetailed(deps, sessionId, targetWorkspaceId)).ok;
}
export async function relocateSessionDetailed(deps: RelocateDeps, sessionId: string, targetWorkspaceId: string): Promise<RelocateOutcome> {
  const { registry, persistence } = deps;
  const hasSession = (workspace: WorkspaceLike) => sessionIdsOf(workspace).some(value => value === sessionId);
  const skip = (reason: string, detail?: string): RelocateOutcome => ({ ok: false, reason, detail });
  if (!registry || typeof registry.list !== 'function' || !persistence) return skip('no-registry');
  try { if (deps.sessions?.get?.(sessionId)?.running) return skip('running'); }
  catch (error) { return skip('session-get', error instanceof Error ? error.message : String(error)); }
  const workspaces = registry.list();
  // 实体上的 workspaceId 在真实宿主里可能取不到，按 get 再兜一次；list 里缺登记的工作区就靠它。
  const target = (typeof registry.get === 'function' ? registry.get(targetWorkspaceId) : undefined)
    ?? workspaces.find(w => w.workspaceId === targetWorkspaceId || w.id === targetWorkspaceId);
  const targetPath = workspaceDirectory(registry, target);
  if (!target || !targetPath || typeof target.attachSession !== 'function')
    return skip('no-target', `want=${targetWorkspaceId}`);
  const environmentHost = target.defaultEnvironmentId !== undefined
    || (registry as { environments?: unknown }).environments !== undefined;
  const sources = workspaces.filter(w => w !== target && hasSession(w)
    && typeof w.detachSession === 'function');
  let header = await headerOf(deps, sessionId).catch(() => undefined);
  if (!header) {
    const origin = sources[0] ? workspaceDirectory(registry, sources[0]) : undefined;
    if (!origin) return skip('no-header');
    header = { id: sessionId, cwd: origin };
  }
  if (header.origin === 'subagent' || header.origin === 'side') return skip(`origin:${header.origin}`);
  // 宿主的会话索引按会话头里的完整 id 建键（带 session- 前缀）；按裸 uuid 读写会删错条目。
  const before = {
    path: registry.sessionPaths?.get(sessionId),
    invalid: registry.invalidSessionPaths?.get(sessionId),
    missing: registry.missingSessionPaths?.has(sessionId) ?? false,
  };
  const moveMembership = async () => {
    if (!environmentHost) {
      await attachUnchecked(target, sessionId, true);
      for (const source of sources) await source.detachSession!(sessionId);
      return;
    }
    // 0.4.0 attachSession 拒绝已被其他工作区记账的会话，必须先释放源登记再挂到目标。
    const detached: WorkspaceLike[] = [];
    try {
      for (const source of sources) {
        await source.detachSession!(sessionId);
        detached.push(source);
      }
      await attachUnchecked(target, sessionId, false);
    } catch (error) {
      for (const source of detached) await source.attachSession?.(sessionId).catch(() => {});
      throw error;
    }
  };
  const detect = async (): Promise<RelocateOutcome> => {
    // 先改宿主索引里这张会话头，旧宿主工作区的归属校验读的是索引或内存头。
    syncLiveHeader(deps.sessions, sessionId, targetPath);
    remember(registry, sessionId, targetPath, { ...header, cwd: targetPath }, before);
    await moveMembership();
    return { ok: true, reason: '' };
  };
  if (header.cwd && normalized(header.cwd) === normalized(targetPath)) return detect();
  if (!header.cwd) return skip('no-cwd');
  const locate = (cwd: string) => persistence.locate?.({ id: sessionId, cwd })?.path ?? artifactPath(sessionId, cwd);
  const sourceLog = locate(header.cwd);
  const targetLog = locate(targetPath);
  if (!sourceLog || !targetLog) return skip('no-path');
  let occupied = false;
  try { await stat(targetLog); occupied = true; } catch {}
  if (occupied) return skip('occupied');
  const sourceDir = dirname(sourceLog), targetDir = dirname(targetLog);
  const backup = join(dirname(sourceDir), `.workbase-relocate-${process.pid}-${Date.now()}`);
  let raw: Buffer;
  try { raw = await readFile(sourceLog); } catch { return skip('read', sourceLog); }
  const bytes = rewriteSessionCwd(raw, targetPath);
  if (!bytes) return skip('rewrite');
  const stage = join(targetDir, `.stage-${process.pid}-${Date.now()}`);
  let moved = false;
  try {
    await rename(sourceDir, backup);
    moved = true;
    await mkdir(targetDir, { recursive: true });
    await writeFile(stage, bytes);
    await rename(stage, targetLog);
    if ((await readFile(targetLog)).length === 0) throw new Error('写入的会话文件为空');
    syncLiveHeader(deps.sessions, sessionId, targetPath);
    remember(registry, sessionId, targetPath, { ...header, cwd: targetPath }, before);
    await moveMembership();
    // attach/detach 的写入回调会按会话头重算索引；搬完之后把路径再钉一次，免得被旧头覆盖回原目录。
    remember(registry, sessionId, targetPath, { ...header, cwd: targetPath }, before);
  } catch (error) {
    // 撤销登记优先走正式 detach（会落盘并发 domain/changed）；拿不到 detach 才退回换实体内存视图，
    // 两种做法都不能再改共享记录对象，否则又把域表缓存和事件链改穿。
    if (typeof target.detachSession === 'function') await target.detachSession(sessionId).catch(() => {});
    else {
      const placed = target as { record?: { sessionIds?: string[] } };
      if (placed.record?.sessionIds) placed.record = { ...placed.record,
        sessionIds: placed.record.sessionIds.filter(value => value !== sessionId) };
    }
    await rm(stage, { force: true }).catch(() => {});
    await rm(targetDir, { recursive: true, force: true }).catch(() => {});
    if (moved) await rename(backup, sourceDir).catch(() => {});
    if (header.cwd) syncLiveHeader(deps.sessions, sessionId, header.cwd);
    remember(registry, sessionId, before.path, header, before);
    for (const source of sources) if (!hasSession(source))
      await source.attachSession?.(sessionId).catch(() => {});
    const detail = error instanceof Error ? error.message : String(error);
    deps.logger?.warn?.(`搬移会话 ${sessionId} 失败：${detail}`);
    return skip('stage', detail);
  }
  await rm(backup, { recursive: true, force: true }).catch(() => {});
  return { ok: true, reason: '' };
}
