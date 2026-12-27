import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caller, CONNECTION_FAILED, fitsRequestLimit, INCOMPATIBLE_PLUGIN, MISSING_SERVER } from '../src/client/api.js';
import type { RpcPort } from '../src/client/api.js';
import { RPC_CHANNEL, RPC_ENDPOINT } from '../src/shared/commands.js';
import type { Command } from '../src/shared/commands.js';
import { MAX_RPC_REQUEST_BYTES } from '../src/shared/project-rules.js';

// 这里只关心体积，不关心命令字段是否齐全，按体积样本构造即可。
const command = (value: Record<string, unknown>) => value as unknown as Command;
const envelopeBytes = (value: Record<string, unknown>, method: string) => Buffer.byteLength(JSON.stringify({
  type: 'client-request',
  rpcId: '00000000-0000-4000-8000-000000000000',
  method,
  payload: value,
}));

test('请求体积判定与实际信封字节数一致，且不会把超限请求放过去', () => {
  const cases = [
    { op: 'snapshot' },
    { op: 'extensions', module: 'rss', method: 'snapshot', input: { query: '订阅' } },
    { op: 'submit-message', text: `emoji 😀 与汉字 ${'x'.repeat(1024)}` },
  ];
  for (const value of cases) {
    const limit = envelopeBytes(value, RPC_ENDPOINT);
    assert.equal(fitsRequestLimit(command(value), RPC_ENDPOINT, limit), true);
    assert.equal(fitsRequestLimit(command(value), RPC_ENDPOINT, limit - 1), false);
  }
});

test('大体积纯 ASCII 与多字节正文都在上限处被拦下', () => {
  const ascii = { op: 'submit-message', text: 'a'.repeat(MAX_RPC_REQUEST_BYTES) };
  assert.equal(fitsRequestLimit(command(ascii), RPC_ENDPOINT, MAX_RPC_REQUEST_BYTES), false);
  const cjk = { op: 'submit-message', text: '汉'.repeat(Math.ceil(MAX_RPC_REQUEST_BYTES / 2)) };
  assert.equal(fitsRequestLimit(command(cjk), RPC_ENDPOINT, MAX_RPC_REQUEST_BYTES), false);
  const small = { op: 'submit-message', text: '汉'.repeat(16) };
  assert.equal(fitsRequestLimit(command(small), RPC_ENDPOINT, envelopeBytes(small, RPC_ENDPOINT)), true);
});

test('孤立代理不会让体积判定低估真实字节数', () => {
  const value = { op: 'submit-message', text: `\ud800${'x'.repeat(8)}` };
  const actual = envelopeBytes(value, RPC_ENDPOINT);
  assert.equal(fitsRequestLimit(command(value), RPC_ENDPOINT, actual), true);
  assert.equal(fitsRequestLimit(command(value), RPC_ENDPOINT, actual - 1), false);
});

// 服务端插件没加载时宿主只剩 404，报错要能照着做；其他失败照旧透出，别把真实原因藏起来。
const port = (call: RpcPort['call']): RpcPort => ({ call });
const NOT_FOUND = `transport failure for ${RPC_CHANNEL}/${RPC_ENDPOINT}: HTTP 404`;
const isMissing = (error: unknown) => error instanceof Error && error.message === MISSING_SERVER;
const ask = (call: RpcPort['call']) => caller(port(call))(command({ op: 'snapshot' }));

test('404 传输错误换成要重启的说明，两种失败形态都覆盖', async () => {
  await assert.rejects(ask(async () => { throw new Error(NOT_FOUND); }), isMissing);
  await assert.rejects(ask(async () => ({ ok: false, error: { message: NOT_FOUND } })), isMissing);
});

test('其他状态码与业务错误原样透出，成功值照常返回', async () => {
  await assert.rejects(ask(async () => { throw new Error(`transport failure for ${RPC_CHANNEL}/${RPC_ENDPOINT}: HTTP 500`); }), /HTTP 500/);
  await assert.rejects(ask(async () => ({ ok: false, error: { message: '参数不合法，请检查输入' } })), /参数不合法/);
  assert.equal(await ask(async () => ({ ok: true, value: 'ok' })), 'ok');
});

test('404 时优先采用宿主插件管理给出的不兼容诊断，避免误导用户反复重启', async () => {
  const incompatible = caller(port(async () => { throw new Error(NOT_FOUND); }), async () => INCOMPATIBLE_PLUGIN);
  await assert.rejects(incompatible(command({ op: 'snapshot' })), /版本不兼容/);
  const fallback = caller(port(async () => ({ ok: false, error: { message: NOT_FOUND } })), async () => {
    throw new Error('诊断服务不可用');
  });
  await assert.rejects(fallback(command({ op: 'snapshot' })), isMissing);
});

test('宿主连接失败映射为可读的连接错误，不把 Failed to fetch 直接抛给界面', async () => {
  const connection = (message: string) => caller(port(async () => { throw new TypeError(message); }));
  await assert.rejects(connection('Failed to fetch')(command({ op: 'snapshot' })), new RegExp(CONNECTION_FAILED));
  await assert.rejects(connection('Load failed')(command({ op: 'snapshot' })), new RegExp(CONNECTION_FAILED));
  await assert.rejects(caller(port(async () => ({ ok: false, error: { message: 'Failed to fetch' } })))(
    command({ op: 'snapshot' })), new RegExp(CONNECTION_FAILED));
});