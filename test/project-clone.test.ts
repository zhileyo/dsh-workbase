import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloneTargetName, cloneUrlIssue, cloneProgress } from '../src/shared/project-clone.js';

test('仓库地址只接受 http、https、ssh、git 协议与 git@主机:路径 形式', () => {
  for (const url of ['https://github.com/owner/repo.git', 'http://host/repo', 'ssh://git@host:2222/owner/repo',
    'git://host/repo.git', 'git@github.com:owner/repo.git', 'git@host:repo']) assert.equal(cloneUrlIssue(url), null, url);
  for (const url of ['', '   ', 'github.com/owner/repo', 'C:\\repos\\a', '../a', 'file:///tmp/a', 'ext::sh -c x',
    '--upload-pack=x', 'https://host/repo a', 'git@']) assert.ok(cloneUrlIssue(url), `${url} 应被拒绝`);
  assert.match(cloneUrlIssue('file:///tmp/a')!, /协议/);
  assert.match(cloneUrlIssue('--upload-pack=x')!, /地址/);
});

test('目录名取地址最后一段并去掉尾斜杠与 .git 后缀，用户没改过就跟着地址变', () => {
  assert.equal(cloneTargetName('https://github.com/owner/dsh-workbase.git'), 'dsh-workbase');
  assert.equal(cloneTargetName('https://github.com/owner/dsh-workbase.git/'), 'dsh-workbase');
  assert.equal(cloneTargetName('https://github.com/owner/dsh-workbase'), 'dsh-workbase');
  assert.equal(cloneTargetName('git@github.com:owner/Repo.GIT'), 'Repo');
  assert.equal(cloneTargetName('git@host:repo.git'), 'repo');
  assert.equal(cloneTargetName('ssh://git@host:2222/owner/repo.git'), 'repo');
});

test('目录名推不出合法文件夹名时返回空串，由用户补填', () => {
  for (const url of ['https://github.com/owner/.git', 'git@host:',
    'https://github.com/owner/a?b', 'x']) assert.equal(cloneTargetName(url), '', url);
});

test('克隆进度只读 git --progress 的计数行，其余行作为状态文案', () => {
  assert.equal(cloneProgress(''), null);
  assert.deepEqual(cloneProgress("Cloning into 'x'...\r\n"), { percent: null, message: "Cloning into 'x'..." });
  const stderr = "Cloning into 'x'...\r\nremote: Enumerating objects: 3, done.\r\nReceiving objects:  47% (470/1000), 1.20 MiB | 500 KiB/s\r\n";
  assert.deepEqual(cloneProgress(stderr), { percent: 47, message: 'Receiving objects: 47%' });
  assert.deepEqual(cloneProgress(`${stderr}Receiving objects: 100% (1000/1000), 2.00 MiB | 500 KiB/s, done.\r\nResolving deltas:  0% (0/500)\r\n`),
    { percent: 0, message: 'Resolving deltas: 0%' });
  // git 压缩阶段的行带 remote: 前缀，去掉后同样能读成百分比。
  assert.deepEqual(cloneProgress("remote: Compressing objects: 14% (10/69)\r\n"), { percent: 14, message: 'Compressing objects: 14%' });
  assert.ok(cloneProgress('x'.repeat(500))!.message.length <= 200);
});
