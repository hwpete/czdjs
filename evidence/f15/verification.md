# F-15 未开放占位页仅显示「即将开放」+ 资料/百科三 Tab（去地图）验证记录

- 日期：2026-12-23
- 任务：JYKJ-119（父任务 JYKJ-44）
- 执行人：小程序开发工程师
- 环境：Windows / Node v24.22.3 / npm 11.19.1 / TypeScript 5.9.3 / esbuild 0.25.12 / 配置版本 2.0.1
- 目标形态：普通小程序，仅抖音（AI 本地）；微信未在本次范围
- 范围：未开放占位页（SCR-15/16/17）文案收敛；资料/百科（SCR-01-ref）改三 Tab 并去掉地图；不改玩法数值/配置表/存档 schema/依赖/弹窗

## 结论

本地验证范围**通过**（`typecheck`、`npm test` 524/524、`build:douyin`、`package:check`、`config:check`、`assets:check`、`test:map`）；已生成本地 Canvas→SVG→Edge PNG 渲染证据 7 张。
**未验证**：抖音开发者工具与真机的实际画面、字体、胶囊/安全区、触控命中与返回键接入；抖音专属适配与真机表现由 E-09 真机验收承接。
**文档备注**：仓库内 `README.md`、`src/view/pages/README.md`、`evidence/b07/`、`evidence/b02/` 已同步；`tests/case-map.csv` 由外部 `E:\codexProject\zzdjs_design` 设计基线经 `test:map` 生成校验，外部 UI 设计规格/UI 状态表未在本次提交内改动，故未手改该派生 CSV（待确认是否由设计侧同步更新 UI-AC-91/92/93/101 与 TC-META-01 条目后再重跑 `test:map:build`）。

## 变更文件

- `src/view/pages/coming-soon.ts`：保留顶栏标题/返回/安全区；删除角标、64px 图标、说明文案、说明行、底部返回按钮；页面主体仅居中大字「即将开放」（`theme.typography.h1`，大字偏好随主题缩放）；命中仅标题栏返回。
- `src/view/pages/reference.ts`：新增兵种/阵法/科技三 Tab（88px 高、每 Tab 命中区，切换重置滚动且不触发返回）；默认兵种；去掉地图行与地图区块；新增 `activeTab` 状态、`getActiveTab/setActiveTab`；空数据/配置缺失在选中 Tab 显示「暂无资料数据」+ 返回；保留标题栏返回/系统返回/滚动裁剪。
- `src/core/home/reference.ts`：移除 `mapLines`/`ReferenceMapLine`；单位新增职责 `roleText`（前排/后排/侧翼 · 近战/远程，来自 `tags`/`role`）；阵法新增 `slotLines`（六边槽位：槽位/前排后排/需求单位/偏移坐标/加成类型与百分比，来自 `formation_slots`）；科技每阶新增名称，按族/阶展示名称/等级/效果/作用对象。
- `src/core/home/index.ts`、`src/view/pages/index.ts`：更新导出（`REFERENCE_TABS`/`REFERENCE_DEFAULT_TAB`/`ReferenceTab`；移除 `COMING_SOON_RETURN_LABEL`、`REFERENCE_NO_TERRAIN_TAG`、`ReferenceMapLine`）。
- `tests/coming-soon.test.mjs`、`tests/home.test.mjs`、`tests/fullscreen-cases.mjs`：按新口径重写断言（仅标题+大字渲染、无小字/图标/按钮/假交易；三 Tab 切换、只读内容、地图不出现、槽位/科技行、空态、88 热区、滚动/安全区、返回路径）。
- `scripts/render-b07-evidence.mjs`（修正入口安全区参数与文案记录）、`scripts/render-b02-evidence.mjs`、新增 `scripts/render-f15-evidence.mjs`。
- 证据：`evidence/f15/ui/*`（SVG/PNG/JSON/render-summary.json）、`evidence/b07/ui/*`、`evidence/b02/ui/SCR-01-SCR01-M08.*`、`evidence/b02/ui/SCR-01-ref-empty.*`。
- 文档：`README.md`、`src/view/pages/README.md`、`evidence/b07/verification.md`、`evidence/b02/verification.md`（`tests/case-map.csv` 为外部设计基线派生，未改）。

## 平台与能力矩阵

| 能力 | 抖音（目标端） | 微信 | 降级/依据 | 验证状态 |
|---|---|---|---|---|
| 占位页 SCR-15/16/17 标题栏+返回 | 适用（通用组件） | 未在范围 | 系统返回仍回退；根页不消费 | 本地通过；真机未验证 |
| 占位页仅「即将开放」 | 适用 | 未在范围 | 无额外弹层/素材/网络 | 本地通过；真机未验证 |
| 资料/百科三 Tab | 适用 | 未在范围 | 配置缺失只读空态，不伪造数据 | 本地通过；真机未验证 |
| 安全区/胶囊/大字/高对比/减少动效 | 适用 | 未在范围 | 复用 B-00/F-06 布局能力 | 本地通过；真机未验证 |
| 真实触控/返回键/字体 | 适用 | 未在范围 | 复用 app 输入与返回 | **未验证**（无抖音开发者工具/真机） |

