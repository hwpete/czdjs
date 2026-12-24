# F-04 阵容页/图鉴标题调整与移除全部操作提示弹窗 — 验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-93（F-04，父任务 JYKJ-44 / CZDJS-0008）
- 设计目录：`E:\codexProject\zzdjs_design`

## 变更范围

### 1. 阵容与装配页（SCR-02）
- `src/view/pages/loadout.ts`
  - 标题常量 `LOADOUT_TITLE` 由「阵容与装配」改为「阵容」，顶栏启用居中标题（`centerTitle: true`），标题中心 x = 375。
  - 底部主按钮 `LOADOUT_SAVE_LABEL` 由「保存并返回」改为「保存」。
  - 顶栏不再渲染返回按钮（`hasBack: false`，`titleBar.backRect === null`）；`hitTestLoadout` 不再产生 `back` 命中。
  - `openLoadoutPage` 保存后不再 `popPage`/回调 `onBack("saved")`，保存后停留在本页；全局底栏与系统返回（`handleBack`）仍按页面既有规则处理，未新增未保存退出弹窗。
  - 长按已出战槽位（头像区所在槽位矩形）打开该武将详情，复用既有 `openDetail` 与武将详情弹窗（含武器、盔甲、留空选项）；空槽长按无动作，单击换位/选槽逻辑不变。
  - 顶栏统计由「出战 N」改为「出战 N 位武将」（0/1/多位统一，如「出战 1 位武将」）。
- `src/view/ui/title-bar.ts`
  - `TitleBarLayoutOptions` 新增 `centerTitle?: boolean`；启用时按标题文本宽度计算居中 `titleRect`（中心恒为 `width / 2`），未启用时保持原左右可用区布局；`drawTitleBar` 沿用同一布局。
- 长按详情复用现有 `LoadoutDetailLayout`（武器/盔甲分区 + 留空 + 当前装备状态），未改玩法数值或存档 schema。

### 2. 图鉴页（SCR-03a/03b）
- `src/view/pages/dex.ts`
  - `layoutTitleBar`/`drawTitleBar` 启用 `centerTitle: true`；标题「图鉴」中心 x = 375，`titleRect` 宽 92（x=329..421），不与右侧/胶囊区重叠。
  - 去掉返回按钮（`hasBack: false`，`titleBar.backRect === null`）；标题区点击无返回命中，系统返回仍按页面规则弹出。

### 3. 去掉所有操作提示弹窗/toast/原因浮层
- `src/view/pages/loadout.ts`、`dex.ts`、`profile.ts`、`settings.ts`
  - `openLoadoutPage` / `openDexPage` / `openProfilePage` / `openSettingsPage` 不再调用 `openToast`；对应的 `onNotice` 弹层接线移除。
  - `state.lastNotice` 仍作为静默日志记录保留（不渲染、不弹层、不拦截输入）。
- `src/view/pages/profile.ts`
  - 页面布局不再传入 `notice`（固定 `notice: null`），OVL-06 内不再绘制改名/协议提示条；改名失败仍以编辑态 `renameError` 页内校验展示，取消/相同昵称静默关闭逻辑不变。
- `src/view/pages/prep.ts`
  - 移除备战页 `drawNotice` 的调用；缺金、缺字、粮不足、兵营满、换字失败等提示不再绘制为浮动提示条。交易失败不扣资源/不改状态规则未改，`notice` 继续保留在动作结果/状态与日志中。
- `src/view/pages/tutorial.ts`
  - 移除教学页临时 `notice` 提示条绘制；`state.notice` 保留为静默日志；教学完成层与重看跳过确认层保留。
- `src/view/pages/home.ts`
  - 首页不再生成/绘制/命中原因提示条（`notice` 布局恒为 `null`，`drawNotice` / `hitTestHome` 的 notice 分支不可达），点击「玩家」或「天梯」不再弹出未开放原因条；点击无合法阵容人机仍直接进入阵容页。
  - 移除空白点击先消费 `notice` 的分支，避免静默日志占用输入；`state.notice` 与 `onNotice` 保留供宿主静默日志使用（`src/game/runtime.ts` 继续输出 `home notice=...` 日志）。
- `src/view/pages/gallery.ts` 与 `src/view/ui/toast.ts` 保留（组件库/gallery 演示，不在游戏主流程中调用 `openToast`）。

### 保留的弹窗清单
必须由玩家确认的弹窗（保留）：
- 退出游戏确认（`confirm:quit-game` / SCR-13）
- 离局确认（`exit-game` / SCR-13；战斗/锁定公开页返回）
- 清档确认（`clear-save`）
- 恢复默认设置确认（`restore-defaults`）
- 取消匹配确认（`cancel-match`）
- 图鉴解锁确认（`b03-unlock-confirm`）
- 教学重看跳过确认（SCR-11 重看跳过层）

非操作提示、保留的页面/信息弹窗：
- 个人信息改名编辑弹窗（OVL-06 输入态，非 toast；内联校验提示保留）
- 教学完成返回层、结算新解锁弹窗（奖励结果展示）
- 备战规则说明弹窗、阵法详情（OVL-07）、武将详情（`detail`）、科技详情（OVL-05）、科技只读列表（SCR-05i）
- 页内常驻状态（非弹窗）：阵容缺项条、科技页顶部池状态横幅（空/短）、匹配页匹配状态/失败原因文案、结算加成说明、图鉴提示条

## 自动化测试与渲染证据

新增/更新测试：
- `tests/loadout.test.mjs`
  - 标题居中 x=375、标题「阵容」、统计「出战 1 位武将」、按钮「保存」、无返回按钮。
  - 长按已出战槽位打开武将详情（武器/盔甲分区、留空 + 当前可装备项），空槽长按无动作。
  - `openLoadoutPage` 保存后停留 `SCR-02`、无 `saved` 返回、无 toast overlay，底栏导航与系统返回仍可用。
