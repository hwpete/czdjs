# C-04 兵营与资源系统 · 验证记录

- 日期：2026-12-19
- 负责人：小程序开发工程师（Agent）
- 工单：JYKJ-58 / C-04（父任务 JYKJ-44 CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / 配置版本 `2.0.0`
- 设计依据：系统设计 v2.0.1 §3、§6；开发规格 v2.0.1 §6.6/§8.10/§8.9.1；数据文档 v2.0 D7/D10；验收用例 v2.0.1 §G（TC-BAR/TC-PITY/TC-FARM/TC-FOOD/TC-DROP）

## 结论

通过（本地纯逻辑单测与构建校验）。已实现兵营与资源核心：兵营固定 12 格唯一持字区、征兵 4 金、单张置换 4 金、逐字权重 16/8/4、姓名软保底 K=6、农字招农、粮食双值/产粮/容量科技效果、已集成武将自动合成与出战、武将容量与出生队列、阵亡释放；失败均在抽样前返回且不修改状态/不消耗随机。未做真机/抖音开发者工具 UI 验证（C-04 为纯逻辑层，无平台行为；UI/触控由 B-10/B-11 承接）。

## 交付物

- `src/core/barracks/index.ts`：配置读取与校验（`createBarracksConfig`）、初始状态（`createSideResourceState`）、征兵/置换/出战/招农/自动合成/武将出生/阵亡/回合推进/科技资源效果、有效池与保底触发计算。
- `src/core/barracks/README.md`：下游（B-11/C-06/C-08/C-09/C-10）调用接口与边界约定。
- `src/core/drops/index.ts`：掉落配置定点权重还原与归一化辅助（TC-DROP-01 口径；实际掉落发放在 C-10 接入）。
- `tests/barracks.test.mjs`：20 项 node:test 单测。
- `package.json`：`test:unit` 纳入 `tests/barracks.test.mjs`。
- `scripts/build-test-map.mjs`、`tests/case-map.csv`：登记本单已覆盖/部分覆盖用例与证据路径。
- `evidence/c04/verification.md`：本记录。

## 命令与实际结果

| 命令 | 退出码 | 实际结果 | 证据位置 |
|---|---:|---|---|
| `node --test tests/barracks.test.mjs` | 0 | tests 20, pass 20, fail 0 | 终端输出 |
| `npm.cmd run typecheck` | 0 | 零错误 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0，35 artifacts） | 终端输出 |
| `npm.cmd run test:unit` | 0 | tests 110, pass 110, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 126, pass 126, fail 0 | 终端输出 |
| `npm.cmd run test:map:build` | 0 | WROTE tests/case-map.csv（244 rows：113 TC + 131 UI-AC） | `tests/case-map.csv` |
| `npm.cmd run test:map` | 0 | PASS（244 rows：113 TC + 131 UI-AC） | `tests/case-map.csv` |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，1569109 bytes，sha256 `6e31c195…9f30d9`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files，1569109 bytes，sha256 `6e31c195…9f30d9`） | `dist/meta/package-report.json` |

## 验收用例映射

