import { WorkbaseError, type Binding, type HostWorkspace, type State } from '../shared/model.js';

/** 绑定身份三元组：项目、宿主工作区与项目目录同时匹配才算同一关联（迁移身份未解析时为 null）。 */
export interface BindingTriple { projectId: string | null; workspaceId: string | null; path: string }

// 关联仍有效：三元组一致且未被移除／停用；allowArchived=false 时归档也算失效（迁移端点核验要求未归档）。
export const isLiveBinding = (binding: Binding, triple: BindingTriple, allowArchived = true) =>
  binding.projectId === triple.projectId && binding.workspaceId === triple.workspaceId
  && binding.path === triple.path && !binding.retired && !binding.removed && (allowArchived || !binding.archived);

/** 项目换到新目录后，把会话归属与迁移回执里的旧工作区／旧路径一起换成新的。 */
export function rebindMigrationState(state: State, binding: Binding, workspaceId: string) {
  const previousWorkspaceId = binding.workspaceId;
  binding.workspaceId = workspaceId;
  for (const owner of state.sessionOwnership) if (owner.projectId === binding.projectId && owner.path === binding.path)
    owner.workspaceId = workspaceId;
  for (const receipt of state.sessionCreations) if (receipt.projectId === binding.projectId && receipt.workspaceId === previousWorkspaceId)
    receipt.workspaceId = workspaceId;
  for (const receipt of state.pendingSessionDeletions) if (receipt.projectId === binding.projectId && receipt.workspaceId === previousWorkspaceId)
    receipt.workspaceId = workspaceId;
  for (const record of state.migrations) {
    for (const endpoint of [record.source, record.target]) if (endpoint.projectId === binding.projectId && endpoint.path === binding.path)
      endpoint.workspaceId = workspaceId;
    for (const item of record.undo?.sessions ?? []) if (item.previous?.projectId === binding.projectId && item.previous.path === binding.path)
      item.previous.workspaceId = workspaceId;
  }
}

/** 完成回执就是源项目的移出状态；撤销同一回执即恢复，旧批次也自动适用。 */
export function migrationTarget(state: State, projectId: string): string | null {
  for (let i = state.migrations.length - 1; i >= 0; i--) {
    const record = state.migrations[i]!;
    if (record.kind === 'merge' && record.status === 'completed' && record.source.projectId === projectId
      && record.target.projectId && record.target.projectId !== projectId) return record.target.projectId;
  }
  return null;
}

/** 工作台自己的持久归属，区别于宿主按不可变 header.cwd 建立的历史目录索引。 */
export function projectWorkspaces(state: State, workspaces: HostWorkspace[]): HostWorkspace[] {
  const ids = new Set<string>();
  for (const owner of state.sessionOwnership) {
    if (ids.has(owner.sessionId)) throw new WorkbaseError('binding-conflict', '迁移会话归属重复');
    ids.add(owner.sessionId);
  }
  // 每个工作区都重扫全部归属与绑定是 O(工作区 × 归属 × 绑定)；先把有效绑定与归属各做成一次索引。
  const key = (item: { projectId: string; workspaceId: string; path: string }) =>
    `${item.projectId}\u0000${item.workspaceId}\u0000${item.path}`;
  const bindings = new Set(state.bindings.filter(b => !b.retired && !b.removed).map(key));
  const owned = new Map<string, string[]>();
  for (const owner of state.sessionOwnership) {
    if (!bindings.has(key(owner))) continue;
    const slot = owner.workspaceId + '\u0000' + owner.path;
    const listed = owned.get(slot);
    if (listed) listed.push(owner.sessionId);
    else owned.set(slot, [owner.sessionId]);
  }
  return workspaces.map(workspace => ({
    ...workspace,
    sessionIds: [...new Set([
      ...workspace.sessionIds.filter(id => !ids.has(id)),
      ...owned.get(workspace.workspaceId + '\u0000' + workspace.path) ?? [],
    ])],
  }));
}
