import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import {
  BOOT_ART_PLACEHOLDER_LABEL,
  BOOT_BRAND_TITLE,
  BOOT_ENTER_DELAY_MS,
  BOOT_ERROR_CODE_RESOURCE,
  BOOT_FAILURE_REASON,
  BOOT_FAILURE_TITLE,
  BOOT_HEALTH_ADVICE,
  BOOT_INFO_ITEMS,
  BOOT_LOADING_TEXT,
  BOOT_MIN_DISPLAY_MS,
  BOOT_NO_POPUP_WINDOW_MS,
  BOOT_PAGE_ID,
  BOOT_PROGRESS_LOOP_MS,
  BOOT_RETRY_LABEL,
  BOOT_RETURN_LABEL,
  BOOT_SCREEN_ID,
  BOOT_VERSION_TITLE,
  createBootModel,
} from "../../core/boot/index.ts";
import type {
  BootLoadResult,
  BootModel,
  BootPhase,
  BootRoute,
  BootSnapshot,
  BootStateId,
} from "../../core/boot/index.ts";
import {
  AGE_RATING_LABEL,
  resolveAgeRatingPlaceholder,
} from "../../core/compliance/index.ts";
import type { AgeRatingIssuerInfo } from "../../core/compliance/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawUiNineSlice,
  drawUiSprite,
} from "../ui/assets.ts";
import type { ButtonSpec } from "../ui/button.ts";
import {
  drawDashedRect,
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export interface BootAgeDisplay {
  readonly status: "pending_issuer" | "provided";
  readonly label: string;
  readonly detail: string;
  readonly level: string | null;
  readonly iconAsset: string | null;
}

export function resolveBootAgeDisplay(
  provided?: Partial<AgeRatingIssuerInfo> | null,
): BootAgeDisplay {
  const rating = resolveAgeRatingPlaceholder(provided);
  let detail = rating.text;
  if (detail.startsWith(rating.label)) {
    detail = detail.slice(rating.label.length).replace(/^[\s·:：-]+/, "");
  }
  if (detail.length === 0) {
    detail = rating.level ?? rating.text;
  }
  return Object.freeze({
    status: rating.status,
    label: rating.label || AGE_RATING_LABEL,
    detail,
    level: rating.level,
    iconAsset: rating.iconAsset,
  });
}

export const BOOT_AGE_PENDING_TEXT = resolveBootAgeDisplay().detail;

export interface BootLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly phase?: BootPhase;
  readonly failure?: Extract<BootLoadResult, { ok: false }> | null;
  readonly ageRating?: Partial<AgeRatingIssuerInfo> | null;
  readonly reducedMotion?: boolean;
  readonly now?: number;
}

export interface BootLayout {
  readonly phase: BootPhase;
  readonly stateId: BootStateId;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly artRect: Rect;
  readonly brandY: number;
  readonly brandFontSize: number;
  readonly infoCellRects: readonly Rect[];
  readonly infoLabelFontSize: number;
  readonly infoValueFontSize: number;
  readonly infoValueOffset: number;
  readonly healthTop: number;
  readonly healthFontSize: number;
  readonly healthLineHeight: number;
  readonly healthLines: readonly string[];
  readonly ageBadgeRect: Rect;
  readonly ageLabel: string;
  readonly ageDetailX: number;
  readonly ageDetail: string;
  readonly ageFontSize: number;
  readonly progressRect: Rect;
  readonly progressThumbRect: Rect;
  readonly loadingTextY: number;
  readonly loadingTextFontSize: number;
  readonly errorTitle: string;
  readonly errorTitleY: number;
  readonly errorTitleFontSize: number;
  readonly errorReasonTop: number;
  readonly errorReasonLines: readonly string[];
  readonly errorReasonFontSize: number;
  readonly errorReasonLineHeight: number;
  readonly errorCodeText: string | null;
  readonly errorCodeY: number;
  readonly errorCodeFontSize: number;
  readonly retryButton: ButtonSpec | null;
  readonly returnButton: ButtonSpec | null;
}

