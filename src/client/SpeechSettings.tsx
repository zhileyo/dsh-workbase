import { useEffect, useRef, useState } from 'react';
import type { SpeechSave } from './speech-save.js';
import { errorText } from './i18n.js';
import { Icon, Picker } from './ui.js';
import { DEEPSEEK_TTS_ENDPOINT, SPEECH_AUDIO_MAX_BYTES, SPEECH_VENDOR_PRESETS, speechCloneAvailable, speechVendorOf,
  type SpeechMedia, type SpeechProtocol, type SpeechVendor } from '../shared/speech.js';

const SERVICE_OPTIONS = [
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'mimo', label: '小米 MiMo' },
  { value: 'siliconflow', label: '硅基流动' },
  { value: 'minimax', label: 'MiniMax' },
  { value: 'volcengine', label: '豆包语音' },
  { value: 'custom', label: '自定义协议' },
] as const;
const headersText = (headers?: SpeechProtocol['extraHeaders']) => (headers ?? []).map(item => `${item.name}: ${item.value}`).join('\n');
const parseHeadersText = (text: string): NonNullable<SpeechProtocol['extraHeaders']> =>
  text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).flatMap(line => {
    const at = line.indexOf(':');
    if (at <= 0) return [];
    const name = line.slice(0, at).trim(), value = line.slice(at + 1).trim();
    return /^[A-Za-z0-9-]+$/.test(name) && !/[\r\n]/.test(value) ? [{ name, value }] : [];
  }).slice(0, 20);

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
};
async function readMedia(file: File): Promise<SpeechMedia> {
  return { name: file.name, mime: file.type || 'application/octet-stream', data: toBase64(new Uint8Array(await file.arrayBuffer())) };
}

