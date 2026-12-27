import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { webcrypto as crypto } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseHTML } from 'linkedom';
import { SessionTodoPanel, completedTodos, findSessionProject, isSessionRightSidebarOpen, pendingTodos, resolveSessionTodoOpen, type SessionTodoClient } from '../src/client/SessionTodos.js';
import { defaultDetail, emptyMark, initialState, type Project, type Snapshot, type Todo } from '../src/shared/model.js';
import { setLanguage } from '../src/client/i18n.js';
import type { ClientPort } from '../src/client/api.js';
import { flush, harness } from './ui-harness.js';
const nativeRequire = createRequire(import.meta.url);
const hostRequire = (name: string) => name.startsWith('@xterm/') ? {}
  : name === '@deepseek-ai/dsh-client-ui-primitives'
    ? { MarkdownText: ({ text }: { text: string }) => createElement('pre', null, text),
      settingsTextField: (field: string) => ({ field }), Button: () => null, Tooltip: ({ children }: any) => children }
    : nativeRequire(name);

function todo(id: string, title: string, done = false, extra: Partial<Todo> = {}): Todo {
  return { id, projectId: 'p0', title, note: '', done, creator: 'user', createdAt: 1, updatedAt: 10,
    completedAt: done ? 10 : null, version: 1, priority: null, images: [], attachments: [], ...extra };
}

function fixture(todos: Todo[], options: { group?: 'pending' | 'done'; archived?: boolean; sessionId?: string } = {}) {
  const project: Project = {
    projectId: 'p0', workspaceId: 'w0', path: '/项目/路径', title: '项目', available: true,
    sessionIds: ['s0'], agentCanChangeStatus: true, mark: emptyMark(), updatedAt: 1, archived: options.archived ?? false,
    todos, sessions: options.sessionId ? [{ sessionId: options.sessionId, title: '会话', updatedAt: 1, archived: false, running: false }] : [],
  };
  const snapshot: Snapshot = { revision: 1, syncedAt: 1, conflicts: [], sessionMarks: {},
    preferences: { ...initialState().preferences, detail: { p0: { ...defaultDetail(), group: options.group ?? 'pending' } } },
    projects: [project] };
  return { project, snapshot };
}

const client: SessionTodoClient = { load: async () => { throw new Error('unused'); }, call: async () => ({}) };

test('会话待办侧栏分组与项目详情一致：两个分组始终呈现、互斥展开、隐藏组不可聚焦', () => {
  const { project, snapshot } = fixture([
    todo('t-unset', '无优先级', false, { priority: null, updatedAt: 9999 }),
    todo('t-high', '高优先级任务', false, { priority: 'high', updatedAt: 100, creator: 'agent', attachments: [{ attachmentId: 'a', name: '文件', mediaType: 'text/plain', bytes: 1 }] }),
    todo('t-done', '已完成任务', true, { completedAt: 99, priority: 'medium' }),
  ]);
  const html = renderToStaticMarkup(createElement(SessionTodoPanel, {
    project, snapshot, client, loadError: '', refresh: async () => {},
    updateSnapshot() {}, openProject() {},
  }));
  assert.match(html, /<button[^>]*aria-expanded="true"[^>]*aria-controls="wb-session-todo-pending"/);
  assert.match(html, /<button[^>]*aria-expanded="false"[^>]*aria-controls="wb-session-todo-done"/);
  assert.match(html, /id="wb-session-todo-pending"[^>]*aria-hidden="false"/);
  assert.match(html, /id="wb-session-todo-done"[^>]*aria-hidden="true"[^>]*inert=""/);
  assert.ok(html.indexOf('高优先级任务') < html.indexOf('无优先级'));
  assert.match(html, /高优先级/);
  assert.match(html, /Agent 创建/);
  assert.match(html, /1 个附件/);
  assert.match(html, /aria-label="删除待办：高优先级任务"/);
  assert.doesNotMatch(html, /收起待办栏|关闭项目待办面板/);
  const done = renderToStaticMarkup(createElement(SessionTodoPanel, {
    project, snapshot: { ...snapshot, preferences: { ...snapshot.preferences, detail: { p0: { ...defaultDetail(), group: 'done' } } } },
    client, loadError: '', refresh: async () => {}, updateSnapshot() {}, openProject() {},
  }));
  assert.match(done, /<button[^>]*aria-expanded="true"[^>]*aria-controls="wb-session-todo-done"/);
  assert.match(done, /id="wb-session-todo-pending"[^>]*aria-hidden="true"[^>]*inert=""/);
});

