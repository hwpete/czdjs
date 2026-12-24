# 匹配成功 → 进入对局 入场过渡完整设计

**方案 A · 纸墨「对阵牌」三拍式**

| 项目 | 内容 |
|---|---|
| 关联 Issue | JYKJ-98 / F-08（父任务 JYKJ-44 / CZDJS-0008） |
| 文档版本 | v1.0（待实施） |
| 日期 | 2026-12-23 |
| 编写 | 小程序开发工程师 |
| 状态 | 设计已按评审结论定稿；**尚未修改任何代码**，待最终确认后实施 |
| 评审记录 | HuangWei 评论 `01a2a30b-309c-7755-bf2d-c897903b2ace` |

> **时长口径说明**：评审评论「32000ms」按题号拆读为 **第 3 项 = 2000ms**。若实际意图是 3000ms 或 32000ms，请先纠正再实施：32000ms（32 秒）不适合高频短局；3000ms 需整体重排本文件 §4 时间轴与全部断言。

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
| 3 总时长 | 2000ms | 正常模式：匹配成功 → 备战页完全接管 = **2000ms**（含 240ms 页面交接） |
| 4 中央文案 | 保留「对局开始」 | 不新增模式/回合/对手信息文案；保留现有「点击跳过」提示 |
| 5 音效 | 复用 | 复用现有 `battle_start` 一次；不新增任何音频/美术资产 |
| 6 回合切换 | 是 | 仅首轮匹配成功播放入场；回合间维持 240ms 交叉淡入 + 420ms 抽屉 |
| 7 抽屉衔接 | 按推荐 | 备战抽屉与 240ms 交接**同时开始**（不等待淡入结束） |

### 已批准的设计原则（来自上一轮评审）

1. **先「匹配到了」，再「对阵」，最后「落位」**：三拍分时出现，不再让地图、双方阵容、标题同时砸出。
2. **双方身份是核心信息**：先看清「对手是谁、我方是谁」，地图运镜与朱印服务于此。
3. **场地先预告、再落位**：保留折峡回阵 100%→200% 推镜，但降速、对齐备战终点镜头。
4. **不做假 loading**：本地 AI 无真实加载等待；采用「对阵入场」而非「加载进度」。
5. **高频短局必须短且可跳过**：总 2000ms、任意点击跳过、`reduced_effects` 600ms 静态。
6. **转场视觉连续**：交叉淡入（不整屏纸张/黑色遮罩），入场终帧与备战首帧同图同镜。

---

## 1. 目标与非目标

### 1.1 目标

1. 让「匹配成功 → 进入对局」有清晰的三拍节奏：**对手已找到（对阵牌出现）→ 双方可读（地图慢推+朱印落定）→ 落位备战（纸卡让位给备战抽屉）**。
2. 视觉与现有宣纸/墨色设计系统统一，消除「纸 → 墨 → 纸」色跳与闪屏感。
3. 入场结束帧与首轮备战页的地图窗口、地图镜头完全一致，交叉淡入时地图像素不跳位（复用现有 `introHandoff` 机制）。
4. 整段 2000ms、任意点击跳过、`reduced_effects` 600ms 无位移缩放；入场期间不创建对局、不消耗备战计时。
5. 不新增美术/音频/依赖/文案，不改玩法数值、规则、配置表、存档 schema、随机流与回放摘要。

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
| 页面交接 | `AppShell` 交叉淡入：正常 240ms、`reduced` 60ms；业务状态 `replacePage` 即时生效 | `src/app/index.ts`、`src/app/motion.ts`、`src/game/runtime.ts` |
| 首轮镜头衔接 | `runtime.showPrepForCurrentRound(true)` → `prep-actions` 的 `introHandoff = true`：首轮备战保持 `computePrepEntryFocusCamera(layout)`（zoom=2、聚焦我方出兵口），直到玩家平移/缩放/重置 | `src/game/runtime.ts`、`src/view/pages/prep-actions.ts`、`prep.ts` |
| 备战布局 | `computePrepLayoutForScene`：`fieldRect = { x: 12, width: 726, y: safeTop+88, height: logicalHeight − safeTop − safeBottom − 88 − 308 }`；地图视口 = `fieldRect` 去掉底部 `PREP_FARM_ROW_HEIGHT = 100` 屯田行 | `src/view/pages/prep.ts` |
| 备战默认/入场镜头 | 常规默认 `computePrepDefaultMapCamera`：`{zoom:1, pan:0}`；首轮入场衔接 `computePrepEntryFocusCamera`：`zoom=2` 聚焦 ally entry | `src/view/pages/prep.ts` |
| 备战抽屉 | `PREP_DRAWER_MS = 420`；`prep-actions.onEnter()` 记录 `drawerStartedAt`，顶部/底部抽屉分别从屏幕外滑入到 0，cubic ease-out；`reduced_effects` 直接到位 | `src/view/pages/prep.ts`、`prep-actions.ts` |
| 计时/种子 | `success` 阶段预生成 `pendingMatchSeed`；`onEnterBattle` 才 `startMatchSession`，同步进入备战并启动备战计时；跳过与自动进入同一路径 | `src/game/runtime.ts`、`match.ts` |
| 禁用/弹窗方向 | 无提示弹窗；不新增按钮/提示；仅保留「点击跳过」纯文本提示 | 既有 F-04 约束 |
| 音效 | 已有 `battle_start`（现用于战斗回合开始）等；匹配入场阶段当前未播 SFX | `src/game/runtime.ts` |

