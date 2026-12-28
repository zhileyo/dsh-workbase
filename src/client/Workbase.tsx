import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import type { Command } from '../shared/commands.js';
import type { ProjectInitializationResult } from '../shared/project-initialization.js';
import type { HostSession, Preferences, Project, SessionPreview, Snapshot, Todo } from '../shared/model.js';
import { cachedSnapshot, isConnectionError, readSnapshot, rememberSnapshot, type ClientPort, type UiMemory } from './api.js';
import { themeStyle } from './theme.js';
import { Home, StatsOverview } from './Home.js';
import { collectFailures, Detail } from './Detail.js';
import { Search } from './Search.js';
import { Settings } from './Settings.js';
import { dateText, Icon, IconButton, Modal, Picker, preventImeSubmit, type ModalState, type Notify, type ToastAction } from './ui.js';
import { DirectoryInput } from './DirectoryInput.js';
import { HelpMenu, ReleaseNotes } from './HelpMenu.js';
import { cloneTargetName, cloneUrlIssue } from '../shared/project-clone.js';
import { cloneCompletedMessages, cloneDetailText, cloneInProgress, cloneStatusText } from './clone-tasks.js';
import { Brand } from './Brand.js';
import { TodoDetail } from './TodoDetail.js';
import { errorText, languageTag, t, useWorkbaseLocale } from './i18n.js';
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
const settingsHostProps = (api: ClientPort) => ({ call: api.call, pickDirectory: api.pickDirectory, renderMarkdown: api.renderMarkdown, readAloud: api.readAloud, embedded: true });
/** 各类弹窗的标题：只在表里出现一次，不在 JSX 里按 kind 反复三元。 */
const DIALOG_TITLES = {
  add: '添加项目', archive: '归档会话', 'delete-session': '永久删除会话？', notes: '更新内容', 'remove-project': '移除项目？',
  'delete-sessions': '永久删除会话？',
  'rename-session': '重命名会话', rename: '重命名项目', settings: '工作台设置',
} satisfies Record<Exclude<DialogState['kind'], 'read-session'>, string>;

