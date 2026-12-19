# A-01 应用壳接口说明与使用示例

本目录提供最小应用壳，不含具体业务页面；所有平台能力都通过 `src/platform/types.ts` 的 `Platform` 接口调用。

## 模块

| 文件 | 职责 |
|---|---|
| `index.ts` | `createApp` 组装页面栈、弹层、输入分发、渲染循环、错误边界；导出各子模块与类型 |
| `types.ts` | `Page` / `Overlay` / `TouchInput` / `RenderContext` 接口 |
| `page-stack.ts` | 页面栈：`push` / `replace` / `pop` / `popToRoot` / `current` / `depth` / `pages` |
| `overlay-manager.ts` | 弹层栈：`push` / `pop` / `remove` / `top` / `all` / `isEmpty` / `clear` |
| `input-dispatcher.ts` | 触摸分发：屏幕→逻辑坐标换算、`tap`、长按（默认 400ms）、移动容差（默认 12 逻辑像素）、`cancel` |
| `render-loop.ts` | Canvas 帧循环：可注入 `now` / `FrameScheduler`，隐藏时暂停调度，`deltaMs` 上限默认 100ms |
| `error-boundary.ts` | 错误边界：捕获页面/弹层生命周期、更新、渲染、输入和返回键异常，记录最近错误与计数 |
| `demo.ts` | 本地替身演示：`createDemoApp` / `bootDemoApp`，主页→详情→返回→通用弹层 |
| `../view/canvas/viewport.ts` | 750×1334 逻辑坐标到设备屏幕/backing Canvas 的视口换算与 Canvas 创建 |

## 页面与弹层

```ts
import type { Page, Overlay, RenderContext, TouchInput } from "./index.ts";

const page: Page = {
  id: "home",
  onEnter() {},
  onPause() {},
  onResume() {},
  onExit() {},
  update(deltaMs, now) {},
  render(frame: RenderContext) {
    const { context, logicalWidth, logicalHeight } = frame;
    context.fillStyle = "#0f172a";
    context.fillRect(0, 0, logicalWidth, logicalHeight);
  },
  onInput(input: TouchInput) {
    if (input.type === "tap") {
      // 命中按钮后调用 app.pushPage(...) / app.openOverlay(...)
      return true;
    }
    return false;
  },
  handleBack() {
    // 返回 true 表示已消费；false 时应用默认尝试弹栈，根页面返回 false 交给宿主
    return false;
  },
};

const overlay: Overlay = {
  id: "confirm",
  dismissible: true, // 默认 true；false 时返回键由弹层消费且不关闭
  modal: true,       // 默认 true；false 时未消费的输入继续传给页面
  render(frame) {},
  onInput(input) {
    return true;
  },
};
```

- 生命周期：`pushPage` 触发旧页 `onPause` 与新页 `onEnter`；`popPage` 触发离开页 `onExit` 与恢复页 `onResume`；`replacePage` 触发 `onExit`/`onEnter`。
- `handleShow`/`handleHide` 经 `Platform.lifecycle` 订阅：隐藏时页面 `onPause` 且帧循环停止调度，显示时页面 `onResume` 且恢复调度。
- `back()` 顺序：错误恢复 → 最上层弹层（`handleBack`，否则可关闭弹层自动关闭，不可关闭弹层消费返回键）→ 当前页面 `handleBack` → 页面栈深度大于 1 时弹栈 → 返回 `false`。
- 输入路由：最上层弹层 `onInput` 返回 `true` 即消费；`modal !== false` 的弹层会拦截未消费输入；非模态弹层未消费时继续传给当前页面。
- 错误边界：`page.render` / `page.update` / `page.input` / `page.back` / `overlay.*` 抛出异常时记录 `source`、`message`、`count` 并进入错误态；帧循环继续运行并绘制安全错误页，点按或 `back()` 可清除错误并恢复渲染。

## 启动示例

```ts
import { createApp, createLocalPlatform, createDefaultFrameScheduler } from "./src/app/index.ts";
import { createDouyinPlatform } from "./src/platform/douyin/index.ts";

const platform = createDouyinPlatform(); // 本地替身用 createLocalPlatform()

const app = createApp({
  platform,
  root: {
    id: "boot",
    render(frame) {
      const { context, logicalWidth, logicalHeight } = frame;
      context.fillStyle = "#0f172a";
      context.fillRect(0, 0, logicalWidth, logicalHeight);
    },
  },
});

const booted = app.boot();
if (!booted.ok) {
  // 通过 Platform 返回的失败码降级或提示；不直接访问 tt.*
  console.error(booted.code, booted.message);
}
```

`src/main.ts` 当前启动 `bootDemoApp(createDouyinPlatform())`，在本地替身/抖音宿主下可直接演示：
主页 `GO DETAIL` → 详情页 → 返回主页；`OPEN OVERLAY` → 通用弹层 → 关闭或返回键关闭；主页 `SYSTEM BACK` 根页面返回未消费。

## 测试与验证

```powershell
npm.cmd run typecheck
node --test tests/app-shell.test.mjs
npm.cmd test
npm.cmd run build:douyin
npm.cmd run package:check
```

`tests/app-shell.test.mjs` 覆盖视口换算、页面栈、弹层、输入手势、帧循环、错误边界和本地替身下的启动→切换→返回→弹层链路。
