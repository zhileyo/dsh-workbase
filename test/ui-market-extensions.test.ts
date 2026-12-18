import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../src/shared/model.js';
import { nodes, flush, harness, fixture } from './ui-harness.js';

test('市场滚动接近底部续页只发送一次，搜索切换丢弃迟到分页响应', async () => {
  const snapshot = { skills: [], sources: [], summary: {}, marketSources: [],
    market: [{ id: 'old', name: 'Old', description: '说明', body: '' }],
    marketPage: { query: '', token: 'first', hasMore: true } };
  const calls: any[] = [];
  let resolve!: (value: unknown) => void;
  const api = { call: async (command: any) => { calls.push(command); return new Promise(done => { resolve = done; }); } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {},
    memory: { extensions: { skills: { tab: 'market' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  const list = () => h.render().find(n => n.props?.['aria-label'] === '技能记录');
  list().ref.current = { scrollHeight: 1000, clientHeight: 500, scrollTop: 0 };
  list().props.onScroll();
  assert.equal(calls.length, 0);
  list().ref.current.scrollTop = 400;
  list().props.onScroll(); list().props.onScroll();
  assert.equal(calls.length, 1, '同步锁阻止重复续页');
  assert.equal(calls[0].input.pageToken, 'first');
  h.render().find(n => n.props?.['aria-label'] === '搜索技能名称或说明').props.onChange({ target: { value: 'react' } });
  h.render();
  resolve({ ...snapshot, market: [{ id: 'late', name: 'React late', description: '旧页', body: '' }] });
  await flush();
  assert.ok(!h.render().some(n => n.props?.['data-i-row'] === 'late'));
});

test('技能市场搜索立即筛选远端目录卡片，清空恢复列表，等待结果显示搜索状态', async () => {
  const snapshot = { skills: [], sources: [], summary: {}, marketSources: [],
    market: [
      { id: 'react', name: 'React', description: '组件开发', body: '', catalog: { kind: 'clawhub', slug: 'react', owner: 'author' } },
      { id: 'python', name: 'Python', description: '数据分析', body: '', catalog: { kind: 'clawhub', slug: 'python', owner: 'author' } },
    ],
  };
  const api = { call: async () => snapshot };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {},
    memory: { extensions: { skills: { tab: 'market' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  const search = () => h.render().find(n => n.props?.['aria-label'] === '搜索技能名称或说明');
  search().props.onChange({ target: { value: 'Ｒｅａｃｔ' } });
  let rows = h.render().filter(n => n.props?.['data-i-row']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.props['data-i-row'], 'react');
  search().props.onChange({ target: { value: '' } });
  assert.equal(h.render().filter(n => n.props?.['data-i-row']).length, 2);
  search().props.onChange({ target: { value: '不存在' } });
  h.seedState(25, true);
  assert.ok(h.render().some(n => n.props?.children === '正在搜索技能'));
});

test('市场来源仅提供内置开关，失败保留原值，成功即时保存', async () => {
  const source = { id: 'source', name: 'SkillHub', url: 'https://api.skillhub.cn/api/skills', enabled: true, issue: '请求失败' };
  const snapshot = { skills: [], sources: [], market: [], marketSources: [source], summary: {} };
  const calls: any[] = [];
  let denied = true;
  const api = { call: async (command: any) => {
    calls.push(command);
    if (denied) throw new Error('拒绝写入');
    return { ...snapshot, marketSources: [{ ...source, enabled: false }] };
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', {
    api, projects: [], onClose() {}, memory: { extensions: { skills: { tab: 'market' } }, save() {} },
  });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  let tree = h.render();
  assert.equal(tree.filter(n => n.props?.className === 'integration-status-line').length, 0);
  assert.equal(tree.filter(n => n.props?.className === 'integration-form-error').length, 1);
  const entry = tree.find(n => n.props?.label === '市场来源');
  assert.equal(entry.props.outlined, true);
  entry.props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.props?.['aria-label'] === '市场来源' && n.type === 'section'));
  assert.equal(tree.some(n => n.props?.label === `删除 ${source.name}` || n.props?.['aria-label'] === '目录地址'), false);
  let toggle = tree.find(n => n.props?.role === 'switch');
  await toggle.props.onChange({ target: { checked: false } }); await flush();
  tree = h.render();
  assert.equal(tree.find(n => n.props?.role === 'switch').props.checked, true, '失败保留原值');
  denied = false;
  toggle = tree.find(n => n.props?.role === 'switch');
  await toggle.props.onChange({ target: { checked: false } }); await flush();
  assert.equal(h.render().find(n => n.props?.role === 'switch').props.checked, false);
  assert.equal(calls.at(-1).method, 'market.source.toggle');
  assert.equal(calls.at(-1).input.id, source.id);
  assert.equal(calls.at(-1).input.enabled, false);
});

test('C06：技能详情迟到时保留编辑模式及未修改或已修改的草稿', async () => {
  for (const changed of [false, true]) {
    let resolve!: (value: any) => void;
    const row = { id: 's', name: 'sample', description: '说明', body: '原正文', scope: 'global', projectIds: [],
      sourceId: 'global', files: [], enabled: true, owner: 'workbase', version: 1 };
    const api = { call: () => new Promise(r => { resolve = r; }) };
    const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(3, api, 'skills', { skills: [row], sources: [], market: [], marketSources: [], summary: {} });
    h.render().find(n => n.type === 'button' && n.props.title === 'sample')!.props.onClick();
    h.render().find(n => n.type === 'button' && n.props.children?.includes?.('编辑技能'))!.props.onClick();
    if (changed) h.render().find(n => n.props['aria-label'] === '技能正文')!.props.onChange({ target: { value: '编辑草稿' } });
    resolve({ ...row, body: '迟到正文', version: 2 }); await flush();
    assert.match(h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.title, /编辑技能/);
    assert.equal(h.render().find(n => n.props['aria-label'] === '技能正文')!.props.value, changed ? '编辑草稿' : '原正文');
  }
});

test('市场卡片显示安装与真实连接状态，删除记录后恢复操作', async () => {
  const api = {};
  const skill = { id: 's', name: '技能', owner: 'workbase', enabled: true, effective: 'effective' };
  const skills = { skills: [skill], sources: [], marketSources: [], market: [{ id: 'market-s', name: '技能', description: '' }] };
  const sh = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {} });
  sh.seedPanelSnapshot(3, api, 'skills', skills); sh.seedState(0, 'market');
  assert.ok(sh.render().some(n => n.type === 'button' && n.props.children === '已安装'));
  sh.seedPanelSnapshot(3, api, 'skills', { ...skills, skills: [{ ...skill, deletedAt: 1 }] });
  assert.ok(sh.render().some(n => n.type === 'button' && n.props.children === '安装'));
  const candidate = { id: 'market-m', name: '服务', config: { transport: 'http', url: 'https://example.org/mcp' } };
  const mh = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], onClose() {} });
  mh.seedState(0, 'catalog'); mh.seedState(10, [candidate]);
  for (const [state, label] of [['connected', '已连接'], ['connecting', '连接中'], ['error', '连接失败']]) {
    mh.seedPanelSnapshot(3, api, 'mcp', { connections: [{ id: 'm', name: '改名服务', transport: 'http', url: candidate.config.url, state }],
      sources: [], foreign: [], capabilities: {}, defaults: {} });
    assert.ok(mh.render().some(n => n.type === 'button' && n.props.children === label));
  }
  mh.seedPanelSnapshot(3, api, 'mcp', { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} });
  assert.ok(mh.render().some(n => n.type === 'button' && n.props.children === '连接'));
});

