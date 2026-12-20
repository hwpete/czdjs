import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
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
  readonly glyph: string;
  readonly description: string;
  readonly stateId: string;
  readonly caseId: string;
}

export const COMING_SOON_HEADING = "即将开放";
export const COMING_SOON_RETURN_LABEL = "返回";

export const COMING_SOON_DEFINITIONS: Readonly<
  Record<ComingSoonKind, ComingSoonDefinition>
> = Object.freeze({
  activity: Object.freeze({
    kind: "activity",
    screenId: "SCR-15",
    pageId: "SCR-15",
    title: "活动",
    glyph: "演",
    description: "活动内容与奖励待定（U19）",
    stateId: "SCR15-AC01",
    caseId: "UI-AC-91;UI-AC-101",
  }),
  shop: Object.freeze({
    kind: "shop",
    screenId: "SCR-16",
    pageId: "SCR-16",
    title: "商城",
    glyph: "商",
    description:
      "商品、价格、支付与概率公示待产品/合规确认（U18）；不摆商品卡、不挂禁用购买。",
    stateId: "SCR16-SH01",
    caseId: "UI-AC-92;UI-AC-101",
  }),
  monthly: Object.freeze({
    kind: "monthly",
    screenId: "SCR-17",
    pageId: "SCR-17",
    title: "月卡",
    glyph: "月",
    description: "权益、价格、有效期、续费方式待定（U18）；当前不可开通。",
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
  readonly chipRect: Rect;
  readonly chipFontSize: number;
  readonly iconRect: Rect;
  readonly iconFontSize: number;
  readonly headingY: number;
  readonly headingFontSize: number;
  readonly descriptionTop: number;
  readonly descriptionFontSize: number;
  readonly descriptionLineHeight: number;
  readonly descriptionLines: readonly string[];
  readonly returnButton: Rect;
  readonly returnButtonLabel: string;
}

const COMING_SOON_ICON_SIZE = 64;
const COMING_SOON_BODY_GAP = 16;
const COMING_SOON_BUTTON_GAP = 32;
const COMING_SOON_BUTTON_WIDTH = 375;
const COMING_SOON_BUTTON_HEIGHT = 96;
const COMING_SOON_DESCRIPTION_MAX_WIDTH = 600;
const COMING_SOON_DESCRIPTION_MAX_LINES = 4;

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

  const chipFontSize = theme.typography.caption;
  const chipWidth = Math.ceil(
    estimateTextWidth(COMING_SOON_HEADING, chipFontSize) + 28,
  );
  const chipHeight = Math.max(40, Math.round(chipFontSize * 1.8));
  const chipRight = titleBar.titleRect.x + titleBar.titleRect.width;
  const chipRect: Rect = Object.freeze({
    x: chipRight - chipWidth,
    y: titleBar.contentTop + (titleBar.barHeight - chipHeight) / 2,
    width: chipWidth,
    height: chipHeight,
  });

  const contentTop = titleBar.totalHeight;
  const contentBottom = logicalHeight - safeBottom;
  const headingFontSize = theme.typography.h2;
  const descriptionFontSize = theme.typography.body;
  const descriptionLineHeight = Math.round(
    descriptionFontSize * theme.lineHeight,
  );
  const descriptionLines = wrapTextLines(
    definition.description,
    descriptionFontSize,
    COMING_SOON_DESCRIPTION_MAX_WIDTH,
    COMING_SOON_DESCRIPTION_MAX_LINES,
  );
  const descriptionHeight = descriptionLines.length * descriptionLineHeight;
  const totalHeight =
    COMING_SOON_ICON_SIZE +
    COMING_SOON_BODY_GAP +
    headingFontSize +
    COMING_SOON_BODY_GAP +
    descriptionHeight +
    COMING_SOON_BUTTON_GAP +
    COMING_SOON_BUTTON_HEIGHT;
  const centeredTop =
    contentTop + Math.round((contentBottom - contentTop - totalHeight) / 2);
  const startY = Math.max(contentTop + 16, centeredTop);

  const iconRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - COMING_SOON_ICON_SIZE) / 2,
    y: startY,
    width: COMING_SOON_ICON_SIZE,
    height: COMING_SOON_ICON_SIZE,
  });
  const headingY = startY + COMING_SOON_ICON_SIZE + COMING_SOON_BODY_GAP;
  const descriptionTop =
    headingY + headingFontSize + COMING_SOON_BODY_GAP;
  const returnButton: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - COMING_SOON_BUTTON_WIDTH) / 2,
    y: descriptionTop + descriptionHeight + COMING_SOON_BUTTON_GAP,
    width: COMING_SOON_BUTTON_WIDTH,
    height: COMING_SOON_BUTTON_HEIGHT,
  });

  return Object.freeze({
    definition,
    logicalHeight,
    titleBar,
    chipRect,
    chipFontSize,
    iconRect,
    iconFontSize: COMING_SOON_ICON_SIZE,
    headingY,
    headingFontSize,
    descriptionTop,
    descriptionFontSize,
    descriptionLineHeight,
    descriptionLines: Object.freeze(descriptionLines),
    returnButton,
    returnButtonLabel: COMING_SOON_RETURN_LABEL,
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

  fillRoundedRect(
    context,
    layout.chipRect.x,
    layout.chipRect.y,
    layout.chipRect.width,
    layout.chipRect.height,
    layout.chipRect.height / 2,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    layout.chipRect.x,
    layout.chipRect.y,
    layout.chipRect.width,
    layout.chipRect.height,
    layout.chipRect.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    COMING_SOON_HEADING,
    layout.chipRect.x + layout.chipRect.width / 2,
    layout.chipRect.y + layout.chipRect.height / 2,
    {
      size: layout.chipFontSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  drawText(
    context,
    definition.glyph,
    LOGICAL_WIDTH / 2,
    layout.iconRect.y + layout.iconRect.height / 2,
    {
      size: layout.iconFontSize,
      color: token(theme, "text/disabled"),
      weight: "normal",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );

  drawText(
    context,
    COMING_SOON_HEADING,
    LOGICAL_WIDTH / 2,
    layout.headingY,
    {
      size: layout.headingFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "top",
      family: "serif",
    },
  );

  for (let index = 0; index < layout.descriptionLines.length; index += 1) {
    drawText(
      context,
      layout.descriptionLines[index],
      LOGICAL_WIDTH / 2,
      layout.descriptionTop + index * layout.descriptionLineHeight,
      {
        size: layout.descriptionFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }

  drawButton(context, theme, {
    id: "coming-soon-return",
    rect: layout.returnButton,
    label: layout.returnButtonLabel,
    variant: "secondary",
  });
}

export type ComingSoonHitTarget = "back" | "return";

export function hitTestComingSoon(
  layout: ComingSoonLayout,
  x: number,
  y: number,
): ComingSoonHitTarget | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return "back";
  }
  if (
    hitTestButton(
      {
        id: "coming-soon-return",
        rect: layout.returnButton,
        label: layout.returnButtonLabel,
        variant: "secondary",
      },
      x,
      y,
    )
  ) {
    return "return";
  }
  return null;
}

export type ComingSoonBackSource = "title" | "button" | "system";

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
  readonly description: string;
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

  const page: ComingSoonPage = {
    id: definition.pageId,
    definition,
    onEnter() {
      entered = true;
      options.onEnter?.(definition);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeComingSoonLayout(theme, definition, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
        capsule: safeArea.capsule,
      });
      drawComingSoon(frame.context, theme, layout);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return false;
      }
      const layout = computeComingSoonLayout(theme, definition, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
        capsule: safeArea.capsule,
      });
      const hit = hitTestComingSoon(layout, input.x, input.y);
      if (!hit) {
        return false;
      }
      triggerBack(hit === "back" ? "title" : "button");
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
        description: definition.description,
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
