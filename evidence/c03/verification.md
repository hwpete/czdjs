# C-03 阵营流场 + A* 后备 + 定点移速 + 占位避让 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师（Agent）
- 工单：JYKJ-61 / C-03（父任务 JYKJ-44 CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / 配置版本 `2.0.0`
- 设计依据：系统设计 v2.0.1 §5.3–§5.5；开发规格 v2.0.1 §5.3–§5.5；数据文档 v2.0 D3/D4；验收用例 v2.0.1 §B/§C（TC-OCC/TC-AV/TC-PATH）

## 结论

通过（本地纯逻辑单测、类型检查与既有全量测试）。已实现确定性移动核心：每阵营共享缓存流场（目标为敌方墙前可攻击开放格，排除门格/墙体/内入场格/出生格）、局部 A* 后备（每 tick 上限 8 条并按 `order_key` 游标轮转，路径缓存/重算）、整数定点 `milli_hex_per_tick`（35/40/45/70→112/128/144/224）、1 hex 1 单位快照占位与预留/冲突/取消/阵亡释放、六边二着色 `((q+r)%2+2)%2` 前向/侧向候选及 `stuck_ticks>=3` 绕行/接敌线让位。不实现 UI、渲染、伤害与战斗结算。

## 交付物

- `src/core/movement/config.ts`：`createMovementConfig`（读取并校验 `occupancy`/`pathfinding`，可选 `hex_grid`）、`milliHexPerTick`、`lateralParity`/`parityPreference`、`forwardCandidates`/`lateralCandidates`、`compareCell` 等纯函数。
- `src/core/movement/flow.ts`：`buildFlowField`、`defaultFlowGoalCells`、`flowDistanceAt`、`flowGoalSignature`；多源 BFS 共享流场，open 格图排除墙/门/岩岸/双方内入场格/动态阻挡。
- `src/core/movement/astar.ts`：`findAStarPath` 多目标确定性 A*（`f→h→(q,r)` 破平，路径不含起点，内入场格仅可作起点）。
- `src/core/movement/engine.ts`：`MovementEngine`（`planTick`/`getReservations`/`cancelReservation`/`commitTick`/`stepTick`、`addUnits`/`updateUnit`、`getFlowField`/`invalidateFlowField`/`resetFlowGoalOverride`、`findAStarForUnit`）、`compareOrderKey`/`compareContentionPriority`、`movementSummary`/`movementDigest`。
- `src/core/movement/index.ts`、`src/core/movement/README.md`：模块导出与下游（C-05/C-06/C-11）接口约定。
- `tests/movement.test.mjs`：17 项 node:test 单测（覆盖 TC-OCC-01~06、TC-AV-01~06/08、TC-PATH-01~07）。
- `package.json`：`test:unit` 纳入 `tests/movement.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记本单 20 条已覆盖用例与证据路径。
- `evidence/c03/verification.md`：本记录。

## 命令与实际结果

| 命令 | 退出码 | 实际结果 | 证据位置 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 零错误 | 终端输出 |
| `node --test tests/movement.test.mjs` | 0 | tests 17, pass 17, fail 0 | 终端输出 |
| `npm.cmd run test:map:build` / `test:map` | 0 | PASS（244 rows：113 TC + 131 UI-AC） | `tests/case-map.csv` |
| `npm.cmd test` | 0 | tests 151, pass 151, fail 0（含阶段 5 并行单 B-07 套件） | 终端输出 |
| `npm.cmd run test:unit` | 0 | tests 135, pass 135, fail 0 | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，1539872 bytes，sha256 `3812b051…4caa3f`；含阶段 5 并行单改动） | `dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files，1539872 bytes，sha256 `3812b051…4caa3f`） | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 | 结果 | 覆盖内容（`tests/movement.test.mjs`） |
|---|---|---|
| TC-OCC-01 | 通过（本地单测） | 两单位以 `localGoal` 争同一格：仅 `confirm_seq` 高优先级 A 预留并移动，B `blocked` 等待 `stuck_ticks=1`、不叠放 |
| TC-OCC-02 | 通过（本地单测） | 双方单位互换目标格：快照占位阻止进入，双方 `moves=0`、原格不变、无交换 |
| TC-OCC-03 | 通过（本地单测） | 每 tick 仅落 1 格；目标格被占/预留不可进入，只能按前向候选绕行或等待；无穿行/跟入 |
| TC-OCC-04 | 通过（本地单测） | `planTick` 后 `getReservations` 含新格、旧格仍为当前 `cell`；`commitTick` 后切换新格、预留清空、原格释放 |
| TC-OCC-05 | 通过（本地单测） | `deadUnitIds` 当 tick 释放占格供 B 进入；`cancelReservation` 立即释放预留、二次取消返回 false、commit 不移动并记 `reservation_cancelled`；`stepTick({cancelledUnitIds})` 同样生效 |
| TC-OCC-06 | 通过（本地单测） | 岩岸/墙/门格流场距离为 null 且 A* 不可达；内入场格不可作 A* 目标/中间格（两侧入口绕行校验）；内入场格上单位可前向出场；阵位不额外阻挡（`formation_slot_blocks=false` 且可移入）；`localGoal` 指向内入场格被拒绝 |
| TC-AV-01 | 通过（本地单测） | `compareOrderKey` 与引擎同格竞争：`confirm_seq` 小者优先，其次 `unit_id` 字典序 |
| TC-AV-02 | 通过（本地单测） | `compareContentionPriority` 异常同序按目标距离→坐标 `(row,q)`→`unit_id` 稳定破平 |
| TC-AV-03 | 通过（本地单测） | 选取 `(q+r)` 奇偶与行奇偶不一致的格子，两前向距离相等；阻塞奇偶首选方向后，确定性选择另一前向候选（仍 row-1、不后退、距离不增） |
| TC-AV-04 | 通过（本地单测） | 纯左侧移成功后 `last_lateral=left`；下一 tick 解除阻挡时优先回前向并清零；`last_lateral=right` 且仅左横向可用时拒绝立即反向、等待 |
| TC-AV-05 | 通过（本地单测） | 连续 3 tick 全邻格阻挡：`moves=0`、`stuck_ticks` 1→3、`hexProgress` 封顶 1000；第 4 tick `stuck_ticks=3` 解锁左横向绕行（`r` 不变、不后退）；持续无路则继续等待 `stuck_ticks=4` |
| TC-AV-06 | 通过（本地单测） | 4 单位相邻争同一格：仅最小 `order_key` 进入；其余等待；终态无重叠、无互换；每单位占格唯一 |
| TC-AV-08 | 通过（本地单测） | 全网格前向候选恰为己方 `(q,r-1)/(q+1,r-1)`、敌方 `(q,r+1)/(q-1,r+1)`；与当前格距离均为 1；不出现 `(q-1,r-1)`/`(q+1,r+1)` |
| TC-PATH-01 | 通过（本地单测） | 1 单位与 20 单位首 tick 均仅构建 1 张阵营流场；`getFlowField` 同对象缓存；流场距离表 438 项与单位数无关；10 tick 周期重建（tick 0 建、tick 10 重建） |
| TC-PATH-02 | 通过（本地单测） | 10 个 `localGoal` 单位首 tick `astarRuns=8`、`astarQueued=2`，服务顺序按 `order_key`；次 tick 全部目标变更清缓存后游标从第 9 位起轮转服务 8 条 |
| TC-PATH-03 | 通过（本地单测） | 流场目标覆盖变化当 tick `flowBuilds=1/flowRebuilds=1` 且新目标距离 0；`localGoal` 变化重算 A*；路径仍有效时复用（0 条）；卡住后 `stuck_ticks` 1/2/3 不重复重算，达 3 时重算 1 条 |
| TC-PATH-04 | 通过（本地单测） | `milliHexPerTick` 35→112、40→128、45→144、70→224、1000→上限 999；引擎实测 35px/s 第 9 tick 首次落格余 8、第 18 tick 第二次落格余 16；40 第 8 tick 余 24；45 第 7 tick 余 8；70 第 5 tick 余 120；999+224 单 tick 仅 1 格余 223；全程整数无浮点 |
| TC-PATH-05 | 通过（本地单测） | 前方受阻后按奇偶偏好确定性选择可用前向候选，不左右抖动；距离不增加（见 TC-AV-03/04 用例） |
| TC-PATH-06 | 通过（本地单测） | 两引擎同初始单位、同 12 tick 脚本（含动态阻挡/目标覆盖/重置）：每 tick `movementDigest`、`movementSummary`、`moves`、`waits`、`stats`、流场距离表、目标格、A* 路径全部一致；模块不消费 RNG |
| TC-PATH-07 | 通过（本地单测） | 双方流场目标各 19 格：己方 row 2、敌方 row 27，排除对应内入场格、门格、墙体、岩岸；所有目标距离 0；所有 blocked/内入场格距离为 null，其余可通行格均有距离 |

