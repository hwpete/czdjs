# C-02 折峡回阵地图加载、占位与连通性校验 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-57（父任务 JYKJ-44 / CZDJS-0008 拆字定江山编码）
- 环境：Windows / Node `v24.22.3` / TypeScript `5.9.3` / config `2.0.0`

## 结论

固定地图 `zhexia_huizhen_v0.1` 已通过纯函数模块加载并完成静态校验：20×30 pointy-top odd-r、600 逻辑格、80 墙 + 4 门格 + 80 岩岸/80 岩岸 blocked、440 可通行、战线 320、部署 120；双方内入场格到对方全部 20 个墙前格连通且可达全部 440 可通行格；首版关闭地形效果、无拒马。不涉及渲染、寻路、单位移动与战斗模拟。

## 变更文件

- 新增 `src/core/map/index.ts`：`zhexiaMap`、`parseMapData(raw)`、`validateZhexiaMap` 及查询接口（`cellAt`/`terrainAt`/`isBlocked`/`isPassable`/`isEntryCell`/`isGateCell`/`isWallCell`/`isMountainCell`/`regionAt`/`wallFront`/`reachableFrom`/`connectivity`/`terrainMultiplierAt`/`passableCells`/`lanePassableCells`/`deployPassableCells`）。默认数据来自 A-02 `assets:sync` 产出的 `assets/map/zhexia_huizhen_v0.1/zhexia_huizhen_v0.1.map.json`（SHA-256 绑定 D-02 冻结值），运行时不读取地图 JSON 的编辑器 `originX/originY`。
- 新增 `tests/map.test.mjs`：10 项用例。
- 修改 `package.json`：`test:unit` 纳入 `tests/map.test.mjs`。
- 修改 `tsconfig.json`：启用 `resolveJsonModule` 以导入地图 JSON。
- 修改 `scripts/build-test-map.mjs` 并重生成 `tests/case-map.csv`：登记 TC-MAP-01/02/03/06/07/08/09 覆盖与证据路径。
- 新增 `evidence/c02/verification.md`（本文件）。

## 前置依赖核对

- C-01（JYKJ-54）已提供六边几何常量与 `mirrorOffset`/`offsetToAxial`/`axialNeighbors`。
- D-02（JYKJ-46）已冻结地图 `map_id=zhexia_huizhen_v0.1`、地图 JSON SHA-256 `0b302d781dbcec84d0c2c10e23e9ea364758d8a027043c8fbb68719b7c872249`、原点 `(56.0251, 88.5)`；地图 JSON 存在于 `assets/map/...`（由 A-02 `scripts/sync-assets.mjs` 校验复制）。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `node --test tests/map.test.mjs` | 0 | tests 10, pass 10, fail 0 | 终端输出 |
| `tsc --noEmit -p tsconfig.json` | 0 | 通过 | 终端输出 |
| `node ./scripts/build-test-map.mjs --write` / `--check` | 0 | PASS (244 rows: 113 TC + 131 UI-AC) | `tests/case-map.csv` |
| `npm.cmd test` | 0 | tests 106, pass 106, fail 0（含本单 10 项与阶段 4 并行套件） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（地图 JSON 经 esbuild 打包进 `dist/douyin/game.js`） | `dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS | `dist/meta/package-report.json` |

## 用例覆盖映射

| 用例 | 状态 | 覆盖内容 | 证据 |
|---|---|---|---|
| TC-MAP-01 | 已覆盖（本地单测） | 20×30 pointy-top odd-r、600 逻辑格、墙/部署/战线行带、D-02 冻结哈希绑定、config 表一致 | `tests/map.test.mjs` |
| TC-MAP-02 | 已覆盖（本地单测） | 80 个 mountain 全 blocked、按 `(19-col,29-row)` 成对镜像 | `tests/map.test.mjs` |
| TC-MAP-03 | 部分覆盖 | 数据侧：`terrainEffects={}`、地形系数恒 1、无拒马字段；资料页「首版无地形效果」标注由后续页面承接 | `tests/map.test.mjs` |
| TC-MAP-06 | 已覆盖（本地单测） | 己方 (9,29)(10,28)+内(9,27)，敌方 (10,0)(9,1)+内(10,2)；4 门格 blocked、2 内入场格可通行且唯一、80 墙体占格不可走、墙前 20 格 | `tests/map.test.mjs` |
| TC-MAP-07 | 已覆盖（本地单测） | 行列外与非整数坐标为非格且 `isBlocked=true`，BFS 不越界 | `tests/map.test.mjs` |
| TC-MAP-08 | 部分覆盖 | 地图侧：战线 320 可通行、部署 120（每侧 60）、100/120 单位占据可通行格不阻断内入场格与静态连通；实际移动/入场队列/模拟整合由 C-03/C-05 承接 | `tests/map.test.mjs` |
| TC-MAP-09 | 已覆盖（本地单测） | 600−80 墙−80 岩岸=440 可通行、战线 320、100/320=31.25%、120/320=37.5% | `tests/map.test.mjs` |
| TC-MAP-04/05 | 已覆盖（C-01） | 沿用 C-01 已覆盖结果；本单加载测试再次绑定几何常量与配置表 | `tests/hex.test.mjs`、`tests/map.test.mjs` |

## 未验证项与剩余风险

- TC-MAP-03 的资料页「首版无地形效果」文案展示未验证：属页面/信息展示，由对应页面工单承接。
- TC-MAP-08 的 100/120 单位实际入场队列、移动、避让与模拟未验证：C-02 只提供静态地图/占位查询，需 C-03/C-05 联调。
- 美术层与逻辑格真机目视对齐未验证：C-02 不渲染，需 A-02/B-10/B-14 在抖音开发者工具或真机确认。
- `assets/map/zhexia_huizhen_v0.1/zhexia_huizhen_v0.1.map.json` 由 A-02 `assets:sync` 生成；若在未执行 sync 的干净检出上运行 `tests/map.test.mjs` 会因缺少该资源失败，需保留该文件或先执行 `npm.cmd run assets:sync`。
