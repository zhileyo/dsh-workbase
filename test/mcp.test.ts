import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot';
import type { Context } from '@deepseek-ai/cordis';
import { McpManager, type McpServices } from '../src/server/mcp.js';
import { readNpmConnectorDetail } from '../src/server/official-detail.js';
import type { JsonRecord } from '../src/server/mcp-form.js';
import type { McpConnectionView, McpSnapshot } from '../src/shared/mcp.js';

type Row = { id: string; name: string; state: 'on' | 'off' | 'failed'; raw?: JsonRecord; inherited?: boolean; error?: string };

function connectors(rows: Row[] = [], overrides: Partial<NonNullable<McpServices['connectors']>> = {}) {
  const calls: { method: string; args: unknown[] }[] = [];
  const port: NonNullable<McpServices['connectors']> = {
    watchServers: async function* () {
      yield { available: true as const, revision: 'r1', servers: rows.map(row => ({ inherited: false, ...row })) };
    },
    saveServer: async (draft, revision, id) => {
      calls.push({ method: 'saveServer', args: [draft, revision, id] });
      const saved: Row = { id: id ?? `mcp-server-${draft.name}`, name: draft.name, state: 'on', raw: { transport: draft.transport, url: draft.url } };
      const index = rows.findIndex(row => row.id === saved.id || row.name === saved.name);
      if (index === -1) rows.push(saved);
      else rows[index] = saved;
    },
    removeServer: async (id, revision) => { calls.push({ method: 'removeServer', args: [id, revision] }); },
    setServerEnabled: async (id, enabled, revision) => { calls.push({ method: 'setServerEnabled', args: [id, enabled, revision] }); },
    ...overrides,
  };
  return { port, calls };
}

function connected(name: string) {
  return { name, configured: true, status: { state: 'connected' } };
}

test('快照把官方自定义行映射成旧面板连接，继承行与仅管理器已知的项作为只读外来连接', async () => {
  const { port } = connectors([
    { id: 'mcp-server-docs', name: 'docs', state: 'on', raw: {
      transport: 'stdio', command: 'npx', args: ['-y', 'docs-mcp'],
      env: { DOCS_TOKEN: '${credential:MCP_DOCS_ENV_DOCS_TOKEN}' },
    } },
    { id: 'mcp-server-hosted', name: 'hosted', state: 'on', raw: { transport: 'http', url: 'https://example.org/mcp' }, inherited: true },
  ]);
  const snapshot = await new McpManager({ services: { connectors: port, manager: { list: () => [
    connected('docs'),
    { name: 'bundle-server', configured: true, status: { state: 'connected' } },
  ] } } }).snapshot();
  assert.equal(snapshot.connections.length, 1);
  const docs = snapshot.connections[0]!;
  assert.equal(docs.id, 'mcp-server-docs');
  assert.equal(docs.name, 'docs');
  assert.equal(docs.transport, 'stdio');
  assert.equal(docs.command, 'npx');
  assert.deepEqual(docs.args, ['-y', 'docs-mcp']);
  assert.equal(docs.env['DOCS_TOKEN'], '${credential:MCP_DOCS_ENV_DOCS_TOKEN}');
  assert.equal(docs.hasSecret, true);
  assert.deepEqual(docs.credentialRefs, ['MCP_DOCS_ENV_DOCS_TOKEN']);
  assert.equal(docs.auth, 'none');
  assert.equal(docs.scope, 'global');
  assert.deepEqual(docs.projectIds, []);
  assert.equal(docs.state, 'connected');
  assert.equal(docs.busy, false);
  assert.deepEqual(docs.tools, []);
  assert.deepEqual(snapshot.sources.map(source => source.id), ['wbmcps-community']);
  assert.equal(snapshot.sources[0]?.builtin, true);
  assert.deepEqual(snapshot.foreign, [
    { name: 'hosted', source: '官方连接器', readonly: true },
    { name: 'bundle-server', source: '官方连接器', readonly: true },
  ]);
  assert.equal(snapshot.capabilities.connection, true);
  assert.equal(snapshot.capabilities.credentials, false);
  assert.equal(snapshot.capabilities.oauth, false);
  assert.equal(snapshot.capabilities.sessionIsolation, false);
  assert.match(snapshot.capabilities.issue, /按会话隔离，连接器以全局作用域管理/);
  assert.equal(snapshot.defaults.timeoutSeconds, 30);
});

test('官方连接器快照映射异常状态，正常组合包不附带状态', async () => {
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [
      { name: '@deepseek-ai/dsh-feishu', installed: true, enabled: false, availability: 'profile', error: { code: 'incompatible-version' } },
      { name: '@deepseek-ai/dsh-wecom', installed: true, enabled: false, availability: 'profile', error: { code: 'unsupported-platform' } },
      { name: '@deepseek-ai/dsh-dingtalk', installed: true, enabled: false, availability: 'missing' },
      { name: '@deepseek-ai/dsh-tencent-meeting', installed: true, enabled: true, availability: 'profile', error: { code: 'operation-error' } },
      { name: '@deepseek-ai/dsh-notion', installed: true, enabled: false, availability: 'profile', error: { code: 'operation-error' } },
      { name: '@deepseek-ai/dsh-tencent-docs', installed: true, enabled: false, availability: 'profile', readOnlyReason: 'unaddressable' },
      { name: '@deepseek-ai/dsh-linear', installed: true, enabled: true, availability: 'profile' },
    ],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const snapshot = await new McpManager({ services: { plugins } }).snapshot();
  assert.deepEqual(Object.fromEntries(snapshot.officialConnectors.map(item => [item.id, item.issue])), {
    feishu: 'incompatible-version', wecom: 'unsupported-platform', dingtalk: 'missing-files',
    'tencent-meeting': 'not-running', notion: 'load-error', 'tencent-docs': 'read-only', linear: undefined,
  });
});

