# C-08 AI 普通单档

确定性、平台无关模块：`src/core/ai/index.ts`。读取冻结配置 `formations` / `formation_slots` / `barracks` / `characters` / `units` / `generals` / `mode_params`，按系统设计 §1.2 / §4.7 与开发规格 §4.7 实现首版普通 AI 决策基线。只负责 AI 决策与回合执行，不修改规则、资源、随机流或战斗逻辑，不接网络/服务端/微信/支付/广告/云存档。

## 首版范围

- 仅普通单档：`createAiConfig` 强制 `mode_params.ai_difficulty_tiers === 1`、`mode_params.ai_cheat_hidden_info === false`，否则抛 `AiConfigError`。三档字段仅预留，不启用。
- 与玩家共用同一套回合、资源、科技、组阵与入场规则；不调资源、不加隐藏补字。

## 信息边界

- `createAiObservation(publicState, ownState)` 只复制公开快照（阶段/回合/剩余时间/双方城墙/公开战场/公开锁定态）与己方状态（资源、兵营、田位、己方单位、己方科技/科技选项），不包含对手金币、粮食、兵营字牌、科技暂选或本轮未锁定操作。
- 纯决策函数 `decideNextAiAction(observation, config)` 只接收上述观察对象，不接收 `match`，从类型上无法读取对手私有信息。
- 执行器 `createAiController(match, options)` 只调用 `getState`、`getSideState(side)`、`recruit`、`deploySlot`、`recruitFarmer`、`refreshSlot`、`confirmTech`、`lock`，且 `side` 固定为己方默认 `ai`。

## 决策基线（优先级）

1. **能召将先召将**：兵营有已合成武将牌、武将容量未满、未重复上阵且粮食足够 → `deploySlot`。
2. **保底屯田**：兵营有农字且存在空田位、金币足够 → `recruitFarmer`（保证至少 1 个产粮位，田位满则不再招农）。
3. **补齐目标阵法缺的兵种**：目标阵法取已上阵/已选武将对应的冻结阵法（按 `formation_slots.required_unit_id` 具体兵种，如关羽 `form_qinglong` 缺 2 刀盾兵 + 1 弓兵），先出战兵营中命中的兵种字。
4. **剩余金币征兵补缺**：有空位且金币 ≥ 4 → `recruit`；兵营已满且仍缺目标兵种时，用 4 金置换一张非目标兵种字（不置换姓名字/农字/武将牌/目标兵种字）。
5. **否则补充现有兵种并本回合出战**：剩余兵种字按兵营槽位顺序出战（金币/粮食不足则跳过）。
6. **剩余金币继续征兵**：金币 ≥ 4 且兵营有空位 → `recruit`，滚动执行第 1–5 步直到金币不足或兵营无可行动作。
7. **科技**：科技回合且未确认时，优先选择 `appliesTo === 当前主力兵种`（按己方已出战兵种数量、目标阵法槽位顺序稳定破平）；其次选择已有科技族（`tech.selected` 中同 `familyId`）；否则选择通用项；均无匹配时取默认项/首项。通过 `confirmTech` 写入正式订单。
8. **无合法操作提前锁定**：以上均无动作时立即 `lock`，不等待 15 秒超时。

## 接口

```ts
import { createMatch } from "./src/core/match/index.ts";
import { createAiConfig, createAiController } from "./src/core/ai/index.ts";

const config = createAiConfig(tables); // 校验普通单档 + 读取阵法缺兵种规则
const match = createMatch({ tables, matchSeed: 20261219 });
const ai = createAiController(match, { tables }); // 默认 side="ai"，可传 config / onDecision
match.start(0);
const turn = ai.runTurn(0); // 执行本轮 AI 行动并提前锁定
ai.getDecisionLog(); // 带规则、理由、金币前后、成功/失败码的完整决策记录
ai.getReplayDecisions(); // 可 JSON 序列化的回放用决策记录（与 C-09 MatchOrder 一一对应）
```

- `AiDecisionRecord`：`seq/side/round/clockMs/kind/rule/action/slotIndex/farmSlotIndex/optionId/targetFormationId/missingUnitIds/ok/failureCode/rationale/goldBefore/goldAfter`。
- 单次 `runTurn` 有 `maxStepsPerTurn`（默认 400）与重复失败保护；失败两次后停止该动作并兜底锁定，避免死循环。
- 每步成功动作都会通过 C-09 接口写成正式 `MatchOrder`（`recruit` / `recruit_farmer` / `deploy_unit` / `deploy_general` / `refresh` / `tech_confirm` / `lock`），订单顺序与 `getReplayDecisions()` 动作逐条一致；同 `matchSeed` + 配置重放得到相同决策记录与订单。

## 下游衔接

- **C-09**：提供 `getState` / `getSideState` 与动作事务；C-08 不改变状态机计时与超时默认逻辑。
- **C-11**：`getReplayDecisions()` 作为 AI 决策侧证据；正式回放输入仍是 `match_seed + config_version + per_round_orders + opening_snapshot`。
- **B-13 / B-14 / B-15 / 主流程**：宿主可在备战阶段调用 `createAiController(match).runTurn(now)` 驱动 AI；当前 `lock-reveal` 页的占位 `aiLockDelayMs` 不依赖本模块，联调由后续页面/主流程或 T-01 接入。

## 验证

- `node --test tests/ai.test.mjs`（9 项）：配置单档与作弊开关校验、召将/屯田/补阵/补兵/征兵/置换优先级、科技优先级（主力兵种→已有科技族→通用→默认）、观察对象字段白名单与冻结、执行器零读写对手私有信息/不为对手操作、对手私有资源/兵营变化不影响 AI 决策、5 个固定种子完整对局自然结算且全部动作合法、决策记录与 `MatchOrder` 一一对应、固定种子重放决策与订单完全一致。
- 另跑 `npm.cmd test`、`npm.cmd run typecheck`、`npm.cmd run build:douyin`、`npm.cmd run package:check`；抖音真机/开发者工具画面与主流程联调未验证，由 E-09/T-01 承接。

## 已知边界

- 首版只有普通单档；`AiConfig` 不提供难度调参接口。
- 决策基线只覆盖备战资源动作、科技确认与提前锁定；不实现真人断线、网络同步、教学脚本发字或战斗内决策（战斗由 C-05 确定性模拟）。
- 置换仅在“目标阵法仍缺兵种且兵营已满”时触发，不置换姓名字（保底合成）与农字；权重与阈值若后续调整，不改变信息边界与合法性。
## F-21 科技回合约束

- 科技回合（`public.techRound=true`）AI 决策仅允许 `tech_confirm` 与 `lock`：先按既有科技优先级确认科技（已有暂选/默认项规则不变），随后锁定；不执行征兵、招农、召将、置换或任何 `deploy_*` 备战动作。
- 非科技回合的 AI 决策优先级保持不变。

