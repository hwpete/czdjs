# E-03 S0 环境与宿主探针记录

- 记录日期：2026-12-18（Asia/Shanghai）
- 目标端：抖音小游戏（`microgame`，AppID `ttaa97dc2a34e6bc3f02`）
- 结论：**模拟器部分完成；真机与部分宿主事件未验证，E-03 未收口，状态 `blocked`。**
- 本记录只用于 E-03 宿主与输入/渲染风险检查，**不是 E-09 的最终性能验收**。

## 1. 本机与工具矩阵

| 项目 | 实际观测 | 状态 |
|---|---|---|
| 操作系统 / 架构 | Windows 10 Home 26H2（build 26300.10251），AMD64 | 已采集 |
| Node / npm | Node `v24.22.3`；npm `11.19.1`；与 `.nvmrc`、`package.json.engines`、`packageManager` 一致 | 通过 |
| Git | `git version 2.45.1.windows.1` | 已采集 |
| VS Code | PATH 无 `code`，常见安装路径也未发现 | 未采集（缺版本） |
| 抖音开发者工具 | `抖音开发者工具.exe` 文件版本 `4.5.7` / ProductVersion `4.5.7.0`，resources app package `4.5.7`；满足技术选型报告 v2.0 §0.3 的 `≥4.5.7` | 已采集 |
| 开发者工具编译版本 | CLI 未暴露该字段，需在工具“详情”面板人工登记 | 未采集 |
| 模拟器基础库 / core | Runtime URL core `4.33.0.1`；游戏内 `SDKVersion=4.33.0`；宿主 `version=6.6.3`、`appName=devtools`；实现 `平台=devtools`、`系统=iOS 15`、`model=iPhone 15 Pro`、`pixelRatio=3` | 仅模拟器观测 |
| 默认 / 最新基础库版本 | 工具“详情”面板未采集 | 未采集 |
| AppID 类型 | `ttaa97dc2a34e6bc3f02`，`project.config.json.compileType=game`；E-00 已冻结 `projectType=microgame`、`techType=2` | 已确认 |
| Android 真机 | 决策人确认机型为小米 15；系统版本、抖音版本、基础库/core、是否具备低档覆盖均未采集 | 部分确认；真机验证未验证 |
| iOS 真机 | 决策人确认机型为 iPhone 15；iOS、抖音版本、基础库/core 未采集 | 部分确认；真机验证未验证 |
| 低档 Android | 小米 15 不能作为低档 Android 覆盖证据，E-00 已标记待确认 | 未满足 / 待确认 |

## 2. 构建与包体门禁

最终代码包含 `src/main.ts`、`src/probe.ts`（单入口 IIFE，目标 `es2017`）。

| 命令 | 结果 |
|---|---|
| `npm.cmd run typecheck` | 退出码 `0`，TypeScript `5.9.3` strict/noEmit 无错误 |
| `npm.cmd run build:douyin` | 退出码 `0`；`dist/douyin/` 5 个文件，总计 `21068` 字节；package SHA-256 `8058582295b1aa0bf6a9229a173b022302a999156d397adb8fdd168ab8925217` |
| `npm.cmd run package:check` | `PASS`；`violations=[]`，分类与白名单检查通过 |

构建元数据位于 `dist/meta/build-meta.json`；该目录与 sourcemap 不进入 `dist/douyin/`。本次构建记录的 `git.dirty=true` 是因为功能改动在验证后才提交，构建字节已由上表 SHA-256 固定。

## 3. 抖音开发者工具模拟器实测

运行坐标链：项目 `dist/douyin/` → 类型 `microgame` → Lite 窗口；本文保留的日志与截图来自隔离窗口 `windowId=5`。

