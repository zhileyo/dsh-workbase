import { createElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { errorText, languageTag, useWorkbaseLocale } from './i18n.js';
import { officialEnglish } from './official-i18n.js';
import type { Context } from '@deepseek-ai/cordis';
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { DraftSnapshot, SessionInput, ArbitrateKey, DraftAttachmentId, ComposerBarInjected, InputActions, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { ConversationController } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { ComposerBridge, ComposerMenuProps, ComposerProjectProps, UiMemory } from './api.js';
import { Icon, Picker, positionPopup } from './ui.js';

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'workbase.command-menu': { kind: 'single'; scope: 'session'; };
    'workbase.model-selector': { kind: 'single'; scope: 'session'; owner: {
      locked: boolean; onState(state: { ready: boolean; busy: boolean }): void;
    }; };
    'workbase.model-selector.label': { kind: 'single'; scope: 'session'; owner: Record<string, unknown>; };
    'workbase.model-selector.options': { kind: 'list'; scope: 'session'; owner: Record<string, unknown>; };
    'workbase.model-selector.pane': { kind: 'keyed'; scope: 'session'; owner: Record<string, unknown>; };
    'workbase.input-activity': { kind: 'single'; scope: 'session'; owner: {
      locked: boolean; onActiveChange(active: boolean): void;
      editor: HTMLTextAreaElement | null; readDraft(): DraftSnapshot;
    }; };
  }
  interface LocaleNamespaceMap { 'slash.menu': string; model: string; }
}
declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { workbaseComposer: unknown; }
}

/** textarea 是展开的剪贴板文本；宿主 TokenSpan 中每个引用／命令／引用块只占一位。
 * 导出给用例：偏移换算错一格的表现就是「插入位置错位」或「插入被静默拒绝」。 */
export function composerInsertionRange(draft: DraftSnapshot, start: number, end: number) {
  const atoms = [...draft.references, ...(draft.quotes ?? []),
    ...(draft.command ? [{ offset: 0, length: draft.command.token.trimEnd().length }] : [])]
    .filter(atom => atom.length > 0).sort((a, b) => a.offset - b.offset);
  const map = (offset: number) => {
    let removed = 0;
    for (const atom of atoms) {
      if (offset <= atom.offset) break;
      // 选区落在不可拆分引用内部时，按官方投影规则移动到引用之后。
      if (offset < atom.offset + atom.length)
        return { detect: atom.offset - removed + 1, clipboard: atom.offset + atom.length };
      removed += atom.length - 1;
    }
    return { detect: offset - removed, clipboard: offset };
  };
  return { start: map(start), end: map(end) };
}

/** 仅替换官方活动组件的选区动作，写入仍由宿主完成并保留一次撤销与版本保护。 */
export function composerActivityActions(actions: InputActions, editor: HTMLTextAreaElement | null,
  readDraft: () => DraftSnapshot, locked: () => boolean): InputActions {
  const captures = new WeakMap<TokenSpan, { text: string; start: number; end: number }>();
  return {
    ...actions,
    captureInsertion() {
      const draft = readDraft();
      const range = composerInsertionRange(draft, editor?.selectionStart ?? draft.text.length,
        editor?.selectionEnd ?? draft.text.length);
      const span = { start: editor?.value === draft.text ? range.start.detect : -1,
        end: range.end.detect, draftRev: actions.captureInsertion().draftRev };
      captures.set(span, { text: draft.text, start: range.start.clipboard, end: range.end.clipboard });
      return span;
    },
    insertText(text, span) {
      const capture = captures.get(span), draft = readDraft();
      if (!capture || !editor || !editor.isConnected || editor.disabled || locked()
        || editor.value !== draft.text || capture.text !== draft.text
        || actions.captureInsertion().draftRev !== span.draftRev) return false;
      const clean = text.replace(/\uFFFC/g, '');
      if (editor.maxLength >= 0 && draft.text.length - (capture.end - capture.start) + clean.length > editor.maxLength) return false;
      if (!actions.insertText(clean, span)) return false;
      captures.delete(span);
      actions.persistDraft();
      const next = readDraft().text, caret = capture.start + clean.length;
      requestAnimationFrame(() => {
        if (!editor.isConnected || editor.disabled || editor.value !== next || readDraft().text !== next) return;
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(caret, caret);
      });
      return true;
    },
  };
}

/** 运行时会话动作来自 SessionProvider，适配层只把 textarea 的选区交给官方组件。 */
export function ComposerActivity({ component, ...props }: PropsRuntime<'workbase.input-activity'> & {
  component: React.ComponentType<Record<string, unknown>>;
}) {
  const live = useRef(props);
  live.current = props;
  const actions = useMemo(() => composerActivityActions(props.inputActions, props.editor,
    () => live.current.readDraft(), () => live.current.locked), [props.inputActions, props.editor, props.sessionId]);
  const Component = component;
  return <Component {...props} inputActions={actions}/>;
}

