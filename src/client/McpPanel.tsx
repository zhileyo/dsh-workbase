import React, { useEffect, useRef, useState } from 'react';
import type { Project } from '../shared/model.js';
import { mcpStateLabels, type McpCandidate, type McpConnectionView, type McpDraftRow, type McpImportBlock, type McpImportOutcome,
  type McpImportPick, type McpImportSourceView, type McpLocalizedText, type McpOfficialConnectorAccountButton,
  type McpOfficialConnectorAccountView, type McpOfficialConnectorDetailView,
  type McpOfficialConnectorView, type McpServerDraft, type McpSnapshot, type McpSource } from '../shared/mcp.js';
import { extensionCall, type ClientPort, type UiMemory } from './api.js';
import { Icon, IconButton, Menu, Modal, ModalFlow, Picker, FormField, preventImeSubmit, usePanelSnapshot, type Notify, type ModalState } from './ui.js';
import { t, errorText, statusText, languageTag } from './i18n.js';
import { apiScopedMap, downloadBlob, usePanelAction } from './panel-utils.js';
import { extensionChanged } from './extension-summary.js';
import { nextTabIndex } from './roving.js';

export interface McpPanelProps { api: ClientPort; projects: Project[]; onClose(): void; memory?: UiMemory; navigation?: React.ReactNode; notify?: Notify; embedded?: boolean; onModalState?(state: ModalState): void; onSettings?(): void }
type Tab = 'connections' | 'catalog';
type Detail = { kind: 'create' | 'read' | 'edit' | 'sources' | 'oauth' | 'remove' | 'clear' | 'installApprove' | 'connectorConnect' | 'official';
  id?: string; sourceId?: string; draftKey?: string; candidate?: McpCandidate; packageName?: string; builds?: string[];
  account?: McpOfficialConnectorAccountView; authorizationUrl?: string };
type Form = McpServerDraft;
type MarketResult = { candidates: McpCandidate[]; errors: {
  sourceId?: string; message: string; reason?: string; cached?: boolean;
}[] };
const marketConnections = new WeakMap<object, Map<string, string>>();
const candidateKey = (candidate: McpCandidate) => JSON.stringify([candidate.sourceId ?? '', candidate.id ?? candidate.name]);
function sameEndpoint(candidate: McpCandidate, record: McpConnectionView) {
  const config = candidate.config;
  if ((config.transport ?? 'http') !== record.transport) return false;
  if (record.transport === 'stdio') return !!config.command?.trim() && config.command.trim() === record.command.trim()
    && JSON.stringify(config.args ?? []) === JSON.stringify(record.args ?? []);
  try { return !!config.url && new URL(config.url).href === new URL(record.url).href; } catch { return false; }
}
function formFor(draft?: Partial<McpServerDraft>): Form {
  return { name: '', transport: 'streamable-http', url: '', headers: [], command: '', args: [], env: [], cwd: '',
    auth: 'none', token: '', clientId: '', scope: '', ...draft };
}
function formFromCandidate(candidate: McpCandidate): Form {
  const config = candidate.config;
  const rows = (values: Record<string, string> | undefined): McpDraftRow[] =>
    Object.entries(values ?? {}).map(([key, value]) => ({ key, value, secret: false }));
  const auth = config.auth === 'oauth' ? 'oauth' : config.auth === 'bearer' || config.auth === 'api-key' ? 'token' : 'none';
  return formFor({
    name: candidate.name, transport: config.transport === 'stdio' ? 'stdio' : 'streamable-http',
    url: config.url ?? '', headers: rows(config.headers), command: config.command ?? '', args: [...(config.args ?? [])],
    env: rows(config.env), cwd: config.cwd ?? '', auth, clientId: config.oauthClientId ?? '', scope: config.oauthScope ?? '',
  });
}
const officialNames: Record<string, string> = {
  feishu: '飞书', wecom: '企业微信', dingtalk: '钉钉', 'tencent-meeting': '腾讯会议',
  notion: 'Notion', 'tencent-docs': '腾讯文档', linear: 'Linear',
};
const importSourceLabels: Record<McpImportSourceView['kind'], string> = {
  codex: 'Codex', 'claude-code': 'Claude Code', 'kimi-code': 'Kimi Code', zcode: 'ZCode', antigravity: 'Antigravity',
};
const importSourceLabel = (kind: McpImportSourceView['kind'] | string) =>
  importSourceLabels[kind as McpImportSourceView['kind']] ?? kind;
function importBlockText(blocked: McpImportBlock): string {
  if (blocked.kind === 'draft') return t('字段格式无效');
  if (blocked.kind === 'name-taken') return t('有同名条目，只能导入其中一个');
  if (blocked.kind === 'transport' || blocked.kind === 'environment' || blocked.kind === 'entry') return blocked.detail || t('无法导入');
  return t('无法导入');
}
function localizedText(value: McpLocalizedText | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  const language = languageTag().slice(0, 2).toLowerCase();
  return value[language] ?? value.en;
}
function officialTitle(record: McpOfficialConnectorView): string {
  return localizedText(record.title) || t(officialNames[record.id] ?? record.id);
}
function officialStateLabel(state: McpOfficialConnectorView['state']): string {
  return state === 'missing' ? t('未安装') : state === 'enabled' ? t('已启用') : t('已安装');
}
function accountPhaseLabel(phase: McpOfficialConnectorAccountView['phase']): string {
  return phase === 'connected' ? t('已连接') : phase === 'connecting' ? t('连接中')
    : phase === 'checking' ? t('检查中') : phase === 'disconnected' ? t('未连接') : t('不可用');
}
type CardStatus = { label: string; tone: '' | 'ok' | 'error'; icon: 'check-circle' | 'alert' | 'clock' | 'plug'; title?: string };
function cardStatus(label: string, tone: CardStatus['tone'], icon: CardStatus['icon'], title?: string): CardStatus {
  return { label, tone, icon, ...(title ? { title } : {}) };
}
function officialIssueStatus(issue: NonNullable<McpOfficialConnectorView['issue']>): CardStatus {
  switch (issue) {
    case 'incompatible-version': return cardStatus(t('版本不兼容'), 'error', 'alert');
    case 'unsupported-platform': return cardStatus(t('平台不支持'), 'error', 'alert');
    case 'missing-files': return cardStatus(t('文件缺失'), 'error', 'alert');
    case 'not-running': return cardStatus(t('未运行'), 'error', 'alert');
    case 'read-only': return cardStatus(t('无法管理'), 'error', 'alert');
    default: return cardStatus(t('加载失败'), 'error', 'alert');
  }
}
function officialCardStatus(record: McpOfficialConnectorView): CardStatus | undefined {
  if (record.issue) return officialIssueStatus(record.issue);
  const account = record.account;
  if (!account) return undefined;
  if (account.failure) return cardStatus(t('授权失败'), 'error', 'alert', localizedText(account.failure.text));
  const label = localizedText(account.status);
  if (account.phase === 'connected') return cardStatus(label || accountPhaseLabel(account.phase), 'ok', 'check-circle');
  if (account.phase === 'checking' || account.phase === 'connecting') return cardStatus(label || accountPhaseLabel(account.phase), '', 'clock');
  if (account.phase === 'disconnected') return cardStatus(label || accountPhaseLabel(account.phase), '', 'plug');
  return cardStatus(label || accountPhaseLabel(account.phase), 'error', 'alert');
}
/** 自定义连接器只显示实际连接状态与异常，不展示停用生命周期。 */
function customCardStatus(record: McpConnectionView): CardStatus | undefined {
  switch (record.state) {
    case 'connected': return cardStatus(t(mcpStateLabels.connected), 'ok', 'check-circle');
    case 'connecting': return cardStatus(t(mcpStateLabels.connecting), '', 'clock');
    case 'auth': return cardStatus(t(mcpStateLabels.auth), 'error', 'alert');
    case 'error': return cardStatus(t(mcpStateLabels.error), 'error', 'alert');
    case 'unavailable': return cardStatus(t(mcpStateLabels.unavailable), 'error', 'alert');
    case 'unknown': return cardStatus(t(mcpStateLabels.unknown), '', 'clock');
    default: return undefined;
  }
}
function CardStatusTag({ status }: { status: CardStatus }) {
  return <span className="integration-state" data-state={status.tone || undefined} title={status.title}><Icon name={status.icon}/>{status.label}</span>;
}
function openAuthorizationPage(url: string): void {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  } catch { /* 非合法地址只显示链接。 */ }
}
/**
 * 官方详情文档里的相对图片：已安装 bundle 走宿主 detail-file 路由；
 * 未安装 bundle 用服务端从 npm CDN 内联的 data 地址，无法读取时保留替代文字。
 */
