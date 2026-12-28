import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { collectFailures, Detail, keepPickable, pickableSessions, type DetailProps } from '../src/client/Detail.js';
import { setLanguage } from '../src/client/i18n.js';
import { UiMemory, type ClientPort } from '../src/client/api.js';
import { initialState, emptyMark, defaultDetail, type HostSession, type Snapshot, type Project, type Todo } from '../src/shared/model.js';

function todo(id: string, title: string, createdAt: number, updatedAt: number, done = false, completedAt: number | null = null): Todo {
  return { id, projectId: 'p0', title, note: '', done, creator: 'user', createdAt, updatedAt, completedAt, version: 1, priority: null, images: [], attachments: [] };
}

function fixture(todos: Todo[]): { snapshot: Snapshot; project: Project } {
  const now = Date.now();
  const project: Project = {
    projectId: 'p0', workspaceId: 'w0', path: '/验收/项目', title: '项目', available: true,
    sessionIds: [], agentCanChangeStatus: true, mark: emptyMark(), updatedAt: now, archived: false, todos, sessions: [],
  };
  const snapshot: Snapshot = {
    revision: 1, syncedAt: now, conflicts: [], sessionMarks: {},
    preferences: initialState().preferences, projects: [project],
  };
  return { snapshot, project };
}

// 本测试验证实际组件的待办分组排序；不将服务端渲染当作浏览器视觉验收。
function render(snapshot: Snapshot, project: Project) {
  const noop = () => {};
  const props: DetailProps = {
    project, snapshot, api: {} as ClientPort, memory: new UiMemory(), busy: false,
    mutate: async () => true, run: async () => true, navigate: noop, rename: noop,
    edit: noop, remove: noop, archive: noop, renameSession: noop,
    removeProject: noop, notify: noop, showSession: noop,
  };
  return renderToStaticMarkup(createElement(Detail, props));
}

function serverWarnings(t: TestContext) {
  const original = console.error;
  t.mock.method(console, 'error', (...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return;
    original(...args);
  });
}

const session = (sessionId: string, extra: Partial<HostSession> = {}): HostSession => ({
  sessionId, title: sessionId, updatedAt: 1, archived: false, running: false, ...extra,
});

test('批量操作按当前筛选提供会话：活跃排除运行中与归档，归档页选归档，收藏页选收藏', () => {
  const sessions = [session('idle'), session('running', { running: true }), session('archived', { archived: true }), session('favorite', { archived: false })];
  assert.deepEqual(pickableSessions(sessions, false).map(s => s.sessionId), ['idle', 'favorite']);
  assert.deepEqual(pickableSessions(sessions, false, 'archived').map(s => s.sessionId), ['archived']);
  assert.deepEqual(pickableSessions(sessions, false, 'favorite', new Set(['favorite'])).map(s => s.sessionId), ['favorite']);
  assert.deepEqual(pickableSessions(sessions, true), []);
});

test('选择随会话状态收敛，成员未变时保持引用', () => {
  const valid = [session('a'), session('b')];
  const picked = new Set(['a', 'b']);
  assert.equal(keepPickable(picked, valid, false), picked);
  assert.deepEqual([...keepPickable(new Set(['a', 'archived']), [session('a'), session('archived', { archived: true })], false)], ['a']);
  assert.deepEqual([...keepPickable(new Set(['a', 'archived']), [session('a'), session('archived', { archived: true })], false, 'archived')], ['archived']);
  assert.deepEqual([...keepPickable(picked, valid, true)], []);
});

test('批量操作逐条执行，单条失败不阻断其余项并返回失败项', async () => {
  const attempted: string[] = [];
  const failed = await collectFailures(['a', 'b', 'c'], async id => {
    attempted.push(id);
    if (id !== 'b') throw new Error('failed');
  });
  assert.deepEqual(attempted, ['a', 'b', 'c']);
  assert.deepEqual(failed, ['a', 'c']);
});

test('会话列表默认保留复选框挂载点，但不渲染批量操作条', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([]);
  project.sessions = [session('idle')];
  const html = render(snapshot, project);
  assert.match(html, /class="wb-session-select"><input type="checkbox" class="wb-session-check" aria-label="选择会话：idle"/);
  assert.doesNotMatch(html, /wb-selection-bar/);
  assert.doesNotMatch(html, /归档所选|取消选择/);
});

