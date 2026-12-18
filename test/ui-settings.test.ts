import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../src/shared/model.js';
import { Modal } from '../src/client/ui.js';
import { UiMemory } from '../src/client/api.js';
import { defaultProjectRules } from '../src/shared/project-rules.js';
import { flush, harness, fixture } from './ui-harness.js';

test('管理快照跨卸载复用，同模块不同连接及同连接不同模块保持隔离', async () => {
  const h = await harness('src/client/ui.tsx', 'usePanelSnapshot', {});
  const api = {}, otherApi = {}, snapshot = { revision: 7, records: ['已加载'] };
  const [empty, save] = h.invoke(api, 'skills');
  assert.equal(empty, undefined);
  save(snapshot);
  h.remount();
  assert.equal(h.invoke(api, 'skills')[0], snapshot);
  h.remount();
  assert.equal(h.invoke(api, 'mcp')[0], undefined);
  h.remount();
  assert.equal(h.invoke(otherApi, 'skills')[0], undefined);
  h.remount();
  assert.equal(h.invoke(api, 'skills')[0], snapshot);
});

test('规则跨页保留草稿并独立自动保存，无效规则不混入设置提交', async () => {
  const { snapshot } = fixture(), calls: any[] = [], rulesCalls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return false; },
    call: async (command: any) => { rulesCalls.push(command); }, onClose() {}, pickDirectory: async () => null });
  const rules = defaultProjectRules();
  rules.global = { enabled: true, content: '# 全局' };
  rules.projects = [{ id: 'r1', name: '约定', enabled: true, projectIds: ['p'], content: '**项目**' }];
  const editor = () => h.render().find(n => n.props?.scope === 'global' && n.props?.value?.global)!;
  editor().props.onChange(rules);
  h.render().find(n => n.props?.id === 'wb-settings-tab-appearance')!.props.onClick();
  assert.equal(editor().props.value.projects[0].content, '**项目**');
  const submit = async () => { h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} }); await flush(); };
  await submit();
  assert.deepEqual(JSON.parse(JSON.stringify(rulesCalls[0].rules)), rules);
  assert.deepEqual(JSON.parse(JSON.stringify(rulesCalls[0].expectedRules)), defaultProjectRules());
  assert.equal(calls[0].options.rules, undefined);
  assert.deepEqual(snapshot.preferences.rules, defaultProjectRules());
  const invalid = structuredClone(rules); invalid.global.content = '';
  editor().props.onChange(invalid);
  await submit(); assert.equal(calls.length, 2);
  assert.equal(rulesCalls.length, 1);
  invalid.global.enabled = false;
  editor().props.onChange(invalid);
  await submit(); assert.equal(calls.length, 3);
  assert.equal(rulesCalls.length, 2);
});

test('项目规则列表的添加及详情请求交给设置外层，不建立独立Modal', async () => {
  const value = { ...defaultProjectRules(), projects: [{ id: 'r', name: '规则', enabled: false, projectIds: [], content: '' }] };
  const selected: string[] = [], changed: any[] = [];
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'ProjectRulesSettings', {
    scope: 'projects', value, projects: [], disabled: false,
    onChange: (next: any) => changed.push(next), select: (id: string) => selected.push(id),
  });
  h.render().find(n => n.props?.className === 'rules-name')!.props.onClick();
  assert.deepEqual(selected, ['r']);
  h.render().find(n => n.type === 'button' && n.props.children === '添加规则')!.props.onClick();
  assert.deepEqual(selected, ['r', 'new-rule']);
  assert.equal(changed[0].projects.at(-1).id, 'new-rule');
  assert.equal(h.render().some(n => n.type?.name === 'Modal'), false);
});

