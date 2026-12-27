import { randomUUID } from 'node:crypto';
import { WorkbaseError } from '../shared/model.js';
import { SPEECH_BILLED_CHARACTERS, type SpeechOfficialStatus } from '../shared/speech.js';

/** 宿主官方语音朗读（dsh-text-to-speech）的最小结构；只在服务存在时使用。 */
export interface OfficialProviderView {
  readonly id: string;
  readonly name: string;
  readonly audio: { readonly encoding: 'pcm-s16le'; readonly sampleRate: number };
  readonly maxCharacters: number;
  readonly voices: readonly string[];
  readonly voice: string;
  readonly availability: {
    readonly phase: 'ready' | 'unavailable' | 'failed';
    readonly reason?: 'sign-in-required';
    /** 0.4.0 起 failed 可携带具体错误说明；不参与状态分级。 */
    readonly message?: string;
  };
}
export interface OfficialSynthesisSpec {
  readonly text: string;
  readonly voice: string;
  readonly provider: {
    synthesize(input: { readonly text: string; readonly voice: string }, signal: AbortSignal): AsyncIterable<Uint8Array>;
  };
}
export interface OfficialTextToSpeech {
  snapshot(): { readonly providers: readonly OfficialProviderView[]; readonly selected: string };
  resolve(request: { readonly text: string; readonly voice?: string }): OfficialSynthesisSpec;
  synthesize(spec: OfficialSynthesisSpec, signal: AbortSignal): AsyncIterable<Uint8Array>;
  configure?(patch: { readonly voice: string }): Promise<void>;
}
export interface OfficialChoice {
  readonly service: OfficialTextToSpeech;
  readonly status: SpeechOfficialStatus;
  readonly provider?: OfficialProviderView;
}
/** 把宿主 TTS 服务的快照映射为工作台对外状态；未配置可用 provider 时按不可用处理。 */
export function readOfficial(service: OfficialTextToSpeech | undefined): OfficialChoice | undefined {
  if (!service) return undefined;
  let snapshot: ReturnType<OfficialTextToSpeech['snapshot']>;
  try { snapshot = service.snapshot(); }
  catch { return { service, status: { state: 'unavailable', voice: '', voices: [] } }; }
  const provider = snapshot.providers.find(item => item.id === snapshot.selected);
  // 没有已选 provider 等于官方朗读能力未接入，交由工作台自己的密钥链路降级。
  if (!provider) return undefined;
  const phase = provider.availability.phase;
  const state: SpeechOfficialStatus['state'] = phase === 'ready' ? 'ready'
    : phase === 'unavailable' && provider.availability.reason === 'sign-in-required' ? 'sign-in-required' : 'unavailable';
  return { service, provider, status: { state, voice: provider.voice, voices: [...provider.voices] } };
}
const FAILURES: Record<string, string> = {
  'sign-in-required': '请登录 DeepSeek 账号或配置 DeepSeek API Key 后重试',
  'api-key-invalid': 'DeepSeek API Key 无效，请重新配置官方语音朗读',
  'rate-limited': '语音合成请求过于频繁，请稍后重试',
  'quota-exceeded': 'DeepSeek 语音额度或余额不足',
  'service-unavailable': '语音合成服务暂不可用，请稍后重试',
  'text-rejected': '官方语音朗读拒绝了这段文字',
  'timeout': '语音合成超时，请稍后重试',
  'service-error': '语音合成失败，请稍后重试',
};
export function officialSpeechError(error: unknown): string {
  if (error instanceof WorkbaseError) return error.message;
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && FAILURES[code] ? FAILURES[code] : '语音合成失败，请稍后重试';
}
/** 按官方 provider 的单次字符上限切句；过长的句子再按上限硬切，避免超限请求。 */
export function splitForOfficial(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let current = '';
  for (const sentence of text.split(/(?<=[。！？!?；;\n])/)) {
    if (current.length + sentence.length <= max) { current += sentence; continue; }
    if (current) { out.push(current); current = ''; }
    for (let at = 0; at < sentence.length; at += max) out.push(sentence.slice(at, at + max));
  }
  if (current) out.push(current);
  return out.filter(part => part.length > 0);
}

