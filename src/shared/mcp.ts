import { z } from 'zod';

export const mcpDefaults = { injection: 'always' as const, timeoutSeconds: 30, autoReconnect: true };
const strings = z.record(z.string(), z.string());
export const mcpConfigSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(1000).default(''),
  transport: z.enum(['http', 'stdio']).default('http'),
  url: z.string().default(''), command: z.string().default(''),
  args: z.array(z.string()).default([]), env: strings.default({}),
  cwd: z.string().default(''), headers: strings.default({}),
  auth: z.enum(['none', 'bearer', 'api-key', 'oauth']).default('none'),
  oauthClientId: z.string().trim().max(500).default(''),
  oauthScope: z.string().trim().max(1000).default(''),
  keyHeader: z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/).default('X-API-Key'),
  scope: z.enum(['global', 'project']).default('global'),
  projectIds: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
  injection: z.enum(['always', 'session']).default('always'),
  timeoutSeconds: z.number().int().min(1).max(300).default(30),
  autoReconnect: z.boolean().default(true),
}).superRefine((value, ctx) => {
  if (value.transport === 'http') {
    try {
      const url = new URL(value.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
        throw new Error();
    } catch { ctx.addIssue({ code: 'custom', path: ['url'], message: '请输入不含凭据、查询参数或片段的 HTTP/HTTPS 服务地址' }); }
  } else if (!value.command.trim()) ctx.addIssue({ code: 'custom', path: ['command'], message: '请填写命令' });
  if (value.transport === 'stdio' && value.auth !== 'none')
    ctx.addIssue({ code: 'custom', path: ['auth'], message: 'stdio 使用环境变量认证，不支持 HTTP 认证方式' });
});
export type McpConfig = z.infer<typeof mcpConfigSchema>;
export interface McpTool {
  name: string; description: string; inputSchema: Record<string, unknown>; enabled: boolean;
}
export type McpState = 'unknown' | 'connecting' | 'connected' | 'auth' | 'error' | 'disabled' | 'unavailable';
export interface McpConnection extends McpConfig {
  id: string; prefix: string; installedAt: number; revision: number;
  credentialRefs: string[]; hasSecret: boolean; disabledTools: string[];
}
export interface McpConnectionView extends McpConnection {
  state: McpState; issue: string; tools: McpTool[]; busy: boolean;
  authorizationUrl?: string;
  /** 官方自定义服务器草稿，编辑表单直接以此为初值。 */
  draft: McpServerDraft;
  /** 官方连接器列表的 revision 摘要，保存时原样回传做冲突检查。 */
  serverRevision: string;
  /** 继承自行内建 bundle 的条目，只能启停，不能删除。 */
  inherited: boolean;
}
export interface McpSource {
  id: string; name: string; url: string; enabled: boolean; builtin?: boolean;
}
export const builtinMcpSource: McpSource = {
  id: 'wbmcps-community', name: 'DSH 社区连接器',
  url: 'https://cdn.jsdelivr.net/gh/duhu2000/dsh-mcp-connector-registry@main/catalog.json',
  enabled: true, builtin: true,
};
export interface McpCredentialField {
  key: string; label: string; placeholder: string; description: string; required: boolean; secret: boolean;
  helpLabel: string; helpUrl: string;
  bindings: { target: 'env' | 'headers'; name: string }[];
}
export interface McpCandidateMetadata {
  description: string; vendor: string; category: string; homepage: string;
  credentialName: string; credentialPlaceholder: string; credentialDescription: string;
  credentialHelpLabel: string; credentialHelpUrl: string; credentialFields: McpCredentialField[];
}
export interface McpCandidate {
  name: string; description: string; config: Partial<McpConfig>; sourceId?: string; id?: string; issue?: string;
  metadata?: McpCandidateMetadata;
}
export interface McpSnapshot {
  connections: McpConnectionView[]; sources: McpSource[]; foreign: { name: string; source: string; readonly: true }[];
  officialConnectors: McpOfficialConnectorView[];
  capabilities: { connection: boolean; credentials: boolean; oauth: boolean; sessionIsolation: false; issue: string };
  defaults: { injection: 'always' | 'session'; timeoutSeconds: number; autoReconnect: boolean };
}
const mcpDraftRowSchema = z.object({
  key: z.string(), value: z.string(), secret: z.boolean(), ref: z.string().optional(),
});
export const mcpServerDraftSchema = z.object({
  name: z.string(), transport: z.enum(['streamable-http', 'stdio']).default('streamable-http'),
  url: z.string().default(''), headers: z.array(mcpDraftRowSchema).default([]),
  command: z.string().default(''), args: z.array(z.string()).default([]),
  env: z.array(mcpDraftRowSchema).default([]), cwd: z.string().default(''),
  auth: z.enum(['none', 'token', 'oauth']).default('none'),
  token: z.string().default(''), tokenRef: z.string().optional(),
  clientId: z.string().default(''), scope: z.string().default(''),
});
export type McpDraftRow = z.infer<typeof mcpDraftRowSchema>;
export type McpServerDraft = z.infer<typeof mcpServerDraftSchema>;
export const mcpOfficialConnectors = [
  { id: 'feishu', packageName: '@deepseek-ai/dsh-feishu' },
  { id: 'wecom', packageName: '@deepseek-ai/dsh-wecom' },
  { id: 'dingtalk', packageName: '@deepseek-ai/dsh-dingtalk' },
  { id: 'tencent-meeting', packageName: '@deepseek-ai/dsh-tencent-meeting' },
  { id: 'notion', packageName: '@deepseek-ai/dsh-notion' },
  { id: 'tencent-docs', packageName: '@deepseek-ai/dsh-tencent-docs' },
  { id: 'linear', packageName: '@deepseek-ai/dsh-linear' },
] as const;
export type McpOfficialConnectorId = (typeof mcpOfficialConnectors)[number]['id'];
/** 官方连接器目录自带的标题与说明；未安装时宿主 listBundles 不返回条目，用这份兜底展示。 */
export const mcpOfficialConnectorMeta: Record<McpOfficialConnectorId, {
  title: { zh: string; en: string }; description: { zh: string; en: string };
}> = {
  feishu: {
    title: { zh: '飞书', en: 'Feishu' },
    description: { zh: '在对话中使用飞书文档、消息及其他已授权的功能。', en: 'Use Feishu documents, messages, and other authorized features in conversations.' },
  },
  wecom: {
    title: { zh: '企业微信', en: 'WeCom' },
    description: { zh: '在对话中使用企业微信的文档、日程、会议、待办和消息。', en: 'Use WeCom docs, calendar, meetings, to-dos, and messages in conversations.' },
  },
  dingtalk: {
    title: { zh: '钉钉', en: 'DingTalk' },
    description: { zh: '在对话中使用钉钉的日程、待办、文档、AI 表格、群聊和通讯录。', en: 'Use DingTalk calendar, to-dos, docs, AI tables, group chats, and contacts in conversations.' },
  },
  'tencent-meeting': {
    title: { zh: '腾讯会议', en: 'Tencent Meeting' },
    description: { zh: '在对话中使用腾讯会议的会议、录制、纪要和会议报告。', en: 'Use Tencent Meeting meetings, recordings, minutes, and meeting reports in conversations.' },
  },
  notion: {
    title: { zh: 'Notion', en: 'Notion' },
    description: { zh: '在对话中使用 Notion 页面、数据库及其他已授权的内容。', en: 'Use Notion pages, databases, and other authorized content in conversations.' },
  },
  'tencent-docs': {
    title: { zh: '腾讯文档', en: 'Tencent Docs' },
    description: { zh: '在对话中使用你有权限的腾讯文档内容。', en: 'Use the Tencent Docs content you can access in conversations.' },
  },
  linear: {
    title: { zh: 'Linear', en: 'Linear' },
    description: { zh: '在对话中使用 Linear 的议题、项目与评论。', en: 'Use Linear issues, projects, and comments in conversations.' },
  },
};
export type McpLocalizedText = string | { en: string; [locale: string]: string };
export interface McpOfficialConnectorAccountButton {
  label: McpLocalizedText;
  command: { kind: 'start' | 'cancel' | 'open'; operation?: string };
  variant?: 'primary' | 'ghost';
  confirm?: { title: McpLocalizedText; body: McpLocalizedText; label: McpLocalizedText };
}
export interface McpOfficialConnectorAccountView {
  phase: 'checking' | 'connecting' | 'connected' | 'disconnected' | 'unavailable';
  activation: { title: McpLocalizedText; body: McpLocalizedText; connect: McpLocalizedText };
  title?: McpLocalizedText;
  hint?: McpLocalizedText;
  status?: McpLocalizedText;
  detail?: McpLocalizedText;
  notes?: { text: McpLocalizedText; button?: McpOfficialConnectorAccountButton }[];
  failure?: { text: McpLocalizedText; details?: string[] };
  buttons?: McpOfficialConnectorAccountButton[];
  connectOperation?: string;
  /** 当前账号操作标识；客户端据此跟踪自己发起的操作并自动打开后续到达的授权页。 */
  operationId?: string;
  authorizationUrl?: string;
}
export interface McpOfficialConnectorComponentView {
  id: string; title?: McpLocalizedText; description?: McpLocalizedText;
  moduleName?: string; running: boolean;
}
export interface McpOfficialConnectorDetailView {
  status: 'found' | 'none'; path?: string; markdown?: string;
  /** 未安装连接器从 npm CDN 读取时，文档内相对图片的内联数据地址。 */
  images?: Record<string, string>;
}
export type McpOfficialConnectorIssue =
  | 'incompatible-version' | 'unsupported-platform' | 'missing-files' | 'load-error' | 'not-running' | 'read-only';
export interface McpOfficialConnectorView {
  id: McpOfficialConnectorId; packageName: string;
  state: 'missing' | 'installed' | 'enabled';
  version?: string; installSpec?: string;
  /** 官方宿主报告的异常状态；正常时为空。 */
  issue?: McpOfficialConnectorIssue;
  /** 官方 bundle 的本地化标题与说明，用于工作台自身的连接详情。 */
  title?: McpLocalizedText; description?: McpLocalizedText;
  /** 官方详情页列出的 bundle 内插件行。 */
  components?: McpOfficialConnectorComponentView[];
  account?: McpOfficialConnectorAccountView;
}
export type McpImportBlock =
  | { kind: 'app-entry' | 'template' | 'directory' }
  | { kind: 'transport' | 'environment' | 'entry' | 'name-taken'; detail: string }
  | { kind: 'draft'; problems: unknown[] };
export interface McpImportItemView {
  id: string; digest: string; name: string; project?: string; command?: string;
  disabled: boolean; blocked?: McpImportBlock;
}
export type McpImportSourceKind = 'codex' | 'claude-code' | 'kimi-code' | 'zcode' | 'antigravity';
export type McpImportSourceView = { kind: McpImportSourceKind; path: string } & (
  | { state: 'missing' }
  | { state: 'unreadable'; reason: 'access' | 'syntax' }
  | { state: 'read'; servers: McpImportItemView[] });
export interface McpImportPick { id: string; digest: string }
export interface McpImportOutcome { id: string; status: 'imported' | 'skipped' | 'failed'; message?: string }
export const mcpStateLabels: Record<McpState, string> = {
  unknown: '状态未知', connecting: '连接中', connected: '已连接', auth: '需授权',
  error: '连接失败', disabled: '已停用', unavailable: '官方客户端不可用',
};

export function mcpRedactedConfig(record: McpConnection): McpConfig {
  const config = mcpConfigSchema.parse(record);
  return { ...config, headers: {}, env: {}, args: redactMcpArgs(config.args) };
}
export function redactMcpArgs(args: string[]) {
  return args.map((value, index) => isMcpSecretArg(args, index) ? '[redacted]' : value);
}
export function isMcpSecretArg(args: readonly string[], index: number) {
  const sensitive = (value: string) => /token|secret|password|api[_-]?key|authorization|credential|header/i.test(value)
    || value.startsWith('-H');
  const value = args[index] ?? '';
  const previous = args[index - 1] ?? '';
  return value.includes('${credential:') || sensitive(value)
    || !previous.includes('${credential:') && sensitive(previous);
}
