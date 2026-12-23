# F-16 去掉锁定后每轮结果展示与 2s Reveal 等待（方案 A）验证记录

- 日期：2026-12-23
- 工单：JYKJ-120 / F-16（HuangWei 确认方案 A）
- 基线：`main` 分支；本任务单独提交
- 范围：SCR-07 等待态保留、移除 SCR07-W02「本轮结果」展示与 2s Reveal 等待；C-09 双方锁定后直接进入战斗；文档/测试/本地渲染与本地时序证据同步。`mode_params.reveal_seconds=2` 作为冻结配置值保留以维持 `config_version`/回放摘要兼容，配置管线未改。

## 变更文件

| 模块 | 文件 | 变更 |
|---|---|---|
| C-09 状态机 | `src/core/match/index.ts` | `enterReveal` 取消 2s `reveal` 阶段等待：双方锁定后构建公开摘要并立即 `startBattle`；移除 `revealStartedAt/revealEndsAt` 与 `processDue` reveal 分支；`lock_wait→battle` 在 1s AI 锁定时刻直接发生；订单顺序、随机流、战斗 tick/摘要/结果不变 |
| 公开视图 | `src/core/reveal/index.ts` | 仅保留等待态 `SCR07-W01` 文案、公开快照视图 `buildLockRevealView` 与墙血/状态字段；移除 `SCR07-W02`、`本轮结果/新兵入场/召出武将/科技选择` 数据与 `跳过展示/展示结束自动进入战斗` 文案 |
| SCR-07 页面 | `src/view/pages/lock-reveal.ts` | 移除结果面板绘制（`drawRevealOverlay`/`drawRevealSideBlock`/换行布局）、跳过展示热区与 `onSkipReveal`；等待帧与返回/设置保留；`lock_wait→battle` 转移只触发一次 `onEnterBattle`；modal 仍只绘制备战背景（F-13 口径） |
| 运行时 | `src/game/runtime.ts` | 移除 `onSkipReveal` 选项与 `phase=reveal` 路由分支；AI 锁定后由 C-09 直接进入战斗，战斗页 0.5s 入场淡入承接（不展示数据、不阻断输入、不计入 13s/130 tick） |
| 测试 | `tests/match.test.mjs`、`tests/lock-reveal.test.mjs`、`tests/flow-e2e.test.mjs`、`tests/battle.test.mjs` | 更新时序/状态断言；新增 F-16：AI 1s 锁定后直接战斗、无 reveal 阶段/结果面板/2s 空等、自动锁定与显式同刻锁定战斗摘要一致、等待视图/结果无私有信息、无结果文案静态边界 |
| 文档 | `README.md`、`src/core/match/README.md`、`src/view/pages/README.md`、`sys_design/` 副本与 `E:\codexProject\zzdjs_design` 设计文档 | 系统设计 §2.2/§6、开发规格 §6.1–§6.4 与 `reveal_seconds` 参数、UI 状态表（删除 `SCR07-W02`、更新 `SCR07-W01`）、UI 设计规格 §5.8 与 UI-AC-16、验收用例 TC-UI-01/02 与 `tests/case-map.csv` 同步为 F-16 口径 |
| 证据 | `evidence/f16/timing.json`、`evidence/b13/ui/SCR-07a-SCR07-W01.*`、`evidence/b13/ui/render-summary.json` | 新增本地时序证据脚本 `scripts/f16-timing-evidence.mjs`；重新生成等待帧渲染；删除旧的 `SCR-07b-SCR07-W02` 渲染与旧公开帧证据 |

## 本地时序证据（`node ./scripts/f16-timing-evidence.mjs` → `evidence/f16/timing.json`）

- 手动锁定：1000ms `lock_wait`（`aiLocked=false`，剩余 29000ms）→ 1999ms 仍 `lock_wait` → 2000ms（满 1s）AI 锁定并直接 `battle`（`aiLocked=true`，`remainingMs=13000`，`hasRevealSummary=true`，`revealPhaseSeen=false`）；`battleStartedAt=2000`、130 tick、13000ms；15000ms 进入第 2 轮 `prep`。
- 订单：只有 `player lock`（tick 10）与 `ai lock`（tick 20）两条，无额外 reveal 订单；超时路径订单仍为 `[300, 310]` tick（超时标志不变）。
- 超时锁定：30000ms 玩家超时 → `lock_wait`（AI 未锁）→ 30999ms 仍 `lock_wait` → 31000ms AI 超时锁定并直接 `battle`；43999ms 仍战斗 → 44000ms 进入第 2 轮 `prep`。
- 前后台/延迟返回：玩家 1000ms 锁定，9000ms 返回时 AI 锁定并直接 `battle`（从 9000ms 起完整 13000ms，至 22000ms 结束进下一轮），不重置 1s 延迟、无 2s 等待。
- AI 先锁：500ms AI 锁定、800ms 玩家锁定 → 800ms 直接 `battle`。
- 确定性对照：自动锁定（2000ms 战斗）与 1999ms 显式锁定（1999ms 战斗）的 `result` 与 64 位 `digest` 一致（`sameDigest=true`、`sameResult=true`），证明移除 reveal 不改变随机流/战斗结果/回放摘要。

## 本地渲染证据

- `node ./scripts/render-b13-evidence.mjs` → `evidence/b13/ui/SCR-07a-SCR07-W01.{svg,json}` 与 `render-summary.json`（count=1，仅等待态）。
- 删除 `SCR-07b-SCR07-W02.{svg,png,json}`；`tests/lock-reveal.test.mjs` 静态边界断言源码中不再存在 `本轮结果/新兵入场/召出武将/科技选择/跳过展示/SCR07-W02` 等文案与状态。
- 本地渲染为 Canvas→SVG 逻辑视口 750×1334（安全区 44/34），非抖音开发者工具/真机截图。

## 门禁实际执行结果

| 命令 | 退出码 | 结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | PASS，无类型错误 |
| `npm.cmd test` | 0 | PASS（522 tests / 522 pass / 0 fail） |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.1，35 artifacts，content sha256 `9d04afee0eb8939d9f7ffaebb89621557527a3e3192d37b6a6e4b2d5593505c9`） |
| `npm.cmd run assets:check` | 0 | PASS（49 resources / 1,368,025 bytes / audio 975,348 bytes） |
| `npm.cmd run build:douyin` | 0 | PASS（72 files / 2,632,121 bytes，package sha256 `c90fc644b9c2899fa2db0cd452cdef0d1e26a3e5e0cb07d9702af8e11cb1c4a9`） |
| `npm.cmd run package:check` | 0 | PASS（同上包体与摘要） |

## 未验证项

- 抖音开发者工具/真机的实际过渡观感（0.5s 入场淡入帧率、输入不阻断）、AI 锁定 1s 与真实音频/振动时序：**未验证**（本地仅固定时钟/模拟调度验证）。
- 真机截图/录屏：**未采集**（本地渲染证据为逻辑视口 SVG；真机由 E-09/T-01 承接）。
- 前后台真实切换与杀进程：**未验证**（仅本地 `onAppHide/onAppShow/handleProcessKilled` 测试覆盖）。

## 回滚

- 单独回滚 F-16 提交即可恢复 2s Reveal 等待与 SCR-07 结果面板、文档与测试；未改配置数据/存档结构/随机流。
