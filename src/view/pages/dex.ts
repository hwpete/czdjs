import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { SaveStore } from "../../core/save/index.ts";
import {
  DEX_DEFAULT_TAB,
  DEX_ALLOW_EMPTY_LABEL,
  DEX_LOCKED_GLYPH,
  DEX_SLOT_FILTERS,
  DEX_STATUS_FILTERS,
  DEX_TABS,
  DEX_UNITS_ACTION_LABEL,
  DEX_UNITS_EMPTY_TEXT,
  buildDexView,
  createDexCatalog,
  createEmptyDexView,
  dexSortLabel,
  getDexDetail,
  unitAttackIntervalText,
  unlockDexEntry,
} from "../../core/dex/index.ts";
import type {
  DexCatalog,
  DexCollectibleKind,
  DexDetail,
  DexDisplayState,
  DexEntry,
  DexEntryKind,
  DexEquipmentSlotInfo,
  DexSaveLike,
  DexSlotFilter,
  DexSortMode,
  DexState,
  DexStatusFilter,
  DexTableRows,
  DexTab,
  DexUnlockedLists,
  DexView,
} from "../../core/dex/index.ts";
import {
  applyStarUpgradeToDraft,
  starUpgradeStatusText,
} from "../../core/progression/index.ts";
import type {
  StarKind,
  StarUpgradeApplied,
  StarUpgradeFailure,
  StarUpgradeQuote,
} from "../../core/progression/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint } from "../ui/button.ts";
import {
  drawUiBusinessGlyph,
  drawUiIcon,
  drawUiNineSlice,
  drawUiProgress,
  drawUiSprite,
} from "../ui/assets.ts";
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
import type { ToastTone } from "../ui/toast.ts";

export const DEX_PAGE_ID = "SCR-03";
export const DEX_SCREEN_ID = "SCR-03";
export const DEX_TITLE = "图鉴";
export const DEX_GO_LOADOUT_LABEL = "前往阵容";
export const DEX_DETAIL_CLOSE_LABEL = "关闭";
export const DEX_UNLOCK_LABEL = "解锁";
export const DEX_EMPTY_TEXT = "暂无可收集项";
export const DEX_EMPTY_FILTER_TEXT = "当前筛选无可收集项";
export const DEX_CLEAR_FILTER_LABEL = "清除筛选";
export const DEX_BACK_LABEL = "返回";
export const DEX_ERROR_TEXT = "图鉴数据未就绪";
export const DEX_UNLOCKED_SUFFIX = "已解锁，可前往阵容调整 ›";
export const DEX_NAV_ITEMS = Object.freeze([
  Object.freeze({ id: "lineup", label: "阵容" }),
  Object.freeze({ id: "battle", label: "对局" }),
  Object.freeze({ id: "dex", label: "图鉴" }),
] as const);
export const DEX_GRID_COLUMNS = 3;
export const DEX_SCROLL_DRAG_THRESHOLD = 12;
export const DEX_UNLOCK_HIGHLIGHT_MS = 350;
export const DEX_FEEDBACK_MS = 3500;
export const DEX_STAR_UPGRADE_TITLE = "星级成长";
export const DEX_STAR_UPGRADE_CANCEL_LABEL = "取消";
export const DEX_STAR_UPGRADE_CONFIG_TEXT = "配置未就绪";
export const DEX_STAR_UPGRADE_MAX_TEXT = "已满星";

const ZERO_RECT: Rect = Object.freeze({
  x: 0,
  y: 0,
  width: 0,
  height: 0,
});

const PAGE_PADDING = 16;
const TABS_TOP_GAP = 8;
const TAB_HEIGHT = 88;
const TAB_GAP = 12;
const FILTER_ROW_HEIGHT = 88;
const FILTER_CHIP_VISUAL_HEIGHT = 56;
const FILTER_CHIP_GAP = 4;
const FILTER_GAP = 4;
const SORT_WIDTH = 124;
const SLOT_FILTER_GAP = 12;
const ROW_GAP = 8;
const HINT_GAP = 8;
const HINT_HEIGHT = 56;
const GRID_GAP = 12;
const CELL_ASPECT = 4 / 3;
const NAV_HEIGHT = 110;
const NAV_ITEM_HEIGHT = 92;
const EMPTY_ICON_SIZE = 64;
const EMPTY_ACTION_WIDTH = 236;
const CARD_AVATAR_SIZE = 72;
const CARD_ACTION_BAND = 88;
const CARD_ACTION_VISUAL_HEIGHT = 46;
const CARD_ACTION_BOTTOM_PAD = 16;
const CARD_SIDE_PADDING = 16;
const DETAIL_CLOSE_HIT = 88;
const DETAIL_CLOSE_VISUAL = 56;
const DETAIL_BUTTON_HEIGHT = 88;
const DETAIL_CLOSE_WIDTH = 180;
const DETAIL_PADDING_X = 28;
const DETAIL_MAX_HEIGHT_RATIO = 0.72;
const DETAIL_DRAG_THRESHOLD = 4;
const DETAIL_METRIC_COLUMNS = 4;
const DETAIL_GRID_GAP = 10;
const DETAIL_SECTION_GAP = 10;
const DETAIL_CARD_PADDING_Y = 10;
const DETAIL_METRIC_PADDING_Y = 8;
const DETAIL_CARD_CONTENT_X = 14;
const DETAIL_CHIP_GAP = 8;

