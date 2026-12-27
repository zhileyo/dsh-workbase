import { useEffect, useRef, useState } from 'react';
import type { Command } from '../shared/commands.js';
import type { Project, Snapshot, Todo } from '../shared/model.js';
import { defaultDetail } from '../shared/model.js';
import { priorityBadgeLabels, todoAttachments, type Priority } from '../shared/todo.js';
import { dateText, Icon, preventImeSubmit } from './ui.js';
import { errorText, t } from './i18n.js';

/** 会话页待办只依赖工作台既有的快照与命令通道；不复制项目归属与写入规则。 */
export interface SessionTodoClient {
  load(signal?: AbortSignal): Promise<Snapshot>;
  call(command: Command, signal?: AbortSignal): Promise<unknown>;
  subscribe?(listener: () => void): () => void;
  workspaceIdOf?(sessionId: string): string | undefined;
}

const PRIORITY_ORDER: Record<Exclude<Priority, null>, number> = { high: 0, medium: 1, low: 2 };

/** 当前会话归属的工作台项目：优先按项目会话列匹配，工作树会话再按工作区归属兜底。 */
export function findSessionProject(snapshot: Snapshot | null, sessionId: string, workspaceId?: string): Project | undefined {
  if (!snapshot) return undefined;
  const direct = snapshot.projects.find(project => project.sessions.some(session => session.sessionId === sessionId));
  if (direct) return direct;
  return workspaceId ? snapshot.projects.find(project => project.workspaceId === workspaceId) : undefined;
}

export function pendingTodos(todos: readonly Todo[]): Todo[] {
  return todos.filter(todo => !todo.done).slice().sort((a, b) =>
    (a.priority ? PRIORITY_ORDER[a.priority] : 3) - (b.priority ? PRIORITY_ORDER[b.priority] : 3) || b.updatedAt - a.updatedAt);
}

export function completedTodos(todos: readonly Todo[]): Todo[] {
  return todos.filter(todo => todo.done).slice().sort((a, b) =>
    (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt));
}

export const messageOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

/** 顶栏开关优先级：主开关关闭始终隐藏；手动切换只影响当前会话，否则由常驻设置决定。 */
export function resolveSessionTodoOpen(sessionId: string, enabled: boolean, persistent: boolean, manual: { sessionId: string; open: boolean } | null): boolean {
  if (!enabled) return false;
  return manual && manual.sessionId === sessionId ? manual.open : persistent;
}

/** 当前会话的官方右侧边栏是否展开；未选中的会话面板带 hidden，不误判为打开。 */
export function isSessionRightSidebarOpen(sessionId: string, root: ParentNode | null = typeof document !== 'undefined' ? document : null): boolean {
  if (!root || typeof root.querySelectorAll !== 'function') return false;
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-sidebar-right-open]'));
  return panels.some(panel => panel.getAttribute('data-sidebar-right-session') === sessionId
    && !(typeof panel.closest === 'function' && panel.closest('[hidden]')));
}

type UndoState =
  | { kind: 'toggle'; todo: Todo; previousDone: boolean; expiresAt: number }
  | { kind: 'delete'; token: string; title: string; expiresAt: number };