test('已启用的官方连接器不把同名托管服务器重复列为只读外来连接', async () => {
  const { port } = connectors([
    { id: 'notion-row', name: 'notion', state: 'on', inherited: true },
    { id: 'mcp-server-custom', name: 'custom', state: 'on', raw: { transport: 'http', url: 'https://example.org/mcp' } },
  ]);
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{
      name: '@deepseek-ai/dsh-notion', installed: true, enabled: true,
      rows: [{ rowId: 'notion', moduleName: '@deepseek-ai/dsh-notion', entryId: 'notion' }],
    }],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { connectors: port, plugins, manager: { list: () => [
    { name: 'notion', configured: true, status: { state: 'waiting-authorization' } },
    connected('custom'),
  ] } } });
  const snapshot = await manager.snapshot();
  assert.equal(snapshot.officialConnectors.find(item => item.id === 'notion')?.state, 'enabled');
  assert.deepEqual(snapshot.foreign, []);
  assert.deepEqual(snapshot.connections.map(item => item.name), ['custom']);
  await manager.dispose();
});

test('HTTP 官方条目映射出 bearer 与 api-key 认证视图，引用保持占位而不泄露明文', async () => {
  const { port } = connectors([
    { id: 'b', name: 'bearer', state: 'on', raw: {
      transport: 'http', url: 'https://example.org/bearer',
      headers: { Authorization: 'Bearer ${credential:MCP_BEARER_TOKEN}', 'X-Trace': 'trace-value' },
    } },
    { id: 'k', name: 'keyed', state: 'on', raw: {
      transport: 'http', url: 'https://example.org/keyed',
      headers: { 'X-API-Key': '${credential:MCP_KEYED_HEADER_X_API_KEY}' },
    } },
    { id: 'o', name: 'oauth', state: 'on', raw: {
      transport: 'http', url: 'https://example.org/oauth',
      oauth: { clientId: 'cid', scope: 'read' },
    } },
  ]);
  const snapshot = await new McpManager({ services: { connectors: port } }).snapshot();
  const bearer = snapshot.connections.find(item => item.name === 'bearer')!;
  assert.equal(bearer.auth, 'bearer');
  assert.equal(bearer.headers['Authorization'], 'Bearer ${credential:MCP_BEARER_TOKEN}');
  assert.equal(bearer.headers['X-Trace'], 'trace-value');
  assert.equal(bearer.hasSecret, true);
  const keyed = snapshot.connections.find(item => item.name === 'keyed')!;
  assert.equal(keyed.auth, 'api-key');
  assert.equal(keyed.keyHeader, 'X-API-Key');
  const oauth = snapshot.connections.find(item => item.name === 'oauth')!;
  assert.equal(oauth.auth, 'oauth');
  assert.equal(oauth.oauthClientId, 'cid');
  assert.equal(oauth.oauthScope, 'read');
  assert.deepEqual(oauth.credentialRefs, []);
  assert.equal(oauth.hasSecret, true);
});

test('官方状态映射为旧面板状态，异常原因与 OAuth 授权地址可见', async () => {
  const rows: Row[] = [
    { id: 'a', name: 'failed-load', state: 'on', raw: { transport: 'http', url: 'https://a.example' } },
    { id: 'b', name: 'off', state: 'off', raw: { transport: 'http', url: 'https://b.example' } },
    { id: 'c', name: 'unknown', state: 'on', raw: { transport: 'http', url: 'https://c.example' } },
    { id: 'd', name: 'auth', state: 'on', raw: { transport: 'http', url: 'https://d.example', oauth: { clientId: 'x' } } },
    { id: 'e', name: 'credentials', state: 'on', raw: { transport: 'http', url: 'https://e.example' } },
    { id: 'f', name: 'connecting', state: 'on', raw: { transport: 'http', url: 'https://f.example' } },
  ];
  const snapshot = await new McpManager({ services: { connectors: connectors(rows).port, manager: { list: () => [
    { name: 'failed-load', configured: true, status: { state: 'failed', reason: 'load' } },
    { name: 'auth', configured: true, status: { state: 'waiting-authorization' }, authorization: { authorizationUrl: 'https://auth.example' } },
    { name: 'credentials', configured: true, status: { state: 'waiting-credentials', lastError: '缺少令牌' } },
    { name: 'connecting', configured: true, status: { state: 'reconnecting', lastError: '上一次失败' } },
  ] } } }).snapshot();
  const by = (name: string) => snapshot.connections.find(item => item.name === name)!;
  assert.equal(by('failed-load').state, 'error');
  assert.equal(by('failed-load').issue, '连接器加载失败');
  assert.equal(by('off').state, 'disabled');
  assert.equal(by('unknown').state, 'unknown');
  assert.equal(by('auth').state, 'auth');
  assert.equal(by('auth').authorizationUrl, 'https://auth.example');
  assert.equal(by('credentials').state, 'error');
  assert.equal(by('credentials').issue, '缺少令牌');
  assert.equal(by('connecting').state, 'connecting');
  assert.equal(by('connecting').busy, true);
  assert.equal(by('connecting').issue, '上一次失败');
});

test('没有官方服务时快照与汇总降级为不可用而不抛错', async () => {
  const manager = new McpManager({});
  const snapshot = await manager.snapshot();
  assert.deepEqual(snapshot.connections, []);
  assert.deepEqual(snapshot.foreign, []);
  assert.equal(snapshot.capabilities.connection, false);
  assert.match(snapshot.capabilities.issue, /没有提供官方连接器管理服务/);
  assert.match(snapshot.capabilities.issue, /没有提供官方 MCP 管理服务/);
  assert.deepEqual(await manager.summary(), { count: 0, detail: '0 个配置', errors: 0 });
});

