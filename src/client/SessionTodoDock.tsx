import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives';
import type { Snapshot } from '../shared/model.js';
import { Icon } from './ui.js';
import { t, useWorkbaseLocale } from './i18n.js';
import { isSessionRightSidebarOpen, messageOf, resolveSessionTodoOpen, SessionTodoPanel, findSessionProject, pendingTodos, type SessionTodoClient } from './SessionTodos.js';

export interface SessionTodoDockProps {
  sessionId: string;
  client: SessionTodoClient;
  openProject(projectId: string, todoId?: string): void;
}

interface SessionSnapshotState {
  sessionId: string;
  snapshot: Snapshot | null;
  loading: boolean;
  error: string;
}

/** 会话页共享读取：同一会话的顶栏角标与待办面板使用一份快照，轮询与焦点刷新不打断本地写入。 */
function useSessionSnapshot(sessionId: string, client: SessionTodoClient) {
  const [state, setState] = useState<SessionSnapshotState>({ sessionId, snapshot: null, loading: true, error: '' });
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  const requestRef = useRef<AbortController | null>(null);
  const mutationRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; requestRef.current?.abort(); };
  }, []);

  const load = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const startedAt = mutationRef.current;
    try {
      const view = await client.load(controller.signal);
      if (controller.signal.aborted || !mountedRef.current || sessionRef.current !== sessionId || mutationRef.current !== startedAt) return;
      setState(previous => {
        if (previous.sessionId !== sessionId) return previous;
        if (previous.snapshot && view.revision < previous.snapshot.revision) return previous;
        return { sessionId, snapshot: view, loading: false, error: '' };
      });
    } catch (error) {
      if (controller.signal.aborted || !mountedRef.current || sessionRef.current !== sessionId || mutationRef.current !== startedAt) return;
      const message = messageOf(error, '读取待办失败');
      setState(previous => previous.sessionId === sessionId ? { ...previous, loading: false, error: message } : previous);
    }
  }, [client, sessionId]);

  const updateSnapshot = useCallback((updater: (current: Snapshot) => Snapshot) => {
    mutationRef.current++;
    setState(previous => previous.snapshot ? { ...previous, snapshot: updater(previous.snapshot) } : previous);
  }, []);

  useEffect(() => {
    mutationRef.current++;
    requestRef.current?.abort();
    setState({ sessionId, snapshot: null, loading: true, error: '' });
    void load();
    const refresh = () => { if (document.visibilityState !== 'hidden') void load(); };
    const visibility = () => { if (document.visibilityState === 'visible') void load(); };
    const interval = window.setInterval(refresh, 15000);
    const unsubscribe = client.subscribe?.(refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      unsubscribe?.();
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visibility);
      requestRef.current?.abort();
    };
  }, [client, load, sessionId]);

  return {
    snapshot: state.sessionId === sessionId ? state.snapshot : null,
    error: state.sessionId === sessionId ? state.error : '',
    refresh: load,
    updateSnapshot,
  };
}

