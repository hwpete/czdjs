import { createApp } from "../../app/index.ts";
import type { AppShell, AppShellOptions } from "../../app/index.ts";
import type {
  Page,
  RenderContext,
  TouchInput,
} from "../../app/types.ts";
import type {
  Platform,
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "./button.ts";
import type { ButtonSpec } from "./button.ts";
import { drawText, fillRoundedRect } from "./draw.ts";
import { drawGlyphCard, hitTestGlyphCard } from "./glyph-card.ts";
import type { GlyphCardSpec } from "./glyph-card.ts";
import { createActionGate } from "./interaction.ts";
import { drawListRow } from "./list-row.ts";
import type { ListRowSpec } from "./list-row.ts";
import { openConfirm } from "./modal.ts";
import type { Rect } from "./nine-slice.ts";
import { computeSafeAreaInsets } from "./safe-area.ts";
import type { SafeAreaInsets } from "./safe-area.ts";
import { drawTitleBar, hitTestTitleBar, layoutTitleBar } from "./title-bar.ts";
import { openToast } from "./toast.ts";
import type { ToastOverlay, ToastOptions } from "./toast.ts";
import { createTheme, token } from "./tokens.ts";
import type { UiPreferences, UiTheme } from "./tokens.ts";

export interface GalleryPreferences extends UiPreferences {
  readonly largeText: boolean;
  readonly highContrast: boolean;
  readonly reducedMotion: boolean;
}

export interface GalleryState {
  readonly preferences: GalleryPreferences;
  readonly lastAction: string;
  readonly confirmResult: string;
  readonly confirmCalls: number;
  readonly cancelCalls: number;
  readonly selectedRow: number;
  readonly selectedGlyph: number;
  readonly toastVisible: boolean;
  readonly toastTone: string | null;
  readonly safeArea: SafeAreaInsets;
  readonly bodyFontSize: number;
  readonly reducedMotion: boolean;
  readonly gateProcessing: boolean;
}

export interface GalleryApp extends AppShell {
  getGalleryState(): GalleryState;
}

export interface GalleryOptions {
  readonly now?: () => number;
  readonly scheduler?: AppShellOptions["scheduler"];
}

interface GalleryLayout {
  readonly titleBar: ReturnType<typeof layoutTitleBar>;
  readonly toggles: readonly Rect[];
  readonly primaryRow: readonly Rect[];
  readonly stateRow: readonly Rect[];
  readonly rows: readonly Rect[];
  readonly glyphs: readonly Rect[];
  readonly actionsA: readonly Rect[];
  readonly actionsB: readonly Rect[];
  readonly infoY: number;
}

const TOGGLE_LABELS = ["大字", "高对比", "动效"] as const;

function rowRects(
  y: number,
  height: number,
  count: number,
  width: number,
  gap: number,
  startX = 16,
): Rect[] {
  const rects: Rect[] = [];
  for (let index = 0; index < count; index += 1) {
    rects.push(
      Object.freeze({
        x: startX + index * (width + gap),
        y,
        width,
        height,
      }),
    );
  }
  return rects;
}

function computeGalleryLayout(
  theme: UiTheme,
  safeTop: number,
): GalleryLayout {
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    hasBack: true,
    title: "B-00 通用组件",
    actions: [
      { id: "settings", label: "置" },
      { id: "tutorial", label: "教" },
    ],
  });
  let y = titleBar.totalHeight + 4;
  const toggles = rowRects(y + 30, 88, 3, 231, 12);
  y += 30 + 88 + 8;
  const primaryRow = rowRects(y + 30, 96, 3, 231, 12);
  y += 30 + 96 + 8;
  const stateRow = rowRects(y + 30, 88, 4, 170, 12);
  y += 30 + 88 + 8;
  const rows: Rect[] = [];
  for (let index = 0; index < 2; index += 1) {
    rows.push(
      Object.freeze({
        x: 16,
        y: y + 30 + index * theme.layout.listRowHeight,
        width: LOGICAL_WIDTH - 32,
        height: theme.layout.listRowHeight,
      }),
    );
  }
  y += 30 + theme.layout.listRowHeight * 2 + 8;
  const glyphs = rowRects(y + 30, 106, 5, 106, 12);
  y += 30 + 106 + 8;
  const actionsA = rowRects(y + 30, 88, 2, 350, 18);
  const actionsB = rowRects(y + 30 + 96, 88, 2, 350, 18);
  y += 30 + 88 + 8 + 88 + 8;
  return Object.freeze({
    titleBar,
    toggles,
    primaryRow,
    stateRow,
    rows,
    glyphs,
    actionsA,
    actionsB,
    infoY: y,
  });
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function drawSectionLabel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  text: string,
  x: number,
  y: number,
): void {
  drawText(context, text, x, y + 15, {
    size: theme.typography.caption,
    color: token(theme, "text/secondary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
}

export function createGalleryApp(
  platform: Platform,
  options: GalleryOptions = {},
): GalleryApp {
  const now = options.now ?? Date.now;
  const systemInfoResult = platform.canvas.getSystemInfo();
  const systemInfo: PlatformSystemInfo | undefined = systemInfoResult.ok
    ? systemInfoResult.value
    : undefined;
  let preferences: GalleryPreferences = Object.freeze({
    largeText: false,
    highContrast: false,
    reducedMotion: false,
  });
  let theme: UiTheme = createTheme(preferences);
  const gate = createActionGate({ now });
  let lastAction = "就绪";
  let confirmResult = "无";
  let confirmCalls = 0;
  let cancelCalls = 0;
  let selectedRow = 0;
  let selectedGlyph = 1;
  let toast: ToastOverlay | null = null;
  let toastTone: string | null = null;
  let safeArea: SafeAreaInsets = Object.freeze({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    contentWidth: LOGICAL_WIDTH,
    contentHeight: LOGICAL_HEIGHT,
    logicalHeight: LOGICAL_HEIGHT,
    topStart: 88,
    bottomSafe: 32,
  });
  let app: GalleryApp | null = null;

  const currentSafeTop = (): number => {
    const viewport = app?.getState().viewport;
    if (!viewport) {
      return 0;
    }
    safeArea = computeSafeAreaInsets(systemInfo, viewport);
    return safeArea.topStart;
  };

  const closeActiveToast = (): void => {
    if (!toast) {
      return;
    }
    const overlays = app?.getState().overlays ?? [];
    if (overlays[overlays.length - 1] === "toast") {
      app?.closeOverlay();
    }
    toast = null;
    toastTone = null;
  };

  const showToast = (toastOptions: ToastOptions): void => {
    if (!app) {
      return;
    }
    closeActiveToast();
    const overlay = openToast(app, theme, {
      ...toastOptions,
      id: "toast",
      onDismiss() {
        toast = null;
        toastTone = null;
      },
    });
    toast = overlay;
    toastTone = overlay.getState().tone;
    lastAction = `提示：${toastOptions.title ?? toastOptions.message}`;
  };

  const openGalleryConfirm = (tone: "default" | "danger"): void => {
    if (!app) {
      return;
    }
    closeActiveToast();
    openConfirm(app, theme, {
      id: "confirm-dialog",
      tone,
      title: tone === "danger" ? "退出当前对局？" : "确认操作？",
      message:
        tone === "danger"
          ? "掉局不掉碎片、不清养成。"
          : "该操作将立即生效，是否继续？",
      confirmLabel: "确认",
      cancelLabel: "取消",
      onConfirm() {
        confirmCalls += 1;
        confirmResult = "确认";
        lastAction = "弹窗：确认";
      },
      onCancel() {
        cancelCalls += 1;
        confirmResult = "取消";
        lastAction = "弹窗：取消";
      },
    });
    lastAction = tone === "danger" ? "打开：退出确认" : "打开：通用确认";
  };

  const updatePreference = (
    key: "largeText" | "highContrast" | "reducedMotion",
  ): void => {
    preferences = Object.freeze({
      ...preferences,
      [key]: !preferences[key],
    });
    theme = createTheme(preferences);
    const label =
      key === "largeText"
        ? `大字：${preferences.largeText ? "开" : "关"}`
        : key === "highContrast"
          ? `高对比：${preferences.highContrast ? "开" : "关"}`
          : `动效：${preferences.reducedMotion ? "减少" : "正常"}`;
    lastAction = label;
  };

  const buildButtonSpecs = (layout: GalleryLayout): {
    toggles: ButtonSpec[];
    primaryRow: ButtonSpec[];
    stateRow: ButtonSpec[];
    actionsA: ButtonSpec[];
    actionsB: ButtonSpec[];
  } => {
    const toggleValues = [
      preferences.largeText,
      preferences.highContrast,
      preferences.reducedMotion,
    ];
    const toggles: ButtonSpec[] = layout.toggles.map((rect, index) => {
      const on = toggleValues[index];
      const label =
        index === 2
          ? `动效：${on ? "减少" : "正常"}`
          : `${TOGGLE_LABELS[index]}：${on ? "开" : "关"}`;
      return {
        id: `toggle-${index}`,
        rect,
        label,
        variant: "secondary",
        state: on ? "focused" : "normal",
      };
    });
    const primaryRow: ButtonSpec[] = [
      {
        id: "btn-primary",
        rect: layout.primaryRow[0],
        label: "主按钮",
        variant: "primary",
        state: gate.isProcessing(now()) ? "loading" : "normal",
      },
      {
        id: "btn-secondary",
        rect: layout.primaryRow[1],
        label: "次按钮",
        variant: "secondary",
      },
      {
        id: "btn-danger",
        rect: layout.primaryRow[2],
        label: "危险按钮",
        variant: "danger",
      },
    ];
    const stateRow: ButtonSpec[] = [
      {
        id: "btn-loading",
        rect: layout.stateRow[0],
        label: "加载",
        variant: "secondary",
        state: "loading",
      },
      {
        id: "btn-disabled",
        rect: layout.stateRow[1],
        label: "禁用",
        sublabel: "冷却中",
        variant: "secondary",
        state: "disabled",
        disabledReason: "冷却中",
      },
      {
        id: "btn-icon",
        rect: layout.stateRow[2],
        label: "置",
        variant: "icon",
      },
      {
        id: "btn-focused",
        rect: layout.stateRow[3],
        label: "焦点",
        variant: "secondary",
        state: "focused",
      },
    ];
    const actionsA: ButtonSpec[] = [
      {
        id: "open-danger-confirm",
        rect: layout.actionsA[0],
        label: "确认弹窗（危险）",
        variant: "secondary",
      },
      {
        id: "open-default-confirm",
        rect: layout.actionsA[1],
        label: "确认弹窗（普通）",
        variant: "secondary",
      },
    ];
    const actionsB: ButtonSpec[] = [
      {
        id: "toast-success",
        rect: layout.actionsB[0],
        label: "成功提示",
        variant: "secondary",
      },
      {
        id: "toast-failure",
        rect: layout.actionsB[1],
        label: "失败提示 OVL-03",
        variant: "secondary",
      },
    ];
    return { toggles, primaryRow, stateRow, actionsA, actionsB };
  };

  const buildRowSpecs = (): ListRowSpec[] => [
    {
      title: "关羽",
      subtitle: "蜀 · 骑兵 · 攻 92 / 防 78",
      leading: "avatar",
      leadingText: "关",
      trailingText: selectedRow === 0 ? "已选" : "",
      selected: selectedRow === 0,
    },
    {
      title: "张飞",
      subtitle: "未解锁 1/2",
      leading: "fragment",
      leadingText: "飞",
      trailingText: "1/2",
      disabled: true,
      selected: selectedRow === 1,
    },
  ];

  const buildGlyphSpecs = (): GlyphCardSpec[] => [
    { kind: "troop", state: selectedGlyph === 0 ? "selected" : "normal", glyph: "刀", stateText: "兵种" },
    { kind: "general", state: selectedGlyph === 1 ? "selected" : "normal", glyph: "关羽", stateText: "已合成", progress: 1 },
    { kind: "farmer", state: selectedGlyph === 2 ? "selected" : "normal", glyph: "农", stateText: "产粮中" },
    { kind: "troop", state: "disabled", glyph: "枪", stateText: "缺2金" },
    { kind: "troop", state: "swapping", glyph: "骑", stateText: "换字中" },
  ];

  const handlePageInput = (input: TouchInput): boolean => {
    if (input.type !== "tap") {
      return false;
    }
    const safeTop = currentSafeTop();
    const layout = computeGalleryLayout(theme, safeTop);
    const titleHit = hitTestTitleBar(layout.titleBar, input.x, input.y);
    if (titleHit) {
      if (titleHit.kind === "back") {
        lastAction = "顶栏返回（根页未消费）";
      } else if (titleHit.id === "settings") {
        lastAction = "顶栏：设置";
      } else {
        lastAction = "顶栏：教程";
      }
      return true;
    }

    const specs = buildButtonSpecs(layout);
    for (let index = 0; index < specs.toggles.length; index += 1) {
      if (hitTestButton(specs.toggles[index], input.x, input.y)) {
        const keys = ["largeText", "highContrast", "reducedMotion"] as const;
        updatePreference(keys[index]);
        return true;
      }
    }
    if (hitTestButton(specs.primaryRow[0], input.x, input.y)) {
      const decision = gate.tryBegin("primary");
      if (!decision.allowed) {
        lastAction =
          decision.reason === "duplicate"
            ? "主按钮：200ms 去重"
            : "主按钮：横滑保护中";
        return true;
      }
      lastAction = "主按钮：已触发";
      showToast({
        tone: "success",
        title: "已触发",
        message: "主按钮操作已受理",
      });
      return true;
    }
    for (const id of ["btn-secondary", "btn-icon", "btn-focused"]) {
      const spec =
        specs.primaryRow.find((entry) => entry.id === id) ??
        specs.stateRow.find((entry) => entry.id === id);
      if (spec && hitTestButton(spec, input.x, input.y)) {
        lastAction = `按下：${spec.label}`;
        return true;
      }
    }
    if (hitTestButton(specs.primaryRow[2], input.x, input.y)) {
      openGalleryConfirm("danger");
      return true;
    }
    if (hitTestButton(specs.stateRow[1], input.x, input.y)) {
      lastAction = "禁用按钮：冷却中";
      showToast({
        tone: "failure",
        title: "操作失败",
        message: "冷却中，暂不可用",
        targetRect: specs.stateRow[1].rect,
      });
      return true;
    }
    for (const spec of specs.stateRow) {
      if (
        spec.id !== "btn-disabled" &&
        hitTestButton(spec, input.x, input.y)
      ) {
        lastAction = `按钮：${spec.label}`;
        return true;
      }
    }
    if (hitTestButton(specs.actionsA[0], input.x, input.y)) {
      openGalleryConfirm("danger");
      return true;
    }
    if (hitTestButton(specs.actionsA[1], input.x, input.y)) {
      openGalleryConfirm("default");
      return true;
    }
    if (hitTestButton(specs.actionsB[0], input.x, input.y)) {
      showToast({
        tone: "success",
        title: "已保存",
        message: "阵容已保存",
      });
      return true;
    }
    if (hitTestButton(specs.actionsB[1], input.x, input.y)) {
      showToast({
        tone: "failure",
        title: "操作失败",
        message: "金币不足，还差 2 金",
        targetRect: layout.glyphs[3],
      });
      return true;
    }
    if (inside(layout.rows[0], input.x, input.y)) {
      selectedRow = 0;
      lastAction = "列表行：关羽";
      return true;
    }
    if (inside(layout.rows[1], input.x, input.y)) {
      lastAction = "列表行：张飞未解锁 1/2";
      showToast({
        tone: "warning",
        title: "未解锁",
        message: "张飞碎片 1/2，继续收集",
        targetRect: layout.rows[1],
      });
      return true;
    }
    for (let index = 0; index < layout.glyphs.length; index += 1) {
      if (hitTestGlyphCard(layout.glyphs[index], input.x, input.y)) {
        if (index === 3) {
          showToast({
            tone: "failure",
            title: "操作失败",
            message: "金币不足，还差 2 金",
            targetRect: layout.glyphs[index],
          });
        } else {
          selectedGlyph = index;
          lastAction = `字牌：${buildGlyphSpecs()[index].glyph}`;
        }
        return true;
      }
    }
    return false;
  };

  const page: Page = {
    id: "gallery",
    render(frame: RenderContext) {
      const { context } = frame;
      const viewport = frame.viewport.snapshot();
      safeArea = computeSafeAreaInsets(systemInfo, viewport);
      fillRoundedRect(
        context,
        0,
        0,
        LOGICAL_WIDTH,
        frame.logicalHeight,
        0,
        token(theme, "bg/base"),
      );
      const layout = computeGalleryLayout(theme, safeArea.topStart);
      drawTitleBar(context, theme, {
        width: LOGICAL_WIDTH,
        safeTop: safeArea.topStart,
        hasBack: true,
        title: "B-00 通用组件",
        actions: [
          { id: "settings", label: "置" },
          { id: "tutorial", label: "教" },
        ],
      });
      const specs = buildButtonSpecs(layout);

      const sections: ReadonlyArray<readonly [number, string]> = [
        [layout.toggles[0].y - 30, "偏好（默认关）"],
        [layout.primaryRow[0].y - 30, "按钮（主/次/危险 · 加载/禁用/图标/焦点）"],
        [layout.stateRow[0].y - 30, "状态按钮（加载/禁用/图标/焦点）"],
        [layout.rows[0].y - 30, "列表行（无外框 · 底部分隔线 · 选中左 6px 条）"],
        [layout.glyphs[0].y - 30, "字牌底框（纸纹底 · 2px 青铜 · 底部 4px 类型条）"],
        [layout.actionsA[0].y - 30, "弹窗 / 提示条（OVL-03 / OVL-04）"],
      ];
      for (const [labelY, label] of sections) {
        drawSectionLabel(context, theme, label, 16, labelY);
      }
      for (const spec of specs.toggles) {
        drawButton(context, theme, spec);
      }
      for (const spec of specs.primaryRow) {
        drawButton(context, theme, spec);
      }
      for (const spec of specs.stateRow) {
        drawButton(context, theme, spec);
      }
      const rowSpecs = buildRowSpecs();
      for (let index = 0; index < layout.rows.length; index += 1) {
        drawListRow(context, theme, layout.rows[index], rowSpecs[index]);
      }
      const glyphSpecs = buildGlyphSpecs();
      for (let index = 0; index < layout.glyphs.length; index += 1) {
        drawGlyphCard(context, theme, layout.glyphs[index], glyphSpecs[index]);
      }
      for (const spec of specs.actionsA) {
        drawButton(context, theme, spec);
      }
      for (const spec of specs.actionsB) {
        drawButton(context, theme, spec);
      }

      const lines = [
        `大字 ${preferences.largeText ? "开" : "关"} · 高对比 ${
          preferences.highContrast ? "开" : "关"
        } · 动效 ${preferences.reducedMotion ? "减少" : "正常"}`,
        `操作：${lastAction}`,
        `确认${confirmResult} 提示${toastTone ?? "无"} 行${selectedRow} 牌${selectedGlyph}`,
        `安全区 上${safeArea.topStart} 右${safeArea.right} 下${safeArea.bottomSafe} 左${safeArea.left} · 正文${theme.typography.body}px · 避让${theme.touch.capsuleAvoid}px`,
      ];
      const lineHeight = Math.round(theme.typography.caption * theme.lineHeight);
      lines.forEach((line, index) => {
        drawText(context, line, 16, layout.infoY + index * lineHeight, {
          size: theme.typography.caption,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        });
      });
    },
    onInput: handlePageInput,
    handleBack() {
      lastAction = "返回键：根页未消费";
      return false;
    },
  };

  const shell = createApp({
    platform,
    root: page,
    now: options.now,
    scheduler: options.scheduler,
  });
  app = shell as GalleryApp;
  app.getGalleryState = (): GalleryState =>
    Object.freeze({
      preferences,
      lastAction,
      confirmResult,
      confirmCalls,
      cancelCalls,
      selectedRow,
      selectedGlyph,
      toastVisible:
        toast !== null && app?.getState().overlays.includes("toast") === true,
      toastTone,
      safeArea,
      bodyFontSize: theme.typography.body,
      reducedMotion: preferences.reducedMotion,
      gateProcessing: gate.isProcessing(now()),
    });
  return app;
}

export function bootGalleryApp(
  platform: Platform,
  options: GalleryOptions = {},
): GalleryApp {
  const app = createGalleryApp(platform, options);
  const booted = app.boot();
  if (!booted.ok) {
    const host = globalThis as unknown as {
      console?: { error?: (...values: unknown[]) => void };
    };
    host.console?.error?.(
      `[CZDJS_B00] gallery boot degraded code=${booted.code} message=${booted.message}`,
    );
    return app;
  }
  const scope = globalThis as unknown as {
    __galleryApp__?: GalleryApp;
    __gameAutomation__?: { getState: () => GalleryState };
  };
  scope.__galleryApp__ = app;
  scope.__gameAutomation__ = {
    getState: () => app.getGalleryState(),
  };
  return app;
}
