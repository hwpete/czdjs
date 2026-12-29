import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import {
  settlementInputFromMatchResult,
} from "../../core/meta/index.ts";
import type {
  MatchResultLike,
  MetaSettlementResult,
  MetaService,
  WallRatios,
} from "../../core/meta/index.ts";
import {
  RESULT_ABORT_KEEP_TEXT,
  RESULT_ABORT_NO_REWARD_TEXT,
  RESULT_DETAIL_CLOSE_LABEL,
  RESULT_DETAIL_HINT,
  RESULT_DETAIL_OPEN_LABEL,
  RESULT_ENEMY_WALL_LABEL,
  RESULT_MISSING_MATCH_ID_TEXT,
  RESULT_NO_REWARD_TEXT,
  RESULT_PAGE_ID,
  RESULT_PLAYER_WALL_LABEL,
  RESULT_SCREEN_ID,
  RESULT_SETTLEMENT_FAILED_TEXT,
  RESULT_STATE_IDS,
  RESULT_UNLOCK_ACK_LABEL,
  RESULT_UNLOCK_CLOSE_LABEL,
  RESULT_UNLOCK_DEX_LABEL,
  RESULT_UNLOCK_DIALOG_TITLE,
  RESULT_UNLOCK_LINK_LABEL,
  RESULT_UNLOCK_REMAINING_PREFIX,
  RESULT_UNLOCK_SKIP_LABEL,
  RESULT_WALL_HEADING,
  RESULT_WALL_MISSING_TEXT,
  acknowledgeResultUnlock,
  buildResultView,
  skipResultUnlocks,
} from "../../core/result/index.ts";
import type {
  ResultDetailSource,
  ResultRewardRowView,
  ResultUnlockView,
  ResultView,
  ResultWallsInput,
  ResultStateId,
} from "../../core/result/index.ts";
import { easeOutCubic } from "../../app/motion.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton } from "../ui/button.ts";
import {
  drawUiFramedPanel,
  drawUiIcon,
  drawUiNineSlice,
} from "../ui/assets.ts";
import {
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
import { BASE_MOTION_MS, createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export const RESULT_CONTENT_PADDING = 16;
export const RESULT_TITLE_HEIGHT = 72;
export const RESULT_CHIP_HEIGHT = 44;
export const RESULT_WALL_PANEL_HEIGHT = 136;
export const RESULT_WALL_MISSING_HEIGHT = 72;
export const RESULT_REPLAY_BUTTON_HEIGHT = 96;
export const RESULT_HOME_BUTTON_HEIGHT = 88;
export const RESULT_BUTTON_GAP = 12;
export const RESULT_UNLOCK_LINK_HEIGHT = 66;
export const RESULT_BONUS_ROW_HEIGHT = 88;
export const RESULT_TOKEN_ROW_HEIGHT = 64;
export const RESULT_BONUS_INFO_HIT = 88;
export const RESULT_DETAIL_TOGGLE_HEIGHT = 88;
export const RESULT_UNLOCK_DIALOG_WIDTH = 650;
export const RESULT_UNLOCK_DIALOG_HEIGHT = 660;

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

export interface ResultRewardRowLayout {
  readonly rect: Rect;
  readonly glyphRect: Rect;
  readonly nameX: number;
  readonly nameY: number;
  readonly subX: number;
  readonly subY: number;
}

export interface ResultDetailRowLayout {
  readonly rect: Rect;
  readonly label: string;
  readonly valueText: string;
}

export interface ResultLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly detailExpanded?: boolean;
  readonly bonusInfoOpen?: boolean;
}

export interface ResultLayout {
  readonly screenId: typeof RESULT_SCREEN_ID;
  readonly stateId: ResultStateId;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly detailExpanded: boolean;
  readonly bonusInfoOpen: boolean;
  readonly contentX: number;
  readonly contentWidth: number;
  readonly titleRect: Rect;
  readonly titleFontSize: number;
  readonly chipRect: Rect;
  readonly chipText: string;
  readonly chipFontSize: number;
  readonly wallPanelRect: Rect;
  readonly wallHeadingRect: Rect;
  readonly wallRightTextRect: Rect | null;
  readonly wallRowRects: readonly Rect[];
  readonly rewardPanelRect: Rect;
  readonly rewardHeadingRect: Rect;
  readonly rewardHeadingText: string;
  readonly firstWinChipRect: Rect | null;
  readonly rewardRowLayouts: readonly ResultRewardRowLayout[];
  readonly rewardEmptyRect: Rect | null;
  readonly tokenRowRect: Rect | null;
  readonly unlockLinkRect: Rect | null;
  readonly bonusRowRect: Rect | null;
  readonly bonusTextRect: Rect | null;
  readonly bonusInfoVisualRect: Rect | null;
  readonly bonusInfoHitRect: Rect | null;
  readonly bonusTooltipRect: Rect | null;
  readonly detailToggleRect: Rect;
  readonly detailToggleTextRect: Rect;
  readonly detailPanelRect: Rect | null;
  readonly detailRowLayouts: readonly ResultDetailRowLayout[];
  readonly replayButtonRect: Rect;
  readonly homeButtonRect: Rect;
  readonly unlocksDialogRect: Rect;
  readonly unlockAckRect: Rect;
  readonly unlockSkipRect: Rect;
  readonly unlockDexRect: Rect;
  readonly unlockCloseRect: Rect;
}

function computeNonWinLines(view: ResultView): readonly string[] {
  if (view.outcomeLabel === "abort") {
    return Object.freeze([
      view.noRewardText ?? RESULT_ABORT_NO_REWARD_TEXT,
      view.abortKeepText ?? RESULT_ABORT_KEEP_TEXT,
    ]);
  }
  const lines: string[] = [view.noRewardText ?? RESULT_NO_REWARD_TEXT];
  for (const line of view.failureLines) lines.push(line);
  return Object.freeze(lines);
}

export function computeResultLayout(
  theme: UiTheme,
  view: ResultView,
  options: ResultLayoutOptions = {},
): ResultLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const largeText = theme.preferences.largeText;
  const detailExpanded = options.detailExpanded === true;
  const bonusInfoOpen = options.bonusInfoOpen === true;
  const contentX = RESULT_CONTENT_PADDING;
  const contentWidth = LOGICAL_WIDTH - RESULT_CONTENT_PADDING * 2;
  let y = safeTop + 8;

  const titleFontSize = largeText ? 60 : 56;
  const titleRect = rect(contentX, y, contentWidth, RESULT_TITLE_HEIGHT);
  y += RESULT_TITLE_HEIGHT + 2;

  const chipFontSize = fitFontSize(view.chipText, largeText ? 22 : 20, contentWidth - 48, 14);
  const chipWidth = Math.min(
    contentWidth,
    Math.ceil(estimateTextWidth(view.chipText, chipFontSize)) + 40,
  );
  const chipRect = rect(
    (LOGICAL_WIDTH - chipWidth) / 2,
    y,
    chipWidth,
    RESULT_CHIP_HEIGHT,
  );
  y += RESULT_CHIP_HEIGHT + 12;

  const wallPanelHeight = view.hasWalls
    ? RESULT_WALL_PANEL_HEIGHT
    : RESULT_WALL_MISSING_HEIGHT;
  const wallPanelRect = rect(contentX, y, contentWidth, wallPanelHeight);
  const wallHeadingRect = rect(contentX + 16, y + 8, 160, 30);
  const wallRightTextRect =
    view.keyFormationsText !== null
      ? rect(contentX + 176, y + 8, contentWidth - 192, 30)
      : null;
  const wallRowRects: Rect[] = [];
  if (view.hasWalls) {
    wallRowRects.push(rect(contentX + 16, y + 44, contentWidth - 32, 38));
    wallRowRects.push(rect(contentX + 16, y + 86, contentWidth - 32, 38));
  }
  y += wallPanelHeight + 12;

  const isWin = view.rewardVisible;
  const headingFontSize = largeText ? 26 : 24;
  const headingHeight = largeText ? 36 : 34;
  const rewardRowHeight = largeText ? 68 : 66;
  const rewardGlyphSize = largeText ? 48 : 52;
  const tokenRowHeight = view.tokenAwardVisible ? RESULT_TOKEN_ROW_HEIGHT : 0;
  const rewardShowBonus =
    isWin &&
    !view.duplicate &&
    (view.rewardRows.length > 0 || view.poolExhausted);
  const rewardHasUnlockLink = isWin && view.hasUnlocks;
  const footerHeight =
    tokenRowHeight +
    (rewardHasUnlockLink ? RESULT_UNLOCK_LINK_HEIGHT : 0) +
    (rewardShowBonus ? RESULT_BONUS_ROW_HEIGHT : 0);

  let rewardPanelHeight: number;
  if (isWin) {
    const rowsHeight =
      view.rewardRows.length > 0
        ? view.rewardRows.length * rewardRowHeight
        : 46;
    rewardPanelHeight =
      12 + headingHeight + rowsHeight + footerHeight + 12;
  } else {
    const lines = computeNonWinLines(view);
    const lineHeight = largeText ? 30 : 28;
    rewardPanelHeight =
      12 + headingHeight + tokenRowHeight + lines.length * lineHeight + 12;
  }
  const rewardPanelRect = rect(
    contentX,
    y,
    contentWidth,
    rewardPanelHeight,
  );
  const rewardHeadingRect = rect(
    contentX + 16,
    y + 12,
    contentWidth - 32,
    headingHeight,
  );
  const firstWinChipRect =
    isWin && view.firstWinChipText !== null
      ? (() => {
          const size = 18;
          const width = Math.min(
            Math.ceil(estimateTextWidth(view.firstWinChipText, size)) + 24,
            200,
          );
          return rect(
            contentX + contentWidth - 16 - width,
            y + 12 + (headingHeight - 32) / 2,
            width,
            32,
          );
        })()
      : null;

  const rewardRowLayouts: ResultRewardRowLayout[] = [];
  let rewardEmptyRect: Rect | null = null;
  const rowsStartY = y + 12 + headingHeight;
  if (isWin && view.rewardRows.length > 0) {
    for (let index = 0; index < view.rewardRows.length; index += 1) {
      const rowY = rowsStartY + index * rewardRowHeight;
      const rowRect = rect(contentX + 12, rowY, contentWidth - 24, rewardRowHeight);
      const glyphRect = rect(
        rowRect.x,
        rowY + (rewardRowHeight - rewardGlyphSize) / 2,
        rewardGlyphSize,
        rewardGlyphSize,
      );
      rewardRowLayouts.push(
        Object.freeze({
          rect: rowRect,
          glyphRect,
          nameX: glyphRect.x + glyphRect.width + 12,
          nameY: rowY + rewardRowHeight / 2 - 14,
          subX: glyphRect.x + glyphRect.width + 12,
          subY: rowY + rewardRowHeight / 2 + 10,
        }),
      );
    }
  } else if (isWin) {
    rewardEmptyRect = rect(
      contentX + 16,
      rowsStartY,
      contentWidth - 32,
      rewardRowHeight,
    );
  }
  let footerY = rowsStartY +
    (isWin && view.rewardRows.length > 0
      ? view.rewardRows.length * rewardRowHeight
      : 46);
  let tokenRowRect: Rect | null = null;
  if (view.tokenAwardVisible) {
    if (!isWin) {
      tokenRowRect = rect(
        contentX + 12,
        rowsStartY,
        contentWidth - 24,
        tokenRowHeight,
      );
    } else {
      tokenRowRect = rect(
        contentX + 12,
        footerY,
        contentWidth - 24,
        tokenRowHeight,
      );
      footerY += tokenRowHeight;
    }
  }
  const unlockLinkRect = rewardHasUnlockLink
    ? rect(contentX + 12, footerY, contentWidth - 24, RESULT_UNLOCK_LINK_HEIGHT)
    : null;
  if (rewardHasUnlockLink) footerY += RESULT_UNLOCK_LINK_HEIGHT;
  const bonusRowRect = rewardShowBonus
    ? rect(contentX + 12, footerY, contentWidth - 24, RESULT_BONUS_ROW_HEIGHT)
    : null;
  const bonusTextRect = bonusRowRect
    ? rect(
        bonusRowRect.x,
        bonusRowRect.y,
        Math.max(80, bonusRowRect.width - RESULT_BONUS_INFO_HIT),
        bonusRowRect.height,
      )
    : null;
  const bonusInfoHitRect = bonusRowRect
    ? rect(
        bonusRowRect.x + bonusRowRect.width - RESULT_BONUS_INFO_HIT,
        bonusRowRect.y,
        RESULT_BONUS_INFO_HIT,
        RESULT_BONUS_INFO_HIT,
      )
    : null;
  const bonusInfoVisualRect = bonusInfoHitRect
    ? rect(
        bonusInfoHitRect.x + (RESULT_BONUS_INFO_HIT - 40) / 2,
        bonusInfoHitRect.y + (RESULT_BONUS_INFO_HIT - 40) / 2,
        40,
        40,
      )
    : null;
  let bonusTooltipRect: Rect | null = null;
  if (bonusInfoOpen && bonusRowRect) {
    const width = contentWidth - 24;
    const height = 56;
    const tooltipY = Math.max(
      rewardPanelRect.y + 4,
      bonusRowRect.y - 8 - height,
    );
    bonusTooltipRect = rect(contentX + 12, tooltipY, width, height);
  }
  y += rewardPanelHeight + 6;

  const detailToggleRect = rect(
    contentX,
    y,
    contentWidth,
    RESULT_DETAIL_TOGGLE_HEIGHT,
  );
  const detailToggleTextRect = rect(
    contentX + 8,
    y + 22,
    contentWidth - 16,
    RESULT_DETAIL_TOGGLE_HEIGHT - 44,
  );
  y += RESULT_DETAIL_TOGGLE_HEIGHT;

  const homeY = logicalHeight - safeBottom - 16 - RESULT_HOME_BUTTON_HEIGHT;
  const homeButtonRect = rect(
    contentX,
    homeY,
    contentWidth,
    RESULT_HOME_BUTTON_HEIGHT,
  );
  const replayY = homeY - RESULT_BUTTON_GAP - RESULT_REPLAY_BUTTON_HEIGHT;
  const replayButtonRect = rect(
    contentX,
    replayY,
    contentWidth,
    RESULT_REPLAY_BUTTON_HEIGHT,
  );

  let detailPanelRect: Rect | null = null;
  const detailRowLayouts: ResultDetailRowLayout[] = [];
  const detailRows = view.detailRows;
  if (detailExpanded) {
    const available = Math.max(0, replayY - 12 - y);
    const detailRowHeight = largeText ? 36 : 34;
    const padding = 8;
    const desired =
      padding * 2 +
      Math.max(1, detailRows.length) * detailRowHeight;
    const panelHeight = Math.min(desired, Math.max(0, available));
    detailPanelRect = rect(contentX, y, contentWidth, panelHeight);
    const count = detailRows.length;
    for (let index = 0; index < count; index += 1) {
      const rowY = y + padding + index * detailRowHeight;
      if (rowY + detailRowHeight > y + panelHeight) break;
      const row = detailRows[index];
      detailRowLayouts.push(
        Object.freeze({
          rect: rect(contentX + 16, rowY, contentWidth - 32, detailRowHeight),
          label: row.label,
          valueText: row.valueText,
        }),
      );
    }
  }

  const dialogWidth = Math.min(RESULT_UNLOCK_DIALOG_WIDTH, LOGICAL_WIDTH - 100);
  const dialogHeight = Math.min(
    RESULT_UNLOCK_DIALOG_HEIGHT,
    logicalHeight - safeTop - safeBottom - 24,
  );
  const dialogY = Math.max(
    safeTop + 12,
    Math.min(
      (logicalHeight - dialogHeight) / 2,
      logicalHeight - safeBottom - 12 - dialogHeight,
    ),
  );
  const unlocksDialogRect = rect(
    (LOGICAL_WIDTH - dialogWidth) / 2,
    dialogY,
    dialogWidth,
    dialogHeight,
  );
  const buttonX = unlocksDialogRect.x + 40;
  const buttonWidth = dialogWidth - 80;
  const buttonHeight = 88;
  const buttonGap = 10;
  const dexY = unlocksDialogRect.y + dialogHeight - 20 - buttonHeight;
  const ackY = dexY - buttonGap - buttonHeight;
  const unlockAckRect = rect(buttonX, ackY, buttonWidth, buttonHeight);
  const unlockDexRect = rect(buttonX, dexY, buttonWidth, buttonHeight);
  const unlockCloseRect = rect(
    unlocksDialogRect.x + dialogWidth - 8 - 88,
    unlocksDialogRect.y + 8,
    88,
    88,
  );
  const unlockSkipRect = unlockCloseRect;

  return Object.freeze({
    screenId: RESULT_SCREEN_ID,
    stateId: view.stateId,
    safeTop,
    safeBottom,
    logicalHeight,
    detailExpanded,
    bonusInfoOpen,
    contentX,
    contentWidth,
    titleRect,
    titleFontSize,
    chipRect,
    chipText: view.chipText,
    chipFontSize,
    wallPanelRect,
    wallHeadingRect,
    wallRightTextRect,
    wallRowRects: Object.freeze(wallRowRects),
    rewardPanelRect,
    rewardHeadingRect,
    rewardHeadingText: view.rewardHeading,
    firstWinChipRect,
    rewardRowLayouts: Object.freeze(rewardRowLayouts),
    rewardEmptyRect,
    tokenRowRect,
    unlockLinkRect,
    bonusRowRect,
    bonusTextRect,
    bonusInfoVisualRect,
    bonusInfoHitRect,
    bonusTooltipRect,
    detailToggleRect,
    detailToggleTextRect,
    detailPanelRect,
    detailRowLayouts: Object.freeze(detailRowLayouts),
    replayButtonRect,
    homeButtonRect,
    unlocksDialogRect,
    unlockAckRect,
    unlockSkipRect,
    unlockDexRect,
    unlockCloseRect,
  });
}

