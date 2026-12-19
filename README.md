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

- `config:build` 校验 v2.0 源 xlsx 摘要与 16 张表 schema，生成 `config/csv/`、`config/generated/` 与 `config/runtime.json`，按 `config/versions.json` 绑定 `config_version` 与内容摘要；任一校验失败不覆盖上一份有效产物。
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

- 基线源文件：`sys_design/字战三国_数据表_v2.0.xlsx`（SHA-256 `6f2b481a56c35cdcf7037c801e33f7e3d583e4cc4a2b5a76edc7d13f90ac7ff6`）、`sys_design/字战三国_数据文档_v2.0.md`、`sys_design/字战三国_开发文档_设计侧规格_v2.0.md`。
- `config/schema.json`：16 张数据表字段/枚举/范围/引用/复合键/全局 ID/行数契约、`dedupe` 唯一归属与 `save_schema` 说明；`config/csv/` 为规范化 UTF-8 CSV，`config/generated/tables/` 为运行时 JSON。
- 小数按 schema 以 ×1000 精确转整数；`source` / `status` / `note` 等分析列不进入运行时 JSON；跨表重复参数键比较后只保留 owner 表，不双写。
- 待确认/建议值单列在 `config/generated/unconfirmed.json`，并与 `manifest.json` 的 `provenance` 计数互相印证；`pendingPolicy=exclude` 的参数待确认项不进入运行时，实体表待确认行保留并显式登记。
- `config/runtime.json` 记录 `configVersion`、`contentDigest`、`manifestSha256` 与各表文件摘要；`src/config/runtime.ts` 在运行时再次校验版本、摘要一致性、参数键唯一、引用存在与禁用依赖。
- 坏表夹具位于 `fixtures/bad-config/*.xlsx`；`tests/config-pipeline.test.mjs` 逐项断言失败规则、文件、行、列、键且不覆盖旧产物；`tests/config-runtime.test.mjs` 覆盖版本/摘要/引用/待确认提升篡改。

## B-00 通用组件与设计令牌

- `src/view/ui/` 提供色板/字号/间距/动效令牌与偏好解析（大字/高对比/减少动效）、九宫格按钮、标题栏（含 200px 胶囊避让与安全区）、通用确认弹窗（OVL-04）、原因提示条（OVL-03）、列表行、字牌底框、安全区换算与 200ms 交互保护；接口与示例见 `src/view/ui/README.md`。
- `src/view/ui/gallery.ts` 为组件画廊，`src/main.ts` 当前启动画廊演示；`tests/ui-kit.test.mjs` 覆盖令牌/对比度、组件布局与绘制、弹窗/提示条交互、安全区与连点去重。
- 本地渲染截图与验收映射见 `evidence/b00/verification.md` 与 `evidence/b00/ui/`；`node scripts/render-ui-evidence.mjs` 可重新生成 SVG。真机/抖音开发者工具画面未验证，由后续页面工单与 E-09 承接。

## A-02 资源加载、图集、音频/振动与包体清单

- `scripts/sync-assets.mjs` 从 `E:\codexProject\zzdjs_design` 同步美术图集/地图层/地图 JSON/41 条运行音频到 `assets/`，校验来源摘要并生成 `config/resources.json`（schemaVersion 2，49 条资源）与 `src/assets/generated-manifest.ts`；`npm.cmd run assets:check` 只读复核与设计源一致。
- `src/assets/` 提供资源清单自检与目录（图集/49 个精灵切片/地图数据/音频事件）、资源加载器（缺失/长度/摘要/加载失败报错）、音频服务（music/sfx 双总线、首手势 BGM 门禁、并发/去重/优先级、前后台暂停恢复、失败一次性静音提示）与振动服务（分级/关闭静音/失败静默降级）；接口与示例见 `src/assets/README.md`。
- `src/platform/douyin/resources.ts` 与 `src/platform/local/resources.ts` 分别提供抖音图片宿主适配与本地替身；`tests/resources.test.mjs` 覆盖资源同步/校验/缺失失败、抖音失败路径、音频/振动降级与包体预算。
- `package:check` 现在校验资源清单字节/SHA-256、白名单与分类预算（代码 800,000 / 配置 200,000 / 图片 1,500,000 / 音频 1,024,000 字节，决策 A）及首包 4 MiB / 总包 20 MiB；验证记录见 `evidence/a02/verification.md`。抖音真机图片/音频/振动未验证，由 C-12/E-09 承接。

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
