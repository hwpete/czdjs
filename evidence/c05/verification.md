# C-05 战斗模拟 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师（Agent）
- 工单：JYKJ-73 / C-05（父任务 JYKJ-44 CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / 配置版本 `2.0.0`
- 设计依据：系统设计 v2.0.1 §4/§5.6；开发规格 v2.0.1 §4.1–§4.7、§5.6、§6.5；数据文档 v2.0 D6/D7；验收用例 v2.0.1 §D/§F（TC-TGT / TC-CBT / TC-WIN / TC-SHLD / TC-ORD）

## 结论

通过（本地纯逻辑单测、类型检查与既有全量测试）。已实现确定性战斗模拟核心：同 tick 快照事件序（入场→行军→接敌/攻击快照→汇总扣血→阵亡释放→攻墙→胜负检查）、`order_key=(confirm_seq,unit_id)` 跨方稳定排序、目标优先级 `nearest_front_low_hp`、近战/远程/攻墙射程口径、整数伤害公式、城墙/护盾（复用 C-07 `applyTechWallDamage`）、每 tick 每方唯一内入场格放行 1 单位与武将部署区生成、农夫不可选中、首版无拒马、130 tick 先结算第 130 tick 再判定、双墙同破判平、末轮比例交叉相乘判平、整数定点与确定性摘要。未实现 UI/渲染/AI/回合状态机/阵法（分别由 B-14/C-08/C-09/C-06 承接）。

## 交付物

