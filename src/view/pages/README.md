# B-07 未开放占位页（SCR-15/16/17 共用模板）

本目录实现活动 / 商城 / 月卡三入口共用的「即将开放」空态模板、入口跳转与返回，对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.16–5.18 / §5.20 / §12.7（R19/R24）与 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-15/16/17。

## 模块

| 文件 | 职责 |
|---|---|
| `coming-soon.ts` | 三屏定义（SCR-15 活动 / SCR-16 商城 / SCR-17 月卡）、统一文案「即将开放」、布局计算、Canvas 绘制、命中测试、页面工厂与 `openComingSoon(app, kind)` 入口 |
| `coming-soon-demo.ts` | 三入口演示根页：活动/商城/月卡入口 → 对应占位页 → 标题栏返回/系统返回；`getComingSoonState()` 暴露测试探针 |
| `index.ts` | 统一导出 |

## 口径

- 三屏统一（F-15）：顶栏标题（活动/商城/月卡）+ 返回 + 安全区；页面主体仅居中大字「即将开放」，无角标/图标/说明/小字/返回按钮。
- 文案严格为「即将开放」，不再出现「功能暂未实现」/「敬请期待」/「稍后开放」。
- 不摆假商品、假价格、未定权益；不接购买、支付、奖励、掉落；不依赖存档/兵营/掉落/网络模块。
- 入口不隐藏；B-02 主界面接入时调用 `openComingSoon(app, "activity" | "shop" | "monthly")` 即可。

## 使用示例

```ts
import { openComingSoon } from "../view/pages/index.ts";

// 主界面入口点击后
openComingSoon(app, "shop", {
  onBack(event) {
    // 可选：记录返回来源 title / button / system；返回后自动 popPage
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/coming-soon.test.mjs
npm.cmd test
npm.cmd run build:douyin
npm.cmd run package:check
node scripts/render-b07-evidence.mjs   # 生成 evidence/b07/ui/*.svg 与状态 JSON
```

本地 Canvas→SVG→Edge 无头 PNG 截图证据见 `evidence/b07/verification.md`；真机/抖音开发者工具画面不由本目录验证，由 E-09 承接。

---

