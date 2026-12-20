import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { SaveStore } from "../../core/save/index.ts";
import {
  DEX_DEFAULT_TAB,
  DEX_EMPTY_TEXT,
  DEX_LOCKED_GLYPH,
  DEX_STATE_LABELS,
  DEX_TABS,
  buildDexView,
  createDexCatalog,
  getDexDetail,
  getDexEntry,
  unlockDexEntry,
} from "../../core/dex/index.ts";
import type {
  DexCatalog,
  DexDetail,
  DexEntry,
  DexEntryKind,
  DexSaveLike,
  DexState,
  DexTableRows,
  DexTab,
  DexUnlockedLists,
  DexView,
} from "../../core/dex/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint } from "../ui/button.ts";
import {
  drawDashedRect,
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import { createConfirmOverlay } from "../ui/modal.ts";
import type { ConfirmOverlay } from "../ui/modal.ts";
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
export const DEX_HINT_TAG = "可解锁";
export const DEX_UNLOCK_FLAG = "可解锁";
export const DEX_UNLOCK_CAPSULE = "点击解锁";
export const DEX_GO_LOADOUT_LABEL = "前往阵容";
export const DEX_DETAIL_CLOSE_LABEL = "关闭";
export const DEX_NAV_ITEMS = Object.freeze([
  Object.freeze({ id: "lineup", label: "阵容" }),
  Object.freeze({ id: "battle", label: "对局" }),
  Object.freeze({ id: "dex", label: "图鉴" }),
] as const);

const PAGE_PADDING = 16;
const TABS_TOP_GAP = 8;
const TAB_HEIGHT = 88;
const TAB_GAP = 12;
const HINT_GAP = 8;
const HINT_HEIGHT = 56;
const HINT_TAG_HEIGHT = 36;
const GRID_GAP = 12;
const GRID_COLUMNS = 4;
const CELL_ASPECT = 4 / 3;
const NAV_HEIGHT = 110;
const NAV_ITEM_HEIGHT = 92;
const EMPTY_ICON_SIZE = 64;
const EMPTY_ACTION_WIDTH = 236;
const DETAIL_CLOSE_HIT = 88;
const DETAIL_CLOSE_VISUAL = 56;
const DETAIL_BUTTON_HEIGHT = 88;
const DETAIL_CLOSE_WIDTH = 180;
const DETAIL_GO_WIDTH = 220;

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function stateIdFor(state: DexState): string {
  if (state === "locked") return "SCR03-D01";
  if (state === "unlockable") return "SCR03-D02";
  return "SCR03-D03";
}

export interface DexTabLayout {
  readonly id: DexTab;
  readonly label: string;
  readonly text: string;
  readonly count: number;
  readonly rect: Rect;
  readonly selected: boolean;
}

export interface DexCellLayout {
  readonly entry: DexEntry;
  readonly rect: Rect;
  readonly state: DexState;
}

export interface DexLayoutInput {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly view: DexView;
}

export interface DexLayout {
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly titleHintText: string;
  readonly titleHintX: number;
  readonly titleHintY: number;
  readonly tabsRect: Rect;
  readonly tabs: readonly DexTabLayout[];
  readonly hintRect: Rect;
  readonly hintTagRect: Rect;
  readonly hintText: string;
  readonly hintTextX: number;
  readonly hintTextY: number;
  readonly gridRect: Rect;
  readonly cells: readonly DexCellLayout[];
  readonly visibleRowCount: number;
  readonly hiddenCellCount: number;
  readonly emptyIconRect: Rect | null;
  readonly emptyTextX: number;
  readonly emptyTextY: number;
  readonly emptyActionRect: Rect | null;
  readonly navRect: Rect;
  readonly navItems: readonly {
    readonly id: string;
    readonly label: string;
    readonly rect: Rect;
  }[];
}

export function computeDexLayout(
  theme: UiTheme,
  input: DexLayoutInput,
): DexLayout {
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const view = input.view;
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
  const tabsTop = titleBar.totalHeight + TABS_TOP_GAP;
  const tabsRect: Rect = Object.freeze({
    x: contentX,
    y: tabsTop,
    width: contentWidth,
    height: TAB_HEIGHT,
  });
  const tabWidth = (contentWidth - TAB_GAP * (DEX_TABS.length - 1)) / DEX_TABS.length;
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
      text: `${summary.label} ${summary.count}`,
      count: summary.count,
      rect,
      selected: summary.id === view.tab,
    });
  });

  const hintTop = tabsTop + TAB_HEIGHT + HINT_GAP;
  const hintRect: Rect = Object.freeze({
    x: contentX,
    y: hintTop,
    width: contentWidth,
    height: HINT_HEIGHT,
  });
  const hintTagWidth =
    estimateTextWidth(DEX_HINT_TAG, theme.typography.caption) + 24;
  const hintTagRect: Rect = Object.freeze({
    x: contentX + 4,
    y: hintTop + (HINT_HEIGHT - HINT_TAG_HEIGHT) / 2,
    width: hintTagWidth,
    height: HINT_TAG_HEIGHT,
  });

  const navRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - NAV_HEIGHT,
    width: LOGICAL_WIDTH,
    height: NAV_HEIGHT,
  });
  const gridTop = hintTop + HINT_HEIGHT + 12;
  const gridRect: Rect = Object.freeze({
    x: contentX,
    y: gridTop,
    width: contentWidth,
    height: Math.max(0, navRect.y - 8 - gridTop),
  });
  const cellWidth = (contentWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  const cellHeight = Math.round(cellWidth * CELL_ASPECT * 100) / 100;
  const visibleRowCount = Math.max(
    0,
    Math.floor((gridRect.height + GRID_GAP) / (cellHeight + GRID_GAP)),
  );
  const maxVisibleCells = visibleRowCount * GRID_COLUMNS;
  const visibleEntries = view.entries.slice(0, maxVisibleCells);
  const cells: DexCellLayout[] = visibleEntries.map((entry, index) => {
    const column = index % GRID_COLUMNS;
    const row = Math.floor(index / GRID_COLUMNS);
    const rect: Rect = Object.freeze({
      x: contentX + column * (cellWidth + GRID_GAP),
      y: gridRect.y + row * (cellHeight + GRID_GAP),
      width: cellWidth,
      height: cellHeight,
    });
    return Object.freeze({ entry, rect, state: entry.state });
  });

  let emptyIconRect: Rect | null = null;
  let emptyActionRect: Rect | null = null;
  let emptyTextY = gridRect.y;
  if (view.isEmpty) {
    emptyIconRect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ICON_SIZE) / 2,
      y: gridRect.y + 180,
      width: EMPTY_ICON_SIZE,
      height: EMPTY_ICON_SIZE,
    });
    emptyTextY = emptyIconRect.y + EMPTY_ICON_SIZE + 32;
    emptyActionRect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ACTION_WIDTH) / 2,
      y: emptyTextY + 56,
      width: EMPTY_ACTION_WIDTH,
      height: 88,
    });
  }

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

  return Object.freeze({
    logicalHeight,
    titleBar,
    titleHintText: view.collectionText,
    titleHintX,
    titleHintY,
    tabsRect,
    tabs: Object.freeze(tabs),
    hintRect,
    hintTagRect,
    hintText: view.hintText,
    hintTextX: hintTagRect.x + hintTagRect.width + 12,
    hintTextY: hintTop + HINT_HEIGHT / 2,
    gridRect,
    cells: Object.freeze(cells),
    visibleRowCount,
    hiddenCellCount: view.entries.length - visibleEntries.length,
    emptyIconRect,
    emptyTextX: LOGICAL_WIDTH / 2,
    emptyTextY,
    emptyActionRect,
    navRect,
    navItems: Object.freeze(navItems),
  });
}