- `src/core/combat/config.ts`：`createCombatConfig` 读取并校验 `units`/`generals`/`mode_params`/`economy_params`/`map`、固定 130 tick、`wall_damage_coef=0.5`、`wall_attack_range=1`、禁拒马/地形系数 1；内嵌 C-03 `movementConfig`。
- `src/core/combat/formulas.ts`：`isTargetableCandidate`、`compareTargetPriority`、`selectAttackTarget`、`computeUnitDamage`、`computeWallBaseDamage`、`compareWallRatio`（整数交叉相乘）。
- `src/core/combat/index.ts`：`CombatEngine`（`stepTick`/`runRound`/`startRound`/`addUnits`/`setSideTechState`/`getState`/`getHistory`）、`simulateBattle`、`combatDigest`。
- `src/core/combat/README.md`：入口、同 tick 事件序、规则口径、C-06/C-08/C-09/C-11/B-14 衔接与已知边界。
- `src/core/movement/engine.ts`：新增 `removeUnits()`（阵亡当 tick 释放占用，供 C-05 复用 C-03，不改变既有行为）。
- `tests/combat.test.mjs`：15 项 node:test 单测（覆盖 TC-CBT/TC-ORD/TC-SHLD/TC-TGT/TC-WIN 与浮点/确定性检查）。
- `package.json`：`test:unit` 纳入 `tests/combat.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记本单 14 条已覆盖用例与证据路径。
- `README.md`：新增 C-05 战斗模拟章节。
- `evidence/c05/verification.md`：本记录。

## 命令与实际结果

| 命令 | 退出码 | 实际结果 | 证据位置 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 零错误 | 终端输出 |
| `node --test tests/combat.test.mjs` | 0 | tests 15, pass 15, fail 0 | 终端输出 |
| `npm.cmd run test:map:build` / `test:map` | 0 | PASS（244 rows：113 TC + 131 UI-AC；由设计基线 + COVERED 生成并只读复核） | `tests/case-map.csv` |
| `npm.cmd test` | 0 | tests 266, pass 266, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0，35 artifacts，content sha256 `081e6372…407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，1,554,227 bytes，sha256 `8554939b…a901`） | `dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files，1,554,227 bytes，sha256 `8554939b…a901`） | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 | 结果 | 覆盖内容（`tests/combat.test.mjs`） |
|---|---|---|
| TC-TGT-01 | 通过（本地单测） | `compareTargetPriority` 断言 hex 距离→靠前（敌方目标 row 大、己方目标 row 小）→低 HP→`order_key`；`confirm_seq` 先于 `unit_id` |
| TC-TGT-02 | 通过（本地单测） | 近战 `range_value=1`，距离 2 不选中、距离 1 选中 |
| TC-TGT-03 | 通过（本地单测） | 远程 `range_value=6` 选中 hex 距离 6、距离 7 不选中 |
| TC-TGT-04 | 通过（本地单测） | 远程距墙 >1 不出手；贴墙无兵时攻墙；贴墙且射程内有敌兵时只打敌兵不越兵攻墙 |
| TC-TGT-05 | 通过（本地单测） | 配置 `barricade_enabled=true` 被拒；状态无 barricade 字段/单位；所有攻击 `targetType` 仅 `unit`/`wall` |
| TC-TGT-06 | 通过（本地单测） | 农夫 `isTargetableCandidate=false`，近战/远程选择均跳过；引擎 `state.farmers` 独立登记，不入 `state.units`/占位/目标池 |
| TC-SHLD-01 | 通过（本地单测） | C-07 确认 `tech_d2_t1/t2/t3` 得 500/1000/1800；战斗 380 伤害后剩 120，升二阶补差到 620；下一轮开始前保持 620，再受 380 后 240，不自动恢复 |
| TC-SHLD-02 | 通过（本地单测） | 700 城墙伤害先由 500 护盾吸收、200 溢出扣墙血至 4800；墙血比例按 4800/5000=0.96；单位互殴不扣护盾/墙血 |
| TC-WIN-01 | 通过（本地单测） | `compareWallRatio` 等比例判平、交叉相乘比较；末轮空战场等墙血 `ratio_draw`/draw、无加赛；墙血高低分别判 `final_ratio` 胜负 |
| TC-ORD-01 | 通过（本地单测） | 双方 `confirm_seq=5` 时攻击序列按 `unit_id` 为 `a1` 先于 `z9`（非阵营序）；两次运行攻击序列与 digest 一致 |
| TC-ORD-02 | 通过（本地单测） | 双方多单位 `pending_entry` 每 tick 每方最多 1 个入场，内入场格分别为 `(9,27)`/`(10,2)`，门格恒空；内入场格被占时队列不进场 |
| TC-CBT-01 | 通过（本地单测） | 关羽每 10 tick 攻墙 15，13 次共 195 恰在第 130 tick 破墙并判 `ally_win/wall_broken`；第 129 tick 前未破；未破且非末轮返回 `ongoing/tick_limit` |
| TC-CBT-02 | 通过（本地单测） | 同 tick 互杀：两次攻击均结算、双方 `killed` 并移除；攻墙同 tick 双破返回 `draw/double_wall` |
| 浮点/确定性 | 通过（本地单测） | `computeUnitDamage`/`computeWallBaseDamage` 整数边界；战斗状态/攻击/扣血/城墙事件全为安全整数；同输入重跑 digest 与攻击序列一致 |

## 说明与解释性约定

- 首次出手：回合开始/入场后满一个 `attack_interval` 首次出手（1000ms → 每 10 tick，攻击 tick 10/20/.../130），使第 130 tick 自然覆盖一次结算；`attackIntervalPct` 调整后按整数 tick 向下取整、最低 500ms。
- 目标“更靠前”按目标方视角更接近其敌人：敌方目标 row 大者优先，己方目标 row 小者优先。
- 攻墙仅当单位与敌方城墙 hex 距离 ≤ `wall_attack_range=1` 且射程内无可选敌兵；攻城伤害与普攻同 tick 快照/同一伤害批次。
- 城墙伤害先按单次 `max(1,floor(attack×0.5))` 汇总，再交 C-07 `applyTechWallDamage` 处理减伤与护盾；护盾余额直接来自 C-07 `SideTechState.wallShieldRemaining`，技能升级由 C-07 `confirmTech` 补档位差。
- 待入场队列、等待武将、城墙/护盾与场上单位状态跨轮保留；`finalRound` 未显式传入时仅 `round >= rounds_total(10)` 启用比例判胜。

## 未验证项与剩余风险

- 未执行抖音开发者工具/真机验证：本单为平台无关纯逻辑模块，无 UI/Canvas/触控/音频；表现层由 B-14/E-09 承接。
- 阵法成阵/补位/散阵、散兵补足、AI、回合状态机、局外结算与回放存档整合未接入（C-06/C-08/C-09/C-10/C-11 承接）；本单已提供单位修正字段、逐 tick 事件、`order_key` 顺序与 `getState()` 供下游接入。
- 城墙减伤经 C-07 `applyTechWallDamage` 接入时先按单次基础伤害取整再聚合，极端分数攻击在“先聚合再乘减伤”与逐次取整间可能有 1 点差异，待 C-06/C-11 联调用例确认口径。
- 100/120 单位压测与 tick P95/P99 性能未采集，由 E-09 承接；本单仅验证确定性逻辑单测。
- 当前工作区包含阶段 6 其它并行子单改动（B-01/B-06 等）；本单改动尚未提交 Git，待父任务 JYKJ-44 复核后按授权统一提交。
