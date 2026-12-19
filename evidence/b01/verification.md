# B-01 启动/加载页（SCR-00） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-68（B-01，父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `01bc9ac` + 未提交阶段 6 改动（含 B-01）
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R19/R24 · D-04：§0.11、§0.16、§5.1、§5.21、§12.1、§12.7）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-00 / SCR00-LD01、LD02、LD03、LD05）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI线框_v0.1.html`（SCR-00a / SCR-00b 帧）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§8.9）与 `字战三国_文档口径修订记录_D-04_v1.0.md`（§3 合规口径与负责人）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md`（`TC-UI-06`）

## 结论

本地验证范围 **通过**。按 SCR-00 LD01/LD02/LD03/LD05 与 D-04/系统设计 v2.0.1 §8.9 交付启动加载页：

- **LD01 加载中**：品牌插画预留区（240×120 虚线）+「字战三国」+ 三号信息标识三格（批准文号 / 网络游戏出版号 / 著作权登记号，值均为「待发行提供」、无编号数字）+ 健康忠告全文 + 适龄占位「适龄提示 · 待发行合规确认（8+/12+ 复核）」+ 循环加载条 +「加载中…（最短展示 3s，完成后自动进入）」；不显示百分比；最短展示 3s（加载提前完成也等满），加载完成后 300ms 自动进入；`reducedMotion` 下循环条保持静态。
- **LD02 加载失败**：主信息=可行动原因（资源校验/加载失败或本地存档读取失败，可重试或返回），错误码降为辅助小字（`E-102` / `S-102` / `S-103`，本单本地辅助编号，待产品/运维确认是否统一）；主按钮「重试」+ 次按钮「返回」；不出现「升级」字样。
- **LD03 版本不兼容**：独立分支（标题「版本不兼容」），提示升级或迁移失败并明示「不会覆盖旧存档」；与通用失败文案分离；保留重试/返回；未来版本存档加载后存储槽零写入、原 payload 保持不变。
- **LD05 首启首局路由**：加载满 3s 且完成后 300ms 进入；本地存档 `teaching.completed` 未完成 → `SCR-11` 强制教学（直接路由非弹窗），已完成 → `SCR-01` 主界面；路由事件仅触发一次。首 5 秒不弹任何 overlay、不自动播音乐/不调用音频接口；加载/路由期间系统返回被吞掉，避免跳过启动页。
- 资源与存档加载：`runBootLoad({ resources, save })` 复用 `ResourceLoader.loadAll()` 与 `SaveStore.load()`，映射资源失败、存档读失败、`corrupt`、`future_version`、`migration_failed`。
- **生产入口已接入**：`src/main.ts` 自阶段 6 起启动 SCR-00（`createBootPage` + `createDouyinPlatform` + `createSaveStore` + `createResourceLoader(RUNTIME_RESOURCE_MANIFEST, createDouyinResourceHost())`），不再启动 B-09 确认预览；`onRoute` 暂只把目标写入控制台与 `__gameAutomation__` 状态（SCR-11/SCR-01 分别由 B-16/B-02 承接，尚未存在，所以路由后仍停留在加载页画面）。

`typecheck`、`npm test`（314/314，其中本单 `tests/boot.test.mjs` 11/11）、`config:check`、`assets:check`、`test:map`（244 行）、`build:douyin`、`package:check` 全部通过；4 个状态帧 SVG/JSON 与 4 张 750×1334 PNG 已生成（本地 Canvas→SVG→Edge 无头渲染）。

**抖音开发者工具/真机画面、真实平台安全区、发行编号/CADPA 标准适龄图标未验证**（由发行/合规与 E-09 承接）。

## 变更范围

新增：

- `src/core/boot/constants.ts`：SCR-00 状态/文案/时长常量（3s / 300ms / 5s、信息标识三格、健康忠告全文、加载/失败/版本文案、本地辅助错误码）。
- `src/core/boot/loader.ts`：`runBootLoad` 资源与存档加载结果映射。
- `src/core/boot/model.ts`：`createBootModel` 启动状态机（最短 3s、300ms 进入延迟、5s 无弹窗窗口、失败/版本分支、教学路由、不自动播音乐）。
- `src/core/boot/index.ts`：导出。
- `src/view/pages/boot.ts`：`computeBootLayout` / `drawBoot` / `hitTestBoot` / `resolveBootAgeDisplay` / `createBootPage` / `openBootPage`；`BOOT_AGE_PENDING_TEXT`。
- `tests/boot.test.mjs`（9 项）。
- `scripts/render-b01-evidence.mjs`、`evidence/b01/ui/*`（4 组 SVG + JSON + PNG、`render-summary.json`）。
- `evidence/b01/verification.md`（本文件）。

修改：

