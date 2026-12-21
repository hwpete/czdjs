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

# B-11 备战页动作与字牌交互（SCR-05 子单）

对应 `ui_design/字战三国_UI设计规格_v0.1.md` §5.6.3/§6.2（R14/R23）、`ui_design/字战三国_UI状态表_v0.1.csv` SCR-05 P02–P06/P17–P25、`sys_design/字战三国_游戏系统设计_v2.0.md` §3.6/§6.6 与 `sys_design/字战三国_验收用例_v2.0.md` TC-BAR-03/04/06/07/08/13。

## 模块

| 文件 | 职责 |
|---|---|
| `src/view/pages/prep-actions.ts` | `createPrepSession`：持有 C-04 `SideResourceState`/`BarracksConfig`/随机流，封装征兵（4 金）、单击出战/招农/缺字提示、长按 400ms 换字（松手提交）、自动合成、锁定/超时只读、回合推进，生成与 B-10 一致的 `PrepSceneModel` 并记录操作历史；`createPrepActionsPage`/`openPrepActionsPage`：在 B-10 布局/绘制上接入指针手势（400ms 分界、取消/移出、滑动翻页 200ms 防误触）、规则弹层、翻页、锁定、返回与状态探针 |
| `tests/prep-actions.test.mjs` | 15 项单测：资源不误扣、随机抽样不消耗、400ms 分界、取消、自动合成、锁定不可撤销、翻页/规则/返回/滑动防误触、app shell 集成 |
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
| `src/core/boot/loader.ts` | `runBootLoad({ resources, save })`：汇总资源加载与存档加载结果，映射失败/版本不兼容/教学完成状态 |
| `src/core/boot/model.ts` | `createBootModel`：启动状态机（loading → failure/version_incompatible 或 routing → entered）、教学路由、不自动播音乐、弹窗时间窗 |
| `src/view/pages/boot.ts` | 布局/绘制/命中、适龄占位解析（复用 `core/compliance`）、`createBootPage` / `openBootPage` |

## 口径

- **LD01**：品牌插画预留区（240×120 虚线）→「字战三国」→ 三号信息标识三格（标签固定，值均「待发行提供」，不伪造编号）→ 健康忠告全文 → 适龄「适龄提示 · 待发行合规确认（8+/12+ 复核）」（不写死 8+，上线替换平台/CADPA 标准图标与文案）→ 循环加载条（无百分比）+「加载中…（最短展示 3s，完成后自动进入）」。
- **时间**：加载提前完成也等满 3s；满 3s 且加载完成后再等 300ms 自动进入；`routing` 态即 `SCR00-LD05`；加载失败/版本不兼容立即切换。
- **LD02**：主信息=可行动原因，错误码为辅助小字（`E-102` 资源；`S-102`/`S-103` 存档读取/损坏，本地辅助码待确认）；「重试 / 返回」；通用失败不出现「升级」。
- **LD03**：独立分支「版本不兼容」，提示升级或迁移失败并明示「不会覆盖旧存档」；未来版本存档读取零写入。
- **LD05 / 首启路由**：`teaching.completed=false` → `SCR-11`，`true` → `SCR-01`；仅经 `onRoute` 回调输出目标，不自行弹窗；首 5 秒 `allowPopups=false` 且 `autoPlayMusic=false`；加载/路由期间返回键被吞掉。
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
    // event.route === "SCR-11"（教学未完成）| "SCR-01"（已完成）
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

## B-06 个人信息（OVL-06）

