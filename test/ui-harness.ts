import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { initialState, emptyMark, type Snapshot, type Project } from '../src/shared/model.js';
import { createElement } from 'react';

export const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
  : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children), ...nodes(node.props?.main), ...nodes(node.props?.detail)];
export const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

// 直接执行真实组件的事件处理；不把回调断言当作浏览器视觉或焦点验收。
export async function harness(entry: string, component: string, props: any, runtime: { setTimeout?: any; clearTimeout?: any; setInterval?: any; clearInterval?: any; effects?: boolean; portal?: boolean; modules?: Record<string, any>; footer?: string; sessionStorage?: unknown; open?: (url: string, target?: string, features?: string) => unknown } = {}) {
  const output = await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*', '@xterm/xterm', '@xterm/addon-fit', '@xterm/xterm/css/xterm.css'],
    loader: { '.css': 'text' },
    ...(component === 'RssEditor' ? { footer: { js: 'module.exports.RssEditor = RssEditor;' } }
      : runtime.footer ? { footer: { js: runtime.footer } } : {}) });
  const require = createRequire(import.meta.url), react = require('react'), hooks: any[] = [];
  const layoutEffects: { effect: () => any; deps?: unknown[]; cleanup?: () => void; pending: boolean }[] = [];
  let cursor = 0;
  const module = { exports: {} as Record<string, (props: any) => any> };
  const effectHook = (effect: () => any, deps?: unknown[]) => {
    const i = cursor++, previous = layoutEffects[i];
    if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps?.[index])))
      layoutEffects[i] = { effect, deps, cleanup: previous?.cleanup, pending: true };
  };
  runInNewContext(output.outputFiles[0]!.text, { module, exports: module.exports, Error, TextEncoder, structuredClone, AbortController, AbortSignal, URL,
    sessionStorage: runtime.sessionStorage,
    setTimeout: runtime.setTimeout ?? setTimeout, clearTimeout: runtime.clearTimeout ?? clearTimeout,
    setInterval: runtime.setInterval ?? setInterval, clearInterval: runtime.clearInterval ?? clearInterval, crypto: { randomUUID: () => 'new-rule' },
    document: { activeElement: null, getElementById: () => null },
    window: { setInterval: runtime.setInterval ?? setInterval, clearInterval: runtime.clearInterval ?? clearInterval,
      open: runtime.open ?? (() => null), addEventListener() {}, removeEventListener() {} }, HTMLElement: class {}, MutationObserver: class { observe() {} disconnect() {} },
    queueMicrotask: (callback: () => void) => queueMicrotask(callback),
    requestAnimationFrame: (callback: () => void) => callback(),
    cancelAnimationFrame() {},
    require: (id: string) => runtime.modules?.[id] ?? (id === 'react-dom' && runtime.portal ? { createPortal: (node: any) => node } : id !== 'react' ? require(id) : { ...react,
      useId: () => 'field-error',
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
      useEffect(effect: () => any, deps?: unknown[]) { if (runtime.effects) effectHook(effect, deps); },
      useLayoutEffect(effect: () => any, deps?: unknown[]) {
        const i = cursor++, previous = layoutEffects[i];
        if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps?.[index])))
          layoutEffects[i] = { effect, deps, cleanup: previous?.cleanup, pending: true };
      },
      useCallback(callback: any, deps: unknown[]) {
        const i = cursor++, previous = hooks[i];
        if (!previous || deps.some((value, index) => !Object.is(value, previous.deps[index]))) hooks[i] = { callback, deps };
        return hooks[i].callback;
      },
      useState(initial: unknown) {
        const i = cursor++;
        if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial;
        return [hooks[i], (next: any) => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next; }];
      },
      useMemo(factory: () => any, deps?: unknown[]) {
        const i = cursor++, previous = hooks[i];
        if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps[index]))) hooks[i] = { value: factory(), deps };
        return hooks[i].value;
      },
      useRef(current: unknown) { const i = cursor++; return hooks[i] ??= { current }; },
    }),
  });
  return { props, render() { cursor = 0; return nodes(module.exports[component]!(props)); },
    invoke(...args: any[]) { cursor = 0; return (module.exports[component] as any)(...args); },
    remount() { hooks.length = 0; },
    unmount() { for (const item of layoutEffects) item?.cleanup?.(); },
    seedSnapshot(snapshot: Snapshot) { hooks[0] = snapshot; },
    seedPanelSnapshot(index: number, api: unknown, key: string, value: unknown) { hooks[index] = { api, key, value }; },
    seedState(index: number, value: unknown) { hooks[index] = value; },
    commitLayout() {
      for (const item of layoutEffects) if (item?.pending) { item.pending = false; item.cleanup?.(); item.cleanup = item.effect(); }
    },
  };
}