### 2.2 直接复用的设施

- `AppShell` 240ms/60ms 交叉淡入：入场结束由 `replacePage(prepPage)` 触发，**不再叠加整屏纸张色块**。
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
| 安全区/胶囊 | 由 `computeSafeAreaInsets` 提供 `topStart`（胶囊下方）与 `bottomSafe`；纸面与地图底铺满 `logicalHeight`，安全区内只留背景留白；卡片/朱印/跳过提示均在安全区内 |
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
  - 与首轮备战 `introHandoff=true` 的相机完全一致；交接 240ms 交叉淡入期间地图坐标不变，无跳位。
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

#### 3.3.4 浅墨晕

- 覆盖 `mapViewportRect` 的 `bg/overlay` 半透明层，峰值 α=**0.18**；用于将底图压成“墨稿”，让纸卡与朱印成为焦点。
- 退场在交接前归 0（§4），确保交接时地图颜色与备战页一致。
- 不使用整屏不透明深色遮罩。

#### 3.3.5 跳过提示

- 保留现有 `MATCH_INTRO_SKIP_LABEL = "点击跳过"`，居中置于底部安全区上方；纯说明文字，无按钮底/热区/按压态。
- 整屏任意点击即触发跳过（现有 `onInput` tap 语义）；无弹窗、无提示层。
- 淡入随入场层，退场与纸卡同步（§4）。

### 3.4 关键帧观感（正常模式基准）

| 时刻 | 画面 |
|---|---|
| t=0 | 匹配中界面（雷达/双方信息页）完整显示；`battle_start` 播放一次 |
| t=200 | 匹配中界面 → 纸面 + 100% 折峡回阵地图（无卡/无印）；`blend` 完成 |
| t=460 | 对手纸卡落位顶部；地图推至约 101.5%；我方卡滑入中 |
| t=540 | 我方纸卡落位底部 |
| t=640 | 朱印「对局开始」落定；地图约 104% |
| t=1200 | 双方纸卡 + 朱印 + 推镜（约 143%）稳定可读；任意点击可跳过 |
| t=1740 | 墨印/纸卡/墨晕/跳过提示全部淡出；只剩纸面 + 200% 我方出兵口地图 |
| t=1760 | 触发交接：备战页成为当前页；240ms 交叉淡入开始，抽屉同时开始 420ms 滑入（首轮保持 200% 镜头） |
| t=1840 | 旧纸面地图静帧与新页纸面地图重叠；新页抽屉已滑出约 80ms 进度 |
| t=2000 | 备战页完全接管（交叉淡入结束）；抽屉至 t=2180 完成；备战交互自 1760 起可用、计时自 1760 起算 |

---

## 4. 时间轴与动效参数

### 4.1 常量表（批准后唯一口径）

