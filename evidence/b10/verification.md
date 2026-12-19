# B-10 备战页主框架（SCR-05） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-67（B-10，父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b` + 未提交阶段 5 改动（含 B-10 与其他并行子单）
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R23/R24 · D-01：§0.15、§5.6、§6.1、§6.4、§12.3、§12.7）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-05 P01–P25、F01–F04、SCR-05j）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.6、§5.9）与 `字战三国_游戏系统设计_v2.0.md`（§3、§8.2）
  - `E:\codexProject\zzdjs_design\map_design\zhexia_huizhen_v0.1\zhexia_huizhen_v0.1.map.json`（经 `src/core/map` / `src/core/hex` 引用）

## 结论

本地验证范围 **通过**。按 D-01 修订后的 SCR-05 与系统设计 §5.9 交付备战页主框架：顶部 88 单行信息条、20×30 折峡回阵战场框、100 高屯田行四态、308 高操作区（资源栏/页码胶囊/常驻提示/兵营 12 格 2 页×6/征兵+规则+锁定）、原因提示条、锁定/超时只读遮罩、SCR-05j 征兵规则与概率弹层，以及 P01–P25（可显示项）与 F01–F04 状态帧。页面只负责展示与 UI 本地状态（翻页/规则弹层/输入命中与动作回调），不提前实现征兵/换字/招农/出战/锁定的动作事务（留 B-11）。

`typecheck`、`tests/prep.test.mjs`（17/17）、`npm test`（193/193）、`config:check`、`assets:check`、`test:map`、`build:douyin`、`package:check` 全部通过；28 个状态帧 SVG/JSON 与 28 张 750×1334 PNG 已生成（本地 Canvas→SVG→Edge 无头渲染）。

**抖音开发者工具/真机画面、字体、触控与性能未验证**（由 E-09 承接）；页面尚未接入 `src/main.ts` 导航链路（由后续页面整合承接）。

## 变更范围

新增：

- `src/view/pages/prep.ts`：SCR-05 布局计算（`computePrepLayout` / `computePrepLayoutForScene`）、绘制（`drawPrep`）、命中（`hitTestPrep`）、卡片视觉解析（`resolvePrepCardVisual`）、默认场景（`createDefaultPrepScene`）、页面工厂（`createPrepPage` / `openPrepPage`）、状态探针（`getState()`）。
- `src/view/pages/prep-rules.ts`：`buildPrepRulesModel(tables, selectedGeneralIds)`（配置驱动概率）、`computePrepRulesLayout`、`drawPrepRulesModal`、`hitTestPrepRules` / `hitTestPrepRulesCloseButton`。
- `tests/prep.test.mjs`（17 项）。
- `scripts/render-b10-evidence.mjs`、`evidence/b10/ui/*`（28 组 SVG + JSON + PNG、`render-summary.json`）。
- `evidence/b10/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 prep/prep-rules 导出。
- `src/view/pages/README.md`：追加 B-10 模块/口径/用法/验证说明。
- `package.json`：`test:unit` 加入 `tests/prep.test.mjs`。

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/*`、`src/platform/*`、`config/*`、`dist/*` 的业务实现。`.opencode/` 为未跟踪运行目录，不提交。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/prep.test.mjs` | 0 | tests 17, pass 17, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 193, pass 193, fail 0（含本单 17 项与并行阶段 5 套件） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1545737 bytes, package sha256 `f6eb7549ff8d9380abe64d658db8c5d95f9c2d4e11c22886c8051c00694bcbc2`） | `dist/douyin/game.js`、`dist/meta/build-meta.json`（含并行阶段 5 改动；`prep.ts` 尚未被 `main.ts` 引用，未计入本次产物） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1545737 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b10-evidence.mjs` | 0 | 生成 28 个场景 SVG、28 份状态 JSON 与 `render-summary.json` | `evidence/b10/ui/*.svg`、`*.json` |
| Edge 无头截图（28 个 SVG） | 0 | 28 张 PNG 均为 750×1334 | `evidence/b10/ui/*.png` |