test('设置项目规则详情复用ModalFlow，返回保留设置及规则草稿，编辑不提交其他配置', async () => {
  const { snapshot } = fixture();
  snapshot.preferences.rules = { ...defaultProjectRules(), projects: [{ id: 'r', name: '规则', enabled: false, projectIds: [], content: '' }] };
  const saved: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, embedded: true, preview() {}, onClose() {}, pickDirectory: async () => null,
    save: async (command: any) => { saved.push(command); return true; },
  });
  const flow = () => h.render().find(n => n.type?.name === 'ModalFlow')!;
  assert.ok(flow(), '设置拥有与规则详情共用的内容描述');
  const type = flow().type;
  const list = () => h.render().find(n => n.props?.scope === 'projects' && n.type?.name === 'ProjectRulesSettings')!;
  list().props.select('r');
  assert.equal(flow().type, type);
  assert.equal(flow().props.detail.props.title, '规则');
  const detail = h.render().find(n => n.type?.name === 'ProjectRuleDetail')!;
  detail.props.onChange({ ...list().props.value, projects: [{ ...list().props.value.projects[0], name: '改名', content: '# 草稿' }] });
  assert.equal(flow().props.detail.props.title, '改名');
  assert.equal(saved.length, 0, '规则草稿不触发其他设置保存');
  flow().props.detail.props.onClose();
  assert.ok(!flow().props.detail);
  assert.equal(list().props.value.projects[0].content, '# 草稿');
  assert.equal(flow().type, type);
});

test('正文默认预览，点击进入原文，Escape回预览不关闭详情', async () => {
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'RulesEditor', {
    label: '正文', value: '# 标题', disabled: false, onChange() {},
  });
  const field = () => h.render().find(n => n.type === 'textarea')!;
  assert.equal(field().props.hidden, true);
  h.render().find(n => n.props?.role === 'textbox')!.props.onClick({ preventDefault() {} });
  assert.equal(field().props.hidden, false);
  let stopped = false;
  field().props.onKeyDown({ key: 'Escape', nativeEvent: { isComposing: false }, preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(field().props.hidden, true); assert.equal(stopped, true);
});

test('规则预览中的复制按钮和链接保留原有点击及键盘行为', async () => {
  const h = await harness('src/client/ProjectRulesSettings.tsx', 'RulesEditor', {
    label: '正文', value: '```text\n规则\n```', disabled: false, onChange() {},
  });
  const preview = () => h.render().find(n => n.props?.role === 'textbox')!;
  const target = { closest: () => ({}) };
  const currentTarget = {};
  const preventDefault = () => assert.fail('不应拦截预览内控件的默认行为');
  preview().props.onClick({ target, currentTarget, preventDefault });
  for (const key of ['Enter', ' ']) preview().props.onKeyDown({ target, currentTarget, key, preventDefault });
  assert.equal(h.render().find(n => n.type === 'textarea')!.props.hidden, true);
});

test('规则项目多选点击保持展开，单选仍关闭菜单', async () => {
  for (const multiple of [true, false]) {
    const props: any = { value: '', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], label: '项目', onChange: () => {} };
    if (multiple) props.multipleValues = [];
    props.onChange = (value: string) => { if (multiple) props.multipleValues = [...props.multipleValues, value]; else props.value = value; };
    const h = await harness('src/client/ui.tsx', 'Picker', props);
    h.render().find(n => n.props?.['aria-haspopup'] === 'listbox')!.props.onClick();
    h.render().find(n => n.props?.role === 'option' && n.props.children[0].props.children[0].props.children === 'A')!.props.onClick();
    const list = h.render().find(n => n.props?.role === 'listbox');
    assert.equal(Boolean(list), multiple);
    if (multiple) {
      assert.equal(list.props['aria-multiselectable'], true);
      assert.equal(h.render().find(n => n.props?.role === 'option')!.props['aria-selected'], true);
      list.props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
      assert.equal(h.render().some(n => n.props?.role === 'listbox'), false);
    }
  }
});

test('初始化设置保存两组开关且不再提供提交规则配置', async () => {
  const { snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return true; },
    onClose() {}, pickDirectory: async () => null });
  const input = (label: string) => h.render().find(n => n.props?.['aria-label'] === label)!;
  const toggle = (label: string, checked: boolean) => input(label).props.onChange({ target: { checked } });
  const submit = async () => { h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} }); await flush(); };
  toggle('创建新项目时生成初始化内容', true);
  toggle('新建项目：项目基础文件', true); toggle('新建项目：Agent 协作规范', true); toggle('新建项目：Git 初始化', true);
  toggle('添加已有项目时补齐缺失内容', true);
  assert.equal(h.render().some(n => n.props?.['aria-label'] === '新建项目：生成提交规则'), false);
  assert.equal(h.render().some(n => n.props?.label === '提交规则内容'), false);
  await submit();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].options.projectInitialization)), {
    create: { enabled: true, basic: true, agent: true, git: true },
    existing: { enabled: true, basic: false, agent: false, git: false },
  });
});

