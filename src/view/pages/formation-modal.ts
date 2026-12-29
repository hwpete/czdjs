import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import type { FormationView } from "../../core/loadout/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import {
  drawText,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import {
  drawUiIcon,
  drawUiNineSlice,
  drawUiSprite,
} from "../ui/assets.ts";
import { OVERLAY_MASK_ALPHA, token } from "../ui/tokens.ts";
import type { UiTheme } from "../ui/tokens.ts";

export const FORMATION_MODAL_ID = "OVL-07";
export const FORMATION_CELL_WIDTH = 106;
export const FORMATION_CELL_HEIGHT = 118;
export const FORMATION_CLOSE_VISUAL = 56;
export const FORMATION_CLOSE_HIT = 88;

const MODAL_PADDING = 28;
const MODAL_TITLE_ROW_HEIGHT = 88;
const AXIAL_X_STEP = FORMATION_CELL_WIDTH;
const AXIAL_Y_STEP = (FORMATION_CELL_HEIGHT / 2) * 1.5;

export const FORMATION_OVERLAY_STATE_IDS: Readonly<Record<string, string>> =
  Object.freeze({
    form_qinglong: "OVL07-F01",
    form_shemao: "OVL07-F02",
    form_bagua: "OVL07-F03",
  });

export function formationOverlayStateId(formationId: string): string {
  return FORMATION_OVERLAY_STATE_IDS[formationId] ?? "OVL07-F01";
}

export interface FormationHexCell {
  readonly slotIndex: number;
  readonly label: string;
  readonly isGeneral: boolean;
  readonly starText: string | null;
  readonly line: string;
  readonly offsetQ: number;
  readonly offsetR: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly rect: Rect;
}

export interface FormationEnemyHexCell {
  readonly slotIndex: number;
  readonly label: string;
  readonly isGeneral: boolean;
  readonly starText: string | null;
  readonly offsetQ: number;
  readonly offsetR: number;
  readonly centerX: number;
  readonly centerY: number;
}

export interface FormationModalLayout {
  readonly formationId: string;
  readonly formationName: string;
  readonly stateId: string;
  readonly maskRect: Rect;
  readonly cardRect: Rect;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly closeHitRect: Rect;
  readonly closeVisualRect: Rect;
  readonly hexAreaRect: Rect;
  readonly cells: readonly FormationHexCell[];
  readonly enemyCells: readonly FormationEnemyHexCell[];
  readonly bonusTop: number;
  readonly bonusFontSize: number;
  readonly bonusLineHeight: number;
  readonly bonusLines: readonly string[];
  readonly legendY: number;
  readonly legendFontSize: number;
  readonly legend: readonly string[];
  readonly bonusText: string;
  readonly joinRadius: number;
}

export const FORMATION_MODAL_BOTTOM_INSET = 48;

export interface FormationModalLayoutOptions {
  readonly width?: number;
  readonly logicalHeight?: number;
  readonly bottomInset?: number;
}

