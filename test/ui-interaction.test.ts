import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { initialState, emptyMark, type Snapshot, type Project } from '../src/shared/model.js';
import { createElement } from 'react';
import { Modal } from '../src/client/ui.js';
import { UiMemory } from '../src/client/api.js';
import { defaultProjectInitialization } from '../src/shared/project-initialization.js';
import { defaultProjectRules } from '../src/shared/project-rules.js';
import { DEEPSEEK_TTS_ENDPOINT } from '../src/shared/speech.js';

const nodes = (node: any): any[] => !node || typeof node !== 'object' ? []
  : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children), ...nodes(node.props?.main), ...nodes(node.props?.detail)];
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

test('项目迁移直接选择项目并内联预览，切换丢弃旧请求与令牌，无路径输入或二次预览', async () => {
  const { project } = fixture();
  const target = (id: string) => ({ ...project, projectId: id, workspaceId: id, path: `/project/${id}`, title: '同名项目' });
  const requests: { command: any; signal: AbortSignal; resolve(value: any): void }[] = [], discarded: string[] = [];
  const api = { call(command: any, signal: AbortSignal) {
    if (command.op === 'migration-discard') { discarded.push(command.token); return Promise.resolve(null); }
    return new Promise(resolve => requests.push({ command, signal, resolve }));
  } };
  const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', {
    api, project, projects: [project, target('b'), target('c')], onClose() {},
  }, { effects: true });
  const picker = () => h.render().find(n => n.props.label === '迁移到项目')!;
  const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
  assert.ok(picker(), '项目下拉框必须直接出现');
  assert.equal(picker().props.options.some((o: any) => o.value === project.projectId), false);
  assert.equal(h.render().some(n => n.type?.name === 'DirectoryInput'), false);
  assert.equal(h.render().some(n => n.type === 'button' && n.props.children === '预览迁移'), false);
  h.commitLayout();
  picker().props.onChange('b'); h.render(); h.commitLayout();
  assert.equal(requests[0]!.command.op, 'migration-preview-project');
  assert.equal(requests[0]!.command.targetProjectId, 'b');
  picker().props.onChange('c'); h.render(); h.commitLayout();
  assert.equal(requests[0]!.signal.aborted, true);
  const preview = (id: string, token: string) => ({ token, kind: 'merge', revision: 0, expiresAt: Date.now() + 600000,
    source: { projectId: project.projectId, counts: {} }, target: { projectId: id, counts: {} }, executable: false, blockers: ['阻断'] });
  requests[0]!.resolve(preview('b', 'old')); await flush();
  requests[1]!.resolve(preview('c', 'current')); await flush();
  assert.equal(h.render().find(n => n.type?.name === 'MigrationPreviewView')!.props.preview.target.projectId, 'c');
  assert.equal(Boolean(flow().props.detail), false);
  assert.ok(discarded.includes('old'));
  assert.equal(h.render().find(n => n.type === 'button' && n.props.children === '确认迁移')!.props.disabled, true);
  h.unmount();
  assert.ok(discarded.includes('current'));
});

test('迁移确认只提交一次，核实成功回执才刷新，未知结果与刷新失败均禁止重复提交', async () => {
  for (const mode of ['success', 'unknown', 'refresh-failure']) {
    const { project } = fixture(), target = { ...project, projectId: 'target', workspaceId: 'target-w', title: '目标' };
    const identity = (p: Project) => ({ projectId: p.projectId, workspaceId: p.workspaceId, title: p.title, path: p.path });
    const counts = { active: 1, archived: 0, pending: 2, done: 0 };
    let writes = 0, closed = 0, refreshed = 0, resolve!: (value: any) => void;
    const api = { call(command: any) {
      if (command.op === 'migration-preview-project') return Promise.resolve({ token: 'token', kind: 'merge', revision: 0,
        expiresAt: Date.now() + 600000, source: { ...identity(project), counts }, target: { ...identity(target), counts },
        executable: true, blockers: [] });
      if (command.op === 'migration-discard') return Promise.resolve(null);
      writes++; return new Promise(done => { resolve = done; });
    } };
    const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', {
      api, project, projects: [project, target], onClose() { closed++; },
      async onMigrated(id: string) { assert.equal(id, 'target'); refreshed++; if (mode === 'refresh-failure') throw new Error('刷新失败'); },
    }, { effects: true });
    h.render(); h.commitLayout();
    h.render().find(n => n.props.label === '迁移到项目')!.props.onChange('target');
    h.render(); h.commitLayout(); await flush();
    const submit = () => h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
    const button = () => h.render().find(n => n.type === 'button' && n.props.children === '确认迁移')!;
    assert.equal(button().props.disabled, false);
    submit(); submit(); assert.equal(writes, 1); assert.equal(button().props.disabled, true);
    resolve(mode === 'unknown' ? {} : { id: 'record', kind: 'merge', status: 'completed',
      source: identity(project), target: identity(target), completedAt: 1, undoUntil: 2, revertedAt: null, entities: [] });
    await flush();
    assert.equal(refreshed, mode === 'unknown' ? 0 : 1);
    assert.equal(closed, mode === 'success' ? 1 : 0);
    submit(); assert.equal(writes, 1);
    assert.equal(button().props.disabled, true);
    if (mode !== 'success') assert.ok(h.render().some(n => n.props.role === 'alert'));
    h.unmount();
  }
});

test('迁移确认失败可重新预览并再次提交，未确认结果仍不可重复提交', async () => {
  const { project } = fixture(), target = { ...project, projectId: 'target', workspaceId: 'target-w', title: '目标' };
  const identity = (p: Project) => ({ projectId: p.projectId, workspaceId: p.workspaceId, title: p.title, path: p.path });
  const counts = { active: 1, archived: 0, pending: 2, done: 0 };
  let previews = 0, writes = 0, closed = 0;
  const api = { call(command: any) {
    if (command.op === 'migration-preview-project') {
      previews++;
      return Promise.resolve({ token: `token-${previews}`, kind: 'merge', revision: 0,
        expiresAt: Date.now() + 600000, source: { ...identity(project), counts }, target: { ...identity(target), counts },
        executable: true, blockers: [] });
    }
    if (command.op === 'migration-discard') return Promise.resolve(null);
    writes++;
    return writes === 1 ? Promise.reject(new Error('目标项目目录已被外部修改，请重新预览'))
      : Promise.resolve({ id: 'record', kind: 'merge', status: 'completed', source: identity(project),
        target: identity(target), completedAt: 1, undoUntil: 2, revertedAt: null, entities: [] });
  } };
  const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', {
    api, project, projects: [project, target], onClose() { closed++; }, async onMigrated() {},
  }, { effects: true });
  h.render(); h.commitLayout();
  h.render().find(n => n.props.label === '迁移到项目')!.props.onChange('target');
  h.render(); h.commitLayout(); await flush();
  const submit = () => h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  const button = () => h.render().find(n => n.type === 'button' && n.props.children === '确认迁移')!;
  const retry = () => h.render().find(n => n.type === 'button' && n.props.children === '重试');
  assert.equal(button().props.disabled, false);
  submit(); await flush();
  assert.equal(writes, 1);
  assert.ok(h.render().some(n => String(n.props.children ?? '').includes('目标项目目录已被外部修改')),
    '失败原因必须写回内联告警');
  assert.ok(retry(), '明确失败后必须保留重试入口');
  assert.equal(button().props.disabled, true, '旧预览已作废，确认入口先禁用');
  retry()!.props.onClick(); h.render(); h.commitLayout(); await flush();
  assert.equal(previews, 2, '重试必须重新取预览');
  assert.equal(button().props.disabled, false, '新预览可用后确认入口恢复');
  submit(); await flush();
  assert.equal(writes, 2, '重新预览后必须能再次提交');
  assert.equal(closed, 1);
  h.unmount();
});
test('迁移预览失败保留选择可重试，版本变化和目标归档立即禁用旧预览确认', async () => {
  const { project } = fixture(), target = { ...project, projectId: 'target', title: '目标' };
  let reads = 0;
  const props = { api: { call(command: any) {
    if (command.op === 'migration-discard') return Promise.resolve(null);
    reads++;
    return reads === 1 ? Promise.reject(new Error('读取失败')) : Promise.resolve({ token: 'ok', revision: 0, kind: 'merge',
      expiresAt: Date.now() + 600000, source: { projectId: project.projectId }, target: { projectId: 'target' }, executable: true, blockers: [] });
  } }, project, projects: [project, target], revision: 0, onClose() {} };
  const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', props, { effects: true });
  h.render(); h.commitLayout();
  h.render().find(n => n.props.label === '迁移到项目')!.props.onChange('target');
  h.render(); h.commitLayout(); await flush();
  assert.equal(h.render().find(n => n.props.label === '迁移到项目')!.props.value, 'target');
  h.render().find(n => n.type === 'button' && n.props.children === '重试')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  const disabled = () => h.render().find(n => n.type === 'button' && n.props.children === '确认迁移')!.props.disabled;
  assert.equal(disabled(), false);
  target.archived = true; assert.equal(disabled(), true);
  target.archived = false; props.revision = 1; assert.equal(disabled(), true);
  h.unmount();
});

test('迁移记录直接撤销，核验批次回执后刷新源项目，未知结果禁止重复提交', async () => {
  for (const mode of ['success', 'unknown']) {
    const { project } = fixture();
    const endpoint = { projectId: project.projectId, workspaceId: project.workspaceId, title: project.title, path: project.path };
    const record = { id: 'batch', kind: 'merge', status: 'completed', source: endpoint,
      target: { ...endpoint, projectId: 'target' }, completedAt: 1, undoUntil: Date.now() + 1000,
      revertedAt: null, entities: [], canUndo: true, expired: false };
    let writes = 0, refreshed = 0, closed = 0, resolve!: (value: any) => void;
    const api = { call(command: any) {
      if (command.op === 'migration-records') return Promise.resolve([record]);
      assert.equal(command.op, 'migration-undo'); assert.equal(command.id, 'batch'); writes++;
      return new Promise(done => { resolve = done; });
    } };
    const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', {
      api, project, projects: [project], records: true, onClose() { closed++; },
      async onMigrated(id: string, reverted: boolean) { assert.equal(id, project.projectId); assert.equal(reverted, true); refreshed++; },
    }, { effects: true });
    h.render(); h.commitLayout(); await flush();
    h.render().find(n => n.type === 'button' && n.props.className === 'stats-item')!.props.onClick();
    const button = () => h.render().find(n => n.type === 'button' && n.props.children === '撤销迁移')!;
    assert.equal(button().props.disabled, false);
    button().props.onClick(); button().props.onClick(); assert.equal(writes, 1);
    const { canUndo: _, expired: __, ...receipt } = record;
    resolve(mode === 'unknown' ? {} : { ...receipt, undoUntil: 1000, status: 'reverted', revertedAt: 2 });
    await flush();
    assert.equal(refreshed, mode === 'success' ? 1 : 0); assert.equal(closed, mode === 'success' ? 1 : 0);
    assert.equal(button().props.disabled, true);
    button().props.onClick(); assert.equal(writes, 1);
    if (mode === 'unknown') assert.ok(h.render().some(n => n.props.role === 'alert'));
    h.unmount();
  }
});

test('迁移撤销失败保留弹窗内联告警，失败信息不再转投 Toast', async () => {
  const { project } = fixture();
  const endpoint = { projectId: project.projectId, workspaceId: project.workspaceId, title: project.title, path: project.path };
  const record = { id: 'batch', kind: 'merge', status: 'completed', source: endpoint,
    target: { ...endpoint, projectId: 'target' }, completedAt: 1, undoUntil: Date.now() + 1000,
    revertedAt: null, entities: [], canUndo: true, expired: false };
  const api = { call(command: any) {
    if (command.op === 'migration-records') return Promise.resolve([record]);
    if (command.op === 'migration-undo') return Promise.reject(new Error('源项目目录已不存在，请恢复原目录后再撤销迁移'));
    return Promise.resolve(null);
  } };
  const h = await harness('src/client/MigrationPanel.tsx', 'MigrationPanel', {
    api, project, projects: [project], records: true, onClose() {},
    async onMigrated() {},
  }, { effects: true });
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.type === 'button' && n.props.className === 'stats-item')!.props.onClick();
  const button = () => h.render().find(n => n.type === 'button' && n.props.children === '撤销迁移')!;
  button().props.onClick(); await flush();
  const alerts = h.render().filter(n => n.props.role === 'alert');
  assert.equal(alerts.length > 0, true, '撤销失败写回弹窗内联告警');
  assert.ok(alerts.some(n => String(n.props.children).includes('源项目目录已不存在，请恢复原目录后再撤销迁移')),
    '内联告警包含具体失败原因');
  assert.equal(button().props.disabled, true);
  h.unmount();
});

test('RSS摘要请求跟随统计天数变化，清除旧数字并丢弃迟到结果', async () => {
  const requests: { input: any; signal: AbortSignal; resolve(value: any): void }[] = [];
  const api = { call(command: any, signal: AbortSignal) {
    return new Promise(resolve => requests.push({ input: command.input, signal, resolve }));
  }, subscribe() { return () => {}; } };
  const enabled = { skills: false, mcp: false, rss: true };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(requests[0]!.input.days, 7);
  h.invoke(api, enabled, 14); h.commitLayout();
  assert.equal(requests[0]!.signal.aborted, true);
  assert.equal(requests[1]!.input.days, 14);
  requests[0]!.resolve({ count: 99, detail: '旧结果', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 14).rss.status, 'loading');
  requests[1]!.resolve({ count: 2, detail: '新结果', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 14).rss.value.count, 2);
  h.unmount();
});

test('技能数字未确认时按短退避重试，确认后不再重试', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(requests.length, 1);
  requests[0]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 1, '未确认时安排一次短退避重试');
  const first = [...timers.values()][0]!;
  assert.ok(first.delay < 15000, '重试不等下一次轮询');
  timers.clear(); first.callback();
  assert.equal(requests.length, 2, '短延迟到期即重发摘要请求');
  requests[1]!.resolve({ count: 5, detail: '项目 0 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 0, '宿主确认后不再安排重试');
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 5);
  h.unmount();
});

test('卸载时清除未确认数字的短延迟重试', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, { skills: true, mcp: false, rss: false }, 7); h.commitLayout();
  requests[0]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(timers.size, 1);
  h.unmount();
  assert.equal(timers.size, 0, '卸载后不再留着重试定时器');
});

test('重新进入首页先用上次确认的数字填满统计卡，不等新一轮读取', async () => {
  const requests: { resolve(value: any): void }[] = [];
  let tick: (() => void) | undefined;
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval(callback: () => void) { tick = callback; return 1; }, clearInterval() {},
    setTimeout() { return 1; }, clearTimeout() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 7);
  tick!();
  requests[1]!.resolve({ count: 8, detail: '项目 2 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 8, '后台刷新结果覆盖缓存');
  h.unmount(); h.remount();
  const again = h.invoke(api, enabled, 7);
  assert.equal(again.skills.status, 'ready', '重新进入不再从「—」重新开始等');
  assert.equal(again.skills.value.count, 8, '先用上次确认的数字');
  assert.equal(requests.length, 2, '首帧不额外发请求');
  h.unmount();
});

test('整页刷新后仍用 sessionStorage 的确认值首帧显示，确认值落盘并在刷新后被覆盖', async () => {
  const storage = new Map<string, string>();
  const sessionStorageLike = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  };
  const requests: { resolve(value: any): void }[] = [];
  const api = { call() { return new Promise(resolve => requests.push({ resolve })); }, subscribe() { return () => {}; } };
  const enabled = { skills: true, mcp: false, rss: false };
  const runtime = { effects: true, setInterval() { return 1; }, clearInterval() {}, sessionStorage: sessionStorageLike };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, runtime);
  h.invoke(api, enabled, 7); h.commitLayout();
  assert.equal(h.invoke(api, enabled, 7).skills, undefined, '没有缓存时首帧等读取');
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.equal(storage.get('workbase.summary.skills'), JSON.stringify({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }), '确认值写入 sessionStorage');
  h.unmount();
  // 模拟整页刷新：连接、hook 状态全部重建，只有 sessionStorage 存活。
  const fresh: { resolve(value: any): void }[] = [];
  const freshApi = { call() { return new Promise(resolve => fresh.push({ resolve })); }, subscribe() { return () => {}; } };
  const h2 = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, runtime);
  const firstFrame = h2.invoke(freshApi, enabled, 7);
  assert.equal(firstFrame.skills.status, 'ready', '刷新后首帧就用落盘的确认值');
  assert.equal(firstFrame.skills.value.count, 7);
  h2.commitLayout();
  fresh[0]!.resolve({ count: 9, detail: '项目 3 · 异常 0', errors: 0 }); await flush();
  assert.equal(h2.invoke(freshApi, enabled, 7).skills.value.count, 9, '后台刷新覆盖落盘值');
  assert.equal(storage.get('workbase.summary.skills'), JSON.stringify({ count: 9, detail: '项目 3 · 异常 0', errors: 0 }));
  h2.unmount();
});

test('宿主未确认的新读数不撤下已经确认的数字', async () => {
  const requests: { resolve(value: any): void }[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0, refresh: (() => void) | undefined;
  const api = {
    call() { return new Promise(resolve => requests.push({ resolve })); },
    subscribe(listener: () => void) { refresh = listener; return () => {}; },
  };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void, delay: number) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  refresh!();
  requests[1]!.resolve({ count: null, detail: '技能生效尚未确认 · 异常 0', errors: 0 }); await flush();
  assert.equal(h.invoke(api, enabled, 7).skills.value.count, 7, '未确认时不把卡片退回「—」');
  assert.equal(timers.size, 1, '仍按短退避等宿主确认');
  h.unmount();
});

test('已确认读数在读取失败时保留原值并标记过期，成功读取后清除标记', async () => {
  const requests: { resolve(value: any): void; reject(error: any): void }[] = [];
  let refresh: (() => void) | undefined;
  const api = {
    call() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); },
    subscribe(listener: () => void) { refresh = listener; return () => {}; },
  };
  const enabled = { skills: true, mcp: false, rss: false };
  const h = await harness('src/client/extension-summary.ts', 'useExtensionSummaries', {}, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout() { return 1; }, clearTimeout() {},
  });
  h.invoke(api, enabled, 7); h.commitLayout();
  requests[0]!.resolve({ count: 7, detail: '项目 1 · 异常 0', errors: 0 }); await flush();
  assert.notEqual(h.invoke(api, enabled, 7).skills.stale, true, '成功读取不算过期');
  refresh!();
  requests[1]!.reject(new Error('读取失败')); await flush();
  const failed = h.invoke(api, enabled, 7).skills;
  assert.equal(failed.status, 'ready', '保留已确认读数');
  assert.equal(failed.value.count, 7);
  assert.equal(failed.stale, true, '读失败要标记过期，供首页显示异常色');
  assert.notEqual(failed.status, 'error', '有已确认读数时不退回「—」');
  refresh!();
  requests[2]!.resolve({ count: 9, detail: '项目 2 · 异常 0', errors: 0 }); await flush();
  const recovered = h.invoke(api, enabled, 7).skills;
  assert.equal(recovered.value.count, 9);
  assert.notEqual(recovered.stale, true, '成功读取后清除过期标记');
  h.unmount();
});
test('RSS统计入口清除旧筛选，无局部时间Picker且不按统计天数裁剪文章', async () => {
  const api = { call: async () => ({}) }, memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: 'old-group', search: '旧搜索', scroll: 0 };
  const data = { revision: 1, articles: [], groups: [], feeds: [], recommendations: [], refreshing: [], summary: {} };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, embedded: true, recentDays: 7, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', data);
  const list = () => h.render().find(n => n.type?.name === 'RssArticleList')!;
  const hasPicker = () => h.render().some(n => n.props.label === '文章时间范围');
  assert.equal(list().props.recentDays, undefined, '文章列表不再按统计时间范围过滤');
  assert.equal(list().props.query.groupId, undefined);
  assert.equal(list().props.query.feedId, '');
  assert.equal(list().props.query.query, '');
  assert.equal(hasPicker(), false);
  h.props.recentDays = 14;
  assert.equal(list().props.recentDays, undefined);
  assert.equal(hasPicker(), false);
});

