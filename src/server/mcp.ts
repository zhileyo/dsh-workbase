import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot';
import { z } from 'zod';
import {
  builtinMcpSource, mcpDefaults, mcpOfficialConnectorMeta, mcpOfficialConnectors, mcpRedactedConfig, mcpServerDraftSchema,
  type McpConfig, type McpConnectionView, type McpDraftRow, type McpImportOutcome, type McpImportPick,
  type McpImportSourceView, type McpLocalizedText, type McpOfficialConnectorAccountButton, type McpOfficialConnectorAccountView,
  type McpOfficialConnectorComponentView, type McpOfficialConnectorDetailView, type McpOfficialConnectorView,
  type McpServerDraft, type McpSnapshot, type McpSource, type McpState,
} from '../shared/mcp.js';
import {
  credentialRef, draftFromEntry, validateDraft,
  type DraftProblem, type JsonRecord, type JsonValue,
} from './mcp-form.js';
import { marketSourceAllowed } from './mcp-market.js';
import { McpMarketCache } from './mcp-market-cache.js';
import { readNpmConnectorDetail } from './official-detail.js';

interface CustomServerPort {
  id: string; name: string; state: 'on' | 'off' | 'failed'; error?: string;
  raw?: JsonRecord; inherited: boolean;
}
type CustomServersListPort =
  | { available: false }
  | { available: true; revision: string; servers: readonly CustomServerPort[] };
interface ConnectorsPort {
  watchServers(signal: AbortSignal): AsyncIterable<CustomServersListPort>;
  saveServer(draft: McpServerDraft, revision: string, id?: string): Promise<void>;
  removeServer(id: string, revision: string): Promise<void>;
  setServerEnabled(id: string, enabled: boolean, revision: string): Promise<void>;
  scanImports?(): Promise<readonly McpImportSourceView[]>;
  importServers?(picks: readonly McpImportPick[]): Promise<readonly McpImportOutcome[]>;
}
interface ManagedStatusPort { state: string; lastError?: string; reason?: string }
interface ManagedAuthorizationPort { id?: string; authorizationUrl?: string; phase?: string }
interface ManagedServerPort {
  name: string; configured: boolean; status: ManagedStatusPort; authorization?: ManagedAuthorizationPort;
}
interface McpManagerPort {
  list(): readonly ManagedServerPort[];
  restart?(name: string): Promise<void>;
  startAuthorization?(name: string): Promise<ManagedAuthorizationPort>;
  cancelAuthorization?(name: string, id: string): Promise<void>;
  signOut?(name: string): Promise<void>;
}
interface CredentialsPort { unset(ref: string): Promise<void> }
interface ConnectorAccountPort {
  key: string; packageName?: string;
  copy: {
    title?: McpLocalizedText; hint?: McpLocalizedText;
    activation: { title: McpLocalizedText; body: McpLocalizedText; connect: McpLocalizedText };
  };
  display: {
    phase: string; status?: McpLocalizedText; detail?: McpLocalizedText;
    notes?: readonly { text: McpLocalizedText; button?: McpOfficialConnectorAccountButton }[];
    failure?: { text: McpLocalizedText; details?: readonly string[] };
    buttons?: readonly McpOfficialConnectorAccountButton[];
    connect?: { operation?: string };
  };
  operation?: { id?: string; authorizationUrl?: string };
  result?: { id?: string; outcome?: string };
}
interface ConnectorAccountsPort {
  watch(signal: AbortSignal): AsyncIterable<{ accounts: readonly ConnectorAccountPort[] }>;
  start(key: string, operation: string): Promise<string>;
  cancel?(key: string, id: string): Promise<void>;
}
interface BundleRowPort {
  rowId: string; moduleName: string; entryId?: string;
  meta?: { title?: McpLocalizedText; description?: McpLocalizedText };
}
interface BundlePort {
  name: string; installed?: boolean; enabled?: boolean; version?: string;
  availability?: 'installation' | 'profile' | 'missing';
  readOnlyReason?: string;
  error?: { code?: string; diagnostic?: string };
  installTarget?: { spec: string; version: string };
  meta?: { title?: McpLocalizedText; description?: McpLocalizedText };
  description?: string;
  rows?: readonly BundleRowPort[];
}
interface BundleDetailPort { status: 'found' | 'none'; path?: string; markdown?: string }
interface ChangeResultPort {
  application: string;
  error?: { code?: string; diagnostic?: string };
  packageResult?: { kind?: string };
  pendingBuilds?: string[];
}
interface PluginManagerPort {
  listBundles(options?: { names?: readonly string[] }): Promise<readonly BundlePort[]>;
  readBundleDetail?(name: string, language: string): Promise<BundleDetailPort>;
  installBundle(spec: string, options?: {
    enabled?: boolean; saveExact?: boolean; expected?: { name: string; version: string }; approvedBuilds?: string[];
  }): Promise<ChangeResultPort>;
  removeBundle?(name: string): Promise<ChangeResultPort>;
  setBundleEnabled(name: string, enabled: boolean): Promise<ChangeResultPort>;
}

/** 可注入的服务替身，仅用于测试；生产只从宿主服务取。 */
export interface McpServices {
  connectors?: ConnectorsPort;
  manager?: McpManagerPort;
  credentials?: CredentialsPort;
  plugins?: PluginManagerPort;
  accounts?: ConnectorAccountsPort;
  fetch?: typeof fetch;
}
export interface McpManagerOptions { ctx?: Context; services?: McpServices; home?: string }

const inputObject = z.record(z.string(), z.unknown());
const SERVER_READ_TIMEOUT_MS = 4000;
const CREDENTIAL_VALUE = /^\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
const BEARER_REF = /^Bearer \$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
const BEARER_LITERAL = /^Bearer (.+)$/;
const sourceInputSchema = z.object({
  id: z.string().min(1).optional(), name: z.string().trim().min(1).max(80),
  url: z.string().trim().min(1).max(1000), enabled: z.boolean().default(true),
});
const storedSourceSchema = z.object({
  id: z.string().min(1), name: z.string().trim().min(1).max(80), url: z.string().trim().min(1).max(1000),
  enabled: z.boolean(), builtin: z.boolean().optional(),
});
const storedSourcesSchema = z.object({ sources: z.array(storedSourceSchema) });

