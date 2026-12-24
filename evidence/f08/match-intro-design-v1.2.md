# 匹配成功 → 进入对局 入场过渡完整设计

**方案 A · 纸墨「对阵牌」三拍式**

| 项目 | 内容 |
|---|---|
| 关联 Issue | JYKJ-98 / F-08（父任务 JYKJ-44 / CZDJS-0008） |
| 文档版本 | **v1.2（设计定稿，待实施）** |
| 日期 | 2026-12-23 |
| 编写 | 小程序开发工程师 |
| 状态 | 设计已按全部评审/自检结论确认定稿；**尚未修改任何代码**，等待实施启动指令 |
| 评审记录 | HuangWei 评论 `01a2a30b-309c-7755-bf2d-c897903b2ace`（方向）、`01a2a5e0-0be7-76c1-a74d-833aac337437`（技术自检）、`01a2a624-ccba-764a-ad49-73cf34aae311`（预算口径/同底图接续/音频时机）、`01a2a690-2f7d-713d-8e3b-ce7e2f903f6a`（后台/音频/真机等自检）、`01a2a709-9b6e-7d71-a40d-dd3174b5b7a0`（1–6 全部确认） |
| 取代 | 本文件取代 `match-intro-design-v1.1.md`（v1.0/v1.1 留作历史存档） |

> **v1.2 相对 v1.1 的变更摘要（全部由 2026-12-23 确认 `01a2a709-9b6e-7d71-a40d-dd3174b5b7a0`）**
> 1. **切后台/切前台时间轴规则**（§4.4 / §5.5）：success 恢复时 `now−readyAt ≥ 退场阈值`（正常 1500ms / reduced 300ms）→ 直接终态交接（不重播入场、不补播音效、恢复时刻起算）；否则重置入场进度从 0 重放（已播印章音不重播）；matching 跨后台在进入 success 时按同一规则处理；新增匹配页 `onPause/onResume` 与生命周期测试。
> 2. **音频预加载与实例复用**（§5.6 / §8）：`AudioService` 新增 `preloadSfx`/`releaseSfx`（单事件单实例缓存）；`launchMatch` 进入 matching 即预加载 `battle_start`，success 进入时缺缓存再补一次；`playSfx` 优先消费缓存 handle；到期/隐藏/关闭 SFX/降级/退出对局/dispose 均销毁；不改音频资产与资源清单。
> 3. **真机验收口径定稿 + SOP**（§9.2）：Android 中端机 240ms 窗口最低 FPS ≥30、>50ms 卡顿帧 ≤1、整段参考均值 ≥56；iOS 仅走查不定量化门槛；高性能/高性能+ 明确不在本单验收范围；真机调试前关闭高性能开关、上传前恢复并核对 `game.json`，验收记录含开关状态。
> 4. **真机地图基线门禁**（§9.2）：Android 中端机 Profiles + 纯地图帧耗时记录；**若单帧地图 >8ms 立即停止并上报**，触发地图离屏缓存专项评估（本单不实施缓存；离屏 API 需按小游戏侧核对，当前平台层无 `drawImage`/离屏封装）。
> 5. **`getSystemInfoSync` 依赖说明**（§2.1/§3.2.3）：记录基础库版本依赖（safeArea ≥1.51.0、胶囊 ≥1.25.0）与现有回退链；补「无 safeArea + 有胶囊」「无胶囊 + 有 safeArea」测试；抖音小游戏官方文档未查到弃用公告，拆分 API 迁移列为待核实观察项，本单不改代码逻辑。
> 6. **低端机自动降级选 A**：本单不做自动降级；保留用户 `reduced_effects` 开关；待真机数据后另立需求评估。
>
> v1.1 已采纳项（分项预算、同底图接续、`battle_start` t=420ms、墨晕无 clip、胶囊断言、返回键限定、真实抖音工具链）继续有效。

> **时长口径说明**：评审评论「32000ms」按题号拆读为 **第 3 项 = 2000ms**（已按 2000ms 定稿）。

---

## 目录