- **文件**：`src/core/profile/index.ts`（只读资料视图、昵称校验与本地改名提交）、`src/view/pages/profile.ts`（OVL-06 个人信息浮层与改名弹窗）、`tests/profile.test.mjs`。
- **状态**：已授权（平台头像昵称）/ 未授权（本地默认）/ 无存档（默认资料，不阻塞）/ 改名中 / 改名成功 / 改名失败（长度、字符、敏感词、重复、本地保存失败）。
- **数据来源**：仅读取本地存档 `player_profile` / `meta` / `unlocked` / `save_version`；解锁进度总数来自冻结配置 `generals`、`equipment`（可注入 `tables`）。不新增统计真值，不采集手机号/真实姓名/位置/通讯录等额外隐私。
- **昵称规则**：`2–12` 字符（中文/字母/数字），敏感词过滤，重复校验；只写本地 `player_profile.nickname`，失败保留原名、提示原因、不扣资源。
- **敏感词数据源**：`DEFAULT_PROFILE_SENSITIVE_WORDS` 为本地内置最小词表（占位）；U21/D-04 未指定正式词源，待产品/合规确认后通过 `options.sensitiveWords` 注入替换。
- **待确认项**：`等级` 字段本地存档与设计均未定义具体数值，当前显示占位 `—`（不摆假数值）；平台头像图未拉取，头像以昵称首字占位展示。
- **入口**：`openProfilePage(app, options)` 供 B-02 主界面头像/设置页入口调用；点击「改名」打开输入弹窗，草稿可通过 `page.setRenameDraft()`、平台输入法回调 `options.onRequestTextInput` 或测试驱动编辑（统一 Platform 接口当前无文本输入 API，尚未接入抖音输入法）。
- **协议与隐私**：底部「协议与隐私：用户协议 · 隐私政策 ›」为占位入口，默认提示正文由法务/发行提供，支持 `onOpenAgreement` 回调。
- **验证**：`npm.cmd run typecheck`、`node --test tests/profile.test.mjs`、`npm.cmd test`、`npm.cmd run test:map`、`npm.cmd run config:check`、`npm.cmd run assets:check`、`npm.cmd run build:douyin`、`npm.cmd run package:check`；本地状态帧：`node scripts/render-b06-evidence.mjs`（生成 `evidence/b06/ui/*.svg`、`*.json`、`render-summary.json`，PNG 由 Edge 无头渲染）。
- **证据与未验证项**：`evidence/b06/verification.md`。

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
| `src/core/home/index.ts` | SCR-01 常量/状态 ID/文案、基础态判定 `resolveHomeBaseStateId`、`evaluateHomeLoadout`、原因条模型、天梯/侧边栏占位口径、5s 无弹窗窗口 |
| `src/core/home/reference.ts` | 资料/百科只读模型（兵种/地图/三阵法/科技族三阶 + 空态） |
| `src/view/pages/home.ts` | `computeHomeLayout`/`drawHome`/`hitTestHome`/`createHomePage`/`openHomePage`：SCR-01/01b/01c 布局、绘制、命中、状态切换与子页导航 |
| `src/view/pages/reference.ts` | `computeReferenceLayout`/`drawReference`/`hitTestReference`/`createReferencePage`/`openReferencePage`：资料/百科只读页与空态 |
| `src/config/loaded-tables.ts` | 运行时校验并加载 16 张冻结配置表（`src/main.ts` 使用） |
| `tests/home.test.mjs` | 14 项单测：状态/布局/安全区/大字/高对比/减少动效/命中/导航闭环/返回确认/空态/边界 |

## 口径与边界

- 11 条状态：M01 默认、M02 回流、M03 无合法阵容、M04 天梯未开放、M05 选人机、M06 玩家禁用、M07 系统返回、M08 资料/百科、M09 左列展开/收起、M10 首局强制教学未完成（仅路由守卫，正常态不可达）、M11 教学暂停态（继续教学/首局教学，人机与普通对局锁定）。
- 首版仅 AI 本地对局；玩家按钮保持 260×138 同尺寸，仅虚线降饱和+「未开放」，点击只给原因条；天梯只显示「天梯未开放」，不出现 0 分/假段位；商城/月卡/活动复用 B-07「即将开放」空态，不摆假商品/价格/入口；侧边栏复访仅占位（U50），无奖励/任务/红点、不接入平台。
- 左列默认收起为 72×88「› 展开」把手（热区 88）；展开为 100 宽悬浮「‹ 收起」+ 商城/月卡/活动 + 独立分组资料/百科；品牌与模式组按 375 居中，不与左列重叠。
- 无合法阵容：人机入口给「去配置阵容」原因条并跳 SCR-02，不直接开局；存档修复回流后恢复可开局；模式只在本会话记忆，不写存档。
- 系统返回/根页返回复用 B-09 `quit-game` 退出确认（OVL-04），确认/取消单次结算；进入后前 5 秒不自动打开任何弹层/公告或自动播音乐。
- 资料/百科只读：兵种/地图/三阵法/科技族三阶来自冻结配置，地图标注「首版无地形效果」；未取数显示「暂无资料数据」+ 返回；不改阵容/设置。
- 未接网络/服务端/微信/支付/广告/云存档；`home.ts`/`reference.ts` 不直接调用 `tt.*`/`wx.*`。

