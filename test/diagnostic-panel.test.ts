import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiagnosticsPanel, diagnosticEmptyState, diagnosticSummary, fallbackDiagnosis, runDiagnosticRepair } from '../src/client/DiagnosticsPanel.js';
import { initialState, type Snapshot } from '../src/shared/model.js';
import type { Diagnosis } from '../src/shared/diagnostics.js';
import type { ClientPort } from '../src/client/api.js';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

test('空会话分类和一键删除通过确认后分批调用修复，排除归档项，保留反馈并刷新', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect() {}, useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState: (initial: unknown) => { const i = cursor++; return [hooks[i] ??= initial, (v: unknown) => { hooks[i] = v; }]; },
    } : require(id),
  });
  const issues = Array.from({ length: 22 }, (_, i) => ({ id: `empty:${i}`, kind: 'empty', title: '空会话', detail: '未开始对话',
    projectId: 'p', projectTitle: '项目', path: '/p', sessionId: `s${i}`, identity: `i${i}`, readOnly: i === 21 }));
  const data = { checkedAt: 42, issues, repair: { empty: true, cache: false, orphan: false },
    checks: ['directory', 'cache', 'orphan', 'empty'].map(kind => ({ kind, status: 'ok' })) };
  const calls: any[] = [];
  const notices: any[][] = [];
  let refreshed = false;
  const props = { report: data, busy: false, openProject() {}, onReport() { refreshed = true; },
    notify(...args: any[]) { notices.push(args); },
    api: { async call(command: any) {
      calls.push(command);
      return command.op === 'diagnose' ? { ...data, issues: [] }
        : { succeeded: command.items.map((i: any) => i.sessionId), skipped: [], failures: [] };
    } } };
  const render = () => { cursor = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const tree = render();
  const panel = nodes(tree).find(n => n.props?.categories);
  assert.ok(panel.props.categories.some((c: any) => c.id === 'empty' && c.title === '空会话'));
  assert.equal(nodes(tree).some(n => n.props?.className === 'diagnostic-toolbar'), false, '只有空会话时不占用独立工具栏');
  assert.equal(nodes(panel.props.resultHeader('cache', 0)).some(n => n.type === 'button'), false, '其他分类没有空会话删除按钮');
  const header = panel.props.resultHeader('empty', 1);
  const all = nodes(header).find(n => n.type === 'button' && String(n.props.children).includes('删除全部'));
  assert.ok(all, '空会话有一键删除全部入口');
  assert.match(renderToStaticMarkup(header), /删除全部（21）/, '搜索只剩一条时仍显示全部可清理数量');
  all.props.onClick();
  assert.equal(calls.length, 0, '确认前不删除');
  const confirmation = nodes(render()).find(n => n.props?.title === '删除空会话');
  assert.ok(confirmation);
  const confirm = nodes(confirmation).find(n => n.type === 'button' && n.props.children === '永久删除');
  confirm.props.onClick();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.deepEqual(calls.filter(c => c.op === 'repair-diagnostics').map(c => [c.kind, c.items.length]), [['empty', 20], ['empty', 1]]);
  assert.equal(calls.some(c => c.items?.some((i: any) => i.sessionId === 's21')), false);
  assert.equal(refreshed, true);
  assert.deepEqual(notices.map(args => [args[0], args[1], args[2]]), [['空会话删除：成功 21 · 跳过 0 · 失败 0', 'success', undefined]]);
});

