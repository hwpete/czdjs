import type { AppShell, AppShellOptions } from "../../app/index.ts";
import { createApp } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type { Platform } from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import type { ButtonSpec } from "../ui/button.ts";
import { drawText, wrapTextLines } from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { drawTitleBar, layoutTitleBar } from "../ui/title-bar.ts";
import type { TitleBarLayout } from "../ui/title-bar.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  COMING_SOON_DEFINITIONS,
  COMING_SOON_HEADING,
  COMING_SOON_ORDER,
  openComingSoon,
} from "./coming-soon.ts";
import type {
  ComingSoonBackSource,
  ComingSoonKind,
  ComingSoonPageState,
} from "./coming-soon.ts";

export const COMING_SOON_DEMO_PAGE_ID = "B-07-entry";
export const COMING_SOON_DEMO_TITLE = "未开放入口演示";
const ENTRY_LABEL = "主界面入口（B-02 接入后复用本模板）";
const ENTRY_NOTE =
  "三入口不隐藏；点进统一「即将开放」空态页，返回可用；不摆假商品、假价格、未定权益。";
const ENTRY_BUTTON_X = 95;
const ENTRY_BUTTON_WIDTH = 560;
const ENTRY_BUTTON_HEIGHT = 104;
const ENTRY_BUTTON_GAP = 22;

export interface ComingSoonDemoLayout {
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly labelY: number;
  readonly labelFontSize: number;
  readonly entries: Readonly<Record<ComingSoonKind, Rect>>;
  readonly noteTop: number;
  readonly noteFontSize: number;
  readonly noteLineHeight: number;
  readonly noteLines: readonly string[];
}

export function computeComingSoonDemoLayout(
  theme: UiTheme,
  options: {
    readonly safeTop?: number;
    readonly safeBottom?: number;
    readonly logicalHeight?: number;
  } = {},
): ComingSoonDemoLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    hasBack: false,
    title: COMING_SOON_DEMO_TITLE,
  });
  const labelFontSize = theme.typography.caption;
  const labelY = titleBar.totalHeight + 36;
  const buttonsTop = labelY + labelFontSize + 28;
  const entries = {} as Record<ComingSoonKind, Rect>;
  for (let index = 0; index < COMING_SOON_ORDER.length; index += 1) {
    const kind = COMING_SOON_ORDER[index];
    entries[kind] = Object.freeze({
      x: ENTRY_BUTTON_X,
      y: buttonsTop + index * (ENTRY_BUTTON_HEIGHT + ENTRY_BUTTON_GAP),
      width: ENTRY_BUTTON_WIDTH,
      height: ENTRY_BUTTON_HEIGHT,
    });
  }
  const noteTop =
    buttonsTop +
    COMING_SOON_ORDER.length * ENTRY_BUTTON_HEIGHT +
    (COMING_SOON_ORDER.length - 1) * ENTRY_BUTTON_GAP +
    36;
  const noteFontSize = theme.typography.caption;
  const noteLineHeight = Math.round(noteFontSize * theme.lineHeight);
  const noteLines = wrapTextLines(
    ENTRY_NOTE,
    noteFontSize,
    ENTRY_BUTTON_WIDTH,
    3,
  );
  return Object.freeze({
    logicalHeight,
    titleBar,
    labelY,
    labelFontSize,
    entries: Object.freeze(entries),
    noteTop,
    noteFontSize,
    noteLineHeight,
    noteLines: Object.freeze(noteLines),
  });
}

export interface ComingSoonDemoState {
  readonly currentPageId: string | null;
  readonly pageStack: readonly string[];
  readonly entryClicks: Readonly<Record<ComingSoonKind, number>>;
  readonly opened: readonly ComingSoonKind[];
  readonly backEvents: readonly ComingSoonBackSource[];
  readonly lastAction: string;
  readonly currentScreen: ComingSoonPageState | null;
}

export interface ComingSoonDemoApp extends AppShell {
  getComingSoonState(): ComingSoonDemoState;
}

export interface ComingSoonDemoOptions {
  readonly preferences?: UiPreferences;
  readonly now?: () => number;
  readonly scheduler?: AppShellOptions["scheduler"];
}