function isInsufficientStarStatus(
  status: StarUpgradeQuote["status"],
): boolean {
  return (
    status === "insufficient_tokens" || status === "insufficient_fragments"
  );
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lineHeightFor(theme: UiTheme, size: number): number {
  return Math.round(size * theme.lineHeight);
}

function truncateText(text: string, fontSize: number, maxWidth: number): string {
  if (maxWidth <= 0) return "";
  if (estimateTextWidth(text, fontSize) <= maxWidth) return text;
  const chars = Array.from(text);
  let result = "";
  for (const char of chars) {
    const candidate = `${result}${char}…`;
    if (estimateTextWidth(candidate, fontSize) > maxWidth) break;
    result += char;
  }
  if (result.length === 0) {
    return chars.length > 0 ? "…" : "";
  }
  return `${result}…`;
}

function stateIdFor(state: DexDisplayState): string {
  if (state === "locked") return "SCR03-D01";
  if (state === "unlockable") return "SCR03-D02";
  if (state === "owned") return "SCR03-D03";
  return "SCR03-D04";
}

function actionForDetail(detail: DexDetail): {
  readonly primaryAction: "unlock" | "go-loadout" | null;
  readonly primaryLabel: string | null;
} {
  if (detail.canUnlock) {
    return { primaryAction: "unlock", primaryLabel: DEX_UNLOCK_LABEL };
  }
  if (detail.canGoToLoadout) {
    return { primaryAction: "go-loadout", primaryLabel: DEX_GO_LOADOUT_LABEL };
  }
  return { primaryAction: null, primaryLabel: null };
}

export interface DexTabLayout {
  readonly id: DexTab;
  readonly label: string;
  readonly text: string;
  readonly count: number;
  readonly ownedCount: number;
  readonly rect: Rect;
  readonly selected: boolean;
}

export interface DexFilterChipLayout {
  readonly id: DexStatusFilter;
  readonly label: string;
  readonly text: string;
  readonly count: number;
  readonly selected: boolean;
  readonly rect: Rect;
  readonly visualRect: Rect;
}

export interface DexSortLayout {
  readonly mode: DexSortMode;
  readonly label: string;
  readonly rect: Rect;
  readonly visualRect: Rect;
}

export interface DexSlotFilterLayout {
  readonly id: DexSlotFilter;
  readonly label: string;
  readonly selected: boolean;
  readonly rect: Rect;
  readonly visualRect: Rect;
}

export interface DexCellLayout {
  readonly entry: DexEntry;
  readonly rect: Rect;
  readonly state: DexDisplayState;
  readonly avatarCenterX: number;
  readonly avatarCenterY: number;
  readonly avatarRadius: number;
  readonly starRect: Rect | null;
  readonly starText: string | null;
  readonly nameRect: Rect;
  readonly nameLines: readonly string[];
  readonly nameLineHeight: number;
  readonly nameFontSize: number;
  readonly subInfoRect: Rect | null;
  readonly subInfoText: string | null;
  readonly subInfoFontSize: number;
  readonly progressBarRect: Rect | null;
  readonly progressTextRect: Rect | null;
  readonly progressText: string | null;
  readonly progressFontSize: number;
  readonly actionBandRect: Rect;
  readonly actionVisualRect: Rect;
  readonly actionLabel: string;
  readonly actionKind: "unlock" | "status";
  readonly highlighted: boolean;
}

export type DexEmptyMode = "none" | "pool" | "filter" | "error";

export interface DexLayoutInput {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly view: DexView;
  readonly configError?: string | null;
  readonly highlighted?: { readonly kind: DexEntryKind; readonly id: string } | null;
  readonly scrollOffset?: number;
  readonly hintTextOverride?: string | null;
  readonly hintClickable?: boolean;
}

export interface DexLayout {
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly titleHintText: string;
  readonly titleHintX: number;
  readonly titleHintY: number;
  readonly tabsRect: Rect;
  readonly tabs: readonly DexTabLayout[];
  readonly filterRow1Rect: Rect | null;
  readonly statusFilters: readonly DexFilterChipLayout[];
  readonly sortButton: DexSortLayout | null;
  readonly filterRow2Rect: Rect | null;
  readonly slotFilters: readonly DexSlotFilterLayout[];
  readonly hintRect: Rect;
  readonly hintText: string;
  readonly hintTextX: number;
  readonly hintTextY: number;
  readonly hintClickable: boolean;
  readonly gridRect: Rect;
  readonly cells: readonly DexCellLayout[];
  readonly totalCellCount: number;
  readonly visibleRowCount: number;
  readonly hiddenCellCount: number;
  readonly contentHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly scrollIndicatorRect: Rect | null;
  readonly emptyMode: DexEmptyMode;
  readonly emptyIconRect: Rect | null;
  readonly emptyText: string;
  readonly emptyTextX: number;
  readonly emptyTextY: number;
  readonly emptyActionRect: Rect | null;
  readonly emptyActionLabel: string | null;
  readonly configError: string | null;
  readonly navRect: Rect;
  readonly navItems: readonly {
    readonly id: string;
    readonly label: string;
    readonly rect: Rect;
  }[];
}

function computeCellLayout(
  theme: UiTheme,
  entry: DexEntry,
  rect: Rect,
  highlighted: boolean,
): DexCellLayout {
  const typo = theme.typography;
  const nameFontSize = typo.body;
  const captionFontSize = typo.caption;
  const nameLineHeight = lineHeightFor(theme, nameFontSize);
  const captionLineHeight = lineHeightFor(theme, captionFontSize);
  const actionBandRect: Rect = Object.freeze({
    x: rect.x,
    y: rect.y + rect.height - CARD_ACTION_BAND,
    width: rect.width,
    height: CARD_ACTION_BAND,
  });
  const actionVisualRect: Rect = Object.freeze({
    x: rect.x + 8,
    y:
      rect.y +
      rect.height -
      CARD_ACTION_BOTTOM_PAD -
      CARD_ACTION_VISUAL_HEIGHT,
    width: rect.width - 16,
    height: CARD_ACTION_VISUAL_HEIGHT,
  });
  const contentBottom = actionBandRect.y - 2;
  const avatarRadius = CARD_AVATAR_SIZE / 2;
  const avatarCenterX = rect.x + rect.width / 2;
  const avatarCenterY = rect.y + 16 + avatarRadius;

  const bottomText = entry.kind === "unit" ? null : entry.fragmentCardText;
  const progressText = bottomText
    ? truncateText(bottomText, captionFontSize, rect.width - 16)
    : null;
  let progressTextRect: Rect | null = null;
  let progressBarRect: Rect | null = null;
  if (progressText) {
    progressTextRect = Object.freeze({
      x: rect.x + 8,
      y: contentBottom - captionLineHeight,
      width: rect.width - 16,
      height: captionLineHeight,
    });
    if (entry.kind !== "unit") {
      progressBarRect = Object.freeze({
        x: rect.x + CARD_SIDE_PADDING,
        y: progressTextRect.y - 6 - 8,
        width: rect.width - CARD_SIDE_PADDING * 2,
        height: 8,
      });
    }
  }
  const progressTop = progressBarRect
    ? progressBarRect.y
    : progressTextRect
      ? progressTextRect.y
      : contentBottom;

  const nameTop = avatarCenterY + avatarRadius + 8;
  const nameMaxWidth = rect.width - CARD_SIDE_PADDING * 2;
  const desiredNameLines = wrapTextLines(
    entry.name,
    nameFontSize,
    nameMaxWidth,
    2,
  );
  const availableForName = Math.max(0, progressTop - 4 - nameTop);
  const maxNameLines = Math.max(
    1,
    Math.floor(availableForName / Math.max(1, nameLineHeight)),
  );
  const nameLines =
    desiredNameLines.length <= maxNameLines
      ? desiredNameLines
      : [truncateText(entry.name, nameFontSize, nameMaxWidth)];
  const nameRect: Rect = Object.freeze({
    x: rect.x + CARD_SIDE_PADDING,
    y: nameTop,
    width: nameMaxWidth,
    height: nameLines.length * nameLineHeight,
  });
  const nameBottom = nameRect.y + nameRect.height;

  const subTop = progressTop - 4 - captionLineHeight;
  let subInfoRect: Rect | null = null;
  let subInfoText: string | null = null;
  if (subTop >= nameBottom + 2) {
    subInfoRect = Object.freeze({
      x: rect.x + CARD_SIDE_PADDING,
      y: subTop,
      width: nameMaxWidth,
      height: captionLineHeight,
    });
    subInfoText = truncateText(entry.subInfoText, captionFontSize, nameMaxWidth);
  }

  const actionLabel =
    entry.state === "unlockable"
      ? DEX_UNLOCK_LABEL
      : entry.kind === "unit"
        ? DEX_UNITS_ACTION_LABEL
        : entry.badgeText;
  let starRect: Rect | null = null;
  let starText: string | null = null;
  if (entry.starText) {
    starText = entry.starText;
    const width = estimateTextWidth(starText, captionFontSize) + 16;
    const height = captionLineHeight + 8;
    starRect = Object.freeze({
      x: rect.x + rect.width - 8 - width,
      y: rect.y + 8,
      width,
      height,
    });
  }
  return Object.freeze({
    entry,
    rect,
    state: entry.state,
    avatarCenterX,
    avatarCenterY,
    avatarRadius,
    starRect,
    starText,
    nameRect,
    nameLines: Object.freeze(nameLines),
    nameLineHeight,
    nameFontSize,
    subInfoRect,
    subInfoText,
    subInfoFontSize: captionFontSize,
    progressBarRect,
    progressTextRect,
    progressText,
    progressFontSize: captionFontSize,
    actionBandRect,
    actionVisualRect,
    actionLabel,
    actionKind: entry.state === "unlockable" ? "unlock" : "status",
    highlighted,
  });
}

export function computeDexLayout(
  theme: UiTheme,
  input: DexLayoutInput,
): DexLayout {
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const view = input.view;
  const configError = input.configError ?? null;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: input.capsule,
    hasBack: false,
    centerTitle: true,
    title: DEX_TITLE,
  });
  const titleHintX = titleBar.rightLimit - 8;
  const titleHintY = titleBar.contentTop + titleBar.barHeight / 2;

  const contentX = PAGE_PADDING;
  const contentWidth = LOGICAL_WIDTH - PAGE_PADDING * 2;
  const navRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - NAV_HEIGHT,
    width: LOGICAL_WIDTH,
    height: NAV_HEIGHT,
  });
  const navItems = [];
  const navWidth = (contentWidth - 24) / 3;
  for (let index = 0; index < DEX_NAV_ITEMS.length; index += 1) {
    const item = DEX_NAV_ITEMS[index];
    navItems.push(
      Object.freeze({
        id: item.id,
        label: item.label,
        rect: Object.freeze({
          x: contentX + index * (navWidth + 12),
          y: navRect.y + (NAV_HEIGHT - NAV_ITEM_HEIGHT) / 2,
          width: navWidth,
          height: NAV_ITEM_HEIGHT,
        }),
      }),
    );
  }

  if (configError !== null) {
    const gridTop = titleBar.totalHeight + 8;
    const gridRect: Rect = Object.freeze({
      x: contentX,
      y: gridTop,
      width: contentWidth,
      height: Math.max(0, navRect.y - 8 - gridTop),
    });
    const iconTop = gridRect.y + Math.min(180, gridRect.height * 0.25);
    const emptyIconRect: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ICON_SIZE) / 2,
      y: iconTop,
      width: EMPTY_ICON_SIZE,
      height: EMPTY_ICON_SIZE,
    });
    const emptyTextY = iconTop + EMPTY_ICON_SIZE + 32;
    const emptyActionRect: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ACTION_WIDTH) / 2,
      y: emptyTextY + lineHeightFor(theme, theme.typography.body) + 24,
      width: EMPTY_ACTION_WIDTH,
      height: 88,
    });
    return Object.freeze({
      logicalHeight,
      titleBar,
      titleHintText: "",
      titleHintX,
      titleHintY,
      tabsRect: ZERO_RECT,
      tabs: Object.freeze([]),
      filterRow1Rect: null,
      statusFilters: Object.freeze([]),
      sortButton: null,
      filterRow2Rect: null,
      slotFilters: Object.freeze([]),
      hintRect: Object.freeze({
        x: contentX,
        y: gridTop,
        width: contentWidth,
        height: 0,
      }),
      hintText: "",
      hintTextX: contentX + 16,
      hintTextY: gridTop,
      hintClickable: false,
      gridRect,
      cells: Object.freeze([]),
      totalCellCount: 0,
      visibleRowCount: 0,
      hiddenCellCount: 0,
      contentHeight: 0,
      maxScroll: 0,
      scrollOffset: 0,
      scrollIndicatorRect: null,
      emptyMode: "error",
      emptyIconRect,
      emptyText: DEX_ERROR_TEXT,
      emptyTextX: LOGICAL_WIDTH / 2,
      emptyTextY,
      emptyActionRect,
      emptyActionLabel: DEX_BACK_LABEL,
      configError,
      navRect,
      navItems: Object.freeze(navItems),
    });
  }

  const tabsTop = titleBar.totalHeight + TABS_TOP_GAP;
  const tabsRect: Rect = Object.freeze({
    x: contentX,
    y: tabsTop,
    width: contentWidth,
    height: TAB_HEIGHT,
  });
  const tabWidth =
    (contentWidth - TAB_GAP * (DEX_TABS.length - 1)) / DEX_TABS.length;
  const tabs: DexTabLayout[] = view.tabs.map((summary, index) => {
    const rect: Rect = Object.freeze({
      x: contentX + index * (tabWidth + TAB_GAP),
      y: tabsTop,
      width: tabWidth,
      height: TAB_HEIGHT,
    });
    return Object.freeze({
      id: summary.id,
      label: summary.label,
      text:
        summary.id === "units"
          ? `${summary.label} ${summary.count}`
          : `${summary.label} ${summary.ownedCount}/${summary.count}`,
      count: summary.count,
      ownedCount: summary.ownedCount,
      rect,
      selected: summary.id === view.tab,
    });
  });

  let filterRow1Top = tabsTop + TAB_HEIGHT + HINT_GAP;
  let filterRow1Rect: Rect | null = null;
  let sortButton: DexSortLayout | null = null;
  let statusFilters: DexFilterChipLayout[] = [];
  let hintTop = tabsTop + TAB_HEIGHT + HINT_GAP;
  if (view.showFilters) {
    filterRow1Top = tabsTop + TAB_HEIGHT + ROW_GAP;
    filterRow1Rect = Object.freeze({
      x: contentX,
      y: filterRow1Top,
      width: contentWidth,
      height: FILTER_ROW_HEIGHT,
    });
    const sortRect: Rect = Object.freeze({
      x: contentX + contentWidth - SORT_WIDTH,
      y: filterRow1Top,
      width: SORT_WIDTH,
      height: FILTER_ROW_HEIGHT,
    });
    const sortVisualRect: Rect = Object.freeze({
      x: sortRect.x,
      y: filterRow1Top + (FILTER_ROW_HEIGHT - FILTER_CHIP_VISUAL_HEIGHT) / 2,
      width: SORT_WIDTH,
      height: FILTER_CHIP_VISUAL_HEIGHT,
    });
    sortButton = Object.freeze({
      mode: view.sortMode,
      label: dexSortLabel(view.sortMode),
      rect: sortRect,
      visualRect: sortVisualRect,
    });
    const statusAreaWidth = contentWidth - SORT_WIDTH - FILTER_GAP;
    const statusChipWidth =
      (statusAreaWidth - FILTER_CHIP_GAP * (DEX_STATUS_FILTERS.length - 1)) /
      DEX_STATUS_FILTERS.length;
    statusFilters = view.statusFilters.map((option, index) => {
      const x = contentX + index * (statusChipWidth + FILTER_CHIP_GAP);
      return Object.freeze({
        id: option.id,
        label: option.label,
        text: option.text,
        count: option.count,
        selected: option.selected,
        rect: Object.freeze({
          x,
          y: filterRow1Top,
          width: statusChipWidth,
          height: FILTER_ROW_HEIGHT,
        }),
        visualRect: Object.freeze({
          x,
          y: filterRow1Top + (FILTER_ROW_HEIGHT - FILTER_CHIP_VISUAL_HEIGHT) / 2,
          width: statusChipWidth,
          height: FILTER_CHIP_VISUAL_HEIGHT,
        }),
      });
    });
    hintTop = filterRow1Top + FILTER_ROW_HEIGHT + HINT_GAP;
  }

  let filterRow2Rect: Rect | null = null;
  let slotFilters: DexSlotFilterLayout[] = [];
  if (view.showSlotFilter) {
    const row2Top = filterRow1Top + FILTER_ROW_HEIGHT + ROW_GAP;
    filterRow2Rect = Object.freeze({
      x: contentX,
      y: row2Top,
      width: contentWidth,
      height: FILTER_ROW_HEIGHT,
    });
    const slotWidth =
      (contentWidth - SLOT_FILTER_GAP * (DEX_SLOT_FILTERS.length - 1)) /
      DEX_SLOT_FILTERS.length;
    slotFilters = view.slotFilters.map((option, index) => {
      const x = contentX + index * (slotWidth + SLOT_FILTER_GAP);
      return Object.freeze({
        id: option.id,
        label: option.label,
        selected: option.selected,
        rect: Object.freeze({
          x,
          y: row2Top,
          width: slotWidth,
          height: FILTER_ROW_HEIGHT,
        }),
        visualRect: Object.freeze({
          x,
          y: row2Top + (FILTER_ROW_HEIGHT - FILTER_CHIP_VISUAL_HEIGHT) / 2,
          width: slotWidth,
          height: FILTER_CHIP_VISUAL_HEIGHT,
        }),
      });
    });
    hintTop = row2Top + FILTER_ROW_HEIGHT + HINT_GAP;
  }

  const hintText = input.hintTextOverride ?? view.hintText;
  const hintRect: Rect = Object.freeze({
    x: contentX,
    y: hintTop,
    width: contentWidth,
    height: HINT_HEIGHT,
  });

  const gridTop = hintTop + HINT_HEIGHT + 12;
  const gridRect: Rect = Object.freeze({
    x: contentX,
    y: gridTop,
    width: contentWidth,
    height: Math.max(0, navRect.y - 8 - gridTop),
  });
  const cellWidth = (contentWidth - GRID_GAP * (DEX_GRID_COLUMNS - 1)) / DEX_GRID_COLUMNS;
  const cellHeight = Math.round(cellWidth * CELL_ASPECT * 100) / 100;
  const visibleRowCount = Math.max(
    0,
    Math.floor((gridRect.height + GRID_GAP) / (cellHeight + GRID_GAP)),
  );
  const totalCellCount = view.entries.length;
  const rowCount = Math.ceil(totalCellCount / DEX_GRID_COLUMNS);
  const contentHeight =
    rowCount > 0 ? rowCount * cellHeight + (rowCount - 1) * GRID_GAP : 0;
  const maxScroll = Math.max(0, contentHeight - gridRect.height);
  const rawOffset = input.scrollOffset ?? 0;
  const scrollOffset = clamp(
    Number.isFinite(rawOffset) ? rawOffset : 0,
    0,
    maxScroll,
  );
  const visibleCells: DexCellLayout[] = [];
  for (let index = 0; index < totalCellCount; index += 1) {
    const entry = view.entries[index];
    const column = index % DEX_GRID_COLUMNS;
    const row = Math.floor(index / DEX_GRID_COLUMNS);
    const rect: Rect = Object.freeze({
      x: contentX + column * (cellWidth + GRID_GAP),
      y: gridRect.y + row * (cellHeight + GRID_GAP) - scrollOffset,
      width: cellWidth,
      height: cellHeight,
    });
    if (
      rect.y < gridRect.y + gridRect.height &&
      rect.y + rect.height > gridRect.y
    ) {
      const highlighted =
        input.highlighted !== null &&
        input.highlighted !== undefined &&
        input.highlighted.kind === entry.kind &&
        input.highlighted.id === entry.id;
      visibleCells.push(computeCellLayout(theme, entry, rect, highlighted));
    }
  }
  let scrollIndicatorRect: Rect | null = null;
  if (maxScroll > 0) {
    const thumbHeight = Math.max(
      32,
      (gridRect.height * gridRect.height) / Math.max(1, contentHeight),
    );
    const thumbY =
      gridRect.y +
      (scrollOffset / maxScroll) * Math.max(0, gridRect.height - thumbHeight);
    scrollIndicatorRect = Object.freeze({
      x: gridRect.x + gridRect.width - 4,
      y: thumbY,
      width: 4,
      height: Math.min(gridRect.height, thumbHeight),
    });
  }

  const emptyMode: DexEmptyMode = view.isEmpty
    ? "pool"
    : view.isFilteredEmpty
      ? "filter"
      : "none";
  const emptyText =
    emptyMode === "filter"
      ? DEX_EMPTY_FILTER_TEXT
      : emptyMode === "pool"
        ? view.tab === "units"
          ? DEX_UNITS_EMPTY_TEXT
          : DEX_EMPTY_TEXT
        : "";
  const emptyActionLabel =
    emptyMode === "filter"
      ? DEX_CLEAR_FILTER_LABEL
      : emptyMode === "pool"
        ? DEX_BACK_LABEL
        : null;
  let emptyIconRect: Rect | null = null;
  let emptyActionRect: Rect | null = null;
  let emptyTextY = gridRect.y;
  if (emptyMode !== "none") {
    const iconTop = gridRect.y + Math.min(180, gridRect.height * 0.25);
    emptyIconRect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ICON_SIZE) / 2,
      y: iconTop,
      width: EMPTY_ICON_SIZE,
      height: EMPTY_ICON_SIZE,
    });
    emptyTextY = iconTop + EMPTY_ICON_SIZE + 32;
    emptyActionRect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ACTION_WIDTH) / 2,
      y: emptyTextY + lineHeightFor(theme, theme.typography.body) + 24,
      width: EMPTY_ACTION_WIDTH,
      height: 88,
    });
  }

  return Object.freeze({
    logicalHeight,
    titleBar,
    titleHintText:
      view.tab === "units"
        ? `兵种 ${view.tabEntries.length}`
        : view.collectionText,
    titleHintX,
    titleHintY,
    tabsRect,
    tabs: Object.freeze(tabs),
    filterRow1Rect,
    statusFilters: Object.freeze(statusFilters),
    sortButton,
    filterRow2Rect,
    slotFilters: Object.freeze(slotFilters),
    hintRect,
    hintText,
    hintTextX: contentX + 16,
    hintTextY: hintTop + HINT_HEIGHT / 2,
    hintClickable: input.hintClickable === true,
    gridRect,
    cells: Object.freeze(visibleCells),
    totalCellCount,
    visibleRowCount,
    hiddenCellCount: totalCellCount - visibleCells.length,
    contentHeight,
    maxScroll,
    scrollOffset,
    scrollIndicatorRect,
    emptyMode,
    emptyIconRect,
    emptyText,
    emptyTextX: LOGICAL_WIDTH / 2,
    emptyTextY,
    emptyActionRect,
    emptyActionLabel,
    configError: null,
    navRect,
    navItems: Object.freeze(navItems),
  });
}

