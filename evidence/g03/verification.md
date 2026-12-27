# G-03 / JYKJ-153 本地验证记录

> 日期：2026-12-27（Asia/Shanghai）
> 范围：兵符升星入口与消费、星级成长每★ +4% 配置修正、图鉴/结算兵符展示、相关测试与本地渲染证据。
> 约束：本记录只反映本地仓库、配置管线和 local fake platform 的实际结果；抖音开发者工具与真机均未验证。

## 配置与版本

- 数据源：`sys_design/字战三国_数据表_v2.0.xlsx`，SHA-256 `776f8c12b98230427cd449a2090f30ff922642318b9a23342bdc078095354b8a`。
- `configVersion`：`2.1.1`。
- `contentDigest`：`5bdc14d3d2bc111f808ef2986cea6b0c9a8ecc827b7dc2fb46db57dc6fe89881`。
- `unit_progression` / `general_progression` 生成值：
  - `star = 0/1/2/3/4/5`
  - `hp_pct = attack_pct = 0/4/8/12/16/20`
  - `upgrade_tokens = 4/10/20/35/60/0`
- 验证公式：`floor(base * (100 + 4 * star) / 100)`，0–5★ 为 `×1.00/×1.04/×1.08/×1.12/×1.16/×1.20`。

## 实际验证命令与结果

| 命令 | 实际结果 |
|---|---|
| `npm.cmd run config:build` | `config:build PASS (config_version 2.1.1, 53 artifacts, content sha256 5bdc14d3d2bc111f808ef2986cea6b0c9a8ecc827b7dc2fb46db57dc6fe89881)` |
| `npm.cmd run config:check` | `config:check PASS (config_version 2.1.1, 53 artifacts, content sha256 5bdc14d3d2bc111f808ef2986cea6b0c9a8ecc827b7dc2fb46db57dc6fe89881)` |
| `npm.cmd run typecheck` | exit 0（无错误输出） |
| `npm.cmd test` | 600 tests / 600 pass / 0 fail |
| `npm.cmd run build:douyin` | PASS；81 files / 2,972,953 bytes；package sha256 `433ee9ed848f6625061647c9b1b04d26f21a53b5abb86e094096e026d7c07e61` |
| `npm.cmd run package:check` | PASS；同一产物 81 files / 2,972,953 bytes |
| `node scripts/render-g03-evidence.mjs` | 通过；8 SVG + 8 PNG（750×1334）及 `g03-render-summary.json` |

说明：`npm.cmd test` 通过 Node 测试运行器启动子进程；本机受限环境首次直接运行时报 `spawn EPERM`，随后用同一命令在获准启动子进程的环境中完成，退出码 0、600/600 通过。`config:build`/`config:check` 已确认生成物、版本绑定和摘要一致。

## 覆盖的验收点

- **配置与战斗**：`tests/d06-rules.test.mjs` 断言两张进度表 0/4/8/12/16/20 与 4/10/20/35/60/0；`tests/combat.test.mjs` 覆盖武将/兵种 0–5★ 乘数与 floor 取整、AI 默认 0★；回放测试断言 `openingSnapshot.player.stars` 记录并重演武将/兵种星级。
- **升星核心**：`tests/meta.test.mjs` 覆盖武将与小兵各 0→5★ 的 4/10/20/35/60 扣费、累计 129 兵符、余额与星级持久化、无确认/过期星/满星/兵符不足/非法目标/配置缺失拒绝、写档失败保持 A/B 槽状态，以及同 `expectedStar` 重复提交返回 `stale_star`。
- **存档边界**：`tests/save.test.mjs` 断言星级仅允许 0–5 整数、兵符余额仅允许非负整数、非法 mutation 不写盘，清档恢复 `unit_stars:{}` / `general_stars:{}` / `tokens:0`；v1→v2 迁移保持默认。
- **图鉴交互**：`tests/dex.test.mjs` 覆盖详情当前/下一星加成、消耗、余额，内联二次确认、取消、点面板其他区域取消、确认成交、卡片与详情同步刷新、兵符不足内联差距、满星无按钮、配置未就绪禁用、写档失败不改存档、大字/高对比/减少动效与 88px 热区。
- **结算页**：`tests/result.test.mjs` 覆盖普通胜利（含首胜 `+5`）、普通失败/平局 `+1` 与余额、教学/未应用/离局/重复结算不显示兵符数值；数值仅取 `settlement.tokenAward`。
- **流程**：`tests/flow-e2e.test.mjs` 覆盖结算→图鉴→`general` 详情内联确认升星→返回结算→重复结算不重复发奖→下一局使用已升星存档。

## 本地渲染证据（`evidence/g03/`）

| 文件 | 场景 |
|---|---|
| `g03-dex-unit-default.svg/.png` | 小兵详情默认态：4★、当前 +16%、下一星 +20%、消耗 60、余额 80、升星按钮 |
| `g03-dex-unit-confirm.svg/.png` | 内联确认态：确认升星按钮 + 取消，两按钮均 88px 高 |
| `g03-dex-general-insufficient.svg/.png` | 武将 2★、余额 6、消耗 20：内联「兵符不足，还差 14」 |
| `g03-dex-unit-success.svg/.png` | 小兵 4→5★：扣 60、余额 20、卡片与详情同步到 5★、成功内联反馈 |
| `g03-dex-unit-max.svg/.png` | 5★ 满星：显示「已满星」，无升星按钮 |
| `g03-dex-general-large-contrast.svg/.png` | 大字 + 高对比 + 减少动效确认态；滚动后确认/取消仍可见且 88px |
| `g03-result-win-tokens.svg/.png` | 普通胜利：兵符 +5、当前余额 5 |
| `g03-result-loss-tokens.svg/.png` | 普通失败：无碎片奖励，但兵符 +1、当前余额 1 |

`g03-render-summary.json` 记录每个场景的期望文本、页面/弹层/升星状态与几何（升级块、按钮、确认/取消矩形等）。

## 未验证项与边界

- 抖音开发者工具、真机触控/滚动惯性、系统字体与大字实际度量、胶囊/底部圆角避让、Canvas 渲染性能未验证；由抖音开发者工具/真机与 T-01 承接。
- A/B 槽写档失败路径使用 local fake platform 注入验证，未在真机存储配额/中断场景验证。
- 升星只允许在图鉴局外入口触发；局内没有升星入口或调用链。未验证项不构成真机通过结论。
