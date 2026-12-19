# JYKJ-63 C-12 抖音平台能力接入与合规组件占位 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师
- 工单：JYKJ-63（C-12），父任务 JYKJ-44「CZDJS-0008 拆字定江山编码」
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 构建 commit `a7bdc0b` + 阶段 5 未提交工作区
- 设计基线：`E:\codexProject\zzdjs_design`（系统设计 v2.0.1 §8.9、开发规格 v2.0.1 §3.12、UI 规格 v0.1 R24 §5.21、UI 状态表 SCR18-P01、验收用例 v2.0.1 `TC-UI-07` / `TC-SAVE-02`、技术选型报告 v2.0 §9）
- 依赖：E-04、E-08、A-02（均已完成）

## 结论

本地通过：按统一 `Platform` 接口补齐头像昵称授权、本地存储失败降级说明、音频/振动/生命周期既有接入、返回键（PC `onKeyDown` Escape）与 SCR-18 实名/防沉迷平台托管占位；完成本地替身成功/失败/无权限/取消注入测试、降级路径记录与 `tt.*` 仅存在于平台适配层的静态检查。**抖音开发者工具/真机上的平台能力与真实实名结果未验证**；标准适龄图标与平台规则/接入参数待发行合规提供。

## 变更范围

新增：

- `src/core/platform-capabilities.ts`：`createPlatformCapabilities` 统一封装头像昵称授权回退、实名状态查询/拉起、返回键绑定、存储写入降级文案与 `PlatformDegradeRecord` 记录。
- `src/core/compliance/age-rating.ts`、`scr18.ts`、`index.ts`：适龄提示占位解析（默认 `pending_issuer`、`level=null`、`iconAsset=null`、不写死 8+）与 SCR-18 口径常量/降级文案。
- `src/view/pages/compliance.ts`：SCR-18 `SCR18-P01` 平台托管占位页（标题栏返回、占位卡、固定说明「调用平台组件，本稿略」、不自绘身份表单/不采集证件/不写死时段声明、调用/重试/返回按钮、失败降级说明、仅平台成功才显示已通过）。
- `tests/platform-c12.test.mjs`：8 项测试。
- `scripts/render-c12-evidence.mjs`：本地 Canvas→SVG 证据渲染脚本。
- `evidence/c12/ui/SCR-18-SCR18-P01.{svg,png,json}`、`SCR-18-degraded.{svg,png,json}`、`SCR-18-certified.{svg,png,json}`、`render-summary.json`。
- `evidence/c12/verification.md`（本文件）。

修改：

- `src/platform/types.ts`：新增 `PlatformUserProfile`、`PlatformProfileApi`、`PlatformRealNameStatus`、`PlatformComplianceApi`，`PlatformLifecycleApi.onBack`，`Platform.profile` / `Platform.compliance`。
- `src/platform/douyin/runtime.ts`：新增 `login`、`getUserInfo`、`authenticateRealName`、`onKeyDown`/`offKeyDown` 候选宿主类型。
- `src/platform/douyin/index.ts`：接入 `tt.getUserInfo`（仅输出 `nickName`/`avatarUrl`）、`tt.getUserInfo({ withRealNameAuthenticationInfo: true })`、`tt.authenticateRealName`、PC `tt.onKeyDown` Escape；`tt.login` 仅作平台前置且丢弃 `code`；错误码映射与 `reject` 权限分类。
- `src/platform/local/fake.ts`：新增 `profile`/`compliance` 能力、`lifecycle.onBack`、`emitBack()`、注入方法与默认值（合规默认 `unavailable`，不伪造通过）。
- `src/view/pages/index.ts`：导出 SCR-18 页面接口。
- `package.json`：`test:integration` 纳入 `tests/platform-c12.test.mjs`。
- `README.md`：补充 C-12 说明与未验证项。

未修改：`src/main.ts`、`src/core/save/*`、`src/assets/*`（复用 A-02 音频/振动降级）、`src/platform/douyin/resources.ts`、`config/*`、其他子工单页面/核心文件。改动未提交 Git，由父任务 JYKJ-44 收口时统一处理。