function officialDetailImages(detail: McpOfficialConnectorDetailView, packageName: string, fromNpm: boolean) {
  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://localhost';
  return {
    resolve(value: string): string | undefined {
      const destination = value.trim().replace(/^<|>$/g, '');
      const inline = detail.images?.[destination];
      if (inline) return inline;
      if (fromNpm || !destination || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(destination)) return undefined;
      const query = `bundle=${encodeURIComponent(packageName)}&document=${encodeURIComponent(detail.path ?? '')}&path=${encodeURIComponent(destination)}`;
      return `${origin}/api/plugin-manager/detail-file?${query}`;
    },
  };
}
function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange(): void }) {
  return <label className="integration-card-toggle" title={label}><input type="checkbox" role="switch"
    className="integration-card-switch" aria-label={label} checked={checked} disabled={disabled} onChange={onChange}/></label>;
}
/** 管理、添加、详情及授权通过ModalFlow共用一个外层抽屉。 */
export function McpPanel({ api, projects, onClose, memory, navigation, notify, embedded, onModalState, onSettings }: McpPanelProps) {
  const connections = apiScopedMap(marketConnections, api);
  const saved = memory?.extensions.mcp;
  const [tab, setTab] = useState<Tab>(saved?.tab === 'catalog' || saved?.tab === 'marketSources' ? 'catalog' : 'connections');
  const [group, setGroup] = useState(saved?.group ?? '');
  const [query, setQuery] = useState(saved?.search ?? '');
  const [snapshot, setSnapshot] = usePanelSnapshot<McpSnapshot>(api, 'mcp');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<Form>(() => formFor());
  const [toolQuery, setToolQuery] = useState('');
  const [market, setMarket] = useState<McpCandidate[]>([]);
  const [marketError, setMarketError] = useState('');
  const [sourceDraft, setSourceDraft] = useState<Partial<McpSource>>({});
  const [authorizationUrl, setAuthorizationUrl] = useState('');
  const [renameId, setRenameId] = useState('');
  const [renameText, setRenameText] = useState('');
  const [draftCache, setDraftCache] = useState<Record<string, Form>>({});
  const [addTab, setAddTab] = useState<'create' | 'import'>('create');
  const [importSources, setImportSources] = useState<McpImportSourceView[]>([]);
  const [selectedPicks, setSelectedPicks] = useState<McpImportPick[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importOutcomes, setImportOutcomes] = useState<McpImportOutcome[]>([]);
  const [connectPrompt, setConnectPrompt] = useState('');
  const [officialDetail, setOfficialDetail] = useState<McpOfficialConnectorDetailView | null>(null);
  const [officialDetailLoading, setOfficialDetailLoading] = useState(false);
  const [officialDetailError, setOfficialDetailError] = useState('');
  const [officialConfirm, setOfficialConfirm] = useState<McpOfficialConnectorAccountButton | null>(null);
  const [authTransition, setAuthTransition] = useState(false);
  const recordsRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const actionLock = useRef(false);
  const followedConnects = useRef(new Map<string, { id?: string; opened: Set<string> }>());
  const [marketRevision, setMarketRevision] = useState(0);
  const [marketLoading, setMarketLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const loadIssue = useRef('');
  const marketScope = useRef('');
  const snapshotRevision = useRef(0);
  const chooseAddTab = (next: 'create' | 'import') => {
    if (actionLock.current || next === addTab) return;
    setAddTab(next);
  };
  const reportFailure = (message: string) => notify ? notify(errorText(message), 'info') : setError(message);
  const call = <T,>(method: string, input?: unknown, signal?: AbortSignal) => extensionCall<T>(api, 'mcp', method, input, signal);
  const officialPackage = detail?.kind === 'official' ? detail.packageName ?? '' : '';
  useEffect(() => {
    const controller = new AbortController();
    mounted.current = true;
    let inFlight = false;
    const refresh = () => {
      if (actionLock.current || inFlight) return;
      // 隐藏时不值得轮询；上一轮没回来也不叠加新请求，避免慢快照把请求排队堆起来。
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      const revision = ++snapshotRevision.current;
      void call<McpSnapshot>('snapshot', undefined, controller.signal).then(value => {
        if (!controller.signal.aborted && revision === snapshotRevision.current) { setSnapshot(value); setLoadError(''); loadIssue.current = ''; }
      }).catch(reason => {
        if (controller.signal.aborted || revision !== snapshotRevision.current) return;
        const message = String(reason instanceof Error ? reason.message : reason);
        setLoadError(message);
        if (loadIssue.current !== message) notify?.(errorText(message), 'info');
        loadIssue.current = message;
      }).finally(() => { inFlight = false; });
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => { mounted.current = false; controller.abort(); clearInterval(timer); snapshotRevision.current++; };
  }, [api]);
  useEffect(() => {
    if (memory) { memory.extensions.mcp = { tab, group, search: query, scroll: recordsRef.current?.scrollTop ?? saved?.scroll ?? 0 }; memory.save(); }
  }, [tab, group, query, memory]);
  useEffect(() => {
    if (snapshot && recordsRef.current && saved?.scroll) recordsRef.current.scrollTop = saved.scroll;
  }, [!!snapshot]);
  useEffect(() => {
    if (!connectPrompt || !snapshot) return;
    const account = snapshot.officialConnectors.find(item => item.packageName === connectPrompt)?.account;
    if (!account || account.phase === 'checking' || account.phase === 'connecting') return;
    if (account.phase === 'disconnected') {
      if (detail) return;
      setConnectPrompt('');
      setAuthTransition(false);
      setDetail({ kind: 'connectorConnect', packageName: connectPrompt, account });
    } else setConnectPrompt('');
  }, [snapshot, connectPrompt, detail]);
  useEffect(() => {
    if (!officialPackage) return;
    const controller = new AbortController();
    setOfficialDetail(null);
    setOfficialDetailError('');
    setOfficialDetailLoading(true);
    setOfficialConfirm(null);
    void call<McpOfficialConnectorDetailView>('officialDetail', { packageName: officialPackage, language: languageTag() }, controller.signal)
      .then(value => {
        if (controller.signal.aborted) return;
        setOfficialDetail(value);
        setOfficialDetailLoading(false);
      })
      .catch(reason => {
        if (controller.signal.aborted) return;
        setOfficialDetailError(reason instanceof Error ? reason.message : String(reason));
        setOfficialDetailLoading(false);
      });
    return () => controller.abort();
  }, [officialPackage, api]);
  useEffect(() => {
    if (detail?.kind !== 'create' || addTab !== 'import') return;
    setImportSources([]); setSelectedPicks([]); setImportOutcomes([]); setImportError('');
    loadImports();
  }, [detail?.kind, addTab, api]);
  useEffect(() => {
    if (tab !== 'catalog' || !snapshot || loadError) { setMarketLoading(false); return; }
    const controller = new AbortController();
    let remoteSettled = false;
    const scope = JSON.stringify([query, snapshot.sources.filter(source => source.enabled).map(source => [source.id, source.url])]);
    if (marketScope.current !== scope) { setMarket([]); marketScope.current = scope; }
    setMarketLoading(true); setMarketError('');
    // 独立只读入口不排在远端请求后面；迟到本地回执不能覆盖最新远端结果。
    void call<MarketResult>('market.cached', { query }, controller.signal).then(value => {
      if (!controller.signal.aborted && !remoteSettled && Array.isArray(value.candidates)) setMarket(value.candidates);
    }).catch(() => undefined);
    const timer = setTimeout(() => { void call<MarketResult>('market', { query }, controller.signal).then(value => {
      if (!controller.signal.aborted) {
        remoteSettled = true;
        setMarket(value.candidates);
        setMarketError(value.errors.map(e => t('市场来源 {p0}：{p1}', {
          p0: snapshot.sources.find(source => source.id === e.sourceId)?.name ?? t('未知来源'),
          p1: e.reason ? t(e.cached ? '市场刷新失败：{p0}；当前显示上次成功加载的目录。'
            : '市场加载失败：{p0}；请重试或手工添加连接。', { p0: errorText(e.reason) }) : errorText(e.message),
        })).join('；'));
      }
    }).catch(reason => {
      if (!controller.signal.aborted) {
        remoteSettled = true;
        const message = reason.message ?? '市场加载失败';
        setMarketError(message); notify?.(errorText(message), 'info');
      }
    })
      .finally(() => { if (!controller.signal.aborted) setMarketLoading(false); }); }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tab, query, !!snapshot, loadError, snapshot?.sources.map(s => `${s.id}:${s.url}:${s.enabled}`).join(','), api, marketRevision]);
  // 动作包装器与技能面板共用一份骨架（panel-utils）：锁、busy、失败回报与焦点恢复都在那里。
  const panelAction = usePanelAction({ lock: actionLock, setBusy, alive: mounted });
  async function act(method: string, input?: unknown, after?: (value: unknown) => void, onError?: () => void) {
    let committed = false;
    await panelAction(async () => {
      const value = await call(method, input);
      committed = true;
      // 面板盖在首页上，首页不重挂载；写完通知统计卡重读，不然连接器数字要等下一轮 15 秒轮询。
      extensionChanged();
      if (mounted.current) {
        const messages: Record<string, string> = {
          save: '连接器配置已保存', export: '连接器配置导出已发起', sourceSave: '市场来源已保存',
          toggle: '连接器启停设置已保存', sourceToggle: '市场来源设置已保存', tool: '工具启停设置已保存',
          reconnect: '重新连接已请求，请查看连接状态', oauth: '授权已发起，请在授权页完成',
          refreshToken: '令牌刷新已完成，请查看连接状态', cancelOAuth: '授权已取消，配置已保留',
          clearCredentials: '凭据清理已执行，请核对连接状态', sourceRemove: '市场来源已移除',
          importServers: '连接器导入已执行', officialInstall: '官方连接器已安装', officialToggle: '官方连接器启停设置已保存',
          officialConnect: '已发起账号连接，请在授权页完成授权', officialAccountAction: '账号操作已发起',
        };
        const pendingBuilds = method === 'officialInstall' || method === 'officialToggle'
          ? (value as { pendingBuilds?: string[] } | undefined)?.pendingBuilds : undefined;
        if (pendingBuilds?.length) {
          setDetail({ kind: 'installApprove', packageName: (input as { packageName?: string } | undefined)?.packageName ?? '', builds: pendingBuilds });
          notify?.(t('安装需要确认运行构建脚本'), 'info');
        } else {
          if (messages[method]) notify?.(messages[method]!, ['reconnect', 'oauth', 'refreshToken', 'clearCredentials'].includes(method) ? 'info' : 'success');
        }
        after?.(value);
        const revision = ++snapshotRevision.current;
        const next = await call<McpSnapshot>('snapshot');
        if (mounted.current && revision === snapshotRevision.current) { setSnapshot(next); setLoadError(''); loadIssue.current = ''; }
      }
    }, {
      start: () => { snapshotRevision.current++; setError(''); },
      report: reason => {
        const message = `${committed ? '操作已完成，但刷新失败：' : ''}${reason instanceof Error ? reason.message : '操作失败，请重试'}`;
        // 详情保存与来源改名失败时用户要留在原地修改：未落盘的错误内联在面板错误区（草稿保留）；落盘后的刷新回执与其余动作失败走 Toast。
        if (!committed && (method === 'save' || method === 'sourceSave')) setError(message);
        else reportFailure(message);
        onError?.();
      },
    });
  }
  function show(record: McpConnectionView) { setError(''); setDetail({ kind: 'read', id: record.id }); setToolQuery(''); }
  function openOfficial(packageName: string) {
    setError(''); setOfficialConfirm(null); setDetail({ kind: 'official', packageName });
  }
  function followOfficialConnect(packageName: string, value: unknown): void {
    if (!packageName) return;
    const result = value as { operationId?: string; authorizationUrl?: string } | undefined;
    const opened = new Set<string>();
    followedConnects.current.set(packageName, { ...(result?.operationId ? { id: result.operationId } : {}), opened });
    if (result?.authorizationUrl) {
      opened.add(result.authorizationUrl);
      openAuthorizationPage(result.authorizationUrl);
    }
  }
  function runOfficialButton(button: McpOfficialConnectorAccountButton): void {
    const packageName = officialPackage;
    if (!packageName) return;
    setOfficialConfirm(null);
    if (button.command.kind === 'open') {
      // 快照已有地址时直接在点击事件里打开，避免异步回调丢失用户手势触发。
      const known = snapshot?.officialConnectors.find(item => item.packageName === packageName)?.account?.authorizationUrl;
      if (known) { openAuthorizationPage(known); return; }
      void call<{ authorizationUrl?: string }>('officialAccountAction', { packageName, kind: 'open' }).then(value => {
        if (value.authorizationUrl) openAuthorizationPage(value.authorizationUrl);
      }).catch(reason => { reportFailure(reason instanceof Error ? reason.message : String(reason)); });
      return;
    }
    if (button.command.kind === 'cancel') {
      void act('officialAccountAction', { packageName, kind: 'cancel' });
      return;
    }
    if (!button.command.operation) return;
    void act('officialConnect', { packageName, operation: button.command.operation }, value => {
      followOfficialConnect(packageName, value);
    });
  }
  function chooseOfficialButton(button: McpOfficialConnectorAccountButton): void {
    if (button.confirm) { setOfficialConfirm(button); return; }
    runOfficialButton(button);
  }
  function create(candidate?: McpCandidate) {
    const draftKey = candidate ? `market:${candidate.sourceId ?? ''}:${candidate.id ?? candidate.name}` : 'create';
    setError(''); setAddTab('create');
    setForm(draftCache[draftKey] ?? (candidate ? formFromCandidate(candidate) : formFor()));
    setDetail({ kind: 'create', draftKey, candidate });
  }
  function back() {
    if (detail?.kind === 'edit') {
      setDraftCache(cache => ({ ...cache, [detail.id!]: form })); setDetail({ kind: 'read', id: detail.id });
    } else if (detail?.kind === 'remove' && !detail.id) {
      setDetail({ kind: 'sources' });
    } else {
      if (detail?.kind === 'create') setDraftCache(cache => ({ ...cache, [detail.draftKey ?? 'create']: form }));
      setOfficialConfirm(null);
      setAuthTransition(false);
      setDetail(null);
    }
    setError('');
  }
  function loadImports() {
    setImportBusy(true); setImportError('');
    void call<McpImportSourceView[]>('scanImports').then(value => {
      if (!mounted.current) return;
      setImportSources(Array.isArray(value) ? value : []);
      setSelectedPicks([]);
    }).catch(reason => {
      if (!mounted.current) return;
      setImportSources([]); setSelectedPicks([]);
      setImportError(reason instanceof Error ? reason.message : '无法读取可导入的服务器');
    }).finally(() => { if (mounted.current) setImportBusy(false); });
  }
  const item = snapshot?.connections.find(c => c.id === detail?.id);
  const official = detail?.kind === 'official'
    ? snapshot?.officialConnectors.find(record => record.packageName === detail.packageName) : undefined;
  // 官方操作仍由宿主持有；页面只跟踪本浏览器发起的那次，授权页出现时按 URL 自动打开一次（与官方 BrowserAccounts.track 一致）。
  useEffect(() => {
    if (!snapshot) return;
    for (const [packageName, follow] of followedConnects.current) {
      const account = snapshot.officialConnectors.find(item => item.packageName === packageName)?.account;
      if (!account) continue;
      if (follow.id && account.operationId && account.operationId !== follow.id) continue;
      const url = account.authorizationUrl;
      if (!url || follow.opened.has(url)) continue;
      follow.opened.add(url);
      openAuthorizationPage(url);
    }
  }, [snapshot]);
  // 连接弹窗等到授权页地址出现后就地更新链接并结束等待态，不先退回「我的连接」列表。
  useEffect(() => {
    if (!snapshot || detail?.kind !== 'connectorConnect' || !detail.packageName) return;
    const url = snapshot.officialConnectors.find(item => item.packageName === detail.packageName)?.account?.authorizationUrl;
    if (!url) return;
    if (url !== detail.authorizationUrl) {
      setDetail(current => current && current.kind === 'connectorConnect' && current.packageName === detail.packageName
        ? { ...current, authorizationUrl: url } : current);
    }
    setAuthTransition(false);
  }, [snapshot, detail?.kind, detail?.packageName, detail?.authorizationUrl]);
  useEffect(() => { setAuthorizationUrl(item?.authorizationUrl ?? ''); }, [item?.authorizationUrl, item?.id]);
  const connectionProjects = projects.filter(p => snapshot?.connections.some(c => c.scope === 'project' && c.projectIds.includes(p.projectId)));
  const groups = [{ value: '', label: '全部连接' }, { value: 'global', label: '全局连接' },
    ...connectionProjects.map(p => ({ value: p.projectId, label: p.title }))];
  const activeGroup = snapshot && !groups.some(option => option.value === group) ? '' : group;
  useEffect(() => {
    if (activeGroup !== group) setGroup(activeGroup);
  }, [activeGroup, group]);
  const filtered = snapshot?.connections.filter(c => (!activeGroup || activeGroup === 'global' && c.scope === 'global' || c.projectIds.includes(activeGroup))
    && `${c.name} ${c.description}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || b.installedAt - a.installedAt) ?? [];
  const metadata = detail?.candidate?.metadata;
  const manualCreate = detail?.kind === 'create' && !detail.candidate;
  const marketCreate = detail?.kind === 'create' && !!detail.candidate;
  const patchDraft = (value: Partial<Form>) => setForm(current => ({ ...current, ...value }));
  const updateRow = (field: 'headers' | 'env', index: number, change: Partial<McpDraftRow>) => setForm(current => ({
    ...current,
    [field]: current[field].map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, ...change };
      if ((change.value !== undefined || change.secret === false) && row.ref !== undefined && !('ref' in change)) delete next.ref;
      return next;
    }),
  }));
  const addRow = (field: 'headers' | 'env') => setForm(current => ({ ...current, [field]: [...current[field], { key: '', value: '', secret: false }] }));
  const removeRow = (field: 'headers' | 'env', index: number) => setForm(current => ({ ...current, [field]: current[field].filter((_, i) => i !== index) }));
  const updateArg = (index: number, value: string) => setForm(current => ({ ...current, args: current.args.map((arg, i) => i === index ? value : arg) }));
  const addArg = () => setForm(current => ({ ...current, args: [...current.args, ''] }));
  const removeArg = (index: number) => setForm(current => ({ ...current, args: current.args.filter((_, i) => i !== index) }));
  const textField = (label: string, key: 'name' | 'url' | 'command' | 'cwd' | 'clientId' | 'scope',
    options?: { type?: string; disabled?: boolean; placeholder?: string }) =>
    <FormField label={label}><input aria-label={label} type={options?.type ?? 'text'} value={form[key]} disabled={busy || options?.disabled}
      placeholder={options?.placeholder}
      onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))}/></FormField>;
  const selectField = (label: string, value: string, options: { value: string; label: string }[], change: (value: string) => void) =>
    <FormField label={label}><Picker label={label} value={value} options={options} disabled={busy} onChange={change}/></FormField>;
  const restartNote = (value: unknown) => {
    if ((value as { restartRequired?: boolean } | undefined)?.restartRequired) notify?.(t('官方连接器已变更，重启宿主后生效'), 'info');
  };
  const rowsEditor = (label: string, field: 'headers' | 'env') => <FormField label={label}><div className="mcp-row-list">
    {form[field].map((row, index) => <div className="mcp-row" key={index}>
      <input aria-label={t('名称')} placeholder={t('名称')} value={row.key} disabled={busy} onChange={e => updateRow(field, index, { key: e.target.value })}/>
      <input aria-label={t('值')} placeholder={row.ref && !row.value ? t('已保存，留空则不变') : t('值')} value={row.value} disabled={busy}
        type={row.secret ? 'password' : 'text'} autoComplete="off" onChange={e => updateRow(field, index, { value: e.target.value })}/>
      <label><input type="checkbox" checked={row.secret} disabled={busy} onChange={e => updateRow(field, index, { secret: e.target.checked })}/>{t('作为密钥')}</label>
      <button type="button" aria-label={t('删除这一行')} disabled={busy} onClick={() => removeRow(field, index)}>{t('删除')}</button>
    </div>)}
    <button type="button" disabled={busy} onClick={() => addRow(field)}><Icon name="plus"/>{field === 'headers' ? t('添加请求头') : t('添加环境变量')}</button>
  </div></FormField>;
  const argsEditor = () => <FormField label={t('参数')}><div className="mcp-row-list">
    {form.args.map((arg, index) => <div className="mcp-row mcp-row-arg" key={index}>
      <input aria-label={t('第 {p0} 个参数', { p0: index + 1 })} placeholder={t('第 {p0} 个参数', { p0: index + 1 })} value={arg} disabled={busy}
        onChange={e => updateArg(index, e.target.value)}/>
      <button type="button" disabled={busy} onClick={() => removeArg(index)}>{t('删除')}</button>
    </div>)}
    <button type="button" disabled={busy} onClick={addArg}><Icon name="plus"/>{t('添加参数')}</button>
  </div></FormField>;
  function saveForm() {
    const draft: McpServerDraft = { ...form, name: form.name.trim() };
    const input = detail?.kind === 'edit' && item
      ? { id: item.id, revision: item.revision, draft }
      : { draft };
    void act('save', input, value => {
      const record = value as McpConnectionView;
      if (detail?.candidate) connections.set(candidateKey(detail.candidate), record.id);
      if (snapshot) setSnapshot({ ...snapshot, connections: [...snapshot.connections.filter(row => row.id !== record.id), record] });
      setDraftCache(cache => { const next = { ...cache }; delete next[record.id]; delete next[detail?.draftKey ?? 'create']; return next; });
      setDetail({ kind: record.auth === 'oauth' && record.enabled ? 'oauth' : 'read', id: record.id });
    });
  }
  async function exportItem() {
    await act('export', { id: item?.id }, value => {
      const result = value as { content: string; filename: string };
      downloadBlob(new Blob([result.content], { type: 'application/json' }), result.filename);
    });
  }
  const sourceRename = (source: McpSource) => {
    if (!renameText.trim()) { setError('请输入来源名称'); return; }
    if (renameText.trim() === source.name) { setRenameId(''); return; }
    void act('sourceSave', { ...source, name: renameText }, () => setRenameId(''));
  };
  return <ModalFlow embedded={embedded} onModalState={onModalState} main={
    <Modal title="工作台概览" onClose={onClose} drawer className="stats-drawer" busy={busy}>
      <div className="settings-layout">{navigation}<div className="settings-content"><section className="settings-panel" id="workbase-mcp-panel">
      <div className="integration-manager" data-integration="mcp">
        <div className="integration-heading"><h3>连接器管理</h3><button className="primary" type="button" onClick={() => create()}><Icon name="plus"/>添加连接</button>
          {onSettings && <IconButton name="settings" label="连接器设置" outlined disabled={busy || importBusy} onClick={onSettings}/>}</div>
        <p className="integration-caption">管理自有连接、工具和市场来源；外部连接不自动接管。</p>
        <div className="settings-subtabs" role="tablist" aria-label="连接器分类" onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault();
          const keys: Tab[] = ['connections', 'catalog'];
          const next = keys[nextTabIndex(e.key, keys.indexOf(tab), keys.length)]!; setTab(next); document.getElementById(`integration-mcp-tab-${next}`)?.focus();
        }}>
          {([['connections', '我的连接'], ['catalog', '连接器市场']] as const).map(([key, label]) =>
            <button type="button" role="tab" id={`integration-mcp-tab-${key}`} aria-controls="integration-mcp-page"
              tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} key={key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        <div className="integration-workspace" data-grouped={tab === 'connections'} id="integration-mcp-page"
          role="tabpanel" aria-labelledby={`integration-mcp-tab-${tab}`}>
          {tab === 'connections' && <aside className="integration-groups" aria-label="连接器应用范围分组">
            <label className="stats-group-search"><Icon name="search"/><input type="search" aria-label="搜索连接"
              placeholder="搜索连接" value={query} onChange={e => setQuery(e.target.value)}/></label>
            <p className="integration-group-title">按应用范围</p><div className="integration-group-list">
              {groups.map(option => <button type="button" className="stats-group-entry" aria-pressed={activeGroup === option.value} key={option.value}
                title={option.label} onClick={() => setGroup(option.value)}><Icon name={option.value ? 'folder' : 'grid'}/>
                <span className="stats-group-copy"><strong>{option.label}</strong></span></button>)}</div>
            <div className="integration-mobile-group">{scopeGroup()}</div>
          </aside>}
          <div className="integration-main">
            {tab === 'catalog' && <div className="integration-toolbar" data-compact-search><label className="stats-group-search"><Icon name="search"/>
              <input type="search" aria-label="搜索连接器市场" value={query} placeholder="搜索名称或说明" onChange={e => setQuery(e.target.value)}/></label>
              <IconButton name="settings" label="市场来源" outlined disabled={busy || !snapshot}
                onClick={() => { setError(''); setDetail({ kind: 'sources' }); }}/>
              <IconButton name="refresh" label={marketLoading ? '正在加载市场目录' : '加载市场'} outlined disabled={busy || marketLoading || !snapshot}
                onClick={() => { setMarketLoading(true); setMarketRevision(revision => revision + 1); }}/></div>}
            {error && <p role="alert" className="integration-form-error">{errorText(error)}</p>}
            {loadError && <p role="alert" className="integration-form-error">{errorText(loadError)}</p>}
            {!snapshot && !loadError && <p role="status">正在读取连接器配置</p>}
            {snapshot && !snapshot.capabilities.connection && <p className="integration-status-line" role="status">官方连接器客户端不可用；可管理配置，不能建立连接。</p>}
            <div className="integration-records" ref={recordsRef} tabIndex={0} aria-label="连接器管理记录" aria-busy={tab === 'catalog' && marketLoading} onScroll={e => {
              if (memory) { memory.extensions.mcp = { tab, group, search: query, scroll: e.currentTarget.scrollTop }; memory.save(); }
            }}>
              {tab === 'connections' && (!activeGroup || activeGroup === 'global') && snapshot?.officialConnectors?.map(record => {
                const name = officialTitle(record);
                const status = officialCardStatus(record);
                return <article className="integration-record" key={`official:${record.packageName}`} data-i-row={`official:${record.packageName}`}>
                  <span className="integration-record-icon"><Icon name="plug"/></span><div className="integration-record-copy">
                  <div className="integration-record-title">
                    <button type="button" title={name} onClick={() => openOfficial(record.packageName)}>{name}</button>
                    {status && <CardStatusTag status={status}/>}
                  </div>
                    <p title={record.packageName}>{t('官方连接器')}</p>
                  </div><div className="integration-record-actions">
                    {record.state === 'missing'
                      ? <button type="button" className="primary" disabled={busy} onClick={() => {
                        void act('officialInstall', { packageName: record.packageName }, value => {
                          restartNote(value);
                          const result = value as { pendingBuilds?: string[]; restartRequired?: boolean } | undefined;
                          if (!result?.pendingBuilds?.length && !result?.restartRequired) setConnectPrompt(record.packageName);
                        });
                      }}>{t('安装')}</button>
                      : <Toggle label={`${record.state === 'enabled' ? t('停用') : t('启用')} ${name}`} checked={record.state === 'enabled'} disabled={busy}
                        onChange={() => { void act('officialToggle', { packageName: record.packageName, enabled: record.state !== 'enabled' }, value => {
                          restartNote(value);
                          if (record.state !== 'enabled' && !(value as { restartRequired?: boolean } | undefined)?.restartRequired) {
                            setConnectPrompt(record.packageName);
                          } else if (record.state === 'enabled') setConnectPrompt('');
                        }); }}/>}
                  </div></article>;
              })}
              {tab === 'connections' && filtered.map(record => {
                const status = customCardStatus(record);
                return <article className="integration-record" key={record.id} data-i-row={record.id}>
                <span className="integration-record-icon"><Icon name="plug"/></span><div className="integration-record-copy">
                  <div className="integration-record-title"><button type="button" title={record.name} onClick={() => show(record)}>{record.name}</button>
                    {status && <CardStatusTag status={status}/>}
                    {record.issue && <span className="integration-card-warning" role="img" title={errorText(record.issue)} aria-label={errorText(record.issue)}><Icon name="alert"/></span>}</div>
                  <p title={record.description || '连接器'}>{record.description || '连接器'}</p>
                </div><div className="integration-record-actions">
                  <Toggle label={`${record.enabled ? '停用' : '启用'} ${record.name}`} checked={record.enabled} disabled={busy}
                    onChange={() => { void act('toggle', { id: record.id, enabled: !record.enabled }); }} /></div>
              </article>; })}
              {tab === 'connections' && snapshot?.foreign.map(record => <div className="integration-record" key={`foreign:${record.name}`}>
                <span className="integration-record-icon"><Icon name="plug"/></span><div className="integration-record-copy">
                  <div className="integration-record-title"><strong>{record.name}</strong></div><p>{t(record.source)} · 只读，未接管</p></div>
              </div>)}
              {tab === 'catalog' && market.map((candidate, index) => {
                const id = connections.get(candidateKey(candidate));
                const record = snapshot?.connections.find(row => id ? row.id === id : sameEndpoint(candidate, row));
                const open = () => record ? show(record) : create(candidate);
                return <article className="integration-record" key={`${candidate.sourceId}:${index}`}>
                <span className="integration-record-icon"><Icon name="plug"/></span><div className="integration-record-copy">
                  <div className="integration-record-title"><button type="button" disabled={busy} onClick={open}>{candidate.name}</button>
                    {candidate.issue && <span className="integration-card-warning" role="img" title={errorText(candidate.issue)} aria-label={errorText(candidate.issue)}><Icon name="alert"/></span>}</div>
                  <p title={candidate.description}>{candidate.description}</p></div><div className="integration-record-actions">
                  <button type="button" className={record ? undefined : 'primary'} disabled={busy} onClick={open}>{record ? t(mcpStateLabels[record.state]) : '连接'}</button></div></article>;
              })}
              {tab === 'catalog' && marketError && !loadError && <p role="status" className="integration-help">{errorText(marketError)}</p>}
              {tab === 'catalog' && marketLoading && !market.length && <p role="status" className="integration-help">正在加载市场目录</p>}
              {snapshot && tab === 'connections' && !filtered.length && (!snapshot.connections.length && !snapshot.officialConnectors?.length
                ? <div className="integration-empty" role="status"><Icon name="plug"/><strong>暂无连接</strong><p>添加连接后可在此启用工具并按项目分配。</p></div>
                : <p className="integration-help" role="status">没有符合条件的连接</p>)}
            </div>
          </div>
        </div>
      </div>
      </section></div></div>
    </Modal>
    } detail={detail && <Modal title={detail.kind === 'create' ? '添加连接' : detail.kind === 'sources' ? '市场来源'
      : detail.kind === 'edit' ? '编辑连接' : detail.kind === 'remove' ? '确认移除' : detail.kind === 'installApprove' ? '确认安装'
        : detail.kind === 'connectorConnect' ? localizedText(detail.account?.activation.title) || t('连接账号')
          : detail.kind === 'official' ? (official ? officialTitle(official) : t('连接详情')) : item?.name ?? '连接详情'}
      onClose={back} busy={busy || importBusy} drawer className="stats-drawer"
      leading={<IconButton name="back" label="返回" disabled={busy || importBusy} onClick={back}/>}>
      <div className="settings-layout"><section className="integration-detail"><div className="integration-detail-layout" data-single={!manualCreate}>
      {manualCreate && <nav className="integration-detail-nav" role="tablist" aria-label="添加方式" onKeyDown={e => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault(); const addKeys = ['create', 'import'] as const;
        const next = addKeys[nextTabIndex(e.key, addKeys.indexOf(addTab), addKeys.length)]!;
        chooseAddTab(next); document.getElementById(`integration-mcp-add-${next}`)?.focus();
      }}>
        {(['create', 'import'] as const).map(key => <button type="button" role="tab" id={`integration-mcp-add-${key}`}
          aria-controls="integration-mcp-add-pane" tabIndex={addTab === key ? 0 : -1} aria-selected={addTab === key} key={key}
          onClick={() => chooseAddTab(key)}><Icon name={key === 'create' ? 'plug' : 'archive'}/>{key === 'create' ? '添加连接' : '导入配置'}</button>)}
      </nav>}
      <div className="integration-detail-main">
        {detail.kind === 'sources' && <div className="todo-detail-summary skill-detail-summary">
          <p className="integration-detail-caption">开关设置即时保存；目录仅用于浏览，不自动连接。</p></div>}
        {(detail.kind === 'read' || detail.kind === 'oauth') && item && <div className="todo-detail-summary skill-detail-summary"><div className="todo-detail-meta">
          <span className={`todo-status ${item.state === 'connected' ? 'done' : ''}`}><Icon name={item.state === 'connected' ? 'check-circle' : ['error', 'auth'].includes(item.state) ? 'alert' : 'clock'}/>{t(mcpStateLabels[item.state])}</span>
          <span>{item.scope === 'global' ? '全局' : item.projectIds.map(id => projects.find(p => p.projectId === id)?.title ?? '不可用项目').join('、')}</span><span>{item.transport === 'http' ? 'HTTP' : '本地命令'} · {item.auth === 'none' ? '无需认证' : item.auth === 'oauth' ? 'OAuth' : '密钥认证'}</span>
          <button type="button" className="skill-export" disabled={busy} onClick={() => { void exportItem(); }}>导出配置</button>
          {['error', 'unknown', 'auth'].includes(item.state) && <button type="button" className="skill-export" disabled={busy || !snapshot?.capabilities.connection || item.auth === 'oauth'}
            onClick={() => { void act('reconnect', { id: item.id }); }}>重新连接</button>}
          {item.auth === 'oauth' && <button type="button" className="skill-export" disabled={busy || !snapshot?.capabilities.oauth || !item.enabled}
            onClick={() => { setAuthorizationUrl(''); setDetail({ kind: 'oauth', id: item.id }); }}>授权管理</button>}
        </div></div>}
        {detail.kind === 'official' && official && <div className="todo-detail-summary skill-detail-summary"><div className="todo-detail-meta">
          <span className={`todo-status ${official.state === 'enabled' ? 'done' : ''}`}><Icon name={official.state === 'enabled' ? 'check-circle' : official.state === 'missing' ? 'clock' : 'plug'}/>{officialStateLabel(official.state)}</span>
          {official.version && <span>v{official.version}</span>}
          <span>{official.packageName}</span>
        </div></div>}
        <div className="integration-detail-body" id="integration-mcp-add-pane"
        role={manualCreate ? 'tabpanel' : undefined} aria-labelledby={manualCreate ? `integration-mcp-add-${addTab}` : undefined}>
        {error && <p className="integration-form-error" role="alert">{errorText(error)}</p>}
        {detail.kind === 'official' && !official && <p role="status">{t('连接器信息不可用')}</p>}
        {detail.kind === 'official' && official && <div className="wb-official-detail">
          <p className="integration-reading integration-description">{localizedText(official.description) || t('暂无连接说明。')}</p>
          {officialDetailLoading && <p role="status" className="integration-help">{t('正在读取官方详情…')}</p>}
          {officialDetailError && <p className="integration-form-error" role="alert">{errorText(officialDetailError)}</p>}
          {officialDetail?.status === 'found' && (
            <div className="wb-official-detail-markdown">
              {officialDetail.markdown
                ? (api.renderMarkdown
                  ? api.renderMarkdown(officialDetail.markdown,
                    officialDetailImages(officialDetail, official.packageName, official.state === 'missing'))
                  : <pre className="integration-code-view">{officialDetail.markdown}</pre>)
                : <p className="integration-help">{t('官方详情为空。')}</p>}
            </div>
          )}
          {officialDetail?.status === 'none' && <p className="integration-help">
            {official.state === 'missing' ? t('安装后可查看官方详情文档。') : t('该连接器没有官方详情文档。')}</p>}
          {official.account && <section className="wb-official-account" aria-label={localizedText(official.account.title) || t('账号')}>
            <div className="wb-official-account-head">
              <div>
                <h3>{localizedText(official.account.title) || t('账号')}</h3>
                {official.account.detail && <p className="integration-help">{localizedText(official.account.detail)}</p>}
              </div>
              <div className="wb-official-account-actions">
                <span className={`todo-status ${official.account.phase === 'connected' ? 'done' : ''}`}>
                  <Icon name={official.account.phase === 'connected' ? 'check-circle' : official.account.phase === 'checking' || official.account.phase === 'connecting' ? 'clock' : 'plug'}/>
                  {localizedText(official.account.status) || accountPhaseLabel(official.account.phase)}
                </span>
                {official.account.buttons?.length
                  ? official.account.buttons.map((button, index) => <button type="button" key={`${index}:${localizedText(button.label)}`}
                    className={button.variant === 'primary' ? 'primary' : undefined} disabled={busy}
                    onClick={() => chooseOfficialButton(button)}>{localizedText(button.label)}</button>)
                  : official.account.phase === 'disconnected' && official.account.connectOperation
                    ? <button type="button" className="primary" disabled={busy} onClick={() => {
                      if (official.account?.connectOperation) runOfficialButton({
                        label: official.account.activation.connect,
                        command: { kind: 'start', operation: official.account.connectOperation },
                      });
                    }}>{localizedText(official.account.activation.connect) || t('连接账号')}</button>
                    : null}
              </div>
            </div>
            {official.account.hint && <p className="integration-help">{localizedText(official.account.hint)}</p>}
            {official.account.notes?.map((note, index) => <p className="integration-help" key={index}>
              {localizedText(note.text)}
              {note.button && <button type="button" disabled={busy} onClick={() => chooseOfficialButton(note.button!)}>{localizedText(note.button.label)}</button>}
            </p>)}
            {official.account.failure && <p className="integration-form-error" role="alert">
              {localizedText(official.account.failure.text)}
              {official.account.failure.details?.map((detail, index) => <span key={index}> · {detail}</span>)}
            </p>}
            {officialConfirm && <div className="wb-official-confirm" role="group" aria-label={localizedText(officialConfirm.confirm?.title) || t('确认操作')}>
              <strong>{localizedText(officialConfirm.confirm?.title)}</strong>
              <p>{localizedText(officialConfirm.confirm?.body)}</p>
              <div className="wb-official-confirm-actions">
                <button type="button" disabled={busy} onClick={() => setOfficialConfirm(null)}>{t('取消')}</button>
                <button type="button" className={officialConfirm.variant === 'primary' ? 'primary' : undefined} disabled={busy}
                  onClick={() => runOfficialButton(officialConfirm)}>{localizedText(officialConfirm.confirm?.label)}</button>
              </div>
            </div>}
          </section>}
          {official.components?.length ? <section className="wb-official-components">
            <h3>{t('包含的组件')} <small>{t('共 {p0} 个', { p0: official.components.length })}{official.components.some(component => component.running)
              ? ` · ${official.components.filter(component => component.running).length} ${t('运行中')}` : ''}</small></h3>
            {official.components.map(component => <article className="integration-record" key={component.id}>
              <span className="integration-record-icon"><Icon name="plug"/></span>
              <div className="integration-record-copy">
                <div className="integration-record-title"><strong>{localizedText(component.title) || component.moduleName || component.id}</strong></div>
                {component.description && <p>{localizedText(component.description)}</p>}
                <p className="integration-help">{[component.moduleName, official.packageName].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="integration-record-actions">
                <span className={`todo-status ${component.running ? 'done' : ''}`}>{component.running ? t('运行中') : t('未运行')}</span>
                {official.components?.length === 1 && official.state !== 'missing' && <Toggle label={`${official.state === 'enabled' ? t('停用') : t('启用')} ${officialTitle(official)}`}
                  checked={official.state === 'enabled'} disabled={busy}
                  onChange={() => { void act('officialToggle', { packageName: official.packageName, enabled: official.state !== 'enabled' }); }}/>}
              </div>
            </article>)}
          </section> : null}
        </div>}
        {detail.candidate && <section className="mcp-market-overview" aria-label="服务介绍">
          <div className="integration-detail-identity"><span className="integration-record-icon"><Icon name="plug"/></span>
            <div><h3>{detail.candidate.name}</h3>{(metadata?.vendor || metadata?.category) &&
              <p className="integration-help">{[metadata.vendor, metadata.category].filter(Boolean).join(' · ')}</p>}</div>
            {metadata?.homepage && <a className="integration-help" href={metadata.homepage} target="_blank" rel="noopener noreferrer">服务主页</a>}</div>
          <p className="integration-reading integration-description">{metadata?.description || detail.candidate.description}</p>
          {detail.candidate.issue && <p className="integration-help" role="status">{errorText(detail.candidate.issue)}</p>}
        </section>}
        {detail.kind === 'sources' && <>
          <form id="integration-mcp-source-form" className="integration-source-form" onSubmit={e => {
            e.preventDefault(); void act('sourceSave', { name: sourceDraft.name, url: sourceDraft.url, enabled: true },
              () => setSourceDraft({ name: '', url: '' }));
          }} onKeyDown={preventImeSubmit}>
            <div className="integration-form-grid">
              <FormField label="来源名称"><input required disabled={busy} aria-label="来源名称" value={sourceDraft.name ?? ''}
                onChange={e => setSourceDraft(current => ({ ...current, name: e.target.value }))}/></FormField>
              <FormField label="目录地址"><input required disabled={busy} aria-label="目录地址" value={sourceDraft.url ?? ''}
                onChange={e => setSourceDraft(current => ({ ...current, url: e.target.value }))}/></FormField>
            </div>
          </form>
          <section className="integration-market-sources" aria-label="市场来源">
            {snapshot?.sources.map(source => <article className="integration-record integration-source-record" key={source.id}>
              <span className="integration-record-icon"><Icon name="plug"/></span><div className="integration-record-copy"><div className="integration-record-title">
                {renameId === source.id ? <input aria-label="来源名称" value={renameText} autoFocus disabled={busy}
                  onChange={e => setRenameText(e.target.value)} onBlur={() => sourceRename(source)}
                  onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter') { e.preventDefault(); sourceRename(source); }
                    if (e.key === 'Escape') { e.preventDefault(); setRenameId(''); } }}/>
                  : <><span className="integration-source-name" title={source.name}>{source.name}</span>{!source.builtin && <button type="button"
                    className="integration-source-edit" aria-label={`修改 ${source.name} 的名称`}
                    onClick={() => { setRenameId(source.id); setRenameText(source.name); }}><Icon name="pencil"/></button>}</>}
              </div><p title={source.url}>{source.url}</p></div><div className="integration-record-actions">
                <Toggle label={`启停 ${source.name}`} checked={source.enabled} disabled={busy}
                  onChange={() => { void act('sourceToggle', { id: source.id, enabled: !source.enabled }); }}/>
                {!source.builtin && <Menu label="来源操作" disabled={busy} items={[{ label: '移除来源', danger: true, action: () => {
                  setDetail({ kind: 'remove', sourceId: source.id });
                } }]}/>}</div></article>)}
            {!snapshot?.sources.length && <div className="integration-empty"><Icon name="plug"/><strong>暂无数据源</strong><p>添加连接后可在此管理默认值与订阅刷新。</p></div>}
          </section></>}
        {((detail.kind === 'edit' && !!item) || detail.kind === 'create' && addTab === 'create') && <form id="integration-mcp-edit-form"
          onSubmit={e => { e.preventDefault(); saveForm(); }} onKeyDown={preventImeSubmit}>
          <div className="integration-form-grid">
            {textField(t('名称'), 'name', { disabled: detail.kind === 'edit' })}
            <FormField label={t('连接方式')}><Picker label={t('连接方式')} value={form.transport} disabled={busy || detail.kind === 'edit'}
              options={[{ value: 'streamable-http', label: t('URL') }, { value: 'stdio', label: t('本地命令') }]}
              onChange={value => patchDraft({ transport: value as McpServerDraft['transport'] })}/></FormField>
            {form.transport === 'streamable-http' && <>
              <div className="integration-span">{textField(t('URL'), 'url', { placeholder: 'https://' })}</div>
              <FormField label={t('认证')}><Picker label={t('认证')} value={form.auth} disabled={busy}
                options={[{ value: 'none', label: t('无') }, { value: 'token', label: t('Bearer 令牌') }, { value: 'oauth', label: t('OAuth') }]}
                onChange={value => patchDraft({ auth: value as McpServerDraft['auth'] })}/></FormField>
              {form.auth === 'token' && <FormField label={t('令牌')}>
                <input aria-label={t('令牌')} type="password" autoComplete="off" disabled={busy}
                  placeholder={form.tokenRef ? t('已保存，留空则不变') : ''} value={form.token}
                  onChange={e => setForm(current => ({ ...current, token: e.target.value }))}/></FormField>}
              {form.auth === 'oauth' && <>
                {textField(t('Client ID（可选）'), 'clientId')}
                {textField(t('Scope（可选）'), 'scope')}
              </>}
              <div className="integration-span">{rowsEditor(t('请求头'), 'headers')}</div>
            </>}
            {form.transport === 'stdio' && <>
              {textField(t('启动命令'), 'command')}
              {textField(t('工作目录（可选）'), 'cwd')}
              <div className="integration-span">{argsEditor()}</div>
              <div className="integration-span">{rowsEditor(t('环境变量'), 'env')}</div>
            </>}
          </div>
          {form.auth === 'token' && <p className="integration-help">{t('已保存的令牌留空则不变；清除请在详情中操作。')}</p>}
          {form.auth === 'oauth' && snapshot && !snapshot.capabilities.oauth
            && <p className="integration-help" role="status">{t('官方授权服务不可用，暂不可授权。')}</p>}
        </form>}
        {detail.kind === 'create' && addTab === 'import' && <>
          <p className="integration-help">{t('只导入名称和 URL 或命令；请求头、环境变量和认证请在导入后设置。')}</p>
          {importBusy && <p role="status" className="integration-help">{t('正在读取配置文件…')}</p>}
          {importError && <p className="integration-form-error" role="alert">{errorText(importError)}</p>}
          {importSources.map(source => <section className="integration-import-items" key={`${source.kind}:${source.path}`}>
            <h3>{importSourceLabel(source.kind)}</h3>
            <p className="integration-help">{source.path}</p>
            {source.state === 'missing' && <p className="integration-help">{t('没有找到 {p0}', { p0: source.path })}</p>}
            {source.state === 'unreadable' && <p className="integration-help">
              {source.reason === 'access' ? t('无法读取 {p0}', { p0: source.path }) : t('无法解析 {p0}', { p0: source.path })}</p>}
            {source.state === 'read' && !source.servers.length && <p className="integration-help">{t('没有 MCP 服务器')}</p>}
            {source.state === 'read' && source.servers.map(entry => <label className="setting-row" key={entry.id}>
              <input type="checkbox" checked={selectedPicks.some(pick => pick.id === entry.id && pick.digest === entry.digest)}
                disabled={busy || importBusy || !!entry.blocked || importOutcomes.some(outcome => outcome.id === entry.id && outcome.status === 'imported')}
                onChange={e => setSelectedPicks(current => e.target.checked
                  ? [...current.filter(pick => pick.id !== entry.id), { id: entry.id, digest: entry.digest }]
                  : current.filter(pick => pick.id !== entry.id))}/>
              <div><strong>{entry.name}{entry.project ? ` · ${t('项目 {p0}', { p0: entry.project })}` : ''}</strong>
                <small>{[entry.command, entry.blocked ? importBlockText(entry.blocked) : entry.disabled ? t('在原工具中已停用，导入后会启用') : '']
                  .filter(Boolean).join(' · ')}</small></div>
            </label>)}
          </section>)}
          {importOutcomes.length > 0 && <section className="integration-import-items" aria-label={t('导入结果')}>
            {importOutcomes.map(outcome => <p className="integration-help" key={outcome.id} role="status">
              {outcome.status === 'imported' ? t('已导入') : outcome.status === 'skipped' ? t('已跳过') : t('未完成')}{outcome.message ? `：${errorText(outcome.message)}` : ''}</p>)}
          </section>}
        </>}
        {detail.kind === 'remove' && <p>移除{detail.id ? item?.name : snapshot?.sources.find(source => source.id === detail.sourceId)?.name}？仅影响工作台拥有的条目。</p>}
        {detail.kind === 'clear' && <p>明确清除此连接的全部凭据？配置保留，之后需要重新配置密钥。</p>}
        {detail.kind === 'installApprove' && <>
          <p>{t('安装官方连接器需要运行以下构建脚本，确认后才会继续安装：')}</p>
          <pre className="integration-code-view">{(detail.builds ?? []).join('\n')}</pre>
        </>}
        {detail.kind === 'connectorConnect' && <>
          <p>{localizedText(detail.account?.activation.body)}</p>
          {authTransition && !detail.authorizationUrl && <p className="integration-help" role="status">{t('正在打开授权页面…')}</p>}
          {detail.authorizationUrl && <p className="integration-help"><a href={detail.authorizationUrl}
            target="_blank" rel="noopener noreferrer">打开授权页</a></p>}
        </>}
        {(detail.kind === 'read' || detail.kind === 'oauth') && item && <>
          <h3>连接说明</h3>
          <p className="integration-reading integration-description">{item.description || '暂无连接说明。'}</p>
          {item.issue && <p className="integration-form-error" role="status">{errorText(item.issue)}</p>}
          {detail.kind === 'oauth' && <><p role="status">授权完成后会校验令牌并由官方客户端握手，未握手成功不会显示已连接。</p>
            <button type="button" disabled={busy || !snapshot?.capabilities.oauth || !!authorizationUrl || !!item.authorizationUrl}
              onClick={() => { void act('oauth', { id: item.id }, value => {
                setAuthorizationUrl((value as { authorizationUrl: string }).authorizationUrl);
              }); }}>开始授权</button>
            {(authorizationUrl || item.authorizationUrl) && <p className="integration-help"><a href={authorizationUrl || item.authorizationUrl}
              target="_blank" rel="noopener noreferrer">打开授权页</a> · 关闭面板后后台继续</p>}
            <button type="button" disabled={busy || !item.hasSecret || !snapshot?.capabilities.oauth}
              onClick={() => { void act('refreshToken', { id: item.id }, () => setAuthorizationUrl('')); }}>刷新令牌</button>
            <button type="button" disabled={busy} onClick={() => { void act('cancelOAuth', { id: item.id }, () => {
              setAuthorizationUrl(''); setDetail({ kind: 'read', id: item.id });
            }); }}>取消授权并保留配置</button></>}
          <h3>连接配置</h3>
          <pre className="integration-code-view">{item.transport === 'http' ? item.url : `${item.command}\n${JSON.stringify(item.args)}`}</pre>
          <p className="integration-help">超时 {item.timeoutSeconds} 秒 · {item.autoReconnect ? '自动重连' : '不自动重连'}</p>
          <details className="integration-tools"><summary>工具详情<small>{item.tools.filter(t => t.enabled).length} / {item.tools.length} 个已启用</small></summary>
            <label className="integration-tools-search"><Icon name="search"/><input type="search" aria-label="搜索工具名称或说明" value={toolQuery}
              onChange={e => setToolQuery(e.target.value)} placeholder="搜索工具名称或说明"/></label>
            {item.tools.filter(tool => `${tool.name} ${tool.description}`.toLowerCase().includes(toolQuery.toLowerCase())).map(tool =>
              <div className="integration-tool-item" key={tool.name}><div className="integration-tool-head"><details><summary>{tool.name}</summary><p className="integration-help">{tool.description}</p>
                <pre className="integration-code-view">{JSON.stringify(tool.inputSchema, null, 2)}</pre></details>
                <Toggle label={`启停工具 ${tool.name}`} checked={tool.enabled} disabled={busy || item.state !== 'connected'}
                  onChange={() => { void act('tool', { id: item.id, name: tool.name, enabled: !tool.enabled }); }}/></div></div>)}
            {item.state !== 'connected' && <p className="integration-help">连接不可用，工具开关暂不可用。</p>}
          </details>
        </>}
        {(detail.kind === 'read' || detail.kind === 'edit') && !item && <p role="status">连接已经移除，请返回列表。</p>}
      </div>{detail.kind !== 'official' && <footer className="dialog-footer">
        {detail.kind === 'sources' && <button type="submit" form="integration-mcp-source-form" className="primary"
          disabled={busy || !sourceDraft.name?.trim() || !sourceDraft.url?.trim()}><Icon name="plus"/>添加数据源</button>}
        {((detail.kind === 'edit' && !!item) || detail.kind === 'create' && addTab === 'create') && <>
          {detail.kind === 'edit' && <button type="button" disabled={busy} onClick={back}>取消</button>}
          <button type="submit" form="integration-mcp-edit-form" className="primary" disabled={busy}>{detail.kind === 'edit' ? '保存配置' : form.auth === 'oauth' ? '保存并授权' : '添加连接'}</button></>}
        {detail.kind === 'create' && addTab === 'import' && <button type="button" className="primary"
          disabled={busy || importBusy || !selectedPicks.length} onClick={() => { void act('importServers',
            { picks: selectedPicks }, value => {
              const outcomes = Array.isArray(value) ? value as McpImportOutcome[] : [];
              setImportOutcomes(outcomes);
              const imported = outcomes.filter(outcome => outcome.status === 'imported').length;
              const skipped = outcomes.filter(outcome => outcome.status === 'skipped').length;
              const failed = outcomes.filter(outcome => outcome.status === 'failed').length;
              notify?.(statusText(t(`已导入 ${imported} 个，跳过 ${skipped} 个，未完成 ${failed} 个`)), failed || !imported ? 'info' : 'success');
              setSelectedPicks(current => current.filter(pick => !outcomes.some(outcome => outcome.id === pick.id && outcome.status === 'imported')));
            }); }}>导入所选</button>}
        {detail.kind === 'remove' && <>
          <button type="button" disabled={busy} onClick={() => detail.id ? setDetail({ kind: 'read', id: detail.id }) : setDetail({ kind: 'sources' })}>取消</button>
          <button type="button" className="danger" disabled={busy} onClick={() => { void act(detail.id ? 'remove' : 'sourceRemove',
            { id: detail.id ?? detail.sourceId }, value => {
              const pending = (value as { credentialCleanupPending?: number }).credentialCleanupPending;
              if (pending) {
                const message = t(`条目已移除，${pending} 项凭据清理未确认，请检查官方凭据库`);
                notify?.(message, 'info'); setError(message);
              } else if (detail.id) notify?.('连接器已移除', 'success');
              setDetail(detail.id ? null : { kind: 'sources' });
            }); }}>确认移除</button></>}
        {detail.kind === 'clear' && <>
          <button type="button" disabled={busy} onClick={() => setDetail({ kind: 'read', id: detail.id })}>取消</button>
          <button type="button" className="danger" disabled={busy} onClick={() => { void act('clearCredentials',
            { id: detail.id }, () => setDetail({ kind: 'read', id: detail.id })); }}>确认清除凭据</button></>}
        {detail.kind === 'installApprove' && <>
          <button type="button" disabled={busy} onClick={() => setDetail(null)}>取消</button>
          <button type="button" className="primary" disabled={busy} onClick={() => { void act('officialInstall',
            { packageName: detail.packageName, approvedBuilds: detail.builds }, value => {
              const result = value as { pendingBuilds?: string[]; restartRequired?: boolean } | undefined;
              if (!result?.pendingBuilds?.length) {
                setDetail(null);
                if (!result?.restartRequired) setConnectPrompt(detail.packageName ?? '');
              }
            }); }}>允许并安装</button></>}
        {detail.kind === 'connectorConnect' && <>
          <button type="button" disabled={busy} onClick={() => { setAuthTransition(false); setDetail(null); }}>{t('稍后')}</button>
          <button type="button" className="primary" disabled={busy || authTransition || !detail.account?.connectOperation}
            onClick={() => {
              setAuthTransition(true);
              void act('officialConnect', { packageName: detail.packageName }, value => {
                followOfficialConnect(detail.packageName ?? '', value);
                const url = (value as { authorizationUrl?: string } | undefined)?.authorizationUrl;
                if (!url) return;
                setDetail(current => current && current.kind === 'connectorConnect' ? { ...current, authorizationUrl: url } : current);
                setAuthTransition(false);
              }, () => setAuthTransition(false));
            }}>{authTransition ? t('正在打开授权页面…') : localizedText(detail.account?.activation.connect) || t('连接账号')}</button></>}
        {(detail.kind === 'read' || detail.kind === 'oauth') && item && <>
          <button type="button" className="primary" disabled={busy} onClick={() => {
            setForm(draftCache[item.id] ?? formFor(item.draft)); setDetail({ kind: 'edit', id: item.id });
          }}>编辑配置</button>
            <Menu label="连接操作" disabled={busy} items={[{ label: '清除凭据', danger: true, disabled: !item.credentialRefs.length,
              action: () => setDetail({ kind: 'clear', id: item.id }) },
              { label: '移除连接', danger: true, action: () => setDetail({ kind: 'remove', id: item.id }) }]}/>
        </>}
      </footer>}</div></div></section></div>
    </Modal>}
  />;
  function scopeGroup() {
    return <Picker label="连接分组" value={activeGroup} options={groups} onChange={setGroup}/>;
  }
}
