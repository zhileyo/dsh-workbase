import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UiMemory } from '../src/client/api.js';
import { flush, harness } from './ui-harness.js';

test('RSS默认分组菜单支持移动，拖拽能以默认分组为目标且不提供改名删除', async () => {
  const moved: any[] = [];
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', {
    snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], feeds: [] }, feedId: '',
    onGroup() {}, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {}, onAction() {}, onMove(input: any) { moved.push(input); },
  });
  const menu = h.render().find(n => n.props.label === '默认分组的分组操作')!;
  assert.deepEqual(Array.from(menu.props.items, (item: any) => item.label), ['下移']);
  menu.props.items[0].action();
  assert.equal(JSON.stringify(moved[0]), JSON.stringify({ kind: 'group', id: '', targetId: 'g', position: 'after' }));
  const row = (id: string) => h.render().find(n => n.props['data-rss-target'] === 'group' && n.props['data-rss-id'] === id)!;
  assert.equal(row('').props.draggable, true);
  const event = { preventDefault() {}, stopPropagation() {}, clientY: 1, dataTransfer: { setData() {} },
    currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 40 }) } };
  row('g').props.onDragStart(event);
  row('').props.onDragOver(event);
  row('').props.onDrop(event);
  assert.equal(JSON.stringify(moved[1]), JSON.stringify({ kind: 'group', id: 'g', targetId: '', position: 'before' }));
});

test('RSS阅读自动拉取正文，失败保留摘要可重试，切换与关闭后丢弃旧结果', async () => {
  const pending: { resolve(value: any): void; reject(error: Error): void; signal: AbortSignal }[] = [];
  const calls: any[] = [];
  const article = { id: 'a', sequence: 1, title: '文章', url: 'https://news.org/a', body: '', summary: '摘要' };
  const props: any = { article, api: { call(command: any, signal: AbortSignal) {
    calls.push(command); return new Promise((resolve, reject) => pending.push({ resolve, reject, signal }));
  } } };
  const h = await harness('src/client/RssPanel.tsx', 'RssReading', props, { effects: true });
  const text = () => h.render().filter(n => ['integration-reading', 'rss-reader-summary-note', 'rss-reader-loading'].includes(n.props.className)).map(n => JSON.stringify(n.props.children)).join('');
  assert.match(text(), /正在拉取/);
  assert.doesNotMatch(text(), /摘要/);
  assert.equal(h.render().some(n => n.props.className === 'rss-reader-summary-note'), false);
  h.commitLayout();
  assert.equal(calls[0].method, 'article.fetch');
  pending[0]!.reject(new Error('RSS HTTP 503')); await flush();
  assert.match(text(), /503/); assert.match(text(), /摘要/);
  h.render().find(n => n.type === 'button' && n.props.children === '重试')!.props.onClick();
  h.render(); h.commitLayout();
  assert.equal(calls.length, 2);
  props.article = { ...article, id: 'b', url: 'https://news.org/b', summary: '第二篇摘要' };
  h.render(); h.commitLayout();
  assert.equal(pending[1]!.signal.aborted, true);
  pending[1]!.resolve({ body: '迟到的第一篇正文' }); await flush();
  assert.doesNotMatch(text(), /迟到|第二篇摘要/); assert.match(text(), /正在拉取/);
  pending[2]!.resolve({ body: '第二篇完整正文' }); await flush();
  assert.match(text(), /第二篇完整正文/); assert.doesNotMatch(text(), /正在拉取|第二篇摘要/);
  h.unmount();
  assert.equal(pending[2]!.signal.aborted, true);
});

