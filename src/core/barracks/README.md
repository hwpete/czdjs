# C-04 兵营与资源系统接口说明

纯逻辑、确定性、平台无关模块：`src/core/barracks/index.ts`；掉落权重口径辅助：`src/core/drops/index.ts`。数据来自 E-06-C 冻结配置表，不硬编码字/将数值。

## 配置与初始状态

```ts
import { createBarracksConfig, createSideResourceState } from "./src/core/barracks/index.ts";

const config = createBarracksConfig(tables); // tables = 运行时已校验的表集合
const state = createSideResourceState(config, {
  selectedGenerals: ["gen_guanyu"],
});
```

- 初始状态：金币 `gold_start + gold_per_round = 24`（第 1 轮，`8+16`）；`foodCapacityCurrent=24`、`foodCap=60`；兵营固定 8 空槽（单行一页）；屯田基础 4 空位；`round=1`、`phase="prep"`；`unitPool=[]`（=全部启用兵种，保持旧行为）。配置读取固定的 `unit_pool_min=6` / `unit_pool_max=6`（用于玩家池校验，AI 推导池不套用该范围）。
- 持字数据只有 `state.barracksSlots[]`（`char_*` 单字或 `gen_*` 已集成武将卡）；无 `candidate_slots` / `inventory`。
- 所有操作返回新状态且失败时不修改原状态；失败发生在抽样之前，因此不消耗随机流。`phase` 必须为 `prep`（由 C-09 用 `setPhase` 维护）。

## 操作

| 函数 | 说明 |
|---|---|
| `recruitDraw(state, config, stream)` | 征兵：4 金抽 1 字入最小空槽；K=6 软保底触发时确定性选缺失高分字且不消费 RNG |
| `refreshSlot(state, config, stream, slotIndex)` | 单张置换：4 金替换非空槽；可抽回同字；空槽失败 |
| `deployUnitFromSlot(state, config, slotIndex, side?)` | 兵种字单击出战：0 金、占粮、`pending_entry` |
| `deployGeneralFromSlot(state, config, slotIndex, side?)` | 已集成武将单击出战：0 金、占粮 2、`awaiting_spawn` |
| `recruitFarmer(state, config, charSlot, side?, farmSlot?)` | 农字单击招农：0 金、占空田位、不占出战/不入目标池 |
| `performSlotAction(state, config, slotIndex, side?)` | 按槽内容分派：兵种字出战 / 农字招农 / 已集成武将出战 / 未集成姓名只返回 `NAME_INCOMPLETE` + 缺字 |
| `spawnPendingGenerals(state, side, occupied)` | F-21：武将不再走特殊出生行；辅助函数与 `generalSpawnCells` 使用每方 4 格城门队列（`pending_entry`/`awaiting_spawn` 统一由 `CombatEngine` 城门队列出城），满则等待下一 tick |
| `applyDeaths(state, entityIds)` | 阵亡移除单位并释放粮食占用，不回退容量；武将姓名重新入池 |
| `advanceRound(state, config, options?)` | 进入下一轮：+28 金（可附加）、产粮位按 `farmYieldPerSlot` 加当前容量并夹到 `foodCap` |
| `applyFoodCapAdd / applyFarmSlotAdd / applyFarmYieldAdd` | 科技即时效果：丰仓/扩军同加当前与上限；广屯追加空田位至上限 7；精耕提高每产位产量 |
| `effectiveDrawPool(config, state)` | 当前有效池与逐字权重（兵种 16 / 姓名 8 / 农 4）；非空 `unitPool` 会移除未选兵种字，剩余权重自然归一化 |
| `toReplayBarracks(state)` | 只导出 `barracks_slots[]` 快照供回放/存档 |

## 合成与边界约定

- 姓名两字齐后自动合成：消耗配方所需字（同字取最小槽 ID），整名卡放在消耗的最小槽，其余消耗槽清空；不扣金、无合成浮层。
- 已集成武将卡（槽值 `gen_*`）仍可被 4 金置换；单击则消耗卡并召唤/出战。
- 武将已在卡/在场/待入场/排队时，其姓名字不在有效池；阵亡后重新入池。
- 农夫只占 `farmSlots`，不进入 `units`，不可成为目标；敌方农场状态独立。
- 兵种池：`state.unitPool=[]` 保留为旧回放/全部启用兵种的兼容路径；新对局玩家应传固定 6 个兵种，非空时仅保留 `unit_id` 在池内的兵种字，姓名与农字不受影响；`createSideResourceState` 拒绝重复/未知/禁用兵种 id，抽字、置换与姓名软保底共用同一有效池。
- 掉落权重：`createDropWeightModel(tables)` 将运行时定点 1000 权重还原为 0–1 小数，`normalizeDropWeights` 做归一化。