export function SpeechSettings({ draft, disabled }: { draft: SpeechSave; disabled: boolean }) {
  const locked = disabled || draft.busy || !draft.status?.available;
  const official = draft.config.provider === 'deepseek';
  const hostOfficial = official ? draft.status?.official : undefined;
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [cloneEnabled, setCloneEnabled] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(draft.config.protocol));
  const [fileError, setFileError] = useState('');
  const sampleInput = useRef<HTMLInputElement>(null);
  const vendor = speechVendorOf(draft.config);
  const service = official ? 'deepseek' : vendor === 'openai' ? 'custom' : vendor;
  const cloneAvailable = !official && speechCloneAvailable(draft.config);
  const protocol = draft.config.protocol;
  const setProtocol = (patch: Partial<SpeechProtocol>) => {
    const next: Record<string, unknown> = { ...(protocol ?? {}), ...patch };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    draft.config = { ...draft.config, protocol: Object.keys(next).length ? next as SpeechProtocol : undefined };
    draft.changed();
  };
  useEffect(() => () => { draft.stopPreview(); }, [draft]);
  const phase = draft.previewBusy ? 'loading' : draft.previewPlaying ? 'playing' : undefined;
  const previewLabel = phase === undefined ? '试听' : '停止试听';
  const previewButton = (unavailable = false) => <button type="button" className="wb-speech-preview"
    disabled={locked || draft.cloneBusy || unavailable}
    aria-label={previewLabel} title={previewLabel} data-speech-preview={phase ?? 'idle'}
    onClick={() => { void draft.togglePreview(); }}>
    {phase === undefined ? <Icon name="speaker" size={16}/>
      : <span className="wb-speech-preview-bars" aria-hidden="true">
        {Array.from({ length: phase === 'loading' ? 4 : 5 }, (_, index) => <i key={index}/>)}
      </span>}
  </button>;
  const chooseFile = (file: File | undefined) => {
    setFileError('');
    if (!file) { setSampleFile(null); return; }
    if (file.size > SPEECH_AUDIO_MAX_BYTES) { setFileError('语音文件不能超过 10MiB'); setSampleFile(null); return; }
    setSampleFile(file);
  };
  const clone = async () => {
    if (!sampleFile || draft.cloneBusy) return;
    setFileError('');
    try {
      const sample = await readMedia(sampleFile);
      await draft.cloneVoice({ name: sampleFile.name.replace(/\.[^.]+$/, '').trim() || 'workbase-voice', sample });
    } catch (error) { setFileError(error instanceof Error ? error.message : '语音文件读取失败'); }
  };
  return <>
    {!draft.status && !draft.error && <p role="status">正在读取播报配置…</p>}
    {draft.status && !draft.status.available && <p className="wb-warning">官方凭据存储不可用，暂不能保存播报配置</p>}
    {draft.error && <p role="alert" className="wb-warning">{errorText(draft.error)}</p>}
    {draft.error && <button type="button" disabled={disabled || draft.busy} onClick={() => { void draft.load(); }}>放弃草稿并重新读取播报配置</button>}
    <label className="wb-setting-row setting-row"><div><strong>自动播报回复</strong><small>默认关闭；会话顶部喇叭切换自动播报，回复下方喇叭可手动重播。</small></div>
      <input type="checkbox" checked={draft.config.enabled} disabled={locked} onChange={e => { draft.config = { ...draft.config, enabled: e.target.checked }; draft.changed(); }}/></label>
    <label className="wb-setting-row setting-row"><div><strong>朗读服务</strong></div>
      <Picker label="朗读服务" value={service} disabled={locked} onChange={value => {
        if (!SERVICE_OPTIONS.some(option => option.value === value)) return;
        setSampleFile(null); setCloneEnabled(false); setFileError('');
        draft.cloneError = ''; draft.previewError = '';
        if (value === 'deepseek') {
          draft.config = { ...draft.config, provider: 'deepseek', vendor: undefined, protocol: undefined,
            endpoint: DEEPSEEK_TTS_ENDPOINT, model: 'tts-1', voice: 'stella', speed: 1 };
        } else {
          const next = SPEECH_VENDOR_PRESETS[value as SpeechVendor];
          draft.config = { ...draft.config, provider: 'compatible', vendor: value as SpeechVendor, protocol: undefined,
            endpoint: next.endpoint, model: next.model, voice: next.voice, speed: 1 };
        }
        draft.changed();
      }} options={[...SERVICE_OPTIONS]}/></label>
    {official ? <>
      {hostOfficial ? <>
        <div className="wb-setting-row setting-row"><div><strong>音色</strong>
          <small>与官方语音朗读共用同一音色，选择后即保存。</small></div>
          <div className="wb-speech-voice-control">
            {previewButton(hostOfficial.state !== 'ready')}
            <Picker label="音色" value={hostOfficial.voice} disabled={locked}
              options={hostOfficial.voices.map(voice => ({ value: voice, label: OFFICIAL_VOICES[voice] ?? voice }))}
              onChange={voice => { if (voice && voice !== hostOfficial.voice) void draft.setOfficialVoice(voice); }}/>
          </div>
        </div>
        {hostOfficial.state === 'sign-in-required' && <p className="wb-warning">官方语音朗读需要登录 DeepSeek 账号或配置 DeepSeek API Key；在工作台中的授权与官方语音朗读共用。</p>}
        {hostOfficial.state === 'unavailable' && <p className="wb-warning">官方语音朗读当前不可用，请在官方语音朗读设置中检查配置。</p>}
      </> : <div className="wb-setting-row setting-row"><div><strong>音色</strong></div>
        <div className="wb-speech-voice-control">
          {previewButton()}
          <Picker label="音色" value={draft.config.voice} disabled={locked}
            options={[{ value: 'stella', label: 'stella' }, { value: 'tide', label: 'tide' }]}
            onChange={voice => { draft.config = { ...draft.config, voice }; draft.changed(); }}/>
        </div>
      </div>}
      <label className="wb-setting-row setting-row"><div><strong>过滤 Markdown</strong><small>过滤标记、链接和代码块，保留可朗读正文。</small></div>
        <input type="checkbox" checked={draft.config.filterMarkdown} disabled={locked}
          onChange={e => { draft.config = { ...draft.config, filterMarkdown: e.target.checked }; draft.changed(); }}/></label>
    </> : <>
    <label className="field"><span>服务地址（完整 HTTPS 接口）</span>
      <input type="text" disabled={locked} value={draft.config.endpoint} maxLength={2000}
        placeholder="https://api.openai.com/v1/audio/speech"
        onChange={e => { draft.config = { ...draft.config, endpoint: e.target.value }; draft.changed(); }}/></label>
    <label className="field"><span>服务密钥</span><input type="password" autoComplete="new-password" value={draft.key} disabled={locked}
      maxLength={4000} placeholder={draft.hasSavedKey ? '已保存密钥；留空保留' : '未配置密钥；无认证服务可留空'}
      onChange={e => { draft.key = e.target.value; draft.changed(); }}/></label>
    <div className="wb-setting-row setting-row"><div><strong>语音模型</strong></div>
      <input type="text" className="settings-text-control" aria-label="语音模型" disabled={locked}
        value={draft.config.model} maxLength={200}
        onChange={e => { draft.config = { ...draft.config, model: e.target.value }; draft.changed(); }}/></div>
    <div className="wb-setting-row setting-row"><div><strong>音色</strong></div>
      <div className="wb-speech-voice-control">
        {previewButton()}
        <input type="text" className="settings-text-control" aria-label="音色" disabled={locked}
          value={draft.config.voice} maxLength={200}
          onChange={e => { draft.config = { ...draft.config, voice: e.target.value }; draft.changed(); }}/>
      </div></div>
    <div className="wb-setting-row setting-row"><div><strong>语速（0.25–4）</strong></div>
      <input type="number" className="settings-text-control" aria-label="语速（0.25–4）" min="0.25" max="4" step="0.25"
        disabled={locked} value={Number.isFinite(draft.config.speed) ? draft.config.speed : ''}
        onChange={e => { draft.config = { ...draft.config, speed: e.target.valueAsNumber }; draft.changed(); }}/></div>
    <label className="wb-setting-row setting-row"><div><strong>高级协议配置</strong>
      <small>覆盖鉴权、附加请求头、请求体模板与响应解析；留空跟随服务商预设。</small></div>
      <input type="checkbox" aria-label="高级协议配置" checked={advancedOpen} disabled={locked}
        onChange={e => { setAdvancedOpen(e.target.checked); }}/></label>
    {advancedOpen && <div className="setting-dependent wb-speech-advanced">
      <div className="wb-setting-row setting-row"><div><strong>响应格式</strong></div>
        <Picker label="响应格式" value={protocol?.responseType ?? 'binary'} disabled={locked}
          onChange={value => { if (value !== 'binary' && value !== 'json-base64' && value !== 'json-hex') return;
            setProtocol({ responseType: value }); }}
          options={[{ value: 'binary', label: '二进制音频' }, { value: 'json-base64', label: 'JSON Base64' },
            { value: 'json-hex', label: 'JSON Hex' }]}/></div>
      <label className="field"><span>响应字段路径</span><input type="text" disabled={locked} value={protocol?.responsePath ?? ''}
        placeholder="如 data.audio 或 choices.*.message.audio.data"
        onChange={e => { setProtocol({ responsePath: e.target.value.trim() || undefined }); }}/></label>
      <label className="field"><span>鉴权请求头</span><input type="text" disabled={locked} value={protocol?.authHeader ?? ''}
        placeholder="留空跟随预设（Authorization / api-key / X-Api-Key）"
        onChange={e => { setProtocol({ authHeader: e.target.value.trim() || undefined }); }}/></label>
      <div className="wb-setting-row setting-row"><div><strong>鉴权前缀</strong></div>
        <Picker label="鉴权前缀" value={protocol?.authPrefix ?? ''} disabled={locked}
          onChange={value => { if (value !== '' && value !== 'bearer' && value !== 'raw' && value !== 'bearer-semicolon') return;
            setProtocol({ authPrefix: value || undefined }); }}
          options={[{ value: '', label: '跟随预设' }, { value: 'bearer', label: 'Bearer' },
            { value: 'raw', label: '原样' }, { value: 'bearer-semicolon', label: 'Bearer;' }]}/></div>
      <label className="field"><span>附加请求头</span><textarea rows={3} disabled={locked} value={headersText(protocol?.extraHeaders)}
        placeholder="每行一项 Name: Value"
        onChange={e => { const headers = parseHeadersText(e.target.value);
          setProtocol({ extraHeaders: headers.length ? headers : undefined }); }}/></label>
      <label className="field"><span>请求体模板</span><textarea rows={5} disabled={locked} value={protocol?.bodyTemplate ?? ''}
        placeholder='{"model":"{{model}}","voice":"{{voice}}","speed":{{speed}},"input":"{{text}}"}'
        onChange={e => { setProtocol({ bodyTemplate: e.target.value || undefined }); }}/></label>
      <label className="field"><span>克隆接口地址</span><input type="text" disabled={locked} value={protocol?.cloneUrl ?? ''}
        placeholder="留空按服务商推导"
        onChange={e => { setProtocol({ cloneUrl: e.target.value.trim() || undefined }); }}/></label>
      <label className="field"><span>克隆样本字段</span><input type="text" disabled={locked} value={protocol?.cloneField ?? ''}
        placeholder="留空使用 audio_sample"
        onChange={e => { setProtocol({ cloneField: e.target.value.trim() || undefined }); }}/></label>
      <label className="field"><span>克隆返回字段路径</span><input type="text" disabled={locked} value={protocol?.cloneResponsePath ?? ''}
        placeholder="留空自动识别 id / voice_id / uri"
        onChange={e => { setProtocol({ cloneResponsePath: e.target.value.trim() || undefined }); }}/></label>
    </div>}
    <label className="wb-setting-row setting-row"><div><strong>语音克隆</strong>
      <small>{cloneAvailable ? '开启后可上传语音文件创建自定义音色，克隆成功后自动填入音色。' : '当前服务商不支持自动语音克隆。'}</small></div>
      <input type="checkbox" aria-label="语音克隆" checked={cloneEnabled && cloneAvailable} disabled={locked || draft.cloneBusy || !cloneAvailable}
        onChange={e => {
          const next = e.target.checked; setCloneEnabled(next);
          if (!next) { setSampleFile(null); setFileError(''); }
        }}/></label>
    {cloneEnabled && cloneAvailable && <div className="setting-dependent wb-speech-clone">
      <div className="field wb-speech-file-field">
        <span>语音文件</span>
        <div className="wb-speech-file">
          <button type="button" disabled={locked || draft.cloneBusy} onClick={() => sampleInput.current?.click()}>选择语音文件</button>
          <input ref={sampleInput} type="file" hidden accept="audio/*,.mp3,.wav,.ogg,.aac,.flac,.webm,.mp4"
            aria-label="选择语音文件" onChange={e => { chooseFile(e.target.files?.[0]); e.target.value = ''; }}/>
          <span className="wb-speech-file-name">{sampleFile?.name ?? '未选择'}</span>
        </div>
        <small>MP3、WAV、OGG、AAC、FLAC、WebM 或 MP4，最大 10MiB。</small>
      </div>
      <div className="wb-speech-actions">
        <button type="button" disabled={locked || draft.cloneBusy || !sampleFile} onClick={() => { void clone(); }}>
          {draft.cloneBusy ? '正在克隆音色…' : '克隆音色'}
        </button>
      </div>
      {fileError && <p role="alert" className="wb-warning">{fileError}</p>}
      {draft.cloneError && <p role="alert" className="wb-warning">{errorText(draft.cloneError)}</p>}
    </div>}
    </>}
    {official && !hostOfficial && <label className="field"><span>服务密钥</span><input type="password" autoComplete="new-password" value={draft.key} disabled={locked}
      maxLength={4000} placeholder={draft.hasSavedKey ? '已保存密钥；留空保留' : '填写 DeepSeek API Key'}
      onChange={e => { draft.key = e.target.value; draft.changed(); }}/></label>}
    {draft.previewError && <p role="alert" className="wb-warning">{errorText(draft.previewError)}</p>}
  </>;
}

// 官方语音朗读的展示名，取自官方插件词典；未知音色原样显示。
const OFFICIAL_VOICES: Record<string, string> = { stella: '海星（女声）', tide: '暗潮（男声）' };
