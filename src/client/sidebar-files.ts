/** 官方侧栏文件树的增强接线：默认显示隐藏项，并支持把文件／文件夹拖到会话输入框。
 * 官方没有公开偏好写入口，隐藏项通过点击官方眼睛按钮经其自己的 store 持久化；
 * 拖拽只写官方公开的 @file 提及格式和官方 SessionInput.addReferences。 */
import type { ReferenceInsert } from '@deepseek-ai/dsh-client-ui-conversation/client';

/** 拖拽传输的自定义类型，避免触发官方文件投放遮罩。 */
export const WORKSPACE_FILE_MIME = 'application/x-dsh-workbase-workspace-file';
/** 官方侧栏文件树按工作区根保存搜索偏好的浏览器存储键（见 sidebar-files README）。 */
export const SIDEBAR_FILES_PREFERENCES_KEY = 'dsh.sidebar-files.workspace-search.v1';
/** 工作台自动开启过 showHidden 的工作区根，关闭组件时只回退这些根。 */
export const WORKBASE_FILES_OWNED_KEY = 'dsh.workbase.sidebar-files.owned.v1';

export interface WorkspaceFileDragItem {
  readonly path: string;
  readonly name: string;
  readonly kind: 'file' | 'directory';
  readonly sessionId?: string;
}

export interface SidebarFilesHost {
  /** 把选中的工作区条目插入指定会话的输入框。 */
  readonly insert: (sessionId: string, items: readonly WorkspaceFileDragItem[]) => void | Promise<void>;
}

function nameOfPath(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const at = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return at >= 0 ? trimmed.slice(at + 1) : trimmed;
}

function closestElement(target: EventTarget | null, selector: string): Element | null {
  const candidate = target as (EventTarget & { closest?: (selector: string) => Element | null }) | null;
  return typeof candidate?.closest === 'function' ? candidate.closest(selector) : null;
}

/** 与官方 sidebar-files 相同的根键规则：去掉尾随分隔符，文件系统根保留一个。 */
export function workspacePreferenceKey(cwd: string): string {
  const trimmed = cwd.replace(/[/\\]+$/, '');
  if (trimmed === '') return cwd.slice(0, 1);
  if (/^[A-Za-z]:$/.test(trimmed) && cwd.length > trimmed.length) return cwd.slice(0, 3);
  return trimmed;
}

/** 读取官方存储里某工作区根是否已经显示隐藏项；缺失或格式异常按未开启处理。 */
export function storedShowHidden(storage: Pick<Storage, 'getItem'> | undefined, root: string): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(SIDEBAR_FILES_PREFERENCES_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
    const key = workspacePreferenceKey(root);
    if (!Object.hasOwn(parsed, key)) return false;
    const entry = Object.getOwnPropertyDescriptor(parsed, key)?.value;
    return typeof entry === 'object' && entry !== null && (entry as { showHidden?: unknown }).showHidden === true;
  } catch { return false; }
}

function storedOwnedRoots(storage: Pick<Storage, 'getItem'> | undefined): { roots: string[]; exists: boolean } {
  if (!storage) return { roots: [], exists: true };
  try {
    const raw = storage.getItem(WORKBASE_FILES_OWNED_KEY);
    if (raw === null) return { roots: [], exists: false };
    const parsed: unknown = JSON.parse(raw);
    return {
      roots: Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && item !== '') : [],
      exists: true,
    };
  } catch { return { roots: [], exists: false }; }
}

function saveOwnedRoots(storage: Pick<Storage, 'setItem'> | undefined, roots: ReadonlySet<string>): void {
  if (!storage) return;
  try { storage.setItem(WORKBASE_FILES_OWNED_KEY, JSON.stringify([...roots])); } catch { /* 存储不可用时仅在当前会话内追踪。 */ }
}

/** 首次缺少所有权标记时只建立空标记，不接管用户手动开启的 showHidden 偏好。 */
function loadOwnedRoots(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined): Set<string> {
  const stored = storedOwnedRoots(storage);
  const owned = new Set(stored.roots);
  if (!stored.exists) saveOwnedRoots(storage, owned);
  return owned;
}

