# D-05 经济数值优化验证记录（JYKJ-96）

- 日期：2026-12-20
- 负责人：游戏设计师
- 决策人：HuangWei（决策卡 `01a29364-2f94-7069-bc45-0f6c3141e2dc`；回复 `01a29367-6736-7179-8662-65d129de8a6f`）
- 确认结论：
  1. 金币方案 B：`gold_start=8`、`gold_per_round=16`。
  2. 教学初始金币同步为新首轮值：`24`。
  3. 军费科技 `+3/+6/+10` 保持不变。

## 1. 数值变更前后

| 参数 | 变更前（2.0.0） | 变更后（2.0.1） |
|---|---|---|
| `gold_start` | 30 | 8 |
| `gold_per_round` | 28 | 16 |
| `gold_first_round` | 58 | 24（8+16） |
| `gold_10_round_total` | 310（30+10×28） | 168（8+10×16） |
| 首轮可抽次数（4 金/次） | 14 次 | 6 次（正好用尽 24 金） |
| 10 轮总抽次数上限 | 77 次 | 42 次（正好用尽 168 金） |
| 每轮可抽次数 | 7 次 | 4 次 |
| 教学初始金币 `TUTORIAL_GOLD_START` | 100 | 24 |
| 征兵/置换、出战/招农、军费科技 | 4 金/4 金、0 金/0 金、+3/+6/+10 | 不变 |

说明：首轮金币 = `gold_start + gold_per_round`，第 2–10 轮每轮再发 `gold_per_round`，因此 10 轮总量 = `gold_start + 10 × gold_per_round`。

### 模拟对照（落表前方案评估，AI 决策 + 回合约 30 随机种子，非真人试玩）

| 方案 | 首轮金币 | 10 轮总量 | 总抽数（首轮） | 首次召将回合均值 | 第 1 轮部署量/方 | 整局部署操作/方 |
|---|---|---|---|---|---|---|
| 变更前（30/28） | 58 | 310 | 77（14） | 1.13 | 6.37 | 30.20 |
| **变更后 B（8/16）** | **24** | **168** | **42（6）** | **2.13** | **2.52** | **19.68** |

模拟结论：首轮爆发明显下降（首轮部署量约 −60%，整局部署/征兵约 −35%），首次召将从平均第 1.13 回合推后到第 2.13 回合；第 2–10 轮仍保持每轮 4 抽，不出现空转回合。该模拟仅作方案对比，不代表真人对局手感或平衡结论。

## 2. 交付物与位置

- 数据源表（唯一基线，`E:\codexProject\zzdjs_design`）与仓库副本 `sys_design/字战三国_数据表_v2.0.xlsx`：`economy_params` 4 行数值/说明/状态、`初始数据` 开局资源、`修订记录` 增加 v2.0.1；两份文件字节一致，SHA-256 = `a99ca742a7b0fee81f60afee14d9171cb6837f0ceb220112f09819bf74fec03e`。
- 配置管线：`config/schema.json` 的 `configVersion=2.0.1` 与 `source.sha256` 更新；`npm run config:build` 重新生成 `config/csv/`、`config/generated/`、`config/runtime.json`、`config/versions.json`（保留旧 `2.0.0` 绑定，新增 `2.0.1`）。
  - `config_version = 2.0.1`
  - `contentDigest = b76a3628236c014e4a84063f271e89e015477bba9cddd2214fc754359d53e9ad`
- 运行时代码：`src/core/tutorial/index.ts`（`TUTORIAL_GOLD_START=24`）；`src/core/barracks/index.ts`、`src/core/tech/index.ts` 默认 `configVersion` 改为 `2.0.1`；`src/view/pages/prep.ts` 默认场景金币示例改 24。
- 测试与夹具：
  - 金币断言改为从配置读取（`tests/barracks.test.mjs`、`tests/match.test.mjs`、`tests/prep-actions.test.mjs`、`tests/tech.test.mjs`、`tests/tutorial.test.mjs`、`tests/prep.test.mjs`、`tests/tech-ui.test.mjs`、`tests/ai.test.mjs` 等）；新增 barracks 边界测试「首轮 24 金恰好征兵 6 次，第 7 次缺金失败且不消耗随机；下轮发 16 金」（`tests/barracks.test.mjs`）。
  - `tests/config-pipeline.test.mjs` 增加 `gold_start=8 / gold_per_round=16 / gold_first_round=24 / gold_10_round_total=168` 断言与 `config_version=2.0.1` 绑定校验；`tests/config-runtime.test.mjs` 校验 `2.0.1`。
  - `tests/config-pipeline.test.mjs` 的配置校验多轮：`tests/flow-e2e.test.mjs`、`tests/case-map.csv` 等已按现行配置版本更新。
  - `fixtures/seed-registry.json`、`fixtures/replay/golden-replay.json`、`fixtures/stress/load-100-120.json` 绑定 `2.0.1` 与新摘要；golden-replay 开局 `initialGold=24` 并重算 `inputDigest=e5090e6c03e3bc26f9e273e59b1d0ea85a29e362f9c7db91c5eccc0dfd2249f5`；`fixtures/replay/golden-trace.json` 为纯战斗帧摘要，不依赖金币配置，未变。
