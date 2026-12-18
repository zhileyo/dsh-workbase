import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flush, harness } from './ui-harness.js';

test('MCP 导入页读取官方来源并按摘要提交所选条目', async () => {
  const calls: any[] = [];
  let resolveScan!: (value: any) => void;
  const source = { kind: 'codex', path: '/home/u/.codex/config.toml', state: 'read', servers: [
    { id: 'one', digest: 'digest-one', name: '文档服务', command: 'npx docs-mcp', disabled: false },
    { id: 'two', digest: 'digest-two', name: '同名条目', command: 'node mcp.js', disabled: true, blocked: { kind: 'name-taken' } },
  ] };
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => {
    calls.push(command);
    if (command.method === 'scanImports') return new Promise(resolve => { resolveScan = resolve; });
    if (command.method === 'importServers') return Promise.resolve([{ id: 'one', status: 'imported' }]);
    return Promise.resolve(snapshot);
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(calls.filter(item => item.method === 'scanImports').length, 1);
  assert.ok(h.render().some(n => n.props.role === 'status' && n.props.children === '正在读取配置文件…'));
  resolveScan([source]); await flush();
  let tree = h.render();
  assert.ok(tree.some(n => n.type === 'h3' && n.props.children === 'Codex'));
  assert.ok(tree.some(n => [].concat(n.props.children).join('').includes('文档服务')));
  assert.ok(tree.some(n => [].concat(n.props.children).join('').includes('同名条目')));
  const boxes = tree.filter(n => n.type === 'input' && n.props.type === 'checkbox');
  assert.equal(boxes[1]!.props.disabled, true, '官方拒绝的条目不能勾选');
  boxes[0]!.props.onChange({ target: { checked: true } });
  const submit = () => h.render().find(n => n.type === 'button' && n.props.children === '导入所选')!;
  assert.equal(submit().props.disabled, false);
  submit().props.onClick(); await flush();
  const call = calls.find(item => item.method === 'importServers');
  assert.deepEqual(structuredClone(call.input), { picks: [{ id: 'one', digest: 'digest-one' }] });
  h.unmount();
});

test('MCP 导入扫描失败时显示错误，重新进入导入页可重试', async () => {
  let attempts = 0;
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => command.method === 'scanImports'
    ? (++attempts === 1 ? Promise.reject(new Error('配置无法解析')) : Promise.resolve([]))
    : Promise.resolve(snapshot) };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.ok(h.render().some(n => n.props.role === 'alert' && String(n.props.children).includes('配置无法解析')));
  h.render().find(n => n.props.id === 'integration-mcp-add-create')!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(attempts, 2);
  assert.equal(h.render().some(n => n.props.role === 'alert'), false);
  h.unmount();
});

test('C17：MCP两个表单组合Enter不写入，普通Enter仍提交', async () => {
  for (const source of [false, true]) {
    const calls: any[] = [], api = { call: async (command: any) => { calls.push(command); throw new Error('拒绝写入'); } };
    const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(3, api, 'mcp', { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} });
    if (source) {
      h.render().find(n => n.props.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
      h.render().find(n => n.props.label === '市场来源')!.props.onClick();
    } else h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
    const form = () => h.render().find(n => n.type === 'form')!;
    for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
      let prevented = false;
      form().props.onKeyDown?.({ key: 'Enter', nativeEvent, preventDefault() { prevented = true; } });
      if (!prevented) form().props.onSubmit({ preventDefault() {} });
      await flush();
      assert.equal(calls.length, 0);
      assert.equal(prevented, true);
    }
    let prevented = false;
    form().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() { prevented = true; } });
    if (!prevented) form().props.onSubmit({ preventDefault() {} });
    await flush(); assert.equal(calls.length, 1);
  }
});

