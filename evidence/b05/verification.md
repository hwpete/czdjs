# B-05 设置页（SCR-10） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-69（B-05）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `01bc9ac` + 未提交阶段 6 改动（B-05；工作区同时存在 B-01/B-06/B-11/B-12/C-05 未提交改动，未修改其文件）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§5.11 / §12.6 / §12.7，R12/R19/R21）、`字战三国_UI状态表_v0.1.csv`（SCR-10 / SCR10-ST01–ST06，UI-AC-38/39/61/64/68）、`sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.8、§8.14）、`字战三国_系统设计_v2.0.md`（§3.8/§3.10）、`字战三国_验收用例_v2.0.md`（TC-SAVE-01、TC-4.10-01/02/03）

## 结论

通过（本地验证范围）。按 SCR-10 与系统设计 §3.8 完成设置页：分组列表（声音：背景音乐/音效；反馈：震动；画面：标准/简化动效分段；可读性：大字牌/高对比；帮助与提示：U17 非控件说明 + 联系客服/用户协议·隐私政策整行 88px 入口；其他：恢复默认/版本/意见反馈/个人信息·隐私），默认值符合设计（音乐/音效/震动开，简化动效/大字/高对比关），开关与分段即时生效、跨局持久化到本地存档 `settings`，大字/高对比/简化动效即时重建主题并通知调用方，恢复默认复用 B-09 二次确认且只重置 6 项偏好、不伤养成/碎片/战绩/`help_seen`/`feedback`/`version`，局内打开不暂停倒计时（`countdownPaused=false`），保存/音频/振动/入口异常记录降级且保留原设置，U17 延长倒计时 +5s 未实现且不作为可操作控件。

`typecheck`、`tests/settings.test.mjs`（11/11）、`npm test`（312/312）、`test:unit`（288/288）、`test:map`（244 行）、`config:check`、`assets:check`、`build:douyin`、`package:check` 全部通过；6 个本地状态帧 SVG/JSON 与 6 张 750×1334 PNG 已生成。

抖音开发者工具/真机上的实际画面、主界面/局内设置入口接线、平台真实音频/振动/客服回调/协议正文未验证。

## 变更范围

新增：

- `src/core/settings/index.ts`：`SETTINGS_GROUPS`（6 组 12 行）、`SETTINGS_ROW_ORDER`、`SETTINGS_STATE_IDS`、默认偏好 `DEFAULT_SETTINGS_PREFERENCES`、U17 与音频切后台脚注常量、偏好读写/比较/纯函数更新、`commitPreferenceChange`、`commitRestoreDefaultPreferences`（失败返回降级记录）。
- `src/view/pages/settings.ts`：`computeSettingsLayout` / `drawSettings` / `hitTestSettings`、`createSettingsPage` / `openSettingsPage`；88 高行、分段热区 ≥88、拖拽滚动/边界收敛/滚动条/拖后防误触、安全区与主题即时重排、内置 B-09 `restore-defaults` 确认框、占位通知、降级记录、`countdownPaused=false`。
- `tests/settings.test.mjs`（11 项）：定义与 U17 非控件；偏好提交与恢复默认不动养成；即时持久化/音频振动同步/跨会话恢复；恢复默认二次确认；局内不暂停倒计时；保存/音频/振动/入口降级；占位入口；布局矩阵与滚动可达/热区；拖拽滚动与文案渲染；AppShell 集成；本地边界静态检查。
- `scripts/render-b05-evidence.mjs`、`evidence/b05/ui/*`（6 场景 SVG、JSON、`render-summary.json`、6 张 750×1334 PNG）。
- `evidence/b05/verification.md`（本记录）。

修改：