test('汇总按旧面板口径统计已连接数与异常数', async () => {
  const rows: Row[] = [
    { id: 'a', name: 'ok', state: 'on', raw: { transport: 'http', url: 'https://a.example' } },
    { id: 'b', name: 'bad', state: 'on', raw: { transport: 'http', url: 'https://b.example' } },
    { id: 'c', name: 'wait', state: 'on', raw: { transport: 'http', url: 'https://c.example' } },
  ];
  const manager = new McpManager({ services: { connectors: connectors(rows).port, manager: { list: () => [
    connected('ok'),
    { name: 'bad', configured: true, status: { state: 'failed', reason: 'gave-up' } },
    { name: 'wait', configured: true, status: { state: 'waiting-credentials', lastError: '缺少令牌' } },
  ] } } });
  assert.deepEqual(await manager.summary(), { count: 1, detail: '3 个配置 · 2 个异常', errors: 2 });
});

test('汇总统计已连接的官方连接器数量', async () => {
  const activation = { title: '连接 Notion 账号', body: '连接后使用 Notion', connect: '连接 Notion' };
  const accounts: NonNullable<McpServices['accounts']> = {
    watch: async function* () {
      yield { accounts: [{
        key: 'notion', packageName: '@deepseek-ai/dsh-notion', copy: { activation },
        display: { phase: 'connected', connect: { operation: 'sign-in' } },
      }] };
      await new Promise(() => {});
    },
    start: async () => 'op',
  };
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{
      name: '@deepseek-ai/dsh-notion', installed: true, enabled: true,
      rows: [{ rowId: 'notion', moduleName: '@deepseek-ai/dsh-notion', entryId: 'notion' }],
    }],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins, accounts } });
  assert.deepEqual(await manager.summary(), { count: 1, detail: '1 个配置', errors: 0 });
  await manager.dispose();
});

test('启用官方连接器遇到 incompatible-version 时按当前宿主版本重装后启用', async () => {
  const calls: string[] = [];
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{
      name: '@deepseek-ai/dsh-feishu', installed: true, enabled: false, version: '0.3.0-rc.2',
      installTarget: { spec: '@deepseek-ai/dsh-feishu@0.3.0-rc.3', version: '0.3.0-rc.3' },
      rows: [{ rowId: 'feishu', moduleName: '@deepseek-ai/dsh-feishu', entryId: 'feishu' }],
    }],
    setBundleEnabled: async () => { calls.push('toggle'); return { application: 'failed', error: { code: 'incompatible-version' } }; },
    removeBundle: async (name) => { calls.push(`remove:${name}`); return { application: 'applied' }; },
    installBundle: async (spec, options) => {
      calls.push(`install:${spec}:${String(options?.enabled)}`);
      return { application: 'applied' };
    },
  };
  const manager = new McpManager({ services: { plugins } });
  assert.deepEqual(await manager.handle('officialToggle', { packageName: '@deepseek-ai/dsh-feishu', enabled: true }), { restartRequired: false });
  assert.deepEqual(calls, ['toggle', 'remove:@deepseek-ai/dsh-feishu', 'install:@deepseek-ai/dsh-feishu@0.3.0-rc.3:true']);
  await manager.dispose();
});

test('官方连接器重装失败时恢复旧版本并报告启用失败', async () => {
  const calls: string[] = [];
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{
      name: '@deepseek-ai/dsh-notion', installed: true, enabled: false, version: '0.3.0-rc.2',
      installTarget: { spec: '@deepseek-ai/dsh-notion@0.3.0-rc.3', version: '0.3.0-rc.3' },
      rows: [{ rowId: 'notion', moduleName: '@deepseek-ai/dsh-notion', entryId: 'notion' }],
    }],
    setBundleEnabled: async () => ({ application: 'failed', error: { code: 'incompatible-version' } }),
    removeBundle: async () => { calls.push('remove'); return { application: 'applied' }; },
    installBundle: async (spec, options) => {
      calls.push(`install:${spec}:${String(options?.enabled)}`);
      if (spec.endsWith('@0.3.0-rc.3')) return { application: 'failed', error: { code: 'operation-error', diagnostic: 'registry down' } };
      return { application: 'applied' };
    },
  };
  const manager = new McpManager({ services: { plugins } });
  await assert.rejects(manager.handle('officialToggle', { packageName: '@deepseek-ai/dsh-notion', enabled: true }), /启用官方连接器失败：registry down/);
  assert.deepEqual(calls, ['remove', 'install:@deepseek-ai/dsh-notion@0.3.0-rc.3:true', 'install:@deepseek-ai/dsh-notion@0.3.0-rc.2:false']);
  await manager.dispose();
});

test('保存把官方草稿原样交给官方连接器服务，并返回旧面板视图', async () => {
  const { port, calls } = connectors();
  const manager = new McpManager({ services: { connectors: port } });
  const draft = {
    name: 'docs', transport: 'streamable-http', url: 'https://example.org/mcp',
    headers: [{ key: 'X-Trace', value: 'trace-value', secret: true }], args: [], env: [], command: '', cwd: '',
    auth: 'token', token: 'token-value', clientId: '', scope: '',
  };
  const view = await manager.handle('save', { draft }) as McpConnectionView;
  const [sent, revision, id] = calls[0]!.args as [Record<string, unknown>, string, string | undefined];
  assert.equal(revision, 'r1');
  assert.equal(id, undefined);
  assert.deepEqual(sent, draft);
  assert.equal(view.name, 'docs');
});