/** 项目待办的会话侧栏：分组、行内操作与项目详情共用同一套偏好和写入命令。 */
export function SessionTodoPanel({ project, snapshot, client, loadError, refresh, updateSnapshot, openProject, closing = false }: {
  project: Project;
  snapshot: Snapshot;
  client: SessionTodoClient;
  loadError: string;
  refresh(): Promise<void>;
  updateSnapshot(updater: (current: Snapshot) => Snapshot): void;
  openProject(projectId: string, todoId?: string): void;
  closing?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [undo, setUndo] = useState<UndoState | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = pendingTodos(project.todos);
  const done = completedTodos(project.todos);
  const detail = snapshot.preferences.detail[project.projectId] ?? defaultDetail();
  const group = detail.group;
  const readOnly = project.archived;

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(current => current === undo ? null : current), Math.max(0, undo.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [undo]);

  const patchTodos = (update: (todos: Todo[]) => Todo[]) => {
    updateSnapshot(view => ({
      ...view,
      projects: view.projects.map(item => item.projectId === project.projectId ? { ...item, todos: update(item.todos) } : item),
    }));
  };

  const focusTodo = (id: string | undefined) => {
    requestAnimationFrame(() => {
      const target = id ? document.getElementById(`wb-session-todo-${id}`)?.querySelector<HTMLButtonElement>('.wb-session-todo-complete') : null;
      (target ?? inputRef.current)?.focus({ preventScroll: !target });
    });
  };

  const switchGroup = async () => {
    if (busy) return;
    const nextGroup: 'pending' | 'done' = group === 'pending' ? 'done' : 'pending';
    const nextDetail = { ...defaultDetail(), ...detail, group: nextGroup };
    setBusy(true); setActionError('');
    try {
      await client.call({ op: 'preferences', patch: { detail: { [project.projectId]: nextDetail } } });
      updateSnapshot(view => ({
        ...view,
        preferences: { ...view.preferences, detail: { ...view.preferences.detail, [project.projectId]: nextDetail } },
      }));
    } catch (error) {
      setActionError(messageOf(error, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const createTodo = async () => {
    const title = draft.trim();
    if (!title || busy || readOnly) return;
    setBusy(true); setActionError(''); setUndo(null);
    try {
      const created = await client.call({ op: 'create', projectId: project.projectId, title }) as Todo;
      patchTodos(todos => todos.some(item => item.id === created.id) ? todos : [...todos, created]);
      setDraft('');
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (error) {
      setActionError(messageOf(error, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const toggleTodo = async (todo: Todo) => {
    if (busy || readOnly) return;
    const siblings = project.todos.filter(item => item.done === todo.done);
    const index = siblings.findIndex(item => item.id === todo.id);
    const next = siblings[index + 1] ?? siblings[index - 1];
    setBusy(true); setActionError(''); setUndo(null);
    try {
      const updated = await client.call({ op: 'update', projectId: project.projectId, id: todo.id, expectedVersion: todo.version, done: !todo.done }) as Todo;
      patchTodos(todos => todos.map(item => item.id === updated.id ? updated : item));
      setUndo({ kind: 'toggle', todo: updated, previousDone: todo.done, expiresAt: Date.now() + 5000 });
      focusTodo(next?.id);
    } catch (error) {
      setActionError(messageOf(error, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const removeTodo = async (todo: Todo) => {
    if (busy || readOnly) return;
    const siblings = project.todos.filter(item => item.done === todo.done);
    const index = siblings.findIndex(item => item.id === todo.id);
    const next = siblings[index + 1] ?? siblings[index - 1];
    setBusy(true); setActionError(''); setUndo(null);
    try {
      const result = (await client.call({ op: 'delete', projectId: project.projectId, id: todo.id, expectedVersion: todo.version })) as { deleted: boolean; undoToken: string; undoExpiresAt: number };
      patchTodos(todos => todos.filter(item => item.id !== todo.id));
      setUndo({ kind: 'delete', token: result.undoToken, title: todo.title, expiresAt: result.undoExpiresAt });
      focusTodo(next?.id);
    } catch (error) {
      setActionError(messageOf(error, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const undoLast = async () => {
    if (!undo || busy) return;
    const current = undo;
    setBusy(true); setActionError('');
    try {
      if (current.kind === 'toggle') {
        const restored = await client.call({ op: 'update', projectId: project.projectId, id: current.todo.id,
          expectedVersion: current.todo.version, done: current.previousDone }) as Todo;
        patchTodos(todos => todos.map(item => item.id === restored.id ? restored : item));
        setUndo(null);
        focusTodo(restored.id);
      } else {
        const restored = await client.call({ op: 'restore-deleted-todo', projectId: project.projectId, token: current.token }) as Todo;
        patchTodos(todos => todos.some(item => item.id === restored.id) ? todos : [...todos, restored]);
        setUndo(null);
        focusTodo(restored.id);
      }
    } catch (error) {
      setActionError(messageOf(error, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const displayError = actionError || loadError;
  const priorityBadge = (priority: NonNullable<Priority>) => t(priorityBadgeLabels[priority]);
  const renderRow = (todo: Todo) => {
    const attachments = todoAttachments(todo).length;
    const creator = todo.creator === 'agent' ? 'Agent' : t('用户');
    const creatorLine = t('{p0} 创建 · {p1}', { p0: creator, p1: dateText(todo.updatedAt) });
    const attachmentLabel = t('{p0} 个附件', { p0: attachments });
    return <article key={todo.id} id={`wb-session-todo-${todo.id}`} className={`wb-session-todo-row${todo.done ? ' is-done' : ''}`}>
      <button type="button" className="wb-session-todo-complete" disabled={busy || readOnly}
        aria-label={todo.done ? t('重新打开：{p0}', { p0: todo.title }) : t('完成：{p0}', { p0: todo.title })}
        onClick={() => void toggleTodo(todo)}>
        <span className="wb-session-todo-circle" aria-hidden="true"><Icon name="check" size={11}/></span>
      </button>
      <div className="wb-session-todo-main">
        <button type="button" className="wb-session-todo-title" disabled={busy}
          title={readOnly ? t('{p0}（项目已归档，仅可查看）', { p0: todo.title }) : todo.title}
          onClick={() => openProject(project.projectId, todo.id)}>{todo.title}</button>
        <div className="wb-session-todo-meta-line">
          {todo.priority && <span className={`wb-session-todo-priority ${todo.priority}`}>{priorityBadge(todo.priority)}</span>}
          <div className="wb-session-todo-meta" title={creatorLine}>{creatorLine}</div>
          {attachments > 0 && <span className="wb-session-todo-attachments" role="img" aria-label={attachmentLabel} title={attachmentLabel}>
            <Icon name="paperclip" size={12}/><span aria-hidden="true"><span className="wb-session-todo-attachment-count">{attachments}</span><span className="wb-session-todo-attachment-unit">{' ' + t('个附件').trimStart()}</span></span>
          </span>}
        </div>
      </div>
      {!readOnly && <button type="button" className="wb-session-todo-delete" disabled={busy}
        aria-label={t('删除待办：{p0}', { p0: todo.title })} title={t('删除待办：{p0}', { p0: todo.title })} onClick={() => void removeTodo(todo)}><Icon name="trash" size={14}/></button>}
    </article>;
  };
  const emptyState = (groupKey: 'pending' | 'done') => <div className="wb-session-todo-empty">
    <Icon name="stats-todos" size={22}/>
    <strong>{t(groupKey === 'pending' ? '暂无待办' : '暂无已完成待办')}</strong>
    <p>{t(groupKey === 'pending' ? '记录下一步或在对话中让 Agent 创建。' : '完成的待办会显示在这里。')}</p>
  </div>;

  return <aside id="wb-session-todos-panel" className="wb-session-todos" aria-label={t('项目待办')} data-closing={closing ? 'true' : undefined}>
    <div className="wb-session-todos-head">
      <span className="wb-session-todos-icon" aria-hidden="true"><Icon name="stats-todos" size={16}/></span>
      <div className="wb-session-todos-heading">
        <h2>{t('项目待办')}</h2>
        <p title={project.title}>{project.title} · {readOnly ? t('项目已归档 · 只读') : t('{p0} 项待处理', { p0: pending.length })}</p>
      </div>
    </div>
    <form className="wb-session-todo-add" onKeyDown={preventImeSubmit} onSubmit={event => { event.preventDefault(); void createTodo(); }}>
      <input ref={inputRef} type="text" maxLength={500} value={draft} disabled={busy || readOnly}
        aria-label={t('添加待办')} autoComplete="off"
        placeholder={readOnly ? t('项目已归档，恢复后可记录待办') : t('记下一步，按 Enter 添加…')}
        onChange={event => setDraft(event.target.value)}/>
      <button type="submit" disabled={busy || readOnly || !draft.trim()} aria-label={t('添加待办')} title={t('添加待办')}><Icon name="plus" size={15}/></button>
    </form>
    {displayError && <div className="wb-session-todo-message wb-session-todo-error" role="alert">
      <Icon name="alert" size={14}/><span>{errorText(displayError)}</span>
      {!actionError && <button type="button" onClick={() => { void refresh(); }}>{t('重试')}</button>}
    </div>}
    {undo && <div className="wb-session-todo-message wb-session-todo-undo" role="status">
      <span>{undo.kind === 'delete' ? t('已删除「{p0}」', { p0: undo.title }) : undo.todo.done ? t('已完成「{p0}」', { p0: undo.todo.title }) : t('已重新打开「{p0}」', { p0: undo.todo.title })}</span>
      <button type="button" disabled={busy} onClick={() => void undoLast()}>{t('撤销')}</button>
    </div>}
    <div className="wb-session-todo-groups" data-group={group}>
      <button type="button" className="wb-session-todo-group-toggle" aria-expanded={group === 'pending'} aria-controls="wb-session-todo-pending"
        disabled={busy} onClick={() => void switchGroup()}>
        <span className="wb-session-todo-group-chevron" aria-hidden="true"><Icon name="chevron" size={12}/></span>
        <span>{t('待处理')} · {pending.length}</span>
      </button>
      <div id="wb-session-todo-pending" className="wb-session-todo-group-panel" aria-hidden={group !== 'pending'} {...(group !== 'pending' ? { inert: true } : {})}>
        <div className="wb-session-todo-scroll">{pending.length ? pending.map(renderRow) : emptyState('pending')}</div>
      </div>
      <button type="button" className="wb-session-todo-group-toggle wb-session-todo-done-toggle" aria-expanded={group === 'done'} aria-controls="wb-session-todo-done"
        disabled={busy} onClick={() => void switchGroup()}>
        <span className="wb-session-todo-group-chevron" aria-hidden="true"><Icon name="chevron" size={12}/></span>
        <span>{t('已完成')} · {done.length}</span>
      </button>
      <div id="wb-session-todo-done" className="wb-session-todo-group-panel" aria-hidden={group !== 'done'} {...(group !== 'done' ? { inert: true } : {})}>
        <div className="wb-session-todo-scroll">{done.length ? done.map(renderRow) : emptyState('done')}</div>
      </div>
    </div>
    <div className="wb-session-todo-foot">
      <button type="button" className="wb-session-todo-link" onClick={() => openProject(project.projectId)}>
        <span>{t('在工作台打开项目待办')}</span><Icon name="chevron" size={12}/>
      </button>
    </div>
  </aside>;
}
