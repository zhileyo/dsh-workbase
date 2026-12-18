import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Project } from '../src/shared/model.js';
import { flush, harness, fixture } from './ui-harness.js';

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