test('RSS默认分组菜单支持移动，拖拽能以默认分组为目标且不提供改名删除', async () => {
  const moved: any[] = [];
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', {
    snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], feeds: [] }, feedId: '',
    onGroup() {}, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {}, onAction() {}, onMove(input: any) { moved.push(input); },
  });
  const menu = h.render().find(n => n.props.label === '默认分组的分组操作')!;
  assert.deepEqual(Array.from(menu.props.items, (item: any) => item.label), ['下移']);
  menu.props.items[0].action();
  assert.equal(JSON.stringify(moved[0]), JSON.stringify({ kind: 'group', id: '', targetId: 'g', position: 'after' }));
  const row = (id: string) => h.render().find(n => n.props['data-rss-target'] === 'group' && n.props['data-rss-id'] === id)!;
  assert.equal(row('').props.draggable, true);
  const event = { preventDefault() {}, stopPropagation() {}, clientY: 1, dataTransfer: { setData() {} },
    currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 40 }) } };
  row('g').props.onDragStart(event);
  row('').props.onDragOver(event);
  row('').props.onDrop(event);
  assert.equal(JSON.stringify(moved[1]), JSON.stringify({ kind: 'group', id: 'g', targetId: '', position: 'before' }));
});

test('RSS阅读自动拉取正文，失败保留摘要可重试，切换与关闭后丢弃旧结果', async () => {
  const pending: { resolve(value: any): void; reject(error: Error): void; signal: AbortSignal }[] = [];
  const calls: any[] = [];
  const article = { id: 'a', sequence: 1, title: '文章', url: 'https://news.org/a', body: '', summary: '摘要' };
  const props: any = { article, api: { call(command: any, signal: AbortSignal) {
    calls.push(command); return new Promise((resolve, reject) => pending.push({ resolve, reject, signal }));
  } } };
  const h = await harness('src/client/RssPanel.tsx', 'RssReading', props, { effects: true });
  const text = () => h.render().filter(n => ['integration-reading', 'rss-reader-summary-note', 'rss-reader-loading'].includes(n.props.className)).map(n => JSON.stringify(n.props.children)).join('');
  assert.match(text(), /正在拉取/);
  assert.doesNotMatch(text(), /摘要/);
  assert.equal(h.render().some(n => n.props.className === 'rss-reader-summary-note'), false);
  h.commitLayout();
  assert.equal(calls[0].method, 'article.fetch');
  pending[0]!.reject(new Error('RSS HTTP 503')); await flush();
  assert.match(text(), /503/); assert.match(text(), /摘要/);
  h.render().find(n => n.type === 'button' && n.props.children === '重试')!.props.onClick();
  h.render(); h.commitLayout();
  assert.equal(calls.length, 2);
  props.article = { ...article, id: 'b', url: 'https://news.org/b', summary: '第二篇摘要' };
  h.render(); h.commitLayout();
  assert.equal(pending[1]!.signal.aborted, true);
  pending[1]!.resolve({ body: '迟到的第一篇正文' }); await flush();
  assert.doesNotMatch(text(), /迟到|第二篇摘要/); assert.match(text(), /正在拉取/);
  pending[2]!.resolve({ body: '第二篇完整正文' }); await flush();
  assert.match(text(), /第二篇完整正文/); assert.doesNotMatch(text(), /正在拉取|第二篇摘要/);
  h.unmount();
  assert.equal(pending[2]!.signal.aborted, true);
});

test('RSS分组名称每次点击立即筛选并切换折叠，双击不重命名', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const selected: unknown[] = [], actions: any[] = [], edited: string[] = [];
  const props = {
    snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup(id: unknown) { selected.push(id); }, onAction(...args: any[]) { actions.push(args); },
    onEdit(id: string) { edited.push(id); }, onFeed() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {},
  };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props, {
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); }, effects: true,
  });
  const name = (id: string) => h.render().find(n => n.type === 'button' && (n.props['data-rss-group-select'] === id || n.props.title?.startsWith(id ? '工程 ·' : '默认分组 ·')))!;
  const tick = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); };
  h.render(); h.commitLayout();
  name('g').props.onClick({ detail: 1 });
  assert.deepEqual(selected, ['g']);
  assert.equal(actions.length, 1);
  assert.equal(actions[0][0], 'group.update');
  assert.equal(actions[0][1].collapsed, true);
  assert.equal(timers.size, 0, '单击不设置等待定时器');
  tick();
  assert.equal(actions.length, 1);
  selected.length = actions.length = 0;
  name('g').props.onClick({ detail: 1 });
  props.snapshot.groups[0]!.collapsed = true;
  name('g').props.onClick({ detail: 2 });
  assert.equal(name('g').props.onDoubleClick, undefined);
  tick();
  assert.deepEqual(edited, []);
  assert.deepEqual(selected, ['g', 'g']);
  assert.equal(actions.length, 2);
  assert.equal(actions[0][1].collapsed, true);
  assert.equal(actions[1][1].collapsed, false);
  selected.length = actions.length = 0;
  name('').props.onClick({ detail: 0 });
  assert.equal(selected.at(-1), '');
  assert.equal(actions.at(-1)[1].id, '');
  assert.equal(actions.at(-1)[1].collapsed, true);
  const all = h.render().find(n => n.type === 'button' && n.props['aria-pressed'] === true)!;
  all.props.onClick({ detail: 0 });
  assert.equal(selected.at(-1), undefined);
  assert.equal(actions.length, 1, '全部订阅只筛选');
});

test('RSS分组整行点击覆盖箭头数量和空白，名称只切换一次，菜单编辑拖拽不误触', async () => {
  const actions: any[] = [], selected: string[] = [];
  const props: any = { snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup(id: string) { selected.push(id); }, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {},
    onAction(_method: string, input: any) { actions.push(input); props.snapshot.groups[0].collapsed = input.collapsed; } };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props);
  const row = () => h.render().find(n => n.props.className === 'rss-nav-row rss-group-heading' && n.props['data-rss-id'] === 'g')!;
  const event = (excluded = false) => ({ target: { closest() { return excluded ? {} : null; } } });
  for (const area of ['箭头', '数量', '空白']) {
    row().props.onClick(event());
    assert.equal(actions.length, selected.length, `${area}每次只执行一次`);
  }
  assert.deepEqual(actions.map(value => value.collapsed), [true, false, true]);
  const name = h.render().find(n => n.props['data-rss-group-select'] === 'g')!;
  name.props.onClick(); row().props.onClick(event(true));
  assert.equal(actions.length, 4, '名称按钮的冒泡不重复切换');
  row().props.onClick(event(true));
  assert.equal(actions.length, 4, '独立控件不折叠');
  props.draft = { id: 'g', value: '草稿', error: '' };
  row().props.onClick(event());
  assert.equal(actions.length, 4, '编辑期间整行不折叠');
  props.draft = undefined;
  row().props.onDragStart({ stopPropagation() {}, dataTransfer: { setData() {} } });
  row().props.onClick(event());
  assert.equal(actions.length, 4, '拖拽期间不折叠');
  row().props.onDragEnd();
  row().props.onClick(event());
  assert.equal(actions.length, 5);
});

test('RSS订阅名称无双击改名，F2保留原位编辑及Enter失焦保存去重', async () => {
  const writes: any[] = [];
  let resolve!: () => void;
  const feed = { id: 'f', name: '原名称', revision: 7, enabled: true };
  const h = await harness('src/client/RssPanel.tsx', 'RssFeedName', {
    feed, selected: false, onFeed() {},
    onRename(value: any, name: string) { writes.push({ value, name }); return new Promise<void>(r => { resolve = r; }); },
  });
  const label = () => h.render().find(n => n.type === 'strong')!;
  const input = () => h.render().find(n => n.type === 'input')!;
  assert.equal(label().props.onDoubleClick, undefined);
  assert.equal(label().props.title, undefined);
  h.render().find(n => n.type === 'button')!.props.onKeyDown({ key: 'F2', nativeEvent: {}, preventDefault() {} });
  assert.equal(input().props.value, '原名称');
  input().props.onChange({ target: { value: '  新名称  ' } });
  input().props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault() {}, stopPropagation() {} });
  assert.equal(writes.length, 0);
  input().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
  input().props.onBlur();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].name, '新名称');
  assert.equal(writes[0].value.revision, 7);
  resolve(); await flush();
  assert.equal(h.render().some(n => n.type === 'input'), false);
});

test('RSS订阅原位改名拒绝空白，失败保留草稿，Escape取消且失焦不提交', async () => {
  const writes: string[] = [];
  const h = await harness('src/client/RssPanel.tsx', 'RssFeedName', {
    feed: { id: 'f', name: '原名称', revision: 1, enabled: true }, selected: false, onFeed() {},
    async onRename(_feed: any, name: string) { writes.push(name); throw new Error('保存失败'); },
  });
  const input = () => h.render().find(n => n.type === 'input')!;
  h.render().find(n => n.type === 'button')!.props.onKeyDown({ key: 'F2', nativeEvent: {}, preventDefault() {} });
  input().props.onChange({ target: { value: '   ' } }); input().props.onBlur(); await flush();
  assert.equal(writes.length, 0);
  assert.equal(input().props['aria-invalid'], true);
  input().props.onChange({ target: { value: '新名称' } }); input().props.onBlur(); await flush();
  assert.deepEqual(writes, ['新名称']);
  assert.equal(input().props.value, '新名称');
  assert.equal(input().props['aria-invalid'], true);
  const stale = input();
  stale.props.onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
  stale.props.onBlur(); await flush();
  assert.equal(h.render().some(n => n.type === 'input'), false);
  assert.equal(writes.length, 1);
});

test('RSS订阅原位改名仅写名称与编辑时的revision', async () => {
  const snapshot = { revision: 1, articles: [], groups: [], recommendations: [], refreshing: [], summary: {},
    feeds: [{ id: 'f', name: '原名称', revision: 7, groupId: '', enabled: false, trusted: true, url: 'https://test.invalid/rss' }] };
  const writes: any[] = [];
  const api = { async call(command: any) {
    if (command.method === 'feed.update') { writes.push(command.input); return { ...snapshot.feeds[0], name: command.input.name }; }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  await nav.onRenameFeed(snapshot.feeds[0], '新名称');
  assert.equal(JSON.stringify(writes), JSON.stringify([{ id: 'f', revision: 7, name: '新名称' }]));
});

test('RSS名称键盘立即操作，拖拽与编辑不产生额外折叠或迟到单击', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const actions: any[] = [], edited: string[] = [];
  const props: any = { snapshot: { groups: [{ id: 'g', name: '工程', collapsed: false }], feeds: [], articles: [] },
    feedId: '', onGroup() {}, onAction(...args: any[]) { actions.push(args); }, onEdit(id: string) { edited.push(id); },
    onFeed() {}, onDraft() {}, onFinish() {}, onAdd() {}, onMove() {} };
  const h = await harness('src/client/RssPanel.tsx', 'RssNavigation', props, {
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); }, effects: true,
  });
  const name = () => h.render().find(n => n.type === 'button' && (n.props['data-rss-group-select'] === 'g' || n.props.title?.startsWith('工程 ·')))!;
  const tick = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); };
  h.render(); h.commitLayout();
  name().props.onClick({ detail: 1 });
  h.render().find(n => n.props['data-rss-drag'] === 'group')!.props.onDragStart({
    stopPropagation() {}, dataTransfer: { setData() {} },
  });
  tick(); assert.equal(actions.length, 1, '拖拽不产生额外折叠');
  name().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(actions.at(-1)[1].collapsed, true);
  props.snapshot.groups[0].collapsed = true;
  name().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(actions.at(-1)[1].collapsed, false);
  props.snapshot.groups[0].collapsed = false;
  const before = actions.length;
  name().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(actions.length, before, '同状态不重复保存');
  name().props.onKeyDown({ key: 'F2', preventDefault() {} });
  tick(); assert.deepEqual(edited, ['g']); assert.equal(actions.length, before);
  props.draft = { id: 'g', value: '工程', error: '' };
  h.render(); h.commitLayout(); tick(); assert.equal(actions.length, before);
  props.draft = undefined;
  props.snapshot = { ...props.snapshot, groups: [] };
  h.render(); h.commitLayout(); tick(); assert.equal(actions.length, before);
  h.unmount(); tick(); assert.equal(actions.length, before);
  assert.equal(timers.size, 0);
});

test('RSS折叠先更新本地，后台串行保存同组最新值，旧快照不覆盖待保存状态', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }] };
  const writes: any[] = [], pending: Array<(value: any) => void> = [];
  const api = { async call(command: any) {
    if (command.method === 'group.update') {
      writes.push(command.input);
      return new Promise(resolve => pending.push(value => {
        snapshot.groups[0]!.collapsed = command.input.collapsed; resolve(value);
      }));
    }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  nav().onGroup('g');
  nav().onAction('group.update', { id: 'g', collapsed: true });
  assert.equal(nav().groupId, 'g');
  assert.equal(nav().snapshot.groups[0].collapsed, true, '后台未响应时立即折叠');
  assert.equal(writes.length, 1);
  h.seedPanelSnapshot(0, api, 'rss', { ...snapshot, revision: 2 });
  assert.equal(nav().snapshot.groups[0].collapsed, true, '旧快照不覆盖本地意图');
  nav().onEdit('g');
  assert.equal(nav().draft.id, 'g', '后台折叠保存不阻止改名');
  nav().onFinish(true);
  nav().onAction('group.update', { id: 'g', collapsed: false });
  assert.equal(nav().snapshot.groups[0].collapsed, false);
  assert.equal(writes.length, 1, '同组请求串行');
  pending.shift()!({ id: 'g', collapsed: true }); await flush();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].collapsed, false);
  assert.equal(nav().snapshot.groups[0].collapsed, false, '较旧成功不覆盖新意图');
  pending.shift()!({ id: 'g', collapsed: false }); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false);
});

test('RSS折叠保存失败恢复最后成功值，较旧失败不回滚较新意图', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }] };
  const writes: any[] = [], pending: Array<{ resolve(value: any): void; reject(error: Error): void }> = [];
  const notices: any[] = [];
  const api = { async call(command: any) {
    if (command.method === 'group.update') {
      writes.push(command.input);
      return new Promise((resolve, reject) => pending.push({
        resolve(value) { snapshot.groups[0]!.collapsed = command.input.collapsed; resolve(value); }, reject,
      }));
    }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {}, notify(...args: any[]) { notices.push(args); } });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  nav().onAction('group.update', { id: 'g', collapsed: true });
  pending.shift()!.reject(new Error('保存失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false, '首次失败回滚');
  assert.equal(notices.length, 1);
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'g', collapsed: false });
  pending.shift()!.reject(new Error('旧请求失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, false);
  assert.equal(notices.length, 1, '较旧失败不打断较新意图');
  assert.equal(writes.at(-1).collapsed, false);
  pending.shift()!.resolve({ id: 'g', collapsed: false }); await flush();
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'g', collapsed: false });
  pending.shift()!.resolve({ id: 'g', collapsed: true }); await flush();
  pending.shift()!.reject(new Error('最终保存失败')); await flush();
  assert.equal(nav().snapshot.groups[0].collapsed, true, '失败恢复最后已保存值');
  assert.equal(notices.length, 2);
});

test('RSS多个分组后台保存互不覆盖，保存前的迟到读取被丢弃', async () => {
  const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
    groups: [{ id: 'g', name: '工程', collapsed: false }, { id: 'h', name: '资讯', collapsed: false }] };
  const reads: Array<(value: any) => void> = [];
  const pending = new Map<string, (value: any) => void>();
  const api = { subscribe() { return () => {}; }, async call(command: any) {
    if (command.method === 'group.update') return new Promise(resolve => pending.set(command.input.id, resolve));
    return new Promise(resolve => { reads.push(resolve); });
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
  });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  const nav = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
  h.render(); h.commitLayout();
  nav().onAction('group.update', { id: 'g', collapsed: true });
  nav().onAction('group.update', { id: 'h', collapsed: true });
  nav().onAction('group.update', { id: '', collapsed: true });
  assert.equal(nav().snapshot.ungroupedCollapsed, true);
  h.seedPanelSnapshot(0, api, 'rss', { ...snapshot, groups: snapshot.groups.map(g => ({ ...g, name: g.id === 'g' ? '最新名称' : g.name })) });
  nav();
  pending.get('h')!({ id: 'h', collapsed: true }); await flush();
  pending.get('')!({ id: '', collapsed: true }); await flush();
  pending.get('g')!({ id: 'g', collapsed: true }); await flush();
  reads[0]!(snapshot); await flush();
  assert.deepEqual(nav().snapshot.groups.map((g: any) => g.collapsed), [true, true]);
  assert.equal(nav().snapshot.groups[0].name, '最新名称', '折叠响应不覆盖名称');
  assert.equal(nav().snapshot.ungroupedCollapsed, true);
  assert.ok(reads.length > 1, '后台补读其他并发变更');
  reads.at(-1)!({ ...snapshot, ungroupedCollapsed: true, groups: snapshot.groups.map(g => ({ ...g, name: g.id === 'g' ? '后台改名' : g.name, collapsed: true })) });
  await flush();
  assert.equal(nav().snapshot.groups[0].name, '后台改名', '被旧读取丢弃的改名仍由后台补读恢复');
  h.unmount();
});

test('RSS失焦保存期间保留下一分组重命名请求，失败仍保留原草稿', async () => {
  for (const failed of [false, true]) {
    const snapshot = { revision: 1, articles: [], feeds: [], recommendations: [], refreshing: [], summary: {},
      groups: [{ id: 'g', name: '原分组' }, { id: 'h', name: '目标分组' }] };
    const calls: any[] = [];
    let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
    const api = { async call(command: any) {
      calls.push(command);
      if (command.method === 'group.update') return new Promise((yes, no) => { resolve = yes; reject = no; });
      return snapshot;
    } };
    const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
    h.seedPanelSnapshot(0, api, 'rss', snapshot);
    const navigation = () => h.render().find(n => n.type?.name === 'RssNavigation')!.props;
    navigation().onEdit('g');
    navigation().onDraft('修改名称');
    navigation().onFinish();
    navigation().onEdit('h');
    assert.equal(navigation().draft.id, 'g', '等待旧分组保存完成');
    assert.equal(calls.filter(call => call.method === 'group.update').length, 1, '不重复提交失焦保存');
    if (failed) reject(new Error('保存失败'));
    else resolve({});
    await flush();
    assert.equal(navigation().draft.id, failed ? 'g' : 'h');
    assert.equal(navigation().draft.value, failed ? '修改名称' : '目标分组');
    if (failed) assert.ok(navigation().draft.error);
  }
});

