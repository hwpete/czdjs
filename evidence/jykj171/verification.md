# JYKJ-171 备战锁定后地图观看移动验证记录

日期：2026-12-28
范围：SCR-05 备战页在 `locked` / `timeout` 状态下的地图相机与改动作拦截；不修改战斗、回合、锁定业务规则、地图数据、相机上下限、配方、兵营或抽字逻辑。

## 结论

本地自动化、构建与渲染证据通过；抖音开发者工具和真机未验证。工作区同时保留 F-22/F-23、JYKJ-169、JYKJ-165 等并行未提交改动；本任务只修改相机门禁、相关测试、说明与 `evidence/jykj171/`。

## 行为口径

- `prep-actions.ts` 的 `cameraAllowed()` 只受 `rulesOpen` 约束；`locked` / `timeout` 下地图仍可单指拖动、双指缩放与双击复位，缩放保持 `PREP_MAP_ZOOM_MIN=1 / MAX=3`，平移继续通过 `clampPrepMapPan` 约束。
- 锁定态继续拦截征兵、点卡出战/招农、置换、锁定、长按换字等改动作；`suppressNextTap` 与 8px 拖拽阈值沿用，地图操作不产生卡片/按钮动作，也不消耗金币、字牌或单位。
- `lockedCoverRect` 保持在底部操作区 `y=992..1300`，地图视口下沿为 `y=892`，锁定遮罩不覆盖地图；规则弹层打开时相机仍禁用，关闭后恢复。
- `cameraOverride` 与 `onCameraChange` 保持跨轮相机继承；测试覆盖同页恢复与下一轮新建页继承。

## 已执行验证

| 命令 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/prep-actions.test.mjs tests/prep.test.mjs tests/flow-e2e.test.mjs` | PASS（58 tests，0 fail） |
| `npm.cmd test`（沙盒对 `node --test` 子进程返回 EPERM，获准在允许子进程的环境重跑） | PASS（645 tests，0 fail） |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run build:douyin` | PASS（81 files，3,030,108 bytes，sha256 `6b261eb8945f15faa0911bacae015758fe1646166eda57dac23d0e4db92cb274`） |
| `npm.cmd run package:check` | PASS（81 files，3,030,108 bytes，同 sha256） |
| `npm.cmd run config:check` | PASS（config_version `2.2.0`，53 artifacts，content sha256 `91dbb25f23597bd2ed40d079163775b7895657a0d87788ba057bc7132f1ee414`） |
| `node scripts/render-jykj171-evidence.mjs`（沙盒阻断 Edge 时获准导出 PNG） | PASS（11 checks，0 fail；3 SVG + 3 PNG + summary） |

构建与包体摘要基于包含并行未提交改动的工作区，仅代表当前联合基线，不归因于本任务。

## 本地渲染证据

- `evidence/jykj171/prep-locked-zoomed.svg/.png`：`locked` 后双指缩放为 `zoom=2.5, panX=0, panY=238.5`，再拖拽到 `panX=-80, panY=178.5`；操作未触发页面动作。
- `evidence/jykj171/prep-locked-reset.svg/.png`：锁定态双击空白地图复位为 `zoom=1, panX=0, panY=0`；页面仍显示底部「已锁定」。
- `evidence/jykj171/prep-timeout-reset.svg/.png`：`timeout` 态同样完成缩放/拖拽并双击复位。
- `evidence/jykj171/render-summary.json`：记录 11 项断言、相机前后值、`lockedCoverRect` 与地图下沿、以及 `recruit/card/swap/farm` 均返回 `LOCKED`。

## 未验证项与风险

- 未运行抖音开发者工具或真机；真机多点触控手感、安全区/胶囊、字体与帧率仍需人工验证。
- 未改数据/接口/schema；回滚可单独 revert 本任务提交，无迁移影响。
