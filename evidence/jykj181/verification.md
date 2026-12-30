# JYKJ-181 UI v1.3 整合验证记录

日期：2026-12-30

## 基线与移植提交

- 基线：`1e3a3a1`（`origin/main`、`huangw/美术应用` 起点）。
- JYKJ-176 运行资产：`21e10f9` → `26e068f`（自动合并，无冲突）。
- JYKJ-177 页面应用：`c0aa842` → `a7beda3`（4 个内容冲突，人工解决）。
- 包体积压缩配置：`12efdf9` → `f01dd04`（`esbuild.config.mjs` 冲突，人工保留 `minifySyntax` / `minifyIdentifiers`）。

本单只移植上述三个提交的 UI 资产与页面应用，不引入 `feat/jykj-177-ui-v13-apply` 祖先上的范围外功能（例如 G-02 兵种池、G-05 阵法配方、D-06 数据、F-21 规则、UI-01 星级）。

## 冲突与兼容处理

- `src/view/pages/dex.ts`：保留 `1e3a3a1` 图鉴状态和数据模型；移植 `drawUiProgress` 进度条资产；不引入分支专有的 `starRect` / `"catalog"` 状态。
- `src/view/pages/loadout.ts`：保留既有阵容槽位、自动保存、筛选和详情行为；移植筛选 chip 皮肤与空态图标；不引入分支专有的兵种池/滚动裁剪代码。`comp_drawer_panel` 从分支的兵种池抽屉适配到基线已有的全宽阵容详情抽屉（九宫 inset 32），以保持 45 应用 / 2 跳过口径。
- `src/view/pages/prep.ts`：不移入分支专有的阵法配方代码（基线无对应数据/布局）；其余已自动合入的 UI v1.3 页面绘制保留。
- `src/view/pages/reference.ts`：保留基线居中标签和无计数布局；仅套 `chip_tab_badge` 皮肤、空态图标及原有文本语义。
- `src/game/runtime.ts`：补齐基线已有的 `showPrepForCurrentRound(introHandoff, introHudShown)` 第二参数默认值 `false`，修复 `1e3a3a1` 的 4 个既有 TypeScript 错误及 4 个 E2E 超时。
- `tests/home.test.mjs`：恢复 `1e3a3a1` 的基线数据断言（4 兵种 / 3 阵法 / 11 科技）；未移除或放宽断言。

## 接入口径

- 资产清单 46 条 + U2：45 项已应用，2 项按 JYKJ-177 口径跳过。
- 跳过：`page_pill_dots`（无分页语义）、`ico_equip_ui_extra`（无数据 ID）。
- `focus_selection_states` 为程序令牌（`#FFE98A` / `#0D0A16`），不是源码字符串引用。
- `comp_drawer_panel` 适配到既有阵容详情抽屉，解决基线无兵种池界面的冲突。

## 验证结果（基线 vs 整合后）

| 命令 | `1e3a3a1` 基线 | 最终 HEAD | 结论 |
|---|---|---|---|
| `npm run typecheck` | 失败，exit 2，4 个错误（`runtime.ts` 参数数量/`introHudShown`） | **通过**，exit 0 | 既有类型错误已修复，验收 PASS |
| `npm test` | exit 1，571 tests / 561 pass / 10 fail | exit 1，579 tests / 573 pass / 6 fail | 新增失败 0；修复 4 个基线 E2E；剩余 6 项均为基线既有 |
| `npm run build:douyin` | exit 1，`assets/art/manifest.json` 大小不一致 | exit 1，`assets/map/.../zhexia_art_manifest.json` 大小不一致；已生成 `game.js` 810.3kb / map 3.5mb | 基线既有资源同步问题阻断；见下节 |
| `npm run package:check` | exit 1，构建中止后缺少已声明资源条目 | exit 1，`dist/douyin` 缺少 42 个已声明资源 | 由基线构建失败导致，非本次 UI 代码预算问题 |
| `npm run assets:check` | exit 1，目标 worktree 无 `../zzdjs_design`（首先报 `art_design/runtime/manifest.json` ENOENT） | exit 1，无同级设计源，报 `music_design/audio_manifest.json` ENOENT | 同一环境基线问题 |
| `ZZDJS_DESIGN_DIR=E:\codexProject\zzdjs_design npm run assets:check` | 未在基线单独复跑 | exit 1，在 `syncUiAssets` 通过后，因地图源数据 digest 漂移失败（`e21ad705... != b6c38a6a...`） | UI 资产同步校验通过；剩余为外部地图源漂移 |

