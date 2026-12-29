import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import { buildReferenceModel } from "../../core/home/index.ts";
import {
  REFERENCE_DEFAULT_TAB,
  REFERENCE_EMPTY_DESCRIPTION,
  REFERENCE_EMPTY_HEADING,
  REFERENCE_EMPTY_ICON,
  REFERENCE_RETURN_LABEL,
  REFERENCE_TABS,
  REFERENCE_TITLE,
  referenceEmptyDescription,
  referenceTierLabel,
} from "../../core/home/reference.ts";
import type {
  HomeTableRows,
  ReferenceModel,
  ReferenceTab,
  ReferenceTabDefinition,
  ReferenceUnitStat,
} from "../../core/home/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import { drawUiNineSlice, drawUiSprite } from "../ui/assets.ts";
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

export const REFERENCE_PAGE_ID = "SCR-01-ref" as const;
export const REFERENCE_SCREEN_ID = "SCR-01-ref" as const;
export const REFERENCE_PAGE_TITLE = REFERENCE_TITLE;
export const REFERENCE_EMPTY_ICON_GLYPH = REFERENCE_EMPTY_ICON;
export const REFERENCE_EMPTY_HEADING_TEXT = REFERENCE_EMPTY_HEADING;
export const REFERENCE_EMPTY_DESCRIPTION_TEXT = REFERENCE_EMPTY_DESCRIPTION;
export const REFERENCE_EMPTY_RETURN_LABEL = REFERENCE_RETURN_LABEL;
export { REFERENCE_DEFAULT_TAB, REFERENCE_TABS };
export type { ReferenceTab, ReferenceTabDefinition };

const PAGE_PADDING_X = 24;
const TABS_TOP_GAP = 8;
const TABS_BOTTOM_GAP = 12;
const TAB_HEIGHT = 88;
const TAB_GAP = 12;
const TAB_COUNT_GAP = 8;
const CARD_PADDING = 20;
const CARD_GAP = 12;
const CARD_RADIUS = 6;
const CONTENT_TOP_PADDING = 12;
const CONTENT_BOTTOM_PADDING = 16;
const CARD_INSET = PAGE_PADDING_X + CARD_PADDING;
const CARD_INNER_WIDTH = LOGICAL_WIDTH - CARD_INSET * 2;
const FORMATION_COL_GAP = 12;
const FORMATION_ROW_GAP = 6;
const TECH_GROUP_HEADER_EXTRA = 14;
const TECH_ROW_PADDING_Y = 12;
const EMPTY_ICON_SIZE = 64;
const EMPTY_BUTTON_WIDTH = 375;
const EMPTY_BUTTON_HEIGHT = 96;
const SCROLLBAR_TRACK_X = LOGICAL_WIDTH - 16;
const SCROLLBAR_TRACK_WIDTH = 6;
const SCROLLBAR_THUMB_MIN_HEIGHT = 48;
const DRAG_THRESHOLD = 8;
const TAP_SUPPRESS_MS = 200;
const DIRECTION_ORDER = ["军事", "农业", "城防", "通用"] as const;

export type ReferenceUnitRow = {
  readonly kind: "unit";
  readonly y: number;
  readonly height: number;
  readonly name: string;
  readonly statText: string;
  readonly stats: readonly ReferenceUnitStat[];
  readonly tag: string;
};

export interface ReferenceFormationCell {
  readonly text: string;
  readonly lines: readonly string[];
}

export interface ReferenceFormationGridRow {
  readonly cells: readonly ReferenceFormationCell[];
  readonly height: number;
}

export type ReferenceFormationRow = {
  readonly kind: "formation";
  readonly y: number;
  readonly height: number;
  readonly name: string;
  readonly meta: string;
  readonly bonusLines: readonly string[];
  readonly gridRows: readonly ReferenceFormationGridRow[];
  readonly cols: number;
  readonly colWidth: number;
};

export type ReferenceTechGroupRow = {
  readonly kind: "group";
  readonly y: number;
  readonly height: number;
  readonly title: string;
  readonly meta: string;
  readonly direction: string;
  readonly count: number;
};

export type ReferenceTechRow = {
  readonly kind: "tech";
  readonly y: number;
  readonly height: number;
  readonly name: string;
  readonly meta: string | null;
  readonly tierLines: readonly string[];
};

export type ReferenceRow =
  | ReferenceUnitRow
  | ReferenceFormationRow
  | ReferenceTechGroupRow
  | ReferenceTechRow;