test('市场滚动接近底部续页只发送一次，搜索切换丢弃迟到分页响应', async () => {
  const snapshot = { skills: [], sources: [], summary: {}, marketSources: [],
    market: [{ id: 'old', name: 'Old', description: '说明', body: '' }],
    marketPage: { query: '', token: 'first', hasMore: true } };
  const calls: any[] = [];
  let resolve!: (value: unknown) => void;
  const api = { call: async (command: any) => { calls.push(command); return new Promise(done => { resolve = done; }); } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {},
    memory: { extensions: { skills: { tab: 'market' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  const list = () => h.render().find(n => n.props?.['aria-label'] === '技能记录');
  list().ref.current = { scrollHeight: 1000, clientHeight: 500, scrollTop: 0 };
  list().props.onScroll();
  assert.equal(calls.length, 0);
  list().ref.current.scrollTop = 400;
  list().props.onScroll(); list().props.onScroll();
  assert.equal(calls.length, 1, '同步锁阻止重复续页');
  assert.equal(calls[0].input.pageToken, 'first');
  h.render().find(n => n.props?.['aria-label'] === '搜索技能名称或说明').props.onChange({ target: { value: 'react' } });
  h.render();
  resolve({ ...snapshot, market: [{ id: 'late', name: 'React late', description: '旧页', body: '' }] });
  await flush();
  assert.ok(!h.render().some(n => n.props?.['data-i-row'] === 'late'));
});

test('技能市场搜索立即筛选远端目录卡片，清空恢复列表，等待结果显示搜索状态', async () => {
  const snapshot = { skills: [], sources: [], summary: {}, marketSources: [],
    market: [
      { id: 'react', name: 'React', description: '组件开发', body: '', catalog: { kind: 'clawhub', slug: 'react', owner: 'author' } },
      { id: 'python', name: 'Python', description: '数据分析', body: '', catalog: { kind: 'clawhub', slug: 'python', owner: 'author' } },
    ],
  };
  const api = { call: async () => snapshot };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {},
    memory: { extensions: { skills: { tab: 'market' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  const search = () => h.render().find(n => n.props?.['aria-label'] === '搜索技能名称或说明');
  search().props.onChange({ target: { value: 'Ｒｅａｃｔ' } });
  let rows = h.render().filter(n => n.props?.['data-i-row']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.props['data-i-row'], 'react');
  search().props.onChange({ target: { value: '' } });
  assert.equal(h.render().filter(n => n.props?.['data-i-row']).length, 2);
  search().props.onChange({ target: { value: '不存在' } });
  h.seedState(25, true);
  assert.ok(h.render().some(n => n.props?.children === '正在搜索技能'));
});

test('市场来源仅提供内置开关，失败保留原值，成功即时保存', async () => {
  const source = { id: 'source', name: 'SkillHub', url: 'https://api.skillhub.cn/api/skills', enabled: true, issue: '请求失败' };
  const snapshot = { skills: [], sources: [], market: [], marketSources: [source], summary: {} };
  const calls: any[] = [];
  let denied = true;
  const api = { call: async (command: any) => {
    calls.push(command);
    if (denied) throw new Error('拒绝写入');
    return { ...snapshot, marketSources: [{ ...source, enabled: false }] };
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', {
    api, projects: [], onClose() {}, memory: { extensions: { skills: { tab: 'market' } }, save() {} },
  });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  let tree = h.render();
  assert.equal(tree.filter(n => n.props?.className === 'integration-status-line').length, 0);
  assert.equal(tree.filter(n => n.props?.className === 'integration-form-error').length, 1);
  const entry = tree.find(n => n.props?.label === '市场来源');
  assert.equal(entry.props.outlined, true);
  entry.props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.props?.['aria-label'] === '市场来源' && n.type === 'section'));
  assert.equal(tree.some(n => n.props?.label === `删除 ${source.name}` || n.props?.['aria-label'] === '目录地址'), false);
  let toggle = tree.find(n => n.props?.role === 'switch');
  await toggle.props.onChange({ target: { checked: false } }); await flush();
  tree = h.render();
  assert.equal(tree.find(n => n.props?.role === 'switch').props.checked, true, '失败保留原值');
  denied = false;
  toggle = tree.find(n => n.props?.role === 'switch');
  await toggle.props.onChange({ target: { checked: false } }); await flush();
  assert.equal(h.render().find(n => n.props?.role === 'switch').props.checked, false);
  assert.equal(calls.at(-1).method, 'market.source.toggle');
  assert.equal(calls.at(-1).input.id, source.id);
  assert.equal(calls.at(-1).input.enabled, false);
});

// 直接执行真实组件的事件处理；不把回调断言当作浏览器视觉或焦点验收。
async function harness(entry: string, component: string, props: any, runtime: { setTimeout?: any; clearTimeout?: any; setInterval?: any; clearInterval?: any; effects?: boolean; portal?: boolean; modules?: Record<string, any>; footer?: string; sessionStorage?: unknown; open?: (url: string, target?: string, features?: string) => unknown } = {}) {
  const output = await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*', '@xterm/xterm', '@xterm/addon-fit', '@xterm/xterm/css/xterm.css'],
    loader: { '.css': 'text' },
    ...(component === 'RssEditor' ? { footer: { js: 'module.exports.RssEditor = RssEditor;' } }
      : runtime.footer ? { footer: { js: runtime.footer } } : {}) });
  const require = createRequire(import.meta.url), react = require('react'), hooks: any[] = [];
  const layoutEffects: { effect: () => any; deps?: unknown[]; cleanup?: () => void; pending: boolean }[] = [];
  let cursor = 0;
  const module = { exports: {} as Record<string, (props: any) => any> };
  const effectHook = (effect: () => any, deps?: unknown[]) => {
    const i = cursor++, previous = layoutEffects[i];
    if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps?.[index])))
      layoutEffects[i] = { effect, deps, cleanup: previous?.cleanup, pending: true };
  };
  runInNewContext(output.outputFiles[0]!.text, { module, exports: module.exports, Error, TextEncoder, structuredClone, AbortController, AbortSignal, URL,
    sessionStorage: runtime.sessionStorage,
    setTimeout: runtime.setTimeout ?? setTimeout, clearTimeout: runtime.clearTimeout ?? clearTimeout,
    setInterval: runtime.setInterval ?? setInterval, clearInterval: runtime.clearInterval ?? clearInterval, crypto: { randomUUID: () => 'new-rule' },
    document: { activeElement: null, getElementById: () => null },
    window: { setInterval: runtime.setInterval ?? setInterval, clearInterval: runtime.clearInterval ?? clearInterval,
      open: runtime.open ?? (() => null), addEventListener() {}, removeEventListener() {} }, HTMLElement: class {}, MutationObserver: class { observe() {} disconnect() {} },
    queueMicrotask: (callback: () => void) => queueMicrotask(callback),
    requestAnimationFrame: (callback: () => void) => callback(),
    cancelAnimationFrame() {},
    require: (id: string) => runtime.modules?.[id] ?? (id === 'react-dom' && runtime.portal ? { createPortal: (node: any) => node } : id !== 'react' ? require(id) : { ...react,
      useId: () => 'field-error',
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
      useEffect(effect: () => any, deps?: unknown[]) { if (runtime.effects) effectHook(effect, deps); },
      useLayoutEffect(effect: () => any, deps?: unknown[]) {
        const i = cursor++, previous = layoutEffects[i];
        if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps?.[index])))
          layoutEffects[i] = { effect, deps, cleanup: previous?.cleanup, pending: true };
      },
      useCallback(callback: any, deps: unknown[]) {
        const i = cursor++, previous = hooks[i];
        if (!previous || deps.some((value, index) => !Object.is(value, previous.deps[index]))) hooks[i] = { callback, deps };
        return hooks[i].callback;
      },
      useState(initial: unknown) {
        const i = cursor++;
        if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial;
        return [hooks[i], (next: any) => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next; }];
      },
      useMemo(factory: () => any, deps?: unknown[]) {
        const i = cursor++, previous = hooks[i];
        if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps[index]))) hooks[i] = { value: factory(), deps };
        return hooks[i].value;
      },
      useRef(current: unknown) { const i = cursor++; return hooks[i] ??= { current }; },
    }),
  });
  return { props, render() { cursor = 0; return nodes(module.exports[component]!(props)); },
    invoke(...args: any[]) { cursor = 0; return (module.exports[component] as any)(...args); },
    remount() { hooks.length = 0; },
    unmount() { for (const item of layoutEffects) item?.cleanup?.(); },
    seedSnapshot(snapshot: Snapshot) { hooks[0] = snapshot; },
    seedPanelSnapshot(index: number, api: unknown, key: string, value: unknown) { hooks[index] = { api, key, value }; },
    seedState(index: number, value: unknown) { hooks[index] = value; },
    commitLayout() {
      for (const item of layoutEffects) if (item?.pending) { item.pending = false; item.cleanup?.(); item.cleanup = item.effect(); }
    },
  };
}

function fixture() {
  const project: Project = { projectId: 'p', workspaceId: 'w', title: '项目', path: '/project', available: true,
    archived: false, todos: [], sessions: [], sessionIds: [], agentCanChangeStatus: true, mark: emptyMark(), updatedAt: 1 };
  const snapshot: Snapshot = { preferences: initialState().preferences, projects: [project], conflicts: [],
    revision: 1, syncedAt: 1, sessionMarks: {} };
  return { project, snapshot };
}

test('首页统计卡拖拽与键盘排序保存偏好，失败恢复，拖后不误开概览且外部拖拽无效', async () => {
  const { snapshot } = fixture(), writes: any[] = [], opened: string[] = [];
  snapshot.preferences.home.statCards = { running: true, recent: true, pending: true, diagnostic: true, skills: false, mcp: false, rss: false };
  snapshot.preferences.home.statOrder = ['running', 'recent', 'pending', 'diagnostic', 'skills', 'mcp', 'rss'];
  let success = true;
  const h = await harness('src/client/Home.tsx', 'Home', {
    snapshot, api: {}, memory: new UiMemory(), busy: false, navigate() {}, rename() {}, removeProject() {}, notify() {}, refresh() {},
    openOverview(key: string) { opened.push(key); }, async mutate(command: any) { writes.push(command); return success; },
  });
  const card = (key: string) => h.render().find(n => n.props['data-stat-tab'] === key)!;
  const order = () => h.render().filter(n => n.props['data-stat-tab']).map(n => n.props['data-stat-tab']);
  const event = { preventDefault() {}, dataTransfer: { setData() {} }, relatedTarget: null, clientX: 1, clientY: 1,
    currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), parentElement: null } };
  card('pending').props.onDrop(event);
  assert.equal(writes.length, 0);
  card('running').props.onDragStart(event);
  card('pending').props.onDragOver(event);
  card('pending').props.onDrop(event);
  await flush();
  assert.deepEqual(order(), ['recent', 'running', 'pending', 'diagnostic']);
  assert.deepEqual(Array.from(writes[0].patch.home.statOrder), ['recent', 'running', 'pending', 'diagnostic', 'skills', 'mcp', 'rss']);
  card('running').props.onClick();
  assert.deepEqual(opened, []);
  snapshot.preferences.home = writes[0].patch.home;
  success = false;
  card('running').props.onKeyDown({ key: 'ArrowRight', altKey: true, nativeEvent: {}, preventDefault() {} });
  await flush();
  assert.deepEqual(order(), ['recent', 'running', 'pending', 'diagnostic']);
  h.props.busy = true;
  card('running').props.onKeyDown({ key: 'ArrowLeft', altKey: true, nativeEvent: {}, preventDefault() {} });
  assert.equal(writes.length, 2);
  assert.equal(card('running').props.draggable, false);
});

test('MCP 导入页读取官方来源并按摘要提交所选条目', async () => {
  const calls: any[] = [];
  let resolveScan!: (value: any) => void;
  const source = { kind: 'codex', path: '/home/u/.codex/config.toml', state: 'read', servers: [
    { id: 'one', digest: 'digest-one', name: '文档服务', command: 'npx docs-mcp', disabled: false },
    { id: 'two', digest: 'digest-two', name: '同名条目', command: 'node mcp.js', disabled: true, blocked: { kind: 'name-taken' } },
  ] };
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => {
    calls.push(command);
    if (command.method === 'scanImports') return new Promise(resolve => { resolveScan = resolve; });
    if (command.method === 'importServers') return Promise.resolve([{ id: 'one', status: 'imported' }]);
    return Promise.resolve(snapshot);
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(calls.filter(item => item.method === 'scanImports').length, 1);
  assert.ok(h.render().some(n => n.props.role === 'status' && n.props.children === '正在读取配置文件…'));
  resolveScan([source]); await flush();
  let tree = h.render();
  assert.ok(tree.some(n => n.type === 'h3' && n.props.children === 'Codex'));
  assert.ok(tree.some(n => [].concat(n.props.children).join('').includes('文档服务')));
  assert.ok(tree.some(n => [].concat(n.props.children).join('').includes('同名条目')));
  const boxes = tree.filter(n => n.type === 'input' && n.props.type === 'checkbox');
  assert.equal(boxes[1]!.props.disabled, true, '官方拒绝的条目不能勾选');
  boxes[0]!.props.onChange({ target: { checked: true } });
  const submit = () => h.render().find(n => n.type === 'button' && n.props.children === '导入所选')!;
  assert.equal(submit().props.disabled, false);
  submit().props.onClick(); await flush();
  const call = calls.find(item => item.method === 'importServers');
  assert.deepEqual(structuredClone(call.input), { picks: [{ id: 'one', digest: 'digest-one' }] });
  h.unmount();
});

test('MCP 导入扫描失败时显示错误，重新进入导入页可重试', async () => {
  let attempts = 0;
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => command.method === 'scanImports'
    ? (++attempts === 1 ? Promise.reject(new Error('配置无法解析')) : Promise.resolve([]))
    : Promise.resolve(snapshot) };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.ok(h.render().some(n => n.props.role === 'alert' && String(n.props.children).includes('配置无法解析')));
  h.render().find(n => n.props.id === 'integration-mcp-add-create')!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(attempts, 2);
  assert.equal(h.render().some(n => n.props.role === 'alert'), false);
  h.unmount();
});

test('C06：技能详情迟到时保留编辑模式及未修改或已修改的草稿', async () => {
  for (const changed of [false, true]) {
    let resolve!: (value: any) => void;
    const row = { id: 's', name: 'sample', description: '说明', body: '原正文', scope: 'global', projectIds: [],
      sourceId: 'global', files: [], enabled: true, owner: 'workbase', version: 1 };
    const api = { call: () => new Promise(r => { resolve = r; }) };
    const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(3, api, 'skills', { skills: [row], sources: [], market: [], marketSources: [], summary: {} });
    h.render().find(n => n.type === 'button' && n.props.title === 'sample')!.props.onClick();
    h.render().find(n => n.type === 'button' && n.props.children?.includes?.('编辑技能'))!.props.onClick();
    if (changed) h.render().find(n => n.props['aria-label'] === '技能正文')!.props.onChange({ target: { value: '编辑草稿' } });
    resolve({ ...row, body: '迟到正文', version: 2 }); await flush();
    assert.match(h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.title, /编辑技能/);
    assert.equal(h.render().find(n => n.props['aria-label'] === '技能正文')!.props.value, changed ? '编辑草稿' : '原正文');
  }
});

test('C15：A切到B未读取分支时，工作树不携带A分支也不降级普通发送', async () => {
  const { snapshot, project } = fixture();
  snapshot.projects.push({ ...project, projectId: 'b', workspaceId: 'wb' });
  const memory = new UiMemory();
  Object.assign(memory.composer, { projectId: 'p', draft: '消息', preset: 'default', model: '["x","m"]', branch: 'only-a', worktree: true });
  const requests: any[] = [], writes: any[] = [];
  const api = { forgeAvailable: () => true, subscribe: () => () => {}, openSession() {},
    call(command: any) {
      if (command.op === 'launch-catalog') return Promise.resolve({ presets: [{ id: 'default' }], models: [{ id: 'm', provider: 'x' }], defaultModel: { provider: 'x', model: 'm' }, failures: [] });
      if (command.op === 'git-branches') return new Promise(resolve => requests.push({ command, resolve }));
      writes.push(command); return Promise.resolve({});
    } };
  const h = await harness('src/client/Composer.tsx', 'Composer', { snapshot, api, memory },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  requests[0].resolve({ git: true, current: 'only-a', branches: ['only-a'] }); await flush();
  h.render(); h.commitLayout();
  h.render().find(n => n.props.label === '会话项目')!.props.onChange('b');
  const send = () => h.render().find(n => n.props.id === 'composer-send')!;
  assert.equal(send().props.disabled, true, '切项目后首帧即禁止发送');
  send().props.onClick(); await flush();
  assert.equal(writes.length, 0);
  h.render(); h.commitLayout();
  assert.equal(h.render().find(n => n.type?.name === 'BranchBar')!.props.branches, null);
  requests[1].resolve({ git: true, current: 'main-b', branches: ['main-b'] }); await flush();
  h.render(); h.commitLayout();
  assert.equal(h.render().find(n => n.type?.name === 'BranchBar')!.props.branch, 'main-b');
  assert.equal(send().props.disabled, false);
  h.render().find(n => n.props.label === '会话项目')!.props.onChange('p');
  h.render(); h.commitLayout();
  assert.equal(send().props.disabled, true);
  requests[2].resolve({ git: false, current: '', branches: [] }); await flush();
  assert.equal(send().props.disabled, false, '所选项目确认非Git后允许普通会话');
  h.unmount();
});

test('C17：MCP两个表单组合Enter不写入，普通Enter仍提交', async () => {
  for (const source of [false, true]) {
    const calls: any[] = [], api = { call: async (command: any) => { calls.push(command); throw new Error('拒绝写入'); } };
    const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(3, api, 'mcp', { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} });
    if (source) {
      h.render().find(n => n.props.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
      h.render().find(n => n.props.label === '市场来源')!.props.onClick();
    } else h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
    const form = () => h.render().find(n => n.type === 'form')!;
    for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
      let prevented = false;
      form().props.onKeyDown?.({ key: 'Enter', nativeEvent, preventDefault() { prevented = true; } });
      if (!prevented) form().props.onSubmit({ preventDefault() {} });
      await flush();
      assert.equal(calls.length, 0);
      assert.equal(prevented, true);
    }
    let prevented = false;
    form().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() { prevented = true; } });
    if (!prevented) form().props.onSubmit({ preventDefault() {} });
    await flush(); assert.equal(calls.length, 1);
  }
});

test('C18：Modal组合Escape和229不关闭，普通Escape关闭', async () => {
  let closed = 0;
  const h = await harness('src/client/ui.tsx', 'Modal', { title: '编辑', onClose() { closed++; }, children: createElement('input') }, { portal: true });
  h.seedState(2, {});
  const dialog = h.render().find(n => n.type === 'dialog')!;
  dialog.ref.current = {};
  for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    dialog.props.onKeyDown({ key: 'Escape', nativeEvent, target: { closest: () => dialog.ref.current },
      preventDefault() { assert.fail('保留IME原生取消'); }, stopPropagation() {} });
    assert.equal(closed, 0);
  }
  dialog.props.onKeyDown({ key: 'Escape', nativeEvent: {}, target: { closest: () => dialog.ref.current }, preventDefault() {}, stopPropagation() {} });
  assert.equal(closed, 1);
});