- `src/view/pages/index.ts`：追加 B-01 导出。
- `src/view/pages/README.md`：追加 B-01 说明。
- `package.json`：`test:unit` 加入 `tests/boot.test.mjs`。
- `scripts/build-test-map.mjs`：登记 `TC-UI-06` 部分覆盖、`UI-AC-46`/`UI-AC-131` 部分覆盖口径；重新生成 `tests/case-map.csv`。

未修改：`src/app/*`、`src/view/ui/*`、其他页面、`src/core/save/*`、`src/assets/*`、`src/platform/*`、`config/*` 的业务实现；`src/main.ts` 仅替换为 B-01 启动装配。`.opencode/` 与 `attachments/` 为未跟踪目录，不提交。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/boot.test.mjs` | 0 | tests 9, pass 9, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 314, pass 314, fail 0（含本单 11 项与阶段 1–6 其他并行子单套件） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1739874 bytes, package sha256 `4016f2c716bf439b2ce1b7cfda30db44b778783ca0b5afd55db0c597cb99e99e`） | `dist/douyin/game.js`、`dist/meta/build-meta.json`（`main.ts` 已接入 boot 页面、资源加载与存档，本页计入产物） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1739874 bytes，同一 sha256） | `dist/meta/package-report.json` |
| `node scripts/render-b01-evidence.mjs` | 0 | `{"outDir":"evidence\\b01\\ui","count":4}` | `evidence/b01/ui/*.svg`、`*.json`、`render-summary.json` |
| Edge 无头截图（4 个 SVG） | 0 | 4 张 PNG 均为 750×1334 | `evidence/b01/ui/*.png` |

Edge 命令示例（每个 SVG 使用独立临时 `--user-data-dir`，结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b01-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b01\ui\SCR-00-SCR00-LD01.png" "file:///E:/codexProject/zzdjs/evidence/b01/ui/SCR-00-SCR00-LD01.svg"
```

## 状态帧与验收用例映射

| 状态帧 / 用例 | 结果 | 验证要点与证据 |
|---|---|---|
| `SCR00-LD01`（`SCR-00-SCR00-LD01.png/json`）、`UI-AC-131`、`TC-UI-06` | 部分覆盖（本地通过；真机/发行素材未验证） | 三号标签齐全、值「待发行提供」且无编号数字；健康忠告全文；适龄占位不写死 8+；无假百分比；循环条随时间移动、减少动效下静止；最短展示 3s（`tests/boot.test.mjs` + 本地渲染）。 |
| `SCR00-LD02`（`SCR-00-SCR00-LD02.png/json`）、`UI-AC-46` | 部分覆盖（本地通过；真机未验证） | 主标题「加载失败」、主信息「资源校验未通过，可重试或返回」、辅助「错误码 E-102」、重试/返回按钮；无「升级」提示；重试从点击时刻重新计 3s 最短展示。 |
| `SCR00-LD03`（`SCR-00-SCR00-LD03.png/json`）、`UI-AC-46` | 部分覆盖（本地通过；真机未验证） | 独立标题「版本不兼容」；升级/迁移失败文案；「不会覆盖旧存档」；与通用失败文案分离；未来版本存档加载后存储槽零写入、原 payload 不变；失败迁移映射到版本分支。 |
| `SCR00-LD05`（`SCR-00-SCR00-LD05.png/json`） | 本地通过 | 3s 满且加载完成后 300ms 进入；教学未完成 → `SCR-11`，已完成 → `SCR-01`；路由事件仅一次；冷启动读取存档 `teaching.completed` 决定路由；前 5s AppShell 无 overlay、无音频调用；加载/路由期间系统返回被吞掉。 |
| `TC-UI-02`（映射到 B-01） | 未执行（不在本单范围） | 该用例为战斗/准备画面展示双方武将与「折峡回阵」、不显示难度/地形效果，实际由 B-10/B-14 画面承接，本单不宣称覆盖。 |

## 单测覆盖摘要（`tests/boot.test.mjs`，9 项）

- D-04/R19/R24 文案：三号标签与值、无编号数字、健康忠告全文、适龄占位不写死 8+、发行提供值可覆盖、最短 3s/300ms/5s 常量。
- LD01 渲染：品牌插画预留区、标题、三格标识、健康忠告全文逐行拼接、适龄占位、加载文案、无 `%`、无独立 `8+`；循环条位移与 `reducedMotion` 静止；安全区内布局。
- LD02：主信息优先于错误码、字号层级、重试/返回 ≥88 高且在屏内、无「升级」字样。
- LD03：独立标题与文案、未来版本存档加载后零写入并保留原 payload、`migration_failed` 映射、渲染不含通用失败文案。
- 时序模型：加载提前完成等满 3s 再等 300ms；加载晚于 3s 时从完成时刻再等 300ms；教学完成路由 `SCR-01`/未完成 `SCR-11`；5s 弹窗窗口边界；`autoPlayMusic=false`；失败/版本立即切换。
- 加载映射：资源失败 `E-102`；真实 `SaveStore` 冷启动首次建档（教学未完成）→ `SCR-11`；写入教学完成后冷启动 → `SCR-01`；损坏存档 → 通用失败。
- AppShell 集成：前 5s 无 overlay、无音频调用、路由仅触发一次；失败点击重试重新加载并重新计 3s/300ms。
- 返回：失败/版本按钮与系统返回触发 `onBack` 来源；加载/路由期间返回被吞掉；加载期间点击无效。
- 边界静态检查：`boot.ts`/`core/boot` 不含 `tt.`、音频创建或随机数；模式层不直接取 `Date.now`。

## 未验证项与剩余风险

- **抖音开发者工具/真机画面**：未验证。PNG 来自本地 Canvas→SVG→Edge 无头渲染（750×1334，dpr=1）；真机字体替代、安全区/胶囊实际值、循环条动画流畅度与返回键接入由 E-09 验证。
- **发行/合规素材**：实际批准文号/网络游戏出版号/著作权登记号、最终适龄等级与抖音/CADPA 标准适龄图标/文案待发行/合规提供（HuangWei 暂代，对接人待指定）；未提供前按占位验收，上线前必须替换，不自创图标样式。
- **本地辅助错误码**：`E-102` 沿用线框示例；`S-101`/`S-102`/`S-103` 为本单定义的存档辅助码，是否纳入统一错误码表待产品/运维确认（`待确认`）。
- **导航接线**：`SCR-11` 教学页与 `SCR-01` 主界面尚未实现；`src/main.ts` 已用真实抖音平台、资源加载器与本地存档启动本页，但 `onRoute` 目前只记录路由目标并停留在加载页画面，真实跳转在 B-16/B-02 完成后联调；路由前 5 秒无弹窗与不自动播音乐已由单测与本页不调用音频接口保证。
- **包体**：`build:douyin` 已包含 `boot.ts`/`core/boot`/资源加载/存档与 `config/runtime.json`（72 files, 1,739,874 B）；抖音开发者工具/真机加载与总包体由 E-09 核对。
- **未提交改动**：按父任务阶段收口统一提交/推送；本单与其他阶段 6 子单改动同在工作区，证据 `buildCommit` 记为 `01bc9ac + 未提交阶段 6 改动（B-01）`。

## 回滚方式

删除 `src/core/boot/`、`src/view/pages/boot.ts`、`tests/boot.test.mjs`、`scripts/render-b01-evidence.mjs`、`evidence/b01/`；移除 `src/view/pages/index.ts` 末尾 B-01 导出块；从 `package.json` 的 `test:unit` 移除 `tests/boot.test.mjs`；删除 `src/view/pages/README.md` 的 B-01 章节；回退 `scripts/build-test-map.mjs` 中 `TC-UI-06`/`UI-AC-46`/`UI-AC-131` 覆盖项并运行 `npm.cmd run test:map:build`。`src/main.ts` 未修改，无需回滚。

## 下一步负责人与衔接

- 当前交付待父任务 JYKJ-44 收口与人类决策人验收。
- **B-16（JYKJ-83）** 实现 SCR-11 教学页、**B-02（JYKJ-74）** 实现 SCR-01 主界面后，在应用入口用 `runBootLoad({ resources: createResourceLoader(...), save: saveStore })` + `createBootPage({ load, onRoute })` 装配首启路由；`onRoute` 中 `route === "SCR-11"` 时以教学页替换根页，`"SCR-01"` 时进入主界面；保持前 5s 不打开任何公告/月卡/签到/活动/激励弹窗、不自动播音乐。
- **C-12/E-09（JYKJ-63/JYKJ-85）** 接入平台标准适龄图标资源并完成抖音开发者工具/真机画面、安全区与返回键验收；发行/合规信息由 HuangWei 暂代确认后替换三号值与适龄等级。

## 真机失败态修复（2026-12-19 追加）

- 抖音真机 `tt.createImage()` 图片对象使用 `addEventListener("load"/"error")` 或 `onload` 属性；原 `createDouyinResourceHost` 只接受 `onload(listener)` 方法，真实环境所有图片加载报 `unavailable` 并进入 LD02。现兼容 `addEventListener`、可赋值 `onload/onerror` 属性与旧回调方法三种形态，`tests/boot.test.mjs` 覆盖两种真机形态。
- LD02「返回」在根页面无上一页：平台接口新增 `lifecycle.exitMiniProgram()`（抖音调用 `tt.exitMiniProgram({ isFullExit: true })`，本地替身可注入），`src/main.ts` 的 `onBack` 已接入；「重试」在图片加载修复后正常重新加载。
- `npm.cmd test` 314/314、`build:douyin`/`package:check`（72 files / 1,739,874 B / sha256 `4016f2c716bf439b2ce1b7cfda30db44b778783ca0b5afd55db0c597cb99e99e`）通过；真机/开发者工具实机点击仍待用户复验。
