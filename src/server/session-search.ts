import type { Context } from '@deepseek-ai/cordis';
import type { Entry } from '@deepseek-ai/cordis-plugin-loader';
import type { PluginPackages } from '@deepseek-ai/dsh-app-boot';
import type { SessionQueryEngine, SessionSearchRequest } from '@deepseek-ai/dsh-session-query';
import type { SessionId } from '@deepseek-ai/dsh-session';
import type { SessionSearch, SessionSearchStatus } from '../shared/model.js';
import { optionalService } from './host-contract.js';

// Cordis 公开 const enum 的 ACTIVE 值；该枚举没有 JavaScript 导出。
const ACTIVE = 2;
const bundleName = '@deepseek-ai/dsh-experimental-session-search';
const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

interface HostSessionSearchResult {
  items?: readonly { sessionId?: unknown; match?: { snippet?: unknown } }[];
  hasMore?: unknown;
}
interface HostSessionSearchService {
  capabilities?(): { enabled?: unknown } | undefined;
  search?(query: {
    query: string;
    fields?: readonly string[];
    includeSessionIds?: readonly SessionId[];
    limit?: number;
  }, options?: { signal?: AbortSignal; preferContentExcerpt?: boolean }): Promise<HostSessionSearchResult>;
}

/**
 * 0.4.0 起正文搜索由宿主公开 `ctx.sessionSearch` 提供（session-search-sqlite）；
 * 旧宿主仍回退到 experimental-session-search 隔离组中的 sessionQuery 索引。
 */
