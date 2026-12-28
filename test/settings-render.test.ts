import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { Settings } from '../src/client/Settings.js';
import { ExtensionSettings, sessionIsolationView } from '../src/client/ExtensionSettings.js';
import { SettingsSubtabs } from '../src/client/settings-subtabs.js';
import { defaultExtensionConfig } from '../src/shared/extensions.js';
import { BackupSettings, coverageLabel } from '../src/client/BackupSettings.js';
import { ProjectRulesSettings } from '../src/client/ProjectRulesSettings.js';
import { initialState, type Snapshot } from '../src/shared/model.js';

const source = readFileSync(new URL('../src/client/Settings.tsx', import.meta.url), 'utf8');

function render(stats = true, selectedProject: string | null = null) {
  const preferences = initialState().preferences;
  preferences.home.stats = stats;
  preferences.selectedProject = selectedProject;
  const snapshot: Snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  return renderToStaticMarkup(createElement(Settings, {
    snapshot, busy: false, preview: () => {}, save: async () => true,
    onClose: () => {}, pickDirectory: async () => null,
  }));
}

test('扩展设置快捷入口定位对应分类，订阅命名与导航顺序统一', () => {
  const snapshot: Snapshot = { preferences: initialState().preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  for (const initialExtension of ['skills', 'mcp', 'rss'] as const) {
    const html = renderToStaticMarkup(createElement(Settings, {
      snapshot, busy: false, preview() {}, save: async () => true, onClose() {}, pickDirectory: async () => null, initialExtension,
    }));
    assert.match(html, /id="wb-settings-tab-extensions"[^>]*aria-selected="true"/);
    assert.match(html, new RegExp(`id="wb-extension-tab-${initialExtension}"[^>]*aria-selected="true"`));
    assert.match(html, /id="wb-extension-tab-rss"[^>]*>订阅管理<\/button>/);
    assert.doesNotMatch(html, /旧版停用目录/);
    const nav = html.split('aria-label="设置分类"')[1]!.split('</nav>')[0]!;
    assert.ok(nav.indexOf('wb-settings-tab-extensions') < nav.indexOf('wb-settings-tab-tools'));
    assert.ok(nav.indexOf('wb-settings-tab-tools') < nav.indexOf('wb-settings-tab-backup'));
  }
});

test('功能组件默认显示通用组件，语音二级菜单仅在组件开关开启时可见', () => {
  const snapshot: Snapshot = { preferences: initialState().preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const html = (enabled: boolean) => renderToStaticMarkup(createElement(Settings, {
    snapshot: { ...snapshot, preferences: { ...snapshot.preferences, speechComponentEnabled: enabled } },
    busy: false, preview: () => {}, save: async () => true, onClose: () => {}, pickDirectory: async () => null,
  }));
  assert.doesNotMatch(html(false), /id="wb-settings-tab-speech"/);
  assert.match(html(false), /id="wb-settings-tools-tab-general"[^>]*aria-selected="true"/);
  assert.match(html(false), /id="wb-settings-tools-tab-speech"[^>]*hidden=""/);
  assert.doesNotMatch(html(true), /id="wb-settings-tools-tab-speech"[^>]*hidden=""/);
  const general = html(false).split('id="wb-settings-tools-panel-general"')[1]!.split('id="wb-settings-tools-panel-speech"')[0]!;
  for (const text of ['插件更新', '终端扩展', 'aria-label="设置抽屉"', 'aria-label="文件树增强"', 'aria-label="语音朗读"', '当前宿主不支持该样式，无法启用。'])
    assert.ok(general.includes(text), text);
  // 宿主设置弹窗开关排在终端扩展之后，文件树增强位于其与语音朗读之间。
  assert.match(general, /终端扩展[\s\S]*aria-label="设置抽屉"[\s\S]*aria-label="文件树增强"[\s\S]*aria-label="语音朗读"/);
  assert.ok(source.includes('开启后，宿主设置弹窗改用与工作台一致的底部抽屉；设置项与保存方式不变。'));
});

test('语音朗读开关以官方朗读组合包状态为准，快照旧偏好不覆盖', () => {
  const snapshot: Snapshot = { preferences: initialState().preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const readAloud = {
    getSnapshot: () => ({ enabled: true, busy: false }),
    subscribe: () => () => {},
    setEnabled: async () => {},
  };
  const html = renderToStaticMarkup(createElement(Settings, {
    snapshot: { ...snapshot, preferences: { ...snapshot.preferences, speechComponentEnabled: false } },
    busy: false, preview: () => {}, save: async () => true, onClose: () => {}, pickDirectory: async () => null, readAloud,
  }));
  assert.match(html, /aria-label="语音朗读"[^>]*checked=""/);
  assert.doesNotMatch(html, /id="wb-settings-tools-tab-speech"[^>]*hidden=""/);
  assert.ok(html.includes('与官方语音朗读插件共用同一开关，切换立即生效'));
});

test('宿主设置外壳只锚定语义节点，且包在 :has() 能力查询内', () => {
  const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('@supports selector(:has(*))'));
  // 宿主设置经 document portal 挂载：body > div[data-document-portal]（display:contents）> overlay > [data-shortcut-modal="settings"]。
  const required = [
    'html[data-wb-host-settings="on"] div:has(>[data-shortcut-modal="settings"])',
    '>nav button:not([aria-current="true"]){background:transparent;color:var(--dsw-alias-label-secondary,#5f6a74);font-weight:500}',
    '[data-shortcut-modal="settings"]>div:first-child{grid-area:1/1/2/2;',
    '[data-shortcut-modal="settings"]>nav{grid-area:2/1/3/2;',
    '[data-shortcut-modal="settings"]>:last-child{grid-area:2/2/3/3;padding:24px 28px;',
    // 宿主与第三方设置页的内容根节点常带 720–760px 的居中窄列，抽屉里要一起铺开。
    '>:last-child>*{max-width:none!important;margin-inline:0}',
    '>:last-child>div>*{max-width:none!important;margin-inline:0}',
    '>:last-child [data-slot] [data-plugin]>*{max-width:none!important;margin-inline:0}',
    '>:last-child [data-slot]>*{max-width:none!important;margin-inline:0}',
    // 下拉与输入框统一宽度，模型卡片展开表单固定两栏，插件列表按宽度自动铺。
    '>:last-child button[aria-haspopup="menu"]{box-sizing:border-box;width:240px;min-width:240px',
    'input[type="text"]',
    'width:240px;min-width:240px',
    'grid-template-columns:repeat(2,minmax(0,1fr))',
    'grid-template-columns:repeat(auto-fill,minmax(320px,1fr))',
    'ul:has([data-slot="settings.models.provider-card"])',
    'ul:has([data-plugin-entry])',
    // 模型卡片内的输入框不受 240px 限制；下拉菜单至少与触发按钮同宽。
    'ul:has([data-slot="settings.models.provider-card"]) input[type]{box-sizing:border-box;width:100%',
    '[data-auxiliary-slot] :is(select,input[type="text"],input[type="number"],button[aria-haspopup="menu"])',
    'div:has(> span + span > button[aria-haspopup="menu"]) :is(select,input[type="text"],input[type="number"],button[aria-haspopup="menu"]){box-sizing:border-box;width:100%!important;min-width:0!important;max-width:none!important}',
    // 辅助模型行在宽容器下收窄模型列，避免下拉随抽屉宽度拉得过长。
    '@container (min-width:500px){',
    'grid-template-columns:minmax(0,1fr) minmax(0,min(320px,40%)) minmax(0,8.5rem)',
    '[role="menu"]{min-width:anchor-size(width)}',
  ];
  for (const fragment of required) assert.ok(block.includes(fragment), fragment);
  // 选中态由宿主的 aria-current 规则绘制；工作台只给未选中项上色，避免覆盖成业务蓝。
  assert.doesNotMatch(block, />nav button\[aria-current="true"\]\{/);
  assert.ok(!block.includes('body>div:has(>[data-shortcut-modal="settings"])'));
  // 宿主 CSS Modules 类名会被构建改写，锚点只能用语义属性与结构选择器。
  assert.doesNotMatch(block, /\.(navTitle|navCell|options|panel)\b/);
  // 宿主的 grid-template-areas 名同样被模块化改写（AnXs9G_title），所以只能按行列线定位四个子节点。
  assert.doesNotMatch(block, /grid-template-areas:\s*"/);
});

test('更新期间显隐开关禁用，自动更新为子设置且其他配置可继续编辑', () => {
  const snapshot: Snapshot = { preferences: initialState().preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const html = (pluginUpdateBusy: boolean) => renderToStaticMarkup(createElement(Settings, {
    snapshot, busy: false, pluginUpdateBusy, preview: () => {}, save: async () => true,
    onClose: () => {}, pickDirectory: async () => null,
  }));
  assert.match(html(true), /aria-label="插件更新"[^>]*disabled=""/);
  assert.doesNotMatch(html(false), /aria-label="插件更新"[^>]*disabled=""/);
  assert.match(html(true), /class="setting-dependent"[^>]*><label[^>]*>.*?开启自动更新/);
  assert.doesNotMatch(html(true), /aria-label="启动打开首页"[^>]*disabled=""/);
  assert.match(html(true), /aria-label="开启自动更新"/);
});

test('通用配置提供会话页待办按钮与常驻子设置', () => {
  const snapshot: Snapshot = { preferences: initialState().preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
  const html = (visible: boolean, persistent: boolean) => renderToStaticMarkup(createElement(Settings, {
    snapshot: { ...snapshot, preferences: { ...snapshot.preferences, sessionTodoVisible: visible, sessionTodoPersistent: persistent } },
    busy: false, preview: () => {}, save: async () => true, onClose: () => {}, pickDirectory: async () => null,
  }));
  const general = html(true, false).split('id="wb-settings-panel-general"')[1]!.split('id="wb-settings-panel-backup"')[0]!;
  assert.match(general, /aria-label="会话页待办按钮"[^>]*checked=""/);
  assert.match(general, /待办栏常驻显示/);
  assert.match(general, /class="setting-dependent"[^>]*><label[^>]*>.*?待办栏常驻显示/);
  assert.doesNotMatch(general, /aria-label="待办栏常驻显示"[^>]*checked=""/);
  assert.match(general, /aria-label="会话页待办按钮"[^>]*>[\s\S]*?aria-label="待办栏常驻显示"/);
  const enabled = html(true, true).split('id="wb-settings-panel-general"')[1]!.split('id="wb-settings-panel-backup"')[0]!;
  assert.match(enabled, /aria-label="待办栏常驻显示"[^>]*checked=""/);
  const hidden = html(false, true).split('id="wb-settings-panel-general"')[1]!.split('id="wb-settings-panel-backup"')[0]!;
  assert.match(hidden, /class="setting-dependent"[^>]*hidden=""/);
  assert.doesNotMatch(hidden, /aria-label="会话页待办按钮"[^>]*checked=""/);
});

test('设置包含可访问分类及外观布局、项目、私人订制子分类', () => {
  const html = render();
  for (const label of ['通用配置', '外观布局', '项目配置', '私人订制', '通用组件', '语音朗读', '伙伴档案', '用户档案', '行为准则', '记忆进化', '备份恢复', '功能组件', '主题配色', '首页模块', '统计卡片', '全局设置', '初始化设置', '项目规则', '数据备份', '数据恢复', '执行状态']) {
    assert.ok(html.includes(`>${label}</button>`), label);
  }
  assert.doesNotMatch(html, />全局配置<\/button>|>项目初始化<\/button>/);
  for (const text of ['添加规则', '插件更新', '显示快捷会话', '显示数据统计', '显示运行统计', '允许 Agent 管理待办'])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes('允许 Agent 修改待办状态'));
  assert.ok(html.indexOf('theme-mode-note') < html.indexOf('theme-choices'));
});

test('设置导航七类图标互不重复，私人订制用伙伴机器人图标', () => {
  const icons = [...source.matchAll(/icon: '([a-z-]+)'/g)].map(match => match[1]!);
  assert.equal(icons.length, 7);
  assert.equal(new Set(icons).size, icons.length, icons.join(','));
  assert.match(source, /label: '私人订制', icon: 'bot'/);
  assert.match(source, /label: '扩展配置', icon: 'puzzle'/);
});

test('全局规则在首项，项目规则使用可搜索列表及同一正文编辑器', () => {
  const html = render();
  const panel = html.slice(html.indexOf('id="wb-settings-project-panel-global"'), html.indexOf('id="wb-settings-project-panel-initialization"'));
  assert.ok(panel.indexOf('全局规则') < panel.indexOf('默认项目根目录'));
  assert.doesNotMatch(panel, /rules-md-field/);
  assert.match(html, /aria-label="搜索规则名称或应用项目"/);
  assert.match(html, /aria-label="项目规则列表"/);
});

test('全局规则停用时隐藏正文，重新启用显示原有草稿', () => {
  const value = initialState().preferences.rules;
  value.global.content = '保留的全局规则草稿';
  const html = () => renderToStaticMarkup(createElement(ProjectRulesSettings, {
    scope: 'global', value, projects: [], disabled: false, onChange: () => {},
  }));
  assert.doesNotMatch(html(), /全局规则正文|保留的全局规则草稿/);
  value.global.enabled = true;
  assert.match(html(), /全局规则正文/);
  assert.match(html(), /保留的全局规则草稿/);
  value.global.enabled = false;
  assert.doesNotMatch(html(), /全局规则正文|保留的全局规则草稿/);
  assert.equal(value.global.content, '保留的全局规则草稿');
});

test('备份恢复子分类分别展示操作与状态，隐藏表单保留挂载及可访问关联', () => {
  for (const tab of ['backup', 'restore', 'status'] as const) {
    const html = renderToStaticMarkup(createElement(BackupSettings, {
      tab, value: initialState().preferences.backup, onChange: () => {},
      disabled: false, pickDirectory: async () => null,
    }));
    const backup = html.slice(html.indexOf('id="wb-settings-backup-panel-backup"'), html.indexOf('id="wb-settings-backup-panel-restore"'));
    const restore = html.slice(html.indexOf('id="wb-settings-backup-panel-restore"'), html.indexOf('id="wb-settings-backup-panel-status"'));
    const status = html.slice(html.indexOf('id="wb-settings-backup-panel-status"'));
    for (const [name, panel] of [['backup', backup], ['restore', restore], ['status', status]] as const) {
      const opening = panel.slice(0, panel.indexOf('>'));
      assert.equal(opening.includes('hidden=""'), name !== tab);
      assert.ok(opening.includes(`aria-labelledby="wb-settings-backup-tab-${name}"`));
    }
    assert.ok(backup.includes('启动时自动备份') && backup.includes('立即备份'));
    assert.ok(backup.includes('密钥位置：') && backup.includes('backup/identity.txt'));
    assert.ok(backup.includes('密钥不在备份文件内'));
    assert.ok(!restore.includes('恢复密钥文件路径') && !status.includes('恢复密钥：'));
    assert.ok(restore.includes('备份文件绝对路径') && restore.includes('预览恢复'));
    assert.ok(!backup.includes('预览恢复') && !status.includes('预览恢复'));
    assert.ok(status.includes('备份状态') && status.includes('恢复状态'));
    assert.ok(!status.includes('启动时自动备份'));
  }
});

test('关闭统计隐藏统计子菜单，设置默认进入通用配置', () => {
  const html = render(false, 'p');
  assert.match(html, /id="wb-settings-tab-general"[^>]*aria-selected="true"/);
  assert.match(html, /id="wb-settings-tab-project"[^>]*aria-selected="false"/);
  assert.match(html, /id="wb-settings-appearance-tab-stats"[^>]*hidden=""/);
  assert.match(html, /aria-label="最近会话样式"[^>]*aria-haspopup/);
  assert.ok(html.includes('settings-text-control'));
  assert.ok(!html.includes('required=""'), '隐藏分类不应被原生必填校验拦截');
});

test('项目初始化二级菜单只保留基础文件、Agent 规范与 Git，不再提供提交规则', () => {
  for (const enabled of [false, true]) {
    const preferences = initialState().preferences;
    const group = { enabled, basic: enabled, agent: enabled, git: enabled };
    preferences.projectInitialization = { ...preferences.projectInitialization, create: group, existing: group };
    const snapshot: Snapshot = { preferences, revision: 0, syncedAt: 0, projects: [], conflicts: [], sessionMarks: {} };
    const html = renderToStaticMarkup(createElement(Settings, {
      snapshot, busy: false, preview: () => {}, save: async () => true, onClose: () => {}, pickDirectory: async () => null,
    }));
    const root = html.slice(html.indexOf('id="wb-settings-project-panel-global"'), html.indexOf('id="wb-settings-project-panel-initialization"'));
    assert.ok(root.includes('默认项目根目录') && root.includes('允许 Agent 管理待办'));
    assert.ok(!root.includes('项目基础文件') && !root.includes('添加已有项目时补齐缺失内容'));
    assert.match(html, /id="wb-settings-project-tab-initialization"[^>]*aria-controls="wb-settings-project-panel-initialization"/);
    const global = html.slice(html.indexOf('id="wb-settings-project-panel-initialization"'), html.indexOf('id="wb-settings-project-panel-single"'));
    for (const label of ['创建新项目时生成初始化内容', '添加已有项目时补齐缺失内容']) {
      const master = global.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0];
      assert.ok(master);
      assert.equal(master.includes('disabled=""'), false);
      assert.equal(master.includes('checked=""'), enabled);
    }
    for (const label of ['新建项目：项目基础文件', '新建项目：Agent 协作规范', '新建项目：Git 初始化',
      '已有项目：项目基础文件', '已有项目：Agent 协作规范', '已有项目：Git 初始化']) {
      const checkbox = global.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0];
      assert.ok(checkbox);
      assert.equal(checkbox.includes('disabled=""'), false);
      assert.equal(checkbox.includes('checked=""'), enabled);
    }
    assert.doesNotMatch(global, /生成提交规则|提交规则内容|project-commit-rules|git-commit-message/);
  }
});

test('扩展配置二级页签复用设置页签控件，不再手写键盘公式', async () => {
  const source = await readFile(new URL('../src/client/ExtensionSettings.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /ArrowLeft/, '不再手写键盘导航');
  assert.doesNotMatch(source, /% 3/, '不再硬编码页签数量');
  assert.match(source, /<SettingsSubtabs /);
  const html = renderToStaticMarkup(createElement(ExtensionSettings, {
    value: defaultExtensionConfig(), onChange: () => {}, disabled: false, tab: 'mcp', onTabChange: () => {},
  }));
  const shared = renderToStaticMarkup(createElement(SettingsSubtabs, {
    scope: 'extension', idPrefix: 'wb-extension', label: '扩展配置分类', value: 'mcp',
    options: [{ value: 'skills', label: '技能管理' }, { value: 'mcp', label: '连接器' }, { value: 'rss', label: '订阅管理' }],
    onChange: () => {},
  }));
  assert.ok(html.includes(shared), '扩展配置页签与设置页签由同一控件渲染');
});
test('连接器能力读取失败不冒充宿主不支持会话隔离，并可重试', async () => {
  const source = await readFile(new URL('../src/client/ExtensionSettings.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\.catch\(\(\) => \{\}\)/, '读取失败不得静默吞掉');
  assert.match(source, /setMcpError/, '读取失败要留下可显示的原因');
  assert.match(source, /setAttempt/, '要能重试');
  const failed = sessionIsolationView(false, '连接器能力读取失败');
  assert.equal(failed.retry, true);
  assert.equal(failed.unsupported, false, '读失败不算确认不支持');
  assert.match(failed.help, /读取失败/);
  assert.doesNotMatch(failed.help, /不支持会话隔离/);
  const confirmed = sessionIsolationView(false, '');
  assert.equal(confirmed.unsupported, true);
  assert.equal(confirmed.retry, false);
  assert.match(confirmed.help, /不支持会话隔离/);
  assert.deepEqual(sessionIsolationView(true, ''), { help: '', unsupported: false, retry: false });
});
test('备份覆盖明细用用户能理解的措辞替代内部术语「观察副本」', async () => {
  assert.equal(coverageLabel.observation, '运行中读取');
  assert.equal(coverageLabel.verified, '已校验');
  const panel = await readFile(new URL('../src/client/BackupSettings.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /观察副本/);
  const dict = await readFile(new URL('../src/client/i18n-en.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(dict, /观察副本/, '词典不再保留内部术语');
  assert.match(dict, /运行中读取\|/);
  const backup = await readFile(new URL('../src/server/backup.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(backup, /文件观察副本/);
  assert.match(backup, /运行中读取，与磁盘写入并发时不保证一致/);
  const sources = await readFile(new URL('../src/server/backup-sources.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(sources, /文件观察副本/);
});
