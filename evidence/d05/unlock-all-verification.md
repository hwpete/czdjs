# 三武将放开（初始解锁关羽/张飞/诸葛亮）验证记录

- 日期：2026-12-20
- 需求来源：HuangWei 评论「给玩家放开张飞，关羽，诸葛亮三个武将」（JYKJ-96 后续）
- 范围：只放开武将；装备（武器/盔甲）解锁与碎片掉落规则不变；默认出战阵容仍为关羽，玩家可在阵容页自由勾选 1–3 名。

## 1. 实现

- `src/core/save/schema.ts`：新增 `INITIAL_UNLOCKED_GENERALS = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"]`；`createDefaultSave()` 的 `unlocked.generals` 默认包含三名武将（`loadout.selected_generals` 仍默认仅 `gen_guanyu`）。
- `src/core/save/index.ts`：导出 `INITIAL_UNLOCKED_GENERALS`。
- `src/game/runtime.ts`：启动加载存档成功后执行 `ensureAllGeneralsUnlocked()`；对旧存档（例如仅解锁关羽）补齐缺少的 `gen_zhangfei` / `gen_zhugeliang` 并写回；已是三将时不写盘。其他进度、碎片、装备、设置、战绩、教学状态保持不变。
- 图鉴/阵容/元数据/掉落逻辑沿用 `save.unlocked`：三将显示已拥有，可直接在阵容页编入预设/出战；军费/掉落权重表未改；已拥有武将不再进入随机掉落池，装备碎片仍可正常掉落与解锁。
- 设计文档同步：`zzdjs_design/sys_design/字战三国_游戏系统设计_v2.0.md` §2.1 初始解锁说明、§10 能力扩张说明与附录 A.4 解锁表；`zzdjs_design` 与仓库副本 `sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §8.11 `unlock_threshold` 说明（原 3/5 片门槛保留为数据表历史值）。

## 2. 测试

- 更新默认存档期望（`tests/save.test.mjs`、`tests/meta.test.mjs` 清档后默认解锁三将）。
- 需要旧锁定状态覆盖的用例显式将 `unlocked.generals` 置为 `["gen_guanyu"]`（`tests/dex.test.mjs`、`tests/home.test.mjs`、`tests/loadout.test.mjs`、`tests/meta.test.mjs`、`tests/result.test.mjs`）；移除默认已全解锁后重复 push `gen_zhangfei` 的无效夹具写入（`tests/save.test.mjs`、`tests/settings.test.mjs`）。
- 新增端到端用例（`tests/flow-e2e.test.mjs`）：预置仅解锁关羽的旧存档 `save_version=1`，执行 `runtime.boot()` 后 `unlocked.generals` 自动变为 `["gen_guanyu","gen_zhangfei","gen_zhugeliang"]`，默认阵容仍为关羽，无运行时错误。

## 3. 门禁实测（本地）

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` | PASS：524 tests / 524 pass / 0 fail（含新增旧档放开用例） |
| `npm run config:check` | PASS（config_version 2.0.1，35 artifacts，content sha256 `9d04afee…05c9`） |
| `npm run assets:check` | PASS（49 resources / 1,368,025 bytes） |
| `npm run test:map` | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm run build:douyin` | PASS（72 files，2,645,715 bytes，sha256 `6aaabd79…647f`） |
| `npm run package:check` | PASS（与构建 sha256 一致） |

## 4. 未验证项 / 风险

- **未验证**：真机/抖音开发者工具中存档覆盖升级、阵容页实际点选三将、图鉴三将已拥有显示与完整对局手感（留 E-09/T-01 真机验证）。
- 旧存档在启动时补发武将会产生一次存档写入（generation+1），属预期行为；若写盘失败仅记录 `unlock all generals failed` 日志，下次启动重试，不阻塞进入主界面。
- 武将均已解锁后，随机胜利掉落池仅剩装备；原武将碎片仍保留在历史存档中且不再增长。若希望保留武将碎片收集展示，可另行调整掉落池。
