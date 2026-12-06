/**
 * 宿主可选服务的结构化契约。
 *
 * 官方 SDK 没有公开的私有入口集中声明在这里：宿主字段改名时只在这一处断，
 * `npm run matrix` 的版本矩阵也以这里的声明为准。所有入口都按运行时能力探测，
 * 不按宿主版本号判断；声明只是类型，不承诺字段一定存在。
 */
import type { Context } from '@deepseek-ai/cordis';

interface HostContext { get?(name: string): unknown }

/** 读取宿主可选服务；服务缺席时返回 undefined，调用方据此降级或报 unsupported。 */
export const optionalService = <T>(ctx: unknown, name: string): T | undefined =>
  (ctx as HostContext | undefined)?.get?.(name) as T | undefined;

// ---- 会话搬迁（src/server/session-relocate.ts）----

export type SessionHeaderLike = { id: string; cwd?: string; origin?: string };

export interface WorkspaceLike {
  id?: string;
  workspaceId?: string;
  path?: string;
  sessionIds?: readonly string[];
  record?: { sessionIds?: readonly string[]; path?: string };
  attachSession?(sessionId: string): Promise<void>;
  detachSession?(sessionId: string): Promise<void>;
}

export interface SessionRegistryLike {
  list(): readonly WorkspaceLike[];
  get?(id: string): WorkspaceLike | undefined;
  readSessionHeader?(id: string): Promise<SessionHeaderLike | undefined>;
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
  name?: string; root?: string; config?: { root?: string };
  list(): Promise<SessionRow[]>; stat(id: string): Promise<SessionRow | undefined>;
  locate(header: SessionHeader): { kind: string; path: string } | undefined;
  open(id: string, mode: 'read'): Promise<{
    header: SessionHeader; inheritedEventCount: number;
    read(start: number): Promise<{ events: unknown[] }>; close(): Promise<void>;
  }>;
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
export interface WorkspaceRecord { sessionIds: string[]; updatedAt: string }

export interface MaintenanceRegistry {
  enqueueOperation<T>(operation: () => Promise<T>): Promise<T>;
  headers: Map<string, SessionHeader>; sessionPaths: Map<string, string>;
  invalidSessionPaths?: Map<string, unknown>; missingSessionPaths?: Set<string>;
  entities: Map<string, { record: WorkspaceRecord }>;
  requireState(): RegistryState; setState(state: RegistryState): Promise<void>;
  requireTable(): {
    get(id: string): WorkspaceRecord | undefined;
    update(id: string, update: (record: WorkspaceRecord) => WorkspaceRecord): Promise<WorkspaceRecord>;
  };
}

export interface ProjectionCache {
  cachedSnapshot(header: SessionHeader): { values: object } | undefined;
  put(id: string, identity: object, rows: unknown): Promise<void>;
  requireTable(): { delete(id: string): Promise<void> };
}

export interface ProjectionService {
  restore(rows: object, events: unknown[], start: number, header: SessionHeader, inherited: number): {
    checkpoint: unknown; snapshot: unknown;
  };
}