export interface ReferenceTabLayout {
  readonly id: ReferenceTab;
  readonly label: string;
  readonly count: number;
  readonly rect: Rect;
  readonly selected: boolean;
}

export interface ReferenceScrollbarLayout {
  readonly track: Rect;
  readonly thumb: Rect;
  readonly trackWidth: number;
}

export interface ReferenceLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly scrollOffset?: number;
  readonly activeTab?: ReferenceTab;
}

export interface ReferenceLayout {
  readonly model: ReferenceModel;
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly activeTab: ReferenceTab;
  readonly tabsRect: Rect;
  readonly tabs: readonly ReferenceTabLayout[];
  readonly contentTop: number;
  readonly contentBottom: number;
  readonly contentRect: Rect;
  readonly totalHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly rows: readonly ReferenceRow[];
  readonly scrollbar: ReferenceScrollbarLayout | null;
  readonly empty: boolean;
  readonly emptyGlobal: boolean;
  readonly emptyDescription: string;
  readonly emptyIconRect: Rect | null;
  readonly emptyIconFontSize: number;
  readonly emptyHeadingY: number;
  readonly emptyHeadingFontSize: number;
  readonly emptyDescriptionTop: number;
  readonly emptyDescriptionFontSize: number;
  readonly emptyDescriptionLineHeight: number;
  readonly emptyDescriptionLines: readonly string[];
  readonly returnButton: Rect | null;
  readonly returnButtonLabel: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lineHeightFor(size: number, theme: UiTheme): number {
  return Math.round(size * theme.lineHeight);
}

function isReferenceTab(value: unknown): value is ReferenceTab {
  return (
    value === "units" || value === "formations" || value === "tech"
  );
}

function groupTechFamilies(
  model: ReferenceModel,
): readonly { direction: string; families: ReferenceModel["techFamilies"] }[] {
  const map = new Map<string, ReferenceModel["techFamilies"][number][]>();
  for (const family of model.techFamilies) {
    const existing = map.get(family.directionText);
    if (existing) {
      existing.push(family);
    } else {
      map.set(family.directionText, [family]);
    }
  }
  const groups: { direction: string; families: ReferenceModel["techFamilies"] }[] =
    [];
  for (const direction of DIRECTION_ORDER) {
    const families = map.get(direction);
    if (families) {
      groups.push({ direction, families: Object.freeze(families) });
      map.delete(direction);
    }
  }
  for (const [direction, families] of map) {
    groups.push({ direction, families: Object.freeze(families) });
  }
  return groups;
}

function buildTechTierLine(
  tiers: ReferenceModel["techFamilies"][number]["tiers"],
): { line: string; headerTarget: string | null } {
  const firstTarget = tiers[0]?.targetText ?? "";
  const commonTarget = tiers.every((tier) => tier.targetText === firstTarget);
  const line = tiers
    .map((tier) => {
      const base = `${referenceTierLabel(tier.tier)} ${tier.effectText}`;
      return commonTarget ? base : `${base} · ${tier.targetText}`;
    })
    .join(" · ");
  return {
    line,
    headerTarget: commonTarget && firstTarget.length > 0 ? firstTarget : null,
  };
}

export function computeReferenceLayout(
  theme: UiTheme,
  model: ReferenceModel,
  options: ReferenceLayoutOptions = {},
): ReferenceLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const activeTab: ReferenceTab = isReferenceTab(options.activeTab)
    ? options.activeTab
    : REFERENCE_DEFAULT_TAB;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: options.capsule,
    hasBack: true,
    title: REFERENCE_TITLE,
    centerTitle: true,
  });
  const tabsTop = titleBar.totalHeight + TABS_TOP_GAP;
  const tabsWidth = LOGICAL_WIDTH - PAGE_PADDING_X * 2;
  const tabWidth =
    (tabsWidth - TAB_GAP * (REFERENCE_TABS.length - 1)) /
    REFERENCE_TABS.length;
  const counts: Record<ReferenceTab, number> = {
    units: model.units.length,
    formations: model.formations.length,
    tech: model.techFamilies.length,
  };
  const tabs: ReferenceTabLayout[] = REFERENCE_TABS.map((tab, index) =>
    Object.freeze({
      id: tab.id,
      label: tab.label,
      count: counts[tab.id],
      rect: Object.freeze({
        x: PAGE_PADDING_X + index * (tabWidth + TAB_GAP),
        y: tabsTop,
        width: tabWidth,
        height: TAB_HEIGHT,
      }),
      selected: tab.id === activeTab,
    }),
  );
  const tabsRect: Rect = Object.freeze({
    x: PAGE_PADDING_X,
    y: tabsTop,
    width: tabsWidth,
    height: TAB_HEIGHT,
  });
  const contentTop = tabsTop + TAB_HEIGHT + TABS_BOTTOM_GAP;
  const contentBottom = logicalHeight - safeBottom - 8;
  const contentHeight = Math.max(0, contentBottom - contentTop);
  const contentRect: Rect = Object.freeze({
    x: 0,
    y: contentTop,
    width: LOGICAL_WIDTH,
    height: contentHeight,
  });
  const captionSize = theme.typography.caption;
  const bodySize = theme.typography.body;
  const headingSize = theme.typography.h3;
  const captionLineHeight = lineHeightFor(captionSize, theme);
  const bodyLineHeight = lineHeightFor(bodySize, theme);
  const h3LineHeight = lineHeightFor(headingSize, theme);

  const hasTabData = counts[activeTab] > 0;

  if (!hasTabData) {
    const emptyGlobal =
      model.units.length === 0 &&
      model.formations.length === 0 &&
      model.techFamilies.length === 0;
    const description = referenceEmptyDescription(model, activeTab);
    const descriptionLines = wrapTextLines(
      description,
      captionSize,
      LOGICAL_WIDTH - 120,
      3,
    );
    const descriptionHeight = descriptionLines.length * captionLineHeight;
    const emptyHeadingSize = theme.typography.h2;
    const emptyHeadingLineHeight = lineHeightFor(emptyHeadingSize, theme);
    const total =
      EMPTY_ICON_SIZE +
      20 +
      emptyHeadingLineHeight +
      20 +
      descriptionHeight +
      36 +
      EMPTY_BUTTON_HEIGHT;
    const startY =
      contentTop + Math.max(16, Math.round((contentHeight - total) / 2));
    const iconRect: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ICON_SIZE) / 2,
      y: startY,
      width: EMPTY_ICON_SIZE,
      height: EMPTY_ICON_SIZE,
    });
    const headingY = startY + EMPTY_ICON_SIZE + 20;
    const descriptionTop = headingY + emptyHeadingLineHeight + 20;
    const returnButton: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_BUTTON_WIDTH) / 2,
      y: descriptionTop + descriptionHeight + 36,
      width: EMPTY_BUTTON_WIDTH,
      height: EMPTY_BUTTON_HEIGHT,
    });
    return Object.freeze({
      model,
      logicalHeight,
      titleBar,
      activeTab,
      tabsRect,
      tabs: Object.freeze(tabs),
      contentTop,
      contentBottom,
      contentRect,
      totalHeight: 0,
      maxScroll: 0,
      scrollOffset: 0,
      rows: Object.freeze([]),
      scrollbar: null,
      empty: true,
      emptyGlobal,
      emptyDescription: description,
      emptyIconRect: iconRect,
      emptyIconFontSize: EMPTY_ICON_SIZE,
      emptyHeadingY: headingY,
      emptyHeadingFontSize: emptyHeadingSize,
      emptyDescriptionTop: descriptionTop,
      emptyDescriptionFontSize: captionSize,
      emptyDescriptionLineHeight: captionLineHeight,
      emptyDescriptionLines: Object.freeze(descriptionLines),
      returnButton,
      returnButtonLabel: REFERENCE_RETURN_LABEL,
    });
  }

  const rows: ReferenceRow[] = [];
  let cursor = CONTENT_TOP_PADDING;
  let totalHeight = 0;

  if (activeTab === "units") {
    const statBlockHeight = captionLineHeight + 2 + bodyLineHeight;
    const cardHeight =
      CARD_PADDING + bodyLineHeight + 8 + statBlockHeight + CARD_PADDING;
    for (const unit of model.units) {
      rows.push(
        Object.freeze({
          kind: "unit" as const,
          y: cursor,
          height: cardHeight,
          name: unit.name,
          statText: unit.statText,
          stats: unit.stats,
          tag: unit.roleText || unit.tag,
        }),
      );
      cursor += cardHeight + CARD_GAP;
    }
    totalHeight =
      model.units.length > 0
        ? cursor - CARD_GAP + CONTENT_BOTTOM_PADDING
        : 28;
  } else if (activeTab === "formations") {
    const cols = theme.preferences.largeText ? 1 : 2;
    const colWidth =
      (CARD_INNER_WIDTH - (cols - 1) * FORMATION_COL_GAP) / cols;
    for (const formation of model.formations) {
      const bonusLines = wrapTextLines(
        formation.bonusText,
        captionSize,
        CARD_INNER_WIDTH,
        999,
      );
      const gridRows: ReferenceFormationGridRow[] = [];
      for (let index = 0; index < formation.slotLines.length; index += cols) {
        const cells = formation.slotLines
          .slice(index, index + cols)
          .map((text) =>
            Object.freeze({
              text,
              lines: Object.freeze(
                wrapTextLines(text, captionSize, colWidth, 999),
              ),
            }),
          );
        const lineCount = Math.max(
          1,
          ...cells.map((cell) => cell.lines.length),
        );
        gridRows.push(
          Object.freeze({
            cells: Object.freeze(cells),
            height: lineCount * captionLineHeight,
          }),
        );
      }
      const slotsHeight =
        gridRows.reduce((total, row) => total + row.height, 0) +
        Math.max(0, gridRows.length - 1) * FORMATION_ROW_GAP;
      const bonusHeight = bonusLines.length * captionLineHeight;
      const cardHeight =
        CARD_PADDING +
        bodyLineHeight +
        6 +
        bonusHeight +
        10 +
        slotsHeight +
        CARD_PADDING;
      rows.push(
        Object.freeze({
          kind: "formation" as const,
          y: cursor,
          height: cardHeight,
          name: formation.name,
          meta: `${formation.generalName} · ${formation.sizeText}`,
          bonusLines: Object.freeze(bonusLines),
          gridRows: Object.freeze(gridRows),
          cols,
          colWidth,
        }),
      );
      cursor += cardHeight + CARD_GAP;
    }
    totalHeight =
      model.formations.length > 0
        ? cursor - CARD_GAP + CONTENT_BOTTOM_PADDING
        : 28;
  } else {
    const groupHeight = h3LineHeight + TECH_GROUP_HEADER_EXTRA;
    for (const group of groupTechFamilies(model)) {
      rows.push(
        Object.freeze({
          kind: "group" as const,
          y: cursor,
          height: groupHeight,
          title: group.direction,
          meta: `${group.families.length} 族`,
          direction: group.direction,
          count: group.families.length,
        }),
      );
      cursor += groupHeight;
      for (const family of group.families) {
        const tierInfo = buildTechTierLine(family.tiers);
        const tierLines = wrapTextLines(
          tierInfo.line,
          captionSize,
          CARD_INNER_WIDTH,
          999,
        );
        const height =
          TECH_ROW_PADDING_Y +
          bodyLineHeight +
          4 +
          tierLines.length * captionLineHeight +
          TECH_ROW_PADDING_Y;
        rows.push(
          Object.freeze({
            kind: "tech" as const,
            y: cursor,
            height,
            name: family.name,
            meta: tierInfo.headerTarget,
            tierLines: Object.freeze(tierLines),
          }),
        );
        cursor += height;
      }
    }
    totalHeight = cursor + CONTENT_BOTTOM_PADDING;
  }

  const maxScroll = Math.max(0, totalHeight - contentHeight);
  const requested = options.scrollOffset ?? 0;
  const scrollOffset = clamp(
    Number.isFinite(requested) ? requested : 0,
    0,
    maxScroll,
  );
  let scrollbar: ReferenceScrollbarLayout | null = null;
  if (maxScroll > 0) {
    const thumbHeight = Math.max(
      SCROLLBAR_THUMB_MIN_HEIGHT,
      Math.round((contentHeight * contentHeight) / totalHeight),
    );
    const thumbTravel = Math.max(0, contentHeight - thumbHeight);
    const thumbY =
      contentTop +
      Math.round((scrollOffset / maxScroll) * thumbTravel);
    scrollbar = Object.freeze({
      track: Object.freeze({
        x: SCROLLBAR_TRACK_X,
        y: contentTop,
        width: SCROLLBAR_TRACK_WIDTH,
        height: contentHeight,
      }),
      thumb: Object.freeze({
        x: SCROLLBAR_TRACK_X,
        y: thumbY,
        width: SCROLLBAR_TRACK_WIDTH,
        height: thumbHeight,
      }),
      trackWidth: SCROLLBAR_TRACK_WIDTH,
    });
  }

  return Object.freeze({
    model,
    logicalHeight,
    titleBar,
    activeTab,
    tabsRect,
    tabs: Object.freeze(tabs),
    contentTop,
    contentBottom,
    contentRect,
    totalHeight,
    maxScroll,
    scrollOffset,
    rows: Object.freeze(rows),
    scrollbar,
    empty: false,
    emptyGlobal: false,
    emptyDescription: "",
    emptyIconRect: null,
    emptyIconFontSize: EMPTY_ICON_SIZE,
    emptyHeadingY: 0,
    emptyHeadingFontSize: theme.typography.h2,
    emptyDescriptionTop: 0,
    emptyDescriptionFontSize: captionSize,
    emptyDescriptionLineHeight: captionLineHeight,
    emptyDescriptionLines: Object.freeze([]),
    returnButton: null,
    returnButtonLabel: REFERENCE_RETURN_LABEL,
  });
}

