# B-06 个人信息（OVL-06） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-70（B-06）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `01bc9ac` + 未提交阶段 6 改动（B-06；工作区同时存在 B-01 未提交改动，未修改其文件）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R14/R19，§5.19 / §5.20 / §12.7）、`字战三国_UI状态表_v0.1.csv`（OVL-06 / OVL06-PR01，UI-AC-94）、`sys_design\字战三国_开发文档_设计侧规格_v2.0.md`（§3.10、§8.13–8.14）、`字战三国_数据文档_v2.0.md`、`字战三国_系统设计_v2.0.md`（§1.1）

## 结论

通过（本地验证范围）。按 UI 状态表 OVL-06、UI 规格 §5.19 与系统设计 §3.10 完成个人信息浮层：头像/昵称/等级占位一组、昵称行「改名」入口、战绩（场次/胜场/胜率）、段位（「天梯未开放」仅一次）、解锁进度（武将/武器/盔甲，来自冻结配置总数与本地存档）、玩家 ID、存档版本、底部「协议与隐私：用户协议 · 隐私政策 ›」占位入口、右上 × 与底部次级「关闭」；覆盖已授权/未授权/无存档/改名中/改名成功/改名失败（长度、字符、敏感词、重复、本地保存失败），失败保留原名、提示原因、只写本地 `player_profile.nickname`、不扣资源、不采集额外隐私。`typecheck`、`tests/profile.test.mjs`（10/10）、`npm test`（251/251）、`test:map`、`config:check`、`assets:check`、`build:douyin`、`package:check` 全部通过。

抖音开发者工具/真机上的实际画面、主界面头像入口（B-02）、平台输入法/授权回调接线未验证。

## 变更范围

新增：

- `src/core/profile/index.ts`：只读资料视图 `buildProfileView`（头像/昵称/等级占位/玩家 ID/场次/胜场/胜率/解锁进度/存档版本/协议隐私/身份来源与降级提示）、昵称校验 `validateNickname`（2–12 字符、中文/字母/数字、内置敏感词与可注入词源、重复校验）、本地改名提交 `commitNicknameRename`（仅写 `player_profile.nickname`，失败保留原名）、`createProfileCatalog`（从 `generals`/`equipment` 计算解锁总数）、`DEFAULT_PROFILE_SENSITIVE_WORDS`。
- `src/view/pages/profile.ts`：OVL-06 页面（`createProfilePage` / `openProfilePage`）、布局 `computeProfileLayout` 与改名弹窗 `computeProfileRenameLayout`、Canvas 绘制 `drawProfile` / `drawProfileRename`、命中测试 `hitTestProfile` / `hitTestProfileRename`（× 与「改名/协议隐私/关闭/取消/保存」热区 ≥88，关闭为次级样式）、安全区/大字/高对比/动效偏好适配、返回键（先取消改名再关闭浮层）、可选 `onRequestTextInput` 与 `onOpenAgreement` 回调。
- `tests/profile.test.mjs`（10 项）：资料视图与不伪造字段、授权/未授权/降级/无存档、昵称校验矩阵、改名事务与其他字段不变、改名成功/各失败原因/保存失败/重复/返回处理、布局在 750×1334 + 安全区 + 大字/高对比下不越界与热区 ≥88、AppShell 集成与本地边界静态检查。
- `scripts/render-b06-evidence.mjs`、`evidence/b06/ui/*`（6 个场景 SVG、对应 JSON、`render-summary.json` 与 6 张 750×1334 PNG）。
- `evidence/b06/verification.md`（本记录）。

修改：