test('按会话解析项目，工作树会话回退到工作区归属；排序与项目详情同规则', () => {
  const { project, snapshot } = fixture([], { sessionId: 's0' });
  assert.equal(findSessionProject(snapshot, 's0'), project);
  assert.equal(findSessionProject(snapshot, 'other', 'w0'), project);
  assert.equal(findSessionProject(snapshot, 'other'), undefined);
  const list = [
    todo('unset', '无', false, { priority: null, updatedAt: 999 }),
    todo('low', '低', false, { priority: 'low', updatedAt: 888 }),
    todo('high-old', '高旧', false, { priority: 'high', updatedAt: 100 }),
    todo('medium', '中', false, { priority: 'medium', updatedAt: 500 }),
    todo('high-new', '高新', false, { priority: 'high', updatedAt: 200 }),
    todo('done-old', '完成旧', true, { completedAt: 300 }),
    todo('done-new', '完成新', true, { completedAt: 400 }),
  ];
  assert.deepEqual(pendingTodos(list).map(item => item.id), ['high-new', 'high-old', 'medium', 'low', 'unset']);
  assert.deepEqual(completedTodos(list).map(item => item.id), ['done-new', 'done-old']);
});

test('归档项目只读：新增与勾选禁用、不显示删除，标题保留只读提示', () => {
  const { project, snapshot } = fixture([todo('t-a', '归档待办')], { archived: true });
  const html = renderToStaticMarkup(createElement(SessionTodoPanel, {
    project, snapshot, client, loadError: '', refresh: async () => {}, updateSnapshot() {}, openProject() {},
  }));
  assert.match(html, /class="wb-session-todo-complete"[^>]*disabled/);
  assert.match(html, /placeholder="项目已归档，恢复后可记录待办"/);
  assert.match(html, /归档待办（项目已归档，仅可查看）/);
  assert.doesNotMatch(html, /wb-session-todo-delete/);
  assert.match(html, /项目已归档 · 只读/);
});

test('英文界面使用词典翻译分组与状态文案', () => {
  const { project, snapshot } = fixture([todo('t-a', 'Task A', false, { priority: 'high' })]);
  setLanguage('en');
  try {
    const html = renderToStaticMarkup(createElement(SessionTodoPanel, {
      project, snapshot, client, loadError: '', refresh: async () => {}, updateSnapshot() {}, openProject() {},
    }));
    assert.match(html, /Project tasks/);
    assert.match(html, /Pending · 1/);
    assert.match(html, /Completed · 0/);
    assert.match(html, /High priority/);
    assert.match(html, /Open project tasks in Workbase/);
  } finally { setLanguage('zh'); }
});

