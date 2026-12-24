# B-04 阵容与装配页（SCR-02）+ 阵法详情（OVL-07）— 验证记录

> **已过期标注（2026-12-24，JYKJ-123 / F-17 / UX-01 v0.2）**：本记录为 B-04 初版证据，其中 SCR-02 的旧口径（标题「阵容与装配」、顶栏返回、底部「保存并返回」、居中详情弹窗、行内装备标签、退出确认等）已被 UX-01 v0.2 取代；OVL-07 阵法弹窗部分仍有效。当前 SCR-02 规格见 `evidence/ux01/阵容页UX改版规格_v0.2_已批准.md`，最新验证与截图见 `evidence/ux01/ux01-v0.2-*` 与 `src/view/pages/README.md`（B-04 章节）。

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-64（B-04）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b` + 未提交阶段 5 改动（B-04）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-02 / OVL-07a/b/c）、`字战三国_UI设计规格_v0.1.md`（§5.3 / §5.20 / §12.7）、`sys_design\字战三国_游戏系统设计_v2.0.md`（§2.1 / §3.3）、`字战三国_开发文档_设计侧规格_v2.0.md`（§3.3 / §8.6–8.8）、`字战三国_数据文档_v2.0.md`（D5）

## 结论

通过（本地验证范围）。按冻结配置与 C-01 坐标口径实现 SCR-02 阵容与装配页及 OVL-07a/b/c 阵法详情弹窗：固定三出战槽、空位补入、阵营筛选、108–116 列表行、未解锁剪影+碎片、长按详情装备装配（留空合法、禁止跨将/跨栏/同件共用）、保存并返回与 A/B 槽重启恢复、缺项校验提示与「回退默认」、三阵法各自 axial 六边格与真实加成。`typecheck`、`npm test`（162/162）、`npm run test:unit`、`config:check`、`build:douyin`、`package:check`、`test:map`、`assets:check` 全部通过。

抖音开发者工具/真机上的实际画面、字体、六边形抗锯齿与返回键接入未验证（由 E-09 承接）。

## 变更范围

新增：

- `src/core/loadout/index.ts`：冻结配置读取、武将/阵法/装备目录、`validateLoadout`（未选将/重复/未解锁/数量上限/装备不存在/禁用/槽位不符/跨将/未解锁/同件共用）、`createWorkingLoadout`、`assignGeneralToSelectedSlot`（替换/交换）、`removeGeneralFromWorking`、`setGeneralEquipment`、`getEquipmentOptions`、`buildGeneralRows`、`getFormationView`（ally/enemy 槽位与镜像）、`getGeneralDetail`、加成文案（来自 `formation_slots` 与单位名）。
- `src/view/pages/loadout.ts`：SCR-02 布局/绘制/命中/页面状态机；`createLoadoutPage`、`openLoadoutPage(app, ...)`、`computeLoadoutLayout`、`computeLoadoutRowLayout`、`computeLoadoutDetailLayout`、`drawLoadout`、`hitTestLoadout`。
- `src/view/pages/formation-modal.ts`：OVL-07a/b/c 布局/绘制/命中；`computeFormationModalLayout`、`drawFormationModal`、`hitTestFormationModal`、`formationOverlayStateId`。
- `src/view/pages/index.ts`、`src/view/pages/README.md`：导出与说明。
- `tests/loadout.test.mjs`（11 项）。
- `scripts/render-b04-evidence.mjs`、`evidence/b04/ui/*`（9 场景 SVG/PNG/JSON 状态记录/render-summary）。

修改：

- `package.json`：`test:unit` 加入 `tests/loadout.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记 TC-PRE-01（部分覆盖）/TC-PRE-02（待实现，预设保存/沿用已本地覆盖）的测试与证据路径；UI-AC 行按真机门禁仍为待实现。
- `README.md`：补充 B-04 说明。

未修改：`src/app/*`、`src/view/ui/*`、`src/platform/*`、`config/*`、`src/core/save/*`、`src/core/hex/*`、`src/core/barracks/*`、`src/core/movement/*`；`.opencode/` 未提交。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/loadout.test.mjs` | 0 | tests 11, pass 11, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 162, pass 162, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1539872 bytes, package sha256 `3812b0512b0be3a7900083504673f756b0932f9837447ee2dce8544a8b4caa3f`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1539872 bytes，同一摘要） | `dist/meta/package-report.json` |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `node scripts/render-b04-evidence.mjs` | 0 | 生成 9 个场景 SVG、9 份 UI 状态 JSON 与 render-summary.json | `evidence/b04/ui/*.svg`、`*.json` |
| Edge 无头截图（9 个 SVG） | 0 | 9 张 PNG 均为 750×1334（OVL-07a 99537B / OVL-07b 107217B / OVL-07c 105318B / detail 106815B / L01 107724B / L02 106091B / L03 91935B / L04 91935B / L06 99931B） | `evidence/b04/ui/*.png` |

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b04-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b04\ui\OVL-07a-OVL07-F01.png" "file:///E:/codexProject/zzdjs/evidence/b04/ui/OVL-07a-OVL07-F01.svg"
```

## 验收用例映射

| 用例 / UI-AC / 状态 | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| UI-AC-111 阵容重排 | JYKJ-64 | 本地通过（真机待 E-09） | `evidence/b04/ui/SCR-02-*.png/.json`、`tests/loadout.test.mjs` | 固定出战行不随列表滚动（布局固定在上方）；阵营筛选单行 5 项且热区 88；列表行头像 84/将名/阵营/攻防兵/阵法块；装备折叠到长按详情；点阵法块开 OVL-07；底部已选 N 名+保存并返回；底栏三导航常驻 |
| UI-AC-128 三阵法六边格 | JYKJ-64 | 本地通过（真机待 E-09） | `evidence/b04/ui/OVL-07*.png/.json`、`tests/loadout.test.mjs` | 青龙/蛇矛/八卦各自按 `formation_slots` 的 `offset_q/offset_r` 绘制；敌方槽位经 `mirrorSlotOffset` 得 `(-dq,-dr)`；半径 3 hex；真实加成文案；无「示意/XXX/数值待定」 |
| UI-AC-08 未解锁（SCR-02 部分） | JYKJ-64 | 本地通过（SCR-02-L04）；图鉴部分由 B-03 承接 | `evidence/b04/ui/SCR-02-SCR02-L04.png/.json`、`tests/loadout.test.mjs` | 未解锁剪影+碎片进度 n/N、不可选、只读详情不自动改阵容；图鉴解锁发光/解锁成功不在本单 |
| SCR02-L01 三将出战 | JYKJ-64 | 本地通过 | `evidence/b04/ui/SCR-02-SCR02-L01.png/.json` | 三将平等、无站位字/出战角标；已选 3 名武将 |
| SCR02-L02 空出战位 | JYKJ-64 | 本地通过 | `evidence/b04/ui/SCR-02-SCR02-L02.png/.json` | 空位朱红虚线+「空位 · 点此补入」；点空位选槽再点列表补入；底部「已选 2 名 · 可再上 1 名」 |
| SCR02-L03 阵容不完整保存 | JYKJ-64 | 本地通过 | `evidence/b04/ui/SCR-02-SCR02-L03.png/.json`、`tests/loadout.test.mjs` | 少于 3 将仍可保存（2 将保存后重启恢复通过）；未显示强制拦截 |
| SCR02-L04 未解锁武将 | JYKJ-64 | 本地通过 | `evidence/b04/ui/SCR-02-SCR02-L04.png/.json` | 剪影+碎片条+未解锁标签；点按仅查看，不改变槽位 |
| SCR02-L05 阵法详情 | JYKJ-64 | 本地通过 | `evidence/b04/ui/OVL-07*.png/.json` | 弹窗打开/空白关闭/✕关闭/系统返回关闭均不改阵容 |
| SCR02-L06 选中/替换 | JYKJ-64 | 本地通过 | `evidence/b04/ui/SCR-02-SCR02-L06.png/.json`、`tests/loadout.test.mjs` | 左侧 6px 朱红条+accent-soft 底纹；1px `line/list` 分隔线；替换/交换不产生重复武将 |
| TC-PRE-01 局前校验与一键回退 | JYKJ-64 | 校验/回退本地通过；主界面入口拦截由 B-02 承接 | `tests/loadout.test.mjs` | 未选将、未解锁、装备不匹配、同件重复、沿用缺项均产出逐项 issue；缺项横幅+回退默认可用；未静默替换缺项阵容 |
| 保存返回与重启恢复 | JYKJ-64 | 本地通过 | `tests/loadout.test.mjs` | `openLoadoutPage` 点击保存写入 `saveStore.update(loadout)` 后 pop；新建页面从 A/B 槽恢复武将/装备；留空装备合法 |
| 不跨将/跨栏/同件共用装备 | JYKJ-64 | 本地通过 | `tests/loadout.test.mjs` | 详情仅列当前武将可用装备；核心 `setGeneralEquipment`/`validateLoadout` 拒绝跨将、跨栏、未解锁、同件重复；下阵释放槽位与装备条目 |
| 布局/安全区/大字/高对比 | JYKJ-64 | 本地通过 | `tests/loadout.test.mjs` | 安全区上 80/下 68 与大字体/高对比/减少动效下按钮与底部导航不越界；筛选热区 88、关闭 88、按钮 ≥88 |

## 口径说明与已知差异

- **阵营数据来源**：冻结配置 `generals` 无阵营字段；当前三将（关羽/张飞/诸葛亮）按已批准线框显示「蜀」，由 `GENERAL_FACTION_DISPLAY` 映射并在代码注释与 README 标明仅为当前三将展示标签，未知新增武将显示「未定」。魏/吴/群筛选可点但当前无配置数据时显示空列表，不伪造武将。后续新增武将需在 `generals` 配置补字段。
- **列表行「兵」字段**：冻结配置无独立带兵数字段，列表「兵」取该将 `formations.min_total`（可成阵人数：关羽 4 / 张飞 3 / 诸葛亮 6），来源于配置而非硬编码。
- **装备标签折叠**：按 R15/R21 列表行不显示装备标签，装备名称与装配入口在长按详情中展示；`UI-AC-111` 文案中的「装备」通过详情覆盖。
- **六边格绘制**：真实 Canvas 具备 `moveTo/lineTo/closePath` 时绘制六边形；测试/本地占位上下文不支持路径 API 时回退为圆角格，但坐标/间距/槽位仍按 axial 偏移计算。本地 SVG 渲染脚本实现了路径 API，因此证据中为六边形。
- **UI-AC 状态登记**：`tests/case-map.csv` 中 UI-AC 行因验收自动化要求为抖音开发者工具/真机，状态保持「待实现」；本地渲染与单测证据见本文件与 `evidence/b04/ui/*`。

## 未验证项与剩余风险

- **抖音开发者工具 / 真机**：未验证。截图来自本地 Canvas→SVG→Edge 无头渲染；未验证真机字体替代、胶囊避让、六边形抗锯齿观感与返回键接入（E-09）。
- **主界面入口拦截**：未实现。`SCR-01` 人机入口对无合法阵容的拦截/去配置跳转属于 B-02（JYKJ-74）；本单提供 `validateLoadout`、`LoadoutValidation.canStart/issues` 与缺项展示供接入。
- **多带武将扩大姓名池提示**：未实现（TC-PRE-02 仍待实现，属主界面/准备界面 B-02 与 C-10 衔接）。
- **未合并全局导航的其他页面**：底部「对局/图鉴」按钮已渲染并通过 `onNavigate` 回调暴露；实际页面跳转由 B-02/B-03 接入，当前未提供回调时仅记录/忽略。
- **未保存返回二次确认**：未在 `openLoadoutPage` 内强制弹窗（设计规格标为建议）；`page.isDirty()` 与 `hasModalOpen()` 已暴露，后续可接 OVL-04 确认。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b04/ui/*.json` 的 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-04）`。

## 下一责任与衔接

- 当前交付已交回父任务 JYKJ-44 收口；待人类决策人验收后在 JYKJ-64 确认。
- 后续：B-02 主界面人机入口调用 `validateLoadout(...).canStart`，缺项时跳 SCR-02；B-03 图鉴「前往阵容」可调用 `openLoadoutPage`；E-09 真机验收。
- 回滚方式：删除 `src/core/loadout/`、`src/view/pages/loadout.ts`、`src/view/pages/formation-modal.ts`、`tests/loadout.test.mjs`、`scripts/render-b04-evidence.mjs`、`evidence/b04/`，并还原 `src/view/pages/index.ts`、`src/view/pages/README.md`、`package.json`、`scripts/build-test-map.mjs`、`tests/case-map.csv`、`README.md`。
