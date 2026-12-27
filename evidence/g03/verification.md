# G-03 / JYKJ-153 本地验证记录（含四轮跟进修复）

> 日期：2026-12-27（Asia/Shanghai）
> 范围：兵符/武将碎片升星入口与消费、星级每★ +4% 配置口径、图鉴/结算兵符展示；跟进修复（阵容滑动/间距/详情格式、图鉴 Tab 顺序与标签、星级成长文案、兵种面板覆盖原保存按钮、武将详情对齐图鉴、武将升星改用对应武将碎片、阵容列表生命值、图鉴士兵列表去属性值）。
> 约束：本记录只反映本地仓库、配置管线和 local fake platform 的实际结果；抖音开发者工具与真机均未验证。

## 配置与版本（当前分支）

- 数据源：`sys_design/字战三国_数据表_v2.0.xlsx`，SHA-256 `296ab06b5b40e2e5ba00716f90e57218b03439079b4a4b363493769963cb6262`。
- `configVersion`：`2.1.3`（包含 G-03 的 2.1.1 口径与 G-02 固定 6 兵种基线）。
- `contentDigest`：`119af1d0e463652a2710295584391da4309333397fb5ce7a2f5e8b349b9b4d1a`。
- G-03 进度表生成值：`star = 0/1/2/3/4/5`；`hp_pct = attack_pct = 0/4/8/12/16/20`；`upgrade_tokens = 4/10/20/35/60/0`。
- 验证公式：`floor(base * (100 + 4 * star) / 100)`，0–5★ 为 `×1.00/×1.04/×1.08/×1.12/×1.16/×1.20`。

## 实际验证命令与结果

| 命令 | 实际结果 |
|---|---|
| `npm.cmd run config:build` | `config:build PASS (config_version 2.1.3, 53 artifacts, content sha256 119af1d0e463652a2710295584391da4309333397fb5ce7a2f5e8b349b9b4d1a)` |
| `npm.cmd run config:check` | `config:check PASS (config_version 2.1.3, 53 artifacts, content sha256 119af1d0e463652a2710295584391da4309333397fb5ce7a2f5e8b349b9b4d1a)` |
| `npm.cmd run typecheck` | exit 0（无错误输出） |
| `npm.cmd test` | 615 tests / 615 pass / 0 fail |
| `npm.cmd run build:douyin` | PASS；81 files / 3,038,724 bytes；package sha256 `ee891f2615217b93f34efc648229f328ccf8e019d76620f7ea1426ef1690d10f` |
| `npm.cmd run package:check` | PASS；同一产物 81 files / 3,038,724 bytes |
| `node scripts/render-g03-evidence.mjs` | 通过；16 SVG + 16 PNG（750×1334）及 `g03-render-summary.json` |
| `node scripts/render-g02-evidence.mjs` | 通过；7 SVG + 7 PNG；兵种面板场景同步重出 |

说明：`npm.cmd test` 通过 Node 测试运行器启动子进程；受限环境直接运行时需在允许子进程的环境中执行，最终完整运行退出码 0。`config:build` / `config:check` 已确认生成物、版本绑定和摘要一致。

## 覆盖的验收点

- **配置与战斗**：`tests/d06-rules.test.mjs` 断言进度表 0/4/8/12/16/20 与 4/10/20/35/60/0；`tests/combat.test.mjs` 覆盖 0–5★ 乘数与 floor 取整、AI 默认 0★；回放测试断言 `openingSnapshot.player.stars` 记录并重演武将/兵种星级。
- **升星核心**：`tests/meta.test.mjs` 覆盖兵种按 `progression.tokens` 扣兵符、武将按 `fragments[general.unlock_fragment_id]` 扣对应武将碎片且互不影响（关羽 `frag_guanyu`）、逐级 4/10/20/35/60、累计 129、余额与星级持久化、确认/过期星/满星/两类余额不足/非法目标/配置缺失拒绝、写档失败保持 A/B 槽，以及同 `expectedStar` 重复提交返回 `stale_star`。
- **存档边界**：`tests/save.test.mjs` 覆盖星级 0–5 整数、币种余额非负整数、非法 mutation 不写盘，清档恢复默认；旧档迁移维持既有兼容；本轮不新增存档字段。
- **图鉴交互（G-03）**：`tests/dex.test.mjs` 覆盖当前/下一星加成、币种消耗与余额、内联确认/取消/点其他区域取消、兵符不足/关羽碎片不足/满星/配置未就绪/写档失败、大字高对比与 88px 热区、卡片与详情同步。
- **结算页**：`tests/result.test.mjs` 覆盖普通胜/负/平显示 `tokenAward`，教学/离局/未应用/重复结算不显示兵符数值。
- **第一轮跟进**：`tests/loadout.test.mjs` 覆盖阵容列表星级与阵营 16px 间距、上下滑动末行补齐视口、裁剪行不截获底栏点击、兵种池标签过滤；`tests/dex.test.mjs` 覆盖 Tab 顺序「武将/士兵/装备」、士兵标签仅「前排/后排 + 近战/远程」、详情卡片结构、中文加成文案且默认/确认态不显示「点击升星后需二次确认」；`tests/fullscreen-cases.mjs` 更新为部分末行覆盖视口而不产生底边空白；`tests/flow-e2e.test.mjs` 覆盖结算→图鉴升星→重复结算→下一局使用新星级的完整链路。
- **第二轮跟进**：`tests/loadout.test.mjs` 断言兵种面板覆盖阵容原保存按钮、渲染文本不再出现独立「保存」按钮且命中不落到下层；断言阵容武将详情改为「生命/攻击/防御/兵力」四格卡片、`姓名配方 · 阵营` 字牌与「领阵阵法」金边卡片；`tests/meta.test.mjs` / `tests/dex.test.mjs` 覆盖武将使用武将碎片升星且不扣兵符、碎片不足提示与写档失败回滚。
- **第三轮微调**：`tests/loadout.test.mjs` 断言阵容列表已解锁武将属性行渲染 `生命 260 / 攻 30 / 防 45 / 兵 4`，并用 `estimateTextWidth` 校验常规与大字/高对比主题下四项属性均停在右侧阵法块之前；G-03/G-02 阵容截图重出。
- **第四轮微调**：`tests/dex.test.mjs` 断言图鉴士兵列表卡片 `progressText=null`，渲染结果不含 `生命/攻/防` 属性值，仍保留定位标签与「查看详情」入口；常规与大字主题一致；详情页 8 项属性卡仍保持完整。

