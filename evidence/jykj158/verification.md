# JYKJ-158 备战/出战页阵型配方验证记录

日期：2026-12-28
范围：SCR-05 备战/出战页按 `selectedGeneralIds` 展示所选武将的阵型名称与配方；只读展示，不改抽字、阵法数值、AI 或存档 schema。

## 已执行验证

共享工作区当前基线（包含同一工作区其它任务尚未提交的基线改动）：

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep-formation-recipes.test.mjs tests/prep.test.mjs tests/prep-actions.test.mjs` | PASS（53 tests，0 fail） |
| `npm run typecheck` | PASS |
| `npm test` | PASS（628 tests，0 fail） |
| `npm run config:check` | PASS（config_version 2.1.5，53 artifacts，content sha256 `e9c819a57cbd249ce4e596ac7a1b3a0a9c2553c1bc1357d9518d271aee541cd6`） |
| `npm run build:douyin` | PASS（81 files，3,050,181 bytes，package sha256 `f7b243b66077bddee96d6019f157b110b41bde212a0cac7a867f905fce239dcb`） |
| `npm run package:check` | PASS（81 files，3,050,181 bytes，同 sha256） |

F-23 隔离工作树（基于 `67ff6b6`，仅含本单改动）：

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep-formation-recipes.test.mjs tests/prep.test.mjs tests/prep-actions.test.mjs` | PASS（53 tests，0 fail） |
| `node scripts/render-jykj158-evidence.mjs` | PASS（6 SVG + 6 PNG + `render-summary.json`；该工作树为 config_version 2.1.4） |

## 本地渲染证据

- `evidence/jykj158/prep-1-general.png` / `.svg`：仅关羽，显示 `关羽 · 青龙偃月阵`、`主将×1 · 刀盾×2 · 弓兵×1`。
- `evidence/jykj158/prep-2-generals.png` / `.svg`：关羽 + 张飞，逐条显示两将配方。
- `evidence/jykj158/prep-3-generals.png` / `.svg`：关羽 + 张飞 + 诸葛亮，三列配方均完整落在 44px 配方条内，无横向串列。
- `evidence/jykj158/prep-3-generals-large-contrast.png` / `.svg`：大字 + 高对比 + 减少动效模式，配方不与资源行、兵营、操作按钮或安全区重叠。
- `evidence/jykj158/prep-empty-no-generals.png` / `.svg`：未选武将空态 `阵型配方：未选武将`。
- `evidence/jykj158/prep-empty-no-config.png` / `.svg`：已选武将但无配置空态 `阵型配方：暂无配置`。
- `evidence/jykj158/render-summary.json`：渲染摘要、几何区间与交互状态断言。

## 覆盖要点

- 配方由 `formations` / `formation_slots` / `units` / `generals` 配置派生，聚合相同兵种/标签数量；支持 `required_unit_id`（含 `@general`）与 `required_tag` 可读标签。
- 1–3 名武将逐条展示；重复/空 id 去重，未知/无配置不崩溃；只读状态不增加按钮、弹窗或事件处理。
- 不遮挡顶栏、战场、屯田行、兵营、招募/锁定操作、侧边队伍条和安全区；`largeText` + `highContrast` 模式通过渲染与几何断言。
- 配方渲染不推进、不暂停比赛时钟；`rulesOpen` 保持 false，`actionCount` 保持 0。
- 未改抽字规则/权重/费用（F-22 由同阶段并行任务处理），未改阵法数值、AI、存档 schema。

## 未验证项与风险

- 未运行抖音开发者工具、真机或真机字体/触控/胶囊安全区验证；本地证据为真实 `createPrepActionsPage` 绘制路径的 SVG 与 Edge headless PNG。
- 隔离提交基于 `67ff6b6` 时，完整工作区基线中仍有其它并行任务未提交的依赖（如 `ReferenceUnitStat` 导出与资源基线）；按规范未把这些无关改动纳入本提交，因此完整 `typecheck`/`npm test` 结果来自当前共享工作区的合并基线，而不是仅本提交的裸分支。
- 回滚：单独 revert 本提交即可；无配置迁移或存档兼容风险。
