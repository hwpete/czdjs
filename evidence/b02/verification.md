# B-02 首页/主界面（SCR-01） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-74（B-02，父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `bc7c17c` + 未提交阶段 7 改动（含 B-02）
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（§0.8 R16、§0.9 R17、§0.10 R18、§0.11 R19、§0.12 R20、§5.2、§5.16–5.18、§13.1 U41/U42/U43/U47/U48/U49/U50/U53）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-01 `SCR01-M01`–`M11`、SCR-00 LD05 路由、SCR-15/16/17）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-01 / SCR-01b / SCR-01c 帧与样式）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§1.1/§1.2/§2.1/§3.2/§8.9）与 `字战三国_文档口径修订记录_D-04_v1.0.md`

## 结论

本地验证范围 **通过**。按 SCR-01 11 条状态与线框/规格交付主界面、资料/百科只读页及入口导航闭环：

- **M01/M02（默认/回流）**：顶栏 104（头像 72 +「个人信息」、设置/教程横排 88×88、右侧 166×52 胶囊避让虚线占位）；品牌「字战三国」78 字 + 280×1 分线按 375 居中；「选择对战模式」+ 人机/玩家 260×138 等宽按钮（间距 12、整组居中；人机朱红描边默认、无 AI 练习副标题；玩家同尺寸虚线降饱和+「未开放」）；「天梯未开放」不显示 0 分/假段位；底部 110 三导航（阵容/对局/图鉴，对局实底朱红）；侧边栏复访入口按 U50 仅占位「侧边栏复访入口（待接入）」（虚线 pill 60 高、无奖励/任务/红点、不可点）。
- **M09（左列展开/收起）**：默认收起为 left 8 的 72×88「› 展开」把手（热区 88×104）；点击展开为 100 宽悬浮「‹ 收起」56 高（热区 100×88）+ 商城/月卡/活动（「即将开放」）+ 资料/百科独立分组（间隔 20）；收起后与模式组净空 29px（模式组左缘 109，收起把手右缘 80），展开右缘 108 与人机左缘 109 零重叠；商城/月卡/活动跳 B-07 统一「即将开放」空态（SCR-16/17/15），不摆假商品/价格/购买。
- **M03（无合法阵容）**：人机入口先读取存档 `loadout/unlocked/equipment` 并经冻结配置 `validateLoadout` 校验；非法时显示原因条「无合法阵容：<首项缺项>；请前往阵容配置」+「去配置阵容」胶囊，并跳 SCR-02；不触发开局、不记战绩；修复存档回流后恢复可开局。无配置表时按「阵容配置未加载」拦截。
- **M04/M06（天梯/玩家禁用）**：天梯点击给「天梯未开放：首版仅提供 AI 本地对局」原因条，不显示分数/段位；玩家点击只给「玩家对战未开放：首版仅支持人机对战」原因条，不进入任何页面；原因条为页内条（≥88 高、临时态），不是自动弹层。
- **M05（选人机）**：合法阵容点击人机，本会话记住所选模式（不写存档），触发 `onStartMatch` 事件与 `onNavigate("SCR-04")`；B-08 匹配页未落地前由 `main.ts` 记录日志并停留在主界面（M05 状态），不伪造匹配流程。
- **M07（系统返回）**：根页系统返回复用 B-09 `openQuitGameConfirm`（OVL-04 `quit-game`：标题「退出游戏？」、默认焦点「继续游戏」、危险描边）；取消/遮罩/返回与确认均单次结算，确认后触发 `onExitConfirmed` 由宿主 `exitMiniProgram`；确认/取消均清除临时态回基础态。
- **M08（资料/百科，F-15 修订）**：左列展开后点「资料/百科」进入只读页，改为兵种/阵法/科技三个 Tab（默认兵种、88 热区）：兵种（4 项：名称/攻防生命射程/职责）、阵法（青龙偃月阵/蛇矛突阵/八卦阵：适用武将/编制/加成/六边槽位）、科技（11 族 33 行：名称/等级/效果/作用对象）；已去掉地图内容与地图 Tab；支持滚动；未取数显示「暂无资料数据」+ 说明 + 「返回」；标题栏返回/系统返回可用；只读，不改阵容/设置。详见 `evidence/f15/verification.md`。
- **M10/M11（首局强制教学/暂停态）**：`teaching.completed=false` 且未暂停时只处于 M10 路由守卫（不渲染正常入口、按钮不可命中、触发 `onRequireTeaching`，正常态不可达）；暂停态 M11 主位改为「继续教学 / 首局教学」，人机与普通对局锁定、玩家仍禁用、底部导航/设置/教程/左列把手/资料入口/胶囊避让/侧边栏占位保留；点击继续或教程触发 `onContinueTeaching`；存档 `teaching.completed=true` 后恢复正常 M01/M02 并解锁人机。
- **合规红线**：进入主界面后前 5 秒不自动打开任何 overlay/弹层/公告，也不自动播放音乐；`tests/home.test.mjs` 在 0–4999ms 逐点断言 `overlays=[]`、`notice=null`、`allowPopups=false`，5000ms 后窗口打开。
- **入口与数据**：`src/main.ts` 在 B-01 路由 `SCR-01` 时 `replacePage(home)`；运行时通过 `src/config/loaded-tables.ts` 使用 `validateLoadedConfig` 校验 16 张冻结配置表；`SCR-11` 路由仍输出日志并停留加载页（B-16 教学页未落地，不伪造跳转）。

