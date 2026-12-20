# F-01 包体门禁修复：代码分类预算调整验证记录

- 日期：2026-12-20
- 任务：JYKJ-87 F-01（父任务 JYKJ-44 CZDJS-0008）
- 基线提交：`992947b`（阶段 8 收口）
- 批准依据：HuangWei 在父任务 JYKJ-44 评论 `01a29196-9cf8-75ed-b167-5f89e222e77a`（2026-12-20T03:54:56Z）明确「批准调整 800 KB 代码分类预算」；评论 `01a2919b-1abe-7666-967a-8b6a3d53e7a5`（2026-12-20T03:59:50Z）「启动」；修复单 JYKJ-87 范围为代码分类预算 `800000` → `1500000` bytes（1.5 MB）。

## 预算变更

| 项 | 旧值（bytes） | 新值（bytes） | 说明 |
|---|---:|---:|---|
| 代码分类 `BUDGETS.categories.code` / `budgets.codeBytes` | 800,000 | 1,500,000 | 经 HuangWei 批准上调，+700,000 |
| 配置分类 `configBytes` | 200,000 | 200,000 | 不变 |
| 图片分类 `imageBytes` | 1,500,000 | 1,500,000 | 不变 |
| 音频分类 `audioBytes` | 1,024,000 | 1,024,000 | 不变 |
| 首包总额 `firstPackageBytes` | 4,194,304 | 4,194,304 | 不变（4 MiB） |
| 总包 `totalPackageBytes` | 20,971,520 | 20,971,520 | 不变（20 MiB） |

同步文件：

- `scripts/check-package.mjs`：`BUDGETS.categories.code = 1500000`
- `scripts/sync-assets.mjs`：`BUDGETS.codeBytes = 1500000`
- `config/resources.json`：`budgets.codeBytes = 1500000`
- `README.md`、`src/assets/README.md`：预算说明同步为代码 1,500,000 bytes 并记录批准依据

设计侧说明：`zzdjs_design/sys_design` 的技术选型报告 §10.2 原文为「代码（JS）评审单项上限 800 KB / 首包初始分配建议 800 KB」，属于设计侧基线文档；本次按批准仅调整工程自设门禁预算，未修改该设计文档及其他分类预算。设计文档是否同步修订由设计侧/决策人后续确认。

## 变更前实测（2026-12-20，提交 992947b）

- `npm run build:douyin`：PASS，72 files / 2,572,797 bytes
- `npm run package:check`：FAIL — `package category code exceeds budget: 1116452 > 800000 bytes`
- `npm test`：433/434 通过，唯一失败为 `tests/resources.test.mjs` 的包体预算断言

## 变更后实测

验证环境：Node v24.22.3、npm 11.19.1、Windows；`ZZDJS_DESIGN_DIR=E:\codexProject\zzdjs_design`。其中「隔离基线」在 `992947b` 的独立 worktree 上仅应用本单 F-01 改动执行，不含同工作区并行未提交的 B-15 改动；「当前工作区」包含并行 B-15 未提交改动（`git status` 中 `README.md`、`package.json`、`src/view/pages/*`、`src/core/result/`、`src/view/pages/result.ts`、`tests/result.test.mjs`、`evidence/b15/` 等）。

| 命令 | 隔离基线（992947b + F-01） | 当前工作区（含并行 B-15 本地改动） |
|---|---|---|
| `npm run typecheck` | PASS（无类型错误） | PASS（无类型错误） |
| `npm run config:check` | PASS（config_version 2.0.0，35 artifacts，content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 同左 PASS |
| `npm run assets:check` | PASS（49 resources，1,368,520 bytes，audio 975,348 bytes） | 同左 PASS |
| `npm run test:map` | PASS（244 rows：113 TC + 131 UI-AC） | 同左 PASS |
| `npm run build:douyin` | PASS（72 files，2,572,798 bytes，sha256 `1b94f4d5ab434cd839d99abf5367f8920ae12c84ad05e771e66f828fe801668f`） | PASS（72 files，2,573,830 bytes，sha256 `0c5ca19f98316d6c285a74c3dd93b25675fa7da386b082f5596cfd6bf4f78a14`） |
| `npm run package:check` | PASS（72 files，2,572,798 bytes，status `pass`，violations `[]`） | PASS（72 files，2,573,830 bytes，status `pass`，violations `[]`） |
| `npm test` | PASS 434/434（fail 0） | PASS 446/446（fail 0） |

说明：隔离基线总包 2,572,798 bytes 较变更前 2,572,797 bytes 多 1 byte，来源为 `config/resources.json` 中 `codeBytes` 由 6 位数字变为 7 位数字（打包进 `dist/douyin/config/resources.json`）。

## 包体分类实测（隔离基线 `dist/meta/package-report.json`）

| 类别 | 预算（bytes） | 实际（bytes） | 差额（bytes） | 结果 |
|---|---:|---:|---:|---|
| 代码（`game.js`） | 1,500,000 | 1,116,452 | +383,548 | 通过 |
| 配置 | 200,000 | 132,316 | +67,684 | 通过 |
| 图片/图集 | 1,500,000 | 348,682 | +1,151,318 | 通过 |
| 音频 | 1,024,000 | 975,348 | +48,652 | 通过 |
| 首包合计（预算 4,194,304 / 20,971,520） | 4,194,304 | 2,572,798 | +1,621,506 | 通过 |

`package:check` 输出：`package:check PASS (72 files, 2572798 bytes, sha256 1b94f4d5ab434cd839d99abf5367f8920ae12c84ad05e771e66f828fe801668f)`。

## 范围与边界确认

- 仅修改包体预算口径、配置清单预算字段与对应说明/证据；未修改业务逻辑、玩法数值、配置表语义、平台能力、构建策略（未做拆包/延迟加载）。
- 首包 4 MiB、总包 20 MiB 与其他分类预算保持不变。
- **未验证**：抖音开发者工具实际编译/上传包体计量、真机性能与安装包大小；平台 IDE 实测留待 E-09 / T-01 及发布前人工核对。本记录仅证明工程 `package:check` 门禁与本地测试恢复通过。

## 回滚

回退本单提交即可恢复 `code: 800000` 与旧检查结果（回退后将重新出现 `package:check`/`tests/resources.test.mjs` 失败）。