- `src/view/pages/index.ts`：导出 B-05 页面、布局、命中与常量/类型。
- `package.json`：`test:unit` 加入 `tests/settings.test.mjs`。
- `scripts/build-test-map.mjs`：`UI_STATUS_OVERRIDES` 补充 `UI-AC-38/39` 部分覆盖说明并更新 `UI-AC-68` 备注（B-05 不提供 +5s 开关），重新生成 `tests/case-map.csv`。
- `src/view/pages/README.md`：补充 B-05 模块、口径、使用示例与验证命令。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/save/*`、`src/core/profile/*`、`src/platform/*`、`config/*`、`src/main.ts` 及其他阶段 6 工单文件。不新增存档字段或迁移，不接入网络/服务端/微信/支付/广告/云存档。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/settings.test.mjs` | 0 | tests 11, pass 11, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 312, pass 312, fail 0 | 终端输出 |
| `npm.cmd run test:unit` | 0 | tests 288, pass 288, fail 0 | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1554227 bytes） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1554227 bytes, sha256 `8554939b53af54db6569baccbba221d46e594f359d95f1fc9cb48e51a2e1a901`） | `dist/meta/package-report.json` |
| `node scripts/render-b05-evidence.mjs` | 0 | 生成 6 个场景 SVG、6 份状态 JSON 与 `render-summary.json` | `evidence/b05/ui/*.svg`、`*.json` |
| Edge 无头截图（6 个 SVG） | 0 | 6 张 PNG 均为 750×1334 | `evidence/b05/ui/*.png` |

说明：`build:douyin` 未包含 B-05 页面代码——`src/main.ts` 仍挂载阶段 5 临时确认预览，B-05 由 B-02 主界面设置入口与 C-09 局内设置入口通过 `openSettingsPage(app, options)` 接入；本单通过 `typecheck` 与本地单测覆盖。

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b05-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b05\ui\SCR-10-lobby-default.png" "file:///E:/codexProject/zzdjs/evidence/b05/ui/SCR-10-lobby-default.svg"
```

## 验收用例映射

| 用例 / UI-AC | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| UI-AC-38 设置立即生效、跨局保留 | JYKJ-69 | 部分覆盖（本地单测+状态帧；入口/真机未验证） | `tests/settings.test.mjs`、`evidence/b05/ui/SCR-10-*.png/.json`、`tests/case-map.csv` | 偏好写入本地存档并跨会话回读；大字/高对比/简化动效立即重建主题；B-02/C-09 入口与 E-09 真机待承接 |
| UI-AC-39 设置不暂停倒计时 | JYKJ-69 | 部分覆盖（本地单测；真实回合计时/真机未验证） | `tests/settings.test.mjs`（in-game 用例） | 状态 `SCR10-ST02`、`countdownPaused=false`，调用方倒计时在设置打开期间继续递减；C-09 状态机计时联调待承接 |
| UI-AC-61 高对比/可读性不单靠颜色 | JYKJ-69（B-05 接入） | 部分覆盖（本地单测+状态帧） | `tests/settings.test.mjs`、`evidence/b05/ui/SCR-10-lobby-toggled-accessible.*` | 高对比色板与开关文字「开/关」、选中分段描边+文字共同表达；B-00 组件对比度验证见 `evidence/b00` |
| UI-AC-64 减少动效（无补间/粒子/脉冲） | JYKJ-69（B-05 接入） | 部分覆盖（本地单测） | `tests/settings.test.mjs` | 「简化」分段即时令 `theme.motion.pulse=false` 且动效时长归零；不改变战斗结果/速度 |
| UI-AC-68 延长倒计时 +5s | JYKJ-69 | 阻塞（待确认，不实现） | `tests/settings.test.mjs`、`evidence/b05/ui/SCR-10-help-entry-rows.*` | U17 未拍板；仅以非交互说明展示「延长倒计时 +5s 规则变更待拍板（U17），当前默认关、不生效，设置页不提供开关」，不提供开关、不改 15s |
| SCR10-ST04 无障碍默认 | JYKJ-69 | 通过（本地） | `tests/settings.test.mjs`、`evidence/b05/ui/SCR-10-lobby-default.*` | 首次与恢复默认均大字/高对比/简化动效关，未静默强制开启 |
| SCR10-ST05 联系客服/协议隐私 | JYKJ-69 | 部分覆盖（本地单测+状态帧；真实入口未验证） | `evidence/b05/ui/SCR-10-help-entry-rows.*` | 整行 88px 列表项与箭头；默认占位提示，支持回调；真实 IM/协议正文待接入 |
| SCR10-ST06 音频切后台策略 | JYKJ-69（文案与开关侧） | 部分覆盖（本地文案/状态；A-02 行为与真机未验证） | `evidence/b05/ui/SCR-10-scrolled-bottom.*`、`tests/settings.test.mjs` | 页脚展示明确口径；实际 onHide 暂停/onShow 恢复由 A-02 `createAudioService` 承接并已有本地测试，真机静音键/IOS 未验证 |
| TC-SAVE-01 默认设置 | JYKJ-69（设置侧） | 通过（本地单测） | `tests/settings.test.mjs` | 默认保存读回 `music/sfx/vibration=true`、`reduced_effects/large_text/high_contrast=false` |
| 恢复默认只重置偏好 | JYKJ-69 | 通过（本地单测） | `tests/settings.test.mjs`（restore defaults 用例） | 确认后碎片/解锁/阵容/装备/战绩/教学/首胜/`help_seen`/`feedback`/`version` 均不变；取消/遮罩/返回不改设置 |
| 失败降级记录 | JYKJ-69 | 通过（本地单测） | `tests/settings.test.mjs`（failure/degradation 用例） | 保存失败保留原值并提示失败、记录 storage 降级；音频/振动/入口异常记录对应能力降级；无存档时内存可用并记录 storage 降级 |
| 布局 / 安全区 / 大字 / 高对比 / 88 热区 / 滚动 | JYKJ-69 | 通过（本地） | `tests/settings.test.mjs`（layout/scroll 用例） | 750×1334、安全区 0/0 与 80/68、5 组偏好×2 组值下不越界；行高 88、分段热区 ≥88；拖拽滚动、边界收敛、拖后防误触；所有行可滚动到达并命中 |

## 未验证项与剩余风险

- **抖音开发者工具 / 真机画面与滚动、返回键**：未验证。截图来自本地 Canvas→SVG→Edge 无头渲染；字体替代、胶囊避让、真机滚动条/焦点与手势差异未测，由 E-09 承接。
- **主界面/局内设置入口未接线**：本单交付可复用 SCR-10 页面与 `openSettingsPage(app, options)`；B-02（JYKJ-74）需在主界面顶栏设置入口接入，C-09（JYKJ-76）需在回合计时中打开 `context:"in_game"` 且保持倒计时继续，并由 B-09/C-09 传入 `remainingSeconds` 只读读数（当前页面不显示倒计时，只保证不暂停）。
- **真实音频/振动执行**：页面只调用 `audioService.setSettings` / `vibrationService.setEnabled`；A-02 本地测试已覆盖开关与降级，抖音真机 `tt.createInnerAudioContext`/`tt.vibrateShort` 的行为与 iOS 静音键未验证（由 E-09 承接）。
- **客服、协议正文与反馈平台入口**：联系客服（抖音 IM）、用户协议/隐私政策正文、意见反馈提交与个人信息页跳转均为占位回调，默认仅提示「待接入」；需要 B-02/平台能力与法务正文确认后接线，未伪造任何链接、正文或提交流程。
- **U17 延长倒计时 +5s**：保持阻塞（待确认），未实现 +5s 规则、未在设置中提供开关；如后续拍板启用，需由 C-09 计时与游戏设计师/决策人确认后单独立项。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b05/ui/*.json` 中 `buildCommit` 记为 `01bc9ac + 未提交阶段 6 改动（B-05）`。工作区另有 B-01/B-06/B-11/B-12/C-05 未提交改动，未纳入本单交付。
- **1366 以上长列表性能**：当前为一次性布局 + 可视项过滤绘制，未针对极长列表做虚拟化分页；首版 12 行无压力。

## 下一责任与衔接

- 当前交付已交回父任务 JYKJ-44 收口；待人类决策人验收后在 JYKJ-69 确认。
- 后续：B-02（JYKJ-74）主界面设置入口、C-09（JYKJ-76）局内设置入口与计时联动、C-12 客服/协议真实入口、E-09 真机性能与触控验收。
- 回滚方式：删除 `src/core/settings/`、`src/view/pages/settings.ts`、`tests/settings.test.mjs`、`scripts/render-b05-evidence.mjs`、`evidence/b05/`，撤销 `src/view/pages/index.ts`、`package.json`、`scripts/build-test-map.mjs`、`tests/case-map.csv`、`src/view/pages/README.md` 中 B-05 对应改动。
