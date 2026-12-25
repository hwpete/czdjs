# F-08 全站页面切换与按钮点击过渡动效 — 实现与验证记录（JYKJ-98）

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 需求：JYKJ-98（F-08，父任务 JYKJ-44 / CZDJS-0008）
- 决策记录：HuangWei 评论 `01a29418-e755-7087-80fa-6c4ceebb8dad`：「同意修改」
- 范围约束：沿用首版范围（仅 AI 本地对局、仅抖音小游戏）；不改玩法数值/配置表语义/存档 schema/随机与回放摘要；不新增弹窗提示、第三方动画库、音频或美术资产；动画均为视觉层，不延迟业务状态与对局计时。

## 一、实现范围

### A. 全局页面与弹层过渡（P0）

- 新增 `src/app/motion.ts`：统一过渡模型与纯函数
  - `TransitionKind`：`none / fade / slide-left / slide-right / push / pop`
  - 时长：push `slide-left` 240ms；pop `slide-right` 200ms；replace/fade 200ms（纸张底色 scrim 淡入）；弹层 enter 180ms `fade + scale 0.96→1`；退出 fade 180ms
  - 缓动：`easeOutCubic`；`transitionProgress` / `resolvePageTransitionFrame` / `resolveOverlayTransitionFrame` / `pageTransitionDurationMs` / `isDuplicateTap`
  - `reduced_effects`：页面/弹层统一降为 60ms 纯淡入，无位移、无缩放（`scale=1`）
- `src/app/index.ts`（AppShell）接入过渡调度：
  - `pushPage` / `replacePage` / `popPage`：业务状态与 `onEnter/onExit/onPause/onResume` 仍立即执行，仅渲染层按 `startedAt/durationMs` 插值
    - push：旧页在下、新页自右滑入；pop：恢复页在下、离场页向右滑出；replace/fade：新页 + 纸张底色 scrim 由 1→0 淡出（不依赖各页面 `globalAlpha` 内部重置）
    - `pushPage/replacePage` 支持可选 `transitionKind` 覆盖（用于 F-07 衔接：匹配成功入场结束进入首轮备战时传 `"none"`，不叠加二次过渡）
  - `openOverlay` / `closeOverlay`：弹层进入 fade + 居中 scale 0.96→1（宿主支持 `translate/scale` 时启用，否则仅淡入）；关闭后离场弹层保留在 `exitingOverlays` 中淡出，不阻塞新页面/新弹层
  - 连点保护：仅当上一个是「触发了导航的点击」且 120ms 内再次点击同一控件（逻辑距离 ≤36px）时吞掉；点击其它控件、非导航点击、程序化导航均不受影响；不改返回键现有语义
  - `getState().transition` 暴露 `pageKind/pageActive/pageProgress/overlayAnimations`
  - `AppShellOptions.motion` 可注入 `reducedMotion()` 读取器与时长效；runtime 传入基于存档 `settings.reduced_effects` 的实时读取器
- 路由覆盖（全部经 AppShell 自动生效）：
  - 启动 SCR-00 → 教学/主界面：replace fade 200ms
  - 主界面 → 阵容/图鉴/设置/协议/个人信息/占位/匹配：push slide 240ms；返回/关闭：pop 200ms
  - 教学完成/暂停/跳过返回主界面、再次教学：replace/push/pop 自动生效
  - 备战 ↔ 科技（push/pop）、锁定公开 modal → 战斗 → 结算（replace fade）、结算 → 再来一局/返回主界面/图鉴（push/replace/pop）、中途退出结算（replace fade）
  - 首轮匹配入场（F-07）→ 备战：`"none"`，保持入场镜头直接衔接
- 弹层覆盖（所有 `openOverlay/closeOverlay`）：OVL-04 确认（退出/离局/清档/恢复默认/取消匹配）、toast（若被调用）、阵法详情弹层（OVL-07 系列通过统一 overlay 出口）、科技详情（页面内弹层，单独 160ms fade+scale）、其它经 AppShell 打开的 modal/占位弹层
- 局部状态动效（P1，按性价比启用）：
  - 科技页 `SCR-06`：卡片暂选 180ms（`MOTION_MS.glyphSelect`）0.94→1 缩放；确认 320ms（`MOTION_MS.techConfirm`）放大脉冲 + 边框脉冲；科技详情 OVL-05 160ms fade+scale 0.96→1；`reduced_effects` 全部跳过
  - 结算页 `SCR-09`：标题/奖励/解锁进度等主体内容 480ms（`MOTION_MS.settle`）透明 0.25→1 + 上移 24px→0（runtime 以 `entranceMotion: true` 启用；`reduced_effects` 跳过）
  - 教学页 `SCR-11`：步骤切换 200ms 透明 0.35→1 + 上移 8px→0（`reduced_effects` 跳过）
  - 备战页抽屉滑出（320ms）、战斗开场亮度遮罩（500ms）、战斗相机连续缩放/跨回合保持、匹配成功入场镜头为 B-19/F-07 已有实现，本单未改动其时长/口径
  - 未单独新增缓动：图鉴解锁瞬间柔光渐变、结算解锁进度 `badgeFade` 1200ms、备战牌面置换/翻页的逐帧 tween（保留既有静态状态/已有时长能力，列入剩余 P1 细化项）

### B. 按钮与点击反馈（P0/P1）

