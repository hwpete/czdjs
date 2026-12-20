# B-18 主流程端到端接线验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-89（B-18，父任务 JYKJ-44 / CZDJS-0008，阶段 10）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `1b3023f`
- 范围：仅 AI 本地对局、仅抖音小游戏；未接网络 / 服务端 / 账号 / 支付 / 广告 / 云存档；未改玩法数值、配置表语义、存档 schema 与已批准 UI。

## 结论

主流程已在 `src/main.ts` 真实运行时接线，本地端到端自动测试与全量门禁通过；抖音开发者工具与真机画面/触控/音频/性能仍未验证，交 E-09 / T-01。

- 首启空存储 → `SCR-00` 启动加载 → `SCR-11` 强制教学 6 步（进度写 C-10）→ 主界面 `SCR-01` → `SCR-04` AI 匹配 → `SCR-05` 备战（B-10/B-11，操作走 C-09/C-04 事务）→ 第 3/6/9 轮 `SCR-06` 科技三选一（C-07/C-09 共享 15s 与原子提交）→ `SCR-07` 锁定等待/公开 → `SCR-08` 战斗（C-05/C-06 驱动，13s/130 tick）→ `SCR-09` 结算（C-10 `settleMatch` 幂等发奖/解锁/战绩）→ 再来一局 / 返回主界面 / 去图鉴。
- `seed=20261220` 的端到端对局以 `player_win` 结算：首胜/战绩 `matches_played=1, wins=1`，碎片 `fragmentsEarned=3`，第 3 轮科技页已打开并确认；重复进入同一结算返回 `duplicate=true` 且碎片/胜场不变。
- 系统返回键在局内由 `platform.lifecycle.onBack → app.back()` 进入当前页面返回流程；备战页系统返回打开 `SCR-13` 退出确认，确认后 `C-09 abort("quit")` → `SCR-09` 离局（无奖励、不计战绩、不改碎片与养成），返回主界面正常。
- 音频首手势门禁已接入（首次 touch 前 `unlocked=false`，主界面点击后 `true`），核心事件已接 A-02 音频/振动接口：招募、出阵、换字、科技、锁定、回合开始、战斗开始、结算 stinger、退出确认；设置偏好变更同步 `audioService` / `vibrationService`。
- 音效/振动在本地假平台下只验证调用与降级不抛错，真实抖音音频播放、振动、后台恢复与真机性能未验证。

## 变更范围

新增：
- `src/game/runtime.ts`：单一对局会话与页面路由（启动/教学/主界面/匹配/备战/科技/锁定公开/战斗/结算/再来一局/返回主界面/图鉴/设置）、C-08 AI 驱动（AI 回合演练 + 延后锁，等待帧由 B-13 600ms 自动锁触发）、C-09 前后台与系统返回接入、C-10 幂等结算、A-02 音频/振动事件接线、可注入 `now/scheduler/resources/saveStore` 的运行入口。
- `src/game/adapters.ts`：`createMatchTechSession`，把 B-12 `TechSession` 接口桥接到 C-09/C-07 权威科技状态与事务。
- `tests/flow-e2e.test.mjs`：2 项端到端用例（首启全流程 + 重复结算/再来一局/去图鉴/返回主界面；系统返回退出不计奖）。
- `evidence/b18/verification.md`（本文件）。

修改：
- `src/main.ts`：改为创建平台/资源/存档/校验配置并启动 `createGameRuntime`；保留 `__bootPage__` / `__homePage__` / `__matchPage__` / `__tutorialPage__` / `__prepPage__` / `__techPage__` / `__revealPage__` / `__battlePage__` / `__resultPage__` / `__gameAutomation__` 以及抖音入口装配。
- `src/view/pages/prep-actions.ts`：`PrepSessionOptions` 增加可选 `match` / `matchSide`；提供 match 模式时 B-11 页面动作经由 C-09 对局事务（`recruit/deploySlot/recruitFarmer/refreshSlot/lock`），场景倒计时/墙血/回合从 C-09 读取；未传 `match` 时保持原有本地模式行为不变。
- `esbuild.config.mjs`：开启 `minifyWhitespace: true`。原因：接线后主入口需要打包全部已交付页面，未压缩 `game.js` 为 1,661,211 bytes，超过 F-01 已批准的 1,500,000 bytes 代码分类预算；仅压缩空白后为 1,158,739 bytes，预算值与业务代码不变。
- `tests/boot.test.mjs`、`tests/confirm.test.mjs`、`tests/home.test.mjs`、`tests/matchmaking.test.mjs`：入口校验随 `main.ts` 拆分到 `src/game/runtime.ts` 更新断言；移除已过时的 `route=SCR-05 pending B-13/B-14 integration` 断言。

