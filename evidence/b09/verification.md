# B-09 退出/离局确认（SCR-13）+ 通用二次确认（OVL-04）— 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-60（B-09）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b`（阶段 5 改动尚未提交）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.14 SCR-13、§5.20、UI-AC-47/40/50/105、§13 退出/危险确认、R21/R23）、`字战三国_UI状态表_v0.1.csv`（SCR-13 / SCR13-E01、SCR04-M05、SCR10-ST04）、`字战三国_UI线框_v0.1.html`（SCR-13、OVL-04、OVL-04 离局危险）、`sys_design/字战三国_游戏系统设计_v2.0.md`（§3.6 主动退出、§6.8 前后台/退出、§7 清档二次确认）

## 结论

通过（本地验证范围）。按 UI 状态表 SCR-13/OVL-04 交付可复用确认弹窗与 AI 局退出说明：

- **SCR-13 `SCR13-E01`**：标题「退出本局？」；说明「本局将结束：无奖励、不计战绩、掉局不掉碎片、不清养成；本轮操作不再结算。」；按钮「继续对局 / 退出并结算」，默认焦点在「继续对局」（仅描边，不写进按钮文字）；退出为低权重 `sem/danger` 描边危险按钮；遮罩内显示调用方提供的实时倒计时「剩余 Ns」（≤5s 标紧急）；不暂停底层页面/倒计时。
- **OVL-04 通用二次确认**：提供 `createConfirmScene` + `CONFIRM_SCENE_DEFINITIONS` 预置（`quit-game` 退出游戏、`cancel-match` 取消匹配、`restore-defaults` 恢复默认设置、`clear-save` 清除存档）与 `openConfirmScene`/`openRestoreDefaultsConfirm`/`openClearSaveConfirm`/`openQuitGameConfirm`，均复用同一卡片/按钮位置，仅按场景切换语气（危险描边/主按钮）与文案；默认焦点均在取消/继续。
- **交互**：确认/取消按钮、点遮罩、系统返回均单次结算并关闭；`dismissible=false` 时点遮罩/返回不关闭、仅按钮可结算；三个入口均通过 `onConfirm`/`onCancel(reason)`/`onResolve(event)` 回调交给调用方，**不实现退出、清档、恢复默认或离局结算业务状态**。
- **复用**：不修改 B-00 `src/view/ui/modal.ts`；B-02（退出游戏）、B-05（恢复默认/清档）、C-09（离局确认）、B-08（取消匹配）可直接从 `src/view/pages/index.ts` 导入对应函数。
- **阶段 5 临时验收入口（2026-12-19 追加）**：此前 `src/main.ts` 仍启动 B-07 `bootComingSoonDemoApp`（「未开放入口演示」），而 B-02 首页属阶段 7 尚未开始，导致抖音开发者工具只能看到旧演示页。现新增 `src/view/pages/confirm-demo.ts` 并将 `src/main.ts` 改启动 `bootConfirmDemoApp`：根页「B-09 退出/确认预览」+ 实时 15s 倒计时 + 5 个场景按钮（退出本局 SCR-13、退出游戏/取消匹配/恢复默认/清除存档 OVL-04），点按即打开对应弹层并显示结果；仅演示，不执行退出/清档/恢复默认/离局结算。B-02 落地时替换该预览入口；B-07 演示仍通过 `bootComingSoonDemoApp` 保留。

抖音开发者工具/真机画面、真机字体与倒计时观感未验证（由 E-09 承接）。

## 变更范围

新增：

