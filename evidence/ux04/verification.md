# UX-04 设置页 v0.2 编码落地验证记录（SCR-10）

- 任务：JYKJ-127 / F-18（父任务 JYKJ-44 / CZDJS-0008；设计来源 JYKJ-126 / UX-04）
- 日期：2026-12-24
- 依据：HuangWei 批复（`1A；2不新增；3采用；4保留；5接受；6显示客户端包版本；7不做；8不改；9做`）、`evidence/ux04/settings-ux-spec-v0.2-approved.md`
- 基线：HEAD `bb51f2d`；本单改动前 `src/view/pages/settings.ts`、`src/core/settings/index.ts` 无未提交改动；工作区存在并行任务未提交改动，本单未回退/覆盖他人改动。

## 1. 改动文件

- `src/core/settings/index.ts`：`SETTINGS_GROUPS`「其他」组顺序改为 `version`、`feedback`、`profile`、`restore_defaults`；新增状态行文案常量（默认/占位三行/保存失败/降级/恢复成功失败/「待接入」）；保留原 `SETTINGS_*_PENDING_NOTICE` 常量、6 个偏好键/默认值与 `commitPreferenceChange` / `commitRestoreDefaultPreferences`，不改存档 schema。
- `src/view/pages/settings.ts`：
  - `computeSettingsLayout`：`centerTitle: true`（标题中心 x=375）；固定状态行（`statusHeight = max(56, round(caption × lineHeight) + 24)`，默认 56 / 大字 71；`y = titleBar.totalHeight`；`viewportTop = titleBar.totalHeight + statusHeight`；左侧文案 + 局内右侧 `剩 N 秒`，N=`max(0, ceil(remainingSeconds))`，N≤5 `sem/danger` 粗体，N>5 `text/secondary` 常规；左侧可用宽度扣除倒计时）；组间 12px；组头 `max(44, round(caption × lineHeight) + 12)`；占位行 trailing「待接入」无 `›`；`restore_defaults` 末位 `sem/danger` 粗体无 trailing；版本行来自 `clientVersion`（`v<version>` 或 `—`）；`SettingsLayout` 暴露 `statusLine`（rect/text/tone/countdown）。
  - `drawSettings`：绘制状态行与底部 1px `line/list`、占位 trailing、恢复默认危险色；标题栏传 `centerTitle: true`；保持每帧 `bg/base` 填满、内容裁剪、底部安全区填底；无新增弹窗/toast。
  - `createSettingsPage`：`statusFeedback` 优先级（操作反馈 > 降级常驻 > 默认）；占位点击仅更新状态行；保存失败/恢复成功失败写入状态行并保留 `notify`/`lastNotice`/`degradeRecords`；`context="in_game"` 每帧 `buildLayout` 读取 `remainingSeconds`，`countdownPaused=false`；`clientVersion` 入参；不读存档 `settings.version`。
- `src/view/pages/index.ts`：导出新增常量/类型/`resolveClientVersionLabel`。
- `src/app/version.ts` + `esbuild.config.mjs`：构建期读取 `package.json.version` 注入 `__APP_VERSION__`，`APP_VERSION` 未注入时为 `null`（显示 `—`）。
- `src/view/pages/home.ts` / `src/game/runtime.ts`：仅最小接线，`openSettings` / `openInGameSettings` 传 `clientVersion: APP_VERSION`。
- `tests/settings.test.mjs`：由 12 项扩至 19 项，覆盖行顺序/标题居中/状态行各态/版本来源/局内倒计时/大字几何/占位反馈/恢复默认/本地边界。
- `scripts/render-ux04-evidence.mjs` + `evidence/ux04/impl-*.svg|png|state.json` + `ux04-render-summary.json`：实现后本地渲染 7 场景。
- 文档同步：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md` §5.11、§12 UI-AC-38/39、§15 R27；`E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv` SCR10-ST01–ST10；`src/view/pages/README.md`；`evidence/f04/verification.md` R27 说明；`scripts/build-test-map.mjs` + `tests/case-map.csv` 注记更新（该两文件含并行任务未提交改动，未纳入本单提交）。

## 2. 本地渲染证据（`evidence/ux04/`）

生成：`node scripts/render-ux04-evidence.mjs`（SVG + state JSON + summary），PNG 由 Microsoft Edge Headless 逐张转出（750×1334，逻辑安全区胶囊 safeTop=174 / bottomSafe=32）。

| 文件 | 场景 | 校验点 |
|---|---|---|
| `impl-lobby-default.png/.svg` | 大厅默认 | 标题居中 x=375；状态行 y=262 h=56「设置即时生效，自动保存」；视区 318–1302 高 984；内容高 1496 / maxScroll 512；占位「待接入」 |
| `impl-scrolled-bottom.png/.svg` | 滚动到底（offset 512） | 「其他」组版本 `v0.1.0`、意见反馈「待接入」、个人信息 / 隐私 `›`、恢复默认末位危险色粗体无 `›`、音频脚注完整可见；无 `v2.0`/指南/清档 |
| `impl-ingame-countdown.png/.svg` | 局内打开 | 左侧默认文案 + 右侧「剩 12 秒」；`countdownPaused=false` |
| `impl-placeholder-feedback.png/.svg` | 点按联系客服占位 | 状态行「联系客服待接入」警告色粗体；无弹窗/toast/跳转 |
| `impl-degraded.png/.svg` | 无存档降级 | 状态行常驻「本地存档不可用，设置仅本次运行内生效」；不显示自动保存 |
| `impl-large-contrast.png/.svg` | 大字 1.25× + 高对比 + 简化动效 | 状态行 h=71 / 视区 333–1302 高 969；组头 59；内容高 1614 / maxScroll 645；无重叠可滚动 |
| `impl-restore-confirm.png/.svg` | 恢复默认确认 | OVL-04「恢复默认设置？」显示，恢复默认行在末位 |

`ux04-render-summary.json` 记录每场景几何与 `titleCenterX=375`、状态行位置校验；`impl-*.state.json` 记录状态行文案/语气、倒计时、版本、行顺序/颜色/字重。

## 3. 命令与实际结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/settings.test.mjs` | 0 | tests 19 / pass 19 / fail 0 |
| `npm.cmd test` | 0 | tests 549 / pass 549 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2,667,183 bytes，sha256 `8d13dc9a28dfc135ee9da09f474f493ea478eb5d329131f3245a99c2efb295c9`） |
| `npm.cmd run package:check` | 0 | PASS（72 files，2,667,183 bytes，同 sha256） |
| `node scripts/render-ux04-evidence.mjs` | 0 | 7 场景 SVG + state JSON + summary，全部 expected/forbidden 文本与几何断言通过 |
| 校验构建产物版本注入 | 0 | `dist/douyin/game.js` 含 `__APP_VERSION__` → `"0.1.0"` 注入（版本行显示 `v0.1.0`） |
| `node scripts/build-test-map.mjs --check` | 0 | PASS（249 rows: 116 TC + 133 UI-AC） |