## 官方依据核对（2026-12-19）

| 能力 | 官方接口/页面 | 核对结论 | 官方出处 |
|---|---|---|---|
| 头像昵称授权 | `tt.getUserInfo`（异步，依赖 `tt.login`，用户授权 `scope.userInfo`；返回 `userInfo.avatarUrl` / `userInfo.nickName`；错误码 10301/10601/10603/10103 等） | 仅读取 `nickName`/`avatarUrl`，忽略 gender/city/province/country/language 等字段；登录 code 不保存/不传输 | 抖音开放平台小游戏 JS API：`tt.getUserInfo`、`用户授权` 文档 |
| 实名状态查询 | `tt.getUserInfo` 选项 `withRealNameAuthenticationInfo`，成功回调返回 `realNameAuthenticationStatus`（`certified` / `uncertified`） | 仅当宿主返回 `certified` 才视为已认证；字段缺失返回 `failed` 并降级 | 抖音开放平台小游戏 JS API：`tt.getUserInfo` 文档 |
| 实名认证组件 | `tt.authenticateRealName`（基础库 1.80.0+，异步，需用户点击触发；错误码 21100/21101/21102/21103/21000/10103/21120 等） | `success` → 通过；21103 `user already verified` → 通过；21101 `user reject` → `no_permission`；21102 `no user tap action` → `cancelled`；21000 `no platform support` → `unavailable`；其余按取消/超时/不可用/失败分类 | 抖音开放平台小游戏 JS API：`tt.authenticateRealName` 文档 |
| 返回键/键盘 | `tt.onKeyDown` / `tt.offKeyDown`（基础库 3.54.0+，仅 PC 平台） | PC 映射 `Escape` 为返回；移动端无专用返回键监听 API，保留 `app.back()` 与根页返回 `false`，`onBack()` 返回 `unavailable` 并记录降级 | 抖音开放平台小游戏 JS API：`tt.onKeyDown` / `tt.offKeyDown` 文档 |
| 实时结果与 AppID 权限 | `tt.getUserInfo` / `tt.authenticateRealName` 依赖登录状态与平台资格 | 当前 AppID `ttaa97dc2a34e6bc3f02` 的实际可用性、基础库版本与真实认证结果未在真机核实 → `未验证（平台环境）` | 同上；技术选型报告 §9 要求真机复核 |