interface ModelDirectoryState {
  current: { provider: string; model: string; reasoningEffort?: string } | null;
  routable: boolean | null;
  pending: unknown | null;
  status?: 'idle' | 'loading' | 'ready' | 'selecting' | 'error';
  error?: string | null;
  groups?: readonly ComposerModelGroup[];
}
export interface ComposerModelGroup {
  id: string; name: string;
  models: readonly { id: string; name: string; reasoning?: { defaultEffort?: string } }[];
}
interface ModelDirectoryPort {
  store: { getSnapshot(): ModelDirectoryState; subscribe(listener: () => void): () => void };
  load(): Promise<unknown>;
  select(selection: { provider: string; model: string; reasoningEffort?: string }): Promise<unknown>;
}
export function composerDropdownBounds(anchor: { bottom: number }, frame: { top: number; bottom: number }) {
  const top = Math.max(frame.top, anchor.bottom) + 8;
  return { top, maxHeight: Math.min(360, Math.max(0, frame.bottom - top - 8)) };
}
/** 快捷输入的模型菜单固定展开在模型按钮下方，水平跟随模型按钮并限制在工作台可见区域。 */
export function composerModelMenuBounds(
  trigger: { left: number; bottom: number },
  frame: { left: number; right: number; top: number; bottom: number }, width: number, gap = 8,
) {
  const top = Math.max(frame.top + gap, trigger.bottom + gap);
  const maxHeight = Math.min(360, Math.max(0, frame.bottom - top - gap));
  const left = Math.max(frame.left + gap, Math.min(frame.right - width - gap, trigger.left));
  return { top, left, maxHeight };
}
/** 官方模型暂不开放方向参数；只按关联菜单调整几何，不复制其内容与交互。 */
function useComposerDropdown(menuClass?: string) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    const doc = container.ownerDocument, view = doc.defaultView;
    if (!view) return;
    let menu: HTMLElement | null = null;
    let styles: MutationObserver | undefined;
    const resize = new ResizeObserver(() => sync());
    const set = (name: string, value: string) => {
      if (menu && (menu.style.getPropertyValue(name) !== value || menu.style.getPropertyPriority(name) !== 'important'))
        menu.style.setProperty(name, value, 'important');
    };
    const sync = () => {
      const trigger = container.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
      const next = !trigger || trigger.getAttribute('aria-expanded') !== 'true' ? null
        : menuClass ? doc.getElementsByClassName(menuClass)[0] as HTMLElement | undefined
        : doc.getElementById(trigger.getAttribute('aria-controls') ?? '');
      if (menu !== (next ?? null)) {
        styles?.disconnect(); if (menu) resize.unobserve(menu);
        menu = next ?? null;
        if (menu) {
          styles = new MutationObserver(sync);
          styles.observe(menu, { attributes: true, attributeFilter: ['style'], childList: true, subtree: true });
          resize.observe(menu);
        }
      }
      if (!menu || !trigger) return;
      // 0.4.0 官方模型菜单默认用 CSS anchor 向上展开；工作台快捷输入在页面上方，改为固定定位在模型按钮下方。
      if (!menuClass && menu.hasAttribute('data-model-menu')) {
        const area = container.closest<HTMLElement>('.wb')?.getBoundingClientRect();
        const viewport = view.visualViewport;
        const frame = {
          top: Math.max(area?.top ?? 0, viewport?.offsetTop ?? 0),
          bottom: Math.min(area?.bottom ?? view.innerHeight, (viewport?.offsetTop ?? 0) + (viewport?.height ?? view.innerHeight)),
          left: Math.max(area?.left ?? 0, 0),
          right: Math.min(area?.right ?? view.innerWidth, view.innerWidth),
        };
        const bounds = composerModelMenuBounds(trigger.getBoundingClientRect(), frame, menu.getBoundingClientRect().width);
        set('position-anchor', 'auto');
        set('position-area', 'none');
        set('margin', '0');
        set('right', 'auto');
        set('bottom', 'auto');
        set('left', `${bounds.left}px`);
        set('top', `${bounds.top}px`);
        set('max-height', `${bounds.maxHeight}px`);
        return;
      }
      const area = container.closest('.wb')?.getBoundingClientRect();
      const viewport = view.visualViewport;
      const frame = { top: Math.max(area?.top ?? 0, viewport?.offsetTop ?? 0),
        bottom: Math.min(area?.bottom ?? view.innerHeight, (viewport?.offsetTop ?? 0) + (viewport?.height ?? view.innerHeight)) };
      const bounds = composerDropdownBounds(trigger.getBoundingClientRect(), frame);
      set('top', `${bounds.top}px`);
      set('max-height', `${bounds.maxHeight}px`);
      // 项目列表的滚动层由官方 Menu 提供；模型列表保留搜索框与分组内部滚动。
    };
    const changes = new MutationObserver(sync);
    changes.observe(doc.body, { childList: true, subtree: true });
    const anchorChanges = new MutationObserver(sync);
    anchorChanges.observe(container, { attributes: true, attributeFilter: ['aria-expanded', 'aria-controls'], subtree: true });
    resize.observe(container);
    const area = container.closest('.wb'); if (area) resize.observe(area);
    view.addEventListener('resize', sync); doc.addEventListener('scroll', sync, true);
    view.visualViewport?.addEventListener('resize', sync); view.visualViewport?.addEventListener('scroll', sync);
    sync();
    return () => {
      changes.disconnect(); anchorChanges.disconnect(); styles?.disconnect(); resize.disconnect();
      view.removeEventListener('resize', sync); doc.removeEventListener('scroll', sync, true);
      view.visualViewport?.removeEventListener('resize', sync); view.visualViewport?.removeEventListener('scroll', sync);
    };
  }, [menuClass]);
  return root;
}
export function composerModelStatus(state: ModelDirectoryState) {
  return { ready: state.current !== null && state.routable === true, busy: state.pending !== null };
}
export function composerModelOptions(groups: readonly ComposerModelGroup[] | undefined) {
  return groups?.flatMap(group => group.models.map(model => ({
    value: JSON.stringify([group.id, model.id]), label: model.name, description: group.name }))) ?? [];
}
const EMPTY_MODEL_STATE: ModelDirectoryState = { current: null, routable: null, pending: null };
/** 复用官方模型选择器时同步目录状态；目录就绪且无待提交选择后才允许发送。 */
export function ComposerModelState({ directory, onState, children }: {
  directory: { getSnapshot(): ModelDirectoryState; subscribe(listener: () => void): () => void };
  onState(state: { ready: boolean; busy: boolean }): void; children: ReactNode;
}) {
  const subscribe = useCallback((listener: () => void) => directory.subscribe(listener), [directory]);
  const snapshot = useCallback(() => directory.getSnapshot(), [directory]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const { ready, busy } = composerModelStatus(state);
  const root = useComposerDropdown();
  useEffect(() => { onState({ ready, busy }); return () => onState({ ready: false, busy: false }); }, [onState, ready, busy]);
  return <div ref={root} className="wb-model-selector">{children}</div>;
}
const MODEL_CHILD_ALIASES: Record<string, string> = {
  'conversation.input.model.label': 'workbase.model-selector.label',
  'conversation.input.model.options': 'workbase.model-selector.options',
  'conversation.input.model.pane': 'workbase.model-selector.pane',
};
/** 官方模型组件按原插槽名渲染子槽；镜像到工作台自有子槽后原样传递 owner 与 fallback。 */
type OfficialTranslate = (key: string, params?: Record<string, unknown>) => string;
/** 英文模式覆盖官方插槽文案；其余语言继续沿用宿主 locale 注入的翻译。 */
export function localizeOfficialProps<T extends Record<string, unknown>>(props: T): T {
  if (languageTag() !== 'en-US') return props;
  const original = typeof props.t === 'function' ? props.t as OfficialTranslate : undefined;
  const t: OfficialTranslate = (key, params) => {
    const template = officialEnglish[key];
    if (template === undefined) return original ? original(key, params) : key;
    return params
      ? template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
      : template;
  };
  const localized: Record<string, unknown> = { ...props, t };
  const resolveText = props.resolveText;
  if (typeof resolveText === 'function') {
    localized.resolveText = (text: unknown) => {
      if (text && typeof text === 'object' && typeof (text as { en?: unknown }).en === 'string') return (text as { en: string }).en;
      return (resolveText as (value: unknown) => unknown)(text);
    };
  }
  return localized as T;
}
export function ComposerOfficialEntry({ component, ...props }: {
  component: ComponentType<Record<string, unknown>>;
} & Record<string, unknown>) {
  useWorkbaseLocale();
  return createElement(component, localizeOfficialProps(props));
}
export function ComposerModelSlot({ component, directory, onState, ...props }: {
  component: ComponentType<Record<string, unknown>>;
  directory: { getSnapshot(): ModelDirectoryState; subscribe(listener: () => void): () => void };
  onState(state: { ready: boolean; busy: boolean }): void;
} & Record<string, unknown>) {
  useWorkbaseLocale();
  const renderSlot = props.renderSlot as (key: string, owner: object, opts?: unknown) => ReactNode;
  const mapped = useCallback((key: string, owner: object, opts?: unknown) =>
    renderSlot(MODEL_CHILD_ALIASES[key] ?? key, owner, opts), [renderSlot]);
  const { renderSlot: _renderSlot, ...rest } = props;
  return <ComposerModelState directory={directory} onState={onState}>
    {createElement(component, { ...localizeOfficialProps(rest), directory, onState, renderSlot: mapped })}
  </ComposerModelState>;
}
/** 官方模型组件不可用时的本地目录兜底，保持非原生链路也能选择模型。 */
function ComposerModelPicker({ ctx, sessionId, locked, onState }: {
  ctx: Context; sessionId: SessionId; locked: boolean; onState(state: { ready: boolean; busy: boolean }): void;
}) {
  useWorkbaseLocale();
  const directory = useMemo(() => {
    const service = ctx.get('modelDirectories') as { directoryFor(id: SessionId): ModelDirectoryPort } | undefined;
    return service?.directoryFor(sessionId);
  }, [ctx, sessionId]);
  const subscribe = useCallback((listener: () => void) => directory?.store.subscribe(listener) ?? (() => {}), [directory]);
  const snapshot = useCallback(() => directory?.store.getSnapshot() ?? EMPTY_MODEL_STATE, [directory]);
  const state = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => { if (directory) void directory.load().catch(() => {}); }, [directory]);
  const { ready, busy } = composerModelStatus(state);
  useEffect(() => { onState({ ready, busy }); return () => onState({ ready: false, busy: false }); }, [onState, ready, busy]);
  const options = composerModelOptions(state.groups);
  const value = state.current ? JSON.stringify([state.current.provider, state.current.model]) : '';
  return <span className="wb-model-picker" title={state.error ?? undefined}>
    <Picker kind="model" label="会话模型" value={value} disabled={locked || !directory || !options.length}
      onChange={next => {
        const [provider, model] = JSON.parse(next) as [string, string];
        const chosen = state.groups?.flatMap(group => group.models.map(item => ({ group, item })))
          .find(({ group, item }) => group.id === provider && item.id === model);
        if (directory && chosen) void directory.select({
          provider, model,
          ...(chosen.item.reasoning?.defaultEffort === undefined ? {} : { reasoningEffort: chosen.item.reasoning.defaultEffort }),
        }).catch(() => {});
      }}
      options={options.length ? options : [{ value: '', label: state.status === 'error' ? '模型读取失败' : '读取模型…', disabled: true }]}/>
  </span>;
}
/** 项目列表用宿主同一 Menu，保留工作台归档与目录可用性限制。 */
export function ComposerProjectPicker({ projects, value, disabled, onChange }: ComposerProjectProps) {
  useWorkbaseLocale();
  const { Menu: NativeMenu, IconFolderCloseRegular } = require('@deepseek-ai/dsh-client-ui-primitives') as typeof import('@deepseek-ai/dsh-client-ui-primitives');
  const [open, setOpen] = useState(false);
  const menuClass = `wb-composer-project-menu-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const root = useComposerDropdown(menuClass);
  const selected = projects.find(project => project.projectId === value);
  return <div ref={root} className="composer-picker composer-project-picker">
    <NativeMenu open={open && !disabled} portal selectedId={value} side="bottom" listClassName={menuClass}
      anchor={<button type="button" className="composer-trigger" aria-label="会话项目" title={selected?.title}
        aria-haspopup="menu" aria-expanded={open && !disabled} disabled={disabled}
        onClick={() => setOpen(!open)}><IconFolderCloseRegular size={16}/><span className="composer-picked">{selected?.title ?? '暂无可用项目'}</span><Icon name="down"/></button>}
      items={projects.map(project => ({ id: project.projectId, label: project.title, icon: <IconFolderCloseRegular size={16}/>,
        disabled: !project.available || project.archived }))}
      onSelect={id => { if (!disabled && projects.some(project => project.projectId === id && project.available && !project.archived)) onChange(id); setOpen(false); }}
      onClose={() => setOpen(false)}/>
  </div>;
}

/** 保留未编辑区域的引用身份和偏移；编辑穿过引用时才解除该引用。 */
export function editDraft(previous: DraftSnapshot, text: string): DraftSnapshot {
  const before = previous.text;
  let start = 0, oldEnd = before.length, newEnd = text.length;
  while (start < oldEnd && start < newEnd && before[start] === text[start]) start++;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === text[newEnd - 1]) { oldEnd--; newEnd--; }
  const shift = newEnd - oldEnd;
  const move = <T extends { offset: number; length: number }>(items: readonly T[]) => items.flatMap(item =>
    item.offset + item.length <= start ? [item] : item.offset >= oldEnd ? [{ ...item, offset: item.offset + shift }] : []);
  return { text, references: move(previous.references),
    ...(previous.quotes ? { quotes: move(previous.quotes) } : {}),
    ...(previous.command && start >= previous.command.token.trimEnd().length ? { command: previous.command } : {}) };
}

type Shell = SessionInput & {
  setDraft(draft: DraftSnapshot): void;
  readonly draftSnapshot: DraftSnapshot;
  bindFilePicker(picker: { available(): boolean; open(): void }): () => void;
  bindDraftPersistence(write: (draft: DraftSnapshot) => void): () => void;
  notices: { getSnapshot(): { level: string; text: string; seq: number } | null; subscribe(fn: () => void): () => void };
};
interface ComposerImageLimits {
  mediaTypes: readonly string[]; maxImagesPerMessage: number; maxImageBytes: number; maxMessageImageBytes: number;
}
export interface NativeComposerAccess {
  create(workspaceId: string, preset: string, previous: string, signal: AbortSignal, requestId: string): Promise<string>;
  validate(workspaceId: string, sessionId: string, signal: AbortSignal): Promise<string>;
  release(token: string): Promise<void>;
}
const nativeCreations = new WeakMap<UiMemory, Map<string, Promise<string>>>();
/** 使用当前会话的宿主限制；批次校验通过后才交给官方分配附件。 */
export function composerFileRejection(files: readonly File[], attachments: readonly { kind: string; file: File }[], limits?: ComposerImageLimits) {
  if (!limits) return null;
  const images = files.filter(file => limits.mediaTypes.includes(file.type));
  const existing = attachments.filter(attachment => attachment.kind === 'image');
  if (existing.length + images.length > limits.maxImagesPerMessage) return `每条消息最多添加 ${limits.maxImagesPerMessage} 张图片`;
  if (images.some(file => file.size > limits.maxImageBytes)) return `单张图片不能超过 ${limits.maxImageBytes} 字节`;
  if (existing.reduce((sum, a) => sum + a.file.size, 0) + images.reduce((sum, f) => sum + f.size, 0) > limits.maxMessageImageBytes)
    return `图片总大小不能超过 ${limits.maxMessageImageBytes} 字节`;
  return null;
}
/**
 * 命令菜单定位分两步：positionPopup 同一趟里既写 maxHeight 又算上下位置，而菜单要先按可用空间定高、
 * 再把自身高度收进 400px，然后按收窄后的实际高度重新裁定展开方向。两次调用不是冗余——
 * 合成一次会让面板按收窄前的高度选边，出现跳动。
 */
const placeCommandPopup = (panel: HTMLElement, trigger: HTMLElement) => {
  positionPopup(panel, trigger, 'left', 640);
  panel.style.setProperty('--wb-command-max-height', `${Math.min(400, parseFloat(panel.style.maxHeight))}px`);
  // 菜单原先只向上展开；独立浮层的空间由此处重新裁定。
  positionPopup(panel, trigger, 'left', 640);
};
/** 宿主重启、换 profile 或会话被删除后，页面记忆里的身份不再存在；这类失败可以换新会话恢复。 */
export function staleSessionError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error ?? '');
  // 「不属于当前项目」来自工作台自身的绑定检查：记忆里的会话已被清理
  // （如诊断删除空会话）或宿主列表已不含它，复用必然失败，同样换新会话恢复。
  return /unknown session|会话不存在|会话已被删除|no such session|不属于当前项目/i.test(text);
}
export async function prepareNativeComposer(ctx: Context, memory: UiMemory, workspaceId: string, signal: AbortSignal, preset = '',
  from?: SessionReference, commit?: (reference: SessionReference) => void, access?: NativeComposerAccess,
  activationDraft?: string): Promise<SessionReference> {
  signal.throwIfAborted();
  const saved = memory.composer;
  const pending = saved.nativeHandoffs;
  const key = JSON.stringify([workspaceId, preset]);
  const previous = pending[key] ?? (saved.nativeWorkspaceId === workspaceId && saved.nativePreset === preset ? saved.nativeSessionId : '');
  const creations = nativeCreations.get(memory) ?? new Map<string, Promise<string>>();
  nativeCreations.set(memory, creations);
  const creation = creations.get(key) ?? (async () => {
    const requestKey = `native:${key}`;
    // 请求身份先保存；未知网络错误不换身份重建。
    const requestId = access ? saved.creationRequests[requestKey] ??= crypto.randomUUID() : '';
    if (access) memory.save();
    let id: string;
    try {
      id = access ? await access.create(workspaceId, preset, previous, signal, requestId) : await ctx.sessions.create({
        workspaceId: workspaceId as WorkspaceId, ...(preset ? { agentPreset: preset } : {}),
        ...(previous ? { sessionId: previous as SessionId } : {}),
      });
    } catch (error) {
      // 记忆里的上一会话可能已被清理（如诊断删除空会话）；换新会话而不是让重试一直失败。
      if (!previous || !staleSessionError(error)) throw error;
      delete pending[key];
      delete saved.creationRequests[requestKey];
      if (saved.nativeSessionId === previous) { saved.nativeSessionId = ''; saved.nativeWorkspaceId = ''; }
      memory.save();
      id = access ? await access.create(workspaceId, preset, '', signal, crypto.randomUUID())
        : await ctx.sessions.create({ workspaceId: workspaceId as WorkspaceId, ...(preset ? { agentPreset: preset } : {}) });
    }
    // 创建回执立即持久化；加载、交接或取消失败不能丢失已创建的身份。
    pending[key] = id;
    memory.save();
    return id;
  })();
  creations.set(key, creation);
  let sessionId: string;
  try { sessionId = await creation; }
  finally { if (creations.get(key) === creation) creations.delete(key); }
  signal.throwIfAborted();
  // 加载请求可取消；成功后的引用独立持有，不能随旧 effect 的 abort 释放附件。
  let reference: SessionReference;
  try {
    reference = ctx.sessions.retain(sessionId as SessionId, { source: 'workbaseComposer' });
  } catch (error) {
    // 记忆里的会话可能已经不存在（宿主重启、会话被删除或换过 profile）；换一个新会话，
    // 而不是把 unknown session 抛进输入框，让快捷键一直失败。
    if (!staleSessionError(error)) throw error;
    delete pending[key];
    delete saved.creationRequests[`native:${key}`];
    if (saved.nativeSessionId === sessionId) { saved.nativeSessionId = ''; saved.nativeWorkspaceId = ''; }
    memory.save();
    sessionId = access
      ? await access.create(workspaceId, preset, '', signal, crypto.randomUUID())
      : await ctx.sessions.create({ workspaceId: workspaceId as WorkspaceId, ...(preset ? { agentPreset: preset } : {}) });
    pending[key] = sessionId;
    memory.save();
    reference = ctx.sessions.retain(sessionId as SessionId, { source: 'workbaseComposer' });
  }
  let released = false;
  const release = () => { if (!released) { released = true; reference.release(); } };
  signal.addEventListener('abort', release, { once: true });
  try {
    await reference.ready;
    signal.throwIfAborted();
    const shell = ctx.conversation.input.for(reference.binding.ctx) as Shell;
    if (from && from.sessionId !== reference.sessionId) {
      const source = ctx.conversation.input.for(from.binding.ctx) as Shell;
      const state = source.state.getSnapshot();
      if (!['plain', 'claimed'].includes(state.phase)) throw new Error('原会话正在提交，草稿尚未交接，请稍后重试');
      const ids = state.attachmentIds, draft = source.draftSnapshot;
      if (ids.length && !shell.addAttachments(ids)) throw new Error('目标会话未接受附件，原草稿和附件仍保留，请重试');
      try {
        (ctx.conversation as ConversationController).rebindDraftFiles(reference.sessionId, ids,
          reference.binding.session.getSnapshot().subagent === null);
        if (draft.text) { shell.setDraft(draft); source.setDraft({ text: '', references: [] }); }
      } catch (error) {
        // 目标释放时不得连带回收仍归原会话持有的附件。
        for (const id of ids) shell.removeAttachment(id);
        throw error;
      }
      for (const id of ids) source.removeAttachment(id);
    } else if (!from) {
      if (activationDraft !== undefined) {
        // 延迟创建的首次激活：输入框本地文字是权威草稿；替换宿主侧旧稿，附件保留。
        ctx.conversation.input.requestDraftInitialization(reference.binding, {
          prompt: activationDraft, whenDraftExists: 'replace',
        });
      } else {
        const sameDraft = !saved.nativeWorkspaceId || (saved.nativeWorkspaceId === workspaceId && saved.nativePreset === preset);
        if (sameDraft && saved.nativeDraft) shell.setDraft(saved.nativeDraft);
        else ctx.conversation.input.requestDraftInitialization(reference.binding, {
          prompt: sameDraft ? saved.draft : '', whenDraftExists: 'keep',
        });
      }
    }
    Object.assign(saved, { nativeWorkspaceId: workspaceId, nativeSessionId: sessionId, nativePreset: preset });
    delete pending[key];
    delete saved.creationRequests[`native:${key}`];
    memory.save();
    signal.removeEventListener('abort', release);
    // 与交接同步提交所有权，避免 promise 返回至下一微任务前切换造成附件丢失。
    commit?.(reference);
    return reference;
  } catch (error) { release(); throw error; }
  finally { signal.removeEventListener('abort', release); }
}

type MenuRender = PropsRenderSlots<'workbase.command-menu' | 'workbase.model-selector' | 'workbase.input-activity'>;
/** 只挂菜单及输入服务桥接，不渲染官方输入栏或会话布局。 */
export function ComposerMenu({ ctx, memory, workspaceId, preset, disabled, modelTarget, activityTarget, activityLocked, access, activationDraft,
  onActivityChange, onModelState, onReady, onState, SessionProvider, renderSlot }:
  ComposerMenuProps & MenuRender & { ctx: Context; memory: UiMemory; access: NativeComposerAccess }) {
  useWorkbaseLocale();
  const [reference, setReference] = useState<SessionReference | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [attachments, setAttachments] = useState<readonly { id: string; name: string; status?: string; message?: string }[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const dismissMenu = useRef<(() => void) | null>(null);
  const [container, setContainer] = useState<Element | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const callbacks = useRef({ onReady, onState, disabled });
  callbacks.current = { onReady, onState, disabled };
  const bridge = useRef<ComposerBridge | null>(null);
  const active = useRef<SessionReference | undefined>(undefined);
  useEffect(() => () => { active.current?.release(); active.current = undefined; }, []);
  useLayoutEffect(() => { setContainer(button.current?.closest('.composer-body') ?? null); }, []);
  useLayoutEffect(() => {
    const panel = popup.current, trigger = button.current;
    if (!panel || !trigger) return;
    const place = () => placeCommandPopup(panel, trigger);
    const sync = () => {
      const open = !!panel.querySelector('[data-trigger-menu]');
      setMenuOpen(open);
      if (open) {
        if (!panel.matches(':popover-open')) panel.showPopover();
        place();
      } else if (panel.matches(':popover-open')) panel.hidePopover();
    };
    const changes = new MutationObserver(sync);
    changes.observe(panel, { childList: true, subtree: true });
    const resize = new ResizeObserver(() => { if (panel.matches(':popover-open')) place(); });
    resize.observe(trigger); resize.observe(panel);
    const area = trigger.closest('.wb'); if (area) resize.observe(area);
    window.addEventListener('resize', sync);
    document.addEventListener('scroll', sync, true);
    sync();
    return () => {
      changes.disconnect(); resize.disconnect();
      window.removeEventListener('resize', sync); document.removeEventListener('scroll', sync, true);
      if (panel.matches(':popover-open')) panel.hidePopover();
    };
  }, [container]);
  // 官方 MenuView 只在点击 composer card 之外时关闭；工作台快捷输入卡里点击其它位置也应关闭。
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popup.current?.contains(target) || button.current?.contains(target)) return;
      dismissMenu.current?.();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [menuOpen]);
  useEffect(() => {
    const abort = new AbortController();
    const disposers: (() => void)[] = [];
    setReference(null); setError(''); bridge.current = null; callbacks.current.onReady(null);
    void prepareNativeComposer(ctx, memory, workspaceId, abort.signal, preset, active.current, next => {
      const previous = active.current;
      active.current = next;
      previous?.release();
    }, access, activationDraft).then(next => {
      if (abort.signal.aborted) return;
      const shell = ctx.conversation.input.for(next.binding.ctx) as Shell;
      const service = ctx.get('inputTriggers') as { sessionOf(ctx: Context): {
        toggleSource(source: string, hit: { trigger: '/'; query: string; quoted: boolean; position: 'leading' | 'inline'; span: { start: number; end: number; draftRev: number } }): void;
        arbitrate(key: ArbitrateKey, composing: boolean): string;
        dismiss?(): void;
      } } | undefined;
      if (!service) throw new Error('Harness 添加菜单服务不可用');
      const trigger = service.sessionOf(next.binding.ctx);
      dismissMenu.current = () => {
        if (typeof trigger.dismiss === 'function') trigger.dismiss();
        else trigger.arbitrate('escape', false);
      };
      let submitting = false;
      const fileActions = () => {
        const entry = ctx.slots.entriesOfSlot?.('conversation.composer.bar')[0];
        return entry ? (entry.inject as unknown as (id: SessionId) => ComposerBarInjected)(next.sessionId) : undefined;
      };
      const sync = () => {
        const state = shell.state.getSnapshot();
        memory.composer.nativeDraft = shell.draftSnapshot;
        memory.composer.draft = state.draft; memory.save();
        callbacks.current.onState(state.draft, state.attachmentIds.length > 0, !['plain', 'claimed'].includes(state.phase));
        const conversation = ctx.conversation as ConversationController;
        const uploads = conversation.fileUploads.getSnapshot();
        setAttachments(conversation.resolveDraftAttachments(state.attachmentIds).map(a => {
          const upload = uploads[a.id];
          return { id: a.id, name: a.file.name, status: upload?.status,
            message: upload?.status === 'error' ? upload.message : undefined };
        }));
      };
      disposers.push(shell.state.subscribe(sync));
      disposers.push((ctx.conversation as ConversationController).fileUploads.subscribe(sync));
      disposers.push(shell.notices.subscribe(() => {
        const notice = shell.notices.getSnapshot();
        if (notice?.level === 'error') setError(notice.text);
      }));
      disposers.push(shell.bindDraftPersistence(draft => { memory.composer.nativeDraft = draft; memory.save(); }));
      disposers.push(shell.bindFilePicker({ available: () => !callbacks.current.disabled, open: () => file.current?.click() }));
      bridge.current = {
        sessionId: next.sessionId,
        change(text) { shell.setDraft(editDraft(shell.draftSnapshot, text)); },
        addFiles(files, directories) {
          if (abort.signal.aborted) return '输入会话已切换，请重新添加文件';
          if (callbacks.current.disabled || !['plain', 'claimed'].includes(shell.state.getSnapshot().phase)) return '正在提交，请稍后添加文件';
          if (!files.length) return null;
          const access = ctx.get('remoteAccess') as { source(resource: string, id: string, action: string): { getSnapshot(): boolean | undefined } } | undefined;
          if (access?.source('session', next.sessionId, 'fileUploads/upload').getSnapshot() === false) return '当前会话没有上传文件的权限';
          const actions = fileActions();
          if (!actions?.addFiles) return 'Harness 文件导入服务暂不可用';
          const limits = next.binding.session.projections.faceOf('imageLimits').getSnapshot() as ComposerImageLimits | undefined;
          const existing = (ctx.conversation as ConversationController).resolveDraftAttachments(shell.state.getSnapshot().attachmentIds);
          return composerFileRejection(files, existing, limits) ?? actions.addFiles(files, directories);
        },
        toggle(start, end) {
          const state = shell.state.getSnapshot();
          trigger.toggleSource('command', { trigger: '/', query: '', quoted: false, position: start === 0 ? 'leading' : 'inline',
            span: { start, end, draftRev: state.draftRev } });
        },
        key(key, composing) {
          const mapped = ({ ArrowUp: 'up', ArrowDown: 'down', Enter: 'enter', Escape: 'escape', Tab: 'tab', ShiftTab: 'tabBack' } as Record<string, ArbitrateKey>)[key];
          return !!mapped && trigger.arbitrate(mapped, composing) !== 'pass';
        },
        async submit() {
          abort.signal.throwIfAborted();
          if (submitting) throw new Error('正在提交，请稍后添加文件');
          let token: string | undefined;
          // 终态监听独立于组件生命周期，导航取消后也需要保持宿主会话服务存活。
          let submissionReference: SessionReference;
          try { submissionReference = ctx.sessions.retain(next.sessionId, { source: 'workbaseComposer' }); }
          catch (error) {
            throw staleSessionError(error) ? new Error('当前会话已失效，请刷新页面后重试') : error;
          }
          submitting = true;
          const release = async () => {
            try { if (token) await access.release(token); }
            finally { submissionReference.release(); submitting = false; }
          };
          try {
            token = await access.validate(workspaceId, next.sessionId, abort.signal);
            abort.signal.throwIfAborted();
            const conversation = ctx.conversation as ConversationController;
            const uploads = conversation.fileUploads.getSnapshot();
            for (const id of shell.state.getSnapshot().attachmentIds) {
              const upload = uploads[id];
              if (upload?.status === 'error') throw new Error(upload.message);
              if (upload?.status === 'uploading') throw new Error('附件仍在上传，请稍后发送');
            }
          } catch (error) {
            await release();
            throw error;
          }
          return new Promise<boolean>((resolve, reject) => {
            let started = false, settled = false, finished = false;
            let stop = () => {};
            const settle = (error?: Error, accepted = false) => {
              if (settled) return; settled = true;
              if (error) reject(error); else resolve(accepted);
            };
            const finish = (error?: Error) => {
              if (finished) return; finished = true;
              let accepted = false;
              if (!error && !settled) {
                try { accepted = !submissionReference.binding.session.getSnapshot().blank; }
                catch (e) { error = e instanceof Error ? e : new Error('提交失败'); }
              }
              stop(); abort.signal.removeEventListener('abort', cancelled);
              void release().then(() => settle(error, accepted), e => settle(e instanceof Error ? e : new Error('提交失败')));
            };
            const check = () => {
              try {
                const state = shell.state.getSnapshot();
                if (!['plain', 'claimed'].includes(state.phase)) started = true;
                else if (started) finish(state.draft.trim() || state.attachmentIds.length
                  ? new Error(shell.notices.getSnapshot()?.text ?? '提交未完成，请检查附件或重试') : undefined);
              } catch (e) {
                // 状态读取失败也属于未知结果，保留保护和终态监听。
                started = true;
                settle(e instanceof Error ? e : new Error('提交失败'));
              }
            };
            const cancelled = () => {
              check();
              const error = new Error('输入会话已切换，草稿仍保留');
              if (!started) finish(error); else settle(error);
            };
            try {
              stop = shell.state.subscribe(check);
              abort.signal.addEventListener('abort', cancelled, { once: true });
              abort.signal.throwIfAborted();
              shell.submit('queue', 'click'); check();
              if (!started && !finished) finish(new Error('宿主未接受提交'));
            } catch (e) {
              check();
              const error = e instanceof Error ? e : new Error('提交失败');
              if (!started) finish(error); else settle(error);
            }
          });
        },
      };
      callbacks.current.onReady(bridge.current); sync(); setReference(next);
    }).catch(e => {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '添加菜单加载失败');
    });
    return () => { abort.abort(); disposers.forEach(dispose => dispose()); bridge.current = null; dismissMenu.current = null; callbacks.current.onReady(null); };
  }, [ctx, memory, workspaceId, preset, retry, access]);
  return <>
      <button ref={button} className="wb-icon field-settings" type="button" aria-label="添加上下文" aria-haspopup="menu" aria-expanded={menuOpen} title="添加上下文" disabled={disabled || !bridge.current} onClick={e => {
        const textarea = e.currentTarget.closest('.composer-shell')?.querySelector('textarea');
        textarea?.focus();
        bridge.current?.toggle(textarea?.selectionStart ?? 0, textarea?.selectionEnd ?? 0);
      }}><Icon name="plus"/></button>
      {container && createPortal(<div ref={popup} className="wb-command-popup" {...{ popover: 'manual' }} onKeyDown={e => {
        if (e.key === 'Escape') { bridge.current?.key('Escape', false); button.current?.focus(); }
      }}>{reference && <SessionProvider session={reference}>{renderSlot('workbase.command-menu', {})}</SessionProvider>}</div>, container)}
      {modelTarget && reference && onModelState && createPortal(
        <SessionProvider session={reference}>{renderSlot('workbase.model-selector', { locked: disabled, onState: onModelState }, {
          fallback: <ComposerModelPicker ctx={ctx} sessionId={reference.sessionId} locked={disabled} onState={onModelState}/>,
        })}</SessionProvider>, modelTarget)}
      {activityTarget && reference && onActivityChange && memory.composer.nativeWorkspaceId === workspaceId
        && memory.composer.nativePreset === preset && createPortal(
        <SessionProvider key={reference.sessionId} session={reference}>{renderSlot('workbase.input-activity', {
          locked: activityLocked ?? disabled, onActiveChange: onActivityChange,
          editor: container?.querySelector<HTMLTextAreaElement>('textarea') ?? null,
          readDraft: () => (ctx.conversation.input.for(reference.binding.ctx) as Shell).draftSnapshot,
        })}</SessionProvider>, activityTarget)}
      <input ref={file} type="file" multiple hidden onChange={e => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length) setError(bridge.current?.addFiles(files) ?? '');
      }}/>
    {attachments.length > 0 && <span className="wb-composer-attachments">{attachments.map(a =>
      <span key={a.id}>
      <button key={a.id} type="button" disabled={disabled} title={`移除附件 ${a.name}`} onClick={() => {
        if (!reference) return;
        const shell = ctx.conversation.input.for(reference.binding.ctx);
        const ids = shell.state.getSnapshot().attachmentIds.filter((id: DraftAttachmentId) => id === a.id);
        const conversation = ctx.conversation as ConversationController;
        const drafts = conversation.resolveDraftAttachments(ids);
        if (ids[0] && shell.removeAttachment(ids[0])) conversation.releaseDraftAttachments(drafts);
      }}>{a.name}{a.status === 'uploading' ? ' · 上传中' : a.status === 'error' ? ' · 上传失败' : ''} ×</button>
      {a.status === 'error' && <button type="button" disabled={disabled} title={a.message ? errorText(a.message) : undefined} onClick={() => {
        if (reference) (ctx.conversation as ConversationController).retryFileUpload(reference.sessionId, a.id as DraftAttachmentId);
      }}>重试上传</button>}
      </span>)}</span>}
    {error && <span role="alert" className="wb-warning">{errorText(error)}<button type="button" onClick={() => setRetry(n => n + 1)}>重试</button></span>}
  </>;
}
