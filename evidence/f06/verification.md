# F-06 全屏 UI 安全区优化验证记录

日期：2026-12-20
范围：仅 AI 本地、仅抖音小游戏；不改玩法数值、配置表语义、存档 schema。

## 改动摘要

- `src/view/ui/safe-area.ts`
  - `SafeAreaInsets` 新增 `topStart` 与 `bottomSafe`，保留原始 `top`/`bottom` 系统安全区值。
  - `topStart = max(systemTop, capsule.bottom + 8)`；无胶囊时回退 `max(systemTop, statusBarHeight/scale, 88)`。
  - `bottomSafe = max(systemBottom, 32)`；iPhone 等已有 68 设计px 底部 inset 时取 68，不叠加 32。
  - `getCapsuleAwareContentRight` 无胶囊或顶栏在胶囊下方时返回正常右边距 734（750 - 16），仅垂直重叠时按 `capsule.x - 8` 避让。
- `src/view/ui/title-bar.ts`：无胶囊时不再固定预留 200px 右侧空白，使用正常右边距。
- `src/platform/types.ts`：`PlatformSystemInfo` 增加可选 `statusBarHeight` 供胶囊缺失回退使用。
- 页面与弹层统一改用 `safeArea.topStart` / `safeArea.bottomSafe`：boot、tutorial、home、loadout、dex、settings、profile、match、prep、prep-actions、tech、tech-readonly、lock-reveal、battle、result、reference、coming-soon、coming-soon-demo、compliance、reconnect、confirm-demo、gallery；主界面无真实胶囊时仍按占位胶囊位置避让图标。
- 页面初始 `safeArea` 默认值对齐本地兜底 `topStart=88`、`bottomSafe=32`，避免首次渲染前布局跳变。

## 本地验证结果

| 检查 | 结果 |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd test` | PASS，470/470（含新增 3 个 F-06 用例） |
| `npm.cmd run config:check` | PASS（config_version 2.0.0，35 artifacts） |
| `npm.cmd run assets:check` | PASS（49 resources，1,368,520 bytes） |
| `npm.cmd run test:map` | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm.cmd run build:douyin` | PASS（72 files，2,626,923 bytes，sha256 `e018ef92d788055d0a3a52b1eee731ac40639c3db29e09d901a86f0dd693b999`；基于当前工作区，含既有未提交 B-19 改动） |
| `npm.cmd run package:check` | PASS（72 files，2,626,923 bytes，同 sha256） |
| `node scripts/check-f06-safe-area.mjs` | PASS，输出见 `evidence/f06/smoke-output.json` |

## 几何断言（`tests/fullscreen-cases.mjs`）

- 400×890 实测胶囊 `(312.8,10)-(392,42)`：胶囊逻辑 bottom=78.75，`topStart=86.75`（≥86.75），`bottomSafe=32`，顶栏与胶囊无垂直重叠时 `contentRight=734`。
- 360×800：`topStart=95.5`、`bottomSafe=32`、`contentRight=734`。
- 390×844：`topStart=88.77`、`bottomSafe=32`、`contentRight=734`。
- 393×852：`topStart=88.15`、`bottomSafe=32`、`contentRight=734`。
- 胶囊缺失：400×890 回退 `topStart=88`（高于 safeArea top=45）；提供 `statusBarHeight=60` 时回退到 112.5；iPhone 375×812 safeArea top=122.5px → 245 逻辑px 仍保留。
- iPhone 底部 inset：375×812 bottom=778 → 逻辑 68，`bottomSafe=68`（不叠加为 100）。
- 胶囊重叠旧场景（0..88 顶栏）保留 `contentRight=579`（capsule.x 586.5 - 8 取整）。

## 逐页布局断言（实测 400×890 胶囊参数，`topStart=86.75`、`bottom=1636.75`）

- 启动：进度条底部 ≤ 1636.75。
- 教学：顶栏 y=86.75，操作区底部=1636.75。
- 主界面：顶栏 y=86.75，底部导航底部=1636.75。
- 阵容：底部导航底部=1636.75。
- 图鉴：底部导航底部=1636.75，网格在导航上方。
- 设置：滚动视口底部=1636.75。
- 个人信息：卡片在 86.75–1636.75 内并居中。
- 匹配：顶栏 y=86.75，操作按钮底部=1620.75（安全区上方 16）。
- 备战：操作区底部=1636.75。
- 科技三选一/只读：面板与卡片在 86.75–1636.75 内。
- 锁定公开：操作区底部=1636.75。
- 战斗：顶栏 y=86.75，操作区底部=1636.75。
- 结算：主按钮底部=1620.75（安全区上方 16）。
- 断线重连：内容底部=1636.75。
- 资料/百科：内容底部=1628.75。
- 未开放/合规：返回按钮/卡片底部 ≤ 1636.75。
- 确认弹层：卡片在 86.75–1636.75 内；遮罩铺满逻辑高度。

## 未验证项与剩余风险

- 小米 400×890 与 iPhone 真机/抖音开发者工具的圆角、胶囊、手势条实际观感与点击命中：**未验证**（当前环境无真机/开发者工具运行证据）。
- 真机长按/滑动滚动时底部安全区是否出现回弹或抖动：**未验证**（本地布局断言与滚动测试通过）。
- 构建/包体数值基于当前工作区，工作区包含既有未提交的 B-19 改动；本单提交不包含 B-19 文件改动。