- 新增 `src/view/ui/press-feedback.ts`：全局按下点跟踪（`beginPress/movePress/endPress/setPressClock/getActivePressPoint/isPressInsideRect`），按下态视觉窗口 120ms，移动超过 24px 取消
- `src/view/ui/button.ts`：`drawButton` 渲染时自动检测按下点是否落在按钮热区内（非 disabled/loading），命中则以 `state="pressed"` 绘制：`theme.motion.pressedScale`（0.97，`reduced_effects` 时 1）、Primary/Secondary/Danger/Icon 填充加深、边框加深；松手恢复；禁用态不触发
- `src/view/ui/list-row.ts`、`src/view/ui/glyph-card.ts`：按下时叠加 12%/14% 主题色按压层，glyph card 额外加深边框；禁用/空白/置换态不触发
- 新增 `drawPressTint`（`button.ts` 导出）：供自定义绘制控件复用按压高亮，已接入：
  - 主界面：顶栏设置/教程图标、头像、人机/玩家模式按钮、左列展开/收起/条目、底栏 tab（经 `drawButton`）
  - 阵容：出战槽、筛选 chip、列表行、保存/底栏按钮（`drawButton`）
  - 图鉴：可解锁/已拥有格子、解锁/前往按钮（`drawButton`）
  - 设置：开关/入口行、动效分段控件、标题返回（`drawButton`）
  - 科技：三卡（非禁用/已确认）、详情关闭、确认按钮（`drawButton`）
  - 备战：兵营卡牌、翻页胶囊、征兵/锁定（`drawButton`）
  - 教学：字牌步骤卡片、暂停/跳过/完成按钮（`drawButton`）
  - 匹配/战斗/结算/确认弹层：按钮均走 `drawButton` 自动按下态
- 未覆盖：备战屯田槽位、战斗单位点选（沿用选中/详情既有状态）、个人资料页自定义行等少量自定义控件未单独加按压层；连点去重沿用页面既有 action gate + AppShell 导航重复点击保护

### C. 测试与证据

- 新增 `tests/motion.test.mjs`（9 项）：纯函数/时长/缓动；push/pop/replace 过渡帧与渲染指令；`reduced_effects` 无位移无缩放；弹层 enter/exit fade+scale；重复点击保护（含程序化导航不误伤）；按钮/列表行/字牌按下态与 120ms 释放；AppShell 指针驱动按钮按下；科技卡暂选/确认/详情动效与 reduced 跳过；结算页入场动效与 reduced 跳过
- 新增 `scripts/render-f08-evidence.mjs` → `evidence/f08/render-summary.json`：本地 stub Canvas（记录绘制指令）+ 注入时钟，覆盖 14 项检查，输出过渡帧/弹层帧/结算帧的偏移、透明度、缩放采样值
- 既有 E2E/单测回归：`tests/flow-e2e.test.mjs` 全链路、`tests/match-intro.test.mjs` 等全部通过；页面布局/文本断言语义未被动画改动

## 二、变更文件

- 新增：`src/app/motion.ts`、`src/view/ui/press-feedback.ts`、`tests/motion.test.mjs`、`scripts/render-f08-evidence.mjs`、`evidence/f08/verification.md`、`evidence/f08/render-summary.json`
- 修改：`src/app/index.ts`、`src/platform/types.ts`（`PlatformCanvas2DContext` 增加可选 `scale?`）、`src/game/runtime.ts`、`src/view/ui/button.ts`、`src/view/ui/list-row.ts`、`src/view/ui/glyph-card.ts`、`src/view/ui/index.ts`、`src/view/pages/home.ts`、`src/view/pages/settings.ts`、`src/view/pages/tech.ts`、`src/view/pages/result.ts`、`src/view/pages/loadout.ts`、`src/view/pages/dex.ts`、`src/view/pages/prep.ts`、`src/view/pages/tutorial.ts`
- 回滚：回滚本单提交即可；不涉及配置表/存档/随机与回放摘要，无数据迁移

## 三、验证命令与实际结果（2026-12-20，本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/motion.test.mjs` | 0 | 9/9 通过 |
| `npm.cmd test` | 0 | tests 491 / pass 491 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,648,136 bytes, sha256 `9be397c574227e3bb0bc9c4a6569acaf742311fc1dbc00bcaefb60431de2a469`） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,648,136 bytes，sha256 与构建一致） |
| `node ./scripts/render-f08-evidence.mjs` | 0 | `F-08 evidence: 14/14 checks passed` |

## 四、未验证项与剩余风险

- **未验证**：抖音开发者工具与真机上的实际画面/帧率/手感、低端机过渡流畅度、真机 Canvas `translate/scale` 与 `globalAlpha` 叠加效果、不同安全区/横竖屏下过渡观感；本次验证为本地 stub Canvas 绘制指令 + 注入时钟 + 单元/E2E 测试，未生成真实截图或录屏。
- 弹层缩放为整层（含遮罩）居中 0.96→1，进入首帧遮罩边缘可能有极短未覆盖区；真机观感需确认，必要时可改为仅缩放卡片内容。
- 页面 fade 采用纸张底色 scrim 淡出新页，不依赖各页面内部 `globalAlpha`；与逐页自定义背景色不一致的页面在 200ms 内可能出现极短底色过渡，需真机确认。
- 未单独实现图鉴解锁柔光渐变、结算解锁进度悬停/渐变、备战牌面置换逐帧 tween（P1 按性价比取舍，保留现有静态/状态反馈）。
- 少量自定义控件（备战屯田槽、战斗单位点选、个人资料页部分行）未加按压层。
- 工作区中 `.opencode/`、`attachments/`、`log/` 为本地运行产物，未纳入提交。

## 五、后续修订（HuangWei 评论 `01a2966f-3ac6-7b22-a487-3cc9acdfb14c`）

> 需求：「阵容对局图鉴三个页面切换改为淡出淡隐，设置，个人信息也改为淡出淡隐；点击对局弹出匹配界面也是淡出淡隐；匹配成功后和每回合上下抽屉动态稍微延长一点」

