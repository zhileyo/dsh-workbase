import { z } from 'zod';

export const DEEPSEEK_TTS_ENDPOINT = 'https://api.deepseek.com/v1/tools/tts';
export const SPEECH_VENDORS = ['openai', 'mimo', 'siliconflow', 'minimax', 'volcengine', 'custom'] as const;
export type SpeechVendor = typeof SPEECH_VENDORS[number];
export const SPEECH_VENDOR_PRESETS: Record<SpeechVendor, { endpoint: string; model: string; voice: string }> = {
  openai: { endpoint: 'https://api.openai.com/v1/audio/speech', model: 'tts-1', voice: 'alloy' },
  mimo: { endpoint: 'https://api.xiaomimimo.com/v1/chat/completions', model: 'mimo-v2.5-tts', voice: 'mimo_default' },
  siliconflow: { endpoint: 'https://api.siliconflow.cn/v1/audio/speech', model: 'FunAudioLLM/CosyVoice2-0.5B',
    voice: 'FunAudioLLM/CosyVoice2-0.5B:alex' },
  minimax: { endpoint: 'https://api.minimaxi.com/v1/t2a_v2', model: 'speech-2.8-hd', voice: 'male-qn-qingse' },
  volcengine: { endpoint: 'https://openspeech.bytedance.com/api/v3/tts/unidirectional', model: 'seed-tts-2.0',
    voice: 'zh_male_M392_conversation_wvae_bigtts' },
  custom: { endpoint: 'https://api.openai.com/v1/audio/speech', model: 'tts-1', voice: 'alloy' },
};
export function speechCloneAvailable(config: Pick<SpeechConfig, 'provider' | 'vendor' | 'endpoint'>): boolean {
  if (config.provider !== 'compatible') return false;
  return SPEECH_VENDORS.includes(speechVendorOf(config));
}
export function speechVendorOf(config: Pick<SpeechConfig, 'vendor' | 'endpoint'>): SpeechVendor {
  if (config.vendor) return config.vendor;
  const endpoint = config.endpoint.toLowerCase();
  if (endpoint.includes('xiaomimimo.com')) return 'mimo';
  if (endpoint.includes('siliconflow.cn')) return 'siliconflow';
  if (endpoint.includes('minimaxi.com') || endpoint.includes('minimax.chat') || endpoint.includes('minimax.cn')) return 'minimax';
  if (endpoint.includes('openspeech.bytedance.com') || endpoint.includes('volces.com')) return 'volcengine';
  return 'openai';
}
const safeHttpsUrl = (value: string): boolean => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search;
  } catch { return false; }
};
const headerName = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9-]+$/, '请求头名称只能包含字母、数字和连字符');
const headerValue = z.string().max(2000).refine(value => !/[\r\n]/.test(value), '请求头不能包含换行');
export const speechProtocolSchema = z.object({
  responseType: z.enum(['binary', 'json-base64', 'json-hex']).optional(),
  responsePath: z.string().trim().max(200).optional(),
  authHeader: headerName.optional(),
  authPrefix: z.enum(['bearer', 'raw', 'bearer-semicolon']).optional(),
  extraHeaders: z.array(z.object({ name: headerName, value: headerValue }).strict()).max(20).optional(),
  bodyTemplate: z.string().max(8000).optional(),
  cloneUrl: z.string().max(2000).refine(safeHttpsUrl, '克隆地址必须为不含凭据和查询参数的 HTTPS 地址').optional(),
  cloneField: headerName.optional(),
  cloneResponsePath: z.string().trim().max(200).optional(),
}).strict();
export type SpeechProtocol = z.infer<typeof speechProtocolSchema>;
export const SPEECH_PREVIEW_TEXT = '你好，这是语音朗读的试听。';
export const SPEECH_CLONE_PATH = '/api/workbase/speech-clone';
export const SPEECH_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
/** 语音克隆上传的音频允许类型与扩展名；与 OpenAI 自定义音色接口支持的类型保持一致。 */
export const SPEECH_AUDIO_MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
  'audio/ogg': 'ogg', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/x-flac': 'flac',
  'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a',
};
export const speechMediaSchema = z.object({
  name: z.string().trim().max(200).optional(),
  mime: z.string().trim().min(1).max(100),
  data: z.string().min(1).max(14 * 1024 * 1024).regex(/^[A-Za-z0-9+/]+={0,2}$/, '语音文件编码不合法'),
}).strict();
export type SpeechMedia = z.infer<typeof speechMediaSchema>;
export const speechConfigSchema = z.object({
  // 没有provider的既存记录按旧协议解析；仅新建配置默认官方。
  provider: z.enum(['deepseek', 'compatible']).default('compatible'),
  vendor: z.enum(SPEECH_VENDORS).optional(),
  protocol: speechProtocolSchema.optional(),
  filterMarkdown: z.boolean().default(true),
  enabled: z.boolean(),
  endpoint: z.string().max(2000).refine(safeHttpsUrl, '朗读服务地址必须为不含凭据和查询参数的 HTTPS 地址'),
  model: z.string().trim().min(1).max(200),
  voice: z.string().trim().min(1).max(200),
  speed: z.number().min(0.25).max(4),
}).strict().refine(value => !value.enabled || !!value.endpoint, '请填写朗读服务地址')
  .refine(value => value.provider !== 'deepseek' || value.endpoint === DEEPSEEK_TTS_ENDPOINT,
    '官方语音服务地址必须为 DeepSeek TTS 接口')
  .refine(value => value.provider !== 'deepseek' || ['stella', 'tide'].includes(value.voice),
    '官方音色仅支持 stella 或 tide');