test('技能创建拦截非法名称并明确提示，改成合法名称后按原范围提交', async () => {
  const { project } = fixture();
  const calls: any[] = [];
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const api = { call: async (command: any) => {
    calls.push(command);
    return command.method === 'save' ? { message: '已保存', effective: 'effective' } : snapshot;
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [project], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  const field = (label: string) => h.render().find(n => n.props?.['aria-label'] === label && ['input', 'textarea'].includes(n.type))!;
  const change = (label: string, value: string) => field(label).props.onChange({ target: { value } });
  const scope = () => h.render().find(n => n.type?.name === 'SkillScopePicker')!;
  const button = () => h.render().find(n => n.type === 'button' && n.props.className === 'primary' && n.props.children === '创建技能')!;
  change('简短说明', '测试技能'); change('技能正文', '# 正文');
  scope().props.onChange(['p']);
  let focused = 0;
  for (const name of ['../test', 'a/b', 'a\\b', 'test:', 'a\u0000b', 'con', 'test.']) {
    change('技能名称', name);
    assert.equal(button().props.disabled, true);
    assert.equal(field('技能名称').props['aria-invalid'], true);
    const help = h.render().find(n => n.props?.id === field('技能名称').props['aria-describedby'])!;
    assert.equal(help.props.role, 'alert');
    assert.match(help.props.children, /路径分隔符、控制字符或系统保留名称/);
    field('技能名称').ref.current = { focus() { focused++; } };
    h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
    await flush();
    assert.equal(calls.length, 0, 'Enter提交也不能将非法名称发给后端');
  }
  assert.equal(focused, 7);
  change('技能名称', '团队 Code Review');
  assert.equal(button().props.disabled, false);
  assert.equal(field('技能名称').props['aria-invalid'], undefined);
  button().props.onClick(); await flush();
  const command = calls.find(command => command.method === 'save');
  assert.ok(command);
  assert.equal(command.input.name, '团队 Code Review');
  assert.equal(command.input.scope, 'project');
  assert.deepEqual(Array.from(command.input.projectIds), ['p']);
  assert.equal(command.input.sourceId, 'project');
});

test('市场技能等待真实详情，加载后按市场身份提交并保留项目选择', async () => {
  const { project } = fixture(), calls: any[] = [];
  const candidate = { id: 'candidate', marketSourceId: 'market', name: '目录名', description: '摘要', body: '',
    catalog: { kind: 'skillsh', source: 'owner/repo', skillId: 'test-skill' } };
  const snapshot = { skills: [], sources: [], market: [candidate], marketSources: [], summary: {} };
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'market.detail') return pending;
    if (command.method === 'market.install') {
      const skill = { ...command.input, id: 'installed', owner: 'workbase', enabled: true, effective: 'effective' };
      Object.assign(snapshot, { skills: [skill] });
      return { skill, saved: true, message: '已保存', effective: 'effective' };
    }
    return snapshot;
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [project], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能市场')!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '安装')!.props.onClick();
  const button = () => h.render().find(n => n.type === 'button' && n.props.children === '添加技能' && n.props.onClick)!;
  const field = (label: string) => h.render().find(n => n.props?.['aria-label'] === label && ['input', 'textarea'].includes(n.type))!;
  assert.equal(button().props.disabled, true);
  assert.equal(field('技能名称').props['aria-invalid'], undefined);
  assert.ok(!h.render().some(n => n.props?.role === 'alert'), '首次打开和加载期间不显示空错误或名称红字');
  assert.ok(h.render().some(n => n.type === 'form' && n.props.className === 'skill-market-form'));
  assert.equal(calls[0]?.method, 'market.detail');
  resolve({ ...candidate, name: '代码审查', description: '完整说明', body: '# 真实正文', files: ['SKILL.md', 'help.txt'] });
  await flush();
  assert.equal(field('技能名称').props.value, '代码审查');
  assert.equal(field('技能正文').props.value, '# 真实正文');
  h.render().find(n => n.type?.name === 'SkillScopePicker')!.props.onChange(['p']);
  button().props.onClick(); await flush();
  const installed = calls.find(c => c.method === 'market.install');
  assert.equal(installed.input.marketId, candidate.id);
  assert.equal(installed.input.name, '代码审查');
  assert.deepEqual(Array.from(installed.input.projectIds), ['p']);
  assert.ok(h.render().some(n => n.type === 'button' && n.props.children === '已安装'), '名称与目录摘要不同仍匹配安装回执');
  Object.assign(snapshot, { skills: [] });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  assert.ok(h.render().some(n => n.type === 'button' && n.props.children === '安装'));
});

test('市场技能详情返回后，迟到响应不覆盖新的创建草稿', async () => {
  const candidate = { id: 'candidate', marketSourceId: 'market', name: '目录名', description: '摘要', body: '' };
  const snapshot = { skills: [], sources: [], market: [candidate], marketSources: [], summary: {} };
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  const api = { call: async (command: any) => command.method === 'market.detail' ? pending : snapshot };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能市场')!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '安装')!.props.onClick();
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  resolve({ ...candidate, name: 'late-skill', body: '迟到正文' }); await flush();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '技能名称')!.props.value, '');
});

