# 拆字定江山 · 抖音小游戏

当前仓库是重新初始化的 E-01 工程基线，只包含工具链、编辑器与版本锁定配置，不包含业务代码、历史任务文件或构建脚本。

## 环境锁定

- Node.js `24.22.3`、npm `11.19.1`，与 `.nvmrc`、`package.json` 的 `engines` 和 `packageManager` 一致。
- 运行时零 npm 依赖；当前仅以 `devDependencies` 精确锁定本地 TypeScript `5.9.3`，并记录在 `package-lock.json`。
- `.npmrc` 启用 `save-exact=true` 与 `engine-strict=true`。
- `.editorconfig` 与 `.gitattributes` 统一 UTF-8、LF、2 空格缩进和末尾换行。
- `.vscode/extensions.json` 仅推荐已配置的 `EditorConfig.EditorConfig`；当前没有 ESLint、Prettier 依赖或 `lint` / `format:check` 门禁，因此不推荐它们。

## 复现命令

以下命令以 Windows PowerShell 为例使用 `npm.cmd`；其他平台改用 `npm`。

```powershell
node -v        # v24.22.3
npm.cmd -v     # 11.19.1
npm.cmd ci
git diff --exit-code -- package-lock.json
.\node_modules\.bin\tsc.cmd --version   # Version 5.9.3
```

`npm ci` 必须退出码为 0 且不修改 `package-lock.json`。后续阶段再按工单逐步加入 TypeScript 构建、平台探针和业务实现。
