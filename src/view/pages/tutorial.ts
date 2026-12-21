import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { Rect } from "../ui/nine-slice.ts";
import {
  createTutorial,
  TUTORIAL_COMPLETED_HINT,
  TUTORIAL_COMPLETED_TITLE,
  TUTORIAL_FARM_SLOTS,
  TUTORIAL_LOCK_LABEL,
  TUTORIAL_PAGE_ID,
  TUTORIAL_PAUSE_LABEL,
  TUTORIAL_REPLAY_PAUSE_LABEL,
  TUTORIAL_REPLAY_SKIP_CONFIRM,
  TUTORIAL_REPLAY_SKIP_CONTINUE,
  TUTORIAL_REPLAY_SKIP_HINT,
  TUTORIAL_REPLAY_SKIP_TITLE,
  TUTORIAL_SCREEN_ID,
  TUTORIAL_SKIP_LABEL,
  type TutorialCardView,
  type TutorialController,
  type TutorialEvent,
  type TutorialMode,
  type TutorialNotice,
  type TutorialSnapshot,
  type TutorialFarmSlotView,
  type TutorialTableRows,
  type TutorialTokenView,
} from "../../core/tutorial/index.ts";
import { zhexiaMap } from "../../core/map/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton } from "../ui/button.ts";
import type { ButtonSpec } from "../ui/button.ts";
import {
  GENERAL_HP_BAR_SCALE,
  computeTokenHpBarAbove,
  drawDashedRect,
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import {
  computeSafeAreaInsets,
  getCapsuleAwareContentRight,
} from "../ui/safe-area.ts";
import type {
  LogicalCapsuleRect,
  SafeAreaInsets,
} from "../ui/safe-area.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import { hexCellCenterInStage } from "./prep.ts";

export const TUTORIAL_TOPBAR_HEIGHT = 88;
export const TUTORIAL_FIELD_X = 12;
export const TUTORIAL_FIELD_WIDTH = 726;
export const TUTORIAL_FARM_ROW_HEIGHT = 100;
export const TUTORIAL_OPS_HEIGHT_CARDS = 308;
export const TUTORIAL_OPS_HEIGHT_BATTLE = 220;
export const TUTORIAL_STAGE_WIDTH = 720;
export const TUTORIAL_STAGE_HEIGHT = 960;
export const TUTORIAL_CARD_WIDTH = 106;
export const TUTORIAL_CARD_HEIGHT = 106;
export const TUTORIAL_CARD_GAP = 8;
export const TUTORIAL_PAGE_SIZE = 6;
export const TUTORIAL_ACTION_HEIGHT = 88;
export const TUTORIAL_RECRUIT_LABEL = "征兵";
export const TUTORIAL_RECRUIT_COST_HINT = "4金币";
export const TUTORIAL_NOTICE_HEIGHT = 48;
export const TUTORIAL_COMPLETED_RETURN_LABEL = "返回主界面";
export const TUTORIAL_STATS_LABELS = Object.freeze([
  "普通碎片 0 · 首胜未消耗",
  "不计普通战绩 · 不消耗局外资源",
]);
export const TUTORIAL_PAUSED_EVENT_LABEL = TUTORIAL_PAUSE_LABEL;
export const TUTORIAL_TAP_HINT_LABEL = "点这里";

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

export interface TutorialLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface TutorialLayout {
  readonly screenId: typeof TUTORIAL_SCREEN_ID;
  readonly stateId: TutorialSnapshot["stateId"];
  readonly mode: TutorialMode;
  readonly step: number;
  readonly completedOverlay: boolean;
  readonly skipPromptOpen: boolean;
  readonly allowSkip: boolean;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly topBarRect: Rect;
  readonly chipRect: Rect;
  readonly chipText: string;
  readonly chipFontSize: number;
  readonly resourceX: number;
  readonly resourceY: number;
  readonly resourceFontSize: number;
  readonly resourceText: string;
  readonly actionButtonRect: Rect;
  readonly actionHitRect: Rect;
  readonly actionLabel: string;
  readonly pauseButtonRect: Rect | null;
  readonly pauseHitRect: Rect | null;
  readonly pauseLabel: string;
  readonly fieldRect: Rect;
  readonly stageRect: Rect;
  readonly stageScale: number;
  readonly enemyWallBandRect: Rect;
  readonly allyWallBandRect: Rect;
  readonly bannerRect: Rect;
  readonly bannerLines: readonly string[];
  readonly bannerFontSize: number;
  readonly bannerLineHeight: number;
  readonly formationBadgeRect: Rect | null;
  readonly farmRect: Rect;
  readonly farmSlotRects: readonly Rect[];
  readonly farmSlotHitRects: readonly Rect[];
  readonly noticeRect: Rect | null;
  readonly opsRect: Rect;
  readonly opsHeight: number;
  readonly titleRect: Rect;
  readonly cardRects: readonly Rect[];
  readonly recruitButtonRect: Rect;
  readonly lockButtonRect: Rect;
  readonly panelRect: Rect;
  readonly completedDialogRect: Rect;
  readonly completedReturnRect: Rect;
  readonly skipDialogRect: Rect;
  readonly skipContinueRect: Rect;
  readonly skipConfirmRect: Rect;
}

export type TutorialHitTarget =
  | { readonly type: "action" }
  | { readonly type: "pause" }
  | { readonly type: "card"; readonly slotIndex: number }
  | { readonly type: "recruit" }
  | { readonly type: "lock" }
  | { readonly type: "farm"; readonly slotIndex: number }
  | { readonly type: "completed-return" }
  | { readonly type: "skip-continue" }
  | { readonly type: "skip-confirm" };

function rect(x: number, y: number, width: number, height: number): Rect {
  return Object.freeze({ x, y, width, height });
}

function inside(target: Rect, x: number, y: number): boolean {
  return (
    x >= target.x &&
    x <= target.x + target.width &&
    y >= target.y &&
    y <= target.y + target.height
  );
}

function fitFontSize(
  text: string,
  baseSize: number,
  maxWidth: number,
  minSize: number,
): number {
  let size = baseSize;
  while (size > minSize && estimateTextWidth(text, size) > maxWidth) {
    size -= 1;
  }
  return Math.max(minSize, size);
}

export function computeTutorialLayout(
  theme: UiTheme,
  snapshot: TutorialSnapshot,
  options: TutorialLayoutOptions = {},
): TutorialLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const largeText = theme.preferences.largeText;
  const topBarRect = rect(0, safeTop, LOGICAL_WIDTH, TUTORIAL_TOPBAR_HEIGHT);
  const contentRight = getCapsuleAwareContentRight(
    options.capsule,
    safeTop,
    safeTop + TUTORIAL_TOPBAR_HEIGHT,
    theme.touch.capsuleAvoid,
  );
  const actionLabel = snapshot.forced
    ? TUTORIAL_PAUSE_LABEL
    : TUTORIAL_SKIP_LABEL;
  const actionFontSize = largeText ? 24 : 22;
  const actionWidth = Math.max(
    112,
    Math.ceil(estimateTextWidth(actionLabel, actionFontSize)) + 28,
  );
  const actionButtonRect = rect(
    contentRight - actionWidth,
    safeTop + (TUTORIAL_TOPBAR_HEIGHT - 64) / 2,
    actionWidth,
    64,
  );
  const actionHitWidth = Math.max(88, actionWidth);
  const actionHitRect = rect(
    contentRight - actionHitWidth,
    safeTop,
    actionHitWidth,
    TUTORIAL_TOPBAR_HEIGHT,
  );

  const replayMode = !snapshot.forced;
  const pauseLabel = TUTORIAL_REPLAY_PAUSE_LABEL;
  let pauseButtonRect: Rect | null = null;
  let pauseHitRect: Rect | null = null;
  if (replayMode) {
    const pauseWidth = Math.max(
      88,
      Math.ceil(estimateTextWidth(pauseLabel, actionFontSize)) + 24,
    );
    pauseButtonRect = rect(
      actionButtonRect.x - 8 - pauseWidth,
      actionButtonRect.y,
      pauseWidth,
      64,
    );
    pauseHitRect = rect(
      pauseButtonRect.x,
      safeTop,
      Math.max(88, pauseWidth),
      TUTORIAL_TOPBAR_HEIGHT,
    );
  }
  const rightBlockLeft =
    pauseHitRect !== null
      ? Math.min(actionHitRect.x, pauseHitRect.x)
      : actionHitRect.x;

  const chipText = snapshot.topChip;
  const chipMaxWidth = Math.min(250, rightBlockLeft - 24);
  const chipFontSize = fitFontSize(chipText, largeText ? 24 : 22, chipMaxWidth - 24, 15);
  const chipWidth = Math.min(
    chipMaxWidth,
    Math.ceil(estimateTextWidth(chipText, chipFontSize)) + 24,
  );
  const chipRect = rect(
    16,
    safeTop + (TUTORIAL_TOPBAR_HEIGHT - 44) / 2,
    chipWidth,
    44,
  );
  const resourceX = chipRect.x + chipRect.width + 14;
  const resourceText = `金 ${snapshot.gold}  ·  粮 ${snapshot.foodUsed}/${snapshot.foodCapacity}`;
  const resourceMaxWidth = Math.max(
    80,
    rightBlockLeft - 8 - resourceX,
  );
  const resourceFontSize = fitFontSize(
    resourceText,
    largeText ? 22 : 20,
    resourceMaxWidth,
    13,
  );

  const opsHeight =
    snapshot.step >= 5
      ? TUTORIAL_OPS_HEIGHT_BATTLE
      : TUTORIAL_OPS_HEIGHT_CARDS;
  const opsRect = rect(
    0,
    logicalHeight - safeBottom - opsHeight,
    LOGICAL_WIDTH,
    opsHeight,
  );
  const fieldTop = topBarRect.y + topBarRect.height;
  const fieldHeight = Math.max(320, opsRect.y - fieldTop);
  const fieldRect = rect(
    TUTORIAL_FIELD_X,
    fieldTop,
    TUTORIAL_FIELD_WIDTH,
    fieldHeight,
  );
  const farmRect = rect(
    fieldRect.x,
    fieldRect.y + fieldRect.height - TUTORIAL_FARM_ROW_HEIGHT,
    fieldRect.width,
    TUTORIAL_FARM_ROW_HEIGHT,
  );
  const stageAreaHeight = fieldHeight - TUTORIAL_FARM_ROW_HEIGHT;
  const stageScale = Math.min(
    1,
    fieldRect.width / TUTORIAL_STAGE_WIDTH,
    stageAreaHeight / TUTORIAL_STAGE_HEIGHT,
  );
  const stageWidth = TUTORIAL_STAGE_WIDTH * stageScale;
  const stageHeight = TUTORIAL_STAGE_HEIGHT * stageScale;
  const stageRect = rect(
    fieldRect.x + (fieldRect.width - stageWidth) / 2,
    fieldRect.y + (stageAreaHeight - stageHeight) / 2,
    stageWidth,
    stageHeight,
  );
  const wallBandX = stageRect.x + 8 * stageScale;
  const wallBandWidth = (TUTORIAL_STAGE_WIDTH - 16) * stageScale;
  const wallBandHeight = 56 * stageScale;
  const enemyWallBandRect = rect(
    wallBandX,
    stageRect.y,
    wallBandWidth,
    wallBandHeight,
  );
  const allyWallBandRect = rect(
    wallBandX,
    stageRect.y + stageRect.height - wallBandHeight,
    wallBandWidth,
    wallBandHeight,
  );

  const bannerFontSize = largeText ? 34 : 30;
  const bannerLineHeight = Math.round(bannerFontSize * 1.28);
  const bannerWidth = Math.max(240, stageRect.width - 24);
  const bannerMaxLines = 4;
  const bannerLines = wrapTextLines(
    snapshot.completed ? TUTORIAL_COMPLETED_HINT : snapshot.banner,
    bannerFontSize,
    bannerWidth - 32,
    bannerMaxLines,
  );
  const bannerHeight = bannerLines.length * bannerLineHeight + 24;
  const bannerRect = rect(
    stageRect.x + 12,
    stageRect.y + Math.max(64 * stageScale, wallBandHeight + 8),
    bannerWidth,
    bannerHeight,
  );

  const formationLabel = snapshot.formation.label;
  const formationBadgeRect =
    formationLabel !== null && !snapshot.completed
      ? rect(
          stageRect.x + stageRect.width / 2 - 120,
          stageRect.y + stageRect.height * 0.46,
          240,
          48,
        )
      : null;

  const farmPad = 8;
  const farmGap = 8;
  const farmSlotWidth =
    (farmRect.width - farmPad * 2 - farmGap * (TUTORIAL_FARM_SLOTS - 1)) /
    TUTORIAL_FARM_SLOTS;
  const farmSlotRects: Rect[] = [];
  const farmSlotHitRects: Rect[] = [];
  for (let index = 0; index < TUTORIAL_FARM_SLOTS; index += 1) {
    const slotRect = rect(
      farmRect.x + farmPad + index * (farmSlotWidth + farmGap),
      farmRect.y + farmPad,
      farmSlotWidth,
      TUTORIAL_FARM_ROW_HEIGHT - farmPad * 2,
    );
    farmSlotRects.push(slotRect);
    farmSlotHitRects.push(
      rect(
        slotRect.x,
        Math.min(slotRect.y, farmRect.y + (TUTORIAL_FARM_ROW_HEIGHT - 88) / 2),
        slotRect.width,
        Math.max(88, slotRect.height),
      ),
    );
  }

  const noticeRect =
    snapshot.notice !== null && !snapshot.completed && !snapshot.skipPromptOpen
      ? rect(
          fieldRect.x + 40,
          Math.max(
            stageRect.y + 8,
            allyWallBandRect.y - TUTORIAL_NOTICE_HEIGHT - 8,
          ),
          fieldRect.width - 80,
          TUTORIAL_NOTICE_HEIGHT,
        )
      : null;

  const titleRect = rect(16, opsRect.y + 8, LOGICAL_WIDTH - 32, 44);
  const cardStripWidth =
    TUTORIAL_PAGE_SIZE * TUTORIAL_CARD_WIDTH +
    (TUTORIAL_PAGE_SIZE - 1) * TUTORIAL_CARD_GAP;
  const cardStartX = (LOGICAL_WIDTH - cardStripWidth) / 2;
  const cardY = opsRect.y + 64;
  const cardRects: Rect[] = [];
  for (let index = 0; index < TUTORIAL_PAGE_SIZE; index += 1) {
    cardRects.push(
      rect(
        cardStartX + index * (TUTORIAL_CARD_WIDTH + TUTORIAL_CARD_GAP),
        cardY,
        TUTORIAL_CARD_WIDTH,
        TUTORIAL_CARD_HEIGHT,
      ),
    );
  }
  const recruitButtonRect = rect(
    16,
    cardY + TUTORIAL_CARD_HEIGHT + 16,
    LOGICAL_WIDTH - 32,
    TUTORIAL_ACTION_HEIGHT,
  );
  const lockButtonRect = rect(
    16,
    opsRect.y + opsHeight - TUTORIAL_ACTION_HEIGHT - 12,
    LOGICAL_WIDTH - 32,
    TUTORIAL_ACTION_HEIGHT,
  );
  const panelRect = rect(16, opsRect.y + 54, LOGICAL_WIDTH - 32, 56);

  const dialogWidth = 650;
  const dialogX = (LOGICAL_WIDTH - dialogWidth) / 2;
  const completedDialogHeight = 500;
  const completedDialogRect = rect(
    dialogX,
    (logicalHeight - completedDialogHeight) / 2,
    dialogWidth,
    completedDialogHeight,
  );
  const completedReturnRect = rect(
    dialogX + 40,
    completedDialogRect.y + completedDialogHeight - 28 - 88,
    dialogWidth - 80,
    88,
  );
  const skipDialogHeight = 430;
  const skipDialogRect = rect(
    dialogX,
    (logicalHeight - skipDialogHeight) / 2,
    dialogWidth,
    skipDialogHeight,
  );
  const skipConfirmRect = rect(
    dialogX + 40,
    skipDialogRect.y + skipDialogHeight - 28 - 88,
    dialogWidth - 80,
    88,
  );
  const skipContinueRect = rect(
    dialogX + 40,
    skipConfirmRect.y - 16 - 88,
    dialogWidth - 80,
    88,
  );

  return Object.freeze({
    screenId: TUTORIAL_SCREEN_ID,
    stateId: snapshot.stateId,
    mode: snapshot.mode,
    step: snapshot.step,
    completedOverlay: snapshot.completedOverlay,
    skipPromptOpen: snapshot.skipPromptOpen,
    allowSkip: snapshot.allowSkip,
    safeTop,
    safeBottom,
    logicalHeight,
    topBarRect,
    chipRect,
    chipText,
    chipFontSize,
    resourceX,
    resourceY: safeTop + TUTORIAL_TOPBAR_HEIGHT / 2,
    resourceFontSize,
    resourceText,
    actionButtonRect,
    actionHitRect,
    actionLabel,
    pauseButtonRect,
    pauseHitRect,
    pauseLabel,
    fieldRect,
    stageRect,
    stageScale,
    enemyWallBandRect,
    allyWallBandRect,
    bannerRect,
    bannerLines: Object.freeze(bannerLines),
    bannerFontSize,
    bannerLineHeight,
    formationBadgeRect,
    farmRect,
    farmSlotRects: Object.freeze(farmSlotRects),
    farmSlotHitRects: Object.freeze(farmSlotHitRects),
    noticeRect,
    opsRect,
    opsHeight,
    titleRect,
    cardRects: Object.freeze(cardRects),
    recruitButtonRect,
    lockButtonRect,
    panelRect,
    completedDialogRect,
    completedReturnRect,
    skipDialogRect,
    skipContinueRect,
    skipConfirmRect,
  });
}

