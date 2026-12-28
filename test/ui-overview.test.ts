import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { Modal } from '../src/client/ui.js';
import { UiMemory } from '../src/client/api.js';
import { nodes, flush, harness, fixture } from './ui-harness.js';
import { overviewTabs } from '../src/client/OverviewNavigation.js';

test('概览侧栏保留运行中与连接器原名，统计卡保留短标签', () => {
  assert.deepEqual(overviewTabs.map(tab => tab.nav), ['运行中', '近期会话', '待办事项', '系统诊断', '技能管理', '订阅管理', '连接器']);
  assert.deepEqual(overviewTabs.map(tab => tab.label), ['运行中', '会话', '待办', '诊断', '技能', '订阅', '连接器']);
});

test('C15：A切到B未读取分支时，工作树不携带A分支也不降级普通发送', async () => {
  const { snapshot, project } = fixture();
  snapshot.projects.push({ ...project, projectId: 'b', workspaceId: 'wb' });
  const memory = new UiMemory();
  Object.assign(memory.composer, { projectId: 'p', draft: '消息', preset: 'default', model: '["x","m"]', branch: 'only-a', worktree: true });
  const requests: any[] = [], writes: any[] = [];
  const api = { forgeAvailable: () => true, subscribe: () => () => {}, openSession() {},
    call(command: any) {
      if (command.op === 'launch-catalog') return Promise.resolve({ presets: [{ id: 'default' }], models: [{ id: 'm', provider: 'x' }], defaultModel: { provider: 'x', model: 'm' }, failures: [] });
      if (command.op === 'git-branches') return new Promise(resolve => requests.push({ command, resolve }));
      writes.push(command); return Promise.resolve({});
    } };
  const h = await harness('src/client/Composer.tsx', 'Composer', { snapshot, api, memory },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  requests[0].resolve({ git: true, current: 'only-a', branches: ['only-a'] }); await flush();
  h.render(); h.commitLayout();
  h.render().find(n => n.props.label === '会话项目')!.props.onChange('b');
  const send = () => h.render().find(n => n.props.id === 'composer-send')!;
  assert.equal(send().props.disabled, true, '切项目后首帧即禁止发送');
  send().props.onClick(); await flush();
  assert.equal(writes.length, 0);
  h.render(); h.commitLayout();
  assert.equal(h.render().find(n => n.type?.name === 'BranchBar')!.props.branches, null);
  requests[1].resolve({ git: true, current: 'main-b', branches: ['main-b'] }); await flush();
  h.render(); h.commitLayout();
  assert.equal(h.render().find(n => n.type?.name === 'BranchBar')!.props.branch, 'main-b');
  assert.equal(send().props.disabled, false);
  h.render().find(n => n.props.label === '会话项目')!.props.onChange('p');
  h.render(); h.commitLayout();
  assert.equal(send().props.disabled, true);
  requests[2].resolve({ git: false, current: '', branches: [] }); await flush();
  assert.equal(send().props.disabled, false, '所选项目确认非Git后允许普通会话');
  h.unmount();
});

test('C18：Modal组合Escape和229不关闭，普通Escape关闭', async () => {
  let closed = 0;
  const h = await harness('src/client/ui.tsx', 'Modal', { title: '编辑', onClose() { closed++; }, children: createElement('input') }, { portal: true });
  h.seedState(2, {});
  const dialog = h.render().find(n => n.type === 'dialog')!;
  dialog.ref.current = {};
  for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    dialog.props.onKeyDown({ key: 'Escape', nativeEvent, target: { closest: () => dialog.ref.current },
      preventDefault() { assert.fail('保留IME原生取消'); }, stopPropagation() {} });
    assert.equal(closed, 0);
  }
  dialog.props.onKeyDown({ key: 'Escape', nativeEvent: {}, target: { closest: () => dialog.ref.current }, preventDefault() {}, stopPropagation() {} });
  assert.equal(closed, 1);
});

