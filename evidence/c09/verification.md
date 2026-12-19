# C-09 回合状态机（AI 本地版） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-76（C-09，父任务 JYKJ-44 / CZDJS-0008，阶段 7）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `bc7c17c`
- 设计基线：
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md` §6.1 顶层状态机、§6.2 回合子状态机、§6.4 超时与默认项、§6.5 边界与失败态、§6.6 资源事务、§6.7 科技选择判定
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md` §2.2 固定回合流程（15s/2s/13s）、系统中断口径、§6.3 信息可见性
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md` `TC-TECH-01`（提前锁定原子提交科技）、`TC-UI-01`（备战常驻信息）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_数据文档_v2.0.md` `prep_seconds=15`、`reveal_seconds=2`、`battle_max_seconds=13`、`rounds_total=10`、`lock_tech_commit=atomic_confirm_plus_tech`、`general_spawn_wait_queue=true`

## 结论

本地逻辑验证范围 **通过**。交付 AI 本地对局纯逻辑状态机 `src/core/match/index.ts`：

- **状态转移**：`MatchInit → RoundStart → Prep → LockWait → Reveal → Battle → RoundCheck → (RoundStart | Settle)`，`Prep/LockWait/Reveal/Battle/RoundCheck` 可 `Abort → Settle`；`settle` 为终态。阶段转移写入 `transitions` 并触发 `phase` 事件。
- **固定时长**：`createMatchConfig` 严格校验 `prep_seconds=15`、`reveal_seconds=2`、`battle_max_seconds=13`（130 tick × 100ms）、`rounds_total=10`、`tech_interval_rounds=3`；倒计时按真实毫秒推进，`remainingMs/remainingSeconds` 暴露给 UI。
- **回合开始**：首轮按 C-04 初始值发 58 金（30+28）、兵营不补字、田位空；第 2 轮起调用 C-04 `advanceRound` 发 28 金 + 科技军费加成并结算到期屯田。第 3/6/9 轮在 `round_start` 用 `player.tech` / `ai.tech` 独立流为双方抽取三选一。
- **提前锁定原子提交（TC-TECH-01）**：`lock(side, now)` 在同一同步事务内先对未确认科技执行 `commitPendingTechAndApplyResources`（有暂选取暂选、无暂选取默认项），再写入锁定与 `lock` 订单；已确认科技 `applied=false, alreadyConfirmed=true`，不重复写 `selected`/护盾/资源，不重复记录 `tech_confirm`。测试断言暂选提交后的科技状态和 C-07 资源效果与 `applyTechResourceEffects` 期望一致。
- **超时默认**：到截止点（`now >= prepDeadlineAt`）按截止时刻结算；双方均未锁定时同帧超时从 `Prep` 直接进入 `Reveal`；一方已锁时经 `LockWait` 进入 `Reveal`。科技暂选优先、否则默认项，订单标记 `timeoutLock=true` / `defaultChoice`（默认项为 true、暂选为 false）。到点后所有新操作返回 `WRONG_PHASE`（已锁定等待方返回 `SIDE_LOCKED`）。
- **AI 先锁/锁定等待**：AI 锁定后玩家仍保持 `Prep` 并可用满剩余时间；玩家锁定后进入 `LockWait`，玩家不可操作、AI 仍可备战/确认科技直到锁定或超时；双方锁定后 `Reveal` 从第二方锁定时刻开始，持续 2 秒。
- **公开与战斗衔接**：`Reveal` 只公开本轮新增部队/武将/生效科技结果（`reveal` 摘要，不含兵营/金币等私有信息）；`Reveal` 结束立即用 C-05 `CombatEngine.runRound({ round, finalRound: round >= roundsTotal })` 模拟本轮并保存逐 tick `CombatTickResult` 与摘要；`Battle` 阶段持续 `ticks × 100ms`（满 130 tick = 13 秒，破墙/判平提前结束）；未入场/待入场队列与战场状态由 C-05 跨轮保留；战斗结束后按存活结果同步 `SideResourceState.units`（阵亡走 C-04 `applyDeaths`，存活更新 `status/cell`），并把护盾剩余量同步回 `SideTechState`。
- **终局**：第 10 轮结束按 C-05 `final_ratio`/`ratio_draw` 结算；破墙/双墙同破提前结算。`getResult()` 给出 `outcome/winner/reason/round/rewardsEligible/countsStats/writesFirstWin/resumeOnNextLaunch`；仅 `player_win` 可发奖/写首胜。测试中空编队 10 轮自然结算为 `draw/ratio_draw`，无奖励。
- **异常退出与杀进程**：`abort("quit"|"exception", now)` 经 `Abort → Settle`，结果为 `aborted`，不发奖、不计战绩、不写首胜、不清养成；`handleProcessKilled(now?)` 在活动阶段立即作废为 `process_killed`、`resumeOnNextLaunch=false`、不自动恢复；再次 abort 或动作返回 `MATCH_ENDED`。
- **前后台**：`onAppHide(now)` 只记录隐藏并继续计时；`onAppShow(now)` 按经过时间调用 `update(now)`，从原截止时刻补结算超时、公开、战斗与后续轮次，不暂停倒计时、不干预模拟 tick。测试覆盖隐藏 4s 回前台剩余 5s、隐藏跨过备战截止点回前台已自动公开并进入战斗、以及跨多轮回前台仍在第四轮战斗。
- **动作与订单**：`recruit/deploySlot/recruitFarmer/refreshSlot` 复用 C-04 事务，失败不扣资源/不记录订单；双方随机流独立；订单记录与 E-07 `ReplayOrder` 结构兼容（`seq` 全局递增、每方 `confirmSeq` 严格递增、`round` 不递减、payload canonical 可序列化），并用 `validateReplay` 验证通过。
- **UI 数据面（TC-UI-01）**：`getState()` / `getSideState("player")` 暴露回合/阶段/倒计时/双方墙血与护盾/己方金币/粮食/兵营占用/待入场单位/锁定态，供 B-10/B-13/B-14 按 UI 状态表映射；`TC-UI-02` 属加载页展示双方武将与「折峡回阵」（B-01/B-08 承接），不在状态机范围内，本单未改加载页。
- **隐私边界**：`getState()` 公开快照不包含兵营/金币/科技选项/AI 私有字段；`getSideState(side)` 只含该方私有信息；`reveal` 摘要仅结果不含私有资源。UI 使用 `player` 视图，C-08 AI 使用 `ai` 视图。
- **确定性**：固定 `matchSeed` + 相同动作序列两次运行，订单、第 1 轮战斗摘要与资源结果完全一致。

