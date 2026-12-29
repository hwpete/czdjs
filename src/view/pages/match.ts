import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import {
  MATCH_AI_MATCH_DELAY_MS,
  MATCH_AUTO_ENTER_MS,
  MATCH_AVATAR_SIZE,
  MATCH_ACTION_HEIGHT,
  MATCH_ALLY_FACE,
  MATCH_ALLY_LABEL,
  MATCH_CANCEL_LABEL,
  MATCH_CONTENT_GAP,
  MATCH_CONTENT_PADDING,
  MATCH_COUNTDOWN_SIZE,
  MATCH_EMPTY_SLOT_AVATAR,
  MATCH_EMPTY_SLOT_NAME,
  MATCH_ENTER_BATTLE_LABEL,
  MATCH_FAILED_BUTTON_GAP,
  MATCH_FAILED_REASON,
  MATCH_FAILED_REASON_MIN_HEIGHT,
  MATCH_FACE_SIZE,
  MATCH_FRAME_IDS,
  MATCH_MATCHING_HINT,
  MATCH_MATCHING_TEXT,
  MATCH_OPPONENT_FACE,
  MATCH_OPPONENT_HEADING,
  MATCH_OPPONENT_LABEL,
  MATCH_OPPONENT_PENDING_AVATAR,
  MATCH_OPPONENT_PENDING_NAME,
  MATCH_OPPONENT_PENDING_STAT,
  MATCH_PAGE_ID,
  MATCH_PLAYER_HEADING,
  MATCH_PLAYER_MATCHING_STAT,
  MATCH_RETRY_LABEL,
  MATCH_RETURN_LABEL,
  MATCH_RING_CORE_LABEL,
  MATCH_RING_CORE_SIZE,
  MATCH_RING_SIZE,
  MATCH_SCREEN_ID,
  MATCH_SLOT_COUNT,
  MATCH_SLOT_GAP,
  MATCH_SLOT_PADDING,
  MATCH_SQUAD_GAP,
  MATCH_SQUAD_HEADER_HEIGHT,
  MATCH_SQUAD_PADDING,
  MATCH_SQUAD_ROW_HEIGHT,
  MATCH_STATE_IDS,
  MATCH_SUCCESS_SUBTITLE,
  MATCH_SUCCESS_TITLE,
  MATCH_TITLE,
  MATCH_TOPBAR_HEIGHT,
  MATCH_UNIT_POOL_LABEL,
  MATCH_UNIT_POOL_PENDING,
  MATCH_VS_LABEL,
  generateDefaultAiLineup,
  normalizeAiLineupResult,
  normalizeLineupMembers,
  normalizeMatchDelayMs,
  resolveAiSeed,
  resolveFormationUnitPoolMembers,
  resolveLineupMembers,
  resolveUnitPoolMembers,
  resolveMatchFrameId,
  resolveMatchmakingStateId,
} from "../../core/matchmaking/index.ts";
import type {
  MatchAiLineupGenerator,
  MatchAiLineupResult,
  MatchFrameId,
  MatchLineupMember,
  MatchStateId,
  MatchmakingPhase,
  MatchmakingTableRows,
} from "../../core/matchmaking/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawUiBusinessGlyph,
  drawUiIcon,
  drawUiNineSlice,
  drawUiSprite,
  getUiArtForContext,
} from "../ui/assets.ts";
import type { ButtonSpec } from "../ui/button.ts";
import {
  drawDashedRect,
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import type { PrepSceneModel } from "./prep.ts";
import { openConfirmScene } from "./confirm.ts";
import type { ConfirmCancelReason, ConfirmResolveEvent } from "./confirm.ts";
import {
  MATCH_INTRO_REDUCED_DURATION_MS,
  MATCH_INTRO_REDUCED_SEAL_SFX_MS,
  MATCH_INTRO_REDUCED_TOTAL_MS,
  MATCH_INTRO_RESUME_FAST_FORWARD_MS,
  MATCH_INTRO_RESUME_FAST_FORWARD_REDUCED_MS,
  MATCH_INTRO_SEAL_SFX_MS,
  MATCH_INTRO_SKIP_OUT_MS,
  MATCH_INTRO_SKIP_OUT_REDUCED_MS,
  MATCH_INTRO_TOTAL_MS,
  computeMatchIntroLayout,
  drawMatchIntro,
  resolveMatchIntroTimeline,
} from "./match-intro.ts";

export const MATCH_TOPBAR_TITLE = MATCH_TITLE;
export const MATCH_AUTO_ENTER_SECONDS = 2;
export const MATCH_SUCCESS_SCREEN_MS = 1000;
export const MATCH_SUCCESS_SCREEN_REDUCED_MS = 300;
export const MATCH_SUCCESS_AUTO_ENTER_MS =
  MATCH_SUCCESS_SCREEN_MS + MATCH_AUTO_ENTER_MS;
export const MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS =
  MATCH_SUCCESS_SCREEN_REDUCED_MS + MATCH_INTRO_REDUCED_DURATION_MS;

export type MatchHitTargetKind =
  | "back"
  | "cancel"
  | "enter-battle"
  | "retry"
  | "return-home";

export interface MatchHitTarget {
  readonly kind: MatchHitTargetKind;
}

export interface MatchSquadSlotLayout {
  readonly index: number;
  readonly rect: Rect;
  readonly avatarRect: Rect;
  readonly nameX: number;
  readonly nameWidth: number;
  readonly nameCenterY: number;
}

export interface MatchSquadLayout {
  readonly rect: Rect;
  readonly padding: number;
  readonly headerHeight: number;
  readonly headerFontSize: number;
  readonly headerCenterY: number;
  readonly headingX: number;
  readonly statRightX: number;
  readonly statFontSize: number;
  readonly unitRowRect: Rect;
  readonly unitLabelX: number;
  readonly unitLabelCenterY: number;
  readonly unitTilesX: number;
  readonly unitTilesWidth: number;
  readonly unitTileSize: number;
  readonly unitTileGap: number;
  readonly rowY: number;
  readonly rowHeight: number;
  readonly slots: readonly MatchSquadSlotLayout[];
}

export interface MatchLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
}

export interface MatchLayout {
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly topbarRect: Rect;
  readonly topbarDividerY: number;
  readonly titleText: string;
  readonly titleX: number;
  readonly titleCenterY: number;
  readonly titleFontSize: number;
  readonly backVisualRect: Rect;
  readonly backHitRect: Rect;
  readonly capsuleRect: Rect;
  readonly contentRect: Rect;
  readonly opponent: MatchSquadLayout;
  readonly middleRect: Rect;
  readonly player: MatchSquadLayout;
  readonly actionRect: Rect;
  readonly failRetryRect: Rect;
  readonly failReturnRect: Rect;
  readonly failReasonRect: Rect;
  readonly ringCenter: { readonly x: number; readonly y: number };
  readonly ringRadius: number;
  readonly ringCoreRadius: number;
  readonly countdownSize: number;
  readonly faceSize: number;
}

export interface MatchViewModel {
  readonly phase: MatchmakingPhase;
  readonly cancelConfirmOpen?: boolean;
  readonly opponentReady: boolean;
  readonly playerGenerals: readonly MatchLineupMember[];
  readonly playerUnitPool?: readonly MatchLineupMember[];
  readonly aiGenerals: readonly MatchLineupMember[] | null;
  readonly aiUnitPool?: readonly MatchLineupMember[] | null;
  readonly failureReason: string | null;
  readonly autoEnterLabel: string;
  readonly autoEnterSeconds: number;
  readonly autoEnterProgress?: number;
  readonly matchIntroProgress?: number;
  readonly introRevealProgress?: number;
  readonly introElapsedMs?: number;
  readonly introSkipProgress?: number;
  readonly introPrepScene?: PrepSceneModel | null;
  readonly now?: number;
  readonly matchElapsedMs?: number;
}

export interface MatchPhaseEvent {
  readonly pageId: typeof MATCH_PAGE_ID;
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly stateId: MatchStateId;
  readonly frameId: MatchFrameId;
  readonly phase: MatchmakingPhase;
  readonly attempt: number;
  readonly at: number;
}