test('待办附件数量显示在来源时间之后', t => {
  serverWarnings(t);
  const item = { ...todo('file', '附件位置', 1, 2),
    attachments: [{ attachmentId: 'a', name: '文件', bytes: 1, mediaType: 'application/octet-stream' }] };
  const { snapshot, project } = fixture([item]);
  const html = render(snapshot, project);
  assert.ok(html.indexOf('用户 创建') < html.indexOf('todo-attachment-count'));
});
test('待处理待办按最近更新倒序，已完成按完成时间倒序', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([
    todo('t-a', '早期创建后期修改', 1000, 5000),
    todo('t-b', '后期创建早期修改', 2000, 3000),
    todo('t-done-old', '完成甲', 300, 400, true, 8000),
    todo('t-done-new', '完成乙', 100, 200, true, 9000),
  ]);
  const html = render(snapshot, project);
  const order = [...html.matchAll(/id="wb-todo-([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(order, ['t-a', 't-b', 't-done-new', 't-done-old']);
});
test('待处理先按优先级，同优先级按更新时间；已完成仍按完成时间', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([
    { ...todo('unset', '无优先级', 1, 9999), priority: null },
    { ...todo('low', '低', 1, 8888), priority: 'low' },
    { ...todo('high-old', '高旧', 1, 100), priority: 'high' },
    { ...todo('medium', '中', 1, 1000), priority: 'medium' },
    { ...todo('high-new', '高新', 1, 200), priority: 'high' },
  ]);
  const order = [...render(snapshot, project).matchAll(/id="wb-todo-([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(order, ['high-new', 'high-old', 'medium', 'low', 'unset']);
});

test('完成时间缺失时已完成待办回退到更新时间倒序', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([
    todo('t-x', '完成于更早', 100, 9000, true, null),
    todo('t-y', '完成于更晚', 200, 3000, true, null),
  ]);
  const html = render(snapshot, project);
  const order = [...html.matchAll(/id="wb-todo-([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(order, ['t-x', 't-y']);
});

test('优先级徽标按枚举键取文案，英文界面下显示 High priority', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([{ ...todo('t-high', '高优待办', 1, 2), priority: 'high' }]);
  setLanguage('en');
  try {
    const html = render(snapshot, project);
    assert.match(html, /High priority/);
    assert.doesNotMatch(html, /高优先级/);
  } finally {
    setLanguage('zh');
  }
});

test('归档项目待办整体只读：勾选与新增禁用，标题仅可查看', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([todo('t-a', '归档项目的待办', 1000, 5000)]);
  project.archived = true;
  const html = render(snapshot, project);
  assert.match(html, /class="[^"]*todo-complete[^"]*"[^>]*disabled/); // 勾选框禁用
  assert.match(html, /id="todo-title"[^>]*disabled/); // 新增输入禁用
  assert.match(html, /项目已归档，仅可查看/); // 标题点击降级为查看弹窗的提示
  assert.match(html, /项目已归档，恢复后可记录待办/); // 新增占位切换为归档文案
  assert.doesNotMatch(html, /todo-delete/);
});

test('待办标题打开统一详情与行尾直接删除，不显示冗余详情按钮和更多菜单', (t) => {
  serverWarnings(t);
  const { snapshot, project } = fixture([todo('t-a', '简单待办', 1000, 5000)]);
  const html = render(snapshot, project);
  assert.match(html, /class="[^"]*todo-delete[^"]*"/);
  assert.match(html, /aria-label="删除待办：简单待办"/);
  assert.doesNotMatch(html, /todo-details|待办更多操作|查看待办完整标题/);
});

test('会话更多操作提供复制 SessionID，归档会话同样提供', async () => {
  // 菜单项只在展开后渲染，静态标记里看不到；这里核对源码两处分支都挂了同一动作。
  const source = await readFile(new URL('../src/client/Detail.tsx', import.meta.url), 'utf8');
  assert.equal([...source.matchAll(/label: '复制 SessionID'/g)].length, 2);
  assert.equal([...source.matchAll(/navigator\.clipboard\.writeText\(s\.sessionId\)/g)].length, 2);
  assert.match(source, /'会话 ID 已复制'/);
});

test('待办空态带兜底图标、标题与说明', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([]);
  const html = render(snapshot, project);
  assert.match(html, /class="[^"]*wb-empty[^"]*empty[^"]*"[^>]*><svg[^>]*aria-hidden="true"[^>]*><path/);
  assert.match(html, /<h3>暂无待办<\/h3><p>记录下一步或在对话中让 Agent 创建。<\/p>/);
  assert.doesNotMatch(html, /暂无待办，记录下一步/);
});

test('会话行可勾选批量归档，运行中与已归档会话在活跃页不可选', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([]);
  project.sessions = [
    { sessionId: 's1', title: '空闲会话', updatedAt: 3000, archived: false, running: false, cwd: project.path },
    { sessionId: 's2', title: '运行中', updatedAt: 2000, archived: false, running: true, cwd: project.path },
    { sessionId: 's3', title: '已归档', updatedAt: 1000, archived: true, running: false, cwd: project.path },
  ];
  const html = render(snapshot, project);
  assert.match(html, /<input[^>]*type="checkbox"[^>]*aria-label="选择会话：空闲会话"/);
  assert.match(html, /<input[^>]*aria-label="选择会话：运行中"[^>]*disabled=""/);
  assert.doesNotMatch(html, /归档所选/);
  const archived = { ...snapshot, preferences: { ...snapshot.preferences, detail: { p0: { ...defaultDetail(), sessionFilter: 'archived' as const } } } };
  const archivedHtml = render(archived, project);
  assert.match(archivedHtml, /<input[^>]*aria-label="选择会话：已归档"/);
  assert.doesNotMatch(archivedHtml, /aria-label="选择会话：已归档"[^>]*disabled=""/);
});

test('批量操作条按筛选提供归档、收藏、恢复与取消收藏', async () => {
  const source = await readFile(new URL('../src/client/Detail.tsx', import.meta.url), 'utf8');
  assert.match(source, /sessionFilter === 'active' && <>/);
  assert.match(source, /\{t\('归档'\)\}/);
  assert.match(source, /\{t\('收藏'\)\}/);
  assert.match(source, /sessionFilter === 'archived' && <>/);
  assert.match(source, /\{t\('恢复会话'\)\}/);
  assert.match(source, /\{t\('取消收藏'\)\}/);
  assert.ok(source.includes("sessionFilter === 'favorite' && <button"));
  assert.ok(source.includes("{t('取消收藏')}"));
});

test('待办工具区共用一个输入框，搜索按钮固定，移除独立筛选行', t => {
  serverWarnings(t);
  const { snapshot, project } = fixture([todo('t-a', '任务', 1000, 5000)]);
  const html = render(snapshot, project);
  assert.match(html, /class="[^"]*todo-search-toggle[^"]*"[^>]*aria-label="搜索待办"/);
  assert.match(html, /data-mode="create"/);
  assert.doesNotMatch(html, /class="todo-filters"/);
  assert.equal([...html.matchAll(/id="todo-title"/g)].length, 1);
});
