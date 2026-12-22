# F-12 备战页侧边出战队伍栏 验证记录（2026-12-21，修订版）

## 本版修订（按用户反馈）

- **仅显示本回合出战队伍**：我方名单仅来自 `resourceState.units`（当前在场/待入场/等待出生单位，含武将/兵种）；**移除屯田农夫条目**，`farmSlots` 不再进入队伍栏。
- **取消放大层**：移除放大按钮、放大层布局/绘制/遮罩/关闭按钮及 `zoom` UI 状态与相关交互；>10 名时仅显示靠城墙侧前 10 名，栏头显示真实总数，不再提供放大查看。

## 变更摘要

- `src/view/pages/prep.ts`
  - 队伍栏数据模型/布局/绘制/命中保留：我方固定右侧、敌方固定左侧，位于敌我墙带之间，不遮挡顶栏/屯田行/兵营/锁定按钮与墙带。
  - 从城墙侧起排序：我方从下侧己墙起（row 大在前，`row desc, col asc`，待入场/武将依次在后；`ally` 栏 item 0 在最靠下位置）；敌方从上侧敌墙起（`row asc, col asc`，`enemy` 栏 item 0 在最靠上位置）。
  - 展开最多显示 10 名；>10 名保留靠城墙侧前 10 名，栏头显示真实总数；收起态仅保留栏头与总数；栏头命中 88×88（`PREP_TEAM_TOUCH_SIZE=88`），视觉 64×64。
  - 无放大层：无放大按钮、无遮罩/弹层/关闭按钮，`PrepTeamBarsLayout` 仅含 `ally`/`enemy`；`teamBarState` 仅保留 `allyCollapsed`/`enemyCollapsed`。
  - 侧栏阻断地图拖动/双指缩放/长按与卡牌点击穿透；不触发任何 `PrepActionEvent`、不写 session/history/资源/回放。
  - 大字号、高对比、`reduced_effects`、全屏动态高度与底部安全区下重新计算布局，全部项在内容区内且可读。
- `src/view/pages/prep-actions.ts`
  - 我方名单仅 `resourceState.units`；已招农的屯田位不进入队伍栏（屯田行仍按原逻辑展示田位状态）。
  - 敌方仅复用既有公开战场预览 token（`options.enemyTokens`），不读取对手兵营/资源/本轮私有准备/科技；成员字段仅 `id/kind/glyph/name/status`，不展示概率或隐藏数值。
  - 状态快照暴露 `teamBarState` / `teamBars`（栏位矩形、栏头命中、可见项、总数、`overflowCount` 等），便于布局断言。
- `src/view/pages/index.ts`：导出队伍栏布局/命中/常量/类型，移除放大层相关导出。

## 证据与测试

- 单元/布局测试：`tests/prep-teambar.test.mjs`（8 项）
  - 左右阵营位置、不遮挡关键区域、命中 ≥88、无放大字段；
  - 仅显示本回合出战队伍、不含农民、城墙侧排序正确（含待入场/武将；敌方公开 token 排序）；
  - 敌方侧栏字段仅公开信息，不含兵营/资源/私有准备；
  - 收缩态上限 10、`+N` 仅作真实差额信息、无放大入口、折叠/展开与不误触准备操作/地图拖动；
  - >10 名仅显示靠城墙侧前 10 名、首项顺序稳定、无遮罩/关闭按钮/准备动作；
  - 大字号/高对比/减少动效/全屏安全区/短屏组合；
  - 100/120 单位压测下侧栏只读绘制稳定且仅保留前 10 名。
- 本地渲染截图（750×1334，本地 Canvas 语义 → SVG → Edge headless PNG，非开发者工具/真机）：
  - `evidence/f12-teambar/ui/F12-T01-open-basic.png`：双方 ≤10 默认展开。
  - `evidence/f12-teambar/ui/F12-T02-collapsed-10.png`：我方 13 / 敌方 12，各仅显示靠城墙侧前 10 名（无放大层、无农民）。
  - `evidence/f12-teambar/ui/F12-T03-fold.png`：我方收起仅栏头，敌方保持展开。
  - `evidence/f12-teambar/ui/F12-T04-large-contrast.png`：大字号+高对比+减少动效。
  - 生成脚本：`scripts/render-f12-teambar-evidence.mjs`，布局清单：`evidence/f12-teambar/ui/manifest.json`。

## 门禁实测

- `npm.cmd run typecheck`：通过
- `npm.cmd test`：532 / 532 通过，0 失败（含 `tests/prep-teambar.test.mjs` 8/8）
- `npm.cmd run build:douyin`：PASS（72 files, 2,717,400 bytes 左右，实际以本次输出为准）
- `npm.cmd run package:check`：PASS

## 未验证 / 说明

- 真机与抖音开发者工具观感未验证：侧栏在真实 200% 相机缩放下的遮挡感、安全区圆角、点击手感、100/120 单位实际帧率需真机复核。
- 敌方公开栏仅镜像当前战场已有的公开预览 token；锁定后的公开结果仍由 SCR-07 锁定公开页展示，备战页被替换后不额外刷新敌方栏。
- 设计/数据文档同步与真机录屏未包含在本单范围。