const PAGE_MARGIN = 24;
const INFO_GAP = 12;
const HEALTH_MAX_WIDTH = 650;
const HEALTH_MAX_LINES = 3;
const ERROR_REASON_MAX_WIDTH = 620;
const ERROR_REASON_MAX_LINES = 3;
const ERROR_BUTTON_WIDTH = 525;
const ERROR_RETRY_HEIGHT = 96;
const ERROR_RETURN_HEIGHT = 88;
const ERROR_BUTTON_GAP = 20;
const LOADING_ART_WIDTH = 240;
const LOADING_ART_HEIGHT = 120;
const PROGRESS_WIDTH = 600;
const PROGRESS_HEIGHT = 12;

function stateIdFor(phase: BootPhase): BootStateId {
  if (phase === "failure") {
    return "SCR00-LD02";
  }
  if (phase === "version_incompatible") {
    return "SCR00-LD03";
  }
  if (phase === "routing" || phase === "entered") {
    return "SCR00-LD05";
  }
  return "SCR00-LD01";
}

export function computeBootLayout(
  theme: UiTheme,
  options: BootLayoutOptions = {},
): BootLayout {
  const phase = options.phase ?? "loading";
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const contentTop = safeTop;
  const contentBottom = logicalHeight - safeBottom;
  const availableHeight = contentBottom - contentTop;

  const brandFontSize = 52;
  const infoLabelFontSize = theme.typography.caption;
  const infoValueFontSize = theme.typography.body - 4;
  const infoCellHeight = 86;
  const infoValueOffset = 50;
  const healthFontSize = theme.typography.micro;
  const healthLineHeight = Math.round(healthFontSize * theme.lineHeight);
  const healthLines = wrapTextLines(
    BOOT_HEALTH_ADVICE,
    healthFontSize,
    HEALTH_MAX_WIDTH,
    HEALTH_MAX_LINES,
  );
  const healthHeight = healthLines.length * healthLineHeight;
  const ageFontSize = theme.typography.micro;
  const ageDisplay = resolveBootAgeDisplay(options.ageRating);
  const ageBadgeHeight = 36;
  const ageBadgeWidth = Math.ceil(
    estimateTextWidth(ageDisplay.label, ageFontSize) + 26,
  );
  const ageRowHeight = Math.max(ageBadgeHeight, ageFontSize + 8);

  const loadingBlockHeight =
    LOADING_ART_HEIGHT +
    18 +
    brandFontSize +
    20 +
    infoCellHeight +
    22 +
    healthHeight +
    18 +
    ageRowHeight +
    26 +
    PROGRESS_HEIGHT +
    12 +
    theme.typography.caption;
  const loadingStartY =
    contentTop + Math.max(16, Math.round((availableHeight - loadingBlockHeight) / 2));

  const artRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - LOADING_ART_WIDTH) / 2,
    y: loadingStartY,
    width: LOADING_ART_WIDTH,
    height: LOADING_ART_HEIGHT,
  });
  const brandY = artRect.y + artRect.height + 18;
  const infoTop = brandY + brandFontSize + 20;
  const infoWidth = LOGICAL_WIDTH - PAGE_MARGIN * 2;
  const infoCellWidth = (infoWidth - INFO_GAP * 2) / 3;
  const infoCellRects: Rect[] = [];
  for (let index = 0; index < BOOT_INFO_ITEMS.length; index += 1) {
    infoCellRects.push(
      Object.freeze({
        x: PAGE_MARGIN + index * (infoCellWidth + INFO_GAP),
        y: infoTop,
        width: infoCellWidth,
        height: infoCellHeight,
      }),
    );
  }
  const healthTop = infoTop + infoCellHeight + 22;
  const ageRowY = healthTop + healthHeight + 18;
  const ageDetailWidth = Math.ceil(
    estimateTextWidth(ageDisplay.detail, ageFontSize),
  );
  const ageTotalWidth = ageBadgeWidth + 12 + ageDetailWidth;
  const ageStartX = Math.max(
    PAGE_MARGIN,
    Math.round((LOGICAL_WIDTH - ageTotalWidth) / 2),
  );
  const ageBadgeRect: Rect = Object.freeze({
    x: ageStartX,
    y: ageRowY,
    width: ageBadgeWidth,
    height: ageBadgeHeight,
  });
  const ageDetailX = ageStartX + ageBadgeWidth + 12;

  const progressTop = ageRowY + ageRowHeight + 26;
  const progressRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - PROGRESS_WIDTH) / 2,
    y: progressTop,
    width: PROGRESS_WIDTH,
    height: PROGRESS_HEIGHT,
  });
  const thumbWidth = Math.round(PROGRESS_WIDTH * 0.42);
  const travel = PROGRESS_WIDTH - thumbWidth;
  let cycle = ((options.now ?? 0) % BOOT_PROGRESS_LOOP_MS) / BOOT_PROGRESS_LOOP_MS;
  if (!Number.isFinite(cycle) || cycle < 0) {
    cycle = 0;
  }
  const triangle = cycle <= 0.5 ? cycle * 2 : (1 - cycle) * 2;
  const thumbProgress = options.reducedMotion ? 0.5 : triangle;
  const progressThumbRect: Rect = Object.freeze({
    x: progressRect.x + travel * thumbProgress,
    y: progressRect.y + 2,
    width: thumbWidth,
    height: PROGRESS_HEIGHT - 4,
  });
  const loadingTextY = progressTop + PROGRESS_HEIGHT + 12;
  const loadingTextFontSize = theme.typography.caption;

  const errorTitle =
    phase === "version_incompatible" ? BOOT_VERSION_TITLE : BOOT_FAILURE_TITLE;
  const errorTitleFontSize = theme.typography.h3;
  const errorReasonFontSize = theme.typography.body;
  const errorReasonLineHeight = Math.round(
    errorReasonFontSize * theme.lineHeight,
  );
  const reasonText = options.failure?.reason ?? BOOT_FAILURE_REASON;
  const errorReasonLines = wrapTextLines(
    reasonText,
    errorReasonFontSize,
    ERROR_REASON_MAX_WIDTH,
    ERROR_REASON_MAX_LINES,
  );
  const errorReasonHeight =
    errorReasonLines.length * errorReasonLineHeight;
  const errorCodeText =
    options.failure?.errorCode !== undefined
      ? `错误码 ${options.failure.errorCode}`
      : null;
  const errorCodeFontSize = theme.typography.micro;
  const errorCodeHeight = errorCodeText === null ? 0 : errorCodeFontSize;
  const errorBlockHeight =
    errorTitleFontSize +
    24 +
    errorReasonHeight +
    12 +
    errorCodeHeight +
    44 +
    ERROR_RETRY_HEIGHT +
    ERROR_BUTTON_GAP +
    ERROR_RETURN_HEIGHT;
  const errorStartY =
    contentTop + Math.max(16, Math.round((availableHeight - errorBlockHeight) / 2));
  const errorTitleY = errorStartY;
  const errorReasonTop = errorTitleY + errorTitleFontSize + 24;
  const errorCodeY = errorReasonTop + errorReasonHeight + 12;
  const actionsTop = errorCodeY + errorCodeHeight + 44;
  const buttonX = (LOGICAL_WIDTH - ERROR_BUTTON_WIDTH) / 2;
  const isErrorPhase =
    phase === "failure" || phase === "version_incompatible";
  const retryButton: ButtonSpec | null = isErrorPhase
    ? Object.freeze({
        id: "boot-retry",
        rect: Object.freeze({
          x: buttonX,
          y: actionsTop,
          width: ERROR_BUTTON_WIDTH,
          height: ERROR_RETRY_HEIGHT,
        }),
        label: BOOT_RETRY_LABEL,
        variant: "primary" as const,
      })
    : null;
  const returnButton: ButtonSpec | null = isErrorPhase
    ? Object.freeze({
        id: "boot-return",
        rect: Object.freeze({
          x: buttonX,
          y: actionsTop + ERROR_RETRY_HEIGHT + ERROR_BUTTON_GAP,
          width: ERROR_BUTTON_WIDTH,
          height: ERROR_RETURN_HEIGHT,
        }),
        label: BOOT_RETURN_LABEL,
        variant: "secondary" as const,
      })
    : null;

  return Object.freeze({
    phase,
    stateId: stateIdFor(phase),
    safeTop,
    safeBottom,
    logicalHeight,
    artRect,
    brandY,
    brandFontSize,
    infoCellRects: Object.freeze(infoCellRects),
    infoLabelFontSize,
    infoValueFontSize,
    infoValueOffset,
    healthTop,
    healthFontSize,
    healthLineHeight,
    healthLines: Object.freeze(healthLines),
    ageBadgeRect,
    ageLabel: ageDisplay.label,
    ageDetailX,
    ageDetail: ageDisplay.detail,
    ageFontSize,
    progressRect,
    progressThumbRect,
    loadingTextY,
    loadingTextFontSize,
    errorTitle,
    errorTitleY,
    errorTitleFontSize,
    errorReasonTop,
    errorReasonLines: Object.freeze(errorReasonLines),
    errorReasonFontSize,
    errorReasonLineHeight,
    errorCodeText,
    errorCodeY,
    errorCodeFontSize,
    retryButton,
    returnButton,
  });
}