test('七类菜单包含诊断共用同一概览弹窗，详情挂起和保存状态传给外层', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
    kind: 'skills', api: { call: async () => ({}) }, snapshot, navigation: null,
    busy: false, refresh: async () => {}, navigate() {}, onReport() {},
    onClose() {}, notify() {},
  });
  const shell = () => h.render().find(n => n.props?.title === '工作台概览')!;
  const type = shell().type;
  for (const kind of ['skills', 'diagnostic', 'mcp', 'running', 'rss', 'pending', 'recent']) {
    h.props.kind = kind;
    assert.equal(shell().type, type);
    assert.equal(shell().key, null);
    const panel = h.render().find(n => n.props?.embedded)!;
    assert.ok(panel);
    if (kind === 'rss') assert.equal(panel.props.recentDays, snapshot.preferences.home.statDays);
    panel.props.onModalState({ busy: true, suspended: true });
    assert.equal(shell().props.busy, true);
    assert.equal(shell().props.suspended, true);
    panel.props.onModalState({ busy: false, suspended: false });
    assert.equal(shell().props.suspended, false);
  }
});

test('管理列表与添加详情复用外层，返回保留原列表元素，标题及关闭动作同步', async () => {
  const mainContent = createElement('div', { className: 'settings-layout' }, '列表');
  const detailContent = createElement('div', { className: 'settings-layout' }, '添加');
  let closed = 0;
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    main: createElement(Modal, { title: '工作台概览', onClose() {}, children: mainContent, drawer: true }),
    detail: null,
  });
  const shell = () => h.render().find(n => n.props?.title)!;
  const type = shell().type;
  h.commitLayout();
  let focused = 0;
  const origin = { isConnected: true, scrollTop: 120, scrollLeft: 8, focus() { focused++; } };
  const list = h.render().find(n => n.props?.className === 'settings-layout')!;
  list.props.onFocusCapture({ target: origin });
  list.props.onScrollCapture({ target: origin });
  h.props.detail = createElement(Modal, { title: '添加技能', onClose: () => closed++, children: detailContent, drawer: true });
  assert.equal(shell().type, type);
  assert.equal(shell().key, null);
  assert.equal(shell().props.title, '添加技能');
  assert.equal(shell().props.suspended, false);
  shell().props.onClose();
  assert.equal(closed, 1);
  const hidden = h.render().find(n => n.props?.hidden)!;
  assert.equal(hidden.props.children, '列表');
  assert.equal(hidden.props.style.display, 'none');
  h.commitLayout();
  origin.scrollTop = 0; origin.scrollLeft = 0;
  h.props.detail = null;
  assert.equal(shell().type, type);
  assert.equal(shell().props.title, '工作台概览');
  assert.equal(h.render().find(n => n.props?.className === 'settings-layout')?.props.hidden, false);
  h.commitLayout();
  assert.equal(origin.scrollTop, 120);
  assert.equal(origin.scrollLeft, 8);
  assert.equal(focused, 1, '返回列表恢复原入口焦点且不滚动页面');
});

test('概览外层采用二级页标题返回及关闭，保留唯一Modal', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
    kind: 'skills', snapshot, api: {}, onClose() {}, onReport() {}, navigate() {}, refresh() {}, notify() {},
  });
  const panel = h.render().find(n => n.props?.embedded)!;
  const close = () => {};
  panel.props.onModalState({ busy: true, suspended: false, presentation: { title: '添加技能', onClose: close, leading: '返回' } });
  const modal = h.render().find(n => n.props?.title === '添加技能');
  assert.ok(modal, '二级页标题同步到持续挂载的外层');
  assert.equal(modal.props.onClose, close);
  assert.equal(modal.props.leading, '返回');
  assert.equal(modal.props.busy, true);
});

test('规则详情原入口被筛掉时，返回聚焦规则搜索并保留列表滚动', async () => {
  let focused = 0;
  const search = { focus(options: any) { assert.equal(options.preventScroll, true); focused++; } };
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    main: createElement(Modal, { title: '设置', onClose() {}, children: createElement('form', { className: 'wb-settings' }) }),
    detail: null, fallbackFocus: '.rules-search input',
  });
  const list = h.render().find(n => n.type === 'form')!;
  list.ref.current = { querySelector(selector: string) { assert.equal(selector, '.rules-search input'); return search; } };
  const origin = { isConnected: true, focus() { assert.fail('已筛掉的行不应接收焦点'); } };
  const scroll = { isConnected: true, scrollTop: 220, scrollLeft: 0 };
  list.props.onFocusCapture({ target: origin });
  list.props.onScrollCapture({ target: scroll });
  h.props.detail = createElement(Modal, { title: '规则', onClose() {}, children: createElement('div') });
  h.render(); h.commitLayout();
  origin.isConnected = false; scroll.scrollTop = 0;
  h.props.detail = null;
  h.render(); h.commitLayout();
  assert.equal(focused, 1);
  assert.equal(scroll.scrollTop, 220);
});

