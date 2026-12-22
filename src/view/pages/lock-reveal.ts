import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { MatchController, MatchResult } from "../../core/match/index.ts";
import { AI_LOCK_DELAY_AFTER_PLAYER_MS } from "../../core/match/index.ts";
import { pixelFixedToPx, offsetToPixelFixed } from "../../core/hex/index.ts";
import { zhexiaMap } from "../../core/map/index.ts";
import {
  REVEAL_AI_HEADING,
  REVEAL_AUTO_HINT,
  REVEAL_AUTO_ENTER_MS,
  REVEAL_BACK_LABEL,
  REVEAL_PAGE_ID,
  REVEAL_PLAYER_HEADING,
  REVEAL_PRIVACY_NOTE,
  REVEAL_SCREEN_ID,
  REVEAL_SETTINGS_LABEL,
  REVEAL_SKIP_LABEL,
  REVEAL_STATE_IDS,
  REVEAL_TIMER_TEXT,
  REVEAL_TITLE,
  REVEAL_WAIT_HINT,
  REVEAL_WAIT_OP_LABEL,
  REVEAL_WAIT_TITLE,
  buildLockRevealView,
  resolveLockRevealStateId,
} from "../../core/reveal/index.ts";
import type {
  LockRevealStateId,
  LockRevealView,
  RevealSideView,
  RevealTableRows,
  RevealWallView,
} from "../../core/reveal/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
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
import { openExitConfirm } from "./confirm.ts";
import type { ConfirmResolveEvent } from "./confirm.ts";

export const REVEAL_TOP_BAR_HEIGHT = 88;
export const REVEAL_FIELD_X = 12;
export const REVEAL_FIELD_WIDTH = 726;
export const REVEAL_STAGE_WIDTH = 720;
export const REVEAL_STAGE_HEIGHT = 960;
export const REVEAL_WAIT_OPS_HEIGHT = 72;
export const REVEAL_REVEAL_OPS_HEIGHT = 88;
export const REVEAL_BACK_LABEL_TEXT = REVEAL_BACK_LABEL;
export const REVEAL_SETTINGS_LABEL_TEXT = REVEAL_SETTINGS_LABEL;
export const REVEAL_DEFAULT_AI_LOCK_DELAY_MS = AI_LOCK_DELAY_AFTER_PLAYER_MS;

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

export interface LockRevealLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface LockRevealLayout {
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: LockRevealStateId;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly topBarRect: Rect;
  readonly backRect: Rect;
  readonly settingsRect: Rect;
  readonly statusChipRect: Rect;
  readonly chipText: string;
  readonly chipFontSize: number;
  readonly timerRect: Rect;
  readonly timerText: string;
  readonly timerFontSize: number;
  readonly fieldRect: Rect;
  readonly stageRect: Rect;
  readonly stageScale: number;
  readonly enemyWallBandRect: Rect;
  readonly allyWallBandRect: Rect;
  readonly opsRect: Rect;
  readonly opsHeight: number;
  readonly overlayRect: Rect;
  readonly overlayTitleSize: number;
  readonly overlayHeadingSize: number;
  readonly overlayRowSize: number;
  readonly overlayHintSize: number;
  readonly skipButtonRect: Rect;
  readonly skipHitRect: Rect;
  readonly autoHintX: number;
  readonly autoHintY: number;
  readonly autoHintSize: number;
}

export interface LockRevealLayoutInput {
  readonly stateId?: LockRevealStateId | null;
  readonly chipText?: string;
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
  return size;
}

