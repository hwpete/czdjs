# JYKJ-181 UI v1.3 整合与抖音构建验证记录

日期：2026-12-30

## 基线与提交

- 基线：`1e3a3a1`（`origin/main`、`huangw/美术应用` 起点）。
- JYKJ-176 运行资产：`21e10f9` → `26e068f`。
- JYKJ-177 页面应用：`c0aa842` → `a7beda3`（4 个内容冲突，人工解决）。
- 包体积配置：`12efdf9` → `f01dd04`。
- 首轮验证记录：`b39a5b6`。
- 后续修复：提交 `.gitattributes` 与 `zhexia_art_manifest.json` 原始字节保全，解决抖音构建被 map manifest 大小/SHA 不一致阻断的问题。

本单只移植 UI 资产与页面应用，不引入 `feat/jykj-177-ui-v13-apply` 祖先上的范围外功能（G-02 兵种池、G-05 阵法配方、D-06 数据、F-21 规则、UI-01 星级等）。

## 冲突与兼容处理

- `src/view/pages/dex.ts`：保留 `1e3a3a1` 图鉴状态与数据模型；移植 `drawUiProgress`；不引入分支专有的 `starRect` / `"catalog"`。
- `src/view/pages/loadout.ts`：保留既有阵容槽位、自动保存、筛选和详情；移植 chip 皮肤与空态图标；不引入分支专有的兵种池/滚动裁剪。`comp_drawer_panel` 适配到基线已有的全宽阵容详情抽屉（九宫 inset 32）。
- `src/view/pages/prep.ts`：不移入基线不存在的阵法配方代码；其余 UI v1.3 页面绘制保留。
- `src/view/pages/reference.ts`：保留基线居中标签布局；套 `chip_tab_badge` 皮肤、空态图标及原有文本语义。
- `src/game/runtime.ts`：补齐 `showPrepForCurrentRound(introHandoff, introHudShown)` 第二参数默认值 `false`，修复基线 4 个 TypeScript 错误及 4 个 E2E 超时。
- `tests/home.test.mjs`：恢复 `1e3a3a1` 的基线数据断言；未移除或放宽断言。

## 接入口径

- 46 条资产清单 + U2：**45 项已应用、2 项按 JYKJ-177 口径跳过**。
- 跳过：`page_pill_dots`（无分页语义）、`ico_equip_ui_extra`（无数据 ID）。
- `focus_selection_states` 为程序令牌（`#FFE98A` / `#0D0A16`）。
- `comp_drawer_panel` 适配到既有阵容详情抽屉。

## map manifest 构建修复

基线 `assets/map/zhexia_huizhen_v0.1/zhexia_art_manifest.json` 在设计源中为 645 字节、SHA-256 `e372eeb67fa6b805548bd540ef452f65491e711c27a858002c4fb9320edbe7e4`（CRLF 原始字节，也是 `config/resources.json` 与 `scripts/sync-assets.mjs` 的期望值）。原仓库因全局 `text=auto eol=lf` 将其归一化为 612 字节 / `191d79f34976...`，导致 `build:douyin` / `package:check` / 3 项 A-02 资源测试失败。

修复：为该文件在 `.gitattributes` 指定 `-text`，并以设计源的原始字节提交。暂存 blob 实测：

- bytes：`645`
- SHA-256：`e372eeb67fa6b805548bd540ef452f65491e711c27a858002c4fb9320edbe7e4`
- `git ls-files --eol`：`i/crlf w/crlf attr/-text`

该修复保证干净检出仍保留期望字节，不依赖临时文件或手工同步。

## 验证结果（基线 → 最终提交）

| 命令 | `1e3a3a1` 基线 | 最终提交 | 结论 |
|---|---|---|---|
| `npm run typecheck` | exit 2，4 个 `runtime.ts` 错误 | **PASS，exit 0** | 新增 0；基线 4 个已修 |
| `npm test` | 571 tests / 561 pass / 10 fail | 579 tests / **576 pass / 3 fail** | 新增失败 0；基线 7 项已修，剩余 3 项均为基线既有 |
| `npm run build:douyin` | exit 1，`assets/art/manifest.json` 不一致 | **PASS**，`game.js` 810.3kb，98 files，2,836,945 bytes | 抖音开发工具所需包体可完整生成 |
| `npm run package:check` | exit 1（构建中止） | **PASS**，98 files，2,836,945 bytes，SHA-256 `8217bc010a5b15eb958ed9468c7ba1ec59a6586722b77038c068678ce4f23cd0` | 包体预算和文件白名单通过 |
| `npm run assets:check` | exit 1，目标 worktree 无 `../zzdjs_design` | exit 1，无默认同级设计源（报 `music_design/audio_manifest.json` ENOENT） | 环境基线限制，与抖音包构建无关 |
| `ZZDJS_DESIGN_DIR=E:\codexProject\zzdjs_design npm run assets:check` | 未单独复跑 | exit 1，`syncUiAssets` 通过后在外部地图源 digest 漂移处失败（`e21ad705... != b6c38a6a...`） | UI 资产同步校验通过；剩余为外部设计源漂移 |

### 剩余 3 项测试失败（均为基线既有）

1. `TC-POS-01 normal preposition anchors generals, fills valid formation slots and keeps deployment deterministic`（`tests/combat.test.mjs`）。
2. `E2E: first boot empty storage -> home -> AI match -> full round set -> settled reward -> replay/home`（结果 `ai_win` vs 期望 `player_win`）。
3. `case map covers every acceptance TC and UI-AC and stays in sync with rules`（缺少 `evidence/ux03/ux03-render-summary.json`）。

## 抖音开发工具可运行证据

最终 `build:douyin` 生成的项目目录为 `dist/douyin`，已确认：

- `dist/douyin/project.config.json` 存在
- `dist/douyin/game.js` 存在
- `dist/douyin/assets/art/ui-v13/atlas/*.png`：25 张图集
- `dist/douyin/config/resources.json`：26 项 UI v1.3 资源记录
- `dist/douyin/assets/map/.../zhexia_art_manifest.json`：645 字节、SHA-256 `e372...`

在 headless Microsoft Edge 750×1334 中运行最终 `dist/douyin`（临时 fake `tt`），诊断均为 `errorCount=0`、`errors=[]`：

- `evidence/jykj181/final-home.png`（SCR-01 首页）
- `evidence/jykj181/final-loadout.png`（SCR-02 阵容）
- `evidence/jykj181/final-dex.png`（SCR-03 图鉴）
- `evidence/jykj181/final-reference.png`（SCR-01-ref 资料）
- `evidence/jykj181/final-settings.png`（SCR-10 设置）

抖音开发者工具应打开 **`dist/douyin` 目录**（不是仓库根目录或 `platform/douyin`）。打开后若仍显示旧画面，请先重新执行 `npm ci` 与 `npm run build:douyin` 并重新编译/清缓存。

## 远端推送

`huangw/美术应用` 已推送到 `origin`（`https://github.com/hwpete/czdjs.git`），并设置 upstream。最终修复提交推送后，远端 ref 与本地 HEAD SHA 一致。

## 未验证项

- 未在真实抖音开发者工具/真机或低端机上人工验收（本轮仅完成可构建包体与 headless 运行证据）。
- 未验证真机音频、振动、键盘/剪贴板、生命周期、性能及所有页面变体。
- 未合并 main、未创建 PR、未发布。
- 原始工作区 `E:\codexProject\zzdjs` 未改动。

## 回滚

- 回退本单提交，或将 `huangw/美术应用` 重置到 `1e3a3a1`（仅在确认无需保留本单证据时）。