import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type { SelectedTech, SideTechState } from "../../core/tech/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawUiIcon,
  drawUiNineSlice,
  drawUiSprite,
  techIconKeyFor,
} from "../ui/assets.ts";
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
import { OVERLAY_MASK_ALPHA, createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  computePrepLayoutForScene,
  createDefaultPrepScene,
  drawPrep,
} from "./prep.ts";
import type { PrepSceneModel, PrepTables } from "./prep.ts";
import {
  buildTechUnitNameMap,
  formatTechEffectText,
  resolveTechTargetLabel,
  techDirectionLabel,
  techDirectionTierText,
  techTierText,
} from "./tech.ts";
import type { TechEffectType } from "../../core/tech/index.ts";

export const TECH_READONLY_SCREEN_ID = "SCR-05i" as const;
export const TECH_READONLY_PAGE_ID = "SCR-05i" as const;
export const TECH_READONLY_TITLE = "已选科技";
export const TECH_READONLY_EMPTY_TEXT = "暂无已生效科技";
export const TECH_READONLY_EMPTY_HINT =
  "确认科技后会显示在这里；候选科技只在科技回合出现。";
export const TECH_READONLY_CLOSE_LABEL = "关闭";
export const TECH_READONLY_HINT = "只读查看 · 关闭返回备战";
export const TECH_READONLY_FOOTNOTE =
  "只读查看：只列已生效科技，不展示候选科技。没有生效科技时显示「暂无已生效科技」空状态。";
export const TECH_READONLY_APPLIED_LABEL = "已生效";

export const TECH_READONLY_WIDTH = 590;
export const TECH_READONLY_PADDING = 20;
export const TECH_READONLY_ROW_HEIGHT = 108;
export const TECH_READONLY_CLOSE_VISUAL_SIZE = 48;
export const TECH_READONLY_EMPTY_HEIGHT = 220;

export interface SelectedTechView {
  readonly techId: string;
  readonly familyId: string;
  readonly name: string;
  readonly glyph: string;
  readonly directionLabel: string;
  readonly tier: number;
  readonly tierText: string;
  readonly directionTierText: string;
  readonly effectText: string;
  readonly targetLabel: string;
  readonly targetText: string;
  readonly appliedLabel: string;
}

export interface SelectedTechViewSource {
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly direction: SelectedTech["direction"];
  readonly tier: number;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
}

export function buildSelectedTechViews(
  selected:
    | Readonly<Record<string, SelectedTechViewSource>>
    | readonly SelectedTechViewSource[],
  tables?: PrepTables,
): readonly SelectedTechView[] {
  const list = Array.isArray(selected)
    ? [...(selected as readonly SelectedTechViewSource[])]
    : Object.values(selected as Readonly<Record<string, SelectedTechViewSource>>);

  const unitNames = buildTechUnitNameMap(tables);
  const views: SelectedTechView[] = [];
  for (const tech of list) {
    const targetLabel = resolveTechTargetLabel(tech, unitNames);
    views.push(
      Object.freeze({
        techId: tech.techId,
        familyId: tech.familyId,
        name: tech.name,
        glyph: tech.name.slice(0, 1),
        directionLabel: techDirectionLabel(tech.direction),
        tier: tech.tier,
        tierText: techTierText(tech.tier),
        directionTierText: techDirectionTierText(tech.direction, tech.tier),
        effectText: formatTechEffectText(tech.effectType, tech.effectValue),
        targetLabel,
        targetText: `适用对象：${targetLabel}`,
        appliedLabel: TECH_READONLY_APPLIED_LABEL,
      }),
    );
  }
  return Object.freeze(views);
}

export function buildSelectedTechViewsFromState(
  state: SideTechState,
  tables?: PrepTables,
): readonly SelectedTechView[] {
  return buildSelectedTechViews(state.selected, tables);
}

export function techReadonlyCountLabel(count: number): string {
  return `已生效科技 · ${count} 项`;
}

export interface TechReadonlyLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
}