test('编辑已有行沿用既有凭据引用，并拒绝改名与过期 revision', async () => {
  const raw: JsonRecord = {
    transport: 'http', url: 'https://example.org/mcp',
    headers: { Authorization: 'Bearer ${credential:MCP_DOCS_TOKEN}', 'X-Key': '${credential:MCP_DOCS_HEADER_X_KEY}' },
  };
  const { port, calls } = connectors([{ id: 's1', name: 'docs', state: 'on', raw }]);
  const manager = new McpManager({ services: { connectors: port } });
  const current = (await manager.snapshot()).connections[0]!;
  await manager.handle('save', { id: 's1', revision: current.revision, draft: current.draft });
  const [draft, , id] = calls[0]!.args as [Record<string, unknown>, string, string | undefined];
  assert.equal(id, 's1');
  assert.equal(draft['token'], '');
  assert.equal(draft['tokenRef'], 'MCP_DOCS_TOKEN');
  assert.deepEqual(draft['headers'], [{ key: 'X-Key', value: '', secret: true, ref: 'MCP_DOCS_HEADER_X_KEY' }]);
  await assert.rejects(manager.handle('save', { id: 's1', revision: current.revision, draft: { ...current.draft, name: 'other' } }),
    /官方连接器不支持重命名/);
  await assert.rejects(manager.handle('save', { id: 's1', revision: current.revision + 1, draft: current.draft }),
    /配置已更新，请重新读取后保存/);
  assert.equal(calls.length, 1);
});

test('草稿校验拦截非法名称、缺少令牌、非法地址与重名', async () => {
  const { port, calls } = connectors([{ id: 's1', name: 'docs', state: 'on', raw: { transport: 'http', url: 'https://example.org' } }]);
  const manager = new McpManager({ services: { connectors: port } });
  const base = {
    name: 'new', transport: 'streamable-http', url: 'https://example.org', headers: [], args: [], env: [],
    command: '', cwd: '', auth: 'none', token: '', clientId: '', scope: '',
  };
  await assert.rejects(manager.handle('save', { draft: { ...base, auth: 'token' } }),
    /连接器无法保存：请填写令牌/);
  await assert.rejects(manager.handle('save', { draft: { ...base, url: 'ftp://x' } }),
    /连接器无法保存：请输入合法的 HTTP\/HTTPS 地址/);
  await assert.rejects(manager.handle('save', { draft: { ...base, name: 'docs' } }),
    /连接器无法保存：名称与已有连接器冲突/);
  await assert.rejects(manager.handle('save', { draft: { ...base, name: 'bad name' } }),
    /连接器无法保存：名称只能包含/);
  assert.equal(calls.length, 0);
});

test('OAuth 字段与密钥行原样保存，使用认证时拒绝额外 Authorization 行', async () => {
  const { port, calls } = connectors();
  const manager = new McpManager({ services: { connectors: port } });
  const draft = {
    name: 'oauth', transport: 'streamable-http', url: 'https://example.org/oauth',
    headers: [{ key: 'X-Other', value: 'v', secret: true }], args: [], env: [], command: '', cwd: '',
    auth: 'oauth', token: '', clientId: 'cid', scope: 'read',
  };
  await manager.handle('save', { draft });
  const oauthDraft = calls[0]!.args[0] as Record<string, unknown>;
  assert.equal(oauthDraft['auth'], 'oauth');
  assert.equal(oauthDraft['clientId'], 'cid');
  assert.equal(oauthDraft['scope'], 'read');
  assert.deepEqual(oauthDraft['headers'], [{ key: 'X-Other', value: 'v', secret: true }]);
  await assert.rejects(manager.handle('save', { draft: { ...draft, name: 'oauth-two', auth: 'token', token: 'x',
    headers: [{ key: 'Authorization', value: 'Bearer x', secret: true }] } }),
  /连接器无法保存：使用认证时不能再添加 Authorization 请求头/);
  await assert.rejects(manager.handle('save', { draft: { ...draft, name: 'keyed', auth: 'none',
    headers: [{ key: '__jsExpr', value: 'v', secret: false }] } }),
  /连接器无法保存：请求头或环境变量名不能使用保留键/);
});

test('官方拒绝与配置冲突转换为可读错误', async () => {
  const draft = {
    name: 'docs', transport: 'streamable-http', url: 'https://example.org', headers: [], args: [], env: [],
    command: '', cwd: '', auth: 'none', token: '', clientId: '', scope: '',
  };
  const conflict = new McpManager({ services: { connectors: connectors([], {
    saveServer: async () => { throw Object.assign(new Error('changed'), { code: 'connectors/conflict' }); },
  }).port } });
  await assert.rejects(conflict.handle('save', { draft }),
    /连接器配置已变化，请刷新后重试/);
  const refused = new McpManager({ services: { connectors: connectors([], {
    saveServer: async () => { throw Object.assign(new Error('custom MCP servers need configEditor'), { code: 'connectors/refused' }); },
  }).port } });
  await assert.rejects(refused.handle('save', { draft }),
    /官方连接器管理服务不可用/);
  const problem = new McpManager({ services: { connectors: connectors([], {
    saveServer: async () => { throw Object.assign(new Error('the server cannot be saved: name-invalid, url-invalid'), { code: 'connectors/refused' }); },
  }).port } });
  await assert.rejects(problem.handle('save', { draft }),
    /连接器无法保存：名称只能包含/);
});