test('RSS分组名称每次点击立即筛选并切换折叠，双击不重命名', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const selected: unknown[] = [], actions: any[] = [], edited: string[] = [];
  const props = {
    snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup(id: unknown) { selected.push(id); }, onAction(...args: any[]) { actions.push(args); },
    onEdit(id: string) { edited.push(id); }, onFeed() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {},
  };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props, {
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); }, effects: true,
  });
  const name = (id: string) => h.render().find(n => n.type === 'button' && (n.props['data-rss-group-select'] === id || n.props.title?.startsWith(id ? '工程 ·' : '默认分组 ·')))!;
  const tick = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); };
  h.render(); h.commitLayout();
  name('g').props.onClick({ detail: 1 });
  assert.deepEqual(selected, ['g']);
  assert.equal(actions.length, 1);
  assert.equal(actions[0][0], 'group.update');
  assert.equal(actions[0][1].collapsed, true);
  assert.equal(timers.size, 0, '单击不设置等待定时器');
  tick();
  assert.equal(actions.length, 1);
  selected.length = actions.length = 0;
  name('g').props.onClick({ detail: 1 });
  props.snapshot.groups[0]!.collapsed = true;
  name('g').props.onClick({ detail: 2 });
  assert.equal(name('g').props.onDoubleClick, undefined);
  tick();
  assert.deepEqual(edited, []);
  assert.deepEqual(selected, ['g', 'g']);
  assert.equal(actions.length, 2);
  assert.equal(actions[0][1].collapsed, true);
  assert.equal(actions[1][1].collapsed, false);
  selected.length = actions.length = 0;
  name('').props.onClick({ detail: 0 });
  assert.equal(selected.at(-1), '');
  assert.equal(actions.at(-1)[1].id, '');
  assert.equal(actions.at(-1)[1].collapsed, true);
  const all = h.render().find(n => n.type === 'button' && n.props['aria-pressed'] === true)!;
  all.props.onClick({ detail: 0 });
  assert.equal(selected.at(-1), undefined);
  assert.equal(actions.length, 1, '全部订阅只筛选');
});

test('RSS分组整行点击覆盖箭头数量和空白，名称只切换一次，菜单编辑拖拽不误触', async () => {
  const actions: any[] = [], selected: string[] = [];
  const props: any = { snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup(id: string) { selected.push(id); }, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {},
    onAction(_method: string, input: any) { actions.push(input); props.snapshot.groups[0].collapsed = input.collapsed; } };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props);
  const row = () => h.render().find(n => n.props.className === 'rss-nav-row rss-group-heading' && n.props['data-rss-id'] === 'g')!;
  const event = (excluded = false) => ({ target: { closest() { return excluded ? {} : null; } } });
  for (const area of ['箭头', '数量', '空白']) {
    row().props.onClick(event());
    assert.equal(actions.length, selected.length, `${area}每次只执行一次`);
  }
  assert.deepEqual(actions.map(value => value.collapsed), [true, false, true]);
  const name = h.render().find(n => n.props['data-rss-group-select'] === 'g')!;
  name.props.onClick(); row().props.onClick(event(true));
  assert.equal(actions.length, 4, '名称按钮的冒泡不重复切换');
  row().props.onClick(event(true));
  assert.equal(actions.length, 4, '独立控件不折叠');
  props.draft = { id: 'g', value: '草稿', error: '' };
  row().props.onClick(event());
  assert.equal(actions.length, 4, '编辑期间整行不折叠');
  props.draft = undefined;
  row().props.onDragStart({ stopPropagation() {}, dataTransfer: { setData() {} } });
  row().props.onClick(event());
  assert.equal(actions.length, 4, '拖拽期间不折叠');
  row().props.onDragEnd();
  row().props.onClick(event());
  assert.equal(actions.length, 5);
});

test('RSS订阅名称无双击改名，F2保留原位编辑及Enter失焦保存去重', async () => {
  const writes: any[] = [];
  let resolve!: () => void;
  const feed = { id: 'f', name: '原名称', revision: 7, enabled: true };
  const h = await harness('src/client/RssPanel.tsx', 'RssFeedName', {
    feed, selected: false, onFeed() {},
    onRename(value: any, name: string) { writes.push({ value, name }); return new Promise<void>(r => { resolve = r; }); },
  });
  const label = () => h.render().find(n => n.type === 'strong')!;
  const input = () => h.render().find(n => n.type === 'input')!;
  assert.equal(label().props.onDoubleClick, undefined);
  assert.equal(label().props.title, undefined);
  h.render().find(n => n.type === 'button')!.props.onKeyDown({ key: 'F2', nativeEvent: {}, preventDefault() {} });
  assert.equal(input().props.value, '原名称');
  input().props.onChange({ target: { value: '  新名称  ' } });
  input().props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault() {}, stopPropagation() {} });
  assert.equal(writes.length, 0);
  input().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
  input().props.onBlur();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].name, '新名称');
  assert.equal(writes[0].value.revision, 7);
  resolve(); await flush();
  assert.equal(h.render().some(n => n.type === 'input'), false);
});

