# 开发日志

开发侧的唯一记录：**上半是当前状态**（实现、限制、证据、验证方式、版本与安装），**下半是按日期倒序的过程记录**。写什么、不写什么与四段式格式见 [AGENTS.md](../../AGENTS.md)。需求见 [PRD](../../docs/PRD.md)，视觉规则见 [UI 规范](../../docs/UI-DESIGN.md) 与 [HTML 原型](../../docs/ui/ui-directions.html)。

## 当前状态

### 版本、构建与安装

当前源码与本地包为 `1.9.1`；宿主兼容声明为 `0.4.0-rc.1`（Cordis `~4.3.0`），devDeps 已对齐 rc.1。当前工作区基于 HEAD `00d08e2`，包含未提交的 0.4.0-rc.1 适配、诊断/删除/搜索改造、文件树增强与界面修复；本轮含归档页只保留恢复会话、会话列表多选复选框统一到完整行盒与完整底栏、会话行分割线跳过复选框栏、取消勾选不残留鼠标焦点高亮、统计卡默认启用连接器、项目详情卡片多选底栏贴合卡片页脚，以及卡片布局底栏与待办已完成分割线对齐改动，`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、996 项测试 983 通过／13 跳过／0 失败、构建通过），最新构建 `lib/client.js` 1974187 字符。最新包 `dsh-workbase-1.8.0-297df083.tgz` 已安装到 preview 并重启（端口 52976），安装后 `dist/index.js`、`lib/client.js` SHA-256 与工作区构建一致（`55F9FD79…`／`122C0DF5…`），最新登录链接返回 HTTP 200；此前会话列表复选框统一完整区域经 Playwright 对 preview 实机验证布局 19/19、行为回归 21/21、分割线 8/8 通过，对应旧构建。

| 项目 | 最近一次已记录状态 |
| --- | --- |
| 本机构建 | 2026-12-29：本轮 `npm run check` 通过（996 项 983 通过／13 跳过／0 失败，secret-scan 0、tsc 通过、build 通过），已运行 `npm run pack` 产出 `dsh-workbase-1.8.0-297df083.tgz` 并安装到 preview 52976 重启，最新 `lib/client.js` 1974187 字符；卡片布局多选底栏与待办已完成分割线在本地隔离 harness 实测 1440／1200／900 并排宽度同 y=885、底边同为 949，底栏与待办页脚均贴卡片内缘；preview 52976 此前会话列表复选框布局 19/19、多选行为回归 21/21、分割线 8/8 验证对应旧构建，本次新包装后只核对了 HTTP 200 与产物哈希；归档／收藏页因当前无数据未做浏览器点击。 |
| 客户端 | 最新构建 `lib/client.js` 1974027 字符；已适配 0.4.0 工作区多目录、官方模型菜单/输入框与宿主设置外壳，并包含偏好乐观更新、连接错误提示、侧栏文件树增强、会话待办联动、会话列表多选（含 18px 会话图标、同排时间、固定右侧时间列、紧凑行高与底栏对齐、按筛选批量归档/收藏/恢复/取消收藏/删除）、归档页单按钮与复选框统一完整区域（复选框回到行首、过渡背景直接绘制在完整行盒、底栏流式全选框同轨、会话行分割线内缩不经过复选框、取消勾选不残留鼠标焦点高亮、统计卡默认六张含连接器、项目详情卡片多选底栏贴合卡片页脚）与诊断一键清理。 |
| 服务端 | 最新构建 `dist/index.js`；已适配 0.4.0 工作区环境、`events()` 会话历史、`ctx.sessionSearch`、官方 `deleteSession`、`workspace/session-stop` 与 `worktreeUi`，保留旧宿主回退。 |
| 最新安装包 | `dsh-workbase-1.8.0-297df083.tgz`（2026-12-29 `npm run pack` 产出，已安装到 preview 并重启，端口 52976）；`dist/index.js`、`lib/client.js` SHA-256 与工作区构建一致（`55F9FD79…`／`122C0DF5…`）。重新出包用 `npm run pack`，不要手改版本号。 |
| 当前宿主 | 本机 `dsh --version` 为 `0.4.0-rc.1`，Node 24.22.3，Cordis 4.3.0；preview 服务端口 52976。 |
| 宿主与发布 | 兼容声明 `0.4.0-rc.1`；适配审查报告见 `docs/HOST-COMPATIBILITY-REVIEW-0.4.0-rc.1.md`；版本由 semantic-release 从提交 type 推断，详见 AGENTS 发版规则。 |

### 当前实现

| 模块 | 已接入行为与维护入口 |
| --- | --- |
| 项目与会话 | 绑定宿主工作区，支持多环境目录、添加/创建/重命名/归档/移除/恢复原项目、会话列表与详情、新会话入口、克隆仓库与项目初始化；恢复原项目保留待办、标记、规则引用与历史会话，并同步归属、迁移、创建与删除回执。 |
| 待办与Agent | CRUD、快速／完整创建、优先级筛选排序、描述 Markdown、附件与图片兼容、会话草稿交接及 5 秒删除撤销；Agent 工具保留当前会话／项目身份、归档及全局管理权限限制。 |
| 会话页项目待办 | `SessionTodoDock` 注册会话顶栏工具槽，面板 portal 到主会话内容右侧并设置 `--dsh-chat-end-reserve`；右侧边栏展开时收起，关闭时恢复并刷新，支持关闭动画与减少动态效果。 |
| 搜索与诊断 | 项目／会话标题／待办搜索；0.4.0 正文搜索优先 `ctx.sessionSearch`，缺失或停用只搜标题，旧宿主回退实验套件；诊断覆盖目录、未关联目录残留、列表缓存、孤儿子代理与空会话，支持分类／一键清理、30 秒缓存与失败重试 Toast；已移除或外部脱离但保留数据的项目目录不进入残留候选。 |
| 扩展管理 | 技能、连接器、RSS、技能市场与连接器市场；技能支持来源发现、导入、启停策略与官方生效检查；连接器以官方服务持有配置与凭据，导入来源覆盖 Codex／Claude Code／Kimi Code／ZCode／Antigravity；RSS 支持抓取、缓存、分组、OPML 与原文提取。 |
| 语音朗读 | 与官方 `@deepseek-ai/dsh-read-aloud-bundle` 共用启用状态；优先使用宿主官方 `textToSpeech`，官方服务缺席时回落工作台密钥直连；支持试听、音色预设、自定义云端语音克隆与会话顶栏朗读控制。 |
| 设置与界面 | 七分类设置、五种主题与跟随平台、构建期中英文词典；支持统一设置弹窗外壳、宿主辅助模型行、诊断／会话待办／连接器卡片与终端设置等 0.4.0 界面适配。 |
| 文件树增强 | 默认关闭；开启时经官方眼睛按钮显示隐藏项并支持把官方文件树行拖入官方会话输入框插入 `@file` 引用；只回退本插件实际开启过的隐藏项根，缺少所有权标记时不接管用户手动偏好。 |
| 备份恢复与规则 | 备份按 39 类策略发布到独立目录，密钥独立保存；恢复先预览确认再替换工作台并保留回滚；项目规则与初始化按事务写入，冲突、未知结果和失败按既有边界处理。 |
| 宿主接入与维护 | 服务端注册存储域、RPC、HTTP、工具与扩展管理；会话删除优先官方 `deleteSession`，旧宿主保留维护回退；诊断缓存只在相关写路径实际变更后失效，`ensureBindings` 仅在 reconcile 实际改动时递增 revision 并写盘。 |

### 仍在约束当前实现的结论

| 场景 | 当前结论及理由 |
| --- | --- |
| 迁移与撤销 | 工作台持久归属为业务权威，归属／待办／回执在官方 global 一次提交；原生源登记经官方 delete 移除，失败保留 completed 回执并读回核对；撤销先核验再官方 create 复用或恢复登记，未知存储结果不补偿删除。 |
| 提示通道路由 | 操作回执与未落盘失败走顶部 Toast；只有写入已有结果后的刷新失败与读取失败持续显示在对应区域或顶部横幅；需要就地修改输入的表单校验仍内联。 |
| 官方能力与降级 | 官方宿主及官方可选插件优先，权限拒绝、取消、超时、未知状态及部分成功不能无条件降级；Forge 只走官方 `worktreeUi`／`forgePanel` 流程，无自建降级。 |
| 正文搜索 | 0.4.0 使用官方 `ctx.sessionSearch`（session-search-sqlite），缺失或停用只搜标题；旧宿主回退实验套件；不接宿主主索引、不修改主索引配置。 |
| 文件树增强 | 官方侧栏文件树没有公开隐藏项写入口与拖拽接口；工作台按官方存储键和眼睛按钮持久化，只记录本插件开启的根，关闭时仅回退这些根；官方锚点缺失时静默不生效。 |
| 诊断与永久删除 | 空会话按官方 blank、lastPromptAt、冷态与投影水位判断；删除前保存首次日志见证并逐项复核，批次最多 20 条／30 KiB；失败保留未完成目标，成功才清关联；归档项目只读。 |
| 未关联目录残留 | 仅以官方工作区登记表／环境资源与记账判断，清理只删 DSH 日志、投影缓存行与记账，永不删除本地目录；活动组拒绝，见证变化后跳过。 |
| 界面性能与快照复用 | 诊断结果按 30 秒 TTL 复用，相关写路径（绑定、项目、迁移、修复、重命名、删除会话、搬移会话）刷新缓存；偏好写入乐观覆盖并串行落盘；同一连接复用最近快照；详情滚动、草稿与搜索输入节流落盘。 |
| 本地同版本安装 | 宿主 pnpm hoisted 会复用同路径同版本 tarball 的旧内容，未发布构建用内容摘要后缀区分路径；不手改 semantic-release 版本号。 |
| 语言与主题 | 构建只翻译静态源码及模板，动态标签延迟查词典；用户内容、标识键及 Agent 草稿不自动改写；新增客户端文案补英文词典。 |
| 审查与公开边界 | 历史个人邮箱、用户路径及未确认内部示例不能靠当前文件脱敏清除；历史改写未经授权不执行，不据此完整放行公开；扫描结论只对当次文件及方法有效。 |

### 限制与未完成验收

| 范围 | 当前边界 |
| --- | --- |
| 真实宿主与外部服务 | 真实 0.4.0-rc.1 桌面端／Web 宿主中的工作区多目录、会话删除与迁移、正文搜索、文件树增强、语音朗读与试听、外部 OAuth 与在线自更新未完成全链路验收。 |
| 浏览器视觉与设备 | 会话列表多选已在 preview 做 1440×950 浏览器验证（行为与布局），本轮复选框统一完整区域进一步核验 1440×950 与 720px 宽度及卡片布局 19/19、多选行为回归 21/21、分割线 8/8；温暖主题、英文窄屏、低高度、缩放、触屏及跨平台快速操作仍需实际复验；本轮卡片布局多选底栏与待办分割线在本地隔离 harness 以真实主题变量验证 1440／1200／900 并排宽度（两线同 y=885、底边 949），755px 以下待办改为页签面板不并排；真实宿主与其余最新改动仍需实际复验。 |
| 宿主基线 | `npm run host:check` 与 `npm run matrix` 未在本次清理前重跑；真实宿主安装包与公开标签源码的一致性未逐字节确认。 |
| 数据与规模 | 诊断跨进程竞争、大会话库性能及全量恢复原位激活未验证；日志大小不含附件和完整目录。 |

### 保留的验收证据

| 材料 | 用途与保留边界 |
| --- | --- |
| `review-2026-11-26.md` | 历史代码审查报告，保留审查时点记录；后续修复以提交与开发日志为准。 |
| `docs/HOST-COMPATIBILITY-REVIEW-0.4.0-rc.1.md` | 0.4.0-rc.1 适配审查报告，记录 P0/P1/P2 问题与未验证边界。 |
| `docs/backup-data-inventory.json` | 测试用于 39 类备份策略映射。 |
| `docs/verify-*.mjs`、`docs/visual-env.mjs`、`docs/visual-fixture.tsx`、`docs/evidence-image.mjs`、`docs/compress-evidence.mjs`、`docs/ui/*-check.cjs`、`docs/isolated-search.patch.yml` | 视觉与隔离宿主验收脚本；`docs/ui/verification/` 为 gitignored 生成证据目录，已清理，可按需由 `docs/verify-ui.mjs` 等重新生成。 |
| `docs/ui/ui-directions.html` | 视觉单一真源，同步生成 `src/client/prototype.css` 与 `prototype-icons.ts`。 |

### 验证方式

```sh
npm run check                 # 秘密扫描、类型检查、测试及构建
npm run host:sync             # 按 dsh --version 对齐宿主兼容声明与 devDeps
npm run host:check            # 只读检查宿主契约与安装一致性
node docs/ui/pin-favorite-check.cjs
node docs/ui/design-fix-check.cjs
node docs/ui/design-color-check.cjs
```

视觉与真实隔离宿主工具按 AGENTS 准备环境：`DSH_UI_PLAYWRIGHT`、`DSH_UI_CHROME`、`DSH_UI_EVIDENCE_DIR` 由 `docs/visual-env.mjs` 共用，真实宿主工具必须显式设置 `DSH_UI_HOST_LOG`。Playwright 可隔离安装在仓库外；WebP 编码使用 `docs/evidence-image.mjs`，批量转换使用 `docs/compress-evidence.mjs`。

### 安装与发布

当前版本 `1.9.1`；registry包完整性校验入口为 `dsh-workbase-1.9.1.tgz`（完整性校验用 `npm view dsh-workbase@1.9.1 dist.integrity`）。registry integrity 仅校验 registry 包；本地包使用实际产出路径及 SHA-256，同版本号不证明内容一致。本地 pack 前必须 build，`npm run pack` 会构建并输出带哈希后缀的 tarball；发布前按当前文件重新检查，不沿用旧扫描结论。

版本由 semantic-release 按提交 type 推断，GitHub Actions 发布、CNB 定时镜像及凭据配置统一见 [AGENTS 发版规则](../../AGENTS.md#发版)。维护本节时保留 `当前源码与本地包为`、`当前版本`、版本化 tgz 名、完整性校验提示及唯一的 `## 日志` 分界，供 `release-sync-docs.mjs` 匹配；过程日志保持原文，不把旧安装记录重新解释为当前状态。
## 日志`分界，供`release-sync-docs.mjs`匹配；该脚本只更新分界之前，不改历史。过程日志保持原文，不把旧安装记录重新解释为当前状态。

## 日志

### 2026-12-29 · 卡片布局底栏与待办已完成分割线对齐

**背景**：用户反馈项目详情页切到卡片布局后，会话多选底部操作栏的上分割线与右侧待办“已完成”折叠入口的上分割线不在同一高度。实测 1440／1200／900 宽度下两者相差 12px（底栏顶 885、已完成入口顶 873）。

**决策**：会话底栏已通过负外边距贴到卡片底部；改为让待办卡片同样不再在底部保留 12px 内边距（`padding-bottom:0`），把 `#todo-results` 的底部延伸至卡片内缘，64px 已完成入口随之下移 12px 贴底；同时在待办滚动区补回 `padding-bottom:12px`，保持待办列表内容原有的底部留白。只作用于 `[data-layout="cards"]`，列表布局不变。

**证据**：`docs/ui/ui-directions.html:1141-1142`、生成物 `src/client/prototype.css:1138-1139`、`test/prototype-css.test.ts` 新增两条断言；`npm run check` 通过（996 项 983 通过／13 跳过／0 失败，secret-scan 0、tsc 通过、build 通过），`npm run pack` 产出 `dsh-workbase-1.8.0-297df083.tgz` 并安装到 preview 52976 重启。本地隔离 harness（真实 `Detail` + `violet` 主题、卡片布局并选中一条会话）实测：1440／1200／900 宽度下 `.wb-selection-bar` 与 `.completed-toggle` 顶部均为 885、底边均为 949，待办卡片内边距为 `12px 12px 0px`，待办滚动区 `padding-bottom:12px`；755px 以下待办不与会话并排。

**遗留**：未在真实宿主 profile 中做视觉点击回归，温暖／深色主题及“已完成”展开态未单独验证；未 commit/push。

### 2026-12-29 · 统计卡默认六项与卡片多选底栏贴合页脚

**背景**：首页统计卡默认五项，连接器默认隐藏；用户要求默认启用运行中、待办、会话、技能、连接器、订阅。项目详情卡片布局多选后的底部操作栏仍是列表布局的 `var(--surface)` 内缩白条，与卡片 `var(--panel)` 底色不连续、贴不满卡片底部。

**决策**：`defaultStatCards` 与原型 `defaultHomepage` 把 `mcp` 改为 `true`，默认顺序不变（诊断仍隐藏，最多六项）；旧标准偏好迁移沿用原判据。卡片布局下底栏改为贴满卡片内宽的页脚（`margin:0 -12px -12px -28px;padding:11px 16px 12px 8px;border-radius:0 0 9px 9px;background:var(--panel)`），窄屏容器再覆盖左外边距与内边距保持复选框同轨；未改列表布局底栏。

**证据**：`src/shared/model.ts:44`、`docs/ui/ui-directions.html:1140` 与 `:2063`、`src/client/prototype.css:1136-1137`；`test/prototype-css.test.ts` 增加两条卡片底栏断言，`test/home-render.test.ts` 更新默认六卡与迁移后的重新开启断言，`test/extensions.test.ts`、`test/full-state.test.ts` 更新期望。`npm run check` 通过（996 项 983 通过／13 跳过／0 失败），连续两次构建 `lib/client.js` SHA-256 均为 `FBB380F063D7C76C8CA7C5D765D48D7F44970137B8A075280CFF3D8EAA238B50`。本地隔离 harness（真实 `Detail` + `themeStyle('violet', false)`）实测 1440/1200/900/760/720/700 六宽度：底栏背景与卡片均为 `rgb(245, 246, 247)`，底栏左右底与卡片内缘重合（1440 宽卡片 32..910.8、底栏 33..909.8×885..949），底栏复选框 x=41 与行复选框 x=41 对齐（窄屏均 x=31），卡片无横向溢出。

**遗留**：后续已打包 `dsh-workbase-1.8.0-f8accbd8.tgz` 并安装到 preview 52976 重启，仅验证 HTTP 200 与构建产物哈希一致，真实宿主 profile 交互未验收；未 commit/push，其余宽度与温暖主题仍按常规验收边界。

### 2026-12-28 · 取消勾选会话后不残留选中样式

**背景**：用户反馈勾选后再取消勾选，会话仍显示灰色高亮。排查确认 `picked` 状态已正确移除，`togglePick`（`src/client/Detail.tsx:75-79`）无问题；鼠标点击 checkbox 后焦点仍在该 input 上，原有 `:focus-within` 规则让未选中行持续触发悬停底色与复选框显示。

**决策**：会话行悬停/复选框显示改用 `:has(:focus-visible)`，仅键盘焦点触发；鼠标点击后即使保留 input 焦点也不维持行高亮。选中行的选中底色只由 `.selected` 控制。未改动 todo-row 的既有 `:focus-within` 行为。

**证据**：`docs/ui/ui-directions.html` 调整 `.session-row` 相关 4 处规则，`test/prototype-css.test.ts` 新增“不残留 `.session-row:focus-within` 规则”断言；`npm run check` 通过（996 项 983 通过／13 跳过／0 失败），`lib/client.js` 1973695 字符，最新包 `dsh-workbase-1.8.0-93968423.tgz` 已安装到 preview 52976。Playwright 实测取消勾选并移开指针：行无 `.selected`、背景透明、复选框 opacity 0，`focusWithin=true` 但 `focusVisible=false`；Tab 聚焦复选框 0.4s 后背景 `rgba(38,49,72,0.06)`、opacity 1、`focusVisible=true`。

**遗留**：无新增已知问题；未 commit/push。

### 2026-12-28 · 会话行分割线不延伸到复选框下

**背景**：上一轮把复选框和底色统一到完整行盒后，`.session-row` 的 `border-bottom` 随负外边距延伸到复选框下方了；用户要求会话之间的分割线保持原位置，不要穿过勾选框。

**决策**：`.session-row` 去掉整行 `border-bottom`（改为 `border-bottom:0`），用绝对定位的 `::after` 在行内底部绘制 1px 分割线：`left:24px;right:0;bottom:0;height:1px`，750px 窄屏 `left:18px`，卡片布局保持更浅的 25% 线色；整行 hover／selected 背景仍直接画在行盒上，复选框继续留在行内网格里，分割线只覆盖会话内容区。

**证据**：`docs/ui/ui-directions.html` 真源、生成物 `src/client/prototype.css:1049-1050,1081,1135`、`test/prototype-css.test.ts`、`docs/PRD.md:104`、`docs/UI-DESIGN.md:410`；`npm run check` 通过（996 项 983 通过／13 跳过／0 失败，secret-scan 0、tsc 通过、build 通过），`lib/client.js` 1973709 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-aaaee037.tgz` 并安装到 preview、重启端口 52976，安装后 `dist/index.js`（`D16A5416A1BFFC764EC65119F584E63BA668A90B6F44650429DBD453170588F2`）与 `lib/client.js`（`2FEBE5B6B27DCB7DA83D5A9C9EE0947FC0CDE4B0633D9301C9B48E6FBFF2FE77`）SHA-256 与工作区构建一致。Playwright 在 preview 验证 8/8 通过：行盒 `border-bottom:0`，`::after` 绝对定位左 24px／右 0／底 0／高 1px；宽屏行左 288px、分割线起点 312px、复选框右缘 308px；悬停与选中整行背景仍覆盖复选框；窄屏分割线起点 18px 与复选框右缘对齐；卡片模式分割线仍使用更浅线色。截图更新在 gitignored `docs/ui/verification/session-checkbox-unified-preview.png` 与 `session-checkbox-unified-row.png`。

**遗留**：温暖主题、英文窄屏、低高度、缩放、触屏及跨平台快速操作未逐项复验；归档／收藏页当前无会话，批量动作未做真实点击；未发布到 registry，未 commit／push。

### 2026-12-28 · 会话列表复选框统一到完整行盒与完整底栏

**背景**：上一版把复选框与底栏全选框绝对定位到列表左缘外，再用 `.session-row::before` 把整行底色向左延伸，视觉上像两块拼接；用户反馈应是一个完整区域。

**决策**：`.session-row` 恢复四列 grid `20px 18px minmax(0,1fr) auto`、`margin-left:-24px`、`padding:12px 10px 12px 4px`，`.wb-session-select` 回到行内栅格流并保留 hover／focus-within／selected 显示逻辑；删除 `::before`，整行 hover 与 selected 背景直接落在 `.session-row` 上；`.wb-selection-bar` 改为 flex 流式全选框（`margin-left:-24px`、`padding-left:4px`）并删除其绝对定位；750px 窄屏同步为 16px 复选框列、`margin-left:-18px`、`padding-left:2px`；卡片布局只保留 `.todos` 的卡片 padding 覆盖，session 行沿用统一负外边距对齐。行/底栏左缘与复选框坐标保持 wide 288/292、narrow 0/2，标题 346/52、图标 320/26 不位移。

**证据**：`docs/ui/ui-directions.html` 真源、生成物 `src/client/prototype.css:1049-1082`（四列、直接行背景、流式复选框与底栏、窄屏规则）、`test/prototype-css.test.ts`、`docs/PRD.md:104`、`docs/UI-DESIGN.md:410`；`npm run check` 通过（996 项 983 通过／13 跳过／0 失败，secret-scan 0、tsc 通过、build 通过），`lib/client.js` 1973553 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-24748705.tgz` 并安装到 preview、重启端口 52976，安装后 `dist/index.js`（`D16A5416A1BFFC764EC65119F584E63BA668A90B6F44650429DBD453170588F2`）与 `lib/client.js`（`E90AE71205179EAC776E16743E0C918914A79ADFDFACBABE6C57F2B414888398`）SHA-256 与工作区构建一致。Playwright 在 preview 验证布局 19/19 通过：默认复选框隐藏不拦截、无 `::before`、行背景透明、无底栏；行盒 288..991.8 包含复选框 292..308；悬停/选中底色直接作用于行盒；底栏与行左缘同为 288、全选框 292、数量 316；720px 宽下行为 0 起、复选框 2 起、标题 52、底栏 0 起且全选框 2 起；卡片布局复选框仍在卡片与行盒内。多选行为回归 21/21 通过（默认隐藏、悬停/键盘显示、选中保持、计数/全选/半选、取消删除保留选择、清空收起与控制台无错误）。截图保留在 gitignored `docs/ui/verification/session-checkbox-unified-preview.png` 与 `session-checkbox-unified-row.png`。

**遗留**：温暖主题、英文窄屏、低高度、缩放、触屏及跨平台快速操作未逐项复验；归档／收藏页当前无会话，批量动作未做真实点击；未发布到 registry。

### 2026-12-28 · 会话列表复选框外置到列表左侧栏

**背景**：默认态为复选框预留行首列，未悬停时标题前出现大片空白；用户要求把复选框放到列表外，先给设计稿再按稿实现。本轮方案取代此前同一日记录的卡片内四列 22px 复选框方案。

**决策**：`.session-row` 改为三列 grid `18px minmax(0,1fr) auto`、`padding:12px 10px 12px 8px`，覆盖温暖／阅读主题的 13px 行内边距；复选框绝对定位在列表左缘外 20px（`left:-20px`），默认隐藏且不占行宽，悬停、行内键盘聚焦或选中时显示；行背景改由 `::before` 从 `-24px` 起铺到右缘，覆盖外置复选框，选中优先于悬停；`.wb-session-results` 以负外边距与内边距让出左侧栏，底栏全选框同轨外置、已选数量与动作留在列表内；750px 窄屏收窄为 18px 轨道与 16px 外移；卡片布局为左栏增加 28px 内边距；既有 V3 多选状态与按筛选批量动作逻辑保持不变。内嵌设计稿与预览截图分别为 `docs/ui/verification/session-checkbox-outside-design.{html,png}` 与 `session-checkbox-outside-preview.png`。

**证据**：`docs/ui/ui-directions.html` 真源、生成物 `src/client/prototype.css`、`test/prototype-css.test.ts`、`docs/PRD.md:104`、`docs/UI-DESIGN.md:410`；`npm run check` 通过（996 项 983 通过／13 跳过／0 失败，secret-scan 0、tsc 通过、build 通过），`lib/client.js` 1973747 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-3abab091.tgz` 并安装到 preview、重启端口 52976，安装后 `dist/index.js`（`D16A5416A1BFFC764EC65119F584E63BA668A90B6F44650429DBD453170588F2`）与 `lib/client.js`（`DEDA8A8E66859A877394E1027481EE86196CC95D4FD9FFF476F3754FCE9EF4EB`）SHA-256 与工作区构建一致。Playwright 在 preview 实机验证 17/17 通过：默认态复选框 opacity 0／pointer-events none／absolute、标题与行左缘同为 312px、图标距行左 8px、无底栏；悬停复选框 292-308px、图标 320px、`::before` 从 -24px 铺底；选中行底色保留且优先于悬停；底栏全选框 292px 与行内一致、已选数量 316px；720px 窄屏轨道 -18px／复选框 -16px 且仍在视口内；卡片布局 padding-left 28px 且复选框位于卡片内。

**遗留**：温暖主题、英文窄屏、低高度、缩放、触屏及跨平台快速操作未逐项复验；归档／收藏页当前无会话，批量动作未做真实点击；未发布到 registry。

### 2026-12-28 · 会话列表多选复选框外置并归档页只留恢复会话

**背景**：默认态标题前大片空白、复选框占位突兀；归档页除恢复会话外还显示取消收藏，与收藏页重复。

**决策**：`.session-row` 改为四列 grid（22px 复选框 / 18px 图标 / 1fr 标题 / auto 时间·菜单），复选框在卡片左侧同一张卡内、不做独立分隔列，标题左缘对齐列表内容；归档页只保留「恢复会话」，取消收藏留在收藏页。设计稿 `docs/ui/verification/session-checkbox-outside-design.html`。

**证据**：`docs/ui/ui-directions.html` 改 `.session-row` 与 `.wb-session-select`；`src/client/Detail.tsx` 删归档页取消收藏按钮；`docs/PRD.md`、`docs/UI-DESIGN.md` 同步按钮文案。`npm run check` 通过（996 项 983 通过／13 跳过／0 失败），`npm run pack` 产出 `dsh-workbase-1.8.0-3f98ddda.tgz` 并安装 preview 52976；生成物 `src/client/prototype.css:1049` 已含 grid 四列与 22px 复选框。

**遗留**：preview 首页为宿主 hash 类名，未进入项目详情页做真实行几何复核；仅核对了生成 CSS 与单元测试。

### 2026-12-28 · 会话批量操作按当前筛选提供动作

**背景**：用户要求底部操作栏增加「收藏」，并让归档、收藏页签也支持多选；各页只保留与当前筛选匹配的动作。

**决策**：`pickableSessions` 按 `active`／`archived`／`favorite` 三种筛选分别收敛可选集合，活跃页排除运行中和已归档，归档页选归档会话，收藏页按收藏标记选择；`keepPickable` 同步按筛选保留选择。底部操作条 active 页提供「归档／收藏／删除」，archived 页只提供「恢复会话」，favorite 页提供「取消收藏」；批量执行逐条调用现有单条接口，单条失败不阻断其余项并回传失败项。

**证据**：`src/client/Detail.tsx` 调整 `pickableSessions`／`keepPickable`、选择收敛 effect、行复选框 disabled 与底部按钮；`src/client/i18n-en.ts` 新增 `删除|Delete`；`test/detail-render.test.ts` 更新筛选与按钮断言；`docs/PRD.md:104`、`docs/UI-DESIGN.md:410` 同步。`npm run check` 通过（996 项 983 通过／13 跳过／0 失败），`npm run build` 产出 `lib/client.js` 1972925 字符，`npm run pack` 产出 `dsh-workbase-1.8.0-b808aab0.tgz` 并安装到 preview（端口 52976）。真实预览复核：活跃页选中一条后底栏按钮为「归档／收藏／删除」；归档、收藏页当前无会话，未做点击验证。

**遗留**：归档、收藏页的真实数据点击未覆盖（当前项目无归档、无收藏会话）；批量动作本身仍主要靠单测覆盖。

### 2026-12-28 · 会话图标放大居中并固定时间列

**背景**：用户反馈会话标题前图标偏小且未垂直居中；同时确认时间不应紧跟标题右缘，而应固定在同一列，便于多行纵向扫读。

**决策**：会话图标从默认 17px 放大到 18px，`.session-symbol` 固定 22px 宽并由行 `align-items:center` 垂直居中；标题与时间或状态改为两列网格，时间固定标题列右侧，不因标题长度变化而移动。时间仍保留 12px 辅助字号。

**证据**：`docs/ui/ui-directions.html:1054`、`:1080` 调整图标与两列布局，`test/prototype-css.test.ts` 更新断言，`docs/UI-DESIGN.md:404` 同步固定列约定。`npm run build` 后 `npm run check` 通过（995 项测试 982 通过／13 跳过／0 失败），构建 `lib/client.js` 1970905 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-eb2310f0.tgz` 并安装到 preview，安装文件摘要与工作区一致。Playwright 布局检查 7/7 通过：图标 18×18、中心偏移 0、时间列左缘 946.8px 且与标题中心同为 292px；行为复验 21/21 通过。

**遗留**：仅核验 1440×950 默认主题；温暖主题、窄屏、缩放与触屏未复验；未发布到 registry。

### 2026-12-28 · 会话列表多选收紧行高并修正底栏对齐

**背景**：preview 实际截图显示，底栏「全选」复选框比行内复选框向右偏 2px，已选数量小于正文，会话时间与状态独占一行使每行高度明显偏大。

**决策**：只调整会话行与底栏视觉样式，不改已经验证的多选和批量操作逻辑。会话行最小高度改为 56px 并垂直居中；标题与时间或状态同排，时间或状态固定在标题列右侧便于纵向扫读，时间保持单行与原有辅助字号，标题沿用收缩省略；会话前图标改为 18px 并在 22px 容器内居中；底栏普通主题内边距为 `11px 16px 12px 14px`（1px 顶边线后上下视觉留白相等）、温暖主题为 4px，使 16px 复选框与行内位置对齐；已选数量改用正文 14px/20px。

**证据**：`docs/ui/ui-directions.html:1053-1082` 调整行高、同排布局与底栏内边距，`docs/UI-DESIGN.md` 同步约定，`test/prototype-css.test.ts` 增加布局不变量断言。`npm run check` 通过（995 项测试 982 通过／13 跳过／0 失败），构建 `lib/client.js` 1970727 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-7b962723.tgz` 并安装到 preview，`dist/index.js`、`lib/client.js` 的 SHA-256 与工作区一致。Playwright 复验行为 21/21 通过；布局检查 6/6 通过：行与底栏复选框左缘同为 326px、数量 14px/20px、标题与时间中心同为 292px、时间 12px、行高 57px（最小高度 56px）。截图见 `docs/ui/verification/multiselect-preview-fixed.png`。

**遗留**：只核验了 1440×950 默认主题；温暖主题、窄屏、缩放与触屏未复验；未发布到 registry。

### 2026-12-28 · 会话列表多选改为按需显示

**背景**：原有会话多选常驻行首复选框与底部操作条，即使未选择也占用列表空间，干扰正常浏览。

**决策**：按设计稿 V3 改为默认不显示复选框和底栏，悬停行或行内键盘聚焦时显示复选框，触屏常显；选中后保留复选框与主题选中底色，未选行保留等宽位置避免行内容跳动。至少选中一个可操作会话才显示底部操作条，提供全选、已选数量、归档与删除；全选只作用于当前筛选范围内的空闲、未归档会话，部分选择显示半选。运行中、已归档会话及归档项目不可选；批量操作逐项执行，部分失败时刷新成功项并仅保留失败项选择；删除仍需确认。

**证据**：`src/client/Detail.tsx` 调整多选可见逻辑和操作条条件渲染；`docs/ui/ui-directions.html` 同步 V3 交互与样式，`test/detail-render.test.ts`、`test/prototype-css.test.ts` 补充断言；`docs/PRD.md`、`docs/UI-DESIGN.md` 同步行为与视觉约定。`npm run check` 通过（995 项测试 982 通过／13 跳过／0 失败），构建 `lib/client.js` 1970569 字符；`npm run pack` 产出 `dsh-workbase-1.8.0-4a1838c2.tgz` 并安装到 preview，安装文件摘要与工作区一致。Playwright 对 preview 3210 验收 21/21 通过，覆盖默认态、悬停显示、选中保持、全选/半选、清空隐藏、键盘聚焦、删除取消与控制台无错误；截图见 `docs/ui/verification/multiselect-preview-hover.png`、`multiselect-preview-selected.png`。

**遗留**：未在真实触屏设备上复验悬停/触屏切换；本轮未发布到 registry。

### 2026-12-28 · 设置抽屉开关标题收短为四字

**背景**：功能组件的开关标题「统一设置弹窗样式」偏长，与其他短标题不齐。

**决策**：标题与无障碍名称统一为「设置抽屉」，英文为 Settings drawer；说明文案不变，仍说明会把宿主设置弹窗改为工作台底部抽屉。

**证据**：`src/client/Settings.tsx`、`src/client/i18n-en.ts`、`test/settings-render.test.ts`、`README.md`、`docs/PRD.md`、`docs/UI-DESIGN.md` 同步改名；`npm run check` 通过（991 项测试 978 通过／13 跳过／0 失败），构建 `lib/client.js` 1964861 字符。

**遗留**：未在真实宿主浏览器复验；本地构建需重新加载宿主后生效。

### 2026-12-28 · 设置一级与扩展二级导航统一命名

**背景**：设置一级「其他组件」没有涵盖技能、连接器、订阅、语音与文件树等扩展功能；扩展配置的二级页签仍使用简称，与现行界面名称不齐。

**决策**：一级分类及其无障碍标签改为「功能组件」；扩展配置二级页签改为「技能管理／连接器／订阅管理」。保留既有持久化键、包名与统计卡短标签「技能／连接器／订阅」。

**证据**：`src/client/Settings.tsx`、`src/client/ExtensionSettings.tsx`、`src/client/i18n-en.ts` 更新文案与英文词典；`test/settings-render.test.ts` 同步导航和页签断言；`docs/PRD.md`、`docs/UI-DESIGN.md`、`README.md` 与 `docs/ui/ui-directions.html` 同步名称。`npm run host:sync` 显示兼容声明已是最新 `0.4.0-rc.1`；`npm run check` 通过（991 项测试 978 通过／13 跳过／0 失败），构建 `lib/client.js` 1964945 字符。

**遗留**：未在真实宿主浏览器中复验设置页中英文显示；本地构建需重新加载宿主后生效。

### 2026-12-28 · 官方设置抽屉菜单恢复官方选中态

**背景**：开启「统一设置弹窗样式」后，宿主设置导航的选中项被工作台样式画成蓝字蓝底并加粗，偏离官方菜单的浅灰底、正文色和常规字重。

**决策**：工作台导航按钮样式只给未选中项设置背景、文字色和字重，选中项继续使用宿主自身的 `[aria-current="true"]` 规则；抽屉外壳尺寸与圆角不变。同步修正视觉基线中的选中态与悬停例外，并用测试锁定不再给选中项单独上色。

**证据**：`src/client/styles.css:342-343` 将背景、文字色和字重限定在 `>nav button:not([aria-current="true"])`，删除原 `[aria-current="true"]` 业务色规则；`docs/UI-DESIGN.md:31` 与 `docs/ui/host-settings-drawer.html:86-87` 同步约定；`test/settings-render.test.ts:84` 改为断言未选中规则存在且没有选中项覆盖规则。`npm run check` 通过（991 项测试 978 通过／13 跳过／0 失败），构建 `lib/client.js` 1964917 字符。

**遗留**：需在真实宿主开启该开关后核对选中、悬停与键盘焦点外观。

### 2026-12-28 · 概览侧栏优化菜单名称，运行中与连接器保留原名

**背景**：统计卡侧栏待办、诊断、技能、订阅使用两字名称，与近期会话的四字名称不齐。

**决策**：侧栏导航中「待办事项／系统诊断／技能管理／订阅管理」使用四字名称，「运行中」「近期会话」「连接器」保留原名；统计卡短标签和内容页标题保持不变，两者继续由 `overviewTabs` 的 `label` 与 `nav` 两个字段分别维护，避免漂移。

**证据**：`src/client/OverviewNavigation.tsx` 更新四个导航名称；`src/client/i18n-en.ts` 补充对应英文词典；`docs/ui/ui-directions.html` 原型同步侧栏名称，`docs/PRD.md` 与 `docs/UI-DESIGN.md` 更新文案约定；`test/ui-overview.test.ts` 新增断言锁定导航与卡片短标签；`npm run check` 通过（991 项测试 978 通过／13 跳过／0 失败），构建 `lib/client.js` 1965041 字符。

**遗留**：未在真实宿主浏览器中打开概览侧栏截图核对；本地构建需重新安装或重启宿主后生效。

### 2026-12-28 · 终端设置页不再重复显示命令执行限制与保存按钮

**背景**：0.4.0-rc.1 宿主的详情页把官方配置与 `plugins.detail.section` 一起包进了 `div.columns > div.main`；原样式用 `>div…>…` 写死旧层级，导致隐藏官方 `data-plugin-config` 的规则失效，页面同时出现官方表单和工作台表单。

**决策**：隐藏规则改为 `[data-plugin-item-detail="shell"]:has([data-workbase-terminal-settings]) [data-plugin-config]{display:none}`，仍以扩展实际挂载为条件，不依赖宿主内层包装；在 `test/prototype-css.test.ts` 增加对应断言。

**证据**：宿主 `app.asar` 的 `dsh-client-ui-plugin-manager/lib/client.js` 中 `ItemDetail` 现为 `data-plugin-item-detail > div.columns > div.main > section[data-plugin-config] + plugins.detail.section`；`npm run check` 通过（990 项测试 977 通过／13 跳过／0 失败），构建 `lib/client.js` 1964869 字符并包含新选择器。

**遗留**：未在真实宿主浏览器中重新打开终端设置页做截图核对。

### 2026-12-27 · 快捷输入的模型下拉改为在输入卡下方展开

**背景**：0.4.0 官方模型菜单默认用 CSS anchor 向上展开；工作台快捷输入位于页面上方，菜单打开后盖住输入卡文本区。

**决策**：在 `useComposerDropdown` 识别官方 `data-model-menu` 后，改为固定定位在模型按钮下方，水平跟随模型按钮并限制在工作台可见区域；覆盖宿主 `position-area`/margin 与 max-height，仍保留 `MutationObserver`/滚动/缩放重算，避免再次被锚点定位推回上方。

**证据**：`src/client/NativeComposer.tsx` 新增 `composerModelMenuBounds` 与模型菜单定位分支；`test/native-composer.test.ts` 增加模型按钮下方定位断言；`npm run check` 通过（989 项测试 976 通过／13 跳过／0 失败），构建 `lib/client.js` 1963788 字符；新包 `dsh-workbase-1.7.1-0147c4e6.tgz` 已安装到 preview 并重启（端口 3210）。

**遗留**：未在真实宿主浏览器中打开菜单核对实际位置、二级面板与窄窗口滚动边界。

### 2026-12-27 · 修复代码审查确认的绑定写盘、文件树清理、偏好返回值与诊断缓存问题

**背景**：审查 `00d08e2` 到未提交工作区的改动后确认 5 个问题：绑定冲突/待导入状态下 `ensureBindings` 每次快照都递增 revision 并写盘；首次升级且文件树增强默认关闭时会接管并关闭用户手动开启的官方隐藏项；偏好写入已提交但刷新失败时 `mutatePreferences` 返回 `false`；较旧偏好请求失败会清空较新请求的乐观状态；诊断缓存缺少重命名、删除会话、搬移会话与绑定对齐的失效。

**决策**：1）`ensureBindings` 在 `reconcile` 后用 `isDeepStrictEqual` 确认实际变化才递增 revision 并写盘，写入后失效诊断缓存。2）`loadOwnedRoots` 首次缺少所有权标记时只建立空标记，不再收编官方已有的 `showHidden=true` 根；只记录插件实际点击开启过的根。3）`mutatePreferences` 在写入已提交时返回 `committed`，刷新失败保留顶部横幅并保留乐观状态直到下次成功刷新；仅当最新代次且无在途请求时清理乐观状态。4）`renameProject`、`renameSession`、`confirmRebind`、`moveSession`、`deleteSession` 补充 `invalidateDiagnosis()`。

**证据**：`src/server/service.ts`、`src/client/Workbase.tsx`、`src/client/sidebar-files.ts`；`test/rebind.test.ts` 增加冲突状态重复快照 revision 不变断言，`test/diagnostics.test.ts` 增加重命名/删除/绑定对齐失效诊断缓存断言，`test/ui-home.test.ts` 增加写入提交后刷新失败返回 `true` 与较旧失败保留较新乐观状态断言，`test/sidebar-files.test.ts` 改为首次无标记时保留用户手动 showHidden。`npm run check` 通过（989 项测试 976 通过／13 跳过／0 失败），构建 `lib/client.js` 1963064 字符。

**遗留**：未在真实宿主浏览器中复验首次升级文件树偏好保留、偏好刷新失败网络中断场景及诊断面板过期时间；新包 `dsh-workbase-1.7.1-aa0dc6f4.tgz` 已安装到 preview 并重启（端口 3210）。

### 2026-12-27 · 收窄统一设置里的辅助模型下拉

**背景**：统一设置弹窗铺开后，宿主辅助模型行按 `1fr / 1.55fr / 8.5rem` 分列，模型下拉随抽屉宽度被拉到约 500px，明显宽于其他 240px 设置控件。

**决策**：在宿主设置外壳的 `@container (min-width:500px)` 内把辅助模型行改为 `minmax(0,1fr) minmax(0,min(320px,40%)) minmax(0,8.5rem)`；窄容器继续沿用宿主 `<500px` 的换行两列布局，不覆盖宿主响应式规则。

**证据**：`src/client/styles.css`、`test/settings-render.test.ts`；`npm run check` 通过（987 项测试 974 通过／13 跳过／0 失败），`lib/client.js` 双构建 1963340 字符、SHA-256 `2B05B56929B9EF02569310516505DA5613796F573E545E1296D3A1DA5B969E05` 一致。新包 `dsh-workbase-1.7.1-1c5e57c7.tgz` 已装入 preview 并重启。

**遗留**：未在真实浏览器里逐宽度核对辅助模型行与宿主 `<500px` 布局的切换。

### 2026-12-27 · 移除诊断失败详情区并确认空会话仍被桌面端占用

**背景**：诊断修复失败时面板顶部展开的「失败详情」区域与 Toast 回执重复；预览里 `session-657bec5f`、`session-fec16872` 两个空会话仍报「会话正被其他窗口或进程占用」。

**决策**：1）删除 `DiagnosticsPanel` 的失败详情 `<details>`、对应 `feedback` 状态、i18n 词条与原型死样式，失败汇总继续只走 Toast 与「重试失败项」。2）排查确认锁并非来自 preview 进程：停止 preview 后，两个会话目录对应的 Windows 命名信号量 `Local\dsh-session-lock-<sha256>` 仍不可获取；正在运行的桌面端进程（`--profile desktop`）本地存储里 `dsh.sessions.current` 正是 `session-fec16872`，`session-657bec5f` 是其上一个仍驻留内存的当前会话。跨进程写锁由宿主设计保证，插件不能也不应绕过，需关闭占用会话或退出桌面端后再删除。

**证据**：`src/client/DiagnosticsPanel.tsx`、`src/client/i18n-en.ts`、`docs/ui/ui-directions.html`、`docs/UI-DESIGN.md`、`test/diagnostic-panel.test.ts`；`npm run check` 通过（987 项测试 974 通过／13 跳过／0 失败），`lib/client.js` 双构建 1962503 字符、SHA-256 `F80CEC3FA1127D3884B8E214CDA7E79DC0E48ADEB6E29C1FAE951A4CB20BCEBE` 一致。新包 `dsh-workbase-1.7.1-82b982f4.tgz` 已装入 preview 并重启。经用户同意关闭桌面端进程后，两个命名信号量均消失；通过 preview RPC 删除 `session-657bec5f` 成功；`session-fec16872` 所在项目已归档，临时恢复归档→删除成功→重新归档，`diagnose` 仅剩另一归档项目内的 `session-1a61cfbc`。

**遗留**：归档项目内的空会话仍按业务只读规则不可在界面直接删除；桌面端再次打开后若恢复这两个会话的本地记忆，需要其自身清理。

### 2026-12-27 · 修复快捷输入下拉定位与关闭、辅助模型布局和连接失败提示

**背景**：预览中出现四个界面问题：1）宿主 0.4.0 模型菜单位置错位；2）`+` 号快捷菜单打开后点击输入卡内其他位置不关闭；3）统一设置弹窗里辅助模型行控件样式错乱；4）宿主连接失败时界面直接显示 `Failed to fetch` 红字。

**决策**：1）`useComposerDropdown` 发现菜单带 `data-model-menu` 时不再写入 inline `top`/`max-height`，保留宿主 CSS anchor 定位，其余菜单仍按面板剩余空间收缩。2）官方 `MenuView` 只在点击 `[data-composer-card]` 之外时关闭，工作台快捷菜单补 document capture 阶段 `pointerdown` 监听：目标不在菜单弹层与触发按钮内即调用 `sessionOf().dismiss()`（旧宿主回退 `arbitrate('escape', false)`）。3）辅助模型行是宿主三列网格，控件应跟随列宽；在 `@supports selector(:has(*))` 宿主设置外壳内覆盖为 `width:100%`，用 `[data-auxiliary-slot]` 匹配，并为共享默认行（无该属性）以 `div:has(> span + span > button[aria-haspopup="menu"])` 结构兜底。4）`api.ts` 把 `Failed to fetch`/`fetch failed`/`Load failed`/`ECONNREFUSED` 等网络失败统一映射为 `CONNECTION_FAILED` 并导出 `isConnectionError`；`Workbase` 初始加载与 `Settings` 保存遇到连接失败时改用 toast（带「重试」动作，按消息去重），不再写入页面错误区；中英文词典同步。

**证据**：`src/client/{NativeComposer.tsx,api.ts,Workbase.tsx,Settings.tsx,styles.css,i18n-en.ts}`、`test/{api-request,settings-render}.test.ts`。本机 `npm run check` 通过：`tsc --noEmit` 0 错误，987 项测试 974 通过／13 跳过／0 失败；`lib/client.js` 连续两次 1963209 字符、SHA-256 `9EC79E5BE4C1E5A3ACA4F0C56C8FDEB1AC929F18D893DAFFAA575EA0293F4704`（幂等）。新包 `dsh-workbase-1.7.1-e2b5f140.tgz` 已装入 preview 并重启（`--port 3210`）。

**遗留**：未在真实浏览器里逐项复现四个界面手势（模型菜单定位依赖宿主 anchor CSS，辅助模型行结构依赖 0.4.0-rc.1 DOM）；连接失败 toast 只在单元测试层验证映射，未实际停宿主验证。

### 2026-12-27 · 修复已加载空会话驱逐后无法删除的写句柄竞态

**背景**：预览中两个空会话在诊断空会话清理时失败，RPC 返回 `session "..." is already owned by an active write handle`。两者都曾在预览中被加载，SessionStore 持有写入句柄；驱逐时 `session/disposed` 监听器异步执行 `writer.close()`，插件仅等待 `p.flush()`（flushAll 不等待 closeCompletion），随即 `workspaceRegistry.deleteSession → reserveDeletion.claimWrite` 看到仍在关闭的 writer，报占用。

**决策**：驱逐已加载会话并 flush 后，通过持久层只读 `open(id, 'read')` 等待 `closeCompletion` 完成再关闭只读句柄，随后才调用官方删除；若仍由其他窗口/进程持有锁，将 `SessionAlreadyOwnedError` 映射为「会话正被其他窗口或进程占用，请关闭该会话后重试」。同步补充驱逐等待与友好错误测试。

**证据**：`src/server/session-maintenance.ts`、`src/server/host-contract.ts`、`test/session-maintenance.test.ts`；`npm run check` 通过：`tsc --noEmit` 0 错误，986 项测试 973 通过／13 跳过／0 失败。新包 `dsh-workbase-1.7.1-828c6be5.tgz` 已装入 preview 并重启。

**遗留**：未在真实 UI 里复现「打开两个空会话后删除」的完整手势；跨进程占用场景依赖宿主锁文件/信号量，桌面端同时打开同一会话时仍需关闭后重试。

### 2026-12-27 · 修正不兼容插件的服务端未加载提示

**背景**：插件与宿主新版本不兼容、服务端未加载时，工作台只剩 404，原提示统一写「工作台服务端未加载，请重启 DeepSeek Harness 后重试」，让用户反复重启却无法解决问题；实际应先查看插件管理页的版本兼容状态并更新插件。

**决策**：1）服务端 RPC 404 时向宿主 `remote.pluginManager.listBundles({ names: ['dsh-workbase'] })` 查询本插件条目：`incompatible-version` 提示版本不兼容并指导到插件管理页查看/更新插件后重启；`unsupported-platform` 提示平台不支持；其他明确错误码提示服务端加载失败并查看错误详情；查询不可用或非明确错误时回退到包含「重启 + 检查兼容性」的通用说明。2）错误识别改为按 `message` 字段鸭子判断，避免跨 realm 的 `Error` 无法命中；诊断结果按页面生命周期缓存。3）空态文案改为「无法读取项目」，不再与上方横幅重复「请重试」。同步中英文词典。

**证据**：`src/client/{api.ts,entry.tsx,Workbase.tsx,i18n-en.ts}`；`test/api-request.test.ts` 增加诊断回调与回退测试，`test/client-entry.test.ts` 增加 404 查询插件管理并返回版本不兼容提示的集成测试。本机 `npm run check` 通过：`tsc --noEmit` 0 错误，`npm test` 984 项中 971 通过／13 跳过／0 失败；`lib/client.js` 连续两次 1961129 字符、SHA-256 `9C21C3C1F86961A90C912B57A9AB026990E510984E1DBF86DABB39D9E42BEF16`（幂等）。

**遗留**：未在真实 0.4.0-rc.1 宿主里用被兼容性预检拒绝的旧插件包复现该界面；宿主未暴露插件状态时仍只能显示通用说明。

### 2026-12-27 · 完成宿主 0.4.0-rc.1 的 P1/P2 适配

**背景**：P0 修复后仍有 P1/P2 风险：Cordis 4.3.0 与缺失的直接 host devDeps 未同步、旧点号服务键、Forge 0.4.0 `forgePanel.requestWorktree` 只接受 session 会丢弃基准分支、MCP 导入新增来源被误标为 Claude Code、维护模块仍依赖私有字段、插件更新观察器未跟踪 `hidden`/`aria-busy`、TTS `failed.message` 未声明。

**决策**：1）补齐 `@deepseek-ai/cordis-plugin-loader` 及全部直接导入的 host 包 devDeps；`host-sync` 在宿主版本变化时从 `@deepseek-ai/dsh@<target>` 依赖读取 Cordis/loader 范围并同步，查询失败仅告警；服务键迁到 `remote:pluginManager`／`remote:forgePanel`／`remote:worktreeUi`；`system-prompt/change` 通知包 try/catch，避免 Cordis 4.3 `ctx.emit` 聚合错误打断已落盘档案操作。2）Forge 优先 `worktreeUi.requestWorktree(sessionId, from, null)`，旧宿主回退 `forgePanel.requestWorktree(sessionId, from)`，可用性探测同时认两者。3）MCP 导入来源联合扩展为 codex/claude-code/kimi-code/zcode/antigravity 并提供标签映射。4）维护官方删除路径检查 `sessionPersistence.capabilities().delete`，根会话缺失时改用公开 `stat` 而非工作区私有 `headers`。5）插件更新观察器监听 `disabled`／`hidden`／`aria-busy`；TTS provider 可用性补充 `failed.message` 结构。

**证据**：`tools/host-sync.mjs`、`package.json`、`src/client/{entry,api,McpPanel,PluginUpdate}.tsx`、`src/server/{index,session-maintenance,host-contract,speech-official}.ts`、`src/shared/mcp.ts`；新增测试 `test/client-entry.test.ts`（worktreeUi 优先与 forgePanel 回退）、`test/mcp-render.test.ts`（新来源标签）、`test/session-maintenance.test.ts`（capabilities.delete=false 拒绝）、`test/speech-official.test.ts`（failed.message 降级）。`npm run check` 通过：`tsc --noEmit` 0 错误，`npm test` 982 项中 969 通过／13 跳过／0 失败；`lib/client.js` 连续两次 1957969 字符、SHA-256 `2DFC531DF2729C90003E2FD0E96B3B1B6BFB4470E70F2F518B90A8B9184C72CB`（幂等）。

**遗留**：未在真实 0.4.0-rc.1 桌面端验证插件管理双栏页、侧栏文件树拖拽、模型菜单/辅助模型与终端/语音；`host:check` 与 `npm run matrix` 未重跑；`host-sync` 读取 npm 元数据依赖网络，离线时仅告警保留旧声明。

### 2026-12-27 · 适配宿主 0.4.0-rc.1 的 P0 阻断项

**背景**：宿主 `dsh-v0.4.0-rc.1` 移除 `Workspace.path`/`status()`、工作区记录 v3 不再存 `path`、`sessionController.page()`、实验性搜索隔离组中的 `optional-session-query-sqlite` 与维护模块依赖的 `sessionPaths` 等内部字段；当前插件在 rc.1 上会快照失败、会话读取报错、正文搜索为空、永久删除/残留清理不可用、会话搬移返回 `no-target`。

**决策**：1）工作区目录与可用性统一经 `workspaceRegistry.environments` 解析，旧宿主回退 `path`/`status()`；`workspaces()`/`register()`/扩展项目投影/残留扫描/项目右栏候选按环境资源目录匹配，新增 `HostPort.workspaceDirectories` 供领回会话使用。2）会话历史优先 `sessionController.events()`，旧 `page()` 作为兼容回退。3）正文搜索优先宿主 `ctx.sessionSearch`（`fields: ['prompt','response']`、可见会话白名单），旧宿主保留实验套件隔离组回退；新架构缺失/停用不提示实验套件依赖。4）永久删除优先 `workspaceRegistry.deleteSession`，删除前仍由工作台完成全集合授权、冷态与身份复核，删除后清理投影缓存并广播；旧宿主保留私有 JSONL 适配，官方路径不再包在 `enqueueOperation` 内避免死锁。5）会话搬移在 0.4.0 按“先释放源工作区再挂目标”执行，目标目录取默认环境主目录，不再向新宿主记录预埋 `sessionIds`。6）依赖同步到 `0.4.0-rc.1` 与 Cordis `~4.3.0`，服务端连接类型显式使用 `HostConnectionHandle`。

**证据**：`src/server/{host-contract,host,service,extensions,workspace-residue,session-search,session-maintenance,session-relocate,tools,index}.ts`、`src/client/project-sidebar.ts`、`test/{host-features,session-search,session-maintenance,session-relocate,workspace-residue,skills-audit}.test.ts`。本机 `npm run check` 通过：`tsc --noEmit` 0 错误，`npm test` 980 项中 967 通过／13 跳过／0 失败；`npm run build` 连续两次 `lib/client.js` 均 1957579 字符、SHA-256 `FD3C62F2FFEC6D81D1DEE205160A2398A39A1951FF4F43B62ED1D8C4C029B3A1`（幂等）。兼容声明、devDeps、`tools/host-matrix.json` 与 README／AGENTS／HOST-COMPATIBILITY 当前版本字符串已由 `host-sync` 同步到 `0.4.0-rc.1`。

**遗留**：审查报告中的 P1/P2 尚未处理（`connection.fetch` 类型冲突已修但 Cordis/缺失 devDeps 仍需补全、Forge `worktreeUi.requestWorktree` 基准分支、MCP 导入新增来源标签、插件管理/侧栏文件树/模型目录等真实界面回归）；未在真实 0.4.0-rc.1 桌面端验收项目/会话/删除/迁移，未重跑 `host:check` 与 `npm run matrix`；`tools/host-sync.mjs` 目前只同步 `@deepseek-ai/dsh-*`，不会同步 Cordis 版本，需在 P1 补齐。

### 2026-12-25 · 优化页面跳转与页签切换性能

**背景**：用户反馈页面跳转、tab 切换明显偏慢。排查发现每次跳转／视图偏好切换触发「1 次偏好写入 + 2 次全量快照」，而每次快照都在请求路径里同步跑完整诊断（重复列会话、重复读持久层头部、逐会话活动检测、残留目录扫描）；切换工作台面板会卸载重挂并重新等快照；技能统计卡轮询每次强制全量扫描；连接器面板每 1.5 秒轮询；详情页滚动和待办草稿每次事件同步写 localStorage。

**决策**：1）服务端 `snapshot` 复用 30 秒 TTL 内的诊断结果，显式 `diagnose` 立即重算并写回缓存，绑定／项目／迁移／修复操作主动失效；诊断内部把已解析的持久层头部和活动检测缓存传给残留扫描，去掉重复 `persistence.list()` 与同会话重复活动检测。2）`snapshot` 用 `ensureBindings` 替代 `change(() => undefined)`，读路径不再克隆整份状态做深比较；返回值仍保留 `structuredClone` 以保证调用方隔离。3）入口层继续在 `preferences`／`settings` 后刷新导航，但 `Workbase` 写入后直接复用刚取回的快照（按 revision 判断），避免第二次全量请求。4）`Workbase` 对 `preferences` 做本地乐观覆盖与串行后台写入，不再占用全局 `busy`；导航与筛选／布局／分组切换即时生效，失败回滚并走既有 Toast／横幅语义。5）快照与面板快照按连接缓存（`WeakMap`），切回工作台先渲染最近快照再后台刷新。6）技能摘要新增 `cached` 选项，统计卡传入后 30 秒或失效时重扫；技能面板打开只读快照，超过 30 秒才后台补扫；默认来源由上层快照传入，不再单独发全量快照；连接器轮询降到 5 秒；统计卡订阅重读在同轮事件内合并。7）`UiMemory` 保持显式 `save()` 同步写入契约，只在详情滚动／草稿输入与搜索输入调用点做 150ms／200ms 合并，详情卸载与页面隐藏时补写。

**证据**：`src/server/service.ts`（`diagnosisCache`、`cachedDiagnostics`、`invalidateDiagnosis`、`snapshot`／`diagnose` 只读路径）、`src/server/diagnostics.ts`、`src/server/workspace-residue.ts`、`src/server/skills.ts`（`summaryScannedAt`／`summaryStale`）、`src/client/api.ts`（`cachedSnapshot`／`rememberSnapshot`）、`src/client/Workbase.tsx`（`mergePreferences`／`mutatePreferences`／`refreshAfterWrite`）、`src/client/entry.tsx`、`src/client/Detail.tsx`、`src/client/Search.tsx`、`src/client/SkillsPanel.tsx`、`src/client/McpPanel.tsx`、`src/client/extension-summary.ts`；新增测试覆盖诊断 TTL 复用、技能摘要缓存、项目跳转乐观切换（`test/diagnostics.test.ts`、`test/skills-registry.test.ts`、`test/ui-home.test.ts`）。本机 `npm run typecheck` 通过；`npm test` 974 项中 960 通过／13 跳过／1 失败（`test/skills-audit.test.ts` 的 C04 为 Node 24.22.1 Windows 硬链接冲突返回 `EISDIR` 而非 `EEXIST` 的既有环境差异，与本次改动无关）；`node build.mjs` 连续两次 `lib/client.js` 均 1957463 字节、SHA-256 `79590EF8659C225DBE2C3819C7E5CF3F3EE5D51BAB6E44BE58DA36206495D0E7`（幂等）。

**遗留**：`host-sync` 仍受本机 `dsh --version` 为 `0.3.0-rc.5` 的依赖解析影响，本轮直接运行 `node build.mjs`、`npm run typecheck`、`npm test`；浏览器视觉与真实宿主内的跳转／切换耗时尚未实机测量；`SkillsManager` 的 `handle('summary')` 默认仍立即重扫以保留既有语义，只有客户端统计卡使用 `cached` 选项。

### 2026-12-25 · 保留数据项目目录不进入未关联目录残留清理

**背景**：新增恢复原项目能力后，项目移除或外部脱离期间其目录不再出现在宿主工作区登记中，会被「未关联目录残留」扫描归组；若用户清理残留会删除恢复所需的历史会话日志，与新功能目标冲突。

**决策**：在 `collectDiagnostics` 中把「未退休且当前不在宿主工作区列表」的绑定目录（包括 `removed=true` 的工作台移除绑定与外部脱离绑定）视为保留数据目录，跳过对应的未关联目录残留分组，不生成残留问题、也不参与一键清理；其它残留目录、已退休旧绑定目录仍按原规则检测和清理。空会话、列表缓存与孤儿子代理诊断仍保持既有行为（现有测试明确允许外部脱离项目的空会话清理），本轮不扩大保护范围。

**证据**：`src/server/service.ts` 的 `collectDiagnostics` 新增 `retainedBindings`／`retainedPaths` 与 `retainedPath` 过滤；`test/workspace-residue.test.ts` 新增「已移除或外部脱离但保留数据的项目目录不作为未关联目录残留清理候选」用例；`docs/PRD.md` 同步。`npm run typecheck` 通过；`npm test` 971 项中 958 通过／13 跳过／0 失败；`node build.mjs` 通过且双构建幂等（`lib/client.js` 1954141 字符，SHA-256 `C0B82E44E97FAB39F32E86083758E01C67D470B6E15CB7302900E71FFA27D901`）。

**遗留**：空会话、列表缓存与孤儿子代理清理仍可能删除保留数据项目目录中的对应会话，如需完全保护可后续扩展或增加「保留项目」标记；真实宿主中的残留扫描与恢复流程尚未实机验收；`npm run build`／`npm run check` 仍受 `host-sync` 的 rc.5 依赖解析失败影响。

### 2026-12-25 · 恢复原项目时保留数据并重新关联历史会话

**背景**：用户反馈项目在 DSH 工作区移除后重新添加，待办、会话等数据看起来被移除；确认范围同时覆盖 DSH 侧栏移除与工作台移除，补全「恢复原项目」链路。

**决策**：保留现有显式选择（恢复原项目／作为新项目），不改为按路径静默合并。恢复原项目时清除 `removed` 标记、更新绑定 workspaceId，保留 projectId 对应的待办、项目标记、规则引用、归档状态与详情偏好；按会话 cwd 重新挂回同目录历史会话（已有新会话时也补齐缺失会话），并同步会话归属、迁移回执、会话创建回执与待删除回执的工作区 ID。冲突提示新增可保留的待办数与同目录会话数。作为新项目仍保持空项目语义，不带入旧项目数据。

**证据**：`src/server/service.ts` 的 `adoptSessions(workspace, force)`、`resolveBinding` 恢复分支与 `snapshot` 冲突统计；`src/server/migration-ownership.ts` 的 `rebindMigrationState` 扩展回执重绑；`src/shared/model.ts` 的 `BindingConflict` 增加 `todos`／`sessions`；`src/client/Workbase.tsx` 冲突横幅说明与 `src/client/i18n-en.ts` 词条；`test/rebind.test.ts` 新增「外部重新注册同目录后恢复原项目」「工作台移除项目后宿主重新注册恢复原项目」用例。`npm run typecheck` 通过；`npm test` 970 项中 957 通过／13 跳过／0 失败；`node build.mjs` 通过且双构建幂等（`lib/client.js` 1954141 字符，SHA-256 `C0B82E44E97FAB39F32E86083758E01C67D470B6E15CB7302900E71FFA27D901`）。

**遗留**：`npm run build`／`npm run check` 仍受 `host-sync` 的 rc.5 依赖解析失败影响，本轮直接执行 `node build.mjs`、`npm run typecheck`、`npm test`；浏览器视觉与真实宿主移除／重加流程尚未实机验收。选择「作为新项目」时旧项目数据仍保留在存储中但界面不显示，未新增回收站／手动恢复入口。

### 2026-12-25 · 诊断批量操作收进列表标题栏并支持一键清理

**背景**：用户截图反馈页头「清理目录残留（1）」位置孤立，位于说明之前，而同类批量操作「删除全部空会话」在右侧列表标题栏；确认设计稿后又要求「全部异常」下不用下拉，一个按钮完成全部操作。

**决策**：移除独立工具栏，批量修复入口统一进入列表标题栏右侧并按当前分类显示；分类说明移到标题栏下方并随当前分类显示或隐藏。全部异常下多类可执行时合并为「一键清理（数量）」，一次合并确认弹窗列出各分类数量与后果，确认后按分类依次调用现有修复批次并汇总 Toast；单分类或仅一类可执行时仍直接显示该分类按钮。任一分类缺少修复能力时组合按钮禁用并复用底层能力提示，单分类按钮保留原禁用提示。各分类确认文案、分批上限、逐项复查与失败重试逻辑不变。

**证据**：`src/client/DiagnosticsPanel.tsx` 的 `buildActions`／`renderHeader`、合并确认弹窗与 `repair(batches)` 跨分类汇总及重试；`docs/ui/ui-directions.html` 新增 `.diagnostic-list-header`／`.diagnostic-list-bar`／`.diagnostic-list-actions`／`.diagnostic-list-note`／`.diagnostic-confirm-groups` 并移除 `.diagnostic-toolbar`，`node build.mjs` 重新生成 `prototype.css`；`src/client/i18n-en.ts` 补充组合按钮与确认文案英文词条；`test/diagnostic-panel.test.ts` 更新标题栏断言并新增「全部异常合并为一键清理」与「一键清理一次确认按分类依次执行、失败项跨分类重试」用例；`test/prototype-css.test.ts` 新增标题栏与说明样式不变量；`docs/UI-DESIGN.md`、`docs/PRD.md` 同步。`npm run typecheck` 通过；`npm test` 968 项中 955 通过／13 跳过／0 失败；`node build.mjs` 构建通过。

**遗留**：`npm run build`／`npm run check` 的 prebuild／precheck 会触发 `host-sync`，本机 `dsh --version` 为 `0.3.0-rc.5`，自动对齐依赖时 npm 报 ERESOLVE 并回滚 `package.json`／`package-lock.json`，因此本轮直接执行 `node build.mjs`、`npm run typecheck`、`npm test`，未完成宿主兼容同步；浏览器视觉与真实宿主交互尚未验收。正式原型仅同步 CSS 规则，演示数据未扩展残留／缓存／孤儿批量场景；设计稿 `docs/ui/diagnostics-actions-draft.html` 已删除。

### 2026-12-22 · 固定终端字体菜单高度

**背景**：终端设置字体下拉菜单被本机字体列表撑满整屏；`styles.css` 已写固定高度与 320px 上限，但宿主 `Menu` 的 portal／scrollable 单类规则（`height:fit-content`、整屏 `max-height`）加载顺序靠后时覆盖了工作台声明。

**决策**：终端菜单的宽度、320px 高度上限与内部滚动声明改为带 `!important` 的工作台覆盖，高度按 `min(320px, calc(100dvh - 24px))` 固定并受低高度窗口约束；Shell 与配色菜单保持 `height:auto` 自适应，内部 `[role=presentation]` 承担滚动，字体菜单继续预留滚动条槽。未改动官方 `Menu` 组件或修改宿主样式。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、966 项测试 953 通过／13 跳过／0 失败、构建通过）；`lib/client.js` 1946834 字节、SHA-256 `CA9B07E6CE673CB7085A1D4B8B27E7552A20976637B142482EEEC6262AAC4BE5`；`test/prototype-css.test.ts` 新增字体菜单固定高度、视口上限与内部滚动断言。

**遗留**：真实宿主中的字体菜单高度观感尚未实机验收。已执行 `npm run pack` 生成 `dsh-workbase-1.7.1-1f628309.tgz` 并安装到 preview，重启 `34720` 端口预览服务。

### 2026-12-22 · 会话页待办列表面板关闭动画

**背景**：会话页项目待办面板只在挂载时播放进入动画，收起时立即卸载节点并释放末端预留，视觉上突然消失。

**决策**：`SessionTodoDock` 增加退出状态，关闭时保留面板与 `--dsh-chat-end-reserve` 180ms，面板携带 `data-closing` 播放 `wb-session-todos-out` 位移淡出动画，结束后再卸载节点并释放预留；重开时切回进入动画，系统减少动态效果时跳过延迟与动画。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、965 项测试 952 通过／13 跳过／0 失败、构建通过）；`lib/client.js` 1946345 字节、SHA-256 `F583562212538E77279504FE156C3C6D11D0D088FF8D5A31A4C2ED1DC535036F`；补充关闭动画 CSS 与 180ms 延迟断言。

**遗留**：真实宿主中的动画观感与侧边栏联动时机尚未实机验收。已执行 `npm run pack` 生成 `dsh-workbase-1.7.1-50089572.tgz` 并安装到 preview，重启 `34720` 端口预览服务。

### 2026-12-22 · 关闭文件树增强回退自动开启的隐藏项

**背景**：文件树增强通过官方眼睛按钮打开 `showHidden` 并写入官方工作区偏好；关闭开关只卸载监听，官方偏好仍保持开启，导致开关关闭时仍显示隐藏文件和文件夹。

**决策**：新增工作台所有权存储键 `dsh.workbase.sidebar-files.owned.v1`，只记录工作台通过眼睛按钮开启过的工作区根；关闭组件时安装清理观察器，对已挂载或后续出现的工作区根通过官方眼睛按钮关闭 `showHidden`，搜索栏收起时短暂展开后恢复；首次升级没有所有权标记时把官方已存 `showHidden=true` 的根接管为旧版本遗留并回退一次。关闭期间用户之后手动开启的官方偏好不纳入所有权。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、965 项测试 952 通过／13 跳过／0 失败、构建通过）；`lib/client.js` 1945275 字节、SHA-256 `C2786498AD4D8F79AABF8D05651E54CD757E3F312BB6C98B545B0A41E42846BC`；新增 sidebar-files 用例覆盖旧版本遗留回退、开启记录所有权、关闭恢复界面与保留手动偏好。

**遗留**：真实宿主中关闭开关后的眼睛/搜索栏交互尚未实机复验。已执行 `npm run pack` 生成 `dsh-workbase-1.7.1-ac5c3a4c.tgz` 并安装到 preview，重启 `34720` 端口预览服务。

### 2026-12-22 · 宿主兼容声明自动同步

**背景**：宿主桌面端升级后，兼容声明、`@deepseek-ai/dsh-*` devDeps、锁文件与声明文档需要人工逐次同步，容易遗漏。

**决策**：新增 `tools/host-sync.mjs`，通过 `dsh --version`（或环境变量 `DSH_HOST_VERSION`、参数 `--version`）检测已安装宿主版本；与当前声明不同时更新 `package.json` 的 `dsh.compatibility.dsh` 与全部 `@deepseek-ai/dsh-*` devDeps，执行 `npm install` 同步 `package-lock.json` 与 `node_modules`（安装失败回滚清单），并更新 `tools/host-matrix.json`、`README.md`、`AGENTS.md` 及兼容文档当前版本声明；未安装 `dsh` 时静默跳过。`prebuild`、`precheck` 自动调用 `--quiet` 版本，`npm run host:sync` 可手动运行；历史核对段落与开发日志仍由人工复核，不自动改写。

**证据**：当前环境 `node tools/host-sync.mjs` 输出「宿主兼容声明已是最新：0.3.0-rc.4」；`--dry-run --version 0.3.0-rc.5` 正确列出兼容声明与 15 个 devDeps 的变更计划且不写文件；`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、964 项测试 951 通过／13 跳过／0 失败、构建通过）。

**遗留**：本机未实际触发跨越宿主版本的真实同步，`npm install` 与回滚分支尚未在真实版本升级中验证；`docs/HOST-COMPATIBILITY.md` 的验证记录和开发日志目前仍需人工复核。

### 2026-12-22 · 修复顶栏搜索与右侧边栏布局及会话待办联动

**背景**：项目详情打开宿主右侧边栏后面板收窄，顶栏搜索用固定左右预留宽度绝对定位，与同步状态和操作按钮重叠；会话页待办面板与宿主右侧边栏可同时展开，挤压会话主列。

**决策**：顶栏搜索改回 flex 弹性分配剩余宽度，达到 720px 上限后由自身 auto 外边距居中，移除按固定宽度绝对居中的媒体规则；会话待办监听官方 `[data-sidebar-right-open]`（按当前会话且排除 `hidden` 外层）并在右侧边栏展开期间收起待办，关闭时仅在待办应保持展开时恢复并刷新，原本关闭时不做处理；侧边栏展开期间手动切换待办仍按手动状态生效。同步更新视觉真源、UI 规范与 PRD。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、964 项测试 951 通过／13 跳过／0 失败、构建通过）；`lib/client.js` 1942671 字节、SHA-256 `866F66D6B846C133E3B07FD4213F1F9D1F4653D88B01A9DAFFA14764D64811C5`，`dist/index.js` 仍为 `49A75F510D52B47B97F506D14B1F9B0AA31F12E4A5C7240ED54E10005C1DAF64`；新增 CSS 不变量与 linkedom 右侧边栏选择器用例。

**遗留**：真实宿主中的 header 几何、拖拽/侧栏手势联动与视觉外观尚未实机验收；最新构建尚未打包安装到 preview。

### 2026-12-22 · 兼容版本声明与依赖对齐 0.3.0-rc.4

**背景**：当前桌面宿主为 `0.3.0-rc.4`，工作台兼容声明、devDeps 与相关文档仍停留在 `0.3.0-rc.3`。

**决策**：将 `package.json` 的 `dsh.compatibility.dsh` 与全部 `@deepseek-ai/dsh-*` devDeps 升到 `0.3.0-rc.4`，Cordis peer/devDeps 升到 `~4.2.1`；重新生成 `package-lock.json`，同步 `tools/host-matrix.json`、`README.md`、`AGENTS.md` 与 `docs/HOST-COMPATIBILITY.md`，未改变运行时代码。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、963 项测试 950 通过／13 跳过／0 失败、构建通过）；`lib/client.js` 1942413 字节、SHA-256 `12FAD2CB0493545774EFEEBF2E94DF37FAC2105A1C2DB6A4891FD3500A350781`，`dist/index.js` SHA-256 `49A75F510D52B47B97F506D14B1F9B0AA31F12E4A5C7240ED54E10005C1DAF64`，与升级前产物一致。

**遗留**：未重跑 `host:check` 与 `npm run matrix`，未做 rc.3→rc.4 全量源码 diff 与真实宿主界面验收；当前源码、README 与文档改动尚未提交或重新打包。

### 2026-12-21 · 新增文件树增强组件

**背景**：用户要求在官方侧栏打开工作区文件后，文件目录显示隐藏文件和文件夹，并支持把文件与文件夹拖到会话输入框。

**决策**：
1. 在「其他组件 → 通用组件」新增默认关闭的 `workspaceFilesEnhanced` 开关（设置页、服务端偏好与命令表同步），保存后由客户端入口安装／卸载 `src/client/sidebar-files.ts`。
2. 隐藏项不复制目录树：官方 `dsh-client-ui-sidebar-files` 没有公开偏好写接口，按官方存储键 `dsh.sidebar-files.workspace-search.v1` 判断已存偏好；未开启时自动点击官方眼睛按钮经其自身 store 持久化，文件页搜索栏收起时临时打开再恢复，官方插件缺失或锚点变化时静默不生效。
3. 拖拽：文件／目录行设置 `draggable`，`dragstart` 写工作台自定义 MIME 与官方 `@file` 提及文本；仅官方会话输入卡接受，按实际投放会话经 `sessions.scope` 和公开 `SessionInput.addReferences` 插入引用芯片，不伪造宿主文件路径，不转成上传；工作台快捷输入卡保留原生纯文本投放，提交中或拒绝时通过官方 notice 提示。
4. 同步原型真源、英文词典、设置页说明、PRD、UI 规范与 HOST-COMPATIBILITY；测试补充 `test/sidebar-files.test.ts`、`test/store.test.ts` 与 `test/settings-render.test.ts`。

**证据**：`npm run check` 通过（secret-scan 0 命中、`tsc --noEmit` 通过、963 项测试 950 通过／13 跳过／0 失败、构建通过）；两次 `node build.mjs` 后 `lib/client.js` 均为 1942413 字节、SHA-256 `12FAD2CB0493545774EFEEBF2E94DF37FAC2105A1C2DB6A4891FD3500A350781`（幂等）；`dist/index.js` SHA-256 `49A75F510D52B47B97F506D14B1F9B0AA31F12E4A5C7240ED54E10005C1DAF64`、`src/client/prototype.css` SHA-256 `DCAF0BEEA5FD70F15593072355D2C9C02CC6E1BA0DFD2B85945B30297DF4E855`。相关测试见 `test/sidebar-files.test.ts`（5 项，使用 linkedom 模拟官方 DOM 锚点、存储与事件；入口接线测试覆盖安装／投放／卸载）。

**遗留**：未在真实 preview 宿主浏览器验证隐藏项展示、拖拽手势与引用芯片；官方侧栏文件树 DOM 锚点与存储键按 `0.3.0-rc.4` 实际宿主源码核对，宿主升级需按 HOST-COMPATIBILITY 复核；未提交。已执行 `npm run pack` 生成 `dsh-workbase-1.7.1-376207db.tgz` 并安装到 profile `preview`（安装后 `dist/index.js` 与 `lib/client.js` 摘要与工作区构建一致），重启 `dsh --profile preview --no-open --port 34720`。

### 2026-12-21 · 新会话入口适配字段显隐并加入列表视图

**背景**：上次项目卡片新增的「新会话」入口只在宫格固定显示，没有纳入项目字段显隐设置，列表视图也没有入口。

**决策**：
1. 在 `fields`（宫格与列表分别保存）新增 `quickNew` 字段，默认 true；旧偏好缺少该键时由 schema 默认补齐显示，「显示字段」菜单在两套视图分别提供「新会话」开关。
2. 宫格底部动作行由「最近会话」与「新会话」字段共同决定显隐，两者都无内容时不渲染空动作行和分隔线；列表视图在行尾操作列新增紧凑图标按钮，放在「更多」左侧，操作列宽度随入口显隐在 60px／28px 间调整，窄屏改为随内容自适应。
3. 同步视觉真源 `docs/ui/ui-directions.html`（含原型字段菜单、宫格与列表渲染）并重新生成 `prototype.css`；更新 PRD、UI 规范与相关测试，文案沿用已有「新会话」等词条。

**证据**：`src/shared/model.ts`、`src/client/Home.tsx`、`docs/ui/ui-directions.html`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`test/home-render.test.ts`、`test/full-state.test.ts`、`test/prototype-css.test.ts`。`npm run check` 通过（secret-scan 0 命中、typecheck 通过、957 项测试中 944 通过／13 跳过／0 失败、构建通过）；连续两次 `node build.mjs` 的 `lib/client.js` 均 1932684 字节、SHA-256 `500B7C119CA8FB211042BDF0684CAD664D7984F665240576C32C1422EEBAA963`（幂等）。

**遗留**：未在真实 preview 宿主里做浏览器视觉验收；列表紧凑按钮在触屏与窄面板下的实际点击区域与对齐未截图验证。未提交。已执行 `npm run pack` 生成 `dsh-workbase-1.7.0-a6cdb086.tgz`（1111550 字节，SHA-256 `a6cdb0860913e99bc9905feb4fa9c4f2d3134ff68aaf1aff663e2f92072d972d`），以 `dsh plugin --profile preview add file:D:/Projects/dsh-workbase/dsh-workbase-1.7.0-a6cdb086.tgz` 安装并重启 `dsh --profile preview --no-open --port 34720`；preview 中 `dist/index.js` 与 `lib/client.js` 摘要与工作区一致，未认证 GET 返回 401。

### 2026-12-21 · 补齐 MiniMax 与豆包语音克隆并禁用不支持开关

**背景**：用户要求其他供应商也适配语音克隆，并在不支持克隆时禁用克隆按钮开关。

**决策**：MiniMax 先以 `purpose=voice_clone` 上传文件到 `/v1/files/upload` 解析 `file.file_id`，再调用 `/v1/voice_clone` 提交 `file_id` 与生成的自定义 `voice_id`，校验 `base_resp.status_code`；豆包语音调用 `POST /api/v3/tts/voice_clone`，提交 `speaker_id=custom_speaker_id`、`custom_speaker_id`、base64 音频与试听文本并附加 `X-Api-Request-Id`，成功后返回 `speaker_id` 并把模型切到 `seed-icl-2.0`。共享层新增 `speechCloneAvailable`，设置页在不支持自动克隆的服务商禁用语音克隆开关并显示说明，隐藏克隆文件区；同步文档、英文词典与测试。

**证据**：`src/server/speech.ts`、`src/shared/speech.ts`、`src/client/SpeechSettings.tsx`、`src/client/i18n-en.ts`、`test/speech.test.ts`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`README.md`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、956 项测试 943 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1931855 字节、SHA-256 `C5BC92AB3B41A1731E7352F686FC5FE83E3CD0739A7323041F0D27B06299BC76`，`dist/index.js` 2934997 字节、SHA-256 `1B0CF06B33BF6C38CE66E5364E8B1D162ED4948EFE1106BD933721ED4175A4A1`，`src/client/prototype.css` 214483 字节、SHA-256 `D40050573EEC11907DD1951058318348D50F85B36840A4984795CE07908C3535`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-55a702ba.tgz` 并安装重启 preview；真实 MiniMax／豆包账号接口与浏览器音频未实机验收。

### 2026-12-21 · 接入小米 MiMo 语音克隆

**背景**：用户反馈 MiMo 预设的语音克隆不可用；MiMo 文档说明克隆不使用持久 voice ID，而是调用 `mimo-v2.5-tts-voiceclone` 并在 `audio.voice` 传入 `data:<mime>;base64,<音频>`，仅支持 MP3／WAV 且 base64 不超过 10MB。

**决策**：MiMo 克隆不再提示不支持，改为在官方凭据存储的独立记录 `dsh-workbase/speech-voice-sample` 保存样本（不进入配置、快照或客户端）；克隆成功后返回 `model: mimo-v2.5-tts-voiceclone` 与 `voice: mimo-clone`，客户端自动回写模型与音色；合成／试听时若 MiMo 模型为 voiceclone 且存在样本，则以 data URI 提交到 `audio.voice`，raw/普通预设仍走原 voice。校验 MP3／WAV 与 base64 10MB 上限；文档、英文词典、测试与说明同步。

**证据**：`src/server/speech.ts`、`src/client/speech-save.ts`、`src/client/i18n-en.ts`、`test/speech.test.ts`、`docs/PRD.md`、`README.md`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、954 项测试 941 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1931093 字节、SHA-256 `CB9AE4E6F355AA4703C738C26504D9D80D0BCA6415B884553021401DC0A2E3D6`，`dist/index.js` 2929582 字节、SHA-256 `387BDFAE6D3345274ABFEECBA0C8984BE3BDA0303947EC0963BC6A7C03728437`，`src/client/prototype.css` 214483 字节、SHA-256 `D40050573EEC11907DD1951058318348D50F85B36840A4984795CE07908C3535`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-1f7d4fba.tgz` 并安装重启 preview；真实 MiMo 账号接口与浏览器音频未实机验收。

### 2026-12-21 · 服务商预设合并到朗读服务下拉并统一选项文案

**背景**：用户要求将独立的「服务商预设」合并到「朗读服务」，移除「OpenAI 兼容」选项，下拉文案统一为 DeepSeek、小米 MiMo、硅基流动、MiniMax、豆包语音、自定义协议。

**决策**：朗读服务 Picker 统一使用 deepseek／mimo／siliconflow／minimax／volcengine／custom 六个值；DeepSeek 走官方分支，其余走 compatible 预设并清空协议与未提交文件；旧配置 provider compatible 且 vendor 为 openai 或未设置时界面显示为「自定义协议」，服务端仍保留旧 OpenAI 兼容协议处理与旧 vendor 枚举兼容，不破坏已存配置。删除独立服务商预设行与 OpenAI 兼容选项，同步原型、英文词典、需求、UI 规范、README、验证脚本与测试。

**证据**：`src/client/SpeechSettings.tsx`、`src/client/i18n-en.ts`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`README.md`、`test/ui-terminal-speech.test.ts`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、953 项测试 940 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1930476 字节、SHA-256 `1A3F94C41FFDEC803BDFFCC25A2577D7FCBB11C9CB156E9CD23263D2AEA13E8D`，`dist/index.js` 2927123 字节、SHA-256 `BF0FFFD09BE506AFDBDD2A9F60D23B56C0DC1A2B649EA0E6E8B95E212503935E`，`src/client/prototype.css` 214483 字节、SHA-256 `D40050573EEC11907DD1951058318348D50F85B36840A4984795CE07908C3535`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-5488de46.tgz` 并安装重启 preview；浏览器视觉与真实服务商接口未验收。

### 2026-12-21 · 自定义云端服务增加服务商预设与高级协议配置

**背景**：用户要求按此前讨论的第 1、2 步增强自定义云端服务，支持小米 MiMo、硅基流动 CosyVoice、MiniMax、火山引擎豆包语音，并提供可展开的高级协议配置以适配更多模型商。

**决策**：
1. 共享配置新增可选 `vendor`（openai／mimo／siliconflow／minimax／volcengine／custom）与 `protocol`（鉴权头与前缀、附加请求头、请求体模板、响应格式与字段路径、克隆地址／样本字段／返回路径）；旧配置无这些字段时按 OpenAI 兼容协议解析，并按已知地址推断预设。
2. 服务端按预设构建请求与解析响应：MiMo 使用 `/chat/completions`、`api-key`、`choices.*.message.audio.data` base64，raw PCM 包成 24kHz WAV；SiliconFlow 使用 `/audio/speech` 二进制与 Bearer；MiniMax 使用 `/t2a_v2`、`data.audio` hex 并校验 `base_resp`；Volcengine 使用 `/api/v3/tts/unidirectional`、`X-Api-Key`、`X-Api-Resource-Id`（模型字段）并合并 JSON 序列中的 `data` base64。高级配置的模板、鉴权与响应覆盖优先于预设；克隆支持 OpenAI 兼容／自定义 multipart 与 SiliconFlow `uploads/audio/voice` JSON+data URI，其余预设返回明确提示并可用自定义 `cloneUrl` 覆盖。
3. 设置页新增「服务商预设」Picker 与「高级协议配置」开关及字段区，切换预设带入默认地址／模型／音色并清空未提交文件；保留仅文本输入的模型、音色与语速、官方同款试听按钮与语音克隆开关。同步原型、英文词典、需求、UI 规范、README 与测试。

**证据**：`src/shared/speech.ts`、`src/server/speech.ts`、`src/client/SpeechSettings.tsx`、`src/client/i18n-en.ts`、`docs/ui/ui-directions.html`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`README.md`、`test/speech.test.ts`、`test/ui-terminal-speech.test.ts`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、953 项测试 940 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1931191 字节、SHA-256 `E7A89A45906CC7BE038B1335F0D8A745614D799F94E1A9215974658A03446117`，`dist/index.js` 2927123 字节、SHA-256 `BF0FFFD09BE506AFDBDD2A9F60D23B56C0DC1A2B649EA0E6E8B95E212503935E`，`src/client/prototype.css` 214483 字节、SHA-256 `D40050573EEC11907DD1951058318348D50F85B36840A4984795CE07908C3535`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-6d867b74.tgz` 并安装重启 preview；真实服务商 API、浏览器视觉与宿主音频未验收；MiniMax／MiMo／火山引擎自动语音克隆未接入（需各自独有流程），当前提示使用控制台音色 ID 或高级克隆地址。

### 2026-12-21 · 移除自定义服务语音模型与音色下拉框，仅保留文本输入

**背景**：用户要求移除自定义云端服务中语音模型与音色的下拉输入框及选项获取入口，只保留文字输入。

**决策**：语音模型与音色改为与语速同宽（180px）的 `settings-text-control` 文本输入，音色输入前继续保留官方同款试听按钮；删除「模型与音色选项／获取选项」行、对应英文词典，以及 `speech-options` RPC、客户端 `fetchOptions`/远端选项字段、服务端 `fetchOptions` 与同源 `/models`、`/audio/voices` 获取逻辑和测试，避免残留无界面使用的接口。同步原型、需求、UI 规范与验证脚本。

**证据**：`src/client/SpeechSettings.tsx`、`src/client/speech-save.ts`、`src/server/speech.ts`、`src/server/rpc.ts`、`src/shared/commands.ts`、`src/client/api.ts`、`src/client/i18n-en.ts`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`、`test/ui-terminal-speech.test.ts`、`test/speech.test.ts`、`docs/PRD.md`、`docs/UI-DESIGN.md`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、947 项测试 934 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1921736 字节、SHA-256 `B877D0C67009CD01C98A89723C3C664F49F438C008B6EBDAFFDA86AA844CF97C`，`dist/index.js` 2915395 字节、SHA-256 `EC0CB400C33EEBE7F41ED40D17D2EF12980636D2315A0CD4389A546297F420BC`，`src/client/prototype.css` 214483 字节、SHA-256 `D40050573EEC11907DD1951058318348D50F85B36840A4984795CE07908C3535`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-850f380e.tgz` 并安装重启 preview；浏览器视觉与真实宿主音频未验收。

### 2026-12-21 · 自定义服务语速等宽、选项接口获取与只保留语音文件克隆

**背景**：用户要求语速输入框与音色选择器同宽；模型与音色选项尽量通过服务接口获取并允许手动文字输入；删除授权录音，只保留语音文件克隆。

**决策**：
1. 语速数字输入移入 setting-row，复用 `settings-text-control` 180px 宽度，与音色短选择器等宽；保留 0.25–4、步长 0.25 与上下步进。
2. 新增 `speech-options` RPC 与 `Speech.fetchOptions`：从自定义服务地址推导同源 `GET /models` 与 `GET /audio/voices`，复用已保存或草稿密钥，模型优先过滤 TTS／音频相关项，音色解析数组或 `data` 对象；任一接口失败保留另一项，全部失败返回可读错误。界面增加「模型与音色选项 → 获取选项」行，失败内联显示；模型音色保留短 Picker 并在同排提供 180px 手动输入框，远端候选与预设、当前值合并去重。
3. 语音克隆移除授权录音界面、请求字段、服务端 `/audio/voice_consents` 流程与 `consent` 提交；只上传 `audio_sample` 与名称到同源 `/audio/voices`，`cloneInput` 同步收窄。

**证据**：`src/client/SpeechSettings.tsx`、`src/client/speech-save.ts`、`src/server/speech.ts`、`src/server/speech-fetch.ts`、`src/server/rpc.ts`、`src/shared/commands.ts`、`src/shared/speech.ts`、`src/client/api.ts`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`、`test/ui-terminal-speech.test.ts`、`test/speech.test.ts`、`docs/PRD.md`、`docs/UI-DESIGN.md`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、950 项测试 937 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1926310 字节、SHA-256 `CD5F3AE967DBF97D6AFDF26481CB700A92C93C68166D699E5926FB4C2E73590B`，`dist/index.js` 2919689 字节、SHA-256 `D8C8403CDE5AE098C3B06B40ACC7D2E6AB0413F13D900CE833783D48F885F6EC`，`src/client/prototype.css` 215168 字节、SHA-256 `809BA0338712B5F3835388D4206958AEA327EB66BB7DBB3651BFC268958FB7DE`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-4e092357.tgz` 并安装重启 preview；选项接口依赖服务商提供同源 `/models` 或 `/audio/voices`，浏览器视觉、真实服务与宿主音频未验收。

### 2026-12-21 · 语速恢复数字输入并支持上下步进

**背景**：用户要求自定义云端服务的「语速（0.25–4）」保留可手动填写的数字输入，并支持上下加减，不改成下拉框。

**决策**：语音模型与音色继续使用与朗读服务一致的短 Picker；语速恢复原全宽数字输入框，保留 `min=0.25`、`max=4`、`step=0.25` 与 `valueAsNumber` 草稿更新，浏览器原生上下步进可用。同步原型、英文文案与验证脚本的控件计数。

**证据**：`src/client/SpeechSettings.tsx`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`、`test/ui-terminal-speech.test.ts`、`docs/PRD.md`、`docs/UI-DESIGN.md`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、947 项测试 934 通过／13 跳过／0 失败、构建通过；`lib/client.js` 1923663 字节、SHA-256 `C1C773CCAA8D18EE63F341513D809356B9B8150435BBAC171B7A5D484FE07063`，`dist/index.js` 2916781 字节、SHA-256 `5E78801A39D71ECF23DBC670547B346D73C90F5C2D6083D0B351A82BA483939B`，`src/client/prototype.css` 214247 字节、SHA-256 `45F2CAC4EBDDC0762BAEE423FABD6790B3D02E2659DEAD5E50DABA1E558C65AC`。

**遗留**：已重新打包 `dsh-workbase-1.7.0-92427dc1.tgz` 并安装重启 preview；浏览器视觉与真实宿主音频未验收。

### 2026-12-21 · 优化语音朗读自定义服务布局与官方同款试听按钮

**背景**：用户反馈试听按钮应与官方朗读一致；自定义云端服务的服务地址与服务密钥使用全宽输入框且密钥紧随地址；模型、音色、语速使用与朗读服务一致的短下拉框；语音克隆改为开关控制，开启后再显示文件选择。

**决策**：
1. 试听按钮改为官方 `ReadControl` 同款：28px 透明图标按钮，空闲显示喇叭，加载显示四条脉冲、播放显示五条声波，保留 `aria-label`／`title` 的「试听／停止试听」；作为用户指定的官方一致性例外不再套用同排 40px 控件高度，并遵循减少动态效果。
2. 自定义服务移除内部文本／数字输入：服务地址与服务密钥连续放在全宽 `field` 输入框；模型、音色、语速改为与朗读服务相同的 setting-row + Picker 短选择器（模型与音色列表保留当前任意自定义值，克隆后的音色 ID 会作为当前选项出现；语速提供 0.25–4 档并保留非档位旧值）。
3. 语音克隆改为 setting-row 开关，默认关闭；开启后复用 `setting-dependent` 显示语音文件、可选授权录音与克隆按钮，关闭时清空未提交文件与错误；切换服务同时关闭克隆并清空文件选择。

**证据**：`src/client/SpeechSettings.tsx`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`、`test/ui-terminal-speech.test.ts`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`src/client/i18n-en.ts`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、947 项测试 934 通过／13 跳过／0 失败、构建通过；连续构建 `lib/client.js` 均为 1923939 字节、SHA-256 `3966DF1B1381F6C20FDBDB764CF9B40D836111832F76FBBEA0852A9D939B6FA5`，`dist/index.js` 为 2916781 字节、SHA-256 `5E78801A39D71ECF23DBC670547B346D73C90F5C2D6083D0B351A82BA483939B`（幂等），`src/client/prototype.css` 为 214247 字节、SHA-256 `45F2CAC4EBDDC0762BAEE423FABD6790B3D02E2659DEAD5E50DABA1E558C65AC`；关键帧已按约定使用 `wb-` 前缀。

**遗留**：未重新打包或安装到 preview；浏览器视觉与真实宿主音频未验收。

### 2026-12-21 · 语音朗读设置支持服务改名、试听与自定义音色克隆

**背景**：用户要求把语音朗读设置中的「播报服务」改称「朗读服务」，下拉选项改为「DeepSeek 云端服务」与「自定义云端服务」；DeepSeek 云端服务在音色前增加试听并复用官方试听；自定义云端服务增加添加语音文件的语音克隆功能并支持试听。

**决策**：
1. 设置标签、服务选择 Picker 和无障碍名称统一改为「朗读服务」；自定义服务保留原 `provider: 'compatible'` 兼容协议，不破坏已保存配置。连带把朗读地址校验与请求失败文案中的「播报服务」统一为「朗读服务」。
2. DeepSeek 云端试听走服务端 `Speech.preview`：宿主官方 `textToSpeech` 可用时使用官方示例句「你好，这是语音朗读的试听。」与当前音色合成，PCM 包成 WAV 返回；未登录或不可用时按官方原因拒绝，不回退工作台密钥；官方服务缺席时才走工作台密钥直连。自定义云端试听按当前草稿参数与已保存密钥合成，不要求开启自动播报。
3. 自定义云端语音克隆按 OpenAI 自定义音色接口：从 `/v1/audio/speech` 推导同源 `/v1/audio/voices`；可选授权录音先上传 `/v1/audio/voice_consents` 取授权 ID，再连同 `audio_sample` 创建音色，返回的 `id`／`voice_id`／`voice` 写入草稿音色字段。只保存返回的音色 ID，不在本地保留音频文件；单文件限制 10MiB、请求超时 120 秒、响应最多 64KiB，错误不回传供应方正文或密钥。
4. 语音克隆上传走独立 owner Fetch 路由 `api/workbase/speech-clone`，不扩大普通 JSON RPC 上限；试听走新增 `speech-preview` RPC 命令，响应复用既有音频返回结构。客户端 `SpeechSave` 统一管理试听请求、播放与释放，以及克隆请求和文件读取错误；界面复用现有 field、40px 按钮与辅助说明，480px 以下音色与试听纵排。

**证据**：`src/shared/speech.ts`（`SPEECH_PREVIEW_TEXT`、`speechMediaSchema`、`SPEECH_AUDIO_MIME_EXTENSIONS`）、`src/server/speech.ts`（`preview`、`cloneVoice`、`requestAudio`、`draftKey`、`responseId`）、`src/server/speech-fetch.ts`（`speechCloneFetch`）、`src/client/speech-save.ts`（`togglePreview`、`cloneVoice`）、`src/client/SpeechSettings.tsx`、`src/shared/commands.ts`、`src/server/rpc.ts`、`src/client/api.ts`、`src/server/index.ts`、`docs/ui/ui-directions.html`、`docs/verify-personal-speech.mjs`；测试 `test/speech.test.ts`、`test/speech-official.test.ts`、`test/ui-terminal-speech.test.ts`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、947 项测试 934 通过／13 跳过／0 失败、构建通过；连续构建 `lib/client.js` 均为 1919197 字节、SHA-256 `150F7F90D190A872DB2EBE17F79DF34A317443DFD900228693AC6E0F9E32B267`，`dist/index.js` 为 2916781 字节、SHA-256 `5E78801A39D71ECF23DBC670547B346D73C90F5C2D6083D0B351A82BA483939B`（幂等）；`src/client/prototype.css` 生成物 SHA-256 `2319A35113B899938D62043713101E0B004E4581ED707F181456A7C12FC44472`。

**遗留**：未提交、未打包、未安装到 preview 或 desktop；真实宿主中的官方试听、浏览器音频播放与第三方服务商语音克隆未验收；服务商若不提供 OpenAI 风格的 `/v1/audio/voices` 或 `/v1/audio/voice_consents`，需要在后续按实际接口单独适配。

### 2026-12-19 · 新增未关联目录残留诊断与清理（不删除本地目录）

**背景**：用户要求按 `dsh-archive-manager` 的诊断方案，在工作台项目诊断中增加「未关联目录残留」分类与对应清理能力，同时保留既有队列、活动检查、逐项验证、批量限制、确认与失败重试约束；不依赖第三方插件，也不允许删除本地目录。

**决策**：
1. 新增共享契约 `diagnosticKind` 的 `residue`、按 cwd 分组的 `ResidueGroupSummary`（目录存在性、未归档／已归档／隐藏计数、占用大小、活动数与见证）及 `residueCandidate { cwd, witness }`；`repair-diagnostics` 支持 `residue` 与目录组候选，结果用内部 `removedSessionIds` 驱动工作台会话标记清理后从 RPC 返回中剥离。
2. 服务端扫描集中在 `src/server/workspace-residue.ts`，只读官方工作区登记表／状态、会话头、官方投影缓存与活动水位：排除已登记会话、已登记祖先的依赖会话与 IM，按规范化 cwd（存在目录取 realpath）分组，隐藏包含子代理、旁路及缓存 `sessionListMetadata.blank` 占位，目录不存在的组优先排序；每次诊断给出会话集合／归档／隐藏／活动摘要见证，检测结果变化则清理跳过。
3. 清理复用 `session-maintenance.ts` 的共享队列与 `deleteCore`：先拒绝任何含活动会话的组，逐会话传入检测时的生命周期身份并允许驱逐已加载空闲会话，仅删除通过既有归属校验的 JSONL 会话目录、溢出缓存、投影缓存行（运行时探测 `delete`／`requireTable().delete`，缺失时保留日志删除）与工作区记账，清理空项目桶；永不调用针对本地目录的删除。原目录仍在时允许用户显式确认清理。
4. 客户端 `DiagnosticsPanel` 新增第五类导航与分类空态、目录详情行（存在性、计数、KB 占用、活动提示）、工具栏与单条清理、确认弹窗（明确不删本地目录）、活动组禁用及失败重试；同步英文词典、PRD、UI 规范、宿主兼容表与当前状态。

**证据**：`src/shared/diagnostics.ts:11`、`src/shared/commands.ts:96-97`、`src/server/workspace-residue.ts:83`、`src/server/session-maintenance.ts:81,255`、`src/server/diagnostics.ts:275,340`、`src/server/service.ts:1052,1070`、`src/client/DiagnosticsPanel.tsx:12,17,202,269`；新增 `test/workspace-residue.test.ts:124,159,201` 与 `test/diagnostic-panel.test.ts:301,330`。`npm run check` 通过：秘密扫描 0 命中、`tsc --noEmit` 通过、938 项测试 925 通过／13 跳过／0 失败、构建通过；连续构建 `lib/client.js` 均为 1904132 字节（1903877 字符）、SHA-256 `F64649BC9D8D633BD4C0D0A26B41CAA5BCF475E61BFEDC0ABD90B8CACC91CA2C`，`dist/index.js` 为 2903724 字节、SHA-256 `41E106D6D8F92E06A431E4CF141BB5177040D6A7011CB1BE9660B1C44AE210D6`（幂等）。

**遗留**：未提交、未打包、未安装到 preview 或 desktop，真实宿主与浏览器视觉未验收；此前英文模型下拉框修复与列表缓存诊断改动仍在同一工作树。清理依赖测试替身与真实临时目录覆盖日志／缓存／记账删除，但在真正宿主的投影缓存服务方法形态需安装后按 `capabilities().residue` 与删除结果再核对。

### 2026-12-19 · 恢复列表缓存缺失诊断与官方写入链重建

**背景**：用户对照 `dsh-archive-manager` 截图询问为何它能诊断出 9 个会话缺少可用列表缓存，而工作台项目诊断没有上报。

**决策**：
1. 根因是工作台在 1.1.0 因旧宿主无重建接口而把缓存检查降为纯接口健康检查，1.5.0 适配 rc.2 时又移除了 `rebuildWithinQueue` 并把 `capabilities().cache` 固定为 false；`diagnostic.ts` 只调用 `getProjectionsFromCache(header, ['sessionListMetadata'])` 且忽略缺失返回，因此永远不产生 cache issue。
2. 第三方的 `dsh-archive-manager` 用官方 `sessionProjectionCache` 服务：`getProjectionsFromCache(header, ['title'])` 判定 `values.title` 是否存在，仅普通冷会话（含 rewind，排除子代理、IM、已加载及活动中会话）参与；重建以 `sessionData.open(id,{mode:'read'})` 构造只读合成会话交给官方 `sessionProjectionCache.write`，再按 `checkpointRowsForHeader` 轮询确认；工作台不依赖该第三方插件，按同一官方服务口径自行实现。
3. 恢复服务端 cache issue 检测（含 sizeBytes/path/identity）与客户端既有「重建列表缓存」修复链路；恢复 `capabilities().cache` 的服务能力探测（要求官方 `sessionProjectionCache.write`/`checkpointRowsForHeader`、`sessionData.open`、`sessionProjections.getProjectionsFromCache` 等）；诊断空态文案改为「未发现普通冷会话列表缓存异常」，同步 PRD、UI 规范、宿主兼容表、英文词典与当前状态。

**证据**：`src/server/diagnostics.ts:65-100,177-199,307-313`、`src/server/session-maintenance.ts:76-88,244-323`、`src/server/host-contract.ts:104-131`、`src/client/DiagnosticsPanel.tsx:82`、`test/diagnostics.test.ts:236-257`、`test/session-maintenance.test.ts:77-123`。`npm run check` 通过（933 项测试中 920 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1896801 字节、SHA-256 `8DAE0AD0CC40F2D30473E3853AC30CF29F5E4A4023F0A84194D2114571CF7422`（幂等）；`npm run pack` 生成 `dsh-workbase-1.7.0-9fd7a889.tgz`。

**遗留**：未提交或发布；本轮未停止正在运行的 preview 宿主安装新包，真实 desktop profile 的 9 个缓存缺失会话需安装新包并重启后复验。

### 2026-12-18 · 修复英文模式快捷输入模型下拉框回落中文

**背景**：用户截图显示工作台英文模式下，复用官方 `conversation.input.model` 的模型下拉根菜单仍显示「模型／推理等级／智能体团队协作／关闭」。

**决策**：保持工作台语言偏好不改写宿主全局语言；在 `NativeComposer` 增加官方插槽属性本地化层，工作台英文模式时用 `official-i18n.ts` 中的模型与 `agent-team` 官方英文译文覆盖注入的 `t`，并覆盖 `resolveText` 优先取译文的 `en`；未知键或非英文模式继续使用宿主 `t`。根组件 `ComposerModelSlot` 和镜像子槽 `ComposerOfficialEntry` 订阅工作台语言变化，确保切换语言后即时重渲染。同步 PRD、UI 规范与当前状态表。

**证据**：`src/client/official-i18n.ts`、`src/client/NativeComposer.tsx:207-251`、`src/client/entry.tsx:713-717`、`test/native-composer.test.ts:326-345`。完整 `npm run check` 通过（931 项测试中 918 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1897011 字节、SHA-256 `A0BA7F236C6EBD5CB8FBB8EFF7F2E7DAF7BB4BABD5693DEA95998BDA1C37D984`（幂等）；`npm run pack` 生成 `dsh-workbase-1.7.0-77ff8a36.tgz`（1090228 字节，SHA-256 `77FF8A363DF2370FC1227D47DB047FA8129C338982CE12480B2F0333B3FBBFE6`）并安装到 `preview`。

**遗留**：未提交或发布；preview 当前运行修复后的包，英文模式下实际视觉待人工复看。

### 2026-12-18 · 连接器卡片移除版本号并只显示异常与账号连接状态

**背景**：用户要求连接器卡片移除版本 `v0.3.0-rc.2`，并说明卡片只显示异常状态与账号连接状态（如版本不兼容）。

**决策**：
1. 官方连接器卡片副标题只保留「官方连接器」，不再拼接版本号；官方详情摘要仍保留版本。
2. 服务端官方连接器快照新增 `issue`，根据宿主 `listBundles` 的 `error.code`、`availability`、`readOnlyReason` 和启用状态下是否有存活行，映射为版本不兼容、平台不支持、文件缺失、未运行、加载失败、无法管理；卡片优先显示异常，无异常时显示官方账号的检查中／连接中／已连接／未连接／授权失败／账号不可用，不显示未安装／已停用／已启用等正常生命周期状态。
3. 自定义连接器卡片同样复用共享 `integration-state` 展示连接中／已连接／需授权／连接失败／官方客户端不可用／状态未知，停用不显示；保留 `issue` 告警图标和详情页完整状态。同步补齐英文词典、PRD、UI 规范与当前状态。

**证据**：`src/shared/mcp.ts:168-181`、`src/server/mcp.ts:76-85,633-641`、`src/client/McpPanel.tsx:73-112,553-590`、`test/mcp.test.ts:78-99`、`test/ui-connectors.test.ts:217-242`。`npm run check` 通过（930 项测试中 917 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1893187 字节、SHA-256 `07FD442A16BB33D365545D4A7C6FA298891F41BCF29059D9EA2849C0F0B71E29`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-f43cd000.tgz`（1089435 字节，SHA-256 `F43CD00033C70FE5385C1BDF35AA4EA9FED6AFF9B1A2A13925E2A83E5D1CAE13`）并装进 `preview`。服务端映射单测覆盖六类异常与正常空状态，客户端单测覆盖无版本号、异常标签、官方账号标签与自定义连接标签。

**遗留**：未提交或发布新版本；preview 卡片视觉与真实宿主下的实际状态尚未人工复看。

### 2026-12-18 · 语音朗读开关与官方 read-aloud 组合包共用同一接口并双向同步

**背景**：用户要求工作台的语音朗读开关与官方 `@deepseek-ai/dsh-read-aloud-bundle` 使用同一个接口，操作任意一侧开关另一侧都保持一致。

**决策**：
1. 客户端不再只在工作台偏好变化时单向调用 `setBundleEnabled`；新增 `ReadAloudControl`，启动时经 `pluginManager.listBundles({ names: ['@deepseek-ai/dsh-read-aloud-bundle'] })` 读取官方 `enabled` 状态，监听 `plugin-manager/changed` 与连接重置并重读，任一侧切换都更新工作台 `SpeechComponent` 与会话入口。官方状态已知后不再被旧的 `preferences.speechComponentEnabled` 快照覆盖；缺少官方插件管理接口时回退旧偏好镜像并继续在保存设置时写入镜像。
2. 工作台设置中的「语音朗读」复选框改为直接显示并调用该控制接口，切换立即经 `pluginManager.setBundleEnabled` 生效；失败保留错误并回滚状态，不静默成功。说明文案、英文词典、PRD、UI 规范、宿主兼容表、原型文案与当前状态表同步。
3. `pluginManager` 客户端端口补全 `listBundles({ names })` 与 `Bundle.enabled` 类型，`Change.error` 补可选 `message` 以便透出宿主拒绝原因。

**证据**：`src/client/entry.tsx:126-216,356-359,582`、`src/client/Settings.tsx:121-172,436-441`、`src/client/api.ts:37-45`、`src/client/plugin-update.ts:3-26`、`test/client-entry.test.ts:27-91`、`test/settings-render.test.ts:62-78`。`npm run check` 通过（928 项测试中 915 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1891342 字节、SHA-256 `7F5BBF3262F82A5012A21606292F07DB18047A3F30C68D1E362F06B6CCBF73F8`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-9c2b7906.tgz`（1088867 字节，SHA-256 `9C2B7906DAB62E0DC625B27959AAFEF6AE623CA70E1F644384D4BD6B7173A997`）并装进 `preview`。真实 preview 验证：初始官方组合包启用时工作台「语音朗读」复选框为选中；在工作台取消勾选后，preview profile 的 `package.json` 移除 `@deepseek-ai/dsh-read-aloud-bundle`，官方插件页显示待启用；在官方插件页点启用后该组合包回到 profile 的 `bundles`，重新打开工作台设置复选框为选中。客户端集成测试同时覆盖 `plugin-manager/changed` 事件触发实时同步与 `setBundleEnabled` 失败回滚。

**遗留**：未提交或发布新版本；preview 当前保留官方朗读组合包启用状态。真实桌面双窗口同时操作未单独截图，事件路径由客户端集成测试与当前宿主 API 核对。

### 2026-12-18 · 快捷输入工具行按钮统一 32px

**背景**：用户询问快捷输入框的按钮高度能否统一调整为 32px，与添加（+）按钮保持一致。

**决策**：将快捷输入工具行的项目／模式选择器、模型选择器、语音空闲触发按钮与发送按钮统一为 32px 高，与既有 32px 添加按钮一致；发送按钮同步改为 32×32px 圆形，语音空闲触发按钮为 32×32px 方形，模型宽度上限与 4px 同组间距保持不变。

**证据**：`docs/ui/ui-directions.html:448,456,467,469,471,489,1435`、`docs/UI-DESIGN.md:207,332`、`test/prototype-css.test.ts`。`npm run check` 通过（927 项测试中 914 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1889035 字节、SHA-256 `F812E4E75E7884B497C9281172D65024E388E52C2F466EA63655AC14A2ACB7D3`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-68289f3a.tgz`（1088174 字节，SHA-256 `68289F3A7ABA54B35A29C246BA81A55B1C68469E01D49FCD40D0FD38A55B0927`）并装进 `preview`。无头浏览器在 preview 桌面 1440px 实测项目、模式、模型、语音与发送按钮高度均为 32px，添加按钮为 32px，模型宽度 240px 不溢出，项目→模式、模型→语音、语音→发送间距均为 4px。

**遗留**：未提交或发布新版本；窄面板下语音按钮挂载时的横向压缩排布未在本轮调整。

### 2026-12-18 · 快捷输入语音按钮等高并将项目卡片入口改称新会话

**背景**：用户要求快捷输入框的语音按钮高度与其他工具行控件保持一致，并把项目卡片「新对话」按钮文案改成「新会话」。

**决策**：
1. 快捷输入语音插槽的空闲触发按钮按工具行统一为 34px 方形；用 `:not([data-voice-activity] *)` 排除录音展开行内的官方操作按钮，保留其原有规格；空插槽隐藏规则不变。
2. 项目卡片快捷入口的可见文案、无障碍名称与禁用提示统一改用「新会话」术语；英文词典同步为 `New session` 与 `cannot start a session`，移除旧「新对话」词条；PRD、UI 规范与原型同步。

**证据**：`src/client/Home.tsx:168-170`、`src/client/i18n-en.ts`、`docs/ui/ui-directions.html:1435,2123`、`docs/UI-DESIGN.md:207,332,368,370`、`docs/PRD.md:75`、`test/home-render.test.ts`、`test/prototype-css.test.ts`。`npm run check` 通过（927 项测试中 914 通过／13 跳过／0 失败）；连续构建 `lib/client.js` 均 1888969 字节、SHA-256 `44E8441C402A820567AC6B88FB5D04BBF677DE9560A6F218C71FA0FE0BC6A3DC`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-46b24fc1.tgz`（1088168 字节，SHA-256 `46B24FC1AC07498DEA080D28FB7B9A5E2BFD1AE987F5EA696AFF96F826ED75CE`）并装进 `preview`。无头浏览器在 preview 实测两个项目卡片按钮的文本、aria-label 与 title 分别为「新会话」和「在「…」中新建会话」；语音空闲触发按钮匹配规则后计算尺寸为 34×34px，录音展开行内按钮不匹配该规则。

**遗留**：未提交或发布新版本；preview 当前未挂载真实语音组件，语音按钮只完成规则与合成 DOM 尺寸验证，待实际启用语音输入后人工确认。

### 2026-12-18 · 快捷输入模型选择器对齐工具行高度与间距

**背景**：用户指出快捷输入模型选择器与模式、发送按钮不等高，且模型与发送紧贴，要求模型与发送的间距和工作区到模式的间距一致。

**决策**：
1. 快捷输入工具行的项目、模式、模型触发器和发送按钮统一为 34px 高（发送按钮已为 34px，选择器原为 28px），保持输入卡与工具行总高不变；模型区仍保留 240px（窄面板 120px）宽度上限。
2. 给 `.wb-model-selector` 补 `min-width:0;max-width:100%;flex:0 1 auto`，并约束官方根节点和触发按钮宽度，修复 256.39px 模型按钮溢出 240px 容器、覆盖发送按钮的问题。
3. 工作区与模式、模型与发送统一使用 4px 间距；官方语音活动容器即使没有组件也会留下空插槽边界，原 `:empty` 无法隐藏，改为按插槽内是否存在实际内容隐藏，避免空占位额外占用一份 flex 间距。

**证据**：真源 `docs/ui/ui-directions.html:453,456,467,469,489,1429,1432` 与宿主覆盖 `src/client/styles.css:168` 更新，生成物 `src/client/prototype.css` 由构建同步；`test/prototype-css.test.ts` 增加不变量断言。`npm run check` 通过（secret-scan 0 命中、typecheck 通过、927 项测试中 914 通过／13 跳过／0 失败）；连续两次构建 `lib/client.js` 均 1888863 字节、SHA-256 `86EE476A0D7A0921A0863C314B9F8C11FA1A28DF69FFD700A0DF718E16FF4C7E`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-582f1315.tgz`（1088159 字节，SHA-256 `582F1315267A6DD5BF86E9BFC26359D599526287D010FCBA0F741E1DCE2187B4`）并安装到 `preview`。无头浏览器实测新 preview：1440px 与 500px 面板下项目／模式／模型／发送高度均为 34px，模型按钮宽度分别 240px／120px 且不溢出，工作区→模式 4px、模型→发送 4px。

**遗留**：未提交或发布新版本；仍需在 preview 人工确认主题与语音活动展开状态下的视觉效果。

### 2026-12-18 · 快捷输入复用官方模型选择器并修正聊天模式翻译与更新内容弹窗

**背景**：用户反馈聊天模式菜单没有英文、更新内容弹窗尺寸与一键更新弹窗不一致，并询问快捷输入框的模型弹窗能否复用官方控件。

**决策**：
1. 在 `i18n-en.ts` 补齐「聊天模式」名称与说明，菜单随界面语言完整翻译。
2. 更新内容弹窗使用 `wb-release-notes-dialog`，外框尺寸对齐官方插件一键更新弹窗（860×620px 且不超过宿主可用空间），版本列表在内容区独立滚动、标题与底栏固定。
3. 恢复 `conversation.input.model` 官方模型选择器镜像：通过 `workbase.model-selector` 渲染官方 `ModelSelect`，用自有别名子槽（label／options／pane）转发官方子槽渲染并同步镜像官方选项与设置面板条目；官方入口缺失时保留本地模型目录 Picker 兜底，发送就绪与繁忙状态仍由官方目录 store 驱动。

**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、927 项测试中 914 通过／13 跳过／0 失败）；`npm run build` 连续两次 `lib/client.js` 均为 1888168 字符、SHA-256 `99BEF4FE4BF5E034F27C1A6A8E6DAE21CD248DF0C97444203692509F7A4039D9`（幂等）；`npm run pack` 生成 `dsh-workbase-1.6.0-30012a51.tgz`（1088035 字节，SHA-256 `30012A51FC155F2B98319F5580CB58A623D4F5A3E2260D5F67B8981E6A973893`）并装进 `preview`。隔离无头浏览器实测：快捷输入输入文字后 `.wb-model-selector` 正常渲染，点击后菜单显示「模型 DeepSeek-V4.1-Flash 1214 / 推理等级 High / 智能体团队协作 关闭」，发送按钮可用。

**遗留**：需在 preview 人工确认官方模型弹窗定位与切换、英文聊天模式文案和更新内容弹窗尺寸。未提交或发布新版本。

### 2026-12-18 · 修正待办面板层级并对齐更多按钮悬停样式

**背景**：用户反馈待办面板会遮住宿主其他弹窗；待办与自动朗读按钮的悬停和选中色仍不对，要求使用「更多」按钮那样的悬停色。

**决策**：将待办面板 `z-index` 从 10 降到 0，使其保持在静态会话内容之上、宿主菜单／弹窗／环境浮层／输入区浮层之下。核对宿主实现，更多按钮使用默认 `Button`（ghost）加 `size="sm"`、28px 方形、15px 二级色图标，悬停为 `--dsw-alias-interactive-bg-hover`；因此两按钮由 toolbar 改为 ghost，共享 `wb-header-icon-btn` 的 28px 方形、零内边距、15px 二级色图标，选中态仅使用同一 `--dsw-alias-interactive-bg-hover` 背景且不改变图标色。

**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、926 项测试中 913 通过／13 跳过／0 失败）；`npm run build` 连续两次 `lib/client.js` 均为 1881856 字符、SHA-256 `F86C25A1BA15ED3F9E397B23AB15F85EC51D8FAEA736932656A0D4D2F2F094E2`（幂等）。`npm run pack` 生成 `dsh-workbase-1.5.0-c68c1916.tgz`（1086341 字节，SHA-256 `C68C191677874149365A24654F20DBF91CD4D68333D4075F792E3FBD7B300626`）并装进 `preview`，客户端哈希同工作区；preview 重启 PID 33216 监听 34720。

**遗留**：需在 preview 人工复核面板不再遮挡环境浮层等其他弹窗、按钮悬停与选中视觉同更多按钮。未提交或发布。

### 2026-12-18 · 精简会话页待办入口并新增通用配置开关

**背景**：用户反馈顶栏待办数量角标必要性问题，要求待办与自动朗读按钮选中色和悬停一致、元素大小与更多／侧栏等按钮一致，并在设置-通用配置增加会话页待办按钮开关及「开启常驻」子设置。

**决策**：数量不是顶栏必需信息，移除角标，保留悬停提示和面板副标题计数。两按钮共用 `wb-header-icon-btn`（28×28、零内边距），选中态直接使用宿主 `--dsw-alias-button-tool-bar-hover`，与 toolbar 悬停同色。配置新增 `sessionTodoVisible`（默认 true）和 `sessionTodoPersistent`（默认 false），经由 `preferencesSchema`、`preferenceFields`、设置命令和 `saveSettings` 持久化；主开关关闭隐藏入口并收起面板但保留子设置值；常驻开启时进入会话默认展开并跨会话保持，顶栏入口仍可临时收起当前会话。文案采用「会话页待办按钮」「待办栏常驻显示」及对应说明。

**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、926 项测试中 913 通过／13 跳过／0 失败）；`npm run build` 连续两次 `lib/client.js` 均为 1881689 字符、SHA-256 `9FBF22892E303CEC7324B7DEC4EE7638915E5C4C99F60BAC70F44A1D7B3D5B84`（幂等）。`npm run pack` 生成 `dsh-workbase-1.5.0-8e6c4392.tgz`（1086308 字节，SHA-256 `8E6C43923F5A1E59CF012F25FF0CBB9E08983C863B6E57BC0F9CCED14EC26A62`）并安装到 `preview`，客户端与服务端产物哈希同工作区；preview 服务重启 PID 30608 监听 34720。

**遗留**：需在 preview 界面人工核对顶栏按钮实际像素大小、选中与悬停色、通用配置开关和常驻进入会话行为。未提交或发布。

### 2026-12-18 · 会话页按推荐方案 A 接入项目待办侧栏

**背景**：用户要求将项目待办列表放到会话区域，确认采用右侧可收起待办栏方案 A；同时要求待处理／已完成分组交互与项目详情一致，并移除面板内「收起待办栏」按钮。

**决策**：不新建第二套侧边栏或服务端待办接口。顶栏清单入口注册到 `conversation.session.header.utilities`，面板 portal 到主会话 `[data-conversation-content]` 并设置 `--dsh-chat-end-reserve:320px`，按宿主实际 `--dsh-chat-end-reserve-max` 判断宽列预留或覆盖抽屉；关闭只保留顶栏入口。分组复用项目详情 `preferences.detail[projectId].group` 与互斥展开、隐藏组 inert、200ms 网格过渡；行内完成／删除沿用既有命令、版本校验与5秒撤销，标题通过新增 `api.pendingTodo` 直达项目详情里的待办弹窗。快照读取以15秒轮询与焦点刷新，写入后本地更新并用 mutation 代次丢弃过期响应。样式写在 `src/client/styles.css` 的宿主作用域段落，使用宿主语义令牌，不改生成物 `prototype.css`。

**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、测试 922 项中 909 通过／13 跳过／0 失败，新增 `test/session-todos.test.ts` 8 项覆盖渲染、排序、只读、英文、分组偏好、完成／删除撤销、失败保留与入口接线）；`npm run build` 连续两次 `lib/client.js` 均为 1879309 字符、SHA-256 `C821CE3898432F4C75BA2E2294E5814181D1EB8D78A7D028276174FB921C38A0`（幂等）。`npm run pack` 生成 `dsh-workbase-1.5.0-ce49c606.tgz`（1085623 字节，SHA-256 `CE49C606CB1386B417C17BDFFBCBCD353F3BB5F4FCFCBEE0E4866D0F29FCEC94`）并装进 `preview`；`preview/node_modules/dsh-workbase` 的 `dist/index.js`（`E28B2380…`）与 `lib/client.js`（`C821CE38…`）哈希与工作区一致，重启 preview 服务 PID 32340 监听 34720，未认证 GET 返回 401。真实宿主视觉、窄列抽屉与门户 DOM 行为未在本次自动化中验证。

**遗留**：需在 preview 界面人工核对顶栏入口、宽列预留、窄列覆盖、分组切换与行内操作；若后续宿主提供公开右栏页签追加能力，可再评估与官方右栏合并。未提交或发布。

### 2026-12-17 · 修复会话永久删除报参数不合法、未落盘操作失败改走 Toast

**背景**：用户删除 `session-605a02e5-0dcb-455b-bfc1-3852c764fb12` 时顶部横幅报「参数不合法，请检查输入」。
**决策**：① 根因是 `HostSession` 为重新认领项目加入可选 `cwd` 后，`service.deleteSession` 把完整会话对象写入 `pendingSessionDeletions[].witness`，而严格 `stateSchema` 只允许五个固定字段，持久化解析抛 ZodError 并被 RPC 统一映射成「参数不合法」；新增 `deletionWitness` 只保存固定见证字段，保存与回执比对共用同一投影，`cwd` 不进入回执、仍由删除身份 `sessionIdentity` 校验。② `Workbase.execute` 中未落盘且无回执的操作失败改走根节点 Toast，只有写入已有结果后的刷新失败继续保留顶部横幅与重试入口；同步 UI 规范提示通道路由，补充服务端与客户端回归测试。
**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、测试 914 项中 901 通过／13 跳过／0 失败、构建通过，客户端 1853262 字符）；新增 `test/service-audit-regression.test.ts`「会话列表带回 cwd 时删除回执只保存固定见证字段」与 `test/ui-home.test.ts`「未落盘的操作失败改为 Toast，写入成功后的刷新失败仍保留顶部横幅」。`npm run pack` 生成 `dsh-workbase-1.5.0-0dd09d0a.tgz`，装入 `preview` 后六项 bundles 与七个连接器依赖保留；`preview/node_modules/dsh-workbase` 的 `dist/index.js`（`e28b2380…`）与 `lib/client.js`（`42d88f55…`）SHA-256 与工作区一致；重启 34720（PID 31768）后端口监听正常。
**遗留**：未在真实界面再次点击删除该会话或浏览器视觉验收；验证没有改动用户会话数据。既有历史持久回执（另一会话）保持原样，字段与新投影兼容。

### 2026-12-17 · 项目卡片新增「新对话」快捷入口

**背景**：用户要求项目卡片提供「快速开启对话」能力；先出 UI 方案原型，随后确认采用方案 A（卡片底部动作行描边按钮），点击后直接在对应项目创建新会话并打开，不弹输入框。
**决策**：复用既有 `ClientPort.newSession`（`entry.tsx` 走官方 `uiWorkspace.connectWorkspace` + `openSession`），不新增 RPC 或自建会话创建降级；仅宫格卡片底部常显入口，最近会话链接保留在同行左侧，无会话或隐藏字段时按钮右对齐；本地 `startingSession` 处理禁用、`aria-busy` 旋转图标与「正在创建…」，失败用 Toast；目录异常或归档项目禁用并以 title 说明原因；列表视图不加入口。样式真源改 `docs/ui/ui-directions.html`（含原型卡片与 `message-square-plus` 图标），经 `sync-ui` 生成 `prototype.css`/`prototype-icons.ts`，正式组件 `Home.tsx` 与英文词典同步，并更新 PRD 与 UI 规范。UI 评审原型保留在 `docs/ui/quick-chat-prototype/`，未接入产品构建。
**证据**：`npm run check` 通过（secret-scan 0 命中、typecheck 通过、测试 912 项中 899 通过／13 跳过／0 失败、构建通过，客户端 1853237 字符）；`npm run build` 连续两次 `lib/client.js` SHA-256 均为 `accb27993ce1717c3626f80fa786bc8676795bac356aad80c1dbefad4540d5cb`；新增断言在 `test/home-render.test.ts`（入口数量与目录异常禁用）与 `test/prototype-css.test.ts`（底部动作行、按钮规格与忙碌动画）。`npm run pack` 生成 `dsh-workbase-1.5.0-38a41724.tgz`（1080116 字节）；`CI=true dsh plugin --profile preview add file:D:/Projects/dsh-workbase/dsh-workbase-1.5.0-38a41724.tgz` 退出码 0，preview 的六项 bundles 与七个连接器依赖保留，`dsh-workbase` 依赖改为该包；`preview/node_modules/dsh-workbase` 的 `dist/index.js`（`52d59160…`）与 `lib/client.js`（`accb2799…`）SHA-256 与工作区一致；重启 `dsh --profile preview --no-open --port 34720`（PID 27808）后端口监听正常，未认证 GET 返回 401。
**遗留**：真实宿主页面上点击新建会话整链路、浏览器视觉与触屏表现未验收；列表视图未提供该入口。

### 2026-12-17 · 支持通过 BREAKING CHANGE footer 发布 major 版本

**背景**：项目把「代码重构」定为 minor 后没有任何 type 能触发 major，需要保留显式的大版本通道。
**决策**：`release.config.mjs` 的 `releaseRules` 顶部加入 `{ breaking: true, release: 'major' }`；提交使用会发版的 type（如代码重构）并在正文末尾写 `BREAKING CHANGE: 不兼容说明` 时优先按 major 发版，普通代码重构仍为 minor。`AGENTS.md` 与 `.agents/rules/git-commit-message.md` 补充用法与 workflow 跳过类型的注意事项；`release-changelog.test.ts` 通过真实 `analyzeCommits` 验证 breaking 提交为 major、无 footer 为 minor。
**证据**：`npx tsx --test test/release-changelog.test.ts` 11/11 通过；`npm run check` 通过（secret-scan 0 命中、测试 911 项中 898 通过／13 跳过／0 失败、构建通过，客户端 1850585 字符）。
**遗留**：未执行提交或发版；需要发大版本时仍需先完成该提交再推送 `main`。

### 2026-12-17 · 「代码重构」发版级别调整为 minor

**背景**：用户指定「代码重构」也使用 minor，不触发 major 升级。
**决策**：按项目约定覆盖全局表中的 major：`release.config.mjs` 的 `代码重构` releaseRules 改为 minor；同步更新 `AGENTS.md` 发版表、`.agents/rules/git-commit-message.md` 的 type 表与归类顺序（注明项目约定与全局表 major 的差异），并更新 `release-changelog.test.ts` 断言。
**证据**：`npx tsx --test test/release-changelog.test.ts` 10/10 通过；`npm run typecheck` 通过；`npm run check` 通过（secret-scan 0 命中、测试 910 项中 897 通过／13 跳过／0 失败、构建通过，客户端 1850585 字符）。
**遗留**：未执行提交或发版；历史 CHANGELOG 记录保持原样。

### 2026-12-17 · 发版提交类型对齐全局规范：新增特性与 CI/CD

**背景**：用户要求提交类型与发版级别按全局 Git 提交规范执行：原「新增文件」改为「新增特性」（minor），并新增「CI/CD」（不发版），归类顺序同步强调先判断对外契约是否破坏。
**决策**：`release.config.mjs` 的 `headerPattern` 允许 type 含 `/` 以解析 `CI/CD`，`releaseRules` 改为「新增特性」minor 并显式声明 `CI/CD` 与「样式修改」「其他提交」不发版；`release-notes-writer.mjs` 的章节与旧类型别名同步（`新增文件` 与英文 `ci` 保留历史归类），`release-sync-docs.mjs` 的更新弹窗类型加入「新增特性」并兼容历史「新增文件」；workflow 的预跳过分支补 `CI/CD`；`AGENTS.md` 与 `.agents/rules/git-commit-message.md` 同步全局规则。
**证据**：`npm run check` 通过：secret-scan 0 命中、`tsc --noEmit` 0 错、测试 910 项中 897 通过／13 跳过／0 失败、构建通过（客户端 1850585 字符）；新增解析与发版级别用例覆盖「新增特性」「CI/CD」，定向 `release-changelog`／`help-menu` 21/21 通过。
**遗留**：本次未执行提交或发版；旧类型「新增文件」仅保留在历史 CHANGELOG 与更新弹窗的兼容归类中，不再触发新版本。

### 2026-12-17 · 测试体系收敛：环境能力跳过、拆分 UI 交互与文案样式断言表驱动

**背景**：本机全量测试有 14 项因 Windows 缺少符号链接权限、`sqlite3` 等环境能力失败，`npm run check` 无法给出可用信号；`test/ui-interaction.test.ts` 单文件 2909 行、105 项，且部分纯静态文案／样式断言重复铺开，维护成本偏高。
**决策**：
1）新增 `test/capabilities.ts`，启动时实测文件与目录符号链接、Windows 目录联接及 `sqlite3` 可用性；纯依赖符号链接的用例按能力跳过，混合用例只守卫符号链接子断言，保留原有业务覆盖；`sqlite3` 缺失跳过 SQLite 快照用例。
2）不把失败简单按 `win32` 全跳：把跨平台语义差异分别修正——`link` 冲突接受 `EEXIST|EISDIR`、Windows 不校验 POSIX 权限位、Git 路径按 `path.resolve` 归一化、Windows 目录联接用 `rmdir` 清理，临时目录清理在 `plugin.test.ts` 增加重试以降低 Windows 偶发 `EBUSY`，并探测本机是否真实支持冒号文件名后再构造不可恢复路径用例。
3）把 `ui-interaction.test.ts` 的公共 imports 与 `harness`／`fixture`／终端与语音替身抽到 `test/ui-harness.ts`，105 项按面板拆为 `ui-migration`／`ui-home`／`ui-rss`／`ui-market-extensions`／`ui-connectors`／`ui-overview`／`ui-settings`／`ui-terminal-speech` 八个文件。
4）纯文案、静态 DOM 与 CSS 断言改为表驱动：`prototype-css.test.ts` 15 项合并为 2 项命名用例；`mcp-render.test.ts` 两个空态文案用例合并为表；`settings-render.test.ts`、`rss-panel.test.ts`、`ui-connectors.test.ts` 的重复 includes／match 断言收成数组遍历；核心交互与契约断言未删除。
**证据**：`npm run check` 通过：secret-scan 0 命中、`tsc --noEmit` 0 错、测试 909 项中 896 通过／13 跳过／0 失败（跳过含按能力跳过的符号链接／SQLite／不可表示文件名用例与既有平台跳过），`node build.mjs` 通过（客户端 1850585 字符，与改动前一致）。拆分后 8 个 UI 文件单独运行 105/105 全过；`test/ui-interaction.test.ts` 已删除。
**遗留**：具备符号链接权限与 `sqlite3` 的环境仍会执行被跳过的断言；本次只调整测试，无业务源码改动，未做浏览器视觉与真实宿主复验；改动尚未提交。

### 2026-12-17 · 更新弹窗文案支持从提交正文提取编号修改点

**背景**：用户希望一条汇总提交的更新弹窗直接列出正文里的 5 条修改说明，而不是只显示一行提交标题。
**决策**：`release-sync-docs.mjs` 生成更新条目时优先解析提交正文「2.修改方法：」下的 `1）2）` 编号项，逐条去重并截断到 5 条；没有编号项或直接传已解析提交时仍退回标题提取，不改 CHANGELOG 生成规则。
**证据**：`npx tsx --test test/release-changelog.test.ts test/help-menu.test.ts` 20/20 通过，新增正文编号项与超限截断用例。
**遗留**：本次改动随当前未提交发版提交一起推送后，由 semantic-release 首次按新规则生成 1.5.1 更新弹窗文案，尚未实际发版验证。

### 2026-12-17 · 官方连接器旧版启用自动重装、设置插槽内容解除限宽

**背景**：用户反馈部分官方连接器启用报 `incompatible-version`；统一设置弹窗后官方设置页右侧仍留白。
**决策**：① 启用官方连接器时若宿主返回 `incompatible-version`（或抛出同码错误），按 `listBundles` 的 `installTarget` 版本先移除旧版本、再以 `enabled: true` 安装当前宿主兼容版本；安装失败恢复旧版本并报告原始错误，构建脚本待批准时返回 `pendingBuilds` 走现有确认弹窗，客户端对 `officialToggle` 也接上审批。② 无头浏览器实测官方设置页结构为 `.options > div[data-plugin][display:contents] > div[data-slot][display:contents] > div[data-plugin][display:contents] > section(max-width:720px)`，补充 `>:last-child [data-slot] [data-plugin]>*{max-width:none!important;margin-inline:0}` 穿透插槽包装层，`section` 实测 `maxWidth=none` 且宽度与内容区一致。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts test/settings-render.test.ts` 45/45；`npm run build` 双跑哈希一致（`lib/client.js` 1850585 字符，`D7E2D3E3…`）；`npm run pack` 生成 `dsh-workbase-1.5.0-e0c325bd.tgz` 并装进 `preview`；无头 Edge 实测模型页 `.jrmgQW_section` 的 `maxWidth` 为 `none`。
**遗留**：真实连接器启用时的 pnpm 重装网络流程未在 preview 点击验收。

### 2026-12-17 · 连接授权等待态、宿主设置内容铺满宽度

**背景**：用户反馈点击连接授权后先退回「我的连接」列表，等待几秒才打开授权页；开启统一设置弹窗样式后官方设置内容右侧留白。
**决策**：① 连接确认弹窗点击「连接账号」后不再立即关闭：按钮显示「正在打开授权页面…」并禁用，弹窗保持等待态；授权地址经快照到达后直接在弹窗显示「打开授权页」链接并自动打开页面，只有用户点「稍后」或关闭才返回列表。② 宿主设置外壳选择器补充 `>:last-child>*`，直接覆盖 `.options` 下内容根节点自带的 720px 居中限制（如模型页 section 的 `max-width:720px`），右侧不再留白。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/ui-interaction.test.ts test/settings-render.test.ts test/mcp.test.ts` 148/148 通过；`npm run build` 双跑哈希一致（`lib/client.js` 1850298 字符，`7FF27CA6…`）；`npm run pack` 生成 `dsh-workbase-1.5.0-f1c0e717.tgz` 并装进 `preview` 重启，安装产物哈希与工作区一致。
**遗留**：真实宿主重启后的连接弹窗过渡与宿主设置全页视觉效果未做浏览器截图验收。

### 2026-12-17 · 诊断进度并入按钮、连接器统计计入官方连接、设置弹窗改名

**背景**：用户反馈三项：删除空会话时原提示位置会跳动；连接器统计卡数字不对，应显示已建立连接的数量；「宿主设置弹窗」标题与文案继续优化。
**决策**：① 删除诊断修复过程中的内联「已处理 N / M」提示行，进度并入右上角重新检查按钮文本，操作期间不再插入/移除行造成列表跳动。② 连接器汇总的已连接数加上官方连接器账号 `phase === 'connected'` 的数量，配置数计入非 missing 的官方连接器，异常数计入官方账号不可用或失败。③ 该开关标题改为「统一设置弹窗样式」，说明改为「开启后，宿主设置弹窗改用与工作台一致的底部抽屉；设置项与保存方式不变。」。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts test/settings-render.test.ts test/diagnostic-panel.test.ts` 全过；新增官方连接器计数与无进度行断言。
**遗留**：真实宿主重启后的界面与统计卡数值未做浏览器验收。

### 2026-12-17 · 诊断结果改走 Toast、移除初始化提交规则、优化宿主弹窗与语音朗读文案

**背景**：用户反馈四项：诊断修复结果占一块内联提示，应改 Toast 并在需要操作时于尾部放文字按钮；初始化设置里的「生成提交规则」多余；通用组件「宿主设置弹窗」文案需优化；「语音播报」改为「语音朗读」（含菜单名）。
**决策**：① `Notify` 和根节点 Toast 支持可选 `ToastAction`，有操作时延长显示并在关闭按钮前渲染文字按钮；诊断摘要改走 Toast，失败详情保留内联折叠，重试按钮放进 Toast。② 初始化设置删除提交规则开关与正文编辑，schema 保留对旧扁平／旧当前格式的读取但丢弃 `commitRules`／`commitRuleContent`，服务端初始化不再写 `.agents/rules/git-commit-message.md`、目录与 AGENTS 引用。③ 宿主设置弹窗文案改为说明开启后使用与工作台一致的底部抽屉样式、内容与保存方式不变。④ 通用组件开关与二级菜单统一叫「语音朗读」。
**证据**：`npm run typecheck` 通过；`npm test` 916 项 / 896 通过 / 15 失败 / 5 跳过，15 项均为既有 Windows 符号链接、Git 路径与备份基线；`npm run build` 双跑哈希一致（`lib/client.js` 1849426 字符，`1A47F0D3…`）；`npm run pack` 生成 `dsh-workbase-1.5.0-517d6332.tgz` 并装进 `preview`，重启后安装产物哈希与工作区一致。
**遗留**：真实宿主重启后的界面与 Toast 按钮交互未做浏览器验收。

### 2026-12-17 · 官方连接器启用未授权时不再重复显示同名只读服务器

**背景**：用户截图显示开启 Notion 后列表同时出现官方的 `Notion` 与只读的 `notion` 两条。
**决策**：开启的官方连接器插件会直接向宿主 `mcpManager` 注册同名服务器（Notion 为 `notion`），旧快照把不在自定义配置行里的托管服务器统一列为只读外来连接，于是与官方连接器条目重复；改为从 `officialConnectors` 的 id 与组件行 id 汇总官方服务器名，过滤配置行与托管列表中的同名外来项，自定义连接器与其他外来项不受影响。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts` 28/28；新增「已启用的官方连接器不把同名托管服务器重复列为只读外来连接」用例；`npm run pack` 生成 `dsh-workbase-1.5.0-6835b6eb.tgz`，装进 `preview` 并重启后 `dist/index.js` 为 `D57129D9…`、`lib/client.js` 为 `37C77C3C…`，与工作区一致。
**遗留**：真实页面刷新后的视觉效果未自动截图验收。

### 2026-12-17 · 官方连接器详情改为与技能详情一致的左对齐全宽布局

**背景**：用户反馈连接器详情页内容居中、两侧留白，要求与技能详情布局一致。
**决策**：移除官方连接器摘要的 `.wb-official-summary` 及 792px 居中限宽，内容列 `.wb-official-detail` 去掉 760px `margin:0 auto`，与前后的技能／连接器详情一样使用 `integration-detail-body` 的左对齐全宽内容区；摘要直接复用 `todo-detail-summary skill-detail-summary`，文案左对齐，账号与组件内部结构保留。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp-render.test.ts test/ui-interaction.test.ts` 111/111；`npm run build` 两次 `lib/client.js` 哈希一致（1851169 字符，`37C77C3C…`）。
**遗留**：真实宿主重启后的视觉验收未做；已由样式与结构断言覆盖。

### 2026-12-17 · 修复 1.5.0 更新文案、官方连接授权自动打开、未安装详情与删除归属

**背景**：用户反馈四件事：1.5.0 更新弹窗只有兜底句；官方连接器连接授权不自动打开授权页；未安装的飞书详情报「No such bundle」；诊断永久删除所有会话都报「无法确认会话日志目录归属」。
**决策**：① semantic-release 交给插件的是只有 `message` 的原始提交，旧 `releaseNoteEntry` 只看 `type`/`subject` 导致 1.5.0 落兜底；改为按 `release.config.mjs` 的 `headerPattern` 解析 `message`，并手工恢复 1.5.0 的真实高亮。② 宿主 `lark-cli` 等账号操作的授权页可能晚于启动返回数秒，服务端不再等待 URL 5 秒，改为返回 `operationId`；客户端按快照跟踪本次操作，`authorizationUrl` 出现时自动打开一次；`open` 优先用快照地址在点击事件内同步打开。③ 宿主 `listBundles` 不列未安装的官方连接器（`CONNECTOR_BUNDLES` 不在按需目录），`readBundleDetail` 必抛 `unknown-bundle`；未安装时按官方 plugin-detail 规则从 npm 文件 CDN（jsdelivr→unpkg→npmmirror）读取当前宿主版本的 `locale meta.detail`／README，校验路径不出包、限文档 1MiB／图片 5MiB、跨源重定向不跟随，并把相对图片内联为 data URL；`renderMarkdown` 支持传入 pathImages，已安装图片走宿主 `detail-file` 路由（桌面 `dsh-app://app` 也经宿主词汇允许）。④ Cordis `Service` 把 0.3.0-rc.2 的 `sessionPersistence` 实例 `name` 设为服务名 `'sessionPersistence'`，旧校验只认 `'session-persistence-jsonl'`，所有删除被拒；两种名字都接受，路径归属校验不变。
**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts test/ui-interaction.test.ts test/mcp-render.test.ts test/client-entry.test.ts` 156/156；实测真实 npm CDN `readNpmConnectorDetail('@deepseek-ai/dsh-feishu','0.3.0-rc.2','zh')` 返回 `docs/DETAIL.zh.md` 并内联 `preview.zh.svg`，当前宿主 rc.3 下 Notion 中英文分别返回 `docs/DETAIL.zh.md`／`docs/DETAIL.md`；`npm run build` 通过且双跑 `lib/client.js` 哈希一致（1851270 字符，`60CBECA7…`）。
**遗留**：真实宿主重启后的四场景与界面图片渲染未验收；服务端替身与客户端组件测试覆盖了 CDN 详情、越界路径拒绝与内联图片解析。

### 2026-12-16 · 宿主升级 0.3.0-rc.3：npm 包零代码差异，插件无需适配

**背景**：宿主自动更新到 0.3.0-rc.3（安装器日志显示 `C:\Apps\DeepSeekRuntime` 目录 MoveFileExW error 5 重试后完成），用户问更新了什么、对插件有无影响。
**决策**：不改代码。rc.2→rc.3 的全部 `@deepseek-ai/*` npm 包（dsh 主包与 95 个依赖、插件 devDeps 涉及的 8 个）diff 后只有 `package.json` 版本号与 README 哈希，零源码差异；插件依赖的会话层契约不变：`sessionController.page` 仍是 `@Remote('page')` 弃用别名（`dsh-api-session-controller/src/index.ts:340`，rc.3 与 rc.2 同源），`sessions` 的 `liveEntryFor`/`detachEntered` 仍为私有方法（`dsh-session-store/src/index.ts:700,777`，目录服务不列私有成员，不能据此判缺失）。实际变化只有三处：主包文档（rc.2 的三篇 upgrade-guide：聊天预设限 Web 工具、computer-use 技能默认注册会覆盖同名技能、cua 默认开启）、`dsh-web-app/presets/chat.patch.yml` 聊天预设新增 `optional-working-directory-context` 与 `tool-registry-native`（allow web_search/web_fetch）、桌面壳新增 `desktopFiles.hostDesktop()/applications()`（增量，插件只用 canOpen/open 不受影响）。活体验证：`cordis_inspect` 对 rc.3 活体宿主逐项核对插件消费的全部服务签名（storageDomain/workspaceRegistry/sessionController/modelController/desktopFiles/pluginManager/sessionPersistence/sessionProjections/sessionProjectionCache/sessionData/sessionQuery/workingDirectory/agents/worktrees）一致；插件正在 rc.3 上正常运行。另：本机进程读不了 `C:\Apps` 下的 asar（火绒类过滤，非 rc.3 引入），`check-host.mjs` 在此环境仍不可用。
**证据**：`npm pack` 下载 rc.2/rc.3 成对 tarball 至 `%TEMP%\dsh-rc3-pkgs`，`git diff --no-index` 逐包对比（会话层 8 包 IDENTICAL，其余仅版本号）；目录 spill `C:\Users\yolo\AppData\Local\Temp\dsh-spill-i9uOfU\session-e19f21aa2b53\f405774f6713-cordis_inspect.txt`；安装器日志 `C:\Users\yolo\AppData\Local\@deepseek-aidsh-desktop-updater\installer-logs\directory-failure-20261216-*.log`。
**遗留**：devDeps 与 SDK 声明已对齐 rc.3（同日完成：15 个 devDeps + `compatibility.dsh` 升 rc.3，干净重装 `node_modules`，typecheck 0 错、907 项测试 887 过／15 失败（既有 Windows 环境基线）／5 跳过、双构建幂等且 `lib/client.js` 哈希与升级前相同 `9B142B47…41`，矩阵版本清单换 `["0.3.0-rc.3","0.3.0-rc.2"]`；注意 rc.3 的包 peer 依赖精确 pin rc.3，增量 `npm install` 会 ERESOLVE，需删 `node_modules` 重装）；`sessionController` 目录不列弃用别名一事记入排查经验，以后活体目录缺方法先查是否 @deprecated 或私有，再判破坏。

### 2026-12-16 · 语音播报开关同步官方朗读插件并移除逐条重播

**背景**：继续预发反馈：插件更新弹窗仍被宿主 rc.2 Modal 压窄；用户要求语音播报开关对齐官方插件的开关接口，且回复喇叭与自动播报喇叭重复，希望只保留官方的。
**决策**：① 弹窗宽度：宿主 `.dialog{width:min(380px,100%)}` 单类选择器按加载顺序覆盖工作台宽度，改为 `.wb-plugin-update-dialog.wb-plugin-update-dialog` 双类提特异度，不引入 `!important`。② 开关对齐：`acceptSnapshot` 记录 `speechComponentEnabled` 基线，开关值变化时经 `ctx.remote.pluginManager.setBundleEnabled('@deepseek-ai/dsh-read-aloud-bundle', enabled)` 同步启停官方朗读插件（`PluginManagerPort` 增可选 `setBundleEnabled`）；首次快照只记基线不反向覆盖官方插件页的手动启停，调用失败（无 `pluginManager` 权限、旧宿主）静默保留现状。③ 删 `src/client/SpeechReply.tsx` 及 entry 的 `conversation.chat.assistant-actions` 注册与槽位声明，回复重播交给官方朗读插件（bundle 启用即有官方喇叭），header `SpeechControl` 自动播报保留；`styles.css` 清掉 `.wb-speech-reply` 规则（声波动画只留 auto 选择器），i18n 删「停止播报／重播回复」并更新语音播报开关说明。文档同步：PRD 第13节、UI-DESIGN 语音段。
**证据**：`tsc --noEmit` 0；受影响五文件（client-entry／ui-interaction／settings-render／speech-playback／prototype-css）160/160 全过，原 speech-reply 插槽测试替换为「开关变化经官方接口同步、基线与失败不误触发」；`node build.mjs` 连跑两次 `lib/client.js` 均 1849311 字符、SHA-256 `9B142B47870007D598B7952D2F6039A209CD40CB7B06A5D7E3969B9890241B41`（幂等）。
**遗留**：真实宿主内验证（弹窗宽度、开关同步、官方喇叭替换）需在 preview 界面人工复看；全量 `npm test` 中 14 项符号链接 EPERM 为既有环境基线；未提交。已打包 `dsh-workbase-1.4.1-225b84ed.tgz`（1076253 字节）装进 preview profile 并重启 34720。

### 2026-12-16 · 预发反馈：官方音色选项与一键更新参数

**背景**：预览中用户反馈官方模式音色变成只读文字、看不到可选项，以及插件一键更新报 `client api: pluginManager/listBundles expected 1 argument(s), got 0`。
**决策**：官方模式音色恢复为 Picker，选项取宿主 `snapshot` 的 `provider.voices`，显示名对齐官方（海星（女声）／暗潮（男声）），选择后调宿主 `textToSpeech.configure({voice})` 直接写官方配置（新增 RPC `speech-official-voice`），不改工作台草稿；`listBundles` 按 rc.2 契约传 `{}`。
**证据**：`tsc --noEmit` 0；`test/speech-official.test.ts` 等 11/11；`test/ui-interaction.test.ts` 等 119/119；`npm run build` 两次 `lib/client.js` SHA-256 一致（`CB5ADEDDA341…`）；`dsh-workbase-1.4.1-1424e36f.tgz` 已装 preview 并重启 34720。
**遗留**：真实宿主内点验音色切换与一键更新未由本机自动化覆盖；未提交。

### 2026-12-16 · 语音播报接入官方语音朗读服务

**背景**：用户要求 DeepSeek 官方播报对接官方语音朗读插件：音色与官方一致、授权用官方；官方没有的自动播报与过滤 Markdown 开关沿用工作台自己的。
**决策**：在服务端探测宿主 `textToSpeech` 服务（官方朗读 `readAloud` 只支持已落库消息的按段朗读，无法承接实时逐句流，故用它底层的 TTS 服务）；`provider=deepseek` 时由官方服务解析音色／鉴权并流式产出 PCM，工作台密钥不再必填，也不再发起自有 HTTP／WS；服务缺席（旧宿主或未启用官方朗读）时退回原工作台密钥直连。自动播报仍由工作台开关控制，过滤 Markdown 在发送前用 `speechPlainText` 处理。设置里官方模式下音色只读显示官方当前音色，隐藏密钥输入。
**证据**：`tsc --noEmit` 退出码 0；`npx tsx --test test/speech*.test.ts` 49/49；`test/ui-interaction.test.ts` 103/103；`npm run build` 通过，`lib/client.js` 1849680 字符、连跑两次 SHA-256 均为 `1E7F7913E0F9B38C20806C55F6AB7A62A2F37264071432EFF66EC2BC99B13C1B`。全量 `npm test` 907 项 887 通过 15 失败 5 跳过，其中 14 项为既有 Windows 符号链接 EPERM、1 项为此前已知偶发 C09。
**遗留**：真实宿主内官方 `textToSpeech` 服务与真实音频未验收；desktop/preview profile 仍装旧包，需要重新打包安装；未提交。

### 2026-12-16 · 首页模型选择、骨架屏页头、四项组件兼容与连接详情布局

**背景**：用户报四件事：首页快捷输入框选不了模型；进首页骨架屏时 header 右侧按钮移到左侧；「插件更新／宿主设置弹窗／终端扩展／语音播报」疑与 0.3.0-rc.2 宿主不兼容；连接详情页布局需优化。
**决策**：① 首页模型选择：工作台原先镜像宿主 `conversation.input.model` 槽位到 `workbase.model-selector`，宿主自己的 entry 已声明其子槽位，二次声明确认不了渲染授权，改为不镜像，`NativeComposer` 直接用宿主 `modelDirectories.directoryFor(sessionId)` 提供 `Picker kind="model"`。② 页头：`.app-header .header-actions` 加 `margin-left:auto`，骨架期不渲染 `.sync` 时也靠右；有 `.sync` 时两者都 auto 会分走空隙，补 `.sync+.header-actions{margin-left:0}`。③ 宿主兼容：设置弹窗被 `data-document-portal` 包了一层，`body>div:has(>[data-shortcut-modal="settings"])` 改 `div:has(>…)`；rc.2 终端 face 不再带 `hooks.theme`，`ColoredTerminal` 只校验 `view`/`keyedHooks` 并自传 palette；插件更新入口包进 `remoteAccess.whenAccess('pluginManager/listBundles', …)`（旧宿主无该服务时直接安装）；语音播报 header 注册包进 `ctx.slots.inject('conversation.session.header.utilities', …)` 等声明。④ 详情布局：官方连接器内容／账号／组件统一进 760px 居中列 `.wb-official-detail`，状态行 `.wb-official-summary` 792px，并删掉与账号行重复的连接状态。
**证据**：`tsc --noEmit` 通过；定向测试 178/178（mcp-render／settings-render／native-composer／client-entry／plugin-update／ui-interaction），原型 CSS 23/23；`node build.mjs` 连跑两次 `lib/client.js` 同为 1845526 字符、SHA-256 `34C2F83E65436A71208E881E234F1A936AEC5967427E703C9B0553E60AA92DB7`。全量 `npm test` 未跑完，既有 14 项符号链接 EPERM 属环境基线。
**遗留**：浏览器视觉与真实宿主行为未验证（当前 desktop/preview profile 仍装旧包），四项需重新打包安装后复看；未提交。

### 2026-12-16 · 官方连接器详情展示官方文档、账号操作与组件

**背景**：用户要求工作台里的官方连接器详情「和官方的详情页内容保持一致」。官方插件详情页正文来自 bundle 的本地化 DETAIL 文档（Notion 的 `docs/DETAIL.zh.md` 只有一张 `preview.zh.svg` 大图），下面还有官方账号区（状态/说明/按钮）和 bundle 组件列表，只显示标题与描述不够。

**决策**：详情弹窗读取 `pluginManager.readBundleDetail(packageName, language)`，用 `api.renderMarkdown` 渲染；相对图片改写到宿主 `/api/plugin-manager/detail-file?bundle&document&path`。账号区按 `connectorAccounts` 的完整 display 映射（title/hint/status/detail/buttons/notes/failure/confirm），start/cancel/open 按钮走新增 `officialAccountAction`；组件区用 bundle.rows 的本地化标题、说明、模块名和运行态。不内嵌官方 React 组件，不复制官方页面骨架；没有详情文档或宿主能力缺失时给出明确空态/错误。

**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts test/mcp-render.test.ts test/ui-interaction.test.ts` 132/132 通过；全量 `npm test` 902 项、883 通过／14 失败／5 跳过（14 项为既有 Windows 环境基线：symlink EPERM、spawn sqlite3 ENOENT、Git 路径格式与 EBUSY 等）；`npm run build` 通过（`lib/client.js` 1844359 字符）；`npm run pack` 生成 `dsh-workbase-1.4.1-8fc6b9e5.tgz`，`CI=true dsh plugin --profile preview add file:...` exit 0（pnpm 显示 +1/-4 后 `preview/package.json` 的 9 个 bundle 与 7 个连接器依赖仍在）。preview 在 34720 重启后，工作区与 `preview/node_modules/dsh-workbase` 的 `dist/index.js`（`79E7959B...`）和 `lib/client.js`（`59899C99...`）哈希一致；快照 7 个官方连接器都带 `components`，已启用的 5 个带完整账号 display（notion：phase=disconnected、title=Notion 账号、buttons=连接 Notion）；`officialDetail('@deepseek-ai/dsh-notion','zh-CN')` 返回 `docs/DETAIL.zh.md`（markdown 为 `![...](preview.zh.svg)`），对应 `detail-file` 图片 URL 返回 200、`image/svg+xml`、107200 字节；`feishu` 为 connected，其余已启用连接器为 disconnected。

**遗留**：浏览器里实际打开详情页的视觉/图片细节未由自动化截图验证；未提交、未发版。

### 2026-12-16 · 官方连接器名称打开工作台连接详情

**背景**：用户指出官方插件页里的连接器点开后能看到官方安装页，要求工作台「我的连接」里的官方连接器名称也能点开；最初接的是宿主 `pluginNavigation.openBundle(packageName)` 跳到官方插件页，用户随后明确「不是让跳转到官方页，是我们自己的连接器详情页，内容显示官方的」。

**决策**：撤回 `pluginNavigation` 接线（`entry.tsx`、`api.ts` 与对应测试恢复原样），不跳转到官方页。`McpPanel` 的官方连接器名称改为按钮，点击后打开工作台自己的连接器详情（沿用已有 `ModalFlow` 二级页）：只展示官方 bundle 的本地化 `title`/`description`（服务端从 `pluginManager.listBundles` 的 `meta` 传入）与官方账号 `phase`／`activation` 文案；没有就返回明确的不可用说明。行内启用开关、官方账号弹窗、自定义连接器与市场交互不变。`docs/PRD.md` 与 dev-log 当前实现行同步改为「工作台自己的连接详情」。

**证据**：`npm run typecheck` 通过；`npx tsx --test test/mcp.test.ts test/mcp-render.test.ts test/ui-interaction.test.ts test/client-entry.test.ts` 150/150 通过；全量 `npm test` 901 项、882 通过／14 失败／5 跳过（14 项为 Windows symlink `EPERM`、`spawn sqlite3 ENOENT`、Git 路径格式与 `EBUSY` 等既有环境基线）；`npm run build` 通过（`lib/client.js` 1836097 字符）；`npm run pack` 生成 `dsh-workbase-1.4.1-615a36f3.tgz`，`dsh plugin --profile preview add file:...`（`CI=true`）exit 0；preview 在 34720 重启后，`node_modules/dsh-workbase` 与工作区的 `dist/index.js`（`EF0A5F9B...`）和 `lib/client.js`（`B59D2816...`）SHA-256 一致，RPC 快照的 `officialConnectors` 已带本地化 `title`/`description`，7 个官方连接器 bundle 全部保留。

**遗留**：未做浏览器自动化点击截图；`dsh plugin --profile preview add` 会重写 profile 的 bundles，丢掉未由当前包携带的连接器（本次 feishu/wecom/dingtalk 被移除，已用 `officialToggle` 恢复），以后预发部署需核对 bundle 列表。改动未提交、未发版。

### 2026-12-16 · 官方连接器启用后卡在 checking 不弹授权

**背景**：工作台里打开官方连接器开关后，不出现官方那套连接账号授权弹窗。preview 实测 `snapshot.officialConnectors` 的 feishu／wecom 账号一直 `checking`；官方 `ConnectorAccountActivationEntry` 只在账号 `disconnected` 时渲染弹窗。

**决策**：根因是 Cordis 的 `ctx.get()` 每次都返回新的追踪代理（`getTraceable`），`startAccountsWatch()` 用 `this.accountWatchService === accounts` 判断是否已在监听永远失败，每次 snapshot 都会新建 `accounts.watch()`。而官方 `ConnectorAccounts.watch()` 每个新订阅都会对每个账号调用 `source.refresh()`，1.5 秒轮询不断重启检查，phase 永远停在 `checking`（旧 listeners 还在泄漏）。改为不比较服务对象身份，只保留一个 `accountWatch`。

**证据**：`test/mcp.test.ts` 新增「官方账号服务每次解析为新代理时仍只保留一个监听」，22/22 通过；`npm run typecheck` 0 错；`npm run build` 通过。预览包装到 `preview`（`dsh-workbase-1.4.1-6787c0a3.tgz`）并重启 34720 后，同一轮进程内账号状态稳定为 feishu connected、wecom／dingtalk／notion／tencent-meeting disconnected，不再卡 checking；`node_modules/dsh-workbase` 两端产物与工作区 SHA-256 一致。

**遗留**：只回放了服务端的账号状态与客户端条件分支，未用浏览器实际点开关截图；已连接账号不会弹连接提示（与官方一致），未连接账号在启用回调后由 `McpPanel.tsx:138-147` 打开弹窗。改动未提交。

### 2026-12-16 · 预发 profile 合并为 preview

**背景**：预发环境同时存在 `workbase-pre` 与 `workbase-preview` 两个 profile：主题、默认预设与 AKShare MCP 在 pre，部分官方连接器只在 preview 启用。用户要求合并为一个 `preview` profile，并约定以后打包到预发就装在 `preview` 里。

**决策**：以 `workbase-pre` 为底（保住 `cordis.patch.yml` 的字号 11／light 主题、默认预设 `standard` 与 `mcp-server-AKShare` 行）改名为 `preview`；纳入 preview 启用的连接器 bundle（wecom、dingtalk、notion、tencent-meeting），保留 7 个官方连接器依赖与 `dsh-workbase`；去掉 `dsh-fairy-next`（0.2.0 的 engines 不接受 `0.3.0-rc.2`，宿主启动时只会跳过）。旧 `workbase-pre` 的配置与整个 `workbase-preview` 目录留在 `C:\Users\yolo\.dsh\profile-backups\merge-20261216\`。约定写入 `AGENTS.md` 出包段：以后预发包装在 `preview`。

**证据**：`npm run pack` 生成 `dsh-workbase-1.4.1-108a8029.tgz`（exit 0）；`dsh plugin --profile preview install --no-frozen-lockfile`（需 `CI=true`）exit 0；`dsh --profile preview --no-open --port 34720` 启动成功，RPC `extensions` 的 mcp `snapshot` 显示 AKShare connected、7 个官方连接器 installed（wecom／dingtalk／tencent-meeting／notion enabled）、市场来源存在；`node_modules/dsh-workbase` 的 `dist/index.js` 与 `lib/client.js` SHA-256 均与工作区构建一致。`profiles/` 下现为 `desktop`、`preview`、`web`。

**遗留**：profile 合并属本机环境整理，未提交源码、未发版；旧 profile 目录保留作备份，不再启动。

### 2026-12-16 · 官方连接器安装按宿主版本回退，构建脚本需弹窗确认

**背景**：用户反馈「我的连接」里点官方连接器的「安装」没有效果。实际点击后服务端报「官方连接器未在当前宿主提供」：rc.2 宿主 `listBundles({names})` 对 7 个官方连接器查不到目录条目，拿不到 `installTarget.spec`；官方客户端自身在拿不到时用 `getDshRuntimeVersion()` 拼 `name@version`。另外部分连接器带构建脚本（如飞书依赖 `@larksuite/cli@1.0.100`、腾讯会议依赖 `@tencentcloud/tmeet@1.1.3`），官方 `installBundle` 拒绝直接安装并返回 `packageResult.kind='build-blocked'` 与 `pendingBuilds`，需要带 `approvedBuilds` 重试。

**决策**：服务端 `officialConnectors` 找不到 `installTarget` 时按 `name@${getDshRuntimeVersion()}` 生成 `installSpec`，`officialInstall` 接受可选的 `approvedBuilds` 原样传给 `installBundle`；返回 `build-blocked` 时把 `pendingBuilds` 交回客户端。`McpPanel` 收到待批准项时打开「确认安装」弹窗列出构建脚本，确认后带批准列表重试；新增文案补 `i18n-en.ts`。

**证据**：`npx tsx --test test/mcp.test.ts` 20/20（含新增目录缺条目回退、构建脚本审批两条）；`npx tsx --test test/mcp-render.test.ts test/ui-interaction.test.ts` 108/108；`tsc --noEmit` 通过。预览 profile 实测：官方列表无目录条目时 `officialInstall` 返回 `pendingBuilds:["@larksuite/cli@1.0.100"]`，带批准后安装成功；`@deepseek-ai/dsh-tencent-meeting` 经面板「确认安装」弹窗（列出 `@tencentcloud/tmeet@1.1.3`）安装并快照为 enabled。`npm test` 全量 898 项 / 878 通过 / 15 失败 / 5 跳过，其中 14 项为既有 Windows 符号链接、Git、SQLite 等基线；余 1 项为取消计时竞态（`queue`/`handle` 直接抛出找不到 `AbortError`，应统一「请求已取消」），已修复并单独复跑 20/20。

**背景**：用户反馈「1. 连接器市场怎么没数据了 2. 我的连接菜单显示官方的连接器 3. 添加连接和导入对接官方的添加和导入，字段使用官方的字段，将我们添加和导入弹窗内容区域的字段更新为官方的字段」。
**决策**：① 从 HEAD 恢复 `src/server/mcp-market.ts`、`src/server/mcp-market-cache.ts` 与 `test/market.test.ts`，`McpManager` 继续持有 `market` 缓存并处理 `source*`/`market.cached`/`market`（来源数据仍存 `workbase/mcp-market.json`）；`snapshot.sources` 与市场候选恢复。② `connectors` 的 7 个官方连接器（feishu、wecom、dingtalk、tencent-meeting、notion、tencent-docs、linear）以 `id: official:<packageName>` 列入 `snapshot.connections`：`pluginManager.listBundles({names})` 判定 missing/installed/enabled，安装 `installBundle(name@version,{saveExact:true,expected})`，启停 `setBundleEnabled`，结果 `restartRequired` 提示重启；每个操作后刷新。③ `shared/mcp.ts` 增加官方草稿字段（`McpDraftRow`/`McpServerDraft`）与官方导入视图类型（`McpImportSourceView`/`McpImportPick`/`McpImportOutcome`）；`McpPanel` 只改添加/导入弹窗内容区：添加表单按官方 `ServerDraft` 字段（名称、连接方式 URL／本地命令、认证无／Bearer 令牌／OAuth、令牌（密码框，已存留空不变）、Client ID、Scope、请求头行含「作为密钥」、启动命令、参数行、环境变量行、工作目录），提交 `draft`；导入页签改为进入时调用 `scanImports`，按来源列出条目与官方 blocked/disabled 标记，勾选后 `importServers({picks})` 并展示逐条结果，读取失败可重试。④ `server/mcp.ts` 适配器写入官方草稿时把明文头/环境变量/敏感参数转换为密钥行（官方凭据库），已有 `${credential:...}` 引用沿用；`save` 不再接受旧 JSON 导入内容，导入走官方 `importServers`；`tool` 仍返回不提供；`scope=project`/`injection=session` 仍拒绝。⑤ 新增文案补 `src/client/i18n-en.ts`；`docs/PRD.md` §10.3 与开发日志当前状态更新为最终形态。
**证据**：`npm run typecheck` 0 错；`npx tsx --test test/mcp-render.test.ts test/extensions.test.ts test/settings-render.test.ts test/ui-interaction.test.ts` 127/127 通过；`npx tsx --test test/mcp.test.ts` 18/18 通过；全量 `npm test` 896 项 / 877 通过 / 14 失败 / 5 跳过，14 项均为既有 Windows 环境基线（备份/Git/符号链接/迁移）；`npm run build` 连跑两次 `lib/client.js` SHA-256 均为 `5D484E73688180B530633D379A624D4A028362F6D599B112E264549D791E61D4`、`dist/index.js` 均为 `85A6A1423D1F8667A511832B2D07452AD3164FA4E0CB93D3E26DBEF312CD710F`。
**遗留**：未提交、未发版；官方连接器的真实安装/启停、插件市场只由替身测试覆盖；`mcp-market.ts` 恢复后仍为工作台自有实现，与官方范围无对应；`npm run host:check` 未重跑，真实宿主与浏览器未验证。

### 2026-12-16 · 连接器改接宿主官方服务，移除工作台自实现

**背景**：用户先确认「按官方走，放弃按项目作用范围与按会话授权的细粒度；添加、导入入口都对接到官方接口，移除我们自实现的」；实现中途改成新的三页签面板后，用户再次明确「你怎么把前的 ui 也改了，ui 保持原样，对接官方接口即可」。于是 `McpPanel.tsx`、`ExtensionSettings` 等客户端界面先还原为原版，只在服务端接官方服务（随后同日的下一条日志又按新要求恢复市场、列官方连接器、改添加/导入弹窗字段）。
**决策**：① 删除 `src/server/mcp-host.ts`、`mcp-oauth.ts`，不再读写 `workbase/mcp.json` 与 `WbMCP` 凭据引用；市场来源/缓存（`mcp-market.ts`、`mcp-market-cache.ts`、`mcp-market.json`）后来按下一条日志恢复，不属于本步最终移除范围。`src/shared/mcp.ts` 恢复旧 92 行契约，之后追加官方草稿/导入类型。② `src/server/mcp-form.ts` 提供 `McpDraftRow`／`McpServerDraft` 类型与官方草稿构造校验的接线。③ `src/server/mcp.ts` 实现旧契约适配器：`snapshot`/`summary` 读 `connectors.watchServers` 自定义行并把 `mcpManager.list()` 状态映射为旧 `McpState`；`save/toggle/remove` 走官方 `connectors.saveServer/removeServer/setServerEnabled`（带最新 revision，冲突/拒绝转中文说明）；旧配置头/环境变量/敏感参数转成官方密钥行（`MCP_<SERVER>_<FIELD>` 引用，`${credential:REF}`、`Bearer ${credential:REF}`），已存在引用可沿用，不支持跨条目引用；名称按官方校验，description／超时／自动重连／注入等官方无对应字段忽略，`scope: 'project'` 与 `injection: 'session'` 保存时拒绝；`oauth/cancelOAuth/refreshToken/reconnect/clearCredentials` 桥接 `mcpManager.startAuthorization/cancelAuthorization/restart` 与 `credentials.unset`；`export` 脱敏输出旧格式；`tool` 抛「官方连接器不提供工具级开关」。④ 官方 bundle/继承行的服务器若不在自定义行中，以 `foreign` 只读条目显示（后来官方 bundle 成为可安装/启停的官方连接器条目，见上一条日志）。⑤ 宿主服务缺失时 `capabilities.connection=false` + issue，读取返回空并说明，不回落到旧自实现。⑥ `extensions.ts` 的 `McpManager` 构造改为 `new McpManager({ ctx, home })`（market 仍需 home 与 ctx）。
**证据**：`npx tsc --noEmit` 无输出；`test/mcp.test.ts` 重写为 19 项（旧 UI 契约 + 官方服务替身），全过；还原被新 UI 改写的 `test/extensions.test.ts`、`test/mcp-render.test.ts`、`test/settings-render.test.ts`、`test/ui-interaction.test.ts` 到 HEAD，四文件 127 项全过；`npm test` 897 项 / 878 通过 / 14 失败 / 5 跳过，失败均为既有 Windows 环境基线（符号链接 EPERM、sqlite3、Git 初始化路径分隔符、备份类）。PRD 恢复为旧 UI 需求并在 §10.3 顶部加 2026-12-16 覆盖段。rc.2 官方服务契约依据 `D:\Projects\_dsh030` 下源码核对（`client-ui-connectors` 的 `connectors` 服务、`mcp-manager` 的 `list/restart/startAuthorization/cancelAuthorization/signOut` 状态、`credentials` 的 `set/unset`）。`server/host.ts` 等本仓库宿主能力接线未改。
**遗留**：未提交、未发版；`npm run host:check` 未重跑，真实宿主与浏览器行为未验证。旧扩展配置 `extensionConfig.mcp` 字段与旧面板的按项目作用域／工具开关入口仍在读但后端拒绝或返回空；官方服务实机保存、授权、冲突只由替身测试覆盖。§10.3 中 2026-11-21 的历史需求与覆盖段有冲突，以覆盖段为准。

### 2026-12-16 · 聊天模式文案、技能统计「—」根因与官方连接器对接方案

**背景**：用户在 0.3.0-rc.2 预览里反馈三件事：模式下拉框把内置 `chat` 预设显示成原始 `chat`；总览技能统计卡不显示数量（显示「—」）；连接器要对接官方 `@deepseek-ai/dsh-client-ui-connectors`（添加、导入、官方已有连接器都要），先给方案。
**决策**：① `src/server/host.ts` 的 `catalog()` 在 `builtInText` 补齐宿主内置键 `chat`（官方 `packages/preset/agent-preset-registry/src/display.ts:17-23` 的 `BUILT_IN_PRESET_KEYS` 含 chat），文案与官方 `packages/client/ui-agent-preset/src/client/locales.ts:115-117` 一致；`src/client/i18n-en.ts` 补两条英文。② 技能统计「—」不是宿主接口变更：`~/.agents/skills/ponytail/README.md`（技能包目录里的附属 Markdown）被 `SkillsManager.discoverSourceNow()` 当作外部技能候选并解析失败，宿主快照因此 `complete=false`，`summaryNow()` 的 `checkedAt` 保持 null、计数为 null。规则收敛为：来源根散装 `.md`（depth ≤ 1）或任意目录下的 `SKILL.md` 才算技能；不放宽 `providerCandidates` 的 complete 语义（试过，破坏宿主契约，`test/skills-registry.test.ts` 4 条失败后回退）。③ 连接器方案（未实施）：rc.2 官方插件在宿主注册 `connectors` 服务（`Context.connectors: Connectors`，方法 `watchServers` 流 / `saveServer` / `removeServer` / `setServerEnabled` / `scanImports` / `importServers`），官方 7 个连接器 bundle（feishu、wecom、dingtalk、tencent-meeting、notion、tencent-docs、linear）的安装/启停/更新走 `pluginManager.listBundles` / `setBundleEnabled` / `installBundle`；工作台服务端在能力探测后桥接为自己的 RPC，客户端 `McpPanel` 增加官方连接器区，并把自定义服务器增删改、开关、导入统一走官方服务（真相源从 `~/.dsh/workbase/mcp.json` 迁到 profile 行）。宿主缺少该能力时保留现有自实现；同一服务器不得两边同时启动（避免工具重复注册）。官方连接器是 profile 级、没有工作台现有的按项目作用域与按会话授权，取舍待用户确认。
**证据**：`npm run typecheck` 0 错；`npm test` 928 项 / 906 通过 / 15 失败 / 7 跳过，失败集与既有 Windows 环境基线一致（符号链接 EPERM、Git 初始化、sqlite3、市场文件 mode）；`node build.mjs` 连跑两次 `lib/client.js` 均 1828794 字节、SHA-256 `337EB3582C2EA9F91DE3F9AF5079FB5751B0A9D8AD39939E75BEBD187CA2C0E6`，`dist/index.js` 均 2851409 字节、SHA-256 `AA76733CC0E26E5ED35CF6F32686BB6F40AF712BCF2678689ECCEC309BB23767`（幂等）。真实预发：`dsh-workbase-1.4.1-b719d681.tgz` 装进 `workbase-pre`，`dsh --profile workbase-pre --no-open --port 0` 起在 `http://127.0.0.1:54959/?token=62bLBjvS-Ex44CJI5NAI62vIGBqfJFoXkv6_26-hdcI`，headless Edge CDP（`.agents/tmp/cdp2.mjs`）打开概览：技能卡 140（原为「—」）、技能面板无 README 异常行；模式菜单显示 聊天模式／标准模式／PTC 模式／极简模式／创造模式，无 `chat`（截图 `.agents/tmp/fixed.png`、`.agents/tmp/mode.png`）。
**遗留**：未提交、未发版；desktop profile 仍装 registry 1.4.1，正式桌面要生效需重装新包并重启；连接器对接只出方案未写代码；`discoverSourceNow()` 不排除来源根目录下散装的 README.md（仍然可能被当候选）。

### 2026-12-16 · 宿主 0.3.0-rc.2 兼容：模型目录改到 modelController，缓存维护接口收窄

**背景**：用户把 DSH 升到最新版后，工作台输入卡红字报 `ctx.sessionController.modelCatalog is not a function`、模型选择只剩默认项。要求核对最新版变化并检查本插件兼容性。
**决策**：以 `0.3.0-rc.2`（npm 上 `@deepseek-ai/dsh-*` 最新版，下一个 rc 前最近的是 `0.3.0-rc.1`）为适配目标：①模型目录改探测 `ctx.get('modelController').catalog()`（`dsh-api-settings-controller` 的 `ModelController`），保留旧 `sessionController.modelCatalog` 兜底；②目录打开改用 `desktopFiles.canOpen/open`，保留旧 `sessionController.canOpenWorkspacePath/openWorkspacePath` 兜底；③`sessionProjectionCache` 只剩 `checkpointRowsFor/checkpointRowsForHeader/write`、`sessionProjections` 没有 `restore`、`SessionHandle` 不再给合并读，故删除 `rebuildWithinQueue` 与缓存行删除，`capabilities().cache` 恒为 false，空会话复核改 `sessionData.open(id,{mode:'read'})` + `sessionProjections.getProjections(data,['sessionListMetadata'])`，列表缓存检查改 `getProjectionsFromCache(header,['sessionListMetadata'])`；④MCP 工具注册改走 `AgentToolRegistry.set(agent,names)`、连接状态用 `McpClientHost/connectionStatusIn`；⑤客户端最小修正 React 19 类型（`useRef<T>()` 需初值、`inert` 改布尔）与 `MessageId` 从 `dsh-llm/types` 导入。不把宿主 `engines.node`（`^24.22.3 || >=26.13.1`）抄进包声明：本仓库构建/测试与 CI 仍在 Node 22。
**证据**：`npm run typecheck` 0 错；`npm test` 927 项 / 905 通过 / 15 失败 / 7 跳过，失败集与既有 Windows 环境基线一致（符号链接 `EPERM`、Git 初始化、sqlite3），其中诊断与维护定向测试全过；`node build.mjs` 连跑两次 `lib/client.js` 均 1828372 字节、SHA-256 `5EE61484CC8F59C2B1119A17CCC60F9B53C3A64A129A4428A4F6EB460B937099`（幂等），`dist/index.js` 2851061 字节、SHA-256 `21976D7D457E8A79C43798C8A97CCE99D51A31D4289843E0A74446C51AC5A512`；rc.2 源码核对依据 npm 包（`@deepseek-ai/dsh-client-api-session-controller@0.3.0-rc.2`、`@deepseek-ai/dsh-client-api-workspace@...`）与 `docs/upgrade-guide/v0.2.3-alpha.*` 指南，未从已安装桌面包提取。
**遗留**：未打包安装、未重启真实宿主。`npm run host:check` 已试跑但本机是 Windows、脚本按 macOS 应用包布局读取应用包（阻断项为 `/Applications/DeepSeekRuntime.app/Contents/Resources/app.asar` ENOENT，报告写 `docs/ui/verification/host/report.md`），未得到有效结论；`check-host.mjs` 的必查方法清单已同步为 rc.2 公开入口（`getProjections/getProjectionsFromCache/summaryKeys`、`checkpointRowsFor/checkpointRowsForHeader/write`、`sessionData.open`、`modelController.catalog`、`desktopFiles.canOpen/open`），`test/host-check.test.ts` 4／4 通过；`npm run matrix` 未跑。真实界面（模型菜单、项目右栏、MCP 工具）与删除/恢复流程未验收。缓存修复入口在新宿主上主动不可用（`capabilities().cache=false`），诊断面板的缓存修复文案保留但不再可达。诊断测试里的两个旧用例（缓存重建、缓存删除钩子）随能力移除删除，Windows 符号链接用例仍为环境失败。

### 2026-12-06 · 旧安装读不了新存储：首页 404 的根因与本地重装

**背景**：本地进入工作台首页报 `transport failure for /api/workbase/dispatch: HTTP 404`；客户端只有 1.4.0+ 才把这一种 404 翻成「工作台服务端未加载」，桌面 profile 装的是 registry 1.3.7（12/4 构建），所以显示原始英文。
**决策**：判定为本地安装落后，不是本仓库缺陷——`dsh_workbase.json` 的 `global` 已被 12/5 之后的构建写成新形状（`projectInitialization.create/existing` 分组），HEAD 的 `projectInitializationSchema` 是 current／flat／legacy 的 union，能读旧数据；反向（旧代码读新数据）无法在旧代码里修，只能重装。未手改存储（删字段能让旧包启动，但会丢新格式信息），也未改源码。
**证据**：隔离 HOME 用 desktop 的 22 bundle 列表启动 web 宿主，旧 1.3.7（12/4）报 `dsh-workbase (dsh-workbase): DomainError: domain 'dsh_workbase': stored global does not match its schema`（ZodError `invalid_union`，paths `basic`／`agent`／`git`／`commitRules`），`ctx.storageDomain.open` 在 `dist/index.js` 的 `apply` 里抛出，后面的 `connection.fetch.register('/api/workbase/dispatch')` 从未执行；同一份数据换 `dsh-workbase-1.3.7-f87a5662.tgz` 与 `dsh-workbase-1.4.1-9859c37e.tgz` 启动后 dispatch 均返回 200。桌面 app 的 `plugin-operations/operations.jsonl` 在 2026-12-06T03:16:14Z 记录 `application:"failed"`／`operation-error`，与此一致。修复：`pnpm add file:D:/Projects/dsh-workbase/dsh-workbase-1.4.1-9859c37e.tgz` 到 desktop profile，`node_modules/dsh-workbase` 已是 1.4.1、profile 依赖改为该 file 规格、客户端含 404 翻译，`dist/index.js` SHA-256 与验证用 tarball 一致。
**遗留**：需重启桌面应用才生效，重启后 `host:check` 与首页 snapshot 未复验（重启会结束当前会话）；旧安装遇到新存储时表现为「整个插件不激活、客户端仍加载」，只能以 404 出现，建议向 DSH 反馈在 boot 阶段以可读错误替代静默未激活。降到 1.3.7 及更早构建会再次 404。

### 2026-12-06 · 菜单子菜单改浮层卡片，发版日期修正为 ISO

**背景**：菜单里的二级项原来是缩进列表，展开会把父菜单撑长、也看不出层级；发版脚本写更新弹窗日期时用 `String(committerDate).slice(0, 10)`，而 semantic-release 传进来的是 Date 对象，1.4.0 的 `release-notes.json` 因此落成「Sun Dec 06」，本地格式断言直接失败；CI 对「文档修改：…同步版本标记」的提交跳过检查，没法拦住。
**决策**：子菜单改成 `position: fixed` 的独立卡片，右侧放不下翻到左侧、并夹在视口内 8px，定位在 `ui.tsx` 的 `useLayoutEffect` 里算；样式只改真源 `docs/ui/ui-directions.html`，`prototype.css` 由 `sync-ui.mjs` 生成。日期抽成 `releaseDate()` 统一处理 Date 与字符串，并补一条断言，修好 1.4.0 那条记录。
**证据**：`npx tsc --noEmit` 0 错；`npm test` 929 项 / 906 通过 / 16 失败，失败集与既有基线同一批环境项；`npx tsx --test test/release-changelog.test.ts test/help-menu.test.ts` 19 项全过。
**遗留**：浮层按视口定位、没有按工作台面板边界夹取，面板贴窗口右侧时可能浮到面板外；真实宿主里尚未截图核对。

### 2026-12-06 · 宿主设置弹窗换工作台抽屉外观（其他组件新增开关）

**背景**：用户要求「在设置-其他组件再加一个组件，功能就是优化宿主的设置弹窗，布局和交互和工作台设置一样」，先出 UI/UX 方案再实现；方案确认后要求直接落正式代码。宿主设置外壳（`@deepseek-ai/dsh-client-ui-settings-general`）是居中 800×800 弹窗，与工作台底部抽屉（顶部 50、左右 50、最宽 1580、顶部 16px 圆角、底边贴齐）差别明显。
**决策**：只重绘外壳、不重做内容——宿主设置页没有替换外壳的公开插槽（只有 header／section／icon／action／close／launcher 座位），复刻九个页面等于双份维护并要重接身份、充值、插件安装流程，方案 B 已否决。开关放「其他组件 → 通用组件」，位置在「终端扩展」之后、「语音播报」之前，默认关闭；`preferences.hostSettingsShell` 经 `preferenceFields` 与 `saveSettings` 双向持久化，`entry.tsx` 的 `acceptSnapshot` 把它投影成 `<html data-wb-host-settings="on">`（portal 到 body 的弹窗才拿得到），样式 effect 的 cleanup 负责清掉。样式只认语义锚点（`body>div:has(>[data-shortcut-modal="settings"])`、`>nav`、`>div:first-child`、`:nth-child(3)`、`:last-child`、`nav button[aria-current="true"]`），不碰 CSS Modules 哈希类名；整段包在 `@supports selector(:has(*))` 内，开关在 `CSS.supports` 不可用时禁用并说明。颜色全带兜底值，宿主未注入 `--dsw-*` 时也不会退化成透明（隔离夹具里正是这样发现的）。767px 及以下宿主会强制全屏并横排导航，这里用同宽媒体查询压回抽屉（标题 60、导航横排可滚动、内容 20/18），并把导航按钮的 `width` 从 100% 改回 `auto`，否则每项占满整行。视觉基线新增 `docs/ui/host-settings-drawer.html`（改造前/后同页切换），规范例外写进 `docs/UI-DESIGN.md` §0（含不改 `prototype.css` 的理由：这些规则是宿主作用域，不能进 `@scope(.wb)` 的生成物）。
**证据**：`npm run typecheck` 0 错；`npm test` 928 项 / 905 通过 / 16 失败，失败集与基线（926 项 / 903 / 16）完全一致的既有环境项（Windows 符号链接 `EPERM`、Git 初始化、市场缓存、迁移与备份链接、原生分发链接），新增 2 条用例（`test/settings-render.test.ts` 的开关位置与「只锚语义节点、包在 `:has()` 内、不出现宿主类名」，`test/store.test.ts` 的持久化回读）由红变绿；`npm run build` 连跑两次 `lib/client.js` 均 1824371 字节、SHA-256 `BFBE0FE3594CB9E411A29B240EE03938B5AAF32288C92C9ECC4DA7BC442D2BB6`（幂等），`dist/index.js` 2785131 字节、SHA-256 `EB70DA07EDD4495ADEDFD39A9726816F4AF01D4ACF4F4D96FFEF7450ADF3EA4B`。视觉验证用 headless Edge 把真实 `src/client/styles.css` 套在按宿主 DOM 顺序搭的隔离夹具（`docs/ui/verification/host-shell-fixture.html`）上，1440×900 与 600×900 都得到预期抽屉；夹具截图 `docs/ui/verification/host-shell-real-after-{1440,600}.png`。
**验证与修复（同日晚）**：装进预发 profile `workbase-pre`（`dsh-workbase-1.3.7-2d0a5e7a.tgz`）后真实宿主暴露三处问题，均已修：① 宿主的 `grid-template-areas` 名字也会被 CSS Modules 改写（实测子节点算得 `grid-area: AnXs9G_title`），照抄 `"title header"` 让四个子节点全部落到隐式列，面板缩成右下角约 300px 小块——改成 `grid-template-areas:none` + 按行列线显式定位（`>div:first-child` 1/1/2/2、`>nav` 2/1/3/2、`:nth-child(3)` 1/2/2/3、`:last-child` 2/2/3/3），窄屏同理；② 宿主 767px 以下是 `position:absolute` + `height:100%` + `box-sizing:content-box` + `padding-top:50`，抽屉会从视口下沿再溢出 50px，而它的媒体查询特异性 (0,3,1) 高于本块 (0,2,2)，所以只有 overlay 的 `position/inset/height/box-sizing` 用 `!important`（注释说明是宿主覆盖）；③ 宿主的 `.header` 定死 54px，需显式 `height:72px` 才与标题行同高。用 CDP 驱动 headless Edge 连真机预发（`Runtime.evaluate` 走账号菜单点「设置」，再读 `getComputedStyle`/`getBoundingClientRect`）复核：桌面 1654×911 视口下面板 1554×861、位置 (50,50)；574×807 窄屏下 574×757、位置 (0,50)、底边与视口齐平，四个子节点各占一区；截图 `docs/ui/verification/host-shell-live-after-{1440,600}.png`。`test/settings-render.test.ts` 增断言：外壳块不得出现 `grid-template-areas:"`，且四条行列线定位存在（`npx tsx --test test/settings-render.test.ts test/store.test.ts` 32 项全过）。
**第二轮（同日晚）**：用户要求内容区占满、第三方设置项也自动适配。原先给正文加了 1016px 居中上限，实际宿主 `options` 里是 `div[display:contents]` 包着各页 section 根，`账号与余额`／`通用设置` 跟着 1016 走，`模型`／`Agent 预设`／`内置插件` 的 section 根自己写着 720／760px，三者都留白。改为正文 `padding:24px 28px` 去掉上限，再加 `>:last-child>div>*{max-width:none!important;margin-inline:0}` 把各页 section 根统一铺开——选择器锚在宿主外壳 `options` 的 contents 包装层上，所以第三方 `settings.section` 注册的页面走同一条规则，不按插件名或字段逐个兼容。真机复核（CDP 逐页点导航）：五页内容根全部 1298px（1354 内容区减 56 padding），模型页与通用页截图 `docs/ui/verification/host-shell-live-{models,general,account}-1440.png`；另在 `options` 包装层临时插入一个 `max-width:720px` 的探针 div，实测 1298px，说明第三方页根节点同样被铺开。`test/settings-render.test.ts` 补两条断言（正文 padding 与 section 根 `max-width:none`）；`npx tsx --test test/settings-render.test.ts test/store.test.ts` 32 项全过。

**第三轮（同日晚）**：用户要求「输入框、下拉框宽度统一」并让「模型」「内置插件」铺多栏。宿主这几类控件都是无类名可依赖的按钮（`button[aria-haspopup="menu"]`，模块哈希类名如 `_1jfq5W_selector`），宽度随文案在 82–138px 间抖动；模型列表是单列 `ul`，插件卡片固定两栏（`qgYWUG_section` 自带 760px 上限）。改法：正文内 `:is(select,input[type=text/password/number/url/email/search])` 与 `button[aria-haspopup="menu"]` 统一 `width/min-width:200px`（下拉补 `justify-content:space-between`），并把模型 `ul:has([data-slot="settings.models.provider-card"])` 与插件 `ul:has([data-plugin-entry])` 改成 `grid-template-columns:repeat(auto-fill,minmax(320px,1fr))`；插件页的 760px 上限来自插槽容器里的二级 section，补 `>:last-child [data-slot]>*{max-width:none!important;margin-inline:0}` 一并放开，第三方 `settings.section` 的嵌套容器同样命中。真机复核（CDP）：通用页 7 个下拉全部 200px；模型与插件列表均为 3 栏（424.66px×3），窄屏 600px 下自动回落单栏；截图 `docs/ui/verification/host-v3-{general,models,plugins}-1440.png`、`host-v3-plugins-600.png`。`test/settings-render.test.ts` 增 4 条断言。包 `dsh-workbase-1.3.7-b470fb71.tgz`，预发 3080。

**遗留**：深色主题与 651–767px 区间仍只在浅色桌面/窄屏两档上核过，未逐档看；宿主若改掉 `data-shortcut-modal="settings"` 或四个直属子节点顺序，样式会静默失效、退回原弹窗（无副作用），需要按 `docs/HOST-COMPATIBILITY.md` 复核；宿主内容页内部的宽屏留白没有逐页调整。

**遗留补充**：`字号大小` 的 stepper 与 `px` 单位选择不在 `aria-haspopup="menu"` 范围内，宽度仍是自适应的 87px；如需一并统一要把单位选择器也纳入。

**第四轮（同日晚）**：用户要求模型页回两栏（卡片展开就是配置表单），并让下拉框与输入框同宽。模型列表改 `repeat(2,minmax(0,1fr))`（≤900px 落回单栏），插件列表仍是 `auto-fill minmax(320px,1fr)`；控件统一加宽到 240px（原先 200 在展开卡片里会截断占位提示），下拉、`select`、文本类 `input` 共用同一值。真机复核：通用页 7 个下拉 240px、插件搜索框 240px，模型两栏各 643px；截图 `docs/ui/verification/host-v4-{general,models}-1440.png`、`host-v4-general-600.png`。包 `dsh-workbase-1.3.7-758b14f0.tgz`。

**第五轮（同日晚）**：用户要求模型页输入框不限宽、下拉菜单面板与触发按钮同宽。宿主菜单是 portal 到 body 的 `[role=menu]`，`position:fixed` + `position-anchor` + 内容宽度（144px），触发按钮 240px，于是面板明显窄于按钮。改 `body:has([data-shortcut-modal="settings"]) [role="menu"]{min-width:anchor-size(width)}`——用锚点尺寸取触发按钮宽度，只兜底「不窄于」，菜单自身更宽时不动，避免把 28px 图标按钮的菜单压窄。模型页的编辑器（`jrmgQW_editor`）是 section 里 `li` 的兄弟节点，不在 `settings.models.provider-card` 插槽内，所以输入框规则锚在 `ul:has([data-slot="settings.models.provider-card"]) input[type]`（并加 `[type]` 提升特异性压过 240px 规则），实测 API 密钥/API 地址 581px、模型 ID 268px、显示名 191px，均随卡片走。真机复核：菜单 240px = 触发 240px；截图 `docs/ui/verification/host-v8-{menu,models}-1440.png`。包 `dsh-workbase-1.3.7-f87a5662.tgz`。

### 2026-12-06 · 按评审把迁移／会话搬迁的 32 条问题全部修掉

**背景**：上一批（发版自动化＋404 提示＋Releases 链接）交付后按 `code-reviewer` 流程做三轴评审，对 `229718c...b354cc3` 得出 Request Changes：其中三条（会话目录名自造、宿主索引按裸 uuid 读写、换目录后不改会话归属）在常规路径上就会造成会话文件搬进宿主不读的目录、索引被误删、会话永久失联。用户选择「全修」，32 条逐条改。
**决策**：先把「会话目录在哪」收敛成一份实现——新增 `src/server/session-paths.ts`（`sessionProjectKey`／`sessionSegment`／`sessionDirectory`，编码规则与宿主 `encodeSegment` 逐码元 `~XXXX` 一致），`session-maintenance.ts` 与 `session-relocate.ts` 都改成用它，不再自己 `replace` 拼目录；搬迁的索引读写一律用带 `session-` 前缀的完整 id（真实会话头实测带前缀，按裸 uuid 读会 `delete` 掉真索引并清掉 invalid/missing 标记）。换目录成功后不再只改 `binding`：先 `rebindMigrationState`、再把同项目同旧路径的 `sessionOwnership` 一起挪到新工作区，失败时反向把已搬会话搬回旧工作区并把没搬回的项目文件列进错误（`restoreFiles` 从吞错改成收集 stuck）。迁移撤销补上「把文件与 cwd 搬回源目录」，宿主缺搬迁能力时退回只改归属而不是卡死撤销；`startup` 时扫 `.workbase-relocate-*` 把崩溃留下的备份目录按会话头还原。目录搬移与归属判定从 `service.ts` 拆到 `src/server/project-files.ts` 与既有的 `migration-ownership.ts`，主流程仍留在同一把串行锁里（整体搬出类的风险大于收益，这条只做到「拆出 I/O 与判定」）。客户端补 83 条英文词条，并把三处被表达式切断的句子改成模板字面量以便整体翻译；批量归档失败时改为保留失败项在选择里；子菜单 `role` 由 `group` 改 `menu`、`key` 改用下标、关闭时重置展开项；菜单子项高度 32→36px 与共用行高对齐；`engines.node` 提到 `>=22.15`（`node:zlib` 的 zstd 导出从 22.15 才有，旧版会在 import 期直接崩）；补 `matrix` 脚本，矩阵脚本改成每次覆盖源码副本；`.gitignore` 恢复 LF 并去掉 b354cc3 多出来的空行；删掉 `dev-log` 里 9 段重复的 `**补充**`。评审 S6 指出的「日志说删掉客户端 revision 闸、代码里没删」按保留闸处理：`preview.revision` 是防旧预览覆盖的防线，`test/ui-interaction` 也依赖它，日志里那 9 段自相矛盾的说法已删。
**证据**：`npm run secrets:check` 0 命中，`npm run typecheck` 0 错；`npm test` 926 项 / 903 通过 / 16 失败 / 7 跳过，失败项与既有环境基线一致（Windows 符号链接 `EPERM`、Git 初始化、市场缓存、迁移预览符号链接 2 条、备份与归档链接、原生分发链接等），本轮新增的 3 处回归（`ui-interaction` 的初始化开关定位、`service-audit-regression` 两条 A13）已修到绿；`npm run build` 连跑两次 `lib/client.js` 均 1816659 字符、SHA-256 `083961B4AB0538814A86FF687E11D8563EB5F664353CB46022D579A011574B88`（幂等）。新增用例：`test/session-relocate.test.ts` 的目录编码、完整 id 读写、崩溃备份还原，`test/rebind.test.ts` 的归属跟随与落盘失败回滚，`test/migration-execution.test.ts` 的撤销搬回文件与 cwd。
**遗留**：`relocateReasonText` 的六类原因仍以中文拼进后端错误串，客户端模板匹配不到整句（要彻底翻译得把原因枚举搬到客户端，本次不做）；迁移主流程没拆出 `service.ts`，仍在同一把锁内；`npm run matrix` 只改了脚本与文档、没在真机跑一遍版本矩阵；全部改动未打包安装，真实宿主里的搬迁与撤销行为未验证。

### 2026-12-06 · 发版自动补更新文案，首页 404 换成能照着做的提示

**背景**：用户三条反馈——npm 安装后首页报 `1. transport failure for /api/workbase/dispatch: HTTP 404`；每次发版没更新 `src/shared/release-notes.json`，更新弹窗停留在旧版本；「查看全部版本」应跳 GitHub Releases 而不是 CHANGELOG 正文。
**决策**：先用隔离 profile 定位 404 归属：`DSH_HOME=.agents/tmp/home` 下 `dsh repro --from-default-profile web`＋`dsh plugin --profile repro add dsh-workbase@1.3.7` 冷启动后 `POST /api/workbase/dispatch` 返回 200（op 不合法走 `invalid` 回执），`/api/workbase/nope` 返回 404；再按桌面 profile 原样复制出 22 个 bundle 的 `deskclone`，冷启动同样 200，安装目录 `dist/index.js` 与本机构建同摘要 → **包本身没问题，404 只发生在「运行中启用插件失败」之后**：宿主的 `reconcileProfile` 抛错后包已选中进盘、运行时却没加载，重启即恢复，而错误文本只进 RPC 回执、不下盘。工作台侧能做的只有把这一种 404 翻成能照着做的中文（重启 DSH），其他状态码与业务错误保持原样，不藏真实原因。更新文案交给发版流程生成：`release-sync-docs.mjs` 新导出 `releaseNoteEntry`／`withReleaseNote`，`prepare` 从本次提交里取「新增文件／问题修复／代码重构」、去掉标题里的版本前缀、最多 5 条，无可感提交时写一句兜底，插到表头且同版本重跑只替换不重复；`release.config.mjs` 的 git assets 补上该文件。链接改指 `https://github.com/zhileyo/dsh-workbase/releases`——Release 页本身就是完整台账，比 CHANGELOG 正文更适合「查看全部版本」。
**证据**：`test/api-request.test.ts` 新增「404 传输错误换成要重启的说明，两种失败形态都覆盖」与「其他状态码与业务错误原样透出」，`test/release-changelog.test.ts` 新增两条（生成规则与插表头/同版本替换，后者用真实 `release-notes.json` 同构断言能被 `parseReleaseNotes` 读成首条）；四条新用例通过，`npm run typecheck` 0 错；`npm test` 896 项通过，26 条失败全部是既有环境基线（Windows 符号链接 `EPERM`、Git 初始化、市场缓存与迁移预览）与本树未提交 WIP 的 `ui-interaction` 用例，与本轮无关；`npm run build` 连跑两次 `lib/client.js` 均 1808974 字符、SHA-256 `97F54D27C8716D67BD44DC76A17E1007DB477308C90FBA9BD4428654CBA9986C`（幂等）。1.3.7 条目已回填（日期按发版提交的本地日期 12-05）。
**遗留**：真实宿主里触发该 404 的原始 `reconcileProfile` 错误文本仍不落盘，要定位得把宿主的 toast/RPC 回执录下来，建议向 DSH 反馈；`1.3.4`／`1.3.5` 缺条目按「不改历史」不回填，发版自动化从下一版开始生效；改动未打包安装，真实宿主内的新提示与弹窗文案未验证。

### 2026-12-06 · 迁移落盘吞事件：attach 预埋不能改宿主共享记录对象

**背景**：`session-1aca9c18-…` 随 12106→12160 迁移后，工作台侧显示正常，官方工作区侧栏却一直停在「未分组」。盘上证据全对（会话文件已在 `--D-Projects-12160--`、头部 cwd 已改写、目标工作区记录含该会话），但该记录 `updatedAt=02:07:01` 早于会话创建时刻 `02:07:59`——说明补登记从未走过正式写入。
**决策**：根因在 `attachUnchecked` 的预埋方式：宿主 `WorkspaceRegistry` 的实体与存储域表缓存共享同一记录对象（`createCanonical` 里 `table.put` 存的就是交给实体的那份引用），直接 `unshift sessionIds` 会先进 `mutate` 的 `fn(current)`，fn 看到「已登记」原样返回 current，触发 unchanged 哨兵——写入与 `domain/changed` 全被吞掉，官方工作区流（`WorkspaceFeed.changed` → 客户端 `upsert`）永远收不到归属变更，只能显示未分组；盘上那份记录只是后续整域序列化把被改对象捎带写出的副作用。改为把实体持有的记录**换成**已含该会话的副本（赋新对象给实体的 `record`），域表缓存保持旧对象，`fn` 看不到该会话才会真正落盘、刷新 `updatedAt` 并发事件；搬迁失败的回滚同样不再改共享对象，优先走正式 `detachSession`，拿不到才退回换副本。归 `代码重构`（宿主对接修复）。
**证据**：用真实 `WorkspaceEntity`（`@deepseek-ai/dsh-workspace/src/entity.ts`，app.asar 内 0.2.2-rc.5 与 node_modules 逐字节一致）＋与 `KvTableImpl.update` 同语义的内存表复现：unshift 预埋 `writes=0 events=0`、换副本 `writes=1 events=1` 且 `updatedAt` 刷新；线上侧 `storages/workspace.json` 中 12160 记录 `updatedAt` 早于会话 createdAt、文件 mtime 等于迁移时刻，与机制吻合。`test/session-relocate.test.ts` 新增用真实实体断言正式落盘的回归用例（对旧实现跑过确认先红后绿）；`tsc --noEmit` 0 错；迁移相关 82 项中 79 过、2 条为既有 Windows symlink EPERM 基线；`node build.mjs` 连跑两次 `lib/client.js` 均 1808434 字节、SHA-256 `7d96aff20eff12d3b96d831dc0d51538b5f7017c04949bf89a6571daeb0ccff6`（幂等）。
**遗留**：本次修复只保证**今后**搬迁会正式落盘并发事件；已被旧实现搬过的会话（含本条）在盘上恰好有那份副作用写入，官方侧栏要等宿主重启或工作区流重连（重新取 baseline，走过滤后的 `workspace.sessionIds`）才能归位，无需数据修复。真实宿主内的前后行为属未验证（本机只有静态取证与真实组件级测试）。另：本轮全量 `npm test` 916 项中 21 失败＝20 条既有环境基线＋1 条未提交 WIP 自身的 `ui-interaction`「迁移预览失败保留选择可重试」用例，与本次改动无关；修复期间发现工作区 `package.json` 缺失（git 状态 `D`），已从 HEAD 恢复为 1.3.7。修复后已出包并装进 profile `workbase-pre`：`dsh-workbase-1.3.7-bb06f79e.tgz`（pnpm resolved 1／reused 1／added 1），安装目录 `dist/index.js` 与本机构建逐字节一致，宿主重启后生效。

### 2026-12-05 · 会话搬不动时把原因带给用户

**背景**：预发里迁移报 `有会话搬不进目标工作区（可能仍在运行）`，用户确认那条会话（`session-f402c193-…`，`D:\Projects\12101`）并没有在运行；`relocateSession` 的十来个拒绝分支全都只返回 `false`，界面上只能看到一句不准确的猜测。
**决策**：新增 `relocateSessionDetailed`，把每个拒绝分支编成原因代码（`running`／`no-target`／`no-header`／`no-cwd`／`occupied`／`read`／`rewrite`／`stage`／`origin` 等），宿主接口 `HostPort` 增加同名的可选方法；`confirmMigration` 与 `moveSession` 失败时把原因翻成中文写进错误（「目标工作区不可用」「目标目录已有同名会话」「会话文件写入失败」……）。布尔版 `relocateSession` 保留给启动自愈与测试。
**证据**：`src/server/session-relocate.ts` 的 `RelocateOutcome`；`src/server/service.ts` 的 `relocateReasonText`／`relocateOne`；`test/session-relocate.test.ts` 新增「搬不动时带回可判断的原因」，`session-relocate`＋`rebind`＋`migration-execution` 28 项全过；`tsc --noEmit` 0 错。
**遗留**：`session-f402c193-…` 这条本身还没复现出具体原因代码，等用户在预发重试一次，看新错误文案即可定位。

### 2026-12-05 · 迁移把宿主没登记的历史会话也一起搬走

**背景**：`session-a315bd1a-…` 在 `D:\Projects\12100` 新建，几分钟后 12100 并入 12155，迁移回执 `completed`，但会话既不在 `sessionOwnership`，也没进 12155 工作区——它在宿主的 12100 工作区里根本没登记（`sessionIds` 为空），迁移只搬「工作区登记过的会话」，于是文件留在 `~/.dsh/sessions/--D-Projects-12100--`，宿主侧栏把它归到未分组。
**决策**：①`session-relocate.ts` 新增 `sessionsInDirectory`，按 `~/.dsh/sessions` 的目录编码列出目录里所有会话文件；`confirmMigration` 算会话清单时并入这个列表，迁移后文件随源工作区一起搬走。②启动自愈 `adoptMigratedOrphans`：对每条已完成（未撤销）的迁移，只要源工作区已不在宿主列表，就把源目录里残余、归属还指源项目的会话补搬进目标工作区并补 `sessionOwnership`——修复此前已经落下的半迁移。③顺手修 `sessionRoot`：后端 `config.root` 是运行期安装目录，不是用户主目录，之前用它拼 `sessions/...` 得到不存在的路径；改用 `resolveDshHome()`（认 `DSH_HOME`，默认 `~/.dsh`）。④项目目录已被删除时自愈不再每次启动报 `ENOENT realpath`。
**证据**：预发启动日志 `repair adopted session-a315bd1a-… from D:\Projects\12100`；之后 `--D-Projects-12100--` 下已无该会话目录、`--D-Projects-12155--` 有文件，`dsh_workbase.json` 里 `sessionOwnership` 指向 12155（projectId `f7c202c8…`），`workspace.json` 的 12155 工作区 `sessionIds` 含该会话。`tsc --noEmit` 0 错；`session-relocate`＋`rebind`＋`migration-execution` 27/27；`build.mjs` 通过（`lib/client.js` 1808179 字符）。
**遗留**：`session-b03a5e16-…` 的源目录 `D:\Projects\0016` 已被删除、迁移目标 1103 的项目登记也已不在，无从补登记，只能继续留在未分组；宿主会在这些工作区里按 `sessionIds` 反查，目录被外部删掉后工作台无法自愈。

### 2026-12-05 · 迁移与「移动到」同序：先搬会话文件，再写回执与删源登记

**背景**：会话 `session-b03a5e16-…` 迁到 `D:\Projects\1103` 后留在宿主「未分组」——1103 工作区登记成功、会话也挂了上去，源 0016 登记被删，但会话文件从没进过 1103 目录。旧顺序是「写归属 → 落回执 → 删源登记 → 再搬文件」，文件搬移被吞成 `false` 后前面几步已经落地。用户要求「必须像移动会话那样迁移」。
**决策**：`confirmMigration` 与 `moveSession` 同序——先对源项目每条会话调 `host.relocateSession`，全部成功才写归属、回执并移除源登记；任一条搬不动整单中止（`有会话搬不进目标工作区…`）并保持原样，已搬的先搬回源工作区。`removeMigratedWorkspace` 只补搬源工作区里仍挂着的会话；`migration.ts` 预览重新加回源项目运行中阻断（运行中的会话文件在 Windows 上被占用，搬不动）。启动自愈补了「宿主登记丢失时按项目目录重新登记」。
**证据**：`session-b03a5e16` 重启后日志 `repair re-registered D:\Projects\0016`，`workspace.json` 里该会话回到 0016、1103 不再持有；`test/rebind.test.ts` 7/7（含自愈补登记用例）、`test/migration-execution.test.ts` 16/16；`tsc --noEmit` 0 错；`build.mjs` 通过（`lib/client.js` 1808179 字符）；`migration`＋`migration-execution`＋`rebind`＋`session-relocate` 38 项 35 通过，3 项失败为本机 `symlink EPERM`。
**遗留**：迁移仍是「宿主会话文件私有格式」手术；目标工作区里已有同名会话目录时整单中止；搬回失败只记日志。

### 2026-12-05 · 屏蔽「迁移到新目录」，迁移弹窗只留迁入已有项目

**背景**：目录迁移要搬项目文件、换工作区登记、改会话日志头，预发里连续暴露会话搬不动、旧登记残留等问题；用户要求先屏蔽入口，稳定后再开。
**决策**：只屏蔽客户端入口，服务端 `rebind-preview`／`rebind-confirm`、`RebindDirectory.tsx` 与相关测试全部保留，恢复时把 `MigrationPanel` 的 `Tabs` 与目录分支加回来即可；不删代码，避免下次重写。
**证据**：`src/client/MigrationPanel.tsx` 的 `mode` 状态、`Tabs`、`RebindDirectory` 分支与 footer 目录按钮已移除，留一条注释标明保留位置；`tsc --noEmit` 0 错；`build.mjs` 通过（`lib/client.js` 1808179 字符）；`migration`＋`migration-execution`＋`rebind`＋`session-relocate` 37 项 35 通过，2 项仍是本机 `symlink EPERM`。
**遗留**：服务端两条 RPC 仍可被直接调用（无 UI 入口）；`RebindDirectory.tsx` 与 `docs/PRD.md` 的目录迁移描述暂不删除。

### 2026-12-05 · 迁入目标项目只看源项目的运行中会话

**背景**：预发里迁入已有项目始终被「项目存在运行中的会话」挡住，用户贴出的会话是目标项目里正在对话的那条（`session-15fc1680-…`，项目 `D:\Projects\12301`）。迁移只搬源项目的会话归属，不碰目标工作区，目标里正在跑的会话不影响任何写入。

**决策**：先收窄到只判源项目，实测仍挡住「在源项目里对话、顺手把它迁走」这种正常用法，于是直接取消运行中阻断——搬不动运行中的会话时 `removeMigratedWorkspace` 会保留源工作区登记，这一轮对话不受影响，只是会话归属改到目标项目。`test/migration.test.ts` 改为断言运行中不再阻断，并补「目标项目里有运行中的会话不阻止迁入」。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1812067 字符）；`migration`＋`rebind`＋`migration-execution`＋`session-relocate` 37 项 35 通过，2 项失败为本机符号链接 `EPERM`。

**遗留**：源项目里运行中的会话仍阻断迁移，这是有意的（会话归属要在提交瞬间稳定）。

### 2026-12-05 · 迁移弹窗统一单屏，搬不动的会话留在源工作区

**背景**：用户实测两条问题——①迁移到新目录要「下一步 → 确认迁移」两屏，和「迁入已有项目」的单屏不对齐；②两种迁移后会话都落进宿主「未分组」。根因是宿主 `sessionPersistence` 没有 `locate`，物理搬移会话永远失败，而迁移确认后无条件移除源工作区登记，挂在它上面的会话于是无处归属。

**决策**：①`RebindDirectory` 改成只画内容（当前项目 + 新目录 + 迁移预览），目录输入 300ms 防抖后自动预览；确认按钮移到迁移弹窗 footer，和「迁入已有项目」共用「确认迁移」，删掉两屏流程。②`confirmRebind` 与 `removeMigratedWorkspace` 只在全部会话都搬走时才移除旧工作区登记，否则保留：会话仍归旧工作区（侧栏有归属），不再掉「未分组」。宿主恢复会话搬移能力后自动回到彻底清理。③会话搬不动的真因是 `relocateSession` 依赖宿主私有的 `persistence.locate`，而 0.2.2 的持久化服务只有 `create/open/flush/stat/list`；改为缺 `locate` 时按公开目录布局 `~/.dsh/sessions/<--编码目录-->/session-<id>/session.v4.jsonl.zstd` 推算路径，源文件不存在就放弃，搬迁失败按原路回滚。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1811851 字符）；`test/rebind.test.ts`＋`test/migration-execution.test.ts`＋`test/migration.test.ts` 32 项 30 通过，2 项失败是本机符号链接 `EPERM`。

**遗留**：搬不动的会话继续指向旧目录，历史能看、续聊会回到旧目录；宿主的 `persistence.locate` 恢复后才做真正的文件搬迁。

### 2026-12-05 · 迁移到新目录支持新建目录并搬走项目文件

**背景**：迁移到新目录原本要求目标目录已存在，用户实测时报「目标目录不可用」；但迁移的目的就是换一个地方继续干活，要求先手动建目录等于把迁移拆成两步，而且项目文件留在旧目录时，会话 cwd 跟着改到新目录反而对不上。

**决策**：①`previewRebind` 目录不存在时不再报错：父目录真实存在就允许新建（`create: true`），父目录不存在仍拒绝；目录已在且非空时阻断（「目标目录不是空的，不能迁入项目文件」），并新增「目标目录不能位于原目录内」阻断。②`confirmRebind` 先 `mkdir -p`，再按条目 `rename` 把原目录内容搬进新目录，跨盘 `EXDEV` 退回复制后删除；之后登记工作区、搬会话、写状态，任一步失败都把已搬文件搬回原处（`moveFiles`／`restoreFiles`），失败文案「项目文件搬移失败，已还原」。③预览界面在 `create` 时多一行提示。

**证据**：`tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1811652 字符）；`test/rebind.test.ts` 新增「目标目录不存在时新建，并把项目文件搬过去」（断言 `create`、README 文件随迁移到位、原目录清空、目标位于原目录内被阻断），6/6 通过；`rebind`＋`migration-execution`＋`ui-interaction`＋`migration` 134 项／132 通过，2 项失败为本机 `symlink EPERM`。

**遗留**：搬移是逐条 rename、没有整体事务；中途失败的回滚也依赖再次 rename，进程被杀时两边的目录可能各留一半（没有崩溃恢复日志）。真实宿主里没验大仓库或跨盘迁移。

### 2026-12-05 · 菜单次级展开与「迁移到新目录」并入项目迁移

**背景**：会话菜单把每个可迁移项目平铺成一条「移动到「X」」，项目一多菜单被撑长；「更新项目目录」又与「项目迁移」是同一类操作（改项目指向的目录），却分成两个入口，用户在项目菜单里看到两条相近的项。

**决策**：①`Menu` 支持条目带 `children`：点条目在原菜单内展开二级列表，菜单自身高度不变（`positionPopup` 仍按上方空间设 `max-height`，展开内容滚动）；样式只加 `.menu-caret` 与 `.menu-sub` 几条。②「更新项目目录」从项目菜单撤掉，`MigrationPanel` 顶部加「迁移方式」切换：迁入已有项目／迁移到新目录，后者沿用 `RebindDirectory` 的两步预览。③迁移到新目录不再只换绑定：`confirmRebind` 逐条 `relocateSession` 把历史会话的 cwd 改到新目录，成功持久化后移除旧工作区登记；搬不动的会话按既有规则留在原处、落未分组。④旧 rebind 弹窗（`Workbase` 的 dialog kind、视图 `rebind` prop）随之删除。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1811326 字符，`prototype.css` 已重新生成，含 `:scope .menu>.menu-sub`）；`rebind`＋`migration-execution`＋`ui-interaction`＋`detail-render`＋`prototype-css`＋`settings-render`＋`project-menu` 162 项全过；全量 910 项／887 通过／16 失败／7 跳过，失败全部是环境类（`test/skills-registry.test.ts:273` 的 `symlink EPERM`、缺 sqlite3、`fnm` 别名 node 路径、`test/market.test.ts:470` 的 `438 !== 384`）。

**遗留**：真实宿主里迁移到新目录后的会话改挂与宿主侧栏分组未在浏览器里看过；`relocateSession` 失败（如 subagent 会话、文件被占）时只留下未分组，不做二次提示。

### 2026-12-05 · 宿主契约收到一个文件，新增跨版本矩阵

**背景**：宿主内部服务（会话持久化、工作区注册表、会话运行表、投影）原来是各模块就地写结构化类型再 `ctx.get(name)`，同一形状散在 `session-relocate.ts`、`session-maintenance.ts`、`host.ts`、`diagnostics.ts`，升级宿主时要逐处对表；`README` 里「SDK 声明与适配目标」也只是一个版本号，没有任何跨版本证据。

**决策**：①新增 `src/server/host-contract.ts`，把可选服务的形状与探测集中成 `HostContext`／`optionalService`／`relocateDeps`，各模块只从这里取类型，运行时能力探测保持「服务缺席返回 undefined、明确未生效才降级」；`backup-sources.ts` 的读失败要区分「读取抛错」与「没提供」，故意保留自己的 try/catch。②新增 `tools/host-matrix.mjs` 与 `tools/host-matrix.json`：把源码复制到系统临时目录下的 `dsh-workbase-matrix/<版本>/`（不落仓库：副本里含测试夹具的凭据形式 URL，放进仓库会被秘密扫描当成真实发现），按版本钉 `@deepseek-ai/dsh-*` 后跑类型、测试与构建，类型和构建计入退出码。测试不计入，因为本机沙箱缺符号链接、sqlite3 等能力，当前版本的测试已由 `npm run check` 把关。矩阵不进 `check`，避免每次提交都装两套宿主依赖。

**证据**：`tsc --noEmit` 0 错；`session-relocate`＋`rebind`＋`migration-execution` 24/24；`node tools/host-matrix.mjs` → rc.5 与 rc.4 均是「类型 通过、构建 通过」，测试只剩两处 `symlink EPERM` 环境失败，退出码 0；两个版本构建产物均为 `lib/client.js` 1809742 字符。矩阵还暴露过一次真实问题：漏拷 `release-notes-writer.d.mts` 会让新目录的 `tsc` 报 `TS7016`。

**遗留**：清单固定为「当前声明版本 + 之前最近一个 rc」（现为 rc.5、rc.4），升级宿主时手工替换；真实宿主界面与会话操作仍未验证。

### 2026-12-05 · 会话列表支持勾选批量归档，运行中与已归档会话不可选

**背景**：单个归档要走每条会话的更多操作，整理旧会话时点得手酸。参考 `dsh-archive-manager` 的 `runSessionBatch`（串行执行、失败项跳过不整批回滚），在会话列表上做最小版本。

**决策**：会话行前加勾选框；有选中时工具栏把「新建会话」换成「归档所选（N）」与「取消选择」，沿用同一个 `.wb-new` 按钮类，不新增样式变体。运行中（宿主不允许）与已归档（没有可归档内容）的会话勾选框禁用，提交时再过滤一次防止状态漂移。归档走客户端循环调用 `api.archiveSession`，失败的逐条收集，全部成功后清空选择；部分失败只抛「有 N 条会话归档失败，其余已归档」。批量逻辑放客户端而不是新 RPC：宿主本来就提供单条归档，多包一层只是重复。

**证据**：`test/detail-render.test.ts` 新增「会话行可勾选批量归档，运行中与已归档会话不可选」（静态标记里勾选框、禁用态与「归档所选」未出现）；`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1809742 字符）；`detail-render`＋`ui-interaction`＋`rebind` 共 118 项全过。

**遗留**：没有「全选」与跨页面统计，一次只能选当前筛选下的可见会话；真实宿主未验证。

### 2026-12-05 · 会话行菜单新增「移动到其他项目」，整条会话连同会话文件一起搬

**背景**：迁移会把整项目会话搬进目标工作区（上一条），但单条会话换个项目还得先归档、再手工处理。参考 `dsh-archive-manager` 的 `session-move`，发现我们已有 `src/server/session-relocate.ts`，只缺菜单与服务端入口。

**决策**：新增 `move-session` 命令（`projectId`/`sessionId`/`targetProjectId`，`targetProjectId` 复用 `projectId` 校验）。服务端先验来源项目可写、会话确实属于它，再校验目标项目存在、未归档、与原项目不同；运行中的会话拒绝。`relocateSession` 返回 false（宿主缺 `locate`、文件不可用、目标位置被占）直接报「搬不动」，不像迁移那样退回未分组——这是用户主动操作，失败要可见。文件搬成功后改写 `sessionOwnership` 与 `worktreeSessions` 并持久化；持久化失败把会话搬回来源工作区再抛错。客户端在详情页会话「更多操作」里平铺「移动到「项目名」」，只列未归档的其他项目，运行中的会话不给这一项。

**证据**：`test/rebind.test.ts` 新增「单条会话换项目：会话搬到目标工作区并改写归属，运行中或搬不动时拒绝」通过（5/5）；`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1808678 字符，客户端 +446）。

**遗留**：项目一多，会话菜单会被目标项目列表撑长；真实宿主未验证。需要收敛时改成二级选择面板（`Picker` 已有样式），先观察实际项目数。

### 2026-12-05 · 迁移后把会话搬进目标工作区，搬不动才回退「未分组」

**背景**：用户反馈项目迁移后会话落进宿主侧栏「未分组」。宿主按会话头部 `cwd` 归组，`attachSession` 要求 cwd 解析后等于工作区目录；迁移只改归属并删掉源登记，会话文件与头部 cwd 仍在源目录，所以只能不分组。用户要求「搬得动的搬过去，搬不动的回退未分组」，不要为会话保留源工作区。

**决策**：照 `dsh-archive-manager` 的做法做物理搬迁，但只搬迁移里已经释放的会话：按 `persistence.locate({id,cwd})` 定位源文件，只重写 zstd 第一帧里的头部 `cwd`（事件帧原样拼回，明文日志只改首行），整目录备份 → 写入目标目录 → `attachSession` + 源 `detachSession`，失败整段回滚；任何一步不成立（宿主没有 `locate`、跨目录文件缺失、会话运行中、subagent/side、目标位置被占）都返回 false，会话留在原处，由宿主显示为「未分组」。搬迁放在 `removeMigratedWorkspace` 移除登记之前，迁移回执重试与启动同步也会再试一次。

**证据**：新增 `src/server/session-relocate.ts`（`rewriteSessionCwd` 单测覆盖 zstd 双帧与明文），`src/server/host.ts` 暴露可选 `relocateSession`，`src/server/service.ts` 在移除源登记前对回执里的会话逐条尝试；`test/session-relocate.test.ts` 3/3、`test/migration-execution.test.ts` 新增「迁移后把每条会话搬进目标工作区，搬不动的照旧移除源登记」通过（19/19）；`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1808232 字符，纯服务端改动）；全量 908 项／885 通过／16 失败／7 跳过，失败仍是环境类（symlink EPERM、缺 sqlite3、Git 路径分隔符、`test/market.test.ts:470`）。

**遗留**：真实宿主未验证——`locate` 是官方类型里没有的私有入口，运行时缺席时搬迁整段降级为「未分组」；改写会话私有格式若在 DSH 升级后变体，同样走降级而非报错。

### 2026-12-05 · 移除项目前拦截运行中会话，也包括同目录尚未登记的会话

**背景**：用户要求「运行中的项目不允许移除」。原先的拦截只看 `workspace.sessionIds` 里登记过的会话；会话认领功能上线后，同目录下尚未登记（例如认领时正在运行被跳过）的会话不在这个集合里，会在运行中把项目移掉。

**决策**：移除判定改为「运行中且（已登记在该工作区 或 会话 cwd 的 realpath 等于项目目录）」，不再依赖登记状态；目录不可解析时退回只看登记。客户端项目菜单同步把「移除项目」置灰（`ProjectMenuItem` 加可选 `disabled`），服务端仍是最终闸门——客户端只知道已登记的会话。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1808232 字符）；`test/rebind.test.ts` 新增「项目目录里运行中的会话（即使未登记）也阻止移除」通过（4/4）；全量 904 项／881 通过／16 失败／7 跳过，失败仍是环境类。

**遗留**：真实宿主未验证；菜单置灰只覆盖快照里已知的运行中会话，与宿主状态有最多一次刷新周期的窗口，服务端会拒绝并提示。

### 2026-12-05 · 移除项目后重新添加，按会话 cwd 认领回历史会话

**背景**：用户问「如果移除后再添加需要保留历史会话呢？」。移除只删宿主工作区登记、会话日志仍在磁盘（宿主 `delete` 就是这个语义），但重新添加建出的是空 `sessionIds`，旧会话成了孤儿——数据没丢，列表里看不见。

**决策**：不抄会话日志、不动持久化。添加项目拿到新工作区后调用 `adoptSessions`：列出宿主会话，取会话头里的 `cwd`，与工作区目录（都过 `realpath`）一致且不在运行的会话，用宿主 `attachSession` 挂回工作区。归属校验交给宿主实体自己做——它读会话头 cwd 与 `record.path` 严格比对，不一致直接拒绝，所以「只认领同目录的历史会话」不需要我们自己写判据。只在 `sessionIds` 为空时尝试（新登记或重加），避免每次添加都把已有项目的会话翻新一遍；单条认领失败（已属别的工作区、cwd 不可解析）跳过，不影响添加。同一逻辑也挂在「更新项目目录」确认之后，新目录里已有的历史会话一并认领。为此给 `HostSession` 透传可选 `cwd`、给 `HostPort` 加可选 `attachSession`，宿主缺失能力时静默跳过（老宿主不能认领，但加项目不受影响）。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1808193 字符）；`test/rebind.test.ts` 新增「移除后重新添加同一目录，按会话 cwd 认领回历史会话」通过（remove → add 后 `projectId` 不变、`removed=false`、新工作区 `sessionIds=['s1']`），全套 3/3；`rebind`＋`project-clone-service`＋`store`＋`rpc`＋`http`＋`settings-render`＋`migration` 71 项 69 通过（2 项沙箱 `symlink EPERM`）；全量 903 项／880 通过／16 失败／7 跳过，失败仍是环境类（symlink `EPERM`、缺 `sqlite3`、`fnm` 别名 node 路径、`test/market.test.ts:470` 的 `438 !== 384` 本地市场缓存、Git 路径分隔符断言）。

**遗留**：认领只发生在添加/更新目录那一刻；宿主里别处新建、后来才出现同目录的历史会话不会被自动收养，需要移除重加或后续做一次扫描（已足够覆盖「移除后重加」这个场景，没做后台巡检）。真实宿主未验证（无 Playwright 与真实 profile）。改动属新增能力，发版为 minor。

### 2026-12-05 · 项目菜单新增「更新项目目录」：换 workspaceId 重挂项目身份

**背景**：待办「更新原项目目录：未关联目录的原身份绑定」与现有「项目迁移」是同一件事缺一个分支——迁移的 `kind:'directory'`（目标目录没有别的项目、只改自己绑定目录）在 `src/server/migration.ts:47-48` 被 `MIGRATION_UNAVAILABLE` 硬阻断，客户端 `src/client/MigrationPanel.tsx:233` 也只有「迁移到项目」。根因是宿主没有改写工作区 `path` 的接口。

**决策**：不碰宿主私有存储，把换目录实现成「新建登记 + 重挂绑定」：`previewRebind`／`confirmRebind` 用 `host.register(新目录)` 拿到新 `workspaceId`，再改写 `binding.path`／`binding.workspaceId`，`projectId`、待办、偏好与迁移记录全部不动。旧登记与旧会话**不删**——会话 cwd 写在会话头里且只读，删除旧登记会让历史会话失去归属，所以「旧会话留在原地」= 继续挂在原工作区、能读历史，新对话去新目录。`rebindTaken` 用 realpath 比对绑定、待办导入与工作区登记，避免同一真实目录被两个项目绑上；确认前重算占用并校验绑定未变；持久化失败时撤掉刚登记的工作区，不留无主记录。客户端入口放在项目菜单「项目迁移」上方，面板只有路径输入 + 预览 + 确认两屏，不新增样式类。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1808193 字符）；新增 `test/rebind.test.ts` 2/2 通过（换目录后 `projectId`、待办、旧工作区登记保留；同目录／被占用／运行中会话阻断，过期预览拒绝）；`ui-interaction`＋`settings-render`＋`rpc`＋`migration` 共 140 项，138 通过，2 项失败都是沙箱 `symlink EPERM` 的环境问题。

**遗留**：真实宿主未验证（本机无 Playwright 与真实 profile），新工作区标题沿用旧标题只在 stub 上验证；历史会话仍指向旧 cwd，用户点击继续对话会在旧目录启动，目录不存在时报宿主错误——这是有意不做日志头部改写；改动属新增能力，发版为 minor。

### 2026-12-05 · 初始化配置拆成「新建项目」「添加已有项目」两组，克隆不再补齐

**背景**：用户先提「项目初始化添加排除项目」，讨论中发现真正要的是「别让初始化污染某些仓库」；随后推翻了排除名单（三个入口发生在项目记录还不存在时，没有可指对象），改为按入口拆配置。补充一个产品判断：克隆拿回的是完整工程，初始化产物（README 占位文案、写死「Python 项目使用 uv」的 AGENTS 模板）塞进去是污染，`.gitignore`／README／`.git` 多半已存在只能 `preserved`，能补的只剩 `.editorconfig`。用户最终确认（m00871 原话）：「按这种方式做吧， 但是设置还是做成开关的状态」。

**决策**：schema 从扁平 `{basic,agent,git,commitRules,commitRuleContent,completeOnImport}` 改为 `{commitRuleContent, create:{enabled,basic,agent,git,commitRules}, existing:{…}}`，`completeOnImport` 删除，建立已有项目改读 `existing`；提交规则正文只留一份，两组共用。旧数据在 parse 时迁移：扁平格式新建组 `enabled = basic||agent||git`、添加组 `enabled = completeOnImport && 同`,更早的 `none/basic` 模板迁移为新建组，Git 保留原值。克隆在 `runClone` 里以 `skipInitialization = true` 调用 `addProject`，两组都不读——没有为它加第三组配置，因为它本来就没有配置（YAGNI）。组开关在服务端也生效：`writeInitialization` 首行 `!options.enabled` 直接返回，界面关闭时新建只留空文件夹、添加不碰磁盘，不只是隐藏子项。设置页两节各带组级开关，子项用 `hidden` 收起但保持 DOM（沿用宿主 `setting-dependent` 习惯），提交规则编辑器两组共用一份、放在两组之后。放弃：只改文案不动结构（解决不了克隆被同一开关隐性控制）；把补齐改成项目内显式动作（底层能力现成，但用户要的是设置项开关）。按仓库发版规则，删改 zod 字段与状态结构属「代码重构」major。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1804658 字符）；`test/project-initialization.test.ts` 16/18，未过的两项是环境问题（沙箱不允许建符号链接 → `symlink EPERM`；`git rev-parse --show-toplevel` 返回正斜杠路径与本机 `mkdtemp` 的反斜杠比较不等）。顺带修掉一个 Windows 上的真问题：`os.devNull` 在 Windows 返回 `\\.\nul`，Git 2.56 报 `fatal: unable to access '\\.\nul': Invalid argument`，改为传 `NUL` 后 `git init` 正常（`src/server/project-initialization.ts:80-82`）。相关文件全量：`settings-render`＋`ui-interaction`＋`rpc`＋`http`＋`store`＋`project-clone-service` 共 160/160 通过。全量 900 项／877 通过／16 失败／7 跳过，失败全部是环境类（symlink `EPERM`、缺 `sqlite3`、`fnm` 别名 node 路径、`test/market.test.ts:470` 的 `438 !== 384` 本地市场缓存、Git 路径分隔符断言）。

**遗留**：真实宿主的设置页未做视觉回归（本机无 Playwright 与真实 profile）；克隆不补齐只由 `project-clone-service` 的 `completed() === 0` 断言覆盖，没有真实克隆跑通；`README.md` 未加需求条目（该功能来自对话，不进需求清单）。

### 2026-12-05 · 技能、连接器与订阅写入后主动通知首页统计卡，不再等 15 秒轮询

**背景**：待办 ⑤「添加技能后技能数不会更新」的下半截：入库已经会通知首页重读，但统计卡上的数字仍滞后（用户点完技能这一条后接着说「MCP 也优化一下吧」「RSS 同样优化一下吧」）。根因是面板盖在首页上——`Workbase.tsx:392` 的 Home 与 `:398` 的面板同时渲染，Home 不卸载，而统计卡的刷新只有三条路：挂载、`setInterval(…,15000)`、`api.subscribe`（`entry.tsx:508-512` 只订阅 `ctx.workspaces.list` 与 `connection/reset`）。

**决策**：在 `extension-summary.ts` 加一个模块级监听表 `onExtensionsChanged`／`extensionChanged`，hook 的 effect 里注册「清零退避 + refresh」。三个面板各自在写成功处广播：SkillsPanel 的 `write()` 覆盖 7 处写操作（`toggle`、`save`／`market.install`、`source.add`、`source.rename`、`import.confirm`、`source.toggle`、`market.source.toggle`）；McpPanel 的写操作本来全走同一个 `act()`（含 `remove`、`import`、`toggle`、`reconnect`、`oauth`、`refreshToken`、`cancelOAuth`、`clearCredentials`），在 `call()` 成功后一行即可，不逐个方法列名单；RssPanel 的写路径按语义分了四条（`perform()` 通用写、`saveFold()` 折叠、`refresh()` 刷新、`download()` 导出，外加 `finishGroup()` 分组改名），但只有前两条会改变订阅卡数字（`rss.ts:115-123` 数的是「最近 N 天已缓存文章数」），所以只在 `perform()` 与 `refresh()` 各加一行——折叠、改名、导出不广播。放弃：把面板埋进 `api.subscribe` 的持久化信号（那要动宿主通知契约，且技能写入不经过持久化事件）；放弃抽一个通用状态容器（只有三个模块用得上，YAGNI）；也没有为了「统一」把 RSS 四条路改成同一个包装（各自的失败语义与回读代价不同，见同日「RSS 写入路径为什么分散」的结论）。连接器的 `export`／`source*` 与技能的 `source.toggle` 会多一次无害的重读，不为它们加白名单。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`node build.mjs` 通过（`lib/client.js` 1800821 字符）；`node node_modules/tsx/dist/cli.mjs --test test/mcp-render.test.ts test/skills-render.test.ts test/rss-panel.test.ts` 23/23，其中新增三条「写入后通知首页统计卡重读」——技能一条另外断言 8 个写方法不再直连 `extensionCall`，订阅一条断言 `extensionChanged()` 恰好出现两次。全量 898 项／873 通过／18 失败／7 跳过，18 项全是环境类（symlink `EPERM`、缺 `sqlite3`／`git`、`fnm` 别名 node 路径、`test/market.test.ts:470` 的 `438 !== 384` 本地市场缓存）。`git status` 改的是 `SkillsPanel.tsx`、`McpPanel.tsx`、`RssPanel.tsx`、`extension-summary.ts` 与三个渲染测试。

**遗留**：真实宿主的点按效果未验（本机无 Playwright 与真实 profile），README 第 37 行仍不勾选。三个面板之外，宿主把连接器／技能状态变化推送回来时仍只能靠 `api.subscribe` 的 `connection/reset` 与 15 秒轮询。


### 2026-12-05 · 帮助入口加未读圆点，删掉两个空版本标签

**背景**：用户问「？图标如果是新版本没有标识，看看怎么添加一下」。此前方案里把这颗圆点列为可选二期，现在补上；同一次还删掉了 `v1.3.3`、`v1.3.5` 两个「有标签、npm 没包」的空版本。

**决策**：状态存在浏览器 `localStorage['dsh.workbase.seen-release']`，值就是看过的版本号，跟「最新一条更新说明」比对；点「更新内容」时写回并立刻消掉圆点，不等到关弹窗。不做红点数量、不做逐版本列表已读——一次一个版本号足够，也不占服务端存储。视觉上圆点压在按钮右上角（`top/right:-3px`、6px、`var(--primary-bg)`、2px `var(--surface)` 描边），先试过放在按钮内侧与图标同高，实测和问号的上半弧重叠，改成角标后才干净。存储不可用时静默降级成「每次都提示」，不阻塞菜单。

**证据**：CDP 真机（`workbase-pre`）实测——首次进入 `{"dot":true,"seen":null,"title":"帮助与反馈，有未读更新"}`，点开菜单两项为 `更新内容1.3.6`／`问题反馈`，点「更新内容」后 `{"dot":false,"seen":"1.3.6","dialog":"更新内容","notes":5,"tag":"当前"}`；圆点几何 6×6、底色 `rgb(128,70,243)`。`npx tsc --noEmit` 0 错；`test/help-menu.test.ts` 11/11（新增「未看过带圆点」「看过不再提示」两条）。截图 `docs/ui/verification/header-unread-dot.png`、`help-notes-dialog.png`、`dot-variant-corner.png`。

**遗留**：只看 localStorage，换浏览器或清缓存会重新提示一次；没有「标记全部已读」入口。未提交，等用户决定是否作为 1.3.7 发出去。

### 2026-12-05 · 发版不再在 publish 阶段重跑测试，出包收成一条命令

**背景**：1.3.3 与 1.3.5 两次发版都死在 `@semantic-release/npm` 的 `prepublishOnly`：semantic-release 在 prepare 阶段就把 `package.json` 改成新版本、打标签并推走，进 publish 阶段才 `npm publish`，而 `prepublishOnly` 会在改过版本的树上重跑 `npm test`，与版本相关的断言必然与时序赛跑；结果是标签留在远端、npm 上没有包，留下两个空版本。

**决策**：① `prepublishOnly` 收缩为 `npm run build`，测试只由 CI 第一关 `npm run check` 在推送的提交上把关——同一批改动不在被改过输入的树上验第二遍。② 新增 `npm run pack`（`tools/pack.mjs`）：`npm run build` → `npm pack` → 按 tarball 的 SHA-256 前 8 位改名，替代原来「构建、pack、改名」三条手工命令，也让 AGENTS.md 里那条按哈希改名的规矩变成默认行为。放弃：在 publish 失败后自动删远端标签（需要额外 workflow 步骤与 PAT 权限，且失败原因已从源头上消掉）。

**证据**：`npm run pack` 连跑两次都产出 `dsh-workbase-1.3.6-c87319dd.tgz`（1033750 字节、7 个白名单文件），哈希相同说明构建幂等；`npx tsc --noEmit` 退出 0。

**遗留**：`v1.3.3`（→ `e151ef5`）与 `v1.3.5`（→ `fe1de7c`）两个空标签仍在远端，npm 上没有对应包；publish 失败仍会先推标签（semantic-release 的顺序），本次改动只是消掉「因为测试而在 publish 阶段失败」这类可预期的失败。

### 2026-12-04 · Catppuccin 色板下载改三源兜底：同源退避一次、总预算 25s

**背景**：用户问「有没有降级措施，可以稳定下载的？」。核对现状只有一条韧性——色板下载成功后写进偏好（`terminalPaletteSchema` 的 `catppuccin` 与 `sourceRevision`，后者正则 `^[0-9a-f]{40}$`），之后离线可用；下载动作本身是单源单次：`raw.githubusercontent.com/catppuccin/palette/<rev>/palette.json`，15s 超时、`redirect:'error'`、262144 字节上限，失败只剩「请重试」。实测同一 commit 下 `cdn.jsdelivr.net/gh`、`fastly.jsdelivr.net/gh`、`gcore.jsdelivr.net/gh` 均 200、83516 字节、SHA-256 前 12 位同为 `4bc114bb6b3c`（与 raw 逐字节相同），且都接受 `redirect:'error'`；反过来 `unpkg.com/@catppuccin/palette@1.8.0/palette.json` 与 `cdn.jsdelivr.net/npm/@catppuccin/palette@1.8.0/palette.json` 都是 404——该 npm 包根目录没有 `palette.json`，不能当镜像。

**决策**：只做 A+B 两条，不放宽安全模型。① 三源有序 allowlist，全部硬编码、指向同一个 `CATPPUCCIN_REVISION`：raw → cdn.jsdelivr.net/gh → fastly.jsdelivr.net/gh（gcore 实测 1.7s 偏慢，不纳入）。② 单次超时 15s 降到 8s，整体预算 25s，逐次用 `Math.min(attemptTimeout, deadline - Date.now())` 收紧，避免多源串行把「正在下载…」拖成假死。③ 同源 500ms 退避重试一次：非 200 与网络错误算瞬时失败（`transient`），结构不完整／体积超限算内容失败，直接换源不重试同一份坏内容。④ 调用方 abort 立即透传，不进退避、不再试后续源。⑤ 最终错误统一成「已尝试 3 个源，请检查网络后重试。」，但内容类失败保留原 code（`palette-incomplete`／`palette-too-large`），不覆盖成 `palette-download`，否则 rpc 层会丢掉「色板不完整」的可分辨性。放弃：内置 83KB 色板快照（进 dist、会随版本过期）、本地文件导入（多一条用户可见路径与一套校验）、把 npm 包当第二源（路径不存在）。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 0 错；`test/terminal-palette.test.ts` 8/8，新增 4 条——首选源 503 后落到 jsDelivr 成功（同时断言首个 URL 是 raw、末个是 `cdn.jsdelivr.net/gh`）、瞬时 `TypeError('fetch failed')` 退避后第二次成功（调用计数 2）、全源全重试失败报 `palette-download` 且文案含「已尝试 3 个源」（调用计数 2×3=6）、退避期间 abort 只请求 1 次即停。全量 895 项／868 通过／20 失败／7 跳过，20 项与 palette 无关（`help-menu`、`release-notes`、备份与符号链接 `EPERM` 等既有未提交改动与环境基线；`git status` 显示这批文件本轮未触碰）。`node build.mjs` 连跑两次 `lib/client.js` 均 1798594 字符、SHA-256 `C1580A59099DD5393EFE8AADD93738DE1909DFD434522A1CF8F5A403028A17EB`（幂等），`dist/index.js` 2743054 字节、`5D3DA60E022A39759BDB6499AA21D8E55422CEE593FD654D52F3CD1FB76C529B`。本机沙箱禁止 esbuild／tsx 启动子进程（`spawn EPERM`），定向验证改走 `tsc -p` 临时配置输出到 `.tmp-js` 后 `node` 直接执行该用例文件，`.tmp-js` 已删除；整套测试与 `build.mjs` 在放宽权限的一次运行里完成。

**遗留**：三源都在境外，整片网络不可达时仍会失败；没有本地缓存回退与内置快照，首次安装且完全断网依旧拿不到色板（已下载过的老用户不受影响）。未在真实宿主里断网或屏蔽单域名实测，验证停在单测与构建层；最坏等待从 15s 变 25s，界面没有进度或剩余时间提示。jsDelivr 是第三方 CDN，可用性不受本站控制。

### 2026-12-04 · 顶栏加帮助与反馈入口，更新说明与 CHANGELOG 分三层

**背景**：用户的诉求是「顶栏放一个问号图标，点开有更新内容和问题反馈两项」。真做下去暴露两个前置问题：更新内容没有数据源，且 `CHANGELOG.md` 自 0.3.1 起每版只有标题、0 条 bullet——用户点开「查看全部版本」会看到一张空表。

**决策**：① 入口挂在设置之后、项目侧栏之前，不新写定位、键盘和收起逻辑，全部复用 `ui.tsx` 的 `usePopup` 与 `Modal`；② 更新内容分两层：`src/shared/release-notes.json` 手写 3–5 条用户可感摘要（弹窗只展开最近 5 个版本，更早的跳 `CHANGELOG.md`），台账仍由 semantic-release 维护；③ 没有改默认 preset，只替换 writer 的 `transform` 与分组排序（`release-notes-writer.mjs`），保留 angular 的模板与链接规则；④ 顺手把 0.2.38 起的 14 个标签按真实插件链回填进 `CHANGELOG.md`。放弃的方案：给 `@semantic-release/changelog` 换 `conventional-changelog-conventionalcommits` 预设（需要新装依赖，且仍要处理中文 type）；以及在菜单里放「立即升级」（升级已有官方插件更新流程，重复入口会分叉）。

**证据**：`npm run typecheck` 0 错误；`npm test` 891 项／866 通过／18 失败／7 跳过（18 项仍是符号链接 `EPERM` 等环境限制，与 HEAD 基线一致；新增 `test/help-menu.test.ts` 9 条、`test/release-changelog.test.ts` 5 条与 `test/prototype-css.test.ts` 1 条全过，后者直接调用真实的 `@semantic-release/release-notes-generator`，断言输出里出现「### 新功能／### 问题修复／### 文档」）；`npm run build` 连跑两次 `lib/client.js` 均 1797265 字符、SHA-256 `74BBF3CA3295CCA5AC3A5FAD65E8EDE0D57844F09F0A1872C9181F27B24FBDDD`（幂等）；回填脚本按标签区间跑出 14 个版本共 69 条 bullet（0.2.38 起逐版 1／17／2／21／2／2／2／2／14／3／2／5／2／2 条），版本日期取标签提交日。生成器默认 preset 丢弃中文 type 的位置在 `node_modules/conventional-changelog-angular/src/writer.js` 的 `transform`（未知 type 直接 `return undefined`）。组件本身用真实 CSS 渲染进无头 Edge 截图核对：`docs/ui/verification/help-dialog-{light,dark,empty}.png`（760×820，加 `--virtual-time-budget` 否则拍到入场动画的半透明中间帧）。截图暴露两个只有真渲染才看得见的问题：「当前」标签原本用 `--selected-bg`/`--selected-text`，主题里根本没有这两个令牌（改成 `--soft`/`--accent`）；整窗滚动会把「关闭」推到折叠线以下（改成列表 46vh 内滚动、页脚常驻）。

**真机复核**：`npm pack` 出 `dsh-workbase-1.3.2-01319267.tgz`（7 个白名单文件、1032310 字节，`lib/client.js` 与服务端 `dist/index.js` 装后与工作区逐字节一致），装进 `workbase-pre` profile 后 `dsh --profile workbase-pre` 起在 `127.0.0.1:3080`。用 CDP 驱动无头 Edge 实际操作：顶栏 `.header-actions` 依次是「添加项目／工作台设置／帮助与反馈」，点开后 `[role=menu]` 两项为「更新内容 1.3.2」「问题反馈」、脚注「当前版本 1.3.2」（`__WB_VERSION__` 注入生效，不是空串）；再点「更新内容」，弹窗标题正确、列出 1.3.2→1.1.1 五个版本、`.release-tag` 为「当前」、12 条要点、页脚「查看全部版本／关闭」，列表 `scrollHeight > clientHeight` 说明 46vh 内滚动生效。截图存 `docs/ui/verification/pre-workbase.png`、`pre-dialog.png`。这同时回答了此前「真机未验证」的空白：菜单定位、`usePopup` 的方向键与外部收起、宿主皮肤下的遮罩都跑在真实运行时里。顶栏打磨后又出过一版 `dsh-workbase-1.3.2-047c2492.tgz`（`lib/client.js` 1798070 字符）覆盖安装并重启，上面的悬停与间距量测、以及 `header-hover-*.png` 都来自这一版；`pre-workbase.png`／`pre-dialog.png` 来自前一个包，两者只有顶栏按钮内边距与悬停底色的差别。

**顶栏图标打磨**：用户在 pre 里看深色顶栏后指出「？图标左右间距有点宽」「设置和？悬停没有背景色」。量到的事实：`.header-actions` 是 `gap:8px`，`添加项目` 103×36，两个图标按钮 39×36（`padding:0 10px`，17px 图标两侧各撑 10px，图标之间实际留 28px）；悬停时 `backgroundColor` 恒为 `rgba(0,0,0,0)`——`button.flat{background:transparent}` 与 `button:hover{background:var(--hover)}` 特异度相同（都是 0-1-1），`button.flat` 源序在后，transparent 赢，于是所有 flat 图标按钮都没有悬停底色。决策：不动全局 `button.flat`（发送键等仍在用），只在 `docs/ui/ui-directions.html` 加三条只作用于 `:scope .app-header .header-actions > button.wb-icon` 的规则（`padding:0`、`border-radius:6px`、`:hover:not(:disabled)` 与 `[aria-expanded=true]` 取 `var(--hover)`、`:focus-visible` 用 accent 描边），`.header-actions` 间距 8→6px。证据：重建后 CDP 实测两枚图标按钮 36×36、padding 0、radius 6px，行内 gap 6px，悬停底色从透明变为 `rgb(243,244,246)`，`添加项目` 仍 103×36 未受影响（截图 `docs/ui/verification/header-hover-help.png`、`header-hover-settings.png`）。重建后 `lib/client.js` 1798248 字符、SHA-256 `0A468623006166EF57DD14DC12A92DB1A7003E3E1CFDC7E039A0758B7C86997E`（连跑两次一致），与 `workbase-pre` 里装的那一份逐字节相同。附带结论：宿主把主题令牌注入在面板根上，`getComputedStyle` 读到的 `--hover`／`--text` 是宿主的 `#f3f4f6`／`#1f2329`，不是工作台 `:scope` 里的 `#edf3f0`／`#22303c`，所以悬停底色跟着宿主配色走、深色主题下会自动正确；也正因如此无头实例里加 `dark` 类复现不出深色。

**图标之间的分隔线**：间距收到 36×36 + `gap:6px` 后，用户仍觉得「两个图标看起来是一对，但间距还是大」。先做了四方案真渲染对比（无边框 gap6／gap2／各自带框／合并成一组，拼图 `docs/ui/verification/header-spacing-options.png`）：字形之间的空隙如实测 25／21／25／18.5px，差距只有几像素，真正的问题是「两个无边框图标悬在空中、没有归属」。决策：不加边框（全站图标按钮都没有边框，加了顶栏会变成一排等大方块），改用原型里已有但被隐藏的 `.header-separator` 做分组竖条——它在 `@media(max-width:1100px)` 与 `(max-width:750px)` 两处都被 `display:none`，且 `<header>` 里原有的两个分隔条早就没在用。最终规则是一条 `:scope .app-header .header-actions>.header-separator{margin:0;flex:none;display:block}` 把 `margin` 归零（左右留白交给行内 6px gap），再加一条 750px 以下继续隐藏的覆盖。两个只有真机才会踩到的坑：① 临时对比脚本里注入 `.wb .app-header .header-actions{gap:2px}` 不生效，`CSS.getMatchedStylesForNode` 显示 `@scope` 内的 `:scope …` 规则特异度相同但排在最后，实测只能用 `!important` 才能压过；② 第一条规则落地后分隔条量到 0×0——被 `@media(max-width:1100px)` 里的 `.header-caption,.header-separator{display:none}` 命中，而工作台面板内容宽度通常就在 1100 以下，必须靠特异度（`.header-actions` 多一层）或显式 `display:block` 才能赢。证据：重建后 `lib/client.js` 1798964 字符、SHA-256 `90360251CF684B7D3D69673ACC4C900A77AA9A90589EEBBBC562B4309FED4E84`（连跑两次一致），包 `dsh-workbase-1.3.2-90360251.tgz`（1032850 字节）装进 `workbase-pre`；CDP 实测面板 1134px 宽时 `.header-actions` 依次为 `header-add｜wb-icon flat｜header-separator（1×16，rgb(229,230,235)，左右各 6px）｜wb-icon flat`，两个图标按钮仍 36×36、`gap:6px`；点开菜单后 `[role=menu]` 仍是「更新内容 1.3.2／问题反馈／当前版本 1.3.2」，展开态底色 `rgb(243,244,246)`。截图 `docs/ui/verification/header-divider-light.png`、`header-divider-narrow.png`。窗口压到 1000px（面板 944px）时分隔条仍在、图标仍 36px；750px 以下的隐藏分支未在真机触达，仅由生成 CSS 的规则顺序保证。

**改为材质分组（最终采纳）**：分隔线在真机上「一眼还是两个悬空的图标」，用户给出另一个方向——`添加项目` 用实心主色（对齐设置页的「保存设置」），两个图标加边框（对齐设置页的「取消」），据此撤掉竖条。落地只有三处：`Workbase.tsx` 的 `className="header-add primary"`（吃到 `.app button.primary` 的 `--primary-bg`／`--on-primary`）、设置按钮改 `<IconButton … outlined/>`（`outlined` 会去掉 `flat`，露出基础 `button` 的 `1px solid var(--line)` 与 `var(--surface)` 底）、`HelpMenu` 的触发按钮从 `wb-icon flat` 改为 `wb-icon`，并删掉分隔条规则与 750px 那条覆盖；顺带把图标圆角从 6px 改成 7px 与基础按钮对齐，另加 `>button.primary:hover:not(:disabled){filter:brightness(.95)}`（`.app button.primary` 特异度高于 `button:hover`，不补这条主按钮悬停没有任何反馈）。证据：真机实测 `添加项目` 103×36、底色 `rgb(128,70,243)`、白字、7px 圆角；设置与帮助均 36×36、白底、`1px solid rgb(229,230,235)`、7px 圆角（与「取消」同款材质）；`.header-separator` 已不存在；帮助展开态底色仍是 `rgb(243,244,246)`、菜单两项正常。`lib/client.js` 1798594 字符、SHA-256 `C1580A59099DD5393EFE8AADD93738DE1909DFD434522A1CF8F5A403028A17EB`，包 `dsh-workbase-1.3.2-c1580a59.tgz`（1032719 字节），截图 `docs/ui/verification/header-buttons-light.png`。主色来自宿主令牌，深色主题下会自动跟着宿主主色变。

**图标降为次级色**：材质分组后做了一轮 UI/UX 自查，量到 `outlined` 去掉 `flat` 会让图标色回落到基础 `button` 的 `var(--text)`（`rgb(31,35,41)`），两块深色字形套在描边框里与实心主按钮抢注意力；同时概览页输入卡的发送键也是 `--primary-bg`，一屏出现两个主按钮，层次被削弱。给出的三个改法是：静止态图标用 `--muted`、两枚图标合并成一组、以及把 `添加项目` 降回次级。用户回绝了合并（「合并起来太丑了」），只采纳第一条。这个判断有依据：合并成一组会暗示两个按钮属于同一族功能，而「设置」与「帮助」互不相关，并列的独立方块比分组更准确。落地是在真源的两条既有规则上各加一个 `color`：静止态 `var(--muted)`，`:hover:not(:disabled)` 与 `[aria-expanded=true]` 用 `var(--text)`。证据：真机实测静止态图标 `rgb(99,105,115)`、悬停/展开 `rgb(31,35,41)` 且底色回到 `rgb(243,244,246)`；几何未变（两枚 36×36、`gap:6px`、7px 圆角）；`lib/client.js` 1798631 字符、SHA-256 `4B7B4D169B934908EA860928D47BCB9273B4B8CBCB620793501EC68BC83C8B43`，包 `dsh-workbase-1.3.2-4b7b4d16.tgz`（1033250 字节），截图 `docs/ui/verification/header-buttons-muted.png`。没有动 `wb-sync`（同一行仍是无边框的 muted 文字按钮），因为它表达的是状态而非动作，材质不同是刻意的。

**发版时才暴露的一环**：第一次推送后 CI 的 `test & release` 挂在 `@semantic-release/npm`——它的 `prepublishOnly` 会在**版本已经改成 1.3.3** 之后重跑 `npm test`，而当时的用例要求「文案里有一条的版本号等于 `package.json` 版本」，于是 1.3.3 找不到对应文案、最新一条 1.3.2 对不上构建注入的版本，「当前」标记不渲染，断言失败、发布中止（run `47364740355`，`test/help-menu.test.ts:51`）。这是设计上的循环依赖：文案要随包先提交，版本号要到发版才知道。改法：`ReleaseNotes` 接受 `currentVersion` 入参（默认仍取构建注入的 `workbaseVersion`），用例显式传入并断言「只打一次标、对不上不打标」；同时补 1.3.3 的文案，把「最新文案不超过 `package.json`」放宽成「不落后一个补丁」。教训：任何断言「数据文件的版本 == package.json 版本」的用例，都会在 semantic-release 改完版本、跑 `prepublishOnly` 的那一刻失效；发版链路上的版本比较必须允许文案先行。

**遗留**：最终装进 `workbase-pre` 的是 `dsh-workbase-1.3.2-4b7b4d16.tgz`（`lib/client.js` 1798631 字符、SHA-256 `4B7B4D16…`），替换了同一天的 `01319267`／`047c2492`／`2791360f`／`90360251`／`c1580a59` 五版预览包。深色主题下的悬停底色与间距未在真实深色里截图（无头 Edge 新 profile 是浅色，主题存在浏览器侧）；只在 `workbase-pre`（web 启动）里验过，桌面 Electron profile 与 `desktop` 上的 1.3.1 未切换；`问题反馈` 只核对了 `window.open` 的目标常量，没有真的打开飞书表单（避免在自动化里提交数据）。截图里列表滚动条是浏览器默认样式，宿主皮肤下的实际样式未覆盖。`release-notes.json` 目前是我按 git 历史写的版本，用户原打算提供自己的文案，可直接替换同结构文件（顶层数组或 `{notes:[...]}` 都认）。`@semantic-release/github` 仍自行拼 Release 正文，未复用同一 transform，两边措辞可能不完全一致。

### 2026-11-29 · 三处打磨返工补齐：私人订制图标、我的连接空态、迁移记录着色

**背景**：用户复核后指出上一轮三处打磨只修了一部分——设置导航「私人订制」仍是 settings 图标、McpPanel「我的连接」tab 空态仍是纯文字，且迁移记录列表的状态着色与时间右对齐未做。核对源码证实：上一轮交付说明里「私人订制改 bot」与实际代码不符，McpPanel 只修了数据源 tab（:470），我的连接 tab（:396）漏掉。

**决策**：① `Settings.tsx` 私人订制改 `bot` 图标（七类 settings/palette/folder/bot/puzzle/components/archive 互不重复）。② `McpPanel.tsx` 我的连接空态分级：无连接时 `integration-empty`＋`plug`＋「暂无连接／添加连接后可在此启用工具并按项目分配。」，筛选无匹配保持一行 `integration-help` 提示。③ `MigrationPanel.tsx` 记录条目加 `data-migration-state`（done/expired/reverted 三态，图标 check-circle/clock/refresh），状态文案并入 small，完成时间改独立 `<time class="stats-item-when">` 右对齐。④ 原型 `ui-directions.html` 新增 5 条规则：`.stats-item-state` 居中、三态色 var(--success)/var(--warntext)/var(--muted)、`.stats-item-when` 右对齐 tabular-nums。放弃给 DiagnosticsPanel 补 emptyIcon——诊断 tab 自带 `diagnostic-empty`＋alert，走不到统计面板的通用空态。

**证据**：新增 5 个用例（mcp-render 我的连接分级空态、migration-render 状态着色与右对齐、prototype-css 三态色 5 断言、settings-render 七类图标去重、diagnostic-panel 自带空态），全量 876 项／849 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1789819 字符、SHA-256 `12A0F5AEE35BD77E65239835FEA546BC1809DDA0165F15D74BC3ED767C5ADF26`。真机（probe23b，预览包 `dsh-workbase-1.3.0-pre.20261129.19-78541816.tgz`，1029240 字节，SHA-256 `7854181603A6F668AE28BEA567DB7FCF07FCC69514B8C16148007786F9D88581`）：设置导航 7 项 path 全不重复、私人订制为 bot 图标（wb23-settings.png）；迁移记录条目 `data-migration-state` = expired/reverted 各一、`.stats-item-when` 时间右对齐；console 零错误。

**遗留**：我的连接空态真机不可达——该 profile 首页统计模块未开（`.stat-card` 数量为 0），McpPanel 唯一打开路径是首页统计卡，空态由 mcp-render 单测覆盖；统计项目面板的 emptyIcon 入参因诊断 tab 自带空态未接入任何调用点，保留待后续 tab 使用。

### 2026-11-29 · 全客户端空态兜底图清扫：六处补图、一处回归修复

**背景**：设置图标去重、统计空态、迁移弹窗三处打磨完成后，用户要求探测其他没有兜底图的地方一并修复。勘察全客户端 75 处「暂无/empty」候选，按上下文分三类：下拉列表框与内联小文本提示（列表框内提示、连接说明、暂无描述等）不补图；已有 `wb-empty empty`／`integration-empty` 的（首页、详情会话、RSS、技能、统计项目面板）不动；需要补图的 6 处落地。

**决策**：① `Detail.tsx` 待办空态补 `stats-todos` 兜底图，标题按状态分三态（筛选中「没有符合条件的待办」、完成页签「暂无已完成待办」、待处理「暂无待办」），说明文字随之切换——顺带修掉重写时丢失的「暂无待办」分支（空待处理组曾被误标为「暂无已完成待办」）并补词典 `暂无待办|No tasks`。② `Workbase.tsx` 顶层「暂时无法读取项目」错误分支改 `wb-empty empty`＋`alert` 图标（加载骨架不变）。③ `PluginUpdate.tsx` 三分支：加载中保持纯文字（瞬时态不摆图标）、读取失败 `alert`＋「未能读取插件／请重新检查。」、空列表 `components`＋「暂无用户安装的插件」，复用 `integration-empty`。④ `ProjectRulesSettings.tsx` 规则空态加 `file` 图标，原型 `ui-directions.html` 补 `.rules-empty svg` 居中规则（测试同步断言）。⑤ `McpPanel.tsx` 连接器来源空态从一行 `integration-help` 升级为 `integration-empty`（`plug` 图标＋「添加连接后可在此管理默认值与订阅刷新。」）。⑥ `MigrationPanel.tsx` 迁移预览未选目标时显示 `path-dots` 兜底图（沿用原句「选择目标项目后显示迁移预览。／暂无可迁入的项目。」，不新增词典键）。

**证据**：`tsc --noEmit` 0 错；新增 6 个渲染用例（detail-render 待办空态三态、plugin-update 三分支、rules-search 图标、mcp-render 连接器空态、migration-render 预览空态、prototype-css rules-empty 规则），全量 871 项／844 通过／20 失败／7 跳过（20 项既有 Windows 环境基线）；`node build.mjs` 双跑 `lib/client.js` 均 1788586 字符、SHA-256 `AC910BB81AE59AEE16C22327F4F856FC86F584058AC4C4FFCFE594B34E21BEDC`（幂等）。真机（headless Edge probe22，预览包 `dsh-workbase-1.3.0-pre.20261129.18-b23751ab.tgz`，1029022 字节，SHA-256 `B23751AB6282A25AA0864820986E3CEB86F4C12B393546A704C317898890EE4E`）：项目迁移弹窗未选目标显示路径点图标＋「选择目标项目后显示迁移预览。」（wb22-migration-preview.png）；设置 → 项目配置 → 项目规则空态显示文件图标（wb22-rules-empty.png）；迁移记录空态图标保留；console 零错误。待办空态与连接器／插件更新空态因本机数据非空不可真机复现，由单测覆盖。

**遗留**：待办空态真机截图需要等一个没有待办的项目；`integration-empty` 与 `wb-empty empty` 两套空态结构并存是原型既有设计，未合并。

### 2026-11-29 · 三处 UI 打磨：设置导航图标去重、统计与迁移空态补兜底图

**背景**：待办池三项——设置弹窗菜单图标有重复（7 个分类只有 5 个图标）、统计弹窗空态是纯文字没有兜底图、迁移/迁移记录弹窗空态与加载态同样单薄。

**决策**：① 新增 `puzzle` 拼图块图标（源在 `docs/ui/ui-directions.html` 主图标表，插件更新演示表同步补齐），「扩展配置」由 `components` 改用；「私人订制」改 `bot`（伙伴档案语义），7 个分类图标全部唯一。② 统计弹窗空态：`StatsProjectPanel` 新增可选 `emptyIcon` prop，非诊断空态复用与 RSS／技能面板同款的 `integration-empty`（图标＋标题＋说明）结构，首页统计卡按标签传入 `stats-running`／`message-circle`／`stats-todos`，诊断空态补 `alert` 图标；搜索无匹配维持纯文字不显示图标。③ 迁移面板：记录空态改 `integration-empty`＋`stats-history` 并补说明「预览不会生成记录；迁移完成后可在这里查看与撤销」；记录条目加状态图标（可撤销=check-circle、已撤销=refresh、过期=clock）；预览加载改三行脉冲骨架；详情页完成/撤销两行日期合并成一行。顺手修一个隐性 bug：骨架屏的 `animation:wb-pulse` 被 sync-ui 关键帧改名二次前缀成 `wb-wb-pulse`（引用了不存在的关键帧，脉冲动画静默失效），改回源写 `pulse`。

**证据**：`tsc --noEmit` 0 错；定向测试 43/43（stats-project-panel 新增空态图标断言、prototype-css 新增「骨架与迁移加载引用真实存在的 wb-pulse 关键帧，不得被二次改名」不变量）；全量 866 项／839 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1787649 字符、SHA-256 `A90CE243284165E56A3599BEAF030E384EF6869DB055EC19A47C5B5F430A95CB`（幂等）。真机（headless Edge probe20/21，预览包 `dsh-workbase-1.3.0-pre.20261129.17-f47f9be1.tgz`，1028676 字节）：设置导航 7 个图标无一重复（截图 wb20-settings.png）；「运行中」0 条时统计空态显示波形兜底图（wb20-running-empty.png）；「迁移记录」空态显示历史图标＋新文案（wb20-migration-empty.png），console 零错误。

**遗留**：迁移预览的加载骨架只过了测试与 CSS 断言，未在真实预览场景里观察过（需要真实迁移预览触发）；`IconName` 从 `ui.tsx` 导出供 `StatsProjectPanel` 复用，图标集再扩充时注意两处 icons 表（主表与插件演示表）都要登记。

### 2026-11-29 · 面板与视图共用入场动效：整体淡入加内容区上移

**背景**：直达修复后用户反馈「能否添加过渡动画，现在显示的很突兀」——面板打开与首页/详情切换都是瞬时出现。

**决策**：在视觉真源新增两层共用入场：`@keyframes panel-in`（纯淡入，`.app`→根节点 0.2s ease-out）与 `@keyframes view-in`（淡入+8px 上移，`.main` 0.22s `cubic-bezier(.22,1,.36,1)`，与设置抽屉同缓动）。范围只限「从无到有」的挂载：面板根每次打开重播、`.wb-home`/`.wb-detail` 每次互切或换项目重播（`Detail` 带 `key={projectId}`）；不碰设置抽屉、统计弹窗等已有入场，也不给运行中状态切换加动画。`sync-ui.mjs` 的关键帧改名表补 `panel-in|view-in`（硬编码列表，新名必须登记，参考既有 `wb-wb-pulse` 双前缀教训）。减少动态效果由原型既有的全局 `@media(prefers-reduced-motion:reduce)` 兜底，不另写。

**证据**：`test/prototype-css.test.ts` 新增「面板与视图入场动画完成改名并落到根节点与内容区」（断言 `wb-panel-in`/`wb-view-in` 关键帧与引用都完成改名、`.main` 引用存在、`.settings-panel` 不沾动画；首版断言写 `:scope .main` 失败——裸 `.main` 选择器不经过 `.app` 改写，修正为 `\.main\{`）。真机 `%TEMP%\dsh-pw\probe19.mjs` 16ms 采样：点击按钮后根节点 `wb-panel-in` 透明度 0→1 共 14 帧（约 220ms），随后详情 `wb-view-in` 0→1 共 11 帧；点「主页」回首页时 `wb-view-in` 再次从 0 播放；结束透明度均为 1，console 零错误。`tsc --noEmit` 通过；全量 864 项／837 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1785737 字节、SHA-256 `1278C8B956B899493CF25EBF687BB8F26F5AFB2037884B55C57C051B3099EFB6`。`docs/UI-DESIGN.md` 0.6 节补共用动效一段。预览包 `dsh-workbase-1.3.0-pre.20261129.16-e48ef096.tgz`（1028166 字节）装在 `workbase-pre`。

**遗留**：骨架屏与空态在根节点淡入范围内，随 `wb-panel-in` 一起浮现，无需单独动画；关闭面板无退场动画（宿主即拆即走，无退场钩子）。

### 2026-11-29 · 工作台按钮直达不再先闪一帧首页：先解析归属再开面板，暂存消费等快照回执

**背景**：同日「按钮直达所属项目详情页」上线后用户反馈「点击后会先跳到首页再跳到详情页」。原因：按钮当时**先开面板再异步解析**归属，面板挂载到快照回来、preferences 写入回执落地之间，工作台按旧 `selectedProject` 渲染了首页；且暂存消费在 effect 里立即 `clear()`，渲染兜底等不到写入完成。

**决策**：① `openWorkbaseForSession`（`src/client/entry.tsx`）改为先解析归属、再 `selectPanel`：`native-session-check` 成功时先把 projectId 写入暂存并通知，然后才打开面板；解析失败或无主视图会话仍打开面板（此时暂存为空，行为与原来一致）。② `Workbase.tsx` 渲染兜底：`focusProjectId = pendingProjectId && 项目存在 ? pendingProjectId : preferences.selectedProject`，暂存在途时首帧直接渲染目标 `Detail`；暂存消费改为等快照回执——effect 里项目不存在或 `selectedProject` 已等于目标才 `clear()`，否则发 preferences 写入（`consumingRef` 去重），回执落地后再清；`navigate()`（用户主动导航）也顺手清暂存，避免残留暂存把用户拽回目标详情。

**证据**：`test/client-entry.test.ts` 两例更新：「头部按钮解析…」断言先无面板、`setImmediate` 后面板与暂存同时就位；「解析失败时只打开面板」改用 mainView 会话 + rpc reject 走延迟兜底路径。`test/ui-interaction.test.ts`「头部入口直达…」消费断言前多推进一轮渲染（写入回执→快照→清暂存）。真机（`%TEMP%\dsh-pw\probe18.mjs`，16ms 采样）：点击 `.wb-return` 后采样序列只有 `-- → -D`，从未出现 `H`（首页）帧，详情为会话所属项目 `dot-agents.agents`，console 无错误。`tsc --noEmit` 通过；全量 863 项／836 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1785486 字节、SHA-256 `5D00397DC85E3B36B5ABB79B4644FAB4F89C41413DDCC3DA728267E65E39EBD4`。预览包 `dsh-workbase-1.3.0-pre.20261129.15-a0969bea.tgz`（1027935 字节）装在 `workbase-pre`。

**遗留**：直达打开面板的时机后移了一次 RPC（约 0.5s 内面板才出现），换取无闪烁；继续依赖 `retainedBy.mainView`（见同日按钮直达条目）。

### 2026-11-29 · 技能市场「20 张后停止填充」实测结案：按需续页符合设计

**背景**：dev-log `cbf1264e` 遗留「市场列表 20 张后停止自动填充，未确认是滚动填充阈值还是分页」，约定先测量再决定改不改。

**决策**：不改代码，先测量。`%TEMP%\dsh-pw\probe13.mjs`（headless Edge，记录 `/api/workbase/extensions` 请求与卡片数采样）：不滚动时卡片 0→10→20 后停；手动把 `.integration-records` 滚到底，续页请求随之发出、卡片 30→40；容器 `overflowY:auto`（40 卡时 scrollHeight 1242／clientHeight 542）。

**证据**：上述采样与请求数（loads 8→11→12 与卡片增量一一对应），console 零错误。`loadNextMarketPage`（`src/client/SkillsPanel.tsx`）的双触发点（onScroll 距底 ≤240、首屏不满补齐）与 `marketPage.hasMore` 都按设计工作。

**遗留**：无。该项结案。

### 2026-11-29 · 会话右上角工作台按钮直达所属项目详情页，web 壳点击区被标题行盖住一并修复

**背景**：用户要求「新对话和历史对话 右上角的 workbase 按钮点击后直接进入会话当前所属项目的详情页」——按钮原有行为只是打开面板。真机测量还发现更基础的问题：web 壳下该按钮不可点击，`page.click('.wb-return')` 30 秒超时，`elementFromPoint` 命中的是宿主会话标题行 `.an3WzG_titleRow`（静态元素按 DOM 顺序后绘制者胜）。`styles.css:209-217` 的 header subgrid 布局规则要求 `header[data-window-drag]` 与 `[data-conversation-header-leading]` 属性，当前宿主 DOM（`HEADER.an3WzG_header > .an3WzG_headerLeading`，无这些属性）不命中规则，布局没有生效。

**决策**：① 直达：点击时先解析再开面板——主视图会话取 `ctx.sessions.list.getSnapshot().byId` 里 `retainedBy.mainView > 0` 的那条（与宿主 `tree.ts` 的 `mainSessionId` 同式；SDK d.ts 用 `.ts` 后缀相对导入导致部分字段在本仓库解析下退化为 `{}`，需本地窄化）；workspace 归属用 `workspaces.list` 的 `sessionIds.includes`；项目用既有 `native-session-check`（`src/server/service.ts:1336`，纯解析、无副作用）。解析到的 projectId 存入新公开口 `api.pendingProject`（`src/client/api.ts` ClientPort 可选字段：`getSnapshot`／`subscribe`／`clear`），`Workbase.tsx` 用 `useSyncExternalStore` 消费：快照到达后 `clear()`、校验项目存在、`selectedProject` 与之不同才 `navigate()`（已一致就不重写 preferences）。解析失败只开面板，不暂存。放弃读 `uiWorkspace` 私有 `selection` 与服务端新增「当前会话」推断接口。② 点击区：`.wb-return` 加 `position:relative;z-index:1`——宿主各层均 `static`/`auto`，按钮抬一层定位即恢复命中，桌面端布局不受影响。

**证据**：`test/client-entry.test.ts` 新增两例（rpc stub 必须回 `{ok,value}` 信封，回裸 payload 会被 `caller` 判失败——踩坑）：「头部按钮解析主视图会话所属项目并存入 pendingProject…」「会话与工作区归属解析失败时只打开面板…」，19/19 过；`test/ui-interaction.test.ts` 新增「头部入口直达：挂载后消费暂存项目切到详情，未知项目只清暂存不切换」。真机（`%TEMP%\dsh-pw\probe14/15/16.mjs`）：修复前点击 30s 超时；修复后真实点击 → `.wb-detail` 渲染、项目名 `dsh-workbase`、面包屑「主页 dsh-workbase」，抓到 `native-session-check` 请求，console 无错误；`selectedProject` 已一致时不再发 preferences 写入。全量 863 项／836 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1784865 字符。

**遗留**：直达依赖 `retainedBy.mainView` 这一宿主内部结构，宿主升级按 `docs/HOST-COMPATIBILITY.md` 口径复查；分屏等多主视图场景取第一个命中。

### 2026-11-29 · 统计卡首帧落盘 sessionStorage：整页刷新不再等整轮扫描（服务端网关被测试契约否决）

**背景**：dev-log `9e6cc80d` 记录的另一个「先测量」项——整页刷新（或重启宿主连接）后统计卡首帧要等一轮完整 `skills.summary`；模块级 WeakMap（`src/client/extension-summary.ts`）只在连接存活期间有效，页面刷新即失。

**决策**：先试服务端网关：`src/server/skills.ts` 增加 `confirmedSummary()`（`checkedAt !== null` 且环境签名（projects+agents）未变时跳过 `scan()`），隔离跑测试全过；全量跑暴露三个 `test/skills-registry.test.ts` 用例挂——真实 registry 下 `writeFile` 外部改文件后立即读 summary，文件监听（WatchCoalescer 150ms 合并）未及失效，网关复用了陈旧结果。这批用例编码的契约是 **summary 必须每次自发现外部变更**，服务端网关与契约冲突，整体回滚（`git checkout -- src/server/skills.ts test/skills.test.ts`，两文件回到 HEAD），改在客户端补落盘：sessionStorage 键 `workbase.summary.<module>`（rss 带 `:<days>`），WeakMap 优先、sessionStorage 兜底；`count === null` 不落盘；读出坏值校验后丢弃。

**证据**：`test/ui-interaction.test.ts` 新增「整页刷新后仍用 sessionStorage 的确认值首帧显示，确认值落盘并在刷新后被覆盖」，102 项 100 过（2 条 Toast 失败为 HEAD 基线）。真机（`%TEMP%\dsh-pw\probe17.mjs`）：冷进首页 78 个「—」采样、3755ms 后数字 131；`page.reload()` 再进首页 1ms 首帧即 131、「—」采样 0；sessionStorage 落有 `workbase.summary.skills`／`workbase.summary.rss:7`。全量 863 项／836 通过／20 失败／7 跳过（20 项既有 Windows 基线）；`node build.mjs` 双跑 `lib/client.js` 均 1784865 字符。

**遗留**：跨浏览器实例（新开窗口、清 storage）仍走冷路径；`skills.summary` 单次仍整轮 `scan()`（热路径约 200ms），「服务端缓存」与「外部变更即时可见」的契约冲突没有两全方案，先不加。

### 2026-11-29 · 设置连续保存不再报 connection 错误：接续 revision 并补齐失败信封

**背景**：保留抽屉后暴露出一个旧缺陷——`src/client/Settings.tsx` 的 `confirmedRevision` 只在规则保存与偏好写入的回执里推进，主「保存设置」路径拿到的是布尔值，从不更新版本号。第一次保存把 revision 从 368 推到 369，紧接着第二次保存仍带 368，服务端 `assertRevision` 判为冲突；而 `src/server/rpc.ts` 的失败信封只有 `code`／`message`，缺 `details`，宿主连接层（`node_modules/@deepseek-ai/dsh-client-connection/lib/client.node.js:409`）要求 `details` 是对象，整条响应被判无效，界面只剩「connection: invalid server-response failure」。

**决策**：两处一起修，因为只修一处仍是坏体验。① 让设置保存能把回执带回来：`src/client/Workbase.tsx` 把 `run` 拆成 `execute`（返回 `{ ok, value }`）与布尔门面，新增 `mutateValue` 供设置抽屉使用；`src/client/Settings.tsx` 从返回值里取 `revision` 并推进 `confirmedRevision`，语义仍只接续本实例的写入回执，不采纳恢复后的新 snapshot。② `src/server/rpc.ts` 的失败信封补 `details: {}`，把冲突、权限、取消的真实文案还给界面，而不是被宿主判成无效信封。

**证据**：`.11` 上直打 RPC（`%TEMP%\dsh-pw\probe33.mjs`）第一次保存 `revision 368 → 369`，用 368 再保存得到 `{"ok":false,"error":{"code":"conflict","message":"工作台已在其他窗口修改或恢复，请重新打开设置"}}`，没有 `details`；`.12` 上同样操作返回 `details: {}`。真机（`%TEMP%\dsh-pw\probe36.mjs`，外观布局连点两个开关各保存一次）三次保存全 `ok:true`，revision 依次 372／373／374，冲突零次，Toast 三次「设置已保存」，console 无错。测试：`test/rpc.test.ts` 断言失败信封带 `details: {}`；`test/ui-interaction.test.ts` 新增「设置连续保存两次沿用上一次写入的 revision，不拿旧版本号去撞冲突」。全量 859 项／832 通过／20 失败／7 跳过（20 项为既有 Windows 基线，其中两条「拒绝保存／拒绝写入」在 HEAD `e317736` 上同样失败）。构建幂等 `4A6233AA…DB78`；预览包 `dsh-workbase-1.3.0-pre.20261129.12-fd85f6eb.tgz`（1027278 字节）。

**遗留**：`details` 目前恒为空对象，没有放字段级信息；`run` 的返回值语义扩成 `{ ok, value }` 后其他调用点仍只用 `.ok`，没有借机改造。
### 2026-11-29 · 设置保存后保留抽屉，RSS 编辑取消回到订阅列表

**背景**：两处「保存／取消之后去哪」的口径不一致。① 工作台设置的保存成功路径（`src/client/Settings.tsx` 提交闭包内的 `onClose()`）与取消走同一个关抽屉动作，用户改完一项还想改下一项时必须重新打开；② RSS 订阅的编辑器在保存后已回到订阅列表（`feed.update` 分支），但「取消」仍走 `setDetail({ kind: 'detail', id })`，把用户带进该来源的文章详情，同一个按钮两种去向。

**决策**：① 保存成功不再关抽屉，改用 `notify?.(t('设置已保存'), 'success')` 复用顶部 Toast 回执，抽屉保持打开可继续修改再保存；关闭只留三条既有路径：取消按钮、右上关闭、Esc（都仍走 `cancel()` → `flushRules()` 的规则落盘事务）。放弃「保存后停留 N 秒再自动关闭」（会打断连续修改）与「页脚内联回执」（用户已在看内容区，容易漏看）。② RSS 编辑器的取消改为与保存一致：`switchTab('subscriptions'); setFeedId(''); closeDetail();`，保留 `groupId` 与搜索草稿，不进入来源详情。

**证据**：`node node_modules\typescript\bin\tsc --noEmit` 无输出；`node --import tsx --test test/*.test.ts` → 858 项 / 831 通过 / 20 失败 / 7 跳过，20 项为既有 Windows 环境基线（`EPERM: operation not permitted, symlink`、Git 初始化、`spawn sqlite3 ENOENT`）；新增/改写用例：`编辑订阅点取消同样回到订阅列表，不进入该来源的文章详情`（`test/ui-interaction.test.ts`）、`设置保存成功后保留抽屉并给出已保存回执，父级 busy 未回落也不吞回执`（原「…关闭抽屉…」改写），同文件 `保存请求未回来之前重复提交只发一次请求` 与「设置保存失败必报错…」、`test/ui-audit-fixes.test.ts` 的 `A03：预保存等待期间 …`、`A03：普通设置仅接续规则写入回执的revision…` 的关闭断言改为「保存成功保留抽屉」（后者改用失败回执 `设置未能保存` 区分 CAS 拒绝）；`node build.mjs` → `lib/client.js` 1782930 字符、SHA-256 `351727085706AADF877FC3ADBABE4B3F02B49E585A542BBC3527091B831B948C`。

**遗留**：整页刷新后克隆 Toast 仍要重新轮询拿到任务（服务端 `cloning` 有持久化，未做首帧本地缓存）；设置抽屉的「设置已保存」走共用 Toast，3.5 秒后消失，没做页脚常驻状态行。
### 2026-11-29 · 克隆进度改走全局 Toast，首页不再占位

**背景**：`clone-project` 返回 `cloneId` 后表单立刻关闭，进度一度只挂在首页项目的占位卡上：卡片在「归档／收藏」筛选下被整段隐藏，状态文案只在 git 输出百分比时补一句，`Cloning into` 阶段只剩「正在连接仓库…」，而卡片长得和真实项目一样——用户先说「感觉直接就在工作区显示目录，但这个目录还没有建好」，在 .6/.7 上看了虚线占位卡之后又直接要求「没有进度显示啊，换成 toast 进度显示吧」。

**决策**：① 首页项目区不再出现克隆占位卡（`data-clone`／`wb-clone-card` 一并删除），首页只列真实项目，空态回到「这里还没有活跃项目」；② 进度改成 `Workbase` 层的全局 Toast（`data-clone-toasts`，`role="status"`、`aria-live="polite"`），不受页签、筛选、滚动影响，换到项目详情页照样可见；③ Toast 与共用提示同处页面顶部（`top:68px`，同一栈位；有共用提示时下移到 132px），不再压在底部输入区；④ 文案抽到 `src/client/clone-tasks.ts` 的 `cloneStatusText`／`cloneElapsedSeconds`／`cloneDetailText` 供各处共用：「正在克隆 14% · 已用 5 秒」＋git 原文（90 字）+线性进度条+「取消」，`registering` 阶段单独一句「克隆完成，正在登记项目」；⑤ 有任务时额外挂 1 秒 tick 只为刷新秒数，轮询仍是 2 秒；⑥ 克隆结束后**不另起提示**，就在同一张 Toast 里换状态：`cloneFinished` 就地渲染完成态（成功色调、`data-clone-toast-done`、6 秒后自动收起、可手动关闭），并让 `cloneSeen` 只把首帧就已结束的任务记为「已看过」，仍在克隆的任务结束时照常报结果；⑦ `PROGRESS_LINE` 允许 `remote: ` 前缀，git 压缩阶段的 `remote: Compressing objects: 14% (10/69)` 也能读成百分比。放弃方案：保留占位卡（换页就看不见）、只在表单里内联进度（表单关掉就没位置）。

**证据**：`src/server/service.ts` 的 `cloneProject`／`runClone`，`src/shared/project-clone.ts` 的 `PROGRESS_LINE`，`src/client/clone-tasks.ts` 三个导出函数，`src/client/Workbase.tsx` 的 `cloneNow` tick 与 `.wb-clone-toasts` 渲染块，`docs/ui/ui-directions.html` 的 `.wb-clone-toast*`（生成到 `src/client/prototype.css:27` 起）。测试：`test/clone-tasks.test.ts` 三分支文案与裁剪上限、`test/home-render.test.ts:240` 断言首页不再有 `wb-clone-card`／`data-clone`／「正在克隆」且空项目时是「这里还没有活跃项目」。`tsc --noEmit` 通过，全量 855 项／828 通过／20 失败／7 跳过（20 项为既有 Windows 环境基线：symlink `EPERM`、Git 初始化、`spawn sqlite3 ENOENT`），`node build.mjs` 双跑 `lib/client.js` 均 1781876 字符、SHA-256 `E2A44849665D0296542BD9FF126DFA52766AE49E4936E357FFD13BD7F4F9BC16`。真实宿主（headless Edge）实测克隆 `facebook/react`：1.2 秒出现 Toast「正在克隆 · 已用 1 秒 Cloning into 'D:\Projects\react'...」→ 6 秒「正在克隆 14% · 已用 5 秒 Compressing objects: 14%」→ 12 秒「正在克隆 10% · 已用 11 秒 Receiving objects: 10%」，同时 `[data-clone="true"]` 计数为 0，点「取消」后 Toast 消失，console 无错误；换到项目详情页后 Toast 仍在，截图见本机 `%TEMP%\dsh-pw\wb-toast-home.png`。位置（.9）实测：进度 Toast 与完成提示的 `getBoundingClientRect().top` 都是 68（此前进度在 `bottom:88px`）。单卡（.10）实测：克隆 `octocat/Hello-World` 时 `.wb-clone-toast` 计数始终为 1，1.2 秒是「正在克隆 · 已用 0 秒 Cloning into…」（`top=68`），完成后同一张卡变成「Hello-World 已克隆并添加」（`data-clone-toast-done=true`、`data-tone=success`、仍 `top=68`、`.wb-toast` 计数 0），1 秒后仍在、约 6 秒后消失，console 无错误，截图 `%TEMP%\dsh-pw\wb-toast-single.png`。此版全量 857 项／830 通过／20 失败／7 跳过（仍是同一批环境基线；`test/ui-interaction.test.ts` 里 2 条面板回执用例在 HEAD 上也同样失败，与本次改动无关），`node build.mjs` 双跑 `lib/client.js` 均 1782879 字符、SHA-256 `08D5DA7C7FF9306E7703E9876DEAD83AAB024BBD4F227A613C67A997A2700FC6`。

**遗留**：`Cloning into` 阶段没有百分比（git 只在计数行报进度），只能靠秒数表示仍在进行；登记阶段与百分比无联动；预览包 `dsh-workbase-1.3.0-pre.20261129.10-aff1751e.tgz`（1026837 字节、SHA-256 `AFF1751EC0DBA033EF0FA9E8E9775690152AE4F0A70E03A31F85783A60FC91F2`，内含 `lib/client.js` 1782879 字符、`08D5DA7C…`）只装在 `workbase-pre` profile，改动未提交。
### 2026-11-29 · 克隆页签只留仓库地址：位置跟随根目录，目录名取仓库名

**背景**：用户看截图指出「克隆到」与「目录名」两个字段多余：克隆位置应当跟随设置里的默认项目根目录，目录名本来就能从仓库地址推出来，不该让用户再填一遍。

**决策**：`AddProject` 的克隆面板删掉 `cloneParent`／`cloneNameEdited` 两个状态和对应输入框，提交时 `parent` 直接取 `root`、`name` 取 `cloneTargetName(url)`；没有默认根目录时按钮禁用并提示去设置，地址推不出目录名时报「无法从仓库地址识别目录名，请使用带仓库名的地址」。帮助文案按用户反馈只保留落点一句（不解释补齐规则与私有仓库凭据），Windows 根目录用反斜杠拼接。服务端 `clone-project {url,parent,name}` 契约与既有校验不变，`DirectoryInput` 仍只服务「添加已有项目」。原型 `docs/ui/ui-directions.html` 的同一弹窗同步改成「项目根目录／将克隆到的目录」两行预览，文案与实现一致。放弃方案：保留两个字段但默认填好——用户仍要确认一次，且位置口径会分散在设置与表单两处。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/project-form.test.ts` 4/4（断言只剩地址一个必填输入、帮助文案只剩落点「将克隆到 /root/repo」（不再解释补齐规则与私有仓库凭据）、提交 `{url:'https://github.com/org/repo.git', parent:'/root', name:'repo'}`、`root` 为空时不提交且提示设置根目录）；全量 `node --import tsx --test test/*.test.ts` 853 项 826 通过／20 失败／1 跳过，20 条与改前同一批环境基线（stash 本次改动复跑 `test/ui-interaction.test.ts` 与 `test/mcp.test.ts` 得到同样失败）；`node build.mjs` 双跑 `lib/client.js` 均 1781371 字符、SHA-256 `C12C0EEF20D7D1D15AD4D1629642209BEBA0701E9679AD4A097C90720D22FD6A`（幂等），`src/client/prototype.css` 未被改动（只改了原型里的 JS）；预览包 `dsh-workbase-1.3.0-pre.20261129.2-22e1b191.tgz`（1026245 字节，SHA-256 `22E1B1910511CEB01510D397FD4205C8D3A847E7CE0509C211C2DF36DF5EC08A`），已装到 profile `workbase-pre`。

**遗留**：真实宿主里的 `git clone` 没有跑（未在用户目录里克隆第三方仓库），只验证到表单层与单测；`desktop` profile 仍是 registry 版本，未装本次预览包。
### 2026-11-29 · 添加项目支持克隆远程仓库：后台任务卡片占位

**背景**：待办「添加项目支持远程仓库」（`30a9c0b8`）评估为第二难的待办：`AddProject` 只有「添加已有项目／创建新项目」两种模式，服务端 `addProject(path)` 只登记本地目录，没有 clone 路径，`GIT_TIMEOUT_MS=15_000` 也只够秒级命令。用户在两个方案里拍板（m00641）：长任务选 B——不在弹窗里等进度，首页先占一张「克隆中」卡；克隆成功后的补齐沿用「添加已有项目」的 completeOnImport，不另起一套。

**决策**：①协议层新增 `clone-project {url,parent,name}` 与 `cancel-clone {id}` 两条 `.strict()` 命令，`add-project` 不动；新增能力按提交 type「新增文件」走 minor。②同步校验留在 RPC 往返内（`cloneUrlIssue` 拒绝 file://／ext::／首字符 `-`，位置必须是已存在的绝对文件夹，目录名复用从 `createProjectDirectory` 抽出的 `projectNameIssue`，同名目录已存在直接报 `directory-exists`），校验过了才建任务并立即返回 `cloneId`；后台 `runClone` 走 `host.cloneRepository`（独立 `GIT_TERMINAL_PROMPT=0`，30 秒无 stderr 判挂起，失败／取消只删本次创建的目录），再 `await this.addProject(target)` 复用登记、绑定冲突、pendingImports 与补齐的全部逻辑——这保证克隆来的项目和手动 clone 再「添加已有项目」结果一致。③快照新增 `cloning: CloneTask[]`（phase：cloning／registering／done／failed／cancelled，60 秒后移除），前端有任务时轮询从 15 秒缩到 2 秒；首份快照只记不报，避免刷新页面重弹回执。④取消：`cancelClone` 先删 controller 再 abort，第二次调用返回 false；取消后 phase 为 cancelled，不登记项目。⑤弹窗第三页签「克隆远程仓库」按条件渲染而不是与前两种叠放——`.add-project-pane{grid-area:1/1}` 的叠放会把两个短表单撑到三字段的高度；克隆表单不走 `run()`，失败由表单顶部 `role="alert"` 内联（按 UI-DESIGN 三问规则：失败后要留在原地改地址），成功回执走 Toast。目录名默认取地址末段去 `.git`，用户手改后不再覆盖。放弃的方案：A（弹窗内进度条）会让弹窗阻塞数十秒且与「取消」语义打架；在 `add-project` 命令上加 `url` 字段会破坏 `.strict()` 既有契约。

**证据**：`npx tsc --noEmit` 0 错误。新增 `test/project-clone.test.ts`（地址校验、目录名推导、stderr 进度解析）4/4、`test/host-clone.test.ts`（`--progress` 与 `--` 隔离、失败只留关键行并删目录、取消报 cancelled、目标已存在不克隆）4/4、`test/project-clone-service.test.ts`（后台执行与快照、同步校验不启动克隆、失败／取消不登记不写绑定、RPC 透传）4/4、`test/clone-tasks.test.ts` 2/2、`test/home-render.test.ts` 新增克隆占卡 1 条、`test/project-form.test.ts` 新增页签用例 1 条，合计 30/30；全量 `npm test` 826 通过／20 失败／1 跳过，20 条失败全部是符号链接 EPERM、Git 初始化失败与 `spawn … ENOENT`（与改动前同集合）。`npm run build` 连跑两次 `lib/client.js` 均 1782791 字节、SHA-256 `D919FEE4…FCEAB`，较提示通道批次的 1772801 增 9990 字节。TDD 诚实记录：服务端四条用例先看到 RED（`cloneProject is not a function`、`Invalid discriminator value`）再实现；home-render／clone-tasks 两条是实现后补跑，未单独观察 RED。

**遗留**：浏览器视觉与真实宿主里的 git 克隆未验证（本机无 playwright，测试用注入 runner 不依赖 git 可执行文件）；`GIT_TERMINAL_PROMPT=0` 下私有仓库会直接失败，文案已提示先配置本机凭据，工作台不存 token；大仓库 `--progress` 之外没有总时长上限，只靠空闲超时；半成功（clone 成功、`addProject` 登记失败）目前显示为 failed 并带 register-failed 文案，目录保留，用户可切「添加已有项目」重试；原型 `ui-directions.html` 只模拟了页签与提交流程，没有「克隆中」卡片样式（卡片复用现有 `.wb-project.project-summary` 外壳，无需新 CSS）。

### 2026-11-29 · 提示通道二次扫描：三问分流写进规范，技能／连接器表单失败回归内联

**背景**：用户要求重新扫描提示通道并评审文档规则是否合理（m00302），随后批准全部建议（m00337）。扫描 `notify(` 21 处、`wb-warning` 34 处、`integration-form-error`／`integration-help`／`wb-help` 约 50 处，发现四处候选偏离，根因都在规范本身：UI-DESIGN L485 的「弹窗打开期间执行失败内联」与 L43「技能与连接器保存及来源操作失败也使用信息Toast」对同一类抽屉给出相反答案（「弹窗」未定义）；原位改名没有规则，技能来源改名失败走 Toast 而 RSS 分组改名失败内联在名称下方；L485 末句「项目迁移……执行与撤销仍缺安全宿主事务接口」已过时（迁移执行／撤销 11-22 已实现）。

**决策**：①规范改为可判定的三问（失败后要不要留在原地改输入→内联在字段／弹窗，原位编辑错误贴名称；只需知晓→Toast，含弹窗外单项动作失败与被拒绝的瞬时动作；读取／刷新失败→原区域或横幅），「弹窗」定义为含表单或确认按钮的模态框与抽屉，L43 相应改写，删除过时句，补 TerminalSettings 已知例外。这推翻了 11-23 条目「SkillsPanel 来源失败 toast 属 L43 明文规定，不改」的结论——当时是代码服从规范，现在规范本身改了。②代码对齐：`SkillsPanel.tsx` 来源改名失败 `setRename({...value, error})` 内联在名称下方（输入已有 `aria-describedby` 指向 `skills-source-error-*`）；`SkillsPanel.tsx` 详情保存的 `extensionCall` 包 try/catch → `setFormError`，草稿保留，落盘后的刷新失败仍走 run 的 Toast；`McpPanel.tsx` act 的 report 在 `!committed && (save|sourceSave)` 时 `setError` 内联，其余沿用 `reportFailure`；`McpPanel.tsx` OAuth 详情删掉「配置已保存。」前缀（该详情由「授权管理」进入而非保存后跳转，回执已由 act('save') 的 Toast 承担，只留持续状态）；`Settings.tsx` 第七张统计卡改为 `notify?.(…,'info')`，删除 `statError` 状态与持久 `wb-warning`，Settings 新增可选 `notify` prop，`Workbase.tsx` 两处调用传入。③`Home.tsx:80` 拖拽排序保存失败的 Toast 保留，由规范问题 2 明文覆盖。词典 `i18n-en.ts:537` 键同步去掉「配置已保存。」前缀。

**证据**：`npm run typecheck` 0 错误；客户端定向测试（skills-render／mcp-render／settings-render／rss-panel／mcp／i18n-index／prototype-css）71/72，唯一失败是 `mcp.test.ts` 的「损坏配置不会因未观察 ready 拒绝终止宿主」——它 spawn fnm 别名路径 `C:\library\scoop\persist\fnm\aliases\default\node.exe` 报 ENOENT，与改动无关；全量 `npm test` 812/837，18 项失败均为符号链接 EPERM、Git 初始化失败与同类 spawn 问题（本机无符号链接权限）。`npm run build` 双构建 `lib/client.js` SHA-256 幂等（`902F4062…9C9CF`，1772801 字节，较 11-23 的 1768769 增 4032 字节，来自 11-28 的 1.2.0 整改）。浏览器视觉与真实宿主行为未验证（本机无 playwright）。

**遗留**：UI-DESIGN L481（Toast 层级高于遮罩、弹窗开启不设 inert）与原型 overlay 规则（ui-directions.html:1939-1941）的冲突仍未裁决；L487「待更新：恢复旧视觉报告」仍在；TerminalSettings 的 notify 通道缺口待宿主侧注入方案。

### 2026-11-28 · 审查报告第三批：可测试性、Standards 坏味道与安全项

**背景**：review-2026-11-26.md 前两批（正确性 High、Standards 硬违规、性能类）修完后，用户指定修剩余三类：可测试性缺口（Quality 8 条）、重复与坏味道（Standards 65 Medium + 55 Low + 3 Nit）、安全 1 条 Low。目标 goal-ded214ef（30 轮）。

**决策**：1）可测试性 8 条全部补齐：设置保存守卫与重复提交、NativeComposer 选区映射（`composerInsertionRange` 加导出，新 `test/composer-insertion.test.ts`）、终端保存/着色（`saveOfficial` 加导出，abort 与超时判未确认）、语音三组件、`session-search` 全文 5 条新用例、MCP OAuth 守卫、附件工具往返、色板下载（`downloadCatppuccin` 加可注入 fetcher，失败包成 `WorkbaseError` 的 `palette-download`/`palette-too-large`/`palette-incomplete`）。2）安全条目实际校验点在 `mcp.ts:471-475` 与 `mcp-market.ts:178-181`，新增 `marketSourceAllowed`：https 一律放行、http 仅回环放行，文案改「来源需要 HTTPS 地址（仅本机回环允许 http）」。3）Standards 123 条按文件分 A–F 六组派发子代理并行重构；A 组新抽 `project-menu.ts`/`roving.ts`/`focus-restore.ts`/`fetchTodoResource`/`canSend`，B 组新抽 `panel-utils.ts`（usePanelAction/downloadBlob/useStatusPolling）与 `backup-labels.ts`，C 组新抽 `shared/fs-name.ts`/`server/restore-state.ts`，D 组抽 `splitSkillDocument` 到 shared，E 组抽 `rss-feeds.ts`/`rss-opml.ts`/`mcp-market-cache.ts`，F 组抽 `readIdentityKey`/`writeIdentityOnce`/`sourceStrategy`/`evictLoadedSession` 等。4）跳过与保留均记录理由：Composer 模型身份 JSON 持久化契约、RssPanel 字符串哨兵（记忆格式）、三份单飞协调器（flush 语义有意分叉）、rss.ts 整份 structuredClone 事务、personalization nlink 判定（官方 fs 不暴露）、project-initialization 内嵌默认文本（存量比对基准）。5）`test/skills-render.test.ts:40-41` 的源码文本断言与「提炼共享 usePanelAction」直接冲突，断言原样重定向到 `panel-utils.ts`（正则逐字不变）。

**证据**：`npx tsc --noEmit` 退出码 0；全量 `npx tsx --test test/*.test.ts` = 837 tests / 812 pass / 18 fail / 7 skipped，18 条失败与基线逐条同名（symlink EPERM、git 初始化、spawn ENOENT、backup A05、market 0o666）；`npm run build` 通过，`lib/client.js` 1772664 字符。`git diff --stat` 101 files +3409/−1467。过程事故两次（子代理 `git stash push -u` 短暂重置工作树覆盖 B 组未提交改动、C 组拼坏 `service.ts:57` 后自愈），均已当场恢复并复跑验证；临时文件（`.audit-smells-*.txt`、`tmp-git-probe.mts`）已清理。

**遗留**：浏览器视觉与真实宿主行为未验证；B 组 4 条、C 组 1 条、A 组 1 条按契约理由跳过；备份归档内容有一处预期内变化（宿主提供 sessionPersistence 时归档不再含 sessions-history 观察副本）；`review-2026-11-26.md` 仍未跟踪，全部改动未提交。
### 2026-11-28 · 按审查报告处理性能类条目（客户端 13 项 + 服务端 6 项）

**背景**：`review-2026-11-26.md` 的 Quality 轴列了约 25 条性能型 Medium，集中在客户端每次渲染/每次按键的全量重算与服务端只读路径的整份克隆上。用户指定先修这一类。

**决策**：
1）客户端优先修「按渲染次数放大」的地方（请求体积预检、词典索引、候选集合、列表小写化、导入预览防抖、轮询分级、记忆写入合并、重播索引上限），因为它们随使用时长线性放大。
2）服务端把 `change()` 拆成 `change()` / `read()` 两条通道：只读操作不克隆、不双比较、不写盘；但读通道必须先 `ensureBindings()` 惰性对齐，否则绑定没有建立点（先删干净直接改 `read` 时 `service-audit-regression` 与 `tools.test` 三条用例报「当前项目绑定不可用」，故保留一次 reconcile）。
3）`searchSessions` 改为自己构造可见会话集合（绑定一致的工作区会话 + 仍有效的工作树会话），不再借 `snapshot()` 拿可见集合——否则每次搜索都跑一遍宿主诊断与迁移核对。
4）`syncMigratedWorkspaces` 没有待清记录时直接返回（最常见情形不再列一次宿主工作区），有待清记录时列一次并传给逐条处理。
5）`runGit` 补 15s 超时与 `signal`：git 是外部进程，挂起会堵死共用串行队列；超时/取消都以 `code: -1` 返回，让上层按「读不到分支」显式报错而不是静默降级。
6）备份导出的逐事件写改为每 512 条一次批量写；扩展层项目投影的 `existsSync` 加 2s TTL 缓存。
7）诊断修复的 `validate()` 保持每次重新 `list()`：那里的重复读取是「驱逐见证」的语义要求，只把线性 `find` 换成 Map 会掩盖真实成本而不改变正确性前提，因此**未改**，留作已知项。

**证据**：`npx tsc --noEmit` 退出码 0；全量 `npx tsx --test test/*.test.ts` 的通过数与失败集见下方「遗留」；新增用例覆盖 `api-request`（3 条）、`i18n-index`（2 条）、`ui-memory-save`（1 条）、`plugin-update-observer`（1 条）、ui-interaction 内的轮询分级/记忆合并/扩展统计过期标记，以及 `host-features.test.ts` 的「检索不读全量会话、不触发诊断」两条断言。定向复跑：`service`/`service-audit-regression`/`rpc`/`tools` = 41/41、`migration`+`service` 46 项中仅 2 条既有 symlink EPERM 失败、`host-git`+`host-features`+`service` 8/8。

**遗留**：Windows 下既有的 18 条环境失败不受影响（符号链接 EPERM、`spawn sqlite3 ENOENT`、`spawn …node.exe ENOENT`、`test/backup.test.ts:132` 的 NTFS 备用数据流断言、`test/market.test.ts:470` 的 0o666 断言）。技能发现/监听、诊断修复、mcp 市场串行、rss 快照与 store 克隆、restore-archive 明文保留、tools 的 projectId、migration-ownership 索引与并行 realpath、backup-retention 的整包校验等条目本轮未动；浏览器视觉与真实宿主行为仍未验证。
### 2026-11-28 · 按审查报告修完性能类 Medium 条目

**背景**：`review-2026-11-26.md` 的 Quality 轴性能段列出约 30 处热路径浪费——客户端每帧重复序列化与轮询叠加、服务端只读入口也做整份克隆与两遍全量 JSON 比较、备份与 RSS 反复整包读写。这些都不改变对外行为，但决定长期使用后的卡顿与磁盘放大。

**决策**：
1）服务端只读入口（`listForAgent`、`readImage`、`readAttachment`、`gitBranches`、`sessionPreview`）改走新的 `read()`：不克隆、不双比较、不写盘；`ensureBindings` 仍只在需要时对齐一次——reconcile 是项目绑定的唯一建立点，只读路径直接跳过会让「绑定不可用」遍地开花（本批确实撞了 3 条用例）。
2）`searchSessions` 自己构造可见会话集合，不再为拿集合跑整份 `snapshot()`，从而不再连带触发宿主诊断。
3）`UiMemory` 的写入保持同步：先改成 `setTimeout` 尾随写、再改成微任务合并，都被 `test/client-launch.test.ts` 抓到「刷新后读到旧搜索词」。记忆是刷新后要接着用的状态，异步合并会丢状态，只保留「内容未变不写」的去重。
4）客户端轮询按活跃度分级（备份/恢复：进行中 1.5–2s、空闲 15s，隐藏页不轮询）、MCP 导入预览 250ms 防抖、插件工具栏 observer 只在工具栏相关变更时重算、i18n 文案索引预编译一次、侧栏候选集合与 RSS 列表小写化各只算一次。
5）Agent 工具的写入路径不再为拿 `projectId` 调用 `listForAgent`——新增 `projectForAgent` 只读一次绑定，待办全表扫描留给真正的列表工具。
6）服务端其余热路径：技能来源监听 150ms 合并（`WatchCoalescer`）、迁移 realpath 并行、备份单遍哈希（不再为校验二次整读）、恢复解包后立即删除解密明文 tar、迁移归属改索引查表、`runGit` 15s 超时、备份来源批量写、扩展路径存在性 2s TTL 缓存。

**证据**：`npx tsc --noEmit` = 0；`npx tsx --test test/*.test.ts` = 813 tests / 788 pass / 18 fail / 7 skipped（改动前基线 762/737/18/7，新增 51 条全部通过，18 条失败与基线逐条同名，全部是本机 Windows 环境项）；`npm run build` 通过（`lib/client.js` 1774341 字符）；`git diff --stat` = 62 files changed, 1743 insertions(+), 348 deletions(-)。新增测试文件：`test/api-request.test.ts`、`test/i18n-index.test.ts`、`test/ui-memory-save.test.ts`、`test/plugin-update-observer.test.ts`。

**遗留**：以下几条经复核后**刻意不改**，理由写在这里免得下次又被当成遗漏——①备份保留（`src/server/backup-retention.ts:27`）为读清单时间做整包解密+解包+摘要：这是「只删还能恢复的归档」的前提，改成只读清单就把删除判据换成未校验的文件元数据；②RSS 事务的整份 `structuredClone`（`src/server/rss.ts:90`）与 `rss-store` 的写前 `schema.parse` 是事务隔离与落盘校验本身，改共享结构要重做并发模型；③技能的 `observeEffect` 重复枚举与摘要/扫描串行依赖宿主 EffectReader 的时序契约，等待真实宿主行为再动；④诊断的 O(N²) 汇总只在冷启动全量检查时出现。浏览器视觉与真实宿主行为仍未验证。
### 2026-11-28 · 按审查报告修完 Standards 轴硬违规（5 High + 16 Medium）

**背景**：`review-2026-11-26.md` 的 Standards 轴指出 5 条 High 与 16 处 Medium 属于「违反仓库明文规则」，不是风格偏好：值导入宿主包、把失败宽泛降级成「能力缺失」、显示文案参与逻辑比较、手写复制共用控件。这类问题不改，后续每一处新代码都会照着错的样子写。

**决策**：
1）`skills.ts` 不再从 `@deepseek-ai/dsh-skill` 值导入判定函数，改成 `import type` + 本地读 `skill.invocation.modelInvocable`；新增 `test/host-imports.test.ts` 静态守卫（正则限定单条 `import` 语句，用 `[^;]*?` 而不是 `[\s\S]*?`，否则会从更早的 `import … from 'zod'` 一路跨过去误判）。
2）`skills-sandbox.ts` 与 `skills-files.ts` 的关联路径判定合并成共用 `bundleTarget` / `temporaryPath`，父进程先校验再交给子进程执行；新增「同一组畸形名喂给本地与沙箱写入」的差分用例（临时注释掉父进程校验可复现 RED：沙箱会去写空名条目）。
3）`migration.ts` 的 `canonical()` 只对 `ENOENT` 降级，其余解析失败置 `unresolved` 并阻断迁移；`rss.ts` 的保留分组名收敛到 `shared/rss.ts` 的 `rssGroupNameReserved`。
4）客户端显示文案一律按枚举键取译文：`Detail.tsx` 的优先级徽标走 `priorityBadgeLabels`，RSS 分组重名判定额外比对当前语言下的保留名；`ExtensionSettings` 复用新抽出的 `SettingsSubtabs`，不再手写第二套页签与键盘公式。
5）失败与缺失分开报：`ExtensionSettings` 的能力读取失败不再冒充「宿主不支持会话隔离」并给重试；`project-sidebar` 目录读失败与目录不一致用两句不同文案；`host.ts` 的 `gitBranches` 只在 git 明确说「not a git repository」时降级成无分支；`mcp-host` 只在 `ERR_MODULE_NOT_FOUND` 时降级；`rss-store` 区分系统读取失败与缓存损坏；`backup-sources` 的 `ctx.get` 抛错报「宿主能力读取失败」，不再说成缺能力；`mcp.ts` 的凭据清除与保存回滚都带上已完成/未回滚清单。
6）扩展层项目投影与服务端同判据（绑定路径要一致、已迁移源项目不可见），并抽成可测的 `extensionProjects`。
7）宿主给的中文兜底标题（默认工作区／新会话／未命名会话）在 `readSnapshot` 边界统一过 `t()`，服务端不再决定界面语言。
8）`extension-summary` 的已确认读数在读失败时保留原值但标 `stale`，首页按异常色提示；`docs/UI-DESIGN.md` 第 0 节补上这条例外（首帧防抖动只适用于扩展统计卡）。

**证据**：`npx tsc --noEmit` 退出码 0；`npx tsx --test test/*.test.ts` = 795 tests / 770 pass / 18 fail / 7 skipped，18 条失败与改动前基线同名（Windows 符号链接 EPERM、git 初始化、`spawn sqlite3 ENOENT`、`test/backup.test.ts` 的 NTFS 备用数据流断言、`test/market.test.ts` 的 0o666 断言）；新增 33 条用例全绿；`npm run build` 通过（`lib/client.js` 1771806 字符）。

**遗留**：浏览器视觉与真实宿主行为未验证；`Detail.tsx` 的优先级徽标、`Composer` 的「放弃并重新开始」只有纯函数/结构断言，没有渲染断言；`session-maintenance.ts:217-258` 经核对已由上批的两阶段校验与 `delete-partial` 覆盖，本次未改；Standards 轴剩余约 50 条 Fowler 坏味道与 Quality 轴其余条目未动。
### 2026-11-28 · 按审查报告修完 13 条正确性 High

**背景**：`review-2026-11-26.md` 对整棵 `src/` 做了三轴审查（231 条，2/2 双确认 226 条），其中 13 条判为 High（正确性），决定先修这一批。每条都先写失败用例、亲眼看它以正确原因失败，再改生产代码。

**决策**：
1）`session-maintenance.ts` 的驱逐见证改为按当前行会话判定（`evicted.has(sessionId)`），并把级联删除改成两阶段：全集合校验零副作用，提交阶段失败只抛带已完成清单的 `delete-partial`。
2）`mcp.ts` 握手看门狗语义收窄为「握手还没有结果」（`state !== 'connecting'` 即清定时器），不再把官方客户端的 `auth` 终态改写成超时错误。
3）`restore-archive.ts` 把内联扫描抽成 `scanArchive(plain, signal)`，用 `Parser` + `createReadStream` 手工管道，首个非法条目就 `parser.abort()` + `input.destroy()`；`t({file})` 返回的不是 List 实例、也没有 `abort()`，在 `onReadEntry` 里 throw 不会停止解析——这是不能继续用 `t()` 的原因。
4）`TerminalSettings.tsx` 的 `lifetime` 从 `useMemo(new AbortController)` 改成受管状态：卸载、模型替换、用户放弃各自独立 abort，`resetLifetime()` 同步复位 `saving`/`downloading` 等闩锁。
5）`MigrationPanel.tsx` 只有在「结果未确认或已完成但刷新失败」时才锁死重试；宿主明确拒绝时释放旧预览令牌并退回可重试状态。
6）`speech-playback.ts` 的 `streamRelease` 链改为 `Promise.all([...].map(item => item.catch(() => {})))`，取消回执失败不再毒化后续播报。
7）`Settings.tsx` 的保存回执不再看 `live.current.busy`（父级 `setBusy(false)` 要到下一帧才传播），失败必写 `setSaveError`，成功必 `onClose()`。
8）技能提交结果不确定时新增显式 `recover` 入口：清 `commitUncertain` 后重跑 `initialize` 的恢复核对，成功才放行写操作；`snapshot.recoverable` 驱动面板的「重新核对」按钮。A16 的「只允许重启恢复」语义保留，不做静默自动恢复。
9）默认来源导入该来源里已有的技能目录时按「接管」处理：只有路径正是本轮导入候选、且 digest 来自本轮预览时才把 digest 当 `expected`，其它「目标存在却无既往摘要」仍由 `fileTransaction` 拒绝。
10）附件工具把会话翻页扫描与附件字节校验挪到状态事务外（`scanSessionAttachment` / `scanSessionImage`），事务里只写引用。
11）未送达首条消息新增 `abandonPending()` 与「放弃并重新开始」，清闩锁与本次创建请求身份；重试仍复用原会话与原消息（既有契约与用例保持）。
12）`skills-sandbox.ts` 的技能目录事务子进程加超时（默认 60s，可注入），超时即 `SIGKILL` 并失败——串行队列不能被一个不退出的事务永久堵死。
13）`rss.snapshot` 增加 `light` 投影（不含 `body`/`bodyContent`），面板轮询改用 light + 中止上一次请求 + 页面隐藏时跳过，并用 `keepArticleBodies` 按 `id + sequence` 保留已读正文；正文仍由 `article.fetch` 按篇读取。

**证据**：`tsc --noEmit` 退出码 0；`npx tsx --test test/*.test.ts` = 779 项 / 754 通过 / 18 失败 / 7 跳过，18 失败与 11-25 基线逐条同名（符号链接 `EPERM`、Git 初始化、`spawn sqlite3 ENOENT`，另加 `test/backup.test.ts:132` 与 `test/market.test.ts:470` 两条在 HEAD 基线同样失败的 Windows 语义断言），无新增失败；`node build.mjs` 通过（`lib/client.js` 1770212 字符）。新增用例：`test/tools.test.ts` 5 项、`test/skills-sandbox.test.ts` 2 项、`test/rss.test.ts` 的 light 投影、`test/rss-panel.test.ts` 的 `keepArticleBodies`，其余修复各自在对应既有测试文件内先红后绿（`session-maintenance` 4、`mcp` 35、`restore` 17、`ui-interaction` 91、`speech-playback` 9、`skills` 13、`client-launch` 6）。

**遗留**：浏览器视觉回归与真实宿主行为未验证（本机没有 Playwright 与真实 profile）；`Composer` 的「放弃并重新开始」按钮只做了类型与手写用例层面的验证，没有渲染断言；13 条之外的 218 条（Medium 126、Low 79、Nit 3、单方确认 4）尚未处理。


### 2026-11-25 · 编辑订阅保存后回到订阅列表

**背景**：用户报「编辑订阅，保存后为什么跳到这个页面，应该跳到订阅列表吧？」（m01073），配图是 Hugging Face 的来源详情页（最近文章 20 条，底部「编辑订阅」「取消订阅」）。保存 `feed.update` 成功后 `src/client/RssPanel.tsx` 走 `setDetail({ kind: 'detail', id: feed.id })`，把面板切到该来源的详情视图。

**决策**：保存成功后 `switchTab('subscriptions'); setFeedId(''); closeDetail();`，即回到订阅列表并清掉来源筛选，但保留用户原来的分组范围。理由：用户是从列表的「编辑订阅」进来的，编辑完应该看到列表；`kind: 'detail'` 属于「只看这一来源最近文章」的另一个入口，不该是保存的落点。放弃的两个做法：留在详情页但加「返回列表」按钮（仍然多一步跳转）；保存后关闭整个面板（用户往往想接着改下一个来源）。

**证据**：`test/ui-interaction.test.ts` 新增 `编辑订阅保存后回到订阅列表，不进入该来源的文章详情`（断言写入参数、编辑器消失、`RssArticleList.props.query.feedId === ''`、无「最近文章」）；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/ui-interaction.test.ts` 79 passed；全量 `node --import tsx --test test/*.test.ts` 762 项中 737 通过／18 失败／7 跳过（18 项仍为既有环境基线）；`node build.mjs` 连跑两次 `lib/client.js` 均 1768841 字节、SHA-256 `61B55C7983435433F355475D777C1A16329FCBF431DEACFE80F6870A82FD6730`（幂等）；重打 pre 包 `dsh-workbase-1.1.1-pre.20261125.5-cb65f19c.tgz`（SHA-256 `CB65F19C6D88A4460B33B19C6DB4A7CA60FBF623C26EF3BE56F8A6E99CDE91B8`，1011138 字节）装到 `workbase-pre` 重启后用 headless Edge 实测（`%TEMP%\dsh-pw\probe9.mjs`）：点「Hugging Face的订阅操作」→「编辑订阅」→「保存订阅」后「最近文章」「取消订阅」「保存订阅」三处计数均为 0、Toast「订阅设置已保存」出现、文章列表照常显示，console 无错误。探针踩坑：来源行的菜单按钮被 `data-rss-drag="feed"` 的可拖拽行拦截 pointer 事件，`locator.click` 会超时，要用 `dispatchEvent('click')`。

**遗留**：编辑器里点「取消」仍会进入该来源的详情页（`onCancel` 的 `kind === 'edit'` 分支未改），本轮没动——没人报过，但它和这次修的是同一处体验，若觉得突兀可一并改成回列表；`feed.remove` 后的撤销 Toast 行为未复核。

### 2026-11-25 · 统计卡首帧改用上次确认的数字，切回首页不再等一轮

**背景**：用户问技能统计卡为什么「进一次，数字跳动一次」，预期只有第一次慢（m00931）。实测（headless Edge + `playwright-core`，`%TEMP%\dsh-pw\probe5b.mjs`、`probe6.mjs`）三次进出「项目概览」，`[data-stat-tab="skills"] .stat-value` 的采样是 `—`→`130`，分别为 347ms、**3166ms**、240ms，即每次挂载都从「—」重新等；而在页面内重放真实 `skills.summary` 请求 6 次耗时 216／182／211／200／211／180ms，数字始终 130，说明服务端热路径只有约 200ms，慢在「每次挂载都清空再等」，其中 3166ms 那次是和其他请求争 `SkillsManager.serial` 队列。根因在 `src/client/extension-summary.ts`：状态放在组件内，重新挂载即归零，`src/client/Home.tsx:204` 对非 ready 一律渲染 `—`，没有任何跨挂载缓存。

**决策**：把「已确认的读数」缓存在模块级 `WeakMap<ClientPort, Map<string, ExtensionSummary>>`（键为 `skills`／`mcp`／`rss:<days>`），挂载时用缓存做 `useState` 初值、后台照旧每 15 秒与 `api.subscribe` 刷新并覆盖缓存，首帧不再出现 `—`。用 `WeakMap` 按连接而不是全局单例：换连接（换宿主／换登录）自然失效，测试也不会互相污染。同一轮读数返回 `count === null`（宿主尚未确认生效）或请求失败时，若已有确认过的数字就保持原值、不退回「—」，短退避重试与 15 秒轮询继续跑——「保留上一次确认过的数字」不等于把未确认技能算进去。放弃的方案：服务端把 `checkedAt` 置空的行为改掉（那会让数字在目录变更后继续显示旧值且无法区分 pending）；服务端在 `checkedAt` 新鲜时跳过 `scan()`（能省约 200ms 后台耗时，但首帧由客户端缓存解决，暂时不动确认语义）。

**证据**：`test/ui-interaction.test.ts` 新增 `重新进入首页先用上次确认的数字填满统计卡，不等新一轮读取`（首帧 ready 且数字来自缓存、不发新请求，轮询后刷新到新值）与 `宿主未确认的新读数不撤下已经确认的数字`；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/ui-interaction.test.ts` 78 passed；全量 `node --import tsx --test test/*.test.ts` 761 项中 736 通过／18 失败／7 跳过，18 项仍是既有环境基线；`node build.mjs` 连跑两次 `lib/client.js` 均 1768838 字节、SHA-256 `A9E21EEAF20F7014F13DA40E58C7E9996EAD21212934BC2F37058AB76F85C285`（幂等）；重打 pre 包 `dsh-workbase-1.1.1-pre.20261125.4-0ee74d74.tgz`（SHA-256 `0EE74D74B2A2393137A23CDA66283FCC4D3E0540E71A727EAC8A84C72556AF22`，1011125 字节）装到 `workbase-pre` 重启后，`probe7.mjs` 三次进出首页第一次采样（0–1ms）就已是 `130`，全程没有 `—`，console 无错误。

**遗留**：缓存只在同一页面生命周期内有效，整页刷新或重启宿主后首帧仍要等约 200ms 的真实读数（这是「宿主确认才算数」的代价，未再压）；服务端 `skills.summary` 每次仍整轮 `scan()`，若后续要让首帧更快可考虑在 `checkedAt` 新鲜且未 `invalidateDiscovery` 时跳过扫描；数字长期不变时用户看不到刷新过程，本轮未加任何「上次更新于」提示。

### 2026-11-25 · 技能市场的失败提示只保留当前一轮读取

**背景**：用户反馈进入「技能市场」就有红字「数据源加载失败：ClawHub」（m00792 截图）。红字来自 `src/client/SkillsPanel.tsx:436-438`：它把快照里 `enabled` 且带 `issue` 的市场来源列出来。`issue` 由 `src/server/skills.ts` 的 `loadMarket()` 失败分支写入，并且是 state 的字段，会随 `store()` 整份写进 `~/.dsh/workbase/skills/state.json`。真实文件里 ClawHub 与 SkillHub 都还留着 2026-11-22 17:33 写入的 `技能市场拒绝内网、回环或保留地址`（1.0.4 时代还没放行 198.18 fake-ip 网段的旧结果），同文件 `market` 为空。用插件自己的 `fetchSkillCatalog('https://clawhub.ai/api/v1/skills?limit=10&sort=downloads')` 现在返回成功（9047 字节），`publicSkillAddress('198.18.0.251') === true`，说明当前读取没问题，界面上的红字是历史结果：成功读取只在内存里清 `issue`，而 `issue` 又会随任意配置保存写回磁盘，于是每次重启先读到旧提示，首轮读取完成前一直显示红字——截图里「红字 + 正在搜索技能」正是这个瞬间。

**决策**：把 `issue` 定义为「最近一轮读取的瞬时结果」，不跨重启、不进配置。`initializeOnce()` 解析 state 后清空所有 `marketSources` 的 `issue`；`store()` 持久化时把 `issue` 置 `undefined`；`loadMarket()` 每轮开始先撤下启用来源的旧提示，本轮失败再写回内存。放弃的两个方案：改 `publicSkillAddress`（该网段上一版已放行，与本次无关）；给红字加时间戳或「上次失败」措辞（仍然显示过期错误，只是更啰嗦）。客户端未改——快照里没有旧 `issue` 就没有可渲染的红字。

**证据**：`test/market.test.ts` 新增 `市场来源失败提示只属于本次读取，不跨重启显示也不写回配置`（旧文件带 `issue` 启动后快照无 `issue`；读取抛错后快照带 `/网络不可达/`；保存配置后磁盘上没有任何 `issue` 字段）；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/market.test.ts` 26 项 25 通过，唯一失败是既有基线「连接器市场本地缓存重启可直接读取…」；重打 pre 包 `dsh-workbase-1.1.1-pre.20261125.3-5308fbfe.tgz`（SHA-256 `5308FBFE42F3E2F2AB8C6977C19803B7E0659A328915B4C75C0081D74EAAF42C`，1010899 字节）装到 `workbase-pre` 后，headless Edge 在进入「技能市场」后 0.3s／0.8s／1.5s／3s／6s／11s 六个采样点都没有红字，卡片 0 → 10 → 20，console 无错误。

**遗留**：磁盘上 `~/.dsh/workbase/skills/state.json` 仍带着旧 `issue` 文本，要等下一次保存配置才被清掉（此前由 `initializeOnce()` 在内存里屏蔽）；桌面端 1.1.0 没有这段改动，升级前每次进市场仍会闪一次历史红字。首个真实采样里列表涨到 20 张就停，未确认是滚动填充阈值还是分页，本次未追。

### 2026-11-25 · web 壳下镜像子插槽不再重复声明，插件恢复激活

**背景**：预览包装到独立 profile 后，`dsh --profile workbase-pre --port 22720` 的 web 壳里完全没有侧栏入口（m00572）。服务端插件是正常挂载的（`/api/workbase/dispatch` 无 cookie 401、带 cookie 400 `invalid RPC envelope`），偏好默认也是显示（`src/shared/model.ts:83` 的 `defaultNavigation`）。用系统 Edge + `playwright-core`（仓库外 `%TEMP%\dsh-pw`）headless 抓 console 才看到真因：`web boot: warning: 1 entry did not activate` / `dsh-workbase: failed: Error: slot "conversation.input.model.label" is already declared (by an entry in "conversation.input.model" (WC))` —— 整个客户端插件激活失败，所以侧栏、工作台页面、输入区按钮一起消失。

**决策**：`src/client/entry.tsx` 把宿主条目镜像到自有槽位时原来原样复制 `children: model.children`（`workbase.model-selector`）和 `children: activity.children`（`workbase.input-activity`）。web 壳的宿主已经把 `conversation.input.model.label` 声明在 `conversation.input.model` 上，再声明一次就撞上 SlotCore「一个子槽只能有一个声明者」，抛错直接中断 apply。改法是只镜像仍是空位的子槽：新增 `undeclaredChildren()`，用 `ctx.slots.spec(key)` 探测（未声明才保留，探测方法缺失或抛错时保持原样），全部子槽都被占用时传 `undefined`。放弃的两个方案：整体不传 children（桌面端已工作的嵌套子槽会一起丢）；try/catch 兜底后重注册（首次 register 可能已部分声明，重试仍会撞 already declared，等于把失败从激活期推迟到渲染期）。缺省子槽只影响被镜像控件内部渲染，不影响插件整体加载，这是比「整个插件不激活」更好的降级。

**证据**：`test/client-entry.test.ts` 新增 `宿主已声明同名子插槽时只镜像空位子插槽，不因重复声明中断插件激活`（`spec` 只把 `conversation.input.model.label` 报为已声明，断言镜像注册成功且 children 只剩 `conversation.input.model.hint`）；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/client-entry.test.ts` 17 passed；重打 pre 包 `dsh-workbase-1.1.1-pre.20261125.2-aac60d36.tgz`（SHA-256 `AAC60D367A54EEB032AAD06FE3AE9E72D7EEE2D8A8C30F127154D9A5AF261D8F`）重装后复测：console 无任何错误，侧栏出现「项目概览」，首页统计卡读到「技能 123」与「订阅 0」，RSS 面板列表 127 篇——同时确认上一条的订阅列表修复在真实宿主里生效。

**遗留**：桌面端 Electron（`1.1.0`）没有这段改动，未复测，无法确认它在同一宿主布局下是否也走到这条冲突路径；被过滤掉的子槽在被镜像的选择器里不再渲染，本实例未观察到视觉差异，但窄屏与其它宿主布局尚未逐个核对；web 壳与 Electron 的宿主插槽布局差异本身没有归档，下次宿主升级要按 [HOST-COMPATIBILITY](../../docs/HOST-COMPATIBILITY.md) 再核一遍。

### 2026-11-25 · 订阅列表不再受统计时间范围裁剪

**背景**：用户反馈添加订阅后订阅列表不显示内容（m00306）。真实缓存 `C:\Users\yolo\.dsh\workbase\rss\cache-5cb116ad-171a-4835-81e3-163e18a1860e.json` 有 127 篇 HelloGitHub 文章（最新 2026-10-28），线上 `https://hellogithub.com/rss` 也是 127 条、首发 pubDate 与缓存逐字一致，解析与缓存都正常；列表为空是因为面板按统计时间范围过滤：`src/client/Workbase.tsx:97` 始终传 `recentDays={snapshot.preferences.home.statDays}`（默认 7 天，`src/shared/model.ts:66`），`src/client/RssPanel.tsx:87` 用 `rssRecentArticles` 裁剪列表、`:490` 把同一份裁剪数据喂给左侧导航计数、`:90` 空态文案也按窗口分支。HelloGitHub 是月刊，7 天内命中 0 篇，于是列表和计数同时全空，看起来像订阅没生效。

**决策**：用户裁决「这个七天只管统计卡的数字，订阅列表的文章该显示还是要显示呀」（m00346），即统计时间范围只作用于数字。改法是 `RssArticleList` 删掉 `recentDays` 入参、直接渲染 `snapshot.articles`（停用源、未知发布时间、早于窗口的文章都显示），`RssPanel` 不再给 `RssNavigation` 注入裁剪后的 articles（左侧计数随列表恢复），空态去掉「所选时间范围内暂无更新」分支统一为「暂无缓存文章」。`RssPanelProps.recentDays` 保留，但只表示「从统计卡进入」，用于重置筛选与滚动位置。首页统计卡的数字仍走服务端 `src/server/rss.ts:142` 的 `rssRecentArticles`，符合用户口径。放弃的方案：为空时自动回退显示更早缓存再在顶部加说明、或空态加「查看全部缓存」按钮——两者都要在列表里再解释一次时间范围，而用户要的是列表本就与统计口径解耦。同步删掉 `src/client/i18n-en.ts` 里两条已无人使用的译文。

**证据**：`node -e` 读真实缓存得 total 127、7 天窗口内 0、最新 2026-10-28，即改动前列表必然为空、改动后显示 127 篇；`test/rss-panel.test.ts` 的窗口用例改为「订阅列表不受统计时间范围影响，早于窗口、停用源与未知发布时间都照常显示」；`test/ui-interaction.test.ts` 两处断言改为「列表拿不到 recentDays」；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/rss-panel.test.ts test/ui-interaction.test.ts test/rss.test.ts` 102 passed / 0 failed；`npm test` 757 项中 732 通过／18 失败／7 跳过，18 项全是既有环境基线（符号链接 `EPERM`、Git 初始化、`spawn sqlite3 ENOENT`），不含本次改动；`node build.mjs` 连跑两次 `lib/client.js` 均为 1767715 字符、SHA-256 `C201B2B5F31BF4F1733413444183A5F568F6C19C9F57E547630335201D5D5A5C`（幂等）。

**遗留**：`src/client/i18n-en.ts` 同时带着上一批迁移工作未提交的译文改动，提交时要按 hunk 拆分，别整文件 `git add`；工作区其余改动（`MigrationPanel`／`DiagnosticsPanel`／`Workbase`／`api`／`migration` 等）与本次无关，不一起提交；统计卡数字（7 天内 0 篇）与列表（127 篇）不一致是用户要的口径，未额外加提示文案；未在真实宿主里目视确认（GUI 需认证、本机无 playwright 会话），改动未提交、未安装到宿主。

### 2026-11-25 · 首页技能数字首帧不再空等下一轮轮询

**背景**：用户反馈首页统计卡里技能的数字显示很慢（m00001）。隔离基准证明服务端不慢——真实目录 `~/.agents/skills`（8 个来源包、62 个 SKILL.md、208 个文件）下 `SkillsManager.summary()` 冷跑 114.0ms、热跑 14-16ms，`snapshot()` 1.9ms，count=102、errors=0。慢在链路语义而不是算力：`src/server/skills.ts:352` 的 `count: this.checkedAt === null ? null : global` 只有宿主把每个作用域的技能目录读完并且没有 `pending` 行时才给数字（`checkEffects()`，`src/server/skills.ts:827-848`；`observeEffect()` 在快照 `!complete` 时把行标成 `pending`，`src/server/skills.ts:876-898`），而客户端原来只靠 `setInterval(refresh, 15000)` 兜底（原 `src/client/extension-summary.ts`）。于是首帧撞上宿主目录未就绪时，卡片要等下一次 15 秒轮询才有数字，用户看到的就是「很慢」。

**决策**：不放松服务端的确认语义（数字仍只在宿主确认后出现，避免把未生效技能算进去），改客户端对「未确认」的等待方式：`src/client/extension-summary.ts` 增加 `RETRY_DELAYS = [400, 800, 1600, 3200, 5000]`，某一轮所有模块返回 `count === null` 时按该退避链重发，拿到具体数字即复位；15 秒常规轮询与 `api.subscribe` 依然保留并会清零退避计数，卸载时清除待触发的重试定时器。这样确认结果早到就早显示，最坏退化仍是原来的 15 秒轮询。放弃的方案：把 `checkedAt` 判断改成「有值就先给数字」——会让首帧数字在宿主确认前抖动，且掩盖 pending 状态；也放弃把轮询间隔整体调到秒级——请求量变成 15 倍，而慢的只是首帧与目录变更后那一小段时间。

**证据**：`test/ui-interaction.test.ts` 新增 `技能数字未确认时按短退避重试，确认后不再重试`、`卸载时清除未确认数字的短延迟重试`；`node node_modules/typescript/bin/tsc --noEmit` 无输出；`node --import tsx --test test/ui-interaction.test.ts test/ui-audit-fixes.test.ts` 99 passed / 0 failed；`node build.mjs` 连跑两次 `lib/client.js` SHA-256 均为 `A04D874C6D072BCAD14B729080D0D322FAF73FFFCCC587CC3DFD24B5FB0FF3D4`（幂等）。

**遗留**：真实宿主下的首帧耗时与退避命中率未测（GUI 需认证、本机无 playwright 会话），只看得到逻辑与单测层面；服务端 `effectReader()` 按作用域串行 `await`、整批共享 10 秒超时，若宿主目录确实长时间不完整，退避重试只会在 5 次后回落到 15 秒轮询，卡片仍显示「—」，属于服务端确认门的既有行为，本次未改。

### 2026-11-23 · 进入首页固定显示最顶部，移除首页滚动位置记忆

**背景**：用户反馈项目较多时进入首页默认被拉到屏幕最低，要求默认显示最顶部（m00001）。

**决策**：定位为首页「页面记忆」把上次滚动位置持久化到 localStorage 并在每次挂载时恢复（原 `src/client/Home.tsx:46` 的 useLayoutEffect 读取 `memory.homeScroll`，`onScroll` 持续写回；值存于 `src/client/api.ts` UiMemory 的 `dsh-workbase-ui-v2`）。项目多时页面长，旧偏移（尤其窗口高度变化后）直接落到页尾。按用户要求移除首页滚动记忆：`src/client/Home.tsx` 删除恢复 effect 与 onScroll 写入，进入首页始终显示最顶部；`src/client/api.ts` 删除 homeScroll 的 values 字段、getter/setter 与构造解析，旧存储键中遗留的 homeScroll 字段被忽略，不需要数据迁移。详情页草稿与分组滚动等其它页面记忆不受影响。

**证据**：`tsc --noEmit` 通过；`node --import tsx --test test/*.test.ts` 全量仅 13 项失败，均为既有 Windows 环境基线（11项 symlink EPERM、2项 spawn sqlite3 ENOENT，与同日迁移条目记录的基线一致），不含本次改动文件；`test/client-launch.test.ts` 改为断言 homeScroll 不再存在并通过，`test/loading.test.ts` fixture 同步清理；`node build.mjs` 通过，客户端 `lib/client.js` 1768208 字符。

**遗留**：从项目详情返回首页同样回到顶部（滚动记忆彻底移除后的取舍，如需保留可在返回路径单独恢复）；浏览器视觉与真实宿主行为未验证（本机无 playwright）。

### 2026-11-23 · 提示通道整改：操作回执走 Toast，弹窗内失败回归内联告警

**背景**：用户要求全项目梳理提示信息，找出「可以用 Toast 却在内容区域提示」的偏离（m00316）。分析约160处提示（71处 notify＋90处内联 `wb-warning`），按「消息寿命＋是否需要行动」四步判定（回执/持续状态、失败时弹窗是否打开、原型同场景对照、Notify 通道可达性）确认三处偏离：`Workbase.tsx` run() 在写入已落盘后的刷新失败把回执混进顶部横幅（「操作已完成，但刷新失败：…」），当时无弹窗打开；`DiagnosticsPanel.tsx` 修复成功后重新检查失败，把「操作结果已保留」回执与持续错误合并为一条内联；`MigrationPanel.tsx` 确认／撤销失败发生在弹窗打开期间（catch 路径不调 onClose），却按 2026-11-22 的接线转投 Toast，与原型 commitWrite 的「overlay 打开走 error()、否则 toast」规则相反。用户随后下修复指令（m00377）。

**决策**：三处整改通道，不动业务规则。①run() 引入 receipt 变量，catch 时也 notify(receipt)，横幅前缀改为「刷新失败：」，数据陈旧说明由横幅原有「· 数据可能不是最新」后缀表达；②DiagnosticsPanel 增加可选 notify，修复后重新检查失败拆为 Toast「操作结果已保留」＋持续内联「重新检查失败：…」，notify 由 StatsOverview 透传（Home.tsx 解构，Workbase.tsx 的 props 展开本就携带）；③撤销 11-22 的 Toast 接线：MigrationPanel 移除 notify prop，确认与撤销 catch 直接 setError，失败保留弹窗内联告警与重试入口；`test/ui-interaction.test.ts:144` 重写为断言内联 alert 含具体失败原因。McpPanel 部分成功 toast＋内联双重呈现、SkillsPanel 来源失败 toast 属 UI-DESIGN L43 明文规定，不改；TerminalSettings 保存回执内联是结构性障碍（终端页由 entry.tsx 注入、在 Workbase 根之外拿不到 notify），本轮不动。词典新增「刷新失败：{p0}」「重新检查失败：{p0}」「操作结果已保留」，删除已无引用的「操作结果已保留，重新检查失败：{p0}」（「操作已完成，但刷新失败：」保留，McpPanel 仍在用）。UI-DESIGN L485 补通道裁决。

**证据**：`npm run typecheck` 通过；定向测试（diagnostic-panel／diagnostics-feedback／ui-interaction／migration-render）88项全过；`npm run build` 通过，双构建 `lib/client.js` SHA-256 幂等（`315747C4…4604`，1768769字节），`dist/index.js` 2715935字节（`84BB38CB…AA46`）。本轮合计 13 文件 102+/47-。浏览器视觉与真实宿主行为未验证（本机无 playwright）。

**遗留**：UI-DESIGN L43/L481（Toast 层级高于遮罩、弹窗开启不设 inert）与原型 overlay 规则（ui-directions.html:1939-1941）的规范内部冲突未最终裁决；toast 无悬停暂停计时；TerminalSettings 的 notify 通道缺口待宿主侧注入方案。

### 2026-11-23 · 迁移撤销期阻断详情移至固定页脚并写明原因

**背景**：用户迁移「12345」项目被「项目存在未结束的可撤销迁移」阻断，排查确认本机 `dsh_workbase.json` 两条撤销期内 completed 记录（1234→12345 截止 2026-11-25 20:00、rea-gulugulu→默认工作区 截止 21:54），服务端阻断逻辑防止连续迁移破坏撤销链。用户随后要求把提示放 footer 并写明确（m00102）。

**决策**：阻断提示从滚动正文移到抽屉固定页脚左侧（取消／确认保留右侧）。`MigrationPreview` 增加可选 `undoBlockers`（id、源／目标标题、undoUntil），`src/server/migration.ts:79-87` 由 `some()` 改为遍历收集结构化详情（阻断判定条件不变），客户端按 `languageTag()` 本地化时间，逐条「源 → 目标（撤销截止：时间）」并说明「请先撤销相关迁移，或等待到期后重试」；有详情时不再重复笼统 blocker。不复用窄屏（650px以下）会隐藏的 settings-save-note，新增 `.wb-migration-footer-note`（`flex:1 1 320px`、`min-width:0`、可换行）；原型同步（正文移除 plan.error、footer 增 `#migration-footer-note`、无目标清空并禁用确认）；UI-DESIGN L11、英文词典、migration／migration-render 测试同步。

**证据**：该轮 9 文件 62+/21-；`npm run typecheck` 通过；migration-render 全过，migration.test 12项中10过（2项 Windows symlink EPERM 环境失败与 HEAD 基线一致）；`npm run build` 幂等。

**遗留**：真实宿主上撤销截止时间的本地化呈现未实测（无 playwright／真实 profile）。

### 2026-11-22 · 半完成发版回滚：删除 v1.1.0 标签与发版提交，修复后干净重发

**背景**：lockfile 修复推送后，发布 job 的 semantic-release 走到 publish 阶段才失败——prepare 阶段的发版提交与 v1.1.0 标签已推回 GitHub，但 `npm publish` 触发 `prepublishOnly`（npm test）因缺 uv 失败，npm 仍是 1.0.4、GitHub Release 未建。若保留标签，下次推送会按 patch 发 1.1.1，与提交 subject 的 1.1.0 永久错位。

**决策**：经用户确认，删远程 v1.1.0 标签、force-with-lease 去掉 CI 生成的发版提交（机器提交，生成几分钟且无人依赖），把 setup-uv 修复 rebase 后干净重发 1.1.0。教训：semantic-release 的 git prepare（提交+标签）先于 npm publish 执行，publish 失败会留下半完成状态；恢复时优先清理标签重做，不让版本号错位固化。

**证据**：gh run 45026758185 日志（Found 11 commits since last release → prepare 完成 → publish 阶段 `prepublishOnly` 失败）；`npm view dsh-workbase version` = 1.0.4 佐证未发布；262e6bf 与 v1.1.0 已删除。

**遗留**：无。

### 2026-11-22 · 发布 job 缺 setup-uv 导致 npm test 失败，与门禁 job 对齐

**背景**：lockfile 修复推送后门禁 job 通过，发布 job（semantic-release 的 npm prepare 触发 `npm test && npm run typecheck && npm run build`）在 `test/build-compliance.test.ts` 的 WebP 编码器测试失败。该测试（4c5ea32 新增）探测 `cwebp→magick→python(uv+Pillow)`，发布 job 只装了 node，没有 `astral-sh/setup-uv`；1.0.4 时代该测试不存在，故此前未暴露。

**决策**：发布 job 补 `astral-sh/setup-uv@v6`，与门禁 job 环境对齐；不放宽测试断言——门禁 job 同一套测试已验证 uv 存在时可通过。

**证据**：gh run 45026758185 门禁 job 全绿、发布 job `not ok 29 - 截图模块生成真正的 WebP`；release.yml 门禁 job 第 36 行有 setup-uv、发布 job 原先没有。

**遗留**：无。

### 2026-11-22 · lockfile 镜像直链导致 CI npm ci 失败，改写回官方源

**背景**：拆分提交推送后 GitHub Actions 门禁失败：npm 11.6+ 默认禁止 fetch remote 类型包，`package-lock.json` 里 linkedom 及其传递依赖共 21 条 `resolved` 指向 `registry.npmmirror.com` 直链（4c5ea32 引入 linkedom 时在镜像源环境下生成），CI 报 `EALLOWREMOTE: Refusing to fetch "uhyphen@https://registry.npmmirror.com/…"`。

**决策**：把 21 条 npmmirror `resolved` 改写为 `registry.npmjs.org`（URL 路径一致、integrity 不变）。不用 `--allow-remote` 或在 CI 配镜像——门禁环境不可控，官方源是唯一稳定基线；今后在镜像源环境生成 lockfile 后需检查 resolved 是否被改写。

**证据**：本地 `npm ci` exit 0（integrity 全部通过，证明镜像与官方 tarball 字节一致）；失败日志见 gh run 45026343752。

**遗留**：无。`PluginUpdate.tsx` 的 npmmirror 引用是镜像源 UI 标签判断，与依赖安装无关，保留。

### 2026-11-22 · 迁移记录补源项目状态快照与实体清单视图

**背景**：迁移记录此前只有数量对照与确认／撤销动作，回看批次时看不出源项目当时有哪些会话与待办、各自什么状态；源项目确认迁移后登记可能被移除，记录是唯一留存却缺源侧上下文。确认与撤销失败只在面板内联提示。本轮按约定先补日志条目再提交。

**决策**：`src/shared/migration.ts` 的 `migrationRecordSchema` 为每条实体增加可选快照字段 title／archived／running／done，并新增 `migrationCountsSchema`（active/archived/pending/done）与可选 `sourceState`（available/archived/agentCanChangeStatus/counts）；旧记录缺省字段保持只读兼容。`src/client/MigrationPanel.tsx` 新增源状态视图与实体清单视图，在记录详情展示迁移时点的源项目可用状态、数量对照与逐条实体标题及标记；确认与撤销改走根节点 Toast（`Workbase.tsx` 传 notify）。`src/server/project-rules.ts` 对 realpath ENOENT 返回 `directory-unavailable`（「项目目录不可用，无法保存规则」），替代裸错误。原型 `.wb-migration-content` 由 max-width:860px 改 min-width:0 放宽详情列宽。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 通过；`npm test` 755 项中 730 通过／18 失败／7 跳过，18 项失败全部为环境限制（`EPERM: symlink`、Git 初始化、`spawn sqlite3/node.exe ENOENT`），其中 backup 与 market 两条断言在 HEAD 基线 worktree 复跑同样失败，与本轮无关；`test/migration-execution.test.ts`／`test/migration-render.test.ts`／`test/project-rules.test.ts` 通过并覆盖快照与目录不可用文案；`node build.mjs` 连续两次幂等：`lib/client.js` 1767215 字节 SHA-256 `5302746136d1548d1fb426b18904430dd93cb5921b00092854f45ec53769f2b6`、`dist/index.js` 2715640 字节 SHA-256 `5375ac0973140885dbc1c0142e0fdeb84330b3ef04bcdb1cd0df87bf1b8be548`；`node secret-scan.mjs` 0 命中。

**遗留**：构建产物未重装到 profile `desktop`，宿主重启前界面仍跑旧代码；快照记录的是迁移时点状态，不随源项目后续变化更新。

### 2026-11-22 · 空会话延迟到首次输入才创建，浏览首页不再产生空会话

**背景**：用户追问两点——进入首页是否就创建空会话；快捷输入框选定项目就立即创建空会话是否不合理，应发送时再建。确认现状：`ComposerMenu` 挂载 effect（`src/client/NativeComposer.tsx` 398 行起）立即调 `prepareNativeComposer` 按 `[workspaceId, preset]` 键建／复用空会话并绑定官方输入壳（斜杠菜单、@引用、附件上传、草稿交接、模型选择都挂在会话上）。完全「发送时才创建」需要放弃官方输入壳退回自制输入框，代价大；与用户确认后取折中：首次输入／粘贴／附件／添加上下文时才激活创建。

**决策**：在 `src/client/Composer.tsx` 引入「未激活」态：持久化 `memory.composer.nativeArmed`（`src/client/api.ts`），未激活时不渲染 `ComposerMenu`、不建会话；输入 onChange／paste／拖入文件／点「+」触发 `armNative` 置位激活，`pendingActivation` ref 携带本次本地文字经新透传参数 `activationDraft`（`ComposerMenuProps`，`src/client/api.ts`）传给 `prepareNativeComposer` 第 9 参，`!from` 分支改为 `requestDraftInitialization(binding, { prompt: activationDraft, whenDraftExists: 'replace' })`（附件保留，`whenDraftExists` 语义见 `dsh-client-ui-conversation` `contract/input.ts:244-252`）；拖入的文件在激活前暂存于 `stash` ref，`onReady` 后 flush。常规挂载（详情页右栏等）不传 `activationDraft`，保持原 `sameDraft`/`nativeDraft`/`keep` 语义。`src/client/launch.ts` `submitNativeMessage` 发送成功清 `nativeSessionId` 时同时 `nativeArmed: false`，回到未激活态。

**证据**：`npm run typecheck` 通过；`npm test` 752 项中 727 通过／18 失败／7 跳过（18 项仍全部为符号链接／Git 环境限制），`test/native-composer.test.ts` 新增「延迟创建首次激活时以输入框文字替换宿主草稿；常规挂载仍保留官方草稿」（断言 seeds 为 `{prompt:'本地输入', whenDraftExists:'replace'}`／`{prompt:'本地输入', whenDraftExists:'keep'}`），`test/composer-files.test.ts` 新增「未激活时输入与拖入只置位 armed 并暂存文件，不触碰会话桥」，三个相关测试文件 41/41 通过；双构建幂等 exit 0，`lib/client.js` 1764886 字节 SHA-256 `8748f4c672243a9562c18734a95746dbd944551beb0561ec1ce1fde70654d292`，`dist/index.js` 2713370 字节 SHA-256 `6625f40a…fc0f` 不变。需求句已写入 `docs/PRD.md` 147 行，「当前状态」已同步。

**遗留**：构建产物未重装到 profile `desktop`，宿主重启前仍跑旧代码；真实宿主交互未验证（预期行为：激活瞬间模型区短暂空白、发送按钮在模型就绪前禁用）；升级用户记忆若残留旧 `nativeSessionId`，首次激活会复用该会话并以输入框文字替换其旧稿。

### 2026-11-22 · 快捷会话失效身份自动换新，不再报「不属于当前项目」

**背景**：用户截图报首页快捷会话出现「原生会话不属于当前项目」与「重试」按钮。取证确认根因链：诊断「删除空会话」（`src/server/diagnostics.ts` 经 `session-maintenance` 走 `maintenance.deleteWithinQueue(sessionId,{coldOnly:true,evict:...})`）会删掉首页预创建并存入页面记忆（`memory.composer.nativeSessionId`／`nativeHandoffs`，key=`JSON.stringify([workspaceId,preset])`）的空原生会话；再进首页时 `prepareNativeComposer` 复用旧 id，服务端 `checkNativeSession`（`src/server/service.ts:1231-1248`）因 `workspace.sessionIds` 不含该 id 抛 `WorkbaseError('forbidden','原生会话不属于当前项目')`（service.ts:1242）；客户端 `staleSessionError` 正则只匹配 unknown session／会话不存在／会话已被删除／no such session，不含这条消息，换新会话兜底不触发，「重试」仍用同一失效 id，永远失败。

**决策**：只动客户端恢复路径，不动服务端鉴权（会话必须属于当前项目的鉴权语义本身正确）。两处：①`src/client/NativeComposer.tsx` 的 `staleSessionError` 正则扩为 `/unknown session|会话不存在|会话已被删除|no such session|不属于当前项目/i`；②`prepareNativeComposer` 创建块加 try/catch——`access.create`／`ctx.sessions.create` 抛错且 `previous` 非空且命中 `staleSessionError` 时，清掉 `pending[key]`、`saved.creationRequests[requestKey]` 与 `nativeSessionId`/`nativeWorkspaceId` 并 `memory.save()`，随后不带 previous 重建（access 路径用新的 `crypto.randomUUID()` requestId）；未知错误仍保留原身份，维持「未知网络错误不换身份重建」的既有语义。

**证据**：`npm run typecheck` 通过；`npm test` 750 项中 725 通过／18 失败／7 跳过，18 项失败全部为 `EPERM: symlink` 或 Git 初始化类环境限制（改动前同样失败，与本次无关），新增测试「记忆里的会话被清理（如诊断删除空会话）后换新会话恢复，不再报不属于当前项目」通过（断言 `access.create` 的 previous 调用序列 `['a','']`、memory 状态恢复、`creationRequests` 清空，在 `test/native-composer.test.ts`）；`npm run build` exit 0，`lib/client.js` 1764085 字节 SHA-256 `2f9c43f1e8a4f3babdabea7c4ad871c6272bd70d26911b5cc1d8989e9f663444`，`dist/index.js` 2713370 字节 SHA-256 `6625f40a7c5f3c0ef7b36d73fc47fce60e00dc7191bc30ccafb09f03664afc0f`（与上一轮一致，服务端无改动）。

**遗留**：构建产物未重新打包安装到 profile `desktop`，宿主重启前界面仍跑旧代码；需按既有流程 `npm pack`、改摘要名重装后重启验证快捷会话恢复路径。git 工作区 24 个文件未提交（本轮新增改动为 `src/client/NativeComposer.tsx` 与 `test/native-composer.test.ts`）。

### 2026-11-22 · 诊断判据修正：缓存缺失不再是异常，空会话按官方冷读折叠复核

**背景**：用户复测仍报「删除后还是会显示重建缓存，无法删除」，9 个会话在诊断里反复出现「列表缓存异常」，重建与删除都消不掉。取证（官方 `dsh-session-projection-cache` 0.2.2-rc.5 源码 + 本机 `~/.dsh` 磁盘核查）确认根因链：①工作台把「无缓存行」当异常，而官方缓存是可丢失、可重建的派生加速数据，缺失走正常冷读——这成了永久修不掉的假异常；②宿主冷列表（`api-session-controller` 的 `summarizeCold`）在缓存缺失时保守返回 `blank=false`，工作台空会话检查因此跳过这些会话，它们又不属于任何工作区、侧栏不可见，唯一入口只剩「重建缓存」，形成死循环。9 个会话日志全部无 `turn/start`、无 `user/message`（只有 permission/preset、sandbox/mode、approval/policy、command/run×123、command/done×123、session/end-seed），按官方投影语义全部是空会话。

**决策**：两处判据一起修。①缓存检查改为纯接口健康检查：只对每个 stored 头部调 `cachedSnapshot` 确认接口可用，不再产「列表缓存异常」修复项（`repairDiagnostics` 的 cache 重建分支保留但不再有真实候选，重建失败消息改为统一 skipped）；②空会话检查在索引说 `blank=false` 时先查缓存行 `sessionListMetadata`——缓存证明非空的直接跳过，否则用官方 `sessionProjectionCache.coldSnapshot` + `sessionPersistence.open` 读完整日志折叠复核（折叠结果由官方 fail-soft 回写缓存行，后续检测回到快速路径），blank 且 lastPromptAt=null 才发候选，身份用 `[identity(h), h.createdAt]`（空会话 updatedAt=createdAt，与索引快速路径身份一致，复查不误跳过）。诊断面板空状态与说明文案、i18n、PRD、HOST-COMPATIBILITY 同步新语义。

**证据**：`src/server/diagnostics.ts` 缓存检查不再要求 sessions/waterfall；`test/diagnostics.test.ts` 32/32 通过——夹具 `coldSnapshot` 改为语义 mock（按 events 算 blank/lastPromptAt 并回写 snapshots）、`persistence.open` 改为功能性；重写「诊断只读头部与缓存」（cache 期望改 []）、「修复只使用内部维护接口」（删缓存重建段）、「服务快照合并」（补 controller 断言 empty issue 归属）、「修复RPC仅所有者」（改 empty kind）；新增 3 例：折叠复核+回写+身份一致+二次不读日志、turn/start 后不判空+缓存证明非空不读日志、折叠候选可删除。`npm run typecheck` 通过；`npm test` 749 项中 724 通过／18 失败（全部 `EPERM: symlink`，与本轮无关）／7 跳过；`test/diagnostic-panel.test.ts` 说明文案断言同步更新后 42/42。两次构建摘要一致：`dist/index.js` 2713370 字节 SHA-256 `6625f40a…fc0f`，`lib/client.js` 1763793 字节 SHA-256 `30389be7…ed8b`；`node secret-scan.mjs` 0 命中；包 `dsh-workbase-1.0.4-0cfafbf8.tgz`（1009187 字节）已装 profile `desktop`（added 1，Done in 713ms）。

**遗留**：宿主未重启，界面仍跑旧代码；重启后 9 个会话应显示为「空会话」而非「列表缓存异常」，可直接单删或一键删除，预期首次检测会为无缓存行的会话做一次性日志折叠（含一个 13MB 解码日志，秒级）。若删除仍有失败项，需按 failure 明细继续排查（本机无法旁路 GUI 的 401 认证做在线验证）。24 个文件未提交。

### 2026-11-22 · 概览运行中与待办补用途说明并去掉列表重复标题

**背景**：用户截图指出统计卡的运行中、待办弹窗内容缺少近期会话那样的标题与说明，要求与近期会话一致。上一轮（同日「补齐概览列表标题与订阅说明」）按用户要求给两页右侧列表补了「运行中会话／待办列表」小标题，本次方向相反：页头补齐后该小标题与页标题重复。

**决策**：三页签共用同一页头——`stats-page-heading` 标题加 `stats-page-description` 一行说明（运行中「当前正在运行的会话。」、近期会话沿用「最近 N 天更新的未归档会话。」、待办「尚未完成的待办，含手动创建与 Agent 创建。」），说明下沿用原型既有的 `padding-bottom:16px` 与 `1px` 分隔线，不新增字号、间距或新样式规则；删除 `Home.tsx` 传给 `StatsProjectPanel` 的 `resultHeader`，右侧列表不再重复标题。`StatsProjectPanel` 的 `resultHeader` 属性保留——诊断分类模式（`DiagnosticsPanel.tsx:204`）仍在使用。视觉真源 `docs/ui/ui-directions.html` 的 statsPanel `labels` 同步补两句说明并删除 `resultHeading` 拼装，避免真源与实现漂移；`docs/UI-DESIGN.md:7` 与本文「首页与概览」行改为新规则；英文词典补两条译文。

**证据**：`node node_modules/typescript/bin/tsc --noEmit` 通过；`node --import tsx --test "test/*.test.ts"` 746项中721通过／18失败／7跳过，18项失败全部为环境限制（11项 `EPERM: operation not permitted, symlink`、Git 缺失的初始化用例、`spawn node.exe ENOENT`），改动前同样失败，与本次无关；新增用例「概览运行中、近期会话与待办共用标题加说明页头，右侧列表不重复标题」在 `test/ui-interaction.test.ts` 覆盖三页标题文本、说明文本、单一 `stats-page-heading` 以及「运行中会话／待办列表」不再出现。`node build.mjs` 连续两次输出客户端 1762884 字符，`lib/client.js` SHA-256 均为 `8F1AD50BC0E4DD6CB3A140741160233F8B47E3E457FC0383A9D053304E668432`；`node secret-scan.mjs` 无发现。构建产物中的英文译文已确认进入 `lib/client.js`（`Sessions that are currently running`、`Open tasks, whether created manually or by an agent`）。本沙箱下 `npm run check` 不可用：npm.ps1 与 Node 测试 runner 依赖管道 stdio，需要完整访问权限才能执行。

**遗留**：未在真实宿主或 Playwright 中截图复核三页页头的实际间距与分隔线，视觉验收仍需在实际抽屉宽度下确认；原型待办页页头带「添加待办」按钮，正式组件没有该按钮，属既有差异，本次未改。另记一条踩坑：`docs/ui/ui-directions.html` 的 `.gitattributes` 是 `* -text`、仓库内存 LF，用 Python `write_text` 改该文件会按平台默认把全文转成 CRLF，产生「整文件重写」假 diff（本次曾出现 14891 行、`lib/client.js` 涨到 1766374 字符）；改写必须显式保留 `\n`。

### 2026-11-22 · 重建缓存先驱逐再重建、缓存判据改看行本身、覆盖块必须带!important

**背景**：上一轮改动在重启后的宿主里仍被用户判为无效：诊断面板还剩九个「列表缓存异常」会话，点重建缓存不消失；待办详情两列依旧错开。需要查清楚是「没生效」还是「判据本身不可能满足」。

**决策**：1）九个会话都不在任何 workspace 的 `sessionIds` 里，侧栏永远看不到，唯一入口就是诊断面板的重建缓存，所以必须让重建对「在宿主内存里但没在跑」的会话也能成立：新增 `release` 先 flush 再 detach 进日志，驱逐后重新判冷态，活动会话仍然拒绝；2）重建的收尾校验不再要求投影里有 `title` 行：只有系统事件的会话本来就没有标题行，按标题判会永远修不掉，改为只要求快照与日志恢复结果一致；3）检测判据同步改成「缓存行缺失或不含 values」才算异常，与 2 保持同一口径；4）两列对齐失败的原因是特异性而不是规则内容：`src/client/styles.css:113` 那条共享的 `.wb .wb-dialog label:not(…)×7` 是 (0,9,0)，`.todo-title-field` 本身就是 `<label>` 会吃到 23px 上边距，而优先级列是 `<div>` 不吃，`align-items:flex-end` 于是把优先级列顶高约 21px；上一轮的覆盖块 (0,5,0) 压不过它，因此整块改写为 `!important` 版本，不再比特异性。

**证据**：核查脚本 `C:\Users\yolo\AppData\Local\Temp\wb-devdoc\probe-sessions.mjs` 对九个 id 全部输出 `NOT-IN-WORKSPACE`，日志仍在 `~/.dsh/sessions/<项目目录>/session-<id>/session.v4.jsonl.zstd`（320B–2179725B），`~/.dsh/storages/session_projcache` 里对应行缺失；截图 1364×164 按像素测：标题标签 y=54-66、输入框边框 y=79/128，优先级标签 y=33-46、下拉边框 y=58/107，两控件都是 50px 高、整列差 21px，说明上一轮的 `height:40px` 根本没命中；改动见 `src/server/session-maintenance.ts`（`release` 与 `rebuildWithinQueue` 的驱逐分支、收尾改用 `isDeepStrictEqual`）、`src/server/diagnostics.ts:137-141`、`src/client/styles.css:312-324`；`npm run typecheck` 通过，`npm test` 745 项／720 通过／18 失败／7 跳过（18 项仍全是 `EPERM: symlink`），新增用例见 `test/diagnostics.test.ts` 与 `test/session-maintenance.test.ts`；`node secret-scan.mjs` 为 `findings: []`；两次构建一致：`lib/client.js` 1762846 字节、`dist/index.js` 2712869 字节。

**遗留**：仍要重启宿主才能看到界面效果；驱逐只在会话未活动时成立，正在跑的会话仍需先停止；两列对齐这次只从规则上钉死，最终像素待重启后目视确认。

### 2026-11-22 · 冷会话才能删、缓存重建静默跳过与两列错位

**背景**：用户复测后仍有两条问题：待办详情的标题列与优先级列错开，以及诊断面板里六个「列表缓存异常」会话删不掉、点重建缓存也不消失。

**决策**：1）永久删除在用户确认后允许驱逐宿主内存里的会话（`evict`），因为预览或读取过的会话在宿主里不算冷态，此前一律走冷会话判定而静默返回失败；2）缓存重建仍要求冷态，失败时不再计入「已跳过」而是显式列出原因，避免按钮看起来无效；3）空会话清理的复核阶段，缓存行是本次删除自己移除的，宿主空会话列表少掉这一条属预期，不再因此中止删除；4）两列对齐不再依赖原型作用域在真实弹窗里是否生效，统一在 `src/client/styles.css` 里按列首对齐并把两侧控件钉到 40px 高。

**证据**：`src/server/host.ts:216-218` 传 `evict: true` 并把失败文案改成「会话仍有活动或状态已变化，请停止后刷新重试」；`src/server/diagnostics.ts:229-231` 的复核条件增加 `!stage?.cacheRemoved`；`src/server/diagnostics.ts:252-261` 把缓存重建失败写入 `failures`；`src/client/styles.css:312-323` 新增 `.wb .wb-dialog.todo-detail-dialog .todo-detail-form .todo-compact-fields` 覆盖（选择器压到 dialog＋form 两级，才压得过同分且后加载的原型 `:scope` 规则）；`npm test` 744 项／719 通过／18 失败／7 跳过（新增一条缓存重建失败用例），失败项仍全部是 `EPERM: symlink`；`node secret-scan.mjs` 为 `findings: []`，退出 0；`dist/index.js` 2712316 字节、`lib/client.js` 1762495 字节。

**遗留**：仍未在重启后的真实宿主里看到效果，两列只按规则保证同列首、同控件高，最终像素需重启后目视确认；目标会话仍在宿主内存时，重建缓存仍要求重启宿主，未实现重建时驱逐。

### 2026-11-22 · 诊断清理不再因失效绑定失败

**背景**：用户报告两点——诊断里删除会话时提示「项目绑定不可用，请刷新或处理绑定冲突」（示例 `session-6f5c95fa-b8e0-4558-a868-d40aa5c83723`）；另有「重建缓存后，删除全部空会话还是会回到缓存异常」。

**决策**：
1）诊断清理的绑定核验只认仍生效的绑定。残留会话往往正是绑定已退休（`retired`）、已移除（`removed`）或宿主工作区已消失的那批，原实现先按 owner／工作区成员／`target.path` 找到旧绑定，再调 `this.writable(...)` 要项目与工作区都还在，于是这批会话永远删不掉。现在两处查询都排除 `retired`／`removed`，找到绑定才做归档只读校验，找不到就照常清理。
2）第二点先按「持久层有没有残留」排查：本机 `storages/workspace.json` 的 20 个 sessionIds 与磁盘会话目录一一对应，`storages/session_projcache` 的 23 条记录都带 `title` 行（3 个空会话的 `title` 为 `null`、`sessionListMetadata.blank` 为真），没有「索引有、磁盘无」的孤儿，因此本机复现不出删除后的缓存异常；不在无证据的情况下改缓存判定。

**证据**：`src/server/service.ts:716` 改成 `find(b => b.projectId === issue.projectId && !b.retired && !b.removed)`；授权回调的 `filter` 前置 `!b.retired && !b.removed`，并去掉回调里的 `this.writable(…)`（`assertWritable` 的归档校验保留）。`test/diagnostics.test.ts` 新增「绑定已退休或宿主不再列出工作区时，空会话清理不再报项目绑定不可用」，两种情形都断言删除成功。`npm test` 743 项／718 通过／18 失败（全为 `EPERM: symlink`）／7 跳过；`dist/index.js` 2711839 字节 `af4345a4…`、`lib/client.js` 1759983 字节 `2e4f7e81…`，连续两次构建一致；`node secret-scan.mjs` 为 `{"findings": []}`；打包 `dsh-workbase-1.0.4-3165f3f0.tgz`（1008306 字节）装到 profile `desktop`，两端摘要与包一致。

**遗留**：宿主未重启，改动未生效；第二点未在本机复现，需要用户重启后复测，若仍复现需提供删除后的诊断明细（哪几条、什么类别）。改动未提交、未发版。

### 2026-11-22 · 放行本机代理 fake-ip 段，修待办详情对齐与失效会话

**背景**：用户报告三处问题——技能市场数据源提示「拒绝内网、回环或保留地址」；待办详情的标题与优先级没有对齐；快捷输入框报 `sessions.retain: unknown session`。

**决策**：
1）把 `198.18.0.0/15` 从「保留地址」里放行。该段是 TUN／fake-ip 模式代理给公网域名分配的占位地址（本机实测 skillhub.cn、api.skillhub.cn、clawhub.ai、skills.sh 全部解析到 198.18.x），封掉它等于封掉所有市场数据源；真实主机不使用该段，放行不会让请求落到内网。RSS 侧同一策略同步修改，`198.51.100.0/24`、`192.0.0.0/24` 等仍拒绝。
2）待办详情不再依赖「控件高度碰巧相等」：标签 `display:block` 加固定 16px 行高，优先级列 `.theme-select` 填满 160px 列宽，触发器显式 `height:40px;min-height:40px;padding:0 12px;align-items:center`，与标题输入框同高同基线。
3）会话失效改成可恢复：`ctx.sessions.retain` 抛 `unknown session` 时清掉页面记忆里的死会话身份并重建会话，不把宿主错误抛进输入框；提交路径仍失败时给出「当前会话已失效，请刷新页面后重试」。理由是宿主重启、切 profile 或删会话都会让记忆身份失效，而输入框是常驻组件，报错会一直挂着。

**证据**：`src/server/skills-network.ts` 判定改为 `!(a === 198 && b === 51 && c === 100)`；`src/server/rss-network.ts` 去掉 `b === 18 || b === 19`；`test/rss-network.test.ts` 把 `198.18.0.1`／`198.19.255.254` 移入放行断言，`test/skills-repository.test.ts` 新增 `publicSkillAddress('198.18.2.51') === true`。`src/client/NativeComposer.tsx` 新增 `staleSessionError` 与重建分支，`test/native-composer.test.ts` 新增恢复用例并通过。样式改真源 `docs/ui/ui-directions.html` 后重新生成 `src/client/prototype.css`（`sync-ui.mjs` 只导出 `syncPrototypeUi`，直接 `node sync-ui.mjs` 不会执行）。`npm test` 742 项／717 通过／18 失败／7 跳过，18 项全是 `EPERM: symlink`（本机未开符号链接权限）；`lib/client.js` 1759983 字节 `2e4f7e81…`、`dist/index.js` 2711875 字节 `dc39a15e…`，两次构建一致；`node secret-scan.mjs` 为 `{"findings": []}`；打包 `dsh-workbase-1.0.4-6b7d4146.tgz`（1008321 字节）并装到 profile `desktop`。

**遗留**：宿主未重启，界面仍是旧代码；对齐是否到位需要目视确认（未在不触达用户会话的前提下截图验证）。18 项符号链接失败要在开启权限或非 Windows 环境复跑后才能算全绿。改动未提交、未发版。

### 2026-11-22 · 本地包改用内容摘要名并安装到 desktop profile

**背景**：用户要求用本地构建安装一次，并问本地包能否换个名字，避免与线上安装的同版本包重复。profile `desktop` 原来的 `dsh-workbase` 依赖是 registry 的 `1.0.4`，而本地工作区多出 198 项改动，两者版本号相同、内容不同。

**决策**：不改版本号绕开（版本号归 semantic-release，历史已有同样结论），改为 `npm pack` 后把文件名加上包 SHA-256 前 8 位，用 `file:<绝对路径>` 安装：profile 用 pnpm `hoisted`，同版本同路径会复用上次安装的内容，换文件名即换解析路径。该约定写进 AGENTS 出包段，同时保留仓库根直出、不加 `--pack-destination` 的规则。

**证据**：连续两次 `npm pack` 产出的包字节相同（1008130 字节、SHA-256 `7fff3360a5d38c3b81eff8886b6eceaa428a6f9cef4ceee1a60a6fc80fd16ffc`），说明 npm 11 的打包是确定性的；改名 `dsh-workbase-1.0.4-7fff3360.tgz`。`dsh plugin --profile desktop add "file:D:/Projects/dsh-workbase/dsh-workbase-1.0.4-7fff3360.tgz"` 输出 `reused 3`／`downloaded 0`／`added 1`，pnpm v11.28.5（其退出码显示为1，来自 shell 包装器的 `osuply-loadtime.cmd` 报错，pnpm 自身打印 `Done in 9.2s`，按安装结果判定成功）。安装后 profile `package.json` 的依赖变为 `file:D:/Projects/dsh-workbase/dsh-workbase-1.0.4-7fff3360.tgz`；`node_modules/dsh-workbase` 7 个文件与包内文件逐字节一致，`dist/index.js` 2711945 字节／`05e9f034…`、`lib/client.js` 1759183 字节／`35184868…`、`README.md` 17172 字节。对比安装前的 registry 版：`files` 无`THIRD_PARTY_NOTICES.md`、devDeps 为 `0.2.2-rc.1`、README 15126 字节。

**遗留**：宿主未重启——`DeepSeekRuntime.exe`（pid 46264，托管当前会话的 `127.0.0.1:32946`）仍在运行安装前的代码，重启后才加载新构建；本轮未跑 `typecheck`／`test`／`build`（本机无 `node_modules`），构建产物沿用 16:55 那次；真实宿主行为与视觉仍未验收。

### 2026-11-22 · 公开信息整改：删内部系统名、修秘密扫描与打包路径

**背景**：整体审查发现三处「公司口径」信息已公开（README 点名一处内部系统、开发日志点名未公开的内部插件、LICENSE 声明 DeepSeek 图形版权但未说明非官方），另有 `secret-scan.mjs` 在 Windows 上豁免失效导致本地 `npm run check` 恒为失败，以及历史打包目录 `out/`、`/tmp` 与日志记录的包名对不上。用户要求先修前四项，并规定本地打包直接落到仓库根目录。

**决策**：1）README 待实现条目删去该内部系统名，改为「代码审查、变更、PR 和 Issue 的对接流程」；顶部新增一句「第三方插件、与 DeepSeek 无从属／赞助／背书」声明，许可证段补充同类说明。保留 LICENSE 里 DeepSeek 图形版权署名——素材归属是事实，删掉既失真也不能从历史消除。2）开发日志中 6 处该内部插件的产品名改为「内部插件（0.0.1）」，不写产品名。3）第 21 行「当前目录缺少Git元数据」订正为实际状态（`main`、HEAD `dfe8b08`、198 项未提交变更）；按日期条目里的同类旧说法不改，那是当时的记录。4）`secret-scan.mjs` 抽出 `portable(path)`（`split(sep).join('/')`），在 `detectSecrets` 入口与 `scanWorktree` 调用处都归一化，避免任一调用方再引入反斜杠。5）打包固定在仓库根执行 `npm pack`，产物 `./dsh-workbase-<版本>.tgz`；不再用 `--pack-destination`，AGENTS 与 README 同步写明理由。

**证据**：`node secret-scan.mjs` 退出0、`findings: []`（修前为 1 条假阳性 `test\rss-parser.test.ts:17`）；`node secret-scan.mjs --history .` 为 701 个对象／400 个 blob／0 命中、退出0。仓库根 `npm pack` 产出 `dsh-workbase-1.0.4.tgz`：7 文件、1008130 字节、SHA-256 `7fff3360a5d38c3b81eff8886b6eceaa428a6f9cef4ceee1a60a6fc80fd16ffc`；解包后 7 个文件与工作区逐字节一致，包内扫描0命中、无内部系统名，也无 `/Users/` 与 `C:/Users` 形式的绝对路径，邮箱仅 `pornin@bolet.org`、`me@feedic.com`、`chris@winberry.net` 三个第三方许可署名。`lib/client.js` 实际为 1759183 字节、SHA-256 `3518486880fed5027864cc7b5fc6ee62f74e01c678745bce171d006a5c8f734c`，首表已按磁盘更正（原记 1759184／`be0f5c3b…`）。

**遗留**：该内部系统名仍留在 npm 已发布的 1.0.4 README 里，只有发一个 patch 版本才会从 registry 页面消失。历史提交 `9a14c4a` 仍含真实账户名路径（改写历史未获授权，未执行）。本机无 `node_modules`，`typecheck`／`test`／`build` 未复跑，构建产物沿用 16:55 那次；`README.md` 已改动，已随本次 pack 进包，但 `npm run check` 需在 `npm ci` 之后补跑。

### 2026-11-22 · 六张统计卡单行阈值降到960px

**背景**：用户认为六卡两行留白过多，确认将单行显示阈值从1140px降到960px。

**决策**：统计区独立容器的三列查询由`max-width:1139px`改为`max-width:959px`，使960px及以上六卡单行；沿用719px双列、419px单列规则。修改视觉真源后通过构建同步生成样式，并同步UI规范、PRD和当前约束。

**证据**：`npm run build`、`npm run typecheck`、`npm test`成功，日志位于`/tmp/dsh-six-960-{build,typecheck,tests}.log`；741项测试中735通过、6跳过、0失败。Node断言核对`src/client/prototype.css`包含959px六卡查询、719px双列与419px单列查询，且无旧1139px统计查询。

**遗留**：未进行浏览器视觉回归或真实宿主验证，本次未安装到宿主或重启宿主。

### 2026-11-22 · 清理4个文件并归档旧批次截图

**背景**：用户审阅docs目录分析后要求删除4个可清理文件并归档旧批次截图；旧画面不应继续混作当前版本验收依据，但历史结果与官方契约证据仍需保留。

**决策**：仅执行清单中4个缓存／重复文件及538张“建议归档后移出”的图片；38张代表图、106个保护文件和10个旧过程脚本保留。先核对执行前648个文件摘要，再打包538张图片及原路径manifest并回读，归档发布且4文件恢复副本齐备后才移出原路径。4文件使用可恢复隔离，不永久清除；归档保留原相对路径，旧历史条目不改写。

**证据**：`node /tmp/dsh-docs-archive.mjs > /tmp/dsh-docs-archive-result.log 2>&1`退出0；归档538图10714578字节，tarball10296215字节、539个文件成员（含manifest），SHA-256 `2d73e67ba8c0de182226da29541fee872c492627cb591de91f238e932f183fb9`。归档解包逐图大小／摘要一致，106个保留文件摘要全部不变。docs从648文件／576图／20476007字节减至106文件／38图／5843491字节；4文件3917938字节在`.trash/docs-20261122/`保留恢复副本。结果`docs-files-result.json`，恢复清单`.trash/docs-20261122/manifest.json`。

**遗留**：未改产品源码、未安装或重启宿主，未重跑npm及浏览器验收；目录缩小不等于归档和隔离副本从磁盘消失。最终复核发现PRD、UI-DESIGN和主原型在归档完成后有更新，未覆盖这些内容；其余103个保护文件仍匹配基线，更新后docs为5843598字节，归档与4份恢复副本均完整。旧过程脚本仍需环境适配；恢复截图前需确认原路径没有新生成的同名文件，避免覆盖当前证据。

### 2026-11-22 · 修复审查报告全部严重问题并隔离未知结果

**背景**：用户要求根据最新报告修复全部22项严重问题，尤其是变更语音供应商或服务源后旧密钥被发送给新服务的P0；同时发现仅保存已收到的会话ID无法覆盖完全丢失网络回执的创建重试。

**决策**：凭据按供应商及origin绑定，旧格式无可信归属证据停止复用并须重新填写。创建先保存请求身份及持久意图，成功回执可跨重启复用；官方创建结果未知不降级、不重建、不删除部分成功会话，本进程已知结果可补齐，恢复旧备份保留当前回执。设置仅使用自身确认revision；恢复和技能未知提交隔离写入；删除及项目移除先保存方向并按实际身份补齐；迁移规则区块与撤销共事务。原生发送保护与归档共队列，取消后未知状态不按超时释放，终态监听独立持有引用；保护当前不承诺跨宿主重启持久化。其余整改逐项见`audit-fixes.md`。

**证据**：`npm run check > /tmp/dsh-fix-final-check.log 2>&1`退出0，741项中735通过／6跳过／0失败；秘密扫描0命中，类型和构建通过。创建网络丢回执回归修前失败记录`/tmp/dsh-fix-idempotency-red.log`，修后覆盖客户端重加载、服务重启、意图及结果保存失败与恢复旧备份。`shasum -a 256 dist/index.js lib/client.js`两次输出`/tmp/dsh-fix-final-hash-{1,2}.txt`，`cmp`退出0；两端2711945／1759184字节。`npm pack --json --pack-destination /tmp/dsh-fix-final-pack`后`node /tmp/dsh-fix-verify-pack.mjs /tmp/dsh-fix-final-pack`通过7文件白名单、逐字节一致与包内扫描；1007962字节，完整包摘要见当前状态首表，证据`/tmp/dsh-fix-final-pack/verification.json`。

**遗留**：5项实际外部宿主用例未启用，1项本机大小写文件创建跳过（独立归档冲突故障回归已执行）；未验收真实浏览器视觉、正式宿主双窗口及音频服务。本轮未安装、重启、提交或发布；原报告6警告和1提示仍保留。旧语音配置需重新填写；此前若已跨服务发送应撤销换新，代码不能撤回历史请求。

### 2026-11-22 · 删除固定本机安装脚本

**背景**：用户了解脚本用途后明确要求删除install.command。

**决策**：删除根目录固定本机安装脚本，同步当前安装包说明；已完成安装的历史命令与证据保留。

**证据**：`test ! -e install.command`核对脚本不存在；引用检索仅在开发日志命中，无产品文档或构建入口依赖。

**遗留**：源码与已安装插件未变，本次无需构建或重启。

### 2026-11-22 · 移除迁移后的宿主原生源工作区登记

**背景**：上一轮仅从工作台隐藏源项目，用户进一步要求“宿主原生工作区也需要移除”，原生列表仍保留登记。

**决策**：迁移回执先在工作台global落盘，再官方delete移除准确原登记；失败只补登记操作，不重复迁移，不声称跨域原子。启动与同步处理旧completed批次，后来同路径的新登记保留；运行中或新增未迁会话阻止清理。撤销先核验再官方create复用或恢复登记，重绑新ID；保存失败仅清理本次确定新建登记，存储未知时不补偿删除。源目录缺失不创建，恢复目录后可撤销。

**证据**：`test/migration-execution.test.ts`新增回归先红后绿，覆盖顺序、失败补齐、同路径新登记、未知移除结果、撤销清理与备份缺失源登记；`test/migration-host.test.ts`加载实际桌面官方WorkspaceRegistry与JSON存储，验证重启不重建、撤销新ID及日志不变。`DSH_MIGRATION_HOST_TEST=1 npm run check`644通过／4跳过／0失败，日志`/tmp/dsh-migration-native-check.log`，双构建两端摘要一致。989878字节tarball白名单7文件扫描0命中；官方安装重启后7文件一致，应用83976／宿主84016启动。`node /tmp/dsh-migration-native-live.mjs after`确认正式profile完成源登记1→0，显示顺序移除、目标保留、工作台状态摘要及11份日志字节不变，证据`/tmp/dsh-migration-native-live-{before,after}.json`。

**遗留**：本轮未在正式业务数据上撤销、未调用模型、未重跑浏览器视觉；多进程竞争不提供跨域原子保证。未提交或发布，安装备份`/tmp/dsh-icon-install.g7w0of/before-install.tgz`。

### 2026-11-22 · 迁移后移出源项目并从目标查看记录

**背景**：用户确认迁移成功后源项目不应继续显示，迁移记录应在目标项目中查看；此前持久归属迁移完成，但列表仍保留空源项目。

**决策**：从已完成merge回执派生源项目移出状态，统一应用到快照、诊断及写入校验；保留内部源绑定供撤销，不删除宿主目录。旧完成批次立即适用，撤销期限到期不自动复现源项目。目标菜单沿用已有记录抽屉和API，原型同步merged标记，撤销恢复源显示。

**证据**：`test/migration-execution.test.ts`覆盖迁移、重启后源移出及目标记录、诊断排除、拒绝源写入／导入和期限到期不复现；`DSH_MIGRATION_HOST_TEST=1 npm run check`643项中639通过、4跳过、0失败，双构建摘要一致。1280／600／375宽度真实RPC与官方存储验证源移出、重开保持、目标记录及撤销恢复，证据`/tmp/dsh-migration-source-browser/checks.json`。安装包988279字节，7文件白名单扫描0命中，官方安装重启后7文件匹配，应用76666／宿主76717已启动；核验`/tmp/dsh-migration-source-installed.json`，备份`/tmp/dsh-icon-install.fgP2KE/before-install.tgz`。

**遗留**：宿主原生历史目录索引保持原状，源代码文件与历史日志未移动；迁移测试仅使用隔离数据，不迁移正式用户数据。

### 2026-11-22 · 实现工作台跨项目持久迁移及按批次撤销

**背景**：用户明确要求修复后端并实现真正迁移，原确认和撤销始终unsupported，只有界面不能满足执行要求。

**决策**：官方workspace的不可变cwd契约不能承载跨目录迁移，选用工作台持久项目归属作为会话业务和Agent待办权限的权威；归属、待办与回执在官方存储域global一次提交，避免宿主与插件双写事务。保留原日志、执行目录、源身份及目标设置。确认时重查宿主实体见证，回执绑定令牌实现重启后幂等；回滚失败隔离后续写入。撤销按本批实体恢复最新内容、源设置，保留目标新增及删除状态。旧记录没有完整undo时只读，不补造来源。恢复归档、显式恢复绑定同时重映射持久归属。

**证据**：`DSH_MIGRATION_HOST_TEST=1 npm run check`642项中638通过／4跳过／0失败（`/tmp/dsh-migration-execution-final-check.log`）；`test/migration-execution.test.ts`覆盖迁移／重启、权限、同数量不同身份、回滚、重复、缺失源目录、共享ID、删除、编辑、到期、未知状态隔离和恢复重映射。`test/migration-host.test.ts`从实际桌面asar提取官方Storage／JsonStorageBackend／DomainFacility，以隔离存储关闭重开验证迁移与撤销。`/tmp/dsh-migration-execution-browser/checks.json`验证1280／600／375宽度实际RPC和官方存储的确认、重开与撤销，pageErrors0、无横向溢出；会话由隔离HostPort提供，不调用模型。静态原型5script／7JSON、63静态译文无缺失、CSS2162对括号／宽度media0／容器79／warm保留（`/tmp/dsh-migration-execution-verification.json`）；双构建两端SHA一致（`/tmp/dsh-migration-execution-hash-{1,2}.txt`）。包987849字节，SHA-256 `5a42bf9357fe7f7e50156a45e5f220990c59eb8db3012f0b1601965916741f52`，7文件白名单及扫描通过；安装退出0、7文件／bundle一致、应用72947／宿主72983启动（`/tmp/dsh-migration-execution-installed.json`），备份`/tmp/dsh-icon-install.HJTzZA/before-install.tgz`。

**遗留**：不修改宿主原生按cwd的目录索引；旧会话继续保留原执行目录，要在目标目录执行需新建会话。未关联目录的更新缺官方契约继续拒绝。未迁移正式用户数据、未调用真实模型，未提交或发布。正式profile的业务迁移与跨进程断电故障注入不在本次隔离验收范围。

### 2026-11-22 · 补齐概览列表标题与订阅说明

**背景**：用户截图中待办分组区上方已有“项目待办”，但右侧内容列表没有独立标题；运行中采用相同结构。RSS阅读页缺少其他扩展管理页已有的标题下用途说明。

**决策**：运行中与待办复用StatsProjectPanel的resultHeader和stats-page-heading补齐列表标题，保留既有分组标题。diagnostic-group-content仅在诊断分类模式使用，普通列表不继承诊断窄屏固定高度。RSS两个标签页共用integration-caption，说明为“按分组管理订阅，阅读最新文章，发现推荐来源。”；英文词典、视觉真源与UI共用规范同步。

**证据**：`npm run typecheck && npm test && npm run build`通过，633通过／4跳过／0失败；完整输出保存在工具命令日志。`npm run secrets:check`无发现。客户端构建1739188字符，视觉原型5段脚本语法通过。`node /tmp/dsh-overview-heading-browser.mjs`验证实际React组件在1440／420px下的三页共6组，页面错误0；桌面列表滚动后标题位置不变，RSS切换推荐页后说明保留，标题和说明不横向溢出。数据见`/tmp/dsh-overview-heading-browser.json`。首次位置比较受抽屉动画影响，等待动画结束后测量；RSS模拟api补齐subscribe事件接口后完成验证。

**遗留**：本轮未安装或重启正式宿主，正式界面的生效情况不以源码构建代替；未提交、发布或修改版本号。

### 2026-11-22 · 纠正迁移交付未满足可执行要求

**背景**：用户指出“不是让你实现吗？为什么现在不能用？”；此前连续交付界面、预览与禁用确认，没有满足用户要求的实际迁移。

**决策**：按self-improving-agent的纠正记录流程明确验收缺口，遵循仓库唯一开发日志约定，不新建.learnings。预览通过、提示分层或安装成功不等于功能完成；后续不得以这些证据替代确认后的真实内容迁移。重新核对官方接口，保留不改历史会话头的约束，不通过隐藏阻断或本地展示归并冒充真实迁移。

**证据**：`src/server/service.ts`的`confirmMigration`通过令牌与revision核对后仍直接抛出unsupported；`node_modules/@deepseek-ai/dsh-workspace/src/types.ts`的`attachSession`契约要求原header.cwd真实路径等于工作区路径，`entity.ts`在不相等时抛错。`insertSessionBefore`只移动已有会话排序，`detachSession`不改日志；当前查阅接口不提供跨目录会话归属事务。本轮只做源码核对与记录纠正，没有新增迁移执行代码或运行迁移。

**遗留**：项目迁移执行仍未实现，用户原始要求尚未完成。官方SDK或契约变化时须重新核对，当前结论不作永久能力假设；不能承诺已实现后再以缺接口解释禁用。

### 2026-11-22 · 紧凑迁移对照与源目录缺失误报修复

**背景**：用户指定prototype-craft优化截图布局并修复红字。只读核实截图源项目对应目录确已不存在，宿主登记与工作台绑定一致且保留1条待办；现有提示把目录缺失与身份失效混为同一错误。宿主事务缺失是另一项真实限制。

**决策**：原型和正式组件统一为同排项目选择、860px正文限宽、四行迁出／目标现有／迁移后数量对照，沿用共享令牌、字号和控件规格；结果按实体ID去重，旧合并预览缺结果时显示破折号。绑定以workspaceId及真实路径核对，明确ENOENT且身份有效只显示目录缺失说明，保留内容继续只读预览；权限拒绝、未知错误、绑定冲突仍阻断。不创建源目录或改写归属。能力缺失移至信息说明，确认／撤销服务端门禁不变。遵守指定原型技能，只静态审查布局，不开浏览器或截图；工程检查单独按仓库约定执行。

**证据**：`/tmp/dsh-migration-compact-red.log`修前复现缺失目录误报及布局缺对照，`node --import tsx --test test/migration.test.ts test/migration-render.test.ts`修后11通过；覆盖有效绑定＋丢失源目录仍统计待办、错误身份继续阻断、真实路径别名、宿主状态异常阻断、重复待办ID结果去重、信息／错误分层及旧结果不伪造。`npm run check`627通过／4跳过／0失败（`/tmp/dsh-migration-compact-final-check.log`），双构建两端摘要一致。静态核验5脚本／7JSON、59次翻译调用、CSS2162对括号／宽度media0／容器79处，汇总`/tmp/dsh-migration-compact-verification.json`。包984802字节、SHA-256 `03039d51100f626c2eca1bdb722fbe2c374e58634e35a0fbba1e5b32754c2629`，7文件白名单及扫描通过。安装退出0，7文件／bundle一致，应用61585／宿主61618启动（`/tmp/dsh-migration-compact-installed.json`）；备份`/tmp/dsh-icon-install.JE32wI/before-install.tgz`。

**遗留**：本轮未做新的浏览器视觉回归或真实迁移验收；旧三宽截图不能覆盖新对照表。不存在安全宿主迁移事务，实际执行仍无法完成；修正的是目录缺失与身份失效的误判及信息层级，不是新增迁移能力。未提交、发布或改版本。

### 2026-11-22 · 按用户要求再次安装并重启

**背景**：用户再次要求安装并重启当前项目选择迁移版。

**决策**：沿用已核验的内容标识安装包及官方安装脚本，退出应用、备份、安装、核对七文件后重新打开，不重新构建或改版本。

**证据**：`zsh install.command`退出0，官方pnpm报告Already up to date；`/tmp/dsh-migration-select-reinstalled.json`七文件匹配、bundle已登记，应用56181／宿主56214启动。安装日志`/tmp/dsh-migration-select-reinstall.log`；备份`/tmp/dsh-icon-install.lEmFz4/before-install.tgz`。

**遗留**：本轮仅安装与启动核验，真实迁移仍受官方事务缺失阻断；未重新运行代码或视觉测试，未提交或发布。

### 2026-11-22 · 项目迁移按名称选择并同页预览

**背景**：用户要求迁移弹窗直接展示当前项目与目标项目下拉框，按名称选择，不输入路径或进入二次预览，点击“确认迁移”直接迁移。

**决策**：目标Picker使用已有项目ID，服务端从唯一绑定解析真实目录，旧目录预览API仅兼容。选择即自动预览，切换释放令牌并丢弃迟到结果，失败保留选择可重试；版本变化、目标归档及十分钟过期阻止确认。确认派发后禁止重复，只有completed回执且两端ID吻合才刷新关闭，未知结果或刷新失败保留明确提示。原型、UI规范、PRD和英文同步。真实宿主缺事务，继续拒绝执行；不使用本地归属改写冒充迁移。

**证据**：`node --import tsx --test test/migration.test.ts test/ui-interaction.test.ts`78通过，覆盖目标ID解析、同名身份、迟到预览、重试、版本／归档门禁、成功／未知回执及刷新失败重复提交。`npm run check`624通过／4跳过／0失败，日志`/tmp/dsh-migration-select-final-check.log`；最终补译文后类型检查和双构建通过，两端摘要一致。`node /tmp/dsh-migration-browser.mjs`1280／600／375px、650px高度通过，统计列宽555／275／162.5px，同排差0，正文455／474px高，取消后焦点恢复；实际组件模拟RPC，不存在路径输入、二次预览或写请求。`/tmp/dsh-migration-select-verification.json`记录51次翻译调用、5脚本／7JSON及CSS不变量。包983900字节，SHA-256 `2b2bb25acccf2b4cfb9ea8ad616cf12dd4438e92a098e11146696bb19511de37`，白名单与扫描通过。安装退出0，7文件及bundle一致，应用55397／宿主55442启动（`/tmp/dsh-migration-select-installed.json`），备份`/tmp/dsh-icon-install.6uIfbk/before-install.tgz`。

**遗留**：用户要求的真实迁移内容尚受官方事务缺失阻断，确认仍禁用；测试桩的可执行回执仅验证交互，不代表宿主具备该能力。未做真实profile迁移或正式像素对照，未提交、发布或更改版本。完整构建保留工作区既有技能事务修复，不把其他并行更新归因于迁移UI。

### 2026-11-22 · 修复受限宿主技能安装并安装重启

**背景**：用户添加市场技能收到“宿主文件系统受限，不能使用本机目录事务”，要求解决。原逻辑仅凭官方fs具有sandboxMode便拒绝安装，未使用已加载的官方SandboxProvider；官方fs仍只有单文件原子写入，不具备目录提交回滚。

**决策**：既有多目录事务注入变更接点，通过官方confine执行固定Node程序，技能内容与二进制仅经JSON stdin传递。每次授权父目录，缺失目录逐级使用现有父目录作为根；拒绝、约束不完整或路径不可映射直接停止。独立复核发现状态可能写后再抛错，补完整新旧状态读回确认，未知结果保留日志，确认提交才更新内存和清理。保留既有迁移布局修正，沿官方CLI安装摘要路径包，不改版本。

**证据**：`/tmp/wb-skill-boundaries-red.log`复现缺失workspaceRoot，`/tmp/wb-skill-commit-red.log`复现写后异常。`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm run check`624通过／0跳过／0失败（`/tmp/wb-skill-install-final-check.log`），`test/skills-host.test.ts`覆盖市场ZIP、二进制／字面特殊文件名、编辑、项目切换、拒绝、partial、read-only、映射、回滚失败及提交未知的两类恢复。实际Electron以ELECTRON_RUN_AS_NODE运行同文件2项通过（`/tmp/wb-skill-electron-host-test.log`）；测试预加载process.noAsar仅供原始ASAR复制。两次build四产物摘要一致。包982786字节、SHA-256 `87b41114c274f2c7b8e21520c36260af159fe50e3d9df0e0d978fd3595fbcae8`，7文件白名单及当次敏感模式扫描通过。官方安装退出0，7文件／bundle一致，应用48550／宿主48604启动；证据`/tmp/wb-skill-installed.json`，备份`/tmp/dsh-icon-install.O9lPjA/before-install.tgz`。host:check为0阻断／1缺基线待复核、退出2。

**遗留**：验证使用随机隔离目录及模拟市场资源，不安装或执行用户第三方技能，不代表用户页面点击或Agent调用验收。Linux未实机验证；缺官方完整约束或不同执行世界仍拒绝。历史停用目录显示入口的独立创建逻辑仍按原权限限制。本轮未提交、发布或接受宿主基线。

### 2026-11-22 · 修复迁移统计列宽及抽屉正文

**背景**：用户安装后截图显示统计首列被挤窄、正文贴边及底部按钮缺少独立区。源码查明`.wb .wb-dialog dl`的80px标签列覆盖了迁移统计；原组件也未接抽屉正文及页脚布局。此前仅测外框宽度未覆盖列宽、正文高度和留白。

**决策**：普通元数据dl规则排除迁移统计；迁移各页使用同一纵向容器、设置页内边距和滚动正文，固定页脚复用dialog-footer，不新增控件密度或改迁移阻断逻辑。原型同步为相同抽屉结构。补浏览器等宽、正文高度与留白、独立滚动、页脚分离、草稿及焦点断言，并给夹具补齐宿主百分比高度链，避免零高度内容误通过。

**证据**：`node /tmp/dsh-migration-browser.mjs`修前断言读到卡片宽度80／1086px（`/tmp/dsh-migration-layout-red.log`）；修后1280／600／375px、650px高度及长路径，列宽分别555／275／162.5px、同排差0，正文455／474px高、左内边距28／18px，页脚可见、返回保留草稿与焦点（`/tmp/dsh-migration-layout-verification.json`）。`npm run check`620通过／4跳过／0失败，原型5脚本／7JSON、42次翻译调用及两次构建哈希一致。安装包982449字节、SHA-256 `a283ff1dbeaa593daf53411e88350506aeade7c73ddde81c3405a5bdc4d24871`，7文件一致，应用42268／宿主42358已启动（`/tmp/dsh-migration-layout-installed.json`）。

**遗留**：浏览器采用实际组件及模拟RPC，截图已人工检查，未做正式宿主像素对照或真实迁移验收；源目录不可用与宿主事务缺失仍按真实状态阻止执行。当前完整构建含工作区其他更新，服务端体积变化不归因于本次布局修复；未提交或发布。

### 2026-11-22 · 安装项目迁移基础版并重启宿主

**背景**：用户要求安装并重启，正式宿主仍运行上一文案精简版，需要让最新迁移预览与记录入口生效。

**决策**：再次执行完整检查和构建后出包，采用内容摘要路径规避相同版本／相同tarball路径的缓存。沿用官方desktop CLI安装，退出应用后先备份原插件与profile manifest，核对包内7文件，再打开应用并检查宿主进程。

**证据**：`npm run check`620通过／3跳过／0失败，`/tmp/dsh-migration-install-check.log`。安装包980476字节、SHA-256 `453bc2d394fb418388a860219d9850d9cebb89311b5a7a27eaafd2e31e6261b4`，白名单及本次内容扫描通过（`/tmp/dsh-migration-pack-check.json`）。`zsh install.command`退出0、官方pnpm新增1包；`node /tmp/dsh-migration-installed-check.mjs`核对7文件、依赖路径、bundle登记及32692／32728进程，摘要`/tmp/dsh-migration-installed.json`。安装备份`/tmp/dsh-icon-install.Hebhcf/before-install.tgz`。

**遗留**：仅确认安装内容与应用／宿主启动，未做真实宿主迁移或像素视觉验收；缺官方事务时执行与撤销仍禁用。本轮未发布或提交。

### 2026-11-22 · 项目迁移预览与只读记录基础

**背景**：用户批准先实现迁移预览、协调入口和记录基础，当前宿主缺原子目录绑定及跨项目归属接口；原菜单只有占位提示。

**决策**：真实目录选择与预览、迁移记录统一复用抽屉和ModalFlow。预览只读，确认令牌绑定版本、十分钟失效，取消释放；记录仅接受已完成事务的状态与期限，旧存储默认空列表。当前确认／撤销在服务端拒绝，未添加推测性的官方方法探测或测试桩执行端口。原子执行及持久事务恢复待公开契约，避免工作台落盘与宿主部分成功造成双写不一致。

**证据**：`test/migration.test.ts`六项覆盖真实目录／符号链接、源目标身份与统计、冲突、令牌、所有者／取消、记录截止及无写入；`test/migration-render.test.ts`覆盖双端统计和用户标题转义。`npm run check`为623项、620通过、3跳过、0失败（`/tmp/dsh-migration-final-check.log`）；两次构建哈希一致。`node /tmp/dsh-migration-browser.mjs`三种面板宽度无溢出，单弹窗、草稿与焦点恢复及禁用确认通过。`node --import tsx /tmp/dsh-migration-verify.mjs`核对5脚本／7JSON、42次翻译调用与CSS不变量，摘要`/tmp/dsh-migration-verification.json`。

**遗留**：没有真实迁移及撤销、源设置快照、持久任务与未知结果恢复或旧合并记录转换；记录页当前为空是实际状态。浏览器为隔离组件加模拟RPC，只验证交互与几何，未做真实宿主或像素对照验收。本轮未出包、安装、重启、提交或发布，正式宿主继续使用上一文案精简版。

### 2026-11-22 · 私人订制与备份说明精简版安装并重启

**背景**：用户要求安装并重启，以便实际桌面端加载最新两处说明调整。

**决策**：重新构建并打包，使用摘要后缀tarball避免同路径缓存；更新install.command，退出宿主后备份原插件和profile manifest，经官方离线安装及7文件校验后重开应用。

**证据**：`npm run build`与`npm pack --pack-destination out --json`成功；`node /tmp/dsh-settings-pack-check.mjs /tmp/dsh-personal-backup-install-pack.json`核对7文件白名单、包内文件与当前构建一致，指定扫描0命中，3处许可证作者邮箱保留。安装包974993字节，SHA-256 `29f5e6ae48975c0403c552e06541a313d164108a77b986078c9f53c3eb817617`。`zsh install.command`退出码0，7文件与两端摘要一致，旧15697／15731退出，新18644／18709启动，插件登记及依赖路径确认；证据`/tmp/dsh-personal-backup-install.log`、`/tmp/dsh-personal-backup-installed.json`。备份`/tmp/dsh-icon-install.Q25NBt/before-install.tgz`。

**遗留**：未进行浏览器或真实宿主视觉验收，未发布。官方pnpm输出既有配置／peer提示，安装与文件核对成功。

### 2026-11-22 · 移除私人订制重复小字并缩短备份说明

**背景**：用户截图询问四个私人订制菜单下的目录与生效小字是否必要，并要求备份页底部说明更简练。

**决策**：移除目录和重复的正常生效说明，范围及生效时间合并到介绍，保留服务未就绪提示、文件名与加载／错误状态。备份保留实际密钥路径，压缩为加密及单独保管、运行中文件一致性限制与未覆盖范围两句；密钥生成和自动选择细节仍留在PRD。正式组件、英文词典、适用原型与UI规范同步，不修改保存或备份行为。

**证据**：`npm run check > /tmp/dsh-personal-backup-copy-check.log 2>&1`通过：秘密扫描0命中、类型检查通过、613项测试通过／3项跳过／0失败、构建成功。`node /tmp/dsh-personal-backup-copy-verify.mjs`检查移除正常说明、保留服务未就绪提示、3段唯一英文词条及适用原型，5段执行脚本／7份JSON解析通过，CSS括号2124对／宽度media残留0／外层容器查询56处／温暖主题保留。摘要`/tmp/dsh-personal-backup-copy-verification.json`；客户端1712849字节，SHA-256 `a61eeac640eae06a8f1522e959d055bdb1e46cf4d020a905d1edf435b85aab5f`，较上一版减少415字节，服务端摘要不变。

**遗留**：本轮未打包、安装、重启或发布；未运行浏览器及真实宿主视觉验收，当前宿主仍使用上一设置说明精简版。

### 2026-11-22 · 设置说明精简版安装并重启

**背景**：用户要求安装并重启，需要让刚精简的各设置说明加载到实际桌面宿主。

**决策**：重新构建后打包，采用摘要后缀独立tarball路径防止pnpm复用旧包；更新install.command，退出应用后备份原插件及profile manifest，使用官方离线安装并重开。

**证据**：`npm run build`及`npm pack --pack-destination out --json`成功；`node /tmp/dsh-settings-pack-check.mjs`核对7文件白名单、包内文件与源码构建一致，指定秘密／内部域名／绝对路径扫描0命中，3个第三方许可署名邮箱保留。安装包975089字节，SHA-256 `17aa5776d4baae9000c7f8a4d37bd00265a31814fda5b56e66e978ac28afb196`。`zsh install.command`退出码0，日志`/tmp/dsh-settings-copy-install.log`；7文件一致，客户端SHA与当前状态相同，原9763／9829退出，新15697／15731启动，插件登记与包依赖确认；证据`/tmp/dsh-settings-copy-installed.json`。恢复备份`/tmp/dsh-icon-install.b2vqfR/before-install.tgz`。

**遗留**：未重跑浏览器视觉或完整宿主业务验收，未发布。官方安装输出既有pnpm全局配置与peer依赖提示，安装及文件核对成功。

### 2026-11-22 · 精简其余设置说明并保留操作边界

**背景**：用户要求检查其他设置的说明，简短精炼且能让用户明白意思；较长内容集中在待办权限、项目补齐、语音操作和备份说明。

**决策**：精简7个设置组件约20处辅助说明，同步英文词典及适用原型；已简短的字段、保存状态、文件名与恢复警告保留。扩展介绍分别说明新增默认值和订阅频率，避免误导已有订阅；密钥说明沿用“密钥不在备份文件内”的明确边界，不改变既有断言或业务逻辑。

**证据**：`npm run check > /tmp/dsh-settings-copy-check.log 2>&1`通过：秘密扫描0命中、类型检查通过、613项测试通过／3项跳过／0失败、构建成功。`node /tmp/dsh-verify-settings-copy.mjs`检查21段新文案的唯一英文词条及适用原型同步、5段执行脚本／7份JSON解析、生成CSS括号2124对／宽度media残留0／温暖主题保留；摘要`/tmp/dsh-settings-copy-verification.json`。客户端1713264字节，SHA-256 `a9f85425c88f97f70e2fe76de7a81fa409a2b0df42d2069989a4bcfd5890e414`，较上一构建减少2408字节；服务端摘要不变。

**遗留**：本轮未打包、安装、重启或发布；未执行浏览器及真实宿主视觉验收，当前宿主仍使用上一插件更新文案精简版。

### 2026-11-22 · 精简通用组件的长说明

**背景**：用户截图指出语音播报说明过长，要求较长说明简短精炼；同页插件更新、自动更新及终端扩展说明也存在冗余。

**决策**：四项说明统一简述用途和关键结果，删除重复入口位置与菜单显隐描述；保留后台更新、保存后下次启动生效、停用保留终端设置、语音关闭停止播放且保留配置与密钥。正式Settings、真源、英文词典及需求规范同步，不调整功能或控件样式。

**证据**：`npm run check > /tmp/dsh-component-copy-check.log 2>&1`完成秘密扫描、类型、616项测试（613通过、3跳过）及构建；客户端1715672字节，SHA-256 `0f5880c9e42b80f3da078f0f0d9ec8d74dbc21f7bec0f141dfbaeb41a017fd7b`。Node静态解析原型5段执行脚本及7份JSON成功；说明入口为`src/client/Settings.tsx`通用组件四个setting-row及真源workspaceSettings的对应row。

**遗留**：未打包、安装、重启或进行浏览器／真实宿主视觉验收；当前宿主仍为上一插件更新文案精简版。

### 2026-11-22 · 插件更新文案精简版安装并重启

**背景**：用户要求安装并重启最新文案修改，原install.command仍绑定上一主题卡片精简包。

**决策**：重新构建打包，核对白名单及敏感内容扫描后绑定b1227513内容摘要路径；退出宿主、备份原插件和profile manifest，通过官方CLI离线安装，再核对文件并重新打开应用。

**证据**：`npm run build > /tmp/dsh-plugin-label-install-build.log 2>&1`及`npm pack --pack-destination out --json > /tmp/dsh-plugin-label-pack.json`成功。`node /tmp/dsh-plugin-label-install-check.mjs package`确认7文件、指定扫描0命中，包975810字节，SHA-256 `b12275130768d2c35715190ee7473641db8682018b9c89d189aa328a03672585`；客户端摘要保持`cef4edf9a4bdd7c179310d5d9d408e9242f14247f5e9d82c87a49bb04c5d46cf`。`zsh -n install.command && zsh install.command > /tmp/dsh-plugin-label-install.log 2>&1`退出码0；`node /tmp/dsh-plugin-label-install-check.mjs installed`核对7文件一致、profile bundle与新摘要依赖，7221／7252已退出、9763／9829已启动。备份`/tmp/dsh-icon-install.kAnun7/before-install.tgz`。

**遗留**：官方pnpm报告全局配置兼容及peer依赖提示，安装成功且文件一致；本轮未复验浏览器或真实宿主视觉，未发布。

### 2026-11-22 · 插件更新开关移除显示前缀

**背景**：用户截图要求将通用组件中的更新开关文案改为「插件更新」，删除「显示」。

**决策**：同步标题及aria-label、原型row标签和英文词条Plugin updates，更新既有渲染测试对应名称；说明及开关保存／禁用行为沿用现有实现，需求与共用规范同步。

**证据**：`npm run check > /tmp/dsh-plugin-label-check.log 2>&1`完成秘密扫描、类型、616项测试（613通过、3跳过）及构建；客户端1716612字节，SHA-256 `cef4edf9a4bdd7c179310d5d9d408e9242f14247f5e9d82c87a49bb04c5d46cf`。`rg -n '显示插件更新' src test docs/UI-DESIGN.md docs/PRD.md docs/ui/ui-directions.html`0命中；Node解析原型5段执行脚本及7份JSON成功。

**遗留**：未打包、安装、重启或进行浏览器／真实宿主视觉验收；宿主仍为上一主题卡片精简版。

### 2026-11-22 · 主题卡片精简版安装并重启

**背景**：用户要求安装并重启最新主题卡片精简版，原install.command仍绑定扩展配置入口调整包。

**决策**：重新构建打包，核对白名单及敏感内容扫描后绑定749ab6b7内容摘要路径；退出宿主、备份原插件和profile manifest，再通过官方CLI离线安装，逐文件核对并重新打开应用。

**证据**：`npm run build > /tmp/dsh-theme-card-install-build.log 2>&1`及`npm pack --pack-destination out --json > /tmp/dsh-theme-card-pack.json`成功。`node /tmp/dsh-theme-card-install-check.mjs package`确认7文件、指定扫描0命中，包975814字节，SHA-256 `749ab6b775ae1dd38c904e76495043417f97cda683781359f353ee4fbee5889e`；客户端摘要保持`02f24408d8a856d9cbca86b6eb8aea19503467b611c84df16040e5380aed55ff`。`zsh -n install.command && zsh install.command > /tmp/dsh-theme-card-install.log 2>&1`退出码0；`node /tmp/dsh-theme-card-install-check.mjs installed`核对7文件一致、profile bundle及新摘要依赖，2767／2800已退出、7221／7252已启动。备份`/tmp/dsh-icon-install.GlSCyk/before-install.tgz`。

**遗留**：官方pnpm报告全局配置兼容及peer依赖提示，安装成功且文件一致；本轮未复验浏览器或真实宿主视觉，未发布。

### 2026-11-22 · 移除主题选择卡片的辅助小字

**背景**：用户截图指出经典湛蓝与跟随平台卡片的说明小字没有必要，要求精简主题选择。

**决策**：五个主题卡片统一只显示单选控件与名称；移除Settings中的静态说明表及对应英文词条，主原型和内嵌设置演示同步移除说明节点与aria-describedby。沿用现有卡片样式、主题预览及保存逻辑，不增加密度变体；需求及共用规范同步。

**证据**：`npm run check > /tmp/dsh-theme-card-check.log 2>&1`完成秘密扫描、类型、616项测试（613通过、3跳过）及构建；客户端1716653字节，SHA-256 `02f24408d8a856d9cbca86b6eb8aea19503467b611c84df16040e5380aed55ff`。Node静态解析原型5段执行脚本及7份JSON成功，theme-desc-与theme-description-引用均为0；改动入口为`src/client/Settings.tsx`的theme-choices和真源workspaceSettings、内嵌设置演示主题渲染。

**遗留**：本轮未打包、安装、重启或进行浏览器／真实宿主视觉验收；当前宿主仍为上一扩展配置入口调整版。

### 2026-11-22 · 扩展配置入口调整版安装并重启

**背景**：用户要求安装并重启最新扩展配置调整版，原install.command仍绑定语音设置精简包。

**决策**：重新构建并打包，核对白名单及敏感内容扫描后绑定dcacec80内容摘要路径；通过原官方CLI安装流程退出宿主、备份原插件及profile manifest、离线安装、逐文件核对并重新打开应用。

**证据**：`npm run build > /tmp/dsh-extension-install-build.log 2>&1`及`npm pack --pack-destination out --json > /tmp/dsh-extension-pack.json`成功。`node /tmp/dsh-extension-install-check.mjs package`核对7文件、指定扫描0命中，包975926字节，SHA-256 `dcacec8082d010a439d05cccf9868fa69094585febd0318136df3da9d20b2ec5`，客户端摘要保持`2050967770017ba0c5612df120bfdd48a84632e87eb06c25365454dc219b3b91`。`zsh -n install.command && zsh install.command > /tmp/dsh-extension-install.log 2>&1`退出码0；`node /tmp/dsh-extension-install-check.mjs installed`核对7文件一致、profile bundle注册与新摘要依赖，94015／94052已退出、2767／2800已启动。备份`/tmp/dsh-icon-install.IxDFEk/before-install.tgz`。

**遗留**：官方pnpm仍报告全局配置兼容及peer依赖提示，安装成功且文件核对通过；本轮未复验浏览器、真实宿主菜单视觉或全部业务功能，未发布。

### 2026-11-22 · 调整扩展配置归属与管理页快捷入口

**背景**：用户批准扩展配置位置建议，要求备份恢复置底、RSS配置页改称订阅、历史停用目录回到技能来源，并让管理页直接进入相关默认设置。

**决策**：Settings持有扩展子页选择以保留跨分类草稿；三个管理页标题区复用共享36px设置图标，WorkbaseOverview保留一个外层抽屉及隐藏管理内容，返回经规则关闭保护恢复滚动、焦点并清理主题预览。设置采用普通设置滚动样式，避免概览内容overflow:hidden。旧目录入口按服务端快照未删除登记技能的历史安装计数条件显示，不增加目录扫描或重复配置；视觉真源、英文词典及需求规范同步。

**证据**：`npm run check > /tmp/dsh-extension-check.log 2>&1`通过秘密扫描、类型、616项测试（613通过、3跳过）及构建。新增测试在`test/settings-render.test.ts`和`test/ui-interaction.test.ts`验证对应子页、共享外壳、返回关闭保护、跨分类草稿、历史目录显隐；`test/skills-registry.test.ts`验证首次恢复使legacyStagedCount从1降至0。首次完整检查发现wb-fulltext不属于技能原型类名，改回来源记录样式后通过。`npm run build > /tmp/dsh-extension-build-repeat.log 2>&1`再次构建，客户端SHA-256保持`2050967770017ba0c5612df120bfdd48a84632e87eb06c25365454dc219b3b91`；静态解析5段执行script及7份JSON，CSS括号2124对、宽度media残留0、workbase查询56处、温暖主题保留。

**遗留**：未进行浏览器视觉、真实宿主交互验收，未打包、安装、重启或发布；旧包及旧宿主仍是语音设置精简版。历史目录计数基于已登记安装，不据此盘点未登记文件或断言文件当前存在。

### 2026-11-22 · 语音设置精简版安装并重启

**背景**：用户要求安装并重启，磁盘上的install.command第37行实际混入两段profile路径，且仍绑定旧组件分组包。

**决策**：修正脚本误粘内容，完整检查后重新打包，绑定913c786b内容摘要路径以避免同版本同路径缓存；退出宿主后备份，通过官方CLI安装并逐文件核对，再重新打开应用。

**证据**：`/tmp/dsh-speech-trim-check.log`记录npm run check通过，609通过、3跳过、0失败。`node /tmp/dsh-speech-trim-audit.mjs`核对7文件一致、指定扫描0命中；包975354字节，SHA-256 `913c786b7f20aa6b563b5d4d9f7fefde50d087a0d7280a61b12ed0d259e5a1af`。安装日志`/tmp/dsh-speech-trim-install.log`退出码0；`node /tmp/dsh-speech-trim-installed.mjs`确认7文件一致、profile bundle注册、依赖新摘要路径，89555／89591已退出，94015／94052启动。安装前备份`/tmp/dsh-icon-install.DXIsa4/before-install.tgz`。

**遗留**：官方pnpm报告全局配置兼容和peer依赖提示，安装成功且文件核对通过；本轮未重跑真实宿主菜单视觉、浏览器交互或付费TTS验收。

### 2026-11-22 · 精简语音设置中的介绍与清除密钥入口

**背景**：用户标注语音设置的顶部介绍、官方限制说明及底部清除密钥／保存提示，要求移除。

**决策**：同步修改SpeechSettings与视觉真源，清理失用英文文案；保留密钥输入、留空保留行为及后端凭据事务契约。UI规范第0.1节记录分区介绍规则的用户指定例外。

**证据**：`npm run typecheck && npm test && npm run build`退出码0，612项中609通过、3跳过、0失败。客户端1714555字节，SHA-256 `901d392a9cc53ddf823e04db4d580fc9b5e64a438d3c83ea98647c58bdc24c51`；在SpeechSettings、i18n-en及ui-directions中检索已删除文案无命中。

**遗留**：本轮未重新打包、安装、重启或运行浏览器验收；宿主仍使用上一组件分组版，旧包及旧浏览器证据不代表此次精简已在宿主生效。

### 2026-11-22 · 组件分组版重新打包安装及重启成功

**背景**：用户再次要求重新打包安装，工具已有宿主目录写入权限；编辑器提示安装脚本含误粘路径，磁盘读取及zsh语法核对均正常。

**决策**：使用磁盘上正常的install.command，重新完整检查及打包后通过官方CLI按摘要文件路径安装，沿用七文件比较及退出重开流程，不手工替换宿主产物。

**证据**：`/tmp/dsh-permitted-repack-check.log`记录612项中609通过、3跳过；包检查七文件一致、指定扫描0命中。`/tmp/dsh-permitted-install.log`退出码0，pnpm11.28.5报告Packages +1／added 1；实际七文件与源码构建一致，客户端SHA-256为0984d06f…，依赖指向eddc1fb2摘要路径，profile.bundles包含dsh-workbase。原进程84223／84261退出，现88696／88767运行；安装前备份`/tmp/dsh-icon-install.rymEKe/before-install.tgz`。

**遗留**：组件开关仍按默认关闭规则，用户需在其他组件的通用组件页启用并保存。此次安装及进程重启已验证，未再次执行真实宿主菜单视觉与付费语音验收。

### 2026-11-22 · 重新打包检查通过但安装仍被沙箱拦截

**背景**：用户要求重新打包安装当前组件分组源码。

**决策**：重新执行完整check、npm pack及7文件包检查，不手工修改版本号；以当前SHA-256摘要路径运行官方安装脚本，安装拒绝后恢复原应用，不绕过profile写权限。

**证据**：`/tmp/dsh-repack-check.log`记录612项中609通过、3跳过，构建完成。`/tmp/dsh-repack-package-check.log`记录7文件与构建一致、指定扫描0命中；tarball仍为976001字节，SHA-256 `eddc1fb22c320dacd19d38b51274c280e474d28d2d65aa044eede384f4474694`。`/tmp/dsh-repack-install.log`记录锁文件EACCES及备份`/tmp/dsh-icon-install.AbvhpW/before-install.tgz`，实际两端摘要仍是旧版。

**遗留**：重新打包已完成，组件分组版安装未完成；需本机执行摘要路径脚本或放行工具写desktop profile。原应用已恢复打开。

### 2026-11-22 · 菜单未生效确认实际产物仍旧

**背景**：用户反馈语音菜单重组好像没有生效，需要区分源码问题、配置与实际安装。

**决策**：先核对依赖specifier、锁文件摘要及两端安装SHA，而非以同为1.0.4判断成功。发现依赖又指向固定文件名，锁文件为新integrity但node_modules仍旧，与已隔离复现的pnpm同路径缓存一致；现有安装脚本已使用正确摘要路径，按此路径重装，不修改版本号、不清理宿主缓存或手工替换文件。

**证据**：profile/package.json及pnpm-lock.yaml第35–37、372–374行使用固定dsh-workbase-1.0.4.tgz。其SHA-512与当前组件分组包一致，实际客户端却为d656a2d1…、服务端30cbaf04…，7文件仅两端产物不同。`/tmp/dsh-components-install-diagnosis.log`记录沙箱锁文件EACCES，备份`/tmp/dsh-icon-install.SZ4V8T/before-install.tgz`；恢复进程80604／80634。

**遗留**：摘要路径安装仍未完成；需本机终端执行install.command或放行工具对desktop profile的写入权限。此次静态产物差异已足以解释菜单未生效，尚未进入真实宿主菜单行为验收。

### 2026-11-22 · 组件分组版安装被profile写权限阻止

**背景**：用户要求执行最新双击安装并重启脚本。

**决策**：运行绑定eddc1fb2内容路径的install.command，沿用官方CLI安装；沙箱拒绝profile锁文件写入后恢复原应用，没有改变权限或绕过限制。

**证据**：`/tmp/dsh-components-install.log`记录EACCES及package.json.lock，备份`/tmp/dsh-icon-install.sTeWYf/before-install.tgz`。实际客户端SHA-256为`d656a2d16f84dcc155f806865e5cb6acb0340645d2f70bb258c945f4ffe5c89f`（上一声波动画版），与新组件分组版0984d06f…不同；恢复后`pgrep -x 'DeepSeek Harness'`返回76613／76654／76737。

**遗留**：组件分组版未安装；需本机执行install.command，或允许工具写desktop profile后重试。实际宿主组件菜单仍未验收。

### 2026-11-22 · 语音播报归入其他组件二级菜单

**背景**：用户要求将语音播报移动到「其他组件」的二级菜单，原其他组件内容移到「通用组件」，由通用组件开关控制语音组件启用及菜单显示。

**决策**：增加独立、默认关闭的speechComponentEnabled偏好，不复用自动播报enabled，避免未配置密钥时无法进入配置菜单。现有插件更新与终端扩展控件移入通用组件；开启草稿立即显示语音页签，保存后启用会话入口。停用停止播放器、卸载会话监听及轮询，服务配置与密钥保留；隐藏语音草稿不提交，避免无效草稿阻塞关闭。同步视觉真源与UI共用规范，将原忽略目录中的设置验证脚本移到docs/verify-personal-speech.mjs作为可复现入口。

**证据**：新增测试先失败于旧一级语音菜单及缺少组件生命周期模块；`npm run check`最终612项中609通过、3跳过。`docs/verify-personal-speech.mjs`8组与`docs/verify-speech-actions.mjs`4组通过、页面错误0；截图及JSON在docs/ui/verification。连续构建客户端SHA-256均为`0984d06fe54f890b1c7cef9b9acc22c41d9a937891eab85d7e633657d5a2eb70`，服务端均为`080b62750a8d674e5ab9b2fe49c73db18d49aabf22f0eb2e975b743994e288e6`；包7文件逐字节一致、指定扫描0命中。

**遗留**：新版尚未安装；此前多次官方CLI安装均被沙箱拒绝写desktop profile/package.json.lock，权限未改变，本轮只更新绑定新内容路径的install.command。真实宿主菜单及音频仍未验收。

### 2026-11-22 · 执行声波动画安装脚本仍被沙箱拦截

**背景**：用户明确要求执行双击安装并重启脚本。

**决策**：执行现有install.command，沿用官方CLI和内容摘要路径；沙箱拒绝profile锁文件写入后按脚本恢复原应用，没有改权限或绕过限制。

**证据**：`/tmp/dsh-wave-install-retry.log`记录EACCES、package.json.lock及备份`/tmp/dsh-icon-install.GSTGLe/before-install.tgz`。实际客户端SHA-256仍为`fc987f099acc88defae5522056fd947da9dc9cf5ce6dd8fc31c587f54c925a16`；恢复后`pgrep -x 'DeepSeek Harness'`返回66692／66725／66947。脚本语法、安装包摘要及7文件白名单再次核对通过。

用户再次要求执行后，`/tmp/dsh-wave-install-retry-2.log`仍记录相同锁文件EACCES；备份`/tmp/dsh-icon-install.tok6fS/before-install.tgz`，实际客户端摘要仍为上一喇叭版，恢复进程67881／67911。包与当前构建7文件核对通过，未绕过沙箱。

**遗留**：新版未安装；需本机终端运行脚本，或放行工具对desktop profile的写入权限后再执行。

### 2026-11-22 · 区分播报开关图形并增加播放声波动画

**背景**：用户指出顶部启用和关闭图标相同，并要求播放时使用会动的图标；原实现仅改变底色，始终引用同一speaker路径。

**决策**：关闭使用喇叭加叉，启用使用静态声波；当前session播放时显示错相声波动画，回复操作保留点击停止。手动播放不修改自动开关，系统减少动态效果时禁动。路径维护在视觉真源，宿主插槽动画放在styles.css适配，未增加运行时依赖。

**证据**：`npm run check`通过，609项中606通过、3跳过；补充会话隔离断言后`tsx --test test/speech-playback.test.ts`8项通过。`docs/verify-speech-actions.mjs`四组中英文×明暗验证通过、页面错误0，实测动画0ms与500ms透明度不同，减少动态效果时animationName为none。连续构建客户端SHA-256均为`d656a2d16f84dcc155f806865e5cb6acb0340645d2f70bb258c945f4ffe5c89f`；包检查7文件一致、指定扫描0命中。

**遗留**：`/tmp/dsh-wave-install.log`记录官方CLI写package.json.lock时EACCES，沙箱拒绝profile写入；新版未安装，实际客户端摘要仍为上一喇叭版fc987f09…。原应用已恢复打开，备份`/tmp/dsh-icon-install.ncUumI/before-install.tgz`保留。需本机双击install.command完成安装与重启；真实宿主动画及付费TTS音频未验收。

### 2026-11-22 · 喇叭版官方安装及重启完成

**背景**：用户再次明确要求安装并重启已完成的喇叭图标构建。

**决策**：执行当前install.command，仍通过官方CLI安装独立路径包；逐文件比较成功后重开应用，再独立核对实际安装的启用状态、客户端摘要和进程。保留原插件备份，不手改宿主或权限。

**证据**：`zsh install.command > /tmp/dsh-speaker-install-retry.log 2>&1`退出码0，pnpm11.28.5报告Packages +1／added 1。实际enabled=true、filesMatch=true，客户端SHA-256 `fc987f099acc88defae5522056fd947da9dc9cf5ce6dd8fc31c587f54c925a16`匹配当前喇叭版。重启后主进程62256／宿主62294；安装前备份`/tmp/dsh-icon-install.wl7lpm/before-install.tgz`。

**遗留**：安装与进程重启已核验；真实宿主图标视觉及付费音频尚未单独验收。

### 2026-11-22 · 播报入口替换为喇叭图标

**背景**：用户要求将语音播放图标改为喇叭按钮。

**决策**：宿主公开图标库没有喇叭，向视觉真源icons添加speaker路径，构建生成后复用共享Icon，同时更新顶部开关与逐条重播；保持官方按钮规格与播放中停止图标，设置提示和英文同步。沿用独立内容路径安装，但本轮官方CLI再次遇到profile锁文件写权限限制，脚本恢复打开原应用。

**证据**：`npm run check > /tmp/dsh-speaker-check.log 2>&1`为606通过／3跳过／0失败；`docs/verify-speech-actions.mjs`4组／0错误，两次build摘要一致。客户端1713547字节、SHA-256 `fc987f099acc88defae5522056fd947da9dc9cf5ce6dd8fc31c587f54c925a16`，服务端摘要仍为`30cbaf04154edaec597fd3cfe96f455e591611b8831193add41fdf373448cb80`。最新`out/dsh-workbase-1.0.4.tgz`及相同的`out/dsh-workbase-1.0.4-779062b2.tgz`为975158字节、SHA-256 `779062b275a41d56514a02ca8a60cf41b9cf67b0535ddfb97c63629e31edce5b`，7文件逐项一致、指定扫描0命中，install.command已绑定此新包。`/tmp/dsh-speaker-install.log`记录package.json.lock EACCES及备份`/tmp/dsh-icon-install.vNG2dd/before-install.tgz`；实际安装客户端仍为`e7ec41cefeedada8de0cc45272faa9c1d189ba727618c90f7739ac97767a7cbf`，原应用已重新打开，观察主进程61386。

**遗留**：喇叭版源码与包完成，尚未安装；需本机执行更新后的install.command或放行profile写入。真实宿主喇叭视觉未验证。

### 2026-11-22 · 独立路径图标包安装与重启成功

**背景**：用户明确要求执行安装并重启脚本，完成图标版实际安装。

**决策**：直接执行已准备的install.command，先退出应用，使用官方CLI安装带内容摘要后缀的包；7个发布文件均与tarball比较通过后重新打开应用，再独立比较当前源码构建及安装文件。保留安装前备份，不手改profile权限或宿主插件内容。

**证据**：`zsh install.command > /tmp/dsh-icon-install-run.log 2>&1`退出码0，pnpm11.28.5报告Packages +1／added 1。独立核对enabled=true、filesMatch=true、replySlot=true、autoIcon=true；客户端SHA-256 `e7ec41cefeedada8de0cc45272faa9c1d189ba727618c90f7739ac97767a7cbf`与最新构建一致。重启后主进程57859、宿主57903，原主进程55061已退出；备份在`/tmp/dsh-icon-install.GbRB9O/before-install.tgz`。

**遗留**：已完成安装与进程重启；本轮未做真实宿主图标视觉或付费TTS播放验收，不能以文件核对代替。

### 2026-11-22 · 图标缺失定位到同路径tarball缓存

**背景**：用户重开应用后仍未看到播报图标；上一次给出的同路径安装命令不足以保证包文件更新。

**决策**：按系统排查流程比较源码、安装内容与依赖锁。实际客户端仍为流式版且没有两项图标标识；锁文件已记录新包integrity，说明不能仅检查版本或lock。使用宿主实际pnpm版本和hoisted模式做隔离复现，确认同路径覆盖及--force均保留旧内容；改为内容摘要后缀的新路径。提供用户本机运行的install.command，先退出应用、官方安装、7文件比较，再重开；工具profile写限制仍存在，不绕过。

**证据**：`node /tmp/dsh-pnpm-replay.mjs`输出`normal:old, forced:old, differentPath:new`，隔离目录`/tmp/dsh-pnpm-replay-z4YoF8`。实际安装客户端摘要`9be516c8f874d3d28b5abf337eb204e03aa4f63efa61d47946b35b4f0883e66d`与最新`e7ec41cefeedada8de0cc45272faa9c1d189ba727618c90f7739ac97767a7cbf`不同，replySlot与autoIcon均false；实际进程55061／55171。新路径包与原包逐字节一致、SHA-256 `d274b2bd897a297b711222640a0d88901d35f482af0c14c43be1fc8f5ef9e348`；install.command通过zsh语法检查，尚未执行实际profile写入。

**遗留**：真实图标版仍未安装；需用户本机执行脚本或放行工具profile写入后才能验收宿主图标。隔离缓存复现与脚本语法通过不等于正式安装成功。

### 2026-11-22 · 图标播报版安装被profile写权限阻止

**背景**：用户要求安装并重启最新的回复重播与自动播报图标构建。

**决策**：重新核对实际宿主，已是上一流式版而非旧HTTP版；备份现有插件、profile及工作台数据，使用官方CLI离线安装。锁文件写入EACCES后核对原安装与状态，保留运行中的应用，不以重启旧版代替安装成功；不更改权限或绕过沙箱。

**证据**：`/tmp/dsh-speech-actions-install-20261122/install.log`记录`EACCES: permission denied, open .../profiles/desktop/package.json.lock`。`node /tmp/dsh-speech-actions-install.mjs unchanged`显示7文件匹配安装前备份、bundle启用、6项状态0变化及cordis.yml不变；客户端摘要为`9be516c8f874d3d28b5abf337eb204e03aa4f63efa61d47946b35b4f0883e66d`，主进程38037／宿主38074。备份1320960字节、权限600；待安装包摘要仍为`d274b2bd897a297b711222640a0d88901d35f482af0c14c43be1fc8f5ef9e348`。

**遗留**：图标版未安装、应用未重启；需放行工具的profile写入，或由用户本机终端完成官方CLI安装后退出重开应用。真实宿主图标与付费TTS尚未验收。

### 2026-11-22 · 回复下方重播与顶部自动播报图标

**背景**：用户指定将语音重播放到每条回复下方，顶部两个文字按钮改为一个播放图标，重复点击启用／关闭自动播报。

**决策**：使用已核对的官方assistant-actions插槽和messageId正文索引，每个会话订阅提供回复数据，历史载入不发音。顶部沿用官方Button／Tooltip及版本事务，关闭自动保留manual请求通道；仍要求owner及有效配置。手动重播期间到达的实时attempt持续静音，避免抢占与后缀续读；会话释放时按身份清理待播队列。设置与原型说明同步新入口，无新增运行时依赖。

**证据**：`npm run check > /tmp/dsh-speech-icons-check.log 2>&1`为606通过／3跳过／0失败；`test/speech*.test.ts`34项，`test/client-entry.test.ts`补充声明就绪与消息身份绑定。`NODE_PATH=/tmp/dsh-rss-browser/node_modules DSH_UI_PLAYWRIGHT=/tmp/dsh-rss-browser/node_modules/playwright/index.mjs DSH_UI_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node_modules/.bin/tsx docs/verify-speech-actions.mjs`为4组／0错误，隔离验证需Playwright与clsx，证据在`docs/ui/verification/speech-actions-checks.json`及同目录WebP；原流式2组／10次音源与设置8组回归均通过。两次build两端摘要一致，7文件包逐文件相同，`node /tmp/dsh-speech-icons-package-check.mjs`指定扫描0命中，大小与摘要见首表。

**遗留**：本轮未安装／重启／发布；此前profile锁文件写权限阻塞仍未解除。真实宿主消息操作行和付费TTS尚未验证，不能以隔离浏览器结果代替。

### 2026-11-22 · 流式播报安装仍被profile写权限阻止

**背景**：用户明确要求安装并重启已验证的流式播报构建。

**决策**：先检查实际安装，发现已经是上一官方HTTP TTS构建；保留原插件与业务数据备份，通过官方CLI更新流式包。CLI在写profile锁文件时仍失败，核对原安装完整后保持应用运行，不进行无效重启、不更改权限或绕过沙箱。

**证据**：`/tmp/dsh-stream-install-20261122/install.log`记录`EACCES: permission denied, open .../profiles/desktop/package.json.lock`；`node /tmp/dsh-stream-install-20261122/install.mjs unchanged`显示7文件与备份一致、bundle启用、6业务状态0变化及cordis.yml不变。备份1290240字节、权限600；客户端摘要仍为`c9c753db23ebffb19e796f8e6dffe9cb9e062628a8f8f08ec949c09e1c162414`，进程17298／17399。流式安装包及其摘要见当前状态。

**遗留**：流式版未安装、应用未重启。需要放行profile写权限，或由用户在自己的终端执行官方CLI安装成功后退出并重新打开应用；真实TTS尚未验收。

### 2026-11-22 · 官方TTS逐句输入与PCM流式播放

**背景**：用户确认回答自动播报改为流式，减少等待完整回复及完整音频的延迟。

**决策**：复用官方Session正文live-chunk，按句子通过owner RPC顺序送入官方WebSocket；音频由Connection owner精确流路由返回NDJSON，浏览器PCM短缓冲播放，密钥留在宿主且不新增运行时依赖。兼容服务继续整段模式；手动停止、切会话、改配置和重连中断旧流，最终完整正文仅供用户重播。独立审查后区分文字finish与取消、正常step退休与放弃结算，并把finish_text后的计时改为音频空闲；再次核对官网，删除错误JSON ping，使用原生控制帧pong。

**证据**：`npm run check > /tmp/dsh-stream-check-final.log 2>&1`为599通过／3跳过／0失败；`test/speech*.test.ts`28项覆盖首音频早于finish、PCM半采样／背压、序号／owner／限额、跨帧行内代码及审查复现。设置浏览器8组通过；`DSH_UI_PLAYWRIGHT=/tmp/dsh-rss-browser/node_modules/playwright/index.mjs DSH_UI_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node_modules/.bin/tsx /tmp/dsh-stream-20261122/browser-check.mjs`为中英文2组／10次音源／0页面错误，记录在`docs/ui/verification/speech-stream-checks.json`。`npm run build`重复摘要一致；`npm pack --pack-destination /tmp/dsh-stream-20261122 --json`生成7文件安装包，`node /tmp/dsh-stream-20261122/package-check.mjs`逐文件一致、指定扫描0命中，当前摘要与大小见首表。

**遗留**：验收使用模拟官方WebSocket与真实浏览器AudioContext，未调用用户付费密钥，不代表真实服务音质、延迟或真实宿主已验收。此前profile写权限被沙箱拒绝，本轮不重复杀宿主安装；最新安装包尚未装入正式宿主。同版本源码与安装内容分别按摘要判断，未提交或发布。

### 2026-11-22 · 再次安装仍未获得profile写权限

**背景**：用户再次要求安装并重启，需确认工具权限是否已放行。

**决策**：复用已验证的新包、独立备份后按官方CLI更新；同路径沙箱拒绝重现，恢复旧宿主。安装授权与文件权限分开判断；后续须先确认实际权限变化，不能把重复口头授权视为权限已放行。

**证据**：`node /tmp/dsh-tts-install-20261122-2/install.mjs prepare`检查7文件、扫描0命中、备份1272846字节；`install.log`仍为写`profiles/desktop/package.json.lock`时EACCES，工具同路径明确拒绝。`install.mjs unchanged`确认7安装文件、6业务状态及cordis.yml未变、bundle启用；恢复后主进程16045／宿主16100，监听63318。客户端摘要仍为上一构建，见当前状态。

**遗留**：新版未安装；现有宿主已恢复启动。须放行profile写权限，或由用户在自己的终端执行已准备好的官方安装命令；真实TTS未验收。

### 2026-11-22 · 官方TTS安装重试仍被沙箱阻止

**背景**：用户再次明确要求安装并重启；已有安装授权，需实际重试官方CLI并核对当前环境结果。

**决策**：复用已验证官方TTS包，在独立临时目录重新检查7文件及内容扫描，备份当前插件、profile配置和工作台数据后正常退出主进程9227。仍只使用官方CLI离线添加本地包；锁文件写入被沙箱拒绝后恢复启动旧宿主，不更改权限、不使用替代写入方式。

**证据**：`node /tmp/dsh-tts-install-20261122/install.mjs prepare`返回7文件、0扫描命中，备份1272847字节；`install.log`首个实际安装错误为`EACCES: permission denied, open .../profiles/desktop/package.json.lock`，工具报告同路径沙箱拒绝。`open -a '/Applications/DeepSeek Harness.app'`后，`node /tmp/dsh-tts-install-20261122/install.mjs unchanged`确认bundle启用、7文件与备份一致、6项业务状态及cordis.yml不变；主进程13904、宿主13951、监听61968，客户端仍是上一构建摘要。证据保存为同目录`before.json/after-failed.json/install.log`。

**遗留**：宿主已恢复启动，官方TTS新版仍未安装。须在工具权限配置中放行desktop profile写权限后继续；再次口头安装授权没有改变本次实际沙箱结果。未发布、未调用真实TTS。

### 2026-11-22 · 默认接入官方TTS与安装受阻后的恢复

**背景**：用户指定默认使用DeepSeek官方语音文档；上一轮把“宿主暂无TTS服务”误解成“官方暂无TTS API”，默认只提供兼容协议。

**决策**：新配置默认官方`/v1/tools/tts`，只发送`text/voice_id/format/filter_markdown`、Bearer认证、stella／tide及WAV；官方不支持调速，隐藏模型／语速。旧无provider记录默认解析为compatible，保留接口、密钥及协议。官方文本前后端校验10000计费字符，请求再校验64KiB；超限提示跳过，不截断／拆分，不对官方失败自动换第三方。继续沿用官方事件与凭据事务；45秒／8MiB为插件保护上限，单独说明。CLI更新被profile锁文件沙箱权限阻止后恢复启动旧宿主，不绕过限制。

**证据**：`/tmp/dsh-official-tts-red.log`新增官方协议用例先失败；`npm run check`582通过、3跳过、0失败，完整输出`/tmp/dsh-official-tts-check.log`。覆盖旧协议兼容、官方请求字段／认证／音色、缺密钥／清除密钥拒绝、5000汉字及10000英文边界、超限不请求、断流不返回部分音频。隔离浏览器命令`DSH_UI_PLAYWRIGHT=/tmp/dsh-rss-browser/node_modules/playwright/index.mjs DSH_UI_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node docs/ui/verification/personal-speech-check.mjs`8组通过，页面错误0、内容无横向溢出。首次菜单失败的滚动证据在`/tmp/dsh-official-tts-browser-diagnostic.log`：设置内容scrollTop279事件触发共享关闭规则；验收脚本先滚动并等待绘制帧后打开菜单，不改共用交互。两次构建摘要见首表及`/tmp/dsh-official-tts-hash-{before,after}.txt`。`node /tmp/dsh-tts-20261122/install.mjs prepare`核对7文件、扫描0命中并备份；官方CLI在写profile锁文件时EACCES（`install.log`），`open -a '/Applications/DeepSeek Harness.app'`恢复启动；`install.mjs unchanged`确认7文件与备份相同、bundle启用、6项业务状态及cordis.yml不变。

**遗留**：官方默认版已构建并出包，但尚未安装；需放行desktop profile写权限后用官方CLI更新并重启。实际官方计费请求、音频播放和真实模型读取未验收，本轮不读取或调用用户实际服务密钥。未提交或发布。

### 2026-11-22 · 官方安装新构建并重启桌面宿主

**背景**：用户明确要求安装并重启私人订制与语音播报的新构建。

**决策**：重新构建后在仓库外出包，逐文件核对白名单与当前构建，备份原插件和业务状态；正常终止旧桌面主进程，使用应用自带官方CLI直接添加新本地包，成功核对后通过`open -a`启动应用。不先卸载，不改权限，不发布。

**证据**：`npm run build`及`npm pack --pack-destination /tmp/dsh-install-20261122 --json`完成，7文件及指定内容扫描通过；安装命令见当前状态，`install.log`显示离线添加1包、下载0。`node /tmp/dsh-install-20261122/install.mjs verify`确认7文件一致、bundle启用、6项状态及cordis.yml摘要不变；旧主进程52618／宿主52662退出，新主进程2808／宿主2878启动，监听51274，未认证请求HTTP401。安装包及客户端摘要、回滚备份见当前状态。

**遗留**：安装与重启已完成；真实私人订制模型读取及第三方TTS服务／音频仍未验收。CLI保留既有pnpm设置及peer依赖警告，未据其执行无关依赖升级；宿主基线及既有审查边界保持原范围。

### 2026-11-22 · 私人订制与语音播报接入

**背景**：用户要求除代码协作外逐项实现待办，优先使用官方宿主及内置插件能力。

**决策**：档案通过官方fs和systemPrompt接入，缺fs才操作本机普通文件；播报复用官方Session事件和credentials grant存储，没有官方TTS时实现OpenAI兼容HTTPS输出。默认关闭，仅播报当前会话完整回合的最后正文。档案、播报与普通设置分别持久化，部分失败保留未提交草稿；无效规则不阻塞其他设置。迁移缺少目录绑定与原子归属接口，自实现无法满足保留执行目录及完整撤销契约，保留限制。

**证据**：`npm run check`577通过、3跳过、0失败，完整输出`/tmp/dsh-features-check-final.log`。`DSH_UI_PLAYWRIGHT=/tmp/dsh-rss-browser/node_modules/playwright/index.mjs DSH_UI_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node docs/ui/verification/personal-speech-check.mjs`通过8组，证据`personal-speech-checks.json`与16张WebP。覆盖文件版本冲突、官方拒绝不降级、部分保存、20000字中文传输、私密配置、不跟随重定向、音频流上限、完整回复去重、停止与自动播放受阻。连续两次`npm run build`摘要一致，体积及摘要见当前状态。官方契约见SDK rc.5的`dsh-api-session-controller/lib/types/client/contract/events.d.ts`、`dsh-credentials/lib/types/index.d.ts`及`dsh-system-prompt/lib/types/index.d.ts`；本机ASAR只读核对产物在`/tmp/dsh-feature-contracts/`。

**遗留**：未提交、出包、安装或发布；未使用实际TTS凭据、真实音频或真实模型请求验收。官方TTS、迁移／迁移记录仍待宿主公开接口；旧正式宿主安装受阻状态与既有审查边界不据本轮构建解除。

### 2026-11-22 · SDK声明与依赖统一至rc.5

**背景**：SDK声明仍为rc.1，用户要求同步至rc.5。

**决策**：15项直接SDK依赖与兼容声明统一锁定rc.5；重新解析同组间接依赖，Zod随官方存储域升级至4.6.6，消除schema类型冲突。其他既有依赖版本保持不变。

**证据**：`npm ci --registry=https://registry.npmjs.org`安装成功；`npm run check`通过，565项测试通过、3跳过、0失败。锁文件69项DSH包均为rc.5，完整输出见`/tmp/wb-sdk-{resolve,ci,zod,check}.log`。两端字节与摘要见当前状态，分别增加126897与215076字节。

**遗留**：未安装或发布本次构建；模型菜单定位仍待适配，未接受rc.5宿主基线，未重跑浏览器或真实宿主验收。

### 2026-11-22 · 核对全部文档并清理与现行实现矛盾的说明

**背景**：文档残留过期说明；首轮清理反而增加正文。

**决策**：直接删除废弃及已合并片段，缩短必要标记；原章节与既有历史正文保留。

**证据**：净删减及逐项前后记录见根目录`docs-cleanup.md/json`；首轮`npm run check`通过。

**遗留**：缺失证据、npm政策与顶栏实现差异仍待更新；未重跑真实宿主验收。

### 2026-11-22 · 归并已完成方案与文案审查并清理过程副本

**背景**：当前状态已精简，用户要求继续精简其他过程文件；RSS方案、侧栏入口讨论和文案清单已由PRD、UI规范、正式组件及主原型覆盖，审计报告仍有C21／C22／C23未关闭。

**决策**：RSS选择文章优先的来源导航＋列表，未采用订阅卡片内堆叠最新文章；首轮宽屏独立阅读区后来按用户要求统一为各宽度共用二级阅读弹窗，避免维护两套阅读布局。侧栏入口位置和可用会话门禁只维护UI第0.1节及主原型，不把讨论稿的模拟工具内容当作官方能力。文案长期判据归入同节，已执行项及26项模拟宿主检查沿用2026-11-21记录；AST节点数不等于同时显示的文案数，宿主动态文案只记录调用点。审计以JSON保存完整证据、HTML供阅读，删除并行Markdown入口，保留原始CSV及未关闭事项；旧文件位置和原审查依据不改写为新事实。

**证据**：已归档10个路径、14个文件、731419字节，恢复清单为`.trash/20261122/manifest.json`，全部文件大小及SHA-256复核一致。`node /tmp/dsh-process-trim-20261122/verify.mjs`确认旧历史原文不变、31项原审计依据保留、C21／C22／C23未改、报告链接有效、17个保护路径存在及发布同步幂等；结果见同目录`verification.json`。`npm run check`通过，秘密扫描0命中、类型检查通过、565项测试通过／3项跳过／0失败、构建通过，完整输出见同目录`check.log`；维护文档与构建／测试入口未发现移除路径的活跃引用。本条追加于日志顶部，不改旧条目。

**遗留**：备份39类范围JSON、三个原型检查脚本、全部`docs/verify-*.mjs`及验收证据未清理；未做截图去重。审计C21／C22／C23、最新构建安装受阻及真实宿主验收边界保持，未发布或重装。隔离目录仅用于本地恢复，不进入Git及npm包；旧条目引用归档文件时须结合本条定位。

### 2026-11-21 · 安装遇文件沙箱拒绝并恢复旧宿主

**背景**：用户明确要求安装并重启本轮已验证的辅助文案精简版。

**决策**：复用最终安装包，经官方desktop-host CLI安装；先备份原插件／profile／工作台状态再退出宿主。官方CLI写锁文件被拒绝后确认原插件仍完整，启动原安装恢复使用，不通过替代方式绕过沙箱。

**证据**：`node /tmp/dsh-copy-clean-install-20261121.mjs prepare`核验7文件并创建1167497字节权限600备份。install阶段remove日志报`EACCES: permission denied, open ~/.dsh/profiles/desktop/package.json.lock`，工具明确报告文件沙箱限制。只读检查bundle启用、客户端仍为旧摘要；`open -a '/Applications/DeepSeek Harness.app'`后主52618／宿主52662运行，`lsof -nP -a -p 52662 -iTCP -sTCP:LISTEN`确认50385，curl未认证响应401。install-blocked.json记录6状态无变化、cordis.yml摘要一致。

**遗留**：新包未安装；用户安装授权已具备，当前只需工具允许写入desktop profile目录。旧宿主已恢复运行，最新构建与备份均保留。

### 2026-11-21 · 保留设置分区介绍并执行其他小字精简建议

**背景**：用户确认「设置分区介绍这个保留，其他按建议执行」，覆盖此前报告的删除介绍建议。

**决策**：分区介绍全部保留，其他文案按清单减少重复及机制说明；保存方式、目录作用范围、禁用原因及数据边界留在对应字段或条件区域。技能名称错误节点仅非法时渲染并关联读屏，合法后解除；市场关联文件说明并入文件区域，RSS格式示例移入输入占位。主原型与相关内嵌演示同步，不改变设置保存及模块业务契约。

**证据**：`npm run typecheck`及`npm test`通过（568项：565通过、3跳过）；`npm run build`最终输出见`/tmp/dsh-copy-clean-20261121-final-build.log`。`node /tmp/dsh-copy-clean-check-20261121.mjs`26项通过、页面错误0，检查24组真实语言初始化的1200／600／360px×violet／warm×宿主明暗及2组名称错误出现／解除、RSS占位／导入限制、OAuth缺服务提示；结果与WebP在`/tmp/dsh-copy-clean-20261121`。`node /tmp/dsh-copy-clean-verify-20261121.mjs`核验7文件一致、白名单、脚本语法、CSS不变量及当次包内容，摘要见同目录verification.json。`node /tmp/dsh-copy-audit-20261121.mjs`刷新43文件186节点，执行对照在根目录ui-copy.md。

**遗留**：新构建未安装、真实profile视觉和行为未验收；只读复查发现宿主已另行启动并运行旧客户端，后续具体重装及启动仍受前轮自动审批拒绝约束，本轮未尝试该动作。360px英文一级设置导航名称存在既有挤压，定向检查验证文案及状态，不表示所有视觉布局已验收；本轮未改导航名称和布局。

### 2026-11-21 · 合并两处说明为单行并审查其他辅助文案

**背景**：用户要求入口说明不要换行、删除首页布局底部提示，并列出其他同类小字的用途与必要性。

**决策**：两处指定说明合并small，复用12px辅助字号，窄面板省略并保留title／DOM全文；不批量删除其他提示。按源码语义区分重复引导、作用范围、能力缺失与数据元信息，报告放根目录ui-copy.md，动态节点保留AST附录。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过；568项测试565通过、3跳过；`node /tmp/dsh-copy-check-20261121.mjs`覆盖1200／600／360px×violet／warm×宿主明暗12组，页面错误0，证据在`/tmp/dsh-copy-20261121/checks.json`及同目录WebP。`node /tmp/dsh-copy-audit-20261121.mjs`扫描43文件188节点。`/tmp/dsh-copy-20261121-generated.json`记录生成物不变量与摘要。官方安装prepare核对7文件并保存权限600备份，旧主37010及宿主37042退出；install被自动审批拒绝，未执行remove／add或重新启动。

**遗留**：自动审批要求用户明确确认本次具体重装及启动后再继续；当前宿主已退出，新包未安装，真实profile新构建视觉及行为未验收。其他小字保留待用户判断，未发布。

### 2026-11-21 · 删除统计独立小字并将设置限制说明归位

**背景**：用户指定删除统计卡设置下方的小字，将入口约束和会话隔离能力提示放到对应设置项下方，避免独立说明占一行。

**决策**：删除统计显隐／跳转说明及空卡替代提示；两条限制说明移入对应setting-row左侧small，复用已有辅助字号及颜色，不新增提示框。原型统计常规状态不再显示说明，保留仅超限时显示的校验错误；导航动态提示保留在设置行内。沿用本会话安装授权，通过官方desktop-host入口重装并重启。

**证据**：`npm run typecheck`、`npm test`（568项565通过、3官方模块跳过、0失败）、`npm run build`及原型5段脚本语法通过。`node /tmp/dsh-hints-check-20261121.mjs`检查1200／600／360px×紫色／温暖×浅／深12组：两条说明均位于对应设置行、辅助字体12px、连接器说明左对齐且无溢出、统计独立说明不存在、关闭任一入口仍保留另一入口、页面错误0。`node /tmp/dsh-hints-install-20261121.mjs check`核验7安装文件一致、6状态文件0变化、bundle启用；新主37010／宿主37042，监听127.0.0.1:62303、未认证HTTP401。

**遗留**：真实profile视觉未直接验收、未发布；根目录审查报告及安装包仍保留原整改验收快照，最新安装摘要以当前状态首条为准。

### 2026-11-21 · 优化连接器设置能力提示的图文对齐

**背景**：用户截图标出了默认注入方式下的能力提示；原段落直接并列SVG和文本，没有显式图文间距，多行也缺少统一正文对齐。

**决策**：复用settings-inline-note，对带直属SVG的说明采用flex、8px间距和不收缩图标，正文单独包裹；沿用全局12px／18px辅助字体和主题颜色，原型补同一演示提示，共用规则只写UI规范第0节。初次测量发现全局辅助字体层实际行高为18px，按既有规格将14px图标首行偏移设为2px，不新增行高变体。沿用本会话安装重启授权，用官方desktop-host入口刷新同版本构建。

**证据**：`npm run typecheck`通过；`npm test`568项565通过、3官方模块跳过、0失败；最终构建及`node --import tsx --test test/prototype-css.test.ts`10项通过。`node /tmp/dsh-style-check-20261121.mjs`以实际React＋模拟宿主检查3宽度×2主题×2明暗，共12组：gap8px、图标14px、首行偏移2px、行高18px、正文0溢出、页面错误0。`node /tmp/dsh-style-install-20261121.mjs check`确认7安装文件一致、6状态文件0变化、bundle启用；新主33175／宿主33206，监听127.0.0.1:56665，未认证HTTP401。

**遗留**：真实profile视觉未直接验收，未发布；此前审查报告仍是上一轮整改包的验收快照，本轮安装摘要以当前状态首条为准。

### 2026-11-21 · 安装审查整改包并重启桌面端

**背景**：用户在整改验收后明确要求安装并重启，将本地修复产物交付到实际desktop profile。

**决策**：核验7项包文件并备份旧插件、profile及用户状态后退出桌面端，使用应用内`dsh-desktop-host/lib/cli.js`执行plugin remove／offline add刷新同版本缓存，再启动桌面端。通用`dsh/lib/bin.js`拒绝应用专属desktop profile，改用公开桌面专用入口；拒绝发生于配置修改之前。

**证据**：`node docs/ui/verification/install-audit.mjs before|after-install|after-restart`核验7文件一致、6状态文件0变化；私有备份`/tmp/dsh-audit-fix-20261121/before-install.tgz`1245271字节、权限600。旧主77951／宿主78002退出，新主29730／宿主29762启动；`lsof -a -p 29762 -iTCP -sTCP:LISTEN`显示127.0.0.1:52392，未认证curl返回401。profile的`dsh.profile.bundles`含dsh-workbase且无工作台覆盖项。`npm run host:check`为0阻断、1项缺已接受基线待复核，退出2；报告在`docs/ui/verification/host/report.json`。

**遗留**：未发布；真实profile视觉、外部OAuth及全量设计矩阵尚未验收。C21／C22／C23的历史与原索引边界保持未关闭，本次安装授权不涵盖历史改写。

### 2026-11-21 · 按公开前审查报告整改并补齐历史复验

**背景**：用户要求根据根目录`audit.html`修复全部31项；既有报告覆盖代码缺陷、公开信息、许可、验收与发布维护，当前目录没有Git元数据。

**决策**：按模块分开修复，保留原审查编号与依据。删除复查保存首次见证，目录事务独占日志，技能保存保留元数据；宿主公开能力优先，规则／消息使用owner有界专用传输，导入失败保留登记并持久化重试。原仓库只在临时完整镜像中读取，不恢复空.git、不改写历史或远端。内嵌库许可从构建输入收集，验收脚本共用环境与WebP编码。独立设计材料保留明确讨论／历史职责。

**证据**：`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`在Node24通过568项；缓存Node22.23.5运行`node --import tsx --test test/*.test.ts`同样568通过、0取消／跳过，`tsc --noEmit`及`node build.mjs`通过。Node22首次因非持久监听不保活导致12项取消，`test/skills-registry.test.ts`只增加有界等待超时，仍等待真实通知，目标用例10次复验通过。`docs/verify-header-motion.mjs`通过8组布局、16次弹窗、6项导航及层叠／间距检查；`npm audit --json`0公告漏洞。最终包7项逐字节核对及摘要见`audit.json.verification.pack`。完整镜像17 refs／711 objects／400 blobs、fsck通过、无LFS／gitlinks，秘密形态扫描0命中；当前指定公开材料内部域名／用户路径／非示例邮箱0命中。

**遗留**：原仓库历史仍有89处个人邮箱、5处用户路径候选，以及29处两个摘要的.internal候选；历史改写需明确授权，删除的原工作区索引不能由镜像证明。PR、分支保护、Secret Scanning／Push Protection、OIDC及实际桌面行为未远端验收。没有提交、推送、发布、安装或重启；旧本地包保存在临时证据目录，当前同版本包仅供验收。

### 2026-11-21 · 安装订阅导航版并重启

**背景**：用户要求安装并重启，使订阅菜单名称及顺序调整加载到桌面宿主。

**决策**：重新执行三项门禁并核查实际安装包，正常终止旧桌面进程；备份插件、profile及工作台配置，通过应用自带官方CLI移除并离线添加同版本包，文件一致后启动宿主。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过，495项测试493通过、2跳过，日志在`/tmp/dsh-nav-install-{typecheck,test,build}.log`。`node /tmp/dsh-workbase-install-verify.mjs --installed`重启前后均确认六项文件一致、bundle启用，结果在`/tmp/dsh-nav-installed-after-restart.log`；包与备份字节、哈希见当前状态。`ps`确认旧74232／74268退出、新77951／78002启动，`lsof`确认127.0.0.1:58617，`curl`未认证HTTP401。`/tmp/dsh-nav-config-before.json`的五项配置及缓存哈希安装后与重启后一致；host:check日志为`/tmp/dsh-nav-install-host.log`，0阻断、1缺基线待复核，退出2。

**遗留**：已确认安装、启用及宿主响应；真实profile菜单画面未直接验收，未接受新宿主基线。

### 2026-11-21 · 订阅菜单移到连接器上方

**背景**：用户要求将截图中的「RSS 订阅」移到「连接器」上方，名称改为「订阅」。

**决策**：调整正式概览导航及原型的分类数组，导航显示名复用既有订阅英文词典；键盘导航自然跟随数组，不修改RSS配置标识或首页保存的卡片顺序。

**证据**：`npm run typecheck`、`npm test`、`npm run build`均通过，495项测试493通过、2官方模块跳过；完整日志在`/tmp/dsh-subscription-nav-{typecheck,test,build}.log`。源码及原型数组核对技能／rss／mcp顺序与订阅显示名通过；客户端字节及哈希见当前状态。

**遗留**：本轮未安装重启，真实宿主及浏览器视觉未直接验收。

### 2026-11-21 · 安装市场本地缓存版并重启

**背景**：用户要求安装并重启，以加载市场本地先读、后台更新和失败保留的最新构建。

**决策**：重新执行类型、测试和构建门禁，正常退出桌面并备份插件／profile／工作台配置，通过官方desktop CLI remove／offline add重装同版本1.0.4；文件与RSS配置核对通过后启动，不向真实缓存写入测试目录。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过，495项测试、493通过、2官方模块跳过，完整日志为`/tmp/dsh-local-install-{typecheck,test,build}.log`。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项安装文件一致且bundle启用；当次包880864字节、SHA-256 `41ed19f982f8b508b6172e920073e95e884e2ad655585811e607c0dc56c2ccfb`，白名单及指定敏感模式核查通过。备份`/tmp/dsh-local-before-install.tgz`1196733字节、权限600，RSS配置前后及重启后哈希一致。`ps`确认新主74232／宿主74268，`lsof`确认127.0.0.1:54784，`curl`未认证请求401。host:check为0阻断、1缺已接受基线待复核，退出2。

**遗留**：安装及宿主运行已核对；真实profile首次缓存写入和视觉未直接验收，首次市场加载成功后自动生成本地文件。宿主首次源码评估基线尚未接受。

### 2026-11-21 · 市场目录改为本地先读并后台更新

**背景**：用户要求市场数据保存到本地，每次打开读取新数据后更新本地，避免此前内存缓存在宿主重启后丢失。

**决策**：使用独立mcp-market.json保存已解析配置候选及完整说明，不与连接配置或官方凭据库混存。缓存键使用来源／地址／查询哈希，限制20份与20 MB，旧范围先淘汰；结构校验恢复，损坏可重建。新增market.cached独立只读入口，客户端先展示本地再后台更新，以取消信号及远端完成标记防旧回执覆盖。写入使用600临时文件和原子替换，保存失败保留在线结果并提示；成功空响应也落盘。

**证据**：新增2项服务端回归先失败，`/tmp/dsh-market-local-red.log`记录缓存文件未创建及本地读取入口缺失；完成后定向测试和组件本地先读／在线替换／迟到丢弃测试通过。`npm run typecheck`、`npm test`、`npm run build`通过，495项测试中493通过、2官方模块跳过，完整日志为`/tmp/dsh-market-local-{typecheck,test,build}.log`。`node --import tsx /tmp/dsh-market-local-roundtrip.mjs`在隔离临时目录验证真实社区目录的141个候选落盘后重建管理器逐字段一致恢复；缓存212792字节、权限600，结果为`/tmp/dsh-market-local-roundtrip.log`。产物字节与哈希见当前状态。

**遗留**：未安装或重启真实宿主，用户profile尚未生成这次新增的本地缓存文件，真实profile视觉未直接验收。没有成功缓存的范围仍需首次联网；单份目录超过20 MB时提示保存失败，远端多页未完整成功时不覆盖本地成功目录。

### 2026-11-21 · 修复连接器市场刷新失败后列表清空

**背景**：用户反馈市场有时有数据、有时无数据，截图显示通用目录失败提示。静态追踪确认后端把所有异常压成同一句话并返回空列表，前端将空列表替换旧结果，且重新进入会再次请求。

**决策**：保留同来源、同地址、同查询最近成功目录，只在失败时复用并明确标旧；成功空响应仍更新为空，取消不作为失败回退。缓存最多20份、仅当前宿主内存，不修改来源配置或自动连接。用安全的错误类别代替原始异常内容，可选reason／cached帮助界面准确翻译，保留旧message／sourceId响应字段。

**证据**：新增3项服务端回归先失败，`/tmp/dsh-market-stability-red.log`记录503刷新后候选被清空及超时原因被通用文字吞并；修复后定向测试通过。`npm run typecheck`、`npm test`、`npm run build`通过，492项测试中490通过、2官方模块跳过，完整日志为`/tmp/dsh-market-stability-{typecheck,test,build}.log`；组件失败回执测试见`/tmp/dsh-market-stability-ui.log`。当前唯一启用源`cdn.jsdelivr.net/gh/duhu2000/dsh-mcp-connector-registry@main/catalog.json`通过Node与curl现测均200，前者329124字节、130个描述，后者326285字节、129个描述；`parseMcpMarket`解析后者为141个候选，39个有兼容配置提示。原型5段脚本语法通过，产物字节与哈希见当前状态。

**遗留**：未捕获截图发生时的原始远端错误，不能认定那次一定是超时、网络还是格式异常。本轮未安装重启；真实profile视觉及远端持续稳定性未直接验收。首次失败无成功缓存、重启缓存清空，官方多页中途失败仍不发布半批结果。

### 2026-11-21 · 安装连接器统一文案构建并重启

**背景**：用户明确要求安装并重启，宿主仍加载上一轮统一时间范围构建。

**决策**：重新执行类型、测试及构建门禁，正常退出桌面后备份旧插件、profile和工作台配置，通过官方desktop CLI remove／offline add重装同版本1.0.4；安装与RSS配置核对通过后启动宿主。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过，测试488项、486通过、2官方模块跳过，完整日志为`/tmp/dsh-connector-install-{typecheck,test,build}.log`。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项安装文件与工作区一致且bundle启用；当次包白名单及指定敏感模式核查通过。包878508字节、SHA-256 `f2573ddfff5525e7aa6b84c57bd013e08614998a23100bf9d286df4fd072f88e`。备份`/tmp/dsh-connector-before-install.tgz`1196375字节、权限600；RSS配置安装前、后及重启后哈希一致。`ps`确认新主64753／宿主64817，`lsof`确认127.0.0.1:60114，`curl`未认证请求返回401。`npm run host:check`报告0阻断、1缺已接受基线待复核，退出2。

**遗留**：安装文件及宿主运行已核对；实际profile视觉未直接验收，宿主首次源码评估基线尚未接受。

### 2026-11-21 · 统一连接器显示文案

**背景**：用户要求统一命名，将MCP替换为连接器；首页短标签已更新，但概览导航、管理面板、市场和设置仍存在旧称。

**决策**：统一工作台自有显示文案及已知服务端提示，同步英文与原型／产品文档；中文去除旧英文缩写两侧不必要空格，英文词典合并重复键。保留模块、RPC、配置和凭据标识，以及用户服务名称与协议结构。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过，488项测试中486通过、2官方模块跳过；完整日志为`/tmp/dsh-connector-copy-{typecheck,test,build}.log`。原型内联5段脚本经`new Function`语法检查通过。源码与原型显示文案扫描无MCP残留，服务端仅剩3处WB_MCP凭据标识；UI规范保留一处用于说明命名映射。客户端1534096字节、SHA-256 `95223dc1a372d93391dcc96afa516949d4104f574ea7f7e563fe2e126823f5ad`，服务端2283529字节、SHA-256 `34476fb605848b1f34e80d7de128aef151a173da9fd3cb642cbc7167f9c92a28`。

**遗留**：本轮仅修改文案并构建，未安装或重启，真实profile视觉未直接验收。

### 2026-11-21 · 安装统一时间范围与首页短标签构建

**背景**：用户要求安装并重启，桌面此前仍加载包含文章列表局部时间框的构建。

**决策**：沿用1.0.4，通过官方desktop CLI remove／offline add重装以保证同版本替换生效；正常退出宿主后备份旧插件、profile和工作台配置，文件及RSS配置核对通过后启动。

**证据**：`npm run typecheck`、`npm test`、`npm run build`通过，测试488项、486通过、2官方模块跳过，完整日志为`/tmp/dsh-range-install-{typecheck,test,build}.log`。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项文件与工作区一致且bundle启用；当次六项包白名单与指定敏感模式核查通过。包878536字节、SHA-256 `1c3fffb121cee1129b2dbeca3bb867cff35bb5f6c59c9cbb08491f70d33fab3f`。备份`/tmp/dsh-range-before-install.tgz`1191882字节、权限600；安装前、后及重启后RSS配置哈希一致。`ps`确认新主57756／宿主57806，`lsof`确认127.0.0.1:53101，`curl`未认证请求返回401。`npm run host:check`报告0阻断、1缺已接受基线待复核，退出2。

**遗留**：安装一致性和宿主运行已核对；真实profile视觉、订阅抓取和外部MCP握手未直接验收，宿主首次源码评估基线尚未接受。

### 2026-11-21 · 移除RSS局部时间框并简化首页标签

**背景**：用户指出RSS列表新增的时间下拉框违背统一跟随外观布局统计时间范围的要求，并要求首页技能／连接器等名称简洁。

**决策**：移除局部recentOnly状态与时间Picker，列表及分组数量直接接收全局statDays；新增订阅保留定位和单源刷新，但不再切换全部文章。首页标签改技能／连接器／订阅，数字定义及悬停说明保留；设置对应统计名称同步。原型忽略旧页面range字段，不再产生局部范围选择，历史缓存保留。

**证据**：`test/ui-interaction.test.ts`无局部Picker／全局天数变化及新增后范围不变断言、`test/home-render.test.ts`短标签断言改前3组失败，改后定向及全量通过。`npm run typecheck`通过；`npm test`488项、486通过、2官方模块跳过、0失败；`npm run build`客户端1533163字符。Node `vm.Script`解析真源5段脚本，时间select残留0，CSS括号配平、无宽度型媒体查询且温暖作用域保留，日志`/tmp/dsh-range-label-{typecheck,test,build,static}.log`。

**遗留**：本轮仅修改源码、原型与文档并构建，没有安装或重启；实际profile视觉未验收，桌面仍为上次已安装产物。正文详情缓存与Agent历史读取不因列表时间筛选被清理。

### 2026-11-21 · 安装市场状态与订阅新增流程并重启

**背景**：用户明确要求安装并重启，将统计卡及五项市场／订阅交互调整更新到真实desktop。

**决策**：重新执行本机门禁并核对本地包，正常退出旧桌面及宿主后备份旧插件、profile和工作台配置；通过应用自带官方CLI remove／offline add重装同版本，核对安装文件与bundle启用后启动。保留订阅与既有模块配置。

**证据**：`/tmp/dsh-market-install-{typecheck,test,build}.log`记录三关通过，488项测试、486通过、2官方模块跳过。`npm pack --ignore-scripts --pack-destination /tmp --json`与`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项白名单、指定敏感模式无命中、包／安装／工作区文件一致。官方`plugin --profile desktop remove dsh-workbase`及`add /tmp/dsh-workbase-1.0.4.tgz --offline`退出0，reused 1、downloaded 0、added 1。`ps`确认旧35018／35056退出、新51645／51677运行，`lsof`确认127.0.0.1:59346监听，未认证GET `/`返回401。RSS配置安装及重启前后哈希一致。`npm run host:check`0阻断、1缺已接受基线待复核、退出2；详情及哈希见当前状态和`/tmp/dsh-market-install-*.log`。

**遗留**：实际profile视觉与新订阅抓取、外部MCP握手没有直接验收；备份`/tmp/dsh-market-before-install.tgz`权限600。安装包与临时证据保存在/tmp，不进入源码及npm包。

### 2026-11-21 · 更新市场卡片状态并定位新增订阅

**背景**：用户要求订阅保存后自动进入新增来源并获取文章，推荐添加隐藏侧栏，技能及MCP市场使用安装／连接文案并反映保存状态，管理文字悬停不显示下划线。

**决策**：推荐添加用来源标记复用单栏RssEditor；新增保存先定位来源、清空旧搜索、切全部文章，再单源刷新，失败保留订阅。编辑及导入保持各自流程。市场保存回执关联候选与记录，MCP已有配置按端点匹配，卡片显示当前握手状态；状态按钮打开已有详情，管理启停仍保留开关。关联缓存不修改存储契约；管理链接去下划线，阅读正文链接保留排版。

**证据**：`npm run typecheck`、`npm test`488项（486通过、2官方模块跳过）及`npm run build`通过。`test/ui-interaction.test.ts`新增三组回归并补回执名称变化断言；初次三组测试失败，实施后全量通过。最终构建客户端1533322字符；Node `vm.Script`解析原型5段脚本，生成CSS括号配平、宽度型媒体查询0、温暖主题保留、56个`@container workbase `查询，四处管理悬停选择器生成text-decoration:none。完整执行日志保存在`/tmp/dsh-market-{typecheck,test,build,static}.log`。

**遗留**：未打开浏览器、安装desktop或重启，实际profile视觉、自动抓取和MCP握手未验收。候选身份回执关联仅保留在当前ClientPort生命周期；重建连接后按已有名称／端点补匹配，改名技能无法跨连接精确反推原市场身份。

### 2026-11-21 · 简化统计卡并让RSS更新时间跟随统计设置

**背景**：用户确认移除统计卡下方小字，明确技能／MCP数字维度，并让RSS展示最近文章更新，时间范围复用设置中的统计卡天数。

**决策**：保留现有技能全局生效去重和MCP连接数，只明确标题；RSS按文章发布时间计算启用源近期缓存文章数，排除未知与未来时间，不按刷新新增或fetchedAt统计。卡片范围和异常说明迁至title／aria-label，状态色保留；详情与首页共用筛选函数，默认清空旧分组和搜索，允许切回全部文章。移除真源104px最小高，复用现有内边距、字号、圆角和工具栏Picker。

**证据**：`npm run typecheck`通过；`npm test`485项、483通过、2项官方模块跳过、0失败。`test/rss.test.ts`验证7／14／30天及停用源、未知／未来时间，`test/rss-panel.test.ts`验证近期／全部列表及译文，`test/ui-interaction.test.ts`验证天数变更取消旧请求、迟到结果隔离与旧搜索覆盖，`test/home-render.test.ts`验证无小字与标题。`npm run build`同步生成样式并打包两端；Node `vm.Script`静态解析视觉真源5段脚本通过。

**遗留**：本轮仅验证源码、模拟React回调和构建，没有打开浏览器、安装desktop或重启真实宿主；实际profile视觉与运行行为未验收。RSS统计仅覆盖已缓存文章，已有容量和订阅刷新频率保持原策略。

### 2026-11-21 · 安装统一正文阅读版并重启

**背景**：加载首帧及正文结构修复已通过本机门禁，需要沿用此前授权更新真实desktop安装，保留首页及分组的既有调整。

**决策**：先备份旧插件、profile和RSS状态，确认旧桌面及宿主退出后通过官方CLI remove／offline add安装同版本本地包，再启动桌面；不修改订阅配置或批量重写真实正文缓存。

**证据**：`npm run typecheck && npm test && npm run build && node --import tsx docs/verify-rss-reading.mjs && npm pack --ignore-scripts --json`通过，481项测试、479通过、2项官方模块跳过，12组浏览器无摘要闪烁及页面横向溢出。两次构建SHA-256一致；包876307字节、六项白名单与文件一致性及指定敏感模式核查通过。官方remove／offline add与启动退出0，六项安装文件逐字节一致、bundle启用，新主35018／宿主35056监听53006、未认证HTTP401；RSS配置安装前后哈希相同。`npm run host:check`0阻断、1缺已接受基线待复核、退出2。真实HelloGitHub响应经当前提取器获得12个分类标题及40个项目标题链接，正文8455字符；没有修改真实缓存。最终构建及包哈希见当前状态。

**遗留**：真实profile视觉与正文RPC未直接验收；官方Markdown优先分支由组件测试确认，浏览器回归使用白名单降级渲染。备份保留在`/tmp/dsh-rss-format-before-install.tgz`，验证截图及JSON在`/tmp/dsh-rss-browser/`，均不进入npm包。

### 2026-11-21 · 修复阅读首帧并统一订阅正文结构

**背景**：用户反馈打开文章仍闪现黄色提示，抓取后的项目介绍失去标题／链接并被元信息拆成许多空段。根因是纯文本清理丢失语义，Readability也会删掉无语义短链接卡片。

**决策**：首帧和请求期间只显示中性骨架；RSS HTML、Atom XHTML和原文统一清理为安全阅读结构，保留纯文本兼容Agent，转安全Markdown优先复用已接线的宿主渲染，能力缺失才使用React白名单。抽取前按通用标题字形／编号与附近正文补标题语义、合并图标短元信息，不硬编码HelloGitHub模板。旧原文缓存缺结构时按需重提取，原生正文刷新后补结构，补齐不改已读游标。

**证据**：`test/ui-interaction.test.ts`修改前失败于加载时仍包含摘要；修改后首帧、失败重试及切换取消通过。`test/rss-content.test.ts`覆盖RSS HTML／Atom XHTML／纯文本、链接卡片、代码／表格／链接及危险属性清理；`test/rss.test.ts`实盘临时缓存删除bodyContent后重启并补齐结构，sequence不变。`npm run typecheck && npm test && npm run build`通过，481项测试、479通过、2项跳过。`node --import tsx docs/verify-rss-reading.mjs`验证1100／650／360px×中英文×明暗12组，正文white-space为normal、段距16px、页面无横向溢出、代码可横向滚动；JSON与WebP保留在`/tmp/dsh-rss-browser/`。连续构建客户端／服务端哈希相同，最终体积和安装证据在本轮安装记录。

**遗留**：浏览器RPC为模拟、官方Markdown优先分支由组件测试验证，未直接验收真实profile阅读画面；网站动态／登录内容及图片继续通过原文入口阅读。正文结构占用缓存预算，8MB总缓存上限保留。

### 2026-11-21 · 安装默认分组移动与文章原文阅读版

**背景**：用户明确要求安装并重启，需将本轮RSS分组位置与原文正文修改加载到桌面宿主；当前工作区同时保留已完成的首页五卡900px断点。

**决策**：重新验证并打包当前源码，先备份旧插件和profile配置，通过应用自带官方desktop CLI remove／offline add更新同版本安装，确认旧桌面退出后启动；不手改profile依赖或订阅数据。

**证据**：`npm run typecheck && npm test && npm run build && npm pack --ignore-scripts --json`通过，476项测试、474通过、2项跳过。包六项白名单与源码／构建产物一致，指定私钥头、本机用户路径、内部域名及令牌模式无命中；包872851字节，SHA-256 `b909974f44d44154e32137c674b42207d70d8e79eaaeeaee7ef7568a0976d05f`。官方remove／offline add与`open -a 'DeepSeek Harness'`退出0；六项安装文件逐字节一致，profile的`dsh.profile.bundles`含工作台。新主25881及宿主25923存在，监听59166，未认证HTTP401；RSS配置哈希安装前后一致。`npm run host:check`报告0阻断、1项没有已接受基线待复核，退出2。

**遗留**：安装与重启已完成；本轮不以进程启动或文件一致代替真实profile视觉和正文RPC验收。旧安装及配置备份保留在`/tmp/dsh-rss-reader-before-install.tgz`。

### 2026-11-21 · 安装五卡900px断点版并重启

**背景**：用户要求安装并重启，加载五卡在统计区域900px起保持一行的断点调整。

**决策**：重新执行三关并出包，核对当次六项白名单与指定敏感模式，备份desktop配置及旧插件后使用官方CLI remove／offline add刷新同版本安装；确认旧桌面主进程和宿主退出后启动应用，再复核安装一致与启用状态。

**证据**：`/tmp/dsh-breakpoint-install-{typecheck,tests,build}.log`记录三关通过，476项测试474通过、2跳过；`src/client/prototype.css`保留899px五卡独立查询。`node /tmp/dsh-workbase-install-verify.mjs --installed`安装后及重启后均确认六文件一致、bundle启用；包872823字节，SHA-256 `6d64226e49189936bf13cd736fdc9de886b93c6840fff42b8a6a34d07a0b1e4a`，备份`/tmp/dsh-breakpoint-before-install.tgz`。`/tmp/dsh-breakpoint-restart.log`记录旧主17617／宿主17699退出，新主22144／宿主22222及127.0.0.1:55842监听、HTTP401；`/tmp/dsh-breakpoint-install-host-check.log`记录0阻断、1项缺已接受基线待复核，退出2。

**遗留**：已验证安装文件、启用与宿主启动，尚未执行真实profile视觉验收；下方900px断点待安装状态已解除。

### 2026-11-21 · 默认分组参与排序并按需抓取文章正文

**背景**：默认分组被导航追加至末尾且拖拽、菜单与后端移动均排除空ID；截图的HelloGitHub第127期缓存`body`为空。实测`https://hellogithub.com/rss`只提供项目数量摘要，原文`https://hellogithub.com/periodical/volume/127`返回包含正文的静态HTML；原详情仅显示缓存，未调用任何原文抓取。

**决策**：保留空ID系统身份，以独立位置字段兼容旧配置并使默认分组参与拖拽和菜单排序；全部订阅始终置顶，系统组仍不可改名／删除。详情缺正文时显式调用`article.fetch`，复用已有安全传输及共享并发槽，采用Readability与linkedom提取而不自写HTML正则正文算法。两依赖仅打入服务端，客户端不新增依赖；官方HTTP服务无法提供现有DNS固定和逐跳地址策略，不作失败后无条件降级。缓存补齐不修改文章sequence，RSS内容未变时保留提取正文；失败保留摘要且可重试。

**证据**：`node --import tsx --test --test-name-pattern='默认分组初始置顶|文章详情按原文' test/rss.test.ts`修改前分别失败于缺位置字段及未知`article.fetch`；修改后持久排序、正文请求去重／清理／跨重启复用／刷新保留、HTTP503与私网拒绝回归通过。`test/ui-interaction.test.ts`覆盖默认组菜单／拖拽、正文失败重试／切换取消／迟到结果隔离。完整`npm test`476项、474通过、2项官方模块跳过；`npm run typecheck`通过。真实HelloGitHub原文响应247583字符，隔离RssManager以公开RSS及`article.fetch`读取第127期，161字符摘要补齐为7528字符纯文本正文，bodySource为original且sequence不变；没有修改真实订阅缓存。本机服务端构建产物可导入，连续两次构建服务端与客户端SHA-256分别一致；正文提取服务端相比上一轮1417239字节增加约858KB，客户端增加约2.3KB，最终体积以本轮构建输出为准。

**遗留**：本轮尚未安装或重启宿主，真实profile视觉和实际详情RPC未验收。正文仅支持静态可提取页面，不处理登录、验证码或纯客户端渲染；页面最多2 MiB／50000元素，正文最多50000字符，复用8 MiB缓存上限。工作区没有Git元数据，未提交或发布。

### 2026-11-21 · 五卡单行阈值调整为900px

**背景**：用户截图中五卡排列为3＋2，右下留空并挤压项目总览，确认在区域宽度900px起使用五列。

**决策**：五卡使用独立899px容器查询，不再参与1139px的三列规则；保留720px、420px的列数边界以及其他卡数现有规则，沿用字号、高度和12px间距。仅改样式真源，生成物由构建更新。

**证据**：`/tmp/dsh-five-breakpoint-{typecheck,tests,build-1,build-2}.log`记录类型检查、476项测试（474通过、2跳过）及两次构建成功；`diff -u /tmp/dsh-five-breakpoint-hash-1.txt /tmp/dsh-five-breakpoint-hash-2.txt`无差异。`src/client/prototype.css`的`workbase-stats`查询包含899px五卡、719px两列和419px单列，1139px选择器不再包含五卡；Node断言确认上述独立查询、括号配平、0宽度媒体查询及`:scope.c`保留。

**遗留**：未打包安装或重启；本轮验证为源码、生成CSS与本机构建，未执行浏览器或真实profile视觉验收。

### 2026-11-21 · 安装首页五卡默认版并重启

**背景**：用户要求安装并重启，加载已完成的默认五卡顺序与诊断隐藏改动。

**决策**：重新执行类型检查、全量测试和构建后出包，复核当次六项白名单及指定敏感模式，备份desktop配置与旧插件；沿用官方CLI remove／offline add更新同版本安装，再停止旧主进程、确认宿主退出并启动桌面端。

**证据**：`/tmp/dsh-five-install-{typecheck,tests,build}.log`记录三关通过，472项测试470通过、2跳过。`node /tmp/dsh-workbase-install-verify.mjs --installed`在安装及重启后确认六文件一致与bundle启用；包669918字节，SHA-256 `5bd031dd302662b2b3bd74d0684e6e34a01edc5ea4b438a52445d48ba6a8a2f2`，备份`/tmp/dsh-five-before-install.tgz`。`/tmp/dsh-five-restart.log`记录旧主9817／宿主9894退出、新主17617／宿主17699及127.0.0.1:51760监听、HTTP401。`/tmp/dsh-five-install-host-check.log`记录0阻断、1项缺已接受基线待复核，退出2。

**遗留**：已验证安装一致、启用和宿主启动，未读取或修改用户实际首页偏好，也未进行真实profile界面验收；下方五卡版待安装状态已解除。

### 2026-11-21 · 首页默认五卡并隐藏诊断

**背景**：用户确认首页显示运行中、待办、近期会话、技能与RSS，诊断和MCP默认隐藏，需使旧标准偏好同步生效。

**决策**：修改共享默认及原型恢复逻辑，在默认填充前识别旧标准顺序的四卡／六卡及目标五卡组合；自定义组合保留，新完整顺序作为升级后的边界，避免重新开启诊断后每次解析又被隐藏。完整七项顺序仍持久保存，保留现有拖拽、显隐设置和最多六项限制。

**证据**：`npm run typecheck`、`npm test`及连续两次`npm run build`通过，对应`/tmp/dsh-five-{typecheck,tests,build-1,build-2}.log`；472项测试470通过、2跳过，`diff -u /tmp/dsh-five-hash-1.txt /tmp/dsh-five-hash-2.txt`无差异。`node --import tsx /tmp/dsh-five-verify.mjs`核对原型5脚本／7JSON、8组正式与原型迁移一致、CSS括号配平、76个workbase容器查询、0个宽度媒体查询及温暖主题保留。正式渲染顺序及迁移断言见`test/home-render.test.ts`。

**遗留**：仅完成源码及本机构建，本轮未打包安装或重启；未进行浏览器或真实profile视觉验收。与旧默认完全相同的手动配置无法区分，按标准组合升级。

### 2026-11-21 · 安装推荐订阅与首页排序版并重启

**背景**：用户要求安装并重启，以加载此前完成的六项RSS及首页统计改动。

**决策**：重新执行三关后出包，核对当次白名单和指定敏感模式，备份desktop配置及旧插件；使用官方CLI remove／offline add刷新同版本缓存。停止旧桌面主进程并确认宿主退出，再启动应用，重启前后核对六文件一致与bundle启用。

**证据**：`/tmp/dsh-six-install-{typecheck,tests,build}.log`记录类型检查、470项测试（468通过、2跳过）及构建通过。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项安装文件一致、版本1.0.4、bundle启用；包669640字节，SHA-256 `bf3fa4f44d7d1d278d5d1d5cbe641b63f26c7ad60777040975d7d06b92603f78`，备份`/tmp/dsh-six-before-install.tgz`。`node /tmp/dsh-six-restart-check.mjs`及`/tmp/dsh-six-restart.json`确认旧主99557／宿主99624退出，新主9817／宿主9894及127.0.0.1:58476监听、HTTP401。`npm run host:check`输出0阻断、1项缺已接受基线待复核，退出2。

**遗留**：此次验证安装一致、启用与宿主启动，未执行真实profile视觉、拖拽或真实推荐端点抓取验收；下方上一轮待安装状态已解除。

### 2026-11-21 · 迁入推荐订阅并支持首页统计卡排序

**背景**：用户要求默认分组图标与新增／导入默认值、精简推荐名称及RSS卡小字，迁入参考项目的推荐数据，并支持首页卡片拖拽排序。

**决策**：复用原生拖拽、现有偏好事务和图标规格，不增加运行时依赖。新statOrder保存完整7项且校验无重复，旧偏好补默认值，隐藏卡不从顺序删除；整卡支持Alt＋方向键。默认分组固定文件夹并禁止折叠旋转，自定义分组保留箭头。参考目录保留17条原生地址及双语说明／元数据，空说明不编造；来源MIT版权并入LICENSE。新草稿默认系统分组，保留用户未完成选择与OPML内部分类，成功导入清空草稿。

**证据**：`npm run typecheck && npm test`为470项、468通过、2跳过。`test/home-render.test.ts`覆盖旧偏好、完整顺序、显隐及重复校验；`test/store.test.ts`覆盖持久化重载及失败；`test/ui-interaction.test.ts`覆盖拖拽、键盘、外部拖拽、拖后点击、忙态、推荐及新增／导入／编辑默认值；`test/rss.test.ts`覆盖17项目录和实际刷新前后摘要，`test/rss-panel.test.ts`覆盖图标及中英文摘要。连续两次`npm run build`后`shasum -a 256 lib/client.js dist/index.js src/client/prototype.css src/client/prototype-icons.ts`一致。以esbuild转译参考catalog逐字段比较推荐及英文说明，原型JSON目录相同；node:vm检查5脚本，JSON.parse检查7段数据，生成CSS括号配平、76个workbase容器查询、0宽度媒体查询且保留`:scope.c`。客户端1520703字节（1520486字符），服务端1416348字节，当前状态记录当次哈希。

**遗留**：未安装重启，桌面仍加载此前构建；未做浏览器拖拽、触屏或真实profile视觉验收。目录移植不等于17个公网端点逐一抓取可用性验收。

### 2026-11-21 · 安装分组整行点击版并重启

**背景**：用户要求安装并重启，桌面尚未加载扩大分组点击区域、移除订阅双击改名的最新构建。

**决策**：重新执行类型检查、全量测试及构建，打包后核对白名单和包与工作区一致；备份desktop配置及插件，通过官方CLI remove／offline add重装同版本1.0.4。确认旧主进程和宿主退出后再启动应用，重启前后核对安装文件及bundle启用。不改版本，不发布。

**证据**：`/tmp/dsh-rss-row-install-{typecheck,tests,build}.log`记录三关通过，463项测试中461通过、2跳过。`node /tmp/dsh-workbase-install-verify.mjs --installed`核对六项文件一致及启用状态，客户端SHA-256 `745a1b250d5cfeffe06cb1a93a1cd5f040a320bb7168abcc7db7b1a99df31b7d`；包665275字节，SHA-256 `13ae95bb1e3d6025f68dee42a4b6b9842689834a3a61227c79f9ea18ae0f4e71`，白名单及指定敏感模式检查通过。备份`/tmp/dsh-rss-row-before-install.tgz`。`/tmp/dsh-rss-row-restart.json`确认旧主95280／宿主95332退出，新主99557／宿主99624及127.0.0.1:62636监听，HTTP401。`/tmp/dsh-rss-row-install-host.log`为0阻断、1缺已接受基线待复核、退出2。

**遗留**：本次验证安装、启用、进程替换及宿主监听，未做真实profile界面、触屏或真实订阅操作验收；下方上一轮待安装状态已解除。

### 2026-11-21 · 扩大分组点击区域并移除订阅双击改名

**背景**：用户要求扩大分组展开／折叠点击区域，并移除订阅名称双击重命名。

**决策**：沿用现有导航列宽、行高及本地即时折叠／后台串行保存，分组行处理箭头、数量和空白点击；名称按钮保持键盘语义，行事件排除按钮、菜单及输入以避免冒泡重复切换和误触，编辑及拖拽期间不折叠。订阅仅移除双击入口和悬停提示，F2及菜单编辑保持。原型对应行委托与dblclick监听同步修改，UI第0节、PRD及rss-design同步当前规则。

**证据**：`test/ui-interaction.test.ts`整行点击及订阅双击移除两项改前失败，改后含`test/rss-panel.test.ts`共50项定向通过。`npm run typecheck`、`npm test`通过，463项中461通过、2项官方模块跳过，日志`/tmp/dsh-rss-row-{typecheck,tests}.log`。`node /tmp/dsh-rss-row-check.mjs`连续两次构建四产物SHA-256一致，原型5脚本／7JSON可解析、CSS括号配平、宽度型媒体查询0、workbase容器查询76且保留温暖主题；核对分组指针样式、独立控件排除及无订阅dblclick监听。客户端1510707字符，SHA-256 `745a1b250d5cfeffe06cb1a93a1cd5f040a320bb7168abcc7db7b1a99df31b7d`，服务端仍为`7ab1993d8e1c1bafabd816c9602faa9fb280a0c61ca15704ea1e8caa3b6bd049`；数据`/tmp/dsh-rss-row-check.json`，构建日志`/tmp/dsh-rss-row-build-{1,2}.log`。

**遗留**：本轮只完成源码、原型、文档及构建，未安装或重启，桌面仍为上一轮订阅双击改名版。静态与事件回调验证不替代浏览器、触屏和真实profile界面验收；无新增运行时依赖，未改版本或发布。

### 2026-11-21 · 安装订阅双击改名版并重启

**背景**：用户要求安装并重启，桌面尚未加载分组双击改名移除、订阅名称双击原位改名的最新构建。

**决策**：重新执行类型检查、全量测试及构建后打包，核对白名单与包内容；备份desktop插件及配置，通过官方CLI remove／offline add重装同版本1.0.4，退出旧主进程后重新启动桌面应用。不改版本，不发布。

**证据**：`/tmp/dsh-rss-rename-install-{typecheck,tests,build}.log`记录三关通过，462项测试中460通过、2跳过；`node /tmp/dsh-workbase-install-verify.mjs --installed`在重启前后核对六项文件与工作区一致且bundle启用，客户端SHA-256 `f435c85dd068992ca72ab519401a7863fddce286611d68ba5026529fe19dab42`。包665293字节，SHA-256 `d13a310ddacf79c550db2cfeca26f9fb4ccbec6bf208af7b2ec2cc78a7cae142`，白名单及指定敏感模式检查通过；备份`/tmp/dsh-rss-rename-before-install.tgz`。`/tmp/dsh-rss-rename-restart.json`确认旧主87342／宿主87406退出，新主95280／宿主95332及127.0.0.1:57949监听，HTTP401。`/tmp/dsh-rss-rename-install-host.log`为0阻断、1待复核、退出2，缺少已接受宿主基线。

**遗留**：本次验证安装文件、启用状态、进程替换及宿主监听，未做真实profile界面、触屏或真实订阅操作验收；下方上一轮待安装状态已解除。

### 2026-11-21 · RSS双击改名改为订阅名称

**背景**：用户要求移除分组双击改名，把双击用于订阅名称，并让分组点击始终按当前状态展开或折叠，同时筛选文章。

**决策**：移除分组dblclick及第二次click过滤，每次名称点击立即筛选并取反collapsed，沿用后台串行保存。自定义分组通过F2／菜单改名。订阅独立原位草稿捕获编辑时revision，保存只写名称，校验1–80字符、保护输入法、去重Enter与失焦，失败保留草稿；复用分组紧凑输入，编辑期间禁止拖拽。原型来源筛选改为保留导航节点，否则第一次单击重绘会吞掉原生dblclick；演示改名仍只保存localStorage。

**证据**：`test/ui-interaction.test.ts`新增三个订阅改名测试并改写分组事件测试，改前4项失败，改后定向49项通过；最终`npm run typecheck`、`npm test`通过，462项中460通过、2项官方模块跳过。连续两次`npm run build`四产物SHA-256一致；客户端1510756字符，比上一轮增加2742，SHA-256 `f435c85dd068992ca72ab519401a7863fddce286611d68ba5026529fe19dab42`，服务端仍为`7ab1993d8e1c1bafabd816c9602faa9fb280a0c61ca15704ea1e8caa3b6bd049`。`node /tmp/dsh-rss-rename-build-check.mjs`核对原型5脚本／7JSON语法、生成CSS括号配平、宽度型媒体查询0、workbase容器查询76及温暖主题保留，并确认订阅编辑位于第2列、40px行与窄面板草稿规则未被后续样式覆盖；数据`/tmp/dsh-rss-rename-final-check.json`，日志`/tmp/dsh-rss-rename-final-{typecheck,tests,build-1,build-2}.log`。静态样式断言不代替实际几何验收。

**遗留**：本轮未安装或重启，桌面仍加载上一轮即时折叠版；按既有原型验收方式只做静态与事件回调验证，未做浏览器、真实profile或触屏界面验收。未改版本，未发布，无新增运行时依赖。

### 2026-11-21 · 安装即时筛选折叠版并重启

**背景**：用户要求安装并重启，桌面尚未加载取消350ms前台等待、本地立即筛选及折叠的最新构建。

**决策**：重新执行类型检查、全量测试与构建，再打包并核对白名单、包与工作区逐文件一致及指定敏感模式；备份当前插件与desktop配置后通过官方CLI remove／offline add重装同版本1.0.4，再重启桌面宿主。不改版本或发布。

**证据**：`/tmp/dsh-rss-immediate-install-checks.log`记录类型检查、459项测试（457通过、2官方模块跳过）及构建通过。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项文件一致、bundle启用，客户端SHA-256为`eb18e2d69a6de641d227060d11953f705b36cfc508407c67eec7cf941674be38`。官方CLI日志为`/tmp/dsh-rss-immediate-install-{remove,add,installed}.log`；`/tmp/dsh-rss-immediate-restart.json`确认旧80187／80241退出，新87342／87406运行、127.0.0.1:63178返回401。`npm run host:check`无阻断、1项缺已接受基线待复核，结果见`/tmp/dsh-rss-immediate-install-host.log`及`docs/ui/verification/host/report.md`。旧安装备份为`/tmp/dsh-rss-immediate-before-install.tgz`。

**遗留**：确认安装与进程／HTTP服务就绪，真实profile界面及触屏未验收；即时交互与并发保存依据组件事件回归测试，原型只做静态检查。缺已接受基线的待复核项与此前相同。

### 2026-11-21 · RSS取消前台等待并后台保存折叠

**背景**：用户指出分组单击延迟影响使用体验，确认采用第一次点击立即筛选／折叠、双击第二次点击不重复切换再改名的方案。旧实现先等350ms，折叠还要等待后台保存及快照读取。

**决策**：移除名称单击定时器；正式折叠增加本地覆盖状态，后台按组串行发送最新意图，不使用通用写入锁或重复成功Toast。较旧成功／失败不覆盖新意图，最终失败恢复最后成功值并提示。完成时只补折叠字段、丢弃保存前的迟到读取，再后台补读其他并发字段，避免丢弃读取后漏掉改名。原型立即修改局部DOM与演示状态，下一任务保存localStorage；整份演示数据被其他操作成功保存时同时确认待保存折叠值，失败仅回滚受影响组。保持其他区域不折叠、固定默认组、键盘入口及失焦保存时目标改名请求。

**证据**：`test/ui-interaction.test.ts`验证单击无定时器、双击一次折叠、后台未响应时先更新本地、同组串行最新值、失败恢复最后成功值、旧失败不打断新意图、多组乱序响应、迟到读取及后台补读并发改名。旧实现即时反馈用例失败；补读用例在未补读时再次失败，修后46项定向测试通过。`npm run typecheck`、`npm test`（459项，457通过、2官方模块跳过）及`npm run build`通过，日志为`/tmp/dsh-rss-immediate-{typecheck,target,tests,build}.log`，客户端1508014字符。原型5脚本／7JSON语法可解析，已无名称等待定时器及取消回调残留。连续两次构建四产物哈希一致（`/tmp/dsh-rss-immediate-hashes.json`），客户端SHA-256为`eb18e2d69a6de641d227060d11953f705b36cfc508407c67eec7cf941674be38`；CSS括号2082对、宽度媒体查询0、外层workbase查询56、温暖主题保留。

**遗留**：本轮未安装重启，桌面仍为前一350ms等待版；按用户指定prototype-craft技能只做静态原型检查，未打开浏览器，不引用此前浏览器夹具作为即时版本验收。真实profile、触屏及视觉未验收。后台保存继续至队列最新值，卸载后不更新界面或提示。

### 2026-11-21 · 安装名称单击折叠版并重启

**背景**：用户要求安装并重启，桌面此前仍为默认分组命名版，尚未加载名称单击筛选与折叠、双击只改名的最新交互。

**决策**：重新执行类型检查、全量测试和构建，再`npm pack --pack-destination /tmp --json`；核对白名单、包与工作区逐文件一致及指定敏感模式。使用官方desktop CLI remove／offline add消除同版本安装缓存，备份旧插件与profile配置后重启桌面，不改版本或发布。

**证据**：456项测试（454通过、2官方模块跳过）、类型检查及构建通过。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六项文件一致、bundle启用，客户端SHA-256为`cb9249a53beea6f14a6be7272b421c6522a53fabd00e5045e4ac6cb25acde38a`。官方CLI日志为`/tmp/dsh-rss-name-install-{remove,add,installed}.log`；`/tmp/dsh-rss-name-restart.json`确认旧70084／70116退出、新80187／80241运行，127.0.0.1:53525返回401。`npm run host:check`无阻断、1项缺已接受基线待复核，完整结果为`/tmp/dsh-rss-name-install-host.log`及`docs/ui/verification/host/report.md`。旧安装备份为`/tmp/dsh-rss-name-before-install.tgz`。

**遗留**：宿主静态检查不替代真实profile界面验收；本轮确认安装与进程／HTTP服务就绪，交互依据安装前正式React浏览器夹具。缺已接受基线的待复核项与此前相同。

### 2026-11-21 · RSS名称单击筛选折叠与双击改名隔离

**背景**：用户确认名称单击筛选并折叠、双击改名，其他区域不触发折叠；原组件名称和数量共用筛选按钮，箭头单独折叠，原生双击前会先执行两次单击。

**决策**：正式及原型拆分名称按钮与数量，保留整行视觉反馈和列对齐，箭头改为不可交互状态指示。鼠标单击等待350ms，双击先取消单击再编辑；键盘Enter／Space立即激活，左右键仅设置折叠且同状态不重复保存。待执行单击使用最新快照，失焦、拖拽、编辑、删除及卸载取消；既有失焦异步保存的目标编辑请求继续保留。默认分组可折叠不可改名，全部订阅与移动Picker保留筛选。

**证据**：新增`test/ui-interaction.test.ts`名称事件回归，旧实现因立即筛选失败，修后定向53项通过；`npm run typecheck`、`npm test`及`npm run build`退出0，全量456项（454通过、2官方模块跳过）。`node /tmp/dsh-rss-name-browser.mjs`真实React夹具验证延后筛选／折叠、再次展开、箭头／数量／空白、双击只改名、改名保存及菜单、左右键与默认分组，通过且页面错误0；日志为`/tmp/dsh-rss-name-{browser,tests,typecheck,build}.log`。最终连续两次构建四产物哈希一致（`/tmp/dsh-rss-name-hashes.json`），客户端1507202字符；原型5脚本与7JSON可解析，CSS括号2082对、宽度媒体查询0、外层workbase查询56、温暖主题保留。

**遗留**：未安装或重启本轮构建，桌面仍为前一默认分组命名版；真实profile与触屏交互未验收。350ms为本地双击判定窗口，窗口内的第二次点击可取消待执行动作。

### 2026-11-21 · 安装默认分组命名版并重启桌面

**背景**：用户明确要求安装并重启，正式客户端新增「默认分组」固定名称，当前桌面仍运行前轮构建。

**决策**：按当前源码重新检查、构建和打包；备份现有插件及profile配置，通过应用自带官方CLI remove／offline add刷新同版本缓存。安装一致后SIGTERM退出旧桌面主进程，再通过`open -a`启动桌面，不通过普通系统dsh修改受管desktop profile。

**证据**：`/tmp/dsh-rss-install-{typecheck,tests,build,package-check,remove,add,installed-check,host-check}.log`记录完整输出；454项测试452通过、2跳过，6项白名单及安装文件核对通过，bundle启用。旧62419／62525已退出，新70084／70116启动；`lsof -nP -a -p 70116 -iTCP -sTCP:LISTEN`显示55295，`curl --max-time 10 http://127.0.0.1:55295/`返回401。host:check报告0阻断及缺少已接受基线1项待复核，退出2。

**遗留**：未验收真实profile界面与浏览器视觉；折叠优化仅在HTML原型，未接入正式客户端。安装前备份为`/tmp/dsh-rss-default-before-install.tgz`，此次没有发布npm或调整版本号。

### 2026-11-21 · 默认分组固定命名与局部折叠原型

**背景**：固定系统分组原称「未分组」，容易被理解为可操作的自定义分组；用户要求改为「默认分组」且不允许改名，并使用rapid-prototype-craft优化展开折叠。

**决策**：保留正式空ID和原型旧分类键，只更新显示与保留名称校验，兼容新旧OPML系统名称。原型沿用现有导航列和主题，折叠保存成功后仅更新目标子列表hidden及箭头aria，不重绘阅读区；左右方向键设置明确状态，同状态不保存，空组保留列占位但不输出箭头。空组原位改名对应箭头更新增加空值保护。

**证据**：`npm run typecheck`、`npm test`及两次`npm run build`通过；454项测试452通过、2跳过。`test/rss.test.ts`核对固定组改名拒绝、保留名称及新旧OPML导入同一空ID，`test/rss-panel.test.ts`核对默认名称与无改名菜单。`/tmp/dsh-rss-default-hash-{1,2}.log`四产物SHA-256相同；`node /tmp/dsh-seven-syntax.mjs`核对5脚本／7JSON、76处容器查询、CSS括号配平、0宽度media及温暖主题保留。

**遗留**：本轮折叠优化仅原型，未接入正式客户端；未打开浏览器、未启动预览服务，未做交互／视觉验收，也未安装或重启宿主。正式改名产物已构建，无新增运行时依赖。

### 2026-11-21 · 保留RSS双击编辑请求并统一导航行背景

**背景**：用户指出双击分组无法改名，箭头及更多按钮与名称区域割裂。正式组件中普通双击可编辑，但旧分组失焦保存时双击另一分组被`editGroup`的旧草稿守卫丢弃；导航选中与悬停背景仅绘制在名称按钮上。

**决策**：在原保存流程记录待编辑分组，成功后进入目标输入；校验或保存失败清除待切换请求并保留原草稿，不重复提交。背景转移到导航整行，名称及独立图标按钮透明，保留36px点击区域、列宽、折叠和菜单功能；同步视觉真源与原型选中状态更新，不手改生成CSS。

**证据**：`node /tmp/dsh-rss-nav-verify.mjs`修前在600ms模拟RPC期间切换编辑超时，修后通过；四组紫色／温暖明暗主题整行背景非透明，名称、箭头、更多背景及更多边框为透明，箭头颜色等于行选中色，菜单重命名与折叠通过。`test/ui-interaction.test.ts`覆盖异步保存成功／失败及单次提交，`test/rss-panel.test.ts`覆盖行选中状态。`npm run typecheck`、`npm test`453项（451通过、2跳过）及两次构建通过，四产物哈希对比相同。日志`/tmp/dsh-rss-nav-{red,focused,browser,typecheck,tests,build,build-repeat}.log`。

**遗留**：浏览器使用正式React组件和模拟API；未直接验证真实profile窗口。本轮未执行安装或重启，工作区同时有其他任务操作桌面安装，避免重复替换其安装流程。最终只读核对桌面已安装`lib/client.js`与工作区SHA-256均为`56b4e2d7073cd231364f26fe6cdc758787c52bd75906c81ce3fa0d4a29d4645a`，安装文件已包含本轮修复；不能据此确认当前窗口已重载。未提交、发布或改版本号。

### 2026-11-21 · 修复MCP凭据重载并统一操作失败Toast

**背景**：用户截图同时显示「MCP配置读取失败，原文件未改写」、加载占位及市场读取错误；要求近期功能继续使用Toast。只读检查真实JSON、配置和来源均有效，元数据credentialRefs唯一失败，已保存HEADER后缀含H／R而读取正则只接受A–F；OAuth提取存在同一错误。

**决策**：沿用生成器原格式，统一引用校验而不迁移记录或凭据，保留WB_MCP前缀和归属检查。操作失败Toast保留草稿和原值，成功后刷新失败明确完成范围，不自动重试写入。读取失败作为持久状态单独保存，同一轮询错误仅首次Toast，停止加载占位及市场请求，恢复读取后清除异常；字段和条目异常仍保留。

**证据**：`node --import tsx --test --test-name-pattern='保存请求头' test/mcp.test.ts`修前复现同一读取失败；修后`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`451项全部通过。`npm run typecheck`、两次`npm run build`及四产物SHA-256对比通过，`node /tmp/dsh-seven-syntax.mjs`5脚本／7JSON／76容器查询、宽度media为0、括号配平、温暖主题保留。真实配置仅复制到隔离目录读取，1连接／1来源，原文件与副本字节均不变。`node docs/ui/verification/mcp-toast/verify.mjs`1100／443px覆盖重复轮询不重复Toast、读取恢复及市场加载、来源与技能保存失败Toast和草稿保留，0页面错误。

**遗留**：本条浏览器使用正式React组件和模拟API，未验证真实profile窗口、外部服务连通与完整OAuth授权。首次官方add复用旧缓存，经remove／add后安装初版修复；期间检测工作区并行RSS变更，保留并重新执行453项全量测试、类型检查、两次一致构建、浏览器回归及打包安装，最终六项文件一致且重启成功，安装结果见当前状态。核对失败时避免断言展开整份大Buffer，包与安装改用逐文件SHA-256比较；回滚包`/tmp/dsh-mcp-toast-before-install.tgz`仅保存原插件六项文件。

### 2026-11-21 · MCP来源提交固定底部并分区市场表单

**背景**：用户截图指出来源表单下小字与顶部说明重复，提交按钮混在正文中；市场完整介绍采用居中阅读宽度且紧贴主页链接及表单，配置字段层次不清晰。

**决策**：保留来源顶部摘要，移除重复说明，通过原生form关联将提交放到弹窗footer；来源列表与表单间隔24px。市场介绍复用现有左对齐样式与身份区，主页同排；基本设置、连接配置分别使用现有两列表单，高级设置复用details／summary默认折叠，JSON错误展开，不改变字段数据与提交契约。手动创建／编辑保留原表单顺序，真源、词典、UI规范及PRD同步。

**证据**：调整既有来源提交与说明断言，`/tmp/dsh-mcp-layout-red.log`确认原实现失败；修改后`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`448通过、0跳过，类型检查通过。两次构建客户端SHA-256均为`e7d31cb7bf7a1f07b21990c728e708b08ee1fe02ea64fe812099d7df1f7b6238`。`node /tmp/dsh-mcp-layout-verify.mjs`在正式暗色主题1100×950／443×774／1100×500验证固定footer、正文同左缘、24px间距、窄屏单列、无横向溢出、Enter提交与成功清空、折叠请求头保存及JSON错误展开；双请求头凭据映射通过且0页面错误，结果在`docs/ui/verification/mcp-layout/results.json`。包六文件与工作区一致，指定敏感模式零命中。

**遗留**：本轮授权允许安装重启，但沙箱拦截官方CLI写入desktop profile的package.json.lock；只读核对依赖、bundle及旧客户端均保留，停止受限安装并恢复桌面运行，主48603／宿主48634、127.0.0.1:57079。需要开放该profile写权限后完成更新。本次视觉验收使用真实组件与隔离响应，不代表真实用户profile和外部服务已验收；未操作用户连接或凭据。

### 2026-11-21 · 中文技能名称与扩展详情统一

**背景**：用户要求内置社区连接器、技能说明及市场正文布局、首次红字、中文名称、来源辅助文字与MCP详情一致；旧创建规则只接收小写调用名，市场详情又把文档显示名替换成ASCII调用名。

**决策**：名称只保留安全目录及资源约束，显示／文件原名和宿主调用名分开；ASCII调用保持历史规则，Unicode生成稳定短哈希标识，经官方注册表接入。社区同地址来源复用ID与开关，固定内置名称与地址，仅允许启停。说明使用独立左对齐样式，避免改变RSS文章阅读；来源小字与MCP状态复用待办／技能摘要，市场正文填满弹窗剩余高度、矮屏滚动。

**证据**：`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`448通过、0跳过；`npm run typecheck`通过，连续`npm run build`四产物哈希一致。`node /tmp/dsh-seven-verify.mjs`输出`docs/ui/verification/seven/results.json`：1100×950正文468px，443×774单列160px，1100×500可滚动；两个来源均12px／20px、摘要16px／24px，列表上边框0px，技能／MCP说明与标题同左缘，0页面错误。`node /tmp/dsh-seven-syntax.mjs`5段脚本、7份JSON及CSS不变量通过；`node /tmp/dsh-workbase-install-verify.mjs`当次六文件白名单及敏感模式0命中。`npm run host:check`2项阻断仅为安装与工作区两份产物不同，另1项缺基线；只读PID核对旧24044／24086仍在。

**遗留**：自动审批拒绝SIGTERM终止桌面主24044，理由为本轮未明确授权中断当前会话重启；未执行移除／安装／重启，没有绕过。待用户明确允许更新插件并重启后走应用自带官方CLI。本次浏览器使用真实React组件和响应替身；中文官方调用与启停由独立SkillRegistry验证，未操作用户技能或连接。外部MCP服务握手、真实账号授权及用户profile视觉未验收。

### 2026-11-21 · 市场连接器添加页对齐目录字段

**背景**：用户提供社区目录并要求添加UI对齐其字段，同时市场卡片添加只显示内容区域。现有解析仅保留摘要和通用认证，丢失credentialFields／credentialBindings，stdio密钥及HTTP双凭据无法从添加页填写。

**决策**：增加候选可选metadata，不改变持久配置schema；按目录显示完整介绍及具名凭据，显式env／header绑定在提交前映射，复用官方凭据保存合同。市场添加单栏，手动添加／导入保留导航；绑定字段不重复显示在JSON，双请求头不额外显示通用密钥。目录介绍原文保留，不用历史probe声明证明当前建连；模板、OAuth共享流程及URL限制不扩展。

**证据**：新增test/market两项先因metadata缺失失败，test/ui-interaction单栏项先因侧栏存在失败，记录在`/tmp/dsh-mcp-metadata-red.log`与`/tmp/dsh-mcp-add-red.log`；完成后`npm run typecheck`、`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`443项通过、0跳过，日志`/tmp/dsh-mcp-align-{typecheck,tests}.log`。连续两次`npm run build`四项哈希一致，`/tmp/dsh-mcp-align-hashes-{1,2}.txt`。浏览器夹具`/tmp/dsh-mcp-toolbar-browser.tsx`使用真实目录解析结果`/tmp/dsh-mcp-connector-candidates.json`；443px面板正文441／441无横向溢出，1100px面板两列各465px，高德空Key聚焦integration-mcp-credential-apiKey且0提交，填写后映射AMAP_MAPS_API_KEY；亿欧两个输入分别映射X-Client-Id／X-Client-Secret，未提交credentialValues。包审计和安装六文件相符见`/tmp/dsh-mcp-align-installed.log`；宿主检查`/tmp/dsh-mcp-align-host-check.log`为0阻断、1缺基线。

**遗留**：真实MCP账号、外部握手及OAuth未验收，stdio参数模板仍需手工补充。桌面安装使用应用自带官方CLI；普通系统dsh报受管profile限制后，读取实际官方desktop-host/lib/cli.js确认正式入口再安装，没有改写宿主限制或自行替换安装文件。

### 2026-11-21 · MCP来源添加字段留在当前弹窗

**背景**：用户反馈添加MCP数据来源应直接在市场来源弹窗显示字段，不再跳转独立添加页。

**决策**：来源详情顶部常显名称／目录地址及提交按钮，下方保留来源列表；复用FormField、integration-form-grid和表单内dialog-footer动作样式，不增加尺寸或运行依赖。删除source详情分支，sourceSave成功只清空字段，不切换详情；失败保留输入。移除确认改用独立sourceId查找条目，避免原sourceDraft复用把添加表单变成已有来源编辑。原型共用表单提交路径，成功原位重绘，开关及移除返回保留来源表单草稿。

**证据**：修改交互用例后首次因来源详情没有表单失败，`/tmp/dsh-mcp-inline-red.log`；完成后`npm run typecheck`、`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`439项全过、0跳过，`/tmp/dsh-mcp-inline-tests.log`。两次`npm run build`四产物SHA相同，`/tmp/dsh-mcp-inline-hashes-{1,2}.txt`；5段直接脚本和7份JSON语法通过，`/tmp/dsh-mcp-inline-syntax.log`。443px浏览器真实组件夹具确认弹窗标题始终为市场来源，失败保留内联新增输入及2项来源，成功清空两字段且新增为3项，空表单按钮禁用、无横向溢出；原型同页添加成功并清空。当次安装包和六项安装一致核验见`/tmp/dsh-mcp-inline-{package-check,installed-final}.log`；官方CLI重装并启动14121／14199，55370端口监听。

**遗留**：真实组件使用网络替身，未直接验收真实宿主视觉或远端可用性；host:check为0阻断、1缺已接受基线待复核、退出2。未修改用户实际来源、提交或发布。

### 2026-11-21 · MCP市场集中来源详情并补齐刷新

**背景**：用户要求移除MCP市场来源菜单，在市场增加与技能市场一致的数据源与刷新按钮，并明确数据源详情保留添加能力。

**决策**：市场工具栏共用outlined settings／refresh图标及紧凑搜索；来源管理迁入单栏详情且展示全部配置，保留原sourceSave／sourceToggle／sourceRemove与原位改名，不改变服务端来源契约。添加及移除返回来源详情，再返回保留市场列表；失败保留输入和原启停值。旧marketSources记忆映射catalog，方向键改为两项导航；刷新通过请求版本触发并在effect清理中取消旧请求。原型按钮实测43px宽，补齐共用icon-btn规则，使技能和MCP均36px。

**证据**：新增交互用例实现前因第三个市场来源页签失败，`/tmp/dsh-mcp-toolbar-red.log`；完成后`npm run typecheck`及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`439项全过、0跳过，`/tmp/dsh-mcp-toolbar-tests-final.log`。连续两次`npm run build`四产物SHA相同，`/tmp/dsh-mcp-toolbar-hashes-{3,4}.txt`；5段直接脚本及7份JSON语法通过，`/tmp/dsh-mcp-toolbar-syntax.log`。443px真实组件夹具`/tmp/dsh-mcp-toolbar-browser.tsx`验证按钮36×36、详情无footer、保存失败保留新目录输入、重试后来源列表3项、即时开关持久化与一次刷新请求；正式原型新增来源可返回详情再返回市场。官方CLI移除／离线添加、当次六项包与安装一致性及指定敏感模式通过，`/tmp/dsh-mcp-toolbar-{package-check,installed-final}.log`；重启5376／5440、61557端口GET401。

**遗留**：浏览器使用真实组件与网络替身，原型仅保存浏览器示例；不代表真实宿主视觉或第三方目录可用性验收。host:check为0阻断、1缺已接受基线待复核；未新增依赖，未改变用户实际来源开关、添加真实数据源、提交或发布。

### 2026-11-21 · 技能市场固定两家来源并精简入口

**背景**：用户要求移除自定义数据源功能，默认配置SkillHub和ClawHub、默认开启SkillHub，并优化工具栏入口。

**决策**：入口使用共用36px outlined settings图标，单栏详情只提供两家开关，取消名称／URL字段、删除和footer。首次前者开／后者关，已有官方来源保留id及enabled；初始化仅在内存补齐，不自动写盘。历史自定义配置保持原存储数据，通过统一白名单退出市场显示、请求与安装，旧save／remove明确拒绝；不清理已安装技能，开关继续经过既有授权与官方配置写入。

**证据**：`npx tsx --test test/market-defaults.test.ts`在实现前因缺省列表及旧来源展示失败；完成后`npm run typecheck`、`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`437项全过、0跳过，`/tmp/dsh-fixed-market-all-tests.log`；两次`npm run build`四产物哈希相同，`/tmp/dsh-fixed-market-hash{1,2}.txt`，生成CSS／图标不变。5段直接原型脚本和7份JSON语法通过。443px浏览器真实组件夹具测得两按钮36×36、无横向溢出；详情两个switch、0文本输入、0footer，开关保存后返回列表保留24张卡片。`npm pack --json --pack-destination /tmp`与`node /tmp/dsh-workbase-install-verify.mjs --installed`核对当次六项白名单、逐文件一致及指定敏感模式通过；官方CLI重装，98515／98557启动，56173端口GET401；真实state.json重启前后哈希相同、revision22及两家开关保留。

**遗留**：浏览器使用真实组件与网络替身，不代表真实宿主页面或远端接口可用性已验收；host:check仍为0阻断、1缺已接受基线、退出2。复核时既有目录缓存用例一次出现26次指令读取，失败全量日志保存在`/tmp/dsh-fixed-market-scan-flake.log`；隔离运行及全量重跑均通过，根因未定位，本次不修改目录缓存。额外词典整理的重装被沙箱EACCES拒绝创建package.json.lock，已收回该无关整理；最终构建及包的六项文件重新核对与运行中功能版完全一致，证据`/tmp/dsh-fixed-market-installed-final.log`，无需再安装或重启。未提交或发布。

### 2026-11-21 · 技能市场按滚动续页

**背景**：用户询问是否能滚动加载及默认页数。此前ClawHub榜单一次最多预读5页10项，SkillHub只读首页24项，前端没有续页入口。

**决策**：改为每源首批一页，ClawHub游标与SkillHub页码分别保留内存进度，以查询和来源签名绑定页令牌；每批读完且未取消才发布，失败不丢旧条目或进度。前端距底部240px续页、同步锁防重复、首屏不足一屏补齐；失败复用原按钮样式提供重试，无额外常驻说明。不假定skills.sh或ClawHub关键词接口有分页，不执行市场技能、不扩大安装权限。

**证据**：`npx tsx --test test/market.test.ts`首次新分页测试缺marketPage，ClawHub首批请求数为2而非1；修改后`npm run typecheck`及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`435通过。`npx tsx /tmp/dsh-scroll-live.mts`验证SkillHub榜单及react两页各24／48唯一项，ClawHub两页各10／20唯一项。浏览器`/tmp/dsh-scroll-browser-server.mjs`渲染真实SkillsPanel，观察初始24、失败仍24且出现重试；真实点击重试后48、scrollTop1780保留，再滚动72项且72唯一，搜索react回到24项。首次全量回归指出btn不存在于原型，改用已有integration-record-actions按钮后全绿。最终构建哈希、大小、安装六文件及运行端口见当前状态。

**遗留**：浏览器验证使用隔离接口替身，真实市场另做独立接口验证，未将两者表述为真实宿主滚动验收。host:check仍缺已接受基线，0阻断／1待复核；未做像素回归或真实技能安装／Agent调用。没有提交、发布或改版本。

### 2026-11-21 · 接入SkillHub并恢复市场即时搜索

**背景**：用户要求添加SkillHub评分页面，并反馈技能市场搜索不能用。实际SkillHub前端调用api.skillhub.cn/api/skills，使用keyword、sortBy、order及namespace／version文件下载。SkillsPanel以row.catalog || matches(row)跳过全部远端目录筛选，输入时旧列表不变化；实际ClawHub react返回100项，其中18项来自skills.sh，原解析把它们误当ClawHub下载。

**决策**：接入固定官方SkillHub目录和下载服务，保留评分排序、中文说明及命名空间身份；正文预览固定版本，缺版本时先查真实详情，安装完整ZIP并复核原正文。市场所有卡片共用名称／说明即时筛选，同时保留远端搜索，空列表等待复用已有空状态，不新增密度或常驻说明。ClawHub混合结果只接入已确认的clawhub与skills-sh格式，未知来源不伪装可安装。通过真实桌面表单添加用户指定源，不离线改写真实state.json或绕过官方fs。

**证据**：test/market的评分页面回归先未规范化URL，业务错误先被误当上传JSON，混合目录先得到clawhub而非skillsh；test/ui-interaction即时搜索先留下两项而非React单项。修复后npm run typecheck及DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test全部432通过。npx tsx /tmp/dsh-skillhub-live.mts复核真实目录、搜索和完整73文件ZIP／正文一致；浏览器加载/tmp/dsh-skillhub-browser-server.mjs的真实组件，验证全角React及切换Python立即筛选、等待文案、清空恢复与取消旧请求。官方重装六文件一致，桌面保存Toast及revision21配置复核通过；真实市场搜索react出现匹配技能。桌面type_text首次URL值异常且重输无变化，按实际AX观察改用set_value后确认完整URL与保存成功，不依据动作返回值认定输入完成。两次build哈希一致，确切大小、哈希与日志见当前状态。

**遗留**：正文及ZIP只下载验证，未安装或执行第三方技能。现有宿主技能安装目录事务限制保留，市场接入不放宽授权。桌面语义交互已验证，未做截图像素回归或Agent端到端调用；暂无远端市场分页／加载更多入口，SkillHub目录首24项，关键词请求全目录搜索。没有提交、发布或修改版本。

### 2026-11-21 · 常显市场数据源并精简提示

**背景**：用户截图中的添加弹窗只显示已配置标题而无条目，市场主页叠加启停策略、搜索说明和红色榜单截断提示。源码列表使用默认关闭且没有展开图标的details，正常读取上限写入source.issue。

**决策**：已配源复用来源卡片常显名称、地址、开关和36px删除图标，直接删除；删除先store持久化，成功后清理对应目录和详情缓存，保留安装文件，授权及官方fs拒绝原样传播。市场主页只显示来源失败摘要，逐项原因在添加弹窗及摘要title；搜索说明移入弹窗，普通加载留在刷新按钮，榜单上限不再当作错误。原型沿用独立演示配置，不修改用户现有市场源。

**证据**：新增test/market删除回归先出现未知market.source.remove，榜单回归先收到错误issue；UI回归先发现常驻策略行，修复后428项全量官方模块测试通过。拒绝写入仍可读取原预览；成功删除后state.json无源、市场列表为空、旧预览不能安装，原SKILL.md仍在。两次build哈希一致、原型5段直接脚本语法及安装包六项白名单核查通过；官方remove／offline add后六文件与工作区一致。首次open与旧进程退出重叠，确认退出后再次启动，最终79905／79942和55260端口就绪，GET401；host:check无阻断、仅缺基线待复核。复现命令为npm run typecheck、DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test及连续两次npm run build；确切哈希和日志路径见当前状态。

**遗留**：未直接操作真实用户来源删除，未验收真实浏览器视觉、焦点及触屏布局；隔离真实组件回调测试不能替代浏览器验收。技能安装目录事务限制未变。没有提交、发布或修改版本号。

### 2026-11-21 · 接入技能及MCP市场格式适配

**背景**：用户要求修复工作台市场格式不兼容。原技能加载将搜索响应当正文上传格式解析，原MCP市场仅支持servers每项直接携带name／config，不能接入参考插件的目录API与社区ConnectorDescriptor或官方Registry。

**决策**：在独立市场适配模块识别固定服务与描述结构，保留旧数据源格式和来源存储；技能先读目录再按需下载，市场安装经有效预览缓存保存完整资源，ClawHub ZIP保存前与预览核对。编辑保留调用限制和其他元数据，安全ASCII名称仅在用户待确认草稿映射。MCP多个服务分别成为候选，支持官方npm／PyPI stdio包及HTTP地址，未知协议／包保留说明，不伪装可连接；敏感或未知请求头、环境变量及凭据模板为空，工作目录不从市场导入。不自动连接、执行命令或放宽技能目录事务权限。列表沿用警告图标及共享表单，不新增样式密度。

**证据**：test/market的MCP回归先出现目录错误与0候选，技能回归先返回0候选；前端先缺market.detail请求并发生原草稿覆盖新候选。修复后类型检查与`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`425通过、0失败、0跳过；新增大写市场名及离开搜索页刷新回归也先失败再通过。真实传输复核skills.sh 98候选／选中包76文件、ClawHub 99候选／选中ZIP5文件；官方Registry 13候选和社区141候选，未建立服务连接。两次build四产物哈希一致；12段原型脚本语法通过，包六项白名单及指定敏感模式通过。官方同版本add返回Already up to date但两端安装哈希仍旧，因此备份后remove／offline add，最终六文件与bundle一致；安装核验改用哈希比较，避免大Buffer不等时生成巨量断言输出（首次核验退出137、日志空）。最终主75220／宿主75255重启，host:check 0阻断、1缺基线待复核。确切哈希、体积及日志路径在当前状态。

**遗留**：未修改真实用户技能、市场配置或凭据，未执行第三方MCP连接。真实页面视觉和真实Agent端到端行为尚未验收。受限宿主的技能创建／编辑／市场安装仍保留目录事务拒绝；市场格式修复不解决该独立权限问题。未提交、发布或改版本号。

### 2026-11-21 · 核实技能创建拦截及参考插件市场源

**背景**：用户使用合法技能名cece创建仍收到目录事务错误，并指定本机dsh-skills-manager-master及dsh-mcp-connector-main作为数据源配置参考。此错误与前一轮名称校验无关。

**决策**：保留现有目录事务拒绝，不凭sandboxMode默认值推断本次写入授权。官方FileSystem只公开单文件原子写入／删除／移动，未提供多目录提交回滚；参考技能插件创建直接使用node fs的暂存目录与rename，其Agent路径的权限探测不等于工作台RPC已获授权，不直接照抄。市场调查补充实际API与描述结构，不配置用户来源或安装第三方。

**证据**：src/server/skills.ts:155–160在写入且fs.sandboxMode存在时主动抛错，save:294–333为安装目录及私有bundle生成计划后进入此检查。node_modules/@deepseek-ai/dsh-fs/lib/types/index.d.ts:89–100明确sandboxMode只表示部署默认模式，会话或每次调用可更窄或更宽；实际app.asar中dsh-fs-sandbox/lib/index.js:104–112返回sandboxPolicy.defaultMode。`DSH_SKILLS_HOST_TEST=1 node --import tsx --test test/skills-host.test.ts`本轮1通过、0失败、0跳过，覆盖创建拒绝且原文件／状态不变，日志`/tmp/dsh-skill-create-host-check.log`。参考skills-sh-catalog.ts:1为skills.sh/api/search，catalog-skill.ts:35–55按标识下载；clawhub-catalog.ts:46／126为ClawHub搜索／榜单。参考MCP lib/constants.js:20–26默认jsDelivr上的duhu2000/dsh-mcp-connector-registry/main/catalog.json及raw GitHub备用，lib/index.js:124–129可配catalogUrl、catalogTtlMs（默认一小时）、connectors；:347–352按内置／远程／配置／动态合并，overrides最终优先。

**遗留**：本轮完成根因与数据源源码核对，未修改创建实现；当前沙箱宿主下创建／编辑仍不可用。隔离回归验证的是拒绝保护，不是创建成功。skills.sh／ClawHub专用目录适配及社区MCP连接器描述转换尚未实现；API运行时可用性本轮未联网重测。未安装、重启、提交或发布。

### 2026-11-21 · 修正技能名称校验并核实公开市场来源

**背景**：用户截图显示创建技能名为“测测”，提交提示“参数不合法”，并询问可用技能与MCP市场源。skillContentSchema要求小写英文／数字段及单个连字符，前端原本只检查非空，服务端Zod错误经RPC变为笼统提示。

**决策**：保留技能名协议，在创建、编辑及市场添加共用字段处提前展示明确错误，使用同一schema校验，禁用非法保存且save入口防止Enter绕过。复用既有字段错误样式和焦点，不自动改名、不清除正文与项目范围。市场调查区分网站、原始目录和服务地址：推荐skills.sh及Anthropic仓库用于发现；官方MCP Registry可访问但当前parser不兼容，需适配后才可作批量目录源。

**证据**：test/ui-interaction新增真实SkillsPanel回调回归，修复前按钮disabled断言false!==true，修复后七类非法名称不发送RPC，合法test-skill按原项目范围及project来源提交。类型检查通过，411项全量测试409通过、2跳过、0失败。真实fetchSkillCatalog读取`https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md`得到9390字节，parseSkillUpload成功解析frontend-design（正文9074字符），结果在`/tmp/dsh-skill-market-probe.log`。`https://registry.modelcontextprotocol.io/v0.1/servers?limit=2`实测返回servers[].server及remotes，src/server/mcp.ts的market要求顶层条目name／config。构建和安装结果见上方当前状态。

**遗留**：官方CLI remove被profile锁文件写权限拦截，add及重启未执行；未执行真实用户技能创建、第三方技能安装或MCP连接，未配置用户市场源。真实页面视觉未直接验收。单个原始SKILL.md可作为技能源不代表整个仓库均兼容上传的简化frontmatter及容量限制；官方Registry适配不包含在本次名称修复中。

### 2026-11-21 · 安装项目规则共享外层并重启宿主

**背景**：前轮安装被desktop profile锁文件写入权限拦截，用户再次明确要求“安装重启”。

**决策**：重新核对现有本地包，沿用官方desktop CLI remove与离线add；确认安装六项文件与工作区一致、bundle启用后，TERM退出旧桌面并确认旧宿主退出，再open启动应用。

**证据**：`node /tmp/dsh-workbase-install-verify.mjs`与`--installed`通过；`/tmp/dsh-rules-install-remove.log`及`install-add.log`均成功，包与客户端哈希见上方当前状态。旧56782／56818退出，新60884／60931启动，`lsof -nP -iTCP -sTCP:LISTEN`确认127.0.0.1:51362，未认证curl返回401。`npm run host:check`退出2，报告0阻断、1待复核。

**遗留**：本轮确认安装一致性与进程／服务启动，未直接验收真实页面动画与焦点；兼容检查待复核项仍保留。

### 2026-11-21 · 项目规则添加和详情接入设置共享外层

**背景**：复查遗漏后用户要求项目规则添加及详情也接入共享外层。原ProjectRulesSettings自己持有选择状态并挂载独立Modal，进入详情仍会重新播放抽屉入场动画；上一轮只确认详情内部编辑不重建，未覆盖列表到详情的生命周期。

**决策**：选择状态提升至Settings，列表请求选择，详情组件仅提供内容；通过ModalFlow回传标题、className、返回与关闭到Workbase已有设置Modal。设置表单隐藏保留，详情仍使用同一RulesSave及组合输入保护，返回不提交其他设置草稿。返回恢复列表滚动与入口，改名导致原记录被筛掉时回到规则搜索。主原型复用设置shell，UI规范与PRD同步。

**证据**：`test/ui-interaction.test.ts`新增列表选择、添加、详情草稿返回、原入口脱离DOM时的焦点回退及Workbase外层身份／标题／样式／关闭回传断言，规则共享用例先失败后通过。`npm run typecheck`、`npm test`通过，410项中408通过、2跳过、0失败；原型12段script经node:vm.Script语法检查通过。构建与安装实测结果见上方当前状态。

**遗留**：安装在官方CLI remove取得profile锁之前被沙箱拦截（`/tmp/dsh-rules-install-remove.log`中的package.json.lock EACCES），原安装客户端哈希与bundle启用状态只读复核未变；add及重启未执行，需desktop profile写权限。真实宿主动画与焦点未直接视觉验收；旧`docs/ui/verification/rules-check.mjs`的嵌套独立Modal和父overlay inert断言不适用于本轮，不沿用旧八组截图结论。未修改用户真实规则或执行发布。

### 2026-11-21 · 扩展二级页面保留同一抽屉

**背景**：用户继续反馈添加技能和技能详情跳动，并要求检查其他二级弹窗。源码扫描确认技能／MCP／RSS进入二级页时都挂起概览并另建Modal，触发新的抽屉动画；同一详情内部切换编辑原本没有重建。

**决策**：新增共用ModalFlow，将管理列表和二级页作为内容描述，在独立打开或嵌入概览时都只保留一个实际Modal。隐藏列表DOM而非卸载，回传当前标题、返回／关闭及保存状态；返回恢复原入口和列表滚动。原型integrationMountDetail已保留stats-drawer，正式实现向该生命周期对齐。诊断确认、待办及会话预览保留既有独立弹窗；规则详情无阶段性重建，编辑预览复用原Modal；官方插件更新各阶段也保持同一个官方Modal。

**证据**：`rg -n '<Modal|<dialog|createPortal\\(' src/client --glob '*.tsx'`枚举所有入口；`test/ui-interaction.test.ts`新增真实添加／详情／编辑／授权／阅读回调，以及标题同步、同标题最新关闭／返回、无回传循环和滚动／焦点恢复。两项共享外层用例先失败后通过；全量测试首次仅旧技能源码断言要求suspended失败，已移除过时断言，行为回归验证由交互用例承担。最终验证及安装结果见上方当前状态。

**遗留**：回调与DOM夹具不等同真实浏览器动画验收；未改变官方组件，也没有执行真实技能写入、MCP连接或RSS订阅变更。

### 2026-11-21 · 诊断跨菜单切换保留外层弹窗

**背景**：用户反馈统计概览点击诊断仍刷新跳动；原共享外层只覆盖技能／MCP／RSS，返回诊断时先关闭扩展，再通过Home effect新建核心弹窗。

**决策**：七类菜单统一由Workbase持有overview状态和一个Modal；将核心统计内容及待办详情恢复逻辑拆为StatsOverview并嵌入。保留诊断自动检查和快照身份绑定，避免用禁用动画掩盖弹窗生命周期问题。

**证据**：`test/ui-interaction.test.ts`覆盖七类菜单、真实Workbase导航入口和待办详情挂起／返回、诊断项目跳转；共享弹窗回归先失败后通过。类型、全量测试及构建结果见上方当前状态。

**遗留**：交互夹具执行真实组件回调，不等同真实浏览器动画或焦点验收；真实宿主视觉仍需直接验收。

### 2026-11-21 · 安装诊断自动刷新并重启桌面宿主

**背景**：用户明确要求安装重启，使上一轮诊断进入时自动检查的修改应用到desktop。

**决策**：重新构建并检查当前本地包，仅通过应用自带官方CLI移除旧包、离线添加新包，版本保持1.0.4；核对六项安装文件及bundle后退出旧桌面并重新启动。卸载命令不支持offline参数，改为普通remove，add仍使用offline。未修改宿主权限或用户会话数据。

**证据**：`npm run build`、`npm pack --ignore-scripts --pack-destination /tmp --json`及`node /tmp/dsh-workbase-install-verify.mjs --installed`成功，六项文件一致、敏感模式命中0项；CLI日志为`/tmp/dsh-diagnostic-install-remove.log`与`/tmp/dsh-diagnostic-install-add.log`。旧47917／47948已退出，新50044／50077启动；`lsof -nP -iTCP -sTCP:LISTEN`显示127.0.0.1:53660，未认证curl返回401。`npm run host:check`报告0阻断、1缺基线待复核、退出2。

**遗留**：本次只确认安装、启用及启动状态；真实诊断点击、检查结果与页面视觉仍未直接验收。未提交或发布。

### 2026-11-21 · 进入诊断时自动重新检查

**背景**：用户要求诊断与管理面板一样，点击进入时刷新；当前诊断只显示普通快照及手动重新检查的结果。

**决策**：在DiagnosticsPanel每次挂载时复用现有reload，繁忙时等待空闲，保留已有报告；微任务延后发起请求，避免严格模式试挂载多发请求。沿用原请求取消、并发锁、错误展示和首页结果回传，不改变诊断候选或修复流程。

**证据**：新增真实组件回调夹具在修复前以“0 !== 1”失败，修复后通过；覆盖自动检查、严格模式、忙闲恢复、关闭取消及重复渲染。验证命令为`npm run typecheck`、`npm test`和`npm run build`，本轮最终结果见当前状态。

**遗留**：尚未安装到desktop或重启宿主，真实页面点击及视觉未直接验收；旧安装记录不代表本轮改动已应用。

### 2026-11-21 · 保留管理菜单的共享弹窗并安装Toast修正版

**背景**：用户截图仍显示RSS刷新结果行，并反馈点击技能、MCP、RSS菜单时弹窗刷新跳动。实际安装客户端哈希为旧版`d9c0ee...`，而工作区已是Toast版`8f6826...`；Workbase原来三个条件分支分别挂载独立Panel，切换会连同Modal卸载重建，复播入场动画并重新进入无快照加载态。

**决策**：外层改为单一ExtensionOverview，菜单只替换管理内容；Modal嵌入模式不创建第二个遮罩，busy及详情suspended同步给外层，二级详情仍走原Modal。快照使用WeakMap按ClientPort及模块缓存，重新进入先展示上次读取内容再后台刷新，连接更换及不同模块不共享，不写入偏好、不保持隐藏面板轮询。旧导航卸载导致焦点落到body时恢复当前菜单。保留Toast及原型已稳定的dialog语义；只用官方CLI安装。

**证据**：新增共享弹窗回归在实现前因缺少统一入口失败，实现后与缓存隔离回归通过；`npm run typecheck`及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`398项全通过。`node /tmp/dsh-toast-check.mjs`验证Toast成功／失败、MCP已提交后刷新失败、RSS重复与部分刷新、失败条目和30秒撤销，结果在`docs/ui/verification/toast-check.json`，该临时夹具已移出仓库。两次`npm run build`四产物哈希一致，客户端1479373字节，SHA-256 `c465f53c1c288423b72d17efa903af48ead89029af0ecf3e20ce8261ac8c2fe5`。官方desktop CLI remove/add离线重装1.0.4后，六文件逐字节一致、bundle启用。旧46374／46407退出，新47917／47948监听51126，未认证GET401；`npm run host:check`确认0阻断、1缺基线待复核、退出2。

**遗留**：组件回调及缓存回归不等于实际浏览器动画、焦点及Toast计时验收；本轮未直接操作真实用户页面验证视觉。此前锁文件EACCES未在本次安装重复，未修改沙箱或权限配置。未提交或发布。

### 2026-11-21 · 三类管理面板操作结果共用顶部Toast

**背景**：用户确认技能、MCP与RSS面板的临时操作回执改为Toast；原列表状态行会占空间，技能回执还会覆盖持续说明。

**决策**：复用Workbase既有notify、主题、层级及计时，不另建通知容器。保存、生效及授权确认分别表达；批量结果汇总数量，部分失败留详情。MCP先反馈已提交结果再刷新快照，避免刷新失败误报未保存。RSS加载继续在刷新按钮，取消订阅仍有30秒撤销。同步UI第0节、PRD、英文词典与原型Toast。安装只走官方desktop CLI，不绕过沙箱写入限制。

**证据**：`npm run typecheck`退出0；`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396项全通过；`node docs/ui/verification/toast-check.mjs`验证技能扫描成功／失败、持续来源异常、MCP已提交后刷新失败及能力说明、RSS部分刷新与重复通知／失败条目／撤销，并核对全部原型脚本语法，结果在`docs/ui/verification/toast-check.json`。两次`npm run build`及四产物SHA-256对照一致，客户端1478304字节，哈希`8f682662871c889c5fa8821bbd96f881e019fb2dc4e797cc92d72fe4a2d9c751`。官方remove因`<home>/.dsh/profiles/desktop/package.json.lock`写入EACCES失败；恢复启动后安装哈希仍为`d9c0ee7667d5a960aab1f16a268b0e502939400f039a130559fd54b45b4a8187`，`curl --silent --output /dev/null --write-out '%{http_code}\n' http://127.0.0.1:64759/`返回401。`npm run host:check`退出1，报告只列客户端安装差异阻断及缺基线待复核。

**遗留**：待沙箱放行desktop目录写入后安装当前包并重启。回调夹具不等于真实浏览器的视觉、键盘焦点或Toast计时验收；未宣称新页面已在宿主生效。未提交或发布。

### 2026-11-21 · 安装技能视觉修正版并重启

**背景**：前轮安装因desktop profile锁文件写入权限受阻，用户要求继续安装并重启。

**决策**：复核既有包，不重新修改源码或版本；正常退出旧宿主后沿用官方CLI离线remove/add，核对安装后再启动。

**证据**：`node /tmp/dsh-workbase-install-verify.mjs`当次六文件白名单及敏感模式核验通过；官方CLI remove/add成功，`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六文件一致及bundle启用，客户端SHA-256 `d9c0ee7667d5a960aab1f16a268b0e502939400f039a130559fd54b45b4a8187`。旧41904／41941退出，新42866／42897启动；lsof显示127.0.0.1:60056监听，未认证curl401。`npm run host:check`0阻断、1缺基线待复核、退出2。

**遗留**：真实页面视觉及点击反馈未直接验收；未提交或发布。

### 2026-11-21 · 技能刷新边框、标题与图标修正

**背景**：用户实际截图指出刷新图标缺少边框、技能管理标题后的数字冗余、首页星形图标不贴合技能。

**决策**：IconButton增加outlined选项，仅来源／市场刷新使用；工具栏图标按钮复用36px尺寸、普通边框与底色。移除技能标题计数但保留分组和统计口径；共享skills图标换为指令文档与闪光，来源目录保留文件夹。原型计数更新容忍无计数节点，避免搜索空引用。

**证据**：`npm run typecheck`、`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396通过、0失败、0跳过；vm.Script检查全部原型脚本，并在无计数节点夹具调用integrationUpdateResults成功更新列表。连续两次build及最终复核四产物SHA-256一致，客户端+35字节、服务端不变。`node /tmp/dsh-workbase-install-verify.mjs`六文件白名单及敏感模式通过；包646607字节，SHA-256 `d8c30f82211a71dd071a8dab0193568d3b04a478d274d683ea62352447e70ace`。官方CLI remove失败，首错为`EACCES: permission denied, open '<home>/.dsh/profiles/desktop/package.json.lock'`，未执行后续add；`open -a 'DeepSeek Harness'`已恢复现有宿主，主进程41904。

**遗留**：需要desktop profile写入权限后才能重装，新视觉尚未进入当前安装。真实页面未验收；当前目录没有.git，未做Git差异检查，未提交或发布。

### 2026-11-21 · 技能来源与市场刷新仅显示图标

**背景**：用户要求技能来源和技能市场的刷新按钮不显示文案，市场截图仍是三点菜单加「加载市场」单项。

**决策**：两处工具栏复用共用IconButton，市场直接调用market.load，来源仍调用scan；共用原串行锁、错误与快照处理，title／aria-label包含处理中提示，busy及aria-busy保留。全局／项目扫描继续显示文字，主原型同步，仅演示刷新，不读本机技能。

**证据**：`npm run typecheck`及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396通过、0失败、0跳过。初轮唯一失败为skills-render旧断言强制包含Menu，替换为共享IconButton并删除无用导入后通过。两次build四产物SHA-256一致，客户端+124字节、服务端不变。`node /tmp/dsh-workbase-install-verify.mjs --installed`确认六文件白名单、当次敏感模式及安装文件一致、bundle启用；包646586字节，SHA-256 `bbd9ebb058d79ee97b85fe74841ac8667af6ae713788a4684c0f01e805962ed7`。官方CLI重装后新40605／40636启动，`lsof -nP -iTCP -sTCP:LISTEN`为127.0.0.1:53906，未认证curl401；host:check为0阻断／1缺基线待复核／退出2。

**遗留**：未直接验收真实页面视觉及点击反馈；未提交、发布或改变版本号。当前目录没有.git，未执行Git差异检查。

### 2026-11-21 · MCP只列绑定项目并将技能扫描改为直接按钮

**背景**：用户截图显示MCP没有连接仍列出全部项目，另指出技能重新扫描藏在只有一项的菜单中。需要减少空分组与额外点击，并明确扫描处理中状态。

**决策**：MCP按已保存的项目范围连接绑定决定项目分组，停用和连接失败仍可管理；全局连接不使项目显示，多项目绑定分别显示，移除最后绑定后回到全部连接。搜索条件及新增范围选择保留。技能全局／项目标题行和来源工具栏直接提供刷新图标＋文字次按钮；扫描中显示文案与aria-busy，busy及原run锁阻止重复触发，成功显示扫描完成、失败沿用错误反馈与原快照。市场加载保留菜单，不改扫描服务端语义或新建样式。

**证据**：`node /tmp/dsh-mcp-project-groups-check.mjs`执行从正式面板读取的筛选表达式，empty／globalOnly隐藏、disabled／failed／multipleProjects显示、removedBinding隐藏，六项通过；此项为绑定数据夹具，不是实际MCP握手。`npm run typecheck`、显式官方模块396项全量测试与两次build通过，四产物哈希一致，客户端+490字节、服务端不变。包646529字节、SHA-256 `92c7f330738df6db095aa7198251f52c1c0b1bd7787acb675ee3a08506a4a48f`，当次六项白名单与敏感模式通过；官方CLI离线重装后六文件／bundle一致。旧34944／34980退出，新38906／38939监听51285，未认证curl返回401；host:check为0阻断／1缺基线待复核／退出2。

**遗留**：真实浏览器和用户宿主页面上的布局、扫描重复点击及焦点行为尚未直接验收，测试和启动证据不能代替视觉验收。原型刷新仅更新浏览器演示列表，不执行本机扫描。未操作用户绑定、技能开关或外部连接，未改版本、提交或发布。

### 2026-11-21 · 项目技能分组仅显示具有实际.agents技能的项目

**背景**：用户指定项目目录存在.agents/skills且其中有真实技能才显示项目。此前项目技能分组直接列全部项目，空目录或根本未配置技能也显示，选中后为空。

**决策**：利用正式扫描已有的project-agents来源标识和非空有效正文判断，排除缺失／空目录、无效解析占位和仅.dsh来源；不新增目录探测或改宿主注册。单技能停用仍满足文件存在条件，宿主调用待确认或冲突不影响存在判断。左侧与窄屏共用过滤项目，失效选择回到全部项目；范围编辑仍提供所有可用项目。原型使用模拟project来源记录，保留演示边界。

**证据**：`node --import tsx /tmp/dsh-project-skill-groups.mts`在mkdtemp真实目录中调用SkillsManager扫描，并执行从正式面板读取的skillProjects筛选：missing／empty／invalid／dshOnly隐藏，actual显示，disabledActual仍显示，removedActual隐藏；七项通过，结果在`/tmp/dsh-project-skill-groups.log`。初次脚本误用只读snapshot未触发发现，改为实际scan后验证通过。`npm run typecheck`和显式官方模块396项测试通过，连续两次build四产物SHA-256一致，客户端+155字节、服务端不变。包646366字节、SHA-256 `9102ce72b2b906eef65a5ba2958dc5cbc94e32a6ecf8ffe7cf2da780122b20f2`，六项白名单及敏感模式通过；官方CLI离线重装后六文件／bundle一致。旧33688／33721退出，新34944／34980监听62505，未认证curl返回401，host:check为0阻断／1缺基线待复核／退出2。

**遗留**：真实目录扫描与正式筛选表达式证据不是浏览器页面验收；未直接点击真实用户项目分组。全部项目视图仍可管理已有其他项目来源技能，本次只限制项目分组显示条件。未改用户项目技能文件、版本、提交或发布。

### 2026-11-21 · 隐藏关闭来源的筛选入口并统一空状态

**背景**：用户截图中关闭来源仍留在全局技能左侧列表，选中后为空；空状态又列出DSH／公共Agent／项目等实现细节。用户要求提示更通用，并同步隐藏关闭来源的筛选项。

**决策**：全局来源groups仅取启用来源，左侧及窄屏选择器共用；activeGroup遇到关闭／消失来源即时使用全部来源，随后更新选择记忆，避免等待effect时短暂显示空列表，保留搜索。来源管理页不隐藏，以便重新开启。空状态统一通用记录文案，补英文词典、原型和PRD，不改样式或调用策略。摘要兜底测试明确关闭watchSources，使“监听回调前”的前提可控；保留另一真实监听测试，不改服务端运行行为。

**证据**：`npm run typecheck`及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396通过、0失败、0跳过；监听刷新与无监听元数据扫描两项定向验证通过。初轮摘要测试在426行count为null，实际watchSources回调会在生效确认期间推进discoveryEpoch；测试隔离后保持原数量／正文／资源／删除断言。两次build四产物SHA-256一致，客户端+94字节、服务端不变。当前包646298字节、SHA-256 `161ddbeda37ccb4f162f78cd7833e1fa930e830418a5452f6b5503533d7d2ebd`，当次六项白名单与敏感模式通过；官方CLI离线重装后六文件／bundle一致。旧31887／31920退出，新33688／33721监听59425，未认证curl返回401；host:check为0阻断、1缺基线待复核、退出2。

**遗留**：未直接执行浏览器或真实宿主页面关闭／筛选恢复验收；安装启动与测试证据不代替真实页面交互。服务端监听变化时保守返回待确认的运行逻辑未改，不将测试隔离称作修复生产时序。未操作用户来源或技能开关，未改版本、提交或发布。

### 2026-11-21 · 关闭来源时从技能列表隐藏其条目

**背景**：用户明确要求来源关闭后不显示该技能。正式面板只按范围、搜索和分组过滤，来源停用的技能仍在列表，容易把保留的单技能开关理解为仍生效；原型也仍直接读取全部未删除条目。

**决策**：在既有列表过滤中增加来源enabled条件，范围、搜索、分组和数量自然共用结果。原型复用已有integrationVisibleSkills，不新增状态或控件；来源页继续显示关闭来源以便恢复，单技能停用仍可管理。服务端快照和独立策略保持，避免为展示删数据或改变调用语义。

**证据**：`src/client/SkillsPanel.tsx`的skills筛选与`docs/ui/ui-directions.html`的integrationRecords已同步，`docs/PRD.md`记录用户指定行为。`npm run typecheck`通过；首次全量395通过、1失败为`test/skills-registry.test.ts:417`摘要count偶发null，未改该服务端用例，单独24项及`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`全量复核396通过、0失败、0跳过。两次build四产物哈希一致，客户端+55字节、服务端不变，无新依赖。官方CLI离线重装，六文件／bundle与本次包一致；包646253字节、SHA-256 `843610be15ea3d50eb4e78c95ef382852bbf981fb4682bb5be0aefff8abdea82`，当次白名单及敏感模式通过。旧28685／28721退出，新31887／31920监听56991，未认证curl返回401；host:check为0阻断、1缺基线待复核、退出2。

**遗留**：浏览器工具不可用，历史`/tmp/wb-init-browser/node_modules/playwright/index.mjs`不存在，未直接执行页面关闭／恢复与视觉验收。首轮摘要用例的偶发时序失败不以复核通过宣称已修复。未操作用户技能或启停配置，未改版本、提交或发布。

### 2026-11-21 · 技能开关配置不再误走目录事务检查

**背景**：用户关闭技能来源开关时报“宿主文件系统受限，不能使用本机目录事务”。`SkillsManager.store`保存单个state.json却调用了为多目录安装事务设计的permission，官方fs存在sandboxMode便提前拒绝。此前隔离registry测试没有挂载官方沙箱fs，未覆盖该路径。

**决策**：配置保存优先官方writeText原子发布，按调用限定工作台自有技能配置目录；附加授权与防链接保留，read-only仍拒绝，不使用danger-full-access。映射缺失或写入拒绝不回落本机，不提前更新内存。无官方fs才沿用atomicJson；创建／编辑和旧版恢复继续使用原目录事务限制，不迁移存储格式。

**证据**：`DSH_SKILLS_HOST_TEST=1 node --import tsx --test test/skills-host.test.ts`挂载从实际桌面包复制的官方SandboxedFileSystem后先复现相同目录事务错误；修复后来源及单技能开关、重建管理器策略保留、官方写入拒绝／映射缺失／read-only及目录事务拒绝全部通过，拒绝前后state.json与有效状态一致、原正文不变。`npm run typecheck`和`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396通过、0失败、0跳过；两次build四产物SHA-256一致。服务端+696字节，无新运行时依赖。包646243字节、SHA-256 `251fc8631c5f4653bb9dfa5836b14d6152262797790bc64d60a42d6f5ec0827d`，当次六项白名单与敏感模式通过，官方CLI remove/add离线重装、六文件／bundle一致。旧26831／26873退出，新28685／28721监听54107，curl未认证GET401；host:check为0阻断、1缺基线待复核、退出2。安装复核使用`node /tmp/dsh-workbase-install-verify.mjs --installed`。

**遗留**：隔离官方服务与安装启动证据不代表真实用户页面点击或既有Agent内容撤回已验收；未操作用户技能或启停配置，未改版本、提交或发布。受限宿主的多目录安装／编辑仍需官方目录事务能力，不因本次开关修复放开。

### 2026-11-21 · 非法候选名称不再导致整批生效检查失败

**背景**：用户指出全部技能详情标记生效异常。本轮重新汇总实际来源的错误正文，`/tmp/dsh-skills-real-issues.json`显示9条name正则失败、107条官方候选验证失败；共同错误为`invalid skill name "TRAE-browseruse"`。此前只记录116异常总数，没有展开两类具体原因，完整名称基准与不完整目录测试也未覆盖validateCandidate直接抛错。

**决策**：按参考插件`core.ts`的`toKebab`／`canonicalSkillName`将安全ASCII声明名称映射为宿主调用名，显示名和路径保留。只读解析采用独立名称校验，新建／上传规则不改；候选、同名分组、正文匹配及生效检查统一用调用名，真实文件策略继续按路径绑定。候选提交前排除不可映射的名字，未知调用限制仍严格拒绝。pending用既有待确认文案、clock图标和辅助说明，不作为异常数或错误警告；同名覆盖和真正读取失败仍报告。

**证据**：`test/skills-registry.test.ts`新增大写名称不污染正常技能、规范调用／原文件不变／启停及不可映射名称的两项回归，修复前均失败，修复后通过。只读当前来源的`npx tsx /tmp/dsh-skills-real-loading.mts`输出`/tmp/dsh-skills-real-issues-fixed.json`：115条effective、1条shadowed、全局有效115、异常1；扫描188.49 ms、116次指令读取及1次官方snapshot。`npm run typecheck`、`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`396通过／0失败／0跳过；连续两次构建四产物SHA-256一致，服务端+970字节、客户端+328字节，无新运行时依赖。最终包646109字节、SHA-256 `03c5e82361c37db2313686c7d73aac4e30a15fe21498fa07a0364a80070387da`，当次六项白名单和敏感模式通过；官方CLI remove/add离线重装后六项文件与bundle核对通过。正常退出24504／24536，启动26831／26873；lsof为127.0.0.1:51279，未认证curl返回401，host:check为0阻断／1缺基线待复核／退出2。

**遗留**：真实用户Agent与浏览器页面未直接验收；隔离registry的115生效不能冒充实际会话全部调用成功。非ASCII或不安全名称仍独立报错，复杂YAML及未知调用策略仍受既有边界限制。未改用户技能、策略及版本，未提交或发布。

### 2026-11-21 · 初始快照避开生效队列并合并不完整目录检查

**背景**：上一轮安装后用户截图仍显示技能来源正在读取；前轮完整目录的隔离基准没有覆盖官方不完整目录和并发摘要阻塞初始快照。真实115条旧技能记录及2处全局来源存在，宿主进程采样`/tmp/dsh-skills-stuck-sample.txt`显示持续文件读取回调；官方`SkillRegistry.snapshot`的未完成结果不缓存，工作台却逐技能重复调用，并把页面快照也排在同一队列。

**决策**：只读快照等待初始化后直接克隆已提交状态，保留取消与卸载检查，写事务和扫描仍串行。生效检查每批按cwd与Agent复用官方快照，未完成或失败结果仅在本批复用，整批共享10秒超时；下次请求继续重试，不把pending改成生效。最终摘要复用全局观察，文件监听期间变化不写已确认时间。保留前轮发现缓存、权限复核及完整导入校验。

**证据**：`npx tsx --test --test-name-pattern='目录未完成时|只读快照不等待' test/skills-registry.test.ts`修复前两项失败，9技能单作用域收集10次、快照等待超过100 ms（`/tmp/dsh-skills-loading-red.log`）；修复后22项registry回归通过。`npx tsx /tmp/dsh-skills-real-loading.mts`禁止写操作、只读当前全局来源，隔离registry返回快照14.93 ms、扫描260.53 ms、1次官方snapshot，数据见`/tmp/dsh-skills-real-loading.json`，未完成计数保持null。`npm run typecheck`与`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`通过，394通过／0失败／0跳过；连续两次构建四产物SHA-256一致。服务端1374801字节、`45e619c621a219a4f6573e9f755e961b7db5c05e6f25efff2820dea9f3f3a1dd`；包645688字节、`bd6834cd96fd1c6dd6ab1373b4451df033aa77e4e3cc08de88e0dce722939552`，当次白名单与敏感模式核查通过。官方CLI remove/add离线重装并核对六项文件及bundle；旧22874／22917退出，新24504／24536启动，lsof为127.0.0.1:64082，未认证curl返回401；host:check为0阻断、1缺基线待复核、退出2。

**遗留**：当前115条来源测量没有真实项目／Agent、第三方提供器或浏览器渲染，不能作为端到端延迟。目录未完成原因仍如实报告，未改用户技能及策略；实际页面修复后的加载态未直接观察。版本保持1.0.4，未提交或发布。

### 2026-11-21 · 技能发现缓存与按需读取减少重复加载

**背景**：用户反馈技能读取慢。`discoverSource`每次解析指令后读完整bundle；全局及各Agent收集、get前校验、每次摘要又重做发现并无条件清宿主缓存。80技能和40 MiB资源、2个Agent的隔离基准首次扫描1295.43 ms／480次指令读取，单技能212.89 ms／81次，重复摘要1178.62 ms／480次。首次扫描重复读取及21 MiB关联资源阻断普通发现的两项回归先失败。

**决策**：来源发现按来源身份及路径共享并发任务，成功结果保存目录与指令元数据；命中仍复核授权与链接目标，官方fs通过零字节读取检查当前权限，缺接口重新读取。普通发现只解析指令，详情枚举名称，导入预览独立完整bundle摘要并在确认时重验；受管安装按全部文件及目录元数据缓存完整性结果。策略不存入候选缓存，get只重读所选正文并保留调用限制交集；扫描期间变化不发布缓存，监听／事务／显式扫描失效，无变化摘要不无条件刷新宿主。保留真实路径策略、同名回退及所有权边界。

**证据**：`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`392通过、0失败、0跳过，`npm run typecheck`通过；`test/skills-registry.test.ts`覆盖并发首读、权限拒绝后恢复、监听前修改／增删、详情资源、大型资源普通读取、导入预览后资源冲突及受管资源篡改。`npx tsx /tmp/dsh-skills-perf.mts`最终数据见`/tmp/dsh-skills-perf-after.json`：490.53／14.90／15.12／15.32／23.50 ms，指令读取80／1／1／1／0次；最终按readInstruction调用计数，旧基准按该方法的SKILL.md授权调用计数。连续两次`npm run build`及四文件SHA-256对比一致（`/tmp/dsh-skills-hashes-first.txt`与`second.txt`），服务端增加7766字节，客户端未变化，无运行时依赖增加。`npm pack --ignore-scripts --pack-destination /tmp --json`、官方CLI remove/add及六项安装核对通过，包645481字节、SHA-256 `208635969947bc4e6fabde621d2cbb60d98dc08bebefd0eed90dd9ebd0b6bf2e`。正常退出12389／12422后启动22874／22917，`lsof -nP -a -p 22917 -iTCP -sTCP:LISTEN`为127.0.0.1:60568，未认证curl返回401；`npm run host:check`0阻断、1待复核、退出2。

**遗留**：本机隔离基准不等于真实用户会话端到端延迟；尚未验收浏览器视觉及真实会话技能调用。监听上限及失败提示保留，显式扫描作为复核入口；没有已接受宿主基线仍待复核。版本保持1.0.4，未提交或发布。

### 2026-11-21 · 技能启停修复通过官方CLI安装并重启

**背景**：用户要求将已验证的技能启停修复安装到桌面并重启宿主。

**决策**：重新构建并打包到临时目录，按当次包核对六项白名单、内容与敏感模式；正常退出旧桌面和宿主后，使用应用自带CLI remove/add离线重装。启用状态按官方profile的`package.json.dsh.profile.bundles`核对，`cordis.yml`是空入口列表，不能据其没有工作台键判断未启用。安装一致后再启动，不手改profile或其他插件。

**证据**：`npm run build`和`npm pack --ignore-scripts --pack-destination /tmp --json`退出0；`/tmp/dsh-workbase-install-package-check-current.json`记录包643915字节、SHA-256 `19a80f7c7640fe2311ff5f90746d18af9f774ed98740da7706df2b4f58d76078`、六项逐字节一致及敏感模式0命中。官方`plugin --profile desktop remove dsh-workbase`与`add /tmp/dsh-workbase-1.0.4.tgz --offline`退出0，reused 1、downloaded 0、added 1；`/tmp/dsh-workbase-installed-check-current.json`确认1.0.4、bundle启用、六项安装文件一致，客户端`d59dfe3ad906d40b46e02bd482c4204e3a3a5db392b299c2ec4fc5cf54995b5e`、服务端`e5abae23e10a82f0a6569733e7676465ceb1642287a344ab23cee083c33097cc`。正常quit后旧99591／99624退出，`open -a "DeepSeek Harness"`启动11072／11104，`lsof -nP -a -p 11104 -iTCP -sTCP:LISTEN`为127.0.0.1:51088，`curl --max-time 5 -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:51088/`返回401。`npm run host:check`0阻断、1基线待复核、退出2。

**遗留**：未重复无源码变化的全量测试，沿用修复阶段387项通过证据；真实技能调用／会话上下文与本轮视觉仍未验收。未提交或发布。

### 2026-11-20 · 技能启停改为独立策略与官方作用域覆盖

**背景**：原实现把外部文件只读扩大为启停只读，含既有原生技能的来源被直接拒绝；只注册全局提供器也无法覆盖Agent预设更近的技能层。用户确认按参考插件的官方提供器方案修改工作台。

**决策**：来源与单技能启停独立存储，不接管其他插件配置，不移动技能文件；模型与手动通道通过同名官方候选关闭，已有／新建Agent另行注册。按真实指令路径继承分发链接的单技能策略，同名启用副本可接替，纯来源停用的自定义副本让出bundled。get重新发现并核当前策略，读取失败保持目录不完整，优先级冲突不宣称停用成功。只读发现接受常见说明块及原始调用限制，写入／导入继续拒绝链接；旧版中转重新启用仍走现有事务。界面开关和配置说明同步，正文编辑边界保留。

**证据**：`npm run typecheck`通过；`DSH_MCP_HOST_TEST=1 DSH_SKILLS_HOST_TEST=1 npm test`387通过、0失败、0跳过，包括`test/skills-host.test.ts`只读复制实际桌面rc.5模块至临时home，以其独立Cordis和SkillRegistry验证全局／Agent、重启、调用权限及卸载；`test/skills-registry.test.ts`覆盖既有／后续Agent、来源独立策略、链接、同名副本、项目隔离、授权拒绝、文件监听和斜杠菜单事件、未知调用策略及旧中转恢复。连续两次`npm run build`后`shasum -a 256 lib/client.js dist/index.js src/client/prototype.css src/client/prototype-icons.ts`完全一致，客户端1471999字节、`d59dfe3ad906d40b46e02bd482c4204e3a3a5db392b299c2ec4fc5cf54995b5e`，服务端1365987字节、`e5abae23e10a82f0a6569733e7676465ceb1642287a344ab23cee083c33097cc`；未新增运行时依赖。提供器目录收集不调用registry.get，避免递归死锁。

**遗留**：未安装或重启用户宿主，未做本轮浏览器视觉或真实用户会话验收；官方模块隔离验证不代表已进入会话上下文的技能内容可撤回。复杂YAML超出当前只读解析支持时显示异常；第三方更高优先级策略需根据实际snapshot反馈处理，不修改其状态文件。

### 2026-11-20 · 三模块通过桌面官方CLI安装并重启

**背景**：用户要求桌面端安装并重启；此前profile文件锁因沙箱写权限受阻，本次官方CLI重试已成功。

**决策**：使用已通过六项白名单与逐字节检查的1.0.4安装包，先正常退出旧桌面与宿主，再由应用自带CLI remove/add重装；remove不带不受支持的`--offline`参数，add使用本地tgz与`--offline`，不修改其他插件或手工写profile。安装核对通过后再启动桌面，避免退出与启动重叠。

**证据**：官方`plugin --profile desktop remove dsh-workbase`和`add <workspace>/dsh-workbase-1.0.4.tgz --offline`退出0，add显示reused 1、downloaded 0、added 1。`/tmp/dsh-workbase-installed-check.json`记录版本1.0.4、bundle启用、六项文件逐字节一致，客户端`b4b8a0a691275ffcced5292068a0b56bd138ddce8b9ce8390e5637ea5beaf836`、服务端`6933bbaeabfd4c1e8632bedb822ebd9d24068a4d788a74058d184548ee204802`。正常quit后确认旧52730／52789退出；新桌面99591、宿主99624，`lsof -nP -a -p 99624 -iTCP -sTCP:LISTEN`显示127.0.0.1:59551，未认证GET `/`返回401。`/tmp/dsh-workbase-installed-host-check.log`和`docs/ui/verification/host/report.md`显示0阻断、1待复核（缺少已接受基线）、退出2。

**遗留**：本轮无源码变化，不重复已通过的375项测试；安装与服务启动确认不代替真实用户数据下的技能／MCP／RSS全流程及外部OAuth验收。未提交或发布。

### 2026-11-20 · 安装授权重试未在当前沙箱生效

**背景**：用户表示已授权安装目录，要求继续安装并重启。

**决策**：先重试官方桌面CLI以确认实际写权限；仍被拒绝后，只读核对沙箱配置，不自行更改授权文件或绕过限制，保留旧宿主运行。

**证据**：官方CLI `plugin --profile desktop list --depth 0`再次在`~/.dsh/profiles/desktop/package.json.lock`报`EACCES`；执行工具明确报告sandbox restricted。只读检查`<home>/.trae-cn/permission/global.json`的`resourceAuthorization.filesystem.readWrite`，未包含desktop profile、pnpm store或pnpm缓存三个目录；安装包与两端构建哈希仍与上条核查一致。完整CLI错误保存在`/tmp/dsh-workbase-install-before.log`。

**遗留**：用户的操作授权已有，但当前工具沙箱授权未生效。需要将三个目录的绝对路径追加到实际生效的filesystem.readWrite配置，再继续安装和重启；尚未卸载或安装插件，未退出宿主。

### 2026-11-20 · 三模块安装包完成，桌面写权限受阻

**背景**：用户明确要求将三模块最终实现安装并重启桌面宿主。

**决策**：使用应用自带`runtime/cli/bin/dsh`管理desktop profile；先构建、出包并逐文件核查。官方CLI需要profile文件锁，当前沙箱拒绝该写入，因此保留正在运行的旧桌面，不绕过锁、不修改沙箱授权文件，也不先退出后留下无法安装的状态。

**证据**：`npm run build`与`npm pack --ignore-scripts --pack-destination /tmp --json`成功；客户端`b4b8a0a691275ffcced5292068a0b56bd138ddce8b9ce8390e5637ea5beaf836`、服务端`6933bbaeabfd4c1e8632bedb822ebd9d24068a4d788a74058d184548ee204802`与最终验收一致。包为641783字节、SHA-256 `4b46f4202abdd9ca4b9cce4c3a053b4b70059100dae085215ff2cf7ca6eff44e`，六项白名单逐字节一致，私钥／令牌／邮箱／内部域名／本机路径五类指定模式0命中；完整核查在`/tmp/dsh-workbase-install-package-check.json`。官方CLI `plugin --profile desktop list --depth 0`报`EACCES`，被拒文件为`<home>/.dsh/profiles/desktop/package.json.lock`，完整输出在`/tmp/dsh-workbase-install-before.log`；已观察到pnpm store为`~/Library/pnpm/store/v11`，缓存位于`~/Library/Caches/pnpm`。`ps -p 52730,52789 -o pid=,ppid=,comm=`确认旧桌面与宿主仍运行。

**遗留**：待desktop profile、pnpm store与缓存写权限放行后继续官方remove/add安装、正常退出及重启、六项安装文件与监听服务核对；本轮未安装、未重启、未发布或提交。

### 2026-11-20 · 技能独立模块与真实registry验证

**背景**：用户要求完整实现技能模块，先核实实际宿主及已装技能插件接口，由主代理统一集成公共入口。需要真实文件、关联资源和生效证据，不能将文件保存或示例数据当作宿主成功。

**决策**：`SkillsManager({ctx,home,agentsHome,projects,config,authorize?,reveal?})`依赖当前公开skills/fs服务；`projects()`只返回已登记项目，`config()`读取技能默认位置及启用策略。入口为`handle(method,input,signal?)`及`snapshot()/summary()/dispose()`；snapshot返回sources的path/writable/readonly/scope、stagingPath，摘要首次未知为null。方法包括snapshot/summary/scan/save/toggle/detail/export、source.add/rename/toggle、market.source.save/toggle、market.load、import.preview/confirm、reveal-staging。文件预览传text，目录预览传sourceId、确认传fromSourceId，仓库预览传repositoryUrl、确认传返回的token；确认均传names及scope/projectIds，可选sourceId指定目标。`SkillsPanel({api,projects,onClose,memory?,navigation?})`自含工作台概览Modal，复用统一extensionCall、现有Modal/Picker/Menu及全部原型类名；不修改公共入口和样式文件。第三方原有技能保持外部归属，只读展示，目录复制不接管源策略；含外部成员的来源不能伪造全局停用。目录事务已开始后不因HTTP请求取消而中断，排队请求取消则不执行。

**证据**：实际应用`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`中的`dsh/node_modules/@deepseek-ai/dsh-skill/src/index.ts:390,470,481,500`公开registerProvider/list/snapshot/get，control.invalidate清空目录缓存并发布变化；`dsh-skill-filesystem/src/index.ts:135,185,216,251-270`注册提供器及全局／项目DSH、Agent目录，未公开CRUD或全局禁用事务。desktop已装`@michengai/dsh-skills-manager@1.5.0`的`lib/index.js`注册作用域及全局提供器并维护自身HTTP路由，没有公开接管协议，因此不调用私有策略写接口。`npx tsx --test test/skills*.test.ts`17/17，`npm run typecheck`通过。`npx tsx docs/ui/verification/skills-rc5-registry.mjs`只读导入实际应用lib实现，依赖身份复用工作区，在临时home核实list/get/启停/范围/dispose，全部通过；不是运行中的正式profile验收。`node docs/ui/verification/skills-browser.mjs`4/4：1100／360px×明暗，超长标签宽分别325／278px且等于可用宽，无横向溢出、页面错误0，覆盖只读详情、失败草稿、创建／上传切换和来源原位改名。真实`fetchSkillCatalog("https://api.github.com/repos/anthropics/skills",AbortSignal.timeout(20000))`返回仓库元数据6447字节，固定DNS回调的单地址及options.all数组契约均有单测。证据脚本均位于忽略的verification目录，不进入包。

**遗留**：未安装、重启或改用户既有技能／宿主配置；真实模型已加载的技能内容不能保证撤回。rc.5实现隔离测试不等于实际宿主会话验收。GitHub以外Git服务、私有仓库、任意压缩包和第三方策略接管没有可靠公开契约，本轮不支持；仓库及上传复杂YAML需规范化为单行标量或技能JSON，已登记外部技能仅在官方get返回路径一致时复用其复杂frontmatter解析。主代理负责最终公共RPC owner校验、请求signal转发、词典覆盖和全仓验收；未创建提交。最后一轮已复核请求结束后的原开关焦点恢复，仅原节点仍连接且activeElement回落body时下一帧preventScroll恢复，不抢用户新焦点；4组浏览器开关状态／焦点回归、17项技能测试、typecheck及build通过。

### 2026-11-20 · MCP官方传输、凭据与OAuth首轮落地

**背景**：PRD第10章要求可运行MCP管理，而不是以原型状态冒充连接；用户要求独立职责文件，主代理集成共同入口，禁止修改宿主配置及使用真实外部服务测试。

**决策**：只读实际桌面ASAR的`dsh-mcp-client/src/index.ts`、`status.ts`、`tools.ts`及`dsh-credentials/src/index.ts`／`types.ts`。前者公开`Config`、`apply`、`connectionStatusOf`、HTTP／stdio及凭据模板，未暴露OAuth provider；后者公开`set/unset/resolve`和`readRecord/modifyRecord/deleteRecord`。按用户最新要求自行补协议级OAuth PKCE、元数据、loopback回调、动态注册、刷新和取消，但建连仍官方客户端，凭据仍官方vault。第三方MCP插件私有OAuth不调用，项目范围同时约束工具声明与执行，会话隔离缺稳定激活语义继续禁用。坏配置的`ready`立即挂catch但保留失败供snapshot报告；清理未确认通过`McpCleanupError`携带关闭句柄并阻断后续操作，替换先停止旧连接再写配置／凭据。

**证据**：`DSH_MCP_HOST_TEST=1 npx tsx --test test/mcp*.test.ts`16通过、0失败、0跳过。`test/mcp-host.test.ts`从实际`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`只读提取rc.5官方模块到临时目录，使用独立Cordis Context和127.0.0.1假MCP服务／本地stdio子进程；两种传输均通过initialize、tools/list、tools/call，调用返回`local-result`，停用后注册数0。HTTP附加验证跨项目声明不可见、执行拒绝、工具关闭及重连后仍关闭、重新启用后可调用。`test/mcp-oauth.test.ts`验证本地元数据、动态注册、S256 verifier、错误state拒绝、正确回调、refresh、不安全外部HTTP拒绝及取消释放监听。`test/mcp.test.ts`覆盖保密导入、部分成功幂等、损坏JSON子进程存活、清理不确定禁止第二次启动、排队取消与后台信号隔离；`test/mcp-render.test.ts`核对实际CSS类和两级aria-controls。`npm run typecheck`、`npm run build`退出0，构建器报告客户端1466384字符。

**遗留**：OAuth测试为本地假供应商，不是外部授权或用户profile证据；官方传输测试默认opt-in，必须显式设置`DSH_MCP_HOST_TEST=1`，默认skip不能算握手验证。配置恢复仍需重新握手。浏览器最终几何／主题／焦点和真实宿主安装未验收；无新增运行时依赖，未安装插件、修改宿主profile、提交或发布。

### 2026-11-20 · 按官方能力接入技能、MCP与RSS

**背景**：既有三模块仅HTML演示，用户要求完整功能及真实链路验收，先核对当前桌面宿主公开服务。

**决策**：技能复用官方提供器，MCP复用官方客户端与隔离子fiber；未发现等价RSS服务，独立实现DNS固定与逐跳校验传输。配置和后台任务归模块管理器，React只负责交互；统一owner管理权限，不把待办权限扩展到其他模块。技能和MCP复用`ScopePicker`处理全局／项目互斥及实际宽度标签折叠。原型原生容器查询及声明映射为`workbase-dialog`，媒体宽度转换继续使用`workbase`；根提供两个名称、抽屉只提供前一个，分开弹窗内容与外层面板宽度，避免同名容器让外层断点提前生效。通用表单标签排除卡片开关，恢复真源36px点击区域和无额外边距；三个模块共用`FormField`，排除通用弹窗label外边距。RSS添加按原型显示名称、分组及全宽地址，仅内网地址、已信任记录或相应访问错误显示可信内网开关，后台逐跳校验始终生效；创建仅保留添加按钮，添加方式导航支持方向键和Home／End。MCP和RSS详情与技能共用`settings-layout`内的`integration-detail`包装，避免绝对定位遮挡标题；原型详情头同步共用Modal的72／60px及20px／28px规范，不能用偏移修正。UI共用规范和AGENTS构建规则同步维护。

**证据**：源码入口为`src/server/extensions.ts`及三个模块的管理器。`npm run typecheck`、`DSH_MCP_HOST_TEST=1 npm test`、`npm run build`退出0，375项测试通过、无失败或跳过，包含实际官方rc.5 MCP HTTP／stdio握手及工具调用、真实SkillRegistry读取与停用撤回、本地HTTP RSS抓取和缓存，以及原型容器与媒体宽度转换分离的不变量。连续两次构建四项产物SHA-256一致，客户端为`b4b8a0a691275ffcced5292068a0b56bd138ddce8b9ce8390e5637ea5beaf836`、1470380字符，服务端为`6933bbaeabfd4c1e8632bedb822ebd9d24068a4d788a74058d184548ee204802`；完整测试日志在`/tmp/dsh-extensions-final-tests.log`，摘要在`/tmp/dsh-extensions-final-hash-{before,after}.txt`。生成CSS保留`:scope.c`、76个workbase系列容器查询（外层56、弹窗15、其他5）、宽度型`@media`残留0、括号2048对。含共用`ScopePicker`的AST词典审计753项、缺失／重复键／模板参数错配均为0。`node docs/ui/verification/extensions/run-final.mjs`与`node docs/ui/verification/extensions/recheck.mjs`退出0，17项流程、90组矩阵、690项界面检查、1430项RSS几何、1080项标题／按钮几何及450项标题字体／颜色对照通过，源码变化与页面错误0；`final-audit.json`逐项解释演示提示32px占位和测试名称宽度，未解释差异0。标题专项探针确认20px／28px与29px图标按钮；原型标题选择器加入统计抽屉边界，避免通用复合`:is()`的分区h3规则以更高优先级覆盖。最终轮只重拍RSS阅读、MCP工具焦点及紫晶浅色750px RSS添加表单两侧关键截图，其他早期截图不作为当前证据；全部主题以本轮DOM和计算样式核对。测试只使用隔离目录，不改变用户现有技能、连接或订阅。

**遗留**：本轮不提交、不发布、不安装或重启用户桌面；真实桌面profile与外部供应商授权不能由隔离测试代替。`npm run host:check`退出1，`docs/ui/verification/host/report.md`记录的两项阻断仅为已安装`dist/index.js`、`lib/client.js`与新构建不一致，21个静态服务模块均无缺少方法，尚无已接受基线；不通过改写用户安装消除此差异。按会话注入没有当前官方公开契约，保持禁用。具体完成范围以本文件当前状态及最终验收结果为准。

### 2026-11-20 · 分组选中留白与订阅子项图标对齐

**背景**：用户指出选中分组文字紧贴底色左边缘，订阅子项图标未对齐分组文字。

**决策**：分组按钮恢复8px左内边距，与订阅子项按钮一致；在36px折叠点击区域内把16px图标靠右，保持箭头到文字的8px间距。全部订阅按钮改为20px左内边距及8px图文间隔，使全部名称保持同一左缘。依据布局规则，分组文字与子项图标均位于36+8=44px；选中底色距文字8px。

**证据**：`node /tmp/dsh-rss-reading-check.mjs`核对生成CSS的名称左内边距8px、箭头右对齐、全部订阅20px内边距及8px图文间隔，检查通过。`npm run typecheck`、`npm test`（320通过、0失败）及`npm run build`通过；生成CSS括号2046对、宽度媒体查询0、workbase容器70、RSS容器1及温暖主题保留，客户端1305877字符／1306055字节。结果见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：按prototype-craft仅静态检查，几何数值来自布局规则推导，未在浏览器测量或做视觉验收。

### 2026-11-20 · 分组单击筛选与双击重命名

**背景**：用户要求分组名称可单击筛选文章，双击再修改名称。

**决策**：移除名称strong上的单击重命名事件，分组按钮单击筛选，双击委托仅允许自定义RSS分组进入原位编辑。单击更新文章、选中状态、来源Picker及搜索范围，清除单源选择，保留导航节点，防止首次单击重绘名称导致原生dblclick丢失。折叠、菜单、F2、直接新增编辑及保存／取消不变。

**证据**：`node /tmp/dsh-rss-reading-check.mjs`VM验证分组单击过滤正文、清除单源选择、更新选中态且不替换导航、不创建名称草稿；双击自定义分组创建草稿，全部订阅及未分组不创建，检查通过。`npm run typecheck`、`npm test`（320通过、0失败）及`npm run build`通过；生成CSS括号2046对、宽度媒体查询0、workbase容器70、RSS容器1及温暖主题保留，客户端1305849字符／1306027字节。日志见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：按prototype-craft未打开浏览器；真实鼠标双击与触屏运行未验收，触屏可使用更多菜单重命名。

### 2026-11-20 · 缩小分组名称输入并调整下拉锚点

**背景**：用户指出分组编辑框过大，提供左边缘对齐三点按钮的下拉参考，并反馈分组名称悬停出现下划线。

**决策**：名称输入改为36px紧凑导航规格，宽度min(100%,12ch)，外层保持40px导航行，不改变原位保存及焦点逻辑。去掉名称hover下划线，保留行背景反馈。RSS更多菜单从右边缘对齐改为左边缘对齐触发按钮，下方5px展开，右侧越界约束在窗口内，底部不足且上方够时向上展开；其他菜单保持原定位。

**证据**：`node /tmp/dsh-rss-reading-check.mjs`在真实menu函数VM检查正常左下展开、右侧越界及底部翻转，并检查生成CSS的短输入36px和无名称下划线，检查通过。`npm run typecheck`、`npm test`（320通过、0失败）及`npm run build`通过；生成CSS括号2046对、宽度媒体查询0、workbase容器70、RSS容器1及温暖主题保留，客户端1305861字符／1306039字节。日志见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：按prototype-craft静态验收，未打开浏览器；真实菜单几何、输入框视觉及长名称编辑体验未做浏览器验收。

### 2026-11-20 · 恢复全部订阅图标并压缩箭头间距

**背景**：用户纠正上一轮移除全部订阅图标的处理，明确指出问题是折叠箭头与文字距离过大，并要求优化更多下拉框。

**决策**：只恢复全部订阅宫格图标，图标及名称共用筛选按钮，不增加第二个点击入口；分组文件夹保持省略。36px箭头点击区域保留，去掉4px列间隙及8px名称左内边距，可见间距从约22px缩至约10px。全部订阅图标与箭头占同一列、名称仍对齐。RSS更多菜单局部使用已有180px宽度，复用36px菜单项及主题，重命名／移动／删除增加现有pencil／arrow／trash图标，删除保留分隔及危险颜色，不调整其他管理菜单。

**证据**：`node /tmp/dsh-rss-reading-check.mjs`新增真实导航的全部订阅图标、RSS菜单类型及pencil／arrow／trash检查，并核对生成CSS的列间隙0、名称左内边距0与菜单180px，检查通过。`npm run typecheck`、`npm test`（320通过、0失败）、`npm run build`通过；生成CSS括号2047对、宽度媒体查询0、workbase容器70、RSS容器1及温暖主题保留，客户端1305765字符／1305943字节。完整结果见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：按prototype-craft只做静态与构建检查，未运行浏览器视觉或点击验收；正式RSS宿主能力未接入。

### 2026-11-20 · RSS分组对齐计数、菜单层级及扩展工具栏

**背景**：用户指出分组未对齐、更多按钮点击无效，要求分组文章数量，评估刷新设置位置与刷新文字，并让RSS、技能和MCP同排搜索居左限宽、按钮居右。

**决策**：分组移除重复文件夹图标，全部订阅／自定义分组／未分组共用固定折叠及更多列，中间名称附缓存总数；暂停来源缓存计入，孤立文章排除，搜索不改变分组总数，编辑退出及Picker同步数量。共用menu此前挂app、层级10低于overlay20；弹窗触发改挂当前overlay，遮罩40／菜单41，菜单Escape／Tab已处理事件不再触发全局关窗。自动刷新是低频全局配置，移至扩展配置RSS页签并统一保存，新字段缺失使用旧频率；阅读页刷新只图标，保留悬停／读屏说明和忙碌状态。三类同排工具栏搜索最大340px可收缩，首个右侧按钮自动左外边距，窄面板不强制搜索占整行。

**证据**：`node /tmp/dsh-rss-reading-check.mjs`解析5段脚本／7份JSON，VM验证有效文章分组计数、搜索不改计数、图标移除、真实group菜单挂overlay并提供重命名／删除、刷新图标及设置字段；同时回归二级阅读、分组移动与取消撤销。`npm run typecheck`、`npm test`（320通过、0失败）、`npm run build`通过。生成CSS宽度型媒体查询0、workbase容器70、RSS容器1及温暖主题保留；最终括号与产物大小见当次检查日志`/tmp/dsh-rss-reading-check.log`。

**遗留**：仅原型、规范及生成样式；按prototype-craft要求未打开浏览器，真实菜单点击／键盘、对齐及设置交互未做浏览器验收；未接入正式RSS、宿主定时任务或发布。

### 2026-11-20 · RSS文章直达二级阅读弹窗

**背景**：用户要求点击文章直接进入二级弹窗，不显示footer。

**决策**：文章点击复用integrationDetailOpen及单栏integration-detail，移除列表内并排／切换阅读区；阅读分支不生成底部操作栏，原文链接放入标题下的来源／时间摘要。正文移除与标题栏重复的标题并安全转义，仅摘要保留提示。返回沿用原抽屉恢复，按原文章ID定位rss-read按钮，避免列表重绘后焦点落到第一篇。订阅详情中的最近文章也共用无footer阅读层。

**证据**：`npm run typecheck`、`npm test`（320通过、0失败）、`npm run build`通过。`node /tmp/dsh-rss-reading-check.mjs`静态解析5段脚本与7份JSON，VM检查文章点击直达article/read、单栏返回／关闭、无dialog-footer、原文位于正文上方、安全链接及摘要／正文转义，并回归分组与取消撤销。生成CSS括号2035对、宽度型媒体查询0、workbase容器70、RSS容器1、温暖主题保留；客户端1304761字符／1304939字节。

**遗留**：按prototype-craft静态验收要求未打开浏览器，真实弹窗视觉、焦点及滚动运行仍未验收；正式RSS组件与抓取后端未接入。

### 2026-11-20 · RSS分组原位编辑、拖拽折叠与卡片工具栏

**背景**：用户提供当前RSS布局及侧栏参考，明确要求分组直接新增并编辑、名称点击重命名、悬停竖向更多菜单删除、分组及子项拖拽、分组折叠、文章卡片，以及搜索／按钮同排去掉范围标题与数量。

**决策**：在现有RSS阅读分支迭代，不增加配置弹窗。分组创建唯一默认名后定位输入，名称Enter／失焦保存、Esc取消，失败保留草稿；失焦保存只替换当前名称节点，保留相邻菜单与来源节点。独立箭头折叠，三点菜单悬停／聚焦显示且触屏常显，删除分组把来源转入未分组。feedGroups及feeds数组持久保存手动顺序，rssCollapsedGroups保存折叠；原生拖拽处理分组上下插入、来源组内和跨组移动，不按启用状态或安装时间再次排序。菜单提供上下移／移动到分组替代。文章采用共享10px卡片圆角及12px间隔；搜索、刷新、设置和当前来源菜单同排，窄面板用有名称的图标按钮。

**证据**：`docs/ui/ui-directions.html`的integrationRssNavigation、integrationRssGroupFinish、integrationRssAddGroup、integrationRssDeleteGroup、integrationRssFoldGroup、integrationRssMove及bindIntegrations拖拽事件。`node /tmp/dsh-rss-reading-check.mjs`解析5段脚本、7份JSON，保留上一轮文章／阅读／撤销回归，新增分组创建／重名／保留草稿／取消／失败、删除保留来源及文章、折叠、分组及来源排序／跨组／失败回滚／菜单移动、单行工具栏与事件接线检查。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过；客户端1305984字符／1306162字节，生成CSS括号2049对、宽度型媒体查询残留0，workbase容器70处、RSS容器3处，温暖主题保留。完整输出见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：原生拖拽及名称节点更新只经源代码审阅与VM状态检查，按指定原型插件约束未开启浏览器／截图，不声明真实拖拽、触屏及视觉验收通过。仍未接入正式RSS抓取或宿主；未安装、重启、提交或发布。

### 2026-11-20 · RSS我的订阅改为文章浏览与工作台阅读

**背景**：用户指出订阅源卡片无法直接浏览标题、摘要及阅读文章，并确认采用分组／来源导航、文章列表、按需阅读区和可撤销取消订阅的方案。

**决策**：在现有主HTML的RSS subscriptions分支原位迭代，复用集中示例数据、Menu、Picker、Toast及主题，不另建工作台或接入真实后端。阅读层使用workbase-rss容器查询，1100px及以上列表／正文并排，以下切换正文，650px以下使用分组及来源Picker；配置详情及推荐卡仍复用原流程。源暂停保留缓存，取消后保存快照供30秒撤销，重复URL拒绝恢复、原分组被删除时转入未分组。刷新异步桩保留失败缓存并检查来源身份、地址及启用状态；原文使用安全文章链接，示例地址不伪装真实访问。未新增已读／收藏或运行时依赖。

**证据**：`docs/ui/ui-directions.html`的integrationRssPanel、integrationRssResults、integrationRssReader、integrationRssCancel、integrationRssUndoCancel及integrationRefreshFeeds；`node /tmp/dsh-rss-reading-check.mjs`解析5段脚本、7份JSON，检查聚合搜索／排序、暂停缓存、正文转义／摘要、安全链接、取消／撤销／存储失败／冲突／过期，以及刷新范围／失败／迟到隔离和动作接线。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1303655字符／1303833字节。生成CSS括号2021对，宽度型媒体查询残留0，workbase容器查询70处、workbase-rss阅读容器查询3处，温暖主题保留。输出见`/tmp/dsh-rss-reading-{check,typecheck,test,build}.log`。

**遗留**：仍为本地交互原型，未接入RSS抓取、正式组件或定时任务。定向检查使用VM状态桩，不代表真实浏览器布局／键盘／菜单定位已验收；按指定原型插件要求未开启浏览器或截图。未安装、重启宿主、提交或发布。

### 2026-11-20 · RSS布局与交互对齐MCP

**背景**：用户要求RSS的布局与交互也和MCP保持一致。

**决策**：添加订阅使用添加／导入两项左侧菜单，已有订阅、编辑、分组、导出及文章共用单栏详情；状态、分组、检查时间和刷新／单源导出放在标题下，底部编辑／移除。推荐卡直接配置，保存留详情；保留身份、安装时间及地址未变时的检查结果。我的订阅保留自定义分组操作，标题区提供批量OPML导出；导入支持文件及粘贴自动预览、独立草稿、确认去重和过期读取隔离。

**证据**：`docs/ui/ui-directions.html`的integrationDetailOpen、integrationFinishDetail、integrationDetailSave、integrationRssAddTab、integrationReadRssFile、integrationImportConfirm及integrationOpml。`node /tmp/dsh-rss-check.cjs`解析5段脚本和7份JSON，核对两项左栏、单栏、保存留详情／身份／安装时间、失败草稿、确认去重、OPML转义／单源、排序、文件格式／2 MB／BOM／迟到隔离和候选分组；技能／MCP既有回归通过。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1298190字符；CSS括号1963对、宽度媒体查询残留0、workbase容器查询74处、温暖主题保留。命令输出见`/tmp/dsh-rss-{check,typecheck,test,build}.log`。

**遗留**：仅主HTML原型与文档，正式RSS组件及抓取未接入；定向检查的XML节点为桩，不代表浏览器DOMParser已验收。未进行浏览器视觉、真实文件选择界面及宿主验收，未安装、重启或发布。

### 2026-11-20 · 添加技能使用左栏并显示安装路径

**背景**：用户要求添加技能的创建／上传菜单改为左侧边栏，将保存来源优化为安装位置，选项使用已添加技能来源的路径。

**决策**：添加技能和MCP添加共用integration-detail-nav及既有200px／160px／650px以下横排响应式，两项方式菜单不混入正文分区；已有技能详情／编辑和市场添加继续单栏。创建／编辑／市场添加通过integrationSkillInstallSelect显示全部已登记来源路径，只读来源标注并禁用，范围切换继续限制全局／项目可用位置。source保存稳定来源ID，来源改名不改变路径或目标；默认设置同步改为默认安装位置并显示可写全局路径，上传继续使用已保存默认值。

**证据**：`docs/ui/ui-directions.html`的integrationFinishDetail、integrationSkillInstallSelect、integrationSkillScopeSync、integrationDetailSave及workspaceSettings。`node /tmp/dsh-skill-sidebar-check.cjs`解析5段脚本及7份JSON，核对创建／上传两态左栏tablist、data-single=false、两项按钮位于内容列之前且无顶部页签，已有技能及市场仍单栏；路径取代来源名称、完整title、只读选项禁用及保存拒绝、自定义可写位置保存来源ID、范围切换可用位置和默认设置路径通过。原独立草稿、上传读取边界、双向范围多选、标签、MCP及市场回归通过。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，构建报告客户端1298190字符；生成CSS括号1963对、宽度媒体查询残留0、workbase容器查询74处、温暖主题保留。日志为`/tmp/dsh-skill-sidebar-{check,typecheck,test,build,css}.log`。

**遗留**：仅主HTML原型及文档，安装位置仍为浏览器演示，不执行真实目录写入或技能安装；未进行浏览器视觉及真实宿主验收，未安装、重启或发布。

### 2026-11-20 · 技能与MCP共用双向互斥范围多选

**背景**：用户要求MCP全局已选时仍能直接选择项目并清除全局，同时将技能应用范围改为相同逻辑，移除独立应用项目字段。

**决策**：抽出integrationRangeScopeSelect／Sync供技能和MCP共用，单个下拉包含全局和项目，全局及有效项目始终可选；用本次选择前的scope判断新选全局或新选项目，分别清空项目或全局，项目仍可多选。技能创建／上传／市场安装／编辑均移除应用项目行，范围与来源保持同排；来源随范围同步，标签及+N复用已有尺寸。隐藏scope与projectIds继续保存草稿，不另建记录或改变宿主契约；选全局立即清空项目选择草稿，已有保存记录在提交前保持不变。

**证据**：`docs/ui/ui-directions.html`的integrationRangeScopeSelect／Sync、integrationSkillScopeSelect／Sync与refreshProjectSelection。`node /tmp/dsh-range-check.cjs`解析5段脚本与7份JSON，核对技能及MCP实际共用菜单在全局后直接点击／方向键选项目、选全局清空项目、多项目选择、空选门禁、技能保存来源同步及草稿恢复；创建／编辑／上传／导入多项目持久化、身份／安装时间保持、保存失败回滚、来源与市场数据源、MCP左栏及框内标签回归通过，技能范围输出无独立应用项目字段。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过；构建报告客户端1298190字符，生成CSS括号1963对、宽度媒体查询残留0、workbase容器查询74处、温暖主题保留。日志为`/tmp/dsh-range-{check,typecheck,test,build,css}.log`。

**遗留**：仅主HTML原型与文档，未连接真实宿主或执行技能安装及MCP连接；未进行浏览器视觉验收，未安装、重启或发布。

### 2026-11-20 · MCP作用域支持全局互斥的项目多选

**背景**：用户要求MCP作用域支持多个项目，选全局时不能选择项目，已有项目后选择全局须清空项目。

**决策**：创建、编辑、市场配置和导入共用一个作用域多选下拉；全局立即清空项目并禁用项目选项，取消全局后可多选。复用技能的框内项目标签及+N、共用菜单点击和键盘规则；菜单打开期间重新读取可选项，避免取消全局后键盘仍沿用旧禁用列表。浏览器连接数据统一scope与projectIds，旧单项目兼容迁移，项目列表按包含关系展示且全部连接不重复计数；身份及安装时间保持。空选及不可用项目阻止提交，添加连接／导入配置仍保留左栏与独立草稿。

**证据**：`docs/ui/ui-directions.html`的integrationMcpScopeSelect／Sync／FormTargets、integrationDetailSave、integrationImportPreview／Confirm、integrationRecords和openComposerPicker。`node /tmp/dsh-mcp-multiscope-check.cjs`提取实际函数，验证全局禁用与清空、取消全局启用、双项目创建／编辑／导入、空选／非法／归档门禁、草稿恢复、旧scope兼容、项目包含关系及计数、全局编辑及导入清空绑定、保存失败回滚；实际菜单点击同步aria-disabled，方向键可达新启用项目，End跳过禁用项。原技能、市场数据源、MCP左栏及上传回归通过。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，构建报告客户端1298190字符；生成CSS括号1963对、宽度媒体查询残留0、workbase容器查询74处，温暖主题保留。日志为`/tmp/dsh-mcp-multiscope-{check,typecheck,test,build,css}.log`。

**遗留**：仅主HTML原型及文档，未改宿主接口或执行实际MCP连接；未进行浏览器视觉或真实宿主验收，未安装、重启或发布。

### 2026-11-20 · 添加连接方式改用左侧菜单

**背景**：用户将添加连接／导入配置的方式导航位置改为左侧栏。

**决策**：仅addMcp使用既有integration-detail-nav，按钮及选中态共用详情导航，布局沿用200px／160px及650px以下横排响应式。两项导航放在内容列之前，技能添加仍使用顶部页签，已有MCP详情仍为单栏。添加页面跳过自动正文分区导航生成，切换继续调用原mcp-add-tab并保留独立草稿与过期读取保护。

**证据**：`docs/ui/ui-directions.html`的integrationFinishDetail生成两项左栏按钮、将addMcp排除单栏条件，并以`nav&&!adding`阻止混入正文分区。`node /tmp/dsh-sidebar-check.cjs`提取真实函数核对添加及导入两态的data-single=false、左栏tablist、按钮位于内容列之前、无顶部integration-add-tabs；原技能顶部页签、已有MCP单栏、草稿／上传及数据源回归同步通过。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，构建报告客户端1298094字符，未改样式生成逻辑或引入依赖；日志为`/tmp/dsh-sidebar-{check,typecheck,test,build}.log`。

**遗留**：仅主HTML原型与文档；沿用窄面板导航响应式，未进行浏览器／截图或真实宿主验收，未安装、重启或发布。

### 2026-11-20 · 技能市场添加数据源并收窄搜索框

**背景**：用户要求技能市场提供添加数据源按钮，技能来源与技能市场的搜索框不要撑满内容区，连接添加弹窗顶部改为添加连接／导入配置。

**决策**：技能市场搜索旁增加36px添加数据源按钮，打开共享单栏弹窗填写名称及目录URL，并可展开查看已有源。skillMarketSources与本地目录sources和MCP marketSources分离；名称及规范化地址去重，保存失败保留输入，原型不请求远端目录或伪造加载候选。两页工具栏通过data-compact-search使用340px上限，窄面板自然收缩或换行；不改其余管理页搜索宽度。连接顶部显示添加连接／导入配置，内部create键、两份草稿与认证流程保持。

**证据**：`docs/ui/ui-directions.html`的integrationSeed、integrationPanel、integrationDetailRender／Save／FinishDetail及bindIntegrations。`node /tmp/dsh-market-check.cjs`解析5段脚本与7份JSON，核对按钮接线、单栏表单、空名称／重复名称与地址／无效URL门禁、独立保存及回读、保存失败保留输入、编辑身份保持、已配置源列表、两页340px上限与其他页不变；原有技能、MCP、上传及项目标签回归同步通过。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，构建报告客户端1298094字符，比上一轮增加131字符；生成CSS括号配平、宽度媒体查询残留0、workbase容器查询74处，温暖主题及340px搜索规则保留。日志为`/tmp/dsh-market-{check,typecheck,test,build}.log`，无新增运行时依赖。

**遗留**：本轮仅主HTML原型及文档，数据源配置只保存浏览器，不接真实目录或宿主服务；按prototype-craft约定未浏览器／截图验收，未安装、重启或发布。

### 2026-11-20 · MCP菜单与弹窗对齐技能交互

**背景**：用户要求将MCP各菜单与弹窗内容对齐已经调整过的技能交互，既有MCP仍有启停分组、市场分类栏、分区侧栏及独立导入导出菜单。

**决策**：菜单改为我的连接／市场来源／MCP市场，连接按全局与项目分组、启用在前并按安装时间倒序；保留MCP单项目scope，不扩大为技能多项目契约。所有MCP详情复用单栏，市场卡片直接进入配置表单；连接摘要放标题下，导出与异常重连／授权沿用技能辅助文字动作，底部保留编辑及原移除入口。添加连接用创建／导入顶部页签及独立草稿，JSON文件与粘贴自动预览，重复保留原记录；文件2 MB上限、更晚选择／切换／关闭丢弃过期结果。市场来源复用技能来源的非详情卡片及原位改名，URL不随改名改变。

**证据**：`docs/ui/ui-directions.html`的integrationMenus／Groups／Records／DetailRender／FinishDetail、integrationMcpAddTab、integrationReadMcpFile、integrationConnectionExport及integrationSourceFinish。`node .agents/worktrees/mcp-check.cjs`解析5段脚本、7份JSON，提取真实函数核对MCP三个菜单、范围分组与排序、五类详情单栏、双页签、市场预填配置、摘要操作、创建／编辑／OAuth身份与安装时间保持、草稿独立、导入去重与超时默认值、无效JSON／地址、文件大小及迟到读取、来源取消／保存失败回滚；技能与项目标签旧回归同步通过。`npm run typecheck`、`npm test`（320/320）及最终`npm run build`通过，构建报告客户端1297963字符；生成CSS括号配平、宽度媒体查询残留0、workbase容器查询74处、温暖主题保留。完整日志为`/tmp/dsh-mcp-{check,typecheck,test,build}.log`，验证脚本位于被忽略的临时目录。

**遗留**：仅主HTML原型与文档；没有接入正式React技能／MCP管理及真实MCP服务。按本轮prototype-craft约定未进行浏览器／截图验收，静态DOM桩不代表真实像素或宿主行为验收；未安装、重启或发布。

### 2026-11-20 · 添加技能同步单栏并将项目标签收进选择框

**背景**：用户要求将市场添加弹窗的布局优化同步到添加技能入口，并把已选项目显示在选择框内，超出区域的项目以+N表示。

**决策**：创建／上传方式从左栏改为顶部settings-subtabs，内容沿用data-single及既有留白；创建与编辑共用市场的名称／说明、范围／来源两排列，项目选择和正文占整行。项目名称复用rules-project-tag放进40px主题下拉，不在框下重复展示。用真实内容宽度、标签宽度及数字标签宽度计算可见项，剩余显示+N，完整名称保留title与aria-label；选择变化、字体就绪及ResizeObserver分别触发测量，按选择签名避免重复绑定重建，控件移除后断开观察。选中数据、草稿和多选菜单逻辑保持原契约。

**证据**：`docs/ui/ui-directions.html`的integrationDetailRender／FinishDetail、integrationSkillScopeSelect／Sync、projectSelectionVisibleCount、measureProjectSelection、refreshProjectSelection与cleanupProjectSelectionObservers。`node /tmp/dsh-skill-check.cjs`解析五个脚本与七份JSON，核对创建字段排序、顶部页签与单栏；提取真实函数并使用宽度桩验证10项选择在246px区域显示4项及+6、130px显示1项及+9、536px显示全部，以及选择变化、空值、完整读屏、重复绑定不重建和卸载清理。`npm run build`、`npm run typecheck`及`npm test`（320/320）通过，客户端1297963字符；生成CSS括号配平、宽度媒体查询残留0、workbase容器查询74处、温暖主题与标签hidden规则保留。日志在`/tmp/dsh-project-chips-{check,typecheck,test,build}.log`。

**遗留**：仅原型与文档，未接正式React技能页或真实目录能力；按prototype-craft约定未浏览器／截图验收，宽度桩结果不代表真实像素验收。不安装、重启或发布。

### 2026-11-20 · 技能市场添加弹窗改为全宽表单

**背景**：用户提供市场添加截图，要求移除左侧基本设置／技能正文导航并优化内容排布；已有单栏条件仅覆盖受管技能，遗漏skill-market。

**决策**：将市场添加纳入既有data-single布局，复用内容留白及650px单列断点。名称／说明和范围／来源各自同排，项目多选／标签与正文占整行；通过范围字段的可选配对插槽调整市场表单顺序，创建／上传和既有编辑顺序保留。市场候选不呈现已安装状态摘要或导出，底部统一取消／添加技能，预填、范围门禁、默认配置和保存仍走原流程。

**证据**：`docs/ui/ui-directions.html`的integrationSkillScopeSelect、integrationDetailRender与integrationFinishDetail。`node /tmp/dsh-skill-check.cjs`静态解析五个脚本及七份JSON，提取真实函数核对市场预填、字段顺序、取消／添加操作、read／edit两态无导航／状态摘要／导出且保留顶部返回／关闭，并回归原技能和扩展配置流程。`npm run typecheck`、`npm test`（320/320）及`npm run build`通过，客户端1297575字符；日志在`/tmp/dsh-market-{check,typecheck,test,build}.log`。

**遗留**：仅调整原型与需求、UI规范、开发日志；按用户指定prototype-craft技能未进行浏览器或截图验收，不安装、重启或接入真实技能服务。

### 2026-11-20 · 新增扩展配置并移除技能分类字段

**背景**：用户要求添加技能与MCP扩展配置，并删除没有使用场景的技能分类字段。

**决策**：在设置的项目配置后加入扩展配置，复用技能／MCP二级页签和统一保存。技能默认全局来源仅列可写目录，新增启用策略作用于创建、市场安装及上传，JSON显式状态优先；停用中转位置展示示例和原型反馈，实际宿主位置待接入确定。MCP默认注入方式、整数秒超时及重连接入新增与导入，同时允许单连接覆盖；已有记录按自身值保留，旧连接缺失字段补历史默认值，导出带回这些非敏感字段。技能分类从表单、新增保存、卡片摘要和生效判断移除，旧数据不清理；RSS分组及MCP市场分类保留。

**证据**：`docs/ui/ui-directions.html`的defaultExtensionConfig／extensionConfig、integrationDefaultSkillSource／ConnectionDefaults、workspaceSettings／saveWorkspaceSettings、integrationDetailRender／Save、integrationImportPreview及selectExtensionSettingsTab。`node /tmp/dsh-skill-check.cjs`通过五个脚本与七份JSON解析，核对只读／缺失来源回退、技能创建与既有启用状态保留、分类不阻止生效、导入显式值优先、MCP新旧默认值、超时门禁、保存失败配置回滚与草稿保留，以及设置模板的唯一ID和ARIA关联。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1297575字符。curl下载现有63644端口预览后cmp与真源一致；完整日志在`/tmp/dsh-extension-{check,typecheck,test,build}.log`。

**遗留**：只修改原型及需求、UI规范、开发日志；正式React扩展配置、技能目录移动和MCP生命周期仍未接入。未进行浏览器视觉验收、安装、重启或发布，示例目录不代表实际存在。

### 2026-11-20 · 技能应用范围互斥并支持项目多选

**背景**：用户确认技能仅选择全局或指定项目，指定项目可同时应用于多个项目，要求按此方案修改交互。

**决策**：创建、上传、市场安装及编辑共用应用范围字段与项目多选；多选复用普通主题下拉及共用选项菜单，选择后保持展开，标签复用项目规则。一条技能使用scope与projectIds记录统一正文及启停，旧单项目标识兼容迁移，保留ID、安装时间和原启用状态。项目列表按包含关系筛选，全部项目不重复计数；详情摘要显示范围与项目名称。全局隐藏项目选择但保留未提交草稿，保存全局时清空生效绑定；指定项目校验至少一个可用非归档项目。范围切换只更新同一演示记录，同名新增拒绝、上传跳过，已有同名数据不自动合并。MCP继续使用单项目作用域。

**证据**：`docs/ui/ui-directions.html`的integrationSkillProjectIds／ScopeName／Targets／FormTargets／ScopeSelect／ScopeSync、integrationRecords、integrationDetailSave、integrationImportPreview／Confirm及openComposerPicker。`node /tmp/dsh-skill-check.cjs`通过五个脚本及七份JSON解析，核对旧范围读取、全局／多项目保存与切换、全局隐藏并保留项目草稿、来源随范围切换、多选减少绑定、项目分组去重、空／归档／失效项目门禁、同名拒绝、保存失败回滚、JSON上传多项目与既有技能交互。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1297575字符；curl后cmp确认现有预览与真源一致。完整日志在`/tmp/dsh-skill-{check,typecheck,test,build}.log`。

**遗留**：仅原型与文档；真实多项目安装、正文同步、范围迁移事务和停用中转目录仍未接入，不宣称Agent生效或文件已移动。未进行浏览器视觉验收、安装或重启。

### 2026-11-20 · 技能来源直接选择目录并在卡片原位改名

**背景**：用户要求添加路径直接选择目录、选择后显示卡片并定位名称编辑，来源卡片不进入详情，悬停显示编辑图标，名称下展示路径。

**决策**：复用现有示例目录选择菜单，选择后立即保存来源并清空搜索以定位新卡片，默认目录名、同名附简短编号，同路径只定位已有记录。来源卡片移除整卡链接覆盖层及悬停阴影，保留启停开关；名称使用原位40px输入，Enter／失焦保存、Esc取消，中文输入法确认不提交，空名称、超过80字符或同名就地提示。草稿单独保留，失败及启停重绘不丢输入；重命名只改显示名称，保留路径、身份、可写策略与启停。路径沿用12px辅助文字及完整值悬停提示。

**证据**：`docs/ui/ui-directions.html`的integrationSourceTitle／Rename／NameError／Finish／Add、integrationRow、openDemoDirectoryPicker及目录选择事件。`node /tmp/dsh-skill-check.cjs`核对来源卡片无详情入口、路径展示、目录新增／去重、同名编号、名称校验／保存／取消、存储失败回滚及草稿保留，并继续通过五个脚本、七份JSON和原有技能交互逻辑检查。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1297575字符；curl后cmp确认现有预览与真源一致。完整验证日志位于`/tmp/dsh-skill-{check,typecheck,test,build}.log`。

**遗留**：仅HTML原型和文档更新，目录选择为示例，不读取或写入本机技能目录；真实宿主目录选择、realpath去重和正式组件尚未接入，未做浏览器视觉验收、安装或重启。

### 2026-11-20 · 技能导航仅保留四项并移除回收站菜单

**背景**：用户确认当前回收站缺少使用场景，要求技能页仅保留全局技能、项目技能、技能来源和技能市场。

**决策**：从integrationMenus.skills移除回收站入口，同步PRD、UI规范及当前实现描述；保留历史回收记录兼容，不扩大为数据清理。创建／上传与详情单技能导出沿用已确认交互。

**证据**：`docs/ui/ui-directions.html:1843`定义精确四项导航；`node /tmp/dsh-skill-check.cjs`核对菜单名称与顺序，并通过五个脚本、七份JSON解析及既有技能交互逻辑检查。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1296192字符；curl读取`http://127.0.0.1:63644/ui-directions.html`后用cmp确认预览与真源一致。验证完整输出在`/tmp/dsh-skill-{check,typecheck,test,build}.log`。

**遗留**：本轮仅更新HTML原型与文档，未接入真实技能管理或修改宿主数据；未进行浏览器视觉验收、安装或重启。

### 2026-11-20 · 技能摘要复用待办小字并将单项导出收至详情

**背景**：用户要求技能详情header下方状态和作用域与待办详情小字保持一致，并授权判断回收站、导入导出菜单和批量导出的必要性。

**决策**：直接复用todo-detail-summary与todo-detail-meta，把状态／作用域固定在header下方，上16px、左右24px（窄面板18px）、12px／20px、13px图标，移除重复技能名与摘要横线；正文同步对齐。保留回收站作为恢复入口，上传已承担导入，移除技能导入导出菜单，单技能分享用摘要右侧12px「导出技能」，底栏仍仅编辑；批量迁移没有本轮明确场景，不增加独立批量导出UI。导出.md含name／description头部和正文，不打包关联文件，JSON引号及换行由受限文本解析往返，不执行YAML表达式。

**证据**：`docs/ui/ui-directions.html`的integrationMenus、integrationFinishDetail、integrationSkillMarkdown、integrationSkillField与integrationExportSkill；`node /tmp/dsh-skill-check.cjs`完成五个脚本与七份JSON解析，核对摘要位置、菜单保留／移除、单技能下载且详情身份不变，以及含引号／换行说明的导出上传往返。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1296192字符；curl下载预览页后用cmp确认与当前真源一致。临时验证脚本和输出保存在/tmp，不入仓库。

**遗留**：仍为HTML原型，无真实技能文件写入及宿主接线；未进行浏览器视觉验收、安装或重启。回收站恢复流程沿用原演示，批量导出未新增。

### 2026-11-20 · 精简技能列表详情并拆分创建与上传

**背景**：用户在当前预览中要求移除技能状态筛选，开启技能优先并按安装时间排序，详情去掉左侧分区与多余底栏按钮，添加技能改成创建／上传两个一级菜单。

**决策**：继续只改视觉真源。全局／项目列表按开关状态、安装时间降序排列，编辑和启停不重置安装时间；旧演示记录补确定性时间。技能详情及编辑单栏，查看底栏仅编辑技能，第三方只读与已回收记录禁用编辑并说明原因，回收站卡片仍可恢复。创建与上传分别保存草稿，上传.md／.json后自动解析与同名去重，作用域变化重新预览；文件读取使用递增标识与详情身份判定，阻止过期读取覆盖后续选择，读取中禁用上传、失败保留原内容。文件名用textContent，正文转义后预览；不接入本机技能写入或宿主提供器。

**证据**：`docs/ui/ui-directions.html`的`integrationRecords`、`integrationFinishDetail`、`integrationSkillAddTab`、`integrationReadSkillFile`及创建／导入确认时间字段。`node /tmp/dsh-skill-check.cjs`解析五个执行脚本与七份JSON，并核对排序、单栏、双菜单、Markdown／JSON解析、同名跳过、安装时间、过期读取与失败保留；临时脚本不入仓库。`npm run typecheck`、`npm test`（320/320）、`npm run build`通过，客户端1295712字符。共用规格与需求同步到UI-DESIGN第0节、PRD第10节。

**遗留**：仅HTML原型及生成样式，正式插件仍为原四卡，真实技能目录、技能提供器与生效策略未接入；未进行浏览器视觉验收、安装或重启宿主。

### 2026-11-20 · 安装并重启主题映射新版

**背景**：主题名称／顺序／默认值及跟随平台映射完成后，用户明确要求安装、重启。

**决策**：重新构建并打包当前1.0.4，核对当次包白名单及内容后，通过官方desktop CLI remove/add离线安装；重启前核对无桌面及宿主进程，使用系统open启动。无新增源码变化，不重复已通过的全量测试。

**证据**：构建与打包日志见`/tmp/wb-theme-install-{build.log,pack.json,pack.log}`；六项包内容与工作区一致，五类指定敏感模式无命中，见`/tmp/wb-theme-install-package-check.json`。包555662字节，SHA-256 `3a0c752b6c8f070917590f5588e715e9528bf56319c13b343c126cdf4ebb67b2`。官方remove/add退出0，日志见`/tmp/wb-theme-install-{remove,add}.log`；六项安装文件逐字节一致，客户端SHA-256 `d05410f4e38d4825918ab5d00eb54db8f4ffce33981f8a219f1983436a0b0f2c`。`/tmp/wb-theme-install-startup.json`记录桌面52730、宿主52789及其父进程52730，`lsof`确认127.0.0.1:51281监听，未认证GET `/`返回401。

**遗留**：安装日志保留既有pnpm配置及peer依赖提示，未修改或豁免。验证覆盖包内容、安装一致性和服务启动，不等于真实宿主主题视觉验收；未提交或发布。

### 2026-11-20 · 完善跟随平台主按钮及选中颜色继承

**背景**：跟随模式仅继承六类基础颜色，主按钮及选中仍使用内置值；缺少宿主令牌时深色背景回退为白色。用户批准分别映射宿主语义颜色及修正回退。

**决策**：主按钮使用button-primary-fill／label-primary-foreground／button-primary-hover，强调色独立引用state-business-primary；强调选中底色用state-business-tertiary、文字用label-primary，避免与底色相近的强调文字。焦点、控件线、开关及成功／危险分别接入官方令牌，缺失时复用当前明暗内置配色；未确认警告令牌不猜测。配色直接引用CSS变量，无新增监听或依赖。共享悬停、开关及通知规则修改视觉真源，原型映射与正式实现同步。

**证据**：官方令牌核对实际app.asar内`dsh-client-ui-theme/src/styles/design-platform.css`，按钮／开关用途对照SDK的`Button.module.css`与`Switch.module.css`。`test/theme.test.ts`新增两项回归先失败，证据为`/tmp/wb-follow-red.log`（按钮仍为#3566cf、深色背景#fff）；修复后4项主题测试通过，`npm run typecheck`、320项全量测试通过。`/tmp/wb-follow-prototype.log`记录5段脚本语法、明暗两种模式21项映射一致及切换独立主题清理覆盖；该检查也定位并统一原型深色muted回退。连续两次`npm run build`四项产物哈希一致，见`/tmp/wb-follow-hashes-{first,second}.txt`。客户端1295203字节，SHA-256 `d05410f4e38d4825918ab5d00eb54db8f4ffce33981f8a219f1983436a0b0f2c`。

**遗留**：本轮未安装、重启或执行浏览器视觉／真实宿主主题切换验收。不同平台皮肤对公开语义令牌的覆盖范围仍以各皮肤实际提供值为准。

### 2026-11-20 · 统一主题四字名称并默认柔和紫晶

**背景**：用户确定五个主题的新名称，要求独立配色按柔和紫晶、清新森林、暖纸阅读、经典湛蓝排序，默认柔和紫晶。

**决策**：保留跟随平台并置于末尾，仅更新展示名称、顺序和初始默认值，不重命名存储标识或迁移用户已保存的选择。正式客户端兜底与主／独立原型初始化、重置同步为violet，英文词典同步；主题令牌与明暗机制保持原行为。

**证据**：`npm run typecheck`、`npm test`（318项）及`npm run build`通过，日志为`/tmp/wb-theme-{typecheck,tests,build}.log`。React静态渲染核对五项顺序、violet选中，`stateSchema.parse`逐一验证五种已存主题标识；`node:vm.Script`编译主原型5段脚本，提取主themeChoices与独立DB.themes核对一致。实现见`src/client/Settings.tsx`、`src/client/Workbase.tsx`及`src/shared/model.ts`，视觉真源为`docs/ui/ui-directions.html`；客户端`wc -c lib/client.js`为1294261字节。

**遗留**：本轮未安装或重启宿主，静态检查不等于真实宿主视觉验收。跟随平台的既有宿主颜色继承范围没有扩展。

### 2026-11-20 · 按用户要求再次安装并重启已有会话版

**背景**：用户在已有会话门禁实现完成后再次明确要求安装并重启。

**决策**：重新构建当前源码、按当次包内容核查后正常退出，使用官方desktop CLI离线remove/add重装，再启动桌面。无源码变化，不重复全量测试。

**证据**：`npm run build`与`npm pack --ignore-scripts --pack-destination /tmp --json`成功；包554836字节，SHA-256 `491f8874d3bc921be9050bbbbfb265bf50d13303dabb8124086bf1ee57426961`，客户端SHA-256 `bee0d5d32fc830799a2b1de5429218531e65f748f60778f18b39662e36873a32`。六项白名单、内容与安装文件一致，指定敏感模式无命中。官方CLI remove/add成功，`ps`确认旧进程退出，新桌面42799／宿主42832存在；`lsof`确认127.0.0.1:59727监听，未认证GET `/`返回401。

**遗留**：本次验证范围是构建、打包、安装与服务启动，不代表真实右栏界面或工具交互已验收。未提交或发布。

### 2026-11-20 · 会话右上角调整为工作台与侧边栏顺序

**背景**：用户要求新会话和历史会话右上角的按钮位置互换，顺序为「工作台｜侧边栏」。

**决策**：仅调整styles.css宿主适配，保留公开常驻导航插槽和官方corner。标题行使用subgrid共享标题、工具、工作台、corner四列，明确排除contents插槽包装；分隔线改为工作台后的伪元素。标题局部容器承担原有宽度查询，标题行继续保留macOS控件预留。

**证据**：npm run typecheck、npm test（318项）、npm run build通过。使用已安装宿主conversation客户端CSS及正式styles.css进行Chrome隔离几何检查，360／768／1440px三种宽度的无绑定、空会话、历史会话共9组通过；有侧栏入口时两按钮边缘相距17px（8+1+8），同排等高28px，标题与页签无重叠。现有client-entry布局断言同步。

**遗留**：未安装或重启桌面，未验证真实宿主；隔离检查只覆盖官方标题结构及本次几何顺序。

### 2026-11-20 · 右栏仅复用已有可用会话并隐藏无会话入口

**背景**：用户认为打开工具时产生空会话不自然，最终确认无可用会话隐藏侧栏按钮，有可用会话优先复用上次目标，否则最近会话。

**决策**：移除右栏connectWorkspace接线，禁止创建空会话；用官方列表成员、项目归属、全局归档集合、header.cwd与workingDirectory筛选已有会话，不限制blank。未打开会话只通过官方refreshProjections检查，不启动迁移、不持有引用；点击后才retain并再验证。上次目标只保存在当前插件生命周期内并重新核验。会话新增、归档、删除与目录变化重算入口，失效目标收起，其他候选不自动打开。沿用官方右栏与后台Tab资源，未自建项目工具栏。

**证据**：`test/project-sidebar.test.ts`新增无候选、上次／最近选择、官方成员与有效目录筛选、等待期间失效、后台Tab资源及投影检查合并回归；旧实现先出现无candidates、缺少uiWorkspace无法安装的失败（`/tmp/sidebar-existing-red.log`）。`test/project-sidebar-entry.test.ts`覆盖无会话隐藏按钮与分隔符、首次新增后显示及删除后再隐藏；正式main接线断言点击后connectWorkspace调用仍为0。`npm run typecheck && npm test && npm run build`通过318项；再构建一次四项哈希一致。主原型脚本经Node vm语法检查，并执行入口的无会话／新增／归档／目录不符／空场景／主页判据验证。包大小、摘要与门禁见当前状态；官方CLI离线remove/add安装成功，旧宿主退出后正常重启。

**遗留**：未知、迁移必需或失败的有效目录不显示入口；只读检查完成且目录匹配后才出现。上次目标不跨客户端重载保存。安装六项文件与工作区一致，重启桌面41259、宿主41304，实际监听127.0.0.1:57796，未认证GET `/`返回401；这仅证明服务响应，真实宿主界面、Git、文件及终端交互未验收。

### 2026-11-20 · 修复详情header右栏入口被隐藏

**背景**：安装延后连接版后，用户反馈进入项目详情没有显示侧边栏按钮。

**决策**：不放宽能力门禁。官方children只能有一个存活声明所有者，重复注册既会失败，直接删children又失去Tab渲染授权；因此保留官方Root注册及注入，仅可逆适配公开component内的前台／视图读取。添加不胜出席位触发官方renderer重新读取，卸载恢复组件；mounted兼容读桥及点击后连接沿用。接线测试使用官方SlotCore代替未实现声明校验的宽松替身。

**证据**：`docs/ui/verification/harness-source/index.ts:236-243`记录官方Root拥有`rightbar.session`；实际宿主`dsh/docs/subsystems/slots.zh.md`的“声明与生命周期”规定唯一存活owner。`node_modules/@deepseek-ai/dsh-client-ui-slots/lib/index.js:191-194`拒绝重复children。`npx tsx --test test/project-sidebar-entry.test.ts`在修复前断言available为true时实得false（`/tmp/sidebar-red.log`），修复后通过。`npm run typecheck && npm test && npm run build`通过313项，第二次构建四项产物SHA-256一致；客户端大小与摘要见当前状态。`npm pack --ignore-scripts --pack-destination /tmp --json`包六项白名单一致且指定敏感模式无命中；官方desktop CLI remove/add离线安装成功，安装六项一致；正常退出后`open -a "DeepSeek Harness"`启动桌面30770与宿主30807。

**遗留**：可写公开component仍是rc.5兼容适配，不等于官方提供项目目标注册能力；升级优先替换为等价接口。宿主30807本次实际监听127.0.0.1:50066（重启后端口变化），未认证GET `/`返回401，仅确认服务响应；测试与文件一致性不证明真实界面、Git、文件及终端交互已验收。

### 2026-11-20 · 安装延后连接版并重启桌面

**背景**：用户要求安装并重启已完成的“点击右栏入口后再连接会话”代码。

**决策**：重新构建本地1.0.4包并核对当前包内容，经应用自带CLI对desktop profile正常卸载／离线重装；先正常退出应用并等待全部宿主进程停止，再安装及重新启动。保留既有内部插件的版本限制，不添加豁免、不修改其他插件。原安装包另存`/tmp/dsh-workbase-before-sidebar.tgz`。

**证据**：`npm run build`及`npm pack --ignore-scripts --pack-destination /tmp --json`退出0，新包554208字节，SHA-256 `56afe8d9d7c7b86c668e651f9c5f0de207d1cd540b40d29fe10908a8905cbe7b`；tar白名单为LICENSE、README.md、cordis.patch.yml、dist/index.js、lib/client.js、package.json，六项与工作区Buffer核对一致，指定敏感模式无命中。`osascript -e 'tell application "DeepSeek Harness" to quit'`成功后等待ps确认旧桌面61223及宿主61299退出。应用自带`dsh plugin --profile desktop remove dsh-workbase`及`add /tmp/dsh-workbase-1.0.4.tgz --offline`退出0，profile登记及安装六项文件一致。重启后ps确认桌面26988与宿主27069，lsof确认127.0.0.1:63450监听，未认证GET `/`返回401。

**遗留**：启动与文件一致性验证不证明真实右栏视觉、Git、文件及终端交互已验收。既有内部插件（0.0.1）与rc.5不兼容提示仍在，未修改其配置。未追加全量测试、操控界面、提交或发布；此前313项测试及构建验证见下条。

### 2026-11-20 · 右栏仅在点击入口后连接会话

**背景**：用户关注只进入项目详情就产生空白会话的问题，明确要求改为点击右栏入口后才连接。

**决策**：`select`与`setAvailable`只登记项目及能力，不调用连接；`open`作为用户点击入口，负责连接、重复点击保护和失败重试。未连接时渲染同尺寸可点击Button，成功后官方入口消费待展开意图，直接展开，无需二次点击。每次入口挂载用引用去重，避免重复效果将刚展开的右栏再次收起；离开详情及切换项目使迟到连接失效。保留官方空白会话复用策略，不自动删除已经创建的会话。

**证据**：`src/client/project-sidebar.ts:224`为点击连接入口，`:231`在目录目标有效时调用展开回调；`src/client/ProjectSidebar.tsx:174-177`将等待禁用状态及点击事件接入控制器。`test/project-sidebar.test.ts`覆盖非点击路径不连接和取消；`test/project-sidebar-entry.test.ts`覆盖入口状态、失败重试与重复挂载效果。先运行更新的测试确认旧实现会自动连接、重复效果会收起，再修改实现。`npm run typecheck && npm test && npm run build`通过313项；再构建一次，客户端SHA-256均为`7b416eae733ac28e745bf15b6450bac07fc83c5b75a447aeab74b458e9d699c5`，完整产物1291190字节。

**遗留**：官方连接不可取消，点击后在连接期间退出可能仍由宿主创建空白会话，但迟到结果不挂载或展开。此次验证为本机源码／替身测试，未安装、重启或操作桌面，真实宿主交互尚未验收。

### 2026-11-20 · 项目详情复用官方目录会话和完整右栏

**背景**：用户要求正式实现，只在项目详情显示右栏入口，Git、工作区文件、终端等绑定当前项目目录，并要求直接核对桌面源码，不操控电脑。

**决策**：沿官方`uiWorkspace.connectWorkspace`选择／复用或由官方创建项目空白会话；详情无输入卡，使用独立引用且不借用主页草稿。复用官方Root、ExpandButton、共享Store及Tab树。rc.5没有项目目标注册接口，兼容层仅合成公开mounted读方法并在Root投影前台面板；不改私有状态、全局Session选择或Agent工作目录。升级时优先改用官方等价注册能力。header.cwd与有效目录均须匹配项目，已有终端保留原进程及Tab引用；不因失败自行创建替代会话。

**证据**：只读解析桌面安装包中的`dsh-client-ui-workspace/src/client/navigation.ts`，`connectWorkspace`经`connectBlank/createInWorkspace`筛选成员中同目录、未归档的空白会话并合并同项目并发连接；`openSession/replaceMain`保留新mainView引用后替换选择及释放旧引用。正式接线见`src/client/entry.tsx:64-73`、`src/client/project-sidebar.ts:36-81`和`src/client/ProjectSidebar.tsx:74`。`npm run typecheck && npm test && npm run build`通过310项；再构建一次，客户端SHA-256均为`b732186abdf31eb22ca4f2414764e5a12b32662b3565c9fcd926398bf65a5459`。入口与生命周期测试见`test/project-sidebar*.test.ts`、`test/client-entry.test.ts`，尺寸和容器不变量见`test/prototype-css.test.ts`。

**遗留**：本机验证使用官方契约替身，未安装、重启、操控桌面或进行浏览器视觉／真实宿主验收。前台读方法合成是兼容适配，不是宿主公开的项目注册API；宿主契约不匹配或观察源不可写时隐藏入口。真实快捷键、文件读写、Git及终端交互仍需实际宿主验收。

### 2026-11-20 · 补齐二级菜单名称并取消规则代码块标题吸顶

**背景**：用户指出二级菜单未更新，规则预览里的`text`与复制栏滚动后仍贴在输入框顶端。截图显示的是代码块标题，不是Markdown章节标题。

**决策**：菜单统一为「全局设置／初始化设置／项目规则」，同步原型、说明、路径与英文词典。实际宿主CSS的`_bannerWrap_kjs70_24`为`position:sticky;top:0;z-index:6`；沿用宿主compact预览的公开banner标记选择方式，在规则预览内改为static／auto，避免依赖哈希类名。点击复制按钮及链接时保留默认行为，键盘事件只在预览根触发原文编辑；共享编辑器覆盖全局、提交与项目规则。

**证据**：新增／更新的3项断言先失败，再随修复通过。`npm run typecheck`、`npm test`298项与`npm run build`通过；连续构建四项产物哈希一致，客户端1277130字节，SHA-256 `3e2cf7e0560d918ba2712f87833764b05bf6248d326d54714d51fad8c441a38f`，服务端哈希未变。`node /tmp/wb-init-browser/menu-header-check.mjs`从当前app.asar加载实际宿主CSS，1组移除覆盖的基线可复现吸顶、8组宽窄／中英文／明暗修复验证通过；全局与提交框滚动100px时标题上移100px，复制鼠标／Enter／Space与链接不进入编辑，框外仍sticky，页面错误0。结果与quality82 WebP在同目录；`commit-md-check.mjs`8组保存回归通过。原型12段script经vm语法检查，CSS74处容器查询、宽度media为0、括号配平及温暖主题保留。

**遗留**：本轮尚未安装或重启。浏览器使用真实宿主CSS和代表性的Markdown DOM，未直接运行用户profile中的官方Markdown渲染，不宣称真实模型或宿主整体验收。未提交或发布。

### 2026-11-20 · 安装提交规则Markdown版并重启

**背景**：用户要求安装并重启，使用已验证的共用Markdown编辑器与简化提交规则界面。

**决策**：先构建打包并核对当次内容，正常退出桌面、确认宿主退出后通过官方CLI同版本remove/add离线重装；不修改其他插件兼容豁免。

**证据**：`npm run build`、`npm pack --ignore-scripts --pack-destination /tmp --json`成功，包550733字节，SHA-256 `e8a7b9561540777ddccc6cad40cae0ec2665841b1b6c42723a491968521a93d9`；tar六项白名单与工作区逐字节一致，私钥／令牌／邮箱／内部域名／本机路径模式无命中。osascript正常退出后pgrep无桌面或宿主进程。应用自带`dsh plugin --profile desktop remove dsh-workbase`及`add /tmp/dsh-workbase-1.0.4.tgz --offline`退出0，实际安装六项Buffer核对一致。`open -a "DeepSeek Harness"`后桌面61223、宿主61299，lsof确认127.0.0.1:53617监听。

**遗留**：本轮未操作真实规则正文或验收模型读取；既有内部插件（0.0.1）与rc.5不兼容提示保留，无豁免或修改；未提交或发布。

### 2026-11-20 · 提交规则复用全局Markdown编辑器

**背景**：用户要求提交规则输入与全局规则一致并支持Markdown。

**决策**：复用`RulesEditor`而非复制预览逻辑，扩展最大字数、隐藏标题、校验错误及保存提示参数；全局／项目默认行为保留，提交规则使用10000字符、176px、无可见标题及明确的整页保存提示。宿主Markdown能力缺失时沿用安全纯文本，不新增解析依赖。原型编辑器同步参数、隐藏标题与计数判空，提交规则组合输入结束不提交运行规则。

**证据**：设置渲染及交互断言先失败再通过，`npm run typecheck`、`npm test`296项通过；连续两次构建四项SHA-256一致，完整客户端1276675字节，SHA-256 `9ba0ecfb47c54b379ddb322d217204f1a233f8aa9df61609cc410b08562340e0`，服务端未变。五段原型脚本通过vm解析，CSS74处容器查询、宽度media为0、括号配平、温暖主题保留。`node /tmp/wb-init-browser/commit-md-check.mjs`通过1100／360px×中英文×明暗8组，核对宿主回调预览、点击／Enter编辑、失焦／Escape预览、显隐与草稿、空白校验及保存失败／重试；与全局同为176px、14px字号、9px／12px内边距和7px圆角，页面错误0。数据及quality82 WebP在同目录。

**遗留**：浏览器使用模拟API和Markdown回调，真实宿主预览与模型读取未再次验收；未安装、重启、提交或发布。

### 2026-11-20 · 直接核对桌面源码并区分会话引用与右栏目标

**背景**：用户明确要求不操控电脑，直接看Harness桌面源码；截图中的未发送新会话也有官方右栏入口，需要纠正此前把未发送视为没有Session、把缺源码仓库视为阻碍的表述。

**决策**：只读解析已安装rc.5归档，复核官方按钮、Root、Controller及工作台输入卡；确认输入卡已有官方预备引用，可作为以后项目右栏的共享目标，不额外创建会话。当前不添加不可工作的正式按钮：右栏选中目标和Root显隐均排除全局面板；内部指定会话的Tab操作也不替代前台目标注册。

**证据**：官方源码提取到被忽略的`docs/ui/verification/harness-source/`，8个文件与归档内容逐字节核对，`manifest.json`保存大小与SHA-256；根包版本`0.2.2-rc.5`、构建提交`3f85d888b1297107937d9bd5b853f7e733e179a4`。其中`index.ts:118–124`从`uiSession.adapter.current`选View，`:168–181`仅在`activePanelId === null`调用`show(selected?.sessionId)`；`shell/RightbarRoot.tsx:34–38`使用相同显隐条件。`service.ts:403–419`的`openResourceIn`／`openTabIn`标注不属于`ISidebarRight`，`:854–863`写动作要求已挂载前台目标。工作台`src/client/NativeComposer.tsx:336–346`已有`prepareNativeComposer`引用，`src/client/entry.tsx:402–413`仍作为独立主面板注册。

**遗留**：正式项目内右栏尚未接入，缺公开目标注册能力；源码核对只针对该安装版本，不推断后续版本。此轮只修改说明及生成源码证据，未修改运行时代码、操作应用、安装或重启；没有真实宿主验收。

### 2026-11-20 · 提交规则开启后直接编辑正文

**背景**：用户确认提交规则留在初始化，并要求去掉折叠、重复正文标题及恢复默认操作，简化文案和交互。

**决策**：使用普通div替换details，只保留「生成提交规则」开关、现有说明和正文输入；移除恢复按钮的默认常量导入、原型监听及两条专用死样式。内容继续由既有初始化草稿状态持有，关闭隐藏而不清空，初始默认模板与服务端生成契约不变；保留aria-label、错误关联、10000字符限制与整页保存。

**证据**：`test/settings-render.test.ts`及`test/ui-interaction.test.ts`的旧折叠／恢复断言改为直接编辑与显隐，先确认失败再实现，通过15项针对性及296项全量测试；`npm run typecheck`通过。两次`npm run build`四个产物SHA-256一致，完整客户端1276176字节、SHA-256 `02bf42aae7e71698006ddebdfcc18034d996b4bc74a4ac80157ca2f22eb99d31`；服务端未变。`node /tmp/wb-init-browser/commit-ui-check.mjs`通过1100／360px×中英文×明暗8组，验证直接可编辑、无折叠／重复标题／恢复操作、子项及父项显隐保留草稿、跨页保留、空白拦截、保存失败后重试、保存后重新打开恢复内容；14px、7px圆角，无横向溢出，页面错误0，数据和quality82 WebP在同目录。

**遗留**：浏览器使用模拟宿主API，本次未再次操作真实项目文件或验证模型读取；未重装宿主、提交或发布。

### 2026-11-19 · 核对官方右栏按钮并确认项目挂载缺口

**背景**：用户认可项目详情入口置于顶栏最右，并要求按钮样式与Harness官方一致。
**决策**：独立原型沿用官方紧凑按钮及图标，移除紫色描边与选中态；桌面展开后入口隐藏、移动设备保留占位。正式接入等待公开项目挂载能力，避免镜像按钮但右栏不可用。
**证据**：只读解析`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`，读取包`dsh-client-ui-sidebar-right`的`src/client/index.ts`、`shell/ExpandButton.tsx`、`shell/ExpandButton.module.css`及`shell/RightbarRoot.tsx`。前者`sync()`在`activePanelId === null`时才给`show`传Session；Root同样按该条件确定`visible`。按钮使用`Button size="sm"`、28px宽、15px镜像`IconPanelLeftOutlineRegular`及官方Tooltip。SDK的`lib/Button.module.css`核对H28、默认小圆角及ghost状态。`npm run typecheck`退出0，`npm test`296项通过，`npm run build`退出0（客户端1276606字符）；这些检查针对既有项目，不覆盖离线原型或真实右栏。
**遗留**：当时未继续核对工作台预备会话与控制器内部Tab路径，后续源码复核见2026-11-20条目；缺口是公开项目右栏目标注册契约，安装包中已有完整源码。原型仅静态检查，未进行浏览器或真实宿主验收，未安装／重启。

### 2026-11-19 · 安装输入修正版并重启宿主

**背景**：用户要求安装并重启，使用最新输入一致性、全局显隐与176px高度修正。

**决策**：构建后打包并核对当次内容，正常退出桌面后使用官方CLI同版本remove/add离线重装；安装逐文件核对后启动桌面，不修改其他插件兼容豁免。

**证据**：`npm run build`、`npm pack --ignore-scripts --pack-destination /tmp --json`成功，包550740字节，SHA-256 `8ebd14b993789c7a46554a85836c83d5fda0c56e3ab02f5b67720908f007f1b9`。tar六项白名单与工作区逐字节一致，私钥／令牌／邮箱／内部域名／本机路径模式无命中。osascript正常退出后pgrep无桌面或宿主；应用自带`dsh plugin --profile desktop remove dsh-workbase`及`add /tmp/dsh-workbase-1.0.4.tgz --offline`均退出0，安装目录六项Buffer核对一致。`open -a "DeepSeek Harness"`后桌面44267、宿主44300，lsof确认127.0.0.1:60861监听。

**遗留**：本次未操作真实规则正文或验证模型读取。官方CLI仍提示既有内部插件（0.0.1）与rc.5不兼容，保留启动拒绝，无豁免或修改；未提交或发布。

### 2026-11-19 · 修正规则输入一致性与全局正文显隐

**背景**：用户反馈规则输入未对齐插件、全局关闭仍显示正文且默认高度过高。

**决策**：共用正文编辑器使用普通表单UI字体与9px／12px内边距，外框使用共用焦点边框和淡色光圈，压制内层重复光圈；规则搜索同样修正。全局按开关卸载编辑器，草稿仍保留在设置状态，不因收起清空；默认176px与其他多行字段一致，项目详情保持较大的默认阅读高度。同步真源、UI规范和产品说明。

**证据**：新增停用隐藏／启用恢复草稿断言先失败后通过。`npm run typecheck`、`npm test`296项及两次构建通过，完整客户端1276784字节，两次SHA-256均为`c27b877b7c1a1e195ac68b0f46d47ddd922d568086771230c4a32b44ef1bf883`；服务端未变。CSS74处容器查询、宽度media为0、括号配平、温暖主题保留。`node /tmp/wb-init-browser/rules-fix-check.mjs`通过1100／360px×中英文×明暗8组检查：全局176px、开关后恢复草稿、UI字体与目录输入相同、14px及9px／12px内边距、正文与搜索内层无光圈，原自动保存／失败重试／关闭保护回归通过，页面错误0；数据及WebP在同一临时目录。

**遗留**：浏览器使用模拟宿主API，不证明真实模型读取；本次修正版尚未重新安装，上一条安装记录对应修正前产物。未提交或发布。

### 2026-11-19 · 安装规则正式版并重启桌面宿主

**背景**：用户要求安装并重启，将已确认的规则界面及独立保存代码用于当前桌面宿主。

**决策**：先构建后打包，正常退出桌面并确认宿主结束，再使用应用自带CLI同版本remove/add离线重装，避免同版本add跳过更新。逐文件核对实际安装内容后启动桌面，不修改其他插件的兼容豁免。

**证据**：`npm run build`与`npm pack --ignore-scripts --pack-destination /tmp --json`成功，包550707字节，SHA-256 `d58cf20307390bbfe39f8f4fec8cfca95fd0388fe62456f88c0fac30dd476d66`；tar六项白名单与工作区逐字节一致，私钥／令牌／邮箱／内部域名／本机路径模式无命中。`osascript -e 'tell application "DeepSeek Harness" to quit'`退出0，随后pgrep无桌面或宿主进程。`"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop remove dsh-workbase`与`add /tmp/dsh-workbase-1.0.4.tgz --offline`均退出0，安装目录六项Buffer核对全部一致。`open -a "DeepSeek Harness"`后桌面38628、宿主38660，`lsof -nP -iTCP -sTCP:LISTEN`确认127.0.0.1:55892；真实窗口可见规则名称／应用项目搜索、表格及单栏详情。`npm run host:check`退出2，报告0阻断、21模块无缺少方法，唯一待复核为缺少基线。

**遗留**：真实窗口确认新构建已加载，不等同于真实规则文件写入或模型读取验收。既有内部插件（0.0.1）与rc.5不兼容，保留官方启动拒绝，无风险豁免；未提交或发布。

### 2026-11-19 · 正式接入规则列表详情与独立自动保存

**背景**：用户确认列表、搜索和单栏详情后要求落实正式代码，并将全局规则置于全局配置首项、共用详情正文输入。旧实现仍为卡片、工具栏和整页保存，不能满足已确认交互。

**决策**：新增`rules-save`只提交规则，抽共享服务事务以保留旧设置兼容；未复用整页Settings自动保存，避免顺带保存主题、目录和初始化草稿。合法规则逐条合并到确认版本，单队列推进，响应不替换输入，失败必须显式重试。关闭先收尾，未保存则保留编辑并提供明确放弃。正文优先宿主Markdown，无能力时纯文本预览，避免新增解析依赖。嵌套Modal暂时禁用背景设置并隔离键盘焦点；宿主通用label适配排除规则名称及启用行，防止覆盖已确认横排布局。

**证据**：`npm run typecheck`、`npm test`295项通过，测试覆盖独立命令不改其他偏好、CAS拒绝、持久化回滚、IME暂停、请求中继续输入／删除、无效草稿隔离及搜索9组条件。连续两次`npm run build`后客户端SHA-256为`85afd9548d968edd1ac8b7e01d3802f548c5514c09b5fe2c771a5bec91568191`，服务端为`cd3699ce7fe28c9d1cac018275e0f50c4da9c423394b27c5cdd978c089230095`；生成CSS括号配平、74处容器查询、宽度型media为0。`node docs/ui/verification/rules-check.mjs`运行1100／360px×中英文×明暗8组正式组件，开关32px／横排、无溢出，搜索／返回／预览／失败重试／关闭放弃均通过，页面错误0；数据及WebP位于同目录。样式真源、主原型、README、PRD与UI第0节同步。

**遗留**：模拟宿主接口和Markdown回调只验证组件，真实文件事务另由临时文件测试覆盖；尚未安装此构建、重启真实宿主或验证模型读取。临时浏览器依赖仍使用既有`/tmp/wb-init-browser`，证据脚本不随仓库提交；源码目录无Git元数据，不提交或发布。

### 2026-11-19 · 规则详情状态移至标题栏分隔线下方

**背景**：用户通过截图要求header状态小字显示在横线下方。

**决策**：状态与重试放入正文顶部独立行，与编辑字段使用同一1040px内容列；动态编辑区仍为独立节点，不重建状态节点。标题栏仅保留返回、规则名称与关闭，采用共享72px／60px高度；状态随内容滚动。

**证据**：`demo-source-project-rules`中的`.detail-status-row`、`rules-detail-status`和`rules-detail-retry`为入口。Node核对标题栏、线下状态顺序、独立编辑节点、32个唯一ID引用及脚本语法通过；`npm run typecheck`、`npm test`（288通过）与一次`npm run build`通过，四项生成文件SHA-256构建前后相同。测试摘要在`/tmp/workbase-rules-list-tests.log`。

**遗留**：仅隔离原型，未修改正式组件；未执行浏览器视觉验收。

### 2026-11-19 · 项目配置大标题与规则数量表头精简

**背景**：用户通过截图要求大标题仍为项目配置，并优化表格文案。

**决策**：内容区标题恢复一级分类「项目配置」，说明概括三个二级分类；二级「项目规则」保留。「应用项目数量」精简为「项目数」，保留数量单元格单位与既有搜索、开关、自动保存交互。

**证据**：`docs/ui/ui-directions.html`的`demo-source-project-rules`内`.content>h2`、`.intro`与`.rule-table-head`为入口。Node核对标题、二级菜单、说明、五列表头、搜索保留与脚本语法通过；`npm run typecheck`、`npm test`（288通过）及一次`npm run build`通过，四项生成文件SHA-256构建前后相同。测试摘要在`/tmp/workbase-rules-list-tests.log`。

**遗留**：仅隔离原型文案，未替换正式组件；浏览器视觉未运行验收。

### 2026-11-19 · 确认项目规则列表并增加名称与项目搜索

**背景**：用户确认列表并要求添加搜索，继续评估规则页面优化空间。

**决策**：取消卡片对照；搜索与添加同排，数量与保存状态单独一行。匹配名称及完整项目名，多关键词全部命中，忽略大小写与全半角；不搜索正文。详情返回保留搜索，新增清空搜索，编辑后不再命中时焦点回搜索。过滤只影响展示，自动保存仍面向全部草稿。

**证据**：隔离原型`demo-source-project-rules`中的`rules-search`、`visibleRules`、`searchSummary`与`clearSearch`为入口。Node静态核对脚本语法、32个唯一ID引用、卡片移除通过；独立执行过滤函数的9组检查覆盖空词、空白、名称、项目、大小写、全半角、多词、无匹配及正文不参与匹配，并确认草稿不变。`npm run typecheck`、`npm test`（288通过）与一次`npm run build`通过，四项生成文件SHA-256构建前后相同；现有预览HTTP返回200。测试摘要在`/tmp/workbase-rules-list-tests.log`。

**遗留**：仅隔离原型，未修改正式组件或真实文件契约；未执行浏览器视觉验收。

### 2026-11-19 · 项目规则二级菜单更名并提供列表卡片对照

**背景**：用户要求二级「项目配置」改为「项目规则」，并评估规则应采用列表还是卡片。

**决策**：默认推荐列表，名称／项目／数量／开关可对齐比较；卡片仅作布局对照，不增加正文摘要或产品视图偏好。两种布局复用同一DOM、数据与事件，保留两行标签、悬停删除、详情和自动保存；一级「项目配置」保留。

**证据**：`docs/ui/ui-directions.html`的`demo-source-project-rules`、`rules-current`、`rules-layout`及`.rule-table.cards`为可复现入口。Node检查脚本语法、31个唯一ID及引用、菜单更名、默认列表和布局接线通过；`npm run typecheck`、`npm test`（288通过）、一次`npm run build`通过，样式／图标／两端产物四项SHA-256构建前后相同。现有预览HTTP返回200；测试摘要为`/tmp/workbase-rules-list-tests.log`。

**遗留**：仅隔离原型，正式组件未替换；不新增真实文件保存契约。浏览器视觉未运行验收。

### 2026-11-19 · 精简规则详情并采用正文原文与预览双态

**背景**：用户要求优化规则详情布局，移除正文上方按钮；点击输入区显示Markdown原文，点击外部显示预览。

**决策**：名称与开关同排，应用项目控件和标签下一行，正文采用单一可调整高度容器。默认预览，点击／Enter进入原文，外部点击／失焦／Escape恢复预览；保存光标和滚动位置，不修改原文。常用Markdown预览先转义HTML，代码块独立处理；输入法组合期间不排队保存半成品。既有自动保存队列继续只更新基线、不重建正文DOM。

**证据**：`docs/ui/ui-directions.html`的`demo-source-project-rules`、`.md-field`、`enterEdit`／`exitEdit`及`markdown`为入口。Node静态检查脚本语法、31个ID引用、双态入口及工具栏移除通过；`npm run typecheck`、`npm test`（288通过）及一次`npm run build`通过。生成样式、图标与两端产物构建前后哈希均相同；预览HTTP返回200。测试摘要位于`/tmp/workbase-rules-list-tests.log`。

**遗留**：仅隔离原型，未修改正式组件、安装或重启宿主。预览为常用Markdown子集，未承诺完整语法兼容；浏览器视觉、焦点、输入法与保存并发未运行验收。

### 2026-11-19 · 项目规则采用两行标签与单栏自动保存

**背景**：用户要求应用项目标签最多两行、缩小字体，列表悬停显示删除；详情移除页签、左右分栏及footer，顶部展示应用项目／启用／保存状态，编辑后自动保存。

**决策**：仅迭代隔离候选，标签沿用12px辅助字号和现有圆角；删除保留占位，焦点及触屏可达。详情全部字段单栏，顶部状态与重试替代手动保存。自动保存按规则650ms防抖、串行队列处理，无效项不阻塞其他规则，请求中新修改保留在队列，结果只更新已保存基线。已保存示例使用专用localStorage键，真实文件写入、并发版本及事务仍待正式接入。

**证据**：`docs/ui/ui-directions.html`的`demo-source-project-rules`、`.project-tags`、`queueSave`及`flush`为实现入口。Node静态检查脚本语法、30个ID及引用、标签52px两行上限、删除／自动保存入口与旧结构移除通过；`npm run typecheck`、`npm test`（288通过）及一次构建通过。四项生成文件构建前后哈希相同；本地预览返回200，测试摘要为`/tmp/workbase-rules-list-tests.log`。

**遗留**：未修改正式组件、安装或重启宿主。失败与未保存草稿只在当前页面保留；localStorage仅持久化已保存示例。自动保存并发、视觉尺寸和焦点仅做静态源码核对，未执行浏览器运行验收或真实Agent读取验收。

### 2026-11-19 · 项目规则采用四列列表与独立双栏详情

**背景**：用户明确要求规则列表展示名称、应用项目名称／数量及开关，删除按项目查看功能，并提供自动化流程弹窗作为详情布局参考。

**决策**：仅迭代`#demo=project-rules`候选，列表行点击进入原生dialog详情，开关独立切换。沿用截图的顶部导航、居中页签、灰色双栏工作区与固定底栏；左侧配置、右侧正文。详情返回和关闭保留草稿，列表与详情共用设置保存逻辑，成功回列表，失败停留；取消设置恢复已保存基线。移除项目来源预览和关联状态数据。

**证据**：`docs/ui/ui-directions.html`中`demo-source-project-rules`template及`openDetail`／`closeDetail`／`saveSettings`为入口。Node静态核对脚本语法、35个ID引用、离线依赖与旧功能无残留；`npm run typecheck`、`npm test`（288通过）和一次`npm run build`通过。四项生成文件构建前后SHA-256相同；预览`http://127.0.0.1:8765/docs/ui/ui-directions.html`返回200。测试摘要位于`/tmp/workbase-rules-list-tests.log`。

**遗留**：正式组件仍为既有布局，未安装或重启宿主。原型保存与文件冲突均为模拟；布局、焦点与键盘行为只做静态源码核对，未执行浏览器视觉或真实Agent读取验收。

### 2026-11-19 · 用共享规则与项目来源预览澄清配置模型

**背景**：用户认为项目规则现有逻辑不直观。`src/client/ProjectRulesSettings.tsx:12-24`的格式工具仅插入标记，项目规则卡在停用时收起绑定与正文，当前设置模型实际允许多项目共用同一条规则。

**决策**：在视觉真源新增隔离候选，保留共享规则模型及统一保存，采用列表／详情和按项目查看两种视图。停用仍允许维护正文与绑定；展示草稿与已保存来源，不引入模板复制、项目覆盖或隐含优先级。Markdown候选按行处理块级格式，加粗可切换，代码块内禁用格式操作。

**证据**：`docs/ui/ui-directions.html:4488`为候选template，入口为`#demo=project-rules`。Node静态解析通过脚本语法、32个ID引用与离线检查；`npm run typecheck`、`npm test`（288通过）及`npm run build`通过。构建前后`src/client/prototype.css`、`prototype-icons.ts`、`lib/client.js`与`dist/index.js`哈希分别相同，隔离候选未进入正式产物。

**遗留**：候选尚待用户评审；模拟保存只改内存，手写正文和全局内容均为示例。未修改正式组件、安装或重启宿主；未执行浏览器视觉与真实Agent读取验收。

### 2026-11-19 · 保存全局与多项目运行规则

**背景**：用户确认规则编辑开关与项目绑定方案，要求项目规则进入AGENTS、全局沿用官方加载路径，统一保存并保留原有文件。

**决策**：全局只写官方DSH home，不修改共享agents home；项目规则汇总到每个根AGENTS的工作台标记区块。Markdown轻量工具栏与官方预览不加运行时依赖，多选扩展现有Picker。规则偏好带原版本，所有目标先预检，文件写完才保存偏好；普通失败逆序回滚，外部后写不覆盖。备份工作台状态不等于规则文件恢复，因此保留当前规则配置。未变化项目不因归档阻断全局保存。

**证据**：`npm run typecheck`、`npm test`288项和两次`npm run build`全部通过；真实临时目录验证多项目保存、禁用清理、手写正文／BOM／CRLF保留、外部区块冲突、符号链接拒绝、RPC非所有者／未知项目拒绝、持久化失败撤销所有文件、后续目录权限失败回滚前一个文件及外部后写保护。11个原型脚本语法通过，生成CSS括号配平、宽度media残留0、容器查询72且warm作用域保留。客户端两次哈希相同，最终包六项白名单与工作区／安装目录一致；官方desktop CLI remove/add后正常启动82622／82655并监听127.0.0.1:59296，包大小及完整摘要见当前状态。

**遗留**：不承诺跨文件与偏好在断电或进程中断时原子提交；已有文件最终复核至rename之间仍存在外部进程竞争窗口。规则目标已移除／归档时，需先重新添加／恢复再清理区块。真实宿主模型加载、已有会话刷新时机与逐主题视觉未验收，未提交或发布。

### 2026-11-19 · 完善初始化协作模板与Makefile缩进例外

**背景**：用户阅读生成文件后确认优化AGENTS、提交规范、开发日志及Makefile例外。旧日志把已有项目也描述为尚未配置依赖，提交规则仅链接且包含非通用元数据。

**决策**：AGENTS明确读取时机和首次核实后补充项目说明，提交规范保留中文格式并移除frontmatter；旧内置全文精确匹配才迁移，自定义包括附加空白均保留。日志改为中性待核实状态并附记录约定与日期四段模板。EditorConfig给Makefile指定Tab，其他文件与现有项目保留规则不变。

**证据**：先运行`node --import tsx --test --test-name-pattern='旧默认提交规则升级' test/rpc.test.ts`，旧默认frontmatter归一化断言失败；实现后类型检查及初始化／RPC／设置针对性40项通过，包含原默认迁移、自定义与分组保留、已有文件及Git不覆盖的验证。全量构建与安装证据见当前状态。

**遗留**：已有生成文件不自动替换；真实宿主内新建及补齐尚未再次操作。未提交或发布。

### 2026-11-19 · 精简初始化小字并统一已有项目添加文案

**背景**：用户反馈开关下的执行时机与AGENTS说明多余，并要求将导入文案改为添加已有项目。

**决策**：删除额外说明段落，保留开关行内的缺失文件与已有Git说明；初始化页、添加弹窗、重试提示与英文文案统一添加语义。补齐配置字段和服务逻辑保持原合同。

**证据**：`npm run typecheck`、`npm test`280项及`npm run build`通过；六项官方desktop安装文件逐字节匹配当前构建，重启桌面与宿主进程分别66264／66303。包摘要与当次扫描边界见当前状态。

**遗留**：未追加真实宿主视觉验收；已有内部插件与rc.5不兼容提示仍由官方处理，未改其配置。未提交或发布。

### 2026-11-19 · 正式接入项目初始化二级菜单与导入补齐

**背景**：用户确认原型并要求实现导入补齐；原正式页面仍把初始化混在全局设置，导入仅登记项目。

**决策**：沿用共享页签和开关，补齐作为已存初始化配置的一部分，默认关闭。已有目录先由官方登记与绑定核对，再创建缺失内容；已有文件和Git整体保留，AGENTS不追加引用，不追溯重复和归档项目。补齐与新建共用文件生成及保守回滚，父目录身份核验和wx独占写入避免经链接越界；保存失败保留已生成内容以便原路径重试。

**证据**：`node --import tsx --test test/project-initialization.test.ts test/settings-render.test.ts test/rpc.test.ts test/ui-interaction.test.ts`通过39项，覆盖工作树指针、已有Git无需git命令、叶子链接保留、父目录链接拒绝、Git不可用不落盘、开关迁移、重复／归档跳过、保存失败后真实文件幂等重试和配置草稿保存。全量验证与安装证据在当前状态单独记录。

**遗留**：真实宿主内设置保存与导入补齐未实际操作，不声明宿主行为或最终视觉已验收；源码副本无Git元数据，未提交或发布。

### 2026-11-19 · 桌面rc.5兼容检查与模型菜单边界复核

**背景**：用户更新桌面端后要求检查当前插件的兼容性；此前文档仅记录rc.3，且遗留安装不一致及模型菜单定位风险。

**决策**：先扫描实际应用包与安装产物，再读官方rc.4／rc.5发行说明及rc.3至rc.5完整diff。GitHub比较JSON文件列表在300项截断，改用diff覆盖447项。模型菜单冲突保留为明确待适配项；当前工作区没有基线，实际构建提交也无法公开对照，不自动接受基线。

**证据**：`npm run host:check -- --online`退出2，`docs/ui/verification/host/report.json`为0阻断、1待复核、21模块、4项安装哈希一致。实际包`dsh-client-ui-model-selection/src/client/ModelSelect.module.css`的`.menu`仍有`position-anchor`／`bottom: calc(anchor(top) + 8px)`／`align-self: safe end`，与`src/client/NativeComposer.tsx`的`useComposerDropdown`只写top／max-height并存。官方完整diff未变更上述菜单和会话／存储／插槽／Forge／终端／语音接点；构建提交比较API返回404。复核说明见`docs/ui/verification/host/assessment.md`。

**遗留**：未进行真实界面、用户会话删除或恢复验收；定位冲突可能导致菜单错位或高度异常，未测量实际显示。没有修改运行时代码，按兼容维护流程不追加类型检查、测试、构建、安装或重启；未提交或发布。

### 2026-11-19 · 原型拆出项目初始化页及导入补齐开关

**背景**：用户指定prototype-craft，提出把初始化配置抽成二级菜单并添加导入已有项目补齐缺失内容开关。

**决策**：原型沿用单文件与现有样式，在全局和项目专属页之间加入初始化页；三个分组及提交规则整体迁入，导入开关默认关闭。已有文件始终保留，不为补规则改写AGENTS；导入补齐不追溯当前项目。模拟文件状态集中定义，导入结果与项目记录一起保存、失败回滚。

**证据**：`docs/ui/ui-directions.html`的`workspaceSettings`、`saveWorkspaceSettings`、`projectInitializationFiles`、`submitProject`及query入口对应迁移；二级菜单补齐左右方向键。源码复查菜单与面板、字段与保存、错误定位和补齐分支一致，11个内嵌脚本通过静态语法检查。

**遗留**：按prototype-craft仅交付静态模拟原型，未浏览器预览、截图或接入真实文件系统；未构建、安装或重启正式插件。需求提案不视为正式补齐功能已完成。

### 2026-11-19 · 初始化拆为三个分组并统一全局配置入口

**背景**：用户确认按基础文件、Agent协作规范、Git初始化分组，并要求提交规则自定义与移除添加项目弹窗中的重复配置。

**决策**：三个开关独立，只有提交规则作为Agent子项可关闭；其余文件按组生成，防止开关组合制造悬空引用。保留旧模板输入兼容，输出统一新结构；创建服务在串行队列内取最新偏好，避免旧表单快照覆盖默认。自定义内容按用户输入保存和写盘，不参与界面翻译，默认内容共用shared常量。编辑区复用普通文本域与details折叠，恢复默认直接修改草稿，仍由唯一保存操作落盘。

**证据**：`test/project-initialization.test.ts`覆盖全部16种开关组合、文件与引用、自定义字节内容、最新默认、已有目录与空白／长度验证；新增测试先红后绿。`test/ui-interaction.test.ts`及`test/project-form.test.ts`覆盖跨分类、保存失败、空白阻断、关闭保留、恢复默认、无配置提交与去重。`npm run typecheck && npm test && npm run build`成功，273/273；连续构建哈希见当前状态。`node docs/ui/verification/project-groups-check.mjs`实际组件8组交互／几何检查通过，原型全部脚本可解析；生成CSS不变量7项通过，宽度型media残留0、温暖主题保留。

**遗留**：后续按长期安装约定通过官方CLI重装并启动desktop，六项产物与构建一致，安装包与进程证据见当前状态；未执行真实宿主创建／保存，隔离组件回调不能代替真实宿主验收。技术栈模板和任意初始化命令仍是后续扩展。未提交、推送或发布。

### 2026-11-16 · 安装初始化配置功能并启动桌面宿主

**背景**：用户明确要求安装并重启；desktop此前依赖 `/tmp/dsh-workbase-1.0.0.tgz`，安装前未发现桌面或宿主进程。

**决策**：重新构建后通过官方CLI直接add新的1.0.4本地包，以新版本替换旧依赖，保留profile配置；宿主已退出，无需额外终止。安装完成后核对全部包文件再启动应用，不改版本号或发版。

**证据**：`npm run build`成功，客户端1238383字符；`npm pack --ignore-scripts --pack-destination /tmp --json`生成536106字节六项白名单包，本次私钥、令牌、本机路径及内部域名模式未命中。`"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add /tmp/dsh-workbase-1.0.4.tgz --offline`退出0、输出1.0.0→1.0.4。tar逐文件与安装目录Buffer比对全部一致，客户端SHA-256与构建一致。`open -a "DeepSeek Harness"`退出0，`ps -p 62562,62635 -o pid,ppid,command`确认桌面与实际desktop-host，`lsof -nP -a -p 62635 -iTCP -sTCP:LISTEN`确认127.0.0.1:55503监听。宿主检查21模块无缺失、零阻断，唯一待复核为缺少已接受基线，报告见 `docs/ui/verification/host/report.md`。

**遗留**：未在真实宿主执行设置保存或创建项目；启动与安装一致性不等于完整交互验收。CLI提示全局pnpm的globalShims项不被11.28.5识别及已有peer依赖提示，安装成功；不修改全局配置。未提交、推送或发布npm。

### 2026-11-16 · 初始化默认值加入项目全局配置

**背景**：用户要求把初始化配置加入配置项的项目配置页，原实现只有创建表单中的单次选择，默认值无法保存。

**决策**：复用项目全局配置中的 Picker 与开关，统一保存 `preferences.projectInitialization`，默认 `{ template: 'none', git: false }`。复用创建命令的严格选项 schema，设置选不初始化时归一化 Git 关闭；基础模板首次选择默认开启，关闭可保存。创建表单只在挂载时读默认值，避免后续快照刷新覆盖用户草稿；单次不初始化仍沿用旧创建参数，服务端不隐式套用默认值，确保用户覆盖有效。增量 schema 去掉字段默认，旧设置 options 可省略该字段。

**证据**：`test/rpc.test.ts` 验证旧偏好、严格参数、无关补丁及重新载入；`test/store.test.ts` 验证保存失败原子回滚和旧请求保留；`test/project-form.test.ts` 验证模板与 Git 默认值仅随新建提交；`test/settings-render.test.ts`、`test/ui-interaction.test.ts` 验证入口、禁用、跨分类草稿和失败重试。首轮5项新增测试因功能缺失失败，实现后类型检查、270/270测试、构建通过；两次构建客户端 SHA-256 `41a251edbbc81abcd658d3b9932e1aed4f6a5d3d0d2bee34a281a449aaeeec86`，比基础版增加2441字符。`node docs/ui/verification/project-settings-check.mjs` 使用实际组件与正式翻译构建，8组中英文／明暗／宽窄验收全部通过，无pageerror或横向溢出，Picker40px、开关32px；截图用 Chrome Canvas 编码 WebP quality82。证据目录被忽略；该临时脚本仍依赖 `/tmp/wb-init-browser` 的 Playwright 与 macOS Chrome。真源4个执行脚本可解析，生成样式72个容器查询、宽度型media0、warm主题保留。

**遗留**：设置保存与创建表单在隔离浏览器中验证，真实宿主中的配置保存、新建、安装与重启未验收。源码目录仍无Git元数据，未提交或发布。此副本缺少规范提到的 `docs/evidence-image.mjs`，现有 cwebp／magick 不可用，uv临时安装 Pillow 下载未完成后已停止，截图改用浏览器编码，不引入项目依赖。

### 2026-11-16 · 新建项目接入基础协作模板与可选 Git 初始化

**背景**：用户明确开始开发项目初始化，并要求生成 `.agents/rules/git-commit-message.md`。既有目录创建在宿主注册之前执行，注册失败保留目录供已有路径重试。

**决策**：首版默认不初始化，仅提供基础协作模板和可选 Git。模板源码随单文件服务端打包，不依赖不出包的 docs 或规则文件。提交规则保留中文类型与原因／改法，去掉本仓库宿主接线、发布级别等专属内容。核对锁定 SDK 的 Workspace `create` 只注册已有目录，`initializeDefault` 限于空宿主默认工作区，均不能替代用户项目模板流程，沿用本地 mkdir 与官方注册。Git 在独立临时目录初始化，不继承 GIT 环境定位／配置和用户模板，不创建首次提交。回滚采取文件身份与完整内容校验及非递归空目录删除；部分写入保留，不承诺同用户外部进程竞争下的文件系统原子事务。

**证据**：`test/project-initialization.test.ts` 覆盖实际模板文件、main 无提交仓库、外部 Git 目录变量隔离、已有目录保留、Git 缺失回滚、owner RPC 和初始化失败不注册；`test/project-form.test.ts` 验证模式参数、失败保留及提交去重。测试先行，首轮新增5项均因功能缺失失败；实现后 `npm run typecheck`、`npm test` 264/264、`npm run build` 通过。生成 CSS 72 个 `@container workbase`、宽度型 `@media` 残留0、温暖主题与新增文件清单样式保留。`node /tmp/wb-project-init-browser.mjs` 使用实际 AddProject 函数、正式翻译转换及共用组件与CSS，8组中英文／明暗／宽窄表单均无横向溢出或pageerror，名称与Picker为40px、Git开关32px；初次360px英文溢出定位到模式按钮，真源与组件统一允许长标签换行后复测通过，结果暂存 `/tmp/wb-init-browser-results.json`。视觉真源4个内嵌执行脚本可解析。

**遗留**：基础版满足本次确认范围；结构／技术栈模板及自定义初始化命令继续保留为扩展需求。真实宿主创建、安装与重启尚未验证。当前本机工作台存储没有此仓库的项目绑定，无法核实或更新历史待办 `e934c8ef`；不改其他项目待办。源码目录无 Git 元数据，未提交或发布。

### 2026-11-14 · package.json 补 repository／homepage／bugs／keywords，为插件市场收录做准备

**背景**：准备把插件投到 `awesome-dsh-plugin/awesome-dsh-plugin` 目录。该目录的 npm 映射不自带字段，只从 registry 读取已发布包的 `repository` 与条目 `url` 做比对；发布出去的 1.0.3 没有这个字段，市场就关联不到仓库，条目也就没有下载量数字。

**决策**：只补元数据，不动运行代码与白名单。`repository` 指向 `git+https://github.com/zhileyo/dsh-workbase.git`，`homepage` 用 `#readme` 锚点，`bugs` 指向 issues，`keywords` 取 `dsh`／`dsh-plugin`／`deepseek-harness`／`workbase`／`todo`／`session`。没有加 `author`：许可证写的是 AlwaysFyo，但仓库没有可核对的作者邮箱，不猜。

**证据**：`package.json:6-21`（keywords、homepage、bugs、repository），其余字段未改；`node -e` 读回 `git+https://github.com/zhileyo/dsh-workbase.git`、`#readme`、6 个关键词；`npm run typecheck` 通过。本轮 `npm test` 在当前会话的沙箱里全红，原因是 `spawn EPERM`——`tsx` 的 esbuild 服务进程与 `node --test` 的子进程都无法启动（本地实测 `--test-isolation=none` 同样失败），与本次改动无关，测试交由 CI 门禁执行。

**遗留**：字段要等 `main` 发布出新版本才进 registry，在此之前市场仍拿不到映射；收录条目本身不提 PR 到本仓库，属于外部目录的投稿。

### 2026-11-14 · 新增两条待实现需求：项目规则与全局规则、创建项目时初始化目录

**背景**：用户要求把两项能力记入「待实现功能」：项目规则／全局规则配置，以及创建项目时可选初始化项目目录。README 的清单与工作台待办是对外的承诺与执行侧，缺一不可。

**决策**：三条记录同时落地——`README.md:33-34` 两条清单项、`docs/PRD.md:72-73`（§4 项目管理）两条需求、工作台待办 `61a486e4`（项目规则与全局规则配置，medium）与 `e934c8ef`（创建项目时可初始化项目目录，low）。两项的实现细节都留在待定：规则写在宿主认可的文件还是工作台存储域、项目规则是替换还是追加全局规则、初始化是建结构／生成模板文件／执行命令、失败是否回滚。写进文档时保留这些不确定，不用推测填空。

**证据**：`README.md` 新增两条 `- [ ]` 条目，位置在「迁移记录」之后、「统计卡片」之前，沿用「- [ ] **名称**：说明。」格式与 `README.md:29` 的对齐规则；`docs/PRD.md` 在 §4 末尾追加两条，措辞与待办备注一致；待办版本均为 version 1、`done:false`、`creator:agent`。

**遗留**：两项都未开工，实现前需先按 `docs/HOST-COMPATIBILITY.md` 复核宿主是否已有规则文件加载约定与建目录接口；本轮只改文档与待办，未跑 typecheck／test／build。

### 2026-11-14 · 空会话诊断改用宿主会话控制器，删除允许驱逐已加载会话

**背景**：用户报告「默认工作区有空会话，为什么没有诊断出来」。本机实测两个 `blank:true` 的会话（`session-66e86c8b…` 在默认工作区、`session-8c2db91e…` 在本仓库工作区）都停在 `emptyIssue` 的第一个守卫上被跳过。

**决策**：
1）「是否在用」的判据从旧 `sessions` 服务换成宿主 `ctx.sessionController.list()` 的 `running`。旧服务是「已加载会话的内存缓存」——探针记录它的 `list()` 只有两个打开工作区的 4 个会话，拿 `get() !== undefined` 当「正在使用」必然误跳；`blank` 也直接取宿主投影，不再自己按 `cachedSnapshot` + `lastPromptAt` 推算。旧宿主没有 `sessionController` 时仍走原来的三段判定（`sessions.get` + 活动 + 投影 + `asOfSeq === eventCount - 1`），行为不变。
2）候选身份带上宿主 `updatedAt`（`identity` = `[日志身份, updatedAt]`），删除前用它复查：会话在检测之后又被写入就不再匹配，避免把新内容当空会话删掉。
3）删除阶段新增 `evict` 选项。`deleteCore` 本来就有 `flush → detachEntered → p.flush → 复查 s.get` 的驱逐路径，只是被 `inactive(coldOnly)` 的冷守卫挡住；`coldOnly + evict` 时跳过该守卫，但 `activity.length === 0` 仍是硬条件，运行中的会话即使传 `evict` 也拒绝。只有 `kind === 'empty'` 传 `evict`，孤儿会话仍是纯冷删除。
4）驱逐后宿主可能不再把该会话列进 `sessionController`，复查降级为「日志 header 身份未变」——首次严格比对已经确认过一次，这一步只防竞态。

**证据**：`src/server/diagnostics.ts:44-92`（`blankIndex` 与 `emptyIssue`）、`src/server/session-maintenance.ts:126-140`（`inactive`）与 `:170-200`（`deleteCore` 两处传 `!!options.evict`）；临时落盘探针写 `%TEMP%\wb-empty-trace.jsonl`，实测两个空会话 `verdict:"skip-header"`、`liveBefore:true`，`sessionController.list()` 8 项里两个 `blank:true, running:false`，当前会话 `running:true`；`liveEntryFor()` 对全部已加载会话（含从未打开的）都返回 entry（keys `id,session,carrier,emitCtx,announcement,appending,detachRequested,detach`），无法据此区分是否被打开过，所以只看 `running` + 活动。测试：`test/diagnostics.test.ts` 新增 2 条、`test/session-maintenance.test.ts` 新增 1 条；`npx tsc --noEmit` 通过，`npm test` 258 项 253 过 5 红（全部是既有 `EPERM: operation not permitted, symlink` 基线）。`node build.mjs` 连跑两次一致：`dist/index.js` `83763291BB3E92CD92DF15C46B4BB85E0AC8669BC59526681C204C0761552D9E`、`lib/client.js` `5D41F8721A3B17161526B1081F6750D33285A9AF35CC4845FBE9241650186B8E`（1231366 字符）。探针在确认后删除并重新构建，重载插件（`include:dsh-workbase` 关再开）后用户在面板上删掉了那 2 条空会话。

**遗留**：本版宿主的 `persistence.list()` 不给 `eventCount`，水位校验（`asOfSeq === eventCount - 1`）实际只在回退路径上起作用；`dsh_workbase` 存储里没有诊断报告缓存，面板每次打开都重新检测；浏览器侧没有自动化视觉回归。

### 2026-11-14 · 会话菜单加「复制 SessionID」，目录不可用改用横幅提示

**背景**：用户要求会话列表的「更多」菜单加复制 SessionID；随后指出项目目录不可用时的提示「只有文字没有样式」，希望参考项目归档那条提示。

**决策**：
1）复制 ID 复用「复制路径」已有的通道——`run(() => navigator.clipboard.writeText(...), '会话 ID 已复制')`，活跃与归档两种菜单都挂；文案按用户原话写「复制 SessionID」，译文补进 `src/client/i18n-en.ts`。
2）目录不可用不再用 `wb-warning`。它只是表单错误的红字样式（`src/client/styles.css:89` 只有颜色与字号），所以看起来「只有文字」；改成与归档提示同一套横幅外壳 `wb-feedback banner` + `<Icon name="alert"/>` + `banner-body`，文案不变。配色按用户选择用告警黄（`.banner` 非 readonly，`background:var(--warn)`、`color:var(--warntext)`，也就是原型里「项目目录异常」那条），没有新造红色变体：设计稿里 `--danger-text` 只用于文字和危险菜单项。两条横幅的配色来源不同——`banner.readonly` 的底色 `--soft` 来自当前主题的 `selected-bg`（`src/client/theme.ts:32`），文字先是 `--accent`（`src/client/theme.ts:30`）再被 `src/client/prototype.css:893` 的 `.banner.readonly{color:var(--selected-text)}` 覆盖成主题的选中态文字色，所以归档提示整体跟随主题；非 readonly 的 `--warn` 是每套主题固定的暖米色（`src/client/theme.ts:34`），`--warntext` 则是各主题的 `warning` 色。用户确认目录不可用保持告警黄。

**证据**：`src/client/Detail.tsx:130`（横幅）、`:145-153`（两个菜单分支）；`test/detail-render.test.ts` 新增「会话更多操作提供复制 SessionID，归档会话同样提供」——菜单项只在展开后渲染，静态标记看不到，故核对源码两处分支；`npx tsc --noEmit` 通过，`detail-render` 8/8，`node build.mjs` 两次一致 `lib/client.js` `4AA3D6C98135FE3E1FA7E00EC7C94744D9EBDAEC299595886A94F0E589777118`（1231357 字符）。

**遗留 1（目录不可用那条仍未统一）**：`src/client/Composer.tsx:202` 的「所选项目目录不可用」仍是行内红字（属于输入区提示，不占横幅位）；浏览器视觉未逐像素核对。

**遗留 2（提示样式没有统一）**：扫过全部 `src/client/*.tsx`，没有完全无样式的裸文本（元素都有 `className` 或在已样式化容器内），但下列「状态／结果」类仍是 `wb-warning` 红字，与现在的横幅口径不一致——`src/client/Workbase.tsx:179`（所有对话框共用错误行）、`RestoreSettings.tsx:146/147/157`、`BackupSettings.tsx:79/93`、`Search.tsx:120`、`TodoDetail.tsx:113`、`Composer.tsx:202/204`、`Workbase.tsx:215`。按用户目前口径（选「跳过吧」）本轮一处未改。字段校验类（`DirectoryInput.tsx:39`、`Settings.tsx:128`、`TodoDetail.tsx:112`、`TerminalSettings.tsx:211/234/285`）应继续保持红字，不要并入横幅；宿主插槽内的 `NativeComposer.tsx:473` 与 `ColoredTerminal.tsx:155` 需按插槽视觉单独判断。

### 2026-11-14 · README 待实现清单与工作台待办对齐

**背景**：用户要求 README「待实现功能」补上「项目迁移」与「迁移记录」，并要求这份清单与工作台待办双向对齐，已完成的条目不再列出。此前 README 只列了 3 项（统计卡片、主题选项整合、代码协作），工作台待办里只有当轮发现的 5 条缺陷，两处互不相通。

**决策**：
1）README 清单只承载「未实现」这一种状态，并在标题下写明对齐规则：已完成条目从这里移除，新需求先记入待办再补到这里。不把「已完成」「进行中」写进 README，避免两处各记一份状态、必然漂移。
2）「项目迁移」「迁移记录」不重新设计语义，直接沿用 `docs/PRD.md` §8 已定义的口径（`docs/PRD.md:249-259`）：迁移分「更新目录」与「迁入已有项目」两条路径，预览后确认、原子提交、失败完整回滚；迁移记录按批次保存来源／目标／原新目录／实体关联／设置快照与 72 小时撤销期限，到期只读，没有真实迁移成功前不生成已完成记录。前置条件写进待办：宿主当前没有安全的绑定目录更新接口，实现前须按 `docs/HOST-COMPATIBILITY.md` 复核，缺失就保持未实现，界面不得模拟成功。
3）同步结果：README 5 项 ↔ 工作台 5 条未完成待办（`a28b9106` 项目迁移、`c991a927` 迁移记录、`2ac1a903` 统计卡片、`9582eccf` 主题选项整合、`78e40316` 代码协作）。抽屉宽度那条（`9b81a9e1`）已实现并关闭——用户在「是否改成连续收缩」一问上选了保持现状，故不出现在 README 清单里。

**证据**：`README.md:27-35`（清单 + 对齐规则）；工作台待办 5 条均 `done:false`、`creator:agent`，备注写入了验收口径与依赖；`docs/PRD.md:249-259` 为迁移与撤销的既有需求文本。本轮只改文档与待办，没有代码改动，故未重跑 typecheck／test／build。

**遗留**：README 清单与待办之间仍靠人工保持一致，没有自动化校验；约定冲突时以工作台待办为执行侧真源、README 为对外承诺，改 README 前先核对待办状态。迁移两项依赖宿主接口，能否落地取决于后续 `host:check` 的探测结果。

### 2026-11-13 · 设置默认通用配置、搜索框按顶栏居中与入口前短分隔线

**背景**：三条用户待办——设置页默认进入的页签不对、header 搜索框看着没居中、新会话页「工作台」入口左侧的竖线从顶到底拉满且两侧间距不对称。

**决策**：
1）设置默认固定 `general`。旧逻辑用持久化的 `preferences.selectedProject` 猜上下文，但设置只有 `src/client/Workbase.tsx:144` 一个入口，没有项目参数，结果在项目页开设置会跳到项目配置。
2）搜索框居中坚持不改 DOM。原先它靠 `flex:1 1 140px` 吃剩余空间再 `margin:0 auto`，剩余空间左右不等（品牌侧约 200，右侧状态区加按钮约 227），于是中心左偏。放弃「grid 三列 + 把已同步并进 header-actions」，因为那要同时改原型 `header()` 与 `Workbase.tsx` 结构，且两侧 `1fr` 在窄宽度下不会自动收窄搜索框。改为绝对定位居中，带宽按两侧实测占位预留；「最近活动」出现时它再多占约 143px，所以用 `:has(.header-activity)` 单独收窄带宽，保证任何宽度都不压到右侧文字。
3）分隔线不再用整条 header 高度的 `border-inline-start`，换成 16px 伪元素竖线（与顶栏 `header-separator` 规格一致），竖线两侧各 8px：`padding-inline-start:8px` 给左、`gap:8px` 给右，因此「工作台图标到竖线」与「左侧内容到竖线」等距。

**证据**：`docs/ui/ui-directions.html:1007-1010`（三条带宽规则）→ 生成物 `src/client/prototype.css:1005-1007`，宽度型 `@media` 残留 0、`@container workbase` 71 处、`:scope.c` 39 处；连续两次 `node build.mjs` 后 `lib/client.js` SHA-256 都是 `FA86D6CF…F703C172`（1230511 字节）。`npm run typecheck` 通过；`node --import tsx --test test/client-entry.test.ts test/settings-render.test.ts test/prototype-css.test.ts` 21 项全过；`npm test` 254 项：249 过、5 红，红项全部是本机 `EPERM: operation not permitted, symlink`（备份/恢复/维护用例的符号链接权限限制，与既有记录一致）。`test/client-entry.test.ts:309-311` 改为断言新规则形状（`grid-area:1/2` + `border-inline-start:0`、`gap:8px` 与 `padding-inline-start:8px`、`::before` 的 `width:1px;height:16px`）。

**实测边界（安装与生效）**：`npm pack` 出的 `dsh-workbase-1.0.1.tgz` 用 `plugin_manager install_bundle`（target 直接给 tarball 绝对路径）装进 desktop profile，`profiles/desktop/package.json` 的依赖变成 `"dsh-workbase": "file:D:/Projects/dsh-workbase/dsh-workbase-1.0.1.tgz"`，安装结果 `application: applied`，装进去的 `lib/client.js` 与本地构建 SHA-256 相同。分层结论：服务端层（存储域、RPC、工具注册）安装完成即重载生效；客户端层（注入浏览器的 `lib/client.js`）需要刷新页面才换，**不需要重启宿主**——用户刷新后确认三处改动全部生效。因此「插件页更新后没热更新」的观感来自两件事：插件页按 registry 版本比对，而 `dsh-workbase` 一直是 `1.0.1`（无版本可更新），且本地 tarball 来源在批量更新里通常被跳过。

**遗留**：浏览器视觉回归没有自动化证据——本机 `node_modules` 没有 playwright，`verify-ui.mjs` 仍硬编码 `/tmp` 与 macOS Chrome 路径，本次只有用户刷新后的口头确认（设置默认页、搜索框居中、竖线两侧等距）。带宽常数由中文文案实测占位推算（`780` 给「最近活动」留 44px 余量），英文界面下品牌与按钮更宽，后续若换语言出现挤压，调这三个常数而不是改定位方式。另外：本地 tarball 来源无法在插件页自助更新，改代码后必须重新 `build` + `pack` + 安装。

### 2026-11-13 · 未知偏好键不再阻断插件启用

**背景**：用户启用 1.0.0 报 `domain 'dsh workbase': stored global does not match its schema ... unrecognized_keys ["extras"]`。`~/.dsh/storages/dsh_workbase.json` 的 `preferences` 里有 `{"extras":{"bulkUpdate":true}}`；仓库历史、已安装产物与 DSH 宿主存储代码里都搜不到 `extras`／`bulkUpdate`，属旧版本或外部写入遗留的键。

**决策**：先就地修数据（备份后删掉该键）解阻塞；再把 `preferencesSchema` 的 `.strict()` 去掉，让宿主读整份 global 时按 zod 默认 strip 丢弃未知偏好键。RPC 侧不跟着放宽：`preferencesPatchSchema` 结尾显式 `.strict()`，客户端多带键仍被拒绝。没有改成 passthrough——未知键不属于本插件，留着只会继续漂移。

**证据**：修数据前 `stateSchema.safeParse` 明确报 `unrecognized_keys ["extras"]`；删键后同一探针对修复后的文件返回 `PARSE_OK`（18 个已知偏好键齐全）。改 schema 后对**带 extras 的原始备份**跑同一探针同样 `PARSE_OK`，即旧数据无需再手工清理也能激活。`npm test` 254 项：249 过、5 红（仍是本机符号链接权限与缺 `sqlite3` 两项环境限制）。`npm run typecheck`、`npm run build` 通过。

**遗留**：其他机器若也有同类遗留键，需修数据或升级到带本修复的版本；本机 desktop profile 已装 1.0.0，要更新到 1.0.1 才带此修复（数据已修，当前即可激活）。

### 2026-11-13 · 发版文档同步改为同版本幂等

**背景**：1.0.0 推送后 GitHub Actions 的 release 运行失败，npm 仍停在 0.3.1。本地用 `prepare({ nextRelease: { version: '1.0.0' } })` 直接复现：`[sync-docs] ... 未命中「当前源码与本地包版本」`。原因是开发日志的「当前状态」在开发期已先写成 `1.0.0`，发版要写的也是 `1.0.0`，替换后文本不变，插件把「没变化」当成「没命中」抛错，整次发版在 `npm publish` 之前中止。

**决策**：判据从「替换后文本是否变化」改成「正则是否匹配到标记」——匹配到就视为已同步（幂等），完全匹配不到才中止。保留原有的严格性：文档标记被删改时仍然失败。正则先去掉 `g` 标志再 `test()`，避免 `lastIndex` 让重复判定结果漂移。没有给这个脚本加测试：它固定改写仓库里被跟踪的日志文件，测试会污染工作区，因此改用临时探针核对两种形态，结论记在这里。

**证据**：探针 `node <tmp>/wb-sync-probe2.mjs 1.0.0` 输出 `SYNC_OK 1.0.0` 且 `git diff` 为空（同版本幂等）；换 `1.0.1` 输出 `SYNC_OK 1.0.1`，`git diff --stat` 显示 `dev-log.md | 10 ++++----`（5 处版本标记、安装包名与哈希说明被改写），随后已还原。修复前同一条探针抛 `SYNC_FAIL`。

**遗留**：本机没有发版凭据，改完只能靠下一次 push 触发的 Actions 验证；该次运行是否还有别的失败步骤（门禁、trusted publishing 身份）仍未确认，见 Actions 页面。

### 2026-11-13 · 修复 Windows 备份失败与锁文件内部源

**背景**：推送前按门禁跑 `npm test`，253 项里 16 项失败。逐项定位后是两类问题：一是 Windows 上每次备份都会失败（`src/server/backup.ts:180` 用只读句柄刷盘），二是 `package-lock.json` 有 17 个包的 `resolved` 写成了内部源，CI 冷缓存 `npm ci` 会直接 `ENOTFOUND`。

**决策**：备份归档的刷盘改成读写句柄 `r+`——`FlushFileBuffers` 要求句柄带写权限，只读句柄在 Windows 返回 `EPERM`，改后 Linux 行为不变，语义仍是「发布前刷盘」。锁文件只把 `resolved` 的主机换回 `registry.npmjs.org`，integrity 不动，因此不重新解析版本，也不改依赖。剩下 5 项失败属本机环境限制（创建符号链接需要 `SeCreateSymbolicLinkPrivilege`、PATH 里没有 `sqlite3`），不为它们改产品代码或测试。

**证据**：修复前 16 红，其中 10 项是 `restore.test.ts` 的 `ZodError: archive undefined`——根因不是恢复本身，而是备份没产出归档：直接跑 `BackupManager` 得到 `phase: failed`、`message: EPERM: operation not permitted, fsync`。`node -e` 对只读 fd 调 `fsyncSync` 可复现同一 EPERM，改 `r+` 后同一探针返回 `phase: completed` 并落盘 `dsh-20261113-220546-b9dd8031.tar.age`。修复后 `npm test` 253 项中 248 过、5 红，残留原因只有 `EPERM ... symlink`（4 项）与 `spawn sqlite3 ENOENT`（1 项）。空 `--cache`、公共源、原锁文件跑 `npm ci` 复现 `ENOTFOUND internal-host.example`（命中 70 处引用）；换主机后的锁文件在同样条件下加装 434 包、退出 0。`npm run typecheck` 通过；`npm run build` 两次均为 1228584 字符、`lib/client.js` SHA-256 均 `8BCA72095EFFA729C6068139EA54338777A225A7B43BC3850BC4867D70ED8723`。

**遗留**：`npm test` 在本机无法全绿，备份／恢复相关 5 项只能在 Linux（CI）验证；Windows 真实 profile 里的备份仍未实际走一遍。1.0.0 的门禁与发版结果要在推送后核对。

### 2026-11-13 · 核验桌面rc.3实际接口与安装差异

**背景**：用户要求检查刚更新的桌面端兼容性；此前插件更新字段曾因维护脚本与模拟接口漏项未被发现，因此本次不能仅以方法存在或脚本退出码判断兼容。

**决策**：对照本机app.asar、已接受rc.2基线、此前实际插件管理器副本和官方Release／标签差异。将安装不一致、旧基线缺声明和真正接口变化分别解释；人工补核脚本尚未覆盖的终端、语音、侧栏与工作区Factory。既有数据保护及官方套件路由保留，本次只核验与记录，不接受基线或执行安装重启。

**证据**：`npm run host:check`报告21模块、2阻断／26待复核、退出1；其中17模块指纹与旧基线相同。实际应用为0.2.2-rc.3、构建`6b729fedde0c8fd03af7afdf5a711aa64fe87c3b`，Node24.21.0与pnpm11.28.5未变。`shasum -a 256 /tmp/dsh-update-review/lib-index.js /tmp/dsh-compat-rc3/@deepseek-ai/dsh-plugin-manager/lib/index.js`两者均为`33cbad2bdce9679a9f4fbebe072db87ecbb162e0ceb93237f6a627de07d3ab74`，remote-client也一致。`gh release view dsh-v0.2.2-rc.3 --repo deepseek-ai/deepseek-harness --json tagName,url,body,publishedAt`与正式标签compare已获取；实际构建提交compare返回404，不能宣称逐提交远程对照完成。源码路径、参数、安装哈希及原始报告见`docs/ui/verification/host/assessment.md`。本次没有新增代码或执行额外测试／构建。

**遗留**：最新五项审查修复的dist／lib仍未安装，安装客户端哈希对应上一轮自动更新修复。`NativeComposer.tsx:142`的top覆盖与官方`ModelSelect.module.css:97-102`的bottom锚点仍并存；未验证视觉或真实用户流程。终端／语音／侧栏等补核范围尚未全部进入自动指纹清单，旧基线缺类型记录且安装不同，不自动覆盖。未提交或发布。

### 2026-11-13 · 修复终端显示恢复与国际化审查问题

**背景**：用户要求修复审查确认的五项问题：配色切换丢失已结束终端画面、诊断误翻译用户会话名称、默认Shell存储失败仍提示成功、恢复阻断原因未翻译，以及文档对内置模式规则的矛盾。

**决策**：两种终端显示共享只调用公开方法的挂载适配，closed／failed时补用connect获取官方完整快照；跟随和停用保留薄接线但渲染原官方组件，不拷贝或改写宿主私有xterm。默认Shell仍由官方保存，只读核对已确认偏好键，不用发现结果的首项兜底证明成功。诊断新增可选sessionTitle并保留旧title兼容；客户端只翻译固定标签。恢复逐条翻译已知阻断原因，动态路径作为参数原样保留。PRD和当前实现表统一内置／自定义模式规则。

**证据**：官方`dsh-api-terminal-controller/src/client/model.ts`的mount跳过closed／failed，而connect通过remote.attach取得新流；服务端`src/terminal.ts`的attach首帧包含serializer.serialize完整screen。官方`src/client/shell-preference.ts`吞掉写入异常，`src/client/index.ts`的launchShells会兜底首项。工作台改动可从`ColoredTerminal.tsx`、`entry.tsx`、`TerminalSettings.tsx`、`DiagnosticsPanel.tsx`、`RestoreSettings.tsx`、`i18n-en.ts`及`shared/diagnostics.ts`复现核对。`npm run build`退出0，客户端1228584字符；`npm pack --ignore-scripts --pack-destination /tmp --json`生成1.0.0包528476字节，entryCount为6。退出主进程30325的`kill -TERM`被自动审批拒绝，操作没有执行，尚未安装和重启。

**遗留**：自动审批要求本轮明确授权退出宿主进程后才能继续安装重启；按已有约定不追加测试、类型检查或界面验收。已结束终端完整快照依赖宿主仍保留该终端，宿主已清理时沿用官方不可用状态。官方偏好键若变化需按HOST-COMPATIBILITY记录复核。未提交、推送或发布npm。

### 2026-11-13 · 自动更新批次跨热重载与入口测试修复

**背景**：一键更新审查发现自身热更新会卸载控制器，丢失最终结果并让新实例重复自动检查；入口测试的宿主模拟落后于终端及官方组件接线，断言前即失败。

**决策**：在window中保存带版本的批次数据、订阅和首次启动选择，新控制器复用状态，旧控制器只允许在途官方请求收尾。官方更新Promise仍可提供最终结果，不新增远程恢复接口，也不把不存在的在途记录当作成功；响应丢失停止后续安装。测试补齐宿主原子字段、可选注入、插槽与hook模拟，xterm保持外部依赖；按rc.2公开契约补充plugins.item类型及终端快照类型，不改变终端行为。

**证据**：`test/plugin-update.test.ts`新增4项回归覆盖热重载完成、未知结果、禁用选择与检查中卸载；`test/client-entry.test.ts`新增共享window两次真实入口挂载，核对只调用一次检查安装、保留弹窗、忙状态及最终结果。`npm run typecheck`退出0；`npm test`253/253通过，完整输出在`/tmp/dsh-update-review/full-tests.log`。`npm run build`及`npm pack --ignore-scripts --pack-destination /tmp`退出0，客户端1225879字符，六项1.0.0包527.7kB；客户端SHA-256 `2a18bbeebc1f4af1e246ac3d36f955c46e2274886d646eb94e33b2089955b754`，包SHA-256 `56e61f3a115367925cd2e38585506cb91bf9bcad56d78f49579a9553bccd3229`。原主24475正常退出，经进程门禁后官方desktop remove/add与启动退出0；`pgrep -fl '^/Applications/DeepSeek Harness.app/Contents/MacOS/'`记录新主27975／宿主28045。

**遗留**：未触发其他真实插件在线更新；本机工作台为file包来源，不支持registry在线自更新。真实自身在线更新、权限／网络故障和界面未验收；需要重启生效的安装不自动重启Harness。

### 2026-11-13 · 下载文字悬停与恢复默认一致

**背景**：用户要求重新下载的鼠标悬停样式与恢复默认一致。

**决策**：按官方字段reset规则，下载文字默认使用label-secondary，hover:hover能力下未禁用时使用label-primary；移除下载下划线，保持文字动作。

**证据**：官方`dsh-client-ui-primitives/lib/settings-form/fields.module.css`的reset默认／悬停颜色为依据，`styles.css`下载动作同步并保留禁用和焦点；原型reset和palette-download-text同步无下划线悬停变色，UI规范同步。`npm run build`退出0，客户端1224049字符；六项1.0.0包527.4kB，shasum `7bbfbd54028855633a09bf17d5a40f651cf8815e`。主23691正常退出并通过门禁；首次安装registry地址误写导致ENOTFOUND，已停止该命令，正确registry重试add与启动退出0；新主24475／宿主24525。

**遗留**：未追加测试、类型检查或实际视觉验收。

### 2026-11-13 · 终端字段去掉已自定义标签

**背景**：用户认为字号旁的「已自定义」标签冗余，要求移除并只保留恢复默认。

**决策**：复用原官方SettingsValueField，仅在终端扩展字段内隐藏Tag；不将overridden强制设为false，因为官方同时用它控制恢复默认按钮。

**证据**：官方SettingsValueField的overridden分支同时渲染Tag与重置button；`styles.css`通过限定`data-workbase-terminal-settings`、`wb-terminal-value-field`及字段头的`data-tone`隐藏标签，字号与两项命令限制共用。UI规范同步，原型原本无该标签。`npm run build`退出0，客户端1223989字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包527.4kB，shasum `fd865882cabe79a514b7d0e49b461e450633e021`。桌面主22692正常退出，进程退出门禁通过，官方desktop remove/add与启动退出0；新主23691／宿主23726。

**遗留**：未追加测试、类型检查或实际视觉验收；选择器基于当前官方字段结构，宿主更新改变该结构时需复核。

### 2026-11-13 · 字体首次展开时保持表单高度

**背景**：用户反馈字体下拉框第一次打开出现跳动。

**决策**：将字体异步状态放入固定高度的portal菜单，并给字体滚动层预留滚动条空间；不延迟展开、不提前请求字体权限，不修改官方定位代码。

**证据**：`TerminalSettings.tsx`的FontPicker原在Menu后条件渲染加载／失败／空结果段落，首次请求完成时增删表单高度；官方`useAnchoredPosition`通过ResizeObserver、scroll事件与逐帧锚点矩形追踪重新定位。现用Menu的children将提示留在菜单滚动层，`styles.css`增加字体菜单scrollbar-gutter:stable，UI规范同步。`npm run build`退出0，客户端1223698字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包527.3kB，shasum `c70f0b905c0c7c610894f14231eb5038c3489eb4`。主21679／宿主21710正常退出并通过退出门禁，官方desktop remove/add及启动退出0；新主22692／宿主22726存在。

**遗留**：依据静态代码修正布局变化链路，未追加测试、类型检查或真实首次展开视觉验收；最终效果待用户实际使用确认。

### 2026-11-13 · 配色与Shell短列表自适应高度

**背景**：用户截图显示六项配色下方存在大面积空白，要求配色与Shell下拉均减少空白。

**决策**：配色新增独立菜单类，与Shell设置height:auto，上限320px与内部滚动保留；字体继续按之前要求固定高度，避免扩大本次调整范围。

**证据**：`TerminalSettings.tsx`配色`listClassName`改为`wb-terminal-palette-menu`；`styles.css`拆分字体固定高度和Shell／配色自适应高度，保持minWidthFromAnchor等宽。原型`#terminal-shell-menu,#terminal-palette-menu`只覆盖height:auto，字体规则未改。`npm run build`退出0、客户端1223526字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包527.3kB，shasum `0098f0d73a914c434b1e37206cba8cec1a3d9053`。主21110／宿主21141正常退出，退出门禁通过后官方desktop remove/add及`open -a "DeepSeek Harness"`均退出0；重启后主21679／宿主21710。

**遗留**：未追加测试、类型检查或浏览器视觉验收。

### 2026-11-13 · 下载文字入口右对齐并合并配色说明

**背景**：用户指出配色说明固定占两行，并标注选择框左侧为下载入口位置，要求使用与小字同字号的可点击文字。

**决策**：说明与已下载状态使用单段短文案；左侧标题行首放标签、末端放12px下载文字。视觉去掉按钮外观，保留原生按钮语义、键盘焦点与禁用，失败提示独立保留，窄面板自然换行。

**证据**：`TerminalSettings.tsx`将完成状态并入唯一说明段，下载使用`wb-terminal-text-action`；`styles.css`标题行`justify-content:space-between`，操作继承12px辅助字与18px行高，移除边框／背景；`i18n-en.ts`补合并说明译文。原型删除`terminal-palette-note`及对应JS引用，保持下载事件与语言切换。`npm run build`退出0、客户端1223351字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包527.2kB，shasum `7cc315aa31e638f3d837e2745f12ce422143aa1d`。主20521／宿主20552正常退出，退出门禁通过后官方desktop remove/add与`open -a "DeepSeek Harness"`均退出0；重启后主21110／宿主21141。

**遗留**：按约定不追加测试、类型检查或浏览器视觉验收；构建成功不代表实际显示已验收。

### 2026-11-13 · 配色下载动作前置与终端扩展英文

**背景**：用户截图显示下载按钮与离线说明堆在右侧选择器下，要求优化位置、工作台入口改为「终端扩展」并适配新增功能英文。

**决策**：下载动作置于左列配色标题旁，右列保持统一控制宽度，离线／失败信息归左侧说明。仅更名工作台开关，官方插件目录名称保留。已有配色词典沿用，补短动作与预览标签；固定示例代码拆分后不参与翻译，避免整段混排文案查词失败。依指定技能沿既有HTML隔离演示迭代，不另建原型项目；设计约定暂存`/tmp/terminal-layout-contract.md`。

**证据**：`src/client/TerminalSettings.tsx`的`wb-terminal-palette-heading`包裹标题与下载按钮，`Settings.tsx`开关及说明改名；`i18n-en.ts`补终端扩展、终端预览及短下载动作；`styles.css`沿用34px高度、弹性换行及650px面板断点。`docs/ui/ui-directions.html#demo=terminal-settings`同布局且增加配色语言切换，源码核对新ID、标签关联与下载／保存分离状态。`npm run build`退出0，客户端1222479字符，比前轮增加799；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包527.1kB，shasum `9a453f1f70b002b6802eca3d5f7763ea6f5567dd`。主19383／宿主19424正常退出，退出门禁通过后官方desktop remove/add及`open -a "DeepSeek Harness"`均退出0；重启后主20521／宿主20552。

**遗留**：不追加测试、类型检查、浏览器或真实界面验收。正式配色保存链路及官方终端接线保持既有实现。

### 2026-11-13 · 独立终端色板与Catppuccin显示适配

**背景**：用户要求实现独立配色与Catppuccin；官方公开字体与Shell设置，但完整ANSI色板与xterm实例没有公开跨插件入口。

**决策**：新增完整色板持久化和固定官方palette下载；自实现必要的本地显示层，复用官方插槽注入的TerminalView，保留创建／输入／控制权／关闭／重连归属。使用与官方一致的MIT xterm与FitAddon打入单文件，避免不完整的两色方案。只有独立色板启用时替换显示，恢复跟随或停用时撤销；不修改官方注册项或源码，不通过OSC伪造配置。

**证据**：官方`dsh-client-ui-sidebar-terminal/src/client/index.ts`的`sidebar.right.pane.tab`注册提供view、keyedHooks.terminal、hooks.theme；`terminal.tsx`使用mount／write／resize／acknowledge协议。实现入口`src/client/ColoredTerminal.tsx`，共享校验`src/shared/terminal-palette.ts`，固定源下载`src/server/terminal-palette.ts`，统一保存`src/client/TerminalSettings.tsx`。源码核对发现普通snapshot钩子必须传selector，已按官方bindSnapshotSelector接线。最终`npm run build`退出0、客户端1221680字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项1.0.0包，527.0kB，shasum `5285ee5e768219ce2d8d3110e8afd78a55854b7e`。主2760／宿主2834经SIGTERM正常退出，退出门禁通过后官方desktop remove/add与`open -a "DeepSeek Harness"`退出0；`pgrep -fl '^/Applications/DeepSeek Harness.app/Contents/MacOS/'`显示重启主19383／宿主19424。

**遗留**：遵循用户授权，仅构建、安装与重启；不追加测试、类型检查或界面验收。真实色板显示、程序OSC覆盖、输入控制权与重连行为尚未验收，不将源码契约核验当成运行时证据。

### 2026-11-13 · 字体下拉箭头对齐

**背景**：用户截图指出字体输入右侧下拉箭头样式异常，文本字符`⌄`随字体基线偏移。

**决策**：复用官方12px下拉SVG图标，在16px容器内flex居中并消除文本行高；保留右侧12px与仅装饰、不独立点击的输入式下拉行为。原型已使用SVG，无需改动。

**证据**：`TerminalSettings.tsx`使用`IconChevronDownOutlineRegular`，`styles.css`的`wb-terminal-font-chevron`改为固定尺寸居中；UI第0节同步。`npm run build`退出0，客户端850097字符；`npm pack --ignore-scripts --pack-destination /tmp`生成1.0.0六文件包。主PID96405／宿主96440，经SIGTERM正常退出后，带退出门禁的官方desktop remove/add及`open -a "DeepSeek Harness"`均退出0。

**遗留**：未追加测试、类型检查或真实界面验收，最终视觉仍需用户确认；未提交、推送或发布npm。

### 2026-11-13 · 修正终端保存与控件对齐

**背景**：用户反馈正式终端页点击保存无响应，字体与其他输入宽度不齐、展开按钮独立；指定prototype-craft调整输入式下拉、菜单等宽及固定高度，并要求字体预览放在字体设置下方。

**决策**：根因是混用SlotCore与插件侧SlotRegistry接口：前者有`isLive()`，后者只在内部hostFace提供，工作台直接调用会在保存try之前抛错。改以`entriesOfSlot`实际赢家身份确认接点，检查纳入失败处理，保存后显示成功提示。布局根因是官方Menu的className仅用于锚点根，listClassName才用于portal菜单；现锚点满控件列、菜单通过listClassName固定320px高及内部滚动，官方minWidthFromAnchor控制实时等宽，低高度受可用空间约束。字体输入直接展开，独立按钮改为不可点击箭头；预览紧随字体／字号、位于Shell前。原型仍用HTML/CSS/JS模拟数据，正式客户端复用原模型，无新后端或依赖。

**证据**：插件侧接口见`node_modules/@deepseek-ai/dsh-client-ui-renderer/lib/types/client/registry.d.ts`及`lib/client.js`的entriesOfSlot与hostFace；核心isLive见`dsh-client-ui-slots/lib/index.js:251`。Menu根与弹层映射见`dsh-client-ui-primitives/lib/index.js:2700–2748`，对应修复在`TerminalSettings.tsx`、`entry.tsx`、`styles.css`；视觉真源`demo-source-terminal-settings`去掉terminal-font-toggle及相关事件，预览移动并同步命令输入320px列。指定技能只静态阅读核对，未启动预览或浏览器。`npm run build`退出0、客户端849959字符；`npm pack --ignore-scripts --pack-destination /tmp`六项白名单、1.0.0、429.2kB。主PID93470／宿主93501，主进程SIGTERM退出；带退出门禁的官方desktop remove/add及`open -a "DeepSeek Harness"`均退出0。

**遗留**：按用户约定未追加测试、类型检查或真实界面验收；保存实际持久化、字体菜单低高度定位及全部控件最终几何仍需真实使用确认。后续宿主能力核验须区分核心内核与实际提供的服务实例，不能仅见同名公开类型就视为可调用。未提交、推送或发布npm。

### 2026-11-13 · 修正终端目录重复入口

**背景**：用户截图显示内置插件配置中有两个终端。上一轮以同名priority注册接管页面，只核对了详情渲染选举，漏查官方目录的原始ledger投影。

**决策**：移除工作台对`plugins.item#shell`的注册，保留原官方唯一目录项；通过公开`plugins.detail.section`挂载已有整页表单。按`entriesOfSlot`实际赢家核对官方条目及注入，监听开关和条目变化，卸载先取消订阅再撤扩展。仅扩展实际挂载时，以`[data-plugin-item-detail="shell"]>div:has([data-workbase-terminal-settings])>[data-plugin-config]`收起原官方表单；关闭／移除／渲染失败时恢复原表单，缺少`:has`时不接管展示。不改目录数据、注册对象或官方源码，不代点DOM保存。前置配置、字体访问、唯一按钮及原官方保存状态保护保留。

**证据**：官方`dsh-client-ui-plugin-manager/src/client/config-ledger.ts:61`直接对`entries('plugins.item')`做map，未按id去重；`PluginManagerPage.tsx:650–667`提供`data-plugin-item-detail`／`data-plugin-config`及随后渲染的详情扩展。接线位于`src/client/entry.tsx`的可选configForms／locale注入，样式位于`styles.css`终端适配段。`npm run build`退出0，客户端849002字符；`npm pack --ignore-scripts --pack-destination /tmp`生成1.0.0六文件包、428.9kB。本轮主PID92306／宿主92339，主进程SIGTERM正常退出，带桌面进程退出门禁的官方desktop CLI remove/add及`open -a "DeepSeek Harness"`均退出0。

**遗留**：按用户约定未追加测试、类型检查或真实界面验收；目录修正与单按钮显隐的实际页面效果尚需用户确认。宿主未来调整详情data属性或DOM层级时需同步核对适配，不能仅核对插槽注册类型。未提交、推送或发布npm。

### 2026-11-13 · 终端原型同步正式页

**背景**：用户确认将已调整原型同步正式代码，要求真实本机字体下拉、配置前置，并与官方命令限制共用唯一保存按钮。

**决策**：`entry.tsx`在官方`plugins.item#shell`就绪且仍为原赢家时按较低priority注册包装，继承原标签／摘要／locale及注入，订阅条目变化和显隐开关，卸载先停订阅再撤注册。`TerminalSettings.tsx`复用官方命令状态／动作与字体模型，唯一按钮按命令→字体→Shell协调；官方void保存以saving开始及结束、failed／dirty状态确认，30秒未知停止。任一失败保留未保存草稿，不回滚或重复写已成功域，离开中止后续步骤。字体列表在点击手势下调用浏览器`queryLocalFonts`，只展示真实family并去重／搜索，不支持或拒绝时保留手动输入。官方字段组件通过外层布局适配右侧320px控件列和650px容器断点，不新增运行时依赖。

**证据**：实现位于`src/client/TerminalSettings.tsx`、`src/client/entry.tsx`及`styles.css`终端段；README、PRD、UI第0节和本日志当前状态已同步。`npm run build`退出0，客户端848925字符，相对上一轮840295增加8630字符。`npm pack --ignore-scripts --pack-destination /tmp`生成1.0.0包，六项白名单、428.9kB。本轮主PID87757／宿主87789，主进程SIGTERM正常退出；安装命令先确认桌面进程退出，官方desktop CLI remove/add均退出0，安装`dsh-workbase@1.0.0`后`open -a "DeepSeek Harness"`退出0。

**遗留**：按用户约定未追加测试、类型检查或浏览器／真实宿主验收；本机字体权限、官方页面条目热切换、跨域部分失败及默认Shell新建终端行为仍需真实使用确认。构建安装结果不代表这些行为已验收。未提交、推送或发布npm；独立终端配色和Catppuccin继续待公开接口。

### 2026-11-13 · 终端配置前置与整页单按钮方案

**背景**：用户继续要求字体等新增项插到官方命令配置上方，并与官方共用同一个保存按钮。

**决策**：纠正此前只考虑detail.section追加能力的判断。公开SlotCore允许同名list条目按不同priority共存并选取最低值作为展示者，可基于此适配终端页表现层，复用官方命令表单的注入状态、校验与保存动作；不需修改官方源码或模拟点击DOM。统一按钮仍是多个域的保存编排，不承诺跨域原子写入。原型移除官方独立保存，将字体／字号／Shell和字体预览放到命令限制前，底部仅一个保存。

**证据**：`node_modules/@deepseek-ai/dsh-client-ui-slots/lib/types/index.d.ts:773–781`明确list同id的priority选举与精确优先级冲突；`dsh-client-ui-settings-shell/src/client/index.ts:51–53`注册官方`shell`，注入ShellCardController状态及动作；`shell-card-controller.ts:60–61`返回hook与form.actions。`PluginManagerPage.tsx:664–667`仍只在官方表单后渲染detail.section。原型`demo-source-terminal-settings`的officialDraft／officialDirty及统一save分步调用三个mock保存，已成功部分更新saved，失败草稿保留且重试不重复写入。

**遗留**：本轮仅改原型与记录，正式适配尚未实施，仍需处理官方条目热重载、原始注入生命周期及void保存动作的状态确认；未构建、安装、重启或浏览器验收，未提交或推送。真实字体列表能力仍待确认。

### 2026-11-13 · 终端字体下拉与保存布局原型

**背景**：用户反馈终端页字体需要已安装字体下拉，配置过长且保存按钮重复，指定prototype-craft优化布局。

**决策**：在既有原型内追加隔离演示，不改正式运行代码；字体可搜索下拉兼容手动输入，短控件右对齐且窄面板上下排列，新增三项合并为底部一次保存。官方命令表单保存保留；不画成当前公开接点已经支持整页统一提交。模拟两个持久化域的部分成功，保留失败部分草稿并跳过已成功写入。

**证据**：原型`docs/ui/ui-directions.html`的`demo-source-terminal-settings`及两个演示选择器，加载器兼容惰性template，与既有JSON演示共用缓存与iframe。`sync-ui.mjs:168`只读取无属性的style，演示style标记data-demo-library，不进入正式CSS生成。官方`dsh-client-ui-theme/src/client/FontFamilyRow.tsx`仅提供文本输入；`dsh-client-ui-settings-shell/src/client/ShellCard.tsx`直接调用官方SettingsForm，`shell-card-controller.ts`拥有自己的SettingsFormModel。对实际app.asar桌面／主题源文件执行queryLocalFonts/listFonts/fontList/local-fonts/font-access/font-manager定向搜索，读取12文件无命中；这不证明所有宿主模块均不存在能力。按指定技能只静态核对源码，既有8765预览服务可供用户打开。

**遗留**：真实字体枚举需要后续核验本地字体访问能力；当前原型只使用示例字体。正式组件仍是分区保存，未构建、安装、重启或浏览器验收，未提交或推送。

### 2026-11-13 · 官方终端配置落地

**背景**：用户确认落地字体、字号及默认Shell，要求开关在工作台「其他组件 → 终端」，字段在官方「插件 → 终端」页。

**决策**：新增默认关闭的`terminalSettingsVisible`，增量命令去除默认值，兼容旧持久化状态；通过可选`configForms`与公开`plugins.detail.section`挂载，字体复用官方revision-fenced暂存模型。Shell以官方`mainView`持有计数选取唯一真实会话，通过可选`webTerminals`发现与保存；与字体分别保存，旧请求中止，保存时重核身份。配色无已确认公开接点，继续保留待实现项。

**证据**：实现见`src/client/TerminalSettings.tsx`、`entry.tsx`、`Settings.tsx`，数据链见`src/shared/model.ts`、`commands.ts`、`src/server/service.ts`；官方主视图判定可复现于`node_modules/@deepseek-ai/dsh-client-ui-session/lib/client.js:989–990`，终端发现／保存契约见上条核验记录。`npm run build`退出0，客户端840295字符；`npm pack --ignore-scripts --pack-destination /tmp`生成`/tmp/dsh-workbase-1.0.0.tgz`，六文件、426.7kB。主PID82621经SIGTERM退出，带进程退出门禁的官方desktop CLI remove/add均退出0，重新安装`dsh-workbase@1.0.0`，`open -a "DeepSeek Harness"`退出0。

**遗留**：按用户约定不追加测试、类型检查或界面验收，真实服务启停、字体热更新与默认Shell新建终端尚未验收；独立配色及Catppuccin仍待公开接口。未提交、推送或发布npm。

### 2026-11-13 · 官方终端页面扩展与配置契约核验

**背景**：用户指定终端美化开关放工作台「其他组件 → 终端」，字体、字号、配色与默认启动器放官方「插件 → 终端」，要求先核验官方接口。

**决策**：官方终端详情扩展采用公开`plugins.detail.section`，不替换已占用的`plugins.item#shell`。字体／字号复用`ui-theme`与`ctx.configForms.get('ui-theme').mutate(ops, expectedRevision)`，支持暂存保存、拒绝和并发冲突处理；官方`theme.setFontFamily('terminal', value)`／`setFontSize('terminal', px)`也已有即时写入入口。默认启动器优先限定为浏览器记忆的交互Shell，通过官方发现／选择接口；不把部署级Shell配置误判为在线可编辑。独立ANSI配色无已确认公开面，OSC是程序输出路径，不作为配置页直接应用方案。

**证据**：从`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`读取根package.json确认版本／提交，按`check-host.mjs`的archive读取方式提取官方src至`/tmp/dsh-terminal-5gB1fc`；以下路径相对于归档`dsh/node_modules/@deepseek-ai/`：`dsh-client-ui-plugin-manager/src/client/slot-contract.ts:185`声明扩展插槽，`PluginManagerPage.tsx:646–667`将item主体传入并在原表单后渲染；`dsh-client-ui-settings-shell/src/client/index.ts:51`注册`shell`，`shell-card-controller.ts:10–12`确认两平台条目。`dsh-client-ui-theme/src/index.ts:38–46`声明volatile字段，`theme-settings.ts:60`确定字号范围，`dsh-client-ui-sidebar-terminal/src/client/terminal.tsx:95–155`确认xterm读取和热更新；`face.ts`未暴露xterm或调色板。`dsh-api-terminal-controller/src/client/index.ts:180–191`为发现／选择接口，`shell-preference.ts:2`记录localStorage键`dsh.terminal.shell`，`src/index.ts:112–126`部署配置未声明volatile；`dsh-settings/src/index.ts:384–389`拒绝非volatile写入。`dsh-client-ui-sidebar-terminal/src/client/terminal-theme.ts`只由内部实例管理OSC与主题颜色，未导出跨插件配置服务。

**遗留**：源码核验不证明当前连接的服务全部就绪或实际界面行为。Shell发现需要真实会话及其执行环境；浏览器偏好不改变已有终端、系统默认Shell或Agent命令执行器。尚未实现任何终端功能；完整Catppuccin下载与独立配色应用需另行确定接点，不能仅凭下载成功视为生效。

### 2026-11-13 · 内置模式文案按来源翻译

**背景**：用户要求标准、PTC、极简、创造模式的名称与说明跟随工作台语言，用户自定义模式保留原文。

**决策**：服务端沿用既有“官方已知ID且未提供自定义名称”的识别方式，仅为工作台补充的文案返回 builtIn 标记；客户端 presetText 在渲染时翻译，快捷输入的选择器和待办菜单共用。模式ID与发送参数不变，不按用户名称是否命中词典决定翻译。

**证据**：`src/server/host.ts` 的 catalog 原本补充四组固定中文名称／说明；`src/client/Composer.tsx` 和 `TodoDetail.tsx` 之前直接显示 p.name。词典新增三种模式名称及四条说明，待办初始兜底名称延迟读取当前译文。

**遗留**：构建、官方CLI安装和重新启动命令均成功，结果见当前状态；按用户约定未追加测试、类型检查或实际界面验收。后续新增内置模式需同时补服务端识别与词典。

### 2026-11-13 · 英文布局挤压与待办详情黑屏修复

**背景**：用户反馈英文顶栏搜索与同步状态重叠、一级设置导航换行，以及待办详情／完整新建打开黑屏。

**决策**：补回 TodoDetail 的 useEffect 导入；顶栏搜索参与弹性布局，按其他控件实际宽度避让，保留36px等高与既有面板断点。英文一级导航使用简洁的 Appearance 并保持单行，说明与二级页签仍可断行。快捷输入的模式名称和说明来自官方配置，继续保留原值。

**证据**：`src/client/TodoDetail.tsx` 的三个组件调用 useEffect，原首行未导入；`docs/ui/ui-directions.html` 的顶栏原以固定左右宽度绝对定位，英文按钮增长不会改变预留宽度。样式修改位于真源，构建同步生成物。

**遗留**：构建、官方CLI安装和重新启动命令均已成功，结果见当前状态；遵循用户约定未追加测试、类型检查或真实界面验收。官方配置的中文模式名称和说明仍按原值显示。

### 2026-11-13 · 工作台中英文与官方语言服务接入

**背景**：用户批准开始多语言支持；默认跟随 Harness，统计卡与三类扩展继续后排。

**决策**：按实际0.2.2-rc.2的`LocaleRuntime.getSnapshot/subscribe/register`契约可选接线；工作台语言单独持久化，不改宿主全局语言，官方复用控件保持各自语言命名空间。静态中文与模板通过构建AST接入词典，模块级表采用延迟视图；用户数据不遍历、不替换。逻辑比较、共享优先级标签和后端已知错误显式适配，待办Agent草稿保持原内容。

**证据**：实际归档`dsh-client-locale/src/client/index.ts`公开了active语言快照、订阅与字典注册；源码入口为`src/client/i18n.ts`、`i18n-en.ts`、`localize-ui.mjs`，偏好与保存契约在`src/shared/model.ts`、`commands.ts`及`src/server/service.ts`。最终`npm run build`通过（828651字符），六文件1.0.0安装包为423.0kB；SIGTERM正常退出主进程后，带退出门禁的官方desktop CLI remove/add与`open -a "DeepSeek Harness"`均返回0。

**遗留**：按用户约定不追加测试、类型检查或真实宿主语言／视觉验收；未知宿主错误保持原文，HTML原型只展示设置与布局，不代表实际切换证据。

### 2026-11-13 · 安装包跟随推断版本并安装重启

**背景**：用户要求安装包版本随更新同步，并明确授权安装和重启；先前语音改动包仍沿用0.3.1。

**决策**：直接使用仓库commit-analyzer与releaseRules推断下一版本，不按提交数量逐次加版本；0.3.1后的major提交共同落到1.0.0。同步源码包和锁文件元数据，通过既有文档同步插件更新当前状态。首次安装命令因未包含退出检查被自动审批拒绝；只读确认进程已退出后，在命令中加入“检测到桌面进程则停止安装”的门禁，再替换插件。

**证据**：commit-analyzer分析`v0.3.1..HEAD`12个提交得到`major → 1.0.0`；`npm run build`输出客户端746826字符；`npm pack --ignore-scripts --pack-destination /tmp`输出六项白名单的`dsh-workbase-1.0.0.tgz`。官方CLI remove/add退出码0，安装目录package.json读回`dsh-workbase@1.0.0`；`open -a "DeepSeek Harness"`退出码0，`pgrep -fl '^/Applications/DeepSeek Harness.app/Contents/MacOS/'`读到桌面主进程72715与宿主72760。

**遗留**：未发布npm、生成发布标签、提交或推送。未追加测试、类型检查或界面验收；实际麦克风授权、识别、冲突回填及插件启停行为仍未验收。

### 2026-11-13 · 语音入口动态跟随官方套件启停

**背景**：用户进一步明确语音入口需要随插件启用状态显隐，不能以是否安装作为判断。

**决策**：沿用官方活跃插槽探测，补上按键订阅`slots.subscribe('conversation.input.activity', updateMenu)`；注销时同时释放订阅和镜像。停用撤下组件，让官方取消录音／转写并释放展开状态；已启用但识别器未准备时保留官方准备入口。

**证据**：`src/client/entry.tsx`的`updateMenu`读取`entriesOfSlot`活跃占位者，新增专门订阅；SDK `dsh-client-ui-slots/lib/types/index.d.ts:826–838、868–875`分别定义活跃占位者查询和注册变化订阅。`npm run build`通过，客户端746826字符；`npm pack --ignore-scripts --pack-destination /tmp`更新六项白名单的0.3.1包。

**遗留**：本轮未追加测试、类型检查或真实宿主启停验收。安装及重启仍受前次自动审批拒绝阻塞，未再次执行。

### 2026-11-13 · 快捷输入复用官方语音控件与选区保护

**背景**：用户要求按源码核验方案补上语音活动插槽挂载与光标适配；工作台只镜像命令及模型插槽，textarea选区采用展开文字坐标，不能直接当作宿主原子节点坐标使用。

**决策**：镜像官方`voice-input`组件及完整注入与子插槽，保留录音、准备、停止、取消与冲突流程；只适配选区动作并委托官方写入。引用内部位置依照官方投影规则移到引用之后；同时校验revision、草稿文本、输入锁定和20000字符上限。活动展开保留组件挂载、隐藏辅助控件并禁用发送；项目／模式切换立即撤下旧活动，防止旧结果回填。按用户长期约定不追加测试或浏览器验收，不安装或启用语音套件。

**证据**：本机宿主`0.2.2-rc.2`归档内`dsh-experimental-client-ui-voice-input/src/client/mount.ts:54–56`注册活动；`VoiceInput.tsx:118–122`通过`InputActions`写入，`projection.ts:2–7`定义剪贴板与原子节点两种坐标。工作台接线见`src/client/entry.tsx`、`NativeComposer.tsx`的`composerActivityActions`及`Composer.tsx`；需求、UI规范、视觉真源和README同步。`npm run typecheck`及`npm run build`通过，客户端746763字符；`npm pack --ignore-scripts --pack-destination /tmp`生成六项白名单的0.3.1包。退出主进程、官方CLI remove/add和open重启的整条命令被自动审批拒绝，未执行。

**遗留**：待本轮明确授权后安装和重启；自动审批要求对进程终止及插件卸载／安装另行确认，未接受既有长期授权。实际麦克风授权、SenseVoice模型准备、转写准确度及真实宿主界面未验收；语音阶段不是公开状态流，仅由官方组件自己展示。

### 2026-11-13 · 外观布局二级菜单顺序落地

**背景**：用户确认将顺序演示落实到正式代码，要求首页模块、统计卡片、主题配色依次排列。

**决策**：仅重排正式共享页签的选项数组与主原型按钮，默认页、统计显隐和已有交互沿用；同步需求及UI规范。

**证据**：`src/client/Settings.tsx`的appearance页签与`docs/ui/ui-directions.html`主设置按钮按layout/stats/theme排序；`npm run build`通过，客户端743253字符，官方desktop CLI remove/add均退出0。

**遗留**：按用户约定未追加测试、类型检查或真实界面验收；未提交或推送。

### 2026-11-13 · 插件更新接口适配与兼容审查补漏

**背景**：官方插件页发现dsh-context新版本，工作台误判不可更新；先前维护文档要求核对插件更新，脚本却漏扫插件管理模块，测试与手写契约仍使用旧字段。

**决策**：优先探测新版update，保留旧updatable兼容；Git更新需提交与spec，继续交由官方页面。扫描清单补服务和页面，读取随包源码／声明并记录类型契约指纹；BundleInfo明确字段与门禁不依赖基线核对。旧基线不足持续提示待复核，不以首次采集作为通过。

**证据**：修复前`npx tsx --test test/plugin-update.test.ts test/host-check.test.ts`出现2项预期失败；修复后3个相关文件24项通过、类型检查通过，`npm test`248项通过，构建客户端743253字符。`npm run host:check`识别宿主update且0阻断、23待复核；新增用例覆盖新版无updatable、Git优先、旧门禁拒绝、字段缺失／类型变化、声明变更／删除及缺少基线。

**遗留**：声明指纹只提示复核，明确字段静态核对不是完整RPC契约证明；真实在线更新与界面未验收。旧基线的23项待复核保留，未提交或推送。

### 2026-11-13 · 外观布局二级菜单位置对照

**背景**：用户指定rapid-prototype-craft，要求优化外观布局二级菜单位置。当前正式页按分类标题、说明、页签纵向排列，页签随正文滚动。

**决策**：推荐右侧内容区顶部固定页签，一级分类已在左侧选中，删除重复标题和说明可减少顶部占位。提供标题同排与现有排列作对照，窄面板同排方案换行。只迭代现有隔离演示，三方案移动同一导航节点，避免草稿丢失和重复事件绑定；不改正式页面位置或共享视觉规则。

**证据**：`docs/ui/ui-directions.html`的`demo-source-appearance-layout`新增`tab-position`选择器、`content-shell`／`tabs-dock`／`content-heading`与`positionTabs`。静态JSON解析与`vm.Script`语法编译通过，29个静态ID及关联有效，无外部依赖；`curl`访问本地8765端口的原型返回200。工具条可切换三方案、面板宽度及模拟宿主明暗，默认首页模块。

**遗留**：用户随后澄清是显示顺序优化，要求还原UI；上述位置对照已移除，隔离原型恢复原布局，仅调整为首页模块／统计卡片／主题配色。正式客户端仍保留现有位置和顺序。未启动浏览器、未截图；未构建、安装或重启桌面端。

### 2026-11-13 · 外观布局接入正式设置

**背景**：用户认可合并方案及通用配置首位排序，随后明确要求实现正式代码。

**决策**：一级菜单保留五项，外观布局复用`SettingsSubtabs`为主题／首页／统计提供同级页签；主页默认外观布局的首页模块，项目详情继续默认项目配置。只改变页面组织，复用既有`theme`、`home`偏好与保存事务，统计关闭时保留卡片和时间范围，最近会话样式仍按原联动恢复。主原型同步，并将旧预览URL的`home/theme`映射到外观布局，避免旧入口失效。README移除待实现项，现行需求和设计记录同步。

**证据**：实现位于`src/client/Settings.tsx`的`categories`、`appearanceTab`和三个`wb-settings-appearance-panel-*`；原型由`workspaceSettings`、`selectAppearanceSettingsTab`接线。现有`test/settings-render.test.ts`仅同步文案与ID断言，未新增或运行测试。`npm run build && npm pack --ignore-scripts --pack-destination /tmp`退出0，客户端743080字符，0.3.1包6项白名单、399.4kB。通过`osascript`退出应用，应用自带CLI执行`plugin --profile desktop remove dsh-workbase`与`add /tmp/dsh-workbase-0.3.1.tgz`成功，随后`open -a "DeepSeek Harness"`退出0。

**遗留**：遵循用户既有约定未追加类型检查、测试、安装一致性检查或界面验收；安装及启动命令成功不等于真实界面与交互已验收。本轮安装包在`/tmp`，仓库根旧同版本tgz不代表本轮构建。未提交或推送。

### 2026-11-13 · 外观布局合并备选原型

**背景**：用户要求评估将「外观配置」与「首页展示」合并，指定使用rapid-prototype-craft；实际代码为「首页显示」下的模块布局、统计设置，以及独立外观配置。

**决策**：推荐单一入口、三个二级页签，默认首页模块，避免增加嵌套页签或将所有控件堆成长页。关闭统计时隐藏统计页签并保留选项，主题与首页继续使用现有字段。遵循唯一HTML入口，将备选原型嵌入现有JSON隔离演示，不改正式设置。主题跟随与默认主题仍为两个选项，其是否合并属于另一规划项。

**证据**：源代码参考`src/client/Settings.tsx`的`homeRows`、`statCardRows`、`SettingsSubtabs`及`src/shared/model.ts`的默认值；`docs/ui/ui-directions.html`新增`demo-source-appearance-layout`。静态解析该JSON并以`vm.Script`仅编译内联脚本，核对27个静态ID及关联有效、无外部依赖；未执行原型脚本。入口在UI规范的演示目录可复现。

**遗留**：用户认可合并方案，并要求「通用配置」位于第一项，原型导航已调整为「通用配置／外观布局／项目配置／备份恢复／其他组件」。未修改正式客户端或存储契约，未构建、安装或重启桌面端；未启动浏览器或截图，静态检查不代表视觉验收通过。

### 2026-11-13 · 搜索文案统一为待办描述

**背景**：用户指出搜索空态和页脚仍使用「备注」，当前待办内容统一称为「描述」。

**决策**：搜索空态改为「待办标题与描述」，命中标签改为「待办描述」，页脚按实际范围显示「标题与描述匹配」或「正文与描述匹配」；同步原型和现行规范，保留内部note字段。

**证据**：`src/client/Search.tsx`及`docs/ui/ui-directions.html`包含对应文案；`npm run build`退出0，客户端743093字符。0.3.1本地包6项白名单文件，官方desktop CLI remove/add及桌面重启整条命令退出0。

**遗留**：按用户长期约定未追加测试、检查或界面验收；未提交或推送。

### 2026-11-13 · 修复插件启用错误及搜索提示条件

**背景**：用户截图显示Cordis未导出FiberState；上一轮误将const enum类型声明用于运行时导入，导致工作台无法启用。用户进一步明确启用无提示、停用仅标题，以及默认隐藏的套件不提示依赖。

**决策**：移除运行时枚举导入，用公开ACTIVE值2判断生命周期；快照按实际服务提供状态同步搜索能力，前端随状态取消正文请求并调整输入提示。缺失及停用返回空正文结果，不抛依赖错误；只有官方包元数据无错误、平台支持且未默认隐藏时提示可添加套件，状态未知保守不提示。

**证据**：`src/server/session-search.ts`中的status读取`pluginPackages.packageOf/metaOf`，search仅解析隔离组提供者；`npm run typecheck`、`npm run build`退出0，客户端743093字符。`npm pack --ignore-scripts --pack-destination /tmp --json`产出0.3.1包及6项白名单文件；应用自带CLI对desktop执行remove/add并通过`open -a 'DeepSeek Harness'`重启，整条命令退出0。

**遗留**：按用户长期约定未追加测试或界面验收；真实启停、正文命中及工作台启用界面尚未验收。未安装或修改实验套件、主索引，未提交或推送。

### 2026-11-13 · 正文搜索改用官方历史会话搜索实验套件

**背景**：用户要求正文搜索由可启停的官方实验套件控制，移除工作台对不可独立配置的主索引接线，并在会话搜索列表下方提示依赖。

**决策**：新增`src/server/session-search.ts`，按官方`optional-session-search`隔离组及两个子节点精确探测服务；使用Cordis公开Entry.disabled、FiberState.ACTIVE、Context.get和Fiber.provisions确认归属及就绪，不访问Service受保护的ctx。Cordis服务读取会返回追踪代理，故用稳定provision身份复核在途请求，不比较代理对象。只借用实验组搜索服务，不创建或回落主索引，不删除宿主或套件的内部模块；仍允许按需使用官方精确标题读取。限定可访问主会话ID后再排名，避免主接口先截取全局结果的漏项。

**证据**：实际`0.2.2-rc.2`应用包中实验套件README与cordis.patch.yml声明`optional-session-search`隔离`sessionQuery`，索引子节点为`optional-session-query-sqlite`，工具子节点为`optional-tool-session-query`。本地`npm run typecheck && npm run build`退出0，客户端742807字符；`npm pack --ignore-scripts --pack-destination /tmp --json`输出6项白名单文件；官方desktop CLI remove/add及`open -a "DeepSeek Harness"`退出0。

**遗留**：未自动安装或启用实验套件，未执行测试、真实正文命中或插件启停界面验收；官方实验组行标识及公开服务合同发生变化时需按兼容流程更新，未知结构明确提示不可用，不使用主索引兜底。

### 2026-11-13 · 搜索分类隔离正文请求

**背景**：首页全局搜索切换到项目或待办仍请求会话正文，并显示无关的检索状态与失败提示。

**决策**：在`Search.tsx`以是否为全部／会话分类控制正文效果，分类退出复用原有清理逻辑取消计时和请求；渲染层同步隔离正文状态，避免效果执行前短暂显示旧提示。切回重新查询，保留本地筛选规则。

**证据**：`npm run build`退出0，客户端742440字符；`npm pack --ignore-scripts --pack-destination /tmp --json`输出6项包文件；官方CLI对desktop执行remove/add均退出0，`open -a "DeepSeek Harness"`退出0。

**遗留**：按用户长期约定未追加测试、安装一致性检查或界面验收；宿主先截取正文结果再按工作台项目过滤的漏项限制仍保留。

### 2026-11-12 · RSS分组操作收至分组栏

**背景**：用户指出我的订阅顶部刷新、设置及添加分组占据内容空间，要求简化并优化添加分组位置。

**决策**：移除列表刷新和设置入口，保留订阅详情刷新；添加与编辑分组使用共用36px图标按钮，置于左侧自定义分组标题右侧。标题与操作独立于分组滚动区，窄面板继续显示，避免依赖隐藏的分组列表。

**证据**：`docs/ui/ui-directions.html`的`integrationPanel`分离`groupHeading`和`integration-group-list`，RSS工具栏不再生成刷新／设置／分组按钮；`.integration-group-heading`复用主题与36px尺寸。三个执行脚本以`node:vm`的`Script`静态解析。

**遗留**：仅修改原型及文档，未执行浏览器视觉验收、构建、安装或提交；自动刷新配置未新增替代入口。

### 2026-11-12 · 三类扩展统一导入导出菜单

**背景**：用户要求技能、MCP、RSS增加导入导出二级菜单，并移除按钮类入口。

**决策**：三类均使用「导入与导出」页签，页内通过共用统计分组导航样式的菜单行进入原有详情流程；去掉列表工具栏按钮和RSS操作卡片，保留预览、选择候选及下载等流程内必要操作。补齐技能JSON导出与导入，导出原作用域供参考，导入明确使用所选目标作用域，同名候选跳过；不打包关联文件。

**证据**：真源`docs/ui/ui-directions.html`的`integrationMenus`、`integrationRecords`与`integrationPanel`统一入口；`integrationFinishDetail`、`integrationImportPreview`及下载处理区分三种格式。内联执行脚本使用`node:vm`的`Script`作静态语法解析，未执行浏览器视觉验收。

**遗留**：仍为浏览器本地演示，未接入正式技能／MCP／RSS能力；本轮未构建、安装、重启或提交。

### 2026-11-12 · 统计待办增加创建入口

**背景**：用户要求待办页增加添加待办按钮，点击进入创建弹窗。

**决策**：统计待办页标题操作共用36px主按钮，复用`openTodoEditor`而不复制表单；默认分组项目，可选择活跃项目。`statsReturn.creating`区分新建与已有待办，复用原统计弹窗隐藏／恢复机制，创建成功局部刷新待办统计，保留筛选和滚动。

**证据**：视觉真源`statsPanel`生成`stats-create-todo`，`openStatsTodoCreate`记录返回状态，`refreshStatsTodoList`重新绑定待办分组并恢复搜索／选中／滚动；保存分支允许明确的新建返回状态，编辑仍保留原待办不可访问检查。项目选择同步保存按钮归属，首页数字由`integrationRefreshCards`刷新。

**遗留**：仅原型及文档修改，未接入真实待办服务；未做浏览器验收、完整工程测试、构建、安装或重启。

### 2026-11-12 · 诊断重新检查复用扩展主按钮

**背景**：用户要求诊断页重新检查按钮与技能页添加技能按钮保持一致。

**决策**：诊断刷新按钮加上共用primary类，与扩展标题操作共用36px尺寸规则，移除原32px底色、14px图标、6px间距及诊断专属悬停／禁用覆盖。

**证据**：视觉真源`statsPanel`生成`diagnostic-refresh primary`，尺寸与`.integration-heading button`共用同一规则，颜色采用`.app button.primary`的主题令牌。静态核对检查中disabled与原refresh事件保留。

**遗留**：仅更新原型与UI文档，未做浏览器验收、工程测试、构建、安装或重启。

### 2026-11-12 · 诊断内容区移除重复分类标题

**背景**：用户标注诊断内容区「空会话 · 0」及下方分隔线，要求内容区不显示标题。

**决策**：移除原型右侧分类标题行，左侧继续显示分类与数量；空状态正文和顶部项目诊断标题保留。筛选后的分类与数量写入结果区域aria-label，避免重复视觉信息。

**证据**：`docs/ui/ui-directions.html`的`statsDiagnosticBrowser`不再生成`diagnostic-list-header`，`bindStatsGroups`更新结果区域标签，避免访问已经移除的标题节点；同步PRD与UI规范。

**遗留**：仅原型及文档调整，未做浏览器验收、工程测试、构建、安装或重启。

### 2026-11-12 · 扩展分组搜索位置与统计页统一

**背景**：用户指出MCP市场分组与卡片间有竖线，要求有分组页面将搜索框移至分组上方，与运行中、会话保持一致。

**决策**：共享`integrationPanel`只生成一个搜索节点，有分组挂在左栏，无分组挂在工具栏；左栏复用统计210px／180px宽度和36px搜索样式，分组与内容不设边界线。窄面板保留左栏搜索，将分组列表替换为现有选择器，避免隐藏搜索或生成双搜索。

**证据**：视觉真源`integrationPanel`的`search`、`aside`、`tools`负责条件挂载，`.integration-groups`取消border-right，`.integration-group-list`独立滚动；原`data-i-query`事件仍按所在`data-integration`更新页面搜索与结果。

**遗留**：仅更新原型与文档，未做浏览器验收、工程测试、构建、安装或重启。

### 2026-11-12 · 扩展卡片启停改为共用开关

**背景**：用户要求把卡片上的启用／关闭文字按钮改为开关。

**决策**：复用设置checkbox开关的32×18px轨道、14px滑块、主题色与禁用样式，卡片提供36px点击区域；使用原生checkbox及switch语义，沿用原启停事件和焦点恢复。添加、恢复、导入与导出仍为文字按钮。

**证据**：`docs/ui/ui-directions.html`的`integrationRow`生成`.integration-card-switch`，共享样式由`.workspace-settings :is(.setting-row input[type=checkbox],.integration-card-switch)`定义；click仅调用原`integrationToggle`，change未追加启停调用，避免重复切换。同步UI规范。

**遗留**：仅原型及文档修改，未做浏览器验收、工程测试、构建或安装重启。

### 2026-11-12 · 统计概览移除横向底栏

**背景**：用户提供市场底部截图，要求统计卡弹窗不设footer，内容延伸到底部，底部操作归左侧栏。

**决策**：`openStats`不再传入关闭footer，分类菜单与「关闭概览」采用独立侧栏容器，侧栏底部以主题横线分隔操作；窄屏隐藏重复关闭入口，保留右上角关闭。详情编辑中的保存／取消仍保留，避免丢失必要表单操作。

**证据**：视觉真源的`openStats`与`.stats-sidebar`定义负责无footer结构、侧栏滚动和底部操作，关闭继续复用`close-modal`事件；UI规范第0节与第5节同步例外。按源码核对菜单绑定仍通过`data-settings-tab`寻找原分类按钮。

**遗留**：仅更新HTML原型及文档，未做浏览器验收、工程测试、构建或安装重启。

### 2026-11-12 · 扩展卡片精简并直接启停

**背景**：用户反馈卡片信息偏多，要求简化并在卡片上显示按钮，已启用可直接关闭。

**决策**：共享卡片渲染仅保留图标、名称、一行用途说明和一个36px文字按钮；启用状态通过「关闭／启用」按钮表达，异常用紧凑提示图标。隐藏地址、作用域、工具数和检查时间，完整内容仍在详情；MCP与RSS卡片改为直接启停，刷新留在详情，市场条目复用已经添加的记录，避免重复添加。

**证据**：`docs/ui/ui-directions.html`的`integrationRow`统一生成文字按钮，`integrationToggle`在列表刷新后恢复操作按钮或二级菜单焦点。UI规范第0节与PRD第10节同步卡片精简规则。

**遗留**：仅更新原型及文档，启停仍为浏览器演示数据；未做浏览器验收、完整工程测试、构建或安装重启。

### 2026-11-12 · 扩展条目统一卡片并打开详情弹窗

**背景**：用户提供市场卡片与带侧栏的配置弹窗截图，明确要求技能、MCP、RSS内容卡片化，点击后进入新的弹窗，替代此前管理内容区配置页。

**决策**：在视觉真源复用卡片主题、共享详情渲染与表单，详情作为管理弹窗内覆盖整个面板的独立dialog层，提供返回、关闭、分区导航及固定底部操作。底层保留但设为inert，避免重复弹窗创建破坏原筛选、滚动与草稿；关闭恢复管理页，MCP配置／授权与RSS文章仍在详情层内连续切换。

**证据**：`docs/ui/ui-directions.html`中的`integrationMountDetail`、`integrationFinishDetail`、`integrationBack`与`bindIntegrations`分别负责详情层、菜单、返回状态及事件；`.integration-records`采用两列／无分组宽屏三列／窄屏单列，卡片标题伪元素覆盖点击区域，快捷操作单独置于上层。同步PRD第10节与UI规范第0节，按源代码核对分区目标、关闭事件与焦点范围。

**遗留**：仅更新HTML原型及文档，未接入真实服务，未运行浏览器视觉验收或完整工程测试、构建、安装和重启。

### 2026-11-12 · 顶栏搜索和按钮统一36px

**背景**：用户要求顶栏搜索及按钮采用项目里的36px高度，并考虑Windows和macOS。

**决策**：在视觉真源统一搜索、直属操作和同步按钮为36px，顶栏仍用已对齐宿主的52px，窄面板按钮同时调为36px方形。快捷键提示使用相对居中；删除宿主适配层macOS单独32px覆盖，保留窗口控制区避让与no-drag交互。

**证据**：真源`.app-header .global-search input`、`.header-actions>button`与`.sync`定义及`styles.css`对应覆盖移除可复现变更；构建和安装结果在当前状态补记。

**遗留**：未执行Windows真实标题栏或macOS视觉验收；未提交或推送。

### 2026-11-12 · 窄待办缩短附件计数

**背景**：用户进一步允许空间不足时附件只显示图标和数字，并要求保留创建信息省略。

**决策**：按待办正文实际容器宽度切换，300px及以下隐藏单位文字，宽度恢复后显示完整计数；保留完整悬停及读屏名称，不缩小字体，不改变创建信息弹性省略。

**证据**：`src/client/Detail.tsx`和真源todoRow将单位拆为todo-attachment-unit；真源`@container workbase-todo (max-width:300px)`仅隐藏单位。构建、验证与安装在当前状态补记。

**遗留**：未进行真实面板拖动或浏览器视觉验收；未提交或推送。

### 2026-11-12 · 待办附件数量在窄宽度保持同行

**背景**：用户截图显示附件数量整块掉到下一行；真源`.todo-meta-line`设为flex-wrap:wrap，优先级和创建信息占满剩余宽度。

**决策**：元信息行改为nowrap，附件计数固定宽度；创建信息允许收缩并单行省略，通过title保留全文，优先级文字也保持单行。不缩小字号，不修改生成物。

**证据**：`docs/ui/ui-directions.html`中`.todo-meta-line`及`.todo-attachment-count`定义、`src/client/Detail.tsx`中创建信息title可复现变更；构建自动同步prototype.css，验证与安装结果在当前状态补记。

**遗留**：未执行浏览器几何检查或真实窄宽度视觉验收；未提交或推送。

### 2026-11-12 · 修复启动时默认蓝色主题闪现

**背景**：根组件首帧快照为null，原主题表达式直接回退follow；异步设置返回后才应用用户主题，导致启动闪色。

**决策**：在既有界面记忆键中缓存已确认主题，并由入口快照接收和根组件已接受快照同步；首帧先读缓存。未缓存时隐藏顶栏但保留占位，继续使用中性骨架，避免新建一套加载样式。缓存不包含设置预览和明暗状态，服务端设置保持权威。

**证据**：`npx tsx --test test/loading.test.ts`修改前新增3项失败，修改后`npx tsx --test test/loading.test.ts test/theme.test.ts test/client-launch.test.ts test/client-entry.test.ts`19项通过；`npm run typecheck`通过。`Workbase.tsx`首帧主题回退、`UiMemory.theme`持久化和`entry.tsx`快照接收可复现路径。

**遗留**：未执行桌面启动逐帧录制或浏览器视觉验收；本机缓存与其他设备更新的主题可能不同，首次服务端快照返回后正常同步。安装结果在当前状态补记，未提交或推送。

### 2026-11-12 · 按官方 Forge 套件启停恢复工作树流程

**背景**：用户最终指定回滚到自实现前方案，官方dsh-experimental-forge-bundle启用时显示工作树、禁用时隐藏。

**决策**：恢复准确forgePanel Remote探测和requestWorktree调用，首消息入队后由官方创建；显隐持续重探双向启停。删除工作树自建模块、其测试及新增RPC，保留原项目分支只读查询、请求失败后同一会话复用，以及删除与诊断独立实现；不触碰历史工作树目录和代码。

**证据**：`git show HEAD:src/client/BranchBar.tsx`与`git diff -- src/client/entry.tsx src/client/launch.ts`可复现原流程；当前`BranchBar`新增forge门控，`entry.tsx`调用官方requestWorktree；`src/server/worktree.ts`与request-worktree协议已移除。最终构建和安装结果见当前状态补记。

**遗留**：未执行真实工作树创建、套件启停的浏览器验收或用户数据清理；模型菜单定位问题仍待单独适配。

### 2026-11-12 · 澄清 Forge 官方来源与服务复用

**背景**：用户指出官方宿主插件的依赖合理，原兼容维护文档把Forge与第三方插件并列，造成分类误解。

**决策**：明确Forge是宿主自带的官方可选套件，官方插件能力纳入宿主优先规则。保留上一轮已接入的worktrees.create优先路由；面板requestWorktree等待首条消息，而工作台发送前创建，因此使用官方底层服务。面板branches需要真实Session及权限上下文，不直接替代按项目目录读取分支。

**证据**：实际0.2.2-rc.2应用包内`@deepseek-ai/dsh-experimental-forge-bundle/package.json`登记官方bundle；`dsh-experimental-client-ui-forge/README.zh.md`说明套件组合官方worktree服务。其`lib/index.js`的requestWorktree只追加请求记录并recheck，branches接收session与signal；工作台`src/server/worktree.ts`通过ctx.get('worktrees')优先创建。

**遗留**：本次只修正维护文档与工程规则，运行时路由已在上轮接入，未追加构建、安装或测试。

### 2026-11-12 · 宿主更新检查与官方工作树优先

**背景**：桌面端频繁更新，手动核对不可复用；用户要求沉淀检查步骤，并在宿主提供等价能力后优先使用官方实现。

**决策**：增加只读应用包检查脚本与显式基线，记录版本、方法指纹、安装一致性和待评估接口。仅接入已确认契约的官方worktrees.create，保存创建前标记与成功回执，刷盘失败复用；能力缺失或明确未开始且Git登记、分支和工作目录未变才降级，未知或部分成功停下。新增同名接口不自动调用，私有维护适配继续集中管理。

**证据**：`node check-host.mjs`从app.asar读取0.2.2-rc.2／a6b1b85f44891ee1484bed6a9fc08acaae777d90；运行时版本由runtime/versions.json读取，不执行宿主代码。`npx tsx --test test/worktree.test.ts`的8项临时Git用例通过，覆盖缺失、官方成功、安全降级、权限拒绝、部分成功、状态变化及刷盘失败重试；`npm run typecheck`通过。最终构建、安装与检查报告以当前状态补记为准。

**遗留**：模型菜单CSS锚点覆盖待适配；未执行用户会话上的删除／恢复、真实官方工作树创建或视觉验收。脚本检查的是静态存在性和变化，不能认定完整兼容；回执未确认时需人工核对宿主残留产物后再处理。

### 2026-11-12 · 延后四卡布局的双列断点

**背景**：用户反馈四张统计卡在足够宽的区域仍显示两列，卡片过宽且增加纵向占位，并确认采用720px才切换双列的方案。

**决策**：真源移除1139px断点中的四卡覆盖，保留已有719px双列与419px单列规则；按统计区域CSS宽度判断，四卡720px及以上一行均分。5–6卡的三列断点保持现有行为，同步UI规范、PRD与当前状态。

**证据**：`docs/ui/ui-directions.html`的`@container workbase-stats (max-width:1139px)`仅匹配3、5、6卡；四卡基础规则为四列，719px以下两列，419px以下单列。构建生成`src/client/prototype.css`，验证及安装记录见当前状态。

**遗留**：未做额外浏览器视觉验收；不提交或推送Git。

### 2026-11-12 · 独立会话维护与工作树并修复统计卡留白

**背景**：用户要求根据外部插件依赖审查修复，明确允许参考代码但不依赖其他管理插件；截图中正式首页四卡仍按六列占位，右侧留空。

**决策**：新增内部维护模块直接适配官方存储、缓存和工作区队列，保留活动保护、候选复查、SUBAGENT后序级联及独立fork。日志revision以独立快照比较，缓存重建等待持久化；删除失败不宣称成功，不自动删除工作树代码。工作树改为发送前创建并调用官方目录切换，避免复制Forge回合阻塞流程。统计传可见数量，真源同步中等宽度四卡两列；保留SDK、皮肤兼容、可选备份路径与历史参考。

**证据**：`src/server/session-maintenance.ts`、`worktree.ts`及`test/session-maintenance.test.ts`、`worktree.test.ts`提供专属目录拒绝、活动后代、revision变化、刷盘失败、缓存失败与真实临时Git工作树验证；`test/diagnostics.test.ts`更新为内部接口候选复查，`test/client-launch.test.ts`验证创建失败仍复用会话。首页`data-count`与真源`@container workbase-stats`保持一致。最终验证与安装结果见当前状态。

**遗留**：官方私有维护接口会随宿主版本变化，能力检测失败时拒绝。真实用户会话删除／重建、跨进程竞争、大规模会话库性能及浏览器视觉回归未验收；工作树及旁置归属记录不会自动清理。不提交或推送Git。

### 2026-11-12 · 修复预览加载并将共用功能融入原工作台

**背景**：用户反馈预览加载失败，并要求功能尽量融入原始UI，仅不能融入的保留单独页面。此前演示归并误将HTML插入主脚本中的未结束OPML字符串，浏览器提前结束script，主UI无法初始化；我在上一轮仅阅读源码，遗漏了加载错误。

**决策**：先修复脚本与HTML边界，再让待办／统计／技能／MCP／RSS预览直接调用主UI入口，插件更新及备选布局／配色继续隔离展示。统计待办详情使用原编辑器及所属项目数据，临时保留原统计DOM与监听，关闭或保存恢复原筛选、滚动及焦点；成功保存更新原记录文字，不整页重渲染。独立入口的hash装载等待DOMContentLoaded，避免主UI尚未初始化。

**证据**：修复前以`node:vm.Script`解析主执行脚本在`inline-1:458`报`Invalid or unexpected token`；修复后三个执行脚本及六份JSON全部可解析。`lsof -nP -iTCP:63644 -sTCP:LISTEN`确认原Node服务PID74484，HTTP根页响应成功。用`docs/ui/pin-favorite-check.cjs`的`setup`函数在内存中拼接两段主脚本，仅调用初始化与模板生成，输出`{"initialized":true,"projects":6,"home":true,"stats":true,"tools":true}`；未运行其测试用例。实现入口为`integrationFinishDetail`、预览装载器`show`、`openStatsTarget`、`openTodoEditor`及`closeModal`中的`statsReturn`恢复逻辑，PRD及UI规范同步。

**遗留**：未做浏览器视觉或真实宿主验收，未跑完整测试／构建／安装／重启；独立演示仍为隔离示例页面，正式插件不因本次原型修改而增加能力。

### 2026-11-12 · MCP沿用连接器中心的详情与配置衔接

**背景**：用户将参考要求明确为「连接器中心的ui交互」，已有原型将配置和全部工具平铺，MCP保存直接退回列表，授权和编辑衔接不够连续。

**决策**：参考实际源码的信息层级、默认折叠工具、名称／说明搜索和随状态调整的主按钮，在工作台原管理面板内容区实现。市场先预览再配置；编辑取消回详情，MCP保存留在详情或继续授权，授权成功展开工具；导航与分组保持既有规则。沿用工作台主题和控件，不复制连接器独立弹窗，也不新增Prompt发送或治理能力。

**证据**：参考`../dsh-mcp-connector-main/ui/index.html`的`showDetail`、`renderTools`、`submitReconfigure`及`tools-disclosure`结构；实现位于`docs/ui/ui-directions.html`的`integrationToolRows`、`integrationDetailRender`、`integrationDetailSave`、`integrationReconnect`和`bindIntegrations`。`toolsOpen`／`toolQuery`保留工具筛选与折叠状态，`returnMode`记录编辑返回目标；工具开关检查连接可用状态，保存保持原启停设置及同认证类型的凭据标记。PRD第10节与UI规范第0.5节同步。

**遗留**：本轮仅更新本地演示，未运行测试、构建、安装、重启或浏览器验收；工具参数和授权完成仍为示例，真实OAuth外部页面要求尚需服务接入时处理。

### 2026-11-12 · 配置入口改为原管理面板内独立页面

**背景**：用户补充点击按钮进入配置页，并指定多维表格模板预览或创建自动化作为参考，修正此前列表行内展开方案。

**决策**：复用配置表单和业务操作，把配置节点挂在`integration-main`，暂隐藏内容区搜索及列表，保留导航和分组。配置页增加返回标题行，正文独立滚动，底栏固定；返回或保存后恢复原列表状态。保留原浏览器窗口与管理抽屉，不叠加弹窗。

**证据**：`docs/ui/ui-directions.html`的`integrationMountDetail`用`data-config-hidden`标记并暂隐藏原内容，`integrationDetailRender`生成`integration-config-title`和返回按钮，`integrationBack`恢复标记节点及原滚动和焦点；配置容器及正文采用flex和独立滚动。参考链接可读取Base主页面，但目标交互未读取，随后外部Chrome桥接报`Connection refused (os error 61)`；实现依据用户明确的配置页要求，未用表格数据推断视觉。PRD和UI规范同步。

**遗留**：本轮未追加测试、构建、安装、重启或浏览器验收；未验证与飞书目标交互的视觉一致性，正式组件与服务仍未接入。

### 2026-11-12 · 需求和演示集中归并

**背景**：用户要求整理docs，全部需求功能点集中到PRD、全部HTML演示集中到ui-directions；原目录存在备份早期停机方案、在线方案、集成方案和六个独立演示，多个文档重复记录或互相冲突。

**决策**：保留PRD、UI-DESIGN、机器可读盘点和验收支持文件，移除已归并的七份Markdown及六个辅助HTML和伴随资源。PRD第10节补齐三类扩展的计数、权限、真实生效、共存、异常与恢复，第11节补齐备份范围和一致性；采用后续在线、启动触发、保留期限及自动密钥规则，明确废弃CLI和停机方案。辅助演示内嵌到HTML逐行JSON，按需挂载独立srcdoc并保留已打开页面状态，支持同文件hash入口与返回主原型；样式隔离不改变sync-ui提取规则。集成技术方向仍为工作台独立服务复用宿主公开能力，不调用参考插件私有服务或整包复制；技能参考为Apache-2.0、MCP与RSS参考为MIT，引用代码时须保留来源与许可。

**证据**：需求入口为`docs/PRD.md`第6、10、11节，演示导航与目录维护入口为`docs/UI-DESIGN.md`第0.1.1节。`docs/ui/ui-directions.html`新增`demo-source-*`六份载荷及`demo-library-modal`，原演示CSS／脚本按原顺序内嵌。整理前完整副本为`/tmp/dsh-docs-before-20261112.tar.gz`，历史日志保留原日期证据名称，当前引用改为同文件入口。官方CLI `plugin --profile desktop add /tmp/dsh-workbase-0.3.1.tgz --registry=https://registry.npmjs.org`报告新增工作台0.3.1且退出0，随后`open -a "DeepSeek Harness"`退出0。

**遗留**：保留的JSON是2026-11-10只读盘点，不更新为当前实现或快照。辅助演示为模拟数据，未作为正式技能／MCP／RSS能力接入；未追加测试或浏览器验收。`npm run build`完成（客户端734370字符），`npm pack --ignore-scripts --pack-destination /tmp`生成0.3.1包；安装与重启结果以当前状态为准。

### 2026-11-11 · 管理配置改为列表内展开

**背景**：用户反馈技能、MCP、RSS的多项配置需要切换到新窗口式页面，要求留在当前页面操作；截图展示的是项目技能列表。

**决策**：复用既有详情表单与保存流程，将详情节点放入当前记录区，不隐藏整个`settings-layout`或替换抽屉标题。行记录下展开详情，工具栏操作在记录区顶部展开，同一时刻展开一项；操作行采用36px按钮及紧凑留白。切换二级菜单、分组和一级管理入口时收起但保留草稿，保存后恢复原滚动和入口。其他记录仍可启停，列表更新暂取出再挂回展开节点，避免清空正在编辑的表单。

**证据**：`docs/ui/ui-directions.html`的`integrationDetailOpen`调用`integrationMountDetail`将节点挂到行下／记录区顶部；`integrationDetailRender`只更新展开区标题，不改`dialog-head`。`integrationBack`移除展开区，`integrationUpdateResults`和`integrationRerender`保留其节点。`selectSettingsTab`与`bindIntegrations`的菜单／分组事件处理收起流程；`integrationToggle`、`integrationReconnect`和`integrationRefreshFeeds`更新列表时不覆盖其他记录的编辑草稿。UI规范、PRD与集成方案同步页内展开规则。

**遗留**：仅浏览器本地原型；未追加测试、构建、安装、重启或浏览器验收。真实MCP OAuth服务是否需要外部授权页由服务协议决定，本轮页内演示不构成对真实授权方式的承诺。

### 2026-11-11 · RSS自定义分组与导入导出独立成页

**背景**：用户指定RSS三项菜单与「添加订阅」标题按钮，要求我的订阅按自定义分组组织。

**决策**：继续迭代视觉真源；分组独立于订阅保存，支持空分组、重命名及移除，移除只将成员转入未分组。推荐来源使用完整宽度列表，导入导出集中到无分组、无搜索的操作页。订阅分组沿用共用选择器；原文章阅读入口归订阅详情，同一抽屉返回订阅，保留原列表状态。

**证据**：`docs/ui/ui-directions.html`的`integrationMenus.rss`定义`subscriptions/catalog/transfer`，`integrationDB.feedGroups`保存自定义分组，`integrationDetailSave`与`integrationRemove`同步分组及成员；`integrationRecords`生成OPML操作页，`integrationImportPreview`展示候选分组，`integrationOpml`输出分组。`read-article`与`integrationBack`通过`parentFeed`保留订阅详情返回位置。PRD、UI规范和集成方案同步。

**遗留**：只实现浏览器本地演示；未追加测试、构建、安装、重启或浏览器验收。OPML导入登记所选订阅的分组，空分组导出后再导入的还原未实现；真实抓取与缓存读取仍待正式接入。

### 2026-11-11 · 按指定菜单分离技能作用域和MCP启用状态

**背景**：用户指定技能五项菜单、MCP三项菜单及标题按钮，要求技能来源只展示可启停的本地目录，市场和回收站不分组。

**决策**：在既有真源继续迭代，不增加正式接口。全局技能按来源、项目技能按项目分组；无分组页移除左右布局中的分组栏与窄屏选择器。连接的启用状态与建连结果分开，异常连接仍属于已启用组；工具开关归连接详情。技能使用回收时间标记保留原启用设置，恢复遇同名冲突先阻止写入，永久删除独立确认。市场来源开关控制对应演示候选，添加自定义来源仅保存地址，不模拟远端抓取结果。

**证据**：`docs/ui/ui-directions.html`的`integrationMenus`定义五／三／三项，`integrationGroups`与`integrationRecords`按指定维度生成记录，`integrationPanel`以`data-grouped`控制布局，标题按钮固定文字。`integrationRemove`设置`deletedAt`，`integrationRestoreSkill`检查冲突后恢复；`integrationVisibleSkills`与统计异常数排除回收记录。PRD、UI规范及集成方案同步最新结构。

**遗留**：只更新HTML原型和文档；未追加测试、构建、安装、重启或浏览器验收，真实技能策略、目录扫描、MCP市场及网络连接尚未接入。

### 2026-11-11 · 技能MCP与RSS扩展先落地视觉真源

**背景**：用户确认在工作台内管理三类能力，补充最多启用六张卡及二级菜单要求，并明确先在现有HTML真源实现UI。

**决策**：沿用现有HTML/CSS/JS与统计抽屉，用集中式演示数据实现九个二级页面；卡片区域使用独立容器，扩展到1440px以容纳六列，抽屉保留1120px。详情替换内容而保留原抽屉及菜单状态，不创建第二层遮罩；演示操作与真实宿主能力明确分开。本阶段不构建安装，避免将未完成的正式组件与新的原型能力混为已交付功能。

**证据**：初次视觉真源内`integrationMenus`定义三组三项二级菜单，后续已按用户要求改为五／三／三项，见同日最新条目。`integrationPanel`／`bindIntegrations`统一管理页与事件，`integrationDetailRender`／`integrationBack`处理详情返回，`syncChoices`与`saveWorkspaceSettings`拦截第七项。`workbase-stats`容器断点为1139／719／419px，工具栏`preview-six-cards`可直达六卡展示。UI规范、PRD及集成方案已同步。

**遗留**：未执行测试、构建或浏览器验收；正式技能提供器、MCP生命周期、RSS抓取与备份恢复尚未接入，演示数据不构成真实能力验证。

### 2026-11-11 · 消除待办返回统计时的入场动画重播

**背景**：用户反馈关闭待办详情后统计弹窗显现较慢，两个弹窗切换不连贯。

**决策**：暂停统计弹窗时只隐藏可见性，不移除布局；恢复时沿用已完成的动画状态。滚动和焦点直接在Home布局效果中恢复，避免多等一帧。保留首次入场动画，不改全部弹窗的动画时长。

**证据**：`docs/ui/ui-directions.html`的`.workspace-settings.dialog`为200ms上滑且从opacity:0开始，`src/client/styles.css`的`.wb-overlay-drawer`为200ms遮罩渐入；`ui.tsx`上轮的display:none暂停使两者恢复时重播。本轮改为visibility:hidden／pointerEvents:none，`Home.tsx`移除返回路径的requestAnimationFrame。构建完成（客户端724249字符），打包0.3.1；官方desktop CLI remove/add安装成功，桌面端退出后重新启动。

**遗留**：按用户长期授权不追加测试、检查或真实桌面验收；实际视觉衔接仍未实测。

### 2026-11-11 · 落地统计待办直达详情与完整会话标识

**背景**：用户确认完整session ID及统计待办直达原型，明确详情期间隐藏统计弹窗，关闭或保存后返回原列表。

**决策**：Home保留统计分类与分组组件，Modal增加暂停显示与焦点管理能力；直接复用TodoDetail，仅统计入口开启closeOnSave，失败继续留在详情。保存及附件仍走原并发版本、权限和宿主接口；返回时恢复各实际滚动区和原点击项焦点，原待办不再存在时聚焦结果区。诊断ID不截取，单独完整显示，沿用12px辅助字号和等宽字体，窄屏允许换行。

**证据**：实现位于`Home.tsx`的`statTodo/statReturn`、`ui.tsx`的`suspended`、`TodoDetail.tsx`的`closeOnSave`、`StatsProjectPanel.tsx`的`sessionId`和`DiagnosticsPanel.tsx`的完整标识传递；视觉真源新增`.diagnostic-session-id`，UI规范与PRD同步。现有Home测试夹具只补refresh属性以保持类型契约，未新增测试。`npm run build`完成（客户端724307字符），`npm pack --ignore-scripts`产出0.3.1；官方desktop CLI remove/add成功，正常退出后经`open -a "DeepSeek Harness"`重新启动。

**遗留**：按用户长期授权未追加类型检查、测试或浏览器／真实宿主验收；真实保存返回、焦点和窄屏效果未验收。

### 2026-11-11 · 详情打开时隐藏统计原型弹窗

**背景**：用户明确统计与待办详情不同时显示，关闭或保存后显示统计弹窗并返回原列表。

**决策**：原型保留统计DOM与筛选状态，详情打开后以visibility隐藏概览，关闭后恢复；保持原页面占位，避免隐藏期间页面高度变化影响返回位置。按待办ID恢复点击项焦点，兼容点击时浏览器未聚焦按钮的情形。

**证据**：`docs/ui/todo-preview/stats-flow.html`的`openTodo`添加`suspended`及`aria-hidden`，统一dialog关闭事件移除两者，恢复`state.origin.scroll/todoId`；保存成功调用同一关闭路径，失败或无效标题仍留在详情中。

**遗留**：仅原型迭代，未修改正式代码或安装重启；按既有约定未追加浏览器与测试检查。

### 2026-11-11 · 完整会话标识与统计待办直达原型

**背景**：诊断短ID截取的是共同的`session-`前缀，无法区分记录；用户要求显示完整标识，并用指定原型插件探索统计待办直达详情的方式。

**决策**：原型将完整ID独立一行，允许长标识在窄屏换行。待办复用详情弹窗的展示方式，统计视图留在下层，关闭或保存保留原分组、搜索、滚动与点击项焦点；避免跨项目定位后才能编辑。仅模拟交互，不改变正式数据服务。

**证据**：`src/client/Home.tsx`现行`openTodo`设置`selectedProject/targetTodo`，仍为项目定位；`Workbase.tsx`集中渲染`TodoDetail`，可供后续直达入口复用。原型`docs/ui/todo-preview/stats-flow.html`以`dialog.showModal`展示详情，`state.origin`记录滚动与触发项，关闭事件恢复列表；诊断ID无截取、使用`overflow-wrap:anywhere`。源代码静态复核覆盖事件、数据、引用与空结果分支。

**遗留**：本次为原型方案，正式插件的短ID与项目定位行为尚未修改；未运行浏览器、测试或安装重启。

### 2026-11-11 · 修正会话标题缓存并收紧统计诊断条目

**背景**：用户反馈会话重命名不生效、统计明细文字贴边与目录信息重复、诊断长路径及完整会话标识挤出多行。

**决策**：继续使用官方改名与标题折叠接口，以投影水位和标题值补充缓存依据；手工标题优先于空会话默认名称。共用行内12px左右留白，统计记录只保留标题／时间；诊断短描述与短ID用于列表，完整诊断信息放入悬停提示并保持可搜索，不改变候选复查与删除保护。

**证据**：`node_modules/@deepseek-ai/dsh-api-session-controller/lib/index.js`的`updatedAt`取创建时间与最后用户消息时间的最大值，`hintsOf`提供`kind/asOfSeq/values`；实现位于`src/server/host.ts`、`Home.tsx`、`StatsProjectPanel.tsx`及`DiagnosticsPanel.tsx`，行距规则在视觉真源`docs/ui/ui-directions.html`。`npm run build`完成（客户端723019字符），`npm pack --ignore-scripts`产出0.3.1；`osascript`正常退出，官方desktop CLI remove/add成功，`open -a "DeepSeek Harness"`完成重启命令。

**遗留**：按用户长期授权不追加类型检查、测试或界面验收；真实桌面改名与各宽度视觉效果未验收。

### 2026-11-11 · 首页统计卡复用整卡上浮动效

**背景**：用户认可统计卡与项目宫格统一上浮与轻阴影、取消变色的推荐原型方案。

**决策**：统计卡直接加入现有宫格动效选择器，共用4px、300ms、主题阴影和减少动态效果规则；取消悬停及按下背景变化，保留进入箭头、焦点外圈和明细行为。

**证据**：真源`.stat-card:is(:hover,:active,:focus-visible)`保持surface及line；宫格动效的基础、焦点、细指针及减少动态效果选择器同时包含`.stat-card`，复用`--project-hover-shadow`。UI规范第0.5节明确统计明细入口的动效例外，构建安装结果见当前状态。

**遗留**：按用户长期要求不追加测试、检查或真实宿主界面验收。

### 2026-11-11 · 项目宫格内部底块保持原色

**背景**：用户认可仅上浮与阴影的原型推荐方案，要求移除悬停时内部小卡片的变色。

**决策**：删除统计小卡片与文件夹图标底块的悬停／内部聚焦背景覆盖，沿用原有轻灰底色，由整卡动效统一表达交互目标；项目列表与详情保持原样。

**证据**：删除真源中`.project-summary:is(:hover,:focus-within) :is(.project-summary-metric,.project-icon)`背景规则，默认底色分别来自`.project-summary-metric`及`.project-summary .project-icon`。UI规范第0.5节与原型约定同步，构建安装结果见当前状态。

**遗留**：按用户长期要求不追加测试、检查或真实宿主界面验收。

### 2026-11-11 · 项目宫格参考Base主页改为整卡上浮

**背景**：用户提出新悬停方案，要求项目宫格外层不叠色，参考飞书Base主页文档宫格的整体跳动效果。

**决策**：采用上浮4px与300ms平滑阴影过渡，不循环弹跳；外层基础背景不变，内部小卡片与详情沿用既有配色。仅细指针悬停及内部键盘焦点触发，减少动态效果时不位移，深色阴影采用黑色。

**证据**：浏览器打开`https://internal-host.example/base`，从列表切为宫格后对`.new-base-home-grid-item`执行真实hover，稳定computed transform为`matrix(1,0,0,1,0,-4)`，transition为transform／box-shadow 0.3s；阴影为`rgba(31,35,41,.03) 0 4px 16px 4px`、`.02 0 4px 8px 0`、`.02 0 2px 4px -4px`。离开前恢复原列表模式。实现见真源官方悬停规则之后的宫格动效及能力查询。

**遗留**：仅查看参考站点效果，按长期要求不追加本项目测试、浏览器或真实宿主验收；安装结果见当前状态。

### 2026-11-11 · 修正项目卡片外层悬停背景被覆盖

**背景**：用户反馈项目卡片悬停没有外层底色变化。

**决策**：普通与悬停背景分别声明，恢复外层官方悬停层；内部在既有轻灰底色上叠加同一官方令牌，保留层次，详情页保持现有规则。

**证据**：真源中上轮`.project-summary,.project-summary:is(:hover,:focus-within)`共用固定背景，直接覆盖了此前悬停规则；现分开声明，见`docs/ui/ui-directions.html`「官方侧栏同款半透明悬停层」。规范第0.5节补充两态不可共用固定底色，构建安装结果见当前状态。

**遗留**：按用户长期要求不追加测试或界面验收，视觉效果由用户反馈。

### 2026-11-11 · 项目卡片外层保持官方背景而内部响应悬停

**背景**：用户确认详情页已符合预期，反馈项目卡片希望交换内外配色，将悬停色放到内部小卡片。

**决策**：项目宫格外层始终引用官方背景令牌，悬停／内部聚焦只给统计块及文件夹图标底块叠加官方悬停色，保持边框和布局；详情与项目列表沿用上轮规则。

**证据**：`docs/ui/ui-directions.html`中`.project-grid .project.project-summary`及其内部底块选择器；规范见第0.5节，对照原型为`docs/ui/todo-preview/card-tone.html`。构建与安装结果见当前状态。

**遗留**：按用户长期要求不追加测试、浏览器或真实宿主界面检查。

### 2026-11-11 · 项目与详情列表复用官方悬停配色

**背景**：用户提供宿主侧栏截图，要求项目卡片、会话列表和待办列表悬停参考官方配色。

**决策**：直接复用官方半透明悬停令牌，在原底色上叠加；项目卡片保留surface底层，行保留连续透明布局，移除自行混色与悬停加深边框。覆盖项目宫格／列表和详情两种布局、主题明暗，键盘内部聚焦共用配色。

**证据**：`node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js`的`panelRow:hover`、`panelActive`均引用`--dsw-alias-interactive-bg-hover`；`node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/Menu.module.css`的`.item:hover`同样引用该令牌。实现见真源的「官方侧栏同款半透明悬停层」，规范见第0.5节；构建与安装结果完成后补记在当前状态。

**遗留**：按用户要求不追加测试、浏览器或真实宿主界面检查；直接引用令牌保证使用同一悬停层，不保证不同基础底色的最终合成颜色相同。

### 2026-11-11 · 恢复灰色卡片内的连续列表

**背景**：用户反馈上轮主题色悬停与灰色统计块不搭，会话／待办的白底内框使整体卡片内条目割裂。

**决策**：保留整体面板边界，移除独立行底色与内描边，以中性灰明度变化强调悬停行；项目卡片悬停与内部统计块用不同灰阶，避免主题色大面积铺底。使用rapid-prototype-craft制作同目录对照原型，同步正式真源与共用规则。

**证据**：`docs/ui/ui-directions.html`的浅色卡片规则，`docs/UI-DESIGN.md`第0.5节；`docs/ui/todo-preview/card-tone.html`支持前后方案、悬停、搜索、待办状态与窄面板切换。本轮按用户要求仅执行构建及安装重启，操作结果见当前状态。

**遗留**：未追加测试、浏览器检查或真实宿主界面验收，构建成功不等同于视觉验收。

### 2026-11-11 · 增强浅色项目卡片与详情卡片行的层次

**背景**：用户截图中项目卡片悬停底色与内部统计块接近，详情卡片视图的会话／待办行与面板接近，交互目标难区分。

**决策**：真源定义浅色卡片专用悬停底色和边框，基于现有主题令牌混色；项目卡片改边框与底色，详情卡片行平时用surface及轻内描边、悬停同组主题底色与边界。不调整文字字号、间距或深色／普通列表，不扩大普通控件hover的作用范围。

**证据**：规则在`docs/ui/ui-directions.html`浅色卡片分层注释下，规范在`docs/UI-DESIGN.md`第0.5节。`npm run typecheck`、232项`npm test`、`npm run build`、`git diff --check`通过，客户端721600字符。`node --import tsx /tmp/dsh-card-hover.mjs`隔离服务以实际Home／Detail静态渲染和正式CSS测量；紫晶浅色项目悬停背景为`color(srgb 0.969804 0.956863 0.997843)`，统计块仍中性；会话／待办行悬停同背景及1px内描边，外层panel为rgb(245,246,247)，标题与辅助文字对比度为14.54及5.09。静态渲染只验证CSS悬停，不替代React操作链路验收。

**遗留**：未安装、重启或读取真实桌面；全部主题、真实外部皮肤覆盖与键盘聚焦尚未逐项验收。

### 2026-11-11 · 统一待办会话草稿格式与描述字段文案

**背景**：用户提供任务、ID、描述及末尾处理要求的固定格式，并要求详情中的备注改称描述。

**决策**：直接按指定顺序生成文本，标题与ID同各自标签一行、描述另起行保留原Markdown，空一行后追加原处理要求；去掉额外优先级行。详情标签、可访问名称和空提示同步，保留底层`note`字段与全部附件交接逻辑。

**证据**：`src/client/todo-session.ts`构造固定草稿，`src/client/TodoDetail.tsx`更新三处文案。`test/todo-detail.test.ts`与`test/client-entry.test.ts`以完整文本断言覆盖通用交接及官方输入草稿入口；旧优先级断言按新需求更新。类型检查、232项测试、`npm run build`和`git diff --check`通过，客户端720646字符。

**遗留**：本轮未安装、重启或操作真实会话，安装记录仍对应上一轮四项修复。

### 2026-11-11 · 修复待办控件与发起会话附件读取400

**背景**：用户反馈完整新建样式偏离、优先级文案裁切、附件数量顺序不对，以及发起会话提示附件读取失败400。

**决策**：保留完整新建文案与Enter快速添加，修正次要按钮规格并缩短下拉选项，附件数量置于时间之后；官方SDK按路由正文模式处理，原GET／POST共用streaming触发GET正文错误，拆分为上传POST与独立`/content`下载GET。既不改宿主SDK，也不把大文件上传改为默认300MiB预缓冲；保持owner鉴权、版本和归属校验、10MiB流式限制及旧图片支持。

**证据**：修复前附件排序与筛选短文案回归失败，修后通过。`test/todo-detail.test.ts`从已安装`@deepseek-ai/dsh-client-connection`加载实际bridge函数，通过node:http验证文件和旧图片POST上传／GET下载及字节一致。原SDK`bridge` streaming分支无条件传入Readable正文，违反GET的Request构造限制；用户两项附件经官方存储只读均成功（778754／89348字节），不需要数据修复。`npm run typecheck`、`npm test`（232项）、连续两次`npm run build`通过，产物哈希见当前状态。运行`node --import tsx docs/verify-todos.mjs`，`?toolbar=1&width=360`隔离实际TodoToolbar；五主题×明暗10组computed style确认40px高、7px圆角、14px字号，「未设置」scrollWidth不大于clientWidth，面板无横向溢出；实际点击完整新建入口、筛选全部及未设置通过。

**遗留**：尚未安装本轮修复、重启或重新执行真实宿主会话草稿交接；官方桥接回归不等于在线模型准入及最终消息发送验收。上次即上传版安装证据补入当前状态，不能误认为其已包含本轮修复。

### 2026-11-11 · 待办附件选择即上传并核对官方会话接线

**背景**：附件选择后还须保存确认，用户要求直接上传，并确认待办发起会话是否接入Harness官方链路。

**决策**：拆开字段保存与附件上传，已有待办上传不提前提交正文；沿用绑定待办身份和expectedVersion的上传接口，避免引入独立暂存协议。新建缺标题时保留文件并提示，标题编辑结束后自动继续，不生成占位任务。失败保留未成功文件，单独重试；沿用官方草稿交接与用户发送边界，不自动发送消息。

**证据**：`test/todo-form.test.ts` 的自动上传用例先失败后通过，覆盖新建、无标题、现有正文草稿、多文件版本串行、部分失败续传、重复事件与冲突恢复。`npm run typecheck`、`npm test`（229项）及连续两次`npm run build`通过；客户端哈希 `1a084d56399e64a4d7fed4a9ebaf981c74497d0598e9c4844df7b28e1bd3bab1`。运行`node --import tsx docs/verify-todos.mjs`，浏览器不点击保存上传README.md和AGENTS.md，内存快照version为3、标题保留原值、两附件下载与源文件逐字节相同，360px温暖深色正文无横向溢出。官方接线见`src/server/host.ts`的`begin`、`src/server/service.ts`的`beginSession`及`src/client/entry.tsx`的`openTodoSession`；`test/client-entry.test.ts`覆盖草稿交接和引用释放，`test/todo-detail.test.ts`覆盖文件读取失败不创建及交接失败不导航。

**遗留**：浏览器`document.hasFocus()`为false，标题先空再填写后的实际blur未获得可断言证据，该分支仅通过组件事件回归。隔离存储和模拟会话不能替代真实Harness附件上传、模型限制及发送验收；本轮未安装或重启桌面。

### 2026-11-11 · 按规范修复表单与菜单行为一致性

**背景**：统一视觉后，完整组件核对仍发现菜单关闭／禁用行为不一致，隐藏侧栏名称会阻止全部设置保存，搜索没有IME保护，分栏缺少已定义的End键；部分字段错误仅播报而未关联输入。文档还保留三类诊断、11px辅助字与旧工具／版本数量口径。
**决策**：保持现有控件、存储契约与主题，集中复用`usePopup`及输入法提交保护；项目和会话重命名复用同一表单。条件字段保留草稿但隐藏后不拦保存；原有效名称用于满足持久化契约。错误节点通过`aria-describedby`关联，只有明确字段无效才设`aria-invalid`。规则只补UI-DESIGN第0节，宿主分支与版本代码的官方字号明确列为例外，修正其他章节引用；不把整个后端安全审计纳入本次UI一致性结论。
**证据**：`npm run typecheck`、`npm test`（225项）、`npm run build`、`git diff --check`通过；定向行为回归在`test/ui-interaction.test.ts`、`test/restore-settings.test.ts`、`test/todo-form.test.ts`与`test/ui-format.test.ts`。两次构建客户端SHA-256 `a72134188cb98ab390194fcdbeee9cce7bfd1d11188b3f1d632cc34ebf6c01a0`、服务端SHA-256 `3c610a249f725402792cac28d4f0c559f2caea00394dc4198427377838d16fce`一致；客户端719602字节，无新增运行时依赖。原型脚本语法通过，生成CSS括号配平、58处容器查询、宽度型media为0、温暖主题保留。隔离入口`node /tmp/dsh-workbase-consistency-review/verify.mjs`在8799端口运行实际组件，五主题×明暗×360／650／1120px共30组，普通输入／下拉／目录／备份框均40px高、14px字、7px圆角且面板不横向溢出；下拉选项切换、禁用项、备份边界和Esc／Tab关闭通过浏览器交互核对。
**遗留**：浏览器`document.hasFocus()`为false，不能据此宣称焦点外观已验收；Esc回入口可读取，Tab关闭后回焦点仍须激活窗口复测。未安装／重启桌面，未操作真实备份、恢复、附件或会话。尺寸变化重定位和异步空列表补焦点由共享实现处理，尚未在真实宿主逐项验收。

### 2026-11-11 · 统一表单圆角焦点与待办辅助字号

**背景**：温暖主题的通用按钮圆角会覆盖普通下拉，输入与下拉焦点形式不同，新待办辅助元素尚未纳入统一文字角色。

**决策**：真源追加作用于普通表单控件的共享圆角与焦点规则，排除复合输入、导航、分支、开关和文件输入；将待办优先级与附件数量归入辅助文字角色，文件大小引用同一字号变量。沿用已确认的7px及12px规格，不调整各用途的控件高度。

**证据**：`docs/ui/ui-directions.html` 的普通控件规则使用`--control-radius`及`--focus-tone`，`.todo-priority`、`.todo-attachment-count`和`.todo-attachment-card>small`引用`--type-meta`。类型检查、218项测试与构建通过；隔离页加载真实Picker、DirectoryInput及正式CSS，五种主题×深浅色共10组computed style核对：普通输入／下拉圆角7px、优先级／附件数量／大小12px；复合输入40px／10px、分组搜索36px／8px及分支28px保持。焦点采集未获有效`:focus`状态，浏览器工具和独立Chrome均如此（Chrome同时报CVDisplayLink错误），未计为通过。

**遗留**：本轮未安装或重启桌面端，真实宿主视觉及焦点效果尚未验收；焦点仅核对规则一致，不声称浏览器状态通过。下拉键盘共用逻辑、字段错误关联及其余尺寸变量属于后续范围。

### 2026-11-11 · 集中维护共用控件一致性规则

**背景**：输入与弹窗规则散落于场景描述，目录点击行为、菜单字号和待办布局仍混有旧口径，后续开发容易复制出新变体。

**决策**：扩充现有UI规范第0节，以用途定义普通表单、紧凑搜索、复合输入和宿主控件，集中列出复用入口、交互、密度及例外；AGENTS.md只链接入口，不复制数值。文档整理与运行时改造分开记录，保留现有圆角差异及最终样式核对边界。

**证据**：规格对应 `docs/ui/ui-directions.html` 的基础输入、`.theme-select-trigger`、`.stats-group-search`、`.todo-input`、`.todo-detail-form` 和底栏规则；目录行为对应 `src/client/DirectoryInput.tsx`，输入法与草稿切换对应 `TodoToolbar.tsx`，菜单定位及键盘对应 `ui.tsx`。本轮检查文档引用、差异格式及重复旧口径，不改变源码或构建产物。

**遗留**：7px基础输入圆角、10px复合输入圆角及8px紧凑搜索按用途保留；历史主题按钮规则对个别选择器的覆盖尚未逐个视觉测量，不能声称全部输入已统一。

### 2026-11-11 · 统一弹窗底栏操作按钮尺寸

**背景**：不同弹窗沿用各自内边距，底栏文字按钮高度约34至38px，待办模式按钮已是36px。

**决策**：在视觉真源集中定义底栏文字操作尺寸，排除菜单项并保留待办会话组合接缝；宿主原生更新弹窗使用专用局部适配，维持各主题操作颜色。

**证据**：`docs/ui/ui-directions.html` 的底栏共享规则与 `src/client/styles.css` 的 `.wb-plugin-update-actions>button` 同为36px高、14px字号、20px行高、7px/12px内边距和8px圆角。`npm run typecheck`、`npm test`（218/218）及 `npm run build` 通过；`git diff --check`、真源脚本语法和生成CSS检查通过，括号配平、58处容器查询、宽度型media为0且`:scope.c`保留。宿主 `Button.module.css` 的按钮为单类尺寸规则，更新底栏局部选择器优先级足以覆盖字号、行高和圆角。

**遗留**：未安装、重启或在真实桌面测量；顶部关闭、附件移除和正文编辑按钮保持其独立尺寸。

### 2026-11-11 · 统一会话预览与待办详情弹窗尺寸

**背景**：用户要求核对两种弹窗大小，不一致则统一；现有会话预览800px且高度随内容收缩，待办为90%／1120px及固定可用高度减50px。

**决策**：使用共同CSS选择器管理外框尺寸，宿主适配及窄屏遮罩同步覆盖两者；会话正文改为flex:1，保留头尾固定和内部滚动。更新PRD及UI规范中的旧尺寸。

**证据**：`npm run typecheck && npm run build && npm test`通过，218项测试；真源脚本语法及`git diff --check`通过。生成CSS的公共选择器包含90%／1120px和`calc(100% - 50px)`，窄屏全宽与正文填充规则存在；58处容器查询、宽度型media为0、括号配平、温暖主题保留。

**遗留**：本轮尚未安装、重启或在真实桌面测量各面板尺寸。

### 2026-11-11 · 移除待办列表备注预览

**背景**：用户截图显示长备注在待办卡片中占据多行，认为影响列表样式，要求列表不显示备注。

**决策**：从实际组件和视觉真源的待办行中移除备注正文，并清除只用于该预览的CSS规则；保留详情备注、列表备注筛选及全局搜索，优先级和附件数量继续展示。

**证据**：`src/client/Detail.tsx`的`todoRows`不再渲染`todo-note`，`matchesTodo`继续匹配标题与备注；`docs/ui/ui-directions.html`的`todoRow`同步。`npm run typecheck && npm run build && npm test`通过，218项测试；真源脚本语法、`git diff --check`及生成CSS括号配平／宽度media为0／温暖主题保留核对通过，列表备注专用样式已移除。

**遗留**：本轮未安装、重启或在真实桌面验收列表。

### 2026-11-11 · 会话预览状态增加图标

**背景**：用户要求会话预览「未归档」前增加图标，与待办「待处理」保持一致。

**决策**：复用现有clock图标，未归档及运行中使用时钟，已归档使用archive；沿用摘要区13px图标、5px间距和主题色，不新增图标资源或样式覆盖。

**证据**：`src/client/Workbase.tsx`的`SessionPreviewDialog`状态标签加入`Icon`，`docs/ui/ui-directions.html`的`openReadDetails`同步；`npm run typecheck && npm run build && npm test`通过，218项测试，`git diff --check`通过。

**遗留**：本轮未安装、重启或在真实桌面验收图标。

### 2026-11-11 · 待办添加与搜索共用输入框

**背景**：用户确认D方案，要求输入框和按钮大小不变化、搜索图标保持原样，并以上下翻转切换添加和搜索，随后授权接入正式代码。

**决策**：新增`TodoToolbar.tsx`管理局部模式与动画，保留`Detail.tsx`的查询和业务命令。添加草稿独立于搜索词；右侧使用隐藏但保留布局的完整新建按钮撑出自然宽度，优先级Picker绝对定位覆盖同一区域。动画拆成130ms出场、170ms入场，引用锁拦重复切换，效果清理取消卸载计时；输入禁用解除后的布局效果负责恢复焦点，避免在React提交前聚焦失败。不变更存储、工具或宿主接线。

**证据**：`node --import tsx --test test/detail-render.test.ts`新增工具区断言先失败，接入后通过；`test/todo-toolbar.test.ts`覆盖双向翻转、重复点击、搜索Enter、IME、草稿恢复、筛选清除、创建去重／失败、归档可查询及卸载清理。`npm run typecheck`、`npm test`（218项）、真源脚本语法检查、`git diff --check`通过。`npm run build`连续两次产物哈希一致，数值及生成CSS核对见当前状态；`test/prototype-css.test.ts`守护占位、固定搜索按钮和动画规则。

**遗留**：本轮仅源码、回调行为与构建验证；实际动画观感、各主题几何一致性和真实桌面交互尚未验收，也未安装或重启桌面。

### 2026-11-11 · 安装待办摘要位置对齐并重启

**背景**：用户明确要求安装并重启待办摘要位置对齐后的最新构建。

**决策**：重新构建、打包并核对白名单和内容，保留安装前回滚副本；通过桌面自带CLI同版本remove/add，再正常启动并核对真实加载。

**证据**：`npm run build`、`npm pack --pack-destination /tmp`与官方CLI安装通过；六项安装文件逐字节一致，profile bundles包含工作台，安装包和客户端哈希见当前状态。`ps`确认旧13235／13274退出，新15940／15980存在。真实窗口8313可访问树按顺序显示待办header、状态／项目／创建时间、标题／优先级；之后观察到正常会话预览。

**遗留**：未测量真实DOM几何位置、窄屏或全部主题，未执行真实附件上传、保存和会话交接。

### 2026-11-11 · 待办元信息与会话摘要对齐

**背景**：用户标出待办标题输入框下方的状态、项目与创建时间，要求其位置和会话预览小字一致。

**决策**：待办元信息从基本字段区移到header下方、滚动正文之前，标题和优先级随后；与会话摘要共用CSS选择器及650px容器断点，消除两套独立间距。同步既有待办原型与PRD，状态继续只读。

**证据**：`npm run typecheck && npm run build && npm test`通过，211项测试；原型ID、引用、JS语法及`git diff --check`通过。`src/client/TodoDetail.tsx`的`todo-detail-summary`位于`todo-detail-body`之前，生成CSS共享16px顶部／24px左右及窄屏18px左右边距；58处容器查询、宽度型media为0、括号配平并保留温暖主题。

**遗留**：本轮完成源码及原型静态核对，尚未安装、重启或验证真实宿主的几何位置。

### 2026-11-11 · 安装统一头部高度并重启

**背景**：用户明确要求安装会话预览header高度统一后的构建并重启桌面。

**决策**：沿用桌面自带CLI，同版本先remove再add；安装前保留旧包和profile声明回滚副本。正常退出后启动，逐字节核对包内容，并通过只读会话预览检查实际加载。

**证据**：`npm run build`和`npm pack --pack-destination /tmp`通过；六项白名单、当前文件一致与五类指定敏感模式检查通过，安装包及客户端哈希见当前状态。`ps`确认旧11626／11657退出，新13235／13274存在。真实窗口8149的可访问树显示已同步；会话菜单打开「新会话」预览，截图显示独立header分隔线与下方元信息。

**遗留**：仅核对当前主题和窗口的实际展示，未测量真实DOM几何高度、窄屏或全部主题；未执行附件上传、保存或会话交接。

### 2026-11-11 · 会话预览头部高度对齐

**背景**：用户发现会话预览header与其他弹窗高度不一致，要求统一。

**决策**：参考待办、设置及统计抽屉的72px／60px固定高度，修改视觉真源的会话专用变体；移除480px规则对header内边距的覆盖，统一650px容器断点。分隔线移到header底部，元信息独立展示，保留标题单行省略。

**证据**：`npm run typecheck && npm run build && npm test`通过，211项测试；真源脚本语法与`git diff --check`通过。`docs/ui/ui-directions.html`的`.session-preview-dialog>.dialog-head`及650px规则可复现高度；生成CSS验证72px／60px、58处容器查询、宽度型media为0及温暖主题保留。

**遗留**：本轮仅修改真源并生成构建产物，尚未安装、重启或在真实桌面核对几何高度。

### 2026-11-11 · 安装会话标题布局并重启桌面

**背景**：用户明确要求把最新会话标题改动安装并重启桌面端。

**决策**：重新构建、打包并核对白名单和当前文件，保留安装前插件与profile声明的回滚副本；使用桌面自带CLI进行同版本remove/add，通过正常退出后重新启动加载新产物。

**证据**：`npm run build`与`npm pack --pack-destination /tmp`通过，安装六项逐字节一致且profile bundles包含工作台；安装包与客户端哈希见当前状态。`ps`确认旧7296／7332退出，新11626／11657存在；真实窗口8078的可访问树显示heading「新会话」、元信息及底部操作，截图确认header已移除「会话预览」标签。

**遗留**：真实桌面仅核对短标题和当前主题；长标题省略、全部主题、附件上传与最终会话交接未在本次安装中验收。

### 2026-11-11 · 会话名称直接作为弹窗标题

**背景**：用户选定会话名称放在 header，并要求移除「会话预览」文案、标题禁止换行。

**决策**：会话预览组件自己持有 Modal，以列表名称作为加载期间的标题，读取成功后使用预览返回名称；去掉正文重复标题，把状态并入元信息。仅会话预览变体限制标题单行、省略及关闭按钮尺寸，悬停保留完整名称，复用现有主题令牌。

**证据**：`npm run typecheck`、`npm test`（211项）、`npm run build`、`git diff --check`通过；`src/client/Workbase.tsx`的`SessionPreviewDialog`和`docs/ui/ui-directions.html`的`.session-preview-dialog>.dialog-head h2`可复现结构与样式；生成CSS包含`min-width:0`／`white-space:nowrap`／`text-overflow:ellipsis`，宽度型media为0，容器查询57处。

**遗留**：本轮仅本机构建与静态验证，未安装、重启或执行真实宿主及浏览器视觉验收；同版本已安装包仍是上一轮构建。

### 2026-11-11 · 待办正式布局安装并重启桌面

**背景**：正式布局及通用附件完成后，用户明确要求「安装并重启」。
**决策**：复用已通过211项测试与40组浏览器检查的源码，先build再pack；包内容核对后正常停止旧桌面，再用应用自带CLI remove/add安装本地包，保留工作台bundle启用状态，最后open启动。
**证据**：`npm run build && npm pack --json`产出六项白名单，包与工作区、实际安装目录均逐字节一致；`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256`通过，摘要 `4d7012950a501320980b870fe4dd8586ea94dcc351241d865ccb3428ec74a167`，五类指定敏感模式未命中。官方CLI list显示0.3.1，profile的dsh.profile.bundles包含dsh-workbase；`ps -axo pid,ppid,command`确认新主7296／宿主7332。真实窗口7880可访问树与截图确认工作台已同步、完整新建位于快捷输入右侧。
**遗留**：仅安装与加载验收，未保存真实待办、上传附件或发送会话；本轮没有提交或npm发布。

### 2026-11-11 · 待办正式布局与通用附件兼容

**背景**：用户确认多轮待办原型后要求开发正式代码、适配所有主题，并明确附件不限图片、不限制格式。
**决策**：布局写入`docs/ui/ui-directions.html`真源，复用现有Modal、Picker、Menu及主题令牌；宿主标签规则通过详情局部覆盖消除，保留其他弹窗。附件选择不设accept，新文件用宿主saveFile／readFileStream保存原始字节；保留旧images字段、路由与八工具，新增attachments和三工具，避免旧引用及调用失效。限制仅为10个／10MiB容量和合法显示名，MIME仅用于展示。会话交接使用真实File名称，只有宿主识别的四种图片计入图片额度。沿用版本校验、串行写入、归属保护和失败续传。
**证据**：`npm run typecheck`、`npm test`211项、`npm run build`及`git diff --check`通过；两次构建客户端SHA-256 `8206a1725406171bbe13eac54f02ba3d66c889e7584f70e5b620bc2e6a760531`一致。`test/todo-detail.test.ts`覆盖旧图片共用额度、空文件、文件名与字节交接、读取失败不建会话、路由下载隔离及Agent消息归属，`test/todo-form.test.ts`覆盖失败续传、状态只读及无accept。`node --import tsx docs/verify-todos.mjs`启动隔离组件，五主题×明暗×四面板宽共40组通过，360px／420px温暖深色验证保存空SVG及自定义扩展名、下载保留文件名、滚动与模式菜单边界。截图和几何数据在忽略的`docs/ui/verification/`；依赖仅为验收侧临时Playwright，不进入插件。
**遗留**：隔离宿主存储与会话接口为内存模拟；真实桌面文件存储、图片准入、会话导航交接未实测。本轮未安装、重启、提交或发布，桌面仍为上轮安装文件。

### 2026-11-11 · 待办增强安装与桌面启动

**背景**：用户在待办 P1／P2／P3 完成后明确要求安装并重启桌面。
**决策**：复用已通过205项测试与两次一致构建的产物，重新打包核查，用应用自带 CLI 的 `plugin --profile desktop remove/add` 更新。安装前进程检查及应用列表均表明桌面未运行，安装后通过 `open -a "DeepSeek Harness"` 启动。
**证据**：`npm pack --json` 产出六项白名单，逐文件对照当前构建一致，版本0.3.1；私钥、本机路径、内部域名、邮箱与指定凭据模式均未命中。`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256`通过，包SHA-256 `34053b2d31358b6407939934c9bcf960f25a330d9d6bff8ec7f654be74cfa9b6`。官方CLI安装成功，六项安装文件逐字节一致、profile bundles包含dsh-workbase，`list --depth 0`显示0.3.1；`ps -axo pid,ppid,command`确认主86956／宿主87000。真实窗口7022可访问树显示工作台已同步、完整新建与优先级筛选；详情显示优先级、备注编辑／预览、图片0/10、会话模式和发起会话控件。
**遗留**：本次确认真实加载及控件出现，没有执行真实图片上传、保存、会话草稿交接或逐主题视觉回归；不提交代码、不发布npm。

### 2026-11-11 · 待办详情、优先级与图片交接

**背景**：用户授权实现保留的P1／P2／P3任务，明确排除评论、变更记录、截止日期，仅保留可选优先级。
**决策**：在旧存储格式1上补默认值，不替换旧数据；统一新建与详情弹窗，Markdown复用宿主原子组件；图片保存宿主引用，二进制HTTP与32KiB JSON RPC分离。Agent列表无参数保持完整返回，摘要及筛选可选，完整详情与图片工具独立。SDK attachment不校验会话引用，附图额外扫描本会话真实消息。新会话先读图再交接，不自动发消息；retainInfo出现第二个持有者后释放临时引用，避免未挂载输入壳销毁草稿。
**证据**：`test/todo-detail.test.ts`覆盖旧数据、优先级、摘要、图片HTTP、归属、并发与引用交接；`test/todo-form.test.ts`覆盖上传失败续传不重复创建、并发草稿及图文粘贴；`test/client-entry.test.ts`覆盖原生setDraft→打开会话→界面接管释放，不调用submit-message。`node --import tsx docs/verify-todos.mjs`启动内存适配验收，真实组件浏览器中保存高优先级并切换预览；360px温暖深色面板实测弹窗360px、表单无横向溢出，底部动作可滚动访问。
**遗留**：本轮未安装、重启或修改用户profile；隔离浏览器的图片存储与会话创建为内存适配，不能证明真实宿主上传、Markdown渲染、模型发送或全部主题视觉。附件保存成功但工作台持久化失败时不发布引用，未关联图片由宿主生命周期管理。完整原生对接须安装构建产物后验收。

### 2026-11-11 · 补充 Agent 创建待办的调用场景

**背景**：参考 dsh-kanban 的工具描述，用户要求让工作台 Agent 在多步骤任务中主动记录待办。
**决策**：仅补充 `workbase_create_todo` 描述，明确先查询并复用已有任务、按可独立交付的步骤创建、验证后完成，以及权限与版本要求；保留现有工具名称和参数。
**证据**：`src/server/tools.ts:51` 中创建工具的 description 提供上述引导，执行仍调用原有 `service.createTodo`；`npm run typecheck`、`npm test`（192 项通过）和 `npm run build` 均通过。
**遗留**：描述是模型行为引导，不能保证每次对话都会调用；真实宿主中的主动调用效果尚未验证。

### 2026-11-11 · 备份恢复紧邻其他组件上方

**背景**：用户要求备份恢复菜单放到其他组件上方，并询问开发过程中是否会自动添加项目待办。

**决策**：交换项目配置与备份恢复的导航顺序，保留页签身份与现有表单挂载。待办问题按源码回答：当前只有手动及Agent工具创建，无会话自动提取或强制工具调用；没有借此增加自动待办功能。

**证据**：`npm run typecheck`、192项测试与两次构建通过；静态渲染导航顺序为`home,theme,general,project,backup,tools`。客户端摘要`4aaf2063ebf6325f68b426505204b6af86aed4492b611b0ff6d1fb6a1eac74ae`；包摘要`f89495ede0f4fc376b87e1f649e9f4d19d8b263a7272ce3ce5a376d8dd78950e`，官方CLI安装6项文件一致、bundle启用，主56829／宿主56865重启。`src/server/tools.ts`注册查询／创建／更新／删除待办工具，`Settings.tsx`的全局开关仅授权管理。

**遗留**：桌面可访问树仅菜单栏，实际面板视觉未验收。用户若要求开发时必然创建并维护待办，需要另行明确触发规则，本轮未增加此行为。

### 2026-11-10 · 恢复默认密钥与备份位置说明

**背景**：用户认为恢复密钥路径配置冗余，要求数据备份菜单仅添加密钥位置说明。

**决策**：同机恢复自动使用默认密钥，移除页面路径输入；说明放在数据备份中，优先实际路径并保留默认位置解释。底层指定密钥能力保留，不更改RPC契约；不同密钥归档仍需外部接口。

**证据**：`npm run typecheck`、192项测试及两次构建通过；恢复回调断言默认密钥、设置断言备份说明及无恢复输入。客户端688517字节、SHA-256 `69749128a04b02fee8f30405709d1d91cc2631393da779b6dc7f54f85dcea814`。tgz摘要`28e75a737110b18b0d1307b6684aee64893e00f7276ad40c7995092a83f0bbdc`，白名单6项和安装6项一致。备份完成后官方CLI重装并正常重启，主45537／宿主45569；真实桌面可访问树显示密钥路径，恢复页不再有该输入项。

**遗留**：未执行真实数据恢复；不同密钥的外部归档无法从简化页面指定密钥。语义挂载已验证，逐主题视觉未回归。

### 2026-11-10 · 本机认证 Cookie 累积导致启动失败

**背景**：恢复范围菜单安装后多次重启提示`desktop welcome: Web authentication failed`，用户担心恢复数据造成故障。

**决策**：核实宿主认证链路，测量Cookie长度并用虚拟值复现请求头超限；关闭应用、保留数据库回滚副本，仅清理本机`dsh-%`Cookie，不替换用户状态或修改宿主包。用户纠正后发现最后状态会被后续预览覆盖，撤回“未执行恢复”的断言，增加真实回滚副本与最新完成记录核对。

**证据**：初读`last-restore.json`为`ready`且`result=null`，但`RestoreManager.prepare`会重写最后记录。真实恢复回滚副本为`dsh-rollback-20261110-200805-6dbeb173.tar.age`及`dsh-rollback-20261110-202751-890bfeba.tar.age`；最新20:27:51记录为`completed`、`mode=workbase`、`revision=234`。`sqlite3 -readonly`聚合71项本机Cookie、16117字节；默认Node HTTP服务配合桌面长度请求头，70项200／71项431，`http.maxHeaderSize=16384`。Cookie回滚数据库位于Electron用户目录`Cookies-before-auth-cleanup-20261110-2025.sqlite`。清理71项后，主42964／宿主42994启动；桌面可访问工作台设置及运行中的自动备份。

**遗留**：这是本机缓存清理，不是宿主源码修复。按端口生成的认证Cookie仍会跨端口累积，大量重启可能复发；最后结果不是历史审计记录，早先恢复是否完成不能只用后续预览状态判断。最新真实工作台恢复已有完成证据，逐项业务数据比对与菜单视觉仍待验收。

### 2026-11-10 · 恢复范围说明菜单与直接执行

**背景**：用户反馈恢复范围下拉长文案被截断，并要求优化选项、移除下方重复确认。

**决策**：复用现有Picker，选项采用短名称及两行效果说明；移除确认开关，动作按钮改为「开始恢复」。继续要求成功预览、有效范围及必要目录，工作台阻断项不可选择且执行按钮仍复核；点击选项本身不触发恢复。

**证据**：`test/restore-settings.test.ts`修改前复现旧按钮与select不满足新交互，修改后验证说明选项、无重复确认、工作台直接开始、目录缺失禁用、目录恢复可用及工作台阻断保护。192项、类型检查、重复构建及安装六项一致检查通过；摘要与重启记录见本文最新状态。

**遗留**：未执行用户真实恢复，仅验证隔离样本与事件回调。安装后主进程已重启，但宿主welcome Web认证失败，需用户完成登录；旧预览令牌随重启失效，登录后需重新预览。

### 2026-11-10 · 备份下拉限高与内部滚动

**背景**：用户要求下拉框达到一定高度后内部滚动，避免列表随可用空间无限变高。

**决策**：将备份列表最大高度设为320px，作为定位函数的显式上限；取上限与面板／弹窗剩余空间的较小值后测量和定位。现有overflow滚动样式继续生效，其他调用沿用默认定位。

**证据**：`test/ui-format.test.ts`验证大面板320px上限及向下定位，小弹窗仍缩小为164px。`npm run typecheck`、192项测试、两次一致构建和安装六项一致检查通过；摘要和主／宿主进程见本文最新状态。

**遗留**：自动测试覆盖几何约束；真实长列表滚动与不同主题视觉仍待用户验收。

### 2026-11-10 · 恢复预览拒绝操作标识

**背景**：用户选择真实备份后点击预览，出现“参数不合法，请检查输入”。

**决策**：追踪到`rpc.ts`把含`op`的命令原样传入`RestoreManager.preview`，被`restoreInputSchema.strict()`拒绝。RPC边界显式组装`archive`／`keyPath`，保留两层严格校验及所有者授权；不放宽schema。

**证据**：`npx tsx --test --test-name-pattern='恢复预览通过真实RPC' test/restore.test.ts`在修复前复现invalid错误，修复后全量191项、类型检查和两次一致构建通过。截图真实归档通过隔离的dispatch→service→manager预览，校验2782个文件／59768331字节达到ready，当前工作台状态未写入；随后discard清理。安装包摘要和官方CLI安装重启证据见本文最新状态。

**遗留**：真实归档的解密及摘要校验已验证；此轮没有执行用户数据替换或完整恢复激活，桌面端点击结果待用户复验。

### 2026-11-10 · 点击备份文件框直接选择

**背景**：用户要求点击输入框时直接下拉，无需输入路径。

**决策**：保留单框外观并设为只读，整框点击即刷新展开，显示文件名并保留完整路径作为恢复参数与悬停提示。移除文字筛选与手动路径编辑，复用已有列表定位、关闭和预览锁定逻辑。

**证据**：`test/restore-settings.test.ts`验证点击框体即展开、readOnly且无编辑回调、完整路径选择、Enter展开与Escape关闭；`npm run typecheck`和190项测试通过，两次构建客户端SHA-256均为`ccee3a532d4f7d31ab9d81bc686d2b4d50b9af87cb699554d3e9b7b8b6f03a79`，服务端未变。

**遗留**：自动测试验证React事件回调，真实不同窗口和主题的视觉仍待验收。

### 2026-11-10 · 真实短名、单框选择与保留期限

**背景**：用户要求旧归档的真实名称缩短，恢复文件直接在输入框下拉选择，并配置7／14／30天或永久的保留期限。

**决策**：两份旧文件用硬链接建立短名，摘要一致后移除旧名，不覆盖已有档。恢复采用可编辑路径combobox，复用现有顶层浮层定位，保留手动路径入口。期限默认永久，旧配置及增量请求分别补默认与合并，避免旧客户端覆盖期限。过期清理在新档成功后执行，解密校验归档并依据清单时间判断，回滚和异常文件保留。

**证据**：`npm run typecheck && npm test && npm run build`通过190项；重复构建两端SHA-256一致，具体摘要、六项白名单和官方CLI安装重启证据见本文本轮最终证据。`test/backup.test.ts`覆盖永久、有限期、坏档、链接、回滚及新备份失败不删除；`test/restore-settings.test.ts`覆盖同框展开、筛选、选中完整路径、Escape关闭与恢复预览流程。真实改名两个文件分别62703752／62743192字节，SHA-256保持`56de34680bc4aca5ead4a1549d60421966d3101758d97c752cef4b360520e59d`／`04366794987a9a9f04d52cc68285e953fc461cd04286ae9ad71b457692974658`；结果记录指向原本已为短名的最新备份，无需修改引用。

**遗留**：本轮真实用户归档未执行过期删除，有限期限清理只在隔离样本验证；实际浮层在不同窗口、主题下的视觉尚未实机验收。

### 2026-11-10 · 子级设置控件与父级右对齐

**背景**：用户截图标出其他组件中的父子级开关错位；自动更新开关比显示插件更新开关向左偏16px。

**决策**：修改视觉真源 `.setting-dependent` 的padding为`0 0 0 16px`，保留左侧层级缩进，只移除右侧额外空间。最近会话与侧栏从属设置复用相同规则，避免单独给开关补位或破坏设置行布局。

**证据**：`docs/ui/ui-directions.html` 的`.setting-dependent`规则经`npm run build`同步到生成CSS；本地断言确认右侧padding为0、括号配平、宽度型媒体查询0及温暖主题保留。类型检查、188项测试、两次客户端哈希一致；包六项白名单、当前文件一致及六类指定敏感模式未命中。官方desktop CLI remove/add成功，六项安装文件一致、bundle启用；旧主23863／宿主23939退出后新主25732／宿主25798启动。

**遗留**：未执行浏览器几何测量或真实桌面视觉验收，未提交或发布npm。回收的测试目录与npm日志如需找回，先打开Finder废纸篓检查sboxbackup，找到后手动拖回原位置。

### 2026-11-10 · 缩短备份名称及恢复列表标签

**背景**：用户截图显示恢复原生下拉框被包含毫秒时间戳和完整UUID的文件名撑满，难以选择。

**决策**：新文件保留本地日期、秒级时间与8位随机标识；回滚副本保留类型标记。恢复列表统一显示类型、修改时间和短标识，完整名称只在悬停信息及路径中保留，历史归档不改名。正式归档用同卷硬链接发布，重名拒绝覆盖；任务完成后清理临时链接。

**证据**：`test/backup.test.ts`验证本地时间短名称、同名目标不覆盖及新目标内容一致；`test/restore-settings.test.ts`验证新旧UUID名称均显示8位标识且完整路径不变。`npm run typecheck && npm test && npm run build`通过188项测试，两次构建哈希一致。安装包六项白名单及当前文件一致、六类指定敏感模式未命中；官方desktop CLI remove/add成功，六项安装文件一致且bundle启用；旧主18692／宿主18741退出后重新启动，新主23863／宿主23939存在。

**遗留**：真实旧备份未改名，目录中的旧长名称仍在；原生下拉视觉由用户验收。归档发布需要目的卷支持硬链接，无此能力时明确失败而非覆盖降级。未提交或发布npm；回收的测试目录及日志如需恢复，先打开Finder废纸篓检查sboxbackup，找到后手动拖回原位置。

### 2026-11-10 · 安装备份恢复版本并重启桌面

**背景**：用户明确授权安装当前本地插件并重启桌面，使备份恢复功能进入真实desktop环境。

**决策**：保持版本0.3.1，重新构建与打包，通过桌面应用自带官方CLI remove/add刷新同版本本地包；确认安装一致及启用后向旧桌面主进程发送SIGTERM，等待主进程和宿主退出再用`open -a "DeepSeek Harness"`启动。

**证据**：`npm run typecheck && npm test && npm run build && npm pack --json`通过，186项测试、包内6项白名单与当前文件一致，六类敏感模式0命中；`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256`通过。官方CLI `plugin --profile desktop remove dsh-workbase`及`add`成功，安装目录6项文件逐字节一致，profile bundles包含dsh-workbase；旧主12485／宿主12521退出，`ps -axo pid,ppid,command`确认新主18692／宿主18741，官方CLI list显示0.3.1。

**遗留**：未在真实数据上执行备份或恢复，未做桌面视觉验收；版本沿用当前源码，未提交或发布npm。测试工具回收的临时项目与npm日志如需找回，先打开Finder废纸篓检查sboxbackup，找到后手动拖回原位置。

### 2026-11-10 · 恢复预览、工作台替换与隔离目录发布

**背景**：用户要求在已实现前端备份的基础上继续实现恢复；现有宿主没有统一冻结、重载会话／附件／Profile 的维护事务接口，直接覆盖运行目录无法保证安全激活。

**决策**：沿用前端操作与后台任务，提供工作台正式存储替换和完整归档目录恢复。tar先扫描再白名单提取，拒绝穿越、链接、特殊类型、大小写冲突与摘要伪造；预览令牌15分钟仅内存，确认重查文件及清单。业务服务串行核实项目目录与工作树关联，记录revision防止覆盖新数据；替换前校验加密回滚副本并保存结果，再调用storage。保留当前备份偏好、关闭插件自动更新，不重放历史任务；缺少宿主维护接口的原位激活留待后续。

**证据**：`test/restore.test.ts`验证真实加密备份预览、回滚归档再次恢复、版本冲突、目录发布、密钥错误、令牌过期、清单篡改、任务互斥、部分写入与自动回滚失败、恶意tar条目；`test/restore-settings.test.ts`通过真实组件事件回调验证确认前不执行、范围阻断、完成刷新及迟到轮询不覆盖预览。全量类型检查、测试及重复构建结果见上半当前状态，可用`npm run typecheck && npm test && npm run build`复现。

**遗留**：仅隔离数据与模拟宿主服务验证，不证明真实desktop存储热替换、会话原位激活或逐主题视觉。未更新或重启桌面插件，未提交或发布。回滚副本只包含替换前Workbase状态，完整归档中的观察副本不具备跨源一致性保证。测试过程回收的临时项目目录及npm日志如需恢复，先在Finder废纸篓检查sboxbackup，再找到条目手动拖回原位置。

### 2026-11-10 · 备份恢复增加三个二级菜单

**背景**：用户指定在备份恢复中添加数据备份、数据恢复、执行状态，以分离操作与结果。

**决策**：复用 SettingsSubtabs，默认选择数据备份；三个面板以 hidden 切换，备份与恢复组件持续挂载。恢复状态通过回调供执行状态页展示，保留原有轮询和恢复完成通知，避免切换时丢失草稿、预览或误清恢复忙状态。执行状态集中展示备份覆盖明细及两类任务产物路径。

**证据**：`test/settings-render.test.ts` 分别渲染三个页签，核对表单分区、隐藏状态与 aria 关联；`npm run typecheck`、`npm test`（186项）、`npm run build`通过。原型导航同步三个子分类，支持左右键、Home、End及预览参数。

**遗留**：未安装、更新或重启真实宿主，未执行浏览器视觉验收；并行恢复开发的接口与状态逻辑保持。

### 2026-11-10 · 备份恢复独立为设置一级菜单

**背景**：用户确认采用四字菜单名「备份恢复」，需让数据操作拥有独立入口。

**决策**：将备份组件从通用配置移到其后的独立分类，菜单与页标题统一为「备份恢复」，复用归档盒图标；保留原有配置草稿、后台任务与状态回读。原型同步导航入口，备份操作仍以实际组件为准；并行恢复开发的回调接线保留。

**证据**：`src/client/Settings.tsx` 的分类数组与 `wb-settings-panel-backup` 定义入口及面板关联；`test/settings-render.test.ts` 核对六个分类。`npm test` 175项通过，`npm run build` 通过。

**遗留**：本轮未安装或重启真实桌面宿主，未执行浏览器视觉验收；恢复能力的开发不属于本轮菜单调整。

### 2026-11-10 · 实现设置立即备份与启动自动备份

**背景**：用户确认现行在线方案并要求实现两个备份入口，任务需要随宿主后台执行而不依赖设置页挂载。

**决策**：任务由 BackupManager 常驻管理，客户端只在主插槽及配置就绪后通知启动，宿主以进程标识去重；正常保存开关下次启动生效，立即备份独立保存备份配置。采用 age 标准加密与流式 tar，首次生成本机0600密钥并从归档排除。会话读取正式 flush 后的固定连续前缀及继承长度；SQLite 在线副本继承 WAL 标记，只转换临时副本为 DELETE 模式后验证，清理副本遗留 shm。普通文件验证读取前后元数据与摘要，仍只声明观察副本。

**证据**：`test/backup.test.ts` 的真实保持连接 SQLite WAL 样本验证已提交记录、独立只读与旁路排除；会话1025事件分512／512／1读取，保留fork继承长度。测试还覆盖39项策略、owner、重复触发、启动延后与中断、目录重叠、密钥权限、加密篡改和模拟ENOSPC。`test/client-entry.test.ts` 验证主插槽前不触发、重连不重复、卸载后不触发。完整工程验证结果见本节当前状态。

**遗留**：没有备份用户真实数据，没有安装或重启桌面宿主；真实profile挂载与端到端上传未验收。系统需提供sqlite3，安装负载的node_modules不归档；跨窗口插件操作缺少统一后端活动接口，读取变化会显示范围失败。客户端状态、自定义附件根、跨源引用与恢复事务后续适配。

### 2026-11-10 · 详情项目切换菜单统一卡片目录样式

**背景**：详情页点击目录切换项目时，菜单中的完整路径占用空间，且与项目卡片的目录辅助行不一致。

**决策**：复用 `directory-name`、`directory-label` 与实心四圆点图标，菜单正文仅显示文件夹名称；完整路径保留在选项悬停提示中。Picker 增加可选描述渲染回调，其他选择器保持原有描述展示；同步原型菜单模板。

**证据**：`src/client/Detail.tsx` 的 `renderDescription` 与 `docs/ui/ui-directions.html` 的 `openComposerPicker` 均使用相同目录结构。`npm run typecheck`、`npm test`（160 项通过）、`npm run build` 通过。

**遗留**：用户随后授权安装并重启；已通过应用自带 CLI 在 desktop 重新安装，六项包文件与当前构建逐字节一致、bundle 已启用，并通过 `open -a "DeepSeek Harness"` 启动新主进程 12485 与宿主 12521。安装包 SHA-256 为 `9e151b4debd2cecf8727fc7b6a265c135df0f69107688745327515c7ccc09167`。实际浏览器弹出菜单与真实宿主视觉效果尚未验收。

### 2026-11-10 · 备份入口改为设置按钮与启动后台任务

**背景**：用户明确取消独立 CLI，要求前端按钮备份，并可在每次打开时自动后台执行。

**决策**：由现有宿主后端常驻管理任务，设置页只触发与回读；自动备份按宿主启动周期去重，默认关闭。在线逐类适配不等于全局一致快照，未支持项明确显示；旧停机设计标为历史参考。

**证据**：`docs/online-backup-plan.md` 定义现行入口、在线能力门槛、任务生命周期与实施次序；`src/server/index.ts` 已有 owner Fetch 路由，`node_modules/@deepseek-ai/dsh-storage-domain/README.md` 的限制说明明确没有跨表事务。

**遗留**：本轮仅调整方案，未添加备份代码。会话稳定读取、数据库在线 backup、后台加密配置与恢复维护能力需在实现中验证，不声称当前已有完整在线备份保证。

### 2026-11-10 · 基于盘点明确备份恢复实施门槛

**背景**：用户要求把 P0 盘点转成具体实施方案；共享外部根、混合敏感数据及多文件系统恢复无法用复制 DSH 主目录解决。

**决策**：先交付独立 CLI，再做恢复事务与宿主维护验收，最后接 UI。默认整包采用成熟 age 加密；未分类数据保存但隔离激活；精确插件载荷和多根 journal 分别验收，避免把归档校验当作运行恢复保证。

**证据**：`docs/backup-restore-implementation-plan.md` 定义 39 个盘点 ID 的适配器映射、8 类缺口门槛、拟新增模块与命令、冷态 SQLite 验证、多根切换／回滚和阶段测试；构建入口依据 `build.mjs`，CLI 白名单变更依据 `package.json`，业务域依据 `src/server/index.ts`。

**遗留**：方案尚未实施；age／SQLite 配套、宿主维护能力和精确版本解析器需在实现中验证。本次只修改文档，无停机、真实数据备份、恢复、源码测试或发布。

### 2026-11-10 · 备份恢复完成本机数据盘点基线

**背景**：用户授权按备份恢复方案执行 P0，需在归档实现前明确 DSH、插件及 Profile 的真实数据边界，避免仅备份 storages 或 DSH 主目录造成遗漏。

**决策**：采用只读目录元数据、受控配置字段、已安装 bundle／源码和宿主打开文件交叉核对；不读取正文、凭据、私钥或浏览器存储值，不执行 YAML 表达式。desktop CLI 官方拒绝导出时读取应用归档内定义，不绕过其管理限制。外部共享技能、XDG 数据和历史状态单独分类，未知内容不默认当缓存排除。

**证据**：`docs/backup-data-inventory.md` 与 `.json` 记录3个Profile、12个直接安装记录／11种第三方包；`readdir`／`lstat`观察13份 `session.v4.jsonl.zstd` 共164215字节、3个Workspace和1个待办。公共技能8个链接中4个目标缺失，web安装树20个链接中7个失效；billion-context 的配置、SQLite及CA元数据确认位于XDG目录。路径、源码与可复现方法见报告第7节；JSON通过结构和关联自检。本轮只增改文档，未运行源码构建或修改真实数据。

**遗留**：未确认全部运行时环境覆盖、tui配置组合与回收站桥兼容；task-board／skin-center所有者、缓存重建、客户端导出、共享SQLite及离线插件载荷尚未验证。P0基线完成不代表完整备份／恢复保证。仅执行盘点，P1归档程序未实施，不提交Git或发布npm。

### 2026-11-10 · 设置与统计恢复统一1120px上限

**背景**：用户确认两类弹窗应保持统一宽度，要求设置也改为1120px。

**决策**：原型共用尺寸变量改为1120px，移除统计专属的重复覆写；两处宿主适配回退值同步。保留面板90%、650px以下全宽、480px以下控件上下排列及原滚动行为。

**证据**：`npm run typecheck && npm test && npm run build`通过156项；再次构建客户端665298字符，两次SHA-256均为`46651410dab5d2962a6bf0e3a5216c69a8519cc53f9da1949cbb9815649c3b93`。原型真源、生成CSS与宿主覆盖共享1120px上限。

**遗留**：仅更新源码和构建，未重新打包、安装或重启宿主；真实宿主视觉未重新验收。

### 2026-11-10 · 按多维表格实际代码区分设置与统计限宽

**背景**：用户要求参考高级权限和自动化实现代码，明确不以截图推测宽度。

**决策**：设置改为860px上限，统计保留1120px；保持面板90%及650px以下全宽，不照搬官方最小860px导致的小窗口溢出。尺寸变量放在原型真源，统计通过`.stats-drawer`覆写，宿主适配读取同一变量。

**证据**：实际加载版本为`ee/docs/bitable/1.0.10.5811`。源码地址为`https://cdn.example.com/obj/feishu-static/eesz/bear/smartable/module/ee/docs/bitable/1.0.10.5811/index.css`及同目录`index_merged_es6.js`，可用`curl -fsSL`复查。CSS公共变量为最小860px、最大1580px、AI侧栏350px；高级权限`.bitable-perm-v2-drawer .ud__drawer__content__wrapper`覆写为最小宽度变量，AI侧栏可见时相加；自动化主抽屉为`width:calc(100vw - 100px)`、`max-width:1580px`、`height:calc(100vh - 50px)`。JS公共抽屉也声明上述宽度公式及最大宽度变量。授权页面打开高级权限后，658px视口的DOM计算宽度仍为860px。`npm run typecheck && npm test && npm run build`通过156项，两次客户端665372字符、SHA-256均为`4a320e1bb41afa246b3beb0b064554556efd90cc5415b56cb14083fb41bf48ad`。

**遗留**：自动化尺寸为加载源码的静态证据，未打开自动化弹窗复测DOM；没有读取截图。工作台仅更新源码与构建，未重新打包、安装或重启，真实宿主视觉未验收。

### 2026-11-10 · 设置与统计抽屉增加大屏限宽

**背景**：用户反馈设置及统计卡弹窗在大屏随面板90%宽度扩张，内容过宽。

**决策**：两类抽屉统一最大1120px，与首页统计区域宽度一致；保留中等面板90%及650px以下全宽。真源`.workspace-settings.dialog`加固定上限，styles.css宿主适配的`.wb-drawer`与更高优先级`dialog.wb-drawer.workspace-settings`均限制为`min(90%,1120px)`，防止实际客户端覆盖设计真源上限。

**证据**：`npm run typecheck && npm test && npm run build`通过156项；再次`node build.mjs`客户端665195字符、两次SHA-256均为`b5156b94f615b9c40cf5651da94e7f05eb0f91eada5411d0925f1fd07bee38ed`。源码与生成CSS核对1120px上限和650px全宽覆盖，CSS括号配平、宽度media为0、温暖主题保留；`git diff --check`通过。

**遗留**：本轮仅源码与构建，未重新打包／安装／重启。真实宿主大屏与窄屏视觉未验收；上一轮真实desktop安装的自动审批拒绝仍未得到用户显式安装授权。

### 2026-11-10 · 空会话批量删除移到列表标题行

**背景**：用户认可位置预览，要求将独占诊断说明下方一行的批量删除按钮移到右侧异常列表标题行，减少纵向空间占用。

**决策**：StatsProjectPanel提供随当前分类及可见数量更新的标题入口，标题是滚动列表的兄弟节点；空会话删除只在全部／空会话分类显示，缓存与孤儿原操作保留。全部异常文案明确空会话范围；搜索仅筛选显示，删除候选仍由未筛选报告生成。650px容器断点为诊断记录保留独立滚动，不影响普通统计页原窄屏滚动方式。

**证据**：`test/diagnostic-panel.test.ts`回归标题在滚动区域外、其他分类隐藏、无候选隐藏、缺失能力禁用，以及搜索仅剩一条时仍显示21个可清理候选；确认前0请求、确认后20+1分批且归档项排除的断言仍通过。`npm run typecheck && npm test && npm run build`通过156项；二次构建客户端SHA-256一致。生成CSS括号配平、宽度media为0、workbase容器查询54处、温暖主题保留；原型脚本语法及`git diff --check`通过。`npm pack --json`六项白名单、0.3.1版本与工作区逐字节一致，七类指定敏感模式无命中；包及客户端哈希见本页最新当前状态。

**遗留**：自动审批因用户未明确授权真实宿主移除／重装而拒绝安装操作；只读CLI核对原desktop为0.3.1、旧主62527／宿主62561，本轮未改宿主安装、未重启、未执行真实删除。浏览器／真实桌面视觉尚未验收。

### 2026-11-10 · 诊断卡摘要隐藏零值类型

**背景**：用户截图显示6个空会话，但卡片摘要先列目录0、缓存0、孤儿0，实际异常被末尾省略。

**决策**：摘要按类型仅列非零数量，无异常时保留检查正常或未完成，部分检查失败仍保留提示。原型摘要同步隐藏零值，不改变详情分类与异常总数。

**证据**：`test/diagnostic-panel.test.ts`新增仅6个空会话及混合异常回归，先确认输出仍含零值而失败，再修正为「空会话 6」和「缓存 1／空会话 1」；首页真实渲染测试核对仅目录异常时摘要为「目录 2」。155项测试、类型检查通过；两次构建663558字符，SHA-256均`d5f0c2ce343453afe052b481860d9c10d9212fb64a19cc128ce049c63b759321`。包白名单6项、源文件字节、版本及7类指定敏感模式检查通过；包SHA-256为`cab28601e590d59e32e1c9f3a4f2f2ad3c7ef6b6967d5ebc39ad2038afd2e601`，旁置校验通过。官方CLI remove/add后desktop六项文件一致、bundle启用；旧主61125／宿主61215退出后open启动，新主62527／宿主62561存在，`git diff --check`通过。

**遗留**：截图用来确认零值挤占问题，更新后的真实桌面显示由用户验收。不提交Git或发布npm。

### 2026-11-10 · 诊断新增空会话检测与一键全部删除

**背景**：用户要求诊断能够发现空会话并一键删除；既有诊断只检查目录、列表缓存与孤儿子代理。官方blank表示未开始回合，仍可能存在已排队用户消息，不能仅按blank或“新会话”标题清理。

**决策**：同时要求官方blank=true与lastPromptAt=null，排除分支、子代理、有后代及已加载／活动输入会话；缺失或损坏投影不判为空，后端提供eventCount时要求缓存水位完整覆盖日志。空会话加入统计、分类与空状态，单条和全部删除均先确认；复用20条／30KiB分批执行器及失败反馈，前后两层重新检查候选，变化项跳过，失败不中断后续。永久删除委托已启用归档插件deleteSession，成功后清理工作台标记与工作树关联；不修改归档插件，不访问私有队列、不自行删除文件。空能力字段可选以兼容旧报告，缺少空检查仍显示检查未完成。

**证据**：`test/diagnostics.test.ts`新增6项，先失败再通过，覆盖普通空会话、输入／活动／分支／子代理／后代保护、未知与陈旧缓存、删除失败继续、生命周期变化、owner及归档保护、同批变化项跳过和成功标记清理；`test/diagnostic-panel.test.ts`新增真实React回调测试，确认前0次请求、21个可写候选分20+1、归档候选不发送、完成刷新。统计卡测试补充旧三项结果不能冒充完整检查。`npm run typecheck && npm test`通过154项；两次构建客户端663514字符，SHA-256均`6801ed27b52d603e788498a1e1344f1ea4df76a5fcdea89d56b84070a61fc70a`。原型脚本语法及`git diff --check`通过。`npm pack --json`仅6项，版本及源文件字节一致，7类指定敏感模式0命中；包SHA-256为`cd379dad834c25cb5b4edb940d617904e95abca66cf968717fd762b8e4d08d45`且旁置校验通过。官方CLI remove/add后desktop六项文件一致且bundle启用；旧主54884／宿主54924退出后open启动，新主61125／宿主61215存在。

**遗留**：自动测试使用模拟宿主，没有删除用户真实会话或执行真实缓存重建；物理删除和界面由用户验收。现有归档插件deleteSession未提供条件式blank删除参数，本插件在调用前逐项复查，跨进程或复查与实际删除间竞争未实测，不承诺事务式清理。缓存未知项需先重建后复查，大规模列表性能未实测。不提交Git或发布npm。测试过程回收的临时目录与npm日志需人工从Finder废纸篓的sboxbackup查找并拖回原位置。

### 2026-11-10 · 切换项目保留并交接草稿附件

**背景**：快捷输入项目切换按workspace／preset重新挂载菜单，旧effect取消及释放引用先于目标加载；官方输入壳卸载会回收所持附件，只有正文缓存被目标恢复，图片附件没有交接。

**决策**：去掉项目／模式React key，当前输入引用存入组件持久ref，与可取消的目标加载分开持有。交接顺序沿用官方工作区选择器：接收附件、重新绑定上传、移交非空结构化正文、移除原附件，成功后同步提交引用所有权并释放旧引用，避免返回promise前取消产生空档。拒绝或加载失败保留原引用供重试，连续切换只让最后目标接续；真正卸载才释放当前引用。无实时来源时不把其他项目缓存覆盖目标服务草稿，加载或失败期间禁止正文编辑和发送，项目选择仍可用。不新增运行时依赖或附件持久化字段。

**证据**：`test/native-composer.test.ts`新增4项交接测试，`test/composer-files.test.ts`以组件实际effect／cleanup验证快速A→B→C，先确认5项失败，再通过；原布局测试补充未绑定期间textarea禁用，先失败后修复。`npm run typecheck && npm test`通过147项；两次`npm run build`均662197字符，客户端SHA-256均`b49011579cf7d9c8320e0422c7d6fee7f1cb1577396f13df4b90dd6fddf3aa01`。覆盖上传中附件、引用／正文、目标已有草稿、拒绝／加载失败、取消、快速切换、旧引用释放时不再持有附件及卸载释放。`npm pack --json`白名单6项，版本与源文件逐字节一致、7类指定敏感模式0命中；包SHA-256为`6c79cb58f91464fe8593491321ec81348ce06f186fe68f81bb73f28b0cd6d45b`，旁置校验通过。官方CLI remove/add成功，desktop六项文件一致且bundle启用，旧主32922／宿主32954退出后open启动，新主54884／宿主54924存在；`git diff --check`通过。

**遗留**：回归使用模拟宿主服务，不证明在线图片上传的目标重绑定或真实桌面控件挂载；实际拖入／粘贴图片后切换项目由用户验收。本轮仅修复草稿附件交接，其他平台服务接入缺口不在本次范围。不提交Git或发布npm。测试过程回收的临时目录与npm日志需人工从Finder废纸篓的sboxbackup查找并拖回原位置。

### 2026-11-10 · 快捷输入文件拖入与图片粘贴接入宿主

**背景**：快捷输入保留textarea布局，已有菜单文件选择与提交服务，但未绑定文件拖入和剪贴板图片；原文件选择直接分配附件，绕过官方桌面路径引用处理与图片预检。

**决策**：三种导入统一委托官方composer bar注入的addFiles，不复制真实路径识别、相对路径格式及失败释放。当前会话projections读取imageLimits，导入时核对上传权限、提交阶段和引用生命周期；批次校验在分配附件之前完成。textarea仅在存在文件时接管粘贴，混合文字按选区插入且保留正文；卡片阻止文件默认导航并使用真源强调色内描边。订阅上传状态，提供单附件失败重试／移除，沿用上传中与失败的发送拒绝。不引入运行时依赖。

**证据**：`test/composer-files.test.ts`先确认新增校验、传输解析及React事件回调不存在而失败，接入后通过；覆盖目录身份与顺序、files回退、数量／单张／总大小限制、混合文字粘贴、普通文字放行、提交锁定、权限拒绝、官方入口委托、上传失败重试及卸载释放。`npm run typecheck && npm test`通过142项；两次`npm run build`均661071字符，客户端SHA-256均`a25e6825d5513a841aba4423b4ea32c9b7878a5cd2ca9942f33b6d802b6c96e2`。原型内联脚本语法通过，宽度媒体查询0、容器查询53，温暖作用域和拖入样式保留。`npm pack --json`仅6项，逐字节核对源文件与版本；私钥／npm token／AWS key／邮箱／指定内部域名／POSIX用户路径／Windows用户路径7类模式0命中。tgz SHA-256为`700e43930280718866c3ba29303308766af1f53a4ff0740580244071fce843f9`，旁置校验通过。应用自带CLI remove/add成功，desktop安装6项一致、bundle启用，旧主28879／宿主29026退出后open启动，新主32922／宿主32954存在。

**遗留**：回归通过组件真实事件回调和模拟宿主服务，未执行真实桌面拖入、剪贴板图片上传及模型调用；桌面交互由用户验收，不截图。依赖官方composer bar注入与当前会话投影契约，宿主升级时需复核。不提交Git或发布npm。测试过程回收的临时目录与npm日志需人工从Finder废纸篓的sboxbackup查找恢复。

### 2026-11-10 · 快捷项目与模型下拉向下限高滚动

**背景**：用户指出首页向上空间有限，要求项目与模型弹窗向下展开，并在选项很多时限高滚动。官方模型组件硬编码top方向，未提供可覆盖的方向prop。

**决策**：统一按钮下方8px展开，最多360px，按工作台和可见视口交集中的下方余高收缩、底边8px。项目设置官方Menu的bottom方向，并用唯一菜单类名关联；模型依赖官方触发器aria-controls关联portal，仅覆盖top和max-height。官方滚动层、搜索、模型与推理强度状态不复制；MutationObserver处理portal挂载、官方定位写入及页面切换，ResizeObserver和滚动／视口事件更新尺寸，卸载移除监听。原型同步方向与限高，样式只补模型包装层适配。

**证据**：`test/native-composer.test.ts` 新增几何回归先失败再通过，覆盖360px上限、余高缩减、无余高及面板顶部交集；`npm run typecheck && npm test && npm run build`通过138项测试。隔离 `/tmp/dsh-composer-selectors-verify.mjs` 的many=1使用33项目、32模型；项目按钮底134px、菜单顶142px、高360px，官方列表scrollHeight1122/clientHeight352，滚到末项scrollTop770后选中成功、页面scrollY0。模型同位置高360px，列表1110/323，滚到末项scrollTop787，搜索框top153px不动，选中extra-29后关闭。width=360&height=270&theme=warm&dark=1时两菜单top142px、高136px、底278px，面板底286px，模型列表1110/99；面板clientWidth/scrollWidth均360px。高推理强度选择成功。连续两次构建657329字符、客户端SHA-256一致；原型内联脚本语法、CSS括号配平、宽度媒体查询0、容器查询53与温暖作用域通过。`npm pack`六项白名单、版本、当前文件一致及指定敏感模式0命中通过，旁置SHA校验通过。官方CLI remove/add成功，desktop六项文件一致且bundle启用；准确停止旧主24172与宿主24204，确认退出后open启动，新主28879与宿主29026存在。隔离验证服务已停止；哈希见安装与发布。

**遗留**：隔离组件使用模拟会话状态，不验证真实模型调用；实际桌面界面由用户验收，无需截图。定位依赖官方项目菜单类名与模型aria-controls关联，未来宿主DOM契约变化需复核。不提交Git或发布npm。

### 2026-11-10 · 快捷输入项目与模型选择对齐官方

**背景**：用户要求项目下拉不显示路径，模型下拉沿用官方并允许控制推理强度。旧模型 Picker 仅保存提供商和模型，发送前再次配置模型会覆盖官方会话中的推理强度。

**决策**：项目复用官方 Menu 与文件夹图标，保留项目身份和归档／目录限制，仅展示名称。模型镜像官方插槽的组件、顶层 locale、children 及注入数据，portal 到原模型位置，与输入菜单共用 SessionProvider；通过目录的 current、routable、pending 控制发送。原生提交取消重新选择模型，保留工作树登记与失败草稿；备用非原生链路不变。模型紧凑样式写入原型真源，不增加运行时依赖。

**证据**：`test/native-composer.test.ts`、`test/client-entry.test.ts` 与 `test/home-render.test.ts` 的新增回归先失败再通过；`npm run typecheck && npm test && npm run build`通过137项测试。隔离服务 `/tmp/dsh-composer-selectors-verify.mjs` 加载应用内官方项目 Menu 和模型组件，确认项目列表无路径、归档禁用、项目可切换；推理强度中→高后模拟提交记录为 official-select high、native-submit high、open，无 configure-session-model，草稿清空。360px温暖深色面板无横向溢出，官方模型按钮50px。第二次构建655240字符且客户端SHA-256一致；原型内联脚本语法、CSS括号配平、宽度媒体查询0、容器查询53及温暖作用域通过。`npm pack`六项白名单与当前文件一致，版本0.3.1、指定敏感模式0命中、旁置SHA校验通过。应用自带CLI `plugin --profile desktop remove/add`成功，六项安装文件一致、bundle启用；旧主15799及宿主15831退出后重新启动，`ps -axo pid,ppid,command`确认主24172和宿主24204。首次open与旧进程退出重叠，进程核对发现未启动；确认旧进程已退出后再次open成功。验证服务已停止，哈希见安装与发布。

**遗留**：隔离测试使用模拟会话后端，不证明真实模型调用；官方菜单跟随宿主主题，支持的推理强度取决于模型。桌面界面由用户验收，无需截图。未提交Git、推送或发布npm。

### 2026-11-10 · 启动自动更新与显隐开关联动

**背景**：用户要求后台更新期间禁用设置中的显隐按钮，并在其下增加每次打开应用时检查和后台安装的自动更新开关。
**决策**：复用shell.overlay常驻控制器，向设置提供实时忙状态，任务不依赖弹窗是否打开；保存期间省略被禁用的显隐字段。自动更新默认关闭且下次启动生效，首个成功配置快照与控制器注册双向等待，仅启动一次，不覆盖手动批次；隐藏子设置保留偏好，入口显隐与更新策略独立。
**证据**：新增测试先复现缺失功能，再通过`npm run typecheck && npm test`（134项）。`npm run build`两次客户端SHA-256均为`7073a5d2ada8abc3cd177b782aac49a25b215dada14e74c02c721decc0c439f1`，原型脚本语法、CSS配平、52个容器断点与0个宽度媒体查询通过；`npm pack`六项白名单、版本和私钥／本机路径／邮箱／指定内部域名模式检查通过。包SHA-256为`f768efc6b1b88e23bfb81e8c09a6984671fbcaeba411a737c68fe694ad7933e7`，官方CLI安装后六项逐字节一致、profile bundles启用；`open -a "DeepSeek Harness"`重启为主15121／宿主15157。
**遗留**：自动更新请求通过隔离mock验证，未升级用户真实插件或开启其自动更新偏好；没有执行浏览器视觉回归。真实应用启动、网络失败提示及在线升级由用户验收；插件HMR重载会建立新客户端实例，该实例仍依据当时保存的启动偏好检查一次。

### 2026-11-10 · 更新卡片长来源省略与分组互斥

**背景**：截图显示长包名来源换行使卡片高度不同；用户要求打开一个分组时关闭其余分组。

**决策**：来源dd设置flex收缩、单行省略，title保留完整安装来源；grid同一行stretch对齐。正式组件用单个分组ID替代数组，点击当前组可收起全部；原型同步互斥切换，后台更新结束保留用户当前选择，不强制再展开更新组。没有更改更新任务或业务合同。

**证据**：`npm run typecheck && npm test && npm run build`通过128项，两次客户端SHA-256均为`7163e5b4e5642a2e118b2e160e42e03e2392cbb60f145da27847c63806c4a687`。临时`/tmp/dsh-plugin-update-verify.mjs`使用实际PluginUpdate及官方宿主组件，547px宽的长来源样本卡高100px、来源高18px、scrollWidth大于clientWidth且nowrap／ellipsis／完整title生效；点击最新和跳过后只有目标组aria-expanded为true。包六项白名单、文件一致、版本及指定敏感模式检查通过；CLI安装文件逐字节一致、bundle启用，主11543与宿主11575已启动。

**遗留**：隔离浏览器后续高度被压至313px时组标题点击被裁剪，此高度下的完整交互未验证；桌面三列和逐主题效果由用户验收，未升级真实其他插件。安装CLI修复desktop既有锁文件缺项，将billion-context从0.1.212对齐package.json已声明0.1.213；未手改该依赖声明。

### 2026-11-09 · 插件更新分组独立滚动与后台进度

**背景**：用户要求卡片列数随宽度变化、各分组独立滚动并降低弹窗高度；更新中可关闭和重进查看进度，诊断截图中的摘要行移除。

**决策**：原型与正式更新组件同步860×620px紧凑布局，grid按230px最小卡宽自动分列。展开分组均分剩余高度，只滚动组内列表；默认展开更新组。任务阶段与弹窗显隐分开，关闭不dispose控制器，重开不发新检查，整个批次仍串行。统一说明在固定底栏，错误、恢复输出及重启结果留在卡片。诊断只删检查摘要和时间，不改检测／修复或空状态。

**证据**：`test/plugin-update.test.ts`新增关闭重开保留步骤、关闭后完成第二项及结果、不重复检查和安装断言；`test/diagnostic-panel.test.ts`验证摘要移除但分类数、错误与空状态仍在。`npm run typecheck && npm test && npm run build`通过128项，两次构建客户端SHA-256均为`0badf22549ae8815e810fe73c76773afbaaa5316ee422882175ab3ad77f4c726`。原型脚本语法与CSS括号配平通过；本轮包六项白名单及文件一致性、版本、指定凭据／路径／域名模式扫描通过。官方CLI卸载重装，desktop六项文件与包一致、bundles包含dsh-workbase；主10167与宿主10198已重启。

**遗留**：后台批次只在当前插件实例存活期间保持，重启宿主、卸载或更新工作台自身会结束实例；客户端不跨实例恢复。未实际升级其他插件，未浏览器运行或截图，真实分组滚动与逐主题视觉由用户验收。

### 2026-11-09 · 诊断弹窗移除重复状态卡

**背景**：诊断分类导航已显示三类及异常数量，顶部三张正常状态卡重复占据内容空间，用户确认移除并改为检查摘要。

**决策**：保留说明下方横线，后接一行状态／异常数／最近检查时间；异常详情继续按类型展示。只为诊断分类增加居中主状态和辅助说明，普通统计空状态保持原样。失败、能力缺失及检查项缺失必须显示原因，不把零异常当作全部正常；修复和检测合同保持原有实现。

**证据**：`npm run typecheck && npm test && npm run build`通过127项测试；`test/diagnostic-panel.test.ts`覆盖正常、缺失检查、读取失败与能力缺失。原型内联脚本经`vm.Script`语法检查；生成CSS括号1488对、宽度型media为0、workbase容器查询52处且温暖主题保留。两次构建客户端SHA-256相同，官方CLI卸载重装后包内六项文件与安装目录逐字节一致、profile bundle启用。

**遗留**：没有运行浏览器或截图，桌面实际布局、逐主题及重新检查操作由用户验收；本轮没有操作真实缓存重建或孤儿清理。

### 2026-11-09 · 插件更新分组卡片的独立原型

**背景**：用户指定原型技能，希望增大更新弹窗并固定高度，按可更新／已是最新分组，默认折叠已是最新，卡片参考官方版本对照且说明只显示一次。

**决策**：独立离线预览位于docs/ui/plugin-update-preview，不替换正式视觉真源或桌面实现；860×740px弹窗按可用视口收缩。用户两次反馈卡片偏大后改为三列，面板760px以下双列、520px以下单列；内边距8px、版本区28px、卡片间距8px。字号对齐正式插件：名称14px、版本13px、来源及状态12px。头部与底栏固定，正文独立滚动；本地来源单独折叠为「跳过更新」，不冒充最新。说明统一放底栏，更新结果仍留在对应卡片。

**证据**：入口index.html相对引用styles.css、mock.js、api.js及view.js；数据与模拟异步服务集中管理，无网络调用，包含可更新／全部最新／部分失败三个场景。源码已静态核对资源、图标引用、事件绑定、关闭与重开、折叠状态及响应式规则；git diff --check通过。

**遗留**：遵循本轮指定prototype-craft技能仅做静态审阅，未浏览器运行、未安装到桌面；所有版本和更新结果为模拟数据。正式组件继续使用此前已安装实现。

### 2026-11-09 · 收敛用户插件更新范围与诊断类型分组

**背景**：用户发现更新列表含内部插件，要求参考官方确认信息；同时指出目录、缓存及孤儿诊断不应继续按项目分组。

**决策**：使用官方库存的安装归属字段过滤，不凭包名前缀或可更新标记猜测；本地来源保留跳过状态。确认页复用原生组件和有效主题令牌，逐项显示版本、来源、短暂停止和失败恢复说明，修正默认源null被误拒绝。诊断保留类型导航与现有记录操作，不改变检测或修复合同，搜索具体记录并保留项目／路径／会话信息，零异常类型仍显示真实检查状态。

**证据**：新增来源隔离、默认源null及诊断类别断言先失败，修复后`npm run typecheck && npm test && npm run build`通过126项0失败。两次构建646456字符且SHA-256一致，哈希见当前状态；原型脚本通过node:vm语法检查。隔离浏览器用实际官方组件检查三项用户插件、零内部／官方目录项，默认源与国内镜像、新旧版本及恢复说明；模拟更新保留重启与旧版恢复结果。诊断缓存分类包含两个不同项目；搜索session-two只余对应一条，零孤儿分类显示能力不可用，480px面板上下布局且无横向溢出。最终深色版本模块背景rgb(53,54,56)、版本16px、弹窗无横向溢出。六项tarball文件与工作区／desktop安装文件均逐字节一致，指定敏感模式零命中，profile bundle启用。

**遗留**：没有执行真实第三方插件批量升级或物理会话清理。隔离环境没有加载宿主图标sprite，版本箭头的图形以真实宿主验收为准；生产仍使用官方IconChevronRightOutlineRegular。诊断上层标题保留用户此前指定的「项目诊断」，分组维度已改为异常类型。

### 2026-11-09 · 修复批量更新的远程子服务注入

**背景**：真实桌面点击一键更新时出现 `cannot get property "remote.pluginManager" without inject`；此前隔离浏览器没有模拟Cordis子服务注入权限，未发现接线缺失。

**决策**：按官方插件页的依赖声明，在客户端入口保留remote并显式增加remote.pluginManager，不改变更新规则。入口回归测试模拟子服务权限边界，通过实际shell.overlay控制器检查，并验证卸载取消进度订阅。

**证据**：`npx tsx --test --test-name-pattern='更新入口声明远程子服务注入' test/client-entry.test.ts`在修复前复现同一报错；修复后`npm run typecheck && npm test && npm run build`通过124项0失败。连续两次构建客户端SHA-256均为`abebf4be05a3eeb79f682b358a7f3e99506da4299847d8bcabf17621e449f13d`；新包SHA-256为`25e1b49b6707c37da9f04068de3870597a78d05756d9fcd84811ce7600faa6a3`。六项白名单文件与源码产物、desktop安装文件均逐字节一致，指定私钥、本机路径及内部域名模式零命中；官方CLI完成同版本0.3.1卸载重装，profile的dsh.profile.bundles仍启用工作台。

**遗留**：没有执行真实第三方插件升级；真实检查与更新结果由用户验收。本地tarball不支持在线更新的提示仍符合官方规则。

### 2026-11-09 · 插件页批量更新与组件开关

**背景**：用户要求在官方插件页刷新按钮左侧增加一键更新，复用官方更新弹窗，呈现全部插件的检查、更新和完成状态，并在其他组件中控制显示。

**决策**：复用官方pluginManager.listBundles／listVersions／updateBundle及plugin-manager/update-state事件，保留来源、启用状态及宿主回滚逻辑。无工具栏插槽，采用独立shell.overlay及portal挂载，不替换官方面板。新增pluginUpdateVisible默认true，增量命令不补默认，旧设置请求保留选择。正式版本筛选与官方一致；串行更新，自身最后，单项业务失败继续，传输丢失停止以避免结果未知时继续修改。原生Modal增加批量正文滚动约束。

**证据**：`npm run typecheck && npm test && npm run build`通过123项0失败；最终连续两次构建642602字符且SHA-256一致，哈希见上文。包六项白名单与工作区逐字节一致，指定私钥、本机路径及内部域名模式0命中。隔离浏览器使用桌面实际前端共享组件和原生主题，验证刷新左侧位置、checking→confirm→updating→done、部分失败恢复与输出展开；设置保存false时按钮和锚点均0。深色413×241窗口弹窗360×193、正文31px可滚动且scrollHeight369px，底栏位于视口内、无横向溢出，背景rgb(44,44,46)、文字rgb(249,250,251)。官方CLI remove/add成功，六项desktop文件与包一致，package.json的dsh.profile.bundles含工作台，已正常退出旧主进程并重启。

**遗留**：浏览器更新使用模拟结果，没有执行真实第三方插件批量升级；真实桌面挂载、逐插件更新及逐主题效果由用户验证。HMR更新工作台自身可能卸载其结果组件，当前本地tarball来源通常不可在线更新且会跳过。构建期间另一次构建曾改变客户端产物，已重新完成检查、两次一致构建、打包及内容核对。

### 2026-11-09 · 诊断检查按钮移至标题右侧

**背景**：用户要求将状态卡下的重新检测按钮移到项目诊断标题右侧，并优化按钮文案。

**决策**：诊断组件管理自己的标题与说明，让按钮沿用原有检查锁与卸载取消逻辑；同一标题行用flex靠右排布，按钮14px文字和刷新图标，文案统一为重新检查／检查中。修复期间沿用处理中，空修复操作栏不占位。实际组件、视觉真源、PRD及UI规范同步。

**证据**：`npm run typecheck`、`npm test`（123项）及`npm run build`通过；诊断渲染回归核对按钮在标题行中。原型脚本语法通过、生成CSS配平，宽度媒体查询0、容器查询53、温暖主题保留。`npm pack`六项与当前文件逐字节一致，旁置SHA校验通过，指定本机路径／私钥／令牌／内部域名模式无命中。官方CLI remove/add成功，desktop六项安装文件与最新包一致，profile bundle启用。正常退出后`open -a`重启，`ps`确认主进程536与宿主578。

**遗留**：未执行真实会话修复或清理，未截图或逐主题视觉验收；由用户查看桌面界面效果。

### 2026-11-09 · 安装最新诊断与统计标题桌面包

**背景**：此前桌面管理被自动审批拦截，用户本次明确授权「安装更新」。

**决策**：使用应用自带CLI更新desktop。同版本直接add返回Already up to date但文件不一致，因此remove后重新add，并逐项核对最新包；通过osascript正常退出再open重新启动。

**证据**：`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256`通过；官方CLI `plugin --profile desktop remove dsh-workbase`及`add`成功，`list --depth 0`显示0.3.1。使用`tar -xOzf`与desktop安装目录逐字节比较，LICENSE、lib/client.js、dist/index.js、package.json、README.md、cordis.patch.yml六项一致；profile的dsh.profile.bundles包含dsh-workbase。`ps -axo pid,ppid,command`确认新主98460及其宿主98504。

**遗留**：未执行真实缓存重建或孤儿清理；未截图、未检查实际组件挂载或逐主题视觉，界面效果由用户验收。未提交、推送或发布npm。

### 2026-11-09 · 统一统计弹窗内容标题

**背景**：统计内容区标题与用户要求的四个分类名称不一致。

**决策**：仅统一内容标题为运行中／近期会话／项目待办／项目诊断，侧栏名称和统计口径不改；原型预览选择项同步。检查期间补齐新插件更新模块的请求ID返回类型，并将缺失的上箭头导出替换为SDK提供的上向chevron以恢复构建门禁。

**证据**：`src/client/Home.tsx`的stats-page-heading及`docs/ui/ui-directions.html`的statsPanel同步。`npm run typecheck`、`npm test`（122项）、`npm run build`通过，`npm pack`生成六项白名单包，`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256`通过。本次tgz为 `9022c0defcfb7c339607d825c06ef5436a94f080a1618d3240adf80032a653cc`。

**遗留**：当时desktop插件管理被自动审批拦截；用户随后明确授权后已安装并重启，见上方安装记录。未新增浏览器或真实桌面视觉验收。

### 2026-11-09 · 参考归档管理补充缓存与孤儿子代理诊断

**背景**：旧诊断仅依据工作区status显示目录不可用，无法识别会话列表缓存异常或外部删除母会话后的残留子代理。

**决策**：检测独立接入宿主头部／缓存，修复委托归档管理的安全接口，避免复制日志重建与物理删除实现；保留原项目分组，并为未登记路径建立分组。物理探测失败不单靠stat判缺失，缺失能力不显示全部正常；项目归档保持只读。大小使用头部快照的日志字节数，避免将单日志大小宣称为完整磁盘占用。

**证据**：`npm run typecheck && npm test && npm run build`通过118项；两次构建 `shasum -a 256 lib/client.js dist/index.js`一致，客户端 `5bd66cd2c30a93c9c1a267dd69be77238bf377315dbaa1ff144f5448d42c0388`。`test/diagnostics.test.ts`覆盖权限、冷会话筛选、坏头部目录和物理探测失败；`test/diagnostic-panel.test.ts`覆盖分批反馈、关闭中断及长中文见证按字节拆批。当前测试不是真实宿主清理证据。

**遗留**：代码验证与打包后，desktop列表只读查询仍被自动审批拒绝（认定本次未明确授权宿主插件管理），因此尚未执行安装或重启；等待用户本次明确授权。安装包六项白名单与版本核对通过，本次扫描规则未命中本机路径、令牌、私钥、邮箱或内部域名；tgz SHA-256为 `fee20f77af11a97479c51e613cc6897f2e33c4d49b5fd7ba8eab907757af5c3e`。真实缓存重建／不可撤销清理及逐主题界面需用户验收。未增加完整日志损坏、网络、模型或Git诊断，未发布或提交Git变更。

### 2026-11-09 · 统计搜索聚焦样式对齐其他搜索框

**背景**：用户要求选中统计搜索框时的样式与其他搜索框一致，原先采用主色边框及有间隔的描边，内部输入又会受到通用聚焦外圈规则影响。

**决策**：真源外容器focus-within使用普通搜索框同一focus-tone中性细边框和12%透明度2px阴影外圈，取消outline；统计内层search输入聚焦取消阴影和outline，避免双层反馈。保持36px高度、单行布局和原筛选逻辑。

**证据**：`npm run typecheck && npm test && npm run build`通过104项0失败；连续两次构建615106字符、客户端SHA-256一致，见安装与发布。隔离真实Home通过真实输入聚焦确认：浅色600px边框rgb(119,132,147)等于focus-tone #778493，温暖深色360px边框rgb(152,166,180)等于#98a6b4；外层boxShadow均为同色0.12透明度2px，outline为0px，内层阴影none。温暖深色Tab离开至全部项目后阴影none、边框恢复rgb(68,67,59)；路径two搜索3条记录，高度保持36px。生成CSS配平、宽度媒体查询0、容器查询52、温暖作用域及原型语法通过；包六项白名单与当前文件一致、指定敏感模式0命中和旁置SHA校验通过。官方CLI remove/add完成，desktop六项一致、bundle启用；旧主91878重启为93392，宿主93430存在。

**遗留**：聚焦验证使用隔离真实组件与模拟数据，真实宿主效果由用户验收；未截图、未提交Git、推送或发布npm。

### 2026-11-09 · 统计搜索恢复单行并将横线移至说明下方

**背景**：用户纠正分类标题并非要改为二级菜单，横线应在说明文字下方；搜索框的图标和文字还受弹窗通用label纵向规则影响。

**决策**：去掉标题span及主色强调线，普通16px标题后保留说明，说明下留16px内边距并显示1px主题边界横线。通用表单label规则排除stats-group-search，由真源统一36px高度、8px圆角、10px左右内边距、15px图标与14px输入文字，明确横向排列；不增加!important或改变搜索逻辑。

**证据**：`npm run typecheck && npm test && npm run build`通过104项0失败，两次构建614988字符、客户端SHA-256一致，见安装与发布。隔离真实Home在900px面板确认标题横线0px且无子节点、说明横线1px，搜索高36px，图标15px与输入20px在同一水平中心；路径two搜索返回p1及3条记录。360px温暖深色搜索高36px、flexDirection为row、图文中心差0，搜索clientWidth与scrollWidth均305px，说明横线1px。原型脚本语法、生成CSS配平、宽度媒体查询0、容器查询52及温暖作用域通过；包六项白名单与当前文件一致、指定敏感模式0命中、旁置SHA校验通过。官方CLI remove/add完成，desktop六项文件一致、bundle启用；旧主91035退出后重启为91878，宿主91914存在。

**遗留**：隔离浏览器验证只覆盖组件、模拟数据及计算样式；真实桌面效果与逐主题外观由用户验收。未截图、未提交Git、推送或发布npm。

### 2026-11-09 · 精简统计分组布局与标题层次

**背景**：用户要求去掉分组和内容间竖线、分组路径及内容区重复标题，并让会话等分类标题下横线与设置二级菜单一致。

**决策**：真源移除分组右边框，分组按钮仅显示名称及数量、路径仍用于搜索和悬停提示。删除真实组件与原型的分组结果标题，以及仅为该标题服务的单位属性和样式；保留记录标题、辅助信息及点击回调。四分类标题共用1px主题边界横线和文字宽度2px主色强调线，保持窄屏上下布局。

**证据**：`npm run typecheck`及最终`npm test`通过104项0失败；最终连续两次`npm run build`均614936字符、客户端SHA-256相同，见安装与发布。生成CSS配平、宽度媒体查询0、容器查询52、温暖作用域保留，原型脚本语法通过。隔离真实Home在900px面板测得分组borderRightWidth为0px、分类标题横线1px、强调线2px，分组路径及右侧header节点均0，右侧首元素为真实记录；第二同名项目切换及two路径搜索均得到3条记录。360px温暖深色分组和内容clientWidth与scrollWidth均307px，上下排列且无横向溢出。包六项白名单、当前文件一致、指定敏感模式0命中及旁置校验通过；官方CLI remove/add成功，desktop六项一致且bundle启用；当前主90901退出后重启为91035，宿主91065存在。

**遗留**：浏览器验证为隔离模拟数据的组件和计算样式，真实桌面外观及逐主题效果由用户验收；未截图、未提交Git、推送或发布npm。

### 2026-11-09 · 扩大会话预览阅读宽度

**背景**：用户认为620px居中预览在会话内容较多时过于拥挤，确认采用800px宽度、面板内收缩、固定头尾和正文独立滚动方案。

**决策**：只修改视觉真源`docs/ui/ui-directions.html`的会话预览变体，将宽度改为800px，弹窗与正文补充`min-width:0`。沿用现有24px遮罩留白、85%最大高度、正文14px字号及固定头尾结构，短内容不设固定高度；生成样式通过构建同步。

**证据**：`npm run typecheck && npm test && npm run build`通过，104项测试0失败；第二次构建客户端SHA-256仍为`06aa88e36ea0a6bb0396f4289abafe248b465032c7c8db03f161d463ac04d517`。生成CSS括号1465对、宽度媒体查询0、容器查询52、温暖主题作用域保留。`npm pack`包含6项白名单文件，包SHA-256为`15d1cd9f9dd758f1bb489e093b1fae98a365b7f780799bc423b018b3743b3f53`且旁置校验通过；官方CLI remove/add成功，desktop六项安装文件逐字节一致，bundle启用，已执行桌面重启。

**遗留**：本轮未执行浏览器视觉回归；真实长短会话、窄面板和逐主题外观由用户在更新后的桌面端验收。

### 2026-11-09 · 统计各分类增加页内项目分组

**背景**：用户希望统计卡各一级菜单按截图中的搜索和分组导航组织内容，方便按项目查看记录。

**决策**：保留运行中／会话／待办／诊断四分类，增加共用StatsProjectPanel，按projectId分组并用路径区分同名项目；搜索项目名和完整路径，默认全部项目，导航展示记录数量。诊断只包含异常目录项目，不改变统计口径及原记录回调。宽面板左右滚动，650px以下上下排列，以主题令牌统一明暗颜色。

**证据**：`test/stats-project-panel.test.ts`验证同名身份、保序、初始导航及数量、空诊断，先失败后通过；`npm run typecheck && npm test && npm run build`通过104项0失败。两次客户端构建615719字符且SHA-256相同；生成CSS括号配平、容器查询52、宽度媒体查询0、温暖作用域保留，原型脚本语法通过。隔离真实Home在三项目数据中核对运行3、会话9、待办6、诊断2；选择第二个同名项目仅3条会话，路径two搜索仅p1，无匹配0条、清空恢复9条，点击会话回调s1-0，诊断回调p1并关闭；待办点击触发模拟保存后关闭。900px面板分组180px／记录356px，360px温暖深色分组及内容均307px且scrollWidth等于clientWidth，上下排列。`npm pack`六项白名单与当前文件一致、指定敏感模式0命中、旁置校验通过。官方CLI remove/add成功，desktop六项一致、bundle启用；旧主83180重启为84553，宿主84587存在，包哈希见安装与发布。

**遗留**：浏览器使用隔离模拟数据及服务，仅证明组件交互和几何布局；真实待办定位、宿主加载及逐主题外观由用户验收。未截图、未提交Git、推送或发布npm。

### 2026-11-09 · 侧栏位置统一顺序和倒序前三项

**背景**：用户要求排序下拉文案统一，使用顺序1／2／3及倒序1／2／3，替换此前前五项与末尾两项。

**决策**：正式设置与原型均使用「顺序第 N 个／倒序第 N 个」，保存正负1–3；倒序索引以入口数量加负序位计算，支持第三项并保持动态更新。旧正数4–9兼容为3；入口数量不足时顺序放在末尾、倒序放在最前，保留宿主同order的稳定排序边界。

**证据**：`test/full-state.test.ts`与`test/client-entry.test.ts`更新用例先失败后通过，验证-3解析、旧4–9迁移、倒数第三随新增／卸载变化，以及不足三项时的处理。`npm run typecheck && npm test && npm run build`通过，102项0失败；两次客户端构建609755字符、SHA-256一致，见安装与发布。原型脚本语法通过；包六项白名单、当前文件一致、指定敏感模式0命中与旁置SHA-256通过。官方CLI remove/add成功，六项desktop文件一致、bundle启用；旧主82000退出后重启，新主83180和宿主83210存在。

**遗留**：未执行浏览器或真实桌面视觉回归，实际排序与菜单外观由用户验收；未提交Git、推送或发布npm。

### 2026-11-09 · 诊断卡统一数字与状态信息层级

**背景**：用户截图中的诊断卡主值为绿色「目录正常」，其余三卡是正文色大号数字；原型还分别用20／18px规则缩小诊断主值，导致同排卡片层级不一致。

**决策**：主值改为实际不可用目录数量，正常时为0，使用共用26px数字、字重和正文颜色；将状态移到辅助行，正常／异常图标保留主题语义色。删除真源中所有诊断专属数值字号和颜色覆盖，原型与真实Home同步，不改弹窗及点击行为。

**证据**：`test/home-render.test.ts`新增正常0／异常2及状态说明用例，先失败后通过。`npm run typecheck && npm test && npm run build`通过，102项0失败；两次构建609840字符，客户端SHA-256相同，见安装与发布。原型脚本语法与生成CSS配平通过，容器查询50、宽度媒体查询0、诊断专属数值覆盖0、温暖主题保留。`npm pack`六项白名单、当前文件逐字节一致、指定敏感模式0命中和旁置SHA-256通过。官方CLI remove/add成功，六项desktop文件一致、bundle启用；旧主81040退出后重启，新主82000与宿主82035存在。

**遗留**：未执行浏览器或真实桌面视觉回归，最终外观由用户验收；测试仅证明数字、说明和状态输出，不能代替视觉验收。未提交、推送或发布npm。

### 2026-11-09 · 统一选择器宽度并简化侧栏位置

**背景**：用户反馈设置下拉仍过宽，并要求侧栏位置只保留前五项和末尾两项。旧Picker无论控件宽度均使用360px，项目切换另用400px；侧栏直接以序位作order，不能真正表示倒数位置。

**决策**：选择器共用`pickerWidth`，无说明选项跟随控件并限制140–360px，带说明统一360px；保留此前弹窗交集定位。侧栏七项以-1／-2表达末尾位置，旧6–9兼容为5；使用官方`entriesOfSlot`和`subscribe`动态计算相邻order，自身注册通知加重入保护。没有能力的旧宿主保留数值排序降级，不改其他插件入口；同order仍遵循宿主稳定排序。

**证据**：`test/ui-format.test.ts`、`test/full-state.test.ts`和`test/client-entry.test.ts`新增用例先失败后通过，覆盖宽度、旧值解析、动态入口增减、空列表、不足五项、卸载订阅和自身通知。`npm run typecheck && npm test && npm run build`通过，101项0失败；两次构建610128字符，客户端SHA-256见安装与发布。原型脚本语法通过，生成CSS括号配平、容器查询50、宽度型媒体查询0、温暖主题保留。隔离真实Settings：600px面板菜单／控件140px，菜单388–528px、弹窗右界578px，七项齐全，选倒数第二个后保存navigation.sidebarPosition=-2；360px温暖深色面板的统计菜单／控件271px，菜单45–316px、弹窗26–350px。`npm pack`6项白名单、当前文件逐字节一致、指定敏感模式0命中及旁置SHA-256通过；官方CLI remove/add成功，六项desktop文件一致、bundle启用，旧主78382退出后重启，新主81040及宿主81072存在。

**遗留**：隔离环境保存使用模拟服务，真实宿主菜单外观与侧栏排序由用户验收；未逐主题执行完整视觉回归。未提交Git、推送或发布npm。

### 2026-11-09 · 修复设置下拉菜单越过弹窗边界

**背景**：用户截图显示最近会话样式下拉菜单越过设置弹窗右侧。之前定位只取工作台矩形，设置弹窗宽度为工作台90%，顶层Popover又不受弹窗overflow裁剪。

**决策**：在共用`positionPopup`中取dialog、工作台与视口的可见交集，保留8px留白，限制菜单宽度及最大滚动高度；Menu和Picker同时观察dialog尺寸变化。不改变已确认的弹窗外框或菜单配色。

**证据**：`test/ui-format.test.ts`新增右侧／底部及小弹窗限制用例先失败后通过。`npm run typecheck && npm test && npm run build`通过，98项0失败。隔离实际Settings在600px面板、540px弹窗下，弹窗左右38／578px、菜单左右210／570px，360px宽菜单完整位于弹窗内且右侧留8px；点击「按钮」后值更新且菜单关闭。300px面板的额外检查因点击滚动后菜单关闭未完成测量，不作为窄面板浏览器通过证据，窄弹窗限制由回归用例验证。两次客户端构建609278字符、SHA-256 `ed45a885ef707d89831e8ce12258ccc188142464b2646d8dca83af5ed0389514`一致；安装包SHA-256 `7b79f910c75da03591f484bb7f0d888ea38db3a641471973f9a7f61b27b701d5`，六项白名单与当前文件一致、指定敏感模式0命中。官方CLI remove/add成功，六项安装文件一致、bundle启用，停止旧主77398后重启，新主78382存在。

**遗留**：真实桌面菜单布局由用户验证；隔离环境未进行全部设置下拉或逐主题视觉验收。未提交Git、推送或发布npm。

### 2026-11-09 · 最新设置原型同步正式组件与全局待办管理

**背景**：用户确认上一轮仅修改UI原型，要求对照当前原型在正式项目开发；此前已授权检查后自动更新本地桌面插件。

**决策**：以`docs/ui/ui-directions.html`现有五分类、子分类、提示位置及字号为准，正式Settings保持分类草稿并统一提交。原型关闭Agent管理文案为「仅可查询」，因此全局关闭限制全部写入而保留读取；新增删除工具，不把删除塞入更新参数。保留旧逐项目状态限制至首次保存全局配置，再统一为全局选择；归档只读与当前项目归属继续校验。统计开启临时显示按钮，持久化保留选择以支持关闭恢复。适配窄面板五项导航为自适应分列，避免沿用固定四列挤压六字菜单。

**证据**：`test/settings-render.test.ts`、`test/full-state.test.ts`与`test/tools.test.ts`新增行为先失败后通过；最终`npm run typecheck && npm test && npm run build`通过，96项0失败，含全局保存失败回滚、新项目禁写、用户操作不受限及Agent删除保留用户撤销缓存。两次构建608869字符、客户端SHA-256一致（见安装与发布）。CSS括号1434对、容器查询50、宽度型媒体查询0、温暖主题及调色盘／组件图标保留。隔离真实Settings组件：360px名称和位置控件同为273px且上下排列，菜单14px、设置标题14px、说明12px、弹窗20px；统计开关使最近样式按钮禁用后恢复卡片，跨分类保存含首页、入口名称、启动开关、根目录和全局权限。最终温暖深色360px菜单三列且无横向溢出，紫晶深色1000px两控件180px并排、分区标题16px、提示位于主题卡上方。`npm pack`6项白名单、当前文件逐字节一致、指定私钥／本机路径／邮箱／内部域名模式0命中，旁置校验通过。官方CLI remove/add成功，desktop六项文件一致、bundle仍启用，旧主64594退出后通过`open -a`重启；新主77398及宿主77441存在，CLI list为0.3.1。

**遗留**：隔离环境模拟目录选择与保存，未进行真实宿主逐主题视觉、真实Agent工具调用或模型发送验收；桌面效果交由用户验证。旧逻辑已覆盖的卡片选择无法恢复推断；项目专属配置与其他组件按原型保留空状态。未提交Git、推送或发布npm。

### 2026-11-09 · 项目路径提示简化

**背景**：用户认为添加项目提示使用「文件夹」且下方解释过长，要求改为项目表述并缩短。

**决策**：字段统一「项目路径」，提示为「输入或粘贴项目路径」，下方仅「也可点击右侧图标选择项目。」；共用目录输入接受独立占位文案，默认根目录保留目录含义。同步原型和按钮提示，路径输入及选择行为不变。

**证据**：`npm run typecheck && npm test && npm run build` 通过，91项0失败；客户端594441字符。原型内联脚本语法通过，`npm pack` 白名单6项与当前文件一致，指定敏感模式0命中；旁置校验通过。官方CLI remove/add成功，6项安装文件一致、bundle启用；旧主63051退出后重启，新主64594及宿主64624存在，本轮哈希见当前状态。

**遗留**：本轮仅调整文案，未重复浏览器交互或逐主题视觉验收，桌面效果由用户验证。

### 2026-11-09 · 设置样式名称与项目路径输入

**背景**：最近会话已按宽度动态显示，但设置仍标固定数量；目录输入框的点击事件打开宿主选择器，打断手动路径输入，与提示文案不符。

**决策**：样式选项只显示「卡片」与「按钮」；将项目模式标签统一为「打开已有项目」，同步注册失败后的重试提示。共用目录输入移除点击选目录，保留文件夹按钮和 Alt + ↓，使用文字光标与明确的输入／粘贴提示；原型同步相同行为，不修改项目提交合同。

**证据**：Chrome 隔离实际 AddProject 组件，修改前点击路径输入触发一次选择器并改为模拟目录；修改后点击不触发选择器，手输 `/manual/project` 提交正确，文件夹选择回填、取消保留 `/keep/path`、Alt + ↓ 与新项目提交均通过。Settings 在无滚动干扰的隔离组件环境中选项仅「卡片」「按钮」，切换成功；原先带固定高度弹窗的测试夹具因滚动关闭菜单未完成切换，不能作为宿主故障证据。`npm run typecheck && npm test && npm run build` 通过，91项0失败，连续两次构建客户端594616字符，SHA-256一致。原型脚本语法、生成CSS配平、宽度型媒体查询0、容器查询47与温暖主题保留通过；`npm pack` 6项白名单、当前文件一致及指定敏感模式0命中，旁置校验通过。官方CLI remove/add成功，6项安装文件一致、bundle启用；旧主61747退出后重启，新主63051与宿主63087存在，list为0.3.1；哈希见安装与发布。

**遗留**：目录选择及保存使用模拟服务，未操作真实文件夹；未执行真实宿主逐主题视觉回归，桌面效果由用户验收。

### 2026-11-09 · 添加菜单空间与最近会话宽度适配

**背景**：顶部输入卡的官方添加菜单只计算上方空间，造成菜单压成窄条；最近会话按钮固定三条，不随面板宽度变化。

**决策**：保留原输入卡、左右操作行和分支条，将官方菜单放入输入卡内的独立顶层浮层，按面板空间定位；最近会话测量候选按钮宽度，只显示能完整容纳的最新连续前缀，区域两侧保留 `clamp(24px,5%,48px)` 空白。隐藏候选保留测量尺寸并退出键盘导航。

**证据**：`test/home-render.test.ts` 覆盖动态计数，`test/ui-format.test.ts` 覆盖上下展开定位。Chrome 隔离加载实际 Home 与 ComposerMenu、模拟宿主菜单服务，1200／800／500／340px 面板分别显示 7／4／4／2 个测试按钮，再拉宽恢复7个；均单行、无半截且两侧留白。模拟官方20px最大高度的菜单实际展开至320px，顶部176px、底部496px，Esc关闭，无页面错误。`npm run typecheck && npm test && npm run build` 通过，91项0失败；连续构建客户端594613字符、哈希一致。原型内联脚本语法通过，生成CSS括号1376对、宽度型媒体查询0、容器查询47、温暖主题保留。`npm pack` 白名单6项、当前文件逐字节一致、指定私钥／本机路径／邮箱／内部域名扫描0命中；旁置校验通过。官方CLI remove/add成功，6项安装文件一致且bundle启用，旧主57474停止后 `open -a` 重启，新主61747及宿主61855存在，list为0.3.1；本轮哈希见安装与发布。

**遗留**：浏览器检查使用模拟宿主服务，未进行真实附件上传、引用或模型调用；未截图，真实菜单内容与各主题效果由用户验收。

### 2026-11-09 · 快捷输入恢复原布局，仅对齐官方弹窗功能

**背景**：用户明确要求添加和模式弹窗功能对齐官方，上一轮整块嵌入官方会话工厂扩大了修改范围，改变了输入区和按钮布局。

**决策**：恢复原 Composer 的圆角卡、textarea、左侧添加／项目／模式、右侧模型／发送和下方 BranchBar。单独委托官方 slash-menu 的组件与注入参数，不复制命令清单，也不伪造主视图引用；由官方输入服务完成命令认领、引用序列化和附件上传。结构化草稿按文本差异移动未修改引用，编辑穿过引用时才解除身份。发送前经 owner RPC 校验项目归属、目录可用性并选择模型；模式弹窗沿用官方内置中文名及说明，保留自定义文案并过滤不可用项。

**证据**：`test/native-composer.test.ts` 核对原 textarea 和左右按钮顺序、引用差异编辑、模式元数据、预设会话复用、草稿恢复及取消释放；`test/session-delete.test.ts` 补模型选择的 owner、跨项目和失效目录保护。`npm run typecheck && npm test` 通过，89项0失败；连续两次 `npm run build` 客户端591894字符，SHA-256均为 `107437ec422b9c4d3849ddda89751df2ccb245b1e56e0108a5b2e5be46620026`。生成CSS括号配平、容器查询47、宽度型媒体查询0、温暖主题保留。`npm pack`白名单6项、当前文件一致与指定敏感模式0命中；包SHA-256 `0b63eee0e5066c01bac1f1eda44f250ef930ef02c3cd0f2a90439e1c09341b64`，旁置校验通过。官方CLI remove/add成功，6项安装文件逐字节一致、profile bundles保持启用；旧主进程55405退出后重启，新主进程57474与运行时57511存在，list确认为0.3.1。

**遗留**：本轮未截图或执行真实模型、附件上传、引用、命令与模式切换的桌面交互验收，实际效果由用户验证。附件浏览器对象不跨进程持久化；安装文件一致与进程启动不代表所有宿主控件交互已通过。不提交Git、不推送或发布npm。

### 2026-11-09 · 详情气泡与输入框下方会话按钮

**背景**：用户要求详情页会话图标与首页一致，并参照截图让会话按钮贴近输入框。

**决策**：详情会话列表与空状态改用现有圆形气泡，保留原尺寸与主题颜色。按钮形态的间距统一为真源令牌12px，旧输入卡与官方输入容器先归零下边距，再由相邻按钮区域持有间隔；只匹配按钮形态且输入可见的结构，卡片排布不变。规则兼容本工作区正在调整的输入栏入口。

**证据**：并行输入栏接口稳定后，`npm run typecheck`、`npm test`（86项）和`npm run build`通过，两次构建客户端SHA-256一致。原型内联脚本语法、CSS括号配平、12px令牌生成、宽度型媒体查询0与温暖主题保留均通过。`npm pack`包内6项白名单与当前文件逐字节一致，指定私钥／路径／内部域名模式未命中；官方CLI `plugin --profile desktop remove/add`成功，安装6项一致且bundle启用。旧主进程53674停止后重新`open -a "DeepSeek Harness"`，确认新主进程55405及其宿主55460启动；哈希见「安装与发布」。

**遗留**：实际详情图标、输入框下方间距及主题外观由用户桌面验收，不截图。安装、启用与进程证据不等同于实际组件挂载和视觉验收；并行输入栏修改保留在本次包内。

### 2026-11-09 · 首页圆形气泡与卡片层级

**背景**：用户比较首页统计、会话卡片与按钮后选定圆形气泡，要求把预览的轻量样式同步到正式首页。

**决策**：仅新增专用气泡和勾圈图标，首页会话入口与会话统计共用气泡，其他页面图标保持各自语义。统计缩至104px起，取消大图标色块，让标签、数值与说明左对齐；诊断沿用已有目录可用性数据展示成功／异常，原型同步这一口径。会话卡片60px起、图标16px、轻色底块28px，按钮32px高、14px图标与10px圆角。保留现有模块配置、数量限制及长标题提示；悬停、按下、焦点、触屏与减少动态效果由真源统一定义，不手改生成物。

**证据**：`npm run typecheck`、`npm test`（85项、0失败）与`npm run build`通过；连续构建客户端586314字符、SHA-256 `4b0089300838406e68ab998827ab660123d7473159e18b7fea99f16a821255e4`相同。生成CSS括号配平、宽度型媒体查询0、容器查询47、温暖主题保留；两个HTML内联脚本经`vm.Script`语法检查通过。`npm pack`白名单6项、当前文件一致性及指定敏感模式检查通过，包SHA-256 `06f425b9ed0bb2021e071b14af3a7bbeab40ecc697ff20ebdc0085c3f44811bf`，旁置校验通过。官方CLI `plugin --profile desktop remove/add`成功，6项安装文件逐字节一致且profile bundles仍含工作台；旧主进程52106退出后通过`open -a`重启，新主进程53674与宿主53724存在。

**遗留**：实际桌面外观、全部主题及触屏行为由用户验收；组件和文件检查不作为浏览器视觉回归证据。更新包包含本工作区已有的官方输入与会话删除相关变更，已跑完整现有回归，不调用真实模型或删除用户会话。未提交Git或发布npm。

### 2026-11-09 · 项目提交修复与官方会话能力复用

**背景**：项目创建与打开按钮无响应，永久删除仅显示未支持提示；快捷输入添加菜单只插入 `@` 字符，模式选择由插件自行映射。

**决策**：非当前项目表单字段同时禁用并退出必填校验，保留稳定高度。删除通过归档管理插件的 registry 扩展完成，工作台负责确认、owner、项目归属及运行／归档限制，避免复制转录布局和子会话清理代码。快捷输入直接复用官方会话工厂，未发送会话按 workspace 与 sessionId 复用，显式持有／释放客户端引用，默认 Views 保留官方结构化草稿存储；旧首消息失败重试暂留原链路。官方控件跟随宿主主题，工作台只做嵌入布局适配。

**证据**：`test/project-form.test.ts` 核对两个模式各有且仅有一个启用的必填字段，并分别调用保存和关闭。`test/session-delete.test.ts` 覆盖 owner、跨项目、运行中、归档、失败保留和宿主能力缺失；`test/native-composer.test.ts` 覆盖会话复用、草稿不覆盖、工厂委托、加载失败和取消后释放。`npm run typecheck && npm test && npm run build` 通过，85 项测试全绿；两次构建客户端 584003 字符，SHA-256 同为 `fac2a25e87d4fe021776bd0ec1fe094b552a559309401999908f6be9de53caab`。生成 CSS 容器查询 47、宽度型 @media 0、温暖主题保留。包白名单 6 项、两端构建一致与指定敏感模式检查通过，包 SHA-256 `f102f2b4a3de4158b88511182e08a8ad21314e09f13294bf65b1ffa9bd8c0fdc`，旁置校验通过。官方 CLI remove/add 成功，6 个安装文件与包逐字节一致，profile bundles 含工作台；停止旧主进程 48310 后确认新主进程 52106、运行时 52160，list 确认为 0.3.1，归档管理插件为 1.1.22。发版文档四个同步标记仍可匹配。

**遗留**：真实模型消息、附件上传、引用交互、模式切换及实际删除尚需用户桌面验收；本轮不删除用户已有会话，不进行截图。官方菜单在 portal 中使用宿主主题，不与工作台独立主题做逐像素一致性承诺。

### 2026-11-09 · 会话右侧入口与待办直接操作

**背景**：用户确认预览后要求同步桌面插件；历史会话的 Workbase 图文入口占据标题前的位置，待办编辑、详情、更多及删除确认导致操作步骤过多，并要求新建会话同样使用右侧入口。

**决策**：保留常驻 root 导航插槽，通过网格将其放在右侧图标列；不占用 strict Session 的 corner，因为未选 Session 时该插槽不存在，且已有侧栏控件使用它。处理 renderer 的 `display:contents` 包装，让实际标题行落在左列，保留系统控件预留。待办统一为标题编辑与悬停行尾删除，归档使用同一编辑弹窗只读。删除真实持久化后，服务端保存最近一次原记录并签发 5 秒令牌，新增 owner RPC 撤销；在串行保存成功后更新缓存，恢复保留原始 ID、来源、创建／完成时间并增加版本。原型真源和独立预览同步，配色沿用主题令牌。

**证据**：新增待办直接入口、删除显示和撤销业务测试先失败再通过；`npm run typecheck`、`npm test`（79 项）与构建通过。覆盖无 Session 导航、图标说明、strict 标题包装、归档只读、恢复来源与完成状态、跨项目、重复、Agent、超时及写入失败重试；RPC 拒绝非 owner 和伪造记录。读取桌面内置 SDK 核对常驻 Header 与 grid 结构。连续构建客户端 579381 字符、SHA-256 `5e7b6847563b14e8bac40d671ef8e2a158edb8c813b6a6ed6909f40ce5410f97`；生成 CSS 配平、宽度型媒体查询 0、容器查询 47、温暖主题保留，两个 HTML 脚本语法通过。安装包白名单 6 项、版本、当前文件一致性及指定敏感模式检查通过，包 SHA-256 `57609e2f5607fb50760249abc8780bcf355c30e0d5964080e00d432d92394795`，旁置校验通过。官方 CLI remove/add 成功，6 个安装文件逐字节一致，list 为 0.3.1 且 profile bundles 含工作台；旧主进程 44997 收到 TERM 后通过 `open -a` 重启。

**遗留**：实际新建／历史会话右侧布局、待办悬停、编辑／直接删除／撤销及逐主题外观未执行真实桌面交互验收，由用户确认；本轮安装启用结论限配置与文件层。撤销窗口只保留最近一次且宿主重启失效。未提交 Git、未发布 npm。

### 2026-11-09 · 顶部主题提示与桌面启动偏好

**背景**：用户要求全部工作台 Toast 移到上方、优化结果文案和主题背景，增加控制桌面启动时打开工作台的设置，并进一步收紧四圆点路径间距。

**决策**：Toast 保留在工作台根节点，顶部 68px、最高 520px 宽、背景为主题面板色混合 4% 主色，加入状态图标和关闭按钮；保存／复制／归档等文案明确结果，长信息延长阅读时间，重复提示刷新计时。模态弹层不将 Toast 设为 inert。路径图文间距从 4px 改为 2px，其余图形、尺寸和提示保留。新增 `preferences.openOnStartup`，默认关闭以兼容已有使用习惯；设置保存后下次启动生效，普通 Web 不应用。客户端通过桌面 preload 的平台标记和公开 `layout.selectPanel` 选择主插槽，注册未完成时等待，读取前创建宿主导航取消信号，后续用户导航可取消启动跳转；旧状态补默认值，旧请求与其他补丁不覆盖已有开关。

**证据**：新偏好和真实入口测试先失败再通过；`npm run typecheck`、`npm test`（73 项）与构建通过。测试覆盖默认关闭、旧状态、保存和重启恢复、旧请求保留、RPC 视图切换不重置、桌面／Web 区分、延迟主插槽、用户导航取消、重连及卸载。连续构建客户端 SHA-256 为 `c917727e8b98880149346169e5ae33dc0b37904129e7aa11c272f1eb375ceb80`，579992 字符；生成 CSS 配平、宽度型 `@media` 为 0、容器查询 47、温暖主题保留，原型脚本语法通过。安装包 6 项白名单、当前文件一致性与指定敏感模式检查通过，包 SHA-256 为 `26736a8f0cfdf3c6d33141d2cbde6590c42bdeed9c4a08c537c5864b6a776e97`，旁置校验通过。官方桌面 CLI remove/add 成功，安装的两端文件、patch 与 LICENSE 一致，profile bundles 包含工作台；停止旧主进程后已通过 `open -a` 重启。

**遗留**：未截图、未逐主题执行浏览器视觉验收，真实桌面开关开启／关闭后重启行为由用户验证；安装一致性与配置启用不等于已完成真实组件挂载验收。未提交 Git 或发布 npm。

### 2026-11-09 · 紧凑菜单统一与工具栏尺寸隔离

**背景**：用户截图中的字段勾选列参差、详情菜单悬停只覆盖文字附近，确认新预览后要求同步正式代码并适配全部主题。静态检查发现标题和视图工具栏的后代按钮规则同时命中嵌套菜单项，将其宽高限制为图标尺寸。

**决策**：固定图标尺寸及对应颜色规则限定为直属按钮，不增加 `!important`。菜单统一 216px／224px 宽度、36px 行高，字段用两列网格固定 16px 复选框；菜单标签独立省略。常用操作与管理操作通过 `separatorBefore` 分组，移除保留独立危险分组。继续使用 `--text`、`--hover`、`--focus-tone`、`--danger-text`、`--surface` 和复选框主题令牌，原型真源同步后自动生成样式；现有动作与迁移能力提示保留。

**证据**：新增 `test/prototype-css.test.ts` 的图标宽度传播不变量，修复前失败、构建后通过；`npm run typecheck`、`npm test`（71 项）、`npm run build` 通过。连续两次构建客户端 SHA-256 均为 `3325601a611557e74d292262e3c20858d6ad0205a038d6677bd30a63c8cc48ab`，客户端 576319 字符；CSS 括号配平、宽度型 `@media` 残留 0、容器查询 47 处，`:scope.c` 保留。`npm pack` 6 项白名单、版本、内容一致性和指定敏感模式扫描通过，包 SHA-256 `7391a0b3c0e053da295aeb3672bc26026cdbd71a5f4282cc17c9adddc15b9607`，旁置校验通过。桌面自带 CLI 的 remove/add 返回成功，安装两端文件、patch、LICENSE 与当前文件逐字节一致，profile bundles 包含工作台，CLI list 为 0.3.1；`open -a "/Applications/DeepSeek Harness.app"` 后 `pgrep` 确认主进程存在。

**遗留**：本轮启用验证为 profile 配置与安装文件层，未检查实际组件挂载或执行逐主题视觉回归，悬停与外观由用户验证；未提交 Git、未发布 npm。CLI 的 pnpm 全局配置与 peer 提示未阻断本次安装。

### 2026-11-09 · 桌面包更新优先使用应用自带 CLI

**背景**：用户认为桌面自动化卸载重装太慢，要求确认能否改用命令行。

**决策**：后续自动更新优先使用 `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh` 的 `plugin --profile desktop remove/add`，更新后重载或重启宿主并核对安装文件和启用状态；不改系统 CLI 配置。此前 PATH 中旧版 CLI 对 desktop 的拒绝，不代表桌面自带 CLI 不支持插件管理。

**证据**：系统 `dsh --version` 为 `0.2.0-rc.2`，该入口显式拒绝 desktop。桌面自带 CLI 的 `plugin --profile desktop list --depth 0` 返回成功，列出 `dsh-workbase@0.3.1` 等 6 项依赖。读取应用内 `@deepseek-ai/dsh-desktop-host/lib/cli.js` 可见 `runDesktopCli` 向 `runCli` 传入 `manageDesktopProfile: true`，并调用自带 pnpm。

**遗留**：本轮只读验证命令行访问及检查官方实现，未再次卸载或安装；首次使用命令行更新时仍须核对实际写入、宿主重新加载与启用结果。

### 2026-11-09 · 四处弹窗主题适配并自动更新桌面包

**背景**：用户确认弹窗预览，要求同步正式代码并适配全部主题；此前已授权后续检查通过后自动安装更新桌面包。

**决策**：更多／字段菜单统一整行悬停与键盘焦点，危险项分组，字段状态由复选框表达；颜色使用现有主题令牌，危险底色由 `--danger-text` 混合 `--surface`，不固定为紫晶色。详情 Picker 分离触发文案与选项文案，项目名在上、完整路径在下，单行省略。会话预览使用专用 Modal 类固定头尾、正文独立滚动，保留加载／空／失败，加入失败重试和打开会话。原型真源同步，生成物由构建产生。

**证据**：`npm run typecheck && npm test && npm run build` 通过，70 项测试含四主题明暗对比度检查；客户端 575734 字符、SHA-256 `27746b6ebf05bfca4ec1076d70bb85296c569088355f37ad2b5363714a8fb05b`。原型脚本语法通过；CSS 括号配平、宽度型 `@media` 残留 0、容器查询 47 处、`:scope.c` 保留。`npm pack` 的 6 项白名单、版本、两端构建一致与指定敏感模式扫描通过，包 SHA-256 `21a011dcbcb73013b1a213e60eed2c6c5f6568ea48a039adb6b09324a84a2dd0`。桌面插件管理完成卸载、安装与立即启用；`~/.dsh/profiles/desktop/node_modules/dsh-workbase` 的两端文件与 LICENSE 逐字节一致，profile bundles 含工作台，可访问树显示启用值 1、组件运行中，项目概览入口打开成功。

**遗留**：初次桌面观察只读到空窗口，显式 AXRaise 后并固定主窗口恢复可访问树；输入粘贴未写入完整路径，改用该字段支持的 AX 设置值并核对完整内容后安装。未截图、未逐主题视觉回归，实际布局及悬停由用户验证；未提交 Git 或发布 npm。

### 2026-11-09 · 将确认的实心四圆点预览落地源码

**背景**：用户确认 `docs/ui/path-prefix-preview/index.html` 的样式，要求生成最终代码；路径文字需与 14px 图标框同大，四圆点保留 2×2 排列，不显示 `/` 前缀。

**决策**：真源图标表新增专用 `path-dots`，按 14×14 坐标的 (4,4)、(10,4)、(4,10)、(10,10) 绘制直径 2.4px 的实心圆点，再等比映射到组件的 24×24 viewBox；通用 `dots` 保留，避免影响其他图标。Home、Detail 与原型三处路径显示同步，文字 14px、图文间距 4px、行高 18px；保留完整路径提示、复制与项目切换。

**证据**：先构建同步新图标类型，再执行 `npm run typecheck && npm test`，70 项测试通过，客户端构建 568438 字符。原型脚本经 `node:vm` 的 `new Script` 检查通过；生成 CSS 括号配平、宽度型 `@media` 残留 0、`@container workbase` 46 处、`:scope.c` 保留。原型 3 处使用专用图标，Home、Detail 均使用 14px 图标；`git diff --check` 通过。

**遗留**：本轮仅完成源码、生成物与本机检查，未更新 tgz、桌面安装或执行浏览器视觉验收；现有包与安装不包含本轮修改。未提交 Git 或发布 npm。

### 2026-11-09 · 保留四圆点并统一路径图文比例

**背景**：用户明确要求保留路径前的四圆点，前一轮删除图标不符合用户意图；视觉效果仍由用户在桌面端验证。

**决策**：卡片、列表和详情路径统一用四圆点，图标框 14px、图文间距 4px、行高 18px，名称独立收缩省略。详情仅在选择按钮内保留四圆点，取消外置文件夹；项目名称前的官方文件夹保持。只改原型真源和实际组件，生成样式由构建同步。

**证据**：`npm run typecheck && npm test && npm run build` 通过，70 项测试无失败；原型脚本语法通过，生成 CSS 括号配平、宽度型 @media 残留 0、`:scope.c` 保留。包的 6 个白名单文件与 SHA-256 校验通过；desktop 安装的服务端、客户端与 LICENSE 与当前构建逐字节一致，客户端 SHA-256 为 `52270b30a439f758d95b0b842e9773063ea498a716ca765e5af5f2e0f4973dd7`。

**遗留**：安装后桌面操作工具无法读取主窗口，尚未启用；profile 的 `dsh.profile.bundles` 不含 dsh-workbase，需用户在插件页启用并验证视觉效果。本次未截图、发布 npm 或提交 Git。

### 2026-11-09 · 桌面更新路径排版调整包

**背景**：用户要求更新桌面安装，使刚完成的目录辅助行与详情图文排版调整进入本地 DSH；随后明确安装完成后自行验证，无需代理截图。

**决策**：通过桌面插件管理卸载旧包，再安装当前 `dsh-workbase-0.3.1.tgz` 并立即启用，保留版本号。仅核对安装完整性和启用状态，路径视觉验收交由用户。

**证据**：`shasum -a 256 -c dsh-workbase-0.3.1.tgz.sha256` 返回 OK；逐字节比较 desktop 下 `node_modules/dsh-workbase` 与工作区的 `dist/index.js`、`lib/client.js`、`LICENSE` 全部一致。客户端 SHA-256 为 `114ec1c1b9e8ae3e853af350b01998837ab44406d2087bbfe2050a88c712f462`。桌面可访问状态显示版本 0.3.1、启用值 1、组件运行中，侧栏项目概览入口恢复。

**遗留**：路径视觉效果及完整交互回归由用户验证；本次未发布 npm 或提交 Git。

### 2026-11-09 · 目录辅助行删除四圆点并统一详情图文对齐

**背景**：用户截图中详情路径前同时出现文件夹和四圆点；文件夹容器宽高 14px，但内部通用 SVG 为 17px，导致比例和间距不协调。卡片与列表的四圆点前缀也缺少明确目录语义。

**决策**：卡片与列表只显示目录名称；详情将唯一的官方开口文件夹与名称放进同一 Picker 标签，取消按钮外的文件夹和按钮内四圆点。图标与箭头统一 12px、行高 18px、间距 6px，目录名称单独收缩省略；复制路径、切换项目、完整路径提示与可访问名称沿用。原型 select 只保存目录名称，增强后的触发按钮添加文件夹，刷新仅更新文字节点，避免切换后丢图标。

**证据**：`npm run build && npm run typecheck && npm test` 通过，70 项测试无失败；原型脚本经 `node:vm` 的 `new Script` 校验语法，源码不再含旧路径四圆点调用及 `detail-folder-icon` 外置图标。生成 CSS 括号配平、宽度型 `@media` 残留 0、`:scope.c` 保留。客户端构建为 568006 字符，SHA-256 `114ec1c1b9e8ae3e853af350b01998837ab44406d2087bbfe2050a88c712f462`；当前包 SHA-256 `243b2c2cc9c9e3659678d0686ce80c96b72a9f2429cc91369fcb15a4b80fc775`。

**遗留**：按用户指定的 prototype-craft 流程，本轮止于静态检查和构建，未进行浏览器或桌面截图验收，也未更新桌面安装。前一条的桌面图标证据不覆盖本轮路径排版。未发布 npm 或提交 Git。

### 2026-11-09 · 项目文件夹统一为官方工作区展开态图形

**背景**：项目总览列表、宫格及详情名称前使用闭口文件夹，与用户截图中的官方工作区展开态图标不一致。官方工作区组件在展开时使用 `IconFolderOpenRegular`，收起时使用 `IconFolderCloseRegular`。

**决策**：将 SDK 0.2.2-rc.1 的开口文件夹三段路径放入原型共用 `folder` 定义，不引入整个基础 UI 包，也不依赖宿主 SVG sprite，保证独立原型可展示。官方图形为填充轮廓与 16% 淡填充，使用 `scale(1.5)` 对齐现有 24×24 坐标系，并在组上设 `stroke="none"` 避免继承 1.7px 通用描边。保留原尺寸、背景、主题颜色及运行／异常状态，目录选择等共用图标入口同步更新；LICENSE 补充 DeepSeek 图形版权。

**证据**：原型路径与官方包 `lib/index.js` 的 `folder-open` 三段 `d` 属性逐段比较完全一致；`npm run build && npm run typecheck && npm test` 通过，70 项测试无失败。客户端构建为 567535 字符，较此前增加 1531 字符；文件 SHA-256 为 `0044758df1f9b54e00ed2c51c315cd29b2cce11621bf2677c59f6f33dc3916fa`，本地包为 `24cd818be52dbedb33b109c7a9f71c14fa2c1ba63b4191d92eb9dc461c871380`。桌面端拒绝直接覆盖已安装包，经插件管理卸载后安装并启用，日志 `~/.dsh/profiles/desktop/.plugin-manager/logs/operation-7iBZDG/pnpm.log` 记录新增 0.3.1，服务端、客户端和 LICENSE 均与本地构建逐字节一致。实际桌面窗口检查宫格、列表和详情的开口图标，最后恢复首页宫格视图。

**遗留**：验证覆盖当前 macOS 桌面深色紫晶主题的三处图标展示；没有扩展到所有主题的视觉回归或真实模型验收。版本仍为本地 0.3.1，未发布 npm 或提交 Git；静态图形不随宿主第三方 sprite 替换自动变化。

### 2026-11-09 · macOS 桌面安装本地 0.3.1 包

**背景**：需要将当前仓库打包安装到本机 DSH 桌面端。实际 desktop 依赖已为 0.3.1，旧日志中的 macOS 0.2.5 记录不再代表当前环境；插件列表安装前没有工作台入口。

**决策**：保留源码版本，重新构建并使用桌面端插件管理安装 `.tgz`、立即启用。CLI `dsh plugin --profile desktop` 返回该 profile 由 Electron 独占管理，故不直接改 profile 文件。默认 npm 内部镜像返回 SDK 包 404，改用 `npm ci --registry=https://registry.npmjs.org --cache=/tmp/dsh-workbase-npm-cache` 安装锁定依赖，不改锁文件。

**证据**：`npm run typecheck && npm test && npm run build` 通过，70 项测试无失败；`npm pack` 后 `tar -tzf dsh-workbase-0.3.1.tgz` 列出 6 个白名单文件，包 SHA-256 为 `c0488e6e712da2d6156c3fa00006cfd9feb4d0bd35268c14b6af517d379de1d5`。桌面端安装日志位于 `~/.dsh/profiles/desktop/.plugin-manager/logs/operation-Z84sxS/pnpm.log`，记录新增 0.3.1；对构建目录和 desktop 下 `node_modules/dsh-workbase` 执行 `shasum -a 256`，服务端均为 `94bf9bd3ed382b38d0e96715fc7eacbc489242477cf023f65ffad29975e33e08`，客户端均为 `e3c992a4c72fde7e35f2db0f34e6acc28195b36f8293a9a9d8c47591aef2a494`。桌面界面显示已安装 0.3.1，启用开关为 1，点击项目概览后显示工作台首页、1 个活跃项目及统计区域。

**遗留**：本次只验证安装、启用与首页读取，未重新执行完整视觉回归、真实模型发送或重启后的持久化验收。依赖安装提示发布工具要求更高的 Node 小版本，本次未执行发布工具，也未发布 npm 或提交 Git。

### 2026-11-08 · 0.3.0 首发：token 自举与 packument 占位

**背景**：GitHub Actions 发版链路搭好后，首次发布仍缺一个前置条件：包在 npm 上不存在时，包设置页与 `npm trust` 都无从绑定，只能先用 token 发一次。

**决策**：按「token 发 0.3.0 → 登记可信发布 → 删 token」的顺序走。用户建 granular token（勾 Bypass 2FA、`Read and write (publish and stage)`），存为仓库 secret `NPM_TOKEN`，同时把仓库变量 `NPM_TRUSTED_PUBLISHING` 设为 `true`。变量先设不妨碍 token 发布：`@semantic-release/npm` 13.2.0 先试 OIDC、失败才回落到 token（`lib/verify-auth.js:86`）。

**证据**：`gh workflow run release` 触发的 run `42443390374` 全绿，日志依次出现 `Created tag v0.3.0`、`Published dsh-workbase@0.3.0 to dist-tag @latest`、`Published GitHub release`；发布提交 `d6da2f4`，tag `v0.3.0` 指向它，Release 创建于 03:36:38Z。registry 侧 `dsh-workbase/0.3.0` 返回 200，`/-/package/dsh-workbase/dist-tags` 为 `{"latest":"0.3.0"}`；tarball 215849 字节，6 个文件（LICENSE、lib/client.js、dist/index.js、package.json、README.md、cordis.patch.yml）。首次查 packument 只看到 `0.0.0-stage`（描述为「Temporary package placeholder for staged publishing」），是 CDN 缓存滞后，per-version 端点当时已可访问，几分钟后 packument 才列出 `0.3.0`——先看 per-version 或 dist-tags 端点，别被占位版本号误导。

**遗留**：可信发布尚未在 npmjs 登记，`NPM_TRUSTED_PUBLISHING=true` 目前只让 semantic-release 多试一次 OIDC。登记 `npm trust github --allow-publish`（workflow 文件名需逐字符一致）并确认下一次发版走 OIDC 后，再删除 `NPM_TOKEN`。README「npm 安装」节已改为直接从 npm 安装。

### 2026-11-08 · CNB 镜像改为定时拉取

**背景**：GitHub 主库方案落地时，镜像方向是 GitHub Actions 的 `mirror` job 往 CNB 推。用户要求反过来：由 CNB 侧拉取，不要从 GitHub 推送。除了方向本身，这也去掉了「在 GitHub 存一个能写 CNB 的 token」这一项凭据。

**决策**：删掉 `.github/workflows/release.yml` 的 `mirror` job，workflow 只负责发版；新增仓库根的 `.cnb.yml`，用 CNB 定时事件（`main` 分支下 `crontab: */10 * * * *`）与 `$` 兜底分支的 `web_trigger` 触发，单个 `sync` 阶段从 GitHub `fetch --force --prune` 出全部分支与标签，再以 `--force` 推回 `origin`（CNB），最后删掉 GitHub 上已不存在的分支与标签。凭据用 CNB 内置的 `CNB_TOKEN`／`CNB_TOKEN_USER_NAME`，GitHub 侧不再需要 secret。周期取 10 分钟：CNB 的 crontab 是标准五位表达式，更短没有实际收益，镜像最多滞后一个周期。没有保留「两边都推」的双保险——两个方向同时写同一组 ref 只会让冲突更难判断。

**证据**：validator 三项（YAML／语义／Schema）全过；`web_trigger` 起初放在 `main` 下时有一致性警告「建议移至 `$` 兜底分支」，移到 `$` 后无警告。`node -e` 解析 workflow 得 `jobs: release`。CNB 上尚无 `.cnb.yml`，定时任务不会自己出现，首次手动推了一次 `main` 作 bootstrap。第一次 cron（11:00，构建 `cnb-oeb-1k6shie7r`）在 sync 阶段失败：CNB 用 `sh`（dash）执行 script，`set -euo pipefail` 报 `sh: 1: set: Illegal option -o pipefail`，退出码 2；改成 `set -eu` 后（提交 `70f97a1`）11:10 的 cron（`cnb-qd1-1k6si4nto`）成功，日志依次出现「删除多余分支 tmp-sync-probe」与「已同步到 `70f97a1b2667c1822f950e0ce49c423a5521fac2`」——删除逻辑与拉取都实际跑过。

**遗留**：CNB 侧不要直接推，下一次同步会把它覆盖回 GitHub 的状态（除 bot 自己的同步提交外）。镜像与发版解耦后，发布完成的滞后从「同一次 run」变成「最多 10 分钟」，页面上的 tag 可能比 GitHub 晚出现。GitHub 的 `CNB_TOKEN` secret 已删除，工作流里不再有镜像 job。

### 2026-11-08 · 真源迁到 GitHub，CNB 退回只读镜像

**背景**：本日早些时候把发版放在 CNB 流水线，凭据仓库里的 granular token 直接 `npm publish`。用户指出 CNB 不在 npm 可信发布名单——属实：可信发布只支持 GitHub Actions、GitLab CI.com 与 CircleCI，自托管 runner 也不被支持，CNB 既拿不到 OIDC 也产不出 provenance。npm 同时宣布 2027-01 移除 granular token 的直接发布能力，把发版留在 CNB 等于把半年后要重做的事先欠下。

**决策**：翻转为 GitHub 主库、GitHub Actions 发版、CNB 只读镜像。放弃「CNB 主库 + 另建 GitHub Actions 发版仓」，因为跨仓发版要同步两套历史与两套凭据，比整体迁移更脆；也没有只加可信发布而不迁真源——可信发布的 workflow 必须与主库同仓，否则 tag 与发布位置错位。新增 `.github/workflows/release.yml`：`release` job 先跑三关，再由 semantic-release 发版（`id-token: write`，凭据二选一：`vars.NPM_TRUSTED_PUBLISHING` 或 `secrets.NPM_TOKEN`）；`mirror` job 在 `needs: release` + `if: always()` 下用 `CNB_TOKEN` force push `main` 与标签到 CNB。`release.config.mjs` 接回 `@semantic-release/github`，`.cnb.yml` 整体删除，CNB 侧不再有 CI。

**证据**：npm 文档 `trusted-publishers.mdx` 列出三家 CI 并写明自托管 runner 不支持；`npm trust` 的文档写明 Package must exist，所以 0.3.0 仍需一次 `NPM_TOKEN` 自举。workflow 固定 node 22 并 `npm install -g npm@latest`，满足可信发布的 CLI ≥ 11.5.1；`@semantic-release/npm` 13.2.0 的 `lib/verify-auth.js:86` 会先试 OIDC、失败才回落到 token，因此可信发布不需要额外环境变量。首次运行（run `42439304189`）全绿：`release` job 的 semantic-release 步骤打印「未配置发布凭据（NPM_TOKEN 或仓库变量 NPM_TRUSTED_PUBLISHING），跳过发版」，`mirror` job 把 CNB 的 `main` 推到与 GitHub 相同的 `57ab128e5aa389a1d7c10d8ec91f8ade62c04db0`；两侧标签都只有 `v0.2.38`，GitHub Release 数仍为 0——镜像链路成立，真正的发布分支尚未走过。

**遗留**：首次发版必须自举——用户提供一次性 granular token（勾 Bypass 2FA、`Read and write (publish and stage)`、范围限 `dsh-workbase`）→ 0.3.0 发布 → `npm trust github --allow-publish` → 设变量 `NPM_TRUSTED_PUBLISHING=true` → 删 secret。`mirror` job 依赖 `CNB_TOKEN`，未设时该 job 直接失败（有意：宁可红也不静默不同步）。CNB 上的 `main` 从此只由该 job 写入，不要在镜像侧直接推。上一条「发版移入 CNB 流水线」的记录保留为历史，其中描述的六阶段 `.cnb.yml` 已不存在。

### 2026-11-08 · 发版移入 CNB 流水线，镜像后自动建 GitHub Release

**背景**：仓库已托管在 CNB、镜像到 GitHub，但 semantic-release 只在本机手工跑；GitHub 的 `releases` 数量为 0——`git-sync` 只搬分支与标签，Release 是独立对象。目标是「push 即发版」，同时不把发布逻辑复制到两套 CI。

**决策**：选 A（CNB 发版 + 镜像后建 Release），放弃 B（GitHub Actions 发版回推 CNB，要维护两套 CI 与两套凭据）与 C（真源迁 GitHub，可得 `npm publish --provenance`，但属于仓库迁移，不混在这次改动里）。`.cnb.yml` 从四阶段扩到六阶段：`check-credentials` → `test` → `release` → `align` → `mirror` → `publish-release`。`release` 用 `CNB_COMMIT_MESSAGE_TITLE` 匹配发版提交标题防自触发；`publish-release` 先查 npm 上该版本是否存在，404 就跳过，避免给历史 tag 补建 Release。

**证据**：`node validate.js .cnb.yml`（validator 复制到工作区跑）YAML 语法／语义／Schema 三项全过。发布动作本身未验证：本机无 `NPM_TOKEN`，首次推送预期 `release` 阶段打印「未配置 NPM_TOKEN…跳过发版」、`publish-release` 打印「当前提交没有 tag，跳过」。

**遗留**：需把 npm Automation token 以 `NPM_TOKEN` 写入 `zhileyo/secrets` 的 `secrets.yml`；之后 push `main` 才会真正发 0.3.0 并生成 Release。`publish-release` 的 POST 分支尚未跑过，首次真实发版要看日志确认。

### 2026-11-08 · README 安装命令改用 `<版本>` 占位，发版只改开发日志

**背景**：`release-sync-docs.mjs` 曾有一条 README 规则，只为改写本地安装示例里的 `dsh-workbase-0.2.38.tgz`。这个文件名对读者没有信息量（版本在 `package.json` 与 tag 里），却让每次发版都要动 README，多一处可能与 registry 不一致的版本字面量。

**决策**：README 的本地安装命令改为 `./dsh-workbase-<版本>.tgz`，前面补一行 `npm pack`，正文说明替换方式；同时删掉插件里的 README 规则，`prepare()` 只改写开发日志的当前状态。没有删掉整节本地安装说明：离线安装仍是验收与内网路径，`npm pack` 要先构建这个坑也要留。代价是命令不能原样复制，需要读者替换一次占位符——比每次发版都改一次文档划算。

**证据**：删除前规则正则 `/dsh-workbase-\d+\.\d+\.\d+\.tgz/g` 在 README 全文件只命中第 44 行；删除后剩余四条规则仍逐条抛错校验（`release-sync-docs.mjs` 的 `if (nextHead === head) throw`），`node --check release-sync-docs.mjs` 通过，`npm run typecheck` 与 `npm test` 见提交前的运行记录。

**遗留**：README「npm 安装」节仍写「当前没有 npm 发布成功记录」，0.3.0 发布后这句话会失效，而插件不再碰 README，必须手动改。等真正发布时连同安装建议一起更新。

### 2026-11-08 · 提交身份统一为 zhileyo，历史 SHA 全部重写

**背景**：仓库没有本地提交身份，一直沿用全局的 `AlwaysFyo <author@example.com>`；GitHub 账号是 `zhileyo`，提交页的作者链接与账号对不上，作者名也不一致。

**决策**：本仓库设 `user.name=zhileyo`、`user.email=author@example.com`（邮箱不变，提交仍归属同一账号）；已存在的 8 个提交连同注记标签 `v0.2.38` 一起重写作者与提交者，保留原树、提交信息与作者/提交者时间及时区。没有用 `git filter-branch`：沙箱下 `sh.exe` 建不了信号管道（`couldn't create signal pipe, Win32 error 5`），filter-branch 直接以退出码 1 中止；改用 `git commit-tree -F <消息文件>`，逐个提交重建，不需要 shell，也不需要 stdin。标签原先指向根提交，重写后重新指向重写后的根提交，tagger 同样改为 `zhileyo`。

**证据**：重写前后 `git diff 8f03033 6300996` 为空——树完全一致；逐提交比较 commit 对象中 `\n\n` 之后的消息体，8/8 一致；`git log --format='%an <%ae>'` 全部为 `zhileyo <author@example.com>`；`v0.2.38` 现指向 `eb931e3`，与 `git rev-list --max-parents=0 main` 相同，标签消息与旧标签逐字节一致。新 tip `6300996`（原 `8f03033`）。

**遗留**：所有既有 SHA 变了，CNB 只能 force push，GitHub 镜像由流水线覆写；任何本地克隆或分支需要重新 fetch 后 reset。GitHub 上旧提交页面的对象会保留一段时间，直到服务端 GC，属镜像侧不可控。

### 2026-11-08 · 补 MIT 许可证，README 不再复述发版流程

**背景**：仓库已经公开，但既没有 `LICENSE` 也没有 `license` 字段，README 结尾只写「当前尚未指定开源许可证」——别人无法合法复用。同时发版规则在 README、`AGENTS.md`、本文件三处各写一份，改一次提交类型表要同步三处，漂移只是时间问题。

**决策**：许可证取 MIT，与同组织 `dsh-overview` 保持一致，版权行 `Copyright (c) 2026 AlwaysFyo`；`LICENSE` 放仓库根，`package.json` 补 `"license": "MIT"`（npm 会自动把 `LICENSE` 打进包，不必改 `files` 白名单）。README 删掉整个「发布」章节：面向使用者的文档不再复述维护者流程，只在「开发」末尾留一句指向 `AGENTS.md`；许可证节改成一行指向 `LICENSE`。README 仍保留 `npm pack` 的「先构建」提示，那是使用者出本地包时会踩的坑，不属于内部发版规则。

**证据**：此前 `git ls-files` 无 `LICENSE`，`package.json` 无 `license` 字段（只有 `private: false`）；`dsh-overview` 的 `LICENSE` 为 MIT + `Copyright (c) 2026 AlwaysFyo`，直接对齐。删除的是 README 原 112-132 行（type 表、semantic-release 命令、`NPM_TOKEN` 说明、白名单说明），目录结构里 `release.config.mjs`／`release-sync-docs.mjs` 的说明保留。

**遗留**：真正的发版仍未发生——没有 npm 发布记录，GitHub 上只有 tag 没有 Release。若要让 GitHub 出 Release，需要在发版链上接 `@semantic-release/github`（或流水线里另建 release），镜像本身只搬 ref，不产出 Release。

### 2026-11-08 · 托管到 CNB，GitHub 由流水线镜像

**背景**：仓库此前只有本地历史，既没有远程也没有同步；需要放到 CNB 作为主库，并在 GitHub 留一份可读镜像。两个平台手工各推一次必然漂移，镜像只能由流水线在提交后自动完成。

**决策**：主库为 `zhileyo/dsh-workbase`（CNB，public），同名的 GitHub 仓库承接镜像。流水线照抄同组织 `dsh-overview` 的 `.cnb.yml` 结构：凭据来自密钥仓库 `${CNB_ROOT_SLUG}/secrets` 的 `GITHUB_USERNAME`／`GITHUB_TOKEN`，`align` 阶段先把本地 ref 与 CNB 对齐、删掉 GitHub 侧多余的 ref，再由 `tencentcom/git-sync` 推送——该插件没有 prune，只推不删会让镜像越积越脏。没有沿用 `dsh-fairy` 早期的模板：那版用 `filter-branch` 把 `.cnb.yml` 从 GitHub 历史摘掉，两边同一提交的 SHA 不同，就失去了「SHA 一致即镜像同步」这个判据。测试门禁取 `typecheck`／`test`／`build` 三关，与本地发版前自检一致；另加 `check-credentials` 阶段，把「fine-grained PAT 没把本仓库加入 Repository access」这类错误提前暴露成可读信息，而不是让 align 阶段报一个含糊的认证失败。

**证据**：`git -c http.sslBackend=openssl push https://cnb.cool/zhileyo/dsh-workbase.git refs/heads/main:refs/heads/main --tags` 推出 `main` 与 `v0.2.38`；随后 `gh api repos/zhileyo/dsh-workbase/branches` 得 `main`、`.../tags` 得 `v0.2.38`、`.../commits` 首条为 `5afc229`，与 CNB 的 HEAD 同一 SHA，证明 preflight → test → align → mirror 四个阶段都实际跑过。本机侧受沙箱限制：`npm test`（tsx）与 `npm run build`（esbuild）的子进程 spawn 均报 `EPERM`，只能断言 `npm run typecheck` 通过、`node -e "import('./sync-ui.mjs').then(m=>m.syncPrototypeUi())"` 生成物与提交版本无差异；完整三关由 CNB 流水线在 `node:24` 上执行，镜像成功即为通过证据。公开前的脱敏：`docs/ui/ui-directions.html` 的 9 处 `/Users/<user>` 改为 `<home>`（同一提交）。

**遗留**：`GITHUB_TOKEN` 若是 fine-grained PAT，Repository access 是按仓库授权的，**以后每建一个新仓库都要在 token 里加一次**，否则 `check-credentials` 会失败。CNB 仓库的 topics 还没设（`dsh-overview` 有 `dsh,dsh-plugin,deepseekruntime,dashboard`）。GitHub 侧是只读镜像，不要直接往镜像推提交或建分支——`align` 阶段会把 CNB 没有的 ref 删掉。本次提交 type 为「新增文件」，下次发版落到 `0.3.0`。

### 2026-11-07 · 接入 semantic-release 自动定版

**背景**：版本号一直靠手工拍，`release.mjs` 只负责把人工决定写进文件。问到「发布脚本能不能自己判断该发哪类版本」后，先否掉了 git 历史推断（仓库刚重建，只有 1 条提交，没有素材）与提交 type 直映射（type 记的是变更种类，不是影响级别），最后定为语义化提交 + semantic-release。

**决策**：`.agents/rules/git-commit-message.md` 增加「版本号」列，把 type 落成 major／minor／patch／不发版四档；`release.config.mjs` 用自定义 `headerPattern` 解析中文 type 与全角冒号（默认 `\w` 不匹配汉字，解析失败会静默不发版）。刻意不接 `@semantic-release/github`——主库在 CNB、GitHub 只是镜像，向镜像发布会让 tag 与发布错位。

**证据**：`headerPattern = /^([\u4e00-\u9fa5A-Za-z]+)(?:\(([^)]*)\))?[：:]\s*(.+)$/`；8 条用例（含带 scope、半角冒号、两个不发版档位）经真实 `analyzeCommits` 全部符合预期，当前唯一提交解析为 `null`；`npm test` 70 项通过，`lib/client.js` 566,004 字符、两次构建哈希一致。`release-sync-docs.mjs` 初版有两个缺陷——会改写历史条目、规则不可重入——改为按 `\n## 日志` 分界只写现状段、哈希规则同时匹配两种形态、任一规则未命中即抛错；0.3.0 → 0.3.1 连跑两次成功，历史段逐字节未变。

**后续修正**：type 表最终定为七个四字 type，并去掉「破坏变更」、加入「代码重构」。理由：这个仓库还没发布，破坏性改动与加能力都落在 0.x 的 minor 轴上，拆两个 type 只会让归类变成判断题；而每次重构都要在 type 里说明「行为等价」，反而是更有价值的约束。于是 `新增文件` 同时承担「加能力」与「改坏契约」（破坏性改动要在 body 首句写明不兼容），`代码重构` 映射为 major（0.x 期间这会直接把版本推到 1.0.0，是有意为之：重构被视为比加能力更重的动作）。改动位置：`release.config.mjs` 的 `releaseRules` 与注释、`.agents/rules/git-commit-message.md`（type 表、判定顺序、两处示例）、`AGENTS.md`（发版表、提交信息节的 type 列表）、`README.md`（发布表）。**type 名改了就必须同步已有提交，否则 analyzer 匹配不到、静默不发版**——原先那条标题会 amend 成 `新增文件：0.3.0 …`。复验：真实范围 `v0.2.38..HEAD` 仍为 `minor` → 0.3.0；`代码重构` 与旧五字 type 都解析成 `null`。顺带抓到一处真实漂移：早前演示 `npm version` 时把 `package.json` 留在了 `1.0.1-beta.0`，`git add -A` 把它带进了提交，已改回 `0.2.38`（发版算版本看 tag，不看这个字段，但它会对不上 README 与开发日志的三处标记）。

**再修正（宿主对接归入代码重构）**：用户要求「修复与宿主的对接问题，也归为代码重构」。理由：这类问题的根因在插件与宿主的接线，不是插件自己的业务逻辑——`entry.tsx` 的 slots 注入与页面记忆、`host.ts` 的能力探测与降级、`index.ts` 向宿主注册存储域／RPC／HTTP／工具、`cordis.patch.yml` 与 peer 依赖；按 `问题修复`（patch）算会让「宿主侧不兼容」被静默升级。分界写进规则：**接线层归 `代码重构`（major），插件自己的渲染／排序／交互仍归 `问题修复`（patch）**。改动位置：`.agents/rules/git-commit-message.md` 的 type 表场景列与判定顺序（新增一段分界说明）、`AGENTS.md` 发版表下的一段说明。

**再修正之二（破坏性改动也归入代码重构）**：用户要求「破坏性改动算到代码重构」。此前破坏性改动挂在 `新增文件`（minor）上，理由是 0.x 期 minor 即破坏轴、拆两个 type 只是增加判断题；但既然 `代码重构` 已是 major，破坏性改动放 major 才符合 semver 本义——**major 意味着契约变了**。于是 `新增文件` 收窄为「只加能力，不动既有契约」，`代码重构` 扩为「结构大改／宿主接线修复／破坏性契约变更」三类，判定顺序也随之改成三问：先问契约改坏没有（→ 代码重构），再问加能力没有（→ 新增文件），再问是否只动结构或只在修接线（→ 代码重构）。连带后果：0.x 期间破坏性提交会直接从 0.3 跳到 1.0.0，中间小版本不再出现，这条写进规则文件并注明「不想这样就把 `代码重构` 的 `release` 改成 `minor`」。改动位置：`.agents/rules/git-commit-message.md`（type 表两行、判定顺序、0.x 段落）、`AGENTS.md`（发版表与三类说明）、`README.md`（发布表两行）、`release.config.mjs`（两处注释，`releaseRules` 数值未变）。

**遗留**：CNB 仓库、GitHub 同步与 npm 凭据都还没接通。仓库 0 个 tag，semantic-release 会把首个版本定成 `1.0.0`（`lib/get-next-version.js` 的 `FIRST_RELEASE`），所以先给当前提交打了 `v0.2.38` 基线 tag。`release.mjs` 同日决定删除，出包改走 `npm pack`。

### 2026-11-07 · 重建 Git 仓库

**背景**：旧 `.git` 只有一天的 41 条提交（`963614a` 基线 0.2.7 → `9be1c3b` 0.2.38），没有远程、没有 tag、没有 stash；清理后的工作区才是要长期保留的起点，中间态与「已删文件还能取回」的能力不再需要。

**决策**：删掉 `.git` 重开仓库，不做备份（用户选择）。同时删除外部工作树 `C:<home>/WorkBuddy/Worktrees/dsh-workbase/main-cde2b588`（HEAD `cab8785`，里面有 2 个未跟踪目录 `.workbuddy/`、`_build/`，均为工具产物）。提交信息规范改以 `.agents/rules/git-commit-message.md` 为准（type + 原因分析／修改方法），`AGENTS.md` 的「提交信息」节同批改写并加了「版本号写进 subject」的本仓库约定。

**证据**：重建前 `.git` 4.15 MB／41 提交／分支 `main`、`dsh-62f78e5e-779b`、`workbuddy/main-cde2b588`；16 个已跟踪但工作区已删的文件（`docs/README.md`、`docs/plugin-development-status.md`、`docs/sensitive-information-check.md`、`docs/reference-dsh-kanban.md`、`docs/cleanup-20261106.md`、`web-preview.html`、`designs/` 三份、`docs/ui/` 两份、5 张品牌图）在删除后不再有历史副本。重建后 `git init -b main` + 72 个文件入库；`git check-ignore -v` 确认 `node_modules/`、`dist/`、`lib/`、`*.tgz`、`docs/ui/verification/`、`.agents/worktrees/` 均按 `.gitignore` 对应行忽略，而 `.agents/notes/dev-log.md`、`AGENTS.md`、`release.mjs`、`test/prototype-css.test.ts`、`src/client/prototype.css` 正常入库。

**遗留**：仓库没有远程也没有 tag，历史从这次重建开始；`.agents/rules/git-commit-message.md` 的 type 表来自另一个（笔记类）仓库，其中「400_模板中心／300_Scripts」等场景与本仓库无关，只取格式部分使用。

### 2026-11-07 · 发布内容检查并入 AGENTS.md

**背景**：`docs/sensitive-information-check.md`（2,036 B，三节：npm 包范围／源码仓库与整目录分享／发布前复查）在清理时被单独留下，但它的读者是维护者与代理，不是装插件的人；而根 `README.md` 会随 npm 包分发，把「查私钥、邮箱、内部域名、本机路径」写进包内说明既跑题也把内部流程公开。

**决策**：并入 `AGENTS.md`，不并 README。理由是读者匹配（全是动手前要守的边界）、分发边界（README 随包发布）、以及 `AGENTS.md` 已有三个落点：硬性约束里的白名单、发版节、完成前自检。落地为硬性约束补一条、新增「发布边界与复查」一节（白名单／`.gitignore` 的作用范围／整目录分享前复查／发版前命令）、自检补第 7 条。原文件删除。

**证据**：合并时修掉三处过期事实——原文称「当前工程目录没有 `.git`」（实测 `.git` 存在，`git status`、`git log` 均可用）、提到已不存在的 `workbase-demo`、发版命令硬编码 `dsh-workbase-0.2.2.tgz`（当前包为 `0.2.38`，且包名由 `release.mjs` 产出，照抄会对不存在的文件执行 `tar -tzf`）。`AGENTS.md` 138 → 157 行。

**遗留**：`docs/` 只剩需求（PRD）、UI 规范、原型与验收脚本；发布边界的唯一出处是 `AGENTS.md`，与 README 的「发布」节靠一句白名单结论互相对应，未来改白名单要同时改这两处。

### 2026-11-07 · 清理记录并入本文件

**背景**：`docs/cleanup-20261106.md`（2,999 B）与 `docs/cleanup-20261107.md`（14,244 B）记的都是「删了什么、为什么」，读者与开发日志是同一批人；其中 20261107 从未提交过，只有工作区一份。

**决策**：判定原则与体量并入本条，两份清理文档删除；逐文件清单不再保留，需要查某个具体文件时看 `git log`（已跟踪的能查到删除提交）。`docs/sensitive-information-check.md` 当时保留——它讲的是 npm 包里该有什么，不属于清理记录，当天稍后并入 `AGENTS.md` 的「发布边界与复查」。清理**不保留恢复区**：`.trash/` 本身已被删除，回滚只能靠 git，未跟踪文件没有历史。

**证据**：三轮合计第一轮 ≈120.4 MB——`.trash` 41.15、`.screenshots` 38.04、`.trae-html-share-packages` 31.71、28 个旧安装包 5.54、会话工作树 3.83、空目录与 `.DS_Store` 8 KB——另删 22 个历史文件 1,376.6 KB 与根目录 5 张品牌探索图 169.8 KB。分档原则是「会话垃圾／可重建产物／证据／旧样式」，证据按「是否被当前报告引用、是否属于旧版本」逐个判定，可重建的两份宿主证据（`host-details.json`、`host-checks.json`）不作为定稿保留；样式只剪原型评审外壳，`:scope.c` 与 `!important` 不动；当前版本只留 `0.2.38` 的包与哈希。

**遗留**：`docs/` 不再有清理记录文件。未跟踪文件（如当时的 20261107 记录）删掉即消失，这也是本条存在的理由——结论留在被跟踪的日志里，明细交给 `git log`。

### 2026-11-07 · 开发状态并入本文件

**背景**：`docs/plugin-development-status.md` 与本文都在记“开发侧的事实”，一个讲当前状态、一个讲过程，读的人要在两份文件间跳。

**决策**：并入本文上半「当前状态」，`docs/` 只留需求（PRD）、视觉规则（UI-DESIGN）、原型与验收脚本。版本号与哈希仍由 `release.mjs` 自动改写，规则路径同步改到本文件。

**证据**：合并前 `docs/plugin-development-status.md` 9,320 B / 99 行；`release.mjs` 的 `docRules` 三条规则与两处提示文案改指 `.agents/notes/dev-log.md`；`README.md`、`AGENTS.md`、`docs/PRD.md`、`docs/UI-DESIGN.md`、`docs/sensitive-information-check.md`（该文件随后并入 `AGENTS.md`）、`docs/ui/UI-EXPLORATION.md` 共 9 处链接同步。

**遗留**：`.agents/` 惯常被当作代理工具目录，当前状态放在这里对人不如图档显眼的 `docs/` 直观；若以后要对外开放，需再搬回 `docs/`。

### 2026-11-07 · 开发日志迁入 `.agents/notes/`

**背景**：决策依据只散在提交信息里，读代码的人看不到“为什么不这样改”。

**决策**：日志放 `.agents/notes/dev-log.md`，随仓库提交；`.gitignore` 由忽略整个 `.agents/` 改为只忽略 `.agents/worktrees/`。不把日志并进 `docs/`——`docs/` 是交付物（需求、UI 基线、验收状态），日志是过程记录，两类东西的更新节奏不同。

**证据**：`.gitignore` 第 35 行原为 `.agents/`；`git check-ignore -v .agents/notes/dev-log.md` 曾命中该规则。

**遗留**：历史条目只回溯到本次清理，更早的决策仍在 `git log` 与本文「仍在约束当前实现的结论」表里。

### 2026-11-07 · 删除文档入口与输入卡参考目录

**背景**：`docs/README.md`（10 行文档表 + 版本行）与根 `README.md` 职责交叉；`designs/composer-reference/` 只剩一个 v3 参考稿。

**决策**：两者都删。内容并不重复（根 README 是使用者视角并随包分发，`docs/README.md` 是文件级用途映射），但维护成本是两份版本行；删掉后由根 README 列举三份核心文档 + 本仓库 `AGENTS.md` 的目录表承担导航。

**证据**：`docs/README.md` 1,249 B、`docs/reference-dsh-kanban.md` 3,564 B、`designs/.../composer-reference v3.html` 10,014 B；删除前全仓 grep 引用分别只有 `release.mjs` 的文档规则、`docs/PRD.md:166`、cleanup 记录本身。连带修 5 处引用后，`node --check release.mjs` 通过、`node release.mjs patch --dry-run` 不再报“未命中”、全仓 md 本地链接 0 处缺失。

**遗留**：`docs/` 现在没有索引文件；若文档数量继续增长，需要在根 README 或 AGENTS.md 里重新组织导航。

### 2026-11-07 · 建立 AGENTS.md

**背景**：仓库没有任何代理约定文件，新代理容易手改生成物、把 `!important` 当垃圾清掉、或用视口查询写响应式。

**决策**：只写“会踩坑的约束 + 可执行的命令”，不复述 README；数字全部现测。

**证据**：121 行。核对项：17 个测试文件、`ui-directions.html` 里 699 处 `.app`、7 处待前缀关键帧、`styles.css` 145 个规则块中 32 个用 `!important`（144 次）、npm `files` 白名单 4 项、`dsh_workbase` + `dsh_workbench` 双域、`chosenTheme === 'warm' ? 'c' : 'a'`。

**遗留**：初稿把 `!important` 写成“33 处”（早前笔记的数），实测两种口径分别为 32 条规则／144 次出现，已改。

### 2026-11-07 · `release.mjs`：发版链路脚本化

**背景**：版本号手改、`npm pack` 不触发 `prepublishOnly`、文档里的版本与哈希靠人记，实测出现过 0.2.34 版本号被并行会话占用的撞车。

**决策**：一个脚本管到 tgz + 哈希 + 文档同步，但不碰 `git commit`／`npm publish`——发布仍需人工确认 registry 与渠道。文档改写改为“先在内存算完、全部校验通过再统一写”，避免半途失败留下自相矛盾的文档。

**证据**：`release.mjs` 118 行；`patch` → 0.2.39（208.6 KB／5 文件）、显式 `0.2.40` 均成功；故意破坏版本标记后脚本报“未命中”且零写入。期间修掉自身两个 bug：文档部分写入不回滚、Windows `spawnSync(..., {shell:true})` 的 `DEP0190` 警告。

**遗留**：`prepack` 钩子（`npm run typecheck && npm test`）尚未加，手工 `npm pack` 仍可能打入上一次产物。

### 2026-11-07 · 断点转换的两处漏洞

**背景**：查“能不能直接手维护 `prototype.css`”时顺手验证转换器，发现它是**有损**的。

**决策**：保留生成器（原型同时是验收基线，手维护会让“设计稿 vs 实际组件”退化为“实现 vs 另一份拷贝”），改转换器：新增 `splitWidthCondition()` / `adaptBreakpoints()`，宽度条件转容器查询、其余条件留在 `@media` 外层。

**证据**：两处漏洞为 `@media(min-width:601px)` 漏转（旧正则只认 `max-width`）、`@media(max-width:420px) and (pointer:coarse)` 被塞进容器查询导致条件恒假（触屏窄屏 44px 点按目标失效）。修复后 `prototype.css` 105,718 → 105,736 字符、`@container workbase` 45 → 46、宽度型 `@media` 残留 0、`lib/client.js` 566,004 字符、70 项测试通过；`test/prototype-css.test.ts` 增加不变量断言。

**遗留**：未做浏览器视觉回归——本机 `node_modules` 无 playwright，验收脚本依赖 `/tmp/dsh-ui-visual-checks/` 与 macOS Chrome 路径。

### 2026-11-07 · 证据库 PNG → WebP

**背景**：`docs/ui/verification/` 里 153 张 PNG 占 14.7 MB，且每次 `verify-ui.mjs` 重跑都会重新产出。

**决策**：统一转 WebP（`quality: 82`），并把生成链一起改（`docs/evidence-image.mjs` 的 `screenshotWebp()`、`docs/compress-evidence.mjs` 批量转换），否则重跑一次又回到 PNG。

**证据**：14.70 MB → 4.04 MB（−72.5%），目录 21.35 MB → 10.19 MB，152 处报告引用改 `.webp`，逐张解码验证通过；有损压缩不影响证据效力——几何走 `getBoundingClientRect`、颜色走 `getComputedStyle`，没有一处从像素取数。编码器探测顺序 `cwebp` → `magick` → `python`（本机只有 Pillow 带 WebP；注意 `C:\Windows\system32\convert.exe` 是磁盘转换工具，不是 ImageMagick）。

**遗留**：转换脚本仅在本机 Python/Pillow 路径下验证过，CI 或其他机器需要 `cwebp`。

### 2026-11-07 · 第一轮清理：废弃产物、文档腐化、死样式

**背景**：仓库里堆着会话垃圾、29 个历史 tgz、72 个类名的原型专用死样式。

**决策**：按“会话垃圾 / 可重建产物 / 证据 / 旧样式”分档，只删前两类中确证无引用的部分；证据按“是否被当前报告引用、是否属于旧版本”逐个判定。样式只剪**原型评审外壳**（`:scope.b`、`.review*` 等），不碰 `!important` 与 `:scope.c`。

**证据**：清理 ≈120.4 MB（`.trash` 41.15、`.screenshots` 38.04、`.trae-html-share-packages` 31.71、旧 tgz 5.54、worktree 3.83）+ 22 个历史文件 1,376.6 KB；`prototype.css` 110,206 → 105,718 字符（−4,488 B，行级估算的 11.3 KB 系高估，死选择器常与活选择器同行）。

**遗留**：`prototype.css` 仍有 62 个类名在 `src` 中无字面引用，但 `state-${state(p)}`、`wb-recent-${recentStyle}` 等是动态拼接，逐个核实的成本高于收益，暂不处理。