| 用例 | 结果 | 证据（`tests/barracks.test.mjs`） |
|---|---|---|
| TC-BAR-01 / TC-BAR-09 | 通过（本地单测） | 初始 12 空槽全可用、农场 4 位、状态无 candidate_slots/inventory/存字接口；广屯仅加田位不改兵营槽 |
| TC-BAR-02 / TC-BAR-05 | 通过（本地单测） | 回合推进不补字、未用字原槽保留并在下轮可出战；金币首轮 58、10 轮总量 310（无消费基线下） |
| TC-BAR-03 | 通过（本地单测） | 征兵扣 4 金入最小空槽；12 格满报 `BARRACKS_FULL`，金币与真实随机流 draws 均不变 |
| TC-BAR-04 | 通过（本地单测） | 兵种字出战 0 金、`food_slot=1`、`pending_entry`；12 个单位同时确认无硬上限；阵亡释放 food_used 不回退容量 |
| TC-BAR-06 | 通过（本地单测） | 农字 0 金招农；未集成姓名单击 `NAME_INCOMPLETE` 不扣费；第二字自动合成 0 金；齐名后可单击已集成武将 0 金出战占粮 2；重复字取最小槽 |
| TC-BAR-07 | 通过（本地单测） | 置换固定 4 金、可抽回同字、空槽 `EMPTY_SLOT`、缺金不消耗随机且不改状态；模块无丢弃接口 |
| TC-BAR-08 | 通过（本地单测） | 缺金/满营/空槽/粮不足/田位满/容量满/非 prep 阶段均失败回滚，真实随机流 draws 不变，字/金/食物占用保持 |
| TC-BAR-10 | 通过（本地单测） | 同名已激活不可再召 `DUPLICATE_GENERAL` 且卡不消耗；阵亡后姓名重新进入有效池；容量满 `GENERAL_CAPACITY_FULL` 卡保留 |
| TC-BAR-11 | 部分覆盖（本地单测） | 状态仅含 `barracksSlots[]`（无 candidate/inventory 字段）、`toReplayBarracks` 仅导出槽位；同 seed 抽字序列/状态/RNG 快照一致；正式回放与存档写盘整合归 C-11 |
| TC-BAR-12 | 通过（本地单测） | 全部 characters/units `cost_gold=0`；征兵/置换 4 金取自己方配置；出战/招农 0 金不扣金；篡改成本或权重配置会被拒绝 |
| TC-BAR-13 | 核心逻辑覆盖；UI/触控待 B-11 | 本单覆盖单击语义（兵种字/已集成武将出战、农字招农、未集成只返回缺字、自动合成、空槽不可置换）；400ms 长按/松手扣费/触控热区与状态帧由 B-11 验证，`case-map` 中该用例仍归 B-11 |
| TC-BAR-14 | 通过（本地单测） | 有效池逐字符条目：兵种字 16×4、姓名 8×2（单将）/8×4（双将）、农字 4；总权重按有效池实时变化，非先类别后抽字 |
| TC-BAR-15 | 通过（本地单测） | 未齐姓名占槽；无免费清槽；齐名自动合成释放一槽；仅 4 金置换可移除不需要牌；多余同字保留占槽 |
| TC-BAR-16 | 通过（本地单测） | 部署区最前两行：己方 row25–26、敌方 row3–4；按 col 升序、同列 row 升序取空格；无空位保持 `awaiting_spawn` 等待重试；武将不走内入场格队列 |
| TC-PITY-01 | 通过（本地单测） | 连续 6 次征兵未出该将姓名后，第 7 次直接触发保底，必出缺失高分字（同权按 char_slot 升序），常规随机流 draws 不增加；命中后计数归零；多将同时达 K 按已选顺序逐个触发；已持有首字时只保底缺字 |
| TC-FARM-01 | 部分覆盖（本地单测） | 核心：基础 4 田位、广屯追加最多到 7 位、农夫不进入 units/不占 food_used、不产生可攻击单位；城墙下 UI 条带显示与四态归 B-10 |
| TC-FARM-02 | 部分覆盖（本地单测） | 核心：双方各自独立状态、敌方农场不写入任何共享结构且不占 food/单位；界面不显示敌方屯田与公开信息过滤归 B-10 |
| TC-FOOD-01 | 通过（本地单测） | 每产粮位每周期 `+8` 只加 `food_capacity_current`；招募后下轮首次产粮；2 位产粮 +16；接近 cap 时 applied/overflow 正确、cap 不变 |
| TC-FOOD-02 | 通过（本地单测） | `food_cap_add` 同时加当前与上限（含满仓时 60→66/66）；`farm_yield_add` 只改每产位产量，产出只加当前容量；阵亡释放占用不回退容量 |
| TC-DROP-01 | 已覆盖（本地单测，配置口径） | 运行时定点权重 0/500/300/60/50/50/40 还原为 0/0.5/0.3/0.06/0.05/0.05/0.04；`drop_bonus_chance=0.30`、`drop_bonus_count=1`；归一化概率与旧整数比例一致且权重 0 的关羽不参与；实际掉落发放/首胜归 C-10 |

## 实现口径与待确认说明

- 自动合成位置：设计未指定合成后整名卡落在哪一槽。本单采用确定性规则「取配方所消耗槽的最小槽 ID 放整名卡，其余消耗槽清空」，与「同一配方字取最小槽 ID」一致；多余重复姓名/字仍在原槽。需 B-11 视觉确认是否与「已合成角标在红框内」位置预期一致（不阻塞功能验收）。
- 软保底计数仅在征兵抽字更新（置换不计数、不重置），与 §10.2「仅统计征兵抽字」一致；武将在卡/在场/待入场/排队期间其姓名字不在有效池，计数保持 0，阵亡后从 0 重新累计。
- `farm_yield_per_tick`、`farmer_cap` 在冻结配置 2.0.0 的 `unconfirmed.json` 中为 `includedInRuntime=false`，本单按数据文档 v2.0 D7/D10 明定值 8 / 基础 4 + 广屯 tier（上限 7）作为缺省读取；若后续配置把它们纳入运行时，将优先使用配置值。
- 武将容量初值 3 按系统设计 §3.1 补充与附录 A.1 读取（配置表未提供 key 时默认 3；如提供 `mode_params.general_capacity` 则优先）。
- 农夫/敌方农场无“公开信息”输出接口，仅各自持有独立状态；真正的公开视图过滤由后续联机/战斗/页面层按 D10 处理。

## 未验证项与剩余风险

- 未执行抖音开发者工具/真机验证：本单是平台无关纯逻辑模块，未接入 UI 页面、Canvas 渲染、触控 400ms 长按或音频频效；B-10/B-11/后续 C-05/C-06/C-07/C-09 集成后再验证。
- TC-BAR-11 的完整回放夹具/存档 A/B 槽接入未做（由 C-11 承接）。
- TC-BAR-13 的 UI 触控与 400ms 阈值未做（由 B-11 承接）。
- TC-FARM-01/02 的屯田 UI 条带、敌我可见性与四态渲染未做（由 B-10 承接）。
- 无服务端/网络/支付/云存档实现；首版仅 AI 本地对局、抖音小游戏。
- 当前工作区包含阶段 4 其它并行子单改动；本单未提交 Git，待父任务 JYKJ-44 复核后统一提交。
