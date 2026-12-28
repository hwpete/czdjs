# JYKJ-158 / JYKJ-169 备战/出战页阵型配方验证记录（战场右上预览）

日期：2026-12-28
范围：SCR-05 备战/出战页只读阵型配方；JYKJ-169 将 F-23 的上滑配方预览从兵营上方横条移至战场右上角红框区域，配方数据/来源/计算与手势语义不变。

## 结论

本地自动化与本地渲染证据通过；抖音开发者工具和真机未验证。工作区同时保留 F-22 未提交改动，并基于已提交的 F-23/G-05 基线；本任务仅修改配方预览展示位置、布局测试、渲染脚本、证据与说明文档。

## 交互与展示口径

- 保持 F-23 触发：在已合成武将卡（`ready` / `new` / `fused` / `food_short`）上滑，纵向位移达到 `PREP_SWIPE_THRESHOLD=40` 且纵向占优时，仅展示该名被上滑武将的单条配方。
- 预览持续 `PREP_RECIPE_PREVIEW_MS=2500`；任意新触控/点击、打开规则、返回、锁定或过期即关闭；单击武将卡、长按 400ms 换字和战场拖拽仍按原路径生效，不弹窗、不消耗资源、不推进或暂停比赛时钟。
- 常态不显示配方，也不显示空态；兵营上方不再绘制原配方横条。无配置/未选武将沿原空态文案，在战场卡片中显示。
- 预览卡片位于敌墙血条下方、敌徽标右侧的战场右上区域，定位为右侧锚定并可向左侧/下方扩展；不遮挡顶栏/胶囊、敌墙、敌徽标、我方队伍栏、农田、兵营、操作按钮，不注册命中区域，不拦截战场手势。

## 布局口径

- 默认面板 `336×152`，大字模式 `336×184`；默认证据布局中 `recipeRect=(299.5, 225.77, 336, 152)`，敌墙底边 `217.77`，敌徽标 `x=16..80`，我方队伍栏 `x=670..734`，顶栏底边 `176`，兵营/操作区从 `y=992` 开始。
- 标题使用 `theme.typography.body`，配方使用 `theme.typography.caption`，颜色与圆角沿用 `theme` 令牌；长标题/配方在最多两行内逐级缩小，最小字号后以省略号截断，不越出卡片。
- 单元测试覆盖 1/2/3 名已选武将、无配置/未选武将、大字+高对比+减少动效、胶囊安全区、窄屏/紧凑高度与超长阵型名。

## 已执行验证

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep-formation-recipes.test.mjs tests/prep.test.mjs tests/prep-actions.test.mjs tests/flow-e2e.test.mjs` | PASS（64 tests，0 fail） |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd test` | PASS（642 tests，0 fail；Windows 沙盒对 `node --test` 子进程返回 EPERM，获准在允许子进程的环境重跑） |
| `npm.cmd run build:douyin` | PASS（81 files，3,030,141 bytes，package sha256 `fb2429e55d1bb843194c34129627c2cbe6814000c85757c46e64f47cc91062df`） |
| `npm.cmd run package:check` | PASS（81 files，3,030,141 bytes，同 sha256） |
| `node scripts/render-jykj158-evidence.mjs` | PASS（6 SVG + 6 PNG + `render-summary.json`；调用 Edge headless 需允许子进程） |

当前工作区配置基线（含并行任务未提交改动）：`config_version=2.2.0`，content sha256 `91dbb25f23597bd2ed40d079163775b7895657a0d87788ba057bc7132f1ee414`。上述构建/包体摘要仅代表当前工作区联合基线，不归因于本任务。

## 本地渲染证据

- `evidence/jykj158/prep-idle.png` / `.svg`：常态只有武将卡 `上滑看阵` 提示，战场右上区域与兵营上方均无配方条或空态。
- `evidence/jykj158/prep-swipe-guanyu.png` / `.svg`：1 名已选武将，上滑关羽卡后只在战场右上卡片显示 `关羽 · 青龙偃月阵 / 主将×1 · 刀盾×2 · 弓兵×1`。
- `evidence/jykj158/prep-swipe-zhangfei.png` / `.svg`：2 名已选武将，只显示被上滑的张飞单条配方，不串显关羽。
- `evidence/jykj158/prep-swipe-zhugeliang.png` / `.svg`：3 名已选武将，只显示被上滑的诸葛亮单条配方；旧兵营横条不再出现。
- `evidence/jykj158/prep-swipe-zhugeliang-large-contrast.png` / `.svg`：大字 + 高对比 + 减少动效模式，卡片高度 184，仍在敌墙下方且不压顶栏、敌徽标、我方队伍栏或操作区。
- `evidence/jykj158/prep-swipe-no-config.png` / `.svg`：无配置时在战场卡片内显示 `阵型配方：暂无配置`。
- `evidence/jykj158/render-summary.json`：记录手势、位置、几何、脚本断言、预览文本与交互/资源前后对比。

## 未验证项与风险

- 未运行抖音开发者工具或真机；触控手感、真机字体、安全区/胶囊、窄屏实际观感与帧率仍需人工验证。
- 截图场景未单独加入超长阵型名/窄屏；由 `tests/prep-formation-recipes.test.mjs` 的布局测试覆盖，本地截图仍需人工目视确认。
- 未改配方数据、阵法配置、抽字/战斗/回合规则或存档 schema；回滚可单独 revert 本任务提交，无数据迁移或兼容风险。
