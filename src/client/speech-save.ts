import type { Command } from '../shared/commands.js';
import { defaultSpeech, speechConfigSchema, speechCredentialScope, SPEECH_CLONE_PATH,
  type SpeechAudio, type SpeechMedia, type SpeechStatus } from '../shared/speech.js';

export class SpeechSave {
  status?: SpeechStatus;
  private currentConfig = defaultSpeech();
  get config() { return this.currentConfig; }
  set config(value) {
    if (speechCredentialScope(value) !== speechCredentialScope(this.currentConfig)) {
      this.key = ''; this.clearKey = false;
    }
    this.releasePreview();
    this.currentConfig = value;
  }
  get hasSavedKey() {
    return !!this.status?.hasKey && speechCredentialScope(this.config) === speechCredentialScope(this.status.config);
  }
  key = '';
  clearKey = false;
  busy = false;
  error = '';
  previewBusy = false;
  previewPlaying = false;
  previewError = '';
  cloneBusy = false;
  cloneError = '';
  private previewController?: AbortController;
  private previewAudio?: HTMLAudioElement;
  private previewUrl?: string;
  constructor(private readonly send: (command: Command, signal?: AbortSignal) => Promise<unknown>, readonly changed: () => void,
    private readonly request?: typeof fetch) {}
  get dirty() {
    return !!this.status && (JSON.stringify(this.config) !== JSON.stringify(this.status.config) || !!this.key || this.clearKey);
  }
  async load() {
    if (this.busy) return;
    this.busy = true; this.error = ''; this.changed();
    try {
      const status = await this.send({ op: 'speech-status' }) as SpeechStatus;
      this.status = status; this.config = { ...status.config }; this.key = ''; this.clearKey = false;
    } catch (error) { this.error = error instanceof Error ? error.message : '播报配置读取失败'; }
    finally { this.busy = false; this.changed(); }
  }
  async flush() {
    if (this.busy) return false;
    if (!this.dirty) return true;
    if (!speechConfigSchema.safeParse(this.config).success) { this.error = '请检查播报地址、模型、音色与语速'; this.changed(); return false; }
    const official = this.config.provider === 'deepseek' ? this.status?.official : undefined;
    if (this.config.enabled && this.config.provider === 'deepseek' && official?.state !== 'ready' &&
      (this.clearKey || !(this.key.trim() || this.hasSavedKey))) {
      this.error = official?.state === 'sign-in-required'
        ? '请登录 DeepSeek 账号或配置 DeepSeek API Key 后启用官方语音朗读'
        : official ? '官方语音朗读当前不可用' : '请配置 DeepSeek API Key 后启用官方播报';
      this.changed(); return false;
    }
    this.busy = true; this.error = ''; this.changed();
    try {
      this.status = await this.send({ op: 'speech-save', version: this.status!.version,
        config: this.config, key: this.key || undefined, clearKey: this.clearKey }) as SpeechStatus;
      this.config = { ...this.status.config }; this.key = ''; this.clearKey = false; return true;
    } catch (error) { this.error = error instanceof Error ? error.message : '播报配置保存失败'; return false; }
    finally { this.busy = false; this.changed(); }
  }
  /** 官方模式音色直接写宿主配置；保留尚未保存的草稿字段。 */
  async setOfficialVoice(voice: string) {
    if (this.busy) return;
    if (!this.status?.official) return;
    this.busy = true; this.error = ''; this.changed();
    try { this.status = await this.send({ op: 'speech-official-voice', voice }) as SpeechStatus; }
    catch (error) { this.error = error instanceof Error ? error.message : '官方音色保存失败'; }
    finally { this.busy = false; this.changed(); }
  }
  private releasePreview() {
    this.previewController?.abort();
    this.previewController = undefined;
    if (this.previewAudio) {
      this.previewAudio.onended = null; this.previewAudio.onerror = null;
      this.previewAudio.pause(); this.previewAudio = undefined;
    }
    if (this.previewUrl) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = undefined; }
    this.previewBusy = false; this.previewPlaying = false;
  }
  /** 停止正在请求或播放的试听。 */
  stopPreview() {
    if (!this.previewBusy && !this.previewPlaying && !this.previewController && !this.previewAudio && !this.previewUrl) return;
    this.releasePreview(); this.changed();
  }
  /** 用当前草稿配置播放示例句；再次触发停止。 */
  async togglePreview() {
    if (this.previewBusy || this.previewPlaying) { this.stopPreview(); return; }
    if (this.busy) return;
    if (!speechConfigSchema.safeParse(this.config).success) {
      this.previewError = '请检查朗读服务地址、模型、音色与语速'; this.changed(); return;
    }
    const controller = new AbortController();
    this.previewController = controller;
    this.previewBusy = true; this.previewError = ''; this.changed();
    try {
      const audio = await this.send({ op: 'speech-preview', config: { ...this.config },
        ...(this.key ? { key: this.key } : {}) }, controller.signal) as SpeechAudio;
      if (this.previewController !== controller) return;
      this.previewController = undefined;
      if (!audio || typeof audio.mime !== 'string' || typeof audio.data !== 'string') throw new Error('试听返回无效音频');
      const bytes = Uint8Array.from(atob(audio.data), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: audio.mime }));
      const player = new Audio(url);
      this.previewUrl = url; this.previewAudio = player; this.previewBusy = false; this.previewPlaying = true;
      player.onended = () => {
        if (this.previewAudio !== player) return;
        this.releasePreview(); this.changed();
      };
      player.onerror = () => {
        if (this.previewAudio !== player) return;
        this.releasePreview(); this.previewError = '音频播放失败，请重试'; this.changed();
      };
      this.changed();
      try { await player.play(); }
      catch {
        if (this.previewAudio === player && !controller.signal.aborted) {
          this.releasePreview(); this.previewError = '自动播放受阻，请点击试听重播'; this.changed();
        }
      }
    } catch (error) {
      if (this.previewController !== controller) return;
      const aborted = controller.signal.aborted;
      this.releasePreview();
      if (aborted) { this.changed(); return; }
      this.previewError = error instanceof Error ? error.message : '试听失败';
      this.changed();
    }
  }
  /** 用草稿服务创建自定义音色，成功后把返回的 voice ID 写入音色。 */
  async cloneVoice(input: { name?: string; sample: SpeechMedia }): Promise<boolean> {
    if (this.cloneBusy) return false;
    const parsed = speechConfigSchema.safeParse(this.config);
    if (!parsed.success) { this.cloneError = '请检查朗读服务地址、模型、音色与语速'; this.changed(); return false; }
    if (parsed.data.provider !== 'compatible') {
      this.cloneError = 'DeepSeek 云端服务不支持自定义音色克隆'; this.changed(); return false;
    }
    this.cloneBusy = true; this.cloneError = ''; this.changed();
    try {
      const response = await (this.request ?? fetch)(SPEECH_CLONE_PATH.replace(/^\//, ''), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: parsed.data, ...(this.key ? { key: this.key } : {}),
          ...(input.name ? { name: input.name } : {}), sample: input.sample }),
      });
      const result = await response.json().catch(() => null) as { voice?: unknown; message?: unknown } | null;
      if (!response.ok) throw new Error(typeof result?.message === 'string' && result.message
        ? result.message : `语音克隆失败（HTTP ${response.status}）`);
      if (typeof result?.voice !== 'string' || !result.voice.trim()) throw new Error('语音克隆未返回有效音色');
      const model = (result as { model?: unknown }).model;
      this.config = { ...this.config, voice: result.voice.trim(),
        ...(typeof model === 'string' && model.trim() ? { model: model.trim() } : {}) };
      this.changed();
      return true;
    } catch (error) {
      this.cloneError = error instanceof Error ? error.message : '语音克隆失败';
      return false;
    } finally { this.cloneBusy = false; this.changed(); }
  }
}