| 常量 | 值 | 说明 |
|---|---:|---|
| `MATCH_INTRO_TOTAL_MS` | 2000 | 匹配成功 → 备战页完全接管（= 自动进入 + 交接） |
| `MATCH_AUTO_ENTER_MS` | **1760** | 自动进入触发点（= 2000 − 240）；对外自动进入语义改为该值 |
| `MATCH_INTRO_HANDOFF_MS` | 240 | 页面交叉淡入时长（= runtime `fadeDurationMs`，必须一致） |
| `MATCH_INTRO_REVEAL_MS` | 200 | 匹配中界面 → 入场层淡入 |
| `MATCH_INTRO_PUSH_START_MS` | 200 | 地图推镜起点 |
| `MATCH_INTRO_PUSH_END_MS` | 1760 | 地图推镜终点（= 自动进入点 = 相机终点） |
| `MATCH_INTRO_OPPONENT_IN` | 200→460 | 对手卡滑入：τ=260ms，`easeOutCubic` |
| `MATCH_INTRO_PLAYER_IN` | 280→540 | 我方卡滑入：τ=260ms，`easeOutCubic`（错开 80ms） |
| `MATCH_INTRO_SEAL_IN` | 420→640 | 朱印落下：τ=220ms，`easeOutCubic`，scale 1.15→1.0 |
| `MATCH_INTRO_OUT_START` | 1500 | 印章/纸卡/墨晕/跳过提示开始退场 |
| 退场 | — | 印章 1500→1680（180ms）；纸卡 1500→1740（240ms，同时分别向上/下轻移 ≤16px）；墨晕 1500→1740；跳过提示 1500→1740 |
| 交接触发 | 1760 | `replacePage(prepPage)`；抽屉 `PREP_DRAWER_MS=420` 从 1760 开始，2180 完成 |
| 结算交接完成 | 2000 | 交叉淡入结束；备战完全接管 |
| `MATCH_INTRO_REDUCED_TOTAL_MS` | 600 | `reduced_effects` 总时长 |
| `MATCH_AUTO_ENTER_REDUCED_MS` | 540 | reduced 自动触发点（= 600 − 60） |
| `MATCH_INTRO_REDUCED_HANDOFF_MS` | 60 | = runtime `reducedDurationMs`，必须一致 |
| `MATCH_INTRO_REVEAL_REDUCED_MS` | 120 | reduced 入场揭示 |

所有进度以 `readyAt`（匹配成功事件时间戳）为基准做**时间驱动**：`elapsed = clamp(now − readyAt, 0, TOTAL)`，不按帧计数；掉帧不改变总时长/触发点；`now` 使用现有可注入时钟。

### 4.2 正常模式时间轴（总 2000ms）

| 区间 (ms) | 动作 | 缓动/参数 |
|---|---|---|
| 0–200 | 匹配中界面保留在最底层；入场层（纸面 + 100% 地图，无卡/无印/无墨晕）以 α 0→1 叠加；跳过提示随层淡入；`sfx("battle_start")` 在 t=0 播一次 | `easeOutCubic(t/200)` |
| 200–460 | 对手卡自上方滑入：`translateY(−panelH−24 → 0)`、α 0→1（前 160ms） | `easeOutCubic`；无 `translate` 时仅 α |
| 280–540 | 我方卡自下方滑入：`translateY(+panelH+24 → 0)`、α 0→1（前 160ms） | `easeOutCubic`；无 `translate` 时仅 α |
| 200–500 | 墨晕 α 0→0.18（仅地图视口） | `smoothstep` |
| 200–1760 | 地图相机：`s = smoothstep((t−200)/1560)`；`zoom = 1 + (end.zoom−1)·s`；`panX = end.panX·s`；`panY = end.panY·s`，`end = computePrepEntryFocusCamera(prepLayout)` | 对称 smoothstep；起点精确 100%，终点精确等于备战首轮镜头 |
| 420–640 | 朱印：scale 1.15→1.0、α 0→1 | `easeOutCubic`；无 `scale` 时仅 α |
| 640–1500 | 保持可读：纸卡/朱印/地图继续慢推 | — |
| 1500–1680 | 朱印 α→0 | 线性/`easeOutCubic` 180ms |
| 1500–1740 | 对手卡向上、我方卡向下各轻移 16px 同时 α→0；墨晕 α→0；跳过提示 α→0 | `easeOutCubic` 240ms |
| 1740–1760 | 纯静帧：纸面 + 终点相机地图；无任何叠加文字/卡片/墨晕 | 与备战首帧地图同像素 |
| 1760 | 自动（或点击）触发：runtime `startMatchSession` → `replacePage(prepPage)`；AppShell 交叉淡入开始；备战 `onEnter` 记录抽屉起点 | 业务状态立即切换 |
| 1760–2000 | 旧匹配页以终态静帧（纸面+终点地图）绘制；新备战页叠在上层，`pageAlpha` 0→1（线性） | 现有 `fade` 交叉淡入，240ms；不画整屏色块 |
| 1760–2180 | 备战顶部/底部抽屉从屏幕外滑入到 0 | 现有 `PREP_DRAWER_MS=420` + cubic ease-out |

