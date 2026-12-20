# F-07 匹配成功过渡画面优化（合并单段 A + 无文字 B）— 验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 需求：JYKJ-97（F-07，父任务 JYKJ-44 / CZDJS-0008）
- 决策记录：
  - HuangWei `01a293c4-64cc-74ec-9c21-5a62ccd729be`：「A和B确认，同时A的地图需要由100%慢慢放大至200%（目的是让玩家看到完整地图，同时默认大小保持200%）」
  - HuangWei `01a293d0-f8af-7a2d-9470-c80643f9e761`：「合并为只播一段，只要亮度/擦除不带文字」
  - HuangWei `01a293d7-73f8-7034-917b-33dc998621f2`：「第一回合描述也去掉」
  - HuangWei `01a293db-05ad-75f7-a583-572c59fbe737`：「下一回合锁定后，视角应该从上一回合的结束视角开始」
  - HuangWei `01a293dc-7d7a-7596-b3ed-7091b9b3b66e`：「备战页面的视角不要切回完整地图的显示，而是继续保持上一回合结束的视角」
  - HuangWei `01a293f6-7b61-708e-8652-832f10972f7d`：「锁定后显示本轮结果时，背景不要改变，只是弹出一个本轮结果弹窗，这样每回合过渡的时候不会太割裂」
  - HuangWei `01a293fc-3cd6-7131-9431-3391ba711d3d`（附截图红框标注顶栏与底部操作区）：「红色方框内容每回合不要闪出，改为抽屉式拉出来」

## 实现范围（本轮修订）

### A：合并为单段「匹配成功即对阵入场」过渡
- 取消独立的 `SCR-04C` 页面与两段镜头：`SCR-04b` 匹配成功阶段直接渲染「对阵入场」画面，全程只有一段地图放大镜头。
  - 地图：复用 `computeBattleMapEntryCamera` / `drawBattleMapCamera`，`100%` 完整地图 smoothstep 慢慢放大至 `200%` 并聚焦我方出兵口；战斗默认视角仍为 `200%`（`BATTLE_ZOOM_DEFAULT=2`）。
  - 画面：墨色暗底 + 折峡回阵底图；上方对手阵容、下方我方阵容；中央「对局开始」（不显示「人机 · 第 1 回合」描述）；底部「点击跳过」；不显示匹配标题/倒计时/进入战斗按钮。
  - 时长：正常沿用 `MATCH_AUTO_ENTER_MS=1500ms`；点击/触摸任意位置立即跳过（`source="tap"`）；系统返回键在过渡期间被吞掉、不退出/不弹取消确认。
  - `reduced_effects` 开启：时长 `MATCH_INTRO_REDUCED_DURATION_MS=500ms`，地图直接显示 `200%` 终点（无缩放动画），仅内容淡入。
  - 计时与公平：过渡期间不创建 C-09 对局，不消耗 15s 备战计时、AI 不决策；`matchSeed` 在匹配成功事件时预生成，跳过/等待结果与随机流一致。
- `src/view/pages/match-intro.ts` 改为布局/镜头/绘制辅助模块（`computeMatchIntroLayout`、`computeMatchIntroCamera`、`drawMatchIntro`）；`src/view/pages/match.ts` 成功阶段调用该模块，并在 `onInput` 支持点击跳过、`handleBack` 吞掉返回键。
- `src/game/runtime.ts`：移除独立 match-intro 页与 `matchIntro` 页状态；`onEnterBattle` 直接 `startMatchSession`；在匹配成功 phase 事件时预生成 `pendingMatchSeed`；`createMatchPage` 传入已保存的界面偏好（含 `reduced_effects`）。

### B：公开结果 → 战斗开场仅亮度/擦除、不带文字
- `src/core/battle/index.ts` 保留 `BATTLE_OPENING_MS=500`，移除 `BATTLE_OPENING_TEXT`。
- `src/view/pages/battle.ts`：`B-13 公开` 结束进入 `B-14 战斗` 后，战斗页首 500ms 仅叠加暗色遮罩并按 smoothstep 衰减透明度（纯亮度过渡），不绘制任何文字；不冻结/不推迟战斗 tick，13s/130 tick 确定性时序不变；`reduced_effects` 跳过遮罩。