test('清空侧栏名称再隐藏入口仍能保存其他设置，恢复显示时继续校验草稿', async () => {
  const { snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', { snapshot, busy: false,
    preview() {}, save: async (command: any) => { calls.push(command); return true; }, onClose() {}, pickDirectory: async () => null });
  const name = () => h.render().find(n => n.props?.id === 'wb-sidebar-name')!;
  const visible = () => h.render().find(n => n.props?.['aria-label'] === '显示侧栏入口')!;
  const save = () => h.render().find(n => n.type === 'button' && n.props.type === 'submit')!;
  name().props.onChange({ target: { value: '  ' } });
  assert.equal(save().props.disabled, true);
  assert.equal(name().props['aria-invalid'], true);
  assert.equal(name().props['aria-describedby'], h.render().find(n => n.props?.role === 'alert')!.props.id);
  visible().props.onChange({ target: { checked: false } });
  assert.equal(name().props.disabled, true);
  assert.equal(save().props.disabled, false);
  h.render().find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.navigation.sidebarVisible, false);
  assert.equal(calls[0].options.navigation.sidebarName, snapshot.preferences.navigation.sidebarName);
  visible().props.onChange({ target: { checked: true } });
  assert.equal(name().props.value, '  ');
  assert.equal(save().props.disabled, true);
});

test('项目与会话重命名共用空白校验、处理中禁用与失败草稿保留', async () => {
  for (const label of ['项目名称', '会话名称']) {
    const calls: string[] = [];
    let closed = false;
    const h = await harness('src/client/Workbase.tsx', 'RenameForm', {
      label, initial: '原标题', busy: false, describedBy: 'save-error',
      save: async (value: string) => { calls.push(value); return false; }, onClose() { closed = true; },
    });
    const input = () => h.render().find(n => n.type === 'input')!;
    const form = () => h.render().find(n => n.type === 'form')!;
    input().props.onChange({ target: { value: '   ' } });
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.equal(calls.length, 0);
    assert.equal(h.render().find(n => n.props?.type === 'submit')!.props.disabled, true);
    input().props.onChange({ target: { value: ' 修改后 ' } });
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.deepEqual(calls, ['修改后']); assert.equal(closed, false);
    assert.equal(input().props.value, ' 修改后 ');
    assert.equal(input().props['aria-describedby'], 'save-error');
    h.props.busy = true; assert.equal(input().props.disabled, true);
    form().props.onSubmit({ preventDefault() {} }); await flush();
    assert.equal(calls.length, 1);
  }
});

test('分栏 Home 恢复默认、End 到上限，处理中不写入比例', async () => {
  const { project, snapshot } = fixture();
  const calls: any[] = [];
  const h = await harness('src/client/Detail.tsx', 'Detail', {
    project, snapshot, memory: new UiMemory(), api: {}, busy: false,
    mutate: async (command: any) => { calls.push(command); return true; },
  });
  const splitter = () => h.render().find(n => n.props?.role === 'separator')!;
  for (const [key, expected] of [['Home', 65], ['End', 70]] as const) {
    splitter().props.onKeyDown({ key, preventDefault() {} });
    await flush();
    assert.equal(calls.at(-1).patch.detail.p.ratio, expected);
  }
  h.props.busy = true;
  splitter().props.onKeyDown({ key: 'End', preventDefault() {} }); await flush();
  assert.equal(calls.length, 2);
});

