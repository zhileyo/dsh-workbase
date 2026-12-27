import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Snapshot } from '../src/shared/model.js';
import { UiMemory } from '../src/client/api.js';
import { flush, harness, fixture } from './ui-harness.js';

test('RSS摘要请求跟随统计天数变化，清除旧数字并丢弃迟到结果', async () => {
  const requests: { input: any; signal: AbortSignal; resolve(value: any): void }[] = [];
  const api = { call(command: any, signal: AbortSignal) {
    return new Promise(resolve => requests.push({ input: command.input, signal, resolve }));
  }, subscribe() { return () => {}; } };
  const enabled = { skills: false, mcp: false, rss: true };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(requests[0]!.input.days, 7);
  h.invoke(api, enabled, 14); h.commitLayout();
  assert.equal(requests[0]!.signal.aborted, true);
  assert.equal(requests[1]!.input.days, 14);
  requests[0]!.resolve({ count: 99, detail: '旧结果', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 14).rss.status, 'loading');
  requests[1]!.resolve({ count: 2, detail: '新结果', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 14).rss.value.count, 2);
  h.unmount();
});

test('技能数字未确认时按短退避重试，确认后不再重试', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(requests.length, 1);
  requests[0]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 1, '未确认时安排一次短退避重试');
  const first = [...timers.values()][0]!;
  assert.ok(first.delay < 15000, '重试不等下一次轮询');
  timers.clear(); first.callback();
  assert.equal(requests.length, 2, '短延迟到期即重发摘要请求');
  requests[1]!.resolve({ count: 5, detail: '项目 0 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 0, '宿主确认后不再安排重试');
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 5);
  h.unmount();
});

test('卸载时清除未确认数字的短延迟重试', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, { skills: true, mcp: false, rss: false }, 7); h.commitLayout();
  requests[0]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 1);
  h.unmount();
  assert.equal(timers.size, 0, '卸载后不再留着重试定时器');
});

test('重新进入首页先用上次确认的数字填满统计卡，不等新一轮读取', async () => {
  const requests: { resolve(value: any): void }[] = [];
  let tick: (() => void) | undefined;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval(callback: () => void) { tick = callback; return 1; }, clearInterval() {},
    setTimeout() { return 1; }, clearTimeout() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 7);
  tick!();
  requests[1]!.resolve({ count: 8, detail: '项目 2 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 8, '后台刷新结果覆盖缓存');
  h.unmount(); h.remount();
  const again = h.invoke(api, enabled, 7);
  assert.equal(again.skills.status, 'ready', '重新进入不再从「—」重新开始等');
  assert.equal(again.skills.value.count, 8, '先用上次确认的数字');
  assert.equal(requests.length, 2, '首帧不额外发请求');
  h.unmount();
});

test('整页刷新后仍用 sessionStorage 的确认值首帧显示，确认值落盘并在刷新后被覆盖', async () => {
  const storage = new Map<string, string>();
  const sessionStorageLike = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  };
  const requests: { resolve(value: any): void }[] = [];
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const runtime = { effects: true, setInterval() { return 1; }, clearInterval() {}, sessionStorage: sessionStorageLike };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, runtime);
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(h.invoke(api, enabled, 7).skills, undefined, '没有缓存时首帧等读取');
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.equal(storage.get('workbase.summary.skills'), JSON.stringify({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }), '确认值写入 sessionStorage');
  h.unmount();
  // 模拟整页刷新：连接、hook 状态全部重建，只有 sessionStorage 存活。
  const fresh: { resolve(value: any): void }[] = [];
  const freshApi = { call() { return new Promise(resolve => fresh.push({ resolve })); }, subscribe() { return () => {}; } };
  const h2 = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, runtime);
  const firstFrame = h2.invoke(freshApi, enabled, 7);
  assert.equal(firstFrame.skills.status, 'ready', '刷新后首帧就用落盘的确认值');
  assert.equal(firstFrame.skills.value.count, 7);
  h2.commitLayout();
  fresh[0]!.resolve({ count: 9, detail: '项目 3 · 异常 0', errors: 0 }); await flush();
  assert.equal(h2.invoke(freshApi, enabled, 7).skills.value.count, 9, '后台刷新覆盖落盘值');
  assert.equal(storage.get('workbase.summary.skills'), JSON.stringify({ count: 9, detail: '项目 3 · 异常 0', errors: 0 }));
  h2.unmount();
});

