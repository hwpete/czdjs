# 拆字定江山 · 抖音小游戏

当前仓库包含 E-02 最小构建基线、E-03 宿主探针与 E-04 平台适配层骨架：包含工具链、平台配置、宿主探针入口、统一平台接口、抖音适配器、本地替身及构建/包体检查脚本，不包含玩法实现、历史任务文件或业务数据表。

## 环境锁定

- Node.js `24.22.3`、npm `11.19.1`，与 `.nvmrc`、`package.json` 的 `engines` 和 `packageManager` 一致。
- 运行时零 npm 依赖；`devDependencies` 精确锁定 `typescript 5.9.3` 与 `esbuild 0.25.12`。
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
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:douyin
npm.cmd run package:check
```

- `typecheck` 使用 TypeScript `5.9.3`、`strict: true`、`noEmit: true` 检查 `src/**/*.ts`。
- `build:douyin` 使用 esbuild 将 `src/main.ts` 打成单入口 IIFE、目标 `es2017` 的 `dist/douyin/game.js`，并显式复制平台配置、运行时配置和资源清单。
- `package:check` 验证必需文件、文件白名单、分类、配置字段与包体预算；缺文件、白名单外文件、非普通文件或超预算时退出码为 `1`，并写入 `dist/meta/package-report.json`。
- 包体预算：首包 `4 MiB`、总包 `20 MiB`。

## E-03 宿主探针

- `src/main.ts` 仅导入 `src/probe.ts`；探针创建竖屏 Canvas 2D，以 750×1334 逻辑坐标按 DPR 与窗口比例绘制，记录安全区、触摸 start/move/end/cancel 回调，并运行 5 秒的 100 token + 120 单位轻量风险探针。
- 运行时通过 `globalThis.__gameAutomation__.getState()` 暴露只读状态快照；该探针结果只用于 E-03 宿主风险检查，不替代 E-09 真机性能验收。
- 导入 `dist/douyin/` 到抖音开发者工具即可运行；当前实测记录与未验证项见 `evidence/s0/env.md`。

## E-04 平台适配层

- 统一接口定义在 `src/platform/types.ts`：Canvas、触摸输入、生命周期、存储、音频、振动；结果统一为 `{ ok: true, value }` 或 `{ ok: false, code, message }`，`code` 取 `cancelled` / `timeout` / `failed` / `unavailable` / `no_permission`。
- 抖音实现集中在 `src/platform/douyin/`，原始 `tt.*` 访问只允许出现在该目录；其他核心与探针代码通过 `Platform` 接口调用。
- 本地替身在 `src/platform/local/fake.ts`：`createLocalPlatform()` 提供默认成功路径，`failNext(method, code)` / `enqueue(method, result)` 注入失败或自定义结果，`emitTouch` / `emitShow` / `emitHide` / `emitAudioError` 触发监听回调。
- `src/core/session.ts` 展示最小核心会话：只有适配层返回成功时才更新核心状态；取消、失败、超时、暂不可用或无权限时保持原状态并返回失败结果，可选能力不可用时由调用方静默或明确降级。
- `npm.cmd test` 运行 `tests/*.test.mjs`，不依赖真实抖音宿主：覆盖每类能力的成功/失败注入、异常到失败码映射及模块边界静态检查。

## 产物边界

```text
dist/douyin/                  # 只放导入/上传所需的运行时内容
  game.js
  game.json
  project.config.json
  config/runtime.json
  config/resources.json
dist/meta/                    # 不进入游戏包
  build-meta.json
  game.js.map
  package-report.json
```

- `project.config.json` 使用已冻结的小游戏 AppID `ttaa97dc2a34e6bc3f02`，`compileType` 为 `game`。
- `game.json` 固定竖屏；`config/runtime.json` 当前为 E-02 引导占位，`configVersion` 保持 `null`，待 E-06 配置管线落地后替换。
- `build-meta.json`、sourcemap 与检查报告均放在 `dist/meta/`，不会进入 `dist/douyin/`；构建时间不参与运行时或配置摘要。
- `dist/` 已被 `.gitignore` 忽略，可随时通过上述命令重建。

## 边界与未验证项

- E-02 验证类型检查、构建、制品边界与包体检查；E-03 已记录模拟器 Canvas/触摸/风险探针，并由决策人确认真机测试成功。未提供的设备版本、逐项日志与真机性能样本仍标为 `未采集`，不据此推定 E-09 通过。