/** 与 SpeechStream 同一套 NDJSON 帧（ready/audio/end/error），音频改为宿主官方 TTS 服务按段合成。 */
export class OfficialSpeechStream {
  readonly id = randomUUID();
  readonly body: ReadableStream<Uint8Array>;
  closed = false;
  private output!: ReadableStreamDefaultController<Uint8Array>;
  private queue: string[] = [];
  private wake?: () => void;
  private seq = 0;
  private characters = 0;
  private textBytes = 0;
  private audioBytes = 0;
  private finishedText = false;
  private controller = new AbortController();
  private readonly combined: AbortSignal;
  private timer: ReturnType<typeof setTimeout>;
  private running = false;
  constructor(private readonly service: OfficialTextToSpeech, private readonly signal: AbortSignal, private readonly released: () => void = () => {}) {
    this.combined = AbortSignal.any([signal, this.controller.signal]);
    this.body = new ReadableStream({
      start: controller => { this.output = controller; },
      cancel: () => { this.end(); },
    }, { highWaterMark: 8 * 1024 * 1024, size: chunk => chunk.byteLength });
    this.timer = setTimeout(() => this.fail('流式播报超过时长限制'), 30 * 60 * 1000);
    this.timer.unref();
    signal.addEventListener('abort', this.abort, { once: true });
    if (signal.aborted) { this.abort(); return; }
    this.frame({ event: 'ready', id: this.id });
  }
  private frame(value: unknown) {
    if (this.closed) return;
    const bytes = new TextEncoder().encode(`${JSON.stringify(value)}\n`);
    if ((this.output.desiredSize ?? 0) < bytes.byteLength) { this.fail('流式播报缓冲超过上限', false); return; }
    this.output.enqueue(bytes);
  }
  push(seq: number, text: string, finish: boolean) {
    if (this.closed || this.finishedText) throw new WorkbaseError('unavailable', '流式播报连接不可用');
    if (seq !== this.seq) throw new WorkbaseError('conflict', '流式播报文字序号不连续');
    let characters = this.characters;
    for (const char of text) characters += /\p{Script=Han}/u.test(char) ? 2 : 1;
    const bytes = this.textBytes + Buffer.byteLength(text);
    if (characters > SPEECH_BILLED_CHARACTERS || bytes > 64 * 1024) {
      this.fail('回复超过官方 10000 计费字符或 64KiB 限制');
      throw new WorkbaseError('invalid', '回复超过官方 10000 计费字符或 64KiB 限制');
    }
    this.seq++; this.characters = characters; this.textBytes = bytes;
    if (text) this.queue.push(text);
    if (finish) this.finishedText = true;
    const wake = this.wake; this.wake = undefined; wake?.();
    if (!this.running) { this.running = true; void this.run(); }
  }
  cancel() { this.abort(); }
  private async run() {
    try {
      while (!this.closed) {
        const text = this.queue.shift();
        if (text === undefined) {
          if (this.finishedText) { this.frame({ event: 'end' }); this.end(); return; }
          await new Promise<void>(resolve => { this.wake = resolve; });
          continue;
        }
        const snapshot = this.service.snapshot();
        const provider = snapshot.providers.find(item => item.id === snapshot.selected);
        const max = provider ? Math.max(1, provider.maxCharacters) : 4000;
        for (const part of splitForOfficial(text, max)) {
          this.combined.throwIfAborted();
          const spec = this.service.resolve({ text: part });
          for await (const bytes of this.service.synthesize(spec, this.combined)) {
            this.combined.throwIfAborted();
            this.audioBytes += bytes.byteLength;
            if (this.audioBytes > 30 * 60 * 24000 * 2) throw new Error('流式播报音频超过上限');
            for (let offset = 0; offset < bytes.byteLength; offset += 1024 * 1024)
              this.frame({ event: 'audio', data: Buffer.from(bytes.subarray(offset, offset + 1024 * 1024)).toString('base64') });
          }
        }
      }
    } catch (error) {
      if (this.closed) return;
      this.fail(this.combined.aborted ? '播报已停止' : officialSpeechError(error));
    }
  }
  private abort = () => this.fail('播报已停止');
  private fail(message: string, emit = true) {
    if (this.closed) return;
    if (emit) {
      const bytes = new TextEncoder().encode(`${JSON.stringify({ event: 'error', message })}\n`);
      if ((this.output.desiredSize ?? 0) >= bytes.byteLength) this.output.enqueue(bytes);
    }
    this.end();
  }
  private end() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.signal.removeEventListener('abort', this.abort);
    this.controller.abort();
    try { this.output.close(); } catch { /* 下游已取消。 */ }
    this.released();
  }
}