- `src/view/pages/confirm.ts`：场景定义（`SCR13-E01`/`quit-game`/`cancel-match`/`restore-defaults`/`clear-save` + 通用 `createConfirmScene`）、布局计算 `computeConfirmLayout`（卡片 ≤590、按钮高 88、遮罩内倒计时胶囊、安全区/大字/高对比/减少动效）、绘制 `drawConfirmDialog`、命中测试 `hitTestConfirm`、弹层 `createConfirmDialogOverlay`、打开函数 `openConfirmScene`/`openExitConfirm`/`openQuitGameConfirm`/`openRestoreDefaultsConfirm`/`openClearSaveConfirm`。
- `src/view/pages/confirm-demo.ts`：阶段 5 临时验收入口（根页「B-09 退出/确认预览」+ 实时 15s 倒计时 + 5 个场景按钮；`createConfirmDemoApp`/`bootConfirmDemoApp`；只演示弹层交互，不实现业务状态）。
- `tests/confirm.test.mjs`（9 项）。
- `scripts/render-b09-evidence.mjs`、`evidence/b09/ui/*`（5 个场景 SVG/PNG/JSON 与 `render-summary.json`）。
- `evidence/b09/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：导出 B-09 模块与预览入口。
- `src/view/pages/README.md`：补充 B-09 与预览入口说明。
- `package.json`：`test:unit` 加入 `tests/confirm.test.mjs`。
- `README.md`：补充 B-09 与预览入口说明。
- `src/main.ts`：由 `bootComingSoonDemoApp` 改为 `bootConfirmDemoApp`（2026-12-19 追加临时验收入口；B-02 首页接入后替换）。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/*`、`src/platform/*`、`config/*` 及任何现有页面模块。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/confirm.test.mjs` | 0 | tests 9, pass 9, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 232, pass 232, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1554227 bytes, package sha256 `8554939b53af54db6569baccbba221d46e594f359d95f1fc9cb48e51a2e1a901`；game.js 95.6kb，含预览入口） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1554227 bytes，同一摘要） | `dist/meta/package-report.json` |
| `node scripts/render-b09-evidence.mjs` | 0 | 生成 5 个场景 SVG、5 份场景 JSON 与 `render-summary.json` | `evidence/b09/ui/*.svg`、`*.json` |
| Edge 无头截图（5 个 SVG） | 0 | 5 张 PNG 均为 750×1334（cancel-match 38735B / clear-save 42225B / quit-game 37191B / restore-defaults 42637B / SCR13-E01 42891B） | `evidence/b09/ui/*.png` |

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b09-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b09\ui\SCR-13-SCR13-E01.png" "file:///E:/codexProject/zzdjs/evidence/b09/ui/SCR-13-SCR13-E01.svg"
```

## 验收用例映射

| 用例 / 状态行 | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| SCR13-E01 退出 AI 局 | JYKJ-60 | 通过（本地渲染） | `evidence/b09/ui/SCR-13-SCR13-E01.png/.json`、`tests/confirm.test.mjs` | 标题「退出本局？」；说明含「无奖励、不计战绩、掉局不掉碎片、不清养成」「本轮操作不再结算」；「继续对局 / 退出并结算」；默认焦点继续；危险描边；倒计时「剩余 12s」由调用方实时提供 |
| UI-AC-47 局内返回 → SCR-13 | JYKJ-60 | 通过（组件层） | `tests/confirm.test.mjs` | 模态可见、说明含掉局不掉碎片/不清养成、默认焦点在继续；业务触发点由 B-10/C-09 接入 |
| UI-AC-40 退出确认不掉碎片不清养成 | JYKJ-60 | 通过（文案层，业务未实现） | `tests/confirm.test.mjs`（静态边界） | 本单不实现离局结算；回调仅交给调用方 |
| OVL-04 通用二次确认 / 恢复默认 / 清档 / 退出游戏 | JYKJ-60 | 通过（本地渲染） | `evidence/b09/ui/OVL-04-*.png/.json`、`tests/confirm.test.mjs` | 恢复默认非危险主按钮；清档/退出游戏危险描边；取消匹配非危险；位置一致、语气按场景切换 |
| 确认/取消/系统返回/遮罩 | JYKJ-60 | 通过（本地） | `tests/confirm.test.mjs` | 四种路径单次结算；`dismissible=false` 时遮罩/返回无效；点击卡内空白不误触 |
| UI-AC-105 弹窗按钮热区 ≥88 | JYKJ-60 | 通过（布局断言） | `tests/confirm.test.mjs` | 5 场景 × 5 组偏好 × 2 组安全区：按钮高 88、宽 ≥88、卡宽 ≤590 且在安全区内 |
| UI-AC-50 共用确认样式/默认焦点在取消或继续 | JYKJ-60 | 通过（本地） | `tests/confirm.test.mjs` | 复用同一卡片与按钮位置；所有预置 `defaultAction=cancel`；危险仅描边 |
| 退出确认期间倒计时继续 | JYKJ-60 | 通过（本地 AppShell 集成） | `tests/confirm.test.mjs` | 打开弹层不触发页面 `onPause`，底层 `update` 持续；倒计时读数从 15s→12s→4s 实时变化且 ≤5s 标紧急 |
| 可被 B-02/B-05/C-09 复用 | JYKJ-60 | 通过（本地集成） | `tests/confirm.test.mjs` | 四个预置与自定义场景均在 AppShell 中打开/确认/遮罩取消并保持当前页面不变 |
| 不实现清档/退出业务状态本身 | JYKJ-60 | 通过（静态检查） | `tests/confirm.test.mjs` | `confirm.ts` 不导入 `core/`、平台实现、存档、网络/支付/奖励，无定时器；预览入口只调用弹层回调并显示结果 |
| 阶段 5 预览入口（为何不再是「未开放入口演示」） | JYKJ-60 | 通过（本地 AppShell 集成） | `tests/confirm.test.mjs`（新增第 9 项） | `src/main.ts` 改启动 `bootConfirmDemoApp`；根页 5 个场景按钮打开对应弹层、倒计时继续、取消/确认/系统返回更新结果并关闭弹层 |

## 未验证项与剩余风险

- **抖音开发者工具/真机画面与字体**：未验证。本记录截图为本地 Canvas→SVG→Edge 无头渲染，未在抖音开发者工具或真机确认中文字体替换、遮罩观感、倒计时胶囊与像素对齐；由页面接入后的 E-09 承接。
- **完整局内背景与回合计时**：本组件证据仅渲染模态层（遮罩+倒计时胶囊+卡片）；遮罩下的备战/战斗页面（SCR-05/07/08）和 15s 权威倒计时由 B-10/C-09 绘制/驱动。本单已用 AppShell 集成测试证明打开弹层不会暂停页面 update，但未与真实回合状态机联调。
- **业务状态本身**：按任务边界，`onConfirm` 触发后的离局结算（SCR-09「离局」不展示未获得碎片）、清档重建默认档案、恢复默认偏好写入、退出游戏返回宿主均未实现；由 B-02/B-05/C-09/C-10 接入并验证。清档实际接口（如需要 `confirmClear` 两步语义）由 C-10/E-08 决定。
- **B-00 与 B-09 弹窗并存**：`src/view/ui/modal.ts` 的 `openConfirm` 仍保留（B-00 画廊在用）；新页面统一使用 B-09 `openConfirmScene` 即可获得倒计时胶囊、安全区与场景预置。后续如决定收敛到单一组件，可在 B-00 后续变更中合并，不影响本单已冻结 API。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b09/ui/*.json` 中 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-09）`。工作区同时存在阶段 5 其它子工单的未提交改动，本单未触碰。

## 下一责任与交接

- 当前交付已交回父任务 JYKJ-44 收口，待人类决策人验收后在 JYKJ-60 确认。
- 后续：B-02 使用 `openQuitGameConfirm`（主界面系统返回）；B-05 使用 `openRestoreDefaultsConfirm`/`openClearSaveConfirm`；C-09 使用 `openExitConfirm(app, theme, { remainingSeconds })`（倒计时继续由调用方提供实时剩余秒数）；B-08 可使用 `openConfirmScene(app, theme, "cancel-match")`；E-09 真机验证弹窗观感与热区。
- 阶段 5 预览入口：`src/view/pages/confirm-demo.ts` 与 `src/main.ts` 当前启动 `bootConfirmDemoApp`；B-02 首页/主界面完成时把 `src/main.ts` 切回正式入口，B-07 演示仍由 `bootComingSoonDemoApp` 保留。
- 回滚方式：删除 `src/view/pages/confirm.ts`、`src/view/pages/confirm-demo.ts`、`tests/confirm.test.mjs`、`scripts/render-b09-evidence.mjs`、`evidence/b09/`，并还原 `src/main.ts`、`src/view/pages/index.ts`、`src/view/pages/README.md`、`package.json` 与 `README.md` 中 B-09 相关行。