test('C19：MCP写后新snapshot不被迟到的旧轮询覆盖', async () => {
  const snapshot = { connections: [], sources: [{ id: 's', name: '源', url: 'https://example.org', enabled: true }], foreign: [], capabilities: {}, defaults: {} };
  const reads: ((value: any) => void)[] = [];
  let poll!: () => void;
  const api = { call: (command: any) => command.method === 'snapshot' ? new Promise(r => reads.push(r)) : Promise.resolve({}) };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval(callback: () => void) { poll = callback; return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render(); h.commitLayout(); reads[0]!(snapshot); await flush();
  poll();
  h.render().find(n => n.props.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.render().find(n => n.props.label === '市场来源')!.props.onClick();
  const toggle = () => h.render().find(n => n.type?.name === 'Toggle')!;
  toggle().props.onChange(); await flush();
  reads[2]!({ ...snapshot, sources: [{ ...snapshot.sources[0], enabled: false }] }); await flush();
  assert.equal(toggle().props.checked, false);
  reads[1]!(snapshot); await flush();
  assert.equal(toggle().props.checked, false);
  h.unmount();
});

test('RSS添加和导入默认系统分组，编辑及未保存草稿保留用户分组', async () => {
  const remembered = { groupId: 'g', drafts: {}, importText: '', importGroup: 'g' };
  const props: any = { api: {}, snapshot: { groups: [{ id: 'g', name: '工程' }], feeds: [] },
    detail: { kind: 'create' }, remembered, busy: false, onMode() {}, onSave() {}, onCancel() {}, onRead() {}, onAction() {} };
  const groupValue = async (extra: any) => {
    const h = await harness('src/client/RssPanel.tsx', 'RssEditor', { ...props, ...extra });
    return h.render().find(n => n.props.label === (extra.detail?.kind === 'import' ? '导入默认分组' : '订阅分组'))!.props.value;
  };
  assert.equal(await groupValue({}), '');
  assert.equal(await groupValue({ detail: { kind: 'import' } }), '');
  assert.equal(await groupValue({ detail: { kind: 'edit', id: 'f' }, source: { id: 'f', groupId: 'g' } }), 'g');
  assert.equal(await groupValue({ remembered: { ...remembered, drafts: { create: { name: '草稿', url: '', groupId: 'g' } } } }), 'g');
  assert.equal(await groupValue({ detail: { kind: 'import' }, remembered: { ...remembered, importText: '<opml/>', importGroup: 'g' } }), 'g');
});

test('推荐订阅添加不沿用当前浏览分组，也不沿用上一推荐草稿', async () => {
  const api = {}, memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: 'g', search: '', scroll: 0 };
  const snapshot = { revision: 1, feeds: [], groups: [{ id: 'g', name: '工程' }], articles: [], refreshing: [], summary: {},
    recommendations: [{ id: 'a', name: '推荐甲', url: 'https://news.org/a', description: '', attribution: '' },
      { id: 'b', name: '推荐乙', url: 'https://news.org/b', description: '', attribution: '' }] };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, onClose() {}, notify() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  assert.ok(h.render().some(n => n.props.children === '推荐订阅'));
  h.render().find(n => n.props.value?.id === 'a')!.props.onAdd();
  let editor = h.render().find(n => n.type?.name === 'RssEditor')!;
  assert.equal(editor.props.remembered.drafts.create.groupId, '');
  editor.props.remembered.drafts.create.groupId = 'g';
  h.render().find(n => n.props.value?.id === 'b')!.props.onAdd();
  editor = h.render().find(n => n.type?.name === 'RssEditor')!;
  assert.equal(editor.props.remembered.drafts.create.groupId, '');
  assert.equal(editor.props.remembered.drafts.create.url, 'https://news.org/b');
});

test('推荐添加单栏，普通添加保留方式导航', async () => {
  const props = { api: {}, snapshot: { groups: [], feeds: [] }, remembered: { drafts: {}, importText: '', importGroup: '' },
    busy: false, onMode() {}, onSave() {}, onCancel() {}, onRead() {}, onAction() {} };
  for (const recommendation of [true, false]) {
    const h = await harness('src/client/RssPanel.tsx', 'RssEditor', { ...props, detail: { kind: 'create', recommendation } });
    const tree = h.render();
    assert.equal(tree.some(n => n.props?.className === 'integration-detail-nav'), !recommendation);
    assert.equal(tree.find(n => n.props?.className === 'integration-detail-layout').props['data-single'], recommendation ? 'true' : 'false');
    if (recommendation) assert.ok(!tree.some(n => n.props?.role === 'tabpanel'));
  }
});

test('添加订阅定位我的订阅并单源刷新，刷新失败仍保留新增来源', async () => {
  const calls: any[] = [], memory = new UiMemory();
  memory.extensions.rss = { tab: 'catalog', group: '*', search: '旧搜索', scroll: 90 };
  const feed = { id: 'new', name: '新增来源', url: 'https://news.org/feed', groupId: 'g', enabled: true };
  let snapshot = { revision: 1, feeds: [] as any[], groups: [{ id: 'g', name: '工程' }], articles: [], refreshing: [], summary: {},
    recommendations: [{ id: 'r', name: '旧搜索', url: feed.url, description: '', attribution: '' }] };
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'feed.create') { snapshot = { ...snapshot, feeds: [feed] }; return feed; }
    if (command.method === 'refresh') throw new Error('来源暂时不可用');
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, memory, recentDays: 7, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.props?.children === '推荐订阅' && n.props?.onClick)!.props.onClick();
  h.render().find(n => n.props?.value?.id === 'r')!.props.onAdd();
  await h.render().find(n => n.type?.name === 'RssEditor')!.props.onSave('feed.create', feed);
  await flush();
  const tree = h.render(), list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.ok(list);
  assert.equal(list.props.query.feedId, 'new');
  assert.equal(list.props.query.groupId, 'g');
  assert.equal(list.props.query.query, '');
  assert.equal(list.props.recentDays, undefined, '统计时间范围只作用于统计卡，不裁剪订阅列表');
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'));
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c => c.method === 'refresh').input)), { feedId: 'new' });
  assert.equal(list.props.snapshot.feeds[0].id, 'new');
});

test('编辑订阅保存后回到订阅列表，不进入该来源的文章详情', async () => {
  const feed = { id: 'f', name: '来源', url: 'https://test.invalid/rss', groupId: 'g', revision: 3, enabled: true };
  const snapshot = { revision: 1, feeds: [feed], groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], refreshing: [], summary: {}, recommendations: [] };
  const writes: any[] = [];
  const api = { call: async (command: any) => {
    if (command.method === 'feed.update') { writes.push(command.input); return { ...feed, name: command.input.name }; }
    return snapshot;
  } };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.type?.name === 'RssNavigation')!.props.onFeed('f');
  h.render().find(n => n.props?.label === '来源的订阅操作')!.props.items
    .find((item: any) => item.label === '编辑订阅').action();
  await h.render().find(n => n.type?.name === 'RssEditor')!.props.onSave('feed.update', { id: 'f', revision: 3, name: '新名字' });
  await flush();
  const tree = h.render();
  assert.equal(JSON.stringify(writes), JSON.stringify([{ id: 'f', revision: 3, name: '新名字' }]));
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'), '保存后关闭编辑面板');
  const list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.equal(list.props.query.feedId, '', '回到订阅列表而不是该来源的文章详情');
  assert.equal(tree.some(n => n.props?.children === '最近文章'), false, '不进入来源详情');
});

test('编辑订阅点取消同样回到订阅列表，不进入该来源的文章详情', async () => {
  const feed = { id: 'f', name: '来源', url: 'https://test.invalid/rss', groupId: 'g', revision: 3, enabled: true };
  const snapshot = { revision: 1, feeds: [feed], groups: [{ id: 'g', name: '工程', collapsed: false }], articles: [], refreshing: [], summary: {}, recommendations: [] };
  const api = { call: async () => snapshot };
  const h = await harness('src/client/RssPanel.tsx', 'RssPanel', { api, embedded: true, onClose() {} });
  h.seedPanelSnapshot(0, api, 'rss', snapshot);
  h.render().find(n => n.type?.name === 'RssNavigation')!.props.onFeed('f');
  h.render().find(n => n.props?.label === '来源的订阅操作')!.props.items
    .find((item: any) => item.label === '编辑订阅').action();
  h.render().find(n => n.type?.name === 'RssEditor')!.props.onCancel();
  await flush();
  const tree = h.render();
  assert.ok(!tree.some(n => n.type?.name === 'RssEditor'), '取消后关闭编辑面板');
  const list = tree.find(n => n.type?.name === 'RssArticleList')!;
  assert.equal(list.props.query.feedId, '', '取消也回到订阅列表');
  assert.equal(tree.some(n => n.props?.children === '最近文章'), false, '不进入来源详情');
});

test('市场卡片显示安装与真实连接状态，删除记录后恢复操作', async () => {
  const api = {};
  const skill = { id: 's', name: '技能', owner: 'workbase', enabled: true, effective: 'effective' };
  const skills = { skills: [skill], sources: [], marketSources: [], market: [{ id: 'market-s', name: '技能', description: '' }] };
  const sh = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], onClose() {} });
  sh.seedPanelSnapshot(3, api, 'skills', skills); sh.seedState(0, 'market');
  assert.ok(sh.render().some(n => n.type === 'button' && n.props.children === '已安装'));
  sh.seedPanelSnapshot(3, api, 'skills', { ...skills, skills: [{ ...skill, deletedAt: 1 }] });
  assert.ok(sh.render().some(n => n.type === 'button' && n.props.children === '安装'));
  const candidate = { id: 'market-m', name: '服务', config: { transport: 'http', url: 'https://example.org/mcp' } };
  const mh = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], onClose() {} });
  mh.seedState(0, 'catalog'); mh.seedState(10, [candidate]);
  for (const [state, label] of [['connected', '已连接'], ['connecting', '连接中'], ['error', '连接失败']]) {
    mh.seedPanelSnapshot(3, api, 'mcp', { connections: [{ id: 'm', name: '改名服务', transport: 'http', url: candidate.config.url, state }],
      sources: [], foreign: [], capabilities: {}, defaults: {} });
    assert.ok(mh.render().some(n => n.type === 'button' && n.props.children === label));
  }
  mh.seedPanelSnapshot(3, api, 'mcp', { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} });
  assert.ok(mh.render().some(n => n.type === 'button' && n.props.children === '连接'));
});

test('七类菜单包含诊断共用同一概览弹窗，详情挂起和保存状态传给外层', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
    kind: 'skills', api: { call: async () => ({}) }, snapshot, navigation: null,
    busy: false, refresh: async () => {}, navigate() {}, onReport() {},
    onClose() {}, notify() {},
  });
  const shell = () => h.render().find(n => n.props?.title === '工作台概览')!;
  const type = shell().type;
  for (const kind of ['skills', 'diagnostic', 'mcp', 'running', 'rss', 'pending', 'recent']) {
    h.props.kind = kind;
    assert.equal(shell().type, type);
    assert.equal(shell().key, null);
    const panel = h.render().find(n => n.props?.embedded)!;
    assert.ok(panel);
    if (kind === 'rss') assert.equal(panel.props.recentDays, snapshot.preferences.home.statDays);
    panel.props.onModalState({ busy: true, suspended: true });
    assert.equal(shell().props.busy, true);
    assert.equal(shell().props.suspended, true);
    panel.props.onModalState({ busy: false, suspended: false });
    assert.equal(shell().props.suspended, false);
  }
});

test('管理列表与添加详情复用外层，返回保留原列表元素，标题及关闭动作同步', async () => {
  const mainContent = createElement('div', { className: 'settings-layout' }, '列表');
  const detailContent = createElement('div', { className: 'settings-layout' }, '添加');
  let closed = 0;
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    main: createElement(Modal, { title: '工作台概览', onClose() {}, children: mainContent, drawer: true }),
    detail: null,
  });
  const shell = () => h.render().find(n => n.props?.title)!;
  const type = shell().type;
  h.commitLayout();
  let focused = 0;
  const origin = { isConnected: true, scrollTop: 120, scrollLeft: 8, focus() { focused++; } };
  const list = h.render().find(n => n.props?.className === 'settings-layout')!;
  list.props.onFocusCapture({ target: origin });
  list.props.onScrollCapture({ target: origin });
  h.props.detail = createElement(Modal, { title: '添加技能', onClose: () => closed++, children: detailContent, drawer: true });
  assert.equal(shell().type, type);
  assert.equal(shell().key, null);
  assert.equal(shell().props.title, '添加技能');
  assert.equal(shell().props.suspended, false);
  shell().props.onClose();
  assert.equal(closed, 1);
  const hidden = h.render().find(n => n.props?.hidden)!;
  assert.equal(hidden.props.children, '列表');
  assert.equal(hidden.props.style.display, 'none');
  h.commitLayout();
  origin.scrollTop = 0; origin.scrollLeft = 0;
  h.props.detail = null;
  assert.equal(shell().type, type);
  assert.equal(shell().props.title, '工作台概览');
  assert.equal(h.render().find(n => n.props?.className === 'settings-layout')?.props.hidden, false);
  h.commitLayout();
  assert.equal(origin.scrollTop, 120);
  assert.equal(origin.scrollLeft, 8);
  assert.equal(focused, 1, '返回列表恢复原入口焦点且不滚动页面');
});

test('概览外层采用二级页标题返回及关闭，保留唯一Modal', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
    kind: 'skills', snapshot, api: {}, onClose() {}, onReport() {}, navigate() {}, refresh() {}, notify() {},
  });
  const panel = h.render().find(n => n.props?.embedded)!;
  const close = () => {};
  panel.props.onModalState({ busy: true, suspended: false, presentation: { title: '添加技能', onClose: close, leading: '返回' } });
  const modal = h.render().find(n => n.props?.title === '添加技能');
  assert.ok(modal, '二级页标题同步到持续挂载的外层');
  assert.equal(modal.props.onClose, close);
  assert.equal(modal.props.leading, '返回');
  assert.equal(modal.props.busy, true);
});

test('规则详情原入口被筛掉时，返回聚焦规则搜索并保留列表滚动', async () => {
  let focused = 0;
  const search = { focus(options: any) { assert.equal(options.preventScroll, true); focused++; } };
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    main: createElement(Modal, { title: '设置', onClose() {}, children: createElement('form', { className: 'wb-settings' }) }),
    detail: null, fallbackFocus: '.rules-search input',
  });
  const list = h.render().find(n => n.type === 'form')!;
  list.ref.current = { querySelector(selector: string) { assert.equal(selector, '.rules-search input'); return search; } };
  const origin = { isConnected: true, focus() { assert.fail('已筛掉的行不应接收焦点'); } };
  const scroll = { isConnected: true, scrollTop: 220, scrollLeft: 0 };
  list.props.onFocusCapture({ target: origin });
  list.props.onScrollCapture({ target: scroll });
  h.props.detail = createElement(Modal, { title: '规则', onClose() {}, children: createElement('div') });
  h.render(); h.commitLayout();
  origin.isConnected = false; scroll.scrollTop = 0;
  h.props.detail = null;
  h.render(); h.commitLayout();
  assert.equal(focused, 1);
  assert.equal(scroll.scrollTop, 220);
});

test('设置外层接收规则标题样式和返回动作，切换内容不更换Modal', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: {}, memory: new UiMemory() });
  h.seedSnapshot(snapshot);
  h.render().find(n => n.props?.label === '工作台设置')!.props.onClick();
  const settings = () => h.render().find(n => n.type?.name === 'Settings')!;
  const shell = () => h.render().find(n => n.props?.drawer && n.props?.title)!;
  const type = shell().type;
  let returned = 0;
  const onClose = () => returned++, leading = createElement('button', { onClick: onClose });
  assert.equal(settings().props.embedded, true);
  settings().props.onModalState({ busy: false, suspended: false,
    presentation: { title: '规则详情', className: 'rules-detail-dialog', leading, onClose } });
  assert.equal(shell().type, type);
  assert.equal(shell().key, null);
  assert.equal(shell().props.title, '规则详情');
  assert.equal(shell().props.className, 'rules-detail-dialog');
  assert.equal(shell().props.leading, leading);
  shell().props.onClose();
  assert.equal(returned, 1);
  settings().props.onModalState({ busy: false, suspended: false,
    presentation: { title: '工作台设置', onClose() {} } });
  assert.equal(shell().type, type);
  assert.equal(shell().props.className, undefined);
  assert.equal(shell().props.leading, undefined);
});

test('嵌入二级页不产生回传循环，同标题更新后关闭及返回使用最新动作', async () => {
  const states: any[] = [], calls: string[] = [];
  const report = (state: any) => states.push(state);
  const h = await harness('src/client/ui.tsx', 'ModalFlow', {
    embedded: true, onModalState: report,
    main: createElement(Modal, { title: '概览', onClose() {}, children: createElement('div') }),
    detail: createElement(Modal, { title: '订阅', onClose: () => calls.push('旧关闭'), leading: createElement('button', { onClick: () => calls.push('旧返回') }), children: createElement('div') }),
  });
  h.render(); h.commitLayout();
  assert.equal(states.length, 1);
  const presentation = states[0].presentation;
  h.props.detail = createElement(Modal, { title: '订阅', onClose: () => calls.push('新关闭'), leading: createElement('button', { onClick: () => calls.push('新返回') }), children: createElement('div') });
  h.render(); h.commitLayout();
  assert.equal(states.length, 1, '普通重渲染不会向父组件反复setState');
  presentation.onClose();
  presentation.leading.props.onClick({});
  assert.deepEqual(calls, ['新关闭', '新返回']);
  h.props.detail = null;
  h.render(); h.commitLayout();
  assert.equal(states.at(-1).presentation.title, '概览');
  assert.equal(states.at(-1).suspended, false);
});