/** 官方 @file 语法（`dsh-file-reference/grammar` 的 formatFileMention，kind 固定 file）。 */
export function formatWorkspaceFileMention(path: string, directory: boolean): string | undefined {
  const value = directory ? `${path.replace(/[\\/]+$/, '')}/` : path;
  if (/[\u0000-\u001f\u007f-\u009f"]/u.test(value)) return undefined;
  return /\s/u.test(value) ? `@"${value}"` : `@${value}`;
}

/** 与官方拖入普通非图片文件／目录一致：插入文件或文件夹引用芯片，不上传。 */
export function workspaceFileReference(item: Pick<WorkspaceFileDragItem, 'path' | 'name' | 'kind'>): ReferenceInsert | undefined {
  const directory = item.kind === 'directory';
  const mention = formatWorkspaceFileMention(item.path, directory);
  if (mention === undefined) return undefined;
  return {
    source: 'reference',
    ref: mention,
    label: directory ? `${item.name}/` : item.name,
    appearance: directory ? 'folder' : 'file',
    clipboardText: mention,
  };
}

/** 从官方文件树行读取拖拽条目；只有 file／directory 行可拖。 */
export function readWorkspaceFileDragItem(target: EventTarget | Element | null): WorkspaceFileDragItem | undefined {
  const row = closestElement(target as EventTarget | null, '[data-files-navigator] [data-files-entry]');
  if (!row) return undefined;
  const kind = row.getAttribute('data-files-entry');
  const path = row.getAttribute('data-files-path');
  if ((kind !== 'file' && kind !== 'directory') || !path) return undefined;
  const sessionId = row.closest('[data-sidebar-right-session]')?.getAttribute('data-sidebar-right-session') ?? undefined;
  return {
    path,
    name: nameOfPath(path),
    kind,
    ...(sessionId ? { sessionId } : {}),
  };
}

/** 解析本插件写入的拖拽负载；格式不合法时丢弃。 */
export function parseWorkspaceFileDragTransfer(transfer: Pick<DataTransfer, 'getData'> | null | undefined): WorkspaceFileDragItem | undefined {
  if (!transfer) return undefined;
  let raw: string;
  try { raw = transfer.getData(WORKSPACE_FILE_MIME); } catch { return undefined; }
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<WorkspaceFileDragItem>;
    if (typeof value.path !== 'string' || value.path === '' || (value.kind !== 'file' && value.kind !== 'directory')) return undefined;
    const name = typeof value.name === 'string' && value.name !== '' ? value.name : nameOfPath(value.path);
    return {
      path: value.path,
      name,
      kind: value.kind,
      ...(typeof value.sessionId === 'string' && value.sessionId ? { sessionId: value.sessionId } : {}),
    };
  } catch { return undefined; }
}

/** 输入框投放目标只认官方会话输入卡；工作台快捷输入卡保持原生文本投放。 */
export function composerTargetAt(target: EventTarget | null): Element | undefined {
  const card = closestElement(target, '[data-composer-card]');
  if (!card || card.closest('.wb') !== null) return undefined;
  return card;
}

/** 官方会话输入卡所属会话；用于把引用写入实际投放的会话而不是侧栏所属会话。 */
export function composerSessionOf(card: Element): string | undefined {
  return card.closest('[data-conversation-session]')?.getAttribute('data-conversation-session') ?? undefined;
}

function hasWorkspaceTransfer(transfer: DataTransfer | null | undefined): boolean {
  if (!transfer) return false;
  const types = transfer.types as ArrayLike<string> | undefined;
  return types !== undefined && Array.from(types).includes(WORKSPACE_FILE_MIME);
}

function clickControl(element: Element): void {
  (element as HTMLElement).click();
}

function elementOfNode(node: unknown): Element | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const element = node as Partial<Element>;
  return typeof element.closest === 'function' && typeof element.getAttribute === 'function'
    ? element as Element : undefined;
}

function restoreFocus(doc: Document, navigator: Element, previous: Element | null): void {
  const active = doc.activeElement as Element | null | undefined;
  const ours = active == null || active === doc.body || navigator.contains(active) || active === previous;
  if (!ours) return;
  try {
    if (previous && previous.isConnected && previous !== doc.body && previous !== navigator
      && typeof (previous as HTMLElement).focus === 'function') {
      (previous as HTMLElement).focus({ preventScroll: true });
      return;
    }
    navigator.querySelector<HTMLElement>('[data-files-body]')?.focus({ preventScroll: true });
  } catch { /* 焦点恢复失败不影响文件树展示。 */ }
}

