# B-16 教学页（SCR-11a/b）验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-83（B-16，父任务 JYKJ-44 / CZDJS-0008，阶段 8）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `d7b5b3c` + 阶段 8 未提交改动
- 设计基线：
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§3.9 教学、§8.5 教学 6 步/脚本发字/敌军波次/不计奖）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.9 教学、§3.6 兵牌交互、§6.6 教学不限时）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md`（`TC-TUT-01~03`、`TC-BAR-13`）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_文档口径修订记录_D-04_v1.0.md`（D04-03 教学 6 步与 R14 操作口径）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（`SCR-11` `SCR11-TU01`–`TU05`）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.12 SCR-11、§0.10 U49、§0.15 U40、§12.6/§12.7、UI-AC-41/88/122/127）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-11a / SCR-11b 帧）

## 结论

**本单本地功能验证通过；真机/开发者工具与阶段 8 聚合包体检查未通过/未验证。**

- 已按 D-04 v2.0.1 的 6 步口径交付固定脚本教学：脚本免费发字（刀→农→关/羽→刀/刀/弓）、自动合成关羽、每步完成才推进、用错字只重试当前步骤、教学不限时、初始金币 24（D-05 与普通局新首轮一致；原 100 仅历史）、不消耗局外资源、不发普通碎片、不消耗首胜、不计普通战绩、完成提示「教学完成」。
- 第 1–4 步与第 5 步锁定前不生成敌军；第 5 步成阵生效后才生成 2 名刀盾并推进（`TC-TUT-02`），第 6 步在首次攻城伤害/破墙时完成。
- 教学进度按步通过 C-10 `meta.completeTeachingStep` 写入本地存档 `teaching.completed_steps` / `teaching.completed`；用错字重试与重看跳过不写普通进度（`TC-TUT-03`）。
- 已接入 `src/main.ts`：SCR-00 `SCR-11` 首启强制教学路由、主界面教程/继续教学、暂停回主界面暂停态、完成/重看跳过/退出回主界面；重看允许「跳过」并弹「建议完成教学」确认，强制模式不提供跳过。
- **阻断项**：`npm.cmd run package:check` 失败——`game.js` 1,116,452 B 超过代码预算 800,000 B（超出 316,452 B）。经 esbuild metafile 分析，B-16 新增 `src/core/tutorial/index.ts`（44,571 B）+ `src/view/pages/tutorial.ts`（42,299 B）及 `main.ts` 引入 C-10 meta 服务约 35,596 B；即使扣除这些，阶段 8 其他未提交页面/主流程改动聚合仍约 990 KB > 800 KB。**该包体超预算属于阶段 8 聚合问题，需负责人决定统一处理方式（如阶段 8 收口开启压缩、拆包/延迟加载或调整预算口径），不在 B-16 单内擅自更改构建策略。** 因此 `npm.cmd test` 全量 434 项中 433 通过、1 失败（`tests/resources.test.mjs` 的 `package:check` 预算断言）；B-16 自身 `tests/tutorial.test.mjs` 12/12 通过。
- 阶段 8 父任务收口前本单改动尚未提交/推送；`dist/` 为重建产物不纳入提交。

## 变更范围

新增：

- `src/core/tutorial/index.ts`：`TUTORIAL_STEPS` 6 步定义与常量、`createTutorial` 控制器（固定脚本发字/自动合成、C-04 `performSlotAction` 事务、C-05 `CombatEngine` 入场/行军/排位中/成阵/攻墙、第 5 步 `formed` 后 2 刀盾敌军波次、当前步骤快照与重试、强制/重看、跳过确认、暂停、续教前缀重建、快照视图与 0 奖励统计）。
- `src/core/tutorial/README.md`：接口、6 步表、口径与验证说明。
- `src/view/pages/tutorial.ts`：`computeTutorialLayout` / `drawTutorial` / `hitTestTutorial` / `createTutorialPage` / `openTutorialPage`；SCR-11a/b 布局、20×30 折峡回阵六边格、敌/己墙带、banner、兵营卡高亮、屯田开垦进度、步骤 5 锁定高亮与排位中/成阵徽标、教学完成弹层、重看跳过确认、暂停/跳过入口与 88px 热区。
- `tests/tutorial.test.mjs`（12 项）：6 步流程/门禁、敌军波次、用错字重试、步骤 4 部分重置、C-10 存档写入与重试/跳过不写进度、强制/重看/暂停、续教前缀重建、布局/命中、渲染文案与暂停/跳过/返回、AppShell 替换、静态边界。
- `scripts/render-b16-evidence.mjs`、`evidence/b16/ui/`（8 帧 SVG/PNG/JSON + `render-summary.json`）、`evidence/b16/verification.md`（本文件）。