Edge 命令示例（每个 SVG 使用独立临时 `--user-data-dir`，结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b10-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b10\ui\SCR05-P01.png" "file:///E:/codexProject/zzdjs/evidence/b10/ui/SCR05-P01.svg"
```

## 状态帧映射（evidence/b10/ui）

| 场景文件 | 状态表行 / 用例 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR05-P01` | P01、UI-AC-10/20/58/81/104/119、TC-UI-01 | 通过（本地渲染） | 顶部 88 单行（返回/技/置、回合·阶段、倒计时）；胶囊避让右缘 ≤550；20×30 折峡回阵；敌墙/己墙 5000·100%；待入场 2；屯田行每回合 +1 粮；金 58、粮 5/24；页码 1/2；常驻提示；兵营 6 格 106×106；缺羽/缺飞 1/2；三动作按钮 |
| `SCR05-P02` | P02、UI-AC-12/118 | 通过（本地渲染） | 金币红显 + 还差 2 金；征兵禁用文案「征兵 · 还差 2 金」；已集成关羽仍可出战；原因条；不扣资源（仅回调） |
| `SCR05-P03` | P03、UI-AC-117 | 通过（本地渲染） | 整名居中、未招字 38% 置灰；缺羽 1/2；单击只回调 `card`；长按换字可用 |
| `SCR05-P04` | P04、UI-AC-13/118 | 通过（本地渲染） | 粮 23/24 红显；该牌降饱和「粮不足」；原因条「出战需 2 · 余 1 · 缺 1（占 23/24）」；征兵/换字不禁用 |
| `SCR05-P05` | P05、UI-AC-14 | 通过（本地渲染） | 12 格全占、无空位；原因条「兵营已满：无空槽，不扣金」；占用 12/12；锁定可用 |
| `SCR05-P06` | P06、UI-AC-15/114、TC-UI-03 | 通过（本地渲染） | 4 田位全占、无「屯田 n/4」文字；每回合 +3 粮；原因条屯田位已满 |
| `SCR05-P07` | P07、UI-AC-14 | 通过（本地渲染） | 原因条「当前无合法操作，可提前锁定等待」；锁定仍可用 |
| `SCR05-P08` | P08 | 通过（本地渲染） | 字库异常提示条，不崩溃（首版合法配置不触发） |
| `SCR05-P11` | P11、UI-AC-16 | 通过（本地渲染） | 只读遮罩 +「已锁定」「等待对手…」「锁定后不可再操作」；倒计时「—」；仅返回可点（单测覆盖） |
| `SCR05-P12` | P12、UI-AC-12 | 通过（本地渲染） | 「已到截止时间」「本轮已自动提交，无法补做」「等待对手…」；倒计时「—」；全部操作禁用 |
| `SCR05-P13` | P13 | 通过（本地渲染） | 未确认科技不阻塞锁定；顶部「技」入口常驻 |
| `SCR05-P14` | P14 | 通过（本地渲染） | 科技面板不阻塞备战的底帧（面板叠加由 B-12 承接） |
| `SCR05-P15` | P15、UI-AC-69/59 | 通过（本地渲染） | 倒计时 05s 警告色 + 加粗 + 静态描边（减少动效无脉冲）；操作可用 |
| `SCR05-P16` | P16、UI-AC-106/123/71 | 通过（本地渲染） | 第 2 页 6 格、页码 2/2 与圆点同步；胶囊 48×44/热区 88×88 不重叠；点按/横滑翻页；翻页不清空另一页 |
| `SCR05-P17` | P17、UI-AC-117 | 通过（本地渲染） | 自动合成整名关羽 + 2px 朱红框 +「可出战」+ 红框内「已合成」角标；不扣金无浮层 |
| `SCR05-P18` | P18、UI-AC-116/117 | 通过（本地渲染） | 整名实色 + 朱红框 + 可出战；牌面无金币额度 |
| `SCR05-P19` | P19、UI-AC-115 | 通过（本地渲染） | 虚线浮起 + 旋转图标 +「换字中」+ 进度条；提示「长按 400ms · 松手扣 4 金重掷该格」；其他格不变 |
| `SCR05-P20` | P20、UI-AC-118 | 通过（本地渲染） | 新字牌「新」角标；金 54；原因条征兵成功；不替换已有牌 |
| `SCR05-P21` | P21、UI-AC-116 | 通过（本地渲染） | 出战后该格为空位虚线、不自动补字、不留压淡牌；短提示「占粮 2」 |
| `SCR05-P22` | P22、UI-AC-115 | 通过（本地渲染） | 换字失败原因条：退回 4 金、保留原字 |
| `SCR05-P23` | P23、UI-AC-123/14 | 通过（本地渲染） | 12 格全空位虚线、无金币额度、不可出战/换字；征兵可入槽；占用 0/12 |
| `SCR05-P24` | P24、UI-AC-118 | 通过（本地渲染） | 第 4/10 回合不自动补字、不清空未用字 |
| `SCR05-P25` | P25、UI-AC-118 | 通过（本地渲染） | 征兵成功入空槽、标「新」、金 54、原因条含抽到字 |
| `SCR05-F01` | F01、UI-AC-114 | 通过（本地渲染） | 4 空槽虚线 +「招农」；每回合 +0 粮 |
| `SCR05-F02` | F02、TC-UI-03 | 通过（本地渲染） | 苗 +「开垦中」+ 棕色进度条；不产粮 |
| `SCR05-F03` | F03、UI-AC-114/124、TC-UI-03 | 通过（本地渲染） | 禾 +「产粮中」+ 绿色进度条 + 墨绿描边；每回合 +2 粮 |
| `SCR05-F04` | F04、UI-AC-114 | 通过（本地渲染） | 空槽转灰「缺2金」+ 金币红显；成熟/开垦田不变；每回合 +0 粮 |
| `SCR05J-R01` | SCR-05j | 通过（本地渲染） | 规则/有效池/逐字权重 16·8·4/当前池概率速览（仅关羽 84 权重：76.19%/19.05%/4.76%）/保底 K=6/必填公示声明/关闭按钮固定底部；关闭与空白/返回由单测覆盖 |

