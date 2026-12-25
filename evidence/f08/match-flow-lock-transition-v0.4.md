# 锁定过渡方案 A 实现记录 v0.4（2026-12-25）

- 来源：HuangWei 评论 `01a2ad84-5119-7771-9084-fd207b39a444`：`A`（选定「收阵开战」）
- 依据：`evidence/f08/match-flow-feedback-v0.3.md` 第二项方案 A
- 范围：去掉每回合锁定的中央「已锁定」大卡/遮罩，改为「收阵 → 顶部状态胶囊 → 墨线扫过 + 推镜 + 战斗 HUD 淡入」；不改 AI 1s 锁定延迟、计时、随机流、回放摘要、玩法数值。

## 行为

- **玩家锁定（lock_wait，1s）**：
  - 备战背景保留（不切页，`replacePage(revealPage,"none")`）；
  - 备战顶部/底部抽屉在 240ms 内向上下滑回收起（`MATCH_LOCK_RETRACT_MS=240`，`drawerProgressOverride` 传入 `drawPrep`）；
  - 仅在战场视口顶部绘制一个 56 高小胶囊：「第 N/10 回合 · 对手准备中」+ 4px 进度条（按 AI 1s 锁定延迟推进）；无全屏遮罩、无中央「已锁定」朱印/状态 chip/提示文字；
  - 地图、城墙、队伍栏保持可见。
- **AI 锁定 → 战斗（BATTLE_ENTRY_MS=320）**：
  - `replacePage(battlePage,"none")`；
  - 战斗地图从 0.94→1.0 缩放推入（320ms ease-out）；
  - 0–200ms 墨线扫过战场（半透明墨晕从顶部扫到底部 + 4px 朱线）；
  - 顶栏/操作条/详情等 HUD 在 240ms 内淡入；
  - 无全屏深色遮罩；`reduced_effects` 直接终态（无缩放/扫线，HUD 直接显示）。
- 超时锁定、后台恢复沿用既有规则；锁定等待期间返回/设置入口仍可用（背景页保留）。

## 改动文件

- `src/view/pages/lock-reveal.ts`：新增 `MATCH_LOCK_RETRACT_MS=240`；`drawLockRevealModal` 改为顶部状态胶囊 + 进度条（去掉朱印/状态 chip/遮罩）；modal 渲染计算抽屉收回进度并通过 `background(frame, drawerProgress)` 传给备战背景；页面模式 `drawLockReveal` 保留。
- `src/view/pages/prep-actions.ts` / `src/view/pages/prep.ts`：`PrepRenderOptions` 新增 `drawerProgressOverride`，渲染时优先使用，用于锁定等待时强制收回抽屉。
- `src/core/battle/index.ts`：新增 `BATTLE_ENTRY_MS=320`、`BATTLE_ENTRY_INK_MS=200`、`BATTLE_ENTRY_HUD_MS=240`（保留 `BATTLE_OPENING_MS` 兼容）。
- `src/view/pages/battle.ts`：`drawBattle` 新增入场动画（地图 0.94→1 推镜、200ms 墨线扫过、HUD 240ms 淡入）；`openingProgress≥1` 或无值时保持原静态渲染。
- `src/game/runtime.ts`：锁定背景回调传 `drawerProgressOverride`；战斗 `entryOpeningMs: BATTLE_ENTRY_MS`。
- 测试：`tests/lock-reveal.test.mjs`（无已锁定大卡、顶部胶囊文案、战斗后胶囊消失）；`tests/battle.test.mjs`（入场推镜/扫线/HUD 淡入且无全屏深色遮罩）。

## 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,997 bytes, sha256 `57f2c5457c5e67abbbad6d742ed628bcf9f3f22bd097e6e655598048904546cd`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机/开发者工具上的抽屉收回 240ms 手感、顶部胶囊可读性、战斗入场推镜/墨线/HUD 淡入实际帧率与观感；建议真机重点看：锁定 1s 内是否仍显空、战斗首帧是否有闪；`reduced_effects` 直接终态。