修改：

- `src/main.ts`：接入 `metaService`（`createMetaCatalog`/`createMetaService`）与 `openTutorialPage`；SCR-00 `SCR-11` 首启强制路由、主界面教程/继续教学、教学步骤写 C-10 存档、暂停/跳过/完成/退出回主界面；`__tutorialPage__` / `__gameAutomation__` 暴露教学状态。
- `src/view/pages/index.ts`：追加 `tutorial.ts` 与 `core/tutorial/index.ts` 导出。
- `package.json`：`test:unit` 追加 `tests/tutorial.test.mjs`。
- `README.md`、`src/view/pages/README.md`：追加 B-16 章节。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/{barracks,combat,formation,tech,match,save,meta}/`、`src/platform/*`、`config/*`、`src/assets/*`、`esbuild.config.mjs`、`scripts/check-package.mjs`、其他阶段 8 兄弟子单文件；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/tutorial.test.mjs` | 0 | tests 12, pass 12, fail 0 | 终端输出 |
| `npm.cmd test` | 1 | tests 434, pass 433, fail 1；唯一失败为 `tests/resources.test.mjs` 的 `package:check` 代码预算断言（1,116,452 > 800,000 B）；B-16 12/12 通过 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,572,797 bytes, package sha256 `b12ddde1c3ff3027deccca749f9c846eeb59372ad6cd49e11ff65b43e5e44227`；`game.js` 1,116,452 B） | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 1 | FAIL：package category code exceeds budget: 1116452 > 800000 bytes | `dist/meta/package-report.json` |
| `node scripts/render-b16-evidence.mjs` | 0 | `{"outDir":"evidence/b16/ui","count":8}` | `evidence/b16/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头 SVG→PNG（本轮） | 0 | 8 帧 PNG 均 750×1334 | `evidence/b16/ui/*.png` |

## 状态帧与验收用例映射

| 状态 ID / 用例 | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR-11a` / `SCR11-TU01` 步骤 1/6 / `TC-TUT-01`、`UI-AC-41`、`UI-AC-127` | `SCR-11a-SCR11-TU01-step1.svg/png/json` | 本地通过 | 顶栏「教学 1/6 · 强制」+「暂停教学」（无跳过）；banner「首局强制 · 步骤 1/6：单击「刀」出战（0 金 · 占粮 1）」；兵营仅高亮「刀」+「点这里」；20×30 折峡回阵六边格 + 敌/己墙带；无倒计时；无敌军 |
| 步骤 2/6 招农产粮 / `TC-TUT-01` | `SCR-11a-SCR11-TU01-step2.svg/png/json` | 本地通过 | 完成步骤 1 后免费发字「农」并高亮；banner 与脚本一致；保留已入场刀盾，无敌军 |
| 步骤 3/6 拼名召将 / `TC-TUT-01` | `SCR-11a-SCR11-TU01-step3.svg/png/json` | 本地通过 | 「关」「羽」自动合成整名「关羽」（不扣金），仅高亮已集成武将卡；屯田位显示「开垦中」进度；无敌军 |
| 步骤 4/6 配齐编制 / `TC-TUT-01` | `SCR-11a-SCR11-TU01-step4.svg/png/json` | 本地通过 | 脚本发字「刀」「刀」「弓」三卡高亮；banner 引导把单位带到关羽 3 hex 内；仍无敌军 |
| `SCR-11b` / `SCR11-TU01` 步骤 5/6 成阵 / `TC-TUT-01/02`、`UI-AC-127` | `SCR-11b-SCR11-TU01-step5.svg/png/json` | 本地通过 | 顶栏「教学 5/6 · 强制」；操作区「本回合 · 步骤 5/6」「已出战 4 · 关+2 刀+1 弓」+ 高亮「锁定本回合」；战场「排位中」；锁定前无敌军；无跳过 |
| 步骤 6/6 攻墙 / `TC-TUT-01/02` | `SCR-11b-SCR11-TU01-step6.svg/png/json` | 本地通过（本地模拟，非真机） | 成阵后显示「青龙偃月阵 · 成阵生效」；第 5 步成阵后才生成 2 名刀盾敌军并推进（图示 0.8s 后位置）；banner 引导观察攻墙；首跳攻城伤害/破墙才完成 |
| `SCR11-TU04` 教学完成 / `TC-TUT-01~03` | `SCR-11-TU04-completed.svg/png/json` | 本地通过 | 全部 6 步完成→「教学完成」弹层，引导返回主界面并解锁「人机」普通 AI 对局；明示不消耗局外资源/不发普通碎片/不计普通战绩/不消耗首胜；奖励 0 |
| `SCR11-TU03` 重看跳过确认 / `TC-TUT-03`、U15 | `SCR-11-TU03-replay-skip.svg/png/json` | 本地通过 | 仅重看模式显示「跳过」；弹「建议完成教学」确认（继续教学/跳过），可继续跳过不阻断；不写普通进度、不发碎片 |
| `TC-TUT-01` 6 步推进/完成门禁 | `tests/tutorial.test.mjs` | 本地通过 | 步骤 1 需入场且推进 ≥2 hex 才推进；步骤 2 招农即出现开垦进度；步骤 3 合成后单击关羽；步骤 4 三卡全部出战且关羽 3 hex 内有 2 刀盾+1 弓；步骤 5 锁后观察排位中→成阵；步骤 6 攻墙伤害后完成；`onStepComplete` 顺序 `[1..6]` |
| `TC-TUT-02` 敌军波次 | `tests/tutorial.test.mjs` | 本地通过 | 步骤 1–4 与步骤 5 锁定前 `enemySpawned=false/enemyCount=0`；成阵 `formed` 后才生成 2 名 `unit_daodun`（坐标 `8,4`/`11,4`）；生成后向己方推进（位置发生变化）；事件顺序 `step_completed(5)`→`enemy_wave_spawned` |
| `TC-TUT-03` 用错字重试 | `tests/tutorial.test.mjs` | 本地通过 | 征兵/换字/点空槽/非当前步骤锁定等错误动作 → 恢复当前步骤快照、提示「用错字：已重试当前步骤，不影响普通进度」；`completedSteps` 与回调不变、金币仍 100、无碎片；步骤 4 部分出战用错只重置步骤 4（保留已完成 1–3，卡字恢复 刀/刀/弓） |
| 本地存档与续教 | `tests/tutorial.test.mjs` | 本地通过 | C-10 `completeTeachingStep` 按步写 `save.teaching.completed_steps` 并在第 6 步置 `completed=true`；重试不写进度；重看跳过不写进度/不发碎片/不计战绩/不消耗首胜；`initialCompletedSteps:[1,2]` 重建前缀从步骤 3 续教且只回调 `[3,4,5,6]` |
| 首启强制/重看/暂停路由 | `tests/tutorial.test.mjs` + `src/main.ts` | 本地通过（页面/事件）；真机路由未验证 | 强制不可跳过、重看可跳过；暂停事件保留已完成步骤；重看跳过/完成/退出回调；`main.ts` 接入 SCR-00 `SCR-11`、主界面教程/继续教学、暂停回 M11、完成回主界面并解锁人机 |
| 布局/命中/安全区/可访问性 | `tests/tutorial.test.mjs` | 本地通过 | 750×1334 五组偏好（大字/高对比/减少动效）×三组安全区布局在界内；顶栏右缘 ≤ `750-200` 胶囊避让；暂停/跳过/锁定/返回/卡片热区 ≥88；20×30 舞台、墙带、banner、屯田行、ops、弹层无溢出 |
| 静态边界 | `tests/tutorial.test.mjs` | 本地通过 | 核心/页面源码不含 `tt.`/`wx.`/`fetch(`/`WebSocket`/`requestPayment`/`createSaveStore`/私有对手读取；核心不含 `Date.now`/`Math.random` |

## 口径假设与未验证项

- **教学初始金币 24（D-05）**：按系统设计 §8.5 与 D-05 确认同步为新首轮值实现；原 100 仅历史；UI 线框 11a/11b 顶栏示例值（金 30/22、粮 24/24）为线框示意值，实际渲染用真实状态（D-05 后金 24；粮为已占用/当前容量，如 0/24、6/24）。**待确认**是否需视觉上贴合线框示例值。
- **步骤 5 触发**：按 UI 规格 §5.12/R23（「高亮锁定本回合，锁定后观察排位中→成阵生效」）实现为必须点「锁定本回合」后才继续推进并判定成阵；系统设计 §8.5 表内动作描述为「观察排位中→成阵生效」，两者已按 UI R23 解释合并，无跳过步骤。
- **步骤 4 编制数量**：脚本累计发「刀」为步骤 1 一张 + 步骤 4 两张，共 3 张刀盾在场；步骤 4 完成条件按「至少 2 刀盾 + 1 弓兵位于关羽 3 hex 内」且三张步骤 4 卡均已出战，不把步骤 1 的刀盾排除在场上；C-05 实际成阵会按青龙偃月阵槽位取 2 刀盾。**待确认**是否需要步骤 4 只保留恰好 2 刀盾（如移除步骤 1 刀盾）。
- **屯田进度**：教程内不做回合推进，屯田位保持「开垦中」并显示进度（15%→最高 85%），不进入「产粮中」/不结算产粮；符合「看屯田位进入开垦中」与教学不计产粮奖励边界。
- **重试语义**：「用错字」包括点击非当前目标卡/空槽/征兵/长按换字/非当前步骤锁定/点田位；重试恢复步骤开始快照并重新发当前步骤脚本卡，不扣资源、不写进度；步骤 4 已出战部分统一回退到步骤 4 开始（不保留半成品）。**待确认**是否允许步骤 4 已正确出战部分保留而不回退。
- **敌军生成位置/速度**：第 5 步成阵后在 `(8,4)`/`(11,4)` 生成 2 名刀盾，使用真实 C-05 行军营；本地模拟全程约 204 tick（约 20.4 秒），完成于首次攻城伤害（敌墙 5000→4996）；未在真机验证动画时长与可读性。
- **完成弹层内容**：「教学完成」为本地自绘弹层（非 B-09 通用 confirm），按设计只提示返回主界面/解锁人机与奖励差异；**待确认**是否需增加显式「开始人机」按钮（当前返回主界面后由主界面点击「人机」进入，B-02 已支持）。
- **主流程真机路由**：`src/main.ts` 已接 `SCR-11` 首启/教程/继续教学/暂停/完成回主界面；本地测试覆盖页面事件与 SCR-00/主界面单测，但未在抖音开发者工具/真机实际跑通「清档→首启强制教学→暂停→续教→完成→解锁人机→重看跳过」全链路。
- **真机与平台**：未验证抖音开发者工具/真机画面、真实安全区/胶囊/字体、触控热区、20 秒级教学时序与性能；**未验证**与 B-08/B-10/B-11/B-12/B-13/B-14/B-15 的端到端联调，由 E-09/T-01 承接。
- **包体**：`package:check` 未通过（1,116,452 B > 800,000 B），属阶段 8 聚合代码预算问题；需负责人确认统一处理方式，不能把本单标记为包体验收通过。

## 回滚方式

删除 `src/core/tutorial/`、`src/view/pages/tutorial.ts`、`tests/tutorial.test.mjs`、`scripts/render-b16-evidence.mjs`、`evidence/b16/`；从 `src/view/pages/index.ts` 移除 `tutorial.ts` 与 `core/tutorial/index.ts` 导出；从 `package.json` `test:unit` 移除 `tests/tutorial.test.mjs`；移除 `src/main.ts` 中 `metaService`/`tutorialPage`/`startTutorial`/`showHome` 及 home/boot tutorial 路由接线（恢复 `pending B-16` 日志）；删除 `README.md` 与 `src/view/pages/README.md` 的 B-16 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **阶段 8 收口**：`package:check` 代码预算超限需先由负责人/阶段 8 收口统一决策（压缩/拆包/延迟加载/预算口径），否则 `npm.cmd test` 仍会因 `tests/resources.test.mjs` 失败。
- **E-09 / T-01**：抖音开发者工具与真机验证首启强制教学、暂停续教、步骤 5/6 时序、触控/安全区、重看跳过与主流程端到端联调。
- **B-15 / 结算衔接**：教学完成不发普通碎片/不消耗首胜/不计战绩；进入普通 AI 对局后的结算仍由 C-10/B-15 承接。