### C：跨回合保持视角（备战页 + 下一回合战斗）
- `src/game/runtime.ts`：新增单局级 `lastBattleCamera`；战斗页 `onCameraChange` 实时记录相机，`clearMatchSession`（返回主界面/新开对局）时清空。`showBattleForRound` 传入 `initialCamera: lastBattleCamera`，因此下一回合（锁定/公开后）战斗从上一回合结束视角开始；新对局/首回合回归默认 200% 我方出兵口视角。
- `src/view/pages/prep.ts`：新增 `PrepMapCamera`、`PREP_MAP_ZOOM_DEFAULT=2`、`computePrepDefaultMapCamera`、`resolvePrepMapCamera`；备战地图按相机（`zoom/panX/panY`）绘制格子与 token 并裁剪到战场窗口，墙体血条仍固定；未传相机时默认 200% 聚焦我方出兵口（与战斗/入场默认一致），不再切回完整地图。
- `src/view/pages/prep-actions.ts`：`PrepActionsPageOptions.mapCamera` 与 `PrepActionsPageState.mapCamera` 接入并透传给 `drawPrep`。
- `src/game/runtime.ts`：`showPrepForCurrentRound` 传入 `mapCamera: lastBattleCamera`——下一回合备战页继续保持上一回合结束视角。

### D：锁定后本轮结果显示为弹窗、背景保持不变
- `src/view/pages/lock-reveal.ts`：新增 `LockRevealPresentation = "page" | "modal"`、`LockRevealPageOptions.presentation / background` 与 `drawLockRevealModal`；`getState()` 暴露 `presentation`。
  - `modal` 模式先调用 `background(frame)` 重绘上一屏（备战页），再叠加 55% 墨色遮罩，仅绘制「等待对手 / 本轮结果」卡片、跳过展示按钮/自动进入提示与等待提示文案；不再绘制 SCR-07 顶栏、战场地图与底部整条操作栏。
  - 弹窗模式下顶栏空白区点击被吞掉、不触发隐藏的返回/设置热区；系统返回键与「跳过展示」保持原行为。
- `src/game/runtime.ts`：`showRevealForRound` 改为 `presentation: "modal"` 并传入 `background(frame)` 重绘锁定前的备战页（保留其场景与上一回合相机视角），锁定→等待→公开全程背景不切换。

### E：备战页顶栏与底部操作区改为抽屉式滑出（不再每回合闪出）
- `src/view/pages/prep.ts`：新增 `PREP_DRAWER_MS=320`、`computePrepDrawerOffsets` 与 `drawWithVerticalOffset`；`drawPrep` 第 7 个参数 `drawerProgress`（默认 1）。
  - 顶栏（返回/科技/设置/规则 + 回合状态/倒计时）从屏幕上方抽屉式滑入（起始 `topOffset = -(topBarRect.y + topBarRect.height + 16)`）。
  - 底部操作区（屯田行/金币粮草/翻页/提示/兵营牌/征兵/锁定）从屏幕下方抽屉式滑入（起始 `bottomOffset = height - farmRect.y + 16`）；战场地图与相机保持固定。
  - 320ms cubic ease-out；`reduced_effects` 开启时直接到位无动画；宿主上下文无 `translate` 时自动降级为直接绘制。
- `src/view/pages/prep-actions.ts`：每回合进入备战页记录 `drawerStartedAt`（`onEnter`/首帧），按时间推进滑出进度并在 `getState()` 暴露 `drawerProgress`；`prep.ts` 独立页同步支持。
- `src/platform/types.ts`：`PlatformCanvas2DContext` 增加可选 `translate?(x, y)`。
- `src/game/runtime.ts`：`showPrepForCurrentRound` 传入已保存界面偏好（`reduced_effects` 等）。

## 变更文件

