import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Speech, type SpeechVault } from '../src/server/speech.js';
import { readOfficial, splitForOfficial, officialSpeechError, type OfficialTextToSpeech } from '../src/server/speech-official.js';
import { defaultSpeech, speechPlainText } from '../src/shared/speech.js';
import { SpeechSave } from '../src/client/speech-save.js';

const provider = (phase: 'ready' | 'unavailable' = 'ready') => ({
  id: 'deepseek-tts', name: 'DeepSeek', audio: { encoding: 'pcm-s16le' as const, sampleRate: 24000 },
  maxCharacters: 5, voices: ['stella', 'tide'], voice: 'tide',
  availability: phase === 'ready' ? { phase } : { phase, reason: 'sign-in-required' as const },
});
const setup = (calls: { text: string; voice: string }[], phase: 'ready' | 'unavailable' = 'ready') => {
  let record: unknown;
  const configured: string[] = [];
  const service: OfficialTextToSpeech = {
    snapshot: () => ({ providers: [provider(phase)], selected: 'deepseek-tts' }),
    resolve: request => ({ provider: { async *synthesize(input) { calls.push({ text: input.text, voice: input.voice });
      yield new Uint8Array([1, 2, 3]); } }, text: request.text, voice: request.voice ?? 'tide' }),
    synthesize: spec => spec.provider.synthesize({ text: spec.text, voice: spec.voice }, new AbortController().signal),
    configure: async patch => { configured.push(patch.voice); },
  };
  const vault: SpeechVault = { readRecord: async () => record, modifyRecord: async (_key, update) => { record = await update(record); } };
  return { speech: new Speech(() => vault, async () => { throw new Error('不应走自有接口'); }, undefined, () => service), configured };
};

test('官方语音朗读状态按 provider 映射，纯文本过滤与按上限切句', () => {
  assert.equal(readOfficial(undefined), undefined, '未安装官方语音服务时返回 undefined');
  const emptyService: OfficialTextToSpeech = {
    snapshot: () => ({ providers: [], selected: 'deepseek-tts' }),
    resolve: () => { throw new Error('unused'); }, synthesize: () => { throw new Error('unused'); },
  };
  assert.equal(readOfficial(emptyService), undefined, '未注册官方 TTS provider 时按未接入降级');
  const service: OfficialTextToSpeech = {
    snapshot: () => ({ providers: [provider('unavailable')], selected: 'deepseek-tts' }),
    resolve: () => { throw new Error('unused'); }, synthesize: () => { throw new Error('unused'); },
  };
  assert.deepEqual(readOfficial(service)?.status, { state: 'sign-in-required', voice: 'tide', voices: ['stella', 'tide'] });
  const failed = readOfficial({
    snapshot: () => ({ providers: [{
      ...provider('ready'), availability: { phase: 'failed' as const, message: 'provider boot failed' },
    }], selected: 'deepseek-tts' }),
    resolve: () => { throw new Error('unused'); }, synthesize: () => { throw new Error('unused'); },
  });
  assert.deepEqual(failed?.status, { state: 'unavailable', voice: 'tide', voices: ['stella', 'tide'] });
  assert.equal(speechPlainText('**你好** [链接](https://a.b) `x`\n```js\ncode\n```'), '你好 链接');
  assert.deepEqual(splitForOfficial('一二。三四。五', 4), ['一二。', '三四。', '五']);
  assert.deepEqual(splitForOfficial('abcdefgh', 3), ['abc', 'def', 'gh']);
  assert.match(officialSpeechError(Object.assign(new Error('x'), { code: 'rate-limited' })), /过于频繁/);
});

test('官方服务就绪时无需工作台密钥即可启用并流式播报', async () => {
  const calls: { text: string; voice: string }[] = [];
  const { speech } = setup(calls);
  const initial = await speech.status();
  assert.equal(initial.official?.state, 'ready');
  assert.equal(initial.official?.voice, 'tide');
  const saved = await speech.save(initial.version, { ...defaultSpeech(), enabled: true });
  assert.equal(saved.config.enabled, true);
  const response = await speech.openStream(saved.version, new AbortController().signal);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const first = JSON.parse(decoder.decode((await reader.read()).value));
  assert.equal(first.event, 'ready');
  speech.pushStream(first.id, 0, '一二三', true);
  let rest = '';
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    rest += decoder.decode(part.value, { stream: true });
  }
  const frames = rest.trim().split('\n').map(line => JSON.parse(line) as { event: string; data?: string });
  assert.deepEqual(frames.map(frame => frame.event), ['audio', 'end']);
  assert.deepEqual([...Buffer.from(frames[0]!.data!, 'base64')], [1, 2, 3]);
  assert.deepEqual(calls, [{ text: '一二三', voice: 'tide' }]);
});

