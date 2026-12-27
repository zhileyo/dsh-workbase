import type { Context } from '@deepseek-ai/cordis';
import { createHash } from 'node:crypto';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type { ResidueGroupSummary } from '../shared/diagnostics.js';
import { WorkbaseError } from '../shared/model.js';
import {
  optionalService, workspaceEnvironmentDirectories, type MaintenancePersistence as Persistence,
  type MaintenanceRegistry as Registry, type SessionHeader as Header, type SessionProjectionCacheLike,
  type SessionProjectionsLike, type SessionsStore as Sessions,
} from './host-contract.js';
import { sessionStorageDirectory } from './session-paths.js';

export interface ResolvedResiduePath {
  canonicalKey: string; lexicalKey: string; displayPath: string; directoryExists: boolean;
}
export interface ResidueGroup extends ResidueGroupSummary {
  lexicalKey: string; headers: Header[];
}
export interface ResidueScan {
  groups: ResidueGroup[];
  storedHeaders: Header[];
  resolvePath(raw: string): Promise<ResolvedResiduePath>;
  pathCache: Map<string, ResolvedResiduePath>;
}

const trimDisplayPath = (raw: string) => {
  const resolved = path.normalize(path.resolve(raw));
  const root = path.parse(resolved).root;
  return resolved === root ? resolved : resolved.replace(/[\\/]+$/, '');
};
const lexicalNormalize = (raw: string) => {
  const trimmed = trimDisplayPath(raw);
  return process.platform === 'win32' ? trimmed.toLowerCase() : trimmed;
};
const isImSessionId = (id: string) => id.startsWith('im:') || id.startsWith('dsh-im-session-');
const isDependentOrigin = (origin?: string) => origin === 'subagent' || origin === 'side';
const headerIdentity = (h: Header) => JSON.stringify([h.version, h.createdAt, h.cwd ?? null, h.isSeeded]);

const readCachedProjections = (ctx: Context, header: Header, keys?: readonly string[]) => {
  const projections = optionalService<SessionProjectionsLike>(ctx, 'sessionProjections');
  if (typeof projections?.getProjectionsFromCache === 'function') {
    try {
      const snapshot = projections.getProjectionsFromCache(header, keys);
      if (snapshot !== undefined) return snapshot;
    } catch { /* 回退到官方缓存表读取。 */ }
  }
  const cache = optionalService<SessionProjectionCacheLike>(ctx, 'sessionProjectionCache');
  if (typeof cache?.cachedSnapshot === 'function') return cache.cachedSnapshot(header);
  const rows = cache?.checkpointRowsForHeader?.(header);
  if (!rows) return undefined;
  let asOfSeq = -1;
  const values: Record<string, unknown> = {};
  for (const [key, row] of Object.entries(rows)) {
    if (typeof row.seq === 'number' && row.seq > asOfSeq) asOfSeq = row.seq;
    values[key] = row.val;
  }
  return { asOfSeq, values };
};
const isBlankSession = (ctx: Context, header: Header) => {
  const snapshot = readCachedProjections(ctx, header, ['sessionListMetadata']);
  const raw = snapshot?.values?.sessionListMetadata as { blank?: unknown } | undefined;
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && raw.blank === true;
};
async function estimatePathSize(target: string) {
  try {
    const info = await lstat(target);
    if (info.isFile()) return info.size;
    if (info.isDirectory()) {
      const entries = await readdir(target, { withFileTypes: true });
      let total = 0;
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        try { total += (await lstat(path.join(target, entry.name))).size; } catch { /* 单文件不可读不计入。 */ }
      }
      return total;
    }
  } catch { /* 不可读按 0 计。 */ }
  return 0;
}

