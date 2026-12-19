# B-00 通用组件与设计令牌 — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-55（B-00）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R24，§4/§10/§12.7）、`字战三国_UI状态表_v0.1.csv`

## 结论

本地通过：设计令牌、大字/高对比/减少动效偏好钩子、九宫格按钮、标题栏（含 200px 胶囊避让与安全区）、通用确认弹窗（OVL-04）、原因提示条（OVL-03）、列表行、字牌底框、安全区换算与 200ms 交互保护已实现；组件画廊在本地替身下可启动并完成偏好切换、按钮去重、弹窗确认/取消/返回、提示条自动消失/常驻、列表与字牌选择。`typecheck`、`npm test`（87/87）、`config:check`、`build:douyin`、`package:check` 全部通过。

2026-12-19 人类决策人 HuangWei 在 JYKJ-55 评论确认“抖音开发者工具和真机已验证”（人工确认；设备型号、系统/抖音版本、开发者工具版本、逐项截图与日志未采集，记为 `未采集`，不补造）。因此此前列出的开发者工具/真机运行项关闭。

2026-12-19 HuangWei 在同一 issue 进一步确认“键盘遍历成功”（人工确认；键盘/手柄具体设备与逐项记录未采集）；并拍板 `sem/warning #8A6118` **不加深**（保持规格原值；提示条 warning 标题继续用 `text/secondary` + 左侧色条，正文不使用该 token）。

证据边界：`evidence/b00/ui/` 截图为**本地 Canvas→SVG→Edge 无头渲染的 750×1334 PNG**，仍不等同于开发者工具/真机截图，按本地证据保留；真机帧率/内存与正式美术字体授权（U5，B-00 不打包字体文件）仍未验证（见“未验证项”）。

## 变更范围

新增：

- `src/view/ui/tokens.ts`：色板/字号/间距/圆角/描边/动效/触控/布局令牌，`createTheme` 偏好解析，`contrastRatio` 等对比度工具。
- `src/view/ui/draw.ts`：圆角矩形/圆/虚线框/文本/两行截断基础绘制（仅使用 `PlatformCanvas2DContext` 已有方法）。
- `src/view/ui/nine-slice.ts`：九宫格切分与绘制遍历。
- `src/view/ui/button.ts`：主/次/危险/图标按钮与常态/按下/禁用/加载/焦点。
- `src/view/ui/title-bar.ts`：标题栏布局/绘制/命中（88 内容行、安全区上边距、返回与动作 88×88、200 胶囊避让）。
- `src/view/ui/modal.ts`：OVL-04 通用确认弹窗（遮罩、双 88 高按钮、危险描边式、默认焦点、单次结算、不可关闭拦截）。
- `src/view/ui/toast.ts`：OVL-03 原因提示条（两行文案、语气色条、目标高亮、成功 1.5s 自动消失、失败常驻、非模态）。
- `src/view/ui/list-row.ts`：列表行（无外框、1px `line/list` 分隔线、选中左 6px 朱红条 + `accent-soft` 底纹）。
- `src/view/ui/glyph-card.ts`：字牌底框（纸纹底、2px 青铜边、4px 类型条、选中 3px 朱红、空位/换字中虚线、墨绿进度条）。
- `src/view/ui/safe-area.ts`：安全区屏幕像素→750×1334 逻辑像素换算与内容区。
- `src/view/ui/interaction.ts`：200ms 连点去重与横滑后 200ms 保护。
- `src/view/ui/gallery.ts`：组件画廊与 `getGalleryState()` 探针。
- `src/view/ui/index.ts`、`src/view/ui/README.md`。
- `tests/ui-kit.test.mjs`（18 项）。
- `scripts/render-ui-evidence.mjs`（本地 Canvas→SVG 证据渲染脚本）。
- `evidence/b00/verification.md`、`evidence/b00/ui/*.svg|png|json`。

修改：

- `src/main.ts`：由 A-01 演示切换为 B-00 组件画廊启动（`bootGalleryApp`）；A-01 `src/app/demo.ts` 保留未删。
- `package.json`：`test:unit` 增加 `tests/ui-kit.test.mjs`。
- `README.md`：补充 B-00 说明。

