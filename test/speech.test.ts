import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Speech, type SpeechVault } from '../src/server/speech.js';
import { speechCloneFetch } from '../src/server/speech-fetch.js';
import { defaultSpeech, speechConfigSchema } from '../src/shared/speech.js';
import { SpeechSave } from '../src/client/speech-save.js';
import { SpeechTurns } from '../src/client/speech-turns.js';

test('播报配置凭据保持私有，版本冲突拒绝覆盖，请求不跟随重定向', async () => {
  let record: unknown;
  const vault: SpeechVault = {
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  };
  let request: RequestInit | undefined;
  const speech = new Speech(() => vault, async (_url, init) => {
    request = init;
    return new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'audio/mpeg' } });
  });
  const initial = await speech.status();
  const saved = await speech.save(initial.version, { ...defaultSpeech(), provider: 'compatible', enabled: true,
    endpoint: 'https://example.com/v1/audio/speech' }, 'private-key');
  assert.equal(saved.hasKey, true);
  assert.ok(!JSON.stringify(saved).includes('private-key'));
  await assert.rejects(speech.save(initial.version, saved.config), /外部修改/);
  const audio = await speech.synthesize('你好', new AbortController().signal);
  assert.equal(audio.mime, 'audio/mpeg');
  assert.equal(request?.redirect, 'error');
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer private-key');
});

test('禁用与错误响应不返回音频或服务端秘密', async () => {
  let record: unknown;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async () => new Response('provider-secret', { status: 401 }));
  await assert.rejects(speech.synthesize('hello', new AbortController().signal), /未启用/);
  const status = await speech.status();
  await speech.save(status.version, { ...defaultSpeech(), provider: 'compatible', enabled: true, endpoint: 'https://example.com/speech' });
  await assert.rejects(speech.synthesize('hello', new AbortController().signal), error =>
    error instanceof Error && /401/.test(error.message) && !error.message.includes('provider-secret'));
});

test('手动播放可使用已关闭自动播报的配置，默认合成仍拒绝，未配置仍拒绝', async () => {
  let record: unknown;
  let requests = 0;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async () => { requests++; return new Response(new Uint8Array([1]), { headers: { 'content-type': 'audio/mpeg' } }); });
  const signal = new AbortController().signal;
  await assert.rejects(speech.synthesize('回复', signal, true), /未启用/);
  await speech.save(null, { ...defaultSpeech(), provider: 'compatible', endpoint: 'https://example.com/speech' });
  await assert.rejects(speech.synthesize('回复', signal), /未启用/);
  await speech.synthesize('回复', signal, true);
  assert.equal(requests, 1);
});

test('超大音频在读流时终止，无凭据服务时不另存敏感配置', async () => {
  await assert.rejects(new Speech(() => undefined).save(null, defaultSpeech(), 'secret'), /凭据存储不可用/);
  let record: unknown;
  let cancelled = false;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(8 * 1024 * 1024));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'audio/mpeg' } }));
  await speech.save(null, { ...defaultSpeech(), provider: 'compatible', enabled: true, endpoint: 'https://example.com/speech' });
  await assert.rejects(speech.synthesize('hello', new AbortController().signal), /大小上限/);
  assert.equal(cancelled, true);
});

test('仅完整回合播报正文，工具中间输出、推理、取消和重复事件不触发', () => {
  const turns = new SpeechTurns();
  const event = (type: string, seq: number, data: unknown) => ({ type: 'event' as const, event: { type, seq, data } });
  const first = event('assistant/message', 2, { turn: 1, message: { content: [
    { type: 'text', text: '完成' }, { type: 'reasoning', text: '内部推理' },
  ] } });
  assert.equal(turns.accept(first), undefined);
  const end = event('turn/end', 3, { turn: 1, reason: { kind: 'completed' } });
  assert.equal(turns.accept(end), '完成');
  assert.equal(turns.accept(end), undefined);
  turns.accept(event('assistant/message', 4, { turn: 2, interrupted: true, message: { content: [{ type: 'text', text: '取消片段' }] } }));
  assert.equal(turns.accept(event('turn/end', 5, { turn: 2, reason: { kind: 'aborted' } })), undefined);
});