/** 扫描官方工作区登记之外仍有会话日志/缓存的目录分组；只读头部与缓存，不修改数据。 */
export async function collectResidueGroups(ctx: Context, options: {
  signal?: AbortSignal;
  /** 诊断已解析的头部：传入后不再重复读取持久层列表。 */
  storedHeaders?: readonly Header[];
  /** 同批诊断共享的活动检测：同一会话只查一次。 */
  activity?: (sessionId: string) => Promise<readonly unknown[]>;
} = {}): Promise<ResidueScan> {
  const check = () => options.signal?.throwIfAborted();
  const registry = ctx.workspaceRegistry as unknown as Registry | undefined;
  const persistence = optionalService<Persistence>(ctx, 'sessionPersistence');
  const sessions = optionalService<Sessions>(ctx, 'sessions');
  if (!registry || typeof registry.requireState !== 'function' || typeof registry.requireTable !== 'function'
      || !persistence || typeof persistence.list !== 'function' || !sessions || typeof sessions.list !== 'function')
    throw new WorkbaseError('unsupported', '宿主未提供未关联目录残留检测能力');
  const state = registry.requireState();
  const table = registry.requireTable();
  const pathCache = new Map<string, ResolvedResiduePath>();
  const resolvePath = async (rawPath: string): Promise<ResolvedResiduePath> => {
    const cached = pathCache.get(rawPath);
    if (cached) return cached;
    const lexicalKey = lexicalNormalize(rawPath);
    let canonicalKey = lexicalKey;
    let displayPath = trimDisplayPath(rawPath);
    let directoryExists = false;
    try {
      const info = await stat(rawPath);
      if (info.isDirectory()) {
        directoryExists = true;
        try {
          const real = await realpath(rawPath);
          canonicalKey = lexicalNormalize(real);
          displayPath = trimDisplayPath(real);
        } catch { /* 保留词法路径。 */ }
      }
    } catch { directoryExists = false; }
    const entry = { canonicalKey, lexicalKey, displayPath, directoryExists };
    pathCache.set(rawPath, entry);
    return entry;
  };
  const accountedSessionIds = new Set<string>();
  const registeredByKey = new Map<string, { workspaceId: string; path: string; title: string }>();
  for (const workspaceId of state.workspaceIds) {
    check();
    const ws = table.get(workspaceId);
    if (!ws) continue;
    for (const sessionId of ws.sessionIds ?? []) accountedSessionIds.add(sessionId);
    for (const rawPath of workspaceEnvironmentDirectories(registry, ws)) {
      const lexKey = lexicalNormalize(rawPath);
      const resolved = await resolvePath(rawPath);
      const meta = {
        workspaceId, path: resolved.displayPath,
        title: (typeof ws.title === 'string' && ws.title.length > 0 ? ws.title : path.basename(resolved.displayPath))
          || resolved.displayPath,
      };
      registeredByKey.set(lexKey, meta);
      registeredByKey.set(resolved.canonicalKey, meta);
    }
  }
  const storedHeaders = options.storedHeaders
    ? [...options.storedHeaders]
    : (await persistence.list())
      .map(row => row?.header).filter((header): header is Header => typeof header?.id === 'string' && header.id.length > 0);
  check();
  const headersById = new Map<string, Header>();
  for (const header of storedHeaders) headersById.set(header.id, header);
  for (const session of sessions.list()) {
    const header = session?.header;
    if (header && typeof header.id === 'string' && header.id.length > 0) headersById.set(header.id, header);
  }
  const ancestryCache = new Map<string, boolean>();
  const hasAccountedAncestor = (header: Header) => {
    if (!isDependentOrigin(header.origin)) return false;
    const trail: string[] = [];
    const visited = new Set<string>();
    let parentId = typeof header.parentSession === 'string' ? header.parentSession : '';
    while (parentId.length > 0 && !visited.has(parentId)) {
      const cached = ancestryCache.get(parentId);
      if (cached !== undefined) {
        for (const id of trail) ancestryCache.set(id, cached);
        return cached;
      }
      visited.add(parentId);
      if (accountedSessionIds.has(parentId)) {
        ancestryCache.set(parentId, true);
        for (const id of trail) ancestryCache.set(id, true);
        return true;
      }
      trail.push(parentId);
      const parent = headersById.get(parentId);
      if (!parent || !isDependentOrigin(parent.origin)) break;
      parentId = typeof parent.parentSession === 'string' ? parent.parentSession : '';
    }
    for (const id of trail) ancestryCache.set(id, false);
    return false;
  };
  const archivedSet = new Set(state.archivedSessionIds ?? []);
  type Draft = ResidueGroup & { codes: string[] };
  const groupsMap = new Map<string, Draft>();
  for (const header of headersById.values()) {
    check();
    if (accountedSessionIds.has(header.id) || isImSessionId(header.id)) continue;
    if (hasAccountedAncestor(header)) continue;
    if (typeof header.cwd !== 'string' || header.cwd.length === 0 || !path.isAbsolute(header.cwd)) continue;
    const info = await resolvePath(header.cwd);
    const registered = registeredByKey.get(info.canonicalKey) ?? registeredByKey.get(info.lexicalKey);
    if (registered) continue;
    let group = groupsMap.get(info.canonicalKey);
    if (!group) {
      group = {
        key: info.canonicalKey, lexicalKey: info.lexicalKey, cwd: info.displayPath,
        title: path.basename(info.displayPath) || info.displayPath,
        directoryExists: info.directoryExists,
        unarchivedCount: 0, archivedCount: 0, hiddenCount: 0, totalCount: 0,
        hasActive: false, activeCount: 0, totalSizeBytes: 0, witness: '',
        headers: [], codes: [],
      };
      groupsMap.set(info.canonicalKey, group);
    }
    const hidden = header.origin === 'subagent' || header.origin === 'side' || isBlankSession(ctx, header);
    const archived = archivedSet.has(header.id);
    if (hidden) group.hiddenCount += 1;
    else if (archived) group.archivedCount += 1;
    else group.unarchivedCount += 1;
    let active = false;
    if (options.activity || typeof ctx.waterfall === 'function') {
      const activity = await (options.activity
        ? options.activity(header.id)
        : ctx.waterfall!('workspace/session-activity', { sessionId: header.id as never }, () => Promise.resolve([])));
      check();
      if (Array.isArray(activity) && activity.length > 0) {
        group.activeCount += 1;
        group.hasActive = true;
        active = true;
      }
    }
    let sizeBytes = 0;
    try {
      if (typeof persistence.locate === 'function') {
        const location = persistence.locate(header);
        if (location && typeof location.path === 'string') {
          const directory = sessionStorageDirectory(persistence, header, location);
          sizeBytes = await estimatePathSize(directory ?? location.path);
        }
      }
    } catch { sizeBytes = 0; }
    group.totalSizeBytes += sizeBytes;
    group.headers.push(header);
    group.codes.push(`${header.id}|${headerIdentity(header)}|${header.origin ?? ''}|${header.parentSession ?? ''}|${hidden ? 1 : 0}|${archived ? 1 : 0}|${active ? 1 : 0}`);
  }
  const groups: ResidueGroup[] = [...groupsMap.values()].map(group => {
    const { codes, ...rest } = group;
    return {
      ...rest, totalCount: group.headers.length,
      witness: createHash('sha256').update([...codes].sort().join('\n')).digest('hex').slice(0, 32),
    };
  }).sort((a, b) => {
    if (a.directoryExists !== b.directoryExists) return a.directoryExists ? 1 : -1;
    if (a.totalSizeBytes !== b.totalSizeBytes) return b.totalSizeBytes - a.totalSizeBytes;
    if (a.totalCount !== b.totalCount) return b.totalCount - a.totalCount;
    return a.cwd < b.cwd ? -1 : a.cwd > b.cwd ? 1 : 0;
  });
  return { groups, storedHeaders, resolvePath, pathCache };
}