# B-03R 图鉴装备页（SCR-03a/03b，UX-02 方案 B）+ UI-01 小兵 Tab/星级

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-03（`SCR03-D01`–`SCR03-D12`，R25）、`ui_design/字战三国_UI设计规格_v0.1.md` §5.4/§0.17 R25/§12.2/§12.7（UI-AC-08/113/129）、`sys_design/字战三国_游戏系统设计_v2.0.md` §7/§8/附录 A.4、`字战三国_开发文档_设计侧规格_v2.0.md` §3.4/§8.11、`字战三国_验收用例_v2.0.md` `TC-META-01/02/03`、`TC-UI-09` 与 D-04/UI-01 统一口径（武将与装备沿用收集三态，小兵只读展示兵种目录与星级）。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/dex/index.ts` | 冻结配置驱动的图鉴目录（门槛直接读取 `drops_unlocks` 并校验缺失/重复；`units`/`unit_traits`/`unit_progression`/`general_progression` 驱动兵种属性、特性说明与 0–5★ 上限；存档 `progression.general_stars/unit_stars` 缺省 0★）、`buildDexEntries`（三态/碎片进度/溢出/卡面与详情碎片文案/姓名配方/阵法/装备归属与槽位/允许留空/已拥有未上阵或已装备标记；小兵只读目录项不含三态/碎片）、`buildDexView`（三 tab、收集页已拥有/总数、状态计数、状态筛选/槽位筛选/稳定解锁优先排序、小兵 Tab 隐藏不适用筛选、条件提示文案、状态行集合、无结果标记）、`createEmptyDexView`（配置错误兜底视图）、`getDexDetail`、`unlockDexEntry`（纯函数解锁，仅追加 `unlocked`，保留碎片与阵容/装备） |
| `src/view/pages/dex.ts` | SCR-03 布局/绘制/命中/页面状态机：标题栏+收集（无返回）、三 tab（收集页已拥有/总数，小兵显示数量）、状态筛选+排序、装备槽位筛选、条件提示条、3 列 3:4 滚动网格、收集三态卡片、小兵只读卡与紧凑星标、88 高动作条带、空池/无结果/配置错误兜底、底部详情抽屉（限高 72%、滚动、关闭 88/视觉 56；武将/小兵详情使用星等条、属性卡、标签、特性/阵法与装备分组）、无确认弹窗直接解锁与页内成功/失败反馈、一次性高亮、`openDexPage(app, options)` |
| `index.ts` | 统一导出 |

## 口径与边界

- 三态：未解锁（虚线格 + 「？」 + 灰色保留名称 + 进度 + 底部「未解锁」）/ 可解锁（静态 3px 朱红描边 + 底部主按钮「解锁」，无角标、无旧「点击解锁」胶囊、无循环发光）/ 已拥有（实线边框 + 墨绿状态胶囊「已拥有」；武将未上阵附「未上阵」，装备已装备附「已装备」，只读 `save.loadout.equipment_by_general`）。
- Tab 顺序为武将/装备/小兵。武将、装备显示「已拥有/总数」；顶栏「收集 n/N」只统计这两类可收集项。状态筛选（全部/可解锁/未解锁/已拥有，带当前 Tab 计数）、装备槽位筛选（全部/武器/盔甲）、排序（默认顺序/解锁优先，稳定）只作用于收集页；筛选与排序仅会话内存在，切 Tab 重置并回顶，不写存档。
- 小兵 Tab 读取 `units` 的 9 个启用兵种，只读展示名称、星级、定位/标签、基础属性（生命/攻击/防御/射程/攻速/移速/粮耗/攻墙系数）与 `unit_traits` 特性说明；卡面用「数字★」紧凑标，详情完整展开。小兵无解锁/碎片/三态，不显示收集筛选；`units`/`unit_traits`/`unit_progression` 空或缺失时显示「暂无兵种资料」只读空态。武将与小兵星级均来自存档 `progression.general_stars/unit_stars`，缺省 0★，上限来自进度配置，不写死。
- 条件提示条固定 56 高：优先可解锁数量与下一步；否则距解锁最近；结果全已拥有为本页已集齐/已筛选已拥有；无结果交给网格无结果态（清除筛选）；解锁成功临时显示「X 已解锁，可前往阵容调整 ›」（整条可点 → 关闭抽屉并 `navigateTo("lineup")`），约 3.5s 恢复。
- 点卡面主体任意状态打开底部详情抽屉；点可解锁卡底部 88 高动作条带或详情主按钮「解锁」直接生效（无确认弹窗、无 toast、不扣碎片、不自动替换阵容/装备）；成功一次性高亮 ≤350ms（reducedMotion 关闭），失败页内显示失败原因且状态不变、可重试。
- 武将/小兵详情分层展示：全宽星等条 → 4 列属性卡 → 姓名配方/定位标签 → 领阵阵法或兵种特性独立说明卡 → 装备卡（武将）→ 星级成长 → 状态说明。重要数值使用大号粗体，说明文字收进带标题的卡片；阵容/特性中的分号子句按语义换行，不再把整页资料拼成连续纯文本。大字/高对比沿用同一排版并在抽屉内滚动。
- 解锁门槛来自 `drops_unlocks`，装备归属/槽位/效果来自 `equipment` 配置；多余碎片保留，详情显示真实数量与溢出（如 `5/3 · 多余 2 片保留`），卡面显示 `n/N 已满`；`threshold<=0` 不显示 `0/0`；不展示掉落概率/权重，不实现掉落逻辑或网络能力。
- 收集空池显示「暂无可收集项」+「返回」；小兵空配置显示「暂无兵种资料」+「返回」；筛选交集为空显示「当前筛选无可收集项」+「清除筛选」；核心配置缺失/损坏不崩溃，显示「图鉴数据未就绪」+「返回」。
- 旧 `SCR03-D06`（碎片说明页取消）保持取消；`evidence/b03/ui/*` 为旧版历史证据，不再作为新版依据；`TC-META-03` 连续解锁排队仍属结算奖励流（C-10/B-15）。

## 使用示例

```ts
import { openDexPage } from "../view/pages/index.ts";

openDexPage(app, {
  tables,            // config/generated/tables/*.json 组成的数据表
  saveStore,         // createSaveStore(...)
  initialTab: "general",
  now,               // 可选：注入时钟用于反馈/高亮过期断言
  onUnlocked(lists, state) {
    // 解锁成功：仅追加 unlocked，碎片与 loadout 不变
  },
  onNavigate(target) {
    // target: "lineup" | "battle"；"dex" 当前页无操作且不弹提示
  },
  onBack(source) {
    // source: "title" | "system" | "empty" | "error"；返回后自动 popPage
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/dex.test.mjs
npm.cmd test
node scripts/render-ux02-evidence.mjs   # 生成 evidence/ux02/*.svg 与 ux02-render-summary.json
```

本地渲染证据与未验证项见 `evidence/ux02/verification.md`；旧 `evidence/b03/verification.md` 保留为历史。抖音开发者工具/真机触控与滚动手感尚未验证，由后续真机验证承接。

---

# B-04 阵容（SCR-02，UX-01 v0.2）+ 阵法详情（OVL-07）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-02（SCR02-L01–L11）/OVL-07a/b/c、`ui_design/字战三国_UI设计规格_v0.1.md` §5.3/§5.20/§12.7（UI-AC-111/128）、`evidence/ux01/阵容页UX改版规格_v0.2_已批准.md` 与 `sys_design/字战三国_游戏系统设计_v2.0.md` §2.1/§3.3、`字战三国_开发文档_设计侧规格_v2.0.md` §3.3/§8.6–8.8。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/loadout/index.ts` | 配置目录（武将/兵种/阵法/装备/槽位）、局前校验与缺项提示、槽位替换/交换、上下阵、装备装配守卫（跨将/跨栏/同件共用禁用、留空合法）、Q4 替换/下阵保留 `equipment_by_general` 条目（未上阵条目随存档持久化，`validateLoadout` 仍校验全部条目）、列表行模型、三阵法加成文案与 ally/enemy axial 槽位视图、`general_progression`/`unit_progression` 与存档星级解析（缺省 0★、按配置上限截断） |
| `src/view/pages/loadout.ts` | SCR-02 布局/绘制/命中、固定出战行（「当前替换位」徽标 + 1 行装备摘要 + 右上紧凑星级）、阵营筛选与空态（查看全部）/配置无武将空态、列表行、未解锁剪影+碎片、缺项横幅+回退默认、底栏两行（统计 + 常驻保存状态）、底部详情面板（贴底全宽限高、标题/底栏固定、内容拖拽滚动与裁剪、当前装备项 3px 描边高亮、无上阵/装配并上阵按钮）、离开自动保存（底栏对局/图鉴/系统返回/`openLoadoutPage` 统一收口，失败留页常驻原因）、字号全部取 `theme.typography.*`、`openLoadoutPage(app, options)` |
| `src/view/pages/formation-modal.ts` | OVL-07a/b/c 三阵法详情弹窗：各自 axial 六边格、真实加成、镜像/半径注记、56 可视/88 热区关闭、点空白/✕ 收起不改阵容 |

## 口径与边界

- UX-01 v0.2：标题「阵容」居中、无返回；「保存」停留本页；长按已解锁列表行/已上阵槽位（及点未解锁行只读）打开**底部详情面板**；不新增详情按钮、不改轻提示文案、不恢复行内装备标签；面板内不出现「上阵至槽 N/装配并上阵/一键装备」。
- 离开自动保存（Q2）：面板/阵法打开先只关弹窗；非 dirty 直接离开且不重复写档；dirty 先执行与手动保存相同的本地写入，成功更新状态并 `onSaved` 后才导航/pop，失败留页并常驻 `保存失败：<原因>`；切后台/杀进程不承诺自动保存（本期不做）。
- 当前槽选中（追加交互）：点击顶部已出战槽/空槽选中当前替换位并显示徽标；点击页面空白取消选中（`selectedSlot=null`，隐藏徽标/行高亮；无选中时点已解锁列表行不替换、不置 dirty）；再点任一槽恢复选中；筛选/按钮/长按不触发取消；`largeText` 下同规则。
- 装备保留（Q4）：替换/下阵/互换不清空该将装备条目；未上阵将条目随存档持久化，换回/重启后恢复；原有归属/槽位/解锁/唯一校验不放松，不改存档 schema 版本。
- 字号与布局：本页全部文本字号取自 `theme.typography.*`，槽高/行高/芯片/底栏/详情选项/面板高度按规格 §2.5 公式与 `lineHeight` 推导；`largeText=true` 不重叠不截断、面板可滚动。
- 阵容槽固定 3 槽（`max_selected_generals` 来自冻结配置），三将平等、无站位字/出战中角标；少于 3 将允许保存，缺项由主界面人机入口拦截（B-02）。
- 装备按 `allowed_general_id` 限制，武器/盔甲各一栏、可留空；禁止跨将/跨栏/同件共用；不静默替换缺项阵容，显示缺项并支持「回退默认」。
- 冻结配置 `generals` 无阵营字段；当前三将的界面阵营标签由 `GENERAL_FACTION_DISPLAY` 临时映射（蜀），未知武将显示「未定」，不伪造魏/吴/群数据。
- OVL-07 数值与站位全部来自冻结配置 `formations`/`formation_slots`，敌方槽位用 C-01 `mirrorSlotOffset` 镜像 `(-dq,-dr)`；武将槽位同步显示来自存档的星级，仅标签要求（未绑定具体兵种）的槽位不伪造兵种星级；不出现「示意/XXX/数值待定」。
- 列表行不显示粮耗/等级；装备摘要只在槽位卡显示 1 行；真机画面由 E-09 承接。

## 使用示例

```ts
import { openLoadoutPage } from "../view/pages/index.ts";

openLoadoutPage(app, {
  tables,            // config/generated/tables/*.json 组成的数据表
  saveStore,         // createSaveStore(...)，已 load 或由页面首次 load
  onSaved(loadout) {},
  onNavigate(target) {}, // 离开自动保存成功后触发（target: battle | dex）
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/loadout.test.mjs
node --test tests/flow-e2e.test.mjs
npm.cmd test
node scripts/render-b04-evidence.mjs   # 旧 B-04 证据（v0.2 前，已过期，仅保留历史）
node scripts/render-ux01-evidence.mjs  # UX-01 v0.2 证据：evidence/ux01/ux01-v0.2-*.svg + PNG + 状态 JSON
```

本地渲染证据与未验证项见 `evidence/b04/verification.md`（B-04 初版证据，**已过期**：标题/返回/「保存并返回」/居中详情弹窗以 UX-01 v0.2 为准）与 `evidence/ux01/ux01-v0.2-render-summary.json`；抖音开发者工具/真机胶囊、安全区、字体、拖拽手感与对比度实测未验证，由真机/E-09 承接。

---

# B-17 断线重连页（SCR-12，保留页、首版不验收）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.13 / U37（R14 拍板）、§5.20（UI-AC-105 按钮 ≥88）与 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-12（SCR12-R01–R05）。

## 模块

| 文件 | 职责 |
|---|---|
| `reconnect.ts` | SCR-12 状态定义（5 个状态行）、静态布局计算、Canvas 绘制、命中测试、`createReconnectPage` / `openReconnectPage`；导出 `RECONNECT_RETAINED_NOTE` 与 `RECONNECT_FIRST_VERSION_REACHABLE = false` |
| `index.ts` | 统一导出（仅导出，不接入任何现有页面或 `src/main.ts`） |

## 口径与边界

- **首版不可达（保留页面）**：按 U37/R14 不进首版正常流程、不设入口；`src/main.ts`、B-02 主界面及现有页面均不引用本模块。`openReconnectPage(app, stateId, options)` 只留给后续真人联网版显式启用。
- 仅静态视觉/状态模板：不接网络、账号、匹配、超时恢复、存档、奖励或平台 API；不导入 `src/core/` 与 `src/platform/douyin/`。
- 视觉：SCR-12a 阻断遮罩 + 单张状态卡（「正在重新连接…」「请稍候，不会重放开局。」，卡内「重试/离开」，不叠自动提交弹窗）；SCR-12b 失败/等待卡先说明结果与离局后果；SCR-12c 已恢复突出「本轮已自动提交」、明确无法补做并提供「继续对局」。
- 状态表 5 行：`SCR12-R01` 连接中（SCR-12a）、`SCR12-R02` 已自动提交（SCR-12c）、`SCR12-R03` 战斗中重连科技（科技下轮生效、不追溯伤害）、`SCR12-R04` 公开阶段断线（直接进战斗、不重放）、`SCR12-R05` 锁定等待期断线（回等待态、倒计时不暂停）。
- 所有按钮高 88（≥44pt），卡宽 ≤590，居中并按安全区收敛；大字/高对比/减少动效偏好由 B-00 令牌承接。

## 使用示例（仅后续真人版）

```ts
import { openReconnectPage } from "../view/pages/index.ts";

openReconnectPage(app, "SCR12-R01", {
  onAction(event) {
    // event.actionId: retry / leave / continue / wait / exit
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/reconnect.test.mjs
npm.cmd test
node scripts/render-b17-evidence.mjs   # 生成 evidence/b17/ui/*.svg 与状态 JSON
```

本地 Canvas→SVG→Edge 无头 PNG 证据见 `evidence/b17/verification.md`；抖音开发者工具/真机画面与真人版恢复链路未验证，首版不纳入验收，由后续真人版/E-09 承接。

---

# B-10 备战页主框架（SCR-05）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.6/§6.1/§6.4/§12.3（R23 · D-01 20×30 六边格口径）、`ui_design/字战三国_UI状态表_v0.1.csv` SCR-05/SCR-05j、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §5.9 与 `字战三国_游戏系统设计_v2.0.md` §8.2。

## 模块

| 文件 | 职责 |
|---|---|
| `src/view/pages/prep.ts` | SCR-05 主框架：顶部 88 信息条（返回/技/置、回合·阶段、倒计时）、20×30 折峡回阵战场框（600 格静态填充无格线、上下墙带血值/比例、己墙带右端待入场 N、18/13px token 与武将血条+装饰金环）、100 高屯田行（四态与右上角每回合 +N 粮胶囊）、308 高操作区（金/粮+常驻提示行+兵营单行 8 格 84×106+征兵/规则/锁定）、状态帧覆盖（P01–P25 可显示项、F01–F04）、锁定/超时只读遮罩、原因提示条；`computePrepLayout`/`computePrepLayoutForScene`、`drawPrep`、`hitTestPrep`、`createPrepPage`/`openPrepPage`、`createDefaultPrepScene`、`resolvePrepCardVisual` |
| `src/view/pages/prep-rules.ts` | SCR-05j 征兵规则与概率弹层：`buildPrepRulesModel(tables, selectedGeneralIds)` 按冻结配置权重（兵种 16/姓名 8/农 4，姓名字按已选武将）实时计算三段百分比；`computePrepRulesLayout`、`drawPrepRulesModal`、`hitTestPrepRules`（×(88×88)/关闭/空白返回备战） |

## 口径与边界

- 仅展示与本地 UI 状态（规则弹层、输入命中与动作回调）；**不实现动作事务**：征兵/换字/招农/出战/锁定/科技/设置/返回均通过 `onAction(event)` 交给 B-11/B-12 等接入，页面不改金币、粮食、兵营、屯田状态。
- 竖屏预算：顶部 88 + 战场框 860（舞台 570×760，scale 0.7917 + 屯田行 100） + 操作区 308 + 运行时安全区（示例 44+34）= 1334；安全区由平台 `safeArea` 实时换算，insets 更大时压缩战场不压热区。大字模式兵营卡高切 120（106 宽不变），高对比/减少动效走 B-00 令牌；≤5s 倒计时为静态警告色+加粗+描边（无脉冲）。
- 兵营 8 格单行一页（D-05）：无页码胶囊与翻页/横滑；每格视觉 84×106、热区 88×106 居中扩展且相邻不重叠；pageIndex 恒为 0。
- 屯田行无「屯田 n/4」文字标签，仅四态（空槽招农/开垦中/产粮中/缺N金）与右上角「每回合 +N 粮」胶囊；支持 4–7 田位且每格 ≥88 宽。
- 静态帧不画六边格线（UI-AC-122）；门格纯视觉、不显示城门指示/队列角标；首版不显示地形效果/拒马；不显示人数硬上限（仅「待入场 N」）。
- 征兵规则弹层内容全部来自注入的配置表（`characters`/`generals`/`barracks`/`mode_params`），不在页面内写死概率；首版不展示付费抽取。
- 已选科技只读（SCR-05i）与科技三选一（SCR-06）由 B-12 承接，本页仅提供顶部「技」入口动作。
- 未接入网络/服务端/微信/支付/广告/云存档，不导入 `core/barracks` 事务函数或抖音宿主 API。

## 使用示例

```ts
import { openPrepPage, createDefaultPrepScene } from "../view/pages/index.ts";

openPrepPage(app, {
  scene: createDefaultPrepScene({ stateId: "SCR05-P01" }),
  tables,                       // config/generated/tables/*.json 组成的数据表（用于规则弹层概率）
  selectedGeneralIds: ["gen_guanyu"],
  systemInfo: platform.canvas.getSystemInfo().value,
  onAction(event) {
    // event.type: back / tech / settings / card / card-long-press / recruit / lock / page / farm
    // B-11 在此接入 C-04 事务；B-12 接入科技入口
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/prep.test.mjs
npm.cmd test
node scripts/render-b10-evidence.mjs   # 生成 evidence/b10/ui/*.svg、*.json 与 render-summary.json
```

本地 Canvas→SVG→Edge 无头 PNG 证据与未验证项见 `evidence/b10/verification.md`；抖音开发者工具/真机画面、字体与性能由 E-09 承接。

---

# B-11 备战页动作与字牌交互（SCR-05 子单）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.6.3/§6.2（R14/R23）、`ui_design/字战三国_UI状态表_v0.1.csv` SCR-05 P02–P06/P17–P25、`sys_design/字战三国_游戏系统设计_v2.0.md` §3.6/§6.6 与 `sys_design/字战三国_验收用例_v2.0.md` TC-BAR-03/04/06/07/08/13。

## 模块

| 文件 | 职责 |
|---|---|
| `src/view/pages/prep-actions.ts` | `createPrepSession`：持有 C-04 `SideResourceState`/`BarracksConfig`/随机流，封装征兵（4 金）、单击出战/招农/缺字提示、长按 400ms 换字（松手提交）、自动合成、锁定/超时只读、回合推进，生成与 B-10 一致的 `PrepSceneModel` 并记录操作历史；`createPrepActionsPage`/`openPrepActionsPage`：在 B-10 布局/绘制上接入指针手势（400ms 分界、取消/移出）、规则弹层、锁定、返回与状态探针 |
| `tests/prep-actions.test.mjs` | 15 项单测：资源不误扣、随机抽样不消耗、400ms 分界、取消、自动合成、锁定不可撤销、规则/返回、app shell 集成 |
| `scripts/render-b11-evidence.mjs` | 11 个真实动作状态帧 SVG/JSON（`evidence/b11/ui/*`） |

## 口径与边界

- 交互以 R14/TC-BAR-13 为准：**单击**兵种字/已集成武将=出战（0 金，兵种占 1 粮、武将占 2 粮）；单击农字=招农（0 金）；未集成武将单击只提示缺字并选中；**长按牌面 400ms** 进入「换字中」，松手才扣 4 金并 240ms 出新字；空位不可换字；`<400ms` 按单击处理。旧描述中的「长按出战/独立置换按钮」已被 R14 与 U48 取代，未实现独立按钮/热区。
- 征兵、换字、出战、招农全部复用 `src/core/barracks` 事务；失败不扣金/字、不占资源、不消耗随机抽样；操作即提交且已提交不可撤销；锁定后 `phase=lock_wait`，所有备战动作返回 `LOCKED`。
- 自动合成由 C-04 在征兵/换字落字时完成，不另扣金；「已合成」角标 1.2s；未集成姓名字置灰并显示 `缺X a/b`；牌面不显示金币额度，征兵费用只在征兵按钮。
- 缺金显示差额「还差 N 金」并禁用征兵/换字，但 0 金出战/招农仍可用；粮不足只拦出战并写「出战需 X · 余 Y · 缺 Z（占 x/上限 y）」，不拦征兵/换字；兵营满提示「兵营已满：无空槽，不扣金」；屯田位满提示「屯田位已满，无法招农」。
- 仍未接网络/服务端/微信/支付/广告/云存档；`src/main.ts` 未替换，B-11 页面通过 `openPrepActionsPage(app, options)` 供 C-09/B-02 接入。

## 使用示例

```ts
import { createPrepSession, openPrepActionsPage } from "../view/pages/index.ts";

const session = createPrepSession({
  config: createBarracksConfig(tables),
  selectedGenerals: ["gen_guanyu"],
  seed: matchSeed,
});
const page = openPrepActionsPage(app, {
  session,
  tables,
  systemInfo: platform.canvas.getSystemInfo().value,
  onAction(event) {
    // back / tech / settings / lock / page 等交给 B-12/C-09
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/prep-actions.test.mjs
npm.cmd test
node scripts/render-b11-evidence.mjs   # 生成 evidence/b11/ui/*.svg、*.json 与 render-summary.json
```

本地渲染证据与未验证项见 `evidence/b11/verification.md`；抖音真机触控/帧率与平台输入由 E-09 承接。

---

# B-09 退出/离局确认（SCR-13）+ 通用二次确认（OVL-04）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.14/§5.20/§13、UI-AC-47/40/50/105、R21/R23 与 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-13 / SCR13-E01、SCR04-M05、SCR10-ST04；清档/恢复默认/主动退出规则见 `sys_design/字战三国_游戏系统设计_v2.0.md` §3.6/§6.8/§7。

## 模块

| 文件 | 职责 |
|---|---|
| `confirm.ts` | 可复用确认弹窗：场景定义（`SCR13-E01` 退出 AI 局、`quit-game`、`cancel-match`、`restore-defaults`、`clear-save` 与 `createConfirmScene` 通用 OVL-04）、布局/安全区/大字/高对比/减少动效（`computeConfirmLayout`）、Canvas 绘制（`drawConfirmDialog`）、命中测试（`hitTestConfirm`）、弹层（`createConfirmDialogOverlay`）与快捷打开函数 `openConfirmScene`/`openExitConfirm`/`openQuitGameConfirm`/`openRestoreDefaultsConfirm`/`openClearSaveConfirm` |
| `confirm-demo.ts` | 阶段 5 临时验收入口：根页「B-09 退出/确认预览」+ 实时 15s 倒计时 + 5 个场景按钮，点按打开对应 SCR-13/OVL-04 弹层并展示结果；`createConfirmDemoApp`/`bootConfirmDemoApp`，`src/main.ts` 当前启动此预览，B-02 首页接入后替换；`__confirmDemoApp__`/`__gameAutomation__` 暴露状态 |
| `index.ts` | 统一导出 |

## 口径与边界

- **SCR-13**：标题「退出本局？」；说明「本局将结束：无奖励、不计战绩、掉局不掉碎片、不清养成；本轮操作不再结算。」；按钮「继续对局 / 退出并结算」；默认焦点在「继续对局」（仅描边，不写进按钮文字）；退出为 `sem/danger` 描边危险按钮（非实底）；遮罩内显示调用方 `remainingSeconds()` 提供的实时「剩余 Ns」胶囊，≤5s 标紧急。打开弹层不暂停底层页面/回合倒计时。
- **OVL-04**：同一卡片与按钮位置，仅按场景切换文案与语气：危险（退出游戏/清档）描边、非危险（恢复默认/取消匹配）用 `action/primary` 主按钮；全部预置默认焦点在取消/继续。通用自定义用 `createConfirmScene({ title, message, confirmLabel, cancelLabel, tone, defaultAction, dismissible })`。
- **交互**：确认/取消按钮、点遮罩、系统返回均单次结算并关闭；`dismissible=false` 时遮罩/返回不关闭，仅按钮结算；点击卡片空白不误触；所有按钮高 88、宽 ≥88，卡片宽 ≤590 且在安全区内。
- **边界**：只触发 `onConfirm` / `onCancel(reason)` / `onResolve(event)` 回调，**不实现**退出、清档、恢复默认或离局结算业务状态，`confirm.ts` 不导入 `core/`、平台宿主、存档或网络/支付/奖励模块，不使用定时器；`src/main.ts` 仅挂载 `confirm-demo.ts` 临时预览（用于抖音开发者工具验收 SCR-13/OVL-04），B-02 首页完成后替换。
- **复用**：B-02 主界面系统返回用 `openQuitGameConfirm`；B-05 设置页用 `openRestoreDefaultsConfirm` / `openClearSaveConfirm`；C-09 局内/离局用 `openExitConfirm(app, theme, { remainingSeconds })`；B-08 取消匹配用 `openConfirmScene(app, theme, "cancel-match")`。

## 使用示例

```ts
import { openExitConfirm } from "../view/pages/index.ts";

openExitConfirm(app, theme, {
  remainingSeconds: () => matchState.remainingSeconds, // 调用方权威倒计时，弹层不暂停
  onConfirm() {
    // C-09：确认后转离局结算；本单不实现业务状态
  },
  onCancel(reason) {
    // reason: "cancel" | "mask" | "back" | "dismiss"，回到原状态
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/confirm.test.mjs
npm.cmd test
node scripts/render-b09-evidence.mjs   # 生成 evidence/b09/ui/*.svg、*.json 与 render-summary.json
```

本地 Canvas→SVG→Edge 无头 PNG 证据与未验证项见 `evidence/b09/verification.md`；抖音开发者工具/真机画面与业务状态接入由 B-02/B-05/C-09/C-10/E-09 承接。

---

# B-01 启动/加载页（SCR-00）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-00（`SCR00-LD01`/`LD02`/`LD03`/`LD05`）、`ui_design/字战三国_UI设计规格_v0.1.md` §0.11/§0.16/§5.1/§5.21/§12.1/§12.7（R19/R24 · D-04）与 `sys_design/字战三国_游戏系统设计_v2.0.md` §8.9。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/boot/constants.ts` | 状态/文案/时长常量：最短 3s、进入延迟 300ms、5s 无弹窗窗口、三号信息标识标签与「待发行提供」、健康忠告全文、加载/失败/版本不兼容文案、辅助错误码 |
| `src/core/boot/loader.ts` | `runBootLoad({ resources, save })`：汇总资源加载与存档加载结果，映射失败/版本不兼容状态 |
| `src/core/boot/model.ts` | `createBootModel`：启动状态机（loading → failure/version_incompatible 或 routing → entered）、固定路由 SCR-01、不自动播音乐、弹窗时间窗 |
| `src/view/pages/boot.ts` | 布局/绘制/命中、适龄占位解析（复用 `core/compliance`）、`createBootPage` / `openBootPage` |

## 口径

- **LD01**：品牌插画预留区（240×120 虚线）→「字战三国」→ 三号信息标识三格（标签固定，值均「待发行提供」，不伪造编号）→ 健康忠告全文 → 适龄「适龄提示 · 待发行合规确认（8+/12+ 复核）」（不写死 8+，上线替换平台/CADPA 标准图标与文案）→ 循环加载条（无百分比）+「加载中…（最短展示 3s，完成后自动进入）」。
- **时间**：加载提前完成也等满 3s；满 3s 且加载完成后再等 300ms 自动进入；`routing` 态即 `SCR00-LD05`；加载失败/版本不兼容立即切换。
- **LD02**：主信息=可行动原因，错误码为辅助小字（`E-102` 资源；`S-102`/`S-103` 存档读取/损坏，本地辅助码待确认）；「重试 / 返回」；通用失败不出现「升级」。
- **LD03**：独立分支「版本不兼容」，提示升级或迁移失败并明示「不会覆盖旧存档」；未来版本存档读取零写入。
- **LD05 / 首启路由（F-14）**：加载完成（最短 3s + 300ms）后固定进入 `SCR-01` 主界面，不再按教学进度跳转 `SCR-11`；仅经 `onRoute` 回调输出目标，不自行弹窗；首 5 秒 `allowPopups=false` 且 `autoPlayMusic=false`；加载/路由期间返回键被吞掉。
- **边界**：页面不导入抖音宿主、不播放音频；资源/存档由 `src/main.ts` 注入（`createDouyinResourceHost` + `RUNTIME_RESOURCE_MANIFEST`、`createSaveStore`）；`src/main.ts` 已启动本页，`onRoute` 暂只输出路由目标与 `__gameAutomation__` 状态，真实跳转待 B-16/B-02 页面落地后接入。

## 使用示例

```ts
import { createBootPage } from "../view/pages/index.ts";
import { runBootLoad } from "../core/boot/index.ts";

const page = createBootPage({
  load: () =>
    runBootLoad({
      resources: loader,
      save: saveStore,
    }),
  onRoute(event) {
    // event.route === "SCR-01"（固定）
  },
  onBack(event) {
    // 失败/版本不兼容态的「返回」或系统返回
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/boot.test.mjs
npm.cmd test
node scripts/render-b01-evidence.mjs   # 生成 evidence/b01/ui/*.svg、*.json 与 render-summary.json
```

状态帧 PNG、验收用例映射与未验证项见 `evidence/b01/verification.md`；抖音真机、平台标准适龄图标与后续路由联调由 C-12/E-09/B-16/B-02 承接。

## B-06 个人信息（OVL-06；UX-05 v0.2 方案 B）

- **文件**：`src/core/profile/index.ts`（只读资料视图、状态行/来源小字派生、昵称校验与本地改名提交）、`src/view/pages/profile.ts`（OVL-06 方案 B 浮层卡、顶部锚定改名面板、卡内滚动与命中）、`src/platform/types.ts` / `src/platform/clipboard.ts` / `src/platform/douyin/index.ts` / `src/platform/local/fake.ts`（平台剪贴板能力）、`src/game/runtime.ts` + `src/view/pages/home.ts`（首次打开解析身份并会话缓存、`onCopyText` 接线）、`tests/profile.test.mjs`。
- **布局**：保留居中浮层卡（x=45/w=660，右上 × 88×88、底部关闭 88）；卡内固定状态行 → 身份行（首字头像/昵称/来源小字/改名 100×88）→ 玩家 ID 完整 + 复制 100×88 → 三指标战绩条（场次/胜场/胜率 + 右上「段位 · 天梯未开放」仅一次）→ 收集进度 3 行真实比例 → 协议占位行（「用户协议 / 隐私政策」+ 右「待接入」，无 `›`）→ 脚注「卸载或清除应用数据后进度不可恢复。」。默认 750×1334（safeTop=174/safeBottom=32）卡 45,178,660×1075、`maxScroll=0`；大字 1.25×+高对比卡高 1120、状态行 59、内部滚动 `maxScroll=195`（固定头/状态/关闭不动）。
- **状态行**：默认「仅本地展示，不采集额外隐私」；无存档「无本地存档，使用默认资料」/ 身份拒绝失败 `view.identityNotice` / 协议占位「协议正文待接入，当前为占位」warning；复制成功「玩家 ID 已复制」success；复制失败「复制失败，请稍后重试」/ 改名校验或写档失败 / 键盘不可用 failure；均无自动消失计时、无位移、无弹窗/toast。
- **改名**：顶部锚定面板（x=45, y=186, w=660，按钮 y=526–614，位于估算键盘区上方）；打开即调 `onRequestTextInput`（平台键盘），草稿与 `n/12` 实时；相同昵称改为内联提示并停留「新昵称不能与当前昵称相同」（不再静默关闭）；长度/字符/敏感词/写档失败内联 + 状态行 failure；成功关闭并更新昵称/首字头像/状态行 success；取消/遮罩/系统返回不改名并作废旧输入 token；规则保持 2–12 字符、中文/字母/数字、敏感词过滤、只写本地、不扣资源。
- **复制玩家 ID**：`onCopyText(text)` 页面选项回调（页面不导入/直调 `tt.*`）；复制完整 `player_id`（含 `local_` 前缀）；无回调/返回 false/抛错/拒绝一律按失败；平台层 `PlatformClipboardApi.setText` 包装 `tt.setClipboardData`，错误码 21000/20000/20001 → failed、104179/104180/104190/104194 → no_permission；不读取剪贴板。
- **协议占位**：整行可点；传 `onOpenAgreement` 时交由调用方，未传时仅固定状态行显示「协议正文待接入，当前为占位」；无跳转/弹窗/位移。
- **身份接线（Q7）**：不启动/首屏主动授权；首次打开 OVL-06 时由 runtime 调用既有 `createPlatformCapabilities(...).resolvePlayerIdentity({ nickname })`，会话内缓存结果（含失败/拒绝，后续打开不再调起）；`home` 与局内入口复用同一结果并 `applyPlatformIdentity`；成功显示平台昵称与「等级 — · 平台昵称已授权」（头像仍首字占位），拒绝/失败显示本地资料与状态行 warning，仍可正常游戏/改名/复制。
- **明确不做**：不改存档 schema/统计口径/解锁数据/昵称规则/敏感词默认数据源；不重加「存档版本」；不加载平台头像图片、不做头像更换/称号/排行/清档/账号；不接真实协议正文/客服/分享/云存档；不新增弹窗/toast/自绘键盘。
- **验证**：`npm.cmd run typecheck`、`node --test tests/profile.test.mjs`、`npm.cmd test`、`npm.cmd run build:douyin`、`npm.cmd run package:check`；本地实现渲染：`node scripts/render-ux05-impl.mjs` 生成 `evidence/ux05/impl-*.svg/.png/.state.json` 与 `ux05-impl-render-summary.json`（Edge 无头 PNG）；旧 `evidence/b06/ui/*` 为历史过期证据。
- **未验证项**：真机/抖音开发者工具、胶囊与圆角、原生键盘实际高度/遮挡、平台剪贴板权限/宿主自动 toast、`tt.getUserInfo` 授权弹窗/拒绝回调、平台头像加载、60fps 均为**未验证**。

---

# B-12 科技三选一（SCR-06）+ 已选科技只读（SCR-05i）+ 科技详情（OVL-05）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.6.6/§5.7/§12.3/§12.4（UI-AC-22~28、49、72、97）、`ui_design/字战三国_UI状态表_v0.1.csv` SCR-06（T01–T07）/SCR-05i（V01–V02）/OVL-05（TD01）、`sys_design/字战三国_游戏系统设计_v2.0.md` §4/§6.7/§8.6 与 `sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §3.6/§6.7/§8.9。

## 模块

| 文件 | 职责 |
|---|---|
| `src/view/pages/tech.ts` | `createTechSession`：对接 C-07（`drawTechOffer` / `setProvisionalTech` / `previewTechChoice` / `confirmTech` / `closeTechPanel` / `commitTechOnLock` / `resolveTechDeadline`）并记录提示与最近结算；`buildTechOfferModel` / `buildTechDetailModel` / `buildTechCardView` 将科技配置转为名称、方向·等级、收益、对象短标签、默认项、暂选/已确认/禁用与升阶替换说明；`computeTechChoiceLayout` / `drawTechChoicePanel` / `hitTestTechChoice` 实现 SCR-06（三卡横排 224×240、默认角标、暂选朱红 3px 描边、已确认锁定、关闭≠确认、池不足/空池、共用倒计时、顶部信息条）；`computeTechDetailLayout` / `drawTechDetail` / `hitTestTechDetail` 实现 OVL-05（方向·等级/档位变化/差值/叠加/时长/生效/默认项说明，点空白或 × 收起，确认按钮只确认当前卡）；`createTechChoicePage` / `openTechChoicePage`，暴露 `handleDeadline()` / `handleLock()` / `openDetail()` / `closeDetail()` / `reopen()` |
| `src/view/pages/tech-readonly.ts` | SCR-05i 只读弹层：`buildSelectedTechViews`（只取 `selected`，按已确认顺序，不读 `offer`）、`computeTechReadonlyLayout`、`drawTechReadonly`、`hitTestTechReadonly`、`createTechReadonlyPage` / `openTechReadonlyPage`；标题「已选科技」+「已生效科技 · N 项」、条目名称/方向·阶/效果/适用对象/已生效、明确空态「暂无已生效科技」、底部「只读查看 · 关闭返回备战」+「关闭」按钮；×/关闭/点空白/系统返回均仅关闭 |

## 口径与边界

- SCR-06 是候选三选一：仅第 3/6/9 轮（提供给 `openRound` 的 round 由 C-07 校验）；默认项取抽牌结果 `defaultOptionId`（首版为通用族牌），卡面「默认」角标与「默认项：未选时自动采用」说明，不把默认项当作已拥有。
- 点击卡片=暂选（仅预览，不产生收益、不改资源/CD-07 即时效果）；点「确认科技」按显式选择→暂选→默认项确认；已确认后其他卡禁用且不可改选；重复确认不重复应用。
- 关闭面板（× 或系统返回）只调用 `closeTechPanel` 并标记 `panelClosed`：不确认、不放弃、保留暂选、不改调用方提供的共用倒计时；`reopen()` 恢复暂选与面板。
- 超时/提前锁定：`page.handleDeadline()` / `page.handleLock()` 调用 C-07 `resolveTechDeadline` / `commitTechOnLock`，分别提示「已自动确认暂选科技：X」「已应用默认项：X」「已随锁定确认暂选科技：X」「已随锁定应用默认项：X」，并通过 `onResolve` 输出 trigger/applied/usedProvisional/tech 供 C-09 原子提交与资源生效；已确认后重复超时/锁定不重复应用、不重复派发 `onResolve`（本地可测的联动接口，完整 C-09 状态机与计时归属仍由 C-09 承接）。
- 升阶只展示替换：`档位变化` 显示「当前 T1 → T2（替换旧档）」，`差值` 显示较当前档净差（如 +6%）；`config.family`/`rowForTier` 驱动，不硬编码效果值；未拥有显示「未拥有 → T1」。
- OVL-05 由卡片右下「详情 ›」（88×88 热区）或长按卡片打开，不改变暂选；×/点空白/系统返回仅收起；详情内「确认科技」确认该卡并收起；已确认后打开详情为只读（按钮「已确认」禁用）。
- SCR-05i 只列已生效科技且不展示候选/不改选/不写科技状态；空态明确显示「暂无已生效科技」与空态说明，不显示任何候选科技名称。
- 可访问性：关闭/详情/确认按钮热区 ≥88×88，`closeHitRect`/`closeButton` 高 88；倒计时 ≤5s 警告色；大字模式卡高 276、面板与详情按安全区收敛；高对比走 B-00 令牌；减少动效不引入新动画。
- 边界：不接抖音宿主/网络/服务端/微信/支付/广告/云存档；不修改 `src/main.ts`；`src/view/pages/prep.ts` 的「技」入口仍发出 `tech` 动作，由 C-09/B-02 在 `onAction` 中根据 `offer`/`confirmedOptionId` 打开 `openTechChoicePage` 或 `openTechReadonlyPage`。

## 使用示例

```ts
import { createTechChoicePage, createTechReadonlyPage } from "../view/pages/index.ts";

// 备战页 onAction type === "tech"：有未确认 offer 打开三选一，否则打开只读已选
const page = createTechChoicePage({
  config,                 // createTechConfig(tables)
  state: techState,       // C-07 SideTechState（由 C-09/会话持有）
  round: 6,
  stream: streams.tech("player"),
  tables,                 // 可选：用于 units 名称解析对象短标签
  prepScene,              // 可选：复用备战背景
  remainingSeconds: () => matchRemainingSeconds(),
  onResolve(event) {
    // C-09：以原子事务应用 event.tech（applyTechResourceEffects / 下一轮军费 / 护盾）
  },
  onClose() {
    // 返回备战
  },
});
// C-09 到点 / 提前锁定：
page.handleDeadline(); // or page.handleLock();

const readonly = createTechReadonlyPage({
  techState,
  tables,
  prepScene,
  onClose() { /* 返回备战，不重置倒计时 */ },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/tech-ui.test.mjs