## 使用示例

```ts
import { createHomePage } from "../view/pages/index.ts";

// src/main.ts 在 B-01 onRoute === "SCR-01" 时装配：
const home = createHomePage({
  app,
  tables,                    // loadValidatedTables() 校验后的 16 张表
  saveStore,
  onStartMatch(event) {},    // B-08 匹配页接入点
  onRequireTeaching(event) {}, // B-16 强制教学接入点
  onContinueTeaching(event) {}, // B-16 暂停续教接入点
  onOpenTutorial(event) {},  // B-16 重看教学接入点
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
- 状态：`SCR04-M01` 匹配中（匹配环+「正在匹配对手…」+「AI 对手组建中，请稍候」+ 整行 88 次按钮「取消匹配」，取消在上层不被环动画遮挡）；`SCR04-M02` 匹配成功（「✓ 对手已就绪」+「我方 VS 对手」+「点击「进入战斗」立即进入 · 不点则 2 秒后自动进入」+ 唯一实底朱红「进入战斗」+ 2s 倒计时环）；`SCR04-M04` 对手生成失败（原因条 +「重试/返回」）；`SCR04-M05` 取消匹配确认（复用 B-09 `openConfirmScene(app, theme, "cancel-match")`，默认焦点「继续匹配」、取消为非危险次按钮）；`SCR04-M03` 取消确认后回主界面（不扣资源、不计败，事件显式 `resourcesConsumed=false`/`lossRecorded=false`）。
- 时序：进入后 AI 即时匹配 1500ms（区间 800–1500ms，无真人等待/无匹配超时）→ 成功帧；成功帧点击立即进入，否则 2 秒自动进入；点击与自动进入同一时刻只触发一次 `onEnterBattle`（`source: "tap" | "auto"`）。取消确认弹层打开期间暂停匹配/自动进入计时，继续匹配后保留剩余时间；失败返回直接回主界面，不经过取消确认。
- 接入：`onEnterBattle(event)` 交给宿主路由；`src/main.ts` 已把主界面 `onStartMatch` → `openMatchPage`，进入战斗事件记录 `route=SCR-05 pending B-13/B-14 integration`（备战/战斗页由 B-13/B-14 接入；避免在 B-08 提前打包 SCR-05 触发代码预算超限）；取消由页面在确认后 `app.popPage()` 回主界面并触发主界面 `onResume`。
- 边界：不接联机/网络/服务端/微信/支付/广告/云存档；不实现真人匹配、段位、假玩家昵称；不读写存档、不扣资源、不记战绩；AI 阵容生成异常仅由配置缺失或注入生成器失败触发，不伪造失败。
- 验证：`node --test tests/matchmaking.test.mjs`（10 项）覆盖布局/文案/镜像/触控热区、AI 时序与 2s 自动进入、点击立即进入去重、取消确认/暂停/继续/确认回主界面/不扣资源不记败、系统返回、失败重试/返回、生成器确定性/异常归一化与静态边界；证据见 `evidence/b08/verification.md` 与 `evidence/b08/ui/`（5 状态帧 SVG/PNG/JSON）。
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

## B-13 锁定等待/公开（SCR-07）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` `SCR07-W01`/`SCR07-W02`、UI 设计规格 §5.8、开发规格 §3.6/§6.3 与 C-09 `src/core/match` 公开快照。

| 模块 | 职责 |
|---|---|
| `src/core/reveal/index.ts` | 状态/文案常量（`SCR07-W01`/`SCR07-W02`、`已锁定`、`本轮结果`、`跳过展示` 等）、`resolveLockRevealStateId`、`buildRevealSideView`/`buildLockRevealView`：仅基于 `PublicMatchSnapshot` 与 `reveal` 公开摘要输出等待/公开视图、双方锁定状态、墙血/比例、己方待入场数、己方/对手「新兵入场/召出武将/科技选择」结果；不接触私有状态 |
| `src/view/pages/lock-reveal.ts` | `computeLockRevealLayout`/`drawLockReveal`/`hitTestLockReveal`/`createLockRevealPage`/`openLockRevealPage`：SCR-07a/07b 布局、绘制、命中、页面时序（AI 占位锁定、2 秒进入战斗）、跳过展示、返回退出确认 |
| `tests/lock-reveal.test.mjs` | 9 项：视图可见性/结果格式化、布局矩阵、等待/公开文案与命中、AI 对手路径、AI 先锁路径、SCR-13 退出确认、静态边界 |