test('离开仍在搜索的技能市场后，目录来源的刷新可操作', async () => {
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const api = {}, h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.seedState(25, true);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能来源')!.props.onClick();
  const refresh = h.render().find(n => n.type?.name === 'IconButton' && n.props.label === '重新扫描')!;
  assert.equal(refresh.props.disabled, false);
});

test('连接器市场替代旧来源页签，详情保留添加且保存失败保留草稿', async () => {
  let denied = true;
  const source = { id: 'source', name: '自定义目录', url: 'https://example.org/mcp', enabled: true };
  let snapshot = { connections: [], sources: [source], foreign: [], capabilities: {}, defaults: {} };
  const calls: any[] = [];
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'sourceSave') {
      if (denied) throw new Error('拒绝写入');
      snapshot = { ...snapshot, sources: [...snapshot.sources, { ...command.input, id: 'new' }] };
    }
    return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'marketSources', search: '保留搜索' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  let tree = h.render();
  assert.deepEqual(tree.filter(n => n.props?.role === 'tab').map(n => n.props.children), ['我的连接', '连接器市场']);
  assert.equal(tree.find(n => n.props?.role === 'tab' && n.props.children === '连接器市场').props['aria-selected'], true);
  assert.equal(tree.find(n => n.props?.['aria-label'] === '搜索连接器市场').props.value, '保留搜索');
  for (const label of ['市场来源', '加载市场'])
    assert.equal(tree.find(n => n.props?.label === label).props.outlined, true);
  tree.find(n => n.props?.label === '市场来源').props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.type === 'section' && n.props?.['aria-label'] === '市场来源'));
  const sourcesDetail = tree.find(n => n.type?.name === 'ModalFlow').props.detail;
  assert.equal(sourcesDetail.props.title, '市场来源');
  assert.ok(tree.some(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form'));
  const addSource = tree.find(n => n.type === 'button' && n.props.form === 'integration-mcp-source-form');
  assert.ok(addSource, '底部按钮关联来源表单，仍支持原生提交');
  assert.equal(addSource.props.disabled, true);
  assert.ok(!tree.some(n => typeof n.props?.children === 'string' && n.props.children.startsWith('支持官方连接器注册表')));
  tree.find(n => n.props?.['aria-label'] === '来源名称').props.onChange({ target: { value: '新目录' } });
  tree.find(n => n.props?.['aria-label'] === '目录地址').props.onChange({ target: { value: 'https://example.org/new' } });
  h.render().find(n => n.type?.name === 'Menu' && n.props.label === '来源操作').props.items[0].action();
  h.render().find(n => n.type?.name === 'ModalFlow').props.detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称').props.value, '新目录', '取消移除不覆盖添加草稿');
  h.render().find(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form').props.onSubmit({ preventDefault() {} });
  await flush();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称').props.value, '新目录');
  denied = false;
  h.render().find(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form').props.onSubmit({ preventDefault() {} });
  await flush();
  tree = h.render();
  assert.equal(calls.filter(c => c.method === 'sourceSave').length, 2);
  assert.equal(calls.find(c => c.method === 'sourceSave').input.id, undefined, '添加不复用被移除来源的身份');
  assert.ok(tree.some(n => n.type === 'section' && n.props?.['aria-label'] === '市场来源'));
  assert.ok(tree.some(n => n.props?.title === '新目录'));
  assert.equal(tree.find(n => n.type?.name === 'ModalFlow').props.detail.props.title, '市场来源');
  assert.equal(tree.find(n => n.props?.['aria-label'] === '来源名称').props.value, '');
  assert.equal(tree.find(n => n.props?.['aria-label'] === '目录地址').props.value, '');
  tree.find(n => n.type?.name === 'ModalFlow').props.detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '搜索连接器市场').props.value, '保留搜索');
});

