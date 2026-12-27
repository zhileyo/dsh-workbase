import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client';
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client';
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { LocaleNamespaceMap, StoredEntry } from '@deepseek-ai/dsh-client-ui-slots';
import { Workbase } from './Workbase.js';
import { WorkbaseButton } from './WorkbaseButton.js';
import { PluginUpdate } from './PluginUpdate.js';
import { TerminalSettings, officialShellFace, type TerminalPort, type TerminalTheme, type Readable } from './TerminalSettings.js';
import { installColoredTerminal, type TerminalSlots } from './ColoredTerminal.js';
import { ProjectSidebarController, officialProjectSidebarPort, type SidebarReadable } from './project-sidebar.js';
import { installProjectSidebar, ProjectSidebarHeader, type ProjectSidebarSlots } from './ProjectSidebar.js';
import { defaultTerminalPalette, type TerminalPalette, catppuccinSchema } from '../shared/terminal-palette.js';
import type { SettingsFormScope } from '@deepseek-ai/dsh-client-ui-primitives';
import { PluginUpdateController, pluginUpdateSession, type PluginManagerPort, type UpdateProgress } from './plugin-update.js';
import { ComposerActivity, ComposerMenu, ComposerModelSlot, ComposerOfficialEntry, ComposerProjectPicker, type NativeComposerAccess } from './NativeComposer.js';
import type { ComponentType } from 'react';
import { createElement } from 'react';
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives';
import type { ConversationController } from '@deepseek-ai/dsh-client-ui-conversation/client';
import { prepareTodoSession, releaseAfterAdoption, type TodoSessionHandoff } from './todo-session.js';
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client';
import type { Todo } from '../shared/model.js';
declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { workbaseTodo: unknown; workbaseSidebar: unknown; workbaseSpeech: unknown; }
}
import { Icon } from './ui.js';
import { caller, INCOMPATIBLE_PLUGIN, PLUGIN_LOAD_FAILED, UNSUPPORTED_PLUGIN, UiMemory, readSnapshot, localizedSnapshot, rememberSnapshot, type ClientPort, type ReadAloudControl } from './api.js';
import { SessionTodoDock } from './SessionTodoDock.js';
import type { SessionTodoClient } from './SessionTodos.js';
import { defaultNavigation, type Snapshot, type LaunchCatalog } from '../shared/model.js';
import { SpeechControl } from './SpeechControl.js';
import { SpeechPlayback } from './speech-playback.js';
import { SpeechComponent } from './speech-component.js';
import type { SpeechStatus } from '../shared/speech.js';
import type { Command } from '../shared/commands.js';
import css from './styles.css';
import prototypeCss from './prototype.css';
import { connectLocale, setLanguage, t, onWorkbaseLocaleChange, type HostLocale } from './i18n.js';
import { installSidebarFilesCleanup, installSidebarFilesTools, workspaceFileReference, type WorkspaceFileDragItem } from './sidebar-files.js';

