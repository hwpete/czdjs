# B-03 图鉴装备页（SCR-03a/03b）— 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-65（B-03）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b` + 未提交阶段 5 改动（B-03）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-03 / SCR03-D01–D06）、`字战三国_UI设计规格_v0.1.md`（§5.4 / §12.2 / §12.7，R14/R19/R21/R23/R24）、`sys_design\字战三国_游戏系统设计_v2.0.md`（§7 / §8 / 附录 A.4）、`字战三国_开发文档_设计侧规格_v2.0.md`（§3.4 / §8.11）、`字战三国_验收用例_v2.0.md`（TC-META-01/02/03）、`字战三国_文档口径修订记录_D-04_v1.0.md`（D04-02）

## 结论

通过（本地验证范围）。按冻结配置与 D-04 统一口径实现 SCR-03a/03b 图鉴页：武将/装备两 tab（带计数）、未解锁/可解锁/已拥有三态、碎片进度 n/N 与多余碎片保留、4 列 3:4 网格、可解锁采用静态朱红 3px 描边+柔光（不放大、不循环闪烁）、顶部「收集 n/N」、提示行、底部全局三导航常驻、点可解锁格→二次确认→解锁并提示「已加入可用列表」（不自动替换阵容/装备）、未解锁/已拥有详情与「前往阵容」、全解锁/池空空态。解锁门槛全部读取 `drops_unlocks`，装备归属/槽位/「允许留空」来自冻结配置，未引入假数据、掉落逻辑或网络能力。

`typecheck`、`node --test tests/dex.test.mjs`（12/12）、`npm test`（213/213）、`config:check`、`assets:check`、`build:douyin`、`package:check`、`test:map` 全部通过。

抖音开发者工具/真机上的实际画面、字体替代、胶囊避让与返回键接入未验证（由 E-09 承接）。

## 变更范围

新增：

- `src/core/dex/index.ts`：图鉴目录 `createDexCatalog`（复用冻结配置 `generals`/`equipment`/`characters`/`formations`/`formation_slots`，解锁门槛直接读取 `drops_unlocks` 并校验缺失/重复）；`buildDexEntries` 生成武将/装备统一条目（三态、碎片进度与超出值、姓名配方、对应阵法、装备归属/槽位/「允许留空」）；`buildDexView` 分组计数、收集 n/N、提示文案、状态行集合；`getDexDetail` 只读详情；`unlockDexEntry` 纯函数解锁（仅追加 `unlocked` 列表、保留碎片、不改动阵容/装备，已拥有/未达门槛/不存在均失败）。
- `src/view/pages/dex.ts`：SCR-03 布局/绘制/命中/页面状态机。`computeDexLayout`（顶栏 88 + 收集 n/N、两 tab 88 高、提示行、4 列 3:4 网格 170.5×227.33、空态 64 图标+文案+主操作、底部 110 全局导航）、`drawDex`、`hitTestDex`、`computeDexDetailLayout`、`createDexPage`、`openDexPage(app, options)`（内部复用 B-00 `createConfirmOverlay` 做解锁二次确认，`openToast` 做提示）。
- `tests/dex.test.mjs`（12 项）。
- `scripts/render-b03-evidence.mjs`、`evidence/b03/ui/*`（8 场景 SVG/PNG/JSON 状态记录/render-summary）。
- `evidence/b03/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：导出 dex 模块。
- `src/view/pages/README.md`、`README.md`：补充 B-03 说明。
- `package.json`：`test:unit` 加入 `tests/dex.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记 TC-META-01（部分覆盖）/TC-META-02（已覆盖）/TC-META-03（待实现，结算连续解锁由 C-10/B-15 承接）；UI-AC 行按真机门禁仍为待实现。

