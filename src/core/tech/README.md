# C-07 科技系统

纯逻辑、确定性、平台无关模块：`src/core/tech/index.ts`。读取 E-06-C 冻结配置表 `techs` 与 `mode_params`；不实现 UI（B-12）、回合时钟（C-09）或战斗伤害结算（C-05），只提供科技抽取、暂选/确认、升阶替换、即时效果与城墙/护盾/资源/军营查询接口。

## 配置

```ts
import { createTechConfig, createTechState, drawTechOffer } from "./src/core/tech/index.ts";
import { MatchRandomStreams } from "./src/core/rng/index.ts";

const config = createTechConfig(tables); // tables 至少含 techs / mode_params
const streams = new MatchRandomStreams(matchSeed);
const state0 = createTechState();
const drawn = drawTechOffer(config, state0, streams.tech("player"), 3);
if (!drawn.ok) throw new Error(drawn.message);
const offer = drawn.offer; // 3 张选项：1 通用族 + 2 个不同非通用族，defaultOptionId 为默认通用项
```

- 配置校验：33 行 / 11 基础族 × tier 1–3；同簇名称、方向、`effect_type`、`applies_to`、`is_generic`、`default_weight` 一致；`is_generic === (direction === "generic")`；计数类效果为整数金额（定点 ×1000）；`tech_interval_rounds=3`、`tech_options_count=3`、`tech_uses_prep_deadline=true`、`tech_panel_blocks_prep=false`、`lock_requires_tech_confirmed=false`；至少 1 个通用族与 2 个非通用族才能发布。
- 触发回合：`isTechRound(config, round)` = 3/6/9（12 回合制，`tech_round_count=3`，仅 3/6/9）；`techRoundNumbers(config)` 列出触发轮。

## 抽牌与选择

| 函数 | 说明 |
|---|---|
| `drawTechOffer(config, state, techStream, round)` | 仅科技回合；从当前未满阶族抽取：先通用族 1 个，再不同非通用族 2 个（`default_weight` 权重、稳定 ID 顺序）；`default_option` 为通用项；满分族移出池；池不足返回少于 3 项，空池返回 `poolStatus="empty"`；同轮重复调用幂等返回同一 offer；上一轮未确认且非空池时拒绝开新轮（`PENDING_TECH`） |
| `setProvisionalTech(state, optionId \| null)` | 暂选/清空暂选；只预览不产生收益；确认后拒绝（`ALREADY_CONFIRMED`） |
| `previewTechChoice(config, state, optionId)` | 返回当前档位、目标档位、旧/新效果值、净差值与展示文案（`beforeDisplay` / `afterDisplay` / `deltaDisplay`） |
| `confirmTech(config, state, optionId?, trigger?)` | 确认：显式选项 → 暂选 → 默认项；当轮立即写入 `selected` 并返回 `TechDelta`；重复确认不重复应用（`applied:false, alreadyConfirmed:true`） |
| `closeTechPanel(state)` | 仅标记 `panelClosed`；不确认、不放弃、不影响倒计时（计时由 C-09 持有） |
| `commitPendingTech(config, state, trigger)` / `commitTechOnLock` / `resolveTechDeadline` | 提前锁定与超时共用原子提交：已确认不重复；有暂选取暂选，否则取默认项；无 offer/空池跳过 |
| `confirmTechAndApplyResources` / `commitPendingTechAndApplyResources` | 确认/锁定的同时把即时资源效果应用到 `SideResourceState` |

选项的 `optionId === techId`（例如 `tech_m1_t2`）。每张牌目标档位 = 该族当前档位 + 1，不越级；同族再次选中替换旧档（`selected` 仅保留当前最高档，不叠加两档）。双方使用 `MatchRandomStreams.tech("player" | "ai")` 独立流，同 seed 同方复现；抽牌不触碰 `player.draw` / `ai.draw`。

## 即时效果

`confirmTech` 返回的 `TechDelta` 与配套函数：

- `food_cap_add`（扩军/丰仓）：同加 `foodCapacityCurrent` 与 `foodCap`，只应用档位净差（如 4→8 差 4）；`applyTechResourceEffects(resourceState, tech)` 直接落到 C-04 状态。
- `farm_slot_add`（广屯）：追加空屯田位至最多 7（`farmSlotsMax` 默认 7，可传 `farmSlotsMax`）；不送农夫。
- `farm_yield_add`（精耕）：提高 `farmYieldPerSlot`，只影响后续产粮，不追回已结算产粮。
- `gold_per_round_add`（军费）：`computeGoldBonusPerRound(state)` 供下一轮发放，例如 C-04 `advanceRound(resource, config, { goldBonus })`；不补当前金币。
- `wall_shield_add`（瓮城）：首次确认给档位额度；升级只加新旧档差值（`remaining 120` 升二阶 → `620`）；跨轮保留、不自动恢复；`applyTechWallDamage(state, baseDamage)` 先算减伤、再扣护盾、溢出部分交城墙/后层。
- `wall_damage_reduce`（加固/修补）：`computeWallDamageReduction` 聚合同目标减伤（同名升阶替换，不同名同类型加算），≥100% 钳制为 1 并标 `abnormal`；`applyWallDamageReduction` 返回保底 1 的伤害。
- `attack_pct` / `hp_pct`（强弩/铁壁/锋矢）：`getUnitTechModifiers(state, unitId)` 只汇总 `applies_to === unitId` 的当前档位加成（定点 ×1000），供 C-05 与阵法/装备同目标加算。

科技不占金币：模块没有金币开销字段，`confirmTechAndApplyResources` 不修改 `resourceState.gold`。

## 回放与局末清空

- `toReplayTech(state)` 导出按族 ID 排序的 `{ familyId, techId, tier }`、护盾额度与剩余值；选项由 seed 与科技流重放得到，确认的选项即 replay orders 的一部分。
- `clearTechForMatchEnd()` 返回全新空状态（科技与护盾清零），用于下一局初始化。

## 与下游的衔接

- **B-12**：用 `offer.options`（含 `isDefault`、`currentTier`、`tier`、方向/名称/效果）绘制三卡；`previewTechChoice` 展示档位与差值；`setProvisionalTech` / `confirmTech` / `closeTechPanel` 驱动暂选、确认、关闭；`selected` 与 `toReplayTech` 用于只读列表。
- **C-09**：科技轮与备战共用 15s；提前锁定/超时调用 `commitTechOnLock` / `resolveTechDeadline`（或 `*AndApplyResources`）与锁定同一事务；科技轮外不调用抽牌。
- **C-05**：攻击/生命上限、减伤、护盾通过上述聚合与 `applyTechWallDamage` 接入；战斗重连不补确认按下一回合生效由 C-09/C-11 处理。
- **C-08 AI**：只读自身 `offer` 与 `selected`，通过 `confirmTech` 选择，不读对手科技状态。

## 已知边界

- 未实现 B-12 页面、C-09 时钟/状态机、C-05 战斗伤害与单位属性结算，也未接抖音真机；这些由对应子单与 E-09 验证。
- 池不足/空池降级阈值来自设计 §8.9.3；首版标准池有 2 个通用族与 9 个非通用族，单局最多 3 轮科技，不会实际耗尽。