## 单测覆盖摘要（`tests/prep.test.mjs`，17 项）

- 布局预算：`safeTop=44/safeBottom=34` 时 88+860+308+78=1334；战场框 726×860、舞台 570×760、scale≈0.7917、屯田行 100、兵营卡 106×106 间距 8；所有控件在屏内。
- 大字/高对比：卡高切 120（120–132）、提示字号自适应不溢出；减少动效下 ≤5s 倒计时无脉冲。
- 顶部信息条：技/置位于返回旁左侧、状态胶囊与倒计时右对齐且不越过胶囊避让 200；88×88 热区；倒计时 >5/≤5/锁定文案与样式。
- 战场：600 六边格多边形填充且无格线描边、墙带血值与比例、待入场 N、token 用 C-01 坐标映射且在舞台内、无城门/地形/拒马文案。
- 屯田：四态文案/进度/描边、yield 胶囊随成熟田变化、无「屯田 n/4」标签；4/5/6/7 槽位宽度均 ≥88。
- 兵营：12 格=2 页×6；页码视觉 48×44/热区 88×88/间距 40 且热区不重叠；点按与横滑同步翻页、翻页保留另一页、横滑后 200ms 内点击被吞掉；选中卡跨页保持。
- 卡牌视觉：pending 38% 置灰、ready 2px 朱红、fused 红框内「已合成」、new「新」、swapping 虚线浮起/旋转/进度、food_short 降饱和、empty 虚线空位、三色类型条。
- 状态帧：P01–P25（含 P09/P10 首版不适用不渲染）、F01–F04 逐帧渲染断言；锁定/超时全部操作（卡牌/征兵/锁定/规则/屯田/技/置/翻页）被拦截且只允许返回。
- 交互回调：`card`/`card-long-press`/`recruit`/`lock`/`tech`/`settings`/`farm`/`page` 仅经 `onAction` 抛出，场景资源/兵营/屯田状态不变；空位不触发卡牌动作。
- 规则弹层：用配置表计算仅关羽 84 权重（76.19/19.05/4.76）与三将 124 权重（51.61/45.16/3.23）、K=6；打开/关闭/×/空白/系统返回先关弹层；大字体下卡片不溢出。
- 边界：静态源码检查不导入 `core/barracks` 事务、`core/techs`、抖音宿主、支付/网络 API，不写死概率数字或「功能暂未实现」。

## 口径说明与实现取舍

