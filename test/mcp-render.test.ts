import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const panel = readFileSync(new URL('../src/client/McpPanel.tsx', import.meta.url), 'utf8');
const prototype = readFileSync(new URL('../docs/ui/ui-directions.html', import.meta.url), 'utf8');
test('连接器面板所有原型职责类均有实际样式，不自造开关、卡片或布局', () => {
  for (const token of new Set([...panel.matchAll(/className="([^"]+)"/g)].flatMap(match => match[1]!.split(' '))))
    if (!token.startsWith('wb-')) assert.ok(prototype.includes(`.${token}`), `不存在的原型 CSS: ${token}`);
  for (const token of ['settings-layout', 'settings-content', 'settings-panel', 'settings-subtabs', 'stats-group-search',
    'integration-group-title', 'integration-group-list', 'stats-group-entry', 'stats-group-copy',
    'integration-record-icon', 'integration-record-title', 'integration-record-actions',
    'integration-detail-layout', 'integration-detail-main', 'integration-detail-body'])
    assert.ok(panel.includes(`className="${token}"`), token);
  assert.match(panel, /<label className="integration-card-toggle"/);
  assert.match(panel, /<input type="checkbox" role="switch"/);
  assert.match(panel, /navigation\?: React.ReactNode/);
  assert.match(panel, /title="工作台概览".*className="stats-drawer"/);
  assert.doesNotMatch(panel, /integration-(switch|tabs|search|detail-content|add")/);
});

test('官方连接器详情与技能详情共用左对齐内容列，不居中限宽', () => {
  const styles = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.match(panel, /detail\.kind === 'official' && official && <div className="todo-detail-summary skill-detail-summary"><div className="todo-detail-meta">/);
  assert.doesNotMatch(panel, /wb-official-summary/);
  assert.doesNotMatch(styles, /\.wb-official-(?:summary|detail)[^{]*\{[^}]*margin:\s*0\s+auto/);
  assert.match(styles, /\.wb-official-detail\{[^}]*min-width:0[^}]*text-align:left/);
});

test('连接器写入后通知首页统计卡重读，不等下一轮 15 秒轮询', () => {
  assert.match(panel, /import \{ extensionChanged \} from '\.\/extension-summary\.js';/);
  assert.match(panel, /const value = await call\(method, input\);\s*\n\s*committed = true;\s*\n\s*[^\n]*\n\s*extensionChanged\(\);/);
  // 增删连接、导入、启停、授权与凭据清理都走 act()；读路径（snapshot／previewImport／market）不广播。
  for (const method of ['save', 'remove', 'importServers', 'toggle', 'officialInstall', 'officialToggle', 'officialConnect', 'reconnect', 'oauth', 'refreshToken', 'cancelOAuth', 'clearCredentials'])
    assert.match(panel, new RegExp(`act\\([^)]*'${method}'`), `${method} 未走 act，统计卡不会刷新`);
});
test('连接器来源空态使用 integration-empty 兜底图，不再是无图标的一行提示', () => {
  assert.match(panel, /className="integration-empty"><Icon name="plug"\/><strong>暂无数据源<\/strong>/);
  assert.doesNotMatch(panel, /integration-help">暂无数据源/);
});
test('我的连接无连接时用 integration-empty 兜底图，筛选无匹配仍用一行提示', () => {
  assert.match(panel, /!snapshot\.connections\.length && !snapshot\.officialConnectors\?\.length\s*\n\s*\? <div className="integration-empty" role="status"><Icon name="plug"\/><strong>暂无连接<\/strong>/);
  assert.match(panel, /添加连接后可在此启用工具并按项目分配。<\/p><\/div>/);
  assert.match(panel, /: <p className="integration-help" role="status">没有符合条件的连接<\/p>/);
  assert.match(panel, /添加连接后可在此管理默认值与订阅刷新。<\/p>/);
});
test('连接器两级标签页使用 roving tabIndex、方向键与真实 aria-controls 关联', () => {
  for (const id of ['integration-mcp-page', 'integration-mcp-add-pane'])
    assert.ok(panel.includes(`aria-controls="${id}"`) && panel.includes(`id="${id}"`));
  assert.match(panel, /tabIndex=\{tab === key \? 0 : -1\}/);
  assert.match(panel, /tabIndex=\{addTab === key \? 0 : -1\}/);
  assert.match(panel, /ArrowLeft.*ArrowRight.*Home.*End/);
  assert.doesNotMatch(panel, /window\.confirm/);
});
test('连接器市场按钮和来源详情复用技能市场控件，刷新取消过期响应', () => {
  assert.match(panel, /type Tab = 'connections' \| 'catalog'/);
  assert.match(panel, /name="settings" label="市场来源" outlined/);
  assert.match(panel, /name="refresh".*outlined disabled=\{busy \|\| marketLoading/);
  assert.match(panel, /className="integration-toolbar" data-compact-search/);
  assert.match(panel, /marketRevision\]/);
  assert.match(panel, /clearTimeout\(timer\); controller.abort\(\)/);
  assert.match(panel, /finally\(\(\) => \{ if \(!controller.signal.aborted\) setMarketLoading\(false\)/);
  assert.match(panel, /<footer className="dialog-footer">/);
  assert.match(panel, /type="submit" form="integration-mcp-source-form"/);
  assert.match(panel, /<section className="integration-market-sources" aria-label="市场来源"/);
  assert.match(panel, /detail.kind === 'sources' && <>[\s\S]*?<form id="integration-mcp-source-form"/);
  assert.doesNotMatch(panel, /kind: 'source'/);
  assert.doesNotMatch(prototype, /data-i-action="add-market-source"/);
  assert.match(prototype, /mcp:\[\['connections','我的连接'\],\['catalog','连接器市场'\]\]/);
  assert.ok(prototype.includes('data-i-action="mcp-market-sources"'));
  assert.ok(prototype.includes('data-i-action="refresh-mcp-market"'));
});