/**
 * 安装官方侧栏文件树增强。卸载时移除监听、观察器、拖拽标记与投放高亮。
 * @param doc - 官方页面文档。
 * @param host - 投放时把条目插入会话输入框的宿主回调。
 * @returns 卸载函数。
 */
export function installSidebarFilesTools(doc: Document, host: SidebarFilesHost): () => void {
  const win = doc.defaultView as (Window & { localStorage?: Storage; MutationObserver?: typeof MutationObserver }) | null;
  let storage: Storage | undefined;
  try { storage = win?.localStorage; } catch { storage = undefined; }
  const Observer = win?.MutationObserver ?? (typeof MutationObserver === 'undefined' ? undefined : MutationObserver);
  let disposed = false;
  let scheduled = false;
  let highlighted: Element | undefined;
  const handled = new WeakSet<Element>();
  const knownRoots = new WeakMap<Element, string | null>();
  const pendingOpen = new Map<Element, { readonly toggle: Element; readonly previous: Element | null }>();
  const owned = loadOwnedRoots(storage);
  const rememberOwned = (root: string | null): void => {
    if (root === null) return;
    const key = workspacePreferenceKey(root);
    if (owned.has(key)) return;
    owned.add(key);
    saveOwnedRoots(storage, owned);
  };

  const clearHighlight = (): void => {
    if (highlighted === undefined) return;
    highlighted.removeAttribute('data-workbase-file-drop');
    highlighted = undefined;
  };
  const highlight = (card: Element): void => {
    if (highlighted === card) return;
    clearHighlight();
    highlighted = card;
    card.setAttribute('data-workbase-file-drop', 'active');
  };

  const markDraggable = (): void => {
    const mark = (element: Element | null): void => {
      if (element === null || element.getAttribute('data-workbase-draggable') === 'true') return;
      element.setAttribute('data-workbase-draggable', 'true');
      element.setAttribute('draggable', 'true');
    };
    for (const entry of Array.from(doc.querySelectorAll<Element>('[data-files-navigator] [data-files-entry]'))) {
      const kind = entry.getAttribute('data-files-entry');
      const row = entry.firstElementChild;
      if (row === null || (kind !== 'file' && kind !== 'directory')) {
        for (const element of row ? [row, ...Array.from(row.querySelectorAll<Element>('[data-workbase-draggable="true"]'))] : []) {
          element.removeAttribute('data-workbase-draggable');
          element.removeAttribute('draggable');
        }
        continue;
      }
      mark(row);
      mark(row.querySelector('button'));
    }
  };

  const sync = (): void => {
    if (disposed) return;
    markDraggable();
    for (const navigator of Array.from(doc.querySelectorAll<Element>('[data-files-navigator]'))) {
      const root = navigator.getAttribute('data-files-root');
      if (knownRoots.has(navigator) && knownRoots.get(navigator) !== root) {
        handled.delete(navigator);
        pendingOpen.delete(navigator);
      }
      const pending = pendingOpen.get(navigator);
      if (pending) {
        if (!navigator.isConnected || !pending.toggle.isConnected) { pendingOpen.delete(navigator); continue; }
        const eye = navigator.querySelector<Element>('[data-files-show-hidden]');
        if (!eye) continue;
        if (eye.getAttribute('aria-pressed') !== 'true') {
          clickControl(eye);
          rememberOwned(root);
        }
        if (pending.toggle.getAttribute('aria-expanded') === 'true') clickControl(pending.toggle);
        restoreFocus(doc, navigator, pending.previous);
        handled.add(navigator);
        knownRoots.set(navigator, root);
        pendingOpen.delete(navigator);
        continue;
      }
      if (handled.has(navigator)) continue;
      const eye = navigator.querySelector<Element>('[data-files-show-hidden]');
      if (eye) {
        handled.add(navigator);
        knownRoots.set(navigator, root);
        if (eye.getAttribute('aria-pressed') !== 'true') {
          clickControl(eye);
          rememberOwned(root);
        }
        continue;
      }
      if (root !== null && storedShowHidden(storage, root)) {
        handled.add(navigator);
        knownRoots.set(navigator, root);
        continue;
      }
      const page = navigator.closest('[data-files-page]');
      if (!page) continue;
      const toggle = page.querySelector<Element>('[data-files-search-toggle]');
      if (!toggle || toggle.getAttribute('aria-expanded') === 'true') continue;
      // 文件页默认收起搜索栏，眼睛按钮只在搜索栏内；打开—点眼睛—收起，不改变页面最终状态。
      pendingOpen.set(navigator, { toggle, previous: doc.activeElement ?? null });
      clickControl(toggle);
    }
  };

  const schedule = (): void => {
    if (scheduled || disposed) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; sync(); });
  };

  const relevantMutation = (record: MutationRecord): boolean => {
    if (record.type === 'attributes') return true;
    const target = elementOfNode(record.target);
    if (target?.closest('[data-files-navigator]') != null) return true;
    const nodes = [
      ...Array.from(record.addedNodes ?? []),
      ...Array.from(record.removedNodes ?? []),
    ];
    return nodes.some((node) => {
      const element = elementOfNode(node);
      if (!element) return false;
      if (element.closest('[data-files-navigator]') !== null) return true;
      if (element.matches('[data-files-navigator], [data-files-page]')) return true;
      return element.querySelector('[data-files-navigator], [data-files-page]') !== null;
    });
  };

  const onDragStart = (event: DragEvent): void => {
    if (disposed) return;
    const item = readWorkspaceFileDragItem(event.target);
    const transfer = event.dataTransfer;
    if (!item || !transfer) return;
    const mention = formatWorkspaceFileMention(item.path, item.kind === 'directory') ?? item.path;
    transfer.effectAllowed = 'copy';
    transfer.setData(WORKSPACE_FILE_MIME, JSON.stringify(item));
    transfer.setData('text/plain', mention);
  };

  const onDragOver = (event: DragEvent): void => {
    if (disposed || !hasWorkspaceTransfer(event.dataTransfer)) return;
    const card = composerTargetAt(event.target);
    if (!card || composerSessionOf(card) === undefined) { clearHighlight(); return; }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    highlight(card);
  };

  const onDragLeave = (event: DragEvent): void => {
    if (highlighted === undefined) return;
    const related = event.relatedTarget as Node | null;
    if (related && typeof highlighted.contains === 'function' && highlighted.contains(related)) return;
    clearHighlight();
  };

  const onDrop = (event: DragEvent): void => {
    if (disposed || !hasWorkspaceTransfer(event.dataTransfer)) return;
    const card = composerTargetAt(event.target);
    clearHighlight();
    if (!card) return;
    event.preventDefault();
    event.stopPropagation();
    const item = parseWorkspaceFileDragTransfer(event.dataTransfer);
    const sessionId = composerSessionOf(card) ?? item?.sessionId;
    if (!item || !sessionId) return;
    void Promise.resolve(host.insert(sessionId, [item])).catch(() => {});
  };

  const onDragEnd = (): void => { clearHighlight(); };

  const observer = Observer === undefined ? undefined : new Observer(records => {
    if (disposed || !records.some(relevantMutation)) return;
    schedule();
  });
  const root = doc.body ?? doc.documentElement;
  if (observer && root) {
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-files-root'] });
  }
  doc.addEventListener('dragstart', onDragStart as EventListener, true);
  doc.addEventListener('dragover', onDragOver as EventListener, true);
  doc.addEventListener('dragleave', onDragLeave as EventListener, true);
  doc.addEventListener('drop', onDrop as EventListener, true);
  doc.addEventListener('dragend', onDragEnd, true);
  sync();

  return () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    doc.removeEventListener('dragstart', onDragStart as EventListener, true);
    doc.removeEventListener('dragover', onDragOver as EventListener, true);
    doc.removeEventListener('dragleave', onDragLeave as EventListener, true);
    doc.removeEventListener('drop', onDrop as EventListener, true);
    doc.removeEventListener('dragend', onDragEnd, true);
    clearHighlight();
    pendingOpen.clear();
    for (const element of Array.from(doc.querySelectorAll<Element>('[data-workbase-draggable="true"]'))) {
      element.removeAttribute('data-workbase-draggable');
      element.removeAttribute('draggable');
    }
  };
}