- `src/view/pages/index.ts`：导出 B-06 页面与布局/命中/校验入口。
- `package.json`：`test:unit` 加入 `tests/profile.test.mjs`。
- `scripts/build-test-map.mjs`：`UI_STATUS_OVERRIDES` 补充 `UI-AC-94`（B-06 部分覆盖说明），并重新生成 `tests/case-map.csv`。
- `src/view/pages/README.md`：补充 B-06 说明、数据来源、敏感词数据源与待确认项。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/save/*`、`src/platform/*`、`config/*`、`src/main.ts`、`src/view/pages/boot.ts`、`src/core/boot/*`、`tests/boot.test.mjs`、`evidence/b01/*`（B-01 未提交改动保持原样）。不接入网络/服务端/微信/支付/广告/云存档；不新增存档字段或迁移。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/profile.test.mjs` | 0 | tests 10, pass 10, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 251, pass 251, fail 0 | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1554227 bytes, package sha256 `8554939b53af54db6569baccbba221d46e594f359d95f1fc9cb48e51a2e1a901`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1554227 bytes，同一摘要） | `dist/meta/package-report.json` |
| `node scripts/render-b06-evidence.mjs` | 0 | 生成 6 个场景 SVG、6 份状态 JSON 与 `render-summary.json` | `evidence/b06/ui/*.svg`、`*.json` |
| Edge 无头截图（6 个 SVG） | 0 | 6 张 PNG 均为 750×1334：authorized 88323B / unauthorized 89249B / nosave 91066B / rename-editing 62120B / rename-success 95778B / rename-failure-sensitive 72703B | `evidence/b06/ui/*.png` |

说明：`build:douyin` 未包含 B-06 页面代码——`src/main.ts` 尚未接入 B-06 入口（按分工由 B-02 主界面头像/设置入口接入）；B-06 已通过 `typecheck` 与本地单测覆盖。

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b06-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b06\ui\OVL-06-authorized.png" "file:///E:/codexProject/zzdjs/evidence/b06/ui/OVL-06-authorized.svg"
```

## 验收用例映射

| 用例 / UI-AC | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| UI-AC-94 个人信息 | JYKJ-70 | 部分覆盖（本地单测+本地渲染；真机/入口未验证） | `tests/profile.test.mjs`、`evidence/b06/ui/OVL-06-*.png/.json`、`tests/case-map.csv` | OVL-06 各状态与字段完整；B-02 主界面头像入口尚未实现，演示由 `createProfilePage`/`openProfilePage` 驱动 |
| TC-SAVE-02 授权只读取头像昵称 | JYKJ-70（B-06 视图侧） | 本地覆盖（平台真实授权未验证） | `tests/profile.test.mjs`（`authorized platform identity...`） | 授权来源以 C-12 `PlayerIdentity` 注入呈现；未授权/失败回退本地默认并给原因；本单不新增平台调用 |
| TC-SAVE-03 改名只写本地 | JYKJ-70 | 通过（本地单测） | `tests/profile.test.mjs`（`commitNicknameRename...`、`rename flow...`） | 长度/字符/敏感词/重复/本地保存失败均保留原名并提示；其余存档字段与已结算 ID 不变，不扣资源 |
| 已授权 / 未授权 / 无存档状态 | JYKJ-70 | 通过（本地） | `evidence/b06/ui/OVL-06-authorized.png/.json`、`OVL-06-unauthorized.*`、`OVL-06-nosave.*` | 无存档不抛错、显示默认资料并明示「无本地存档，使用默认资料」；改名在无存档时失败保留原名 |
| 改名中 / 改名成功 / 改名失败 | JYKJ-70 | 通过（本地） | `evidence/b06/ui/OVL-06-rename-editing.*`、`OVL-06-rename-success.*`、`OVL-06-rename-failure-sensitive.*` | 成功仅更新 `player_profile.nickname` 并提示；敏感词失败弹窗内联错误 + 原昵称保留 |
| 不采集额外隐私 / 本地边界 | JYKJ-70 | 通过（静态检查+代码边界） | `tests/profile.test.mjs`（最后一项） | 页面与核心不导入抖音宿主/网络/支付；无手机号/定位/通讯录/身份信息读取；不修改存档 schema |
| 布局 / 安全区 / 大字 / 高对比 / 88 热区 | JYKJ-70 | 通过（本地） | `tests/profile.test.mjs`（layout 用例） | 750×1334、安全区 0/0 与 80/68、5 组偏好矩阵下卡片不越界；×、改名、协议隐私、关闭、取消、保存热区 ≥88；关闭为次级样式 |

## 未验证项与剩余风险

- **抖音开发者工具 / 真机画面与返回键**：未验证。截图来自本地 Canvas→SVG→Edge 无头渲染；未在抖音开发者工具或真机观察字体替代、胶囊避让与手势差异。由 B-02 接入入口后配合 E-09 真机验收。
- **B-02 主界面头像入口未实现**：本单交付可复用 OVL-06 页面与 `openProfilePage(app, options)`；B-02（JYKJ-74）需在主界面顶栏头像及设置页「个人信息/隐私」入口接入，并传入 C-12 授权结果（`identity`）或调用 `applyPlatformIdentity`。
- **平台文本输入 / 授权回调接线**：统一 `Platform` 接口当前无文本输入 API，改名草稿通过 `setRenameDraft`、`options.onRequestTextInput` 或页面方法驱动；抖音输入法接入方式待后续平台适配确认。已授权/未授权状态由 `identity` 注入呈现（C-12 提供 `resolvePlayerIdentity`），页面未自动触发授权弹窗，避免未定义的授权时机。
- **敏感词数据源**：U21/D-04 未指定正式合规词库；当前 `DEFAULT_PROFILE_SENSITIVE_WORDS` 为本地内置最小词表占位，正式合规词库确认后通过 `options.sensitiveWords` 注入替换。未验证词库覆盖率与误伤率。
- **等级字段与头像图片**：设计列出「等级」但存档/数据文档无等级字段，当前显示 `—` 占位（不伪造数值）；平台 `avatarUrl` 仅记录/展示状态，画布以昵称首字占位，未做图片加载与失败回退。
- **立绘/美术与正式字体**：沿用 B-00 系统字体与设计令牌占位，未引入正式字体（U5，见 B-00 未验证项）。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b06/ui/*.json` 中 `buildCommit` 记为 `01bc9ac + 未提交阶段 6 改动（B-06）`。工作区另有 B-01 未提交改动，未纳入本单交付。

## 下一责任与衔接

- 当前交付已交回父任务 JYKJ-44 收口；待人类决策人验收后在 JYKJ-70 确认。
- 后续：B-02（JYKJ-74）在主界面头像与设置页入口接入 `openProfilePage` 并传入已授权身份；C-12/E-09 补平台输入法/授权真机接线与验收。
- 回滚方式：删除 `src/core/profile/`、`src/view/pages/profile.ts`、`tests/profile.test.mjs`、`scripts/render-b06-evidence.mjs`、`evidence/b06/`，撤销 `src/view/pages/index.ts`、`package.json`、`scripts/build-test-map.mjs`、`tests/case-map.csv`、`src/view/pages/README.md` 中 B-06 对应改动。
