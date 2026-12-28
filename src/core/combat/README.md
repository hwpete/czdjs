# C-05 战斗模拟

纯逻辑、确定性、平台无关模块：`src/core/combat/`。读取 E-06-C 冻结配置 `units` / `generals` / `mode_params` / `economy_params` / `map`，复用 C-03 `MovementEngine`（行军/流场/A*/占位）与 C-07 科技状态（单位攻击/生命上限与城墙减伤/瓮城护盾），不实现 UI、渲染、AI、回合状态机或阵法（B-14/C-06/C-08/C-09 承接）。

## 入口

```ts
import { createCombatConfig, CombatEngine, simulateBattle } from "./src/core/combat/index.ts";

const config = createCombatConfig(tables); // 需含 units/generals/mode_params/economy_params/map/occupancy/pathfinding/hex_grid
const engine = new CombatEngine(config, {
  round: 1,
  finalRound: false, // 第 12 轮传 true；不传时默认 round>=roundsTotal 才启用末轮比例判胜
  sides: {
    ally: {
      units: [
        { id: "ally-u1", side: "ally", kind: "unit", refId: "unit_daodun", confirmSeq: 1, cell: { q: -4, r: 15 } },
        { id: "ally-u2", side: "ally", kind: "unit", refId: "unit_changqiang", confirmSeq: 2, status: "pending_entry" },
      ],
      wallHp: 5000,
      wallHpMax: 5000,
      techState, // 来自 C-07 createTechState()/confirmTech/commitTechOnLock
    },
    enemy: { units: [], wallHp: 5000, wallHpMax: 5000 },
  },
});

const round = engine.runRound();       // 跑满 130 tick 或提前破墙/判平
const tick = engine.stepTick();        // 需要逐 tick 渲染/回放时使用（每 tick 返回事件与状态）
const pending = engine.getState();     // 位置、HP、伤害结果、城墙/护盾、待入场/等待武将
```

`simulateBattle(config, options)` 为单轮便捷入口。跨轮续战：保留 `CombatEngine` 实例，下一轮开始前 `addUnits()` 追加本轮新确认单位、`setSideTechState()` 更新科技/护盾，再 `runRound({ round, finalRound })`；待入场队列、未入场单位、城墙/护盾、场上位置与 HP 跨轮保留。

## 同 tick 事件序（开发规格 §4.1）

1. **快照对齐**：以当前场上单位（含上轮保留）建立占位/目标快照。
2. **入场**：每方 4 格城门格（己方 `(9,28)(8,28)(10,28)(7,28)`、敌方 `(10,1)(11,1)(9,1)(12,1)`）同时是唯一入场队列出口，每格每 tick 至多放行 1 个单位，按 `order_key=(confirm_seq, unit_id)` 升序；城门格被占则留队列等待、不计 `stuck_ticks`、跨轮保留。士兵与武将均不预置到部署区/战场，也不走特殊出生行；`awaiting_spawn` 武将与 `pending_entry` 士兵共用同一城门队列。主将+所需兵种满足阵法时，主将在城门前 staging anchor 等待，成员出城后在部署区先成阵再整体出城推进；不满足条件的散兵按普通队列出城。G-05 默认下全队连续 `formation_stall_ticks=12` 无移动/攻击/攻墙时散阵并进入 30t 重建冷却；全 0 开关回退旧版 6t+blocked 口径。
3. **行军**：复用 `MovementEngine`；未接敌单位推进，近战接敌后原地续战，远程/满足射程成员在 `formation_march_attack_allowed=1` 时可行军攻击；主将锚点按前排接战需求停步，成员按槽位软跟随；`yielded=true`（接敌线让位）本 tick 不攻击。
4. **成阵判定**：由 C-06 承接，本模块应用阵法槽位/光环加成并发出成阵/排位/散阵事件。
5. **接敌与攻击快照**：按 `order_key` 升序遍历可出手单位（`nextAttackTick <= tick`），用同一 tick 快照选目标并记录全部出手；本 tick 内已记录的攻击不会因随后阵亡取消。
6. **汇总扣血**：按目标汇总普攻伤害后统一扣血；城墙伤害按受击方汇总后调用 C-07 `applyTechWallDamage`（先减伤、再扣护盾、溢出扣墙血）。
7. **阵亡与占用释放**：阵亡当 tick 从状态移除并释放占用（下 tick 起可用）。
8. **补位/散阵**：由 C-06 承接；本模块保留 `CombatTickResult` 事件与状态供其接入。
9. **推进/攻城**：到达敌方墙前且射程内无可交战敌兵时攻击城墙；近战仅贴墙可攻墙，远程在自身射程内可攻墙且优先攻击射程内敌兵；攻墙纳入同一快照/伤害批次。
10. **胜负与回合截止**：单墙归零立即判负；同 tick 双墙同破判平；第 130 tick 先结算该 tick 再检查；未破墙且未到末轮返回 `ongoing`/`tick_limit` 保留状态；末轮未破按墙血比例交叉相乘判胜/平（比例相同直接判平，不引入次级判据、不加赛）。