type DialogState = { kind: 'rename'; project: Project }
  | { kind: 'archive'; session: HostSession } | { kind: 'rename-session'; session: HostSession; projectId: string }
  | { kind: 'delete-session'; session: HostSession; projectId: string }
  | { kind: 'delete-sessions'; sessions: HostSession[]; projectId: string }
  | { kind: 'remove-project'; project: Project } | { kind: 'read-session'; project: Project; session: HostSession } | { kind: 'settings' } | { kind: 'add' }
  | { kind: 'notes' };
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
    case 'move-session': return '会话已移到目标项目';
    case 'delete-session': return '会话已永久删除';
    case 'remove-project': return '项目已移除，本地目录与历史数据已保留';
    case 'archive-project': return command.archived ? '项目已归档，恢复后可继续编辑' : '项目已恢复';
    case 'permission': return '项目权限已更新';
    case 'binding': return command.choice === 'restore' ? '原项目已恢复' : '新项目已添加';
    case 'mark': return command.field === 'favorite' ? (command.value ? '已收藏' : '已取消收藏') : (command.value ? '已置顶' : '已取消置顶');
    default: return '操作已完成';
  }
}
/** 偏好补丁与服务端合并口径一致：backup／detail 是子对象增量合并，其余字段整份替换。 */
type PreferencesPatch = Extract<Command, { op: 'preferences' }>['patch'];
const mergePreferences = (base: Preferences, patch: PreferencesPatch): Preferences => ({
  ...base, ...patch,
  backup: { ...base.backup, ...patch.backup },
  detail: { ...base.detail, ...patch.detail },
});
const noUpdates = () => false;
const noPendingProject = () => undefined;
const noPendingTodo = () => undefined;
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
    {kind === 'skills' && <SkillsPanel {...props} defaultSourceId={snapshot.preferences.extensionConfig.skills.defaultSourceId} onSettings={settings ? () => openSettings('skills') : undefined}/>}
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
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => cachedSnapshot(api) ?? null);
  // 视图／导航偏好先本地覆盖，写入与快照刷新在后台完成，避免每次切项目、切筛选都卡住界面。
  const [optimisticPreferences, setOptimisticPreferences] = useState<Preferences | null>(null);
  const view = snapshot && optimisticPreferences ? { ...snapshot, preferences: optimisticPreferences } : snapshot;
  const snapshotRevision = useRef(snapshot?.revision ?? -1);
  const preferenceGeneration = useRef(0);
  const preferenceInFlight = useRef(0);
  const preferenceQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const connectionNotice = useRef('');
  const dialogErrorId = useId();
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'info'; action?: ToastAction; undo?: { projectId: string; token: string; expiresAt: number } } | null>(null);
  const notify = useCallback((message: string, tone: 'success' | 'info' = 'info', action?: ToastAction) =>
    setNotice({ message, tone, ...(action ? { action } : {}) }), []);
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
      const next = await readSnapshot(api, controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      snapshotRevision.current = Math.max(snapshotRevision.current, next.revision);
      rememberSnapshot(api, next);
      setSnapshot(previous => !previous || next.revision >= previous.revision ? next : previous);
      if (preferenceInFlight.current === 0) setOptimisticPreferences(previous => previous === null ? previous : null);
      connectionNotice.current = '';
      setError('');
    } catch (error) {
      if (controller.signal.aborted || !mounted.current) return;
      const message = error instanceof Error ? error.message : '读取失败';
      if (isConnectionError(error)) {
        setError('');
        if (connectionNotice.current !== message) {
          connectionNotice.current = message;
          notify(message, 'info', { label: '重试', run: () => { void load().catch(() => {}); } });
        }
      } else {
        setError(message);
      }
      throw error;
    }
  }, [api, notify]);
  /** 写入后的刷新：若入口层已经拿到新 revision 的快照（preferences／settings 会刷新导航），直接复用，不再多发一轮。 */
  const refreshAfterWrite = async (beforeRevision: number) => {
    const cached = cachedSnapshot(api);
    if (cached && cached.revision > beforeRevision) {
      snapshotRevision.current = Math.max(snapshotRevision.current, cached.revision);
      setSnapshot(previous => !previous || cached.revision >= previous.revision ? cached : previous);
      if (preferenceInFlight.current === 0) setOptimisticPreferences(previous => previous === null ? previous : null);
      setError('');
      return;
    }
    await load();
  };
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
  // 进度 Toast 的「已用 N 秒」每秒走一格：快照只负责百分比，秒数不跟着 2 秒轮询跳变。
  const [cloneNow, setCloneNow] = useState(0);
  useEffect(() => {
    if (!cloning) return;
    const timer = window.setInterval(() => setCloneNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [cloning]);
  const cloneSeen = useRef<{ ready: boolean; ids: Set<string> }>({ ready: false, ids: new Set() });
  useEffect(() => {
    if (snapshot) memory.theme = snapshot.preferences.theme;
  }, [snapshot, memory]);
  useEffect(() => {
    if (!notice) return;
    const duration = notice.undo ? Math.max(0, notice.undo.expiresAt - Date.now())
      : notice.action ? Math.max(10000, Math.min(15000, notice.message.length * 120))
        : notice.tone === 'success' ? 3500 : Math.min(10000, Math.max(5000, notice.message.length * 120));
    const timer = setTimeout(() => setNotice(null), duration);
    return () => clearTimeout(timer);
  }, [notice]);
  /** 执行一次写入并刷新快照；把服务端回执一并交回，需要 revision 的调用方不必再发一次请求。 */
  const execute = async (action: () => Promise<unknown>, successNotice = '操作已完成', useCachedSnapshot = false): Promise<{ ok: boolean; value: unknown }> => {
    if (working.current) return { ok: false, value: false };
    working.current = true;
    setBusy(true);
    let committed = false;
    let receipt = '';
    const beforeRevision = snapshotRevision.current;
    try {
      const result = await action();
      if (result === false) receipt = '项目已存在，原有数据已保留';
      else { committed = true; receipt = successNotice; }
      if (mounted.current) {
        // 只有 settings 这类入口层会在写入后立刻刷新导航快照；普通写入仍以本次 load 为准，避免复用并发轮询的旧快照。
        if (useCachedSnapshot) await refreshAfterWrite(beforeRevision); else await load();
        if (receipt) notify(receipt, committed ? 'success' : 'info');
      }
      return { ok: true, value: result };
    } catch (error) {
      // 未落盘的操作失败走顶部 Toast；只有写入有结果后的刷新失败继续保留横幅与重试入口。
      if (mounted.current) {
        const message = error instanceof Error ? error.message : '操作失败';
        if (receipt) notify(receipt, committed ? 'success' : 'info');
        if (committed || receipt) setError(`刷新失败：${message}`);
        else notify(message, 'info');
      }
      return { ok: committed, value: false };
    } finally { working.current = false; if (mounted.current) setBusy(false); }
  };
  const run = async (action: () => Promise<unknown>, successNotice = '操作已完成'): Promise<boolean> =>
    (await execute(action, successNotice)).ok;
  /** 偏好写入：先覆盖本地视图，再串行落盘；不占用全局 busy，切换筛选／项目立即生效。 */
  const mutatePreferences = async (command: Extract<Command, { op: 'preferences' }>): Promise<boolean> => {
    const base = optimisticPreferences ?? snapshot?.preferences;
    if (!base) return false;
    const generation = ++preferenceGeneration.current;
    preferenceInFlight.current += 1;
    setOptimisticPreferences(mergePreferences(base, command.patch));
    let committed = false, refreshed = false;
    const beforeRevision = snapshotRevision.current;
    try {
      const pending = preferenceQueue.current.then(() => api.call(command), () => api.call(command));
      preferenceQueue.current = pending.catch(() => undefined);
      await pending;
      committed = true;
      if (generation === preferenceGeneration.current) {
        await refreshAfterWrite(beforeRevision);
        refreshed = true;
      }
      return true;
    } catch (error) {
      if (mounted.current) {
        const message = error instanceof Error ? error.message : '操作失败';
        if (committed) setError(`刷新失败：${message}`);
        else notify(message, 'info');
      }
      return committed;
    } finally {
      preferenceInFlight.current -= 1;
      if (preferenceInFlight.current === 0 && generation === preferenceGeneration.current && (!committed || refreshed))
        setOptimisticPreferences(previous => previous === null ? previous : null);
    }
  };
  const mutate = (command: Command) => command.op === 'preferences'
    ? mutatePreferences(command)
    : run(() => api.call(command), savedMessage(command));
  /** 与 mutate 相同，但成功时返回写入回执：设置抽屉保留后要接着用新的 revision 再保存一次。 */
  const mutateValue = async (command: Command): Promise<boolean | { revision?: unknown }> => {
    const { value } = await execute(() => api.call(command), savedMessage(command), true);
    return typeof value === 'object' && value !== null ? value as { revision?: unknown } : Boolean(value);
  };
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
  const navigate = (projectId: string | null) => { api.pendingProject?.clear(); void mutate({ op: 'preferences', patch: { selectedProject: projectId } }); };
  // 会话页头部按钮的直达请求：点击时由宿主接线解析出目标项目，面板挂载（或已挂载时订阅触发）后消费一次。
  const pendingProjectId = useSyncExternalStore(
    api.pendingProject?.subscribe ?? subscribeNoUpdates,
    api.pendingProject?.getSnapshot ?? noPendingProject,
    noPendingProject,
  );
  const consumingRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingProjectId || !snapshot) return;
    if (!snapshot.projects.some(project => project.projectId === pendingProjectId)) { api.pendingProject?.clear(); return; }
    if (snapshot.preferences.selectedProject === pendingProjectId) { api.pendingProject?.clear(); return; }
    // 写入在途时不清暂存：渲染兜底继续显示目标详情，等快照回执落到 preferences 再消费，避免先闪一帧首页。
    if (consumingRef.current === pendingProjectId) return;
    consumingRef.current = pendingProjectId;
    void mutate({ op: 'preferences', patch: { selectedProject: pendingProjectId } }).finally(() => {
      if (consumingRef.current === pendingProjectId) consumingRef.current = null;
    });
  }, [api, pendingProjectId, snapshot]);
  const pendingTodo = useSyncExternalStore(
    api.pendingTodo?.subscribe ?? subscribeNoUpdates,
    api.pendingTodo?.getSnapshot ?? noPendingTodo,
    noPendingTodo,
  );
  useEffect(() => {
    if (!pendingTodo || !snapshot) return;
    const project = snapshot.projects.find(project => project.projectId === pendingTodo.projectId);
    const todo = project?.todos.find(todo => todo.id === pendingTodo.todoId);
    if (!project || !todo) { api.pendingTodo?.clear(); return; }
    setTodoDialog({ projectId: project.projectId, todo });
    api.pendingTodo?.clear();
  }, [api, pendingTodo, snapshot]);
  const activeClones = (snapshot?.cloning ?? []).filter(task => task.phase === 'cloning' || task.phase === 'registering');
  // 直达暂存在途时优先渲染目标项目详情：preferences 回执未到前由它兜底，不先闪一帧首页。
  const focusProjectId = pendingProjectId && view?.projects.some(project => project.projectId === pendingProjectId)
    ? pendingProjectId
    : view?.preferences.selectedProject ?? null;
  const selected = focusProjectId === null ? undefined : view?.projects.find(project => project.projectId === focusProjectId);
  useLayoutEffect(() => {
    api.projectSidebar?.select(selected ? {
      projectId: selected.projectId, workspaceId: selected.workspaceId, path: selected.path, available: selected.available,
    } : null);
    return () => api.projectSidebar?.select(null);
  }, [api, selected?.projectId, selected?.workspaceId, selected?.path, selected?.available]);
  const guard = useCloseGuard();
  // 克隆结果就在同一列 Toast 里换状态，不再另起一条提示：一个任务自始至终只有一张卡。
  const [cloneFinished, setCloneFinished] = useState<Array<{ id: string; text: string; tone: 'success' | 'info' }>>([]);
  const cloneTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const dismissClone = useCallback((id: string) => setCloneFinished(previous => previous.filter(entry => entry.id !== id)), []);
  useEffect(() => () => { for (const timer of cloneTimers.current) clearTimeout(timer); }, []);
  useEffect(() => {
    // 第一份快照只记不报：刷新页面时不把上一次克隆的结果再弹一遍。
    const tasks = snapshot?.cloning;
    // 只把首帧就已结束的任务记为「已看过」；仍在克隆的任务要能在结束时报结果。
    if (!cloneSeen.current.ready) { cloneSeen.current.ready = true; for (const task of tasks ?? []) if (task.phase !== 'cloning' && task.phase !== 'registering') cloneSeen.current.ids.add(task.id); return; }
    const messages = cloneCompletedMessages(cloneSeen.current.ids, tasks);
    if (!messages.length) return;
    const entries = messages.map((text, index) => ({ id: `${Date.now()}-${index}`, text, tone: text.includes('已克隆并添加') ? 'success' as const : 'info' as const }));
    setCloneFinished(previous => [...previous, ...entries]);
    // 结果留 6 秒够看清落在哪个目录，也可以手动关掉。
    for (const entry of entries) cloneTimers.current.push(setTimeout(() => setCloneFinished(previous => previous.filter(row => row.id !== entry.id)), 6000));
  }, [snapshot]);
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
      case 'settings': return <Settings snapshot={view} busy={busy} pluginUpdateBusy={pluginUpdateBusy} preview={setThemePreview} save={mutateValue} onClose={close} dark={dark} {...settingsHostProps(api)} registerCloseGuard={guard.register} onModalState={setSettingsModal} notify={notify}
        describedBy={error ? dialogErrorId : undefined} onRestored={() => { close(); void load().catch(() => {}); notify(RESTORED_NOTICE, 'success'); }}/>;
      case 'delete-session': return <><p className="dialog-description">永久删除「{state.session.title}」及其子 Agent 会话、转录与附件缓存。此操作无法撤销，独立的 fork 会话会保留。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-danger" disabled={busy || state.session.running} onClick={() => void mutate({ op: 'delete-session', projectId: state.projectId, sessionId: state.session.sessionId }).then(ok => { if (ok) close(); })}>永久删除</button></footer></>;
      case 'delete-sessions': return <><p className="dialog-description">永久删除选中的 {state.sessions.length} 条会话及其子 Agent 会话、转录与附件缓存？此操作无法撤销，独立的 fork 会话会保留。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-danger" disabled={busy} onClick={() => {
        void run(async () => {
          const failed = await collectFailures(state.sessions.map(s => s.sessionId), sessionId => api.call({ op: 'delete-session', projectId: state.projectId, sessionId }));
          if (failed.length) {
            // 已成功删除的项先从快照里消失，失败的才留在选择中，避免重试时重复删除。
            await load();
            throw new Error(`有 ${failed.length} 条会话删除失败；失败的仍保留在选择中`);
          }
        }, `已永久删除 ${state.sessions.length} 条会话`).then(() => close());
      }}>永久删除</button></footer></>;
      case 'remove-project': return <><p className="dialog-description">移除「{state.project.title}」的 Harness 注册。保留本地目录、待办与历史关联；重新添加同一目录可恢复。运行中会话必须先停止。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-danger" disabled={busy || state.project.sessions.some(s => s.running)} onClick={() => void mutate({ op: 'remove-project', projectId: state.project.projectId }).then(ok => { if (ok) close(); })}>确认移除</button></footer></>;
      case 'rename-session': return <RenameForm key={state.session.sessionId} label="会话名称" initial={state.session.title} busy={busy} describedBy={error ? dialogErrorId : undefined}
        save={title => mutate({ op: 'rename-session', projectId: state.projectId, sessionId: state.session.sessionId, title })} onClose={close}/>;
      case 'rename': return <RenameForm key={state.project.projectId} label="项目名称" initial={state.project.title} busy={busy} describedBy={error ? dialogErrorId : undefined} path={state.project.path}
        save={title => mutate({ op: 'rename', projectId: state.project.projectId, title })} onClose={close}/>;
      case 'notes': return <ReleaseNotes onClose={close}/>;
      case 'archive': return <><p className="wb-fulltext">归档「{state.session.title}」？会话保留，可以随时恢复。运行中的会话不会自动停止。</p><footer><button type="button" disabled={busy} onClick={close}>取消</button><button type="button" className="wb-primary" disabled={busy} onClick={() => void run(() => api.archiveSession(state.session.sessionId, true), '会话已归档，可随时恢复').then(ok => { if (ok) close(); })}>确认归档</button></footer></>;
      // 会话预览有独立弹窗（下面的 SessionPreviewDialog），不经过 Modal 外壳。
      case 'read-session': return null;
    }
  };
  // 只缓存服务端确认的主题，不缓存设置预览或明暗状态。
  const chosenTheme = themePreview ?? view?.preferences.theme ?? memory.theme ?? 'violet';
  const lastActivity = Math.max(0, ...snapshot?.projects.map(p => p.updatedAt) ?? []);
  return <div lang={languageTag()} className={`wb ${chosenTheme === 'warm' ? 'c' : 'a'} ${chosenTheme} ${dark ? 'dark' : 'light'}`} data-style={chosenTheme === 'follow' ? 'dsh' : chosenTheme} data-theme={chosenTheme} data-dark={dark} style={themeStyle(chosenTheme, dark)}>
    <header className="wb-header app-header" style={!snapshot && !memory.theme ? { visibility: 'hidden' } : undefined}>
      <Brand/>
      <Search snapshot={view} api={api} memory={memory} mutate={mutate} notify={notify}/>
      {snapshot && <button type="button" className="wb-sync sync flat" disabled={busy} title={`最近同步 ${dateText(snapshot.syncedAt)} · 点击刷新`} onClick={() => { if (!busy) void load().catch(() => {}); }}><i className="sync-dot"/><span>{error ? '同步中断' : '已同步'}</span>{lastActivity > 0 && <span className="header-activity">最近活动 · {dateText(lastActivity)}</span>}</button>}
      <div className="header-actions"><button type="button" className="header-add primary" aria-label="添加项目" title="添加项目" disabled={busy || !snapshot} onClick={() => setDialog({ kind: 'add' })}><Icon name="plus"/><span className="action-label">添加项目</span></button>
      <IconButton name="settings" outlined label="工作台设置" disabled={!snapshot || busy} onClick={() => setDialog({ kind: 'settings' })}/>
      
      <HelpMenu disabled={!snapshot || busy} onShowNotes={() => setDialog({ kind: 'notes' })}/>
      {selected && api.renderProjectSidebar?.()}
      </div>
    </header>
    {error && <div className="wb-feedback wb-error banner" role="alert"><Icon name="alert"/><span className="banner-body">{errorText(error)}{snapshot ? ` · 数据可能不是最新 · 上次同步 ${dateText(snapshot.syncedAt)}` : ''}</span><button type="button" onClick={() => void load().catch(() => {})} disabled={busy}>重试</button><IconButton name="close" label="关闭错误提示" onClick={() => setError('')}/></div>}
    {notice && <div className="wb-toast toast" data-tone={notice.tone} role="status" aria-live="polite" aria-atomic="true"><Icon name={notice.tone === 'success' ? 'check' : 'info'}/><span className="toast-message">{errorText(notice.message)}</span>{notice.undo && <button type="button" disabled={busy} onClick={() => { if (notice.undo) void mutate({ op: 'restore-deleted-todo', projectId: notice.undo.projectId, token: notice.undo.token }); }}>撤销</button>}{notice.action && <button type="button" disabled={busy} onClick={() => { const action = notice.action; setNotice(null); action?.run(); }}>{notice.action.label}</button>}<button type="button" className="toast-dismiss" aria-label="关闭提示" title="关闭提示" onClick={() => setNotice(null)}><Icon name="close" size={14}/></button></div>}
    {busy && <span className="wb-saving" role="status">保存中…</span>}
    {(activeClones.length > 0 || cloneFinished.length > 0) && <div className="wb-clone-toasts" role="status" aria-live="polite" aria-atomic="false" data-clone-toasts="true" data-shifted={notice ? 'true' : undefined}>
      {activeClones.map(task => <div className="wb-clone-toast" key={`clone-toast-${task.id}`} data-clone-toast={task.name}>
        <Icon name="refresh"/>
        <div className="wb-clone-toast-body">
          <strong className="wb-clone-toast-title">{cloneStatusText(task, cloneNow || Date.now())}</strong>
          {cloneDetailText(task, 90) ? <span className="wb-clone-toast-detail" title={cloneDetailText(task)}>{cloneDetailText(task, 90)}</span> : null}
          {task.progress === null ? null : <span className="wb-clone-toast-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, task.progress))}%` }}/></span>}
        </div>
        <button type="button" disabled={busy} onClick={() => void mutate({ op: 'cancel-clone', id: task.id })} aria-label={`取消克隆${task.name}`} title="取消克隆">取消</button>
      </div>)}
      {cloneFinished.map(entry => <div className="wb-clone-toast" key={`clone-done-${entry.id}`} data-clone-toast-done="true" data-tone={entry.tone}>
        <Icon name={entry.tone === 'success' ? 'check' : 'info'}/>
        <div className="wb-clone-toast-body"><strong className="wb-clone-toast-title">{entry.text}</strong></div>
        <button type="button" onClick={() => dismissClone(entry.id)} aria-label="关闭提示" title="关闭提示">关闭</button>
      </div>)}
    </div>}
    {!snapshot && (error ? <div className="wb-empty empty"><Icon name="alert"/><p>无法读取项目</p></div> : <div className="wb-skeleton" role="status" aria-label="正在读取项目"><span className="sr-only">正在读取 Harness 项目…</span>
      <i className="s-composer"/>
      <div className="s-row"><i/><i/><i/><i/></div>
      <div className="s-row s-projects"><i/><i/><i/></div>
    </div>)}
    {snapshot?.conflicts.map(conflict => <div className="wb-binding" key={conflict.workspaceId}><p>「{conflict.title}」目录重新注册，需确认项目身份：<span>{conflict.path}</span></p>
      <p className="wb-help">{t('恢复原项目将保留 {p0} 个待办、{p1} 个同目录会话，以及项目标记与规则；作为新项目不会带入旧项目数据。', { p0: conflict.todos, p1: conflict.sessions })}</p>
      <button type="button" disabled={busy} onClick={() => void mutate({ op: 'binding', projectId: conflict.projectId, workspaceId: conflict.workspaceId, choice: 'restore' })}>恢复原项目</button>
      <button type="button" disabled={busy} onClick={() => void mutate({ op: 'binding', projectId: conflict.projectId, workspaceId: conflict.workspaceId, choice: 'new' })}>作为新项目</button>
    </div>)}
    {view && (selected ?
      <Detail key={selected.projectId} project={selected} snapshot={view} api={api} memory={memory} busy={busy} mutate={mutate}
        run={run} navigate={navigate} rename={project => setDialog({ kind: 'rename', project })}
        edit={todo => setTodoDialog({ projectId: todo.projectId, todo })} remove={todo => { void removeTodo(todo); }}
        createTodo={() => setTodoDialog({ projectId: selected.projectId })}
        archive={session => setDialog({ kind: 'archive', session })}
        renameSession={session => setDialog({ kind: 'rename-session', session, projectId: selected.projectId })}
        deleteSession={session => setDialog({ kind: 'delete-session', session, projectId: selected.projectId })}
        deleteSessions={sessions => setDialog({ kind: 'delete-sessions', sessions, projectId: selected.projectId })}
        removeProject={project => setDialog({ kind: 'remove-project', project })} notify={notify}
        migration={(project, records) => setMigration({ project, records })}
        showSession={session => setDialog({kind:'read-session',project:selected,session})}/>
      : <Home snapshot={view} api={api} memory={memory} busy={busy} mutate={mutate} navigate={navigate} refresh={load}
          rename={project => setDialog({ kind: 'rename', project })} removeProject={project => setDialog({ kind: 'remove-project', project })} notify={notify} openOverview={setOverview} diagnosis={diagnosis}
          migration={(project, records) => setMigration({ project, records })}/>)}
    {migration && snapshot && <MigrationPanel api={api} project={snapshot.projects.find(p => p.projectId === migration.project.projectId) ?? migration.project}
      projects={snapshot.projects} revision={snapshot.revision} records={migration.records} onClose={() => setMigration(null)}
      onMigrated={async (targetProjectId, reverted) => { await load(); navigate(targetProjectId); notify(reverted ? '项目迁移已撤销' : '项目迁移已完成', 'success'); }}/>}
    {view && overview && <WorkbaseOverview kind={overview} api={api} snapshot={view} busy={busy} diagnosis={diagnosis}
      onReport={report => setFreshDiagnosis({ snapshot: snapshot ?? view, report })} refresh={load} navigate={navigate}
      settings={{ preview: setThemePreview, resetPreview: () => setThemePreview(null), save: mutateValue, pluginUpdateBusy, dark,
        onRestored: () => { setOverview(null); setThemePreview(null); void load().catch(() => {}); notify(RESTORED_NOTICE, 'success'); } }}
      memory={memory} navigation={overviewNavigation} notify={notify} onClose={() => setOverview(null)}/>}
    {todoDialog && snapshot && (() => {
      const project = snapshot.projects.find(p => p.projectId === todoDialog.projectId);
      return project ? <TodoDetail key={todoDialog.todo?.id ?? `new-${project.projectId}`} api={api} project={project}
        initial={todoDialog.todo} refresh={load} onClose={() => setTodoDialog(null)}/> : null;
    })()}
    {dialog && view && (dialog.kind === 'read-session' ?
      <SessionPreviewDialog api={api} project={dialog.project} session={dialog.session} onClose={close}/>
      : <Modal drawer={dialog.kind === 'settings'} title={dialogTitle(dialog, settingsModal.presentation?.title)}
        leading={dialog.kind === 'settings' ? settingsModal.presentation?.leading : undefined}
        className={dialog.kind === 'settings' ? settingsModal.presentation?.className : dialog.kind === 'notes' ? 'wb-release-notes-dialog' : undefined}
        busy={busy} onClose={dialog.kind === 'settings' ? settingsModal.presentation?.onClose ?? close : close}>
      {error && <p id={dialogErrorId} className="wb-warning" role="alert">{errorText(error)}</p>}
      {dialogBody(dialog, view)}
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
/** 克隆落点只用于展示：根目录是 Windows 路径时用反斜杠拼接，避免显示成 `D:\Projects/repo`。 */
function cloneTargetPath(root: string, name: string): string {
  const base = root.replace(/[\\/]+$/, '');
  return `${base}${/[\\]/.test(base) ? '\\' : '/'}${name}`;
}
export type CloneProjectInput = { url: string; parent: string; name: string };
export function AddProject({ api, root, busy, save, clone, onClose, describedBy }: { api: ClientPort; root: string; busy: boolean; save(path: string, name?: string): Promise<boolean>; clone?(input: CloneProjectInput): Promise<boolean>; onClose(): void; describedBy?: string }) {
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'existing' | 'new' | 'clone'>('existing');
  const [picking, setPicking] = useState(false);
  // 克隆面板的状态放在已有两种模式之后：test/project-form.test.ts 按顺序注入前四个初始值。
  // 克隆位置固定跟随设置里的默认项目根目录、目录名固定取仓库名，所以只留地址与错误两项状态。
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloneError, setCloneError] = useState('');
  // 弹窗同一时间只有一个，错误 id 固定即可（也不依赖 hook，便于表单单测直接调用组件）。
  const urlErrorId = 'wb-clone-url-error';
  const cloneName = cloneTargetName(cloneUrl);
  const submitting = useRef(false);
  const cloneSubmit = () => {
    if (busy || submitting.current) return;
    const url = cloneUrl.trim(), folder = cloneName.trim();
    const issue = cloneUrlIssue(url) ?? (!root ? '请先在工作台设置 → 项目配置 → 全局设置中设置默认项目根目录' : !folder ? '无法从仓库地址识别目录名，请使用带仓库名的地址' : undefined);
    if (issue) { setCloneError(issue); return; }
    if (!clone) return;
    submitting.current = true;
    // 克隆是后台任务：提交成功即关窗，进度由首页卡片显示；失败留在表单里改地址。
    void clone({ url, parent: root, name: folder }).then(ok => { if (ok) onClose(); }).catch(error => setCloneError(error instanceof Error ? error.message : '克隆失败'))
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
      <p className="wb-help">{root ? `将克隆到 ${cloneTargetPath(root, cloneName.trim() || '…')}` : '请先在工作台设置 → 项目配置 → 全局设置中设置默认项目根目录。'}</p>
    </div>}
    </div>
    <footer><button type="button" disabled={busy || picking} onClick={onClose}>取消</button><button type="submit" className="wb-primary" disabled={busy || picking || (mode === 'existing' ? !path.trim() : mode === 'new' ? !root || !name.trim() : !cloneUrl.trim() || !root)}>{mode === 'new' ? '创建项目' : mode === 'clone' ? '开始克隆' : '添加项目'}</button></footer>
  </form>;
}
