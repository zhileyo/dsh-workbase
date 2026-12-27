import { test } from 'node:test';
import { canSymlink } from './capabilities.js';
import assert from 'node:assert/strict';
import type { Context } from '@deepseek-ai/cordis';
import { mkdtemp, mkdir, writeFile, readFile, rm, access, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSessionMaintenance, sessionStorageDirectory } from '../src/server/session-maintenance.js';
import { createDiagnostics } from '../src/server/diagnostics.js';
import { WorkbaseService } from '../src/server/service.js';
import { initialState } from '../src/shared/model.js';
import { createHost } from '../src/server/host.js';

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'wb-maintenance-'));
  const header = (id: string, extra = {}) => ({ id, version: 4, createdAt: 42, isSeeded: false, cwd: '/project', ...extra });
  const headers = new Map([header('parent'), header('child', { origin: 'subagent', parentSession: 'parent' }),
    header('fork', { parentSession: 'parent', isSeeded: true })].map(h => [h.id, h]));
  const locations = new Map<string, string>();
  for (const h of headers.values()) {
    const log = path.join(root, '--project--', h.id, 'session.v4.jsonl');
    await mkdir(path.dirname(log), { recursive: true });
    await writeFile(log, JSON.stringify(h));
    locations.set(h.id, log);
  }
  const rows = new Map([...headers].map(([id, h]) => [id, { header: h, revision: '1' }]));
  const busy = new Set<string>(), live = new Map<string, unknown>(), removed: string[] = [];
  let failFlush = false;
  const table = new Map([['w', { sessionIds: ['parent', 'child', 'fork'], updatedAt: '' }]]);
  let state = { workspaceIds: ['w'], archivedSessionIds: ['parent'], pinnedSessionIds: ['parent'] };
  const registry = {
    headers, sessionPaths: new Map([...headers].map(([id]) => [id, '/project'])), entities: new Map(),
    enqueueOperation: async <T>(action: () => Promise<T>) => action(),
    requireState: () => state, setState: async (next: typeof state) => { state = next; },
    requireTable: () => ({ get: (id: string) => table.get(id),
      update: async (id: string, update: (row: { sessionIds: string[]; updatedAt: string }) => { sessionIds: string[]; updatedAt: string }) => {
        const next = update(table.get(id)!); table.set(id, next); return next;
      } }),
  };
  const persistence = {
    name: 'session-persistence-jsonl', root,
    list: async () => [...rows.values()].filter(row => headers.has(row.header.id)),
    stat: async (id: string) => {
      try { await access(locations.get(id)!); return rows.get(id); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
    },
    locate: (h: { id: string }) => ({ kind: 'jsonl', path: locations.get(h.id)! }),
    flush: async () => {},
  };
  const services: Record<string, unknown> = { sessionPersistence: persistence,
    sessions: { get: (id: string) => live.get(id), list: () => [...live.values()],
      flush: async () => { if (failFlush) throw new Error('日志刷盘失败'); },
      liveEntryFor: (session: unknown) => session,
      detachEntered: (session: { id: string }) => { live.delete(session.id); } } };
  const ctx = { workspaceRegistry: registry, get: (name: string) => services[name],
    waterfall: async (_name: string, { sessionId }: { sessionId: string }) => busy.has(sessionId) ? ['running'] : [],
    emit: (_name: string, id: string) => { removed.push(id); } } as unknown as Context;
  return { root, headers, locations, rows, busy, live, removed, table, services, persistence, ctx,
    maintenance: createSessionMaintenance(ctx),
    setFailFlush: () => { failFlush = true; }, state: () => state };
}
test('独立删除级联子代理、清理日志目录及官方记账，保留独立fork', async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(path.dirname(f.locations.get('parent')!), 'session.jsonl.zstd'), '旧代际');
    assert.deepEqual(f.maintenance.capabilities(), { cache: false, orphan: true, empty: true, residue: true });
    assert.equal(await f.maintenance.deleteSession('parent'), true);
    assert.deepEqual(f.removed, ['child', 'parent']);
    await assert.rejects(access(path.dirname(f.locations.get('parent')!)));
    assert.ok(await readFile(f.locations.get('fork')!, 'utf8'));
    assert.deepEqual(f.table.get('w')!.sessionIds, ['fork']);
    assert.deepEqual(f.state().archivedSessionIds, []);
    assert.deepEqual(f.state().pinnedSessionIds, []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('普通冷会话缺少列表缓存时经官方缓存写入链重建并确认，不重建子代理', async () => {
  const f = await fixture();
  try {
    const cached = new Map<string, Record<string, { ver: number; seq: number; val: unknown }>>();
    const projections = {
      getProjectionsFromCache: (header: { id: string }) => {
        const rows = cached.get(header.id);
        if (!rows) return undefined;
        const seqs = Object.values(rows).map(row => row.seq);
        return { asOfSeq: Math.max(...seqs), values: Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, row.val])) };
      },
      getProjections: () => ({ values: {} }),
    };
    const cache = {
      write: async (session: { id: string; readonlyView(): { getStates(): { states: Record<string, unknown>; meta: Record<string, { stateVersion?: number }> } } }) => {
        const snapshot = session.readonlyView().getStates();
        await new Promise(resolve => setTimeout(resolve, 0));
        const rows: Record<string, { ver: number; seq: number; val: unknown }> = {};
        for (const [key, meta] of Object.entries(snapshot.meta)) {
          if (typeof meta.stateVersion !== 'number' || !Object.hasOwn(snapshot.states, key)) continue;
          rows[key] = { ver: meta.stateVersion, seq: 1, val: structuredClone(snapshot.states[key]) };
        }
        cached.set(session.id, rows);
      },
      checkpointRowsForHeader: (header: { id: string }) => cached.get(header.id),
    };
    const sessionData = {
      open: async (id: string) => ({
        header: f.headers.get(id), inheritedEventCount: 0,
        getStates: () => ({
          states: { title: '会话标题', sessionListMetadata: { blank: false, lastPromptAt: 1 } },
          meta: { title: { stateVersion: 1 }, sessionListMetadata: { stateVersion: 1 } },
        }),
      }),
    };
    Object.assign(f.services, { sessionProjectionCache: cache, sessionData, sessionProjections: projections });
    const maintenance = createSessionMaintenance(f.ctx);
    assert.deepEqual(maintenance.capabilities(), { cache: true, orphan: true, empty: true, residue: true });
    const identity = JSON.stringify([4, 42, '/project', false]);
    assert.equal(await maintenance.rebuildWithinQueue('parent', identity), true);
    assert.deepEqual(Object.keys(cached.get('parent') ?? {}).sort(), ['sessionListMetadata', 'title']);
    assert.equal(await maintenance.rebuildWithinQueue('parent', identity), false, '已有可用标题缓存时跳过');
    assert.equal(await maintenance.rebuildWithinQueue('child', identity), false, '子代理不参与缓存重建');
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('A06 全部级联实体的归属校验必须发生在任何物理副作用之前', async () => {
  const f = await fixture();
  try {
    const checked: string[] = [];
    const options = { authorize: async (header: { sessionId: string }) => {
      checked.push(header.sessionId);
      if (header.sessionId === 'parent') throw new Error('归档项目只读');
    } };
    await assert.rejects(f.maintenance.deleteSession('parent', options), /归档项目只读/);
    assert.deepEqual(checked, ['child', 'parent']);
    assert.deepEqual(f.removed, []);
    assert.ok(await readFile(f.locations.get('child')!, 'utf8'));
    assert.ok(await readFile(f.locations.get('parent')!, 'utf8'));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('A15 日志生命周期与持久删除见证不符时不能清理', async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.maintenance.deleteSession('parent', { expectedIdentity: 'old-generation' }), /生命周期/);
    assert.deepEqual(f.removed, []);
    assert.ok(await readFile(f.locations.get('parent')!));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('A15 宿主删除适配必须把持久见证传递给底层维护', async () => {
  const f = await fixture();
  try {
    const host = createHost(f.ctx);
    assert.equal(typeof host.sessionDeletionIdentity, 'function');
    assert.equal(await host.sessionDeletionIdentity!('parent'), await f.maintenance.deletionIdentity('parent'));
    await assert.rejects(host.deleteSession!('parent', 'old-generation'), /生命周期/);
    assert.deepEqual(f.removed, []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('A06 真实孤儿修复拒绝跨项目归档后代，保留全部日志', async () => {
  const f = await fixture();
  try {
    Object.assign(f.headers.get('parent')!, { origin: 'subagent', parentSession: 'missing-root' });
    const stat = f.persistence.stat;
    f.persistence.stat = async id => id === 'missing-root' ? undefined : stat(id);
    const child = f.headers.get('child')!;
    child.cwd = '/archived';
    const location = path.join(f.root, '--archived--', 'child', 'session.v4.jsonl');
    await mkdir(path.dirname(location), { recursive: true });
    await writeFile(location, JSON.stringify(child)); f.locations.set('child', location);
    let state = initialState();
    state.bindings = [
      { projectId: 'active', workspaceId: 'active-w', path: '/project', archived: false, retired: false, removed: false, agentCanChangeStatus: true },
      { projectId: 'archived', workspaceId: 'archived-w', path: '/archived', archived: true, retired: false, removed: false, agentCanChangeStatus: true },
    ];
    const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, {
      ...createDiagnostics(f.ctx), workspaces: async () => [
        { workspaceId: 'active-w', path: '/project', title: '活跃', available: true, sessionIds: ['parent'] },
        { workspaceId: 'archived-w', path: '/archived', title: '归档', available: true, sessionIds: ['child'] },
      ], sessions: async () => [], rename: async () => {},
    }, () => 'id');
    const issue = (await service.diagnose()).issues.find(i => i.kind === 'orphan' && i.sessionId === 'parent')!;
    assert.ok(issue);
    const result = await service.repairDiagnostics({ kind: 'orphan',
      items: [{ sessionId: issue.sessionId!, identity: issue.identity! }] }, new AbortController().signal);
    assert.deepEqual(result.succeeded, []);
    assert.match(result.failures[0]!.message, /归档/);
    assert.deepEqual(f.removed, []);
    assert.ok(await readFile(location));
    assert.ok(await readFile(f.locations.get('parent')!));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

for (const change of ['nonblank', 'updated', 'parent', 'descendant', 'revision', 'flush'] as const) {
  test(`C02 临时日志在首次确认后 ${change} 变化时不能物理删除`, async () => {
    const f = await fixture();
    try {
      const child = f.rows.get('child')!;
      f.rows.delete('child'); f.rows.delete('fork');
      let blank = true, updatedAt = 11;
      f.live.set('parent', { id: 'parent', header: f.headers.get('parent') });
      (f.ctx as unknown as { sessionController: unknown }).sessionController = { list: async () => ({
        items: f.live.has('parent') ? [{ sessionId: 'parent', blank, running: false, updatedAt }] : [],
      }) };
      const diagnostics = createDiagnostics(f.ctx);
      const candidate = (await diagnostics.diagnose(new AbortController().signal)).issues.find(i => i.kind === 'empty')!;
      assert.ok(candidate);
      const list = f.persistence.list;
      let lists = 0;
      f.persistence.list = async () => {
        // repair 第一次 list 是首次确认，第二次是 deleteCore 快照。
        if (++lists === 2) {
          if (change === 'nonblank') blank = false;
          if (change === 'updated') updatedAt++;
          if (change === 'parent') Object.assign(f.rows.get('parent')!.header, { parentSession: 'other' });
          if (change === 'descendant') f.rows.set('child', child);
          if (change === 'revision') f.rows.get('parent')!.revision = '2';
        }
        return list();
      };
      if (change === 'flush') (f.services.sessions as { flush(): Promise<void> }).flush = async () => {
        f.rows.get('parent')!.revision = '2';
      };
      const result = await diagnostics.repairDiagnostics('empty', [candidate]);
      assert.deepEqual(result.succeeded, []);
      assert.deepEqual(result.skipped, ['parent']);
      await access(f.locations.get('parent')!);
      await access(f.locations.get('child')!);
      assert.deepEqual(f.removed, []);
    } finally { await rm(f.root, { recursive: true, force: true }); }
  });
}

test('C02 已确认驱逐且首次日志见证一致时允许空会话收尾', async () => {
  const f = await fixture();
  try {
    f.rows.delete('child'); f.rows.delete('fork');
    f.live.set('parent', { id: 'parent', header: f.headers.get('parent') });
    (f.ctx as unknown as { sessionController: unknown }).sessionController = { list: async () => ({
      items: f.live.has('parent') ? [{ sessionId: 'parent', blank: true, running: false, updatedAt: 11 }] : [],
    }) };
    const diagnostics = createDiagnostics(f.ctx);
    const candidate = (await diagnostics.diagnose(new AbortController().signal)).issues.find(i => i.kind === 'empty')!;
    assert.deepEqual((await diagnostics.repairDiagnostics('empty', [candidate])).succeeded, ['parent']);
    await assert.rejects(access(f.locations.get('parent')!));
    assert.deepEqual(f.removed, ['parent']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('C02 已驱逐但缺少日志水位见证不能仅凭控制器消失删除', async () => {
  const f = await fixture();
  try {
    f.rows.delete('child'); f.rows.delete('fork');
    delete (f.rows.get('parent')! as { revision?: string }).revision;
    f.live.set('parent', { id: 'parent', header: f.headers.get('parent') });
    (f.ctx as unknown as { sessionController: unknown }).sessionController = { list: async () => ({
      items: f.live.has('parent') ? [{ sessionId: 'parent', blank: true, running: false, updatedAt: 11 }] : [],
    }) };
    const diagnostics = createDiagnostics(f.ctx);
    const candidate = (await diagnostics.diagnose(new AbortController().signal)).issues.find(i => i.kind === 'empty')!;
    assert.deepEqual((await diagnostics.repairDiagnostics('empty', [candidate])).skipped, ['parent']);
    await access(f.locations.get('parent')!);
    assert.deepEqual(f.removed, []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('活动后代阻止整个级联，批量冷会话保护已加载目标', async () => {
  const f = await fixture();
  try {
    f.busy.add('child');
    await assert.rejects(f.maintenance.deleteSession('parent'), /正在使用/);
    assert.deepEqual(f.removed, []);
    await access(f.locations.get('parent')!);
    f.busy.clear(); f.live.set('parent', { id: 'parent', header: f.headers.get('parent') });
    assert.equal(await f.maintenance.deleteSession('parent', { coldOnly: true }), false);
    assert.deepEqual(f.removed, []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('候选复查失败时日志与记账保留', async () => {
  const f = await fixture();
  try {
    assert.equal(await f.maintenance.deleteSession('parent', { coldOnly: true, validate: async () => false }), false);
    await access(f.locations.get('parent')!);
    assert.deepEqual(f.removed, []);
    assert.deepEqual(f.table.get('w')!.sessionIds, ['parent', 'child', 'fork']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('活会话刷盘失败不能detach或删除，目录链接不能递归删除', async () => {
  const f = await fixture();
  try {
    f.live.set('fork', { id: 'fork', header: f.headers.get('fork') });
    f.setFailFlush();
    await assert.rejects(f.maintenance.deleteSession('fork'), /刷盘失败/);
    assert.ok(f.live.has('fork'));
    await access(f.locations.get('fork')!);
    f.live.clear();
    if (canSymlink) {
      const target = path.dirname(f.locations.get('child')!), outside = path.join(f.root, 'outside');
      await mkdir(outside); await writeFile(path.join(outside, 'keep'), '保留');
      await rm(target, { recursive: true }); await symlink(outside, target);
      await assert.rejects(f.maintenance.deleteSession('parent'), /符号链接/);
      assert.equal(await readFile(path.join(outside, 'keep'), 'utf8'), '保留');
    }
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('仅官方专属JSONL目录可清理，拒绝外部路径和未知后端', () => {
  const header = { id: '../foreign', cwd: '/project', version: 4, createdAt: 42, isSeeded: false };
  const store = { root: '/sessions', name: 'session-persistence-jsonl' };
  assert.equal(sessionStorageDirectory(store, header, { kind: 'jsonl', path: '/sessions/foreign/session.v4.jsonl' }), undefined);
  assert.equal(sessionStorageDirectory(store, header, { kind: 'jsonl', path: '/outside/session.v4.jsonl' }), undefined);
  assert.equal(sessionStorageDirectory({ ...store, name: 'custom' }, header,
    { kind: 'jsonl', path: '/sessions/--project--/..~002Fforeign/session.v4.jsonl' }), undefined);
  // 0.3.0-rc.2 起 Cordis Service 把实例 name 设为服务名 sessionPersistence；路径归属判据仍须成立。
  for (const candidate of [{ root: '/sessions' }, { root: '/sessions', name: 'sessionPersistence' },
    { root: '/sessions', name: 'session-persistence-jsonl' }])
    assert.equal(sessionStorageDirectory(candidate, header,
      { kind: 'jsonl', path: '/sessions/--project--/..~002Fforeign/session.v4.jsonl' }),
    path.join(path.resolve('/sessions'), '--project--', '..~002Fforeign'));
});
test('驱逐已加载的空闲会话需要显式evict，活动会话即使evict也拒绝', async () => {
  const f = await fixture();
  try {
    f.live.set('fork', { id: 'fork', header: f.headers.get('fork') });
    assert.equal(await f.maintenance.deleteSession('fork', { coldOnly: true }), false);
    assert.equal(f.live.has('fork'), true);
    await access(f.locations.get('fork')!);
    f.busy.add('fork');
    assert.equal(await f.maintenance.deleteSession('fork', { coldOnly: true, evict: true }), false);
    assert.equal(f.live.has('fork'), true);
    f.busy.delete('fork');
    assert.equal(await f.maintenance.deleteSession('fork', { coldOnly: true, evict: true }), true);
    assert.equal(f.live.has('fork'), false);
    await assert.rejects(access(path.dirname(f.locations.get('fork')!)));
    assert.deepEqual(f.removed, ['fork']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('驱逐见证按当前行会话判定，已驱逐的级联子会话不被当成未驱逐', async () => {
  const f = await fixture();
  try {
    f.live.set('parent', { id: 'parent', header: f.headers.get('parent') });
    f.live.set('child', { id: 'child', header: f.headers.get('child') });
    const stages: { evicted: boolean }[] = [];
    assert.equal(await f.maintenance.deleteSession('parent', { coldOnly: true, evict: true,
      validate: async stage => {
        if (!stage) return true;
        stages.push(structuredClone(stage));
        return stage.evicted;
      } }), true);
    assert.equal(stages.length, 2);
    assert.deepEqual(stages.map(stage => stage.evicted), [true, true]);
    assert.deepEqual(f.removed, ['child', 'parent']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('级联中段失败不能谎称整体跳过，必须报出已删除的部分', async () => {
  const f = await fixture();
  try {
    const ctx = f.ctx as unknown as { emit(name: string, id: string): void };
    const emit = ctx.emit;
    ctx.emit = (name: string, id: string) => {
      emit(name, id);
      // 子会话已物理删除后父会话的日志修订号才变化，复现「删到一半才发现」。
      if (id === 'child') f.rows.get('parent')!.revision = '2';
    };
    await assert.rejects(f.maintenance.deleteSession('parent'), /已删除 child/);
    assert.deepEqual(f.removed, ['child']);
    await access(f.locations.get('parent')!);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('0.4.0 官方 deleteSession 路径不依赖 sessionPaths 等旧内部字段，并先授权后删除', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'wb-maintenance-official-'));
  try {
    const header = (id: string, extra = {}) => ({ id, version: 4, createdAt: 42, isSeeded: false, cwd: '/project', ...extra });
    const headers = new Map<string, ReturnType<typeof header>>([
      ['parent', header('parent')],
      ['child', header('child', { origin: 'subagent', parentSession: 'parent' })],
      ['fork', header('fork', { parentSession: 'parent', isSeeded: true })],
    ]);
    const rows = new Map([...headers].map(([id, h]) => [id, { header: h, revision: '1' }]));
    const deleted: string[] = [], removed: string[] = [];
    const persistence = {
      list: async () => [...rows.values()],
      stat: async (id: string) => rows.get(id),
    };
    const sessions = { get: () => undefined, list: () => [] };
    const registry = {
      headers,
      deleteSession: async (id: string) => { deleted.push(id); return ['child', 'parent']; },
    };
    const ctx = {
      workspaceRegistry: registry,
      get: (name: string) => name === 'sessionPersistence' ? persistence : name === 'sessions' ? sessions : undefined,
      waterfall: async () => [],
      emit: (_name: string, id: string) => { removed.push(id); },
    } as unknown as Context;
    const maintenance = createSessionMaintenance(ctx);
    assert.deepEqual(maintenance.capabilities(), { cache: false, orphan: true, empty: true, residue: true });
    const checked: string[] = [];
    await assert.rejects(maintenance.deleteSession('parent', {
      authorize: async (info: { sessionId: string }) => {
        checked.push(info.sessionId);
        if (info.sessionId === 'parent') throw new Error('归档项目只读');
      },
    }), /归档项目只读/);
    assert.deepEqual(checked, ['child', 'parent']);
    assert.deepEqual(deleted, []);
    await assert.rejects(maintenance.deleteSession('parent', { expectedIdentity: 'old-generation' }), /生命周期/);
    assert.deepEqual(deleted, []);
    assert.equal(await maintenance.deleteSession('parent'), true);
    assert.deepEqual(deleted, ['parent']);
    assert.deepEqual(removed, ['child', 'parent']);
    await assert.rejects(maintenance.deleteSession('missing'), /已不存在/);
    const disabled = createSessionMaintenance({
      workspaceRegistry: registry,
      get: (name: string) => name === 'sessionPersistence' ? { ...persistence, capabilities: () => ({ delete: false }) }
        : name === 'sessions' ? sessions : undefined,
      waterfall: async () => [], emit: () => {},
    } as unknown as Context);
    assert.deepEqual(disabled.capabilities(), { cache: false, orphan: false, empty: false, residue: false });
    await assert.rejects(disabled.deleteSession('parent'), /底层能力/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('驱逐已加载会话后等待持久层写入句柄关闭，避免官方删除误报 active write handle', async () => {
  const f = await fixture();
  try {
    f.live.set('parent', { id: 'parent', header: f.headers.get('parent')! });
    const opened: string[] = [], closed: string[] = [];
    Object.assign(f.persistence, { open: async (id: string) => {
      opened.push(id);
      return { close: async () => { closed.push(id); } };
    } });
    assert.equal(await f.maintenance.deleteSession('parent'), true);
    assert.deepEqual(opened, ['parent']);
    assert.deepEqual(closed, ['parent']);
    assert.deepEqual(f.removed, ['child', 'parent']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('官方删除遇到其他窗口或进程占用时给出可操作的中文提示', async () => {
  const ctx = {
    workspaceRegistry: {
      headers: new Map(),
      deleteSession: async () => { throw new Error('session "s1" is already owned by an active write handle'); },
    },
    get: (name: string) => name === 'sessionPersistence'
      ? { list: async () => [{ header: { id: 's1', version: 4, createdAt: 1, isSeeded: false, cwd: '/p' }, revision: '1' }],
        stat: async () => ({ header: { id: 's1', version: 4, createdAt: 1, isSeeded: false, cwd: '/p' }, revision: '1' }) }
      : name === 'sessions' ? { get: () => undefined, list: () => [] } : undefined,
    waterfall: async () => [],
    emit: () => {},
  } as unknown as Context;
  const maintenance = createSessionMaintenance(ctx);
  await assert.rejects(maintenance.deleteSession('s1'), /其他窗口或进程占用/);
});
