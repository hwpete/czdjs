import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type { PlatformCapabilities } from "../../core/platform-capabilities.ts";
import {
  SCR18_ACTION_LABEL,
  SCR18_CARD_LABEL,
  SCR18_CERTIFIED_TEXT,
  SCR18_DECLARATION,
  SCR18_DEGRADED_TITLE,
  SCR18_OWNER_NOTE,
  SCR18_PAGE_ID,
  SCR18_PLACEHOLDER_TEXT,
  SCR18_RETURN_LABEL,
  SCR18_RETRY_LABEL,
  SCR18_SCREEN_ID,
  SCR18_STATE_ID,
  SCR18_TITLE,
  describeComplianceFailure,
} from "../../core/compliance/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformFailureCode,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import type { ButtonSpec } from "../ui/button.ts";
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

export type CompliancePagePhase =
  | "placeholder"
  | "checking"
  | "certified"
  | "degraded";

export type ComplianceRealNameStatus =
  | "unknown"
  | "certified"
  | "uncertified";

export type ComplianceBackSource = "title" | "button" | "system";

export interface ComplianceBackEvent {
  readonly screenId: typeof SCR18_SCREEN_ID;
  readonly source: ComplianceBackSource;
}

export interface CompliancePageOptions {
  readonly initialStatus?: ComplianceRealNameStatus;
  readonly onBack?: (event: ComplianceBackEvent) => void;
  readonly onEnter?: () => void;
  readonly onResult?: (state: CompliancePageState) => void;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
}

export interface CompliancePageState {
  readonly screenId: typeof SCR18_SCREEN_ID;
  readonly pageId: string;
  readonly stateId: typeof SCR18_STATE_ID;
  readonly title: string;
  readonly phase: CompliancePagePhase;
  readonly realNameStatus: ComplianceRealNameStatus;
  readonly placeholderText: string;
  readonly declaration: string;
  readonly explanation: string | null;
  readonly lastCode: PlatformFailureCode | null;
  readonly lastMessage: string | null;
  readonly invokeCount: number;
  readonly statusCheckCount: number;
  readonly backCalls: number;
  readonly lastBackSource: ComplianceBackSource | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface CompliancePage extends Page {
  readonly screenId: typeof SCR18_SCREEN_ID;
  getState(): CompliancePageState;
  invokeAuth(): Promise<CompliancePageState>;
  refreshStatus(): Promise<CompliancePageState>;
}

export interface ComplianceLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly phase?: CompliancePagePhase;
  readonly explanation?: string | null;
  readonly statusNote?: string | null;
}

export interface ComplianceLayout {
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly cardRect: Rect;
  readonly cardPadding: number;
  readonly badgeRect: Rect;
  readonly badgeLabel: string;
  readonly badgeFontSize: number;
  readonly headingY: number;
  readonly headingFontSize: number;
  readonly placeholderY: number;
  readonly placeholderFontSize: number;
  readonly declarationTop: number;
  readonly declarationFontSize: number;
  readonly declarationLineHeight: number;
  readonly declarationLines: readonly string[];
  readonly statusTop: number;
  readonly statusFontSize: number;
  readonly statusLineHeight: number;
  readonly statusLines: readonly string[];
  readonly statusTone: "neutral" | "success" | "warning";
  readonly primaryButton: ButtonSpec | null;
  readonly returnButton: ButtonSpec;
  readonly footerTop: number;
  readonly footerFontSize: number;
  readonly footerLineHeight: number;
  readonly footerLines: readonly string[];
}

const CARD_WIDTH = 640;
const CARD_PADDING = 32;
const CARD_CONTENT_WIDTH = CARD_WIDTH - CARD_PADDING * 2;
const CARD_GAP = 16;
const CARD_SECTION_GAP = 20;
const CARD_ACTION_GAP = 28;
const BADGE_HEIGHT = 44;
const ACTION_HEIGHT = 96;
const DUAL_BUTTON_WIDTH = 260;
const DUAL_BUTTON_GAP = 20;
const SINGLE_BUTTON_WIDTH = 360;
const MAX_LINES = 4;

function statusLinesFor(
  theme: UiTheme,
  phase: CompliancePagePhase,
  explanation: string | null,
  statusNote: string | null,
): readonly string[] {
  const fontSize = theme.typography.caption;
  if (phase === "certified") {
    return [SCR18_CERTIFIED_TEXT];
  }
  if (phase === "degraded") {
    const detail = explanation ?? SCR18_DEGRADED_TITLE;
    return [
      SCR18_DEGRADED_TITLE,
      ...wrapTextLines(detail, fontSize, CARD_CONTENT_WIDTH, MAX_LINES),
    ];
  }
  if (phase === "checking") {
    return ["正在调用平台组件…"];
  }
  return [
    statusNote ?? "尚未调用平台组件；点击下方按钮由平台托管组件处理。",
  ];
}