未修改：`src/app/*`、`src/view/canvas/*`、`src/core/*`、`src/platform/*`、`config/*`、父任务与其它子工单文件。改动未提交 Git（由父任务 JYKJ-44 收口时统一处理）。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/ui-kit.test.mjs` | 0 | tests 18, pass 18, fail 0 | 终端输出 |
| `npm.cmd run test:unit` | 0 | tests 71, pass 71, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 87, pass 87, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（23 files, 185686 bytes, package sha256 `a82fcad45686bfa0679d7d7c02755a7758dbeee3595e2a7c841a550f4f2f2b30`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（23 files, 185686 bytes, 同摘要） | `dist/meta/package-report.json` |
| `node scripts/render-ui-evidence.mjs` | 0 | 生成 5 个 SVG（gallery-base / gallery-accessibility / OVL-04-confirm-danger / OVL-03-toast-failure / OVL-03-toast-success） | `evidence/b00/ui/*.svg`、`render-summary.json` |
| Edge 无头截图（5 个 SVG） | 0 | 5 个 PNG 均为 750×1334（168694 / 209242 / 139483 / 159757 / 158297 bytes） | `evidence/b00/ui/*.png` |

Edge 命令（每个 SVG 执行一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b00-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b00\ui\<name>.png" "file:///E:/codexProject/zzdjs/evidence/b00/ui/<name>.svg"
```

## 验收映射

| 验收项 | 结果 | 测试 / 证据 |
|---|---|---|
| OVL-03/OVL03-N01 原因提示条：文案+目标高亮+自动消失/重试 | 通过（组件级；业务资源不扣减待 B-11/C-04 联调） | `tests/ui-kit.test.mjs`：`toast OVL-03 wraps...`、`openToast is non-blocking...`；`evidence/b00/ui/OVL-03-OVL03-N01.json/.png` |
| TC-UI-05 750×1334 基准与安全区 | 通过（本地逻辑/布局） | `tests/ui-kit.test.mjs`：`safe area baseline 750x1334...`、`title bar keeps 88px content row...`、`gallery renders...`；`evidence/b00/ui/B00-gallery-base.json/.png` |
| UI-AC-61 色盲双编码 | 通过（组件设计断言；模拟器未执行） | 字牌类型条颜色 + 状态文字/边框/虚线、列表头像圆形 vs 碎片方形、提示条左侧色条+标题文字；`glyph card frame...`、`list row...`、`toast...` |
| UI-AC-62 对比度 | 通过（令牌对比度计算；真机工具未执行） | `contrast helpers enforce...`：正文/次文本/主按钮字/成功/危险 ≥4.5:1，边线/焦点/装饰金 ≥3:1 |
| UI-AC-63 焦点环 | 通过 | `button variants...`、`drawButton paints...`（3px `focus/ring` + 2px 外发光）；`dialog` 默认焦点态见 `OVL-04-confirm-danger.png`；2026-12-19 HuangWei 确认键盘遍历成功（人工确认，细节未采集） |
| UI-AC-64 减少动效 | 通过 | `accessibility hooks...`：所有补间时长 0、`pulse=false`、按下缩放 1；`gallery-accessibility.png` |
| UI-AC-65 触控目标 ≥88 | 通过 | `button variants...`、`title bar...`、`confirm modal layout...`、`touch and edge hooks...`；画廊/弹窗/标题栏命中区 ≥88 且不重叠 |
| UI-AC-66 无手势操作 | 通过（组件层全部可点按） | 弹窗确认/取消/返回、提示条非模态与返回关闭、列表行/字牌点选均由 `gallery renders...` 覆盖；业务页码胶囊等由 B-10/B-11 落地 |
| UI-AC-67 连点/横滑防误触 | 通过（钩子 + 画廊主按钮） | `action gate enforces...`、`gallery renders...`（200ms 内二次点按显示“主按钮：200ms 去重”，提示条非阻塞）；横滑后 200ms 锁定 `noteSwipeEnd` 已测，实际横滑容器由 B-10 接入 |
| UI-AC-85 字体与字号 | 通过（B-00 范围：字号 ≥20、字重与标题字距钩子；不打包字体文件） | `accessibility hooks...`（基础/大字所有字号 ≥20；标题无额外字距设置）；当前使用系统 `serif`/`sans-serif` 兜底。正式美术/发布前字体商用授权（U5）另由美术/发行确认，不阻塞 B-00 关闭 |
| UI-AC-98 边缘手势安全距离 | 通过（钩子常量）；实际布局未验证 | `TOUCH_TOKENS.edgeGestureInset = 48`（40–48 内），`touch and edge hooks...`；候选/兵营容器由 B-10 落地 |
| UI-AC-105 弹窗按钮热区 | 通过 | `confirm modal layout...`：取消/确认均为 88 高、宽 ≥88；`OVL-04-confirm-danger.png` |
| UI-AC-107 朱红三级 | 通过 | `button variants...`：主按钮唯一实底 `action/primary`；危险按钮纸底+危险描边+暗红字；字牌选中 3px 朱红描边（`glyph card frame...`） |
| UI-AC-122 分隔线与网格时机 | 部分通过（列表分隔线通过；六边格网格时机不在 B-00 组件范围） | `list row...`：无外框、1px `line/list`、选中 6px 朱红条；六边格“仅拖拽/选位画线”由 B-10/B-14 战场实现与联调验证 |
| 大字/高对比/减少动效钩子 | 通过 | `accessibility hooks...`、`gallery-accessibility.png`；字牌字号 42→53 / 30→38，行高 1.4→1.68，高对比边线 2/3px |

## 组件画廊截图

| 文件 | 内容 |
|---|---|
| `evidence/b00/ui/gallery-750x1334.png/.svg` | 默认态组件画廊（750×1334） |
| `evidence/b00/ui/gallery-accessibility.png/.svg` | 大字 + 高对比 + 减少动效开启 |
| `evidence/b00/ui/OVL-04-confirm-danger.png/.svg` | 危险确认弹窗（默认焦点取消） |
| `evidence/b00/ui/OVL-03-toast-failure.png/.svg` | 失败原因提示条 + 目标按钮高亮 |
| `evidence/b00/ui/OVL-03-toast-success.png/.svg` | 成功提示条（1.5s 自动消失） |

## 未验证项与剩余风险

- **抖音开发者工具/真机**：2026-12-19 由人类决策人 HuangWei 在 JYKJ-55 评论确认真机与开发者工具验证成功（人工确认；设备型号、系统/抖音版本、工具版本、逐项日志与截图未采集，记为 `未采集`）。`src/main.ts` 已切到画廊且 `build:douyin`/`package:check` 通过；真实宿主 Canvas 文本渲染、安全区与返回键的具体观测值未采集，不据此推定 E-09 性能/分辨率通过。
- **正式美术字体商用授权（U5）**：B-00 不打包任何字体文件，当前使用设备系统 `serif`/`sans-serif` 兜底；若正式美术后续引入/内置具体字库（如方正清刻本悦宋等需购买授权的字体，或思源宋体/思源黑体等开源字体），需在正式美术/发布前确认授权，不阻塞 B-00 关闭。
- **键盘/手柄焦点遍历（UI-AC-63）**：2026-12-19 HuangWei 确认“键盘遍历成功”（人工确认，设备与逐项记录未采集）；本单组件提供焦点态与 3px 焦点环样式。
- **色盲模拟器（UI-AC-61）**：未用外部模拟器截图，仅按形状/文字/描边双编码实现与断言。
- **`sem/warning` 对比度**：规格值 `#8A6118` 对 `bg/base #F3E4BD` 实测 **4.38:1**（规格估算约 4.6:1）。2026-12-19 HuangWei 已拍板**不加深**，令牌保持原值；提示条 warning 标题用 `text/secondary`（7.79:1）+ 左侧色条承担语气，正文不使用该 token；风险保留记录，不阻断关闭。
- **`line/list #C4B18E`**：对 `bg/raised` 实测 1.49:1，按规格 R12 作为结构分隔线（配底纹/选中条使用），不满足“UI 边界 ≥3:1”的通用门禁；不单靠颜色承重。
- **UI-AC-122 网格时机**：六边格网格属战场渲染（B-10/B-14/C-01），本单只覆盖列表分隔线。
- **UI-AC-98 / 200ms 横滑保护接入**：仅交付常量钩子与 `createActionGate`，实际容器边距与横滑判定由 B-10 接入后验证。
- **大字大卡（120–132）**：本单提供字号 ×1.25 与字牌字号放大，兵营大卡布局由 B-10/B-11 实现。
- **真实安全区**：仅在单元测试中验证留边/刘海/横屏换算；当前 `contain` 视口下 16:9 手机刘海位于上下留边内，逻辑 inset 为 0；真机异形屏数据未采集。
- **真机帧率/内存/触控手感**：未测，属 E-09。

## 下一步与承接人

- 交父任务 JYKJ-44 复核；阶段 4 其它子工单（A-02/C-02/C-04）并行完成后由父任务汇总。
- 后续：B-01/B-02/B-05 使用本单标题栏/按钮/弹窗/提示条/令牌；B-10/B-11 使用列表行与字牌底框并接入大卡、横滑保护与 200ms 去重；E-09 做真机截图与性能验收。
- 改动尚未提交 Git，待父任务收口时统一提交/推送。
