# B-08 对局匹配页（SCR-04a/04b，AI 即时匹配版）— 验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-77（B-08，父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `d7b5b3c` + 未提交阶段 8 改动（含 B-08）
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.5 SCR-04、§0.8 R14/R16、§13 U25/U46、金色纪律/匹配环）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（`SCR04-M01`–`M05`）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-04a / SCR-04b / SCR-04c 帧与样式）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（AI 本地对局入口、首版无联机）与 `字战三国_文档口径修订记录_D-04_v1.0.md`

## 结论

本地验证范围 **通过**。按 SCR-04a/04b、U25/R14/R16 交付 AI 即时匹配/入场页，承接主界面到战斗的进入事件：

- **SCR04-M01 匹配中（SCR-04a）**：顶栏 88（返回 88×88 热区 / 标题「对局匹配」/ 右侧 166×52 胶囊避让，按 R16/CSV 移除右上设置图标）；上方「对手出战阵容」3 槽「?／待定」+ 方框内虚线头像占位，下方「我的出战阵容」3 槽（沿用阵容页，头像+武将名）；上下镜像同宽同结构，只显武将名，不显装备/等级；中部匹配环 +「正在匹配对手…」+「AI 对手组建中，请稍候」；底部整行 88 次按钮「取消匹配」绘制在动画之上、不被匹配环遮挡；无底部导航/模式 tab/无「去调整」。
- **SCR04-M02 匹配成功（SCR-04b）**：AI 阵容由冻结 `generals` 表启用武将确定性抽取（`aiSeed` 默认 20261219，使用 `ai.draw` 派生流独立生成，不占用 C-09 对局流状态）；对手真实首字头像+武将名亮出，两侧「✓ 已就绪」+「我方 VS 对手」+ 提示「点击「进入战斗」立即进入 · 不点则 2 秒后自动进入」；底部唯一实底朱红「进入战斗」+ 按钮内 2s 倒计时数字/环（剩余时间按 2→1→0s 递减）。不显示假玩家昵称/段位。
- **AI 即时匹配时序**：进入后匹配阶段默认 1500ms（允许 800–1500ms，超出抛 `RangeError`，无真人等待/无匹配超时）；匹配成功帧 2 秒自动进入；点击「进入战斗」立即进入；点击与自动进入同一时刻只触发一次 `onEnterBattle`（`source: "tap" | "auto"`，`auto` 布尔值）。
- **SCR04-M05 取消匹配确认（SCR-04c）**：匹配中/成功帧点「取消匹配」或返回（含系统返回）均复用 B-09 `openConfirmScene(app, theme, "cancel-match")`：标题「取消匹配？」、说明「取消后返回主界面，不扣资源、不计败绩；可随时重新开始匹配」、默认焦点「继续匹配」、「取消并返回主界面」为非危险次按钮；点继续/×/遮罩/返回回到原匹配态。确认弹层打开期间暂停匹配/自动进入计时，继续后按原剩余时间恢复；确认后页面 `popPage()` 回主界面（主界面 `onResume` 复位匹配临时态）。
- **SCR04-M03 取消匹配**：确认取消或失败帧返回后回主界面；事件显式 `resourcesConsumed=false`、`lossRecorded=false`，页面不读写存档、不扣资源、不记败；不实现真人分支。
- **SCR04-M04 对手生成失败**：AI 阵容生成器返回失败/抛异常/配置缺失（无启用的 `generals` 行）时进入失败态：原因条 +「重试/返回」；不静默卡死、不进入战斗；「重试」回到匹配态重新生成（验证失败一次后第 2 次成功），「返回」/系统返回直接回主界面、不经过取消确认、不扣资源不计败。
- **接入与边界**：`src/main.ts` 将主界面 `onStartMatch` → `openMatchPage`（沿用主界面存档合法阵容 `selectedGeneralIds`）。进入战斗事件由宿主记录 `route=SCR-05 pending B-13/B-14 integration`（本单不提前打包 SCR-05 备战页：实测提前引入 `createPrepPage` 会使 `game.js` 增至 874,816 B 超出 800,000 B 代码预算；已改为事件交接，备战后由 B-13/B-14 接入 C-09 对局状态机）。不接联机/网络/服务端/微信/支付/广告/云存档。
- **未实现/未验证**：抖音开发者工具/真机画面、真实安全区/胶囊/字体、触控与 B-13/B-14/B-15 完整对局联调未验证；`UI-AC-02` 的「进入局内初始化、信息条完整」需在 B-13/B-14 接入后联调验证（本单已验证进入战斗事件与 2s 自动触发）。