npm.cmd test
node scripts/render-b12-evidence.mjs   # 生成 evidence/b12/ui/*.svg、*.json 与 render-summary.json
```

本地 Canvas→SVG→Edge 无头 PNG 证据与未验证项见 `evidence/b12/verification.md`；抖音开发者工具/真机画面、触控与字体由 E-09 承接，C-09 状态机/计时联调由 C-09 承接。

---

# B-05 设置页（SCR-10）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.11/§12.6/§12.7（R12/R19/R21，UI-AC-38/39/61/64/68）与 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-10（`SCR10-ST01`–`SCR10-ST06`）、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §3.8/§8.14、`字战三国_游戏系统设计_v2.0.md` §3.8。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/settings/index.ts` | 设置项定义与默认值（`music/sfx/vibration=true`，`reduced_effects/large_text/high_contrast=false`）、分组/行/状态 ID 常量、U17 延长倒计时待确认口径与音频切后台脚注文案、纯函数偏好读写、`commitPreferenceChange`（写存档 `settings`，失败返回降级记录且不改存档）、`commitRestoreDefaultPreferences`（只重置 6 项偏好，保留养成/碎片/战绩/`help_seen`/`feedback`/`version`） |
| `src/view/pages/settings.ts` | SCR-10 页面：分组列表（声音/反馈/画面/可读性/帮助与提示/其他）、开关/分段选择/整行动作/只读信息行、1px `line/list` 实色分隔线、滚动与拖拽防误触、88 高触控行、安全区与大字体重排、高对比/简化动效即时主题、恢复默认复用 B-09 `restore-defaults` 确认框、版本与占位入口、失败降级记录、`createSettingsPage` / `openSettingsPage(app, options)` |
| `tests/settings.test.mjs` | 11 项单测：定义与 U17 非控件、偏好提交与恢复默认不动养成、即时生效/持久化/跨会话恢复/音频振动同步、恢复默认二次确认、局内不暂停倒计时、保存/音频/振动/入口失败降级、占位入口、布局安全区/大字/高对比/滚动可达、AppShell 集成、本地边界静态检查 |
| `scripts/render-b05-evidence.mjs` | 6 个状态帧 SVG/JSON（`evidence/b05/ui/*`） |