- `tests/dex.test.mjs`
  - 图鉴标题居中 x=375、`titleRect` 不与胶囊区重叠、绘制文本中心 x=375、`backRect === null`。
  - 标题区点按无命中/不返回；`openDexPage` 标题区点按停留在本页，系统返回仍弹出；解锁确认后无 toast overlay，`lastNotice` 保留静默日志。
- `tests/profile.test.mjs`
  - 页面不再绘制 `lastNotice` 提示条；`openProfilePage` 改名成功无 toast overlay、页面不离开。
- `tests/settings.test.mjs`
  - `openSettingsPage` 占位入口不再产生 toast overlay，仅记录 `lastNotice`；返回关闭正常。
- `tests/home.test.mjs`
  - 玩家未开放/天梯未开放/无合法阵容不再绘制原因条或占用布局；静默日志保留；重复点击与后续模式/底栏操作不被阻塞；无合法阵容仍进入 `SCR-02`。
- `tests/prep.test.mjs`
  - 缺金/缺字/粮不足/兵营满/换字失败等场景不再绘制提示文本，状态帧其他文案与操作拦截保持不变。
- `tests/tutorial.test.mjs`
  - 教学用错字重试只记录 `notice` 静默日志，不绘制提示条。
- 渲染摘要：`evidence/f04/render-summary.json`（由 `node scripts/render-f04-evidence.mjs` 生成，基于当前 `drawLoadout`/`drawDex`/`computeLoadoutDetailLayout` 输出）。

本地验证实际结果：

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `npm.cmd test` | 0 | tests 467 / pass 467 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS：72 files，2,625,462 bytes，package sha256 `0a38e0a0b60f090611608f47731d12d44692cf23391752f64634b69bcfdab0a9` |
| `npm.cmd run package:check` | 0 | PASS：72 files，2,625,462 bytes，sha256 同上 |
| `npm.cmd run assets:check` | 0 | PASS：49 resources，1,368,520 bytes，audio 975,348 bytes |
| `npm.cmd run config:check` | 0 | PASS：config_version 2.0.0，35 artifacts |
| `npm.cmd run test:map` | 0 | PASS：244 rows（113 TC + 131 UI-AC） |

## 未验证项与剩余风险

- **未验证（真机/开发者工具）**：抖音开发者工具与真机画面（标题是否视觉居中、与胶囊/返回/右侧文字不重叠）；真机长按槽位头像打开武将详情的手感与 400ms 阈值；首页/备战/科技/教学连续快速点击无闪烁或无残留浮层；大字体/高对比/横竖屏下的布局。
- **未验证**：`dist/douyin/` 完整端到端人工走查（首启→教学/主界面→匹配→备战→科技→公开→战斗→结算→再来一局）中的新文案与交互；由 E-09 / T-01 在真机与发布前回归覆盖。
- **保留说明**：科技页顶部池状态横幅、匹配页匹配状态/失败原因、结算说明等页内常驻文案仍会显示（非 toast/弹窗，不拦截输入）。如决策人希望这些也改为纯音效反馈，需另行确认。
- **工作区协调**：本次提交仅包含 F-04 文件与 `evidence/f04/`、`scripts/render-f04-evidence.mjs`；未提交工作区中已有的 JYKJ-90（B-19）改动（`README.md`、`src/app/input-dispatcher.ts`、`src/core/battle/index.ts`、`src/game/runtime.ts`、`src/view/pages/battle.ts`、`tests/app-shell.test.mjs`、`tests/battle.test.mjs`、`evidence/b19/`、`log/`、`attachments/`）。
- **回滚方式**：单独 `git revert` 本次 F-04 提交即可恢复提示弹窗与旧阵容标题/保存行为；不涉及配置表、数值、存档 schema 或平台能力变更。

## R25 修订说明（2026-12-24，JYKJ-124 / UX-02 方案 B）

- 本节仅追加说明，不重写 F-04 历史证据。上述「保留的弹窗清单」中「图鉴解锁确认（`b03-unlock-confirm`）」已按 HuangWei 2026-12-24 评审移除：图鉴页点可解锁卡底部「解锁」条带或详情「解锁」现在**直接生效**（无确认弹窗、无 toast），成功以一次性 ≤350ms 高亮 + 页内提示条「X 已解锁，可前往阵容调整 ›」反馈，失败页内反馈且状态不变。
- 现行图鉴页以 `evidence/ux02/`、`tests/dex.test.mjs` 与 UI 规格 §5.4/R25、UI 状态表 SCR-03 D01–D12 为准；旧 `evidence/b03/ui/*` 为 4 列旧版历史。
- 未验证项：真机触控/滚动手感、胶囊与安全区实测、大字/高对比实际观感与色觉检查未验证。

## R27 修订说明（2026-12-24，JYKJ-127 / UX-04 设置页）
- 仅追加说明，不重写历史证据。上述「保留的弹窗清单」中图鉴解锁确认已在 R25 移除；设置页仍仅保留「恢复默认」OVL-04 二次确认，不新增操作提示弹窗/toast。
- 现行设置页以 `evidence/ux04/`（实现渲染 7 场景 + `ux04-render-summary.json` + `verification.md`）、`tests/settings.test.mjs`（19 项）与 UI 规格 §5.11/R27、UI 状态表 SCR-10 ST01–ST10 为准；旧 `evidence/b05/ui/*` 为过期历史（含已移除的延长倒计时/旧版本展示）。
- 状态行、占位「待接入」、版本行 `v0.1.0`、局内「剩 N 秒」与恢复默认末位均为页内/布局改动，不改变 F-04 无操作弹窗口径。