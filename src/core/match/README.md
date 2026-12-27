# C-09 回合状态机（AI 本地版）

纯逻辑、确定性、平台无关模块：`src/core/match/index.ts`。读取 E-06-C 冻结配置（`mode_params` / `economy_params` / `barracks` / `characters` / `units` / `generals` / `name_recipes` / `techs` / 战斗与地图表），复用 C-04 兵营资源事务、C-05 战斗模拟、C-07 科技与 E-07 独立随机流。本模块只实现 AI 本地对局状态机、计时、锁定、超时原子提交、战斗衔接与异常退出；不实现 AI 决策（C-08）、页面渲染（B-13/B-14/B-15）、局外奖励/战绩写盘（C-10）或回放文件持久化（C-11），不包含真人联机/断线恢复分支。

## 入口

```ts
import { createMatch, createMatchConfig } from "./src/core/match/index.ts";

const config = createMatchConfig(tables); // 校验 15s / 2s / 13s / 130 tick / 12 轮 / 科技回合数 3（3/6/9）
const match = createMatch({
  tables,
  matchSeed: 20261219,
  playerSelectedGenerals: ["gen_guanyu"], // 省略时双方默认取配置首个启用武将
  aiSelectedGenerals: ["gen_guanyu"],
  playerUnitPool: [], // 生产存档应传玩家固定的 6 个兵种；空仅兼容旧回放全 9
  // aiUnitPool 省略时由 AI 已选武将阵法的 required_unit_id（兼容旧 required_tag）推导；显式 [] 用于旧行为/旧回放全 9
  onEvent: (event) => {}, // 可选：phase/round_start/order/lock/reveal/battle/settled/aborted/app_hide/app_show
});

match.start(0);            // MatchInit -> RoundStart -> Prep；所有时间均为毫秒且单调递增
match.update(30000);       // 推进真实时钟并处理到期状态（超时锁定、战斗结束、下一轮；F-16 无 reveal 等待）
const publicSnap = match.getState();
const playerView = match.getSideState("player");
```

`start(now)` / `update(now)` / 所有动作的 `now` 为同一对局时间轴上的毫秒值；禁止时间倒退。`now` 只由调用方传入，模块内不读取墙钟、`Date.now` 或宿主随机。双方抽字均使用各自 `SideResourceState.unitPool`：玩家空池=全部 9（旧回放兼容），非空须恰为配置固定池 6 个兵种；AI 未显式传入时按所选武将阵法 `required_unit_id` 并集（兼容旧配置的 `required_tag` 标签阵位）在 `units` 配置顺序中推导，不受玩家固定 6 限制；`aiUnitPool=[]` 强制全 9 以兼容旧回放。

## 顶层状态机

`match_init → round_start → prep → (lock_wait →) battle → round_check → (round_start | settle)`；`prep/lock_wait/battle/round_check/match_init` 可 `abort → settle`。`settle` 为终态。F-16 起不再进入 `reveal` 阶段（等待 0ms、不展示结果），`reveal` 仅保留在类型/事件兼容中。

- `start(now)`：`match_init → round_start → prep`，首轮按 C-04 初始值发 24 金（`8+16`），兵营不补字，田位空；第 2 轮起调用 C-04 `advanceRound` 发 16 金 + C-07 军费加成并结算到期屯田产粮。
- 科技轮（第 3/6/9 轮，共 3 个科技回合）在 `round_start` 为双方各自用独立 `player.tech` / `ai.tech` 流抽三选一；`prep` 内嵌科技面板，不额外计时。
- 玩家锁定后进入 `lock_wait`（`已锁定，等待对手`）；AI 锁定更早时全局仍保持 `prep`，玩家可用满剩余时间。AI 在 `lock_wait` 期间仍可继续备战与确认科技，玩家不可再操作。
- AI 在玩家锁定（手动或超时）满 `AI_LOCK_DELAY_AFTER_PLAYER_MS=1000ms` 后才锁定；锁定后直接进入 `battle`（F-16：无 2s Reveal 等待、无结果面板）。`currentReveal` 摘要仍在进入战斗时记录在公开快照（`battle` 阶段可读），只含本轮新增部队/武将/已生效科技结果，不公开兵营/金币等私有状态。到达 `prep_seconds` 截止时先只结算玩家超时锁定并进入 `lock_wait`，AI 仍等待该 1 秒后锁定。
- 双方锁定后直接进入 `battle`，在进入时以 `CombatEngine.runRound({ round, finalRound: round >= roundsTotal })` 模拟本轮并保存逐 tick 结果；`battle` 阶段持续 `ticks × 100ms`（满 130 tick = 13 秒，破墙/判平提前结束）。未入场单位与待入场队列由 `CombatEngine` 跨轮保留。战斗页入场淡入是纯 UI 过渡，不计入 13s/130 tick、不阻断输入。
- `battle` 结束进入 `round_check`：`ongoing` 且未到第 12 轮则下一轮 `round_start → prep`；破墙/双墙同破/末轮比例结果进入 `settle`。
- 战斗结束后将阵亡单位从对应 `SideResourceState.units` 移除（C-04 `applyDeaths`，含武将保底计数重置），并把存活单位的 `status/cell` 从战场状态同步回资源状态；C-07 护盾剩余量同步回 `SideTechState`。

