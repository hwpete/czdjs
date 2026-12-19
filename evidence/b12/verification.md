# B-12 科技三选一（SCR-06）+ 已选科技只读（SCR-05i）+ 科技详情（OVL-05） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-72（B-12，父任务 JYKJ-44 / CZDJS-0008）；前置 B-10、C-07
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`（`config:check` content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`）/ 本地 HEAD `01bc9ac` + 未提交阶段 6 改动（含本单，未提交/未推送）
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.6.6、§5.7、§6.1、§6.4、§7.1、§12.3、§12.4 · R14/R21/R23）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-06 T01–T07、SCR-05i V01–V02、OVL-05 TD01）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-06、SCR-05i、OVL-05 画框与备注）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§4 科技与城墙护盾、§6.7 科技选择判定、§8.6 局内查询）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.6 战场、§6.7 科技选择判定、§8.9 科技表/即时生效/池不足）
  - 配置：`config/generated/tables/techs.json`、`mode_params.json`、`units.json`（经 E-06-C 冻结，`config_version=2.0.0`）

## 结论

**本地验证范围通过。** 按 UI 状态表与系统设计交付：

- **SCR-06 科技三选一**：三卡横排（224×240，大字 224×276）、名称/方向·等级/核心收益/对象短标签/默认项角标、默认项「未选时自动采用」解释、暂选朱红 3px 描边 +「暂选」、确认后锁定不可改选、重复确认不重复应用、超时·有暂选/无暂选自动确认并提示、池不足（2 卡）/空池（跳过提示）降级、关闭≠确认/放弃且不重置共用倒计时、重开保留暂选；对接 C-07 `drawTechOffer` / `setProvisionalTech` / `confirmTech` / `closeTechPanel` / `commitTechOnLock` / `resolveTechDeadline`，并提供 `handleDeadline()` / `handleLock()` 供 C-09 联动。
- **SCR-05i 已选科技只读**：标题 +「已生效科技 · N 项」、只列已生效科技（名称/方向·阶/效果/适用对象/已生效）、空态「暂无已生效科技」且不展示候选/暂选/默认/确认按钮、底部「只读查看 · 关闭返回备战」+「关闭」按钮；×/关闭/点空白/系统返回只关闭，不改科技状态，不触碰外部共用倒计时。
- **OVL-05 科技卡详情**：由卡片右下「详情 ›」（88×88 热区）或长按卡片打开，不改变暂选；显示名称、方向·等级、核心收益、对象、档位变化（未拥有→T1 / 当前 T1→T2 替换旧档）、差值、叠加（同类型加算；同名替换旧档）、时长、生效（确认后本轮不追补已结算）、默认项说明；点空白/×/系统返回仅收起；详情内「确认科技」确认该卡并收起；已确认后打开为只读「已确认」禁用。

`typecheck`、`tests/tech-ui.test.mjs`（20/20）、`npm test`（301/301）、`config:check`、`assets:check`、`test:map`（244 行）、`build:douyin`、`package:check` 全部通过；`node scripts/render-b12-evidence.mjs` 生成 12 个状态帧 SVG/JSON，Edge 无头截图为 12 张 750×1334 PNG。

**未验证（原因）**：抖音开发者工具/真机画面、字体回退、触控命中与 88px 实测（由 E-09 承接）；C-09 真实 15s 时钟驱动/自动锁定事务接线与公开阶段联动（本单提供可测接口与 `onResolve` 事件，完整状态机由 C-09 承接）；真机音频/振动反馈（科技确认音效与振动由 A-02/C-12/E-09 接入）；真人对局、网络、服务端、微信/支付/广告/云存档未接入（首版范围外）。

## 变更范围

新增：

