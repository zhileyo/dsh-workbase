import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Command } from '../shared/commands.js';
import { defaultDetail, emptyMark, type HostSession, type Project, type Snapshot, type Todo } from '../shared/model.js';
import type { ClientPort, UiMemory } from './api.js';
import { dateText, folderName, Icon, IconButton, Menu, Picker, Tabs } from './ui.js';
import { priorityBadgeLabels, priorityLabels, todoAttachments, type Priority } from '../shared/todo.js';
import { TodoToolbar } from './TodoToolbar.js';
import { projectMenuItems } from './project-menu.js';
import { t } from './i18n.js';

/** 待办行内变量的名字就是 t，这里固定住 i18n 的 t，避免被同名的待办参数遮蔽。 */
const priorityBadge = (priority: NonNullable<Priority>) => t(priorityBadgeLabels[priority]);

export type SessionFilter = 'active' | 'archived' | 'favorite';

// 当前筛选范围内的会话：活跃只允许空闲未归档；归档页允许全部归档；收藏页按收藏标记。
export function pickableSessions(sessions: HostSession[], projectArchived: boolean, filter: SessionFilter = 'active', favoriteIds?: Set<string>) {
  if (projectArchived) return [];
  return sessions.filter(s => filter === 'archived' ? s.archived
    : filter === 'favorite' ? favoriteIds?.has(s.sessionId) ?? false
      : !s.running && !s.archived);
}

// 会话被归档、移走或开始运行后，把失效项移出选择；成员未变时保留原 Set，避免无谓重渲染。
export function keepPickable(picked: Set<string>, sessions: HostSession[], projectArchived: boolean, filter: SessionFilter = 'active', favoriteIds?: Set<string>) {
  const next = new Set(pickableSessions(sessions, projectArchived, filter, favoriteIds).filter(s => picked.has(s.sessionId)).map(s => s.sessionId));
  return next.size === picked.size ? picked : next;
}

// 批量操作逐条执行，单条失败不阻断其余项；返回失败项，调用方刷新后保留它们。
export async function collectFailures(ids: string[], action: (id: string) => Promise<unknown>) {
  const failed: string[] = [];
  for (const id of ids) await action(id).catch(() => { failed.push(id); });
  return failed;
}