export interface TechReadonlyRowLayout {
  readonly item: SelectedTechView;
  readonly rect: Rect;
  readonly iconRect: Rect;
  readonly nameX: number;
  readonly nameY: number;
  readonly effectX: number;
  readonly effectY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly chipRect: Rect;
  readonly chipTextX: number;
  readonly chipFontSize: number;
}

export interface TechReadonlyFootnoteLine {
  readonly text: string;
  readonly y: number;
  readonly size: number;
}

export interface TechReadonlyLayout {
  readonly screenId: typeof TECH_READONLY_SCREEN_ID;
  readonly width: number;
  readonly height: number;
  readonly safeTop: number;
  readonly safeBottom: number;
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
  readonly rows: readonly TechReadonlyRowLayout[];
  readonly emptyState: boolean;
  readonly emptyRect: Rect;
  readonly emptyIconRect: Rect;
  readonly emptyTitle: string;
  readonly emptyHint: string;
  readonly footnoteLines: readonly TechReadonlyFootnoteLine[];
  readonly hintY: number;
  readonly hintText: string;
  readonly hintSize: number;
  readonly closeButton: Rect;
  readonly closeLabel: string;
}


export function computeTechReadonlyLayout(
  theme: UiTheme,
  items: readonly SelectedTechView[],
  options: TechReadonlyLayoutOptions = {},
): TechReadonlyLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const pad = TECH_READONLY_PADDING;
  const cardWidth = Math.min(TECH_READONLY_WIDTH, LOGICAL_WIDTH - 40);
  const innerWidth = cardWidth - pad * 2;
  const headerHeight = 56;
  const titleSize = theme.typography.h3;
  const countText = techReadonlyCountLabel(items.length);
  let countFontSize = theme.typography.micro;
  const empty = items.length === 0;
  const rowsHeight = empty
    ? TECH_READONLY_EMPTY_HEIGHT
    : items.length * TECH_READONLY_ROW_HEIGHT + (items.length - 1) * 12;
  const footnoteSize = Math.max(16, theme.typography.micro - 4);
  const footnoteLinesRaw = wrapTextLines(
    TECH_READONLY_FOOTNOTE,
    footnoteSize,
    innerWidth - 8,
    3,
  );
  const footnoteLineHeight = Math.round(footnoteSize * 1.35);
  const footnoteHeight = footnoteLinesRaw.length * footnoteLineHeight;
  const hintSize = theme.typography.micro;
  const hintHeight = 32;
  const closeHeight = 88;

  const cardHeight =
    pad +
    headerHeight +
    8 +
    1 +
    12 +
    rowsHeight +
    12 +
    footnoteHeight +
    8 +
    hintHeight +
    10 +
    closeHeight +
    pad;
  const availableTop = safeTop + 16;
  const availableBottom = logicalHeight - safeBottom - 16;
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

  const closeVisualRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - pad - TECH_READONLY_CLOSE_VISUAL_SIZE,
    y: cardRect.y + pad + (headerHeight - TECH_READONLY_CLOSE_VISUAL_SIZE) / 2,
    width: TECH_READONLY_CLOSE_VISUAL_SIZE,
    height: TECH_READONLY_CLOSE_VISUAL_SIZE,
  });
  const countRight = closeVisualRect.x - 8;
  const titleWidth = estimateTextWidth(TECH_READONLY_TITLE, titleSize);
  const countMaxWidth = Math.max(
    96,
    countRight - (innerX + titleWidth + 12),
  );
  while (
    countFontSize > 14 &&
    estimateTextWidth(countText, countFontSize) + 24 > countMaxWidth
  ) {
    countFontSize -= 1;
  }
  const countWidth = Math.min(
    countMaxWidth,
    Math.ceil(estimateTextWidth(countText, countFontSize)) + 24,
  );
  const closeHitRect: Rect = Object.freeze({
    x: Math.min(
      closeVisualRect.x +
        TECH_READONLY_CLOSE_VISUAL_SIZE / 2 -
        44,
      cardRect.x + cardRect.width - 88,
    ),
    y: Math.max(
      cardRect.y,
      closeVisualRect.y +
        TECH_READONLY_CLOSE_VISUAL_SIZE / 2 -
        44,
    ),
    width: 88,
    height: 88,
  });
  const countChipRect: Rect = Object.freeze({
    x: countRight - countWidth,
    y: cardRect.y + pad + (headerHeight - 36) / 2,
    width: countWidth,
    height: 36,
  });

  let cursor = cardRect.y + pad + headerHeight + 8;
  const dividerY = cursor;

  cursor += 1 + 12;
  const rows: TechReadonlyRowLayout[] = [];
  for (const item of items) {
    const rect: Rect = Object.freeze({
      x: innerX,
      y: cursor,
      width: innerWidth,
      height: TECH_READONLY_ROW_HEIGHT,
    });
    const iconSize = 56;
    const iconRect: Rect = Object.freeze({
      x: rect.x + 12,
      y: rect.y + (rect.height - iconSize) / 2,
      width: iconSize,
      height: iconSize,
    });
    const textX = rect.x + 12 + iconSize + 12;
    const chipFontSize = Math.max(16, theme.typography.micro - 2);
    const chipWidth =
      Math.ceil(estimateTextWidth(TECH_READONLY_APPLIED_LABEL, chipFontSize)) +
      22;
    const chipRect: Rect = Object.freeze({
      x: rect.x + rect.width - 12 - chipWidth,
      y: rect.y + 18,
      width: chipWidth,
      height: 34,
    });
    rows.push(
      Object.freeze({
        item,
        rect,
        iconRect,
        nameX: textX,
        nameY: rect.y + 30,
        effectX: textX,
        effectY: rect.y + 60,
        targetX: textX,
        targetY: rect.y + 88,
        chipRect,
        chipTextX: chipRect.x + chipRect.width / 2,
        chipFontSize,
      }),
    );
    cursor += TECH_READONLY_ROW_HEIGHT + 12;
  }
  if (!empty) {
    cursor -= 12;
  }
  const emptyRect: Rect = Object.freeze({
    x: innerX,
    y: cardRect.y + pad + headerHeight + 8 + 1 + 12,
    width: innerWidth,
    height: TECH_READONLY_EMPTY_HEIGHT,
  });
  const emptyIconRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH / 2 - 32,
    y: emptyRect.y + 32,
    width: 64,
    height: 64,
  });
  if (empty) {
    cursor = emptyRect.y + emptyRect.height;
  }

  cursor += 12;
  const footnoteLines: TechReadonlyFootnoteLine[] = [];
  for (const line of footnoteLinesRaw) {
    footnoteLines.push(
      Object.freeze({
        text: line,
        y: cursor,
        size: footnoteSize,
      }),
    );
    cursor += footnoteLineHeight;
  }
  cursor += 8;
  const hintY = cursor + hintHeight / 2;
  cursor += hintHeight + 10;
  const closeButton: Rect = Object.freeze({
    x: innerX,
    y: cursor,
    width: innerWidth,
    height: closeHeight,
  });

  return Object.freeze({
    screenId: TECH_READONLY_SCREEN_ID,
    width: LOGICAL_WIDTH,
    height: logicalHeight,
    safeTop,
    safeBottom,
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
    rows: Object.freeze(rows),
    emptyState: empty,
    emptyRect,
    emptyIconRect,
    emptyTitle: TECH_READONLY_EMPTY_TEXT,
    emptyHint: TECH_READONLY_EMPTY_HINT,
    footnoteLines: Object.freeze(footnoteLines),
    hintY,
    hintText: TECH_READONLY_HINT,
    hintSize,
    closeButton,
    closeLabel: TECH_READONLY_CLOSE_LABEL,
  });
}