**跳过**：t∈[0,1760) 任意 tap → 立即 `emitEnterBattle("tap")` → 从 t 起进入与自动触发的同一交接（240ms 淡入 + 抽屉 420ms 自 t 开始）；总耗时 t+240ms。不弹窗、不新增音效；种子/状态一致。
**返回键**：success 阶段继续吞掉（`handleBack` 返回 true），不退出/不取消。
**重复点击**：现有 `enterEmitted` 保证仅触发一次；交接后的同点重复点击沿用现有 120ms 同控件去重规则。

### 4.3 `reduced_effects` 时间轴（总 600ms；无位移/缩放/推镜）

| 区间 (ms) | 动作 |
|---|---|
| 0–120 | 匹配中界面 → 入场层纯淡入（α `easeOutCubic`）；入场层直接绘制**终点相机**（`computePrepEntryFocusCamera`，200%）的地图；墨晕 α=0.18 静态 |
| 0–160 | 对手卡、我方卡、朱印仅 α 0→1（**不** translate、**不** scale）；跳过提示随入场层 |
| 160–540 | 静态保持（无移动、无缩放、无呼吸） |
| 540 | 触发交接（自动/点击）；`MATCH_AUTO_ENTER_REDUCED_MS=540` |
| 540–600 | AppShell reduced 60ms 交叉淡入；备战抽屉按现有 reduced 规则直接到位；总 600ms 完成 |

- reduced 下不调用 `translate`/`scale`；相机直接终点，与首轮备战相机一致。
- reduced 可与 `large_text`、`high_contrast` 叠加，布局按 §3.2.3 重新计算。

### 4.4 边界与降级

- 画布能力降级：`translate`/`scale` 为可选；缺失时卡片/印章仅淡入淡出；地图推镜由坐标计算完成，不依赖 canvas 矩阵变换；`clip` 缺失时沿用备战现有关闭裁剪行为（不新增平台 API）。
- 页面重绘：交接 240ms 内旧匹配页仍被 AppShell 作为 `from` 页重绘；其 `elapsed` 超过 1760 时时间轴 clamp 到终态（只画纸面+终点地图，无叠加层），不再显示卡/印/跳过提示。
- 帧率：所有进度由时间计算；掉帧仅跳帧，不拖长/不提前、不累计漂移。
- 后台/切前台：沿用现有匹配页时钟与自动进入语义，不新增暂停规则（未创建对局）。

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
- `drawMatch` 的 `success` 分支：
  1. `reveal < 1` 时先绘制匹配中界面（保留现有底层绘制），保证匹配 → 入场层淡入；
  2. 调新 `drawMatchIntro(context, theme, layout, members, timeline)`（纸墨版本），按 §4 绘制层叠；
  3. `elapsed ≥ 1760`（交接期间旧页重绘）：`reveal=1` 不画匹配中界面；时间轴终态只画纸面 + 终点地图。
- 输入：
  - `success` 任意 `tap` → `emitEnterBattle("tap", now())`（现有）；
  - `handleBack` 在 success 继续吞掉（现有）；
  - 其余输入（start/move/end）不影响入场。
- 对局开始与状态：
  - `emitEnterBattle` 仅一次（`enterEmitted`）；
  - 自动触发严格在 `now >= autoEnterDeadline` 的第一帧 tick（现有 `tick` 语义），不受帧率影响；
  - 跳过与自动路径同一事件/同一 `source` 语义（`tap` / `auto`）。

### 5.2 runtime / 页面交接（`src/game/runtime.ts`、`prep-actions.ts`、`prep.ts`）