test('全局搜索输入法 Enter 不打开结果，离开区域关闭，组合框关联实际选项', async () => {
  const { snapshot } = fixture();
  const memory = new UiMemory(); memory.search = '项目';
  let requests = 0;
  const h = await harness('src/client/Search.tsx', 'Search', { snapshot, memory,
    api: { call: async () => { requests++; return snapshot; } }, mutate: async () => true, notify() {} });
  const input = () => h.render().find(n => n.type === 'input')!;
  const root = () => h.render().find(n => n.props?.className?.includes('wb-search global-search'))!;
  input().ref.current = {};
  input().props.onFocus();
  for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    root().props.onKeyDown({ key: 'Enter', nativeEvent, target: input().ref.current, preventDefault() {} });
  }
  await flush(); assert.equal(requests, 0);
  root().props.onKeyDown({ key: 'ArrowDown', nativeEvent: {}, preventDefault() {} });
  assert.equal(input().props['aria-activedescendant'], h.render().find(n => n.props?.role === 'option')!.props.id);
  assert.ok(h.render().some(n => n.props?.id === input().props['aria-controls'] && n.props.role === 'listbox'));
  root().props.onKeyDown({ key: 'Enter', nativeEvent: {}, target: input().ref.current, preventDefault() {} });
  await flush(); assert.equal(requests, 1);
  input().props.onFocus();
  root().props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: null });
  assert.equal(input().props['aria-expanded'], false);
});

test('设置保存成功后保留抽屉并给出已保存回执，父级 busy 未回落也不吞回执', async () => {
  const preferences = initialState().preferences;
  const snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  let closed = 0, saved = 0, h: any;
  const noticed: string[] = [];
  const props: any = { snapshot, busy: false, preview: () => {}, save: async () => {
    saved++;
    // 真实接线里父级在写入期间 setBusy(true)，回执到达时子组件看到的是这一帧的 busy。
    props.busy = true; h.render();
    return true;
  }, onClose: () => { closed++; }, pickDirectory: async () => null,
  notify: (message: string) => { noticed.push(message); } };
  h = await harness('src/client/Settings.tsx', 'Settings', props, { effects: true });
  h.render(); h.commitLayout();
  h.render().find((n: any) => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  await flush(); await flush();
  assert.equal(saved, 1, '应提交一次设置');
  assert.equal(closed, 0, '保存成功后保留抽屉，方便接着改下一项');
  assert.deepEqual(noticed, ['设置已保存'], '保存回执走 Toast');
  h.unmount();
});

test('设置连续保存两次沿用上一次写入的 revision，不拿旧版本号去撞冲突', async () => {
  const preferences = initialState().preferences;
  const snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const revisions: number[] = [];
  let h: any;
  const props: any = { snapshot, busy: false, preview: () => {},
    save: async (command: any) => { revisions.push(command.expectedRevision); return { revision: command.expectedRevision + 5 }; },
    onClose: () => {}, pickDirectory: async () => null };
  h = await harness('src/client/Settings.tsx', 'Settings', props, { effects: true });
  h.render(); h.commitLayout();
  const submit = () => h.render().find((n: any) => n.type === 'form')!.props.onSubmit({ preventDefault() {} });
  submit(); await flush(); await flush();
  submit(); await flush(); await flush();
  assert.deepEqual(revisions, [0, 5], '第二次保存要带上第一次回执里的 revision');
  h.unmount();
});

test('备份状态轮询在空闲时退到长间隔，恢复面板不再常驻轮询', async () => {
  const delays: number[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let id = 0;
  const clock = {
    setTimeout(callback: () => void, delay: number) { timers.set(++id, { callback, delay }); delays.push(delay); return id; },
    clearTimeout() {}
  };
  const api = { call: async (command: any) => command.op === 'restore-status' ? { phase: 'idle', message: '空闲' } : command.op === 'restore-catalog' ? [] : { phase: 'empty', message: '未开始' } };
  const h = await harness('src/client/BackupSettings.tsx', 'BackupSettings', { tab: 'backup', value: { autoOnStartup: false, directory: '', retentionDays: 7 }, onChange() {}, call: api.call, pickDirectory: async () => null, disabled: false }, { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, effects: true });
  h.render(); h.commitLayout(); await flush();
  assert.deepEqual(delays, [15000], '空闲时 BackupSettings 用长间隔');
  api.call = async (command: any) => command.op === 'restore-status' ? { phase: 'idle', message: '空闲' } : { phase: 'exporting', message: '备份中' };
  const timers2: number[] = [];
  const clock2 = { setTimeout(callback: () => void, delay: number) { timers2.push(delay); return 1; }, clearTimeout() {} };
  const busy = await harness('src/client/BackupSettings.tsx', 'BackupSettings', { tab: 'backup', value: { autoOnStartup: false, directory: '', retentionDays: 7 }, onChange() {}, call: api.call, pickDirectory: async () => null, disabled: false }, { setTimeout: clock2.setTimeout, clearTimeout: clock2.clearTimeout, effects: true });
  busy.render(); busy.commitLayout(); await flush();
  assert.equal(timers2.at(-1), 2000, '备份进行中仍用短间隔');
});

test('恢复状态无变化时不重复回调父级', async () => {
  const seen: string[] = [];
  const timers = new Map<number, () => void>();
  let id = 0;
  const clock = { setTimeout(callback: () => void) { timers.set(++id, callback); return id; }, clearTimeout() {} };
  const api = { call: async (command: any) => command.op === 'restore-catalog' ? [] : { phase: 'idle', message: '空闲' } };
  const h = await harness('src/client/RestoreSettings.tsx', 'RestoreSettings', { call: api.call, disabled: false, pickDirectory: async () => null, onStatusChange: (status: any) => seen.push(status.phase) }, { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, effects: true });
  h.render(); h.commitLayout(); await flush();
  const pending = [...timers.values()]; timers.clear(); pending.forEach(cb => cb()); await flush();
  assert.deepEqual(seen, ['idle'], '重复读取同一状态不再通知父级');
});

test('设置保存失败必报错，恢复进行中拒绝提交，保存期间重复提交只发一次请求', async () => {
  const { snapshot } = fixture(), writes: any[] = [], closed: number[] = [], notices: string[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() { closed.push(1); }, onRestored() {}, onError() {}, onModalState() {}, notify(message: string) { notices.push(message); }, refresh() {},
    async save(command: any) { writes.push(command); return outcome.allow; },
  });
  const form = () => h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings');
  const outcome = { allow: false };
  const alerts = () => h.render().filter(n => n.props?.role === 'alert').map(n => n.props.children).flat().filter((v: unknown) => typeof v === 'string');

  h.commitLayout();
  form()!.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 1);
  assert.equal(closed.length, 0);
  assert.ok(alerts().some((text: string) => text.includes('设置未能保存')));

  outcome.allow = true;
  form()!.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 2);
  assert.equal(closed.length, 0, '保存成功后保留抽屉');
  assert.deepEqual(notices, ['设置已保存'], '保存回执走 Toast');
});