- 文档与设计文件：
  - `zzdjs_design/sys_design`：数据文档 D7 与 D-05 说明、开发规格 §8.10 表与口径补充记录、游戏系统设计 §2.2/§8.5/附录 A.1 与 D-05 说明、验收用例 `TC-ECON-01` 与版本块 D-05 说明。
  - 仓库副本 `sys_design/`：数据文档与开发规格同步更新。
  - `zzdjs_design/ui_design`：UI 线框 7 处「金 58」示例改 24；UI 设计规格 R14 未验证项的旧金币曲线说明更新为 D-05 值。
  - 仓库 README 的 xlsx 基线 SHA-256、`src/core/barracks/README.md`、`src/core/match/README.md`、`src/core/tutorial/README.md`、`src/view/pages/README.md` 同步。
  - 教学 UI 证据：`scripts/render-b16-evidence.mjs` 预期文案改为金 24，并重新生成 `evidence/b16/ui/` 8 帧 SVG/JSON；`evidence/b16/verification.md` 同步说明。

## 3. 验证命令与实际结果（2026-12-20，本地工作区）

| 命令 | 结果 |
|---|---|
| `npm run config:build` | PASS：`config_version 2.0.1`，35 artifacts，content sha256 `b76a3628…9ad` |
| `npm run config:check` | PASS：`config_version 2.0.1`，35 artifacts，摘要一致；旧 `2.0.0` 绑定保留 |
| `npm run typecheck` | PASS |
| `npm test` | PASS：472 tests / 472 pass / 0 fail（含新增 D-05 边界测试） |
| `npm run assets:check` | PASS：49 resources / 1,368,520 bytes |
| `npm run test:map` | PASS：244 rows（113 TC + 131 UI-AC） |
| `npm run build:douyin` | PASS：72 files，2,626,428 bytes，sha256 `469f5d12…1da4` |
| `npm run package:check` | PASS：72 files，2,626,428 bytes，sha256 与构建一致 |

## 4. 未验证项与风险

- **未验证**：真人试玩手感、真机/抖音开发者工具内的前期节奏与 10 回合张力（由 E-09/试玩承接）；本次仅用 AI 决策模拟做相对对照，不作为最终体验结论。
- **未验证**：旧配置版本 `2.0.0` 的旧回放/旧存档在真机上的跨版本只读校验（本地由 `config/versions.json` 保留旧摘要、`config_version` 独立于 `saveSchema` 保证；未做真机回归）。
- **历史证据**：`evidence/b10`、`evidence/b11`、`evidence/b12` 等既有截图/渲染帧仍是 2.0.0 基线快照（金币 58/54）；本次未重渲染这些历史帧，其对应渲染脚本中的旧示例值未清理。当前页面运行时由配置驱动，取新值 24/16。
- **风险**：每轮基础金币降到 16 后，军费科技 `+3/+6/+10` 相对价值上升（三阶约占基础收入 63%，原 36%）；按 HuangWei 决策保持不变，需试玩观察是否过强。

## 5. 回滚方式

- 恢复本次配置提交并回退 `config/schema.json` 的 `configVersion` 到 `2.0.0`、`source.sha256` 到旧 xlsx 摘要，或直接 `git revert` 本提交；`config/versions.json` 仍保留 `2.0.0: 081e6372…407c` 绑定。
- 数据表 xlsx 的旧值可恢复为 `gold_start=30 / gold_per_round=28 / gold_first_round=58 / gold_10_round_total=310`、教学 `TUTORIAL_GOLD_START=100`；旧存档结构未改。