test('诊断修复结果走 Toast，失败项在 Toast 尾部提供重试文字按钮', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect() {}, useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState(initial: unknown) { const i = cursor++; return [hooks[i] ??= typeof initial === 'function' ? initial() : initial, (v: unknown) => { hooks[i] = typeof v === 'function' ? v(hooks[i]) : v; }]; },
    } : require(id),
  });
  const issue = { id: 'empty:0', kind: 'empty', title: '空会话', detail: '未开始对话',
    projectId: 'p', projectTitle: '项目', path: '/p', sessionId: 's0', identity: 'i0' };
  const data = { checkedAt: 42, issues: [issue], repair: { empty: true, cache: false, orphan: false },
    checks: ['directory', 'cache', 'orphan', 'empty'].map(kind => ({ kind, status: 'ok' })) };
  const notices: any[][] = [];
  let calls = 0;
  const props = { report: data, busy: false, openProject() {}, onReport() {}, notify(...args: any[]) { notices.push(args); },
    api: { async call(command: any) {
      calls++;
      return command.op === 'diagnose' ? data : { succeeded: [], skipped: [], failures: [{ sessionId: 's0', message: '仍在运行' }] };
    } } };
  const render = () => { cursor = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const panel = nodes(render()).find(n => n.props?.categories);
  const header = panel.props.resultHeader('empty', 1);
  nodes(header).find(n => n.type === 'button' && String(n.props.children).includes('删除全部')).props.onClick();
  const confirmation = nodes(render()).find(n => n.props?.title === '删除空会话');
  nodes(confirmation).find(n => n.type === 'button' && n.props.children === '永久删除').props.onClick();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  const notice = notices.at(-1)!;
  assert.equal(notice[0], '空会话删除：成功 0 · 跳过 0 · 失败 1');
  assert.equal(notice[1], 'info');
  assert.equal(notice[2].label, '重试失败项（1）');
  assert.equal(typeof notice[2].run, 'function');
  const before = calls;
  notice[2].run();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.ok(calls > before, '点击 Toast 尾部文字按钮会重试失败项');
});

const report: Diagnosis = {
  checkedAt: 42, checks: [{ kind: 'directory', status: 'ok' }, { kind: 'residue', status: 'ok' },
    { kind: 'cache', status: 'ok' }, { kind: 'orphan', status: 'ok' }, { kind: 'empty', status: 'ok' }],
  repair: { cache: true, orphan: false, residue: false },
  issues: [
    { id: 'directory:p', kind: 'directory', title: '目录不可用', detail: '/one', projectId: 'p', projectTitle: '项目', path: '/one' },
    { id: 'cache:a', kind: 'cache', title: '列表缓存异常', detail: 'a', sessionId: 'a', identity: 'a', projectId: 'p', projectTitle: '项目', path: '/one' },
    { id: 'orphan:b', kind: 'orphan', title: '孤儿子代理残留', detail: 'b', sessionId: 'b', identity: 'b', projectId: null, projectTitle: '未分组会话', path: '/other' },
  ],
};
const api = {} as ClientPort;
test('诊断处理进度显示在重新检查按钮内，不插入提示行导致列表跳动', () => {
  const source = readFileSync(new URL('../src/client/DiagnosticsPanel.tsx', import.meta.url), 'utf8');
  assert.match(source, /处理中 \$\{progress\.done\} \/ \$\{progress\.total\}/);
  assert.doesNotMatch(source, /已处理 \{progress\.done\}/);
});

