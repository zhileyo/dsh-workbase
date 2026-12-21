import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { speechConfigSchema, defaultSpeech, speechTextError, speechCredentialScope, speechVendorOf, SPEECH_AUDIO_MIME_EXTENSIONS,
  SPEECH_AUDIO_MAX_BYTES, SPEECH_PREVIEW_TEXT, type SpeechConfig, type SpeechStatus, type SpeechAudio, type SpeechMedia,
  type SpeechVendor } from '../shared/speech.js';
import { WorkbaseError } from '../shared/model.js';
import { SpeechStream, type SpeechSocketFactory } from './speech-stream.js';
import { OfficialSpeechStream, officialSpeechError, readOfficial, type OfficialTextToSpeech } from './speech-official.js';

const KEY = 'dsh-workbase/speech';
const SAMPLE_KEY = 'dsh-workbase/speech-voice-sample';
const sampleStoreSchema = z.object({
  kind: z.literal('sample'), vendor: z.literal('mimo'), mime: z.string().max(100),
  data: z.string().min(1).max(14 * 1024 * 1024), name: z.string().max(200).optional(),
}).strict();
const MAX_AUDIO = 8 * 1024 * 1024;
const MAX_PREVIEW_AUDIO = 4 * 1024 * 1024;
const PREVIEW_TIMEOUT_MS = 45_000;
const CLONE_TIMEOUT_MS = 120_000;
const CLONE_RESPONSE_BYTES = 64 * 1024;
const pcmWav = (pcm: Buffer, sampleRate: number): Buffer => {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
};
const mediaFile = (media: SpeechMedia, fallback: string): { bytes: Buffer; mime: string; filename: string } => {
  const mime = media.mime.toLowerCase();
  const extension = SPEECH_AUDIO_MIME_EXTENSIONS[mime];
  if (!extension) throw new WorkbaseError('invalid', '仅支持 MP3、WAV、OGG、AAC、FLAC、WebM 或 MP4 语音文件');
  const bytes = Buffer.from(media.data, 'base64');
  if (!bytes.length) throw new WorkbaseError('invalid', '语音文件为空');
  if (bytes.length > SPEECH_AUDIO_MAX_BYTES) throw new WorkbaseError('invalid', '语音文件不能超过 10MiB');
  const stem = (media.name ?? '').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return { bytes, mime, filename: `${stem || fallback}.${extension}` };
};
const cloneVoiceUrl = (endpoint: string): string => {
  const url = new URL(endpoint);
  if (!url.pathname.endsWith('/speech')) throw new WorkbaseError('invalid', '朗读服务地址需以 /speech 结尾才能使用语音克隆');
  const base = url.pathname.slice(0, -'speech'.length);
  return new URL(`${base}voices`, url).toString();
};
const pickPath = (value: unknown, path: string): unknown => {
  let current = value;
  for (const segment of path.split('.').filter(Boolean)) {
    if (current == null) return undefined;
    if (segment === '*') { current = Array.isArray(current) ? current[0] : undefined; continue; }
    if (Array.isArray(current)) current = current[Number(segment)];
    else if (typeof current === 'object') current = (current as Record<string, unknown>)[segment];
    else return undefined;
  }
  return current;
};
const detectAudioMime = (bytes: Buffer): string => {
  if (bytes.subarray(0, 4).toString() === 'RIFF') return 'audio/wav';
  if (bytes.subarray(0, 4).toString() === 'OggS') return 'audio/ogg';
  if (bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (bytes.subarray(4, 8).toString() === 'ftyp') return 'audio/mp4';
  if (bytes.subarray(0, 4).toString() === 'fLaC') return 'audio/flac';
  return 'audio/mpeg';
};
const escapeTemplate = (value: string): string => JSON.stringify(value).slice(1, -1);
const applyTemplate = (template: string, values: Record<string, string>): string =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] === undefined ? '' : escapeTemplate(values[key]!));
const parseJsonSequence = (text: string): unknown[] => {
  const out: unknown[] = []; let depth = 0, start = -1, inString = false, escaped = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; continue; }
    if (char === '{') { if (depth === 0) start = index; depth++; }
    else if (char === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try { out.push(JSON.parse(text.slice(start, index + 1))); } catch { /* 忽略残缺片段 */ }
        start = -1;
      }
    }
  }
  return out;
};
const vendorAuth = (vendor: SpeechVendor, key: string, config: SpeechConfig): Record<string, string> => {
  if (!key) return {};
  const header = config.protocol?.authHeader ?? (vendor === 'mimo' ? 'api-key' : vendor === 'volcengine' ? 'X-Api-Key' : 'Authorization');
  const prefix = config.protocol?.authPrefix ?? (vendor === 'mimo' || vendor === 'volcengine' ? 'raw' : 'bearer');
  const value = prefix === 'bearer' ? `Bearer ${key}` : prefix === 'bearer-semicolon' ? `Bearer;${key}` : key;
  return { [header]: value };
};
const vendorBody = (vendor: SpeechVendor, config: SpeechConfig, text: string): Record<string, unknown> => {
  if (vendor === 'mimo') return {
    model: config.model, stream: false,
    messages: [{ role: 'assistant', content: text }],
    audio: { format: 'wav', voice: config.voice },
  };
  if (vendor === 'minimax') return {
    model: config.model, text, stream: false, output_format: 'hex',
    voice_setting: { voice_id: config.voice, speed: Math.min(2, Math.max(0.5, config.speed)), vol: 1, pitch: 0 },
    audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
  };
  if (vendor === 'volcengine') return {
    user: { uid: 'workbase' }, namespace: 'BidirectionalTTS',
    req_params: { text, speaker: config.voice, audio_params: {
      format: 'mp3', sample_rate: 24000,
      speech_rate: Math.min(100, Math.max(-50, Math.round((config.speed - 1) * 100))),
    } },
  };
  return { model: config.model, voice: config.voice, speed: config.speed, input: text, response_format: 'mp3' };
};
const readResponseBytes = async (response: Response, limit: number, signal: AbortSignal): Promise<Buffer> => {
  const reader = response.body?.getReader();
  if (!reader) throw new WorkbaseError('invalid', '朗读服务返回空音频');
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) { await reader.cancel(); throw new WorkbaseError('invalid', '朗读音频超过大小上限'); }
      chunks.push(part.value);
    }
  } finally { if (signal.aborted) await reader.cancel().catch(() => {}); reader.releaseLock(); }
  return Buffer.concat(chunks);
};
const decodeJsonAudio = (text: string, type: 'json-base64' | 'json-hex', path: string, vendor: SpeechVendor): SpeechAudio => {
  let value: unknown;
  if (vendor === 'volcengine') {
    const items = parseJsonSequence(text);
    const chunks: Buffer[] = [];
    for (const item of items) {
      const record = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      if (typeof record.code === 'number' && record.code !== 0 && record.code !== 20000000) {
        throw new WorkbaseError('unavailable', `朗读服务返回错误（${record.code}）`);
      }
      const chunk = path ? pickPath(item, path) : record.data;
      if (typeof chunk === 'string' && chunk) chunks.push(Buffer.from(chunk, type === 'json-hex' ? 'hex' : 'base64'));
    }
    if (!chunks.length) throw new WorkbaseError('invalid', '朗读服务返回空音频');
    const bytes = Buffer.concat(chunks);
    return { mime: detectAudioMime(bytes), data: bytes.toString('base64') };
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new WorkbaseError('invalid', '朗读服务返回的音频数据无效'); }
  const record = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined;
  if (vendor === 'minimax' && record) {
    const base = record.base_resp && typeof record.base_resp === 'object' ? record.base_resp as Record<string, unknown> : undefined;
    if (typeof base?.status_code === 'number' && base.status_code !== 0)
      throw new WorkbaseError('unavailable', `朗读服务返回错误（${base.status_code}）`);
  }
  const extracted = pickPath(parsed, path);
  if (typeof extracted !== 'string' || !extracted.trim()) throw new WorkbaseError('invalid', '朗读服务返回空音频');
  const raw = type === 'json-hex' ? Buffer.from(extracted.trim(), 'hex') : Buffer.from(extracted.replace(/^data:[^,]*,/, ''), 'base64');
  if (!raw.length) throw new WorkbaseError('invalid', '朗读服务返回空音频');
  if (vendor === 'mimo' && raw.subarray(0, 4).toString() !== 'RIFF') {
    const wav = pcmWav(raw, 24000);
    return { mime: 'audio/wav', data: wav.toString('base64') };
  }
  return { mime: detectAudioMime(raw), data: raw.toString('base64') };
};
const vendorResponse = (vendor: SpeechVendor): { type: 'binary' | 'json-base64' | 'json-hex'; path?: string } => {
  if (vendor === 'mimo') return { type: 'json-base64', path: 'choices.*.message.audio.data' };
  if (vendor === 'minimax') return { type: 'json-hex', path: 'data.audio' };
  if (vendor === 'volcengine') return { type: 'json-base64', path: 'data' };
  return { type: 'binary' };
};
async function responseId(response: Response, path?: string): Promise<string> {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new WorkbaseError('unavailable', `语音克隆失败（HTTP ${response.status}）`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new WorkbaseError('unavailable', '语音克隆未返回有效音色');
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > CLONE_RESPONSE_BYTES) { await reader.cancel(); throw new WorkbaseError('unavailable', '语音克隆返回内容过大'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new WorkbaseError('unavailable', '语音克隆未返回有效音色'); }
  const record = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined;
  const id = path ? pickPath(parsed, path) : record?.id ?? record?.voice_id ?? record?.voice ?? record?.uri;
  if (typeof id !== 'string' || !id.trim() || id.trim().length > 200)
    throw new WorkbaseError('unavailable', '语音克隆未返回有效音色');
  return id.trim();
}
const storedSchema = z.object({ kind: z.literal('grant'), payload: z.object({
  config: speechConfigSchema, key: z.string().max(4000), credentialScope: z.string().max(2200).optional(),
}).strict() }).strict();
export interface SpeechVault {
  readRecord(key: string): Promise<unknown>;
  modifyRecord(key: string, update: (current: unknown) => Promise<unknown>): Promise<unknown>;
}
const versionOf = (record: unknown) => record === undefined || record === null ? null
  : createHash('sha256').update(JSON.stringify(record)).digest('hex');
/**
 * 供应商策略表：是否支持流式通道、是否必须带密钥、请求体字段与字节上限都从这里取。
 * 两条链路（openStream／synthesize）只查表，不再各自判断 provider；新增供应商只加一行。
 */
interface SpeechStrategy {
  /** 是否支持官方流式播报通道。 */
  stream: boolean;
  /** 没有密钥时这条链路是否不可用。 */
  requiresKey: boolean;
  body(config: SpeechConfig, text: string): Record<string, unknown>;
  /** 请求体字节上限；超出时用 message 报错，没有上限的供应商不写这项。 */
  bodyLimit?: { bytes: number; message: string };
}
const strategies: Record<SpeechConfig['provider'], SpeechStrategy> = {
  deepseek: {
    stream: true,
    requiresKey: true,
    body: (config, text) => ({ text, voice_id: config.voice, format: 'wav', filter_markdown: config.filterMarkdown }),
    bodyLimit: { bytes: 64 * 1024, message: '官方播报请求超过 64KiB 限制' },
  },
  compatible: {
    stream: false,
    requiresKey: false,
    body: (config, text) => ({ model: config.model, voice: config.voice, speed: config.speed, input: text, response_format: 'mp3' }),
  },
};

/** 官方凭据记录事务保存配置及密钥；密钥不进入工作台快照或导出。 */
export class Speech {
  private pending = false;
  private stream?: SpeechStream | OfficialSpeechStream;
  private disposed = false;
  private configEpoch = 0;
  private synthesis?: AbortController;
  constructor(private readonly vault: () => SpeechVault | undefined, private readonly request: typeof fetch = fetch,
    private readonly socketFactory?: SpeechSocketFactory,
    private readonly official?: () => OfficialTextToSpeech | undefined) {}
  async openStream(version: string | null, signal: AbortSignal, manual = false): Promise<Response> {
    if (this.disposed || this.pending || this.stream) throw new WorkbaseError('conflict', '正在合成语音，请稍后重试');
    this.pending = true;
    const epoch = this.configEpoch;
    try {
      const vault = this.vault(), raw = vault ? await vault.readRecord(KEY) : undefined;
      signal.throwIfAborted();
      if (epoch !== this.configEpoch) throw new WorkbaseError('conflict', '播报配置已在外部修改，请重新读取后保存');
      if (this.disposed) throw new WorkbaseError('unavailable', '语音播报尚未就绪');
      if (versionOf(raw) !== version) throw new WorkbaseError('conflict', '播报配置已在外部修改，请重新读取后保存');
      const record = raw == null ? undefined : storedSchema.parse(raw);
      const config = record?.payload.config, strategy = config ? strategies[config.provider] : undefined;
      if (!record || !config || !strategy || (!config.enabled && !manual) || !strategy.stream)
        throw new WorkbaseError('unavailable', '官方流式播报未启用');
      const key = this.boundKey(record);
      const official = config.provider === 'deepseek' ? readOfficial(this.official?.()) : undefined;
      if (official?.status.state === 'sign-in-required')
        throw new WorkbaseError('invalid', '请登录 DeepSeek 账号或配置 DeepSeek API Key 后启用官方语音朗读');
      if (official && official.status.state !== 'ready')
        throw new WorkbaseError('unavailable', '官方语音朗读当前不可用');
      if (!official && strategy.requiresKey && !key.trim())
        throw new WorkbaseError('invalid', '请配置 DeepSeek API Key 后启用官方播报');
      const stream = official
        ? new OfficialSpeechStream(official.service, signal, () => { if (this.stream === stream) this.stream = undefined; })
        : new SpeechStream(config.voice, config.filterMarkdown, key, signal, this.socketFactory,
          () => { if (this.stream === stream) this.stream = undefined; });
      this.stream = stream;
      return new Response(stream.body, { headers: { 'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    } finally { this.pending = false; }
  }
  pushStream(id: string, seq: number, text: string, finish: boolean) {
    if (!this.stream || this.stream.id !== id) throw new WorkbaseError('unavailable', '流式播报连接不可用');
    this.stream.push(seq, text, finish);
  }
  cancelStream(id: string) { if (this.stream?.id === id) this.stream.cancel(); }
  dispose() { this.disposed = true; this.synthesis?.abort(); this.stream?.cancel(); }
  private boundKey(record: z.infer<typeof storedSchema>): string {
    const { config, key, credentialScope } = record.payload;
    // 旧版本可能已把密钥关联到错误服务；无归属证据时需显式重新填写。
    return credentialScope === speechCredentialScope(config) ? key : '';
  }
  private view(record: unknown, available: boolean): SpeechStatus {
    const stored = record == null ? undefined : storedSchema.parse(record);
    const official = this.official ? readOfficial(this.official())?.status : undefined;
    return { config: stored?.payload.config ?? defaultSpeech(), hasKey: !!stored && !!this.boundKey(stored),
      version: versionOf(record), available, ...(official ? { official } : {}) };
  }
  async status(): Promise<SpeechStatus> {
    const vault = this.vault();
    return this.view(vault ? await vault.readRecord(KEY) : undefined, !!vault);
  }
  async save(expected: string | null, config: SpeechConfig, key?: string, clearKey = false): Promise<SpeechStatus> {
    const vault = this.vault();
    if (!vault) throw new WorkbaseError('unavailable', '官方凭据存储不可用，暂不能保存播报配置');
    const checked = speechConfigSchema.parse(config);
    if (key !== undefined) z.string().max(4000).refine(value => !/[\r\n]/.test(value)).parse(key);
    const officialChoice = checked.provider === 'deepseek' && this.official ? readOfficial(this.official()) : undefined;
    let saved: unknown;
    await vault.modifyRecord(KEY, async current => {
      if (versionOf(current) !== expected) throw new WorkbaseError('conflict', '播报配置已在外部修改，请重新读取后保存');
      const before = current == null ? undefined : storedSchema.parse(current);
      const credentialScope = speechCredentialScope(checked);
      const retained = before && speechCredentialScope(before.payload.config) === credentialScope ? this.boundKey(before) : '';
      const next = { kind: 'grant', payload: { config: checked, credentialScope, key: clearKey ? '' : key || retained } };
      if (checked.enabled && strategies[checked.provider].requiresKey && !next.payload.key.trim()
        && officialChoice?.status.state !== 'ready')
        throw new WorkbaseError('invalid', officialChoice
          ? officialChoice.status.state === 'sign-in-required'
            ? '请登录 DeepSeek 账号或配置 DeepSeek API Key 后启用官方语音朗读' : '官方语音朗读当前不可用'
          : '请配置 DeepSeek API Key 后启用官方播报');
      saved = next;
      return saved;
    });
    this.configEpoch++; this.synthesis?.abort(); this.stream?.cancel();
    return this.view(saved, true);
  }
  /** 官方音色与官方语音朗读共用一份配置；直接写入宿主服务，不进工作台草稿。 */
  async setOfficialVoice(voice: string): Promise<SpeechStatus> {
    z.string().trim().min(1).max(200).parse(voice);
    const choice = this.official ? readOfficial(this.official()) : undefined;
    if (!choice?.provider) throw new WorkbaseError('unavailable', '官方语音朗读当前不可用');
    if (!choice.provider.voices.includes(voice)) throw new WorkbaseError('invalid', '官方语音朗读不支持该音色');
    if (!choice.service.configure) throw new WorkbaseError('unavailable', '官方语音朗读当前不可用');
    try { await choice.service.configure({ voice }); }
    catch (error) { throw new WorkbaseError('unavailable', officialSpeechError(error)); }
    return this.status();
  }
  /** 按草稿配置试听官方示例句；DeepSeek 云端优先用宿主官方 TTS 的试听链路。 */
  async preview(input: SpeechConfig, keyInput: string | undefined, signal: AbortSignal): Promise<SpeechAudio> {
    const config = speechConfigSchema.parse(input);
    if (this.disposed) throw new WorkbaseError('unavailable', '语音播报尚未就绪');
    const combined = AbortSignal.any([signal, AbortSignal.timeout(PREVIEW_TIMEOUT_MS)]);
    if (config.provider === 'deepseek') {
      const official = readOfficial(this.official?.());
      if (official) {
        if (official.status.state === 'sign-in-required')
          throw new WorkbaseError('invalid', '请登录 DeepSeek 账号或配置 DeepSeek API Key 后启用官方语音朗读');
        if (official.status.state !== 'ready' || !official.provider)
          throw new WorkbaseError('unavailable', '官方语音朗读当前不可用');
        const chunks: Uint8Array[] = []; let size = 0;
        try {
          const spec = official.service.resolve({ text: SPEECH_PREVIEW_TEXT, voice: official.provider.voice });
          for await (const chunk of official.service.synthesize(spec, combined)) {
            combined.throwIfAborted();
            size += chunk.byteLength;
            if (size > MAX_PREVIEW_AUDIO) throw new WorkbaseError('invalid', '试听音频超过大小上限');
            chunks.push(chunk);
          }
        } catch (error) {
          if (error instanceof WorkbaseError) throw error;
          if (signal.aborted || combined.aborted) throw new WorkbaseError('cancelled', '试听已停止');
          throw new WorkbaseError('unavailable', officialSpeechError(error));
        }
        if (!size) throw new WorkbaseError('invalid', '试听没有返回音频');
        return { mime: 'audio/wav', data: pcmWav(Buffer.concat(chunks), official.provider.audio.sampleRate).toString('base64') };
      }
    }
    try {
      combined.throwIfAborted();
      if (!config.endpoint) throw new WorkbaseError('invalid', '请填写朗读服务地址');
      const key = await this.draftKey(config, keyInput);
      const strategy = strategies[config.provider];
      if (strategy.requiresKey && !key.trim())
        throw new WorkbaseError('invalid', config.provider === 'deepseek' ? '请配置 DeepSeek API Key 后启用官方播报' : '请填写朗读服务密钥');
      return await this.requestAudio(config, key, SPEECH_PREVIEW_TEXT, combined);
    } catch (error) {
      if (error instanceof WorkbaseError) throw error;
      if (signal.aborted) throw new WorkbaseError('cancelled', '试听已停止');
      throw new WorkbaseError('unavailable', '试听失败，请检查朗读服务配置');
    }
  }
  /** 用草稿服务创建自定义音色；只保存服务返回的音色 ID，不上传或留存语音文件。 */
  async cloneVoice(input: { config: SpeechConfig; key?: string; name?: string; sample: SpeechMedia },
    signal: AbortSignal): Promise<{ voice: string; model?: string }> {
    const config = speechConfigSchema.parse(input.config);
    if (config.provider !== 'compatible') throw new WorkbaseError('invalid', 'DeepSeek 云端服务不支持自定义音色克隆');
    const sample = mediaFile(input.sample, 'sample');
    const name = (input.name ?? sample.filename.replace(/\.[^.]+$/, '')).trim().slice(0, 100) || 'workbase-voice';
    const vendor = speechVendorOf(config);
    const key = await this.draftKey(config, input.key);
    const headers: Record<string, string> = { ...vendorAuth(vendor, key, config) };
    for (const item of config.protocol?.extraHeaders ?? []) headers[item.name] = item.value;
    const combined = AbortSignal.any([signal, AbortSignal.timeout(CLONE_TIMEOUT_MS)]);
    const customUrl = config.protocol?.cloneUrl;
    const siliconFlow = vendor === 'siliconflow';
    const mimoClone = vendor === 'mimo' && !customUrl;
    const minimaxClone = vendor === 'minimax' && !customUrl;
    const volcengineClone = vendor === 'volcengine' && !customUrl;
    const generic = vendor === 'openai' || vendor === 'custom' || !!customUrl;
    if (!siliconFlow && !mimoClone && !minimaxClone && !volcengineClone && !generic)
      throw new WorkbaseError('unavailable', '该服务商预设不支持自动语音克隆，请在服务商控制台创建音色后填写音色 ID');
    try {
      combined.throwIfAborted();
      const responsePath = config.protocol?.cloneResponsePath;
      if (minimaxClone) {
        const mime = sample.mime === 'audio/mp3' ? 'audio/mpeg' : sample.mime;
        if (!['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav', 'audio/wave'].includes(mime))
          throw new WorkbaseError('invalid', 'MiniMax 语音克隆仅支持 MP3、M4A 或 WAV 音频样本');
        const base = new URL(config.endpoint).origin;
        const uploadForm = new FormData();
        uploadForm.append('purpose', 'voice_clone');
        uploadForm.append('file', new Blob([new Uint8Array(sample.bytes)], { type: sample.mime }), sample.filename);
        const upload = await this.request(`${base}/v1/files/upload`, { method: 'POST', redirect: 'error',
          signal: combined, headers: { ...headers }, body: uploadForm });
        if (!upload.ok) { await upload.body?.cancel().catch(() => {}); throw new WorkbaseError('unavailable', `语音克隆失败（HTTP ${upload.status}）`); }
        let uploaded: unknown;
        try { uploaded = JSON.parse((await readResponseBytes(upload, CLONE_RESPONSE_BYTES, combined)).toString('utf8')); }
        catch { throw new WorkbaseError('unavailable', '语音克隆未返回有效音色'); }
        const fileId = pickPath(uploaded, 'file.file_id');
        if ((typeof fileId !== 'number' && typeof fileId !== 'string') || fileId === '')
          throw new WorkbaseError('unavailable', '语音克隆未返回有效音色');
        const voiceId = `wb${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const fileIdValue = typeof fileId === 'string' && /^\d+$/.test(fileId) ? Number(fileId) : fileId;
        const created = await this.request(`${base}/v1/voice_clone`, { method: 'POST', redirect: 'error', signal: combined,
          headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: fileIdValue, voice_id: voiceId }) });
        if (!created.ok) { await created.body?.cancel().catch(() => {}); throw new WorkbaseError('unavailable', `语音克隆失败（HTTP ${created.status}）`); }
        let result: unknown;
        try { result = JSON.parse((await readResponseBytes(created, CLONE_RESPONSE_BYTES, combined)).toString('utf8')); }
        catch { throw new WorkbaseError('unavailable', '语音克隆未返回有效音色'); }
        const code = pickPath(result, 'base_resp.status_code');
        if (typeof code === 'number' && code !== 0) throw new WorkbaseError('unavailable', `语音克隆失败（${code}）`);
        return { voice: voiceId };
      }
      if (volcengineClone) {
        const format = sample.mime === 'audio/mpeg' || sample.mime === 'audio/mp3' ? 'mp3'
          : sample.mime === 'audio/wav' || sample.mime === 'audio/x-wav' || sample.mime === 'audio/wave' ? 'wav'
            : sample.mime === 'audio/ogg' ? 'ogg' : sample.mime === 'audio/mp4' || sample.mime === 'audio/m4a' || sample.mime === 'audio/x-m4a' ? 'm4a'
              : sample.mime === 'audio/aac' ? 'aac' : undefined;
        if (!format) throw new WorkbaseError('invalid', '豆包语音语音克隆不支持该音频格式');
        const customId = `wb${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const headersWithRequest = { ...headers, 'Content-Type': 'application/json', 'X-Api-Request-Id': randomUUID() };
        const created = await this.request(`${new URL(config.endpoint).origin}/api/v3/tts/voice_clone`, { method: 'POST', redirect: 'error',
          signal: combined, headers: headersWithRequest, body: JSON.stringify({
            speaker_id: 'custom_speaker_id', custom_speaker_id: customId,
            audio: { data: sample.bytes.toString('base64'), format },
            language: 0, extra_params: { demo_text: '你好，这是语音朗读的试听。' },
          }) });
        if (!created.ok) { await created.body?.cancel().catch(() => {}); throw new WorkbaseError('unavailable', `语音克隆失败（HTTP ${created.status}）`); }
        let result: unknown;
        try { result = JSON.parse((await readResponseBytes(created, CLONE_RESPONSE_BYTES, combined)).toString('utf8')); }
        catch { throw new WorkbaseError('unavailable', '语音克隆未返回有效音色'); }
        const code = pickPath(result, 'code');
        if (typeof code === 'number' && code !== 0) throw new WorkbaseError('unavailable', `语音克隆失败（${code}）`);
        const speaker = pickPath(result, 'speaker_id');
        return { voice: typeof speaker === 'string' && speaker.trim() ? speaker.trim() : customId, model: 'seed-icl-2.0' };
      }
      if (mimoClone) {
        const mime = sample.mime === 'audio/mp3' ? 'audio/mpeg' : sample.mime === 'audio/x-wav' || sample.mime === 'audio/wave' ? 'audio/wav' : sample.mime;
        if (!['audio/mpeg', 'audio/wav'].includes(mime))
          throw new WorkbaseError('invalid', '小米 MiMo 语音克隆仅支持 MP3 或 WAV 音频样本');
        const encoded = sample.bytes.toString('base64');
        if (encoded.length > 10 * 1024 * 1024)
          throw new WorkbaseError('invalid', '小米 MiMo 语音克隆样本编码后不能超过 10MB');
        const vault = this.vault();
        if (!vault || typeof vault.modifyRecord !== 'function')
          throw new WorkbaseError('unavailable', '官方凭据存储不可用，暂不能保存语音克隆样本');
        await vault.modifyRecord(SAMPLE_KEY, async () => ({
          kind: 'sample', vendor: 'mimo', mime, data: encoded, ...(sample.filename ? { name: sample.filename } : {}),
        }));
        return { voice: 'mimo-clone', model: 'mimo-v2.5-tts-voiceclone' };
      }
      if (siliconFlow) {
        const upload = customUrl ?? `${new URL(config.endpoint).origin}${new URL(config.endpoint).pathname.replace(/\/audio\/speech\/?$/, '')}/uploads/audio/voice`;
        const body = JSON.stringify({ model: config.model, customName: name,
          audio: `data:${sample.mime};base64,${sample.bytes.toString('base64')}` });
        const response = await this.request(upload, { method: 'POST', redirect: 'error', signal: combined,
          headers: { ...headers, 'Content-Type': 'application/json' }, body });
        return { voice: await responseId(response, responsePath) };
      }
      const url = customUrl ?? cloneVoiceUrl(config.endpoint);
      const form = new FormData();
      form.append('name', name);
      form.append(config.protocol?.cloneField ?? 'audio_sample',
        new Blob([new Uint8Array(sample.bytes)], { type: sample.mime }), sample.filename);
      const response = await this.request(url, { method: 'POST', redirect: 'error', signal: combined, headers, body: form });
      return { voice: await responseId(response, responsePath) };
    } catch (error) {
      if (error instanceof WorkbaseError) throw error;
      if (signal.aborted) throw new WorkbaseError('cancelled', '语音克隆已取消');
      throw new WorkbaseError('unavailable', '语音克隆失败，请检查朗读服务配置');
    }
  }
  private async draftKey(config: SpeechConfig, provided?: string): Promise<string> {
    if (provided !== undefined) z.string().max(4000).refine(value => !/[\r\n]/.test(value)).parse(provided);
    if (provided) return provided;
    const vault = this.vault(), raw = vault ? await vault.readRecord(KEY) : undefined;
    const record = raw == null ? undefined : storedSchema.parse(raw);
    if (!record || speechCredentialScope(record.payload.config) !== speechCredentialScope(config)) return '';
    return this.boundKey(record);
  }
  private async mimoCloneSample(): Promise<{ mime: string; data: string } | undefined> {
    const vault = this.vault();
    if (!vault) return undefined;
    try {
      const raw = await vault.readRecord(SAMPLE_KEY);
      if (raw == null) return undefined;
      const parsed = sampleStoreSchema.parse(raw);
      return parsed.vendor === 'mimo' ? { mime: parsed.mime, data: parsed.data } : undefined;
    } catch { return undefined; }
  }
  private async requestAudio(config: SpeechConfig, key: string, text: string, signal: AbortSignal): Promise<SpeechAudio> {
    const strategy = strategies[config.provider];
    if (!config.endpoint) throw new WorkbaseError('invalid', '请填写朗读服务地址');
    const vendor = config.provider === 'compatible' ? speechVendorOf(config) : 'openai';
    const protocol = config.provider === 'compatible' ? config.protocol : undefined;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.provider === 'deepseek') {
      if (key) headers.Authorization = `Bearer ${key}`;
    } else {
      Object.assign(headers, vendorAuth(vendor, key, config));
      if (vendor === 'volcengine' && config.model) headers['X-Api-Resource-Id'] = config.model;
      for (const item of protocol?.extraHeaders ?? []) headers[item.name] = item.value;
    }
    const mimoSample = config.provider === 'compatible' && vendor === 'mimo' && config.model === 'mimo-v2.5-tts-voiceclone'
      ? await this.mimoCloneSample() : undefined;
    const body = config.provider === 'deepseek'
      ? JSON.stringify(strategy.body(config, text))
      : protocol?.bodyTemplate
        ? applyTemplate(protocol.bodyTemplate, { text, model: config.model, voice: config.voice, speed: String(config.speed) })
        : JSON.stringify(vendor === 'mimo' && mimoSample ? {
          model: config.model, stream: false, messages: [{ role: 'assistant', content: text }],
          audio: { format: 'wav', voice: `data:${mimoSample.mime};base64,${mimoSample.data}` },
        } : vendorBody(vendor, config, text));
    if (strategy.bodyLimit && Buffer.byteLength(body) > strategy.bodyLimit.bytes)
      throw new WorkbaseError('invalid', strategy.bodyLimit.message);
    const response = await this.request(config.endpoint, { method: 'POST', redirect: 'error', signal, headers, body });
    if (signal.aborted) { await response.body?.cancel().catch(() => {}); signal.throwIfAborted(); }
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkbaseError('unavailable', `朗读服务请求失败（HTTP ${response.status}）`);
    }
    if (config.provider === 'deepseek') {
      const mime = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
      if (!['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4'].includes(mime)
        || Number(response.headers.get('content-length')) > MAX_AUDIO) {
        await response.body?.cancel();
        throw new WorkbaseError('invalid', '朗读服务返回的音频格式或大小不受支持');
      }
      const bytes = await readResponseBytes(response, MAX_AUDIO, signal);
      if (!bytes.length) throw new WorkbaseError('invalid', '朗读服务返回空音频');
      return { mime, data: bytes.toString('base64') };
    }
    const defaults = vendorResponse(vendor);
    const responseType = protocol?.responseType ?? defaults.type;
    const responsePath = protocol?.responsePath ?? defaults.path;
    if (responseType === 'binary') {
      const mime = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
      if (![...['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4'],
        'application/octet-stream', 'binary/octet-stream', ''].includes(mime)
        || Number(response.headers.get('content-length')) > MAX_AUDIO) {
        await response.body?.cancel();
        throw new WorkbaseError('invalid', '朗读服务返回的音频格式或大小不受支持');
      }
      const bytes = await readResponseBytes(response, MAX_AUDIO, signal);
      if (!bytes.length) throw new WorkbaseError('invalid', '朗读服务返回空音频');
      return { mime: mime || detectAudioMime(bytes), data: bytes.toString('base64') };
    }
    const bytes = await readResponseBytes(response, MAX_AUDIO * 2, signal);
    if (!bytes.length) throw new WorkbaseError('invalid', '朗读服务返回空音频');
    return decodeJsonAudio(bytes.toString('utf8'), responseType, responsePath ?? (responseType === 'json-hex' ? 'data.audio' : 'data'), vendor);
  }
  async synthesize(text: string, signal: AbortSignal, manual = false): Promise<SpeechAudio> {
    z.string().min(1).max(12000).parse(text);
    signal.throwIfAborted();
    if (this.disposed) throw new WorkbaseError('unavailable', '语音播报尚未就绪');
    if (this.pending || this.stream) throw new WorkbaseError('conflict', '正在合成语音，请稍后重试');
    const controller = this.synthesis = new AbortController(), epoch = this.configEpoch;
    const combined = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(45000)]);
    this.pending = true;
    try {
      const vault = this.vault();
      const raw = vault ? await vault.readRecord(KEY) : undefined;
      combined.throwIfAborted();
      if (this.disposed || epoch !== this.configEpoch) throw new WorkbaseError('cancelled', '播报已停止');
      const record = raw == null ? undefined : storedSchema.parse(raw);
      if (!record || (!record.payload.config.enabled && !manual)) throw new WorkbaseError('unavailable', '语音播报未启用');
      if (!record.payload.config.endpoint) throw new WorkbaseError('invalid', '请填写朗读服务地址');
      const invalidText = speechTextError(record.payload.config, text);
      if (invalidText) throw new WorkbaseError('invalid', invalidText);
      const { config } = record.payload, key = this.boundKey(record), strategy = strategies[config.provider];
      if (strategy.requiresKey && !key.trim())
        throw new WorkbaseError('invalid', '请配置 DeepSeek API Key 后启用官方播报');
      return await this.requestAudio(config, key, text, combined);
    } catch (error) {
      if (error instanceof WorkbaseError) throw error;
      if (signal.aborted || controller.signal.aborted) throw new WorkbaseError('cancelled', '播报已停止');
      // 不返回含URL、请求头或供应商响应的网络异常。
      throw new WorkbaseError('unavailable', '语音合成失败或超时，请检查朗读服务配置');
    } finally { if (this.synthesis === controller) { this.synthesis = undefined; this.pending = false; } }
  }
}
