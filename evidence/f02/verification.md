# F-02 胶囊避让区适配修复验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-91（F-02，父任务 JYKJ-44 / CZDJS-0008）

## 实测输入（HuangWei 提供）

```text
[CZDJS] systemInfo screen=400x890 pixelRatio=3 capsule=312.8000183105469,10,392.0000228881836,42
```

- 视口规则：750×1334 逻辑坐标；`scale = min(400/750, 890/1334) = 0.533333`，`offsetX = 0`，`offsetY ≈ 89.2667`。
- 逻辑胶囊：`x ≈ 586.5`，`y ≈ -148.63`，`width = 148.5`，`height = 60`，`right ≈ 735`，`bottom ≈ -88.63`。
- 结论：胶囊完全位于画布上方黑边，不与顶栏垂直重叠，顶栏内容使用正常右边距 `contentRight = 734`，不再保留固定 200px 空白；若胶囊与顶栏垂直范围重叠，使用 `min(734, capsule.x - 8)`。

## 实现范围

- `src/platform/types.ts`：新增只读 `PlatformCapsuleRect` 与 `PlatformSystemInfo.capsule`。
- `src/platform/douyin/index.ts`：`getSystemInfo` 依次尝试 `getMenuButtonLayout`、`getMenuButtonBoundingClientRect`、`getCustomButtonBoundingClientRect` 读取真实胶囊；对疑似物理 px 的返回按 `pixelRatio` 归一化；以只读 getter 附加到 `capsule`，不可用时保持 `undefined`。
- `src/view/ui/safe-area.ts`：`computeSafeAreaInsets` 输出逻辑胶囊坐标；新增 `getCapsuleAwareContentRight` 按胶囊与顶栏垂直重叠动态计算右边界，无胶囊时保持 `750 - 200 = 550` 降级。
- `src/view/ui/title-bar.ts` 与各页面顶栏接入胶囊参数：教程、备战、战斗、锁定公开、科技、主界面、图鉴、阵容、设置、未开放占位、合规、资料页。
- `src/view/pages/home.ts`：存在真实胶囊时隐藏「胶囊避让区」占位框，顶栏图标按动态右边界排布。
- `src/game/runtime.ts`：启动日志输出 `[CZDJS] systemInfo screen=... pixelRatio=... capsule=...`。

## 本地命令验证（实际结果）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `npm.cmd test` | 0 | tests 455 / pass 455 / fail 0 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0，35 artifacts） |
| `npm.cmd run assets:check` | 0 | PASS（49 resources，1,368,520 bytes） |
| `npm.cmd run test:map` | 0 | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2,625,224 bytes，sha256 `3f63fbf61b253ca9d5810820e04711712d9cdf0594e07c22fa7ae586c69054bf`） |
| `npm.cmd run package:check` | 0 | PASS（72 files，2,625,224 bytes，sha256 `3f63fbf61b253ca9d5810820e04711712d9cdf0594e07c22fa7ae586c69054bf`） |

说明：执行上述命令时工作区同时存在 JYKJ-90（B-19）未提交改动；F-02 改动单独暂存/提交，B-19 改动保留在工作区。

## 自动化覆盖点

- `tests/ui-kit.test.mjs`：
  - 实测参数 `screen=400x890, pixelRatio=3, capsule=(312.8,10,392,42)` → 逻辑胶囊 `x≈586.5、y≈-148.63、right≈735、bottom≈-88.63`，顶栏无重叠时 `contentRight=734`。
  - 375×667 iPhone 形重叠场景 → `contentRight = capsule.x - 8 = 592`；胶囊位于顶栏下方时回退正常边距 734。
  - 375×812 Android 上下黑边场景 → 胶囊 `y < 0`，顶栏使用 734。
- `tests/platform-douyin.test.mjs`：
  - `getMenuButtonLayout` 成功返回真实胶囊。
  - `getMenuButtonBoundingClientRect` 回退读取并按 `pixelRatio` 归一化物理 px。
  - 宿主无胶囊 API 时 `capsule` 为 `undefined`，不抛异常。

## 追加修复（用户反馈「还是不对」）

- 反馈截图：Android 真机（400×890）主界面。胶囊位于顶部黑边、顶栏已使用正常右边距，但主界面「设置/教程」的可见 44px 图标框在 88px 热区内居中，导致可见右边缘停在逻辑 `712`，与胶囊右边缘（逻辑约 `735`）及 `contentRight=734` 相差约 22 逻辑 px，视觉上仍未贴齐右侧。
- 修复：`src/view/pages/home.ts` 的 `buildTopIcon` 将 44px 可见图标框在 88px 热区内右对齐（可见右边缘 = 热区右边缘 = `contentRight`），标签中心同步对齐图标框中心；88px 热区与点击行为不变。
- 回归测试：`tests/home.test.mjs` 新增断言——实测参数下主界面隐藏胶囊占位框，教程/设置可见图标框右边缘分别等于 `734` 与 `734-88-12`；iPhone 重叠场景右边缘等于 `capsule.x - 8 = 272`。
- 复跑结果见下方「追加修复验证」。

### 追加修复验证

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `node --test tests/home.test.mjs` | 0 | tests 16 / pass 16 / fail 0 |
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `npm.cmd test` | 0 | tests 461 / pass 461 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files，2,628,931 bytes，sha256 `477709282ff8af1e7713c623d3fd3220ac5524f01921cfd2aa39fd9741e96d6c`） |
| `npm.cmd run package:check` | 0 | PASS（72 files，2,628,931 bytes，sha256 `477709282ff8af1e7713c623d3fd3220ac5524f01921cfd2aa39fd9741e96d6c`） |

仍**未验证**：修复后小米/iPhone 真机或开发者工具截图；需重新构建导入 `dist/douyin/` 复核主界面可见图标右边缘与胶囊右边缘对齐。

## 未验证项与下一步

- **未验证**：抖音开发者工具/小米 Android 与 iPhone 真机截图与实际视觉对齐、胶囊遮挡、点击命中、横竖屏/安全区变化；本环境未执行真机或开发者工具截图。
- 真机复核步骤：
  1. `npm.cmd run build:douyin`，在抖音开发者工具分别导入小米 Android 与 iPhone 设备配置的 `dist/douyin/`。
  2. 查看启动日志确认 `[CZDJS] systemInfo ... capsule=...` 的屏幕、像素比与胶囊坐标与宿主一致。
  3. 依次检查主界面、教程、图鉴、阵容、设置、备战、科技、战斗、锁定公开、占位/合规/资料页：Android 胶囊在画布上方黑边时顶栏右侧应使用正常边距（无固定 200px 空白）；iPhone 胶囊与顶栏重叠时右侧按钮/文本应在 `capsule.x - 8` 左侧且无遮挡。
  4. 切换横竖屏/重启宿主复测，并保存截图与日志作为后续 T-01/E-09 证据。