export type SpeechConfig = z.infer<typeof speechConfigSchema>;
/** 助手消息事件的最小形状；会话事件流的 Entry 类型全仓只有这一份。 */
export interface SpeechEntry {
  type: string;
  event: { type: string; seq: number; data: unknown };
}
/** 回复索引条目：只读正文与消息ID，seq 仅做增量判断时可缺省。 */
export type SpeechReplyEntry = { type: string; event: { type: string; seq?: number; data: unknown } };
/** 单条回复的正文上限（字符数）。 */
export const SPEECH_TEXT_CHARACTERS = 12000;
/** DeepSeek 官方单次合成的计费字符上限。 */
export const SPEECH_BILLED_CHARACTERS = 10000;
/** 助手正文 = 未中断且不含工具调用时，拼接全部文本块并去首尾空白；否则为空串。 */
export function assistantMessageText(interrupted: boolean | undefined,
  content: readonly { type: string; text?: string }[] | undefined): string {
  const blocks = content ?? [];
  return !interrupted && !blocks.some(block => block.type === 'tool-call')
    ? blocks.filter(block => block.type === 'text').map(block => block.text ?? '').join('\n').trim() : '';
}
/** DeepSeek 官方计费字符：汉字2，其他Unicode字符1。 */
export function speechBilledCharacters(text: string): number {
  let count = 0;
  for (const char of text) count += /\p{Script=Han}/u.test(char) ? 2 : 1;
  return count;
}
/** 凭据授权范围为协议供应商与服务源；不将旧凭据隐式授权给新源。 */
export function speechCredentialScope(config: SpeechConfig): string {
  try { return `${config.provider}:${new URL(config.endpoint).origin}`; }
  catch { return `${config.provider}:`; }
}
export const defaultSpeech = (): SpeechConfig => ({
  enabled: false, provider: 'deepseek', endpoint: DEEPSEEK_TTS_ENDPOINT,
  model: 'tts-1', voice: 'stella', speed: 1, filterMarkdown: true,
});
/** 去除 Markdown 标记的朗读正文；整段重播使用，流式分块过滤在 speech-stream-turns.ts。 */
export function speechPlainText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`[^`]*`/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#>`~]/g, '')
    .trim();
}
export function speechTextError(config: SpeechConfig, text: string): string | undefined {
  if (!text.trim()) return '回复没有可朗读内容';
  if (text.length > SPEECH_TEXT_CHARACTERS) return '回复过长，未自动播报';
  if (config.provider === 'deepseek') {
    // 官方计费字符：汉字2，其他Unicode字符1；不截断用户正文。
    if (speechBilledCharacters(text) > SPEECH_BILLED_CHARACTERS) return '回复超过官方 10000 计费字符限制，未自动播报';
  }
  return undefined;
}
export type SpeechOfficialState = 'ready' | 'sign-in-required' | 'unavailable';
export interface SpeechOfficialStatus {
  state: SpeechOfficialState;
  voice: string;
  voices: string[];
}
export interface SpeechStatus {
  config: SpeechConfig;
  version: string | null;
  hasKey: boolean;
  available: boolean;
  /** 宿主官方语音朗读可用时的状态；缺省表示未安装或未启用。 */
  official?: SpeechOfficialStatus;
}
export interface SpeechAudio { mime: string; data: string; }