## 口径与边界

- 设置项即时生效、跨局保留：全部写入本地存档 `settings`（`music/sfx/vibration/reduced_effects/large_text/high_contrast`），不新增存档字段、不改存档格式；`large_text/high_contrast/reduced_effects` 即时重建页面主题并触发 `onPreferencesChange`。
- 音频与振动实际播放由 A-02/C-12 接口承接：页面只通过 `audioService.setSettings({music,sfx})` 与 `vibrationService.setEnabled(vibration)` 同步开关状态，不直接调用平台宿主音频/振动 API；服务异常写入 `degradeRecords`。
- 恢复默认二次确认复用 B-09 `restore-defaults` 场景（OVL-04）；确认后只重置上述 6 项偏好，`help_seen`/`feedback`/`version` 与碎片、解锁、阵容装备、战绩、教学、首胜标记、已结算对局 ID 全部保留。
- 局内打开不暂停倒计时：页面无定时器，`countdownPaused` 恒为 `false`；调用方可传 `remainingSeconds` 只读读取，状态 `stateId=SCR10-ST02`（局外为 `SCR10-ST01`）。
- U17「延长倒计时 +5s」未拍板：不进入交互设置行、不提供开关，只在「帮助与提示」组以非交互说明文字展示；`header` 音频切后台策略作为脚注展示（切后台暂停全部音频、回前台恢复音乐且不重播短音效、iOS 静音键跟随平台）。
- 帮助与提示下为整行 88px 列表项「联系客服 ›」「用户协议 / 隐私政策 ›」；协议正文/客服入口为占位，未接入法务正文或平台 IM，点击默认提示占位，支持 `onOpenCustomerService`/`onOpenAgreement` 回调。
- 版本行只读展示存档 `settings.version`（默认 `v2.0`）；意见反馈/个人信息入口支持回调，默认提示占位；不伪造反馈链路或隐私数据。
- 内容高度在 750×1334 下超过首屏，支持拖拽滚动与滚动条，滚动到任意位置均可达全部行且命中坐标随滚动更新；行高 88、分段热区 ≥88；不引入网络/服务端/微信/支付/广告/云存档。

## 使用示例

```ts
import { openSettingsPage } from "../view/pages/index.ts";

openSettingsPage(app, {
  saveStore,                 // createSaveStore(...)，已 load 或由页面首次 load
  context: "lobby",          // 局内传 "in_game"，倒计时由调用方继续推进
  audioService,              // A-02 createAudioService(...) 可选
  vibrationService,          // A-02 createVibrationService(...) 可选
  onPreferencesChange(prefs, theme) {
    // 调用方按 theme 重绘其他页面
  },
  onOpenProfile() {
    // B-02 接入 openProfilePage(app, ...)
  },
  onOpenAgreement() {},
  onOpenCustomerService() {},
  onOpenFeedback() {},
  onBack(source, state) {
    // source: "title" | "system"；返回后自动 popPage
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/settings.test.mjs
npm.cmd test
node scripts/render-b05-evidence.mjs   # 生成 evidence/b05/ui/*.svg、*.json 与 render-summary.json
```

本地 Canvas→SVG→Edge 无头 PNG 证据与未验证项见 `evidence/b05/verification.md`；B-02 主界面/局内入口接线、抖音真机画面与真实平台音频/振动/客服回调由 E-09 与对应接入承接。

---

# B-02 首页/主界面（SCR-01）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §0.8/§0.9/§0.10/§0.11/§5.2/§13.1（U41/U42/U43/U49/U50）、`ui_design/字战三国_UI状态表_v0.1.csv` SCR-01（SCR01-M01–M11）与 `sys_design/字战三国_游戏系统设计_v2.0.md` §3.2。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/home/index.ts` | SCR-01 常量/状态 ID/文案、状态行纯函数 `buildHomeStatusLine`（首访/回流/无合法阵容/配置缺失/玩家 3s）、基础态判定 `resolveHomeBaseStateId`、`evaluateHomeLoadout`、原因条静默日志模型、天梯/侧边栏占位口径、5s 无弹窗窗口 |
| `src/core/home/reference.ts` | 资料/百科只读模型（兵种/阵法/科技 + 空态；F-15 去掉地图；UX-06 新增兵种结构化 `stats`、阵位展示串去坐标、科技 `一阶/二阶/三阶` 阶名、`referenceEmptyDescription` 按 Tab 空态与 `referenceTierLabel` helper） |
| `src/view/pages/home.ts` | `computeHomeLayout`/`drawHome`/`hitTestHome`/`createHomePage`/`openHomePage`：SCR-01 v0.3 底锚定布局（品牌/状态行/模式组）、顶栏在抖音胶囊下方且设置贴右无胶囊占位、胶囊/安全区/左列/占位/底栏复用、3s 状态行、子页导航 |
| `src/view/pages/reference.ts` | `computeReferenceLayout`/`drawReference`/`hitTestReference`/`createReferencePage`/`openReferencePage`：资料/百科只读页与空态；UX-06 方案 A：居中标题、带计数 Tab、兵种属性卡、阵位卡（去坐标，默认 2 列/大字 1 列）、科技方向分组两行、内容区起滑/当前 Tab 回顶/6px@734 滚动条、按 Tab 空态 |
| `src/config/loaded-tables.ts` | 运行时校验并加载 16 张冻结配置表（`src/main.ts` 使用） |
| `tests/home.test.mjs` | 19 项单测：状态/底锚定布局/宿主胶囊场景/安全区/大字/高对比/减少动效/命中/状态行 3s/配置缺失/底栏语义/导航闭环/返回确认/空态/边界 + UX-06 百科模型/几何/空态/交互用例 |

