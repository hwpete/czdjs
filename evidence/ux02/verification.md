# B-03R / UX-02 图鉴页体验优化验证记录（JYKJ-124）

## 范围

- 任务：按 HuangWei 评审结论实施 **JYKJ-122 / UX-02 方案 B**：SCR-03a/03b 图鉴页 3 列竖屏网格 + 详情/解锁闭环 + 状态化提示 + 筛选/排序 + 滚动 + 大字/高对比适配。
- 本单只改图鉴页视图/视图模型、相关测试、文档与证据；未改玩法规则、配置数值、存档 schema、其他页面布局；未新增依赖/美术资源。
- 冻结配置版本：`config_version=2.0.2`；仅 AI 本地、仅抖音范围不变。

## 变更文件

- `src/core/dex/index.ts`：新增 `DEX_STATUS_FILTERS`/`DEX_SLOT_FILTERS`/`DEX_SORT_*` 与提示/空态常量；`buildDexView` 支持状态筛选、装备槽位筛选、稳定「解锁优先」排序、Tab 已拥有/总数摘要、状态计数、条件提示文案（可解锁 N 项 / 距解锁最近 / 本页已集齐 / 已筛选已拥有 / 无结果）、无结果标记与状态行 `SCR03-D07/D08`；条目新增 `fragmentCardText`、`fragmentDetailText`、`subInfoText`、`badgeText`、装备 `equipped`（只读 `save.loadout.equipment_by_general`）；详情碎片显示真实数量与溢出、`threshold<=0` 不显示分数进度；新增 `createEmptyDexView` 供配置错误兜底。`resolveDexState`/`unlockDexEntry` 口径不变（仍只追加 `unlocked`、不扣碎片、不改阵容/装备）。
- `src/view/pages/dex.ts`：布局/绘制/命中/页面状态机改版——顶栏无返回 + 居中「图鉴」+ 右侧收集；Tab 文案已拥有/总数；状态筛选行 + 排序行；装备槽位筛选行；56 高条件提示条；3 列 3:4 网格（231.33×308.44、默认可见 2 行/6 格、>6 项拖动滚动、阈值 >12px、边界钳制、滚动指示、切 Tab/筛选/排序/清除筛选回顶）；三态视觉（未解锁虚线+保留灰名；可解锁静态 3px 朱红+底部主按钮「解锁」，无角标/旧胶囊/循环发光；已拥有墨绿状态胶囊+未上阵/已装备）；卡片底部 88 高动作条带、主体点开详情底部抽屉（宽 750、最大约 72% 高、内容滚动裁剪、关闭命中 88/视觉 56、底部 88 主按钮按状态解锁/前往阵容/仅关闭）；直接解锁（无确认弹窗、无 toast）+ 一次性高亮 ≤350ms（reducedMotion 关闭）+ 3.5s 页内提示「X 已解锁，可前往阵容调整 ›」（整条可点 → 关闭抽屉并 `navigateTo("lineup")`）；保存失败页内失败提示、状态不变、可重试；无结果「清除筛选」、空池「暂无可收集项」+「返回」、配置错误「图鉴数据未就绪」+「返回」（`createDexPage` 捕获 `createDexCatalog` 异常，不崩溃）；所有字号/行高取 `theme.typography`/`theme.lineHeight`。
- `src/view/pages/index.ts`：更新图鉴导出（移除 `DEX_HINT_TAG`/`DEX_UNLOCK_CAPSULE`/`DEX_UNLOCK_FLAG`；新增 `computeDexDetailLayout`/`hitTestDexDetail`/新常量与类型）。
- `tests/dex.test.mjs`：重写/新增 21 项测试，覆盖三态/碎片与溢出/Allow empty、筛选与稳定排序/提示、3 列布局与大字高对比不重叠、渲染文案、Tab 重置与不写存档、筛选交集/无结果/清除、卡面/详情直接解锁与无确认弹窗、失败与重试、reducedMotion、提示条点击（含抽屉打开时）、滚动/阈值/裁剪命中/回顶、空池/配置错误兜底、详情抽屉限高/滚动/大字、`openDexPage` AppShell 集成。
- 文档同步：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`：§5.4 重写为 R25；新增 §0.17 R25 记录；更新屏幕清单 SCR-03、§0.16 U36、ST-48、DexCell、UI-AC-08/113，并新增 UI-AC-132；§14.2 新增 R25 未验证；§15 交接新增 R25。
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`：SCR-03 D01–D05 更新、D06 保留历史、新增 D07–D12（筛选排序/无结果/解锁成功/失败/详情抽屉/配置错误）。
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md`：新增 `TC-UI-09`（SCR-03 UX v0.2）。
  - `scripts/build-test-map.mjs`：新增 B-03R（JYKJ-124）映射、UI-AC-08/113/132 覆盖说明与 `TC-UI-09` 覆盖；`tests/case-map.csv` 重新生成（247 行：115 TC + 132 UI-AC）。
  - `README.md`、`src/view/pages/README.md`：B-03R 实现与验证说明。
  - `evidence/f04/verification.md`：追加 R25 修订说明（不重写历史），标注图鉴解锁确认弹窗已从保留清单移除。
- 证据脚本/产物：`scripts/render-ux02-evidence.mjs`、`evidence/ux02/*.svg`（14 场景）、`evidence/ux02/ux02-render-summary.json`、本文件。
- 旧 `evidence/b03/ui/*` 与 `evidence/b03/verification.md` 保留为 4 列/确认弹窗旧版历史证据，不再作为新版依据。

## 本地渲染证据（750×1334，`evidence/ux02/`）

生成命令：`node scripts/render-ux02-evidence.mjs`（退出码 0）。
产物：14 个 750×1334 SVG + `ux02-render-summary.json`（含每场景文本断言、状态与几何）。

| 文件 | 场景/关键状态 |
|---|---|
| `ux02-01-default-three-states.svg` | 默认武将页：3 列 3:4（231.33×308.44）、三态、Tab 1/3、2/4、条件提示「可解锁 1 项 · 点「解锁」或卡片看详情」 |
| `ux02-02-equipment-slots-equipped.svg` | 装备页：槽位筛选行（全部/武器/盔甲）、`武器 · 关羽`、`已拥有 · 已装备`、`可解锁 2 项…` |
| `ux02-03-filter-status-sort.svg` | 未解锁筛选 + 解锁优先排序、提示「距解锁最近：诸葛亮 2/5（还差 3 片）」 |
| `ux02-04-no-result-clear.svg` | 装备「可解锁∩盔甲」无结果：`当前筛选无可收集项` + `清除筛选` |
| `ux02-05-detail-locked.svg` | 未解锁详情底部抽屉：`碎片进度 2/5`、`还需 3 片碎片解锁`、仅关闭 |
| `ux02-06-detail-unlockable.svg` | 可解锁详情抽屉：`碎片进度 5/3 · 多余 2 片保留`、主按钮「解锁」+「关闭」 |
| `ux02-07-detail-owned.svg` | 已拥有详情抽屉：`已拥有 · 未上阵`、主按钮「前往阵容」+「关闭」 |
| `ux02-08-unlock-success.svg` | 直接解锁成功：卡面切已拥有、高亮、提示条 `张飞 已解锁，可前往阵容调整 ›`，无弹窗/toast |
| `ux02-09-unlock-failure.svg` | 写档失败：提示条 `保存失败：quota exceeded，未解锁`、卡仍可解锁、无弹窗 |
| `ux02-10-empty-pool.svg` | 空池：`暂无可收集项` + `返回` |
| `ux02-11-config-error.svg` | 配置错误：`图鉴数据未就绪` + `返回`，不崩溃 |
| `ux02-12-large-text-high-contrast.svg` | 大字 1.25× + 高对比 + 减少动效：仍 3 列、布局断言无重叠 |
| `ux02-13-grid-scroll.svg` | 12 项（4 行）拖动滚动：`scrollOffset=500 / maxScroll=529.76`，可见 9 格（含下一行露边）、滚动指示、`将8` 可达 |
| `ux02-14-large-detail-scroll.svg` | 760 逻辑高 + 大字详情抽屉：`detailScroll=80 / maxScroll=142.44`，内容可滚动 |

`ux02-render-summary.json` 默认页几何：`gridColumns=3`、`cellWidth=231.3333`、`cellHeight=308.44`、`visibleRows=2`、`tabHeight=88`、`hintHeight=56`。

## 命令与结果（实际执行）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `node scripts/render-ux02-evidence.mjs` | 0 | 生成 14 个 SVG + `ux02-render-summary.json`，所有 expectedTexts 断言通过 |
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/dex.test.mjs` | 0 | tests 21 / pass 21 / fail 0 |
| `npm.cmd test` | 0 | tests 540 / pass 540 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2,663,369 bytes，sha256 `a17502f8421339fb5e6e3e4b5c73eeb14cde13b982f481c2de575de5b52b3cc0`） |
| `npm.cmd run package:check` | 0 | PASS（72 files，2,663,369 bytes，sha256 同上） |
| `npm.cmd run test:map:build` / `test:map` | 0 | 247 rows（115 TC + 132 UI-AC），check PASS |

## 验收对照（任务出口）

1. 3 列 3:4 网格、默认可见 2 行/6 格、>6 项纵向滚动且不误触、切 Tab/筛选回顶、底栏/安全区不遮挡：已由布局断言、滚动测试与 `ux02-01/13` 证据覆盖。
2. Tab 已拥有/总数（`武将 2/3`/`装备 1/4`）与右上收集：已覆盖；无解锁项不再显示旧固定提示，条件提示按优先级生成。
3. 三态可辨不只靠颜色；可解锁静态 3px 朱红 +「解锁」主按钮、无角标/旧胶囊/循环发光；未解锁保留灰名；已拥有「未上阵/已装备」；详情真实碎片与溢出：已覆盖。
4. 三态卡均可进详情抽屉；卡面解锁/详情解锁直接生效、无弹窗/toast、不扣碎片、不改阵容/装备；成功高亮 + 页内提示可点前往阵容；失败页内反馈且状态不变可重试：已覆盖。
5. 筛选/排序（状态、装备槽位、默认/解锁优先稳定）、无结果清除、会话态不落盘：已覆盖。
6. 大字仍 3 列不重叠、高对比可辨、减少动效无高亮/循环动画；空池/配置错误返回兜底；无标题返回键：已覆盖。
7. `typecheck`/`test`/`build:douyin`/`package:check` 全部通过；UI 规格/R25/CSV/验收/证据同步；本地提交完成（`git log -1` 查看，提交信息 `feat: B-03R dex UX v0.2 (3-col grid, filters, detail drawer, direct unlock)`）。
   - **推送未完成**：本机访问 `github.com:443` 失败（`Failed to connect to github.com port 443 after 21119 ms: Couldn't connect to server` / 此前 `Recv failure: Connection was reset`），`git push origin main` 退出码 128；`main` 本地领先 `origin/main` 3 个提交（含本单），待网络可用时推送。
   - 设计基线目录 `E:\codexProject\zzdjs_design` 不在本仓库内，已在本地共享目录更新，不随本仓库提交。

## 未验证项与剩余风险

- **未验证（真机/抖音开发者工具）**：真机触控热区与按压缩放、网格拖动滚动手感/惯性/误触、详情抽屉拖拽滚动与遮罩关闭、返回键路径；真机大字/高对比/减少动效的观感、色觉与对比度。
- **未验证**：胶囊避让与顶部/底部安全区沿用现有 `layoutTitleBar`/`computeSafeAreaInsets`，真机 `tt.getMenuButtonLayout`/圆角实测未采集。
- **已知边界**：默认数据（3 武将/4 装备）无需滚动；超过 6 项时网格底部露出下一行一部分作为滚动暗示并同时显示滚动指示（测试稳定）；筛选/排序/滚动状态仅会话内存在，离开重进恢复默认。
- **回滚方式**：本单只改图鉴页与相关文档/测试/证据，可单独 `git revert` 本单提交恢复 4 列/确认弹窗旧实现；不涉及配置、数值或存档 schema 迁移。

## 不包含/明确不做（确认）

- 未改玩法规则、掉落/碎片/阈值/权重/经济/阵容/装备规则；未扣碎片；未自动替换阵容或装备；未改存档 schema。
- 未新增确认弹窗/toast；已移除图鉴解锁确认弹窗；未恢复 4 列；未新增搜索/收藏/分享/里程碑/稀有度；未新增美术/图标资源/依赖；未改其他页面布局。
- 仅 AI 本地、仅抖音范围不变。