test('RSS订阅原位改名拒绝空白，失败保留草稿，Escape取消且失焦不提交', async () => {
  const writes: string[] = [];
  const h = await harness('src/client/RssPanel.tsx', 'RssFeedName', {
    feed: { id: 'f', name: '原名称', revision: 1, enabled: true }, selected: false, onFeed() {},
    async onRename(_feed: any, name: string) { writes.push(name); throw new Error('保存失败'); },
  });
  const input = () => h.render().find(n => n.type === 'input')!;
  h.render().find(n => n.type === 'button')!.props.onKeyDown({ key: 'F2', nativeEvent: {}, preventDefault() {} });
  input().props.onChange({ target: { value: '   ' } }); input().props.onBlur(); await flush();
  assert.equal(writes.length, 0);
  assert.equal(input().props['aria-invalid'], true);
  input().props.onChange({ target: { value: '新名称' } }); input().props.onBlur(); await flush();
  assert.deepEqual(writes, ['新名称']);
  assert.equal(input().props.value, '新名称');
  assert.equal(input().props['aria-invalid'], true);
  const stale = input();
  stale.props.onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
  stale.props.onBlur(); await flush();
  assert.equal(h.render().some(n => n.type === 'input'), false);
  assert.equal(writes.length, 1);
});

test('RSS订阅原位改名仅写名称与编辑时的revision', async () => {
  const snapshot = { revision: 1, articles: [], groups: [], recommendations: [], refreshing: [], summary: {},
    feeds: [{ id: 'f', name: '原名称', revision: 7, groupId: '', enabled: false, trusted: true, url: 'https://test.invalid/rss' }] };
  const writes: any[] = [];
  const api = { async call(command: any) {
    if (command.method === 'feed.update') { writes.push(command.input); return { ...snapshot.feeds[0], name: command.input.name }; }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  await nav.onRenameFeed(snapshot.feeds[0], '新名称');
  assert.equal(JSON.stringify(writes), JSON.stringify([{ id: 'f', revision: 7, name: '新名称' }]));
});

test('RSS名称键盘立即操作，拖拽与编辑不产生额外折叠或迟到单击', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const actions: any[] = [], edited: string[] = [];
  const props: any = { snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup() {}, onAction(...args: any[]) { actions.push(args); }, onEdit(id: string) { edited.push(id); },
    onFeed() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {} };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props, {
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); }, effects: true,
  });
  const name = () => h.render().find(n => n.type === 'button' && (n.props['data-rss-group-select'] === 'g' || n.props.title?.startsWith('工程 ·')))!;
  const tick = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); };
  h.render(); h.commitLayout();
  name().props.onClick({ detail: 1 });
  h.render().find(n => n.props['data-rss-drag'] === 'group')!.props.onDragStart({
    stopPropagation() {}, dataTransfer: { setData() {} },
  });
  tick(); assert.equal(actions.length, 1, '拖拽不产生额外折叠');
  name().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(actions.at(-1)[1].collapsed, true);
  props.snapshot.groups[0].collapsed = true;
  name().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(actions.at(-1)[1].collapsed, false);
  props.snapshot.groups[0].collapsed = false;
  const before = actions.length;
  name().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(actions.length, before, '同状态不重复保存');
  name().props.onKeyDown({ key: 'F2', preventDefault() {} });
  tick(); assert.deepEqual(edited, ['g']); assert.equal(actions.length, before);
  props.draft = { id: 'g', value: '工程', error: '' };
  h.render(); h.commitLayout(); tick(); assert.equal(actions.length, before);
  props.draft = undefined;
  props.snapshot = { ...props.snapshot, groups: [] };
  h.render(); h.commitLayout(); tick(); assert.equal(actions.length, before);
  h.unmount(); tick(); assert.equal(actions.length, before);
  assert.equal(timers.size, 0);
});

