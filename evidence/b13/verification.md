# B-13 锁定等待/公开（SCR-07）验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-81（B-13，父任务 JYKJ-44 / CZDJS-0008，阶段 8）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `d7b5b3c` + 阶段 8 未提交改动
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（`SCR07-W01` 等待对手、`SCR07-W02` 公开结果）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.8 SCR-07；R22/R23 胶囊避让、SCR-07/08 置移到返回旁、20×30 六边格战场；§7 交互/热区 ≥88）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-07a / SCR-07b 帧）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.6 战场信息条、§6.1 顶层状态机、§6.3 同时备战与信息可见性）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§6.3 成阵后行军/散阵不涉及；本单只展示公开结果）

## 结论

本地验证范围 **通过**。按 SCR-07 与开发规格 §3.6/§6.3、C-09 `src/core/match` 公开快照交付锁定等待/公开页面与视图模型：

- **SCR07-W01 等待对手（SCR-07a）**：顶栏 88（返回 `‹` 88×88、`置` 88×88、回合/阶段胶囊、右侧「—」倒计时，内容右缘 ≤550 胶囊避让）；战场 720×960 折峡回阵 20×30 六边格 + 敌/己墙带（血值、比例、己方「待入场 N」）；中央遮罩框显示「已锁定」+ 双方状态胶囊（「己方 已锁定」/「对手 准备中…」或「对手 已锁定」，超时带「（超时）」）+「锁定后不可再操作」；底部 72px 状态条「等待对手…」。不渲染 `跳过展示`/`本轮结果`；点击战场/底部/操作区无命中，锁定期间所有备战操作不可用（C-09 侧 `recruit` 等在锁定后返回 `SIDE_LOCKED`/`WRONG_PHASE`，页面不暴露备战命中区）。
- **SCR07-W02 公开结果（SCR-07b）**：与等待帧同一容器位置显示「本轮结果」；按「己方 / 对手」分别列出「新兵入场」（按兵种聚合计数，如 `刀盾兵 ×2 · 弓兵 ×1`）/「召出武将」（同名去重）/「科技选择」（`名称 T阶`，含默认项时仍为该名称+阶），空项显示「无」；附「只展示结果，不回放操作过程与私有兵营。」；底部 88px 状态条含「跳过展示」（88 高命中区）+「展示结束自动进入战斗」。
- **可见性边界**：`buildLockRevealView(snapshot, tables)` 仅消费 `PublicMatchSnapshot`（`phase/round/walls/battlefield/reveal`）与 `reveal` 公开摘要；不调用 `getSideState`/`getSideResourceState`/`getSideTechState`；等待态序列化结果不含 `gold/barracks/techOffer/drawCount/foodUsed/orders` 等私有字段；公开态不展示兵营、金币、科技选项或操作过程；不读写存档、不接网络/平台宿主/支付/广告/云存储。
- **时序（C-09 驱动）**：己方 `lock("player")` 后进入 `lock_wait`（W01）；AI 未锁定时等待；AI 锁定（页面默认为 `aiLockDelayMs=600ms` 的本地占位驱动，可在 C-08 接入后替换为 AI 决策锁定；也支持外部提前 `lock("ai")`）后转入 `reveal`（W02）；`reveal` 持续 `reveal_seconds=2` 后 C-09 自行进入 `battle`，页面仅在 `reveal→battle` 转移发生时触发一次 `onEnterBattle`（`source="auto"`，`at` 为转移时刻）；`跳过展示` 仅记录 `onSkipReveal`/`skipRequested`，不改变 2 秒流程与后续战斗/战果（§5.8「跳过不改变流程」）。
- **AI 对手路径可测**：覆盖 (a) 己方先锁、等待态期间 AI 未锁定 → AI 600ms 后锁定 → 公开 2s → 战斗；(b) AI 先锁（`lock("ai")` 后全局仍 `prep`）→ 己方锁定直接 `reveal`（无等待帧）→ 公开 2s → 战斗；两条路径均验证只触发一次进入战斗事件。
- **退出确认**：返回按钮/系统返回复用 B-09 `openExitConfirm`（SCR-13 `SCR13-E01`），打开时倒计时取 C-09 剩余秒数；取消/继续保留原锁定/公开态且不中止对局；确认后 `abort("quit")` 生成 `outcome="aborted"` / `reason="quit"` / `aborted=true`，触发 `onExitConfirmed` 并 `popPage()` 回宿主页。
- **接入与边界**：本单交付 `src/core/reveal/` 与 `src/view/pages/lock-reveal.ts`（经 `src/view/pages/index.ts` 导出），`src/main.ts` 未改动（B-10 备战页与 B-14 战斗页尚未接入主流程；`onEnterBattle` 事件供宿主后续路由，与 B-08 相同策略，避免在阶段 8 并行子单期间改动主入口）。不实现 AI 决策/行动（C-08）、战斗绘制（B-14）、结算（B-15）或真人联机/断线恢复。

