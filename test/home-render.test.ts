import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Home, fitRecentButtons, type HomeProps } from '../src/client/Home.js';
import { UiMemory, type ClientPort } from '../src/client/api.js';
import { initialState, emptyMark, homeSchema, type Snapshot } from '../src/shared/model.js';

function fixture(): Snapshot {
  const now = Date.now();
  const preferences = initialState().preferences;
  preferences.home.statCards = { running: true, recent: true, pending: true, diagnostic: true, skills: false, mcp: false, rss: false };
  preferences.home.statOrder = ['running', 'recent', 'pending', 'diagnostic', 'skills', 'mcp', 'rss'];
  return {
    revision: 1, syncedAt: now, conflicts: [], sessionMarks: {},
    preferences,
    projects: Array.from({ length: 4 }, (_, i) => ({
      projectId: `p${i}`, workspaceId: `w${i}`, path: `/验收/项目${i}`, title: `项目${i}`,
      available: true, sessionIds: [], agentCanChangeStatus: true, mark: emptyMark(), updatedAt: now - i, archived: false,
      todos: [], sessions: Array.from({ length: 3 }, (_, j) => ({
        sessionId: `s${i}-${j}`, title: `会话${i}-${j}`, archived: j === 2,
        running: i === 0 && j === 0, updatedAt: now - (i * 3 + j) * 1000,
      })),
    })),
  };
}
function render(snapshot: Snapshot) {
  const noop = () => {};
  const props: HomeProps = {
    snapshot, api: {} as ClientPort, memory: new UiMemory(), busy: false,
    mutate: async () => true, navigate: noop, rename: noop, removeProject: noop, notify: noop, refresh: async () => {},
  };
  return renderToStaticMarkup(createElement(Home, props));
}
// 本测试验证实际组件输出与需求组合；不将服务端渲染当作浏览器视觉验收。
function serverWarnings(t: TestContext) {
  const original = console.error;
  t.mock.method(console, 'error', (...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return;
    original(...args);
  });
}

test('实际首页组件支持四模块全部16组合，关闭模块不残留内容', t => {
  serverWarnings(t);
  for (let mask = 0; mask < 16; mask++) {
    const s = fixture();
    const keys = ['quick', 'recent', 'stats', 'projects'] as const;
    keys.forEach((key, bit) => { s.preferences.home[key] = !!(mask & (1 << bit)); });
    const html = render(s);
    const markers = ['aria-label="开始新会话"', 'aria-label="最近会话"', 'aria-label="工作台统计"', 'wb-project-grid project-grid'];
    markers.forEach((marker, bit) => assert.equal(html.includes(marker), !!(mask & (1 << bit)), `${mask}: ${keys[bit]}`));
  }
});

test('最近卡片只取5条未归档会话，按钮保留候选供宽度计算，统计开启强制按钮', t => {
  serverWarnings(t);
  const s = fixture();
  s.preferences.home.projects = false;
  s.preferences.home.recent = true;
  s.preferences.home.stats = false;
  let html = render(s);
  assert.equal((html.match(/class="wb-recent-copy recent-copy"/g) ?? []).length, 5);
  assert.ok(!html.includes('会话0-2'));
  s.preferences.home.recentStyle = 'buttons';
  html = render(s);
  assert.equal((html.match(/class="wb-recent-copy recent-copy"/g) ?? []).length, 8);
  s.preferences.home.recentStyle = 'cards';
  s.preferences.home.stats = true;
  html = render(s);
  assert.ok(html.includes('wb-recent-buttons'));
  assert.equal((html.match(/class="wb-recent-copy recent-copy"/g) ?? []).length, 8);
  assert.equal((html.match(/class="wb-stat-card stat-card"/g) ?? []).length, 4);
  assert.ok(!html.includes('最近活动：'), '卡片最近活动不带前缀，避免截断');
});

test('最近会话按钮按实际宽度和间距显示完整前缀，宽屏可以超过3条', () => {
  assert.equal(fitRecentButtons(500, [80, 90, 100, 110, 120]), 4);
  assert.equal(fitRecentButtons(600, [80, 90, 100, 110, 120]), 5);
  assert.equal(fitRecentButtons(200, [80, 90, 100]), 2);
  assert.equal(fitRecentButtons(50, [80, 30]), 0);
  assert.equal(fitRecentButtons(178, [80, 90]), 2);
  assert.equal(fitRecentButtons(0, []), 0);
});

