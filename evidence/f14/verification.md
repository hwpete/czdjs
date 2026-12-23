# F-14 移除首启强制教程（方案 A）验证记录

- 日期：2026-12-23
- 执行人：小程序开发工程师（e9273d1a-4057-42ee-8e5d-96a549aabc55）
- 任务：JYKJ-115（F-14，父任务 JYKJ-44 / CZDJS-0008）
- 决策：HuangWei，2026-12-23 确认方案 A（去首启强制教程 + 保留规则弹窗/页内轻提示）
- 目标端：抖音小游戏（普通小游戏，竖屏），本地模拟器/Node 验证

## 变更摘要

1. 启动路由：SCR-00 加载完成（最短 3s + 300ms）后固定进入 SCR-01 主界面，移除 SCR-11 分支与 `BOOT_ROUTE_TEACHING`；启动页/模型不再携带 `teachingCompleted`。
2. 主界面：移除顶栏「教程」入口、教学暂停态 SCR-01c、M10/M11 强制教学守卫及相关回调；保留人机/玩家禁用、无合法阵容拦截跳 SCR-02、系统返回退出确认。旧档 `teaching.completed=false` 也直接进入主界面并可开局。
3. 教程清理：删除 `src/core/tutorial/`、`src/view/pages/tutorial.ts`、`tests/tutorial.test.mjs`、`scripts/render-b16-evidence.mjs`、`evidence/b16/`；移除页面导出、`src/main.ts` 的 `__tutorialPage__` 探针、runtime 教程状态/路由/日志；`Gallery` 组件示例移除「教程」图标示例。
4. 轻量引导：保留备战页「规则」弹窗（`src/view/pages/prep-rules.ts`，概率来自配置）与页内常驻非阻塞提示行「单击=出战/招农 · 占粮 1/2｜长按 400ms=重掷该格 4 金」（`PREP_HINT_LEFT/RIGHT`）；不新增弹窗、不暂停备战倒计时。清档确认文案移除「教学进度」。
5. 存档兼容：保留 `SaveData.teaching`（`completed_steps`/`completed`）与 `core/meta` 既有教学进度 API 仅供旧档兼容；主流程不再读取/写入教学进度；A/B 槽校验、迁移、结算幂等、回放测试通过。
6. 文档/验收同步：
   - `zzdjs_design/sys_design/字战三国_游戏系统设计_v2.0.md` §8.5（及适用版本行）
   - `zzdjs_design/sys_design/字战三国_开发文档_设计侧规格_v2.0.md` §3.9、帮助 `help_seen` 口径
   - `zzdjs_design/ui_design/字战三国_UI设计规格_v0.1.md` §5.2、§5.12、UI-AC-41/89/109/127
   - `zzdjs_design/ui_design/字战三国_UI状态表_v0.1.csv`：更新 SCR00-LD05，移除 SCR-01 M10/M11 与 SCR-11 行，清理 SCR-01 教程入口描述
   - `zzdjs_design/sys_design/字战三国_验收用例_v2.0.md`：TC-TUT-01~03 改写为首启直达/轻量引导/旧档兼容与清理
   - 仓库 `sys_design/字战三国_开发文档_设计侧规格_v2.0.md`、`README.md`、`src/view/pages/README.md`、`src/core/meta/README.md` 同步说明
   - `scripts/build-test-map.mjs`：新增 F-14→JYKJ-115 映射、TUT/UI-AC-41/127 指向 F-14、补充覆盖记录；重新生成 `tests/case-map.csv`（244 行：113 TC + 131 UI-AC）
   - 证据脚本：删除 B-16 脚本；`render-f10-evidence.mjs` 移除 SCR-11 暂停段保留备考证据；`render-b01/b02-evidence.mjs` 更新首启/主界面文案与状态帧
