# B-15 结算页（SCR-09）验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-84（B-15，父任务 JYKJ-44 / CZDJS-0008，阶段 9）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `992947b`
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（`SCR09-S01`–`SCR09-S06`）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.10 SCR-09、§0.12 R20/U47/U52、§12.1/§12.6，UI-AC-36/37/40）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-09 帧）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§3.7 结算、§7 奖励与存档、§8.7 结算失败反馈与再来一局）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.7 结算）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md`（`TC-RES-01/02`、`TC-SAVE-05`、`TC-META-03`）

## 结论

本单本地功能验证通过；真机/开发者工具与阶段 9 包体预算门禁未通过/未验证。

- 已按 SCR-09 与系统设计 §3.7 交付结算视图模型与页面：胜/负/平/离局标题与判定原因、双方城墙余量/关键成阵/回合数、碎片/首胜/解锁进度、奖励说明（不展示概率/权重/具体加成数值）、失败原因摘要、详细数据展开、再来一局/返回主界面/前往图鉴入口。
- 无奖励场景：战败/平局显示「本局无碎片奖励」且不渲染任何未获得碎片行；离局显示「中途退出、无奖励、不计战绩」与「掉局不掉碎片、不清养成」，不渲染碎片行；实测离局不写碎片/解锁/战绩/首胜，不写历史。
- 重复进入幂等：`createResultPage` 首次进入经 C-10 `metaService.settleMatch` 按 `matchId` 结算一次；同 `matchId` 再次进入返回 `duplicate=true`，存档代次/内容与 meta 不变、历史不重复，页面显示「本局奖励已结算，不重复发放」且不展示碎片行。
- TC-META-03 解锁队列：按门槛顺序展示，弹窗支持「知道了」逐条确认、「一键跳过」清空、「前往图鉴」回调、关闭；弹窗打开时系统返回直接跳过剩余并返回主界面，不阻塞返回。
- 本地渲染 7 帧 SVG/PNG/JSON 证据已生成；`tests/result.test.mjs` 12/12 通过。
- **已知阻断（属阶段 9 JYKJ-87 F-01 范围）**：`package:check` 仍失败 — 代码分类 `1,117,484 > 800,000 bytes`；`npm test` 445/446，唯一失败为 `tests/resources.test.mjs` 的包体预算断言，非本单功能逻辑。JYKJ-87 已获批准将代码分类预算调整为 1,500,000 bytes，待其收口后应恢复全绿。

## 变更范围

新增：
- `src/core/result/index.ts`：SCR-09 状态/文案常量、`buildResultView`（结果/原因/城墙余量/奖励行聚合/首胜/池空/失败摘要/详细数据/解锁队列）、`resolveResultStateId`、`buildResultReasonLabel`、`acknowledgeResultUnlock`、`skipResultUnlocks`。
- `src/view/pages/result.ts`：`computeResultLayout`/`drawResult`/`hitTestResult`/`createResultPage`/`openResultPage`、事件回调（replay/return-home/open-dex/detail-toggle/bonus-info/unlock-ack/unlock-skip/unlock-skip/open/close）、重复进入幂等。
- `tests/result.test.mjs`（12 项）。
- `scripts/render-b15-evidence.mjs`、`evidence/b15/ui/`（7 帧 SVG/PNG/JSON + `render-summary.json`）、`evidence/b15/verification.md`（本文件）。

修改：
- `src/view/pages/index.ts`：追加 `result.ts` 与 `core/result/index.ts` 导出。
- `package.json`：`test:unit` 追加 `tests/result.test.mjs`。
- `README.md`、`src/view/pages/README.md`：追加 B-15 章节。

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/{meta,match,combat,formation,save,replay,barracks,tech}/`、`src/platform/*`、`config/*`、`src/assets/*`、`esbuild.config.mjs`、`scripts/check-package.mjs`、其他页面与阶段 9 兄弟子单文件；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/result.test.mjs` | 0 | tests 12, pass 12, fail 0 | 终端输出 |
| `npm.cmd test` | 1 | tests 446, pass 445, fail 1；唯一失败为 `tests/resources.test.mjs` 代码预算断言（1,117,484 > 800,000 B，由 JYKJ-87 处理） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,573,829 bytes, package sha256 `2c5aff5e601b83065c91e77f238e2512b831642cde3c84968baba6f57c25527d`；`game.js` 1,117,484 B） | `dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 1 | FAIL：package category code exceeds budget: 1117484 > 800000 bytes | `dist/meta/package-report.json` |
| `node scripts/render-b15-evidence.mjs` | 0 | `{"outDir":"evidence/b15/ui","count":7}` | `evidence/b15/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头 SVG→PNG（本轮） | 0 | 7 帧 PNG 均生成（750×1334 截图） | `evidence/b15/ui/*.png` |

## 状态帧与验收用例映射

| 状态 ID / 用例 | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR09-S01` 胜利 / `UI-AC-36`、`TC-RES-01`、`TC-4.7-04/07` | `SCR-09-SCR09-S01-win.svg/png/json` | 本地通过（真机未验证） | 朱红大字「胜利」；原因胶囊「拆墙胜利 · 第 8 回合」；城墙余量己 4200(84%)/敌 0(0%) 与关键成阵；获得碎片行「张飞碎片 ×2 · 进度 3/3 · 已解锁」；首胜额外 +1；「查看新解锁 ›」；底部唯一主按钮「再来一局」(96)+「返回主界面」(88)；主屏仅「奖励含随机加成」+ ⓘ，无概率/权重 |
| `SCR09-S01` 新解锁队列 / `TC-META-03` | `SCR-09-SCR09-S01-unlocks.svg/png/json` | 本地通过 | 弹窗「新解锁（剩余解锁 N）」+ 解锁说明 + 「知道了/一键跳过/前往图鉴/关闭」各 88 高；单测覆盖逐条确认、跳过、返回不阻塞与前往图鉴回调 |
| `SCR09-S04` 奖励含随机加成 / U52 取 A | `SCR-09-SCR09-S04-bonus-info.svg/png/json` | 本地通过 | 点 ⓘ 展开完整说明「基础掉落 + 额外概率，不代表固定掉率」；不显示 30% 概率/权重/具体加成数值，不新增录屏/激励视频入口 |
| `SCR09-S06` 结算详细数据展开 / U16（待确认） | `SCR-09-SCR09-S06-detail.svg/png/json` | 本地通过（U16 仍待确认） | 默认收起；点「查看详细数据 ›」展开伤害/承伤/成阵/拆墙贡献；再次点击收起；无数据时显示「暂无详细数据」 |
| `SCR09-S02` 战败 / `UI-AC-37`、`TC-RES-01`、`TC-4.7-05/08` | `SCR-09-SCR09-S02-loss.svg/png/json` | 本地通过 | 大字「战败」；原因「末轮比例负（42.0% vs 62.0%）」；奖励区「本局无碎片奖励」，不展示任何未获得碎片；失败摘要含比例落后/关键阵法未兑现/护盾抵消；底部再来一局+返回主界面 |
| `SCR09-S02` 平局 / `UI-AC-37`、`TC-4.7-04` | `SCR-09-SCR09-S02-draw.svg/png/json` | 本地通过 | 大字「平局」；原因「双方城墙同破判平」；不展示未获得碎片；底部入口一致 |
| `SCR09-S03` 离局 / `UI-AC-40`、`TC-RES-02` | `SCR-09-SCR09-S03-abort.svg/png/json` | 本地通过 | 大字「离局」；原因「主动离局」；「中途退出、无奖励、不计战绩」+「掉局不掉碎片、不清养成」；不展示未获得碎片；底部「再来一局」+「返回主界面」 |
| `SCR09-S05` 再来一局 / §5.10 R14 | `tests/result.test.mjs` | 本地通过（页面事件） | 点击记录 `SCR09-S05` 并触发 `onReplay`，携带模式 `ai` 与已保存阵容 `selectedGeneralIds`；不直接跳初始化、不二次确认；页面不自行改存档 |
| 重复进入不重复发奖 / `TC-SAVE-05` | `tests/result.test.mjs` | 本地通过 | 同 `matchId` 第二次创建页面返回 `duplicate=true`，碎片/胜场/首胜/历史/存档代次不变，页面显示「本局奖励已结算，不重复发放」且不展示碎片行 |
| 池空 / D16 | `tests/result.test.mjs` | 本地通过 | 全解锁后胜利：无伪造碎片行，`poolExhausted=true`，显示「池空跳过碎片」，首胜保底池空不显示「首胜额外 +1」 |
| 布局/命中/安全区/可访问性 | `tests/result.test.mjs` | 本地通过 | 5 组偏好（含大字/高对比/减少动效）×3 组安全区 ×4 结果态 ×详细数据展开/收起：主面板/按钮/弹窗均在 750×1334 内；再来一局 96、返回主界面 88、弹窗按钮 ≥88；`SCR09-S06` 详情面板不压底部按钮 |
| 静态边界 | `tests/result.test.mjs` | 本地通过 | 核心/页面不含 `tt.`/`wx.`/`fetch(`/`WebSocket`/`requestPayment`/`createSaveStore`/`getSideState`/`getSideResourceState`/`getSideTechState`；核心不使用 `Date.now`/`Math.random` |

## 口径假设与未验证项

- **墙血与比例显示**：`wallRatios` 按 C-10 现有口径视为双方实际墙血值（默认上限 5000，与冻结配置 `wall_hp_start` 一致；也可直接传 `walls.{player,enemy}.{hp,maxHp}`）；判定原因比例用一位小数（如 42.1% vs 38.0%），城墙条百分比取整显示（与线框 84%/0% 一致）。若后续 C-10 调整 `wallRatios` 含义，需同步替换为显式 `walls`。
- **失败原因摘要**：依据「只基于公开信息和本局事件」原则，当前由 `outcome/reason/墙血比例` 及宿主注入的 `details.formationsFormed`/`shieldAbsorbed` 生成；兵种不足/接敌过早/武将未召出等更细原因需要宿主提供公开事件摘要后再补充（当前未伪造）。**待确认**是否需要 C-11 回放派生更细原因。
- **详细数据（U16）**：UI 规格标注 U16 待确认；页面已实现默认收起+展开，但 `damageDealt/damageTaken/formationsFormed/wallContribution` 统计来源尚未由 C-05/C-11 产出，当前由宿主注入，缺数据时显示「暂无详细数据」。**待确认** U16 统计口径与数据来源。
- **首胜保底池空提示**：页面在 `firstWin.skippedPoolEmpty=true` 时于奖励卡显示小字「首胜保底池空跳过」；若 D16 要求完全静默，可移除该行（不影响发奖）。
- **主流程接入**：`src/main.ts` 未接入本页（与 B-13/B-14 相同，遵守阶段 9 并行子单边界）；`B-14 onBattleFinished` / `B-09 退出确认` / `B-13 onEnterBattle` 之后由宿主调用 `openResultPage(app, { result, matchId, matchSeed, walls, meta: metaService, onReplay, onReturnHome, onOpenDex })`。真实「对局→结算→再来一局/回主界面/图鉴」端到端联调**未验证**，由阶段 9/10 与 T-01 承接。
- **真机/开发者工具**：未验证。PNG 为本机 Canvas→SVG→Edge 无头截图（750×1334），不代表抖音真机字体替代、真实安全区/胶囊、触控热区、帧率与平台输入。
- **包体门禁**：`package:check` 未通过（代码分类 1,117,484 B > 800,000 B），属阶段 9 JYKJ-87 F-01 范围；本单未修改预算/构建策略。该失败不表示抖音平台拒绝上传；总包 2,573,829 B 仍低于首包 4 MiB / 总包 20 MiB。
- **截图与证据边界**：本次 PNG 均由未改动的 SVG 直接渲染；真机/开发者工具证据未采集。

## 回滚方式

删除 `src/core/result/`、`src/view/pages/result.ts`、`tests/result.test.mjs`、`scripts/render-b15-evidence.mjs`、`evidence/b15/`；从 `src/view/pages/index.ts` 移除 `result.ts` 与 `core/result/index.ts` 导出；从 `package.json` `test:unit` 移除 `tests/result.test.mjs`；删除 `README.md` 与 `src/view/pages/README.md` 的 B-15 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **JYKJ-87 F-01**：修复代码分类预算后重跑 `npm test` 与 `package:check` 应恢复全绿；本单未修改预算实现。
- **B-13/B-14/C-09/B-08 主流程接入**：以 `openResultPage` 连接「战斗结束/主动退出 → SCR-09 → 再来一局 SCR-04 / 返回 SCR-01 / 前往 SCR-03」，并按 C-09 公开墙血传入 `walls` 与 `matchId`、`matchSeed`。
- **E-09 / T-01**：抖音开发者工具与真机验证画面、安全区/胶囊/字体、触控、真实对局端到端与包体验收。
- **U16 / 失败摘要细项**：游戏设计师/需求确认后补统计来源与更细失败原因。
