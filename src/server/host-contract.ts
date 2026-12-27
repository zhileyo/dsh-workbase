/**
 * 宿主可选服务的结构化契约。
 *
 * 官方 SDK 没有公开的私有入口集中声明在这里：宿主字段改名时只在这一处断，
 * `npm run matrix` 的版本矩阵也以这里的声明为准。所有入口都按运行时能力探测，
 * 不按宿主版本号判断；声明只是类型，不承诺字段一定存在。
 */
import type { Context } from '@deepseek-ai/cordis';
import { stat } from 'node:fs/promises';

interface HostContext { get?(name: string): unknown }

/** 读取宿主可选服务；服务缺席时返回 undefined，调用方据此降级或报 unsupported。 */
export const optionalService = <T>(ctx: unknown, name: string): T | undefined =>
  (ctx as HostContext | undefined)?.get?.(name) as T | undefined;

// ---- 会话搬迁（src/server/session-relocate.ts）----

export type SessionHeaderLike = { id: string; cwd?: string; origin?: string };

export interface EnvironmentResourceLike { kind?: string; path?: string }
export interface WorkspaceEnvironmentLike { resources?: readonly EnvironmentResourceLike[] }
export interface WorkspaceEnvironmentsLike {
  get?(id: string): WorkspaceEnvironmentLike | undefined;
  require?(id: string): WorkspaceEnvironmentLike;
  mainDirectory?(id: string): string;
  unavailable?(resources: readonly { kind: 'dir'; path: string }[]): Promise<readonly { kind?: string; path?: string }[]>;
}

export interface WorkspaceLike {
  id?: string;
  workspaceId?: string;
  path?: string;
  defaultEnvironmentId?: string;
  sessionIds?: readonly string[];
  record?: { sessionIds?: readonly string[]; path?: string; defaultEnvironmentId?: string };
  attachSession?(sessionId: string): Promise<void>;
  detachSession?(sessionId: string): Promise<void>;
}

/** 读取工作区实际目录：0.4.0 起取默认环境的资源列表，旧宿主回退 path。 */
export function workspaceEnvironmentDirectories(registry: unknown, workspace: unknown): string[] {
  const value = workspace as {
    defaultEnvironmentId?: string; path?: string;
    record?: { path?: string; defaultEnvironmentId?: string };
  } | undefined;
  const environments = (registry as { environments?: WorkspaceEnvironmentsLike } | undefined)?.environments;
  const id = value?.defaultEnvironmentId ?? value?.record?.defaultEnvironmentId;
  if (id && environments) {
    try {
      const environment = typeof environments.get === 'function' ? environments.get(id)
        : typeof environments.require === 'function' ? environments.require(id) : undefined;
      const paths = (environment?.resources ?? []).map(resource => resource.path)
        .filter((item): item is string => typeof item === 'string' && item.length > 0);
      if (paths.length) return paths;
      if (typeof environments.mainDirectory === 'function') {
        const main = environments.mainDirectory(id);
        if (typeof main === 'string' && main.length > 0) return [main];
      }
    } catch { /* 环境记录缺失时继续尝试旧字段。 */ }
  }
  if (typeof value?.path === 'string' && value.path.length > 0) return [value.path];
  if (typeof value?.record?.path === 'string' && value.record.path.length > 0) return [value.record.path];
  return [];
}

/** 读取工作区主目录；0.4.0 返回默认环境的主目录。 */
export const workspaceDirectory = (registry: unknown, workspace: unknown): string | undefined =>
  workspaceEnvironmentDirectories(registry, workspace)[0];

/** 工作区目录是否可用；优先使用宿主环境检查，旧宿主回退 status() 与本地 stat。 */
export async function workspaceAvailable(registry: unknown, workspace: unknown, directory: string | undefined): Promise<boolean> {
  if (!directory) return false;
  const value = workspace as { status?: () => Promise<string> } | undefined;
  const environments = (registry as { environments?: WorkspaceEnvironmentsLike } | undefined)?.environments;
  if (typeof environments?.unavailable === 'function') {
    try {
      return (await environments.unavailable([{ kind: 'dir', path: directory }])).length === 0;
    } catch { /* 环境检查失败时回退本地检查。 */ }
  }
  if (typeof value?.status === 'function') {
    try { return await value.status() === 'ok'; } catch { return false; }
  }
  try { return (await stat(directory)).isDirectory(); } catch { return false; }
}