export type ResultHitTarget =
  | { readonly type: "replay" }
  | { readonly type: "home" }
  | { readonly type: "detail-toggle" }
  | { readonly type: "unlock-link" }
  | { readonly type: "bonus-info" }
  | { readonly type: "unlock-ack" }
  | { readonly type: "unlock-skip" }
  | { readonly type: "unlock-dex" }
  | { readonly type: "unlock-close" };

export function hitTestResult(
  layout: ResultLayout,
  x: number,
  y: number,
  options: { readonly unlocksOpen?: boolean } = {},
): ResultHitTarget | null {
  if (options.unlocksOpen === true) {
    if (inside(layout.unlockCloseRect, x, y)) return { type: "unlock-close" };
    if (inside(layout.unlockAckRect, x, y)) return { type: "unlock-ack" };
    if (inside(layout.unlockDexRect, x, y)) return { type: "unlock-dex" };
    return null;
  }
  if (inside(layout.replayButtonRect, x, y)) return { type: "replay" };
  if (inside(layout.homeButtonRect, x, y)) return { type: "home" };
  if (inside(layout.detailToggleRect, x, y)) return { type: "detail-toggle" };
  if (layout.unlockLinkRect !== null && inside(layout.unlockLinkRect, x, y)) {
    return { type: "unlock-link" };
  }
  if (layout.bonusInfoHitRect !== null && inside(layout.bonusInfoHitRect, x, y)) {
    return { type: "bonus-info" };
  }
  return null;
}