### 剩余 6 项失败（均为基线既有）

1. `TC-POS-01 normal preposition anchors generals, fills valid formation slots and keeps deployment deterministic`（`tests/combat.test.mjs`）。
2. `E2E: first boot empty storage -> home -> AI match -> full round set -> settled reward -> replay/home`（结果 `ai_win` vs 期望 `player_win`）。
3. `A-02 resources manifest matches synced assets and generated runtime manifest`（`zhexia_art_manifest.json`：实际 612 字节 / `191d...`，manifest 期望 645 字节 / `e372...`）。
4. `A-02 resource loader loads every asset and reports missing/checksum/decode failures`（由上一项导致 48 vs 49）。
5. `A-02 build and package check include resources within category and total budgets`（由同一 manifest 大小不一致导致）。
6. `case map covers every acceptance TC and UI-AC and stays in sync with rules`（缺少 `evidence/ux03/ux03-render-summary.json`）。

## 基线资源诊断与最终构建截图

`1e3a3a1` 的 `assets/map/zhexia_huizhen_v0.1/zhexia_art_manifest.json` blob 与当前相同：612 字节、SHA-256 `191d79f34976...`，而 `config/resources.json` / `scripts/sync-assets.mjs` 期望 645 字节、SHA-256 `e372eeb67fa6...`。这是基线已有 stale 资源，本次未修改该文件。

为分离 UI 代码问题，临时将 `E:\codexProject\zzdjs_design\map_design\zhexia_huizhen_v0.1\zhexia_art_manifest.json`（645 字节，`e372...`，正是脚本硬编码期望值）放入目标 worktree 后执行：

- `npm run build:douyin`：**PASS**，`2,836,945` bytes、98 files，package SHA-256 `8217bc010a5b15eb958ed9468c7ba1ec59a6586722b77038c068678ce4f23cd0`。
- `npm run package:check`：**PASS**，同上 98 files / 2,836,945 bytes / SHA-256。

执行后已恢复目标 worktree 的基线跟踪文件，未提交该诊断性临时刷新。

以下截图由该最终 HEAD 代码的 `dist/douyin` 在临时 fake `tt` + headless Microsoft Edge 750×1334 中运行得到，诊断状态均为 `errorCount=0`、`errors=[]`：

- `evidence/jykj181/final-home.png`（SCR-01 首页）
- `evidence/jykj181/final-loadout.png`（SCR-02 阵容）
- `evidence/jykj181/final-dex.png`（SCR-03 图鉴）
- `evidence/jykj181/final-reference.png`（SCR-01-ref 资料）
- `evidence/jykj181/final-settings.png`（SCR-10 设置）

截图仅在诊断性基线资源刷新后的构建产物上生成；不声称未修复基线 stale map manifest 的干净 HEAD 可以直接构建成功。

## 未验证项

- 未在真实抖音开发者工具/真机或低端机运行；未验证真机音频、振动、键盘/剪贴板、生命周期与性能。
- 未验证所有页面/变体与真实用户字体环境；截图为 headless Edge 750×1334。
- 未发布、未登录/上传平台、未合并 main、未创建 PR。
- 原始工作区 `E:\codexProject\zzdjs` 未改动（检查时仍为 `feat/jykj-158-prep-formation-recipes`，默认 `git status --porcelain` 仍为 244 条未提交条目）。

## 远端推送状态（阻塞）

- 本地分支 `huangw/美术应用` 已完成提交，但 `git push -u origin huangw/美术应用` 失败：`remote: Permission to hwpete/czdjs.git denied to hwpete.`（HTTP 403）。
- Multica `gh` 代理仅有一个 `hwpete` 账号（fine-grained PAT）；通过其调用 GitHub Git Data API 创建本单文件 blob 返回 `Resource not accessible by personal access token`（HTTP 403）。
- 远端 `refs/heads/huangw/美术应用` 查询为 404，尚未创建。
- 解除阻塞：为该 PAT 增加 `hwpete/czdjs` 的 `Contents: Read and write` 权限后重试 push，或由有权限的人在本机执行 `git -C E:\orca_work\zzdjs\美术应用 push -u origin huangw/美术应用`。
## 回滚

- 回退本单全部提交（或按提交逐项 revert），目标基线为 `1e3a3a1`。
- 或将 `huangw/美术应用` 重置到基线：`git reset --hard 1e3a3a1`（仅在确认无需保留本单记录时执行）。