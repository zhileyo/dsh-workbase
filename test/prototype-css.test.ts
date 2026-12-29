import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 原型评审外壳与「设计方向 B」变体在插件里永不命中（根节点只有 .wb，主题表只有 follow/dsh/fresh/warm）。
// sync-ui.mjs 在生成时剪掉它们，这里守着剪枝结果，避免改原型后死样式又被打进包。
const css = await readFile(new URL('../src/client/prototype.css', import.meta.url), 'utf8');
const adapter = await readFile(new URL('../src/client/styles.css', import.meta.url), 'utf8');

function checkCases(cases: readonly (readonly [string, () => void])[]) {
  for (const [name, check] of cases) {
    try { check(); }
    catch (error) { throw new Error(`【${name}】${error instanceof Error ? error.message : String(error)}`, { cause: error }); }
  }
}

test('原型样式生成、剪枝与响应式不变量', () => {
  checkCases([
    ['顶栏搜索弹性分配剩余宽度，不与品牌或右侧控件重叠', () => {
      assert.match(css, /:scope \.app-header \.global-search\{position:relative;[^}]*margin:0 auto;flex:1 1 140px\}/);
      assert.match(css, /:scope \.app-header \.sync\{height:36px;min-height:36px;flex:none\}/);
      assert.match(css, /:scope \.app-header \.header-actions\{margin-left:0;gap:6px\}/);
      assert.doesNotMatch(css, /\.app-header \.global-search\{[^}]*position:absolute/);
      assert.doesNotMatch(css, /calc\(100% - (?:540|560|780)px\)/);
    }],
    ['项目右栏入口保持官方28px控件与15px镜像图标，展开后隐藏整个分隔组', () => {
      assert.match(css, /\.wb-project-sidebar-control button\{[^}]*width:28px;min-width:28px;height:28px;min-height:28px;[^}]*font-size:12px;line-height:18px/);
      assert.match(css, /\.wb-project-sidebar-control button svg\{width:15px;height:15px;stroke-width:1;transform:scaleX\(-1\)\}/);
      assert.match(css, /\.wb-project-sidebar-separator\{width:1px;height:16px/);
      assert.match(css, /\.wb-project-sidebar-control:not\(:has\(button\)\)\{display:none\}/);
      assert.match(css, /\[data-state=ready\]:has\(\[data-sidebar-right-expand\]:disabled\)\{visibility:hidden;pointer-events:none\}/);
    }],
    ['规则预览内官方代码块标题随正文滚动，不覆盖宿主其他预览', () => {
      assert.match(css, /\.rules-md-preview \.md-code-block>:has\(>\[data-code-block-banner\]\)\{position:static;z-index:auto\}/);
    }],
    ['生成的原型样式不含评审工具条与旧输入框预览的选择器', () => {
      assert.doesNotMatch(css, /:scope\.b(?![\w-])/);
      for (const dead of ['review', 'review-tools', 'review-label', 'review-note', 'design-intro', 'directions', 'chat-preview']) {
        assert.doesNotMatch(css, new RegExp(`(?:^|[^-\\w])\\.${dead}(?![\\w-])`), dead);
      }
    }],
    ['帮助菜单与更新内容的样式要真的进包，别被剪枝带走', () => {
      // 组件只写类名，样式全在原型真源里；少一条就是界面上少一块。
      for (const selector of ['.menu-meta', '.release-list', '.release-item', '.release-date', '.release-tag', '.release-points', '.release-more']) {
        assert.match(css, new RegExp(`\\${selector}[\\s{:,]`), selector);
      }
      // 菜单项行尾的版本号不应把文字挤成两行。
      assert.match(css, /\.menu \.menu-meta\{[^}]*flex:none/);
      // 更早版本入口靠左，关闭按钮留在右侧。
      assert.match(css, /\.release-more\{[^}]*margin-right:auto/);
    }],
    ['项目卡片底部新会话入口沿用卡片底栏与主题样式，忙碌时图标旋转', () => {
      assert.match(css, /\.project-summary-footer\{[^}]*border-top:1px solid var\(--line\)[^}]*margin-top:auto/);
      assert.match(css, /\.project-summary-latest\{[^}]*flex:1/);
      assert.match(css, /:scope \.project-quick-new\{[^}]*height:32px[^}]*border-radius:var\(--control-radius\)/);
      assert.match(css, /:scope:is\(\.a,\.b,\.c\) \.project-grid \.project-summary \.project-quick-new\{[^}]*font-size:var\(--type-body\)[^}]*font-weight:var\(--type-medium\)/);
      assert.match(css, /:scope \.project-quick-new\[aria-busy="true"\]>svg\{animation:wb-quick-chat-spin/);
      assert.match(css, /@keyframes wb-quick-chat-spin/);
    }],
    ['列表操作列并列新会话与更多按钮，紧凑入口复用操作列尺寸', () => {
      assert.match(css, /:scope \.project-list \.project>\.project-list-actions\{[^}]*grid-column:actions;grid-row:1[^}]*display:flex;align-items:center;gap:4px/);
      assert.match(css, /:scope \.project-list-actions \.more\{[^}]*width:28px;height:28px;padding:5px;min-width:28px/);
      assert.match(css, /:scope \.project-quick-new\.compact\{[^}]*width:28px;height:28px;min-width:28px;padding:5px;border:0;border-radius:5px;background:transparent/);
      assert.match(css, /:scope \.project-quick-new\.compact:hover:not\(:disabled\)\{[^}]*background:var\(--hover\)/);
      assert.match(css, /\.project-table \.project-list \.project\{grid-template-columns:\[project\] minmax\(0,1fr\) \[actions\] auto/);
    }],
    ['温暖阅读主题与断点容器是活代码，剪枝不得波及', () => {
      assert.match(css, /:scope\.c(?![\w-])/);
      assert.match(css, /@scope \(\.wb\)/);
      assert.match(css, /@container workbase \(max-width:1100px\)/);
      assert.match(css, /\.composer-shell/);
    }],
    ['已选会话的底色不被通用悬停样式覆盖', () => {
      assert.match(css, /\.session-row:is\(:hover,:has\(:focus-visible\)\):not\(\.selected\)[^{]*\{background:var\(--entity-hover-bg\)\}/);
      assert.doesNotMatch(css, /\.session-row:is\(:hover,:focus-within\)\{background:var\(--entity-hover-bg\)\}/);
      assert.match(css, /\.session-row\.selected:hover[^{]*\{background:var\(--selected-bg\)\}/);
      assert.doesNotMatch(css, /\.session-row:hover,\.session-row:focus-within/);
      assert.doesNotMatch(css, /\.session-row:focus-within \.wb-session-select/);
    }],
    ['复选框与行、底栏同属完整区域，窄屏收窄且不溢出', () => {
      assert.match(css, /:scope:is\(\.a,\.b,\.c\) \.session-row\{[^}]*grid-template-columns:20px 18px minmax\(0,1fr\) auto[^}]*margin-left:-24px;[^}]*padding:12px 10px 12px 4px[^}]*min-height:56px[^}]*align-items:center[^}]*transition:background \.15s/);
      assert.doesNotMatch(css, /:scope \.session-row::before\{/);
      assert.match(css, /:scope:is\(\.a,\.b,\.c\) \.session-row\{[^}]*border-bottom:0/);
      assert.match(css, /:scope \.session-row::after\{content:"";position:absolute;left:24px;right:0;bottom:0;height:1px;background:color-mix\(in srgb,var\(--line\) 55%,transparent\);pointer-events:none\}/);
      assert.match(css, /:scope \.session-row::after\{left:18px\}/);
      assert.match(css, /\.wb-session-results\{margin-left:-24px;padding-left:24px\}/);
      assert.match(css, /:scope \.session-row:hover,:scope \.session-row:has\(:focus-visible\)\{background:var\(--hover\)\}/);
      assert.match(css, /\.session-row:hover \.wb-session-select,\.session-row:has\(:focus-visible\) \.wb-session-select,\.session-row\.selected \.wb-session-select\{opacity:1;pointer-events:auto\}/);
      assert.match(css, /\.session-row\.selected,\.session-row\.selected:hover\{background:var\(--selected-bg\)\}/);
      assert.match(css, /:scope \.session-row \.session-symbol\{[^}]*display:flex;align-items:center;justify-content:center;width:18px;z-index:1[^}]*}/);
      assert.match(css, /:scope \.session-row \.session-symbol svg\{width:18px;height:18px\}/);
      assert.match(css, /:scope \.session-row \.session-body\{z-index:1\}/);
      assert.match(css, /:scope \.session-row \.session-body\{display:grid;grid-template-columns:minmax\(0,1fr\) auto;align-items:center;column-gap:10px;min-width:0\}/);
      assert.match(css, /:scope \.session-row \.session-meta\{flex:none;flex-wrap:nowrap;margin-top:0;white-space:nowrap\}/);
      assert.match(css, /\.wb-session-select\{display:grid;align-items:center;justify-items:start;width:20px;z-index:2;opacity:0;pointer-events:none;transition:opacity \.15s\}/);
      assert.match(css, /\.wb-selection-bar\{position:relative;display:flex;align-items:center;gap:8px;flex:none;min-height:64px;margin-left:-24px;padding:11px 16px 12px 4px;border-top:1px solid var\(--line\);background:var\(--surface\)\}/);
      assert.match(css, /\.wb-selection-count\{font-size:14px;line-height:20px;[^}]*margin-right:4px\}/);
      assert.doesNotMatch(css, /\.wb-selection-bar>\.wb-session-check\{/);
      assert.match(css, /@container workbase \(max-width:750px\)\{\s*\.wb-session-results\{margin-left:-18px;padding-left:18px\}/);
      assert.match(css, /:scope:is\(\.a,\.b,\.c\) \.session-row\{grid-template-columns:16px 18px minmax\(0,1fr\) auto;margin-left:-18px;padding-left:2px\}/);
      assert.match(css, /\.wb-session-select\{width:16px\}/);
      assert.match(css, /\.wb-selection-bar\{margin-left:-18px;padding-left:2px;gap:4px\}/);
      assert.match(css, /\.wb-selection-count\{margin-right:8px\}/);
      assert.doesNotMatch(css, /:scope \.session-row::before\{/);
      assert.match(css, /:scope \.detail-content>:is\(\.sessions,\.todos\)\[data-layout\] \.session-row:is\(:hover,:has\(:focus-visible\)\):not\(\.selected\),/);
      assert.match(css, /:scope \.detail-content>\.sessions\[data-layout="cards"\]\{padding-left:28px\}/);
      assert.match(css, /:scope \.detail-content>\.sessions\[data-layout="cards"\] \.session-row::after\{background:color-mix\(in srgb,var\(--line\) 25%,transparent\)\}/);
      assert.match(css, /:scope \.detail-content>\.sessions\[data-layout="cards"\] \.wb-selection-bar\{margin:0 -12px -12px -28px;padding:11px 16px 12px 8px;border-radius:0 0 9px 9px;background:var\(--panel\)\}/);
      assert.match(css, /@container workbase \(max-width:750px\)\{:scope \.detail-content>\.sessions\[data-layout="cards"\] \.wb-selection-bar\{margin-left:-18px;padding-left:2px;gap:4px\}\}/);
      assert.match(css, /:scope \.detail-content>\.todos\[data-layout="cards"\]\{padding-bottom:0\}/);
      assert.match(css, /:scope \.detail-content>\.todos\[data-layout="cards"\] \.todo-group-scroll\{padding-bottom:12px\}/);
    }],
    ['详情底栏贴底，会话操作条与已完成切换行等高分栏', () => {
      assert.match(css, /:scope:is\(\.a,\.b,\.c\) \.detail-main\{[^}]*padding-bottom:0/);
      assert.match(css, /:scope\[data-height-mode="scroll"\] \.detail-main\{[^}]*padding-bottom:0/);
      assert.match(css, /:scope #todo-results\{[^}]*grid-template-rows:36px minmax\(0,1fr\) 64px minmax\(0,0fr\)/);
      assert.match(css, /:scope #todo-results\[data-group="pending"\] \.completed-toggle\{height:64px;min-height:64px\}/);
    }],
    ['快捷输入工具行按钮统一 32px，模型不溢出且两组间距同为 4px', () => {
      assert.match(css, /:scope \.home-composer \.composer-picker\{[^}]*height:32px/);
      assert.match(css, /:scope \.home-composer \.composer-trigger\{[^}]*height:32px/);
      assert.match(css, /:scope \.home-composer \.wb-model-selector>div>button\{[^}]*height:32px[^}]*min-width:0[^}]*max-width:100%/);
      assert.match(css, /:scope \.home-composer #composer-send\{width:32px;height:32px/);
      assert.match(css, /:scope \.composer-leading>\.wb-icon\{width:32px!important;height:32px!important/);
      assert.match(css, /:scope \.home-composer \.wb-model-selector\{[^}]*min-width:0[^}]*max-width:100%/);
      assert.match(css, /:scope \.composer-shell \.wb-composer-activity:not\(:has\(> :not\(\[data-slot\]\)\)\):not\(:has\(\[data-slot\] > \*\)\)\{display:none\}/);
      assert.match(css, /\.composer-leading,\.composer-trailing\{[^}]*gap:4px/);
      assert.match(css, /:scope \.composer-shell \.composer-trailing\{[^}]*gap:4px!important/);
      assert.match(adapter, /\.wb \.composer-shell \.composer-trailing\{[^}]*gap:4px!important/);
      assert.match(css, /:scope \.composer-shell \.wb-composer-activity button:not\(\[data-voice-activity\] \*\)\{width:32px;height:32px;padding:0!important\}/);
    }],
    ['宽度断点全部转成容器查询，视口能力查询仍留在 @media', () => {
      assert.doesNotMatch(css, /@media[^{]*\((?:max|min)-width/);
      assert.match(css, /@container workbase \(min-width:601px\)/);
      // pointer/hover 是视口能力，塞进 @container 会得到恒假条件，触屏窄屏的点按目标会静默失效。
      assert.match(css, /@media \(pointer:coarse\)\{@container workbase \(max-width:420px\)\{/);
      assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
    }],
    ['原型弹窗容器与媒体宽度转换分开命名，不让抽屉提前触发外层面板断点', () => {
      assert.match(css, /@container workbase-dialog \(max-width:650px\)\{:scope \.settings-layout/);
      assert.match(css, /@container workbase \(max-width:650px\)\{\.overlay\.settings-overlay/);
      assert.match(css, /:scope \.overlay\{container:workbase-dialog \/ inline-size\}/);
      assert.match(adapter, /\.wb\{[^}]*container:workbase workbase-dialog\/inline-size/);
      assert.match(adapter, /\.wb \.wb-drawer\{[^}]*container:workbase-dialog\/inline-size/);
      assert.match(css, /\.integration-detail-head\{[^}]*height:72px;min-height:72px/);
      assert.match(css, /@container workbase \(max-width:650px\)\{:scope \.integration-detail-head\{height:60px;min-height:60px/);
    }],
    ['诊断列表标题栏收纳批量操作与分类说明，旧独立工具栏样式已移除', () => {
      assert.match(css, /\.diagnostic-list-header\{display:flex;flex-direction:column;gap:8px/);
      assert.match(css, /\.diagnostic-list-bar\{display:flex;align-items:center;justify-content:space-between/);
      assert.match(css, /\.diagnostic-list-actions\{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-left:auto\}/);
      assert.match(css, /\.diagnostic-list-note\{margin:0;font-size:12px;line-height:18px;color:var\(--muted\)/);
      assert.match(css, /\.diagnostic-confirm-groups>li\{display:flex;flex-direction:column/);
      assert.doesNotMatch(css, /\.diagnostic-toolbar/);
    }],
    ['剪枝后规则块仍然配平，且保留原型注释与关键帧', () => {
      assert.equal(css.split('{').length, css.split('}').length);
      assert.match(css, /@keyframes/);
      assert.match(css, /\/\* 自动从 docs\/ui\/ui-directions\.html 同步/);
    }],
  ]);
});

test('原型外围组件样式契约', () => {
  checkCases([
    ['标题和视图工具栏的图标宽度不得传播到嵌套菜单项', () => {
      for (const [, selectors, declarations] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/(?:^|;)\s*(?:min-)?width\s*:/.test(declarations!)) continue;
        assert.doesNotMatch(selectors!, /\.(?:heading-actions|view-switch)\s+button(?=[\s:,.]|$)/,
          '固定图标尺寸只能应用于直属按钮，避免菜单项收缩为图标宽度');
      }
    }],
    ['待办删除按钮保留占位，仅对应行悬停或聚焦时可点，触屏可见', () => {
      assert.match(css, /\.todo-row \.todo-delete\{[^}]*opacity:0[^}]*pointer-events:none/);
      assert.match(css, /\.todo-row:hover \.todo-delete,.*\.todo-row:focus-within \.todo-delete\{[^}]*opacity:1[^}]*pointer-events:auto/);
      assert.match(css, /@media\(hover:none\)\{[^}]*\.todo-delete\{[^}]*opacity:1/);
    }],
    ['待办共用工具区保留控件占位，搜索按钮不参与翻转', () => {
      assert.match(css, /\.todo-shared-toolbar\[data-mode=search\] \.todo-full-create\{visibility:hidden;pointer-events:none\}/);
      assert.match(css, /\.todo-action-slot \.theme-select-todo-filter\{position:absolute;inset:0;width:100%/);
      assert.match(css, /\.todo-create-row>\.todo-search-toggle\{width:34px;min-width:34px;height:40px/);
      assert.match(css, /\.todo-toolbar-face\[data-phase=out\]\{animation:wb-todo-flip-out 130ms/);
      assert.match(css, /\.todo-toolbar-face\[data-phase=in\]\{animation:wb-todo-flip-in 170ms/);
      assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[^}]*todo-toolbar-face/);
    }],
    ['克隆进度 Toast 与共用提示同在上方，不再压住底部输入区', () => {
      assert.match(css, /\.wb-clone-toasts\{[^}]*top:68px[^}]*\}/);
      assert.doesNotMatch(css, /\.wb-clone-toasts\{[^}]*bottom:/);
      assert.match(css, /\.wb-clone-toasts\[data-shifted=true\]\{top:132px\}/);
    }],
    ['面板与视图入场动画完成改名并落到根节点与内容区', () => {
      assert.match(css, /@keyframes wb-panel-in\{from\{opacity:0\}to\{opacity:1\}\}/);
      assert.match(css, /:scope\{animation:wb-panel-in /);
      assert.match(css, /@keyframes wb-view-in\{from\{opacity:0;transform:translateY\(8px\)\}to\{opacity:1;transform:none\}\}/);
      assert.match(css, /\.main\{animation:wb-view-in /);
      // 动画不能落到嵌套元素（例如 .settings-panel），否则抽屉会整体再次播放入场。
      assert.doesNotMatch(css, /\.settings-panel[^{]*\{[^}]*wb-panel-in/);
      assert.doesNotMatch(css, /\.settings-panel[^{]*\{[^}]*wb-view-in/);
    }],
    ['骨架与迁移预览加载引用真实存在的 wb-pulse 关键帧，不得被二次改名', () => {
      assert.ok(css.includes('@keyframes wb-pulse{'), 'pulse 关键帧改名后必须仍存在');
      // 回归：骨架动画曾写成 wb-pulse 被整体再改名成 wb-wb-pulse，指向不存在的关键帧。
      assert.doesNotMatch(css, /wb-wb-pulse/);
      assert.match(css, /\.wb-skeleton i\{[^}]*animation:wb-pulse /);
      assert.match(css, /\.wb-migration-loading i\{[^}]*animation:wb-pulse /);
      assert.match(css, /\.wb-migration-loading i:nth-child\(2\)\{width:72%\}/);
      assert.match(css, /\.diagnostic-empty svg\{display:block;margin:0 auto 10px\}/);
      assert.match(css, /\.rules-empty svg\{display:block;margin:0 auto 10px\}/);
    }],
    ['迁移记录条目状态图标三态着色，完成时间右对齐且为等宽数字', () => {
      assert.match(css, /\.stats-item \.stats-item-state\{display:grid;place-items:center;flex:none\}/);
      assert.match(css, /\.stats-item\[data-migration-state=done\] \.stats-item-state\{color:var\(--success\)\}/);
      assert.match(css, /\.stats-item\[data-migration-state=expired\] \.stats-item-state\{color:var\(--warntext\)\}/);
      assert.match(css, /\.stats-item\[data-migration-state=reverted\] \.stats-item-state\{color:var\(--muted\)\}/);
      assert.match(css, /\.stats-item \.stats-item-when\{flex:none;font-size:12px;color:var\(--muted\);font-variant-numeric:tabular-nums\}/);
    }],
  ]);
});

test('终端菜单固定字体高度并压住宿主 portal 的整屏高度规则', () => {
  checkCases([
    ['终端扩展实际挂载时收起官方配置，不依赖详情页内层结构', () => {
      assert.match(adapter, /\[data-plugin-item-detail="shell"\]:has\(\[data-workbase-terminal-settings\]\) \[data-plugin-config\]\{display:none\}/);
    }],
  ]);
  checkCases([
    ['字体菜单固定 320px、低高度窗口按视口收敛，且覆盖宿主 height:fit-content', () => {
      assert.match(adapter, /\.wb-terminal-shell-menu,\.wb-terminal-font-menu,\.wb-terminal-palette-menu\{width:0!important;[^}]*max-height:min\(320px,var\(--dsh-anchored-max-height,320px\),calc\(100dvh - 24px\)\)!important;overflow:hidden\}/);
      assert.match(adapter, /\.wb-terminal-font-menu\{height:min\(320px,calc\(100dvh - 24px\)\)!important\}/);
      assert.match(adapter, /\.wb-terminal-shell-menu,\.wb-terminal-palette-menu\{height:auto!important;min-height:0\}/);
    }],
    ['三个终端菜单内部列表承担滚动，字体菜单预留滚动条槽', () => {
      assert.match(adapter, /\.wb-terminal-shell-menu>\[role=presentation\],\.wb-terminal-font-menu>\[role=presentation\],\.wb-terminal-palette-menu>\[role=presentation\]\{flex:1;min-height:0;overflow:auto!important\}/);
      assert.match(adapter, /\.wb-terminal-font-menu>\[role=presentation\]\{scrollbar-gutter:stable\}/);
    }],
  ]);
});