test('新配置默认官方TTS，旧配置继续使用兼容协议', async () => {
  assert.equal(defaultSpeech().provider, 'deepseek');
  assert.equal(defaultSpeech().endpoint, 'https://api.deepseek.com/v1/tools/tts');
  assert.equal(defaultSpeech().voice, 'stella');
  const legacy = { enabled: true, endpoint: 'https://example.com/speech', model: 'custom', voice: 'alloy', speed: 1.5 };
  assert.equal(speechConfigSchema.parse(legacy).provider, 'compatible');
  let record: unknown = { kind: 'grant', payload: { config: legacy, key: 'legacy-key' } };
  let body: unknown;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async (_url, init) => {
    body = JSON.parse(String(init?.body));
    return new Response(new Uint8Array([1]), { headers: { 'content-type': 'audio/mpeg' } });
  });
  await speech.synthesize('hello', new AbortController().signal);
  assert.deepEqual(body, { model: 'custom', voice: 'alloy', speed: 1.5, input: 'hello', response_format: 'mp3' });
});

test('官方TTS使用Bearer与WAV协议，音色和Markdown选项按配置发送', async () => {
  let record: unknown; let endpoint: unknown; let request: RequestInit | undefined;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async (url, init) => {
    endpoint = url; request = init;
    return new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'audio/wav' } });
  });
  await speech.save(null, { ...defaultSpeech(), enabled: true, voice: 'tide', filterMarkdown: false }, 'test-key');
  const audio = await speech.synthesize('**你好**', new AbortController().signal);
  assert.equal(endpoint, 'https://api.deepseek.com/v1/tools/tts');
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(String(request?.body)), { text: '**你好**', voice_id: 'tide', format: 'wav', filter_markdown: false });
  assert.equal(audio.mime, 'audio/wav');
  assert.equal(request?.redirect, 'error');
});

test('官方TTS拒绝缺密钥、非法音色及超计费字符，边界内文本可合成', async () => {
  let record: unknown; let requests = 0;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async () => {
    requests++;
    return new Response(new Uint8Array([1]), { headers: { 'content-type': 'audio/wav' } });
  });
  await assert.rejects(speech.save(null, { ...defaultSpeech(), enabled: true }), /DeepSeek API Key/);
  assert.equal(record, undefined);
  assert.equal(speechConfigSchema.safeParse({ ...defaultSpeech(), voice: 'alloy' }).success, false);
  await speech.save(null, { ...defaultSpeech(), enabled: true }, 'test-key');
  await assert.rejects(speech.synthesize('汉'.repeat(5001), new AbortController().signal), /10000/);
  await assert.rejects(speech.synthesize(' '.repeat(5), new AbortController().signal), /朗读/);
  assert.equal(requests, 0);
  await speech.synthesize('汉'.repeat(5000), new AbortController().signal);
  await speech.synthesize('a'.repeat(10000), new AbortController().signal);
  assert.equal(requests, 2);
  const status = await speech.status();
  await assert.rejects(speech.save(status.version, status.config, undefined, true), /DeepSeek API Key/);
  assert.equal((await speech.status()).hasKey, true);
});

test('自定义云端试听复用已保存密钥并按草稿参数请求', async () => {
  let record: unknown; let request: { url: unknown; init: RequestInit } | undefined;
  const vault: SpeechVault = {
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  };
  const speech = new Speech(() => vault, async (url, init) => {
    request = { url, init: init! };
    return new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'audio/mpeg' } });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' };
  await speech.save(null, config, 'saved-key');
  const audio = await speech.preview({ ...config, voice: 'cloned-voice', speed: 1.5 }, undefined, new AbortController().signal);
  assert.equal(audio.mime, 'audio/mpeg');
  assert.equal(request?.url, 'https://example.com/v1/audio/speech');
  assert.equal((request?.init.headers as Record<string, string>).Authorization, 'Bearer saved-key');
  assert.deepEqual(JSON.parse(String(request?.init.body)), {
    model: 'tts-1', voice: 'cloned-voice', speed: 1.5, input: '你好，这是语音朗读的试听。', response_format: 'mp3',
  });
});