test('RSS折叠先更新本地，后台串行保存同组最新值，旧快照不覆盖待保存状态', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }] };
  const writes: any[] = [], pending: Array<(value: any) => void> = [];
  const api = { async call(command: any) {
    if (command.method === 'group.update') {
      writes.push(command.input);
      return new Promise(resolve => pending.push(value => {
        snapshot.groups[0]!.collapsed = command.input.collapsed; resolve(value);
      }));
    }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  nav().onGroup('g');
  nav().onAction('group.update', { id: 'g', collapsed: true });
  assert.equal(nav().groupId, 'g');
  assert.equal(nav().snapshot.groups[0].collapsed, true, '后台未响应时立即折叠');
  assert.equal(writes.length, 1);
  h.seedPanelSnapshot(0, api, 'rss', { ...snapshot, revision: 2 });
  assert.equal(nav().snapshot.groups[0].collapsed, true, '旧快照不覆盖本地意图');
  nav().onEdit('g');
  assert.equal(nav().draft.id, 'g', '后台折叠保存不阻止改名');
  nav().onFinish(true);
  nav().onAction('group.update', { id: 'g', collapsed: false });
  assert.equal(nav().snapshot.groups[0].collapsed, false);
  assert.equal(writes.length, 1, '同组请求串行');
  pending.shift()!({ id: 'g', collapsed: true }); await flush();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].collapsed, false);
  assert.equal(nav().snapshot.groups[0].collapsed, false, '较旧成功不覆盖新意图');
  pending.shift()!({ id: 'g', collapsed: false }); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false);
});

test('RSS折叠保存失败恢复最后成功值，较旧失败不回滚较新意图', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }] };
  const writes: any[] = [], pending: Array<{ resolve(value: any): void; reject(error: Error): void }> = [];
  const notices: any[] = [];
  const api = { async call(command: any) {
    if (command.method === 'group.update') {
      writes.push(command.input);
      return new Promise((resolve, reject) => pending.push({
        resolve(value) { snapshot.groups[0]!.collapsed = command.input.collapsed; resolve(value); }, reject,
      }));
    }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {}, notify(...args: any[]) { notices.push(args); } });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  nav().onAction('group.update', { id: 'g', collapsed: true });
  pending.shift()!.reject(new Error('保存失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false, '首次失败回滚');
  assert.equal(notices.length, 1);
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'g', collapsed: false });
  pending.shift()!.reject(new Error('旧请求失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false);
  assert.equal(notices.length, 1, '较旧失败不打断较新意图');
  assert.equal(writes.at(-1).collapsed, false);
  pending.shift()!.resolve({ id: 'g', collapsed: false }); await flush();
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'g', collapsed: false });
  pending.shift()!.resolve({ id: 'g', collapsed: true }); await flush();
  pending.shift()!.reject(new Error('最终保存失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, true, '失败恢复最后已保存值');
  assert.equal(notices.length, 2);
});

test('RSS多个分组后台保存互不覆盖，保存前的迟到读取被丢弃', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }, { id: 'h', name: '资讯', collapsed: false }] };
  const reads: Array<(value: any) => void> = [];
  const pending = new Map<string, (value: any) => void>();
  const api = { subscribe() { return () => {}; }, async call(command: any) {
    if (command.method === 'group.update') return new Promise(resolve => pending.set(command.input.id, resolve));
    return new Promise(resolve => { reads.push(resolve); });
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
  });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  h.render(); h.commitLayout();
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'h', collapsed: true });
  nav().onAction('group.update', { id: '', collapsed: true });
  assert.equal(nav().snapshot.ungroupedCollapsed, true);
  h.seedPanelSnapshot(0, api, 'rss', { ...snapshot, groups: snapshot.groups.map(g => ({ ...g, name: g.id === 'g' ? '最新名称' : g.name })) });
  nav();
  pending.get('h')!({ id: 'h', collapsed: true }); await flush();
  pending.get('')!({ id: '', collapsed: true }); await flush();
  pending.get('g')!({ id: 'g', collapsed: true }); await flush();
  reads[0]!(snapshot); await flush();
  assert.deepEqual(nav().snapshot.groups.map((g: any) => g.collapsed), [true, true]);
  assert.equal(nav().snapshot.groups[0].name, '最新名称', '折叠响应不覆盖名称');
  assert.equal(nav().snapshot.ungroupedCollapsed, true);
  assert.ok(reads.length > 1, '后台补读其他并发变更');
  reads.at(-1)!({ ...snapshot, ungroupedCollapsed: true, groups: snapshot.groups.map(g => ({ ...g, name: g.id === 'g' ? '后台改名' : g.name, collapsed: true })) });
  await flush();
  assert.equal(nav().snapshot.groups[0].name, '后台改名', '被旧读取丢弃的改名仍由后台补读恢复');
  h.unmount();
});