- **指定页面切换改为淡出淡隐**
  - `AppShellOptions.transitionResolver`（`src/app/index.ts`）按 `action / fromPageId / toPageId` 解析过渡类型；`src/game/runtime.ts` 注入策略：当源或目标页面为 `SCR-02`（阵容）、`SCR-03`（图鉴）、`SCR-10`（设置）、`OVL-06`（个人信息）、`SCR-04`（匹配）时使用 `fade`（覆盖进入与返回/关闭两个方向；主界面 ↔ 阵容/图鉴、设置 ↔ 个人信息、主界面 → 匹配、结算再来一局 → 匹配等均生效）。
  - 占位页 `SCR-15/16/17` 等不在此列表，保持默认 push/pop 滑动。
  - `fade` 改为真正的两段式淡出→淡入（`resolvePageTransitionFrame`：progress 0–0.5 绘制旧页 + 纸张底色 scrim 0→1；0.5–1 绘制新页 + scrim 1→0，240ms，`easeOutCubic`）；F-07 匹配入场 → 首轮备战仍显式 `"none"` 不叠加。
  - `reduced_effects` 下仍为 60ms 纯淡入，无位移/缩放。
- **匹配成功入场延长**：`MATCH_AUTO_ENTER_MS` 1500ms → **1900ms**（`src/core/matchmaking/index.ts`）；`reduced_effects` 保持 `MATCH_INTRO_REDUCED_DURATION_MS=500ms`；不消耗备战计时、不改变随机流与跳过逻辑。
- **每回合备战上下抽屉延长**：`PREP_DRAWER_MS` 320ms → **420ms**（`src/view/pages/prep.ts`，顶栏/底部操作区继续使用 cubic ease-out 与 `reduced_effects` 直接到位；独立备战页与运行时 `prep-actions` 同步生效）。
- **同步测试/证据**
  - `tests/motion.test.mjs`：更新 fade 两段式断言；新增 `transitionResolver` 淡出淡隐路由覆盖测试（阵容/图鉴/设置/个人信息/匹配双向 fade，占位页保持滑动）；断言 `MATCH_AUTO_ENTER_MS=1900`、`PREP_DRAWER_MS=420`。
  - `tests/prep-actions.test.mjs`：抽屉时长断言更新为 420ms（210ms 到 0.5）。
  - `scripts/render-f08-evidence.mjs`：输出 fade-out/fade-in 三帧采样与时长常量检查（15/15）。
  - 历史 `evidence/f07/verification.md` 记录的 320ms/1500ms 为当轮数值；以本修订为准。

### 修订后复验（2026-12-20）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `node --test tests/motion.test.mjs tests/prep-actions.test.mjs tests/matchmaking.test.mjs tests/flow-e2e.test.mjs tests/match-intro.test.mjs` | 0 | 44/44 通过 |
| `npm.cmd test` | 0 | tests 492 / pass 492 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,649,182 bytes, sha256 `39ee3cb93f402024d6c9f0f63399f187a6baddd35dfe3b8a30b83b7e1508bb0b`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |
| `node ./scripts/render-f08-evidence.mjs` | 0 | `F-08 evidence: 15/15 checks passed` |

修订后仍未验证项与上节一致：真机淡出淡隐观感、240ms 时长手感、1900ms 入场与 420ms 抽屉的真机节奏/帧率均需开发者工具/真机确认。

## 六、闪屏修复（HuangWei 评论 `01a29765-eada-7149-be9d-2d36551a8467`）

> 反馈：「备战每回合之间和匹配成功时的画面还是有很严重的闪屏感，不顺滑」

根因定位：
1. `fade` 过渡此前采用「旧页 → 整屏纸张底色 #F3E4BD 遮罩 → 新页」两段，中间会整屏闪到纸张色；每回合 `备战→锁定公开→战斗→备战` 与匹配相关跳转都会闪屏。
2. 匹配页 `phase=success` 时从匹配中界面直接硬切到深色入场画面，无页内过渡。
3. 匹配入场结束 → 首轮备战显式 `"none"` 硬切，且新备战页抽屉同时滑出。
4. 部分页面绘制入口把 `globalAlpha` 重置为 1，无法整体参与透明度过渡；锁公开遮罩、战斗开场遮罩用绝对 alpha，会在交叉淡入首帧突然变暗。

修复：
- **真交叉淡入淡出（无纸张闪屏）**：`resolvePageTransitionFrame("fade")` 改为 `{ style: "fade", pageAlpha: progress }`；AppShell 在旧页之上以 `globalAlpha = progress` 绘制新页（240ms，线性交叉；`reduced_effects` 仍 60ms 纯淡入且无位移/缩放）。不再绘制整屏纸张 scrim。
- **页面背景参与透明度**：移除 `battle/boot/lock-reveal/prep/result/tech-readonly/tech/tutorial/match-intro` 入口的 `globalAlpha = 1` 重置，使整页（含背景）随 `pageAlpha` 淡入。
- **局部遮罩乘算当前 alpha**：`lock-reveal` 55% 遮罩、`battle` 开场亮度遮罩、`prep` 锁定遮罩改为 `context.globalAlpha * 因子`，避免交叉淡入首帧突然压暗。
- **匹配成功页内交叉淡入**：`MatchViewModel.introRevealProgress`（`MATCH_INTRO_REVEAL_MS = 260ms`，`src/view/pages/match-intro.ts` / `match.ts`）；`drawMatch` 在 `phase=success` 时先绘制匹配中界面，再以 `layerAlpha` 叠加 `drawMatchIntro`（背景/地图/阵容/标题均按 layerAlpha × 内容 fade 绘制）；`reduced_effects` 直接显示入场。
- **匹配入场 → 首轮备战**：`src/game/runtime.ts` 移除 `replacePage(prepPage, "none")`，改为默认 240ms 交叉淡入，避免硬切。
- 每回合 `备战→锁定公开→战斗→备战` 现均为交叉淡入；`battle` 开场亮度遮罩与页面淡入相乘，不再出现深色突变。

同步测试/证据：
- `tests/motion.test.mjs`：更新 fade 断言为交叉淡入（旧页在下、新页 `globalAlpha = progress`、无 `#F3E4BD` 整屏 fillRect）；新增「match success crossfades from matching screen into intro」。
- `scripts/render-f08-evidence.mjs`：fade 三帧采样改为旧页 + 新页 alpha，并断言无纸张 flash（15/15）。
- 当前工作区已包含后续 F-09/F-10 提交；本修复基于其上，未改动其玩法逻辑。