test('C19：MCP写后新snapshot不被迟到的旧轮询覆盖', async () => {
  const snapshot = { connections: [], sources: [{ id: 's', name: '源', url: 'https://example.org', enabled: true }], foreign: [], capabilities: {}, defaults: {} };
  const reads: ((value: any) => void)[] = [];
  let poll!: () => void;
  const api = { call: (command: any) => command.method === 'snapshot' ? new Promise(r => reads.push(r)) : Promise.resolve({}) };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval(callback: () => void) { poll = callback; return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render(); h.commitLayout(); reads[0]!(snapshot); await flush();
  poll();
  h.render().find(n => n.props.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.render().find(n => n.props.label === '市场来源')!.props.onClick();
  const toggle = () => h.render().find(n => n.type?.name === 'Toggle')!;
  toggle().props.onChange(); await flush();
  reads[2]!({ ...snapshot, sources: [{ ...snapshot.sources[0], enabled: false }] }); await flush();
  assert.equal(toggle().props.checked, false);
  reads[1]!(snapshot); await flush();
  assert.equal(toggle().props.checked, false);
  h.unmount();
});

test('MCP 导入页只在进入时读取一次官方来源，重复点击当前页签不重复扫描', async () => {
  let scans = 0;
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => {
    if (command.method === 'scanImports') { scans++; return Promise.resolve([]); }
    return Promise.resolve(snapshot);
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(scans, 1);
  h.unmount();
});

test('MCP 编辑态连接被移除后不再显示可提交表单', async () => {
  const api = {};
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  const row = { id: 'm', name: '改名服务', transport: 'http', url: 'https://example.org/mcp', state: 'connected', enabled: true,
    description: '', timeoutSeconds: 30, autoReconnect: true, args: [], env: {}, headers: {}, tools: [], credentialRefs: [] };
  Object.assign(row, { scope: 'global', projectIds: [] });
  const full = { connections: [row], sources: [], foreign: [], capabilities: {}, defaults: {} };
  h.seedPanelSnapshot(3, api, 'mcp', full);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('改名服务'))!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '编辑配置')!.props.onClick();
  assert.ok(h.render().some(n => n.props?.id === 'integration-mcp-edit-form'));
  h.seedPanelSnapshot(3, api, 'mcp', { ...full, connections: [] });
  const tree = h.render();
  assert.equal(tree.some(n => n.props?.id === 'integration-mcp-edit-form'), false, '失效详情不再渲染表单');
  assert.equal(tree.some(n => n.type === 'button' && n.props.children === '保存配置'), false, '失效详情不再提供提交入口');
  assert.ok(tree.some(n => n.props?.role === 'status' && n.props.children === '连接已经移除，请返回列表。'));
});

test('MCP 手动添加连接使用官方字段并提交官方草稿', async () => {
  const calls: any[] = [];
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: async (command: any) => { calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot; } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} }, { setInterval() { return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  const field = (label: string) => h.render().find(n => n.type === 'input' && n.props['aria-label'] === label)!;
  assert.ok(!h.render().some(n => n.type === 'input' && n.props['aria-label'] === '连接超时（秒）'));
  assert.ok(!h.render().some(n => n.type === 'textarea'));
  assert.ok(!h.render().some(n => n.props['aria-label'] === '应用范围'));
  field('名称').props.onChange({ target: { value: '文档' } });
  field('URL').props.onChange({ target: { value: 'https://example.org/mcp' } });
  h.render().find(n => n.props.label === '认证' && typeof n.props.onChange === 'function')!.props.onChange('token');
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '令牌')!.props.onChange({ target: { value: 'secret-token' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加请求头'))!.props.onClick();
  h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '名称')[1]!.props.onChange({ target: { value: 'X-Key' } });
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '值')!.props.onChange({ target: { value: 'abc' } });
  const submit = () => h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.deepEqual(structuredClone(saved.input.draft), {
    name: '文档', transport: 'streamable-http', url: 'https://example.org/mcp', headers: [{ key: 'X-Key', value: 'abc', secret: false }],
    command: '', args: [], env: [], cwd: '', auth: 'token', token: 'secret-token', clientId: '', scope: '',
  });
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
});

test('官方连接器详情读取官方详情文档并显示账号与组件', async () => {
  const calls: any[] = [];
  let rendered = '';
  let detailImage = '';
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'enabled', version: '0.3.0-rc.2',
      title: '飞书', description: '飞书官方说明',
      components: [{ id: 'feishu', moduleName: '@deepseek-ai/dsh-feishu', title: '飞书', description: '飞书组件说明', running: true }],
      account: { phase: 'disconnected', title: '飞书账号', hint: '授权说明', status: '未连接',
        detail: '账号详情', activation: { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' },
        connectOperation: 'sign-in', buttons: [{ label: '连接飞书', command: { kind: 'start', operation: 'sign-in' }, variant: 'primary' }] } }] };
  const detail = { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![hero](preview.zh.svg)\n\n官方详情正文' };
  const api = {
    call: async (command: any) => {
      calls.push(command);
      return command.method === 'officialDetail' ? detail : snapshot;
    },
    renderMarkdown: (text: string, images?: { resolve(value: string): string | undefined }) => {
      rendered = text;
      detailImage = images?.resolve('preview.zh.svg') ?? '';
      return text;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  const button = h.render().find(n => n.type === 'button' && n.props?.title === '飞书');
  assert.ok(button, '官方连接器名称渲染为可点击按钮');
  button.props.onClick();
  h.render();
  h.commitLayout();
  await flush();
  const tree = h.render();
  assert.equal(tree.find(n => n.type?.name === 'ModalFlow')!.props.detail.props.title, '飞书');
  assert.ok(calls.some(command => command.module === 'mcp' && command.method === 'officialDetail'
    && command.input.packageName === '@deepseek-ai/dsh-feishu'));
  for (const fragment of ['/api/plugin-manager/detail-file', 'bundle=%40deepseek-ai%2Fdsh-feishu'])
    assert.ok(detailImage.includes(fragment), fragment);
  for (const text of ['飞书官方说明', '飞书组件说明', '账号详情', '授权说明'])
    assert.ok(tree.some(n => n.props?.children === text), text);
  assert.ok(tree.some(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书')));
});

test('连接器卡片不显示版本号，只显示异常状态与账号连接状态', async () => {
  const row = { id: 'm', name: 'AKShare', transport: 'http', url: 'https://example.org/mcp', state: 'connected', enabled: true,
    description: '', timeoutSeconds: 30, autoReconnect: true, args: [], env: {}, headers: {}, tools: [], credentialRefs: [],
    scope: 'global', projectIds: [] };
  const snapshot = { connections: [row], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [
      { id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'installed', version: '0.3.0-rc.2', title: '飞书', issue: 'incompatible-version' },
      { id: 'wecom', packageName: '@deepseek-ai/dsh-wecom', state: 'enabled', version: '0.3.0-rc.2', title: '企业微信',
        account: { phase: 'connected', activation: { title: '连接企业微信', body: '', connect: '连接' } } },
      { id: 'notion', packageName: '@deepseek-ai/dsh-notion', state: 'installed', version: '0.3.0-rc.2', title: 'Notion' },
    ] };
  const api = { call: async () => snapshot };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  const tree = h.render();
  assert.ok(!tree.some(n => typeof n.props?.children === 'string' && n.props.children.includes('0.3.0-rc.2')));
  const statuses = tree.filter(n => n.type?.name === 'CardStatusTag').map(n => n.props.status);
  assert.deepEqual(statuses.map((status: any) => ({ label: status.label, tone: status.tone })), [
    { label: '版本不兼容', tone: 'error' },
    { label: '已连接', tone: 'ok' },
    { label: '已连接', tone: 'ok' },
  ]);
});

test('未安装官方连接器详情显示内联图片且不报读取失败', async () => {
  let detailImage = '';
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'missing',
      title: '飞书', description: '飞书官方说明' }] };
  const detail = { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![预览](preview.zh.svg)',
    images: { 'preview.zh.svg': 'data:image/svg+xml;base64,PHN2Zy8=' } };
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialDetail') return detail;
      return snapshot;
    },
    renderMarkdown: (text: string, images?: { resolve(value: string): string | undefined }) => {
      detailImage = images?.resolve('preview.zh.svg') ?? '';
      return text;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.type === 'button' && n.props?.title === '飞书')!.props.onClick();
  h.render(); h.commitLayout();
  await flush();
  const tree = h.render();
  assert.equal(detailImage, 'data:image/svg+xml;base64,PHN2Zy8=');
  assert.ok(tree.some(n => n.props?.children === '飞书官方说明'));
  assert.ok(!tree.some(n => n.props?.role === 'alert'));
});