- `onPhaseChange`：`phase === "success"` 时调用 `sfx("battle_start")` **一次**（复用现有音效；跳过不重播；不播其他新增音效）。
- `onEnterBattle`（auto/tap）→ `startMatchSession` → `showPrepForCurrentRound(true)` → `app.replacePage(prepPage)`：240ms 交叉淡入 + 备战 `onEnter`（抽屉 420ms 自同刻起）。`introHandoff` 逻辑保持不变。
- 不改 `pendingMatchSeed`、`startMatchSession`、`ensureAiTurnForRound`、`showRevealForRound`、回合间 `showPrepForCurrentRound(false)`（保持 240ms + 420ms，无入场）。
- `prep-actions` 无需新计时逻辑；`PREP_DRAWER_MS=420` 不变。
- `prep.ts` 新增导出 `drawPrepMapBackdrop`，供入场与备战共用同一地图绘制段。

### 5.3 数据与文案清单

| 类型 | 内容 | 备注 |
|---|---|---|
| 新增文案 | 无 | 不新增任何文本/提示/弹窗 |
| 复用文案 | 「对手」「我方」「对局开始」「点击跳过」、成员 `glyph` / `name` | 既有常量保持 |
| 新增字段 | `MatchViewModel.introElapsedMs`（内部）；`MatchIntroTimeline`（内部） | 不进入存档/回放/网络协议 |
| 音效 | `battle_start`（t=0 一次） | 复用现有资源，无资源清单变化 |

---

## 6. 计时、公平与确定性

- **入场期 0–1760ms（reduced 0–540ms）**：不创建 C-09 对局（`session.active=false`）、不启动备战倒计时、不执行 AI 回合、不修改任何资源/阵容/科技/统计；`pendingMatchSeed` 已在 success 事件固定。
- **交接期 1760ms 起（reduced 540ms）**：`startMatchSession(now)` 立即执行，备战倒计时从该时刻开始；240ms（reduced 60ms）交叉淡入与剩余抽屉动画为纯视觉层，不暂停倒计时；备战输入自交接起立即可用（与当前行为一致）。
- **跳过**：t 时刻点击 → 交接 t → 总耗时 t+240ms（reduced t+60ms）；种子/开局状态/首回合资源与自动进入完全一致；`matchSeed` 不因入场时长变化。
- **回放/确定性**：入场不进入对局数据/回放摘要；`match_seed`、`config_version`、per-round orders、opening snapshot 不变；现有 golden replay/随机流断言不受影响。
- **首轮之后**：仅首轮匹配成功播放入场；锁定公开 → 战斗 → 备战的回合间过渡、镜头继承、抽屉时长保持现状；13s 战斗、30s 备战、AI 与显示 LOD 均不变。

---

## 7. 无障碍与性能

- **`reduced_effects`**：按 §4.3 执行 600ms；无 translate/scale/推镜；状态即时生效；切换设置后下一次入场立即生效（入场读取 `theme.preferences.reducedMotion`）。
- **`large_text`**：字号/高度由 token 驱动重排（卡高 140、印章高自适应、名称自适配）；覆盖 750×1334 / 400×890 / 360×800 / 390×844；无裁切/重叠/越界。
- **`high_contrast`**：全部 token 覆盖；对手/我方同时以文字 + 色条标识；`stroke.l2` 加粗不压内容。
- **触控/输入**：整屏点击跳过（≥88px 要求天然满足）；不新增小热区、不新增可聚焦控件；返回键语义不变；无阻塞提示/弹窗。
- **性能**：
  - 每帧 1 次地图底图（网格，无单位/兵营/血条/屯田/UI）+ 最多 2 张纸卡（各 3 字牌/姓名）+ 朱印/提示；无离屏 Canvas、无模糊、无粒子、无新图集/音频。
  - 交接 240ms 同时绘制旧页（纯地图静帧）与新页（地图+抽屉/HUD）——成本与现有交叉淡入同量级。
  - 低端机真机帧率未验证（见 §10）。
- **降级**：`translate`/`scale` 缺失自动降级；`clip` 行为复用现有备战绘制；不新增平台 API。

---

## 8. 实施蓝图（最终确认后执行）

> 当前工作区存在其他任务未提交改动；实施时仅触碰本设计相关文件，不覆盖、不夹带其他改动；设计文档保存在 `evidence/f08/`。

