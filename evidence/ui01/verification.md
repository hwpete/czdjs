# UI-01 星级显示与图鉴「小兵」Tab 验证记录

日期：2026-12-27

## 范围与事实来源

- 武将星级：存档 `progression.general_stars`，缺省 `0★`，上限读取 `general_progression`。
- 小兵星级：存档 `progression.unit_stars`，缺省 `0★`，上限读取 `unit_progression`。
- 小兵 Tab 数据：`units`（9 个启用兵种）、`unit_traits`（特性名与参数说明）、`unit_progression`；未伪造解锁/碎片/三态。
- 小兵详情展示：生命、攻击、防御、射程、攻速、移速、粮耗、攻墙系数、定位/标签、特性说明。
- 实现位置：`src/core/loadout/index.ts`、`src/core/dex/index.ts`、`src/view/pages/dex.ts`、`src/view/pages/loadout.ts`、`src/view/pages/formation-modal.ts`。

## 本地渲染证据

渲染命令：`node scripts/render-ui01-evidence.mjs`（本机 Edge 无头生成 PNG，同一 Canvas 绘制记录生成 SVG）。

截图规格：逻辑 `750×1334`，模拟 `375×667 @2x`，胶囊避让参数来自统一 `SYSTEM_INFO`。

已生成 10 组 SVG + PNG，见同目录 `ui01-*.png` / `ui01-*.svg` 与 `ui01-render-summary.json`：

1. `ui01-dex-units`：小兵 Tab 3 个等宽 Tab、9 个兵种、配置属性摘要、4★/2★/3★/1★/5★/0★ 与「查看详情」。
2. `ui01-dex-unit-detail`：刀盾兵只读详情改为星等条 → 4 列属性卡（生命/攻击/防御/射程/攻速/移速/粮耗/攻墙系数）→ 定位标签 → 独立「兵种特性」卡（盾防与参数说明）→ 星级成长 → 状态卡，不再连续堆叠纯文本。
3. `ui01-dex-general-detail`：关羽武将详情为星等条、4 列属性卡（生命/攻击/防御/兵力）、「姓名配方 · 阵营 蜀」标签、领阵阵法卡（分号子句按语义换行）、武器/盔甲双列卡与状态说明。
4. `ui01-dex-general-stars`：武将 Tab 保留原有碎片/三态/筛选/排序布局，并在卡片显示 `3★`、`4★`、`0★`。
5. `ui01-dex-units-empty`：`units: []` 时显示「暂无兵种资料」只读空态与「返回」，不伪造条目。
6. `ui01-dex-units-large-contrast`：大字 1.25× + 高对比 + 减少动效；3 Tab 不重叠，星标在卡片内，卡片改用紧凑属性摘要避免溢出。
7. `ui01-dex-unit-detail-large-contrast`：大字/高对比小兵详情仍为 4 列属性卡，重要标题/数值加粗，面板宽度不溢出且可拖动滚动。
8. `ui01-loadout-stars`：阵容页槽位右上紧凑星级、列表行星级（含未解锁 0★），不破坏装备摘要/点击区。
9. `ui01-loadout-detail-star`：武将详情副标题显示 `详情与装备 · 3★/5★`。
10. `ui01-loadout-formation-star`：阵法弹窗武将槽位显示 `3★`；仅标签要求（无具体 `required_unit_id`）的兵种槽位不伪造星级。

## 自动检查

以下命令均在 2026-12-27 实际执行通过：

| 命令 | 实际结果 |
|---|---|
| `npm run typecheck` | 通过（exit 0） |
| `npm test` | 602 tests / 602 pass / 0 fail |
| `npm run build:douyin` | 通过；`dist/douyin/game.js` 1.4mb；81 files / 2986402 bytes；sha256 `0516a0963e4505eea53f71b620a72a736c35eca4be93cdfd41d53b4c5803034f` |
| `npm run package:check` | 通过；81 files / 2986402 bytes；sha256 `0516a0963e4505eea53f71b620a72a736c35eca4be93cdfd41d53b4c5803034f` |
| `node tests/dex.test.mjs` | 18 tests / 18 pass |
| `node tests/loadout.test.mjs` | 22 tests / 22 pass |

专项自动化覆盖包括：3 Tab 布局/命中、小兵只读空态、9 兵种配置读取、0–5★ 截断、配置改动驱动文案、筛选隐藏、拖动滚动、大字星标边界、武将与兵种详情结构化卡片/列宽/大字滚动、阵容槽位/列表/详情/阵法星级、既有解锁/碎片/筛选/返回回归，以及 G-03 升星确认/取消/兵符不足/写档失败回归。

## 未验证项

- 抖音开发者工具与真机触控、滚动惯性、胶囊/底部圆角实际避让、系统字体差异、对比度与性能：未采集，需真机/开发者工具验收。
- 小兵是否可配置阵容的业务方案属于 JYKJ-150/后续评审，本单未实现任何抽取池或阵容配置规则。

## 改动边界

- 未修改玩法数值、`config/` 配置与存档 schema；读取旧存档缺失星级时按 `0★` 处理。
- 未覆盖或提交工作区内其他正在进行中的未提交改动。
