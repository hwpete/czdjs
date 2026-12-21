# F-11 交互与体验修复 验证记录（2026-12-21，HuangWei 反馈 7 项）

## 变更摘要

1. **兵营第一页空位自动补位**（`src/view/pages/prep.ts`、`src/view/pages/prep-actions.ts`）
   - 新增 `visiblePrepBarracksSlotMap`：抽掉空槽，后续页非空卡牌按顺序前移补齐第一页；点击/长按按显示位置映射回真实 `slotIndex` 生效。
   - 第二页卡数归零时自动回到第一页（`prep-actions` 更新时）。
2. **守墙/后排拥堵优化**（`src/core/combat/index.ts`）
   - 守墙拦截由「所有单位奔向被占据的威胁格」改为按单位射程分配 **威胁周围空闲攻击格**（确定性：距离→行列排序、占位/预留去重、既有目标格保持稳定），后排近战/远程自动分散进入可攻击位置，不再全部堵在威胁格后。
3. **去掉战斗中的提示**（`src/view/pages/battle.ts`）
   - 战斗页不再绘制 `drawFormationBadges` / `drawBroadcasts`（成阵/散阵/缺员建议浮层与徽标提示），保留静态状态栏与回合结束/详情等必要信息。
4. **资料百科滚动裁剪**（`src/view/pages/reference.ts`）
   - 列表绘制前按 `contentRect`（标题栏下方内容区）执行 canvas clip，滚动时行内容不再穿到返回键/标题栏区域产生重影文字。
5. **匹配成功放大后不瞬间回 100%**（`src/view/pages/prep.ts`、`src/view/pages/prep-actions.ts`、`src/game/runtime.ts`）
   - 新增 `computePrepEntryFocusCamera` 与 `PREP_INTRO_HANDOFF_MS=480`：匹配入场后首轮备战从 200% 我方出兵口视角开始，在 480ms 内平滑拉远到全景 fit（`easeOutCubic`），不再一帧从 200% 跳到 100%；玩家手动拖动/缩放/双击复位会立即接管相机。
6. **匹配成功界面与提示恢复**（`src/view/pages/match.ts`）
   - 匹配成功先显示 SCR-04b：对手/我方「已就绪」阵容、`MATCH_READY_TEXT`、`MATCH_SUCCESS_HINT`、「进入战斗」按钮与倒计时；保持 900ms 后交叉进入对局开始 200% 镜头（总自动入场仍 1900ms；`reduced_effects` 直接显示成功界面并在 500ms 后入场）。
7. **回合间闪屏与本轮结果消失**（`src/view/pages/battle.ts`、`src/game/runtime.ts`）
   - 战斗「回合结束」结果增加 120ms 淡入 + 末尾 300ms 淡出（`roundEndAlpha`），结果先自然淡出再进入下一回合备战；全局页面 fade 时长 240→300ms，保留旧页在下/新页 alpha 交叉淡入。

## 测试与验证

- 新增/更新测试：
  - `tests/prep.test.mjs`：兵营空槽补位、显示位置→真实槽位点击映射、第二页空时回退
  - `tests/combat.test.mjs`：守墙后排单位分散进入射程格、互不叠格、不站在威胁格
  - `tests/battle.test.mjs`：战斗页不渲染浮层提示；回合结束结果淡出 alpha 与消失帧
  - `tests/matchmaking.test.mjs`：成功界面文案/按钮/倒计时 + 后续对局开始镜头
  - `tests/flow-e2e.test.mjs`：按页面显示槽位映射部署卡牌；首轮备战从匹配镜头平滑过渡到全景
- `npm.cmd run typecheck`：通过
- `npm.cmd test`：513 / 513 通过，0 失败
- `npm.cmd run build:douyin` / `package:check`：PASS（72 files, 2,684,829 bytes, sha256 `c9770f0640ef274b9c64cd5c58dcd56ed1cd2c55a98debbe9fb49af0c6d185d2`）
- `npm.cmd run assets:check`：PASS（49 resources）

## 未验证 / 说明

- 抖音开发者工具/真机实际观感未记录：补位后点击命中、守墙分散战斗节奏、战斗无提示后的可读性、资料百科滚动裁剪边缘、匹配成功界面时长与 200%→全景平滑拉远手感、回合间结果淡出与 300ms 交叉淡入的流畅度。
- 第 5 项采用「200% 平滑拉远到全景」而非永久保持 200%，以同时满足备战需看到敌方布阵；如仍需全程保持 200% 需另行确认。
- 设计文档/数据文档口径未同步；本轮未改变数值配置、存档 schema、随机流与回放摘要格式。