function drawCellLabel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  label: string,
  state: DexState,
): void {
  const size = theme.typography.caption;
  const textWidth = estimateTextWidth(label, size);
  const width = Math.max(88, textWidth + 24);
  const height = 32;
  const x = rect.x + (rect.width - width) / 2;
  const y = rect.y + rect.height - height - 12;
  let fill = token(theme, "bg/raised2");
  let border = token(theme, "line/soft");
  let textColor = token(theme, "text/secondary");
  if (state === "owned") {
    fill = token(theme, "sem/success");
    border = token(theme, "sem/success");
    textColor = token(theme, "text/on-primary");
  } else if (state === "unlockable") {
    fill = token(theme, "bg/selected");
    border = token(theme, "action/primary");
    textColor = token(theme, "text/primary");
  }
  fillRoundedRect(
    context,
    x,
    y,
    width,
    height,
    theme.radius.pill,
    fill,
  );
  strokeRoundedRect(
    context,
    x,
    y,
    width,
    height,
    theme.radius.pill,
    border,
    theme.stroke.l1,
  );
  drawText(context, label, x + width / 2, y + height / 2, {
    size,
    color: textColor,
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
}

function drawDexCell(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  cell: DexCellLayout,
): void {
  const { entry, rect, state } = cell;
  if (state === "unlockable") {
    context.save();
    context.globalAlpha = 0.3;
    strokeRoundedRect(
      context,
      rect.x - 4,
      rect.y - 4,
      rect.width + 8,
      rect.height + 8,
      theme.radius.overlay + 4,
      token(theme, "action/primary"),
      10,
    );
    context.restore();
  }
  const fill =
    state === "unlockable"
      ? token(theme, "bg/selected")
      : token(theme, "bg/raised");
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.panel,
    fill,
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
  } else if (state === "unlockable") {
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
  if (state !== "locked") {
    drawPressTint(context, theme, rect, theme.radius.panel);
  }

  const centerX = rect.x + rect.width / 2;
  const avatarY = rect.y + 58;
  fillCircle(
    context,
    centerX,
    avatarY,
    30,
    state === "owned"
      ? token(theme, "bg/selected")
      : token(theme, "bg/raised2"),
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
  context.arc(centerX, avatarY, 30 - context.lineWidth / 2, 0, Math.PI * 2);
  context.stroke();
  context.restore();
  const glyph =
    state === "locked"
      ? DEX_LOCKED_GLYPH
      : state === "unlockable"
        ? entry.glyph
        : entry.glyph;
  drawText(context, glyph, centerX, avatarY, {
    size: 38,
    color:
      state === "owned"
        ? token(theme, "sem/success")
        : state === "unlockable"
          ? token(theme, "text/primary")
          : token(theme, "text/disabled"),
    weight: "bold",
    align: "center",
    baseline: "middle",
    family: "serif",
  });

  const nameSize = 24;
  const nameLines = wrapTextLines(
    entry.name,
    nameSize,
    rect.width - 16,
    2,
  );
  const nameTop = rect.y + 92;
  nameLines.forEach((line, index) => {
    drawText(context, line, centerX, nameTop + index * 26, {
      size: nameSize,
      color:
        state === "locked"
          ? token(theme, "text/disabled")
          : token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "top",
    });
  });

  if (entry.fragmentThreshold > 0) {
    drawText(context, entry.fragmentText, centerX, rect.y + 160, {
      size: 24,
      color:
        state === "unlockable"
          ? token(theme, "sem/success")
          : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    });
  }

  if (state === "unlockable") {
    const size = theme.typography.micro;
    const flagWidth = estimateTextWidth(DEX_UNLOCK_FLAG, size) + 20;
    const flagRect: Rect = Object.freeze({
      x: rect.x + 8,
      y: rect.y + 8,
      width: flagWidth,
      height: 32,
    });
    fillRoundedRect(
      context,
      flagRect.x,
      flagRect.y,
      flagRect.width,
      flagRect.height,
      theme.radius.pill,
      token(theme, "action/primary"),
    );
    drawText(
      context,
      DEX_UNLOCK_FLAG,
      flagRect.x + flagRect.width / 2,
      flagRect.y + flagRect.height / 2,
      {
        size,
        color: token(theme, "text/on-primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  const label =
    state === "owned"
      ? DEX_STATE_LABELS.owned
      : state === "unlockable"
        ? DEX_UNLOCK_CAPSULE
        : DEX_STATE_LABELS.locked;
  drawCellLabel(context, theme, rect, label, state);
}

function drawEmptyState(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexLayout,
): void {
  if (!layout.emptyIconRect || !layout.emptyActionRect) return;
  const icon = layout.emptyIconRect;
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
  drawText(context, "鉴", icon.x + icon.width / 2, icon.y + icon.height / 2, {
    size: 34,
    color: token(theme, "text/secondary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
    family: "serif",
  });
  drawText(
    context,
    DEX_EMPTY_TEXT,
    layout.emptyTextX,
    layout.emptyTextY,
    {
      size: theme.typography.body,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "top",
    },
  );
  drawButton(context, theme, {
    id: "dex-empty-go-loadout",
    rect: layout.emptyActionRect,
    label: DEX_GO_LOADOUT_LABEL,
    variant: "primary",
  });
}

export function drawDex(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexLayout,
): void {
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
  drawText(
    context,
    layout.titleHintText,
    layout.titleHintX,
    layout.titleHintY,
    {
      size: theme.typography.body,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );

  for (const tab of layout.tabs) {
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
    drawText(
      context,
      tab.text,
      tab.rect.x + tab.rect.width / 2,
      tab.rect.y + tab.rect.height / 2,
      {
        size: 26,
        color: token(theme, "text/primary"),
        weight: tab.selected ? "bold" : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  }

  fillRoundedRect(
    context,
    layout.hintTagRect.x,
    layout.hintTagRect.y,
    layout.hintTagRect.width,
    layout.hintTagRect.height,
    theme.radius.pill,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    layout.hintTagRect.x,
    layout.hintTagRect.y,
    layout.hintTagRect.width,
    layout.hintTagRect.height,
    theme.radius.pill,
    token(theme, "action/primary"),
    theme.stroke.l1,
  );
  drawText(
    context,
    DEX_HINT_TAG,
    layout.hintTagRect.x + layout.hintTagRect.width / 2,
    layout.hintTagRect.y + layout.hintTagRect.height / 2,
    {
      size: theme.typography.caption,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(context, layout.hintText, layout.hintTextX, layout.hintTextY, {
    size: theme.typography.caption,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });

  for (const cell of layout.cells) {
    drawDexCell(context, theme, cell);
  }
  if (layout.cells.length === 0) {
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

export interface DexDetailLayout {
  readonly detail: DexDetail;
  readonly stateId: string;
  readonly cardRect: Rect;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly stateLabelRect: Rect;
  readonly stateLabelText: string;
  readonly closeHitRect: Rect;
  readonly closeVisualRect: Rect;
  readonly infoTop: number;
  readonly infoLineHeight: number;
  readonly infoLines: readonly string[];
  readonly statusTop: number;
  readonly statusLines: readonly string[];
  readonly goLoadoutButtonRect: Rect | null;
  readonly closeButtonRect: Rect;
  readonly logicalHeight: number;
}

export function computeDexDetailLayout(
  theme: UiTheme,
  detail: DexDetail,
  logicalHeight: number = LOGICAL_HEIGHT,
): DexDetailLayout {
  const width = Math.min(660, LOGICAL_WIDTH - 32);
  const padding = 28;
  const innerWidth = width - padding * 2;
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const titleRowHeight = 88;
  const titleFontSize = theme.typography.h2;
  const bodySize = theme.typography.body;
  const infoLineHeight = Math.round(bodySize * theme.lineHeight);
  const infoLines: string[] = [];
  for (const line of detail.lines) {
    infoLines.push(...wrapTextLines(line, bodySize, innerWidth, 3));
  }
  const statusLines = wrapTextLines(
    detail.statusNote,
    bodySize,
    innerWidth,
    2,
  );
  const infoHeight = infoLines.length * infoLineHeight;
  const statusHeight = statusLines.length * infoLineHeight;
  const cardHeight =
    padding +
    titleRowHeight +
    8 +
    infoHeight +
    12 +
    statusHeight +
    24 +
    DETAIL_BUTTON_HEIGHT +
    padding;
  const cardY = Math.max(120, Math.round((logicalHeight - cardHeight) / 2));
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const titleX = cardX + padding;
  const titleY = cardY + padding + titleRowHeight / 2;
  const closeHitRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - 12 - DETAIL_CLOSE_HIT,
    y: cardRect.y + 8,
    width: DETAIL_CLOSE_HIT,
    height: DETAIL_CLOSE_HIT,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: closeHitRect.x + (DETAIL_CLOSE_HIT - DETAIL_CLOSE_VISUAL) / 2,
    y: closeHitRect.y + (DETAIL_CLOSE_HIT - DETAIL_CLOSE_VISUAL) / 2,
    width: DETAIL_CLOSE_VISUAL,
    height: DETAIL_CLOSE_VISUAL,
  });
  const stateLabelSize = theme.typography.caption;
  const stateLabelWidth =
    estimateTextWidth(detail.stateLabel, stateLabelSize) + 24;
  const stateLabelMaxX = closeHitRect.x - 8 - stateLabelWidth;
  const stateLabelX = Math.min(
    stateLabelMaxX,
    titleX + estimateTextWidth(detail.title, titleFontSize) + 14,
  );
  const stateLabelRect: Rect = Object.freeze({
    x: stateLabelX,
    y: titleY - 18,
    width: stateLabelWidth,
    height: 36,
  });
  const infoTop = cardY + padding + titleRowHeight + 8;
  const statusTop = infoTop + infoHeight + 12;
  const buttonY = cardY + cardHeight - padding - DETAIL_BUTTON_HEIGHT;
  const closeButtonRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - padding - DETAIL_CLOSE_WIDTH,
    y: buttonY,
    width: DETAIL_CLOSE_WIDTH,
    height: DETAIL_BUTTON_HEIGHT,
  });
  const goLoadoutButtonRect = detail.canGoToLoadout
    ? Object.freeze({
        x: cardRect.x + padding,
        y: buttonY,
        width: DETAIL_GO_WIDTH,
        height: DETAIL_BUTTON_HEIGHT,
      })
    : null;
  return Object.freeze({
    detail,
    stateId: stateIdFor(detail.state),
    cardRect,
    titleX,
    titleY,
    titleFontSize,
    stateLabelRect,
    stateLabelText: detail.stateLabel,
    closeHitRect,
    closeVisualRect,
    infoTop,
    infoLineHeight,
    infoLines: Object.freeze(infoLines),
    statusTop,
    statusLines: Object.freeze(statusLines),
    goLoadoutButtonRect,
    closeButtonRect,
    logicalHeight,
  });
}

function drawCloseVisual(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  visualRect: Rect,
): void {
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

function drawDetailModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: DexDetailLayout,
): void {
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  const card = layout.cardRect;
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
  drawText(context, layout.detail.title, layout.titleX, layout.titleY, {
    size: layout.titleFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });
  const pill = layout.stateLabelRect;
  const owned = layout.detail.state === "owned";
  const unlockable = layout.detail.state === "unlockable";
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
  drawText(
    context,
    layout.stateLabelText,
    pill.x + pill.width / 2,
    pill.y + pill.height / 2,
    {
      size: theme.typography.caption,
      color: owned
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

  layout.infoLines.forEach((line, index) => {
    drawText(
      context,
      line,
      card.x + 28,
      layout.infoTop + index * layout.infoLineHeight,
      {
        size: theme.typography.body,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "top",
      },
    );
  });
  layout.statusLines.forEach((line, index) => {
    drawText(
      context,
      line,
      card.x + 28,
      layout.statusTop + index * layout.infoLineHeight,
      {
        size: theme.typography.body,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });

  if (layout.goLoadoutButtonRect) {
    drawButton(context, theme, {
      id: "dex-detail-go-loadout",
      rect: layout.goLoadoutButtonRect,
      label: DEX_GO_LOADOUT_LABEL,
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

export type DexModal =
  | { readonly type: "detail"; readonly kind: DexEntryKind; readonly id: string }
  | null;

export type DexBackSource = "title" | "system";
export type DexNavTarget = "lineup" | "battle" | "dex";

export interface DexNotice {
  readonly tone: ToastTone;
  readonly message: string;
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
  readonly confirming: { readonly kind: DexEntryKind; readonly id: string } | null;
  readonly lastNotice: DexNotice | null;
  readonly unlockCount: number;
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
  getCatalog(): DexCatalog;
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

export function createDexPage(options: DexPageOptions): DexPage {
  const catalog = createDexCatalog(options.tables);
  const theme = options.theme ?? createTheme(options.preferences);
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

  let tab: DexTab =
    options.initialTab === "equipment" ? "equipment" : DEX_DEFAULT_TAB;
  let modal: DexModal = null;
  let confirmOverlay: ConfirmOverlay | null = null;
  let confirmTarget: { kind: DexEntryKind; id: string } | null = null;
  let lastNotice: DexNotice | null = null;
  let unlockCount = 0;
  let entered = false;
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

  const currentView = (): DexView => buildDexView(catalog, currentSave, tab);

  const computeLayout = (): DexLayout =>
    computeDexLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      view: currentView(),
    });

  const buildState = (): DexPageState => {
    const view = currentView();
    let modalStateId: string | null = null;
    if (confirmOverlay && confirmTarget) {
      const entry = getDexEntry(catalog, currentSave, confirmTarget.kind, confirmTarget.id);
      modalStateId = entry ? stateIdFor(entry.state) : "SCR03-D02";
    } else if (modal?.type === "detail") {
      const entry = getDexEntry(catalog, currentSave, modal.kind, modal.id);
      modalStateId = entry ? stateIdFor(entry.state) : null;
    }
    return Object.freeze({
      pageId: DEX_PAGE_ID,
      screenId: DEX_SCREEN_ID,
      stateIds: view.stateIds,
      primaryStateId: view.primaryStateId,
      stateId: view.primaryStateId,
      modalStateId,
      tab,
      view,
      modal,
      confirming: confirmTarget ? Object.freeze({ ...confirmTarget }) : null,
      lastNotice,
      unlockCount,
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
  };

  const navigateTo = (target: DexNavTarget): void => {
    if (target === "dex") {
      notify("info", "当前已在图鉴页");
      return;
    }
    if (options.onNavigate) {
      options.onNavigate(target);
    } else {
      notify("info", target === "lineup" ? "前往阵容" : "前往对局");
    }
  };

  const performUnlock = (kind: DexEntryKind, id: string): boolean => {
    const result = unlockDexEntry(catalog, currentSave, kind, id);
    if (!result.ok) {
      notify("failure", result.message);
      return false;
    }
    const updated = options.saveStore.update((draft) => {
      draft.unlocked.generals = [...result.unlocked.generals];
      draft.unlocked.weapons = [...result.unlocked.weapons];
      draft.unlocked.armors = [...result.unlocked.armors];
    });
    if (!updated.ok) {
      notify("failure", `保存失败：${updated.message}`);
      return false;
    }
    currentSave = updated.value.save;
    saveReady = true;
    unlockCount += 1;
    notify("success", result.message);
    options.onUnlocked?.(result.unlocked, buildState());
    return true;
  };

  const openUnlockConfirm = (entry: DexEntry): void => {
    confirmTarget = { kind: entry.kind, id: entry.id };
    confirmOverlay = createConfirmOverlay(theme, {
      id: "b03-unlock-confirm",
      title: `解锁${entry.name}？`,
      message: `消耗碎片 ${entry.fragmentText} 解锁${entry.name}。解锁后加入可用列表，不自动替换当前阵容或装备。`,
      confirmLabel: "解锁",
      cancelLabel: "取消",
      onConfirm() {
        confirmOverlay = null;
        confirmTarget = null;
        performUnlock(entry.kind, entry.id);
      },
      onCancel() {
        confirmOverlay = null;
        confirmTarget = null;
      },
      onDismiss() {
        confirmOverlay = null;
        confirmTarget = null;
      },
    });
  };

  const requestBack = (source: DexBackSource): boolean => {
    if (confirmOverlay) {
      confirmOverlay.handleBack?.();
      return true;
    }
    if (modal !== null) {
      modal = null;
      return true;
    }
    if (options.onBackRequested) {
      options.onBackRequested(source, buildState());
      return true;
    }
    return source !== "system";
  };

  const handleDetailInput = (input: TouchInput): boolean => {
    if (modal?.type !== "detail") return true;
    if (input.type !== "tap") return true;
    const detail = getDexDetail(catalog, currentSave, modal.kind, modal.id);
    if (!detail) {
      modal = null;
      return true;
    }
    const layout = computeDexDetailLayout(theme, detail, safeArea.logicalHeight);
    if (inside(layout.closeHitRect, input.x, input.y)) {
      modal = null;
      return true;
    }
    if (!inside(layout.cardRect, input.x, input.y)) {
      modal = null;
      return true;
    }
    if (inside(layout.closeButtonRect, input.x, input.y)) {
      modal = null;
      return true;
    }
    if (
      layout.goLoadoutButtonRect &&
      inside(layout.goLoadoutButtonRect, input.x, input.y)
    ) {
      modal = null;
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
      if (modal?.type === "detail") {
        const detail = getDexDetail(catalog, currentSave, modal.kind, modal.id);
        if (detail) {
          drawDetailModal(
            frame.context,
            theme,
            computeDexDetailLayout(theme, detail, safeArea.logicalHeight),
          );
        }
      }
      if (confirmOverlay) {
        confirmOverlay.render(frame);
      }
    },
    onInput(input: TouchInput) {
      if (confirmOverlay) {
        confirmOverlay.onInput?.(input);
        return true;
      }
      if (modal?.type === "detail") {
        return handleDetailInput(input);
      }
      if (input.type !== "tap") {
        return false;
      }
      const layout = computeLayout();
      const hit = hitTestDex(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "back") {
        return requestBack("title");
      }
      if (hit.kind === "tab") {
        tab = hit.tab;
        return true;
      }
      if (hit.kind === "empty-action") {
        navigateTo("lineup");
        return true;
      }
      if (hit.kind === "nav") {
        navigateTo(hit.id as DexNavTarget);
        return true;
      }
      if (hit.kind === "cell") {
        if (hit.state === "unlockable") {
          const entry = currentView().entries.find(
            (candidate) =>
              candidate.kind === hit.entryKind && candidate.id === hit.id,
          );
          if (entry) {
            openUnlockConfirm(entry);
          }
          return true;
        }
        modal = Object.freeze({
          type: "detail",
          kind: hit.entryKind,
          id: hit.id,
        });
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
      return modal !== null || confirmOverlay !== null;
    },
    closeModal() {
      if (confirmOverlay) {
        confirmOverlay = null;
        confirmTarget = null;
        return true;
      }
      if (modal !== null) {
        modal = null;
        return true;
      }
      return false;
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
  | {
      readonly kind: "cell";
      readonly entryKind: DexEntryKind;
      readonly id: string;
      readonly state: DexState;
    }
  | { readonly kind: "empty-action" }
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
  if (
    layout.emptyActionRect &&
    inside(layout.emptyActionRect, x, y)
  ) {
    return Object.freeze({ kind: "empty-action" });
  }
  for (const cell of layout.cells) {
    if (inside(cell.rect, x, y)) {
      return Object.freeze({
        kind: "cell",
        entryKind: cell.entry.kind,
        id: cell.entry.id,
        state: cell.state,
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