## 计时、超时与原子提交

- `prep_seconds=30`（现行配置，原 15 秒由后续变更调整）：`update(now)` 在 `now >= deadline` 时以截止时刻先结算玩家超时锁定（进入 `lock_wait`，AI 尚未锁定），到点后玩家不再接受新操作；AI 在玩家锁定满 1 秒后锁定并直接进入 `battle`，因此超时路径下 AI 锁定可落在截止点之后。
- 冻结配置：`reveal_seconds=2`（F-16 起仅作兼容配置值保留，状态机不等待）、`battle_max_seconds=13`（130 tick × 100ms）、`rounds_total=12`。`getConfig()` 暴露解析后的实际值，`createMatchConfig` 对偏离规格的配置直接抛 `MatchConfigError`。
- 提前锁定 `lock(side, now)`、玩家超时锁定与 AI 延迟锁定走同一原子路径：先对未确认科技执行 `commitPendingTechAndApplyResources`（有暂选取暂选，无暂选取默认项；已确认则不重复应用），再写入已确认订单、锁定标记并进入 `lock_wait`/`battle`。科技与锁定在同一个同步方法内一起生效，不存在半提交状态。
- 超时锁定订单 `timeoutLock=true`（玩家超时锁定，以及 AI 延迟锁定发生在 15 秒截止点之后时）；使用默认项时科技/锁定订单 `defaultChoice=true`，使用暂选时 `false`。`confirmTech(side, optionId?, now)` 立即应用并记录 `tech_confirm`，已确认后再次调用或锁定均不重复应用。
- 关闭科技面板由 B-12/C-07 的 `panelClosed` 处理，不改变本模块的暂选/超时规则与计时。

## 前台/后台与杀进程

- 普通 AI 局切后台、锁屏、来电**不暂停倒计时**：`onAppHide(now)` 只记录隐藏状态；`onAppShow(now)` 按真实经过时间调用 `update(now)` 补结算超时、公开、战斗与后续轮次（不会从后台墙钟插值或跳过 tick）。若返回时玩家已锁定且 1 秒延迟已满，AI 在返回时刻锁定并直接进入 `battle`（F-16：无 reveal 等待，完整 13s 战斗从该时刻开始）。
- `handleProcessKilled(now?)` / `abort("process_killed", now)`：本局作废，`settle` 结果为 `outcome="aborted"`、`abortReason="process_killed"`、`rewardsEligible=false`、`countsStats=false`、`writesFirstWin=false`、`resumeOnNextLaunch=false`；不自动恢复该局。
- `abort("quit"|"exception", now)` 用于主动退出确认后或异常退出：同样不发奖、不计战绩、不写首胜、不清养成；结果为 `aborted`。`settle` 后再次 abort/动作返回 `MATCH_ENDED`。
- 首版本模块不提供对局存档恢复入口；杀进程后下次启动回主界面由 B-01/宿主路由承接。

## 动作、订单与可见性