## 口径与边界（UX-03 方案 C v0.3）

- 9 条状态：M01 默认、M02 回流、M03 无合法阵容、M04 天梯未开放、M05 选人机、M06 玩家禁用、M07 系统返回、M08 资料/百科、M09 左列展开/收起。F-14（方案 A）已移除强制教学状态 M10/M11、顶栏「教程」入口与 SCR-11/SCR-01c 路由；旧档 `teaching` 字段保留兼容但不参与路由/解锁。
- **抖音胶囊位置（v0.3 修正）**：系统胶囊位于顶部安全区（y≈0–88，约 148.5×60 @x586.5），`safeTop = topStart = max(rawTop, capsule.bottom + 8)`；顶栏从胶囊下方开始，个人信息与设置都在胶囊下方；设置 88×88 贴右 16px（x646–734），**右侧无胶囊/避让占位、无占位文案/绘制**；`getCapsuleAwareContentRight` 仅作为异常壳胶囊与顶栏重叠时的回退。
- **底锚定布局（750×1334，safeTop≈88/safeBottom32）**：品牌「字战三国」78 居中 top500 + 分线 280×1 @570；状态行居中 y806（一行固定槽）；「选择对战模式」y854；人机/玩家仍 260×138 等大（U42 不弱化）、x109–369/381–641、y892–1030；天梯说明行居中 y1066（非交互）；左列收起把手/展开 4 入口、侧边栏占位 354×60 @y1114、底栏 110 @y1192–1302 保持；屏高增大只增大顶栏与品牌之间留白。
- **固定状态行（不弹窗/toast/不位移）**：`buildHomeStatusLine` 按优先级生成——玩家点击 3s warning「玩家对战未开放 · 首版仅支持 AI 本地对局」（`HOME_PLAYER_NOTICE_MS=3000`，到期/下一次操作/空白点击/`onResume`/`refresh`/返回清除）；配置缺失 danger「阵容数据未就绪 · 点按「人机」前往阵容」；无合法阵容 danger「阵容未就绪 · 点按「人机」前往阵容」；回流中性「已对局 N 局 · 胜 M」；首访中性「首次对局：点按「人机」开始」。顶部原因条布局/绘制/命中已移除；`notice` 仅作静默日志供运行时输出。
- 首版仅 AI 本地对局；玩家保持 260×138 同尺寸、虚线降饱和+「未开放」；天梯只显示不可点说明行「天梯未开放 · 首版仅支持 AI 本地对局」，不出现 0 分/假段位/假按钮；商城/月卡/活动复用 B-07「即将开放」空态，不摆假商品/价格/入口；侧边栏复访仅占位（U50），无奖励/任务/红点、不接入平台。
- 左列默认收起为 72×88「› 展开」把手（热区 88）；展开为 100 宽悬浮「‹ 收起」+ 商城/月卡/活动 + 独立分组资料/百科；展开/收起与模式按钮零重叠（x≤108 vs x≥109）。
- 无合法阵容/配置缺失：状态行常驻 danger 提示；点人机跳 SCR-02，不直接开局、不弹窗；存档修复后 `refresh` 恢复可开局；模式只在本会话记忆，不写存档。
- 底栏当前「对局」：在主页点击无动作（`lastAction="nav-battle-noop"`），开局只走「人机」按钮；从 SCR-02/03 点「对局」回主页（既有）。
- 系统返回/根页返回复用 B-09 `quit-game` 退出确认（OVL-04），确认/取消单次结算；进入后前 5 秒不自动打开任何弹层/公告或自动播音乐。
- 资料/百科只读（UX-06 方案 A / v0.2）：兵种/阵法/科技三个 Tab 带数量（缺失为 0、88 热区、默认兵种、切换重置滚动、点当前 Tab 回顶）；标题屏幕中心 x=375；兵种 4 张属性卡、阵法 3 张阵位卡（去坐标、默认 2 列/大字 1 列）、科技按 军事→农业→城防→通用 分组每族两行（`一阶/二阶/三阶`，去重复族名/目标）；默认内容高 700/0、671/0、1354/430，大字+高对比阵法 1209/285、科技 2175/1251；仅内容视区（y 370–1294）起滑才滚动、滚动条 6px@x=734、无惯性/无新动效；单 Tab 缺失按 Tab 文案，三类全缺保留「未取到兵种 / 阵法 / 科技配置，请返回主界面重试」；纯只读、不改数值/配置/存档/路由，不读存档；不改阵容/设置。证据：`evidence/ux06/impl-*` 与 `ux06-impl-render-summary.json`（调研/批准基线见 `evidence/ux06/reference-ux-spec-v0.2-approved.md`、`wireframe-A-*`、`current-baseline-*`）。
- 未接网络/服务端/微信/支付/广告/云存档；`home.ts`/`reference.ts` 不直接调用 `tt.*`/`wx.*`。证据：`evidence/ux03/`（8 场景实际渲染 SVG/PNG + `ux03-render-summary.json` + `verification.md`）；旧 `evidence/b02/ui/*` 为 R14 历史。

## 使用示例

```ts
import { createHomePage } from "../view/pages/index.ts";

// src/main.ts 在 B-01 onRoute === "SCR-01" 时装配：
const home = createHomePage({
  app,
  tables,                    // loadValidatedTables() 校验后的 16 张表
  saveStore,
  onStartMatch(event) {},    // B-08 匹配页接入点
  onExitConfirmed(event) {}, // 确认退出后由宿主 exitMiniProgram
});
app.replacePage(home);
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/home.test.mjs
npm.cmd test
npm.cmd run config:check
npm.cmd run assets:check
npm.cmd run test:map
npm.cmd run build:douyin
npm.cmd run package:check
node scripts/render-b02-evidence.mjs   # 生成 evidence/b02/ui/*.svg、*.json 与 render-summary.json
```

本地渲染证据与未验证项见 `evidence/b02/verification.md`；抖音开发者工具/真机画面、真实安全区/胶囊、触控与 B-08/B-16 联调由 E-09 及对应工单承接。

## B-08 对局匹配页（SCR-04a/04b，AI 即时匹配版）

- `src/core/matchmaking/index.ts`：SCR-04 状态/文案常量（`SCR04-M01`–`M05`、帧 `SCR-04a/04b`）、AI 即时匹配时长（800–1500ms，默认 1500ms）与成功帧 2 秒自动进入、玩家阵容按 `generals` 名称解析、AI 阵容默认从配置启用武将确定性抽取（`aiSeed` + `ai.draw` 派生流，独立于 C-09 对局随机流实例）、失败原因与归一化。
- `src/view/pages/match.ts`：`computeMatchLayout`/`drawMatch`/`hitTestMatch`/`createMatchPage`/`openMatchPage`。上下镜像双方阵容（上对手/下我方，同宽同结构，3 槽；头像+武将名，只显武将名，不显装备/等级）；对手匹配中为「?／待定」，成功亮出真实首字头像+武将名；顶栏 88 返回/标题/胶囊避让，按 R16/CSV M01/M02 不渲染右上设置图标；无底部导航/模式 tab/「去调整」。
- 状态：`SCR04-M01` 匹配中（匹配环+「正在匹配对手…」+「AI 对手组建中，请稍候」+ 整行 88 次按钮「取消匹配」，取消在上层不被环动画遮挡）；`SCR04-M02` 匹配成功（F-08 v1.4 轻量版：「匹配成功」+「✓ 双方已就绪」+「我方 敌」头像与 VS + 唯一实底朱红「进入战斗」+ 倒计时环；完整阵容只在纸墨对阵牌展示，不重复画阵容行、不显示跳过提示）；`SCR04-M04` 对手生成失败（原因条 +「重试/返回」）；`SCR04-M05` 取消匹配确认（复用 B-09 `openConfirmScene(app, theme, "cancel-match")`，默认焦点「继续匹配」、取消为非危险次按钮）；`SCR04-M03` 取消确认后回主界面（不扣资源、不计败，事件显式 `resourcesConsumed=false`/`lossRecorded=false`）。
- 时序：进入后 AI 即时匹配 1500ms（区间 800–1500ms，无真人等待/无匹配超时）→ 匹配成功界面停留 1000ms（`reduced_effects` 300ms）→ 纸墨入场 2000ms（reduced 600ms，120ms 交叉揭示覆盖在成功界面之上；`onIntroSeal` 落印音效在入场 +420/160ms 单次触发）→ 1760/540ms 同底交接首轮备战。成功界面只认「进入战斗」按钮或自动进入（点其他区域不跳过；返回键吞掉）；纸墨入场阶段任意点击触发 160ms（reduced 80ms）淡出与镜头收尾后再 `emitEnterBattle("tap")`；点击与自动进入只触发一次 `onEnterBattle`（`source: "tap" | "auto"`）。取消确认弹层打开期间暂停匹配/自动进入计时，继续匹配后保留剩余时间；失败返回直接回主界面，不经过取消确认。
- F-08 v1.4 美术/视角/UX 修订（2026-12-25，HuangWei 批准）：推镜 `320→1500ms` 前移到位后静止定格至 1760ms；纸卡/朱印加轻投影、朱印放大去按钮化（无内描边/印泥缺角/深红边）、墨晕改暖棕 + 边缘渐晕、纸卡成员超过 5 人显示「其余 N 人」、成功界面对手头像由 `AI` 改 `敌`；`scripts/render-match-intro-evidence.mjs` 新增大字+高对比帧与跳过中帧。
- 接入：`onEnterBattle(event)` 交给宿主路由；`src/main.ts` 已把主界面 `onStartMatch` → `openMatchPage`，进入战斗事件记录 `route=SCR-05 pending B-13/B-14 integration`（备战/战斗页由 B-13/B-14 接入；避免在 B-08 提前打包 SCR-05 触发代码预算超限）；取消由页面在确认后 `app.popPage()` 回主界面并触发主界面 `onResume`。
- 边界：不接联机/网络/服务端/微信/支付/广告/云存档；不实现真人匹配、段位、假玩家昵称；不读写存档、不扣资源、不记战绩；AI 阵容生成异常仅由配置缺失或注入生成器失败触发，不伪造失败。
- 验证：`node --test tests/matchmaking.test.mjs`（14 项）覆盖布局/文案/镜像/触控热区、AI 时序与成功界面停留、成功界面仅按钮进入、入场跳过短退场、落印音效、后台恢复、取消确认/暂停/继续/确认回主界面/不扣资源不记败、系统返回、失败重试/返回、生成器确定性/异常归一化与静态边界；证据见 `evidence/f08/verification.md`、`evidence/f08/intro/`（render-summary 与帧 SVG）及 `evidence/b08/`。
- 边界与未验证：抖音开发者工具/真机画面、真实安全区/胶囊/字体、触控与 B-13/B-14/B-15 完整对局联调未验证，由 E-09/T-01 及对应页面承接。

## 使用示例

```ts
import { openMatchPage } from "../view/pages/index.ts";

// 主界面 onStartMatch 后：
const match = openMatchPage(app, {
  tables,
  playerGeneralIds: event.selectedGeneralIds, // 来自主界面存档合法阵容
  aiSeed: 20261219,                          // 可选，默认 20261219
  onEnterBattle(enterEvent) {
    // 进入战斗：立即(src="tap") 或 2s 自动(src="auto")
    // main.ts 当前记录 route=SCR-05；B-13/B-14 接入 C-09 与备战/战斗页
  },
  onCancelMatch(cancelEvent) {
    // 确认取消或失败返回；已回主界面，不扣资源不计败
  },
});
```

取消确认复用 B-09：`openConfirmScene(app, theme, "cancel-match")`（SCR-04c / `SCR04-M05`）。

## B-13 锁定等待（SCR-07，F-16 起无公开结果帧）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` `SCR07-W01`（F-16 删除 `SCR07-W02`）、UI 设计规格 §5.8、开发规格 §3.6/§6.3 与 C-09 `src/core/match` 公开快照。