/**
 * 关闭文件树增强时回退工作台自动开启的 showHidden：当前可见的导航直接通过官方眼睛按钮关闭，
 * 搜索栏收起时短暂展开后再恢复；未挂载的工作区根由观察器在其出现时处理。
 */
export function installSidebarFilesCleanup(doc: Document): () => void {
  const win = doc.defaultView as (Window & { localStorage?: Storage; MutationObserver?: typeof MutationObserver }) | null;
  let storage: Storage | undefined;
  try { storage = win?.localStorage; } catch { storage = undefined; }
  const Observer = win?.MutationObserver ?? (typeof MutationObserver === 'undefined' ? undefined : MutationObserver);
  const owned = loadOwnedRoots(storage);
  if (owned.size === 0) return () => {};
  let disposed = false;
  let scheduled = false;
  let observer: MutationObserver | undefined;
  const pendingOpen = new Map<Element, { readonly toggle: Element; readonly previous: Element | null; readonly root: string }>();

  const sync = (): void => {
    if (disposed) return;
    for (const navigator of Array.from(doc.querySelectorAll<Element>('[data-files-navigator]'))) {
      const rawRoot = navigator.getAttribute('data-files-root');
      const root = rawRoot === null ? null : workspacePreferenceKey(rawRoot);
      if (root === null || !owned.has(root)) {
        pendingOpen.delete(navigator);
        continue;
      }
      const pending = pendingOpen.get(navigator);
      if (pending) {
        if (!navigator.isConnected || !pending.toggle.isConnected) { pendingOpen.delete(navigator); continue; }
        const eye = navigator.querySelector<Element>('[data-files-show-hidden]');
        if (!eye) continue;
        if (eye.getAttribute('aria-pressed') === 'true') clickControl(eye);
        if (pending.toggle.getAttribute('aria-expanded') === 'true') clickControl(pending.toggle);
        restoreFocus(doc, navigator, pending.previous);
        pendingOpen.delete(navigator);
        owned.delete(root);
        saveOwnedRoots(storage, owned);
        continue;
      }
      const eye = navigator.querySelector<Element>('[data-files-show-hidden]');
      if (eye) {
        if (eye.getAttribute('aria-pressed') === 'true') clickControl(eye);
        owned.delete(root);
        saveOwnedRoots(storage, owned);
        continue;
      }
      if (!storedShowHidden(storage, rawRoot ?? root)) {
        owned.delete(root);
        saveOwnedRoots(storage, owned);
        continue;
      }
      const page = navigator.closest('[data-files-page]');
      if (!page) continue;
      const toggle = page.querySelector<Element>('[data-files-search-toggle]');
      if (!toggle || toggle.getAttribute('aria-expanded') === 'true') continue;
      pendingOpen.set(navigator, { toggle, previous: doc.activeElement ?? null, root });
      clickControl(toggle);
    }
    if (owned.size === 0) {
      pendingOpen.clear();
      observer?.disconnect();
    }
  };

  const schedule = (): void => {
    if (scheduled || disposed) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; sync(); });
  };

  const relevantMutation = (record: MutationRecord): boolean => {
    if (record.type === 'attributes') return true;
    const target = elementOfNode(record.target);
    if (target?.closest('[data-files-navigator]') != null) return true;
    const nodes = [
      ...Array.from(record.addedNodes ?? []),
      ...Array.from(record.removedNodes ?? []),
    ];
    return nodes.some((node) => {
      const element = elementOfNode(node);
      if (!element) return false;
      if (element.closest('[data-files-navigator]') !== null) return true;
      if (element.matches('[data-files-navigator], [data-files-page]')) return true;
      return element.querySelector('[data-files-navigator], [data-files-page]') !== null;
    });
  };

  observer = Observer === undefined ? undefined : new Observer(records => {
    if (disposed || !records.some(relevantMutation)) return;
    schedule();
  });
  const root = doc.body ?? doc.documentElement;
  if (observer && root) {
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-files-root'] });
  }
  sync();

  return () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    pendingOpen.clear();
  };
}
