# 证据目录规范与模板

本目录保存各工单的验证证据。结论必须能追溯到命令、输入、预期、实际结果和环境；没有执行的内容标为 `未执行` 或 `未验证（原因）`，不得用“功能正常”“体验良好”代替。

## 1. 目录命名

按任务编号小写建立子目录（去掉连字符），与 `tests/case-map.csv` 的 `evidence_path` 对应：

```text
evidence/
  t00/verification.md
  e07/verification.md
  e08/verification.md
  b10/verification.md
  b10/ui/SCR-05-SCR05-P01.json
  b10/ui/SCR-05-SCR05-P01.png
  e09/verification.md
  e09/device/<run-id>.json
  e09/device/<run-id>-samples.csv
  _template/
```

- 每个工单至少提交 `evidence/<task>/verification.md`（模板见 `_template/verification.md`）。
- 原始输出、回放摘要、压测样本等放在同目录 `raw/`、`replay/` 或 `device/` 下，文件名带构建/夹具/种子以便复现。
- 临时草稿不进入 `evidence/`；不覆盖已验收证据，修订以新文件或新日期记录。

## 2. 本地 / Node 证据格式

- 必填：`verification.md`，包含结论、环境与版本、变更范围、命令与结果表、验收用例映射、未验证项与剩余风险、下一步负责人。
- 命令记录必须写命令原文、退出码或实际摘要（如 `tests 48 pass 0 fail`、`config_version 2.0.0`、回放摘要哈希）。
- 回放/确定性证据引用 `fixtures/replay/` 或本工单 `replay/` 下的输入摘要、逐 tick 摘要与终局摘要；与实际输出一致。
- 平台替身用例在 `tests/platform-*.test.mjs`，结论引用实际测试名与输出，不依赖真实抖音宿主。

## 3. 抖音开发者工具 / 真机证据格式

- 每次运行生成 `device/<run-id>.json`（模板见 `_template/device-run.json`），并保留同目录原始采样 CSV（如 `e09/device/<run-id>-samples.csv`）。
- 必填环境：工具类型 `douyin-devtools | android-device | ios-device`、设备型号、OS 版本、抖音版本、IDE 版本、基础库版本、分辨率/DPR/安全区、构建 commit、构建模式、`configVersion`、`configDigest`、夹具 ID、`matchSeed`。
- 性能样本按 `fixtures/stress/load-100-120.json` 的场景记录（`render_only_100`、`sim_only_120`、`combined_100_120`、`memory_10_matches`），每个样本分别填预热/采样秒数、重复次数、指标值、门槛与 `result`；缺失指标填 `null` 并在 `unverified` 说明。
- 真机结论只能来自本工单获准设备与发布同配置采样构建；未拿到的设备、AppID 权限或平台组件结果记为 `未验证（权限）` / `未验证（设备）` / `未验证（平台环境）`。
- 截图/录屏放 `artifacts.screenshots`、`artifacts.recordings`（相对仓库路径），不得把本地临时路径当交付物。

## 4. UI 状态帧证据格式

- 每个已验收的 `UI状态表` 行生成 `ui/<screenId>-<stateId>.json`（模板见 `_template/ui-state-record.json`），并配 `ui/<screenId>-<stateId>.png` 截图。
- `caseId` 指向 `tests/case-map.csv` 的 `UI-AC-*`（可多个用 `;` 分隔），`expected` 写状态表/UI 规格原文口径，`actual` 写实际观察，`result` 只允许 `通过/失败/未执行/未验证/待确认`。
- 需同时记录设备/模拟器、分辨率、DPR、安全区、构建 commit 与配置版本；`未验证` 项在 `verification.md` 汇总。

## 5. 状态词与合规

- `result` / 结论只用：`通过`、`失败`、`未执行`、`未验证（原因）`、`待确认`。
- 不伪造命令输出、设备数据、截图、权限结果或审批状态；未采集就写 `未采集` 并说明原因。
- 不写入 Token、Cookie、密钥、账号凭据、真实身份信息或未脱敏日志；截图和日志先脱敏。

## 6. 与映射表的关系

`tests/case-map.csv` 是验收用例（`TC-*`）与 UI 验收用例（`UI-AC-*`）到工单、测试与证据路径的唯一索引：

- 状态为 `已覆盖（本地单测）` 的用例，`test_files` 与 `evidence_path` 必须实际存在；其余用例保留计划证据路径，由承接工单创建。
- 修改设计基线或补测后运行 `npm run test:map:build` 更新映射，并运行 `npm run test:map` / `npm test` 校验；设计目录缺失时 `test:map` 只做结构校验并明确打印 `SKIP design coverage`。