未修改：`src/app/*`、`src/view/ui/*`、`src/view/pages/{prep,tech,tech-readonly,lock-reveal,battle,result,home,tutorial,match,settings,profile,dex,loadout,confirm}.ts`、`src/core/*`、`src/platform/*`、`src/assets/*`、`config/*`、`scripts/check-package.mjs`、预算数值。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `npm.cmd test` | 0 | tests 449, pass 449, fail 0（含 `tests/flow-e2e.test.mjs`） | 终端输出 |
| `node --test tests/flow-e2e.test.mjs` | 0 | tests 2, pass 2, fail 0 | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2615085 bytes, package sha256 `c88fa173bf1664fe734bd5777c6c1b946aeb16e06f3e1acd704fa4807410e2f1`） | `dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS；code 1,158,739 / 1,500,000 B；config 132,316 / 200,000；image 348,682 / 1,500,000；audio 975,348 / 1,024,000；总包 2,615,085 B ≤ 4 MiB 首包/20 MiB 总包 | `dist/meta/package-report.json` |

## 端到端用例覆盖

| 用例 | 覆盖路径 | 关键断言 | 结果 |
|---|---|---|---|
| 首启全流程 | 空存储启动 → `SCR-00` → `SCR-11` 教学 6 步 → `SCR-01` → `SCR-04` 匹配自动进入 → 备战/科技/锁定等待/公开/战斗/结算 → 再次进入结算 → 再来一局 → 去图鉴 → 返回主界面 | 教学步骤写 `teaching.completed=true`；匹配后仅一个活跃 C-09 会话；`rounds` 覆盖第 1–3 轮；第 3 轮 `SCR-06` 已打开并确认；`seed=20261220` 结算为 `player_win`，`settlementApplied=true`、`fragmentsEarned=3`、`meta={matches_played:1,wins:1}`；重复结算 `settlementDuplicate=true` 且碎片/胜场不变；`openDex` 进入 `SCR-03` 并可返回；`clickReplay` 回 `SCR-04` 并创建新 `matchId`；无未捕获错误 | 通过 |
| 中途退出不计奖 | 空存储启动 → 教学完成 → 进入对局备战 → 系统返回键 `SCR-13` 退局确认 → `SCR-09` 离局结算 → 返回主界面 | 覆盖层弹出且系统返回由当前页消费；确认后 `outcome=aborted`、`stateId=SCR09-S03`、`settlementApplied=false`、`fragmentsEarned=0`；`meta` 与 `fragments` 相对开局前不变；`teaching.completed` 保留；返回主界面后会话清空、无未捕获错误 | 通过 |

## 未验证项与剩余风险

- **抖音开发者工具 / 真机未验证**：当前本地环境无抖音开发者工具与真机；`dist/douyin/` 已重新生成，但真实首启加载速度、`tt.createImage` / 本地资源路径、胶囊安全区、字体替代、触控命中、帧率、音频实际播放、振动与前后台切换未采集。
- **真实音频/振动播放**：本地仅验证 A-02 接口调用、首手势解锁与降级不抛错；实际播放失败降级、系统静音键、后台恢复由 E-09 真机确认。
- **前后台/杀进程**：运行时已接 `match.onAppHide/onAppShow` 与页面 `onPause/onResume`；杀进程作废对局由 C-09 单测覆盖，未在真机验证。
- **科技超时原子提交的端到端画面**：C-09/C-07 单测覆盖 15s 超时默认/暂选原子提交；端到端用例覆盖 B-12 确认与锁定原子提交，未单独模拟科技页打开时 15s 超时画面跳转。
- **等待帧与 AI 节奏**：AI 在每轮备战开始执行决策，锁请求延后至玩家锁定后由 B-13 的 600ms 自动锁触发；端到端用例经过 `SCR-07` 等待/公开两态，但未核对不同档位或长时间等待的体验。
- **包体构建策略**：为控制在已批准 1,500,000 B 代码预算内，仅开启 esbuild `minifyWhitespace`；如后续要求保留可读产物，需重新评估预算或拆包。
- **真机/开发者工具与发布前检查**：交 **E-09（JYKJ-85）** 复测并记录；阶段 11 **T-01（JYKJ-86）** 仍需按流程启动。

## 回滚方式

- 回退 `src/main.ts` 到 `1b3023f` 版本并删除 `src/game/`、`tests/flow-e2e.test.mjs`、`evidence/b18/`；回退 `src/view/pages/prep-actions.ts` 的 `match`/`matchSide` 可选分支；回退 `esbuild.config.mjs` 的 `minifyWhitespace` 并恢复对应测试断言。
- 无配置表、存档格式、玩法数值变更，回滚不涉及数据迁移。