test('启停与移除直接调用官方服务并返回旧契约结果', async () => {
  const row: Row = { id: 's1', name: 'docs', state: 'on', raw: { transport: 'http', url: 'https://example.org' } };
  const { port, calls } = connectors([row]);
  const manager = new McpManager({ services: { connectors: port, manager: { list: () => [connected('docs')] } } });
  const view = await manager.handle('toggle', { id: 's1', enabled: false }) as McpConnectionView;
  assert.deepEqual(calls[0], { method: 'setServerEnabled', args: ['s1', false, 'r1'] });
  assert.equal(view.id, 's1');
  assert.deepEqual(await manager.handle('remove', { id: 's1' }), { removed: true, credentialCleanupPending: 0 });
  assert.deepEqual(calls[1], { method: 'removeServer', args: ['s1', 'r1'] });
  const inherited = connectors([{ ...row, inherited: true }]).port;
  await assert.rejects(new McpManager({ services: { connectors: inherited } }).handle('remove', { id: 's1' }),
    /由官方套装提供/);
});

test('导出沿用旧格式并隐藏请求头、环境变量与敏感参数', async () => {
  const { port } = connectors([{ id: 's1', name: 'docs', state: 'on', raw: {
    transport: 'stdio', command: 'npx', args: ['--token', 'secret-value', 'docs-mcp'],
  } }]);
  const exported = await new McpManager({ services: { connectors: port } }).handle('export', { id: 's1' }) as { filename: string; content: string };
  assert.equal(exported.filename, 'mcp.json');
  const parsed = JSON.parse(exported.content) as { mcpServers: { docs: Record<string, unknown> } };
  assert.deepEqual(parsed.mcpServers.docs['headers'], {});
  assert.deepEqual(parsed.mcpServers.docs['env'], {});
  assert.deepEqual(parsed.mcpServers.docs['args'], ['[redacted]', '[redacted]', '[redacted]']);
});

test('OAuth 授权、取消、刷新与重连都映射到官方 MCP 管理器', async () => {
  const calls: unknown[] = [];
  const port = connectors([{ id: 's1', name: 'docs', state: 'on', raw: {
    transport: 'http', url: 'https://example.org', oauth: { clientId: 'cid' },
  } }]).port;
  const manager = new McpManager({ services: { connectors: port, manager: {
    list: () => [{ name: 'docs', configured: true, status: { state: 'waiting-authorization' }, authorization: { id: 'a1', authorizationUrl: 'https://auth.example' } }],
    startAuthorization: async (name) => { calls.push(['start', name]); return { id: 'a2', authorizationUrl: 'https://auth.example/2' }; },
    cancelAuthorization: async (name, id) => { calls.push(['cancel', name, id]); },
    restart: async (name) => { calls.push(['restart', name]); },
    signOut: async (name) => { calls.push(['signOut', name]); },
  } } });
  assert.deepEqual(await manager.handle('oauth', { id: 's1' }), { authorizationUrl: 'https://auth.example/2', pending: true });
  assert.deepEqual(await manager.handle('cancelOAuth', { id: 's1' }), { cancelled: true, configurationRetained: true });
  assert.deepEqual(await manager.handle('refreshToken', { id: 's1' }), { queued: true });
  assert.deepEqual(await manager.handle('reconnect', { id: 's1' }), { queued: true });
  assert.deepEqual(calls, [
    ['start', 'docs'], ['cancel', 'docs', 'a1'], ['restart', 'docs'], ['restart', 'docs'],
  ]);
});

test('清除凭据逐个 unset 官方凭据引用，OAuth 同时退出授权', async () => {
  const unset: string[] = [];
  const port = connectors([{ id: 's1', name: 'docs', state: 'on', raw: {
    transport: 'http', url: 'https://example.org',
    headers: { 'X-Key': '${credential:MCP_DOCS_HEADER_X_KEY}' }, oauth: { clientId: 'cid' },
  } }]).port;
  const manager = new McpManager({ services: { connectors: port, credentials: { unset: async ref => { unset.push(ref); } }, manager: {
    list: () => [{ name: 'docs', configured: true, status: { state: 'connected' } }],
    signOut: async () => {},
  } } });
  assert.deepEqual(await manager.handle('clearCredentials', { id: 's1' }), { cleared: true });
  assert.deepEqual(unset, ['MCP_DOCS_HEADER_X_KEY']);
  const failing = new McpManager({ services: { connectors: port, credentials: { unset: async () => { throw new Error('locked'); } } } });
  await assert.rejects(failing.handle('clearCredentials', { id: 's1' }), /凭据未能全部清除（已清除 0 项，共 2 项）/);
});

test('工具级开关明确提示不可用，市场来源仍可本地新增与启停', async () => {
  const manager = new McpManager({});
  const port = connectors([{ id: 's1', name: 'docs', state: 'on', raw: { transport: 'http', url: 'https://example.org' } }]).port;
  await assert.rejects(new McpManager({ services: { connectors: port } }).handle('tool', { id: 's1', name: 'search', enabled: false }),
    /官方连接器不提供工具级开关/);
  const saved = await manager.handle('sourceSave', { name: '内部源', url: 'https://example.org/catalog.json', enabled: true }) as { id: string };
  assert.match(saved.id, /^wbmcps-/);
  assert.equal((await manager.snapshot()).sources.length, 2);
  await manager.handle('sourceToggle', { id: saved.id, enabled: false });
  assert.equal((await manager.snapshot()).sources.find(item => item.id === saved.id)?.enabled, false);
  await manager.handle('sourceRemove', { id: saved.id });
  assert.equal((await manager.snapshot()).sources.length, 1);
});

