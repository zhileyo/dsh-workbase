import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../shared/model.js';
import { diagnosticRepairResult, type Diagnosis, type DiagnosticCandidate, type DiagnosticKind, type DiagnosticRepairItem,
  type DiagnosticRepairKind, type DiagnosticRepairResult, type ResidueCandidate } from '../shared/diagnostics.js';
import type { ClientPort } from './api.js';
import { StatsProjectPanel, type StatEntry } from './StatsProjectPanel.js';
import { Icon, Modal, type Notify } from './ui.js';
import { errorText, t } from './i18n.js';

/** 五类诊断实体的名称、条目说明与修复动作：每类只在这里出现一次，列表、分组与反馈共用。 */
const issueKinds = ['directory', 'residue', 'cache', 'orphan', 'empty'] as const;
const issueTitles: Record<DiagnosticKind, string> = { directory: '目录异常', residue: '未关联目录残留', cache: '列表缓存', orphan: '孤儿子代理', empty: '空会话' };
const issueSummaryLabels: Record<DiagnosticKind, string> = { directory: '目录', residue: '未关联目录', cache: '缓存', orphan: '孤儿', empty: '空会话' };
const issueDetails: Record<Exclude<DiagnosticKind, 'orphan' | 'residue'>, string> = { directory: '目录无法访问', cache: '列表缓存不可用', empty: '尚未开始对话' };
const repairLabels: Record<DiagnosticRepairKind, string> = { residue: '清理目录残留', cache: '重建列表缓存', orphan: '清理残留', empty: '删除空会话' };
const repairOutcomeLabels: Record<DiagnosticRepairKind, string> = { residue: '目录残留清理', cache: '缓存重建', orphan: '残留清理', empty: '空会话删除' };
const residueDetail = (residue: NonNullable<Diagnosis['issues'][number]['residue']>) =>
  `${t(residue.directoryExists ? '原目录仍在' : '原目录已不存在')} · ${t('未归档')} ${residue.unarchivedCount}`
  + ` · ${t('已归档')} ${residue.archivedCount} · ${t('隐藏')} ${residue.hiddenCount} · ${t('共')} ${residue.totalCount}`
  + ` · ${t('占用约')} ${(residue.totalSizeBytes / 1024).toFixed(1)} KB`
  + (residue.hasActive ? ` · ${t('活动会话')} ${residue.activeCount}` : '');
type RepairBatch = { kind: DiagnosticRepairKind; items: DiagnosticRepairItem[] };
type RepairFeedback = { kind: DiagnosticRepairKind; result: DiagnosticRepairResult }[];
type RepairAction = { kind: DiagnosticRepairKind; items: DiagnosticRepairItem[]; label: string; hint: string; disabled: boolean };
function combinedRepairDescription(kind: DiagnosticRepairKind, count: number) {
  if (kind === 'residue') return t('清理 {p0} 个目录的残留会话日志、索引和缓存，不会删除本地目录。', { p0: count });
  if (kind === 'cache') return t('重建 {p0} 个会话的列表缓存。', { p0: count });
  if (kind === 'orphan') return t('永久清理 {p0} 个子代理的日志、索引和缓存。', { p0: count });
  return t('永久删除 {p0} 个空会话的日志、索引和缓存。', { p0: count });
}

