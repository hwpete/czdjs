# T-00 测试基线、固定夹具与证据规范 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师
- 工单：JYKJ-52
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`

## 结论

通过（本地 Node 基线）。已补齐测试入口、固定种子/压测夹具、验收用例映射与证据模板；未改业务实现，未执行抖音开发者工具/真机验收。

## 变更范围

- `package.json`：新增 `test:unit`、`test:integration`、`test:replay`、`test:map`、`test:map:build`，`test` 明确定位到 `tests/*.test.mjs`。
- `scripts/build-test-map.mjs`：从设计基线生成并校验 `tests/case-map.csv`；支持设计目录缺失时的结构校验降级。
- `tests/case-map.csv`：113 条 `TC-*` + 131 条 `UI-AC-*`，含工单、关联任务、测试/证据路径、状态。
- `fixtures/seed-registry.json`、`fixtures/stress/load-100-120.json`：固定种子登记与 100 token / 120 模拟单位 / 联压 / 10 局内存夹具。
- `evidence/README.md`、`evidence/_template/{verification.md,device-run.json,ui-state-record.json}`：本地/抖音开发者工具/真机/UI 状态证据格式与模板。
- `tests/test-baseline.test.mjs`：校验脚本入口、夹具绑定、地图坐标、证据模板与映射表同步。

## 命令与结果

| 命令 | 退出码 | 实际结果 | 原始输出或附件 |
|---|---:|---|---|
| `npm test` | 0 | tests 53, pass 53, fail 0 | 终端输出 |
| `npm run test:unit` | 0 | tests 37, pass 37, fail 0 | 终端输出 |
| `npm run test:integration` | 0 | tests 16, pass 16, fail 0 | 终端输出 |
| `npm run test:replay` | 0 | tests 8, pass 8, fail 0 | 终端输出 |
| `npm run test:map` | 0 | PASS (244 rows: 113 TC + 131 UI-AC) | `tests/case-map.csv` |
| `npm run typecheck` | 0 | 零错误 | 终端输出 |
| `npm run config:check` | 0 | PASS (config_version 2.0.0, 35 artifacts, sha256 081e6372…407c) | 终端输出 |
| `npm run build:douyin` | 0 | PASS (23 files, 104114 bytes, sha256 fffd8f22…dc7c) | `dist/douyin/` |
| `npm run package:check` | 0 | PASS (23 files, 104114 bytes, sha256 fffd8f22…dc7c) | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 / UI-AC | 工单 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| `TC-SAVE-01`、`TC-SAVE-05`、`TC-SAVE-06` | JYKJ-51（E-08） | 通过（本地单测） | `evidence/e08/verification.md`、`tests/save.test.mjs` | 底座已覆盖；UI/结算联调由后续页面工单承接 |
| 其余 `TC-*` | 见 `tests/case-map.csv` | 未执行 | `evidence/<task>/verification.md`（计划） | 待对应实现工单交付 |
| `UI-AC-*`（131 条） | 见 `tests/case-map.csv` | 未执行 | `evidence/<task>/verification.md` + `ui/`（计划） | 其中 8 条标 `阻塞（待确认）`：首版无地形/拒马、B-17 保留页、U17 未批准 |

## 未验证项与剩余风险

- 未在抖音开发者工具/真机执行任何 UI 或性能证据采集；`device-run.json` 与 `ui-state-record.json` 目前仅模板，等待 B/C/E-09 工单填充。
- 100/120 压测夹具的坐标已按 `map_design/zhexia_huizhen_v0.1` 校验（可通行格、20×30、非岩岸/墙/门），但战斗模拟与渲染消费方尚无实现，实际 FPS/tick 指标为 `未采集`。
- `test:map` 依赖同级 `zzdjs_design` 目录做覆盖校验；该目录不存在时降级为结构校验并打印 `SKIP design coverage`，此时不构成设计覆盖结论。
- 映射表中 `UI-AC-77/78/79/96/97` 指向 D-01（设计交付）供追溯，不代表实现工单验收已完成。
- 当前改动未提交 Git；由父任务复核后决定是否提交。

## 下一步负责人

- 父任务 JYKJ-44 复核后按阶段推进 B-00/A-01/C-01 等后续工单；各工单按 `evidence/README.md` 与 `tests/case-map.csv` 落证据。