export function computeComplianceLayout(
  theme: UiTheme,
  options: ComplianceLayoutOptions = {},
): ComplianceLayout {
  const phase = options.phase ?? "placeholder";
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: options.capsule,
    hasBack: true,
    title: SCR18_TITLE,
  });

  const badgeFontSize = theme.typography.caption;
  const badgeWidth = Math.ceil(
    estimateTextWidth(SCR18_CARD_LABEL, badgeFontSize) + 28,
  );
  const headingFontSize = theme.typography.h2;
  const placeholderFontSize = theme.typography.h3;
  const declarationFontSize = theme.typography.caption;
  const declarationLineHeight = Math.round(
    declarationFontSize * theme.lineHeight,
  );
  const declarationLines = wrapTextLines(
    SCR18_DECLARATION,
    declarationFontSize,
    CARD_CONTENT_WIDTH,
    MAX_LINES,
  );
  const statusFontSize = theme.typography.caption;
  const statusLineHeight = Math.round(statusFontSize * theme.lineHeight);
  const statusLines = statusLinesFor(
    theme,
    phase,
    options.explanation ?? null,
    options.statusNote ?? null,
  );
  const footerFontSize = theme.typography.micro;
  const footerLineHeight = Math.round(footerFontSize * theme.lineHeight);
  const footerLines = wrapTextLines(
    SCR18_OWNER_NOTE,
    footerFontSize,
    CARD_CONTENT_WIDTH,
    3,
  );

  const declarationHeight = declarationLines.length * declarationLineHeight;
  const statusHeight = statusLines.length * statusLineHeight;
  const footerHeight = footerLines.length * footerLineHeight;
  const cardHeight =
    CARD_PADDING +
    BADGE_HEIGHT +
    CARD_GAP +
    headingFontSize +
    CARD_GAP +
    placeholderFontSize +
    CARD_GAP +
    declarationHeight +
    CARD_SECTION_GAP +
    statusHeight +
    CARD_SECTION_GAP +
    footerHeight +
    CARD_ACTION_GAP +
    ACTION_HEIGHT +
    CARD_PADDING;

  const contentTop = titleBar.totalHeight;
  const contentBottom = logicalHeight - safeBottom;
  const centeredTop =
    contentTop + Math.round((contentBottom - contentTop - cardHeight) / 2);
  const cardY = Math.max(contentTop + 16, centeredTop);
  const cardX = (LOGICAL_WIDTH - CARD_WIDTH) / 2;
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width: CARD_WIDTH,
    height: cardHeight,
  });

  const contentX = cardX + CARD_PADDING;
  let cursorY = cardY + CARD_PADDING;
  const badgeRect: Rect = Object.freeze({
    x: contentX,
    y: cursorY,
    width: badgeWidth,
    height: BADGE_HEIGHT,
  });
  cursorY += BADGE_HEIGHT + CARD_GAP;
  const headingY = cursorY;
  cursorY += headingFontSize + CARD_GAP;
  const placeholderY = cursorY;
  cursorY += placeholderFontSize + CARD_GAP;
  const declarationTop = cursorY;
  cursorY += declarationHeight + CARD_SECTION_GAP;
  const statusTop = cursorY;
  cursorY += statusHeight + CARD_SECTION_GAP;
  const footerTop = cursorY;
  cursorY += footerHeight + CARD_ACTION_GAP;
  const actionsY = cursorY;

  const actionsCenterX = LOGICAL_WIDTH / 2;
  let primaryButton: ButtonSpec | null = null;
  let returnButton: ButtonSpec;
  if (phase === "certified") {
    returnButton = Object.freeze({
      id: "compliance-return",
      rect: Object.freeze({
        x: actionsCenterX - SINGLE_BUTTON_WIDTH / 2,
        y: actionsY,
        width: SINGLE_BUTTON_WIDTH,
        height: ACTION_HEIGHT,
      }),
      label: SCR18_RETURN_LABEL,
      variant: "secondary" as const,
    });
  } else {
    const totalWidth = DUAL_BUTTON_WIDTH * 2 + DUAL_BUTTON_GAP;
    const left = actionsCenterX - totalWidth / 2;
    const primaryLabel =
      phase === "degraded" ? SCR18_RETRY_LABEL : SCR18_ACTION_LABEL;
    primaryButton = Object.freeze({
      id: "compliance-primary",
      rect: Object.freeze({
        x: left,
        y: actionsY,
        width: DUAL_BUTTON_WIDTH,
        height: ACTION_HEIGHT,
      }),
      label: primaryLabel,
      variant: "primary" as const,
      state: phase === "checking" ? ("loading" as const) : ("normal" as const),
    });
    returnButton = Object.freeze({
      id: "compliance-return",
      rect: Object.freeze({
        x: left + DUAL_BUTTON_WIDTH + DUAL_BUTTON_GAP,
        y: actionsY,
        width: DUAL_BUTTON_WIDTH,
        height: ACTION_HEIGHT,
      }),
      label: SCR18_RETURN_LABEL,
      variant: "secondary" as const,
    });
  }

  return Object.freeze({
    logicalHeight,
    titleBar,
    cardRect,
    cardPadding: CARD_PADDING,
    badgeRect,
    badgeLabel: SCR18_CARD_LABEL,
    badgeFontSize,
    headingY,
    headingFontSize,
    placeholderY,
    placeholderFontSize,
    declarationTop,
    declarationFontSize,
    declarationLineHeight,
    declarationLines: Object.freeze(declarationLines),
    statusTop,
    statusFontSize,
    statusLineHeight,
    statusLines: Object.freeze(statusLines),
    statusTone: phase === "certified"
      ? "success"
      : phase === "degraded"
        ? "warning"
        : "neutral",
    primaryButton,
    returnButton,
    footerTop,
    footerFontSize,
    footerLineHeight,
    footerLines: Object.freeze(footerLines),
  });
}