## 变更范围

新增：

- `src/core/reveal/index.ts`：SCR-07 状态/文案/尺寸常量、`resolveLockRevealStateId`、`buildRevealSideView`/`buildRevealSideViews`/`buildLockRevealView`、`RevealTableRows` 名称解析（`units`/`generals` 冻结配置）。
- `src/view/pages/lock-reveal.ts`：`computeLockRevealLayout`/`drawLockReveal`/`hitTestLockReveal`/`createLockRevealPage`/`openLockRevealPage`、事件类型 `LockRevealStateEvent`/`LockRevealBackEvent`/`LockRevealSettingsEvent`/`LockRevealSkipEvent`/`LockRevealEnterBattleEvent`/`LockRevealExitConfirmedEvent`。
- `tests/lock-reveal.test.mjs`（9 项）。
- `scripts/render-b13-evidence.mjs`。
- `evidence/b13/ui/`（2 帧 `SCR-07a-SCR07-W01` / `SCR-07b-SCR07-W02` 的 SVG/PNG/JSON + `render-summary.json`）。
- `evidence/b13/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 `lock-reveal.ts` 与 `core/reveal/index.ts` 导出。
- `package.json`：`test:unit` 追加 `tests/lock-reveal.test.mjs`。
- `README.md`、`src/view/pages/README.md`：追加 B-13 章节。

未修改：`src/main.ts`、`src/app/*`、`src/view/ui/*`、`src/core/match/*`、`src/core/save/*`、`src/platform/*`、`config/*`、`src/assets/*`、其他页面与阶段 8 兄弟子单文件；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/lock-reveal.test.mjs` | 0 | tests 9, pass 9, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 397, pass 397, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,244,479 bytes, package sha256 `10335888afbaa7b089fdff7e6d923aff01fcb97258c830701f62c2c05acdc094`；`game.js` 768.7kb / runtime 788,134 B，低于 800,000 B 代码预算） | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,244,479 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b13-evidence.mjs` | 0 | `{"outDir":"evidence/b13/ui","count":2}` | `evidence/b13/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头截图（本地 SVG→PNG） | 0 | 2 张 PNG 均为 750×1334 | `evidence/b13/ui/*.png` |

## 状态帧与验收用例映射

| 状态 ID / 用例 | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR07-W01` 等待对手 / `UI-AC-16` | `SCR-07a-SCR07-W01.svg/png/json` | 本地通过（真机未验证） | 顶栏 88/返回与置 88 热区/胶囊避让 ≤550；720×960 20×30 六边格 + 敌/己墙带；「已锁定」+「己方 已锁定」+「对手 准备中…」+「锁定后不可再操作」+底部 72px「等待对手…」；无跳过/无本轮结果/无备战命中 |
| `SCR07-W02` 公开结果 | `SCR-07b-SCR07-W02.svg/png/json` | 本地通过（真机未验证） | 同容器位置「本轮结果」；己方/对手三行公开结果（新兵入场/召出武将/科技选择）；隐私说明；底部 88px「跳过展示」88 热区 +「展示结束自动进入战斗」；无等待文案 |
| 锁定后禁操作 / 不显示私有准备 | `tests/lock-reveal.test.mjs` | 本地通过 | 等待/公开帧无可操作备战热区；快照序列化不含私有字段；`buildLockRevealView` 不用 `getSideState` 等私有访问器；`recruit` 在锁定后失败且页面点击不改订单/金币 |
| 公开 2 秒进入战斗 / AI 对手路径 | `tests/lock-reveal.test.mjs` | 本地通过 | 己方先锁：等待态保持至 AI 锁定；3599ms 仍不进入，3600ms 由 C-09 进入 `battle` 并只触发一次 `onEnterBattle(at=3600)`；AI 先锁：直接公开、3200ms 只触发一次；跳过展示不改变流程、不重复触发 |
| 退出确认 | `tests/lock-reveal.test.mjs`（AppShell 集成） | 本地通过 | 返回按钮/系统返回打开 `confirm:SCR13-E01`；取消留在等待态；确认后 `abort("quit")`→`aborted/quit`、`onExitConfirmed` 一次、`popPage()` 回 `SCR-01` |
| 静态边界 | `tests/lock-reveal.test.mjs` | 本地通过 | 页面/核心源码无 `tt.`/`wx.`/`fetch(`/`WebSocket`/`createSaveStore`/`requestPayment`/私有读取调用 |

## 未验证项与剩余风险

- **抖音开发者工具 / 真机画面**：未验证。PNG 为本机 Canvas→SVG→Edge 无头渲染（750×1334），真机字体替代、真实安全区/胶囊、触控命中与系统返回监听由 E-09/T-01 承接。
- **主流程接入**：`src/main.ts` 未接入 B-13 页面（B-10 备战页也尚未接入主入口；页面通过 `onEnterBattle` 事件交宿主）。与 B-08/B-10/B-11/B-14/B-15/C-08/C-10 的端到端联调未验证，阶段 8 收口/T-01 需复核。
- **AI 占位锁定驱动**：页面默认 `aiLockDelayMs=600ms` 仅用于本地打通 `lock_wait→reveal` 与测试，不代表 C-08 AI 决策/行动时机；C-08 接入后应由 AI 控制器自行调用 `lock("ai", now)` 或替换该驱动。
- **跳过展示语义**：按 §5.8「跳过不改变流程」实现为仅记录 `onSkipReveal` 并继续 2 秒公开；未实现「立即切战斗页」的早期路由（C-09 亦无提前结束 `reveal` 接口）。若产品希望跳过立即进入战斗，需先经变更确认调整 C-09/规格。
- **公开内容示例**：本地证据使用第 3 轮真实 C-09 公开摘要，双方 `科技选择` 为默认项结果、新兵/武将为「无」；新兵计数与武将去重由 `tests/lock-reveal.test.mjs` 的合成公开摘要覆盖，未在真机完整对局中联调 B-10 兵营动作产出。
- **视觉对齐**：CSS 线框为 R23 参考；本地绘制复用 `decor/gold`、`ally/blue`、`enemy/red`、`action/primary` 等令牌，未做真机可读性/色觉实测；高对比/大字仅在布局矩阵与偏好主题下自动验证，未人工目检全部组合。
- **提交状态**：本单改动尚未提交/推送；阶段 8 父任务收口时按授权统一处理。

## 回滚方式

删除 `src/core/reveal/`、`src/view/pages/lock-reveal.ts`、`tests/lock-reveal.test.mjs`、`scripts/render-b13-evidence.mjs`、`evidence/b13/`；从 `src/view/pages/index.ts` 移除 `lock-reveal.ts` 与 `core/reveal/index.ts` 导出；从 `package.json` `test:unit` 移除 `tests/lock-reveal.test.mjs`；删除 `README.md` 与 `src/view/pages/README.md` 的 B-13 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **B-14（JYKJ-82）**：消费本页 `onEnterBattle` 事件接入 SCR-08 战斗页（`at` 为 C-09 `reveal→battle` 转移时刻，此时 `getBattleRecord(round)` 可用）。
- **C-08（JYKJ-78）**：提供 AI 锁定/操作时机后替换页面 `aiLockDelayMs` 占位驱动；保持只读公开信息约束。
- **阶段 8 收口 / T-01（JYKJ-86） / E-09（JYKJ-85）**：主流程接入 B-10/B-11/B-13/B-14/B-15，复核 `game.js` 代码预算（当前 runtime 788,134 B / 800,000 B）、真机画面/安全区/触控与前后台联调。