test('RSS失焦保存期间保留下一分组重命名请求，失败仍保留原草稿', async () => {
  for (const failed of [false, true]) {
    const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
      groups: [{ id: 'g', name: '原分组' }, { id: 'h', name: '目标分组' }] };
    const calls: any[] = [];
    let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
    const api = { async call(command: any) {
      calls.push(command);
      if (command.method === 'group.update') return new Promise((yes, no) => { resolve = yes; reject = no; });
      return snapshot;
    } };
    const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
    h.seedPanelSnapshot(0, api, 'rss', snapshot);
    const navigation = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
    navigation().onEdit('g');
    navigation().onDraft('修改名称');
    navigation().onFinish();
    navigation().onEdit('h');
    assert.equal(navigation().draft.id, 'g', '等待旧分组保存完成');
    assert.equal(calls.filter(call => call.method === 'group.update').length, 1, '不重复提交失焦保存');
    if (failed) reject(new Error('保存失败'));
    else resolve({});
    await flush();
    assert.equal(navigation().draft.id, failed ? 'g' : 'h');
    assert.equal(navigation().draft.value, failed ? '修改名称' : '目标分组');
    if (failed) assert.ok(navigation().draft.error);
  }
});

test('RSS添加和导入默认系统分组，编辑及未保存草稿保留用户分组', async () => {
  const remembered = { groupId: 'g', drafts: {}, importText: '', importGroup: 'g' };
  const props: any = { api: {}, snapshot: { groups: [{ id: 'g', name: '工程' }], feeds: [] },
    detail: { kind: 'create' }, remembered, busy: false, onMode() {}, onSave() {}, onCancel() {}, onRead() {}, onAction() {} };
  const groupValue = async (extra: any) => {
    const h = await harness('src/client/RssPanel.tsx', 'RssEditor', { ...props, ...extra });
    return h.render().find(n => n.props.label === (extra.detail?.kind === 'import' ? '导入默认分组' : '订阅分组'))!.props.value;
  };
  assert.equal(await groupValue({}), '');
  assert.equal(await groupValue({ detail: { kind: 'import' } }), '');
  assert.equal(await groupValue({ detail: { kind: 'edit', id: 'f' }, source: { id: 'f', groupId: 'g' } }), 'g');
  assert.equal(await groupValue({ remembered: { ...remembered, drafts: { create: { name: '草稿', url: '', groupId: 'g' } } } }), 'g');
  assert.equal(await groupValue({ detail: { kind: 'import' }, remembered: { ...remembered, importText: '<opml/>', importGroup: 'g' } }), 'g');
});

test('推荐订阅添加不沿用当前浏览分组，也不沿用上一推荐草稿', async () => {
  const api = {}, memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: 'g', search: '', scroll: 0 };
  const snapshot = { revision: 1, feeds: [], groups: [{ id: 'g', name: '工程' }], articles: [], refreshing: [], summary: {},
    recommendations: [{ id: 'a', name: '推荐甲', url: 'https://news.org/a', description: '', attribution: '' },
      { id: 'b', name: '推荐乙', url: 'https://news.org/b', description: '', attribution: '' }] };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, onClose() {}, notify() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  assert.ok(h.render().some(n => n.props.children === '推荐订阅'));
  h.render().find(n => n.props.value?.id === 'a')!.props.onAdd();
  let editor = h.render().find(n => n.type?.name === 'RssEditor')!;
  assert.equal(editor.props.remembered.drafts.create.groupId, '');
  editor.props.remembered.drafts.create.groupId = 'g';
  h.render().find(n => n.props.value?.id === 'b')!.props.onAdd();
  editor = h.render().find(n => n.type?.name === 'RssEditor')!;
  assert.equal(editor.props.remembered.drafts.create.groupId, '');
  assert.equal(editor.props.remembered.drafts.create.url, 'https://news.org/b');
});

