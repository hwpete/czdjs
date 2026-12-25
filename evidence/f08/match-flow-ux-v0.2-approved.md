# 对局全程体验优化 v0.2（已批准并实现）

- 日期：2026-12-25
- 来源：HuangWei 评论 `01a2abfd-13f3-7c72-978a-cb17642a0e27`：`Q1:保持并改按钮;Q2保持无倍速/无暂停；Q3:采用；Q4:A；Q5:B;Q6：A;Q7:A;Q8:A;Q9:A`
- 方案文档：`evidence/f08/match-flow-ux-proposal-v0.1.md`（保留为调研/对比历史）
- 范围：对局全程的阶段过渡、锁定封阵、科技面板、战斗操作条/回合结束条、结算解锁弹窗与入场；不改玩法/数值/配置/存档 schema/随机流/回放摘要/音频与美术资源清单。

## 决策落定

| # | 批复 | 实现口径 |
|---|---|---|
| Q1 | 保持并改按钮 | 科技确认仍自动锁定本回合；按钮改「确认科技并锁定本回合」，脚注「确认后立即锁定本回合，不可改选」；关闭脚注「关闭不确认，倒计时继续 · 到点自动采用暂选/默认项」 |
| Q2 | 保持无倍速/无暂停 | 不新增加速/跳过/暂停；战斗操作条移除 `tick N` 技术文案与「无倍速/无暂停」常驻字样，保留自动战斗提示、回合与剩余时间 |
| Q3 | 采用同底接续 | 锁定等待不再整页 fade：`replacePage(revealPage,"none")`，在备战背景上原地绘制「已锁定」朱印 + 1s 进度条 + 双方状态 chip + 提示；锁定→战斗 `replacePage(battlePage,"none")` 且战斗页不再绘制 500ms 全屏深色遮罩（运行时 `entryOpeningMs=0`）；战斗→下一轮备战 `replacePage(prepPage,"none")` + `introHandoff` 非地图层 240ms 淡入/抽屉 420ms 滑入，并保留上一轮战斗相机（仅首轮使用入场 200% 相机）；战斗→结算 `replacePage(resultPage,"none")`，只保留结算自身 320ms 淡入/上移 |
| Q4 | A 纸卷面板 | 科技页不再整页 push 动画：`pushPage(techPage,"none")`，页面以同一备战底图（传入 `prepCamera`）为背景，面板自下滑入 240ms、纸色 veil 0.35×160ms；关闭 `popPage("none")`；卡片暂选/确认、详情 160ms 保留 |
| Q5 | B 精简弹窗 | 新解锁弹窗移除「一键跳过」「关闭」整行按钮，保留「知道了」（主）+「前往图鉴」（次）+ 右上 ×（88 热区）；`unlockSync`/`closeUnlocks`/`skipUnlocks` 回调与队列语义沿用（× 走 close，前往图鉴走 skip+openDex） |
| Q6 | A 保持操作 | 再来一局仍回匹配页并走完整 1s 成功 + 2s 纸墨入场（约 3s），未缩短 |
| Q7 | A 当前 8 格 | 备战兵营保持当前 8 格单行，不改容量/分页 |
| Q8 | A 保留四图标 | 备战顶栏保持 ‹/技/置/规 四个 88 图标，不加文字 chip；提示行合并为「单击出战/招农」「长按换字 4 金」；侧栏单位项高下限 18→28px |
| Q9 | A 回合结束城墙 | 回合结束条改「第 N 回合结束 · 城墙 己 X / 敌 Y」，时长 800→600ms（120ms 入 / 300ms 出淡出曲线沿用），不恢复 F-11 去掉的战斗浮层提示 |

## 改动文件

- `src/app/index.ts`：`popPage(transitionKind?)` 支持显式过渡类型（默认行为不变）。
- `src/game/runtime.ts`：对局内阶段切换 transition 调整、`prepCamera` 传给科技页、战斗 `entryOpeningMs: 0`、下一轮备战 `showPrepForCurrentRound(true)`、`introCamera` 仅首轮。
- `src/view/pages/lock-reveal.ts`：modal 原地封阵（朱印/进度条/双方 chip/提示），不再 55% 深色遮罩；非 lock_wait 状态只画背景。
- `src/view/pages/tech.ts`：面板滑入/veil 过渡、`prepCamera` 支持、确认/脚注文案、`openTechChoicePage` 使用 none。
- `src/view/pages/prep-actions.ts` / `prep.ts`：`introCamera` 分离相机与淡入；提示文案合并；侧栏项高下限 28。
- `src/view/pages/battle.ts`：顶栏移除独立科技 chip，操作条显示「自动战斗中 · 第 N 回合 · 剩余 Xs」+ 可点「已选科技 N」（88 热区）；移除全屏入场黑遮罩；回合结束条显示城墙。
- `src/view/pages/result.ts`：解锁弹窗 2 键 + ×；奖励区「奖励已保存」。
- `src/view/ui/tokens.ts`：`BASE_MOTION_MS.settle` 480→320。
- `src/core/battle/index.ts`：`BATTLE_ROUND_END_MS` 800→600。
- 测试同步：`tests/battle.test.mjs`、`tests/lock-reveal.test.mjs`、`tests/motion.test.mjs`、`tests/result.test.mjs`、`tests/tech-ui.test.mjs`、`tests/flow-e2e.test.mjs`、`tests/prep.test.mjs`（后两者为工作区既有改动，未纳入本提交）。

## 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 576 / pass 576 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,701,971 bytes, sha256 `4522d234657ce62d126f0357a4938f5fe1a3a046877dbe73654687e134279fdf`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

## 未验证 / 风险

- 真机/抖音开发者工具实际观感未验证：同底交接（prep 718 与 battle 1054 可视区不同，锁定→战斗为「无 fade、无黑遮罩、继承相机直切」，非逐像素同底）、科技面板滑入、封阵进度、回合结束条、结算 320ms 入场、解锁弹窗 2 键 + × 的触控/大字/高对比表现。
- 现有渲染证据脚本未全部重新生成；如需视觉截图需另跑对应 `render-*-evidence.mjs` 并回填。
- 设计基线 `E:\codexProject\zzdjs_design` UI 规格/状态表与 `tests/case-map.csv` 尚未同步本版文案/交互（Q1/Q5/Q9 等），待后续文档回写任务补齐。
