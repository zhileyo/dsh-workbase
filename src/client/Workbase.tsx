import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import type { Command } from '../shared/commands.js';
import type { ProjectInitializationResult } from '../shared/project-initialization.js';
import type { HostSession, Preferences, Project, SessionPreview, Snapshot, Todo } from '../shared/model.js';
import { readSnapshot, type ClientPort, type UiMemory } from './api.js';
import { themeStyle } from './theme.js';
import { Home, StatsOverview } from './Home.js';
import { Detail } from './Detail.js';
import { Search } from './Search.js';
import { Settings } from './Settings.js';
import { dateText, Icon, IconButton, Modal, Picker, preventImeSubmit, type ModalState, type Notify } from './ui.js';
import { DirectoryInput } from './DirectoryInput.js';
import { cloneTargetName, cloneUrlIssue } from '../shared/project-clone.js';
import { cloneCompletedMessages, cloneInProgress } from './clone-tasks.js';
import { Brand } from './Brand.js';
import { TodoDetail } from './TodoDetail.js';
import { errorText, languageTag, useWorkbaseLocale } from './i18n.js';
import type { Diagnosis } from '../shared/diagnostics.js';
import { fallbackDiagnosis } from './DiagnosticsPanel.js';
import { SkillsPanel } from './SkillsPanel.js';
import { McpPanel } from './McpPanel.js';
import { RssPanel } from './RssPanel.js';
import { OverviewNavigation, type OverviewTab } from './OverviewNavigation.js';
import type { ExtensionTab } from './ExtensionSettings.js';
import { MigrationPanel } from './MigrationPanel.js';
import { captureScrollPositions, restoreFocus, restoreScrollPositions, type ScrollPosition } from './focus-restore.js';

/** 关闭守卫：子面板（设置、扩展管理）把自己的守卫注册进来，关闭前由父级统一询问。 */
function useCloseGuard() {
  const guard = useRef<(() => Promise<boolean>) | null>(null);
  const register = useCallback((next: (() => Promise<boolean>) | null) => { guard.current = next; }, []);
  /** 没有注册守卫就是「可以关闭」；注册了就只认守卫的结论。 */
  const confirm = () => guard.current?.() ?? Promise.resolve(true);
  return { register, confirm };
}
/** 概览里会被内容切换重建的滚动容器。 */
const MANAGER_SCROLLERS = '.settings-content,.integration-records,.integration-groups';
/** 设置恢复成功后的统一回执：概览内嵌与独立弹窗共用同一句。 */
const RESTORED_NOTICE = '工作台状态已恢复，原数据已保留回滚副本';
/** 设置面板与宿主接线无关的挂载属性：调用通道、目录选择与 Markdown 渲染两处一致。 */
const settingsHostProps = (api: ClientPort) => ({ call: api.call, pickDirectory: api.pickDirectory, renderMarkdown: api.renderMarkdown, embedded: true });
/** 各类弹窗的标题：只在表里出现一次，不在 JSX 里按 kind 反复三元。 */
const DIALOG_TITLES = {
  add: '添加项目', archive: '归档会话', 'delete-session': '永久删除会话？', 'remove-project': '移除项目？',
  'rename-session': '重命名会话', rename: '重命名项目', settings: '工作台设置',
} satisfies Record<Exclude<DialogState['kind'], 'read-session'>, string>;

type DialogState = { kind: 'rename'; project: Project }
  | { kind: 'archive'; session: HostSession } | { kind: 'rename-session'; session: HostSession; projectId: string }
  | { kind: 'delete-session'; session: HostSession; projectId: string }
  | { kind: 'remove-project'; project: Project } | { kind: 'read-session'; project: Project; session: HostSession } | { kind: 'settings' } | { kind: 'add' };