test('推荐添加单栏，普通添加保留方式导航', async () => {
  const props = { api: {}, snapshot: { groups: [], feeds: [] }, remembered: { drafts: {}, importText: '', importGroup: '' },
    busy: false, onMode() {}, onSave() {}, onCancel() {}, onRead() {}, onAction() {} };
  for (const recommendation of [true, false]) {
    const h = await harness('src/client/RssPanel.tsx', 'RssEditor', { ...props, detail: { kind: 'create', recommendation } });
    const tree = h.render();
    assert.equal(tree.some(n => n.props?.className === 'integration-detail-nav'), !recommendation);
    assert.equal(tree.find(n => n.props?.className === 'integration-detail-layout').props['data-single'], recommendation ? 'true' : 'false');
    if (recommendation) assert.ok(!tree.some(n => n.props?.role === 'tabpanel'));
  }
});

test('添加订阅定位我的订阅并单源刷新，刷新失败仍保留新增来源', async () => {
  const calls: any[] = [], memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: '*', search: '旧搜索', scroll: 90 };
  const feed = { id: 'new', name: '新增来源', url: 'https://news.org/feed', groupId: 'g', enabled: true };
  let snapshot = { revision: 1, feeds: [] as any[], groups: [{ id: 'g', name: '工程' }], articles: [], refreshing: [], summary: {},
    recommendations: [{ id: 'r', name: '旧搜索', url: feed.url, description: '', attribution: '' }] };
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'feed.create') { snapshot = { ...snapshot, feeds: [feed] }; return feed; }
    if (command.method === 'refresh') throw new Error('来源暂时不可用');
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, recentDays: 7, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.props?.children === '推荐订阅' && n.props?.onClick)!.props.onClick();
  h.render().find(n => n.props?.value?.id === 'r')!.props.onAdd();
  await h.render().find(n => n.type?.name === 'RssEditor')!.props.onSave('feed.create', feed);
  await flush();
  const tree = h.render(), list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.ok(list);
  assert.equal(list.props.query.feedId, 'new');
  assert.equal(list.props.query.groupId, 'g');
  assert.equal(list.props.query.query, '');
  assert.equal(list.props.recentDays, undefined, '统计时间范围只作用于统计卡，不裁剪订阅列表');
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'));
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c => c.method === 'refresh').input)), { feedId: 'new' });
  assert.equal(list.props.snapshot.feeds[0].id, 'new');
});

test('编辑订阅保存后回到订阅列表，不进入该来源的文章详情', async () => {
  const feed = { id: 'f', name: '来源', url: 'https://test.invalid/rss', groupId: 'g', revision: 3, enabled: true };
  const snapshot = { revision: 1, feeds: [feed], groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], refreshing: [], summary: {}, recommendations: [] };
  const writes: any[] = [];
  const api = { call: async (command: any) => {
    if (command.method === 'feed.update') { writes.push(command.input); return { ...feed, name: command.input.name }; }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.type?.name === 'RssNavigation')!.props.onFeed('f');
  h.render().find(n => n.props?.label === '来源的订阅操作')!.props.items
    .find((item: any) => item.label === '编辑订阅').action();
  await h.render().find(n => n.type?.name === 'RssEditor')!.props.onSave('feed.update', { id: 'f', revision: 3, name: '新名字' });
  await flush();
  const tree = h.render();
  assert.equal(JSON.stringify(writes), JSON.stringify([{ id: 'f', revision: 3, name: '新名字' }]));
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'), '保存后关闭编辑面板');
  const list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.equal(list.props.query.feedId, '', '回到订阅列表而不是该来源的文章详情');
  assert.equal(tree.some(n => n.props?.children === '最近文章'), false, '不进入来源详情');
});

test('编辑订阅点取消同样回到订阅列表，不进入该来源的文章详情', async () => {
  const feed = { id: 'f', name: '来源', url: 'https://test.invalid/rss', groupId: 'g', revision: 3, enabled: true };
  const snapshot = { revision: 1, feeds: [feed], groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], refreshing: [], summary: {}, recommendations: [] };
  const api = { call: async () => snapshot };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.type?.name === 'RssNavigation')!.props.onFeed('f');
  h.render().find(n => n.props?.label === '来源的订阅操作')!.props.items
    .find((item: any) => item.label === '编辑订阅').action();
  h.render().find(n => n.type?.name === 'RssEditor')!.props.onCancel();
  await flush();
  const tree = h.render();
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'), '取消后关闭编辑面板');
  const list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.equal(list.props.query.feedId, '', '取消也回到订阅列表');
  assert.equal(tree.some(n => n.props?.children === '最近文章'), false, '不进入来源详情');
});