const draftProblemText: Record<DraftProblem, string> = {
  'name-invalid': '名称只能包含字母、数字、- 和 _，且长度为 1–32',
  'name-taken': '名称与已有连接器冲突',
  'url-invalid': '请输入合法的 HTTP/HTTPS 地址',
  'command-missing': '请填写命令',
  'token-missing': '请填写令牌',
  'row-key-missing': '请填写请求头或环境变量名',
  'row-key-duplicate': '请求头、环境变量名或凭据引用重复',
  'row-key-reserved': '请求头或环境变量名不能使用保留键 __jsExpr',
  'row-secret-missing': '请填写密钥值',
  'authorization-header': '使用认证时不能再添加 Authorization 请求头',
  'name-oauth': 'OAuth 连接器名称只能使用小写字母、数字和 -，且以字母开头',
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function problemList(problems: readonly string[]): string {
  return problems.map(problem => draftProblemText[problem as DraftProblem] ?? problem).join('；');
}

function refusalText(message: string): string {
  const problems = /^the server cannot be saved: (.+)$/.exec(message);
  if (problems) return `连接器无法保存：${problemList(problems[1]!.split(', '))}`;
  if (message.startsWith('custom MCP servers need ')) {
    return '官方连接器管理服务不可用：需要配置编辑器、插件管理器、凭据与 MCP 管理器';
  }
  if (message.startsWith('the server row cannot be edited')) return '无法编辑该连接器条目：它已不存在、无法由表单读取，或草稿修改了名称';
  if (message.startsWith('the profile patch does not add this server row')) return '该连接器由官方套装提供，只能停用不能移除';
  if (message.startsWith('the server names a credential reference')) return '草稿引用了当前条目未使用的凭据';
  if (message.startsWith('the server would share the credential reference')) return '该连接器会与其他连接器共用凭据引用';
  if (message === 'the server row is gone') return '连接器条目已不存在，请刷新后重试';
  if (message === 'the server row changed') return '连接器配置已变化，请刷新后重试';
  return message ? `官方连接器服务拒绝了操作：${message}` : '官方连接器服务拒绝了操作';
}

function connectorFailure(error: unknown): Error {
  const value = error as { code?: string; message?: string };
  const message = typeof value?.message === 'string' ? value.message : messageOf(error);
  if (value?.code === 'connectors/conflict') return new Error('连接器配置已变化，请刷新后重试');
  if (value?.code === 'connectors/refused') return new Error(refusalText(message));
  if (message.startsWith('the server ')) return new Error(refusalText(message));
  return new Error(message ? `官方连接器服务拒绝了操作：${message}` : '官方连接器服务拒绝了操作');
}

function placeholder(ref: string): string {
  return `\${credential:${ref}}`;
}

function draftRowRef(name: string, prefix: 'HEADER' | 'ENV', row: McpDraftRow): string {
  return row.ref ?? credentialRef(name, `${prefix}_${row.key.trim()}`);
}

function scanRefs(value: JsonValue | undefined, refs: Set<string>): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
      if (match[1]) refs.add(match[1]);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) scanRefs(item, refs);
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) scanRefs(item, refs);
  }
}

/** 官方条目里出现的全部凭据引用（url/headers/command/args/env/cwd）。 */
function entryRefs(raw: JsonRecord): string[] {
  const refs = new Set<string>();
  for (const value of [raw['url'], raw['headers'], raw['command'], raw['args'], raw['env'], raw['cwd']]) scanRefs(value, refs);
  return [...refs];
}

function revisionNumber(revision: string, id: string): number {
  return createHash('sha256').update(`${revision}:${id}`).digest().readUInt32BE(0);
}

function failureText(reason: string | undefined): string {
  switch (reason) {
    case 'load': return '连接器加载失败';
    case 'cleanup': return '连接器清理未确认，需要重启宿主';
    case 'gave-up': return '重连次数已用尽';
    case 'reconnect-disabled': return '连接已断开，自动重连已停用';
    case 'unclosed-generation': return '上次连接未完全关闭';
    default: return '连接失败';
  }
}

/** 官方条目配置映射回旧面板使用的 McpConfig 视图。 */
function configFromEntry(row: CustomServerPort, draft = draftFromEntry(row.name, row.raw ?? {})): McpConfig {
  const headers: Record<string, string> = {};
  for (const item of draft.headers) {
    headers[item.key] = item.secret ? placeholder(draftRowRef(row.name, 'HEADER', item)) : item.value;
  }
  const env: Record<string, string> = {};
  for (const item of draft.env) {
    env[item.key] = item.secret ? placeholder(draftRowRef(row.name, 'ENV', item)) : item.value;
  }
  let auth: McpConfig['auth'] = 'none';
  let keyHeader = 'X-API-Key';
  if (draft.transport === 'streamable-http') {
    if (draft.auth === 'token') {
      auth = 'bearer';
      headers['Authorization'] = `Bearer ${placeholder(draft.tokenRef ?? credentialRef(row.name, 'TOKEN'))}`;
    } else if (draft.auth === 'oauth') {
      auth = 'oauth';
    } else {
      const secret = draft.headers.find(item => item.secret);
      if (secret !== undefined) { auth = 'api-key'; keyHeader = secret.key; }
    }
  }
  return {
    name: row.name,
    description: '',
    transport: draft.transport === 'stdio' ? 'stdio' : 'http',
    url: draft.url,
    command: draft.command,
    args: [...draft.args],
    env,
    cwd: draft.cwd,
    headers,
    auth,
    oauthClientId: draft.clientId,
    oauthScope: draft.scope,
    keyHeader,
    scope: 'global',
    projectIds: [],
    enabled: row.state !== 'off',
    injection: mcpDefaults.injection,
    timeoutSeconds: mcpDefaults.timeoutSeconds,
    autoReconnect: mcpDefaults.autoReconnect,
  };
}

function stateOf(
  row: CustomServerPort, managed: ManagedServerPort | undefined, managerReady: boolean, managerIssue: string,
): { state: McpState; issue: string; authorizationUrl: string } {
  if (row.state === 'off') return { state: 'disabled', issue: '', authorizationUrl: '' };
  if (row.state === 'failed') return { state: 'error', issue: row.error?.trim() || '连接器加载失败', authorizationUrl: '' };
  if (!managerReady) return { state: 'unavailable', issue: managerIssue, authorizationUrl: '' };
  if (managed === undefined) return { state: 'unknown', issue: '', authorizationUrl: '' };
  const status = managed.status;
  const lastError = typeof status.lastError === 'string' ? status.lastError.trim() : '';
  switch (status.state) {
    case 'connected': return { state: 'connected', issue: '', authorizationUrl: '' };
    case 'connecting': return { state: 'connecting', issue: '', authorizationUrl: '' };
    case 'reconnecting': return { state: 'connecting', issue: lastError, authorizationUrl: '' };
    case 'waiting-authorization': return {
      state: 'auth',
      issue: lastError || '等待 OAuth 授权，可打开授权页或取消',
      authorizationUrl: managed.authorization?.authorizationUrl ?? '',
    };
    case 'waiting-credentials': return { state: 'error', issue: lastError || '缺少连接凭据', authorizationUrl: '' };
    case 'failed': return { state: 'error', issue: lastError || failureText(status.reason), authorizationUrl: '' };
    case 'disabled': return { state: 'disabled', issue: '', authorizationUrl: '' };
    case 'closed': return { state: 'error', issue: '连接已关闭', authorizationUrl: '' };
    default: return { state: 'unknown', issue: '', authorizationUrl: '' };
  }
}

