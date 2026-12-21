import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { DEEPSEEK_TTS_ENDPOINT } from '../src/shared/speech.js';
import { flush, harness, terminalPrimitives, officialShellFixture, speechPlaybackStub, speechPrimitives } from './ui-harness.js';

test('终端设置放弃修改后保存与下载仍可用', async () => {
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  let saves = 0, downloads = 0;
  const officialState: any = { available: true, writable: true, dirty: true, invalid: false, saving: false, failed: false,
    timeoutMs: { text: '30000', overridden: false, invalid: false },
    maxOutputBytes: { text: '1048576', overridden: false, invalid: false } };
  const official = {
    hooks: { shellCard: { getSnapshot: () => officialState,
      subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; } } },
    edit() {}, resetField() {},
    discard() { notify(); },
    save() {
      saves++; officialState.saving = true; notify();
      void Promise.resolve().then(() => { officialState.saving = false; officialState.dirty = false; notify(); });
    },
  };
  const store = (value: unknown) => ({ getSnapshot: () => value, subscribe: () => () => {} });
  const h = await harness('src/client/TerminalSettings.tsx', 'TerminalSettings', {
    theme: { getSnapshot: () => ({ status: 'ready', value: { terminalFontFamily: '', terminalFontSize: 13 },
      base: {}, user: {}, writable: true, revision: 1 }), subscribe: () => () => {}, mutate: async () => true },
    terminal: store(undefined), sessions: store({ byId: {} }), official,
    officialText: (key: string) => key, isLive: () => true,
    palette: { store: store(undefined), supported: store(false),
      save: async () => {}, download: async () => { downloads++; return { catppuccin: {}, sourceRevision: 'r' }; } },
  }, { effects: true, modules: { '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() } });
  h.commitLayout();
  const form = () => h.render().find(n => n.props.onSave && n.props.onDiscard)!;
  form().props.onSave();
  await flush();
  assert.equal(saves, 1, '首次保存应发出');
  assert.match(JSON.stringify(h.render()), /设置已保存/);
  form().props.onDiscard();
  officialState.dirty = true; notify();
  h.commitLayout();
  form().props.onSave();
  await flush();
  assert.equal(saves, 2, '放弃修改后再次编辑并保存必须仍然发出');
  assert.match(JSON.stringify(h.render()), /设置已保存/);
});

test('官方终端外壳保存按 saving→clean 确认，abort 与超时都判未确认', async () => {
  const h = await harness('src/client/TerminalSettings.tsx', 'saveOfficial', {}, {
    footer: 'module.exports = { ...module.exports, saveOfficial };',
    modules: { '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() },
    setTimeout: (callback: () => void) => { pending.push(callback); return pending.length as unknown as ReturnType<typeof setTimeout>; },
    clearTimeout: () => {},
  });
  const pending: (() => void)[] = [];

  const clean = officialShellFixture();
  const original = clean.face.save;
  clean.face.save = () => { original(); queueMicrotask(() => clean.write({ saving: false, dirty: false })); };
  await h.invoke(clean.face, new AbortController().signal);
  assert.equal(clean.counters.saves, 1);
  assert.equal(clean.read().dirty, false);

  const aborted = new AbortController();
  const stuck = officialShellFixture();
  const pendingSave = h.invoke(stuck.face, aborted.signal);
  aborted.abort();
  await assert.rejects(pendingSave, /unconfirmed/);

  const timedOut = officialShellFixture();
  pending.length = 0;
  const hanging = h.invoke(timedOut.face, new AbortController().signal);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(pending.length, 1);
  pending[0]!();
  await assert.rejects(hanging, /unconfirmed/);
});

test('终端着色替换随槽位增删保持对称，候选人缺能力时退回官方组件', async () => {
  const calls: boolean[] = [], registered: { options: any; disposed: boolean }[] = [], listeners = new Set<() => void>();
  let entries: any[] = [];
  const slots = {
    entries: () => entries,
    register(options: any) { const row = { options, disposed: false }; registered.push(row); return () => { row.disposed = true; }; },
    inject: (_slot: string, factory: () => any) => factory(),
    subscribe: (_slot: string, listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const readable = <T,>(value: T) => ({ getSnapshot: () => value, subscribe: () => () => {} });
  const h = await harness('src/client/ColoredTerminal.tsx', 'installColoredTerminal', {}, {
    footer: 'module.exports = { ...module.exports, installColoredTerminal };',
    modules: { '@xterm/xterm': { Terminal: class {} }, '@xterm/addon-fit': { FitAddon: class {} }, '@xterm/xterm/css/xterm.css': '',
      '@deepseek-ai/dsh-client-ui-primitives': terminalPrimitives() },
  });
  const stop = h.invoke(slots, readable(undefined), readable(true), (ready: boolean) => calls.push(ready));
  assert.deepEqual(calls, [false]);

  const model = { state: readable(undefined), mount: () => () => {}, connect() {}, refresh() {}, write() {}, resize() {}, acknowledge() {} };
  // 0.3.0-rc.2 的 TerminalInjected 只有 view/keyedHooks，主题改走标准 useTheme 属性。
  const terminalFace = () => ({ view: () => model, keyedHooks: { terminal: () => model.state } });
  entries = [{ component: () => null, options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal', priority: 0 },
    locale: 'sidebarTerminal', inject: terminalFace }];
  notify();
  assert.deepEqual(calls, [false, true]);
  assert.equal(registered.length, 1);
  assert.equal(registered[0]!.options.priority, -1);
  assert.equal(registered[0]!.options.locale, 'sidebarTerminal');
  const overlay = registered[0]!.options.inject('session-1');
  assert.equal(typeof overlay.view, 'function');
  assert.equal(typeof overlay.hooks.palette.getSnapshot, 'function');

  entries = [];
  notify();
  assert.deepEqual(calls, [false, true, false]);
  assert.equal(registered[0]!.disposed, true);

  stop();
  assert.deepEqual(calls, [false, true, false, false]);
});

test('自动播报按钮跟随组件开关与播放状态，点击即切换', async () => {
  const stub = speechPlaybackStub();
  const released: string[] = [];
  const h = await harness('src/client/SpeechControl.tsx', 'SpeechControl', {
    sessionId: 's1', playback: stub.playback,
    sessions: { retain: () => ({ ready: Promise.resolve({ eventSource: {
      getSnapshot: () => ({ entries: [], revision: 0 }), subscribe: () => () => {} } }), release() { released.push('s1'); } }) },
    component: { subscribe: () => () => {}, getSnapshot: () => true },
  }, { effects: true, modules: { '@deepseek-ai/dsh-client-ui-primitives': speechPrimitives() } });
  const button = () => h.render().find(n => n.props && 'data-workbase-speech-auto' in n.props);
  stub.set({ id: 'm1' }, true);
  h.commitLayout();
  assert.equal(button().props['aria-label'], '关闭自动播报');
  assert.equal(button().props['aria-pressed'], true);
  assert.ok(button().props['data-playing'] !== undefined);
  button().props.onClick();
  assert.deepEqual(stub.calls, ['toggle']);

  stub.set({ id: 'm1' }, false, undefined, '语音服务未配置');
  assert.equal(h.render().find(n => n.props && n.props.label === '语音服务未配置')!.props.label, '语音服务未配置');

  h.props.component = { subscribe: () => () => {}, getSnapshot: () => false };
  assert.equal(h.render().find(n => n.props && 'data-workbase-speech-auto' in n.props), undefined);
});

test('播报设置按可用性与服务商切换字段，草稿改动即时落盘', async () => {
  const changes: string[] = [];
  const draft: any = {
    status: { available: true }, error: '', busy: false, key: '', hasSavedKey: false,
    previewBusy: false, previewPlaying: false, previewError: '', cloneBusy: false, cloneError: '',
    config: { enabled: false, provider: 'deepseek', endpoint: 'x', voice: 'stella', model: 'tts-1', speed: 1, filterMarkdown: true },
    changed() { changes.push('changed'); },
    load: async () => { changes.push('load'); },
    togglePreview: async () => { changes.push('preview'); },
    cloneVoice: async () => { changes.push('clone'); return true; },
    stopPreview() { changes.push('stop-preview'); },
    async setOfficialVoice(voice: string) { changes.push(`voice:${voice}`); },
  };
  const h = await harness('src/client/SpeechSettings.tsx', 'SpeechSettings', { draft, disabled: false }, {
    modules: { '@deepseek-ai/dsh-client-ui-primitives': { ...terminalPrimitives(),
      Picker: (props: any) => createElement('select', { 'data-picker': props.label, value: props.value, disabled: props.disabled, onChange: props.onChange }, props.children) } },
  });
  const picker = (label: string) => h.render().find(n => n.props && n.props.label === label && typeof n.props.onChange === 'function')!;
  const checkbox = () => h.render().find(n => n.type === 'input' && n.props.type === 'checkbox')!;
  assert.equal(h.render().find(n => n.type === 'p' && n.props.role === 'status'), undefined);
  assert.equal(JSON.stringify(picker('朗读服务').props.options.map((option: any) => option.label)),
    JSON.stringify(['DeepSeek', '小米 MiMo', '硅基流动', 'MiniMax', '豆包语音', '自定义协议']));
  assert.equal(JSON.stringify(picker('朗读服务').props.options.map((option: any) => option.value)),
    JSON.stringify(['deepseek', 'mimo', 'siliconflow', 'minimax', 'volcengine', 'custom']));
  checkbox().props.onChange({ target: { checked: true } });
  assert.deepEqual(draft.config.enabled, true);
  assert.deepEqual(changes, ['changed']);

  picker('朗读服务').props.onChange('custom');
  assert.equal(draft.config.provider, 'compatible');
  assert.equal(draft.config.vendor, 'custom');
  assert.equal(draft.config.endpoint, 'https://api.openai.com/v1/audio/speech');
  assert.equal(draft.config.voice, 'alloy');
  const modelText = () => h.render().find(n => n.type === 'input' && n.props['aria-label'] === '语音模型')!;
  const voiceText = () => h.render().find(n => n.type === 'input' && n.props['aria-label'] === '音色')!;
  assert.equal(modelText().props.value, 'tts-1');
  assert.equal(voiceText().props.value, 'alloy');
  assert.equal(modelText().props.className, 'settings-text-control');
  assert.equal(voiceText().props.className, 'settings-text-control');
  const numberInput = () => h.render().find(n => n.type === 'input' && n.props.type === 'number')!;
  assert.equal(numberInput().props.value, 1);
  assert.equal(numberInput().props.min, '0.25');
  assert.equal(numberInput().props.max, '4');
  assert.equal(numberInput().props.step, '0.25');
  assert.equal(numberInput().props.className, 'settings-text-control');
  const texts = h.render().filter(n => n.type === 'input' && n.props.type === 'text').length;
  assert.equal(texts, 3);
  const credentialInputs = h.render().filter(n => n.type === 'input' && ['text', 'password'].includes(n.props.type));
  assert.equal(credentialInputs.length, 4);
  assert.equal(credentialInputs[0]!.props.type, 'text');
  assert.equal(credentialInputs[1]!.props.type, 'password');
  assert.equal(picker('朗读服务').props.value, 'custom');
  picker('朗读服务').props.onChange('mimo');
  assert.equal(draft.config.provider, 'compatible');
  assert.equal(draft.config.vendor, 'mimo');
  assert.equal(draft.config.endpoint, 'https://api.xiaomimimo.com/v1/chat/completions');
  assert.equal(draft.config.model, 'mimo-v2.5-tts');
  assert.equal(draft.config.voice, 'mimo_default');
  picker('朗读服务').props.onChange('custom');
  assert.equal(draft.config.vendor, 'custom');
  assert.equal(draft.config.endpoint, 'https://api.openai.com/v1/audio/speech');
  assert.equal(draft.config.model, 'tts-1');
  assert.equal(draft.config.voice, 'alloy');
  let html = h.render();
  const advancedSwitch = html.find(n => n.type === 'input' && n.props['aria-label'] === '高级协议配置')!;
  advancedSwitch.props.onChange({ target: { checked: true } });
  picker('响应格式').props.onChange('json-base64');
  assert.equal(draft.config.protocol.responseType, 'json-base64');
  html = h.render();
  assert.ok(html.some(n => n.type === 'button' && n.props['aria-label'] === '试听'));
  voiceText().props.onChange({ target: { value: 'typed-voice' } });
  assert.equal(draft.config.voice, 'typed-voice');
  modelText().props.onChange({ target: { value: 'typed-model' } });
  assert.equal(draft.config.model, 'typed-model');
  assert.equal(h.render().some(n => n.type === 'button' && String(n.props.children) === '获取选项'), false);
  assert.equal(html.some(n => n.props && n.props['aria-label'] === '选择语音文件'), false);
  const cloneSwitch = html.find(n => n.type === 'input' && n.props['aria-label'] === '语音克隆')!;
  cloneSwitch.props.onChange({ target: { checked: true } });
  html = h.render();
  assert.ok(html.some(n => n.props && n.props['aria-label'] === '选择语音文件'));
  assert.equal(html.some(n => n.props && n.props['aria-label'] === '选择授权录音'), false);
  assert.ok(html.some(n => n.type === 'button' && String(n.props.children) === '克隆音色'));

  draft.config = { ...draft.config, model: 'custom-model', voice: 'voice_cloned', speed: 1.1 };
  assert.equal(modelText().props.value, 'custom-model');
  assert.equal(voiceText().props.value, 'voice_cloned');
  assert.equal(numberInput().props.value, 1.1);
  numberInput().props.onChange({ target: { valueAsNumber: 1.25 } });
  assert.equal(draft.config.speed, 1.25);

  picker('朗读服务').props.onChange('deepseek');
  assert.equal(draft.config.endpoint, DEEPSEEK_TTS_ENDPOINT);
  assert.equal(draft.config.voice, 'stella');
  assert.equal(h.render().filter(n => n.type === 'input' && n.props.type === 'text').length, 0);

  draft.status = { available: true, official: { state: 'ready', voice: 'tide', voices: ['stella', 'tide'] } };
  const officialVoice = picker('音色');
  assert.equal(officialVoice.props.value, 'tide');
  officialVoice.props.onChange('stella');
  assert.deepEqual(changes.slice(-1), ['voice:stella']);
  const preview = h.render().find(n => n.type === 'button' && n.props['aria-label'] === '试听')!;
  preview.props.onClick();
  await Promise.resolve();
  assert.deepEqual(changes.slice(-1), ['preview']);

  draft.status = { available: false };
  const warning = h.render().find(n => n.props && n.props.className === 'wb-warning');
  assert.match(String(warning.props.children), /官方凭据存储不可用/);
  assert.equal(checkbox().props.disabled, true);

  draft.status = { available: true }; draft.error = '密钥无效';
  h.render().find(n => n.type === 'button')!.props.onClick();
  assert.deepEqual(changes.slice(-1), ['load']);
});
