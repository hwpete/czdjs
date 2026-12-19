# B-00 通用组件与设计令牌

本目录实现 `字战三国_UI设计规格_v0.1.md` §4 设计令牌与 §10 组件库的 Canvas 绘制/交互基础，不包含具体业务页面逻辑；后续页面工单（B-01/B-02/B-05/B-10 等）直接组合这些组件。

## 模块

| 文件 | 职责 |
|---|---|
| `tokens.ts` | 色板（浅纸底/朱红三级/墨绿进度/装饰金 `#7A5A1A`）、字号阶梯、间距、圆角、描边、动效时长、触控最小 88、胶囊避让 200、对比度工具与大字/高对比/减少动效解析 |
| `draw.ts` | 圆角矩形/圆/虚线框/文本/两行截断等 Canvas 2D 基础绘制（仅使用 `PlatformCanvas2DContext` 已有方法） |
| `nine-slice.ts` | 九宫格切分 `computeNineSlice` 与绘制遍历 `drawNineSlice`（角固定、边/中心拉伸、目标过小时按比例夹紧） |
| `button.ts` | 九宫格按钮：主/次/危险/图标；常态/按下/禁用/加载/焦点；命中区最小 88×88、视觉图标 48 |
| `title-bar.ts` | 标题栏：默认 88 高（主界面 104 常量）、安全区上边距、返回与右侧动作各 88×88、右上 200 避让区、不重叠布局 |
| `modal.ts` | 通用二次确认（OVL-04）：遮罩 `bg/overlay` 55%、L2 卡片、双按钮各 88 高、危险语气描边式、默认焦点（危险=取消）、返回/点外关闭与不可关闭拦截、单次结算 |
| `toast.ts` | 原因提示条（OVL-03）：原因文案最多两行、左侧语气色条、目标高亮、成功/信息默认 1.5s 自动消失、失败/警告常驻到操作/关闭、非模态不拦截输入 |
| `list-row.ts` | 列表行：无外框、底部 1px `line/list`、选中左 6px `action/primary` + `accent-soft` 底纹、禁用文本、头像/碎片前导 |
| `glyph-card.ts` | 字牌底框：纸纹底、2px 青铜边、底部 4px 类型色条（青铜/朱红/墨绿）、选中 3px 朱红、禁用/空位/换字中、墨绿进度条（不承载信息的进度不用装饰金） |
| `safe-area.ts` | 安全区：平台 `safeArea` 屏幕像素→750×1334 逻辑设计像素，含留边/刘海/横屏场景，输出内容区 |
| `interaction.ts` | `createActionGate`：200ms 连点去重 + 横滑结束后 200ms 资源操作保护 |
| `gallery.ts` | 组件画廊（`createGalleryApp`/`bootGalleryApp`）：默认状态、偏好开关、按钮全状态、列表行、字牌底框、确认弹窗、成功/失败提示；`getGalleryState()`/`__gameAutomation__.getState()` 暴露探针状态供测试 |
| `index.ts` | 统一导出 |

## 使用示例

```ts
import { createTheme, drawButton, openConfirm, openToast } from "../view/ui/index.ts";

const theme = createTheme({ largeText: false, highContrast: false, reducedMotion: false });

// 在 Page.render(frame) 内：
drawButton(frame.context, theme, {
  rect: { x: 16, y: 200, width: 231, height: 96 },
  label: "锁定本回合",
  variant: "primary",
});

// 覆盖层需传入 AppShell：
openConfirm(app, theme, {
  tone: "danger",
  title: "退出当前对局？",
  message: "掉局不掉碎片、不清养成。",
  onConfirm() {},
  onCancel() {},
});

openToast(app, theme, {
  tone: "failure",
  title: "操作失败",
  message: "金币不足，还差 2 金",
  targetRect: { x: 16, y: 200, width: 231, height: 96 },
});
```

## 偏好钩子

- `createTheme({ largeText: true })`：正文/说明/字牌字号 ×1.25，行高 ×1.2，所有字号仍 ≥20。
- `createTheme({ highContrast: true })`：更深的正文/边线/危险/焦点色，L1 2px、L2 3px 描边增强。
- `createTheme({ reducedMotion: true })`：所有补间时长归 0、`pulse=false`、按下缩放=1；保留状态变化与数字跳变；200ms 交互去重不受影响。

## 组件画廊与验证

`src/main.ts` 当前启动组件画廊（B-00 交付物；B-01 启动页接入后替换）。本地替身启动后可用 `__gameAutomation__.getState()` 读取偏好/最后一次操作/弹窗结果/提示/安全区等状态。

```powershell
npm.cmd run typecheck
node --test tests/ui-kit.test.mjs
npm.cmd test
node scripts/render-ui-evidence.mjs   # 生成 evidence/b00/ui/*.svg
```

PNG 截图由本机 Edge 无头模式将上述 SVG 渲染为 750×1334 像素（命令与限制见 `evidence/b00/verification.md`）；该截图为本地渲染证据，不替代抖音开发者工具/真机截图（见未验证项）。
