# C-03 阵营流场 + A* 后备 + 定点移速 + 占位避让

纯逻辑、确定性、平台无关模块：`src/core/movement/`。依赖 C-01 六边几何、C-02 地图接口与 E-06-C 冻结配置表（`occupancy`、`pathfinding`、`hex_grid`），不实现 UI、碰撞体或战斗伤害。

## 入口

```ts
import {
  createMovementConfig,
  MovementEngine,
  milliHexPerTick,
} from "./src/core/movement/index.ts";
import { zhexiaMap } from "./src/core/map/index.ts";

const config = createMovementConfig(tables); // tables 至少含 occupancy / pathfinding
const engine = new MovementEngine(config, zhexiaMap, {
  units: [
    {
      id: "ally-u1",
      side: "ally",
      confirmSeq: 1,
      cell: { q: -5, r: 20 }, // axial 唯一真值；配置坐标用 offsetToAxial(col,row)
      hexProgress: 0,          // 0..1000 累计余量；被挡时封顶 1000
      moveSpeedPxPerS: 40,     // 来自 units.move_speed
    },
  ],
});

const result = engine.stepTick();
```

`stepTick(options)` = `planTick(options)` + `commitTick({ cancelledUnitIds })`。需要检查预留/取消时使用两阶段：

```ts
const plan = engine.planTick(options);      // 计算候选与预留；旧格仍占用
engine.getReservations();                   // Map<cellKey, ReservationRecord>
engine.cancelReservation("ally-u1");        // 立即释放该单位预留
const result = engine.commitTick();         // 落格/切换占用、清理预留、tick+1
```

## 参数与口径

- `milliHexPerTick(moveSpeedPxPerS, config, modifierPct = 100)`：
  `min(999, floor(moveSpeed * modifierPct * tickMilliSeconds * 10 / hexStepMilliPx))`。
  默认 `tickMilliSeconds=100`、`hexStepMilliPx=31177`；35/40/45/70 px/s → 112/128/144/224。
  每 tick 累计；`>=1000` 且获准落 1 格并保留余数；未获准最多保留 1000，不积欠多格位移。
- 每格 1 单位；快照占位 `hex -> unit`（含本 tick 入场单位）；禁止穿行、互换、跟随进入同 tick 腾出的格。
- `order_key = (confirm_seq, unit_id)` 升序；`unit_id` 按 UTF-16 码元比较。异常同序按目标距离 → 当前坐标 `(row,q)` → `unit_id`（`compareContentionPriority`）。
- 六边二着色 `lateralParity = ((q+r)%2+2)%2`（不是 `row%2`）。`parityPreference` 决定先右/先左。
- 前向候选：己方 `(q,r-1)` 左前、`(q+1,r-1)` 右前；敌方 `(q-1,r+1)` 左前、`(q,r+1)` 右前（`forwardCandidates`）。纯横向：右 `(q+1,r)`、左 `(q-1,r)`。
- 前向候选按流场距离更小优先；等距按奇偶偏好。被挡时先按奇偶尝试另一个前向候选（不后退）；仅当 `stuck_ticks >= stuck_ticks_threshold` 才解锁：缓存 A* 局部路径、任意非后退且降低流场距离的邻格绕行、接敌线纯横向让位（`yielded=true`，本 tick 不攻击）。连续等待计入 `stuck_ticks`；移动成功或到达目标清零。
- 纯横向移动记录 `lastLateral`；下一 tick 优先回前向，且不立即做反向纯横向。等待后清空该记录。

## 流场

- 每阵营共享一张流场，按 `tick` 与版本缓存；默认每 `flow_rebuild_ticks=10` tick 重建；`invalidateFlowField()` 或 `dynamicBlockedCells` / `flowGoals` 变化时版本递增并立即重建。`getFlowField(side)` 返回同一缓存对象。
- 目标：`defaultFlowGoalCells(map, side)` = 敌方墙前可攻击墙体的开放格（己方 row 2、敌方 row 27，共 10 格），排除门格、墙体、内入场格与出生格。
- 流场图只包含 open 格：墙体、岩岸、坐标外、双方城门/入场格、动态阻挡均不入图；`distance` 为多源 BFS 步数。城门/入场格上的单位可向外前向推进，但任何单位不能以入场格为中途落点。