test('连接器市场失败回执显示来源和原因，保留上次成功目录的连接入口', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const snapshot = { connections: [], sources: [
    { id: 'community', name: '社区目录', url: 'https://example.org/catalog', enabled: true },
  ], foreign: [], capabilities: {}, defaults: {} };
  const candidate = { id: 'docs', sourceId: 'community', name: '文档服务', description: '检索文档',
    config: { transport: 'http', url: 'https://example.org/mcp' } };
  const api = { call: async (command: any) => command.method === 'market' ? {
    candidates: [candidate], errors: [{ sourceId: 'community', reason: '市场目录 HTTP 503', cached: true,
      message: '市场刷新失败：市场目录 HTTP 503；当前显示上次成功加载的目录。' }],
  } : snapshot };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'catalog' } }, save() {} } }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render(); h.commitLayout();
  for (const [id, callback] of timers) { timers.delete(id); callback(); }
  await flush();
  const tree = h.render();
  assert.ok(tree.some(n => n.type === 'button' && n.props.children === '文档服务'));
  assert.ok(tree.some(n => n.type === 'button' && n.props.children === '连接'));
  const status = tree.find(n => n.props.role === 'status' && n.props.className === 'integration-help')!;
  assert.match(status.props.children, /社区目录/);
  assert.match(status.props.children, /HTTP 503/);
  assert.match(status.props.children, /上次成功加载/);
  assert.equal(tree.find(n => n.props.label === '加载市场')!.props.disabled, false);
  h.unmount();
});

