# F-13 人机 AI 锁定时机验证记录

## 规则

- 玩家手动锁定或 15s 超时自动锁定后进入 `lock_wait`，AI 在玩家锁定满 1000ms（`AI_LOCK_DELAY_AFTER_PLAYER_MS`）后锁定，再进入 2s `reveal` → 13s/130 tick `battle` → 下一轮回合 `prep`。
- 玩家锁定前 AI 不产生真实 `lock`；等待期间 SCR-07 保持「已锁定，等待对手」态，不新增提示弹窗。
- 前后台切换按真实经过时间判定：若返回时延迟已满，在返回时刻锁定 AI 并从返回时刻展示完整 2s 公开，不重置 1s 延迟、不跳过 `reveal`。

## 代码改动

- `src/core/match/index.ts`：新增 `AI_LOCK_DELAY_AFTER_PLAYER_MS = 1000`；玩家超时先只锁玩家进入 `lock_wait`，AI 在玩家锁定满 1s 后自动锁定；若锁定发生在 15s 截止后按超时默认/暂选科技语义记录。
- `src/core/replay/match.ts`：回放推进前为 `tech_confirm(trigger=lock, usedDefault=false)` 预置暂选科技，保证 AI 延迟锁定路径回放一致。
- `src/view/pages/lock-reveal.ts`：默认 `REVEAL_DEFAULT_AI_LOCK_DELAY_MS` 改为 1000（与核心常量同源）；等待起点从快照进入 `lock_wait` 的真实转移时间解析，重进等待页不重置延迟。
- `src/game/runtime.ts`：`showRevealForRound` 传入 `AI_LOCK_DELAY_AFTER_PLAYER_MS`。
- 锁定等待/公开弹窗背景：`PrepActionsPage.render(frame, { suppressLockedCover, suppressRulesModal })` 支持隐藏备战锁定弹窗与规则弹窗；`runtime.showRevealForRound` 的 modal 背景传入 `suppressLockedCover: true, suppressRulesModal: true`，避免本轮结果弹窗与备战「已锁定/等待对手」弹窗叠加。

## 本地时序证据

脚本：`node ./scripts/f13-timing-evidence.mjs` → `evidence/f13/timing.json`

- 玩家 1000ms 手动锁定：1000ms/1999ms `lock_wait` 且 `aiLocked=false`；2000ms（满 1000ms）`reveal` 且 `aiLocked=true`、`remainingMs=2000`；3999ms 仍 `reveal`（剩余 1ms）；4000ms `battle`。
- 玩家超时路径：15000ms `lock_wait`（玩家 `playerLockedByTimeout=true`、AI 未锁）；15999ms 仍未锁；16000ms `reveal`（AI `aiLockedByTimeout=true`，剩余 2000ms）；18000ms `battle`。
- 后台/重进：玩家 1000ms 锁定后直到 9000ms 才返回，返回即 `reveal`（剩余 2000ms，结束点 11000ms），不跳过公开。
- AI 先锁：500ms AI 锁定、800ms 玩家锁定后直接进入 `reveal`（剩余 2000ms）。

## 自动化验证

- `npm.cmd run typecheck`：PASS
- `npm.cmd test`：PASS（536 tests / 0 fail），含新增 `lock-reveal` 重新进入等待页边界测试、`flow-e2e` 运行时 999/1000ms 时序测试与 `prep-actions` 锁定弹窗/规则弹窗抑制测试；更新 `match.test.mjs`、`battle.test.mjs`、`tests/replay-integration.test.mjs` 时间夹具。
- `npm.cmd run build:douyin`：PASS（72 files，2712143 bytes，sha256 `c5c00121d1075a28da274f3facaeb46a08aa4d07552f256cd7f9226369d7caf3`）
- `npm.cmd run package:check`：PASS（同上）

## 未验证项

- 抖音开发者工具/真机上的实际帧率、前后台切换表现、触控反馈与音频时序未验证（本地仅用固定时钟/模拟调度验证）。
- 本地无新增 UI 画面；SRC-07 等待/公开布局沿用既有实现，未新出真机截图。
