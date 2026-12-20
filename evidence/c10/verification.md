# C-10 局外养成与数据 — 验证记录

- 任务：JYKJ-79 / C-10（父任务 JYKJ-44）
- 日期：2026-12-20
- 范围：`src/core/meta/index.ts`、`tests/meta.test.mjs`、`src/core/meta/README.md`
- 设计依据：系统设计 v2.0.1 §7/§8.3/§8.5/§10.1、开发文档设计侧规格 v2.0.1 §3.7/§8.11/§8.13/§8.14、数据文档 D7/D9、验收用例 v2.0.1 TC-DROP-01/TC-SAVE-05/TC-SAVE-06/TC-META-03/TC-PRE-02/TC-RES-01/TC-UI-04。

## 交付内容

- 新增 `src/core/meta/index.ts`：掉落抽样与首胜、连续解锁队列、预设阵容、6 步教学进度、战绩本地存储、清档、按对局 ID 幂等结算、C-09 `MatchResult` 转换。
- 新增 `tests/meta.test.mjs`：13 项 node:test 用例。
- 修改 `package.json`：`test:unit` 纳入 `tests/meta.test.mjs`。
- 新增 `src/core/meta/README.md` 与本文档。

## 已执行验证

| 命令 | 结果 |
| --- | --- |
| `node --test tests/meta.test.mjs` | 13/13 通过 |
| `node --test tests/meta.test.mjs tests/save.test.mjs tests/dex.test.mjs tests/loadout.test.mjs tests/match.test.mjs tests/barracks.test.mjs` | 87/87 通过 |
| `node --test tests/*.test.mjs` | 388/388 通过（含并行任务已有测试） |
| `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | 通过（exit 0） |

> 备注：本机 PowerShell 执行策略阻止 `npm.ps1`，因此改用等价 `node` 命令直接运行 tsc 与 node:test；未改动脚本内容。

## 用例覆盖

| 用例 | 覆盖点 | 证据 |
| --- | --- | --- |
| TC-DROP-01 | 权重 0–1（0.5/0.3/0.06/0.05/0.05/0.04）、bonus 0.30、首胜 1 片、池空、未解锁池重算、`drops` 流固定 seed 重放 | `tests/meta.test.mjs` 前 6 项与末项 |
| TC-SAVE-05 | 同一 `matchId` 重复结算不重复发碎片/胜场/首胜/战绩；重载后仍幂等；重开保留养成 | `TC-SAVE-05 settlement is idempotent...` |
| TC-SAVE-06 | 清档二次确认；重建默认档案；战绩与教学一并清空；重载保持默认 | `TC-SAVE-06 clear...` |
| TC-META-03 | 连续解锁按门槛排队、逐条确认或一键跳过、不阻塞、不自动替换阵容 | `TC-META-03 unlock queue...` 与多解锁用例 |
| TC-PRE-02 | 单套预设保存/沿用/临时修改互不污染；缺项校验；覆盖单套 | `TC-PRE-02 preset lineup...` |
| TC-RES-01（数据部分） | 奖励数据含碎片、池空标记、首胜保底、距离解锁进度 `fragmentProgress` | 首胜/池空/进度用例 |
| TC-UI-04 | 战绩摘要与本局结算数据一致、只写本地存储、损坏战绩可识别 | `TC-UI-04 history summary...` |
| TC-TUT-03（数据部分） | 教学结算不写普通碎片/胜场/首胜；教学步骤顺序与重试不污染普通进度 | 教学与退出/教学结算用例 |
| C-09 衔接 | `MatchResult(outcome=aborted)` 结算无奖励、无战绩、不写 `settled_match_ids` | `C-09 result integration...` |

## 未验证项与剩余风险

- B-15 结算页/战绩页的 UI 渲染与按钮交互不在本单范围，由 B-15 接入 `MetaSettlementResult`/`getHistory()` 后验证。
- 抖音开发者工具/真机验收（E-09）未执行。
- 战绩存储使用独立本地 key `czdjs.meta.match_history.v1`，避免修改 E-08 已冻结的 `SaveData` schema；若存档结算成功但战绩写入失败，返回 `historySaved=false` 与 `historyNotice`，尚未实现自动补偿同步。
- 清档为本地操作，无云端/跨设备同步；未实现商店、支付、广告。
