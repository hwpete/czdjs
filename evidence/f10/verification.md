# F-10 教程暂停 / 备战地图移动 / 城墙血条贴边 / 出兵预览优化 — 验证记录

- 日期：2026-12-21
- 执行人：小程序开发工程师
- 需求：JYKJ-100（F-10，父任务 JYKJ-44 / CZDJS-0008）
- 范围：仅 AI 本地、仅抖音；不改玩法数值/规则/存档 schema；仅 UI/交互层调整。

## 变更摘要

1. **教程页暂停（强制 + 重看）**
   - `src/core/tutorial/index.ts`：新增 `TUTORIAL_REPLAY_PAUSE_LABEL = "暂停"`；核心 `pause()` 在重看模式同样生效并保留当前步骤与 `completedSteps`。
   - `src/view/pages/tutorial.ts`：重看模式顶栏在「跳过」左侧增加「暂停」按钮（88×88 热区，不压胶囊/标题）；新增 `pauseButtonRect/pauseHitRect/pauseLabel` 布局字段、`pause` 命中类型与 `requestPause()`；热区/资源/胶囊避让按双按钮右侧块整体计算。强制模式保持原「暂停教学」单按钮。
   - `src/game/runtime.ts`：`onPaused` 按模式返回主界面：强制模式进入 SCR-01c 暂停态（人机/普通对局锁定，继续教学回原进度）；重看模式返回正常主界面（不锁定普通对局）。

2. **备战时移动地图**
   - `src/view/pages/prep.ts`：默认相机改为全景 fit（`zoom=1, panX=0, panY=0`）；缩放范围 100%–300%；新增 `clampPrepMapPan` 边界限制（fit 时禁止平移/不露空白，放大后限制在地图覆盖视口内）；`resolvePrepMapCamera` 保留上一轮传入相机（不破坏 B-19 继承）。
   - `src/view/pages/prep-actions.ts`：地图区域支持单指拖动平移、双指捏合缩放（围绕双指中点锚定）、空白地图双击/`resetMapCamera()` 复位全景；拖动/缩放不触发字牌/按钮/翻页点击，不暂停 15s 倒计时；锁定（`lockState !== none`）时冻结相机并保留视角；兵营翻页/规则弹层不重置相机；新增 `onCameraChange` 回调，运行时同步 `lastBattleCamera` 供后续战斗/回合继承。
   - `src/view/pages/index.ts`：导出相机常量与辅助函数/类型。

3. **城墙血条贴对战窗上下沿**
   - `src/view/pages/prep.ts`：`enemyWallBandRect` 改为 `y = stageRect.y`，`allyWallBandRect` 改为贴 `stageRect` 下沿（`y + height = stageRect.y + stageRect.height`），位于上下城墙行范围内且不遮挡屯田行/操作区；宽度仍对齐战场内侧 8px。

4. **待入场士兵不再画进战斗窗口**
   - `src/view/pages/prep-actions.ts`：`buildTokens` 仅输出有实际 `cell` 的单位；`pending_entry/awaiting_spawn` 待入场单位不再放入战场窗口，改由己墙带「待入场 N」与资源变化体现；入场/占粮/回滚/回放逻辑未改。
   - `src/view/pages/prep.ts`：默认示例场景移除战场内的己方待入场示例 token，仅保留示例敌单位。