export interface SessionRegistryLike {
  list(): readonly WorkspaceLike[];
  get?(id: string): WorkspaceLike | undefined;
  readSessionHeader?(id: string): Promise<SessionHeaderLike | undefined>;
  environments?: WorkspaceEnvironmentsLike;
  sessionPaths?: Map<string, string>;
  headers?: Map<string, SessionHeaderLike>;
  invalidSessionPaths?: Map<string, unknown>;
  missingSessionPaths?: Set<string>;
}

export interface SessionPersistenceLike {
  locate?(query: { id: string; cwd: string }): { path?: string } | undefined;
  stat?(id: string): Promise<{ header?: SessionHeaderLike } | undefined>;
  open?(id: string, access: 'read'): Promise<{ header?: SessionHeaderLike; close?(): Promise<void> }>;
}

/** 会话历史页：0.4.0 起由 events() 提供，旧宿主使用 page()。 */
export interface SessionPageRequestLike {
  address: { kind: 'session'; sessionId: string };
  maxMessages?: number;
  beforeSeq?: number;
}
export interface SessionPageLike { records: readonly unknown[]; hasMore: boolean }
export interface SessionControllerHistoryLike {
  events?(request: SessionPageRequestLike, signal: AbortSignal): Promise<SessionPageLike>;
  page?(request: SessionPageRequestLike, signal: AbortSignal): Promise<SessionPageLike>;
}
export async function readSessionPage(controller: unknown, request: SessionPageRequestLike,
  signal: AbortSignal): Promise<SessionPageLike> {
  const service = controller as SessionControllerHistoryLike | undefined;
  if (typeof service?.events === 'function') return service.events(request, signal);
  if (typeof service?.page === 'function') return service.page(request, signal);
  throw new Error('宿主未提供会话历史读取能力');
}

export interface SessionStoreLike { get?(id: string): { running?: boolean } | undefined }

export interface RelocateDeps {
  registry?: SessionRegistryLike;
  persistence?: SessionPersistenceLike;
  sessions?: SessionStoreLike;
  logger?: { warn?(message: string): void };
}

/** 从插件上下文组装搬迁依赖；缺服务时对应字段为 undefined，搬迁函数会自行放弃。 */
export function relocateDeps(ctx: Context): RelocateDeps {
  return {
    registry: ctx.workspaceRegistry as unknown as SessionRegistryLike,
    persistence: optionalService<SessionPersistenceLike>(ctx, 'sessionPersistence'),
    sessions: optionalService<SessionStoreLike>(ctx, 'sessions'),
    logger: { warn: message => ctx.logger?.warn(`workbase: ${message}`) },
  };
}

// ---- 维护、诊断与恢复（src/server/session-maintenance.ts、diagnostics.ts）----

export interface SessionHeader {
  id: string; version: number; createdAt: number; isSeeded: boolean;
  cwd?: string; origin?: string; parentSession?: string;
}
export interface SessionRow { header: SessionHeader; revision?: string }

export interface MaintenancePersistence {
  /** 旧宿主（0.2.x）暴露后端名 'session-persistence-jsonl'；0.3.0-rc.2 起 Cordis Service 设为服务名 'sessionPersistence'。 */
  name?: string; root?: string; config?: { root?: string };
  capabilities?(): { delete?: boolean };
  list(): Promise<SessionRow[]>; stat(id: string): Promise<SessionRow | undefined>;
  locate(header: SessionHeader): { kind: string; path: string } | undefined;
  open?(id: string, access: 'read'): Promise<{ close?(): Promise<void> }>;
  flush?(): Promise<void>;
}

export interface SessionsStore {
  get(id: string): { id: string; header: SessionHeader } | undefined;
  list(): { id: string; header: SessionHeader }[];
  flush?(session: unknown): Promise<void>;
  liveEntryFor?(session: unknown): unknown;
  detachEntered?(entry: unknown): void;
}

