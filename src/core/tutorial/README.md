# B-16 教学页（SCR-11a/b）接口说明

`src/core/tutorial/index.ts` 提供固定脚本 6 步教学流程，确定性、平台无关，复用 C-04 兵营/资源事务、C-05 战斗模拟（入场/行军/成阵/攻墙）、C-06 真实阵法配置（`form_qinglong` / 半径 3 hex）、`zhexiaMap` 固定地图与冻结配置表。

## 入口

```ts
import { createTutorial } from "./src/core/tutorial/index.ts";

const tut = createTutorial({
  tables,
  mode: "forced",              // forced=首局强制；replay=重看（可跳过）
  initialCompletedSteps: [],   // forced 续教时传存档 teaching.completed_steps
  onStepComplete(step) {},     // 每步完成写本地存档（C-10 completeTeachingStep）
  onEvent(event) {},
});

tut.getState();  // 快照：step/topChip/banner/barracks/farmSlots/tokens/formation/enemy/notice/stats...
tut.update(100); // 推进 100ms（教学不限时，无倒计时；步骤 5 等锁定时不推进）
tut.clickCard(slotIndex); // 当前步骤高亮卡：刀/农/关羽/刀刀弓；用错只重试当前步骤
tut.clickLock();          // 步骤 5 锁定本回合，观察排位中 → 成阵生效
tut.clickRecruit();       // 非当前目标操作 → 重试当前步骤，不扣资源
tut.longPressSwap(slot);  // 同上（教学不允许换字）
tut.requestSkip();        // 仅重看：打开「建议完成教学」确认
tut.confirmSkip();        // 仅重看：跳过（不写普通进度、不发碎片）
tut.cancelSkip();
tut.pause();              // 强制/重看：暂停教学并返回主界面暂停态（进度保留）
```

## 固定 6 步（D-04 / U40）

| 步骤 | 脚本书写（免费入兵营） | 学员操作（R14） | 完成条件 |
|---|---|---|---|
| 1 征兵推进 | 刀 | 单击「刀」出战（0 金，占粮 1） | 刀盾入场且从己方入口推进 ≥2 hex |
| 2 招农产粮 | 农 | 单击「农」招农（0 金） | 田位出现开垦进度 |
| 3 拼名召将 | 关、羽 | 两字到位自动合成「关羽」，单击已集成关羽出战（0 金，占粮 2） | 关羽进入待入场或已入场 |
| 4 配齐编制 | 刀、刀、弓 | 三张兵种字分别单击出战（0 金），带到关羽 3 hex 内 | 三卡均已出战且关羽附近有 ≥2 刀盾 + ≥1 弓兵 |
| 5 成阵 | — | 点「锁定本回合」，观察「排位中 → 成阵生效」 | 青龙偃月阵生效且显示阵名 |
| 6 攻墙 | — | 观察推进到敌墙并攻击 | 出现攻城伤害或破墙结算 |

## 边界与口径

- **初始金币 24**：与普通局新首轮值一致（D-05，`8+16`）；脚本发字免费，所有教学操作 0 金；完成全程金币不减少；不消费局外资源/碎片/首胜、不计普通战绩、不发普通碎片；结算统计固定 `fragmentsEarned=0`、`firstWinConsumed=false`、`statsRecorded=false`、`externalResourcesConsumed=false`。
- **敌军波次**：第 1–4 步及第 5 步锁定前均不生成敌军；第 5 步成阵生效（`formed` 事件/状态）后才生成 2 名刀盾（`unit_daodun`）并开始推进；第 6 步完成于首次攻城伤害/破墙。
- **用错字重试**：点击非当前目标（空槽/其他按钮/非当前操作）只恢复当前步骤快照并提示「用错字：已重试当前步骤，不影响普通进度」；已完成步骤与本地存档进度不变、不调用 `onStepComplete`、不发碎片。
- **续教**：强制模式按本地存档 `teaching.completed_steps` 的连续前缀确定性重建前序步骤（卡字、屯田、出战单位、成阵/敌军状态），从第一个未完成步骤继续；前缀步骤不重复回调进度。
- **重看**：`mode="replay"` 从步骤 1 完整重看，顶栏「教学 N/6 · 重看」+「跳过」；点击跳转出「建议完成教学」确认（继续教学/跳过），跳过不发奖不写进度；强制模式 `requestSkip()` 返回 `SKIP_NOT_ALLOWED`。
- **首启/暂停路由**：页面只输出 `onPaused`/`onSkipConfirmed`/`onReturnHome`/`onExit`，由宿主 `src/main.ts` 接 SCR-00→SCR-11、主界面教程/继续教学、暂停回主界面 M11 及完成后回主界面解锁人机。
- **边界**：不接联网/服务端/微信/支付/广告/云存档；不读对手私有信息；未使用随机抽字（普通局逻辑不变）。

## 验证

```powershell
npm.cmd run typecheck
node --test tests/tutorial.test.mjs
npm.cmd test
node scripts/render-b16-evidence.mjs
```