export function computeFormationModalLayout(
  theme: UiTheme,
  view: FormationView,
  options: FormationModalLayoutOptions = {},
): FormationModalLayout {
  const width = Math.min(options.width ?? 650, LOGICAL_WIDTH - 32);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const innerWidth = width - MODAL_PADDING * 2;

  const relative = view.allySlots.map((slot) => ({
    slot,
    x: (slot.offsetQ + slot.offsetR / 2) * AXIAL_X_STEP,
    y: slot.offsetR * AXIAL_Y_STEP,
  }));
  const enemyRelative = view.enemySlots.map((slot) => ({
    slot,
    x: (slot.offsetQ + slot.offsetR / 2) * AXIAL_X_STEP,
    y: slot.offsetR * AXIAL_Y_STEP,
  }));
  const allX = [...relative.map((item) => item.x), ...enemyRelative.map((item) => item.x)];
  const allY = [...relative.map((item) => item.y), ...enemyRelative.map((item) => item.y)];
  const minX = allX.length > 0 ? Math.min(...allX) : 0;
  const maxX = allX.length > 0 ? Math.max(...allX) : 0;
  const minY = allY.length > 0 ? Math.min(...allY) : 0;
  const maxY = allY.length > 0 ? Math.max(...allY) : 0;
  const hexContentWidth = maxX - minX + FORMATION_CELL_WIDTH;
  const hexContentHeight = maxY - minY + FORMATION_CELL_HEIGHT;

  const bonusFontSize = 28;
  const bonusLineHeight = Math.round(bonusFontSize * theme.lineHeight);
  const bonusText = `加成：${view.bonusText}`;
  const bonusLines = wrapTextLines(bonusText, bonusFontSize, innerWidth, 3);
  const legendFontSize = 22;
  const legendLineHeight = Math.round(legendFontSize * theme.lineHeight);
  const legend = [`武将格`, `兵种格`];

  const titleRowHeight = MODAL_TITLE_ROW_HEIGHT;
  const gapAfterTitle = 8;
  const gapAfterHex = 20;
  const gapAfterBonus = 14;
  const cardHeight =
    MODAL_PADDING +
    titleRowHeight +
    gapAfterTitle +
    hexContentHeight +
    gapAfterHex +
    bonusLines.length * bonusLineHeight +
    gapAfterBonus +
    legendLineHeight +
    MODAL_PADDING;
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const cardY = Math.max(48, Math.round((logicalHeight - cardHeight) / 2));
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const titleY = cardY + MODAL_PADDING + titleRowHeight / 2;
  const closeHitRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - 12 - FORMATION_CLOSE_HIT,
    y: cardRect.y + 8,
    width: FORMATION_CLOSE_HIT,
    height: FORMATION_CLOSE_HIT,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: closeHitRect.x + (closeHitRect.width - FORMATION_CLOSE_VISUAL) / 2,
    y: closeHitRect.y + (closeHitRect.height - FORMATION_CLOSE_VISUAL) / 2,
    width: FORMATION_CLOSE_VISUAL,
    height: FORMATION_CLOSE_VISUAL,
  });
  const hexTop = cardY + MODAL_PADDING + titleRowHeight + gapAfterTitle;
  const hexAreaRect: Rect = Object.freeze({
    x: cardX + (width - hexContentWidth) / 2,
    y: hexTop,
    width: hexContentWidth,
    height: hexContentHeight,
  });
  const originX =
    cardX +
    (width - hexContentWidth) / 2 +
    FORMATION_CELL_WIDTH / 2 -
    minX;
  const originY =
    hexTop + FORMATION_CELL_HEIGHT / 2 - minY;
  const cells: FormationHexCell[] = relative.map((item) => {
    const centerX = originX + item.x;
    const centerY = originY + item.y;
    return Object.freeze({
      slotIndex: item.slot.slotIndex,
      label: item.slot.label,
      isGeneral: item.slot.isGeneral,
      starText: item.slot.starText,
      line: item.slot.line,
      offsetQ: item.slot.offsetQ,
      offsetR: item.slot.offsetR,
      centerX,
      centerY,
      rect: Object.freeze({
        x: centerX - FORMATION_CELL_WIDTH / 2,
        y: centerY - FORMATION_CELL_HEIGHT / 2,
        width: FORMATION_CELL_WIDTH,
        height: FORMATION_CELL_HEIGHT,
      }),
    });
  });
  const enemyCells: FormationEnemyHexCell[] = enemyRelative.map((item) =>
    Object.freeze({
      slotIndex: item.slot.slotIndex,
      label: item.slot.label,
      isGeneral: item.slot.isGeneral,
      starText: item.slot.starText,
      offsetQ: item.slot.offsetQ,
      offsetR: item.slot.offsetR,
      centerX: originX + item.x,
      centerY: originY + item.y,
    }),
  );
  const bonusTop = hexTop + hexContentHeight + gapAfterHex;
  const legendY = bonusTop + bonusLines.length * bonusLineHeight + gapAfterBonus;

  return Object.freeze({
    formationId: view.id,
    formationName: view.name,
    stateId: formationOverlayStateId(view.id),
    maskRect: Object.freeze({
      x: 0,
      y: 0,
      width: LOGICAL_WIDTH,
      height: logicalHeight,
    }),
    cardRect,
    titleX: cardRect.x + MODAL_PADDING,
    titleY,
    titleFontSize: theme.typography.h3,
    closeHitRect,
    closeVisualRect,
    hexAreaRect,
    cells: Object.freeze(cells),
    enemyCells: Object.freeze(enemyCells),
    bonusTop,
    bonusFontSize,
    bonusLineHeight,
    bonusLines: Object.freeze(bonusLines),
    legendY,
    legendFontSize,
    legend: Object.freeze(legend),
    bonusText,
    joinRadius: view.joinRadius,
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
  width: number,
  height: number,
  fill: string,
  stroke: string,
  lineWidth: number,
): void {
  const pathContext = context as PathCapableContext;
  if (
    typeof pathContext.moveTo === "function" &&
    typeof pathContext.lineTo === "function" &&
    typeof pathContext.closePath === "function"
  ) {
    const points: ReadonlyArray<readonly [number, number]> = [
      [centerX, centerY - height / 2],
      [centerX + width / 2, centerY - height / 4],
      [centerX + width / 2, centerY + height / 4],
      [centerX, centerY + height / 2],
      [centerX - width / 2, centerY + height / 4],
      [centerX - width / 2, centerY - height / 4],
    ];
    context.save();
    context.beginPath();
    pathContext.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) {
      pathContext.lineTo(points[index][0], points[index][1]);
    }
    pathContext.closePath();
    context.fillStyle = fill;
    context.fill();
    context.strokeStyle = stroke;
    context.lineWidth = lineWidth;
    context.stroke();
    context.restore();
    return;
  }
  const fallbackWidth = width * 0.86;
  const fallbackHeight = height * 0.72;
  const x = centerX - fallbackWidth / 2;
  const y = centerY - fallbackHeight / 2;
  fillRoundedRect(context, x, y, fallbackWidth, fallbackHeight, 14, fill);
  strokeRoundedRect(
    context,
    x,
    y,
    fallbackWidth,
    fallbackHeight,
    14,
    stroke,
    lineWidth,
  );
}