export interface RegistryState { workspaceIds: string[]; archivedSessionIds: string[]; pinnedSessionIds?: string[] }
/** 官方工作区记录含 defaultEnvironmentId/title/时间戳；旧测试替身可只给 sessionIds 或旧 path。 */
export interface WorkspaceRecord {
  sessionIds: string[]; updatedAt: string; path?: string; title?: string; defaultEnvironmentId?: string;
}

export interface MaintenanceRegistry {
  enqueueOperation<T>(operation: () => Promise<T>): Promise<T>;
  deleteSession?(sessionId: string): Promise<readonly string[]>;
  environments?: WorkspaceEnvironmentsLike;
  headers: Map<string, SessionHeader>; sessionPaths?: Map<string, string>;
  invalidSessionPaths?: Map<string, unknown>; missingSessionPaths?: Set<string>;
  entities: Map<string, { record: WorkspaceRecord }>;
  requireState(): RegistryState; setState(state: RegistryState): Promise<void>;
  requireTable(): {
    get(id: string): WorkspaceRecord | undefined;
    update(id: string, update: (record: WorkspaceRecord) => WorkspaceRecord): Promise<WorkspaceRecord>;
  };
}

/**
 * 官方 sessionProjections（0.3.0-rc.2）：会话投影的统一读取入口。
 * 缓存是派生捷径；0.3.0 起官方缓存服务仍公开 write／checkpointRowsForHeader，冷重建按官方写入链确认落盘。
 */
export interface ProjectionSnapshotLike { asOfSeq?: number; values: Record<string, unknown> }
export interface ProjectionCacheRow { ver?: number; seq?: number; val?: unknown }
export interface SessionProjectionCacheLike {
  write?(session: unknown): Promise<void>;
  checkpointRowsForHeader?(header: SessionHeader, options?: { acceptLowerFormatVersion?: boolean }):
    Record<string, ProjectionCacheRow> | undefined;
  cachedSnapshot?(header: SessionHeader): ProjectionSnapshotLike | undefined;
  /** 部分宿主版本仍保留缓存行删除入口；不存在时清理只删日志与工作区记账。 */
  requireTable?(): { delete?(id: string): Promise<unknown> | unknown };
  delete?(id: string): Promise<unknown> | unknown;
}
export interface SessionProjectionsLike {
  getProjectionsFromCache(header: SessionHeader, keys?: readonly string[],
    options?: { acceptLowerFormatVersion?: boolean }): ProjectionSnapshotLike | undefined;
  getProjections(subject: unknown, keys?: readonly string[]): ProjectionSnapshotLike;
}

/** 官方 sessionData（0.3.0-rc.2）：只读打开日志为快照数据，按已注册投影折叠状态。 */
export interface SessionDataOpenLike {
  header?: SessionHeader;
  inheritedEventCount?: number;
  getState?(key: string): { value: unknown } | undefined;
  getStates?(): { states: Record<string, unknown>; meta: Record<string, { stateVersion?: number }> };
}
export interface SessionDataLike {
  open(id: string, options: { mode: 'read'; signal?: AbortSignal }): Promise<SessionDataOpenLike>;
}

// ---- 模型目录（src/server/host.ts catalog）----

/** 0.3.0-rc.2 起目录由独立的 modelController 服务提供，不再挂在 sessionController 上。 */
export interface ModelCatalogLike {
  groups: readonly { id: string; name: string; models: readonly { id: string; name: string }[] }[];
  default: { provider: string; model: string };
  failures: readonly { name: string; message: string }[];
}

export interface ModelControllerLike { catalog?(): Promise<ModelCatalogLike> }

// ---- 目录打开（src/server/host.ts reveal）----

/** 0.3.0-rc.2 起由工作区文件域的 desktopFiles 服务打开，省略 action 打开目录本身。 */
export interface DesktopFilesLike {
  canOpen?(): boolean;
  open?(request: { path: string; action?: 'reveal'; application?: string }, signal: AbortSignal):
    Promise<{ opened?: boolean } | undefined>;
}

/** 旧宿主（0.2.x）把目录打开挂在会话控制器上；0.3.0-rc.2 已删除。 */
export interface LegacyDirectoryOpener {
  canOpenWorkspacePath?(): boolean;
  openWorkspacePath?(request: { path: string }, signal: AbortSignal): Promise<{ opened?: boolean } | undefined>;
}