function viewOf(
  row: CustomServerPort, revision: string, managed: ManagedServerPort | undefined,
  managerReady: boolean, managerIssue: string,
): McpConnectionView {
  const raw = row.raw ?? {};
  const draft = draftFromEntry(row.name, raw);
  const config = configFromEntry(row, draft);
  const refs = entryRefs(raw);
  const mapped = stateOf(row, managed, managerReady, managerIssue);
  const view: McpConnectionView = {
    ...config,
    id: row.id,
    prefix: row.name,
    installedAt: 0,
    revision: revisionNumber(revision, row.id),
    credentialRefs: refs,
    hasSecret: refs.length > 0 || raw['oauth'] !== undefined,
    disabledTools: [],
    state: mapped.state,
    issue: mapped.issue,
    tools: [],
    busy: mapped.state === 'connecting',
    draft,
    serverRevision: revision,
    inherited: row.inherited,
  };
  if (mapped.authorizationUrl !== '') view.authorizationUrl = mapped.authorizationUrl;
  return view;
}

/**
 * 旧面板只保留原有 UI 与旧的 McpSnapshot / 方法契约；服务端以官方 connectors / mcpManager /
 * credentials / pluginManager 为唯一后端：自定义连接器的读写、启停与导入走 connectors，
 * 连接状态与重连/OAuth 走 mcpManager，官方连接器的列表、安装与启停走 pluginManager。
 * 市场来源与市场目录沿用工作台原有的来源配置和缓存，自行实现只保留在来源配置与目录缓存这一层。
 */
export class McpManager {
  private tail: Promise<unknown> = Promise.resolve();
  private stopped = false;
  private active: AbortSignal | undefined;
  private sources: McpSource[] = [];
  private readonly lifecycle = new AbortController();
  private readonly sourcesFile: string;
  private readonly legacyFile: string;
  private readonly marketCache: McpMarketCache;
  private readonly ready: Promise<void>;
  private accountView: readonly ConnectorAccountPort[] = [];
  private accountWatch: Promise<void> | undefined;
  private accountError = '';
  private readonly accountWaiters = new Set<() => void>();
  constructor(private readonly options: McpManagerOptions) {
    const home = options.home ?? path.join(tmpdir(), 'dsh-workbase-mcp', randomUUID());
    this.sourcesFile = path.join(home, 'workbase', 'mcp-sources.json');
    this.legacyFile = path.join(home, 'workbase', 'mcp.json');
    this.marketCache = new McpMarketCache(path.join(home, 'workbase', 'mcp-market.json'), this.lifecycle.signal);
    this.ready = this.initialize();
    void this.ready.catch(() => undefined);
  }

  private service<T>(fake: T | undefined, host: string): T | undefined {
    if (fake) return fake;
    const ctx = this.options.ctx;
    if (!ctx) return undefined;
    try {
      return (ctx as unknown as { get(key: string): unknown }).get(host) as T | undefined;
    } catch {
      return undefined;
    }
  }
  private connectors() { return this.service<ConnectorsPort>(this.options.services?.connectors, 'connectors'); }
  private manager() { return this.service<McpManagerPort>(this.options.services?.manager, 'mcpManager'); }
  private credentials() { return this.service<CredentialsPort>(this.options.services?.credentials, 'credentials'); }
  private plugins() { return this.service<PluginManagerPort>(this.options.services?.plugins, 'pluginManager'); }
  private connectorAccounts() {
    return this.service<ConnectorAccountsPort>(this.options.services?.accounts, 'connectorAccounts');
  }

  private startAccountsWatch(): ConnectorAccountsPort | undefined {
    const accounts = this.connectorAccounts();
    if (!accounts) return undefined;
    // ctx.get() 每次返回新的追踪代理，不能用对象身份判断是否已在监听；只保证同一时间
    // 有一个 watch，否则每次 snapshot 都会新建订阅并触发官方账号重新检查，状态永远停在 checking。
    if (this.accountWatch !== undefined) return accounts;
    this.accountWatch = (async () => {
      try {
        for await (const view of accounts.watch(this.lifecycle.signal)) {
          this.accountView = view.accounts;
          this.accountError = '';
          this.wakeAccounts();
        }
      } catch (error) {
        if (!this.lifecycle.signal.aborted) this.accountError = messageOf(error);
      } finally {
        this.accountWatch = undefined;
        this.wakeAccounts();
      }
    })();
    void this.accountWatch.catch(() => undefined);
    return accounts;
  }

  private wakeAccounts(): void {
    for (const wake of this.accountWaiters) wake();
    this.accountWaiters.clear();
  }

