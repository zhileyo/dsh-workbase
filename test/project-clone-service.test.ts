import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WorkbaseService, type HostPort } from '../src/server/service.js';
import { initialState, type Snapshot, type CloneTask } from '../src/shared/model.js';
import { commandSchema } from '../src/shared/commands.js';
import { dispatch } from '../src/server/rpc.js';
import type { CloneProgress } from '../src/server/host.js';
import { defaultProjectInitialization } from '../src/shared/project-initialization.js';

async function fixture(options: { complete?: boolean; clone?: HostPort['cloneRepository'] } = {}) {
  const parent = await mkdtemp(path.join(tmpdir(), 'wb-clone-service-'));
  let state = initialState();
  if (options.complete) state.preferences.projectInitialization = { ...defaultProjectInitialization(),
    existing: { enabled: true, basic: true, agent: true, git: false, commitRules: true } };
  const workspaces: Awaited<ReturnType<HostPort['workspaces']>> = [];
  const calls: { url: string; target: string; progress: CloneProgress[] }[] = [];
  let completed = 0;
  const host: HostPort = {
    workspaces: async () => workspaces, sessions: async () => [], rename: async () => {},
    register: async directory => { const w = { workspaceId: `w${workspaces.length}`, path: directory, title: '项目', available: true, sessionIds: [] }; workspaces.push(w); return w; },
    completeInitialization: async () => { completed++; return { created: ['README.md'], preserved: [] }; },
    cloneRepository: options.clone ?? (async (url, target, { onProgress }) => {
      const entry = { url, target, progress: [] as CloneProgress[] }; calls.push(entry);
      onProgress({ percent: 47, message: 'Receiving objects: 47%' });
      await mkdir(target, { recursive: true });
      return target;
    }),
  };
  const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => `id${Math.random()}`);
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setTimeout(done, 5)); };
  const cloning = (view: Snapshot) => (view.cloning ?? []).map(task => task);
  return { parent, host, service, calls, settle, cloning, completed: () => completed, bindings: () => state.bindings.length };
}

test('克隆在后台执行：提交立即返回任务，快照带克隆中条目，完成后只登记不补齐', async () => {
  const { parent, service, calls, settle, cloning, completed } = await fixture({ complete: true });
  const { cloneId } = await service.cloneProject('https://github.com/o/repo.git', parent, 'repo');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, 'https://github.com/o/repo.git');
  assert.equal(calls[0]!.target, path.join(parent, 'repo'));
  const [task] = cloning(await service.snapshot());
  assert.equal(task!.id, cloneId); assert.equal(task!.name, 'repo'); assert.equal(task!.phase, 'cloning'); assert.equal(task!.progress, 47);
  await settle();
  const view = await service.snapshot();
  const done = cloning(view).find(item => item.id === cloneId)!;
  assert.equal(done.phase, 'done');
  assert.equal(view.projects.length, 1); assert.equal(view.projects[0]!.path, path.join(parent, 'repo'));
  assert.equal(done.projectId, view.projects[0]!.projectId);
  assert.equal(completed(), 0, '克隆拿回的是完整工程，两组初始化配置都不写盘');
});

test('同步校验失败时立即报错且不启动克隆、快照不变', async () => {
  const { parent, service, calls, cloning } = await fixture();
  await assert.rejects(service.cloneProject('file:///tmp/a', parent, 'repo'), /协议/);
  await assert.rejects(service.cloneProject('https://h/o/repo.git', 'relative/dir', 'repo'), /绝对路径|不存在|文件夹/);
  await assert.rejects(service.cloneProject('https://h/o/repo.git', parent, '../escape'), /非法/);
  await mkdir(path.join(parent, 'repo'));
  await assert.rejects(service.cloneProject('https://h/o/repo.git', parent, 'repo'), (error: any) => error.code === 'directory-exists');
  assert.equal(calls.length, 0); assert.equal(cloning(await service.snapshot()).length, 0);
  const bare = new WorkbaseService({ get: () => initialState(), set: async () => {} }, { workspaces: async () => [], sessions: async () => [], rename: async () => {} }, () => 'x');
  await assert.rejects(bare.cloneProject('https://h/o/repo.git', parent, 'repo'), (error: any) => error.code === 'unsupported');
});

test('克隆失败与取消都只改任务状态，不登记项目、不写绑定', async () => {
  let fail = true, aborted = 0;
  const { parent, service, settle, cloning, bindings } = await fixture({ clone: async (url, target, { signal, onProgress }) => {
    if (fail) throw new Error('Authentication failed');
    await new Promise<void>(done => signal.addEventListener('abort', () => { aborted++; done(); }, { once: true }));
    onProgress({ percent: 12, message: 'Receiving objects: 12%' });
    throw new Error('已取消');
  } });
  const first = await service.cloneProject('https://h/o/a.git', parent, 'a');
  await settle();
  const failed = cloning(await service.snapshot()).find(task => task.id === first.cloneId)!;
  assert.equal(failed.phase, 'failed'); assert.match(failed.message!, /Authentication failed/);
  fail = false;
  const second = await service.cloneProject('https://h/o/b.git', parent, 'b');
  assert.equal(await service.cancelClone(second.cloneId), true);
  assert.equal(await service.cancelClone(second.cloneId), false);
  await settle();
  const cancelled = cloning(await service.snapshot()).find(task => task.id === second.cloneId)!;
  assert.equal(cancelled.phase, 'cancelled'); assert.equal(aborted, 1);
  const view = await service.snapshot();
  assert.equal(view.projects.length, 0); assert.equal(bindings(), 0);
});

test('RPC 接受 clone-project 与 cancel-clone 命令并透传结果', async () => {
  const { parent, service, settle, cloning } = await fixture();
  const started = await dispatch(service, { op: 'clone-project', url: 'https://h/o/repo.git', parent, name: 'repo' }, true, new AbortController().signal);
  assert.equal(started.ok, true);
  await settle();
  assert.equal(cloning(await service.snapshot())[0]!.phase, 'done');
  assert.equal(commandSchema.safeParse({ op: 'clone-project', url: '', parent, name: 'repo' }).success, false);
  assert.equal(commandSchema.safeParse({ op: 'cancel-clone', id: 'nope' }).success, true);
  const cancelled = await dispatch(service, { op: 'cancel-clone', id: 'nope' }, true, new AbortController().signal);
  assert.equal(cancelled.ok && cancelled.value, false);
});