export function createComingSoonDemoApp(
  platform: Platform,
  options: ComingSoonDemoOptions = {},
): ComingSoonDemoApp {
  const theme = createTheme(options.preferences);
  const systemInfoResult = platform.canvas.getSystemInfo();
  const systemInfo = systemInfoResult.ok ? systemInfoResult.value : undefined;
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
  let clicks: Record<ComingSoonKind, number> = {
    activity: 0,
    shop: 0,
    monthly: 0,
  };
  let opened: ComingSoonKind[] = [];
  let backEvents: ComingSoonBackSource[] = [];
  let lastAction = "就绪";
  let currentScreen: ComingSoonPageState | null = null;
  let activePages: Partial<Record<ComingSoonKind, ReturnType<typeof openComingSoon>>> =
    {};
  let app: ComingSoonDemoApp | null = null;

  const buildEntryButtons = (
    layout: ComingSoonDemoLayout,
  ): ButtonSpec[] =>
    COMING_SOON_ORDER.map((kind) => ({
      id: `entry-${kind}`,
      rect: layout.entries[kind],
      label: COMING_SOON_DEFINITIONS[kind].title,
      sublabel: COMING_SOON_HEADING,
      variant: "secondary",
    }));

  const entryPage: Page = {
    id: COMING_SOON_DEMO_PAGE_ID,
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(systemInfo, frame.viewport);
      const layout = computeComingSoonDemoLayout(theme, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      frame.context.save();
      frame.context.fillStyle = token(theme, "bg/base");
      frame.context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
      frame.context.restore();
      drawTitleBar(frame.context, theme, {
        width: LOGICAL_WIDTH,
        safeTop: layout.titleBar.safeTop,
        hasBack: false,
        title: COMING_SOON_DEMO_TITLE,
      });
      drawText(
        frame.context,
        ENTRY_LABEL,
        ENTRY_BUTTON_X,
        layout.labelY,
        {
          size: layout.labelFontSize,
          color: token(theme, "text/secondary"),
          weight: "bold",
          align: "left",
          baseline: "top",
        },
      );
      for (const spec of buildEntryButtons(layout)) {
        drawButton(frame.context, theme, spec);
      }
      for (let index = 0; index < layout.noteLines.length; index += 1) {
        drawText(
          frame.context,
          layout.noteLines[index],
          ENTRY_BUTTON_X,
          layout.noteTop + index * layout.noteLineHeight,
          {
            size: layout.noteFontSize,
            color: token(theme, "text/secondary"),
            align: "left",
            baseline: "top",
          },
        );
      }
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap" || !app) {
        return false;
      }
      const layout = computeComingSoonDemoLayout(theme, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      for (const spec of buildEntryButtons(layout)) {
        if (hitTestButton(spec, input.x, input.y)) {
          const kind = spec.id?.replace("entry-", "") as ComingSoonKind;
          clicks = { ...clicks, [kind]: clicks[kind] + 1 };
          opened = [...opened, kind];
          lastAction = `进入:${COMING_SOON_DEFINITIONS[kind].screenId}`;
          const page = openComingSoon(app, kind, {
            theme,
            systemInfo,
            onBack(event) {
              backEvents = [...backEvents, event.source];
              lastAction = `返回:${event.screenId}:${event.source}`;
            },
          });
          activePages = { ...activePages, [kind]: page };
          currentScreen = page.getState();
          return true;
        }
      }
      return false;
    },
    handleBack() {
      lastAction = "返回键：根页未消费";
      return false;
    },
  };

  const shell = createApp({
    platform,
    root: entryPage,
    now: options.now,
    scheduler: options.scheduler,
  });
  app = shell as ComingSoonDemoApp;
  app.getComingSoonState = (): ComingSoonDemoState => {
    const currentPageId = app?.getState().currentPageId ?? null;
    const currentKind = (Object.keys(activePages) as ComingSoonKind[]).find(
      (kind) => activePages[kind]?.definition.pageId === currentPageId,
    );
    currentScreen = currentKind
      ? activePages[currentKind]?.getState() ?? null
      : null;
    return Object.freeze({
      currentPageId,
      pageStack: app?.getState().pageStack ?? Object.freeze([]),
      entryClicks: Object.freeze({ ...clicks }),
      opened: Object.freeze([...opened]),
      backEvents: Object.freeze([...backEvents]),
      lastAction,
      currentScreen,
    });
  };
  return app;
}

export function bootComingSoonDemoApp(
  platform: Platform,
  options: ComingSoonDemoOptions = {},
): ComingSoonDemoApp {
  const app = createComingSoonDemoApp(platform, options);
  const booted = app.boot();
  if (!booted.ok) {
    const host = globalThis as unknown as {
      console?: { error?: (...values: unknown[]) => void };
    };
    host.console?.error?.(
      `[CZDJS_B07] coming-soon boot degraded code=${booted.code} message=${booted.message}`,
    );
    return app;
  }
  const scope = globalThis as unknown as {
    __comingSoonApp__?: ComingSoonDemoApp;
    __gameAutomation__?: { getState: () => ComingSoonDemoState };
  };
  scope.__comingSoonApp__ = app;
  scope.__gameAutomation__ = {
    getState: () => app.getComingSoonState(),
  };
  return app;
}

export { openComingSoon };