// 按 rc.2 公开契约补充旧 SDK 未声明的扩展；运行时仍等官方插槽就绪。
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugins.item': { kind: 'list'; scope: 'root'; owner: {
      readonly view: 'summary' | 'page'; readonly form?: unknown;
    } };
    'plugins.detail.section': { kind: 'list'; scope: 'root'; owner: {
      readonly subject: { readonly kind: 'item'; readonly id: string }
        | { readonly kind: 'bundle' | 'row'; readonly pkg: unknown };
    } };
  }
}
/** 官方语音朗读插件的包名；工作台开关直接读写官方组合包状态。 */
const SPEECH_READ_ALOUD_BUNDLE = '@deepseek-ai/dsh-read-aloud-bundle';
export const inject = ['slots', 'layout', 'uiWorkspace', 'workspaces', 'connection', 'remote', 'remote:pluginManager', 'sessions', 'conversation'];
export function apply(ctx: Context) {
  // 语言服务按能力探测，兼容不提供 locale 的宿主；缺失时中文兜底。
  ctx.inject(['locale'], scope => {
    const locale = (scope as unknown as { get(name: string): HostLocale }).get('locale');
    scope.effect(() => connectLocale(locale));
  });
  let storage: Storage | undefined;
  try { storage = window.localStorage; } catch { /* 隐私模式仍可使用工作台。 */ }
  const memory = new UiMemory(storage);
  // 落盘合并写入后，页面隐藏时补一次立即写，避免丢掉最后一次草稿。

  const sidebarPort = officialProjectSidebarPort(ctx);
  const projectSidebar = sidebarPort ? new ProjectSidebarController(sidebarPort) : undefined;
  if (projectSidebar) {
    ctx.effect(() => () => projectSidebar.dispose());
    ctx.inject(['sidebarRight'], scope => {
      const service = (scope as unknown as { get(name: string): {
        mounted: SidebarReadable<string | undefined>;
      } }).get('sidebarRight');
      scope.effect(() => installProjectSidebar(scope.slots as unknown as ProjectSidebarSlots, projectSidebar, service.mounted));
    });
  }
  const todoHandoffs = new Set<() => void>();
  const todoPending = new Map<string, TodoSessionHandoff>();
  ctx.effect(() => () => { for (const release of todoHandoffs) release(); todoHandoffs.clear(); });
  const connection = ctx.connection as unknown as ConnectionHandle;
  // 服务端 RPC 404 时向宿主插件管理查询本插件状态，区分「未加载需重启」与「版本不兼容/加载失败」。
  let missingServerDiagnosis: Promise<string | undefined> | undefined;
  const diagnoseMissingServer = () => {
    missingServerDiagnosis ??= (async () => {
      try {
        const manager = (ctx.remote as unknown as {
          pluginManager?: { listBundles?(options: unknown): Promise<{ ok?: boolean; value?: unknown }> };
        }).pluginManager;
        if (typeof manager?.listBundles !== 'function') return undefined;
        const result = await manager.listBundles({ names: ['dsh-workbase'] });
        if (result?.ok !== true || !Array.isArray(result.value)) return undefined;
        const entry = result.value.find((item: unknown) => {
          const value = item as { name?: unknown } | undefined;
          return value?.name === 'dsh-workbase' || value?.name === 'workbase';
        }) as { error?: { code?: unknown } } | undefined;
        const code = entry?.error?.code;
        if (code === 'incompatible-version') return INCOMPATIBLE_PLUGIN;
        if (code === 'unsupported-platform') return UNSUPPORTED_PLUGIN;
        if (typeof code === 'string' && code !== '') return PLUGIN_LOAD_FAILED;
        return undefined;
      } catch { return undefined; }
    })();
    return missingServerDiagnosis;
  };
  const rawCall = caller(connection.rpc, diagnoseMissingServer);
  const nativeAccess: NativeComposerAccess = {
    async create(workspaceId, preset, previous, signal, requestId) {
      const target = await rawCall({ op: 'native-session-check', workspaceId,
        ...(previous ? { sessionId: previous } : {}) }, signal) as { projectId: string };
      signal.throwIfAborted();
      if (!target?.projectId) throw new Error('项目已归档或不可用，请刷新后重试');
      // 已开始的创建必须取回身份；导航取消由调用方在保留回执后处理。
      const result = await rawCall({ op: 'begin-session', projectId: target.projectId, preset,
        requestId, ...(previous ? { sessionId: previous } : {}) }) as { sessionId: string };
      return result.sessionId;
    },
    async validate(workspaceId, sessionId, signal) {
      signal.throwIfAborted();
      // 必须取回已登记的保护令牌，导航取消不能丢失回执。
      const result = await rawCall({ op: 'native-session-check', workspaceId, sessionId, hold: true }) as { token: string };
      if (!result?.token) throw new Error('项目已归档或不可用，请刷新后重试');
      return result.token;
    },
    async release(token) {
      await rawCall({ op: 'native-session-release', token });
    },
  };
  const speechPlayback = new SpeechPlayback(rawCall);
  const speechComponent = new SpeechComponent(speechPlayback);
  ctx.effect(() => {
    const disconnect = speechComponent.connect(window);
    return () => { disconnect(); speechComponent.dispose(); };
  });
  ctx.slots.inject('conversation.session.header.utilities', () => {
    const spec = ctx.slots.spec?.('conversation.session.header.utilities');
    if (spec?.kind !== 'list' || spec.scope !== 'session') return () => {};
    return ctx.slots.register({
      name: 'conversation.session.header.utilities', id: 'workbase.speech', order: 30,
      inject: (sessionId: SessionId) => ({ speechSessionId: sessionId }),
    }, props => <SpeechControl sessionId={props.speechSessionId} sessions={ctx.sessions} playback={speechPlayback} component={speechComponent}/>);
  });
  const insertWorkspaceFiles = async (sessionId: string, items: readonly WorkspaceFileDragItem[]) => {
    const scope = ctx.sessions.scope?.(sessionId as SessionId);
    if (!scope) return;
    const references = items.flatMap(item => {
      const reference = workspaceFileReference(item);
      return reference ? [reference] : [];
    });
    if (!references.length) return;
    const shell = (ctx.conversation as ConversationController).input.for(scope);
    if (!shell.canInsertReferences()) {
      shell.notify('error', t('当前会话正在提交，暂时无法插入文件'));
      return;
    }
    if (!shell.addReferences(references)) shell.notify('error', t('输入框未接受文件引用，请重试'));
  };
  let workspaceFilesApplied: boolean | undefined;
  let disposeSidebarFiles: (() => void) | undefined;
  const applyWorkspaceFilesEnhanced = (enabled: boolean) => {
    if (workspaceFilesApplied === enabled) return;
    workspaceFilesApplied = enabled;
    disposeSidebarFiles?.();
    disposeSidebarFiles = undefined;
    if (typeof document === 'undefined') return;
    disposeSidebarFiles = enabled
      ? installSidebarFilesTools(document, { insert: insertWorkspaceFiles })
      : installSidebarFilesCleanup(document);
  };
  let navigation = defaultNavigation(), revision = -1, stopped = false;
  type ReadAloudState = { enabled: boolean; busy: boolean; error?: string };
  let lastSpeechPreference = false, readAloudOfficialKnown = false;
  let readAloudEnabled = false, readAloudBusy = false, readAloudError: string | undefined;
  let readAloudGeneration = 0;
  let readAloudState: ReadAloudState = { enabled: false, busy: false };
  const readAloudListeners = new Set<() => void>();
  const setReadAloudState = (patch: Partial<ReadAloudState>) => {
    const next: ReadAloudState = {
      enabled: patch.enabled ?? readAloudEnabled,
      busy: patch.busy ?? readAloudBusy,
      error: 'error' in patch ? patch.error : readAloudError,
    };
    if (next.enabled === readAloudState.enabled && next.busy === readAloudState.busy && next.error === readAloudState.error) return;
    readAloudEnabled = next.enabled; readAloudBusy = next.busy; readAloudError = next.error;
    readAloudState = next;
    speechComponent.setEnabled(next.enabled);
    for (const listener of readAloudListeners) listener();
  };
  const readAloudManager = () => {
    const manager = (ctx.remote as unknown as { pluginManager?: PluginManagerPort } | undefined)?.pluginManager;
    return manager?.setBundleEnabled ? manager : undefined;
  };
  const refreshReadAloud = async (fallback?: boolean) => {
    const manager = readAloudManager();
    if (!manager?.listBundles) {
      if (!readAloudOfficialKnown && fallback !== undefined) setReadAloudState({ enabled: fallback });
      return false;
    }
    const generation = ++readAloudGeneration;
    try {
      const result = await manager.listBundles({ names: [SPEECH_READ_ALOUD_BUNDLE] });
      if (generation !== readAloudGeneration) return readAloudOfficialKnown;
      const bundle = result.ok ? result.value.find(item => item.name === SPEECH_READ_ALOUD_BUNDLE) : undefined;
      if (!result.ok) {
        if (!readAloudOfficialKnown && fallback !== undefined) setReadAloudState({ enabled: fallback });
        return readAloudOfficialKnown;
      }
      if (!bundle) {
        readAloudOfficialKnown = false;
        if (fallback !== undefined) setReadAloudState({ enabled: fallback });
        return false;
      }
      readAloudOfficialKnown = true;
      setReadAloudState({ enabled: bundle.enabled === true });
      return true;
    } catch {
      if (!readAloudOfficialKnown && fallback !== undefined) setReadAloudState({ enabled: fallback });
      return readAloudOfficialKnown;
    }
  };
  const readAloudControl: ReadAloudControl = {
    getSnapshot: () => readAloudState,
    subscribe: listener => { readAloudListeners.add(listener); return () => { readAloudListeners.delete(listener); }; },
    async setEnabled(enabled) {
      if (readAloudBusy || enabled === readAloudEnabled) return;
      const manager = readAloudManager();
      if (!manager?.setBundleEnabled) { setReadAloudState({ enabled }); return; }
      setReadAloudState({ busy: true, error: undefined });
      try {
        const result = await manager.setBundleEnabled(SPEECH_READ_ALOUD_BUNDLE, enabled);
        if (!result.ok) throw new Error(result.error.message || '语音朗读切换失败');
        const change = result.value;
        if (change && ['failed', 'cancelled'].includes(change.application)) {
          throw new Error(change.error?.diagnostic || change.error?.code || change.error?.message || '语音朗读切换失败');
        }
        if (!await refreshReadAloud(enabled)) setReadAloudState({ enabled });
      } catch (error) {
        await refreshReadAloud();
        const message = error instanceof Error ? error.message
          : typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message
          : error ? String(error) : '语音朗读切换失败';
        setReadAloudState({ busy: false, error: message });
        throw error;
      } finally {
        setReadAloudState({ busy: false });
      }
    },
  };
  // 工作台与官方插件页共用同一个 pluginManager 开关状态，任一侧变更都通过官方事件重读。
  const startReadAloudSync = () => {
    if (!readAloudManager()) return () => {};
    const remote = ctx.remote as unknown as {
      $on?: (event: string, listener: (...args: unknown[]) => void) => (() => void) | undefined;
    } | undefined;
    let stopChanged: (() => void) | undefined;
    try {
      stopChanged = remote?.$on?.('plugin-manager/changed', () => { void refreshReadAloud(); });
    } catch { /* 无远程事件权限时仍可在设置操作时直接读写官方接口。 */ }
    const on = (ctx as unknown as {
      on?: (event: string, listener: () => void) => (() => void) | undefined;
    }).on;
    const stopReset = typeof on === 'function' ? on.call(ctx, 'connection/reset', () => { void refreshReadAloud(); }) : undefined;
    void refreshReadAloud();
    return () => { if (typeof stopChanged === 'function') stopChanged(); if (typeof stopReset === 'function') stopReset(); };
  };
  const stopReadAloudSync = startReadAloudSync();
  ctx.effect(() => stopReadAloudSync);
  let pluginUpdateVisible = true;
  const updateSession = pluginUpdateSession(typeof window === 'undefined' ? undefined : window);
  let updateController: PluginUpdateController | undefined, automaticChoice: boolean | undefined;
  const updateListeners = new Set<() => void>();
  const visibility = {
    getSnapshot: () => pluginUpdateVisible,
    subscribe: (listener: () => void) => { updateListeners.add(listener); return () => { updateListeners.delete(listener); }; },
  };
  let terminalSettingsVisible = false, terminalPort: TerminalPort | undefined;
  const terminalListeners = new Set<() => void>();
  const notifyTerminal = () => { for (const listener of terminalListeners) listener(); };
  const terminalVisibility: Readable<boolean> = {
    getSnapshot: () => terminalSettingsVisible,
    subscribe: listener => { terminalListeners.add(listener); return () => { terminalListeners.delete(listener); }; },
  };
  const terminalService: Readable<TerminalPort | undefined> = {
    getSnapshot: () => terminalPort, subscribe: terminalVisibility.subscribe,
  };
  let terminalPalette: TerminalPalette | undefined, paletteSupported = false;
  const paletteStore: Readable<TerminalPalette | undefined> = {
    getSnapshot: () => terminalPalette, subscribe: terminalVisibility.subscribe,
  };
  const paletteSupport: Readable<boolean> = {
    getSnapshot: () => paletteSupported, subscribe: terminalVisibility.subscribe,
  };
  const palettePort = {
    store: paletteStore, supported: paletteSupport,
    async save(expected: TerminalPalette, value: TerminalPalette, signal: AbortSignal) {
      await rawCall({ op: 'terminal-palette', expected, value }, signal);
      if (JSON.stringify(terminalPalette) === JSON.stringify(expected)) {
        terminalPalette = value; notifyTerminal();
      }
    },
    async download(signal: AbortSignal) {
      const value = await rawCall({ op: 'terminal-catppuccin' }, signal) as { catppuccin: unknown; sourceRevision: string };
      return { catppuccin: catppuccinSchema.parse(value.catppuccin), sourceRevision: value.sourceRevision };
    },
  };
  ctx.effect(() => installColoredTerminal(ctx.slots as unknown as TerminalSlots, paletteStore, terminalVisibility, ready => {
    if (paletteSupported !== ready) { paletteSupported = ready; notifyTerminal(); }
  }));
  ctx.inject(['webTerminals'], scope => {
    const port = (scope as unknown as { get(name: string): TerminalPort }).get('webTerminals');
    scope.effect(() => {
      const verified: TerminalPort = {
        launchShells: (sessionId, signal) => port.launchShells(sessionId, signal),
        selectShell(path) {
          port.selectShell(path);
          // 官方 rememberShell 吞掉存储异常；只读回官方已核对的偏好键，
          // 不自行写入，也不把 launchShells 的首项兜底当成保存成功。
          if (window.localStorage.getItem('dsh.terminal.shell') !== path)
            throw new Error('默认 Shell 未能保存在当前浏览器，请检查存储权限或空间后重试。');
        },
      };
      terminalPort = verified; notifyTerminal();
      return () => { if (terminalPort === verified) { terminalPort = undefined; notifyTerminal(); } };
    });
  });
  ctx.inject(['configForms', 'locale'], scope => {
    const forms = (scope as unknown as { get(name: string): {
      get<T>(name: string): SettingsFormScope<T>;
    } }).get('configForms');
    const locale = (scope as unknown as { get(name: string): {
      bind(namespace: string): (key: string) => string;
    } }).get('locale');
    const officialText = locale.bind('settings.shell');
    // 目录只由官方 plugins.item 提供；工作台仅贡献详情，复用原官方模型。
    scope.slots.inject('plugins.detail.section', () => {
      const slots = scope.slots;
      let selected: StoredEntry | undefined, remove: (() => void) | undefined;
      let closed = false;
      const originalWinner = () => slots.entriesOfSlot('plugins.item').find(entry => entry.options.id === 'shell');
      const reconcile = () => {
        if (closed) return;
        // :has 将原表单显隐绑定到实际挂载的扩展；不支持时保留原官方页面。
        const winner = terminalSettingsVisible && CSS.supports('selector(:has(*))') ? originalWinner() : undefined;
        const next = winner?.locale === 'settings.shell' && !winner.store && !winner.children ? winner : undefined;
        if (next === selected) return;
        const dispose = remove; remove = undefined; selected = undefined; dispose?.();
        if (!next?.inject) return;
        let face: unknown;
        try { face = next.inject(); } catch { return; }
        if (!officialShellFace(face)) return;
        const official = face;
        selected = next;
        remove = slots.register({ name: 'plugins.detail.section', id: 'workbase.terminal-settings' }, props => {
          if (props.subject.kind !== 'item' || props.subject.id !== 'shell') return null;
          return <TerminalSettings theme={forms.get<TerminalTheme>('ui-theme')} terminal={terminalService} palette={palettePort}
            sessions={ctx.sessions.list} official={official} officialText={officialText}
            isLive={() => !closed && terminalSettingsVisible && originalWinner() === next}/>;
        });
      };
      const unsubscribeSlots = slots.subscribe('plugins.item', reconcile);
      const unsubscribeVisibility = terminalVisibility.subscribe(reconcile);
      reconcile();
      return () => {
        closed = true; unsubscribeSlots(); unsubscribeVisibility(); remove?.();
      };
    });
  });
  const startAutomaticUpdate = () => {
    if (stopped || !updateController || automaticChoice === undefined) return;
    const enabled = automaticChoice;
    automaticChoice = false;
    void updateController.autoUpdate(enabled);
  };
  let mainReady = false, startupChoice: boolean | undefined, startupSignal: AbortSignal | undefined;
  let backupStartupSent = false, backupStartupTimer: ReturnType<typeof setTimeout> | undefined;
  const startStartupBackup = () => {
    if (stopped || !mainReady || revision < 0 || backupStartupSent) return;
    const uploads = (ctx.conversation as unknown as {
      fileUploads?: { getSnapshot(): Record<string, { status: string }> };
    } | undefined)?.fileUploads?.getSnapshot();
    if (automaticChoice === true || updateController?.busy
      || Object.values(uploads ?? {}).some(upload => upload.status === 'uploading')) {
      if (backupStartupTimer) clearTimeout(backupStartupTimer);
      backupStartupTimer = setTimeout(startStartupBackup, 5000);
      return;
    }
    // 去重最终由宿主负责，多个窗口/页面重挂载不会重复创建后端任务。
    backupStartupSent = true;
    void rawCall({ op: 'backup-startup' }).catch(() => { /* 自动失败在设置页读取，启动不弹窗。 */ });
  };
  const openStartupPanel = () => {
    if (stopped || !mainReady || startupChoice !== true || !startupSignal || startupSignal.aborted) return;
    startupChoice = false;
    ctx.layout.selectPanel('dsh-workbase' as MainPanelId);
  };
  let updateSidebar: (() => void) | undefined, updateHeader: (() => void) | undefined;
  const acceptSnapshot = (snapshot: Snapshot) => {
    if (stopped || snapshot.revision < revision) return false;
    revision = snapshot.revision;
    const speechEnabled = snapshot.preferences.speechComponentEnabled === true;
    lastSpeechPreference = speechEnabled;
    if (!readAloudOfficialKnown && !readAloudBusy) setReadAloudState({ enabled: speechEnabled });
    if (!readAloudOfficialKnown) void refreshReadAloud(speechEnabled);
    // 宿主设置外壳的开关只由样式消费：属性挂在 <html> 上，弹窗 portal 到 body 时才拿得到。
    // 服务端渲染与部分宿主测试没有 document，这里必须容忍缺失。
    const hostShell = snapshot.preferences.hostSettingsShell === true;
    if (typeof document !== 'undefined') {
      if (hostShell) document.documentElement.setAttribute?.('data-wb-host-settings', 'on');
      else document.documentElement.removeAttribute?.('data-wb-host-settings');
    }
    memory.theme = snapshot.preferences.theme;
    const nextPalette = snapshot.preferences.terminalPalette ?? defaultTerminalPalette();
    if (JSON.stringify(nextPalette) !== JSON.stringify(terminalPalette)) {
      terminalPalette = nextPalette; notifyTerminal();
    }
    setLanguage(snapshot.preferences.language ?? 'follow');
    if (automaticChoice === undefined) {
      automaticChoice = updateSession.automaticChoice ??= snapshot.preferences.pluginAutoUpdate === true;
      startAutomaticUpdate();
    }
    startStartupBackup();
    const next = snapshot.preferences.navigation ?? defaultNavigation();
    const sidebarChanged = next.sidebarName !== navigation.sidebarName || next.sidebarVisible !== navigation.sidebarVisible
      || next.sidebarPosition !== navigation.sidebarPosition;
    const headerChanged = next.headerButtonVisible !== navigation.headerButtonVisible;
    navigation = { ...next };
    applyWorkspaceFilesEnhanced(snapshot.preferences.workspaceFilesEnhanced === true);
    const nextUpdateVisible = snapshot.preferences.pluginUpdateVisible ?? true;
    const nextTerminalVisible = snapshot.preferences.terminalSettingsVisible ?? false;
    if (nextTerminalVisible !== terminalSettingsVisible) {
      terminalSettingsVisible = nextTerminalVisible; notifyTerminal();
    }
    if (nextUpdateVisible !== pluginUpdateVisible) {
      pluginUpdateVisible = nextUpdateVisible;
      for (const listener of updateListeners) listener();
    }
    if (sidebarChanged) updateSidebar?.();
    if (headerChanged) updateHeader?.();
    if (Array.isArray(snapshot.projects)) rememberSnapshot(api, localizedSnapshot(snapshot));
    return true;
  };
  const refreshNavigation = async () => {
    try {
      const snapshot = await rawCall({ op: 'snapshot' }) as Snapshot;
      if (!acceptSnapshot(snapshot)) return;
      if (startupChoice === undefined && startupSignal && !startupSignal.aborted) {
        startupChoice = snapshot.preferences.openOnStartup === true;
        openStartupPanel();
      }
    }
    catch { /* 配置读取失败保留当前入口；工作台自身显示同步错误。 */ }
  };
  // 只认官方工作树／面板的准确接点，不把其他含 forge 的服务当成套件已启用。
  // 0.4.0 起工作树界面拆到 worktreeUi.requestWorktree(sessionId, from, name)；
  // forgePanel.requestWorktree 只接受 session（从 HEAD 创建），旧宿主才使用旧签名。
  type WorktreeUi = { requestWorktree(sessionId: string, from: string, name?: string | null): Promise<{ ok: boolean }> };
  type ForgePanel = { requestWorktree(sessionId: string, from?: string): Promise<{ ok: boolean }> };
  const findWorktreeUi = () => {
    for (const read of [
      () => (ctx.remote as unknown as { worktreeUi?: WorktreeUi }).worktreeUi,
      () => (ctx as unknown as { get(name: string): WorktreeUi | undefined }).get('remote:worktreeUi'),
    ]) {
      try {
        const panel = read();
        if (typeof panel?.requestWorktree === 'function') return panel;
      } catch { /* 官方工作树界面尚未挂载或已卸载。 */ }
    }
    return null;
  };
  const findForgePanel = () => {
    for (const read of [
      () => (ctx.remote as unknown as { forgePanel?: ForgePanel }).forgePanel,
      () => (ctx as unknown as { get(name: string): ForgePanel | undefined }).get('remote:forgePanel'),
    ]) {
      try {
        const panel = read();
        if (typeof panel?.requestWorktree === 'function') return panel;
      } catch { /* 官方面板尚未挂载或已卸载。 */ }
    }
    return null;
  };
  /**
   * 待办附件与图片四个端点的公共骨架：拼 query → fetch → 统一 ok 检查与错误抛出。
   * 四个方法只声明各自的路径、请求体与返回解析，失败文案按端点传入，不再各抄一遍检查。
   */
  const fetchTodoResource = async (path: string, query: URLSearchParams, init: RequestInit, failLabel: string) => {
    const response = await fetch(`api/workbase/${path}?${query}`, init);
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { message?: string } | null;
      throw new Error(result?.message ?? `${failLabel}（${response.status}）`);
    }
    return response;
  };
  // 头部按钮的「进入所属项目详情」：点击时先解析当前主视图会话归属的工作区与项目，
  // 把目标暂存在 pendingProject，等工作台面板挂载（或已挂载的 effect 触发）后再消费。
  // 解析失败只打开面板，不阻塞入口本身。
  let pendingProjectId: string | undefined;
  const pendingProjectListeners = new Set<() => void>();
  const pendingProject = {
    getSnapshot: () => pendingProjectId,
    subscribe: (listener: () => void) => {
      pendingProjectListeners.add(listener);
      return () => { pendingProjectListeners.delete(listener); };
    },
    clear: () => {
      if (pendingProjectId === undefined) return;
      pendingProjectId = undefined;
      for (const listener of pendingProjectListeners) listener();
    },
  };
  let pendingTodoTarget: { projectId: string; todoId: string } | undefined;
  const pendingTodoListeners = new Set<() => void>();
  const pendingTodo = {
    getSnapshot: () => pendingTodoTarget,
    subscribe: (listener: () => void) => {
      pendingTodoListeners.add(listener);
      return () => { pendingTodoListeners.delete(listener); };
    },
    clear: () => {
      if (pendingTodoTarget === undefined) return;
      pendingTodoTarget = undefined;
      for (const listener of pendingTodoListeners) listener();
    },
  };
  const openWorkbaseForSession = () => {
    const fallback = () => ctx.layout.selectPanel('dsh-workbase' as MainPanelId);
    try {
      // 主视图会话的判定与宿主自身一致（tree.ts 的 mainSessionId）：retainedBy.mainView > 0。
      // SDK 的 cordis 增强用 .ts 后缀相对导入，本仓库的解析下部分字段退化成 {}，这里按已发布的形状窄化。
      const sessions = ctx.sessions.list.getSnapshot() as { byId?: Record<string, { id?: string; retainedBy?: { mainView?: number } }> };
      const sessionId = Object.values(sessions.byId ?? {}).find(session => (session.retainedBy?.mainView ?? 0) > 0)?.id;
      const workspace = sessionId
        ? ctx.workspaces.list.getSnapshot().items.find(item => item.sessionIds.includes(sessionId as SessionId))
        : undefined;
      if (!workspace) { fallback(); return; }
      // 先解析归属再开面板：面板挂载时暂存已经就位，工作台首帧直接渲染目标详情，不会先闪一帧首页再切换。
      void rawCall({ op: 'native-session-check', workspaceId: workspace.workspaceId } as Command).then(value => {
        if (stopped) return;
        const projectId = (value as { projectId?: string }).projectId;
        if (projectId) {
          pendingProjectId = projectId;
          for (const listener of pendingProjectListeners) listener();
        }
        fallback();
      }).catch(() => { if (!stopped) fallback(); /* 关联不可用时只打开面板。 */ });
    } catch { fallback(); /* 宿主列表不可用时只打开面板。 */ }
  };
  const api: ClientPort = {
    projectSidebar,
    async uploadTodoAttachment(todo, file) {
      const query = new URLSearchParams({ projectId: todo.projectId, id: todo.id, expectedVersion: String(todo.version), name: file.name });
      const response = await fetchTodoResource('todo-attachment', query,
        { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file }, '附件上传失败');
      return await response.json() as Todo;
    },
    async readTodoAttachment(todo, attachment, signal) {
      const query = new URLSearchParams({ projectId: todo.projectId, id: todo.id, attachmentId: attachment.attachmentId });
      const response = await fetchTodoResource('todo-attachment/content', query, { signal }, '附件读取失败');
      return response.blob();
    },
    renderMarkdown: (text, pathImages) => <MarkdownText text={text} pathImages={pathImages}
      labels={{ code: { copyLabel: '复制', copiedLabel: '已复制' }, footnotes: '脚注' }}/>,
    async uploadTodoImage(todo, file) {
      const query = new URLSearchParams({ projectId: todo.projectId, id: todo.id, expectedVersion: String(todo.version) });
      const response = await fetchTodoResource('todo-image', query,
        { method: 'POST', headers: { 'Content-Type': file.type }, body: file }, '图片上传失败');
      return await response.json() as Todo;
    },
    async readTodoImage(todo, image, signal) {
      const query = new URLSearchParams({ projectId: todo.projectId, id: todo.id, attachmentId: image.attachmentId });
      const response = await fetchTodoResource('todo-image/content', query, { signal }, '图片读取失败');
      return response.blob();
    },
    async openTodoSession(todo, preset) {
      const key = JSON.stringify([todo.projectId, todo.id, todo.version, preset]);
      const requestKey = `todo:${key}`;
      const pending = todoPending.get(key) ?? {};
      todoPending.set(key, pending);
      if (pending.running) { await pending.running; return; }
      const navigationSignal = ctx.layout.beginNavigation();
      let prepared: SessionReference | undefined;
      try { await prepareTodoSession(todo, {
        signal: navigationSignal,
        validate: async sessionId => {
          await rawCall({ op: 'begin-session', projectId: todo.projectId, preset, sessionId }, navigationSignal);
          navigationSignal.throwIfAborted();
          if (pending.drafted && !prepared) {
            prepared = ctx.sessions.retain(sessionId as SessionId, { source: 'workbaseTodo' });
            await prepared.ready;
            navigationSignal.throwIfAborted();
          }
        },
        read: attachment => api.readTodoAttachment!(todo, attachment, navigationSignal),
        begin: async () => {
          navigationSignal.throwIfAborted();
          const requestId = memory.composer.creationRequests[requestKey] ??= crypto.randomUUID();
          memory.save();
          const result = await rawCall({ op: 'begin-session', projectId: todo.projectId, preset, requestId }) as { sessionId: string };
          return result.sessionId;
        },
        draft: async (sessionId, text, blobs) => {
          navigationSignal.throwIfAborted();
          const reference = ctx.sessions.retain(sessionId as SessionId, { source: 'workbaseTodo' });
          prepared = reference;
          try {
            await reference.ready; navigationSignal.throwIfAborted();
            const conversation = ctx.conversation as ConversationController;
            const shell = conversation.input.for(reference.binding.ctx);
            const state = shell.state.getSnapshot();
            if (!['plain', 'claimed'].includes(state.phase)) throw new Error('目标会话正在提交，草稿交接失败，请重试');
            const files = blobs.map((blob, index) => blob instanceof File ? blob : new File([blob], `todo-${index + 1}`, { type: blob.type }));
            const imageFiles = files.filter(file => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type));
            const limits = reference.binding.session.getSnapshot().imageLimits;
            if (limits && (imageFiles.length > limits.maxImagesPerMessage || imageFiles.some(f => f.size > limits.maxImageBytes)
              || imageFiles.reduce((sum, f) => sum + f.size, 0) > limits.maxMessageImageBytes))
              throw new Error('待办图片超过宿主单条消息限制，请减少图片后重试');
            const attachments = conversation.createDrafts(reference.sessionId, files, true);
            if (attachments.length && !shell.addAttachments(attachments.map(a => a.id))) {
              conversation.releaseDraftAttachments(attachments); throw new Error('目标会话未接受附件，请重试');
            }
            shell.setDraft(text);
          } catch (error) { reference.release(); prepared = undefined; throw error; }
        },
        open: id => {
          navigationSignal.throwIfAborted();
          api.openSession(id);
          if (!prepared) throw new Error('会话草稿未准备完成');
          const reference = prepared; prepared = undefined;
          let release: (() => void) | undefined, finished = false;
          release = releaseAfterAdoption(reference, ctx.sessions.retainInfo(id as SessionId), () => {
            finished = true; if (release) todoHandoffs.delete(release);
          });
          if (!finished) todoHandoffs.add(release);
        },
      }, pending); todoPending.delete(key); delete memory.composer.creationRequests[requestKey]; memory.save();
      } catch (error) { prepared?.release(); throw error; }
    },
    renderComposerProject: props => <ComposerProjectPicker {...props}/>,
    pluginUpdateBusy: {
      getSnapshot: () => updateController?.busy ?? false,
      subscribe: visibility.subscribe,
    },
    readAloud: readAloudControl,
    pendingProject,
    pendingTodo,
    async call(command, signal) {
      const value = await rawCall(command, signal);
      if (command.op === 'snapshot') acceptSnapshot(value as Snapshot);
      else if (command.op === 'speech-save' || command.op === 'speech-status' || command.op === 'speech-official-voice')
        speechPlayback.configure(value as SpeechStatus);
      else if (command.op === 'launch-catalog') {
        const forms = ctx.get('configForms') as { developerTools?: { enabled: { getSnapshot(): boolean } } } | undefined;
        if (forms?.developerTools?.enabled.getSnapshot() === false) {
          const catalog = value as LaunchCatalog;
          return { ...catalog, presets: catalog.presets.filter(p => !p.requiresCodingTools) };
        }
      }
      // preferences／settings 可能改变入口导航；这里刷新一次并把快照写入缓存，
      // 工作台随后的 load() 会直接复用同一份快照，不再重复发请求。
      else if (command.op === 'settings' || command.op === 'preferences') await refreshNavigation();
      return value;
    },
    openSession(id) { ctx.uiWorkspace.openSession(id as SessionId); ctx.layout.selectPanel(null); },
    async newSession(workspaceId) {
      const signal = ctx.layout.beginNavigation();
      const id = await ctx.uiWorkspace.connectWorkspace(workspaceId as WorkspaceId);
      if (signal.aborted) return;
      ctx.uiWorkspace.openSession(id);
      ctx.layout.selectPanel(null);
    },
    pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
    forgeAvailable: () => findWorktreeUi() !== null || findForgePanel() !== null,
    async requestWorktree(sessionId, from) {
      const worktree = findWorktreeUi();
      if (worktree) return (await worktree.requestWorktree(sessionId, from, null)).ok;
      const panel = findForgePanel();
      if (!panel) return false;
      return (await panel.requestWorktree(sessionId, from)).ok;
    },
    async revealDirectory(projectId) {
      // 打开目录由服务端完成：平台 SessionController.openWorkspacePath 优先，缺失时服务端本机回退。
      try { return (await rawCall({ op: 'reveal-directory', projectId } as Command) as { revealed?: boolean }).revealed === true; }
      catch { return false; }
    },
    async addProject(directory) {
      const before = ctx.workspaces.list.getSnapshot();
      const created = await ctx.workspaces.create({ path: directory });
      // 路径正规化和重复检测由宿主完成，不自行扫描磁盘。
      return !before.items.some(w => w.workspaceId === created.workspaceId);
    },
    async archiveSession(id, archived) {
      if (archived) await ctx.uiWorkspace.archiveSession(id as SessionId);
      else await ctx.uiWorkspace.unarchiveSession(id as SessionId);
    },
    subscribe(listener) {
      const workspace = ctx.workspaces.list.subscribe(listener);
      const reset = ctx.on('connection/reset', listener);
      return () => { workspace(); reset(); };
    },
  };
  const sessionTodoClient: SessionTodoClient = {
    load: signal => readSnapshot(api, signal),
    call: (command, signal) => api.call(command, signal),
    subscribe: listener => api.subscribe(listener),
    workspaceIdOf(sessionId) {
      try {
        return ctx.workspaces.list.getSnapshot().items.find(item => item.sessionIds.includes(sessionId as SessionId))?.workspaceId;
      } catch { return undefined; }
    },
  };
  const openProjectPanel = (projectId: string, todoId?: string) => {
    pendingProjectId = projectId;
    for (const listener of pendingProjectListeners) listener();
    pendingTodoTarget = todoId ? { projectId, todoId } : undefined;
    for (const listener of pendingTodoListeners) listener();
    ctx.layout.selectPanel('dsh-workbase' as MainPanelId);
  };
  ctx.slots.inject('conversation.session.header.utilities', () => {
    const spec = ctx.slots.spec?.('conversation.session.header.utilities');
    if (spec?.kind !== 'list' || spec.scope !== 'session') return () => {};
    return ctx.slots.register({
      name: 'conversation.session.header.utilities', id: 'workbase.session-todos', order: 20,
      inject: (sessionId: SessionId) => ({ sessionId }),
    }, props => <SessionTodoDock sessionId={props.sessionId} client={sessionTodoClient} openProject={openProjectPanel}/>);
  });
  ctx.effect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined'
      || typeof window.addEventListener !== 'function' || typeof document.addEventListener !== 'function') return () => {};
    const flushMemory = () => memory.flush();
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushMemory(); };
    window.addEventListener('pagehide', flushMemory);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushMemory);
      document.removeEventListener('visibilitychange', onVisibility);
      flushMemory();
    };
  });
  ctx.effect(() => {
    const style = document.createElement('style');
    style.id = 'dsh-workbase-styles';
    style.textContent = prototypeCss + '\n' + css;
    document.head.append(style);
    return () => { style.remove(); document.documentElement?.removeAttribute?.('data-wb-host-settings'); };
  });
  // 宿主条目自带的子槽可能已由宿主自己声明（web 壳把 conversation.input.model.label 声明在
  // conversation.input.model 上）。镜像条目再声明同名子槽会让 register 抛 "already declared"，
  // 整个客户端插件随后激活失败（侧栏入口、工作台页面全部消失）；因此只镜像仍是空位的子槽，
  // 缺失的子槽只影响被镜像控件的内部渲染，不影响插件整体加载。
  const undeclaredChildren = <T extends object>(children: T | undefined): T | undefined => {
    if (!children) return undefined;
    const probe = (ctx.slots as { spec?: (key: string) => unknown }).spec;
    if (typeof probe !== 'function') return children;
    const free = (key: string) => {
      try { return probe.call(ctx.slots, key) === undefined; }
      catch { return true; }
    };
    const kept = Object.entries(children).filter(([key]) => free(key));
    if (kept.length === Object.keys(children).length) return children;
    if (!kept.length) return undefined;
    return Object.fromEntries(kept) as T;
  };
  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register(
      { name: 'main', key: 'dsh-workbase', children: {
        'workbase.command-menu': { kind: 'single', scope: 'session' },
        'workbase.model-selector': { kind: 'single', scope: 'session' },
        'workbase.input-activity': { kind: 'single', scope: 'session' },
        'workbase.sidebar-expand': { kind: 'single', scope: 'session' },
      } },
      props => {
        if (projectSidebar && props?.renderSlot) api.renderProjectSidebar = () =>
          <ProjectSidebarHeader controller={projectSidebar} SessionProvider={props.SessionProvider} renderSlot={props.renderSlot}/>;
        if (props?.renderSlot) api.renderComposerMenu = options => <ComposerMenu ctx={ctx} memory={memory} access={nativeAccess} {...options}
          SessionProvider={props.SessionProvider} renderSlot={props.renderSlot}/>;
        return <Workbase api={api} memory={memory}/>;
      },
    );
    let disposeComposer: (() => void) | undefined;
    let disposeModel: (() => void) | undefined;
    let disposeActivity: (() => void) | undefined;
    let previous: unknown;
    let previousModel: unknown;
    let previousActivity: unknown;
    let modelChildren: (() => void)[] = [];
    let previousModelEntries: unknown[] = [];
    const mirrorModelChildren = (name: 'workbase.model-selector.label' | 'workbase.model-selector.options' | 'workbase.model-selector.pane',
      entries: readonly unknown[], extra: (entry: any) => Record<string, unknown>) => {
      for (const raw of entries) {
        const entry = raw as any;
        modelChildren.push(ctx.slots.register({
          name, locale: entry.locale, inject: entry.inject, ...extra(entry),
        }, (props: Record<string, unknown>) => createElement(ComposerOfficialEntry, {
          ...props, component: entry.component as ComponentType<Record<string, unknown>>,
        })));
      }
    };
    const syncModelChildren = () => {
      if (!previousModel) return;
      const readEntries = ctx.slots.entriesOfSlot as unknown as ((key: string) => readonly unknown[]) | undefined;
      const label = readEntries?.call(ctx.slots, 'conversation.input.model.label') ?? [];
      const options = readEntries?.call(ctx.slots, 'conversation.input.model.options') ?? [];
      const pane = readEntries?.call(ctx.slots, 'conversation.input.model.pane') ?? [];
      const current = [...label, ...options, ...pane];
      if (current.length === previousModelEntries.length && current.every((entry, i) => entry === previousModelEntries[i])) return;
      previousModelEntries = current;
      for (const dispose of modelChildren.splice(0)) dispose();
      mirrorModelChildren('workbase.model-selector.label', label, () => ({}));
      mirrorModelChildren('workbase.model-selector.options', options, entry => ({ id: entry.options?.id, order: entry.options?.order }));
      mirrorModelChildren('workbase.model-selector.pane', pane, entry => ({ key: entry.options?.key, order: entry.options?.order }));
    };
    const updateMenu = () => {
      const menu = ctx.slots.entriesOfSlot?.('conversation.input.overlay').find(entry => entry.options.id === 'slash-menu');
      if (menu !== previous) {
        previous = menu; disposeComposer?.(); disposeComposer = undefined;
        if (menu) disposeComposer = ctx.slots.register({
          name: 'workbase.command-menu', locale: 'slash.menu',
          inject: (sessionId: SessionId) => (menu.inject as unknown as (id: SessionId) => Record<string, unknown>)(sessionId),
        }, (props: Record<string, unknown>) => createElement(menu.component as ComponentType<Record<string, unknown>>, props));
      }
      const model = ctx.slots.entriesOfSlot?.('conversation.input.model')[0];
      if (model !== previousModel) {
        for (const dispose of modelChildren.splice(0)) dispose();
        previousModelEntries = [];
        previousModel = model; disposeModel?.(); disposeModel = undefined;
        if (model) disposeModel = ctx.slots.register({
          name: 'workbase.model-selector', locale: model.locale as (keyof LocaleNamespaceMap & string) | undefined,
          children: {
            'workbase.model-selector.label': { kind: 'single', scope: 'session', inline: true },
            'workbase.model-selector.options': { kind: 'list', scope: 'session' },
            'workbase.model-selector.pane': { kind: 'keyed', scope: 'session' },
          },
          inject: (sessionId: SessionId) => (model.inject as unknown as (id: SessionId) => { directory: Parameters<typeof ComposerModelSlot>[0]['directory'] } & Record<string, unknown>)(sessionId),
        }, props => <ComposerModelSlot component={model.component as ComponentType<Record<string, unknown>>}
          directory={props.directory as Parameters<typeof ComposerModelSlot>[0]['directory']} onState={props.onState}
          {...props}/>);
      }
      syncModelChildren();
      const activity = ctx.slots.entriesOfSlot?.('conversation.input.activity').find(entry => entry.locale === 'voice-input');
      if (activity !== previousActivity) {
        previousActivity = activity; disposeActivity?.(); disposeActivity = undefined;
        if (activity) disposeActivity = ctx.slots.register({
          name: 'workbase.input-activity', locale: activity.locale as (keyof LocaleNamespaceMap & string) | undefined,
          children: undeclaredChildren(activity.children) as typeof activity.children,
          inject: (sessionId: SessionId) => (activity.inject as unknown as (id: SessionId) => Record<string, unknown>)(sessionId),
        }, props => <ComposerActivity {...props} component={activity.component as ComponentType<Record<string, unknown>>}/>);
      }
    };
    updateMenu();
    const stopMenu = ctx.on?.('slots/changed', updateMenu);
    const stopModel = ctx.slots.subscribe?.('conversation.input.model', updateMenu);
    const subscribeSlot = ctx.slots.subscribe as unknown as ((key: string, listener: () => void) => () => void) | undefined;
    const stopModelChildren = [
      subscribeSlot?.call(ctx.slots, 'conversation.input.model.label', updateMenu),
      subscribeSlot?.call(ctx.slots, 'conversation.input.model.options', updateMenu),
      subscribeSlot?.call(ctx.slots, 'conversation.input.model.pane', updateMenu),
    ];
    // 订阅官方语音插槽的注册变化，跟随套件启停，不以“已安装”或首次探测缓存判断。
    const stopActivity = ctx.slots.subscribe?.('conversation.input.activity', updateMenu);
    mainReady = true;
    openStartupPanel();
    startStartupBackup();
    return () => { mainReady = false; stopMenu?.(); stopModel?.(); stopModelChildren.forEach(stop => stop?.()); stopActivity?.(); disposeComposer?.(); for (const dispose of modelChildren.splice(0)) dispose(); disposeModel?.(); disposeActivity?.(); dispose(); };
  });
  ctx.slots.inject('sidebar.panellist', () => {
    let dispose: (() => void) | undefined;
    let previous: { label: string; order: number } | undefined;
    let updating = false;
    const update = () => {
      if (updating) return;
      const orders = ctx.slots.entriesOfSlot?.('sidebar.panellist')
        .filter(entry => entry.options.id !== 'dsh-workbase')
        .map(entry => typeof entry.options.order === 'number' && Number.isFinite(entry.options.order) ? entry.options.order : 0)
        .sort((a, b) => a - b);
      const position = navigation.sidebarPosition;
      let order = position > 0 ? position : Number.MAX_SAFE_INTEGER + position;
      if (orders) {
        const index = position < 0 ? Math.max(0, orders.length + position + 1)
          : Math.min(position - 1, orders.length);
        const before = orders[index - 1], after = orders[index];
        order = before === undefined ? (after === undefined ? 0 : after - 1)
          : after === undefined ? before + 1 : before / 2 + after / 2;
      }
      const label = navigation.sidebarName === '项目概览' ? t('项目概览') : navigation.sidebarName;
      if (navigation.sidebarVisible ? previous?.label === label && previous.order === order : !previous) return;
      // 注册/移除也会同步通知插槽订阅，避免自己的通知触发递归注册。
      updating = true;
      try {
        dispose?.(); dispose = undefined; previous = undefined;
        if (navigation.sidebarVisible) {
          previous = { label, order };
          dispose = ctx.slots.register(
            { name: 'sidebar.panellist', id: 'dsh-workbase', order, label: () => label },
            props => <Icon name="grid" size={props.size}/>,
          );
        }
      } finally { updating = false; }
    };
    updateSidebar = update;
    update();
    const stop = ctx.slots.subscribe?.('sidebar.panellist', update);
    const stopLocale = onWorkbaseLocaleChange(update);
    return () => { updateSidebar = undefined; stopLocale?.(); stop?.(); dispose?.(); };
  });
  ctx.slots.inject('conversation.header.leading', () => {
    let dispose: (() => void) | undefined;
    const update = () => {
      dispose?.(); dispose = undefined;
      if (navigation.headerButtonVisible) dispose = ctx.slots.register(
        { name: 'conversation.header.leading', priority: 10 },
        () => <WorkbaseButton open={openWorkbaseForSession}/>,
      );
    };
    updateHeader = update;
    update();
    return () => { updateHeader = undefined; dispose?.(); };
  });
  const installPluginUpdate = () => ctx.slots.inject('shell.overlay', () => {
    const manager = () => {
      const service = (ctx.remote as unknown as { pluginManager?: PluginManagerPort }).pluginManager;
      if (!service) throw new Error('当前宿主未提供插件更新服务');
      return service;
    };
    const controller = new PluginUpdateController({
      listBundles: () => manager().listBundles({}),
      listVersions: (name, options) => manager().listVersions(name, options),
      updateBundle: (name, version, options) => manager().updateBundle(name, version, options),
    }, undefined, updateSession);
    updateController = controller;
    const stopBusy = controller.subscribe(() => { for (const listener of updateListeners) listener(); });
    for (const listener of updateListeners) listener();
    startAutomaticUpdate();
    const remote = ctx.remote as unknown as { $on?(name: string, callback: (progress: UpdateProgress) => void): () => void };
    const unsubscribe = remote?.$on?.('plugin-manager/update-state', progress => controller.progress(progress));
    const dispose = ctx.slots.register({ name: 'shell.overlay', id: 'workbase.plugin-update' },
      () => <PluginUpdate controller={controller} visibility={visibility}/>);
    return () => {
      unsubscribe?.(); stopBusy(); controller.dispose();
      if (updateController === controller) updateController = undefined;
      for (const listener of updateListeners) listener();
      dispose?.();
    };
  });
  const access = (ctx as unknown as { get?: (name: string) => unknown }).get?.('remoteAccess') as {
    whenAccess?: (action: string, callback: () => (() => void) | Iterable<() => void>) => () => void;
  } | undefined;
  if (access?.whenAccess) ctx.effect(() => access.whenAccess!('pluginManager/listBundles', installPluginUpdate));
  else installPluginUpdate();
  ctx.effect(() => {
    // data-platform 由桌面 preload 设置。读取偏好前占用导航信号，
    // 用户后续选面板／新建会话会取消该信号，慢响应不抢占页面。
    const platform = document.documentElement.getAttribute('data-platform');
    if (['darwin', 'win32', 'linux'].includes(platform ?? '') && ctx.layout.panelInfo.getSnapshot().activePanelId === null) {
      startupSignal = ctx.layout.beginNavigation();
    }
    void refreshNavigation();
    const reset = ctx.on('connection/reset', () => { revision = -1; void refreshNavigation(); });
    return () => {
      stopped = true;
      disposeSidebarFiles?.(); disposeSidebarFiles = undefined;
      if (backupStartupTimer) clearTimeout(backupStartupTimer);
      reset();
    };
  });
}
export default { inject, apply };
