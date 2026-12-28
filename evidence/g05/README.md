# JYKJ-165 G-05 阵法优化证据

- 配置版本：`2.2.0`
- content digest：`91dbb25f23597bd2ed40d079163775b7895657a0d87788ba057bc7132f1ee414`
- 证据生成日期：2026-12-28
- 地图 / 配方 / 存档 schema：未改变（20×30、15 阵/82 槽、saveVersion 1）

## 复跑命令

```powershell
npm run config:check
npm run typecheck
npm test
npm run build:douyin
npm run package:check
node scripts/g05-formation-matrix.mjs
node scripts/g05-stress-perf.mjs
$env:G05_EVIDENCE_DIR = "evidence/g05"
node scripts/t03-battle-scenarios.mjs
node scripts/f21-regression.mjs
node scripts/g02-balance-30.mjs
```

## 结果摘要

### 15 阵 × 10 场景矩阵（`matrix-after.json`，150 次确定性模拟）

- 交战成阵：`engage` 15/15 在 ≤20 tick `formed`。
- 合法墙前锚点成阵：`wall_anchor` 15/15。
- 墙前压缩/部分成阵：`wall_front_attempt` 9/15 成阵（大阵可用部分槽位；其余因 `wall_committed` 豁免按设计不征召）。
- 移动安全：`runsWithOverlap=0`、`runsWithIllegalMove=0`、`runsWithLeashViolation=0`，观测最大主将距离 `5`。
- 散阵：`stalled` 2 次、`stuck` 3 次、`detached` 0 次；最大取消次数 1、最大排位尝试 2。
- **未达理想门禁的观测**：`open_march` 130 tick 内到达墙前/射程的阵为 11/15；Bagua/Chibi/Jinsuo/Jiangdong 在未改变基础移速与 5 hex leash 的前提下仍在单轮内推进但未完成贴墙（保持 `formed`，不是卡死或散阵）。这是相对 G-04 评论 §6 理想口径的剩余差距，待决策人确认是延长评估窗口、优化成阵行军速度还是调整验收口径。

### 既有战斗场景/模糊/压测（`scenarios-report.json`）

- 既有 30 场景中 29 个 `ok`；唯一失败 `S01d_three_generals_same_side` 是既有夹具落点被当前地图阻挡（构造阶段报 blocked cell），不是 G-05 运行时行为。
- 40 组 fuzz：`0` findings。
- `S_stress_120_units`：130 tick、0 状态违规、0 重复占格/越界。

### 120 单位性能（`stress-perf.json`）

- 同 seed、同夹具，`legacy`（8 个 G-04 开关全 0）与本版各取 3 次中位数。
- legacy median：400.00 ms；本版 median：473.31 ms；`overheadPct=18.33%`（≤20%）。
- 0 违规；同 seed 两次逐 tick `combatDigest` 完全一致；报告含内存采样（非强制 GC，仅作观测）。

### 30 seeds 平衡与回归

- `g02-balance-30.json`：`baseline_all9_ai_all9` 与 `fixed6_player_derived_ai` 各 30 seeds，均 playerWin 40% / aiWin 60% / draw 0%，`outsidePoolDraws=0`。
- `regression.json`：F-21 回归 30/30 PASS（config 2.2.0）。

### 自动化门禁

- `npm test`：641/641 PASS（Node v24.22.3，2026-12-28）。
- `npm run typecheck`：PASS。
- `npm run config:check`：PASS（config_version 2.2.0，53 artifacts）。
- `npm run build:douyin`：PASS（81 files，3027985 bytes）。
- `npm run package:check`：PASS。
- `npm run assets:check`：PASS（49 resources）。
- `node scripts/build-test-map.mjs --check`：PASS（249 rows）。

## 未验证 / 待确认

- 真机抖音小游戏上的手感、可读性和帧表现：未验证（本轮在 Node 仿真与 bundle/package 门禁验证）。
- 上述 `open_march` 4 个慢速大阵的单轮贴墙理想口径：未满足，保留为待决策风险；未擅自修改兵种/武将基础数值。
- 既有 `S01d_three_generals_same_side` 夹具的 blocked-cell 数据问题：既有问题，未在本任务修改。