## 规则口径

- **目标优先级** `nearest_front_low_hp`：hex 距离升序 → 更靠前（更接近目标方敌人：敌方目标 row 大者优先、己方目标 row 小者优先）→ 当前 HP 低 → `order_key=(confirm_seq, unit_id)` 升序；跨方破平只用全局唯一 `unit_id`，不使用阵营序。
- **射程**：近战仅六邻接（hex 距离 1）；远程 `range_value` 按 hex 距离；攻墙固定 1 hex。
- **单位伤害**：`max(1, floor(攻击 × 100 / (100 + 目标防御)))`，全整数。
- **城墙伤害**：单次基础伤害 `max(1, floor(攻击 × wall_damage_coef))`（`wall_damage_coef` 定点 ×1000，首版 500 = 0.5），汇总后经 C-07 `applyTechWallDamage` 处理减伤/护盾。
- **护盾**：来源为 C-07 `SideTechState.wallShieldQuota/wallShieldRemaining`（500/1000/1800，升级只补档位差）；先吸收城墙伤害，溢出扣墙血；不计入墙血比例；不吸收单位伤害；跨轮保留、引擎不自动恢复。
- **农夫**：`kind: "farmer"` 仅登记在 `state.farmers`，不进入战场格/占位/目标池，近战远程均不可选中，也不参与接敌。
- **拒马/地形**：首版 `barricade_enabled=false`、`terrain_effects_enabled=false`、地形系数恒 1；配置若开启拒马直接报错，目标选择只有单位/城墙两类。
- **攻速**：`attack_interval` 经 `attackIntervalPct` 调整（最低 500ms）后换算整数 tick，向下取整；回合开始/入场后满一个间隔首次出手（1000ms → 每 10 tick 一次，10/20/.../130）。
- **单位属性扩展**：输入支持 `attackPctFixed` / `hpPctFixed`（定点 ×1000，1000=100%）/`defenseFlat`/`attackIntervalPct`，并叠加 C-07 `getUnitTechModifiers`；C-06/C-10 可把阵法/装备加成换算后传入。`setSideTechState` 会重算攻击与生命上限，当前 HP 仅按新上限截断、不补血。
- **确定性**：无随机数消费、无浮点、无墙钟/集合迭代顺序依赖；`combatDigest(state)` 使用 canonical SHA-256 摘要，`CombatTickResult` 按 `order_key` 输出攻击顺序，可逐 tick 重放比对。

## C-06 阵法与散兵补足接入（JYKJ-75）

`stepTick` 在行军后、攻击快照前执行成阵判定与排位，在扣血后执行补位/溃散缓冲/散阵；`src/core/formation/` 提供冻结配置解析与纯规则函数。

