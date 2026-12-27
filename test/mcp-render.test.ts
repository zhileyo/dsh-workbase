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
  for (const pattern of [/<label className="integration-card-toggle"/, /<input type="checkbox" role="switch"/,
    /navigation\?: React.ReactNode/, /title="工作台概览".*className="stats-drawer"/]) assert.match(panel, pattern);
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
test('连接器空态使用 integration-empty 兜底图，筛选无匹配仍用一行提示', () => {
  for (const pattern of [
    /className="integration-empty"><Icon name="plug"\/><strong>暂无数据源<\/strong>/,
    /!snapshot\.connections\.length && !snapshot\.officialConnectors\?\.length\s*\n\s*\? <div className="integration-empty" role="status"><Icon name="plug"\/><strong>暂无连接<\/strong>/,
    /添加连接后可在此启用工具并按项目分配。<\/p><\/div>/,
    /: <p className="integration-help" role="status">没有符合条件的连接<\/p>/,
    /添加连接后可在此管理默认值与订阅刷新。<\/p>/,
  ]) assert.match(panel, pattern);
  assert.doesNotMatch(panel, /integration-help">暂无数据源/);
});
test('连接器两级标签页使用 roving tabIndex、方向键与真实 aria-controls 关联', () => {
  for (const id of ['integration-mcp-page', 'integration-mcp-add-pane'])
    assert.ok(panel.includes(`aria-controls="${id}"`) && panel.includes(`id="${id}"`));
  for (const pattern of [/tabIndex=\{tab === key \? 0 : -1\}/, /tabIndex=\{addTab === key \? 0 : -1\}/,
    /ArrowLeft.*ArrowRight.*Home.*End/]) assert.match(panel, pattern);
  assert.doesNotMatch(panel, /window\.confirm/);
});
test('连接器市场按钮和来源详情复用技能市场控件，刷新取消过期响应', () => {
  for (const pattern of [/type Tab = 'connections' \| 'catalog'/, /name="settings" label="市场来源" outlined/,
    /name="refresh".*outlined disabled=\{busy \|\| marketLoading/, /className="integration-toolbar" data-compact-search/,
    /marketRevision\]/, /clearTimeout\(timer\); controller.abort\(\)/,
    /finally\(\(\) => \{ if \(!controller\.signal\.aborted\) setMarketLoading\(false\)/,
    /<footer className="dialog-footer">/, /type="submit" form="integration-mcp-source-form"/,
    /<section className="integration-market-sources" aria-label="市场来源"/,
    /detail.kind === 'sources' && <>[\s\S]*?<form id="integration-mcp-source-form"/
  ]) assert.match(panel, pattern);
  assert.doesNotMatch(panel, /kind: 'source'/);
  assert.doesNotMatch(prototype, /data-i-action="add-market-source"/);
  assert.match(prototype, /mcp:\[\['connections','我的连接'\],\['catalog','连接器市场'\]\]/);
  for (const marker of ['data-i-action="mcp-market-sources"', 'data-i-action="refresh-mcp-market"'])
    assert.ok(prototype.includes(marker), marker);
});

test('0.4.0 MCP 导入来源标签覆盖新增的 Kimi Code、ZCode 与 Antigravity', () => {
  for (const [kind, label] of [['kimi-code', 'Kimi Code'], ['zcode', 'ZCode'], ['antigravity', 'Antigravity']])
    assert.match(panel, new RegExp(`(?:'${kind}'|\\b${kind}): '${label}'`), `缺少来源标签: ${kind}`);
  assert.doesNotMatch(panel, /source\.kind === 'codex' \? 'Codex' : 'Claude Code'/);
});