test('连接器市场先显示本地目录再后台更新，迟到本地读取不能覆盖新目录', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0, localCalls = 0, remoteCalls = 0;
  let resolveRemote!: (value: unknown) => void, resolveLocal!: (value: unknown) => void;
  const snapshot = { connections: [], sources: [
    { id: 'community', name: '社区目录', url: 'https://example.org/catalog', enabled: true },
  ], foreign: [], capabilities: {}, defaults: {} };
  const result = (name: string) => ({ candidates: [{ id: name, sourceId: 'community', name, description: '',
    config: { transport: 'http', url: 'https://example.org/mcp' } }], errors: [] });
  const api = { call: async (command: any) => {
    if (command.method === 'market.cached') return ++localCalls === 1 ? result('本地目录')
      : new Promise(resolve => { resolveLocal = resolve; });
    if (command.method === 'market') return ++remoteCalls === 1
      ? new Promise(resolve => { resolveRemote = resolve; }) : result('最新目录');
    return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'catalog' } }, save() {} } }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  const has = (name: string) => h.render().some(n => n.type === 'button' && n.props.children === name);
  const tick = () => { for (const [id, callback] of timers) { timers.delete(id); callback(); } };
  h.render(); h.commitLayout(); await flush();
  assert.equal(remoteCalls, 0);
  assert.equal(has('本地目录'), true, '远端还未开始或返回时本地卡片已经可读');
  tick(); await flush();
  assert.equal(has('本地目录'), true, '后台请求过程中保留本地卡片');
  resolveRemote(result('在线目录')); await flush();
  assert.equal(has('在线目录'), true);
  h.render().find(n => n.props.label === '加载市场')!.props.onClick();
  h.render(); h.commitLayout(); tick(); await flush();
  assert.equal(has('最新目录'), true);
  resolveLocal(result('迟到旧目录')); await flush();
  assert.equal(has('最新目录'), true);
  assert.equal(has('迟到旧目录'), false);
  h.unmount();
});