  private async waitForAccounts(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (predicate()) return true;
      if (this.stopped || this.lifecycle.signal.aborted) return false;
      const left = deadline - Date.now();
      if (left <= 0) return false;
      await new Promise<void>(resolve => {
        let timer: NodeJS.Timeout;
        const wake = () => {
          clearTimeout(timer);
          this.accountWaiters.delete(wake);
          resolve();
        };
        timer = setTimeout(wake, left);
        timer.unref?.();
        this.accountWaiters.add(wake);
      });
    }
  }

  private officialAccountOf(packageName: string): McpOfficialConnectorAccountView | undefined {
    const entry = this.accountView.find(item => item.packageName === packageName);
    if (!entry) return undefined;
    const phase = entry.display.phase;
    const view: McpOfficialConnectorAccountView = {
      phase: phase === 'checking' || phase === 'connecting' || phase === 'connected'
        || phase === 'disconnected' || phase === 'unavailable' ? phase : 'unavailable',
      activation: {
        title: entry.copy.activation.title,
        body: entry.copy.activation.body,
        connect: entry.copy.activation.connect,
      },
    };
    if (entry.copy.title !== undefined) view.title = entry.copy.title;
    if (entry.copy.hint !== undefined) view.hint = entry.copy.hint;
    if (entry.display.status !== undefined) view.status = entry.display.status;
    if (entry.display.detail !== undefined) view.detail = entry.display.detail;
    if (entry.display.notes?.length) view.notes = entry.display.notes.map(note => ({ ...note }));
    if (entry.display.failure) view.failure = {
      text: entry.display.failure.text,
      ...(entry.display.failure.details ? { details: [...entry.display.failure.details] } : {}),
    };
    if (entry.display.buttons?.length) view.buttons = entry.display.buttons.map(button => ({ ...button }));
    if (entry.display.connect?.operation) view.connectOperation = entry.display.connect.operation;
    if (entry.operation?.id) view.operationId = entry.operation.id;
    if (entry.operation?.authorizationUrl) view.authorizationUrl = entry.operation.authorizationUrl;
    return view;
  }

  private async officialAccount(params: Record<string, unknown>): Promise<McpOfficialConnectorAccountView | null> {
    const packageName = z.string().parse(params.packageName);
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    if (!this.startAccountsWatch()) return null;
    if (!this.officialAccountOf(packageName)) {
      await this.waitForAccounts(() => this.officialAccountOf(packageName) !== undefined, 2500);
    }
    return this.officialAccountOf(packageName) ?? null;
  }

  private async officialConnect(params: Record<string, unknown>): Promise<{ operationId?: string; authorizationUrl?: string }> {
    const packageName = z.string().parse(params.packageName);
    const requested = params.operation === undefined ? undefined : z.string().min(1).parse(params.operation);
    return this.startOfficialOperation(packageName, requested);
  }

  private async startOfficialOperation(packageName: string, requested?: string): Promise<{ operationId?: string; authorizationUrl?: string }> {
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    const accounts = this.startAccountsWatch();
    if (!accounts) throw new Error('当前宿主没有提供官方连接器账号服务');
    if (!this.accountView.some(item => item.packageName === packageName)) {
      await this.waitForAccounts(() => this.accountView.some(item => item.packageName === packageName), 2500);
    }
    const entry = this.accountView.find(item => item.packageName === packageName);
    if (!entry) throw new Error('官方连接器账号尚未就绪，请稍后重试');
    if (entry.display.phase === 'connected') return {};
    const operation = requested ?? entry.display.connect?.operation;
    if (!operation) throw new Error('当前连接器没有可用的连接操作');
    let id: string;
    try {
      id = await accounts.start(entry.key, operation);
    } catch (error) {
      throw new Error(`发起连接失败：${messageOf(error)}`);
    }
    // 授权页可能在启动后很久才由 CLI 或远端返回；只确认操作已登记，URL 由客户端按快照跟踪并自动打开一次。
    await this.waitForAccounts(() => {
      const current = this.accountView.find(item => item.packageName === packageName);
      return current?.operation?.id === id || current?.result?.id === id;
    }, 1500);
    const current = this.accountView.find(item => item.packageName === packageName);
    const authorizationUrl = current?.operation?.id === id ? current.operation.authorizationUrl : undefined;
    return { operationId: id, ...(authorizationUrl ? { authorizationUrl } : {}) };
  }

  private async officialAccountAction(params: Record<string, unknown>): Promise<{ authorizationUrl?: string }> {
    const packageName = z.string().parse(params.packageName);
    const kind = z.enum(['cancel', 'open']).parse(params.kind);
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    const accounts = this.startAccountsWatch();
    if (!accounts) throw new Error('当前宿主没有提供官方连接器账号服务');
    if (!this.accountView.some(item => item.packageName === packageName)) {
      await this.waitForAccounts(() => this.accountView.some(item => item.packageName === packageName), 2500);
    }
    const entry = this.accountView.find(item => item.packageName === packageName);
    if (!entry) throw new Error('官方连接器账号尚未就绪，请稍后重试');
    if (kind === 'open') return entry.operation?.authorizationUrl ? { authorizationUrl: entry.operation.authorizationUrl } : {};
    const id = entry.operation?.id;
    if (!id) throw new Error('当前没有可取消的账号操作');
    if (typeof accounts.cancel !== 'function') throw new Error('当前宿主不支持取消账号操作');
    await accounts.cancel(entry.key, id);
    return {};
  }

  private async officialDetail(params: Record<string, unknown>): Promise<McpOfficialConnectorDetailView> {
    await this.ready;
    const packageName = z.string().parse(params.packageName);
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    const language = z.string().trim().min(1).max(35).parse(params.language ?? 'zh');
    const plugins = this.plugins();
    if (!plugins) throw new Error('当前宿主没有提供官方插件管理服务，无法读取官方连接器详情');
    if (typeof plugins.readBundleDetail !== 'function') throw new Error('当前宿主不支持读取官方连接器详情');
    try {
      const detail = await plugins.readBundleDetail(packageName, language);
      if (detail.status !== 'found') return { status: 'none' };
      return { status: 'found', ...(detail.path !== undefined ? { path: detail.path } : {}), markdown: detail.markdown ?? '' };
    } catch (error) {
      // 宿主只列出已安装或随安装提供的组合包；未安装时按官方 plugin-detail 规则从 npm CDN 读取。
      const unknown = (error as { code?: string })?.code === 'plugin-manager/unknown-bundle'
        || /^No such bundle:/.test(messageOf(error));
      if (!unknown) throw new Error(`官方连接器详情读取失败：${messageOf(error)}`);
      let installed = true;
      try {
        installed = (await plugins.listBundles({ names: [packageName] })).some(entry => entry.name === packageName);
      } catch { /* 列表也读不到时保留原始失败，不把损坏安装当作未安装去读 CDN。 */ }
      if (installed) throw new Error(`官方连接器详情读取失败：${messageOf(error)}`);
      let version: string;
      try { version = getDshRuntimeVersion(); } catch { return { status: 'none' }; }
      try {
        return await readNpmConnectorDetail(packageName, version, language, this.options.services?.fetch ?? fetch);
      } catch (cdnError) {
        throw new Error(`官方连接器详情读取失败：${messageOf(cdnError)}`);
      }
    }
  }

  private async initialize(): Promise<void> {
    const current = await this.readSources(this.sourcesFile);
    const loaded = current ?? await this.readSources(this.legacyFile) ?? [];
    const existing = loaded.find(source => source.url === builtinMcpSource.url || source.id === builtinMcpSource.id);
    const builtin: McpSource = { ...builtinMcpSource, id: existing?.id ?? builtinMcpSource.id, enabled: existing?.enabled ?? true };
    const sources = [...loaded.filter(source => source !== existing), builtin];
    if (current === undefined || existing?.name !== builtin.name || existing.url !== builtin.url) await this.persistSources(sources);
    else this.sources = sources;
    await this.marketCache.load();
  }

  private async readSources(file: string): Promise<McpSource[] | undefined> {
    try {
      const data = storedSourcesSchema.parse(JSON.parse(await readFile(file, 'utf8')));
      return data.sources.map(source => source.builtin === true ? { ...source, builtin: true } : source);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new Error('连接器市场来源读取失败，原文件未改写');
    }
  }

  private async persistSources(sources: McpSource[]): Promise<void> {
    await mkdir(path.dirname(this.sourcesFile), { recursive: true, mode: 0o700 });
    const temp = `${this.sourcesFile}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify({ version: 1, sources }), { mode: 0o600, flag: 'wx' });
      await rename(temp, this.sourcesFile);
    } finally { await rm(temp, { force: true }); }
    this.sources = sources;
  }

  private queue<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const run = async (): Promise<T> => {
      await this.ready;
      if (signal?.aborted) throw new Error('请求已取消');
      if (this.stopped) throw new Error('连接器模块已卸载');
      this.active = signal;
      try { return await task(); }
      finally { this.active = undefined; }
    };
    const result = this.tail.then(run, run);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }

  private async readServers(connectors: ConnectorsPort, signal?: AbortSignal): Promise<{
    available: boolean; revision: string; servers: CustomServerPort[]; issue: string;
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SERVER_READ_TIMEOUT_MS);
    timer.unref?.();
    const merged = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const iterator = connectors.watchServers(merged)[Symbol.asyncIterator]();
      let list: CustomServersListPort;
      try {
        const aborted = new Promise<never>((_, reject) => {
          const stop = () => reject(new Error('aborted'));
          if (merged.aborted) stop();
          else merged.addEventListener('abort', stop, { once: true });
        });
        aborted.catch(() => {});
        const next = await Promise.race([iterator.next(), aborted]);
        if (next.done) throw new Error('官方连接器服务未返回配置列表');
        list = next.value;
      } finally {
        // 关闭订阅不等待：不配合取消的宿主订阅会让 return() 永远挂起。
        try { void Promise.resolve(iterator.return?.()).catch(() => {}); } catch { /* 关闭订阅失败不影响已读到的列表。 */ }
      }
      if (!list.available) return { available: false, revision: '', servers: [], issue: '宿主没有配置编辑器，无法管理自定义连接器' };
      return { available: true, revision: list.revision, servers: [...list.servers], issue: '' };
    } catch (error) {
      if (signal?.aborted) throw new Error('请求已取消');
      if (controller.signal.aborted) return { available: false, revision: '', servers: [], issue: '官方连接器服务响应超时' };
      return { available: false, revision: '', servers: [], issue: messageOf(error) };
    } finally {
      clearTimeout(timer);
    }
  }

  private async officialConnectors(plugins: PluginManagerPort | undefined): Promise<{ views: McpOfficialConnectorView[]; issue: string }> {
    if (!plugins) return { views: [], issue: '当前宿主没有提供官方插件管理服务，无法读取官方连接器' };
    try {
      const bundles = await plugins.listBundles({ names: mcpOfficialConnectors.map(item => item.packageName) });
      const views: McpOfficialConnectorView[] = mcpOfficialConnectors.map(item => {
        const bundle = bundles.find(entry => entry.name === item.packageName);
        const state: McpOfficialConnectorView['state'] = bundle?.installed !== true ? 'missing' : bundle.enabled ? 'enabled' : 'installed';
        const view: McpOfficialConnectorView = { id: item.id, packageName: item.packageName, state };
        if (bundle?.version !== undefined) view.version = bundle.version;
        const rows = bundle?.rows ?? [];
        const error = bundle?.error;
        let issue: McpOfficialConnectorView['issue'];
        if (error?.code === 'incompatible-version') issue = 'incompatible-version';
        else if (error?.code === 'unsupported-platform') issue = 'unsupported-platform';
        else if (bundle?.installed && bundle.availability === 'missing') issue = 'missing-files';
        else if (error) issue = bundle?.enabled && rows.every(row => row.entryId === undefined) ? 'not-running' : 'load-error';
        else if (bundle?.readOnlyReason) issue = 'read-only';
        if (issue !== undefined) view.issue = issue;
        const meta = mcpOfficialConnectorMeta[item.id];
        view.title = bundle?.meta?.title ?? meta.title;
        const description = bundle?.meta?.description ?? bundle?.description ?? meta.description;
        if (description !== undefined) view.description = description;
        if (bundle?.rows?.length) {
          view.components = bundle.rows.map<McpOfficialConnectorComponentView>(row => ({
            id: row.rowId, moduleName: row.moduleName, running: row.entryId !== undefined,
            ...(row.meta?.title !== undefined ? { title: row.meta.title } : {}),
            ...(row.meta?.description !== undefined ? { description: row.meta.description } : {}),
          }));
        }
        let installSpec = bundle?.installTarget?.spec;
        if (installSpec === undefined) {
          try { installSpec = `${item.packageName}@${getDshRuntimeVersion()}`; }
          catch { /* 版本不可读时不给出安装规格，安装动作会再报错 */ }
        }
        if (installSpec !== undefined) view.installSpec = installSpec;
        return view;
      });
      return { views, issue: '' };
    } catch (error) {
      return { views: [], issue: `官方连接器列表读取失败：${messageOf(error)}` };
    }
  }

  async snapshot(signal?: AbortSignal): Promise<McpSnapshot> {
    await this.ready;
    const connectors = this.connectors(), manager = this.manager(), credentials = this.credentials(), plugins = this.plugins();
    const effective = signal ?? this.active;
    let rows: { available: boolean; revision: string; servers: CustomServerPort[]; issue: string } =
      { available: false, revision: '', servers: [], issue: '当前宿主没有提供官方连接器管理服务，无法管理连接器配置' };
    if (connectors) rows = await this.readServers(connectors, effective);
    let managed: readonly ManagedServerPort[] = [];
    let managerIssue = manager ? '' : '当前宿主没有提供官方 MCP 管理服务，无法读取连接状态';
    if (manager && managerIssue === '') {
      try { managed = manager.list(); }
      catch (error) { managerIssue = messageOf(error) || '官方 MCP 管理服务读取失败'; }
    }
    const managerReady = manager !== undefined && managerIssue === '';
    const byName = new Map(managed.map(item => [item.name, item]));
    const connections: McpConnectionView[] = [];
    this.startAccountsWatch();
    const official = await this.officialConnectors(plugins);
    // 官方连接器启用后由插件直接向 mcpManager 注册同名服务器；它们已经出现在官方连接器区，不再重复列为只读外来项。
    const officialServerNames = new Set(official.views.flatMap(view => [
      view.id, ...(view.components?.map(component => component.id) ?? []),
    ]));
    const foreign: McpSnapshot['foreign'] = [];
    if (rows.available) {
      for (const row of rows.servers) {
        if (row.raw === undefined || row.inherited) {
          if (!officialServerNames.has(row.name)) foreign.push({ name: row.name, source: '官方连接器', readonly: true });
          continue;
        }
        connections.push(viewOf(row, rows.revision, byName.get(row.name), managerReady, managerIssue));
      }
    }
    const rowNames = new Set(rows.servers.map(row => row.name));
    for (const item of managed) {
      if (!rowNames.has(item.name) && !officialServerNames.has(item.name)) {
        foreign.push({ name: item.name, source: '官方连接器', readonly: true });
      }
    }
    const officialViews = official.views.map(view => {
      const account = this.officialAccountOf(view.packageName);
      return account ? { ...view, account } : view;
    });
    const issue = [
      rows.issue,
      managerIssue,
      official.issue,
      this.accountError,
      '官方宿主不支持按会话隔离，连接器以全局作用域管理',
    ].filter(part => part !== '').join('；');
    return {
      connections,
      sources: structuredClone(this.sources),
      foreign,
      officialConnectors: officialViews,
      capabilities: {
        connection: managerReady,
        credentials: credentials !== undefined,
        oauth: managerReady && credentials !== undefined && typeof manager.startAuthorization === 'function',
        sessionIsolation: false,
        issue,
      },
      defaults: { ...mcpDefaults },
    };
  }

  async summary(): Promise<{ count: number; detail: string; errors: number }> {
    const snapshot = await this.snapshot();
    const errors = snapshot.connections.filter(item =>
      item.state === 'error' || item.state === 'auth' || item.state === 'unavailable').length
      + snapshot.officialConnectors.filter(item =>
        item.account?.phase === 'unavailable' || item.account?.failure !== undefined).length;
    // 统计已建立连接的服务：自定义连接器按运行时状态，官方连接器按账号已连接状态。
    const count = snapshot.connections.filter(item => item.state === 'connected').length
      + snapshot.officialConnectors.filter(item => item.account?.phase === 'connected').length;
    const configured = snapshot.connections.length
      + snapshot.officialConnectors.filter(item => item.state !== 'missing').length;
    return {
      count,
      detail: `${configured} 个配置${errors ? ` · ${errors} 个异常` : ''}`,
      errors,
    };
  }

  private async list(): Promise<{ connectors: ConnectorsPort; revision: string; servers: CustomServerPort[] }> {
    const connectors = this.connectors();
    if (!connectors) throw new Error('当前宿主没有提供官方连接器管理服务，无法管理连接器配置');
    const rows = await this.readServers(connectors, this.active);
    if (!rows.available) throw new Error(rows.issue || '官方连接器服务不可用');
    return { connectors, revision: rows.revision, servers: rows.servers };
  }

  private row(servers: readonly CustomServerPort[], id: unknown): CustomServerPort {
    const parsed = z.string().min(1).parse(id);
    const row = servers.find(item => item.id === parsed);
    if (!row || row.raw === undefined) throw new Error('连接器条目已不存在或无法读取，请刷新后重试');
    if (row.inherited) throw new Error('该连接器由官方套装提供，只能停用不能移除');
    return row;
  }

  private async viewById(id: string): Promise<McpConnectionView | undefined> {
    const snapshot = await this.snapshot();
    return snapshot.connections.find(item => item.id === id);
  }

  private async viewByName(name: string): Promise<McpConnectionView | undefined> {
    const snapshot = await this.snapshot();
    return snapshot.connections.find(item => item.name === name);
  }

  private async save(params: Record<string, unknown>): Promise<McpConnectionView> {
    const { connectors, revision, servers } = await this.list();
    const id = typeof params.id === 'string' && params.id !== '' ? params.id : undefined;
    const previous = id === undefined ? undefined : this.row(servers, id);
    if (previous !== undefined && typeof params.revision === 'number'
      && params.revision !== revisionNumber(revision, previous.id)) {
      throw new Error('配置已更新，请重新读取后保存');
    }
    const parsed = mcpServerDraftSchema.safeParse(params.draft);
    if (!parsed.success) throw new Error('连接器字段格式无效，请检查输入');
    const draft: McpServerDraft = { ...parsed.data, name: parsed.data.name.trim() };
    if (previous !== undefined && draft.name !== previous.name) {
      throw new Error('官方连接器不支持重命名，请新建连接后移除旧条目');
    }
    const taken = servers.filter(item => item !== previous).map(item => item.name);
    const problems = validateDraft(draft, taken, previous?.raw ?? {});
    if (problems.length) throw new Error(`连接器无法保存：${problemList(problems)}`);
    try {
      await connectors.saveServer(draft, revision, previous?.id);
    } catch (error) {
      throw connectorFailure(error);
    }
    const view = await this.viewByName(draft.name);
    if (view === undefined) throw new Error('连接器条目已不存在，请刷新后重试');
    return view;
  }

  private async exportConfig(params: Record<string, unknown>): Promise<{ filename: string; content: string }> {
    const { revision, servers } = await this.list();
    const row = this.row(servers, params.id);
    const config = configFromEntry(row);
    const raw = row.raw ?? {};
    const refs = entryRefs(raw);
    const connection = {
      ...config,
      id: row.id,
      prefix: row.name,
      installedAt: 0,
      revision: revisionNumber(revision, row.id),
      credentialRefs: refs,
      hasSecret: refs.length > 0 || raw['oauth'] !== undefined,
      disabledTools: [] as string[],
    };
    return {
      filename: 'mcp.json',
      content: JSON.stringify({ mcpServers: { [config.name]: mcpRedactedConfig(connection) } }, null, 2),
    };
  }

  private async scanImports(): Promise<McpImportSourceView[]> {
    const connectors = this.connectors();
    if (!connectors?.scanImports) throw new Error('当前宿主没有提供官方连接器导入服务');
    try { return [...await connectors.scanImports()]; }
    catch (error) { throw connectorFailure(error); }
  }

  private async importServers(params: Record<string, unknown>): Promise<McpImportOutcome[]> {
    const picks = z.array(z.object({ id: z.string(), digest: z.string() })).max(500).parse(params.picks ?? []);
    const connectors = this.connectors();
    if (!connectors?.importServers) throw new Error('当前宿主没有提供官方连接器导入服务');
    try { return [...await connectors.importServers(picks)]; }
    catch (error) { throw connectorFailure(error); }
  }

  private async toggle(params: Record<string, unknown>): Promise<McpConnectionView> {
    const { connectors, revision, servers } = await this.list();
    const row = this.row(servers, params.id);
    const enabled = z.boolean().parse(params.enabled);
    try { await connectors.setServerEnabled(row.id, enabled, revision); }
    catch (error) { throw connectorFailure(error); }
    const view = await this.viewById(row.id);
    if (view === undefined) throw new Error('连接器条目已不存在，请刷新后重试');
    return view;
  }

  private async remove(params: Record<string, unknown>): Promise<{ removed: true; credentialCleanupPending: number }> {
    const { connectors, revision, servers } = await this.list();
    const row = this.row(servers, params.id);
    try { await connectors.removeServer(row.id, revision); }
    catch (error) { throw connectorFailure(error); }
    // 官方 removeServer 已释放该行自有凭据与 OAuth 授权。
    return { removed: true, credentialCleanupPending: 0 };
  }

  private async oauth(params: Record<string, unknown>): Promise<{ authorizationUrl: string; pending: true }> {
    const { servers } = await this.list();
    const row = this.row(servers, params.id);
    const draft = draftFromEntry(row.name, row.raw ?? {});
    if (draft.auth !== 'oauth') throw new Error('该连接器未配置 OAuth');
    if (row.state === 'off') throw new Error('连接已停用');
    const manager = this.manager();
    if (!manager?.startAuthorization) throw new Error('当前宿主没有提供官方 OAuth 授权服务');
    try {
      const attempt = await manager.startAuthorization(row.name);
      return { authorizationUrl: attempt.authorizationUrl ?? '', pending: true };
    } catch (error) {
      throw new Error(`OAuth 授权发起失败：${messageOf(error)}`);
    }
  }

  private async cancelOAuth(params: Record<string, unknown>): Promise<{ cancelled: true; configurationRetained: true }> {
    const { servers } = await this.list();
    const row = this.row(servers, params.id);
    const manager = this.manager();
    const managed = manager?.list().find(item => item.name === row.name);
    const id = managed?.authorization?.id;
    if (manager?.cancelAuthorization && id !== undefined) {
      try { await manager.cancelAuthorization(row.name, id); }
      catch (error) { throw new Error(`取消 OAuth 授权失败：${messageOf(error)}`); }
    }
    return { cancelled: true, configurationRetained: true };
  }

  private async refreshToken(params: Record<string, unknown>): Promise<{ queued: true }> {
    const { servers } = await this.list();
    const row = this.row(servers, params.id);
    const draft = draftFromEntry(row.name, row.raw ?? {});
    if (draft.auth !== 'oauth' || row.state === 'off') throw new Error('OAuth 刷新不可用');
    const manager = this.manager();
    if (!manager?.restart) throw new Error('OAuth 刷新不可用');
    try { await manager.restart(row.name); }
    catch (error) { throw new Error(`OAuth 刷新失败，需要重新授权：${messageOf(error)}`); }
    return { queued: true };
  }

  private async reconnect(params: Record<string, unknown>): Promise<{ queued: true }> {
    const { servers } = await this.list();
    const row = this.row(servers, params.id);
    if (row.state === 'off') throw new Error('连接已停用');
    const manager = this.manager();
    if (!manager?.restart) throw new Error('当前宿主没有提供官方 MCP 管理服务，无法重新连接');
    try { await manager.restart(row.name); }
    catch (error) { throw new Error(`重新连接失败：${messageOf(error)}`); }
    return { queued: true };
  }

  private async clearCredentials(params: Record<string, unknown>): Promise<{ cleared: true }> {
    const { servers } = await this.list();
    const row = this.row(servers, params.id);
    const raw = row.raw ?? {};
    const credentials = this.credentials();
    if (!credentials) throw new Error('官方凭据存储不可用');
    const refs = entryRefs(raw);
    let cleared = 0;
    const failed: string[] = [];
    for (const ref of refs) {
      try { await credentials.unset(ref); cleared++; }
      catch (error) { failed.push(`${ref}：${messageOf(error)}`); }
    }
    const draft = draftFromEntry(row.name, raw);
    let total = refs.length;
    if (draft.auth === 'oauth') {
      total++;
      const manager = this.manager();
      if (manager?.signOut) {
        try { await manager.signOut(row.name); cleared++; }
        catch (error) { failed.push(`OAuth：${messageOf(error)}`); }
      } else {
        failed.push('OAuth：当前宿主没有提供退出授权服务');
      }
    }
    if (failed.length) {
      throw new Error(`凭据未能全部清除（已清除 ${cleared} 项，共 ${total} 项）：${failed.join('；')}`);
    }
    return { cleared: true };
  }

  private bundleResult(result: ChangeResultPort, action: string): { restartRequired: boolean; pendingBuilds?: string[] } {
    if (result.application === 'applied') return { restartRequired: false };
    if (result.application === 'restart-required') return { restartRequired: true };
    if (result.application === 'cancelled') throw new Error(`${action}官方连接器已取消`);
    if (result.packageResult?.kind === 'build-blocked') {
      if (result.pendingBuilds?.length) return { restartRequired: false, pendingBuilds: [...result.pendingBuilds] };
      throw new Error(`${action}官方连接器需要先确认构建脚本，请在宿主插件页处理`);
    }
    const detail = result.error?.diagnostic || result.error?.code || '';
    throw new Error(`${action}官方连接器失败${detail ? `：${detail}` : ''}`);
  }

  private async officialInstall(params: Record<string, unknown>): Promise<{ restartRequired: boolean; pendingBuilds?: string[] }> {
    const packageName = z.string().parse(params.packageName);
    const approvedBuilds = z.array(z.string().min(1)).max(100).optional().parse(params.approvedBuilds);
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    const plugins = this.plugins();
    if (!plugins) throw new Error('当前宿主没有提供官方插件管理服务');
    let bundle: BundlePort | undefined;
    try { bundle = (await plugins.listBundles({ names: [packageName] }))[0]; }
    catch (error) { throw new Error(`读取官方连接器失败：${messageOf(error)}`); }
    if (bundle?.installed) {
      if (bundle.enabled) return { restartRequired: false };
      return this.officialEnable(plugins, packageName, true);
    }
    // 官方连接器页按当前 DSH 版本构造安装规格，不依赖插件目录里是否存在该条目。
    let target = bundle?.installTarget;
    if (!target) {
      let version: string;
      try { version = getDshRuntimeVersion(); }
      catch (error) { throw new Error(`无法确定当前宿主版本，无法安装官方连接器：${messageOf(error)}`); }
      target = { spec: `${packageName}@${version}`, version };
    }
    let result: ChangeResultPort;
    try {
      result = await plugins.installBundle(target.spec, {
        enabled: true, saveExact: true, expected: { name: packageName, version: target.version },
        ...(approvedBuilds?.length ? { approvedBuilds } : {}),
      });
    } catch (error) { throw new Error(`安装官方连接器失败：${messageOf(error)}`); }
    return this.bundleResult(result, '安装');
  }

  private async officialEnable(plugins: PluginManagerPort, packageName: string, enabled: boolean): Promise<{ restartRequired: boolean; pendingBuilds?: string[] }> {
    const action = enabled ? '启用' : '停用';
    let result: ChangeResultPort | undefined;
    let failure: unknown;
    try { result = await plugins.setBundleEnabled(packageName, enabled); }
    catch (error) { failure = error; }
    const incompatible = result !== undefined
      ? result.application === 'failed' && result.error?.code === 'incompatible-version'
      : messageOf(failure).includes('incompatible-version');
    // 宿主升级后 profile 里可能残留旧版官方连接器；启用时按当前宿主版本重装，再启用。
    if (enabled && incompatible && plugins.removeBundle) return this.reinstallOfficialConnector(plugins, packageName);
    if (failure !== undefined) throw new Error(`${action}官方连接器失败：${messageOf(failure)}`);
    return this.bundleResult(result!, action);
  }

  private async reinstallOfficialConnector(plugins: PluginManagerPort, packageName: string): Promise<{ restartRequired: boolean; pendingBuilds?: string[] }> {
    let bundle: BundlePort | undefined;
    try { bundle = (await plugins.listBundles({ names: [packageName] }))[0]; }
    catch (error) { throw new Error(`启用官方连接器失败：${messageOf(error)}`); }
    const previous = bundle?.version;
    const target = bundle?.installTarget;
    if (!bundle?.installed || !previous || !target || target.version === previous) {
      throw new Error('启用官方连接器失败：incompatible-version');
    }
    let removed: ChangeResultPort;
    try { removed = await plugins.removeBundle!(packageName); }
    catch (error) { throw new Error(`启用官方连接器失败：${messageOf(error)}`); }
    if (removed.application === 'failed' || removed.application === 'cancelled') this.bundleResult(removed, '更新');
    let installed: ChangeResultPort;
    try {
      installed = await plugins.installBundle(target.spec, {
        enabled: true, saveExact: true, expected: { name: packageName, version: target.version },
      });
    } catch (error) {
      await this.restoreOfficialConnector(plugins, packageName, previous);
      throw new Error(`启用官方连接器失败：${messageOf(error)}`);
    }
    if (installed.application === 'failed' || installed.application === 'cancelled') {
      if (installed.packageResult?.kind === 'build-blocked' && installed.pendingBuilds?.length) {
        return { restartRequired: false, pendingBuilds: [...installed.pendingBuilds] };
      }
      await this.restoreOfficialConnector(plugins, packageName, previous);
      this.bundleResult(installed, '启用');
    }
    const done = this.bundleResult(installed, '启用');
    return {
      restartRequired: removed.application === 'restart-required' || done.restartRequired,
      ...(done.pendingBuilds?.length ? { pendingBuilds: done.pendingBuilds } : {}),
    };
  }

  private async restoreOfficialConnector(plugins: PluginManagerPort, packageName: string, version: string) {
    try {
      await plugins.installBundle(`${packageName}@${version}`, {
        enabled: false, saveExact: true, expected: { name: packageName, version },
      });
    } catch { /* 恢复旧版本失败时保留原始错误 */ }
  }

  private async officialToggle(params: Record<string, unknown>): Promise<{ restartRequired: boolean; pendingBuilds?: string[] }> {
    const packageName = z.string().parse(params.packageName);
    if (!mcpOfficialConnectors.some(item => item.packageName === packageName)) throw new Error('未知的官方连接器');
    const enabled = z.boolean().parse(params.enabled);
    const plugins = this.plugins();
    if (!plugins) throw new Error('当前宿主没有提供官方插件管理服务');
    return this.officialEnable(plugins, packageName, enabled);
  }

  private sourceUrl(value: string): string {
    let url: URL;
    try { url = new URL(value); }
    catch { throw new Error('请输入合法的市场来源地址'); }
    if (!marketSourceAllowed(url)) throw new Error('市场来源只能使用 HTTPS 地址');
    return url.href;
  }

  private async saveSource(params: Record<string, unknown>): Promise<McpSource> {
    const source = sourceInputSchema.parse(params);
    if (this.sources.some(item => item.id === source.id && item.builtin)) throw new Error('内置市场来源仅支持启停');
    const url = this.sourceUrl(source.url);
    if (this.sources.some(item => item.id !== source.id && (item.name === source.name || item.url === url))) {
      throw new Error('来源名称或地址重复');
    }
    if (source.id && !this.sources.some(item => item.id === source.id)) throw new Error('来源不存在');
    const saved: McpSource = { ...source, url, id: source.id ?? `wbmcps-${randomUUID()}` };
    await this.persistSources([...this.sources.filter(item => item.id !== saved.id), saved]);
    return saved;
  }

  private async toggleSource(method: string, params: Record<string, unknown>): Promise<{ saved: true }> {
    const source = this.sources.find(item => item.id === params.id);
    if (!source) throw new Error('来源不存在');
    if (method === 'sourceRemove' && source.builtin) throw new Error('内置市场来源仅支持启停');
    await this.persistSources(method === 'sourceRemove'
      ? this.sources.filter(item => item !== source)
      : this.sources.map(item => item === source ? { ...item, enabled: z.boolean().parse(params.enabled) } : item));
    return { saved: true };
  }

  async handle(method: string, input: unknown = {}, signal?: AbortSignal): Promise<unknown> {
    if (signal?.aborted) throw new Error('请求已取消');
    if (this.stopped) throw new Error('连接器模块已卸载');
    if (method === 'snapshot') return this.snapshot(signal);
    if (method === 'summary') return this.summary();
    if (method === 'officialDetail') return this.officialDetail(inputObject.parse(input ?? {}));
    if (method === 'market.cached') {
      await this.ready; if (signal?.aborted) throw new Error('请求已取消'); this.lifecycle.signal.throwIfAborted();
      const params = inputObject.parse(input), query = z.string().max(100).parse(params.query ?? '').trim();
      return this.marketCache.cached(this.sources, query);
    }
    return this.queue(async () => {
      const params = inputObject.parse(input ?? {});
      if (method === 'save') return this.save(params);
      if (method === 'export') return this.exportConfig(params);
      if (method === 'scanImports') return this.scanImports();
      if (method === 'importServers') return this.importServers(params);
      if (method === 'sourceSave') return this.saveSource(params);
      if (method === 'sourceToggle' || method === 'sourceRemove') return this.toggleSource(method, params);
      if (method === 'market') return this.marketCache.fetch(this.sources, z.string().max(100).parse(params.query ?? '').trim(), signal);
      if (method === 'toggle') return this.toggle(params);
      if (method === 'remove') return this.remove(params);
      if (method === 'oauth') return this.oauth(params);
      if (method === 'cancelOAuth') return this.cancelOAuth(params);
      if (method === 'refreshToken') return this.refreshToken(params);
      if (method === 'reconnect') return this.reconnect(params);
      if (method === 'tool') throw new Error('官方连接器不提供工具级开关');
      if (method === 'clearCredentials') return this.clearCredentials(params);
      if (method === 'officialInstall') return this.officialInstall(params);
      if (method === 'officialToggle') return this.officialToggle(params);
      if (method === 'officialAccount') return this.officialAccount(params);
      if (method === 'officialConnect') return this.officialConnect(params);
      if (method === 'officialAccountAction') return this.officialAccountAction(params);
      throw new Error('未知连接器操作');
    }, signal);
  }

  async dispose() {
    this.stopped = true;
    this.lifecycle.abort();
    await this.tail;
  }
}
