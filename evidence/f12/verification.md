# F-12 备战/教程/守墙攻城/匹配成功修复 验证记录（2026-12-21）

## 变更摘要

1. **备战敌方预览原位显示 + 不强制全景 fit**（`src/view/pages/prep-actions.ts`、`src/game/runtime.ts`）
   - `buildEnemyPreviewTokens` 优先使用 AI 存活单位的真实 `cell`（战斗中结束位置），仅 `cell=null` 的新部署单位使用敌方部署区兜底槽位并避开已占用格，不再把全部敌人搬到城墙前。
   - 备战不再自动 fit：首轮匹配入场后从 200% 我方出兵口视角打开并**保持**（与匹配入场结束镜头一致）；后续轮次继承上一轮战斗结束相机（战斗、备战相机互相继承，不再强制改回全景）。
2. **教程切步骤去闪屏**（`src/view/pages/tutorial.ts`）
   - 移除步骤切换时整屏 `globalAlpha` + 位移淡入，直接渲染下一步，避免点完一步切到下一步时闪屏。
3. **教程成阵延时**（`src/core/tutorial/index.ts`）
   - 新增 `TUTORIAL_FORMATION_HOLD_TICKS = 20`：锁定后成阵生效先停留 20 tick（约 2s）再推进到步骤 6 / 结束，避免成阵后立刻结束。
4. **攻城不再堆多排**（`src/core/map/index.ts`、`src/core/movement/flow.ts`、`src/core/movement/engine.ts`）
   - 墙前 `flowGoalCells` 纳入城门前的 3 个入口格（每方 10 个可攻城位，原仅 7），流场目标 10 格；己方入口格仍不可作流场中途格；单位可进入对方墙前入口格作为攻城终点并攻击城墙，减少空位不站、后人堆叠多排。
5. **匹配成功明显界面与提示**（`src/view/pages/match.ts`）
   - 成功界面停留 900→**1200ms**（总自动入场仍 1900ms，后续 700ms 进入 200% 对局开始镜头）；「匹配成功」字号放大至 44px 加粗，面板改为高对比金边亮底，提示文案 22px 粗体，进入战斗按钮增加金色光圈。
6. **全程 200% 保持**（`src/view/pages/prep-actions.ts`、`src/game/runtime.ts`）
   - 移除匹配入场后 480ms 拉远到全景的交接动画；首轮备战保持 200% 出兵口视角，后续备战/战斗沿用上一相机，只有玩家手动操作相机或双击复位才改变。

## 验证

- 新增/更新测试：
  - `tests/prep-actions.test.mjs`：敌方存活单位按真实 cell 预览、仅 fallback 用部署区且避让已占用格
  - `tests/map.test.mjs` / `tests/movement.test.mjs`：墙前目标 10 格（含入口格）、流场 437 格、对侧入口格可攻墙终点
  - `tests/tutorial.test.mjs`：成阵后保持 20 tick 再推进步骤 6
  - `tests/flow-e2e.test.mjs`：首轮备战 200% 保持、下轮备战/战斗继承上轮战斗相机
  - `tests/matchmaking.test.mjs` / `tests/motion.test.mjs`：成功界面、提示与随后 200% 入场镜头
- `npm.cmd run typecheck`：通过
- `npm.cmd test`：524 / 524 通过，0 失败
- `npm.cmd run build:douyin` / `package:check`：PASS（72 files, 2,700,725 bytes, sha256 `0a45a4948a96a8e24a817547565ef5f363922a135ba1ada84d5f3b9d6f4caf77`）
- `npm.cmd run assets:check`：PASS（49 resources）

## 未验证 / 说明

- 真机/开发者工具实际观感未记录：备战原位敌方预览可读性、保持 200% 时全局视野、教程切步无闪与成阵 2s 停留、10 个墙前攻城位使用效果、匹配成功 1.2s 界面与提示可读性。
- 墙前每方最多 10 个相邻攻城位为地图几何上限；超出单位仍会在后方等待，不再出现墙前入口空位无人而全堆后方的现象。
- 设计/数据文档同步与真机录屏仍待补。