test('官方连接启动后授权页晚到也会自动打开一次', async () => {
  const opened: string[] = [];
  const activation = { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' };
  const snapshotOf = (account: unknown) => ({ connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'enabled',
      title: '飞书', description: '官方说明', account }] });
  const initial = snapshotOf({ phase: 'disconnected', title: '飞书账号', activation, connectOperation: 'sign-in',
    buttons: [{ label: '连接飞书', command: { kind: 'start', operation: 'sign-in' }, variant: 'primary' }] });
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialConnect') return { operationId: 'op-1' };
      if (command.method === 'officialDetail') return { status: 'none' };
      return initial;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true, open: (url: string) => { opened.push(url); return null; } });
  h.seedPanelSnapshot(3, api, 'mcp', initial);
  h.render().find(n => n.type === 'button' && n.props?.title === '飞书')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书'))!.props.onClick();
  await flush();
  assert.deepEqual(opened, []);
  const arrived = snapshotOf({ phase: 'connecting', title: '飞书账号', activation, operationId: 'op-1',
    authorizationUrl: 'https://example.org/authorize' });
  h.seedPanelSnapshot(3, api, 'mcp', arrived);
  h.render(); h.commitLayout();
  h.render(); h.commitLayout();
  assert.deepEqual(opened, ['https://example.org/authorize']);
});

