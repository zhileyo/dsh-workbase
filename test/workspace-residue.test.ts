import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Context } from '@deepseek-ai/cordis';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDiagnostics } from '../src/server/diagnostics.js';
import { createSessionMaintenance } from '../src/server/session-maintenance.js';
import { sessionProjectKey, sessionSegment } from '../src/server/session-paths.js';
import { WorkbaseService } from '../src/server/service.js';
import { dispatch } from '../src/server/rpc.js';
import { initialState } from '../src/shared/model.js';

type Header = {
  id: string; version: number; createdAt: number; isSeeded: boolean;
  cwd?: string; origin?: string; parentSession?: string;
};

async function makeFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'wb-residue-'));
  const cwdRegistered = path.join(root, 'registered');
  const cwdLocal = path.join(root, 'local-detached');
  const cwdGone = path.join(root, 'gone-detached');
  const cwdSolo = path.join(root, 'solo-detached');
  await mkdir(cwdRegistered, { recursive: true });
  await mkdir(cwdLocal, { recursive: true });
  await writeFile(path.join(cwdLocal, 'keep.txt'), '保留');
  const header = (id: string, cwd: string, extra: Partial<Header> = {}): Header =>
    ({ id, version: 4, createdAt: 42, cwd, isSeeded: false, ...extra });
  const headers = new Map<string, Header>();
  const add = (value: Header) => { headers.set(value.id, value); return value; };
  add(header('registered', cwdRegistered));
  add(header('u1', cwdGone));
  add(header('a1', cwdGone));
  add(header('h1', cwdGone, { origin: 'subagent' }));
  add(header('blank1', cwdGone));
  add(header('live1', cwdGone));
  add(header('loaded1', cwdGone));
  add(header('dep1', cwdGone, { origin: 'subagent', parentSession: 'registered' }));
  add(header('u2', cwdLocal));
  add(header('child2', cwdLocal, { origin: 'subagent', parentSession: 'u2' }));
  add(header('im:1', cwdLocal));
  add(header('solo', cwdSolo));
  const locations = new Map<string, string>();
  for (const value of headers.values()) {
    const log = path.join(root, sessionProjectKey(value.cwd!), sessionSegment(value.id), 'session.v4.jsonl');
    await mkdir(path.dirname(log), { recursive: true });
    await writeFile(log, JSON.stringify(value));
    locations.set(value.id, log);
  }
  const rows = new Map([...headers].map(([id, value]) => [id, { header: value, revision: '1' }]));
  type WorkspaceRow = { path: string; title: string; sessionIds: string[]; createdAt: string; updatedAt: string };
  const table = new Map<string, WorkspaceRow>([['w', { path: cwdRegistered, title: '注册项目', sessionIds: ['registered'], createdAt: '', updatedAt: '' }]]);
  let state = { workspaceIds: ['w'], archivedSessionIds: ['a1'], pinnedSessionIds: ['a1'] };
  const busy = new Set<string>(['live1']);
  const live = new Map<string, { id: string; header: Header }>([
    ['loaded1', { id: 'loaded1', header: headers.get('loaded1')! }],
  ]);
  const removed: string[] = [], cacheDeleted: string[] = [];
  const registry = {
    headers, sessionPaths: new Map<string, string>(), entities: new Map(),
    enqueueOperation: async <T>(action: () => Promise<T>) => action(),
    requireState: () => state,
    setState: async (next: typeof state) => { state = next; },
    requireTable: () => ({
      get: (id: string) => table.get(id),
      update: async (id: string, update: (row: WorkspaceRow) => WorkspaceRow) => {
        const next = update(table.get(id)!);
        table.set(id, next);
        return next;
      },
    }),
  };
  const persistence = {
    name: 'session-persistence-jsonl', root,
    list: async () => [...rows.values()].filter(row => headers.has(row.header.id)),
    stat: async (id: string) => {
      try { await access(locations.get(id)!); return rows.get(id); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
      }
    },
    locate: (value: { id: string }) => ({ kind: 'jsonl', path: locations.get(value.id)! }),
    flush: async () => {},
  };
  const sessions = {
    get: (id: string) => live.get(id),
    list: () => [...live.values()],
    flush: async () => {},
    liveEntryFor: (session: unknown) => session,
    detachEntered: (session: { id: string }) => { live.delete(session.id); },
  };
  const snapshots = new Map<string, unknown>([
    ['blank1', { values: { sessionListMetadata: { blank: true, lastPromptAt: null } }, asOfSeq: 1 }],
  ]);
  const services: Record<string, unknown> = {
    sessionPersistence: persistence,
    sessions,
    sessionProjections: {
      getProjectionsFromCache: (value: Header) => snapshots.get(value.id),
      getProjections: () => ({ values: {} }),
    },
    sessionProjectionCache: {
      requireTable: () => ({ delete: async (id: string) => { cacheDeleted.push(id); } }),
    },
  };
  const ctx = {
    workspaceRegistry: registry,
    get: (name: string) => services[name],
    waterfall: async (_name: string, { sessionId }: { sessionId: string }) => busy.has(sessionId) ? [{ kind: 'running' }] : [],
    emit: (_name: string, id: string) => { removed.push(id); },
    logger: { warn() {} },
  } as unknown as Context;
  const maintenance = createSessionMaintenance(ctx);
  const diagnostics = createDiagnostics(ctx, maintenance);
  return {
    root, cwdRegistered, cwdLocal, cwdGone, cwdSolo,
    headers, rows, locations, table, state: () => state, busy, live, removed, cacheDeleted,
    services, persistence, registry, ctx, maintenance, diagnostics,
  };
}

