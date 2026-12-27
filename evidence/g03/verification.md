# G-03 / JYKJ-153 本地验证记录（含跟进修复）

> 日期：2026-12-27（Asia/Shanghai）
> 范围：兵符升星入口与消费、星级每★ +4% 配置口径、图鉴/结算兵符展示，以及跟进修复（阵容滑动/间距/详情格式、图鉴 Tab 顺序与标签、星级成长文案）。
> 约束：本记录只反映本地仓库、配置管线和 local fake platform 的实际结果；抖音开发者工具与真机均未验证。

## 配置与版本（当前分支）

- 数据源：`sys_design/字战三国_数据表_v2.0.xlsx`，SHA-256 `d8456343605f82d61f2ec11d929e845bfb6c2c01f01a31fe7d481488a2ab3442`。
- `configVersion`：`2.1.2`（G-03 引入 2.1.1，当前基线继续包含 G-02 的 2.1.2）。
- `contentDigest`：`0cb63b612527c6ffd5872eae47a8a87ae4d4cef8c728eb57615633305565ad54`。
- G-03 进度表生成值：`star = 0/1/2/3/4/5`；`hp_pct = attack_pct = 0/4/8/12/16/20`；`upgrade_tokens = 4/10/20/35/60/0`。
- 验证公式：`floor(base * (100 + 4 * star) / 100)`，0–5★ 为 `×1.00/×1.04/×1.08/×1.12/×1.16/×1.20`。

## 实际验证命令与结果

| 命令 | 实际结果 |
|---|---|
| `npm.cmd run config:build` | `config:build PASS (config_version 2.1.2, 53 artifacts, content sha256 0cb63b612527c6ffd5872eae47a8a87ae4d4cef8c728eb57615633305565ad54)` |
| `npm.cmd run config:check` | `config:check PASS (config_version 2.1.2, 53 artifacts, content sha256 0cb63b612527c6ffd5872eae47a8a87ae4d4cef8c728eb57615633305565ad54)` |
| `npm.cmd run typecheck` | exit 0（无错误输出） |
| `npm.cmd test` | 614 tests / 614 pass / 0 fail |
| `npm.cmd run build:douyin` | PASS；81 files / 3,020,684 bytes；package sha256 `3e3f829ae79b216923e2275a5f4d92c289d8f9431d92b00bb2325a52d8ef4d96` |
| `npm.cmd run package:check` | PASS；同一产物 81 files / 3,020,684 bytes |
| `node scripts/render-g03-evidence.mjs` | 通过；13 SVG + 13 PNG（750×1334）及 `g03-render-summary.json` |

说明：`npm.cmd test` 通过 Node 测试运行器启动子进程；受限环境直接运行时需在允许子进程的环境中执行，最终完整运行退出码 0。`config:build` / `config:check` 已确认生成物、版本绑定和摘要一致。

## 覆盖的验收点

- **配置与战斗**：`tests/d06-rules.test.mjs` 断言进度表 0/4/8/12/16/20 与 4/10/20/35/60/0；`tests/combat.test.mjs` 覆盖 0–5★ 乘数与 floor 取整、AI 默认 0★；回放测试断言 `openingSnapshot.player.stars` 记录并重演武将/兵种星级。
- **升星核心**：`tests/meta.test.mjs` 覆盖逐级 4/10/20/35/60 扣费、累计 129、余额与星级持久化、确认/过期星/满星/兵符不足/非法目标/配置缺失拒绝、写档失败保持 A/B 槽，以及同 `expectedStar` 重复提交返回 `stale_star`。
- **存档边界**：`tests/save.test.mjs` 覆盖星级 0–5 整数、余额非负整数、非法 mutation 不写盘，清档恢复默认；旧档迁移维持既有兼容。
- **图鉴交互（G-03）**：`tests/dex.test.mjs` 覆盖当前/下一星加成、消耗、余额、内联确认/取消/点其他区域取消、兵符不足/满星/配置未就绪/写档失败、大字高对比与 88px 热区、卡片与详情同步。
- **结算页**：`tests/result.test.mjs` 覆盖普通胜/负/平显示 `tokenAward`，教学/离局/未应用/重复结算不显示兵符数值。
- **跟进修复**：`tests/loadout.test.mjs` 覆盖阵容列表星级与阵营 16px 间距、详情分段文案、上下滑动末行补齐视口、裁剪行不截获底栏点击、兵种池标签过滤；`tests/dex.test.mjs` 覆盖 Tab 顺序「武将/士兵/装备」、士兵标签仅「前排/后排 + 近战/远程」、详情卡片结构、中文加成文案且默认/确认态不显示「点击升星后需二次确认」；`tests/fullscreen-cases.mjs` 更新为部分末行覆盖视口而不产生底边空白；`tests/flow-e2e.test.mjs` 覆盖结算→图鉴升星→重复结算→下一局使用新星级的完整链路。

## 本地渲染证据（`evidence/g03/`）

| 文件 | 场景 |
|---|---|
| `g03-dex-unit-default.svg/.png` | 士兵详情默认态：中文当前/下一星加成、消耗 60、余额 80、升星按钮，无二次确认提示文字 |
| `g03-dex-unit-confirm.svg/.png` | 内联确认态：确认升星按钮 + 取消，两按钮均 88px 高，无额外确认提示文字 |
| `g03-dex-general-insufficient.svg/.png` | 武将兵符不足：内联「兵符不足，还差 14」，无效升星按钮隐藏 |
| `g03-dex-unit-success.svg/.png` | 士兵 4→5★：扣 60、余额 20、卡片/详情同步、满星无升星按钮 |
| `g03-dex-unit-max.svg/.png` | 5★ 满星：当前加成、已满星与余额，无升星按钮 |
| `g03-dex-general-large-contrast.svg/.png` | 大字 + 高对比 + 减少动效确认态；确认/取消 88px 热区 |
| `g03-followup-lineup-list.svg/.png` | 阵容列表：星级与阵营间距 16px，行/阵法/底栏无重叠 |
| `g03-followup-lineup-scroll.svg/.png` | 阵容滑动：部分可见末行补齐列表下沿，无空白闪带 |
| `g03-followup-lineup-detail.svg/.png` | 阵容详情：阵营/人数、生命/攻击/防御、姓名配方、领阵阵法与逐条加成 |
| `g03-followup-dex-unit-detail.svg/.png` | 图鉴 Tab 顺序与士兵详情卡片：标签仅前排/近战，属性网格与特性卡 |
| `g03-followup-dex-general-detail.svg/.png` | 武将详情卡片：星级、属性、姓名配方/阵营、阵法与武器/盔甲 |
| `g03-result-win-tokens.svg/.png` | 普通胜利：兵符 +5、当前余额 5 |
| `g03-result-loss-tokens.svg/.png` | 普通失败：无碎片奖励，但兵符 +1、当前余额 1 |

`g03-render-summary.json` 记录每个场景的期望/禁止文本、页面/弹层/升星状态与几何（按钮矩形、列表覆盖、Tab 顺序、标签 chip 等）。

## 未验证项与边界

- 抖音开发者工具、真机触控/滚动惯性、系统字体与大字实际度量、胶囊/底部圆角避让、Canvas 性能未验证；由抖音开发者工具/真机与 T-01 承接。
- 真实设备存储配额/中断场景未验证；A/B 槽写档失败以 local fake platform 注入覆盖。
- 升星只在图鉴局外入口触发，局内不提供升星入口或调用链；未验证项不构成真机通过结论。