### 闪屏修复后复验（2026-12-20）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `node --test tests/motion.test.mjs tests/matchmaking.test.mjs tests/lock-reveal.test.mjs tests/battle.test.mjs tests/prep.test.mjs tests/prep-actions.test.mjs tests/flow-e2e.test.mjs` | 0 | 85/85 通过 |
| `npm.cmd test` | 0 | tests 505 / pass 505 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,670,026 bytes, sha256 `c907ca3a0e2117f4480488156e975af117159ff543a69f27e1a541562ce8d3ff`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |
| `node ./scripts/render-f08-evidence.mjs` | 0 | `F-08 evidence: 15/15 checks passed` |

未验证：真机上的交叉淡入流畅度/帧率（交叉淡入期间同帧渲染旧页+新页）、匹配页内 260ms 交叉淡入观感、战斗开场亮度遮罩与页面淡入叠加后的实际亮度曲线、420ms 抽屉与淡入叠加手感；需抖音开发者工具/真机确认。

## 七、对局开始纸墨「对阵牌」入场重设计（设计 `match-intro-design-v1.2.md`，JYKJ-98 触发评论 `01a2a723-9e0c-7b1c-8cf5-1b8708262845`）

> 范围：用「匹配成功 → 对阵牌 → 同一底图首轮备战」替换旧 1900ms 深色入场 + 普通 fade 交接；单机 AI 本地对局、抖音小游戏，不改玩法数值/配置/存档/随机与回放；不新增弹层提示、第三方动画库、音频或美术资产。

### A. 实现变更

- `src/view/pages/match-intro.ts`（重写）：2000ms（正常）/600ms（`reduced_effects`），三拍「落纸（0–200）→ 推移对聚（200–1760，含 420 题字落印）→ 让位（1500–1760）」+ 逐字墨晕（`fillRect` 无 clip）；新增 `computeMatchIntroLayout / computeMatchIntroCamera / resolveMatchIntroTimeline / drawMatchIntro`；对阵牌标签 `对手`/`我方`/`对局开始`/`点击跳过`；牌面与印章用低层 `fillRect/strokeRect/arc/fillText`，按预算压至 ≤180 新元素绘制/≤220 属性写入。
- `src/view/pages/match.ts`：成功阶段按 `introElapsedMs` 驱动对阵牌；`introRevealProgress`（200/120ms）下先绘匹配中底图再绘纸墨入场；新增 `onIntroSeal`（正常 t=420 / reduced t=160）、`onPause/onResume` 后台恢复阈值（正常 ≥1500ms、reduced ≥300ms 直接快进交接不重播；低于阈值重置入场）；匹配中跨后台到成功同样套用；自动进入对局 `MATCH_AUTO_ENTER_MS=1760`。
- `src/view/pages/match-intro.ts` 纸墨预算：正常帧峰值实测 6,718 调用 / 709 属性 / 1 clip / 0 drawImage；非地图新增约 104 调用，均在门限内；`reduced_effects` 无 translate/scale。
- 首轮备战同底衔接：`src/view/pages/prep.ts` 拆出 `drawPrepMapBackdrop`（纯地图背景；`PREP_MAP_BACKDROP_PROFILE`：600 格、地形 plain 440/mountain 120/wall 36/gate 4、hex 11 调用/格、预计 6,614 调用、1 clip、0 drawImage）；`drawPrepBattlefield` 保持原完整战场。`drawPrep` 新增 `handoffFade`：0 时仅纸张+地图，>0 时 HUD/棋子/城防带/抽屉/锁定遮罩/队伍栏按 `handoffFade` 淡入；`PREP_HANDOFF_FADE_MS=240`（reduced 60ms）。
- `src/view/pages/prep-actions.ts`：`introHandoff` 时首帧起相机保持 `computePrepEntryFocusCamera`（reduced 也保持静态终帧相机），抽屉与门控逻辑照常从首帧启动；玩家操作相机后释放保持。`src/view/pages/index.ts` 导出新 API/常量；`src/game/runtime.ts` 首轮入场改用 `replacePage(prepPage, "none")`，launchMatch 预加载并在成功阶段补加载 `battle_start`，取消/失败/返回主界面/清场/隐藏/关闭音效/降级/销毁均释放。
- `src/assets/audio.ts`：新增 `preloadSfx/releaseSfx` 单实例缓存（按事件名缓存经 `platform.audio.createAudio` 创建的句柄，`playSfx` 消费缓存句柄后转入 active 列表；所有退出路径清理）。`src/core/matchmaking/index.ts`：`MATCH_AUTO_ENTER_MS` 1760。

### B. 测试与证据

- `tests/match-intro.test.mjs`（6）：布局/安全区（含胶囊）/大牌/高屏/reduced；三拍时间线/镜头；渲染文本/纸面/墨晕无 clip/预算/非地图预算/地图 profile；两层揭示/reduced 无 transform；静态边界守护。
- `tests/matchmaking.test.mjs`（13）：成功帧由匹配中 → 纸墨入场；印章音效 420/160ms 单次触发与提前跳过抑制；后台恢复长/短/去重；匹配中跨后台到成功套用阈值；reduced 阈值。
- `tests/prep-actions.test.mjs`（23）：新增 introHandoff 首帧仅纸张+地图（0 文本、地图预算内、clip=1）、240ms 非地图淡入、抽屉同起、reduced 60ms 无 translate/scale、玩家操作相机释放保持。
- `tests/motion.test.mjs` / `tests/resources.test.mjs`：更新 1760 自动进入与纸墨揭示断言；新增 sfx 预加载复用/释放/隐藏/关闭音效/降级清理测试。
- `scripts/render-match-intro-evidence.mjs` → `evidence/f08/intro/render-summary.json` 与 `frame-0640.svg`/`frame-1200.svg`/`frame-1760.svg`/`frame-reduced-160.svg`/`frame-reduced-540.svg`：15 帧逐帧预算/文本/相机采样 + 同底首帧对照，6/6 检查、15/15 帧在预算内。
- `scripts/render-f08-evidence.mjs` 同步 `MATCH_AUTO_ENTER_MS=1760`，重新生成 `evidence/f08/render-summary.json`（15/15）。