- 修改：`src/view/pages/match-intro.ts`、`src/view/pages/match.ts`、`src/view/pages/battle.ts`、`src/view/pages/prep.ts`、`src/view/pages/prep-actions.ts`、`src/view/pages/lock-reveal.ts`、`src/core/battle/index.ts`、`src/game/runtime.ts`、`src/main.ts`、`tests/match-intro.test.mjs`、`tests/matchmaking.test.mjs`、`tests/battle.test.mjs`、`tests/prep.test.mjs`、`tests/lock-reveal.test.mjs`、`tests/flow-e2e.test.mjs`
- 文档：`evidence/f07/verification.md`

## 自动化覆盖点

- A 辅助模块：安全区内布局；镜头 `zoom` 1→中间连续值→2 且终点聚焦出兵口；`reducedMotion` 直接返回 2；渲染含「对局开始」「对手」「我方」「点击跳过」与双方武将名，不含「第 1 回合」/「人机」描述，地图 hex 绘制，早期进度内容淡入；静态边界无宿主/网络/存档/私有状态访问。
- 匹配页：成功帧显示合并 A 内容（「对局开始」/阵容/点击跳过），不含第一回合描述、进入战斗按钮、倒计时/时间、匹配标题、取消按钮；匹配成功点击任意位置跳过并发出 `source="tap"`；`handleBack` 吞掉，不弹取消确认；不点击时 1500ms 自动进入一次且仅一次。
- 运行时 E2E：匹配成功阶段（`match.phase="success"`）期间 `session.active=false`，过渡结束进入 `SCR-05`；首局/再来一局均经过；整局全流程回归通过。
- B：`openingProgress` 0→0.5→1 期间 `elapsedMs` 正常推进；开场遮罩不增加任何 `fillText`（与结束帧文本完全一致），仅多出遮罩 `fillRect`；`reducedMotion` 跳过遮罩；不改变对局结果。
- 备战/跨回合相机：备战默认相机 `zoom=2` 且我方出兵口投影到舞台中心；传入相机按原值/范围（0.4–3）解析并出现在 `state.mapCamera`；E2E 第 1 回合战斗内捏合把相机改为 `2×0.685` 后，第 2 回合备战 `mapCamera` 与战斗初始 `zoom/panX/panY` 均与上一回合结束相机一致。
- 锁定结果弹窗：`drawLockRevealModal` 在等待/公开两态各调用一次背景回调、输出对应弹窗文案（标题/状态/提示/隐私说明/跳过），不混入另一态文案；`presentation` 默认 `"page"`、可设 `"modal"`；E2E 锁定后 `SCR-07` 的 `presentation === "modal"`。
- 抽屉滑出：`computePrepDrawerOffsets` 起始顶栏全隐藏/底部抽屉全隐藏、中点介于两端、结束为 0（无 `-0`）；`drawPrep` 在进度 0 对顶栏和底部各 translate 一次且偏移正确、进度 1 不再 translate；`reducedMotion` 不 translate；`prep-actions` 页 `drawerProgress` 0→0.5→1（320ms），`reducedMotion` 直接 1。
- 全量测试：482/482 通过。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/prep.test.mjs tests/prep-actions.test.mjs tests/flow-e2e.test.mjs` | 0 | 定向回归 36/36 通过 |
| `npm.cmd test` | 0 | tests 482 / pass 482 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,631,724 bytes, sha256 `a202daec0d3c960df38e5b27d59107276c0aa62a0f8cd8c155789ab44eddb9d0`） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,631,724 bytes，sha256 同上） |

## 未验证项与剩余风险

- **未验证**：抖音开发者工具与真机上的实际画面、触控跳过、帧率/内存、真实安全区与横竖屏切换；本次为本地 stub Canvas（记录绘制指令）+ 注入时钟验证。
- 未生成真实截图/渲染帧图片；仅有 stub Canvas 绘制指令断言与文字断言。
- 过渡期间匹配成功页不再显示顶栏返回/标题（整屏为入场画面）；返回键被吞掉，无法在过渡中取消匹配（符合 A 方案口径）。
- 当前工作区仍包含上一单 JYKJ-90（B-19）未提交改动；F-07 本轮改动也尚未提交/推送 Git，待确认提交拆分方式。