7. 配置基线修复：`config/generated/manifest.json` 与 `config/runtime.json` 的 `config/schema.json` 哈希在 HEAD 中已过期（`config:check` 既有失败，非本任务引入）；执行 `npm.cmd run config:build` 后仅这两份生成产物更新，`config:check` 通过。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | PASS，无类型错误 |
| `npm.cmd test` | 0 | PASS，tests 516 / pass 516 / fail 0 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.1, 35 artifacts） |
| `npm.cmd run assets:check` | 0 | PASS |
| `npm.cmd run build:douyin` | 0 | PASS（见命令输出 `dist/douyin/game.js` 与 `dist/meta/build-meta.json`） |
| `npm.cmd run package:check` | 0 | PASS（包体门禁与脚本分类检查通过） |
| `node scripts/render-b01-evidence.mjs` | 0 | PASS，重生成 4 帧启动证据 SVG/JSON |
| `node scripts/render-b02-evidence.mjs` | 0 | PASS，重生成 10 帧主界面证据 SVG/JSON（移除 M10/M11） |
| `node scripts/render-f10-evidence.mjs` | 0 | PASS，5 项检查通过（保留备考相机/墙带/提示行证据） |
| Edge 无头截图 | 0 | 生成 3 张 750×1334 PNG 见下 |

## 本地截图证据

- `evidence/f14/ui/SCR-00-LD05-first-boot.png`（及来源 `SCR-00-SCR00-LD05.svg`）：启动加载路由帧（首启直入 SCR-01）
- `evidence/f14/ui/SCR-01-M01-home.png`（及 `SCR-01-SCR01-M01.svg`）：主界面默认态（顶栏仅「设置」，无「教程」入口/教学暂停态）
- `evidence/f14/ui/SCR-05-prep-hint.png`（及 `SCR-05-prep-fit.svg`）：备战页常驻操作提示行与规则按钮

## 端与能力矩阵

| 能力/端 | 抖音小游戏（目标端） | 微信小游戏 | 验证方式与结论 |
|---|---|---|---|
| 首启路由 SCR-00→SCR-01 | 代码/本地模拟通过 | 非目标端，未适配 | `tests/boot.test.mjs`、`tests/flow-e2e.test.mjs` |
| 主界面无教程入口/无教学守卫 | 代码/本地渲染通过 | 非目标端，未适配 | `tests/home.test.mjs` + `evidence/f14/ui/SCR-01-M01-home.png` |
| 备战规则弹窗与常驻提示行 | 代码/本地渲染通过 | 非目标端，未适配 | `tests/prep.test.mjs`、`tests/prep-actions.test.mjs` + `SCR-05-prep-hint.png` |
| 旧档 `teaching` 兼容/清档/回放 | 本地单测通过 | 非目标端，未适配 | `tests/save.test.mjs`、`tests/meta.test.mjs`、`tests/replay*.test.mjs` |
| 抖音开发者工具/真机画面、真实安全区/胶囊/触控/帧率 | 未验证 | 不适用 | 需 E-09/T-01 接真机 |
| 发布/提审/后台配置 | 未执行（无授权） | 不适用 | 由发布负责人处理 |

## 未验证项与风险

- 抖音开发者工具/真机上的首启 3s+300ms 时序、无胶囊遮挡、真实字体与触控未验证。
- 真机上「规则」弹窗滚动、常驻提示行可读性（大字/高对比/安全区组合）未验证。
- 旧档 `teaching` 字段在真机本地存储的真实旧版本数据迁移未做设备抽样（本地单测覆盖 schema 校验与迁移路径）。
- 未执行登录运营后台、上传构建、提审或发布。

## 回滚方式

- 代码 revert 本次提交即可恢复 SCR-11 教程页、启动路由、主界面教程入口及测试/脚本/证据。
- 文档回滚对应 `zzdjs_design` 与仓库 README/sys_design 修改；`tests/case-map.csv` 可用 `npm.cmd run test:map:build` 重建。
- 配置生成物仅 `config/generated/manifest.json` 与 `config/runtime.json` 的 schema/manifest 哈希更新，可随本次提交回滚（不影响表数据）。