### C. 本轮验证命令与实际结果（2026-12-24，本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 556 / pass 556 / fail 0 |
| `node --test tests/match-intro.test.mjs tests/matchmaking.test.mjs tests/motion.test.mjs tests/prep-actions.test.mjs tests/resources.test.mjs` | 0 | 通过（含上列新增用例） |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 6/6 检查、15/15 帧预算通过 |
| `node ./scripts/render-f08-evidence.mjs` | 0 | 15/15 通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,670,644 bytes, package sha256 `92852e609c37019e0062c56949b760f48759ecbfe3038f79af6eb95dbd510744`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

### D. 偏差、未验证项与剩余风险

- **实现偏差**：对阵牌面板/印章按 v1.2 §7.1 低层 `fillRect/strokeRect/fillText` 预算实现为直角，不使用圆角 4 路径；`PREP_MAP_BACKDROP_PROFILE` 实测 6,614 调用（比 v1.2 初稿多 6 次边框路径），v1.2 §7.1 已同步为 6,614。
- **未验证（真机/开发者工具）**：抖音开发者工具与真机上的视觉观感、2000ms 三拍节奏、420ms 落印同步、240ms 非地图淡入与抽屉叠加、reduced 600ms、后台恢复阈值手感；Android 中端机 Profiles/FPS/卡顿帧/纯地图帧 >8ms 门限、包体字节、iOS 走查、`high-performance`/`high-performance+` 范围外确认；需按 v1.2 §9.2 在真机执行并回填 `evidence/f08/intro/device-profile.json`。
- **剩余风险**：纯 stub Canvas + 注入时钟验证，不代表真机 GPU/Canvas bridge 性能；真机如果纯地图帧 >8ms 需按设计停止并上报，不能宣称双端通过或发布就绪。
- 工作区中存在其他任务的未提交改动（`src/game/runtime.ts`、`src/view/pages/prep.ts`、`tests/flow-e2e.test.mjs` 等与本次改动混合的部分），提交时需隔离，不混入本单交付。

## 八、修订：保留「匹配成功」界面（HuangWei 评论 `01a2a886-254f-7b5b-9edd-ae143c02ccc0`）

> 反馈：「现在缺少了匹配成功的界面，这个应该保留，为了以后接入玩家对局」

按补充设计 `evidence/f08/match-intro-design-v1.3.md` 实施；仅调整成功阶段前置界面与时长，v1.2 纸墨入场本身、同底备战交接和预算不变。

- `src/view/pages/match.ts`：
  - 恢复成功阶段首屏 `drawSuccessContent`（`SCR-04b`：顶栏「对局匹配」、双方阵容「✓ 已就绪」、中段「✓ 对手已就绪」/双方头像/VS、提示、「进入战斗」按钮、倒计时徽标）；新增并导出 `MATCH_SUCCESS_SCREEN_MS=1000`、`MATCH_SUCCESS_SCREEN_REDUCED_MS=300`、`MATCH_SUCCESS_AUTO_ENTER_MS=2760`、`MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS=840`。
  - 成功阶段先停留成功界面，再播放纸墨入场（`introElapsedMs = successElapsedMs - successScreenMs`，200/120ms 揭示覆盖在成功界面之上）；自动进入推迟为成功界面 + 1760/540ms；落印音效为成功界面 + 420/160ms；后台恢复阈值同步为成功界面 + 1500/300ms；成功界面/入场期间点击仍立即 `emitEnterBattle("tap")`；`reduced_effects` 同样保留 300ms 成功界面。
  - `src/view/pages/index.ts` 导出新常量；`src/core/matchmaking/index.ts` 的成功提示改为「点击「进入战斗」立即进入 · 不点则自动进入」（不再写死 2 秒，避免与含成功界面的总时长不一致）。
- `tests/matchmaking.test.mjs` / `tests/motion.test.mjs`：更新成功帧断言为保留成功界面（提示/就绪/进入战斗均在，纸墨入场覆盖其上），并更新停留、落印、自动进入、后台恢复与 reduced 阈值断言。
- `scripts/render-match-intro-evidence.mjs`：新增 `evidence/f08/intro/frame-success-screen.svg` 与成功界面文本检查，输出 8/8 检查、15/15 帧预算通过；`render-summary.json` 重新生成。
- `scripts/render-f08-evidence.mjs`：仍 15/15 通过（未改变 `MATCH_AUTO_ENTER_MS=1760` 与抽屉 420ms）。

### 修订后验证（2026-12-24，本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 573 / pass 573 / fail 0（工作区含其他任务新增测试） |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 8/8 检查、15/15 帧预算通过 |
| `node ./scripts/render-f08-evidence.mjs` | 0 | 15/15 通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,695,796 bytes, package sha256 `0816018d3a2971aeb2b061bea81215ad8eeb210e43bb4d80bbb5e674ff8d9444`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证项同第七节：真机观感、成功界面 1000ms/300ms 停留与 3s/1s 倒计时的实际节奏、落印音画同步、后台恢复阈值、Android 中端机帧率/纯地图帧 >8ms、iOS 走查、`high-performance` 范围外确认；无 `evidence/f08/intro/device-profile.json`，待真机回填。

## 九、美术 / 视角 / 用户体验修订（HuangWei 评论 `01a2ab51-888b-705b-bc8c-0bf7d2403622`）

> 「按照你的建议进行修改（需要保留匹配成功页面）」

设计记录见 `evidence/f08/match-intro-design-v1.4.md`；仅改美术/镜头节奏/交互语义，性能相关建议未纳入，纸墨同底交接、后台恢复、音频预加载与玩法/存档/随机/资源清单不变。