test('诊断空态自带 alert 兜底图与说明，不是无图标的一行文字', () => {
  const html = renderToStaticMarkup(createElement(DiagnosticsPanel,
    { report: { ...report, issues: [] }, busy: false, openProject() {}, onReport() {}, api }));
  assert.match(html, /class="diagnostic-empty" role="status"/, '诊断空态复用专用兜底结构');
  assert.match(html, /m12 3 10 18H2zM12 9v5M12 17h\.01/, '空态渲染 alert 兜底图');
  assert.ok(html.includes('未发现异常'));
});
test('进入诊断自动检查一次，保留旧内容、阻止重复检查，关闭后取消请求', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [], effects: (() => void | (() => void))[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect(effect: () => void | (() => void)) { effects.push(effect); },
      useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState: (initial: unknown) => { const i = cursor++; return [hooks[i] ??= initial, (v: unknown) => { hooks[i] = v; }]; },
    } : require(id),
  });
  const calls: AbortSignal[] = [];
  let resolve!: (value: Diagnosis) => void, reports = 0;
  const props = { report, busy: false, openProject() {}, onReport() { reports++; },
    api: { call(command: any, signal: AbortSignal) {
      assert.equal(command.op, 'diagnose'); calls.push(signal);
      return new Promise<Diagnosis>(done => { resolve = done; });
    } } };
  const render = () => { cursor = 0; effects.length = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  render();
  // 模拟严格模式的挂载、清理、重新挂载。
  const abandoned = effects.map(effect => effect());
  abandoned.forEach(cleanup => cleanup?.());
  const cleanups = effects.map(effect => effect());
  await Promise.resolve();
  assert.equal(calls.length, 1, '每次进入只启动一次检查');
  const tree = render();
  assert.equal(nodes(tree).find(n => n.props?.entries)?.props.entries.length, report.issues.length, '检查期间保留已有记录');
  const refresh = nodes(tree).find(n => n.props?.className === 'diagnostic-refresh');
  assert.equal(refresh.props.disabled, true);
  refresh.props.onClick();
  assert.equal(calls.length, 1, '检查期间手动点击不能并发请求');
  cleanups.forEach(cleanup => cleanup?.());
  assert.equal(calls[0]!.aborted, true);
  resolve({ ...report, checkedAt: 99 });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(reports, 0, '关闭后的返回值不覆盖快照');
  hooks.length = 0;
  props.busy = true;
  render();
  effects.forEach(effect => effect());
  await Promise.resolve();
  assert.equal(calls.length, 1, '繁忙时暂缓首次检查');
  props.busy = false;
  render();
  const reopened = effects.map(effect => effect());
  await Promise.resolve();
  assert.equal(calls.length, 2, '重新进入并恢复空闲后发起新检查');
  resolve({ ...report, checkedAt: 99 });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(reports, 1, '新结果回传首页更新诊断卡');
  render();
  effects.forEach(effect => effect());
  await Promise.resolve();
  assert.equal(calls.length, 2, '更新快照或重复渲染不再自动检查');
  reopened.forEach(cleanup => cleanup?.());
});