- 编译动作：`douyinide simulator-compile -c Codex --window-id <id>` 返回 `ok:true`；最终隔离窗口的 console 中无 `level=error`（仅运行时 verbose 提示与 info 日志）。
- 冷启动：console 记录 `[CZDJS_E03] boot` 与 `lifecycle:show count=1 scene=990001 showFrom=10`；Canvas 2D 成功创建；画面为竖屏。
- 逻辑/物理视口观测：
  - `screenWidth=393`、`screenHeight=852`、`windowWidth=393.6000061035156`、`windowHeight=852`、`pixelRatio=3`。
  - 逻辑舞台 `750×1334`，等比缩放 `scale=0.524`，水平居中偏移 `offsetX=0`，垂直偏移 `offsetY=76.492`。
  - 上屏 Canvas 实际 backing store：`1179×2556`；变换使用 `pixelRatio * scale` 与 `pixelRatio * offset`，等价于在 3x 物理像素上绘制 750×1334 逻辑坐标。
  - 模拟器返回 `safeArea={left:0,top:0,right:393,bottom:852,width:393,height:852}`，换算后安全区为完整 `750×1334`；绿色 SAFE AREA 边框已显示。**这是模拟器值，不可替代刘海/圆角真机安全区验证。**
- 轻量风险探针（100 tokens + 120 units，5 秒）：
  - `samples=299`、`durationMs=5003`、`avgFps=59.76`、`P50=14ms`、`P95=21ms`、`P99=21ms`、`max=35ms`。
  - 模拟器平均 FPS 未低于 30；此数值只用于尽早暴露换栈风险，**不能替代 E-09 必测真机采样，不能写成真机通过**。

## 4. 触摸与生命周期观测

证据：`evidence/s0/console-after-outside-swipe.json`、`evidence/s0/screenshots/03-after-outside-swipe.png`；轨迹：`evidence/s0/touch-trajectory-inside.json`、`outside.json`。

- **inside swipe**（`miniapp-swipe --trajectory-file touch-trajectory-inside.json`，4 个输入点；CLI 实际注入 5 个宿主回调）：
  - `touch:start hit=true`，screen `(144.07,400)`，logical `(274.95,617.38)`
  - `touch:move hit=true`，`(184.09,416)` → logical `(351.32,647.92)`
  - `touch:move hit=true`，`(240.12,436)` → logical `(458.25,686.08)`
  - `touch:move hit=true`，`(280.14,448)` → logical `(534.62,708.98)`
  - `touch:end hit=true`，screen `(280.14,448)`，logical `(534.62,708.98)`
  - 结论：宿主 `tt.onTouchStart/Move/End` 可达，坐标换算与目标矩形命中逻辑在模拟器内均得到状态探针和截图双重支持。
- **outside trajectory**（`touchstart` 与 `touchend` 同在 `(196.1,560)`，logical `(374.24,922.73)`，在目标矩形外）：
  - 目标外回调 `hit=false`；但当前 `miniapp-swipe` 起止相同时额外注入了 `id=1` 的第二组 start/end，位置为 `(178,589)`，同样 `hit=false`。
  - 最终保留截图显示原始 host 回调累计：`S/M/E/C=3/3/3/0`、`HIT=5`、`MISS=4`；`console-after-outside-swipe.json` 完整保留这 16 条消息。另有 `miniapp-tap` 在另一隔离窗口出现“同一坐标两次 `touch:start` + 一次 `touch:end`”的 CLI/宿主注入异常，见 `console-after-outside-tap.json` 与 `03-after-outside-tap.png`。未把异常归因给游戏逻辑，也没有丢弃原始回调。
- **未验证项**：
  - `tt.onTouchCancel` 已注册，但 CLI 未提供可触发系统取消的入口，**未验证**（无实际 cancel 观察，不写成通过）。
  - `onShow` 冷启动回调已观测；`onHide` 与前台恢复（后台/前台切换暂停/恢复）没有 CLI 触发入口，**未验证**。
  - 重进：隔离重开项目窗口可在 console 看到新的 boot/show；不代表真机杀进程重进，真机重进 **未验证**。

## 5. 官方接口依据（核对日期 2026-12-18）

以下均为抖音开放平台小游戏 JavaScript API 文档：