test('导入扫描与导入直接对接官方结果', async () => {
  const sources = [{ kind: 'codex' as const, path: 'C:/codex.toml', state: 'read' as const, servers: [
    { id: 'codex:docs', digest: 'd1', name: 'docs', command: 'npx docs-mcp', disabled: false },
  ] }];
  const outcomes = [{ id: 'codex:docs', status: 'imported' as const }];
  const { port, calls } = connectors([], {
    scanImports: async () => { calls.push({ method: 'scanImports', args: [] }); return sources; },
    importServers: async picks => { calls.push({ method: 'importServers', args: [picks] }); return outcomes; },
  });
  const manager = new McpManager({ services: { connectors: port } });
  assert.deepEqual(await manager.handle('scanImports'), sources);
  assert.deepEqual(await manager.handle('importServers', { picks: [{ id: 'codex:docs', digest: 'd1' }] }), outcomes);
  assert.deepEqual(calls.map(call => call.method), ['scanImports', 'importServers']);
  const bare = new McpManager({ services: { connectors: connectors().port } });
  await assert.rejects(bare.handle('scanImports'), /没有提供官方连接器导入服务/);
  await assert.rejects(bare.handle('importServers', { picks: [] }), /没有提供官方连接器导入服务/);
});

test('官方连接器目录缺少条目时按当前宿主版本安装，已安装条目走启停', async () => {
  const calls: { spec: string; options: unknown }[] = [];
  const enabled: [string, boolean][] = [];
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async options => (options?.names === undefined || options.names.includes('@deepseek-ai/dsh-wecom'))
      ? [{ name: '@deepseek-ai/dsh-wecom', installed: true, enabled: false,
        meta: { title: { en: 'WeCom', zh: '企业微信' }, description: { en: 'WeCom description', zh: '企业微信官方说明' } } }] : [],
    installBundle: async (spec, options) => { calls.push({ spec, options }); return { application: 'applied' }; },
    setBundleEnabled: async (name, value) => { enabled.push([name, value]); return { application: 'restart-required' }; },
  };
  const manager = new McpManager({ services: { plugins } });
  const snapshot = await manager.snapshot();
  const feishu = snapshot.officialConnectors.find(item => item.id === 'feishu')!;
  assert.equal(feishu.state, 'missing');
  assert.equal(feishu.installSpec, `@deepseek-ai/dsh-feishu@${getDshRuntimeVersion()}`);
  assert.equal(snapshot.officialConnectors.find(item => item.id === 'wecom')?.state, 'installed');
  assert.deepEqual(snapshot.officialConnectors.find(item => item.id === 'wecom')?.title, { en: 'WeCom', zh: '企业微信' });
  assert.deepEqual(snapshot.officialConnectors.find(item => item.id === 'wecom')?.description, { en: 'WeCom description', zh: '企业微信官方说明' });
  assert.deepEqual(await manager.handle('officialInstall', { packageName: '@deepseek-ai/dsh-feishu' }), { restartRequired: false });
  assert.deepEqual(calls, [{ spec: `@deepseek-ai/dsh-feishu@${getDshRuntimeVersion()}`, options: {
    enabled: true, saveExact: true, expected: { name: '@deepseek-ai/dsh-feishu', version: getDshRuntimeVersion() },
  } }]);
  assert.deepEqual(await manager.handle('officialInstall', { packageName: '@deepseek-ai/dsh-wecom' }), { restartRequired: true });
  assert.deepEqual(enabled, [['@deepseek-ai/dsh-wecom', true]]);
});

test('官方连接器安装遇到构建脚本审批时先返回待批准项，确认后带批准列表重试', async () => {
  const seen: unknown[] = [];
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [],
    installBundle: async (spec, options) => {
      seen.push([spec, options]);
      return options?.approvedBuilds?.length
        ? { application: 'applied' }
        : { application: 'failed', packageResult: { kind: 'build-blocked' }, pendingBuilds: ['@larksuite/cli'] };
    },
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins } });
  assert.deepEqual(await manager.handle('officialInstall', { packageName: '@deepseek-ai/dsh-feishu' }),
    { restartRequired: false, pendingBuilds: ['@larksuite/cli'] });
  assert.deepEqual(await manager.handle('officialInstall', {
    packageName: '@deepseek-ai/dsh-feishu', approvedBuilds: ['@larksuite/cli'],
  }), { restartRequired: false });
  assert.deepEqual((seen[1] as [string, { approvedBuilds?: string[] }])[1].approvedBuilds, ['@larksuite/cli']);
});

test('连接器服务超时、取消与服务错误都转为快照提示', async () => {
  const hanging: NonNullable<McpServices['connectors']> = { ...connectors().port, watchServers: async function* (_signal: AbortSignal) { await new Promise(() => {}); } };
  const timed = new McpManager({ services: { connectors: hanging } });
  const aborted = new AbortController();
  setTimeout(() => aborted.abort(), 10);
  await assert.rejects(timed.handle('save', { name: 'docs', transport: 'http', url: 'https://example.org' }, aborted.signal), /请求已取消/);
  const erroring = new McpManager({ services: { connectors: { ...connectors().port, watchServers: () => ({
    [Symbol.asyncIterator]: () => ({ next: async () => { throw new Error('服务错误'); } }),
  }) } as NonNullable<McpServices['connectors']> } });
  const snapshot = await erroring.snapshot();
  assert.equal(snapshot.capabilities.connection, false);
  assert.match(snapshot.capabilities.issue, /服务错误/);
  const unavailable = await new McpManager({ services: { connectors: { ...connectors().port, watchServers: async function* () {
    yield { available: false as const };
  } } } }).snapshot();
  assert.equal(unavailable.capabilities.connection, false);
  assert.match(unavailable.capabilities.issue, /没有配置编辑器/);
});