test('连接器来源保存失败内联在表单错误区并保留草稿，成功后刷新失败走 Toast 回执', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const messages: [string, string][] = [], calls: any[] = [];
  let committed = false;
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'sourceSave') {
      if (!committed) throw new Error('拒绝写入');
      return {};
    }
    throw new Error('读取失败');
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    notify: (message: string, tone: string) => messages.push([message, tone]) });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.render().find(n => n.props?.label === '市场来源')!.props.onClick();
  for (const [label, value] of [['来源名称', '新目录'], ['目录地址', 'https://example.org/catalog']])
    h.render().find(n => n.props?.['aria-label'] === label)!.props.onChange({ target: { value } });
  const submit = async () => {
    h.render().find(n => n.props?.id === 'integration-mcp-source-form')!.props.onSubmit({ preventDefault() {} });
    await flush();
  };
  await submit();
  assert.deepEqual(messages, []);
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称')!.props.value, '新目录');
  committed = true; await submit();
  assert.deepEqual(messages, [['市场来源已保存', 'success'], ['操作已完成，但刷新失败：读取失败', 'info']]);
  assert.equal(calls.filter(c => c.method === 'sourceSave').length, 2);
  assert.ok(!h.render().some(n => n.props?.role === 'alert'));
});

test('技能保存失败内联在表单错误区并保留草稿，名称校验仍在字段位置', async () => {
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const messages: [string, string][] = [];
  const api = { call: async (command: any) => {
    if (command.op === 'snapshot') return { preferences: initialState().preferences };
    if (command.method === 'snapshot' || command.method === 'scan') return snapshot;
    throw new Error('拒绝保存');
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {},
    notify: (message: string, tone: string) => messages.push([message, tone]) }, { effects: true });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  const name = () => h.render().find(n => n.type === 'input' && n.props?.['aria-label'] === '技能名称')!;
  name().props.onChange({ target: { value: '团队审查' } });
  h.render().find(n => n.type === 'button' && n.props.className === 'primary' && n.props.children === '创建技能')!.props.onClick();
  await flush();
  assert.deepEqual(messages, []);
  assert.equal(name().props.value, '团队审查');
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝保存')));
  name().props.onChange({ target: { value: '../非法名称' } });
  assert.equal(name().props['aria-invalid'], true);
  h.unmount();
});

test('选择另一连接器市场候选时使用其配置，不被之前的创建草稿覆盖', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = {}, h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.onChange({ target: { value: '原草稿' } });
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '新服务', description: '说明', config: { transport: 'http', url: 'https://example.org/new' } }]);
  h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '新服务');
});

test('连接器市场候选按官方字段预填环境变量并提交官方草稿，草稿按候选隔离', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} }, calls: any[] = [];
  const api = { call: async (command: any) => {
    calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '地图', description: '摘要', config: { transport: 'stdio', auth: 'none', command: 'npx',
    env: { MAP_KEY: '', SEARCH_KEY: '', REGION: '' } }, metadata: { description: '完整说明', vendor: '地图平台' } }]);
  const add = () => h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  add();
  let tree = h.render();
  assert.ok(!tree.some(n => n.props?.className === 'integration-detail-nav'));
  assert.ok(tree.some(n => n.props?.className === 'integration-reading integration-description' && n.props.children === '完整说明'));
  assert.ok(tree.some(n => n.props?.['data-single'] === true));
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '地图');
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '启动命令')!.props.value, 'npx');
  const values = () => h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值');
  assert.deepEqual(values().map(n => n.props.value), ['', '', '']);
  values()[0]!.props.onChange({ target: { value: 'test-key' } });
  const submit = () => h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.equal(saved.input.draft.name, '地图');
  assert.deepEqual(structuredClone(saved.input.draft.env), [
    { key: 'MAP_KEY', value: 'test-key', secret: false },
    { key: 'SEARCH_KEY', value: '', secret: false },
    { key: 'REGION', value: '', secret: false },
  ]);
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  add();
  assert.equal(h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值')[0]!.props.value, 'test-key');
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.props?.className === 'integration-detail-nav'));
  assert.equal(tree.find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '');
});