### 口径

- 等待帧（`SCR07-W01`）：仅显示「已锁定」+ 双方锁状态（「己方 已锁定」/「对手 准备中…」或「对手 已锁定」）+「锁定后不可再操作」+ 底部 72px「等待对手…」；不显示跳过/本轮结果，不响应备战操作区点击。
- 公开帧（`SCR07-W02`）：同一容器位置显示「本轮结果」，按「己方/对手」列出三行公开结果（新兵入场按兵种计数、召出武将去重、科技选择名称+T 阶），附「只展示结果，不回放操作过程与私有兵营。」；底部 88px「跳过展示」（≥88 热区）+「展示结束自动进入战斗」；约 2 秒后 `onEnterBattle` 只触发一次。
- 公开数据仅来自 C-09 `getState()` 公开快照（`walls`/`battlefield`/`reveal`）；不读 `getSideState`/`getSideResourceState`/`getSideTechState`，不显示私有兵营、金币、科技选项或操作回放。
- AI 对手路径：`createLockRevealPage` 在 `lock_wait` 且 AI 未锁定时按 `aiLockDelayMs`（默认 1000ms，与 C-09 `AI_LOCK_DELAY_AFTER_PLAYER_MS` 同源）调用 `lock("ai")`；等待起点取快照中进入 `lock_wait` 的真实时间，前后台切换不重置。C-09 本身也会在玩家锁定（手动或超时）满 1000ms 后自动锁定 AI，页面延迟锁定作为兜底；也支持外部先锁 AI（直接进入公开态、无等待帧）。不实现 AI 决策/行动。
- 返回/系统返回：复用 B-09 `openExitConfirm`（`SCR13-E01`）；取消回到等待/公开，确认后 `abort("quit")` 生成 `aborted/quit` 结果并回退页面；事件 `onExitConfirmed` 供宿主接结算路由。
- 跳过展示：仅记录 `onSkipReveal`/`skipRequested`，不改变 C-09 2 秒 `reveal` 与之后 `battle` 流程（§5.8「跳过不改变流程」）。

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
    // 公开 2s 结束：host 路由到 B-14 战斗页（或等待中的战斗视图）
  },
  onSkipReveal(event) {
    // 仅记录跳过；流程仍按 2s 进入战斗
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
## B-16 教学页（SCR-11a/b）

对应 `ui_design/字战三国_UI状态表_v0.1.csv` `SCR11-TU01`–`SCR11-TU05`、`ui_design/字战三国_UI设计规格_v0.1.md` §5.12/§0.10/§0.15（U40/U49）/§12.6/§12.7（UI-AC-41/88/122/127）、`sys_design/字战三国_游戏系统设计_v2.0.md` §3.9/§8.5、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §3.9 与验收用例 `TC-TUT-01~03`（D-04 v2.0.1 口径）。

### 模块

| 文件 | 职责 |
|---|---|
| `src/core/tutorial/index.ts` | 6 步固定脚本定义（`TUTORIAL_STEPS`）、`createTutorial` 控制器：脚本免费发字/自动合成关羽、C-04 动作事务、C-05 `CombatEngine` 驱动入场/推进/排位中/成阵/攻墙、第 5 步成阵后生成 2 刀盾敌军波次、当前步骤快照与用错字重试、强制/重看模式、暂停/跳过、续教前缀重建；`snapshot` 暴露卡片/屯田/单位 token/墙血/阵型/完成统计（奖励恒 0） |
| `src/view/pages/tutorial.ts` | `computeTutorialLayout`/`drawTutorial`/`hitTestTutorial`/`createTutorialPage`/`openTutorialPage`：SCR-11a/b 布局、20×30 六边格战场与墙带、banner、兵营卡高亮、屯田进度、步骤 5 锁定高亮与排位中徽标、完成弹层「教学完成」、重看跳过确认「建议完成教学」、暂停/跳过入口与 88px 热区 |
| `src/main.ts` | 接入 SCR-00 首启 `SCR-11` 强制教学路由、主界面教程/继续教学、教学步骤写入 C-10 本地存档、暂停回主界面暂停态、完成/跳过/退出路由；保留阶段 8 其他页面接入 |
| `tests/tutorial.test.mjs` | 12 项：6 步脚本与完成门禁、敌军波次时序、用错字重试、步骤 4 部分重置、C-10 存档写入与重试/跳过不写进度、强制/重看/暂停/续教、布局与命中、渲染文案与暂停/跳过/返回、AppShell 替换、静态边界 |
| `scripts/render-b16-evidence.mjs` | 8 帧本地渲染证据：步骤 1–6、教学完成、重看跳过确认（`evidence/b16/ui/*.svg`/`.json`/`render-summary.json`） |

### 口径与边界

- **6 步顺序（U40/D-04）**：1 征兵推进（刀单击出战，推进 ≥2 hex）→2 招农产粮（农单击招农，田位开垦中）→3 拼名召将（关+羽自动合成后单击已集成关羽）→4 配齐编制（刀×2+弓单击出战并带到关羽 3 hex 内）→5 成阵（锁定本回合后观察排位中→青龙偃月阵生效）→6 攻墙（出现攻城伤害/破墙结算）。每步完成才推进，进度按步写入存档。
- **敌军波次**：第 1–4 步与第 5 步锁定前均无敌军；第 5 步成阵 `formed` 后才生成 2 名刀盾（`unit_daodun`）并推进，用于第 6 步攻墙。
- **操作与失败**：单击兵种字/已集成武将=出战（0 金占粮）、农民单击=招农（0 金）；教学脚本发字免费、初始金币 24（与普通局新首轮值一致，D-05）；点击空槽/征兵/长按换字/非当前步骤锁定等按「用错字」只恢复当前步骤快照并提示「用错字：已重试当前步骤，不影响普通进度」，不写普通进度、不发碎片、不改已完成步骤。
- **不限时/不计奖**：教学无倒计时；不消耗局外资源、不刷科技、不发普通碎片、不消耗首胜、不计普通战绩；完成提示「教学完成」并引导返回主界面解锁「人机」普通 AI 对局。
- **首启强制/重看**：未完成账号加载后直达 `SCR-11` 强制教学（顶栏「教学 N/6 · 强制」+「暂停教学」，无跳过）；暂停回主界面暂停态保留已完成步骤并续教；完成后从 tutorial 入口重看（顶栏「教学 N/6 · 重看」+「跳过」），重看点击跳过弹「建议完成教学」确认（继续教学/跳过），跳过不写进度不发奖。
- **边界**：不接联网/服务端/微信/支付/广告/云存档；普通局不使用教学发字脚本或隐藏补字；不修改 C-04/C-05/C-06/C-07/C-09 既有规则与配置。
- **未验证**：抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控、真机教学时序（20s 级模拟）与 B-08/B-10/B-11/B-12/B-13/B-14/B-15/B-15 端到端联调，由 E-09/T-01 承接。

### 使用示例

```ts
import { openTutorialPage } from "../view/pages/index.ts";

// main.ts：SCR-00 route === "SCR-11" 或主界面教程/继续教学
const page = openTutorialPage(app, {
  tables,
  mode: "forced", // 重看传 "replay"
  initialCompletedSteps: metaService?.getTeachingProgress()?.completedSteps ?? [],
  onStepComplete(step) {
    metaService?.completeTeachingStep(step);
  },
  onCompleted(event) {
    // 弹层已显示「教学完成」；等待 onReturnHome
  },
  onPaused(event) {
    // 回主界面暂停态（继续教学保留原步骤）
  },
  onSkipConfirmed(event) {
    // 重看跳过：回主界面
  },
  onReturnHome(event) {
    // 回主界面并解锁「人机」
  },
});
```

### 验证

```powershell
npm.cmd run typecheck
node --test tests/tutorial.test.mjs
npm.cmd test
node scripts/render-b16-evidence.mjs
npm.cmd run build:douyin
npm.cmd run package:check
```

本地渲染证据与未验证项见 `evidence/b16/verification.md`；抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控与端到端联调由 E-09/T-01 承接。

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