export function drawFormationModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: FormationModalLayout,
): void {
  context.save();
  context.globalAlpha = OVERLAY_MASK_ALPHA;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.maskRect.height);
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
      token(theme, "bg/selected"),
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
  const formationVariant = layout.formationId.toLowerCase().includes("qinglong")
    ? "qinglong"
    : layout.formationId.toLowerCase().includes("shemao")
      ? "shemao"
      : "bagua";
  drawUiSprite(
    context,
    "comp_hex_formation_modal",
    formationVariant,
    card,
    { alpha: 0.24 },
  );

  drawText(context, layout.formationName, layout.titleX, layout.titleY, {
    size: layout.titleFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });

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
      Math.min(38, close.width - 8),
    )
  ) {
    drawText(
      context,
      "✕",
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

  for (const cell of layout.cells) {
    const fill = cell.isGeneral
      ? token(theme, "accent-soft")
      : token(theme, "bg/base");
    const border = cell.isGeneral
      ? token(theme, "action/primary")
      : token(theme, "line/strong");
    const lineWidth = cell.isGeneral ? theme.stroke.selected : theme.stroke.l2;
    drawHexCell(
      context,
      cell.centerX,
      cell.centerY,
      FORMATION_CELL_WIDTH,
      FORMATION_CELL_HEIGHT,
      fill,
      border,
      lineWidth,
    );
    drawText(
      context,
      cell.label,
      cell.centerX,
      cell.centerY + (cell.starText ? -10 : 0),
      {
        size: cell.isGeneral ? 26 : 24,
        color: token(theme, "text/primary"),
        weight: cell.isGeneral ? "bold" : "normal",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
    if (cell.starText) {
      drawText(context, cell.starText, cell.centerX, cell.centerY + 25, {
        size: theme.typography.micro,
        color: token(theme, "decor/gold"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      });
    }
  }

  for (let index = 0; index < layout.bonusLines.length; index += 1) {
    drawText(
      context,
      layout.bonusLines[index],
      card.x + card.width / 2,
      layout.bonusTop + index * layout.bonusLineHeight,
      {
        size: layout.bonusFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
      },
    );
  }

  const legendSwatch = 24;
  const legendGap = 12;
  const legendItemGap = 36;
  const firstLabelWidth = layout.legend[0].length * layout.legendFontSize;
  const totalLegendWidth =
    legendSwatch +
    legendGap +
    firstLabelWidth +
    legendItemGap +
    legendSwatch +
    legendGap +
    layout.legend[1].length * layout.legendFontSize;
  let cursorX = card.x + (card.width - totalLegendWidth) / 2;
  const swatchY = layout.legendY + (layout.legendFontSize - legendSwatch) / 2;
  for (let index = 0; index < layout.legend.length; index += 1) {
    const swatchFill =
      index === 0 ? token(theme, "accent-soft") : token(theme, "bg/base");
    const swatchBorder =
      index === 0 ? token(theme, "action/primary") : token(theme, "line/strong");
    fillRoundedRect(
      context,
      cursorX,
      swatchY,
      legendSwatch,
      legendSwatch,
      theme.radius.panel,
      swatchFill,
    );
    strokeRoundedRect(
      context,
      cursorX,
      swatchY,
      legendSwatch,
      legendSwatch,
      theme.radius.panel,
      swatchBorder,
      theme.stroke.l1,
    );
    drawText(
      context,
      layout.legend[index],
      cursorX + legendSwatch + legendGap,
      layout.legendY + layout.legendFontSize / 2,
      {
        size: layout.legendFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
    cursorX +=
      legendSwatch +
      legendGap +
      layout.legend[index].length * layout.legendFontSize +
      legendItemGap;
  }

}

export type FormationModalHit = "close" | "dismiss" | "inside";

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function hitTestFormationModal(
  layout: FormationModalLayout,
  x: number,
  y: number,
): FormationModalHit {
  if (inside(layout.closeHitRect, x, y)) {
    return "close";
  }
  if (inside(layout.cardRect, x, y)) {
    return "inside";
  }
  return "dismiss";
}