test('连接弹窗点击授权后停留在等待态，授权页到达后直接打开并显示链接', async () => {
  const opened: string[] = [];
  const activation = { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' };
  const snapshotOf = (account: unknown, state = 'installed') => ({
    connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state, title: '飞书', description: '官方说明', account }],
  });
  const initial = snapshotOf({ phase: 'disconnected', title: '飞书账号', activation, connectOperation: 'sign-in' });
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialToggle') return { application: 'applied' };
      if (command.method === 'officialConnect') return { operationId: 'op-1' };
      return initial;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true, open: (url: string) => { opened.push(url); return null; } });
  h.seedPanelSnapshot(3, api, 'mcp', initial);
  h.render().find(n => n.type?.name === 'Toggle' && String(n.props?.label).includes('飞书'))!.props.onChange();
  await flush(); h.render(); h.commitLayout(); await flush();
  const title = () => h.render().find(n => n.type?.name === 'ModalFlow')?.props.detail?.props?.title;
  assert.equal(title(), '连接飞书账号');
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书'))!.props.onClick();
  await flush(); h.render(); h.commitLayout();
  assert.equal(title(), '连接飞书账号', '等待授权页时保留连接弹窗，不先退回我的连接列表');
  assert.ok(h.render().some(n => n.props?.children === '正在打开授权页面…'));
  const arrived = snapshotOf({ phase: 'connecting', title: '飞书账号', activation, operationId: 'op-1',
    authorizationUrl: 'https://example.org/authorize' }, 'enabled');
  h.seedPanelSnapshot(3, api, 'mcp', arrived);
  h.render(); h.commitLayout(); h.render(); h.commitLayout();
  assert.deepEqual(opened, ['https://example.org/authorize']);
  assert.equal(title(), '连接飞书账号');
  assert.ok(h.render().some(n => n.type === 'a' && n.props?.href === 'https://example.org/authorize'));
});

test('MCP 本地命令表单按官方字段提交参数、环境变量与工作目录', async () => {
  const calls: any[] = [];
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: async (command: any) => { calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot; } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} }, { setInterval() { return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.label === '连接方式' && typeof n.props.onChange === 'function')!.props.onChange('stdio');
  const field = (label: string) => h.render().find(n => n.type === 'input' && n.props['aria-label'] === label)!;
  field('名称').props.onChange({ target: { value: '本地' } });
  field('启动命令').props.onChange({ target: { value: 'node' } });
  field('工作目录（可选）').props.onChange({ target: { value: '/work' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加参数'))!.props.onClick();
  field('第 1 个参数').props.onChange({ target: { value: 'server.js' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加环境变量'))!.props.onClick();
  h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '名称')[1]!.props.onChange({ target: { value: 'API_KEY' } });
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '值')!.props.onChange({ target: { value: 'k' } });
  h.render().filter(n => n.type === 'input' && n.props.type === 'checkbox').at(-1)!.props.onChange({ target: { checked: true } });
  h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} }); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.equal(saved.input.draft.transport, 'stdio');
  assert.equal(saved.input.draft.command, 'node');
  assert.equal(saved.input.draft.cwd, '/work');
  assert.deepEqual(structuredClone(saved.input.draft.args), ['server.js']);
  assert.deepEqual(structuredClone(saved.input.draft.env), [{ key: 'API_KEY', value: 'k', secret: true }]);
  assert.ok(!h.render().some(n => n.type === 'input' && n.props['aria-label'] === 'URL'));
});

test('MCP 面板轮询在请求未回来之前不叠加新请求', async () => {
  let pending = 0, calls = 0, tick: any = null;
  const api = { call: async (command: any) => {
    if (command.method === 'snapshot') { calls++; pending++; return new Promise(() => {}); }
    return { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval(callback: any) { tick = callback; return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  assert.equal(calls, 1);
  tick(); await flush(); tick(); await flush();
  assert.equal(calls, 1, '上一轮未完成时不再发新请求');
  assert.equal(pending, 1);
});