test('自定义云端语音克隆只上传语音文件并拒绝不兼容输入', async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const speech = new Speech(() => undefined, async (url, init) => {
    requests.push({ url: String(url), init: init! });
    return Response.json({ id: 'voice_abc' });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' };
  const sample = { name: 'sample.wav', mime: 'audio/wav', data: Buffer.from([1, 2, 3]).toString('base64') };
  const result = await speech.cloneVoice({ config, sample }, new AbortController().signal);
  assert.deepEqual(result, { voice: 'voice_abc' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, 'https://example.com/v1/audio/voices');
  assert.equal(requests[0]!.init.redirect, 'error');
  const voiceForm = requests[0]!.init.body as FormData;
  assert.equal(voiceForm.get('name'), 'sample');
  assert.equal((voiceForm.get('audio_sample') as File).name, 'sample.wav');
  assert.equal(voiceForm.get('consent'), null);
  await assert.rejects(speech.cloneVoice({ config: defaultSpeech(), sample }, new AbortController().signal), /不支持自定义音色克隆/);
  await assert.rejects(speech.cloneVoice({ config: { ...config, endpoint: 'https://example.com/custom' }, sample }, new AbortController().signal), /\/speech 结尾/);
  await assert.rejects(speech.cloneVoice({ config, sample: { ...sample, mime: 'audio/zip' } }, new AbortController().signal), /仅支持/);
  await assert.rejects(speech.cloneVoice({ config, sample: { ...sample, data: 'A'.repeat(14 * 1024 * 1024) } }, new AbortController().signal), /10MiB/);
});

test('自定义云端语音克隆使用草稿密钥并接受 voice_id 返回', async () => {
  let calls = 0; let request: RequestInit | undefined;
  const speech = new Speech(() => undefined, async (_url, init) => {
    calls++; request = init;
    return Response.json({ voice_id: 'voice_only' });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' };
  const sample = { name: 'me.mp3', mime: 'audio/mpeg', data: Buffer.from([1]).toString('base64') };
  assert.deepEqual(await speech.cloneVoice({ config, sample, key: 'draft-key' }, new AbortController().signal), { voice: 'voice_only' });
  assert.equal(calls, 1);
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer draft-key');
});

test('语音克隆失败不返回供应方正文或密钥', async () => {
  const speech = new Speech(() => undefined, async () => new Response('provider-secret', { status: 401 }));
  const config = { ...defaultSpeech(), provider: 'compatible' as const, endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' };
  const sample = { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([1]).toString('base64') };
  await assert.rejects(speech.cloneVoice({ config, sample, key: 'private-key' }, new AbortController().signal), error =>
    error instanceof Error && /401/.test(error.message) && !error.message.includes('provider-secret') && !error.message.includes('private-key'));
});

test('语音克隆路由校验请求并返回创建的音色', async () => {
  const speech = new Speech(() => undefined, async () => Response.json({ id: 'voice_route' }));
  const config = { ...defaultSpeech(), provider: 'compatible' as const, endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' };
  const payload = { config, sample: { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([1]).toString('base64') } };
  const invalidType = await speechCloneFetch(speech, new Request('http://localhost/api/workbase/speech-clone', { method: 'POST', body: '{}' }));
  assert.equal(invalidType.status, 415);
  const invalid = await speechCloneFetch(speech, new Request('http://localhost/api/workbase/speech-clone', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sample: payload.sample }),
  }));
  assert.equal(invalid.status, 400);
  const ok = await speechCloneFetch(speech, new Request('http://localhost/api/workbase/speech-clone', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { voice: 'voice_route' });
});

test('语音草稿试听调用预览接口并播放、结束或停止时释放音频', async () => {
  const commands: unknown[] = [];
  const originalAudio = (globalThis as { Audio?: unknown }).Audio;
  const originalCreate = URL.createObjectURL; const originalRevoke = URL.revokeObjectURL;
  let player: { onended: (() => void) | null; onerror: (() => void) | null; paused: boolean } | undefined;
  let revoked = 0;
  (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:preview';
  (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => { revoked++; };
  class FakeAudio {
    onended: (() => void) | null = null; onerror: (() => void) | null = null; paused = false;
    constructor(public src: string) { player = this; }
    play() { return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  (globalThis as { Audio?: unknown }).Audio = FakeAudio;
  try {
    const save = new SpeechSave(async command => { commands.push(command); return { mime: 'audio/wav', data: Buffer.from([1, 2]).toString('base64') }; }, () => {});
    save.key = 'draft-key';
    await save.togglePreview();
    assert.equal(save.previewBusy, false);
    assert.equal(save.previewPlaying, true);
    const command = commands[0] as { op: string; key?: string; config: { provider: string } };
    assert.equal(command.op, 'speech-preview');
    assert.equal(command.key, 'draft-key');
    assert.equal(command.config.provider, 'deepseek');
    assert.ok(player);
    player!.onended?.();
    assert.equal(save.previewPlaying, false);
    assert.equal(player!.paused, true);
    assert.equal(revoked, 1);
  } finally {
    if (originalAudio === undefined) delete (globalThis as { Audio?: unknown }).Audio;
    else (globalThis as { Audio?: unknown }).Audio = originalAudio;
    URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke;
  }
});

test('语音草稿克隆成功后把返回音色写回草稿', async () => {
  const requests: { url: string; body: { config: { provider: string }; sample: { name: string } } }[] = [];
  const status = { config: { ...defaultSpeech(), provider: 'compatible' as const,
    endpoint: 'https://example.com/v1/audio/speech', voice: 'alloy' }, version: null, hasKey: false, available: true };
  const save = new SpeechSave(async () => status, () => {}, async (url, init) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return Response.json({ voice: 'voice_cloned' });
  });
  await save.load();
  const ok = await save.cloneVoice({ sample: { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([1]).toString('base64') } });
  assert.equal(ok, true);
  assert.equal(save.config.voice, 'voice_cloned');
  assert.equal(requests[0]!.url, 'api/workbase/speech-clone');
  assert.equal(requests[0]!.body.config.provider, 'compatible');
  assert.equal(requests[0]!.body.sample.name, 'me.wav');
});

test('小米 MiMo 使用 api-key 与 chat/completions 协议并解析 base64 音频', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const speech = new Speech(() => undefined, async (url, init) => {
    request = { url: String(url), init: init! };
    return Response.json({ choices: [{ message: { audio: { data: Buffer.from([1, 2, 3]).toString('base64') } } }] });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'mimo' as const,
    endpoint: 'https://api.xiaomimimo.com/v1/chat/completions', model: 'mimo-v2.5-tts', voice: 'mimo_default' };
  const audio = await speech.preview(config, 'mimo-key', new AbortController().signal);
  assert.equal(audio.mime, 'audio/wav');
  const bytes = Buffer.from(audio.data, 'base64');
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
  assert.equal((request?.init.headers as Record<string, string>)['api-key'], 'mimo-key');
  assert.deepEqual(JSON.parse(String(request?.init.body)), {
    model: 'mimo-v2.5-tts', stream: false, messages: [{ role: 'assistant', content: '你好，这是语音朗读的试听。' }],
    audio: { format: 'wav', voice: 'mimo_default' },
  });
});

test('MiniMax 使用 t2a_v2 协议并解析 hex 音频', async () => {
  let request: RequestInit | undefined;
  const speech = new Speech(() => undefined, async (_url, init) => {
    request = init;
    return Response.json({ data: { audio: '010203' }, base_resp: { status_code: 0 } });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'minimax' as const,
    endpoint: 'https://api.minimaxi.com/v1/t2a_v2', model: 'speech-2.8-hd', voice: 'male-qn-qingse', speed: 1.5 };
  const audio = await speech.preview(config, 'minimax-key', new AbortController().signal);
  assert.equal(audio.mime, 'audio/mpeg');
  assert.deepEqual([...Buffer.from(audio.data, 'base64')], [1, 2, 3]);
  const body = JSON.parse(String(request?.body));
  assert.equal(body.model, 'speech-2.8-hd');
  assert.equal(body.voice_setting.voice_id, 'male-qn-qingse');
  assert.equal(body.voice_setting.speed, 1.5);
  assert.equal(body.output_format, 'hex');
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer minimax-key');
});

test('火山引擎使用 X-Api-Key、资源 ID 与 JSON 序列响应', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const speech = new Speech(() => undefined, async (url, init) => {
    request = { url: String(url), init: init! };
    return new Response('{"code":0,"data":"AQ=="}\n{"code":0,"data":"Ag=="}\n{"code":20000000,"data":null}',
      { headers: { 'content-type': 'application/json' } });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'volcengine' as const,
    endpoint: 'https://openspeech.bytedance.com/api/v3/tts/unidirectional', model: 'seed-tts-2.0', voice: 'zh_male_M392_conversation_wvae_bigtts' };
  const audio = await speech.preview(config, 'volc-key', new AbortController().signal);
  assert.deepEqual([...Buffer.from(audio.data, 'base64')], [1, 2]);
  const headers = request?.init.headers as Record<string, string>;
  assert.equal(headers['X-Api-Key'], 'volc-key');
  assert.equal(headers['X-Api-Resource-Id'], 'seed-tts-2.0');
  const body = JSON.parse(String(request?.init.body));
  assert.equal(body.req_params.speaker, 'zh_male_M392_conversation_wvae_bigtts');
  assert.equal(body.req_params.audio_params.format, 'mp3');
});

test('硅基流动语音克隆按 uploads/audio/voice 提交 data URI 并读取 uri', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const speech = new Speech(() => undefined, async (url, init) => {
    request = { url: String(url), init: init! };
    return Response.json({ uri: 'speech:me:123' });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'siliconflow' as const,
    endpoint: 'https://api.siliconflow.cn/v1/audio/speech', model: 'FunAudioLLM/CosyVoice2-0.5B', voice: 'FunAudioLLM/CosyVoice2-0.5B:alex' };
  const sample = { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([1, 2]).toString('base64') };
  const result = await speech.cloneVoice({ config, key: 'sf-key', sample }, new AbortController().signal);
  assert.deepEqual(result, { voice: 'speech:me:123' });
  assert.equal(request?.url, 'https://api.siliconflow.cn/v1/uploads/audio/voice');
  const body = JSON.parse(String(request?.init.body));
  assert.equal(body.model, 'FunAudioLLM/CosyVoice2-0.5B');
  assert.equal(body.customName, 'me');
  assert.equal(body.audio, 'data:audio/wav;base64,AQI=');
  assert.equal((request?.init.headers as Record<string, string>).Authorization, 'Bearer sf-key');
});

test('高级协议可覆盖鉴权请求头、附加请求头、请求体模板与响应字段', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const speech = new Speech(() => undefined, async (url, init) => {
    request = { url: String(url), init: init! };
    return Response.json({ result: { audio: Buffer.from([9, 8]).toString('base64') } });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'custom' as const,
    endpoint: 'https://example.com/tts', model: 'voice-model', voice: 'voice-a',
    protocol: { authHeader: 'x-token', authPrefix: 'raw' as const, extraHeaders: [{ name: 'X-Test', value: '1' }],
      bodyTemplate: '{"text":"{{text}}","model":"{{model}}","voice":"{{voice}}","speed":{{speed}}}',
      responseType: 'json-base64' as const, responsePath: 'result.audio' } };
  const audio = await speech.preview(config, 'token-key', new AbortController().signal);
  assert.deepEqual([...Buffer.from(audio.data, 'base64')], [9, 8]);
  const headers = request?.init.headers as Record<string, string>;
  assert.equal(headers['x-token'], 'token-key');
  assert.equal(headers['X-Test'], '1');
  assert.deepEqual(JSON.parse(String(request?.init.body)), {
    text: '你好，这是语音朗读的试听。', model: 'voice-model', voice: 'voice-a', speed: 1,
  });
});

test('DeepSeek 拒绝自动克隆，自定义克隆地址可覆盖', async () => {
  const speech = new Speech(() => undefined, async () => Response.json({ voice: { id: 'voice-x' } }));
  const sample = { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([1]).toString('base64') };
  await assert.rejects(speech.cloneVoice({ config: defaultSpeech(), sample }, new AbortController().signal), /不支持自定义音色克隆/);
  const custom = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'custom' as const,
    endpoint: 'https://example.com/tts', model: 'tts-1', voice: 'alloy',
    protocol: { cloneUrl: 'https://example.com/clone', cloneField: 'file', cloneResponsePath: 'voice.id' } };
  const result = await speech.cloneVoice({ config: custom, sample }, new AbortController().signal);
  assert.deepEqual(result, { voice: 'voice-x' });
});

test('MiniMax 语音克隆先上传文件再创建音色', async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const speech = new Speech(() => undefined, async (url, init) => {
    requests.push({ url: String(url), init: init! });
    if (String(url).endsWith('/v1/files/upload')) return Response.json({ file: { file_id: 12345 }, base_resp: { status_code: 0 } });
    return Response.json({ base_resp: { status_code: 0 } });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'minimax' as const,
    endpoint: 'https://api.minimaxi.com/v1/t2a_v2', model: 'speech-2.8-hd', voice: 'male-qn-qingse' };
  const sample = { name: 'me.mp3', mime: 'audio/mpeg', data: Buffer.from([1, 2]).toString('base64') };
  const result = await speech.cloneVoice({ config, key: 'mm-key', sample }, new AbortController().signal);
  assert.match(result.voice, /^wb[0-9a-f]{16}$/);
  assert.equal(requests.length, 2);
  assert.equal(requests[0]!.url, 'https://api.minimaxi.com/v1/files/upload');
  const uploadForm = requests[0]!.init.body as FormData;
  assert.equal(uploadForm.get('purpose'), 'voice_clone');
  assert.equal((uploadForm.get('file') as File).name, 'me.mp3');
  assert.equal((requests[0]!.init.headers as Record<string, string>).Authorization, 'Bearer mm-key');
  assert.equal(requests[1]!.url, 'https://api.minimaxi.com/v1/voice_clone');
  const created = JSON.parse(String(requests[1]!.init.body));
  assert.equal(created.file_id, 12345);
  assert.equal(created.voice_id, result.voice);
});

test('豆包语音克隆提交音色训练请求并返回音色 ID', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const speech = new Speech(() => undefined, async (url, init) => {
    request = { url: String(url), init: init! };
    return Response.json({ code: 0, speaker_id: 'S_test_voice' });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'volcengine' as const,
    endpoint: 'https://openspeech.bytedance.com/api/v3/tts/unidirectional', model: 'seed-tts-2.0', voice: 'zh_male_M392_conversation_wvae_bigtts' };
  const sample = { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([7, 8]).toString('base64') };
  const result = await speech.cloneVoice({ config, key: 'volc-key', sample }, new AbortController().signal);
  assert.deepEqual(result, { voice: 'S_test_voice', model: 'seed-icl-2.0' });
  assert.equal(request?.url, 'https://openspeech.bytedance.com/api/v3/tts/voice_clone');
  const headers = request?.init.headers as Record<string, string>;
  assert.equal(headers['X-Api-Key'], 'volc-key');
  assert.ok(headers['X-Api-Request-Id']);
  const body = JSON.parse(String(request?.init.body));
  assert.equal(body.speaker_id, 'custom_speaker_id');
  assert.match(body.custom_speaker_id, /^wb[0-9a-f]{16}$/);
  assert.equal(body.audio.format, 'wav');
  assert.equal(body.audio.data, 'Bwg=');
  await assert.rejects(speech.cloneVoice({ config, key: 'volc-key', sample: { ...sample, mime: 'audio/webm' } }, new AbortController().signal), /不支持该音频格式/);
});

test('小米 MiMo 语音克隆保存样本并在合成时提交 data URI', async () => {
  const store = new Map<string, unknown>();
  const vault: SpeechVault = {
    readRecord: async key => store.get(key),
    modifyRecord: async (key, update) => { const next = await update(store.get(key)); store.set(key, next); return next; },
  };
  const requests: string[] = [];
  const speech = new Speech(() => vault, async (_url, init) => {
    requests.push(String(init?.body));
    return Response.json({ choices: [{ message: { audio: { data: Buffer.from([1, 2]).toString('base64') } } }] });
  });
  const config = { ...defaultSpeech(), provider: 'compatible' as const, vendor: 'mimo' as const,
    endpoint: 'https://api.xiaomimimo.com/v1/chat/completions', model: 'mimo-v2.5-tts', voice: 'mimo_default' };
  const sample = { name: 'me.wav', mime: 'audio/wav', data: Buffer.from([9, 8, 7]).toString('base64') };
  const result = await speech.cloneVoice({ config, sample }, new AbortController().signal);
  assert.deepEqual(result, { voice: 'mimo-clone', model: 'mimo-v2.5-tts-voiceclone' });
  await speech.preview({ ...config, model: result.model!, voice: result.voice }, 'mimo-key', new AbortController().signal);
  const body = JSON.parse(requests[0]!);
  assert.equal(body.model, 'mimo-v2.5-tts-voiceclone');
  assert.equal(body.audio.voice, 'data:audio/wav;base64,CQgH');
  const invalid = await speech.cloneVoice({ config, sample: { ...sample, mime: 'audio/ogg' } }, new AbortController().signal)
    .then(() => false, error => error instanceof Error && /仅支持 MP3 或 WAV/.test(error.message));
  assert.equal(invalid, true);
});

test('官方音频流中断时不返回部分音频或转用兼容服务', async () => {
  let record: unknown; let requests = 0;
  const speech = new Speech(() => ({
    readRecord: async () => record,
    modifyRecord: async (_key, update) => { record = await update(record); },
  }), async () => {
    requests++;
    let chunks = 0;
    return new Response(new ReadableStream({
      pull(controller) {
        if (chunks++ === 0) controller.enqueue(new Uint8Array([1]));
        else controller.error(new Error('private-network-error'));
      },
    }), { headers: { 'content-type': 'audio/wav' } });
  });
  await speech.save(null, { ...defaultSpeech(), enabled: true }, 'test-key');
  await assert.rejects(speech.synthesize('hello', new AbortController().signal), /合成失败或超时/);
  assert.equal(requests, 1);
});