export function hitTestTutorial(
  layout: TutorialLayout,
  x: number,
  y: number,
): TutorialHitTarget | null {
  if (layout.completedOverlay) {
    if (inside(layout.completedReturnRect, x, y)) {
      return { type: "completed-return" };
    }
    return null;
  }
  if (layout.skipPromptOpen) {
    if (inside(layout.skipContinueRect, x, y)) {
      return { type: "skip-continue" };
    }
    if (inside(layout.skipConfirmRect, x, y)) {
      return { type: "skip-confirm" };
    }
    return null;
  }
  if (layout.pauseHitRect !== null && inside(layout.pauseHitRect, x, y)) {
    return { type: "pause" };
  }
  if (inside(layout.actionHitRect, x, y)) {
    return { type: "action" };
  }
  if (layout.step <= 4) {
    for (let index = 0; index < layout.cardRects.length; index += 1) {
      if (inside(layout.cardRects[index], x, y)) {
        return { type: "card", slotIndex: index };
      }
    }
    if (inside(layout.recruitButtonRect, x, y)) {
      return { type: "recruit" };
    }
    for (let index = 0; index < layout.farmSlotHitRects.length; index += 1) {
      if (inside(layout.farmSlotHitRects[index], x, y)) {
        return { type: "farm", slotIndex: index };
      }
    }
  } else if (layout.step === 5) {
    if (inside(layout.lockButtonRect, x, y)) {
      return { type: "lock" };
    }
  }
  return null;
}