export function createSessionSearch(ctx: Context) {
  const hostSearch = () => {
    const service = optionalService<HostSessionSearchService>(ctx, 'sessionSearch');
    if (!service || typeof service.search !== 'function') return undefined;
    return service;
  };
  const hostEnabled = (service: HostSessionSearchService | undefined) => {
    if (!service) return false;
    try { return service.capabilities?.()?.enabled === true; } catch { return false; }
  };
  const hasHostSearchArchitecture = () => {
    if (hostSearch() !== undefined) return true;
    try {
      const loader = ctx.get('loader') as Context['loader'] | undefined;
      if (!loader || typeof loader.entries !== 'function') return false;
      return [...loader.entries()].some(entry => entry.options.name === '@deepseek-ai/dsh-session-search-sqlite'
        || entry.options.id === 'session-search-sqlite');
    } catch { return false; }
  };

  const legacyResolve = () => {
    const loader = ctx.get('loader') as Context['loader'] | undefined;
    if (!loader || typeof loader.entries !== 'function') return;
    const entries = [...loader.entries()];
    const active = (entry: Entry) => !entry.disabled && entry.fiber?.state === ACTIVE;
    const group = entries.find(entry => entry.options.id === 'optional-session-search'
      && entry.options.name === 'cordis:group' && entry.options.group === true && active(entry));
    if (!group) return;
    const child = (id: string, name: string) => entries.find(entry => entry.options.id === id
      && entry.options.name === name && entry.parent.ctx.fiber === group.fiber && active(entry));
    const engine = child('optional-session-query-sqlite', '@deepseek-ai/dsh-session-query-sqlite');
    const tools = child('optional-tool-session-query', '@deepseek-ai/dsh-tool-session-query');
    if (!engine?.fiber || !tools?.fiber) return;
    const provision = [...engine.fiber.provisions].find(impl => impl.name === 'sessionQuery' && impl.value);
    const provider = engine.fiber.ctx.get('sessionQuery') as SessionQueryEngine | undefined;
    // 必须由索引子节点实际提供服务，拒绝父级服务回落。
    if (!provision || !provider || typeof provider.searchSessions !== 'function') return;
    return { provider, provision };
  };

  const status = (): SessionSearchStatus => {
    const service = hostSearch();
    if (service !== undefined) return { enabled: hostEnabled(service), showDependency: false };
    if (hasHostSearchArchitecture()) return { enabled: false, showDependency: false };
    if (legacyResolve()) return { enabled: true, showDependency: false };
    try {
      const loader = ctx.get('loader') as Context['loader'] | undefined;
      const packages = ctx.get('pluginPackages') as PluginPackages | undefined;
      if (!loader || !packages) return { enabled: false, showDependency: false };
      const baseUrl = loader.config.baseUrl ?? import.meta.url;
      const pkg = packages.packageOf(bundleName, baseUrl);
      const bundle = record(record(pkg?.manifest.dsh)?.bundle);
      const meta = packages.metaOf(bundleName, baseUrl);
      const platforms = bundle?.platforms;
      const group = [...loader.entries()].find(entry => entry.options.id === 'optional-session-search');
      // 缺失、默认隐藏、元数据错误或启用未就绪时，均不推荐添加套件。
      const available = pkg?.name === bundleName && !!bundle && !!meta && !meta.error
        && bundle.listedByDefault !== false
        && (platforms === undefined || Array.isArray(platforms) && platforms.includes(process.platform))
        && (!group || group.disabled);
      return { enabled: false, showDependency: available };
    } catch {
      return { enabled: false, showDependency: false };
    }
  };

  const search = async (query: string, signal: AbortSignal, sessionIds: readonly string[]): Promise<SessionSearch> => {
    signal.throwIfAborted();
    if (!sessionIds.length) return { items: [], hasMore: false };
    const service = hostSearch();
    if (service !== undefined) {
      if (!hostEnabled(service)) return { items: [], hasMore: false };
      const visible = new Set(sessionIds);
      const result = await service.search!({
        query,
        fields: ['prompt', 'response'],
        includeSessionIds: sessionIds as readonly SessionId[],
        limit: 20,
      }, { signal, preferContentExcerpt: true }).catch(error => {
        signal.throwIfAborted();
        if (hostSearch() !== service) return undefined;
        throw error;
      });
      signal.throwIfAborted();
      // 服务卸载或重载后，不发布旧服务的在途结果。
      if (!result || hostSearch() !== service) return { items: [], hasMore: false };
      const seen = new Set<string>();
      const items = (result.items ?? []).flatMap(hit => {
        const id = typeof hit?.sessionId === 'string' ? hit.sessionId : '';
        const snippet = typeof hit?.match?.snippet === 'string' ? hit.match.snippet : '';
        if (!visible.has(id) || seen.has(id)) return [];
        seen.add(id);
        return [{ sessionId: id, snippet: Array.from(snippet).slice(0, 240).join('') }];
      });
      return { items, hasMore: result.hasMore === true };
    }
    if (hasHostSearchArchitecture()) return { items: [], hasMore: false };
    const resolved = legacyResolve();
    if (!resolved) return { items: [], hasMore: false };
    const { provider, provision } = resolved;
    const visible = new Set(sessionIds);
    const request: SessionSearchRequest = {
      query, limit: 20,
      sessionFilters: [{ kind: 'id', values: sessionIds as readonly SessionId[] }],
      eventFilters: [
        { kind: 'type', values: ['user/message', 'assistant/message'] },
        { kind: 'surface', values: ['current'] },
      ],
    };
    const page = await provider.searchSessions(request, { signal }).catch(error => {
      signal.throwIfAborted();
      if (legacyResolve()?.provision !== provision) return { items: [], nextCursor: undefined };
      throw error;
    });
    signal.throwIfAborted();
    // 套件卸载或重载后，不发布旧服务的在途结果。
    if (legacyResolve()?.provision !== provision) return { items: [], hasMore: false };
    const seen = new Set<string>();
    const items = page.items.flatMap(hit => {
      const id = hit.header.id, match = hit.bestMatch;
      if (!visible.has(id) || seen.has(id) || match.sessionId !== id || match.surface !== 'current'
        || !['user/message', 'assistant/message'].includes(match.type)) return [];
      seen.add(id);
      return [{ sessionId: id, snippet: Array.from(match.snippet).slice(0, 240).join('') }];
    });
    return { items, hasMore: page.nextCursor !== undefined };
  };
  return Object.assign(search, { status });
}