## 本地渲染证据（`evidence/g03/`）

| 文件 | 场景 |
|---|---|
| `g03-dex-unit-default.svg/.png` | 士兵详情默认态：中文当前/下一星加成、消耗 60 兵符、余额 80、升星按钮，无二次确认提示文字 |
| `g03-dex-unit-confirm.svg/.png` | 内联确认态：确认升星 60 兵符 + 取消，两按钮均 88px 高，无额外确认提示文字 |
| `g03-dex-general-insufficient.svg/.png` | 武将关羽碎片不足：显示消耗 20、余额 6 与「关羽碎片不足，还差 14」，无效升星按钮隐藏 |
| `g03-dex-unit-success.svg/.png` | 士兵 4→5★：扣 60 兵符、余额 20、卡片/详情同步、满星无升星按钮 |
| `g03-dex-unit-max.svg/.png` | 5★ 满星：当前加成、已满星与兵符余额，无升星按钮 |
| `g03-dex-general-large-contrast.svg/.png` | 大字 + 高对比 + 减少动效：关羽碎片确认态，确认/取消 88px 热区 |
| `g03-followup-lineup-list.svg/.png` | 阵容列表：属性行显示 `生命 260 攻 30 防 45 兵 4`，星级与阵营间距 16px，行/阵法/底栏无重叠 |
| `g03-followup-lineup-scroll.svg/.png` | 阵容滑动：部分可见末行补齐列表下沿，无空白闪带 |
| `g03-followup2-lineup-pool-sheet.svg/.png` | 兵种面板编辑态：覆盖阵容原「保存」按钮，仅保留「取消 / 保存兵种池」 |
| `g03-followup-lineup-detail.svg/.png` | 阵容武将详情：四格属性卡、姓名配方 · 阵营字牌、金色领阵阵法卡，格式对齐图鉴 |
| `g03-followup-dex-unit-detail.svg/.png` | 图鉴 Tab 顺序与士兵详情卡片：标签仅前排/近战，属性网格与特性卡 |
| `g03-followup3-dex-units-grid.svg/.png` | 图鉴士兵首页：卡片仅显示名称、星级、定位标签与查看详情，不显示属性数值 |
| `g03-followup-dex-general-detail.svg/.png` | 图鉴武将详情：星级、属性、姓名配方/阵营、阵法与武器/盔甲 |
| `g03-followup2-dex-general-fragments.svg/.png` | 图鉴武将默认升星态：消耗 35 关羽碎片、余额 80、按钮「升星 · 消耗 35 关羽碎片」 |
| `g03-result-win-tokens.svg/.png` | 普通胜利：兵符 +5、当前余额 5 |
| `g03-result-loss-tokens.svg/.png` | 普通失败：无碎片奖励，但兵符 +1、当前余额 1 |

`g03-render-summary.json` 记录每个场景的期望/禁止文本、页面/弹层/升星状态与几何（按钮矩形、列表覆盖、Tab 顺序、标签 chip 等）；`evidence/g02/` 同步重出 7 组兵种池/阵容场景（含新增生命值）。士兵列表场景由 `g03-followup3-dex-units-grid` 覆盖“列表无属性值、详情才有属性值”的分离口径。

## 未验证项与边界

- 抖音开发者工具、真机触控/滚动惯性、系统字体与大字实际度量、胶囊/底部圆角避让、Canvas 性能未验证；由抖音开发者工具/真机与 T-01 承接。
- 真实设备存储配额/中断场景未验证；A/B 槽写档失败以 local fake platform 注入覆盖。
- 武将碎片本轮只接通消耗与展示；`config/csv/drops_unlocks.csv` 中武将碎片（如 `frag_guanyu`）仍为 `unlock_threshold=0, drop_weight=0`，未擅自调整产出规则；普通对局目前不会产出关羽碎片。
- 升星只在图鉴局外入口触发，局内不提供升星入口或调用链；未验证项不构成真机通过结论。