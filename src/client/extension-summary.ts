import { useEffect, useState } from 'react';
import { extensionCall, type ClientPort } from './api.js';
import type { ExtensionModule } from '../shared/extensions.js';

export type ExtensionSummary = { count: number | null; detail: string; errors: number };
export type SummaryState = { status: 'loading' } | { status: 'ready'; value: ExtensionSummary; stale?: boolean } | { status: 'error'; message: string };
// 数字为 null 表示技能生效尚未由宿主确认（见 SkillsManager.summaryNow）。首轮常撞上宿主目录未就绪，
// 等下一次 15 秒轮询会让统计卡长时间留「—」，因此对「未确认」按短退避重试，确认后回到常规轮询。
const RETRY_DELAYS = [400, 800, 1600, 3200, 5000] as const;
// 统计卡挂在首页，每次切回首页都会重新挂载。数字由宿主统计、两次读数之间不会变，
// 所以按连接缓存上一份已确认的读数：重新挂载时先用它填满卡片，再让后台刷新覆盖，
// 不再每次都从「—」重新等一轮 RPC（实测同一数字每次进入要等 0.2–3s）。
const confirmed = new WeakMap<ClientPort, Map<string, ExtensionSummary>>();
// WeakMap 只覆盖同一连接里的重新挂载；整页刷新会重建连接、内存缓存全部丢失。
// sessionStorage 按标签页存活，正好补上「刷新后」这一段：首帧仍显示上次确认的数字，
// 后台读到新的确认值后覆盖。宿主未确认（count 为 null）的读数不落盘。
const STORAGE_PREFIX = 'workbase.summary.';
const storedSummary = (module: ExtensionModule, days: number): ExtensionSummary | undefined => {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + keyOf(module, days));
    if (!raw) return undefined;
    const value = JSON.parse(raw) as ExtensionSummary;
    return typeof value.count === 'number' && typeof value.detail === 'string' && typeof value.errors === 'number' ? value : undefined;
  } catch { return undefined; }
};
const persistSummary = (module: ExtensionModule, days: number, value: ExtensionSummary) => {
  if (value.count === null) return;
  try { sessionStorage.setItem(STORAGE_PREFIX + keyOf(module, days), JSON.stringify(value)); } catch { /* 存储不可用时只保留内存缓存。 */ }
};
const keyOf = (module: ExtensionModule, days: number) => (module === 'rss' ? `rss:${days}` : module);
const cachedSummary = (api: ClientPort, module: ExtensionModule, days: number) => confirmed.get(api)?.get(keyOf(module, days)) ?? storedSummary(module, days);
const rememberSummary = (api: ClientPort, module: ExtensionModule, days: number, value: ExtensionSummary) => {
  if (value.count === null) return;
  let summaries = confirmed.get(api);
  if (!summaries) { summaries = new Map(); confirmed.set(api, summaries); }
  summaries.set(keyOf(module, days), value);
};
const confirmedCount = (state: SummaryState | undefined) => state?.status === 'ready' && state.value.count !== null ? state.value : undefined;
/** 统计卡覆盖的扩展模块集合：缓存播种与轮询都从这一份清单取，新增模块改这里即可。 */
const SUMMARY_MODULES = ['skills', 'mcp', 'rss'] as const satisfies readonly ExtensionModule[];
// 管理面板盖在首页上写入技能／连接器／订阅时，首页不会重挂载，只靠 15 秒轮询会让卡片数字滞后。
// 面板写完调一次 extensionChanged()，统计卡立即重读。
const changeListeners = new Set<() => void>();
export const onExtensionsChanged = (listener: () => void) => {
  changeListeners.add(listener);
  return () => { changeListeners.delete(listener); };
};
export const extensionChanged = () => { for (const listener of changeListeners) listener(); };
export function useExtensionSummaries(api: ClientPort, enabled: Record<ExtensionModule, boolean>, days: number) {
  const [values, setValues] = useState<Partial<Record<ExtensionModule, SummaryState>>>(() => {
    const seeded: Partial<Record<ExtensionModule, SummaryState>> = {};
    for (const module of SUMMARY_MODULES) {
      const value = enabled[module] ? cachedSummary(api, module, days) : undefined;
      if (value) seeded[module] = { status: 'ready', value };
    }
    return seeded;
  });
  useEffect(() => {
    const controller = new AbortController();
    const generations: Record<ExtensionModule, number> = { skills: 0, mcp: 0, rss: 0 };
    const modules = SUMMARY_MODULES.filter(module => enabled[module]);
    setValues(previous => {
      let next = previous;
      for (const module of modules) {
        const cached = cachedSummary(api, module, days);
        if (cached) {
          if (next[module]?.status !== 'ready') next = { ...next, [module]: { status: 'ready', value: cached } };
        } else if (module === 'rss' && next.rss?.status !== 'ready') next = { ...next, rss: { status: 'loading' } };
      }
      return next;
    });
    let retries = 0, retryTimer: ReturnType<typeof setTimeout> | undefined;
    const retryLater = () => {
      if (retryTimer !== undefined || retries >= RETRY_DELAYS.length) return;
      const delay = RETRY_DELAYS[retries]!; retries += 1;
      retryTimer = setTimeout(() => { retryTimer = undefined; refresh(); }, delay);
    };
    const refresh = () => {
      if (retryTimer !== undefined) { clearTimeout(retryTimer); retryTimer = undefined; }
      let waiting = modules.length, unconfirmed = false;
      for (const module of modules) {
        const generation = ++generations[module];
        const input = module === 'rss' ? { days } : module === 'skills' ? { cached: true } : undefined;
        void extensionCall<ExtensionSummary>(api, module, 'summary', input, controller.signal).then(value => {
          if (value.count === null) unconfirmed = true;
          if (controller.signal.aborted || generations[module] !== generation) return;
          rememberSummary(api, module, days, value);
          persistSummary(module, days, value);
          setValues(previous => {
            // 这一轮宿主还没确认生效时保留上一次确认的数字，别让卡片在两次读数之间退回「—」，
            // 但必须标成过期：卡片不能无限期显示陈旧数字而看不出异常。
            if (value.count === null && confirmedCount(previous[module])) {
              return { ...previous, [module]: { status: 'ready', value: confirmedCount(previous[module])!, stale: true } };
            }
            return { ...previous, [module]: { status: 'ready', value } };
          });
        }).catch(error => {
          if (controller.signal.aborted || generations[module] !== generation) return;
          setValues(previous => {
            // 读失败同样不撤下已经确认过的数字，保持卡片稳定，等下一次轮询再试；
            // 同样标成过期，让首页按异常色提示读数可能已陈旧。
            if (confirmedCount(previous[module])) {
              return { ...previous, [module]: { status: 'ready', value: confirmedCount(previous[module])!, stale: true } };
            }
            return { ...previous, [module]: { status: 'error', message: error instanceof Error ? error.message : '读取失败' } };
          });
        }).finally(() => {
          if (--waiting > 0 || controller.signal.aborted) return;
          if (unconfirmed) retryLater(); else retries = 0;
        });
      }
    };
    refresh();
    const timer = setInterval(() => { retries = 0; refresh(); }, 15000);
    // 工作区列表可能在同一轮事件里连续推送多次，订阅触发的重读合并为一次；首条通知仍同步发起。
    let subscribeQueued = false;
    const unsubscribe = api.subscribe(() => {
      if (subscribeQueued) return;
      subscribeQueued = true;
      void Promise.resolve().then(() => { subscribeQueued = false; });
      retries = 0; refresh();
    });
    const stopChanges = onExtensionsChanged(() => { retries = 0; refresh(); });
    return () => {
      controller.abort(); clearInterval(timer); unsubscribe(); stopChanges();
      if (retryTimer !== undefined) { clearTimeout(retryTimer); retryTimer = undefined; }
    };
  }, [api, enabled.skills, enabled.mcp, enabled.rss, days]);
  return values;
}