async function panelHarness(options: { archived?: boolean } = {}) {
  const { project, snapshot } = fixture([
    todo('t1', '待处理一', false, { priority: 'high', updatedAt: 3 }),
    todo('t2', '已完成二', true, { completedAt: 2 }),
  ], { archived: options.archived });
  const calls: any[] = [], opened: Array<[string, string | undefined]> = [];
  let cpu = 0;
  const state = { project, snapshot };
  const api: SessionTodoClient = {
    load: async () => state.snapshot,
    call: async command => {
      calls.push(command);
      if (command.op === 'preferences') return { ok: true };
      if (command.op === 'create') return todo('t3', command.title, false, { version: 1 });
      if (command.op === 'update') {
        const current = state.project.todos.find(item => item.id === command.id)!;
        return { ...current, done: command.done, version: current.version + 1, completedAt: command.done ? 20 : null };
      }
      if (command.op === 'delete') return { deleted: true, undoToken: 'undo-1', undoExpiresAt: Date.now() + 5000 };
      if (command.op === 'restore-deleted-todo') return todo('t1', '待处理一', false, { priority: 'high', updatedAt: 3, version: 2 });
      throw new Error('unexpected command');
    },
  };
  const props: any = {
    project: state.project, snapshot: state.snapshot, client: api, loadError: '',
    refresh: async () => {},
    updateSnapshot(updater: (current: Snapshot) => Snapshot) {
      state.snapshot = updater(state.snapshot);
      state.project = state.snapshot.projects[0]!;
      props.snapshot = state.snapshot; props.project = state.project;
      cpu++;
    },
    openProject(projectId: string, todoId?: string) { opened.push([projectId, todoId]); },
  };
  const h = await harness('src/client/SessionTodos.tsx', 'SessionTodoPanel', props);
  const render = () => { const tree = h.render(); cpu++; return tree; };
  const button = (tree: any[], className: string, extra?: (node: any) => boolean) =>
    tree.find(node => node.type === 'button' && String(node.props?.className ?? '').includes(className) && (!extra || extra(node)));
  return { h, props, state, calls, opened, render, button };
}

test('分组点击切换并持久化到与项目详情共用的偏好；行内勾选/撤销保持分组不切换', async () => {
  const p = await panelHarness();
  let tree = p.render();
  const doneToggle = p.button(tree, 'wb-session-todo-done-toggle');
  assert.ok(doneToggle);
  doneToggle.props.onClick();
  await flush(); tree = p.render();
  assert.equal(p.calls[0].op, 'preferences');
  assert.equal(p.calls[0].patch.detail.p0.group, 'done');
  assert.equal(p.state.snapshot.preferences.detail.p0!.group, 'done');
  assert.equal(p.button(tree, 'wb-session-todo-done-toggle').props['aria-expanded'], true);
  // 回到待处理，完成一条待办：列表迁入已完成组，当前分组保持待处理
  p.button(tree, 'wb-session-todo-done-toggle').props.onClick();
  await flush(); tree = p.render();
  const toggle = p.button(tree, 'wb-session-todo-complete', node => node.props['aria-label'] === '完成：待处理一');
  assert.ok(toggle);
  toggle.props.onClick();
  await flush(); tree = p.render();
  const updateCall = p.calls.find(call => call.op === 'update');
  assert.equal(updateCall?.done, true);
  assert.equal(p.state.snapshot.preferences.detail.p0!.group, 'pending');
  assert.match(JSON.stringify(tree), /已完成「待处理一」/);
  // 撤销状态变更
  const undo = tree.find(node => node.type === 'button' && node.props?.children === '撤销');
  assert.ok(undo);
  undo.props.onClick();
  await flush(); tree = p.render();
  const last = p.calls[p.calls.length - 1];
  assert.equal(last.op, 'update');
  assert.equal(last.done, false);
  assert.ok(p.button(tree, 'wb-session-todo-complete', node => node.props['aria-label'] === '完成：待处理一'));
});

test('快速添加、删除撤销与标题/底部入口打开工作台', async () => {
  const p = await panelHarness();
  let tree = p.render();
  const input = tree.find(node => node.type === 'input')!;
  input.props.onChange({ target: { value: '新建任务' } });
  tree = p.render();
  const form = tree.find(node => node.type === 'form')!;
  form.props.onSubmit({ preventDefault() {} });
  await flush(); tree = p.render();
  assert.equal(p.calls[0].op, 'create');
  assert.equal(p.calls[0].title, '新建任务');
  assert.equal(tree.find(node => node.type === 'input')!.props.value, '');
  assert.ok(tree.some(node => node.props?.children === '新建任务'));
  const remove = p.button(tree, 'wb-session-todo-delete', node => node.props['aria-label'] === '删除待办：待处理一');
  assert.ok(remove);
  remove.props.onClick();
  await flush(); tree = p.render();
  const deleteCall = p.calls.find(call => call.op === 'delete');
  assert.ok(deleteCall);
  assert.ok(!tree.some(node => node.type === 'article' && node.props?.id === 'wb-session-todo-t1'));
  assert.match(JSON.stringify(tree), /已删除「待处理一」/);
  const undo = tree.find(node => node.type === 'button' && node.props?.children === '撤销');
  assert.ok(undo);
  undo.props.onClick();
  await flush(); tree = p.render();
  assert.ok(p.calls.some(call => call.op === 'restore-deleted-todo'));
  assert.ok(p.button(tree, 'wb-session-todo-complete', node => node.props['aria-label'] === '完成：待处理一'));
  // 标题直达待办详情，底部入口只打开项目
  p.button(tree, 'wb-session-todo-title', node => node.props.children === '待处理一')!.props.onClick();
  p.button(tree, 'wb-session-todo-link')!.props.onClick();
  assert.deepEqual(p.opened, [['p0', 't1'], ['p0', undefined]]);
});