- `src/view/pages/match-intro.ts`：
  - 镜头：`MATCH_INTRO_PUSH_START_MS=320`、`MATCH_INTRO_PUSH_END_MS=1500`，1500–1760ms 定格在 `computePrepEntryFocusCamera`；新增 `MATCH_INTRO_AUTO_ENTER_MS=1760` 区分交接点与推镜终点。
  - 退场/可读段：`OUT_START=1560`、`SEAL_OUT=160`、`CARD_OUT=180`；可读段 640–1560ms（约 920ms），1740–1760ms 静帧。
  - 跳过：`resolveMatchIntroTimeline` 新增可选 `{ skipProgress }`；淡出纸卡/印章/墨晕/跳过提示、轻移 ±16px、镜头缓动收拢到备战终点相机；`MATCH_INTRO_SKIP_OUT_MS=160`、reduced `80`。
  - 美术：印章 380×116（x=185,y=477,字体 48）、去内描边、`enemy/red` 外描边、4 处印泥缺角、轻投影；纸卡加轻投影；墨晕改暖墨 `line/strong` 中心 α=0.16 + 64px 边缘带 1.75× 渐晕（仍 0 新增 clip）；成员最多显示 5 个并按实际人数等分，超出显示 `其余 N 人`。
- `src/view/pages/match.ts` + `src/core/matchmaking/index.ts`：
  - 成功界面轻量版（保留页面）：`匹配成功` + `✓ 双方已就绪` + `我`/`敌` 头像与 VS +「进入战斗」+ 倒计时；不再重复双方阵容行与跳过提示；`MATCH_OPPONENT_FACE: AI→敌`，新增 `MATCH_SUCCESS_TITLE`/`MATCH_SUCCESS_SUBTITLE`。
  - 成功界面只认「进入战斗」按钮/自动进入（`hitTestMatch` success 仅 `actionRect` 返回 `enter-battle`，其他点击吞掉不进入）；纸墨入场阶段任意点击 → 记录 `skipBaseElapsedMs` 并播放短退场，`160/80ms` 后 `emitEnterBattle("tap")`；退场前不播落印音效、不触发自动进入；后台快进/重置清空跳过状态。
  - `drawMatch` 将 `introSkipProgress` 传入时间轴；`MatchViewModel` 新增 `introSkipProgress`。
- 测试：`tests/match-intro.test.mjs`（8 项）、`tests/matchmaking.test.mjs`（14 项）、`tests/motion.test.mjs`（11 项）更新；新增跳过退出、超 5 人、成功界面轻量/仅按钮进入/跳过延迟等断言。
- 渲染证据：`scripts/render-match-intro-evidence.mjs` 更新成功界面检查、1500ms 帧、`frame-large-contrast.svg`、`frame-skip-mid.svg`，共 10/10 检查、16/16 帧预算通过。
- 文档：`README.md`、`src/view/pages/README.md`、本文件与 `match-intro-design-v1.4.md`。

### 修订后验证（2026-12-25，本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 576 / pass 576 / fail 0 |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 10/10 检查、16/16 帧预算通过 |
| `node ./scripts/render-f08-evidence.mjs` | 0 | 15/15 通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,698,548 bytes, package sha256 `badeb79f5f0cbe86ce450fb091b04efc21f7b3dc40fd5aaafdc6d5e54b4186f7`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证项：真机实际观感、1500ms 镜头定格与跳过 160ms 反馈手感、朱印投影/缺角与暖墨渐晕真机色感、`large_text`+`high_contrast` 真机排版、Android 中端机 FPS/纯地图帧 >8ms、iOS 走查、`high-performance` 范围外确认；`evidence/f08/intro/device-profile.json` 待真机回填。

## 十、对局全程体验优化（HuangWei 批复 `01a2abfd-13f3-7c72-978a-cb17642a0e27`）

> `Q1:保持并改按钮;Q2保持无倍速/无暂停；Q3:采用；Q4:A；Q5:B;Q6：A;Q7:A;Q8:A;Q9:A`

设计依据：`evidence/f08/match-flow-ux-proposal-v0.1.md`（调研/对比/方案）；实现记录：`evidence/f08/match-flow-ux-v0.2-approved.md`。

- `src/app/index.ts`：`popPage(transitionKind?)` 支持显式过渡类型，默认 `slide-right` 不变。
- `src/game/runtime.ts`：
  - 科技页 `pushPage(techPage,"none")`、关闭 `popPage("none")`，并传 `prepCamera`；锁定等待 `replacePage(revealPage,"none")`；战斗 `entryOpeningMs:0` + `replacePage(battlePage,"none")`；结算 `replacePage(resultPage,"none")`；战斗结束下一轮 `showPrepForCurrentRound(true)`（同底 HUD 淡入/抽屉滑入），`introCamera` 仅首轮 true。
- `src/view/pages/lock-reveal.ts`：modal 改为备战背景上的原地「已锁定」朱印 + 1s 进度条 + 己方/对手状态 chip + 提示；取消 55% 全屏深色遮罩；非 lock_wait 只画背景。
- `src/view/pages/tech.ts`：`prepCamera` 支持；面板自下滑入 240ms（`TECH_SHEET_IN_MS`）、纸色 veil 0.35；确认按钮「确认科技并锁定本回合」、脚注更新（Q1）；`openTechChoicePage` 用 none。
- `src/view/pages/prep-actions.ts` / `prep.ts`：`introCamera` 与 `introHandoff` 分离（下一轮继承战斗相机）；提示合并为「单击出战/招农」「长按换字 4 金」；侧栏单位项高下限 18→28px；顶栏四图标保留（Q8）、兵营 8 格保留（Q7）。
- `src/view/pages/battle.ts`：顶栏移除独立科技 chip；操作条显示「自动战斗中 · 第 N 回合 · 剩余 Xs」+ 右侧可点「已选科技 N」（88 热区）；移除 500ms 全屏黑遮罩（Q2 保持无倍速/无暂停）；回合结束条改「第 N 回合结束 · 城墙 己 X / 敌 Y」（Q9）。
- `src/view/pages/result.ts`：解锁弹窗精简为「知道了」+「前往图鉴」+ 右上 ×（Q5）；奖励区加「奖励已保存」。
- `src/view/ui/tokens.ts`：`BASE_MOTION_MS.settle` 480→320；`src/core/battle/index.ts`：`BATTLE_ROUND_END_MS` 800→600。
- 测试：更新 `battle/lock-reveal/result/tech-ui/motion` 断言（新文案/无黑遮罩/封阵/320ms/2 键+×）；`npm.cmd test` 576/576 通过。