test('未关联目录残留按 cwd 分组统计归档、隐藏、活动与大小，排除已登记和已记账后代', async () => {
  const f = await makeFixture();
  try {
    const report = await f.diagnostics.diagnose(new AbortController().signal);
    assert.deepEqual(report.checks.find(check => check.kind === 'residue'), { kind: 'residue', status: 'ok' });
    assert.equal(report.repair.residue, true);
    const residues = report.residues ?? [];
    assert.deepEqual(residues.map(group => group.cwd), [f.cwdGone, f.cwdSolo, f.cwdLocal]);
    const gone = residues.find(group => group.cwd === f.cwdGone)!;
    assert.equal(gone.directoryExists, false);
    assert.equal(gone.unarchivedCount, 3);
    assert.equal(gone.archivedCount, 1);
    assert.equal(gone.hiddenCount, 2);
    assert.equal(gone.totalCount, 6);
    assert.equal(gone.hasActive, true);
    assert.equal(gone.activeCount, 1);
    assert.ok(gone.totalSizeBytes > 0);
    assert.equal(gone.title, 'gone-detached');
    const local = residues.find(group => group.cwd === f.cwdLocal)!;
    assert.equal(local.directoryExists, true);
    assert.equal(local.unarchivedCount, 1);
    assert.equal(local.archivedCount, 0);
    assert.equal(local.hiddenCount, 1);
    assert.equal(local.totalCount, 2);
    assert.equal(local.hasActive, false);
    const solo = residues.find(group => group.cwd === f.cwdSolo)!;
    assert.equal(solo.totalCount, 1);
    assert.equal(solo.unarchivedCount, 1);
    const before = local.witness;
    f.headers.get('u2')!.createdAt += 1;
    const again = await f.diagnostics.diagnose(new AbortController().signal);
    assert.notEqual(again.residues!.find(group => group.cwd === f.cwdLocal)!.witness, before);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('清理未关联目录残留拒绝活动组，仅删除 DSH 日志、缓存与记账，保留本地目录及未入组会话', async () => {
  const f = await makeFixture();
  try {
    const first = await f.diagnostics.diagnose(new AbortController().signal);
    const gone = first.residues!.find(group => group.cwd === f.cwdGone)!;
    const local = first.residues!.find(group => group.cwd === f.cwdLocal)!;
    const solo = first.residues!.find(group => group.cwd === f.cwdSolo)!;
    const active = await f.diagnostics.cleanResidue([{ cwd: gone.cwd, witness: gone.witness }]);
    assert.deepEqual(active, { succeeded: [], skipped: [], failures: [
      { sessionId: f.cwdGone, message: '目录下存在 1 个活动会话，已停止清理' },
    ] });
    await access(f.locations.get('u1')!);
    f.busy.clear();
    const second = await f.diagnostics.diagnose(new AbortController().signal);
    const stopped = second.residues!.find(group => group.cwd === f.cwdGone)!;
    assert.notEqual(stopped.witness, gone.witness);
    const cleanedGone = await f.diagnostics.cleanResidue([{ cwd: stopped.cwd, witness: stopped.witness }]);
    assert.deepEqual(cleanedGone.succeeded, [f.cwdGone]);
    assert.deepEqual(cleanedGone.skipped, []);
    assert.deepEqual(cleanedGone.failures, []);
    assert.deepEqual([...(cleanedGone.removedSessionIds ?? [])].sort(), ['a1', 'blank1', 'h1', 'live1', 'loaded1', 'u1']);
    await assert.rejects(access(path.dirname(f.locations.get('u1')!)));
    await access(f.locations.get('dep1')!);
    await access(f.locations.get('registered')!);
    assert.equal(f.cacheDeleted.includes('u1'), true);
    assert.equal(f.state().archivedSessionIds.includes('a1'), false);
    assert.equal(f.state().pinnedSessionIds.includes('a1'), false);
    const cleanedSolo = await f.diagnostics.cleanResidue([{ cwd: solo.cwd, witness: solo.witness }]);
    assert.deepEqual(cleanedSolo.succeeded, [f.cwdSolo]);
    await assert.rejects(access(path.dirname(path.dirname(f.locations.get('solo')!))));
    // 原目录仍在也允许显式清理，但只清理 DSH 数据，绝不删除本地目录。
    const stale = await f.diagnostics.cleanResidue([{ cwd: local.cwd, witness: 'stale' }]);
    assert.deepEqual(stale, { succeeded: [], skipped: [f.cwdLocal], failures: [] });
    const cleanedLocal = await f.diagnostics.cleanResidue([{ cwd: local.cwd, witness: local.witness }]);
    assert.deepEqual(cleanedLocal.succeeded, [f.cwdLocal]);
    assert.deepEqual([...(cleanedLocal.removedSessionIds ?? [])].sort(), ['child2', 'u2']);
    assert.equal(await readFile(path.join(f.cwdLocal, 'keep.txt'), 'utf8'), '保留');
    await access(f.locations.get('im:1')!);
    await access(f.locations.get('registered')!);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('已移除或外部脱离但保留数据的项目目录不作为未关联目录残留清理候选', async () => {
  const f = await makeFixture();
  try {
    let state = initialState();
    state.bindings.push(
      { projectId: 'removed-local', workspaceId: 'w-old-1', path: f.cwdLocal, retired: false, removed: true, archived: false, agentCanChangeStatus: true },
      { projectId: 'detached-solo', workspaceId: 'w-old-2', path: f.cwdSolo, retired: false, removed: false, archived: false, agentCanChangeStatus: true },
    );
    const host = {
      ...createDiagnostics(f.ctx, f.maintenance),
      workspaces: async () => [{ workspaceId: 'w', path: f.cwdRegistered, title: '注册项目', available: true, sessionIds: ['registered'] }],
      sessions: async () => [],
      rename: async () => {},
    };
    const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
    const report = await service.diagnose();
    assert.deepEqual(report.issues.filter(item => item.kind === 'residue').map(item => item.residue?.cwd), [f.cwdGone]);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('服务释放未关联目录残留并校验见证，清理后移除工作台会话标记', async () => {
  const f = await makeFixture();
  try {
    let state = initialState();
    state.sessionMarks.u2 = { pinned: true, favorite: false };
    const host = {
      ...createDiagnostics(f.ctx, f.maintenance),
      workspaces: async () => [{ workspaceId: 'w', path: f.cwdRegistered, title: '注册项目', available: true, sessionIds: ['registered'] }],
      sessions: async () => [],
      rename: async () => {},
    };
    const service = new WorkbaseService({ get: () => state, set: async next => { state = next; } }, host, () => 'p');
    const report = await service.diagnose();
    const issue = report.issues.find(item => item.kind === 'residue' && item.residue?.cwd === f.cwdLocal)!;
    assert.ok(issue);
    assert.equal(issue.projectId, null);
    assert.equal(issue.projectTitle, 'local-detached');
    assert.equal(issue.residue?.unarchivedCount, 1);
    assert.equal(issue.residue?.hiddenCount, 1);
    assert.equal(issue.residue?.totalSizeBytes, issue.sizeBytes);
    const forged = await dispatch(service, { op: 'repair-diagnostics', kind: 'residue',
      items: [{ cwd: f.cwdLocal, witness: 'forged' }] }, true, new AbortController().signal);
    assert.equal(forged.ok, true);
    if (forged.ok) assert.deepEqual(forged.value, { succeeded: [], skipped: [f.cwdLocal], failures: [] });
    const mismatched = await dispatch(service, { op: 'repair-diagnostics', kind: 'residue',
      items: [{ sessionId: 'u2', identity: 'x' }] }, true, new AbortController().signal);
    assert.equal(mismatched.ok, false);
    const repaired = await dispatch(service, { op: 'repair-diagnostics', kind: 'residue',
      items: [{ cwd: issue.residue!.cwd, witness: issue.residue!.witness }] }, true, new AbortController().signal);
    assert.equal(repaired.ok, true);
    if (repaired.ok) assert.deepEqual(repaired.value, { succeeded: [f.cwdLocal], skipped: [], failures: [] });
    assert.equal(state.sessionMarks.u2, undefined);
    await assert.rejects(access(path.dirname(f.locations.get('u2')!)));
    assert.equal(await readFile(path.join(f.cwdLocal, 'keep.txt'), 'utf8'), '保留');
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('0.4.0 工作区记录只含 defaultEnvironmentId 时仍按环境资源排除已登记目录', async () => {
  const f = await makeFixture();
  try {
    const record = f.table.get('w')!;
    f.table.set('w', { ...record, path: '', defaultEnvironmentId: 'env' } as typeof record);
    (f.registry as unknown as { environments: unknown }).environments = {
      get: (id: string) => id === 'env' ? { resources: [{ kind: 'dir', path: f.cwdRegistered }] } : undefined,
    };
    const report = await f.diagnostics.diagnose(new AbortController().signal);
    assert.deepEqual((report.residues ?? []).map(group => group.cwd), [f.cwdGone, f.cwdSolo, f.cwdLocal]);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