### 8.1 文件级改动清单

1. **`src/view/pages/match-intro.ts`**
   - 常量：按 §4.1 定义/导出新常量；保留 `MATCH_INTRO_TITLE=对局开始`、`MATCH_INTRO_AI_LABEL=对手`、`MATCH_INTRO_PLAYER_LABEL=我方`、`MATCH_INTRO_SKIP_LABEL=点击跳过`；移除旧深墨绘制与过时常量。
   - `computeMatchIntroLayout(theme, safeArea)`：用 `computePrepLayoutForScene`（空默认场景）取得 `prepLayout/mapViewportRect`；输出 `mapViewportRect / washRect / opponentCardRect / playerCardRect / sealRect / skipAnchor / panelHeight / largeText` 等（纯函数）。
   - `computeMatchIntroCamera(layout, elapsedMs, reducedMotion)`：按 §4.2/§4.3 返回 `{ zoom, panX, panY }`；normal 200–1760 smoothstep 到 `computePrepEntryFocusCamera(prepLayout)`；reduced 直接终点。
   - `resolveMatchIntroTimeline(elapsedMs, reducedMotion)`：返回 `{ clampedElapsed, totalMs, handoffStartMs, revealProgress, camera, opponentProgress, playerProgress, sealProgress, outProgress, washAlpha, skipAlpha, handoff }`（时间驱动、可单测）。
   - `drawMatchIntro(context, theme, layout, members, timeline)`：按 §3 绘制层叠（纸面 → `drawPrepMapBackdrop` → 墨晕 → 对手卡 → 我方卡 → 朱印 → 跳过提示）。
2. **`src/view/pages/match.ts`**
   - `MatchViewModel` 增加 `introElapsedMs`；`buildViewModel` 计算；`drawMatch` success 分支按 §5.1 调用新绘制与底层匹配中界面；输入/自动/跳过/返回逻辑保持。
3. **`src/core/matchmaking/index.ts`**
   - `MATCH_AUTO_ENTER_MS = 1760`（可引用 match-intro 常量保持单一来源，避免循环依赖时在 core 定义并导出）；`match.ts` 使用新 reduced 常量 540/600/120；移除/替换旧 `MATCH_INTRO_REDUCED_DURATION_MS=500`、`MATCH_INTRO_REVEAL_MS=260`、未引用 `MATCH_INTRO_DURATION_MS=1200`。
4. **`src/view/pages/prep.ts`**
   - 从 `drawPrepBattlefield` 抽出并导出 `drawPrepMapBackdrop(context, theme, prepLayout, camera)`（仅地图/外框/裁剪；备战原绘制改为调用它，确保输出无变化）。
   - `computePrepEntryFocusCamera`、`computePrepDefaultMapCamera`、`PREP_DRAWER_MS=420` 保持；清理未引用 `PREP_INTRO_HANDOFF_MS=480` 或改为统一常量（注明无行为）。
5. **`src/view/pages/prep-actions.ts`**
   - 保持 `introHandoff` 首轮相机逻辑；确认与入场终态相机一致；`drawerStartedAt` 仍由 `onEnter()` 初始化（交接同刻）；不改抽屉时长/顺序。
6. **`src/game/runtime.ts`**
   - `onPhaseChange` success 时 `sfx("battle_start")` 一次；保持 `showPrepForCurrentRound(true)`；其余路由/资源逻辑不动。
7. **测试与证据**
   - 新增/扩展单测（建议 `tests/match-intro.test.mjs` + 更新 `tests/matchmaking.test.mjs`、`tests/motion.test.mjs`、`tests/flow-e2e.test.mjs`、`tests/prep.*` 等，详见 §9）。
   - 新增 `scripts/render-match-intro-evidence.mjs`，输出 `evidence/f08/intro/` 帧 SVG/JSON（正常 0/200/460/540/640/1200/1600/1740/1760/1880/2000；reduced 0/120/160/540/600）并更新 `evidence/f08/verification.md` 增补章节（保留历史记录）。

### 8.2 明确不改动