/** 会话页顶栏清单入口：负责把面板挂到主会话 body 请求末端预留空间并同步窄列覆盖状态。 */
export function SessionTodoDock({ sessionId, client, openProject }: SessionTodoDockProps) {
  useWorkbaseLocale();
  const [manual, setManual] = useState<{ sessionId: string; open: boolean } | null>(null);
  const [rightbar, setRightbar] = useState<{ sessionId: string; open: boolean; suppressed: boolean }>({ sessionId, open: false, suppressed: false });
  const [panel, setPanel] = useState<{ sessionId: string; present: boolean; closing: boolean }>({ sessionId, present: false, closing: false });
  const { snapshot, error, refresh, updateSnapshot } = useSessionSnapshot(sessionId, client);
  const enabled = snapshot?.preferences.sessionTodoVisible !== false;
  const persistent = snapshot?.preferences.sessionTodoPersistent === true;
  useEffect(() => { setManual(null); }, [enabled, persistent, sessionId]);
  const baseOpen = resolveSessionTodoOpen(sessionId, enabled, persistent, manual);
  const sidebar = rightbar.sessionId === sessionId ? rightbar : { sessionId, open: false, suppressed: false };
  const open = baseOpen && !(sidebar.open && sidebar.suppressed);
  const baseOpenRef = useRef(baseOpen);
  baseOpenRef.current = baseOpen;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const rightbarRef = useRef(sidebar);
  rightbarRef.current = sidebar;

  useEffect(() => {
    const root = typeof document !== 'undefined' ? document.body ?? document.documentElement : null;
    const read = () => isSessionRightSidebarOpen(sessionId);
    let current = read();
    const apply = (next: boolean) => {
      const state = { sessionId, open: next, suppressed: next };
      rightbarRef.current = state;
      setRightbar(state);
    };
    apply(current);
    if (!root || typeof MutationObserver !== 'function') return;
    const sync = () => {
      const next = read();
      if (next === current) return;
      current = next;
      const previous = rightbarRef.current;
      apply(next);
      if (!next && previous.suppressed && baseOpenRef.current) void refreshRef.current();
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-sidebar-right-open', 'data-sidebar-right-session', 'hidden'] });
    return () => observer.disconnect();
  }, [sessionId]);
  const project = findSessionProject(snapshot, sessionId, client.workspaceIdOf?.(sessionId));
  const projectId = project?.projectId;
  const pending = project ? pendingTodos(project.todos) : [];
  const visible = open && !!project && !!snapshot;
  const activePanel = panel.sessionId === sessionId ? panel : { sessionId, present: false, closing: false };
  const present = activePanel.present;
  const closing = activePanel.closing;
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (closeTimer.current !== undefined) {
      clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
    }
    if (visible) {
      setPanel({ sessionId, present: true, closing: false });
      return;
    }
    if (!present) return;
    const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setPanel({ sessionId, present: false, closing: false });
      return;
    }
    setPanel({ sessionId, present: true, closing: true });
    closeTimer.current = setTimeout(() => {
      closeTimer.current = undefined;
      setPanel(current => current.sessionId === sessionId ? { sessionId, present: false, closing: false } : current);
    }, 180);
    return () => {
      if (closeTimer.current !== undefined) {
        clearTimeout(closeTimer.current);
        closeTimer.current = undefined;
      }
    };
  }, [visible, sessionId]);
  const [mount, setMount] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!present || !projectId) { setMount(null); return; }
    const content = document.querySelector<HTMLElement>('[data-conversation-content][data-conversation-variant="main"]');
    if (!content) return;
    const node = document.createElement('div');
    node.className = 'wb-session-todos-mount';
    content.appendChild(node);
    const previousReserve = content.style.getPropertyValue('--dsh-chat-end-reserve');
    content.style.setProperty('--dsh-chat-end-reserve', '320px');
    const resize = () => {
      // 宿主在 [data-conversation-content] 上按实际列宽计算可让出的最大末端预留；不足 320px 时
      // 宿主不会补内边距，面板改为覆盖式宽抽屉，避免与仍能预留的窄带重叠。
      const maxReserve = typeof getComputedStyle === 'function'
        ? parseFloat(getComputedStyle(content).getPropertyValue('--dsh-chat-end-reserve-max')) : NaN;
      node.dataset.narrow = String(Number.isFinite(maxReserve) ? maxReserve < 320 : content.clientWidth < 1040);
    };
    resize();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : undefined;
    observer?.observe(content);
    setMount(node);
    return () => {
      observer?.disconnect();
      if (previousReserve) content.style.setProperty('--dsh-chat-end-reserve', previousReserve);
      else content.style.removeProperty('--dsh-chat-end-reserve');
      node.remove();
    };
  }, [projectId, sessionId, present]);

  if (!project || !enabled) return null;
  const label = pending.length > 0 ? t('项目待办：{p0} 项待处理', { p0: pending.length }) : t('项目待办');
  const toggle = () => {
    const next = !open;
    if (sidebar.open) {
      const state = { sessionId, open: true, suppressed: false };
      rightbarRef.current = state;
      setRightbar(state);
    }
    setManual({ sessionId, open: next });
    if (next) void refresh();
  };
  return <>
    <Tooltip label={label} side="bottom">
      <Button variant="ghost" size="sm" className="wb-header-icon-btn" aria-label={label} aria-expanded={open} aria-controls="wb-session-todos-panel"
        data-workbase-session-todos onClick={toggle}><Icon name="stats-todos" size={16}/></Button>
    </Tooltip>
    {present && mount && snapshot ? createPortal(
      <SessionTodoPanel key={project.projectId} project={project} snapshot={snapshot} client={client}
        loadError={error} refresh={refresh} updateSnapshot={updateSnapshot} openProject={openProject} closing={closing}/>, mount) : null}
  </>;
}
