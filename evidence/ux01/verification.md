# UX-01 SCR-02 阵容页 v0.2 — 本地验证记录

- 日期：2026-12-24
- 任务：JYKJ-123（F-17，UX-01 v0.2 编码落地；父任务 JYKJ-44 / CZDJS-0008）
- 规格：`evidence/ux01/阵容页UX改版规格_v0.2_已批准.md`；线框：`wireframe-approved-main.png`、`wireframe-approved-detail-panel.png`
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.2`

## 后续交互修订（2026-12-24，HuangWei 评论）

- 点击顶部已出战/空槽选中后，点击页面空白取消选中（`selectedSlot=null`，隐藏徽标与行高亮；无选中时点已解锁列表行不替换、不置 dirty；再点任一槽恢复选中；筛选/按钮/长按不取消）。
- 验证：`tests/loadout.test.mjs` 新增「UX-01 follow-up: tapping blank cancels the selected deployed slot and row tap needs a selection」，20/20 通过。

## 结论

本地验证通过（限规格范围内）。SCR-02 已按 v0.2 落地：标题「阵容」居中无返回、槽位「当前替换位」徽标与 1 行装备摘要、底部详情面板（全宽贴底限高、标题与底栏固定、内容拖拽滚动与裁剪、当前装备项 3px 描边高亮、无上阵/装配并上阵/一键装备按钮）、5 筛选空态与「查看全部」、配置 0 将空态、底栏两行常驻保存状态、离开自动保存（失败留页并常驻原因）、Q4 替换/下阵/互换保留装备条目并持久化、本页字号 token 化与大字适配。OVL-07 阵法弹窗未改。

## 命令与结果

| 命令 | 结果 |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `node --test tests/loadout.test.mjs` | PASS（19/19，含 8 条 UX-01 v0.2 用例） |
| `node --test tests/flow-e2e.test.mjs` | PASS（6/6；新增 home→阵容→修改→离开自动保存→重进恢复；保存失败留页+底栏失败原因；重试成功离开） |
| `npm.cmd test` | PASS（531/531） |
| `npm.cmd run build:douyin` | PASS（72 files / 2,641,425 bytes） |
| `npm.cmd run package:check` | PASS（72 files / 2,641,425 bytes） |
| `node scripts/render-ux01-evidence.mjs` | PASS（5 个状态 SVG + 状态摘要 JSON） |
| `npm.cmd run test:map` | PASS（245 rows: 114 TC + 131 UI-AC） |

## 证据文件

- 渲染脚本：`scripts/render-ux01-evidence.mjs`
- 状态摘要：`evidence/ux01/ux01-v0.2-render-summary.json`
- 截图（SVG，Edge 无头导出同名 PNG）：
  - `ux01-v0.2-main-default.svg/.png`（默认：徽标、装备摘要、两行底栏、`✓ 已保存`）
  - `ux01-v0.2-filter-empty.svg/.png`（筛选「魏」空态 +「查看全部」）
  - `ux01-v0.2-detail-panel.svg/.png`（底部详情面板、当前装备项描边高亮、固定标题/底栏）
  - `ux01-v0.2-large-text.svg/.png`（大字/高对比：主界面无重叠）
  - `ux01-v0.2-large-detail-scroll.svg/.png`（大字底部面板 750×900：限高滚动与裁剪）
- 单测/集成：`tests/loadout.test.mjs`、`tests/flow-e2e.test.mjs`；case-map：`tests/case-map.csv`（UI-AC-111、TC-UI-08）

## 文档同步

- `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md` §5.3 与 UI-AC-111
- `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv` SCR-02（L01–L11，新增保存状态/空态/底部面板限高滚动/离开自动保存）
- `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md` 新增 TC-UI-08
- `src/view/pages/README.md` B-04 章节与 `evidence/b04/verification.md` 过期标注

## 未验证项与风险

- 抖音开发者工具/真机：胶囊避让、底部安全区/圆角、字体渲染、拖拽滚动手感、长按 400ms 触感、当前装备项与副标题实际对比度（按 token 计算值）均未实测。
- 真机性能：底部面板拖拽滚动帧率未采集。
- 已有 B-04 初版证据（`evidence/b04/ui/*`）保持历史，不覆盖；已在 `evidence/b04/verification.md` 标注过期。
- 工作区并行未提交改动（非本单文件）未回退、未提交。