## 验证命令

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/coming-soon.test.mjs tests/home.test.mjs tests/fullscreen-cases.mjs` | 0 | 32/32 通过 |
| `npm.cmd test` | 0 | 524/524 通过 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.1，35 artifacts） |
| `npm.cmd run assets:check` | 0 | PASS（49 resources，1368025 bytes） |
| `npm.cmd run test:map` | 0 | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2643631 bytes，sha256 `24236735abff676e8d5972a3319ed3de6a50ab307ca31e736fe6884047e44969`） |
| `npm.cmd run package:check` | 0 | PASS（同摘要，首包/总包预算通过） |
| `node scripts/render-f15-evidence.mjs` | 0 | 生成 7 个 SVG/JSON 场景与 render-summary |
| `node scripts/render-b07-evidence.mjs` | 0 | 重新生成 5 个 B-07 SVG/JSON |
| `node scripts/render-b02-evidence.mjs` | 0 | 重新生成 10 个 B-02 SVG/JSON |
| Edge 无头 SVG→PNG | 0 | f15 7 张、b07 5 张、b02 M08/ref-empty 2 张，均 750×1334 |

## 本地渲染证据

| 文件 | 场景 | PNG 字节 | 说明 |
|---|---|---:|---|
| `evidence/f15/ui/SCR-15-AC01.png` | SCR-15 活动 | 17166 | 顶栏「活动」+ 返回，主体仅「即将开放」 |
| `evidence/f15/ui/SCR-16-SH01.png` | SCR-16 商城 | 17417 | 顶栏「商城」+ 返回，主体仅「即将开放」 |
| `evidence/f15/ui/SCR-17-MC01.png` | SCR-17 月卡 | 15708 | 顶栏「月卡」+ 返回，主体仅「即将开放」 |
| `evidence/f15/ui/SCR-01-ref-units.png` | 资料/百科 · 兵种 Tab | 60131 | 默认兵种，4 兵种数值/职责，无地图 |
| `evidence/f15/ui/SCR-01-ref-formations.png` | 资料/百科 · 阵法 Tab | 127903 | 3 阵法槽位/编制/加成/适用武将 |
| `evidence/f15/ui/SCR-01-ref-tech.png` | 资料/百科 · 科技 Tab | 116137 | 11 族 33 行按族/阶展示 |
| `evidence/f15/ui/SCR-01-ref-empty.png` | 资料/百科空态 | 39105 | 三 Tab + 「暂无资料数据」+ 返回，不伪造数据 |

对应 SVG、状态 JSON 与 `render-summary.json` 位于 `evidence/f15/ui/`。

## 验收对照

| 需求项 | 结果 | 证据 |
|---|---|---|
| 三占位页仅显示「即将开放」大字 | 本地通过 | `tests/coming-soon.test.mjs` 渲染断言仅出现标题与「即将开放」；`evidence/f15/ui/SCR-15/16/17*.png` |
| 去掉其他小字/说明/图标/营销/假交易/按钮 | 本地通过 | `FORBIDDEN_COPY`/`FAKE_COMMERCE` 断言；渲染文本仅 2 项（不含返回箭头文本） |
| 保留顶栏标题与返回/安全区 | 本地通过 | 标题栏返回 88×88、安全区 80/68 与 0/0 矩阵；标题返回/系统返回路径测试 |
| 资料/百科三 Tab（默认兵种） | 本地通过 | `tests/home.test.mjs` Tab 文案/选中/激活状态/88 热区/Tab 切换不误触返回 |
| 兵种内容来自配置 | 本地通过 | 4 兵种、角色职责与数值来自冻结 `units`；不写死 |
| 阵法槽位/编制/加成/适用武将 | 本地通过 | `formation_slots` 槽位/偏移/加成 + `formations` 编制 + 武将名；渲染可见 |
| 科技 11 族 33 行名称/效果/对象/等级 | 本地通过 | 33 行断言、按族/阶排序、滚动可达末族 |
| 去掉地图内容与地图 Tab | 本地通过 | 模型无 `mapLines`；渲染文本不含「地图/首版无地形效果/折峡回阵/20×30」 |
| 空数据只读空态 | 本地通过 | 空模型显示「暂无资料数据」+ 返回；不出现假数值 |
| 不改玩法数值/配置/存档/弹窗 | 本地通过 | 未改 `config/*`、`src/core/{barracks,combat,formation,tech,save}`；全量 524 测试通过 |
| 抖音真机 | **未验证** | 无开发者工具/真机；由 E-09 承接 |

## 回滚

- 回退本单提交（`git revert <commit>`）可恢复：占位页带图标/说明/返回按钮、资料页含地图区块与四区列表、`tests/*` 与 `evidence/f15` 新增内容、`README.md`/`src/view/pages/README.md` 对应文案。
- 若仅需退回页面行为而不动测试/文档：回退 `src/view/pages/coming-soon.ts`、`src/view/pages/reference.ts`、`src/core/home/reference.ts`、`src/core/home/index.ts`、`src/view/pages/index.ts` 到上一基线即可，但需同步回退文案断言。

## 未验证项与剩余风险

- **抖音开发者工具/真机**：未验证。本地 PNG 由 Edge 无头渲染 SVG 得到，不代表真机字体、胶囊避让与滚动惯性差异。
- **外部设计文档**：`E:\codexProject\zzdjs_design` 下 UI 状态表/设计规格仍描述旧四区资料页与图标/说明占位页，未在本仓库提交内修改；`tests/case-map.csv` 依该基线生成，因此仍保留旧文案（`test:map` 通过）；需设计侧确认是否同步 F-15 口径并重生成。
- **抖音端宿主差异**：返回键/触摸事件在本地替身已验证，真机系统返回与手势返回未验证。
- **工作区并行改动**：本任务开始时存在其他工单未提交改动（已避开，未还原或覆盖）；本单仅提交自身文件。
