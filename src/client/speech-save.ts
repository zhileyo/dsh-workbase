import type { Command } from '../shared/commands.js';
import { defaultSpeech, speechConfigSchema, speechCredentialScope, type SpeechStatus } from '../shared/speech.js';

export class SpeechSave {
  status?: SpeechStatus;
  private currentConfig = defaultSpeech();
  get config() { return this.currentConfig; }
  set config(value) {
    if (speechCredentialScope(value) !== speechCredentialScope(this.currentConfig)) {
      this.key = ''; this.clearKey = false;
    }
    this.currentConfig = value;
  }
  get hasSavedKey() {
    return !!this.status?.hasKey && speechCredentialScope(this.config) === speechCredentialScope(this.status.config);
  }
  key = '';
  clearKey = false;
  busy = false;
  error = '';
  constructor(private readonly send: (command: Command) => Promise<unknown>, readonly changed: () => void) {}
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
}