## 命令与结果

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/platform-c12.test.mjs` | 0 | tests 8, pass 8, fail 0 | 终端输出 |
| `npm.cmd run test:integration` | 0 | tests 24, pass 24, fail 0（含 `tt.*` 边界检查：仅 `src/platform/douyin/` 命中） | 终端输出 |
| `npm.cmd test` | 0 | tests 170, pass 170, fail 0 | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1,368,520 bytes, audio 975,348 bytes） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1,545,737 bytes, package sha256 `f6eb7549ff8d9380abe64d658db8c5d95f9c2d4e11c22886c8051c00694bcbc2`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1,545,737 bytes） | `dist/meta/package-report.json` |
| `node scripts/render-c12-evidence.mjs` | 0 | 生成 3 个状态 SVG/JSON；Edge `--headless=new` 渲染 PNG（750×1334） | `evidence/c12/ui/` |

说明：`build:douyin`/`package:check` 的 72 files / 1,545,737 bytes 包含阶段 5 其他子工单未提交改动（工作区并发进行），不与阶段 4 收口时的 72 files / 1,569,109 bytes 直接比较；C-12 未新增运行资源。

## 验收用例映射

| 用例 / UI-AC | 工单 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| 平台能力统一接口接入头像昵称授权 | JYKJ-63 | 通过（本地模拟宿主） | `tests/platform-c12.test.mjs`：仅输出 `nickName`/`avatarUrl`、丢弃 code/openId 等额外字段；成功/取消/拒绝/缺 API/空值 | 真机 `tt.getUserInfo` 与授权弹窗 `未验证（平台环境）` |
| 本地存储失败降级文案 | JYKJ-63 | 通过（本地替身注入） | `src/core/platform-capabilities.ts`、`tests/platform-c12.test.mjs`：quota →「存储空间不足，请清理后重试」；其他 →「进度暂不可保存，请重试」 | 真实存储配额/写满 `未验证（平台环境）`；E-08 既有读写与 A/B 槽回归通过 |
| 音频/振动/生命周期能力 | JYKJ-63 | 通过（复用 A-02 已验收实现） | `src/assets/audio.ts`、`src/assets/vibration.ts`、`src/platform/douyin/index.ts`；`npm test` 含 `resources.test.mjs` 通过 | 真机音频/振动/前后台 `未验证（平台环境）`，由 E-09 承接 |
| 返回键 | JYKJ-63 | 通过（PC `onKeyDown` 模拟宿主）+ 降级记录 | `tests/platform-c12.test.mjs`：Escape 触发/其他键忽略/释放；无 `onKeyDown` → `unavailable` 并记录 `back` 降级 | 移动端系统返回键无专用 API，沿用 `app.back()`/根页 `false`；真机返回行为 `未验证` |
| `TC-SAVE-02` 可选授权 | JYKJ-63（平台部分） | 通过（本地替身） | `createPlatformCapabilities().resolvePlayerIdentity`：失败/取消/无权限回退本地默认昵称/头像并记录降级；不修改玩法与存档 | 完整个人信息展示与改名由 B-06 承接；真机授权 `未验证`
| `TC-UI-07` 实名/防沉迷占位 | JYKJ-63 | 通过（本地替身 + 本地渲染） | `tests/platform-c12.test.mjs` 8 项；`evidence/c12/ui/SCR-18-SCR18-P01.*`、`SCR-18-degraded.*`、`SCR-18-certified.*` | 仅验证占位/调用/拒绝/取消/不可用/失败降级与「不伪造通过」；真实实名/防沉迷平台结果与未成年人时段/宵禁 `未验证（平台环境）`
| `UI-AC-130` 平台托管组件占位卡完整 | JYKJ-63 | 通过（本地渲染） | `evidence/c12/ui/SCR-18-SCR18-P01.png` / `.json` | 标题/说明「调用平台组件，本稿略」/返回齐全；无身份证/真实姓名/手机号输入、无 20:00/21:00 写死时段；非抖音开发者工具/真机截图
| 标准适龄图标/平台规则接入 | JYKJ-63 | 有条件：占位元数据通过，实际图标待提供 | `src/core/compliance/age-rating.ts`、`tests/platform-c12.test.mjs`：默认 `pending_issuer`、`level=null`、`iconAsset=null`；未提供不自创图标 | 标准 CADPA 图标、最终适龄等级与文案、抖音实名/防沉迷平台规则与接入参数由发行/合规（HuangWei 暂代）提供 → `待确认`
| `tt.*` 仅存在于平台适配层 | JYKJ-63 | 通过 | `tests/platform-boundary.test.mjs` + `tests/platform-c12.test.mjs` 静态断言 | 全部 `src/**/*.ts` 扫描通过 |

## 注入测试覆盖

- 头像昵称：成功（含额外字段剥离、日志/结果不含 code 与 openId）、取消（login cancel）、拒绝（auth deny → `no_permission`）、宿主方法缺失（`unavailable`）、空 `nickName`/`avatarUrl`（`failed`）、无全局宿主（`unavailable`）。
- 实名认证：`certified` / `uncertified` 状态查询、状态字段缺失（`failed`）、`authenticateRealName` 成功、21103 已认证（成功）、21101 拒绝（`no_permission`）、21102 无点击（`cancelled`）、21000 不支持（`unavailable`）、10103 网络不可用（`unavailable`）、21120 内部错误（`failed`）、cancel 文案（`cancelled`）、缺 API（`unavailable`）、login 取消不调用认证。
- 返回键：PC Escape 触发、非 Escape 忽略、dispose 释放、`onKeyDown` 缺失 `unavailable`；本地替身 `emitBack` 与注入 `no_permission`。
- 服务降级：profile 五种失败码均回退本地默认并写 `PlatformDegradeRecord`、`onDegrade` 回调、存储 quota/通用失败文案、compliance/back 降级记录、成功后不再新增降级记录。
- SCR-18 页面：占位/检查中/已通过/降级四态布局与安全区/大字/高对比；无身份表单与写死时段；默认本地替身 `unavailable` 降级、显式成功认证、拒绝/取消/状态查询/初始已认证；AppShell 返回与按钮重试；与 `platform/douyin`、`tt.*` 解耦。

## 未验证项与剩余风险

- **抖音开发者工具/真机未运行**：`tt.getUserInfo`、`tt.authenticateRealName`、`tt.onKeyDown` 在目标 AppID `ttaa97dc2a34e6bc3f02` 与目标基础库的实际可用性、授权弹窗、用户拒绝/取消回调、真实实名/防沉迷返回与未成年人时段/宵禁规则均为 `未验证（平台环境）`；本轮仅用模拟宿主 + 本地替身验证适配与降级路径。由 E-09 真机验收补证据。
- **平台真实实名/防沉迷通过结果**：`未验证（平台环境）`；客户端不接收也不存储身份证件信息，真实结果以抖音平台组件为准；不得以本地替身成功冒充真机通过。
- **`tt.login` 前置**：适配层按官方文档在 `getUserInfo`/`authenticateRealName` 前调用 `tt.login` 并丢弃返回 `code`；本地无服务端账号体系。若目标宿主要求先登录或登录被拒，会返回对应失败并降级；真机表现 `未验证（平台环境）`。
- **移动端返回键**：抖音小游戏 JS API 未见移动端系统返回键监听接口（`tt.onKeyDown` 仅 PC 平台）；移动端保持 `app.back()`/根页返回 `false` 交宿主。`onBack()` 在移动端返回 `unavailable` 并记录降级；真机返回行为 `未验证（平台环境）`。
- **标准适龄图标与合规参数**：`resolveAgeRatingPlaceholder()` 默认占位「适龄提示 · 待发行合规确认（8+/12+ 复核）」，不写死 8+、`iconAsset=null`、不自创 CADPA 图标。标准图标、最终等级/文案、平台规则/资质/接入参数由发行/合规（HuangWei 暂代）提供，尚未提供 → `待确认`；B-01（JYKJ-68）展示与替换需等待提供。
- **`tt.getUserInfo` 返回格式差异**：按官方文档只接受 `userInfo.nickName`/`userInfo.avatarUrl` 与顶层 `realNameAuthenticationStatus`；若目标基础库返回结构不同（如状态字段位置变化）会返回 `failed` 并降级，需真机复核。
- **音频/振动/生命周期真机行为**：沿用 A-02 既有未验证项（AAC 解码/循环/并发、振动真机表现、前后台切换），由 E-09 承接。
- **并发工作区**：当前工作区包含阶段 5 其他子工单未提交改动；本工单仅修改上述文件，未提交 Git；`build:douyin`/`package:check` 统计包含并发改动。

## 下一步负责人

- 交父任务 JYKJ-44 复核；本子工单完成后状态置 `in_review`，等待人类决策人 HuangWei 验收。
- 后续承接：B-01（JYKJ-68）复用 `resolveAgeRatingPlaceholder()` 用于启动页占位展示；B-06（JYKJ-70）复用 `createPlatformCapabilities().resolvePlayerIdentity()` 与本地默认回退；B-01/B-08 复用 `openCompliancePage`；E-09（JYKJ-85）在抖音开发者工具/真机补验证 `tt.getUserInfo`、`tt.authenticateRealName`、移动端返回键与真实平台结果；发行/合规（HuangWei 暂代）提供标准适龄图标/等级与实名/防沉迷平台规则参数。