test('宿主未确认的新读数不撤下已经确认的数字', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0, refresh: (() => void) | undefined;
  const api = {
    call() { return new Promise(resolve => requests.push({ resolve })); },
    subscribe(listener: () => void) { refresh = listener; return () => {}; },
  };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  refresh!();
  requests[1]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 7, '未确认时不把卡片退回「—」');
  assert.equal(timers.size, 1, '仍按短退避等宿主确认');
  h.unmount();
});

test('已确认读数在读取失败时保留原值并标记过期，成功读取后清除标记', async () => {
  const requests: { resolve(value: any): void; reject(error: any): void }[] = [];
  let refresh: (() => void) | undefined;
  const api = {
    call() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); },
    subscribe(listener: () => void) { refresh = listener; return () => {}; },
  };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout() { return 1; }, clearTimeout() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.notEqual(h.invoke(api, enabled, 7).skills.stale, true, '成功读取不算过期');
  refresh!();
  requests[1]!.reject(new Error('读取失败')); await flush();
  const failed = h.invoke(api, enabled, 7).skills;
  assert.equal(failed.status, 'ready', '保留已确认读数');
  assert.equal(failed.value.count, 7);
  assert.equal(failed.stale, true, '读失败要标记过期，供首页显示异常色');
  assert.notEqual(failed.status, 'error', '有已确认读数时不退回「—」');
  refresh!();
  requests[2]!.resolve({ count: 9, detail: '项目 2 · 异常 0', errors: 0 }); await flush();
  const recovered = h.invoke(api, enabled, 7).skills;
  assert.equal(recovered.value.count, 9);
  assert.notEqual(recovered.stale, true, '成功读取后清除过期标记');
  h.unmount();
});

test('RSS统计入口清除旧筛选，无局部时间Picker且不按统计天数裁剪文章', async () => {
  const api = { call: async () => ({}) }, memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: 'old-group', search: '旧搜索', scroll: 0 };
  const data = { revision: 1, articles: [], groups: [], feeds: [], recommendations: [], refreshing: [], summary: {} };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, embedded: true, recentDays: 7, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', data);
  const list = () => h.render().find(n => n.type?.name === 'RssArticleList')!;
  const hasPicker = () => h.render().some(n => n.props.label === '文章时间范围');
  assert.equal(list().props.recentDays, undefined, '文章列表不再按统计时间范围过滤');
  assert.equal(list().props.query.groupId, undefined);
  assert.equal(list().props.query.feedId, '');
  assert.equal(list().props.query.query, '');
  assert.equal(hasPicker(), false);
  h.props.recentDays = 14;
  assert.equal(list().props.recentDays, undefined);
  assert.equal(hasPicker(), false);
});

