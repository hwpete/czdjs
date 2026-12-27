# C-10 局外养成与数据

纯逻辑、平台存储适配模块：`src/core/meta/index.ts`。读取 E-06-C 冻结配置（`drops_unlocks` / `mode_params` / `generals` / `equipment` 以及 B-04 所需配置），复用 C-04 掉落权重模型、E-07 `drops` 随机流、E-08 本地存档 A/B 槽与结算幂等、B-04 `LoadoutCatalog`。实现 §7、§8.11/§8.13/§8.14、D7 与 TC-SAVE/TC-META/TC-RES/TC-DROP 相关局外数据；不实现商店/支付/云存档/UI 页面与渲染。

## 入口

```ts
import {
  createMetaCatalog,
  createMetaService,
  settlementInputFromMatchResult,
} from "./src/core/meta/index.ts";

const catalog = createMetaCatalog(tables); // 校验权重 0–1、bonus 0.30、首胜 1、3/5 门槛
const service = createMetaService({ store, platform, catalog }); // store: E-08 SaveStore，platform: Platform

// C-09 settled 后按对局 ID 幂等结算
const result = service.settleMatch({
  matchId: "match_001",
  outcome: "player_win",           // player_win | ai_win | draw | aborted
  reason: "wall_broken",
  round: 10,
  rewardsEligible: true,
  countsStats: true,
  writesFirstWin: true,
  occurredAt: "2026-12-20T10:00:00.000Z",
  wallRatios: { player: 4200, enemy: 0 }, // 可选：战绩展开用
  matchSeed: 20261219,             // 或 stream: createDropsStream(seed)
});
```

## 掉落、首胜与解锁

- 胜利且 `rewardsEligible`、`kind !== "teaching"`、非 `aborted` 才发放：按 **基础 1 片 → 可选额外（30% × `drop_bonus_count`）→ 首胜（`first_win_reward`）** 顺序抽取。
- 每抽一片立即写 `fragments`，跨门槛立即写入 `unlocked`（武将/武器/盔甲列表），并立刻重算剩余未解锁池；`frag_guanyu` 门槛 0/权重 0 不参与；池空时该次静默跳过，不生成无效碎片。
- 首胜：`flags.first_win_rewarded=false` 的首次有效胜利消费首胜标记（即使池空跳过也不重复消耗）；后续胜利不再发首胜片；教学/败局/平局/退出不消耗首胜。
- 权重使用 E-07 `drops` 流（`matchSeed` 或显式 `Xorshift32Stream`），不使用宿主随机；同一 seed 重放结果一致。
- 连续解锁队列：`unlockQueue` 按 `unlock_threshold` 升序（同门槛按配置顺序）排列；`acknowledgeUnlock(queue, targetId?)` 逐条确认，`skipUnlockQueue(queue)` 一键跳过；不阻塞返回主界面，不自动替换阵容/装备。
- `fragmentProgress` 输出每个启用对象的 `X/N`、缺口、三态与进度，供结算/图鉴/资料页复用。

## 战绩、教学、预设阵容与清档