export function fallbackDiagnosis(snapshot: Snapshot): Diagnosis {
  return {
    checkedAt: snapshot.syncedAt, repair: { residue: false, cache: false, orphan: false, empty: false },
    checks: [{ kind: 'directory', status: 'ok' },
      { kind: 'residue', status: 'unsupported', message: '未关联目录残留尚未检查，请重新检查' },
      { kind: 'cache', status: 'unsupported', message: '会话缓存尚未检查，请重新检查' },
      { kind: 'orphan', status: 'unsupported', message: '孤儿子代理尚未检查，请重新检查' },
      { kind: 'empty', status: 'unsupported', message: '空会话尚未检查，请重新检查' }],
    issues: snapshot.projects.filter(p => !p.available).map(p => ({
      id: `directory:${p.projectId}`, kind: 'directory', title: '目录不可用', detail: p.path,
      projectId: p.projectId, projectTitle: p.title, path: p.path,
    })),
  };
}
export function diagnosticSummary(report: Diagnosis) {
  const count = report.issues.length;
  const incomplete = issueKinds
    .some(kind => report.checks.find(c => c.kind === kind)?.status !== 'ok');
  const counts = (kind: string) => report.issues.filter(i => i.kind === kind).length;
  const detail = issueKinds
    .flatMap(kind => counts(kind) ? [`${t(issueSummaryLabels[kind])} ${counts(kind)}`] : []).join('／');
  return {
    count, state: count ? 'error' : incomplete ? 'unknown' : 'normal',
    detail: count ? `${detail}${incomplete ? ' · 检查未完成' : ''}`
      : incomplete ? '检查未完成' : '检查正常',
  };
}
const repairItemId = (item: DiagnosticRepairItem) => 'cwd' in item ? item.cwd : item.sessionId;

/** 分批保留成功、跳过和失败，避免一条异常导致整批反馈消失。 */
export async function runDiagnosticRepair(api: Pick<ClientPort, 'call'>, kind: DiagnosticRepairKind, items: DiagnosticRepairItem[],
  progress: (done: number, total: number) => void = () => {}, active: () => boolean = () => true): Promise<DiagnosticRepairResult> {
  const result: DiagnosticRepairResult = { succeeded: [], skipped: [], failures: [] };
  for (let index = 0; index < items.length && active();) {
    const batch: DiagnosticRepairItem[] = [];
    while (index + batch.length < items.length && batch.length < 20) {
      const next = items[index + batch.length]!;
      const bytes = new TextEncoder().encode(JSON.stringify({ op: 'repair-diagnostics', kind, items: [...batch, next] })).length;
      // HTTP总上限32KiB，给宿主RPC封装留2KiB；合法单条候选不会超过30KiB。
      if (batch.length && bytes > 30 * 1024) break;
      batch.push(next);
    }
    try {
      // 不取消已经发到服务端的物理操作；关闭面板只停止后续批次。
      const value = diagnosticRepairResult.parse(await api.call({ op: 'repair-diagnostics', kind, items: batch }));
      result.succeeded.push(...value.succeeded);
      result.skipped.push(...value.skipped);
      result.failures.push(...value.failures);
    } catch (error) {
      const message = error instanceof Error ? error.message : '修复失败，请重新检查';
      result.failures.push(...batch.map(item => ({ sessionId: repairItemId(item), message })));
    }
    index += batch.length;
    progress(index, items.length);
  }
  return result;
}
const checkNames = { directory: '目录检查', residue: '未关联目录残留', cache: '列表缓存', orphan: '孤儿子代理', empty: '空会话' };
export function diagnosticEmptyState(report: Diagnosis, kind?: keyof typeof checkNames) {
  const kinds = kind ? [kind] : issueKinds;
  const incomplete = kinds.flatMap(key => {
    const check = report.checks.find(check => check.kind === key);
    return check?.status === 'ok' ? [] : [`${checkNames[key]}：${check?.status === 'error' ? '检查失败'
      : check?.status === 'unsupported' ? '能力不可用' : '尚未检查'}${check?.message ? `（${errorText(check.message)}）` : ''}`];
  });
  if (incomplete.length) return { title: '检查未完成', detail: incomplete.join('；') };
  return kind ? {
    directory: { title: '目录正常', detail: '所有项目目录均可访问' },
    residue: { title: '无未关联目录残留', detail: '未发现工作区登记之外仍有会话日志或缓存的目录' },
    cache: { title: '列表缓存正常', detail: '未发现普通冷会话列表缓存异常' },
    orphan: { title: '无孤儿子代理', detail: '未发现母会话已缺失的子代理残留' },
    empty: { title: '无空会话', detail: '未发现可清理的空会话' },
  }[kind] : { title: '未发现异常', detail: '目录、未关联目录残留、列表缓存、孤儿子代理及空会话检查均已完成' };
}
const candidate = (report: Diagnosis, kind: Exclude<DiagnosticRepairKind, 'residue'>, ids?: string[]): DiagnosticCandidate[] => report.issues
  .filter(i => i.kind === kind && !i.readOnly && i.sessionId && i.identity && (!ids || ids.includes(i.sessionId)))
  .map(i => ({ sessionId: i.sessionId!, identity: i.identity! }));
