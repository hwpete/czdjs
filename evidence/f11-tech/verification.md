# F-11 战斗中科技：端到端生效核对与战斗页展示

## 变更摘要

1. **运行时科技面板自动弹出（`src/game/runtime.ts`）**
   - 第 3/6/9 轮进入备战且玩家存在科技 `techOffer` 时，每轮首次自动打开 SCR-06 科技三选一面板；关闭后不重复自动弹出，不阻塞备战；超时/提前锁定仍由对局状态机原子提交暂选/默认项。
2. **战斗记录携带本回合科技快照（`src/core/match/index.ts`、`src/core/battle/index.ts`）**
   - `BattleRecord.tech` 记录己方完整已选科技（含效果类型/数值/适用对象）与对手公开信息（仅名称/阶级/方向，不含效果数值）。
   - 单位详情 `OVL-02` 新增「科技」行，显示来源科技名、阶级与数值（如「铁壁 1阶 生命 +12%」）；仅己方单位展示，对手不继承己方科技加成。
3. **战斗页 HUD 与只读科技列表（`src/view/pages/battle.ts`）**
   - 顶栏新增「已选科技 N」chip；点击打开页内只读弹层（复用 SCR-05i 的 `buildSelectedTechViews` 内容与视觉令牌），列出己方完整已选科技及对手仅公开的已选名称，不展示对手效果数值；不新增页面栈，不暂停战斗计时，不改变缩放/平移，不误触单位选择；close 按钮/×/遮罩/系统返回均关闭并回到战斗。
   - 城墙带展示「护盾 剩余/上限」；选过 `wall_shield_add` 后可见，未选时不占位。
4. **回放摘要与重放修复（`src/core/replay/index.ts`、`src/core/replay/match.ts`）**
   - `ReplaySummary.techSelections` 从 `tech_confirm` 订单提取双方已选科技摘要；同步更新金样回放夹具 `expected.summary.techSelections=[]`。
   - 修复重放执行器对 `tech_confirm` + `trigger=lock` + `usedDefault=true` 的订单错误预置暂选导致 `usedDefault` 不一致（回放订单不匹配）的缺陷：默认项锁定不再调用 `setProvisionalTech`。

## 行为/数值核对（规则与配置表未改）

| 项 | 基线 | 变更后/证据 |
| --- | --- | --- |
| 科技触发轮次 | 第 3/6/9 轮 | 不变；真实对局 E2E 确认第 3 轮进入自动弹出（`tests/flow-e2e.test.mjs`、`tests/tech-battle-e2e.test.mjs`） |
| 刀盾兵 HP（铁壁 `tech_m2_t1`, hp_pct=120） | 120 | 134（`floor(120*1120/1000)`），玩家/敌方均实测；既有单位上限刷新、新单位满血 134 |
| 长枪兵攻击（锋矢 `tech_m3_t2`, attack_pct=140） | 12 | 13（`floor(12*1140/1000)`） |
| 瓮城护盾（`tech_d2_t1`, wall_shield_add=500000） | 0 | 500/500；重复确认不叠加以致 1000，城墙受击按 `shieldAfter=max(0, shieldBefore-absorbed)` 结算 |
| 军费（`tech_g3_t1`, gold_per_round_add=3000） | 基础 +16/轮 | 确认当轮不扣金，下一回合金币增量为 16+3=19 |
| 重复确认/重复锁定 | — | 第二次 `confirmTech` 返回 `applied=false, alreadyConfirmed=true`，不产生重复 `tech_confirm` 订单 |
| AI 科技 | — | 种子 14：AI 经正常 action port 选择 `tech_m2_t1`（rule=tech_main_unit），敌方刀盾兵 `maxHp=134` |

## 测试与证据

- 新增 `tests/tech-battle-e2e.test.mjs`（8 用例）：玩家 hp_pct 真实对局生效、护盾科技单次提交与城墙状态/吸收不变量、军费科技下回合生效、AI 科技生效、战斗引擎 attack_pct/hp_pct 属性变化、回放摘要含已选科技且两次重放一致、战斗页科技 chip/只读弹层/不暂停/不误触/关闭返回/信息边界、城墙护盾显示与 OVL-02 科技加成行。
- 更新 `tests/flow-e2e.test.mjs`：适配第 3 轮自动弹出 SCR-06，并验证真实对局中打开、选卡、确认、关闭后继续备战。
- 渲染证据（`scripts/render-f11-tech-evidence.mjs`，`evidence/f11-tech/`）：
  - `SCR-08-tech-hud-shield.svg`：战斗 HUD「已选科技 1」+「护盾 500/500」，无暂停/倍速控件。
  - `SCR-08-tech-overlay.svg`：只读弹层列出己方「铁壁 1阶 生命 +12%」「适用对象：刀盾兵」与敌方「扩军 T1 · 仅显示已选名称」，计时继续推进。
  - `SCR-08-tech-unit-detail.svg`：单位详情含「铁壁 1阶 生命 +12%」。
  - `render-summary.json`：3 个场景全部 `checks` 为 true。
- 执行记录（本机 Windows PowerShell）：
  - `npm.cmd run typecheck`：通过
  - `npm.cmd test`：521 / 521 通过，0 失败（基线 513，新增 8）
  - `npm.cmd run build:douyin`：PASS（72 files, 2,700,648 bytes, package sha256 `321a97187638f3459c558c0b4fbddd21e7dea2e165c818e74d80bd3c651acee4`）
  - `npm.cmd run package:check`：PASS（同包体摘要）
  - `npm.cmd run assets:check`：PASS（49 resources）

## 补充修复（2026-12-22，反馈「选择科技后不能关闭科技弹框」）

- 原因：SCR-06 科技弹框关闭入口只有顶栏 ×；选中/确认科技后，点面板外遮罩无响应；慢按（≥400ms 被识别为 longPress）命中 × 也不关闭。
- 修复：`src/view/pages/tech.ts` 面板外点击/慢按也走 `doClose("close")`（不确认、不放弃、不重置计时，暂选/已确认状态保留）；`src/view/pages/tech-readonly.ts` 与战斗页只读科技弹层同样兼容 longPress 关闭路径。
- 回归：`tests/tech-ui.test.mjs` 新增「暂选后点遮罩关闭」「确认后慢按 × 关闭」；`tests/flow-e2e.test.mjs` 真实对局确认科技后改为点击面板外关闭并断言返回备战。
- 本机 `npm.cmd test` 535/535 通过；`typecheck` / `build:douyin` / `package:check` PASS（72 files, 2,711,961 bytes, sha256 `71774e5a31d36a46518c51a7d7c0394c9e6a1958f7bb279d5a644f1d8cb2433a`）。

## 未验证项 / 风险

- 抖音开发者工具与真机实际观感未采集：科技弹层在小屏/胶囊避让下的可读性、点击热区手感、低端机战斗页每帧叠加只读弹层的帧率、护盾显示在真实对局受击掉盾时的动态刷新观感。
- 真机对局中 AI 第 6/9 轮科技自动选择与战斗表现未真机复现；单测覆盖 AI 第 3 轮选择与生效。
- 第 3 轮攻击类科技 tier1（+8%）受整数向下取整影响，对当前可适用的弓兵/长枪兵（攻击 10/12）不产生整数攻击变化；本轮未改数值规则，测试用 tier2（+14%）验证 attack_pct 生效，如认为 tier1 应有可感知变化需走数值变更确认。