export interface MatchEnterBattleEvent {
  readonly pageId: typeof MATCH_PAGE_ID;
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly stateId: typeof MATCH_STATE_IDS.success;
  readonly frameId: typeof MATCH_FRAME_IDS.success;
  readonly mode: "ai";
  readonly source: "tap" | "auto";
  readonly auto: boolean;
  readonly at: number;
  readonly attempt: number;
  readonly playerGenerals: readonly MatchLineupMember[];
  readonly aiGenerals: readonly MatchLineupMember[];
  readonly playerGeneralIds: readonly string[];
  readonly aiGeneralIds: readonly string[];
}

export type MatchCancelReason = "confirmed" | "failed-return";

export interface MatchCancelEvent {
  readonly pageId: typeof MATCH_PAGE_ID;
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly stateId: typeof MATCH_STATE_IDS.canceled;
  readonly reason: MatchCancelReason;
  readonly confirmReason: ConfirmCancelReason | "confirm" | null;
  readonly at: number;
  readonly attempt: number;
  readonly resourcesConsumed: false;
  readonly lossRecorded: false;
}

export interface MatchRetryEvent {
  readonly pageId: typeof MATCH_PAGE_ID;
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly stateId: typeof MATCH_STATE_IDS.matching;
  readonly frameId: typeof MATCH_FRAME_IDS.matching;
  readonly attempt: number;
  readonly at: number;
}

export interface MatchPageOptions {
  readonly app?: AppShell | null;
  readonly tables?: MatchmakingTableRows | null;
  readonly playerGenerals?: readonly MatchLineupMember[];
  readonly playerGeneralIds?: readonly string[];
  readonly playerUnitPoolIds?: readonly string[];
  readonly aiLineupGenerator?: MatchAiLineupGenerator;
  readonly aiSeed?: number;
  readonly introPrepScene?: PrepSceneModel | null;
  readonly maxOpponentGenerals?: number;
  readonly playerMatchesPlayed?: number;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly matchDelayMs?: number;
  readonly onPhaseChange?: (event: MatchPhaseEvent) => void;
  readonly onEnterBattle?: (event: MatchEnterBattleEvent) => void;
  readonly onIntroSeal?: () => void;
  readonly onCancelMatch?: (event: MatchCancelEvent) => void;
  readonly onRetry?: (event: MatchRetryEvent) => void;
}

export interface MatchPageState {
  readonly pageId: typeof MATCH_PAGE_ID;
  readonly screenId: typeof MATCH_SCREEN_ID;
  readonly stateId: MatchStateId;
  readonly frameId: MatchFrameId;
  readonly phase: MatchmakingPhase;
  readonly opponentReady: boolean;
  readonly playerGenerals: readonly MatchLineupMember[];
  readonly playerUnitPool: readonly MatchLineupMember[];
  readonly aiGenerals: readonly MatchLineupMember[] | null;
  readonly aiUnitPool: readonly MatchLineupMember[] | null;
  readonly playerGeneralIds: readonly string[];
  readonly aiGeneralIds: readonly string[];
  readonly failureReason: string | null;
  readonly attempt: number;
  readonly matchDelayMs: number;
  readonly autoEnterMs: number;
  readonly matchRemainingMs: number;
  readonly autoEnterRemainingMs: number;
  readonly autoEnterSeconds: number;
  readonly autoEnterLabel: string;
  readonly introElapsedMs: number;
  readonly cancelConfirmOpen: boolean;
  readonly canceled: boolean;
  readonly enterEmitted: boolean;
  readonly lastEnterSource: "tap" | "auto" | null;
  readonly lastAction: string | null;
  readonly entered: boolean;
  readonly seenStateIds: readonly MatchStateId[];
  readonly phaseEvents: readonly MatchPhaseEvent[];
  readonly enterBattleEvents: readonly MatchEnterBattleEvent[];
  readonly cancelEvents: readonly MatchCancelEvent[];
  readonly retryEvents: readonly MatchRetryEvent[];
  readonly safeArea: SafeAreaInsets;
  readonly layout: MatchLayout;
}

export interface MatchPage extends Page {
  readonly screenId: typeof MATCH_SCREEN_ID;
  getState(): MatchPageState;
  requestCancel(): void;
  resolveCancelConfirm(
    confirmed: boolean,
    reason?: ConfirmCancelReason | "confirm" | null,
  ): void;
  retry(): void;
}