test('技能连接器 RSS添加入口及返回均使用ModalFlow，列表一直保留', async () => {
  const cases = [
    { component: 'SkillsPanel', key: 'skills', index: 3, label: '添加技能', snapshot: { revision: 1, skills: [], sources: [], market: [], marketSources: [], summary: {}, disabledDirectory: '', stagingPath: '' } },
    { component: 'McpPanel', key: 'mcp', index: 3, label: '添加连接', snapshot: { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} } },
    { component: 'RssPanel', key: 'rss', index: 0, label: '添加订阅', snapshot: { revision: 1, articles: [], groups: [], feeds: [], recommendations: [], refreshing: [], summary: {} } },
  ];
  for (const item of cases) {
    const api = {}, h = await harness(`src/client/${item.component}.tsx`, item.component, { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(item.index, api, item.key, item.snapshot);
    const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
    const main = () => nodes(flow().props.main);
    const button = main().find(n => n.type === 'button' && (n.props.children === item.label || n.props.children?.includes?.(item.label)))!;
    assert.ok(button, item.component);
    const mainType = flow().props.main.type;
    button.props.onClick();
    assert.equal(flow().props.embedded, true);
    assert.equal(flow().props.main.type, mainType);
    assert.ok(flow().props.detail, `${item.component}以内容描述接入详情，不挂载独立Modal`);
    assert.equal(flow().props.detail.props.title, item.label);
    flow().props.detail.props.onClose();
    assert.ok(!flow().props.detail, `${item.component}返回原列表`);
    assert.equal(flow().props.main.type, mainType);
  }
});

test('三个管理页设置直达对应扩展子页，共用外壳并在返回时执行关闭保护', async () => {
  const { snapshot } = fixture();
  for (const kind of ['skills', 'mcp', 'rss'] as const) {
    let resets = 0, allowed = false;
    const h = await harness('src/client/Workbase.tsx', 'WorkbaseOverview', {
      kind, api: {}, snapshot, busy: false, onReport() {}, refresh() {}, navigate() {}, notify() {}, onClose() {},
      settings: { preview() {}, save: async () => true, resetPreview() { resets++; } },
    });
    const before = h.render(), panel = before.find(n => n.type?.name === { skills: 'SkillsPanel', mcp: 'McpPanel', rss: 'RssPanel' }[kind])!;
    const shell = before.find(n => n.type?.name === 'Modal')!;
    panel.props.onSettings();
    const settings = h.render().find(n => n.type?.name === 'Settings')!;
    assert.equal(settings.props.initialExtension, kind);
    assert.equal(settings.props.embedded, true);
    assert.equal(h.render().filter(n => n.type?.name === 'Modal').length, 1);
    assert.equal(h.render().find(n => n.type?.name === 'Modal')!.type, shell.type);
    assert.equal(h.render().find(n => n.type?.name === 'Modal')!.props.className, '', '设置采用普通设置滚动区域，避免继承概览的overflow:hidden');
    assert.ok(h.render().find(n => n.type === 'div' && n.props.hidden === true));
    settings.props.registerCloseGuard(async () => allowed);
    settings.props.onClose(); await flush();
    assert.ok(h.render().find(n => n.type?.name === 'Settings'));
    allowed = true;
    settings.props.onClose(); await flush();
    assert.ok(!h.render().find(n => n.type?.name === 'Settings'));
    assert.equal(resets, 1);
    assert.equal(h.render().find(n => n.type === panel.type)!.props.api, panel.props.api);
  }
});

test('技能来源仅在存在旧版停用安装时显示目录入口', async () => {
  const api = {}, h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', {
    api, projects: [], embedded: true, onClose() {},
  });
  const snapshot = { revision: 1, skills: [], sources: [], market: [], marketSources: [], summary: {}, stagingPath: '/legacy', legacyStagedCount: 0 };
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.id === 'skills-tab-sources')!.props.onClick();
  const directory = () => h.render().find(n => n.type === 'button' && n.props.children === '打开目录');
  assert.ok(!directory());
  h.seedPanelSnapshot(3, api, 'skills', { ...snapshot, legacyStagedCount: 1 });
  assert.ok(directory());
  h.seedPanelSnapshot(3, api, 'skills', { ...snapshot, legacyStagedCount: 0 });
  assert.ok(!directory());
});

test('扩展设置跨一级分类保留当前子页与未保存配置', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, initialExtension: 'rss', busy: false, preview() {}, save: async () => true, onClose() {}, pickDirectory: async () => null,
  });
  const extension = () => h.render().find(n => n.type?.name === 'ExtensionSettings')!;
  extension().props.onChange({ ...extension().props.value, rss: { refreshMinutes: 15 } });
  extension().props.onTabChange('mcp');
  h.render().find(n => n.props?.id === 'wb-settings-tab-general')!.props.onClick();
  assert.ok(!extension());
  h.render().find(n => n.props?.id === 'wb-settings-tab-extensions')!.props.onClick();
  assert.equal(extension().props.tab, 'mcp');
  assert.equal(extension().props.value.rss.refreshMinutes, 15);
});

test('技能创建拦截非法名称并明确提示，改成合法名称后按原范围提交', async () => {
  const { project } = fixture();
  const calls: any[] = [];
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const api = { call: async (command: any) => {
    calls.push(command);
    return command.method === 'save' ? { message: '已保存', effective: 'effective' } : snapshot;
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [project], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  const field = (label: string) => h.render().find(n => n.props?.['aria-label'] === label && ['input', 'textarea'].includes(n.type))!;
  const change = (label: string, value: string) => field(label).props.onChange({ target: { value } });
  const scope = () => h.render().find(n => n.type?.name === 'SkillScopePicker')!;
  const button = () => h.render().find(n => n.type === 'button' && n.props.className === 'primary' && n.props.children === '创建技能')!;
  change('简短说明', '测试技能'); change('技能正文', '# 正文');
  scope().props.onChange(['p']);
  let focused = 0;
  for (const name of ['../test', 'a/b', 'a\\b', 'test:', 'a\u0000b', 'con', 'test.']) {
    change('技能名称', name);
    assert.equal(button().props.disabled, true);
    assert.equal(field('技能名称').props['aria-invalid'], true);
    const help = h.render().find(n => n.props?.id === field('技能名称').props['aria-describedby'])!;
    assert.equal(help.props.role, 'alert');
    assert.match(help.props.children, /路径分隔符、控制字符或系统保留名称/);
    field('技能名称').ref.current = { focus() { focused++; } };
    h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
    await flush();
    assert.equal(calls.length, 0, 'Enter提交也不能将非法名称发给后端');
  }
  assert.equal(focused, 7);
  change('技能名称', '团队 Code Review');
  assert.equal(button().props.disabled, false);
  assert.equal(field('技能名称').props['aria-invalid'], undefined);
  button().props.onClick(); await flush();
  const command = calls.find(command => command.method === 'save');
  assert.ok(command);
  assert.equal(command.input.name, '团队 Code Review');
  assert.equal(command.input.scope, 'project');
  assert.deepEqual(Array.from(command.input.projectIds), ['p']);
  assert.equal(command.input.sourceId, 'project');
});

test('市场技能等待真实详情，加载后按市场身份提交并保留项目选择', async () => {
  const { project } = fixture(), calls: any[] = [];
  const candidate = { id: 'candidate', marketSourceId: 'market', name: '目录名', description: '摘要', body: '',
    catalog: { kind: 'skillsh', source: 'owner/repo', skillId: 'test-skill' } };
  const snapshot = { skills: [], sources: [], market: [candidate], marketSources: [], summary: {} };
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'market.detail') return pending;
    if (command.method === 'market.install') {
      const skill = { ...command.input, id: 'installed', owner: 'workbase', enabled: true, effective: 'effective' };
      Object.assign(snapshot, { skills: [skill] });
      return { skill, saved: true, message: '已保存', effective: 'effective' };
    }
    return snapshot;
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [project], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能市场')!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '安装')!.props.onClick();
  const button = () => h.render().find(n => n.type === 'button' && n.props.children === '添加技能' && n.props.onClick)!;
  const field = (label: string) => h.render().find(n => n.props?.['aria-label'] === label && ['input', 'textarea'].includes(n.type))!;
  assert.equal(button().props.disabled, true);
  assert.equal(field('技能名称').props['aria-invalid'], undefined);
  assert.ok(!h.render().some(n => n.props?.role === 'alert'), '首次打开和加载期间不显示空错误或名称红字');
  assert.ok(h.render().some(n => n.type === 'form' && n.props.className === 'skill-market-form'));
  assert.equal(calls[0]?.method, 'market.detail');
  resolve({ ...candidate, name: '代码审查', description: '完整说明', body: '# 真实正文', files: ['SKILL.md', 'help.txt'] });
  await flush();
  assert.equal(field('技能名称').props.value, '代码审查');
  assert.equal(field('技能正文').props.value, '# 真实正文');
  h.render().find(n => n.type?.name === 'SkillScopePicker')!.props.onChange(['p']);
  button().props.onClick(); await flush();
  const installed = calls.find(c => c.method === 'market.install');
  assert.equal(installed.input.marketId, candidate.id);
  assert.equal(installed.input.name, '代码审查');
  assert.deepEqual(Array.from(installed.input.projectIds), ['p']);
  assert.ok(h.render().some(n => n.type === 'button' && n.props.children === '已安装'), '名称与目录摘要不同仍匹配安装回执');
  Object.assign(snapshot, { skills: [] });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  assert.ok(h.render().some(n => n.type === 'button' && n.props.children === '安装'));
});

test('市场技能详情返回后，迟到响应不覆盖新的创建草稿', async () => {
  const candidate = { id: 'candidate', marketSourceId: 'market', name: '目录名', description: '摘要', body: '' };
  const snapshot = { skills: [], sources: [], market: [candidate], marketSources: [], summary: {} };
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  const api = { call: async (command: any) => command.method === 'market.detail' ? pending : snapshot };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能市场')!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '安装')!.props.onClick();
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  resolve({ ...candidate, name: 'late-skill', body: '迟到正文' }); await flush();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '技能名称')!.props.value, '');
});

test('离开仍在搜索的技能市场后，目录来源的刷新可操作', async () => {
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const api = {}, h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.seedState(25, true);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '技能来源')!.props.onClick();
  const refresh = h.render().find(n => n.type?.name === 'IconButton' && n.props.label === '重新扫描')!;
  assert.equal(refresh.props.disabled, false);
});

test('连接器市场替代旧来源页签，详情保留添加且保存失败保留草稿', async () => {
  let denied = true;
  const source = { id: 'source', name: '自定义目录', url: 'https://example.org/mcp', enabled: true };
  let snapshot = { connections: [], sources: [source], foreign: [], capabilities: {}, defaults: {} };
  const calls: any[] = [];
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'sourceSave') {
      if (denied) throw new Error('拒绝写入');
      snapshot = { ...snapshot, sources: [...snapshot.sources, { ...command.input, id: 'new' }] };
    }
    return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'marketSources', search: '保留搜索' } }, save() {} } });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  let tree = h.render();
  assert.deepEqual(tree.filter(n => n.props?.role === 'tab').map(n => n.props.children), ['我的连接', '连接器市场']);
  assert.equal(tree.find(n => n.props?.role === 'tab' && n.props.children === '连接器市场').props['aria-selected'], true);
  assert.equal(tree.find(n => n.props?.['aria-label'] === '搜索连接器市场').props.value, '保留搜索');
  for (const label of ['市场来源', '加载市场'])
    assert.equal(tree.find(n => n.props?.label === label).props.outlined, true);
  tree.find(n => n.props?.label === '市场来源').props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.type === 'section' && n.props?.['aria-label'] === '市场来源'));
  const sourcesDetail = tree.find(n => n.type?.name === 'ModalFlow').props.detail;
  assert.equal(sourcesDetail.props.title, '市场来源');
  assert.ok(tree.some(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form'));
  const addSource = tree.find(n => n.type === 'button' && n.props.form === 'integration-mcp-source-form');
  assert.ok(addSource, '底部按钮关联来源表单，仍支持原生提交');
  assert.equal(addSource.props.disabled, true);
  assert.ok(!tree.some(n => typeof n.props?.children === 'string' && n.props.children.startsWith('支持官方连接器注册表')));
  tree.find(n => n.props?.['aria-label'] === '来源名称').props.onChange({ target: { value: '新目录' } });
  tree.find(n => n.props?.['aria-label'] === '目录地址').props.onChange({ target: { value: 'https://example.org/new' } });
  h.render().find(n => n.type?.name === 'Menu' && n.props.label === '来源操作').props.items[0].action();
  h.render().find(n => n.type?.name === 'ModalFlow').props.detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称').props.value, '新目录', '取消移除不覆盖添加草稿');
  h.render().find(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form').props.onSubmit({ preventDefault() {} });
  await flush();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称').props.value, '新目录');
  denied = false;
  h.render().find(n => n.type === 'form' && n.props.id === 'integration-mcp-source-form').props.onSubmit({ preventDefault() {} });
  await flush();
  tree = h.render();
  assert.equal(calls.filter(c => c.method === 'sourceSave').length, 2);
  assert.equal(calls.find(c => c.method === 'sourceSave').input.id, undefined, '添加不复用被移除来源的身份');
  assert.ok(tree.some(n => n.type === 'section' && n.props?.['aria-label'] === '市场来源'));
  assert.ok(tree.some(n => n.props?.title === '新目录'));
  assert.equal(tree.find(n => n.type?.name === 'ModalFlow').props.detail.props.title, '市场来源');
  assert.equal(tree.find(n => n.props?.['aria-label'] === '来源名称').props.value, '');
  assert.equal(tree.find(n => n.props?.['aria-label'] === '目录地址').props.value, '');
  tree.find(n => n.type?.name === 'ModalFlow').props.detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '搜索连接器市场').props.value, '保留搜索');
});

test('连接器市场失败回执显示来源和原因，保留上次成功目录的连接入口', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const snapshot = { connections: [], sources: [
    { id: 'community', name: '社区目录', url: 'https://example.org/catalog', enabled: true },
  ], foreign: [], capabilities: {}, defaults: {} };
  const candidate = { id: 'docs', sourceId: 'community', name: '文档服务', description: '检索文档',
    config: { transport: 'http', url: 'https://example.org/mcp' } };
  const api = { call: async (command: any) => command.method === 'market' ? {
    candidates: [candidate], errors: [{ sourceId: 'community', reason: '市场目录 HTTP 503', cached: true,
      message: '市场刷新失败：市场目录 HTTP 503；当前显示上次成功加载的目录。' }],
  } : snapshot };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'catalog' } }, save() {} } }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render(); h.commitLayout();
  for (const [id, callback] of timers) { timers.delete(id); callback(); }
  await flush();
  const tree = h.render();
  assert.ok(tree.some(n => n.type === 'button' && n.props.children === '文档服务'));
  assert.ok(tree.some(n => n.type === 'button' && n.props.children === '连接'));
  const status = tree.find(n => n.props.role === 'status' && n.props.className === 'integration-help')!;
  assert.match(status.props.children, /社区目录/);
  assert.match(status.props.children, /HTTP 503/);
  assert.match(status.props.children, /上次成功加载/);
  assert.equal(tree.find(n => n.props.label === '加载市场')!.props.disabled, false);
  h.unmount();
});

test('连接器市场先显示本地目录再后台更新，迟到本地读取不能覆盖新目录', async () => {
  const timers = new Map<number, () => void>();
  let timerId = 0, localCalls = 0, remoteCalls = 0;
  let resolveRemote!: (value: unknown) => void, resolveLocal!: (value: unknown) => void;
  const snapshot = { connections: [], sources: [
    { id: 'community', name: '社区目录', url: 'https://example.org/catalog', enabled: true },
  ], foreign: [], capabilities: {}, defaults: {} };
  const result = (name: string) => ({ candidates: [{ id: name, sourceId: 'community', name, description: '',
    config: { transport: 'http', url: 'https://example.org/mcp' } }], errors: [] });
  const api = { call: async (command: any) => {
    if (command.method === 'market.cached') return ++localCalls === 1 ? result('本地目录')
      : new Promise(resolve => { resolveLocal = resolve; });
    if (command.method === 'market') return ++remoteCalls === 1
      ? new Promise(resolve => { resolveRemote = resolve; }) : result('最新目录');
    return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    memory: { extensions: { mcp: { tab: 'catalog' } }, save() {} } }, {
    effects: true, setInterval() { return 1; }, clearInterval() {},
    setTimeout(callback: () => void) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  const has = (name: string) => h.render().some(n => n.type === 'button' && n.props.children === name);
  const tick = () => { for (const [id, callback] of timers) { timers.delete(id); callback(); } };
  h.render(); h.commitLayout(); await flush();
  assert.equal(remoteCalls, 0);
  assert.equal(has('本地目录'), true, '远端还未开始或返回时本地卡片已经可读');
  tick(); await flush();
  assert.equal(has('本地目录'), true, '后台请求过程中保留本地卡片');
  resolveRemote(result('在线目录')); await flush();
  assert.equal(has('在线目录'), true);
  h.render().find(n => n.props.label === '加载市场')!.props.onClick();
  h.render(); h.commitLayout(); tick(); await flush();
  assert.equal(has('最新目录'), true);
  resolveLocal(result('迟到旧目录')); await flush();
  assert.equal(has('最新目录'), true);
  assert.equal(has('迟到旧目录'), false);
  h.unmount();
});

test('连接器来源保存失败内联在表单错误区并保留草稿，成功后刷新失败走 Toast 回执', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const messages: [string, string][] = [], calls: any[] = [];
  let committed = false;
  const api = { call: async (command: any) => {
    calls.push(command);
    if (command.method === 'sourceSave') {
      if (!committed) throw new Error('拒绝写入');
      return {};
    }
    throw new Error('读取失败');
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {},
    notify: (message: string, tone: string) => messages.push([message, tone]) });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.render().find(n => n.props?.label === '市场来源')!.props.onClick();
  for (const [label, value] of [['来源名称', '新目录'], ['目录地址', 'https://example.org/catalog']])
    h.render().find(n => n.props?.['aria-label'] === label)!.props.onChange({ target: { value } });
  const submit = async () => {
    h.render().find(n => n.props?.id === 'integration-mcp-source-form')!.props.onSubmit({ preventDefault() {} });
    await flush();
  };
  await submit();
  assert.deepEqual(messages, []);
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
  assert.equal(h.render().find(n => n.props?.['aria-label'] === '来源名称')!.props.value, '新目录');
  committed = true; await submit();
  assert.deepEqual(messages, [['市场来源已保存', 'success'], ['操作已完成，但刷新失败：读取失败', 'info']]);
  assert.equal(calls.filter(c => c.method === 'sourceSave').length, 2);
  assert.ok(!h.render().some(n => n.props?.role === 'alert'));
});

test('技能保存失败内联在表单错误区并保留草稿，名称校验仍在字段位置', async () => {
  const snapshot = { skills: [], sources: [], market: [], marketSources: [], summary: {} };
  const messages: [string, string][] = [];
  const api = { call: async (command: any) => {
    if (command.op === 'snapshot') return { preferences: initialState().preferences };
    if (command.method === 'snapshot' || command.method === 'scan') return snapshot;
    throw new Error('拒绝保存');
  } };
  const h = await harness('src/client/SkillsPanel.tsx', 'SkillsPanel', { api, projects: [], embedded: true, onClose() {},
    notify: (message: string, tone: string) => messages.push([message, tone]) }, { effects: true });
  h.seedPanelSnapshot(3, api, 'skills', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加技能'))!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  const name = () => h.render().find(n => n.type === 'input' && n.props?.['aria-label'] === '技能名称')!;
  name().props.onChange({ target: { value: '团队审查' } });
  h.render().find(n => n.type === 'button' && n.props.className === 'primary' && n.props.children === '创建技能')!.props.onClick();
  await flush();
  assert.deepEqual(messages, []);
  assert.equal(name().props.value, '团队审查');
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝保存')));
  name().props.onChange({ target: { value: '../非法名称' } });
  assert.equal(name().props['aria-invalid'], true);
  h.unmount();
});

test('选择另一连接器市场候选时使用其配置，不被之前的创建草稿覆盖', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = {}, h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.onChange({ target: { value: '原草稿' } });
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '新服务', description: '说明', config: { transport: 'http', url: 'https://example.org/new' } }]);
  h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '新服务');
});