export function drawBoot(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BootLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  if (layout.phase === "failure" || layout.phase === "version_incompatible") {
    drawErrorFrame(context, theme, layout);
    return;
  }

  // Brand illustration reserved area; the runtime title asset replaces the
  // placeholder when it is available and falls back to the original frame.
  const brandArtSkinned = drawUiSprite(
    context,
    "title_home_brand",
    "main",
    layout.artRect,
  );
  if (!brandArtSkinned) {
    drawDashedRect(
      context,
      layout.artRect.x,
      layout.artRect.y,
      layout.artRect.width,
      layout.artRect.height,
      token(theme, "line/strong"),
      theme.stroke.l2,
      10,
      6,
    );
    drawText(
      context,
      BOOT_ART_PLACEHOLDER_LABEL,
      layout.artRect.x + layout.artRect.width / 2,
      layout.artRect.y + layout.artRect.height / 2,
      {
        size: theme.typography.caption,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (!brandArtSkinned) {
    drawText(
      context,
      BOOT_BRAND_TITLE,
      LOGICAL_WIDTH / 2,
      layout.brandY + layout.brandFontSize / 2,
      {
        size: layout.brandFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }

  for (let index = 0; index < BOOT_INFO_ITEMS.length; index += 1) {
    const item = BOOT_INFO_ITEMS[index];
    const rect = layout.infoCellRects[index];
    if (!rect) {
      continue;
    }
    const infoSkinned = drawUiNineSlice(
      context,
      "panel_dialog",
      "dialog_9slice",
      rect,
    );
    if (!infoSkinned) {
      fillRoundedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        theme.radius.panel,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        theme.radius.panel,
        token(theme, "line/strong"),
        theme.stroke.l1,
      );
    }
    drawText(context, item.label, rect.x + rect.width / 2, rect.y + 22, {
      size: layout.infoLabelFontSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    });
    drawText(
      context,
      item.value,
      rect.x + rect.width / 2,
      rect.y + layout.infoValueOffset + 8,
      {
        size: layout.infoValueFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  for (let index = 0; index < layout.healthLines.length; index += 1) {
    drawText(
      context,
      layout.healthLines[index],
      LOGICAL_WIDTH / 2,
      layout.healthTop + index * layout.healthLineHeight,
      {
        size: layout.healthFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }

  const badge = layout.ageBadgeRect;
  fillRoundedRect(
    context,
    badge.x,
    badge.y,
    badge.width,
    badge.height,
    badge.height / 2,
    token(theme, "accent-soft"),
  );
  strokeRoundedRect(
    context,
    badge.x,
    badge.y,
    badge.width,
    badge.height,
    badge.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.ageLabel,
    badge.x + badge.width / 2,
    badge.y + badge.height / 2,
    {
      size: layout.ageFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.ageDetail,
    layout.ageDetailX,
    badge.y + badge.height / 2,
    {
      size: layout.ageFontSize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    },
  );

  // Indeterminate looping bar: no percentage, no fake progress.
  const track = layout.progressRect;
  const progressSkinned = drawUiSprite(
    context,
    "comp_loading_indicator",
    theme.preferences.reducedMotion ? "bar_reduced" : "bar",
    track,
  );
  if (!progressSkinned) {
    fillRoundedRect(
      context,
      track.x,
      track.y,
      track.width,
      track.height,
      track.height / 2,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      track.x,
      track.y,
      track.width,
      track.height,
      track.height / 2,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    const thumb = layout.progressThumbRect;
    fillRoundedRect(
      context,
      thumb.x,
      thumb.y,
      thumb.width,
      thumb.height,
      thumb.height / 2,
      token(theme, "action/primary"),
    );
  }

  drawText(
    context,
    BOOT_LOADING_TEXT,
    LOGICAL_WIDTH / 2,
    layout.loadingTextY + layout.loadingTextFontSize / 2,
    {
      size: layout.loadingTextFontSize,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    },
  );
}

function drawErrorFrame(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BootLayout,
): void {
  drawUiSprite(
    context,
    "empty_state_icons",
    "empty_load_failed@2x",
    {
      x: LOGICAL_WIDTH / 2 - 48,
      y: Math.max(180, layout.errorTitleY - 112),
      width: 96,
      height: 96,
    },
  );
  const titleColor =
    layout.phase === "version_incompatible"
      ? token(theme, "sem/warning")
      : token(theme, "text/primary");
  drawText(
    context,
    layout.errorTitle,
    LOGICAL_WIDTH / 2,
    layout.errorTitleY + layout.errorTitleFontSize / 2,
    {
      size: layout.errorTitleFontSize,
      color: titleColor,
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  for (let index = 0; index < layout.errorReasonLines.length; index += 1) {
    drawText(
      context,
      layout.errorReasonLines[index],
      LOGICAL_WIDTH / 2,
      layout.errorReasonTop + index * layout.errorReasonLineHeight,
      {
        size: layout.errorReasonFontSize,
        color: token(theme, "text/primary"),
        align: "center",
        baseline: "top",
      },
    );
  }
  if (layout.errorCodeText !== null) {
    drawText(
      context,
      layout.errorCodeText,
      LOGICAL_WIDTH / 2,
      layout.errorCodeY + layout.errorCodeFontSize / 2,
      {
        size: layout.errorCodeFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
  if (layout.retryButton) {
    drawButton(context, theme, layout.retryButton);
  }
  if (layout.returnButton) {
    drawButton(context, theme, layout.returnButton);
  }
}

export type BootHitTarget = "retry" | "return";

export function hitTestBoot(
  layout: BootLayout,
  x: number,
  y: number,
): BootHitTarget | null {
  if (layout.retryButton && hitTestButton(layout.retryButton, x, y)) {
    return "retry";
  }
  if (layout.returnButton && hitTestButton(layout.returnButton, x, y)) {
    return "return";
  }
  return null;
}

export type BootBackSource = "button" | "system";

export interface BootRouteEvent {
  readonly screenId: typeof BOOT_SCREEN_ID;
  readonly route: BootRoute;
  readonly stateId: BootStateId;
  readonly at: number;
}

export interface BootBackEvent {
  readonly screenId: typeof BOOT_SCREEN_ID;
  readonly source: BootBackSource;
}

export interface BootPageOptions {
  readonly load: () => Promise<BootLoadResult>;
  readonly now?: () => number;
  readonly onRoute?: (event: BootRouteEvent) => void;
  readonly onRetry?: (attempt: number) => void;
  readonly onBack?: (event: BootBackEvent) => void;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly minDisplayMs?: number;
  readonly enterDelayMs?: number;
  readonly noPopupWindowMs?: number;
  readonly ageRating?: Partial<AgeRatingIssuerInfo> | null;
}

export interface BootPageState {
  readonly screenId: typeof BOOT_SCREEN_ID;
  readonly pageId: typeof BOOT_PAGE_ID;
  readonly stateId: BootStateId;
  readonly phase: BootPhase;
  readonly route: BootRoute | null;
  readonly failure: Extract<BootLoadResult, { ok: false }> | null;
  readonly attempt: number;
  readonly loadingStartedAt: number;
  readonly loadResolvedAt: number | null;
  readonly routeAt: number | null;
  readonly enteredAt: number | null;
  readonly popupsAllowedAt: number;
  readonly allowPopups: boolean;
  readonly autoPlayMusic: false;
  readonly navigated: boolean;
  readonly retryCalls: number;
  readonly backCalls: number;
  readonly lastBackSource: BootBackSource | null;
  readonly seenStateIds: readonly BootStateId[];
  readonly compliance: {
    readonly infoItems: typeof BOOT_INFO_ITEMS;
    readonly healthAdvice: string;
    readonly ageLabel: string;
    readonly ageDetail: string;
    readonly ageStatus: "pending_issuer" | "provided";
    readonly loadingText: string;
  };
  readonly safeArea: SafeAreaInsets;
}

export interface BootPage extends Page {
  readonly screenId: typeof BOOT_SCREEN_ID;
  getState(): BootPageState;
  start(): void;
  retry(): void;
}

export function createBootPage(options: BootPageOptions): BootPage {
  const theme = options.theme ?? createTheme(options.preferences);
  const now = options.now ?? Date.now;
  const model: BootModel = createBootModel({
    minDisplayMs: options.minDisplayMs ?? BOOT_MIN_DISPLAY_MS,
    enterDelayMs: options.enterDelayMs ?? BOOT_ENTER_DELAY_MS,
    noPopupWindowMs: options.noPopupWindowMs ?? BOOT_NO_POPUP_WINDOW_MS,
  });
  const ageDisplay = resolveBootAgeDisplay(options.ageRating);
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
  let started = false;
  let activeAttempt = 0;
  let retryCalls = 0;
  let backCalls = 0;
  let lastBackSource: BootBackSource | null = null;
  let navigated = false;
  let usedNow = 0;
  const seenStateIds: BootStateId[] = [];

  const recordState = (snap: BootSnapshot): void => {
    if (seenStateIds[seenStateIds.length - 1] !== snap.stateId) {
      seenStateIds.push(snap.stateId);
    }
  };

  const resolveFailure = (error: unknown): BootLoadResult =>
    Object.freeze({
      ok: false as const,
      kind: "failure" as const,
      reason: BOOT_FAILURE_REASON,
      errorCode: BOOT_ERROR_CODE_RESOURCE,
      detail: error instanceof Error ? error.message : String(error),
    });

  const kickLoad = (): void => {
    activeAttempt += 1;
    const tokenAttempt = activeAttempt;
    Promise.resolve()
      .then(() => options.load())
      .then(
        (result) => {
          if (tokenAttempt !== activeAttempt) {
            return;
          }
          const at = now();
          usedNow = Math.max(usedNow, at);
          recordState(model.resolve(result, at));
        },
        (error: unknown) => {
          if (tokenAttempt !== activeAttempt) {
            return;
          }
          const at = now();
          usedNow = Math.max(usedNow, at);
          recordState(model.resolve(resolveFailure(error), at));
        },
      );
  };

  const start = (): void => {
    if (started) {
      return;
    }
    started = true;
    const at = now();
    usedNow = Math.max(usedNow, at);
    navigated = false;
    recordState(model.reset(at));
    kickLoad();
  };

  const retry = (): void => {
    const at = now();
    usedNow = Math.max(usedNow, at);
    retryCalls += 1;
    navigated = false;
    const snap = model.reset(at);
    recordState(snap);
    options.onRetry?.(snap.attempt);
    kickLoad();
  };

  const triggerBack = (source: BootBackSource): boolean => {
    backCalls += 1;
    lastBackSource = source;
    options.onBack?.({ screenId: BOOT_SCREEN_ID, source });
    return true;
  };

  const layoutFor = (
    snap: BootSnapshot,
    frameNow = usedNow,
  ): BootLayout =>
    computeBootLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      phase: snap.phase,
      failure: snap.failure,
      ageRating: options.ageRating,
      reducedMotion: theme.preferences.reducedMotion,
      now: frameNow,
    });

  const page: BootPage = {
    id: BOOT_PAGE_ID,
    screenId: BOOT_SCREEN_ID,
    start,
    retry,
    onEnter() {
      start();
    },
    update(_deltaMs: number, at: number) {
      usedNow = Math.max(usedNow, at);
      const snap = model.tick(at);
      recordState(snap);
      if (snap.phase === "entered" && !navigated && snap.route !== null) {
        navigated = true;
        options.onRoute?.({
          screenId: BOOT_SCREEN_ID,
          route: snap.route,
          stateId: snap.stateId,
          at,
        });
      }
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      usedNow = Math.max(usedNow, frame.now);
      const snap = model.tick(frame.now);
      recordState(snap);
      drawBoot(frame.context, theme, layoutFor(snap, frame.now));
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return false;
      }
      const snap = model.getSnapshot();
      if (snap.phase !== "failure" && snap.phase !== "version_incompatible") {
        return false;
      }
      const layout = layoutFor(snap, input.timestamp);
      const hit = hitTestBoot(layout, input.x, input.y);
      if (!hit) {
        return false;
      }
      if (hit === "retry") {
        retry();
        return true;
      }
      return triggerBack("button");
    },
    handleBack() {
      const snap = model.getSnapshot();
      if (snap.phase === "failure" || snap.phase === "version_incompatible") {
        return triggerBack("system");
      }
      // Swallow back while loading/routing so the boot screen is never skipped.
      return true;
    },
    getState() {
      const snap = model.tick(usedNow);
      const layout = layoutFor(snap, usedNow);
      return Object.freeze({
        screenId: BOOT_SCREEN_ID,
        pageId: BOOT_PAGE_ID,
        stateId: snap.stateId,
        phase: snap.phase,
        route: snap.route,
        failure: snap.failure,
        attempt: snap.attempt,
        loadingStartedAt: snap.loadingStartedAt,
        loadResolvedAt: snap.loadResolvedAt,
        routeAt: snap.routeAt,
        enteredAt: snap.enteredAt,
        popupsAllowedAt: snap.popupsAllowedAt,
        allowPopups: model.allowPopups(usedNow),
        autoPlayMusic: false as const,
        navigated,
        retryCalls,
        backCalls,
        lastBackSource,
        seenStateIds: Object.freeze([...seenStateIds]),
        compliance: Object.freeze({
          infoItems: BOOT_INFO_ITEMS,
          healthAdvice: BOOT_HEALTH_ADVICE,
          ageLabel: ageDisplay.label,
          ageDetail: layout.ageDetail,
          ageStatus: ageDisplay.status,
          loadingText: BOOT_LOADING_TEXT,
        }),
        safeArea,
      });
    },
  };
  return page;
}

export interface OpenBootPageOptions
  extends Omit<BootPageOptions, "onBack"> {
  readonly onBack?: (event: BootBackEvent) => void;
}

export function openBootPage(
  app: AppShell,
  options: OpenBootPageOptions,
): BootPage {
  const page = createBootPage(options);
  app.pushPage(page);
  return page;
}
