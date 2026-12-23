# B-07 未开放占位页（SCR-15/16/17 共用模板） — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-59（B-07）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0` / 基线 commit `a7bdc0b` + 未提交阶段 5 改动（B-07）
- 设计基线：`E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R24，§5.16–5.18 / §5.20 / §12.7）、`字战三国_UI状态表_v0.1.csv`（SCR-15/16/17）、`sys_design\字战三国_文档口径修订记录_D-04_v1.0.md`（D04-04）

## 结论

通过（本地验证范围）。按 UI 状态表 SCR-15/16/17 与 D-04 统一口径实现活动/商城/月卡共用「即将开放」空态模板与三入口跳转/返回：三屏统一显示「即将开放」，不再出现「功能暂未实现」/「敬请期待」；不摆假商品/假价格/未定权益；不接购买、支付、奖励、掉落，不依赖存档/兵营/掉落/网络模块。`typecheck`、`npm test`（134/134）、`config:check`、`build:douyin`、`package:check`、`test:map`、`assets:check` 全部通过。

> **F-15（JYKJ-119）后续修订**：本文件下方 B-07 原设计（角标/64px 图标/说明/返回按钮）已被 F-15 替换——现占位页仅保留顶栏标题与返回/安全区，页面主体仅居中大字「即将开放」；`evidence/b07/ui/*` 已按新口径重新渲染（PNG 17166/17166/17417/15708 字节）。详见 `evidence/f15/verification.md` 与 `tests/coming-soon.test.mjs`。

抖音开发者工具/真机上的实际画面与返回键接入未验证（由 B-02/E-09 承接）。

## 变更范围

新增：

- `src/view/pages/coming-soon.ts`：三屏定义（SCR-15 活动 / SCR-16 商城 / SCR-17 月卡）、统一标题「即将开放」、布局计算（图标 64、标题栏返回 + 页面名 + 角标、说明、返回按钮、安全区与大字适配）、Canvas 绘制、命中测试、`createComingSoonPage` 与 `openComingSoon(app, kind)`。
- `src/view/pages/coming-soon-demo.ts`：三入口演示根页（活动/商城/月卡 → 对应空态页 → 标题栏返回/返回按钮/系统返回），`getComingSoonState()` 探针与 `bootComingSoonDemoApp`。
- `src/view/pages/index.ts`、`src/view/pages/README.md`。
- `tests/coming-soon.test.mjs`（8 项）。
- `scripts/render-b07-evidence.mjs`、`evidence/b07/ui/*`（SVG/PNG/JSON 状态记录/render-summary）。

修改：

- `src/main.ts`：当前启动 B-07 三入口演示（B-00 画廊仍可通过导出创建）。
- `package.json`：`test:unit` 加入 `tests/coming-soon.test.mjs`。
- `README.md`：补充 B-07 说明并更新 B-00 中 `src/main.ts` 入口描述。

未修改：`src/app/*`、`src/view/ui/*`、`src/core/*`、`src/platform/*`、`config/*`、玩法/存档/支付/掉落相关模块未接入。`.opencode/` 为未跟踪运行目录，不提交。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/coming-soon.test.mjs` | 0 | tests 8, pass 8, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 134, pass 134, fail 0 | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts, content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c`） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1539872 bytes, package sha256 `3812b0512b0be3a7900083504673f756b0932f9837447ee2dce8544a8b4caa3f`） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1539872 bytes，同一摘要） | `dist/meta/package-report.json` |
| `npm.cmd run test:map` | 0 | PASS（244 rows: 113 TC + 131 UI-AC） | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1368520 bytes, audio 975348 bytes） | 终端输出 |
| `node scripts/render-b07-evidence.mjs` | 0 | 生成 5 个场景 SVG、4 份 UI 状态 JSON 与 render-summary.json | `evidence/b07/ui/*.svg`、`*.json` |
| Edge 无头截图（5 个 SVG） | 0 | 5 张 PNG 均为 750×1334（B07-entry 47806B / SCR-15-AC01 31925B / SCR-15-AC02 31925B / SCR-16 42162B / SCR-17 35687B） | `evidence/b07/ui/*.png` |

Edge 命令（示例，每个 SVG 一次，`--user-data-dir` 使用临时目录并在结束后删除）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$env:TEMP\edge-b07-<guid>" --window-size=750,1334 --screenshot="E:\codexProject\zzdjs\evidence\b07\ui\SCR-15-SCR15-AC01.png" "file:///E:/codexProject/zzdjs/evidence/b07/ui/SCR-15-SCR15-AC01.svg"
```

## 验收用例映射

| 用例 / UI-AC | 任务 | 结果 | 证据位置 | 备注 |
|---|---|---|---|---|
| UI-AC-91 活动主页 | JYKJ-59 | 通过（本地渲染） | `evidence/b07/ui/SCR-15-SCR15-AC01.png/.json`、`tests/coming-soon.test.mjs` | 显示「即将开放」+ 返回；不显示未定奖励；无「功能暂未实现」/「敬请期待」 |
| UI-AC-92 商城 | JYKJ-59 | 通过（本地渲染） | `evidence/b07/ui/SCR-16-SCR16-SH01.png/.json`、`tests/coming-soon.test.mjs` | 仅统一空态与返回；无商品卡/价格/概率数值/购买入口 |
| UI-AC-93 月卡 | JYKJ-59 | 通过（本地渲染） | `evidence/b07/ui/SCR-17-SCR17-MC01.png/.json`、`tests/coming-soon.test.mjs` | 仅统一空态与返回；无权益标签/价格/开通入口 |
| UI-AC-101 未开放入口可达 | JYKJ-59 | 通过（本地替身 + 本地渲染） | `evidence/b07/ui/SCR-15-SCR15-AC02.png/.json`、`evidence/b07/ui/B07-entry.png`、`tests/coming-soon.test.mjs` | 三入口不隐藏；点击进入统一空态（图标 64 + 说明 + 返回）；B-02 主界面尚未实现，入口由演示根页验证 |
| SCR15-AC01 / SCR15-AC02 / SCR16-SH01 / SCR17-MC01 | JYKJ-59 | 通过（本地） | `evidence/b07/ui/*.json` | 状态表四行逐项渲染与交互验证 |
| 三入口跳转与返回 | JYKJ-59 | 通过（本地替身） | `tests/coming-soon.test.mjs`（`demo app opens all three entries...`） | 标题栏返回 / 返回按钮 / 系统返回三种路径均回到入口；重进可用；根页系统返回不消费 |
| 无假商品/假价格/功能缺失文案 | JYKJ-59 | 通过（代码 + 渲染断言） | `tests/coming-soon.test.mjs`（前两项） | 文案与渲染文本均不含禁用词、假交易文案、货币符号/价格数字；按钮仅「返回」 |
| 主流程不依赖商城 | JYKJ-59 | 通过（静态检查 + 模块边界） | `tests/coming-soon.test.mjs`（最后一项） | `src/view/pages/*` 不导入 `core/*`、抖音宿主、支付/网络/掉落模块；无支付/奖励调用 |
| 布局/安全区/大字/高对比/减少动效 | JYKJ-59 | 通过（本地） | `tests/coming-soon.test.mjs` | 图标固定 64；返回按钮高 96 ≥88；900px 胶囊避让未侵占；安全区上 80/下 68 与大字体偏好下均在 750×1334 内无越界 |

## 未验证项与剩余风险

- **抖音开发者工具 / 真机画面与返回键**：未验证。本记录截图来自本地 Canvas→SVG→Edge 无头渲染；未在抖音开发者工具或真机观察字体替代、胶囊避让与风格化差异。由 B-02 接入主界面入口后配合 E-09 真机验收。
- **B-02 主界面入口未实现**：本单只交付可复用模板与 `openComingSoon(app, kind)` + 演示根页；B-02（JYKJ-74）需在主界面左列商城/月卡/活动入口接入 `openComingSoon`。当前演示根页标题与说明为开发演示用途，不进入正式主流程。
- **正式中文字体**：沿用 B-00 的系统 `serif`/`sans-serif` 占位，未引入正式字体（U5，见 B-00 未验证项）。
- **SCR-16b 结构帧 / 后续开放态**：按规格首版不可达、未实现；未来开放商城/月卡/活动时需重新走需求与合规确认，不在本模板内扩展。
- **未提交改动**：本单改动尚未提交 Git（按父任务阶段收口统一提交/推送）；`evidence/b07/ui/*.json` 中 `buildCommit` 记为 `a7bdc0b + 未提交阶段 5 改动（B-07）`。

## 下一责任与衔接

- 当前交付已交回父任务 JYKJ-44 收口；待人类决策人验收后在 JYKJ-59 确认。
- 后续：B-02（JYKJ-74）在主界面接入三入口并调用 `openComingSoon`；B-01/B-05 如需「即将开放」角标可复用 `COMING_SOON_HEADING` 与模板文案；E-09 真机验收。
- 回滚方式：删除 `src/view/pages/`、`tests/coming-soon.test.mjs`、`scripts/render-b07-evidence.mjs`、`evidence/b07/`，并将 `src/main.ts` 恢复为 `bootGalleryApp(createDouyinPlatform())`、`package.json` 与 `README.md` 还原。
