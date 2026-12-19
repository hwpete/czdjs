# C-07 科技系统 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师（Agent）
- 工单：JYKJ-62 / C-07（父任务 JYKJ-44 CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / 配置版本 `2.0.0`
- 设计依据：系统设计 v2.0/v2.0.1 §4、§6.7、附录 A.3；开发规格 v2.0 §6.7/§8.9/§8.9.1/§8.9.2/§8.9.3；数据文档 v2.0 D9/D10；验收用例 v2.0.1 §H（TC-TECH-01）及科技相关口径

## 结论

通过（本地纯逻辑单测与构建校验）。`src/core/tech/index.ts` 完成 11 族 33 行科技配置读取与校验、第 3/6/9 轮三选一（1 通用 + 2 个不同非通用族）、默认通用项、暂选/预览/确认/关闭、提前锁定与超时默认原子提交、同族升阶替换、立即生效的资源/名额/护盾/减伤效果、双方独立随机流与回放快照。科技不占金币；已确认科技不重复应用。未接 B-12 界面、C-09 状态机、C-05 战斗伤害，也未做抖音开发者工具/真机验证。

## 交付物

- `src/core/tech/index.ts`：配置校验（`createTechConfig`）、初始状态（`createTechState`）、科技轮判断（`isTechRound`/`techRoundNumbers`）、三选一抽取（`drawTechOffer`）、暂选/预览/确认（`setProvisionalTech`/`previewTechChoice`/`confirmTech`/`closeTechPanel`）、锁定与超时提交（`commitPendingTech`/`commitTechOnLock`/`resolveTechDeadline`）、即时资源应用（`applyTechResourceEffects` 及组合入口）、单位/军费/城墙减伤/护盾查询与伤害路由（`getUnitTechModifiers`/`computeGoldBonusPerRound`/`computeWallDamageReduction`/`applyWallDamageReduction`/`applyTechWallDamage`）、回放与局末清空（`toReplayTech`/`clearTechForMatchEnd`）。
- `src/core/tech/README.md`：接口说明与下游（B-12/C-09/C-05/C-08）衔接约定。
- `tests/tech.test.mjs`：18 项 `node:test` 单测。
- `package.json`：`test:unit` 纳入 `tests/tech.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记 TC-TECH-01 为已覆盖（本地单测），证据路径 `evidence/c07/verification.md`。
- `evidence/c07/verification.md`：本记录。

## 命令与实际结果

| 命令 | 退出码 | 实际结果 | 证据位置 |
|---|---:|---|---|
| `node --test tests/tech.test.mjs` | 0 | tests 18, pass 18, fail 0 | 终端输出 |
| `npm.cmd run typecheck` | 0 | 零错误 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0，35 artifacts） | 终端输出 |
| `npm.cmd test` | 0 | tests 231, pass 231, fail 0 | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | `tests/case-map.csv` |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1,545,737 bytes） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1,545,737 bytes, sha256 `f6eb7549ff8d9380abe64d658db8c5d95f9c2d4e11c22886c8051c00694bcbc2`） | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 | 结果 | 证据（`tests/tech.test.mjs`） |
|---|---|---|
| TC-TECH-01 | 通过（本地单测） | 提前锁定/超时走同一 `commitPendingTech`：有暂选取暂选、无暂选取 `defaultOptionId`（默认通用项）；已确认后再确认/锁定返回 `applied:false, alreadyConfirmed:true` 且状态不变；科技确认前后 `resourceState.gold` 保持 58；关闭面板不确认且不丢暂选 |
| 配置基线（11 族 / 33 行） | 通过（本地单测） | 33 行、11 基础族各 1–3 阶全部启用；方向计数 军事 3 / 农业 3 / 城防 3 / 通用 2；缺行、族字段不一致、通用标记不一致、`tier` 与后缀不符、计数效果非整数、轮次间隔非 3、非通用族不足均抛 `TechConfigError` |
| 三选一与默认项 | 通过（本地单测） | 仅第 3/6/9 轮可抽（1/2/4/5/7/8/10 返回 `NOT_TECH_ROUND`）；每组 3 张为 1 通用 + 2 个不同非通用族、族不重复；默认项为通用族且唯一标记 `isDefault`；同轮重复抽取幂等且不新增随机消耗；未确认时不能跳到下一轮（`PENDING_TECH`） |
| 双方独立随机流与可复现 | 通过（本地单测） | 同 seed 同方两次抽取选项完全一致、RNG 快照一致；`player.tech` 消费不改变 `player.draw`/`ai.draw`/`ai.tech` 计数；存在种子使双方选项不同；候选种子 1–199 中双方选项可出现差异 |
| 暂选/预览/确认/关闭 | 通过（本地单测） | 预览显示当前档位 0 → 目标 1、旧/新值与差值；暂选可改、非法选项 `INVALID_OPTION`；暂选与关闭面板不改 `selected`、不产生收益；确认未指定选项时取暂选，无暂选取默认；确认后拒绝再改（`ALREADY_CONFIRMED`） |
| 升阶替换 | 通过（本地单测） | 扩军 t1 +4 → t2 净差 +4 → t3 净差 +6（`selected` 始终只保留当前档，不三段相加）；预览显示 before 4 / after 8 / +4 |
| 名额与资源即时效果 | 通过（本地单测） | 扩军 t1/t2/t3 使容量/上限 24/60 → 28/64 → 32/68 → 38/74；广屯追加空田位 4→5→6→7 且再追加受上限 7 限制、不送农夫；精耕使 `farmYieldPerSlot` 8→10→12→15 且不直接增加当前粮食；军费 t1/t2 给下轮 +3/+6，当前金币仍 58，`advanceRound` 带 `goldBonus` 下一轮 +31 |
| 城墙减伤与护盾 | 通过（本地单测） | 瓮城 t1 护盾 500；受 380 伤害后剩余 120，升 t2 仅补档差 500 → 剩余 620、额度 1000；再受 700 伤害先扣护盾 620、溢出 80；升 t3 补 800 → 剩余 800；满分族不再进入后续抽取；加固 t1 对 500 伤害 460，升 t2 替换为 430（非叠加）；加固+修补同类型加算 240 → 380；≥100% 标 `abnormal` 且减伤后保底 1 |
| 单位加成聚合 | 通过（本地单测） | 强弩只作用于 `unit_gongbing` 攻击（80→140 替换），铁壁只作用于 `unit_daodun` 生命（120→200 替换）；其他兵种为 0；不与不同目标相加 |
| 回放与局末清空 | 通过（本地单测） | `toReplayTech` 按族 ID 排序导出所选 `{familyId, techId, tier}` 与护盾额度/剩余；`clearTechForMatchEnd` 返回空科技与 0 护盾的新状态 |

## 未验证项与剩余风险

- **未做 UI 状态帧/抖音开发者工具/真机验证**：B-12 科技三选一/只读/详情页尚未实现；本单为纯逻辑模块，无渲染与触控。B-12 验收时需复核 `isDefault` 角标、暂选/确认/关闭交互与只读列表。
- **未接 C-09 状态机**：15s 共用倒计时、提前锁定与 UI 倒计时联动、前后台规则由 C-09 实现；本单只提供可原子提交的接口与单测。TC-TECH-01 中“与已确认操作同一事务”在状态机与回放层仍需联调验证。
- **未接 C-05 战斗结算**：`attack_pct`/`hp_pct` 与装备/阵法同目标加算、城墙减伤在攻城伤害公式中的最终取整、护盾扣减后的城墙 HP/判平口径由 C-05 接入后回归（TC-SHLD-01/02、TC-WIN-01）。本单验证的是科技侧聚合与路由输入。
- **未接 C-04 回合写盘**：`advanceRound` 的 `goldBonus` 已在单测中验证 `computeGoldBonusPerRound` 衔接；完整回合/存档/回放夹具整合归 C-09/C-11。
- 池不足/空池分支已实现并单测跳过逻辑，但首版标准池（2 通用 + 9 非通用、单局最多 3 轮）不会自然耗尽；极端的“通用族全部升满后无通用项”仅通过构造状态单测，非正常对局路径。
- 当前工作区包含阶段 5 其他并行子单的未提交改动；本单未提交 Git，待父任务 JYKJ-44 复核后统一处理。