## 变更范围

新增：

- `src/core/match/index.ts`：C-09 配置校验、对局控制器、状态机、计时/超时、原子锁定与科技提交、C-04/C-05/C-07 集成、订单记录、公开/侧方快照、前后台/杀进程/退出处理。
- `src/core/match/README.md`：接口、状态转移、规则口径、下游衔接与已知边界。
- `tests/match.test.mjs`（16 项）。
- `evidence/c09/verification.md`（本文件）。

修改：

- `package.json`：`test:unit` 加入 `tests/match.test.mjs`。
- `README.md`：追加 C-09 说明。

未修改：`config/*`、`src/platform/*`、`src/view/*`、其他 core 模块与页面；未新增依赖。`.opencode/`、`attachments/` 与其他阶段 7 并行改动（`src/core/formation/`、`src/core/home/`、`src/view/pages/home.ts` 等）未纳入本单交付。本单改动未提交/未推送（本轮未获提交授权）。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/match.test.mjs` | 0 | tests 16, pass 16, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 365, pass 365, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0，35 artifacts，content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2,193,440 bytes，package sha256 `62e6f74540ea19f88f069a0d6685c66e056301de43d10eab40f8d7dad55b29b6`） | 终端输出 |
| `npm.cmd run package:check` | 0 | PASS（72 files，2,193,440 bytes，同摘要） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources，1,368,520 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |

## 未验证项与剩余风险

- **AI 决策策略（C-08）**：本单只提供 `getSideState("ai")` 与动作/锁定接口；AI 何时抽字/出战/认科技/提前锁定由 C-08 实现，当前测试用显式调用模拟 AI 行动与超时，未验证 AI 策略质量或只读公开信息断言。
- **UI 联调（B-13/B-14/B-15/B-08）**：未改页面；`getState/getSideState/getBattleRecord` 已提供所需数据，但 B-13 公开页、B-14 逐 tick 播放、B-15 结算页尚未接入，未做界面验收。
- **C-10/C-11**：奖励/战绩写盘幂等、回放文件生成与跨端摘要比对由后续子单承接；本单只保证订单与战斗记录结构可供使用。
- **教学局不限时（B-16）**：本单按普通 AI 局严格 15s 校验配置；教学局不限时未纳入，待 B-16 按独立脚本/计时承接或经变更扩展。
- **抖音开发者工具/真机**：纯逻辑模块无平台调用；真机前后台/杀进程/性能表现由 E-09 验证，未采集设备证据。
- **并行阶段 7 改动**：工作区同时存在 B-02/C-06 的未提交改动；本单验证命令在包含这些改动的当前工作区上全绿，但不将其计入 C-09 交付或验收。
