# 去掉锁定等待页面 v0.5（2026-12-25）

- 来源：HuangWei 评论 `01a2ada2-667c-7f22-84a9-f26413df9293`（附图顶部胶囊「第 3/10 回合 · 对手准备中」）：「这个页面去掉，锁定后直接无法进行出战就可以了」
- 变更：取消锁定等待页/顶部胶囊，玩家锁定后停留在备战页，仅禁用出战/征兵/换字/招田/锁定等操作；AI 1s 锁定后直接进入战斗入场动画。

## 实现

- `src/game/runtime.ts`：`routeToCurrentPhase` 的 `lock_wait` 分支不再 `showRevealForRound`/创建 SCR-07；若当前在科技页则 `popPage("none")` 回到备战；保持在备战页（`PREP_PAGE_ID`）展示锁定态；AI 锁定后 `battle_started` 触发 `showBattleForRound`（`replacePage(battle,"none")` + 320ms 入场推镜/墨线/HUD 淡入）。
- `src/view/pages/prep-actions.ts`：备战页渲染固定 `suppressLockedCover: true`，锁定后不再画「已锁定/等待对手」大卡/遮罩；`locked` 状态下原有输入校验继续拦截征兵/点牌/长按换字/招农/锁定，按钮置灰、操作区压暗。
- 保留 `lock-reveal.ts` 模块与单测（运行时不再路由到它）；没有新增页面/文案。
- 测试更新：`tests/flow-e2e.test.mjs` 断言锁定后 `currentPageId=SCR-05`、`reveal=null`、备战 `locked=locked`，1s 后进战斗；`tests/prep-actions.test.mjs` 断言锁定态不再显示「锁定后不可再操作」弹层且操作锁依然生效。

## 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,707,020 bytes, sha256 `a31a8b08b2c92a5c7f310b67f6ce0e44721833b4aff22f52cda203201acec4fe`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机观感（锁定后停留在备战页、按钮置灰/操作区压暗、1s 后战斗入场）。