function savedMessage(command: Command): string {
  switch (command.op) {
    case 'preferences': return '';
    case 'settings': return '设置已保存';
    case 'create': return '待办已添加';
    case 'update': return command.done === true ? '待办已完成' : command.done === false ? '待办已重新打开' : '待办已更新';
    case 'delete': return '待办已删除';
    case 'restore-deleted-todo': return '待办已恢复';
    case 'rename': return '项目名称已更新';
    case 'rename-session': return '会话名称已更新';
    case 'delete-session': return '会话已永久删除';
    case 'remove-project': return '项目已移除，本地目录与历史数据已保留';
    case 'archive-project': return command.archived ? '项目已归档，恢复后可继续编辑' : '项目已恢复';
    case 'permission': return '项目权限已更新';
    case 'binding': return command.choice === 'restore' ? '原项目已恢复' : '新项目已添加';
    case 'mark': return command.field === 'favorite' ? (command.value ? '已收藏' : '已取消收藏') : (command.value ? '已置顶' : '已取消置顶');
    default: return '操作已完成';
  }
}
const noUpdates = () => false;
const subscribeNoUpdates = () => () => {};
/** 仅替换管理内容，保持概览的遮罩、dialog及入场动画实例。 */
export function WorkbaseOverview({ kind, api, snapshot, busy, diagnosis, onReport, refresh, navigate, memory, navigation, notify, onClose, settings }: {
  kind: OverviewTab; api: ClientPort; snapshot: Snapshot; busy: boolean; diagnosis?: Diagnosis;
  onReport(report: Diagnosis): void; refresh(): Promise<void>; navigate(projectId: string): void;
  memory?: UiMemory; navigation?: ReactNode; notify: Notify; onClose(): void;
  settings?: Pick<ComponentProps<typeof Settings>, 'preview' | 'save' | 'pluginUpdateBusy' | 'dark' | 'onRestored'> & { resetPreview(): void };
}) {
  const [state, onModalState] = useState<ModalState>({ busy: false, suspended: false });
  const [extension, setExtension] = useState<ExtensionTab | null>(null);
  const [settingsState, setSettingsState] = useState<ModalState>({ busy: false, suspended: false });
  const managerRoot = useRef<HTMLDivElement>(null);
  const settingsRoot = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const positions = useRef<ScrollPosition[]>([]);
  const guard = useCloseGuard();
  const openSettings = (target: ExtensionTab) => {
    origin.current = document.activeElement as HTMLElement;
    positions.current = captureScrollPositions(managerRoot.current?.querySelectorAll<HTMLElement>(MANAGER_SCROLLERS) ?? []);
    setExtension(target);
  };
  useLayoutEffect(() => {
    if (extension) settingsRoot.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    else {
      restoreScrollPositions(positions.current);
      positions.current = [];
      restoreFocus(origin.current);
      origin.current = null;
    }
  }, [extension]);
  const returnToManager = () => {
    void guard.confirm().then(ok => {
      if (!ok) return;
      settings?.resetPreview();
      setExtension(null);
    });
  };
  const props = { api, projects: snapshot.projects, memory, navigation, notify, onClose, embedded: true, onModalState };
  const active = extension ? settingsState : state;
  const back = <IconButton name="back" label="返回管理" disabled={busy || active.busy} onClick={returnToManager}/>;
  return <Modal title={active.presentation?.title ?? (extension ? '工作台设置' : '工作台概览')} leading={active.presentation?.leading ?? (extension ? back : undefined)}
    drawer className={active.presentation?.className ?? (extension ? '' : 'stats-drawer')} busy={busy || active.busy} suspended={active.suspended}
    onClose={active.presentation?.onClose ?? (extension ? returnToManager : onClose)}>
    <div ref={managerRoot} hidden={!!extension} style={{ display: extension ? 'none' : 'contents' }}>
    {kind === 'skills' && <SkillsPanel {...props} onSettings={settings ? () => openSettings('skills') : undefined}/>}
    {kind === 'mcp' && <McpPanel {...props} onSettings={settings ? () => openSettings('mcp') : undefined}/>}
    {kind === 'rss' && <RssPanel {...props} recentDays={snapshot.preferences.home.statDays} onSettings={settings ? () => openSettings('rss') : undefined}/>}
    {kind !== 'skills' && kind !== 'mcp' && kind !== 'rss' && <StatsOverview {...props} stat={kind} snapshot={snapshot} busy={busy}
      diagnosis={diagnosis ?? snapshot.diagnostics ?? fallbackDiagnosis(snapshot)} onReport={onReport} refresh={refresh} navigate={navigate}/>}
    </div>
    {extension && settings && <div ref={settingsRoot} style={{ display: 'contents' }}><Settings {...settings} {...settingsHostProps(api)} snapshot={snapshot} busy={busy} initialExtension={extension} onClose={returnToManager} registerCloseGuard={guard.register} notify={notify}
      onModalState={setSettingsState}/></div>}
  </Modal>;
}
export function Workbase({ api, memory }: { api: ClientPort; memory: UiMemory }) {
  useWorkbaseLocale();
  const pluginUpdateBusy = useSyncExternalStore(
    api.pluginUpdateBusy?.subscribe ?? subscribeNoUpdates,
    api.pluginUpdateBusy?.getSnapshot ?? noUpdates,
    noUpdates,
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialogErrorId = useId();
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'info'; undo?: { projectId: string; token: string; expiresAt: number } } | null>(null);
  const notify = useCallback((message: string, tone: 'success' | 'info' = 'info') => setNotice({ message, tone }), []);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [migration, setMigration] = useState<{ project: Project; records: boolean } | null>(null);
  const [settingsModal, setSettingsModal] = useState<ModalState>({ busy: false, suspended: false });
  const [overview, setOverview] = useState<OverviewTab | null>(null);
  const [freshDiagnosis, setFreshDiagnosis] = useState<{ snapshot: Snapshot; report: Diagnosis } | null>(null);
  const diagnosis = freshDiagnosis?.snapshot === snapshot ? freshDiagnosis?.report : undefined;
  const overviewNavigation = overview && <OverviewNavigation value={overview} onChange={setOverview} onClose={() => setOverview(null)}/>;
  const [todoDialog, setTodoDialog] = useState<{ projectId: string; todo?: Todo } | null>(null);
  const [themePreview, setThemePreview] = useState<Preferences['theme'] | null>(null);
  // 暗色属性读取做了兜底：服务端渲染没有 document，客户端挂载后由订阅同步。
  const [dark, setDark] = useState(() => {
    try { return document.body.hasAttribute('data-ds-dark-theme') || document.documentElement.hasAttribute('data-ds-dark-theme'); }
    catch { return false; }
  });
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const working = useRef(false);
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const view = await readSnapshot(api, controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      setSnapshot(previous => !previous || view.revision >= previous.revision ? view : previous);
      setError('');
    } catch (error) {
      if (controller.signal.aborted || !mounted.current) return;
      setError(error instanceof Error ? error.message : '读取失败');
      throw error;
    }
  }, [api]);
  // 克隆是后台任务：进行中把轮询从 15s 缩到 2s，卡片进度才跟得上。
  const cloning = cloneInProgress(snapshot?.cloning);
  useEffect(() => {
    mounted.current = true;
    void load().catch(() => {});
    const refresh = () => { if (!working.current && document.visibilityState !== 'hidden') void load().catch(() => {}); };
    const unsubscribe = api.subscribe(refresh);
    const interval = window.setInterval(refresh, cloning ? 2000 : 15000);
    window.addEventListener('focus', refresh);
    const observer = new MutationObserver(() => setDark(document.body.hasAttribute('data-ds-dark-theme') || document.documentElement.hasAttribute('data-ds-dark-theme')));
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
    return () => { mounted.current = false; request.current?.abort(); unsubscribe(); clearInterval(interval); window.removeEventListener('focus', refresh); observer.disconnect(); };
  }, [api, load, cloning]);
  const cloneSeen = useRef<{ ready: boolean; ids: Set<string> }>({ ready: false, ids: new Set() });
  useEffect(() => {
    // 第一份快照只记不报：刷新页面时不把上一次克隆的结果再弹一遍。
    const tasks = snapshot?.cloning;
    if (!cloneSeen.current.ready) { cloneSeen.current.ready = true; for (const task of tasks ?? []) cloneSeen.current.ids.add(task.id); return; }
    for (const message of cloneCompletedMessages(cloneSeen.current.ids, tasks))
      notify(message, message.includes('已克隆并添加') ? 'success' : 'info');
  }, [snapshot, notify]);
  useEffect(() => {
    if (snapshot) memory.theme = snapshot.preferences.theme;
  }, [snapshot, memory]);
  useEffect(() => {
    if (!notice) return;
    const duration = notice.undo ? Math.max(0, notice.undo.expiresAt - Date.now())
      : notice.tone === 'success' ? 3500 : Math.min(10000, Math.max(5000, notice.message.length * 120));
    const timer = setTimeout(() => setNotice(null), duration);
    return () => clearTimeout(timer);
  }, [notice]);
  const run = async (action: () => Promise<unknown>, successNotice = '操作已完成'): Promise<boolean> => {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    let committed = false;
    let receipt = '';
    try {
      const result = await action();
      if (result === false) receipt = '项目已存在，原有数据已保留';
      else { committed = true; receipt = successNotice; }
      if (mounted.current) { await load(); if (receipt) notify(receipt, committed ? 'success' : 'info'); }
      return true;
    } catch (error) {
      // 写入已落盘时回执仍走 Toast；顶部横幅只保留刷新失败与数据陈旧说明，不重复回执。
      if (mounted.current) {
        if (receipt) notify(receipt, committed ? 'success' : 'info');
        setError(`${committed ? '刷新失败：' : ''}${error instanceof Error ? error.message : '操作失败'}`);
      }
      return committed;
    } finally { working.current = false; if (mounted.current) setBusy(false); }
  };
  const mutate = (command: Command) => run(() => api.call(command), savedMessage(command));
  const removeTodo = async (todo: Todo) => {
    let result: { undoToken: string; undoExpiresAt: number } | undefined;
    const ok = await run(async () => {
      result = await api.call({ op: 'delete', projectId: todo.projectId, id: todo.id, expectedVersion: todo.version }) as typeof result;
    }, '');
    if (ok && mounted.current && result) {
      setNotice({ message: '待办已删除', tone: 'success', undo: { projectId: todo.projectId, token: result.undoToken, expiresAt: result.undoExpiresAt } });
      requestAnimationFrame(() => document.getElementById('todo-title')?.focus());
    }
  };
  const navigate = (projectId: string | null) => { void mutate({ op: 'preferences', patch: { selectedProject: projectId } }); };
  const selected = snapshot?.projects.find(p => p.projectId === snapshot.preferences.selectedProject);
  useLayoutEffect(() => {
    api.projectSidebar?.select(selected ? {
      projectId: selected.projectId, workspaceId: selected.workspaceId, path: selected.path, available: selected.available,
    } : null);
    return () => api.projectSidebar?.select(null);
  }, [api, selected?.projectId, selected?.workspaceId, selected?.path, selected?.available]);
  const guard = useCloseGuard();
  const close = () => {
    const finish = () => { setDialog(null); setThemePreview(null); };
    // 设置弹窗可能因未保存的编辑拦下关闭，守卫结果说了算；其余弹窗直接关。
    if (dialog?.kind === 'settings') void guard.confirm().then(ok => { if (ok) finish(); });
    else finish();
  };
  // 弹窗标题查表、主体按 kind 分支：同一 kind 不再在 JSX 里被判四次。
  const dialogTitle = (state: DialogState, settingsTitle?: string) => state.kind === 'settings'
    ? settingsTitle ?? DIALOG_TITLES.settings
    : state.kind === 'read-session' ? DIALOG_TITLES.settings /* read-session 不经过 Modal 外壳，标题只用于查表完整性 */
    : DIALOG_TITLES[state.kind];
  const dialogBody = (state: DialogState, view: Snapshot) => {
    switch (state.kind) {
      case 'add': return <AddProject api={api} root={view.preferences.root} busy={busy} save={async (path, name) => {
        let result: { duplicate: boolean; initialization?: ProjectInitializationResult } | undefined;
        const ok = await run(async () => {
          result = await api.call({ op: 'add-project', path, ...(name ? { name } : {}) }) as typeof result;
          return !result?.duplicate;
        }, '');
        if (ok && mounted.current && result && !result.duplicate) notify(result.initialization
          ? `项目已添加，补齐 ${result.initialization.created.length} 项，保留 ${result.initialization.preserved.length} 项`
          : '项目已添加', 'success');
        return ok;
      }} clone={async input => {
        // 不走 run()：克隆失败（地址、凭据、同名目录）要留在表单里改输入，不是 Toast。
        await api.call({ op: 'clone-project', ...input });
        if (mounted.current) await load().catch(() => {});
        return true;
      }} onClose={close} describedBy={error ? dialogErrorId : undefined}/>;
      case 'settings': return <Settings snapshot={view} busy={busy} pluginUpdateBusy={pluginUpdateBusy} preview={setThemePreview} save={mutate} onClose={close} dark={dark} {...settingsHostProps(api)} registerCloseGuard={guard.register} onModalState={setSettingsModal} notify={notify}
        describedBy={error ? dialogErrorId : undefined} onRestored={() => { close(); void load().catch(() => {}); notify(RESTORED_NOTICE, 'success'); }}/>;
      case 'delete-session': return <><p className="dialog-description">永久删除「{state.session.title}」及其子 Agent 会话、转录与附件缓存。此操作无法撤销，独立的 fork 会话会保留。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-danger" disabled={busy || state.session.running} onClick={() => void mutate({ op: 'delete-session', projectId: state.projectId, sessionId: state.session.sessionId }).then(ok => { if (ok) close(); })}>永久删除</button></footer></>;
      case 'remove-project': return <><p className="dialog-description">移除「{state.project.title}」的 Harness 注册。保留本地目录、待办与历史关联；重新添加同一目录可恢复。运行中会话必须先停止。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-danger" disabled={busy || state.project.sessions.some(s => s.running)} onClick={() => void mutate({ op: 'remove-project', projectId: state.project.projectId }).then(ok => { if (ok) close(); })}>确认移除</button></footer></>;
      case 'rename-session': return <RenameForm key={state.session.sessionId} label="会话名称" initial={state.session.title} busy={busy} describedBy={error ? dialogErrorId : undefined}
        save={title => mutate({ op: 'rename-session', projectId: state.projectId, sessionId: state.session.sessionId, title })} onClose={close}/>;
      case 'rename': return <RenameForm key={state.project.projectId} label="项目名称" initial={state.project.title} busy={busy} describedBy={error ? dialogErrorId : undefined} path={state.project.path}
        save={title => mutate({ op: 'rename', projectId: state.project.projectId, title })} onClose={close}/>;
      case 'archive': return <><p className="wb-fulltext">归档「{state.session.title}」？会话保留，可以随时恢复。运行中的会话不会自动停止。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-primary" disabled={busy} onClick={() => void run(() => api.archiveSession(state.session.sessionId, true), '会话已归档，可随时恢复').then(ok => { if (ok) close(); })}>确认归档</button></footer></>;
      // 会话预览有独立弹窗（下面的 SessionPreviewDialog），不经过 Modal 外壳。
      case 'read-session': return null;
    }
  };
  // 只缓存服务端确认的主题，不缓存设置预览或明暗状态。
  const chosenTheme = themePreview ?? snapshot?.preferences.theme ?? memory.theme ?? 'violet';
  const lastActivity = Math.max(0, ...snapshot?.projects.map(p => p.updatedAt) ?? []);
  return <div lang={languageTag()} className={`wb ${chosenTheme === 'warm' ? 'c' : 'a'} ${chosenTheme} ${dark ? 'dark' : 'light'}`} data-style={chosenTheme === 'follow' ? 'dsh' : chosenTheme} data-theme={chosenTheme} data-dark={dark} style={themeStyle(chosenTheme, dark)}>
    <header className="wb-header app-header" style={!snapshot && !memory.theme ? { visibility: 'hidden' } : undefined}>
      <Brand/>
      <Search snapshot={snapshot} api={api} memory={memory} mutate={mutate} notify={notify}/>
      {snapshot && <button type="button" className="wb-sync sync flat" disabled={busy} title={`最近同步 ${dateText(snapshot.syncedAt)} · 点击刷新`} onClick={() => { if (!busy) void load().catch(() => {}); }}><i className="sync-dot"/><span>{error ? '同步中断' : '已同步'}</span>{lastActivity > 0 && <span className="header-activity">最近活动 · {dateText(lastActivity)}</span>}</button>}
      <div className="header-actions"><button type="button" className="header-add" aria-label="添加项目" title="添加项目" disabled={busy || !snapshot} onClick={() => setDialog({ kind: 'add' })}><Icon name="plus"/><span className="action-label">添加项目</span></button>
      <IconButton name="settings" label="工作台设置" disabled={!snapshot || busy} onClick={() => setDialog({ kind: 'settings' })}/>
      {selected && api.renderProjectSidebar?.()}
      </div>
    </header>
    {error && <div className="wb-feedback wb-error banner" role="alert"><Icon name="alert"/><span className="banner-body">{errorText(error)}{snapshot ? ` · 数据可能不是最新 · 上次同步 ${dateText(snapshot.syncedAt)}` : ''}</span><button type="button" onClick={() => void load().catch(() => {})} disabled={busy}>重试</button><IconButton name="close" label="关闭错误提示" onClick={() => setError('')}/></div>}
    {notice && <div className="wb-toast toast" data-tone={notice.tone} role="status" aria-live="polite" aria-atomic="true"><Icon name={notice.tone === 'success' ? 'check' : 'info'}/><span className="toast-message">{errorText(notice.message)}</span>{notice.undo && <button type="button" disabled={busy} onClick={() => { if (notice.undo) void mutate({ op: 'restore-deleted-todo', projectId: notice.undo.projectId, token: notice.undo.token }); }}>撤销</button>}<button type="button" className="toast-dismiss" aria-label="关闭提示" title="关闭提示" onClick={() => setNotice(null)}><Icon name="close" size={14}/></button></div>}
    {busy && <span className="wb-saving" role="status">保存中…</span>}
    {!snapshot && (error ? <div className="wb-empty" aria-busy={!error}>{error ? '暂时无法读取项目，请重试。' : '正在读取 Harness 项目…'}</div> : <div className="wb-skeleton" role="status" aria-label="正在读取项目"><span className="sr-only">正在读取 Harness 项目…</span>
      <i className="s-composer"/>
      <div className="s-row"><i/><i/><i/><i/></div>
      <div className="s-row s-projects"><i/><i/><i/></div>
    </div>)}
    {snapshot?.conflicts.map(conflict => <div className="wb-binding" key={conflict.workspaceId}><p>「{conflict.title}」目录重新注册，需确认项目身份：<span>{conflict.path}</span></p>
      <button type="button" disabled={busy} onClick={() => void mutate({ op: 'binding', projectId: conflict.projectId, workspaceId: conflict.workspaceId, choice: 'restore' })}>恢复原项目</button>
      <button type="button" disabled={busy} onClick={() => void mutate({ op: 'binding', projectId: conflict.projectId, workspaceId: conflict.workspaceId, choice: 'new' })}>作为新项目</button>
    </div>)}
    {snapshot && (selected ?
      <Detail key={selected.projectId} project={selected} snapshot={snapshot} api={api} memory={memory} busy={busy} mutate={mutate}
        run={run} navigate={navigate} rename={project => setDialog({ kind: 'rename', project })}
        edit={todo => setTodoDialog({ projectId: todo.projectId, todo })} remove={todo => { void removeTodo(todo); }}
        createTodo={() => setTodoDialog({ projectId: selected.projectId })}
        archive={session => setDialog({ kind: 'archive', session })}
        renameSession={session => setDialog({ kind: 'rename-session', session, projectId: selected.projectId })}
        deleteSession={session => setDialog({ kind: 'delete-session', session, projectId: selected.projectId })}
        removeProject={project => setDialog({ kind: 'remove-project', project })} notify={notify}
        migration={(project, records) => setMigration({ project, records })}
        showSession={session => setDialog({kind:'read-session',project:selected,session})}/>
      : <Home snapshot={snapshot} api={api} memory={memory} busy={busy} mutate={mutate} navigate={navigate} refresh={load}
          rename={project => setDialog({ kind: 'rename', project })} removeProject={project => setDialog({ kind: 'remove-project', project })} notify={notify} openOverview={setOverview} diagnosis={diagnosis}
          migration={(project, records) => setMigration({ project, records })}/>)}
    {migration && snapshot && <MigrationPanel api={api} project={snapshot.projects.find(p => p.projectId === migration.project.projectId) ?? migration.project}
      projects={snapshot.projects} revision={snapshot.revision} records={migration.records} onClose={() => setMigration(null)}
      onMigrated={async (targetProjectId, reverted) => { await load(); navigate(targetProjectId); notify(reverted ? '项目迁移已撤销' : '项目迁移已完成', 'success'); }}/>}
    {snapshot && overview && <WorkbaseOverview kind={overview} api={api} snapshot={snapshot} busy={busy} diagnosis={diagnosis}
      onReport={report => setFreshDiagnosis({ snapshot, report })} refresh={load} navigate={navigate}
      settings={{ preview: setThemePreview, resetPreview: () => setThemePreview(null), save: mutate, pluginUpdateBusy, dark,
        onRestored: () => { setOverview(null); setThemePreview(null); void load().catch(() => {}); notify(RESTORED_NOTICE, 'success'); } }}
      memory={memory} navigation={overviewNavigation} notify={notify} onClose={() => setOverview(null)}/>}
    {todoDialog && snapshot && (() => {
      const project = snapshot.projects.find(p => p.projectId === todoDialog.projectId);
      return project ? <TodoDetail key={todoDialog.todo?.id ?? `new-${project.projectId}`} api={api} project={project}
        initial={todoDialog.todo} refresh={load} onClose={() => setTodoDialog(null)}/> : null;
    })()}
    {dialog && snapshot && (dialog.kind === 'read-session' ?
      <SessionPreviewDialog api={api} project={dialog.project} session={dialog.session} onClose={close}/>
      : <Modal drawer={dialog.kind === 'settings'} title={dialogTitle(dialog, settingsModal.presentation?.title)}
        leading={dialog.kind === 'settings' ? settingsModal.presentation?.leading : undefined}
        className={dialog.kind === 'settings' ? settingsModal.presentation?.className : undefined}
        busy={busy} onClose={dialog.kind === 'settings' ? settingsModal.presentation?.onClose ?? close : close}>
      {error && <p id={dialogErrorId} className="wb-warning" role="alert">{errorText(error)}</p>}
      {dialogBody(dialog, snapshot)}
    </Modal>)}
  </div>;
}
// 会话快速预览：轻量信息 + 完整正文（交互参考 dsh-archive-manager 的只读预览）。
function SessionPreviewDialog({ api, project, session, onClose }: { api: ClientPort; project: Project; session: HostSession; onClose(): void }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; preview: SessionPreview }>({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.call({ op: 'session-preview', projectId: project.projectId, sessionId: session.sessionId }, controller.signal)
      .then(value => setState({ status: 'ready', preview: value as SessionPreview }))
      .catch(error => { if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : '预览读取失败' }); });
    return () => controller.abort();
  }, [api, project.projectId, session.sessionId, retry]);
  const preview = state.status === 'ready' ? state.preview : null;
  return <Modal title={preview?.title ?? session.title} className="session-preview-dialog" onClose={onClose}>
    <div className="session-preview-summary">
      <div className="session-preview-meta"><span className={`session-preview-status${session.running ? ' running' : ''}`}><Icon name={session.archived && !session.running ? 'archive' : 'clock'} size={13}/>{session.running ? '运行中' : session.archived ? '已归档 · 只读' : '未归档'}</span><span title={project.path}><Icon name="folder" size={13}/><span>{preview?.projectName ?? project.title}</span></span><span title={new Date(session.updatedAt).toLocaleString(languageTag())}><Icon name="clock" size={13}/>更新于 {dateText(session.updatedAt)}</span></div>
    </div>
    <div className="session-preview-body">
    {state.status === 'loading' && <div className="session-preview-empty" role="status"><p>正在读取会话内容…</p></div>}
    {state.status === 'error' && <div className="session-preview-empty" role="alert"><strong>暂时无法读取会话内容</strong><p className="wb-warning">{errorText(state.message)}</p><button type="button" onClick={() => { setState({ status: 'loading' }); setRetry(value => value + 1); }}>重新读取</button></div>}
    {preview && <div className="wb-preview-messages preview-messages" role="log" aria-label="会话内容">
      {preview.hasEarlier && <p className="wb-help preview-earlier">仅显示最近 40 条消息，更早内容请打开会话查看。</p>}
      {!preview.messages.length && <div className="session-preview-empty"><Icon name="message" size={24}/><strong>暂无可预览的正文</strong><p>会话还没有可显示的内容。</p></div>}
      {preview.messages.map(m => <article className="wb-preview-message preview-message" data-role={m.role} key={m.seq}>
        <div className="preview-role"><span aria-hidden="true">{m.role === 'user' ? '你' : 'AI'}</span><strong>{m.role === 'user' ? '用户' : '助手'}</strong></div>
        <pre className="preview-text">{m.text}</pre>
      </article>)}
    </div>}
    </div>
    <footer><button type="button" onClick={onClose}>关闭</button><button type="button" className="wb-primary" onClick={() => { api.openSession(session.sessionId); onClose(); }}>打开会话</button></footer>
  </Modal>;
}
export function RenameForm({ label, initial, busy, save, onClose, path, describedBy }: {
  label: string; initial: string; busy: boolean; save(title: string): Promise<boolean>; onClose(): void; path?: string; describedBy?: string;
}) {
  const [title, setTitle] = useState(initial);
  return <form aria-describedby={describedBy} onKeyDown={preventImeSubmit} onSubmit={e => {
    e.preventDefault();
    if (busy || !title.trim()) return;
    void save(title.trim()).then(ok => { if (ok) onClose(); });
  }}>
    <label>{label}<input autoFocus name="title" value={title} required maxLength={200} disabled={busy}
      aria-describedby={describedBy} onChange={e => setTitle(e.target.value)}/></label>
    {path && <><p className="dialog-description" style={{marginTop:14}}>名称与 Harness 同步，不改变本地文件夹名称和路径。</p><div className="path-preview">{path}</div></>}
    <footer><button type="button" disabled={busy} onClick={onClose}>取消</button><button type="submit" className="wb-primary" disabled={busy || !title.trim()}>保存</button></footer>
  </form>;
}
export type CloneProjectInput = { url: string; parent: string; name: string };
export function AddProject({ api, root, busy, save, clone, onClose, describedBy }: { api: ClientPort; root: string; busy: boolean; save(path: string, name?: string): Promise<boolean>; clone?(input: CloneProjectInput): Promise<boolean>; onClose(): void; describedBy?: string }) {
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'existing' | 'new' | 'clone'>('existing');
  const [picking, setPicking] = useState(false);
  // 克隆面板的状态放在已有两种模式之后：test/project-form.test.ts 按顺序注入前四个初始值。
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloneParent, setCloneParent] = useState('');
  const [cloneNameEdited, setCloneNameEdited] = useState(false);
  const [cloneError, setCloneError] = useState('');
  // 弹窗同一时间只有一个，错误 id 固定即可（也不依赖 hook，便于表单单测直接调用组件）。
  const urlErrorId = 'wb-clone-url-error';
  const cloneName = cloneNameEdited ? name : cloneTargetName(cloneUrl);
  const submitting = useRef(false);
  const cloneSubmit = () => {
    if (busy || picking || submitting.current) return;
    const url = cloneUrl.trim(), parent = cloneParent.trim() || root, folder = cloneName.trim();
    const issue = cloneUrlIssue(url) ?? (!parent ? '请选择克隆到哪个文件夹' : !folder ? '无法从地址识别目录名，请手动填写' : undefined);
    if (issue) { setCloneError(issue); return; }
    if (!clone) return;
    submitting.current = true;
    // 克隆是后台任务：提交成功即关窗，进度由首页卡片显示；失败留在表单里改地址。
    void clone({ url, parent, name: folder }).then(ok => { if (ok) onClose(); }).catch(error => setCloneError(error instanceof Error ? error.message : '克隆失败'))
      .finally(() => { submitting.current = false; });
  };
  return <form aria-describedby={describedBy} onKeyDown={preventImeSubmit} onSubmit={e => {
    e.preventDefault();
    if (mode === 'clone') { cloneSubmit(); return; }
    if (busy || picking || submitting.current || (mode === 'existing' ? !path.trim() : !root || !name.trim())) return;
    submitting.current = true;
    const pending = save(mode === 'existing' ? path.trim() : root, mode === 'new' ? name.trim() : undefined);
    void pending.then(ok => { if (ok) onClose(); }).finally(() => { submitting.current = false; });
  }}>
    <div className="wb-tabs tabs add-project-tabs"><button type="button" aria-pressed={mode === 'existing'} className={mode === 'existing' ? 'wb-active active' : ''} disabled={busy} onClick={() => setMode('existing')}>添加已有项目</button><button type="button" aria-pressed={mode === 'new'} className={mode === 'new' ? 'wb-active active' : ''} disabled={busy} onClick={() => setMode('new')}>创建新项目</button><button type="button" aria-pressed={mode === 'clone'} className={mode === 'clone' ? 'wb-active active' : ''} disabled={busy} onClick={() => setMode('clone')}>克隆远程仓库</button></div>
    {/* 两种模式叠放在同一网格单元：容器高度恒等于较高者，切换不再跳动。克隆面板字段更多，条件渲染避免把前两种撑高。 */}
    <div className="add-project-body">
    <div className="add-project-pane" data-active={mode === 'existing'}>
    <DirectoryInput label="项目路径" placeholder="输入或粘贴项目路径" value={path} onChange={setPath} disabled={busy || mode !== 'existing'} required={mode === 'existing'} pickDirectory={api.pickDirectory} onPickingChange={setPicking} describedBy={describedBy}/>
    </div>
    <div className="add-project-pane" data-active={mode === 'new'}>
      <label>项目名称<input required={mode === 'new'} maxLength={200} value={name} disabled={busy || mode !== 'new'} aria-describedby={describedBy} onChange={e => setName(e.target.value)} placeholder="作为初始文件夹名称"/></label>
      <p className="wb-help">{root ? `创建位置：${root}` : '请先在工作台设置 → 项目配置 → 全局设置中设置默认项目根目录。'}</p>
    </div>
    {mode === 'clone' && <div className="add-project-pane add-project-clone" data-active="true">
      <label>仓库地址<input type="text" inputMode="url" autoComplete="off" spellCheck={false} required maxLength={2048} value={cloneUrl} disabled={busy}
        aria-invalid={!!cloneError || undefined} aria-describedby={cloneError ? [describedBy, urlErrorId].filter(Boolean).join(' ') : describedBy}
        onChange={e => { setCloneUrl(e.target.value); setCloneError(''); }} onBlur={() => { const issue = cloneUrlIssue(cloneUrl.trim()); if (issue) setCloneError(issue); }}
        placeholder="https://github.com/用户名/仓库.git 或 git@主机:路径"/></label>
      {cloneError && <p id={urlErrorId} className="wb-warning" role="alert">{cloneError}</p>}
      <DirectoryInput label="克隆到" placeholder="选择或输入保存仓库的文件夹" value={cloneParent} onChange={setCloneParent} disabled={busy} pickDirectory={api.pickDirectory} onPickingChange={setPicking} describedBy={describedBy}/>
      <label>目录名<input required maxLength={200} value={cloneName} disabled={busy} aria-describedby={describedBy} onChange={e => { setName(e.target.value); setCloneNameEdited(true); }} placeholder="默认取仓库名"/></label>
      <p className="wb-help">{cloneParent.trim() || root ? `将克隆到 ${(cloneParent.trim() || root).replace(/[\\/]+$/, '')}/${cloneName.trim() || '…'}，` : ''}克隆完成后按「添加已有项目」的规则补齐缺失内容，已有文件保留。私有仓库请先在本机配置 git 凭据。</p>
    </div>}
    </div>
    <footer><button type="button" disabled={busy || picking} onClick={onClose}>取消</button><button type="submit" className="wb-primary" disabled={busy || picking || (mode === 'existing' ? !path.trim() : mode === 'new' ? !root || !name.trim() : !cloneUrl.trim())}>{mode === 'new' ? '创建项目' : mode === 'clone' ? '开始克隆' : '添加项目'}</button></footer>
  </form>;
}
