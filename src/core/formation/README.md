# C-06 阵法成阵/排位/补位/散阵/散兵补足

纯逻辑、确定性模块：`src/core/formation/`，供 C-05 `CombatEngine` 与后续 B-14/C-09/C-11 复用。规则依据系统设计 v2.0 §6/§10.3、开发规格 §4.2–§4.4、数据文档 D5/D8 与验收 TC-FORM-01~10、TC-SCT-01~10。

## 入口

```ts
import {
  createFormationConfig,
  adviceForReason,
  formationSlotCells,
  validateFormationSlots,
  matchFormationAttempt,
  planFormationAnchor,
  computeScatterLineUnitIds,
  resolveKnockbackTarget,
} from "./src/core/formation/index.ts";

const formationConfig = createFormationConfig(tables); // 需含 formations / formation_slots / mode_params / units
```

`createCombatConfig(tables)` 已自动解析并挂载 `formationConfig`，引擎测试/集成无需单独构造。

## 冻结配置与 D8 常量

- `formations` / `formation_slots` 来自 E-06 冻结表；启动时校验：15 阵法 / 82 槽位（v2.1.6，具体 `required_unit_id`，每阵 1–2 种兵种）、`@general` 槽唯一且偏移 (0,0)、槽位连续、小阵 6 个（3–4 槽）`maintain_threshold=0`、大阵 9 个（5–8 槽）`maintain_threshold=4`、`bonus_scope=self_only`。
- `mode_params.formation_join_radius` 必须为 3。
- D8 首版常量（数据文档未入配置表，模块内以具名常量固化并导出）：
  - 散兵列阵 `unit_daodun`/`unit_changqiang` 同类六邻相邻：攻击间隔 ×0.92、向下取整、最低 500ms；不叠加；骑兵/弓兵不参与。
  - 关羽散兵击杀回血 `6%` 最大生命（仅最后一击，助攻不计）；张飞散兵攻击 `15%` 击退 1 hex（目标格被占、界外、墙体/拒马无效）；诸葛亮散兵射程内每名已接敌友军攻击间隔 −5%、最多 3 层。
  - 小阵接敌中成员阵亡：剩余成员半档加成维持 3 tick 后归零散阵；缓冲期不补位、不恢复、不收新成员。
  - 五类失败原因各对应 §10.3.4 一条下一步建议；同原因冷却 30 tick（`FORMATION_ADVICE_REPEAT_WINDOW_TICKS`，调参待试玩）。

## 引擎接入（C-05 `CombatEngine`）

同 tick 顺序：入场 → 行军（排位中将领原地、成员走邻步到槽位）→ 成阵判定/接敌检查 → 攻击快照 → 扣血/阵亡 → 补位/溃散缓冲/散阵 → 散兵补足与统计重算。

- `CombatState.formations`：`placing` / `formed` / `buffer`、成员槽位与当前生效加成、缓冲剩余 tick、替补信息。
- `CombatTickResult.formationEvents`：`placing_started` / `formed` / `placement_cancelled` / `buffer_started` / `replacement_started` / `replacement_arrived` / `scatter` / `scatter_line_enter|exit` / `solo_heal` / `solo_knockback` / `advice`。
- 单位状态新增 `formationId`、`formationSlotIndex`、`scatterLine`、`soloActive`、`soloIntervalStacks`；`attackIntervalMs`/`intervalTicks` 为当前生效值。
- 张飞击退使用独立 `Xorshift32Stream`（`CombatEngineOptions.effectSeed`，默认 `DEFAULT_EFFECT_SEED`），不占用 E-07 的抽字/科技/掉落随机流；回放需固定同一 `effectSeed`。
- 阵法/装备/科技加成均以整数定点 ×1000 累加：同一单位的生命/攻击百分比先由输入、科技、阵法相加再向下取整；生命上限降低只截断当前 HP，不回血不额外扣血。

## 验证

`node --test tests/formation.test.mjs` 覆盖 TC-FORM-01~10、TC-SCT-01~10 与 JYKJ-156 阵型 v2.1.6 回归（含配置校验、15 阵/82 槽与 6 small+9 large 分类、镜像 `(-dq,-dr)`、两将争兵、补位成功/失败、7 槽八卦/赤壁与 8 槽疾风成阵/维持/散阵、全阵法部署锚点、溃散缓冲、散兵列阵、关羽/张飞/诸葛亮单走效果与暂停恢复、五类建议去重与公开信息边界、确定性重放）。

## 已知边界

- G-05 默认启用锚点软跟随；把 `formation_soft_follow_enabled` 等新开关全部置 0 时退回严格锁步模板。G-05 的 120 单位性能与 15 阵矩阵证据见 `evidence/g05/`。
- 首版关闭拒马（`barricade_enabled=false`），"成员转攻拒马立即散阵"分支不可达。
- 散兵列阵/单走效果仅用于战场内单位，不涉及局外养成或 UI 表现层。


## G-05 阵法优化（配置 v2.2.0）

- **配置**：`CombatConfig.formationBehavior` 解析 `mode_params` 新增的 21 项字段（3 组距离/冷却/维持数值与 `formation_engage_form_enabled`、`formation_soft_follow_enabled`、`formation_wall_relax_enabled`、`formation_front_intercept_enabled`、`formation_march_attack_allowed`、`formation_large_partial_enabled`、`formation_back_yield_enabled`、`backline_melee_evade_enabled` 开关），范围/default 由 `createCombatConfig` 校验；不改存档 schema。
- **成阵**：`planFormationAnchor` 在 `formation_anchor_search_radius` 内找合法锚点；大阵墙前可压缩到 ≥`maintain_threshold` 个有效槽位并以部分成员成阵（空槽不给加成）。接敌不再阻断成阵；排位无进度达到 `formation_place_timeout_ticks` 取消，失败重试与散阵重建分别走 15/30 tick 冷却（全 0 开关回退旧版 10t/999t 口径）。
- **移动与攻击**：主将/锚点沿流场推进，成员以主将（或锚点）为参照走自己的局部 BFS 软跟随，目标与移动始终夹在 `formation_leash_radius=5` 内；主将受前排接战需求约束停步。C3 口径下远程/满足射程成员可行军攻击，近战邻接才停；墙前攻墙未接敌成员标记 `wall_committed` 并豁免征召。
- **保护与规避**：成阵前排按 `formation_guard_radius` 拦截威胁后排的近战，后排不越前沿线；`backline_melee_evade_enabled` 对非成阵远程与成阵 `line=back` 统一生效，落格以增大到主威胁距离、保留攻击目标、安全优先，无合法格原地反击；移动源新增 `formation_soft_follow` / `formation_yield` / `backline_evade`。
- **散阵/事件**：`scatter` 新增 `timeout/detached/stuck`，新增 `member_detached` 事件；`placement_cancelled` 支持 `timeout`。大阵分离/卡死成员后按维持门槛重检，跨轮 tick 1 在开战前重检人数。战报 reason 映射已同步。
- **验证**：`tests/formation-g04.test.mjs`、`tests/formation.test.mjs`（0 开关旧口径）、`scripts/g05-formation-matrix.mjs`、`scripts/g05-stress-perf.mjs`；矩阵与 30 seeds 证据在 `evidence/g05/`。