export function computeLockRevealLayout(
  theme: UiTheme,
  input: LockRevealLayoutInput = {},
  options: LockRevealLayoutOptions = {},
): LockRevealLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const stateId = input.stateId ?? REVEAL_STATE_IDS.wait;
  const largeText = theme.preferences.largeText;
  const chipText = input.chipText ?? "第 10/10 回合 · 等待";

  const topBarRect: Rect = Object.freeze({
    x: 0,
    y: safeTop,
    width: LOGICAL_WIDTH,
    height: REVEAL_TOP_BAR_HEIGHT,
  });
  const backRect: Rect = Object.freeze({
    x: 8,
    y: safeTop,
    width: 88,
    height: 88,
  });
  const settingsRect: Rect = Object.freeze({
    x: 96,
    y: safeTop,
    width: 88,
    height: 88,
  });

  const contentRight = getCapsuleAwareContentRight(
    options.capsule,
    safeTop,
    safeTop + REVEAL_TOP_BAR_HEIGHT,
    theme.touch.capsuleAvoid,
  );
  const timerFontSize = theme.typography.h3;
  const timerWidth = Math.max(
    theme.typography.h3 * 1.6,
    estimateTextWidth(REVEAL_TIMER_TEXT, timerFontSize) + 16,
  );
  const timerRect: Rect = Object.freeze({
    x: contentRight - timerWidth,
    y: topBarRect.y + (REVEAL_TOP_BAR_HEIGHT - 56) / 2,
    width: timerWidth,
    height: 56,
  });
  const chipX = 196;
  const chipAvailableWidth = timerRect.x - 8 - chipX;
  const chipFontSize = fitFontSize(
    chipText,
    theme.typography.caption,
    Math.max(40, chipAvailableWidth - 16),
    14,
  );
  const chipWidth = Math.min(
    Math.max(40, chipAvailableWidth),
    estimateTextWidth(chipText, chipFontSize) + 16,
  );
  const statusChipRect: Rect = Object.freeze({
    x: chipX,
    y: topBarRect.y + (REVEAL_TOP_BAR_HEIGHT - 44) / 2,
    width: chipWidth,
    height: 44,
  });

  const opsHeight =
    stateId === REVEAL_STATE_IDS.reveal
      ? REVEAL_REVEAL_OPS_HEIGHT
      : REVEAL_WAIT_OPS_HEIGHT;
  const opsRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - opsHeight,
    width: LOGICAL_WIDTH,
    height: opsHeight,
  });
  const fieldHeight = Math.max(
    320,
    opsRect.y - (topBarRect.y + REVEAL_TOP_BAR_HEIGHT),
  );
  const fieldRect: Rect = Object.freeze({
    x: REVEAL_FIELD_X,
    y: topBarRect.y + REVEAL_TOP_BAR_HEIGHT,
    width: REVEAL_FIELD_WIDTH,
    height: fieldHeight,
  });
  const stageScale = Math.min(
    1,
    fieldRect.width / REVEAL_STAGE_WIDTH,
    fieldRect.height / REVEAL_STAGE_HEIGHT,
  );
  const stageWidth = REVEAL_STAGE_WIDTH * stageScale;
  const stageHeight = REVEAL_STAGE_HEIGHT * stageScale;
  const stageRect: Rect = Object.freeze({
    x: fieldRect.x + (fieldRect.width - stageWidth) / 2,
    y: fieldRect.y + (fieldRect.height - stageHeight) / 2,
    width: stageWidth,
    height: stageHeight,
  });
  const wallBandX = stageRect.x + 8 * stageScale;
  const wallBandWidth = (REVEAL_STAGE_WIDTH - 16) * stageScale;
  const wallBandHeight = 56 * stageScale;
  const enemyWallBandRect: Rect = Object.freeze({
    x: wallBandX,
    y: stageRect.y + 72 * stageScale,
    width: wallBandWidth,
    height: wallBandHeight,
  });
  const allyWallBandRect: Rect = Object.freeze({
    x: wallBandX,
    y: stageRect.y + (REVEAL_STAGE_HEIGHT - 72 - 56) * stageScale,
    width: wallBandWidth,
    height: wallBandHeight,
  });

  const overlayTitleSize = largeText ? 34 : stateId === REVEAL_STATE_IDS.wait ? 30 : 28;
  const overlayHeadingSize = largeText ? 26 : 24;
  const overlayRowSize = largeText ? 26 : 24;
  const overlayHintSize = largeText ? 24 : 22;
  const overlayWidth =
    stateId === REVEAL_STATE_IDS.reveal
      ? Math.min(fieldRect.width - 16, stageRect.width * 0.88)
      : Math.min(fieldRect.width - 16, Math.max(420 * stageScale, 520));
  const rowHeight = Math.max(38, Math.round(overlayRowSize * 1.9));
  const sideHeadingHeight = Math.max(30, Math.round(overlayHeadingSize * 1.5));
  const overlayHeightBase =
    stateId === REVEAL_STATE_IDS.reveal
      ? 20 +
        overlayTitleSize * 1.4 +
        12 +
        (sideHeadingHeight + rowHeight * 3 + 8) * 2 +
        8 +
        overlayHintSize * 1.5 +
        20
      : 24 +
        overlayTitleSize * 1.4 +
        18 +
        44 +
        16 +
        overlayHintSize * 1.5 +
        24;
  const overlayHeight = Math.min(
    Math.max(140, fieldRect.height - 16),
    Math.ceil(overlayHeightBase),
  );
  const overlayRect: Rect = Object.freeze({
    x: stageRect.x + (stageRect.width - overlayWidth) / 2,
    y: Math.max(
      fieldRect.y + 8,
      Math.min(
        opsRect.y - 8 - overlayHeight,
        stageRect.y + (stageRect.height - overlayHeight) / 2,
      ),
    ),
    width: overlayWidth,
    height: overlayHeight,
  });

  const skipLabel = REVEAL_SKIP_LABEL;
  const autoHint = REVEAL_AUTO_HINT;
  const autoHintSize = largeText ? 22 : 20;
  const skipWidth = Math.max(
    160,
    Math.ceil(estimateTextWidth(skipLabel, overlayRowSize)) + 48,
  );
  const autoHintWidth = estimateTextWidth(autoHint, autoHintSize);
  const rowWidth = skipWidth + 12 + autoHintWidth;
  const rowStartX = Math.max(12, (LOGICAL_WIDTH - rowWidth) / 2);
  const skipButtonRect: Rect = Object.freeze({
    x: rowStartX,
    y: opsRect.y + (opsRect.height - 64) / 2,
    width: skipWidth,
    height: 64,
  });
  const skipHitRect: Rect = Object.freeze({
    x: skipButtonRect.x,
    y: skipButtonRect.y - (88 - skipButtonRect.height) / 2,
    width: Math.max(88, skipButtonRect.width),
    height: 88,
  });

  return Object.freeze({
    screenId: REVEAL_SCREEN_ID,
    stateId,
    safeTop,
    safeBottom,
    logicalHeight,
    topBarRect,
    backRect,
    settingsRect,
    statusChipRect,
    chipText,
    chipFontSize,
    timerRect,
    timerText: REVEAL_TIMER_TEXT,
    timerFontSize,
    fieldRect,
    stageRect,
    stageScale,
    enemyWallBandRect,
    allyWallBandRect,
    opsRect,
    opsHeight,
    overlayRect,
    overlayTitleSize,
    overlayHeadingSize,
    overlayRowSize,
    overlayHintSize,
    skipButtonRect,
    skipHitRect,
    autoHintX: skipButtonRect.x + skipButtonRect.width + 12,
    autoHintY: opsRect.y + opsRect.height / 2,
    autoHintSize,
  });
}