test('待办入口开合遵从总开关与常驻设置，手动切换只作用于当前会话', () => {
  assert.equal(resolveSessionTodoOpen('s1', false, true, { sessionId: 's1', open: true }), false);
  assert.equal(resolveSessionTodoOpen('s1', true, false, null), false);
  assert.equal(resolveSessionTodoOpen('s1', true, true, null), true);
  assert.equal(resolveSessionTodoOpen('s1', true, true, { sessionId: 's1', open: false }), false);
  assert.equal(resolveSessionTodoOpen('s2', true, true, { sessionId: 's1', open: false }), true);
  assert.equal(resolveSessionTodoOpen('s1', true, false, { sessionId: 's1', open: true }), true);
});

test('只把当前可见会话的官方右侧边栏展开当作打开状态', () => {
  const { document } = parseHTML(`<main>
    <div data-sidebar-right-session="s1"><div data-sidebar-right-session="s1" data-sidebar-right-open="true"></div></div>
    <div data-sidebar-right-session="s2" hidden><div data-sidebar-right-session="s2" data-sidebar-right-open="true"></div></div>
    <div data-sidebar-right-session="s3"><div data-sidebar-right-session="s3"></div></div>
  </main>`);
  const root = document as unknown as ParentNode;
  assert.equal(isSessionRightSidebarOpen('s1', root), true);
  assert.equal(isSessionRightSidebarOpen('s2', root), false);
  assert.equal(isSessionRightSidebarOpen('s3', root), false);
  assert.equal(isSessionRightSidebarOpen('s4', root), false);
  assert.equal(isSessionRightSidebarOpen('s1', null), false);
});