test('设置外层接收规则标题样式和返回动作，切换内容不更换Modal', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: {}, memory: new UiMemory() });
  h.seedSnapshot(snapshot);
  h.render().find(n => n.props?.label === '工作台设置')!.props.onClick();
  const settings = () => h.render().find(n => n.type?.name === 'Settings')!;
  const shell = () => h.render().find(n => n.props?.drawer && n.props?.title)!;
  const type = shell().type;
  let returned = 0;
  const onClose = () => returned++, leading = createElement('button', { onClick: onClose });
  assert.equal(settings().props.embedded, true);
  settings().props.onModalState({ busy: false, suspended: false,
    presentation: { title: '规则详情', className: 'rules-detail-dialog', leading, onClose } });
  assert.equal(shell().type, type);
  assert.equal(shell().key, null);
  assert.equal(shell().props.title, '规则详情');
  assert.equal(shell().props.className, 'rules-detail-dialog');
  assert.equal(shell().props.leading, leading);
  shell().props.onClose();
  assert.equal(returned, 1);
  settings().props.onModalState({ busy: false, suspended: false,
    presentation: { title: '工作台设置', onClose() {} } });
  assert.equal(shell().type, type);
  assert.equal(shell().props.className, undefined);
  assert.equal(shell().props.leading, undefined);
});

test('嵌入二级页不产生回传循环，同标题更新后关闭及返回使用最新动作', async () => {
  const states: any[] = [], calls: string[] = [];
  const report = (state: any) => states.push(state);
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    embedded: true, onModalState: report,
    main: createElement(Modal, { title: '概览', onClose() {}, children: createElement('div') }),
    detail: createElement(Modal, { title: '订阅', onClose: () => calls.push('旧关闭'), leading: createElement('button', { onClick: () => calls.push('旧返回') }), children: createElement('div') }),
  });
  h.render(); h.commitLayout();
  assert.equal(states.length, 1);
  const presentation = states[0].presentation;
  h.props.detail = createElement(Modal, { title: '订阅', onClose: () => calls.push('新关闭'), leading: createElement('button', { onClick: () => calls.push('新返回') }), children: createElement('div') });
  h.render(); h.commitLayout();
  assert.equal(states.length, 1, '普通重渲染不会向父组件反复setState');
  presentation.onClose();
  presentation.leading.props.onClick({});
  assert.deepEqual(calls, ['新关闭', '新返回']);
  h.props.detail = null;
  h.render(); h.commitLayout();
  assert.equal(states.at(-1).presentation.title, '概览');
  assert.equal(states.at(-1).suspended, false);
});