- **成阵/排位（G-05 v2.2.0）**：15 阵 82 槽按 D5 生成，敌方 `(-dq,-dr)`；默认交战可成阵、半径内锚点搜索与大阵墙前压缩；排位期无加成，主将不再因接敌被取消或锁死，成员以占格快照软跟随槽位（不穿行/不换位/不跟入同 tick 腾出的格）。大阵达到 maintain_threshold=4 即可部分成阵，小阵仍须满槽；`formation_place_timeout_ticks` 排位空闲超时取消并进入 15t 重试冷却。
- **补位/散阵**：小阵未接敌成员阵亡找 3 hex 内同兵种未接敌散兵补位（新成员到位才拿加成）；接敌中阵亡进入 3 tick 半档加成缓冲（不补位/不恢复/不收新成员）；将领阵亡、补位失败、大阵低于维持门槛立即/到期散阵。
- **散兵补足**：`scatter_line`（同类近战六邻列阵攻击间隔 ×0.92，最低 500ms）、关羽击杀回 6% 最大生命、张飞 15% 击退 1 hex（隔离 `Xorshift32Stream`，`effectSeed` 可固定）、诸葛亮每名射程内接敌友军 −5% 间隔最多 3 层；入阵/排位暂停，散阵恢复。
- **失败建议**：缺兵种/距离不足/接敌/槽位受阻/补位失败各一条公开信息建议，同原因 30 tick 冷却。
- **新增状态/事件**：`CombatState.formations`、`scatterLineUnitIds`；`CombatTickResult.formationEvents`、`advice`；单位状态 `formationId/formationSlotIndex/wallCommitted/scatterLine/soloActive/soloIntervalStacks`；事件含 `member_detached` 与散阵 `timeout/detached/stuck/stalled`。
- **软跟随/攻击（G-05）**：成阵主将（锚点）沿流场推进，成员以主将槽位为局部目标软跟随并受 `formation_leash_radius=5` 约束；主将停步由前排接战需求决定。C3 混合口径：远程/满足射程成员可行军攻击，近战邻接停步；墙前攻墙未接敌成员 `wall_committed` 豁免成阵征召。
- **保护/规避（G-05）**：成阵前排拦截近战威胁、后排让位且不越线；`backline_melee_evade_enabled` 对非成阵远程和成阵 back 成员生效；移动源新增 `formation_soft_follow` / `formation_yield` / `backline_evade`。散阵新增 `timeout/detached/stuck` 与 `member_detached` 事件、30t 重建冷却、跨轮开战前人数重检。
- **回退/边界**：新行为开关全部置 0 时回到严格锁步旧口径（保留 10t 重试/999t 停滞原语义）；首版无拒马，成员转攻拒马立即散阵分支不可达；`effectSeed` 默认固定常量，C-11 回放应显式传入派生种子。

## 与下游衔接

- **C-06**：在 `stepTick` 同 tick 事件序中承接成阵/补位/散阵与阵法加成；本模块已提供单位修正字段、`order_key` 攻击序、逐 tick 状态与事件。
- **C-08 AI**：只读公开状态（`getState()` 剔除未公开对手信息由 C-09 负责）。
- **C-09**：按 `round`/`finalRound` 调用 `runRound`，跨轮保留 engine 或重放 `getState()`；`ongoing/tick_limit` 表示本轮未分胜负进入下一轮。
- **C-11**：`match_seed + config_version + per_round_orders + opening_snapshot` 重放时按相同输入构造 engine；逐 tick 比较 `combatDigest(result.state)` 与事件序列。
- **B-14**：读取 `CombatTickResult` 的 `entries`/`generalSpawns`/`attacks`/`unitHits`/`wallHits`/`deaths` 驱动表现。

## 已知边界

- 本模块实现 C-06 阵法对接；AI（C-08）、回合状态机（C-09）、局外结算（C-10）、回放存档整合（C-11）与真机表现由下游负责。
- 城墙减伤经 C-07 `applyTechWallDamage` 接入，先按单次基础伤害向下取整再聚合；首版无拒马分支与地形系数。
