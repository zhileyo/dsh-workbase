import type { McpDraftRow, McpServerDraft } from '../shared/mcp.js';

/** 官方连接器表单草稿与本机条目配置的转换；字段语义与 @deepseek-ai/dsh-client-ui-connectors 的 server-form 保持一致。 */
export type { McpDraftRow, McpServerDraft };

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonRecord = Readonly<Record<string, JsonValue>>;

const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const OAUTH_NAME = /^[a-z][a-z0-9-]*$/;
const SECRET_VALUE = /^\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
const BEARER_VALUE = /^Bearer \$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
const EXPRESSION_KEY = '__jsExpr';

export function credentialRef(server: string, field: string): string {
  return `MCP_${server}_${field}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}

function text(value: JsonValue | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function record(value: JsonValue | undefined): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}

function draftRows(values: JsonRecord): McpDraftRow[] {
  return Object.entries(values).map(([key, raw]) => {
    const value = text(raw);
    const secret = SECRET_VALUE.exec(value);
    return secret === null ? { key, value, secret: false } : { key, value: '', secret: true, ref: secret[1] };
  });
}

/** 读取官方条目配置为表单草稿；`Authorization: Bearer ${credential:REF}` 请求头变成令牌认证。 */
export function draftFromEntry(name: string, raw: JsonRecord): McpServerDraft {
  const headers = record(raw.headers);
  const authorization = Object.keys(headers).find(key => key.toLowerCase() === 'authorization');
  const bearer = authorization === undefined ? null : BEARER_VALUE.exec(text(headers[authorization]));
  const oauth = record(raw.oauth);
  const otherHeaders = Object.fromEntries(Object.entries(headers).filter(([key]) => bearer === null || key !== authorization));
  return {
    name,
    transport: raw.transport === 'stdio' ? 'stdio' : 'streamable-http',
    url: text(raw.url),
    headers: draftRows(otherHeaders),
    command: text(raw.command),
    args: Array.isArray(raw.args) ? raw.args.map(text) : [],
    env: draftRows(record(raw.env)),
    cwd: text(raw.cwd),
    auth: bearer !== null ? 'token' : raw.oauth !== undefined ? 'oauth' : 'none',
    token: '',
    tokenRef: bearer?.[1],
    clientId: text(oauth.clientId),
    scope: text(oauth.scope),
  };
}

export type DraftProblem =
  | 'name-invalid' | 'name-taken' | 'url-invalid' | 'command-missing' | 'token-missing'
  | 'row-key-missing' | 'row-key-duplicate' | 'row-key-reserved' | 'row-secret-missing'
  | 'authorization-header' | 'name-oauth';

function rowRef(name: string, prefix: string, row: McpDraftRow): string {
  return row.ref ?? credentialRef(name, `${prefix}_${row.key.trim()}`);
}

/** 列出草稿不能保存的原因；空数组表示可以交给官方服务保存。 */
export function validateDraft(draft: McpServerDraft, taken: readonly string[], raw: JsonRecord = {}): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (!SERVER_NAME.test(draft.name)) problems.push('name-invalid');
  else if (taken.some(other => credentialRef(other, '') === credentialRef(draft.name, ''))) problems.push('name-taken');
  const keyed = draft.transport === 'stdio' ? draft.env : draft.headers;
  if (keyed.some(row => row.key.trim() === '')) problems.push('row-key-missing');
  if (keyed.some(row => row.key.trim() === EXPRESSION_KEY)) problems.push('row-key-reserved');
  const prefix = draft.transport === 'stdio' ? 'ENV' : 'HEADER';
  const refs = keyed.filter(row => row.secret).map(row => rowRef(draft.name, prefix, row));
  if (draft.transport !== 'stdio' && draft.auth === 'token') refs.push(draft.tokenRef ?? credentialRef(draft.name, 'TOKEN'));
  if (new Set(keyed.map(row => credentialRef('', row.key.trim()))).size !== keyed.length || new Set(refs).size !== refs.length) {
    problems.push('row-key-duplicate');
  }
  if (keyed.some(row => row.secret && row.value === '' && row.ref === undefined)) problems.push('row-secret-missing');
  if (draft.transport === 'stdio') {
    if (draft.command.trim() === '') problems.push('command-missing');
    return problems;
  }
  if (!URL.canParse(draft.url) || !['http:', 'https:'].includes(new URL(draft.url).protocol)) problems.push('url-invalid');
  if (draft.auth === 'token' && draft.token === '' && draft.tokenRef === undefined) problems.push('token-missing');
  const named = draft.auth === 'oauth' && record(raw.oauth).credentialKey === undefined;
  if (named && SERVER_NAME.test(draft.name) && !OAUTH_NAME.test(draft.name)) problems.push('name-oauth');
  if (draft.auth !== 'none' && draft.headers.some(row => row.key.trim().toLowerCase() === 'authorization')) problems.push('authorization-header');
  return problems;
}
