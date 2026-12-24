# UX-06 百科页调研/方案证据与验证记录（JYKJ-129）

- 日期：2026-12-24
- 角色：UI 设计工程师
- 任务：JYKJ-129 / UX-06（父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node v24.22.3 / npm 11.19.1 / Microsoft Edge Headless
- 审计基线：HEAD `a011930`；`src/view/pages/reference.ts`、`src/core/home/reference.ts` 相对 HEAD 无改动；工作区存在并行任务未提交改动（`src/core/home/index.ts`、`src/game/runtime.ts`、`src/view/pages/home.ts`、`tests/home.test.mjs` 等），本单未触碰、未回退；未修改 `src/`、`tests/`、`config/`、`platform/`、`sys_design/`、`zzdjs_design/`。
- 状态：已获 HuangWei 2026-12-24 批准（「都按照推荐来」，方案 A + Q1–Q8 全部推荐项）；定稿编码交接规格见 `reference-ux-spec-v0.2-approved.md`、批准几何见 `approved-geometry.json`；本单未编码、未改设计基线。

## 1. 本单新增文件

| 路径 | 说明 |
|---|---|
| `scripts/render-ux06-evidence.mjs` | 本地渲染脚本：真实调用现有 `computeReferenceLayout`/`drawReference` 生成当前实现基线；用同 token 绘制方案 A/B/C 线框；写 SVG/state JSON/汇总并做文本断言 |
| `evidence/ux06/reference-ux-proposal-v0.1.md` | 调研记录、现状审计、对比表、方案 A/B/C、验收费、决策项、明确不做 |
| `evidence/ux06/verification.md` | 本文件 |
| `evidence/ux06/current-baseline-*.svg/.png/.state.json` | 9 个当前实现基线场景（750×1334；`tall-units` 为 750×1624） |
| `evidence/ux06/wireframe-A-*.svg/.png/.state.json` | 推荐方案 A 的 7 个线框（兵种/阵法/科技/科技滚底/部分缺数空态/大字科技/大字阵法/高屏兵种；精确清单见下） |
| `evidence/ux06/wireframe-B-tech.*`、`wireframe-C-tech.*` | 备选 B、兜底 C 各 1 图 |
| `evidence/ux06/ux06-render-summary.json` | 基线/线框几何与汇总（titleCenterX、contentHeight、maxScroll 等） |

## 2. 证据清单（19 组 SVG+state+PNG）

### 2.1 当前实现基线（9）

| 文件 | 场景 | 关键几何/发现 |
|---|---|---|
| `current-baseline-units` | 兵种 Tab 默认 | 内容 500 / maxScroll 0；标题中心 x=415 |
| `current-baseline-formations` | 阵法 Tab 默认 | 内容 804 / 0；含原始坐标 `1 前排 武将 (0,0) · 生命上限 +15%` |
| `current-baseline-tech` | 科技 Tab 顶部 | 内容 1875 / 951；含 `强弩 T1 攻击 +8% · 弓兵`、`广屯 T1 屯田位 +1 · 屯田位` |
| `current-baseline-tech-bottom` | 科技滚到底（offset 951） | 末行 `军费 T3 每回合金币 +10 · 己方全局` 可见；滚动条 4px @x=740 |
| `current-baseline-formations-large-contrast` | 阵法 大字+高对比+减少动效 | 内容 1081 / 157；Tab 字号仍固定 26 |
| `current-baseline-tech-large-contrast` | 科技 大字+高对比+减少动效 | 内容 2480 / 1556；Tab 字号仍固定 26 |
| `current-baseline-empty-global` | 全配置缺失空态 | 文案 `未取到兵种 / 阵法 / 科技配置，请返回主界面重试`；PNG 39094 bytes |
| `current-baseline-empty-partial` | 仅 `units` 表缺失、阵法/科技仍存在，停在兵种 Tab | 仍显示与全局缺失完全相同的文案；PNG 同为 39094 bytes；`state.json` 的 `emptyDescriptionLines` 与全局相同 |
| `current-baseline-tall-units` | 750×1624 兵种 Tab | 内容 370–1584 可用；兵种 500/0 |

### 2.2 方案线框（10）