未修改：`src/app/*`、`src/view/ui/*`、`src/platform/*`、`src/core/save/*`、`src/core/loadout/*`、`config/*`、`src/main.ts`（入口未改为图鉴页）；`.opencode/` 未提交。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/dex.test.mjs` | 0 | tests 12, pass 12, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 213, pass 213, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1545737 bytes, package sha256 `f6eb7549ff8d9380abe64d658db8c5d95f9c2d4e11c22886c8051c00694bcbc2`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1545737 bytes，同一摘要） | `dist/meta/package-report.json` |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `node scripts/render-b03-evidence.mjs` | 0 | 生成 8 个场景 SVG、8 份 UI 状态 JSON 与 render-summary.json | `evidence/b03/ui/*.svg`、`*.json` |
| Edge 无头截图（8 个 SVG） | 0 | 8 张 PNG 均为 750×1334（D02 58394B / D04 63801B / D03 86488B / D01 84028B / D05 55848B / confirm 86292B / unlocked 55620B / empty 43238B） | `evidence/b03/ui/*.png` |

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b03-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b03\ui\SCR-03-SCR03-D02.png" "file:///E:/codexProject/zzdjs/evidence/b03/ui/SCR-03-SCR03-D02.svg"
```

## 验收用例映射

| 用例 / UI-AC / 状态 | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| UI-AC-113 图鉴重排 | JYKJ-65 | 本地通过（真机待 E-09） | `evidence/b03/ui/SCR-03-*.png/.json`、`tests/dex.test.mjs` | 只有武将/装备两 tab（带计数）；4 列 3:4 网格；可解锁不放大、静态朱红 3px 描边+柔光+左上「可解锁」角标+底部「点击解锁」胶囊；已拥有墨绿标；未解锁虚线+进度；切换分类不重置；底部全局导航常驻 |
| UI-AC-129 图鉴两类（D-04） | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D02.png`、`tests/dex.test.mjs` | 武将/装备两 tab、三态与碎片进度；v2.0 §7/§8 文档已由 D-04 回写为「武将+装备」 |
| UI-AC-08 解锁成功不改阵容（图鉴部分） | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D03.png`、`SCR-03-unlocked.png`、`tests/dex.test.mjs` | 可解锁点解锁先二次确认；确认后保存 `unlocked` 并提示「已加入可用列表」，`loadout` 不变；详情提供「前往阵容」手动调整 |
| TC-META-01 图鉴/资料 | JYKJ-65 | 图鉴部分本地通过；资料页由后续承接 | `tests/dex.test.mjs`、`evidence/b03/verification.md` | 图鉴：两类、碎片进度 X/N、解锁状态与三态、装备归属/槽位/「允许留空」；资料页 4 兵种/3 阵法/地图信息/科技族数值不在本单范围（B-02/后续资料页） |
| TC-META-02 允许留空 | JYKJ-65 | 本地通过 | `tests/dex.test.mjs` | 张飞盔甲、诸葛亮武器槽显示「允许留空」，详情不标记为缺失 |
| TC-META-03 连续解锁排队 | JYKJ-65 | 未覆盖（待 C-10/B-15） | — | 本单提供单对象解锁确认与可解锁清单；结算多片碎片连续解锁队列属结算奖励流，未在本单实现，`case-map.csv` 记「待实现」 |
| SCR03-D01 未解锁 | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D01.png/.json` | 虚线格+剪影「？」+碎片 n/N+卡内「未解锁」；点格打开只读详情（无前往阵容） |
| SCR03-D02 可解锁 | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D02.png/.json`、`SCR-03-unlock-confirm.png` | 保持 1×1 不放大；静态朱红 3px 描边+柔光；左上「可解锁」角标；卡内底部「点击解锁」胶囊；点格弹二次确认 |
| SCR03-D03 已拥有 | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D03.png/.json` | 墨绿「已拥有」标签与墨绿字牌；名称 24px、进度 24px；详情可「前往阵容」；不自动替换阵容/装备 |
| SCR03-D04 分类切换 | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D04.png/.json`、`tests/dex.test.mjs` | 仅武将/装备两 tab（带计数）；切换后网格同步过滤，进度 n/N 与解锁进度不重置 |
| SCR03-D05 全解锁/池空 | JYKJ-65 | 本地通过 | `evidence/b03/ui/SCR-03-SCR03-D05.png/.json`、`SCR-03-empty.png` | 全解锁不报错、多余碎片保留（存档值保留，显示 3/3）；空表池显示「暂无可收集项」+「前往阵容」 |
| SCR03-D06 旧碎片说明页取消 | JYKJ-65 | 本地通过 | `tests/dex.test.mjs` | 状态集合不含 `SCR03-D06`；渲染文本不含「碎片说明」；不提供旧入口/旧图 |

## 口径说明与已知差异

- **解锁不消耗碎片**：按系统设计 §7「碎片只对应守护对象、多余碎片保留、无丢弃入口」与状态表 D05，`unlockDexEntry` 只把对象追加到 `unlocked.generals/weapons/armors`，不清零 `fragments`；进度显示为 `min(当前, 门槛)/门槛`，超出部分保留在存档与 `fragmentOverflow`，无丢弃/清碎片入口。
- **可解锁静态描边**：按 R15/R19/R21 与状态表 SCR03-D02「静态朱红 3px 描边+柔光（取消无限循环闪烁）」，使用固定柔光外描边，不实现循环脉冲动画；`reduced_motion` 不影响静态描边。
- **解锁入口为二次确认**：按 UI 线框备注「点可解锁格＝二次确认后解锁」与 §5.4「点可解锁格→解锁确认→解锁」，复用 B-00 `createConfirmOverlay`；取消/点遮罩/系统返回不改变存档。
- **「前往阵容」去向**：详情「前往阵容」与空态主按钮、底部导航「阵容」均通过 `onNavigate("lineup")` 回调暴露；实际页面跳转由 B-02/导航接入方处理，本单不直接打开/修改 SCR-02。
- **网格滚动**：冻结配置仅 3 武将 + 4 装备，当前每 tab 最多 2 行，4 行可见范围内容纳全部条目，无需滚动；`computeDexLayout` 预留 `hiddenCellCount` 处理超出行，但未实现拖拽滚动（后续新增配置超过 4 行时需补滚动/分页）。
- **数据来源**：图鉴条目的名称、字、姓名配方、对应阵法、装备归属/槽位/效果、解锁门槛全部来自冻结配置；未显示掉落概率/权重，未出现「XXX/数值待定/示意/碎片说明」。
- **状态行集合**：`stateIds` 含 `SCR03-D04` 且按当前 tab 条目纳入 D01/D02/D03；`SCR03-D05` 在全解锁或当前 tab 池空时纳入；`SCR03-D06` 仅作为已取消状态，不进入集合。
- **UI-AC 状态登记**：`tests/case-map.csv` 中 UI-AC 行因验收自动化要求为抖音开发者工具/真机，状态保持「待实现」；本地渲染与单测证据见本文件与 `evidence/b03/ui/*`。

## 未验证项与剩余风险

- **抖音开发者工具 / 真机**：未验证。截图来自本地 Canvas→SVG→Edge 无头渲染；未验证真机字体替代、胶囊避让、返回键接入与滚动（若后续配置增多）手感（E-09）。
- **资料页内容**：TC-META-01 中 4 兵种/3 阵法/地图信息/科技族数值的资料/百科页不在 B-03 范围，未实现（由后续资料页/B-02 承接）。
- **连续解锁队列**：TC-META-03 未实现，属结算奖励流（C-10/B-15）。
- **主界面/结算入口**：`openDexPage(app, ...)` 已提供；B-02 主界面与 B-15 结算页的入口跳转由对应任务接入。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b03/ui/*.json` 的 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-03）`。

## 下一责任与衔接

- 当前交付已交回父任务 JYKJ-44 收口；待人类决策人验收后在 JYKJ-65 确认。
- 后续：B-02 主界面底部导航/入口调用 `openDexPage`；B-15 结算「查看新解锁」跳图鉴（可传 `initialTab`）；C-10/B-15 如需要连续解锁队列可复用 `getDexDetail`/`unlockDexEntry` 的纯函数；E-09 真机验收。
- 回滚方式：删除 `src/core/dex/`、`src/view/pages/dex.ts`、`tests/dex.test.mjs`、`scripts/render-b03-evidence.mjs`、`evidence/b03/`，并还原 `src/view/pages/index.ts`、`src/view/pages/README.md`、`README.md`、`package.json`、`scripts/build-test-map.mjs`、`tests/case-map.csv`（随后运行 `npm.cmd run test:map:build`）。
