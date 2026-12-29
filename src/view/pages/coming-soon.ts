import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawText } from "../ui/draw.ts";
import { drawUiSprite } from "../ui/assets.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { LogicalCapsuleRect } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import {
  drawTitleBar,
  hitTestTitleBar,
  layoutTitleBar,
} from "../ui/title-bar.ts";
import type { TitleBarLayout } from "../ui/title-bar.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export type ComingSoonKind = "activity" | "shop" | "monthly";

export interface ComingSoonDefinition {
  readonly kind: ComingSoonKind;
  readonly screenId: "SCR-15" | "SCR-16" | "SCR-17";
  readonly pageId: string;
  readonly title: string;
  readonly stateId: string;
  readonly caseId: string;
}

export const COMING_SOON_HEADING = "即将开放";

export const COMING_SOON_DEFINITIONS: Readonly<
  Record<ComingSoonKind, ComingSoonDefinition>
> = Object.freeze({
  activity: Object.freeze({
    kind: "activity",
    screenId: "SCR-15",
    pageId: "SCR-15",
    title: "活动",
    stateId: "SCR15-AC01",
    caseId: "UI-AC-91;UI-AC-101",
  }),
  shop: Object.freeze({
    kind: "shop",
    screenId: "SCR-16",
    pageId: "SCR-16",
    title: "商城",
    stateId: "SCR16-SH01",
    caseId: "UI-AC-92;UI-AC-101",
  }),
  monthly: Object.freeze({
    kind: "monthly",
    screenId: "SCR-17",
    pageId: "SCR-17",
    title: "月卡",
    stateId: "SCR17-MC01",
    caseId: "UI-AC-93;UI-AC-101",
  }),
});

export const COMING_SOON_ORDER: readonly ComingSoonKind[] = Object.freeze([
  "activity",
  "shop",
  "monthly",
]);

export function getComingSoonDefinition(
  kind: ComingSoonKind,
): ComingSoonDefinition {
  return COMING_SOON_DEFINITIONS[kind];
}

export interface ComingSoonLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface ComingSoonLayout {
  readonly definition: ComingSoonDefinition;
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly contentRect: Rect;
  readonly headingText: string;
  readonly headingRect: Rect;
  readonly headingFontSize: number;
}

export function computeComingSoonLayout(
  theme: UiTheme,
  kindOrDefinition: ComingSoonKind | ComingSoonDefinition,
  options: ComingSoonLayoutOptions = {},
): ComingSoonLayout {
  const definition =
    typeof kindOrDefinition === "string"
      ? getComingSoonDefinition(kindOrDefinition)
      : kindOrDefinition;
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: options.capsule,
    hasBack: true,
    title: definition.title,
  });
  const contentTop = titleBar.totalHeight;
  const contentBottom = logicalHeight - safeBottom;
  const contentRect: Rect = Object.freeze({
    x: 0,
    y: contentTop,
    width: LOGICAL_WIDTH,
    height: Math.max(0, contentBottom - contentTop),
  });
  const headingFontSize = theme.typography.h1;
  const headingHeight = Math.round(headingFontSize * theme.lineHeight);
  const headingRect: Rect = Object.freeze({
    x: 0,
    y: contentTop + Math.round((contentRect.height - headingHeight) / 2),
    width: LOGICAL_WIDTH,
    height: headingHeight,
  });
  return Object.freeze({
    definition,
    logicalHeight,
    titleBar,
    contentRect,
    headingText: COMING_SOON_HEADING,
    headingRect,
    headingFontSize,
  });
}

export function drawComingSoon(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ComingSoonLayout,
): void {
  const { definition } = layout;
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: true,
    title: definition.title,
  });

  drawUiSprite(
    context,
    "empty_state_icons",
    "empty_coming_soon@2x",
    {
      x: LOGICAL_WIDTH / 2 - 64,
      y: Math.max(layout.titleBar.totalHeight + 16, layout.headingRect.y - 150),
      width: 128,
      height: 128,
    },
  );
  drawText(
    context,
    layout.headingText,
    LOGICAL_WIDTH / 2,
    layout.headingRect.y + layout.headingRect.height / 2,
    {
      size: layout.headingFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
}

export type ComingSoonHitTarget = "back";

export function hitTestComingSoon(
  layout: ComingSoonLayout,
  x: number,
  y: number,
): ComingSoonHitTarget | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return "back";
  }
  return null;
}

export type ComingSoonBackSource = "title" | "system";

export interface ComingSoonBackEvent {
  readonly kind: ComingSoonKind;
  readonly screenId: ComingSoonDefinition["screenId"];
  readonly source: ComingSoonBackSource;
}

export interface ComingSoonPageOptions {
  readonly onBack?: (event: ComingSoonBackEvent) => void;
  readonly onEnter?: (definition: ComingSoonDefinition) => void;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
}

export interface ComingSoonPageState {
  readonly kind: ComingSoonKind;
  readonly screenId: ComingSoonDefinition["screenId"];
  readonly pageId: string;
  readonly title: string;
  readonly heading: string;
  readonly stateId: string;
  readonly caseId: string;
  readonly backCalls: number;
  readonly lastBackSource: ComingSoonBackSource | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface ComingSoonPage extends Page {
  readonly definition: ComingSoonDefinition;
  getState(): ComingSoonPageState;
}

export function createComingSoonPage(
  kind: ComingSoonKind,
  options: ComingSoonPageOptions = {},
): ComingSoonPage {
  const definition = getComingSoonDefinition(kind);
  const theme = options.theme ?? createTheme(options.preferences);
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
  let backCalls = 0;
  let lastBackSource: ComingSoonBackSource | null = null;
  let entered = false;

  const triggerBack = (source: ComingSoonBackSource): boolean => {
    backCalls += 1;
    lastBackSource = source;
    if (options.onBack) {
      options.onBack({ kind, screenId: definition.screenId, source });
      return true;
    }
    return source === "system" ? false : true;
  };

  const layoutFor = (): ComingSoonLayout =>
    computeComingSoonLayout(theme, definition, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
    });

  const page: ComingSoonPage = {
    id: definition.pageId,
    definition,
    onEnter() {
      entered = true;
      options.onEnter?.(definition);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      drawComingSoon(frame.context, theme, layoutFor());
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return false;
      }
      const hit = hitTestComingSoon(layoutFor(), input.x, input.y);
      if (!hit) {
        return false;
      }
      triggerBack("title");
      return true;
    },
    handleBack() {
      return triggerBack("system");
    },
    getState() {
      return Object.freeze({
        kind,
        screenId: definition.screenId,
        pageId: definition.pageId,
        title: definition.title,
        heading: COMING_SOON_HEADING,
        stateId: definition.stateId,
        caseId: definition.caseId,
        backCalls,
        lastBackSource,
        entered,
        safeArea,
      });
    },
  };
  return page;
}

export type OpenComingSoonOptions = Omit<ComingSoonPageOptions, "onBack"> & {
  readonly onBack?: (event: ComingSoonBackEvent) => void;
};

export function openComingSoon(
  app: AppShell,
  kind: ComingSoonKind,
  options: OpenComingSoonOptions = {},
): ComingSoonPage {
  const page = createComingSoonPage(kind, {
    ...options,
    onBack(event) {
      options.onBack?.(event);
      app.popPage();
    },
  });
  app.pushPage(page);
  return page;
}