interface PathCapableContext extends PlatformCanvas2DContext {
  moveTo?: (x: number, y: number) => void;
  lineTo?: (x: number, y: number) => void;
  closePath?: () => void;
}

function drawHexCell(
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
    centerY - radius * 0.86,
    radius * 1.72,
    radius * 1.72,
    radius * 0.3,
    fill,
  );
}

function stageCenterPoint(
  layout: LockRevealLayout,
  col: number,
  row: number,
): { readonly x: number; readonly y: number } {
  const point = pixelFixedToPx(offsetToPixelFixed({ col, row }));
  return {
    x: layout.stageRect.x + point.x * layout.stageScale,
    y: layout.stageRect.y + point.y * layout.stageScale,
  };
}

function drawTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
): void {
  const bar = layout.topBarRect;
  fillRoundedRect(
    context,
    bar.x,
    bar.y,
    bar.width,
    bar.height,
    0,
    token(theme, "bg/raised"),
  );
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(
    bar.x,
    bar.y + bar.height - theme.stroke.l2,
    bar.width,
    theme.stroke.l2,
  );
  context.restore();

  drawButton(context, theme, {
    id: "reveal-back",
    rect: layout.backRect,
    label: REVEAL_BACK_LABEL,
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "reveal-settings",
    rect: layout.settingsRect,
    label: REVEAL_SETTINGS_LABEL,
    variant: "icon",
  });

  const chip = layout.statusChipRect;
  fillRoundedRect(
    context,
    chip.x,
    chip.y,
    chip.width,
    chip.height,
    chip.height / 2,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    chip.x,
    chip.y,
    chip.width,
    chip.height,
    chip.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.chipText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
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
    layout.timerText,
    layout.timerRect.x + layout.timerRect.width - 8,
    layout.timerRect.y + layout.timerRect.height / 2,
    {
      size: layout.timerFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
}

function drawWallBand(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  label: string,
  wall: RevealWallView,
  scale: number,
): void {
  const borderColor =
    wall.side === "enemy"
      ? token(theme, "enemy/red")
      : token(theme, "ally/blue");
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    4 * scale,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    4 * scale,
    borderColor,
    Math.max(1, theme.stroke.l1),
  );
  const innerPad = 10 * scale;
  const gap = 8 * scale;
  const labelSize = 24 * scale;
  const valueSize = 26 * scale;
  const pctSize = 22 * scale;
  const waitSize = 22 * scale;
  const waitText =
    wall.pendingEntry === null ? "" : `待入场 ${wall.pendingEntry}`;
  const labelWidth = estimateTextWidth(label, labelSize);
  const valueWidth = estimateTextWidth(wall.hpText, valueSize);
  const pctWidth = estimateTextWidth(wall.percentText, pctSize);
  const waitWidth =
    wall.pendingEntry === null ? 0 : estimateTextWidth(waitText, waitSize);
  const centerY = rect.y + rect.height / 2;
  let cursor = rect.x + innerPad;
  drawText(context, label, cursor, centerY, {
    size: labelSize,
    color: token(theme, "text/primary"),
    align: "left",
    baseline: "middle",
  });
  cursor += labelWidth + 4 * scale;
  drawText(context, wall.hpText, cursor, centerY, {
    size: valueSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  cursor += valueWidth + gap;
  let rightCursor = rect.x + rect.width - innerPad;
  if (wall.pendingEntry !== null) {
    drawText(context, waitText, rightCursor, centerY, {
      size: waitSize,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
    rightCursor -= waitWidth + gap;
  }
  drawText(context, wall.percentText, rightCursor, centerY, {
    size: pctSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "right",
    baseline: "middle",
  });
  rightCursor -= pctWidth + gap;
  const trackX = cursor;
  const trackWidth = Math.max(20, rightCursor - cursor);
  const trackHeight = 16 * scale;
  const trackY = centerY - trackHeight / 2;
  fillRoundedRect(
    context,
    trackX,
    trackY,
    trackWidth,
    trackHeight,
    2,
    token(theme, "bg/raised2"),
  );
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
  strokeRoundedRect(
    context,
    trackX,
    trackY,
    trackWidth,
    trackHeight,
    2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
}

function drawBattlefield(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
): void {
  const field = layout.fieldRect;
  fillRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    0,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    0,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );

  const scale = layout.stageScale;
  const plainFill = token(theme, "bg/base");
  const wallFill = token(theme, "line/strong");
  const mountainFill = token(theme, "text/disabled");
  for (const cell of zhexiaMap.cells) {
    const center = stageCenterPoint(layout, cell.col, cell.row);
    let fill: string;
    if (cell.terrain === "wall") {
      fill = wallFill;
    } else if (cell.terrain === "mountain") {
      fill = mountainFill;
    } else if (cell.terrain === "gate") {
      fill =
        cell.region === "enemy_wall"
          ? token(theme, "enemy/red")
          : token(theme, "ally/blue");
    } else {
      fill = plainFill;
    }
    drawHexCell(context, center.x, center.y, 18 * scale, fill);
  }

  drawWallBand(
    context,
    theme,
    layout.enemyWallBandRect,
    "敌墙",
    view.enemyWall,
    scale,
  );
  drawWallBand(
    context,
    theme,
    layout.allyWallBandRect,
    "己墙",
    view.allyWall,
    scale,
  );
}

function drawStatusChip(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  text: string,
  active: boolean,
  fontSize: number,
): void {
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    rect.height / 2,
    token(theme, active ? "accent-soft" : "bg/raised"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    rect.height / 2,
    token(theme, active ? "action/primary" : "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    text,
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
    {
      size: fontSize,
      color: token(theme, active ? "action/primary" : "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
}

function drawWaitOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
): void {
  const rect = layout.overlayRect;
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
    theme.stroke.l2,
  );
  const centerX = rect.x + rect.width / 2;
  const titleY = rect.y + 24 + (layout.overlayTitleSize * 1.4) / 2;
  drawText(context, view.waitTitle, centerX, titleY, {
    size: layout.overlayTitleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });

  const chipFontSize = theme.typography.caption;
  const maxChipWidth = (rect.width - 48) / 2;
  const playerSize = fitFontSize(
    view.playerStatusLabel,
    chipFontSize,
    maxChipWidth - 20,
    14,
  );
  const aiSize = fitFontSize(
    view.aiStatusLabel,
    chipFontSize,
    maxChipWidth - 20,
    14,
  );
  const playerWidth = Math.min(
    maxChipWidth,
    Math.ceil(estimateTextWidth(view.playerStatusLabel, playerSize)) + 20,
  );
  const aiWidth = Math.min(
    maxChipWidth,
    Math.ceil(estimateTextWidth(view.aiStatusLabel, aiSize)) + 20,
  );
  const chipGap = 10;
  const chipsWidth = playerWidth + chipGap + aiWidth;
  const chipY = titleY + (layout.overlayTitleSize * 1.4) / 2 + 18;
  const chipHeight = Math.min(44, theme.touch.min);
  const playerChip: Rect = Object.freeze({
    x: centerX - chipsWidth / 2,
    y: chipY,
    width: playerWidth,
    height: chipHeight,
  });
  const aiChip: Rect = Object.freeze({
    x: playerChip.x + playerWidth + chipGap,
    y: chipY,
    width: aiWidth,
    height: chipHeight,
  });
  drawStatusChip(
    context,
    theme,
    playerChip,
    view.playerStatusLabel,
    view.playerLocked,
    playerSize,
  );
  drawStatusChip(
    context,
    theme,
    aiChip,
    view.aiStatusLabel,
    view.aiLocked,
    aiSize,
  );

  const hintY = chipY + chipHeight + 16 + (layout.overlayHintSize * 1.5) / 2;
  drawText(context, view.waitHint, centerX, hintY, {
    size: layout.overlayHintSize,
    color: token(theme, "text/secondary"),
    align: "center",
    baseline: "middle",
  });
}

function drawRevealSideBlock(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  side: RevealSideView,
  top: number,
  left: number,
  width: number,
  rowHeight: number,
  headingHeight: number,
): void {
  const sideColor =
    side.side === "player"
      ? token(theme, "ally/blue")
      : token(theme, "enemy/red");
  drawText(
    context,
    side.heading,
    left,
    top + headingHeight / 2,
    {
      size: layout.overlayHeadingSize,
      color: sideColor,
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  const rowsTop = top + headingHeight;
  const innerWidth = width - 16;
  side.rows.forEach((row, index) => {
    const rowY = rowsTop + index * rowHeight;
    if (index > 0) {
      context.save();
      context.fillStyle = token(theme, "line/list");
      context.fillRect(left, rowY, innerWidth, theme.stroke.l1);
      context.restore();
    }
    const centerY = rowY + rowHeight / 2;
    drawText(context, row.label, left, centerY, {
      size: layout.overlayRowSize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
    const labelWidth = estimateTextWidth(row.label, layout.overlayRowSize);
    const valueMaxWidth = Math.max(60, innerWidth - labelWidth - 12);
    const valueSize = fitFontSize(
      row.value,
      layout.overlayRowSize,
      valueMaxWidth,
      13,
    );
    drawText(context, row.value, left + innerWidth, centerY, {
      size: valueSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    });
  });
}

function drawRevealOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
): void {
  const rect = layout.overlayRect;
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
    theme.stroke.l2,
  );
  const centerX = rect.x + rect.width / 2;
  const titleHeight = layout.overlayTitleSize * 1.4;
  drawText(context, view.revealTitle, centerX, rect.y + 20 + titleHeight / 2, {
    size: layout.overlayTitleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });

  const panelLeft = rect.x + 20;
  const panelWidth = rect.width - 40;
  const rowHeight = Math.max(38, Math.round(layout.overlayRowSize * 1.9));
  const headingHeight = Math.max(
    30,
    Math.round(layout.overlayHeadingSize * 1.5),
  );
  const sideHeight = headingHeight + rowHeight * 3;
  const sidesTop = rect.y + 20 + titleHeight + 12;
  view.revealSides.forEach((side, index) => {
    const top = sidesTop + index * (sideHeight + 8);
    if (index > 0) {
      context.save();
      context.fillStyle = token(theme, "line/list");
      context.fillRect(panelLeft, top - 4, panelWidth, theme.stroke.l1);
      context.restore();
    }
    drawRevealSideBlock(
      context,
      theme,
      layout,
      side,
      top,
      panelLeft + 8,
      panelWidth,
      rowHeight,
      headingHeight,
    );
  });
  const noteY =
    sidesTop + view.revealSides.length * (sideHeight + 8) + layout.overlayHintSize / 2;
  drawText(context, view.privacyNote, centerX, noteY, {
    size: layout.overlayHintSize,
    color: token(theme, "text/secondary"),
    align: "center",
    baseline: "middle",
  });
}

function drawOps(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
): void {
  const ops = layout.opsRect;
  fillRoundedRect(
    context,
    ops.x,
    ops.y,
    ops.width,
    ops.height,
    0,
    token(theme, "bg/base"),
  );
  if (layout.stateId === REVEAL_STATE_IDS.wait) {
    drawText(
      context,
      view.waitOpLabel,
      LOGICAL_WIDTH / 2,
      ops.y + ops.height / 2,
      {
        size: view.stateId === null ? layout.overlayHintSize : theme.typography.body,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }
  drawButton(context, theme, {
    id: "reveal-skip",
    rect: layout.skipButtonRect,
    label: view.skipLabel,
    variant: "secondary",
    state: view.skipAllowed ? "normal" : "disabled",
  });
  drawText(
    context,
    view.autoHint,
    layout.autoHintX,
    layout.autoHintY,
    {
      size: layout.autoHintSize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    },
  );
}

function drawLockedCoverBase(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
): void {
  const field = layout.fieldRect;
  context.save();
  context.globalAlpha = 0.28;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(field.x, field.y, field.width, field.height);
  context.restore();
}

export type LockRevealPresentation = "page" | "modal";

export function drawLockRevealModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
  background?: () => void,
): void {
  if (background) {
    background();
  } else {
    context.save();
    context.fillStyle = token(theme, "bg/base");
    context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
    context.restore();
  }
  context.save();
  context.globalAlpha = context.globalAlpha * 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  if (layout.stateId === REVEAL_STATE_IDS.reveal) {
    drawRevealOverlay(context, theme, layout, view);
  } else {
    drawWaitOverlay(context, theme, layout, view);
  }
  const ops = layout.opsRect;
  if (layout.stateId === REVEAL_STATE_IDS.wait) {
    drawText(
      context,
      view.waitOpLabel,
      LOGICAL_WIDTH / 2,
      ops.y + ops.height / 2,
      {
        size: view.stateId === null ? layout.overlayHintSize : theme.typography.body,
        color: "#E7D5AC",
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }
  drawButton(context, theme, {
    id: "reveal-skip",
    rect: layout.skipButtonRect,
    label: view.skipLabel,
    variant: "secondary",
    state: view.skipAllowed ? "normal" : "disabled",
  });
  drawText(
    context,
    view.autoHint,
    layout.autoHintX,
    layout.autoHintY,
    {
      size: layout.autoHintSize,
      color: "#E7D5AC",
      align: "left",
      baseline: "middle",
    },
  );
}

export function drawLockReveal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LockRevealLayout,
  view: LockRevealView,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTopBar(context, theme, layout);
  drawBattlefield(context, theme, layout, view);
  drawLockedCoverBase(context, theme, layout);
  if (layout.stateId === REVEAL_STATE_IDS.reveal) {
    drawRevealOverlay(context, theme, layout, view);
  } else {
    drawWaitOverlay(context, theme, layout, view);
  }
  drawOps(context, theme, layout, view);
}

export type LockRevealHitTarget =
  | { readonly kind: "back" }
  | { readonly kind: "settings" }
  | { readonly kind: "skip-reveal" };

function pointInRect(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function hitTestLockReveal(
  layout: LockRevealLayout,
  x: number,
  y: number,
): LockRevealHitTarget | null {
  if (pointInRect(layout.backRect, x, y)) {
    return { kind: "back" };
  }
  if (pointInRect(layout.settingsRect, x, y)) {
    return { kind: "settings" };
  }
  if (
    layout.stateId === REVEAL_STATE_IDS.reveal &&
    hitTestButton(
      {
        id: "reveal-skip",
        rect: layout.skipButtonRect,
        label: REVEAL_SKIP_LABEL,
        variant: "secondary",
      },
      x,
      y,
    )
  ) {
    return { kind: "skip-reveal" };
  }
  return null;
}

export interface LockRevealStateEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: LockRevealStateId;
  readonly phase: LockRevealView["phase"];
  readonly round: number;
  readonly at: number;
}

export interface LockRevealBackEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: LockRevealStateId;
  readonly at: number;
  readonly source: "tap" | "system";
}

export interface LockRevealSettingsEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: LockRevealStateId;
  readonly at: number;
}

export interface LockRevealSkipEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: typeof REVEAL_STATE_IDS.reveal;
  readonly round: number;
  readonly at: number;
  readonly remainingMs: number;
}

export interface LockRevealEnterBattleEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: typeof REVEAL_STATE_IDS.reveal;
  readonly frameId: typeof REVEAL_STATE_IDS.reveal;
  readonly round: number;
  readonly at: number;
  readonly source: "auto";
}

export interface LockRevealExitConfirmedEvent {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly stateId: LockRevealStateId;
  readonly at: number;
  readonly result: MatchResult;
}

export interface LockRevealPageOptions {
  readonly controller: MatchController;
  readonly tables?: RevealTableRows;
  readonly app?: AppShell | null;
  readonly theme?: UiTheme;
  readonly preferences?: UiPreferences;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly autoLockAi?: boolean;
  readonly aiLockDelayMs?: number;
  readonly presentation?: LockRevealPresentation;
  readonly background?: (frame: RenderContext) => void;
  readonly onStateChange?: (event: LockRevealStateEvent) => void;
  readonly onBack?: (event: LockRevealBackEvent) => void;
  readonly onSettings?: (event: LockRevealSettingsEvent) => void;
  readonly onSkipReveal?: (event: LockRevealSkipEvent) => void;
  readonly onEnterBattle?: (event: LockRevealEnterBattleEvent) => void;
  readonly onExitConfirmed?: (event: LockRevealExitConfirmedEvent) => void;
}

export interface LockRevealPageState {
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly presentation: LockRevealPresentation;
  readonly stateId: LockRevealStateId;
  readonly phase: LockRevealView["phase"];
  readonly round: number;
  readonly roundsTotal: number;
  readonly chipText: string;
  readonly playerLocked: boolean;
  readonly aiLocked: boolean;
  readonly playerStatusLabel: string;
  readonly aiStatusLabel: string;
  readonly revealRemainingMs: number;
  readonly skipRequested: boolean;
  readonly enteredBattle: boolean;
  readonly lastAction: string | null;
  readonly seenStateIds: readonly LockRevealStateId[];
  readonly stateEvents: readonly LockRevealStateEvent[];
  readonly enterBattleEvents: readonly LockRevealEnterBattleEvent[];
  readonly view: LockRevealView;
  readonly safeArea: SafeAreaInsets;
  readonly layout: LockRevealLayout;
}

export interface LockRevealPage extends Page {
  getState(): LockRevealPageState;
  requestExit(source: "tap" | "system"): void;
}

export function createLockRevealPage(
  options: LockRevealPageOptions,
): LockRevealPage {
  const now = options.now ?? Date.now;
  const app = options.app ?? null;
  const theme = options.theme ?? createTheme(options.preferences);
  const tables = options.tables ?? {};
  const controller = options.controller;
  const autoLockAi = options.autoLockAi !== false;
  const presentation: LockRevealPresentation = options.presentation ?? "page";
  const requestedDelay = options.aiLockDelayMs ?? REVEAL_DEFAULT_AI_LOCK_DELAY_MS;
  const aiLockDelayMs = Number.isFinite(requestedDelay)
    ? Math.max(0, requestedDelay)
    : REVEAL_DEFAULT_AI_LOCK_DELAY_MS;

  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let entered = false;
  let lastNow = now();
  let lockWaitStartedAt: number | null = null;
  let lastAction: string | null = null;
  let skipRequested = false;
  let enteredBattle = false;
  let exitConfirmOpen = false;
  let lastView: LockRevealView | null = null;
  let lastStateId: LockRevealStateId | null = null;
  const seenStateIds: LockRevealStateId[] = [];
  const stateEvents: LockRevealStateEvent[] = [];
  const enterBattleEvents: LockRevealEnterBattleEvent[] = [];

  const buildViewAt = (at: number): LockRevealView => {
    const snapshot = controller.getState(at);
    const view = buildLockRevealView(snapshot, tables);
    if (view.stateId !== null) {
      lastView = view;
      lastStateId = view.stateId;
    }
    return view;
  };

  const currentView = (at: number): LockRevealView => {
    const view = buildViewAt(at);
    if (view.stateId !== null) return view;
    if (lastView !== null) return lastView;
    return view;
  };

  const currentLayout = (view: LockRevealView): LockRevealLayout => {
    const stateId = view.stateId ?? lastStateId ?? REVEAL_STATE_IDS.wait;
    return computeLockRevealLayout(
      theme,
      { stateId, chipText: view.chipText },
      { safeTop: safeArea.topStart, safeBottom: safeArea.bottomSafe, logicalHeight: safeArea.logicalHeight, capsule: safeArea.capsule },
    );
  };

  const recordStateEvent = (
    view: LockRevealView,
    at: number,
  ): LockRevealStateId | null => {
    const stateId = view.stateId;
    if (stateId === null) return null;
    if (seenStateIds[seenStateIds.length - 1] !== stateId) {
      seenStateIds.push(stateId);
      const event: LockRevealStateEvent = Object.freeze({
        pageId: REVEAL_PAGE_ID,
        screenId: REVEAL_SCREEN_ID,
        stateId,
        phase: view.phase,
        round: view.round,
        at,
      });
      stateEvents.push(event);
      options.onStateChange?.(event);
    }
    return stateId;
  };

  const emitEnterBattleIfNeeded = (
    at: number,
    transitions: readonly {
      readonly from: string;
      readonly to: string;
      readonly at: number;
      readonly round: number;
    }[],
  ): void => {
    if (enteredBattle) return;
    const battleTransition = [...transitions]
      .reverse()
      .find((entry) => entry.from === "reveal" && entry.to === "battle");
    if (!battleTransition) return;
    enteredBattle = true;
    lastAction = "enter-battle-auto";
    const snapshot = controller.getState(at);
    const event: LockRevealEnterBattleEvent = Object.freeze({
      pageId: REVEAL_PAGE_ID,
      screenId: REVEAL_SCREEN_ID,
      stateId: REVEAL_STATE_IDS.reveal,
      frameId: REVEAL_STATE_IDS.reveal,
      round: battleTransition.round ?? snapshot.round,
      at: battleTransition.at,
      source: "auto",
    });
    enterBattleEvents.push(event);
    options.onEnterBattle?.(event);
  };

  const resolveLockWaitStartedAt = (
    snapshot: ReturnType<MatchController["getState"]>,
    fallback: number,
  ): number => {
    for (let index = snapshot.transitions.length - 1; index >= 0; index -= 1) {
      const entry = snapshot.transitions[index];
      if (entry.to === "lock_wait") return entry.at;
    }
    return fallback;
  };

  const tick = (at: number): void => {
    const effective = Math.max(at, lastNow);
    lastNow = effective;
    controller.update(effective);
    let snapshot = controller.getState(effective);
    if (snapshot.phase === "lock_wait") {
      if (lockWaitStartedAt === null) {
        lockWaitStartedAt = resolveLockWaitStartedAt(snapshot, effective);
      }
    } else {
      lockWaitStartedAt = null;
    }
    if (
      autoLockAi &&
      snapshot.phase === "lock_wait" &&
      !snapshot.aiLocked &&
      lockWaitStartedAt !== null &&
      effective - lockWaitStartedAt >= aiLockDelayMs
    ) {
      const locked = controller.lock("ai", effective);
      if (locked.ok) {
        lastAction = "ai-lock";
        controller.update(effective);
        snapshot = controller.getState(effective);
      }
    }
    const view = buildViewAt(effective);
    recordStateEvent(view, effective);
    emitEnterBattleIfNeeded(effective, snapshot.transitions);
    if (view.stateId === REVEAL_STATE_IDS.wait) {
      lastView = view;
    }
  };

  const requestExit = (source: "tap" | "system"): void => {
    const at = Math.max(now(), lastNow);
    lastNow = at;
    const view = currentView(at);
    const stateId = view.stateId ?? lastStateId ?? REVEAL_STATE_IDS.wait;
    lastAction = "request-exit";
    const backEvent: LockRevealBackEvent = Object.freeze({
      pageId: REVEAL_PAGE_ID,
      screenId: REVEAL_SCREEN_ID,
      stateId,
      at,
      source,
    });
    options.onBack?.(backEvent);
    if (!app) return;
    if (exitConfirmOpen) return;
    exitConfirmOpen = true;
    openExitConfirm(app, theme, {
      remainingSeconds: () => {
        const current = Math.max(now(), lastNow);
        const snapshot = controller.getState(current);
        return Math.max(0, Math.ceil(snapshot.remainingMs / 1000));
      },
      onResolve(event: ConfirmResolveEvent) {
        exitConfirmOpen = false;
        if (event.kind !== "confirm") {
          lastAction = "exit-canceled";
          return;
        }
        const currentAt = Math.max(now(), lastNow);
        lastNow = currentAt;
        const abortResult = controller.abort("quit", currentAt);
        lastAction = "exit-confirmed";
        if (abortResult.ok) {
          const exitEvent: LockRevealExitConfirmedEvent = Object.freeze({
            pageId: REVEAL_PAGE_ID,
            screenId: REVEAL_SCREEN_ID,
            stateId: lastStateId ?? stateId,
            at: currentAt,
            result: abortResult.result,
          });
          options.onExitConfirmed?.(exitEvent);
        }
        if (app.getState().currentPageId === REVEAL_PAGE_ID) {
          app.popPage();
        }
      },
    });
  };

  const page: LockRevealPage = {
    id: REVEAL_PAGE_ID,
    onEnter() {
      if (!entered) {
        entered = true;
        tick(now());
      }
    },
    update(_deltaMs: number, at: number) {
      tick(at);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const view = currentView(frame.now);
      const layout = currentLayout(view);
      if (presentation === "modal") {
        if (layout.stateId === REVEAL_STATE_IDS.wait) {
          options.background?.(frame);
          return;
        }
        drawLockRevealModal(
          frame.context,
          theme,
          layout,
          view,
          options.background ? () => options.background!(frame) : undefined,
        );
        return;
      }
      drawLockReveal(frame.context, theme, layout, view);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") return false;
      tick(now());
      const view = currentView(lastNow);
      const layout = currentLayout(view);
      const hit = hitTestLockReveal(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "back") {
        if (presentation === "modal") return true;
        requestExit("tap");
        return true;
      }
      if (hit.kind === "settings") {
        if (presentation === "modal") return true;
        const stateId = view.stateId ?? lastStateId ?? REVEAL_STATE_IDS.wait;
        lastAction = "settings";
        options.onSettings?.(
          Object.freeze({
            pageId: REVEAL_PAGE_ID,
            screenId: REVEAL_SCREEN_ID,
            stateId,
            at: lastNow,
          }),
        );
        return true;
      }
      if (hit.kind === "skip-reveal" && layout.stateId === REVEAL_STATE_IDS.reveal) {
        if (skipRequested) return true;
        skipRequested = true;
        lastAction = "skip-reveal";
        options.onSkipReveal?.(
          Object.freeze({
            pageId: REVEAL_PAGE_ID,
            screenId: REVEAL_SCREEN_ID,
            stateId: REVEAL_STATE_IDS.reveal,
            round: view.round,
            at: lastNow,
            remainingMs: view.revealRemainingMs,
          }),
        );
        return true;
      }
      return true;
    },
    handleBack() {
      tick(now());
      requestExit("system");
      return true;
    },
    getState(): LockRevealPageState {
      const view = currentView(lastNow);
      const layout = currentLayout(view);
      const stateId = view.stateId ?? lastStateId ?? REVEAL_STATE_IDS.wait;
      return Object.freeze({
        pageId: REVEAL_PAGE_ID,
        screenId: REVEAL_SCREEN_ID,
        presentation,
        stateId,
        phase: view.phase,
        round: view.round,
        roundsTotal: view.roundsTotal,
        chipText: view.chipText,
        playerLocked: view.playerLocked,
        aiLocked: view.aiLocked,
        playerStatusLabel: view.playerStatusLabel,
        aiStatusLabel: view.aiStatusLabel,
        revealRemainingMs: view.revealRemainingMs,
        skipRequested,
        enteredBattle,
        lastAction,
        seenStateIds: Object.freeze([...seenStateIds]),
        stateEvents: Object.freeze([...stateEvents]),
        enterBattleEvents: Object.freeze([...enterBattleEvents]),
        view,
        safeArea,
        layout,
      });
    },
    requestExit,
  };

  const initialSnapshot = controller.getState(now());
  if (initialSnapshot.phase === "lock_wait") {
    lockWaitStartedAt = resolveLockWaitStartedAt(initialSnapshot, lastNow);
  }
  const initialStateId = resolveLockRevealStateId(initialSnapshot.phase);
  if (initialStateId !== null) {
    lastStateId = initialStateId;
    lastView = buildLockRevealView(initialSnapshot, tables);
  }
  return page;
}

export interface OpenLockRevealPageOptions extends LockRevealPageOptions {
  readonly app: AppShell;
}

export function openLockRevealPage(
  app: AppShell,
  options: OpenLockRevealPageOptions,
): LockRevealPage {
  const page = createLockRevealPage({ ...options, app });
  app.pushPage(page);
  return page;
}

export { REVEAL_AI_HEADING, REVEAL_PLAYER_HEADING, REVEAL_TITLE };