test('技能连接器 RSS添加入口及返回均使用ModalFlow，列表一直保留', async () => {
  const cases = [
    { component: 'SkillsPanel', key: 'skills', index: 3, label: '添加技能', snapshot: { revision: 1, skills: [], sources: [], market: [], marketSources: [], summary: {}, disabledDirectory: '', stagingPath: '' } },
    { component: 'McpPanel', key: 'mcp', index: 3, label: '添加连接', snapshot: { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} } },
    { component: 'RssPanel', key: 'rss', index: 0, label: '添加订阅', snapshot: { revision: 1, articles: [], groups: [], feeds: [], recommendations: [], refreshing: [], summary: {} } },
  ];
  for (const item of cases) {
    const api = {}, h = await harness(`src/client/${item.component}.tsx`, item.component, { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(item.index, api, item.key, item.snapshot);
    const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
    const main = () => nodes(flow().props.main);
    const button = main().find(n => n.type === 'button' && (n.props.children === item.label || n.props.children?.includes?.(item.label)))!;
    assert.ok(button, item.component);
    const mainType = flow().props.main.type;
    button.props.onClick();
    assert.equal(flow().props.embedded, true);
    assert.equal(flow().props.main.type, mainType);
    assert.ok(flow().props.detail, `${item.component}以内容描述接入详情，不挂载独立Modal`);
    assert.equal(flow().props.detail.props.title, item.label);
    flow().props.detail.props.onClose();
    assert.ok(!flow().props.detail, `${item.component}返回原列表`);
    assert.equal(flow().props.main.type, mainType);
  }
});

test('三个管理页设置直达对应扩展子页，共用外壳并在返回时执行关闭保护', async () => {
  const { snapshot } = fixture();
  for (const kind of ['skills', 'mcp', 'rss'] as const) {
    let resets = 0, allowed = false;
    const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
      kind, api: {}, snapshot, busy: false, onReport() {}, refresh() {}, navigate() {}, notify() {}, onClose() {},
      settings: { preview() {}, save: async () => true, resetPreview() { resets++; } },
    });
    const before = h.render(), panel = before.find(n => n.type?.name === { skills: 'SkillsPanel', mcp: 'McpPanel', rss: 'RssPanel' }[kind])!;
    const shell = before.find(n => n.type?.name === 'Modal')!;
    panel.props.onSettings();
    const settings = h.render().find(n => n.type?.name === 'Settings')!;
    assert.equal(settings.props.initialExtension, kind);
    assert.equal(settings.props.embedded, true);
    assert.equal(h.render().filter(n => n.type?.name === 'Modal').length, 1);
    assert.equal(h.render().find(n => n.type?.name === 'Modal')!.type, shell.type);
    assert.equal(h.render().find(n => n.type?.name === 'Modal')!.props.className, '', '设置采用普通设置滚动区域，避免继承概览的overflow:hidden');
    assert.ok(h.render().find(n => n.type === 'div' && n.props.hidden === true));
    settings.props.registerCloseGuard(async () => allowed);
    settings.props.onClose(); await flush();
    assert.ok(h.render().find(n => n.type?.name === 'Settings'));
    allowed = true;
    settings.props.onClose(); await flush();
    assert.ok(!h.render().find(n => n.type?.name === 'Settings'));
    assert.equal(resets, 1);
    assert.equal(h.render().find(n => n.type === panel.type)!.props.api, panel.props.api);
  }
});

test('技能来源仅在存在旧版停用安装时显示目录入口', async () => {
  const api = {}, h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', {
    api, projects: [], embedded: true, onClose() {},
  });
  const snapshot = { revision: 1, skills: [], sources: [], market: [], marketSources: [], summary: {}, stagingPath: '/legacy', legacyStagedCount: 0 };
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.id === 'skills-tab-sources')!.props.onClick();
  const directory = () => h.render().find(n => n.type === 'button' && n.props.children === '打开目录');
  assert.ok(!directory());
  h.seedPanelSnapshot(3, api, 'skills', { ...snapshot, legacyStagedCount: 1 });
  assert.ok(directory());
  h.seedPanelSnapshot(3, api, 'skills', { ...snapshot, legacyStagedCount: 0 });
  assert.ok(!directory());
});

test('扩展设置跨一级分类保留当前子页与未保存配置', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, initialExtension: 'rss', busy: false, preview() {}, save: async () => true, onClose() {}, pickDirectory: async () => null,
  });
  const extension = () => h.render().find(n => n.type?.name === 'ExtensionSettings')!;
  extension().props.onChange({ ...extension().props.value, rss: { refreshMinutes: 15 } });
  extension().props.onTabChange('mcp');
  h.render().find(n => n.props?.id === 'wb-settings-tab-general')!.props.onClick();
  assert.ok(!extension());
  h.render().find(n => n.props?.id === 'wb-settings-tab-extensions')!.props.onClick();
  assert.equal(extension().props.tab, 'mcp');
  assert.equal(extension().props.value.rss.refreshMinutes, 15);
});

test('首页入口和跨核心扩展导航始终持有同一个概览组件', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: {}, memory: new UiMemory() });
  h.seedSnapshot(snapshot);
  const home = () => h.render().find(n => n.type?.name === 'Home')!;
  home().props.openOverview('skills');
  const overview = () => h.render().find(n => n.type?.name === 'WorkbaseOverview')!;
  const type = overview().type;
  for (const tab of ['diagnostic', 'mcp', 'running', 'rss', 'pending', 'recent']) {
    overview().props.navigation.props.onChange(tab);
    assert.equal(overview().type, type);
    assert.equal(overview().key, null);
    assert.equal(overview().props.kind, tab);
    assert.ok(home(), '导航不卸载首页');
  }
  overview().props.onClose();
  assert.equal(overview(), undefined);
});