test('空会话批量操作位于列表滚动区域外，能力缺失时禁用且无候选时隐藏', () => {
  const issue = { id: 'empty:s', kind: 'empty' as const, title: '空会话', detail: '',
    projectId: null, projectTitle: '未分组会话', path: '', sessionId: 's', identity: 'i' };
  const render = (issues: Diagnosis['issues'], repair = false) => renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: { ...report, issues, repair: { cache: false, orphan: false, empty: repair } }, api, busy: false, onReport() {}, openProject() {},
  }));
  const html = render([issue], true);
  assert.match(html, /class="diagnostic-list-header"><div class="diagnostic-list-bar"><strong>全部异常 · 1<\/strong><div class="diagnostic-list-actions"><button[\s\S]*?删除全部空会话（1）<\/button><\/div><\/div><\/div><div class="stats-group-results"/);
  assert.doesNotMatch(html, /diagnostic-toolbar/);
  assert.match(render([issue]), /class="diagnostic-list-header">[\s\S]*?<button[^>]*disabled=""[^>]*title="[^"]*底层能力/);
  assert.doesNotMatch(render([]), /删除全部/);
});
test('诊断卡摘要只列有异常的类型，空会话不会被零值项挤出', () => {
  const emptyIssue = { id: 'empty:s', kind: 'empty' as const, title: '空会话', detail: '',
    projectId: null, projectTitle: '未分组会话', path: '' };
  assert.deepEqual(diagnosticSummary({ ...report, issues: Array.from({ length: 6 }, (_, i) => ({ ...emptyIssue, id: `empty:${i}` })) }),
    { count: 6, state: 'error', detail: '空会话 6' });
  assert.equal(diagnosticSummary({ ...report, issues: [report.issues[1]!, emptyIssue] }).detail, '缓存 1／空会话 1');
});
test('诊断数值合并三类异常，能力缺失或失败时不显示全部正常', () => {
  assert.deepEqual(diagnosticSummary(report), { count: 3, state: 'error', detail: '目录 1／缓存 1／孤儿 1' });
  const empty = { ...report, issues: [] };
  assert.deepEqual(diagnosticSummary(empty), { count: 0, state: 'normal', detail: '检查正常' });
  assert.deepEqual(diagnosticSummary({ ...empty, checks: [{ kind: 'cache', status: 'error', message: '不可读' }] }),
    { count: 0, state: 'unknown', detail: '检查未完成' });
});
test('诊断页展示三类状态、未分组问题、刷新及按能力禁用修复', () => {
  const html = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.doesNotMatch(html, /diagnostic-summary|最近检查/);
  assert.match(html, /stats-group-count">3<\/span>/);
  assert.doesNotMatch(html, /diagnostic-check/);
  assert.match(html, /列表缓存/);
  assert.match(html, /孤儿子代理/);
  assert.match(html, /未分组会话/);
  assert.match(html, /class="stats-page-header"><h3 class="stats-page-heading">项目诊断<\/h3><button[^>]*class="diagnostic-refresh"[\s\S]*?重新检查<\/button><\/div>/);
  assert.match(html, /重建列表缓存/);
  assert.match(html, /disabled=""[^>]*title="[^"]*底层能力[^"]*"[^>]*>清理残留/);
  assert.equal((html.match(/class="wb-stat-item stats-item diagnostic-item"/g) ?? []).length, 3);
  assert.match(html, /全部异常/);
  assert.match(html, /data-diagnostic-group="directory"/);
  assert.match(html, /data-diagnostic-group="cache"/);
  assert.match(html, /data-diagnostic-group="orphan"/);
  assert.doesNotMatch(html, /全部项目|搜索统计项目|data-project-group=/);
  assert.match(html, /\/other/);
});
test('诊断移除状态卡后，空状态区分正常、缺失检查和失败，不漏掉能力提示', () => {
  const normal = { ...report, issues: [] };
  assert.deepEqual(diagnosticEmptyState(normal, 'directory'), { title: '目录正常', detail: '所有项目目录均可访问' });
  const html = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: normal, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.doesNotMatch(html, /diagnostic-summary|最近检查/);
  assert.match(html, /按需读取日志复核空会话状态/);
  assert.match(html, /diagnostic-results-empty/);
  assert.match(html, /<strong>未发现异常<\/strong><p>目录、未关联目录残留、列表缓存、孤儿子代理及空会话检查均已完成<\/p>/);
  const partial: Diagnosis = { ...normal, checks: [{ kind: 'directory', status: 'ok' },
    { kind: 'cache', status: 'error', message: '缓存不可读' }] };
  assert.equal(diagnosticEmptyState(partial).title, '检查未完成');
  assert.match(diagnosticEmptyState(partial).detail, /列表缓存：检查失败（缓存不可读）.*孤儿子代理：尚未检查/);
  assert.equal(diagnosticEmptyState({ ...normal, checks: [{ kind: 'cache', status: 'unsupported', message: '能力缺失' }] }, 'cache').detail,
    '列表缓存：能力不可用（能力缺失）');
  const failed = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: partial, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.match(failed, /<strong>检查未完成<\/strong>/);
  assert.match(failed, /缓存不可读/);
  assert.doesNotMatch(failed, /未发现异常|检查完成 ·/);
});
test('旧快照只含目录信息时标为检查未完成，保留已有目录异常', () => {
  const snapshot: Snapshot = { projects: [], conflicts: [], revision: 0, preferences: initialState().preferences, syncedAt: 42, sessionMarks: {} };
  const value = fallbackDiagnosis(snapshot);
  assert.equal(diagnosticSummary(value).state, 'unknown');
  assert.equal(value.checks.find(c => c.kind === 'cache')?.status, 'unsupported');
});

test('修复按20条分批，保留部分失败与进度，关闭页面后不发送下一批', async () => {
  const items = Array.from({ length: 43 }, (_, i) => ({ sessionId: `s${i}`, identity: `i${i}` }));
  const batches: number[] = [], progress: number[] = [];
  const result = await runDiagnosticRepair({ call: async command => {
    assert.equal(command.op, 'repair-diagnostics');
    if (command.op !== 'repair-diagnostics') throw new Error('操作错误');
    batches.push(command.items.length);
    if (batches.length === 2) throw new Error('保存失败');
    return { succeeded: command.items.map(i => 'cwd' in i ? i.cwd : i.sessionId), skipped: [], failures: [] };
  } }, 'cache', items, done => progress.push(done));
  assert.deepEqual(batches, [20, 20, 3]);
  assert.deepEqual(progress, [20, 40, 43]);
  assert.equal(result.succeeded.length, 23);
  assert.equal(result.failures.length, 20);
  assert.equal(result.failures[0]?.sessionId, 's20');
  let active = true, calls = 0;
  const stopped = await runDiagnosticRepair({ call: async command => {
    calls++; active = false;
    return { succeeded: command.op === 'repair-diagnostics' ? command.items.map(i => 'cwd' in i ? i.cwd : i.sessionId) : [], skipped: [], failures: [] };
  } }, 'cache', items, () => {}, () => active);
  assert.equal(calls, 1);
  assert.equal(stopped.succeeded.length, 20);
});

test('未关联目录残留展示目录存在性、分类计数与占用，活动目录禁用清理', () => {
  const issue = { id: 'residue:/gone', kind: 'residue' as const, title: '未关联目录残留',
    detail: '原目录已不存在 · 共 6 个会话残留', projectId: null, projectTitle: 'gone-detached', path: '/gone', sizeBytes: 4096,
    residue: { key: '/gone', cwd: '/gone', title: 'gone-detached', directoryExists: false,
      unarchivedCount: 2, archivedCount: 1, hiddenCount: 3, totalCount: 6, hasActive: false, activeCount: 0,
      totalSizeBytes: 4096, witness: 'w1' } };
  const data: Diagnosis = { checkedAt: 42, checks: [{ kind: 'directory', status: 'ok' }, { kind: 'residue', status: 'ok' },
    { kind: 'cache', status: 'ok' }, { kind: 'orphan', status: 'ok' }, { kind: 'empty', status: 'ok' }],
    repair: { cache: false, orphan: false, empty: false, residue: true }, issues: [issue] };
  const html = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: data, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.match(html, /data-diagnostic-group="residue"/);
  assert.match(html, /gone-detached · 未关联目录残留/);
  assert.match(html, /原目录已不存在 · 未归档 2 · 已归档 1 · 隐藏 3 · 共 6 · 占用约 4\.0 KB/);
  assert.match(html, /清理目录残留（1）/);
  assert.match(html, /不会删除本地目录/);
  const active: Diagnosis = { ...data, issues: [{ ...issue, residue: { ...issue.residue, hasActive: true, activeCount: 2 } }] };
  const activeHtml = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: active, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.match(activeHtml, /disabled=""[^>]*title="存在 2 个活动会话，请先停止后再清理"[^>]*>清理目录残留<\/button>/);
  assert.doesNotMatch(activeHtml, /清理目录残留（/);
  const unsupported = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    report: { ...data, repair: { ...data.repair, residue: false } }, api, busy: false, onReport() {}, openProject() {},
  }));
  assert.match(unsupported, /disabled=""[^>]*title="宿主缺少诊断修复所需的底层能力，请更新宿主"[^>]*>清理目录残留<\/button>/);
});