test('首页统计卡拖拽与键盘排序保存偏好，失败恢复，拖后不误开概览且外部拖拽无效', async () => {
  const { snapshot } = fixture(), writes: any[] = [], opened: string[] = [];
  snapshot.preferences.home.statCards = { running: true, recent: true, pending: true, diagnostic: true, skills: false, mcp: false, rss: false };
  snapshot.preferences.home.statOrder = ['running', 'recent', 'pending', 'diagnostic', 'skills', 'mcp', 'rss'];
  let success = true;
  const h = await harness('src/client/Home.tsx', 'Home', {
    snapshot, api: {}, memory: new UiMemory(), busy: false, navigate() {}, rename() {}, removeProject() {}, notify() {}, refresh() {},
    openOverview(key: string) { opened.push(key); }, async mutate(command: any) { writes.push(command); return success; },
  });
  const card = (key: string) => h.render().find(n => n.props['data-stat-tab'] === key)!;
  const order = () => h.render().filter(n => n.props['data-stat-tab']).map(n => n.props['data-stat-tab']);
  const event = { preventDefault() {}, dataTransfer: { setData() {} }, relatedTarget: null, clientX: 1, clientY: 1,
    currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), parentElement: null } };
  card('pending').props.onDrop(event);
  assert.equal(writes.length, 0);
  card('running').props.onDragStart(event);
  card('pending').props.onDragOver(event);
  card('pending').props.onDrop(event);
  await flush();
  assert.deepEqual(order(), ['recent', 'running', 'pending', 'diagnostic']);
  assert.deepEqual(Array.from(writes[0].patch.home.statOrder), ['recent', 'running', 'pending', 'diagnostic', 'skills', 'mcp', 'rss']);
  card('running').props.onClick();
  assert.deepEqual(opened, []);
  snapshot.preferences.home = writes[0].patch.home;
  success = false;
  card('running').props.onKeyDown({ key: 'ArrowRight', altKey: true, nativeEvent: {}, preventDefault() {} });
  await flush();
  assert.deepEqual(order(), ['recent', 'running', 'pending', 'diagnostic']);
  h.props.busy = true;
  card('running').props.onKeyDown({ key: 'ArrowLeft', altKey: true, nativeEvent: {}, preventDefault() {} });
  assert.equal(writes.length, 2);
  assert.equal(card('running').props.draggable, false);
});

test('项目跳转先乐观切换视图，不等待偏好写入完成也不占用全局 busy', async () => {
  const { snapshot } = fixture();
  const second = { ...snapshot.projects[0]!, projectId: 'p2', workspaceId: 'w2', title: '另一个', path: '/other' };
  const withSecond = { ...snapshot, projects: [snapshot.projects[0]!, second] };
  let finish!: () => void;
  let current = withSecond;
  const api = {
    subscribe() { return () => {}; }, forgeAvailable: () => false,
    call(command: any) {
      if (command.op === 'snapshot') return Promise.resolve(current);
      if (command.op === 'preferences') {
        current = { ...current, preferences: { ...current.preferences, ...command.patch } };
        return new Promise(resolve => { finish = () => resolve({ saved: true, revision: 2 }); });
      }
      return Promise.resolve(current);
    },
  };
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: api as any, memory: new UiMemory() },
    { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  h.seedSnapshot(snapshot);
  h.render(); h.commitLayout(); await flush();
  const home = h.render().find(n => n.type?.name === 'Home')!;
  home.props.navigate('p2');
  const optimistic = h.render();
  assert.ok(optimistic.some(n => n.type?.name === 'Detail' && n.props.project.projectId === 'p2'), '目标项目详情立即渲染');
  assert.equal(optimistic.some(n => String(n.props?.className ?? '').includes('wb-saving')), false, '偏好切换不锁全局 busy');
  await flush();
  finish(); await flush();
  assert.ok(h.render().some(n => n.type?.name === 'Detail' && n.props.project.projectId === 'p2'));
});

test('未落盘的操作失败改为 Toast，写入成功后的刷新失败仍保留顶部横幅', async () => {
  const { snapshot } = fixture();
  let failAction = true, failRefresh = false;
  const api = {
    subscribe() { return () => {}; },
    async call(command: any) {
      if (command.op === 'snapshot' && failRefresh) throw new Error('读取失败');
      if (command.op === 'preferences' && failAction) throw new Error('参数不合法，请检查输入');
      return snapshot;
    },
  };
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: api as any, memory: new UiMemory() },
    { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  h.seedSnapshot(snapshot);
  h.render();
  h.commitLayout();
  await flush();
  const mutate = (patch: any) => h.render().find(n => n.type?.name === 'Home')!.props.mutate({ op: 'preferences', patch });
  await mutate({ projectFilter: 'favorite' });
  let tree = h.render();
  assert.equal(String(tree.find(n => String(n.props?.className ?? '').includes('toast-message'))?.props?.children), '参数不合法，请检查输入');
  assert.equal(tree.find(n => String(n.props?.className ?? '').includes('wb-error banner')), undefined);
  failAction = false;
  failRefresh = true;
  const committed = await mutate({ projectFilter: 'archived' });
  tree = h.render();
  assert.equal(committed, true, '写入已提交但刷新失败时仍返回成功');
  assert.ok(tree.find(n => String(n.props?.className ?? '').includes('wb-error banner')), '刷新失败继续显示顶部横幅');
});