test('待办概览详情挂起外层，返回保留列表，诊断跳转关闭概览', async () => {
  const { snapshot, project } = fixture();
  const todo = { id: 't', projectId: 'p', title: '待办', note: '', done: false, creator: 'user',
    createdAt: 1, updatedAt: 1, version: 1 };
  project.todos = [todo as any];
  const opened: string[] = [];
  let closed = 0;
  const h = await harness('src/client/Home.tsx', 'StatsOverview', {
    stat: 'pending', snapshot, api: {}, busy: false, embedded: true,
    refresh: async () => {}, navigate: (id: string) => opened.push(id), onReport() {},
    onClose: () => closed++,
  });
  const panel = () => h.render().find(n => n.props?.entries)!;
  panel().props.entries[0].open();
  assert.equal(h.render().find(n => n.props?.embedded)?.props.suspended, true);
  const detail = h.render().find(n => n.props?.initial?.id === todo.id)!;
  assert.equal(detail.props.project, project);
  detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.embedded)?.props.suspended, false);
  assert.equal(panel().props.entries[0].id, 't');
  h.props.stat = 'diagnostic';
  h.render().find(n => n.props?.openProject)!.props.openProject('p');
  assert.deepEqual(opened, ['p']);
  assert.equal(closed, 1);
});

test('概览运行中、近期会话与待办共用标题加说明页头，右侧列表不重复标题', async () => {
  const { snapshot } = fixture();
  const diagnosis = { checkedAt: 0, checks: [], issues: [], repair: { cache: false, orphan: false } };
  const h = await harness('src/client/Home.tsx', 'StatsOverview', {
    stat: 'running', snapshot, api: {}, busy: false, refresh: async () => {}, navigate() {},
    diagnosis, onReport() {}, onClose() {},
  });
  const heading = () => h.render().find(n => n.props?.className === 'stats-page-heading')!;
  const description = () => h.render().find(n => String(n.props?.className ?? '').includes('stats-page-description'))!;
  const expected = {
    running: ['运行中', /^当前正在运行的会话。$/],
    recent: ['近期会话', /^最近 \d+ 天更新的未归档会话。$/],
    pending: ['项目待办', /^尚未完成的待办，含手动创建与 Agent 创建。$/],
  } as const;
  for (const [stat, [title, text]] of Object.entries(expected)) {
    h.props.stat = stat; h.render();
    assert.equal(heading().props.children, title, stat);
    assert.match(description().props.children, text, stat);
    assert.equal(h.render().filter(n => n.props?.className === 'stats-page-heading').length, 1, stat);
    for (const label of ['运行中会话', '待办列表'])
      assert.equal(h.render().some(n => n.props?.children === label), false, `${stat}: ${label}`);
  }
});

test('克隆完成沿用同一张 Toast 换状态，不再另起一条提示', async () => {
  const { snapshot } = fixture();
  const task = { id: 'k1', name: 'repo', url: 'https://h/o/repo.git', path: '/验收/repo',
    startedAt: Date.now() - 3000, phase: 'cloning' as const, progress: 42, message: 'Receiving objects: 42%' };
  const api = { subscribe() { return () => {}; }, async call() { return snapshot; }, forgeAvailable: () => false };
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api, memory: new UiMemory() },
    { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  h.seedSnapshot({ ...snapshot, cloning: [task] });
  h.render(); h.commitLayout();
  h.seedSnapshot({ ...snapshot, cloning: [{ ...task, phase: 'done' as const, progress: 100, message: '补齐 1 项' }] });
  h.render(); h.commitLayout();
  const tree = h.render();
  assert.ok(tree.some(n => n.props?.['data-clone-toasts'] === 'true'), '同一列 Toast 仍在');
  const finished = tree.find(n => n.props?.['data-clone-toast-done'] === 'true')!;
  assert.ok(finished, '结果就地换成完成态');
  assert.equal(finished.props['data-tone'], 'success');
  const title = tree.find(n => n.props?.className === 'wb-clone-toast-title' && String(n.props.children).includes('已克隆并添加'))!;
  assert.equal(title.props.children, 'repo 已克隆并添加，补齐 1 项');
  assert.equal(tree.filter(n => String(n.props?.className ?? '').includes('wb-toast')).length, 0, '不再另起一条提示');
});
