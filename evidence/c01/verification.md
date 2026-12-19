# C-01 六边格坐标、距离、像素换算与镜像 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师
- 工单：JYKJ-54
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / 配置版本 `2.0.0`

## 结论

通过（本地 Node 单测）。已实现 C-01 纯函数几何层：odd-r/axial 转换、六邻与距离、定点像素换算、中心旋转 `(5-q,29-r)`、槽位镜像 `(-dq,-dr)` 与网格边界判断；未改平台层、地图加载或阵法业务逻辑。

## 变更范围

- `src/core/hex/index.ts`：新增几何纯函数模块与 D1/D-02 冻结常量。
  - 坐标：`offsetToAxial`、`axialToOffset`、`axialAdd`、`axialSub`、`axialNeighbors`、`hexDistance`。
  - 镜像：`mirrorOffset`、`mirrorAxial`、`mirrorSlotOffset`、`formationSlotAxial`（敌方仅按 `(-dq,-dr)`，禁止 `(dq,-dr)`）。
  - 像素：`axialToPixelFixed`、`offsetToPixelFixed`、`pixelFixedToPx`；1e-4 px 定点整数，`hex_step_px=31177` milli-px、行距 27px、原点 `(56.0251, 88.5)`。
  - 边界：`isOffsetInGrid`、`isAxialInGrid`。
- `tests/hex.test.mjs`：几何/距离/像素/边界/镜像逐槽断言。
- `package.json`：`test:unit` 纳入 `tests/hex.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记 `TC-MAP-04/05` 覆盖。
- `evidence/c01/verification.md`：本记录。

## 命令与结果

| 命令 | 退出码 | 实际结果 | 原始输出或附件 |
|---|---:|---|---|
| `node --test tests/hex.test.mjs` | 0 | tests 6, pass 6, fail 0 | 终端输出 |
| `npm run typecheck` | 0 | 零错误 | 终端输出 |
| `npm test` | 0 | tests 59, pass 59, fail 0 | 终端输出 |
| `npm run test:unit` | 0 | tests 43, pass 43, fail 0 | 终端输出 |
| `npm run test:map` | 0 | PASS (244 rows: 113 TC + 131 UI-AC) | `tests/case-map.csv` |
| `npm run config:check` | 0 | PASS (config_version 2.0.0) | 终端输出 |
| `npm run build:douyin` | 0 | PASS | `dist/douyin/` |
| `npm run package:check` | 0 | PASS | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 | 结果 | 证据 |
|---|---|---|
| `TC-MAP-04` odd-r 转换与距离 | 通过（本地单测） | `tests/hex.test.mjs`：全 600 格 `q=col-floor(row/2),r=row`、互转、`max(abs(dq),abs(dr),abs(dq+dr))` |
| `TC-MAP-05` hex↔像素 | 通过（本地单测） | `tests/hex.test.mjs`：`hex_size=18`、步距 31177 milli-px、行距 27px、原点 `(56.0251,88.5)`、定点整数与 628×819 常量 |
| `TC-FORM-09` 敌方阵位镜像（C-01 部分） | 通过（本地单测，镜像函数与逐槽断言） | `tests/hex.test.mjs`：三种阵法全部配置槽位按 `(-dq,-dr)` 断言，含青龙弓兵 `(0,1)→(0,-1)`；完整成阵/槽位越界业务断言由 C-06 承接，`tests/case-map.csv` 中该 TC 仍归 C-06 |

## 未验证项与剩余风险

- 像素换算采用 `31177` milli-px 定点步距（1e-4 px 定点整数），与文档精确 `sqrt(3)*18≈31.1769145` 存在约 0.000085px/步的理论差；验收口径明确采用 31177 定点。渲染层实际缩放/居中未验证，由 B-14/C-02 承接。
- 网格边界 `isAxialInGrid` 按 20×30 矩形偏移范围判断；地图岩岸/墙体/门格可走性由 C-02 叠加，未在本单实现。
- 未执行抖音开发者工具/真机验证（C-01 为纯逻辑模块，无平台行为）。
- 当前改动未提交 Git，由父任务 JYKJ-44 复核后决定提交。

## 下一步负责人

- 父任务 JYKJ-44 复核；C-02（JYKJ-57）承接地图加载与边界可走性，C-06（JYKJ-75）承接阵位生成与 TC-FORM-09 完整验收。