`typecheck` 通过；`node --test tests/matchmaking.test.mjs`（10/10）；`npm.cmd test`（375/375）；`config:check`、`assets:check`、`test:map`（244 行）、`build:douyin`、`package:check`（72 files / 2,244,018 B；`game.js` 787,673 B，距 800,000 B 代码预算余量 12,327 B）全部通过；5 组状态帧 SVG/JSON 与 5 张 750×1334 PNG 已生成（本地 Canvas→SVG→Edge 无头渲染）。

## 变更范围

新增：

- `src/core/matchmaking/index.ts`：SCR-04 状态/帧/文案/尺寸/时长常量，`resolveMatchmakingStateId`/`resolveMatchFrameId`，玩家阵容解析 `resolveLineupMembers`，默认 AI 阵容 `generateDefaultAiLineup`，生成器结果归一化 `normalizeAiLineupResult`，`normalizeMatchDelayMs`/`resolveAiSeed`。
- `src/view/pages/match.ts`：`computeMatchLayout`/`drawMatch`/`hitTestMatch`/`createMatchPage`/`openMatchPage` 及布局、页面状态、事件类型。
- `tests/matchmaking.test.mjs`（10 项）。
- `scripts/render-b08-evidence.mjs`、`evidence/b08/ui/*`（5 组 SVG/PNG/JSON、`render-summary.json`）。
- `evidence/b08/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 matchmaking/match 导出。
- `src/main.ts`：`onStartMatch` → `openMatchFromHome` → `openMatchPage`；接入 `onPhaseChange`/`onEnterBattle`/`onCancelMatch` 日志与 `__matchPage__`/`__gameAutomation__.match` 探针。
- `src/view/pages/README.md`、`README.md`：追加 B-08 章节。
- `package.json`：`test:unit` 加入 `tests/matchmaking.test.mjs`。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/save/*`、`src/core/match/*`、`src/core/home/*`、其他页面、`config/*`、`src/assets/*`、`src/platform/*`；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/matchmaking.test.mjs` | 0 | tests 10, pass 10, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 375, pass 375, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,244,018 bytes, package sha256 `2b3baf95a84d40d598109b75d59ec8b8262ae3f4bbd75e53e740c5e34bddf702`）；`game.js` 787,673 B（代码预算 800,000 B） | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,244,018 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b08-evidence.mjs` | 0 | `{"outDir":"evidence/b08/ui","count":5}` | `evidence/b08/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头截图（5 个 SVG） | 0 | 5 张 PNG 均为 750×1334 | `evidence/b08/ui/*.png` |

## 状态帧与验收用例映射

| 状态 ID / 用例 | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR04-M01` 匹配中 / UI-AC-112 | `SCR-04a-SCR04-M01.svg/png` | 本地通过（真机未验证） | 上下镜像、只显武将名、对手「?／待定」在方框内；匹配环/文案；「取消匹配」整行 88 不被动画遮挡；无设置/底部导航/模式 tab/去调整。 |
| `SCR04-M02` 匹配成功 / UI-AC-112、UI-AC-02 | `SCR-04b-SCR04-M02.svg/png` | 本地通过（进入局内初始化待 B-13/B-14） | 对手亮出真实首字头像+武将名、两侧「✓ 已就绪」、我方 VS 对手、提示文案、唯一朱红「进入战斗」+2s 倒计时；点击立即/2s 自动进入均只触发一次事件。 |
| `SCR04-M03` 取消匹配 / UI-AC-112、UI-AC-52 | `SCR-01-SCR04-M03.svg/png` | 本地通过（返回主界面） | 确认取消后 `popPage()` 回主界面；事件 `resourcesConsumed=false`/`lossRecorded=false`；不读写存档；可重新匹配。 |
| `SCR04-M04` 对手生成失败 / UI-AC-112 | `SCR-04a-SCR04-M04.svg/png` | 本地通过 | 原因条+「重试/返回」；重试可恢复成功；返回/系统返回直接回主界面、不扣资源不计败；不静默卡死。 |
| `SCR04-M05` 取消匹配确认 / UI-AC-112 | `SCR-04c-SCR04-M05.svg/png` | 本地通过 | 复用 B-09 `cancel-match`：标题/说明/默认焦点「继续匹配」/非危险次按钮；继续/×/遮罩/返回回匹配态，确认后回 SCR-01；弹层打开期间暂停计时。 |
| UI-AC-06 合法可开局、无装备不匹配态 | `tests/matchmaking.test.mjs` + 复用 B-02/B-04 校验 | 本地通过（入口约束） | 匹配页只接收主界面校验后的合法 `selectedGeneralIds`；阵容解析来自冻结 `generals` 表，不引入装备/等级/不匹配态；非法阵容拦截在 SCR-01/B-02。 |
| UI-AC-52 沿用当前模式与阵容、不直接跳初始化 | `tests/matchmaking.test.mjs` + `src/main.ts` | 本地通过 | 主界面 `onStartMatch` → `openMatchPage` 传入 `selectedGeneralIds`，先进入匹配页（M01）而非直接进入预览/初始化；无二次规则确认。 |
| 无真人/联机分支 | `tests/matchmaking.test.mjs` 静态边界 | 本地通过 | `match.ts`/`core/matchmaking` 无 `tt.`/`wx.`/网络 URL/fetch/WebSocket/支付/存档调用；只有 AI 对手。 |

## 单测覆盖摘要（`tests/matchmaking.test.mjs`，10 项）

- 布局矩阵：5 组偏好（默认/大字/高对比/减少动效/组合）× 3 组安全区；顶栏 88、返回热区 88×88、胶囊避让 166×52、上下阵容同宽同结构 3 槽且头像 56 在槽内、中间框位于两阵容之间、底部动作 88 高且位于安全区内、失败帧重试/返回 ≥88 且不越界、原因条不与按钮重叠。
- 渲染文案与禁区：M01 含标题/双方标题/待定/?/匹配文案/取消匹配/己方武将名，不含进入战斗/去调整/设置/图鉴/已就绪/人机/玩家；M02 含已就绪/提示/进入战斗/2s/我方/对手/VS/我/AI/双方武将名，不含取消匹配/去调整/设置/图鉴；顶栏右缘与中部非交互；命中仅返回 back/cancel/enter-battle。
- 时序与去重：1500ms 前仍匹配，1500ms 转成功；成功帧 2s→1s 倒计时，未到 2s 不触发；到 2s 自动触发一次 auto 事件并带双方阵容 ID；后续 update 不重复；点击立即触发 tap 事件并抑制自动事件；进入后再次点击不重复。
- 取消确认（AppShell 集成）：点取消匹配打开 `confirm:cancel-match`、stateId M05、默认焦点/文案正确；确认弹层打开时时钟前推不推进匹配；点「继续匹配」关闭弹层并保留剩余 1500ms，继续走完后转成功；成功帧点返回同样进入 SCR-04c；确认「取消并返回主界面」后关闭弹层、`pageStack` 回到 `["SCR-01"]`、取消事件 `reason=confirmed`、`resourcesConsumed=false`、`lossRecorded=false`。
- 无 app 系统返回与解除：`handleBack` 打开确认、`resolveCancelConfirm(false,"back")` 回 M01、再次返回确认后 M03；取消事件不扣资源不计败。
- 失败与重试：注入生成器首次返回失败 → M04/SCR-04a、原因条、重试/返还可命中、无进入战斗文案；点重试 attempt+1 回 M01，下次 800ms 后成功；空表默认生成器失败原因为配置缺失；`handleBack` 失败态直接 `failed-return` 回主界面且无确认、无资源/战绩副作用；生成器抛异常归一为通用失败文案。
- 参数与确定性：`matchDelayMs` 800–1500 约束（非法抛 RangeError）；同 seed 默认 AI 阵容一致且 3 个不同武将；空表返回配置失败；空数组/抛异常归一化。
- 静态边界：`src/main.ts` 含 `openMatchFromHome`/`openMatchPage(app)`/`onStartMatch(event)`/`onEnterBattle(enterEvent)`/`route=SCR-05 pending B-13/B-14 integration`/`__matchPage__`；`match.ts` 与 `core/matchmaking` 不含宿主 API/网络/支付/存档/奖励调用。
- 独立页面：无 app 创建、显式 `playerGenerals` 2 人渲染、1500ms 后成功、重复 `requestCancel` 不重复打开。

## 未验证项与剩余风险

- **抖音开发者工具/真机画面**：未验证。PNG 为本地 Canvas→SVG→Edge 无头渲染（750×1334，dpr=1）；真机字体替代、真实安全区/胶囊位置、触控命中、系统返回键接入由 E-09 验证。
- **进入战斗后的局内初始化**：B-08 只触发 `onEnterBattle` 事件；`src/main.ts` 当前记录 `route=SCR-05 pending B-13/B-14 integration`，未替换/加载备战页（避免 B-08 打包 SCR-05 超出代码预算）。`UI-AC-02` 的「进入局内初始化、信息条完整」及 B-13/B-14/B-15 全链路需在后续子单联调并以 E-09/T-01 复核。
- **代码预算余量偏紧**：`game.js` 787,673 B / 800,000 B，仅余 12,327 B。B-13/B-14/B-16 等后续页面与 C-08/C-10/C-11 接入前必须评审打包体积（拆分/裁剪/延迟加载或调整预算需走变更确认，不得本单擅自修改构建配置）。
- **AI 阵容组成**：冻结 `generals` 表当前仅 3 名启用武将（关羽/张飞/诸葛亮），因此 AI 与玩家阵容都会从这 3 名中抽取，允许同名；后续配置扩充武将后自动生效，不需要改页面。生成器当前只读取 `generals` 表启用行，不读取对手私有资源/兵营，不构成 AI 决策（C-08 负责决策策略）。
- **失败语义**：默认生成器仅在配置缺失/空时失败；运行期「AI 阵容生成异常」通过注入生成器或未来接入真实生成链路时体现，已由测试覆盖失败与重试路径。
- **提交状态**：本单改动尚未提交/推送；阶段 8 父任务收口时按授权统一提交。

## 回滚方式

删除 `src/core/matchmaking/`、`src/view/pages/match.ts`、`tests/matchmaking.test.mjs`、`scripts/render-b08-evidence.mjs`、`evidence/b08/`；移除 `src/view/pages/index.ts` 中 matchmaking/match 导出块；从 `package.json` 的 `test:unit` 移除 `tests/matchmaking.test.mjs`；回退 `src/main.ts` 到阶段 7 版本（移除 `openMatchFromHome`/`openMatchPage`/`__matchPage__` 与 `onStartMatch` 接入）；删除 `README.md` 与 `src/view/pages/README.md` 的 B-08 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **B-13（JYKJ-81）/ B-14（JYKJ-82）/ B-15（JYKJ-84）**：将 `main.ts` 的 `onEnterBattle` 接入 SCR-05 备战页与 C-09 对局状态机（`aiGeneralIds`/`playerGeneralIds` 可作为 `createMatch` 的双方出战武将），并核对 `game.js` 代码预算。
- **C-08（JYKJ-78）**：AI 决策与阵容生成可复用 `matchmaking` 的 AI 阵容结果或替换 `aiLineupGenerator`，但需保持只读公开信息约束。
- **E-09（JYKJ-85）/ T-01（JYKJ-86）**：抖音开发者工具与真机核验 SCR-04 画面、安全区/胶囊、88 热区、取消确认与 2s 自动进入时序；复核包体预算。