export interface DetailProps {
  project: Project; snapshot: Snapshot; api: ClientPort; memory: UiMemory; busy: boolean;
  mutate(command: Command): Promise<boolean>; run(action: () => Promise<void>, successNotice?: string): Promise<boolean>;
  navigate(projectId: string | null): void; rename(project: Project): void;
  edit(todo: Todo): void; remove(todo: Todo): void;
  createTodo?(): void;
  archive(session: HostSession): void; renameSession(session: HostSession): void;
  deleteSession?(session: HostSession): void;
  deleteSessions?(sessions: HostSession[]): void;
  removeProject(project: Project): void; notify(message: string): void;
  migration?(project: Project, records: boolean): void;
  showSession(session: HostSession): void;
}
export function Detail({ project: p, snapshot, api, memory, busy, mutate, run, navigate, rename, edit, remove, createTodo, archive, renameSession, deleteSession, deleteSessions, removeProject, notify, showSession, migration }: DetailProps) {
  const saved = memory.detail(p.projectId);
  const [draft, setDraft] = useState(saved.draft);
  const [todoQuery, setTodoQuery] = useState('');
  const [todoPriority, setTodoPriority] = useState<Priority | 'all'>('all');
  const [tab, setTab] = useState(saved.tab);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  // 滚动与草稿输入每帧都会变，先攒在内存里，停止输入 150ms 或离开项目时一次落盘。
  const pendingMemory = useRef<Partial<Record<'sessions' | 'pending' | 'done' | 'draft', string | number>>>({});
  const memoryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flushMemory = () => {
    if (memoryTimer.current !== undefined) { clearTimeout(memoryTimer.current); memoryTimer.current = undefined; }
    const pending = pendingMemory.current;
    if (pending.sessions !== undefined) saved.sessions = pending.sessions as number;
    if (pending.pending !== undefined) saved.pending = pending.pending as number;
    if (pending.done !== undefined) saved.done = pending.done as number;
    if (pending.draft !== undefined) saved.draft = pending.draft as string;
    pendingMemory.current = {};
  };
  const scheduleMemory = (key: 'sessions' | 'pending' | 'done' | 'draft', value: string | number) => {
    pendingMemory.current[key] = value;
    if (memoryTimer.current !== undefined) return;
    memoryTimer.current = setTimeout(() => { memoryTimer.current = undefined; flushMemory(); }, 150);
  };
  useEffect(() => () => { flushMemory(); memory.flush(); }, [memory]);
  const togglePick = (sessionId: string) => setPicked(current => {
    const next = new Set(current);
    if (next.has(sessionId)) next.delete(sessionId); else next.add(sessionId);
    return next;
  });
  const [ratioPreview, setRatioPreview] = useState<number | null>(null);
  const [undo, setUndo] = useState<{ todo: Todo; previousDone: boolean } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(timer);
  }, [undo]);
  const prefs = snapshot.preferences.detail[p.projectId] ?? defaultDetail();
  useEffect(() => {
    const favoriteIds = new Set(p.sessions.filter(s => (snapshot.sessionMarks[s.sessionId] ?? emptyMark()).favorite).map(s => s.sessionId));
    setPicked(current => keepPickable(current, p.sessions, p.archived, prefs.sessionFilter, favoriteIds));
  }, [p.projectId, p.archived, p.sessions, prefs.sessionFilter, snapshot.sessionMarks]);
  const ratio = ratioPreview ?? prefs.ratio;
  const sessionList = useRef<HTMLDivElement>(null);
  const pendingList = useRef<HTMLDivElement>(null);
  const doneList = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(memory.targetTodo);
  const setPrefs = (patch: Partial<typeof prefs>) => mutate({ op: 'preferences', patch: { detail: { [p.projectId]: { ...prefs, ...patch } } } });
  useLayoutEffect(() => {
    if (sessionList.current) sessionList.current.scrollTop = saved.sessions;
    if (pendingList.current) pendingList.current.scrollTop = saved.pending;
    if (doneList.current) doneList.current.scrollTop = saved.done;
  }, []);
  useLayoutEffect(() => {
    const id = memory.targetTodo;
    if (!id || !p.todos.some(t => t.id === id)) return;
    setTarget(id); setTab('todos'); saved.tab = 'todos';
    const timer = setTimeout(() => {
      document.getElementById(`wb-todo-${id}`)?.scrollIntoView({ block: 'center' });
      document.getElementById(`wb-todo-${id}`)?.querySelector<HTMLButtonElement>('.wb-todo-title')?.focus();
      memory.targetTodo = undefined;
    }, 220);
    return () => clearTimeout(timer);
  }, [snapshot.revision, prefs.group, p.projectId]);
  const sessions = p.sessions.filter(s => {
    const mark = snapshot.sessionMarks[s.sessionId] ?? emptyMark();
    return prefs.sessionFilter === 'favorite' ? mark.favorite : s.archived === (prefs.sessionFilter === 'archived');
  }).sort((a,b) => Number((snapshot.sessionMarks[b.sessionId] ?? emptyMark()).pinned) - Number((snapshot.sessionMarks[a.sessionId] ?? emptyMark()).pinned) || b.updatedAt - a.updatedAt);
  const favoriteIds = new Set(p.sessions.filter(s => (snapshot.sessionMarks[s.sessionId] ?? emptyMark()).favorite).map(s => s.sessionId));
  const selectableSessions = pickableSessions(sessions, p.archived, prefs.sessionFilter, favoriteIds);
  const pickedSessions = selectableSessions.filter(s => picked.has(s.sessionId));
  const allSelected = selectableSessions.length > 0 && pickedSessions.length === selectableSessions.length;
  const partiallySelected = pickedSessions.length > 0 && !allSelected;
  const toggleAll = () => setPicked(allSelected ? new Set() : new Set(selectableSessions.map(s => s.sessionId)));
  // 「移动到」子菜单的目标：其他未归档项目。项目一多也只展开这一层，菜单高度不变。
  const targets = snapshot.projects.filter(x => x.projectId !== p.projectId && !x.archived);
  const markPicked = (value: boolean, success: string, failure: string) => {
    const ids = pickedSessions.map(s => s.sessionId);
    void run(async () => {
      const failed = await collectFailures(ids, id => mutate({ op: 'mark', projectId: p.projectId, sessionId: id, field: 'favorite', value }));
      // 收藏不离开当前列表，成功的仍保留；只把失败项留下，避免重复操作。
      setPicked(new Set(failed));
      if (failed.length) throw new Error(failure);
    }, success);
  };
  const archivePicked = () => {
    const ids = pickedSessions.map(s => s.sessionId);
    void run(async () => {
      const failed = await collectFailures(ids, id => api.archiveSession(id, true));
      // 成功的移出选择；失败的留着，用户可以直接重试，不用重新勾一遍。
      setPicked(new Set(failed));
      if (failed.length) throw new Error(`有 ${failed.length} 条会话归档失败，其余已归档；失败的仍保留在选择中`);
    }, `已归档 ${ids.length} 条会话`);
  };
  const restorePicked = () => {
    const ids = pickedSessions.map(s => s.sessionId);
    void run(async () => {
      const failed = await collectFailures(ids, id => api.archiveSession(id, false));
      setPicked(new Set(failed));
      if (failed.length) throw new Error(`有 ${failed.length} 条会话恢复失败，其余已恢复；失败的仍保留在选择中`);
    }, `已恢复 ${ids.length} 条会话`);
  };
  const toggle = async (todo: Todo) => {
    const siblings = p.todos.filter(t => t.done === todo.done);
    const index = siblings.findIndex(t => t.id === todo.id);
    const next = siblings[index + 1] ?? siblings[index - 1];
    if (await mutate({ op: 'update', projectId: p.projectId, id: todo.id, expectedVersion: todo.version, done: !todo.done })) {
      setUndo({ todo: { ...todo, version: todo.version + 1 }, previousDone: todo.done });
      setTarget(undefined);
      requestAnimationFrame(() => {
        const focus = next ? document.getElementById(`wb-todo-${next.id}`)?.querySelector<HTMLButtonElement>('.wb-complete') : input.current;
        focus?.focus();
      });
    }
  };
  const matchesTodo = (t: Todo) => (todoPriority === 'all' || t.priority === todoPriority)
    && `${t.title}\n${t.note}`.toLocaleLowerCase().includes(todoQuery.trim().toLocaleLowerCase());
  const filteringTodos = !!todoQuery.trim() || todoPriority !== 'all';
  const todoRows = (done: boolean) => {
    const order = { high: 0, medium: 1, low: 2 };
    const todos = p.todos.filter(t => t.done === done && matchesTodo(t))
      .sort((a,b) => done ? (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt)
        : (a.priority ? order[a.priority] : 3) - (b.priority ? order[b.priority] : 3) || b.updatedAt - a.updatedAt);
    return todos.length ? todos.map(t => <article key={t.id} id={`wb-todo-${t.id}`} className={`wb-todo-row todo-row ${t.done ? 'completed' : ''} ${target === t.id ? 'wb-target' : ''}`}>
      <button className={`wb-complete todo-complete ${t.done ? 'wb-completed' : ''}`} type="button" disabled={busy || p.archived} aria-label={t.done ? `重新打开：${t.title}` : `完成：${t.title}`} onClick={() => void toggle(t)}>
        <span className="completion-circle"><Icon name="check"/></span>
      </button>
      <div className="wb-todo-body todo-copy">
        <button type="button" className="wb-todo-title todo-title wb-ellipsis" disabled={busy} title={p.archived ? `${t.title}（项目已归档，仅可查看）` : t.title} onClick={() => edit(t)}>{t.title}</button>
        <div className="todo-meta-line">{t.priority && <span className={`todo-priority ${t.priority}`}>{priorityBadge(t.priority)}</span>}
          <div className="todo-meta" title={`${t.creator === 'agent' ? 'Agent' : '用户'} 创建 · ${dateText(t.updatedAt)}`}>{t.creator === 'agent' ? 'Agent' : '用户'} 创建 · {dateText(t.updatedAt)}</div>
          {todoAttachments(t).length > 0 && <span className="todo-attachment-count" role="img" aria-label={`${todoAttachments(t).length} 个附件`} title={`${todoAttachments(t).length} 个附件`}><Icon name="paperclip" size={12}/><span aria-hidden="true">{todoAttachments(t).length}<span className="todo-attachment-unit"> 个附件</span></span></span>}</div>
      </div>
      {!p.archived && <IconButton name="trash" label={`删除待办：${t.title}`} className="more todo-delete" disabled={busy} onClick={() => remove(t)}/>}
    </article>) : <div className="wb-empty empty"><Icon name="stats-todos"/><h3>{filteringTodos ? '没有符合条件的待办' : done ? '暂无已完成待办' : '暂无待办'}</h3><p>{filteringTodos ? '试试其他搜索词。' : done ? '完成的待办会显示在这里。' : '记录下一步或在对话中让 Agent 创建。'}</p></div>;
  };
  return <main className="wb-detail main detail-main">
    <div className="detail-project-header">
    <div className="wb-detail-heading detail-project-line"><nav className="breadcrumb" aria-label="项目导航"><button type="button" className="flat" onClick={() => navigate(null)}>主页</button><span className="breadcrumb-divider"><Icon name="chevron"/></span><span className="detail-project-symbol"><Icon name="folder"/></span>
      <button type="button" className="wb-project-title detail-project-name" title={p.archived ? `${p.title} · 已归档` : `${p.title} · 点击重命名`} onClick={p.archived ? undefined : () => rename(p)}><span>{p.title}</span>{!p.archived && <Icon name="pencil"/>}</button></nav>
      <div className="heading-actions">
      <Menu label="项目更多操作" disabled={busy} items={projectMenuItems(p, {
        favorite: (project, value) => { void mutate({ op: 'mark', projectId: project.projectId, field: 'favorite', value }); },
        openDirectory: project => { void api.revealDirectory(project.projectId).then(ok => { if (!ok) notify('暂时无法打开目录，请复制路径后手动打开'); }); },
        rename,
        removeProject,
        archive: (project, archived) => { void mutate({ op: 'archive-project', projectId: project.projectId, archived }); },
        migration: (project, records) => migration?.(project, records),
        copyPath: project => { void run(() => navigator.clipboard.writeText(project.path), '完整路径已复制'); },
      })}/></div>
    </div>
    <div className="wb-detail-context detail-project-info"><div className="detail-project-context">
      <div className="theme-select-project-switch"><Picker variant="project-switch" label={`切换项目，当前 ${p.title}，目录 ${p.path}`} value={p.projectId} onChange={navigate} disabled={busy} title={p.path}
        renderValue={() => <span className="directory-name"><Icon name="path-dots" size={14}/><span className="directory-label">{folderName(p.path)}</span></span>}
        renderDescription={path => <span className="directory-name"><Icon name="path-dots" size={14}/><span className="directory-label">{folderName(path)}</span></span>}
        options={snapshot.projects.map(p => ({ value: p.projectId, label: p.title, description: p.path }))}/></div>
      {p.updatedAt > 0 && <div className="detail-meta"><span title={`最近活动 · ${dateText(p.updatedAt)}`}>最近活动 · {dateText(p.updatedAt)}</span></div>}</div>
      <div className="wb-view-switch todo-view-switch">
        <IconButton name="list" label="两栏使用列表布局" active={snapshot.preferences.layout === 'list'} disabled={busy} onClick={() => void mutate({ op: 'preferences', patch: { layout: 'list' } })}/>
        <IconButton name="grid" label="两栏使用整体卡片布局" active={snapshot.preferences.layout === 'cards'} disabled={busy} onClick={() => void mutate({ op: 'preferences', patch: { layout: 'cards' } })}/>
      </div>
    </div></div>
    {p.archived && <div className="wb-feedback banner readonly" role="status"><Icon name="alert"/><span className="banner-body">项目已归档：业务只读，恢复后可继续编辑。会话保持归档时的状态，不能单独归档、重命名或新建。</span></div>}
    {!p.available && <div className="wb-feedback banner" role="status"><Icon name="alert"/><span className="banner-body">目录不可用：{p.path}。历史会话和待办仍可访问；请恢复原目录后使用顶部刷新重新检查。当前宿主尚不支持修改绑定目录。</span></div>}
    <div className="wb-mobile-tabs detail-panel-tabs"><Tabs label="项目内容" value={tab} options={[{ value: 'sessions', label: <>会话 <small>{p.sessions.length}</small></> }, { value: 'todos', label: <>待办 <small>{p.todos.filter(t => !t.done).length}</small></> }]} onChange={tab => { setTab(tab); saved.tab = tab; }}/></div>
    <div className="wb-detail-panels detail-content" data-layout={snapshot.preferences.layout} data-tab={tab} ref={panels} style={{ gridTemplateColumns: `minmax(280px,${ratio}fr) 24px minmax(240px,${100-ratio}fr)` }}>
      <section className="wb-panel wb-session-panel sessions" data-layout={snapshot.preferences.layout} aria-label="会话">
        <div className="wb-panel-header section-title"><h2>会话</h2><span className="number">{p.sessions.length}</span></div>
        <div className="wb-panel-toolbar session-tools"><Tabs label="会话范围" value={prefs.sessionFilter} options={[{ value: 'active', label: '活跃' }, { value: 'archived', label: '归档' }, { value: 'favorite', label: '收藏' }]} disabled={busy} onChange={sessionFilter => { setPicked(new Set()); void setPrefs({ sessionFilter }); }}/>
          <button type="button" className="wb-new new-session" disabled={busy || !p.available || p.archived} onClick={() => void run(() => api.newSession(p.workspaceId), '')}><Icon name="plus"/>新建会话</button>
        </div>
        <div className="wb-session-results detail-scroll" ref={sessionList} onScroll={e => { scheduleMemory('sessions', e.currentTarget.scrollTop); }}>
          {sessions.map(s => {
            const mark = snapshot.sessionMarks[s.sessionId] ?? emptyMark();
            return <article className={`wb-session-row session-row${picked.has(s.sessionId) ? ' selected' : ''}`} key={s.sessionId}>
              <span className="wb-session-select"><input type="checkbox" className="wb-session-check" aria-label={`选择会话：${s.title}`} checked={picked.has(s.sessionId)} disabled={busy || p.archived || (prefs.sessionFilter === 'active' && (s.running || s.archived))} onChange={() => togglePick(s.sessionId)}/></span>
              <div className="session-symbol"><Icon name="message-circle"/></div>
              <div className="session-body"><div className="wb-session-name entity-title"><button type="button" className="wb-session-title session-title wb-ellipsis" title={p.archived ? `${s.title} · 已归档，跳转已禁用` : s.title} disabled={p.archived} onClick={p.archived ? undefined : () => api.openSession(s.sessionId)}>{s.title}</button>
                <span className="entity-marks"><IconButton name="pin" className="wb-pin entity-mark-button" label={mark.pinned ? '取消置顶会话' : '置顶会话'} active={mark.pinned} disabled={busy} onClick={() => void mutate({ op: 'mark', projectId: p.projectId, sessionId: s.sessionId, field: 'pinned', value: !mark.pinned })}/></span>
              </div><div className="session-meta">{s.running && <span className="status running"><i className="status-dot"/>运行中</span>}{s.archived && <span>已归档</span>}<span>{dateText(s.updatedAt)}</span></div></div>
              <Menu label={`会话更多操作：${s.title}`} disabled={busy} items={p.archived ? [
                { label: '复制 SessionID', action: () => void run(() => navigator.clipboard.writeText(s.sessionId), '会话 ID 已复制') },
                { label: '会话预览', action: () => showSession(s) },
              ] : [
                { label: '重命名', action: () => renameSession(s) },
                ...(s.running || !targets.length ? [] : [{
                  label: '移动到',
                  children: targets.map(target => ({
                    label: target.title,
                    action: () => void mutate({ op: 'move-session', projectId: p.projectId, sessionId: s.sessionId, targetProjectId: target.projectId }),
                  })),
                }]),
                { label: mark.favorite ? '取消收藏' : '收藏会话', action: () => void mutate({ op: 'mark', projectId: p.projectId, sessionId: s.sessionId, field: 'favorite', value: !mark.favorite }) },
                { label: '复制 SessionID', action: () => void run(() => navigator.clipboard.writeText(s.sessionId), '会话 ID 已复制') },
                { label: '会话预览', action: () => showSession(s) },
                { label: s.archived ? '恢复会话' : '归档会话', action: () => { if (s.archived) void run(() => api.archiveSession(s.sessionId, false), '会话已恢复'); else if (!s.running) archive(s); } },
                { label: '永久删除会话', action: () => { if (s.running) notify('请先停止运行中的会话，再永久删除'); else deleteSession?.(s); }, danger: true },
              ].filter(item => !(s.running && item.label === t('归档会话')))}/>
            </article>;
          })}
          {!sessions.length && <div className="wb-empty empty"><Icon name="message-circle"/><h3>{prefs.sessionFilter === 'favorite' ? '暂无收藏会话' : '暂无会话'}</h3><p>使用上方「新建会话」开始推进项目。</p></div>}
        </div>
        {pickedSessions.length > 0 && <div className="wb-selection-bar" role="group" aria-label="已选会话操作">
          <input type="checkbox" className="wb-session-check" aria-label="全选可操作会话" checked={allSelected} ref={element => { if (element) element.indeterminate = partiallySelected; }} disabled={busy || !selectableSessions.length} onChange={toggleAll}/>
          <span className="wb-selection-count">{t('已选择 {p0} 项', { p0: pickedSessions.length })}</span>
          {prefs.sessionFilter === 'active' && <>
            <button type="button" className="wb-selection-action" disabled={busy} onClick={archivePicked}>{t('归档')}</button>
            <button type="button" className="wb-selection-action" disabled={busy} onClick={() => markPicked(true, `已收藏 ${pickedSessions.length} 条会话`, `有 ${pickedSessions.length} 条会话收藏失败，其余已收藏；失败的仍保留在选择中`)}>{t('收藏')}</button>
            <button type="button" className="wb-selection-action wb-danger" disabled={busy || !deleteSessions} onClick={() => deleteSessions?.(pickedSessions)}>{t('删除')}</button>
          </>}
          {prefs.sessionFilter === 'archived' && <>
            <button type="button" className="wb-selection-action" disabled={busy} onClick={restorePicked}>{t('恢复会话')}</button>
          </>}
          {prefs.sessionFilter === 'favorite' && <button type="button" className="wb-selection-action" disabled={busy} onClick={() => markPicked(false, `已取消收藏 ${pickedSessions.length} 条会话`, `有 ${pickedSessions.length} 条会话取消收藏失败，其余已取消收藏；失败的仍保留在选择中`)}>{t('取消收藏')}</button>}
        </div>}
      </section>
      <div className="wb-splitter detail-splitter" role="separator" aria-label="调整会话和待办比例" aria-orientation="vertical" aria-valuemin={40} aria-valuemax={70} aria-valuenow={ratio} tabIndex={0}
        onKeyDown={e => { if (busy) return; if (['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) { e.preventDefault(); void setPrefs({ ratio: e.key === 'Home' ? 65 : e.key === 'End' ? 70 : Math.max(40, Math.min(70, prefs.ratio + (e.key === 'ArrowRight' ? 2 : -2))) }); } }}
        onPointerDown={e => { if (busy) return; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const rect = panels.current!.getBoundingClientRect(); setRatioPreview(Math.max(40, Math.min(70, (e.clientX - rect.left) / rect.width * 100))); }}
        onPointerUp={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; e.currentTarget.releasePointerCapture(e.pointerId); void setPrefs({ ratio }).finally(() => setRatioPreview(null)); }}
        onPointerCancel={() => setRatioPreview(null)}><span/></div>
      <section className="wb-panel wb-todo-panel todos" data-layout={snapshot.preferences.layout} aria-label="待办">
        <div className="wb-panel-header section-title todos-heading"><h2>待办</h2><span className="number">{p.todos.filter(t => !t.done).length}</span><div className="todo-heading-actions">{undo && <button type="button" className="todo-undo-entry" disabled={busy} onClick={() => void mutate({ op: 'update', projectId: p.projectId, id: undo.todo.id, expectedVersion: undo.todo.version, done: undo.previousDone }).then(ok => { if (ok) setUndo(null); })}>撤销</button>}
          <details className="agent-permission"><summary aria-label="查看当前项目 Agent 权限"><Icon name="bot"/><span>Agent 权限{!snapshot.preferences.agentManageTodos || !p.agentCanChangeStatus ? ' · 受限' : ''}</span><span className="permission-chevron"><Icon name="down"/></span></summary><div className="agent-info"><strong>{snapshot.preferences.agentManageTodos ? '允许管理待办' : '仅允许查询待办'}</strong><p>{snapshot.preferences.agentManageTodos ? `Agent 可在当前项目创建、查询、编辑和删除待办${p.agentCanChangeStatus ? '，并修改完成状态' : '；旧项目状态修改权限仍关闭，保存全局设置后统一生效'}。` : 'Agent 仅可查询当前项目待办，不能创建、编辑、删除或修改完成状态。'}权限在「工作台设置 → 项目配置 → 全局设置」中统一调整。</p></div></details>
        </div></div>
        <TodoToolbar draft={draft} query={todoQuery} priority={todoPriority} busy={busy} archived={p.archived} inputRef={input}
          onDraftChange={value => { setDraft(value); scheduleMemory('draft', value); }} onQueryChange={setTodoQuery} onPriorityChange={setTodoPriority}
          onCreate={title => mutate({ op: 'create', projectId: p.projectId, title })} onFullCreate={createTodo}/>
        <div id="todo-results" className="wb-todo-groups" data-layout={snapshot.preferences.layout} data-group={prefs.group}>
          <button type="button" className="wb-group todo-group-toggle" aria-expanded={prefs.group === 'pending'} aria-controls="wb-pending" disabled={busy} onClick={() => void setPrefs({ group: prefs.group === 'pending' ? 'done' : 'pending' })}><span className="todo-group-chevron"><Icon name="chevron"/></span>待处理 · {p.todos.filter(t => !t.done && matchesTodo(t)).length}</button>
          <div id="wb-pending" className="wb-group-container todo-group-panel" aria-hidden={prefs.group !== 'pending'} {...(prefs.group !== 'pending' ? { inert: true } : {})}><div className="wb-group-scroll todo-group-scroll" ref={pendingList} onScroll={e => { scheduleMemory('pending', e.currentTarget.scrollTop); }}>{todoRows(false)}</div></div>
          <button type="button" className="wb-group todo-group-toggle completed-toggle" aria-expanded={prefs.group === 'done'} aria-controls="wb-done" disabled={busy} onClick={() => void setPrefs({ group: prefs.group === 'done' ? 'pending' : 'done' })}><span className="todo-group-chevron"><Icon name="chevron"/></span>已完成 · {p.todos.filter(t => t.done && matchesTodo(t)).length}</button>
          <div id="wb-done" className="wb-group-container todo-group-panel" aria-hidden={prefs.group !== 'done'} {...(prefs.group !== 'done' ? { inert: true } : {})}><div className="wb-group-scroll todo-group-scroll" ref={doneList} onScroll={e => { scheduleMemory('done', e.currentTarget.scrollTop); }}>{todoRows(true)}</div></div>
        </div>
      </section>
    </div>
  </main>;
}