test('连接器市场候选按官方字段预填环境变量并提交官方草稿，草稿按候选隔离', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} }, calls: any[] = [];
  const api = { call: async (command: any) => {
    calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot;
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '地图', description: '摘要', config: { transport: 'stdio', auth: 'none', command: 'npx',
    env: { MAP_KEY: '', SEARCH_KEY: '', REGION: '' } }, metadata: { description: '完整说明', vendor: '地图平台' } }]);
  const add = () => h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  add();
  let tree = h.render();
  assert.ok(!tree.some(n => n.props?.className === 'integration-detail-nav'));
  assert.ok(tree.some(n => n.props?.className === 'integration-reading integration-description' && n.props.children === '完整说明'));
  assert.ok(tree.some(n => n.props?.['data-single'] === true));
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '地图');
  assert.equal(h.render().find(n => n.type === 'input' && n.props['aria-label'] === '启动命令')!.props.value, 'npx');
  const values = () => h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值');
  assert.deepEqual(values().map(n => n.props.value), ['', '', '']);
  values()[0]!.props.onChange({ target: { value: 'test-key' } });
  const submit = () => h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.equal(saved.input.draft.name, '地图');
  assert.deepEqual(structuredClone(saved.input.draft.env), [
    { key: 'MAP_KEY', value: 'test-key', secret: false },
    { key: 'SEARCH_KEY', value: '', secret: false },
    { key: 'REGION', value: '', secret: false },
  ]);
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  add();
  assert.equal(h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值')[0]!.props.value, 'test-key');
  h.render().find(n => n.type?.name === 'ModalFlow')!.props.detail.props.onClose();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  tree = h.render();
  assert.ok(tree.some(n => n.props?.className === 'integration-detail-nav'));
  assert.equal(tree.find(n => n.type === 'input' && n.props['aria-label'] === '名称')!.props.value, '');
});

test('连接器市场候选的请求头行按官方字段提交，可逐行标记密钥', async () => {
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} }, calls: any[] = [];
  const api = { call: async (command: any) => { calls.push(command); throw new Error('拒绝写入'); } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.props?.role === 'tab' && n.props.children === '连接器市场')!.props.onClick();
  h.seedState(10, [{ name: '数据服务', description: '摘要', config: { transport: 'http', auth: 'api-key', keyHeader: 'X-Client-Secret',
    url: 'https://example.org/mcp', headers: { 'X-Client-Id': '', 'X-Client-Secret': '' } } }]);
  h.render().find(n => n.type === 'button' && n.props.children === '连接')!.props.onClick();
  assert.ok(!h.render().some(n => n.type === 'input' && n.props?.['aria-label'] === '密钥（留空保留）'));
  assert.ok(!h.render().some(n => n.type === 'textarea'));
  const values = () => h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '值');
  assert.equal(values().length, 2);
  values()[0]!.props.onChange({ target: { value: 'test-id' } });
  values()[1]!.props.onChange({ target: { value: 'test-secret' } });
  h.render().filter(n => n.type === 'input' && n.props.type === 'checkbox')[1]!.props.onChange({ target: { checked: true } });
  h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} }); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.deepEqual(structuredClone(saved.input.draft.headers), [
    { key: 'X-Client-Id', value: 'test-id', secret: false },
    { key: 'X-Client-Secret', value: 'test-secret', secret: true },
  ]);
  assert.equal(saved.input.draft.auth, 'token');
});

test('技能详情编辑、连接器详情授权与RSS阅读返回保留同一管理流程', async () => {
  const skill = { id: 's', name: 'sample', description: '示例', body: '# 内容', scope: 'global', projectIds: [],
    sourceId: 'global', files: [], installations: [], enabled: true, owner: 'workbase', version: 1 };
  const connection = { id: 'c', name: '连接', tools: [], credentialRefs: [], projectIds: [], scope: 'global', enabled: true, state: 'connected', auth: 'oauth' };
  const article = { id: 'a', feedId: 'f', title: '文章', body: '', summary: '', sequence: 1 };
  const cases = [
    { component: 'SkillsPanel', key: 'skills', index: 3, title: 'sample', edit: '编辑技能', snapshot: { skills: [skill], sources: [], market: [], marketSources: [], summary: {} } },
    { component: 'McpPanel', key: 'mcp', index: 3, title: '连接', edit: '编辑配置', snapshot: { connections: [connection], sources: [], foreign: [], capabilities: {}, defaults: {} } },
    { component: 'RssPanel', key: 'rss', index: 0, title: '文章', edit: '', snapshot: { articles: [article], feeds: [{ id: 'f', name: '订阅', groupId: '', enabled: true }], groups: [], recommendations: [], refreshing: [], summary: {} } },
  ];
  for (const item of cases) {
    const api = {}, h = await harness(`src/client/${item.component}.tsx`, item.component, { api, projects: [], embedded: true, onClose() {} });
    h.seedPanelSnapshot(item.index, api, item.key, item.snapshot);
    const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
    const flowType = flow().type;
    if (item.key === 'rss') nodes(flow().props.main).find(n => n.props?.onRead)!.props.onRead(article);
    else nodes(flow().props.main).find(n => n.props?.title === item.title && n.type === 'button')!.props.onClick();
    assert.equal(flow().type, flowType);
    assert.ok(flow().props.detail);
    if (item.edit) {
      const edit = nodes(flow().props.detail).find(n => n.type === 'button' && (n.props.children === item.edit || n.props.children?.includes?.(item.edit)))!;
      edit.props.onClick();
      assert.equal(flow().type, flowType);
      assert.match(flow().props.detail.props.title, /编辑/);
      flow().props.detail.props.leading.props.onClick();
      assert.ok(flow().props.detail, '编辑返回详情');
      assert.doesNotMatch(flow().props.detail.props.title, /编辑/);
      if (item.key === 'mcp') {
        nodes(flow().props.detail).find(n => n.type === 'button' && n.props.children === '授权管理')!.props.onClick();
        assert.equal(flow().type, flowType);
        assert.ok(nodes(flow().props.detail).some(n => n.props?.children === '开始授权'));
      }
    } else assert.equal(flow().props.detail.props.title, '文章');
    flow().props.detail.props.onClose();
    assert.ok(!flow().props.detail, '详情关闭返回原列表');
    assert.equal(flow().type, flowType);
  }
});

test('首页入口和跨核心扩展导航始终持有同一个概览组件', async () => {
  const { snapshot } = fixture();
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: {}, memory: new UiMemory() });
  h.seedSnapshot(snapshot);
  const home = () => h.render().find(n => n.type?.name === 'Home')!;
  home().props.openOverview('skills');
  const overview = () => h.render().find(n => n.type?.name === 'WorkbaseOverview')!;
  const type = overview().type;
  for (const tab of ['diagnostic', 'mcp', 'running', 'rss', 'pending', 'recent']) {
    overview().props.navigation.props.onChange(tab);
    assert.equal(overview().type, type);
    assert.equal(overview().key, null);
    assert.equal(overview().props.kind, tab);
    assert.ok(home(), '导航不卸载首页');
  }
  overview().props.onClose();
  assert.equal(overview(), undefined);
});

test('待办概览详情挂起外层，返回保留列表，诊断跳转关闭概览', async () => {
  const { snapshot, project } = fixture();
  const todo = { id: 't', projectId: 'p', title: '待办', note: '', done: false, creator: 'user',
    createdAt: 1, updatedAt: 1, version: 1 };
  project.todos = [todo as any];
  const opened: string[] = [];
  let closed = 0;
  const h = await harness('src/client/Home.tsx', 'StatsOverview', {
    stat: 'pending', snapshot, api: {}, busy: false, embedded: true,
    refresh: async () => {}, navigate: (id: string) => opened.push(id), onReport() {},
    onClose: () => closed++,
  });
  const panel = () => h.render().find(n => n.props?.entries)!;
  panel().props.entries[0].open();
  assert.equal(h.render().find(n => n.props?.embedded)?.props.suspended, true);
  const detail = h.render().find(n => n.props?.initial?.id === todo.id)!;
  assert.equal(detail.props.project, project);
  detail.props.onClose();
  assert.equal(h.render().find(n => n.props?.embedded)?.props.suspended, false);
  assert.equal(panel().props.entries[0].id, 't');
  h.props.stat = 'diagnostic';
  h.render().find(n => n.props?.openProject)!.props.openProject('p');
  assert.deepEqual(opened, ['p']);
  assert.equal(closed, 1);
});

test('概览运行中、近期会话与待办共用标题加说明页头，右侧列表不重复标题', async () => {
  const { snapshot } = fixture();
  const diagnosis = { checkedAt: 0, checks: [], issues: [], repair: { cache: false, orphan: false } };
  const h = await harness('src/client/Home.tsx', 'StatsOverview', {
    stat: 'running', snapshot, api: {}, busy: false, refresh: async () => {}, navigate() {},
    diagnosis, onReport() {}, onClose() {},
  });
  const heading = () => h.render().find(n => n.props?.className === 'stats-page-heading')!;
  const description = () => h.render().find(n => String(n.props?.className ?? '').includes('stats-page-description'))!;
  const expected = {
    running: ['运行中', /^当前正在运行的会话。$/],
    recent: ['近期会话', /^最近 \d+ 天更新的未归档会话。$/],
    pending: ['项目待办', /^尚未完成的待办，含手动创建与 Agent 创建。$/],
  } as const;
  for (const [stat, [title, text]] of Object.entries(expected)) {
    h.props.stat = stat; h.render();
    assert.equal(heading().props.children, title, stat);
    assert.match(description().props.children, text, stat);
    assert.equal(h.render().filter(n => n.props?.className === 'stats-page-heading').length, 1, stat);
    for (const label of ['运行中会话', '待办列表'])
      assert.equal(h.render().some(n => n.props?.children === label), false, `${stat}: ${label}`);
  }
});

test('管理快照跨卸载复用，同模块不同连接及同连接不同模块保持隔离', async () => {
  const h = await harness('src/client/ui.tsx', 'usePanelSnapshot', {});
  const api = {}, otherApi = {}, snapshot = { revision: 7, records: ['已加载'] };
  const [empty, save] = h.invoke(api, 'skills');
  assert.equal(empty, undefined);
  save(snapshot);
  h.remount();
  assert.equal(h.invoke(api, 'skills')[0], snapshot);
  h.remount();
  assert.equal(h.invoke(api, 'mcp')[0], undefined);
  h.remount();
  assert.equal(h.invoke(otherApi, 'skills')[0], undefined);
  h.remount();
  assert.equal(h.invoke(api, 'skills')[0], snapshot);
});

test('规则跨页保留草稿并独立自动保存，无效规则不混入设置提交', async () => {
  const { snapshot } = fixture(), calls: any[] = [], rulesCalls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return false; },
    call: async (command: any) => { rulesCalls.push(command); }, onClose() {}, pickDirectory: async () => null });
  const rules = defaultProjectRules();
  rules.global = { enabled: true, content: '# 全局' };
  rules.projects = [{ id: 'r1', name: '约定', enabled: true, projectIds: ['p'], content: '**项目**' }];
  const editor = () => h.render().find(n => n.props?.scope === 'global' && n.props?.value?.global)!;
  editor().props.onChange(rules);
  h.render().find(n => n.props?.id === 'wb-settings-tab-appearance')!.props.onClick();
  assert.equal(editor().props.value.projects[0].content, '**项目**');
  const submit = async () => { h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} }); await flush(); };
  await submit();
  assert.deepEqual(JSON.parse(JSON.stringify(rulesCalls[0].rules)), rules);
  assert.deepEqual(JSON.parse(JSON.stringify(rulesCalls[0].expectedRules)), defaultProjectRules());
  assert.equal(calls[0].options.rules, undefined);
  assert.deepEqual(snapshot.preferences.rules, defaultProjectRules());
  const invalid = structuredClone(rules); invalid.global.content = '';
  editor().props.onChange(invalid);
  await submit(); assert.equal(calls.length, 2);
  assert.equal(rulesCalls.length, 1);
  invalid.global.enabled = false;
  editor().props.onChange(invalid);
  await submit(); assert.equal(calls.length, 3);
  assert.equal(rulesCalls.length, 2);
});

test('项目规则列表的添加及详情请求交给设置外层，不建立独立Modal', async () => {
  const value = { ...defaultProjectRules(), projects: [{ id: 'r', name: '规则', enabled: false, projectIds: [], content: '' }] };
  const selected: string[] = [], changed: any[] = [];
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'ProjectRulesSettings', {
    scope: 'projects', value, projects: [], disabled: false,
    onChange: (next: any) => changed.push(next), select: (id: string) => selected.push(id),
  });
  h.render().find(n => n.props?.className === 'rules-name')!.props.onClick();
  assert.deepEqual(selected, ['r']);
  h.render().find(n => n.type === 'button' && n.props.children === '添加规则')!.props.onClick();
  assert.deepEqual(selected, ['r', 'new-rule']);
  assert.equal(changed[0].projects.at(-1).id, 'new-rule');
  assert.equal(h.render().some(n => n.type?.name === 'Modal'), false);
});

test('设置项目规则详情复用ModalFlow，返回保留设置及规则草稿，编辑不提交其他配置', async () => {
  const { snapshot } = fixture();
  snapshot.preferences.rules = { ...defaultProjectRules(), projects: [{ id: 'r', name: '规则', enabled: false, projectIds: [], content: '' }] };
  const saved: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, embedded: true, preview() {}, onClose() {}, pickDirectory: async () => null,
    save: async (command: any) => { saved.push(command); return true; },
  });
  const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
  assert.ok(flow(), '设置拥有与规则详情共用的内容描述');
  const type = flow().type;
  const list = () => h.render().find(n => n.props?.scope === 'projects' && n.type?.name === 'ProjectRulesSettings')!;
  list().props.select('r');
  assert.equal(flow().type, type);
  assert.equal(flow().props.detail.props.title, '规则');
  const detail = h.render().find(n => n.type?.name === 'ProjectRuleDetail')!;
  detail.props.onChange({ ...list().props.value, projects: [{ ...list().props.value.projects[0], name: '改名', content: '# 草稿' }] });
  assert.equal(flow().props.detail.props.title, '改名');
  assert.equal(saved.length, 0, '规则草稿不触发其他设置保存');
  flow().props.detail.props.onClose();
  assert.ok(!flow().props.detail);
  assert.equal(list().props.value.projects[0].content, '# 草稿');
  assert.equal(flow().type, type);
});

test('正文默认预览，点击进入原文，Escape回预览不关闭详情', async () => {
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'RulesEditor', {
    label: '正文', value: '# 标题', disabled: false, onChange() {},
  });
  const field = () => h.render().find(n => n.type === 'textarea')!;
  assert.equal(field().props.hidden, true);
  h.render().find(n => n.props?.role === 'textbox')!.props.onClick({ preventDefault() {} });
  assert.equal(field().props.hidden, false);
  let stopped = false;
  field().props.onKeyDown({ key: 'Escape', nativeEvent: { isComposing: false }, preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(field().props.hidden, true); assert.equal(stopped, true);
});

test('规则预览中的复制按钮和链接保留原有点击及键盘行为', async () => {
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'RulesEditor', {
    label: '正文', value: '```text\n规则\n```', disabled: false, onChange() {},
  });
  const preview = () => h.render().find(n => n.props?.role === 'textbox')!;
  const target = { closest: () => ({}) };
  const currentTarget = {};
  const preventDefault = () => assert.fail('不应拦截预览内控件的默认行为');
  preview().props.onClick({ target, currentTarget, preventDefault });
  for (const key of ['Enter', ' ']) preview().props.onKeyDown({ target, currentTarget, key, preventDefault });
  assert.equal(h.render().find(n => n.type === 'textarea')!.props.hidden, true);
});

test('规则项目多选点击保持展开，单选仍关闭菜单', async () => {
  for (const multiple of [true, false]) {
    const props: any = { value: '', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], label: '项目', onChange: () => {} };
    if (multiple) props.multipleValues = [];
    props.onChange = (value: string) => { if (multiple) props.multipleValues = [...props.multipleValues, value]; else props.value = value; };
    const h = await harness('src/client/ui.tsx', 'Picker', props);
    h.render().find(n => n.props?.['aria-haspopup'] === 'listbox')!.props.onClick();
    h.render().find(n => n.props?.role === 'option' && n.props.children[0].props.children[0].props.children === 'A')!.props.onClick();
    const list = h.render().find(n => n.props?.role === 'listbox');
    assert.equal(Boolean(list), multiple);
    if (multiple) {
      assert.equal(list.props['aria-multiselectable'], true);
      assert.equal(h.render().find(n => n.props?.role === 'option')!.props['aria-selected'], true);
      list.props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
      assert.equal(h.render().some(n => n.props?.role === 'listbox'), false);
    }
  }
});

test('初始化设置保存两组开关且不再提供提交规则配置', async () => {
  const { snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return true; },
    onClose() {}, pickDirectory: async () => null });
  const input = (label: string) => h.render().find(n => n.props?.['aria-label'] === label)!;
  const toggle = (label: string, checked: boolean) => input(label).props.onChange({ target: { checked } });
  const submit = async () => { h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} }); await flush(); };
  toggle('创建新项目时生成初始化内容', true);
  toggle('新建项目：项目基础文件', true); toggle('新建项目：Agent 协作规范', true); toggle('新建项目：Git 初始化', true);
  toggle('添加已有项目时补齐缺失内容', true);
  assert.equal(h.render().some(n => n.props?.['aria-label'] === '新建项目：生成提交规则'), false);
  assert.equal(h.render().some(n => n.props?.label === '提交规则内容'), false);
  await submit();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].options.projectInitialization)), {
    create: { enabled: true, basic: true, agent: true, git: true },
    existing: { enabled: true, basic: false, agent: false, git: false },
  });
});

test('清空侧栏名称再隐藏入口仍能保存其他设置，恢复显示时继续校验草稿', async () => {
  const { snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return true; }, onClose() {}, pickDirectory: async () => null });
  const name = () => h.render().find(n => n.props?.id === 'wb-sidebar-name')!;
  const visible = () => h.render().find(n => n.props?.['aria-label'] === '显示侧栏入口')!;
  const save = () => h.render().find(n => n.type === 'button' && n.props.type === 'submit')!;
  name().props.onChange({ target: { value: '  ' } });
  assert.equal(save().props.disabled, true);
  assert.equal(name().props['aria-invalid'], true);
  assert.equal(name().props['aria-describedby'], h.render().find(n => n.props?.role === 'alert')!.props.id);
  visible().props.onChange({ target: { checked: false } });
  assert.equal(name().props.disabled, true);
  assert.equal(save().props.disabled, false);
  h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.navigation.sidebarVisible, false);
  assert.equal(calls[0].options.navigation.sidebarName, snapshot.preferences.navigation.sidebarName);
  visible().props.onChange({ target: { checked: true } });
  assert.equal(name().props.value, '  ');
  assert.equal(save().props.disabled, true);
});

test('项目与会话重命名共用空白校验、处理中禁用与失败草稿保留', async () => {
  for (const label of ['项目名称', '会话名称']) {
    const calls: string[] = [];
    let closed = false;
    const h = await harness('src/client/Workbase.tsx', 'RenameForm', {
      label, initial: '原标题', busy: false, describedBy: 'save-error',
      save: async (value: string) => { calls.push(value); return false; }, onClose() { closed = true; },
    });
    const input = () => h.render().find(n => n.type === 'input')!;
    const form = () => h.render().find(n => n.type === 'form')!;
    input().props.onChange({ target: { value: '   ' } });
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.equal(calls.length, 0);
    assert.equal(h.render().find(n => n.props?.type === 'submit')!.props.disabled, true);
    input().props.onChange({ target: { value: ' 修改后 ' } });
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.deepEqual(calls, ['修改后']); assert.equal(closed, false);
    assert.equal(input().props.value, ' 修改后 ');
    assert.equal(input().props['aria-describedby'], 'save-error');
    h.props.busy = true; assert.equal(input().props.disabled, true);
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.equal(calls.length, 1);
  }
});