function toneColor(
  theme: UiTheme,
  tone: ComplianceLayout["statusTone"],
): string {
  if (tone === "success") {
    return token(theme, "sem/success");
  }
  if (tone === "warning") {
    return token(theme, "sem/warning");
  }
  return token(theme, "text/secondary");
}

export function drawCompliance(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ComplianceLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: true,
    title: SCR18_TITLE,
  });

  fillRoundedRect(
    context,
    layout.cardRect.x,
    layout.cardRect.y,
    layout.cardRect.width,
    layout.cardRect.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    layout.cardRect.x,
    layout.cardRect.y,
    layout.cardRect.width,
    layout.cardRect.height,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );

  fillRoundedRect(
    context,
    layout.badgeRect.x,
    layout.badgeRect.y,
    layout.badgeRect.width,
    layout.badgeRect.height,
    layout.badgeRect.height / 2,
    token(theme, "accent-soft"),
  );
  strokeRoundedRect(
    context,
    layout.badgeRect.x,
    layout.badgeRect.y,
    layout.badgeRect.width,
    layout.badgeRect.height,
    layout.badgeRect.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.badgeLabel,
    layout.badgeRect.x + layout.badgeRect.width / 2,
    layout.badgeRect.y + layout.badgeRect.height / 2,
    {
      size: layout.badgeFontSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  const contentX = layout.cardRect.x + layout.cardPadding;
  drawText(context, SCR18_TITLE, contentX, layout.headingY, {
    size: layout.headingFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "top",
    family: "serif",
  });

  drawText(context, SCR18_PLACEHOLDER_TEXT, contentX, layout.placeholderY, {
    size: layout.placeholderFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "top",
    family: "serif",
  });

  for (let index = 0; index < layout.declarationLines.length; index += 1) {
    drawText(
      context,
      layout.declarationLines[index],
      contentX,
      layout.declarationTop + index * layout.declarationLineHeight,
      {
        size: layout.declarationFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  }

  for (let index = 0; index < layout.statusLines.length; index += 1) {
    const isHeadline = index === 0;
    drawText(
      context,
      layout.statusLines[index],
      contentX,
      layout.statusTop + index * layout.statusLineHeight,
      {
        size: layout.statusFontSize,
        color: isHeadline
          ? toneColor(theme, layout.statusTone)
          : token(theme, "text/secondary"),
        weight: isHeadline ? "bold" : "normal",
        align: "left",
        baseline: "top",
      },
    );
  }

  for (let index = 0; index < layout.footerLines.length; index += 1) {
    drawText(
      context,
      layout.footerLines[index],
      contentX,
      layout.footerTop + index * layout.footerLineHeight,
      {
        size: layout.footerFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  }

  if (layout.primaryButton) {
    drawButton(context, theme, layout.primaryButton);
  }
  drawButton(context, theme, layout.returnButton);
}

export type ComplianceHitTarget = "back" | "primary" | "return";

export function hitTestCompliance(
  layout: ComplianceLayout,
  x: number,
  y: number,
): ComplianceHitTarget | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return "back";
  }
  if (layout.primaryButton && hitTestButton(layout.primaryButton, x, y)) {
    return "primary";
  }
  if (hitTestButton(layout.returnButton, x, y)) {
    return "return";
  }
  return null;
}

export function createCompliancePage(
  capabilities: PlatformCapabilities,
  options: CompliancePageOptions = {},
): CompliancePage {
  const theme = options.theme ?? createTheme(options.preferences);
  const initialStatus: ComplianceRealNameStatus =
    options.initialStatus ?? "unknown";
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
  let phase: CompliancePagePhase =
    initialStatus === "certified" ? "certified" : "placeholder";
  let realNameStatus: ComplianceRealNameStatus = initialStatus;
  let statusNote: string | null =
    initialStatus === "uncertified" ? "平台返回：尚未完成实名认证。" : null;
  let explanation: string | null = null;
  let lastCode: PlatformFailureCode | null = null;
  let lastMessage: string | null = null;
  let invokeCount = 0;
  let statusCheckCount = 0;
  let backCalls = 0;
  let lastBackSource: ComplianceBackSource | null = null;
  let entered = false;
  let activeAction: Promise<CompliancePageState> | null = null;

  const layout = (): ComplianceLayout =>
    computeComplianceLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      phase,
      explanation,
      statusNote,
    });

  const snapshot = (): CompliancePageState =>
    Object.freeze({
      screenId: SCR18_SCREEN_ID,
      pageId: SCR18_PAGE_ID,
      stateId: SCR18_STATE_ID,
      title: SCR18_TITLE,
      phase,
      realNameStatus,
      placeholderText: SCR18_PLACEHOLDER_TEXT,
      declaration: SCR18_DECLARATION,
      explanation,
      lastCode,
      lastMessage,
      invokeCount,
      statusCheckCount,
      backCalls,
      lastBackSource,
      entered,
      safeArea,
    });

  const triggerBack = (source: ComplianceBackSource): boolean => {
    backCalls += 1;
    lastBackSource = source;
    if (options.onBack) {
      options.onBack({ screenId: SCR18_SCREEN_ID, source });
      return true;
    }
    return source === "system" ? false : true;
  };

  const invokeAuth = (): Promise<CompliancePageState> => {
    if (activeAction) {
      return activeAction;
    }
    phase = "checking";
    explanation = null;
    lastCode = null;
    lastMessage = null;
    invokeCount += 1;
    const action = (async (): Promise<CompliancePageState> => {
      const result = await capabilities.requestRealNameAuth();
      if (result.ok) {
        phase = "certified";
        realNameStatus = "certified";
        explanation = null;
        lastCode = null;
        lastMessage = null;
      } else {
        phase = "degraded";
        explanation = describeComplianceFailure(result.code, result.message);
        lastCode = result.code;
        lastMessage = result.message;
      }
      activeAction = null;
      const state = snapshot();
      options.onResult?.(state);
      return state;
    })();
    activeAction = action;
    return action;
  };

  const refreshStatus = (): Promise<CompliancePageState> => {
    if (activeAction) {
      return activeAction;
    }
    phase = "checking";
    explanation = null;
    lastCode = null;
    lastMessage = null;
    statusCheckCount += 1;
    const action = (async (): Promise<CompliancePageState> => {
      const result = await capabilities.checkRealNameStatus();
      if (result.ok) {
        realNameStatus = result.value;
        if (result.value === "certified") {
          phase = "certified";
          statusNote = "平台返回：已通过实名认证。";
        } else {
          phase = "placeholder";
          statusNote = "平台返回：尚未完成实名认证。";
        }
      } else {
        phase = "degraded";
        explanation = describeComplianceFailure(result.code, result.message);
        lastCode = result.code;
        lastMessage = result.message;
      }
      activeAction = null;
      const state = snapshot();
      options.onResult?.(state);
      return state;
    })();
    activeAction = action;
    return action;
  };

  const page: CompliancePage = {
    id: SCR18_PAGE_ID,
    screenId: SCR18_SCREEN_ID,
    getState: snapshot,
    invokeAuth,
    refreshStatus,
    onEnter() {
      entered = true;
      options.onEnter?.();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      drawCompliance(frame.context, theme, layout());
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return false;
      }
      const hit = hitTestCompliance(layout(), input.x, input.y);
      if (!hit) {
        return false;
      }
      if (hit === "back") {
        triggerBack("title");
        return true;
      }
      if (hit === "return") {
        triggerBack("button");
        return true;
      }
      if (phase !== "checking") {
        void invokeAuth();
      }
      return true;
    },
    handleBack() {
      return triggerBack("system");
    },
  };
  return page;
}

export function openCompliancePage(
  app: AppShell,
  capabilities: PlatformCapabilities,
  options: CompliancePageOptions = {},
): CompliancePage {
  const page = createCompliancePage(capabilities, {
    ...options,
    onBack(event) {
      options.onBack?.(event);
      app.popPage();
    },
  });
  app.pushPage(page);
  return page;
}
