# B-07 未开放占位页（SCR-15/16/17 共用模板）

本目录实现活动 / 商城 / 月卡三入口共用的「即将开放」空态模板、入口跳转与返回，对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.16–5.18 / §5.20 / §12.7（R19/R24）与 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-15/16/17。

## 模块

| 文件 | 职责 |
|---|---|
| `coming-soon.ts` | 三屏定义（SCR-15 活动 / SCR-16 商城 / SCR-17 月卡）、统一文案「即将开放」、布局计算、Canvas 绘制、命中测试、页面工厂与 `openComingSoon(app, kind)` 入口 |
| `coming-soon-demo.ts` | 三入口演示根页：活动/商城/月卡入口 → 对应空态页 → 标题栏返回/返回按钮/系统返回；`getComingSoonState()` 暴露测试探针 |
| `index.ts` | 统一导出 |

## 口径

- 三屏统一：标题栏（返回 + 页面名 + 「即将开放」角标）+ 图标 64 + 「即将开放」+ 一句说明 + 「返回」按钮。
- 文案按 D-04 统一为「即将开放」，不再出现「功能暂未实现」/「敬请期待」。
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

# B-03 图鉴装备页（SCR-03a/03b）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-03（`SCR03-D01`–`SCR03-D06`）、`ui_design/字战三国_UI设计规格_v0.1.md` §5.4/§12.2/§12.7（R14/R19/R21/R23/R24、UI-AC-08/113/129）、`sys_design/字战三国_游戏系统设计_v2.0.md` §7/§8/附录 A.4、`字战三国_开发文档_设计侧规格_v2.0.md` §3.4/§8.11、`字战三国_验收用例_v2.0.md` `TC-META-01/02/03` 与 D-04 统一口径（保留武将+装备两类图鉴）。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/dex/index.ts` | 冻结配置驱动的图鉴目录（门槛直接读取 `drops_unlocks` 并校验缺失/重复）、`buildDexEntries`（三态/碎片进度/超出值/姓名配方/阵法/装备归属与槽位/「允许留空」）、`buildDexView`（两 tab 计数/收集 n/N/提示/状态行集合）、`getDexDetail`（只读详情）、`unlockDexEntry`（纯函数解锁，仅追加 `unlocked`，保留碎片与阵容/装备） |
| `src/view/pages/dex.ts` | SCR-03 布局/绘制/命中/页面状态机：标题栏+收集、两 tab、提示行、4 列 3:4 网格、三态视觉、空态、底部全局三导航、未解锁/已拥有详情与「前往阵容」、解锁二次确认（复用 B-00 `createConfirmOverlay`）、`openDexPage(app, options)` |
| `index.ts` | 统一导出 |

## 口径与边界

- 三态统一：未解锁（虚线格+剪影「？」+碎片 n/N+「未解锁」）/ 可解锁（不放大、静态朱红 3px 描边+柔光+左上「可解锁」角标+底部「点击解锁」胶囊）/ 已拥有（墨绿「已拥有」标签与字牌、名称与进度 24px）。
- 分类仅武将/装备两 tab，各带条目计数；切换只过滤不重置碎片进度；顶栏「收集 n/N」统计全部已拥有/总数。
- 点可解锁格先弹二次确认；确认后解锁并提示「已加入可用列表」，不自动替换当前阵容或装备；未解锁只读查看，已拥有详情可「前往阵容」（通过 `onNavigate("lineup")` 暴露给导航接入方）。
- 解锁门槛来自 `drops_unlocks`，装备归属/槽位/效果来自 `equipment` 配置；多余碎片保留在存档并以 n/N 封顶显示，无丢弃入口；不展示掉落概率/权重，不实现掉落逻辑或网络能力。
- 空池/无可收集项显示统一空态（图标 64 +「暂无可收集项」+「前往阵容」）；`SCR03-D06`（旧碎片说明页）已取消，不进入状态集合、不渲染旧入口/旧图。
- `TC-META-03` 连续解锁排队属结算奖励流（C-10/B-15），本单未实现；资料页 4 兵种/3 阵法/地图信息/科技族数值不在本单范围。
- 冻结配置当前每 tab 最多 2 行、4 行可见范围内容纳全部条目；未实现拖拽滚动（后续配置增多超过 4 行时需补滚动/分页）。

## 使用示例

```ts
import { openDexPage } from "../view/pages/index.ts";

openDexPage(app, {
  tables,            // config/generated/tables/*.json 组成的数据表
  saveStore,         // createSaveStore(...)
  initialTab: "general",
  onNavigate(target) {
    // target: "lineup" | "battle"；"dex" 仅提示当前已在图鉴页
  },
  onBack(source) {
    // source: "title" | "system"；返回后自动 popPage
  },
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/dex.test.mjs
npm.cmd test
node scripts/render-b03-evidence.mjs   # 生成 evidence/b03/ui/*.svg 与状态 JSON
```

本地渲染证据与未验证项见 `evidence/b03/verification.md`；抖音开发者工具/真机画面、字体与返回键由 E-09 承接。

---

