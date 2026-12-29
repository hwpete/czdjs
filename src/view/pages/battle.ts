import type { AppShell } from "../../app/index.ts";
import { easeOutCubic } from "../../app/motion.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type {
  BattleRecord,
  MatchController,
  MatchOutcome,
  MatchResult,
} from "../../core/match/index.ts";
import {
  axialToOffset,
  offsetToPixelFixed,
  pixelFixedToPx,
} from "../../core/hex/index.ts";
import { zhexiaMap } from "../../core/map/index.ts";
import {
  BATTLE_ALLY_WALL_LABEL,
  BATTLE_AUTO_HINT,
  BATTLE_ENTRY_HUD_MS,
  BATTLE_ENTRY_INK_MS,
  BATTLE_ENTRY_MS,
  BATTLE_BROADCAST_MAX,
  BATTLE_DETAIL_CLOSE_LABEL,
  BATTLE_DETAIL_TITLE,
  BATTLE_ENEMY_WALL_LABEL,
  BATTLE_HIT_SIZE,
  BATTLE_NO_PAUSE_NOTE,
  BATTLE_PAGE_ID,
  BATTLE_PENDING_ENTRY_LABEL,
  BATTLE_ROUND_END_MS,
  BATTLE_ROUND_END_TEXT,
  BATTLE_SCREEN_ID,
  BATTLE_STATE_IDS,
  BATTLE_TOKEN_PX,
  BATTLE_ZOOM_BASE,
  BATTLE_ZOOM_DEFAULT,
  BATTLE_ZOOM_MAX,
  BATTLE_ZOOM_MIN,
  UNIT_DETAIL_OVERLAY_ID,
  buildBattleUnitDetail,
  buildBattleView,
  formationBadgeAlpha,
  type BattleBroadcast,
  type BattleFormationBadge,
  type BattleInjuryLevel,
  type BattleTokenView,
  type BattleUnitDetailView,
  type BattleView,
  type BattleWallView,
} from "../../core/battle/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawUiBusinessGlyph,
  drawUiIcon,
  drawUiNineSlice,
  drawUiSprite,
  techIconKeyFor,
} from "../ui/assets.ts";
import {
  GENERAL_HP_BAR_SCALE,
  computeTokenHpBarAbove,
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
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
import { OVERLAY_MASK_ALPHA, createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import { openExitConfirm } from "./confirm.ts";
import type { ConfirmResolveEvent } from "./confirm.ts";
import {
  buildSelectedTechViews,
  type SelectedTechView,
} from "./tech-readonly.ts";

export const BATTLE_TOP_BAR_HEIGHT = 88;
export const BATTLE_FIELD_X = 12;
export const BATTLE_FIELD_WIDTH = 726;
export const BATTLE_STAGE_WIDTH = 720;
export const BATTLE_STAGE_HEIGHT = 960;
export const BATTLE_OPS_HEIGHT = 72;
export const BATTLE_TOP_BUTTON_SIZE = 88;
export const BATTLE_DETAIL_CLOSE_VISUAL = 48;
export const BATTLE_DETAIL_TAP_SLOP = 44;
export const BATTLE_BACK_LABEL = "‹";
export const BATTLE_SETTINGS_LABEL = "置";
export const BATTLE_TECH_CHIP_PREFIX = "已选科技";
export const BATTLE_TECH_OVERLAY_SCREEN_ID = "SCR-08-TECH" as const;
export const BATTLE_TECH_OVERLAY_TITLE = "已选科技";
export const BATTLE_TECH_OVERLAY_HINT = "只读查看 · 关闭返回战斗";
export const BATTLE_TECH_OVERLAY_CLOSE_LABEL = "关闭";
export const BATTLE_TECH_ALLY_LABEL = "己方";
export const BATTLE_TECH_ENEMY_LABEL = "敌方";
export const BATTLE_TECH_ALLY_EMPTY = "暂无已生效科技";
export const BATTLE_TECH_ENEMY_EMPTY = "暂无已选科技";
export const BATTLE_TECH_ENEMY_NOTE = "仅显示已选名称";
export const BATTLE_TECH_OVERLAY_CLOSE_VISUAL = 44;

export function buildBattleTechChipText(count: number): string {
  const normalized = Number.isFinite(count)
    ? Math.max(0, Math.floor(count))
    : 0;
  return `${BATTLE_TECH_CHIP_PREFIX} ${normalized}`;
}

const MID_INJURY_COLOR = "#B5651D";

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

export interface BattleDetailRowModel {
  readonly label: string;
  readonly value: string;
  readonly paragraph: boolean;
}

export function buildBattleDetailRows(
  detail: BattleUnitDetailView,
): readonly BattleDetailRowModel[] {
  const rows: BattleDetailRowModel[] = [
    {
      label: "类型",
      value: `${detail.sideLabel} · ${detail.isGeneral ? "武将" : "单位"}`,
      paragraph: false,
    },
    { label: "攻 / 防", value: `${detail.attack} / ${detail.defense}`, paragraph: false },
    { label: "血量", value: detail.hpText, paragraph: false },
    { label: "射程", value: detail.rangeText, paragraph: false },
    { label: "状态", value: detail.stateLabel, paragraph: false },
    { label: "受伤", value: detail.injuryLabel, paragraph: false },
  ];
  if (detail.formationId !== null || detail.formationName !== null) {
    rows.push({
      label: "阵法",
      value: detail.formationName ?? "无",
      paragraph: false,
    });
  }
  if (detail.techBonuses.length > 0) {
    rows.push({
      label: "科技",
      value: detail.techBonuses
        .map((bonus) => `${bonus.name} ${bonus.tier}阶 ${bonus.effectText}`)
        .join("；"),
      paragraph: true,
    });
  }
  if (detail.isGeneral) {
    rows.push(
      {
        label: "领阵",
        value: detail.formationName ?? "未配置",
        paragraph: false,
      },
      {
        label: "编制",
        value: detail.requiredLineupText ?? "—",
        paragraph: true,
      },
      {
        label: "缺员",
        value: detail.failureReasonLabel ?? "无",
        paragraph: false,
      },
      {
        label: "建议",
        value: detail.advice ?? "—",
        paragraph: true,
      },
      {
        label: "成阵半径",
        value: `${detail.joinRadiusHex} hex`,
        paragraph: false,
      },
    );
  }
  return Object.freeze(rows.map((row) => Object.freeze(row)));
}

export interface BattleDetailRowLayout {
  readonly label: string;
  readonly lines: readonly string[];
  readonly top: number;
  readonly lineHeight: number;
  readonly height: number;
}

export interface BattleDetailLayoutMeasure {
  readonly rows: readonly BattleDetailRowLayout[];
  readonly height: number;
  readonly width: number;
}

export interface BattleLayoutInput {
  readonly stateId?: string | null;
  readonly chipText?: string;
  readonly timerText?: string;
  readonly zoom?: number;
  readonly panX?: number;
  readonly panY?: number;
  readonly roundEnd?: boolean;
  readonly techCount?: number;
  readonly detail?: BattleUnitDetailView | null;
  readonly selectedAnchor?: { readonly x: number; readonly y: number } | null;
}

export interface BattleLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface BattleLayout {
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: string;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly topBarRect: Rect;
  readonly backRect: Rect;
  readonly settingsRect: Rect;
  readonly techChipRect: Rect;
  readonly techChipText: string;
  readonly techChipFontSize: number;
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
  readonly broadcastRect: Rect;
  readonly broadcastRowHeight: number;
  readonly broadcastFontSize: number;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly detailRect: Rect | null;
  readonly detailCloseVisualRect: Rect | null;
  readonly detailCloseHitRect: Rect | null;
  readonly detailRows: readonly BattleDetailRowLayout[];
  readonly detailTitleSize: number;
  readonly detailBodySize: number;
  readonly detailLineHeight: number;
  readonly roundEnd: boolean;
}

function measureDetailLayout(
  theme: UiTheme,
  detail: BattleUnitDetailView,
  width: number,
): {
  readonly rows: readonly BattleDetailRowLayout[];
  readonly height: number;
  readonly titleSize: number;
  readonly bodySize: number;
  readonly lineHeight: number;
} {
  const largeText = theme.preferences.largeText;
  const titleSize = largeText ? 30 : 28;
  const bodySize = largeText ? 22 : 20;
  const lineHeight = Math.round(bodySize * 1.35);
  const padding = 16;
  const labelWidth = largeText ? 108 : 96;
  const gap = 12;
  const valueWidth = Math.max(120, width - padding * 2 - labelWidth - gap);
  const rows: BattleDetailRowLayout[] = [];
  let cursor = padding + titleSize + 10;
  for (const row of buildBattleDetailRows(detail)) {
    const maxLines = row.paragraph ? 3 : 2;
    const lines = wrapTextLines(row.value, bodySize, valueWidth, maxLines);
    const height = Math.max(lineHeight, lines.length * lineHeight) + 6;
    rows.push(
      Object.freeze({
        label: row.label,
        lines: Object.freeze(lines.length > 0 ? lines : ["—"]),
        top: cursor,
        lineHeight,
        height,
      }),
    );
    cursor += height;
  }
  return {
    rows: Object.freeze(rows),
    height: Math.ceil(cursor + padding),
    titleSize,
    bodySize,
    lineHeight,
  };
}

export function computeBattleLayout(
  theme: UiTheme,
  input: BattleLayoutInput = {},
  options: BattleLayoutOptions = {},
): BattleLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const largeText = theme.preferences.largeText;
  const stateId = input.stateId ?? BATTLE_STATE_IDS.battle;
  const zoom = Math.max(
    BATTLE_ZOOM_MIN,
    Math.min(BATTLE_ZOOM_MAX, input.zoom ?? BATTLE_ZOOM_BASE),
  );
  const panX = input.panX ?? 0;
  const panY = input.panY ?? 0;
  const roundEnd = input.roundEnd === true;
  const chipText = input.chipText ?? "第 1/10 回合 · 战斗";
  const timerText = input.timerText ?? "0.0s";
  const detail = input.detail ?? null;

  const topBarRect: Rect = Object.freeze({
    x: 0,
    y: safeTop,
    width: LOGICAL_WIDTH,
    height: BATTLE_TOP_BAR_HEIGHT,
  });
  const backRect: Rect = Object.freeze({
    x: 8,
    y: safeTop,
    width: BATTLE_TOP_BUTTON_SIZE,
    height: BATTLE_TOP_BAR_HEIGHT,
  });
  const settingsRect: Rect = Object.freeze({
    x: 96,
    y: safeTop,
    width: BATTLE_TOP_BUTTON_SIZE,
    height: BATTLE_TOP_BAR_HEIGHT,
  });
  const contentRight = getCapsuleAwareContentRight(
    options.capsule,
    safeTop,
    safeTop + BATTLE_TOP_BAR_HEIGHT,
    theme.touch.capsuleAvoid,
  );
  const timerFontSize = theme.typography.h3;
  const timerWidth = Math.max(
    theme.typography.h3 * 1.6,
    estimateTextWidth(timerText, timerFontSize) + 16,
  );
  const timerRect: Rect = Object.freeze({
    x: contentRight - timerWidth,
    y: topBarRect.y + (BATTLE_TOP_BAR_HEIGHT - 56) / 2,
    width: timerWidth,
    height: 56,
  });
  const techChipText = buildBattleTechChipText(input.techCount ?? 0);
  const techChipFontSize = fitFontSize(
    techChipText,
    theme.typography.caption,
    150,
    14,
  );
  const techChipWidth = Math.min(
    170,
    Math.max(88, Math.ceil(estimateTextWidth(techChipText, techChipFontSize)) + 18),
  );
  const chipX = 192;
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
    y: topBarRect.y + (BATTLE_TOP_BAR_HEIGHT - 44) / 2,
    width: chipWidth,
    height: 44,
  });

  const opsRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - BATTLE_OPS_HEIGHT,
    width: LOGICAL_WIDTH,
    height: BATTLE_OPS_HEIGHT,
  });
  const techChipRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - 16 - techChipWidth,
    y: opsRect.y + (BATTLE_OPS_HEIGHT - 44) / 2,
    width: techChipWidth,
    height: 44,
  });
  const fieldHeight = Math.max(
    320,
    opsRect.y - (topBarRect.y + BATTLE_TOP_BAR_HEIGHT),
  );
  const fieldRect: Rect = Object.freeze({
    x: BATTLE_FIELD_X,
    y: topBarRect.y + BATTLE_TOP_BAR_HEIGHT,
    width: BATTLE_FIELD_WIDTH,
    height: fieldHeight,
  });
  const stageScale = Math.min(
    fieldRect.width / BATTLE_STAGE_WIDTH,
    fieldRect.height / BATTLE_STAGE_HEIGHT,
  );
  const stageWidth = BATTLE_STAGE_WIDTH * stageScale;
  const stageHeight = BATTLE_STAGE_HEIGHT * stageScale;
  const stageRect: Rect = Object.freeze({
    x: fieldRect.x + (fieldRect.width - stageWidth) / 2,
    y: fieldRect.y + (fieldRect.height - stageHeight) / 2,
    width: stageWidth,
    height: stageHeight,
  });
  const wallBandInset = 8;
  const wallBandWidth = fieldRect.width - wallBandInset * 2;
  const wallBandHeight = 56 * stageScale;
  const enemyWallBandRect: Rect = Object.freeze({
    x: fieldRect.x + wallBandInset,
    y: fieldRect.y + wallBandInset,
    width: wallBandWidth,
    height: wallBandHeight,
  });
  const allyWallBandRect: Rect = Object.freeze({
    x: fieldRect.x + wallBandInset,
    y: fieldRect.y + fieldRect.height - wallBandInset - wallBandHeight,
    width: wallBandWidth,
    height: wallBandHeight,
  });

  const broadcastRect: Rect = Object.freeze({
    x: fieldRect.x + 160,
    y: fieldRect.y + 8,
    width: fieldRect.width - 320,
    height: 3 * 34 + 2 * 6,
  });
  const broadcastRowHeight = 34;
  const broadcastFontSize = largeText ? 22 : 20;

  let detailRect: Rect | null = null;
  let detailCloseVisualRect: Rect | null = null;
  let detailCloseHitRect: Rect | null = null;
  let detailRows: readonly BattleDetailRowLayout[] = Object.freeze([]);
  let detailTitleSize = largeText ? 30 : 28;
  let detailBodySize = largeText ? 22 : 20;
  let detailLineHeight = Math.round(detailBodySize * 1.35);
  if (detail !== null) {
    const detailWidth = largeText
      ? Math.min(fieldRect.width - 16, 404)
      : Math.min(fieldRect.width - 16, 360);
    const measured = measureDetailLayout(theme, detail, detailWidth);
    detailRows = measured.rows;
    detailTitleSize = measured.titleSize;
    detailBodySize = measured.bodySize;
    detailLineHeight = measured.lineHeight;
    const topLimit =
      enemyWallBandRect.y + enemyWallBandRect.height + 8;
    const bottomLimit = allyWallBandRect.y - 8;
    const availableHeight = Math.max(80, bottomLimit - topLimit);
    const height = Math.min(measured.height, availableHeight);
    const anchor = input.selectedAnchor ?? null;
    let x: number;
    let y: number;
    if (anchor !== null) {
      x =
        anchor.x + 24 + detailWidth <=
        fieldRect.x + fieldRect.width - 8
          ? anchor.x + 24
          : anchor.x - 24 - detailWidth;
      y = anchor.y - height / 2;
      if (y < topLimit || y + height > bottomLimit) {
        y = bottomLimit - height;
      }
    } else {
      x = fieldRect.x + (fieldRect.width - detailWidth) / 2;
      y = bottomLimit - height;
    }
    x = Math.max(
      fieldRect.x + 8,
      Math.min(fieldRect.x + fieldRect.width - 8 - detailWidth, x),
    );
    y = Math.max(topLimit, Math.min(bottomLimit - height, y));
    detailRect = Object.freeze({
      x,
      y,
      width: detailWidth,
      height,
    });
    detailCloseVisualRect = Object.freeze({
      x: detailRect.x + detailRect.width - 8 - BATTLE_DETAIL_CLOSE_VISUAL,
      y: detailRect.y + 8,
      width: BATTLE_DETAIL_CLOSE_VISUAL,
      height: BATTLE_DETAIL_CLOSE_VISUAL,
    });
    const hitSize = BATTLE_HIT_SIZE;
    detailCloseHitRect = Object.freeze({
      x:
        detailCloseVisualRect.x +
        (detailCloseVisualRect.width - hitSize) / 2,
      y:
        detailCloseVisualRect.y +
        (detailCloseVisualRect.height - hitSize) / 2,
      width: hitSize,
      height: hitSize,
    });
  }

  return Object.freeze({
    screenId: BATTLE_SCREEN_ID,
    stateId,
    safeTop,
    safeBottom,
    logicalHeight,
    topBarRect,
    backRect,
    settingsRect,
    techChipRect,
    techChipText,
    techChipFontSize,
    statusChipRect,
    chipText,
    chipFontSize,
    timerRect,
    timerText,
    timerFontSize,
    fieldRect,
    stageRect,
    stageScale,
    enemyWallBandRect,
    allyWallBandRect,
    opsRect,
    opsHeight: BATTLE_OPS_HEIGHT,
    broadcastRect,
    broadcastRowHeight,
    broadcastFontSize,
    zoom,
    panX,
    panY,
    detailRect,
    detailCloseVisualRect,
    detailCloseHitRect,
    detailRows,
    detailTitleSize,
    detailBodySize,
    detailLineHeight,
    roundEnd,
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

function cellCenterBase(
  layout: BattleLayout,
  cell: { readonly q: number; readonly r: number },
): { readonly x: number; readonly y: number } {
  const offset = axialToOffset({ q: cell.q, r: cell.r });
  const point = pixelFixedToPx(offsetToPixelFixed(offset));
  return {
    x: layout.stageRect.x + point.x * layout.stageScale,
    y: layout.stageRect.y + point.y * layout.stageScale,
  };
}

function stagePoint(
  layout: BattleLayout,
  basePoint: { readonly x: number; readonly y: number },
  zoom: number,
  panX: number,
  panY: number,
): { readonly x: number; readonly y: number } {
  const centerX = layout.stageRect.x + layout.stageRect.width / 2;
  const centerY = layout.stageRect.y + layout.stageRect.height / 2;
  return {
    x: centerX + (basePoint.x - centerX) * zoom + panX,
    y: centerY + (basePoint.y - centerY) * zoom + panY,
  };
}

function drawWallBand(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  label: string,
  wall: BattleWallView,
  scale: number,
): void {
  const borderColor =
    wall.side === "enemy"
      ? token(theme, "enemy/red")
      : token(theme, "ally/blue");
  const wallState =
    wall.ratio <= 0 ? "broken" : wall.ratio <= 0.3 ? "low" : "normal";
  const wallSkinned = drawUiNineSlice(
    context,
    "bar_wall",
    `${wall.side}_${wallState}`,
    rect,
    { inset: { left: 18, top: 12, right: 18, bottom: 12 } },
  );
  if (!wallSkinned) {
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
  }
  const innerPad = 10 * scale;
  const gap = 8 * scale;
  const labelSize = 24 * scale;
  const valueSize = 26 * scale;
  const pctSize = 22 * scale;
  const waitSize = 22 * scale;
  const waitText =
    wall.pendingEntry === null
      ? ""
      : `${BATTLE_PENDING_ENTRY_LABEL} ${wall.pendingEntry}`;
  const shieldActive = wall.shieldQuota > 0 || wall.shieldRemaining > 0;
  const shieldText = shieldActive
    ? `护盾 ${wall.shieldRemaining}/${wall.shieldQuota}`
    : "";
  const labelWidth = estimateTextWidth(label, labelSize);
  const valueWidth = estimateTextWidth(wall.hpText, valueSize);
  const pctWidth = estimateTextWidth(wall.percentText, pctSize);
  const shieldSize = 20 * scale;
  const shieldWidth = shieldActive
    ? estimateTextWidth(shieldText, shieldSize)
    : 0;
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
  if (shieldActive) {
    drawText(context, shieldText, cursor, centerY, {
      size: shieldSize,
      color: token(theme, "decor/gold"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    cursor += shieldWidth + gap;
  }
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

function drawTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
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
    id: "battle-back",
    rect: layout.backRect,
    label: BATTLE_BACK_LABEL,
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "battle-settings",
    rect: layout.settingsRect,
    label: BATTLE_SETTINGS_LABEL,
    variant: "icon",
  });

  const chip = layout.statusChipRect;
  const chipSkinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    "chip_default",
    chip,
    { slice: [16, 12, 16, 12] },
  );
  if (!chipSkinned) {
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
  }
  drawText(
    context,
    layout.chipText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
    {
      size: layout.chipFontSize,
      color: chipSkinned ? "#F1ECFA" : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  const timerSkinned = drawUiSprite(
    context,
    "timer_ring",
    "digit_base_normal",
    layout.timerRect,
  );
  drawText(
    context,
    layout.timerText,
    layout.timerRect.x + layout.timerRect.width - (timerSkinned ? 18 : 8),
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

function drawBattlefieldBase(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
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
}

function beginBattlefieldClip(
  context: PlatformCanvas2DContext,
  layout: BattleLayout,
): boolean {
  if (
    typeof context.rect !== "function" ||
    typeof context.clip !== "function"
  ) {
    return false;
  }
  const field = layout.fieldRect;
  context.save();
  context.beginPath();
  context.rect(field.x, field.y, field.width, field.height);
  context.clip();
  return true;
}

function drawBattlefieldCells(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  zoom: number,
  panX: number,
  panY: number,
): void {
  const scale = layout.stageScale * zoom;
  const plainFill = token(theme, "bg/base");
  const wallFill = token(theme, "line/strong");
  const mountainFill = token(theme, "text/disabled");
  for (const cell of zhexiaMap.cells) {
    const base = cellCenterBase(layout, {
      q: cell.col - Math.floor(cell.row / 2),
      r: cell.row,
    });
    const center = stagePoint(layout, base, zoom, panX, panY);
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
}

function drawFormationLines(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView,
  zoom: number,
  panX: number,
  panY: number,
): void {
  const pathContext = context as PathCapableContext;
  if (
    typeof pathContext.moveTo !== "function" ||
    typeof pathContext.lineTo !== "function"
  ) {
    return;
  }
  const tokenById = new Map(view.tokens.map((entry) => [entry.id, entry]));
  const lineWidth = Math.max(1, 2 * layout.stageScale * zoom);
  for (const formation of view.formations) {
    if (formation.phase !== "formed") continue;
    const general = tokenById.get(formation.generalUnitId);
    if (!general || general.cell === null) continue;
    const generalPoint = stagePoint(
      layout,
      cellCenterBase(layout, general.cell),
      zoom,
      panX,
      panY,
    );
    for (const member of formation.members) {
      if (member.unitId === formation.generalUnitId) continue;
      const unit = tokenById.get(member.unitId);
      if (!unit || unit.cell === null) continue;
      const unitPoint = stagePoint(
        layout,
        cellCenterBase(layout, unit.cell),
        zoom,
        panX,
        panY,
      );
      context.save();
      context.globalAlpha = 0.24;
      context.strokeStyle = token(theme, "decor/gold");
      context.lineWidth = lineWidth * 3;
      context.beginPath();
      pathContext.moveTo(generalPoint.x, generalPoint.y);
      pathContext.lineTo(unitPoint.x, unitPoint.y);
      context.stroke();
      context.restore();

      context.save();
      context.strokeStyle = token(theme, "bar/bronze");
      context.lineWidth = lineWidth;
      context.beginPath();
      pathContext.moveTo(generalPoint.x, generalPoint.y);
      pathContext.lineTo(unitPoint.x, unitPoint.y);
      context.stroke();
      context.restore();
    }
  }
}

function drawBaseShape(
  context: PlatformCanvas2DContext,
  ally: boolean,
  centerX: number,
  centerY: number,
  radius: number,
  color: string,
): void {
  if (ally) {
    fillCircle(context, centerX, centerY, radius, color);
    return;
  }
  fillRoundedRect(
    context,
    centerX - radius,
    centerY - radius,
    radius * 2,
    radius * 2,
    Math.max(1, radius * 0.2),
    color,
  );
}

function injuryColor(theme: UiTheme, level: BattleInjuryLevel): string {
  if (level === "light") return token(theme, "sem/warning");
  if (level === "mid") return MID_INJURY_COLOR;
  return token(theme, "sem/danger");
}

function drawInjuryPoint(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  centerX: number,
  centerY: number,
  size: number,
  level: BattleInjuryLevel,
): void {
  if (level === "none") return;
  const color = injuryColor(theme, level);
  const markerLevel = level === "light" ? "light" : level === "mid" ? "medium" : "heavy";
  const markerSize = Math.max(8, size);
  const markerVariant = `marker_${markerLevel}_${markerSize >= 12 ? 16 : 8}`;
  if (
    drawUiSprite(
      context,
      "marker_damage",
      markerVariant,
      {
        x: centerX - markerSize / 2,
        y: centerY - markerSize / 2,
        width: markerSize,
        height: markerSize,
      },
    )
  ) {
    return;
  }
  if (level === "light") {
    fillCircle(context, centerX, centerY, size / 2, color);
    return;
  }
  const glyph = level === "mid" ? "◆" : "▲";
  drawText(context, glyph, centerX, centerY, {
    size: Math.max(8, size * 1.35),
    color,
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
}

function drawHpBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  centerX: number,
  topY: number,
  width: number,
  height: number,
  ratio: number,
  side: "ally" | "enemy",
  isGeneral = false,
): void {
  const x = centerX - width / 2;
  const clamped = Math.max(0, Math.min(1, ratio));
  const baseVariant = isGeneral
    ? width <= 28
      ? "lod13_general"
      : "ally_general"
    : width <= 20
      ? isGeneral
        ? "lod13_general"
        : "lod13_unit"
      : width <= 28
        ? "highdensity_unit"
        : side === "ally"
          ? "ally_unit"
          : "enemy_unit";
  const skinned = drawUiSprite(
    context,
    "bar_hp",
    baseVariant,
    { x, y: topY, width, height },
  );
  if (skinned) {
    const inset = Math.max(1, Math.min(2, height * 0.18, width * 0.04));
    const innerWidth = Math.max(0, width - inset * 2);
    const innerHeight = Math.max(1, height - inset * 2);
    context.save();
    if (clamped < 1) {
      context.fillStyle = token(theme, "bg/raised2");
      context.fillRect(
        x + inset + innerWidth * clamped,
        topY + inset,
        innerWidth * (1 - clamped),
        innerHeight,
      );
    }
    if (clamped > 0) {
      context.fillStyle = token(theme, side === "ally" ? "ally/blue" : "enemy/red");
      context.fillRect(
        x + inset,
        topY + inset,
        innerWidth * clamped,
        innerHeight,
      );
    }
    context.restore();
    return;
  }
  fillRoundedRect(
    context,
    x,
    topY,
    width,
    height,
    1.5,
    token(theme, "line/strong"),
  );
  if (ratio > 0) {
    fillRoundedRect(
      context,
      x,
      topY,
      Math.max(1, width * clamped),
      height,
      1.5,
      token(theme, side === "ally" ? "ally/blue" : "enemy/red"),
    );
  }
}

function drawToken(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView,
  tokenView: BattleTokenView,
  zoom: number,
  panX: number,
  panY: number,
  selected: boolean,
): void {
  if (tokenView.cell === null || tokenView.dead || tokenView.hp <= 0) return;
  const fromPoint = cellCenterBase(layout, tokenView.cell);
  let basePoint = fromPoint;
  if (tokenView.nextCell !== null && tokenView.hexProgress > 0) {
    const toPoint = cellCenterBase(layout, tokenView.nextCell);
    const progress = Math.max(0, Math.min(1, tokenView.hexProgress / 1000));
    basePoint = {
      x: fromPoint.x + (toPoint.x - fromPoint.x) * progress,
      y: fromPoint.y + (toPoint.y - fromPoint.y) * progress,
    };
  }
  const center = stagePoint(layout, basePoint, zoom, panX, panY);
  const visualSize = view.tokenSizePx * layout.stageScale * zoom;
  const radius = visualSize / 2;
  const ally = tokenView.side === "ally";
  const isGeneral = tokenView.kind === "general";

  if (selected) {
    context.save();
    context.globalAlpha = 0.4;
    drawBaseShape(
      context,
      ally,
      center.x,
      center.y,
      radius + 6 * zoom,
      token(theme, "focus/ring"),
    );
    context.restore();
  }
  if (isGeneral) {
    drawBaseShape(
      context,
      ally,
      center.x,
      center.y,
      radius + 2 * zoom,
      token(theme, "decor/gold"),
    );
  }
  drawBaseShape(
    context,
    ally,
    center.x,
    center.y,
    radius + 1,
    token(theme, "line/strong"),
  );
  drawBaseShape(
    context,
    ally,
    center.x,
    center.y,
    radius,
    token(theme, ally ? "ally/blue" : "enemy/red"),
  );
  if (
    !drawUiBusinessGlyph(
      context,
      tokenView.glyph,
      center.x,
      center.y,
      Math.max(10, visualSize * 0.72),
    )
  ) {
    drawText(context, tokenView.glyph, center.x, center.y, {
      size: Math.max(7, visualSize * 0.62),
      color: token(theme, "text/on-primary"),
      weight: isGeneral ? "bold" : "normal",
      align: "center",
      baseline: "middle",
    });
  }

  const topExtent = radius + (isGeneral ? 2 * zoom : 0);
  const barScale = isGeneral ? GENERAL_HP_BAR_SCALE : 1;
  const barWidth = Math.max(18, visualSize + 8) * barScale;
  const barHeight = Math.max(3, 4 * zoom) * barScale;
  const bar = computeTokenHpBarAbove(
    center.x,
    center.y,
    topExtent,
    barWidth,
    barHeight,
    3 * zoom,
  );
  drawHpBar(
    context,
    theme,
    center.x,
    bar.y,
    bar.width,
    bar.height,
    tokenView.hpRatio,
    tokenView.side,
    isGeneral,
  );
  const injurySize = view.injurySizePx * layout.stageScale * zoom;
  drawInjuryPoint(
    context,
    theme,
    center.x + radius * 0.92,
    center.y - radius * 0.92,
    injurySize,
    tokenView.injury,
  );
}

function drawBroadcasts(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView,
): void {
  const items = view.visibleBroadcasts.slice(-BATTLE_BROADCAST_MAX);
  if (items.length === 0) return;
  const rowHeight = layout.broadcastRowHeight;
  const gap = 6;
  const rect = layout.broadcastRect;
  const fontSize = layout.broadcastFontSize;
  const queueSkinned = items.length >= 3
    ? drawUiSprite(
        context,
        "comp_battle_banner",
        "queue3",
        {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: items.length * (rowHeight + gap) - gap,
        },
      )
    : false;
  items.forEach((entry: BattleBroadcast, index: number) => {
    const y = rect.y + index * (rowHeight + gap);
    const bannerVariant =
      entry.kind === "formed"
        ? "formed"
        : entry.kind === "scatter"
          ? "scattered"
          : "info";
    const rowSkinned = queueSkinned || drawUiSprite(
      context,
      "comp_battle_banner",
      bannerVariant,
      { x: rect.x, y, width: rect.width, height: rowHeight },
    );
    if (!rowSkinned) {
      context.save();
      context.globalAlpha = 0.86;
      fillRoundedRect(
        context,
        rect.x,
        y,
        rect.width,
        rowHeight,
        rowHeight / 2,
        token(theme, "bg/overlay"),
      );
      context.restore();
    }
    const size = fitFontSize(
      entry.text,
      fontSize,
      rect.width - 24,
      14,
    );
    drawText(
      context,
      entry.text,
      rect.x + rect.width / 2,
      y + rowHeight / 2,
      {
        size,
        color: token(theme, "text/on-primary"),
        weight: entry.kind === "formed" ? "bold" : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  });
}

function drawFormationBadges(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView,
  zoom: number,
  panX: number,
  panY: number,
  elapsedMs: number,
): void {
  if (view.lod) return;
  const tokenById = new Map(view.tokens.map((entry) => [entry.id, entry]));
  for (const badge of view.formationBadges as readonly BattleFormationBadge[]) {
    const alpha = formationBadgeAlpha(badge, elapsedMs);
    if (alpha <= 0) continue;
    const general = tokenById.get(badge.generalUnitId);
    if (!general || general.cell === null) continue;
    const center = stagePoint(
      layout,
      cellCenterBase(layout, general.cell),
      zoom,
      panX,
      panY,
    );
    const fontSize = 20;
    const width = Math.max(132, estimateTextWidth(badge.name, fontSize) + 48);
    const height = 40;
    const x = center.x - width / 2;
    const y = center.y - 28 - height;
    context.save();
    context.globalAlpha = alpha;
    const badgeSkinned = drawUiSprite(
      context,
      "comp_formation_badge",
      "formed",
      { x, y, width, height },
    );
    if (!badgeSkinned) {
      fillRoundedRect(
        context,
        x,
        y,
        width,
        height,
        4,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        x,
        y,
        width,
        height,
        4,
        token(theme, "bar/bronze"),
        theme.stroke.l1,
      );
    }
    drawText(context, badge.name, center.x, y + height / 2, {
      size: fontSize,
      color: badgeSkinned ? "#1E1629" : token(theme, "decor/gold"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
    context.restore();
  }
}

function drawDetailCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  detail: BattleUnitDetailView,
): void {
  const rect = layout.detailRect;
  const closeVisual = layout.detailCloseVisualRect;
  if (rect === null || closeVisual === null) return;
  const detailSkinned = drawUiNineSlice(
    context,
    "comp_detail_card",
    "unit",
    rect,
    { inset: { left: 24, top: 24, right: 24, bottom: 24 } },
  );
  if (!detailSkinned) {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.overlay,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.overlay,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  drawText(
    context,
    detail.name,
    rect.x + 16,
    rect.y + 16 + layout.detailTitleSize / 2,
    {
      size: layout.detailTitleSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    detail.sideLabel,
    rect.x + rect.width - 72,
    rect.y + 16 + layout.detailTitleSize / 2,
    {
      size: layout.detailBodySize,
      color:
        detail.side === "ally"
          ? token(theme, "ally/blue")
          : token(theme, "enemy/red"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
  drawText(
    context,
    BATTLE_DETAIL_CLOSE_LABEL,
    closeVisual.x + closeVisual.width / 2,
    closeVisual.y + closeVisual.height / 2,
    {
      size: 34,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  const labelWidth = theme.preferences.largeText ? 108 : 96;
  const gap = 12;
  const valueX = rect.x + 16 + labelWidth + gap;
  for (const row of layout.detailRows) {
    const top = rect.y + row.top;
    drawText(context, row.label, rect.x + 16, top + row.lineHeight / 2, {
      size: layout.detailBodySize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
    row.lines.forEach((line, index) => {
      drawText(
        context,
        line,
        valueX,
        top + index * row.lineHeight + row.lineHeight / 2,
        {
          size: layout.detailBodySize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "middle",
        },
      );
    });
  }
}

function drawOps(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView | null,
  roundEndAlpha = 1,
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
  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(ops.x, ops.y, ops.width, theme.stroke.l1);
  context.restore();
  if (layout.roundEnd) {
    if (roundEndAlpha <= 0) return;
    const roundEndText =
      view === null
        ? BATTLE_ROUND_END_TEXT
        : `第 ${view.round} 回合结束 · 城墙 己 ${Math.round(view.walls.ally.hp)} / 敌 ${Math.round(view.walls.enemy.hp)}`;
    const roundEndSize = fitFontSize(
      roundEndText,
      theme.typography.body,
      LOGICAL_WIDTH - 40,
      16,
    );
    context.save();
    context.globalAlpha = context.globalAlpha * roundEndAlpha;
    drawText(
      context,
      roundEndText,
      LOGICAL_WIDTH / 2,
      ops.y + ops.height / 2,
      {
        size: roundEndSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    context.restore();
    return;
  }
  const techChip = layout.techChipRect;
  fillRoundedRect(
    context,
    techChip.x,
    techChip.y,
    techChip.width,
    techChip.height,
    techChip.height / 2,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    techChip.x,
    techChip.y,
    techChip.width,
    techChip.height,
    techChip.height / 2,
    token(theme, "action/primary"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.techChipText,
    techChip.x + techChip.width / 2,
    techChip.y + techChip.height / 2,
    {
      size: layout.techChipFontSize,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  const hint =
    view === null
      ? BATTLE_AUTO_HINT
      : `自动战斗中 · 第 ${view.round} 回合 · 剩余 ${layout.timerText}`;
  const hintSize = fitFontSize(
    hint,
    theme.typography.caption,
    techChip.x - 32,
    14,
  );
  drawText(context, hint, 20, ops.y + ops.height / 2, {
    size: hintSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
}

export interface BattleTechEnemyItemView {
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly tier: number;
  readonly tierText: string;
}

export interface BattleTechOverlayOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
}

export interface BattleTechOverlayRowLayout {
  readonly item: SelectedTechView;
  readonly rect: Rect;
  readonly iconRect: Rect;
  readonly nameX: number;
  readonly nameY: number;
  readonly effectX: number;
  readonly effectY: number;
  readonly targetX: number;
  readonly targetY: number;
}

export interface BattleTechOverlayTextLine {
  readonly text: string;
  readonly y: number;
  readonly size: number;
}

export interface BattleTechOverlayLayout {
  readonly screenId: typeof BATTLE_TECH_OVERLAY_SCREEN_ID;
  readonly maskRect: Rect;
  readonly cardRect: Rect;
  readonly innerX: number;
  readonly innerWidth: number;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleSize: number;
  readonly countChipRect: Rect;
  readonly countText: string;
  readonly countFontSize: number;
  readonly closeVisualRect: Rect;
  readonly closeHitRect: Rect;
  readonly dividerY: number;
  readonly allyHeaderY: number;
  readonly allyHeaderText: string;
  readonly allyHeaderSize: number;
  readonly allyRows: readonly BattleTechOverlayRowLayout[];
  readonly allyEmpty: boolean;
  readonly allyEmptyY: number;
  readonly enemyHeaderY: number;
  readonly enemyHeaderText: string;
  readonly enemyHeaderSize: number;
  readonly enemyLines: readonly BattleTechOverlayTextLine[];
  readonly hintY: number;
  readonly hintText: string;
  readonly hintSize: number;
  readonly closeButton: Rect;
  readonly closeLabel: string;
}

export function computeBattleTechOverlayLayout(
  theme: UiTheme,
  allyItems: readonly SelectedTechView[],
  enemyItems: readonly BattleTechEnemyItemView[],
  options: BattleTechOverlayOptions = {},
): BattleTechOverlayLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const pad = 16;
  const cardWidth = Math.min(690, LOGICAL_WIDTH - 32);
  const innerWidth = cardWidth - pad * 2;
  const headerHeight = 48;
  const titleSize = theme.typography.h3;
  const countText = `${BATTLE_TECH_ALLY_LABEL} · ${allyItems.length} 项`;
  const countFontSize = Math.max(14, theme.typography.micro - 2);
  const countWidth = Math.ceil(estimateTextWidth(countText, countFontSize)) + 22;
  const columns = allyItems.length > 3 ? 2 : 1;
  const rowGap = 6;
  const rowHeight = 80;
  const colGap = 8;
  const rowWidth = (innerWidth - colGap * (columns - 1)) / columns;
  const rowCount = Math.ceil(allyItems.length / columns);
  const rowsHeight =
    allyItems.length === 0
      ? 52
      : rowCount * rowHeight + (rowCount - 1) * rowGap;
  const allyHeaderHeight = 24;
  const enemyHeaderHeight = 24;
  const enemyHeaderSize = Math.max(16, theme.typography.micro - 2);
  const enemyText =
    enemyItems.length === 0
      ? BATTLE_TECH_ENEMY_EMPTY
      : enemyItems.map((item) => `${item.name} ${item.tierText}`).join("、");
  const enemyLinesRaw = wrapTextLines(
    enemyText,
    enemyHeaderSize,
    innerWidth,
    2,
  );
  const enemyLineHeight = Math.round(enemyHeaderSize * 1.35);
  const enemyHeight = Math.max(24, enemyLinesRaw.length * enemyLineHeight);
  const hintSize = theme.typography.micro;
  const hintHeight = 28;
  const closeHeight = 88;
  const cardHeight =
    pad +
    headerHeight +
    8 +
    1 +
    12 +
    allyHeaderHeight +
    8 +
    rowsHeight +
    12 +
    enemyHeaderHeight +
    6 +
    enemyHeight +
    12 +
    hintHeight +
    8 +
    closeHeight +
    pad;
  const availableTop = safeTop + 12;
  const availableBottom = logicalHeight - safeBottom - 12;
  const maxCardHeight = Math.max(320, availableBottom - availableTop);
  const height = Math.min(cardHeight, maxCardHeight);
  const cardY = Math.round(
    availableTop + Math.max(0, (availableBottom - availableTop - height) / 2),
  );
  const cardRect: Rect = Object.freeze({
    x: Math.round((LOGICAL_WIDTH - cardWidth) / 2),
    y: cardY,
    width: cardWidth,
    height,
  });
  const innerX = cardRect.x + pad;
  const titleY = cardRect.y + pad + headerHeight / 2;
  const titleWidth = estimateTextWidth(BATTLE_TECH_OVERLAY_TITLE, titleSize);
  const closeVisualRect: Rect = Object.freeze({
    x:
      cardRect.x +
      cardRect.width -
      pad -
      BATTLE_TECH_OVERLAY_CLOSE_VISUAL,
    y:
      cardRect.y +
      pad +
      (headerHeight - BATTLE_TECH_OVERLAY_CLOSE_VISUAL) / 2,
    width: BATTLE_TECH_OVERLAY_CLOSE_VISUAL,
    height: BATTLE_TECH_OVERLAY_CLOSE_VISUAL,
  });
  const countChipRect: Rect = Object.freeze({
    x: innerX + titleWidth + 12,
    y: cardRect.y + pad + (headerHeight - 32) / 2,
    width: countWidth,
    height: 32,
  });
  const closeHitRect: Rect = Object.freeze({
    x: closeVisualRect.x + closeVisualRect.width / 2 - 44,
    y: closeVisualRect.y + closeVisualRect.height / 2 - 44,
    width: 88,
    height: 88,
  });

  let cursor = cardRect.y + pad + headerHeight + 8;
  const dividerY = cursor;
  cursor += 1 + 12;
  const allyHeaderY = cursor + allyHeaderHeight / 2;
  cursor += allyHeaderHeight + 8;
  const allyRows: BattleTechOverlayRowLayout[] = [];
  for (let index = 0; index < allyItems.length; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const rect: Rect = Object.freeze({
      x: innerX + column * (rowWidth + colGap),
      y: cursor + row * (rowHeight + rowGap),
      width: rowWidth,
      height: rowHeight,
    });
    const iconSize = 44;
    const iconRect: Rect = Object.freeze({
      x: rect.x + 10,
      y: rect.y + (rect.height - iconSize) / 2,
      width: iconSize,
      height: iconSize,
    });
    const textX = rect.x + 10 + iconSize + 10;
    allyRows.push(
      Object.freeze({
        item: allyItems[index],
        rect,
        iconRect,
        nameX: textX,
        nameY: rect.y + 21,
        effectX: textX,
        effectY: rect.y + 44,
        targetX: textX,
        targetY: rect.y + 65,
      }),
    );
  }
  const allyEmptyY = cursor + rowsHeight / 2;
  cursor += rowsHeight + 12;
  const enemyHeaderY = cursor + enemyHeaderHeight / 2;
  const enemyHeaderText = `${BATTLE_TECH_ENEMY_LABEL} · ${enemyItems.length} 项 · ${BATTLE_TECH_ENEMY_NOTE}`;
  cursor += enemyHeaderHeight + 6;
  const enemyLines: BattleTechOverlayTextLine[] = [];
  let enemyCursor = cursor;
  for (const line of enemyLinesRaw) {
    enemyLines.push(
      Object.freeze({
        text: line,
        y: enemyCursor + enemyLineHeight / 2,
        size: enemyHeaderSize,
      }),
    );
    enemyCursor += enemyLineHeight;
  }
  cursor += enemyHeight + 12;
  const hintY = cursor + hintHeight / 2;
  cursor += hintHeight + 8;
  const closeButton: Rect = Object.freeze({
    x: innerX,
    y: cursor,
    width: innerWidth,
    height: closeHeight,
  });

  return Object.freeze({
    screenId: BATTLE_TECH_OVERLAY_SCREEN_ID,
    maskRect: Object.freeze({
      x: 0,
      y: 0,
      width: LOGICAL_WIDTH,
      height: logicalHeight,
    }),
    cardRect,
    innerX,
    innerWidth,
    titleX: innerX,
    titleY,
    titleSize,
    countChipRect,
    countText,
    countFontSize,
    closeVisualRect,
    closeHitRect,
    dividerY,
    allyHeaderY,
    allyHeaderText: `${BATTLE_TECH_ALLY_LABEL} · ${allyItems.length} 项`,
    allyHeaderSize: Math.max(16, theme.typography.micro - 2),
    allyRows: Object.freeze(allyRows),
    allyEmpty: allyItems.length === 0,
    allyEmptyY,
    enemyHeaderY,
    enemyHeaderText,
    enemyHeaderSize,
    enemyLines: Object.freeze(enemyLines),
    hintY,
    hintText: BATTLE_TECH_OVERLAY_HINT,
    hintSize,
    closeButton,
    closeLabel: BATTLE_TECH_OVERLAY_CLOSE_LABEL,
  });
}

export type BattleTechOverlayHit =
  | {
      readonly type: "close";
      readonly source: "close-icon" | "close-button" | "backdrop";
    }
  | null;

export function hitTestBattleTechOverlay(
  layout: BattleTechOverlayLayout,
  x: number,
  y: number,
): BattleTechOverlayHit {
  if (pointInRect(layout.closeHitRect, x, y)) {
    return { type: "close", source: "close-icon" };
  }
  if (
    hitTestButton(
      {
        id: "battle-tech-close",
        rect: layout.closeButton,
        label: layout.closeLabel,
        variant: "primary",
      },
      x,
      y,
    )
  ) {
    return { type: "close", source: "close-button" };
  }
  if (!pointInRect(layout.cardRect, x, y)) {
    return { type: "close", source: "backdrop" };
  }
  return null;
}

export function drawBattleTechOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleTechOverlayLayout,
  allyItems: readonly SelectedTechView[],
  enemyItems: readonly BattleTechEnemyItemView[],
): void {
  context.save();
  context.globalAlpha = OVERLAY_MASK_ALPHA;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(
    layout.maskRect.x,
    layout.maskRect.y,
    layout.maskRect.width,
    layout.maskRect.height,
  );
  context.restore();

  const card = layout.cardRect;
  const cardSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "dialog_9slice",
    card,
  );
  if (!cardSkinned) {
    fillRoundedRect(
      context,
      card.x,
      card.y,
      card.width,
      card.height,
      theme.radius.overlay,
      token(theme, "bg/base"),
    );
    strokeRoundedRect(
      context,
      card.x,
      card.y,
      card.width,
      card.height,
      theme.radius.overlay,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  drawText(context, BATTLE_TECH_OVERLAY_TITLE, layout.titleX, layout.titleY, {
    size: layout.titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "display",
  });
  const countChip = layout.countChipRect;
  const countChipSkinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    "chip_default",
    countChip,
    { slice: [16, 12, 16, 12] },
  );
  if (!countChipSkinned) {
    fillRoundedRect(
      context,
      countChip.x,
      countChip.y,
      countChip.width,
      countChip.height,
      countChip.height / 2,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      countChip.x,
      countChip.y,
      countChip.width,
      countChip.height,
      countChip.height / 2,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
  }
  drawText(
    context,
    layout.countText,
    countChip.x + countChip.width / 2,
    countChip.y + countChip.height / 2,
    {
      size: layout.countFontSize,
      color: countChipSkinned ? "#F1ECFA" : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  const close = layout.closeVisualRect;
  const closeSkinned = drawUiNineSlice(
    context,
    "button_icon_frame",
    "normal",
    close,
  );
  if (!closeSkinned) {
    fillRoundedRect(
      context,
      close.x,
      close.y,
      close.width,
      close.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      close.x,
      close.y,
      close.width,
      close.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  if (
    !drawUiIcon(
      context,
      "ico_action_family",
      "ico_action_close",
      close.x + close.width / 2,
      close.y + close.height / 2,
      Math.min(34, close.width - 8),
    )
  ) {
    drawText(
      context,
      "×",
      close.x + close.width / 2,
      close.y + close.height / 2,
      {
        size: theme.typography.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(layout.innerX, layout.dividerY, layout.innerWidth, 1);
  context.restore();

  drawText(
    context,
    layout.allyHeaderText,
    layout.innerX,
    layout.allyHeaderY,
    {
      size: layout.allyHeaderSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  if (layout.allyEmpty) {
    drawText(
      context,
      BATTLE_TECH_ALLY_EMPTY,
      layout.innerX + layout.innerWidth / 2,
      layout.allyEmptyY,
      {
        size: theme.typography.body,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
  } else {
    for (const row of layout.allyRows) {
      const r = row.rect;
      const rowSkinned = drawUiSprite(context, "comp_slot_card", "row", r);
      if (!rowSkinned) {
        fillRoundedRect(
          context,
          r.x,
          r.y,
          r.width,
          r.height,
          theme.radius.panel,
          token(theme, "bg/raised"),
        );
        strokeRoundedRect(
          context,
          r.x,
          r.y,
          r.width,
          r.height,
          theme.radius.panel,
          token(theme, "line/strong"),
          theme.stroke.l1,
        );
      }
      const icon = row.iconRect;
      if (!rowSkinned) {
        fillRoundedRect(
          context,
          icon.x,
          icon.y,
          icon.width,
          icon.height,
          theme.radius.panel,
          token(theme, "bg/raised2"),
        );
        strokeRoundedRect(
          context,
          icon.x,
          icon.y,
          icon.width,
          icon.height,
          theme.radius.panel,
          token(theme, "line/strong"),
          theme.stroke.l1,
        );
      }
      const techIconKey = techIconKeyFor(row.item.familyId || row.item.techId);
      if (
        !techIconKey ||
        !drawUiIcon(
          context,
          "ico_tech",
          techIconKey,
          icon.x + icon.width / 2,
          icon.y + icon.height / 2,
          Math.min(36, icon.width - 6),
        )
      ) {
        drawText(
          context,
          row.item.glyph,
          icon.x + icon.width / 2,
          icon.y + icon.height / 2,
          {
            size: theme.typography.glyphGeneral,
            color: token(theme, "decor/gold"),
            weight: "bold",
            align: "center",
            baseline: "middle",
            family: "display",
          },
        );
      }
      const nameSize = Math.max(18, theme.typography.body - 2);
      drawText(context, row.item.name, row.nameX, row.nameY, {
        size: nameSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
        family: "display",
      });
      const nameWidth = estimateTextWidth(row.item.name, nameSize);
      drawText(
        context,
        row.item.directionTierText,
        row.nameX + nameWidth + 8,
        row.nameY + 1,
        {
          size: Math.max(14, theme.typography.micro - 4),
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "middle",
        },
      );
      drawText(context, row.item.effectText, row.effectX, row.effectY, {
        size: Math.max(16, theme.typography.caption - 2),
        color: token(theme, "action/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      });
      drawText(context, row.item.targetText, row.targetX, row.targetY, {
        size: Math.max(14, theme.typography.micro - 4),
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      });
    }
  }

  drawText(
    context,
    layout.enemyHeaderText,
    layout.innerX,
    layout.enemyHeaderY,
    {
      size: layout.enemyHeaderSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  for (const line of layout.enemyLines) {
    drawText(context, line.text, layout.innerX, line.y, {
      size: line.size,
      color: token(theme, "text/primary"),
      align: "left",
      baseline: "middle",
    });
  }
  drawText(
    context,
    layout.hintText,
    layout.innerX + layout.innerWidth / 2,
    layout.hintY,
    {
      size: layout.hintSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  drawButton(context, theme, {
    id: "battle-tech-close",
    rect: layout.closeButton,
    label: layout.closeLabel,
    variant: "primary",
  });
  void enemyItems;
}

function pointInRect(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export interface BattleMapCameraView {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export function computeBattleMapEntryCamera(
  rect: Rect,
  progress: number,
): BattleMapCameraView {
  const clamped = clamp(progress, 0, 1);
  const eased = clamped * clamped * (3 - 2 * clamped);
  const scale = Math.min(
    rect.width / BATTLE_STAGE_WIDTH,
    rect.height / BATTLE_STAGE_HEIGHT,
  );
  const entry = zhexiaMap.entryCell("ally");
  const point = pixelFixedToPx(
    offsetToPixelFixed(
      axialToOffset({
        q: entry.col - Math.floor(entry.row / 2),
        r: entry.row,
      }),
    ),
  );
  const dx = point.x * scale - (BATTLE_STAGE_WIDTH * scale) / 2;
  const dy = point.y * scale - (BATTLE_STAGE_HEIGHT * scale) / 2;
  const endZoom = BATTLE_ZOOM_DEFAULT;
  return Object.freeze({
    zoom: 1 + (endZoom - 1) * eased,
    panX: eased === 0 ? 0 : -dx * endZoom * eased,
    panY: eased === 0 ? 0 : -dy * endZoom * eased,
  });
}

export function drawBattleMapCamera(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  camera: BattleMapCameraView,
): void {
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  const scale = Math.min(
    rect.width / BATTLE_STAGE_WIDTH,
    rect.height / BATTLE_STAGE_HEIGHT,
  );
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const cellRadius = 18 * scale * camera.zoom;
  const plainFill = token(theme, "bg/base");
  const wallFill = token(theme, "line/strong");
  const mountainFill = token(theme, "text/disabled");
  const clipRect = context.rect;
  const clipPath = context.clip;
  const clipped = typeof clipRect === "function" && typeof clipPath === "function";
  if (clipped) {
    context.save();
    context.beginPath();
    clipRect.call(context, rect.x, rect.y, rect.width, rect.height);
    clipPath.call(context);
  }
  for (const cell of zhexiaMap.cells) {
    const point = pixelFixedToPx(
      offsetToPixelFixed(
        axialToOffset({
          q: cell.col - Math.floor(cell.row / 2),
          r: cell.row,
        }),
      ),
    );
    const baseX = point.x * scale - (BATTLE_STAGE_WIDTH * scale) / 2;
    const baseY = point.y * scale - (BATTLE_STAGE_HEIGHT * scale) / 2;
    const cx = centerX + baseX * camera.zoom + camera.panX;
    const cy = centerY + baseY * camera.zoom + camera.panY;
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
    drawHexCell(context, cx, cy, cellRadius, fill);
  }
  if (clipped) {
    context.restore();
  }
}

export interface BattleRenderExtras {
  readonly detail?: BattleUnitDetailView | null;
  readonly elapsedMs?: number;
  readonly panX?: number;
  readonly panY?: number;
  readonly openingProgress?: number;
  readonly roundEndAlpha?: number;
  readonly techOverlay?: {
    readonly layout: BattleTechOverlayLayout;
    readonly allyItems: readonly SelectedTechView[];
    readonly enemyItems: readonly BattleTechEnemyItemView[];
  } | null;
}

function drawEntryOpeningOverlay(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  progress: number,
): void {
  const clamped = clamp(progress, 0, 1);
  const alpha = 1 - clamped * clamped * (3 - 2 * clamped);
  if (alpha <= 0) return;
  context.save();
  context.globalAlpha = context.globalAlpha * alpha;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
}

export function drawBattle(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: BattleLayout,
  view: BattleView | null,
  extras: BattleRenderExtras = {},
): void {
  const zoom = layout.zoom;
  const panX = extras.panX ?? layout.panX;
  const panY = extras.panY ?? layout.panY;
  const detail = extras.detail ?? null;
  const elapsedMs = extras.elapsedMs ?? 0;

  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const opening = extras.openingProgress;
  const animating =
    typeof opening === "number" && Number.isFinite(opening) && opening < 1;
  const openingClamped = animating ? clamp(opening, 0, 1) : 1;
  const openingEased = animating ? easeOutCubic(openingClamped) : 1;
  const hudAlpha = animating
    ? clamp(
        (openingClamped * BATTLE_ENTRY_MS) / BATTLE_ENTRY_HUD_MS,
        0,
        1,
      )
    : 1;
  const field = layout.fieldRect;
  const centerX = field.x + field.width / 2;
  const centerY = field.y + field.height / 2;

  context.save();
  if (animating && typeof context.translate === "function" && typeof context.scale === "function") {
    const pushScale = 0.94 + 0.06 * openingEased;
    context.translate(centerX, centerY);
    context.scale(pushScale, pushScale);
    context.translate(-centerX, -centerY);
  }
  drawBattlefieldBase(context, theme, layout);

  const clipped = beginBattlefieldClip(context, layout);
  drawBattlefieldCells(context, theme, layout, zoom, panX, panY);
  if (view !== null) {
    drawFormationLines(context, theme, layout, view, zoom, panX, panY);
    const drawable = view.tokens.filter(
      (entry) =>
        entry.cell !== null && !entry.dead && entry.hp > 0 &&
        entry.status === "on_field",
    );
    for (const tokenView of drawable) {
      if (tokenView.id === detail?.unitId) continue;
      drawToken(
        context,
        theme,
        layout,
        view,
        tokenView,
        zoom,
        panX,
        panY,
        false,
      );
    }
    for (const tokenView of drawable) {
      if (tokenView.id !== detail?.unitId) continue;
      drawToken(
        context,
        theme,
        layout,
        view,
        tokenView,
        zoom,
        panX,
        panY,
        true,
      );
    }
    // Battlefield prompts/broadcasts are intentionally suppressed.
  }
  if (clipped) {
    context.restore();
  }

  drawWallBand(
    context,
    theme,
    layout.enemyWallBandRect,
    BATTLE_ENEMY_WALL_LABEL,
    view?.walls.enemy ?? {
      side: "enemy",
      hp: 0,
      maxHp: 1,
      ratio: 0,
      hpText: "—",
      percentText: "—",
      shieldRemaining: 0,
      shieldQuota: 0,
      pendingEntry: null,
    },
    layout.stageScale,
  );
  drawWallBand(
    context,
    theme,
    layout.allyWallBandRect,
    BATTLE_ALLY_WALL_LABEL,
    view?.walls.ally ?? {
      side: "ally",
      hp: 0,
      maxHp: 1,
      ratio: 0,
      hpText: "—",
      percentText: "—",
      shieldRemaining: 0,
      shieldQuota: 0,
      pendingEntry: 0,
    },
    layout.stageScale,
  );
  context.restore();

  if (animating) {
    const inkT = clamp(
      (openingClamped * BATTLE_ENTRY_MS) / BATTLE_ENTRY_INK_MS,
      0,
      1,
    );
    if (inkT < 1) {
      context.save();
      context.globalAlpha = context.globalAlpha * (1 - inkT) * 0.2;
      context.fillStyle = token(theme, "bg/overlay");
      context.fillRect(field.x, field.y, field.width, field.height * inkT);
      context.globalAlpha = context.globalAlpha * 0.55;
      context.fillStyle = token(theme, "action/primary");
      context.fillRect(
        field.x,
        Math.max(field.y, field.y + field.height * inkT - 2),
        field.width,
        4,
      );
      context.restore();
    }
  }

  context.save();
  if (hudAlpha < 1) {
    context.globalAlpha = context.globalAlpha * hudAlpha;
  }
  drawTopBar(context, theme, layout);
  if (detail !== null) {
    drawDetailCard(context, theme, layout, detail);
  }
  drawOps(context, theme, layout, view, extras.roundEndAlpha ?? 1);
  if (extras.techOverlay) {
    drawBattleTechOverlay(
      context,
      theme,
      extras.techOverlay.layout,
      extras.techOverlay.allyItems,
      extras.techOverlay.enemyItems,
    );
  }
  context.restore();
}

export type BattleHitTarget =
  | { readonly kind: "back" }
  | { readonly kind: "settings" }
  | { readonly kind: "tech" }
  | { readonly kind: "detail-close" }
  | { readonly kind: "unit"; readonly unitId: string };

export function hitTestBattleUnit(
  layout: BattleLayout,
  view: BattleView | null,
  x: number,
  y: number,
): string | null {
  if (view === null) return null;
  if (!pointInRect(layout.fieldRect, x, y)) return null;
  let bestId: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  const slop = BATTLE_HIT_SIZE / 2;
  for (const entry of view.tokens) {
    if (
      entry.dead ||
      entry.hp <= 0 ||
      entry.status !== "on_field" ||
      entry.cell === null
    ) {
      continue;
    }
    const center = stagePoint(
      layout,
      cellCenterBase(layout, entry.cell),
      layout.zoom,
      layout.panX,
      layout.panY,
    );
    const dx = x - center.x;
    const dy = y - center.y;
    if (Math.abs(dx) > slop || Math.abs(dy) > slop) continue;
    const distance = Math.hypot(dx, dy);
    if (
      distance < bestDistance ||
      (distance === bestDistance && bestId !== null && entry.id < bestId)
    ) {
      bestDistance = distance;
      bestId = entry.id;
    }
  }
  return bestId;
}

export function hitTestBattle(
  layout: BattleLayout,
  view: BattleView | null,
  x: number,
  y: number,
): BattleHitTarget | null {
  if (pointInRect(layout.backRect, x, y)) return { kind: "back" };
  if (pointInRect(layout.settingsRect, x, y)) return { kind: "settings" };
  const techHit: Rect = Object.freeze({
    x: layout.techChipRect.x - 8,
    y: layout.techChipRect.y - 22,
    width: layout.techChipRect.width + 8,
    height: 88,
  });
  if (pointInRect(techHit, x, y)) return { kind: "tech" };
  if (
    layout.detailCloseHitRect !== null &&
    pointInRect(layout.detailCloseHitRect, x, y)
  ) {
    return { kind: "detail-close" };
  }
  if (layout.detailRect !== null && pointInRect(layout.detailRect, x, y)) {
    return null;
  }
  const unitId = hitTestBattleUnit(layout, view, x, y);
  if (unitId !== null) return { kind: "unit", unitId };
  return null;
}

export interface BattleStateEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: string;
  readonly phase: string;
  readonly round: number;
  readonly at: number;
}

export interface BattleBackEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: string;
  readonly at: number;
  readonly source: "tap" | "system";
}

export interface BattleSettingsEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: string;
  readonly at: number;
}

export interface BattleUnitSelectEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly overlayId: typeof UNIT_DETAIL_OVERLAY_ID;
  readonly unitId: string;
  readonly source: "tap" | "longPress";
  readonly at: number;
}

export interface BattleUnitDetailCloseEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly overlayId: typeof UNIT_DETAIL_OVERLAY_ID;
  readonly unitId: string | null;
  readonly source: "close" | "blank" | "reselect";
  readonly at: number;
}

export interface BattleZoomEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly at: number;
}

export interface BattleRoundEndEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: typeof BATTLE_STATE_IDS.roundEnd;
  readonly round: number;
  readonly result: string;
  readonly reason: string;
  readonly at: number;
}

export interface BattleFinishedEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly round: number;
  readonly at: number;
  readonly result: string;
  readonly reason: string;
  readonly outcome: MatchOutcome | null;
  readonly record: BattleRecord;
}

export interface BattleExitConfirmedEvent {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly at: number;
  readonly result: MatchResult;
}

export interface BattleCameraState {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export interface BattlePageOptions {
  readonly controller: MatchController;
  readonly tables?: Readonly<Record<string, readonly Record<string, unknown>[]>>;
  readonly app?: AppShell | null;
  readonly theme?: UiTheme;
  readonly preferences?: UiPreferences;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly round?: number;
  readonly initialCamera?: BattleCameraState | null;
  readonly entryOpeningMs?: number;
  readonly onCameraChange?: (camera: BattleCameraState) => void;
  readonly onStateChange?: (event: BattleStateEvent) => void;
  readonly onBack?: (event: BattleBackEvent) => void;
  readonly onSettings?: (event: BattleSettingsEvent) => void;
  readonly onUnitSelect?: (event: BattleUnitSelectEvent) => void;
  readonly onUnitDetailClose?: (event: BattleUnitDetailCloseEvent) => void;
  readonly onZoomChange?: (event: BattleZoomEvent) => void;
  readonly onRoundEndStart?: (event: BattleRoundEndEvent) => void;
  readonly onBattleFinished?: (event: BattleFinishedEvent) => void;
  readonly onExitConfirmed?: (event: BattleExitConfirmedEvent) => void;
}

export interface BattlePageState {
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly stateId: string;
  readonly phase: string;
  readonly round: number;
  readonly roundsTotal: number;
  readonly tick: number;
  readonly tickCount: number;
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly lod: boolean;
  readonly onFieldCount: number;
  readonly tokenSizePx: number;
  readonly injurySizePx: number;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly openingProgress: number;
  readonly selectedUnitId: string | null;
  readonly detail: BattleUnitDetailView | null;
  readonly visibleBroadcasts: readonly BattleBroadcast[];
  readonly formationBadges: readonly BattleFormationBadge[];
  readonly roundEndActive: boolean;
  readonly finished: boolean;
  readonly lastAction: string | null;
  readonly seenStateIds: readonly string[];
  readonly stateEvents: readonly BattleStateEvent[];
  readonly techCount: number;
  readonly techOverlayOpen: boolean;
  readonly techOverlay: BattleTechOverlayLayout;
  readonly techViews: readonly SelectedTechView[];
  readonly enemyTechs: readonly BattleTechEnemyItemView[];
  readonly view: BattleView | null;
  readonly safeArea: SafeAreaInsets;
  readonly layout: BattleLayout;
}

export interface BattlePage extends Page {
  getState(): BattlePageState;
  requestExit(source: "tap" | "system"): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createBattlePage(options: BattlePageOptions): BattlePage {
  const now = options.now ?? Date.now;
  const app = options.app ?? null;
  const theme = options.theme ?? createTheme(options.preferences);
  const tables = options.tables ?? {};
  const controller = options.controller;
  const roundsTotal = controller.getConfig().roundsTotal;

  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let entered = false;
  let lastNow = now();
  let battleRound: number | null = options.round ?? null;
  let record: BattleRecord | null = null;
  let lastView: BattleView | null = null;
  let lastStateId: string | null = null;
  let lastChipText = "第 1/10 回合 · 战斗";
  let lastTimerText = "0.0s";
  let lastPhase = "battle";
  let lastRoundEndActive = false;
  let lastRoundEndAlpha = 0;
  let lastElapsedMs = 0;
  const entryOpeningMs =
    typeof options.entryOpeningMs === "number" &&
    Number.isFinite(options.entryOpeningMs)
      ? Math.max(0, options.entryOpeningMs)
      : 0;
  let enteredAt: number | null = null;
  let lastOpeningProgress = 1;
  let lastAction: string | null = null;
  let selectedUnitId: string | null = null;
  let zoom = BATTLE_ZOOM_BASE as number;
  let panX = 0;
  let panY = 0;
  let roundEndEmitted = false;
  let finishEmitted = false;
  let exitConfirmOpen = false;
  let techOverlayOpen = false;
  const seenStateIds: string[] = [];
  const stateEvents: BattleStateEvent[] = [];
  const initialCamera = options.initialCamera ?? null;
  if (initialCamera !== null) {
    zoom = clamp(
      Number.isFinite(initialCamera.zoom) ? initialCamera.zoom : BATTLE_ZOOM_BASE,
      BATTLE_ZOOM_MIN,
      BATTLE_ZOOM_MAX,
    );
    panX = Number.isFinite(initialCamera.panX) ? initialCamera.panX : 0;
    panY = Number.isFinite(initialCamera.panY) ? initialCamera.panY : 0;
  }
  const activePointers = new Map<number, { readonly x: number; readonly y: number }>();
  let suppressTap = false;
  let pinch: {
    readonly pointerIds: readonly [number, number];
    readonly startDist: number;
    readonly startZoom: number;
    readonly anchorBaseX: number;
    readonly anchorBaseY: number;
  } | null = null;
  let drag: {
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    readonly startPanX: number;
    readonly startPanY: number;
    moved: boolean;
    blocked: boolean;
  } | null = null;

  const entryTargetPan = (
    zoomValue: number,
  ): { readonly panX: number; readonly panY: number } => {
    const baseLayout = computeBattleLayout(
      theme,
      {
        stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
        chipText: lastChipText,
        timerText: lastTimerText,
        zoom: zoomValue,
        roundEnd: lastRoundEndActive,
      },
      { safeTop: safeArea.topStart, safeBottom: safeArea.bottomSafe, logicalHeight: safeArea.logicalHeight, capsule: safeArea.capsule },
    );
    const entry = zhexiaMap.entryCell("ally");
    const cell = {
      q: entry.col - Math.floor(entry.row / 2),
      r: entry.row,
    };
    const base = cellCenterBase(baseLayout, cell);
    const centerX = baseLayout.stageRect.x + baseLayout.stageRect.width / 2;
    const centerY = baseLayout.stageRect.y + baseLayout.stageRect.height / 2;
    return {
      panX: -(base.x - centerX) * zoomValue,
      panY: -(base.y - centerY) * zoomValue,
    };
  };

  const clampPan = (
    nextX: number,
    nextY: number,
    nextZoom: number,
  ): { readonly panX: number; readonly panY: number } => {
    const base = computeBattleLayout(
      theme,
      {
        stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
        chipText: lastChipText,
        timerText: lastTimerText,
        zoom: nextZoom,
        roundEnd: lastRoundEndActive,
      },
      { safeTop: safeArea.topStart, safeBottom: safeArea.bottomSafe, logicalHeight: safeArea.logicalHeight, capsule: safeArea.capsule },
    );
    if (nextZoom <= BATTLE_ZOOM_BASE) {
      return { panX: 0, panY: 0 };
    }
    const entryPan = entryTargetPan(nextZoom);
    const extraX = Math.max(
      0,
      (base.stageRect.width * nextZoom - base.fieldRect.width) / 2,
      Math.abs(entryPan.panX),
    );
    const extraY = Math.max(
      0,
      (base.stageRect.height * nextZoom - base.fieldRect.height) / 2,
      Math.abs(entryPan.panY),
    );
    return {
      panX: clamp(nextX, -extraX, extraX),
      panY: clamp(nextY, -extraY, extraY),
    };
  };

  const emitCamera = (at: number): void => {
    const camera: BattleCameraState = Object.freeze({ zoom, panX, panY });
    options.onCameraChange?.(camera);
    options.onZoomChange?.(
      Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        zoom,
        panX,
        panY,
        at,
      }),
    );
  };

  const buildTechOverlayItems = (): {
    readonly allyItems: readonly SelectedTechView[];
    readonly enemyItems: readonly BattleTechEnemyItemView[];
  } => {
    const ally = record?.tech?.player ?? [];
    const enemy = record?.tech?.ai ?? [];
    return {
      allyItems: buildSelectedTechViews(ally, tables),
      enemyItems: Object.freeze(
        enemy.map((item) =>
          Object.freeze({
            familyId: item.familyId,
            techId: item.techId,
            name: item.name,
            tier: item.tier,
            tierText: `T${item.tier}`,
          }),
        ),
      ),
    };
  };

  const computeTechOverlay = (): BattleTechOverlayLayout => {
    const { allyItems, enemyItems } = buildTechOverlayItems();
    return computeBattleTechOverlayLayout(theme, allyItems, enemyItems, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });
  };

  const computeLayoutFor = (
    view: BattleView | null,
  ): {
    readonly layout: BattleLayout;
    readonly detail: BattleUnitDetailView | null;
  } => {
    const techCount = record?.tech?.player.length ?? 0;
    const detail =
      selectedUnitId === null || view === null
        ? null
        : buildBattleUnitDetail(
            view,
            selectedUnitId,
            tables,
            record?.tech?.player,
          );
    const optionsInsets = { safeTop: safeArea.topStart, safeBottom: safeArea.bottomSafe, logicalHeight: safeArea.logicalHeight, capsule: safeArea.capsule };
    const provisional = computeBattleLayout(
      theme,
      {
        stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
        chipText: lastChipText,
        timerText: lastTimerText,
        zoom,
        panX,
        panY,
        roundEnd: lastRoundEndActive,
        techCount,
        detail: null,
        selectedAnchor: null,
      },
      optionsInsets,
    );
    let anchor: { readonly x: number; readonly y: number } | null = null;
    if (detail !== null && view !== null) {
      let token = view.tokens.find((entry) => entry.id === detail.unitId);
      if (token === undefined) {
        token = view.deadTokens.find((entry) => entry.id === detail.unitId);
      }
      if (token !== undefined && token.cell !== null) {
        anchor = stagePoint(
          provisional,
          cellCenterBase(provisional, token.cell),
          zoom,
          panX,
          panY,
        );
      }
    }
    const layout = computeBattleLayout(
      theme,
      {
        stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
        chipText: lastChipText,
        timerText: lastTimerText,
        zoom,
        panX,
        panY,
        roundEnd: lastRoundEndActive,
        techCount,
        detail,
        selectedAnchor: anchor,
      },
      optionsInsets,
    );
    return { layout, detail };
  };

  const recordStateEvent = (
    stateId: string,
    phase: string,
    round: number,
    at: number,
  ): void => {
    if (seenStateIds[seenStateIds.length - 1] !== stateId) {
      seenStateIds.push(stateId);
      const event: BattleStateEvent = Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        stateId,
        phase,
        round,
        at,
      });
      stateEvents.push(event);
      options.onStateChange?.(event);
    }
  };

  const tick = (at: number): void => {
    const effective = Math.max(at, lastNow);
    lastNow = effective;
    if (entryOpeningMs > 0 && enteredAt !== null && !theme.preferences.reducedMotion) {
      lastOpeningProgress = clamp((effective - enteredAt) / entryOpeningMs, 0, 1);
    } else {
      lastOpeningProgress = 1;
    }
    controller.update(effective);
    const snapshot = controller.getState(effective);
    if (battleRound === null) {
      if (snapshot.phase === "battle") {
        battleRound = snapshot.round;
      } else {
        const latest = controller.getBattleRecord();
        battleRound = latest?.round ?? snapshot.round;
      }
    }
    const found = controller.getBattleRecord(battleRound);
    if (found !== null) record = found;
    if (record === null) {
      lastView = null;
      return;
    }
    const rawElapsed = Math.max(0, effective - record.startedAt);
    const viewElapsed = Math.min(rawElapsed, record.durationMs);
    const endedAt = record.startedAt + record.durationMs;
    lastElapsedMs = viewElapsed;
    lastView = buildBattleView(record, tables, { elapsedMs: viewElapsed });
    lastRoundEndActive = effective >= endedAt;
    if (lastRoundEndActive) {
      const sinceEnd = Math.max(0, effective - endedAt);
      lastRoundEndAlpha = clamp(
        Math.min(sinceEnd / 120, (BATTLE_ROUND_END_MS - sinceEnd) / 300),
        0,
        1,
      );
    } else {
      lastRoundEndAlpha = 0;
    }
    lastPhase = snapshot.phase;
    lastChipText = `第 ${record.round}/${roundsTotal} 回合 · 战斗`;
    const remainingMs = Math.max(0, record.durationMs - viewElapsed);
    lastTimerText = `${(remainingMs / 1000).toFixed(1)}s`;
    const stateId = lastRoundEndActive
      ? BATTLE_STATE_IDS.roundEnd
      : lastView.lod
        ? BATTLE_STATE_IDS.lod
        : BATTLE_STATE_IDS.battle;
    lastStateId = stateId;
    recordStateEvent(stateId, snapshot.phase, record.round, effective);

    if (lastRoundEndActive) {
      if (!roundEndEmitted) {
        roundEndEmitted = true;
        lastAction = "round-end";
        options.onRoundEndStart?.(
          Object.freeze({
            pageId: BATTLE_PAGE_ID,
            screenId: BATTLE_SCREEN_ID,
            stateId: BATTLE_STATE_IDS.roundEnd,
            round: record.round,
            result: record.result.result,
            reason: record.result.reason,
            at: effective,
          }),
        );
      }
      const sinceEnd = effective - endedAt;
      if (sinceEnd >= BATTLE_ROUND_END_MS && !finishEmitted) {
        finishEmitted = true;
        lastAction = "battle-finished";
        const result = controller.getResult();
        options.onBattleFinished?.(
          Object.freeze({
            pageId: BATTLE_PAGE_ID,
            screenId: BATTLE_SCREEN_ID,
            round: record.round,
            at: effective,
            result: record.result.result,
            reason: record.result.reason,
            outcome: result?.outcome ?? null,
            record,
          }),
        );
      }
    }

    if (selectedUnitId !== null && lastView !== null) {
      const detail = buildBattleUnitDetail(lastView, selectedUnitId, tables);
      if (detail === null) {
        selectedUnitId = null;
      }
    }
  };

  const closeDetail = (source: "close" | "blank" | "reselect", at: number): void => {
    const previous = selectedUnitId;
    if (previous === null) return;
    selectedUnitId = null;
    lastAction = `detail-close-${source}`;
    options.onUnitDetailClose?.(
      Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        overlayId: UNIT_DETAIL_OVERLAY_ID,
        unitId: previous,
        source,
        at,
      }),
    );
  };

  const selectUnit = (
    unitId: string,
    source: "tap" | "longPress",
    at: number,
  ): void => {
    if (selectedUnitId !== null && selectedUnitId !== unitId) {
      closeDetail("reselect", at);
    }
    selectedUnitId = unitId;
    lastAction = source === "longPress" ? "detail-open-long-press" : "detail-open";
    options.onUnitSelect?.(
      Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        overlayId: UNIT_DETAIL_OVERLAY_ID,
        unitId,
        source,
        at,
      }),
    );
  };

  const applyZoom = (nextZoom: number, at: number): void => {
    const clamped = clamp(nextZoom, BATTLE_ZOOM_MIN, BATTLE_ZOOM_MAX);
    zoom = clamped;
    if (zoom <= BATTLE_ZOOM_BASE) {
      panX = 0;
      panY = 0;
    } else {
      const clampedPan = clampPan(panX, panY, zoom);
      panX = clampedPan.panX;
      panY = clampedPan.panY;
    }
    lastAction = `zoom-${Math.round(zoom * 100)}%`;
    emitCamera(at);
  };

  const requestExit = (source: "tap" | "system"): void => {
    const at = Math.max(now(), lastNow);
    lastNow = at;
    lastAction = "request-exit";
    options.onBack?.(
      Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
        at,
        source,
      }),
    );
    if (!app) return;
    if (exitConfirmOpen) return;
    exitConfirmOpen = true;
    openExitConfirm(app, theme, {
      remainingSeconds: () => {
        const current = Math.max(now(), lastNow);
        if (record === null) return 0;
        return Math.max(
          0,
          Math.ceil(
            (record.startedAt + record.durationMs - current) / 1000,
          ),
        );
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
          options.onExitConfirmed?.(
            Object.freeze({
              pageId: BATTLE_PAGE_ID,
              screenId: BATTLE_SCREEN_ID,
              at: currentAt,
              result: abortResult.result,
            }),
          );
        }
        if (app.getState().currentPageId === BATTLE_PAGE_ID) {
          app.popPage();
        }
      },
    });
  };

  const page: BattlePage = {
    id: BATTLE_PAGE_ID,
    onEnter() {
      if (!entered) {
        entered = true;
        enteredAt = now();
        tick(enteredAt);
        if (initialCamera === null) {
          zoom = BATTLE_ZOOM_DEFAULT;
          const targetPan = entryTargetPan(zoom);
          panX = targetPan.panX;
          panY = targetPan.panY;
        }
      }
    },
    update(_deltaMs: number, at: number) {
      tick(at);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const { layout, detail } = computeLayoutFor(lastView);
      let techOverlay: BattleRenderExtras["techOverlay"] = null;
      if (techOverlayOpen) {
        const items = buildTechOverlayItems();
        techOverlay = {
          layout: computeBattleTechOverlayLayout(
            theme,
            items.allyItems,
            items.enemyItems,
            {
              safeTop: safeArea.topStart,
              safeBottom: safeArea.bottomSafe,
              logicalHeight: safeArea.logicalHeight,
            },
          ),
          allyItems: items.allyItems,
          enemyItems: items.enemyItems,
        };
      }
      drawBattle(frame.context, theme, layout, lastView, {
        detail,
        elapsedMs: lastElapsedMs,
        panX,
        panY,
        openingProgress: lastOpeningProgress,
        roundEndAlpha: lastRoundEndAlpha,
        techOverlay,
      });
    },
    onInput(input: TouchInput) {
      if (techOverlayOpen) {
        if (input.type === "tap" || input.type === "longPress") {
          tick(now());
          const overlay = computeTechOverlay();
          const overlayHit = hitTestBattleTechOverlay(
            overlay,
            input.x,
            input.y,
          );
          if (overlayHit !== null && overlayHit.type === "close") {
            techOverlayOpen = false;
            lastAction = `tech-overlay-close-${overlayHit.source}`;
          }
        }
        return true;
      }
      const beginPinchOrUpdate = (): void => {
        const entries = [...activePointers.entries()];
        const first = entries[0];
        const second = entries[1];
        if (first === undefined || second === undefined) {
          pinch = null;
          return;
        }
        const p1 = first[1];
        const p2 = second[1];
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const dist = Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y));
        const { layout } = computeLayoutFor(lastView);
        const stageCx = layout.stageRect.x + layout.stageRect.width / 2;
        const stageCy = layout.stageRect.y + layout.stageRect.height / 2;
        pinch = {
          pointerIds: [first[0], second[0]],
          startDist: dist,
          startZoom: zoom,
          anchorBaseX: stageCx + (midX - stageCx - panX) / zoom,
          anchorBaseY: stageCy + (midY - stageCy - panY) / zoom,
        };
        drag = null;
        suppressTap = true;
      };

      if (input.type === "start") {
        if (activePointers.size === 0) {
          suppressTap = false;
          pinch = null;
        }
        tick(now());
        activePointers.set(input.pointerId, { x: input.x, y: input.y });
        const { layout } = computeLayoutFor(lastView);
        if (activePointers.size === 1) {
          const controlHit = hitTestBattle(layout, lastView, input.x, input.y);
          drag = {
            pointerId: input.pointerId,
            startX: input.x,
            startY: input.y,
            startPanX: panX,
            startPanY: panY,
            moved: false,
            blocked: controlHit !== null || zoom <= BATTLE_ZOOM_BASE,
          };
        } else if (activePointers.size === 2) {
          beginPinchOrUpdate();
        } else {
          drag = null;
          suppressTap = true;
        }
        return false;
      }
      if (input.type === "move") {
        if (activePointers.has(input.pointerId)) {
          activePointers.set(input.pointerId, { x: input.x, y: input.y });
        }
        if (pinch !== null) {
          const first = activePointers.get(pinch.pointerIds[0]);
          const second = activePointers.get(pinch.pointerIds[1]);
          if (first !== undefined && second !== undefined) {
            const midX = (first.x + second.x) / 2;
            const midY = (first.y + second.y) / 2;
            const dist = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
            const nextZoom = clamp(
              pinch.startZoom * (dist / pinch.startDist),
              BATTLE_ZOOM_MIN,
              BATTLE_ZOOM_MAX,
            );
            const { layout } = computeLayoutFor(lastView);
            const stageCx = layout.stageRect.x + layout.stageRect.width / 2;
            const stageCy = layout.stageRect.y + layout.stageRect.height / 2;
            const desiredPanX =
              midX - stageCx - (pinch.anchorBaseX - stageCx) * nextZoom;
            const desiredPanY =
              midY - stageCy - (pinch.anchorBaseY - stageCy) * nextZoom;
            const clampedPan = clampPan(desiredPanX, desiredPanY, nextZoom);
            zoom = nextZoom;
            panX = clampedPan.panX;
            panY = clampedPan.panY;
            lastAction = "pinch-zoom";
            emitCamera(lastNow);
          }
          return true;
        }
        if (drag === null || drag.blocked) return false;
        if (drag.pointerId !== input.pointerId) return false;
        const dx = input.x - drag.startX;
        const dy = input.y - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) < 8) return false;
        drag.moved = true;
        const clampedPan = clampPan(drag.startPanX + dx, drag.startPanY + dy, zoom);
        panX = clampedPan.panX;
        panY = clampedPan.panY;
        lastAction = "pan";
        options.onCameraChange?.(Object.freeze({ zoom, panX, panY }));
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        activePointers.delete(input.pointerId);
        const wasPinch = pinch !== null;
        if (wasPinch) {
          pinch = null;
          drag = null;
          suppressTap = true;
          return true;
        }
        const wasDrag = drag?.moved === true;
        drag = null;
        return wasDrag;
      }
      if (input.type !== "tap" && input.type !== "longPress") return false;
      if (suppressTap || pinch !== null || activePointers.size > 1) {
        return true;
      }
      tick(now());
      const { layout, detail } = computeLayoutFor(lastView);
      const hit = hitTestBattle(layout, lastView, input.x, input.y);
      if (hit !== null) {
        if (hit.kind === "back") {
          requestExit("tap");
          return true;
        }
        if (hit.kind === "settings") {
          lastAction = "settings";
          options.onSettings?.(
            Object.freeze({
              pageId: BATTLE_PAGE_ID,
              screenId: BATTLE_SCREEN_ID,
              stateId: lastStateId ?? BATTLE_STATE_IDS.battle,
              at: lastNow,
            }),
          );
          return true;
        }
        if (hit.kind === "tech") {
          techOverlayOpen = true;
          lastAction = "tech-overlay-open";
          return true;
        }
        if (hit.kind === "detail-close") {
          closeDetail("close", lastNow);
          return true;
        }
        if (hit.kind === "unit") {
          if (input.type === "longPress") {
            selectUnit(hit.unitId, "longPress", lastNow);
          } else {
            selectUnit(hit.unitId, "tap", lastNow);
          }
          return true;
        }
      }
      if (detail !== null) {
        if (layout.detailRect !== null && pointInRect(layout.detailRect, input.x, input.y)) {
          return true;
        }
        closeDetail("blank", lastNow);
        return true;
      }
      return false;
    },
    handleBack() {
      if (techOverlayOpen) {
        techOverlayOpen = false;
        lastAction = "tech-overlay-close-system";
        return true;
      }
      tick(now());
      requestExit("system");
      return true;
    },
    getState(): BattlePageState {
      const { layout, detail } = computeLayoutFor(lastView);
      const stateId = lastStateId ?? BATTLE_STATE_IDS.battle;
      const overlayItems = buildTechOverlayItems();
      const techOverlay = computeBattleTechOverlayLayout(
        theme,
        overlayItems.allyItems,
        overlayItems.enemyItems,
        {
          safeTop: safeArea.topStart,
          safeBottom: safeArea.bottomSafe,
          logicalHeight: safeArea.logicalHeight,
        },
      );
      return Object.freeze({
        pageId: BATTLE_PAGE_ID,
        screenId: BATTLE_SCREEN_ID,
        stateId,
        phase: lastPhase,
        round: record?.round ?? battleRound ?? 1,
        roundsTotal,
        tick: lastView?.tick ?? 0,
        tickCount: lastView?.tickCount ?? 0,
        elapsedMs: lastElapsedMs,
        durationMs: lastView?.durationMs ?? 0,
        lod: lastView?.lod ?? false,
        onFieldCount: lastView?.onFieldCount ?? 0,
        tokenSizePx: lastView?.tokenSizePx ?? BATTLE_TOKEN_PX,
        injurySizePx: lastView?.injurySizePx ?? 10,
        zoom,
        panX,
        panY,
        openingProgress: lastOpeningProgress,
        selectedUnitId,
        detail,
        visibleBroadcasts: lastView?.visibleBroadcasts ?? Object.freeze([]),
        formationBadges: lastView?.formationBadges ?? Object.freeze([]),
        roundEndActive: lastRoundEndActive,
        finished: finishEmitted,
        lastAction,
        seenStateIds: Object.freeze([...seenStateIds]),
        stateEvents: Object.freeze([...stateEvents]),
        techCount: overlayItems.allyItems.length,
        techOverlayOpen,
        techOverlay,
        techViews: overlayItems.allyItems,
        enemyTechs: overlayItems.enemyItems,
        view: lastView,
        safeArea,
        layout,
      });
    },
    requestExit,
  };

  if (battleRound !== null) {
    const existing = controller.getBattleRecord(battleRound);
    if (existing !== null) record = existing;
  }
  return page;
}

export interface OpenBattlePageOptions extends BattlePageOptions {
  readonly app: AppShell;
}

export function openBattlePage(
  app: AppShell,
  options: OpenBattlePageOptions,
): BattlePage {
  const page = createBattlePage({ ...options, app });
  app.pushPage(page);
  return page;
}

export {
  BATTLE_AUTO_HINT,
  BATTLE_DETAIL_TITLE,
  BATTLE_ROUND_END_TEXT,
  BATTLE_TOKEN_PX,
};