`typecheck`、`node --test tests/home.test.mjs`（14/14）、`npm.cmd test`（328/328）、`config:check`、`assets:check`、`test:map`（244 行）、`build:douyin`、`package:check`（72 files / 2,193,440 B）全部通过；12 组 SVG/JSON 与 12 张 750×1334 PNG 已生成（本地 Canvas→SVG→Edge 无头渲染）。

**抖音开发者工具/真机画面、真实平台安全区/胶囊/输入、B-08 匹配页与 B-16 教学页联调未验证**（由 B-08/B-16/E-09 承接）。

## 变更范围

新增：

- `src/core/home/index.ts`：SCR-01 状态/文案/入口常量、`resolveHomeBaseStateId`、`evaluateHomeLoadout`、原因条工厂、`hasHomeHistory`、`homeAllowsPopups`。
- `src/core/home/reference.ts`：资料/百科只读模型（兵种/地图/三阵法/科技族三阶 + 空态文案常量）。
- `src/view/pages/home.ts`：`computeHomeLayout`/`drawHome`/`hitTestHome`/`createHomePage`/`openHomePage` 及布局/状态类型。
- `src/view/pages/reference.ts`：`computeReferenceLayout`/`drawReference`/`hitTestReference`/`createReferencePage`/`openReferencePage`。
- `src/config/loaded-tables.ts`：16 张配置表 JSON 打包并通过 `validateLoadedConfig` 校验。
- `tests/home.test.mjs`（14 项）。
- `scripts/render-b02-evidence.mjs`、`evidence/b02/ui/*`（12 组 SVG + JSON + PNG、`render-summary.json`）。
- `evidence/b02/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 `home.ts`/`reference.ts` 导出。
- `src/view/pages/README.md`：追加 B-02 章节。
- `src/main.ts`：加载并校验配置表；B-01 路由 `SCR-01` 时用主界面替换根页；接入匹配/教学/退出回调与 `__gameAutomation__.home` 探针。
- `README.md`：追加 B-02 说明。
- `package.json`：`test:unit` 加入 `tests/home.test.mjs`。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/save/*`、其他页面、`config/*`、`src/assets/*`、`src/platform/*`；`.opencode/`、`attachments/` 未纳入交付。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/home.test.mjs` | 0 | tests 14, pass 14, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 328, pass 328, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,193,440 bytes, package sha256 `62e6f74540ea19f88f069a0d6685c66e056301de43d10eab40f8d7dad55b29b6`）；`game.js` 737,095 B（代码预算 800,000 B） | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,193,440 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b02-evidence.mjs` | 0 | `{"outDir":"evidence/b02/ui","count":12}` | `evidence/b02/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头截图（12 个 SVG） | 0 | 12 张 PNG 均为 750×1334 | `evidence/b02/ui/*.png` |

Edge 命令示例（每个 SVG 使用独立临时 `--user-data-dir`，结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b02-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b02\ui\SCR-01-SCR01-M01.png" "file:///E:/codexProject/zzdjs/evidence/b02/ui/SCR-01-SCR01-M01.svg"
```

## 状态帧与验收用例映射

| 状态 ID | 渲染/证据文件 | 结果 | 验证要点 |
|---|---|---|---|
| `SCR01-M01` | `SCR-01-SCR01-M01.svg/png` | 本地通过（真机未验证） | 默认对局页；品牌/模式/顶栏/左列收起/底栏/侧边栏占位/天梯未开放；无假商品、无 AI 练习副标题；前 5s 无弹层。 |
| `SCR01-M02` | `SCR-01-SCR01-M02.svg/png` | 本地通过 | 存档 `matches_played>0` 或 `settledMatchIds` 非空 → 回流态；沿用存档合法阵容校验。 |
| `SCR01-M03` | `SCR-01-SCR01-M03.svg/png` | 本地通过 | 非法阵容原因条 +「去配置阵容」；跳 SCR-02；不进入匹配；修复后恢复开局。 |
| `SCR01-M04` | `SCR-01-SCR01-M04.svg/png` | 本地通过 | 天梯「未开放」+ 原因条；`score/rank=null`，无假段位。 |
| `SCR01-M05` | `SCR-01-SCR01-M05.svg/png` | 本地通过（回调） | 合法人机记录会话模式、输出 `onStartMatch`/`nav SCR-04`；B-08 页面未落地。 |
| `SCR01-M06` | `SCR-01-SCR01-M06.svg/png` | 本地通过 | 玩家禁用原因条，不跳页/不开始；按钮仍 260×138 与「玩家」。 |
| `SCR01-M07` | `SCR-01-SCR01-M07.svg/png` | 本地通过 | 复用 `quit-game` OVL-04 确认；取消/确认单次结算；确认后回调退出。 |
| `SCR01-M08` | `SCR-01-SCR01-M08.svg/png` | 本地通过 | 资料/百科只读四区 + 首版无地形效果；空态「暂无资料数据」+ 返回；不改阵容/设置。 |
| `SCR01-M09` | `SCR-01-SCR01-M09.svg/png` | 本地通过 | 展开 100 宽悬浮、收起把手 72×88（热区 88）、5 项入口与分组；入口进对应空态页。 |
| `SCR01-M10` | `SCR-01-SCR01-M10.svg/png` | 本地通过（路由守卫） | 教学未完成正常态不可达；仅路由文案与 `onRequireTeaching`；不可交互/不消费根返回。 |
| `SCR01-M11` | `SCR-01-SCR01-M11.svg/png` | 本地通过 | 暂停态「继续教学/首局教学」；人机/普通对局锁定；玩家禁用；左列/资料/占位保留；完成后解锁。 |
| 资料空态 | `SCR-01-ref-empty.svg/png` | 本地通过 | 未取数空态、无假数值、返回按钮命中。 |

## 单测覆盖摘要（`tests/home.test.mjs`，14 项）

- 布局矩阵：5 组偏好（默认/大字/高对比/减少动效/组合）× 3 组安全区 × 收起/展开；顶栏 104、胶囊 166×52、图标 88×88、头像命中 ≥88、模式 260×138 间距 12 居中、把手 72×88/热区 ≥88、展开项 100×132（大字 148）、导航 110 三按钮 ≥88、侧边栏占位 60 高位于导航上方、全部矩形在安全区内且左列与模式组无重叠。
- 渲染文案：SCR-01 必要文案齐全；无「立即购买/开通/折扣/优惠券/¥/0 分/青铜/黄金/AI 练习」等假内容；收起态不显示商城/月卡/活动。
- 状态切换：M01/M02/M03/M04/M05/M06/M07/M08/M09/M10/M11 均可通过真实输入或状态入口观察；M03 修复后恢复；M11 完成后恢复并解锁人机。
- 导航闭环：个人信息（OVL-06）、设置（SCR-10）、阵容（SCR-02）、图鉴（SCR-03）、商城/月卡/活动（SCR-16/17/15）、资料/百科（SCR-01-ref）均从主界面可进入并返回，`pageStack` 与 `errorActive` 正常。
- 退出确认：系统返回打开 `confirm:quit-game`；取消/确认各自仅结算一次；取消不触发退出回调、确认触发一次；状态回基础态。
- 5 秒无弹窗：0/500/1200/2500/4999ms 无 overlay、无 notice、`allowPopups=false`；5000ms 后为 true。
- 资料页：模型计数（4 兵种 / 3 阵法 / 11 科技族各 T1–T3）；首屏与滚动后文本；滚动边界；标题/系统/按钮返回；空态与返回。
- 边界静态检查：`home.ts`/`reference.ts` 无 `tt.`/`wx.`/支付/奖励/录屏/音频创建/网络 URL/抖音目录引用；`main.ts` 包含 `createHomePage`、`event.route === "SCR-01"`、`app.replacePage(home)`、`loadValidatedTables`。

## 未验证项与剩余风险

- **抖音开发者工具/真机画面**：未验证。PNG 为本地 Canvas→SVG→Edge 无头渲染（750×1334，dpr=1）；真机字体替代、真实安全区/胶囊位置（胶囊避让 166×52 是否匹配各机型）、触控命中与返回键接入由 E-09 验证。
- **B-08 匹配页/SCR-04 与 B-16 教学页/SCR-11 尚未实现**：M05 只输出 `onStartMatch`/`onNavigate("SCR-04")`，`main.ts` 记录日志；M10 路由 `SCR-11` 仍升级到加载页日志（`onRequireTeaching`），M11 继续/教程只输出 `onContinueTeaching`/`onOpenTutorial`；真实页面跳转与“暂停教学”入口需在 B-16/B-08 落地后联调。M10 图中仅为守卫文案，不是 SCR-11 画面。
- **资料/百科内容**：来自冻结配置 v2.0；若后续新增武将/阵营/地形字段，需扩展 `reference.ts` 展示（当前三阵法 3、兵种 4、科技族 11，均由配置驱动，不写死数值）。
- **包体**：`build:douyin` 通过（`game.js` 737,095 B / 800,000 B 代码预算，余量约 62.9 KB）。主界面已静态引入 OVL-06/设置/阵容/图鉴/商城占位/资料/退出确认页面与 16 张配置表，后续 B-14/B-15 等新增页面若继续打包进 `game.js` 可能接近/超出代码预算；需 E-09/T-01 或后续拆分/裁剪时复核（当前未超限）。
- **配置表打包**：`src/config/loaded-tables.ts` 将 16 张表（约 30 KB 源 JSON）随 `game.js` 打包并以 `validateLoadedConfig` 校验；与 `dist/douyin/config/generated/` 存在同内容副本，后续如需避免重复或改为宿主文件读取需在配置/平台层统一（当前 `package:check` 通过，不超预算）。
- **侧边栏复访入口**：按 U50 首版仅占位，不接入平台、不展示奖励/任务/红点；点击无响应（非假入口），正式接入待后续版本。
- **提交状态**：本单改动尚未提交/推送；阶段 7 父任务收口时按授权统一提交。

## 回滚方式

删除 `src/core/home/`、`src/view/pages/home.ts`、`src/view/pages/reference.ts`、`src/config/loaded-tables.ts`、`tests/home.test.mjs`、`scripts/render-b02-evidence.mjs`、`evidence/b02/`；移除 `src/view/pages/index.ts` 末尾 `export * from "./home.ts"` / `export * from "./reference.ts"`；从 `package.json` 的 `test:unit` 移除 `tests/home.test.mjs`；回退 `src/main.ts` 到仅 B-01 启动页版本（移除 `loadValidatedTables`/`createHomePage` 与 `SCR-01` 路由替换）；删除 `README.md` 与 `src/view/pages/README.md` 的 B-02 章节。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 / 人类决策人（HuangWei）验收。
- **B-08（JYKJ-77）/ B-16（JYKJ-83）**：落地后将 `main.ts` 的 `onStartMatch` → 匹配页（SCR-04），`onRequireTeaching`/`onContinueTeaching`/`onOpenTutorial` → 教学页（SCR-11），并在教学页点击「暂停教学」时把教学暂停态交回主界面 SCR-01c（M11）。
- **E-09（JYKJ-85）**：在抖音开发者工具与真机核验 750×1334 布局、安全区/胶囊避让、72×88 把手与 88 热区、大字/高对比、返回键与性能；并核对 `game.js` 代码预算余量。