# B-04 阵容与装配页（SCR-02）+ 阵法详情（OVL-07）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` SCR-02/OVL-07a/b/c、`ui_design/字战三国_UI设计规格_v0.1.md` §5.3/§5.20/§12.7（UI-AC-111/128）与 `sys_design/字战三国_游戏系统设计_v2.0.md` §2.1/§3.3、`字战三国_开发文档_设计侧规格_v2.0.md` §3.3/§8.6–8.8。

## 模块

| 文件 | 职责 |
|---|---|
| `src/core/loadout/index.ts` | 配置目录（武将/阵法/装备/槽位）、局前校验与缺项提示、槽位替换/交换、上下阵、装备装配守卫（跨将/跨栏/同件共用禁用、留空合法）、列表行模型、三阵法加成文案与 ally/enemy axial 槽位视图 |
| `src/view/pages/loadout.ts` | SCR-02 布局/绘制/命中、固定出战行、阵营筛选、列表行、未解锁剪影+碎片、缺项横幅+回退默认、底部已选/保存并返回、全局三导航、长按详情与装备装配、存档写入与重启恢复、`openLoadoutPage(app, options)` |
| `src/view/pages/formation-modal.ts` | OVL-07a/b/c 三阵法详情弹窗：各自 axial 六边格、真实加成、镜像/半径注记、56 可视/88 热区关闭、点空白/✕ 收起不改阵容 |

## 口径与边界

- 阵容槽固定 3 槽（`max_selected_generals` 来自冻结配置），三将平等、无站位字/出战中角标；少于 3 将允许保存，缺项由主界面人机入口拦截（B-02）。
- 装备按 `allowed_general_id` 限制，武器/盔甲各一栏、可留空；禁止跨将/跨栏/同件共用；不静默替换缺项阵容，显示缺项并支持「回退默认」。
- 冻结配置 `generals` 无阵营字段；当前三将的界面阵营标签由 `GENERAL_FACTION_DISPLAY` 临时映射（蜀），未知武将显示「未定」，不伪造魏/吴/群数据。
- OVL-07 数值与站位全部来自冻结配置 `formations`/`formation_slots`，敌方槽位用 C-01 `mirrorSlotOffset` 镜像 `(-dq,-dr)`；不出现「示意/XXX/数值待定」。
- 列表行不显示粮耗/等级；装备标签折叠到长按详情；真机画面由 E-09 承接。

## 使用示例

```ts
import { openLoadoutPage } from "../view/pages/index.ts";

openLoadoutPage(app, {
  tables,            // config/generated/tables/*.json 组成的数据表
  saveStore,         // createSaveStore(...)，已 load 或由页面首次 load
  onSaved(loadout) {},
});
```

## 验证

```powershell
npm.cmd run typecheck
node --test tests/loadout.test.mjs
npm.cmd test
node scripts/render-b04-evidence.mjs   # 生成 evidence/b04/ui/*.svg 与状态 JSON
```

本地渲染证据与未验证项见 `evidence/b04/verification.md`；抖音开发者工具/真机画面、字体与六边形抗锯齿由 E-09 承接。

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
| `src/view/pages/prep.ts` | SCR-05 主框架：顶部 88 信息条（返回/技/置、回合·阶段、倒计时）、20×30 折峡回阵战场框（600 格静态填充无格线、上下墙带血值/比例、己墙带右端待入场 N、18/13px token 与武将血条+装饰金环）、100 高屯田行（四态与右上角每回合 +N 粮胶囊）、308 高操作区（金/粮+页码胶囊+常驻提示行+兵营 2 页×6 格 106×106+征兵/规则/锁定）、状态帧覆盖（P01–P25 可显示项、F01–F04）、锁定/超时只读遮罩、原因提示条；`computePrepLayout`/`computePrepLayoutForScene`、`drawPrep`、`hitTestPrep`、`createPrepPage`/`openPrepPage`、`createDefaultPrepScene`、`resolvePrepCardVisual` |
| `src/view/pages/prep-rules.ts` | SCR-05j 征兵规则与概率弹层：`buildPrepRulesModel(tables, selectedGeneralIds)` 按冻结配置权重（兵种 16/姓名 8/农 4，姓名字按已选武将）实时计算三段百分比；`computePrepRulesLayout`、`drawPrepRulesModal`、`hitTestPrepRules`（×(88×88)/关闭/空白返回备战） |

## 口径与边界

- 仅展示与本地 UI 状态（翻页、规则弹层、输入命中与动作回调）；**不实现动作事务**：征兵/换字/招农/出战/锁定/科技/设置/返回均通过 `onAction(event)` 交给 B-11/B-12 等接入，页面不改金币、粮食、兵营、屯田状态。
- 竖屏预算：顶部 88 + 战场框 860（舞台 570×760，scale 0.7917 + 屯田行 100） + 操作区 308 + 运行时安全区（示例 44+34）= 1334；安全区由平台 `safeArea` 实时换算，insets 更大时压缩战场不压热区。大字模式兵营卡高切 120（106 宽不变），高对比/减少动效走 B-00 令牌；≤5s 倒计时为静态警告色+加粗+描边（无脉冲）。
- 兵营 12 格 = 2 页×6，页码胶囊两格视觉 48×44、热区各 88×88 恰好相接不重叠、间距 40；点按或横滑翻页且页码同步，翻页不清空另一页；横滑结束 200ms 内不触发卡牌动作。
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
