import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { webcrypto as crypto } from 'node:crypto';
import { createElement } from 'react';
import { initialState } from '../src/shared/model.js';
import {
  SIDEBAR_FILES_PREFERENCES_KEY, WORKBASE_FILES_OWNED_KEY, WORKSPACE_FILE_MIME, composerSessionOf, composerTargetAt,
  formatWorkspaceFileMention, installSidebarFilesCleanup, installSidebarFilesTools, parseWorkspaceFileDragTransfer,
  readWorkspaceFileDragItem, storedShowHidden, workspaceFileReference, workspacePreferenceKey,
} from '../src/client/sidebar-files.js';

function dom(html: string, storage?: Pick<Storage, 'getItem'>): { document: Document; window: Window } {
  const parsed = parseHTML(html) as unknown as { document: Document; window: Window };
  if (storage) Object.defineProperty(parsed.window, 'localStorage', { value: storage, configurable: true });
  return parsed;
}

function eventOf(window: Window, type: string, dataTransfer?: unknown): Event {
  const EventCtor = (window as unknown as { Event: typeof Event }).Event;
  const event = new EventCtor(type, { bubbles: true, cancelable: true });
  if (dataTransfer !== undefined) Object.defineProperty(event, 'dataTransfer', { value: dataTransfer, configurable: true });
  return event;
}

function transferOf(entries: Record<string, string> = {}): DataTransfer & { readonly store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(entries));
  const types = { value: [...store.keys()] as string[] };
  return {
    store,
    get types() { return types.value },
    effectAllowed: 'all',
    dropEffect: 'none',
    setData(type: string, value: string) {
      store.set(type, value);
      if (!types.value.includes(type)) types.value.push(type);
    },
    getData(type: string) { return store.get(type) ?? '' },
  } as unknown as DataTransfer & { readonly store: Map<string, string> };
}

test('官方 @file 提及与引用字段同官方拖入规则一致', () => {
  assert.equal(formatWorkspaceFileMention('/work/readme.md', false), '@/work/readme.md');
  assert.equal(formatWorkspaceFileMention('/work/docs', true), '@/work/docs/');
  assert.equal(formatWorkspaceFileMention('/work/my file.md', false), '@"/work/my file.md"');
  assert.equal(formatWorkspaceFileMention('/work/my docs', true), '@"/work/my docs/"');
  assert.equal(formatWorkspaceFileMention('/work/a"b.md', false), undefined);
  assert.equal(formatWorkspaceFileMention('/work/a\u0001b', false), undefined);
  assert.deepEqual(workspaceFileReference({ path: '/work/readme.md', name: 'readme.md', kind: 'file' }), {
    source: 'reference', ref: '@/work/readme.md', label: 'readme.md', appearance: 'file', clipboardText: '@/work/readme.md',
  });
  assert.deepEqual(workspaceFileReference({ path: '/work/docs', name: 'docs', kind: 'directory' }), {
    source: 'reference', ref: '@/work/docs/', label: 'docs/', appearance: 'folder', clipboardText: '@/work/docs/',
  });
});

test('工作区键与官方存储读取保持一致，Windows 根保留盘符与分隔符', () => {
  assert.equal(workspacePreferenceKey('/work/demo/'), '/work/demo');
  assert.equal(workspacePreferenceKey('C:\\work\\demo\\'), 'C:\\work\\demo');
  assert.equal(workspacePreferenceKey('C:\\'), 'C:\\');
  const storage = { getItem: (key: string) => key === SIDEBAR_FILES_PREFERENCES_KEY
    ? JSON.stringify({ '/work/demo': { showHidden: true }, '/work/off': { showHidden: false } })
    : null };
  assert.equal(storedShowHidden(storage, '/work/demo/'), true);
  assert.equal(storedShowHidden(storage, '/work/off'), false);
  assert.equal(storedShowHidden(storage, '/work/missing'), false);
  assert.equal(storedShowHidden(undefined, '/work/demo'), false);
  assert.equal(storedShowHidden({ getItem: () => '{broken' }, '/work/demo'), false);
});