- [0. 评审结论与最终口径](#0-评审结论与最终口径)
- [1. 目标与非目标](#1-目标与非目标)
- [2. 现状基线与可复用设施](#2-现状基线与可复用设施)
- [3. 视觉设计](#3-视觉设计)
- [4. 时间轴与动效参数](#4-时间轴与动效参数)
- [5. 交互、状态与数据流](#5-交互状态与数据流)
- [6. 计时、公平与确定性](#6-计时公平与确定性)
- [7. 无障碍与性能](#7-无障碍与性能)
- [8. 实施蓝图](#8-实施蓝图)
- [9. 测试与验收](#9-测试与验收)
- [10. 风险、未验证与回滚](#10-风险未验证与回滚)
- [11. 待最终确认](#11-待最终确认)
- [附录 A：同类游戏调研与对比](#附录-a同类游戏调研与对比)
- [附录 B：决策与变更记录](#附录-b决策与变更记录)

---

## 0. 评审结论与最终口径

| 项 | 评审结论 | 本设计落地口径 |
|---|---|---|
| 1 方案 | A 接受 | 纸墨「对阵牌」三拍式，替换现有深墨全屏入场 |
| 2 背景 | 接受 | 纸面 `bg/base` + 折峡回阵地图 + 浅墨晕；不再整屏深墨/黑幕 |
| 3 总时长 | 2000ms | 正常模式：匹配成功 → 备战页完全接管 = **2000ms**（含 240ms 同底图视觉交接） |
| 4 中央文案 | 保留「对局开始」 | 不新增模式/回合/对手信息文案；保留现有「点击跳过」提示 |
| 5 音效 | 复用 | 复用现有 `battle_start`，**t=420ms（朱印落定）播放一次**；不新增任何音频/美术资产 |
| 6 回合切换 | 是 | 仅首轮匹配成功播放入场；回合间维持 240ms 交叉淡入 + 420ms 抽屉 |
| 7 抽屉衔接 | 按推荐 | 备战抽屉与交接**同时开始**（不等待淡入结束） |
| 8 绘制预算 | 分项预算 | 采纳自检方案 I：地图底图水位不恶化 + 新增非地图元素预算 + 交接帧预算；不做离屏缓存改造 |
| 9 交接方式 | 同底图接续 | 入场终帧与备战首帧同像素，交接不双绘地图、不重绘旧页；备战非地图层 240ms 淡入 + 抽屉 420ms 滑入 |
| 10 音频时机 | t=420ms | 正常模式 t=420ms；`reduced_effects` t=160ms；跳过早于触发点不播；每次匹配成功仅一次；预加载/单实例复用 |
| 11 后台恢复 | 已确认 | success 恢复 ≥退场阈值（1500/300ms）直接终态交接；否则重置入场（已播印章音不重播）；matching 恢复同规则 |
| 12 真机验收 | 已确认 | Android 中端机 240ms 最低 FPS ≥30、>50ms 卡顿帧 ≤1、整段参考均值 ≥56；iOS 仅走查；高性能/高性能+ 不在本单范围；SOP 记录高性能开关状态 |
| 13 地图基线门禁 | 已确认 | 真机纯地图帧 >8ms 立即停止并上报，触发离屏缓存专项评估；本单不实施缓存 |
| 14 `getSystemInfoSync` | 已确认 | 记录基础库依赖与回退测试；拆分 API 列为待核实观察项，本单不改代码逻辑 |
| 15 低端机自动降级 | 选 A | 本单不做自动降级；保留用户 `reduced_effects` 开关，后续按真机数据另立需求 |

### 已批准的设计原则（来自上一轮评审）

1. **先「匹配到了」，再「对阵」，最后「落位」**：三拍分时出现，不再让地图、双方阵容、标题同时砸出。
2. **双方身份是核心信息**：先看清「对手是谁、我方是谁」，地图运镜与朱印服务于此。
3. **场地先预告、再落位**：保留折峡回阵 100%→200% 推镜，但降速、对齐备战终点镜头。
4. **不做假 loading**：本地 AI 无真实加载等待；采用「对阵入场」而非「加载进度」。
5. **高频短局必须短且可跳过**：总 2000ms、任意点击跳过、`reduced_effects` 600ms 静态。
6. **转场视觉连续**：同底图接续 + 非地图层短淡入（不整屏纸张/黑色遮罩、不双绘地图），入场终帧与备战首帧同图同镜。

---

## 1. 目标与非目标

### 1.1 目标

1. 让「匹配成功 → 进入对局」有清晰的三拍节奏：**对手已找到（对阵牌出现）→ 双方可读（地图慢推+朱印落定）→ 落位备战（纸卡让位给备战抽屉）**。
2. 视觉与现有宣纸/墨色设计系统统一，消除「纸 → 墨 → 纸」色跳与闪屏感。
3. 入场结束帧与首轮备战页的地图窗口、地图镜头完全一致；交接采用**同底图接续**（地图只绘一次、无跳位、无整屏闪白/闪黑）。
4. 整段 2000ms、任意点击跳过、`reduced_effects` 600ms 无位移缩放；入场期间不创建对局、不消耗备战计时。
5. 不新增美术/音频/依赖/文案，不改玩法数值、规则、配置表、存档 schema、随机流与回放摘要。
6. 绘制指令可度量、可回归：采用分项预算（地图水位 + 新增非地图预算 + 交接帧预算），避免入场恶化既有备战帧耗时。

### 1.2 非目标

- 不新增确认按钮或「对手已找到」两步确认页（方案 C 已否决）。
- 不做假加载进度/进度条、不新增弹窗提示。
- 不修改 AI 强度、匹配延迟、备战 30s、战斗 13s、种子/回放逻辑。
- 不修改其他页面/弹层过渡、按钮反馈、回合间过渡（沿用现有 240ms 交叉淡入 + 420ms 抽屉）。
- 不新增音频、图片、字体、图集资源或第三方库；不改变 `reduced_effects`、`large_text`、`high_contrast` 设置语义。

---

## 2. 现状基线与可复用设施

### 2.1 当前代码事实（实施基线）

| 项 | 现状 | 位置 |
|---|---|---|
| 自动进入时长 | `MATCH_AUTO_ENTER_MS = 1900`（`reduced` 用 `MATCH_INTRO_REDUCED_DURATION_MS = 500`） | `src/core/matchmaking/index.ts`、`src/view/pages/match.ts` |
| 入场揭幕 | `MATCH_INTRO_REVEAL_MS = 260`：匹配中界面 → 入场层 | `src/view/pages/match-intro.ts`、`match.ts` |
| 入场画面 | 整屏深墨 `bg/overlay` + 地图 100%→200% + 上下两张 `bg/raised` 阵容面板 + 中央「对局开始」+ 底部「点击跳过」 | `src/view/pages/match-intro.ts` |
| 旧常量 | `MATCH_INTRO_DURATION_MS = 1200`、`PREP_INTRO_HANDOFF_MS = 480` 当前未被引用 | 同上 / `src/view/pages/prep.ts` |
| 页面交接 | `AppShell` 交叉淡入：正常 240ms、`reduced` 60ms；业务状态 `replacePage` 即时生效。本设计首轮入场→备战**不使用** AppShell 淡入，改显式 `"none"` + 备战自身同底图交接（见 §4、§5） | `src/app/index.ts`、`src/app/motion.ts`、`src/game/runtime.ts` |
| 首轮镜头衔接 | `runtime.showPrepForCurrentRound(true)` → `prep-actions` 的 `introHandoff = true`：首轮备战保持 `computePrepEntryFocusCamera(layout)`（zoom=2、聚焦我方出兵口），直到玩家平移/缩放/重置 | `src/game/runtime.ts`、`src/view/pages/prep-actions.ts`、`prep.ts` |
| 安全区/胶囊 | `computeSafeAreaInsets`：存在胶囊时 `topStart = max(rawTop, capsule.bottom + 8)`；无胶囊回退 `max(rawTop, statusBarLogical, 88)`；平台层通过 `tt.getMenuButtonLayout`（基础库 ≥1.25.0）→ `getMenuButtonBoundingClientRect` → `getCustomButtonBoundingClientRect` 依次读胶囊，`tt.getSystemInfoSync.safeArea`（基础库 ≥1.51.0）读安全区；`platform/douyin/game.json` 当前未声明最低基础库版本 | `src/view/ui/safe-area.ts:140-155,185-216`、`src/platform/douyin/index.ts:109+` |
| 备战布局 | `computePrepLayoutForScene`：`fieldRect = { x: 12, width: 726, y: safeTop+88, height: logicalHeight − safeTop − safeBottom − 88 − 308 }`；地图视口 = `fieldRect` 去掉底部 `PREP_FARM_ROW_HEIGHT = 100` 屯田行 | `src/view/pages/prep.ts` |
| 备战默认/入场镜头 | 常规默认 `computePrepDefaultMapCamera`：`{zoom:1, pan:0}`；首轮入场衔接 `computePrepEntryFocusCamera`：`zoom=2` 聚焦 ally entry | `src/view/pages/prep.ts` |
| 备战抽屉 | `PREP_DRAWER_MS = 420`；`prep-actions.onEnter()` 记录 `drawerStartedAt`，顶部/底部抽屉分别从屏幕外滑入到 0，cubic ease-out；`reduced_effects` 直接到位 | `src/view/pages/prep.ts`、`prep-actions.ts` |
| 计时/种子 | `success` 阶段预生成 `pendingMatchSeed`；`onEnterBattle` 才 `startMatchSession`，同步进入备战并启动备战计时；跳过与自动进入同一路径 | `src/game/runtime.ts`、`match.ts` |
| 禁用/弹窗方向 | 无提示弹窗；不新增按钮/提示；仅保留「点击跳过」纯文本提示 | 既有 F-04 约束 |
| 音效 | 已有 `battle_start`（现用于战斗回合开始；清单 `durationMs=500, maxInstances=1, dedupeMs=0, preempt=true`）；`playSfx` 每次新建 `InnerAudioContext` 并立即 `play()`、无预加载，过期实例在下一次 `playSfx` 时回收。官方《音频》指南（2025-08-20）要求相同音效复用实例、及时 `destroy`、建议 `onCanplay` 后再播；Android 同时播放上限 10。本设计 t=420ms 播一次 + 新增预加载/单实例缓存 | `src/game/runtime.ts`、`src/assets/audio.ts`、`src/assets/generated-manifest.ts` |
| 生命周期 | `AppShell` 在 hide/show 时调用当前页 `onPause/onResume`；匹配页当前**未实现**这两个钩子，`tick` 始终按真实 `now` 推进 | `src/app/index.ts:754-775`、`src/view/pages/match.ts` |
| 平台返回键 | `runtime` 仅绑定 `platform.lifecycle.onBack`（抖音映射 `tt.onKeyDown`）→ `app.back()`；平台胶囊关闭/退出由平台容器直接处理，不经游戏 `handleBack` | `src/game/runtime.ts:1306+`、`src/platform/douyin/index.ts:528+` |

### 2.1.1 绘制指令实测基线（2026-12-23，本地记录型 Context）

测试口径：750×1334、safeTop=88、bottomSafe=32、默认 `createDefaultPrepScene`，统计所有 Canvas 2D 方法调用与属性赋值（不计 AppShell 清屏 `setTransform/fillRect` 2 次调用）。

| 对象 | JS 方法调用数/帧 | 属性写入数/帧 | clip | 说明 |
|---|---:|---:|---:|---|
| 当前旧版入场单帧（`drawMatchIntro`，p=0.02/0.5/0.98） | **6,827** | — | 1 | 地图 600 格 × 11 调用 = 6,600（96.7%） |
| 备战整页（`drawPrep`，无 token，drawer=1） | **8,334** | **1,128** | 2 | save/restore 915×2、fill 724、fillRect 386、fillText 52；地图占 6,600（79%） |
| 旧交接帧（旧入场末帧 + 备战同帧） | **≈ 15,161** | — | 3 | 仅指旧方案；同底图接续后交接帧 ≈ 8.3k |
| 地图格分布 | — | — | — | `zhexiaMap.cells = 600`：plain 440 / mountain 120 / wall 36 / gate 4；每格 `drawHexPolygon` = save/beginPath/moveTo/5×lineTo/closePath/fill/restore（11 调用）+ 1 次 fillStyle |

结论：当前矢量地图是绘制指令的绝对主体（单帧 >6,600 调用）；总预算 ≤80/120 在本单不改地图绘制方式下不可达。v1.1 采用**分项预算**（§7.1）并新增 `drawPrepMapBackdrop` 分段观测。

### 2.2 直接复用的设施

- `AppShell` 240ms/60ms 交叉淡入：仍用于其他页面与回合间过渡；**首轮入场→备战不使用它**（显式 `"none"` + 备战自身同底图交接，避免旧页重绘与双倍地图指令）。
- `introHandoff` 首轮光学保持：首轮备战相机保持 `computePrepEntryFocusCamera` 到用户操作；入场终帧必须严格等于该相机。
- 备战布局与地图绘制：入场以同一 `computePrepLayoutForScene` 与地图绘制为底图；抽屉从 `replacePage` 时刻（交接起点）开始，天然满足「抽屉与交接同时开始」。
- 既有 `pendingMatchSeed`、`onEnterBattle`、跳过/自动互斥、返回键吞掉、重复点击保护：全部保留。

### 2.3 现有设施待整理项

- `MATCH_INTRO_DURATION_MS = 1200`、`PREP_INTRO_HANDOFF_MS = 480` 未被引用，实施时清理或归并到新单一常量来源，避免双份口径。
- 现有 `computeBattleMapEntryCamera` 基于 `layout.mapRect`（入场旧布局），新设计改为基于**备战战场地图视口**，不再另画一套地图尺寸。

---

## 3. 视觉设计

### 3.1 视觉母题与色板

母题：**宣纸摊开的折峡回阵墨稿 → 上下阵营纸卡相向落定 → 朱红「对局开始」印章盖下 → 纸卡让位为备战抽屉**。

全部取自现有 token，不新增色值/字体：

| 元素 | 默认 token / 值 | 高对比覆盖 |
|---|---|---|
| 全屏纸面底 | `bg/base` `#F3E4BD` | `#FBF0D4` |
| 地图底图 | 复用备战战场：外框 `bg/raised2 #DECBA4` + `line/strong` 描边；格/岩岸/城墙/城门/营地区域同备战 | token 自动替换 |
| 浅墨晕（仅罩地图视口） | `bg/overlay #182B31`，峰值 α=**0.18** | 自动 |
| 对手/我方纸卡底 | `bg/raised #E9D8B4` | `#F0E2C2` |
| 纸卡描边 | `line/strong #8A7355`，`stroke.l2`，圆角 `radius.panel = 4` | `#4A3A28`，`l2 = 3` |
| 对手侧色条 6px | `enemy/red #8A3B33` | `#7A2B22` |
| 我方侧色条 6px | `ally/blue #2F6478` | `#1F4C60` |
| 「对手 / 我方」标题 | `text/primary #182B31`，`caption+2`（24；大字体 30），serif bold | `#0B1A1E` |
| 字牌圆底/描边 | `bg/raised2 #DECBA4` / `line/strong` `stroke.l2` | `#E7D5AC` / `#4A3A28` |
| 字牌字 | `text/primary`，serif bold，`min(h3−2, 圆径×1.15)`（约 32） | `#0B1A1E` |
| 武将名 | `text/secondary #4C4234`，单行自适配：`min(caption−2, floor((槽宽−10)/字数))`，下限 **16** | `#2F2618` |
| 「对局开始」朱印 | 底 `action/primary #8F463B`；描边 `decor/gold #7A5A1A` `stroke.l2`；字 `text/on-primary #F8EFD6`；圆角 `radius.panel`；内侧 2px 描边 `text/on-primary` α0.55 | 底 `#7A2E24`、描边 `#6B4E12`、字 `#FFF7E2` |
| 朱印字号 | serif bold，`max(38, h2+4)`：默认 46；大字体 57（4 字约 228px，章宽 340 内留 56/边） | — |
| 「点击跳过」 | `text/secondary`，`caption`（22；大字体 27），居中，无按钮底/热区 | — |

对比度：标题/名称使用 `text/primary`、`text/secondary` 落在 `bg/raised`，沿用既有 token 组合；双方身份同时由「对手/我方」文字 + 侧色条表达，不依赖单一颜色。

### 3.2 版面与坐标

#### 3.2.1 版面示意（逻辑宽 750）

```text
┌────────────────── 纸面 bg/base 铺满到 logicalHeight ──────────────────┐
│ 安全区/胶囊留白内无控件                                                │
│  ┌ 对手卡 x=24 w=702 ──────────────────────────────────────────────┐  │
│  │▌对手    (字)名字   (字)名字   (字)名字                            │  │ ← 顶部纸卡
│  └──────────────────────────────────────────────────────────────────┘  │
│  ┌ 备战战场地图视口（与备战 fieldRect 去屯田行同矩形） ────────────┐   │
│  │   折峡回阵 100% 全景 ──慢推 1560ms──▶ 200% 我方出兵口           │   │
│  │                   ╔════════════════════╗                        │   │
│  │                   ║     对局开始       ║  ← 朱印                 │   │
│  │                   ╚════════════════════╝                        │   │
│  └──────────────────────────────────────────────────────────────────┘  │
│  ┌ 我方卡 x=24 w=702 ──────────────────────────────────────────────┐  │
│  │▌我方    (字)名字   (字)名字   (字)名字                            │  │ ← 底部纸卡
│  └──────────────────────────────────────────────────────────────────┘  │
│                       点击跳过（底部安全区上方居中）                    │
└────────────────────────────────────────────────────────────────────────┘
```

#### 3.2.2 基准坐标（750×1334，safeTop=88，bottomSafe=32）

由 `computePrepLayoutForScene` 得到：`fieldRect = {x:12, y:176, width:726, height:818}`；地图视口 `mapViewportRect = {x:12, y:176, width:726, height:718}`（`fieldRect` 去掉底部 `PREP_FARM_ROW_HEIGHT=100` 屯田行）；`stageRect` 由同一函数计算。

| 元素 | x | y | w | h |
|---|---:|---:|---:|---:|
| 对手纸卡 | 24 | `safeTop + 6` = 94 | `mapViewport.width − 24` = 702 | 120（大字体 140） |
| 我方纸卡 | 24 | `logicalHeight − bottomSafe − PREP_OPS_HEIGHT + 24` = 1018 | 702 | 120（大字体 140） |
| 地图视口 | 12 | 176 | 726 | 718 |
| 墨晕 | 12 | 176 | 726 | 718 |
| 朱印 | 205 | `mapViewport.y + (mapViewport.height − sealH)/2` = 483 | 340 | 104（大字体自适应） |
| 点击跳过 | 375（居中） | `logicalHeight − bottomSafe − 24` = 1278（baseline bottom） | — | — |

- 对手卡顶部与地图视口顶部允许 30–58px 叠压：纸卡压在地图视口上层（地图仍保持完整视口不位移），视觉为“纸卡压在墨稿上沿”；高屏时叠压比例不变。
- 朱印居中于地图视口（固定屏幕中心，不随相机移动）；大字体时 `sealH = max(104, ceil(sealFont × lineHeight) + 32)`，水平仍居中。
- 墨晕只覆盖 `mapViewportRect`，不覆盖纸卡与纸面留白。

#### 3.2.3 自适应规则

| 场景 | 规则 |
|---|---|
| 安全区/胶囊 | **来源与公式**：`topStart` 由 `computeSafeAreaInsets` 计算——存在胶囊时 `max(safeAreaTopLogical, capsule.bottom + 8)`（`TOP_START_GAP=8`），无胶囊回退 `max(safeAreaTop, statusBarHeight/scale, 88)`；胶囊平台层按 `tt.getMenuButtonLayout`（基础库 ≥1.25.0）→ `getMenuButtonBoundingClientRect` → `getCustomButtonBoundingClientRect` 依次尝试，安全区取 `tt.getSystemInfoSync().safeArea`（≥1.51.0；缺失时按全屏回退，`topStart` 走无胶囊回退）；入场对手卡顶边必须基于 `topStart` 而非 `safe.top`。纸面与地图底铺满 `logicalHeight`，安全区内只留背景留白；卡片/朱印/跳过提示均在安全区内；390×844、360×800 等需断言对手卡顶边 `≥ capsule.bottom + 8` 且与胶囊不相交；新增「无 safeArea + 有胶囊」「无胶囊 + 有 safeArea」回退测试。**API 演进说明**：截至 2026-12-23 抖音小游戏官方文档仍正常列出 `tt.getSystemInfoSync`（无弃用公告），未检索到国内小游戏侧 `getDeviceInfo/getWindowInfo/getAppBaseInfo` 拆分接口；本单不改代码逻辑，列为观察项，若官方发布弃用公告再评估迁移 |
| 高屏（如 400×890 → 750×1668.75） | 备战 `fieldRect` 随 `logicalHeight` 拉伸；对手卡固定顶部 `safeTop+6`；我方卡固定 `opsTop+24`（`opsTop = logicalHeight − bottomSafe − PREP_OPS_HEIGHT`）；跳过提示贴底部安全区上方；三者垂直间距恒 ≥24px，不重叠 |
| 常见尺寸覆盖 | 750×1334、400×890（逻辑 750×1668.75）、390×844、360×800 均纳入几何断言 |
| `large_text`（×1.25） | 卡高 120→140；标题/字牌/印章/跳过字号随 `theme.typography`；名称单行按槽宽自适配、下限 16；印章高度自适应；不换行、不裁切、不溢出、不压边框 |
| `high_contrast` | 全部走 token 覆盖值；描边宽度 `stroke.l2` 变粗；侧色条 + 文本双重标识 |
| 异常尺寸（防御） | 卡宽 `max(300, mapViewport.width − 24)`；若底部卡底边与跳过提示间距 <8px，仅上移跳过提示到卡下 8px，仍不进入 `bottomSafe` |

### 3.3 元素规格

#### 3.3.1 地图底图（像素对齐关键）

- **同源绘制**：从 `prep.ts` 的 `drawPrepBattlefield` 抽出地图-only 函数 `drawPrepMapBackdrop(context, theme, prepLayout, camera)`，入场直接调用；不含任何单位、字牌、屯田行、资源栏、队伍血条、锁定遮罩、规则弹层、公告。
- **入场布局参数**：`computePrepLayoutForScene(theme, 空默认场景, { safeTop, safeBottom, logicalHeight })`，与首轮备战同主题/同安全区/同逻辑高，从而同 `fieldRect`、同 `stageScale`、同 `stageRect`。
- **相机**：
  - 起始（t=0）：`{ zoom: 1, panX: 0, panY: 0 }` = 100% 完整折峡回阵。
  - 终点（t=1760）：`computePrepEntryFocusCamera(prepLayout)`（`zoom = 2`，聚焦我方出兵口，含 `clampPrepMapPan` 边界钳制）。
  - 与首轮备战 `introHandoff=true` 的相机完全一致；交接同底图接续期间地图坐标不变、地图只绘一次，无跳位。
- **可见区**：只在地图视口矩形内（`clip` 同备战），外框（`bg/raised2` 底 + `line/strong` 描边）与备战一致。

#### 3.3.2 对手 / 我方纸卡

- 结构：纸卡底（`bg/raised`，`radius.panel`，`line/strong` 描边）+ 左缘内 6px 阵营色条 + 左侧标题（「对手」/「我方」）+ 成员字牌组。
- 成员区：`memberLeft = card.x + 96`；`memberWidth = card.width − 96 − 16`（702 宽时 590）；槽宽 `slotW = memberWidth / max(3, 实际成员数)`；第 i 个（0-based）成员中心 `cx = memberLeft + slotW × (i + 0.5)`；成员数 <3 时仍按三槽网格中心分布，不挤占标题。
- 垂直：`cy = card.y + (largeText ? 66 : 58)`；圆半径 `r = largeText ? 27 : 24`；字牌文字居中于圆心（serif bold，`min(h3−2, r×1.2)`）；名字位于 `cy + r + 4` 的 top 基线，居中单行自适配（见 §3.1）。
- 成员数据：现有 `MatchLineupMember` 的 `glyph`（缺省回退 `"字"`）与 `name`；数量 1–3（当前 AI 阵容 3 将，数据不足也不留空位错位）。
- 文案只使用既有：「对手」「我方」、成员字牌与姓名；**不显示**「人机」「第 1 回合」「3 将」等未批准信息。

#### 3.3.3 「对局开始」朱印

- 形状：实心朱红矩形（圆角 4）+ `decor/gold` `l2` 外描边 + 内侧 2px 留白描边（`text/on-primary` α0.55，用现有 `strokeRoundedRect` 即可）。
- 文案：`MATCH_INTRO_TITLE = "对局开始"`（保留，不改「对阵」/不加 VS）。
- 位置：地图视口中心；固定屏幕中心，不随推镜移动。
- 动效：见 §4（默认 420–640ms 落下：scale 1.15→1.0、α 0→1；无旋转/抖动/粒子）。

#### 3.3.4 浅墨晕（禁止 clip）

- 覆盖 `mapViewportRect` 的 `bg/overlay` 半透明层，峰值 α=**0.18**；用于将底图压成“墨稿”，让纸卡与朱印成为焦点。
- **实现约束**：在地图底图自身裁剪 `restore()` 之后，直接 `context.save(); context.fillStyle=bg/overlay; context.globalAlpha=0.18; context.fillRect(mapViewport.x, mapViewport.y, mapViewport.width, mapViewport.height); context.restore();`。**不得**为墨晕新增 `beginPath/rect/clip`；墨晕调用后总 `clip` 计数必须与无墨晕时相同（地图底图自身 1 次除外）。测试/证据断言此约束。
- 退场在交接前（t=1740）归 0，确保交接帧地图颜色与备战页一致，且交接期间墨晕不再绘制（0 调用）。
- 不使用整屏不透明深色遮罩。

#### 3.3.5 跳过提示

- 保留现有 `MATCH_INTRO_SKIP_LABEL = "点击跳过"`，居中置于底部安全区上方；纯说明文字，无按钮底/热区/按压态。
- 整屏任意点击即触发跳过（现有 `onInput` tap 语义）；无弹窗、无提示层。
- 淡入随入场层，退场与纸卡同步（§4）。

### 3.4 关键帧观感（正常模式基准）

| 时刻 | 画面 |
|---|---|
| t=0 | 匹配中界面（雷达/双方信息页）完整显示；音效未播（t=420ms 播 `battle_start`） |
| t=200 | 匹配中界面 → 纸面 + 100% 折峡回阵地图（无卡/无印）；`blend` 完成 |
| t=460 | 对手纸卡落位顶部；地图推至约 101.5%；我方卡滑入中 |
| t=540 | 我方纸卡落位底部 |
| t=640 | 朱印「对局开始」落定；地图约 104% |
| t=1200 | 双方纸卡 + 朱印 + 推镜（约 143%）稳定可读；任意点击可跳过 |
| t=1740 | 墨印/纸卡/墨晕/跳过提示全部淡出；只剩纸面 + 200% 我方出兵口地图 |
| t=1760 | 触发交接（同底图接续）：备战页以 `"none"` 成为当前页；备战首帧只绘制纸面 + 同一镜头地图（与入场终帧同像素），旧页不再重绘；队伍条/非地图 HUD 240ms 淡入开始，抽屉同时开始 420ms 滑入 |
| t=1840 | 备战地图已由新页单独绘制（仅一次）；非地图 HUD 淡入约 1/3；抽屉滑出约 80ms 进度 |
| t=2000 | 非地图 HUD 淡入完成（备战页视觉完全接管）；抽屉至 t=2180 完成；备战交互自 1760 起可用、计时自 1760 起算 |

---

## 4. 时间轴与动效参数

### 4.1 常量表（批准后唯一口径）

| 常量 | 值 | 说明 |
|---|---:|---|
| `MATCH_INTRO_TOTAL_MS` | 2000 | 匹配成功 → 备战页视觉完全接管（= 自动进入 + 同底图交接淡入） |
| `MATCH_AUTO_ENTER_MS` | **1760** | 自动进入触发点（= 2000 − 240）；对外自动进入语义改为该值 |
| `MATCH_INTRO_HANDOFF_MS` | 240 | 同底图交接的**非地图层**淡入时长（备战 HUD/队伍条等）；不再使用 AppShell 交叉淡入，AppShell 传 `"none"` |
| `PREP_HANDOFF_FADE_MS` | 240 | 备战首轮 `introHandoff` 期间非地图层淡入时长（与上项同值，唯一来源放 prep.ts 或共享常量） |
| `MATCH_INTRO_HANDOFF_REDUCED_MS` | 60 | `reduced_effects` 下非地图层淡入（无位移/缩放/推镜）；同 `PREP_HANDOFF_FADE_REDUCED_MS=60` |
| `MATCH_INTRO_REVEAL_MS` | 200 | 匹配中界面 → 入场层淡入 |
| `MATCH_INTRO_PUSH_START_MS` | 200 | 地图推镜起点 |
| `MATCH_INTRO_PUSH_END_MS` | 1760 | 地图推镜终点（= 自动进入点 = 相机终点） |
| `MATCH_INTRO_OPPONENT_IN` | 200→460 | 对手卡滑入：τ=260ms，`easeOutCubic` |
| `MATCH_INTRO_PLAYER_IN` | 280→540 | 我方卡滑入：τ=260ms，`easeOutCubic`（错开 80ms） |
| `MATCH_INTRO_SEAL_IN` | 420→640 | 朱印落下：τ=220ms，`easeOutCubic`，scale 1.15→1.0；**音效 `battle_start` 在 t=420ms 触发一次** |
| `MATCH_INTRO_SEAL_SFX_MS` | 420（reduced 160） | normal 朱印开始落下时；reduced 在印章淡入完成（160ms）时；跳过早于触发点不播 |
| `MATCH_INTRO_OUT_START` | 1500 | 印章/纸卡/墨晕/跳过提示开始退场 |
| 退场 | — | 印章 1500→1680（180ms）；纸卡 1500→1740（240ms，同时分别向上/下轻移 ≤16px）；墨晕 1500→1740；跳过提示 1500→1740 |
| 交接触发 | 1760 | `replacePage(prepPage, "none")`（不使用 AppShell 交叉淡入、不重绘旧页）；备战自身以同底图首帧接管并开始 240ms 非地图层淡入；抽屉 `PREP_DRAWER_MS=420` 从 1760 开始，2180 完成 |
| 结算交接完成 | 2000 | 非地图层淡入结束（240ms）；备战视觉完全接管；旧匹配页自 1760 起不再渲染 |
| `MATCH_INTRO_REDUCED_TOTAL_MS` | 600 | `reduced_effects` 总时长 |
| `MATCH_AUTO_ENTER_REDUCED_MS` | 540 | reduced 自动触发点（= 600 − 60） |
| `MATCH_INTRO_REVEAL_REDUCED_MS` | 120 | reduced 入场揭示 |
| 音效（reduced） | 160 | 印章 α 淡入完成时播 `battle_start` 一次；此前跳过不播 |
| `MATCH_INTRO_RESUME_FAST_FORWARD_MS` | 1500（reduced 300） | success 阶段从后台恢复时：`now − readyAt ≥ 阈值` 直接终态交接；否则重置入场进度（§4.4） |
| `AUDIO_PRELOAD_EVENTS` | `["battle_start"]` | 匹配进入 matching 时预加载；单事件单缓存实例（§5.6） |

所有进度以 `readyAt`（匹配成功事件时间戳）为基准做**时间驱动**：`elapsed = clamp(now − readyAt, 0, TOTAL)`，不按帧计数；掉帧不改变总时长/触发点；`now` 使用现有可注入时钟。正常前台运行不触发后台规则；后台恢复规则见 §4.4/§5.5。

### 4.2 正常模式时间轴（总 2000ms）

| 区间 (ms) | 动作 | 缓动/参数 |
|---|---|---|
| 0–200 | 匹配中界面保留在最底层；入场层（纸面 + 100% 地图，无卡/无印/无墨晕）以 α 0→1 叠加；跳过提示随层淡入 | `easeOutCubic(t/200)`；音效不在此处 |
| 200–460 | 对手卡自上方滑入：`translateY(−panelH−24 → 0)`、α 0→1（前 160ms） | `easeOutCubic`；无 `translate` 时仅 α |
| 280–540 | 我方卡自下方滑入：`translateY(+panelH+24 → 0)`、α 0→1（前 160ms） | `easeOutCubic`；无 `translate` 时仅 α |
| 200–500 | 墨晕 α 0→0.18（仅地图视口） | `smoothstep` |
| 200–1760 | 地图相机：`s = smoothstep((t−200)/1560)`；`zoom = 1 + (end.zoom−1)·s`；`panX = end.panX·s`；`panY = end.panY·s`，`end = computePrepEntryFocusCamera(prepLayout)` | 对称 smoothstep；起点精确 100%，终点精确等于备战首轮镜头 |
| 420–640 | 朱印：scale 1.15→1.0、α 0→1；**t=420ms 首次跨过时触发 `onIntroSeal` → `sfx("battle_start")` 一次** | `easeOutCubic`；无 `scale` 时仅 α；跳过早于 t=420 不播 |
| 640–1500 | 保持可读：纸卡/朱印/地图继续慢推 | — |
| 1500–1680 | 朱印 α→0 | 线性/`easeOutCubic` 180ms |
| 1500–1740 | 对手卡向上、我方卡向下各轻移 16px 同时 α→0；墨晕 α→0；跳过提示 α→0 | `easeOutCubic` 240ms |
| 1740–1760 | 纯静帧：纸面 + 终点相机地图；无任何叠加文字/卡片/墨晕 | 与备战首帧地图同像素 |
| 1760 | 自动（或点击）触发：runtime `startMatchSession` → `replacePage(prepPage, "none")`；AppShell **不**交叉淡入、**不**重绘旧匹配页；备战 `onEnter` 记录抽屉/交接起点，首帧直接绘制纸面 + 同一镜头地图（与入场 1740–1760 静帧同像素） | 业务状态立即切换；旧页不再渲染；地图本帧只绘 1 次 |
| 1760–2000 | 备战非地图层在 240ms 内淡入（`alpha = easeOutCubic(elapsed/240)`）：队伍条/常驻 HUD 自 α0→1；顶部/底部抽屉从屏幕外滑入（不额外淡入，由位移体现；若抽屉在 α0 时已绘制则跳过以省调用）；不绘制旧页、不重复绘制地图 | 地图底图与入场终帧像素一致；交接帧 ≈准备页单帧（约 8.3k 调用）而非双页 ~15.1k |
| 1760–2180 | 备战顶部/底部抽屉从屏幕外滑入到 0 | 现有 `PREP_DRAWER_MS=420` + cubic ease-out |

**跳过**：t∈[0,1760) 任意 tap → 立即 `emitEnterBattle("tap")` → 从 t 起进入与自动触发的同一交接（`"none"` 切换 + 非地图层 240ms 淡入 + 抽屉 420ms 自 t 开始）；总耗时 t+240ms（reduced t+60ms）。跳过发生在 t<420ms（reduced t<160ms）时不播 `battle_start`；晚于触发点则音效已按正常时间轴播过，不补播。不弹窗；种子/状态一致。
**返回键**：success 阶段继续吞掉（`handleBack` 返回 true），不退出/不取消。
**重复点击**：现有 `enterEmitted` 保证仅触发一次；交接后的同点重复点击沿用现有 120ms 同控件去重规则。

### 4.3 `reduced_effects` 时间轴（总 600ms；无位移/缩放/推镜）

| 区间 (ms) | 动作 |
|---|---|
| 0–120 | 匹配中界面 → 入场层纯淡入（α `easeOutCubic`）；入场层直接绘制**终点相机**（`computePrepEntryFocusCamera`，200%）的地图；墨晕 α=0.18 静态 |
| 0–160 | 对手卡、我方卡、朱印仅 α 0→1（**不** translate、**不** scale）；跳过提示随入场层；t=160ms 首次跨过时触发 `onIntroSeal` → `sfx("battle_start")` 一次（此前跳过不播） |
| 160–540 | 静态保持（无移动、无缩放、无呼吸） |
| 540 | 触发交接（自动/点击）：`replacePage(prepPage, "none")`；`MATCH_AUTO_ENTER_REDUCED_MS=540` |
| 540–600 | 备战同底图首帧（纸面+终点地图）立即接管；**非地图层**（队伍条/抽屉/HUD，抽屉按 reduced 直接到位、无位移）统一 α 0→1 淡入 60ms；总 600ms 完成 |

- reduced 下不调用 `translate`/`scale`；相机直接终点，与首轮备战相机一致；非地图层仅 60ms 淡入、无位移、无缩放、无推镜。
- reduced 可与 `large_text`、`high_contrast` 叠加，布局按 §3.2.3 重新计算。

### 4.4 边界与降级

- 画布能力降级：`translate`/`scale` 为可选；缺失时卡片/印章仅淡入淡出；地图推镜由坐标计算完成，不依赖 canvas 矩阵变换；`clip` 缺失时沿用备战现有关闭裁剪行为（不新增平台 API）。
- 页面重绘：交接使用 `"none"`，旧匹配页在 1760ms 后**不再渲染**；若调试/测试单独以 `elapsed>1760` 重绘旧页，时间轴 clamp 到终态（只画纸面+终点地图，无叠加层）。备战页在 1760–2000 的 `introHandoff` 期间只绘一次地图，非地图层按 §4.2 淡入。
- 帧率：所有进度由时间计算；掉帧仅跳帧，不拖长/不提前、不累计漂移。
- **后台/切前台（显式规则，已确认）**：匹配页实现 `onPause/onResume`（`AppShell` 已提供调用点）。
  - `onPause`：记录 `pausedAt`；不推进入场（渲染循环已暂停，无帧）。
  - `onResume` 且 `phase === "success"`：计算 `actualElapsed = now − readyAt`（真实时间，含后台时段）：
    - `actualElapsed ≥ MATCH_INTRO_RESUME_FAST_FORWARD_MS`（正常 **1500ms**，即退场起点；reduced **300ms**，即 600ms 后半起点）→ **直接终态交接**：不重播入场；进入终态（纸面+终点地图、无卡/印/墨晕/提示）；下一帧 `tick` 触发 `emitEnterBattle("auto")` 一次（不重发 success 事件、不改变 `pendingMatchSeed`）；不补播 `battle_start`（若此前未播）；备战计时从恢复后的交接时刻起算。
    - `actualElapsed < 阈值` → **重置入场动画进度**：`readyAt = now`、`autoEnterDeadline = readyAt + autoEnterMs`、`introElapsedMs` 归 0，按 §4.2 从 t=0 重放；`onIntroSeal` 仅在「本局尚未播放过印章音」时于新时间轴 420ms/160ms 触发（已播则不再重播，避免短时间叠播）；不重发 success 事件、`pendingMatchSeed` 不变。
  - `onResume` 且仍 `phase === "matching"`：mark `resumedWhileMatching`；匹配延迟继续按真实时间（现有语义）。当 `tick` 使 `matching → success` 时计算 `readyAt = startedAt + matchDelayMs`，随后按同一 `actualElapsed ≥ 阈值 ? 直接终态交接 : 重置 readyAt = now` 规则处理（后台期间已匹配成功且回到前台时已超阈值 → 直接终态，不强迫玩家再等 2s；短后台 → 正常从 0 播放）。
  - 已 `enterEmitted` 或页面已切换：不受影响。后台期间不执行 `onIntroSeal`、不触发 enter、`audioService` 现有 `onHide` 清理 SFX/暂停 BGM。
  - 说明：入场为纯视觉层；恢复时的 fast-forward/重置不改变 `pendingMatchSeed`、对局配置、AI 或首轮资源；备战倒计时仍只在交接（`startMatchSession`）时启动（fast-forward = 恢复时刻；重置 = 新时间轴交接时刻），不违反 §6 计时公平。

---

## 5. 交互、状态与数据流

### 5.1 匹配页状态机（`src/view/pages/match.ts`）

现有流程不变：`matching` → 等待 AI 延迟（800–1500ms）→ `success`（`readyAt` 建立）→ 自动/点击 → `emitEnterBattle` → runtime 创建对局并 `replacePage(prep)`；`failed`/取消路径不变。

调整点：

- `autoEnterDeadline = readyAt + (reduced ? MATCH_AUTO_ENTER_REDUCED_MS : MATCH_AUTO_ENTER_MS)`（正常 1760 / reduced 540）。
  - `MatchViewModel` 新增：
  - `introElapsedMs = clamp(lastNow − readyAt, 0, totalMs)`（正常 2000 / reduced 600）
  - `introRevealProgress = clamp(elapsed / (reduced ? 120 : 200), 0, 1)`
  - 保留 `matchIntroProgress`：`clamp(elapsed / autoEnterMs, 0, 1)`，兼容现有状态/测试字段。
  - `MatchPageOptions` 新增可选 `onIntroSeal?: () => void`；页面在 `tick`/`update` 中记录 `sealEmitted`，首次满足 `elapsed ≥ (reduced ? 160 : 420)` 且 `!enterEmitted` 时调用一次；跳过发生在触发点前时不调用；`reduced` 用 160ms。
- `drawMatch` 的 `success` 分支：
  1. `reveal < 1` 时先绘制匹配中界面（保留现有底层绘制），保证匹配 → 入场层淡入；
  2. 调新 `drawMatchIntro(context, theme, layout, members, timeline)`（纸墨版本），按 §4 绘制层叠；
  3. 交接 `"none"` 后旧匹配页不再渲染；若以 `elapsed > 1760` 重绘（测试/异常）时间轴 clamp 到终态（纸面 + 终点地图，无叠加层）。
- 生命周期（新增，详见 §5.5）：
  - `onPause()`：记录 `pausedAt = now()`；不推进入场；不触发任何事件；
  - `onResume()`：按 §4.4 后台恢复规则处理（success：按 `actualElapsed` 判定 fast-forward 终态或重置；matching：标记 `resumedWhileMatching`，在 success 建立时套用同一规则）；
  - 已进入 `enterEmitted`/交接后：钩子空操作。
- 输入：
  - `success` 任意 `tap` → `emitEnterBattle("tap", now())`（现有）；
  - `handleBack` 在 success 继续吞掉（现有）；**仅拦截游戏内返回事件**（平台映射 `tt.onKeyDown`）；平台胶囊的关闭/退出由抖音容器直接处理，不属于游戏可拦截范围，也不设计对抗逻辑；
  - 其余输入（start/move/end）不影响入场。
- 对局开始与状态：
  - `emitEnterBattle` 仅一次（`enterEmitted`）；
  - 自动触发严格在 `now >= autoEnterDeadline` 的第一帧 tick（现有 `tick` 语义），不受帧率影响；
  - 跳过与自动路径同一事件/同一 `source` 语义（`tap` / `auto`）；
  - `onIntroSeal` 与 `emitEnterBattle` 独立：触发后即使玩家稍后跳过也不重播；若跳过先发生且尚未到触发点，则不播；
  - 预算/日志字段：`sealSoundPlayed`（跨重置保留，避免重播）、`resumedWhileMatching`、`fastForwardPending`（内部状态，不进入存档/回放）。

### 5.5 后台/前台状态机（新增）

| 当前状态 | 事件 | 动作 |
|---|---|---|
| matching | `onPause` | 记录 `pausedAt`；无入场可暂停 |
| matching | `onResume` | 设 `resumedWhileMatching=true`；匹配计时按真实时间继续 |
| matching→success（含 `resumedWhileMatching`） | `tick` 首次检测到 success | 正常建立 `readyAt = startedAt + matchDelayMs`；若实际已 ≥恢复阈值（1500/300）→ 直接终态交接（同 fast-forward，不播入场/音效）；否则 `readyAt = now` 重置并从 0 播放 |
| success（未 enter） | `onPause` | 记录 `pausedAt`；冻结渲染；`sealSoundPlayed` 保留 |
| success（未 enter） | `onResume` | `actual = now − readyAt`：`≥ 1500/300` → 终态 + 下一帧 auto enter；`< 阈值` → 重置 `readyAt=now` / `autoEnterDeadline` / intro 进度；若 `sealSoundPlayed` 为 false 则新时间轴 420/160 播一次，已 true 则不再播 |
| success（已 `enterEmitted`）或已交接 | `onPause/onResume` | 匹配页已不在栈顶/已离开，钩子空操作 |
| reduced_effects | 同上 | 阈值 300ms；重置后 0–160ms 淡入、160ms 印章音（若未播）；无位移/缩放 |

测试（见 §9.1）：`emitHide` +10s + `emitShow`（success→fast-forward，无入场/无印章音/恢复即交接/备战计时起点=恢复时刻）；`emitHide` +500ms + `emitShow`（重置并重播，自动进入=恢复+1760，印章音按是否已播去重）；`emitHide` 于 matching 超过 AI 延迟后 `emitShow`（success 触发时按阈值走 fast-forward 或重置）；隐藏期间无 seal/enter 事件、无音效；seed/资源一致。

### 5.6 音频预加载与实例复用（新增，已确认）

现状：`playSfx` 每次新建 `InnerAudioContext` 并立即 `play`；官方《音频》指南要求复用实例、及时销毁、可用 `onCanplay` 预加载（Android 同时最多 10 个音频实例）。

设计（仅扩展 `AudioService` 与 runtime 调用，不改音频资产/资源清单/其它 SFX 行为）：

- `AudioService` 新增：
  - `preloadSfx(eventName): void`：若该事件已有缓存 handle 则忽略；尊重 `settings.sfx`/`muted`/`hidden`/`disposed`（禁用/静音/后台/销毁时不创建）；调用 `platform.audio.createAudio({ src, loop:false, autoplay:false, volume: sfxVolume/100 })`，缓存单实例（`Map<string, PlatformAudioHandle>`，每事件 1 个），**不调用 `play`**；创建失败走现有 `degrade`。
  - `releaseSfx(eventName)`：销毁并移除缓存/活动实例中该事件的 handle（用于离开对局/取消匹配）；`onHide`、`setSettings({sfx:false})`、`degrade`、`dispose` 清空全部预加载缓存并销毁。
  - `playSfx(eventName)`：先 `pruneExpiredSfx(at)`；若存在该事件预加载缓存 → 从缓存取出 handle，直接 `play()`，成功则列入 `activeSfx`（到期/下一次 prune 时 `stop+destroy`，不重复 create）；`play()` 失败 → 销毁并走现有降级/返回 `platform_failure`；无缓存 → 保持现有 `createAudio+play` 回退路径（测试/未预热场景兼容）。
  - 缓存上限：每事件 1 个；本单仅预热 `battle_start`（清单 `maxInstances=1`）。
  - 防泄漏：`activeSfx` 到期回收（复用现有 prune）；预加载未消费 handle 在 hide/关闭 SFX/降级/`releaseSfx`/dispose 全部 destroy；`getState()` 可暴露 `preloadedSfx`（仅测试/调试，不进入存档）。
- `runtime` 调用点：
  - `launchMatch()`（创建匹配页、进入 matching；此时 `audioService.unlock()` 已由用户触摸触发）→ `audioService.preloadSfx("battle_start")`；
  - `onPhaseChange(phase="success")` 或匹配页 success 开始时，若缓存缺失（例如中途被 hide 清理）→ 再 `preloadSfx("battle_start")`（给 t=420ms 留出预热时间）；
  - `onCancelMatch` / 匹配失败返回 / `returnHome()` / `clearMatchSession()` → `audioService.releaseSfx("battle_start")`；`dispose()` 由服务兜底；
  - `onIntroSeal` → `playSfx("battle_start")`（正常 t=420ms / reduced t=160ms；提前跳过不触发；不新增音效）。
- 测试：matching 预加载只 create 1 次且不 play；420ms 播时只 play 1 次且 create 总数仍为 1；播完/超时 destroy；hide 清空缓存且 onShow 不恢复旧 handle；下一局重新预加载；sfx off/降级/dispose/取消匹配均销毁且无残留；无预加载时 playSfx 回退仍可用；`activeSfx`/缓存不增长；`battle_start` 资源与清单字节不变。

### 5.2 runtime / 页面交接（`src/game/runtime.ts`、`prep-actions.ts`、`prep.ts`）

- `onPhaseChange`：**不再**在 success 事件播 SFX；改为创建匹配页时传入 `onIntroSeal: () => sfx("battle_start")`（仅一次，t=420ms / reduced 160ms；跳过在触发前不播；不播其他新增音效）。
- 音频预加载/释放（§5.6）：`launchMatch()` 进入 matching 时 `audioService.preloadSfx("battle_start")`；匹配页 success 建立时若缓存缺失再补一次预加载；`onCancelMatch`/匹配失败返回/`returnHome()`/`clearMatchSession()` 调用 `releaseSfx("battle_start")`；不改音频资产与资源清单。
- `onEnterBattle`（auto/tap）→ `startMatchSession` → `showPrepForCurrentRound(true)` → `app.replacePage(prepPage, "none")`：不使用 AppShell 交叉淡入、旧页不重绘；备战 `onEnter` 记录 `handoffStartedAt`（与抽屉起点同刻），首帧先绘制纸面+同镜头地图，非地图层按 §4.2 在 240ms（reduced 60ms）内 α 淡入；抽屉 420ms 自同刻滑入（reduced 直接到位，无位移）。`introHandoff` 首轮相机保持逻辑不变。
- `prep-actions` / `prep.ts` 交接渲染：
  - 新增导出 `drawPrepMapBackdrop`，入场与备战共用；
  - `drawPrep`/`prep-actions` 在 `introHandoff` 且处于交接窗口时，用 `handoffFade`（0→1，240ms / reduced 60ms）控制**非地图层**：队伍条/常驻 HUD 与抽屉；`reduced_effects` 下抽屉位置直接到位但仍按同一 60ms alpha 淡入（无 translate/scale 动画）；地图层不参与淡入（始终 α1，与入场终帧一致）；
  - 交接窗口内不重绘地图以外的旧层；`teamBars` 在 `handoffFade=0` 时跳过绘制以进一步省调用（可选，计入预算）。
- 不改 `pendingMatchSeed`、`startMatchSession`、`ensureAiTurnForRound`、`showRevealForRound`、回合间 `showPrepForCurrentRound(false)`（保持 240ms + 420ms，无入场）。
- `PREP_DRAWER_MS=420` 不变。

### 5.3 数据与文案清单

| 类型 | 内容 | 备注 |
|---|---|---|
| 新增文案 | 无 | 不新增任何文本/提示/弹窗 |
| 复用文案 | 「对手」「我方」「对局开始」「点击跳过」、成员 `glyph` / `name` | 既有常量保持 |
| 新增字段 | `MatchViewModel.introElapsedMs`（内部）；`MatchIntroTimeline`（内部）；`MatchPageOptions.onIntroSeal`（内部回调）；`PrepRenderOptions` 交接淡入内部状态 | 不进入存档/回放/网络协议 |
| 音效 | `battle_start`（t=420ms 一次；reduced t=160ms；跳过早于触发点不播） | 复用现有资源，无资源清单变化 |

### 5.4 交接同底图接续时序（正常 1760–2000 / reduced 540–600）

| 时刻 | 旧匹配页 | 新备战页 | 画面 |
|---|---|---|---|
| 1740–1760 | 纸面 + 终点相机地图（无叠加） | — | 与备战首帧地图同像素 |
| 1760（切换） | 不再渲染 | 首帧：纸面 + 同镜头地图；`handoffFade=0`（非地图层不显示/α0）；抽屉 progress=0（屏外） | 像素级无跳变；地图仅绘制 1 次（来自备战页） |
| 1760–2000 | — | 每帧：地图 + 非地图层 α=`easeOutCubic(elapsed/240)`；抽屉位移按 420ms 进度（同时开始） | 纸卡让位给抽屉；地图保持静止/同镜头 |
| 2000–2180 | — | 非地图 α=1；抽屉继续滑入至 2180 | 备战完全接管 |
| reduced 540–600 | 不再渲染 | 首帧纸面+地图（非地图 α0）；抽屉位置直达最终但纳入 α0→1（60ms，无位移） | 纯淡入、无位移/缩放；600ms 完成 |

---

## 6. 计时、公平与确定性

- **入场期 0–1760ms（reduced 0–540ms）**：不创建 C-09 对局（`session.active=false`）、不启动备战倒计时、不执行 AI 回合、不修改任何资源/阵容/科技/统计；`pendingMatchSeed` 已在 success 事件固定。
- **交接期 1760ms 起（reduced 540ms）**：`startMatchSession(now)` 立即执行，备战倒计时从该时刻开始；240ms（reduced 60ms）非地图层淡入与剩余抽屉动画为纯视觉层，不暂停倒计时；备战输入自交接起立即可用（与当前行为一致）。
- **跳过**：t 时刻点击 → 交接 t → 总耗时 t+240ms（reduced t+60ms）；种子/开局状态/首回合资源与自动进入完全一致；`matchSeed` 不因入场时长变化。
- **后台/前台恢复**（§4.4/§5.5）：入场期间切后台未创建对局、未启动备战计时；回到前台若已过退场阈值则直接终态交接（备战计时从恢复时刻起算），否则重置入场动画（备战计时仍在新交接时刻起算）；`pendingMatchSeed`、对局配置、AI 与回放确定性不受影响；「入场期不耗备战计时」仍成立。
- **回放/确定性**：入场不进入对局数据/回放摘要；`match_seed`、`config_version`、per-round orders、opening snapshot 不变；现有 golden replay/随机流断言不受影响。
- **首轮之后**：仅首轮匹配成功播放入场；锁定公开 → 战斗 → 备战的回合间过渡、镜头继承、抽屉时长保持现状；13s 战斗、30s 备战、AI 与显示 LOD 均不变。

---

## 7. 无障碍与性能

- **`reduced_effects`**：按 §4.3 执行 600ms；无 translate/scale/推镜；状态即时生效；切换设置后下一次入场立即生效（入场读取 `theme.preferences.reducedMotion`）。
- **`large_text`**：字号/高度由 token 驱动重排（卡高 140、印章高自适应、名称自适配）；覆盖 750×1334 / 400×890 / 360×800 / 390×844；无裁切/重叠/越界。
- **`high_contrast`**：全部 token 覆盖；对手/我方同时以文字 + 色条标识；`stroke.l2` 加粗不压内容。
- **触控/输入**：整屏点击跳过（≥88px 要求天然满足）；不新增小热区、不新增可聚焦控件；返回键语义不变；无阻塞提示/弹窗。
- **降级**：`translate`/`scale` 缺失自动降级；`clip` 行为复用现有备战绘制；不新增平台 API。

### 7.1 绘制指令预算与可观测指标（v1.1 新增）

**基线（实测，见 §2.1.1）**：地图 600 格 × 11 = 6,600 方法调用/帧；旧入场单帧 6,827；备战整页 8,334 方法调用 + 1,128 属性写入（2 clip）；旧交接帧 ≈15,161。由于地图是主体，总预算 ≤80/120 不在本单范围；采用**分项预算（方案 I）**作为回归门禁：

| 对象/帧 | 方法调用上限 | 属性写入上限 | clip 上限 | drawImage | 备注 |
|---|---:|---:|---:|---:|---|
| 地图底图 `drawPrepMapBackdrop`（600 格） | **≤ 6,650** | ≤ 650 | **1** | 0 | 实测 6,614；不得高于当前备战基线；格分布 plain 440/mountain 120/wall 36/gate 4 |
| 入场新增非地图元素（纸面底、2 纸卡、字牌/姓名、朱印、墨晕、跳过文字） | **≤ 180** | ≤ 220 | **0** | 0 | 需用低层 `fillRect`/`strokeRect`/`fillText` 实现；若沿用 `fillRoundedRect`/`fillCircle` 辅助，单卡≈45、朱印≈45、6 字牌+姓名≈150，会 >300 而不达标 |
| 入场整帧（地图 + 非地图，正常） | **≤ 6,800** | ≤ 870 | ≤ 1 | 0 | 约等于基线 6,827 以内；比旧版不增反降 |
| 交接帧（1760–2000，备战单页，同底图接续，无旧页） | **≤ 8,600** | ≤ 1,200 | ≤ 2 | 0 | 旧方案 ≈15,161；同底图接续后 ≈8,334（与常态备战同量级） |
| reduced 入场帧 / 交接帧 | 同上（无额外分支） | 同上 | ≤1 / ≤2 | 0 | reduced 不调用 translate/scale |

**墨晕约束**：只允许 1 次无裁剪 `fillRect(mapViewport)` + `fillStyle/globalAlpha` 赋值（≤4 属性写入），clip 增量必须为 **0**（测试同时渲染有/无墨晕两帧，断言 clip 数相等）。

**可观测指标（`drawPrepMapBackdrop` 分段与帧计数）**：

- 导出纯数据（或纯函数）`PREP_MAP_BACKDROP_PROFILE`：`cells=600`、`cellsByTerrain={plain:440,mountain:120,wall:36,gate:4}`、`hexPathCallsPerCell=11`、`expectedHexCalls=6600`、`fieldFrameCalls=3`、`fieldBorderCalls=6`、`clipPasses=1`、`expectedMethodCalls≈6614`、`tokensDrawn=false`、`drawImage=false`。
- 测试/证据用记录型 Context 输出每帧 JSON：`{ phase, methodCalls, propertyWrites, clipCalls, fillRectCalls, drawImageCalls, mapBackdrop: { cells, clipPasses, methodCalls }, budget: { key, limit, pass } }`，写入 `evidence/f08/intro/render-summary.json`；超出预算即测试失败。
- 生产环境不打每帧日志；可保留仅测试/dev 使用的统计入口，不进入常规渲染路径。
- 若评审日后要求「总指令 ≤80/120」，需另立地图离屏缓存/批处理专项（新增可选 `drawImage`、缓存 DPI/内存评估、备战页共同改造与真机验证），不属于本单。

**性能结论**：同底图接续后，入场正常帧≤6,800（不高于旧入场 6,827），交接帧≈8,334（不高于常态备战 8,334，较旧交接 15,161 降低约 45%）；无离屏 Canvas、无模糊/粒子、无新图集/音频。低端机实际帧率仍以真机验证为准（§9.2/§10）；真机纯地图帧 >8ms 即停止并上报触发离屏缓存专项。

---

## 8. 实施蓝图（最终确认后执行）

> 当前工作区存在其他任务未提交改动；实施时仅触碰本设计相关文件，不覆盖、不夹带其他改动；设计文档保存在 `evidence/f08/`。

### 8.1 文件级改动清单

1. **`src/view/pages/match-intro.ts`**
   - 常量：按 §4.1 定义/导出新常量；保留 `MATCH_INTRO_TITLE=对局开始`、`MATCH_INTRO_AI_LABEL=对手`、`MATCH_INTRO_PLAYER_LABEL=我方`、`MATCH_INTRO_SKIP_LABEL=点击跳过`；移除旧深墨绘制与过时常量。
   - `computeMatchIntroLayout(theme, safeArea)`：用 `computePrepLayoutForScene`（空默认场景）取得 `prepLayout/mapViewportRect`；输出 `mapViewportRect / washRect / opponentCardRect / playerCardRect / sealRect / skipAnchor / panelHeight / largeText` 等（纯函数）。
   - `computeMatchIntroCamera(layout, elapsedMs, reducedMotion)`：按 §4.2/§4.3 返回 `{ zoom, panX, panY }`；normal 200–1760 smoothstep 到 `computePrepEntryFocusCamera(prepLayout)`；reduced 直接终点。
   - `resolveMatchIntroTimeline(elapsedMs, reducedMotion)`：返回 `{ clampedElapsed, totalMs, handoffStartMs, revealProgress, camera, opponentProgress, playerProgress, sealProgress, outProgress, washAlpha, skipAlpha, handoff }`（时间驱动、可单测）。
   - `drawMatchIntro(context, theme, layout, members, timeline)`：按 §3 绘制层叠（纸面 → `drawPrepMapBackdrop` → **无 clip** 墨晕 `fillRect(mapViewport)` → 对手卡 → 我方卡 → 朱印 → 跳过提示）。
   - 导出 `PREP_MAP_BACKDROP_PROFILE`（或由 prep.ts 导出并在此引用）与预算常量，供测试/证据统计。
2. **`src/view/pages/match.ts`**
   - `MatchViewModel` 增加 `introElapsedMs`；`buildViewModel` 计算；`drawMatch` success 分支按 §5.1 调用新绘制与底层匹配中界面；输入/自动/跳过/返回逻辑保持。
   - `MatchPageOptions` 增加 `onIntroSeal?: () => void`；`tick` 中首次达到 `elapsed ≥ (reduced ? 160 : 420)` 且未 `enterEmitted` 时调用一次；跳过早于触发点不调用。
   - 新增 `onPause()` / `onResume()`（§4.4/§5.5）：`pausedAt`、`resumedWhileMatching`、`fastForwardPending`、`sealSoundPlayed` 状态；`onResume` 按 `actualElapsed` 走 fast-forward 终态交接或重置入场；matching→success 时套用同一规则；不重发 phase 事件、不改 `pendingMatchSeed`；已 enter 后空操作。
3. **`src/core/matchmaking/index.ts`**
   - `MATCH_AUTO_ENTER_MS = 1760`（可引用 match-intro 常量保持单一来源，避免循环依赖时在 core 定义并导出）；`match.ts` 使用新 reduced 常量 540/600/120/160 与恢复阈值常量（1500/300）；移除/替换旧 `MATCH_INTRO_REDUCED_DURATION_MS=500`、`MATCH_INTRO_REVEAL_MS=260`、未引用 `MATCH_INTRO_DURATION_MS=1200`。
4. **`src/view/pages/prep.ts`**
   - 从 `drawPrepBattlefield` 抽出并导出 `drawPrepMapBackdrop(context, theme, prepLayout, camera)`（仅地图/外框/1 次裁剪；不含 token/屯田/UI；备战原绘制改为调用它，确保输出无变化）；导出 `PREP_MAP_BACKDROP_PROFILE` 供预算测试/证据使用。
   - 新增 `PREP_HANDOFF_FADE_MS = 240`、`PREP_HANDOFF_FADE_REDUCED_MS = 60`；`drawPrep` 支持交接非地图层 α（`handoffFade`，缺省 1；=0 时跳过 team bars 与抽屉绘制以省调用）；地图底图不受 `handoffFade` 影响（始终 α1）。
   - `computePrepEntryFocusCamera`、`computePrepDefaultMapCamera`、`PREP_DRAWER_MS=420` 保持；清理未引用 `PREP_INTRO_HANDOFF_MS=480` 或替换为统一交接常量（注明无行为）。
5. **`src/view/pages/prep-actions.ts`**
   - 保持 `introHandoff` 首轮相机逻辑；`onEnter()` 记录 `drawerStartedAt` 与 `handoffStartedAt`（交接同刻）；渲染时计算 `handoffFade = reduced ? clamp(elapsed/60,0,1) : clamp(elapsed/240,0,1)`；把 `handoffFade` 透传 `drawPrep`（非地图层统一 α；不改变地图相机与底图）。
   - 确认首帧（`handoffFade=0`）画面 = 入场终帧（纸面+终点地图），不显示队伍条/抽屉/HUD；`handoffFade=1` 后与现有备战渲染完全一致；测试覆盖。
6. **`src/game/runtime.ts`**
   - 匹配页创建时传 `onIntroSeal: () => sfx("battle_start")`（替代原计划在 `onPhaseChange` success 时播）；`launchMatch()` 预加载 `preloadSfx("battle_start")`；success 建立时若缓存缺失补预加载；`onCancelMatch`/失败返回/`returnHome()`/`clearMatchSession()` 调 `releaseSfx("battle_start")`；保持 `showPrepForCurrentRound(true)`；首轮交接改用 `app.replacePage(prepPage, "none")`；其余路由/资源逻辑不动。
7. **`src/assets/audio.ts`（新增，已确认）**
   - 新增 `preloadSfx(eventName)` / `releaseSfx(eventName)`；`playSfx` 优先消费单事件预加载缓存后转 `activeSfx`（到期/下次 prune 销毁）；无缓存回退现有 `createAudio+play`；`onHide`/`setSettings({sfx:false})`/`degrade`/`dispose`/`releaseSfx` 销毁并清空预加载缓存；不改资源/清单/其它 SFX 行为。`AudioService` 接口/状态扩展 `preloadedSfx`（测试/调试可见）。
8. **`src/view/ui/safe-area.ts`**
   - **无需改代码**：已实现 `topStart = max(rawTop, capsule.bottom+8)`（有胶囊）/回退；仅补充注释可选（不加行为）；补 `tests/fullscreen-cases.mjs` 无 safeArea+有胶囊、无胶囊+有 safeArea 两组回退断言。
9. **`src/platform/*`**
   - **无需改动**；不新增平台 API（不做离屏缓存/drawImage）。
10. **测试与证据**
   - 新增/扩展单测（建议 `tests/match-intro.test.mjs` + 更新 `tests/matchmaking.test.mjs`、`tests/motion.test.mjs`、`tests/flow-e2e.test.mjs`、`tests/prep.*`、`tests/fullscreen-cases.mjs`、`tests/resources.test.mjs`、`tests/settings.test.mjs` 等，详见 §9）；覆盖后台恢复、音频预加载/释放、胶囊/安全区回退、指令预算。
   - 新增 `scripts/render-match-intro-evidence.mjs`，输出 `evidence/f08/intro/` 帧 SVG/JSON（正常 0/200/460/540/640/1200/1600/1740/1760/1880/2000；reduced 0/120/160/540/600），含每帧方法调用/属性写入/clip/drawImage 与预算判定（`budget.pass`）；更新 `evidence/f08/verification.md` 增补章节（保留历史记录）；真机数据按 §9.2 写入 `evidence/f08/intro/device-profile.json`（含高性能开关状态/地图纯帧耗时/帧率/主包字节）。

### 8.2 明确不改动

- `src/core/*` 玩法逻辑（匹配、战斗、备战、AI、科技、经济、养成、回放、随机、存档）。
- 配置表/数据表/`config_version`/存档 schema/资源清单/音频与美术资产。
- `reduced_effects`、`large_text`、`high_contrast` 的存储与设置页语义。
- `AppShell` 其他页面/弹层过渡与按钮反馈；`motion.ts` 其他曲线。
- 回合间 `showPrepForCurrentRound(false)` 的过渡（仍 AppShell 240ms 淡入 + 420ms 抽屉）、镜头继承与抽屉时序；13s 战斗、30s 备战、AI 与 LOD。
- 安全区/胶囊已有算法（只补测试与文档）；平台层不新增 `drawImage`/离屏缓存。
- 不提交其他任务未提交改动；仅提交本设计相关文件与测试/证据（提交前核对 `git status`/`git diff`）。

---

## 9. 测试与验收

### 9.1 自动化测试矩阵

| 类别 | 断言要点 |
|---|---|
| 时间轴纯函数 | 正常：reveal（0/100/200）、对手卡（200/330/460）、我方卡（280/410/540）、墨晕（200/350/500/1500/1740）、印章（420/530/640/1500/1680）、退场（1500/1740/1760）、交接（1760/1880/2000）数值与 clamp；reduced：总 600、触发 540、静态终点、无位移/缩放进度 |
| 相机 | 200ms 前精确 `{1,0,0}`；200→1760 单调且终点与 `computePrepEntryFocusCamera(prepLayout)` 深度相等；交接 `"none"` 后旧页不重绘（若单测重绘则保持终点且无叠加层）；备战首帧相机 = 入场终态相机；reduced 首帧即终点 |
| 地图同源对齐 | 入场终点帧地图绘制区域/裁剪/色块/相机参数与 `drawPrepMapBackdrop(prepLayout, 终点相机)` 一致；`mapViewportRect` 与备战地图视口几何相等 |
| 绘制指令预算 | 用记录型 Context 断言 §7.1 分项预算：`drawPrepMapBackdrop` ≤6,650 调用/≤650 属性/1 clip/0 drawImage；入场非地图新增 ≤180 调用/≤220 属性/0 clip；入场整帧 ≤6,800/≤870/≤1 clip；交接帧（仅备战单页）≤8,600/≤1,200/≤2 clip；有/无墨晕 clip 计数相等；`PREP_MAP_BACKDROP_PROFILE` 与实测一致（600 格/地形分布/11 调用每格） |
| 交接同底图接续 | 1760ms 起旧匹配页不再渲染（旧页 render 调用数为 0）；备战首帧 `handoffFade=0` 仅绘纸面+终点地图（与入场终帧 ops 对齐）；1760–2000 地图每帧只绘 1 次（非 2 次）；2000ms 非地图层 α=1、抽屉 2180ms 完成；reduced 540–600 仅 60ms α 淡入且无 translate/scale |
| 绘制层 | 纸面 `#F3E4BD` 存在；无整屏不透明 `bg/overlay`；墨晕仅视口且 α≤0.18、无 clip；卡片/印章/跳过文案存在；禁止文案（人机/第 1 回合 等）不出现；无新增资源引用 |
| 版式/无障碍 | 750×1334、400×890、390×844、360×800；多组 safeTop/bottom；`large_text`、`high_contrast`；成员 1/2/3；长名字自适配；所有元素在 `logicalHeight` 内、不进入安全区、不重叠、不裁切；**390×844 与 360×800 胶囊场景断言对手卡顶边 ≥ capsule.bottom+8 且不与胶囊矩形相交** |
| 输入/状态 | success 任意 tap → `emitEnterBattle("tap")` 仅一次；back 仅吞游戏内返回事件（平台胶囊关闭不在拦截范围）；auto 在 1760（reduced 540）仅触发一次；1760 前 `session.active=false`；1760 起 active 且备战计时起点=1760；重复点击保护；`replacePage(..., "none")` 后 AppShell 无淡入过渡双页渲染 |
| 后台/前台恢复 | success：`emitHide` +10s + `emitShow` → 直接终态交接（无入场重播、无 `battle_start` 补播、恢复即 auto enter、备战计时起点=恢复时刻、seed 不变）；`emitHide` +500ms（elapsed 仍 <1500）+ `emitShow` → `introElapsedMs` 归 0 重播、自动进入=恢复+1760、印章音若此前未播则在恢复+420 播一次、已播不重播；reduced 阈值 300ms 同理；matching 跨后台恢复：success 建立时按阈值走 fast-forward 或重置（若后台期间已成功且超阈值 → 直接终态）；隐藏期间无 seal/enter/音效事件；`onPause/onResume` 已 enter 后为空操作 |
| 音频预加载/复用 | `launchMatch` 预加载 `battle_start`：create 1 次且不 play；t=420ms 播放仅 play 1 次（create 总数不变）；播完/到期 destroy；hide/sfx 关闭/降级/dispose/取消匹配均释放缓存与实例且无残留；下一局重新预加载；success 建立时缓存缺失会补预加载；无预加载时 `playSfx` 回退现有路径仍可用；`battle_start` 资源文件/字节不变 |
| E2E/确定性 | 首轮 auto 与 tap 跳过：种子/结果/首回合资源一致；整局流程回归通过；golden replay 摘要不变；首轮 `introHandoff` 保持 200% 出兵口；round≥2 无入场，仍 240ms+420ms |
| 音效 | 正常 t=420ms 触发 `onIntroSeal` 一次 → `battle_start` 仅一次；`reduced` t=160ms；在触发点前点击跳过不触发；触发后跳过不重播；`onPhaseChange(success)` 不再播；`package:check` 资源文件数/字节无新增 |
| 真机/工具链 | 见 §9.2：Android 中端机普通模式 Profiles + 帧率记录 + 主包字节 + 地图纯帧基线；iOS 走查/线上监控补充；高性能/高性能+ 已确认不在本单范围 |
| 证据 | 本地 stub Canvas（记录绘制指令 + 指令/属性/clip/drawImage 预算判定）+ 注入时钟；输出关键帧 SVG 与 `render-summary.json`（含 `budget` 字段）；真机/开发者工具结果如实记录并标注未验证 |

### 9.2 真机与工具链验收方案（抖音，依据官方文档核对 2026-12-23）

| 项 | 方案/记录 | 通过标准（已确认 §11） |
|---|---|---|
| Android 设备 | 至少 1 台中端机（骁龙 7 系或同级；记录型号/SoC/系统/抖音版本/基础库/IDE 版本）；**普通模式**（关闭高性能/高性能+）真机调试，先配置测试管理设备权限 | 完整跑通 |
| 操作 | 自动匹配→入场 2000ms→首轮备战 ≥3 次；另测点击跳过 1 次、`reduced_effects` 1 次、切后台 ≥10s 恢复 1 次、切后台 500ms 恢复 1 次；录屏 + IDE 真机调试 **Profiles** 面板（需抖音 Android ≥24.4.0）录制 CPU/内存 | 全部完成并留存记录 |
| 交接 240ms 帧率 | 从录屏/性能工具采样 240ms 窗口逐帧间隔，计算最低 FPS 与 >50ms 卡顿帧数 | **最低 FPS ≥30**（官方：<30 明显卡顿）、**>50ms 卡顿帧 ≤1**；整段参考 Android 中端机 FPS 均值 ≥56（平台评测标准） |
| 指令/CPU 观测 | **Profiles 不直接输出 JS→native 调用数**：用测试 recorder 的每帧指令统计（§9.1）+ 真机 dev 开关下的帧计数/帧耗时日志（仅调试构建）与 Profiles CPU Profile/内存配合归因 | 符合 §7.1 分项预算；Profiles 无异常长任务/内存增长 |
| **地图纯帧基线（新增门禁）** | dev 开关仅渲染纸面+`drawPrepMapBackdrop`（或隔离 Prep 地图阶段），记录单帧耗时（`performance.now()` 包裹 + 录屏帧间隔）与 Profiles CPU；写入 `evidence/f08/intro/device-profile.json` | **单帧地图耗时 >8ms → 立即停止并上报**，触发「地图离屏缓存专项」评估（本单不实施缓存）；未超则按分项预算收口 |
| 主包字节 | 记录 `npm run package:check` 的 `firstPackageBytes`/总字节（当前门禁：首包 ≤4MB、总包 ≤20MB、code ≤1.5MB、config ≤0.2MB、image ≤1.5MB、audio ≤1MB）与开发者工具上传页实际主包字节；`assets:check` 资源数不变（当前 49） | 不超过现有门禁；无新增资源文件 |
| 胶囊/安全区 | 真机日志 `[CZDJS] systemInfo ... capsule=...`；截图核对对手卡与胶囊无重叠（Android 400×890 等；390×844/360×800 由几何测试覆盖） | 对手卡顶边 ≥ capsule.bottom+8 |
| iOS | 开发者工具模拟器 + 真机预览走查观感/安全区/胶囊并截图；**不依赖 Profiles**（iOS 真机调试暂不支持 Profiles）；线上「运行性能」FPS/卡顿率/Drawcall 作为发布后补充数据 | **仅走查，不设量化门槛**；观感/布局通过；线上指标发布后跟踪 |
| 高性能/高性能+ | 官方：真机调试不支持高性能/高性能+（需先关闭）；iOS 高版本另有高性能调试能力但面板不含 Profiles | **明确不在本单验收范围**；如需覆盖另立真机专项 |

**真机 SOP（必须遵守，避免误发关闭开关的包）**

1. 真机调试前：检查并记录 `platform/douyin/game.json`（保留快照）；确认**未启用**高性能/高性能+（当前仅 `deviceOrientation: portrait`）；若临时开启过必须先关闭再发起真机调试/Profiles。
2. 调试完成、上传/发布前：核对 `game.json` 已恢复为正式配置（高性能开关按正式发布要求）；重新执行 `npm run build:douyin` + `npm run package:check`，确认上传包与 `dist/douyin` 摘要一致；验收记录写明「调试时高性能开关：关闭；上传前正式配置：已核对」。
3. 记录设备/版本/Profiles 截图/录屏/地图基线数据；iOS 附模拟器与真机截图。

工具限制依据（官方文档）：
- 《真机调试》：Android 23.8.0+ 支持真机调试；**Profiles 面板需抖音 Android ≥24.4.0**；**iOS 真机调试暂不支持 Profiles**；**高性能/高性能+ 不支持真机调试**（调试前关闭，上传前再打开）。
- 《iOS高性能、高性能+真机调试》：IDE≥4.4.6、抖音≥36.1.0、基础库≥3.88.0.0、iOS≥16.4 支持调试，面板仅 Console/Sources/Network/Storage。
- 《运行性能》：线上提供 FPS、卡顿率、Drawcall/三角形/顶点数、FPS 分布、内存、CPU/GPU。
- 《性能测试工具》：IDE 4.2.5+、普通小游戏抖音 30.1.0+（建议 32.8.0+），报告含平均帧率、最大卡顿率等。
- 《小游戏性能评测标准》（2026-06-01）：Android 中端机 FPS 均值 优秀 60 / 建议 60 / 达标 56，卡顿率 1.7% / 2.5% / 3.9%。
- 《普通小游戏运行时优化建议》：平台限帧 60；FPS<30 玩家明显感到卡顿。
- 链接：真机调试 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/game-debug/real-machine-adjust`；iOS 高性能调试 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/game-debug/ios-debug-performance`；运行性能 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/operation1/about-data/performance-analysis/monitor`；性能测试工具 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/performance-optimization-both/performance-optimization/performance-testing-tools`；性能评测标准 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/performance-optimization-both/performance-optimization/game-performance-standard`；运行时优化建议 `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/performance-optimization-both/performance-optimization/runtime-performance/game-runtime-optimization`；`tt.getMenuButtonLayout` `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/interface/menu/tt-get-menu-button-layout`；`tt.getSystemInfoSync` `https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/system-information/tt-get-system-info-sync`（核对日期 2026-12-23）。

### 9.3 验收清单

- [ ] 匹配成功 → 入场 → 备战：无整屏闪白/闪黑/色块；三拍可辨（对手卡落位 → 我方卡相向合拢 → 朱印落定），无新增文案/弹窗。
- [ ] 自动总时长 2000ms；任意点击立即交接；跳过/不跳过最终状态、种子、首回合资源一致；返回键被吞。
- [ ] 0–1760ms 不建局、不耗备战计时、不跑 AI；交接起计时并接受操作；round≥2 不播入场。
- [ ] 地图 100%→200% 慢推终点与首轮备战首帧同图同镜（无跳位）；交接采用同底图接续（旧页不重绘、地图单次绘制）；非地图层 240ms 淡入、抽屉 420ms 与交接同时开始。
- [ ] 绘制分项预算通过：地图底图 ≤6,650 调用/1 clip；非地图新增 ≤180 调用/0 clip；入场整帧 ≤6,800；交接帧 ≤8,600；墨晕无 clip。
- [ ] 胶囊安全：390×844、360×800 对手卡顶边 ≥ `capsule.bottom+8` 且不与胶囊重叠；`large_text`/`high_contrast` 无裁切/重叠。
- [ ] `reduced_effects` 600ms：540ms 交接同底图 + 60ms 非地图层纯淡入；全程无位移/缩放/推镜。
- [ ] 音效：正常 t=420ms / reduced t=160ms 触发一次 `battle_start`；提前跳过不播；不重复；`matching` 预加载单实例、播放不重复 create、生命周期各出口销毁无泄漏；资源清单/包体无新增资产；回放/确定性/存档/配置无变化。
- [ ] 后台/前台：success 切后台 10s 恢复→直接终态交接（无重播/无补播音效/恢复即交接）；切后台 500ms 恢复→重置入场并重播（已播印章音不重播）；matching 跨后台按阈值走 fast-forward/重置；隐藏期间无事件/音效；seed/资源一致。
- [ ] 安全区回退：无 `safeArea` + 有胶囊、无胶囊 + 有 `safeArea` 两组合 `topStart` 仍正确；基础库依赖（safeArea ≥1.51.0、胶囊 ≥1.25.0）记录。
- [ ] 返回键：仅游戏内返回事件被吞；平台胶囊关闭不受影响（语义已验证/文档）。
- [ ] 真机：Android 中端机 240ms 最低 FPS ≥30、>50ms 卡顿帧 ≤1、整段参考 ≥56；地图纯帧 ≤8ms（>8ms 立即停止上报）；iOS 走查通过；高性能开关 SOP 记录齐全；主包字节不超门禁。
- [ ] `npm run typecheck`、`npm test`、`npm run build:douyin`、`npm run package:check` 全部通过；证据帧与验证记录落盘；真机项按 §9.2 记录或标注未验证。

---

## 10. 风险、未验证与回滚

| 风险/项 | 说明 | 应对/状态 |
|---|---|---|
| 真机观感/帧率未验证 | 本地为 stub Canvas + 注入时钟，未在抖音开发者工具/真机逐帧确认 2000ms 观感、同底图交接实际帧率、低端机流畅度 | 按 §9.2 真机验收方案执行（Android 中端机 Profiles + 交接最低 FPS/卡顿帧 + 地图纯帧基线 + 主包字节 + SOP）；首版轻量 2D、无离屏/模糊/粒子；未实测前如实标注未验证 |
| 地图真机 bridge 开销 | stub 6,614 调用/帧≠真机耗时；若中端机纯地图帧 >8ms 则超出本单分项预算假设 | 按 §9.2 门禁：>8ms 立即停止并上报，触发离屏缓存专项评估（本单不实施；需平台层 `drawImage`/离屏适配与核对小游戏侧 API） |
| 后台恢复体验/公平 | 切后台久后直接终态交接，玩家看不到入场；短后台重置会重播入场；音效去重需正确 | §4.4/§5.5 显式规则 + 生命周期测试（见 §9.1 后台/前台恢复）；隐藏期间不触发事件/音效；seed/资源不变 |
| 音频预加载/实例泄漏 | 预加载缓存若未在 hide/关闭 SFX/降级/dispose/取消匹配释放会占用音频实例（Android 同时上限 10） | §5.6 单事件单缓存 + 所有出口 `releaseSfx`/clear 销毁；测试断言 create/play/destroy 次数与无残留；不改资产/清单 |
| 低端机性能降级 | 本单不做自动降级（选 A），低端机仍走 2000ms 入场（或用户手动 reduced） | 待真机数据后另立需求评估（可含地图缓存/入场降级）；本单保留用户 `reduced_effects` 开关 |
| `getSystemInfoSync` 演进 | 官方文档当前未声明弃用；未来若拆分/调整 `safeArea` 取值可能影响 `topStart` | 记录基础库依赖（safeArea ≥1.51.0、胶囊 ≥1.25.0）+ 回退链测试（无 safeArea/无胶囊）；观察官方公告，必要时另立迁移 |
| 地图同源依赖 | 入场与备战共用 `drawPrepMapBackdrop` + 同布局参数；同底图接续依赖入场终帧与备战首帧像素一致；若后续改备战布局/地图，入场需同步 | 已加地图几何/绘制断言 + 交接首帧 ops 对齐断言；改动处集中在一个导出函数 |
| `introHandoff` 首轮镜头保持 | 依赖现有机制：玩家未操作前首轮保持 `computePrepEntryFocusCamera`；玩家一操作即恢复常规预览 | 沿用现有逻辑；E2E 覆盖跨回合保持与首次拖动 |
| 同底图接续的 HUD 淡入 | 备战首轮交接窗口需以 `handoffFade` 控制队伍条/抽屉/非地图层；若遗漏某个常驻层会在首帧“冒出” | 首帧只绘纸面+地图（测试 ops 对齐）；逐层检查 prep 绘制的所有常驻元素；抽屉本身自屏外滑入 |
| 绘制预算回归 | 地图 600 格是主要成本；若未来改地图/新增层未跑预算测试可能恶化 | `PREP_MAP_BACKDROP_PROFILE` + §7.1 门禁测试/证据；超预算即失败；若需总 ≤80/120 另立地图缓存专项 |
| 跳过时刻与重复点击 | 跳过点按后交接 240ms 内同点再点备战控件可能被现有 120ms 同控件去重吞掉 | 沿用现有导航保护；如真机反馈“跳过点按后误触/误吞”，另立微调（不扩大本单） |
| 实施范围/文档位置 | 文档位于 `evidence/f08/match-intro-design-v1.2.md`（v1.0/v1.1 留档），未提交；工作区有其它任务未提交改动 | 实施时只提交本设计相关文件，避免夹带；音频仅改 `audio.ts` 预加载/复用，不改资产/清单 |

**回滚**：本设计实施为单个提交（`match-intro.ts` / `match.ts`（含 onPause/onResume）/ `matchmaking` 常量 / `prep.ts` 地图底导出与交接淡入 / `prep-actions.ts` / `runtime.ts` 音效、预加载、`none` 交接 / `audio.ts` 预加载与缓存 / 测试与证据）；回滚即 revert 该提交，还原旧版深墨入场、1900ms 常量、AppShell 交叉淡入交接与 `AudioService` 原逐次创建/回收路径；无数据/配置/存档迁移。

---

## 11. 确认状态（已全部确认，设计定稿）

### 已确认记录

| 日期/评论 | 确认内容 |
|---|---|
| `01a2a30b-309c-7755-bf2d-c897903b2ace` | 方案 A、纸墨底、2000ms、保留「对局开始」、复用 `battle_start`、后续回合维持现状、抽屉与交接同时开始 |
| `01a2a624-ccba-764a-ad49-73cf34aae311` | 分项预算（方案 I）；同底图接续；`battle_start` t=420ms（reduced 160ms） |
| `01a2a690-2f7d-713d-8e3b-ce7e2f903f6a` | 技术自检 6 项（后台恢复、音频预加载、真机验收、地图真机基线、`getSystemInfoSync`、低端机自动降级） |
| `01a2a709-9b6e-7d71-a40d-dd3174b5b7a0` | **1 通过**（后台恢复规则）；**2 通过**（音频预加载/复用/释放）；**3 确认**（真机验收线与高性能 SOP）；**4 接受**（地图纯帧基线 >8ms 停止上报、不实施缓存）；**5 接受**（`getSystemInfoSync` 依赖记录/回退测试、拆分迁移观察）；**6 A**（本单不做低端机自动降级） |

### 待办（设计外，进入实施时执行）

1. 按 §8.1 修改代码并补 §9.1 单测/证据；按 §9.2 执行真机验收（Android 中端机 Profiles/地图基线/帧率/主包字节/SOP；iOS 仅走查；高性能模式不覆盖）。
2. 真机若触发「地图纯帧 >8ms」门禁：停止收口并发起「地图离屏缓存专项」评审（不自动扩大本单范围）。
3. 设计实施启动：等待 HuangWei 明确指示开始编码（截至 v1.2 仍**未修改任何代码**）。

---

## 附录 A：同类游戏调研与对比

> 方式：公开资料检索（官方公告/帮助页优先，其次攻略、维基、UI 案例库），检索日期 2026-12-23。多数游戏未公开精确毫秒时长，本表为结构与设计手法对比；**未逐帧观看视频/真机采集**，第三方来源已标注。

| 游戏（品类） | 匹配成功后的结构 | 可借鉴点 | 来源 |
|---|---|---|---|
| 王者荣耀（MOBA） | 匹配成功先出确认/准备（10 人准备完毕才开局；1v1 墨家机关道确认后直接进 loading）；S42 起 loading 外显双方阵容/段位、挑战强敌 | 先给「匹配到了」明确节点；把对局前信息放进 loading/入场，而非入口 | 腾讯心悦官方新手指南（tool.helper.qq.com）；TapTap 官方更新公告 2020-07-08；王者 S42 匹配优化（pvp.qq.com/腾讯新闻 2025-12～2026-01） |
| 和平精英（大逃杀） | 匹配成功 → 加载界面（参与人数/地图概览）→ 出生岛等待（第三方称约 55s，可练枪/看航线）→ 登机 | 入场分为「加载 → 可做事的准备区」；准备区不空等 | 百度百科 2026-12-14、第三方攻略 2026-07（非官方原文） |
| 云顶之弈 / 金铲铲之战（自走棋） | 匹配到对手 → 等待/加载进度到 100% → 开局公共选秀/棋盘；小小英雄传送入场；玩家评价加载动画顺滑 | 用世界观动作（传送/落位）承接；低压力第一阶段缓冲，不靠长演出 | 游侠攻略 2024-01-22；九游 2023-03-08、2022-11-28；GameRes 体验报告 2021-09-13 |
| 皇室战争（即时卡牌） | 匹配后 loading 动画 → 「player vs. player」对阵画面 → 竞技场发牌；点按可跳过 loading 与 VS | VS 明确双方对立；可跳过；loading 与 VS 分离 | ncroyale Quick Tip 2016-11-04（第三方）；Clash 维基 Loading Screen Hints |
| 荒野乱斗（竞技） | 官方 2023-04-03 改版：开战界面 = 地图飞行动画 → 玩家名片（英雄/皮肤/称号），随模式变化 | 先运镜看场地，再亮双方名片；信息分层出现 | Supercell 官方补丁说明 2023-04-03（英/中/法）；Brawl 维基 2021 版本记录 |
| 炉石传说（卡牌） | 匹配成功 → 双方英雄登场/职业介绍（第三方称约 10s）→ 调度/换牌；GDC 访谈强调不做纯计数等待屏，用有物理感的界面动作表达状态 | 先亮「对手是谁/用什么」再进入可操作阶段；动画解释状态转换 | 炉石灰机维基「调度」、Fandom Mulligan；GDC 2015 Derek Sakamoto 演讲 |
| 英雄联盟手游（MOBA） | 匹配 → 「对局已找到」圆盘 → 选英雄 → 穿梭/光点投送战场，多次穿梭形成统一旅程 | 统一视觉母题贯穿「找到对手 → 入场」；但步骤长不适合短局 | 游戏葡萄/搜狐动效简析 2021-10-26（第三方） |
| 阴阳师（回合） | 匹配成功 → 禁选/选式神 → 红蓝阵地准备 → 战斗；场景切换常用不可跳过艺术过场图 | 准备界面明确敌我分区；但不可跳过长过场是反面教材 | 游民星空 2017-07-28、GAMEUI 截图、233 乐园 2025-09-28（第三方） |

方法参考：
- 腾讯游戏学堂《一镜到底——手游交互中的情景化设计》：世界观导向、概念统一、故事性、**适度性**（易用/审美疲劳/学习成本/性能平衡）；高频流程要提供跳过或关闭动画；匹配流程是值得重点表达的关键节点。
- 网易游戏学堂《电影镜头语言在游戏交互的运用：转场篇（下）》（2022-06-24）：功能界面跳转约 1–1.5s、加载段 3s 以上；本入场 2.0s 处于中间，必须信息密度够或可跳过。
- Duolingo 对局匹配动效案例（60fps.design，2025-12-06）：两侧玩家卡片相向滑入中心形成 VS，再滑走、棋盘落入 → 与「对阵牌合拢 → 落位」一致。

### 从调研提炼的原则

1. **三拍分离**：先「匹配到」、再「对阵/双方是谁」、最后「落位备战」；不同时砸出所有元素。
2. **双方身份先行**：王者/炉石/荒野乱斗都把「对手是谁、我方是谁」放在入场核心；本设计以纸卡 + 字牌 + 姓名承担，朱印只做落定重音。
3. **场地预告有效，但要有终点**：地图 100%→200% 慢推保留并精确对齐备战镜头（解决此前地图窗口尺寸不一致的跳位）。
4. **不做假 loading**：本地 AI 无加载；不做进度条/伪造等待。
5. **短局高频必须短且可跳过**：2000ms 是上限附近；跳过、`reduced_effects`、返回键、计时公平全部显式约束。
6. **视觉连续**：纸 → 墨 → 纸的色跳是前一轮闪屏/割裂的主因；本设计全程宣纸底 + 浅墨晕 0.18 + 同底图无跳位交接，去掉整屏深墨/色块。

---

## 附录 B：决策与变更记录

| 日期 | 版本 | 变更 | 来源 |
|---|---|---|---|
| 2026-12-20 | — | F-07 匹配入场：合并 A+B 为单段深墨地图 100→200% 入场；1500→1900ms；点击跳过；后端 handoff 等 | JYKJ-97 / HuangWei 多条评论 |
| 2026-12-20 | — | F-08 全局过渡/点击反馈；后按反馈改为指定页 fade，并延长入场 1900ms / 抽屉 420ms | JYKJ-98 前序评论 |
| 2026-12-23 | — | F-08 闪屏修复：去掉整屏纸张 scrim 改交叉淡入；页面背景参与 alpha；匹配中→入场 260ms 页内交叉；入场→备战改交叉淡入 | 评论 `01a29765-eada-7149-be9d-2d36551a8467` |
| 2026-12-23 | — | 新入场设计调研与方案 A/B/C 对比（A 推荐） | 评论 `01a2a2f8-a210-7d85-ad66-7dd24de6316f` |
| 2026-12-23 | v1.0 | 评审批准：方案 A / 纸墨底 / 2000ms / 保留「对局开始」/ 复用 `battle_start` / 后续回合维持现状 / 抽屉与交接同时开始；定稿本设计文档 | 评论 `01a2a30b-309c-7755-bf2d-c897903b2ace` |
| 2026-12-23 | — | 技术自检：指令预算实测、墨晕无 clip、胶囊来源核对、抖音真机工具链核对、返回键/胶囊边界、音频时机建议 | 评论 `01a2a5e0-0be7-76c1-a74d-833aac337437` |
| 2026-12-23 | **v1.1** | 采纳分项预算、同底图接续、`battle_start` t=420ms（reduced 160ms）；补指令预算/实测基线、墨晕无 clip、胶囊公式与断言、抖音真机验收方案、返回键限定；真机验收范围列为待确认 | 评论 `01a2a624-ccba-764a-ad49-73cf34aae311` |
| 2026-12-23 | — | 技术自检 6 项：后台/前台时间轴、音频预加载/实例复用、真机验收与 SOP、地图真机纯帧门禁、`getSystemInfoSync` 依赖与演变、低端机自动降级 | 评论 `01a2a690-2f7d-713d-8e3b-ce7e2f903f6a` |
| 2026-12-23 | **v1.2** | 全部确认：1 通过（后台恢复规则）/2 通过（音频预加载复用）/3 确认（真机验收线与 SOP）/4 接受（地图纯帧 >8ms 停止上报触发缓存专项，本单不实施缓存）/5 接受（基础库依赖与回退测试，拆分迁移观察）/6 A（本单不做低端机自动降级）；设计定稿待实施 | 评论 `01a2a709-9b6e-7d71-a40d-dd3174b5b7a0` |

---

*本文档为设计交付物，保存在仓库 `evidence/f08/match-intro-design-v1.2.md`（v1.0/v1.1 留档）并随 Issue 评论附件提供。设计最终确认前未修改任何源码/测试/资源。*
