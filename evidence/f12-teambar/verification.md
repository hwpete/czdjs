# F-12 备战页侧边出战队伍栏 验证记录（2026-12-21）

## 变更摘要

- `src/view/pages/prep.ts`
  - 新增我方/敌方公开队伍数据模型（`PrepTeamMember` / `PrepTeamRoster`）与布局/绘制/命中：
    - 我方栏固定右侧、敌方栏固定左侧，位于战场槽位内、敌我墙带之间，不遮挡顶栏/屯田行/兵营/锁定按钮与墙带。
    - 从城墙侧起排序：我方从下侧己墙起（row 大在前，`row desc, col asc`，待入场/武将/农夫依次在后；`ally` 栏 item 0 在最靠下位置）；敌方从上侧敌墙起（`row asc, col asc`，`enemy` 栏 item 0 在最靠上位置）。
    - 默认展开最多显示 10 名；>10 名时保留前 10 名并显示 `+N` 与「放大」入口（数量为真实差额，不伪造）。
    - 栏头/放大按钮命中热区 88×88（`PREP_TEAM_TOUCH_SIZE=88`），视觉 64×64 / 64×44；栏头点击折叠/展开；收起态仅保留栏头与总数。
    - 放大层显示全部成员，每排 10 名（`PREP_TEAM_ZOOM_COLUMNS=10`）：我方由下侧己墙逐排向上，敌方由上侧敌墙逐排向下；支持关闭按钮（88×88 命中）、点击面板外遮罩关闭、系统返回先关闭放大层；不暂停/不修改倒计时与备战状态。
    - 侧栏在手势层阻断地图拖动/双指缩放/长按与卡牌点击穿透；放大层拦截其下准备操作；不触发任何 `PrepActionEvent`、不写 session/history/资源/回放。
    - 在大字号、高对比、`reduced_effects`、全屏动态高度与底部安全区下重新计算布局，全部项在内容区内且可读。
  - `src/view/pages/prep-actions.ts`
    - `PrepSceneModel.team` 由 B-10/B-11 数据源生成：
      - 我方：当前 `resourceState.units` 全部在场/待入场/等待出生单位（武将/兵种）+ 已招农的屯田位农夫（`农/农夫`）；排序按城墙侧。
      - 敌方：仅复用既有公开战场预览 token（`options.enemyTokens`，即页面既有的公开战场信息），不读取对手兵营/资源/本轮私有准备/科技；成员字段仅 `id/kind/glyph/name/status`，不展示概率或隐藏数值。
    - 状态快照新增 `teamBarState` / `teamBars`，明确暴露双方栏位矩形、栏头/放大命中矩形、可见项、总数、`overflowCount`/`moreText`、放大层行与每项矩形。
  - `src/view/pages/index.ts`：导出队伍栏布局/命中/常量/类型。

## 证据与测试

- 单元/布局测试：`tests/prep-teambar.test.mjs`（8 项）
  - 左右阵营位置、不遮挡关键区域、命中 ≥88；
  - 城墙侧排序（我方 row desc / 敌方 row asc；含待入场、武将、农夫；公开敌方 token 排序）；
  - 敌方侧栏字段仅公开信息，不含兵营/资源/私有准备；
  - 收缩态上限 10、`+3/+2` 提示、折叠/展开、不误触准备操作与地图拖动；
  - 放大层全量、每排 10、双方城墙侧逐排排列、关闭按钮/遮罩/系统返回、不阻断倒计时与准备状态；
  - 大字号/高对比/减少动效/全屏安全区/短屏组合；
  - 100/120 单位压测下布局与绘制稳定（120 名放大 12 排×10，全部项在内容区内，绘制耗时断言 <1s）。
- 本地渲染截图（750×1334，本地 Canvas 语义 → SVG → Edge headless PNG，非开发者工具/真机）：
  - `evidence/f12-teambar/ui/F12-T01-open-basic.png`：双方 ≤10 默认展开。
  - `evidence/f12-teambar/ui/F12-T02-collapsed-10.png`：我方 13 / 敌方 12，收缩显示 10 并提示 `+3` / `+2`。
  - `evidence/f12-teambar/ui/F12-T03-fold.png`：我方收起仅栏头，敌方保持展开。
  - `evidence/f12-teambar/ui/F12-T04-ally-zoom.png`：我方 23 名放大，3 排（10/10/3），由下侧己墙向上。
  - `evidence/f12-teambar/ui/F12-T05-enemy-zoom.png`：敌方 12 名放大，2 排（10/2），由上侧敌墙向下。
  - `evidence/f12-teambar/ui/F12-T06-large-contrast.png`：大字号+高对比+减少动效。
  - 生成脚本：`scripts/render-f12-teambar-evidence.mjs`，布局清单：`evidence/f12-teambar/ui/manifest.json`。

## 门禁实测

- `npm.cmd run typecheck`：通过
- `npm.cmd test`：532 / 532 通过，0 失败（含 `tests/prep-teambar.test.mjs` 8/8）
- `npm.cmd run build:douyin`：PASS（72 files, 2,717,400 bytes, package sha256 `e6de344403f3c998d560a39f480bf0aa1b8765402bb565155e9458fd9057442a`）
- `npm.cmd run package:check`：PASS（72 files, 2,717,400 bytes, 同上 sha256）

## 未验证 / 说明

- 真机与抖音开发者工具观感未验证：侧栏在真实 200% 相机缩放下的遮挡感、滚动/安全区圆角、点击手感、动态帧率（100/120 单位真实渲染帧率）需真机复核。
- 敌方公开栏仅镜像当前战场已有的公开预览 token；锁定后的公开结果仍由 SCR-07 锁定公开页展示，备战页被替换后不额外刷新敌方栏。
- 设计/数据文档同步与真机录屏未包含在本单范围。