| 模块 | 职责 |
|---|---|
| `src/core/reveal/index.ts` | 状态/文案常量（`SCR07-W01`、`已锁定`、`等待对手…` 等）、`resolveLockRevealStateId`、`buildLockRevealView`：仅基于 `PublicMatchSnapshot` 输出等待视图、双方锁定状态、墙血/比例、己方待入场数；F-16 已移除公开结果数据与 `SCR07-W02`；不接触私有状态 |
| `src/view/pages/lock-reveal.ts` | `computeLockRevealLayout`/`drawLockReveal`/`hitTestLockReveal`/`createLockRevealPage`/`openLockRevealPage`：SCR-07 等待布局、绘制、命中、页面时序（AI 1s 后锁定并直接进入战斗，无 reveal 等待）、返回退出确认 |
| `tests/lock-reveal.test.mjs` | 10 项：等待视图可见性/布局矩阵/命中、AI 对手路径（1s 后直接战斗）、重进等待页、AI 先锁路径、SCR-13 退出确认、modal 背景、F-16 静态边界（无结果文案/无公开状态） |

### 口径

- 等待帧（`SCR07-W01`）：仅显示「已锁定」+ 双方锁状态（「己方 已锁定」/「对手 准备中…」或「对手 已锁定」）+「锁定后不可再操作」+ 底部 72px「等待对手…」；不响应备战操作区点击。
- F-16 变更：移除 `SCR07-W02` 公开结果帧、「本轮结果」三行摘要、`跳过展示`/88px 活区与 2s Reveal 等待；AI 锁定后直接进入战斗（战斗页 0.5s 入场淡入，不展示数据、不阻断输入、不计入 13s/130 tick）。
- 等待数据仅来自 C-09 `getState()` 公开快照（`walls`/`battlefield`）；不读 `getSideState`/`getSideResourceState`/`getSideTechState`，不显示私有兵营、金币、科技选项或操作回放。
- AI 对手路径：`createLockRevealPage` 在 `lock_wait` 且 AI 未锁定时按 `aiLockDelayMs`（默认 1000ms，与 C-09 `AI_LOCK_DELAY_AFTER_PLAYER_MS` 同源）调用 `lock("ai")`；等待起点取快照中进入 `lock_wait` 的真实时间，前后台切换不重置。C-09 本身也会在玩家锁定（手动或超时）满 1000ms 后自动锁定 AI 并直接开始战斗，页面延迟锁定作为兜底；也支持外部先锁 AI（玩家锁定后直接进入战斗、无等待帧）。不实现 AI 决策/行动。
- 返回/系统返回：复用 B-09 `openExitConfirm`（`SCR13-E01`）；取消回到等待帧，确认后 `abort("quit")` 生成 `aborted/quit` 结果并回退页面；事件 `onExitConfirmed` 供宿主接结算路由。
- modal 呈现（运行时使用）：`presentation="modal"` 时只绘制备战背景，不叠「已锁定」弹窗（F-13）；`onEnterBattle` 在 `lock_wait→battle` 转移时只触发一次，宿主据此路由到 B-14 战斗页。

### 使用示例

```ts
import { createMatch } from "../core/match/index.ts";
import { openLockRevealPage } from "../view/pages/index.ts";

const match = createMatch({ tables, matchSeed: 20261219 });
match.start(clock);
// 备战完成并由 B-10/B-11 调用 match.lock("player", clock) 后：
const page = openLockRevealPage(app, {
  controller: match,
  tables,
  now: () => clock,
  aiLockDelayMs: 1000,
  onEnterBattle(event) {
    // AI 锁定后直接进入战斗：host 路由到 B-14 战斗页
  },
  onExitConfirmed(event) {
    // event.result.outcome === "aborted" / reason === "quit"
  },
});
```

### 验证

```powershell
npm.cmd run typecheck
node --test tests/lock-reveal.test.mjs
npm.cmd test
node scripts/render-b13-evidence.mjs   # 生成 evidence/b13/ui/*.svg、*.json 与 render-summary.json
npm.cmd run build:douyin
npm.cmd run package:check
```

本地渲染证据与未验证项见 `evidence/b13/verification.md`；抖音开发者工具/真机画面、真实安全区/胶囊、触控、与 B-10/B-14/C-08 联调未验证，由 E-09/T-01 承接。

## B-14 战斗页（SCR-08）+ 单位详情（OVL-02）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR08-B01~B09 / OVL02-U01、`ui_design/字战三国_UI设计规格_v0.1.md` §5.9/R14/R17/R19/R22/R23/U26/U35、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §5.1/§5.8/§5.9/§6.1 与 C-05/C-06 事件。

### 模块

| 文件 | 职责 |
|---|---|
| `src/core/battle/index.ts` | SCR-08/OVL-02 状态/文案/尺寸常量；`buildBattleView(record, tables, {elapsedMs|tickIndex})` 从 C-05 tick 状态与 C-06 阵法事件生成 token/阵法/墙带/播报/徽标/受伤点/状态标签；`buildBattleUnitDetail(view, unitId, tables)` 生成 OVL-02 详情（含武将编制、缺员原因、建议、成阵半径 3 hex）；`classifyInjury`；`visibleBattleBroadcasts`/`visibleFormationBadges`/`formationBadgeAlpha`；`buildBattleFormationDefs` 读取冻结 formations/formation_slots |
| `src/view/pages/battle.ts` | `computeBattleLayout`/`drawBattle`/`hitTestBattle`/`hitTestBattleUnit`/`createBattlePage`/`openBattlePage`、`buildBattleDetailRows`；20×30 六边格战斗绘制、18/13px LOD、上下墙带、成阵连线与徽标、顶部播报、3 级受伤点、武将血条、缩放二级面板、OVL-02 详情卡、72px 状态条、回合结束过渡、退出确认与事件回调 |
| `tests/battle.test.mjs` | 9 项：真实 C-05/C-06 记录映射、LOD 99/100/120、布局矩阵与详情避让、绘制文本/禁用项、点选/长按/关闭/重叠优先/缩放与平移、播报上限与成阵清缺员、真实 C-09 对局回放与回合结束、SCR-13 退出确认、静态边界 |
| `scripts/render-b14-evidence.mjs` | 7 帧本地渲染证据 `evidence/b14/ui/*.svg`、`*.json`、`render-summary.json`（PNG 由 Edge 无头生成） |

### 口径与边界

- **只读自动战斗**：页面消费 `controller.getBattleRecord(round)` 的 `ticks` 按 `elapsedMs` 播放 tick 快照（100ms/tick）；不修改对局状态、不提供倍速/暂停；`onBattleFinished` 在 `record.endedAt + 800ms`（回合结束 72px 过渡条后）仅触发一次，交宿主路由 B-15/回合检查；`src/main.ts` 未接入（与 B-13 相同，避免阶段 8 并行子单改动主入口）。
- **LOD**：在场 `on_field` token 数 ≥100 时 `18→13px`、受伤点 `10→7px`；不删单位、不改战果；LOD 下阵名/散阵只进顶部汇总播报（最多 3 条，2400ms 消隐）。100/120 压测视图来自合成 `BattleRecord` 夹具（非真机帧率验证）。
- **状态与受伤口径**：受伤点为 `hp<maxHp` 时 `ratio>0.6` 轻伤 / `>0.3` 中伤 / 其余重伤（设计文档未给数值阈值，待确认）；「接敌」由当前 tick `attacks` 攻击者集合推导，其余未成阵为「行军」（C-05 未直接暴露 engaged，待确认）；散阵播报按 C-06 `scatter` 原文映射，缺员明细/建议按五类；首版无拒马/地形效果/城门指示/队列角标。
- **缩放**：右侧 88×88「缩放 1.0×」二级入口（不压墙带/倒计时），展开＋/⌂/－ 各 88；范围 1.0–1.6、步进 0.1、⌂ 复位清平移；单指平移按图界钳制；缩放不改变单位命中判定（88 热区按基础坐标，重叠最近优先）。
- **OVL-02**：锚定选中单位（空间不足移到底部，始终在敌/己墙带之间且不遮倒计时）；× 48 可视 + 88 热区、点空白关闭、长按保持；普通单位血条仅选中/详情时显示，武将常显；阵亡单位保留墓碑快照并显示「阵亡」。
- **边界**：不接网络/服务端/微信/支付/广告/云存档；不调用 `getSideState`/`getSideResourceState`/`getSideTechState`。

### 使用示例

```ts
import { openBattlePage } from "../view/pages/index.ts";

// B-13 onEnterBattle 或宿主进入战斗时（C-09 已处于 battle）
const battle = openBattlePage(app, {
  controller: match,
  tables,
  now: () => clock,
  onUnitSelect(event) { /* overlayId: "OVL-02" */ },
  onZoomChange(event) { /* zoom 1.0-1.6, expanded, panX/panY */ },
  onRoundEndStart(event) { /* SCR08-B08 过渡开始 */ },
  onBattleFinished(event) {
    // 0.8s 后一次；event.record/result/reason/outcome 供 B-15 结算或下一回合
  },
  onExitConfirmed(event) {
    // event.result.outcome === "aborted" / reason === "quit"
  },
});
```

### 验证

```powershell
npm.cmd run typecheck
node --test tests/battle.test.mjs
npm.cmd test
node scripts/render-b14-evidence.mjs   # 生成 evidence/b14/ui/*.svg、*.json 与 render-summary.json
npm.cmd run build:douyin
npm.cmd run package:check
```

本地渲染证据与未验证项见 `evidence/b14/verification.md`；抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控/帧率、100/120 真实模拟压测、与 B-08/B-10/B-11/B-13/B-15 主流程联调未验证，由 E-09/T-01 承接。
## B-16 教学页（SCR-11a/b，已由 F-14 方案 A 移除）

> **F-14（2026-12-23，HuangWei 确认方案 A，JYKJ-115）**：首启强制教学已移除。`src/core/tutorial/`、`src/view/pages/tutorial.ts`、SCR-11/SCR-01c 路由与入口、`tests/tutorial.test.mjs`、`scripts/render-b16-evidence.mjs`、`evidence/b16/` 已删除；启动加载完成直接进入 SCR-01。轻量引导保留备战页「规则」弹窗与页内常驻非阻塞提示行（`src/view/pages/prep-rules.ts` / `prep.ts`）；存档 `teaching` 字段与 `core/meta` 教学 API 保留仅作旧档兼容。当前验收改见 TC-TUT-01~03、UI-AC-41/127 与 `evidence/f14/verification.md`。

## B-15 结算页（SCR-09）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` `SCR09-S01`–`SCR09-S06`、`ui_design/字战三国_UI设计规格_v0.1.md` §5.10/§0.12 R20（U47/U52）、`sys_design/字战三国_游戏系统设计_v2.0.md` §3.7/§7/§8.7、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §3.7 与验收用例 `TC-RES-01/02`、`TC-SAVE-05`、`TC-META-03`、`UI-AC-36/37/40`。

### 模块

| 文件 | 职责 |
|---|---|
| `src/core/result/index.ts` | SCR-09 状态/文案常量、`buildResultView`（胜/负/平/离局结果、判定原因、城墙余量、关键成阵、奖励行聚合、首胜/池空、失败摘要、详细数据、新解锁队列）、`resolveResultStateId`、`buildResultReasonLabel`、`acknowledgeResultUnlock`/`skipResultUnlocks` |
| `src/view/pages/result.ts` | `computeResultLayout`/`drawResult`/`hitTestResult`/`createResultPage`/`openResultPage`：SCR-09 布局、绘制、命中与页面状态；首次进入经 C-10 `settleMatch` 按 `matchId` 幂等结算；再来一局/返回主界面/前往图鉴事件；详细数据展开、ⓘ 加成说明、新解锁弹窗 |
| `tests/result.test.mjs` | 12 项：胜负平离局视图、失败摘要公开事实、胜利碎片/首胜/解锁进度与不展示概率权重、非胜不展示未获得碎片且不改养成、池空静默、重复进入幂等、解锁队列逐条确认/跳过/返回不阻塞、5 偏好×3 安全区布局矩阵、页面交互/命中、AppShell 集成、静态边界 |
| `scripts/render-b15-evidence.mjs` | 7 帧本地渲染证据 `evidence/b15/ui/*.svg`、`*.json`、`render-summary.json`（PNG 由 Edge 无头生成） |

### 口径与边界