export interface ResultUiState {
  readonly detailExpanded?: boolean;
  readonly bonusInfoOpen?: boolean;
  readonly unlocksOpen?: boolean;
  readonly activeUnlocks?: readonly ResultUnlockView[];
}

function drawWallPanel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
): void {
  const panel = layout.wallPanelRect;
  const panelSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "detail_sheet_9slice",
    panel,
  );
  if (!panelSkinned) {
    fillRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "bg/raised"));
    strokeRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "line/strong"), theme.stroke.l1);
  }
  drawText(context, RESULT_WALL_HEADING, layout.wallHeadingRect.x, layout.wallHeadingRect.y + 15, {
    size: theme.preferences.largeText ? 24 : 22,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  if (layout.wallRightTextRect !== null && view.keyFormationsText !== null) {
    const text = `关键成阵：${view.keyFormationsText}`;
    const size = fitFontSize(
      text,
      theme.preferences.largeText ? 18 : 17,
      layout.wallRightTextRect.width,
      12,
    );
    drawText(context, text, layout.wallRightTextRect.x + layout.wallRightTextRect.width, layout.wallRightTextRect.y + 15, {
      size,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
  }
  if (!view.hasWalls) {
    drawText(context, RESULT_WALL_MISSING_TEXT, panel.x + panel.width / 2, panel.y + 46, {
      size: 20,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    });
    return;
  }
  for (let index = 0; index < view.walls.length; index += 1) {
    const wall = view.walls[index];
    const row = layout.wallRowRects[index];
    if (!wall || !row) continue;
    const color =
      wall.side === "player"
        ? token(theme, "ally/blue")
        : token(theme, "enemy/red");
    const centerY = row.y + row.height / 2;
    const label = wall.side === "player" ? RESULT_PLAYER_WALL_LABEL : RESULT_ENEMY_WALL_LABEL;
    drawText(context, label, row.x, centerY, {
      size: 22,
      color,
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    const hpText = `${wall.label === label ? "" : ""}${wall.hpText}`;
    const hpX = row.x + 34;
    drawText(context, wall.hpText, hpX, centerY, {
      size: 22,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    void hpText;
    const percentWidth = Math.ceil(estimateTextWidth(wall.percentText, 18)) + 8;
    const trackX = hpX + Math.max(64, estimateTextWidth(wall.hpText, 22)) + 12;
    const trackRight = row.x + row.width - percentWidth;
    const trackWidth = Math.max(20, trackRight - trackX);
    const trackHeight = 14;
    const trackY = centerY - trackHeight / 2;
    fillRoundedRect(context, trackX, trackY, trackWidth, trackHeight, 3, token(theme, "bg/raised2"));
    if (wall.ratio > 0) {
      fillRoundedRect(
        context,
        trackX,
        trackY,
        Math.max(4, trackWidth * wall.ratio),
        trackHeight,
        3,
        color,
      );
    }
    strokeRoundedRect(context, trackX, trackY, trackWidth, trackHeight, 3, token(theme, "line/strong"), theme.stroke.l1);
    drawText(context, wall.percentText, row.x + row.width, centerY, {
      size: 18,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    });
  }
}

function drawRewardRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layoutForRow: ResultRewardRowLayout,
  row: ResultRewardRowView,
): void {
  const glyph = layoutForRow.glyphRect;
  const iconDrawn = drawUiIcon(
    context,
    "ico_fragment_unlock",
    row.state === "owned"
      ? "state_owned"
      : row.state === "unlockable"
        ? "state_unlockable"
        : "state_locked",
    glyph.x + glyph.width / 2,
    glyph.y + glyph.height / 2,
    38,
  );
  if (!iconDrawn) {
    fillRoundedRect(context, glyph.x, glyph.y, glyph.width, glyph.height, 4, token(theme, "bg/raised2"));
    strokeRoundedRect(context, glyph.x, glyph.y, glyph.width, glyph.height, 4, token(theme, "line/list"), theme.stroke.l1);
    drawText(context, row.glyph, glyph.x + glyph.width / 2, glyph.y + glyph.height / 2, {
      size: 28,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
  }
  const nameText = `${row.name}碎片 ${row.countText}`;
  const nameSize = fitFontSize(
    nameText,
    theme.preferences.largeText ? 24 : 22,
    layoutForRow.rect.width - glyph.width - 24,
    14,
  );
  drawText(context, nameText, layoutForRow.nameX, layoutForRow.nameY, {
    size: nameSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  const subText = `进度 ${row.progressText} · ${row.stateText}`;
  const subColor =
    row.state === "locked"
      ? token(theme, "text/secondary")
      : row.state === "unlockable"
        ? token(theme, "action/primary")
        : token(theme, "sem/success");
  drawText(context, subText, layoutForRow.subX, layoutForRow.subY, {
    size: 18,
    color: subColor,
    align: "left",
    baseline: "middle",
  });
}

function drawTokenAwardRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
): void {
  const row = layout.tokenRowRect;
  if (
    row === null ||
    !view.tokenAwardVisible ||
    view.tokenAwardText === null ||
    view.tokenBalanceText === null
  ) {
    return;
  }
  fillRoundedRect(
    context,
    row.x,
    row.y,
    row.width,
    row.height,
    4,
    token(theme, "bg/selected"),
  );
  strokeRoundedRect(
    context,
    row.x,
    row.y,
    row.width,
    row.height,
    4,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  const baseSize = theme.preferences.largeText ? 22 : 20;
  const maxHalf = Math.max(80, row.width / 2 - 20);
  const earnedSize = fitFontSize(view.tokenAwardText, baseSize, maxHalf, 13);
  const balanceSize = fitFontSize(view.tokenBalanceText, baseSize, maxHalf, 13);
  drawText(context, view.tokenAwardText, row.x + 12, row.y + row.height / 2, {
    size: earnedSize,
    color: token(theme, "action/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  drawText(
    context,
    view.tokenBalanceText,
    row.x + row.width - 12,
    row.y + row.height / 2,
    {
      size: balanceSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
}

function drawRewardPanel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
): void {
  const panel = layout.rewardPanelRect;
  const rewardSkinned = drawUiFramedPanel(
    context,
    "comp_result_reward_card",
    view.rewardVisible ? "win" : "nonwin",
    panel,
    {
      inset: 18,
      background: token(theme, "bg/raised"),
      gradient: [
        { at: 0, color: token(theme, "bg/raised2") },
        { at: 0.25, color: token(theme, "bg/raised") },
        { at: 1, color: token(theme, "bg/base") },
      ],
    },
  );
  if (!rewardSkinned) {
    fillRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "bg/raised"));
    strokeRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "line/strong"), theme.stroke.l1);
  }
  const headingSize = theme.preferences.largeText ? 26 : 24;
  drawText(context, view.rewardHeading, layout.rewardHeadingRect.x, layout.rewardHeadingRect.y + layout.rewardHeadingRect.height / 2, {
    size: headingSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  if (layout.firstWinChipRect !== null && view.firstWinChipText !== null) {
    const chip = layout.firstWinChipRect;
    fillRoundedRect(context, chip.x, chip.y, chip.width, chip.height, 16, token(theme, "bg/selected"));
    strokeRoundedRect(context, chip.x, chip.y, chip.width, chip.height, 16, token(theme, "action/primary"), theme.stroke.l1);
    drawText(context, view.firstWinChipText, chip.x + chip.width / 2, chip.y + chip.height / 2, {
      size: 18,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
  }

  if (!view.rewardVisible) {
    drawTokenAwardRow(context, theme, layout, view);
    const lines = computeNonWinLines(view);
    const lineHeight = theme.preferences.largeText ? 30 : 28;
    const startY = layout.tokenRowRect !== null
      ? layout.tokenRowRect.y + layout.tokenRowRect.height + 4
      : layout.rewardHeadingRect.y + layout.rewardHeadingRect.height + 8;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const size = fitFontSize(
        line,
        theme.preferences.largeText ? 21 : 20,
        panel.width - 32,
        14,
      );
      const isAbortLine = line === RESULT_ABORT_NO_REWARD_TEXT;
      drawText(
        context,
        line,
        panel.x + 16,
        startY + index * lineHeight + lineHeight / 2,
        {
          size,
          color: isAbortLine
            ? token(theme, "sem/danger")
            : line === RESULT_NO_REWARD_TEXT
              ? token(theme, "text/primary")
              : token(theme, "text/secondary"),
          weight: isAbortLine ? "bold" : "normal",
          align: "left",
          baseline: "middle",
        },
      );
    }
    return;
  }

  if (view.rewardRows.length > 0) {
    for (let index = 0; index < view.rewardRows.length; index += 1) {
      const layoutForRow = layout.rewardRowLayouts[index];
      if (!layoutForRow) continue;
      drawRewardRow(context, theme, layoutForRow, view.rewardRows[index]);
    }
  } else if (layout.rewardEmptyRect !== null && view.rewardEmptyText !== null) {
    const empty = layout.rewardEmptyRect;
    const size = fitFontSize(
      view.rewardEmptyText,
      theme.preferences.largeText ? 21 : 20,
      empty.width,
      14,
    );
    drawText(context, view.rewardEmptyText, empty.x + empty.width / 2, empty.y + empty.height / 2, {
      size,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    });
  }
  drawTokenAwardRow(context, theme, layout, view);
  if (view.firstWinGranted && view.firstWinChipText !== null) {
    // First-win chip is already drawn in the heading row.
  }
  if (view.firstWinPoolEmpty && view.firstWinPoolEmptyText !== null) {
    const size = fitFontSize(
      view.firstWinPoolEmptyText,
      theme.preferences.largeText ? 18 : 17,
      panel.width - 32,
      12,
    );
    drawText(
      context,
      view.firstWinPoolEmptyText,
      panel.x + panel.width - 16,
      layout.rewardHeadingRect.y + layout.rewardHeadingRect.height + 10,
      {
        size,
        color: token(theme, "text/secondary"),
        align: "right",
        baseline: "middle",
      },
    );
  }
  if (layout.unlockLinkRect !== null) {
    const link = layout.unlockLinkRect;
    drawText(context, RESULT_UNLOCK_LINK_LABEL, link.x, link.y + link.height / 2, {
      size: 22,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
  }
  {
    const savedY = layout.unlockLinkRect !== null
      ? layout.unlockLinkRect.y + layout.unlockLinkRect.height / 2
      : layout.bonusRowRect !== null
        ? layout.bonusRowRect.y + 16
        : layout.rewardHeadingRect.y + layout.rewardHeadingRect.height / 2;
    drawText(context, "奖励已保存", panel.x + panel.width - 16, savedY, {
      size: theme.preferences.largeText ? 16 : 15,
      color: token(theme, "sem/success"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    });
  }
  if (
    layout.bonusRowRect !== null &&
    layout.bonusTextRect !== null &&
    layout.bonusInfoVisualRect !== null
  ) {
    const bonusRow = layout.bonusRowRect;
    const textSize = fitFontSize(
      view.bonusNote,
      18,
      layout.bonusTextRect.width,
      12,
    );
    drawText(
      context,
      view.bonusNote,
      layout.bonusTextRect.x,
      bonusRow.y + bonusRow.height / 2,
      {
        size: textSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
    const info = layout.bonusInfoVisualRect;
    fillCircle(context, info.x + info.width / 2, info.y + info.height / 2, info.width / 2, token(theme, "bg/selected"));
    context.save();
    context.strokeStyle = token(theme, "line/strong");
    context.lineWidth = theme.stroke.l1;
    context.beginPath();
    context.arc(info.x + info.width / 2, info.y + info.height / 2, info.width / 2, 0, Math.PI * 2);
    context.stroke();
    context.restore();
    drawText(context, "i", info.x + info.width / 2, info.y + info.height / 2, {
      size: 22,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
  }
  if (layout.bonusTooltipRect !== null && layout.bonusInfoOpen) {
    const tip = layout.bonusTooltipRect;
    fillRoundedRect(context, tip.x, tip.y, tip.width, tip.height, 4, token(theme, "bg/selected"));
    strokeRoundedRect(context, tip.x, tip.y, tip.width, tip.height, 4, token(theme, "line/strong"), theme.stroke.l1);
    const lines = wrapTextLines(view.bonusFullText, 18, tip.width - 20, 2);
    for (let index = 0; index < lines.length; index += 1) {
      drawText(context, lines[index], tip.x + tip.width / 2, tip.y + tip.height / 2 + (index - (lines.length - 1) / 2) * 22, {
        size: 18,
        color: token(theme, "text/primary"),
        align: "center",
        baseline: "middle",
      });
    }
  }
}

function drawDetailSection(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
  detailExpanded: boolean,
): void {
  const toggle = layout.detailToggleRect;
  drawText(
    context,
    detailExpanded ? RESULT_DETAIL_CLOSE_LABEL : RESULT_DETAIL_OPEN_LABEL,
    toggle.x + 8,
    toggle.y + toggle.height / 2,
    {
      size: 22,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    RESULT_DETAIL_HINT,
    toggle.x + toggle.width - 8,
    toggle.y + toggle.height / 2,
    {
      size: 18,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    },
  );
  if (!detailExpanded) return;
  const panel = layout.detailPanelRect;
  if (panel === null) return;
  const detailSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "detail_sheet_9slice",
    panel,
  );
  if (!detailSkinned) {
    fillRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "bg/raised"));
    strokeRoundedRect(context, panel.x, panel.y, panel.width, panel.height, 4, token(theme, "line/list"), theme.stroke.l1);
  }
  if (layout.detailRowLayouts.length === 0) {
    drawText(context, view.detailEmptyText, panel.x + panel.width / 2, panel.y + panel.height / 2, {
      size: 18,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    });
    return;
  }
  for (const row of layout.detailRowLayouts) {
    const centerY = row.rect.y + row.rect.height / 2;
    drawText(context, row.label, row.rect.x, centerY, {
      size: 19,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
    drawText(context, row.valueText, row.rect.x + row.rect.width, centerY, {
      size: 20,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    });
  }
}

function drawUnlockDialog(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
  activeUnlocks: readonly ResultUnlockView[],
): void {
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  const dialog = layout.unlocksDialogRect;
  fillRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "bg/base"));
  strokeRoundedRect(context, dialog.x, dialog.y, dialog.width, dialog.height, 6, token(theme, "line/strong"), theme.stroke.l2);
  const centerX = dialog.x + dialog.width / 2;
  const current = activeUnlocks[0] ?? null;
  drawText(
    context,
    `${RESULT_UNLOCK_DIALOG_TITLE}（${RESULT_UNLOCK_REMAINING_PREFIX} ${activeUnlocks.length}）`,
    centerX,
    dialog.y + 44,
    {
      size: 34,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  if (current !== null) {
    const lines = wrapTextLines(current.message, 22, dialog.width - 80, 3);
    for (let index = 0; index < lines.length; index += 1) {
      drawText(context, lines[index], centerX, dialog.y + 104 + index * 32, {
        size: 22,
        color: token(theme, "text/primary"),
        align: "center",
        baseline: "middle",
      });
    }
    const nextNames = activeUnlocks.slice(1).map((item) => item.name);
    if (nextNames.length > 0) {
      const nextText = `后续：${nextNames.join("、")}`;
      drawText(context, nextText, centerX, dialog.y + 208, {
        size: 18,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      });
    }
  }
  drawButton(context, theme, {
    id: "result-unlock-close",
    rect: layout.unlockCloseRect,
    label: "×",
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "result-unlock-ack",
    rect: layout.unlockAckRect,
    label: RESULT_UNLOCK_ACK_LABEL,
    variant: "primary",
  });
  drawButton(context, theme, {
    id: "result-unlock-dex",
    rect: layout.unlockDexRect,
    label: RESULT_UNLOCK_DEX_LABEL,
    variant: "secondary",
  });
}

export function drawResult(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ResultLayout,
  view: ResultView,
  ui: ResultUiState = {},
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const titleColor =
    view.outcomeLabel === "win"
      ? token(theme, "action/primary")
      : view.outcomeLabel === "loss"
        ? token(theme, "sem/danger")
        : view.outcomeLabel === "draw"
          ? token(theme, "decor/gold")
          : token(theme, "text/secondary");
  drawText(
    context,
    view.title,
    LOGICAL_WIDTH / 2,
    layout.titleRect.y + layout.titleRect.height / 2,
    {
      size: layout.titleFontSize,
      color: titleColor,
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );

  const chip = layout.chipRect;
  const chipSkinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    "chip_default",
    chip,
    { slice: [16, 12, 16, 12] },
  );
  if (!chipSkinned) {
    fillRoundedRect(context, chip.x, chip.y, chip.width, chip.height, 22, token(theme, "bg/selected"));
    strokeRoundedRect(context, chip.x, chip.y, chip.width, chip.height, 22, token(theme, "action/primary"), theme.stroke.l1);
  }
  drawText(context, layout.chipText, chip.x + chip.width / 2, chip.y + chip.height / 2, {
    size: layout.chipFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });

  drawWallPanel(context, theme, layout, view);
  drawRewardPanel(context, theme, layout, view);
  drawDetailSection(
    context,
    theme,
    layout,
    view,
    ui.detailExpanded === true,
  );

  drawButton(context, theme, {
    id: "result-replay",
    rect: layout.replayButtonRect,
    label: view.replayLabel,
    variant: "primary",
  });
  drawButton(context, theme, {
    id: "result-home",
    rect: layout.homeButtonRect,
    label: view.homeLabel,
    variant: "secondary",
  });

  if (ui.unlocksOpen === true) {
    drawUnlockDialog(
      context,
      theme,
      layout,
      view,
      ui.activeUnlocks ?? view.unlockQueue,
    );
  }
}

export interface ResultPageEventBase {
  readonly pageId: typeof RESULT_PAGE_ID;
  readonly screenId: typeof RESULT_SCREEN_ID;
  readonly at: number;
}

export interface ResultReplayEvent extends ResultPageEventBase {
  readonly type: "replay";
  readonly mode: "ai";
  readonly selectedGeneralIds: readonly string[];
  readonly matchId: string | null;
}

export interface ResultReturnHomeEvent extends ResultPageEventBase {
  readonly type: "return-home";
  readonly source: "button" | "back";
}

export interface ResultOpenDexEvent extends ResultPageEventBase {
  readonly type: "open-dex";
  readonly source: "unlock-dialog";
}

export interface ResultDetailToggleEvent extends ResultPageEventBase {
  readonly type: "detail-toggle";
  readonly expanded: boolean;
}

export interface ResultBonusInfoEvent extends ResultPageEventBase {
  readonly type: "bonus-info";
  readonly open: boolean;
}

export interface ResultUnlockAckEvent extends ResultPageEventBase {
  readonly type: "unlock-ack";
  readonly targetId: string;
  readonly name: string;
  readonly remaining: number;
}

export interface ResultUnlockSkipEvent extends ResultPageEventBase {
  readonly type: "unlock-skip";
  readonly skipped: number;
  readonly skippedNames: readonly string[];
}

export interface ResultUnlocksOpenEvent extends ResultPageEventBase {
  readonly type: "unlocks-open";
  readonly remaining: number;
}

export interface ResultUnlocksCloseEvent extends ResultPageEventBase {
  readonly type: "unlocks-close";
}

export type ResultPageEvent =
  | ResultReplayEvent
  | ResultReturnHomeEvent
  | ResultOpenDexEvent
  | ResultDetailToggleEvent
  | ResultBonusInfoEvent
  | ResultUnlockAckEvent
  | ResultUnlockSkipEvent
  | ResultUnlocksOpenEvent
  | ResultUnlocksCloseEvent;

export interface ResultPageOptions {
  readonly result: MatchResultLike;
  readonly matchId?: string;
  readonly matchSeed?: number;
  readonly kind?: "normal" | "teaching";
  readonly occurredAt?: string;
  readonly wallRatios?: WallRatios | null;
  readonly walls?: ResultWallsInput | null;
  readonly wallMaxHp?: number;
  readonly keyFormations?: readonly string[];
  readonly details?: ResultDetailSource | null;
  readonly mode?: "ai";
  readonly selectedGeneralIds?: readonly string[];
  readonly meta?: MetaService;
  readonly settlement?: MetaSettlementResult | null;
  readonly settlementError?: string | null;
  readonly preferences?: UiPreferences;
  readonly entranceMotion?: boolean;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly onReplay?: (event: ResultReplayEvent) => void;
  readonly onReturnHome?: (event: ResultReturnHomeEvent) => void;
  readonly onOpenDex?: (event: ResultOpenDexEvent) => void;
  readonly onDetailToggle?: (event: ResultDetailToggleEvent) => void;
  readonly onBonusInfo?: (event: ResultBonusInfoEvent) => void;
  readonly onUnlockAcknowledged?: (event: ResultUnlockAckEvent) => void;
  readonly onUnlocksSkipped?: (event: ResultUnlockSkipEvent) => void;
  readonly onEvent?: (event: ResultPageEvent) => void;
}

export interface ResultPageState {
  readonly pageId: typeof RESULT_PAGE_ID;
  readonly screenId: typeof RESULT_SCREEN_ID;
  readonly stateId: ResultStateId;
  readonly outcome: MatchResultLike["outcome"];
  readonly outcomeLabel: ResultView["outcomeLabel"];
  readonly title: string;
  readonly reason: string;
  readonly reasonLabel: string;
  readonly round: number;
  readonly view: ResultView;
  readonly seenStateIds: readonly ResultStateId[];
  readonly detailExpanded: boolean;
  readonly bonusInfoOpen: boolean;
  readonly unlocksOpen: boolean;
  readonly activeUnlocks: readonly ResultUnlockView[];
  readonly acknowledgedUnlockIds: readonly string[];
  readonly unlocksSkipped: boolean;
  readonly settleCalls: number;
  readonly settlementDuplicate: boolean;
  readonly settlementApplied: boolean;
  readonly fragmentsEarned: number;
  readonly tokenAwardVisible: boolean;
  readonly tokensEarned: number;
  readonly tokensAfter: number;
  readonly replayCount: number;
  readonly homeCount: number;
  readonly dexCount: number;
  readonly lastAction: string | null;
  readonly events: readonly ResultPageEvent[];
  readonly safeArea: SafeAreaInsets;
  readonly layout: ResultLayout;
}

export interface ResultPage extends Page {
  readonly screenId: typeof RESULT_SCREEN_ID;
  getState(): ResultPageState;
  enter(): ResultPageState;
  clickReplay(): void;
  clickHome(): void;
  openDex(): void;
  toggleDetail(): void;
  toggleBonusInfo(): void;
  openUnlocks(): void;
  acknowledgeUnlock(): void;
  skipUnlocks(): void;
  closeUnlocks(): void;
  getSettlement(): MetaSettlementResult | null;
  getView(): ResultView;
}

export function createResultPage(
  options: ResultPageOptions,
): ResultPage {
  const theme = options.theme ?? createTheme(options.preferences ?? {});
  const now = options.now ?? Date.now;
  const settlementInputProvided = options.settlement !== undefined;
  let settlement: MetaSettlementResult | null = options.settlement ?? null;
  let settlementError: string | null = options.settlementError ?? null;
  let settleCalls = 0;
  if (!settlementInputProvided && options.meta) {
    settleCalls = 1;
    if (typeof options.matchId !== "string" || options.matchId.length === 0) {
      settlementError = RESULT_MISSING_MATCH_ID_TEXT;
    } else {
      try {
        const input = settlementInputFromMatchResult(
          options.matchId,
          options.result,
          {
            ...(options.kind !== undefined ? { kind: options.kind } : {}),
            ...(options.occurredAt !== undefined
              ? { occurredAt: options.occurredAt }
              : {}),
            ...(options.matchSeed !== undefined
              ? { matchSeed: options.matchSeed }
              : {}),
            wallRatios: options.wallRatios ?? null,
          },
        );
        const result = options.meta.settleMatch(input);
        if (result.ok) {
          settlement = result.value;
        } else {
          settlementError = `${result.code}: ${result.message}`;
        }
      } catch (error) {
        settlementError =
          error instanceof Error ? error.message : String(error);
      }
    }
  }

  const view = buildResultView({
    result: options.result,
    settlement,
    settlementError,
    wallRatios: options.wallRatios ?? null,
    walls: options.walls ?? null,
    wallMaxHp: options.wallMaxHp,
    keyFormations: options.keyFormations,
    details: options.details ?? null,
  });

  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let detailExpanded = false;
  let bonusInfoOpen = false;
  let unlocksOpen = false;
  let activeUnlocks: readonly ResultUnlockView[] = view.unlockQueue;
  let unlocksSkipped = false;
  const acknowledgedUnlockIds: string[] = [];
  const seenStateIds: ResultStateId[] = [view.stateId];
  const events: ResultPageEvent[] = [];
  let replayCount = 0;
  let homeCount = 0;
  let dexCount = 0;
  let lastAction: string | null = null;
  let entered = false;
  let enteredAt: number | null = null;

  const recordState = (stateId: ResultStateId): void => {
    if (!seenStateIds.includes(stateId)) seenStateIds.push(stateId);
  };

  const emit = (event: ResultPageEvent, callback?: (e: never) => void): void => {
    events.push(event);
    if (callback) {
      (callback as unknown as (e: ResultPageEvent) => void)(event);
    }
    options.onEvent?.(event);
  };

  const base = (): ResultPageEventBase => Object.freeze({
    pageId: RESULT_PAGE_ID,
    screenId: RESULT_SCREEN_ID,
    at: now(),
  });

  const layoutFor = (): ResultLayout =>
    computeResultLayout(theme, view, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      detailExpanded,
      bonusInfoOpen,
    });

  const enter = (): ResultPageState => {
    if (!entered) {
      entered = true;
      lastAction = "enter";
    }
    if (enteredAt === null) {
      enteredAt = now();
    }
    return page.getState();
  };

  const clickReplay = (): void => {
    replayCount += 1;
    recordState(RESULT_STATE_IDS.replay);
    lastAction = "replay";
    const event: ResultReplayEvent = Object.freeze({
      ...base(),
      type: "replay",
      mode: options.mode === "ai" ? "ai" : "ai",
      selectedGeneralIds: Object.freeze([
        ...(options.selectedGeneralIds ?? []),
      ]),
      matchId: options.matchId ?? null,
    });
    emit(event, options.onReplay as (e: never) => void);
  };

  const returnHome = (source: "button" | "back"): void => {
    homeCount += 1;
    lastAction = source === "button" ? "return-home" : "return-home-back";
    const event: ResultReturnHomeEvent = Object.freeze({
      ...base(),
      type: "return-home",
      source,
    });
    emit(event, options.onReturnHome as (e: never) => void);
  };

  const openDex = (source: "unlock-dialog"): void => {
    dexCount += 1;
    lastAction = "open-dex";
    const event: ResultOpenDexEvent = Object.freeze({
      ...base(),
      type: "open-dex",
      source,
    });
    emit(event, options.onOpenDex as (e: never) => void);
  };

  const toggleDetail = (): void => {
    detailExpanded = !detailExpanded;
    if (detailExpanded) recordState(RESULT_STATE_IDS.detail);
    lastAction = detailExpanded ? "detail-open" : "detail-close";
    const event: ResultDetailToggleEvent = Object.freeze({
      ...base(),
      type: "detail-toggle",
      expanded: detailExpanded,
    });
    emit(event, options.onDetailToggle as (e: never) => void);
  };

  const toggleBonusInfo = (): void => {
    bonusInfoOpen = !bonusInfoOpen;
    if (bonusInfoOpen) recordState(RESULT_STATE_IDS.bonusNote);
    lastAction = bonusInfoOpen ? "bonus-info-open" : "bonus-info-close";
    const event: ResultBonusInfoEvent = Object.freeze({
      ...base(),
      type: "bonus-info",
      open: bonusInfoOpen,
    });
    emit(event, options.onBonusInfo as (e: never) => void);
  };

  const openUnlocks = (): void => {
    if (activeUnlocks.length === 0) {
      lastAction = "unlocks-empty";
      return;
    }
    unlocksOpen = true;
    lastAction = "unlocks-open";
    const event: ResultUnlocksOpenEvent = Object.freeze({
      ...base(),
      type: "unlocks-open",
      remaining: activeUnlocks.length,
    });
    emit(event);
  };

  const closeUnlocks = (): void => {
    if (!unlocksOpen) return;
    unlocksOpen = false;
    lastAction = "unlocks-close";
    const event: ResultUnlocksCloseEvent = Object.freeze({
      ...base(),
      type: "unlocks-close",
    });
    emit(event);
  };

  const acknowledgeUnlock = (): void => {
    const current = activeUnlocks[0];
    if (!current) {
      unlocksOpen = false;
      lastAction = "unlock-ack-empty";
      return;
    }
    activeUnlocks = acknowledgeResultUnlock(activeUnlocks, current.targetId);
    acknowledgedUnlockIds.push(current.targetId);
    if (activeUnlocks.length === 0) unlocksOpen = false;
    lastAction = "unlock-ack";
    const event: ResultUnlockAckEvent = Object.freeze({
      ...base(),
      type: "unlock-ack",
      targetId: current.targetId,
      name: current.name,
      remaining: activeUnlocks.length,
    });
    emit(event, options.onUnlockAcknowledged as (e: never) => void);
  };

  const skipUnlocks = (): void => {
    const skipped = activeUnlocks;
    activeUnlocks = skipResultUnlocks(activeUnlocks);
    unlocksOpen = false;
    if (skipped.length > 0) {
      unlocksSkipped = true;
      const event: ResultUnlockSkipEvent = Object.freeze({
        ...base(),
        type: "unlock-skip",
        skipped: skipped.length,
        skippedNames: Object.freeze(skipped.map((item) => item.name)),
      });
      emit(event, options.onUnlocksSkipped as (e: never) => void);
    } else {
      lastAction = "unlocks-skip-empty";
    }
  };

  const page: ResultPage = {
    id: RESULT_PAGE_ID,
    screenId: RESULT_SCREEN_ID,
    getSettlement() {
      return settlement;
    },
    getView() {
      return view;
    },
    enter,
    clickReplay,
    clickHome() {
      returnHome("button");
    },
    openDex() {
      openDex("unlock-dialog");
    },
    toggleDetail,
    toggleBonusInfo,
    openUnlocks,
    acknowledgeUnlock,
    skipUnlocks,
    closeUnlocks,
    onEnter() {
      if (!entered) {
        entered = true;
      }
      if (enteredAt === null) {
        enteredAt = now();
      }
    },
    update(_deltaMs: number, _now: number) {
      // Settlement page is static; no timers or animations mutate reward state.
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = layoutFor();
      let progress = 1;
      if (
        options.entranceMotion === true &&
        !theme.preferences.reducedMotion &&
        enteredAt !== null
      ) {
        const raw = (frame.now - enteredAt) / BASE_MOTION_MS.settle;
        progress = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 1;
      }
      if (progress < 1) {
        const eased = easeOutCubic(progress);
        frame.context.save();
        frame.context.fillStyle = token(theme, "bg/base");
        frame.context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
        frame.context.globalAlpha =
          frame.context.globalAlpha * (0.25 + 0.75 * eased);
        if (typeof frame.context.translate === "function") {
          frame.context.translate(0, (1 - eased) * 24);
        }
        drawResult(frame.context, theme, layout, view, {
          detailExpanded,
          bonusInfoOpen,
          unlocksOpen,
          activeUnlocks,
        });
        frame.context.restore();
        return;
      }
      drawResult(frame.context, theme, layout, view, {
        detailExpanded,
        bonusInfoOpen,
        unlocksOpen,
        activeUnlocks,
      });
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") return false;
      const layout = layoutFor();
      const hit = hitTestResult(layout, input.x, input.y, {
        unlocksOpen,
      });
      if (hit === null) {
        if (unlocksOpen) return true;
        if (bonusInfoOpen) {
          bonusInfoOpen = false;
          lastAction = "bonus-info-close";
          return true;
        }
        return false;
      }
      switch (hit.type) {
        case "replay":
          clickReplay();
          return true;
        case "home":
          returnHome("button");
          return true;
        case "detail-toggle":
          toggleDetail();
          return true;
        case "unlock-link":
          openUnlocks();
          return true;
        case "bonus-info":
          toggleBonusInfo();
          return true;
        case "unlock-ack":
          acknowledgeUnlock();
          return true;
        case "unlock-skip":
          skipUnlocks();
          return true;
        case "unlock-dex":
          skipUnlocks();
          openDex("unlock-dialog");
          return true;
        case "unlock-close":
          closeUnlocks();
          return true;
        default:
          return false;
      }
    },
    handleBack() {
      if (unlocksOpen) {
        skipUnlocks();
        returnHome("back");
        return true;
      }
      if (bonusInfoOpen) {
        bonusInfoOpen = false;
        lastAction = "bonus-info-close";
        return true;
      }
      returnHome("back");
      return true;
    },
    getState(): ResultPageState {
      const layout = layoutFor();
      return Object.freeze({
        pageId: RESULT_PAGE_ID,
        screenId: RESULT_SCREEN_ID,
        stateId: view.stateId,
        outcome: view.outcome,
        outcomeLabel: view.outcomeLabel,
        title: view.title,
        reason: view.reason,
        reasonLabel: view.reasonLabel,
        round: view.round,
        view,
        seenStateIds: Object.freeze([...seenStateIds]),
        detailExpanded,
        bonusInfoOpen,
        unlocksOpen,
        activeUnlocks,
        acknowledgedUnlockIds: Object.freeze([...acknowledgedUnlockIds]),
        unlocksSkipped,
        settleCalls,
        settlementDuplicate: settlement?.duplicate === true,
        settlementApplied: settlement?.applied === true,
        fragmentsEarned: view.fragmentsEarned,
        tokenAwardVisible: view.tokenAwardVisible,
        tokensEarned: view.tokenEarned,
        tokensAfter: view.tokenBalance,
        replayCount,
        homeCount,
        dexCount,
        lastAction,
        events: Object.freeze([...events]),
        safeArea,
        layout,
      });
    },
  };
  return page;
}

export interface OpenResultPageOptions extends ResultPageOptions {
  readonly app: AppShell;
}

export function openResultPage(
  app: AppShell,
  options: OpenResultPageOptions,
): ResultPage {
  const page = createResultPage(options);
  app.replacePage(page);
  return page;
}


