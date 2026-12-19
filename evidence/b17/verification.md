# B-17 断线重连页（SCR-12，保留页、首版不验收）— 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-66（B-17）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b`（阶段 5 改动尚未提交）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.13、U37、§5.20 UI-AC-105）、`字战三国_UI状态表_v0.1.csv`（SCR-12 / SCR12-R01–R05）、`字战三国_UI线框_v0.1.html`（SCR-12a/b/c）

## 结论

通过（本地验证范围）。按 UI 状态表 SCR-12 与 U37/R14 交付 SCR-12 静态页面/状态模板，覆盖 5 个状态行（连接中 / 已自动提交 / 战斗中重连科技 / 公开阶段断线 / 锁定等待期断线）；页面标记「首版不可达（保留页面）」，**无入口**（`src/main.ts` 与现有页面均不引用），不接网络、账号、匹配、超时恢复或平台 API。首版不纳入验收；后续真人联网版启用时再按规格 §5.13 与 UI-AC-42/56/57 验收。

抖音开发者工具/真机画面与真人版恢复链路未验证（由后续真人版与 E-09 承接）。

## 变更范围

新增：

- `src/view/pages/reconnect.ts`：SCR-12 状态定义（`SCR12-R01`–`SCR12-R05`，映射 SCR-12a/b/c 三套视觉模板）、布局计算（单卡、按钮高 88、安全区、大字/高对比/减少动效）、Canvas 绘制（连接中为阻断遮罩+单卡；失败/已自动提交为居中面板）、命中测试、`createReconnectPage` / `openReconnectPage`。
- `tests/reconnect.test.mjs`（6 项）。
- `scripts/render-b17-evidence.mjs`、`evidence/b17/ui/*`（5 个状态 SVG/PNG/JSON 与 `render-summary.json`）。
- `evidence/b17/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：导出 B-17 模块（仅统一导出，不接入现有页面）。
- `src/view/pages/README.md`：补充 B-17 说明。
- `package.json`：`test:unit` 加入 `tests/reconnect.test.mjs`。
- `README.md`：补充 B-17 说明。

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/*`、`src/platform/*`、`config/*` 及任何现有页面（无入口、无联网）。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/reconnect.test.mjs` | 0 | tests 6, pass 6, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 176, pass 176, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1545737 bytes, package sha256 `f6eb7549ff8d9380abe64d658db8c5d95f9c2d4e11c22886c8051c00694bcbc2`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1545737 bytes，同一摘要） | `dist/meta/package-report.json` |
| `node scripts/render-b17-evidence.mjs` | 0 | 生成 5 个状态场景 SVG、5 份状态 JSON 与 `render-summary.json` | `evidence/b17/ui/*.svg`、`*.json` |
| Edge 无头截图（5 个 SVG） | 0 | 5 张 PNG 均为 750×1334（R01 28177B / R02 36923B / R03 38216B / R04 33789B / R05 40293B） | `evidence/b17/ui/*.png` |

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b17-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b17\ui\SCR-12a-SCR12-R01.png" "file:///E:/codexProject/zzdjs/evidence/b17/ui/SCR-12a-SCR12-R01.svg"
```

## 验收用例映射

| 用例 / 状态行 | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| U37 首版不可达保留页面 | JYKJ-66 | 通过（本地） | `tests/reconnect.test.mjs`、`src/view/pages/reconnect.ts` | `RECONNECT_RETAINED_NOTE`、`firstVersionReachable=false`；`src/main.ts` 与其它页面无引用；`openReconnectPage` 仅显式调用 |
| SCR12-R01 连接中 | JYKJ-66 | 通过（本地渲染） | `evidence/b17/ui/SCR-12a-SCR12-R01.png/.json` | 阻断遮罩+单卡「正在重新连接…」「请稍候，不会重放开局。」，卡内「重试/离开」，不叠自动提交弹窗 |
| SCR12-R02 已自动提交 | JYKJ-66 | 通过（本地渲染） | `evidence/b17/ui/SCR-12c-SCR12-R02.png/.json` | 「已恢复」+徽标「本轮已自动提交」+「已到截止时间，无法补做本轮操作」+「继续对局/返回主界面」 |
| SCR12-R03 战斗中重连科技 | JYKJ-66 | 通过（本地渲染） | `evidence/b17/ui/SCR-12c-SCR12-R03.png/.json` | 科技下轮生效提示、不追溯伤害；仅「继续」 |
| SCR12-R04 公开阶段断线 | JYKJ-66 | 通过（本地渲染） | `evidence/b17/ui/SCR-12c-SCR12-R04.png/.json` | 公开已结束直接进战斗、不重放；仅「继续」 |
| SCR12-R05 锁定等待期断线 | JYKJ-66 | 通过（本地渲染） | `evidence/b17/ui/SCR-12b-SCR12-R05.png/.json` | 回等待态、倒计时按权威值继续不暂停；「等待/退出」 |
| UI-AC-105 按钮热区 ≥88（44pt） | JYKJ-66 | 通过（本地） | `tests/reconnect.test.mjs`（布局断言） | 所有状态动作按钮高 88、宽 ≥88，卡宽 ≤590 |
| 不接网络/账号/匹配/超时恢复 | JYKJ-66 | 通过（静态检查+渲染断言） | `tests/reconnect.test.mjs`（最后两项） | 模块不导入 `core/`、`platform/douyin`、网络/账号/匹配模块；无 `fetch/WebSocket/tt./wx./setTimeout` 等；不依赖平台实现可独立渲染 |
| 安全区/大字/高对比/减少动效 | JYKJ-66 | 通过（本地） | `tests/reconnect.test.mjs` | 5 组偏好 × 2 组安全区 × 5 状态：卡片与控件均在 750×1334 安全区内且不溢出 |
| 无效热区不误触 | JYKJ-66 | 通过（本地） | `tests/reconnect.test.mjs` | 仅动作按钮命中；背景/卡外点击不触发；系统返回被消费不穿透 |

## 未验证项与剩余风险

- **抖音开发者工具/真机画面与字体**：未验证。本记录截图为本地 Canvas→SVG→Edge 无头渲染，未在抖音开发者工具或真机确认中文字体替换、遮罩观感与像素对齐；由后续真人版页面接入与 E-09 承接。
- **真人版恢复链路**：按 U37 不在首版实现。权威状态恢复、锁定等待倒计时按权威值、公开结束直接进战斗、战斗中科技 `next_round`（D22 待确认）等均无实现与验证；启用时需重新评审 UI-AC-42/56/57 与网络/服务端方案。
- **背景占位**：SCR-12 的战场背景当前仅为静态占位（「战场背景（保留页静态占位）」），未接入 C-02 地图/战斗渲染；真实背景由后续局内页面与真人版接入。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b17/ui/*.json` 中 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-17）`。工作区同时存在阶段 5 其它子工单的未提交改动，本单未触碰。

## 下一责任与交接

- 当前交付已交回父任务 JYKJ-44 收口，待人类决策人验收后在 JYKJ-66 确认；首版不纳入验收。
- 后续：真人联网版启动时再启用 `openReconnectPage` 并按 §5.13 完整验收；E-09 负责真机画面与性能证据；若首版评审决定删除保留页，删除 `reconnect.ts`、对应导出/测试/证据与 README 段落即可。
- 回滚方式：删除 `src/view/pages/reconnect.ts`、`tests/reconnect.test.mjs`、`scripts/render-b17-evidence.mjs`、`evidence/b17/`，并还原 `src/view/pages/index.ts`、`src/view/pages/README.md`、`package.json` 与 `README.md` 中 B-17 相关行。
