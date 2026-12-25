# F-13 攻墙射程/守墙范围/拥堵流场优化 验证记录（2026-12-24）

## 本轮已批准并实现（HuangWei 评论：第1点先解释；2确认；3确认；4同意；5另开工单）

1. **远程按自身射程攻击城墙**（原第 2 点）
   - `src/core/combat/index.ts`：`wallAttackRangeFor(unit)`；近战仍 `wall_attack_range=1`，远程使用 `max(wall_attack_range, unit.rangeValue)`（弓兵 6）；目标优先于城墙，进入射程后原地停下轰炸（`localGoal=当前格`），不再全挤到墙前相邻格。
   - 守墙威胁检测同步使用攻墙方自身射程。
2. **守墙回调范围与短暂保持**（原第 3 点）
   - 守墙仅响应本方半场单位（己方 row≥15、敌方 row≤14），已在敌方半场攻墙的部队不再被拉回，消除整军往返 ping-pong。
   - 新增 `WALL_GUARD_RELEASE_HOLD_TICKS=10`：威胁短暂消失时保持原守墙目标最多 10 tick 再解除，减少抖动。
   - `guardApproachCells` 排除了入口格的口径已对齐为允许入口格作为守墙站位。
3. **拥堵感知确定性流场**（原第 4 点）
   - `src/core/movement/flow.ts`：BFS 改为确定性加权 Dijkstra（二叉堆，距离→轴向格 `(r,q)` 破平）；同方单位占位格进入成本 `1 + FLOW_CONGESTION_PENALTY(4)`，软性引导绕开拥堵；`src/core/movement/engine.ts` 每次流场重建时传入同方占位集合（仍每 10 tick 重建）。
   - 保留流场距离单调性质、`order_key`、tick 快照与确定性回放。
4. **角色目标偏好/远程后撤**（原第 5 点）按反馈另开工单，本轮未改。

## 待确认（原第 1 点出生/入场方案，详见本轮评论）
- 推荐「新单位直接预置到部署区/阵法槽位，溢出再走三出口」；需确认后另实施。

## 验证

- 新增/更新测试：
  - `tests/combat.test.mjs`：远程超程不攻墙、进入自身射程后原地攻墙、有单位在射程内优先打单位；守墙仅本方半场响应、敌方半场部队不回防、本方半场守军前压。
  - `tests/movement.test.mjs`：拥堵占位格抬高流场代价且确定性；远程/入口攻城位兼容既有移动用例。
- `npm.cmd run typecheck`：通过
- `npm.cmd test`：578 / 578 通过，0 失败（当前工作区含其他并行任务改动）
- `npm.cmd run build:douyin` / `package:check`：PASS（72 files, 2,704,811 bytes, sha256 `447ec1207791a7f2b1dc6463d4e9734bd5360407bdeb1df7519b991d4e9b1124`）
- `npm.cmd run assets:check`：PASS（49 resources）

## 未验证 / 风险

- 真机/开发者工具实战手感未记录：远程隔墙排射观感、10 tick 守墙保持、拥堵绕行是否出现绕远/卡位、固定种子对局胜负与节奏变化。
- 拥堵代价目前为常量 4（未入配置表）；如需调参/版本化需同步 config 管线与回放摘要。
- 远程攻墙扩大有效输出，数值平衡与既有回放摘要会变化，需按新基线重新验收。