test('较早的偏好写入失败不清空较新请求的乐观状态', async () => {
  const { snapshot } = fixture();
  const pending: { resolve(value: unknown): void; reject(error: Error): void }[] = [];
  let current = snapshot;
  const api = {
    subscribe() { return () => {}; }, forgeAvailable: () => false,
    call(command: any) {
      if (command.op === 'snapshot') return Promise.resolve(current);
      if (command.op === 'preferences') {
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      }
      return Promise.resolve(current);
    },
  };
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: api as any, memory: new UiMemory() },
    { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  h.seedSnapshot(snapshot);
  h.render(); h.commitLayout(); await flush();
  const home = h.render().find(n => n.type?.name === 'Home')!;
  const first = home.props.mutate({ op: 'preferences', patch: { projectFilter: 'favorite' } });
  const second = home.props.mutate({ op: 'preferences', patch: { projectFilter: 'archived' } });
  await flush();
  assert.equal(pending.length, 1, '偏好写入串行排队');
  pending[0]!.reject(new Error('参数不合法'));
  await flush();
  assert.equal(h.render().find(n => n.type?.name === 'Home')!.props.snapshot.preferences.projectFilter, 'archived', '较新请求的乐观偏好保留');
  assert.equal(pending.length, 2, '第二个写入继续执行');
  current = { ...snapshot, preferences: { ...snapshot.preferences, projectFilter: 'archived' } };
  pending[1]!.resolve({ saved: true, revision: 2 });
  await flush();
  await Promise.allSettled([first, second]);
  assert.equal(h.render().find(n => n.type?.name === 'Home')!.props.snapshot.preferences.projectFilter, 'archived');
  h.unmount();
});

test('头部入口直达：挂载后消费暂存项目切到详情，未知项目只清暂存不切换', async () => {
  const { snapshot } = fixture();
  const second = { ...snapshot.projects[0]!, projectId: 'p2', title: '另一个' };
  const withSecond = { ...snapshot, projects: [snapshot.projects[0]!, second] };
  const make = (initialPending: string | undefined, projects: Snapshot['projects']) => {
    const calls: any[] = [];
    let current = { ...snapshot, projects };
    let pending = initialPending;
    const listeners = new Set<() => void>();
    const api = {
      pendingProject: {
        getSnapshot: () => pending,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        clear() { pending = undefined; for (const listener of listeners) listener(); },
      },
      subscribe() { return () => {}; },
      forgeAvailable: () => false,
      async call(command: any) {
        calls.push(command);
        if (command.op === 'preferences') current = { ...current, preferences: { ...current.preferences, ...command.patch } };
        return current;
      },
    };
    return { calls, api, get pending() { return pending; } };
  };
  const run = async (initialPending: string, projects: Snapshot['projects']) => {
    const state = make(initialPending, projects);
    const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: state.api as any, memory: new UiMemory() },
      { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
    h.seedSnapshot(current0);
    h.render(); h.commitLayout(); await flush();
    // 消费要等 preferences 写入回执 → 快照回执落到 preferences 后才清暂存，这里再推进一轮渲染。
    h.render(); h.commitLayout(); await flush();
    return { state, h };
  };
  let current0 = withSecond;
  const { state, h } = await run('p2', withSecond.projects);
  assert.equal(state.pending, undefined, '暂存被工作台消费后清空');
  const write = state.calls.find(command => command.op === 'preferences');
  assert.ok(write, '应写入 selectedProject 偏好');
  assert.equal(write.patch.selectedProject, 'p2');
  assert.ok(h.render().some(node => node.type?.name === 'Detail'), '直达项目详情页');
  current0 = snapshot;
  const missing = await run('unknown', snapshot.projects);
  assert.equal(missing.state.pending, undefined, '未知项目同样清空暂存');
  assert.equal(missing.state.calls.filter(command => command.op === 'preferences').length, 0, '不切换到未知项目');
  assert.ok(!missing.h.render().some(node => node.type?.name === 'Detail'), '停留在首页');
});