test('顶栏待办与自动朗读按钮共用 28px 方形规格，选中态复用悬停色且不再显示数量角标', async () => {
  const css = await readFile(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  const dock = await readFile(new URL('../src/client/SessionTodoDock.tsx', import.meta.url), 'utf8');
  const speech = await readFile(new URL('../src/client/SpeechControl.tsx', import.meta.url), 'utf8');
  assert.match(css, /button\.wb-header-icon-btn\{[^}]*width:28px;height:28px;min-width:28px;padding:0;flex:none;color:var\(--dsw-alias-label-secondary\)/);
  assert.match(css, /button\.wb-header-icon-btn\[aria-expanded="true"\]\{background:var\(--dsw-alias-interactive-bg-hover\)/);
  assert.match(css, /button\.wb-header-icon-btn\[aria-pressed="true"\]/);
  assert.match(css, /\.wb-session-todos\{[^}]*z-index:0;/);
  assert.match(css, /\.wb-session-todos\[data-closing="true"\]\{animation:wb-session-todos-out \.18s cubic-bezier\(\.4,0,1,1\) both;pointer-events:none\}/);
  assert.match(css, /@keyframes wb-session-todos-out\{from\{opacity:1;transform:none\}to\{opacity:0;transform:translateX\(8px\)\}\}/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.wb-session-todos,\.wb-session-todos\[data-closing="true"\]\{animation:none\}/);
  assert.match(dock, /setTimeout\(\(\) => \{[\s\S]*?\}, 180\);/);
  assert.ok(!css.includes('wb-session-todo-badge') && !dock.includes('wb-session-todo-badge'));
  assert.match(dock, /<Button variant="ghost" size="sm" className="wb-header-icon-btn"/);
  assert.match(speech, /<Button variant="ghost" size="sm" className="wb-header-icon-btn"/);
  assert.ok(!dock.includes('interactive-bg-hover') && !speech.includes('interactive-bg-hover'));
});

test('会话顶栏注册项目待办入口，点击标题经 pendingTodo 直达项目内的待办详情', async () => {
  const result = await build({ entryPoints: ['src/client/entry.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*', '@xterm/*'],
    loader: { '.css': 'text' } });
  const module = { exports: {} as { apply(context: unknown): void } };
  runInNewContext(result.outputFiles[0]!.text, { module, exports: module.exports, require: hostRequire, crypto, Error });
  const entries = new Map<string, any>(), selections: string[] = [];
  const register = (options: any, component: any) => {
    const entry = { options, component };
    const key = `${options.name}:${options.key ?? options.id ?? ''}`;
    entries.set(key, entry); entries.set(options.name, entries.get(options.name) ?? entry);
    return () => { entries.delete(key); };
  };
  module.exports.apply({
    inject() {}, effect() {}, on() {}, layout: { selectPanel(id: string) { selections.push(id); } },
    uiWorkspace: {}, connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
    sessions: { list: { getSnapshot: () => ({ byId: {} }) } },
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: 'w1', sessionIds: ['s1'] }] }) } },
    slots: {
      spec: (name: string) => name === 'conversation.session.header.utilities' ? { kind: 'list', scope: 'session' } : undefined,
      inject(_name: string, callback: () => void) { callback(); },
      register,
    },
  });
  const dock = entries.get('conversation.session.header.utilities:workbase.session-todos');
  assert.ok(dock, '注册会话顶栏项目待办入口');
  assert.equal(dock.options.order, 20);
  assert.equal(dock.options.inject('s1').sessionId, 's1');
  const element = dock.component({ sessionId: 's1' });
  assert.equal(element.props.sessionId, 's1');
  assert.equal(element.props.client.workspaceIdOf('s1'), 'w1');
  assert.equal(element.props.client.workspaceIdOf('s2'), undefined);
  const api = entries.get('main').component().props.api as ClientPort;
  let projectNotified = 0, todoNotified = 0;
  api.pendingProject!.subscribe(() => { projectNotified++; });
  api.pendingTodo!.subscribe(() => { todoNotified++; });
  element.props.openProject('p1', 't1');
  assert.deepEqual(selections, ['dsh-workbase']);
  assert.equal(api.pendingProject!.getSnapshot(), 'p1');
  assert.equal(api.pendingTodo!.getSnapshot()?.projectId, 'p1');
  assert.equal(api.pendingTodo!.getSnapshot()?.todoId, 't1');
  assert.equal(projectNotified, 1);
  assert.equal(todoNotified, 1);
  api.pendingTodo!.clear();
  assert.equal(api.pendingTodo!.getSnapshot(), undefined);
  element.props.openProject('p2');
  assert.equal(api.pendingProject!.getSnapshot(), 'p2');
  assert.equal(api.pendingTodo!.getSnapshot(), undefined, '仅打开项目时清空待办暂存');
});

test('操作失败保留输入并显示重试入口；刷新失败保留现有列表', async () => {
  const p = await panelHarness();
  p.props.client = { ...p.props.client, call: async () => { throw new Error('保存失败'); } };
  let tree = p.render();
  const input = tree.find(node => node.type === 'input')!;
  input.props.onChange({ target: { value: '保留草稿' } });
  tree = p.render();
  tree.find(node => node.type === 'form')!.props.onSubmit({ preventDefault() {} });
  await flush(); tree = p.render();
  assert.equal(tree.find(node => node.type === 'input')!.props.value, '保留草稿');
  assert.match(JSON.stringify(tree), /保存失败/);
  // 读取错误：列表保留并可重试
  const q = await panelHarness();
  q.props.loadError = '读取失败';
  tree = q.render();
  assert.match(JSON.stringify(tree), /读取失败/);
  assert.match(JSON.stringify(tree), /重试/);
  assert.ok(q.button(tree, 'wb-session-todo-complete', node => node.props['aria-label'] === '完成：待处理一'));
});