test('诊断卡汇总异常数量，完整检查才显示正常，旧快照明确未完成', t => {
  serverWarnings(t);
  const s = fixture();
  const card = () => render(s).match(/<button[^>]*data-stat-tab="diagnostic"[\s\S]*?<\/button>/)![0];
  let html = card();
  assert.match(html, /data-state="unknown"/);
  assert.match(html, /检查未完成/);
  s.diagnostics = { checkedAt: s.syncedAt, checks: [{ kind: 'directory', status: 'ok' }, { kind: 'cache', status: 'ok' }, { kind: 'orphan', status: 'ok' }],
    issues: [], repair: { cache: true, orphan: true } };
  assert.match(card(), /data-state="unknown"/, '旧三项检查结果不能冒充已完成空会话检测');
  s.diagnostics.checks.push({ kind: 'empty', status: 'ok' });
  assert.match(card(), /data-state="unknown"/, '旧四项检查结果不能冒充已完成未关联目录残留检测');
  s.diagnostics.checks.push({ kind: 'residue', status: 'ok' });
  html = card();
  assert.match(html, /data-state="normal"/);
  assert.match(html, /class="stat-value">0<\/strong>/);
  assert.match(html, /title="检查正常"/);
  assert.doesNotMatch(html, /class="stat-detail"/);
  s.projects[0]!.available = false;
  s.projects[1]!.available = false;
  s.diagnostics.issues = s.projects.filter(p => !p.available).map(p => ({
    id: `directory:${p.projectId}`, kind: 'directory', title: '目录不可用', detail: p.path,
    projectId: p.projectId, projectTitle: p.title, path: p.path,
  }));
  html = card();
  assert.match(html, /data-state="error"/);
  assert.match(html, /class="stat-value">2<\/strong>/);
  assert.match(html, /title="目录 2"/);
});

test('归档项目只出现在归档范围，活跃范围不含归档项目', t => {
  serverWarnings(t);
  const s = fixture();
  s.projects[0]!.archived = true;
  s.preferences.home.quick = s.preferences.home.recent = s.preferences.home.stats = false;
  const active = { ...s, preferences: { ...s.preferences, projectFilter: 'active' as const } };
  let html = render(active);
  assert.ok(!html.includes('项目0'), '活跃范围不含归档项目');
  assert.ok(html.includes('项目1'));
  const archived = { ...active, preferences: { ...active.preferences, projectFilter: 'archived' as const } };
  html = render(archived);
  assert.ok(html.includes('项目0'));
  assert.ok(!html.includes('项目1'));
});

test('统计卡按单卡显隐过滤，全部关闭时整个统计区域不渲染', t => {
  serverWarnings(t);
  const s = fixture();
  s.preferences.home.projects = false;
  s.preferences.home.statCards = { ...s.preferences.home.statCards, running: true, recent: false, pending: true, diagnostic: false };
  let html = render(s);
  assert.equal((html.match(/class="wb-stat-card stat-card"/g) ?? []).length, 2);
  assert.match(html, /class="stats-grid" data-count="2"/);
  assert.ok(html.includes('data-stat-tab="running"'));
  assert.ok(!html.includes('data-stat-tab="recent"'));
  assert.ok(!html.includes('data-stat-tab="diagnostic"'));
  s.preferences.home.statDays = 14;
  s.preferences.home.statCards = { ...s.preferences.home.statCards, running: true, recent: true, pending: true, diagnostic: false };
  html = render(s);
  assert.match(html, /class="stats-grid" data-count="3"/);
  assert.ok(html.includes('最近 14 天'), '统计时间范围保留在卡片悬停说明');
  assert.doesNotMatch(html, /class="stat-detail"/);
  s.preferences.home.statCards = { ...s.preferences.home.statCards, running: false, recent: false, pending: false, diagnostic: false };
  html = render(s);
  assert.ok(!html.includes('aria-label="工作台统计"'));
});

