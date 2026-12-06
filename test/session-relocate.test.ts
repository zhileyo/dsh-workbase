import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { relocateSession, relocateSessionDetailed, recoverRelocateBackups, rewriteSessionCwd, type RelocateDeps } from '../src/server/session-relocate.js';
import { sessionProjectKey, sessionDirectory, SESSION_LOG } from '../src/server/session-paths.js';

const frame = (text: string) => zstdCompressSync(Buffer.from(text, 'utf8'));

test('改写会话头部只换第一帧的 cwd，事件帧原样保留', () => {
  const events = frame('{"ev":"x"}\n');
  const bytes = Buffer.concat([frame('{"id":"s1","cwd":"C:\\\\old"}\n'), events]);
  const next = rewriteSessionCwd(bytes, 'C:\\new');
  assert.ok(next);
  assert.equal(zstdDecompressSync(next).toString('utf8').split('\n')[0], '{"id":"s1","cwd":"C:\\\\new"}');
  assert.ok(next.subarray(next.length - events.length).equals(events), '事件帧不重压');
});

test('明文会话日志同样只改头部行', () => {
  const next = rewriteSessionCwd(Buffer.from('{"id":"s1","cwd":"/old"}\n{"ev":"x"}\n'), '/new');
  assert.equal(next?.toString('utf8'), '{"id":"s1","cwd":"/new"}\n{"ev":"x"}\n');
  assert.equal(rewriteSessionCwd(Buffer.from('not a session\n'), '/new'), undefined);
});

test('宿主持久化没有 locate 时按 ~/.dsh/sessions 布局搬移', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-relocate-home-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = root;
  t.after(() => { if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous; });
  const source = join(root, 'work', 'src'), target = join(root, 'work', 'dst');
  const id = 'session-s1';
  const log = (cwd: string) => join(sessionDirectory(root, cwd, id), SESSION_LOG);
  await mkdir(join(source, 'x'), { recursive: true }); await mkdir(dirname(log(source)), { recursive: true });
  await writeFile(log(source), Buffer.concat([frame(`{"id":${JSON.stringify(id)},"cwd":${JSON.stringify(source)}}\n`), frame('{"ev":"a"}\n')]));
  const w1 = { workspaceId: 'w1', path: source, sessionIds: [id], attachSession: async () => {}, detachSession: async () => {} };
  const w2 = { workspaceId: 'w2', path: target, sessionIds: [] as string[], attachSession: async (id: string) => { w2.sessionIds.push(id); } };
  const deps = {
    registry: { list: () => [w1, w2], readSessionHeader: async () => ({ id, cwd: source }) },
    persistence: {},
  } as unknown as RelocateDeps;
  await mkdir(target);
  assert.equal(await relocateSession(deps, id, 'w2'), true);
  assert.deepEqual(w2.sessionIds, [id]);
  const moved = await readFile(log(target));
  assert.equal(JSON.parse(zstdDecompressSync(moved).toString('utf8').split('\n')[0] ?? '').cwd, target);
  assert.equal(await relocateSession(deps, 'missing', 'w2'), false, '源文件不存在时放弃');
});

test('跨目录搬移会话：改写 cwd、挪文件并改挂目标工作区', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-relocate-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'src'), target = join(root, 'dst');
  await mkdir(source);
  await writeFile(join(source, 'session.v4.jsonl.zstd'),
    Buffer.concat([frame(`{"id":"s1","cwd":${JSON.stringify(source)}}\n`), frame('{"ev":"a"}\n')]));
  const w1 = { workspaceId: 'w1', path: source, sessionIds: ['s1'],
    attachSession: async () => {},
    detachSession: async () => { w1.sessionIds = w1.sessionIds.filter(id => id !== 's1'); } };
  const w2 = { workspaceId: 'w2', path: target, sessionIds: [] as string[],
    attachSession: async (id: string) => { w2.sessionIds.push(id); },
    detachSession: async () => {} };
  const registry = {
    list: () => [w1, w2],
    readSessionHeader: async () => ({ id: 's1', cwd: source }),
    sessionPaths: new Map<string, string>(),
  };
  const deps = {
    registry,
    persistence: { locate: ({ cwd }: { cwd: string }) => ({ path: join(cwd, 'session.v4.jsonl.zstd') }) },
  } as unknown as RelocateDeps;
  assert.equal(await relocateSession(deps, 's1', 'w2'), true);
  assert.deepEqual(w2.sessionIds, ['s1']);
  assert.deepEqual(w1.sessionIds, []);
  assert.equal(registry.sessionPaths.get('s1'), target);
  const moved = await readFile(join(target, 'session.v4.jsonl.zstd'));
  assert.equal(zstdDecompressSync(moved).toString('utf8').split('\n')[0], JSON.stringify({ id: 's1', cwd: target }));
});