## A* 后备

- `findAStarPath(map, start, goals, { side, dynamicBlockedKeys?, noBacktrack? })`：多目标确定性 A*（`f → h → (q,r)` 破平），路径不含起点；城门/入场格只允许作为起点，不作为目标或中间格。
- 触发：`localGoal`（阵位/局部目标）或 `stuck_ticks >= threshold` 的流场后备。每 tick 最多 `max_astar_per_tick=8` 条，候选按 `order_key` 排序并用游标轮转；未获预算的单位等待（`astar_queued`）。
- 路径缓存：目标变化、通行图版本变化、卡住阈值后首步受阻、或超过 `pathRecalcTicks=20` 才重算；沿 A* 路径移动时裁剪已走首步。

## 占位/释放与接口

| 能力 | 接口 |
|---|---|
| 每 tick 推进 | `stepTick(TickOptions)` → `TickResult`（`tick` 为已执行 tick，`state` 为 tick+1 状态） |
| 两阶段预留 | `planTick` / `getReservations` / `cancelReservation` / `commitTick` |
| 当 tick 阵亡释放 | `TickOptions.deadUnitIds`（快照前移除并释放占格与路径缓存） |
| 取消预留 | `cancelReservation(unitId)` 或 `TickOptions.cancelledUnitIds`；返回 `waits` 记 `reservation_cancelled` |
| 通行图/目标变更 | `TickOptions.dynamicBlockedCells`、`TickOptions.flowGoals`（按阵营覆盖，用于测试/后续拒马）；`resetFlowGoalOverride()` |
| 动态增改单位 | `addUnits`、`updateUnit(unitId, { confirmSeq?, engaged?, localGoal?, moveSpeedModifierPct? })`（仅 idle） |
| 路径查询 | `findAStarForUnit(unitId, localGoal?)`、`findAStarPath` |
| 确定性摘要 | `movementSummary(state)`、`movementDigest(state)`（canonical SHA-256；模块不消费随机数） |

`TickResult.moves` 每项含 `from/to/source/lateral/lateralDirection/yielded`；`waits` 含 `reason`（`at_goal` / `blocked` / `astar_queued` / `reservation_cancelled`）与 `stuckTicks`；`stats` 含本 tick `flowBuilds/flowRebuilds/astarRuns/astarBudget/astarQueued/astarServedUnitIds`。

## 与下游的衔接

- C-05 战斗模拟使用 `MovementEngine` 作为移动核心；攻击/目标判定由 C-05 读取 `state`/`moves`，将 `yielded=true` 的单位标记本 tick 不攻击。阵亡通过 `deadUnitIds` 在下一 tick 开始释放。
- C-06 阵法通过 `localGoal` 锁定阵位目标（A* 路径成本计入每 tick 预算），用 `updateUnit` 更新 `engaged`/`localGoal`。
- C-11 回放直接使用 `movementDigest` 与 `movementSummary`；移动层不消耗 RNG 流，同输入必然同输出。
- 首版关闭地形效果与拒马；模块保留 `dynamicBlockedCells` 作为后续拒马/临时阻挡接入点，首版不生成拒马。

## 解释性约定

- 设计 §5.4「前 2 tick 等待；stuck_ticks>=3 后允许…」与 TC-AV-03/PATH-05「前方被挡按奇偶侧移」的落地：前向两个候选被挡后，立即按奇偶尝试另一个前向候选（仍属前进、不后退）；纯横向/任意降距绕行/A*/接敌线让位仅在 `stuck_ticks >= threshold` 后启用；连续 3 次失败后仍无路则等待。
- 等待时 `lastLateral` 清空；纯横向移动才记录 `lastLateral`，前向移动清零。
