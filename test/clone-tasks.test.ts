import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloneCompletedMessages, cloneDetailText, cloneElapsedSeconds, cloneInProgress, cloneStatusText } from '../src/client/clone-tasks.js';
import type { CloneTask } from '../src/shared/model.js';

const task = (patch: Partial<CloneTask>): CloneTask => ({ id: 'a', name: 'repo', url: 'u', path: '/p/repo', startedAt: 1, phase: 'cloning', progress: null, ...patch });

test('克隆任务结束只提示一次：成功、失败、取消各说各的，进行中不提示', () => {
  const seen = new Set<string>();
  assert.deepEqual(cloneCompletedMessages(seen, undefined), []);
  const tasks = [task({ id: 'a', phase: 'done', progress: 100, message: '补齐 1 项' }), task({ id: 'b', name: 'x', phase: 'failed', message: 'Authentication failed' }),
    task({ id: 'c', name: 'y', phase: 'cancelled', progress: 10 }), task({ id: 'd', name: 'z', phase: 'cloning', progress: 5 })];
  assert.deepEqual(cloneCompletedMessages(seen, tasks), ['repo 已克隆并添加，补齐 1 项', '克隆 x 失败：Authentication failed', '已取消克隆 y']);
  // 同一批任务再出现、或中途消失后再出现，都按 id 记忆，不重复提示。
  assert.deepEqual(cloneCompletedMessages(seen, tasks), []);
  assert.deepEqual(cloneCompletedMessages(seen, []), []);
  assert.deepEqual(cloneCompletedMessages(seen, tasks), []);
  assert.deepEqual(cloneCompletedMessages(new Set(), [task({ id: 'e', phase: 'done' })]), ['repo 已克隆并添加']);
  assert.deepEqual(cloneCompletedMessages(new Set(), [task({ id: 'f', phase: 'failed' })]), ['克隆 repo 失败']);
});

test('只要有任务在克隆或登记就判定为进行中，用于缩短轮询间隔', () => {
  assert.equal(cloneInProgress(undefined), false);
  assert.equal(cloneInProgress([]), false);
  assert.equal(cloneInProgress([task({ phase: 'done' })]), false);
  assert.equal(cloneInProgress([task({ phase: 'registering', progress: 100 })]), true);
  assert.equal(cloneInProgress([task({ progress: 5 })]), true);
});

test('进度文案带百分比与已用秒数：没有计数行时报「正在克隆」，登记阶段单独一句', () => {
  const started = { startedAt: 1_000_000 };
  assert.equal(cloneStatusText(task({ ...started, progress: 47 }), 1_012_400), '正在克隆 47% · 已用 12 秒');
  assert.equal(cloneStatusText(task({ ...started, progress: null }), 1_003_000), '正在克隆 · 已用 3 秒');
  assert.equal(cloneStatusText(task({ ...started, progress: 100, phase: 'registering' }), 1_060_000), '克隆完成，正在登记项目');
  // 服务端时间可能略微超前，秒数不能是负数。
  assert.equal(cloneElapsedSeconds(task({ startedAt: 1_005_000 }), 1_000_000), 0);
  assert.equal(cloneElapsedSeconds(task({ startedAt: 0 }), 1_000_000), 0);
});

test('git 输出按统一长度裁剪，空消息不占位置', () => {
  assert.equal(cloneDetailText(task({})), '');
  assert.equal(cloneDetailText(task({ message: "Cloning into 'repo'..." })), "Cloning into 'repo'...");
  assert.equal(cloneDetailText(task({ message: 'x'.repeat(300) })).length, 120);
  assert.equal(cloneDetailText(task({ message: 'x'.repeat(300) }), 90).length, 90);
});