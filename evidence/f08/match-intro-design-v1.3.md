# F-08 修订补充：保留「匹配成功」界面（v1.3）

- 日期：2026-12-24
- 来源：HuangWei 评论 `01a2a886-254f-7b5b-9edd-ae143c02ccc0`：「现在缺少了匹配成功的界面，这个应该保留，为了以后接入玩家对局」
- 基线：`evidence/f08/match-intro-design-v1.2.md`；本补充只调整成功阶段前置界面与时长，纸墨入场三拍、同底备战交接、预算与 `reduced_effects` 语义沿用 v1.2。

## 变更

- 成功阶段（`SCR-04b`，`phase=success`）保留现有「匹配成功界面」：顶栏「对局匹配」、双方阵容与「✓ 已就绪」、中段「✓ 对手已就绪」/双方头像/VS、成功提示、「进入战斗」按钮与倒计时徽标；继续由 `drawSuccessContent` 绘制，作为后续接入玩家对局成功界面的承载。
- 时间线（正常 / `reduced_effects`）：
  - 匹配成功界面停留：`MATCH_SUCCESS_SCREEN_MS = 1000` / `MATCH_SUCCESS_SCREEN_REDUCED_MS = 300`
  - 随后播放 v1.2 纸墨入场：2000 / 600ms（其中 200 / 120ms 交叉揭示覆盖在匹配成功界面之上，入场内 1760 / 540ms 处自动进入并启动同底备战交接）
  - 自动进入总时长：`MATCH_SUCCESS_AUTO_ENTER_MS = 2760` / `MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS = 840`（界面视觉终点 3000 / 900ms）
  - 落印音效：成功界面停留后 + 420 / 160ms（单次；提前点击不播放）
  - 后台恢复阈值：成功界面停留 + 1500 / 300ms（超过直接快进交接；低于重置到成功界面重新开始）
- 交互：成功界面与入场期间任意点击 / 点击「进入战斗」仍立即 `emitEnterBattle("tap")`（与既有语义一致）；返回键在成功阶段继续吞掉；自动进入只触发一次。
- 文案：`MATCH_SUCCESS_HINT` 去掉写死的「2 秒」，改为「点击「进入战斗」立即进入 · 不点则自动进入」，避免与含成功界面的总时长不一致；倒计时徽标继续按剩余时间显示秒数（正常起始 3s，reduced 起始 1s）。
- 不改变：纸墨对阵牌布局/标签/预算/印章时序（相对入场起点不变）、地图同底交接、`MATCH_AUTO_ENTER_MS = 1760` 与 `MATCH_INTRO_*` 常量、玩法数值/存档/随机/音频资源；不实现玩家对局玩法本身。

## 验收与证据

- `tests/matchmaking.test.mjs`：成功帧测试断言成功界面文本与按钮保留、100ms 揭示时成功界面仍在底层、640ms 纸墨入场时旧成功文案消失；生命周期断言成功界面停留、`introElapsedMs`、落印音效、自动进入、后台恢复与 reduced 阈值。
- `tests/motion.test.mjs`：匹配成功渲染测试改为「保留成功界面 → 纸墨入场覆盖在其上 → 结束后仅纸墨」。
- `scripts/render-match-intro-evidence.mjs` → `evidence/f08/intro/frame-success-screen.svg` 与 `render-summary.json` 新增成功界面文本/检查，共 8/8 检查通过。
- 详细执行结果见 `evidence/f08/verification.md` 第八节。
