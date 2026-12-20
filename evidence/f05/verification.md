# F-05 全屏显示修复验证记录

日期：2026-12-20
范围：仅 AI 本地对局、抖音小游戏；不改玩法数值、配置表、存档 schema。

## 改动摘要

- `src/view/canvas/viewport.ts`：竖屏高宽比 ≥ 9:16 时改为按宽度铺满：`scale = screenWidth / 750`，`logicalHeight = screenHeight / scale`，`offsetX = 0`、`offsetY = 0`；画布 backing 与屏幕像素一致，不再出现上下 letterbox。横屏/矮屏保留原 contain 方案。
- `src/app/index.ts`：渲染 `RenderContext.logicalHeight` 与裁剪区使用动态逻辑高度；错误兜底页同步动态高度。
- `src/view/ui/safe-area.ts`：安全区上下/裁剪改用 `viewport.logicalHeight`；`SafeAreaInsets` 增加 `logicalHeight` 字段；胶囊避让按动态逻辑坐标换算。
- `src/view/ui/modal.ts`、`src/view/pages/confirm.ts`：二次确认弹窗 mask 与居中位置使用动态逻辑高度。
- 页面布局与绘制（启动、教学、主界面、阵容、图鉴、设置、个人信息、匹配、备战/备战动作/规则、锁定公开、战斗、结算、科技三选一/只读/详情、断线重连、资料、未开放、合规、确认页、组件画廊、布阵弹窗）：布局输入支持 `logicalHeight`，底部导航/按钮/操作区/弹层锚定到 `logicalHeight - safeBottom`，中间区域按可用高度伸缩或居中，背景铺满到动态逻辑高度。
- 测试：`tests/fullscreen-cases.mjs`（由 `tests/app-shell.test.mjs` 载入）覆盖 400×890、390×844、360×800、375×667、750×1334 视口矩阵，AppShell 动态渲染/触控映射，安全区动态换算，以及主要页面布局在 1668.75 逻辑高度下的底部锚定、居中、无裁切和内容区增长；同步更新 `tests/app-shell.test.mjs`、`tests/ui-kit.test.mjs` 中原先假设 letterbox 的断言。
- 冒烟脚本：`scripts/check-f05-fullscreen.mjs`（400×890 真实 runtime 启动，输出见 `evidence/f05/smoke-output.json`）。

## 实测结果

| 检查 | 结果 |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd test` | PASS（467/467） |
| `npm.cmd run config:check` | PASS（config_version 2.0.0，35 artifacts） |
| `npm.cmd run assets:check` | PASS（49 resources，1,368,520 bytes） |
| `npm.cmd run test:map` | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm.cmd run build:douyin` | PASS（72 files，2,625,460 bytes，sha256 `20418ca5b7727c0c7117f941542e2d928db50641e9e3263b71b5c2ac797dcb84`） |
| `npm.cmd run package:check` | PASS（72 files，2,625,460 bytes，同一 sha256） |
| `node scripts/check-f05-fullscreen.mjs` | PASS：400×890 → `logicalWidth=750`、`logicalHeight=1668.75`、`scale=0.533333`、`offsetX/offsetY=0`、backing `1200×2670`；启动页 `SCR-00`，无 runtime 错误 |

视口矩阵断言（`tests/fullscreen-cases.mjs`）：

- 400×890：scale 0.533333，逻辑高 1668.75，offsets 0。
- 390×844：scale 0.52，逻辑高 1623.0769，offsets 0。
- 360×800：scale 0.48，逻辑高 1666.6667，offsets 0。
- 375×667：scale 0.5，逻辑高 1334（9:16 基准），offsets 0。
- 750×1334：scale 1，逻辑高 1334，offsets 0。
- 400×890 胶囊换算：`x≈586.5`、`y≈18.75`、`right≈735`、`bottom≈78.75`，与顶栏 0–88 重叠，`contentRight=579`（`capsule.x - 8` 取整）；不再出现旧 letterbox 下胶囊落在画布上方黑边的假设。

## 未验证项

- 抖音开发者工具与小米/Android/iPhone 真机的逐页截图、真实字体渲染与安全区/胶囊视觉对齐：未验证（需真机按 400×890 打开开发者工具核对顶部胶囊避让与底栏贴底）。
- 真机触控命中、缩放/平移/双指捏合、前后台切换、滚动流畅度与帧率：未验证（交 E-09/T-01）。
- 本轮未修改 B-19 等既有未提交工作区改动；本单提交仅包含 F-05 相关文件。
