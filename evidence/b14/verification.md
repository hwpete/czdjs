# B-14 战斗页（SCR-08）+ 单位详情（OVL-02）验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-82（B-14，父任务 JYKJ-44 / CZDJS-0008，阶段 8）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `d7b5b3c` + 阶段 8 未提交改动
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（`SCR08-B01`~`B09`、`OVL02-U01`）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.9 SCR-08 战斗 / §5.9.3 OVL-02 / R14/R17/R19/R22/R23、§0.15 U26/U35、§12.1/§12.2/§12.7、UI-AC-31/32/34/48/55/60/83/99/100/121/126）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-08a / SCR-08b / OVL-02 帧）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§5.1 地图与城门、§5.8 逻辑占格与 LOD、§5.9 竖屏信息密度、§6.1 顶层状态机）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§5.1 地图、§6.1 阵法槽位/镜像、§6.3 公开可见性）

## 结论

本地验证范围 **通过**。按 SCR-08/OVL-02 与 v2.0 系统设计交付自动战斗页面、战斗视图模型与单位详情：

- **SCR08-B01 自动战斗**：顶栏 88（返回 `‹`、`置` 各 88×88 位于左侧、回合/阶段胶囊、右侧战斗剩余时间，内容右缘 ≤550 胶囊避让）；战场 720×960 折峡回阵 20×30 六边格（静态不画格线、无地形效果/拒马/城门指示/队列角标）；敌/己墙带叠在 row 0–1/28–29 显示血值、比例与己方「待入场 N」；token 18px（拥挤 LOD 13px），己方圆形底座、敌方方形底座，武将同尺寸 + 2px 装饰金外环 + 常显血条；普通单位血条默认隐藏，仅选中/长按（OVL-02 打开期间）临时显示；底部 72px 只读状态条「自动战斗中 · 不可操作」+ `tick N · 剩余时间`，无倍速/暂停。
- **SCR08-B02/B03 成阵与散阵**：复用 C-05/C-06 `formationEvents`；`formed` 时绘成阵站位连线（青铜线 + 淡金光晕）、阵名徽标（常驻 1.2s 后 300ms 淡出）与顶部汇总播报「成阵：<阵名>」；`scatter`/`advice` 生成「散阵：<原因>」「建议：<下一步建议>」顶部播报（最多同时 3 条，2400ms 消隐）；LOD 拥挤时仅顶部汇总、不画原地徽标。
- **SCR08-B05 拥挤 LOD**：按在场 `on_field` token 数 ≥100 切换 `18→13px`，受伤点 `10→7px`；不删除单位、不改编队/战果；100/120 压测视图与渲染保留全部 token。
- **SCR08-B08 回合结束过渡**：战斗到点/最后 tick 结算完成后底部 72px 显示「回合结束」`800ms`（0.6–1.0s 内），随后仅触发一次 `onBattleFinished`（含 round/result/reason/outcome/record），由宿主路由去回合检查/结算（B-15）。
- **SCR08-B09 血条与受伤点**：3 级受伤点（轻伤黄圆/中伤橙菱/重伤红三角，颜色+形状双编码）画在 token 右上角；详情同步显示轻/中/重伤；普通单位血条默认隐藏、武将常显。
- **OVL-02 单位详情**：点选/长按单位（88 热区，重叠按离触点最近优先）打开；详情卡锚定选中单位（右侧空间不足放左侧，上下空间不足移到底部，始终夹在敌/己墙带之间且不遮顶部倒计时/墙带）；显示名称/类型（己方·武将/单位）/攻防/血量/射程/状态（行军/接敌/排位中/成阵/散阵/阵亡）/受伤/阵法；武将额外显示领阵、所需编制（来自冻结 `formation_slots`，如 `武将×1 + 刀盾兵×2 + 弓兵×1`）、当前缺员原因（五类：缺兵种/距离不足/接敌/槽位受阻/补位失败）、下一步建议、成阵半径 `3 hex`；右上显式 `×`（48 可视 + 88 隐形热区），并支持点空白关闭与长按保持到点关闭；选中单位高亮并临时显示血条。阵亡单位保留墓碑快照，阵亡后详情状态转为「阵亡」。
- **缩放（UI-AC-121）**：右侧常驻 88×88「缩放 1.0×」二级入口（不压上下墙带/倒计时）；展开显示 ＋/⌂/－ 各 88×88；范围 1.0–1.6、步进 0.1、⌂ 复位并清平移；缩放后单指平移按图界钳制；缩放不改编队/战果与单位命中判定（命中按基础坐标 88 热区）。
- **退出**：返回按钮/系统返回复用 B-09 `openExitConfirm`（SCR-13 `SCR13-E01`）；取消留在战斗，确认后 `abort("quit")` 生成 `aborted/quit` 并 `popPage()` 回宿主页。

## 变更范围

新增：