export function fixture() {
  const project: Project = { projectId: 'p', workspaceId: 'w', title: '项目', path: '/project', available: true,
    archived: false, todos: [], sessions: [], sessionIds: [], agentCanChangeStatus: true, mark: emptyMark(), updatedAt: 1 };
  const snapshot: Snapshot = { preferences: initialState().preferences, projects: [project], conflicts: [],
    revision: 1, syncedAt: 1, sessionMarks: {} };
  return { project, snapshot };
}

/** 终端设置只用到少数宿主原子，测试用最小替身把焦点留在组件自身的编排上。 */
export function terminalPrimitives() {
  const atoms = {
    Button: (props: any) => createElement('button', props, props.children),
    Input: (props: any) => createElement('input', props),
    Menu: (props: any) => createElement('div', { 'data-menu': '' }, props.anchor, props.children),
    IconChevronDownOutlineRegular: () => null,
    SettingsValueField: (props: any) => createElement('input', props),
    settingsTextField: (field: string) => ({ field, format: (value: unknown) => String(value ?? ''), parse: () => undefined }),
  };
  class SettingsFormModel {
    readonly shell: () => any;
    constructor() {
      this.shell = () => ({ available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false });
    }
    bind(project: () => unknown) { return { getSnapshot: project, subscribe: () => () => {} }; }
    field() { return { text: '', overridden: false, invalid: false }; }
    actions() { return { edit() {}, resetField() {}, save: async () => {}, discard() {} }; }
    dispose() {}
  }
  return { ...atoms, SettingsFormModel,
    SettingsForm: (props: any) => createElement('div', { onSave: props.onSave, onDiscard: props.onDiscard }, props.children) };
}

export function officialShellFixture() {
  let state: any = { available: true, writable: true, dirty: true, invalid: false, saving: false, failed: false,
    timeoutMs: { text: '30' }, maxOutputBytes: { text: '1000' } };
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const store = { getSnapshot: () => state, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  const counters = { saves: 0 };
  return { counters, store, notify,
    read: () => state, write(next: any) { state = { ...state, ...next }; notify(); },
    face: { hooks: { shellCard: store }, edit() {}, resetField() {}, discard() {},
      save() { counters.saves++; state = { ...state, saving: true }; notify(); } } };
}

export function speechPlaybackStub(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  let playing = false, reason: string | undefined, error: string | undefined;
  const playback = {
    subscribe: () => () => {}, getSnapshot: () => ({}), status: { config: { enabled: true }, version: 1 },
    saving: false, get error() { return error; }, get unavailableReason() { return reason; },
    isSessionPlaying: () => playing, releaseSession: () => { calls.push('release'); },
    toggleAutomatic: async () => { calls.push('toggle'); },
    stop: () => { calls.push('stop'); },
    ...overrides,
  };
  return { playback, calls, set(reply?: { id: string }, playing2 = false, why?: string, err?: string) {
    void reply; playing = playing2; reason = why; error = err; } };
}

export const speechPrimitives = () => ({ ...terminalPrimitives(), Tooltip: (props: any) => createElement('div', { 'data-tooltip': props.label }, props.children) });
