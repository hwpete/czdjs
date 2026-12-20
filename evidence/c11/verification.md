# C-11 回放/确定性/存档整合 验证记录

- 任务：JYKJ-80 / C-11（父任务 JYKJ-44）
- 日期：2026-12-20
- 范围：`src/core/replay/match.ts`、`src/core/replay/index.ts`、`tests/replay-integration.test.mjs`、`package.json`、本文档
- 设计依据：系统设计 v2.0 §7、开发文档设计侧规格 v2.0 §4.6 / §8.13、验收用例 TC-DET-01~03 / TC-SAVE-05/06

## 交付内容

- `src/core/replay/match.ts`：新增 C-11 整合层
  - `createRecordedMatch` / `buildReplayFromMatch`：从 C-09 对局记录 `matchSeed + configVersion + configDigest + simVersion + prngVersion + openingSnapshot + orders`，开局快照含双方阵容/装备/模式/地图/初始金币与粮食/12 格兵营持字。
  - `runReplay`：按 replay 重放已确认有序操作（含手动锁定、科技确认、暂选科技、超时默认/暂选提交、招募/置换/招农/出战），逐步比对生成订单与回放订单，输出回合摘要、逐 tick 摘要、`inputDigest`、`finalDigest`、跨端 `resultDigest`。
  - 确定性模拟纯逻辑，不接触 `Platform`、存档或发奖；环境版本/摘要不匹配返回明确错误码。
  - `createReplayArchive` / `parseReplayArchive` / `serializeReplayArchive` / `verifyReplayArchive`：回放夹具可归档、可重跑校验并检测摘要/回合/订单篡改。
  - `settleReplayMatch`：显式将确定性模拟结果交给 C-10 `MetaService.settleMatch`，经 E-08 A/B 存档槽按对局 ID 幂等写盘发奖。
- `src/core/replay/index.ts`：重导出 C-11 整合接口。
- `tests/replay-integration.test.mjs`：7 项 node:test 用例。
- `package.json`：`test:unit` 纳入 `tests/replay-integration.test.mjs`。

## 已执行验证

| 命令 | 结果 |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | 通过（exit 0） |
| `node --test tests/replay-integration.test.mjs` | 7/7 通过 |
| `node --test tests/replay.test.mjs` | 已包含于全量测试，全部通过 |
| `node --test tests/*.test.mjs` | 413/413 通过 |
| `node ./scripts/config-pipeline.mjs check` | PASS（config_version 2.0.0） |
| `node ./scripts/sync-assets.mjs --check` | PASS（49 resources） |
| `node ./scripts/build-test-map.mjs --check` | PASS |
| `node ./esbuild.config.mjs` | PASS（game.js 769.7kb） |
| `node ./scripts/check-package.mjs` | PASS（72 files / 2,244,479 bytes） |

> 备注：本机 PowerShell 执行策略阻止 `npm.ps1`，因此使用等价的 `node` 命令直接运行 tsc、测试与构建脚本；未改动脚本内容。

## 用例覆盖

| 用例 | 覆盖点 | 证据 |
| --- | --- | --- |
| 回放结构 | seed/config_version/config_digest/simVersion/prngVersion、开局快照、有序订单、锁定/超时科技提交记录 | `C-11 replay structure packs...` |
| TC-DET-01 | 同一 replay 重跑两次，订单、胜负/原因/回合、回合摘要与逐 tick 摘要完全一致 | `TC-DET-01/02 same replay reruns...` |
| TC-DET-02 | 重放流场/移动/战斗结果与实况对局 `BattleRecord` 摘要逐回合一致 | 同上 |
| TC-DET-03 | 回放、订单、回合与逐 tick 摘要均可 canonical 序列化；tick 摘要仅接受安全整数 | `TC-DET-03 replay digests...` |
| 跨端摘要 | 等义 JSON 键顺序不同得到相同 `inputDigest/resultDigest/finalDigest`；config/sim/prng 版本不匹配拒绝 | `C-11 cross-end digest...` |
| 回放归档 | 归档序列化/解析/校验通过；摘要、订单、回合摘要被篡改可检出 | `C-11 replay archive...` |
| TC-SAVE-05 | 确定性重放不写存档；同一 `matchId` 重复结算 `duplicate=true`、不重复发奖/胜场；重载后 A/B 槽保留档案与已结算 ID | `TC-SAVE-05 replay simulation is pure...` |
| TC-SAVE-06 | 回放结算后清档需二次确认，重建默认档案并清除已结算 ID，重载保持默认 | `TC-SAVE-06 clear after replay settlement...` |

## 未验证 / 边界

- 仅覆盖首版 AI 本地对局回放与本地 A/B 存档；不含真人联机、服务端回放校验、云存档。
- 跨端一致以同算法 canonical 摘要与纯整数模拟为保证；未在第二端设备/运行时实测，跨端真机比对留待 E-09。
- 奖励回放状态（结算前解锁/碎片/首胜快照）未在首版启用，仍按开发规格 §4.6 标注待确认。
- 未提交/推送代码；等待父任务统一安排提交。