test('搬不动时带回可判断的原因', async () => {
  const result = await relocateSessionDetailed({ registry: { list: () => [] }, persistence: {} } as unknown as RelocateDeps, 's1', 'missing');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no-target');
});

test('跨目录搬迁必须正式落盘：目标实体与域表共享记录时不能靠内存预埋蒙混', async t => {
  // 用真实 WorkspaceEntity 复现宿主契约：域表 put 存的是调用方同一对象引用，mutate 的 fn 收到的
  // 就是这份缓存。预埋若直接 unshift 共享对象，fn 看到会话已登记会原样返回 current，
  // unchanged 哨兵吞掉写入与 domain/changed——官方工作区流收不到归属变更，会话只能显示在「未分组」。
  const specifier = '@deepseek-ai/dsh-workspace/src/entity.ts';
  type EntityCtor = new (
    host: Record<string, unknown>, id: string,
    record: { path: string; title: string; sessionIds: string[]; createdAt: string; updatedAt: string },
  ) => {
    id: string; path: string; sessionIds: readonly string[];
    attachSession(sessionId: string): Promise<void>;
    detachSession(sessionId: string): Promise<void>;
  };
  const { WorkspaceEntity } = await import(specifier) as { WorkspaceEntity: EntityCtor };
  const durable = new Map<string, { path: string; title: string; sessionIds: string[]; createdAt: string; updatedAt: string }>();
  const writes: string[] = [];
  const sessionPaths = new Map<string, string>();
  const table = {
    // 与 KvTableImpl.update 同语义：fn 拿到缓存的同一对象，写入即发出 domain/changed。
    update: async (id: string, fn: (current: {
      path: string; title: string; sessionIds: string[]; createdAt: string; updatedAt: string;
    }) => unknown) => {
      const current = durable.get(id);
      if (!current) throw new Error('missing-key');
      const next = fn(current) as typeof current;
      durable.set(id, next);
      writes.push(id);
      return next;
    },
  };
  const host = {
    table: () => table,
    candidateMatches: (id: string, path: string) => sessionPaths.get(id) === path,
    // 预埋生效时 attach 跳过校验；走到这里说明预埋失败，直接让用例炸掉。
    readSessionHeader: async () => { throw new Error('attach 不应再读会话头校验'); },
    rememberSessionPath: (id: string, path: string) => sessionPaths.set(id, path),
  };
  const root = await mkdtemp(join(tmpdir(), 'dsh-relocate-entity-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'src'), target = join(root, 'dst');
  await mkdir(source); await mkdir(target);
  const id = 'session-e1';
  await writeFile(join(source, 'session.v4.jsonl.zstd'),
    Buffer.concat([frame(`{"id":${JSON.stringify(id)},"cwd":${JSON.stringify(source)}}\n`), frame('{"ev":"a"}\n')]));
  const sourceWorkspace = { workspaceId: 'w1', path: source, sessionIds: [id],
    detachSession: async () => { sourceWorkspace.sessionIds = sourceWorkspace.sessionIds.filter(x => x !== id); } };
  const record = { path: target, title: 'dst', sessionIds: [] as string[], createdAt: 't0', updatedAt: 't0' };
  durable.set('w2', record);
  const targetEntity = new WorkspaceEntity(host, 'w2', record);
  const deps = {
    registry: { list: () => [sourceWorkspace, targetEntity], sessionPaths },
    persistence: { locate: ({ cwd }: { cwd: string }) => ({ path: join(cwd, 'session.v4.jsonl.zstd') }) },
  } as unknown as RelocateDeps;
  assert.equal(await relocateSession(deps, id, 'w2'), true);
  assert.ok(writes.includes('w2'), '目标工作区必须正式落盘一次，否则官方工作区流收不到归属变更');
  assert.deepEqual(durable.get('w2')!.sessionIds, [id]);
  assert.notEqual(durable.get('w2')!.updatedAt, 't0', '正式落盘必须刷新 updatedAt');
  assert.deepEqual(sourceWorkspace.sessionIds, []);
});
test('会话目录名与宿主编码一致：空格/中文转义、去前导短横、超长截断', () => {
  assert.equal(sessionProjectKey('C:\\Users\\a b'), '--C-Users-a~0020b--');
  assert.equal(sessionProjectKey('/home/x'), '--home-x--');
  assert.equal(sessionProjectKey('/x'), '--x--', '前导短横不能连成三个');
  assert.equal(sessionProjectKey('/' + 'a'.repeat(400) + 'bc').length, 251 + 4);
  // sessionDirectory 会 path.resolve(root)；POSIX 把盘符路径当相对路径解析是预期行为，用例按当前平台取绝对根。
  const root = process.platform === 'win32' ? 'C:\\home' : '/home';
  const cwd = process.platform === 'win32' ? 'C:\\Users\\a b' : '/home/a b';
  assert.equal(sessionDirectory(root, cwd, 'session-1'), join(root, 'sessions', sessionProjectKey(cwd), 'session-1'));
});

test('搬迁按完整会话 id 读写宿主索引，回滚不删真实条目', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-relocate-prefix-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = root;
  t.after(() => { if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous; });
  const source = join(root, 'src'), target = join(root, 'dst');
  await mkdir(source); await mkdir(target);
  const id = 'session-full';
  const file = join(sessionDirectory(root, source, id), SESSION_LOG);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, Buffer.concat([frame(`{"id":${JSON.stringify(id)},"cwd":${JSON.stringify(source)}}\n`), frame('{"ev":"a"}\n')]));
  const sourceWorkspace = { workspaceId: 'w1', path: source, sessionIds: [id], detachSession: async () => {} };
  const failAttach = { workspaceId: 'w2', path: target, sessionIds: [] as string[],
    attachSession: async () => { throw new Error('attach failed'); } };
  const sessionPaths = new Map<string, string>([[id, source]]);
  const registry = { list: () => [sourceWorkspace, failAttach], readSessionHeader: async () => ({ id, cwd: source }), sessionPaths };
  const deps = { registry, persistence: {} } as unknown as RelocateDeps;
  const result = await relocateSessionDetailed(deps, id, 'w2');
  assert.equal(result.ok, false);
  assert.equal(sessionPaths.get(id), source, '失败后必须把带前缀的索引还原回原处');
  assert.equal(sessionPaths.has('full'), false, '不能凭空写出裸 id 的键');
  assert.equal(await readFile(file).then(() => true), true, '会话文件留在原目录');
});

