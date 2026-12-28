# JYKJ-158 备战/出战页阵型配方验证记录（上滑预览版）

日期：2026-12-28
范围：SCR-05 备战/出战页只读阵型配方；按确认后的交互改为“整张已合成武将卡上滑查看”，不再常驻显示配方条。

## 交互口径

- 常态不显示配方，也不显示空态，避免占用常驻视觉空间。
- 已合成武将卡（`ready` / `new` / `fused` / `food_short`）顶部显示 `上滑看阵` 提示（提示不是可点击按钮）。
- 在该卡上上滑：纵向位移达到 `PREP_SWIPE_THRESHOLD=40` 且纵向占优时，展开该名武将的单条配方；宽屏单行展示 `武将 · 阵法` 与配方内容。
- 预览 2.5 秒后自动收起；任意新触控/操作、打开规则、返回或状态锁定时收起。
- 单点武将卡仍是出战，长按 400ms 仍是换字；横向/向下滑动、普通兵种/农字卡不会触发配方预览。
- 上滑只在页面本地生成只读预览，不调用 session 出战/换字，不消耗金币、不产出/消耗随机、不推进/暂停比赛时钟；不弹窗。

## 已执行验证

共享工作区当前基线（包含同一工作区其它任务尚未提交的基线改动）：

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep.test.mjs tests/prep-actions.test.mjs tests/prep-formation-recipes.test.mjs` | PASS（55 tests，0 fail） |
| `npm run typecheck` | PASS |
| `npm test` | PASS（630 tests，0 fail） |
| `npm run config:check` | PASS（config_version 2.1.5，53 artifacts，content sha256 `e9c819a57cbd249ce4e596ac7a1b3a0a9c2553c1bc1357d9518d271aee541cd6`） |
| `npm run build:douyin` | PASS（81 files，3,053,836 bytes，package sha256 `aece17e70213452b9e35d359a925c93d3a47caf6a32320a18cd3be614e284275`） |
| `npm run package:check` | PASS（81 files，3,053,836 bytes，同 sha256） |

F-23 隔离提交基线（基于已推送的上一提交 `d2ec097`）：

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep.test.mjs tests/prep-actions.test.mjs tests/prep-formation-recipes.test.mjs` | PASS（54 tests，0 fail） |
| `node scripts/render-jykj158-evidence.mjs` | PASS（6 SVG + 6 PNG + `render-summary.json`；该隔离工作树为 config_version 2.1.4） |

## 本地渲染证据

- `evidence/jykj158/prep-idle.png` / `.svg`：常态画面只有 `上滑看阵` 提示，没有配方条或空态。
- `evidence/jykj158/prep-swipe-guanyu.png` / `.svg`：上滑关羽卡后仅显示 `关羽 · 青龙偃月阵 / 主将×1 · 刀盾×2 · 弓兵×1`。
- `evidence/jykj158/prep-swipe-zhangfei.png` / `.svg`：上滑张飞卡后仅显示 `张飞 · 蛇矛突阵 / 主将×1 · 长枪×3`。
- `evidence/jykj158/prep-swipe-zhugeliang.png` / `.svg`：上滑诸葛亮卡后仅显示 `诸葛亮 · 八卦阵 / 主将×1 · 重盾×4 · 弩兵×2`。
- `evidence/jykj158/prep-swipe-zhugeliang-large-contrast.png` / `.svg`：大字 + 高对比 + 减少动效模式下，提示、单行配方条与兵营/资源行/操作区不重叠。
- `evidence/jykj158/prep-swipe-no-config.png` / `.svg`：无配置时上滑后只读提示 `阵型配方：暂无配置`。
- `evidence/jykj158/render-summary.json`：渲染摘要、阈值、预览时长、资源前后对比与交互状态断言。

## 未验证项与风险

- 未运行抖音开发者工具或真机验证；触控手感、真机字体、胶囊安全区与帧率仍需人工验证。
- 未改抽字、权重、费用、阵法数值、AI 或存档 schema；F-22 的并行改动未纳入本提交。
- 回滚：单独 revert 本次提交即可；无配置迁移或存档兼容风险。