const DEFAULT_SAFE_AREA: SafeAreaInsets = Object.freeze({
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

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function rect(x: number, y: number, width: number, height: number): Rect {
  return Object.freeze({ x, y, width, height });
}

function matchUnitRowMetrics(theme: UiTheme): {
  readonly gapAbove: number;
  readonly rowHeight: number;
  readonly tileSize: number;
  readonly tileGap: number;
} {
  const tileSize = Math.max(
    34,
    Math.round(theme.typography.caption + 12),
  );
  return Object.freeze({
    gapAbove: 6,
    rowHeight: Math.max(40, tileSize + 6),
    tileSize,
    tileGap: 6,
  });
}

function buildSquadLayout(
  theme: UiTheme,
  squadRect: Rect,
  slotCount: number,
): MatchSquadLayout {
  const headerFontSize = Math.max(
    26,
    Math.round(theme.typography.body * 0.93),
  );
  const headerHeight = Math.max(
    MATCH_SQUAD_HEADER_HEIGHT,
    Math.ceil(headerFontSize * 1.25),
  );
  const rowHeight = Math.max(
    MATCH_SQUAD_ROW_HEIGHT,
    MATCH_AVATAR_SIZE + MATCH_SLOT_PADDING * 2,
  );
  const innerX = squadRect.x + MATCH_SQUAD_PADDING;
  const innerWidth = squadRect.width - MATCH_SQUAD_PADDING * 2;
  const count = Math.max(1, slotCount);
  const slotWidth =
    (innerWidth - MATCH_SLOT_GAP * (count - 1)) / count;
  const unitMetrics = matchUnitRowMetrics(theme);
  const unitRowY =
    squadRect.y + MATCH_SQUAD_PADDING + headerHeight + unitMetrics.gapAbove;
  const unitRowRect = rect(innerX, unitRowY, innerWidth, unitMetrics.rowHeight);
  const unitLabelWidth = estimateTextWidth(
    MATCH_UNIT_POOL_LABEL,
    theme.typography.caption,
  );
  const unitTilesX = innerX + unitLabelWidth + 12;
  const rowY = unitRowY + unitMetrics.rowHeight + MATCH_SQUAD_GAP;
  const slots: MatchSquadSlotLayout[] = [];
  for (let index = 0; index < count; index += 1) {
    const slotRect = rect(
      innerX + index * (slotWidth + MATCH_SLOT_GAP),
      rowY,
      slotWidth,
      rowHeight,
    );
    const avatarRect = rect(
      slotRect.x + MATCH_SLOT_PADDING,
      slotRect.y + (rowHeight - MATCH_AVATAR_SIZE) / 2,
      MATCH_AVATAR_SIZE,
      MATCH_AVATAR_SIZE,
    );
    const nameX = avatarRect.x + MATCH_AVATAR_SIZE + 10;
    slots.push(
      Object.freeze({
        index,
        rect: slotRect,
        avatarRect,
        nameX,
        nameWidth: Math.max(24, slotRect.x + slotRect.width - nameX - MATCH_SLOT_PADDING),
        nameCenterY: slotRect.y + rowHeight / 2,
      }),
    );
  }
  return Object.freeze({
    rect: squadRect,
    padding: MATCH_SQUAD_PADDING,
    headerHeight,
    headerFontSize,
    headerCenterY: squadRect.y + MATCH_SQUAD_PADDING + headerHeight / 2,
    headingX: innerX,
    statRightX: innerX + innerWidth,
    statFontSize: theme.typography.caption,
    unitRowRect,
    unitLabelX: innerX,
    unitLabelCenterY: unitRowRect.y + unitRowRect.height / 2,
    unitTilesX,
    unitTilesWidth: Math.max(0, innerX + innerWidth - unitTilesX),
    unitTileSize: unitMetrics.tileSize,
    unitTileGap: unitMetrics.tileGap,
    rowY,
    rowHeight,
    slots: Object.freeze(slots),
  });
}

function squadHeightFor(theme: UiTheme): number {
  const headerFontSize = Math.max(
    26,
    Math.round(theme.typography.body * 0.93),
  );
  const headerHeight = Math.max(
    MATCH_SQUAD_HEADER_HEIGHT,
    Math.ceil(headerFontSize * 1.25),
  );
  const rowHeight = Math.max(
    MATCH_SQUAD_ROW_HEIGHT,
    MATCH_AVATAR_SIZE + MATCH_SLOT_PADDING * 2,
  );
  const unitMetrics = matchUnitRowMetrics(theme);
  return (
    MATCH_SQUAD_PADDING * 2 +
    headerHeight +
    unitMetrics.gapAbove +
    unitMetrics.rowHeight +
    MATCH_SQUAD_GAP +
    rowHeight
  );
}

export function computeMatchLayout(
  theme: UiTheme,
  options: MatchLayoutOptions = {},
): MatchLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const topbarRect = rect(0, safeTop, LOGICAL_WIDTH, MATCH_TOPBAR_HEIGHT);
  const topbarCenterY = safeTop + MATCH_TOPBAR_HEIGHT / 2;
  const topbarBottom = safeTop + MATCH_TOPBAR_HEIGHT;

  const backVisualRect = rect(24, topbarCenterY - 24, 48, 48);
  const backSpec: ButtonSpec = {
    id: "match-back",
    rect: rect(backVisualRect.x, backVisualRect.y, 48, 48),
    label: "‹",
    variant: "icon",
  };
  const backHitRect = Object.freeze({
    x: backSpec.rect.x - 20,
    y: topbarCenterY - 44,
    width: 88,
    height: 88,
  });
  const capsuleRect = rect(
    LOGICAL_WIDTH - 8 - 166,
    topbarCenterY - 26,
    166,
    52,
  );

  const contentTop = topbarBottom + MATCH_CONTENT_PADDING;
  const actionY =
    logicalHeight - safeBottom - MATCH_CONTENT_PADDING - MATCH_ACTION_HEIGHT;
  const contentBottom = actionY - MATCH_CONTENT_GAP;
  const contentRect = rect(
    MATCH_CONTENT_PADDING,
    contentTop,
    LOGICAL_WIDTH - MATCH_CONTENT_PADDING * 2,
    Math.max(0, contentBottom - contentTop),
  );
  const actionRect = rect(
    contentRect.x,
    actionY,
    contentRect.width,
    MATCH_ACTION_HEIGHT,
  );

  const squadHeight = squadHeightFor(theme);
  const opponentRect = rect(
    contentRect.x,
    contentRect.y,
    contentRect.width,
    squadHeight,
  );
  const playerRect = rect(
    contentRect.x,
    contentRect.y + contentRect.height - squadHeight,
    contentRect.width,
    squadHeight,
  );
  const middleY = opponentRect.y + squadHeight + MATCH_CONTENT_GAP;
  const middleBottom = playerRect.y - MATCH_CONTENT_GAP;
  const middleRect = rect(
    contentRect.x,
    middleY,
    contentRect.width,
    Math.max(0, middleBottom - middleY),
  );

  const opponent = buildSquadLayout(theme, opponentRect, MATCH_SLOT_COUNT);
  const player = buildSquadLayout(theme, playerRect, MATCH_SLOT_COUNT);

  const failInnerWidth =
    middleRect.width - MATCH_CONTENT_PADDING * 2;
  const failButtonWidth =
    (failInnerWidth - MATCH_FAILED_BUTTON_GAP) / 2;
  const failButtonY =
    middleRect.y + middleRect.height - MATCH_CONTENT_PADDING - MATCH_ACTION_HEIGHT;
  const failRetryRect = rect(
    middleRect.x + MATCH_CONTENT_PADDING,
    failButtonY,
    failButtonWidth,
    MATCH_ACTION_HEIGHT,
  );
  const failReturnRect = rect(
    failRetryRect.x + failButtonWidth + MATCH_FAILED_BUTTON_GAP,
    failButtonY,
    failButtonWidth,
    MATCH_ACTION_HEIGHT,
  );
  const failReasonTop = middleRect.y + MATCH_CONTENT_PADDING;
  const failReasonRect = rect(
    middleRect.x + MATCH_CONTENT_PADDING,
    failReasonTop,
    failInnerWidth,
    Math.max(
      MATCH_FAILED_REASON_MIN_HEIGHT,
      Math.min(180, failButtonY - MATCH_CONTENT_GAP - failReasonTop),
    ),
  );

  const ringRadius = MATCH_RING_SIZE / 2;
  const ringCenter = Object.freeze({
    x: LOGICAL_WIDTH / 2,
    y: middleRect.y + middleRect.height / 2 - 20,
  });

  return Object.freeze({
    screenId: MATCH_SCREEN_ID,
    safeTop,
    safeBottom,
    logicalHeight,
    topbarRect,
    topbarDividerY: topbarBottom - 1,
    titleText: MATCH_TITLE,
    titleX: LOGICAL_WIDTH / 2,
    titleCenterY: topbarCenterY,
    titleFontSize: theme.typography.h3,
    backVisualRect,
    backHitRect,
    capsuleRect,
    contentRect,
    opponent,
    middleRect,
    player,
    actionRect,
    failRetryRect,
    failReturnRect,
    failReasonRect,
    ringCenter,
    ringRadius,
    ringCoreRadius: MATCH_RING_CORE_SIZE / 2,
    countdownSize: MATCH_COUNTDOWN_SIZE,
    faceSize: MATCH_FACE_SIZE,
  });
}

function strokeArc(
  context: PlatformCanvas2DContext,
  centerX: number,
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  color: string,
  lineWidth: number,
  alpha = 1,
): void {
  context.save();
  context.globalAlpha = context.globalAlpha * alpha;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.beginPath();
  context.arc(centerX, centerY, radius, startAngle, endAngle);
  context.stroke();
  context.restore();
}

function drawSlot(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  slot: MatchSquadSlotLayout,
  member: MatchLineupMember | null,
  pending: boolean,
  panelSkinned = false,
): void {
  const raised2 = token(theme, "bg/raised2");
  const line = token(theme, "line/strong");
  const primary = token(theme, "text/primary");
  const disabled = token(theme, "text/disabled");
  if (!panelSkinned) {
    fillRoundedRect(
      context,
      slot.rect.x,
      slot.rect.y,
      slot.rect.width,
      slot.rect.height,
      4,
      raised2,
    );
    strokeRoundedRect(
      context,
      slot.rect.x,
      slot.rect.y,
      slot.rect.width,
      slot.rect.height,
      4,
      line,
      theme.stroke.l1,
    );
  }

  const avatar = slot.avatarRect;
  if (panelSkinned) {
    fillCircle(
      context,
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
      avatar.width / 2 - 2,
      pending ? token(theme, "bg/raised2") : token(theme, "bg/selected"),
    );
  }
  const avatarSkinned = drawUiSprite(
    context,
    "comp_avatar_frame",
    pending ? "placeholder_56" : "frame_56",
    avatar,
  );
  if (!avatarSkinned) {
    fillRoundedRect(
      context,
      avatar.x,
      avatar.y,
      avatar.width,
      avatar.height,
      4,
      raised2,
    );
    if (pending) {
      drawDashedRect(
        context,
        avatar.x,
        avatar.y,
        avatar.width,
        avatar.height,
        line,
        theme.stroke.l2,
        8,
        5,
      );
    } else {
      strokeRoundedRect(
        context,
        avatar.x,
        avatar.y,
        avatar.width,
        avatar.height,
        4,
        line,
        theme.stroke.l2,
      );
    }
  }
  const glyph =
    member?.glyph ?? (pending ? MATCH_OPPONENT_PENDING_AVATAR : MATCH_EMPTY_SLOT_AVATAR);
  const glyphSize = Math.max(26, theme.typography.caption + 4);
  if (
    pending ||
    !drawUiBusinessGlyph(
      context,
      glyph,
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
      Math.min(38, avatar.width - 12),
    )
  ) {
    drawText(
      context,
      glyph,
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
      {
        size: glyphSize,
        color: pending ? disabled : primary,
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }
  const nameFontSize = Math.max(26, theme.typography.body - 2);
  const name =
    member?.name ?? (pending ? MATCH_OPPONENT_PENDING_NAME : MATCH_EMPTY_SLOT_NAME);
  drawText(
    context,
    name,
    slot.nameX,
    slot.nameCenterY,
    {
      size: nameFontSize,
      color: pending ? disabled : primary,
      weight: pending ? "normal" : "bold",
      align: "left",
      baseline: "middle",
      family: "serif",
    },
  );
}

function drawSquad(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  squad: MatchSquadLayout,
  options: {
    readonly heading: string;
    readonly stat: string;
    readonly statReady: boolean;
    readonly isOpponent: boolean;
    readonly pending: boolean;
    readonly members: readonly MatchLineupMember[];
    readonly unitPool?: readonly MatchLineupMember[] | null;
    readonly unitPending?: boolean;
  },
): void {
  const foe = options.isOpponent;
  const border = foe
    ? token(theme, "enemy/red")
    : token(theme, "line/strong");
  const cardVariant = options.pending
    ? "pending"
    : foe
      ? "ready"
      : "ally";
  const panelSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "dialog_9slice",
    squad.rect,
  );
  if (!panelSkinned) {
    fillRoundedRect(
      context,
      squad.rect.x,
      squad.rect.y,
      squad.rect.width,
      squad.rect.height,
      6,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      squad.rect.x,
      squad.rect.y,
      squad.rect.width,
      squad.rect.height,
      6,
      border,
      theme.stroke.l2,
    );
  }
  const cardSprite = getUiArtForContext(context)?.getSprite(
    "comp_match_card",
    cardVariant,
  );
  if (panelSkinned && cardSprite) {
    const cardX = cardSprite.rect[0];
    const cardY = cardSprite.rect[1];
    const cardW = cardSprite.rect[2];
    const cardH = cardSprite.rect[3];
    const headerHeight = 54;
    drawUiSprite(
      context,
      "comp_match_card",
      cardVariant,
      {
        x: squad.rect.x,
        y: squad.rect.y,
        width: squad.rect.width,
        height: headerHeight,
      },
      {
        source: {
          x: cardX,
          y: cardY,
          width: cardW,
          height: headerHeight,
        },
      },
    );
    const sourceSlotHeight = 80;
    const sourcePad = 8;
    const sourceGap = 14;
    const sourceSlotWidth = (cardW - sourcePad * 2 - sourceGap * 2) / 3;
    const sourceSlotY = cardH - sourceSlotHeight - 8;
    squad.slots.forEach((slot, index) => {
      drawUiSprite(
        context,
        "comp_match_card",
        cardVariant,
        slot.rect,
        {
          source: {
            x: cardX + sourcePad + index * (sourceSlotWidth + sourceGap),
            y: cardY + sourceSlotY,
            width: sourceSlotWidth,
            height: sourceSlotHeight,
          },
        },
      );
    });
  }
  drawText(context, options.heading, squad.headingX + 10, squad.headerCenterY, {
    size: squad.headerFontSize,
    color: foe ? token(theme, "enemy/red") : token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });
  drawText(context, options.stat, squad.statRightX, squad.headerCenterY, {
    size: squad.statFontSize,
    color: options.statReady
      ? token(theme, "sem/success")
      : token(theme, "text/secondary"),
    weight: options.statReady ? "bold" : "normal",
    align: "right",
    baseline: "middle",
  });
  drawText(
    context,
    MATCH_UNIT_POOL_LABEL,
    squad.unitLabelX,
    squad.unitLabelCenterY,
    {
      size: theme.typography.caption,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  if (options.unitPending) {
    drawText(
      context,
      MATCH_UNIT_POOL_PENDING,
      squad.unitTilesX,
      squad.unitLabelCenterY,
      {
        size: theme.typography.caption,
        color: token(theme, "text/disabled"),
        align: "left",
        baseline: "middle",
      },
    );
  } else {
    const unitPool = options.unitPool ?? [];
    const maxTiles = Math.max(
      1,
      Math.floor(
        (squad.unitTilesWidth + squad.unitTileGap) /
          (squad.unitTileSize + squad.unitTileGap),
      ),
    );
    for (
      let index = 0;
      index < unitPool.length && index < maxTiles;
      index += 1
    ) {
      const member = unitPool[index];
      const tileRect = rect(
        squad.unitTilesX +
          index * (squad.unitTileSize + squad.unitTileGap),
        squad.unitRowRect.y +
          (squad.unitRowRect.height - squad.unitTileSize) / 2,
        squad.unitTileSize,
        squad.unitTileSize,
      );
      fillRoundedRect(
        context,
        tileRect.x,
        tileRect.y,
        tileRect.width,
        tileRect.height,
        4,
        token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        tileRect.x,
        tileRect.y,
        tileRect.width,
        tileRect.height,
        4,
        token(theme, foe ? "enemy/red" : "action/primary"),
        theme.stroke.l1,
      );
      drawText(
        context,
        member.glyph,
        tileRect.x + tileRect.width / 2,
        tileRect.y + tileRect.height / 2,
        {
          size: Math.max(
            22,
            Math.min(theme.typography.caption, tileRect.height - 8),
          ),
          color: token(theme, foe ? "enemy/red" : "action/primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
          family: "serif",
        },
      );
    }
  }
  for (const slot of squad.slots) {
    if (options.pending) {
      drawSlot(context, theme, slot, null, true, panelSkinned);
    } else {
      drawSlot(
        context,
        theme,
        slot,
        options.members[slot.index] ?? null,
        false,
        panelSkinned,
      );
    }
  }
}

function drawMatchingMiddle(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  const middle = layout.middleRect;
  const decor = token(theme, "decor/gold");
  const line2 = token(theme, "line/strong");
  fillRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    line2,
    theme.stroke.l2,
  );

  const { x: cx, y: cy } = layout.ringCenter;
  const reduced = theme.preferences.reducedMotion;
  strokeArc(
    context,
    cx,
    cy,
    layout.ringRadius + 30,
    0,
    Math.PI * 2,
    decor,
    1,
    0.22,
  );
  strokeArc(
    context,
    cx,
    cy,
    layout.ringRadius + 14,
    0,
    Math.PI * 2,
    decor,
    2,
    0.42,
  );
  strokeArc(
    context,
    cx,
    cy,
    layout.ringRadius,
    0,
    Math.PI * 2,
    decor,
    3,
    1,
  );
  if (!reduced) {
    const angle =
      (((model.now ?? model.matchElapsedMs ?? 0) % 1400) / 1400) *
      Math.PI *
      2;
    strokeArc(
      context,
      cx,
      cy,
      layout.ringRadius,
      angle,
      angle + Math.PI * 0.55,
      token(theme, "action/primary"),
      4,
      0.9,
    );
  }
  fillCircle(
    context,
    cx,
    cy,
    layout.ringCoreRadius,
    token(theme, "bg/base"),
  );
  strokeArc(
    context,
    cx,
    cy,
    layout.ringCoreRadius,
    0,
    Math.PI * 2,
    line2,
    2,
    1,
  );
  drawText(context, MATCH_RING_CORE_LABEL, cx, cy, {
    size: Math.max(44, theme.typography.h3),
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
    family: "serif",
  });

  const textSize = Math.max(30, theme.typography.body + 2);
  const textY = cy + layout.ringRadius + 22 + textSize / 2;
  drawText(context, MATCH_MATCHING_TEXT, cx, textY, {
    size: textSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
  const hintSize = theme.typography.caption;
  const hintY = textY + textSize / 2 + 20 + hintSize / 2;
  drawText(context, MATCH_MATCHING_HINT, cx, hintY, {
    size: hintSize,
    color: token(theme, "text/secondary"),
    align: "center",
    baseline: "middle",
  });
}

function drawSuccessMiddle(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  const middle = layout.middleRect;
  fillRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );

  const cx = LOGICAL_WIDTH / 2;
  const titleSize = Math.max(44, theme.typography.h2 + 4);
  const facesGap = 24;
  const vsFontSize = Math.max(40, theme.typography.h2 - 2);
  const face = layout.faceSize;
  const sideLabelSize = theme.typography.caption;
  const blockHeight =
    titleSize + facesGap + face + 8 + sideLabelSize;
  const top = middle.y + Math.max(0, (middle.height - blockHeight) / 2);

  drawText(context, MATCH_SUCCESS_TITLE, cx, top + titleSize / 2, {
    size: titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
    family: "serif",
  });

  const vsRowTop = top + titleSize + facesGap;
  const faceGap = 24;
  const vsWidth = Math.max(80, estimateTextWidth(MATCH_VS_LABEL, vsFontSize) + 24);
  const totalWidth = face * 2 + faceGap * 2 + vsWidth;
  const startX = cx - totalWidth / 2;
  const allyFaceRect = rect(startX, vsRowTop, face, face);
  const opponentFaceRect = rect(
    startX + face + faceGap + vsWidth + faceGap,
    vsRowTop,
    face,
    face,
  );
  const drawFace = (
    faceRect: Rect,
    glyph: string,
    dashed: boolean,
    glyphSize: number,
  ): void => {
    fillRoundedRect(
      context,
      faceRect.x,
      faceRect.y,
      faceRect.width,
      faceRect.height,
      6,
      token(theme, "bg/raised2"),
    );
    if (dashed) {
      drawDashedRect(
        context,
        faceRect.x,
        faceRect.y,
        faceRect.width,
        faceRect.height,
        token(theme, "line/strong"),
        2,
        10,
        6,
      );
    } else {
      strokeRoundedRect(
        context,
        faceRect.x,
        faceRect.y,
        faceRect.width,
        faceRect.height,
        6,
        token(theme, "line/strong"),
        2,
      );
    }
    drawText(
      context,
      glyph,
      faceRect.x + faceRect.width / 2,
      faceRect.y + faceRect.height / 2,
      {
        size: glyphSize,
        color: dashed
          ? token(theme, "text/secondary")
          : token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  };
  drawFace(allyFaceRect, MATCH_ALLY_FACE, false, Math.max(34, theme.typography.h3));
  drawFace(
    opponentFaceRect,
    MATCH_OPPONENT_FACE,
    true,
    Math.max(34, theme.typography.h3),
  );
  drawText(
    context,
    MATCH_ALLY_LABEL,
    allyFaceRect.x + allyFaceRect.width / 2,
    allyFaceRect.y + face + 8 + sideLabelSize / 2,
    {
      size: sideLabelSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    MATCH_OPPONENT_LABEL,
    opponentFaceRect.x + opponentFaceRect.width / 2,
    opponentFaceRect.y + face + 8 + sideLabelSize / 2,
    {
      size: sideLabelSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    MATCH_VS_LABEL,
    cx,
    vsRowTop + face / 2,
    {
      size: vsFontSize,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  void model;
}

function drawFailedMiddle(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  const middle = layout.middleRect;
  fillRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    middle.x,
    middle.y,
    middle.width,
    middle.height,
    6,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );

  const reasonRect = layout.failReasonRect;
  fillRoundedRect(
    context,
    reasonRect.x,
    reasonRect.y,
    reasonRect.width,
    reasonRect.height,
    4,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    reasonRect.x,
    reasonRect.y,
    reasonRect.width,
    reasonRect.height,
    4,
    token(theme, "sem/danger"),
    theme.stroke.l2,
  );
  fillRoundedRect(
    context,
    reasonRect.x,
    reasonRect.y,
    8,
    reasonRect.height,
    0,
    token(theme, "sem/danger"),
  );
  const reason = model.failureReason ?? MATCH_FAILED_REASON;
  drawUiIcon(
    context,
    "ico_state_reasons",
    "reason_fail",
    reasonRect.x + reasonRect.width - 30,
    reasonRect.y + 30,
    30,
  );
  const fontSize = theme.typography.body;
  const lineHeight = Math.round(fontSize * theme.lineHeight);
  const lines = wrapTextLines(reason, fontSize, reasonRect.width - 48, 3);
  const textTop =
    reasonRect.y +
    Math.max(12, (reasonRect.height - lines.length * lineHeight) / 2);
  for (let index = 0; index < lines.length; index += 1) {
    drawText(
      context,
      lines[index],
      reasonRect.x + 26,
      textTop + index * lineHeight + lineHeight / 2,
      {
        size: fontSize,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "middle",
      },
    );
  }
  drawButton(context, theme, {
    id: "match-retry",
    rect: layout.failRetryRect,
    label: MATCH_RETRY_LABEL,
    variant: "primary",
  });
  drawButton(context, theme, {
    id: "match-return",
    rect: layout.failReturnRect,
    label: MATCH_RETURN_LABEL,
    variant: "secondary",
  });
}

function drawCountdownBadge(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  label: string,
  progress?: number,
): void {
  const color = token(theme, "text/on-primary");
  const labelSize = theme.typography.body;
  const labelWidth = estimateTextWidth(MATCH_ENTER_BATTLE_LABEL, labelSize);
  const buttonCenterX = layout.actionRect.x + layout.actionRect.width / 2;
  const desiredX = buttonCenterX + labelWidth / 2 + 14 + layout.countdownSize / 2;
  const maxX =
    layout.actionRect.x +
    layout.actionRect.width -
    16 -
    layout.countdownSize / 2;
  const cx = Math.min(desiredX, maxX);
  const cy = layout.actionRect.y + layout.actionRect.height / 2;
  const radius = layout.countdownSize / 2;
  const ringSkinned = drawUiSprite(
    context,
    "timer_ring",
    "ring_normal",
    { x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2 },
  );
  if (!ringSkinned) {
    strokeArc(context, cx, cy, radius, 0, Math.PI * 2, color, 3, 0.55);
  }
  const normalized =
    typeof progress === "number" && Number.isFinite(progress)
      ? Math.max(0, Math.min(1, progress))
      : 1;
  if (normalized > 0) {
    strokeArc(
      context,
      cx,
      cy,
      radius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * normalized,
      color,
      3,
      1,
    );
  }
  drawText(context, label, cx, cy, {
    size: theme.typography.caption,
    color,
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
}

function drawMatchTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
): void {
  // Top bar: back / title / capsule reserve; R16 removes the settings icon.
  drawButton(context, theme, {
    id: "match-back",
    rect: layout.backHitRect,
    label: "‹",
    variant: "icon",
  });
  drawText(
    context,
    layout.titleText,
    layout.titleX,
    layout.titleCenterY,
    {
      size: layout.titleFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(0, layout.topbarDividerY, LOGICAL_WIDTH, 1);
  context.restore();
}

function drawMatchingSquadsAndAction(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  const playerMembers = normalizeLineupMembers(model.playerGenerals);
  drawSquad(context, theme, layout.opponent, {
    heading: MATCH_OPPONENT_HEADING,
    stat: MATCH_OPPONENT_PENDING_STAT,
    statReady: false,
    isOpponent: true,
    pending: true,
    members: [],
    unitPool: [],
    unitPending: true,
  });
  drawMatchingMiddle(context, theme, layout, model);
  drawSquad(context, theme, layout.player, {
    heading: MATCH_PLAYER_HEADING,
    stat: MATCH_PLAYER_MATCHING_STAT,
    statReady: false,
    isOpponent: false,
    pending: false,
    members: playerMembers,
    unitPool: normalizeLineupMembers(model.playerUnitPool ?? []),
    unitPending: false,
  });
  drawButton(context, theme, {
    id: "match-cancel",
    rect: layout.actionRect,
    label: MATCH_CANCEL_LABEL,
    variant: "secondary",
  });
}

function drawMatchingContent(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  drawMatchTopBar(context, theme, layout);
  drawMatchingSquadsAndAction(context, theme, layout, model);
}

function drawSuccessContent(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  drawMatchTopBar(context, theme, layout);
  const opponentMembers = model.aiGenerals
    ? normalizeLineupMembers(model.aiGenerals)
    : [];
  drawSquad(context, theme, layout.opponent, {
    heading: MATCH_OPPONENT_HEADING,
    stat: MATCH_SUCCESS_TITLE,
    statReady: false,
    isOpponent: true,
    pending: false,
    members: opponentMembers,
    unitPool: normalizeLineupMembers(model.aiUnitPool ?? []),
    unitPending: false,
  });
  drawSuccessMiddle(context, theme, layout, model);
  drawSquad(context, theme, layout.player, {
    heading: MATCH_PLAYER_HEADING,
    stat: MATCH_PLAYER_MATCHING_STAT,
    statReady: false,
    isOpponent: false,
    pending: false,
    members: normalizeLineupMembers(model.playerGenerals),
    unitPool: normalizeLineupMembers(model.playerUnitPool ?? []),
    unitPending: false,
  });
  drawButton(context, theme, {
    id: "match-enter-battle",
    rect: layout.actionRect,
    label: MATCH_ENTER_BATTLE_LABEL,
    variant: "primary",
  });
  strokeRoundedRect(
    context,
    layout.actionRect.x - 5,
    layout.actionRect.y - 5,
    layout.actionRect.width + 10,
    layout.actionRect.height + 10,
    8,
    token(theme, "decor/gold"),
    3,
  );
  drawCountdownBadge(
    context,
    theme,
    layout,
    model.autoEnterLabel,
    model.autoEnterProgress,
  );
}

export function drawMatch(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchLayout,
  model: MatchViewModel,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  if (model.phase === "success") {
    const playerMembers = normalizeLineupMembers(model.playerGenerals);
    const aiMembers = model.aiGenerals
      ? normalizeLineupMembers(model.aiGenerals)
      : [];
    const introLayout = computeMatchIntroLayout(
      theme,
      {
        topStart: layout.safeTop,
        bottomSafe: layout.safeBottom,
        logicalHeight: layout.logicalHeight,
      },
      model.introPrepScene ?? null,
    );
    const reducedMotion = theme.preferences.reducedMotion;
    const elapsedMs = Math.max(0, model.introElapsedMs ?? 0);
    const timeline = resolveMatchIntroTimeline(
      introLayout,
      elapsedMs,
      reducedMotion,
      { skipProgress: model.introSkipProgress },
    );
    const reveal = timeline.revealProgress;
    if (reveal < 1) {
      drawSuccessContent(context, theme, layout, model);
    }
    if (reveal <= 0) {
      return;
    }
    drawMatchIntro(
      context,
      theme,
      introLayout,
      { player: playerMembers, ai: aiMembers },
      timeline,
      reveal,
    );
    return;
  }

  drawMatchTopBar(context, theme, layout);

  if (model.phase === "matching") {
    drawMatchingSquadsAndAction(context, theme, layout, model);
    return;
  }

  const playerMembers = normalizeLineupMembers(model.playerGenerals);
  drawSquad(context, theme, layout.opponent, {
    heading: MATCH_OPPONENT_HEADING,
    stat: MATCH_OPPONENT_PENDING_STAT,
    statReady: false,
    isOpponent: true,
    pending: true,
    members: [],
    unitPool: [],
    unitPending: true,
  });
  drawFailedMiddle(context, theme, layout, model);
  drawSquad(context, theme, layout.player, {
    heading: MATCH_PLAYER_HEADING,
    stat: MATCH_PLAYER_MATCHING_STAT,
    statReady: false,
    isOpponent: false,
    pending: false,
    members: playerMembers,
    unitPool: normalizeLineupMembers(model.playerUnitPool ?? []),
    unitPending: false,
  });
}

export function hitTestMatch(
  layout: MatchLayout,
  phase: MatchmakingPhase,
  x: number,
  y: number,
): MatchHitTarget | null {
  if (inside(layout.backHitRect, x, y)) {
    return Object.freeze({ kind: "back" as const });
  }
  if (phase === "matching") {
    if (inside(layout.actionRect, x, y)) {
      return Object.freeze({ kind: "cancel" as const });
    }
    return null;
  }
  if (phase === "success") {
    return inside(layout.actionRect, x, y)
      ? Object.freeze({ kind: "enter-battle" as const })
      : null;
  }
  if (phase === "failed") {
    if (
      hitTestButton(
        {
          rect: layout.failRetryRect,
          label: MATCH_RETRY_LABEL,
          variant: "primary",
        },
        x,
        y,
      )
    ) {
      return Object.freeze({ kind: "retry" as const });
    }
    if (
      hitTestButton(
        {
          rect: layout.failReturnRect,
          label: MATCH_RETURN_LABEL,
          variant: "secondary",
        },
        x,
        y,
      )
    ) {
      return Object.freeze({ kind: "return-home" as const });
    }
    return null;
  }
  return null;
}

export function createMatchPage(options: MatchPageOptions = {}): MatchPage {
  const now = options.now ?? Date.now;
  const app = options.app ?? null;
  const theme = options.theme ?? createTheme(options.preferences);
  const matchDelayMs = normalizeMatchDelayMs(options.matchDelayMs);
  const reducedMotion = theme.preferences.reducedMotion;
  const successScreenMs = reducedMotion
    ? MATCH_SUCCESS_SCREEN_REDUCED_MS
    : MATCH_SUCCESS_SCREEN_MS;
  const successDurationMs = reducedMotion
    ? MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS
    : MATCH_SUCCESS_AUTO_ENTER_MS;
  const aiSeed = resolveAiSeed(options.aiSeed);
  const introPrepScene = options.introPrepScene ?? null;
  const maxOpponentGenerals = Math.max(
    1,
    Math.floor(options.maxOpponentGenerals ?? MATCH_SLOT_COUNT),
  );
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;

  const playerGenerals: readonly MatchLineupMember[] = options.playerGenerals
    ? normalizeLineupMembers(options.playerGenerals)
    : resolveLineupMembers(options.tables, options.playerGeneralIds ?? []);
  const playerGeneralIds = Object.freeze(
    playerGenerals.map((member) => member.id),
  );
  const playerUnitPool = resolveUnitPoolMembers(
    options.tables,
    options.playerUnitPoolIds,
    6,
  );

  let entered = false;
  let startedAt: number | null = null;
  let readyAt: number | null = null;
  let autoEnterDeadline: number | null = null;
  let lastNow = now();
  let phase: MatchmakingPhase = "matching";
  let aiGenerals: readonly MatchLineupMember[] | null = null;
  let aiUnitPool: readonly MatchLineupMember[] | null = null;
  let failureReason: string | null = null;
  let attempt = 0;
  let cancelConfirmOpen = false;
  let confirmPausedAt: number | null = null;
  let canceled = false;
  let enterEmitted = false;
  let lastEnterSource: "tap" | "auto" | null = null;
  let lastAction: string | null = null;
  let sealSoundPlayed = false;
  let resumedWhileMatching = false;
  let fastForwardPending = false;
  let skipStartedAt: number | null = null;
  let skipBaseElapsedMs = 0;
  let pausedAt: number | null = null;
  const seenStateIds: MatchStateId[] = [];
  const phaseEvents: MatchPhaseEvent[] = [];
  const enterBattleEvents: MatchEnterBattleEvent[] = [];
  const cancelEvents: MatchCancelEvent[] = [];
  const retryEvents: MatchRetryEvent[] = [];

  const currentStateId = (): MatchStateId =>
    resolveMatchmakingStateId({
      phase,
      cancelConfirmOpen,
      canceled,
      failureReason,
    });

  const recordState = (): MatchStateId => {
    const stateId = currentStateId();
    if (seenStateIds[seenStateIds.length - 1] !== stateId) {
      seenStateIds.push(stateId);
    }
    return stateId;
  };

  const computeLayout = (): MatchLayout =>
    computeMatchLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });

  const buildViewModel = (): MatchViewModel => {
    const remaining =
      autoEnterDeadline === null
        ? 0
        : Math.max(0, autoEnterDeadline - lastNow);
    const successElapsedMs =
      phase === "success" && readyAt !== null
        ? Math.max(0, lastNow - readyAt)
        : 0;
    const totalMs = reducedMotion
      ? MATCH_INTRO_REDUCED_TOTAL_MS
      : MATCH_INTRO_TOTAL_MS;
    const computedIntroElapsedMs = Math.max(
      0,
      Math.min(totalMs, successElapsedMs - successScreenMs),
    );
    const skipOutMs = reducedMotion
      ? MATCH_INTRO_SKIP_OUT_REDUCED_MS
      : MATCH_INTRO_SKIP_OUT_MS;
    const introSkipProgress =
      skipStartedAt === null
        ? undefined
        : Math.max(0, Math.min(1, (lastNow - skipStartedAt) / skipOutMs));
    const introElapsedMs =
      skipStartedAt === null
        ? computedIntroElapsedMs
        : Math.min(totalMs, skipBaseElapsedMs);
    const introProgress =
      phase === "success" && readyAt !== null
        ? Math.max(
            0,
            Math.min(1, introElapsedMs / (successDurationMs - successScreenMs)),
          )
        : 0;
    const introRevealProgress =
      phase === "success" && readyAt !== null
        ? reducedMotion
          ? Math.max(0, Math.min(1, introElapsedMs / 120))
          : Math.max(0, Math.min(1, introElapsedMs / 200))
        : 0;
    const autoEnterSeconds =
      autoEnterDeadline === null
        ? 0
        : Math.max(0, Math.ceil(remaining / 1000));
    const seconds = autoEnterDeadline === null ? MATCH_AUTO_ENTER_SECONDS : autoEnterSeconds;
    return {
      phase,
      cancelConfirmOpen,
      opponentReady: phase === "success",
      playerGenerals,
      playerUnitPool,
      aiGenerals,
      aiUnitPool,
      failureReason,
      autoEnterLabel: `${seconds}s`,
      autoEnterSeconds: seconds,
      autoEnterProgress: Math.max(
        0,
        Math.min(1, remaining / successDurationMs),
      ),
      matchIntroProgress: introProgress,
      introRevealProgress,
      introElapsedMs,
      introSkipProgress,
      introPrepScene,
      now: lastNow,
      matchElapsedMs:
        startedAt === null ? 0 : Math.max(0, lastNow - startedAt),
    };
  };

  const emitPhase = (at: number): void => {
    const stateId =
      phase === "success"
        ? MATCH_STATE_IDS.success
        : phase === "failed"
          ? MATCH_STATE_IDS.failed
          : MATCH_STATE_IDS.matching;
    const event: MatchPhaseEvent = Object.freeze({
      pageId: MATCH_PAGE_ID,
      screenId: MATCH_SCREEN_ID,
      stateId,
      frameId: resolveMatchFrameId(phase),
      phase,
      attempt,
      at,
    });
    phaseEvents.push(event);
    recordState();
    options.onPhaseChange?.(event);
  };

  const runAiLineupGenerator = (): MatchAiLineupResult => {
    const context = Object.freeze({
      attempt,
      seed: aiSeed,
      tables: options.tables ?? null,
      maxSelected: maxOpponentGenerals,
      playerGeneralIds,
      ...(options.playerMatchesPlayed !== undefined
        ? { playerMatchesPlayed: options.playerMatchesPlayed }
        : {}),
    });
    try {
      const raw = options.aiLineupGenerator
        ? options.aiLineupGenerator(context)
        : generateDefaultAiLineup(context);
      return normalizeAiLineupResult(raw);
    } catch {
      return Object.freeze({
        ok: false as const,
        reason: MATCH_FAILED_REASON,
      });
    }
  };

  const beginAttempt = (nowMs: number): void => {
    attempt += 1;
    phase = "matching";
    aiGenerals = null;
    aiUnitPool = null;
    failureReason = null;
    canceled = false;
    enterEmitted = false;
    lastEnterSource = null;
    sealSoundPlayed = false;
    resumedWhileMatching = false;
    fastForwardPending = false;
    skipStartedAt = null;
    skipBaseElapsedMs = 0;
    pausedAt = null;
    cancelConfirmOpen = false;
    confirmPausedAt = null;
    startedAt = nowMs;
    readyAt = null;
    autoEnterDeadline = null;
    lastNow = nowMs;
    lastAction = "match-start";
    emitPhase(nowMs);
  };

  const emitEnterBattle = (source: "tap" | "auto", at: number): void => {
    if (enterEmitted || canceled || phase !== "success") return;
    enterEmitted = true;
    lastEnterSource = source;
    lastAction = source === "tap" ? "enter-battle-tap" : "enter-battle-auto";
    const ready = aiGenerals ?? [];
    const event: MatchEnterBattleEvent = Object.freeze({
      pageId: MATCH_PAGE_ID,
      screenId: MATCH_SCREEN_ID,
      stateId: MATCH_STATE_IDS.success,
      frameId: MATCH_FRAME_IDS.success,
      mode: "ai" as const,
      source,
      auto: source === "auto",
      at,
      attempt,
      playerGenerals,
      aiGenerals: ready,
      playerGeneralIds,
      aiGeneralIds: Object.freeze(ready.map((member) => member.id)),
    });
    enterBattleEvents.push(event);
    options.onEnterBattle?.(event);
  };

  const resumeThresholdMs = (): number =>
    successScreenMs +
    (reducedMotion
      ? MATCH_INTRO_RESUME_FAST_FORWARD_REDUCED_MS
      : MATCH_INTRO_RESUME_FAST_FORWARD_MS);

  const resetIntroFrom = (at: number): void => {
    readyAt = at;
    autoEnterDeadline = at + successDurationMs;
    fastForwardPending = false;
    skipStartedAt = null;
    skipBaseElapsedMs = 0;
    lastNow = at;
  };

  const applyResumeRuleAtSuccess = (nowMs: number): void => {
    if (readyAt === null) {
      return;
    }
    const actualElapsed = Math.max(0, nowMs - readyAt);
    if (actualElapsed >= resumeThresholdMs()) {
      fastForwardPending = true;
      skipStartedAt = null;
      autoEnterDeadline = nowMs;
    } else {
      resetIntroFrom(nowMs);
    }
  };

  const tick = (nowMs: number): void => {
    if (!entered) {
      entered = true;
      beginAttempt(nowMs);
      return;
    }
    if (canceled) {
      lastNow = nowMs;
      return;
    }
    if (cancelConfirmOpen) {
      if (confirmPausedAt !== null) lastNow = confirmPausedAt;
      return;
    }
    lastNow = nowMs;
    if (phase === "matching" && startedAt !== null) {
      if (nowMs - startedAt >= matchDelayMs) {
        const result = runAiLineupGenerator();
        if (result.ok) {
          phase = "success";
          aiGenerals = result.members;
          aiUnitPool = resolveFormationUnitPoolMembers(
            options.tables,
            result.members.map((member) => member.id),
          );
          failureReason = null;
          readyAt = startedAt + matchDelayMs;
          autoEnterDeadline = readyAt + successDurationMs;
          if (resumedWhileMatching) {
            applyResumeRuleAtSuccess(nowMs);
            resumedWhileMatching = false;
          }
          lastAction = "match-ready";
          emitPhase(nowMs);
        } else {
          phase = "failed";
          aiGenerals = null;
          aiUnitPool = null;
          failureReason = result.reason;
          readyAt = null;
          autoEnterDeadline = null;
          lastAction = "match-failed";
          emitPhase(nowMs);
        }
      }
    }
    if (
      fastForwardPending &&
      phase === "success" &&
      !enterEmitted &&
      autoEnterDeadline !== null &&
      nowMs >= autoEnterDeadline
    ) {
      fastForwardPending = false;
      skipStartedAt = null;
      emitEnterBattle("auto", nowMs);
      return;
    }
    if (
      phase === "success" &&
      skipStartedAt !== null &&
      !enterEmitted
    ) {
      const skipMs = reducedMotion
        ? MATCH_INTRO_SKIP_OUT_REDUCED_MS
        : MATCH_INTRO_SKIP_OUT_MS;
      if (nowMs - skipStartedAt >= skipMs) {
        skipStartedAt = null;
        emitEnterBattle("tap", nowMs);
      }
      return;
    }
    if (
      phase === "success" &&
      readyAt !== null &&
      !enterEmitted &&
      !sealSoundPlayed &&
      skipStartedAt === null
    ) {
      const sealMs = reducedMotion
        ? MATCH_INTRO_REDUCED_SEAL_SFX_MS
        : MATCH_INTRO_SEAL_SFX_MS;
      if (nowMs - readyAt - successScreenMs >= sealMs) {
        sealSoundPlayed = true;
        options.onIntroSeal?.();
      }
    }
    if (
      phase === "success" &&
      !enterEmitted &&
      skipStartedAt === null &&
      autoEnterDeadline !== null &&
      nowMs >= autoEnterDeadline
    ) {
      emitEnterBattle("auto", nowMs);
    }
  };

  const cancelMatch = (
    reason: MatchCancelReason,
    confirmReason: ConfirmCancelReason | "confirm" | null,
  ): void => {
    if (canceled) return;
    canceled = true;
    cancelConfirmOpen = false;
    confirmPausedAt = null;
    lastAction = "cancel-match";
    recordState();
    const event: MatchCancelEvent = Object.freeze({
      pageId: MATCH_PAGE_ID,
      screenId: MATCH_SCREEN_ID,
      stateId: MATCH_STATE_IDS.canceled,
      reason,
      confirmReason,
      at: now(),
      attempt,
      resourcesConsumed: false as const,
      lossRecorded: false as const,
    });
    cancelEvents.push(event);
    options.onCancelMatch?.(event);
    if (app && app.getState().currentPageId === MATCH_PAGE_ID) {
      app.popPage();
    }
  };

  const resolveCancelConfirm = (
    confirmed: boolean,
    reason: ConfirmCancelReason | "confirm" | null = null,
  ): void => {
    if (!cancelConfirmOpen) return;
    const current = now();
    if (!confirmed) {
      if (confirmPausedAt !== null) {
        const pausedFor = Math.max(0, current - confirmPausedAt);
        if (startedAt !== null) startedAt += pausedFor;
        if (readyAt !== null) readyAt += pausedFor;
        if (autoEnterDeadline !== null) autoEnterDeadline += pausedFor;
      }
      cancelConfirmOpen = false;
      confirmPausedAt = null;
      lastNow = current;
      lastAction = "cancel-dismissed";
      recordState();
      return;
    }
    cancelMatch("confirmed", reason);
  };

  const requestCancel = (): void => {
    if (canceled) return;
    if (phase === "failed") {
      cancelMatch("failed-return", null);
      return;
    }
    if (cancelConfirmOpen) return;
    cancelConfirmOpen = true;
    confirmPausedAt = now();
    lastAction = "request-cancel";
    recordState();
    if (app) {
      openConfirmScene(app, theme, "cancel-match", {
        onResolve(event: ConfirmResolveEvent) {
          resolveCancelConfirm(event.kind === "confirm", event.reason);
        },
      });
    }
  };

  const retry = (): void => {
    if (canceled || phase !== "failed" || cancelConfirmOpen) return;
    const nowMs = now();
    lastNow = nowMs;
    beginAttempt(nowMs);
    lastAction = "retry";
    const event: MatchRetryEvent = Object.freeze({
      pageId: MATCH_PAGE_ID,
      screenId: MATCH_SCREEN_ID,
      stateId: MATCH_STATE_IDS.matching,
      frameId: MATCH_FRAME_IDS.matching,
      attempt,
      at: nowMs,
    });
    retryEvents.push(event);
    options.onRetry?.(event);
  };

  const page: MatchPage = {
    id: MATCH_PAGE_ID,
    screenId: MATCH_SCREEN_ID,
    onEnter() {
      if (!entered) {
        entered = true;
        beginAttempt(now());
      }
    },
    onPause() {
      pausedAt = now();
    },
    onResume() {
      if (entered && !enterEmitted && !canceled) {
        const nowMs = now();
        lastNow = nowMs;
        if (phase === "success" && readyAt !== null) {
          applyResumeRuleAtSuccess(nowMs);
        } else if (phase === "matching") {
          resumedWhileMatching = true;
        }
      }
      pausedAt = null;
    },
    update(_deltaMs: number, at: number) {
      tick(at);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeLayout();
      drawMatch(frame.context, theme, layout, buildViewModel());
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") return false;
      tick(now());
      if (cancelConfirmOpen || canceled) return true;
      const layout = computeLayout();
      if (phase === "success" && !enterEmitted) {
        const tappedAt = now();
        const successElapsed =
          readyAt === null ? 0 : Math.max(0, tappedAt - readyAt);
        if (successElapsed < successScreenMs) {
          if (hitTestMatch(layout, "success", input.x, input.y)) {
            emitEnterBattle("tap", tappedAt);
          }
          return true;
        }
        if (skipStartedAt === null) {
          skipStartedAt = tappedAt;
          skipBaseElapsedMs = Math.max(
            0,
            Math.min(
              reducedMotion
                ? MATCH_INTRO_REDUCED_TOTAL_MS
                : MATCH_INTRO_TOTAL_MS,
              successElapsed - successScreenMs,
            ),
          );
          lastNow = tappedAt;
          lastAction = "skip-intro";
        }
        return true;
      }
      const hit = hitTestMatch(layout, phase, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "back") {
        requestCancel();
        return true;
      }
      if (hit.kind === "cancel") {
        requestCancel();
        return true;
      }
      if (hit.kind === "retry") {
        retry();
        return true;
      }
      if (hit.kind === "return-home") {
        cancelMatch("failed-return", null);
        return true;
      }
      return false;
    },
    handleBack() {
      tick(now());
      if (canceled) return true;
      if (cancelConfirmOpen) {
        resolveCancelConfirm(false, "back");
        return true;
      }
      if (phase === "failed") {
        cancelMatch("failed-return", null);
        return true;
      }
      if (phase === "success") {
        return true;
      }
      requestCancel();
      return true;
    },
    getState(): MatchPageState {
      const stateId = recordState();
      const layout = computeLayout();
      const view = buildViewModel();
      const remaining =
        autoEnterDeadline === null
          ? 0
          : Math.max(0, autoEnterDeadline - lastNow);
      const matchRemainingMs =
        startedAt === null || phase !== "matching"
          ? 0
          : Math.max(0, startedAt + matchDelayMs - lastNow);
      const ready = aiGenerals ?? [];
      return Object.freeze({
        pageId: MATCH_PAGE_ID,
        screenId: MATCH_SCREEN_ID,
        stateId,
        frameId: resolveMatchFrameId(phase),
        phase,
        opponentReady: phase === "success",
        playerGenerals,
        playerUnitPool,
        aiGenerals,
        aiUnitPool,
        playerGeneralIds,
        aiGeneralIds: Object.freeze(ready.map((member) => member.id)),
        failureReason,
        attempt,
        matchDelayMs,
        autoEnterMs: successDurationMs,
        matchRemainingMs,
        autoEnterRemainingMs: remaining,
        autoEnterSeconds: view.autoEnterSeconds,
        autoEnterLabel: view.autoEnterLabel,
        introElapsedMs: view.introElapsedMs ?? 0,
        cancelConfirmOpen,
        canceled,
        enterEmitted,
        lastEnterSource,
        lastAction,
        entered,
        seenStateIds: Object.freeze([...seenStateIds]),
        phaseEvents: Object.freeze([...phaseEvents]),
        enterBattleEvents: Object.freeze([...enterBattleEvents]),
        cancelEvents: Object.freeze([...cancelEvents]),
        retryEvents: Object.freeze([...retryEvents]),
        safeArea,
        layout,
      });
    },
    requestCancel,
    resolveCancelConfirm,
    retry,
  };

  recordState();
  return page;
}

export interface OpenMatchPageOptions extends MatchPageOptions {
  readonly app?: AppShell | null;
}

export function openMatchPage(
  app: AppShell,
  options: OpenMatchPageOptions = {},
): MatchPage {
  const page = createMatchPage({ ...options, app });
  app.pushPage(page);
  return page;
}

export { MATCH_PAGE_ID, MATCH_SCREEN_ID, MATCH_STATE_IDS, MATCH_FRAME_IDS };
