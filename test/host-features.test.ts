import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import * as hostFeatures from '../src/server/host.js';
import { initialState } from '../src/shared/model.js';
import { WorkbaseService, type HostPort } from '../src/server/service.js';
import type { Context } from '@deepseek-ai/cordis';
import { dispatch } from '../src/server/rpc.js';

test('C07 公开目录打开能力优先且必须确认 opened，权限失败不降级', async () => {
  const calls: unknown[] = [];
  let result: unknown = { opened: true };
  const ctx = { sessionController: {
    canOpenWorkspacePath: () => true,
    openWorkspacePath: async (request: unknown) => {
      calls.push(request);
      if (result instanceof Error) throw result;
      return result;
    },
  } } as unknown as Context;
  const host = hostFeatures.createHost(ctx, async () => { throw new Error('不应降级'); });
  await host.reveal!('/fake/directory');
  assert.deepEqual(calls, [{ path: '/fake/directory' }]);
  result = { opened: false };
  await assert.rejects(host.reveal!('/fake/directory'), /确认/);
  result = new Error('permission denied');
  await assert.rejects(host.reveal!('/fake/directory'), /permission denied/);
});

test('C07 本机子进程等待退出，捕获启动错误、非零退出和信号', async () => {
  await hostFeatures.runDirectoryOpener(process.execPath, ['-e', 'process.exit(0)']);
  await assert.rejects(hostFeatures.runDirectoryOpener('/fake/missing-opener', []), /目录打开失败/);
  await assert.rejects(hostFeatures.runDirectoryOpener(process.execPath, ['-e', 'process.exit(7)']), /退出 7/);
  await assert.rejects(hostFeatures.runDirectoryOpener(process.execPath,
    ['-e', 'process.kill(process.pid, "SIGTERM")']), /目录打开失败/);
});

test('模型目录优先读 modelController，旧宿主回退到会话控制器，都没有时报不可用', async () => {
  const catalog = { groups: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] }],
    default: { provider: 'p', model: 'm' }, failures: [{ name: 'x', message: '坏了' }] };
  const presets = { remoteExportList: async () => ({ presets: [] }) };
  const host = hostFeatures.createHost({ get: (name: string) => name === 'modelController' ? { catalog: async () => catalog } : undefined,
    agentPresets: presets, sessionController: { modelCatalog: async () => { throw new Error('不应走旧入口'); } } } as unknown as Context,
    async () => { throw new Error('不该打开目录'); });
  const result = await host.catalog!();
  assert.deepEqual(result.models, [{ provider: 'p', id: 'm', name: 'M', providerName: 'P' }]);
  assert.deepEqual(result.defaultModel, { provider: 'p', model: 'm' });
  assert.deepEqual(result.failures, [{ name: 'x', message: '坏了' }]);
  const legacy = hostFeatures.createHost({ get: () => undefined, agentPresets: presets,
    sessionController: { modelCatalog: async () => catalog } } as unknown as Context, async () => { throw new Error('不该打开目录'); });
  assert.deepEqual((await legacy.catalog!()).models, result.models);
  const missing = hostFeatures.createHost({ get: () => undefined, agentPresets: presets,
    sessionController: {} } as unknown as Context, async () => { throw new Error('不该打开目录'); });
  await assert.rejects(missing.catalog!(), /模型目录/);
});

test('0.3.0 目录打开优先用 desktopFiles，未确认成功不降级', async () => {
  const calls: unknown[] = [];
  let opened: unknown = { opened: true };
  const ctx = { get: (name: string) => name === 'desktopFiles' ? {
    canOpen: () => true,
    open: async (request: unknown) => {
      calls.push(request);
      if (opened instanceof Error) throw opened;
      return opened;
    },
  } : undefined, sessionController: { canOpenWorkspacePath: () => { throw new Error('不应走旧入口'); } } } as unknown as Context;
  const host = hostFeatures.createHost(ctx, async () => { throw new Error('不应降级'); });
  await host.reveal!('/fake/directory');
  assert.deepEqual(calls, [{ path: '/fake/directory' }]);
  opened = { opened: false };
  await assert.rejects(host.reveal!('/fake/directory'), /确认/);
  opened = new Error('permission denied');
  await assert.rejects(host.reveal!('/fake/directory'), /permission denied/);
  assert.equal(calls.length, 3);
});

test('C07 本机打开失败沿真实Host适配传播为RPC失败', async () => {
  let state = initialState();
  let opened = 0;
  const host = hostFeatures.createHost({ get: () => undefined,
    sessionController: { canOpenWorkspacePath: () => false } } as unknown as Context,
    async () => { opened++; throw new Error('opener unavailable'); });
  host.workspaces = async () => [{ workspaceId: 'w', path: '/fake/project', title: '项目', available: true, sessionIds: [] }];
  host.sessions = async () => [];
  host.diagnose = undefined;
  const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
  await service.snapshot();
  const response = await dispatch(service, { op: 'reveal-directory', projectId: 'p' }, true, new AbortController().signal);
  assert.equal(response.ok, false);
  assert.match(JSON.stringify(response), /opener unavailable/);
  assert.equal(opened, 1);
});