- `src/view/pages/tech.ts`：C-07 会话封装（`createTechSession`）、视图模型（`buildTechOfferModel` / `buildTechCardView` / `buildTechDetailModel` / `buildTechOfferModel`）、SCR-06 布局/绘制/命中与页面（`computeTechChoiceLayout` / `drawTechChoicePanel` / `hitTestTechChoice` / `createTechChoicePage` / `openTechChoicePage`）、OVL-05 详情布局/绘制/命中（`computeTechDetailLayout` / `drawTechDetail` / `hitTestTechDetail`）
- `src/view/pages/tech-readonly.ts`：SCR-05i 模型/布局/绘制/命中/页面（`buildSelectedTechViews` / `computeTechReadonlyLayout` / `drawTechReadonly` / `hitTestTechReadonly` / `createTechReadonlyPage` / `openTechReadonlyPage`）
- `tests/tech-ui.test.mjs`（20 项）
- `scripts/render-b12-evidence.mjs`
- `evidence/b12/ui/*`（12 组 SVG + JSON + PNG、`render-summary.json`）
- `evidence/b12/verification.md`（本文件）

修改：

- `src/view/pages/index.ts`：追加 B-12 导出（不修改现有导出）
- `src/view/pages/README.md`：追加 B-12 模块/口径/用法/验证说明
- `package.json`：`test:unit` 追加 `tests/tech-ui.test.mjs`
- `scripts/build-test-map.mjs`：追加 B-12 的 `UI-AC-22~28/49/72` 部分覆盖说明，并补充 `TC-TECH-01` 的 B-12 联动测试文件/说明
- `tests/case-map.csv`：由 `node scripts/build-test-map.mjs --write` 重新生成（含其他阶段 6 已有覆盖项与 B-12 的 `部分覆盖` 状态）

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/*`、`src/platform/*`、`config/*`；未修改 `src/view/pages/prep.ts`（B-10 展示框架）；未接入任何平台宿主/网络/支付/存档模块。`.opencode/`、`attachments/` 等未跟踪运行目录不纳入本单。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/tech-ui.test.mjs` | 0 | tests 20, pass 20, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 301, pass 301, fail 0（含本单 20 项与并行阶段 6 套件） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1554227 bytes, package sha256 `8554939b53af54db6569baccbba221d46e594f359d95f1fc9cb48e51a2e1a901`） | `dist/douyin/game.js`、`dist/meta/build-meta.json`（新页面尚未被 `src/main.ts` 引用，未计入本次产物；hash 与阶段 5/6 其他单一致） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1554227 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b12-evidence.mjs` | 0 | 生成 12 个场景 SVG、12 份状态 JSON 与 `render-summary.json`（12/12 pass） | `evidence/b12/ui/*.svg`、`*.json` |
| Edge 无头截图（12 个 SVG） | 0 | 12 张 PNG 均为 750×1334 | `evidence/b12/ui/*.png` |

Edge 命令示例（每个 SVG 使用独立临时 `--user-data-dir`，结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b12-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b12\ui\SCR-06-SCR06-T01.png" "file:///E:/codexProject/zzdjs/evidence/b12/ui/SCR-06-SCR06-T01.svg"
```

## 状态帧映射（evidence/b12/ui）

| 场景文件 | 状态表行 / 用例 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR-06-SCR06-T01` | SCR06-T01、UI-AC-22 | 通过（本地渲染） | 选择科技面板；顶部「第 6/10 回合 · 科技」/金 58·粮 5/24/09s/×（右缘避让胶囊）；三卡 224×240 横排：强弩 军事·T2 攻击 +14% 对象 弓兵、扩军 通用·T1 粮食上限 +4 对象 己方全局（默认角标 +「未选时自动采用」）、加固 城防·T1 城墙减伤 +8% 对象 己方城墙；确认科技 88 主按钮；两条 footnote；底部详情 › |
| `SCR-06-SCR06-T02` | SCR06-T02、UI-AC-23 | 通过（本地渲染） | 强弩卡 3px 朱红描边 + 右上「暂选」；默认项角标仍在扩军；确认按钮仍可用；渲染前后 `getState()` 断言暂选仅预览、`selected={}`、护盾 0 |
| `SCR-06-SCR06-T03` | SCR06-T03、UI-AC-26 | 通过（本地渲染） | 强弩卡墨绿「已确认」，扩军/加固禁用；按钮变「已确认」禁用；表头「已确认，不可改选」；footnote「本轮科技已生效，不可改选」「关闭面板返回备战 · 已选科技可在只读页查看」；单测断言再点其他卡/确认不会改选或重复应用 |
| `SCR-06-SCR06-T04` | SCR06-T04、UI-AC-24 | 通过（本地渲染） | `handleDeadline()` 后倒计时 00s 警告色、banner「已自动确认暂选科技：强弩」、强弩卡「已确认」、其余禁用；`onResolve` trigger=timeout/usedProvisional=true |
| `SCR-06-SCR06-T05` | SCR06-T05、UI-AC-25 | 通过（本地渲染） | `handleDeadline()` 无暂选 → 默认项扩军「已确认」、banner「已应用默认项：扩军」、倒计时 00s；`onResolve` trigger=timeout/usedProvisional=false |
| `SCR-06-SCR06-T06` | SCR06-T06、UI-AC-23 | 通过（本地渲染 + 状态断言） | 点 × 后 `closed=true`、`stateId=SCR06-T06`、`panelClosed=true`、`provisionalOptionId` 保留、`confirmedOptionId=null`、倒计时 07s 不变；画面返回备战背景；单测覆盖 `reopen()` 后回到 SCR06-T02 且保留暂选与计时 |
| `SCR-06-SCR06-T07-short` | SCR06-T07、UI-AC-28 | 通过（本地渲染） | 2 卡居中、banner「本轮可选科技不足」、默认角标与确认按钮可用；不报错卡死；单测覆盖确认默认项成功 |
| `SCR-06-SCR06-T07-empty` | SCR06-T07、UI-AC-28 | 通过（本地渲染） | banner「本回合跳过科技」、虚线占位「本回合无可用科技」、无卡片、确认按钮禁用；单测覆盖点确认/超时不崩溃且不产生收益 |
| `OVL-05-OVL05-TD01` | OVL05-TD01、UI-AC-49、UI-AC-72 | 通过（本地渲染） | 顶部信息条与倒计时 08s 保持可见；详情卡：强弩 科技详情、军事 · T2、攻击 +14%、对象 chip 弓兵；方向 · 等级/档位变化 当前 T1 → T2（替换旧档）/差值 较当前档 +6%/叠加 同类型加算；同名替换旧档/时长 本局/生效 确认后本轮（不追补已结算）；提示「点空白或关闭收起 · 关闭 ≠ 确认/放弃，计时不重置」；确认科技 88 |
| `OVL-05-OVL05-TD01-default` | OVL05-TD01、UI-AC-49、UI-AC-72 | 通过（本地渲染） | 默认项扩军详情：通用 · T1、粮食上限 +4、己方全局、档位变化 未拥有 → T1、差值 +4、行「默认项 / 未选时自动采用」；确认按钮只确认该卡 |
| `SCR-05i-SCR05I-V01` | SCR05I-V01、UI-AC-97（只读帧） | 通过（本地渲染） | 标题「已选科技」+「已生效科技 · 2 项」不遮挡 ×；两行：强弩 军事 · T2 / 攻击 +14% / 适用对象：弓兵 / 已生效；加固 城防 · T1 / 城墙减伤 +8% / 适用对象：己方城墙 / 已生效；footnote 全文换行；「只读查看 · 关闭返回备战」；关闭 88 主按钮；画面无暂选/默认/确认科技；单测断言 ×/按钮/空白/系统返回仅关闭且不改状态 |
| `SCR-05i-SCR05I-V02` | SCR05I-V02、UI-AC-97（只读空帧） | 通过（本地渲染） | 「已生效科技 · 0 项」；虚线空态 + 图标 +「暂无已生效科技」+ 说明；不出现任何候选科技名称/暂选/默认/确认科技；可关闭返回备战 |

## 测试用例映射（tests/tech-ui.test.mjs）

| 测试 / 验收点 | 覆盖内容 | 实际结果 |
|---|---|---|
| UI-AC-22 / SCR06-T01 | 三卡、默认项角标、共用倒计时文本、顶部信息条、确认按钮、footnote 渲染 | 通过 |
| UI-AC-23 / SCR06-T02/T06 | 点击卡=暂选不产生收益/护盾；改选可切换；关闭只 `closeTechPanel`，不确认不放弃；`reopen()` 保留暂选与倒计时；外部 `remainingSeconds` 回调不变 | 通过 |
| UI-AC-26 / SCR06-T03 | 确认暂选生效写入 `selected`；其他卡禁用；再点卡/确认不改选、不重复应用、不重复派发 `onResolve` | 通过 |
| UI-AC-25（确认默认项） | 无暂选直接确认 → 应用默认通用项 | 通过 |
| UI-AC-24 / SCR06-T04 | 暂选 + `handleDeadline()` → 自动确认暂选并提示、状态 SCR06-T04；重复调用不重复派发 | 通过 |
| UI-AC-25 / SCR06-T05 | 无暂选 + `handleDeadline()` → 默认项生效并提示「已应用默认项」、状态 SCR06-T05 | 通过 |
| TC-TECH-01 联动 | 暂选 + `handleLock()` → 与锁定同一事务提交暂选、提示「已随锁定确认暂选科技」；重复锁定返回 `applied=false/alreadyConfirmed=true` 不重复应用；无暂选锁定应用默认项 | 通过（C-07 事务复用；C-09 状态机接线仍待 C-09） |
| UI-AC-27 | 同族 T1→T2 升阶：卡片/详情显示「当前 T1 → T2（替换旧档）」「较当前档 +6%」；确认后 `selected` 仅保留 T2 且 `effectValue=140`，旧档被替换不叠加 | 通过 |
| UI-AC-49 / UI-AC-72 / OVL-05 | 详情 88×88 按钮命中、长按打开不改暂选；详情字段/叠加/时长/生效/默认说明渲染；点空白/× 仅收起不确认不放弃且不重置计时；详情内确认该卡并收起；已确认后详情只读禁用 | 通过 |
| UI-AC-28 / SCR06-T07 | 池不足 2 卡提示且可确认；空池提示「本回合跳过科技」、确认禁用、超时不崩溃且不产生收益 | 通过 |
| SCR-05i V01/V02 | 已选 2 项文本/顺序/效果/对象/已生效/计数；空态「暂无已生效科技」且不出现 11 族候选名称/暂选/默认/确认；×/关闭按钮/空白/系统返回四种关闭路径；不改状态 | 通过 |
| 布局/可访问性 | 默认/大字/高对比：3 卡宽 224 不重叠、在 750 内；面板与详情在安全区内（顶栏 88 避让、底部安全区）；确认/关闭/详情热区 88；倒计时右缘 ≤ 胶囊避让线；只读卡与热区 88 | 通过 |
| AppShell 集成 | `openTechChoicePage` 经 `createApp` + `createLocalPlatform` 推送 SCR-06，模拟器触摸确认触发 1 次 `onResolve` 并进入已确认态 | 通过 |
| 边界 | `tech.ts`/`tech-readonly.ts` 不导入 `platform/douyin`、`core/barracks`、`core/save`，无支付/登录/网络调用，无「功能暂未实现/敬请期待」文案 | 通过 |

## 口径说明 / 已知差异

1. **默认项与线框样张差异（待确认，不阻塞）**：线框 SCR-06 样张把「广屯（农业）」标为默认项；但系统设计 §4/§6.7 与 C-07 配置规则为「默认项由系统抽牌后选定，首版取组内通用项」（`default_weight` 按族，抽牌先保证 1 个通用族）。本实现按系统设计与 C-07 真实结果渲染，`defaultOptionId` 来自 `drawTechOffer`（通用族牌）；证据帧示例默认项为「扩军」。若决策人要求样张字面（非通用默认），需变更 C-07 抽牌口径，本单不擅改。
2. **「点击卡片」语义冲突的处理（解释，待确认）**：SCR06-T02/UI-AC-23 规定「点击卡片=暂选」；UI-AC-49 写「点科技卡展开详情」；UI 规格 §7.1 规定长按 ≥400ms 打开科技详情，并有按钮替代。本实现采用：**单击卡=暂选；卡片右下「详情 ›」（88×88）按钮或长按卡片=OVL-05 详情**，两者并存且可达；若决策人希望单击直接展开详情而另设暂选按钮，需变更交互口径。
3. **超时/锁定后画面**：规格写「面板关，进备战/锁定」；本单页面不拥有状态机/计时，`handleDeadline()`/`handleLock()` 结算后仍渲染已确认/禁用面板并带结果 banner，供 C-09 决定是否关闭/跳转；`onResolve` 已输出 trigger/applied/usedProvisional/tech/optionId/message。关闭面板逻辑 `reopen()` 与 `onClose` 已提供，C-09 接入时按实际阶段关闭即可。
4. **模板/状态码口径**：`TECH_DETAIL_TITLE`（「科技详情」）与 `TECH_DETAIL_CLOSE_HINT`（「点空白或关闭收起…」）为界面辅助文案；关闭≠确认/放弃的语义由状态机与单测保证。

## 未验证项与剩余风险

- **未验证（设备/工具）**：抖音开发者工具与真机渲染、字体回退、六边背景清晰度、触控热区实测、性能（页面尚未接入 `src/main.ts` 与真实导航，构建产物未包含 B-12 页面）→ 由 E-09/后续集成承接。
- **未验证（状态机联调）**：C-09 真实 15s 单一时钟驱动 SCR-06 打开/关闭/到点/提前锁定、公开阶段展示科技结果、AI 侧独立流抽牌与科技选择 → 本单已完成 C-07 事务调用、`onResolve` 与 `handleDeadline`/`handleLock` 接口与本地单测联动；完整联调由 C-09（与 B-08/B-13/B-14）承接。
- **未验证（资源/表现）**：科技确认音效/振动/卡片翻转 320ms 动效未实现（减少动效/静态渲染符合设计；动效由 A-02/C-12/E-09 接入）；科技即时效果落资源状态由调用方 `applyTechResourceEffects`/C-04 承接，本单只输出 `TechDelta`。
- **未验证（真机布局）**：大字模式卡高 276 与面板高度在 750×1334 安全区内经本地几何断言与渲染验证；真实机型安全区（刘海/圆角）与系统字号缩放未实测。
- **已知限制**：SCR-05i 只读列表按已确认顺序渲染（单局科技轮最多 3 项）；未实现超过可视高度的滚动容器（最大 3 项时不需要）；若未来增加科技轮/条目需补滚动/分页。
- **待确认**：线框默认项样张与系统设计口径差异、单击/长按详情交互解释（见上）；如决策人另有口径，需走变更确认后再调整。

## 下一步

- 阶段 6 汇总由父任务队长复核；本单在阶段 6 收口前不自动提升下一阶段。
- C-09/B-02 集成：在 `prep-page` 的 `onAction(type="tech")` 中根据 `techState.offer` / `confirmedOptionId` 打开 `openTechChoicePage` / `openTechReadonlyPage`，并在 `onResolve` 中以原子事务应用科技效果与计时；`handleDeadline`/`handleLock` 由 C-09 时钟与锁定入口调用。
- E-09 真机验收（SCR-06、SCR-05i、OVL-05 手势替代/88 热区/大字对比度）。
- 回滚：删除 `src/view/pages/tech.ts`、`src/view/pages/tech-readonly.ts`、`tests/tech-ui.test.mjs`、`scripts/render-b12-evidence.mjs`、`evidence/b12/`，并撤回 `src/view/pages/index.ts`、`README.md`、`package.json`、`scripts/build-test-map.mjs`、`tests/case-map.csv` 的对应增量即可；未改动核心/配置/主入口，无数据迁移。