test('恢复任务进行中时设置保存被拒绝，并给出暂停保存的说明', async () => {
  const { snapshot } = fixture(), writes: any[] = [];
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() {}, onRestored() {}, onError() {}, onModalState() {}, notify() {}, refresh() {},
    async save(command: any) { writes.push(command); return true; },
  });
  h.commitLayout();
  const restore = h.render().find(n => n.props && typeof n.props.onRestoreBusyChange === 'function')!;
  assert.ok(restore, '恢复面板必须把忙碌状态回传给设置页');
  restore.props.onRestoreBusyChange(true);
  h.commitLayout();
  const form = h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings')!;
  form.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(writes.length, 0);
  const note = h.render().filter(n => n.props?.className === 'settings-save-note').map(n => n.props.children).join('');
  assert.match(String(note), /恢复任务进行中/);
});

test('保存请求未回来之前重复提交只发一次请求', async () => {
  const { snapshot } = fixture(), writes: any[] = [], closed: number[] = [], notices: string[] = [];
  let release: ((value: boolean) => void) | undefined;
  const h = await harness('src/client/Settings.tsx', 'Settings', {
    snapshot, busy: false, call: async () => ({ revision: 2 }), memory: new UiMemory(),
    onClose() { closed.push(1); }, onRestored() {}, onError() {}, onModalState() {}, notify(message: string) { notices.push(message); }, refresh() {},
    save(command: any) { writes.push(command); return new Promise<boolean>(resolve => { release = resolve; }); },
  });
  h.commitLayout();
  const form = () => h.render().find(n => n.props && typeof n.props.onSubmit === 'function' && n.props.className === 'wb-settings')!;
  form().props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  form().props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(writes.length, 1);
  release!(true);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(closed.length, 0, '保存成功后保留抽屉');
  assert.deepEqual(notices, ['设置已保存'], '保存回执走 Toast');
});