test('增强安装后文件树行可拖并投放为引用，工作台快捷输入卡不接管原生文本投放', () => {
  const { document, window } = dom(`
    <html><body>
      <div data-sidebar-right-session="sidebar-session">
        <aside data-files-navigator="pane-1" data-files-root="/work/demo">
          <ul>
            <li data-files-entry="file" data-files-path="/work/demo/src/app.ts"><div><button>app.ts</button></div></li>
            <li data-files-entry="directory" data-files-path="/work/demo/docs"><div><button>docs</button></div></li>
            <li data-files-entry="other" data-files-path="/work/demo/link"><div><button>link</button></div></li>
          </ul>
        </aside>
      </div>
      <div data-conversation-session="session-1"><div data-composer-card id="composer"></div></div>
      <div class="wb"><div data-composer-card id="quick"></div></div>
    </body></html>`);
  const inserts: Array<{ sessionId: string; items: readonly unknown[] }> = [];
  const dispose = installSidebarFilesTools(document, { insert: (sessionId, items) => { inserts.push({ sessionId, items }); } });
  const fileRow = document.querySelector('[data-files-path="/work/demo/src/app.ts"]')!;
  const directoryRow = document.querySelector('[data-files-path="/work/demo/docs"]')!;
  const otherRow = document.querySelector('[data-files-path="/work/demo/link"]')!;
  assert.equal(fileRow.firstElementChild!.getAttribute('draggable'), 'true');
  assert.equal(fileRow.querySelector('button')!.getAttribute('draggable'), 'true', '主按钮也是拖拽起点');
  assert.equal(directoryRow.firstElementChild!.getAttribute('draggable'), 'true');
  assert.equal(otherRow.firstElementChild!.getAttribute('draggable'), null, 'other 行不参与拖拽');
  assert.deepEqual(readWorkspaceFileDragItem(fileRow), {
    path: '/work/demo/src/app.ts', name: 'app.ts', kind: 'file', sessionId: 'sidebar-session',
  });

  const transfer = transferOf();
  fileRow.querySelector('button')!.dispatchEvent(eventOf(window, 'dragstart', transfer));
  assert.equal(transfer.getData(WORKSPACE_FILE_MIME), JSON.stringify({
    path: '/work/demo/src/app.ts', name: 'app.ts', kind: 'file', sessionId: 'sidebar-session',
  }));
  assert.equal(transfer.getData('text/plain'), '@/work/demo/src/app.ts');
  assert.deepEqual(parseWorkspaceFileDragTransfer(transfer), {
    path: '/work/demo/src/app.ts', name: 'app.ts', kind: 'file', sessionId: 'sidebar-session',
  });

  const composer = document.querySelector('#composer')!;
  assert.equal(composerTargetAt(composer), composer);
  assert.equal(composerSessionOf(composer), 'session-1');
  const over = eventOf(window, 'dragover', transfer);
  composer.dispatchEvent(over);
  assert.equal(over.defaultPrevented, true, '官方会话输入卡接受投放');
  assert.equal(composer.getAttribute('data-workbase-file-drop'), 'active');
  assert.equal((transfer as any).dropEffect, 'copy');
  const drop = eventOf(window, 'drop', transfer);
  composer.dispatchEvent(drop);
  assert.equal(drop.defaultPrevented, true);
  assert.equal(composer.getAttribute('data-workbase-file-drop'), null);
  assert.deepEqual(inserts, [{
    sessionId: 'session-1',
    items: [{ path: '/work/demo/src/app.ts', name: 'app.ts', kind: 'file', sessionId: 'sidebar-session' }],
  }]);

  const quick = document.querySelector('#quick')!;
  assert.equal(composerTargetAt(quick), undefined, '工作台快捷输入保留原生文本投放');
  const quickDrop = eventOf(window, 'drop', transfer);
  quick.dispatchEvent(quickDrop);
  assert.equal(quickDrop.defaultPrevented, false);
  assert.equal(inserts.length, 1);

  dispose();
  assert.equal(fileRow.firstElementChild!.getAttribute('draggable'), null, '卸载移除拖拽标记');
  composer.dispatchEvent(eventOf(window, 'drop', transfer));
  assert.equal(inserts.length, 1, '卸载后不再响应投放');
});

