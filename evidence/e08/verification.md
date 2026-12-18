# E-08 本地存档 A/B 槽、校验、迁移与清档 · 验证记录

日期：2026-12-18
范围：`src/core/save/`（`schema.ts`、`store.ts`、`index.ts`）、`tests/save.test.mjs`；持久化全部经 `Platform.storage`，不接网络/云同步/微信/支付/广告。

## 实现口径

- 业务结构按开发规格 §8.13 + 系统设计 §7：`save_version=1`、`player_profile`（本地 `local_<uuid>`、`主公`+4 位随机数字、`avatar_default`）、`fragments`、`unlocked`（默认仅 `gen_guanyu`）、`loadout`（默认选中关羽、装备均空）、`settings`、`meta`、`flags.first_win_rewarded`、`teaching`（已完成步骤与完成标记）。
- 外层信封：`format=czdjs.save`、`config_version`（与 `save_version` 独立）、`generation`（写入代数）、`settled_match_ids`（结算去重）、`digest`（规范化 JSON 的 SHA-256，覆盖信封除 digest 外全部字段）；持久化键 `czdjs.save.slot.a` / `czdjs.save.slot.b`。
- A/B 双槽：每次写入只写非活动槽，读回字节与摘要校验通过后才切换活动槽；失败时内存与上一有效槽不变，可重试。重启扫描双槽，取合法最高代。写入代数单调递增，溢出拒绝。
- 损坏/未来版本：摘要不符、JSON/结构错误、迁移失败均判损坏。单槽损坏时回退合法备份（`recovered_backup`），不修改损坏槽原始字节；双槽损坏时仅返回安全默认档案（提示「本地进度读取失败，已使用安全默认进度」），不写盘，写操作被 `corrupt_save` 拒绝，需 `recover(true)`/`clear(true)` 显式确认才重建新档。`save_version` 高于当前版本保留原始数据并提示升级，写操作被 `future_version` 拒绝，确认后才可重建。
- 迁移：逐版本纯数据函数链，迁移结果通过完整结构校验后封新代写入另一槽；缺迁移或迁移抛出时判 `migration_failed`，原始槽不动。
- 清档：`clear(false)` 返回 `confirmation_required` 且不写；`clear(true)` 新建默认档案、清空 `settled_match_ids`、两槽同代覆盖，旧进度不可作为更高代回滚。
- 结算幂等：`settleMatch(matchId, mutator)` 同一 `matchId` 重复调用返回 `applied=false,duplicate=true` 且不执行 mutator、不写盘；新奖励、战绩、首胜标记与 `matchId` 在同一信封一次读写提交；写失败不记录 `matchId`，重试仅生效一次。回放/预览路径不调用写入接口即不写盘。

## 实测结果

```text
npm.cmd run typecheck   -> PASS
npm.cmd test            -> 48 tests, 48 pass, 0 fail（其中 tests/save.test.mjs 15 条）
npm.cmd run config:check -> PASS (config_version 2.0.0, 35 artifacts)
npm.cmd run build:douyin -> PASS (23 files, 104114 bytes)
npm.cmd run package:check -> PASS
```

用例覆盖：

- TC-SAVE-01：首次启动创建默认档案并持久化；重载读取一致且不重复写。
- TC-SAVE-05：同一对局 ID 重复结算不重复发碎片/胜场/首胜；跨重载去重保留；写失败重试只生效一次。
- TC-SAVE-06：单槽损坏回退备份且不改写损坏槽；双槽损坏先保留原始数据、确认后重建；清档二次确认与重建默认档案。
- 补充底座：A/B 代数切换、写失败回滚、非法变更拒绝、未来版本处理、迁移成功/失败保护、摘要篡改/非 JSON 检测、存储读取失败/配额写入失败、序列化确定性。

## 未验证项与边界

- TC-SAVE-02/03/04 的授权读取头像昵称、改名敏感词/接口失败、断网/卸载重装提示依赖 C-12/B-06/B-01 页面与平台能力，本单仅提供本地默认档案与只写本地的存档底座，未实现页面流程。
- 抖音真机本地存储配额、写入持久性与前后台被杀进程场景未在本单执行真机验证（属 E-09/C-12 范围）；当前验证基于 `Platform` 本地替身与故障注入。
- 结算碎片池/解锁权重业务由 C-10 基于本单 `settleMatch` 事务实现；`teaching` 字段名作为本单载荷约定，C-10/B-16 接入前如口径变化需走变更确认。
