# 拆字定江山 · 抖音小游戏

当前仓库包含 E-02 最小构建基线、E-03 宿主探针、E-04 平台适配层骨架、E-06 配置管线、A-01 应用壳与 B-00 通用组件/设计令牌：包含工具链、平台配置、统一平台接口、抖音适配器、本地替身、页面栈/弹层/输入/渲染循环/错误边界骨架、设计令牌与按钮/标题栏/弹窗/提示条/列表行/字牌底框/安全区组件、组件画廊、v2.0 数据表 schema/CSV/JSON 产物及构建/包体检查脚本，不包含玩法实现或历史任务文件。

## 环境锁定

- Node.js `24.22.3`、npm `11.19.1`，与 `.nvmrc`、`package.json` 的 `engines` 和 `packageManager` 一致。
- 运行时零 npm 依赖；`devDependencies` 精确锁定 `typescript 5.9.3`、`esbuild 0.25.12`、`read-excel-file 9.3.29`。
- `.npmrc` 启用 `save-exact=true` 与 `engine-strict=true`。
- `.editorconfig` 与 `.gitattributes` 统一 UTF-8、LF、2 空格缩进和末尾换行。
- `.vscode/extensions.json` 仅推荐已配置的 `EditorConfig.EditorConfig`；当前没有 ESLint、Prettier 依赖或 `lint` / `format:check` 门禁。

## 复现命令

以下命令以 Windows PowerShell 为例使用 `npm.cmd`；其他平台改用 `npm`。

```powershell
node -v        # v24.22.3
npm.cmd -v     # 11.19.1
npm.cmd ci
git diff --exit-code -- package-lock.json
npm.cmd run config:build
npm.cmd run config:check
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:douyin
npm.cmd run package:check
```

- `config:build` 校验 v2.0 源 xlsx 摘要与 25 张表 schema，生成 `config/csv/`、`config/generated/` 与 `config/runtime.json`，按 `config/versions.json` 绑定 `config_version` 与内容摘要；任一校验失败不覆盖上一份有效产物。
- `config:check` 不写文件，重新执行同一校验并比对已生成产物字节与版本绑定。
- `typecheck` 使用 TypeScript `5.9.3`、`strict: true`、`noEmit: true` 检查 `src/**/*.ts`。
- `build:douyin` 使用 esbuild 将 `src/main.ts` 打成单入口 IIFE、目标 `es2017` 的 `dist/douyin/game.js`，复制平台配置、资源清单与经 `config/runtime.json` 校验摘要的配置 JSON。
- `package:check` 验证必需文件、文件白名单、分类、配置字段与包体预算；缺文件、白名单外文件、非普通文件或超预算时退出码为 `1`，并写入 `dist/meta/package-report.json`。
- 包体预算：首包 `4 MiB`、总包 `20 MiB`。

## E-03 宿主探针

- 探针实现保留在 `src/probe.ts`（E-03 验证时由 `src/main.ts` 导入）；A-01 起 `src/main.ts` 改为启动应用壳演示。探针创建竖屏 Canvas 2D，以 750×1334 逻辑坐标按 DPR 与窗口比例绘制，记录安全区、触摸 start/move/end/cancel 回调，并运行 5 秒的 100 token + 120 单位轻量风险探针。
- E-03 验证记录与未验证项见 `evidence/s0/env.md`；探针结果不替代 E-09 真机性能验收。

## E-04 平台适配层

- 统一接口定义在 `src/platform/types.ts`：Canvas、触摸输入、生命周期、存储、音频、振动；结果统一为 `{ ok: true, value }` 或 `{ ok: false, code, message }`，`code` 取 `cancelled` / `timeout` / `failed` / `unavailable` / `no_permission`。
- 抖音实现集中在 `src/platform/douyin/`，原始 `tt.*` 访问只允许出现在该目录；其他核心与探针代码通过 `Platform` 接口调用。
- 本地替身在 `src/platform/local/fake.ts`：`createLocalPlatform()` 提供默认成功路径，`failNext(method, code)` / `enqueue(method, result)` 注入失败或自定义结果，`emitTouch` / `emitShow` / `emitHide` / `emitAudioError` 触发监听回调。
- `src/core/session.ts` 展示最小核心会话：只有适配层返回成功时才更新核心状态；取消、失败、超时、暂不可用或无权限时保持原状态并返回失败结果，可选能力不可用时由调用方静默或明确降级。
- `npm.cmd test` 运行 `tests/*.test.mjs`，不依赖真实抖音宿主：覆盖每类能力的成功/失败注入、异常到失败码映射及模块边界静态检查。

## A-01 应用壳

- `src/app/` 提供页面栈（`page-stack.ts`）、弹层管理（`overlay-manager.ts`）、触摸输入分发（`input-dispatcher.ts`，支持单击、长按 400ms、移动容差、取消）、Canvas 帧循环（`render-loop.ts`）、错误边界（`error-boundary.ts`）与组装入口 `createApp`（`index.ts`）；`src/view/canvas/viewport.ts` 负责 750×1334 逻辑视口与 backing Canvas 创建。
- 平台交互全部经 `Platform` 接口；返回键通过 `app.back()` 处理（弹层→页面→页面栈→根页面返回 `false` 交宿主）。`src/main.ts` 启动 `src/app/demo.ts` 的最小演示（主页→详情→返回→通用弹层），不包含业务页面。
- 接口说明与使用示例见 `src/app/README.md`；`tests/app-shell.test.mjs` 覆盖本地替身下启动→页面切换→返回→弹层链路、输入手势、帧循环暂停/恢复与错误边界恢复。
- 验证结果与未验证项见 `evidence/a01/verification.md`；抖音开发者工具/真机上的实际画面与返回键接入未验证，后续由 B-00/B-01/B-02 与 E-09 承接。

## E-06 配置管线与数据表