function rowScreenY(layout: ReferenceLayout, row: ReferenceRow): number {
  return layout.contentTop + row.y - layout.scrollOffset;
}

export function drawReference(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ReferenceLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: true,
    title: REFERENCE_TITLE,
    centerTitle: true,
  });

  const bodySize = theme.typography.body;
  const captionSize = theme.typography.caption;
  const headingSize = theme.typography.h3;
  const bodyLineHeight = lineHeightFor(bodySize, theme);
  const captionLineHeight = layout.emptyDescriptionLineHeight;

  for (const tab of layout.tabs) {
    const tabSkinned = drawUiNineSlice(
      context,
      "chip_tab_badge",
      tab.selected ? "tab_selected" : "tab_default",
      tab.rect,
      { slice: [16, 12, 16, 12] },
    );
    if (!tabSkinned) {
      fillRoundedRect(
        context,
        tab.rect.x,
        tab.rect.y,
        tab.rect.width,
        tab.rect.height,
        theme.radius.panel,
        tab.selected
          ? token(theme, "accent-soft")
          : token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        tab.rect.x,
        tab.rect.y,
        tab.rect.width,
        tab.rect.height,
        theme.radius.panel,
        tab.selected
          ? token(theme, "action/primary")
          : token(theme, "line/strong"),
        tab.selected ? theme.stroke.selected : theme.stroke.l1,
      );
    }
    const countText = String(tab.count);
    const labelWidth = estimateTextWidth(tab.label, bodySize);
    const countWidth = estimateTextWidth(countText, captionSize);
    const totalWidth = labelWidth + TAB_COUNT_GAP + countWidth;
    const startX = tab.rect.x + tab.rect.width / 2 - totalWidth / 2;
    const centerY = tab.rect.y + tab.rect.height / 2;
    drawText(context, tab.label, startX, centerY, {
      size: bodySize,
      color: tabSkinned
        ? tab.selected
          ? "#F5CC53"
          : "#F1ECFA"
        : token(theme, "text/primary"),
      weight: tab.selected ? "bold" : "normal",
      align: "left",
      baseline: "middle",
    });
    drawText(context, countText, startX + labelWidth + TAB_COUNT_GAP, centerY + 1, {
      size: captionSize,
      color: tabSkinned
        ? tab.selected
          ? "#F5CC53"
          : "#CDC5E0"
        : token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
  }

  if (layout.empty) {
    if (layout.emptyIconRect) {
      if (
        !drawUiSprite(
          context,
          "empty_state_icons",
          "empty_dex@2x",
          layout.emptyIconRect,
        )
      ) {
        drawText(
          context,
          REFERENCE_EMPTY_ICON,
          LOGICAL_WIDTH / 2,
          layout.emptyIconRect.y + layout.emptyIconRect.height / 2,
          {
            size: layout.emptyIconFontSize,
            color: token(theme, "text/disabled"),
            align: "center",
            baseline: "middle",
            family: "serif",
          },
        );
      }
    }
    drawText(
      context,
      REFERENCE_EMPTY_HEADING,
      LOGICAL_WIDTH / 2,
      layout.emptyHeadingY,
      {
        size: layout.emptyHeadingFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
        family: "serif",
      },
    );
    for (let index = 0; index < layout.emptyDescriptionLines.length; index += 1) {
      drawText(
        context,
        layout.emptyDescriptionLines[index],
        LOGICAL_WIDTH / 2,
        layout.emptyDescriptionTop + index * captionLineHeight,
        {
          size: layout.emptyDescriptionFontSize,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "top",
        },
      );
    }
    if (layout.returnButton) {
      drawButton(context, theme, {
        id: "reference-return",
        rect: layout.returnButton,
        label: layout.returnButtonLabel,
        variant: "secondary",
      });
    }
    return;
  }

  const contentLeft = PAGE_PADDING_X;
  const contentWidth = LOGICAL_WIDTH - PAGE_PADDING_X * 2;
  const clipContext = context as PlatformCanvas2DContext & {
    rect?: (x: number, y: number, width: number, height: number) => void;
    clip?: () => void;
  };
  const canClip =
    typeof clipContext.rect === "function" &&
    typeof clipContext.clip === "function";
  if (canClip) {
    context.save();
    context.beginPath();
    clipContext.rect!(
      layout.contentRect.x,
      layout.contentTop,
      layout.contentRect.width,
      layout.contentRect.height,
    );
    clipContext.clip!();
  }
  for (const row of layout.rows) {
    const screenY = rowScreenY(layout, row);
    if (screenY + row.height < layout.contentTop - 2) continue;
    if (screenY > layout.contentBottom + 2) break;
    if (row.kind === "unit") {
      fillRoundedRect(
        context,
        contentLeft,
        screenY,
        contentWidth,
        row.height,
        CARD_RADIUS,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        contentLeft,
        screenY,
        contentWidth,
        row.height,
        CARD_RADIUS,
        token(theme, "line/soft"),
        theme.stroke.l1,
      );
      drawText(
        context,
        row.name,
        CARD_INSET,
        screenY + CARD_PADDING + bodyLineHeight / 2,
        {
          size: bodySize,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "left",
          baseline: "middle",
        },
      );
      const tagWidth = Math.ceil(estimateTextWidth(row.tag, captionSize) + 20);
      const tagHeight = captionSize + 8;
      const tagX = contentLeft + contentWidth - CARD_PADDING - tagWidth;
      const tagY = screenY + CARD_PADDING + (bodyLineHeight - tagHeight) / 2;
      fillRoundedRect(
        context,
        tagX,
        tagY,
        tagWidth,
        tagHeight,
        tagHeight / 2,
        token(theme, "bg/base"),
      );
      strokeRoundedRect(
        context,
        tagX,
        tagY,
        tagWidth,
        tagHeight,
        tagHeight / 2,
        token(theme, "line/soft"),
        theme.stroke.l1,
      );
      drawText(
        context,
        row.tag,
        tagX + tagWidth / 2,
        tagY + tagHeight / 2,
        {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "middle",
        },
      );
      const statTop = screenY + CARD_PADDING + bodyLineHeight + 8;
      const colWidth = CARD_INNER_WIDTH / 4;
      for (let index = 0; index < row.stats.length; index += 1) {
        const stat = row.stats[index];
        const cellX = CARD_INSET + colWidth * index;
        drawText(context, stat.label, cellX, statTop, {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        });
        drawText(context, stat.value, cellX, statTop + captionLineHeight + 2, {
          size: bodySize,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "left",
          baseline: "top",
        });
      }
      continue;
    }
    if (row.kind === "formation") {
      fillRoundedRect(
        context,
        contentLeft,
        screenY,
        contentWidth,
        row.height,
        CARD_RADIUS,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        contentLeft,
        screenY,
        contentWidth,
        row.height,
        CARD_RADIUS,
        token(theme, "line/soft"),
        theme.stroke.l1,
      );
      drawText(
        context,
        row.name,
        CARD_INSET,
        screenY + CARD_PADDING + bodyLineHeight / 2,
        {
          size: bodySize,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "left",
          baseline: "middle",
        },
      );
      drawText(
        context,
        row.meta,
        contentLeft + contentWidth - CARD_PADDING,
        screenY + CARD_PADDING + bodyLineHeight / 2,
        {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "right",
          baseline: "middle",
        },
      );
      const bonusTop = screenY + CARD_PADDING + bodyLineHeight + 6;
      for (let index = 0; index < row.bonusLines.length; index += 1) {
        drawText(
          context,
          row.bonusLines[index],
          CARD_INSET,
          bonusTop + index * captionLineHeight,
          {
            size: captionSize,
            color: token(theme, "text/secondary"),
            align: "left",
            baseline: "top",
          },
        );
      }
      let slotTop =
        bonusTop + row.bonusLines.length * captionLineHeight + 10;
      for (const gridRow of row.gridRows) {
        for (let index = 0; index < gridRow.cells.length; index += 1) {
          const cell = gridRow.cells[index];
          const cellX = CARD_INSET + index * (row.colWidth + FORMATION_COL_GAP);
          for (let lineIndex = 0; lineIndex < cell.lines.length; lineIndex += 1) {
            drawText(
              context,
              cell.lines[lineIndex],
              cellX,
              slotTop + lineIndex * captionLineHeight,
              {
                size: captionSize,
                color: token(theme, "text/primary"),
                align: "left",
                baseline: "top",
              },
            );
          }
        }
        slotTop += gridRow.height + FORMATION_ROW_GAP;
      }
      continue;
    }
    if (row.kind === "group") {
      const centerY = screenY + row.height / 2 - 2;
      drawText(context, row.title, contentLeft, centerY, {
        size: headingSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
        family: "serif",
      });
      drawText(
        context,
        row.meta,
        contentLeft + contentWidth,
        centerY,
        {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "right",
          baseline: "middle",
        },
      );
      context.save();
      context.fillStyle = token(theme, "line/strong");
      context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
      context.restore();
      continue;
    }
    const headerY = screenY + TECH_ROW_PADDING_Y + bodyLineHeight / 2;
    drawText(context, row.name, contentLeft, headerY, {
      size: bodySize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    if (row.meta) {
      drawText(context, row.meta, contentLeft + contentWidth, headerY, {
        size: captionSize,
        color: token(theme, "text/secondary"),
        align: "right",
        baseline: "middle",
      });
    }
    const tierTop = screenY + TECH_ROW_PADDING_Y + bodyLineHeight + 4;
    for (let index = 0; index < row.tierLines.length; index += 1) {
      drawText(
        context,
        row.tierLines[index],
        contentLeft,
        tierTop + index * captionLineHeight,
        {
          size: captionSize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "top",
        },
      );
    }
    context.save();
    context.fillStyle = token(theme, "line/list");
    context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
    context.restore();
  }
  if (canClip) {
    context.restore();
  }

  if (layout.scrollbar) {
    const { track, thumb } = layout.scrollbar;
    fillRoundedRect(
      context,
      track.x,
      track.y,
      track.width,
      track.height,
      track.width / 2,
      token(theme, "bg/raised2"),
    );
    fillRoundedRect(
      context,
      thumb.x,
      thumb.y,
      thumb.width,
      thumb.height,
      thumb.width / 2,
      token(theme, "line/strong"),
    );
  }
}

export type ReferenceHitTarget =
  | "back"
  | "return"
  | `tab:${ReferenceTab}`;

export function hitTestReference(
  layout: ReferenceLayout,
  x: number,
  y: number,
): ReferenceHitTarget | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return "back";
  }
  for (const tab of layout.tabs) {
    if (
      x >= tab.rect.x &&
      x <= tab.rect.x + tab.rect.width &&
      y >= tab.rect.y &&
      y <= tab.rect.y + tab.rect.height
    ) {
      return `tab:${tab.id}`;
    }
  }
  if (layout.returnButton) {
    const spec: ButtonSpec = {
      id: "reference-return",
      rect: layout.returnButton,
      label: layout.returnButtonLabel,
      variant: "secondary",
    };
    if (hitTestButton(spec, x, y)) {
      return "return";
    }
  }
  return null;
}

export type ReferenceBackSource = "title" | "button" | "system";

export interface ReferenceBackEvent {
  readonly pageId: typeof REFERENCE_PAGE_ID;
  readonly source: ReferenceBackSource;
}

export interface ReferencePageState {
  readonly pageId: typeof REFERENCE_PAGE_ID;
  readonly screenId: typeof REFERENCE_SCREEN_ID;
  readonly title: string;
  readonly activeTab: ReferenceTab;
  readonly hasData: boolean;
  readonly empty: boolean;
  readonly counts: {
    readonly units: number;
    readonly formations: number;
    readonly techFamilies: number;
  };
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly backCalls: number;
  readonly lastBackSource: ReferenceBackSource | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface ReferencePageOptions {
  readonly tables?: HomeTableRows | null;
  readonly model?: ReferenceModel;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly initialScrollOffset?: number;
  readonly initialTab?: ReferenceTab;
  readonly onBack?: (
    source: ReferenceBackSource,
    state: ReferencePageState,
  ) => void;
}

export interface ReferencePage extends Page {
  getState(): ReferencePageState;
  getModel(): ReferenceModel;
  getActiveTab(): ReferenceTab;
  setActiveTab(tab: ReferenceTab): ReferenceTab;
  setScrollOffset(offset: number): number;
  scrollBy(delta: number): number;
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

export function createReferencePage(
  options: ReferencePageOptions = {},
): ReferencePage {
  const theme = options.theme ?? createTheme(options.preferences);
  const model = options.model ?? buildReferenceModel(options.tables ?? null);
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let activeTab: ReferenceTab = isReferenceTab(options.initialTab)
    ? options.initialTab
    : REFERENCE_DEFAULT_TAB;
  let scrollOffset = Math.max(0, options.initialScrollOffset ?? 0);
  let entered = false;
  let backCalls = 0;
  let lastBackSource: ReferenceBackSource | null = null;
  let dragStartY: number | null = null;
  let dragStartOffset = 0;
  let dragging = false;
  let suppressTapUntil = 0;

  const layoutFor = (): ReferenceLayout =>
    computeReferenceLayout(theme, model, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      scrollOffset,
      activeTab,
    });

  const clampOffset = (value: number, layout: ReferenceLayout): number => {
    if (!Number.isFinite(value)) return layout.scrollOffset;
    const next = clamp(value, 0, layout.maxScroll);
    scrollOffset = next;
    return next;
  };

  const triggerBack = (source: ReferenceBackSource): boolean => {
    backCalls += 1;
    lastBackSource = source;
    const state = buildState();
    options.onBack?.(source, state);
    return true;
  };

  const buildState = (): ReferencePageState => {
    const layout = layoutFor();
    return Object.freeze({
      pageId: REFERENCE_PAGE_ID,
      screenId: REFERENCE_SCREEN_ID,
      title: REFERENCE_TITLE,
      activeTab,
      hasData: model.hasData,
      empty: layout.empty,
      counts: Object.freeze({
        units: model.units.length,
        formations: model.formations.length,
        techFamilies: model.techFamilies.length,
      }),
      scrollOffset: layout.scrollOffset,
      maxScroll: layout.maxScroll,
      backCalls,
      lastBackSource,
      entered,
      safeArea,
    });
  };

  const page: ReferencePage = {
    id: REFERENCE_PAGE_ID,
    onEnter() {
      entered = true;
      const layout = layoutFor();
      clampOffset(scrollOffset, layout);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = layoutFor();
      clampOffset(scrollOffset, layout);
      drawReference(frame.context, theme, layout);
    },
    onInput(input: TouchInput) {
      if (input.type === "start") {
        const layout = layoutFor();
        const inContentView =
          input.y >= layout.contentTop && input.y <= layout.contentBottom;
        dragStartY = inContentView ? input.y : null;
        dragStartOffset = scrollOffset;
        dragging = false;
        return false;
      }
      if (input.type === "move") {
        if (dragStartY === null) return false;
        const delta = input.y - dragStartY;
        if (!dragging && Math.abs(delta) < DRAG_THRESHOLD) return false;
        dragging = true;
        const layout = layoutFor();
        clampOffset(dragStartOffset - delta, layout);
        suppressTapUntil = input.timestamp + TAP_SUPPRESS_MS;
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        if (dragging) {
          suppressTapUntil = input.timestamp + TAP_SUPPRESS_MS;
          dragging = false;
          dragStartY = null;
          return true;
        }
        dragging = false;
        dragStartY = null;
        return false;
      }
      if (input.type !== "tap") return false;
      if (input.timestamp < suppressTapUntil) return true;
      const layout = layoutFor();
      const hit = hitTestReference(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.startsWith("tab:")) {
        const tab = hit.slice(4);
        if (isReferenceTab(tab)) {
          if (activeTab !== tab) {
            activeTab = tab;
          }
          scrollOffset = 0;
          return true;
        }
        return false;
      }
      triggerBack(hit === "back" ? "title" : "button");
      return true;
    },
    handleBack() {
      return triggerBack("system");
    },
    getState() {
      return buildState();
    },
    getModel() {
      return model;
    },
    getActiveTab() {
      return activeTab;
    },
    setActiveTab(tab: ReferenceTab) {
      if (isReferenceTab(tab)) {
        activeTab = tab;
        scrollOffset = 0;
      }
      return activeTab;
    },
    setScrollOffset(offset: number) {
      const layout = layoutFor();
      return clampOffset(offset, layout);
    },
    scrollBy(delta: number) {
      const layout = layoutFor();
      return clampOffset(scrollOffset + delta, layout);
    },
  };
  return page;
}

export interface OpenReferencePageOptions
  extends Omit<ReferencePageOptions, "onBack"> {
  readonly onBack?: (
    source: ReferenceBackSource,
    state: ReferencePageState,
  ) => void;
}

export function openReferencePage(
  app: AppShell,
  options: OpenReferencePageOptions = {},
): ReferencePage {
  let page: ReferencePage;
  page = createReferencePage({
    ...options,
    onBack(source, state) {
      if (app.getState().currentPageId === REFERENCE_PAGE_ID) {
        app.popPage();
      }
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}