- 战绩：正常结束的普通局（`countsStats`）写 `meta.matches_played`，胜利写 `meta.wins`；教学、主动退出、杀进程、异常退出不计。每条战绩含结果、原因、回合、本局碎片、解锁、首胜、池空、时间、墙血比例与摘要；存储于独立本地 key `czdjs.meta.match_history.v1`（新记录在前），按 `matchId` 去重且仅在存档事务成功后写入。不修改存档 schema 字段，不接云端。
- 结算幂等：通过 E-08 `store.settleMatch(matchId, ...)` 把奖励、胜场、首胜标记与 `settled_match_ids` 写入同一封存事务；同一 `matchId` 重复进入返回 `duplicate=true`、无副作用。
- 预设阵容：`saveLoadoutPreset(working)` 保存单套 `save.loadout`；`createWorkingFromPreset()` 返回独立工作副本，临时修改不污染存档/预设；`validatePreset()` 复用 B-04 缺项校验；保存只改 `loadout`，不动碎片/解锁/战绩。
- 教学进度（旧档兼容保留）：`TEACHING_TOTAL_STEPS=6`，`completeTeachingStep(step)` 只能按 1→6 顺序推进，重复步骤幂等不写盘，跳步返回 `step_out_of_order`；第 6 步后 `completed=true`；`buildTeachingProgress` 给出 `教学 N/6`。F-14 方案 A 已移除首启强制教程，生产入口不再读取/写入教学进度，仅保留 API 与字段以兼容旧档。
- 清档：`clearAll(confirm)` 必须 `confirm === true`，否则 `confirmation_required`；调用 E-08 `store.clear(true)` 重建默认档案（关羽/默认阵容/默认设置/无碎片/无战绩/首胜清零/教学重置）并删除本地战绩 key。

## 验证

- `node --test tests/meta.test.mjs`（13 项，全通过）覆盖 C-10 配置、首胜/30%/池空、败平退教学、解锁队列、结算幂等与重载、C-09 退出衔接、教学进度、清档、预设阵容、战绩摘要与损坏战绩容错。
- `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` 通过。
- 全量 `node --test tests/*.test.mjs` 388/388 通过。

## 已知边界

- 不包含 B-15 结算页/战绩页 UI 渲染与真机验证；`occurredAt` 由调用方传入，模块内不读取墙钟。
- 战绩存放在独立本地 key 而非 `SaveData` 字段（避免修改 E-08 冻结的存档 schema）；若战绩写入失败，存档发奖仍已提交，结果会返回 `historySaved=false` 与 `historyNotice`。
- 无商店、支付、广告、云存档、跨设备同步或网络调用。


## G-03 兵符/武将碎片升星

- 新增纯逻辑模块 `src/core/progression/index.ts`：`createProgressionCatalog(tables)` 校验 `unit_progression` / `general_progression` 的 0–5★ 连续性、整数百分点与非空升星消耗，并从 `generals` 读取 `id / name / unlock_fragment_id`；`buildStarUpgradeQuote` 输出当前/下一星加成、币种（兵符或对应武将碎片）、消耗、余额与状态；`applyStarUpgradeToDraft` 在写入前完成全部校验后，兵种扣 `progression.tokens`，武将扣 `fragments[unlock_fragment_id]`（如关羽扣 `frag_guanyu`）并递增对应星图。
- `MetaCatalog` 暴露 `progression`；`MetaService` 新增 `getStarUpgradeQuote(kind, id)` 与 `upgradeStar(kind, id, expectedStar, confirm)`。`confirm` 必须为 `true`；`expectedStar` 必须等于当前星，重复确认返回 `stale_star` 且不重复扣费；兵符/武将碎片不足、5★、配置未就绪、非法星级/目标返回结构化失败（`insufficient_tokens` / `insufficient_fragments`），写档失败沿用 `SaveStore.update` 原子回滚，无新增存档字段。
- 武将碎片产出规则不在本轮改动范围：`drops_unlocks` 现有字段与权重保持配置基线；升星只消费既有 `save.fragments`。
- 消耗沿用批准值：0→1 扣 4、1→2 扣 10、2→3 扣 20、3→4 扣 35、4→5 扣 60（累计 129）；5★ 无下一星。结算返回的 `MetaSettlementResult.tokenAward` 供 SCR-09 展示，教学/离局/重复结算保持零产出或不可见语义。
- 测试：`tests/meta.test.mjs` 覆盖兵种扣兵符、武将扣对应武将碎片且互不影响、余额持久化、连点幂等、两类余额不足、非法目标、配置缺失与写档失败；`tests/d06-rules.test.mjs` 覆盖配置数值、0–5★ 战斗乘数与回放 openingSnapshot；`tests/save.test.mjs` 覆盖 0–5★/非负整数兵符校验与清档默认值。