### 实施后验证（2026-12-25，本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 576 / pass 576 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,701,971 bytes, package sha256 `4522d234657ce62d126f0357a4938f5fe1a3a046877dbe73654687e134279fdf`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机/开发者工具观感（同底直切、封阵进度、科技面板滑入、回合结束条、结算 320ms、解锁弹窗触控/大字/高对比）；`prep` 可视区 718 与 `battle` 1054 不同，锁定→战斗为「无 fade/无黑遮罩/继承相机」直切而非逐像素同底；设计基线 UI 规格/状态表/验收用例与渲染证据脚本尚未同步本版文案/交互。

## 十一、反馈修订 v0.3（HuangWei 评论 `01a2ad11-89db-771e-a204-d97a40c129ab`）

详见 `evidence/f08/match-flow-feedback-v0.3.md`。本轮实现 1、3、4、5；第 2 项（去掉每回合「已锁定」界面、改其他过渡）只出 A/B/C 设计待评审。

- `src/game/runtime.ts`：设置 `remainingSeconds` 回调内 `match.update` 与 `getState` 一并 try/catch（战斗设置返回防御）；`launchMatch` 用 `createPrepSession({selectedGenerals, round:1})` 生成 `introPrepScene`；`startMatchSession` 改 `showPrepForCurrentRound(false, true)`（introCamera/跳过抽屉动画/同底 none），`showPrepForCurrentRound(introHandoff, introHudShown)` 支持 `skipDrawerAnimation`。
- `src/view/pages/match.ts`：成功界面回到匹配中布局（双方阵容卡 + 对手「匹配成功」+ 我方「沿用阵容页」+ 中央「匹配成功」与双头像 VS）；`MatchPageOptions/ViewModel` 新增 `introPrepScene`。
- `src/view/pages/match-intro.ts`：去双方阵容纸卡；地图推镜 + `MATCH_INTRO_DOCKS_DELAY_MS=760` 延迟 420ms 抽出备战上下抽屉（`drawPrepHudOnly`/`drawPrepWallBands`）；跳过提示移至地图下沿上方；`computeMatchIntroLayout` 接收 preview scene。
- `src/view/pages/prep.ts` / `prep-actions.ts`：`computeFarmSlotRects` 农田整行铺满；「每回合 +N 粮」胶囊移至操作区标题行右上（`drawOps` 内绘制）；新增 `drawPrepHudOnly`/`drawPrepWallBands` 导出与 `skipDrawerAnimation` 选项。
- `tests/flow-e2e.test.mjs`：新增战斗内设置打开/返回（含战斗已结束再返回）回归；`tests/match-intro.test.mjs`、`tests/matchmaking.test.mjs` 更新；`scripts/render-match-intro-evidence.mjs` 预算/检查更新并重生成 `evidence/f08/intro/*`。

### v0.3 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 10/10 检查、16/16 帧预算通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,603 bytes, sha256 `e7d12f578ba3d31f3e23b2fa12510e08c8081dc1aa85ce5649beb51a68d33ed7`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机设置返回复测（本地未能复现原报错栈，已加防御与回归）、匹配成功界面观感、入场抽屉与真实首轮备战逐帧一致、农田满行/粮产胶囊真机排版；第 2 项待评审。

## 十二、锁定过渡方案 A（HuangWei 评论 `01a2ad84-5119-7771-9084-fd207b39a444`：`A`）

详见 `evidence/f08/match-flow-lock-transition-v0.4.md`。

- `src/view/pages/lock-reveal.ts`：modal 去掉中央「已锁定」朱印/状态 chip/遮罩，改为战场顶部小胶囊「第 N/10 回合 · 对手准备中」+ 4px 进度条；新增 `MATCH_LOCK_RETRACT_MS=240`，渲染时计算抽屉收回进度并传给背景回调 `background(frame, drawerProgress)`。
- `src/view/pages/prep-actions.ts` / `prep.ts`：`PrepRenderOptions.drawerProgressOverride`，锁定等待期间备战上下抽屉 240ms 反向收回。
- `src/core/battle/index.ts` / `src/view/pages/battle.ts` / `src/game/runtime.ts`：`BATTLE_ENTRY_MS=320` 战斗入场（地图 0.94→1 推镜 320ms、墨线扫过 200ms、HUD 240ms 淡入；无全屏深色遮罩；`reduced_effects` 直接终态）。
- 测试：`lock-reveal`、`battle` 断言更新。

### v0.4 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,997 bytes, sha256 `57f2c5457c5e67abbbad6d742ed628bcf9f3f22bd097e6e655598048904546cd`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机抽屉收回/顶部胶囊/战斗入场推镜+墨线+HUD 淡入观感。

## 十三、去掉锁定等待页（HuangWei 评论 `01a2ada2-667c-7f22-84a9-f26413df9293`）

> 附图顶部胶囊「第 3/10 回合 · 对手准备中」；「这个页面去掉，锁定后直接无法进行出战就可以了」

详见 `evidence/f08/match-flow-lock-removed-v0.5.md`。