| 用途 | 官方文档路径 | 关键核对点 |
|---|---|---|
| 创建屏幕/离屏画布 | `/docs/resource/zh-CN/mini-game/develop/api/drawing/picture/tt-create-canvas` | 首次调用在屏幕上创建 Canvas；基础库 1.31.0；清除 DPR 模糊需按 `screenWidth/screenHeight * pixelRatio` 设置 |
| 2D 上下文 | `/docs/resource/zh-CN/mini-game/develop/api/drawing/picture/canvas-get-context` | `canvas.getContext("2d")`；基础库 1.31.0；不支持 `clip` 等特性，本探针避免使用 |
| 系统信息/安全区 | `/docs/resource/zh-CN/mini-game/develop/api/system/system-information/tt-get-system-info-sync` | 宽高为逻辑像素；`pixelRatio`、`safeArea`（1.51.0）与 `deviceScore`；physical = logical × pixelRatio |
| 触摸事件 | `/docs/resource/zh-CN/mini-game/develop/api/system/click-event/tt-on-touch-start` 等 | `tt.onTouchStart/Move/End/Cancel`；Touch 提供 `identifier`、`screenX`、`screenY` |
| 生命周期 | `/docs/resource/zh-CN/mini-game/develop/api/system/lifecycle/tt-on-show`、`tt-on-hide` | `tt.onShow` 为回到前台；`tt.onHide` 为隐藏到后台 |
| 帧循环 | `/docs/resource/zh-CN/mini-game/develop/api/drawing/frame-rate/request-animation-frame` | 全局 `requestAnimationFrame(callback)`；每帧显示后必须重新调度 |

## 6. §0.9 九项环境自检状态

| # | 检查项 | 当前状态 | 依据 / 缺口 |
|---|---|---|---|
| 1 | 运行时 | **通过** | Node `v24.22.3`、npm `11.19.1` 与 `.nvmrc`、`package.json` 一致 |
| 2 | 依赖 | **通过（E-01/E-02 基线）** | 既有锁文件与 `npm ci` 基线；本轮未修改依赖或锁文件 |
| 3 | 类型 | **通过** | `npm.cmd run typecheck` 退出码 0 |
| 4 | 配置 | **未验证（依赖 E-05/E-06）** | `config:check` 尚未实现，正式 `configVersion` 仍为 `null` |
| 5 | 测试 | **未验证（依赖 E-05）** | `npm test` 尚未落地 |
| 6 | 构建 | **通过** | `build:douyin`、`package:check` 通过；21068 bytes；见上 |
| 7 | 平台导入 | **通过（模拟器部分）** | IDE 4.5.7 编译 `ok:true`、无 error；模拟器 Canvas 2D、750×1334 逻辑尺寸、DPR/视口变换、SAFE AREA、触摸 start/move/end 与命中有日志和截图 |
| 8 | 真机 | **未验证（阻塞）** | Android 小米 15 / iOS iPhone 15 未连接到本执行环境，未扫码真机预览；系统/抖音/core/前后台/取消/重进未采 |
| 9 | 版本登记 | **未通过（缺字段）** | 已登记 OS、Node/npm/Git、IDE 版本、模拟器 core；缺 VS Code 版本、IDE 编译版本、默认/最新基础库、两台真机 OS/抖音/core |

## 7. 未收口项与结束条件

E-03 当前阻塞点不是更多模拟器重编译，而是缺少本执行环境无法代替的真机/人工证据：

1. 用随本任务评论附带的 `douyin-preview-qrcode.png` 让授权人员在小米 15 与 iPhone 15 安装的抖音客户端扫码进入（二维码/链接不入 Git，避免公开仍有有效期的预览入口）。
2. 在真机采集并补录：Android/iOS 版本、抖音版本、基础库/core、竖屏 Canvas 与安全区、触摸 start/move/end/cancel 与命中、冷启动/重进、前后台暂停/恢复、console error、风险探针结果；任何缺失项保留 `未验证（原因）`。
3. 真机任一必测设备联压平均 FPS `<30` 时立即记录并升级决策，停止扩展适配层。
4. 九项自检全部登记后交 E-05 复核；本任务不预填 E-05/E-06 待完成的检查项为通过。