test('请求取消与卸载后的操作不进入队列', async () => {
  const manager = new McpManager({ services: { connectors: connectors().port } });
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(manager.handle('save', { name: 'docs', transport: 'http', url: 'https://example.org' }, aborted.signal));
  await manager.dispose();
  await assert.rejects(manager.handle('save', { name: 'docs', transport: 'http', url: 'https://example.org' }), /连接器模块已卸载/);
  const snapshot = await manager.snapshot() as McpSnapshot;
  assert.deepEqual(snapshot.connections, []);
});

test('官方连接器按官方账号状态给出连接引导，并转发起官方连接操作', async () => {
  const started: [string, string][] = [];
  let operation: { id: string; authorizationUrl?: string } | undefined;
  let changed: (() => void) | undefined;
  const wake = () => { const resume = changed; changed = undefined; resume?.(); };
  const activation = {
    title: '连接飞书账号', body: '飞书插件已开启。连接你的飞书账号后，就可以在对话中使用它。', connect: '连接飞书',
  };
  const accounts: NonNullable<McpServices['accounts']> = {
    watch: async function* () {
      for (;;) {
        yield { accounts: [{
          key: 'feishu-account', packageName: '@deepseek-ai/dsh-feishu',
          copy: { activation }, display: { phase: 'disconnected', connect: { operation: 'link-app' } },
          ...(operation ? { operation } : {}),
        }] };
        await new Promise<void>(resolve => { changed = resolve; });
      }
    },
    start: async (key, method) => {
      started.push([key, method]);
      operation = { id: 'op-1', authorizationUrl: 'https://example.org/authorize' };
      wake();
      return 'op-1';
    },
  };
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{ name: '@deepseek-ai/dsh-feishu', installed: true, enabled: true }],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins, accounts } });
  const account = await manager.handle('officialAccount', { packageName: '@deepseek-ai/dsh-feishu' }) as {
    phase?: string; connectOperation?: string; activation?: { title?: string };
  };
  assert.equal(account.phase, 'disconnected');
  assert.equal(account.connectOperation, 'link-app');
  assert.equal(account.activation?.title, '连接飞书账号');
  const snapshot = await manager.snapshot();
  assert.equal(snapshot.officialConnectors.find(item => item.id === 'feishu')?.account?.phase, 'disconnected');
  assert.deepEqual(await manager.handle('officialConnect', { packageName: '@deepseek-ai/dsh-feishu' }),
    { operationId: 'op-1', authorizationUrl: 'https://example.org/authorize' });
  assert.deepEqual(started, [['feishu-account', 'link-app']]);
  await manager.dispose();
});

test('官方连接器详情读取官方文档并带出官方组件', async () => {
  const seen: [string, string][] = [];
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{
      name: '@deepseek-ai/dsh-feishu', installed: true, enabled: true,
      rows: [{
        rowId: 'feishu', moduleName: '@deepseek-ai/dsh-feishu', entryId: 'feishu',
        meta: {
          title: { zh: '飞书', en: 'Feishu' },
          description: { zh: '飞书组件说明', en: 'Feishu component' },
        },
      }],
    }],
    readBundleDetail: async (name, language) => {
      seen.push([name, language]);
      return { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![预览](preview.zh.svg)\n\n正文' };
    },
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins } });
  const snapshot = await manager.snapshot();
  assert.deepEqual(snapshot.officialConnectors.find(item => item.id === 'feishu')?.components, [{
    id: 'feishu', moduleName: '@deepseek-ai/dsh-feishu', running: true,
    title: { zh: '飞书', en: 'Feishu' },
    description: { zh: '飞书组件说明', en: 'Feishu component' },
  }]);
  assert.deepEqual(await manager.handle('officialDetail', {
    packageName: '@deepseek-ai/dsh-feishu', language: 'zh-CN',
  }), { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![预览](preview.zh.svg)\n\n正文' });
  assert.deepEqual(seen, [['@deepseek-ai/dsh-feishu', 'zh-CN']]);
  await manager.dispose();
});

test('官方连接启动后先返回操作标识，稍后到达的授权页由快照带出', async () => {
  let operation: { id: string; authorizationUrl?: string } | undefined;
  let changed: (() => void) | undefined;
  const wake = () => { const resume = changed; changed = undefined; resume?.(); };
  const activation = {
    title: '连接飞书账号', body: '连接你的飞书账号', connect: '连接飞书',
  };
  const accounts: NonNullable<McpServices['accounts']> = {
    watch: async function* () {
      for (;;) {
        yield { accounts: [{
          key: 'feishu-account', packageName: '@deepseek-ai/dsh-feishu',
          copy: { activation }, display: { phase: 'disconnected', connect: { operation: 'link-app' } },
          ...(operation ? { operation } : {}),
        }] };
        await new Promise<void>(resolve => { changed = resolve; });
      }
    },
    start: async () => {
      operation = { id: 'op-late' };
      wake();
      return 'op-late';
    },
  };
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{ name: '@deepseek-ai/dsh-feishu', installed: true, enabled: true }],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins, accounts } });
  assert.deepEqual(await manager.handle('officialConnect', { packageName: '@deepseek-ai/dsh-feishu' }),
    { operationId: 'op-late' });
  operation = { id: 'op-late', authorizationUrl: 'https://example.org/authorize' };
  wake();
  await new Promise(resolve => setTimeout(resolve, 20));
  const account = (await manager.snapshot()).officialConnectors
    .find(item => item.id === 'feishu')?.account;
  assert.equal(account?.operationId, 'op-late');
  assert.equal(account?.authorizationUrl, 'https://example.org/authorize');
  await manager.dispose();
});