test('新建目录不覆盖已有文件，非法名称与未配置根目录被拒绝', async () => {
  assert.equal(typeof hostFeatures.createProjectDirectory, 'function');
  const { createProjectDirectory } = hostFeatures;
  const root = await mkdtemp(path.join(process.cwd(), 'test', '.project-'));
  try {
    await mkdir(path.join(root, '已有'));
    await writeFile(path.join(root, '已有', '重要.txt'), '保留');
    await assert.rejects(createProjectDirectory(root, '已有'), /已存在/);
    assert.equal(await readFile(path.join(root, '已有', '重要.txt'), 'utf8'), '保留');
    await assert.rejects(createProjectDirectory(root, '../越界'), /名称/);
    await assert.rejects(createProjectDirectory('', '新项目'), /根目录/);
    assert.equal(await createProjectDirectory(root, '新项目'), path.join(root, '新项目'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('全文检索只返回当前项目主会话，宿主上限必须标明部分结果', async () => {
  let state = initialState();
  let sessionReads = 0, diagnoses = 0;
  const host: HostPort = {
    workspaces: async () => [{ workspaceId: 'w', path: '/项目', title: '项目', available: true, sessionIds: ['s'] }],
    sessions: async () => { sessionReads++; return [{ sessionId: 's', title: '会话', archived: false, running: false, updatedAt: 10 }]; },
    diagnose: (async (signal: AbortSignal) => { diagnoses++; signal.throwIfAborted(); return null as never; }) as unknown as HostPort['diagnose'],
    rename: async () => {},
    search: async () => ({ items: [{ sessionId: 's', snippet: '真实正文' }, { sessionId: 'other', snippet: '不可访问' }], hasMore: true }),
  };
  const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
  const result = await service.searchSessions('正文', new AbortController().signal);
  assert.equal(sessionReads, 0, '检索不为了取可见集合去读全量会话');
  assert.equal(diagnoses, 0, '检索不触发宿主诊断');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]!.snippet, '真实正文');
  assert.equal(result.hasMore, true);
});

test('快捷输入开始前重新核对目录，不为不可执行项目创建会话', async () => {
  let state = initialState();
  let creations = 0;
  const host: HostPort = {
    workspaces: async () => [{ workspaceId: 'w', path: '/失效', title: '项目', available: false, sessionIds: [] }],
    sessions: async () => [], rename: async () => {},
    begin: async () => { creations++; return { sessionId: 's' }; },
  };
  const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
  await service.snapshot();
  await assert.rejects(service.beginSession('p', 'standard'), /目录/);
  assert.equal(creations, 0);
});

test('目录创建后注册失败明确保留目录，并可通过已有目录重试', async () => {
  let state = initialState();
  state.preferences.root = '/root';
  let creations = 0;
  let fails = true;
  const host: HostPort = {
    workspaces: async () => [], sessions: async () => [], rename: async () => {},
    createDirectory: async () => { creations++; return '/root/new'; },
    register: async directory => {
      if (fails) throw new Error('不可用');
      return { workspaceId: 'w', path: directory, title: 'new', available: true, sessionIds: [] };
    },
  };
  const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
  await assert.rejects(service.addProject('/root', 'new'), /目录已创建：\/root\/new/);
  fails = false;
  await service.addProject('/root/new');
  assert.equal(creations, 1);
  assert.equal(state.bindings[0]!.path, '/root/new');
});

test('0.4.0 工作区无 path/status 时按默认环境解析目录与可用性', async () => {
  const workspace = { id: 'w', title: '项目', defaultEnvironmentId: 'env', sessionIds: ['s'],
    attachSession: async () => {}, detachSession: async () => {} };
  const environments = {
    get: (id: string) => id === 'env' ? { resources: [{ kind: 'dir', path: '/project' }] } : undefined,
    mainDirectory: () => '/project',
    unavailable: async (resources: readonly { path: string }[]) => resources.filter(resource => resource.path !== '/project'),
  };
  const registry = { list: () => [workspace], create: async () => workspace, get: () => workspace, environments };
  const host = hostFeatures.createHost({ workspaceRegistry: registry } as unknown as Context,
    async () => { throw new Error('不该打开目录'); });
  assert.deepEqual(await host.workspaces!(), [
    { workspaceId: 'w', path: '/project', title: '项目', available: true, sessionIds: ['s'] },
  ]);
  assert.deepEqual(await host.register!('/project', '项目'), {
    workspaceId: 'w', title: '项目', path: '/project', available: true, sessionIds: ['s'],
  });
  assert.deepEqual(host.workspaceDirectories!('w'), ['/project']);
});

test('0.4.0 会话历史读取优先使用 sessionController.events', async () => {
  const calls: any[] = [];
  const ctx = {
    sessionController: {
      events: async (request: any) => {
        calls.push(request);
        return { records: [], hasMore: true };
      },
    },
  } as unknown as Context;
  const host = hostFeatures.createHost(ctx, async () => { throw new Error('不该打开目录'); });
  const result = await host.readSession!('s1', new AbortController().signal);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].address.kind, 'session');
  assert.equal(calls[0].address.sessionId, 's1');
  assert.equal(calls[0].maxMessages, 40);
  assert.equal(result.hasEarlier, true);
  assert.deepEqual(result.messages, []);
});