test('连接器市场候选的请求头行按官方字段提交，可逐行标记密钥', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} }, calls: any[] = [];
  const api = { call: async (command: any) => { calls.push(command); throw new Error('拒绝写入'); } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '数据服务', description: '摘要', config: { transport: 'http', auth: 'api-key', keyHeader: 'X-Client-Secret',
    url: 'https://example.org/mcp', headers: { 'X-Client-Id': '', 'X-Client-Secret': '' } } }]);
  h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  assert.ok(!h.render().some(n => n.type === 'input' && n.props?.['aria-label'] === '密钥（留空保留）'));
  assert.ok(!h.render().some(n => n.type === 'textarea'));
  const values = () => h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值');
  assert.equal(values().length, 2);
  values()[0]!.props.onChange({ target: { value: 'test-id' } });
  values()[1]!.props.onChange({ target: { value: 'test-secret' } });
  h.render().filter(n => n.type === 'input' && n.props.type === 'checkbox')[1]!.props.onChange({ target: { checked: true } });
  h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} }); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.deepEqual(structuredClone(saved.input.draft.headers), [
    { key: 'X-Client-Id', value: 'test-id', secret: false },
    { key: 'X-Client-Secret', value: 'test-secret', secret: true },
  ]);
  assert.equal(saved.input.draft.auth, 'token');
});

test('技能详情编辑、连接器详情授权与RSS阅读返回保留同一管理流程', async () => {
  const skill = { id: 's', name: 'sample', description: '示例', body: '# 内容', scope: 'global', projectIds: [],
    sourceId: 'global', files: [], installations: [], enabled: true, owner: 'workbase', version: 1 };
  const connection = { id: 'c', name: '连接', tools: [], credentialRefs: [], projectIds: [], scope: 'global', enabled: true, state: 'connected', auth: 'oauth' };
  const article = { id: 'a', feedId: 'f', title: '文章', body: '', summary: '', sequence: 1 };
  const cases = [
    { component: 'SkillsPanel', key: 'skills', index: 3, title: 'sample', edit: '编辑技能', snapshot: { skills: [skill], sources: [], market: [], marketSources: [], summary: {} } },
    { component: 'McpPanel', key: 'mcp', index: 3, title: '连接', edit: '编辑配置', snapshot: { connections: [connection], sources: [], foreign: [], capabilities: {}, defaults: {} } },
    { component: 'RssPanel', key: 'rss', index: 0, title: '文章', edit: '', snapshot: { articles: [article], feeds: [{ id: 'f', name: '订阅', groupId: '', enabled: true }], groups: [], recommendations: [], refreshing: [], summary: {} } },
  ];
  for (const item of cases) {
    const api = {}, h = await harness(`src/client/${item.component}.tsx`, item.component, { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(item.index, api, item.key, item.snapshot);
    const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
    const flowType = flow().type;
    if (item.key === 'rss') nodes(flow().props.main).find(n => n.props?.onRead)!.props.onRead(article);
    else nodes(flow().props.main).find(n => n.props?.title === item.title && n.type === 'button')!.props.onClick();
    assert.equal(flow().type, flowType);
    assert.ok(flow().props.detail);
    if (item.edit) {
      const edit = nodes(flow().props.detail).find(n => n.type === 'button' && (n.props.children === item.edit || n.props.children?.includes?.(item.edit)))!;
      edit.props.onClick();
      assert.equal(flow().type, flowType);
      assert.match(flow().props.detail.props.title, /编辑/);
      flow().props.detail.props.leading.props.onClick();
      assert.ok(flow().props.detail, '编辑返回详情');
      assert.doesNotMatch(flow().props.detail.props.title, /编辑/);
      if (item.key === 'mcp') {
        nodes(flow().props.detail).find(n => n.type === 'button' && n.props.children === '授权管理')!.props.onClick();
        assert.equal(flow().type, flowType);
        assert.ok(nodes(flow().props.detail).some(n => n.props?.children === '开始授权'));
      }
    } else assert.equal(flow().props.detail.props.title, '文章');
    flow().props.detail.props.onClose();
    assert.ok(!flow().props.detail, '详情关闭返回原列表');
    assert.equal(flow().type, flowType);
  }
});
