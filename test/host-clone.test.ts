import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, access, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cloneRepository, type GitRunner } from '../src/server/host.js';
import { WorkbaseError } from '../src/shared/model.js';

async function fixture() {
  const parent = await mkdtemp(path.join(tmpdir(), 'wb-clone-'));
  return { parent, target: path.join(parent, 'repo') };
}
const exists = async (p: string) => access(p).then(() => true, () => false);

test('克隆用 --progress 与 -- 隔离地址，进度解析自 stderr，成功后保留目录', async () => {
  const { parent, target } = await fixture();
  const args: string[][] = []; const progress: unknown[] = [];
  const run: GitRunner = async (a, options) => {
    args.push(a);
    options.onStderr("Cloning into 'repo'...\r\nReceiving objects:  47% (470/1000)\r\n");
    options.onStderr("Receiving objects: 100% (1000/1000), done.\r\n");
    return { code: 0, out: '', err: '' };
  };
  assert.equal(await cloneRepository('https://github.com/o/repo.git', target, { run, onProgress: p => progress.push(p) }), target);
  assert.deepEqual(args[0], ['clone', '--progress', '--', 'https://github.com/o/repo.git', target]);
  assert.deepEqual(progress, [{ percent: 47, message: 'Receiving objects: 47%' }, { percent: 100, message: 'Receiving objects: 100%' }]);
  await mkdir(target); assert.equal(await exists(target), true);
});

test('克隆失败只保留 git 的关键错误行，并删除本次创建的目标目录', async () => {
  const { parent, target } = await fixture();
  const run: GitRunner = async (_a, options) => {
    options.onStderr("Cloning into 'repo'...\r\nremote: Enumerating objects: 3, done.\r\n");
    await mkdir(target);
    return { code: 128, out: '', err: "remote: Support for password authentication was removed\nfatal: Authentication failed for 'https://github.com/o/repo.git/'\n" };
  };
  await assert.rejects(cloneRepository('https://github.com/o/repo.git', target, { run }),
    (error: unknown) => error instanceof WorkbaseError && error.code === 'clone-failed' && /Authentication failed/.test(error.message) && !/remote:/.test(error.message));
  assert.equal(await exists(target), false);
  assert.equal(await exists(parent), true);
});

test('取消克隆删除目标目录并报 cancelled；目标已存在时不执行克隆', async () => {
  const { parent, target } = await fixture();
  const controller = new AbortController();
  let calls = 0;
  const run: GitRunner = async (_a, options) => {
    calls++;
    options.signal?.addEventListener('abort', () => {}, { once: true });
    await mkdir(target); controller.abort();
    return { code: -1, out: '', err: '已取消' };
  };
  await assert.rejects(cloneRepository('https://github.com/o/repo.git', target, { run, signal: controller.signal }),
    (error: unknown) => error instanceof WorkbaseError && error.code === 'cancelled');
  assert.equal(await exists(target), false);
  await mkdir(target); await writeFile(path.join(target, 'keep.txt'), 'x');
  await assert.rejects(cloneRepository('https://github.com/o/repo.git', target, { run }),
    (error: unknown) => error instanceof WorkbaseError && error.code === 'directory-exists');
  assert.equal(calls, 1);
  assert.equal(await exists(path.join(target, 'keep.txt')), true);
});

test('git 不可用时给出安装提示而不是空白错误', async () => {
  const { target } = await fixture();
  const run: GitRunner = async () => ({ code: -1, out: '', err: 'git 命令不可用' });
  await assert.rejects(cloneRepository('https://github.com/o/repo.git', target, { run }),
    (error: unknown) => error instanceof WorkbaseError && /git/.test(error.message) && /PATH/.test(error.message));
});