test('统计卡恢复旧偏好默认顺序，保存顺序包含隐藏卡且校验完整无重复', t => {
  serverWarnings(t);
  const s = fixture();
  const original = ['running', 'recent', 'pending', 'diagnostic', 'skills', 'mcp', 'rss'];
  const { statOrder: _order, ...legacy } = s.preferences.home as typeof s.preferences.home & { statOrder?: string[] };
  assert.deepEqual(homeSchema.parse(legacy).statOrder, ['running', 'pending', 'recent', 'skills', 'rss', 'diagnostic', 'mcp']);
  const order = ['rss', 'pending', 'running', 'recent', 'skills', 'mcp', 'diagnostic'];
  s.preferences.home = homeSchema.parse({ ...legacy, statOrder: order });
  assert.deepEqual([...render(s).matchAll(/data-stat-tab="([^"]+)"/g)].map(m => m[1]), ['pending', 'running', 'recent', 'diagnostic']);
  s.preferences.home.statCards.rss = true;
  const html = render(s);
  assert.deepEqual([...html.matchAll(/data-stat-tab="([^"]+)"/g)].map(m => m[1]), ['rss', 'pending', 'running', 'recent', 'diagnostic']);
  assert.match(html, /draggable="true"/);
  assert.equal(homeSchema.safeParse({ ...legacy, statOrder: [...original.slice(0, 6), 'running'] }).success, false);
  assert.equal(homeSchema.safeParse({ ...legacy, statOrder: ['running'] }).success, false);
});

test('首页默认六卡按运行中、待办、近期会话、技能、RSS、连接器显示', t => {
  serverWarnings(t);
  const s = fixture();
  s.preferences = initialState().preferences;
  assert.deepEqual([...render(s).matchAll(/data-stat-tab="([^"]+)"/g)].map(m => m[1]),
    ['running', 'pending', 'recent', 'skills', 'rss', 'mcp']);
  const html = render(s);
  assert.match(html, /class="stat-label">技能</);
  assert.match(html, /class="stat-label">订阅</);
  assert.match(html, /class="stat-label">连接器</);
  assert.doesNotMatch(html, /class="stat-detail"/);
  s.preferences.home.statCards.mcp = false;
  assert.doesNotMatch(render(s), /class="stat-label">连接器</);
});

test('旧标准显隐与顺序迁移，保留自定义选择且新顺序允许重新开启诊断', () => {
  const legacy = fixture().preferences.home;
  const target = initialState().preferences.home;
  for (const extensions of [false, true]) {
    const statCards = { ...legacy.statCards, skills: extensions, rss: extensions };
    for (const statOrder of [undefined, legacy.statOrder]) {
      const migrated = homeSchema.parse({ ...legacy, statCards, statOrder, statDays: 14 });
      assert.deepEqual(migrated.statCards, target.statCards);
      assert.deepEqual(migrated.statOrder, target.statOrder);
      assert.equal(migrated.statDays, 14);
      assert.deepEqual(homeSchema.parse(migrated), migrated);
    }
  }
  const customVisibility = { ...legacy, statCards: { ...legacy.statCards, pending: false } };
  assert.deepEqual(homeSchema.parse(customVisibility), customVisibility);
  const customOrder = { ...legacy, statOrder: [...legacy.statOrder].reverse() };
  assert.deepEqual(homeSchema.parse(customOrder), customOrder);
  const reopened = { ...target, statCards: { ...target.statCards, rss: false, diagnostic: true } };
  assert.deepEqual(homeSchema.parse(reopened), reopened);
  const reordered = homeSchema.parse({ ...target, statOrder: legacy.statOrder });
  assert.deepEqual(reordered.statOrder, legacy.statOrder);
});

test('没有会话与活动数据时隐藏可选区域，保留零值统计和项目入口', t => {
  serverWarnings(t);
  const s = fixture();
  s.projects.forEach(p => { p.sessions = []; p.updatedAt = 0; });
  s.preferences.home.stats = true;
  const html = render(s);
  assert.ok(!html.includes('aria-label="最近会话"'));
  assert.ok(!html.includes('recent-empty'));
  assert.ok(!html.includes('project-summary-latest'));
  assert.ok(!html.includes('class="activity"'));
  assert.ok(!html.includes('class="sort"'));
  assert.ok(html.includes('项目总览'));
  assert.equal((html.match(/class="wb-stat-card stat-card"/g) ?? []).length, 4);
  assert.equal((html.match(/class="wb-project project project-summary"/g) ?? []).length, 4);
  assert.equal((html.match(/class="project-quick-new"/g) ?? []).length, 4);
});

test('项目宫格底部提供新会话入口，目录异常项目禁用并说明原因', t => {
  serverWarnings(t);
  const s = fixture();
  s.projects[0]!.available = false;
  const html = render(s);
  const buttons = html.match(/<button[^>]*class="project-quick-new"[^>]*>/g) ?? [];
  assert.equal(buttons.length, 4);
  assert.equal((html.match(/<span>新会话<\/span>/g) ?? []).length, 4);
  const broken = buttons.find(button => button.includes('aria-label="在「项目0」中新建会话"'));
  assert.ok(broken && broken.includes('disabled=""') && broken.includes('title="目录异常，无法开始会话"'));
  const healthy = buttons.find(button => button.includes('aria-label="在「项目1」中新建会话"'));
  assert.ok(healthy && !healthy.includes('disabled='));
});

test('新会话入口受当前视图字段显隐控制，宫格与列表各自保存', t => {
  serverWarnings(t);
  const s = fixture();
  s.preferences.home.quick = s.preferences.home.recent = s.preferences.home.stats = false;
  s.preferences.fields.grid.recent = false;
  s.preferences.fields.grid.quickNew = false;
  let html = render(s);
  assert.equal((html.match(/class="project-quick-new"/g) ?? []).length, 0);
  assert.ok(!html.includes('project-summary-footer'), '隐藏最近会话与新会话后不保留空动作行');
  s.preferences.fields.grid.recent = true;
  html = render(s);
  assert.equal((html.match(/class="project-quick-new"/g) ?? []).length, 0);
  assert.ok(html.includes('project-summary-footer'), '仅保留最近会话动作行');
  s.preferences.view = 'list';
  s.preferences.fields.list.quickNew = true;
  html = render(s);
  assert.equal((html.match(/class="project-quick-new compact"/g) ?? []).length, 4, '宫格开关不影响列表入口');
  assert.equal((html.match(/class="project-list-actions"/g) ?? []).length, 4);
  assert.match(html, /\[actions\] 60px/, '列表操作列给新会话与更多按钮留出宽度');
  s.projects[0]!.available = false;
  html = render(s);
  const listButtons = html.match(/<button[^>]*class="project-quick-new compact"[^>]*>/g) ?? [];
  const broken = listButtons.find(button => button.includes('aria-label="在「项目0」中新建会话"'));
  assert.ok(broken && broken.includes('disabled=""') && broken.includes('title="目录异常，无法开始会话"'));
  s.preferences.fields.list.quickNew = false;
  html = render(s);
  assert.equal((html.match(/class="project-quick-new compact"/g) ?? []).length, 0);
  assert.equal((html.match(/class="project-list-actions"/g) ?? []).length, 4);
  assert.match(html, /\[actions\] 28px/);
});

test('实际列表字段表头顺序对应数据列，两套字段设置互不影响', t => {
  serverWarnings(t);
  const s = fixture();
  s.preferences.home.quick = s.preferences.home.recent = false;
  s.preferences.view = 'list';
  Object.keys(s.preferences.fields.list).forEach(key => {
    s.preferences.fields.list[key as keyof typeof s.preferences.fields.list] = true;
  });
  let html = render(s);
  const fields = [...html.matchAll(/class="project-list-cell" data-field="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(fields.slice(0, 6), ['recent','pending','archived','latest','activity','status']);
  assert.ok(html.includes('directory-name'));
  s.preferences.fields.list.directory = false;
  html = render(s);
  assert.ok(!html.includes('directory-name'));
  assert.equal(s.preferences.fields.grid.directory, true);
  assert.ok(html.includes('列表字段显示'));
});

test('克隆不再在项目区占卡：进行中的任务交给全局进度 Toast，项目区只列真实项目', t => {
  serverWarnings(t);
  const s = fixture();
  s.cloning = [{ id: 'k1', name: 'repo', url: 'https://h/o/repo.git', path: '/验收/repo', startedAt: Date.now() - 12_000, phase: 'cloning', progress: 47, message: 'Receiving objects: 47%' }];
  const html = render(s);
  assert.ok(!html.includes('wb-clone-card'));
  assert.ok(!html.includes('data-clone='));
  // 进度与取消在全局 Toast 里（Workbase 渲染），首页只负责列真实项目。
  assert.ok(!html.includes('正在克隆'));
  s.projects = [];
  const empty = render(s);
  assert.ok(!empty.includes('wb-clone-card'));
  assert.ok(empty.includes('这里还没有活跃项目'));
});