test('分栏 Home 恢复默认、End 到上限，处理中不写入比例', async () => {
  const { project, snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Detail.tsx', 'Detail', {
    project, snapshot, memory: new UiMemory(), api: {}, busy: false,
    mutate: async (command: any) => { calls.push(command); return true; },
  });
  const splitter = () => h.render().find(n => n.props?.role === 'separator')!;
  for (const [key, expected] of [['Home', 65], ['End', 70]] as const) {
    splitter().props.onKeyDown({ key, preventDefault() {} });
    await flush();
    assert.equal(calls.at(-1).patch.detail.p.ratio, expected);
  }
  h.props.busy = true;
  splitter().props.onKeyDown({ key: 'End', preventDefault() {} }); await flush();
  assert.equal(calls.length, 2);
});

test('全局搜索输入法 Enter 不打开结果，离开区域关闭，组合框关联实际选项', async () => {
  const { snapshot } = fixture();
  const memory = new UiMemory(); memory.search = '项目';
  let requests = 0;
  const h = await harness('src/client/Search.tsx', 'Search', { snapshot, memory,
    api: { call: async () => { requests++; return snapshot; } }, mutate: async () => true, notify() {} });
  const input = () => h.render().find(n => n.type === 'input')!;
  const root = () => h.render().find(n => n.props?.className?.includes('wb-search global-search'))!;
  input().ref.current = {};
  input().props.onFocus();
  for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    root().props.onKeyDown({ key: 'Enter', nativeEvent, target: input().ref.current, preventDefault() {} });
  }
  await flush(); assert.equal(requests, 0);
  root().props.onKeyDown({ key: 'ArrowDown', nativeEvent: {}, preventDefault() {} });
  assert.equal(input().props['aria-activedescendant'], h.render().find(n => n.props?.role === 'option')!.props.id);
  assert.ok(h.render().some(n => n.props?.id === input().props['aria-controls'] && n.props.role === 'listbox'));
  root().props.onKeyDown({ key: 'Enter', nativeEvent: {}, target: input().ref.current, preventDefault() {} });
  await flush(); assert.equal(requests, 1);
  input().props.onFocus();
  root().props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: null });
  assert.equal(input().props['aria-expanded'], false);
});
/** 终端设置只用到少数宿主原子，测试用最小替身把焦点留在组件自身的编排上。 */
function terminalPrimitives() {
  const atoms = {
    Button: (props: any) => createElement('button', props, props.children),
    Input: (props: any) => createElement('input', props),
    Menu: (props: any) => createElement('div', { 'data-menu': '' }, props.anchor, props.children),
    IconChevronDownOutlineRegular: () => null,
    SettingsValueField: (props: any) => createElement('input', props),
    settingsTextField: (field: string) => ({ field, format: (value: unknown) => String(value ?? ''), parse: () => undefined }),
  };
  class SettingsFormModel {
    readonly shell: () => any;
    constructor() {
      this.shell = () => ({ available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false });
    }
    bind(project: () => unknown) { return { getSnapshot: project, subscribe: () => () => {} }; }
    field() { return { text: '', overridden: false, invalid: false }; }
    actions() { return { edit() {}, resetField() {}, save: async () => {}, discard() {} }; }
    dispose() {}
  }
  return { ...atoms, SettingsFormModel,
    SettingsForm: (props: any) => createElement('div', { onSave: props.onSave, onDiscard: props.onDiscard }, props.children) };
}

test('终端设置放弃修改后保存与下载仍可用', async () => {
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  let saves = 0, downloads = 0;
  const officialState: any = { available: true, writable: true, dirty: true, invalid: false, saving: false, failed: false,
    timeoutMs: { text: '30000', overridden: false, invalid: false },
    maxOutputBytes: { text: '1048576', overridden: false, invalid: false } };
  const official = {
    hooks: { shellCard: { getSnapshot: () => officialState,
      subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; } } },
    edit() {}, resetField() {},
    discard() { notify(); },
    save() {
      saves++; officialState.saving = true; notify();
      void Promise.resolve().then(() => { officialState.saving = false; officialState.dirty = false; notify(); });
    },
  };
  const store = (value: unknown) => ({ getSnapshot: () => value, subscribe: () => () => {} });
  const h = await harness('src/client/TerminalSettings.tsx', 'TerminalSettings', {
    theme: { getSnapshot: () => ({ status: 'ready', value: { terminalFontFamily: '', terminalFontSize: 13 },
      base: {}, user: {}, writable: true, revision: 1 }), subscribe: () => () => {}, mutate: async () => true },
    terminal: store(undefined), sessions: store({ byId: {} }), official,
    officialText: (key: string) => key, isLive: () => true,
    palette: { store: store(undefined), supported: store(false),
      save: async () => {}, download: async () => { downloads++; return { catppuccin: {}, sourceRevision: 'r' }; } },
  }, { effects: true, modules: { '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() } });
  h.commitLayout();
  const form = () => h.render().find(n => n.props.onSave && n.props.onDiscard)!;
  form().props.onSave();
  await flush();
  assert.equal(saves, 1, '首次保存应发出');
  assert.match(JSON.stringify(h.render()), /设置已保存/);
  form().props.onDiscard();
  officialState.dirty = true; notify();
  h.commitLayout();
  form().props.onSave();
  await flush();
  assert.equal(saves, 2, '放弃修改后再次编辑并保存必须仍然发出');
  assert.match(JSON.stringify(h.render()), /设置已保存/);
});

test('设置保存成功后保留抽屉并给出已保存回执，父级 busy 未回落也不吞回执', async () => {
  const preferences = initialState().preferences;
  const snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  let closed = 0, saved = 0, h: any;
  const noticed: string[] = [];
  const props: any = { snapshot, busy: false, preview: () => {}, save: async () => {
    saved++;
    // 真实接线里父级在写入期间 setBusy(true)，回执到达时子组件看到的是这一帧的 busy。
    props.busy = true; h.render();
    return true;
  }, onClose: () => { closed++; }, pickDirectory: async () => null,
  notify: (message: string) => { noticed.push(message); } };
  h = await harness('src/client/Settings.tsx', 'Settings', props, { effects: true });
  h.render(); h.commitLayout();
  h.render().find((n: any) => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  await flush(); await flush();
  assert.equal(saved, 1, '应提交一次设置');
  assert.equal(closed, 0, '保存成功后保留抽屉，方便接着改下一项');
  assert.deepEqual(noticed, ['设置已保存'], '保存回执走 Toast');
  h.unmount();
});
test('设置连续保存两次沿用上一次写入的 revision，不拿旧版本号去撞冲突', async () => {
  const preferences = initialState().preferences;
  const snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const revisions: number[] = [];
  let h: any;
  const props: any = { snapshot, busy: false, preview: () => {},
    save: async (command: any) => { revisions.push(command.expectedRevision); return { revision: command.expectedRevision + 5 }; },
    onClose: () => {}, pickDirectory: async () => null };
  h = await harness('src/client/Settings.tsx', 'Settings', props, { effects: true });
  h.render(); h.commitLayout();
  const submit = () => h.render().find((n: any) => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush(); await flush();
  submit(); await flush(); await flush();
  assert.deepEqual(revisions, [0, 5], '第二次保存要带上第一次回执里的 revision');
  h.unmount();
});
test('MCP 导入页只在进入时读取一次官方来源，重复点击当前页签不重复扫描', async () => {
  let scans = 0;
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: (command: any) => {
    if (command.method === 'scanImports') { scans++; return Promise.resolve([]); }
    return Promise.resolve(snapshot);
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval() { return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.props.id === 'integration-mcp-add-import')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  assert.equal(scans, 1);
  h.unmount();
});
test('MCP 编辑态连接被移除后不再显示可提交表单', async () => {
  const api = {};
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} });
  const row = { id: 'm', name: '改名服务', transport: 'http', url: 'https://example.org/mcp', state: 'connected', enabled: true,
    description: '', timeoutSeconds: 30, autoReconnect: true, args: [], env: {}, headers: {}, tools: [], credentialRefs: [] };
  Object.assign(row, { scope: 'global', projectIds: [] });
  const full = { connections: [row], sources: [], foreign: [], capabilities: {}, defaults: {} };
  h.seedPanelSnapshot(3, api, 'mcp', full);
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('改名服务'))!.props.onClick();
  h.render().find(n => n.type === 'button' && n.props.children === '编辑配置')!.props.onClick();
  assert.ok(h.render().some(n => n.props?.id === 'integration-mcp-edit-form'));
  h.seedPanelSnapshot(3, api, 'mcp', { ...full, connections: [] });
  const tree = h.render();
  assert.equal(tree.some(n => n.props?.id === 'integration-mcp-edit-form'), false, '失效详情不再渲染表单');
  assert.equal(tree.some(n => n.type === 'button' && n.props.children === '保存配置'), false, '失效详情不再提供提交入口');
  assert.ok(tree.some(n => n.props?.role === 'status' && n.props.children === '连接已经移除，请返回列表。'));
});
test('MCP 手动添加连接使用官方字段并提交官方草稿', async () => {
  const calls: any[] = [];
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: async (command: any) => { calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot; } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} }, { setInterval() { return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  const field = (label: string) => h.render().find(n => n.type === 'input' && n.props['aria-label'] === label)!;
  assert.ok(!h.render().some(n => n.type === 'input' && n.props['aria-label'] === '连接超时（秒）'));
  assert.ok(!h.render().some(n => n.type === 'textarea'));
  assert.ok(!h.render().some(n => n.props['aria-label'] === '应用范围'));
  field('名称').props.onChange({ target: { value: '文档' } });
  field('URL').props.onChange({ target: { value: 'https://example.org/mcp' } });
  h.render().find(n => n.props.label === '认证' && typeof n.props.onChange === 'function')!.props.onChange('token');
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '令牌')!.props.onChange({ target: { value: 'secret-token' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加请求头'))!.props.onClick();
  h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '名称')[1]!.props.onChange({ target: { value: 'X-Key' } });
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '值')!.props.onChange({ target: { value: 'abc' } });
  const submit = () => h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.deepEqual(structuredClone(saved.input.draft), {
    name: '文档', transport: 'streamable-http', url: 'https://example.org/mcp', headers: [{ key: 'X-Key', value: 'abc', secret: false }],
    command: '', args: [], env: [], cwd: '', auth: 'token', token: 'secret-token', clientId: '', scope: '',
  });
  assert.ok(h.render().some(n => n.props?.role === 'alert' && String(n.props.children).includes('拒绝写入')));
});

test('官方连接器详情读取官方详情文档并显示账号与组件', async () => {
  const calls: any[] = [];
  let rendered = '';
  let detailImage = '';
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'enabled', version: '0.3.0-rc.2',
      title: '飞书', description: '飞书官方说明',
      components: [{ id: 'feishu', moduleName: '@deepseek-ai/dsh-feishu', title: '飞书', description: '飞书组件说明', running: true }],
      account: { phase: 'disconnected', title: '飞书账号', hint: '授权说明', status: '未连接',
        detail: '账号详情', activation: { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' },
        connectOperation: 'sign-in', buttons: [{ label: '连接飞书', command: { kind: 'start', operation: 'sign-in' }, variant: 'primary' }] } }] };
  const detail = { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![hero](preview.zh.svg)\n\n官方详情正文' };
  const api = {
    call: async (command: any) => {
      calls.push(command);
      return command.method === 'officialDetail' ? detail : snapshot;
    },
    renderMarkdown: (text: string, images?: { resolve(value: string): string | undefined }) => {
      rendered = text;
      detailImage = images?.resolve('preview.zh.svg') ?? '';
      return text;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  const button = h.render().find(n => n.type === 'button' && n.props?.title === '飞书');
  assert.ok(button, '官方连接器名称渲染为可点击按钮');
  button.props.onClick();
  h.render();
  h.commitLayout();
  await flush();
  const tree = h.render();
  assert.equal(tree.find(n => n.type?.name === 'ModalFlow')!.props.detail.props.title, '飞书');
  assert.ok(tree.some(n => n.props?.children === '飞书官方说明'));
  assert.ok(calls.some(command => command.module === 'mcp' && command.method === 'officialDetail'
    && command.input.packageName === '@deepseek-ai/dsh-feishu'));
  assert.ok(detailImage.includes('/api/plugin-manager/detail-file'));
  assert.ok(detailImage.includes('bundle=%40deepseek-ai%2Fdsh-feishu'));
  assert.ok(tree.some(n => n.props?.children === '飞书组件说明'));
  assert.ok(tree.some(n => n.props?.children === '账号详情'));
  assert.ok(tree.some(n => n.props?.children === '授权说明'));
  assert.ok(tree.some(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书')));
});

test('未安装官方连接器详情显示内联图片且不报读取失败', async () => {
  let detailImage = '';
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'missing',
      title: '飞书', description: '飞书官方说明' }] };
  const detail = { status: 'found', path: 'docs/DETAIL.zh.md', markdown: '![预览](preview.zh.svg)',
    images: { 'preview.zh.svg': 'data:image/svg+xml;base64,PHN2Zy8=' } };
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialDetail') return detail;
      return snapshot;
    },
    renderMarkdown: (text: string, images?: { resolve(value: string): string | undefined }) => {
      detailImage = images?.resolve('preview.zh.svg') ?? '';
      return text;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render().find(n => n.type === 'button' && n.props?.title === '飞书')!.props.onClick();
  h.render(); h.commitLayout();
  await flush();
  const tree = h.render();
  assert.equal(detailImage, 'data:image/svg+xml;base64,PHN2Zy8=');
  assert.ok(tree.some(n => n.props?.children === '飞书官方说明'));
  assert.ok(!tree.some(n => n.props?.role === 'alert'));
});

test('官方连接启动后授权页晚到也会自动打开一次', async () => {
  const opened: string[] = [];
  const activation = { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' };
  const snapshotOf = (account: unknown) => ({ connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state: 'enabled',
      title: '飞书', description: '官方说明', account }] });
  const initial = snapshotOf({ phase: 'disconnected', title: '飞书账号', activation, connectOperation: 'sign-in',
    buttons: [{ label: '连接飞书', command: { kind: 'start', operation: 'sign-in' }, variant: 'primary' }] });
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialConnect') return { operationId: 'op-1' };
      if (command.method === 'officialDetail') return { status: 'none' };
      return initial;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true, open: (url: string) => { opened.push(url); return null; } });
  h.seedPanelSnapshot(3, api, 'mcp', initial);
  h.render().find(n => n.type === 'button' && n.props?.title === '飞书')!.props.onClick();
  h.render(); h.commitLayout(); await flush();
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书'))!.props.onClick();
  await flush();
  assert.deepEqual(opened, []);
  const arrived = snapshotOf({ phase: 'connecting', title: '飞书账号', activation, operationId: 'op-1',
    authorizationUrl: 'https://example.org/authorize' });
  h.seedPanelSnapshot(3, api, 'mcp', arrived);
  h.render(); h.commitLayout();
  h.render(); h.commitLayout();
  assert.deepEqual(opened, ['https://example.org/authorize']);
});

test('连接弹窗点击授权后停留在等待态，授权页到达后直接打开并显示链接', async () => {
  const opened: string[] = [];
  const activation = { title: '连接飞书账号', body: '官方账号引导', connect: '连接飞书' };
  const snapshotOf = (account: unknown, state = 'installed') => ({
    connections: [], sources: [], foreign: [], capabilities: {}, defaults: {},
    officialConnectors: [{ id: 'feishu', packageName: '@deepseek-ai/dsh-feishu', state, title: '飞书', description: '官方说明', account }],
  });
  const initial = snapshotOf({ phase: 'disconnected', title: '飞书账号', activation, connectOperation: 'sign-in' });
  const api = {
    call: async (command: any) => {
      if (command.method === 'officialToggle') return { application: 'applied' };
      if (command.method === 'officialConnect') return { operationId: 'op-1' };
      return initial;
    },
  };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { setInterval() { return 1; }, clearInterval() {}, effects: true, open: (url: string) => { opened.push(url); return null; } });
  h.seedPanelSnapshot(3, api, 'mcp', initial);
  h.render().find(n => n.type?.name === 'Toggle' && String(n.props?.label).includes('飞书'))!.props.onChange();
  await flush(); h.render(); h.commitLayout(); await flush();
  const title = () => h.render().find(n => n.type?.name === 'ModalFlow')?.props.detail?.props?.title;
  assert.equal(title(), '连接飞书账号');
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('连接飞书'))!.props.onClick();
  await flush(); h.render(); h.commitLayout();
  assert.equal(title(), '连接飞书账号', '等待授权页时保留连接弹窗，不先退回我的连接列表');
  assert.ok(h.render().some(n => n.props?.children === '正在打开授权页面…'));
  const arrived = snapshotOf({ phase: 'connecting', title: '飞书账号', activation, operationId: 'op-1',
    authorizationUrl: 'https://example.org/authorize' }, 'enabled');
  h.seedPanelSnapshot(3, api, 'mcp', arrived);
  h.render(); h.commitLayout(); h.render(); h.commitLayout();
  assert.deepEqual(opened, ['https://example.org/authorize']);
  assert.equal(title(), '连接飞书账号');
  assert.ok(h.render().some(n => n.type === 'a' && n.props?.href === 'https://example.org/authorize'));
});