export type TechReadonlyHit =
  | { readonly type: "close"; readonly source: "close-icon" | "close-button" | "backdrop" }
  | null;

function pointInRect(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function hitTestTechReadonly(
  layout: TechReadonlyLayout,
  x: number,
  y: number,
): TechReadonlyHit {
  if (pointInRect(layout.closeHitRect, x, y)) {
    return { type: "close", source: "close-icon" };
  }
  if (
    hitTestButton(
      {
        id: "tech-readonly-close",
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

export function drawTechReadonly(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TechReadonlyLayout,
  items: readonly SelectedTechView[],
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
    "comp_detail_card",
    "tech",
    card,
    { inset: { left: 24, top: 24, right: 24, bottom: 24 } },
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

  drawText(context, TECH_READONLY_TITLE, layout.titleX, layout.titleY, {
    size: layout.titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "display",
  });
  const chip = layout.countChipRect;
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
      token(theme, "bg/raised"),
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
    layout.countText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
    {
      size: layout.countFontSize,
      color: chipSkinned ? "#F1ECFA" : token(theme, "text/secondary"),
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

  if (layout.emptyState) {
    const empty = layout.emptyRect;
    drawDashedRect(
      context,
      empty.x,
      empty.y,
      empty.width,
      empty.height,
      token(theme, "line/soft"),
      theme.stroke.l2,
      10,
      6,
    );
    const icon = layout.emptyIconRect;
    if (!drawUiSprite(context, "empty_state_icons", "empty_dex@2x", icon)) {
      fillRoundedRect(
        context,
        icon.x,
        icon.y,
        icon.width,
        icon.height,
        theme.radius.panel,
        token(theme, "bg/raised"),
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
      drawText(context, "空", icon.x + icon.width / 2, icon.y + icon.height / 2, {
        size: theme.typography.h3,
        color: token(theme, "text/disabled"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "display",
      });
    }
    drawText(
      context,
      layout.emptyTitle,
      LOGICAL_WIDTH / 2,
      empty.y + 124,
      {
        size: theme.typography.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    drawText(
      context,
      layout.emptyHint,
      LOGICAL_WIDTH / 2,
      empty.y + 164,
      {
        size: Math.max(16, theme.typography.caption - 4),
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  } else {
    for (const row of layout.rows) {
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
      const techIcon = techIconKeyFor(row.item.familyId || row.item.techId);
      if (
        !techIcon ||
        !drawUiIcon(
          context,
          "ico_tech",
          techIcon,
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

      const nameSize = theme.typography.body;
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
        row.nameX + nameWidth + 10,
        row.nameY + 2,
        {
          size: Math.max(16, theme.typography.micro - 2),
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "middle",
        },
      );
      drawText(context, row.item.effectText, row.effectX, row.effectY, {
        size: Math.max(20, theme.typography.caption + 2),
        color: token(theme, "action/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      });
      drawText(context, row.item.targetText, row.targetX, row.targetY, {
        size: Math.max(16, theme.typography.micro - 2),
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      });
      const rc = row.chipRect;
      const statusSkinned = drawUiNineSlice(
        context,
        "chip_tab_badge",
        "chip_green_ready",
        rc,
        { slice: [16, 12, 16, 12] },
      );
      if (!statusSkinned) {
        fillRoundedRect(
          context,
          rc.x,
          rc.y,
          rc.width,
          rc.height,
          rc.height / 2,
          token(theme, "bg/base"),
        );
        strokeRoundedRect(
          context,
          rc.x,
          rc.y,
          rc.width,
          rc.height,
          rc.height / 2,
          token(theme, "sem/success"),
          theme.stroke.l1,
        );
      }
      drawText(
        context,
        row.item.appliedLabel,
        row.chipTextX,
        rc.y + rc.height / 2,
        {
          size: row.chipFontSize,
          color: statusSkinned ? "#12301A" : token(theme, "sem/success"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );
    }
  }

  for (const line of layout.footnoteLines) {
    drawText(context, line.text, layout.innerX, line.y, {
      size: line.size,
      color: token(theme, "text/disabled"),
      align: "left",
      baseline: "top",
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
    id: "tech-readonly-close",
    rect: layout.closeButton,
    label: layout.closeLabel,
    variant: "primary",
  });
}

export interface TechReadonlyPageOptions {
  readonly techState?: SideTechState;
  readonly selected?: Readonly<Record<string, SelectedTech>>;
  readonly items?: readonly SelectedTechView[];
  readonly tables?: PrepTables;
  readonly prepScene?: PrepSceneModel;
  readonly theme?: UiTheme;
  readonly preferences?: UiPreferences;
  readonly systemInfo?: PlatformSystemInfo;
  readonly onClose?: (event: {
    readonly reason: "close-icon" | "close-button" | "backdrop" | "system";
  }) => void;
}

export interface TechReadonlyPageState {
  readonly screenId: typeof TECH_READONLY_SCREEN_ID;
  readonly pageId: typeof TECH_READONLY_PAGE_ID;
  readonly stateId: "SCR05I-V01" | "SCR05I-V02";
  readonly count: number;
  readonly items: readonly SelectedTechView[];
  readonly empty: boolean;
  readonly closed: boolean;
  readonly lastAction: string | null;
  readonly actionCount: number;
  readonly safeArea: SafeAreaInsets;
  readonly layout: TechReadonlyLayout;
}

export interface TechReadonlyPage extends Page {
  getState(): TechReadonlyPageState;
}

export function createTechReadonlyPage(
  options: TechReadonlyPageOptions = {},
): TechReadonlyPage {
  const theme = options.theme ?? createTheme(options.preferences);
  const initialItems =
    options.items ??
    (options.selected !== undefined
      ? buildSelectedTechViews(options.selected, options.tables)
      : options.techState !== undefined
        ? buildSelectedTechViewsFromState(options.techState, options.tables)
        : Object.freeze([]));
  const items = Object.freeze([...initialItems]);
  let closed = false;
  let lastAction: string | null = null;
  let actionCount = 0;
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

  const computeLayout = (): TechReadonlyLayout =>
    computeTechReadonlyLayout(theme, items, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });

  const close = (
    source: "close-icon" | "close-button" | "backdrop" | "system",
  ): void => {
    if (closed) return;
    closed = true;
    lastAction = source;
    actionCount += 1;
    options.onClose?.({ reason: source });
  };

  return {
    id: TECH_READONLY_PAGE_ID,
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const context = frame.context;
      const scene =
        options.prepScene ??
        createDefaultPrepScene({
          stateId: "SCR05I-V01",
          phaseLabel: "备战",
        });
      context.save();
      context.fillStyle = token(theme, "bg/base");
      context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
      context.restore();
      const prepLayout = computePrepLayoutForScene(theme, scene, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      drawPrep(context, theme, prepLayout, scene, scene.pageIndex ?? 0);
      if (closed) return;
      const layout = computeLayout();
      drawTechReadonly(context, theme, layout, items);
    },
    onInput(input: TouchInput) {
      if (closed) return true;
      if (input.type !== "tap" && input.type !== "longPress") return true;
      const layout = computeLayout();
      const hit = hitTestTechReadonly(layout, input.x, input.y);
      if (hit && hit.type === "close") {
        close(hit.source);
      }
      return true;
    },
    handleBack() {
      if (closed) return false;
      close("system");
      return true;
    },
    getState() {
      const layout = computeLayout();
      return Object.freeze({
        screenId: TECH_READONLY_SCREEN_ID,
        pageId: TECH_READONLY_PAGE_ID,
        stateId: items.length === 0 ? "SCR05I-V02" : "SCR05I-V01",
        count: items.length,
        items,
        empty: items.length === 0,
        closed,
        lastAction,
        actionCount,
        safeArea,
        layout,
      });
    },
  };
}

export function openTechReadonlyPage(
  app: AppShell,
  options: TechReadonlyPageOptions = {},
): TechReadonlyPage {
  const page = createTechReadonlyPage(options);
  app.pushPage(page);
  return page;
}