function drawChip(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  text: string,
  selected: boolean,
  fontSize: number,
): void {
  const skinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    selected ? "chip_gold_new" : "chip_default",
    rect,
    { slice: [16, 12, 16, 12] },
  );
  if (!skinned) {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.pill,
      selected ? token(theme, "accent-soft") : token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.pill,
      selected ? token(theme, "action/primary") : token(theme, "line/strong"),
      selected ? theme.stroke.selected : theme.stroke.l2,
    );
  }
  drawText(
    context,
    text,
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
    {
      size: fontSize,
      color: skinned
        ? selected
          ? "#1E1629"
          : "#F1ECFA"
        : token(theme, "text/primary"),
      weight: selected ? "bold" : "normal",
      align: "center",
      baseline: "middle",
    },
  );
}

function drawStatusPill(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  label: string,
  state: DexDisplayState,
): void {
  const owned = state === "owned";
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.pill,
    owned ? token(theme, "sem/success") : token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.pill,
    owned ? token(theme, "sem/success") : token(theme, "line/strong"),
    owned ? theme.stroke.l1 : theme.stroke.l2,
  );
  drawText(
    context,
    label,
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
    {
      size: theme.typography.caption,
      color: owned
        ? token(theme, "text/on-primary")
        : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
}

function drawDexCell(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  cell: DexCellLayout,
): void {
  const { entry, rect, state } = cell;
  const typo = theme.typography;
  const cellAssetVariant =
    state === "locked"
      ? "locked"
      : state === "unlockable"
        ? "unlockable"
        : (entry.kind === "general" && entry.inLoadout) ||
            (entry.kind === "equipment" && entry.equipped)
          ? "owned_equipped"
          : "owned";
  const cellSkinned = drawUiSprite(
    context,
    "comp_dex_cell",
    cellAssetVariant,
    rect,
  );
  if (!cellSkinned && state === "unlockable") {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "bg/selected"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "action/primary"),
      theme.stroke.selected,
    );
  } else if (!cellSkinned) {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    if (state === "locked") {
      drawDashedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        token(theme, "line/strong"),
        theme.stroke.l2,
        10,
        6,
      );
    } else {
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
    }
  }
  drawPressTint(context, theme, rect, theme.radius.panel);
  if (cell.starRect && cell.starText) {
    if (!cellSkinned) {
      fillRoundedRect(
        context,
        cell.starRect.x,
        cell.starRect.y,
        cell.starRect.width,
        cell.starRect.height,
        theme.radius.panel,
        token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        cell.starRect.x,
        cell.starRect.y,
        cell.starRect.width,
        cell.starRect.height,
        theme.radius.panel,
        token(theme, "decor/gold"),
        theme.stroke.l1,
      );
    }
    drawText(
      context,
      cell.starText,
      cell.starRect.x + cell.starRect.width / 2,
      cell.starRect.y + cell.starRect.height / 2,
      {
        size: typo.caption,
        color: token(theme, "decor/gold"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (!cellSkinned) {
    fillCircle(
      context,
      cell.avatarCenterX,
      cell.avatarCenterY,
      cell.avatarRadius,
      state === "owned" ? token(theme, "bg/selected") : token(theme, "bg/raised2"),
    );
    context.save();
    context.strokeStyle =
      state === "owned"
        ? token(theme, "sem/success")
        : state === "unlockable"
          ? token(theme, "action/primary")
          : token(theme, "line/soft");
    context.lineWidth = theme.stroke.l2;
    context.beginPath();
    context.arc(
      cell.avatarCenterX,
      cell.avatarCenterY,
      cell.avatarRadius - context.lineWidth / 2,
      0,
      Math.PI * 2,
    );
    context.stroke();
    context.restore();
  }
  const avatarText = state === "locked" ? DEX_LOCKED_GLYPH : entry.glyph;
  const avatarSkinned =
    entry.kind === "equipment"
      ? drawUiIcon(
          context,
          "ico_equip_system4",
          entry.id,
          cell.avatarCenterX,
          cell.avatarCenterY,
          Math.min(58, cell.avatarRadius * 1.5),
        )
      : drawUiBusinessGlyph(
          context,
          avatarText,
          cell.avatarCenterX,
          cell.avatarCenterY,
          Math.min(48, cell.avatarRadius * 1.25),
        );
  if (!avatarSkinned) {
    drawText(
      context,
      avatarText,
      cell.avatarCenterX,
      cell.avatarCenterY,
      {
        size: typo.h3,
        color:
          state === "locked"
            ? token(theme, "text/disabled")
            : state === "owned"
              ? token(theme, "sem/success")
              : token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }
  drawUiIcon(
    context,
    "ico_fragment_unlock",
    state === "owned"
      ? "state_owned"
      : state === "unlockable"
        ? "state_unlockable"
        : "state_locked",
    rect.x + 28,
    rect.y + 28,
    32,
  );

  cell.nameLines.forEach((line, index) => {
    drawText(
      context,
      line,
      rect.x + rect.width / 2,
      cell.nameRect.y + index * cell.nameLineHeight,
      {
        size: cell.nameFontSize,
        color:
          state === "locked"
            ? token(theme, "text/disabled")
            : token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
      },
    );
  });

  if (cell.subInfoRect && cell.subInfoText) {
    drawText(
      context,
      cell.subInfoText,
      rect.x + rect.width / 2,
      cell.subInfoRect.y,
      {
        size: cell.subInfoFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }

  if (cell.progressBarRect) {
    const bar = cell.progressBarRect;
    const ratio = clamp(entry.fragmentProgress ?? 0, 0, 1);
    const barSkinned = drawUiProgress(
      context,
      "bar_progress_fragment_farm",
      "bar_progress_fragment_8_0",
      "bar_progress_fragment_8_100",
      bar,
      ratio,
      8,
      4,
    );
    if (!barSkinned) {
      fillRoundedRect(
        context,
        bar.x,
        bar.y,
        bar.width,
        bar.height,
        bar.height / 2,
        token(theme, "bg/raised2"),
      );
      const fillWidth = bar.width * ratio;
      if (fillWidth > 0) {
        fillRoundedRect(
          context,
          bar.x,
          bar.y,
          fillWidth,
          bar.height,
          bar.height / 2,
          state === "owned"
            ? token(theme, "sem/success")
            : state === "unlockable"
              ? token(theme, "action/primary")
              : token(theme, "line/strong"),
        );
      }
    }
  }
  if (cell.progressTextRect && cell.progressText) {
    drawText(
      context,
      cell.progressText,
      rect.x + rect.width / 2,
      cell.progressTextRect.y + cell.progressTextRect.height / 2,
      {
        size: cell.progressFontSize,
        color:
          state === "owned" || state === "unlockable"
            ? token(theme, "sem/success")
            : token(theme, "text/secondary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (cellSkinned) {
    const action = cell.actionVisualRect;
    drawText(
      context,
      cell.actionLabel,
      action.x + action.width / 2,
      action.y + action.height / 2,
      {
        size: Math.max(
          12,
          Math.min(typo.caption, (action.width - 14) / Math.max(2, cell.actionLabel.length)),
        ),
        color:
          state === "owned" || state === "unlockable" || state === "catalog"
            ? "#1E1629"
            : "#F1ECFA",
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  } else if (cell.actionKind === "unlock") {
    drawButton(context, theme, {
      id: `dex-unlock-${entry.kind}-${entry.id}`,
      rect: cell.actionVisualRect,
      label: cell.actionLabel,
      variant: "primary",
    });
  } else {
    drawStatusPill(
      context,
      theme,
      cell.actionVisualRect,
      cell.actionLabel,
      state,
    );
  }

  if (cell.highlighted) {
    if (!cellSkinned) {
      context.save();
      context.globalAlpha = context.globalAlpha * 0.18;
      fillRoundedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        theme.radius.panel,
        token(theme, "action/primary"),
      );
      context.restore();
    }
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "action/primary"),
      theme.stroke.selected,
    );
  }
}

function drawEmptyState(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexLayout,
): void {
  if (!layout.emptyIconRect || !layout.emptyActionRect) return;
  const icon = layout.emptyIconRect;
  const iconSkinned = drawUiSprite(
    context,
    "empty_state_icons",
    layout.emptyMode === "error" ? "empty_load_failed@2x" : "empty_dex@2x",
    icon,
  );
  if (!iconSkinned) {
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
      theme.stroke.l2,
    );
    drawText(
      context,
      layout.emptyMode === "error" ? "!" : "鉴",
      icon.x + icon.width / 2,
      icon.y + icon.height / 2,
      {
        size: theme.typography.h3,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }
  drawText(context, layout.emptyText, layout.emptyTextX, layout.emptyTextY, {
    size: theme.typography.body,
    color: token(theme, "text/secondary"),
    align: "center",
    baseline: "top",
  });
  if (layout.emptyActionLabel) {
    drawButton(context, theme, {
      id:
        layout.emptyMode === "filter"
          ? "dex-clear-filter"
          : "dex-empty-back",
      rect: layout.emptyActionRect,
      label: layout.emptyActionLabel,
      variant: layout.emptyMode === "filter" ? "primary" : "secondary",
    });
  }
}

export function drawDex(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexLayout,
): void {
  const typo = theme.typography;
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: false,
    centerTitle: true,
    title: DEX_TITLE,
  });
  if (layout.titleHintText) {
    drawText(
      context,
      layout.titleHintText,
      layout.titleHintX,
      layout.titleHintY,
      {
        size: typo.body,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "right",
        baseline: "middle",
      },
    );
  }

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
    drawText(
      context,
      tab.text,
      tab.rect.x + tab.rect.width / 2,
      tab.rect.y + tab.rect.height / 2,
      {
        size: typo.body,
        color: tabSkinned
          ? tab.selected
            ? "#F5CC53"
            : "#F1ECFA"
          : token(theme, "text/primary"),
        weight: tab.selected ? "bold" : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  }

  for (const chip of layout.statusFilters) {
    drawChip(
      context,
      theme,
      chip.visualRect,
      chip.text,
      chip.selected,
      typo.caption,
    );
  }
  if (layout.sortButton) {
    drawChip(
      context,
      theme,
      layout.sortButton.visualRect,
      layout.sortButton.label,
      layout.sortButton.mode !== "default",
      typo.caption,
    );
  }
  for (const chip of layout.slotFilters) {
    drawChip(
      context,
      theme,
      chip.visualRect,
      chip.label,
      chip.selected,
      typo.caption,
    );
  }

  if (layout.hintRect.height > 0) {
    fillRoundedRect(
      context,
      layout.hintRect.x,
      layout.hintRect.y,
      layout.hintRect.width,
      layout.hintRect.height,
      theme.radius.panel,
      layout.hintClickable
        ? token(theme, "bg/selected")
        : token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      layout.hintRect.x,
      layout.hintRect.y,
      layout.hintRect.width,
      layout.hintRect.height,
      theme.radius.panel,
      layout.hintClickable
        ? token(theme, "action/primary")
        : token(theme, "line/list"),
      layout.hintClickable ? theme.stroke.l2 : theme.stroke.l1,
    );
    drawText(
      context,
      layout.hintText,
      layout.hintTextX,
      layout.hintTextY,
      {
        size: typo.caption,
        color: layout.hintClickable
          ? token(theme, "text/primary")
          : token(theme, "text/secondary"),
        weight: layout.hintClickable ? "bold" : "normal",
        align: "left",
        baseline: "middle",
      },
    );
  }

  if (layout.cells.length > 0) {
    const rectFn = context.rect;
    const clipFn = context.clip;
    const canClip =
      typeof rectFn === "function" && typeof clipFn === "function";
    context.save();
    if (canClip) {
      context.beginPath();
      rectFn.call(
        context,
        layout.gridRect.x,
        layout.gridRect.y,
        layout.gridRect.width,
        layout.gridRect.height,
      );
      clipFn.call(context);
    }
    for (const cell of layout.cells) {
      drawDexCell(context, theme, cell);
    }
    if (layout.scrollIndicatorRect) {
      fillRoundedRect(
        context,
        layout.scrollIndicatorRect.x,
        layout.scrollIndicatorRect.y,
        layout.scrollIndicatorRect.width,
        layout.scrollIndicatorRect.height,
        layout.scrollIndicatorRect.width / 2,
        token(theme, "line/strong"),
      );
    }
    context.restore();
  } else if (layout.emptyMode !== "none") {
    drawEmptyState(context, theme, layout);
  }

  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(0, layout.navRect.y, LOGICAL_WIDTH, 1);
  context.restore();
  for (const item of layout.navItems) {
    drawButton(context, theme, {
      id: `dex-nav-${item.id}`,
      rect: item.rect,
      label: item.label,
      variant: item.id === "dex" ? "primary" : "secondary",
    });
  }
}

export type DexStarUpgradeMode =
  | "confirm"
  | "success"
  | "insufficient"
  | "failure";

export interface DexStarUpgradeState {
  readonly kind: StarKind;
  readonly id: string;
  readonly mode: DexStarUpgradeMode;
  readonly expectedStar: number | null;
  readonly cost: number | null;
  readonly message: string;
}

export interface DexDetailStarBannerLayout {
  readonly rect: Rect;
  readonly text: string;
}

export interface DexDetailMetricLayout {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly rect: Rect;
}

export interface DexDetailTagLayout {
  readonly label: string;
  readonly rect: Rect;
}

export interface DexDetailTagSectionLayout {
  readonly title: string;
  readonly titleX: number;
  readonly titleY: number;
  readonly chips: readonly DexDetailTagLayout[];
}

export type DexDetailCalloutId =
  | "fragment"
  | "formation"
  | "trait"
  | "weapon"
  | "armor";

export interface DexDetailCalloutLayout {
  readonly id: DexDetailCalloutId;
  readonly label: string;
  readonly title: string;
  readonly rect: Rect;
  readonly bodyLines: readonly string[];
  readonly bodyTop: number;
  readonly empty: boolean;
}

export interface DexDetailStructuredLayout {
  readonly kind: "general" | "unit";
  readonly starBanner: DexDetailStarBannerLayout | null;
  readonly metrics: readonly DexDetailMetricLayout[];
  readonly tagSection: DexDetailTagSectionLayout | null;
  readonly callouts: readonly DexDetailCalloutLayout[];
  readonly statusRect: Rect | null;
}

export interface DexDetailLayoutOptions {
  readonly logicalHeight?: number;
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly scrollOffset?: number;
  readonly starUpgrade?: DexStarUpgradeState | null;
}

export interface DexDetailLayout {
  readonly detail: DexDetail;
  readonly structured: DexDetailStructuredLayout | null;
  readonly stateId: string;
  readonly panelRect: Rect;
  readonly cardRect: Rect;
  readonly headerRect: Rect;
  readonly footerRect: Rect;
  readonly viewportRect: Rect;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly stateLabelRect: Rect;
  readonly stateLabelText: string;
  readonly closeHitRect: Rect;
  readonly closeVisualRect: Rect;
  readonly infoTop: number;
  readonly infoLineHeight: number;
  readonly infoFontSize: number;
  readonly infoLines: readonly string[];
  readonly upgrade: StarUpgradeQuote | null;
  readonly upgradeBlockRect: Rect | null;
  readonly upgradeHeadingTop: number;
  readonly upgradeLines: readonly string[];
  readonly upgradeLineTop: number;
  readonly upgradeMessageLines: readonly string[];
  readonly upgradeMessageTop: number;
  readonly upgradeMessageMode: DexStarUpgradeMode | null;
  readonly upgradeButtonRect: Rect | null;
  readonly upgradeButtonLabel: string | null;
  readonly upgradeConfirmRect: Rect | null;
  readonly upgradeConfirmLabel: string | null;
  readonly upgradeCancelRect: Rect | null;
  readonly statusTop: number;
  readonly statusLines: readonly string[];
  readonly statusRect: Rect | null;
  readonly statusFontSize: number;
  readonly statusLineHeight: number;
  readonly contentHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly primaryAction: "unlock" | "go-loadout" | null;
  readonly primaryLabel: string | null;
  readonly primaryButtonRect: Rect | null;
  readonly unlockButtonRect: Rect | null;
  readonly goLoadoutButtonRect: Rect | null;
  readonly closeButtonRect: Rect;
  readonly logicalHeight: number;
}

interface DexDetailMetricSpec {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

interface DexDetailChipSpec {
  readonly label: string;
  readonly width: number;
  readonly row: number;
  readonly xOffset: number;
}

interface DexDetailCalloutSpec {
  readonly id: DexDetailCalloutId;
  readonly label: string;
  readonly title: string;
  readonly bodyLines: readonly string[];
  readonly empty: boolean;
}

type DexDetailMeasuredBlock =
  | {
      readonly kind: "star";
      readonly height: number;
      readonly text: string;
    }
  | {
      readonly kind: "metrics";
      readonly height: number;
      readonly metricHeight: number;
      readonly specs: readonly DexDetailMetricSpec[];
    }
  | {
      readonly kind: "tags";
      readonly height: number;
      readonly title: string;
      readonly chipHeight: number;
      readonly chips: readonly DexDetailChipSpec[];
    }
  | {
      readonly kind: "callout";
      readonly height: number;
      readonly spec: DexDetailCalloutSpec;
    }
  | {
      readonly kind: "equipment";
      readonly height: number;
      readonly specs: readonly DexDetailCalloutSpec[];
    };

interface DexDetailMeasuredStructure {
  readonly kind: "general" | "unit";
  readonly blocks: readonly DexDetailMeasuredBlock[];
  readonly totalHeight: number;
}

function measureDetailChips(
  labels: readonly string[],
  theme: UiTheme,
  innerWidth: number,
): {
  readonly height: number;
  readonly chipHeight: number;
  readonly chips: readonly DexDetailChipSpec[];
} | null {
  if (labels.length === 0) return null;
  const fontSize = theme.typography.caption;
  const lineHeight = lineHeightFor(theme, fontSize);
  const chipHeight = lineHeight + 10;
  const chips: DexDetailChipSpec[] = [];
  let cursor = 0;
  let row = 0;
  for (const label of labels) {
    const width = Math.min(
      innerWidth,
      estimateTextWidth(label, fontSize) + 24,
    );
    if (cursor > 0 && cursor + width > innerWidth) {
      row += 1;
      cursor = 0;
    }
    chips.push(Object.freeze({ label, width, row, xOffset: cursor }));
    cursor += width + DETAIL_CHIP_GAP;
  }
  const rows = row + 1;
  return {
    height:
      lineHeight +
      6 +
      rows * chipHeight +
      Math.max(0, rows - 1) * DETAIL_CHIP_GAP,
    chipHeight,
    chips: Object.freeze(chips),
  };
}

function wrapAtClauseBoundaries(
  text: string,
  fontSize: number,
  maxWidth: number,
): readonly string[] {
  const clauses = text
    .split("；")
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0);
  if (clauses.length <= 1) {
    return wrapTextLines(text, fontSize, maxWidth, 6);
  }
  const lines: string[] = [];
  let current = "";
  for (const clause of clauses) {
    if (estimateTextWidth(clause, fontSize) > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      lines.push(...wrapTextLines(clause, fontSize, maxWidth, 4));
      continue;
    }
    const candidate = current ? `${current}；${clause}` : clause;
    if (estimateTextWidth(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = clause;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildDexDetailStructure(
  detail: DexDetail,
  theme: UiTheme,
  innerWidth: number,
): DexDetailMeasuredStructure | null {
  const entry = detail.entry;
  if (entry.kind === "equipment") return null;
  const typo = theme.typography;
  const captionLh = lineHeightFor(theme, typo.caption);
  const bodyLh = lineHeightFor(theme, typo.body);
  const h3Lh = lineHeightFor(theme, typo.h3);
  const blocks: DexDetailMeasuredBlock[] = [];

  if (entry.starText) {
    blocks.push(
      Object.freeze({
        kind: "star",
        height: Math.max(68, DETAIL_CARD_PADDING_Y * 2 + h3Lh),
        text: `星级：${entry.starText} / ${entry.maxStar}★`,
      }),
    );
  }

  const metricSpecs: DexDetailMetricSpec[] =
    entry.kind === "unit"
      ? [
          { id: "hp", label: "生命", value: String(entry.unit.hp) },
          { id: "attack", label: "攻击", value: String(entry.unit.attack) },
          { id: "defense", label: "防御", value: String(entry.unit.defense) },
          { id: "range", label: "射程", value: `${entry.unit.rangeValue} 格` },
          {
            id: "interval",
            label: "攻速",
            value: unitAttackIntervalText(entry.unit.attackInterval),
          },
          { id: "speed", label: "移速", value: String(entry.unit.moveSpeed) },
          { id: "food", label: "粮耗", value: String(entry.unit.foodSlot) },
          {
            id: "wall",
            label: "攻墙系数",
            value: `${entry.unit.wallDamagePct}%`,
          },
        ]
      : [
          { id: "hp", label: "生命", value: String(entry.general.hp) },
          { id: "attack", label: "攻击", value: String(entry.general.attack) },
          {
            id: "defense",
            label: "防御",
            value: String(entry.general.defense),
          },
          {
            id: "troops",
            label: "兵力",
            value: String(entry.general.formation?.minTotal ?? 0),
          },
        ];
  if (metricSpecs.length > 0) {
    const metricHeight =
      DETAIL_METRIC_PADDING_Y +
      captionLh +
      2 +
      bodyLh +
      DETAIL_METRIC_PADDING_Y;
    const rows = Math.ceil(metricSpecs.length / DETAIL_METRIC_COLUMNS);
    blocks.push(
      Object.freeze({
        kind: "metrics",
        height:
          rows * metricHeight + Math.max(0, rows - 1) * DETAIL_GRID_GAP,
        metricHeight,
        specs: Object.freeze(metricSpecs.map((spec) => Object.freeze(spec))),
      }),
    );
  }

  if (entry.kind === "general" && entry.fragmentDetailText) {
    blocks.push(
      Object.freeze({
        kind: "callout",
        height:
          DETAIL_CARD_PADDING_Y * 2 + captionLh + 4 + bodyLh,
        spec: Object.freeze({
          id: "fragment",
          label: "碎片进度",
          title: entry.fragmentDetailText,
          bodyLines: Object.freeze([]),
          empty: false,
        }),
      }),
    );
  }

  const chipLabels =
    entry.kind === "unit"
      ? [...entry.tagLabels]
      : entry.nameGlyphs.length > 0
        ? entry.nameGlyphs
        : Array.from(entry.name);
  const chipSection = measureDetailChips(chipLabels, theme, innerWidth);
  if (chipSection) {
    blocks.push(
      Object.freeze({
        kind: "tags",
        height: chipSection.height,
        title:
          entry.kind === "unit"
            ? "定位与标签"
            : `姓名配方 · 阵营：${entry.faction}`,
        chipHeight: chipSection.chipHeight,
        chips: chipSection.chips,
      }),
    );
  }

  const featureId: DexDetailCalloutId =
    entry.kind === "unit" ? "trait" : "formation";
  const featureLabel =
    entry.kind === "unit" ? "兵种特性" : "领阵阵法";
  const featureTitle =
    entry.kind === "unit" ? entry.traitName : entry.formationName;
  const featureBody =
    entry.kind === "unit"
      ? entry.traitDescription
      : entry.general.formation?.bonusText ?? "";
  const featureContentWidth = innerWidth - DETAIL_CARD_CONTENT_X * 2 - 12;
  const featureBodyLines = featureBody
    ? entry.kind === "general"
      ? wrapAtClauseBoundaries(featureBody, typo.body, featureContentWidth)
      : wrapTextLines(featureBody, typo.body, featureContentWidth, 6)
    : [];
  blocks.push(
    Object.freeze({
      kind: "callout",
      height:
        DETAIL_CARD_PADDING_Y * 2 +
        captionLh +
        4 +
        h3Lh +
        (featureBodyLines.length > 0
          ? 6 + featureBodyLines.length * bodyLh
          : 0),
      spec: Object.freeze({
        id: featureId,
        label: featureLabel,
        title: featureTitle,
        bodyLines: Object.freeze(featureBodyLines),
        empty: false,
      }),
    }),
  );

  if (entry.kind === "general") {
    const equipmentWidth =
      (innerWidth - DETAIL_GRID_GAP) / 2;
    const equipmentContentWidth =
      equipmentWidth - DETAIL_CARD_CONTENT_X * 2 - 8;
    const equipmentSpec = (
      id: "weapon" | "armor",
      label: string,
      slot: DexEquipmentSlotInfo,
    ): DexDetailCalloutSpec => {
      const bodyLines = slot.isEmpty
        ? []
        : wrapTextLines(
            slot.effectText,
            typo.caption,
            equipmentContentWidth,
            3,
          );
      return Object.freeze({
        id,
        label,
        title: slot.isEmpty ? DEX_ALLOW_EMPTY_LABEL : slot.equipmentName,
        bodyLines: Object.freeze(bodyLines),
        empty: slot.isEmpty,
      });
    };
    const weaponSpec = equipmentSpec(
      "weapon",
      "武器",
      entry.weaponSlot,
    );
    const armorSpec = equipmentSpec(
      "armor",
      "盔甲",
      entry.armorSlot,
    );
    const effectLineCount = Math.max(
      weaponSpec.bodyLines.length,
      armorSpec.bodyLines.length,
    );
    blocks.push(
      Object.freeze({
        kind: "equipment",
        height:
          DETAIL_CARD_PADDING_Y * 2 +
          captionLh +
          4 +
          bodyLh +
          (effectLineCount > 0
            ? 6 + effectLineCount * captionLh
            : 0),
        specs: Object.freeze([weaponSpec, armorSpec]),
      }),
    );
  }

  const totalHeight = blocks.reduce((total, block, index) => {
    return total + block.height + (index > 0 ? DETAIL_SECTION_GAP : 0);
  }, 0);
  return Object.freeze({
    kind: entry.kind,
    blocks: Object.freeze(blocks),
    totalHeight,
  });
}

function materializeDexDetailStructure(
  measured: DexDetailMeasuredStructure,
  theme: UiTheme,
  x: number,
  innerWidth: number,
  contentTop: number,
  statusRect: Rect | null,
): DexDetailStructuredLayout {
  const typo = theme.typography;
  const captionLh = lineHeightFor(theme, typo.caption);
  const bodyLh = lineHeightFor(theme, typo.body);
  const h3Lh = lineHeightFor(theme, typo.h3);
  const metricWidth =
    (innerWidth -
      DETAIL_GRID_GAP * (DETAIL_METRIC_COLUMNS - 1)) /
    DETAIL_METRIC_COLUMNS;
  const equipmentWidth = (innerWidth - DETAIL_GRID_GAP) / 2;
  let starBanner: DexDetailStarBannerLayout | null = null;
  const metrics: DexDetailMetricLayout[] = [];
  let tagSection: DexDetailTagSectionLayout | null = null;
  const callouts: DexDetailCalloutLayout[] = [];
  let cursor = contentTop;

  for (const block of measured.blocks) {
    if (block.kind === "star") {
      starBanner = Object.freeze({
        rect: Object.freeze({
          x,
          y: cursor,
          width: innerWidth,
          height: block.height,
        }),
        text: block.text,
      });
    } else if (block.kind === "metrics") {
      block.specs.forEach((spec, index) => {
        const column = index % DETAIL_METRIC_COLUMNS;
        const row = Math.floor(index / DETAIL_METRIC_COLUMNS);
        metrics.push(
          Object.freeze({
            ...spec,
            rect: Object.freeze({
              x: x + column * (metricWidth + DETAIL_GRID_GAP),
              y: cursor + row * (block.metricHeight + DETAIL_GRID_GAP),
              width: metricWidth,
              height: block.metricHeight,
            }),
          }),
        );
      });
    } else if (block.kind === "tags") {
      tagSection = Object.freeze({
        title: block.title,
        titleX: x,
        titleY: cursor,
        chips: Object.freeze(
          block.chips.map((chip) =>
            Object.freeze({
              label: chip.label,
              rect: Object.freeze({
                x: x + chip.xOffset,
                y:
                  cursor +
                  captionLh +
                  6 +
                  chip.row * (block.chipHeight + DETAIL_CHIP_GAP),
                width: chip.width,
                height: block.chipHeight,
              }),
            }),
          ),
        ),
      });
    } else if (block.kind === "callout") {
      const feature =
        block.spec.id === "trait" || block.spec.id === "formation";
      const labelY = cursor + DETAIL_CARD_PADDING_Y;
      const titleY = labelY + captionLh + 4;
      const titleHeight = feature ? h3Lh : bodyLh;
      callouts.push(
        Object.freeze({
          ...block.spec,
          rect: Object.freeze({
            x,
            y: cursor,
            width: innerWidth,
            height: block.height,
          }),
          bodyTop:
            titleY +
            titleHeight +
            (block.spec.bodyLines.length > 0 ? 6 : 0),
        }),
      );
    } else {
      block.specs.forEach((spec, index) => {
        const cardX = x + index * (equipmentWidth + DETAIL_GRID_GAP);
        const labelY = cursor + DETAIL_CARD_PADDING_Y;
        const titleY = labelY + captionLh + 4;
        callouts.push(
          Object.freeze({
            ...spec,
            rect: Object.freeze({
              x: cardX,
              y: cursor,
              width: equipmentWidth,
              height: block.height,
            }),
            bodyTop:
              titleY +
              bodyLh +
              (spec.bodyLines.length > 0 ? 6 : 0),
          }),
        );
      });
    }
    cursor += block.height + DETAIL_SECTION_GAP;
  }

  return Object.freeze({
    kind: measured.kind,
    starBanner,
    metrics: Object.freeze(metrics),
    tagSection,
    callouts: Object.freeze(callouts),
    statusRect,
  });
}

export function computeDexDetailLayout(
  theme: UiTheme,
  detail: DexDetail,
  optionsInput: number | DexDetailLayoutOptions = {},
): DexDetailLayout {
  const options: DexDetailLayoutOptions =
    typeof optionsInput === "number"
      ? { logicalHeight: optionsInput }
      : optionsInput;
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const typo = theme.typography;
  const paddingX = DETAIL_PADDING_X;
  const innerWidth = LOGICAL_WIDTH - paddingX * 2;
  const titleFontSize = typo.h2;
  const titleLh = lineHeightFor(theme, titleFontSize);
  const captionFontSize = typo.caption;
  const captionLh = lineHeightFor(theme, captionFontSize);
  const bodySize = typo.body;
  const bodyLh = lineHeightFor(theme, bodySize);

  const stateLabelText = detail.entry.badgeText;
  const pillPreviewWidth =
    estimateTextWidth(stateLabelText, captionFontSize) + 24;
  const pillHeight = Math.max(36, captionLh);
  const titlePreviewWidth = estimateTextWidth(detail.title, titleFontSize);
  const titleMaxWidth = LOGICAL_WIDTH - paddingX * 2 - DETAIL_CLOSE_HIT - 12;
  const titleTruncated = truncateText(
    detail.title,
    titleFontSize,
    Math.min(
      titleMaxWidth,
      titlePreviewWidth + 12 + pillPreviewWidth <= titleMaxWidth
        ? titlePreviewWidth
        : titleMaxWidth,
    ),
  );
  const titleWidth = estimateTextWidth(titleTruncated, titleFontSize);
  const pillOnSameRow = titleWidth + 12 + pillPreviewWidth <= titleMaxWidth;
  const headerPadTop = 16;
  const headerHeight = pillOnSameRow
    ? Math.max(88, headerPadTop + titleLh + 12)
    : Math.max(88, headerPadTop + titleLh + 4 + pillHeight + 12);

  const measuredStructure = buildDexDetailStructure(detail, theme, innerWidth);
  const infoLines: string[] = [];
  if (measuredStructure === null) {
    for (const line of detail.lines) {
      infoLines.push(...wrapTextLines(line, bodySize, innerWidth, 6));
    }
  }
  const statusFontSize = measuredStructure ? captionFontSize : bodySize;
  const statusLineHeight = measuredStructure ? captionLh : bodyLh;
  const statusLines = detail.statusNote
    ? wrapTextLines(
        detail.statusNote,
        statusFontSize,
        measuredStructure ? innerWidth - 24 : innerWidth,
        4,
      )
    : [];
  const statusBoxHeight =
    measuredStructure && statusLines.length > 0
      ? 10 + statusLines.length * statusLineHeight + 10
      : 0;
  const upgrade = detail.upgrade;
  const upgradeState =
    upgrade &&
    options.starUpgrade &&
    options.starUpgrade.kind === upgrade.kind &&
    options.starUpgrade.id === detail.entry.id
      ? options.starUpgrade
      : null;
  const upgradeTitleSize = typo.h3;
  const upgradeTitleLh = lineHeightFor(theme, upgradeTitleSize);
  const upgradeInnerWidth = Math.max(80, innerWidth - 28);
  const upgradeCurrencyLabel = upgrade?.currencyLabel ?? "兵符";
  const upgradeRawLines: string[] = [];
  if (upgrade) {
    upgradeRawLines.push(
      `当前加成：生命 +${upgrade.currentHpPct}% · 攻击 +${upgrade.currentAttackPct}%`,
    );
    if (upgrade.status === "max_star") {
      upgradeRawLines.push(`下一星加成：${DEX_STAR_UPGRADE_MAX_TEXT}`);
      upgradeRawLines.push(
        `当前余额：${upgrade.balance} ${upgradeCurrencyLabel} · ${DEX_STAR_UPGRADE_MAX_TEXT}`,
      );
    } else if (
      upgrade.status === "ready" ||
      isInsufficientStarStatus(upgrade.status)
    ) {
      upgradeRawLines.push(
        `下一星加成：生命 +${upgrade.nextHpPct ?? 0}% · 攻击 +${upgrade.nextAttackPct ?? 0}%`,
      );
      upgradeRawLines.push(
        `升星消耗：${upgrade.upgradeCost ?? 0} ${upgradeCurrencyLabel} · 当前余额 ${upgrade.balance}`,
      );
    } else {
      upgradeRawLines.push(
        `下一星加成：${DEX_STAR_UPGRADE_CONFIG_TEXT}`,
      );
      upgradeRawLines.push(
        `当前余额：${upgrade.balance} ${upgradeCurrencyLabel} · ${DEX_STAR_UPGRADE_CONFIG_TEXT}`,
      );
    }
  }
  const upgradeLines: string[] = [];
  for (const line of upgradeRawLines) {
    upgradeLines.push(...wrapTextLines(line, bodySize, upgradeInnerWidth, 4));
  }
  const upgradeActionAvailable =
    upgrade !== null &&
    (upgrade.status === "ready" || isInsufficientStarStatus(upgrade.status));
  const upgradeActionVisible =
    upgradeActionAvailable && upgradeState?.mode !== "insufficient";
  const upgradeMessageLines: string[] = [];
  if (upgrade && upgradeState && upgradeState.message.trim().length > 0) {
    upgradeMessageLines.push(
      ...wrapTextLines(upgradeState.message, bodySize, upgradeInnerWidth, 4),
    );
  }
  const upgradeConfirming =
    upgradeActionVisible && upgradeState?.mode === "confirm";
  const upgradeBlockPadTop = 12;
  const upgradeBlockPadBottom = 12;
  const upgradeHeadingGap = 6;
  const upgradeMessageSlotLines = upgradeMessageLines.length;
  const upgradeMessageGap = upgradeMessageSlotLines > 0 ? 6 : 0;
  const upgradeButtonGap = upgradeActionVisible ? 10 : 0;
  const upgradeBlockHeight = upgrade
    ? upgradeBlockPadTop +
      upgradeTitleLh +
      upgradeHeadingGap +
      upgradeLines.length * bodyLh +
      upgradeMessageGap +
      upgradeMessageSlotLines * bodyLh +
      upgradeButtonGap +
      (upgradeActionVisible ? DETAIL_BUTTON_HEIGHT : 0) +
      upgradeBlockPadBottom
    : 0;
  const contentPadTop = 8;
  const upgradeGap = upgrade ? 12 : 0;
  const contentGap = statusLines.length > 0 ? 12 : 0;
  const contentPadBottom = 16;
  const bodyFlowHeight = measuredStructure
    ? measuredStructure.totalHeight
    : infoLines.length * bodyLh;
  const statusFlowHeight = measuredStructure
    ? statusBoxHeight
    : statusLines.length * statusLineHeight;
  const contentHeight =
    contentPadTop +
    bodyFlowHeight +
    upgradeGap +
    upgradeBlockHeight +
    contentGap +
    statusFlowHeight +
    contentPadBottom;
  const footerHeight = 12 + DETAIL_BUTTON_HEIGHT + safeBottom + 16;
  const maxHeight = Math.max(
    0,
    Math.min(
      logicalHeight - safeTop - 16,
      Math.floor(logicalHeight * DETAIL_MAX_HEIGHT_RATIO),
    ),
  );
  const naturalHeight = headerHeight + contentHeight + footerHeight;
  const panelHeight = Math.min(naturalHeight, maxHeight);
  const panelTop = logicalHeight - panelHeight;
  const panelRect: Rect = Object.freeze({
    x: 0,
    y: panelTop,
    width: LOGICAL_WIDTH,
    height: panelHeight,
  });
  const headerRect: Rect = Object.freeze({
    x: 0,
    y: panelTop,
    width: LOGICAL_WIDTH,
    height: headerHeight,
  });
  const footerRect: Rect = Object.freeze({
    x: 0,
    y: panelTop + panelHeight - footerHeight,
    width: LOGICAL_WIDTH,
    height: footerHeight,
  });
  const viewportRect: Rect = Object.freeze({
    x: 0,
    y: panelTop + headerHeight,
    width: LOGICAL_WIDTH,
    height: Math.max(0, panelHeight - headerHeight - footerHeight),
  });
  const maxScroll = Math.max(0, contentHeight - viewportRect.height);
  const rawOffset = options.scrollOffset ?? 0;
  const scrollOffset = clamp(
    Number.isFinite(rawOffset) ? rawOffset : 0,
    0,
    maxScroll,
  );
  const contentAbsTop = viewportRect.y - scrollOffset;
  const infoTop = contentAbsTop + contentPadTop;
  const upgradeTop = infoTop + bodyFlowHeight + upgradeGap;
  const upgradeBlockRect: Rect | null = upgrade
    ? Object.freeze({
        x: paddingX,
        y: upgradeTop,
        width: innerWidth,
        height: upgradeBlockHeight,
      })
    : null;
  const upgradeHeadingTop = upgrade ? upgradeTop + upgradeBlockPadTop : 0;
  const upgradeLineTop = upgrade
    ? upgradeHeadingTop + upgradeTitleLh + upgradeHeadingGap
    : 0;
  const upgradeMessageTop =
    upgradeLineTop + upgradeLines.length * bodyLh + upgradeMessageGap;
  const upgradeButtonTop =
    upgradeMessageTop +
    upgradeMessageSlotLines * bodyLh +
    upgradeButtonGap;
  let upgradeButtonRect: Rect | null = null;
  let upgradeConfirmRect: Rect | null = null;
  let upgradeCancelRect: Rect | null = null;
  let upgradeButtonLabel: string | null = null;
  let upgradeConfirmLabel: string | null = null;
  const upgradeCostForLabel =
    upgradeState?.cost ?? upgrade?.upgradeCost ?? 0;
  if (upgrade && upgradeBlockRect && upgradeActionVisible) {
    const buttonX = upgradeBlockRect.x + 14;
    const buttonAreaWidth = upgradeBlockRect.width - 28;
    if (upgradeConfirming) {
      const cancelWidth = Math.min(180, Math.max(140, Math.round(buttonAreaWidth * 0.28)));
      const gap = 10;
      upgradeConfirmRect = Object.freeze({
        x: buttonX,
        y: upgradeButtonTop,
        width: buttonAreaWidth - cancelWidth - gap,
        height: DETAIL_BUTTON_HEIGHT,
      });
      upgradeCancelRect = Object.freeze({
        x: buttonX + buttonAreaWidth - cancelWidth,
        y: upgradeButtonTop,
        width: cancelWidth,
        height: DETAIL_BUTTON_HEIGHT,
      });
      upgradeConfirmLabel = `确认升星 · 消耗 ${upgradeCostForLabel} ${upgradeCurrencyLabel}`;
    } else {
      upgradeButtonRect = Object.freeze({
        x: buttonX,
        y: upgradeButtonTop,
        width: buttonAreaWidth,
        height: DETAIL_BUTTON_HEIGHT,
      });
      upgradeButtonLabel = `升星 · 消耗 ${upgradeCostForLabel} ${upgradeCurrencyLabel}`;
    }
  }
  const statusFlowTop =
    upgrade || measuredStructure
      ? upgradeTop + upgradeBlockHeight + contentGap
      : infoTop + infoLines.length * bodyLh + contentGap;
  const statusRect: Rect | null =
    measuredStructure && statusLines.length > 0
      ? Object.freeze({
          x: paddingX,
          y: statusFlowTop,
          width: innerWidth,
          height: statusBoxHeight,
        })
      : null;
  const statusTop = statusRect ? statusRect.y + 10 : statusFlowTop;
  const structured = measuredStructure
    ? materializeDexDetailStructure(
        measuredStructure,
        theme,
        paddingX,
        innerWidth,
        infoTop,
        statusRect,
      )
    : null;

  const closeHitRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - 12 - DETAIL_CLOSE_HIT,
    y: panelTop,
    width: DETAIL_CLOSE_HIT,
    height: DETAIL_CLOSE_HIT,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: closeHitRect.x + (DETAIL_CLOSE_HIT - DETAIL_CLOSE_VISUAL) / 2,
    y: panelTop + (DETAIL_CLOSE_HIT - DETAIL_CLOSE_VISUAL) / 2,
    width: DETAIL_CLOSE_VISUAL,
    height: DETAIL_CLOSE_VISUAL,
  });
  const pillWidth = pillPreviewWidth;
  const titleX = paddingX;
  const titleY = panelTop + headerPadTop;
  const stateLabelRect: Rect = Object.freeze({
    x: Math.min(
      closeHitRect.x - 8 - pillWidth,
      Math.max(paddingX, titleX + titleWidth + 12),
    ),
    y: pillOnSameRow
      ? panelTop + headerPadTop + Math.max(0, (titleLh - pillHeight) / 2)
      : panelTop + headerPadTop + titleLh + 4,
    width: pillWidth,
    height: pillHeight,
  });

  const buttonY = footerRect.y + 12;
  const closeButtonRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - paddingX - DETAIL_CLOSE_WIDTH,
    y: buttonY,
    width: DETAIL_CLOSE_WIDTH,
    height: DETAIL_BUTTON_HEIGHT,
  });
  const action = actionForDetail(detail);
  const primaryButtonRect =
    action.primaryAction !== null
      ? Object.freeze({
          x: paddingX,
          y: buttonY,
          width:
            LOGICAL_WIDTH -
            paddingX * 2 -
            DETAIL_CLOSE_WIDTH -
            12,
          height: DETAIL_BUTTON_HEIGHT,
        })
      : null;

  return Object.freeze({
    detail,
    structured,
    stateId: stateIdFor(detail.state),
    panelRect,
    cardRect: panelRect,
    headerRect,
    footerRect,
    viewportRect,
    titleX,
    titleY,
    titleFontSize,
    stateLabelRect,
    stateLabelText,
    closeHitRect,
    closeVisualRect,
    infoTop,
    infoLineHeight: bodyLh,
    infoFontSize: bodySize,
    infoLines: Object.freeze(infoLines),
    upgrade,
    upgradeBlockRect,
    upgradeHeadingTop,
    upgradeLines: Object.freeze(upgradeLines),
    upgradeLineTop,
    upgradeMessageLines: Object.freeze(upgradeMessageLines),
    upgradeMessageTop,
    upgradeMessageMode: upgradeState?.mode ?? null,
    upgradeButtonRect,
    upgradeButtonLabel,
    upgradeConfirmRect,
    upgradeConfirmLabel,
    upgradeCancelRect,
    statusTop,
    statusLines: Object.freeze(statusLines),
    statusRect,
    statusFontSize,
    statusLineHeight,
    contentHeight,
    maxScroll,
    scrollOffset,
    primaryAction: action.primaryAction,
    primaryLabel: action.primaryLabel,
    primaryButtonRect,
    unlockButtonRect:
      action.primaryAction === "unlock" ? primaryButtonRect : null,
    goLoadoutButtonRect:
      action.primaryAction === "go-loadout" ? primaryButtonRect : null,
    closeButtonRect,
    logicalHeight,
  });
}

function drawCloseVisual(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  visualRect: Rect,
): void {
  const skinned = drawUiNineSlice(
    context,
    "button_icon_frame",
    "normal",
    visualRect,
  );
  if (!skinned) {
    fillRoundedRect(
      context,
      visualRect.x,
      visualRect.y,
      visualRect.width,
      visualRect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      visualRect.x,
      visualRect.y,
      visualRect.width,
      visualRect.height,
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
      visualRect.x + visualRect.width / 2,
      visualRect.y + visualRect.height / 2,
      Math.min(38, visualRect.width - 8),
    )
  ) {
    drawText(
      context,
      "✕",
      visualRect.x + visualRect.width / 2,
      visualRect.y + visualRect.height / 2,
      {
        size: theme.typography.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawDexUpgradeBlock(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexDetailLayout,
): void {
  const block = layout.upgradeBlockRect;
  const upgrade = layout.upgrade;
  if (block === null || upgrade === null) return;
  fillRoundedRect(
    context,
    block.x,
    block.y,
    block.width,
    block.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    block.x,
    block.y,
    block.width,
    block.height,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  const contentX = block.x + 14;
  drawText(context, DEX_STAR_UPGRADE_TITLE, contentX, layout.upgradeHeadingTop, {
    size: theme.typography.h3,
    color: token(theme, "decor/gold"),
    weight: "bold",
    align: "left",
    baseline: "top",
  });
  layout.upgradeLines.forEach((line, index) => {
    drawText(
      context,
      line,
      contentX,
      layout.upgradeLineTop + index * layout.infoLineHeight,
      {
        size: layout.infoFontSize,
        color:
          index <= 1
            ? token(theme, "text/primary")
            : token(theme, "text/secondary"),
        weight: index <= 1 ? "bold" : "normal",
        align: "left",
        baseline: "top",
      },
    );
  });
  const messageColor =
    layout.upgradeMessageMode === "success"
      ? token(theme, "sem/success")
      : layout.upgradeMessageMode === "confirm"
        ? token(theme, "action/primary")
        : layout.upgradeMessageMode === "failure" ||
            layout.upgradeMessageMode === "insufficient"
          ? token(theme, "sem/danger")
          : token(theme, "text/secondary");
  layout.upgradeMessageLines.forEach((line, index) => {
    drawText(
      context,
      line,
      contentX,
      layout.upgradeMessageTop + index * layout.infoLineHeight,
      {
        size: layout.infoFontSize,
        color: messageColor,
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
  });
  if (layout.upgradeButtonRect && layout.upgradeButtonLabel) {
    drawButton(context, theme, {
      id: "dex-star-upgrade",
      rect: layout.upgradeButtonRect,
      label: layout.upgradeButtonLabel,
      variant: "primary",
    });
  }
  if (layout.upgradeConfirmRect && layout.upgradeConfirmLabel) {
    drawButton(context, theme, {
      id: "dex-star-upgrade-confirm",
      rect: layout.upgradeConfirmRect,
      label: layout.upgradeConfirmLabel,
      variant: "primary",
    });
  }
  if (layout.upgradeCancelRect) {
    drawButton(context, theme, {
      id: "dex-star-upgrade-cancel",
      rect: layout.upgradeCancelRect,
      label: DEX_STAR_UPGRADE_CANCEL_LABEL,
      variant: "secondary",
    });
  }
}

function drawDexStructuredDetail(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  structured: DexDetailStructuredLayout,
): void {
  const typo = theme.typography;
  const captionLh = lineHeightFor(theme, typo.caption);
  const bodyLh = lineHeightFor(theme, typo.body);
  const h3Lh = lineHeightFor(theme, typo.h3);
  const banner = structured.starBanner;
  if (banner) {
    fillRoundedRect(
      context,
      banner.rect.x,
      banner.rect.y,
      banner.rect.width,
      banner.rect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      banner.rect.x,
      banner.rect.y,
      banner.rect.width,
      banner.rect.height,
      theme.radius.panel,
      token(theme, "decor/gold"),
      theme.stroke.l2,
    );
    fillRoundedRect(
      context,
      banner.rect.x + 12,
      banner.rect.y + 12,
      5,
      banner.rect.height - 24,
      2.5,
      token(theme, "decor/gold"),
    );
    drawText(
      context,
      banner.text,
      banner.rect.x + 28,
      banner.rect.y + banner.rect.height / 2,
      {
        size: typo.h3,
        color: token(theme, "decor/gold"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
  }

  for (const metric of structured.metrics) {
    fillRoundedRect(
      context,
      metric.rect.x,
      metric.rect.y,
      metric.rect.width,
      metric.rect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      metric.rect.x,
      metric.rect.y,
      metric.rect.width,
      metric.rect.height,
      theme.radius.panel,
      token(theme, "line/list"),
      theme.stroke.l1,
    );
    drawText(
      context,
      metric.label,
      metric.rect.x + 12,
      metric.rect.y + DETAIL_METRIC_PADDING_Y,
      {
        size: typo.caption,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
    drawText(
      context,
      truncateText(metric.value, typo.body, metric.rect.width - 24),
      metric.rect.x + 12,
      metric.rect.y + DETAIL_METRIC_PADDING_Y + captionLh + 2,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
  }

  const tags = structured.tagSection;
  if (tags) {
    drawText(context, tags.title, tags.titleX, tags.titleY, {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    });
    for (const chip of tags.chips) {
      fillRoundedRect(
        context,
        chip.rect.x,
        chip.rect.y,
        chip.rect.width,
        chip.rect.height,
        theme.radius.pill,
        token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        chip.rect.x,
        chip.rect.y,
        chip.rect.width,
        chip.rect.height,
        theme.radius.pill,
        token(theme, "line/strong"),
        theme.stroke.l1,
      );
      drawText(
        context,
        chip.label,
        chip.rect.x + chip.rect.width / 2,
        chip.rect.y + chip.rect.height / 2,
        {
          size: typo.caption,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );
    }
  }

  for (const callout of structured.callouts) {
    const feature =
      callout.id === "trait" || callout.id === "formation";
    const labelY = callout.rect.y + DETAIL_CARD_PADDING_Y;
    const titleY = labelY + captionLh + 4;
    const titleSize = feature ? typo.h3 : typo.body;
    const bodySize = feature ? typo.body : typo.caption;
    fillRoundedRect(
      context,
      callout.rect.x,
      callout.rect.y,
      callout.rect.width,
      callout.rect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      callout.rect.x,
      callout.rect.y,
      callout.rect.width,
      callout.rect.height,
      theme.radius.panel,
      feature ? token(theme, "decor/gold") : token(theme, "line/list"),
      feature ? theme.stroke.l2 : theme.stroke.l1,
    );
    if (feature) {
      fillRoundedRect(
        context,
        callout.rect.x + 8,
        callout.rect.y + 12,
        5,
        callout.rect.height - 24,
        2.5,
        token(theme, "decor/gold"),
      );
    }
    drawText(
      context,
      callout.label,
      callout.rect.x + DETAIL_CARD_CONTENT_X,
      labelY,
      {
        size: typo.caption,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
    drawText(
      context,
      callout.title,
      callout.rect.x + DETAIL_CARD_CONTENT_X,
      titleY,
      {
        size: titleSize,
        color: callout.empty
          ? token(theme, "text/secondary")
          : token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
    callout.bodyLines.forEach((line, index) => {
      drawText(
        context,
        line,
        callout.rect.x + DETAIL_CARD_CONTENT_X,
        callout.bodyTop + index * (feature ? bodyLh : captionLh),
        {
          size: bodySize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "top",
        },
      );
    });
  }
}

function drawDexStructuredStatus(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexDetailLayout,
): void {
  const rect = layout.statusRect;
  if (!rect) return;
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
    token(theme, "line/list"),
    theme.stroke.l1,
  );
  layout.statusLines.forEach((line, index) => {
    drawText(
      context,
      line,
      rect.x + 12,
      layout.statusTop + index * layout.statusLineHeight,
      {
        size: layout.statusFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });
}

function drawDetailPanel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexDetailLayout,
): void {
  const typo = theme.typography;
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const panel = layout.panelRect;
  const radius = theme.radius.overlay;
  const detailSkinned = drawUiNineSlice(
    context,
    "comp_detail_card",
    layout.detail.entry.kind === "equipment" ? "equip" : "unit",
    panel,
    { inset: { left: 24, top: 24, right: 24, bottom: 24 } },
  );
  if (!detailSkinned) {
    fillRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      radius,
      token(theme, "bg/selected"),
    );
    if (panel.height > radius) {
      context.save();
      context.fillStyle = token(theme, "bg/selected");
      context.fillRect(
        panel.x,
        panel.y + panel.height - radius,
        panel.width,
        radius,
      );
      context.restore();
    }
    strokeRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      radius,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }

  drawText(context, layout.detail.title, layout.titleX, layout.titleY, {
    size: layout.titleFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "top",
    family: "serif",
  });
  const pill = layout.stateLabelRect;
  const owned = layout.detail.state === "owned";
  const unlockable = layout.detail.state === "unlockable";
  const pillSkinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    owned ? "chip_green_ready" : unlockable ? "chip_gold_new" : "chip_default",
    pill,
    { slice: [16, 12, 16, 12] },
  );
  if (!pillSkinned) {
    fillRoundedRect(
      context,
      pill.x,
      pill.y,
      pill.width,
      pill.height,
      theme.radius.pill,
      owned
        ? token(theme, "sem/success")
        : unlockable
          ? token(theme, "bg/raised")
          : token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      pill.x,
      pill.y,
      pill.width,
      pill.height,
      theme.radius.pill,
      owned
        ? token(theme, "sem/success")
        : unlockable
          ? token(theme, "action/primary")
          : token(theme, "line/strong"),
      theme.stroke.l1,
    );
  }
  drawText(
    context,
    layout.stateLabelText,
    pill.x + pill.width / 2,
    pill.y + pill.height / 2,
    {
      size: typo.caption,
      color: pillSkinned
        ? owned || unlockable
          ? "#1E1629"
          : "#F1ECFA"
        : owned
          ? token(theme, "text/on-primary")
          : unlockable
            ? token(theme, "text/primary")
            : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawCloseVisual(context, theme, layout.closeVisualRect);

  const viewport = layout.viewportRect;
  const rectFn = context.rect;
  const clipFn = context.clip;
  const canClip =
    typeof rectFn === "function" && typeof clipFn === "function";
  context.save();
  if (canClip) {
    context.beginPath();
    rectFn.call(
      context,
      viewport.x,
      viewport.y,
      viewport.width,
      viewport.height,
    );
    clipFn.call(context);
  }
  if (layout.structured) {
    drawDexStructuredDetail(context, theme, layout.structured);
  } else {
    layout.infoLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.titleX,
        layout.infoTop + index * layout.infoLineHeight,
        {
          size: layout.infoFontSize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "top",
        },
      );
    });
  }
  drawDexUpgradeBlock(context, theme, layout);
  if (layout.statusRect) {
    drawDexStructuredStatus(context, theme, layout);
  } else {
    layout.statusLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.titleX,
        layout.statusTop + index * layout.statusLineHeight,
        {
          size: layout.statusFontSize,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        },
      );
    });
  }
  context.restore();

  if (!canClip) {
    context.save();
    context.fillStyle = token(theme, "bg/selected");
    context.fillRect(
      layout.headerRect.x,
      layout.headerRect.y,
      layout.headerRect.width,
      layout.headerRect.height,
    );
    context.fillRect(
      layout.footerRect.x,
      layout.footerRect.y,
      layout.footerRect.width,
      layout.footerRect.height,
    );
    context.restore();
  }

  if (layout.primaryButtonRect && layout.primaryAction && layout.primaryLabel) {
    drawButton(context, theme, {
      id:
        layout.primaryAction === "unlock"
          ? "dex-detail-unlock"
          : "dex-detail-go-loadout",
      rect: layout.primaryButtonRect,
      label: layout.primaryLabel,
      variant: "primary",
    });
  }
  drawButton(context, theme, {
    id: "dex-detail-close",
    rect: layout.closeButtonRect,
    label: DEX_DETAIL_CLOSE_LABEL,
    variant: "secondary",
  });
}

export type DexDetailHit =
  | { readonly kind: "close" }
  | { readonly kind: "dismiss" }
  | { readonly kind: "unlock" }
  | { readonly kind: "go-loadout" }
  | { readonly kind: "upgrade" }
  | { readonly kind: "upgrade-confirm" }
  | { readonly kind: "upgrade-cancel" }
  | { readonly kind: "panel" };

export function hitTestDexDetail(
  layout: DexDetailLayout,
  x: number,
  y: number,
): DexDetailHit {
  if (
    inside(layout.closeHitRect, x, y) ||
    inside(layout.closeButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "close" });
  }
  if (!inside(layout.panelRect, x, y)) {
    return Object.freeze({ kind: "dismiss" });
  }
  if (
    layout.primaryAction === "unlock" &&
    layout.unlockButtonRect &&
    inside(layout.unlockButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "unlock" });
  }
  if (
    layout.primaryAction === "go-loadout" &&
    layout.goLoadoutButtonRect &&
    inside(layout.goLoadoutButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "go-loadout" });
  }
  if (
    layout.upgradeButtonRect &&
    inside(layout.upgradeButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "upgrade" });
  }
  if (
    layout.upgradeConfirmRect &&
    inside(layout.upgradeConfirmRect, x, y)
  ) {
    return Object.freeze({ kind: "upgrade-confirm" });
  }
  if (
    layout.upgradeCancelRect &&
    inside(layout.upgradeCancelRect, x, y)
  ) {
    return Object.freeze({ kind: "upgrade-cancel" });
  }
  return Object.freeze({ kind: "panel" });
}

export type DexModal =
  | { readonly type: "detail"; readonly kind: DexEntryKind; readonly id: string }
  | null;

export type DexBackSource = "title" | "system" | "empty" | "error";
export type DexNavTarget = "lineup" | "battle" | "dex";

export interface DexNotice {
  readonly tone: ToastTone;
  readonly message: string;
}

export interface DexUnlockFeedback {
  readonly tone: ToastTone;
  readonly message: string;
  readonly canGoLoadout: boolean;
  readonly expiresAt: number;
}

export interface DexPageState {
  readonly pageId: string;
  readonly screenId: "SCR-03";
  readonly stateIds: readonly string[];
  readonly primaryStateId: string;
  readonly stateId: string;
  readonly modalStateId: string | null;
  readonly tab: DexTab;
  readonly view: DexView;
  readonly modal: DexModal;
  readonly starUpgrade: DexStarUpgradeState | null;
  readonly lastNotice: DexNotice | null;
  readonly feedback: DexUnlockFeedback | null;
  readonly hintText: string;
  readonly hintClickable: boolean;
  readonly highlight: { readonly kind: DexEntryKind; readonly id: string } | null;
  readonly unlockCount: number;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly detailScrollOffset: number;
  readonly configError: string | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface DexPageOptions {
  readonly tables: DexTableRows;
  readonly saveStore: SaveStore;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly initialTab?: DexTab;
  readonly now?: () => number;
  readonly onUnlocked?: (
    unlocked: DexUnlockedLists,
    state: DexPageState,
  ) => void;
  readonly onNavigate?: (target: DexNavTarget) => void;
  readonly onBackRequested?: (source: DexBackSource, state: DexPageState) => void;
  readonly onNotice?: (notice: DexNotice) => void;
}

export interface DexPage extends Page {
  getState(): DexPageState;
  hasModalOpen(): boolean;
  closeModal(): boolean;
  getCatalog(): DexCatalog | null;
}

function defaultSaveLike(): DexSaveLike {
  return {
    fragments: {},
    unlocked: {
      generals: ["gen_guanyu"],
      weapons: [],
      armors: [],
    },
  };
}

interface GridDragState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startOffset: number;
  moved: boolean;
}

interface DetailDragState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startOffset: number;
  moved: boolean;
}

export function createDexPage(options: DexPageOptions): DexPage {
  let catalog: DexCatalog | null = null;
  let configError: string | null = null;
  try {
    catalog = createDexCatalog(options.tables);
  } catch (error) {
    configError = error instanceof Error ? error.message : String(error);
  }
  const theme = options.theme ?? createTheme(options.preferences);
  const now = options.now ?? Date.now;
  let currentSave: DexSaveLike = defaultSaveLike();
  let saveReady = false;
  const resolveSave = (): DexSaveLike => {
    if (saveReady) return currentSave;
    const storeState = options.saveStore.getState();
    if (storeState) {
      currentSave = storeState.save;
      saveReady = true;
      return currentSave;
    }
    const loaded = options.saveStore.load();
    if (loaded.ok) {
      currentSave = loaded.value.save;
      saveReady = true;
      return currentSave;
    }
    return currentSave;
  };
  resolveSave();

  let tab: DexTab = DEX_TABS.some((item) => item.id === options.initialTab)
    ? (options.initialTab as DexTab)
    : DEX_DEFAULT_TAB;
  let modal: DexModal = null;
  let lastNotice: DexNotice | null = null;
  let feedback: DexUnlockFeedback | null = null;
  let highlight: { kind: DexEntryKind; id: string; until: number } | null = null;
  let unlockCount = 0;
  let entered = false;
  let statusFilter: DexStatusFilter = "all";
  let slotFilter: DexSlotFilter = "all";
  let sortMode: DexSortMode = "default";
  let scrollOffset = 0;
  let detailScrollOffset = 0;
  let gridDrag: GridDragState | null = null;
  let detailDrag: DetailDragState | null = null;
  let starUpgradeState: DexStarUpgradeState | null = null;
  let suppressNextTap = false;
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

  const notify = (tone: ToastTone, message: string): void => {
    lastNotice = Object.freeze({ tone, message });
    options.onNotice?.(lastNotice);
  };

  const clearExpiredFeedback = (): void => {
    const current = now();
    if (feedback && current >= feedback.expiresAt) {
      feedback = null;
    }
    if (highlight && current >= highlight.until) {
      highlight = null;
    }
  };

  const clearFeedback = (): void => {
    feedback = null;
    highlight = null;
  };

  const setFeedback = (
    tone: ToastTone,
    message: string,
    canGoLoadout: boolean,
  ): void => {
    feedback = Object.freeze({
      tone,
      message,
      canGoLoadout,
      expiresAt: now() + DEX_FEEDBACK_MS,
    });
  };

  const currentView = (): DexView => {
    if (!catalog) return createEmptyDexView(tab, DEX_ERROR_TEXT);
    return buildDexView(catalog, currentSave, tab, {
      statusFilter,
      slotFilter,
      sortMode,
    });
  };

  const currentHint = (
    view: DexView,
  ): { readonly text: string; readonly clickable: boolean } => {
    clearExpiredFeedback();
    if (feedback) {
      return { text: feedback.message, clickable: feedback.canGoLoadout };
    }
    return { text: view.hintText, clickable: false };
  };

  const currentHighlight = (): {
    readonly kind: DexEntryKind;
    readonly id: string;
  } | null => {
    clearExpiredFeedback();
    if (!highlight) return null;
    if (theme.preferences.reducedMotion) return null;
    return { kind: highlight.kind, id: highlight.id };
  };

  const computeLayout = (): DexLayout => {
    const view = currentView();
    const hint = currentHint(view);
    return computeDexLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      view,
      configError,
      highlighted: currentHighlight(),
      scrollOffset,
      hintTextOverride: hint.text,
      hintClickable: hint.clickable,
    });
  };

  const computeDetailLayoutFor = (
    detail: DexDetail,
    upgradeState: DexStarUpgradeState | null = starUpgradeState,
  ): DexDetailLayout =>
    computeDexDetailLayout(theme, detail, {
      logicalHeight: safeArea.logicalHeight,
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      scrollOffset: detailScrollOffset,
      starUpgrade: upgradeState,
    });

  const buildState = (): DexPageState => {
    clearExpiredFeedback();
    const view = currentView();
    const hint = currentHint(view);
    const layout = computeLayout();
    let modalStateId: string | null = null;
    if (modal?.type === "detail" && catalog) {
      const detail = getDexDetail(
        catalog,
        currentSave,
        modal.kind,
        modal.id,
      );
      modalStateId = detail ? stateIdFor(detail.state) : null;
    }
    const stateIds = [...view.stateIds];
    if (feedback?.tone === "success") stateIds.push("SCR03-D09");
    if (feedback?.tone === "failure") stateIds.push("SCR03-D10");
    if (configError !== null) stateIds.push("SCR03-D11");
    return Object.freeze({
      pageId: DEX_PAGE_ID,
      screenId: DEX_SCREEN_ID,
      stateIds: Object.freeze(stateIds),
      primaryStateId: view.primaryStateId,
      stateId: view.primaryStateId,
      modalStateId,
      tab,
      view,
      modal,
      starUpgrade: starUpgradeState,
      lastNotice,
      feedback,
      hintText: hint.text,
      hintClickable: hint.clickable,
      highlight: currentHighlight(),
      unlockCount,
      scrollOffset: layout.scrollOffset,
      maxScroll: layout.maxScroll,
      detailScrollOffset,
      configError,
      entered,
      safeArea,
    });
  };

  const refreshFromStore = (): void => {
    const storeState = options.saveStore.getState();
    if (storeState) {
      currentSave = storeState.save;
      saveReady = true;
    }
    starUpgradeState = null;
  };

  const navigateTo = (target: DexNavTarget): void => {
    if (target === "dex") {
      return;
    }
    if (options.onNavigate) {
      options.onNavigate(target);
    } else {
      notify("info", target === "lineup" ? "前往阵容" : "前往对局");
    }
  };

  const performUnlock = (kind: DexCollectibleKind, id: string): boolean => {
    if (!catalog) {
      notify("failure", DEX_ERROR_TEXT);
      setFeedback("failure", DEX_ERROR_TEXT, false);
      return false;
    }
    const result = unlockDexEntry(catalog, currentSave, kind, id);
    if (!result.ok) {
      notify("failure", result.message);
      setFeedback("failure", result.message, false);
      return false;
    }
    const updated = options.saveStore.update((draft) => {
      draft.unlocked.generals = [...result.unlocked.generals];
      draft.unlocked.weapons = [...result.unlocked.weapons];
      draft.unlocked.armors = [...result.unlocked.armors];
    });
    if (!updated.ok) {
      const message = `保存失败：${updated.message}，未解锁`;
      notify("failure", message);
      setFeedback("failure", message, false);
      return false;
    }
    currentSave = updated.value.save;
    saveReady = true;
    unlockCount += 1;
    notify("success", result.message);
    setFeedback(
      "success",
      `${result.name} ${DEX_UNLOCKED_SUFFIX}`,
      true,
    );
    if (!theme.preferences.reducedMotion) {
      highlight = {
        kind,
        id,
        until: now() + Math.min(DEX_UNLOCK_HIGHLIGHT_MS, 350),
      };
    } else {
      highlight = null;
    }
    options.onUnlocked?.(result.unlocked, buildState());
    return true;
  };

  const resetFilters = (resetSort: boolean): void => {
    statusFilter = "all";
    slotFilter = "all";
    if (resetSort) sortMode = "default";
    scrollOffset = 0;
    gridDrag = null;
    suppressNextTap = false;
  };

  const switchTab = (next: DexTab): void => {
    if (next === tab) return;
    tab = next;
    starUpgradeState = null;
    resetFilters(true);
    detailScrollOffset = 0;
  };

  const openDetail = (kind: DexEntryKind, id: string): void => {
    starUpgradeState = null;
    detailScrollOffset = 0;
    detailDrag = null;
    suppressNextTap = false;
    modal = Object.freeze({ type: "detail", kind, id });
  };

  const closeModal = (): boolean => {
    if (modal === null) return false;
    modal = null;
    starUpgradeState = null;
    detailScrollOffset = 0;
    detailDrag = null;
    suppressNextTap = false;
    return true;
  };

  const requestBack = (source: DexBackSource): boolean => {
    if (modal !== null) {
      closeModal();
      return true;
    }
    if (options.onBackRequested) {
      options.onBackRequested(source, buildState());
      return true;
    }
    return source !== "system";
  };

  const upgradeFailureState = (
    kind: StarKind,
    id: string,
    message: string,
    mode: "failure" | "insufficient" = "failure",
  ): DexStarUpgradeState => {
    starUpgradeState = Object.freeze({
      kind,
      id,
      mode,
      expectedStar: null,
      cost: null,
      message,
    });
    return starUpgradeState;
  };

  const upgradeFailureMessage = (failure: StarUpgradeFailure): string => {
    if (
      failure.code === "insufficient_tokens" ||
      failure.code === "insufficient_fragments"
    ) {
      return failure.quote && isInsufficientStarStatus(failure.quote.status)
        ? `${failure.quote.currencyLabel}不足，还差 ${failure.quote.shortfall}`
        : failure.message;
    }
    if (
      failure.code === "config_not_ready" ||
      failure.code === "invalid_target" ||
      failure.code === "invalid_star"
    ) {
      return DEX_STAR_UPGRADE_CONFIG_TEXT;
    }
    if (failure.code === "max_star") return DEX_STAR_UPGRADE_MAX_TEXT;
    if (failure.code === "stale_star") return "星级已变化，请重新确认";
    return `升星失败：${failure.message}`;
  };

  const startStarUpgrade = (detail: DexDetail): void => {
    const upgrade = detail.upgrade;
    if (upgrade === null) return;
    if (upgrade.status === "max_star") {
      upgradeFailureState(upgrade.kind, detail.entry.id, DEX_STAR_UPGRADE_MAX_TEXT);
      return;
    }
    if (upgrade.status === "config_not_ready" || upgrade.status === "invalid_star") {
      upgradeFailureState(
        upgrade.kind,
        detail.entry.id,
        DEX_STAR_UPGRADE_CONFIG_TEXT,
      );
      return;
    }
    if (upgrade.upgradeCost === null) {
      upgradeFailureState(
        upgrade.kind,
        detail.entry.id,
        DEX_STAR_UPGRADE_CONFIG_TEXT,
      );
      return;
    }
    if (isInsufficientStarStatus(upgrade.status)) {
      upgradeFailureState(
        upgrade.kind,
        detail.entry.id,
        `${upgrade.currencyLabel}不足，还差 ${upgrade.shortfall}`,
        "insufficient",
      );
      return;
    }
    starUpgradeState = Object.freeze({
      kind: upgrade.kind,
      id: detail.entry.id,
      mode: "confirm",
      expectedStar: upgrade.currentStar,
      cost: upgrade.upgradeCost,
      message: "",
    });
  };

  const confirmStarUpgrade = (
    detail: DexDetail,
    pending: DexStarUpgradeState,
  ): void => {
    const kind = pending.kind;
    const id = detail.entry.id;
    const expectedStar = pending.expectedStar;
    starUpgradeState = null;
    if (!catalog || expectedStar === null) {
      upgradeFailureState(kind, id, DEX_STAR_UPGRADE_CONFIG_TEXT);
      return;
    }
    const latest = getDexDetail(catalog, currentSave, kind, id);
    const upgrade = latest?.upgrade ?? null;
    if (upgrade === null) {
      upgradeFailureState(kind, id, DEX_STAR_UPGRADE_CONFIG_TEXT);
      return;
    }
    if (upgrade.status === "config_not_ready" || upgrade.status === "invalid_star") {
      upgradeFailureState(kind, id, DEX_STAR_UPGRADE_CONFIG_TEXT);
      return;
    }
    if (upgrade.status === "max_star") {
      upgradeFailureState(kind, id, DEX_STAR_UPGRADE_MAX_TEXT);
      return;
    }
    if (upgrade.currentStar !== expectedStar) {
      upgradeFailureState(kind, id, "星级已变化，请重新确认");
      return;
    }
    if (isInsufficientStarStatus(upgrade.status)) {
      upgradeFailureState(
        kind,
        id,
        `${upgrade.currencyLabel}不足，还差 ${upgrade.shortfall}`,
        "insufficient",
      );
      return;
    }
    let rejected: StarUpgradeFailure | null = null;
    let applied: StarUpgradeApplied | null = null;
    const updated = options.saveStore.update((draft) => {
      const result = applyStarUpgradeToDraft(
        catalog.progression,
        draft,
        kind,
        id,
        expectedStar,
        true,
      );
      if (!result.ok) {
        rejected = result;
        throw new Error(result.message);
      }
      applied = result;
    });
    if (!updated.ok) {
      if (rejected !== null) {
        const failure = rejected as StarUpgradeFailure;
        upgradeFailureState(
          kind,
          id,
          upgradeFailureMessage(failure),
          failure.code === "insufficient_tokens" ||
          failure.code === "insufficient_fragments"
            ? "insufficient"
            : "failure",
        );
      } else {
        upgradeFailureState(
          kind,
          id,
          "升星失败：存档未写入",
        );
      }
      return;
    }
    if (applied === null) {
      upgradeFailureState(kind, id, "升星失败：未产生有效变更");
      return;
    }
    const value = applied as StarUpgradeApplied;
    currentSave = updated.value.save as DexSaveLike;
    saveReady = true;
    const after = getDexDetail(catalog, currentSave, kind, id);
    const bonus = after?.upgrade?.currentHpPct ?? 0;
    starUpgradeState = Object.freeze({
      kind,
      id,
      mode: "success",
      expectedStar: null,
      cost: value.cost,
      message: `升星成功：${detail.title} ${value.starAfter}★`,
    });
  };

  const handleDetailInput = (input: TouchInput): boolean => {
    if (modal?.type !== "detail") return true;
    if (!catalog) {
      closeModal();
      return true;
    }
    const detail = getDexDetail(catalog, currentSave, modal.kind, modal.id);
    if (!detail) {
      closeModal();
      return true;
    }
    const layout = computeDetailLayoutFor(detail);
    if (input.type === "start") {
      suppressNextTap = false;
      if (inside(layout.viewportRect, input.x, input.y)) {
        detailDrag = {
          pointerId: input.pointerId,
          startX: input.x,
          startY: input.y,
          startOffset: layout.scrollOffset,
          moved: false,
        };
      } else {
        detailDrag = null;
      }
      return true;
    }
    if (input.type === "move") {
      if (!detailDrag || detailDrag.pointerId !== input.pointerId) return true;
      const dx = input.x - detailDrag.startX;
      const dy = input.y - detailDrag.startY;
      if (
        Math.abs(dx) > DETAIL_DRAG_THRESHOLD ||
        Math.abs(dy) > DETAIL_DRAG_THRESHOLD
      ) {
        detailDrag.moved = true;
      }
      if (detailDrag.moved) {
        detailScrollOffset = clamp(
          detailDrag.startOffset - dy,
          0,
          layout.maxScroll,
        );
      }
      return true;
    }
    if (input.type === "end" || input.type === "cancel") {
      if (detailDrag && detailDrag.pointerId === input.pointerId) {
        if (detailDrag.moved) suppressNextTap = true;
        detailDrag = null;
      }
      return true;
    }
    if (input.type === "longPress") return true;
    if (input.type !== "tap") return true;
    if (suppressNextTap) {
      suppressNextTap = false;
      return true;
    }
    detailDrag = null;
    const hit = hitTestDexDetail(layout, input.x, input.y);
    if (
      starUpgradeState?.mode === "confirm" &&
      hit.kind !== "upgrade-confirm" &&
      hit.kind !== "upgrade-cancel"
    ) {
      if (hit.kind !== "close" && hit.kind !== "dismiss") {
        starUpgradeState = null;
        return true;
      }
      starUpgradeState = null;
    }
    if (hit.kind === "upgrade") {
      startStarUpgrade(detail);
      return true;
    }
    if (hit.kind === "upgrade-confirm") {
      if (starUpgradeState?.mode === "confirm") {
        confirmStarUpgrade(detail, starUpgradeState);
      }
      return true;
    }
    if (hit.kind === "upgrade-cancel") {
      starUpgradeState = null;
      return true;
    }
    if (hit.kind === "dismiss") {
      clearExpiredFeedback();
      if (
        feedback?.canGoLoadout &&
        inside(computeLayout().hintRect, input.x, input.y)
      ) {
        modal = null;
        clearFeedback();
        navigateTo("lineup");
        return true;
      }
      closeModal();
      return true;
    }
    if (hit.kind === "close") {
      closeModal();
      return true;
    }
    if (hit.kind === "unlock") {
      if (modal.kind !== "unit") {
        performUnlock(modal.kind, modal.id);
      }
      return true;
    }
    if (hit.kind === "go-loadout") {
      closeModal();
      clearFeedback();
      navigateTo("lineup");
      return true;
    }
    return true;
  };

  const page: DexPage = {
    id: DEX_PAGE_ID,
    onEnter() {
      entered = true;
      refreshFromStore();
    },
    onResume() {
      refreshFromStore();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeLayout();
      drawDex(frame.context, theme, layout);
      if (modal?.type === "detail" && catalog) {
        const detail = getDexDetail(
          catalog,
          currentSave,
          modal.kind,
          modal.id,
        );
        if (detail) {
          const detailLayout = computeDetailLayoutFor(detail);
          detailScrollOffset = detailLayout.scrollOffset;
          drawDetailPanel(frame.context, theme, detailLayout);
        }
      }
    },
    onInput(input: TouchInput) {
      if (modal?.type === "detail") {
        return handleDetailInput(input);
      }
      if (input.type === "start") {
        suppressNextTap = false;
        gridDrag = null;
        if (configError === null) {
          const layout = computeLayout();
          const inScrollArea =
            layout.maxScroll > 0 &&
            input.y >= layout.gridRect.y - 64 &&
            input.y <= layout.gridRect.y + layout.gridRect.height &&
            input.x >= 0 &&
            input.x <= LOGICAL_WIDTH;
          if (inScrollArea) {
            gridDrag = {
              pointerId: input.pointerId,
              startX: input.x,
              startY: input.y,
              startOffset: layout.scrollOffset,
              moved: false,
            };
          }
        }
        return true;
      }
      if (input.type === "move") {
        if (!gridDrag || gridDrag.pointerId !== input.pointerId) return true;
        const dx = input.x - gridDrag.startX;
        const dy = input.y - gridDrag.startY;
        if (
          !gridDrag.moved &&
          Math.abs(dy) > DEX_SCROLL_DRAG_THRESHOLD &&
          Math.abs(dy) >= Math.abs(dx)
        ) {
          gridDrag.moved = true;
        }
        if (gridDrag.moved) {
          const layout = computeLayout();
          scrollOffset = clamp(
            gridDrag.startOffset - dy,
            0,
            layout.maxScroll,
          );
        }
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        if (gridDrag && gridDrag.pointerId === input.pointerId) {
          if (gridDrag.moved) suppressNextTap = true;
          gridDrag = null;
        }
        return true;
      }
      if (input.type === "longPress") return true;
      if (input.type !== "tap") return false;
      if (suppressNextTap) {
        suppressNextTap = false;
        return true;
      }
      gridDrag = null;
      const layout = computeLayout();
      const hit = hitTestDex(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "back") {
        return requestBack("title");
      }
      if (hit.kind === "tab") {
        clearFeedback();
        switchTab(hit.tab);
        return true;
      }
      if (hit.kind === "filter-status") {
        clearFeedback();
        statusFilter = hit.id;
        scrollOffset = 0;
        gridDrag = null;
        return true;
      }
      if (hit.kind === "filter-slot") {
        clearFeedback();
        slotFilter = hit.id;
        scrollOffset = 0;
        gridDrag = null;
        return true;
      }
      if (hit.kind === "sort") {
        clearFeedback();
        sortMode =
          sortMode === "default" ? "unlockable-first" : "default";
        scrollOffset = 0;
        return true;
      }
      if (hit.kind === "hint-action") {
        clearExpiredFeedback();
        if (feedback?.canGoLoadout) {
          modal = null;
          clearFeedback();
          navigateTo("lineup");
        }
        return true;
      }
      if (hit.kind === "empty-action") {
        if (hit.action === "clear-filter") {
          clearFeedback();
          resetFilters(true);
          return true;
        }
        return requestBack(configError !== null ? "error" : "empty");
      }
      if (hit.kind === "nav") {
        if (hit.id === "dex") return true;
        clearFeedback();
        navigateTo(hit.id as DexNavTarget);
        return true;
      }
      if (hit.kind === "cell") {
        if (hit.area === "action" && hit.state === "unlockable") {
          clearFeedback();
          if (hit.entryKind !== "unit") {
            performUnlock(hit.entryKind, hit.id);
          }
          return true;
        }
        clearFeedback();
        openDetail(hit.entryKind, hit.id);
        return true;
      }
      return false;
    },
    handleBack() {
      return requestBack("system");
    },
    getState() {
      return buildState();
    },
    hasModalOpen() {
      return modal !== null;
    },
    closeModal() {
      return closeModal();
    },
    getCatalog() {
      return catalog;
    },
  };
  return page;
}

export interface OpenDexPageOptions
  extends Omit<DexPageOptions, "onBackRequested" | "onNotice"> {
  readonly onBack?: (source: DexBackSource, state: DexPageState) => void;
}

export function openDexPage(
  app: AppShell,
  options: OpenDexPageOptions,
): DexPage {
  const page = createDexPage({
    ...options,
    onBackRequested(source, state) {
      const current = app.getState().currentPageId;
      if (current !== DEX_PAGE_ID) return;
      app.popPage();
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}

export type DexPageHit =
  | { readonly kind: "back" }
  | { readonly kind: "tab"; readonly tab: DexTab }
  | { readonly kind: "filter-status"; readonly id: DexStatusFilter }
  | { readonly kind: "sort" }
  | { readonly kind: "filter-slot"; readonly id: DexSlotFilter }
  | {
      readonly kind: "cell";
      readonly entryKind: DexEntryKind;
      readonly id: string;
      readonly state: DexDisplayState;
      readonly area: "action" | "body";
    }
  | {
      readonly kind: "empty-action";
      readonly action: "clear-filter" | "back";
    }
  | { readonly kind: "hint-action" }
  | { readonly kind: "nav"; readonly id: string };

export function hitTestDex(
  layout: DexLayout,
  x: number,
  y: number,
): DexPageHit | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return Object.freeze({ kind: "back" });
  }
  for (const tab of layout.tabs) {
    if (inside(tab.rect, x, y)) {
      return Object.freeze({ kind: "tab", tab: tab.id });
    }
  }
  for (const chip of layout.statusFilters) {
    if (inside(chip.rect, x, y)) {
      return Object.freeze({ kind: "filter-status", id: chip.id });
    }
  }
  if (layout.sortButton && inside(layout.sortButton.rect, x, y)) {
    return Object.freeze({ kind: "sort" });
  }
  for (const chip of layout.slotFilters) {
    if (inside(chip.rect, x, y)) {
      return Object.freeze({ kind: "filter-slot", id: chip.id });
    }
  }
  if (layout.hintClickable && inside(layout.hintRect, x, y)) {
    return Object.freeze({ kind: "hint-action" });
  }
  if (
    layout.emptyActionRect &&
    inside(layout.emptyActionRect, x, y)
  ) {
    return Object.freeze({
      kind: "empty-action",
      action: layout.emptyMode === "filter" ? "clear-filter" : "back",
    });
  }
  if (inside(layout.gridRect, x, y)) {
    for (const cell of layout.cells) {
      if (!inside(cell.rect, x, y)) continue;
      const area =
        cell.state === "unlockable" && y >= cell.actionBandRect.y
          ? "action"
          : "body";
      return Object.freeze({
        kind: "cell",
        entryKind: cell.entry.kind,
        id: cell.entry.id,
        state: cell.state,
        area,
      });
    }
  }
  for (const item of layout.navItems) {
    if (inside(item.rect, x, y)) {
      return Object.freeze({ kind: "nav", id: item.id });
    }
  }
  return null;
}
