import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialState } from '../src/shared/model.js';
import type { HostSession } from '../src/shared/model.js';
import { WorkbaseService } from '../src/server/service.js';

async function fixture(t: { after(fn: () => Promise<void>): void }, options: { failSet?: () => boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-rebind-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const old = join(root, 'old'), next = join(root, 'next');
  await mkdir(old); await mkdir(next);
  let state = initialState(), tick = 1000, counter = 0;
  state.bindings.push({ projectId: 'p1', workspaceId: 'w1', path: old,
    retired: false, removed: false, archived: false, agentCanChangeStatus: true });
  const workspaces = [{ workspaceId: 'w1', title: '项目', path: old, available: true, sessionIds: ['s1'] }];
  const sessions: HostSession[] = [{ sessionId: 's1', title: '旧会话', updatedAt: 1, archived: false, running: false, cwd: old }];
  const removed: string[] = [];
  const service = new WorkbaseService({
    get: () => structuredClone(state), set: async value => {
      if (options.failSet?.()) throw new Error('落盘失败');
      state = structuredClone(value);
    },
  }, {
    workspaces: async () => structuredClone(workspaces),
    sessions: async () => structuredClone(sessions),
    rename: async () => { throw new Error('不应改宿主名称'); },
    register: async (path, title) => {
      const workspace = { workspaceId: `w${++counter + 1}`, title: title ?? '项目', path, available: true, sessionIds: [] as string[] };
      workspaces.push(workspace);
      return structuredClone(workspace);
    },
    remove: async (workspaceId: string) => {
      removed.push(workspaceId);
      const index = workspaces.findIndex(item => item.workspaceId === workspaceId);
      if (index >= 0) workspaces.splice(index, 1);
    },
    attachSession: async (workspaceId: string, sessionId: string) => {
      const workspace = workspaces.find(item => item.workspaceId === workspaceId)!;
      if (!workspace.sessionIds.includes(sessionId)) workspace.sessionIds.push(sessionId);
    },
    relocateSession: async (sessionId: string, workspaceId: string) => {
      const target = workspaces.find(item => item.workspaceId === workspaceId);
      if (!target) return false;
      for (const workspace of workspaces) workspace.sessionIds = workspace.sessionIds.filter(id => id !== sessionId);
      target.sessionIds.push(sessionId);
      return true;
    },
  }, () => `00000000-0000-4000-8000-00000000000${counter + 1}`, () => tick);
  return { old, next, service, workspaces, sessions, state: () => state, removed, advance: (ms: number) => { tick += ms; } };
}

test('迁移到新目录：项目身份、待办保留，会话搬到新工作区，旧登记移除', async t => {
  const f = await fixture(t);
  await f.service.createTodo({ projectId: 'p1', title: '保留的待办' });
  const preview = await f.service.previewRebind({ projectId: 'p1', directory: f.next }, new AbortController().signal);
  assert.deepEqual(preview.blockers, []);
  assert.equal(preview.from, f.old); assert.equal(preview.to, f.next);
  assert.equal(preview.sessions, 1); assert.equal(preview.todos, 1);
  const result = await f.service.confirmRebind(preview.token);
  const binding = f.state().bindings.find(item => item.projectId === 'p1')!;
  assert.equal(binding.projectId, 'p1');
  assert.equal(binding.path, f.next);
  assert.equal(binding.workspaceId, result.workspaceId);
  assert.notEqual(binding.workspaceId, 'w1');
  assert.deepEqual(f.state().todos.map(todo => todo.title), ['保留的待办']);
  assert.deepEqual(f.workspaces.map(workspace => workspace.workspaceId), [result.workspaceId]);
  assert.deepEqual(f.workspaces[0]!.sessionIds, ['s1']);
  assert.deepEqual(f.removed, ['w1']);
});

test('目标目录不存在时新建，并把项目文件搬过去', async t => {
  const f = await fixture(t);
  await writeFile(join(f.old, 'README.md'), '# 项目');
  const fresh = join(f.old, '..', 'fresh');
  const preview = await f.service.previewRebind({ projectId: 'p1', directory: fresh }, new AbortController().signal);
  assert.equal(preview.create, true);
  assert.deepEqual(preview.blockers, []);
  const result = await f.service.confirmRebind(preview.token);
  assert.equal(f.state().bindings.find(item => item.projectId === 'p1')!.path, preview.to);
  assert.equal(result.workspaceId, f.state().bindings.find(item => item.projectId === 'p1')!.workspaceId);
  assert.equal(await readFile(join(fresh, 'README.md'), 'utf8'), '# 项目');
  assert.deepEqual(await readdir(f.old), []);
  const nested = await f.service.previewRebind({ projectId: 'p1', directory: join(fresh, 'nested') }, new AbortController().signal);
  assert.ok(nested.blockers.includes('目标目录不能位于原目录内'));
});

test('预览阻断同目录、被占用目录与运行中会话，确认后不改状态', async t => {
  const f = await fixture(t);
  let preview = await f.service.previewRebind({ projectId: 'p1', directory: f.old }, new AbortController().signal);
  assert.ok(preview.blockers.includes('目标目录与原目录相同'));
  f.state().bindings.push({ projectId: 'p2', workspaceId: 'w9', path: f.next,
    retired: false, removed: false, archived: false, agentCanChangeStatus: true });
  f.sessions[0]!.running = true;
  preview = await f.service.previewRebind({ projectId: 'p1', directory: f.next }, new AbortController().signal);
  assert.ok(preview.blockers.includes('目标目录已被其他项目使用'));
  assert.ok(preview.blockers.includes('项目存在运行中的会话'));
  await assert.rejects(f.service.confirmRebind(preview.token), /目标目录已被其他项目使用/);
  assert.equal(f.state().bindings.find(item => item.projectId === 'p1')!.workspaceId, 'w1');
  f.advance(5 * 60_000);
  await assert.rejects(f.service.confirmRebind(preview.token), /预览已过期/);
});

test('项目目录里运行中的会话（即使未登记）也阻止移除', async t => {
  const f = await fixture(t);
  f.sessions.push({ sessionId: 's2', title: '新开的会话', updatedAt: 2, archived: false, running: true, cwd: f.old });
  await assert.rejects(f.service.removeProject('p1'), /运行中会话/);
  assert.equal(f.state().bindings.find(item => item.projectId === 'p1')!.removed, false);
  assert.deepEqual(f.removed, []);
});

test('单条会话换项目：会话搬到目标工作区并改写归属，运行中或搬不动时拒绝', async t => {
  const f = await fixture(t);
  const target = join(f.next.replace(/next$/, 'target'));
  await mkdir(target);
  f.state().bindings.push({ projectId: 'p2', workspaceId: 'w2', path: target,
    retired: false, removed: false, archived: false, agentCanChangeStatus: true });
  f.workspaces.push({ workspaceId: 'w2', title: '目标', path: target, available: true, sessionIds: [] });

  f.sessions[0]!.running = true;
  await assert.rejects(f.service.moveSession('p1', 's1', 'p2'), /运行中/);
  f.sessions[0]!.running = false;

  const result = await f.service.moveSession('p1', 's1', 'p2');
  assert.equal(result.projectId, 'p2');
  assert.deepEqual(f.state().sessionOwnership.find(owner => owner.sessionId === 's1'),
    { sessionId: 's1', projectId: 'p2', workspaceId: 'w2', path: target });
  assert.deepEqual(f.workspaces.find(item => item.workspaceId === 'w2')!.sessionIds, ['s1']);
  assert.deepEqual(f.workspaces.find(item => item.workspaceId === 'w1')!.sessionIds, []);

  await assert.rejects(f.service.moveSession('p2', 's1', 'p2'), /目标项目与原项目相同/);
});

test('外部重新注册同目录后恢复原项目，保留待办标记并重新关联历史会话', async t => {
  const f = await fixture(t);
  await f.service.createTodo({ projectId: 'p1', title: '保留的待办' });
  await f.service.setMark({ projectId: 'p1', field: 'favorite', value: true });
  f.state().sessionCreations.push({ requestId: '00000000-0000-4000-8000-000000000099',
    projectId: 'p1', workspaceId: 'w1', path: f.old, preset: 'standard' });
  f.state().pendingSessionDeletions.push({ projectId: 'p1', workspaceId: 'w1', path: f.old, sessionId: 's1', identity: 'id',
    witness: { sessionId: 's1', title: '旧会话', updatedAt: 1, archived: false, running: false } });
  f.workspaces.splice(0, 1);
  assert.equal((await f.service.snapshot()).projects.length, 0);
  f.workspaces.push({ workspaceId: 'w9', title: '项目', path: f.old, available: true, sessionIds: [] });
  const conflict = (await f.service.snapshot()).conflicts[0]!;
  assert.equal(conflict.projectId, 'p1');
  assert.equal(conflict.todos, 1);
  assert.equal(conflict.sessions, 1);
  await f.service.resolveBinding({ projectId: 'p1', workspaceId: 'w9', choice: 'restore' });
  const restored = await f.service.snapshot();
  assert.equal(restored.conflicts.length, 0);
  const project = restored.projects.find(item => item.projectId === 'p1')!;
  assert.equal(project.workspaceId, 'w9');
  assert.equal(project.todos.length, 1);
  assert.deepEqual(project.sessions.map(session => session.sessionId), ['s1']);
  assert.equal(project.mark.favorite, true);
  assert.deepEqual(f.workspaces.find(item => item.workspaceId === 'w9')!.sessionIds, ['s1']);
  assert.equal(f.state().sessionCreations[0]!.workspaceId, 'w9');
  assert.equal(f.state().pendingSessionDeletions[0]!.workspaceId, 'w9');
});

test('工作台移除项目后宿主重新注册，恢复原项目保留身份、待办与历史会话', async t => {
  const f = await fixture(t);
  await f.service.createTodo({ projectId: 'p1', title: '保留的待办' });
  await f.service.removeProject('p1');
  assert.equal(f.workspaces.length, 0);
  assert.equal(f.state().bindings[0]!.removed, true);
  f.workspaces.push({ workspaceId: 'w9', title: '项目', path: f.old, available: true, sessionIds: [] });
  const conflict = (await f.service.snapshot()).conflicts[0]!;
  assert.equal(conflict.projectId, 'p1');
  assert.equal(conflict.todos, 1);
  assert.equal(conflict.sessions, 1);
  const revision = f.state().revision;
  assert.equal((await f.service.snapshot()).revision, revision, '冲突状态下重复快照不递增 revision');
  assert.equal(f.state().revision, revision);
  await f.service.resolveBinding({ projectId: 'p1', workspaceId: 'w9', choice: 'restore' });
  const restored = await f.service.snapshot();
  const project = restored.projects.find(item => item.projectId === 'p1')!;
  assert.equal(project.todos.length, 1);
  assert.deepEqual(project.sessions.map(session => session.sessionId), ['s1']);
  assert.equal(f.state().bindings.find(item => item.projectId === 'p1')!.removed, false);
});

test('移除后重新添加同一目录，按会话 cwd 认领回历史会话', async t => {
  const f = await fixture(t);
  await f.service.removeProject('p1');
  assert.equal(f.workspaces.length, 0);
  const result = await f.service.addProject(f.old);
  assert.equal(result.projectId, 'p1');
  const binding = f.state().bindings.find(item => item.projectId === 'p1')!;
  assert.equal(binding.removed, false);
  assert.notEqual(binding.workspaceId, 'w1');
  const restored = f.workspaces.find(item => item.workspaceId === binding.workspaceId)!;
  assert.deepEqual(restored.sessionIds, ['s1']);
});

test('换目录后会话归属跟着换到新目录，工作区关联仍然有效', async t => {
  const f = await fixture(t);
  f.state().sessionOwnership.push({ sessionId: 's1', projectId: 'p1', workspaceId: 'w1', path: f.old });
  const preview = await f.service.previewRebind({ projectId: 'p1', directory: f.next }, new AbortController().signal);
  const result = await f.service.confirmRebind(preview.token);
  const owner = f.state().sessionOwnership.find(item => item.sessionId === 's1')!;
  assert.equal(owner.path, preview.to);
  assert.equal(owner.workspaceId, result.workspaceId);
  assert.equal(f.service.workspaceForSession('s1'), result.workspaceId, '旧路径留在归属里会让关联永远失效');
});

test('落盘失败时把已搬的会话搬回原工作区，项目文件也搬回', async t => {
  const f = await fixture(t, { failSet: () => true });
  f.state().sessionOwnership.push({ sessionId: 's1', projectId: 'p1', workspaceId: 'w1', path: f.old });
  await writeFile(join(f.old, 'README.md'), '# 项目');
  const preview = await f.service.previewRebind({ projectId: 'p1', directory: f.next }, new AbortController().signal);
  await assert.rejects(f.service.confirmRebind(preview.token), /落盘失败/);
  const binding = f.state().bindings.find(item => item.projectId === 'p1')!;
  assert.equal(binding.path, f.old);
  assert.equal(binding.workspaceId, 'w1');
  assert.deepEqual(f.workspaces.find(item => item.workspaceId === 'w1')!.sessionIds, ['s1'], '会话要回到原工作区');
  assert.equal(await readFile(join(f.old, 'README.md'), 'utf8'), '# 项目', '项目文件留在原目录');
  assert.deepEqual(await readdir(f.next), []);
});

test('启动自愈：宿主登记丢失时按项目目录补登记，把会话挂回新工作区', async t => {
  const f = await fixture(t);
  f.state().sessionOwnership.push({ sessionId: 's1', projectId: 'p1', workspaceId: 'w1', path: f.old });
  f.workspaces.splice(0);
  const failures = await f.service.repairSessionPlacements();
  assert.deepEqual(failures, []);
  const binding = f.state().bindings.find(item => item.projectId === 'p1')!;
  assert.notEqual(binding.workspaceId, 'w1');
  assert.deepEqual(f.workspaces.map(item => item.workspaceId), [binding.workspaceId]);
  assert.deepEqual(f.workspaces[0]!.sessionIds, ['s1']);
});