interface PathCapableContext extends PlatformCanvas2DContext {
  moveTo?: (x: number, y: number) => void;
  lineTo?: (x: number, y: number) => void;
  closePath?: () => void;
}

function drawHexPolygon(
  context: PlatformCanvas2DContext,
  centerX: number,
  centerY: number,
  radius: number,
  fill: string,
): void {
  const pathContext = context as PathCapableContext;
  if (
    typeof pathContext.moveTo === "function" &&
    typeof pathContext.lineTo === "function" &&
    typeof pathContext.closePath === "function"
  ) {
    context.save();
    context.beginPath();
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 180) * (60 * index - 90);
      const x = centerX + radius * Math.cos(angle);
      const y = centerY + radius * Math.sin(angle);
      if (index === 0) {
        pathContext.moveTo(x, y);
      } else {
        pathContext.lineTo(x, y);
      }
    }
    pathContext.closePath();
    context.fillStyle = fill;
    context.fill();
    context.restore();
    return;
  }
  fillRoundedRect(
    context,
    centerX - radius * 0.86,
    centerY - radius * 0.75,
    radius * 1.72,
    radius * 1.5,
    radius * 0.3,
    fill,
  );
}

function stagePoint(
  layout: TutorialLayout,
  col: number,
  row: number,
): { readonly x: number; readonly y: number } {
  const local = hexCellCenterInStage(col, row);
  return {
    x: layout.stageRect.x + local.x * layout.stageScale,
    y: layout.stageRect.y + local.y * layout.stageScale,
  };
}

function drawTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
): void {
  const { topBarRect } = layout;
  fillRoundedRect(
    context,
    topBarRect.x,
    topBarRect.y,
    topBarRect.width,
    topBarRect.height,
    0,
    token(theme, "bg/raised"),
  );
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(topBarRect.x, topBarRect.y + topBarRect.height - 1, topBarRect.width, 1);
  context.restore();

  fillRoundedRect(
    context,
    layout.chipRect.x,
    layout.chipRect.y,
    layout.chipRect.width,
    layout.chipRect.height,
    22,
    token(theme, "bg/selected"),
  );
  strokeRoundedRect(
    context,
    layout.chipRect.x,
    layout.chipRect.y,
    layout.chipRect.width,
    layout.chipRect.height,
    22,
    token(theme, "action/primary"),
    theme.stroke.l1,
  );
  drawText(context, layout.chipText, layout.chipRect.x + 12, layout.chipRect.y + layout.chipRect.height / 2, {
    size: layout.chipFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  drawText(
    context,
    layout.resourceText,
    layout.resourceX,
    layout.resourceY,
    {
      size: layout.resourceFontSize,
      color: token(theme, "text/primary"),
      align: "left",
      baseline: "middle",
    },
  );

  const actionSpec: ButtonSpec = {
    id: "tutorial-top-action",
    rect: layout.actionButtonRect,
    label: layout.actionLabel,
    variant: "secondary",
  };
  drawButton(context, theme, actionSpec);
  if (layout.pauseButtonRect !== null) {
    drawButton(context, theme, {
      id: "tutorial-top-pause",
      rect: layout.pauseButtonRect,
      label: layout.pauseLabel,
      variant: "secondary",
    });
  }
}

function drawWallBand(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  band: Rect,
  label: string,
  wall: { readonly hp: number; readonly maxHp: number; readonly ratio: number },
  side: "ally" | "enemy",
  pendingEntry: number | null,
  scale: number,
): void {
  const borderColor =
    side === "enemy"
      ? token(theme, "enemy/red")
      : token(theme, "ally/blue");
  fillRoundedRect(context, band.x, band.y, band.width, band.height, 4 * scale, token(theme, "bg/base"));
  strokeRoundedRect(context, band.x, band.y, band.width, band.height, 4 * scale, borderColor, theme.stroke.l1);
  const labelSize = Math.max(14, 24 * scale);
  const valueSize = Math.max(15, 26 * scale);
  const pctSize = Math.max(13, 22 * scale);
  const waitSize = Math.max(13, 22 * scale);
  const innerPad = 10 * scale;
  const gap = 8 * scale;
  const centerY = band.y + band.height / 2;
  const valueText = String(Math.max(0, Math.round(wall.hp)));
  const pctText = `${Math.round(wall.ratio * 100)}%`;
  let cursor = band.x + innerPad;
  drawText(context, label, cursor, centerY, {
    size: labelSize,
    color: token(theme, "text/primary"),
    align: "left",
    baseline: "middle",
  });
  cursor += estimateTextWidth(label, labelSize) + 4 * scale;
  drawText(context, valueText, cursor, centerY, {
    size: valueSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  cursor += estimateTextWidth(valueText, valueSize) + gap;
  let rightCursor = band.x + band.width - innerPad;
  if (pendingEntry !== null && pendingEntry > 0) {
    const waitText = `待入场 ${pendingEntry}`;
    drawText(context, waitText, rightCursor, centerY, {
      size: waitSize,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
    rightCursor -= estimateTextWidth(waitText, waitSize) + gap;
  }
  drawText(context, pctText, rightCursor, centerY, {
    size: pctSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "right",
    baseline: "middle",
  });
  rightCursor -= estimateTextWidth(pctText, pctSize) + gap;
  const trackX = cursor;
  const trackWidth = Math.max(20, rightCursor - cursor);
  const trackHeight = Math.max(8, 16 * scale);
  const trackY = centerY - trackHeight / 2;
  fillRoundedRect(context, trackX, trackY, trackWidth, trackHeight, 2, token(theme, "bg/raised2"));
  if (wall.ratio > 0) {
    fillRoundedRect(
      context,
      trackX,
      trackY,
      trackWidth * wall.ratio,
      trackHeight,
      2,
      borderColor,
    );
  }
  strokeRoundedRect(context, trackX, trackY, trackWidth, trackHeight, 2, token(theme, "line/strong"), theme.stroke.l1);
}

function interpolateTokenPoint(
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
  tokenView: TutorialTokenView,
): { readonly x: number; readonly y: number } {
  const from = stagePoint(layout, tokenView.col, tokenView.row);
  if (tokenView.nextCol === null || tokenView.nextRow === null) return from;
  const progress = Math.max(
    0,
    Math.min(
      1,
      (tokenView.hexProgress +
        snapshot.tickFraction * tokenView.progressPerTick) /
        1000,
    ),
  );
  const to = stagePoint(layout, tokenView.nextCol, tokenView.nextRow);
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
  };
}

function drawToken(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
  tokenView: TutorialTokenView,
): void {
  const point = interpolateTokenPoint(layout, snapshot, tokenView);
  const scale = layout.stageScale;
  const radius = 9 * scale;
  const isGeneral = tokenView.kind === "general";
  const color =
    tokenView.side === "enemy"
      ? token(theme, "enemy/red")
      : token(theme, "ally/blue");
  if (tokenView.side === "enemy") {
    const size = 18 * scale;
    fillRoundedRect(
      context,
      point.x - size / 2,
      point.y - size / 2,
      size,
      size,
      2,
      color,
    );
  } else if (isGeneral) {
    fillCircle(context, point.x, point.y, radius + 2, token(theme, "decor/gold"));
    fillCircle(context, point.x, point.y, Math.max(4, radius - 0.5), color);
  } else {
    fillCircle(context, point.x, point.y, radius, color);
  }
  drawText(context, tokenView.glyph, point.x, point.y + 0.5, {
    size: Math.max(8, 11 * scale),
    color: token(theme, "text/on-primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
  // Every token (general or soldier) shows its HP bar above the figure.
  const barScale = isGeneral ? GENERAL_HP_BAR_SCALE : 1;
  const barWidth = 28 * scale * barScale;
  const barHeight = Math.max(3, 5 * scale) * barScale;
  const topExtent = radius + (isGeneral ? 2 : 0);
  const bar = computeTokenHpBarAbove(
    point.x,
    point.y,
    topExtent,
    barWidth,
    barHeight,
    3 * scale,
  );
  const ratio = Math.max(0, Math.min(1, tokenView.hpRatio));
  context.save();
  context.fillStyle = token(theme, "bg/raised");
  context.fillRect(bar.x, bar.y, bar.width, bar.height);
  context.fillStyle = token(theme, "sem/success");
  context.fillRect(bar.x, bar.y, bar.width * ratio, bar.height);
  context.restore();
  strokeRoundedRect(
    context,
    bar.x,
    bar.y,
    bar.width,
    bar.height,
    0,
    token(theme, "text/primary"),
    1,
  );
}

function drawFarmRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
): void {
  const farm = layout.farmRect;
  fillRoundedRect(context, farm.x, farm.y, farm.width, farm.height, 0, token(theme, "bg/raised"));
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(farm.x, farm.y, farm.width, theme.stroke.l1);
  context.restore();
  for (let index = 0; index < layout.farmSlotRects.length; index += 1) {
    const slotRect = layout.farmSlotRects[index];
    const slot: TutorialFarmSlotView | undefined = snapshot.farmSlots[index];
    fillRoundedRect(
      context,
      slotRect.x,
      slotRect.y,
      slotRect.width,
      slotRect.height,
      3,
      slot?.occupied
        ? token(theme, "bg/selected")
        : token(theme, "bg/base"),
    );
    strokeRoundedRect(
      context,
      slotRect.x,
      slotRect.y,
      slotRect.width,
      slotRect.height,
      3,
      slot?.occupied
        ? token(theme, "bar/farmer")
        : token(theme, "line/list"),
      theme.stroke.l1,
    );
    const centerX = slotRect.x + slotRect.width / 2;
    if (!slot?.occupied) {
      drawText(context, "空田", centerX, slotRect.y + slotRect.height / 2, {
        size: 18,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      });
      continue;
    }
    const label = slot.state === "producing" ? "产粮中" : "开垦中";
    drawText(context, label, centerX, slotRect.y + 22, {
      size: 20,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
    const barX = slotRect.x + 12;
    const barWidth = slotRect.width - 24;
    const barY = slotRect.y + slotRect.height - 26;
    fillRoundedRect(context, barX, barY, barWidth, 12, 3, token(theme, "bg/raised2"));
    fillRoundedRect(
      context,
      barX,
      barY,
      barWidth * Math.max(0.12, Math.min(1, slot.progress)),
      12,
      3,
      token(theme, "bar/farmer"),
    );
    drawText(
      context,
      `${Math.round(Math.max(0.12, Math.min(1, slot.progress)) * 100)}%`,
      centerX,
      barY - 12,
      {
        size: 15,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawField(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
): void {
  const field = layout.fieldRect;
  fillRoundedRect(context, field.x, field.y, field.width, field.height, 0, token(theme, "bg/raised2"));
  strokeRoundedRect(context, field.x, field.y, field.width, field.height, 0, token(theme, "line/strong"), theme.stroke.l1);

  const scale = layout.stageScale;
  const stage = layout.stageRect;
  const plainFill = token(theme, "bg/base");
  const wallFill = token(theme, "line/strong");
  const mountainFill = token(theme, "text/disabled");
  for (const cell of zhexiaMap.cells) {
    const local = hexCellCenterInStage(cell.col, cell.row);
    const x = stage.x + local.x * scale;
    const y = stage.y + local.y * scale;
    let fill = plainFill;
    if (cell.terrain === "wall") fill = wallFill;
    else if (cell.terrain === "mountain") fill = mountainFill;
    else if (cell.terrain === "gate") {
      fill =
        cell.region === "enemy_wall"
          ? token(theme, "enemy/red")
          : token(theme, "ally/blue");
    }
    drawHexPolygon(context, x, y, 18 * scale, fill);
  }

  drawWallBand(
    context,
    theme,
    layout.enemyWallBandRect,
    "敌墙",
    snapshot.walls.enemy,
    "enemy",
    null,
    scale,
  );
  drawWallBand(
    context,
    theme,
    layout.allyWallBandRect,
    "己墙",
    snapshot.walls.ally,
    "ally",
    snapshot.pendingEntry,
    scale,
  );
  for (const tokenView of snapshot.tokens) {
    drawToken(context, theme, layout, snapshot, tokenView);
  }

  if (layout.formationBadgeRect !== null && snapshot.formation.label !== null) {
    const badge = layout.formationBadgeRect;
    fillRoundedRect(context, badge.x, badge.y, badge.width, badge.height, 4, token(theme, "bg/selected"));
    strokeRoundedRect(context, badge.x, badge.y, badge.width, badge.height, 4, token(theme, "decor/gold"), theme.stroke.l1);
    drawText(context, snapshot.formation.label, badge.x + badge.width / 2, badge.y + badge.height / 2, {
      size: 22,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
  }

  const banner = layout.bannerRect;
  fillRoundedRect(context, banner.x, banner.y, banner.width, banner.height, 8, token(theme, "bg/base"));
  fillRoundedRect(
    context,
    banner.x + 4,
    banner.y + 4,
    banner.width - 8,
    banner.height - 8,
    6,
    token(theme, "bg/selected"),
  );
  strokeRoundedRect(
    context,
    banner.x,
    banner.y,
    banner.width,
    banner.height,
    8,
    token(theme, "decor/gold"),
    Math.max(3, theme.stroke.l2),
  );
  fillRoundedRect(context, banner.x + 2, banner.y + 2, banner.width - 4, 6, 3, token(theme, "action/primary"));
  for (let index = 0; index < layout.bannerLines.length; index += 1) {
    drawText(
      context,
      layout.bannerLines[index],
      banner.x + banner.width / 2,
      banner.y + 12 + index * layout.bannerLineHeight + layout.bannerLineHeight / 2,
      {
        size: layout.bannerFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  drawFarmRow(context, theme, layout, snapshot);
}

function drawNotice(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  noticeRect: Rect,
  notice: TutorialNotice,
): void {
  const borderColor =
    notice.tone === "success"
      ? token(theme, "sem/success")
      : notice.tone === "failure"
        ? token(theme, "sem/danger")
        : notice.tone === "warning"
          ? token(theme, "sem/warning")
          : token(theme, "ally/blue");
  fillRoundedRect(context, noticeRect.x, noticeRect.y, noticeRect.width, noticeRect.height, 4, token(theme, "bg/base"));
  strokeRoundedRect(context, noticeRect.x, noticeRect.y, noticeRect.width, noticeRect.height, 4, borderColor, theme.stroke.l1);
  const lines = wrapTextLines(notice.text, 18, noticeRect.width - 20, 2);
  const lineHeight = 21;
  const startY =
    noticeRect.y + noticeRect.height / 2 - ((lines.length - 1) * lineHeight) / 2;
  for (let index = 0; index < lines.length; index += 1) {
    drawText(context, lines[index], noticeRect.x + noticeRect.width / 2, startY + index * lineHeight, {
      size: 18,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    });
  }
}

function fillGuideTriangle(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  centerX: number,
  tipY: number,
  color: string,
): void {
  const pathContext = context as PathCapableContext;
  const halfWidth = 13;
  const height = 18;
  context.save();
  context.fillStyle = color;
  if (
    typeof pathContext.moveTo === "function" &&
    typeof pathContext.lineTo === "function" &&
    typeof pathContext.closePath === "function"
  ) {
    context.beginPath();
    pathContext.moveTo(centerX, tipY);
    pathContext.lineTo(centerX - halfWidth, tipY - height);
    pathContext.lineTo(centerX + halfWidth, tipY - height);
    pathContext.closePath();
    context.fill();
  } else {
    context.fillRect(centerX - halfWidth, tipY - height, halfWidth * 2, height);
  }
  context.restore();
  strokeRoundedRect(
    context,
    centerX - halfWidth,
    tipY - height,
    halfWidth * 2,
    height,
    2,
    token(theme, "decor/gold"),
    1,
  );
}

function drawTapGuide(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  target: Rect,
  placement: "inside" | "above",
): void {
  const label = TUTORIAL_TAP_HINT_LABEL;
  const labelSize = 22;
  const labelHeight = 26;
  const labelWidth = Math.max(78, estimateTextWidth(label, labelSize) + 20);
  const centerX = target.x + target.width / 2;
  const labelX = centerX - labelWidth / 2;
  const labelY =
    placement === "above"
      ? target.y - labelHeight - 32
      : target.y + target.height - labelHeight - 2;

  strokeRoundedRect(
    context,
    target.x - 5,
    target.y - 5,
    target.width + 10,
    target.height + 10,
    6,
    token(theme, "decor/gold"),
    2,
  );
  strokeRoundedRect(
    context,
    target.x - 2,
    target.y - 2,
    target.width + 4,
    target.height + 4,
    5,
    token(theme, "action/primary"),
    4,
  );
  const arrowTipY = target.y - 7;
  fillGuideTriangle(
    context,
    theme,
    centerX,
    arrowTipY - 2,
    token(theme, "action/primary"),
  );
  fillRoundedRect(
    context,
    labelX,
    labelY,
    labelWidth,
    labelHeight,
    6,
    token(theme, "action/primary"),
  );
  strokeRoundedRect(
    context,
    labelX,
    labelY,
    labelWidth,
    labelHeight,
    6,
    token(theme, "decor/gold"),
    2,
  );
  drawText(context, label, centerX, labelY + labelHeight / 2 + 0.5, {
    size: labelSize,
    color: token(theme, "text/on-primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
}

function drawCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  cardRect: Rect,
  card: TutorialCardView,
): void {
  const highlighted = card.highlighted;
  fillRoundedRect(
    context,
    cardRect.x,
    cardRect.y,
    cardRect.width,
    cardRect.height,
    3,
    highlighted ? token(theme, "bg/selected") : token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    cardRect.x,
    cardRect.y,
    cardRect.width,
    cardRect.height,
    3,
    highlighted ? token(theme, "action/primary") : token(theme, "line/strong"),
    highlighted ? Math.max(3, theme.stroke.selected) : theme.stroke.l1,
  );
  const centerX = cardRect.x + cardRect.width / 2;
  const isName = card.kind === "general" || card.kind === "name";
  drawText(
    context,
    card.glyph,
    centerX,
    cardRect.y + cardRect.height / 2 - (card.stateText ? 10 : 0),
    {
      size: isName ? 30 : 42,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  if (card.stateText) {
    drawText(context, card.stateText, centerX, cardRect.y + cardRect.height - 16, {
      size: 15,
      color: highlighted
        ? token(theme, "action/primary")
        : token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    });
  }
}

function drawOps(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
): void {
  const ops = layout.opsRect;
  fillRoundedRect(context, ops.x, ops.y, ops.width, ops.height, 0, token(theme, "bg/raised"));
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(ops.x, ops.y, ops.width, theme.stroke.l1);
  context.restore();

  if (snapshot.step <= 4) {
    drawText(context, "兵营 1/2", layout.titleRect.x, layout.titleRect.y + 22, {
      size: 28,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    drawText(
      context,
      "只高亮当前步骤 · 长按 400ms 换字 4 金",
      layout.titleRect.x + layout.titleRect.width,
      layout.titleRect.y + 22,
      {
        size: 16,
        color: token(theme, "text/secondary"),
        align: "right",
        baseline: "middle",
      },
    );
    const cardsBySlot = new Map<number, TutorialCardView>();
    for (const card of snapshot.barracks) cardsBySlot.set(card.slotIndex, card);
    for (let index = 0; index < layout.cardRects.length; index += 1) {
      const cardRect = layout.cardRects[index];
      const card = cardsBySlot.get(index);
      if (!card) {
        drawDashedRect(
          context,
          cardRect.x,
          cardRect.y,
          cardRect.width,
          cardRect.height,
          token(theme, "line/list"),
          1,
        );
        drawText(context, "空位", cardRect.x + cardRect.width / 2, cardRect.y + cardRect.height / 2, {
          size: 16,
          color: token(theme, "text/disabled"),
          align: "center",
          baseline: "middle",
        });
        continue;
      }
      drawCard(context, theme, cardRect, card);
      if (card.highlighted) {
        drawTapGuide(context, theme, cardRect, "inside");
      }
    }
    drawButton(context, theme, {
      id: "tutorial-recruit",
      rect: layout.recruitButtonRect,
      label: TUTORIAL_RECRUIT_LABEL,
      sublabel: TUTORIAL_RECRUIT_COST_HINT,
      variant: "primary",
    });
    return;
  }

  const stepTitle = `本回合 · 步骤 ${snapshot.step}/6`;
  const statusRight =
    snapshot.step === 5
      ? "已出战 4 · 关+2 刀+1 弓"
      : "成阵生效 · 青龙偃月阵";
  drawText(context, stepTitle, layout.titleRect.x, layout.titleRect.y + 22, {
    size: 28,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  drawText(context, statusRight, layout.titleRect.x + layout.titleRect.width, layout.titleRect.y + 22, {
    size: 18,
    color: token(theme, "text/secondary"),
    align: "right",
    baseline: "middle",
  });
  const panel = layout.panelRect;
  fillRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "bg/base"));
  strokeRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "line/list"), theme.stroke.l1);
  const panelText =
    snapshot.step === 5
      ? "下一步：锁定本回合，观察「排位中 → 成阵生效」。"
      : "下一步：观察部队推进到敌墙并攻击。";
  drawText(context, panelText, panel.x + 16, panel.y + panel.height / 2, {
    size: 20,
    color: token(theme, "text/primary"),
    align: "left",
    baseline: "middle",
  });
  if (snapshot.step === 5) {
    drawButton(context, theme, {
      id: "tutorial-lock",
      rect: layout.lockButtonRect,
      label: snapshot.lockRequested ? "已锁定 · 观察排位中" : TUTORIAL_LOCK_LABEL,
      variant: "primary",
    });
    strokeRoundedRect(
      context,
      layout.lockButtonRect.x - 3,
      layout.lockButtonRect.y - 3,
      layout.lockButtonRect.width + 6,
      layout.lockButtonRect.height + 6,
      5,
      token(theme, "focus/ring"),
      2,
    );
    if (!snapshot.lockRequested) {
      drawTapGuide(context, theme, layout.lockButtonRect, "above");
    }
  } else {
    strokeRoundedRect(
      context,
      layout.lockButtonRect.x,
      layout.lockButtonRect.y,
      layout.lockButtonRect.width,
      layout.lockButtonRect.height,
      4,
      token(theme, "line/list"),
      theme.stroke.l1,
    );
    drawText(
      context,
      "自动战斗中 · 观察攻墙",
      layout.lockButtonRect.x + layout.lockButtonRect.width / 2,
      layout.lockButtonRect.y + layout.lockButtonRect.height / 2,
      {
        size: 24,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawCompletedOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
): void {
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  const dialog = layout.completedDialogRect;
  fillRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "bg/base"));
  strokeRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "line/strong"), theme.stroke.l2);
  const centerX = dialog.x + dialog.width / 2;
  drawText(context, TUTORIAL_COMPLETED_TITLE, centerX, dialog.y + 58, {
    size: 42,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
  const hintLines = wrapTextLines(TUTORIAL_COMPLETED_HINT, 22, dialog.width - 84, 4);
  for (let index = 0; index < hintLines.length; index += 1) {
    drawText(context, hintLines[index], centerX, dialog.y + 128 + index * 32, {
      size: 22,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    });
  }
  for (let index = 0; index < TUTORIAL_STATS_LABELS.length; index += 1) {
    drawText(
      context,
      TUTORIAL_STATS_LABELS[index],
      centerX,
      dialog.y + 128 + hintLines.length * 32 + 16 + index * 30,
      {
        size: 20,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
  drawButton(context, theme, {
    id: "tutorial-completed-return",
    rect: layout.completedReturnRect,
    label: TUTORIAL_COMPLETED_RETURN_LABEL,
    variant: "primary",
  });
}

function drawSkipOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
): void {
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  const dialog = layout.skipDialogRect;
  fillRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "bg/base"));
  strokeRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "line/strong"), theme.stroke.l2);
  const centerX = dialog.x + dialog.width / 2;
  drawText(context, TUTORIAL_REPLAY_SKIP_TITLE, centerX, dialog.y + 54, {
    size: 38,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
  const hintLines = wrapTextLines(TUTORIAL_REPLAY_SKIP_HINT, 22, dialog.width - 84, 3);
  for (let index = 0; index < hintLines.length; index += 1) {
    drawText(context, hintLines[index], centerX, dialog.y + 114 + index * 31, {
      size: 22,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    });
  }
  drawButton(context, theme, {
    id: "tutorial-skip-continue",
    rect: layout.skipContinueRect,
    label: TUTORIAL_REPLAY_SKIP_CONTINUE,
    variant: "primary",
  });
  drawButton(context, theme, {
    id: "tutorial-skip-confirm",
    rect: layout.skipConfirmRect,
    label: TUTORIAL_REPLAY_SKIP_CONFIRM,
    variant: "secondary",
  });
}

export function drawTutorial(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TutorialLayout,
  snapshot: TutorialSnapshot,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTopBar(context, theme, layout);
  drawField(context, theme, layout, snapshot);
  drawOps(context, theme, layout, snapshot);
  if (snapshot.skipPromptOpen) {
    drawSkipOverlay(context, theme, layout);
  }
  if (snapshot.completedOverlay) {
    drawCompletedOverlay(context, theme, layout);
  }
}

export interface TutorialPageEvent {
  readonly pageId: typeof TUTORIAL_PAGE_ID;
  readonly step: number;
  readonly completedSteps: readonly number[];
  readonly mode: TutorialMode;
  readonly at: number;
}

export interface TutorialCompletedPageEvent extends TutorialPageEvent {
  readonly completed: true;
}

export interface TutorialSkippedPageEvent extends TutorialPageEvent {
  readonly skipped: true;
}

export interface TutorialPausedPageEvent extends TutorialPageEvent {
  readonly paused: true;
}

export interface TutorialPageOptions {
  readonly tables: TutorialTableRows;
  readonly mode?: TutorialMode;
  readonly initialCompletedSteps?: readonly number[];
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly onStepComplete?: (step: number) => void;
  readonly onCompleted?: (event: TutorialCompletedPageEvent) => void;
  readonly onPaused?: (event: TutorialPausedPageEvent) => void;
  readonly onSkipConfirmed?: (event: TutorialSkippedPageEvent) => void;
  readonly onReturnHome?: (event: TutorialCompletedPageEvent) => void;
  readonly onExit?: (event: TutorialPageEvent) => void;
  readonly onEvent?: (event: TutorialEvent) => void;
}

export interface TutorialPageState extends TutorialSnapshot {
  readonly safeArea: SafeAreaInsets;
  readonly lastAction: string | null;
  readonly events: readonly TutorialEvent[];
  readonly pauseCount: number;
  readonly returnHomeCount: number;
  readonly skipConfirmedCount: number;
  readonly exitCount: number;
}

export interface TutorialPage extends Page {
  readonly screenId: typeof TUTORIAL_SCREEN_ID;
  getController(): TutorialController;
  getState(): TutorialPageState;
  clickCard(slotIndex: number): void;
  clickLock(): void;
  clickRecruit(): void;
  longPressSwap(slotIndex: number): void;
  clickFarmSlot(slotIndex: number): void;
  retryCurrentStep(): void;
  requestAction(): void;
  requestPause(): void;
  requestSkip(): void;
  confirmSkip(): void;
  cancelSkip(): void;
  returnHome(): void;
}

export function createTutorialPage(
  options: TutorialPageOptions,
): TutorialPage {
  const theme =
    options.theme ??
    createTheme(options.preferences ?? {});
  const now = options.now ?? Date.now;
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let lastAction: string | null = null;
  let lastRenderedStep: number | null = null;
  let stepChangedAt: number | null = null;
  const events: TutorialEvent[] = [];
  let pauseCount = 0;
  let returnHomeCount = 0;
  let skipConfirmedCount = 0;
  let exitCount = 0;

  const controller = createTutorial({
    tables: options.tables,
    mode: options.mode,
    initialCompletedSteps: options.initialCompletedSteps,
    onStepComplete: options.onStepComplete,
    onEvent: (event) => {
      events.push(event);
      options.onEvent?.(event);
      if (event.type === "completed") {
        options.onCompleted?.({
          pageId: TUTORIAL_PAGE_ID,
          step: 6,
          completedSteps: event.completedSteps,
          mode: options.mode === "replay" ? "replay" : "forced",
          at: now(),
          completed: true,
        });
      } else if (event.type === "paused") {
        options.onPaused?.({
          pageId: TUTORIAL_PAGE_ID,
          step: event.step,
          completedSteps: event.completedSteps,
          mode: options.mode === "replay" ? "replay" : "forced",
          at: now(),
          paused: true,
        });
      } else if (event.type === "skipped") {
        skipConfirmedCount += 1;
        options.onSkipConfirmed?.({
          pageId: TUTORIAL_PAGE_ID,
          step: event.step,
          completedSteps: event.completedSteps,
          mode: options.mode === "replay" ? "replay" : "forced",
          at: now(),
          skipped: true,
        });
      }
    },
  });

  const layoutFor = (snapshot: TutorialSnapshot): TutorialLayout =>
    computeTutorialLayout(theme, snapshot, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
    });

  const performAction = (
    action: string,
    result: { readonly ok: boolean; readonly action: string },
  ): void => {
    lastAction = result.ok ? action : `${action}:retry`;
    if (!result.ok && result.action !== "retry") {
      // Failures are represented as retry/wrong actions in tutorial mode.
      lastAction = `${action}:wrong`;
    }
  };

  const requestPause = (): void => {
    const snapshot = controller.getState();
    if (snapshot.completed || snapshot.skipPromptOpen) {
      lastAction = "pause-noop";
      return;
    }
    pauseCount += 1;
    lastAction = "pause";
    controller.pause();
  };

  const requestAction = (): void => {
    const snapshot = controller.getState();
    if (snapshot.completed) {
      lastAction = "completed-action-noop";
      return;
    }
    if (snapshot.forced) {
      requestPause();
      return;
    }
    lastAction = "skip";
    controller.requestSkip();
  };

  const returnHome = (): void => {
    const snapshot = controller.getState();
    if (!snapshot.completed) return;
    returnHomeCount += 1;
    lastAction = "return-home";
    options.onReturnHome?.({
      pageId: TUTORIAL_PAGE_ID,
      step: snapshot.step,
      completedSteps: snapshot.completedSteps,
      mode: snapshot.mode,
      at: now(),
      completed: true,
    });
  };

  const announceExit = (reason: string): void => {
    exitCount += 1;
    lastAction = `exit:${reason}`;
    const snapshot = controller.getState();
    options.onExit?.({
      pageId: TUTORIAL_PAGE_ID,
      step: snapshot.step,
      completedSteps: snapshot.completedSteps,
      mode: snapshot.mode,
      at: now(),
    });
  };

  const page: TutorialPage = {
    id: TUTORIAL_PAGE_ID,
    screenId: TUTORIAL_SCREEN_ID,
    getController() {
      return controller;
    },
    getState() {
      const snapshot = controller.getState();
      return Object.freeze({
        ...snapshot,
        safeArea,
        lastAction,
        events: Object.freeze([...events]),
        pauseCount,
        returnHomeCount,
        skipConfirmedCount,
        exitCount,
      });
    },
    clickCard(slotIndex: number) {
      const result = controller.clickCard(slotIndex);
      performAction(result.action === "card" ? `card:${slotIndex}` : result.action, result);
    },
    clickLock() {
      const result = controller.clickLock();
      performAction("lock", result);
    },
    clickRecruit() {
      const result = controller.clickRecruit();
      performAction("recruit", result);
    },
    longPressSwap(slotIndex: number) {
      const result = controller.longPressSwap(slotIndex);
      performAction(`swap:${slotIndex}`, result);
    },
    clickFarmSlot(slotIndex: number) {
      const result = controller.clickFarmSlot(slotIndex);
      performAction(`farm:${slotIndex}`, result);
    },
    retryCurrentStep() {
      const result = controller.retryCurrentStep("manual");
      performAction("retry", result);
    },
    requestAction,
    requestPause,
    requestSkip() {
      const result = controller.requestSkip();
      lastAction = result.ok ? "skip-prompt" : "skip-not-allowed";
    },
    confirmSkip() {
      const result = controller.confirmSkip();
      lastAction = result.ok ? "skip-confirmed" : "skip-confirm-failed";
    },
    cancelSkip() {
      const result = controller.cancelSkip();
      lastAction = result.ok ? "skip-cancelled" : "skip-cancel-failed";
    },
    returnHome,
    update(deltaMs: number, _now: number) {
      controller.update(deltaMs);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const snapshot = controller.getState();
      const layout = layoutFor(snapshot);
      if (lastRenderedStep === null) {
        lastRenderedStep = snapshot.step;
      } else if (snapshot.step !== lastRenderedStep) {
        lastRenderedStep = snapshot.step;
        stepChangedAt = Number.isFinite(frame.now) ? frame.now : now();
      }
      let progress = 1;
      if (
        stepChangedAt !== null &&
        !theme.preferences.reducedMotion
      ) {
        const raw = (frame.now - stepChangedAt) / 200;
        progress = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 1;
        if (progress >= 1) {
          stepChangedAt = null;
        }
      }
      if (progress < 1) {
        const eased = 1 - (1 - progress) ** 3;
        frame.context.save();
        frame.context.fillStyle = token(theme, "bg/base");
        frame.context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
        frame.context.globalAlpha =
          frame.context.globalAlpha * (0.35 + 0.65 * eased);
        if (typeof frame.context.translate === "function") {
          frame.context.translate(0, (1 - eased) * 8);
        }
        drawTutorial(frame.context, theme, layout, snapshot);
        frame.context.restore();
        return;
      }
      drawTutorial(frame.context, theme, layout, snapshot);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") return false;
      const snapshot = controller.getState();
      const layout = layoutFor(snapshot);
      const hit = hitTestTutorial(layout, input.x, input.y);
      if (!hit) return false;
      switch (hit.type) {
        case "completed-return":
          returnHome();
          return true;
        case "skip-continue":
          if (!controller.cancelSkip().ok) return false;
          lastAction = "skip-cancelled";
          return true;
        case "skip-confirm":
          controller.confirmSkip();
          lastAction = "skip-confirmed";
          return true;
        case "action":
          requestAction();
          return true;
        case "pause":
          requestPause();
          return true;
        case "card": {
          if (!snapshot.barracks.some((card) => card.slotIndex === hit.slotIndex)) {
            return false;
          }
          this.clickCard(hit.slotIndex);
          return true;
        }
        case "recruit":
          this.clickRecruit();
          return true;
        case "lock":
          this.clickLock();
          return true;
        case "farm":
          this.clickFarmSlot(hit.slotIndex);
          return true;
        default:
          return false;
      }
    },
    handleBack() {
      const snapshot = controller.getState();
      if (snapshot.completedOverlay) {
        returnHome();
        return true;
      }
      if (snapshot.skipPromptOpen) {
        controller.cancelSkip();
        lastAction = "skip-cancelled";
        return true;
      }
      if (snapshot.forced) {
        pauseCount += 1;
        lastAction = "pause";
        controller.pause();
        return true;
      }
      announceExit("back");
      return true;
    },
  };
  return page;
}

export interface OpenTutorialPageOptions
  extends Omit<TutorialPageOptions, "app"> {
  readonly app?: AppShell;
}

export function openTutorialPage(
  app: AppShell,
  options: TutorialPageOptions,
): TutorialPage {
  const page = createTutorialPage(options);
  app.replacePage(page);
  return page;
}
