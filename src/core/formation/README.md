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

- 已成阵后的阵形模板保持、偏离成员走回槽位的专用行军尚未实现，沿用 C-03 流场推进并保持加成（临时偏离不取消加成）；待 B-14 真机表现与试玩反馈再定。
- 首版关闭拒马（`barricade_enabled=false`），"成员转攻拒马立即散阵"分支不可达。
- 散兵列阵/单走效果仅用于战场内单位，不涉及局外养成或 UI 表现层。