| 文件 | 场景 | 几何（state.json 实测线框） |
|---|---|---|
| `wireframe-A-units` | A 推荐 · 兵种卡 | contentHeight 700 / maxScroll 0；4 张卡；标题中心 375 |
| `wireframe-A-formations` | A 推荐 · 阵法卡 | 671 / 0；2 列阵位；无坐标 |
| `wireframe-A-tech` | A 推荐 · 科技分组两行 | 1354 / 430；4 方向组 |
| `wireframe-A-tech-scrolled` | A 推荐 · 科技滚到底 | offset 430；末行 `军费 … 每回合金币 +10` 完整；底部安全区留白 |
| `wireframe-A-empty-partial` | A 推荐 · 部分缺数空态 | 兵种 0 / 阵法 3 / 科技 11；说明 `未取到兵种配置，可切换其他分类查看` |
| `wireframe-A-large-contrast-tech` | A 推荐 · 大字+高对比科技 | 2175 / 1251；Tab 字号随大字 |
| `wireframe-A-large-contrast-formations` | A 推荐 · 大字+高对比阵法 | 1209 / 285；阵位自动 1 列 |
| `wireframe-A-tall-units` | A 推荐 · 750×1624 高屏兵种 | 700 / 0；高屏底部留白增大 |
| `wireframe-B-tech` | B 备选 · 科技折叠（首族展开示例） | 1406 / 482 |
| `wireframe-C-tech` | C 兜底 · 最小修正 | 1875 / 951（与现状等高；仍平铺 3 行/族） |

> 说明：线框为静态示意（同现有 token 色板/字号/圆角），用于评审版式与几何，不代表最终实现代码；顶部/底部安全区虚线、胶囊框与说明文字是评审标注，不是游戏内元素。大字兵种卡未单独渲染线框，其几何列为实现后验收项。

## 3. 实测命令与结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `node scripts/render-ux06-evidence.mjs` | 0 | `{"outDir":"evidence\\ux06","baseline":9,"wireframes":10,"files":39}`；生成 19 个 SVG + 19 个 state JSON + `ux06-render-summary.json`；断言全部通过（基线预期文案存在；线框预期文案存在且禁用文案 `(0,0)`/`T1`/`T2`/`T3`/`地图`/`未取到兵种 / 阵法 / 科技配置` 等不出现） |
| Microsoft Edge Headless 截图（本地 `msedge.exe --headless=new --screenshot`） | 0 | 19 个 SVG → 19 张 PNG，均 750×1334（`current-baseline-tall-units`、`wireframe-A-tall-units` 为 750×1624）；文件大小见目录列表（基线 39094–144765 bytes；线框 57666–138886 bytes） |
| `npm.cmd run typecheck` | 0 | `tsc --noEmit -p tsconfig.json` 无错误 |
| `node --test tests/home.test.mjs` | 0 | tests 17 / pass 17 / fail 0 |
| `npm.cmd test` | 0 | tests 556 / pass 556 / fail 0（含并行任务未提交改动，非本单改动） |

## 4. 关键事实与证据对应

- 标题中心 x=415（非 375）：`current-baseline-tech.state.json` 的 `layout.titleRect={x:104,y:174,width:622,height:88}`，与 `ux06-render-summary.json` 各基线 `titleCenterX=415`；代码 `reference.ts:166-172` + `:439-444`。
- Tab 字号固定 26：代码 `reference.ts:61`、`:470-482`；基线大字场景 `theme={largeText:true,highContrast:true,reducedMotion:true}` 下仍如此。
- 阵位坐标与科技 T 编号/重复目标：`current-baseline-formations` 文本含 `1 前排 武将 (0,0) · 生命上限 +15%`；`current-baseline-tech` 文本含 `强弩 T1 攻击 +8% · 弓兵`、`广屯 T1 屯田位 +1 · 屯田位`；代码 `core/home/reference.ts:221`、`:312`、`:251-252`、`:84`，`reference.ts:357-360`。
- 科技长列表：`current-baseline-tech.state.json` `totalHeight=1875,maxScroll=951`，rows=1 个 section(68)+11 个 tech(161)；大字 `2480/1556`。
- 部分缺数误导：`current-baseline-empty-partial.state.json` 与 `current-baseline-empty-global.state.json` 的 `emptyDescriptionLines` 相同；两者 PNG 都为 39094 bytes。
- 方案 A 默认科技 1354/430、阵法 671/0、兵种 700/0；大字科技 2175/1251、阵法 1209/285：`ux06-render-summary.json`（线框几何，非实现实测）。