test('未关联目录残留清理通过确认后调用修复，目录残留按20组分批', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect() {}, useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState: (initial: unknown) => { const i = cursor++; return [hooks[i] ??= initial, (v: unknown) => { hooks[i] = v; }]; },
    } : require(id),
  });
  const issue = { id: 'residue:/gone', kind: 'residue', title: '未关联目录残留', detail: '原目录已不存在 · 共 6 个会话残留',
    projectId: null, projectTitle: 'gone-detached', path: '/gone',
    residue: { key: '/gone', cwd: '/gone', title: 'gone-detached', directoryExists: false,
      unarchivedCount: 2, archivedCount: 1, hiddenCount: 3, totalCount: 6, hasActive: false, activeCount: 0,
      totalSizeBytes: 4096, witness: 'w1' } };
  const data = { checkedAt: 42, issues: [issue], repair: { residue: true, cache: false, orphan: false, empty: false },
    checks: ['directory', 'residue', 'cache', 'orphan', 'empty'].map(kind => ({ kind, status: 'ok' })) };
  const calls: any[] = [];
  const notices: any[][] = [];
  const props = { report: data, busy: false, openProject() {}, onReport() {},
    notify(...args: any[]) { notices.push(args); },
    api: { async call(command: any) {
      calls.push(command);
      return command.op === 'diagnose' ? { ...data, issues: [] }
        : { succeeded: command.items.map((i: any) => i.cwd), skipped: [], failures: [] };
    } } };
  const render = () => { cursor = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const tree = render();
  const panel = nodes(tree).find(n => n.props?.categories);
  assert.ok(panel.props.categories.some((c: any) => c.id === 'residue' && c.title === '未关联目录残留'));
  const header = panel.props.resultHeader(null, 1);
  const clean = nodes(header).find(n => n.type === 'button' && String(n.props.children).includes('清理目录残留'));
  assert.ok(clean);
  clean.props.onClick();
  assert.equal(calls.length, 0, '确认前不清理');
  const confirmation = nodes(render()).find(n => n.props?.title === '清理未关联目录残留');
  assert.ok(confirmation);
  const confirm = nodes(confirmation).find(n => n.type === 'button' && n.props.children === '永久清理');
  confirm.props.onClick();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.deepEqual(calls.filter(c => c.op === 'repair-diagnostics')
    .map(c => [c.kind, Array.from(c.items, (i: any) => `${i.cwd}|${i.witness}`)]), [['residue', ['/gone|w1']]]);
  assert.deepEqual(notices.map(args => [args[0], args[1], args[2]]), [['目录残留清理：成功 1 · 跳过 0 · 失败 0', 'success', undefined]]);
  const items = Array.from({ length: 21 }, (_, i) => ({ cwd: `/d${i}`, witness: `w${i}` }));
  const batches: number[] = [];
  const batched = await runDiagnosticRepair({ call: async (command: any) => {
    if (command.op !== 'repair-diagnostics') throw new Error('操作错误');
    batches.push(command.items.length);
    return { succeeded: command.items.map((i: any) => i.cwd), skipped: [], failures: [] };
  } }, 'residue', items);
  assert.deepEqual(batches, [20, 1]);
  assert.equal(batched.succeeded.length, 21);
});