## 说明与解释性约定

- 验收用例 v2.0.1 基线中不存在 `TC-AV-07` 行（§B 仅有 TC-AV-01~06、08）；本单按基线覆盖现有全部 TC-AV 条目，`TC-AV-07` 标记为 `未验证（设计基线未定义）`，未自行补造用例。
- §5.4「前 2 tick 等待；`stuck_ticks>=3` 后允许…」与 TC-AV-03/PATH-05「前方被挡按奇偶侧移」的落地口径：前向两个候选被挡后，立即按奇偶偏好尝试另一前向候选（仅选择流场距离有限且不增的前向格，仍前进不后退）；纯横向/任意降距邻格绕行/A* 局部路径与接敌线非降距让位仅在 `stuck_ticks >= stuck_ticks_threshold` 后启用；连续 3 次失败仍无路继续等待。等待会清空 `last_lateral`，纯横向移动记录方向，前向移动清零，防止立即反向抖动。
- 流场图按 D4/§5.5 排除双方内入场格（内入场格不参与中途穿行）；位于内入场格上的单位通过前向候选离场，不把入口格作为流场目标/中间格。出生格按内入场格口径处理。
- `dynamicBlockedCells` 与 `flowGoals` 作为通行图/目标变更与后续拒马/阵位接入点保留；首版地图无拒马、无地形效果。
- C-05/C-06/C-11 尚未接入：`stepTick` 每 tick 已返回 `moves`/`waits`/`stats`；`yielded=true`（接敌线让位）由 C-05 标记本 tick 不攻击；C-06 通过 `localGoal`/`updateUnit(engaged, localGoal)` 接入。

## 未验证项与剩余风险

- 未执行抖音开发者工具/真机验证：本单为平台无关纯逻辑模块，无 UI/Canvas/触控/音频；B-14/C-05/C-06 接入后再验证表现层。
- 接敌线非降距让位（`lateral_allow_non_reducing`）已实现但未有独立验收用例直接断言 `yielded=true` 场景；其前置条件（距最前接敌友军 ≤3 hex、`stuck_ticks>=3`、未接敌、不增对敌距离、不后退）在 `src/core/movement/README.md` 说明，待 C-05/C-06 联调场景覆盖。
- TC-PATH-06 的回放夹具/跨端摘要整合由 C-11 承接；本单仅验证模块级 `movementDigest` 与同输入一致性。
- 100/120 单位压力下的逐 tick 性能（tick P95/P99）未采集，由 E-09 真机/性能验收承接；本单验证了 20 单位流场共享与 438 格距离表。
- 当前工作区包含阶段 5 其它并行子单改动；本单改动未提交 Git，待父任务 JYKJ-44 复核后按授权统一提交。