- `src/core/battle/index.ts`：SCR-08/OVL-02 文案与状态常量、`buildBattleView`（消费 C-05 `CombatTickResult`/`CombatState` 与 C-06 `formations`/`formationEvents`、`BattleRecord`）、`buildBattleBroadcastTimeline`/`visibleBattleBroadcasts`/`visibleFormationBadges`/`formationBadgeAlpha`、`buildBattleUnitDetail`、`classifyInjury`、`buildBattleFormationDefs`（冻结 `formations`/`formation_slots`/`units`/`generals` 名称与编制）、`tickIndexForElapsed`、`resolveBattleStateId`；不读 `getSideState`/`getSideResourceState`/`getSideTechState`。
- `src/view/pages/battle.ts`：`computeBattleLayout`/`drawBattle`/`hitTestBattle`/`hitTestBattleUnit`/`createBattlePage`/`openBattlePage`、`buildBattleDetailRows`、事件类型（state/back/settings/unit-select/unit-detail-close/zoom/round-end/battle-finished/exit-confirmed）；`onBattleFinished` 供宿主接入 B-15/回合检查。
- `tests/battle.test.mjs`（9 项）。
- `scripts/render-b14-evidence.mjs`。
- `evidence/b14/ui/`（7 帧 SVG/PNG/JSON + `render-summary.json`）。
- `evidence/b14/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 `battle.ts` 与 `core/battle/index.ts` 导出。
- `package.json`：`test:unit` 追加 `tests/battle.test.mjs`。
- `README.md`、`src/view/pages/README.md`：追加 B-14 章节。

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/match/*`、`src/core/combat/*`、`src/core/formation/*`、`src/core/save/*`、`src/platform/*`、`config/*`、`src/assets/*`、其他页面与阶段 8 兄弟子单文件；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/battle.test.mjs` | 0 | tests 9, pass 9, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 422, pass 422, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,247,307 bytes, package sha256 `c3df1f5d1867b74b66a5b11aa2787cd61f31e78e75808d57f9a2df070bba639d`；`game.js` 772.4kb / 791,039 B，低于 800,000 B 代码预算） | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,247,307 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b14-evidence.mjs` | 0 | `{"outDir":"evidence/b14/ui","count":7}` | `evidence/b14/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头截图（本地 SVG→PNG） | 0 | 7 张 PNG 均为 750×1334 | `evidence/b14/ui/*.png` |

## 状态帧与验收用例映射

| 状态 ID / 用例 | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR08-B01` 自动战斗 / `UI-AC-83` | `SCR-08a-SCR08-B01.svg/png/json` | 本地通过（真机未验证） | 顶栏 88/返回与置 88/胶囊避让 ≤550；720×960 20×30 六边格无格线/无地形/无拒马/无城门队列；墙带血值+比例+待入场 0；武将金环+常显血条+成阵连线+阵名徽标+顶部播报；三级受伤点；缩放 1.0× 二级入口；底部 72px 自动战斗/无倍速/无暂停 |
| `SCR08-B02/B03` 成阵/散阵播报 / `UI-AC-32`/`UI-AC-60` | `SCR-08a-SCR08-B03.svg/png/json` | 本地通过 | 顶部最多 3 条播报「建议」「散阵：低于维持门槛」；`tests/battle.test.mjs` 覆盖播报上限、2400ms 消隐、散阵/建议文本、成阵后清空武将缺员原因；LOD 下不画原地徽标 |
| `SCR08-B05` 拥挤 LOD / `UI-AC-34`/`UI-AC-126` | `SCR-08b-SCR08-B05.svg/png/json` | 本地通过（100 token 视图为合成压测夹具，未验证真机帧率） | 100 token 全部绘制（不删单位）、13px token、7px 受伤点、顶部汇总播报；单测覆盖 99→18/10、100/120→13/7、120 token 全保留 |
| `SCR08-B08` 回合结束过渡 / `UI-AC-55` | `SCR-08a-SCR08-B08.svg/png/json` | 本地通过 | 72px「回合结束」；单测用真实 C-09 对局验证 `endedAt` 起 799ms 不触发、800ms 仅触发一次 `onBattleFinished` |
| 缩放 1.0–1.6 / `UI-AC-121` | `SCR-08a-zoom-1.6.svg/png/json` | 本地通过（真机触控/帧率未验证） | 展开＋/⌂/－ 88×88，1.6 钳制、－回退、⌂ 复位清平移；平移钳制在图界内；缩放不改命中判定 |
| `OVL02-U01` 武将详情 / `UI-AC-31`/`48`/`99` | `OVL-02a-general.svg/png/json` | 本地通过 | 锚定单位、空间不足移底部、不遮墙带/倒计时；领阵/编制/缺员/建议/成阵半径 3 hex；× 48 可视 + 88 热区；点空白关闭；长按保持；重叠最近优先 |
| `OVL02-U01` 普通单位详情 / `UI-AC-31`/`UI-AC-100` | `OVL-02b-unit.svg/png/json` | 本地通过 | 状态/攻防血/射程/受伤「中伤」/阵法；受伤点与详情同步；普通单位血条仅选中/详情临时显示 |
| 退出确认 | `tests/battle.test.mjs`（AppShell 集成） | 本地通过 | 返回按钮/系统返回打开 `confirm:SCR13-E01`；取消留在战斗；确认后 `abort("quit")`→`aborted/quit`、`onExitConfirmed` 一次、`popPage()` 回 `SCR-01` |
| 静态边界 | `tests/battle.test.mjs` | 本地通过 | 页面/核心源码无 `tt.`/`wx.`/`fetch(`/`WebSocket`/`createSaveStore`/`requestPayment`/私有读取调用 |

## 口径假设与未验证项

- **受伤点数值阈值**：设计文档只规定 3 级表现（轻伤黄圆/中伤橙菱/重伤红三角）与尺寸 `10/7px`，未给出 `hp/maxHp` 分界。本实现暂定 `hp<maxHp` 时 `ratio>0.6` 轻伤、`ratio>0.3` 中伤、其余重伤（`hp<=0` 或未受伤为无）；阈值常量为 `classifyInjury` 内逻辑，**待设计/决策人确认**是否为期望分界。
- **「接敌」状态推导**：C-05 `CombatState` 未直接暴露 `engaged`，页面以当前 tick 的 `attacks` 攻击者集合推导「接敌」，其余未成阵单位为「行军」；不影响模拟与战果，仅详情/状态标签口径，**待确认**。
- **散阵原因展示**：C-06 `scatter` 事件原因有 `leader_died/below_threshold/replacement_failed/buffer_expired`，五类缺员原因来自 `advice`/`placement_cancelled`；页面按事件原文映射中文（如「低于维持门槛」），缺员明细与建议仍按五类（缺兵种/距离不足/接敌/槽位受阻/补位失败），与 CSV「散阵原因按 v2.0 五类」的表述差异已在实现中并存，**待确认**是否需将「主将阵亡/低于维持门槛/溃散缓冲结束」归并到五类文案。
- **100/120 压测夹具**：`SCR-08b` 与单测的 100/120 token 视图由合成 `BattleRecord`（取真实 C-05/C-06 状态字段与可通行格）驱动渲染验证，证明「不删单位/LOD 18→13/播报」；**未验证**真实百人模拟 130 tick 的帧率、Canvas 绘制耗时与真机内存，由 E-09 承接。
- **战斗结束后的残余页面行为**：页面在 `onBattleFinished` 后不自动 `popPage()` 或跳转，事件交宿主路由（B-15 结算页/下一回合）；若宿主未处理，页面会保留最终帧。
- **AI 与主流程接入**：`src/main.ts` 未接入 B-14 页面（与 B-13 相同策略，阶段 8 并行子单期间不改主入口）；与 B-08/B-10/B-11/B-13/C-08/C-09/B-15 的完整对局联调未验证，由阶段 8 收口/T-01 承接。
- **抖音开发者工具 / 真机画面**：未验证。PNG 为本机 Canvas→SVG→Edge 无头渲染（750×1334），真机字体替代、真实安全区/胶囊、触控（点选/长按/拖拽平移/缩放按钮）、渲染帧率与可读性（18/13px 在 1.0/1.6 下的实际观感）由 E-09/T-01 承接。
- **提交状态**：本单改动尚未提交/推送；阶段 8 父任务收口时按授权统一处理。

## 回滚方式

删除 `src/core/battle/`、`src/view/pages/battle.ts`、`tests/battle.test.mjs`、`scripts/render-b14-evidence.mjs`、`evidence/b14/`；从 `src/view/pages/index.ts` 移除 `battle.ts` 与 `core/battle/index.ts` 导出；从 `package.json` `test:unit` 移除 `tests/battle.test.mjs`；删除 `README.md` 与 `src/view/pages/README.md` 的 B-14 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **B-15（JYKJ-84）**：消费 `onBattleFinished` 事件（`record`/`result`/`reason`/`outcome`）进入 SCR-09 结算；`SCR08-B08` 过渡 0.8s 已由本页处理。
- **B-08/B-10/B-11/B-13/C-08/C-09**：主流程接入时以 `openBattlePage(app, { controller, tables, now, onBattleFinished, onSettings, onExitConfirmed })` 连接备战→公开→战斗→结算；C-08 AI 决策与 C-09 状态机负责锁定/公开/战斗驱动。
- **阶段 8 收口 / T-01（JYKJ-86） / E-09（JYKJ-85）**：复核 `game.js` 代码预算（当前 772.4kb / 791,039 B，预算 800,000 B）、真机画面/安全区/胶囊/触控、百人压测与前后台联调。