test('全部异常合并为一键清理，分类视图与说明按当前分类显示', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect() {}, useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState: (initial: unknown) => { const i = cursor++; return [hooks[i] ??= initial, (v: unknown) => { hooks[i] = v; }]; },
    } : require(id),
  });
  const residue = { id: 'residue:/gone', kind: 'residue' as const, title: '未关联目录残留', detail: '', projectId: null, projectTitle: 'gone-detached', path: '/gone',
    residue: { key: '/gone', cwd: '/gone', title: 'gone-detached', directoryExists: false, unarchivedCount: 1, archivedCount: 0, hiddenCount: 0,
      totalCount: 1, hasActive: false, activeCount: 0, totalSizeBytes: 4096, witness: 'w1' } };
  const emptyIssue = (index: number) => ({ id: `empty:${index}`, kind: 'empty' as const, title: '空会话', detail: '未开始对话',
    projectId: 'p', projectTitle: '项目', path: '/p', sessionId: `s${index}`, identity: `i${index}` });
  const data: Diagnosis = { checkedAt: 42, checks: (['directory', 'residue', 'cache', 'orphan', 'empty'] as const).map(kind => ({ kind, status: 'ok' as const })),
    repair: { cache: true, orphan: true, empty: true, residue: true }, issues: [residue, emptyIssue(0), emptyIssue(1)] };
  const props = { report: data, busy: false, openProject() {}, onReport() {}, api: { async call() { return data; } } as unknown as ClientPort };
  const render = () => { cursor = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const panel = nodes(render()).find(n => n.props?.categories);
  const allHeader = renderToStaticMarkup(panel.props.resultHeader(null, 3));
  assert.match(allHeader, /class="diagnostic-list-bar"><strong>全部异常 · 3<\/strong><div class="diagnostic-list-actions">/);
  assert.match(allHeader, /一键清理（3）/);
  assert.equal((allHeader.match(/<button/g) ?? []).length, 1, '全部异常多类合并为一个按钮');
  assert.match(allHeader, /class="diagnostic-list-note">发现 1 个未关联目录残留/);
  assert.doesNotMatch(allHeader, /清理目录残留（|删除全部空会话（/);
  const residueHeader = renderToStaticMarkup(panel.props.resultHeader('residue', 1));
  assert.match(residueHeader, /清理全部（1）/);
  assert.match(residueHeader, /class="diagnostic-list-note">发现 1 个未关联目录残留/);
  const emptyHeader = renderToStaticMarkup(panel.props.resultHeader('empty', 2));
  assert.match(emptyHeader, /删除全部（2）/);
  assert.doesNotMatch(emptyHeader, /发现 1 个未关联目录残留|一键清理/);
  const cacheHeader = renderToStaticMarkup(panel.props.resultHeader('cache', 0));
  assert.doesNotMatch(cacheHeader, /<button|diagnostic-list-note/);
  const unsupported = renderToStaticMarkup(createElement(DiagnosticsPanel, {
    ...props, report: { ...data, repair: { ...data.repair, residue: false } },
  }));
  assert.match(unsupported, /disabled=""[^>]*title="宿主缺少诊断修复所需的底层能力，请更新宿主"[^>]*>一键清理（3）<\/button>/);
  assert.doesNotMatch(unsupported, />清理目录残留（|>删除全部空会话（/);
});