- 胜利：顶部「胜利」+ 判定原因（如「拆墙胜利 · 第 8 回合」）、城墙余量与关键成阵、奖励区展示获得碎片（同名合并 ×N、`进度 n/N · 可解锁/已解锁/距解锁还差 X 片`）、首胜额外 +1；战败/平局显示「本局无碎片奖励」且不展示任何未获得碎片；离局显示「中途退出、无奖励、不计战绩」「掉局不掉碎片、不清养成」。
- 奖励文案按 U52 取 A：主屏仅「奖励含随机加成」+ ⓘ，完整说明「基础掉落 + 额外概率，不代表固定掉率」仅在 ⓘ 提示；不展示 30% 概率/权重/具体加成数值，不新增录屏/激励视频入口（U47）。
- 「再来一局」为唯一主按钮 96，事件携带当前模式与已保存阵容交宿主进入 SCR-04（不直接跳初始化、不再二次确认）；「返回主界面」次按钮 88；「去图鉴」为奖励卡内 `查看新解锁 ›`（有新解锁时才出现），打开新解锁弹窗后「知道了」逐条确认、「一键跳过」清空、「前往图鉴」回调 `onOpenDex`、「关闭」保留队列；弹窗打开时系统返回直接跳过队列并返回主界面，不阻塞。
- 详细数据默认收起，点「查看详细数据 ›」展开伤害/承伤/成阵/拆墙贡献（数据由宿主注入，缺数据时显示「暂无详细数据」）；U16 仍为待确认条目。
- 幂等：页面首次创建通过 C-10 `meta.settleMatch` 按 `matchId` 结算一次；同一 `matchId` 再次进入返回 `duplicate=true`，不新增碎片/胜场/首胜/历史，页面显示「本局奖励已结算，不重复发放」且不展示碎片行。
- 边界：不接网络/服务端/微信/支付/广告/云存档；不调用私有对手状态；`src/main.ts` 未接入（与 B-13/B-14 相同策略，交阶段 9 收口/主流程接入）。

### 使用示例

```ts
import { openResultPage } from "../view/pages/index.ts";

// B-14 onBattleFinished / 主动退出后进入结算：
const resultPage = openResultPage(app, {
  result,                    // C-09 MatchResult（outcome/reason/round/rewardsEligible/…）
  matchId: "match_20261220_001",
  matchSeed,
  walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
  wallRatios: { player: 4200, enemy: 0 }, // 兼容 C-10 wallRatios
  meta: metaService,         // C-10：按 matchId 幂等结算，重复进入不重复发奖
  mode: "ai",
  selectedGeneralIds: ["gen_guanyu"],
  keyFormations: ["青龙偃月阵"],
  details: { damageDealt: 3200, damageTaken: 2800, formationsFormed: 1, wallContribution: 3100 },
  onReplay(event) {
    // 进入 SCR-04 匹配页，沿用 event.mode 与 event.selectedGeneralIds
  },
  onReturnHome(event) {
    // 回主界面（碎片/解锁/设置保留）
  },
  onOpenDex(event) {
    // 打开 SCR-03 图鉴
  },
});
```

### 验证

```powershell
npm.cmd run typecheck
node --test tests/result.test.mjs
npm.cmd test
node scripts/render-b15-evidence.mjs
npm.cmd run build:douyin
npm.cmd run package:check
```

本地渲染证据与未验证项见 `evidence/b15/verification.md`；抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控、主流程端到端联调由 E-09/T-01 承接。


---

# B-05 / UX-04 设置页（SCR-10，R27 轻量整理版）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.11 / §15 R27、`ui_design/字战三国_UI状态表_v0.1.csv` SCR10-ST01–ST10、已批准规格 `evidence/ux04/settings-ux-spec-v0.2-approved.md`。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/settings/index.ts` | 6 组定义与行顺序（「其他」组：版本、意见反馈、个人信息 / 隐私、恢复默认末位）；状态行文案常量（默认/占位/失败/降级/恢复成功失败）；保留 `commitPreferenceChange` / `commitRestoreDefaultPreferences` 与 6 个偏好键/默认值，不改存档 schema |
| `src/view/pages/settings.ts` | SCR-10 布局/绘制/命中/页面状态机：标题居中 x=375；固定页内状态行（高 56/大字 71，左文案+局内右「剩 N 秒」，无自动消失/不位移）；组间 12px；占位行右侧「待接入」无 `›`；恢复默认末位 `sem/danger` 粗体无 `›`；版本行读 `clientVersion` 显示 `v<version>` 或 `—`（不读存档 `version`/`config_version`）；保留 OVL-04 恢复默认确认、仅重置 6 项偏好；占位点击仅更新状态行（无跳转/弹窗/toast）；局内每帧读取 `remainingSeconds` 且不暂停不重置 |
| `src/app/version.ts` + `esbuild.config.mjs` | 构建期读取 `package.json.version` 注入 `__APP_VERSION__`；`APP_VERSION` 供 `home.ts` / `runtime.ts` 打开设置时传 `clientVersion`（未注入时 `—`） |
| `src/view/pages/home.ts` / `src/game/runtime.ts` | 最小接线：`openSettings` / `openInGameSettings` 传入 `clientVersion` |

## 口径与边界

- 方案 A「轻量整理版」：保留无框分组列表、88px 行高、6 个偏好控件；不新增「玩法与规则说明」、清档/账号、音量滑杆/画质档/延长时间。
- 状态行优先级：操作反馈（占位/保存失败/恢复结果）覆盖显示直到下一次反馈；无反馈时若 `persistence="memory"` 显示降级文案，否则显示「设置即时生效，自动保存」；无自动消失计时、不产生布局位移。
- 局内倒计时：`N = max(0, ceil(remainingSeconds))`；N≤5 `sem/danger` 粗体，N>5 `text/secondary` 常规；`remainingSeconds==null` 不显示；左侧文案宽度按公式扣除倒计时；`countdownPaused=false`，不暂停/重置。
- 占位三行：联系客服 / 用户协议 / 隐私政策 / 意见反馈，右侧「待接入」（caption）、整行可点，点击仅状态行提示；个人信息 / 隐私保留原名并打开 OVL-06。
- 版本行：`package.json` → `v0.1.0`；不可得 `—`；不读 `settings.version`、不显示 `config_version`。
- 恢复默认：保留 OVL-04「恢复默认设置？」二次确认（默认焦点取消、遮罩/返回取消不改设置）；确认仅重置 6 项偏好并保留养成/碎片/战绩/`help_seen`/`feedback`/`version`。
- `evidence/b05/ui/*` 为旧版历史证据（含已移除的延长倒计时说明/旧版本展示），**已过期，不作为新版依据**；现行证据见 `evidence/ux04/impl-*.png|svg|state.json`、`ux04-render-summary.json`、`verification.md`。

## 验证

```powershell
npm.cmd run typecheck
node --test tests/settings.test.mjs
npm.cmd test
npm.cmd run build:douyin
npm.cmd run package:check
node scripts/render-ux04-evidence.mjs   # 生成 evidence/ux04/impl-*.svg|state.json 与 ux04-render-summary.json
```

本地渲染证据与未验证项见 `evidence/ux04/verification.md`；真机胶囊/圆角/字体/触控手感/倒计时读数与 60fps 未验证，由真机自测/T-01 承接。
## F-21 UI 口径

- 对局回合上限统一来自配置 `rounds_total=12`：顶栏/备份/科技/战斗/匹配/断线/结算等显示「第 N/12 回合」，无「/10」残留；科技页仍只在第 3/6/9 回合开放三选一。
- 备战页不再把新出战单位直接摆进部署区/城门口；新单位留在待出城队列，战斗中按 `order_key` 从每方 4 格城门依次出城（每门每 tick 至多 1 个）。符合阵法条件的编队在主将城门前 staging 位置成阵后整体出城。
- 城门格由每方 2 格改为 4 格（全场 8 格），地图数据与渲染以 `map.gateCells(side)` / `map.entryCells(side)` 为准。



---

## D-06 与科技优化实现同步（v2.1.0，2026-12-27）

- 数据源：`sys_design/字战三国_数据表_v2.0.xlsx` 已更新为 31 个工作表（25 张配置表 + 6 张说明/参考表），仓库副本与设计目录一致；`config/schema.json` 升级为 `configVersion=2.1.0`，`config:build` / `config:check` 通过，内容摘要见 `config/runtime.json`。
- 数据口径：9 兵种（新增重盾兵/戟兵/弩兵/重骑兵/冲车，轻骑兵保留 `unit_qibing`）、9 条兵种特性、`unit_progression` 0–5★；15 武将（蜀/魏/吴各 5）、`general_progression` 0–5★、15 条固有技（`activation=always`，成阵/散兵均生效）；15 阵法 / 82 槽位（`required_unit_id` 具体兵种；小阵 6 个 3–4 槽 maintain=0、大阵 9 个 5–8 槽 maintain=4；成阵光环 +10%，槽位小阵 30%、大阵 25%）；30 件装备全部改为 12 类机制被动（取消 attack_pct/hp_pct）；13 族 39 行科技（修补→`wall_regen_per_round` 80/150/260，扩军→`hp_pct` 5%/10%/16% `tag:all`，破城→`wall_damage_bonus_pct` 20%/35%/55% `tag:siege`）；共享姓氏字「曹/夏/侯/孙」`general_id=NULL` 由 `name_recipes` 多将引用；`drops_unlocks` 45 行（15 将初始解锁，30 装备碎片阈值 2/权重 0.03，旧 4 件保持原阈值/权重）。
- 新增参考表：`battle_modifiers` 39 行（结算顺序/叠加/上限/取整/状态重置）、`ai_params` 37 项（运行时 35 项，2 项与 mode_params 去重）、`acceptance_metrics` 28 项；均进入配置生成物，可在 `config/generated/tables/` 追溯。
- 战斗实现：单位伤害按 BM-S1–S5 顺序（基础伤害→攻击方加成加算一次取整→受击方减伤加算、总减伤上限 80%→单次上限取最严→至少 1→不屈/击杀触发）；攻墙按 BM-S6（`attack×coef`→`wall_damage_pct`→`wall_bonus_pct+wall_damage_bonus_pct` 合并乘区→加固减伤→先护盾后墙血）；修补在第 4–12 回合准备开始修复（最多 9 次）；首击/首御/不屈/精准/冲锋/游骑/追击/突进状态随实体持久化并进入 tick 摘要与回放；张飞击退使用确定性随机流。
- 存档与结算：`save_version=2`，新增 `progression.unit_stars/general_stars/tokens`；旧 v1 存档经迁移补默认 0★/0 兵符；普通局兵符产出 胜 3/平 1/负 1/首胜 +2（每 matchId 幂等）；回放 openingSnapshot 记录装备与星级，重演摘要一致。
- AI：接入 `ai_params`（信息边界、独立随机流、玩家锁定后 1s 锁定、决策顺序、科技权重与并列按 optionId 升序、首版不主动置换）；保留 F-21 规则（首局 AI 仅关羽、科技回合仅确认科技+锁定、12 回合/3 科技回合/4 门格/先成阵再出城）。
- F-21 不回退：`rounds_total=12`、科技回合 3/6/9、每方 4 格城门、首局 AI 仅关羽、科技回合 AI 无备战动作、先成阵再出城与 6 tick 成形兜底均保持；既有回归测试全部通过。
- 待确认：Q12（总减伤 80%/单次上限取最严/攻墙增伤合并乘区/不屈多来源取最高/追击不叠层）已按可调配置实现并登记；Q13（AI 权重/选将/验收门槛）按表建议初值接入，需 30 seeds 与试玩校准；Q14（12 回合经济总量口径，`gold_10_round_total=168` 为 10 回合历史值）未改口径。
- 验证：`npm.cmd run config:build`、`config:check`、`typecheck`、`test`、`build:douyin`、`package:check` 通过；新增 `tests/d06-rules.test.mjs` 覆盖数据行数、兵种特性、星级、共享字、装备机制、固有技、科技新效果、修墙次数、存档迁移、兵符与回放确定性；30 seeds 验收采集见交付评论/证据目录。
- 未验证：抖音开发者工具/真机画面与触控、真机性能、真人试玩手感、平台权限/键盘；UI 兵符/星级独立展示控件未新增（沿用现有数据驱动列表/详情，存档与结算数据已就绪）。


---

## G-03 兵符/武将碎片升星与每★+4%成长（v2.1.1，2026-12-27）

- SCR-03 武将/士兵详情：在既有属性与特性内容下方增加「星级成长」卡片，读取 `general_progression` / `unit_progression`、存档 `general_stars` / `unit_stars` / `tokens` / `fragments`。兵种消耗兵符，武将消耗对应武将碎片（如关羽消耗 `frag_guanyu` 并显示「关羽碎片」）；默认显示「当前加成：生命 +N% · 攻击 +N%」、下一星加成（或已满星）、本次升星消耗、当前余额与「升星 · 消耗 N 兵符/关羽碎片」按钮；按钮 88px 热区。
- 交互：默认态不显示「点击升星后需二次确认」；点击升星后同区域内直接替换为「确认升星 · 消耗 N 兵符/关羽碎片」+「取消」，不弹窗、不自绘键盘、不新增自动消失 toast；取消、点击面板其他区域、关闭、切换详情或切 Tab 均退出确认态；`expectedStar` 防止连点重复扣费。
- 失败/边界：余额不足内联「兵符不足，还差 N」或「关羽碎片不足，还差 N」且不改存档；5★ 显示「已满星」且无升星按钮；配置缺失/非法星级/非法目标显示「配置未就绪」或禁用；写档失败保留升星前内存与 A/B 槽存档并内联失败提示；升星成功刷新详情、图鉴卡片星级与余额。
- SCR-09 结算页：普通对局且结算已应用、非重复、无错误时，在奖励区显示「兵符 +N」与「当前余额 M」；教学局、离局、未应用、结算失败、重复结算不显示兵符数值。数值仅取 `settlement.tokenAward`。
- 本地渲染证据：`evidence/g03/` 现 16 组 SVG/PNG（默认、确认、余额不足、成功、满星、大字高对比、阵容列表/滑动/兵种面板/详情、图鉴士兵详情、图鉴武将详情、结算胜利/失败）与摘要；真机触控、字体度量、胶囊/圆角避让及性能待真机验收。