test('官方语音朗读未登录时拒绝启用与播放，不再要求工作台密钥', async () => {
  const calls: { text: string; voice: string }[] = [];
  const { speech } = setup(calls, 'unavailable');
  const status = await speech.status();
  assert.equal(status.official?.state, 'sign-in-required');
  await assert.rejects(speech.save(status.version, { ...defaultSpeech(), enabled: true }), /登录 DeepSeek 账号/);
  const disabled = await speech.save(status.version, defaultSpeech());
  await assert.rejects(speech.openStream(disabled.version, new AbortController().signal, true), /登录 DeepSeek 账号/);
});

test('草稿保存按官方语音朗读状态决定是否需要工作台密钥', async () => {
  const commands: unknown[] = [];
  const status = (state: 'ready' | 'sign-in-required') => ({ config: defaultSpeech(),
    version: 'v1', hasKey: false, available: true, official: { state, voice: 'tide', voices: ['stella', 'tide'] } });
  const save = new SpeechSave(async command => {
    commands.push(command);
    return command.op === 'speech-status' ? status('ready') : status('ready');
  }, () => {});
  await save.load();
  save.config = { ...save.config, enabled: true };
  assert.equal(await save.flush(), true);
  assert.equal((commands.at(-1) as { op: string }).op, 'speech-save');

  const rejected = new SpeechSave(async command => {
    commands.push(command);
    return command.op === 'speech-status' ? status('sign-in-required') : status('sign-in-required');
  }, () => {});
  await rejected.load();
  rejected.config = { ...rejected.config, enabled: true };
  assert.equal(await rejected.flush(), false);
  assert.match(rejected.error, /登录 DeepSeek 账号/);
});

test('DeepSeek 云端试听走官方 TTS 示例句并转换为 WAV', async () => {
  const calls: { text: string; voice: string }[] = [];
  const { speech } = setup(calls);
  const audio = await speech.preview(defaultSpeech(), undefined, new AbortController().signal);
  assert.deepEqual(calls, [{ text: '你好，这是语音朗读的试听。', voice: 'tide' }]);
  assert.equal(audio.mime, 'audio/wav');
  const bytes = Buffer.from(audio.data, 'base64');
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
  assert.equal(bytes.readUInt32LE(24), 24000);
  assert.deepEqual([...bytes.subarray(44)], [1, 2, 3]);
});

test('DeepSeek 云端试听在官方未登录时拒绝', async () => {
  const calls: { text: string; voice: string }[] = [];
  const { speech } = setup(calls, 'unavailable');
  await assert.rejects(speech.preview(defaultSpeech(), undefined, new AbortController().signal), /登录 DeepSeek 账号/);
  assert.deepEqual(calls, []);
});

test('官方模式音色按宿主列表校验并写回官方配置', async () => {
  const { speech, configured } = setup([]);
  const status = await speech.setOfficialVoice('stella');
  assert.deepEqual(configured, ['stella']);
  assert.equal(status.official?.voice, 'tide', '状态仍以宿主回读为准');
  await assert.rejects(speech.setOfficialVoice('alloy'), /不支持该音色/);
  assert.deepEqual(configured, ['stella']);

  const commands: unknown[] = [];
  const save = new SpeechSave(async command => {
    commands.push(command);
    return { ...status, official: { state: 'ready', voice: 'stella', voices: ['stella', 'tide'] } };
  }, () => {});
  save.status = status;
  await save.setOfficialVoice('stella');
  assert.deepEqual(commands, [{ op: 'speech-official-voice', voice: 'stella' }]);
  assert.equal(save.status.official?.voice, 'stella');
});