## 5. 未验证项

- 真机/抖音开发者工具中的胶囊避让、圆角、实际字体渲染、触控手感、不同机型换行与系统返回；本单仅本地 Canvas→SVG→Edge PNG 渲染与静态线框。
- 高对比主题实际对比度未重新在设备上实测（沿用 B-00/UX-04/05 既有 token 与对比度口径）。
- 国标/平台审核实际过审结论未申请；文案改动（去坐标/T 编号）仅按 S1/S12/S13 原则推导，需 HuangWei 评审确认（Q3）。
- 竞品当前线上版本的逐像素版式（S14/S16/S17/S18 等为历史资料或第三方，已标待确认）。
- 大字下兵种 Tab 未单独渲染线框；方案 A 实现后的实际几何需按验收项复测。

## 6. 编码实现后验证记录（F-20 / UX-06 v0.2，2026-12-24）

- 实现范围：`src/core/home/reference.ts`、`src/view/pages/reference.ts`、`src/core/home/index.ts`（仅补充导出）、`tests/home.test.mjs`、`scripts/render-ux06-impl.mjs`、`README.md`、`src/view/pages/README.md`、`evidence/ux06/impl-*`、本文件；未改配置/数值/存档/路由/其它页面/外部设计基线。测试数由 17 增至 19（新增百科模型与几何/空态、渲染与交互用例）。
- 实现后证据：`node scripts/render-ux06-impl.mjs` 退出 0，输出 `{"outDir":"evidence\\ux06","svg":9,"png":9}`；真实调用 `createReferencePage`/`computeReferenceLayout`/`drawReference` 生成 `impl-units`、`impl-formations`、`impl-tech`、`impl-tech-bottom`、`impl-empty-partial`、`impl-empty-global`、`impl-large-contrast-tech`、`impl-large-contrast-formations`、`impl-tall-units` 共 9 组 `.svg`/`.png`/`.state.json` 与 `ux06-impl-render-summary.json`；断言实际几何：兵种 700/0、阵法 671/0（2 列）、科技 1354/430（滚动条 trackX=734/宽 6）、大字高对比阵法 1209/285（1 列）、大字高对比科技 2175/1251、部分缺失空态按 Tab 文案与计数 0/3/11、全缺全局原文案、高屏内容 370–1584。
- 实际门禁（工作区含并行未提交改动，未回退/覆盖）：

| 命令 | 退出码 | 实际输出摘要 |
|---|---:|---|
| `node scripts/render-ux06-impl.mjs` | 0 | `{"outDir":"evidence\\ux06","svg":9,"png":9}`（Edge Headless 9 PNG） |
| `npm.cmd run typecheck` | 0 | `tsc --noEmit -p tsconfig.json` 无错误 |
| `node --test tests/home.test.mjs` | 0 | tests 19 / pass 19 / fail 0 |
| `npm.cmd test` | 0 | tests 572 / pass 572 / fail 0 |
| `npm.cmd run build:douyin` | 0 | `dist\douyin\game.js 1.2mb`；`build:douyin PASS (72 files, 2689940 bytes, package sha256 d2c363e2b0b244c16bd13c1b4335407bbee5afea8d2550679c275caa80461ebf)` |
| `npm.cmd run package:check` | 0 | `package:check PASS (72 files, 2689940 bytes, sha256 d2c363e2b0b244c16bd13c1b4335407bbee5afea8d2550679c275caa80461ebf)` |

- 未验证项（保持）：真机/抖音开发者工具中的胶囊避让、圆角、实际字体渲染、触控手感、高对比实机观感、不同机型换行与系统返回；大字兵种（924/0）已按 token 推导并通过单测与渲染几何断言，但未单独出设计线框；外部设计基线 `E:\codexProject\zzdjs_design` 未回写（按文档流程另行确认）。