const residueCandidates = (report: Diagnosis, cwds?: string[]): ResidueCandidate[] => report.issues
  .flatMap(issue => issue.kind === 'residue' && issue.residue && !issue.readOnly && !issue.residue.hasActive
    && (!cwds || cwds.includes(issue.residue.cwd))
    ? [{ cwd: issue.residue.cwd, witness: issue.residue.witness }] : []);
const candidatesFor = (report: Diagnosis, kind: DiagnosticRepairKind, ids?: string[]): DiagnosticRepairItem[] =>
  kind === 'residue' ? residueCandidates(report, ids) : candidate(report, kind, ids);

export function DiagnosticsPanel({ report, api, busy, onReport, openProject, notify }: {
  report: Diagnosis; api: ClientPort; busy: boolean; onReport(report: Diagnosis): void; openProject(id: string): void;
  notify?: Notify;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmation, setConfirmation] = useState<{ batches: RepairBatch[] } | null>(null);
  const mounted = useRef(true);
  const lock = useRef(false);
  const refreshRequest = useRef<AbortController | null>(null);
  const initialCheck = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; refreshRequest.current?.abort(); };
  }, []);
  const refresh = async () => {
    const controller = new AbortController();
    refreshRequest.current?.abort();
    refreshRequest.current = controller;
    const value = await api.call({ op: 'diagnose' }, controller.signal) as Diagnosis;
    if (mounted.current && !controller.signal.aborted) onReport(value);
    return value;
  };
  const reload = async () => {
    if (lock.current || busy) return;
    lock.current = true; setWorking(true); setError('');
    try { await refresh(); }
    catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : '重新检查失败'); }
    finally { lock.current = false; if (mounted.current) setWorking(false); }
  };
  useEffect(() => {
    let active = true;
    // 等待首次可检查的时机；延后一轮避免严格模式试挂载发出已取消请求。
    if (!busy && !initialCheck.current) void Promise.resolve().then(() => {
      if (!active) return;
      initialCheck.current = true;
      void reload();
    });
    return () => { active = false; };
  }, [busy]);
  const repair = async (batches: RepairBatch[]) => {
    const activeBatches = batches.filter(batch => batch.items.length);
    if (lock.current || busy || !activeBatches.length) return;
    const total = activeBatches.reduce((sum, batch) => sum + batch.items.length, 0);
    lock.current = true; setWorking(true); setError(''); setConfirmation(null); setProgress({ done: 0, total });
    try {
      const results: RepairFeedback = [];
      let done = 0;
      for (const batch of activeBatches) {
        const result = await runDiagnosticRepair(api, batch.kind, batch.items,
          batchDone => { if (mounted.current) setProgress({ done: done + batchDone, total }); }, () => mounted.current);
        results.push({ kind: batch.kind, result });
        done += batch.items.length;
        if (!mounted.current) return;
      }
      const failures = results.flatMap(({ kind, result }) => result.failures.map(failure => ({ kind, ...failure })));
      let current: Diagnosis | undefined;
      try { current = (await refresh()) as Diagnosis; }
      catch (reason) {
        if (mounted.current) setError(`重新检查失败：${reason instanceof Error ? reason.message : '读取失败'}`);
      }
      if (!mounted.current) return;
      const retry = failures.length ? results.map(({ kind, result }) => ({
        kind, items: candidatesFor(current ?? report, kind, result.failures.map(f => f.sessionId)),
      })).filter(batch => batch.items.length) : [];
      const succeeded = results.reduce((sum, { result }) => sum + result.succeeded.length, 0);
      const skipped = results.reduce((sum, { result }) => sum + result.skipped.length, 0);
      const message = t('{p0}：成功 {p1} · 跳过 {p2} · 失败 {p3}', {
        p0: t(activeBatches.length > 1 ? '一键清理' : repairOutcomeLabels[activeBatches[0]!.kind]),
        p1: succeeded, p2: skipped, p3: failures.length,
      });
      notify?.(message, failures.length ? 'info' : 'success', retry.length
        ? { label: t('重试失败项（{p0}）', { p0: retry.reduce((sum, batch) => sum + batch.items.length, 0) }), run: () => { void repair(retry); } } : undefined);
    } finally {
      lock.current = false;
      if (mounted.current) { setWorking(false); setProgress(null); }
    }
  };
  const requestRepair = (batches: RepairBatch[], confirm: boolean) => {
    const activeBatches = batches.filter(batch => batch.items.length);
    if (working || busy || !activeBatches.length) return;
    if (confirm) setConfirmation({ batches: activeBatches });
    else void repair(activeBatches);
  };
  const unsupported = '宿主缺少诊断修复所需的底层能力，请更新宿主';
  /** 条目与其来源异常按 kind 成对保留，分组时不再按下标回查 report.issues。 */
  const rows = report.issues.map(issue => {
    const groupId = issue.projectId ?? `unbound:${issue.path}`;
    const title = issue.kind === 'cache'
      ? issue.sessionTitle === undefined ? issue.title : `${issue.sessionTitle} · ${t('列表缓存异常')}`
      : t(issue.title);
    const residue = issue.kind === 'residue' ? issue.residue : undefined;
    const entry: StatEntry = {
      id: issue.id, title: `${issue.projectTitle} · ${title}`,
      detail: issue.kind === 'orphan'
        ? `母会话缺失 · ${issue.sizeBytes === undefined ? '大小未知' : `${(issue.sizeBytes / 1024).toFixed(1)} KB`}`
        : issue.kind === 'residue'
          ? residue ? residueDetail(residue) : issue.detail
          : issueDetails[issue.kind],
      sessionId: issue.sessionId,
      detailHint: [issue.detail, issue.path, issue.sessionId ? `会话 ${issue.sessionId}` : '',
        issue.parentSessionId ? `母会话 ${issue.parentSessionId}` : ''].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join(' · '),
      project: { projectId: groupId, title: issue.projectTitle, path: issue.path },
      actions: issue.kind === 'directory'
        ? issue.projectId ? [{ label: '查看项目', disabled: working || busy, run: () => openProject(issue.projectId!) }] : []
        : issue.kind === 'residue'
          ? residue ? [{ label: repairLabels.residue, danger: true,
            disabled: working || busy || issue.readOnly || !report.repair.residue || residue.hasActive,
            hint: issue.readOnly ? '项目已归档，恢复后可修复' : !report.repair.residue ? unsupported
              : residue.hasActive ? t('存在 {p0} 个活动会话，请先停止后再清理', { p0: residue.activeCount }) : undefined,
            run: () => requestRepair([{ kind: 'residue', items: [{ cwd: residue.cwd, witness: residue.witness }] }], true) }] : []
        : [{ label: repairLabels[issue.kind], danger: issue.kind !== 'cache',
          disabled: working || busy || issue.readOnly || !report.repair[issue.kind],
          hint: issue.readOnly ? '项目已归档，恢复后可修复' : report.repair[issue.kind] ? undefined : unsupported,
          run: () => requestRepair([{ kind: issue.kind as DiagnosticRepairKind, items: [{ sessionId: issue.sessionId!, identity: issue.identity! }] }], issue.kind !== 'cache') }],
    };
    return { kind: issue.kind, entry };
  });
  const entries = rows.map(row => row.entry);
  const caches = candidate(report, 'cache'), orphans = candidate(report, 'orphan'), empties = candidate(report, 'empty');
  const residues = residueCandidates(report);
  const orphanIssues = report.issues.filter(i => i.kind === 'orphan');
  const knownSize = orphanIssues.reduce((sum, issue) => sum + (issue.sizeBytes ?? 0), 0);
  const unknownSize = orphanIssues.filter(i => i.sizeBytes === undefined).length;
  const residueIssues = report.issues.filter(i => i.kind === 'residue');
  const residueSessions = residueIssues.reduce((sum, issue) => sum + (issue.residue?.totalCount ?? 0), 0);
  const residueSize = residueIssues.reduce((sum, issue) => sum + (issue.residue?.totalSizeBytes ?? 0), 0);
  const emptyState = diagnosticEmptyState(report);
  const incomplete = emptyState.title === t('检查未完成');
  const buildActions = (category: string | null): RepairAction[] => {
    const actions: RepairAction[] = [];
    const push = (kind: DiagnosticRepairKind, items: DiagnosticRepairItem[], label: string, hint: string) => {
      actions.push({ kind, items, label, hint: report.repair[kind] ? hint : unsupported, disabled: working || busy || !report.repair[kind] });
    };
    if (category === null) {
      if (residues.length) push('residue', residues, `清理目录残留（${residues.length}）`, '清理所有未关联目录残留，不受搜索条件影响');
      if (caches.length) push('cache', caches, `重建缓存（${caches.length}）`, '重建所有列表缓存，不受搜索条件影响');
      if (orphans.length) push('orphan', orphans, `清理残留（${orphans.length}）`, '清理所有孤儿子代理残留，不受搜索条件影响');
      if (empties.length) push('empty', empties, `删除全部空会话（${empties.length}）`, '删除所有项目中的可清理空会话，不受搜索条件影响');
    } else if (category === 'residue' && residues.length) {
      push('residue', residues, `清理全部（${residues.length}）`, '清理所有未关联目录残留，不受搜索条件影响');
    } else if (category === 'cache' && caches.length) {
      push('cache', caches, `重建全部（${caches.length}）`, '重建所有列表缓存，不受搜索条件影响');
    } else if (category === 'orphan' && orphans.length) {
      push('orphan', orphans, `清理全部（${orphans.length}）`, '清理所有孤儿子代理残留，不受搜索条件影响');
    } else if (category === 'empty' && empties.length) {
      push('empty', empties, `删除全部（${empties.length}）`, '删除所有项目中的可清理空会话，不受搜索条件影响');
    }
    return actions;
  };
  const renderHeader = (category: string | null, count: number) => {
    const actions = buildActions(category);
    const combined = category === null && actions.length > 1;
    const total = actions.reduce((sum, action) => sum + action.items.length, 0);
    const allSupported = actions.every(action => !!report.repair[action.kind]);
    const notes: string[] = [];
    if ((category === null || category === 'residue') && residueIssues.length) notes.push(t('发现 {p0} 个未关联目录残留（共 {p1} 个会话，约 {p2} KB）；清理只删除 DSH 内的会话日志、索引和缓存，不会删除本地目录。', {
      p0: residueIssues.length, p1: residueSessions, p2: (residueSize / 1024).toFixed(1),
    }));
    if ((category === null || category === 'orphan') && orphanIssues.length) notes.push(`残留日志已知大小约 ${(knownSize / 1024).toFixed(1)} KB${unknownSize ? `，另有 ${unknownSize} 项大小未知` : ''}；不包含附件及其他目录占用。`);
    return <div className="diagnostic-list-header">
      <div className="diagnostic-list-bar">
        <strong>{category ? issueTitles[category as DiagnosticKind] : '全部异常'} · {count}</strong>
        {actions.length > 0 && <div className="diagnostic-list-actions">
          {combined
            ? <button type="button" className="danger" disabled={working || busy || !allSupported}
              title={allSupported ? '一次清理全部可处理异常，不受搜索条件影响' : unsupported}
              onClick={() => setConfirmation({ batches: actions.map(action => ({ kind: action.kind, items: action.items })) })}>{t('一键清理（{p0}）', { p0: total })}</button>
            : actions.map(action => <button type="button" key={action.kind} className={action.kind === 'cache' ? undefined : 'danger'}
              disabled={action.disabled} title={action.hint}
              onClick={() => requestRepair([{ kind: action.kind, items: action.items }], action.kind !== 'cache')}>{action.label}</button>)}
        </div>}
      </div>
      {notes.map((note, index) => <p className="diagnostic-list-note" key={index}>{note}</p>)}
    </div>;
  };
  return <>
    <div className="stats-page-header">
      <h3 className="stats-page-heading">项目诊断</h3>
      <button type="button" className="diagnostic-refresh" disabled={working || busy} onClick={() => void reload()}>
        <Icon name="refresh"/>{working ? progress ? `处理中 ${progress.done} / ${progress.total}` : '检查中…' : '重新检查'}
      </button>
    </div>
    <p className="dialog-description stats-page-description">检查目录、未关联目录残留、列表缓存、孤儿子代理及空会话；缓存缺失的会话按需读取日志复核空会话状态。</p>
    {incomplete && <p className="diagnostic-message">{emptyState.detail}</p>}
    {error && <p className="diagnostic-message" role="alert">{errorText(error)}</p>}
    <StatsProjectPanel entries={entries} empty={working ? progress ? '正在处理…' : '正在检查…' : error ? '最近操作失败' : emptyState.title}
      emptyDetail={working ? '完成后将更新检查结果' : error ? '当前保留上次检查结果，请重新检查' : emptyState.detail}
      resultHeader={renderHeader}
      categories={issueKinds.map(kind => {
        const state = diagnosticEmptyState(report, kind);
        return { id: kind, title: issueTitles[kind],
          entries: rows.filter(row => row.kind === kind).map(row => row.entry),
          empty: working ? progress ? '正在处理…' : '正在检查…' : error ? '最近操作失败' : state.title,
          emptyDetail: working ? '完成后将更新检查结果' : error ? '当前保留上次检查结果，请重新检查' : state.detail,
        };
      })}/>
    {confirmation && (() => {
      const combined = confirmation.batches.length > 1;
      const total = confirmation.batches.reduce((sum, batch) => sum + batch.items.length, 0);
      const singleKind = confirmation.batches[0]!.kind;
      return <Modal title={combined ? t('一键清理全部异常') : singleKind === 'empty' ? '删除空会话' : singleKind === 'residue' ? '清理未关联目录残留' : '清理孤儿子代理'} onClose={() => setConfirmation(null)}>
        {combined ? <>
          <p className="dialog-description">{t('将处理 {p0} 项可清理异常；永久删除操作无法撤销。执行前会逐项复查，已开始对话、正在使用或状态变化的对象会跳过。', { p0: total })}</p>
          <ul className="diagnostic-confirm-groups">{confirmation.batches.map(batch => <li key={batch.kind}>
            <strong>{issueTitles[batch.kind]}（{batch.items.length}）</strong>
            <span>{combinedRepairDescription(batch.kind, batch.items.length)}</span>
          </li>)}</ul>
        </> : <>
          <p className="dialog-description">{singleKind === 'empty'
            ? `将永久删除 ${total} 个空会话的日志、索引和缓存，无法撤销。批量删除覆盖所有项目的可清理空会话，不受搜索条件影响。执行前逐项复查；已开始对话、正在使用或状态变化的会话会跳过。`
            : singleKind === 'residue'
              ? t('将从 DSH 中永久删除 {p0} 个目录的残留会话日志、索引和缓存，不会删除本地目录，也无法撤销。执行前会再次复查目录是否仍关联、是否有活动会话及会话变化。', { p0: total })
              : `将永久清理 ${total} 个子代理的日志、索引和缓存，无法撤销。执行前会再次检查母会话是否仍然缺失、子代理是否活跃。`}</p>
          <div className="diagnostic-confirm-list">{confirmation.batches[0]!.items.map(i => {
            const id = repairItemId(i);
            return <p key={id}>{id}</p>;
          })}</div>
        </>}
        <footer className="dialog-footer"><button type="button" onClick={() => setConfirmation(null)}>取消</button>
          <button type="button" className="danger" disabled={working || busy}
            onClick={() => void repair(confirmation.batches)}>{combined ? t('确认清理') : singleKind === 'empty' ? '永久删除' : '永久清理'}</button></footer>
      </Modal>;
    })()}
  </>;
}