test('一键清理一次确认后按分类依次执行并汇总结果，失败项可跨分类重试', async () => {
  const result = await build({ entryPoints: ['src/client/DiagnosticsPanel.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  let cursor = 0;
  const hooks: any[] = [];
  const module = { exports: {} as { DiagnosticsPanel(props: any): any } };
  runInNewContext(result.outputFiles[0]!.text, {
    module, exports: module.exports, AbortController, TextEncoder,
    require: (id: string) => id === 'react' ? { ...react,
      useEffect() {}, useRef: (current: unknown) => { const i = cursor++; return hooks[i] ??= { current }; },
      useState: (initial: unknown) => { const i = cursor++; return [hooks[i] ??= initial, (v: unknown) => { hooks[i] = v; }]; },
    } : require(id),
  });
  const residue = { id: 'residue:/gone', kind: 'residue' as const, title: '未关联目录残留', detail: '', projectId: null, projectTitle: 'gone-detached', path: '/gone',
    residue: { key: '/gone', cwd: '/gone', title: 'gone-detached', directoryExists: false, unarchivedCount: 1, archivedCount: 0, hiddenCount: 0,
      totalCount: 1, hasActive: false, activeCount: 0, totalSizeBytes: 4096, witness: 'w1' } };
  const emptyIssue = { id: 'empty:s0', kind: 'empty' as const, title: '空会话', detail: '未开始对话',
    projectId: 'p', projectTitle: '项目', path: '/p', sessionId: 's0', identity: 'i0' };
  const data: Diagnosis = { checkedAt: 42, checks: (['directory', 'residue', 'cache', 'orphan', 'empty'] as const).map(kind => ({ kind, status: 'ok' as const })),
    repair: { cache: true, orphan: true, empty: true, residue: true }, issues: [residue, emptyIssue] };
  const calls: any[] = [];
  const notices: any[][] = [];
  let repairRound = 0;
  const props = { report: data, busy: false, openProject() {}, onReport() {}, notify(...args: any[]) { notices.push(args); },
    api: { async call(command: any) {
      calls.push(command);
      if (command.op === 'diagnose') return data;
      repairRound++;
      if (repairRound <= 2) {
        return { succeeded: [], skipped: [], failures: command.items.map((i: any) => ({ sessionId: 'cwd' in i ? i.cwd : i.sessionId, message: '仍在运行' })) };
      }
      return { succeeded: command.items.map((i: any) => 'cwd' in i ? i.cwd : i.sessionId), skipped: [], failures: [] };
    } } as unknown as ClientPort };
  const render = () => { cursor = 0; return module.exports.DiagnosticsPanel(props); };
  const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
    : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const panel = nodes(render()).find(n => n.props?.categories);
  const header = panel.props.resultHeader(null, 2);
  const combined = nodes(header).find(n => n.type === 'button' && String(n.props.children).includes('一键清理'));
  assert.ok(combined);
  combined.props.onClick();
  const modal = nodes(render()).find(n => n.props?.title === '一键清理全部异常');
  assert.ok(modal, '一键清理打开合并确认弹窗');
  const textOf = (node: any): string => typeof node === 'string' || typeof node === 'number' ? String(node)
    : Array.isArray(node) ? node.map(textOf).join('')
      : node && typeof node === 'object' ? textOf(node.props?.children) : '';
  const modalText = textOf(modal);
  assert.match(modalText, /未关联目录残留（1）/);
  assert.match(modalText, /不会删除本地目录/);
  assert.match(modalText, /空会话（1）/);
  assert.match(modalText, /永久删除 1 个空会话/);
  nodes(modal).find(n => n.type === 'button' && n.props.children === '确认清理').props.onClick();
  for (let i = 0; i < 40; i++) await Promise.resolve();
  assert.deepEqual(calls.filter(c => c.op === 'repair-diagnostics').map(c => [c.kind, c.items.length]), [['residue', 1], ['empty', 1]]);
  const failed = notices.at(-1)!;
  assert.deepEqual([failed[0], failed[1], failed[2].label], ['一键清理：成功 0 · 跳过 0 · 失败 2', 'info', '重试失败项（2）']);
  const afterFailure = renderToStaticMarkup(render());
  assert.doesNotMatch(afterFailure, /仍在运行/);
  assert.doesNotMatch(afterFailure, /失败详情/);
  failed[2].run();
  for (let i = 0; i < 40; i++) await Promise.resolve();
  assert.deepEqual(calls.filter(c => c.op === 'repair-diagnostics').map(c => [c.kind, c.items.length]),
    [['residue', 1], ['empty', 1], ['residue', 1], ['empty', 1]]);
  const retried = notices.at(-1)!;
  assert.deepEqual([retried[0], retried[1], retried[2]], ['一键清理：成功 2 · 跳过 0 · 失败 0', 'success', undefined]);
});

test('长中文路径的生命周期见证按字节拆批，不超过HTTP请求32KiB上限', async () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ sessionId: `s${i}`, identity: '路'.repeat(3900) }));
  const sizes: number[] = [];
  const result = await runDiagnosticRepair({ call: async command => {
    sizes.push(new TextEncoder().encode(JSON.stringify({ rpcId: 'id', payload: command })).length);
    return { succeeded: command.op === 'repair-diagnostics' ? command.items.map(i => 'cwd' in i ? i.cwd : i.sessionId) : [], skipped: [], failures: [] };
  } }, 'cache', items);
  assert.ok(sizes.every(size => size < 32 * 1024));
  assert.ok(sizes.length > 1);
  assert.equal(result.succeeded.length, 8);
});