test('文件页默认收起搜索栏时自动打开眼睛再恢复，已存偏好开启时不触碰界面', async () => {
  const wait = () => new Promise<void>(resolve => setTimeout(resolve, 20));
  const build = (initial: string) => {
    const { document, window } = dom(`
      <html><body>
        <section data-files-page>
          <button data-files-search-toggle aria-expanded="false"></button>
          <aside data-files-navigator="pane-1" data-files-root="/work/demo"><div data-files-body></div></aside>
        </section>
      </body></html>`);
    let stored = initial;
    const storage = {
      getItem: (key: string) => key === SIDEBAR_FILES_PREFERENCES_KEY ? stored : null,
      setItem: (key: string, value: string) => { if (key === SIDEBAR_FILES_PREFERENCES_KEY) stored = value; },
    };
    Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
    let eyeClicks = 0, toggleClicks = 0;
    const toggle = document.querySelector('[data-files-search-toggle]')!;
    const navigator = document.querySelector('[data-files-navigator]')!;
    toggle.addEventListener('click', () => {
      toggleClicks++;
      if (toggle.getAttribute('aria-expanded') === 'true') {
        toggle.setAttribute('aria-expanded', 'false');
        navigator.querySelector('[data-files-search-bar]')?.remove();
        return;
      }
      toggle.setAttribute('aria-expanded', 'true');
      const bar = document.createElement('div');
      bar.setAttribute('data-files-search-bar', '');
      const eye = document.createElement('button');
      eye.setAttribute('data-files-show-hidden', '');
      eye.setAttribute('aria-pressed', 'false');
      eye.addEventListener('click', () => {
        eyeClicks++;
        eye.setAttribute('aria-pressed', 'true');
        stored = JSON.stringify({ '/work/demo': { showHidden: true } });
      });
      bar.append(eye);
      navigator.append(bar);
    });
    return {
      document, toggle, navigator, storage,
      counters: () => ({ eyeClicks, toggleClicks }), stored: () => stored,
    };
  };

  const first = build('{}');
  const dispose = installSidebarFilesTools(first.document, { insert() {} });
  await wait();
  assert.deepEqual(first.counters(), { eyeClicks: 1, toggleClicks: 2 }, '打开搜索栏、点眼睛、再恢复收起');
  assert.equal(first.toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(first.navigator.querySelector('[data-files-search-bar]'), null);
  assert.equal(storedShowHidden(first.storage, '/work/demo'), true);
  dispose();

  const second = build(JSON.stringify({ '/work/demo': { showHidden: true } }));
  const disposeSecond = installSidebarFilesTools(second.document, { insert() {} });
  await wait();
  assert.deepEqual(second.counters(), { eyeClicks: 0, toggleClicks: 0 }, '官方存储已开启时不触碰界面');
  disposeSecond();
});

test('关闭文件树增强只回退工作台开启的隐藏项，官方存储与界面一起恢复', async () => {
  const wait = () => new Promise<void>(resolve => setTimeout(resolve, 20));
  function build(initial: { prefs?: unknown; owned?: unknown }) {
    const { document, window } = dom(`
      <html><body>
        <section data-files-page>
          <button data-files-search-toggle aria-expanded="false"></button>
          <aside data-files-navigator="pane-1" data-files-root="/work/demo"><div data-files-body></div></aside>
        </section>
      </body></html>`);
    const values = new Map<string, string>();
    if (initial.prefs !== undefined) values.set(SIDEBAR_FILES_PREFERENCES_KEY, JSON.stringify(initial.prefs));
    if (initial.owned !== undefined) values.set(WORKBASE_FILES_OWNED_KEY, JSON.stringify(initial.owned));
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
    let eyeClicks = 0, toggleClicks = 0;
    const toggle = document.querySelector('[data-files-search-toggle]')!;
    const navigator = document.querySelector('[data-files-navigator]')!;
    toggle.addEventListener('click', () => {
      toggleClicks++;
      if (toggle.getAttribute('aria-expanded') === 'true') {
        toggle.setAttribute('aria-expanded', 'false');
        navigator.querySelector('[data-files-search-bar]')?.remove();
        return;
      }
      toggle.setAttribute('aria-expanded', 'true');
      const bar = document.createElement('div');
      bar.setAttribute('data-files-search-bar', '');
      const eye = document.createElement('button');
      eye.setAttribute('data-files-show-hidden', '');
      eye.setAttribute('aria-pressed', String(storedShowHidden(storage, '/work/demo')));
      eye.addEventListener('click', () => {
        eyeClicks++;
        const next = eye.getAttribute('aria-pressed') !== 'true';
        eye.setAttribute('aria-pressed', String(next));
        if (next) values.set(SIDEBAR_FILES_PREFERENCES_KEY, JSON.stringify({ '/work/demo': { showHidden: true } }));
        else values.delete(SIDEBAR_FILES_PREFERENCES_KEY);
      });
      bar.append(eye);
      navigator.append(bar);
    });
    return {
      document, storage, navigator,
      counters: () => ({ eyeClicks, toggleClicks }),
      prefs: () => values.get(SIDEBAR_FILES_PREFERENCES_KEY) ?? null,
      owned: () => JSON.parse(values.get(WORKBASE_FILES_OWNED_KEY) ?? 'null'),
    };
  }

  const legacy = build({ prefs: { '/work/demo': { showHidden: true } } });
  const disposeLegacy = installSidebarFilesCleanup(legacy.document);
  await wait();
  assert.deepEqual(legacy.counters(), { eyeClicks: 0, toggleClicks: 0 }, '缺少所有权标记时不接管用户手动开启的隐藏项');
  assert.equal(storedShowHidden(legacy.storage, '/work/demo'), true);
  assert.deepEqual(legacy.owned(), []);
  disposeLegacy();

  const toggled = build({});
  const disposeTools = installSidebarFilesTools(toggled.document, { insert() {} });
  await wait();
  assert.deepEqual(toggled.counters(), { eyeClicks: 1, toggleClicks: 2 });
  assert.deepEqual(toggled.owned(), ['/work/demo']);
  assert.equal(storedShowHidden(toggled.storage, '/work/demo'), true);
  disposeTools();
  const disposeCleanup = installSidebarFilesCleanup(toggled.document);
  await wait();
  assert.deepEqual(toggled.counters(), { eyeClicks: 2, toggleClicks: 4 });
  assert.equal(storedShowHidden(toggled.storage, '/work/demo'), false);
  assert.deepEqual(toggled.owned(), []);
  assert.equal(toggled.navigator.querySelector('[data-files-search-bar]'), null);
  disposeCleanup();

  const manual = build({ prefs: { '/work/demo': { showHidden: true } }, owned: [] });
  const disposeManual = installSidebarFilesCleanup(manual.document);
  await wait();
  assert.deepEqual(manual.counters(), { eyeClicks: 0, toggleClicks: 0 }, '已建立所有权标记后不关闭用户手动开启的隐藏项');
  assert.equal(storedShowHidden(manual.storage, '/work/demo'), true);
  disposeManual();
});

test('入口按偏好安装文件树增强，拖入会话输入框经官方作用域写入引用并可卸载', async () => {
  const output = await build({
    entryPoints: ['src/client/entry.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'],
    loader: { '.css': 'text' },
  });
  const nativeRequire = createRequire(import.meta.url);
  const hostRequire = (name: string) => name === '@deepseek-ai/dsh-client-ui-primitives'
    ? { MarkdownText: ({ text }: { text: string }) => createElement('pre', null, text), settingsTextField: () => ({}) }
    : nativeRequire(name);
  const module = { exports: {} as { apply(context: unknown): void } };
  const { document, window } = dom(`
    <html><body>
      <div data-sidebar-right-session="s1">
        <aside data-files-navigator="pane-1" data-files-root="/work/demo">
          <ul><li data-files-entry="file" data-files-path="/work/demo/a.md"><div><button>a.md</button></div></li></ul>
        </aside>
      </div>
      <div data-conversation-session="s1"><div data-composer-card id="composer"></div></div>
    </body></html>`);
  Object.defineProperty(window, 'localStorage', { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
  let preferences = { ...initialState().preferences, workspaceFilesEnhanced: true };
  const cleanups: (() => void)[] = [];
  const references: unknown[] = [];
  const scope = { id: 'session-scope' };
  runInNewContext(output.outputFiles[0]!.text, {
    module, exports: module.exports, require: hostRequire, document, window, crypto, console, AbortController,
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    navigator: { userAgent: 'node', platform: 'node', language: 'en-US', maxTouchPoints: 0 },
  });
  module.exports.apply({
    inject() {},
    connection: { rpc: { async call(_channel: string, _endpoint: string, command: { op: string; options?: object }) {
      if (command.op === 'settings' && command.options) preferences = { ...preferences, ...command.options };
      return { ok: true, value: command.op === 'snapshot' ? { revision: 1, preferences } : { saved: true } };
    } } },
    effect(callback: () => void | (() => void)) {
      const cleanup = callback();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
    },
    on() { return () => {}; },
    layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, beginNavigation: () => new AbortController().signal },
    uiWorkspace: {},
    workspaces: { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }), subscribe: () => () => {} } },
    sessions: { scope(id: string) { assert.equal(id, 's1'); return scope; } },
    conversation: { input: { for(actual: unknown) {
      assert.equal(actual, scope);
      return {
        canInsertReferences: () => true,
        addReferences(next: readonly unknown[]) { references.push(...next); return true; },
        notify() {},
      };
    } } },
    remote: {},
    slots: { inject() {}, register() { return () => {}; } },
  });
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  const row = document.querySelector('[data-files-path="/work/demo/a.md"] > div')!;
  assert.equal(row.getAttribute('draggable'), 'true');
  const transfer = transferOf();
  row.querySelector('button')!.dispatchEvent(eventOf(window, 'dragstart', transfer));
  const composer = document.querySelector('#composer')!;
  composer.dispatchEvent(eventOf(window, 'dragover', transfer));
  composer.dispatchEvent(eventOf(window, 'drop', transfer));
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(references)), [{
    source: 'reference', ref: '@/work/demo/a.md', label: 'a.md', appearance: 'file', clipboardText: '@/work/demo/a.md',
  }]);
  cleanups.reverse().forEach(cleanup => cleanup());
  assert.equal(row.getAttribute('draggable'), null, '入口卸载恢复官方树行');
});