- 备战事务：`recruit(side, now)`、`deploySlot(side, slotIndex, now)`、`recruitFarmer(side, charSlotIndex, farmSlotIndex, now)`、`refreshSlot(side, slotIndex, now)`。全部先校验阶段/锁定/资源再原子修改，失败不扣金/字、不入订单；随机抽字分别使用 `player.draw` / `ai.draw` 独立流。
- 已确认操作写入与 E-07 `ReplayOrder` 结构兼容的 `MatchOrder`（`side/round/phase/tick/seq/confirmSeq/action/payload/timeoutLock/defaultChoice`）：`seq` 全局递增，`confirmSeq` 每方严格递增，`round` 不递减，`payload` 为 canonical 可序列化值。锁定/超时的科技确认与锁定各自入有序记录，进入战斗时按 `roundTechCommit` 汇总结果。
- `getState(now?)` 返回公开快照：阶段、回合、倒计时、双方锁定/超时标记、双方城墙/护盾、公共战场单位、`reveal` 摘要（仅 `battle` 阶段；F-16 无独立 reveal 阶段）、终局结果、阶段转移与订单数；**不包含双方兵营/金币/科技选项**。
- `getSideState(side, now?)` 返回该方公开信息 + 私有资源/科技/科技选项/可操作标记；UI 只能读取 `player`，C-08 AI 只读取 `ai`。`getSideResourceState(side)` / `getSideTechState(side)` 为底层只读访问器，供 AI 控制器、C-10/C-11 与测试使用，不得暴露给 UI 或对手决策逻辑。
- `getRevealSummary()`：当前/最近一次公开摘要（每方本轮新增 `units`、`generals`、`tech` 结果，不含操作过程与私有兵营）。`getBattleRecord(round?)` 返回真实战斗记录（含逐 tick `CombatTickResult`、`CombatRoundResult` 与摘要）。`getOrders()` 返回订单副本。

## 终局结果

`getResult()` / `getState().result` 在 `settle` 非空：

- 正常结束：`outcome` 为 `player_win` / `ai_win` / `draw`，`reason` 取 `CombatRoundResult.reason`（`wall_broken` / `double_wall` / `final_ratio` / `ratio_draw`；异常 `ongoing` 兜底 `tick_limit`）。`rewardsEligible`、`writesFirstWin` 仅 `player_win` 为 true；`countsStats=true`；`resumeOnNextLaunch=false`。
- 退出/杀进程：`outcome="aborted"`，`winner=null`，`reason` 为 `quit` / `process_killed` / `exception`，`aborted=true`，`announcements/rewards/stats/firstWin` 均为 false。C-10 根据这些标记决定落盘与结算幂等。

## 与下游衔接

- **C-08 AI**：读取 `getSideState("ai")`，通过 `recruit/deploySlot/recruitFarmer/refreshSlot/confirmTech/setProvisionalTech/lock("ai", now)` 操作；可自行决定 AI 锁定时机（提前锁定或等待超时），禁止读取 `player` 私有状态。运行时宿主可用 deferred 端口吞掉 AI 提前锁定，由 C-09 在玩家锁定 1 秒后自动锁定 AI。
- **C-10**：监听 `settled` 或 `getResult()`，使用 `rewardsEligible/countsStats/writesFirstWin` 与 `round`、订单做幂等结算；中途退出/杀进程无奖励不计战绩。
- **C-11**：用 `getOrders()` + `matchSeed` + 配置版本/摘要 + 开局快照组成回放；`getBattleRecord(round).ticks` 可逐 tick 比较摘要与事件。
- **B-13/B-14/B-15**：B-13 使用 `phase=lock_wait`、`getState()` 锁定/倒计时（F-16 无 `reveal` 页面态与结果展示）；B-14 使用 `getBattleRecord().ticks` 与 `battle` 阶段剩余时间；B-15 使用 `getResult()`。B-11/B-12 可逐步改为调用本模块事务接口，避免页面独立维护锁定/计时。

## 验证

`node --test tests/match.test.mjs` 覆盖 TC-TECH-01、30s 备战/13s 战斗/130 tick、F-16 无 reveal 等待（AI 锁定 1s 后直接战斗且与显式锁定同刻订单/战斗摘要一致）、状态转移、提前锁定原子提交与资源效果、已确认科技不重复应用、暂选/默认超时、AI 先锁/玩家锁定等待、12 轮完整对局、主动退出与杀进程、前后台补结算、备战事务与订单回放校验、公开/私有可见性、固定种子确定性。

## 已知边界

- 未实现 AI 决策策略（C-08）、UI 页面与渲染（B-08/B-13/B-14/B-15）、局外奖励/战绩持久化（C-10）、回放文件/A-B 槽整合（C-11）与抖音真机验证（E-09）。
- 教学局不限时未纳入本模块（B-16 教学脚本按独立计时/步骤推进承接；如后续需要可由 B-16 扩展配置并复用状态机）。
- 不包含真人匹配、断线恢复、服务端超时权威提交或跨端同步；`resumeOnNextLaunch` 首版恒为 false。
- 首版 `mode_params.prep_seconds` 等严格按 15/2/13 校验；若设计变更需先更新配置并经变更确认，不得静默放开。