- `src/core/*` 玩法逻辑（匹配、战斗、备战、AI、科技、经济、养成、回放、随机、存档）。
- 配置表/数据表/`config_version`/存档 schema/资源清单/音频与美术资产。
- `reduced_effects`、`large_text`、`high_contrast` 的存储与设置页语义。
- `AppShell` 其他页面/弹层过渡与按钮反馈；`motion.ts` 其他曲线。
- 回合间 `showPrepForCurrentRound(false)` 的过渡、镜头继承与抽屉时序；13s 战斗、30s 备战、AI 与 LOD。
- 不提交其他任务未提交改动；仅提交本设计相关文件与测试/证据（提交前核对 `git status`/`git diff`）。

---

## 9. 测试与验收

### 9.1 自动化测试矩阵

| 类别 | 断言要点 |
|---|---|
| 时间轴纯函数 | 正常：reveal（0/100/200）、对手卡（200/330/460）、我方卡（280/410/540）、墨晕（200/350/500/1500/1740）、印章（420/530/640/1500/1680）、退场（1500/1740/1760）、交接（1760/1880/2000）数值与 clamp；reduced：总 600、触发 540、静态终点、无位移/缩放进度 |
| 相机 | 200ms 前精确 `{1,0,0}`；200→1760 单调且终点与 `computePrepEntryFocusCamera(prepLayout)` 深度相等；旧页在 1760–2000 重绘保持终点且无叠加层；reduced 首帧即终点 |
| 地图同源对齐 | 入场终点帧地图绘制区域/裁剪/色块/相机参数与 `drawPrepMapBackdrop(prepLayout, 终点相机)` 一致；`mapViewportRect` 与备战地图视口几何相等 |
| 绘制层 | 纸面 `#F3E4BD` 存在；无整屏不透明 `bg/overlay`；墨晕仅视口且 α≤0.18；卡片/印章/跳过文案存在；禁止文案（人机/第 1 回合 等）不出现；无新增资源引用 |
| 版式/无障碍 | 750×1334、400×890、390×844、360×800；多组 safeTop/bottom；`large_text`、`high_contrast`；成员 1/2/3；长名字自适配；所有元素在 `logicalHeight` 内、不进入安全区、不重叠、不裁切 |
| 输入/状态 | success 任意 tap → `emitEnterBattle("tap")` 仅一次；back 被吞；auto 在 1760（reduced 540）仅触发一次；1760 前 `session.active=false`；1760 起 active 且备战计时起点=1760；重复点击保护 |
| E2E/确定性 | 首轮 auto 与 tap 跳过：种子/结果/首回合资源一致；整局流程回归通过；golden replay 摘要不变；首轮 `introHandoff` 保持 200% 出兵口；round≥2 无入场，仍 240ms+420ms |
| 音效 | `onPhaseChange(success)` 仅触发一次 `battle_start`；`package:check` 资源文件数/字节无新增；跳过不重复播放 |
| 证据 | 本地 stub Canvas（记录绘制指令）+ 注入时钟；输出关键帧 SVG 与 `render-summary.json`；真机/开发者工具未验证如实记录 |

### 9.2 验收清单

- [ ] 匹配成功 → 入场 → 备战：无整屏闪白/闪黑/色块；三拍可辨（对手卡落位 → 我方卡相向合拢 → 朱印落定），无新增文案/弹窗。
- [ ] 自动总时长 2000ms；任意点击立即交接；跳过/不跳过最终状态、种子、首回合资源一致；返回键被吞。
- [ ] 0–1760ms 不建局、不耗备战计时、不跑 AI；交接起计时并接受操作；round≥2 不播入场。
- [ ] 地图 100%→200% 慢推终点与首轮备战首帧同图同镜（无跳位）；抽屉与 240ms 交接同时开始（420ms）。
- [ ] `reduced_effects` 600ms：无位移/缩放/推镜、静态终点；`large_text`/`high_contrast` 无裁切/重叠。
- [ ] `battle_start` 仅播放一次；资源清单/包体无新增资产；回放/确定性/存档/配置无变化。
- [ ] `npm run typecheck`、`npm test`、`npm run build:douyin`、`npm run package:check` 全部通过；证据帧与验证记录落盘。

---

## 10. 风险、未验证与回滚