- 基线源文件：`sys_design/字战三国_数据表_v2.0.xlsx`（SHA-256 `4eb688e65193f4a5073c2e9458aaaa5f57dfc83dab31d6fcbe85536eba4d3dfa`，D-05 经济与兵营 8 格更新后）、`sys_design/字战三国_数据文档_v2.0.md`、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md`。
- `config/schema.json`：16 张数据表字段/枚举/范围/引用/复合键/全局 ID/行数契约、`dedupe` 唯一归属与 `save_schema` 说明；`config/csv/` 为规范化 UTF-8 CSV，`config/generated/tables/` 为运行时 JSON。
- 小数按 schema 以 ×1000 精确转整数；`source` / `status` / `note` 等分析列不进入运行时 JSON；跨表重复参数键比较后只保留 owner 表，不双写。
- 待确认/建议值单列在 `config/generated/unconfirmed.json`，并与 `manifest.json` 的 `provenance` 计数互相印证；`pendingPolicy=exclude` 的参数待确认项不进入运行时，实体表待确认行保留并显式登记。
- `config/runtime.json` 记录 `configVersion`、`contentDigest`、`manifestSha256` 与各表文件摘要；`src/config/runtime.ts` 在运行时再次校验版本、摘要一致性、参数键唯一、引用存在与禁用依赖。
- 坏表夹具位于 `fixtures/bad-config/*.xlsx`；`tests/config-pipeline.test.mjs` 逐项断言失败规则、文件、行、列、键且不覆盖旧产物；`tests/config-runtime.test.mjs` 覆盖版本/摘要/引用/待确认提升篡改。

## B-00 通用组件与设计令牌

- `src/view/ui/` 提供色板/字号/间距/动效令牌与偏好解析（大字/高对比/减少动效）、九宫格按钮、标题栏（含 200px 胶囊避让与安全区）、通用确认弹窗（OVL-04）、原因提示条（OVL-03）、列表行、字牌底框、安全区换算与 200ms 交互保护；接口与示例见 `src/view/ui/README.md`。
- `src/view/ui/gallery.ts` 为组件画廊（B-07 曾由 `src/main.ts` 启动未开放入口演示，B-09 起改为退出/确认预览；画廊仍可通过导出创建）；`tests/ui-kit.test.mjs` 覆盖令牌/对比度、组件布局与绘制、弹窗/提示条交互、安全区与连点去重。
- 本地渲染截图与验收映射见 `evidence/b00/verification.md` 与 `evidence/b00/ui/`；`node scripts/render-ui-evidence.mjs` 可重新生成 SVG。真机/抖音开发者工具画面未验证，由后续页面工单与 E-09 承接。

## A-02 资源加载、图集、音频/振动与包体清单

- `scripts/sync-assets.mjs` 从 `E:\codexProject\zzdjs_design` 同步美术图集/地图层/地图 JSON/41 条运行音频到 `assets/`，校验来源摘要并生成 `config/resources.json`（schemaVersion 2，49 条资源）与 `src/assets/generated-manifest.ts`；`npm.cmd run assets:check` 只读复核与设计源一致。
- `src/assets/` 提供资源清单自检与目录（图集/49 个精灵切片/地图数据/音频事件）、资源加载器（缺失/长度/摘要/加载失败报错）、音频服务（music/sfx 双总线、首手势 BGM 门禁、并发/去重/优先级、前后台暂停恢复、失败一次性静音提示）与振动服务（分级/关闭静音/失败静默降级）；接口与示例见 `src/assets/README.md`。
- `src/platform/douyin/resources.ts` 与 `src/platform/local/resources.ts` 分别提供抖音图片宿主适配与本地替身；`tests/resources.test.mjs` 覆盖资源同步/校验/缺失失败、抖音失败路径、音频/振动降级与包体预算。
- `package:check` 现在校验资源清单字节/SHA-256、白名单与分类预算（代码 1,500,000 / 配置 300,000 / 图片 1,500,000 / 音频 1,024,000 字节，代码预算经 HuangWei 批准由 800,000 调整为 1,500,000（见 `evidence/f01/verification.md`），其余为决策 A）及首包 4 MiB / 总包 20 MiB；验证记录见 `evidence/a02/verification.md`。抖音真机图片/音频/振动未验证，由 C-12/E-09 承接。

## B-07 未开放占位页（SCR-15/16/17）

- `src/view/pages/coming-soon.ts` 提供活动/商城/月卡三入口共用「即将开放」占位模板（F-15：保留顶栏标题与返回/安全区布局，页面主体仅居中大字「即将开放」；无角标/图标/说明/小字/返回按钮）及 `openComingSoon(app, kind)`；不摆假商品/价格/未定权益，不接购买/支付/奖励/掉落。
- `src/view/pages/coming-soon-demo.ts` 提供三入口 → 占位页 → 标题栏返回/系统返回的演示根页，`__comingSoonApp__`/`__gameAutomation__` 暴露状态；`src/main.ts` 自 B-09 起曾改启动退出/确认预览，阶段 6 B-01 起改为启动 SCR-00 启动加载页；该演示仍通过 `bootComingSoonDemoApp` 保留，B-02 直接复用 `openComingSoon`。
- `tests/coming-soon.test.mjs` 覆盖三屏文案、布局/安全区/大字偏好、渲染文本（仅标题+大字）、命中区、三入口跳转与返回路径、模块解耦；接口说明见 `src/view/pages/README.md`，本地渲染证据见 `evidence/f15/`、`evidence/b07/verification.md` 与 `evidence/b07/ui/`。真机/抖音开发者工具画面未验证，由 E-09 承接。

## B-03R 图鉴装备页（SCR-03a/03b，UX-02 方案 B）

- `src/core/dex/index.ts` 提供冻结配置驱动的图鉴目录、三态（未解锁/可解锁/已拥有）、碎片进度与保留、武将/装备两 tab 计数、只读详情与纯函数解锁；新增状态筛选/槽位筛选/稳定「解锁优先」排序、条件提示文案、已拥有「未上阵/已装备」标记与卡面/详情碎片文案（含多余碎片保留）；解锁门槛仍直接读取 `drops_unlocks` 并校验缺失/重复，装备归属/槽位与「允许留空」来自配置。
- `src/view/pages/dex.ts` 实现 SCR-03：顶栏 88「图鉴」+「收集 n/N」（无返回键）、武将/装备两 tab「已拥有/总数」、状态筛选 + 排序行、装备槽位筛选行、56 高条件提示条、3 列 3:4 网格（231.33×308.44，默认可见 2 行/6 格，超出可纵向拖动滚动）、三态视觉（未解锁虚线 + 保留灰色名称；可解锁静态 3px 朱红描边 + 底部主按钮「解锁」，无左上角标/旧胶囊/循环发光；已拥有墨绿状态胶囊 + 未上阵/已装备条件文案）、空池/无结果/配置错误页内兜底、底部全局三导航常驻；点卡面主体各状态打开底部详情抽屉（宽 750、最大 72% 高、内容可滚动、关闭 88/视觉 56），详情主按钮按状态为「解锁/前往阵容/无」；点可解锁卡底部 88 高动作条带直接解锁（无确认弹窗、无 toast、不扣碎片、不自动改阵容/装备），成功写档并触发 ≤350ms 一次性高亮（reducedMotion 关闭）+ 3.5s 页内提示「X 已解锁，可前往阵容调整 ›」（整条可点进入阵容），失败页内提示且状态不变；`openDexPage(app, options)` 接入存档与返回，配置缺失时显示「图鉴数据未就绪」+「返回」。
- 筛选/排序仅会话内存在，切 Tab 重置为全部/全部/默认顺序并回顶，不写存档；`typecheck`、`test`、`build:douyin`、`package:check` 全通过。
- 本地验证：`node --test tests/dex.test.mjs`（21 项）、`node scripts/render-ux02-evidence.mjs`、`npm.cmd test`（540/540）；本地渲染证据 `evidence/ux02/*` 与 `evidence/ux02/verification.md`。旧 `evidence/b03/ui/*` 保留为历史（4 列/确认弹窗/旧提示，不再作为新版依据）。抖音开发者工具/真机触控与滚动手感由后续真机验证承接。

## B-04 阵容与装配页（SCR-02）+ 阵法详情（OVL-07）

- `src/core/loadout/index.ts` 提供冻结配置驱动的阵容目录、局前校验（未选将/重复/未解锁/装备槽位不符/跨将/未解锁装备/同件共用，可留空合法）、槽位替换交换、上下阵、装备装配守卫、列表行模型、阵法加成文案与三阵法 axial 槽位视图（敌方镜像 `(-dq,-dr)`，复用 C-01 `mirrorSlotOffset`）。
- `src/view/pages/loadout.ts` 实现 SCR-02：标题栏返回 +「出战 N」、固定三出战槽（空位虚线高亮「空位 · 点此补入」）、全部/蜀/魏/吴/群单行筛选（热区 88）、108–116 高列表行（头像 84、将名、阵营、攻/防/兵、阵法块，装备折叠到长按详情）、未解锁剪影+碎片进度、缺项横幅与「回退默认」、底部「已选 N 名」+「保存并返回」、全局三导航；`openLoadoutPage(app, options)` 接入存档、toast 与返回。
- `src/view/pages/formation-modal.ts` 实现 OVL-07a/b/c 三阵法详情弹窗（青龙偃月阵/蛇矛突阵/八卦阵）：按 `formation_slots` 的 `offset_q/offset_r` 绘制各自六边格，真实加成 28px，关闭 56 可视/88 热区，点空白或 ✕ 收起且不改阵容；不出现「示意/XXX/数值待定」。
- 长按列表行打开详情：显示阵营/攻防兵/姓名配方/领阵阵法真实加成；武器/盔甲可装配或留空，禁用跨将/跨栏/同件共用；已选武将可「下阵」释放槽位与装备。
- 保存写入 `saveStore.update(...loadout)`，重启后从 A/B 槽恢复；少于 3 将允许保存，不静默替换缺项阵容（显示缺项并可一键回退默认）。
- 说明：冻结配置 `generals` 无阵营字段，`GENERAL_FACTION_DISPLAY` 仅为当前三将提供界面展示标签（蜀）；后续新增武将需在配置中补字段，不据此伪造未配置内容。
- 本地验证：`node --test tests/loadout.test.mjs`（11 项）、`npm test`；本地渲染证据 `evidence/b04/ui/*` 与 `evidence/b04/verification.md`。抖音开发者工具/真机画面由 E-09 承接。
## C-12 抖音平台能力接入与合规组件占位

- 统一接口 `src/platform/types.ts` 新增 `profile.getUserProfile()`、`compliance.getRealNameStatus()` / `compliance.requestRealNameAuth()`、`lifecycle.onBack()`；`src/platform/douyin/index.ts` 接入 `tt.getUserInfo`（仅取 `nickName`/`avatarUrl`，丢弃其余字段与登录 code）、`tt.getUserInfo({ withRealNameAuthenticationInfo: true })` 查询实名状态、`tt.authenticateRealName` 拉起平台实名窗口、PC 端 `tt.onKeyDown` Escape 映射返回；`tt.*` 仍只存在于 `src/platform/douyin/`。官方依据核对日期 2026-12-19：`tt.getUserInfo`、`tt.authenticateRealName`、`tt.onKeyDown`（抖音开放平台小游戏 JS API 文档；详情支持版本/SDK 资格/当前 AppID 权限未在真机核实）。
- `tt.login` 仅在适配层作为 `getUserInfo`/`authenticateRealName` 的平台前置调用，成功返回的 `code` 不保存、不上送、不写日志；骨架无服务端/账号体系。失败按 `cancelled` / `no_permission` / `unavailable` / `timeout` / `failed` 统一返回；`21103 user already verified` 视为已认证成功，`21101 user reject` → `no_permission`，`21102 no user tap action` → `cancelled`，`21000 no platform support` → `unavailable`。移动端系统返回键无专用监听 API，由 `app.back()` 与根页返回 `false` 交宿主；`onBack()` 在无 `tt.onKeyDown` 时返回 `unavailable` 并记录降级。
- `src/platform/local/fake.ts` 补齐新能力与 `emitBack()`/`failNext`/`enqueue` 注入；本地替身默认资料成功，合规组件默认 `unavailable`（不伪造通过，需显式 `enqueue` 才能模拟平台成功）。
- `src/core/platform-capabilities.ts` 提供 `createPlatformCapabilities`：头像昵称授权失败回退本地默认昵称/头像并记录 `PlatformDegradeRecord`（`profile` / `compliance` / `back` / `storage`）；存储写入失败按技术选型 §9 输出「存储空间不足，请清理后重试」或「进度暂不可保存，请重试」。音频/振动降级仍由 A-02 的 `AudioService`/`VibrationService` 状态记录。
- `src/core/compliance/` 定义 SCR-18 口径常量与 `resolveAgeRatingPlaceholder()`：适龄默认占位「适龄提示 · 待发行合规确认（8+/12+ 复核）」，`level` 与 `iconAsset` 为空、不写死 8+、不伪造标准 CADPA 图标；仅当发行/合规（HuangWei 暂代）同时提供等级/文案/图标后才转 `provided`。**标准适龄图标资源与真实平台规则/接入参数仍待发行合规提供（待确认，非阻塞）**。
- `src/view/pages/compliance.ts` 实现 SCR-18 `SCR18-P01` 平台托管占位帧：标题栏「实名认证 / 防沉迷」+ 返回、平台托管组件卡、固定说明「调用平台组件，本稿略」与不自绘身份表单/不采集证件/不写死时段声明、「调用平台组件 / 重试」与「返回」按钮；初始帧不自动弹出，仅在点击后调用平台组件；平台拒绝/取消/不可用/失败显示降级说明与重试、不伪造通过结果；仅平台返回成功时显示「平台组件已返回：实名认证成功」。B-01/B-08 可复用 `openCompliancePage` 与 `createPlatformCapabilities`。
- 验证：`node --test tests/platform-c12.test.mjs`（8 项）、`npm.cmd run test:integration`（24/24）、`npm.cmd test`（170/170）、`typecheck`、`assets:check`、`config:check`、`build:douyin`、`package:check` 全部通过；本地渲染证据 `evidence/c12/ui/SCR-18-SCR18-P01.*`、`SCR-18-degraded.*`、`SCR-18-certified.*` 与 `evidence/c12/verification.md`。**抖音开发者工具/真机上的 `tt.getUserInfo`、`tt.authenticateRealName`、真实实名/防沉迷结果、移动端返回键与标准适龄图标未验证**，由 E-09/真机平台环境承接。
## B-17 断线重连页（SCR-12，保留页、首版不验收）

- `src/view/pages/reconnect.ts` 仅提供 SCR-12 静态页面/状态模板：SCR-12a 连接中（阻断遮罩+单张状态卡，卡内「重试/离开」）、SCR-12b 连接失败/等待态（「返回主界面（离局）」等）、SCR-12c 已恢复（突出「本轮已自动提交」+「继续对局/返回主界面」），并按 CSV 覆盖 `SCR12-R01`–`SCR12-R05` 五个状态行。
- 按 U37/R14 标注「首版不可达（保留页面）」：`RECONNECT_FIRST_VERSION_REACHABLE = false`，不设入口，`src/main.ts` 与其它页面均不引用；不接网络、账号、匹配、超时恢复，不导入 `src/core/` 或平台实现。`openReconnectPage` 仅保留给真人版显式启用。
- `tests/reconnect.test.mjs`（6 项）覆盖状态定义、布局/安全区/大字偏好/按钮 ≥88、渲染文案、命中区、动作回调与无入口/无联网静态检查；本地渲染证据见 `evidence/b17/verification.md` 与 `evidence/b17/ui/`。抖音开发者工具/真机画面与真人版恢复链路未验证，首版不纳入验收。

## B-09 退出/离局确认（SCR-13）+ 通用二次确认（OVL-04）

- `src/view/pages/confirm.ts` 提供可复用确认弹窗与 AI 局退出说明：SCR-13 `SCR13-E01`（「退出本局？」+「无奖励、不计战绩、掉局不掉碎片、不清养成；本轮操作不再结算」+「继续对局 / 退出并结算」，默认焦点在继续、危险描边、遮罩内实时倒计时胶囊）与 OVL-04 场景预置（`quit-game` 退出游戏、`cancel-match` 取消匹配、`restore-defaults` 恢复默认设置、`clear-save` 清除存档）及自定义 `createConfirmScene`。
- 对外入口：`openConfirmScene(app, theme, sceneOrId, options)`、`openExitConfirm`（SCR-13，`remainingSeconds` 由调用方实时提供，打开弹层不暂停页面/倒计时）、`openQuitGameConfirm`、`openRestoreDefaultsConfirm`、`openClearSaveConfirm`；确认/取消/遮罩/系统返回均单次结算并关闭，`dismissible=false` 时遮罩/返回无效。仅回调，不实现退出、清档、恢复默认或离局结算业务状态。
- **临时预览入口（回应“为什么还是未开放入口演示”）**：阶段 5 时 `src/main.ts` 仍启动 B-07 `bootComingSoonDemoApp`，而 B-02 首页在阶段 7 尚未开始，所以新增 `src/view/pages/confirm-demo.ts`（`bootConfirmDemoApp`/`createConfirmDemoApp`）供抖音开发者工具验收 SCR-13/OVL-04；阶段 6 起 `src/main.ts` 已改启动 B-01 SCR-00 启动加载页，预览演示保留供回归/自动化，B-02 落地时替换成功路由目标。
- `tests/confirm.test.mjs`（9 项）覆盖场景文案与焦点规则、布局/安全区/大字偏好/按钮 ≥88、渲染与倒计时、交互单次结算、倒计时继续与 AppShell 复用、模块静态边界、预览入口启动与交互；本地渲染证据见 `evidence/b09/verification.md` 与 `evidence/b09/ui/`。抖音开发者工具/真机画面与业务状态接入由 B-02/B-05/C-09/C-10/E-09 承接。

## C-07 科技系统

- `src/core/tech/index.ts` 提供冻结配置驱动的 11 族 33 行科技配置读取与校验、第 3/6/9 轮三选一（1 通用 + 2 个不同非通用族，默认项为通用族）、暂选/预览/确认/关闭、提前锁定与超时默认原子提交、同族升阶替换、即时资源/名额/护盾/减伤效果、双方独立科技随机流与回放快照；接口与下游衔接见 `src/core/tech/README.md`。
- `tests/tech.test.mjs`（18 项）覆盖配置校验、三选一与默认、暂选/关闭/确认、锁定/超时默认、升阶替换与净差、扩容/屯田位/产量/军费、城墙减伤与瓮城护盾、满阶移出池与随机流隔离；`npm.cmd test` 231/231 通过，`config:check`、`build:douyin`、`package:check` 通过。
- 验证记录见 `evidence/c07/verification.md`。B-12 界面、C-09 状态机与 C-05 战斗伤害接入，以及抖音开发者工具/真机验证尚未执行。

## C-05 战斗模拟

- `src/core/combat/` 提供冻结配置驱动的确定性战斗模拟：同 tick 快照事件序（入场→行军→接敌/攻击快照→汇总扣血→阵亡释放→攻墙→胜负检查）、`order_key=(confirm_seq,unit_id)` 跨方稳定排序、目标优先级 `nearest_front_low_hp`、六边射程/攻墙 1 hex/远程不越兵攻墙、整数伤害公式、城墙/护盾（复用 C-07 `applyTechWallDamage`）、每 tick 每方 4 格城门各放行至多 1 个单位、士兵与武将统一从城门队列出城（无预置部署区）、农夫不可选中/不占格、无拒马分支、130 tick 先结算再判定、双墙同破判平、末轮墙血比例交叉相乘判平；公共入口 `createCombatConfig` / `CombatEngine` / `simulateBattle` / `combatDigest`，接口与下游衔接见 `src/core/combat/README.md`。
- C-03 复用：`MovementEngine` 新增 `removeUnits()` 供阵亡当 tick 释放占用；战斗内使用 `MovementEngine` 处理入场/行军/占位与 `yielded` 标记。C-06 阵法、C-08 AI、C-09 状态机与 C-11 回放整合尚未接入。
- 验证：`node --test tests/combat.test.mjs` 15 项（覆盖 TC-CBT/TC-ORD/TC-SHLD/TC-TGT/TC-WIN）、`typecheck`、`npm.cmd test` 通过；证据见 `evidence/c05/verification.md`。抖音真机表现由 B-14/E-09 承接，未验证。

## B-02 首页/主界面（SCR-01）

- `src/core/home/` 提供主界面模型：SCR-01 9 条状态 ID 与基础态判定优先级（无合法阵容 M03 → 回流 M02 → 默认 M01）、会话模式记忆、无合法阵容提示（复用 `validateLoadout`/冻结配置）、天梯「未开放」语义、侧边栏复访占位（U50：仅占位、无奖励/任务）。F-14（方案 A）已移除强制教学状态 M10/M11，`teaching` 存档字段保留兼容旧档但不参与路由/解锁。`reference.ts` 从冻结配置生成资料/百科只读模型（兵种 / 阵法 / 科技，F-15 已去掉地图；UX-06 新增结构化 `stats`、去坐标 `slotLines`、`一阶/二阶/三阶` 阶名与按 Tab 空态文案 helper，不改配置数值/口径压缩），配置缺失时输出空态。
- `src/view/pages/home.ts` 实现 SCR-01 / SCR-01b：顶栏 104（头像+个人信息、设置 88×88、胶囊避让 166×52）、品牌「字战三国」+ 规则线、模式区（人机默认/玩家虚线降饱和「未开放」）、天梯未开放、底部导航 110（阵容/对局/图鉴）、左列默认收起 72×88「› 展开」/展开 100 宽悬浮（‹ 收起 + 商城/月卡/活动「即将开放」+ 资料/百科）、侧边栏复访虚线占位；点击无合法阵容人机给「去配置阵容」原因条并跳 SCR-02，不直接开局；玩家/天梯只给原因条；系统返回复用 B-09 `quit-game` 确认；进入后前 5 秒无自动弹层/无自动音乐；接入 OVL-06、SCR-10、SCR-02、SCR-03、SCR-15/16/17、资料/百科。F-14 移除顶栏「教程」入口与 SCR-11/SCR-01c 路由。
- `src/view/pages/reference.ts` 实现资料/百科只读页（UX-06 方案 A / v0.2）：标题「资料/百科」屏幕中心 x=375 居中、返回 88×88；兵种/阵法/科技三 Tab 带数量（`兵种 4 / 阵法 3 / 科技 11`，缺失为 0，88 热区）；兵种 4 张属性卡（4 列属性格）、阵法 3 张阵位卡（去 `(q,r)` 坐标、默认 2 列 / 大字 1 列、全部槽位完整换行）、科技按 军事→农业→城防→通用 分组、每族两行（族名+目标；`一阶…·二阶…·三阶…`，不重复族名/目标/`T1/T2/T3`）；默认内容高 700/0、671/0、1354/430，大字 1.25×+高对比阵法 1209/285、科技 2175/1251；仅内容视区（y 370–1294）起滑才滚动、点当前 Tab 回顶、滚动条 6px 内移到 x=734、无惯性；单 Tab 缺失显示 `未取到{兵种/阵法/科技}配置，可切换其他分类查看`，三类全缺保留全局原文案；纯只读冻结配置、不读存档/无地图/无弹窗/无新增美术或依赖；实现证据见 `evidence/ux06/impl-*` 与 `evidence/ux06/ux06-impl-render-summary.json`。
- 数据与入口：`src/config/loaded-tables.ts` 通过 `validateLoadedConfig` 校验并打包 25 张冻结配置表供主界面/资料页使用；`src/main.ts` 在 B-01 加载完成后直接路由 `SCR-01` 主界面（F-14：不再进入 SCR-11 教程）。
- 本地验证：`node --test tests/home.test.mjs`、`npm.cmd test`、`typecheck`、`config:check`、`assets:check`、`test:map`、`build:douyin`、`package:check` 通过；F-14 首启截图证据见 `evidence/f14/verification.md` 与 `evidence/f14/ui/`。**抖音开发者工具/真机画面、真实平台安全区/胶囊、触控与匹配页/备战联调未验证**，由 B-08/E-09 承接。

## C-09 回合状态机（AI 本地版）

- `src/core/match/index.ts` 提供冻结配置驱动的 AI 本地对局状态机：`MatchInit→RoundStart→Prep→LockWait→Battle→RoundCheck→Settle/Abort`、30s 备战（现行配置）/13s（130 tick）战斗；F-16 起双方锁定后直接进入战斗，不再等待 2s Reveal、第 3/6/9 轮双方独立科技流抽三选一、提前锁定与超时原子提交科技（暂选优先，否则默认项；已确认不重复应用）、兵营动作事务与订单记录、公开摘要/私有信息隔离、前后台不暂停倒计时与回到前台按原截止时刻补结算、杀进程作废不恢复、主动退出/异常无奖励不计战绩；接口与下游衔接见 `src/core/match/README.md`。
- `tests/match.test.mjs`（16 项）覆盖 TC-TECH-01、状态转移/计时、原子提交、超时默认、AI 先锁/锁定等待、12 轮完整对局、退出/杀进程、前后台补结算、备战事务与 E-07 回放订单校验、可见性边界与固定种子确定性；验证记录见 `evidence/c09/verification.md`。
- 已知边界：AI 决策（C-08）、UI 页面（B-08/B-13/B-14/B-15）、局外奖励/战绩持久化（C-10）、回放文件整合（C-11）与抖音真机表现（E-09）由后续子单承接；不含真人联网/断线恢复。

## B-08 对局匹配页（SCR-04a/04b，AI 即时匹配版）

- `src/core/matchmaking/index.ts` 提供 SCR-04 状态/文案常量、AI 即时匹配时长（800–1500ms，默认 1500ms）、成功帧 2 秒自动进入、玩家阵容按冻结 `generals` 表解析、AI 阵容按 `aiSeed` 确定性抽取、失败原因与生成器结果归一化。
- `src/view/pages/match.ts` 实现 SCR-04a/04b：顶栏 88（返回/标题/胶囊避让，无设置图标）、上下镜像双方阵容（3 槽、头像在方框内、只显武将名）、匹配中「?／待定」+ 匹配环 + 整行 88 次按钮「取消匹配」、成功帧对手亮出 + 「✓ 对手已就绪」+「我方 VS 对手」+ 唯一实底朱红「进入战斗」+ 2s 倒计时环；无底部导航/模式 tab/「去调整」。取消确认复用 B-09 `openConfirmScene(app, theme, "cancel-match")`（SCR-04c / `SCR04-M05`，默认焦点「继续匹配」），确认后回主界面、不扣资源不计败；失败帧原因条 +「重试/返回」。
- 接入：`src/main.ts` 将主界面 `onStartMatch` → `openMatchPage`；进入战斗（点击或 2 秒自动）事件由宿主记录 `route=SCR-05 pending B-13/B-14 integration`（备战/战斗页由 B-13/B-14 接入，避免 B-08 提前打包 SCR-05 超出代码预算）；取消确认后页面 `popPage()` 回主界面。不接联机/网络/服务端/微信/支付/广告/云存档，不实现真人分支。
- 本地验证：`node --test tests/matchmaking.test.mjs`（10 项）通过；本地 SVG/PNG/JSON 证据见 `evidence/b08/verification.md` 与 `evidence/b08/ui/`。抖音开发者工具/真机画面、安全区/胶囊、触控与 B-13/B-14/B-15 完整对局联调未验证，由 E-09/T-01 承接。

## B-13 锁定等待（SCR-07，F-16 起无公开结果帧）

- `src/core/reveal/index.ts` 提供 SCR-07 等待态常量（`SCR07-W01`、`已锁定`、`等待对手…` 等）、`resolveLockRevealStateId`、`buildLockRevealView(snapshot, tables)`：只读取 C-09 公开快照，输出双方锁定状态文案与敌/己墙血值/比例、己方待入场数；不读取 `getSideState`/`getSideResourceState`/`getSideTechState`，不显示对手或己方私有准备。F-16 移除「本轮结果/新兵入场/召出武将/科技选择」视图与 `SCR07-W02`。
- `src/view/pages/lock-reveal.ts` 实现 SCR-07 等待态：顶栏 88（返回/置/回合阶段胶囊/「—」倒计时，右侧不越 550 胶囊避让）、720×960 折峡回阵 20×30 六边格战场背景 + 上下墙带、中央等待态（「已锁定」+「己方 已锁定」/「对手 准备中…」/「对手 已锁定」+「锁定后不可再操作」）、底部 72px「等待对手…」；无跳过展示、无结果面板、无 2s 等待；等待期禁用备战操作，返回走 B-09 `openExitConfirm`（SCR-13，确认后 `abort("quit")` 无奖励离开）。
- 时序与 AI 对手路径：`createLockRevealPage` 驱动 C-09 `update`/`lock`；己方锁定后进入 `lock_wait`，AI 在己方锁定满 `1000ms`（`AI_LOCK_DELAY_AFTER_PLAYER_MS`，页面默认 `aiLockDelayMs=1000ms` 兜底）后锁定并直接进入 `battle`（无 `reveal` 阶段，只触发一次 `onEnterBattle`）；前后台切换按真实经过时间判断，返回时若延迟已满则在返回时刻锁定并直接进入战斗，不重置延迟；AI 先锁路径在玩家锁定后直接进入战斗（无等待帧）。战斗页 0.5s 入场淡入不展示数据、不阻断输入、不计入 13s/130 tick；订单/随机流/战斗结果/回放摘要不变；`reveal_seconds=2` 作为冻结配置值保留。
- 本地验证：`node --test tests/lock-reveal.test.mjs`（10 项），`npm.cmd test`、`typecheck`、`build:douyin`、`package:check` 通过；本地渲染证据见 `evidence/b13/verification.md` 与 `evidence/b13/ui/`（仅 `SCR-07a-SCR07-W01`）及 `evidence/f16/verification.md`。抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控、与 B-10 备战/B-14 战斗/C-08 AI 决策/主流程联调未验证，由 E-09/T-01 承接。

## C-08 AI 普通单档

- `src/core/ai/index.ts` 提供确定性、平台无关的首版普通 AI：`createAiConfig` 校验 `ai_difficulty_tiers=1`、`ai_cheat_hidden_info=false` 并读取冻结阵法缺兵种规则；`createAiObservation` 只复制公开快照与己方状态；纯决策 `decideNextAiAction` 按「能召将先召将（容量未满且姓名齐）→ 空田位可招农保底产粮位 → 补齐目标阵法缺兵种 / 剩余金币征兵 / 满营置换非目标兵种 → 否则现有兵种本回合出战 → 剩余金币继续征兵 → 科技主力兵种/已有科技族/通用/默认 → 无合法操作提前锁定」执行；执行器 `createAiController` 只通过 C-09 正式动作事务（`recruit/deploySlot/recruitFarmer/refreshSlot/confirmTech/lock`）操作己方，不调资源、不读对手金币/粮食/兵营/科技暂选/未锁定操作。
- 决策记录 `getDecisionLog()` 带规则、理由、金币前后、成功/失败码；`getReplayDecisions()` 可 JSON 序列化并与 C-09 `MatchOrder` 逐条一致，同 `matchSeed` + 配置重放得到相同决策与订单。接口与边界见 `src/core/ai/README.md`。
- 本地验证：`node --test tests/ai.test.mjs`（9 项）、`npm.cmd test`（406/406）、`typecheck`、`build:douyin`、`package:check` 通过；5 个固定种子完整对局均自然结算为 `ai_win`（`wall_broken`/`final_ratio`，第 12 轮），全部 AI 决策 `ok=true` 且与 AI 订单一一对应；证据见 `evidence/c08/verification.md`。抖音真机表现、主流程中驱动 AI（B-13 仍用占位锁定延迟）与 C-11 回放夹具整合未验证，由 T-01/E-09 承接。

## 产物边界

```text
dist/douyin/                  # 只放导入/上传所需的运行时内容
  game.js
  game.json
  project.config.json
  config/runtime.json
  config/resources.json
  config/generated/manifest.json
  config/generated/unconfirmed.json
  config/generated/tables/*.json
dist/meta/                    # 不进入游戏包
  build-meta.json
  game.js.map
  package-report.json
```

- `project.config.json` 使用已冻结的小游戏 AppID `ttaa97dc2a34e6bc3f02`，`compileType` 为 `game`。
- `game.json` 固定竖屏；`config/runtime.json` 由 `config:build` 生成，记录 `configVersion` 与配置清单/文件摘要，构建与 `package:check` 会再次核对摘要。
- `build-meta.json`、sourcemap 与检查报告均放在 `dist/meta/`，不会进入 `dist/douyin/`；构建时间不参与运行时或配置摘要。
- `dist/` 已被 `.gitignore` 忽略，可随时通过上述命令重建。

## 边界与未验证项

- E-02 验证类型检查、构建、制品边界与包体检查；E-03 已记录模拟器 Canvas/触摸/风险探针，并由决策人确认真机测试成功。未提供的设备版本、逐项日志与真机性能样本仍标为 `未采集`，不据此推定 E-09 通过。

## B-14 战斗页（SCR-08）+ 单位详情（OVL-02）

- `src/core/battle/index.ts`：SCR-08/OVL-02 状态与文案常量、`buildBattleView`（消费 C-05 `CombatTickResult`/`CombatState` 与 C-06 `formations`/`formationEvents`、`BattleRecord`）、`buildBattleBroadcastTimeline`/`visibleBattleBroadcasts`/`visibleFormationBadges`/`formationBadgeAlpha`、`buildBattleUnitDetail`、`classifyInjury`、`buildBattleFormationDefs`（冻结 `formations`/`formation_slots`/`units`/`generals` 名称与编制）、`tickIndexForElapsed`、`resolveBattleStateId`；只消费公开战斗记录与冻结表，不读取私有侧状态。
- `src/view/pages/battle.ts`：`computeBattleLayout`/`drawBattle`/`hitTestBattle`/`hitTestBattleUnit`/`createBattlePage`/`openBattlePage`、`buildBattleDetailRows`；实现自动战斗绘制、18/13px LOD（在场 ≥100 token）、上下墙带与己方「待入场 N」、成阵连线/阵名徽标 1.2s 淡出/散阵五类原因与建议、顶部汇总播报（最多 3 条）、3 级受伤点 10/7px（轻黄圆/中橙菱/红三角）、武将 2px 金环+常显血条、普通单位血条仅选中/详情临时显示、右侧 88×88「缩放 1.0×」二级入口（＋/⌂/－，1.0–1.6，单指平移限图内，不改命中/战果）、OVL-02 锚定/底部避让详情卡（× 48 可视+88 热区、点空白关闭、长按保持）、72px 只读状态条、回合结束 72px 过渡 0.8s 后触发一次 `onBattleFinished`；返回复用 B-09 `openExitConfirm`（SCR-13，确认后 `abort("quit")` 无奖励离开）。
- 本地验证：`node --test tests/battle.test.mjs`（9 项）、`npm.cmd test`（422/422）、`typecheck`、`config:check`、`assets:check`、`test:map`、`build:douyin`、`package:check` 通过；本地渲染证据见 `evidence/b14/verification.md` 与 `evidence/b14/ui/`（7 帧 SVG/PNG/JSON）。**未验证**：抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控与帧率、100/120 真实模拟压测、`src/main.ts` 主流程接入与 B-08/B-10/B-11/B-13/B-15 联调，由 E-09/T-01 承接；受伤点数值阈值与「接敌」推导口径待确认（见验证记录）。

## B-16 教学页（已由 F-14 方案 A 移除）

- 2026-12-23 HuangWei 确认方案 A：移除首启强制教程（替代原 U49/R18）。`src/core/tutorial/`、`src/view/pages/tutorial.ts`、SCR-11/SCR-01c 路由与入口、`tests/tutorial.test.mjs`、`scripts/render-b16-evidence.mjs` 与 `evidence/b16/` 已删除；启动加载完成直接进入 SCR-01 主界面。
- 轻量引导保留：备战页「规则」弹窗（征兵概率/权重/软保底/单击出战或招农/长按 400ms 置换 4 金/自动合成/锁定等）与页内常驻非阻塞提示行「单击=出战/招农 · 占粮 1/2｜长按 400ms=重掷该格 4 金」；不弹窗、不暂停倒计时。
- 存档 `teaching` 字段保留以兼容旧档；meta 中既有教学进度 API 保留仅作旧档兼容，主流程不再读取/写入教学进度。F-14 验证见 `evidence/f14/verification.md` 与 `evidence/f14/ui/`；真机未验证项由 E-09/T-01 承接。

## B-19 战斗地图无极缩放与进战斗视角优化

- `src/core/battle/index.ts`：缩放范围保持相对 `fitScale` 的连续值 40%–300%（`BATTLE_ZOOM_MIN=0.4`、`MAX=3`），战斗默认视角 `BATTLE_ZOOM_DEFAULT=2`（200%）。
- `src/view/pages/battle.ts`：相机 `{zoom, panX, panY}` 连续浮点；`fitScale = min(fieldWidth/720, fieldHeight/960)` 作为 100% 全景；战斗页直接以 200% 我方出兵口（`zhexiaMap.entryCell("ally")`）视角开战；导出 `computeBattleMapEntryCamera` / `drawBattleMapCamera` 供匹配成功页播放 100%→200% 镜头；缩放仅保留双指捏合（两指中点为锚并同步平移，≤100% 不移动且 pan 归零，松手不误触单位选择）；敌我城墙血条固定在战场窗口 `fieldRect` 上下侧（8px 内边距）不随地图缩放；地图内容裁剪在 `fieldRect` 内，平移边界包含地图溢出量与聚焦出兵口所需范围；命中检测与详情锚点使用同一相机逆变换后的屏幕坐标。
- `src/core/matchmaking/index.ts`、`src/view/pages/match.ts`：B-19 初版为「匹配成功页直接播放 100%→200% 镜头、不显示按钮/文案」；现行经 F-08 v1.2–v1.4 更新为：先显示 1s（reduced 0.3s）轻量匹配成功界面（「匹配成功」+「✓ 双方已就绪」+ 我方/敌头像与 VS +「进入战斗」按钮与倒计时；成功界面只认按钮/自动进入，不显示跳过提示），随后播放 2000ms（reduced 600ms）纸墨对阵牌入场（完整双方阵容 3 槽/超 5 人「其余 N 人」、暖墨渐晕、放大去按钮化朱印、100%→200% 推镜在 1500ms 到位定格、420ms 落印音效），1760ms（reduced 540ms）同底交接首轮备战；入场阶段任意点击播放 160ms（reduced 80ms）短退场后进入。细节见 `evidence/f08/match-intro-design-v1.2.md`、`v1.3.md`、`v1.4.md`。
- `src/view/pages/prep.ts`：规则按钮移至顶栏设置按钮右侧（`x=272`, 88×88，`statusChip` 避让）并改为与设置一致的 `icon` 样式（48px 视觉、单字「规」）；操作行征兵与锁定等宽平分（355×88，间距 8px）；征兵按钮主文案「征兵」，下方提示「4金币」（金币不足时「4金币 · 还差 X 金」）。
- `src/app/input-dispatcher.ts`：支持多指并发事件。
- 本地验证：`node --test tests/battle.test.mjs`、`tests/matchmaking.test.mjs`、`tests/prep.test.mjs`、`tests/match.test.mjs`、`npm.cmd test`、`typecheck`、`config:check`、`assets:check`、`test:map`、`build:douyin`、`package:check` 通过；证据见 `evidence/b19/verification.md`。**未验证**：抖音开发者工具/真机触控与帧率、真实安全区/横竖屏切换、100/120 token 真机压测；鼠标滚轮缩放（可选）未实现。

## B-15 结算页（SCR-09）

- `src/core/result/index.ts` 提供 SCR-09 状态/文案常量（`SCR09-S01`–`S06`）与 `buildResultView`：由 C-09 `MatchResultLike` + C-10 `MetaSettlementResult` 生成胜/负/平/离局标题与判定原因（拆墙胜利/城墙被破/末轮比例胜/同破判平/主动离局）、双方城墙余量与关键成阵、奖励行（叠加碎片数、进度、可解锁/已解锁/距解锁还差 X 片）、首胜额外 +1、池空跳过、新解锁队列、失败原因摘要（只基于公开墙血与本局事件）、四级详细数据（伤害/承伤/成阵/拆墙贡献）与「奖励含随机加成」+ 完整说明；不展示概率/权重/具体加成数值。
- `src/view/pages/result.ts` 实现 SCR-09：宣纸底 + 朱红大字结果、判定原因胶囊、城墙余量面板、获得碎片/结果说明面板、ⓘ 加成说明提示、默认收起的「查看详细数据 ›」、唯一主按钮「再来一局」(96) + 次按钮「返回主界面」(88)；`查看新解锁 ›` 打开新解锁弹窗（知道了/一键跳过/前往图鉴/关闭，逐条确认或跳过且不阻塞返回）；`createResultPage` 首次进入通过 C-10 `meta.settleMatch` 按 `matchId` 幂等发奖（重复进入返回 `duplicate=true` 不重复写盘），`onReplay` 沿用模式与已保存阵容、`onReturnHome`、`onOpenDex` 事件交宿主路由；`openResultPage(app, options)` 接入 AppShell。
- 本地验证：`node --test tests/result.test.mjs`（12 项）、`typecheck`、`config:check`、`assets:check`、`test:map`、`build:douyin` 通过；`npm.cmd test` 445/446（唯一失败为 F-01 代码预算 1,117,484 > 800,000 B，属阶段 9 JYKJ-87 范围）；本地渲染证据见 `evidence/b15/verification.md` 与 `evidence/b15/ui/`（7 帧 SVG/PNG/JSON）。**未验证**：抖音开发者工具/真机画面、真实安全区/胶囊/字体/触控、`src/main.ts` 主流程接入与 B-08/B-10/B-11/B-13/B-14 端到端联调，由 E-09/T-01 承接。
## F-21 对局规则与城门出兵修订（config_version 2.0.3）

- 首局 AI 仅 `gen_guanyu`：新存档/清档后 `meta.matches_played === 0` 的首场人机局 AI 阵容仅关羽；第 2 局起恢复三将；判定以持久化存档为准。
- AI 科技回合不出兵：科技回合（3/6/9）AI 只确认科技并锁定，不做征兵/招农/召将/置换/出战等备战动作；场上原有单位不变。
- 总回合 12 回合、恰好 3 个科技回合（3/6/9，第 10–12 回合为普通回合）：`rounds_total=12`、`tech_round_count=3`；顶栏/备战/科技/战斗/结算/回放全部动态显示 `/12`。
- 每方 4 格城门（全场 8 格，共 40 格墙/门）：`gate_4cell_queue`；4 格城门即可通行入场格，每门每 tick 至多放行 1 个单位，士兵与武将统一按 `order_key` 从城门队列出城，预备阶段留在待出城队列（不预置到部署区/战场）。
- 先成阵再出城：主将与所需兵种满足阵法条件时，武将在城门前待出城/部署区等待，成阵后整体锁步出城；不满足条件的散兵按普通队列出城。成阵编队长时间被堵（6 tick blocked）会确定性自动散阵释放，避免永久 `blocked` 卡死。
- 旧存档（`saveVersion` 不变）可正常加载；配置版本升级为 `2.0.3`，旧回放/旧配置摘要按既有版本规则校验。抖音真机与开发者工具表现未验证。



---

## D-06 与科技优化实现同步（v2.1.0，2026-12-27）

- 数据源：`sys_design/字战三国_数据表_v2.0.xlsx` 已更新为 31 个工作表（25 张配置表 + 6 张说明/参考表），仓库副本与设计目录一致；`config/schema.json` 升级为 `configVersion=2.1.0`，`config:build` / `config:check` 通过，内容摘要见 `config/runtime.json`。
- 数据口径：9 兵种（新增重盾兵/戟兵/弩兵/重骑兵/冲车，轻骑兵保留 `unit_qibing`）、9 条兵种特性、`unit_progression` 0–5★；15 武将（蜀/魏/吴各 5）、`general_progression` 0–5★、15 条固有技（`activation=always`，成阵/散兵均生效）；15 阵法 / 82 槽位（`required_unit_id` 具体兵种；小阵 6 个 3–4 槽 maintain=0、大阵 9 个 5–8 槽 maintain=4；成阵光环 +10%，槽位小阵 30%、大阵 25%）；30 件装备全部改为 12 类机制被动（取消 attack_pct/hp_pct）；13 族 39 行科技（修补→`wall_regen_per_round` 80/150/260，扩军→`hp_pct` 5%/10%/16% `tag:all`，破城→`wall_damage_bonus_pct` 20%/35%/55% `tag:siege`）；共享姓氏字「曹/夏/侯/孙」`general_id=NULL` 由 `name_recipes` 多将引用；`drops_unlocks` 45 行（15 将初始解锁，30 装备碎片阈值 2/权重 0.03，旧 4 件保持原阈值/权重）。
- 新增参考表：`battle_modifiers` 39 行（结算顺序/叠加/上限/取整/状态重置）、`ai_params` 37 项（运行时 35 项，2 项与 mode_params 去重）、`acceptance_metrics` 28 项；均进入配置生成物，可在 `config/generated/tables/` 追溯。
- 战斗实现：单位伤害按 BM-S1–S5 顺序（基础伤害→攻击方加成加算一次取整→受击方减伤加算、总减伤上限 80%→单次上限取最严→至少 1→不屈/击杀触发）；攻墙按 BM-S6（`attack×coef`→`wall_damage_pct`→`wall_bonus_pct+wall_damage_bonus_pct` 合并乘区→加固减伤→先护盾后墙血）；修补在第 4–12 回合准备开始修复（最多 9 次）；首击/首御/不屈/精准/冲锋/游骑/追击/突进状态随实体持久化并进入 tick 摘要与回放；张飞击退使用确定性随机流。
- 存档与结算：`save_version=2`，新增 `progression.unit_stars/general_stars/tokens`；旧 v1 存档经迁移补默认 0★/0 兵符；普通局兵符产出 胜 3/平 1/负 1/首胜 +2（每 matchId 幂等）；回放 openingSnapshot 记录装备与星级，重演摘要一致。
- AI：接入 `ai_params`（信息边界、独立随机流、玩家锁定后 1s 锁定、决策顺序、科技权重与并列按 optionId 升序、首版不主动置换）；保留 F-21 规则（首局 AI 仅关羽、科技回合仅确认科技+锁定、12 回合/3 科技回合/4 门格/先成阵再出城）。
- F-21 不回退：`rounds_total=12`、科技回合 3/6/9、每方 4 格城门、首局 AI 仅关羽、科技回合 AI 无备战动作、先成阵再出城与 6 tick 成形兜底均保持；既有回归测试全部通过。
- 待确认：Q12（总减伤 80%/单次上限取最严/攻墙增伤合并乘区/不屈多来源取最高/追击不叠层）已按可调配置实现并登记；Q13（AI 权重/选将/验收门槛）按表建议初值接入，需 30 seeds 与试玩校准；Q14（12 回合经济总量口径，`gold_10_round_total=168` 为 10 回合历史值）未改口径。
- 验证：`npm.cmd run config:build`、`config:check`、`typecheck`、`test`、`build:douyin`、`package:check` 通过；新增 `tests/d06-rules.test.mjs` 覆盖数据行数、兵种特性、星级、共享字、装备机制、固有技、科技新效果、修墙次数、存档迁移、兵符与回放确定性；30 seeds 验收采集见交付评论/证据目录。
- 未验证：抖音开发者工具/真机画面与触控、真机性能、真人试玩手感、平台权限/键盘；UI 兵符/星级独立展示控件未新增（沿用现有数据驱动列表/详情，存档与结算数据已就绪）。


---

## G-03 兵符/武将碎片升星与每★+4%成长（v2.1.1，2026-12-27）

- 配置修正：`sys_design/字战三国_数据表_v2.0.xlsx` 的 `unit_progression` / `general_progression` 改为整数百分点 `hp_pct/attack_pct = 0/4/8/12/16/20`，`upgrade_tokens` 保持 `4/10/20/35/60/0`；`config/schema.json` 升级为 `configVersion=2.1.1` 并通过 `config:build` / `config:check` 生成 CSV、运行时表、manifest、versions 与 runtime 摘要。
- 战斗生效：`progressionStep` 读取 0–5★ 百分点，战斗定点换算后 HP/ATK 每★ +4%（×1.00/1.04/1.08/1.12/1.16/1.20，沿用 floor 取整）；5★ 封顶，AI 默认 0★；`createRecordedMatch` 将玩家/兵种星级深拷贝写入 `openingSnapshot.player.stars`，重演按记录星级一致运行。
- 升星核心：新增 `src/core/progression/index.ts`；`MetaCatalog.progression` 校验 0–5★ 完整性，`MetaService.getStarUpgradeQuote` / `upgradeStar` 按 `upgrade_tokens` 扣兵符（兵种）或对应武将碎片（武将，如关羽扣 `save.fragments.frag_guanyu`）并写 `progression.general_stars` / `unit_stars`。`expectedStar` 防止连点重复扣费；余额不足、5★、配置未就绪失败、非法星级/目标、写档失败均不改存档；复用现有 `saveStore.update` A/B 槽，不新增存档字段。
- 图鉴入口：SCR-03 武将/士兵详情新增「星级成长」块（Tab 顺序：武将 / 士兵 / 装备），展示当前加成、下一星加成/已满星、本次消耗与当前余额（兵种为兵符，武将为对应武将碎片）；内联二次确认态含「确认升星 · 消耗 N 兵符/武将碎片」「取消」，点其他区域/关闭/切换取消；余额不足显示「兵符不足，还差 N」或「关羽碎片不足，还差 N」；配置未就绪或满星不提供操作；成功/失败均内联反馈，不弹窗、不自绘键盘、不新增 toast；卡片与详情星级同步刷新。按钮热区 88px，适配大字、高对比与减少动效。
- 兵符展示：SCR-09 结算页对普通对局且 `settlement.applied && !duplicate` 的已应用结算显示 `兵符 +N` 与 `当前余额 M`（来自 `settlement.tokenAward.earned/tokensAfter`，含首胜 +2；胜/负/平均适用）；教学、离局、结算失败、重复结算不显示数值。图鉴详情显示余额。
- 证据：`evidence/g03/`（现 16 组 SVG+PNG、`g03-render-summary.json`、`verification.md`）覆盖默认/确认/余额不足/成功/满星/大字高对比、阵容详情/兵种面板、图鉴列表/详情与结算胜/负兵符展示；真机与抖音开发者工具未验证。

## G-02 兵种池固定 6（v2.1.3，2026-12-27）

- 配置：`sys_design/字战三国_数据表_v2.0.xlsx` 的 `barracks` 表改为 `unit_pool_min=6`、`unit_pool_max=6`；`config/schema.json` 升级为 `configVersion=2.1.3`，`config:build` / `config:check` 生成并绑定内容摘要 `119af1d0e463652a2710295584391da4309333397fb5ce7a2f5e8b349b9b4d1a`（53 个配置产物）。
- 固定池：玩家存档与阵容页均固定选择 6 个互不重复的已启用兵种，按配置顺序保存；取消一个后可换入一个，满 6 时继续选择会被拒绝；`SideResourceState.unitPool=[]` 仅保留为旧回放/全 9 兼容路径。未选兵种字继续从征兵、置换与姓名保底有效池过滤，逐字权重保持 `16/8/4`。
- 概率口径（3 将共 7 个姓名字 + 1 农字）：固定 K=6 时单兵种字理论概率为 `10.26%`；默认 1 将（2 姓名）K=6 时为 `13.79%`。固定种子 10 万次置换抽样偏差 ≤0.3 个百分点；显式全 9 与旧有效池逐项等价。
- AI：`createMatch` 按 AI 所选武将的 `formations -> formation_slots.required_unit_id` 并集（兼容旧 `required_tag` 标签阵位），在 `units` 配置顺序中取命中的启用兵种作为 AI 池；AI 推导池不受玩家固定 6 限制（如首局仅关羽=青龙偃月阵的刀盾兵+弓兵，多将时为各自阵法所需具体兵种并集），首局仅关羽、0★、AI 决策顺序与科技回合规则不变；运行时日志输出 `match unit-pool player=... ai=...` 便于追溯。
- 阵容页：`SCR-02`「兵种池」块固定显示 6 个单字兵种格（`6/6`，缺失时内联「阵法缺：…」）；选择面板保留兵种名称、0–5★、精简定位 tag、选中态与「取消 / 保存兵种池」两个 88px 操作，不显示说明段落、「草稿」前缀与「恢复全部」。默认态不渲染说明/提示，仅真实校验错误内联；面板打开时不再重绘底层列表，修复上下滑动闪屏。
- 软约束：按当前出战武将展示每个阵法所需具体兵种的覆盖状态；「按当前阵法补齐」先补足到固定 6，满 6 仍缺所需兵种时按确定规则替换最不关键的低星兵种；覆盖提示与补齐结果均不阻止保存。
- 匹配页：`SCR-04` 双方阵容卡新增「兵种」行。玩家显示已保存的 6 个单字兵种；对手匹配中显示「待定」，匹配成功后显示 AI 由阵法具体兵种推导出的单字兵种池；成功/失败/取消态沿用该显示。
- 存档：`save_version` 升至 4，新增 3→4 迁移（保留合法旧选择并按配置顺序补足 6 个）；`loadout.unit_pool` 必须恰为 6 个互不重复的已启用兵种 id；默认档与清档均写入配置前 6 个启用兵种。v1 经 1→2→3→4 迁移。
- 回放：`openingSnapshot.player/ai` 可选记录 `unit_pool`（缺省保持旧回放全 9 语义）；配置 2.1.3 下 golden replay、seed registry 与 stress fixture 已重绑新内容摘要并重算输入摘要；跨版本回放仍按既有严格规则拒绝，需由各自的冻结配置重演。
- 本地验证：`npm.cmd run config:build`、`config:check`、`typecheck`、`npm.cmd test`（615/615）、`build:douyin`、`package:check` 通过；更新 barracks/loadout/save/match/matchmaking/replay/flow-e2e/dex 等测试。
- 渲染与平衡证据：`evidence/g02/` 含 7 组 SVG+PNG 与 `g02-render-summary.json`（固定 6 单字块、精简选择面板、非法 5 个保存、按阵法补齐、大字高对比、匹配中、匹配成功）；`g02-balance-30.json` 对比旧全 9 基线与玩家固定 6/AI 推导池（平均 8.83 兵种）：两者玩家胜率均为 46.67%、AI 胜率 50.00%、平局 3.33%，目标兵种部署由 129 次升至 168 次；所有场景池外兵种字抽中 0 次且 30/30 局正常结算。
- 未验证：抖音开发者工具/真机触控、字体度量、胶囊/安全区实际观感、真人手感与 30 seeds 之外的长期平衡；以上均为 `未验证`，不据此宣称上线体验已通过。


## G-03 跟进修复（阵容滑动、间距、图鉴标签与详情格式，2026-12-27）

- 阵容页滑动：主列表与兵种池列表按 `ceil((viewportHeight + rowOffset) / rowHeight)` 渲染完整及部分可见末行，修复上下滑动时列表下沿出现周期性空白/闪带；行命中限制在 `listRect` 内，底栏/缺口区不会再被裁剪行截获。
- 阵容页间距与详情：列表行星级与阵营标签间距由 8px 增至 16px；长按详情将阵营/阵法人数、生命/攻击/防御、姓名配方拆行，并将阵法加成按分号拆成逐条「阵法加成：…」与「成阵光环：…」。
- 图鉴结构：Tab 顺序调整为「武将 / 士兵 / 装备」，原「小兵」标题统一改为「士兵」；详情沿用结构化卡片格式，星级横幅与姓名配方/阵营标题使用冒号，士兵标签仅保留前排/后排与近战/远程，移除盾兵/骑兵/穿刺/攻城/侧翼等机制标签；兵种池选择行的标签同步该口径。
- 星级成长文案：默认态不再显示「点击升星后需二次确认」；确认态由「确认升星 · 消耗 N 兵符/对应武将碎片」+「取消」直接表达，不再额外显示确认说明。加成文案改中文「当前加成：生命 +N% · 攻击 +N%」「下一星加成：生命 +N% · 攻击 +N%」；余额不足点击后内联「兵符不足，还差 N」或「关羽碎片不足，还差 N」，并隐藏无效升星按钮。
- 验证与证据：更新 `tests/loadout.test.mjs`、`tests/dex.test.mjs`、`tests/flow-e2e.test.mjs`；本地证据 `evidence/g03/` 扩展至 15 组 SVG/PNG（现 16 组）（新增阵容列表/滑动/详情、图鉴士兵/武将详情、兵种面板覆盖与武将碎片升星，并重出升星与结算场景），详见 `evidence/g03/verification.md`。

## G-03 第二轮跟进（兵种面板覆盖、详情对齐图鉴与武将碎片升星，2026-12-27）

- 兵种选择面板：打开 `unitPoolEditing` 时面板向下延伸并覆盖阵容页原「保存」按钮与底栏状态/缺项横幅，底栏点击不再落到下层保存；仅保留面板内「取消」「保存兵种池」两个 88px 操作，底部全局导航仍可见。`evidence/g02/` 7 组 SVG/PNG 同步重出。
- 阵容武将详情：属性改为与图鉴一致的「生命 / 攻击 / 防御 / 兵力」四格卡片；`姓名配方 · 阵营：X` 下方保留字牌；`领阵阵法` 改为金边阵法卡，阵法加成按分号合并/换行并与图鉴一致；装备选项区不变。
- 武将升星消耗：兵种继续消耗 `progression.tokens`（兵符）；武将改扣 `save.fragments[general.unlock_fragment_id]`（如关羽消耗 `frag_guanyu`，界面显示「关羽碎片」），不扣兵符。两轨仍按 `upgrade_tokens = 4/10/20/35/60` 逐级扣减、5★ 封顶；余额不足、非法星级、配置缺失与写档失败均不改存档；不新增存档字段。现有 `drops_unlocks` 武将碎片权重保持原配置，本轮不擅自调整产出。
- 验证与证据：`npm.cmd run typecheck`、`npm.cmd test`（615/615）、`config:check`、`build:douyin`、`package:check`；`evidence/g03/` 扩展为 15 组 SVG/PNG（现 16 组）（新增 `g03-followup2-lineup-pool-sheet`、`g03-followup2-dex-general-fragments` 等），详见 `evidence/g03/verification.md`；真机/抖音开发者工具未验证。

## G-03 第三轮微调（阵容列表生命值，2026-12-27）

- 阵容列表：已解锁武将属性行新增「生命」属性，读取 `LoadoutGeneralRow.hp`，展示为 `生命 260 攻 30 防 45 兵 4`；属性间距由 22px 收紧至 12px，常规与大字/高对比主题下都不侵占右侧阵法卡。
- 验证与证据：`tests/loadout.test.mjs` 断言列表文本包含生命值，并按当前字体度量校验常规/大字主题下属性不越过阵法块；重出 `evidence/g03/g03-followup-lineup-list.*` 与 `evidence/g02/` 阵容截图。

## G-03 第四轮微调（图鉴士兵列表去属性值，2026-12-27）

- 图鉴士兵列表：卡片只保留名称、星级、定位标签（前排/后排、近战/远程）与「查看详情」入口，不再显示 `生命/攻/防` 数值；常规与大字主题一致，避免列表卡片与详情信息重复。
- 属性值仅在士兵详情页展示，详情 8 项属性网格保持不变。
- 验证与证据：`tests/dex.test.mjs` 断言士兵列表不含属性数值且保留定位标签，详情元数据仍完整；`evidence/g03/` 新增 `g03-followup3-dex-units-grid.svg/.png`，现 16 组 SVG/PNG。

## JYKJ-156 阵型 v2.1.6 同步（v2.1.4，2026-12-27）

- 数据源：设计表 v2.1.6 经地图设计器导出的 15 阵法 / 82 槽位（15 将位 + 67 兵种槽）已同步到仓库 `sys_design/字战三国_数据表_v2.0.xlsx`、schema/生成器与 `config/`；`configVersion=2.1.4`，`config:build` / `config:check` 通过，内容摘要 `88684c976d598b0996f167206cbc55d185d2a5600224ce759a2c1865e411aabd`（53 个配置产物）。
- 阵型口径：`formation_slots` 全部为具体 `required_unit_id`（`required_tag` 为空），每阵 1–2 种兵种；small 6 个（青龙 4、蛇矛 4、龙胆 3、刚烈 4、猛虎 3、小霸王 3；`maintain_threshold=0`）、large 9 个（八卦 7、仁德 7、魏武 7、疾风 8、金锁 7、鹰视 6、江东 7、赤壁 7、白衣渡江 5；`maintain_threshold=4`）；槽位坐标/兵种/前后排/HP·ATK 加成逐行保留导出值。设计已确认：青龙、白衣渡江、猛虎、小霸王士兵格仅经将位相连，按导出保留；全部阵整体连通、横向最宽 ≤4 格。
- 配置校验：schema `formation_slots.expectedSourceRows=82`；`FORMATION_SIZE_RULES` 校验小阵 3–4 槽且 maintain=0、大阵 5–8 槽且 maintain=4，并继续校验槽位连续、`@general` 唯一、max_total 与槽位数一致。
- 核心/AI/UI：成阵、补位、维持门槛、散阵对大阵 7 槽/8 槽（疾风阵）配置驱动；AI 固定池/兵种池覆盖改为按阵法 `required_unit_id` 推导；阵容页、阵法弹窗、图鉴参考页、战斗详情、回放/存档夹具同步 82 槽与新编制；8 槽阵法弹窗布局在逻辑画布与卡片内不越界。
- 测试：更新 `formation/loadout/match/ai/battle/hex/home/dex/config-pipeline/config-runtime/d06-rules/flow-e2e/replay-integration/test-baseline` 与坏表夹具；新增 15 阵/82 槽/6 small+9 large、8 槽疾风与 7 槽八卦/赤壁成阵/维持/散阵、全阵法部署锚点回归。
- 未验证：抖音开发者工具/真机触控与字体渲染、30 seeds 新阵型平衡采集（按 acceptance_metrics 预约，本单未重跑 30 seeds）；真机体验不据此宣称通过。

## JYKJ-169/F-23-F1 阵型配方预览位置修正（2026-12-28）

- 备战/出战页（SCR-05）保留 F-23 的武将卡上滑触发、2500ms 预览、点击任意处关闭及单条只读配方语义；预览从兵营上方横条移到战场右上角、敌墙血条下方、敌徽标右侧的紧凑卡片，可向左侧/下方扩展。兵营上方不再绘制旧横条；非预览态红框区域保持空白。
- 版式右对齐战场安全右边界并避让右侧我方队伍栏、顶栏/胶囊、敌墙、敌徽标、农田、兵营与操作区；默认 `336×152`、大字 `336×184`，标题/配方复用 `theme.typography` 与现有高对比/大字/减少动效令牌，超长名称最多两行收缩并以省略号截断，不新增美术、字体或依赖。预览只读、不注册命中区域，不拦截战场拖拽/点击。
- 验证：`tests/prep-formation-recipes.test.mjs` 覆盖 1/2/3 将、空态、长名称、大字/高对比/减少动效、胶囊/窄屏布局及手势；`evidence/jykj158/` 已更新 6 组 SVG/PNG 与 `render-summary.json`，说明和真机未验证项见 `evidence/jykj158/verification.md`。
- 本轮工作区执行：`npm.cmd run typecheck` PASS；`npm.cmd test` PASS（642 tests，0 fail）；`npm.cmd run build:douyin` / `npm.cmd run package:check` PASS（81 files，3,030,141 bytes）；本地渲染 6 SVG + 6 PNG PASS。工作区同时保留 F-22 未提交改动，并基于已提交的 F-23/G-05 基线，配置基线当前为 `2.2.0`；本任务不修改配方数据、阵法配置、抽字/战斗/回合规则或存档 schema。

## JYKJ-171 锁定后地图观看移动（2026-12-28）

- `src/view/pages/prep-actions.ts` 的相机门禁只保留规则弹层限制：`locked` / `timeout` 期间地图仍支持单指拖动、双指缩放、双击复位，并继续经 `clampPrepMapPan`（`PREP_MAP_ZOOM_MIN=1 / MAX=3`）约束；`cameraOverride` 与 `onCameraChange` 保持跨轮相机连续。
- 锁定只拦截改动作：征兵、点卡出战/招农、置换、锁定和长按换字仍被拒绝，`suppressNextTap` 与拖拽阈值保持不误触卡片；`lockedCoverRect` 只位于底部操作区，不覆盖地图视口。规则弹层打开时禁用相机、关闭后恢复；锁定提示与等待语义保留。
- 验证：`tests/prep-actions.test.mjs`、`tests/prep.test.mjs` 与 `tests/flow-e2e.test.mjs` 覆盖锁定/超时相机手势、规则弹层、动作拒绝、遮罩几何与 `lock_wait` 端到端；`evidence/jykj171/` 提供 3 组 SVG/PNG 与 11 项渲染断言；真机触控、安全区与帧率未验证，由 E-09/T-01 承接。