test('崩溃留下的搬移备份按会话头还原', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-relocate-recover-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = root;
  t.after(() => { if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous; });
  const origin = join(root, 'proj'), other = join(root, 'other');
  const id = 'session-crash';
  const backup = join(root, 'sessions', sessionProjectKey(other), '.workbase-relocate-1-2');
  await mkdir(backup, { recursive: true });
  await writeFile(join(backup, SESSION_LOG),
    Buffer.concat([frame(`{"id":${JSON.stringify(id)},"cwd":${JSON.stringify(origin)}}\n`), frame('{"ev":"a"}\n')]));
  const repaired = await recoverRelocateBackups({} as RelocateDeps);
  assert.deepEqual(repaired, [id]);
  const restored = join(sessionDirectory(root, origin, id), SESSION_LOG);
  assert.equal(await readFile(restored).then(() => true), true, '会话回到头里记的原目录');
  assert.equal(await readFile(join(backup, SESSION_LOG)).then(() => true, () => false), false, '备份目录已被清掉');

  const done = join(root, 'sessions', sessionProjectKey(other), '.workbase-relocate-3-4');
  await mkdir(done, { recursive: true });
  await writeFile(join(done, SESSION_LOG),
    Buffer.concat([frame(`{"id":${JSON.stringify(id)},"cwd":${JSON.stringify(origin)}}\n`), frame('{"ev":"b"}\n')]));
  assert.deepEqual(await recoverRelocateBackups({} as RelocateDeps), [], '目标位置已有会话时只清备份');
  assert.equal(await readFile(join(done, SESSION_LOG)).then(() => true, () => false), false);
});