## G-02 兵种池固定 6（v2.1.3，2026-12-27）

- 配置：`sys_design/字战三国_数据表_v2.0.xlsx` 的 `barracks` 表改为 `unit_pool_min=6`、`unit_pool_max=6`；`config/schema.json` 升级为 `configVersion=2.1.3`，`config:build` / `config:check` 生成并绑定内容摘要 `119af1d0e463652a2710295584391da4309333397fb5ce7a2f5e8b349b9b4d1a`（53 个配置产物）。
- 固定池：玩家存档与阵容页均固定选择 6 个互不重复的已启用兵种，按配置顺序保存；取消一个后可换入一个，满 6 时继续选择会被拒绝；`SideResourceState.unitPool=[]` 仅保留为旧回放/全 9 兼容路径。未选兵种字继续从征兵、置换与姓名保底有效池过滤，逐字权重保持 `16/8/4`。
- 概率口径（3 将共 7 个姓名字 + 1 农字）：固定 K=6 时单兵种字理论概率为 `10.26%`；默认 1 将（2 姓名）K=6 时为 `13.79%`。固定种子 10 万次置换抽样偏差 ≤0.3 个百分点；显式全 9 与旧有效池逐项等价。
- AI：`createMatch` 按 AI 所选武将的 `formations -> formation_slots.required_unit_id` 并集（兼容旧 `required_tag` 标签阵位），在 `units` 配置顺序中取命中的启用兵种作为 AI 池；AI 推导池不受玩家固定 6 限制（首局仅关羽=刀盾兵+弓兵），首局仅关羽、0★、AI 决策顺序与科技回合规则不变；运行时日志输出 `match unit-pool player=... ai=...` 便于追溯。
- 阵容页：`SCR-02`「兵种池」块固定显示 6 个单字兵种格（`6/6`，缺失时内联「阵法缺：…」）；选择面板保留兵种名称、0–5★、精简定位 tag、选中态与「取消 / 保存兵种池」两个 88px 操作，不显示说明段落、「草稿」前缀与「恢复全部」。默认态不渲染说明/提示，仅真实校验错误内联；面板打开时不再重绘底层列表，修复上下滑动闪屏。
- 软约束：按当前出战武将展示每个阵法所需具体兵种的覆盖状态；「按当前阵法补齐」先补足到固定 6，满 6 仍缺所需兵种时按确定规则替换最不关键的低星兵种；覆盖提示与补齐结果均不阻止保存。
- 匹配页：`SCR-04` 双方阵容卡新增「兵种」行。玩家显示已保存的 6 个单字兵种；对手匹配中显示「待定」，匹配成功后显示 AI 由阵法具体兵种推导出的单字兵种池；成功/失败/取消态沿用该显示。
- 存档：`save_version` 升至 4，新增 3→4 迁移（保留合法旧选择并按配置顺序补足 6 个）；`loadout.unit_pool` 必须恰为 6 个互不重复的已启用兵种 id；默认档与清档均写入配置前 6 个启用兵种。v1 经 1→2→3→4 迁移。
- 回放：`openingSnapshot.player/ai` 可选记录 `unit_pool`（缺省保持旧回放全 9 语义）；配置 2.1.3 下 golden replay、seed registry 与 stress fixture 已重绑新内容摘要并重算输入摘要；跨版本回放仍按既有严格规则拒绝，需由各自的冻结配置重演。
- 本地验证：`npm.cmd run config:build`、`config:check`、`typecheck`、`npm.cmd test`（615/615）、`build:douyin`、`package:check` 通过；更新 barracks/loadout/save/match/matchmaking/replay/flow-e2e/dex 等测试。
- 渲染与平衡证据：`evidence/g02/` 含 7 组 SVG+PNG 与 `g02-render-summary.json`（固定 6 单字块、精简选择面板、非法 5 个保存、按阵法补齐、大字高对比、匹配中、匹配成功）；`g02-balance-30.json` 对比旧全 9 基线与玩家固定 6/AI 推导池（平均 8.83 兵种）：两者玩家胜率均为 46.67%、AI 胜率 50.00%、平局 3.33%，目标兵种部署由 129 次升至 168 次；所有场景池外兵种字抽中 0 次且 30/30 局正常结算。
- 未验证：抖音开发者工具/真机触控、字体度量、胶囊/安全区实际观感、真人手感与 30 seeds 之外的长期平衡；以上均为 `未验证`，不据此宣称上线体验已通过。


### G-03 跟进修复（阵容滑动、间距、图鉴标签与详情格式）

- SCR-02 主列表与兵种池列表：可见行数改为包含视口底部部分行，滑动时末行始终补齐到 `listRect` 下沿；行点击/长按同时受 `listRect` 裁剪，防止越界行遮挡底栏按钮；星级与阵营标签间距 16px。
- SCR-02 武将详情：信息层级改为「阵营：X · 阵法人数：N / 生命 · 攻击 · 防御 / 姓名配方：…」，阵法加成按分号拆为逐条「阵法加成：…」和「成阵光环：…」，减少长句挤压与折行。
- SCR-03：Tab 顺序为武将 / 士兵 / 装备，标题由小兵改为士兵；详情卡片星级标题带冒号，姓名配方与阵营带冒号；士兵定位标签仅显示前排/后排 + 近战/远程（无前后排时仅显示近战/远程），兵种池选择行同步过滤。
- SCR-03 星级成长：移除默认「点击升星后需二次确认」文字；确认态直接由确认/取消按钮表达；属性缩写 HP/ATK 全部改为生命/攻击；余额不足（兵符或武将碎片）提示后不再保留可重复点击的无效升星按钮。
- 验证：`tests/loadout.test.mjs` 覆盖 16px 间距、详情文案、滚动末行补位与越界命中；`tests/dex.test.mjs` 覆盖 Tab 顺序/标题、结构化详情、标签过滤、中文加成与无提示确认态；本地证据见 `evidence/g03/` 现 16 组 PNG/SVG。

### G-03 第二轮跟进（兵种面板覆盖与武将详情对齐图鉴）

- SCR-02 兵种选择面板：编辑态面板延伸到导航栏上沿并覆盖原「保存」按钮、底栏状态与缺项横幅，底栏点击不再落到下层保存；仅保留面板内「取消」「保存兵种池」88px 操作，底部全局导航仍可见。
- SCR-02 武将详情：属性改为与图鉴一致的四格「生命 / 攻击 / 防御 / 兵力」卡片；`姓名配方 · 阵营：X` + 字牌；`领阵阵法` 金边卡片及分号换行口径与图鉴一致；装备区保持原交互。
- SCR-03 武将升星：消费币种改为 `save.fragments[general.unlock_fragment_id]`（如关羽 → `frag_guanyu`），显示「关羽碎片」并保持兵种兵符口径；消耗值仍为 4/10/20/35/60，余额不足、5★、非法星级/目标与写档失败均原子失败。
- 验证：`tests/loadout.test.mjs` 增加兵种面板覆盖原保存按钮、详情滤镜式卡片结构断言；`tests/dex.test.mjs` 覆盖关羽碎片确认/不足/余额与写档失败；`tests/meta.test.mjs` 覆盖兵种扣兵符、武将扣对应碎片且互不影响；证据 `evidence/g03/` 16 组 PNG/SVG、`evidence/g02/` 7 组重出。

### G-03 第三轮微调（阵容列表生命值）

- SCR-02 阵容列表：已解锁武将属性行在「攻/防/兵」前新增「生命」属性（读取 `LoadoutGeneralRow.hp`，例如关羽显示 `生命 260 攻 30 防 45 兵 4`）；属性项间距由 22px 收紧至 12px，常规与大字/高对比主题下均保持在右侧阵法块之前。
- 验证：`tests/loadout.test.mjs` 断言列表渲染包含 `生命 ` 与 `260`，并按 `estimateTextWidth` 校验常规/大字主题下四项属性不侵入阵法块；G-03/G-02 阵容截图同步重出。

### G-03 第四轮微调（图鉴士兵列表去属性值）

- SCR-03 士兵 Tab：首页网格卡片只显示名称、星级、定位标签（前排/后排、近战/远程）与「查看详情」，不渲染 `生命/攻/防` 等属性值；常规与大字主题统一。
- 属性数值仅在士兵详情抽屉展示，详情 `生命 / 攻击 / 防御 / 射程 / 攻速 / 移速 / 粮耗 / 攻墙系数` 八项卡片保持不变。
- 验证：`tests/dex.test.mjs` 断言列表不含属性值、仍含定位标签与查看详情入口；`evidence/g03/g03-followup3-dex-units-grid.svg/.png` 记录新列表状态。

## JYKJ-156 阵型 v2.1.6 同步（v2.1.4，2026-12-27）

- 数据源：设计表 v2.1.6 经地图设计器导出的 15 阵法 / 82 槽位（15 将位 + 67 兵种槽）已同步到仓库 `sys_design/字战三国_数据表_v2.0.xlsx`、schema/生成器与 `config/`；`configVersion=2.1.4`，`config:build` / `config:check` 通过，内容摘要 `88684c976d598b0996f167206cbc55d185d2a5600224ce759a2c1865e411aabd`（53 个配置产物）。
- 阵型口径：`formation_slots` 全部为具体 `required_unit_id`（`required_tag` 为空），每阵 1–2 种兵种；small 6 个（青龙 4、蛇矛 4、龙胆 3、刚烈 4、猛虎 3、小霸王 3；`maintain_threshold=0`）、large 9 个（八卦 7、仁德 7、魏武 7、疾风 8、金锁 7、鹰视 6、江东 7、赤壁 7、白衣渡江 5；`maintain_threshold=4`）；槽位坐标/兵种/前后排/HP·ATK 加成逐行保留导出值。设计已确认：青龙、白衣渡江、猛虎、小霸王士兵格仅经将位相连，按导出保留；全部阵整体连通、横向最宽 ≤4 格。
- 配置校验：schema `formation_slots.expectedSourceRows=82`；`FORMATION_SIZE_RULES` 校验小阵 3–4 槽且 maintain=0、大阵 5–8 槽且 maintain=4，并继续校验槽位连续、`@general` 唯一、max_total 与槽位数一致。
- 核心/AI/UI：成阵、补位、维持门槛、散阵对大阵 7 槽/8 槽（疾风阵）配置驱动；AI 固定池/兵种池覆盖改为按阵法 `required_unit_id` 推导；阵容页、阵法弹窗、图鉴参考页、战斗详情、回放/存档夹具同步 82 槽与新编制；8 槽阵法弹窗布局在逻辑画布与卡片内不越界。
- 测试：更新 `formation/loadout/match/ai/battle/hex/home/dex/config-pipeline/config-runtime/d06-rules/flow-e2e/replay-integration/test-baseline` 与坏表夹具；新增 15 阵/82 槽/6 small+9 large、8 槽疾风与 7 槽八卦/赤壁成阵/维持/散阵、全阵法部署锚点回归。
- 未验证：抖音开发者工具/真机触控与字体渲染、30 seeds 新阵型平衡采集（按 acceptance_metrics 预约，本单未重跑 30 seeds）；真机体验不据此宣称通过。

## JYKJ-171 锁定后地图观看移动（2026-12-28）

- `prep-actions.ts` 将 `cameraAllowed` 收口为 `!rulesOpen`；`locked` / `timeout` 仅禁止征兵、出战/招农、置换、锁定及长按等改动作，地图拖拽、双指缩放、双击复位继续有效；`suppressNextTap`、拖拽阈值与 `cameraOverride` 语义不变。
- `prep.ts` 保持 `lockedCoverRect` 位于底部操作区，不覆盖地图视口；规则弹层期间相机禁用、关闭后恢复；锁定提示与 `PREP_MAP_ZOOM_MIN=1 / MAX=3` 不变。
- 验证与证据：`tests/prep-actions.test.mjs`、`tests/prep.test.mjs`、`tests/flow-e2e.test.mjs` 与 `evidence/jykj171/render-summary.json`（3 组 SVG/PNG、11 项断言）；真机未验证。