test('MCP 本地命令表单按官方字段提交参数、环境变量与工作目录', async () => {
  const calls: any[] = [];
  const snapshot = { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  const api = { call: async (command: any) => { calls.push(command); if (command.method === 'save') throw new Error('拒绝写入'); return snapshot; } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} }, { setInterval() { return 1; }, clearInterval() {} });
  h.seedPanelSnapshot(3, api, 'mcp', snapshot);
  h.render();
  h.render().find(n => n.type === 'button' && n.props.children?.includes?.('添加连接'))!.props.onClick();
  h.render().find(n => n.props.label === '连接方式' && typeof n.props.onChange === 'function')!.props.onChange('stdio');
  const field = (label: string) => h.render().find(n => n.type === 'input' && n.props['aria-label'] === label)!;
  field('名称').props.onChange({ target: { value: '本地' } });
  field('启动命令').props.onChange({ target: { value: 'node' } });
  field('工作目录（可选）').props.onChange({ target: { value: '/work' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加参数'))!.props.onClick();
  field('第 1 个参数').props.onChange({ target: { value: 'server.js' } });
  h.render().find(n => n.type === 'button' && [].concat(n.props.children).join('').includes('添加环境变量'))!.props.onClick();
  h.render().filter(n => n.type === 'input' && n.props['aria-label'] === '名称')[1]!.props.onChange({ target: { value: 'API_KEY' } });
  h.render().find(n => n.type === 'input' && n.props['aria-label'] === '值')!.props.onChange({ target: { value: 'k' } });
  h.render().filter(n => n.type === 'input' && n.props.type === 'checkbox').at(-1)!.props.onChange({ target: { checked: true } });
  h.render().find(n => n.props?.id === 'integration-mcp-edit-form')!.props.onSubmit({ preventDefault() {} }); await flush();
  const saved = calls.find(item => item.method === 'save');
  assert.equal(saved.input.draft.transport, 'stdio');
  assert.equal(saved.input.draft.command, 'node');
  assert.equal(saved.input.draft.cwd, '/work');
  assert.deepEqual(structuredClone(saved.input.draft.args), ['server.js']);
  assert.deepEqual(structuredClone(saved.input.draft.env), [{ key: 'API_KEY', value: 'k', secret: true }]);
  assert.ok(!h.render().some(n => n.type === 'input' && n.props['aria-label'] === 'URL'));
});
test('备份状态轮询在空闲时退到长间隔，恢复面板不再常驻轮询', async () => {
  const delays: number[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let id = 0;
  const clock = {
    setTimeout(callback: () => void, delay: number) { timers.set(++id, { callback, delay }); delays.push(delay); return id; },
    clearTimeout() {}
  };
  const api = { call: async (command: any) => command.op === 'restore-status' ? { phase: 'idle', message: '空闲' } : command.op === 'restore-catalog' ? [] : { phase: 'empty', message: '未开始' } };
  const h = await harness('src/client/BackupSettings.tsx', 'BackupSettings', { tab: 'backup', value: { autoOnStartup: false, directory: '', retentionDays: 7 }, onChange() {}, call: api.call, pickDirectory: async () => null, disabled: false }, { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, effects: true });
  h.render(); h.commitLayout(); await flush();
  assert.deepEqual(delays, [15000], '空闲时 BackupSettings 用长间隔');
  api.call = async (command: any) => command.op === 'restore-status' ? { phase: 'idle', message: '空闲' } : { phase: 'exporting', message: '备份中' };
  const timers2: number[] = [];
  const clock2 = { setTimeout(callback: () => void, delay: number) { timers2.push(delay); return 1; }, clearTimeout() {} };
  const busy = await harness('src/client/BackupSettings.tsx', 'BackupSettings', { tab: 'backup', value: { autoOnStartup: false, directory: '', retentionDays: 7 }, onChange() {}, call: api.call, pickDirectory: async () => null, disabled: false }, { setTimeout: clock2.setTimeout, clearTimeout: clock2.clearTimeout, effects: true });
  busy.render(); busy.commitLayout(); await flush();
  assert.equal(timers2.at(-1), 2000, '备份进行中仍用短间隔');
});

test('恢复状态无变化时不重复回调父级', async () => {
  const seen: string[] = [];
  const timers = new Map<number, () => void>();
  let id = 0;
  const clock = { setTimeout(callback: () => void) { timers.set(++id, callback); return id; }, clearTimeout() {} };
  const api = { call: async (command: any) => command.op === 'restore-catalog' ? [] : { phase: 'idle', message: '空闲' } };
  const h = await harness('src/client/RestoreSettings.tsx', 'RestoreSettings', { call: api.call, disabled: false, pickDirectory: async () => null, onStatusChange: (status: any) => seen.push(status.phase) }, { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, effects: true });
  h.render(); h.commitLayout(); await flush();
  const pending = [...timers.values()]; timers.clear(); pending.forEach(cb => cb()); await flush();
  assert.deepEqual(seen, ['idle'], '重复读取同一状态不再通知父级');
});
test('MCP 面板轮询在请求未回来之前不叠加新请求', async () => {
  let pending = 0, calls = 0, tick: any = null;
  const api = { call: async (command: any) => {
    if (command.method === 'snapshot') { calls++; pending++; return new Promise(() => {}); }
    return { connections: [], sources: [], foreign: [], capabilities: {}, defaults: {} };
  } };
  const h = await harness('src/client/McpPanel.tsx', 'McpPanel', { api, projects: [], embedded: true, onClose() {} },
    { effects: true, setInterval(callback: any) { tick = callback; return 1; }, clearInterval() {} });
  h.render(); h.commitLayout(); await flush();
  assert.equal(calls, 1);
  tick(); await flush(); tick(); await flush();
  assert.equal(calls, 1, '上一轮未完成时不再发新请求');
  assert.equal(pending, 1);
});
function officialShellFixture() {
  let state: any = { available: true, writable: true, dirty: true, invalid: false, saving: false, failed: false,
    timeoutMs: { text: '30' }, maxOutputBytes: { text: '1000' } };
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const store = { getSnapshot: () => state, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  const counters = { saves: 0 };
  return { counters, store, notify,
    read: () => state, write(next: any) { state = { ...state, ...next }; notify(); },
    face: { hooks: { shellCard: store }, edit() {}, resetField() {}, discard() {},
      save() { counters.saves++; state = { ...state, saving: true }; notify(); } } };
}

test('官方终端外壳保存按 saving→clean 确认，abort 与超时都判未确认', async () => {
  const h = await harness('src/client/TerminalSettings.tsx', 'saveOfficial', {}, {
    footer: 'module.exports = { ...module.exports, saveOfficial };',
    modules: { '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() },
    setTimeout: (callback: () => void) => { pending.push(callback); return pending.length as unknown as ReturnType<typeof setTimeout>; },
    clearTimeout: () => {},
  });
  const pending: (() => void)[] = [];

  const clean = officialShellFixture();
  const original = clean.face.save;
  clean.face.save = () => { original(); queueMicrotask(() => clean.write({ saving: false, dirty: false })); };
  await h.invoke(clean.face, new AbortController().signal);
  assert.equal(clean.counters.saves, 1);
  assert.equal(clean.read().dirty, false);

  const aborted = new AbortController();
  const stuck = officialShellFixture();
  const pendingSave = h.invoke(stuck.face, aborted.signal);
  aborted.abort();
  await assert.rejects(pendingSave, /unconfirmed/);

  const timedOut = officialShellFixture();
  pending.length = 0;
  const hanging = h.invoke(timedOut.face, new AbortController().signal);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(pending.length, 1);
  pending[0]!();
  await assert.rejects(hanging, /unconfirmed/);
});

test('终端着色替换随槽位增删保持对称，候选人缺能力时退回官方组件', async () => {
  const calls: boolean[] = [], registered: { options: any; disposed: boolean }[] = [], listeners = new Set<() => void>();
  let entries: any[] = [];
  const slots = {
    entries: () => entries,
    register(options: any) { const row = { options, disposed: false }; registered.push(row); return () => { row.disposed = true; }; },
    inject: (_slot: string, factory: () => any) => factory(),
    subscribe: (_slot: string, listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const readable = <T,>(value: T) => ({ getSnapshot: () => value, subscribe: () => () => {} });
  const h = await harness('src/client/ColoredTerminal.tsx', 'installColoredTerminal', {}, {
    footer: 'module.exports = { ...module.exports, installColoredTerminal };',
    modules: { '@xterm/xterm': { Terminal: class {} }, '@xterm/addon-fit': { FitAddon: class {} }, '@xterm/xterm/css/xterm.css': '',
      '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() },
  });
  const stop = h.invoke(slots, readable(undefined), readable(true), (ready: boolean) => calls.push(ready));
  assert.deepEqual(calls, [false]);

  const model = { state: readable(undefined), mount: () => () => {}, connect() {}, refresh() {}, write() {}, resize() {}, acknowledge() {} };
  // 0.3.0-rc.2 的 TerminalInjected 只有 view/keyedHooks，主题改走标准 useTheme 属性。
  const terminalFace = () => ({ view: () => model, keyedHooks: { terminal: () => model.state } });
  entries = [{ component: () => null, options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal', priority: 0 },
    locale: 'sidebarTerminal', inject: terminalFace }];
  notify();
  assert.deepEqual(calls, [false, true]);
  assert.equal(registered.length, 1);
  assert.equal(registered[0]!.options.priority, -1);
  assert.equal(registered[0]!.options.locale, 'sidebarTerminal');
  const overlay = registered[0]!.options.inject('session-1');
  assert.equal(typeof overlay.view, 'function');
  assert.equal(typeof overlay.hooks.palette.getSnapshot, 'function');

  entries = [];
  notify();
  assert.deepEqual(calls, [false, true, false]);
  assert.equal(registered[0]!.disposed, true);

  stop();
  assert.deepEqual(calls, [false, true, false, false]);
});
test('设置保存失败必报错，恢复进行中拒绝提交，保存期间重复提交只发一次请求', async () => {
  const { snapshot } = fixture(), writes: any[] = [], closed: number[] = [], notices: string[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() { closed.push(1); }, onRestored() {}, onError() {}, onModalState() {}, notify(message: string) { notices.push(message); }, refresh() {},
    async save(command: any) { writes.push(command); return outcome.allow; },
  });
  const form = () => h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings');
  const outcome = { allow: false };
  const alerts = () => h.render().filter(n => n.props?.role === 'alert').map(n => n.props.children).flat().filter((v: unknown) => typeof v === 'string');

  h.commitLayout();
  form()!.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 1);
  assert.equal(closed.length, 0);
  assert.ok(alerts().some((text: string) => text.includes('设置未能保存')));

  outcome.allow = true;
  form()!.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 2);
  assert.equal(closed.length, 0, '保存成功后保留抽屉');
  assert.deepEqual(notices, ['设置已保存'], '保存回执走 Toast');
});

test('恢复任务进行中时设置保存被拒绝，并给出暂停保存的说明', async () => {
  const { snapshot } = fixture(), writes: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() {}, onRestored() {}, onError() {}, onModalState() {}, notify() {}, refresh() {},
    async save(command: any) { writes.push(command); return true; },
  });
  h.commitLayout();
  const restore = h.render().find(n => n.props && typeof n.props.onRestoreBusyChange === 'function')!;
  assert.ok(restore, '恢复面板必须把忙碌状态回传给设置页');
  restore.props.onRestoreBusyChange(true);
  h.commitLayout();
  const form = h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings')!;
  form.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 0);
  const note = h.render().filter(n => n.props?.className === 'settings-save-note').map(n => n.props.children).join('');
  assert.match(String(note), /恢复任务进行中/);
});
test('保存请求未回来之前重复提交只发一次请求', async () => {
  const { snapshot } = fixture(), writes: any[] = [], closed: number[] = [], notices: string[] = [];
  let release: ((value: boolean) => void) | undefined;
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() { closed.push(1); }, onRestored() {}, onError() {}, onModalState() {}, notify(message: string) { notices.push(message); }, refresh() {},
    save(command: any) { writes.push(command); return new Promise<boolean>(resolve => { release = resolve; }); },
  });
  h.commitLayout();
  const form = () => h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings')!;
  form().props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  form().props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(writes.length, 1);
  release!(true);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(closed.length, 0, '保存成功后保留抽屉');
  assert.deepEqual(notices, ['设置已保存'], '保存回执走 Toast');
});
function speechPlaybackStub(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  let playing = false, reason: string | undefined, error: string | undefined;
  const playback = {
    subscribe: () => () => {}, getSnapshot: () => ({}), status: { config: { enabled: true }, version: 1 },
    saving: false, get error() { return error; }, get unavailableReason() { return reason; },
    isSessionPlaying: () => playing, releaseSession: () => { calls.push('release'); },
    toggleAutomatic: async () => { calls.push('toggle'); },
    stop: () => { calls.push('stop'); },
    ...overrides,
  };
  return { playback, calls, set(reply?: { id: string }, playing2 = false, why?: string, err?: string) {
    void reply; playing = playing2; reason = why; error = err; } };
}

const speechPrimitives = () => ({ ...terminalPrimitives(), Tooltip: (props: any) => createElement('div', { 'data-tooltip': props.label }, props.children) });

test('自动播报按钮跟随组件开关与播放状态，点击即切换', async () => {
  const stub = speechPlaybackStub();
  const released: string[] = [];
  const h = await harness('src/client/SpeechControl.tsx', 'SpeechControl', {
    sessionId: 's1', playback: stub.playback,
    sessions: { retain: () => ({ ready: Promise.resolve({ eventSource: {
      getSnapshot: () => ({ entries: [], revision: 0 }), subscribe: () => () => {} } }), release() { released.push('s1'); } }) },
    component: { subscribe: () => () => {}, getSnapshot: () => true },
  }, { effects: true, modules: { '@deepseek-ai/dsh-client-ui-primitives': speechPrimitives() } });
  const button = () => h.render().find(n => n.props && 'data-workbase-speech-auto' in n.props);
  stub.set({ id: 'm1' }, true);
  h.commitLayout();
  assert.equal(button().props['aria-label'], '关闭自动播报');
  assert.equal(button().props['aria-pressed'], true);
  assert.ok(button().props['data-playing'] !== undefined);
  button().props.onClick();
  assert.deepEqual(stub.calls, ['toggle']);

  stub.set({ id: 'm1' }, false, undefined, '语音服务未配置');
  assert.equal(h.render().find(n => n.props && n.props.label === '语音服务未配置')!.props.label, '语音服务未配置');

  h.props.component = { subscribe: () => () => {}, getSnapshot: () => false };
  assert.equal(h.render().find(n => n.props && 'data-workbase-speech-auto' in n.props), undefined);
});
test('播报设置按可用性与服务商切换字段，草稿改动即时落盘', async () => {
  const changes: string[] = [];
  const draft: any = {
    status: { available: true }, error: '', busy: false, key: '', hasSavedKey: false,
    config: { enabled: false, provider: 'deepseek', endpoint: 'x', voice: 'stella', model: 'tts-1', speed: 1, filterMarkdown: true },
    changed() { changes.push('changed'); },
    load: async () => { changes.push('load'); },
    async setOfficialVoice(voice: string) { changes.push(`voice:${voice}`); },
  };
  const h = await harness('src/client/SpeechSettings.tsx', 'SpeechSettings', { draft, disabled: false }, {
    modules: { '@deepseek-ai/dsh-client-ui-primitives': { ...terminalPrimitives(),
      Picker: (props: any) => createElement('select', { 'data-picker': props.label, value: props.value, disabled: props.disabled, onChange: props.onChange }, props.children) } },
  });
  const picker = (label: string) => h.render().find(n => n.props && n.props.label === label && typeof n.props.onChange === 'function')!;
  const checkbox = () => h.render().find(n => n.type === 'input' && n.props.type === 'checkbox')!;
  assert.equal(h.render().find(n => n.type === 'p' && n.props.role === 'status'), undefined);
  checkbox().props.onChange({ target: { checked: true } });
  assert.deepEqual(draft.config.enabled, true);
  assert.deepEqual(changes, ['changed']);

  picker('播报服务').props.onChange('compatible');
  assert.equal(draft.config.provider, 'compatible');
  assert.equal(draft.config.endpoint, 'https://api.openai.com/v1/audio/speech');
  assert.equal(draft.config.voice, 'alloy');
  assert.equal(h.render().find(n => n.props && n.props.label === '音色'), undefined);
  const texts = h.render().filter(n => n.type === 'input' && n.props.type === 'text').length;
  assert.equal(texts, 3);

  picker('播报服务').props.onChange('deepseek');
  assert.equal(draft.config.endpoint, DEEPSEEK_TTS_ENDPOINT);
  assert.equal(draft.config.voice, 'stella');
  assert.equal(h.render().filter(n => n.type === 'input' && n.props.type === 'text').length, 0);

  draft.status = { available: true, official: { state: 'ready', voice: 'tide', voices: ['stella', 'tide'] } };
  const officialVoice = picker('音色');
  assert.equal(officialVoice.props.value, 'tide');
  officialVoice.props.onChange('stella');
  assert.deepEqual(changes.slice(-1), ['voice:stella']);

  draft.status = { available: false };
  const warning = h.render().find(n => n.props && n.props.className === 'wb-warning');
  assert.match(String(warning.props.children), /官方凭据存储不可用/);
  assert.equal(checkbox().props.disabled, true);

  draft.status = { available: true }; draft.error = '密钥无效';
  h.render().find(n => n.type === 'button')!.props.onClick();
  assert.deepEqual(changes.slice(-1), ['load']);
});
test('克隆完成沿用同一张 Toast 换状态，不再另起一条提示', async () => {
  const { snapshot } = fixture();
  const task = { id: 'k1', name: 'repo', url: 'https://h/o/repo.git', path: '/验收/repo',
    startedAt: Date.now() - 3000, phase: 'cloning' as const, progress: 42, message: 'Receiving objects: 42%' };
  const api = { subscribe() { return () => {}; }, async call() { return snapshot; }, forgeAvailable: () => false };
  const h = await harness('src/client/Workbase.tsx', 'Workbase', { api, memory: new UiMemory() },
    { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  h.seedSnapshot({ ...snapshot, cloning: [task] });
  h.render(); h.commitLayout();
  h.seedSnapshot({ ...snapshot, cloning: [{ ...task, phase: 'done' as const, progress: 100, message: '补齐 1 项' }] });
  h.render(); h.commitLayout();
  const tree = h.render();
  assert.ok(tree.some(n => n.props?.['data-clone-toasts'] === 'true'), '同一列 Toast 仍在');
  const finished = tree.find(n => n.props?.['data-clone-toast-done'] === 'true')!;
  assert.ok(finished, '结果就地换成完成态');
  assert.equal(finished.props['data-tone'], 'success');
  const title = tree.find(n => n.props?.className === 'wb-clone-toast-title' && String(n.props.children).includes('已克隆并添加'))!;
  assert.equal(title.props.children, 'repo 已克隆并添加，补齐 1 项');
  assert.equal(tree.filter(n => String(n.props?.className ?? '').includes('wb-toast')).length, 0, '不再另起一条提示');
});
test('头部入口直达：挂载后消费暂存项目切到详情，未知项目只清暂存不切换', async () => {
  const { snapshot } = fixture();
  const second = { ...snapshot.projects[0]!, projectId: 'p2', title: '另一个' };
  const withSecond = { ...snapshot, projects: [snapshot.projects[0]!, second] };
  const make = (initialPending: string | undefined, projects: Snapshot['projects']) => {
    const calls: any[] = [];
    let current = { ...snapshot, projects };
    let pending = initialPending;
    const listeners = new Set<() => void>();
    const api = {
      pendingProject: {
        getSnapshot: () => pending,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        clear() { pending = undefined; for (const listener of listeners) listener(); },
      },
      subscribe() { return () => {}; },
      forgeAvailable: () => false,
      async call(command: any) {
        calls.push(command);
        if (command.op === 'preferences') current = { ...current, preferences: { ...current.preferences, ...command.patch } };
        return current;
      },
    };
    return { calls, api, get pending() { return pending; } };
  };
  const run = async (initialPending: string, projects: Snapshot['projects']) => {
    const state = make(initialPending, projects);
    const h = await harness('src/client/Workbase.tsx', 'Workbase', { api: state.api as any, memory: new UiMemory() },
      { effects: true, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
    h.seedSnapshot(current0);
    h.render(); h.commitLayout(); await flush();
    // 消费要等 preferences 写入回执 → 快照回执落到 preferences 后才清暂存，这里再推进一轮渲染。
    h.render(); h.commitLayout(); await flush();
    return { state, h };
  };
  let current0 = withSecond;
  const { state, h } = await run('p2', withSecond.projects);
  assert.equal(state.pending, undefined, '暂存被工作台消费后清空');
  const write = state.calls.find(command => command.op === 'preferences');
  assert.ok(write, '应写入 selectedProject 偏好');
  assert.equal(write.patch.selectedProject, 'p2');
  assert.ok(h.render().some(node => node.type?.name === 'Detail'), '直达项目详情页');
  current0 = snapshot;
  const missing = await run('unknown', snapshot.projects);
  assert.equal(missing.state.pending, undefined, '未知项目同样清空暂存');
  assert.equal(missing.state.calls.filter(command => command.op === 'preferences').length, 0, '不切换到未知项目');
  assert.ok(!missing.h.render().some(node => node.type?.name === 'Detail'), '停留在首页');
});