- **操作区标题行 88**：§5.6.2 写「标题行 88」且列出金/粮/常驻提示/页码胶囊，同时 §6.4 锁定操作区 308。实现把 88 高标题区做成两行：首行 48（金、粮、差额、页码胶囊 44 高）+ 次行 30/常驻提示，再接兵营 106 与动作行 88（间距 4/4），总高 308；与 R23 线框 R22 覆盖的 `.ops .ophead` 高度口径一致，避免 88+30+106+88 超出 308。
- **页码胶囊**：严格按 §6.1/UI-AC-106：两个 48×44 视觉箭头格、间距 40、88×88 热区恰好相接不重叠；页码文字 `N/2` 与圆点放在 40 间距中（小号字），整组右对齐操作区右边距 20（热区右缘恰为 750）。
- **兵营 6 格横向**：6×106 + 5×8 = 676，居中 x=37（一屏放满不露边）；与「左右边距 12」的线框数值相比居中对称，左右热区均在安全范围内。
- **屯田行**：4 槽约 133×88（为右上角「每回合 +N 粮」胶囊预留空间，线框同口径；5 槽约 104×88、7 槽约 94×88，均 ≥88）；不在行内写「屯田 n/4」，yield 胶囊在右上角。`+N` 取成熟田块数（与线框 +1/+2/+4 及 F03 一致）。
- **TC-UI-01 旧口径**：开发文档 §3.6 的「牌面显示费用、可留存到下回合标签、兵营占用/容量文字」已被 UI R14/R15/R23 覆盖（牌面不显示金币额度、操作行只留金/粮+页码、无库存入口）；本页以 UI-AC-10/119/123/124 为准，同时在 `getState()` 暴露 `barracksOccupied`/`barracksCapacity`，类型由三色条区分，费用在征兵按钮与提示行表达，跨回合保留由 P24 帧表达。
- **无人数硬上限**：界面不显示「已出战 n/上限」，仅在己墙带右端显示「待入场 N」。
- **P09/P10 招贤扩槽**：首版 v2.0 不适用，不渲染、不预留扩槽 UI。
- **P13/P14**：为底帧状态（锁定可用/科技面板不阻塞），科技三选一与已选科技只读（SCR-05i）由 B-12 承接；本页仅提供顶部「技」入口动作。
- **P08**：错误提示条帧，实际合法配置不触发；未虚构重试按钮，交由 B-11/上层错误处理承接。
- **规则概率**：完全由注入的 `tables` 与 `selectedGeneralIds` 计算，页面内不写死 76.19%/51.61% 等数值；默认演示/证据取「仅关羽」。

## 未验证项与剩余风险

- **抖音开发者工具/真机画面**：未验证。证据 PNG 来自本地 Canvas→SVG→Edge 无头渲染（750×1334，dpr=1）；真机字体替代、六边形抗锯齿、18/13px token 与 0.7917 缩放下可读性（U26 已标残余风险）、触摸热区与胶囊避让实际宽度由 E-09 真机验证。
- **真实平台安全区/胶囊**：本地以 44/34 安全区模拟；运行时安全区读取平台 `systemInfo.safeArea`，抖音胶囊实际布局未接入（B-01/平台接入/E-09）。
- **动作事务**：征兵 4 金、长按 400ms 换字、招农、出战占粮、锁定提交等均未在本单实现（按范围留 B-11）；锁定/超时的状态切换与超时自动提交由 C-09/B-11 驱动本页 scene。
- **页面导航与入口**：`src/main.ts` 当前仍启动 B-07 演示；本页尚未接入主界面/匹配/开战流程，`build:douyin` 产物不含 `prep.ts`（`package:check` 的 1,545,737 B 为阶段 5 并行改动总和，不代表本页包体增量）。后续由 B-02/B-08/B-11/B-13/B-16 整合并在 E-09 核对总包体。
- **性能**：静态帧每帧绘制 600 个六边格多边形 + 墙带/卡牌/文字；本地渲染未测 FPS/帧耗时，需 E-09 在低端真机验证；如不足可考虑静态地图缓存（不在本单预做）。
- **横滑边界手势**：Web/本地替身无法验证真机系统返回手势与横滑冲突；按 200ms 冷却与横滑后吞掉一次 tap 实现（§6.2），真机待验。
- **大字模式规则弹层**：单测验证不溢出（estimated），未做真机视觉检查。
- **未提交改动**：按父任务阶段收口统一提交/推送；本单与其他阶段 5 子单改动同在工作区，证据 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-10）`。

## 回滚方式

删除 `src/view/pages/prep.ts`、`src/view/pages/prep-rules.ts`、`tests/prep.test.mjs`、`scripts/render-b10-evidence.mjs`、`evidence/b10/`；移除 `src/view/pages/index.ts` 末尾 prep/prep-rules 导出块；从 `package.json` 的 `test:unit` 移除 `tests/prep.test.mjs`；删除 `src/view/pages/README.md` 的 B-10 章节。`src/main.ts` 未修改，无需回滚。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 收口与人类决策人验收。
- 阶段 6 的 **B-11（JYKJ-71）** 通过 `openPrepPage(..., { scene, tables, selectedGeneralIds, onAction })` 接入 C-04 事务：用 `onAction` 分发 `recruit` / `card` / `card-long-press`（400ms 换字）/ `lock` / `farm`，更新 scene 后调用 `page.setScene(nextScene)` 并刷新 `stateId`（对应 P02–P25/F01–F04）。
- **B-12（JYKJ-72）** 接入 `tech` 动作与 SCR-05i/SCR-06；**B-13（JYKJ-81）** 驱动 `lockState: "locked"` 与公开流程；**B-16（JYKJ-83）** 复用本页状态帧；**E-09（JYKJ-85）** 真机画面/性能/触控验收。