| 风险/项 | 说明 | 应对/状态 |
|---|---|---|
| 真机观感/帧率未验证 | 本地为 stub Canvas + 注入时钟，未在抖音开发者工具/真机逐帧确认 2000ms 观感、240ms 交叉淡入同时绘两页的帧率、低端机流畅度 | 列入真机验证清单；首版用轻量 2D 绘制，无离屏/模糊/粒子；证据帧仅作结构校验 |
| 地图同源依赖 | 入场与备战共用 `drawPrepMapBackdrop` + 同布局参数；若后续改备战布局/地图，入场需同步 | 已加地图几何/绘制断言；改动处集中在一个导出函数 |
| `introHandoff` 首轮镜头保持 | 依赖现有机制：玩家未操作前首轮保持 `computePrepEntryFocusCamera`；玩家一操作即恢复常规预览 | 沿用现有逻辑；E2E 覆盖跨回合保持与首次拖动 |
| 跳过时刻与重复点击 | 跳过点按后交接 240ms 内同点再点备战控件可能被现有 120ms 同控件去重吞掉 | 沿用现有导航保护；如真机反馈“跳过点按后误触/误吞”，另立微调（不扩大本单） |
| `battle_start` 时机 | 默认在 success 事件（t=0）播一次；如希望落在朱印落定 t=420ms 可调整（不新增音效），见 §11 | 待最终确认 |
| 2000ms 口径 | 评审「32000ms」按第 3 项 2000ms 理解；如实际是 3000/32000ms 需重排 | 待最终确认 |
| 设计文档工作区位置 | 文档位于 `evidence/f08/match-intro-design-v1.0.md`，未提交；工作区有其它任务未提交改动 | 实施时只提交本设计相关文件，避免夹带 |

**回滚**：本设计实施为单个提交（`match-intro.ts` / `match.ts` / `matchmaking` 常量 / `prep.ts` 地图底导出 / `runtime.ts` 音效 / 测试与证据）；回滚即 revert 该提交，还原旧版深墨入场与 1900ms 常量；无数据/配置/存档迁移。

---

## 11. 待最终确认

1. 本完整版设计是否通过？（通过后我才开始改代码、补测试与证据）
2. 「32000ms」确认为 **第 3 项 = 2000ms** 吗？（若为 3000ms/32000ms 请指出，需重排 §4）
3. `battle_start` 播放时机：默认 **t=0 匹配成功事件**（入场开始）一次；若改 **t=420ms 朱印落定** 请选择（不新增/不叠播其他音效）。
4. 其余已批准项（方案 A、纸墨底、保留「对局开始」、抽屉与交接同时开始、后续回合维持现状）按本文件执行，无额外变更。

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
6. **视觉连续**：纸 → 墨 → 纸的色跳是前一轮闪屏/割裂的主因；本设计全程宣纸底 + 浅墨晕 0.18 + 交叉淡入交接，去掉整屏深墨/色块。

---

## 附录 B：决策与变更记录

| 日期 | 版本 | 变更 | 来源 |
|---|---|---|---|
| 2026-12-20 | — | F-07 匹配入场：合并 A+B 为单段深墨地图 100→200% 入场；1500→1900ms；点击跳过；后端 handoff 等 | JYKJ-97 / HuangWei 多条评论 |
| 2026-12-20 | — | F-08 全局过渡/点击反馈；后按反馈改为指定页 fade，并延长入场 1900ms / 抽屉 420ms | JYKJ-98 前序评论 |
| 2026-12-23 | — | F-08 闪屏修复：去掉整屏纸张 scrim 改交叉淡入；页面背景参与 alpha；匹配中→入场 260ms 页内交叉；入场→备战改交叉淡入 | 评论 `01a29765-eada-7149-be9d-2d36551a8467` |
| 2026-12-23 | — | 新入场设计调研与方案 A/B/C 对比（A 推荐） | 评论 `01a2a2f8-a210-7d85-ad66-7dd24de6316f` |
| 2026-12-23 | v1.0 | 评审批准：方案 A / 纸墨底 / 2000ms / 保留「对局开始」/ 复用 `battle_start` / 后续回合维持现状 / 抽屉与交接同时开始；定稿本设计文档 | 评论 `01a2a30b-309c-7755-bf2d-c897903b2ace` |

---

*本文档为设计交付物，保存在仓库 `evidence/f08/match-intro-design-v1.0.md` 并随 Issue 评论附件提供。设计确认前未修改任何源码/测试/资源。*