## 4. 验收对照

1. 标题居中 x=375、顶部胶囊避让、底部安全区正确、视区固定裁剪且滚动不闪背景：由 `tests/settings.test.mjs`（批准几何 750×1334 + 动态高度/大字 + 滚动稳定）与 `impl-lobby-default`/`impl-scrolled-bottom` 覆盖。
2. 状态行默认/占位/保存失败/降级/恢复成功失败文案与颜色、占位无跳转/弹窗/toast、局内「剩 N 秒」每帧更新且 N≤5 危险色、不暂停不重置：由 `UX-04 status line...` / `UX-04 in-game...` / `UX-04 in-game countdown continues...` 单测与 5 张渲染场景覆盖。
3. 恢复默认保留 OVL-04 确认、仅重置 6 项偏好、取消/遮罩/返回不改设置、末位危险色无 `›`：由现有恢复默认测试 + 新增状态行测试 + `impl-restore-confirm` 覆盖。
4. 帮助与提示无指南入口、个人信息 / 隐私保留原名并打开 OVL-06、版本 `v0.1.0` 来自 `clientVersion` 且不读存档/不显示 `config_version`、无清档入口：由 `UX-04 version row...`、布局断言与渲染证据覆盖。
5. 6 个偏好即时生效/持久化/跨会话；大字/高对比/减少动效下不重叠可滚动；热区 ≥88：由原持久化/矩阵测试 + `UX-04 large text...` 覆盖。
6. 无新增操作提示弹窗/toast、无自动播放、本地边界（无网络/支付/宿主原始调用）、存档 schema 不变：由原有本地边界静态检查与 `git diff` 范围确认。
7. 门禁全部通过（见 §3）；渲染证据与规格/CSV/README 同步。

## 5. 未验证项与剩余风险

- **未验证（真机/抖音开发者工具）**：真机胶囊坐标与底部圆角、真实安全区/字体渲染、触控热区手感、大字/高对比实际观感与色觉、局内「剩 N 秒」读数节奏与 60fps、后台切换后设置页表现。本地渲染不能替代抖音开发者工具/真机。
- **并行未提交改动**：`src/view/pages/home.ts`、`src/game/runtime.ts`、`src/view/pages/README.md` 工作区同时有并行任务改动；本单仅选择性暂存 `clientVersion` 接线与 README 设置页章节，不回退/不覆盖他人改动。`scripts/build-test-map.mjs`、`tests/case-map.csv` 的注记更新与并行改动同文件，未纳入本单提交。
- **旧证据**：`evidence/b05/ui/*` 与 `scripts/render-b05-evidence.mjs` 为旧版（含已移除的延长倒计时说明、旧版本展示），已过期，不作为新版依据。
- **回滚**：回退本单提交（`git revert <commit>`）即可恢复设置页旧布局/旧状态行；不涉及配置数值、偏好默认值、存档 schema 或平台能力变更。