## 自动化测试

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/prep.test.mjs tests/prep-actions.test.mjs tests/tutorial.test.mjs tests/flow-e2e.test.mjs tests/battle.test.mjs` | 0 | 64 / 64 通过 |
| `npm.cmd test` | 0 | 498 / 498 通过（0 失败） |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,660,063 bytes, sha256 `df4e09d1ed78dc2dabee60087d57a36d8b39ef51c9eb5ac2408c741df3749675`） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,660,063 bytes，同 sha256） |
| `node scripts/render-f10-evidence.mjs` | 0 | 11 / 11 检查通过，生成 SVG 与 `render-summary.json` |

新增/更新测试覆盖：
- `tests/tutorial.test.mjs`：重看模式暂停按钮渲染/88 热区/不重叠/命中、步骤与进度保留、暂停事件 `mode=replay`、强制模式保持单暂停按钮、核心重看暂停。
- `tests/prep.test.mjs`：默认全景 fit、传入相机继承/缩放钳制、`clampPrepMapPan` 边界；敌墙贴stage上沿、己墙贴stage下沿、不压屯田行；3 种字体/安全区组合不溢出。
- `tests/prep-actions.test.mjs`：待入场单位不再绘制于战场窗口；默认 fit、拖动不误触、双指缩放、单指平移夹紧边界、翻页保留相机、双点复位、锁定冻结相机。
- `tests/flow-e2e.test.mjs`：首轮备战默认全景 fit；后续回合继承上一轮结束相机（B-19 流程不回归）。

## 渲染证据

- `evidence/f10/render-summary.json`
- `evidence/f10/SCR-11-replay-pause.svg`
- `evidence/f10/SCR-05-prep-fit.svg`
- `evidence/f10/SCR-05-prep-camera-zoomed.svg`

## 未验证项与剩余风险

- **未验证**：抖音开发者工具与真机（小米 400×890 / iPhone）触摸手感、双指缩放与单指拖动在宿主中的实际事件频率、真机安全区/胶囊/圆角观感、低端机帧率；本次为本地 Node 测试 + 记录型 Canvas/SVG 证据，无真机/IDE 环境。
- **未验证**：教程重看暂停后从主页重新进入重看的真实交互（当前重看暂停返回正常主页，通过主页教程入口重新进入重看）；真机音频/振动反馈未采集。
- **未实现**：未生成 PNG 位图截图（仅本地 SVG 渲染证据）；未改设计目录文档。
- 相机继承自上一轮战斗的值可能超出备战窗口边界（保留 B-19 既有继承语义），首次拖动/缩放/双击复位后会按备战边界钳制。

## 追加（2026-12-21）：所有士兵血条统一显示在人物上方

- 需求（HuangWei 评论）：所有士兵都需要显示血条，血条统一显示在人物上方。
- 变更：
  - `src/view/ui/draw.ts` / `src/view/ui/index.ts`：新增 `computeTokenHpBarAbove`，统一按「角色顶部外沿上方 + 固定间距」计算血条矩形。
  - `src/view/pages/battle.ts`：所有在场单位（普通士兵与武将）均绘制血条，位置由人物下方改为人物上方；移除仅武将/选中才显示的条件。
  - `src/view/pages/tutorial.ts`、`src/view/pages/prep.ts`：教学与备战 token 血条同步改为所有单位显示、统一位于人物上方。
- 测试：
  - `tests/battle.test.mjs`：战斗渲染断言所有在场单位均输出血条填充；
  - `tests/tutorial.test.mjs`：仅含普通士兵 token 的教学步骤断言每个 token 血条位于人物上方；
  - `tests/prep.test.mjs`：普通单位/敌我 token 均输出位于人物上方的血条（含半血比例宽度）。
- 复跑结果：`typecheck` 通过；`node --test tests/battle.test.mjs tests/tutorial.test.mjs tests/prep.test.mjs` 46/46 通过；全量 `npm.cmd test` 500/500 通过；`build:douyin` 与 `package:check` PASS（72 files, 2,660,341 bytes, sha256 `3a00ee373ddbc910df2017264ace8ee61e3176939c14ad58c20b9999c90540d3`）；`node scripts/render-f10-evidence.mjs` 11/11 通过。

## 追加（2026-12-21）：武将血条适当放大

- 需求（HuangWei 评论）：武将的血条需要适当放大。
- 变更：`src/view/ui/draw.ts` 新增 `GENERAL_HP_BAR_SCALE = 1.5`；`src/view/pages/battle.ts`、`tutorial.ts`、`prep.ts` 对 `kind === "general"` 的 token 血条宽高统一乘以 1.5（普通士兵保持原尺寸），仍统一显示在人物上方。
- 测试：`tests/tutorial.test.mjs` 断言武将血条高度为士兵 1.5 倍且位于人物上方；`tests/prep.test.mjs` 断言武将/士兵血条宽度、高度、位置与比例填充。
- 复跑结果：`typecheck` 通过；`node --test tests/prep.test.mjs tests/tutorial.test.mjs tests/battle.test.mjs` 47/47 通过；全量 `npm.cmd test` 501/501 通过；`build:douyin` 与 `package:check` PASS（72 files, 2,660,568 bytes, sha256 `e7f8dcf7ea415cf8fb675e565b14e6ca2402482fe2d341f4454140a2ae37553d`）；`node scripts/render-f10-evidence.mjs` 11/11 通过。

## 追加（2026-12-21）：备战显示敌方、阵型行走与移动瞬移/停滞修复

需求（HuangWei 评论）：
1. 备战时对方士兵若隐藏，应该需要显示；
2. 成阵后应该严格按照阵法进行行走；
3. 有时候士兵会瞬移，有时候会待着不动。

- 备战显示敌方士兵：新增 `buildEnemyPreviewTokens`（`src/view/pages/prep-actions.ts`），把 AI 侧 `units`（含武将/士兵）映射到敌方部署区（rows 3/2/4，按确定性列序）作为敌方预览 token；`src/game/runtime.ts` 在创建备战会话时传入 `enemyTokens`。己方待入场单位仍不绘制进战场窗口。
- 成阵后严格按阵型行走：`src/core/movement/engine.ts` 新增 `FormationGroupInput` / `TickOptions.formationGroups`，成阵编队按 leader 移动方向整体平移，所有成员同 tick 移动（`source="formation_follow"`），保持阵法槽位偏移；为编队增加阵型感知的 BFS 距离场（校验整个编队占用格），自动绕开山体/障碍且不走出边界；`src/core/combat/index.ts` 在成阵且无补位时把编队交给移动引擎，成员贴近敌方相邻接触时整队停步交战、解除后继续整队行军。
- 移动瞬移/待着不动：`src/core/battle/index.ts` 的 `buildBattleView` 不再使用移动层推测的 `previewNextCell`，改为从已记录 tick 链解析每个单位真实的下一移动格作为渲染插值目标；无后续位移时为 `null`，避免预览与实际移动不一致导致的跳格/看似原地不动。
- 测试：`tests/prep-actions.test.mjs`（敌方预览 token 位置/数量/己方仍隐藏）、`tests/flow-e2e.test.mjs`（运行时备战显示 AI 敌方 token）、`tests/formation.test.mjs`（成阵青龙阵严格同步平移并保持槽位偏移）、`tests/battle.test.mjs`（所有 token 的 `nextCell` 等于真实下一次位移格）、`tests/tutorial.test.mjs`（成阵后交战停步导致步骤 6 时长增加，完成等待 guard 由 300 调整为 600 tick）。
- 验证结果：`typecheck` 通过；`npm.cmd test` 504/504 通过；`build:douyin` / `package:check` PASS（72 files, 2,669,520 bytes, sha256 `9c9d636f37238b5a119a3d5193ed8f29e3a12a71c8463b0ce0174bc58d0e7e58`）；`node scripts/render-f10-evidence.mjs` 11/11 通过。
- 未验证：抖音开发者工具/真机实际观感（敌方预览可读性、成阵编队转向/绕障/接敌节奏、插值流畅度）；当前为本地单测 + 节点模拟验证。

## 追加（2026-12-21）：「点击锁定本回合时报错」修复

- 现象复现（抖音开发者工具，小游戏模拟器 400×890）：备战页点击「锁定本回合」后进入 `SCR-07` 过渡时出现错误兜底页 `应用发生错误`，原文为 `page.render: now <ts> moves backwards from <ts>`。
- 根因：
  1. `src/view/pages/prep-actions.ts` 的 `render` / `update` 使用 `options.now()`（运行时当前时间）而非帧时间戳，导致渲染期间 `syncMatch(now)` 将 `Match` 时钟推进到超过本帧 `frame.now`；`app` 的 `fade` 过渡在同一帧先渲染旧备战页、再渲染新锁定公开页（以及其备战背景）时，后一次 `Match.getState(frame.now)` 因时间回退抛 `MatchError`。
  2. `src/app/index.ts` 的 `renderFrame` 直接使用 `onFrame` 起始时间 `at`；若本帧 `update` 期间路由/状态机调用了较新的 `now()`，渲染帧时间戳会落后于 `Match` 时钟。
- 修复：
  - `src/view/pages/prep-actions.ts`：`sceneNow` 优先使用传入的帧时间戳（仅在缺失时回退 `options.now()`/`nowFn()`）；`update` 也使用 `sceneNow(at)`，渲染不再推进匹配时钟越过帧时间。
  - `src/app/index.ts`：`renderFrame` 使用 `frameAt = Math.max(at, now())` 作为本帧渲染时间（过渡进度与 `RenderContext.now` 同步使用）。
- 测试：`tests/prep-actions.test.mjs` 新增回归用例，构造 `options.now()` 明显大于帧时间且挂载真实 `createMatch` 的备战页，断言 `render`/`update` 后 `match` 时钟保持为帧时间；同步补齐测试夹具所需配置表。全量 `npm.cmd test` 506/506 通过。
- 验证结果：`npm.cmd run typecheck` 通过；`npm.cmd test` 506/506 通过；`npm.cmd run build:douyin` 与 `npm.cmd run package:check` PASS（72 files, 2,670,082 bytes, sha256 `bac088a16541f3e32d66e6e824d0fe55e76956c1ee6c91d9cf1a48c87b4ee4fc`）；`npm.cmd run assets:check` PASS。
- 模拟器复验：重新编译后进入人机对局，第 1 回合与第 2 回合点击「锁定本回合」均正常进入 `SCR-07` 锁定公开弹层并继续自动战斗到下一回合备战，未再出现错误兜底页，console 无 `backwards`/错误新增。
- 未验证：真机（小米 400×890 / iPhone）点击锁定与过渡表现；仅抖音开发者工具模拟器 + 自动化测试验证。

## 追加（2026-12-21）：备战敌方可见、教程指引与教学移动修正

需求（HuangWei 评论）：
1. 备战时敌方士兵消失不见，需要显示；
2. 教程士兵行走仍一顿一顿；
3. 教程应清晰显示点击位置；教程战斗界面城墙需在战斗窗口最上/下沿；教程提示词要显眼更大；点击关羽后行走几步停止，再点击刀刀弓应主动寻找关羽形成合阵，避免关羽走太远合不来阵。

变更：
- 备战敌方可见：`src/game/runtime.ts` 每次进入备战统一使用全景 fit 相机（`mapCamera: null`），不再继承上一轮战斗的缩放/平移，避免敌方预览被裁出窗口；备战仍通过 `buildEnemyPreviewTokens` 显示 AI 武将/士兵预览。下一轮战斗仍按 `lastBattleCamera` 继承上轮战斗相机。
- 教程城墙位置：`src/view/pages/tutorial.ts` 敌墙/己墙血条带分别贴齐 `stageRect` 上沿与下沿（对齐战斗窗口最上/最下沿）。
- 教程提示词：banner 字号 30/34（大字模式），粗体、金色描边、白底高对比，并下移到敌墙带下方；宽度与最大行数同步扩大。
- 教程点击指引：新增 `TUTORIAL_TAP_HINT_LABEL = "点这里"` 与 `drawTapGuide`，高亮当前应点击的兵营卡片/锁定按钮，附金色+主色双描边、下指箭头与「点这里」标签。
- 教程行走平滑：`TutorialTokenView` 暴露 `nextCol/nextRow/hexProgress/progressPerTick`，`TutorialSnapshot` 暴露 `tickFraction`；`drawToken` 按六边格中心与子 tick 进度线性插值绘制（只改渲染，不改 100ms tick、模拟与回放）。
- 教学关羽与合阵：`CombatEngine` 新增 `setUnitMoveGoal`/`clearUnitMoveGoals`（仅内部指令覆盖，确定性）；教程核心在成阵前让关羽推进 2 hex 后停在原地，之后出战的刀刀弓主动以关羽位置为移动目标；编队出现后清除指令覆盖并交由既有排位/成阵逻辑。
- 测试：`tests/tutorial.test.mjs` 新增 F-11 用例（城墙贴边/大号粗体提示、卡片与锁定「点这里」指引、token 插值与子 tick 进度、关羽只走几步且刀刀弓主动合阵）；`tests/flow-e2e.test.mjs` 断言每轮备战全景 fit 且敌方预览仍显示、下一轮战斗仍继承上轮战斗相机。

验证结果：
- `npm.cmd run typecheck`：通过
- `npm.cmd test`：510 / 510 通过，0 失败
- `npm.cmd run build:douyin` / `package:check`：PASS（72 files, 2,675,212 bytes, sha256 `8749e54982b434e9b40878cea78077c0ef6f305c81afa2f9ab83491591a51ab6`）
- `npm.cmd run assets:check`：PASS（49 resources）
- 未验证：抖音开发者工具/真机上的实际观感（教程插值流畅度、提示词与「点这里」可读性、城墙贴边、备战敌方预览是否仍被胶囊/安全区遮挡、关羽停步与合阵节奏）；当前为本地单测 + Node 渲染记录验证。设计文档旧口径未同步。
