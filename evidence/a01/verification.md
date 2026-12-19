# A-01 应用壳：页面栈、弹层、输入与渲染循环 — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-53
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`

## 结论

通过（本地 Node + 本地平台替身）；2026-12-19 人类决策人 HuangWei 在 JYKJ-53 评论确认“真机和开发者工具验证成功”（设备型号/版本/截图未采集，记为人工确认）。`src/app` + `src/view/canvas` 应用壳已建立，`src/main.ts` 已从探针切换为应用壳最小演示；本地替身下“启动→页面切换→返回→弹层”链路可跑，typecheck 与全部测试通过。

## 变更范围

- 新增 `src/app/index.ts`：`createApp` 组装页面栈、弹层管理、输入分发、渲染循环、错误边界，导出接口与类型。
- 新增 `src/app/types.ts`：`Page` / `Overlay` / `TouchInput` / `RenderContext`。
- 新增 `src/app/page-stack.ts`、`overlay-manager.ts`、`input-dispatcher.ts`、`render-loop.ts`、`error-boundary.ts`。
- 新增 `src/view/canvas/viewport.ts`：750×1334 逻辑视口换算与 Canvas 2D 创建。
- 新增 `src/app/demo.ts`：本地替身最小演示（主页→详情→返回→通用弹层，含长按提示）；不实现业务页面。
- 修改 `src/main.ts`：由 E-03 探针入口改为 `bootDemoApp(createDouyinPlatform())`；`src/probe.ts` 保留未删除。
- 新增 `src/app/README.md`、`tests/app-shell.test.mjs`；修改 `package.json`（`test:unit` 增加 `tests/app-shell.test.mjs`，保留 C-01 的 `tests/hex.test.mjs`）与 `README.md`。
- 未提交 Git；工作区同时存在 C-01（JYKJ-54）未提交文件，本单未修改其 `src/core/hex/`、`tests/hex.test.mjs`、`scripts/build-test-map.mjs`、`tests/case-map.csv`、`evidence/c01/`。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/app-shell.test.mjs` | 0 | tests 10, pass 10, fail 0 | 终端输出 |
| `npm test` | 0 | tests 69, pass 69, fail 0 | 终端输出 |
| `npm run test:unit` | 0 | tests 53, pass 53, fail 0 | 终端输出 |
| `npm run test:integration` | 0 | tests 16, pass 16, fail 0 | 终端输出 |
| `npm run config:check` | 0 | PASS (config_version 2.0.0, 35 artifacts, content sha256 081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c) | 终端输出 |
| `npm run build:douyin` | 0 | PASS (23 files, 118124 bytes, package sha256 c0608e6dbb5743def72b5f5d144f8a318152efd3fb39d5cbf42e0e20fda43c7a) | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm run package:check` | 0 | PASS (23 files, 118124 bytes, 同摘要) | `dist/meta/package-report.json` |

## 验收映射

| 验收项 | 结果 | 证据 |
|---|---|---|
| 本地替身下启动→页面切换→返回→弹层最小链路可跑 | 通过（本地替身单测） | `tests/app-shell.test.mjs`：`local stub demo covers boot -> switch page -> back -> overlay chain`、`app boot subscribes through Platform...`、`page navigation...`、`overlays consume input...` |
| 页面路由/返回键 | 通过（逻辑单测）；宿主返回键接入未验证 | `back()` 顺序：错误恢复→弹层→页面 `handleBack`→弹栈→根返回 `false`；`tests/app-shell.test.mjs` 覆盖弹层优先、不可关闭弹层拦截、根页面未消费 |
| 弹层管理 | 通过（逻辑单测） | `overlay-manager.ts` 与 `tests/app-shell.test.mjs` 覆盖模态弹层拦截输入/非模态透传/关闭回调/不可关闭弹层 |
| 输入分发（含长按/触摸） | 通过（本地替身单测） | `input-dispatcher.ts`：`start/move/end/cancel/tap/longPress`，长按默认 400ms、移动容差 12 逻辑像素；`tests/app-shell.test.mjs` 覆盖点击、长按、移动取消、取消与屏幕→逻辑坐标换算 |
| Canvas 渲染循环 | 通过（本地替身 + 可注入调度器单测）；真机/开发者工具运行由 HuangWei 人工确认成功，帧率未采集 | `render-loop.ts` + `viewport.ts`；`tests/app-shell.test.mjs` 覆盖视口换算、delta 上限、隐藏暂停/显示恢复、帧计数；`build:douyin` 通过 |
| 错误边界 | 通过（逻辑单测） | `error-boundary.ts` + `index.ts` 错误态渲染与恢复；`tests/app-shell.test.mjs` 覆盖渲染异常、输入异常、错误态恢复、循环继续运行 |
| 平台交互经 `Platform` 接口 | 通过（静态边界测试） | `tests/platform-boundary.test.mjs` 通过；`src/app/` 与 `src/view/` 无 `tt.*` 直接访问 |
| 接口文档/使用示例齐全 | 通过 | `src/app/README.md`（模块表、`Page`/`Overlay` 示例、启动示例、返回/输入/错误语义、验证命令）、`src/app/demo.ts`、`README.md` A-01 节 |
| typecheck/test 通过 | 通过 | 上表命令结果 |

## 未验证项与剩余风险

- 抖音开发者工具/真机运行：2026-12-19 由 HuangWei 在任务评论确认“真机和开发者工具验证成功”（人工确认，未提供逐项设备型号/抖音版本/截图日志，细节记为 `未采集`）；真实帧率、内存与长按手感仍由 E-09 采集。
- `Platform` 接口当前没有宿主返回键事件（如抖音返回键回调）；本单提供 `app.back()` 由页面返回按钮/宿主适配层调用。若需接入宿主物理返回键，需在 E-04 `Platform` 增加输入能力并更新适配层与替身（本轮未改动平台接口）。
- 未做真机帧率、内存与长按手感（400ms 阈值按 B-11 口径预设，未与业务页面联调）。
- `src/main.ts` 启动的是演示页面（非业务页面）；后续页面工单应替换为真实启动流程（B-01/B-02）。
- 抖音生命周期订阅失败时按降级记录到错误边界，不阻断启动；该降级路径仅由单元测试覆盖（`boot fails cleanly...` 覆盖 canvas/touch 失败），真实宿主行为未验证。
- 改动尚未提交 Git，由父任务 JYKJ-44 收口后统一处理。

## 下一步与承接人

- 交父任务 JYKJ-44 复核；阶段 3 另一子工单 C-01（JYKJ-54）并行完成后由父任务汇总。
- 后续 B-00 通用组件、B-01 启动页、B-02 主界面在该壳上组合页面；B-11 使用输入分发做长按 400ms 字牌交互；E-09 做真机性能验收。