test('未安装的官方连接器用本地目录文案展示，缺少宿主详情文档不算读取失败', async () => {
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [],
    readBundleDetail: async () => {
      const error = new Error('No such bundle: @deepseek-ai/dsh-feishu') as Error & { code: string };
      error.code = 'plugin-manager/unknown-bundle';
      throw error;
    },
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const fetchStub = (async () => new Response('not found', { status: 404 })) as typeof fetch;
  const manager = new McpManager({ services: { plugins, fetch: fetchStub } });
  const snapshot = await manager.snapshot();
  const view = snapshot.officialConnectors.find(item => item.id === 'feishu');
  assert.equal(view?.state, 'missing');
  assert.deepEqual(view?.title, { zh: '飞书', en: 'Feishu' });
  assert.deepEqual(view?.description, {
    zh: '在对话中使用飞书文档、消息及其他已授权的功能。',
    en: 'Use Feishu documents, messages, and other authorized features in conversations.',
  });
  assert.deepEqual(await manager.handle('officialDetail', {
    packageName: '@deepseek-ai/dsh-feishu', language: 'zh-CN',
  }), { status: 'none' });
  await manager.dispose();
});

test('未安装官方连接器从 npm CDN 读取详情并内联图片', async () => {
  const seen: string[] = [];
  const fetchStub = (async (input: RequestInfo | URL) => {
    const url = String(input);
    seen.push(url);
    if (url.endsWith('/locale/zh.json')) return new Response(JSON.stringify({ meta: { detail: 'docs/DETAIL.zh.md' } }), { status: 200 });
    if (url.endsWith('/docs/DETAIL.zh.md')) return new Response('![预览](preview.zh.svg)\n\n正文', { status: 200 });
    if (url.endsWith('/docs/preview.zh.svg')) return new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [],
    readBundleDetail: async () => {
      const error = new Error('No such bundle: @deepseek-ai/dsh-feishu') as Error & { code: string };
      error.code = 'plugin-manager/unknown-bundle';
      throw error;
    },
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const manager = new McpManager({ services: { plugins, fetch: fetchStub } });
  const detail = await manager.handle('officialDetail', {
    packageName: '@deepseek-ai/dsh-feishu', language: 'zh-CN',
  }) as { status: string; path?: string; markdown?: string; images?: Record<string, string> };
  assert.equal(detail.status, 'found');
  assert.equal(detail.path, 'docs/DETAIL.zh.md');
  assert.equal(detail.markdown, '![预览](preview.zh.svg)\n\n正文');
  assert.equal(detail.images?.['preview.zh.svg'],
    `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`);
  assert.ok(seen.some(url => url.includes('@deepseek-ai/dsh-feishu@')));
  assert.ok(seen.some(url => url.endsWith('/docs/preview.zh.svg')));
  await manager.dispose();
});

test('npm CDN 详情拒绝越界文档与图片路径，并在没有 locale 时回退 README', async () => {
  const fetchBad = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/locale/en.json')) return new Response(JSON.stringify({ meta: { detail: '../secret.md' } }), { status: 200 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  await assert.rejects(readNpmConnectorDetail('@deepseek-ai/x', '1.0.0', 'en', fetchBad), /meta\.detail/);
  const seen: string[] = [];
  const fetchReadme = (async (input: RequestInfo | URL) => {
    const url = String(input);
    seen.push(url);
    if (url.endsWith('/README.md')) return new Response('![越界](../x.svg)![正常](img/a.svg)', { status: 200 });
    if (url.endsWith('/img/a.svg')) return new Response('<svg/>', { status: 200 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  const detail = await readNpmConnectorDetail('@deepseek-ai/x', '1.0.0', 'en', fetchReadme);
  assert.equal(detail.status, 'found');
  assert.equal(detail.path, 'README.md');
  assert.ok(detail.images?.['img/a.svg']?.startsWith('data:image/svg+xml;base64,'));
  assert.equal(detail.images?.['../x.svg'], undefined);
  assert.ok(!seen.some(url => url.endsWith('/x.svg')));
});

test('官方账号服务每次解析为新代理时仍只保留一个监听', async () => {
  let watches = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const activation = {
    title: '连接飞书账号', body: '飞书插件已开启。连接你的飞书账号后，就可以在对话中使用它。', connect: '连接飞书',
  };
  const entry = (phase: 'checking' | 'disconnected') => ({
    account: {
      key: 'feishu-account', packageName: '@deepseek-ai/dsh-feishu',
      copy: { activation },
      ...(phase === 'disconnected' ? { display: { phase, connect: { operation: 'link-app' } } } : { display: { phase } }),
    },
  });
  const accounts = () => ({
    watch: async function* () {
      watches += 1;
      yield { accounts: [entry('checking').account] };
      await gate;
      yield { accounts: [entry('disconnected').account] };
      await new Promise(() => {});
    },
  });
  const plugins: NonNullable<McpServices['plugins']> = {
    listBundles: async () => [{ name: '@deepseek-ai/dsh-feishu', installed: true, enabled: true }],
    installBundle: async () => ({ application: 'applied' }),
    setBundleEnabled: async () => ({ application: 'applied' }),
  };
  const ctx = { get: (key: string) => key === 'connectorAccounts' ? accounts() : undefined };
  const manager = new McpManager({ ctx: ctx as unknown as Context, services: { plugins } });
  await manager.snapshot();
  await manager.snapshot();
  assert.equal(watches, 1);
  release();
  await new Promise(resolve => setTimeout(resolve, 50));
  const snapshot = await manager.snapshot();
  assert.equal(snapshot.officialConnectors.find(item => item.id === 'feishu')?.account?.phase, 'disconnected');
  await manager.dispose();
});
