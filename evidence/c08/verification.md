# C-08 AI 普通单档 — 验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-78（C-08，父任务 JYKJ-44 / CZDJS-0008，阶段 8）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `d7b5b3c`（工作区含阶段 8 并行子单未提交改动，本单仅新增 AI 模块、测试与证据）
- 设计依据：
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md` §1.2 AI 难度入口、§4.7 AI 只读公开信息的约束
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md` §4.7 AI 只读公开信息的约束（首版普通 AI 决策基线）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_数据文档_v2.0.md` §D7 `ai_difficulty_tiers=1`、`ai_cheat_hidden_info=false`

## 结论

本地逻辑验证范围 **通过**。首版普通 AI 决策基线已落地为 `src/core/ai/index.ts`，只读公开战场与己方状态，仅通过 C-09 规则事务行动，不调资源、不偷看对手私有信息；固定种子多局可自然结算，AI 决策与 `MatchOrder` 一致且可重放。抖音开发者工具/真机表现与主流程联调未验证。

## 覆盖范围

已覆盖

- `src/core/ai/index.ts`：普通单档配置校验、冻结阵法缺兵种规则、公开+己方观察对象、纯决策基线、执行器、决策记录与回放视图。
- `src/core/ai/README.md`：接口、优先级、信息边界、下游衔接与已知边界。
- `tests/ai.test.mjs`（9 项）：配置与作弊开关、召将/屯田/补阵/补兵/征兵/置换/锁定优先级、科技优先级（主力兵种→已有科技族→通用→默认）、观察字段白名单与冻结、执行器零越界调用、对手私有状态变化不影响 AI 决策、5 个固定种子完整对局、决策与订单对应、固定种子重放一致。
- `evidence/c08/verification.md`：本文件。
- `package.json`：`test:unit` 追加 `tests/ai.test.mjs`。
- `README.md`：追加 C-08 小节。

未包含（按统一约束与子单边界）

- 真人联机/网络/服务端/微信/支付/广告/云存档。
- AI 三档参数与难度调参（首版仅普通单档，只校验并预留字段）。
- 战斗内 AI 决策（战斗由 C-05 确定性模拟）。
- 教学局发字脚本（B-16）与主流程页面驱动（B-13/B-14/B-15）。

## 实现要点

- 决策优先级：
  1. 能召将先召将：兵营有已合成武将牌、武将容量未满、未重复上阵、粮食足够 → `deploySlot`。
  2. 保底屯田：有农字、有空田位、金币足够 → `recruitFarmer`。
  3. 补齐目标阵法缺兵种：目标阵法取已上阵/已选武将对应冻结阵法（关羽 `form_qinglong` 缺 2 道盾 + 1 弓兵），优先出战命中兵种字。
  4. 剩余金币征兵补缺：有空位且金币 ≥ 4 → `recruit`；满营仍缺目标兵种时用 4 金置换非目标兵种字（不置换姓名字、农字、武将牌、目标兵种字）。
  5. 否则补充现有兵种本回合出战：按兵营槽位顺序出战合法兵种字。
  6. 剩余金币继续征兵：金币 ≥ 4 且有空位时循环执行 1–5。
  7. 科技：科技回合未确认时按「提升当前主力兵种（数量 + 目标阵法槽位顺序稳定破平）→ 已有科技族 → 通用 → 默认/首项」选择并调用 `confirmTech`。
  8. 无合法操作立即 `lock`，不等待 15 秒超时。
- 信息边界：`createAiObservation(publicState, ownState)` 白名单字段复制并冻结；纯决策函数只接收观察对象，不接收 `match`；执行器仅调用 `getState`、`getSideState(side)`（默认 `ai`）与己方动作事务。
- 重放：每步成功动作写入 C-09 `MatchOrder`；`getReplayDecisions()` 与 AI 订单逐条对应，同 `matchSeed` + 配置决策、订单、结果完全一致。

## 命令与结果

| 命令 | 结果 |
|---|---|
| `node --test tests/ai.test.mjs` | 9/9 通过 |
| `npm.cmd test` | 406/406 通过 |
| `npm.cmd run typecheck` | 通过 |
| `npm.cmd run build:douyin` | 通过（72 files, 2244479 bytes） |
| `npm.cmd run package:check` | 通过（sha256 `10335888afbaa7b089fdff7e6d923aff01fcb97258c830701f62c2c05acdc094`） |

## 固定种子对局记录

驱动方式：C-09 `createMatch` + C-08 `createAiController`；每轮备战在起始时刻运行 `runTurn(now)`（执行动作并提前锁定），玩家立即锁定，随后按阶段截止时间推进至结算。

| seed | 结果 | 结束原因 | 回合 | 关键决策计数 |
|---|---|---|---|---|
| 20261219 | `ai_win` | `final_ratio` | 10 | recruit 78 / deploy_unit_target 3 / deploy_unit 59 / deploy_general 1 / recruit_farmer 3 / tech_confirm 3 / lock 10 |
| 20261220 | `ai_win` | `wall_broken` | 10 | recruit 78 / deploy_unit_target 3 / deploy_unit 63 / deploy_general 1 / recruit_farmer 3 / tech_confirm 3 / lock 10 |
| 20261221 | `ai_win` | `final_ratio` | 10 | recruit 75 / deploy_unit_target 3 / deploy_unit 55 / deploy_general 1 / recruit_farmer 3 / tech_confirm 3 / lock 10 |
| 7 | `ai_win` | `wall_broken` | 10 | recruit 77 / deploy_unit_target 3 / deploy_unit 63 / deploy_general 1 / recruit_farmer 3 / tech_confirm 3 / lock 10 |
| 99 | `ai_win` | `final_ratio` | 10 | recruit 75 / deploy_unit_target 3 / deploy_unit 55 / deploy_general 1 / recruit_farmer 3 / tech_confirm 3 / lock 10 |

- 所有种子 AI 决策 `ok=true`，无非法操作；AI 订单与决策动作序列逐条一致；`20261219`/`20261220` 重跑两次决策列表、`MatchOrder` 与最终结果完全一致。
- 边界用例：执行器以守卫对象运行，确认未调用 `getSideResourceState`/`getSideTechState`、未以 `player` 读取快照或行动；玩家在回合 1 征兵改变私有兵营后，AI 回合 1 决策与未征兵对局完全一致。
- 观察对象字段断言：仅含 `own` 与 `public`；`own` 不含 `player/opponent/enemy/resource/tech/wall`，`public` 不含 `resource/tech/techOffer/barracksSlots/gold/farmSlots`。

## 未验证项与剩余风险

- 抖音开发者工具/真机上的实际对局驱动、画面与性能未验证（由 E-09 承接）。
- 主流程尚未自动调用 `createAiController`：B-13 当前仍使用 `aiLockDelayMs=600ms` 占位锁定；B-14/B-15 落地后由 T-01 联调完整链路。
- C-11 回放夹具未接入 `getReplayDecisions()`；正式回放仍以 C-09 `match_seed + orders` 为准，由 C-11/T-01 承接。
- 首版仅普通单档；AI 权重与置换阈值当前为基线实现，调整为预留可调项，不得改变资源与信息边界。
- 该 AI 基线下 AI 每轮基本花光金币征兵并大量出战，是否存在体验/节奏问题尚无真人试玩证据（设计侧亦标注未试玩，需后续试玩验证）。

## 下一步

- 交父任务/人类决策人验收；后续由 B-13/B-14/B-15 与主流程接入 `createAiController.runTurn(now)`，C-11 接入决策记录，E-09/T-01 做真机与全链路回归。