- `src/game/runtime.ts`：`lock_wait` 分支不再创建/路由 SCR-07；留在备战页展示锁定态（科技页打开时 `popPage("none")` 回到备战）；AI 1s 锁定后直接 `showBattleForRound`（`replacePage(battle,"none")` + 320ms 入场）。
- `src/view/pages/prep-actions.ts`：备战页渲染固定 `suppressLockedCover: true`，锁定后不画「已锁定/等待对手」遮罩/大卡；出战/征兵/换字/招田/锁定操作继续被锁定态拦截。
- 测试：`tests/flow-e2e.test.mjs`（锁定后 `PREP_PAGE_ID`、`reveal=null`、`locked=locked`、1s 后战斗）、`tests/prep-actions.test.mjs`（锁定态无弹层但操作禁用）。

### v0.5 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,707,020 bytes, sha256 `a31a8b08b2c92a5c7f310b67f6ce0e44721833b4aff22f52cda203201acec4fe`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机锁定态备战页观感（按钮置灰/操作区压暗、1s 后战斗入场）。

## 十四、匹配入场慢速书卷感与去地图深色块（HuangWei 评论 `01a2ada7-b5be-7dc1-b3d8-b081e61871a7`）

详见 `evidence/f08/match-flow-intro-slow-scroll-v0.6.md`。

- `src/view/pages/match-intro.ts`：`MATCH_INTRO_TOTAL_MS` 2000→2800、`MATCH_INTRO_AUTO_ENTER_MS` 1760→2560、推镜 300→2300、`OUT_START` 1560→2360、`DOCKS_DELAY` 760→560、`DOCKS_IN` 420→1250；删除墨晕/边缘渐晕绘制，`MATCH_INTRO_WASH_MAX_ALPHA`→0。
- `src/core/matchmaking/index.ts`：`MATCH_AUTO_ENTER_MS` 1760→2560（与入场交接同步；reduced 600/540 不变）。
- 测试/证据：`tests/match-intro.test.mjs`、`tests/matchmaking.test.mjs`、`tests/motion.test.mjs`、`scripts/render-match-intro-evidence.mjs`、`scripts/render-f08-evidence.mjs` 同步并重生成 `evidence/f08/intro/*`。

### v0.6 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 10/10 检查、16/16 帧预算通过 |
| `node ./scripts/render-f08-evidence.mjs` | 0 | 15/15 通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,320 bytes, sha256 `fa49673a5d3db792b443502a811d36bb816ddae195ccb4ae3a3b883cd21b4b4d`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机 2800ms 入场书卷手感与去墨晕后的观感。

## 十五、锁定后状态条不再显示「已锁定」（HuangWei 评论 `01a2adb2-f016-7b36-a404-1c6e258a4738`）

> 「点击锁定时，在屏幕下面有一行小字：已锁定」

- `src/view/pages/prep-actions.ts`：`buildScene` 的 `phaseLabel` 在 `lock_wait` 仍为「备战」（仅超时保留「超时」），不再把顶部状态条变成「已锁定」；锁定后仅通过操作禁用/置灰与操作区压暗表达，不再出现任何「已锁定」文案（`suppressLockedCover` 维持）。
- 测试：`tests/prep-actions.test.mjs` 锁定态 `phaseLabel` 断言改为「备战」。

### v0.7 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,289 bytes, sha256 `c200771628edb24f8e5a31a60fd3b8ce41cc718d6470ac07bfae4aa836760802`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机锁定后顶部状态条「第 N/10 回合 · 备战」+ 操作禁用的观感。

## 十六、备战操作区文案精简与粮产格式统一（HuangWei 评论 `01a2adbe-fd17-7d74-b782-f14d9e5f4c97`）

> 「单击出战和长按换字都应该去掉，还差四金也应该去掉，每回合加粮的格式应该和粮食，金币保持一致」

- `src/view/pages/prep.ts`：
  - 删除操作区常驻提示行「单击出战/招农」「长按换字 4 金」的绘制（常量保留兼容，不再显示）；
  - 删除金币不足时的「还差 N 金」标题行差额与征兵按钮副文案「4金币 · 还差 N 金」；征兵按钮固定「征兵 / 4金币」，金币不足仍置灰禁用；
  - 每回合加粮改为与金/粮一致的「标签 + 加粗数值」格式：`粮 +N/回合`（去掉胶囊底/描边，与「金 32」「粮 0/24」同排同样式）。
- `src/view/pages/prep-actions.ts`：金币不足失败提示去掉差额文案：`金币不足` / `金币不足 · 无法换字`。
- 测试：`tests/prep.test.mjs`、`tests/prep-actions.test.mjs`、`tests/match-intro.test.mjs` 更新；`evidence/f08/intro/*` 重新生成。

### v0.8 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 10/10 检查、16/16 帧预算通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,704,972 bytes, sha256 `ebeb68b41e2441633ab4ff9f39a6979c783f495264dfa77355f1c646016b9d31`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机备战操作区无提示行/无差额文案后的可读性、`粮 +N/回合` 与金/粮同排排版（360×800/390×844/大字/高对比）。

## 十七、锁定后在屏幕底部显示「已锁定」小字（HuangWei 评论 `01a2adc6-d02d-704a-b596-3b470a7ecd69`）

> 「我的意思是点击锁定后，下面应该要有一行已锁定的小字」

- `src/view/pages/prep.ts`：`drawOps` 在锁定态（`lockState !== "none"`）操作区压暗后，于屏幕底部安全区居中绘制一行小字「已锁定」（`caption-4`、`text/secondary`）；顶部状态条仍保持「第 N/10 回合 · 备战」，不恢复已锁定大卡/遮罩。
- 测试：`tests/prep-actions.test.mjs` 断言锁定态页面渲染包含「已锁定」小字且无「锁定后不可再操作」弹层。

### v0.9 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,705,214 bytes, sha256 `3d5788d0dba964eaa9471c6a220f8d7b59abc97b83a3d931199315ec10502338`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机底部安全区「已锁定」小字位置/可读性（含底部圆角与不同 safeBottom）。
