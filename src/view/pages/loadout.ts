import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { SaveStore } from "../../core/save/index.ts";
import {
  assignGeneralToSelectedSlot,
  buildGeneralRows,
  buildLoadoutState,
  buildUnitPoolOptions,
  createDefaultLoadout,
  createLoadoutCatalog,
  createWorkingLoadout,
  fillUnitPoolFromFormations,
  getEquipmentOptions,
  getFormationView,
  getGeneralDetail,
  getLoadoutFormationCoverage,
  loadoutStateToWorking,
  removeGeneralFromWorking,
  selectSlot,
  setGeneralEquipment,
  toggleUnitPoolUnit,
  unitDisplayTagLabels,
  unitPoolSummary,
  unitTagLabel,
  validateLoadout,
  validateUnitPool,
} from "../../core/loadout/index.ts";
import type {
  GeneralDetailView,
  LoadoutActionResult,
  LoadoutCatalog,
  LoadoutEquipmentOption,
  LoadoutEquipmentSlot,
  LoadoutFormationCoverage,
  LoadoutGeneralRow,
  LoadoutIssue,
  LoadoutSaveLike,
  LoadoutState,
  LoadoutTableRows,
  LoadoutUnitPoolOption,
  LoadoutValidation,
  WorkingLoadout,
} from "../../core/loadout/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint, hitTestButton } from "../ui/button.ts";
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
import {
  computeFormationModalLayout,
  drawFormationModal,
  hitTestFormationModal,
  formationOverlayStateId,
} from "./formation-modal.ts";

export const LOADOUT_PAGE_ID = "SCR-02";
export const LOADOUT_SCREEN_ID = "SCR-02";
export const LOADOUT_TITLE = "阵容";
export const LOADOUT_SLOT_HEADING = "出战阵容";
export const LOADOUT_SLOT_HINT = "点列表替换 · 长按看详情";
export const LOADOUT_SAVE_LABEL = "保存";
export const LOADOUT_EMPTY_SLOT_LABEL = "空位 · 点此补入";
export const LOADOUT_RESET_LABEL = "回退默认";
export const LOADOUT_FORMATION_HINT = "点击展开阵法 ⓘ";
export const LOADOUT_NAV_ITEMS = Object.freeze([
  Object.freeze({ id: "lineup", label: "阵容" }),
  Object.freeze({ id: "battle", label: "对局" }),
  Object.freeze({ id: "dex", label: "图鉴" }),
] as const);
export const LOADOUT_FILTERS = Object.freeze(["全部", "蜀", "魏", "吴", "群"] as const);

export const LOADOUT_SAVE_STATUS_CLEAN = "✓ 已保存";
export const LOADOUT_SAVE_STATUS_DIRTY = "● 未保存 · 离开时自动保存";
export const LOADOUT_SAVE_STATUS_ERROR_PREFIX = "保存失败：";
export const LOADOUT_SLOT_BADGE = "当前替换位";
export const LOADOUT_EMPTY_FACTION = "该阵营暂无可上阵武将";
export const LOADOUT_EMPTY_ALL = "暂无可上阵武将";
export const LOADOUT_VIEW_ALL = "查看全部";
export const LOADOUT_EQUIPMENT_NONE = "装备 未装备";
export const LOADOUT_DETAIL_SUBTITLE = "详情与装备";
export const LOADOUT_UNIT_POOL_HEADING = "兵种池";
export const LOADOUT_UNIT_POOL_SELECT_HINT = "点按选择兵种";
export const LOADOUT_UNIT_POOL_SELECT_LABEL = "选择兵种";
export const LOADOUT_UNIT_POOL_FILL_LABEL = "按当前阵法补齐";
export const LOADOUT_UNIT_POOL_CANCEL_LABEL = "取消";
export const LOADOUT_UNIT_POOL_SAVE_LABEL = "保存兵种池";
export const LOADOUT_UNIT_POOL_PANEL_TITLE = "选择兵种";
export const LOADOUT_UNIT_POOL_EMPTY_COVERAGE = "阵法覆盖：未选将";
const EMPTY_VIEW_ALL_WIDTH = 192;
const EMPTY_VIEW_ALL_HEIGHT = 88;
const SAVE_STATUS_FAILURE_MAX_LINES = 2;
const UNIT_POOL_TOP_BASE_HEIGHT = 104;
const UNIT_POOL_ACTION_WIDTH = 232;
const UNIT_POOL_ACTION_HEIGHT = 88;
const UNIT_POOL_GLYPH_COUNT = 6;
const UNIT_POOL_GLYPH_GAP = 6;
const UNIT_POOL_GLYPH_MIN_SIZE = 44;

const PAGE_PADDING = 16;
const SLOT_GAP = 12;
const SLOT_BASE_HEIGHT = 130;
const ROW_BASE_HEIGHT = 112;
const ROW_ATTR_GAP = 12;
const FILTER_BASE_HEIGHT = 56;
const FILTER_HIT_BASE_HEIGHT = 88;
const NAV_HEIGHT = 110;
const NAV_ITEM_HEIGHT = 92;
const BOTTOM_BAR_BASE_HEIGHT = 104;
const BANNER_BASE_HEIGHT = 104;
const SAVE_BUTTON_WIDTH = 236;
const SAVE_BUTTON_HEIGHT = 88;
const BANNER_BUTTON_WIDTH = 148;
const BANNER_BUTTON_HEIGHT = 88;
const PANEL_BASE_PADDING = 24;

export type LoadoutSaveStatusState = "clean" | "dirty" | "error";
export type LoadoutSaveStatusTone = "success" | "danger";

export function lineHeightFor(theme: UiTheme, size: number): number {
  return Math.round(size * theme.lineHeight);
}

function truncateWithEllipsis(text: string, size: number, maxWidth: number): string {
  if (maxWidth <= 0) return "";
  if (estimateTextWidth(text, size) <= maxWidth) return text;
  const ellipsis = "…";
  let result = "";
  for (const char of text) {
    if (estimateTextWidth(result + char + ellipsis, size) > maxWidth) break;
    result += char;
  }
  return `${result}${ellipsis}`;
}

export function loadoutStateIdForSelection(count: number): string {
  if (count >= 3) return "SCR02-L01";
  if (count === 2) return "SCR02-L02";
  return "SCR02-L03";
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export interface LoadoutRowLayout {
  readonly row: LoadoutGeneralRow;
  readonly rect: Rect;
  readonly selected: boolean;
  readonly leadingRect: Rect;
  readonly mainRect: Rect;
  readonly nameRect: Rect;
  readonly starRect: Rect;
  readonly factionRect: Rect;
  readonly lockTagRect: Rect | null;
  readonly attrsRect: Rect;
  readonly fragmentBarRect: Rect | null;
  readonly fragmentTextRect: Rect | null;
  readonly formationBlockRect: Rect | null;
  readonly formationHitRect: Rect | null;
}

export function computeLoadoutRowLayout(
  theme: UiTheme,
  row: LoadoutGeneralRow,
  rect: Rect,
  activeRowId: string | null = null,
): LoadoutRowLayout {
  const selected = row.id === activeRowId;
  const bodySize = theme.typography.body;
  const captionSize = theme.typography.caption;
  const bodyLh = lineHeightFor(theme, bodySize);
  const captionLh = lineHeightFor(theme, captionSize);
  const leadingSize = 84;
  const leadingRect: Rect = Object.freeze({
    x: rect.x + 16,
    y: rect.y + (rect.height - leadingSize) / 2,
    width: leadingSize,
    height: leadingSize,
  });
  const mainX = leadingRect.x + leadingSize + 16;
  const formationWidth = 216;
  const mainWidth = row.unlocked
    ? rect.x + rect.width - 16 - formationWidth - 12 - mainX
    : rect.x + rect.width - 16 - mainX;
  const mainRect: Rect = Object.freeze({
    x: mainX,
    y: rect.y + 8,
    width: mainWidth,
    height: rect.height - 16,
  });
  const contentHeight = row.unlocked
    ? bodyLh + 4 + captionLh
    : bodyLh + 8 + captionLh;
  const contentTop = rect.y + (rect.height - contentHeight) / 2;
  const nameY = contentTop;
  const nameRect: Rect = Object.freeze({
    x: mainX,
    y: nameY,
    width: Math.min(mainWidth, estimateTextWidth(row.name, bodySize) + 8),
    height: bodyLh,
  });
  const starWidth = estimateTextWidth(row.starText, captionSize);
  const starRect: Rect = Object.freeze({
    x: mainX + estimateTextWidth(row.name, bodySize) + 10,
    y: nameY + (bodyLh - captionLh) / 2,
    width: starWidth,
    height: captionLh,
  });
  const factionWidth = Math.max(40, captionSize * 2);
  const factionRect: Rect = Object.freeze({
    x: starRect.x + starRect.width + 16,
    y: nameY + (bodyLh - captionLh) / 2,
    width: factionWidth,
    height: captionLh,
  });
  const lockTagRect = row.unlocked
    ? null
    : Object.freeze({
        x: factionRect.x + factionRect.width + 8,
        y: nameY + (bodyLh - captionLh) / 2,
        width: Math.max(88, estimateTextWidth("未解锁", captionSize) + 20),
        height: captionLh,
      });
  const attrsRect: Rect = Object.freeze({
    x: mainX,
    y: row.unlocked ? nameY + bodyLh + 4 : nameY + bodyLh + 8,
    width: mainWidth,
    height: captionLh,
  });
  const fragmentRowTop = attrsRect.y;
  const fragmentBarRect = row.unlocked
    ? null
    : Object.freeze({
        x: mainX + estimateTextWidth("碎片 ", captionSize) + 8,
        y: fragmentRowTop + (captionLh - 10) / 2,
        width: Math.min(220, Math.max(40, mainWidth - 180)),
        height: 10,
      });
  const fragmentTextRect = row.unlocked
    ? null
    : Object.freeze({
        x:
          (fragmentBarRect?.x ?? mainX) +
          (fragmentBarRect?.width ?? 0) +
          12,
        y: fragmentRowTop,
        width: 90,
        height: captionLh,
      });
  const formationBlockRect = row.unlocked
    ? Object.freeze({
        x: rect.x + rect.width - 16 - formationWidth,
        y: rect.y + 12,
        width: formationWidth,
        height: rect.height - 24,
      })
    : null;
  const formationHitRect = formationBlockRect
    ? Object.freeze({ ...formationBlockRect })
    : null;
  return Object.freeze({
    row,
    rect,
    selected,
    leadingRect,
    mainRect,
    nameRect,
    starRect,
    factionRect,
    lockTagRect,
    attrsRect,
    fragmentBarRect,
    fragmentTextRect,
    formationBlockRect,
    formationHitRect,
  });
}

export interface LoadoutFilterChipLayout {
  readonly label: string;
  readonly rect: Rect;
  readonly hitRect: Rect;
  readonly selected: boolean;
}

export interface LoadoutEmptyStateLayout {
  readonly text: string;
  readonly textX: number;
  readonly textY: number;
  readonly buttonRect: Rect | null;
}

export interface LoadoutPoolCoverageLine {
  readonly text: string;
  readonly tone: "secondary" | "danger";
}

export interface LoadoutPoolRowLayout {
  readonly index: number;
  readonly rect: Rect;
}

export interface LoadoutLayoutInput {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly slots: readonly (string | null)[];
  readonly selectedSlot: number | null;
  readonly filter: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly issues: readonly LoadoutIssue[];
  readonly saveState?: LoadoutSaveStatusState;
  readonly saveErrorMessage?: string | null;
  readonly scrollOffset?: number;
  readonly unitPoolSummaryText?: string;
  readonly unitPoolCoverage?: readonly LoadoutFormationCoverage[];
  readonly unitPoolEditing?: boolean;
  readonly unitPoolDraftSummaryText?: string;
  readonly unitPoolDraftMessage?: string | null;
  readonly unitPoolDraftMessageTone?: "secondary" | "danger";
  readonly unitPoolOptionCount?: number;
  readonly poolScrollOffset?: number;
}

export interface LoadoutLayout {
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly titleHintText: string;
  readonly titleHintX: number;
  readonly titleHintY: number;
  readonly slotBarRect: Rect;
  readonly slotHeadingX: number;
  readonly slotHeadingY: number;
  readonly slotHintX: number;
  readonly slotHintY: number;
  readonly slotRects: readonly Rect[];
  readonly slotBadges: readonly (Rect | null)[];
  readonly poolBlockRect: Rect;
  readonly poolSelectRect: Rect;
  readonly poolActionRect: Rect;
  readonly poolHeadingX: number;
  readonly poolHeadingY: number;
  readonly poolSummaryText: string;
  readonly poolSummaryX: number;
  readonly poolSummaryY: number;
  readonly poolSelectHintX: number;
  readonly poolSelectHintY: number;
  readonly poolGlyphRects: readonly Rect[];
  readonly poolCoverageX: number;
  readonly poolCoverageY: number;
  readonly poolCoverageLineHeight: number;
  readonly poolCoverageLines: readonly LoadoutPoolCoverageLine[];
  readonly poolHasMissing: boolean;
  readonly poolActionLabel: string;
  readonly poolPanelRect: Rect | null;
  readonly poolPanelListRect: Rect | null;
  readonly poolPanelRows: readonly LoadoutPoolRowLayout[];
  readonly poolCancelButtonRect: Rect | null;
  readonly poolSaveButtonRect: Rect | null;
  readonly poolPanelHeaderX: number;
  readonly poolPanelHeaderY: number;
  readonly poolPanelDraftSummaryX: number;
  readonly poolPanelDraftSummaryY: number;
  readonly poolPanelMessageLines: readonly string[];
  readonly poolPanelMessageTone: "secondary" | "danger";
  readonly poolPanelMessageX: number;
  readonly poolPanelMessageY: number;
  readonly poolPanelMessageLineHeight: number;
  readonly poolPanelScrollIndicatorRect: Rect | null;
  readonly poolPanelMaxScroll: number;
  readonly poolPanelScrollOffset: number;
  readonly poolRowHeight: number;
  readonly filterChips: readonly LoadoutFilterChipLayout[];
  readonly listRect: Rect;
  readonly rows: readonly LoadoutRowLayout[];
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly scrollIndicatorRect: Rect | null;
  readonly emptyState: LoadoutEmptyStateLayout | null;
  readonly slotHeight: number;
  readonly rowHeight: number;
  readonly bannerRect: Rect | null;
  readonly bannerLines: readonly string[];
  readonly bannerLineHeight: number;
  readonly bannerButtonRect: Rect | null;
  readonly bottomBarRect: Rect;
  readonly statusText: string;
  readonly statusX: number;
  readonly statusY: number;
  readonly saveStatusLines: readonly string[];
  readonly saveStatusTone: LoadoutSaveStatusTone;
  readonly saveStatusX: number;
  readonly saveStatusY: number;
  readonly saveStatusLineHeight: number;
  readonly saveButtonRect: Rect;
  readonly navRect: Rect;
  readonly navItems: readonly {
    readonly id: string;
    readonly label: string;
    readonly rect: Rect;
  }[];
}

export function resolveSaveStatus(
  dirty: boolean,
  errorMessage: string | null | undefined,
): {
  readonly state: LoadoutSaveStatusState;
  readonly text: string;
  readonly tone: LoadoutSaveStatusTone;
} {
  if (errorMessage !== null && errorMessage !== undefined) {
    return {
      state: "error",
      text: `${LOADOUT_SAVE_STATUS_ERROR_PREFIX}${errorMessage}`,
      tone: "danger",
    };
  }
  if (dirty) {
    return {
      state: "dirty",
      text: LOADOUT_SAVE_STATUS_DIRTY,
      tone: "danger",
    };
  }
  return {
    state: "clean",
    text: LOADOUT_SAVE_STATUS_CLEAN,
    tone: "success",
  };
}

export function computeLoadoutLayout(
  theme: UiTheme,
  input: LoadoutLayoutInput,
): LoadoutLayout {
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const microLh = lineHeightFor(theme, typo.micro);
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: input.capsule,
    hasBack: false,
    centerTitle: true,
    title: LOADOUT_TITLE,
  });
  const selectedCount = input.slots.filter((entry) => entry !== null).length;
  const titleHintText = `出战 ${selectedCount} 位武将`;
  const titleHintX = titleBar.rightLimit - 8;
  const titleHintY = titleBar.contentTop + titleBar.barHeight / 2;

  const contentX = PAGE_PADDING;
  const contentWidth = LOGICAL_WIDTH - PAGE_PADDING * 2;
  const slotHeight = Math.max(
    SLOT_BASE_HEIGHT,
    20 + bodyLh + 6 + microLh + 16,
  );
  const rowHeight = Math.max(
    ROW_BASE_HEIGHT,
    84 + 24,
    12 + bodyLh + 4 + captionLh + 12,
  );
  const filterVisualHeight = Math.max(FILTER_BASE_HEIGHT, bodyLh + 20);
  const filterHitHeight = Math.max(
    FILTER_HIT_BASE_HEIGHT,
    filterVisualHeight + 32,
  );
  const badgeWidth = estimateTextWidth(LOADOUT_SLOT_BADGE, typo.micro) + 16;
  const badgeHeight = microLh + 6;
  const headingRowHeight = Math.max(
    44,
    bodyLh + 6,
    bodyLh + badgeHeight + 12,
  );

  const slotBarTop = titleBar.totalHeight + 8;
  const slotHeadingY = slotBarTop + headingRowHeight / 2;
  const slotHintY = slotBarTop + headingRowHeight / 2;
  const slotRectsTop = slotBarTop + headingRowHeight;
  const slotCount = Math.max(1, input.slots.length);
  const slotWidth = (contentWidth - SLOT_GAP * (slotCount - 1)) / slotCount;
  const slotRects: Rect[] = [];
  for (let index = 0; index < slotCount; index += 1) {
    slotRects.push(
      Object.freeze({
        x: contentX + index * (slotWidth + SLOT_GAP),
        y: slotRectsTop,
        width: slotWidth,
        height: slotHeight,
      }),
    );
  }
  const slotBadges: Array<Rect | null> = slotRects.map((rect, index) => {
    if (input.selectedSlot === null || index !== input.selectedSlot) return null;
    return Object.freeze({
      x: rect.x + (rect.width - badgeWidth) / 2,
      y: rect.y - badgeHeight / 2,
      width: badgeWidth,
      height: badgeHeight,
    });
  });
  const slotBarRect: Rect = Object.freeze({
    x: contentX,
    y: slotBarTop,
    width: contentWidth,
    height: headingRowHeight + slotHeight,
  });

  const coverageInput = input.unitPoolCoverage ?? [];
  const poolHasMissing = coverageInput.some(
    (entry) =>
      entry.missingTags.length > 0 ||
      (entry.missingUnitIds?.length ?? 0) > 0,
  );
  const missingTagSet = new Set<string>();
  for (const entry of coverageInput) {
    for (const tag of entry.missingTags) missingTagSet.add(tag);
    for (const name of entry.missingUnitNames ?? []) missingTagSet.add(name);
  }
  const coverageSummary =
    coverageInput.length === 0
      ? LOADOUT_UNIT_POOL_EMPTY_COVERAGE
      : poolHasMissing
        ? `阵法缺：${Array.from(missingTagSet).join("、")}`
        : `阵法覆盖：${coverageInput.length} 阵均满足`;
  const poolCoverageLines: readonly LoadoutPoolCoverageLine[] = Object.freeze(
    wrapTextLines(
      coverageSummary,
      typo.caption,
      Math.max(40, contentWidth - 32),
      2,
    ).map((text) =>
      Object.freeze({
        text,
        tone: poolHasMissing
          ? ("danger" as const)
          : ("secondary" as const),
      }),
    ),
  );
  const poolGlyphSize = Math.max(
    UNIT_POOL_GLYPH_MIN_SIZE,
    Math.round(typo.glyphGeneral + 14),
  );
  const poolTopHeight = Math.max(
    UNIT_POOL_TOP_BASE_HEIGHT,
    8 + bodyLh + 6 + poolGlyphSize + 8,
  );
  const poolBlockHeight =
    poolTopHeight +
    (poolCoverageLines.length > 0
      ? poolCoverageLines.length * captionLh + 8
      : 0);
  const poolBlockRect: Rect = Object.freeze({
    x: contentX,
    y: slotRectsTop + slotHeight + 14,
    width: contentWidth,
    height: poolBlockHeight,
  });
  const poolActionRect: Rect = Object.freeze({
    x: poolBlockRect.x + poolBlockRect.width - 12 - UNIT_POOL_ACTION_WIDTH,
    y: poolBlockRect.y + 8,
    width: UNIT_POOL_ACTION_WIDTH,
    height: UNIT_POOL_ACTION_HEIGHT,
  });
  const poolSelectRect: Rect = Object.freeze({
    x: poolBlockRect.x,
    y: poolBlockRect.y,
    width: Math.max(0, poolActionRect.x - poolBlockRect.x - 8),
    height: poolBlockRect.height,
  });
  const poolHeadingX = poolBlockRect.x + 16;
  const poolHeadingY = poolBlockRect.y + 8 + bodyLh / 2;
  const poolSummaryText = input.unitPoolSummaryText ?? "6/6";
  const poolSummaryX =
    poolHeadingX +
    estimateTextWidth(LOADOUT_UNIT_POOL_HEADING, typo.body) +
    12;
  const poolSummaryY = poolHeadingY;
  const poolSelectHintX =
    poolSummaryX +
    estimateTextWidth(poolSummaryText, typo.caption) +
    10;
  const poolSelectHintY = poolHeadingY;
  const poolGlyphY = poolBlockRect.y + 8 + bodyLh + 6;
  const poolGlyphRects: Rect[] = [];
  for (let index = 0; index < UNIT_POOL_GLYPH_COUNT; index += 1) {
    poolGlyphRects.push(
      Object.freeze({
        x: poolBlockRect.x + 16 + index * (poolGlyphSize + UNIT_POOL_GLYPH_GAP),
        y: poolGlyphY,
        width: poolGlyphSize,
        height: poolGlyphSize,
      }),
    );
  }
  const poolCoverageX = poolBlockRect.x + 16;
  const poolCoverageY = poolBlockRect.y + poolTopHeight + 4;
  const poolActionLabel = poolHasMissing
    ? LOADOUT_UNIT_POOL_FILL_LABEL
    : LOADOUT_UNIT_POOL_SELECT_LABEL;

  const filterTop = poolBlockRect.y + poolBlockRect.height + 14;
  const filterChips: LoadoutFilterChipLayout[] = [];
  const chipGap = 10;
  const chipWidth =
    (contentWidth - chipGap * (LOADOUT_FILTERS.length - 1)) /
    LOADOUT_FILTERS.length;
  for (let index = 0; index < LOADOUT_FILTERS.length; index += 1) {
    const label = LOADOUT_FILTERS[index];
    const rect: Rect = Object.freeze({
      x: contentX + index * (chipWidth + chipGap),
      y: filterTop,
      width: chipWidth,
      height: filterVisualHeight,
    });
    filterChips.push(
      Object.freeze({
        label,
        rect,
        hitRect: Object.freeze({
          x: rect.x,
          y: rect.y - (filterHitHeight - filterVisualHeight) / 2,
          width: rect.width,
          height: filterHitHeight,
        }),
        selected: label === input.filter,
      }),
    );
  }

  const listTop = filterTop + filterVisualHeight + 20;
  const navRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - NAV_HEIGHT,
    width: LOGICAL_WIDTH,
    height: NAV_HEIGHT,
  });

  const saveButtonX = contentX + contentWidth - SAVE_BUTTON_WIDTH;
  const saveStatusX = contentX;
  const saveStatusWidth = saveButtonX - 16 - 12 - saveStatusX;
  const saveStatus = resolveSaveStatus(
    input.saveState === "dirty" || input.saveState === "error",
    input.saveState === "error" ? input.saveErrorMessage ?? "" : null,
  );
  const saveStatusLines = Object.freeze(
    wrapTextLines(
      saveStatus.text,
      typo.caption,
      Math.max(40, saveStatusWidth),
      SAVE_STATUS_FAILURE_MAX_LINES,
    ),
  );
  const bottomBarHeight = Math.max(
    BOTTOM_BAR_BASE_HEIGHT,
    16 + bodyLh + 4 + saveStatusLines.length * captionLh + 16,
  );
  const bottomBarRect: Rect = Object.freeze({
    x: 0,
    y: navRect.y - bottomBarHeight,
    width: LOGICAL_WIDTH,
    height: bottomBarHeight,
  });

  let bannerRect: Rect | null = null;
  let bannerLines: readonly string[] = Object.freeze([]);
  let bannerButtonRect: Rect | null = null;
  if (input.issues.length > 0) {
    const bannerX = contentX;
    const bannerWidth = contentWidth;
    const buttonX = bannerX + bannerWidth - 16 - BANNER_BUTTON_WIDTH;
    const textWidth = buttonX - (bannerX + 20) - 12;
    const message = `缺项：${input.issues.map((issue) => issue.message).join("；")}`;
    bannerLines = Object.freeze(
      wrapTextLines(message, typo.caption, Math.max(40, textWidth), 2),
    );
    const bannerHeight = Math.max(
      BANNER_BASE_HEIGHT,
      16 + bannerLines.length * captionLh + 16,
    );
    const bannerY = bottomBarRect.y - bannerHeight - 8;
    bannerRect = Object.freeze({
      x: bannerX,
      y: bannerY,
      width: bannerWidth,
      height: bannerHeight,
    });
    bannerButtonRect = Object.freeze({
      x: buttonX,
      y: bannerRect.y + (bannerRect.height - BANNER_BUTTON_HEIGHT) / 2,
      width: BANNER_BUTTON_WIDTH,
      height: BANNER_BUTTON_HEIGHT,
    });
  }
  const listBottom = (bannerRect ? bannerRect.y : bottomBarRect.y) - 8;
  const listRect: Rect = Object.freeze({
    x: contentX,
    y: listTop,
    width: contentWidth,
    height: Math.max(0, listBottom - listTop),
  });

  let poolPanelRect: Rect | null = null;
  let poolPanelListRect: Rect | null = null;
  let poolCancelButtonRect: Rect | null = null;
  let poolSaveButtonRect: Rect | null = null;
  let poolPanelMessageLines: readonly string[] = Object.freeze([]);
  const poolPanelMessageTone = input.unitPoolDraftMessageTone ?? "secondary";
  let poolPanelMessageY = listBottom;
  let poolPanelScrollIndicatorRect: Rect | null = null;
  let poolPanelMaxScroll = 0;
  let poolPanelScrollOffset = 0;
  const poolRowHeight = Math.max(
    88,
    12 + bodyLh + 4 + captionLh + 12,
  );
  const poolPanelRows: LoadoutPoolRowLayout[] = [];
  let poolPanelHeaderX = contentX + 12;
  let poolPanelHeaderY = filterTop;
  let poolPanelDraftSummaryX = contentX + contentWidth - 12;
  let poolPanelDraftSummaryY = filterTop;
  if (input.unitPoolEditing === true) {
    poolPanelRect = Object.freeze({
      x: contentX,
      y: poolBlockRect.y,
      width: contentWidth,
      height: Math.max(0, navRect.y - poolBlockRect.y),
    });
    poolPanelHeaderX = poolPanelRect.x + 12;
    poolPanelHeaderY = poolPanelRect.y + 12 + bodyLh / 2;
    poolPanelDraftSummaryX =
      poolPanelRect.x + poolPanelRect.width - 12;
    poolPanelDraftSummaryY = poolPanelHeaderY;
    const message = input.unitPoolDraftMessage ?? "";
    poolPanelMessageLines = Object.freeze(
      message.length > 0
        ? wrapTextLines(
            message,
            typo.caption,
            Math.max(40, poolPanelRect.width - 24),
            3,
          )
        : [],
    );
    poolPanelMessageY = poolPanelRect.y + 12 + bodyLh + 4;
    const actionsY = poolPanelRect.y + poolPanelRect.height - 12 - 88;
    const actionGap = 12;
    const actionWidth =
      (poolPanelRect.width - 24 - actionGap) / 2;
    poolCancelButtonRect = Object.freeze({
      x: poolPanelRect.x + 12,
      y: actionsY,
      width: actionWidth,
      height: 88,
    });
    poolSaveButtonRect = Object.freeze({
      x: poolCancelButtonRect.x + actionWidth + actionGap,
      y: actionsY,
      width: actionWidth,
      height: 88,
    });
    const messageHeight = poolPanelMessageLines.length * captionLh;
    const listTopForPanel =
      poolPanelMessageLines.length > 0
        ? poolPanelMessageY + messageHeight + 8
        : poolPanelRect.y + 12 + bodyLh + 8;
    const listBottomForPanel = actionsY - 8;
    poolPanelListRect = Object.freeze({
      x: poolPanelRect.x + 12,
      y: listTopForPanel,
      width: poolPanelRect.width - 24,
      height: Math.max(0, listBottomForPanel - listTopForPanel),
    });
    const optionCount = Math.max(
      0,
      Math.floor(input.unitPoolOptionCount ?? 9),
    );
    const contentHeight = optionCount * poolRowHeight;
    poolPanelMaxScroll = Math.max(
      0,
      contentHeight - poolPanelListRect.height,
    );
    const rawPoolScroll = input.poolScrollOffset ?? 0;
    poolPanelScrollOffset = Math.min(
      poolPanelMaxScroll,
      Math.max(0, Number.isFinite(rawPoolScroll) ? rawPoolScroll : 0),
    );
    const firstVisible = Math.max(
      0,
      Math.floor(poolPanelScrollOffset / poolRowHeight),
    );
    const rowOffset =
      poolPanelScrollOffset - firstVisible * poolRowHeight;
    const visibleCount =
      poolPanelListRect.height <= 0
        ? 0
        : Math.min(
            Math.ceil(
              (poolPanelListRect.height + rowOffset) / poolRowHeight,
            ),
            optionCount - firstVisible,
          );
    for (let offset = 0; offset < visibleCount; offset += 1) {
      const index = firstVisible + offset;
      poolPanelRows.push(
        Object.freeze({
          index,
          rect: Object.freeze({
            x: poolPanelListRect.x,
            y: poolPanelListRect.y + offset * poolRowHeight - rowOffset,
            width: poolPanelListRect.width,
            height: Math.max(88, poolRowHeight - 8),
          }),
        }),
      );
    }
    if (poolPanelMaxScroll > 0 && poolPanelListRect.height > 0) {
      const thumbHeight = Math.max(
        32,
        (poolPanelListRect.height * poolPanelListRect.height) /
          Math.max(1, contentHeight),
      );
      const thumbY =
        poolPanelListRect.y +
        (poolPanelScrollOffset / poolPanelMaxScroll) *
          Math.max(0, poolPanelListRect.height - thumbHeight);
      poolPanelScrollIndicatorRect = Object.freeze({
        x: poolPanelListRect.x + poolPanelListRect.width - 4,
        y: thumbY,
        width: 4,
        height: Math.min(poolPanelListRect.height, thumbHeight),
      });
    }
  }

  const activeRowId =
    input.selectedSlot === null
      ? null
      : input.slots[input.selectedSlot] ?? null;
  const rowLayouts: LoadoutRowLayout[] = [];
  const contentHeight = input.rows.length * rowHeight;
  const maxScroll = Math.max(0, contentHeight - listRect.height);
  const rawScroll = input.scrollOffset ?? 0;
  const scrollOffset = Math.min(
    maxScroll,
    Math.max(0, Number.isFinite(rawScroll) ? rawScroll : 0),
  );
  const firstVisibleRow = Math.max(0, Math.floor(scrollOffset / rowHeight));
  const rowOffset = scrollOffset - firstVisibleRow * rowHeight;
  // Include the partially visible row at the bottom edge; otherwise the
  // last full row count leaves a shifting blank strip while scrolling.
  const visibleCount =
    listRect.height <= 0
      ? 0
      : Math.min(
          Math.ceil((listRect.height + rowOffset) / rowHeight),
          input.rows.length - firstVisibleRow,
        );
  for (let offset = 0; offset < visibleCount; offset += 1) {
    const index = firstVisibleRow + offset;
    const rect: Rect = Object.freeze({
      x: contentX,
      y: listRect.y + offset * rowHeight - rowOffset,
      width: contentWidth,
      height: rowHeight,
    });
    rowLayouts.push(
      computeLoadoutRowLayout(theme, input.rows[index], rect, activeRowId),
    );
  }
  let scrollIndicatorRect: Rect | null = null;
  if (maxScroll > 0 && listRect.height > 0) {
    const thumbHeight = Math.max(
      32,
      (listRect.height * listRect.height) / Math.max(1, contentHeight),
    );
    const thumbY =
      listRect.y +
      (scrollOffset / maxScroll) * Math.max(0, listRect.height - thumbHeight);
    scrollIndicatorRect = Object.freeze({
      x: listRect.x + listRect.width - 4,
      y: thumbY,
      width: 4,
      height: Math.min(listRect.height, thumbHeight),
    });
  }

  let emptyState: LoadoutEmptyStateLayout | null = null;
  if (input.rows.length === 0) {
    const showViewAll = input.filter !== "全部";
    const text = showViewAll ? LOADOUT_EMPTY_FACTION : LOADOUT_EMPTY_ALL;
    const blockHeight = bodyLh + (showViewAll ? 16 + EMPTY_VIEW_ALL_HEIGHT : 0);
    const top = listRect.y + Math.max(0, (listRect.height - blockHeight) / 2);
    const buttonRect = showViewAll
      ? Object.freeze({
          x: (LOGICAL_WIDTH - EMPTY_VIEW_ALL_WIDTH) / 2,
          y: top + bodyLh + 16,
          width: EMPTY_VIEW_ALL_WIDTH,
          height: EMPTY_VIEW_ALL_HEIGHT,
        })
      : null;
    emptyState = Object.freeze({
      text,
      textX: LOGICAL_WIDTH / 2,
      textY: top,
      buttonRect,
    });
  }

  const selectedCountForStatus = selectedCount;
  const maxSelected = input.slots.length;
  const missing = Math.max(0, maxSelected - selectedCountForStatus);
  const statusText =
    missing > 0
      ? `已选 ${selectedCountForStatus} 名 · 可再上 ${missing} 名`
      : `已选 ${selectedCountForStatus} 名武将`;
  const saveButtonRect: Rect = Object.freeze({
    x: saveButtonX,
    y: bottomBarRect.y + (bottomBarHeight - SAVE_BUTTON_HEIGHT) / 2,
    width: SAVE_BUTTON_WIDTH,
    height: SAVE_BUTTON_HEIGHT,
  });
  const navItems = [];
  const navWidth = (contentWidth - 24) / 3;
  for (let index = 0; index < LOADOUT_NAV_ITEMS.length; index += 1) {
    const item = LOADOUT_NAV_ITEMS[index];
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
    titleHintText,
    titleHintX,
    titleHintY,
    slotBarRect,
    slotHeadingX: contentX,
    slotHeadingY,
    slotHintX: contentX + contentWidth,
    slotHintY,
    slotRects: Object.freeze(slotRects),
    slotBadges: Object.freeze(slotBadges),
    poolBlockRect,
    poolSelectRect,
    poolActionRect,
    poolHeadingX,
    poolHeadingY,
    poolSummaryText,
    poolSummaryX,
    poolSummaryY,
    poolSelectHintX,
    poolSelectHintY,
    poolGlyphRects: Object.freeze(poolGlyphRects),
    poolCoverageX,
    poolCoverageY,
    poolCoverageLineHeight: captionLh,
    poolCoverageLines: Object.freeze(poolCoverageLines),
    poolHasMissing,
    poolActionLabel,
    poolPanelRect,
    poolPanelListRect,
    poolPanelRows: Object.freeze(poolPanelRows),
    poolCancelButtonRect,
    poolSaveButtonRect,
    poolPanelHeaderX,
    poolPanelHeaderY,
    poolPanelDraftSummaryX,
    poolPanelDraftSummaryY,
    poolPanelMessageLines,
    poolPanelMessageTone,
    poolPanelMessageX: contentX + 12,
    poolPanelMessageY,
    poolPanelMessageLineHeight: captionLh,
    poolPanelScrollIndicatorRect,
    poolPanelMaxScroll,
    poolPanelScrollOffset,
    poolRowHeight,
    filterChips: Object.freeze(filterChips),
    listRect,
    rows: Object.freeze(rowLayouts),
    maxScroll,
    scrollOffset,
    scrollIndicatorRect,
    emptyState,
    slotHeight,
    rowHeight,
    bannerRect,
    bannerLines,
    bannerLineHeight: captionLh,
    bannerButtonRect,
    bottomBarRect,
    statusText,
    statusX: contentX,
    statusY: bottomBarRect.y + 16 + bodyLh / 2,
    saveStatusLines,
    saveStatusTone: saveStatus.tone,
    saveStatusX,
    saveStatusY: bottomBarRect.y + 16 + bodyLh + 4,
    saveStatusLineHeight: captionLh,
    saveButtonRect,
    navRect,
    navItems: Object.freeze(navItems),
  });
}

export interface LoadoutDetailOptionButton {
  readonly slot: LoadoutEquipmentSlot;
  readonly option: LoadoutEquipmentOption;
  readonly rect: Rect;
}

export interface LoadoutDetailLayoutOptions {
  readonly logicalHeight?: number;
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly scrollOffset?: number;
}

export interface LoadoutDetailMetricLayout {
  readonly label: string;
  readonly value: string;
  readonly rect: Rect;
}

export interface LoadoutDetailChipLayout {
  readonly label: string;
  readonly rect: Rect;
}

export interface LoadoutDetailLayout {
  readonly detail: GeneralDetailView;
  readonly stateId: string;
  readonly panelRect: Rect;
  readonly cardRect: Rect;
  readonly maxHeight: number;
  readonly naturalHeight: number;
  readonly contentHeight: number;
  readonly viewportRect: Rect;
  readonly headerRect: Rect;
  readonly footerRect: Rect;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly subtitleX: number;
  readonly subtitleY: number;
  readonly subtitleFontSize: number;
  readonly closeHitRect: Rect;
  readonly closeVisualRect: Rect;
  readonly infoTop: number;
  readonly metricTiles: readonly LoadoutDetailMetricLayout[];
  readonly nameRecipeLabel: string;
  readonly nameRecipeX: number;
  readonly nameRecipeY: number;
  readonly nameRecipeChips: readonly LoadoutDetailChipLayout[];
  readonly lockedNote: string | null;
  readonly lockedNoteX: number;
  readonly lockedNoteY: number;
  readonly formationCardRect: Rect;
  readonly formationCardLabel: string;
  readonly formationCardLabelX: number;
  readonly formationCardLabelY: number;
  readonly formationCardTitle: string;
  readonly formationCardTitleX: number;
  readonly formationCardTitleY: number;
  readonly formationCardBodyLines: readonly string[];
  readonly formationCardBodyX: number;
  readonly formationCardBodyTop: number;
  readonly formationCardBodyLineHeight: number;
  readonly equipmentSections: readonly {
    readonly slot: LoadoutEquipmentSlot;
    readonly label: string;
    readonly labelY: number;
    readonly options: readonly LoadoutDetailOptionButton[];
  }[];
  readonly removeButtonRect: Rect | null;
  readonly closeButtonRect: Rect;
  readonly logicalHeight: number;
}

const DETAIL_OPTION_GAP = 12;
const DETAIL_OPTION_COLS = 2;
const DETAIL_BUTTON_HEIGHT = 88;
const DETAIL_BUTTON_WIDTH = 180;
const PANEL_CLOSE_HIT = 88;
const PANEL_CLOSE_VISUAL = 56;
const DETAIL_METRIC_COLUMNS = 4;
const DETAIL_GRID_GAP = 10;
const DETAIL_CARD_PADDING_Y = 10;
const DETAIL_CARD_CONTENT_X = 14;
const DETAIL_CHIP_GAP = 8;

export function detailOptionSublabel(option: LoadoutEquipmentOption): string {
  if (option.selectable) {
    return `${option.effectText} · ${option.equippedHere ? "当前" : "可装备"}`;
  }
  if (option.locked) return `未解锁（碎片 ${option.fragmentText}）`;
  if (option.equippedByOtherName) {
    return `已被${option.equippedByOtherName}装备`;
  }
  return option.reason ?? "不可用";
}

function wrapFormationBodyLines(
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

export function computeLoadoutDetailLayout(
  theme: UiTheme,
  detail: GeneralDetailView,
  optionsInput: LoadoutDetailLayoutOptions | number = {},
): LoadoutDetailLayout {
  const options: LoadoutDetailLayoutOptions =
    typeof optionsInput === "number"
      ? { logicalHeight: optionsInput }
      : optionsInput;
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const h3Lh = lineHeightFor(theme, typo.h3);
  const titleLh = lineHeightFor(theme, typo.h2);
  const paddingX = PANEL_BASE_PADDING;
  const innerWidth = LOGICAL_WIDTH - paddingX * 2;
  const headerPadTop = 16;
  const headerHeight = headerPadTop + titleLh + 2 + captionLh + 12;
  const footerHeight = 12 + DETAIL_BUTTON_HEIGHT + safeBottom + 16;
  const contentPadTop = 12;
  const contentPadBottom = 16;
  let relY = contentPadTop;

  const metricSpecs: Array<{ label: string; value: string }> = [
    { label: "生命", value: String(detail.general.hp) },
    { label: "攻击", value: String(detail.general.attack) },
    { label: "防御", value: String(detail.general.defense) },
    { label: "兵力", value: String(detail.troops) },
  ];
  const metricWidth =
    (innerWidth - DETAIL_GRID_GAP * (metricSpecs.length - 1)) /
    metricSpecs.length;
  const metricHeight = Math.max(
    76,
    DETAIL_CARD_PADDING_Y +
      captionLh +
      2 +
      bodyLh +
      DETAIL_CARD_PADDING_Y,
  );
  const metricRelTop = relY;
  const metricTilesRelative = metricSpecs.map((spec, index) => ({
    label: spec.label,
    value: spec.value,
    relRect: Object.freeze({
      x: paddingX + index * (metricWidth + DETAIL_GRID_GAP),
      y: metricRelTop,
      width: metricWidth,
      height: metricHeight,
    }),
  }));
  relY += metricHeight + 12;

  const nameRecipeLabel = `姓名配方 · 阵营：${detail.faction}`;
  const nameRecipeRelTop = relY;
  const chipHeight = captionLh + 10;
  const chipLabels =
    detail.nameGlyphs.length > 0
      ? detail.nameGlyphs
      : Array.from(detail.general.name);
  const chipRelRects: Array<{ label: string; relRect: Rect }> = [];
  {
    let cursor = 0;
    let row = 0;
    for (const label of chipLabels) {
      const width = Math.min(
        innerWidth,
        estimateTextWidth(label, typo.caption) + 24,
      );
      if (cursor > 0 && cursor + width > innerWidth) {
        row += 1;
        cursor = 0;
      }
      chipRelRects.push({
        label,
        relRect: Object.freeze({
          x: paddingX + cursor,
          y:
            nameRecipeRelTop +
            captionLh +
            6 +
            row * (chipHeight + DETAIL_CHIP_GAP),
          width,
          height: chipHeight,
        }),
      });
      cursor += width + DETAIL_CHIP_GAP;
    }
    const rows = Math.max(1, row + 1);
    relY +=
      captionLh +
      6 +
      rows * chipHeight +
      Math.max(0, rows - 1) * DETAIL_CHIP_GAP +
      10;
  }

  let lockedNote: string | null = null;
  let lockedNoteRelTop: number | null = null;
  if (!detail.unlocked) {
    lockedNote = `未解锁 · 碎片 ${detail.fragmentText}`;
    lockedNoteRelTop = relY;
    relY += captionLh + 10;
  }

  const formationName = detail.formation?.name ?? detail.general.formationName;
  const formationBody = detail.formation?.bonusText ?? "";
  const formationBodyWidth = Math.max(
    80,
    innerWidth - DETAIL_CARD_CONTENT_X * 2 - 12,
  );
  const formationBodyLines = Object.freeze(
    wrapFormationBodyLines(formationBody, typo.body, formationBodyWidth),
  );
  const formationCardHeight = Math.max(
    88,
    DETAIL_CARD_PADDING_Y * 2 +
      captionLh +
      4 +
      h3Lh +
      (formationBodyLines.length > 0
        ? 6 + formationBodyLines.length * bodyLh
        : 0),
  );
  const formationCardRelTop = relY;
  relY += formationCardHeight + 16;

  const optionWidth = (innerWidth - DETAIL_OPTION_GAP) / DETAIL_OPTION_COLS;
  const allOptions: LoadoutEquipmentOption[] = [
    ...detail.weaponOptions,
    ...detail.armorOptions,
  ];
  let maxSublabelLines = 1;
  for (const option of allOptions) {
    const lines = wrapTextLines(
      detailOptionSublabel(option),
      typo.caption,
      Math.max(20, optionWidth - 16),
      2,
    );
    maxSublabelLines = Math.max(maxSublabelLines, lines.length);
  }
  const optionHeight = Math.max(
    96,
    12 + bodyLh + maxSublabelLines * captionLh + 12,
  );

  const sectionInputs: Array<{
    slot: LoadoutEquipmentSlot;
    label: string;
    options: readonly LoadoutEquipmentOption[];
  }> = [
    { slot: "weapon", label: "武器", options: detail.weaponOptions },
    { slot: "armor", label: "盔甲", options: detail.armorOptions },
  ];
  const relativeSections: Array<{
    slot: LoadoutEquipmentSlot;
    label: string;
    labelRelY: number;
    options: Array<{
      slot: LoadoutEquipmentSlot;
      option: LoadoutEquipmentOption;
      relRect: Rect;
    }>;
  }> = [];
  for (const section of sectionInputs) {
    const labelRelY = relY;
    relY += bodyLh + 8;
    const optionRects: Array<{
      slot: LoadoutEquipmentSlot;
      option: LoadoutEquipmentOption;
      relRect: Rect;
    }> = [];
    for (let index = 0; index < section.options.length; index += 1) {
      const rowIndex = Math.floor(index / DETAIL_OPTION_COLS);
      const col = index % DETAIL_OPTION_COLS;
      optionRects.push({
        slot: section.slot,
        option: section.options[index],
        relRect: Object.freeze({
          x: paddingX + col * (optionWidth + DETAIL_OPTION_GAP),
          y: relY + rowIndex * (optionHeight + DETAIL_OPTION_GAP),
          width: optionWidth,
          height: optionHeight,
        }),
      });
    }
    const rows = Math.ceil(section.options.length / DETAIL_OPTION_COLS);
    relY +=
      rows * optionHeight +
      Math.max(0, rows - 1) * DETAIL_OPTION_GAP +
      16;
    relativeSections.push({
      slot: section.slot,
      label: section.label,
      labelRelY,
      options: optionRects,
    });
  }
  const contentHeight = relY + contentPadBottom;

  const maxHeight = logicalHeight - safeTop - 32;
  const naturalHeight = headerHeight + contentHeight + footerHeight;
  const panelHeight = Math.min(naturalHeight, Math.max(0, maxHeight));
  const panelTop = logicalHeight - panelHeight;
  const viewportRect: Rect = Object.freeze({
    x: 0,
    y: panelTop + headerHeight,
    width: LOGICAL_WIDTH,
    height: Math.max(0, panelHeight - headerHeight - footerHeight),
  });
  const maxScroll = Math.max(0, contentHeight - viewportRect.height);
  const rawOffset = options.scrollOffset ?? 0;
  const scrollOffset = Math.min(
    maxScroll,
    Math.max(0, Number.isFinite(rawOffset) ? rawOffset : 0),
  );
  const contentAbsTop = viewportRect.y - scrollOffset;
  const footerTop = panelTop + panelHeight - footerHeight;

  const headerRect: Rect = Object.freeze({
    x: 0,
    y: panelTop,
    width: LOGICAL_WIDTH,
    height: headerHeight,
  });
  const footerRect: Rect = Object.freeze({
    x: 0,
    y: footerTop,
    width: LOGICAL_WIDTH,
    height: footerHeight,
  });
  const panelRect: Rect = Object.freeze({
    x: 0,
    y: panelTop,
    width: LOGICAL_WIDTH,
    height: panelHeight,
  });
  const closeHitRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - 12 - PANEL_CLOSE_HIT,
    y: panelTop + 4,
    width: PANEL_CLOSE_HIT,
    height: PANEL_CLOSE_HIT,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: closeHitRect.x + (PANEL_CLOSE_HIT - PANEL_CLOSE_VISUAL) / 2,
    y: closeHitRect.y + (PANEL_CLOSE_HIT - PANEL_CLOSE_VISUAL) / 2,
    width: PANEL_CLOSE_VISUAL,
    height: PANEL_CLOSE_VISUAL,
  });
  const footerButtonY = footerTop + 12;
  const closeButtonRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - paddingX - DETAIL_BUTTON_WIDTH,
    y: footerButtonY,
    width: DETAIL_BUTTON_WIDTH,
    height: DETAIL_BUTTON_HEIGHT,
  });
  const removeButtonRect = detail.selected
    ? Object.freeze({
        x: paddingX,
        y: footerButtonY,
        width: DETAIL_BUTTON_WIDTH,
        height: DETAIL_BUTTON_HEIGHT,
      })
    : null;

  const equipmentSections = relativeSections.map((section) =>
    Object.freeze({
      slot: section.slot,
      label: section.label,
      labelY: contentAbsTop + section.labelRelY,
      options: Object.freeze(
        section.options.map((button) =>
          Object.freeze({
            slot: button.slot,
            option: button.option,
            rect: Object.freeze({
              x: button.relRect.x,
              y: contentAbsTop + button.relRect.y,
              width: button.relRect.width,
              height: button.relRect.height,
            }),
          }),
        ),
      ),
    }),
  );

  const metricTiles = metricTilesRelative.map((metric) =>
    Object.freeze({
      label: metric.label,
      value: metric.value,
      rect: Object.freeze({
        x: metric.relRect.x,
        y: contentAbsTop + metric.relRect.y,
        width: metric.relRect.width,
        height: metric.relRect.height,
      }),
    }),
  );
  const nameRecipeChips = chipRelRects.map((chip) =>
    Object.freeze({
      label: chip.label,
      rect: Object.freeze({
        x: chip.relRect.x,
        y: contentAbsTop + chip.relRect.y,
        width: chip.relRect.width,
        height: chip.relRect.height,
      }),
    }),
  );

  return Object.freeze({
    detail,
    stateId: detail.selected ? "SCR02-L06" : detail.unlocked ? "SCR02-L01" : "SCR02-L04",
    panelRect,
    cardRect: panelRect,
    maxHeight,
    naturalHeight,
    contentHeight,
    viewportRect,
    headerRect,
    footerRect,
    scrollOffset,
    maxScroll,
    titleX: paddingX,
    titleY: panelTop + headerPadTop,
    titleFontSize: typo.h2,
    subtitleX: paddingX,
    subtitleY: panelTop + headerPadTop + titleLh + 2,
    subtitleFontSize: typo.caption,
    closeHitRect,
    closeVisualRect,
    infoTop: contentAbsTop + metricRelTop,
    metricTiles: Object.freeze(metricTiles),
    nameRecipeLabel,
    nameRecipeX: paddingX,
    nameRecipeY: contentAbsTop + nameRecipeRelTop,
    nameRecipeChips: Object.freeze(nameRecipeChips),
    lockedNote,
    lockedNoteX: paddingX,
    lockedNoteY:
      lockedNoteRelTop === null ? 0 : contentAbsTop + lockedNoteRelTop,
    formationCardRect: Object.freeze({
      x: paddingX,
      y: contentAbsTop + formationCardRelTop,
      width: innerWidth,
      height: formationCardHeight,
    }),
    formationCardLabel: "领阵阵法",
    formationCardLabelX: paddingX + DETAIL_CARD_CONTENT_X,
    formationCardLabelY:
      contentAbsTop + formationCardRelTop + DETAIL_CARD_PADDING_Y,
    formationCardTitle: formationName,
    formationCardTitleX: paddingX + DETAIL_CARD_CONTENT_X,
    formationCardTitleY:
      contentAbsTop +
      formationCardRelTop +
      DETAIL_CARD_PADDING_Y +
      captionLh +
      4,
    formationCardBodyLines: formationBodyLines,
    formationCardBodyX: paddingX + DETAIL_CARD_CONTENT_X,
    formationCardBodyTop:
      contentAbsTop +
      formationCardRelTop +
      DETAIL_CARD_PADDING_Y +
      captionLh +
      4 +
      h3Lh +
      (formationBodyLines.length > 0 ? 6 : 0),
    formationCardBodyLineHeight: bodyLh,
    equipmentSections: Object.freeze(equipmentSections),
    removeButtonRect,
    closeButtonRect,
    logicalHeight,
  });
}

export type LoadoutDetailHit =
  | { readonly kind: "close" }
  | { readonly kind: "dismiss" }
  | { readonly kind: "remove" }
  | { readonly kind: "option"; readonly slot: LoadoutEquipmentSlot; readonly option: LoadoutEquipmentOption }
  | { readonly kind: "panel" };

export function hitTestLoadoutDetail(
  layout: LoadoutDetailLayout,
  x: number,
  y: number,
): LoadoutDetailHit {
  if (inside(layout.closeHitRect, x, y)) {
    return Object.freeze({ kind: "close" });
  }
  if (!inside(layout.panelRect, x, y)) {
    return Object.freeze({ kind: "dismiss" });
  }
  if (inside(layout.footerRect, x, y)) {
    if (layout.removeButtonRect && inside(layout.removeButtonRect, x, y)) {
      return Object.freeze({ kind: "remove" });
    }
    if (inside(layout.closeButtonRect, x, y)) {
      return Object.freeze({ kind: "close" });
    }
    return Object.freeze({ kind: "panel" });
  }
  if (inside(layout.viewportRect, x, y)) {
    for (const section of layout.equipmentSections) {
      for (const button of section.options) {
        if (inside(button.rect, x, y)) {
          return Object.freeze({
            kind: "option",
            slot: button.slot,
            option: button.option,
          });
        }
      }
    }
  }
  return Object.freeze({ kind: "panel" });
}

function drawCloseButton(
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

function drawSlotBox(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  general: LoadoutGeneralRow | null,
  selected: boolean,
  badgeRect: Rect | null,
): void {
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const microLh = lineHeightFor(theme, typo.micro);
  const captionLh = lineHeightFor(theme, typo.caption);
  const fill = selected
    ? token(theme, "bg/selected")
    : token(theme, "bg/raised");
  const slotSkinned = drawUiSprite(
    context,
    "comp_slot_card",
    general ? (selected ? "current" : "selected") : "empty",
    rect,
  );
  if (general) {
    if (!slotSkinned) {
      fillRoundedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        theme.radius.panel,
        fill,
      );
      strokeRoundedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        theme.radius.panel,
        selected ? token(theme, "action/primary") : token(theme, "line/strong"),
        selected ? theme.stroke.selected : theme.stroke.l2,
      );
    }
    const avatar = 64;
    const avatarX = rect.x + (slotSkinned ? 12 : 18);
    const avatarY = rect.y + (rect.height - avatar) / 2 - (slotSkinned ? 8 : 0);
    if (!slotSkinned) {
      fillCircle(
        context,
        avatarX + avatar / 2,
        avatarY + avatar / 2,
        avatar / 2,
        token(theme, "bg/raised2"),
      );
      context.save();
      context.strokeStyle = token(theme, "line/strong");
      context.lineWidth = theme.stroke.l2;
      context.beginPath();
      context.arc(
        avatarX + avatar / 2,
        avatarY + avatar / 2,
        avatar / 2 - theme.stroke.l2 / 2,
        0,
        Math.PI * 2,
      );
      context.stroke();
      context.restore();
    }
    drawText(context, general.glyph, avatarX + avatar / 2, avatarY + avatar / 2, {
      size: typo.h3,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    const textX = avatarX + avatar + 14;
    const contentHeight = bodyLh + 4 + microLh;
    const contentTop = rect.y + (rect.height - contentHeight) / 2;
    const starText = general.starText;
    const starWidth = estimateTextWidth(starText, typo.micro) + 12;
    const starHeight = microLh + 4;
    const starRect: Rect = Object.freeze({
      x: rect.x + rect.width - 8 - starWidth,
      y: rect.y + 8,
      width: starWidth,
      height: starHeight,
    });
    const nameMaxWidth = Math.max(0, starRect.x - 6 - textX);
    drawText(
      context,
      truncateWithEllipsis(general.name, typo.body, nameMaxWidth),
      textX,
      contentTop,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
    if (!slotSkinned) {
      fillRoundedRect(
        context,
        starRect.x,
        starRect.y,
        starRect.width,
        starRect.height,
        theme.radius.panel,
        token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        starRect.x,
        starRect.y,
        starRect.width,
        starRect.height,
        theme.radius.panel,
        token(theme, "decor/gold"),
        theme.stroke.l1,
      );
    }
    drawText(
      context,
      starText,
      slotSkinned ? rect.x + rect.width / 2 : starRect.x + starRect.width / 2,
      slotSkinned ? rect.y + 10 : starRect.y + starRect.height / 2,
      {
        size: typo.micro,
        color: token(theme, "decor/gold"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    const summary =
      !general.weaponName && !general.armorName
        ? LOADOUT_EQUIPMENT_NONE
        : `装备 ${general.weaponName ?? "留空"} · ${general.armorName ?? "留空"}`;
    const maxWidth = Math.max(0, rect.x + rect.width - 10 - textX);
    drawText(
      context,
      truncateWithEllipsis(summary, typo.micro, maxWidth),
      textX,
      contentTop + bodyLh + 4,
      {
        size: typo.micro,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  } else {
    if (!slotSkinned) {
      drawDashedRect(
        context,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        selected ? token(theme, "action/primary") : token(theme, "line/strong"),
        selected ? theme.stroke.selected : theme.stroke.l2,
        10,
        6,
      );
    }
    const plusLh = lineHeightFor(theme, typo.h2);
    const blockHeight = plusLh + 4 + captionLh;
    const top = rect.y + (rect.height - blockHeight) / 2;
    drawText(
      context,
      "＋",
      rect.x + rect.width / 2,
      top,
      {
        size: typo.h2,
        color: selected
          ? token(theme, "action/primary")
          : token(theme, "text/secondary"),
        weight: "bold",
        align: "center",
        baseline: "top",
      },
    );
    drawText(
      context,
      LOADOUT_EMPTY_SLOT_LABEL,
      rect.x + rect.width / 2,
      top + plusLh + 4,
      {
        size: typo.caption,
        color: selected
          ? token(theme, "action/primary")
          : token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }
  if (badgeRect) {
    fillRoundedRect(
      context,
      badgeRect.x,
      badgeRect.y,
      badgeRect.width,
      badgeRect.height,
      theme.radius.panel,
      token(theme, "action/primary"),
    );
    drawText(
      context,
      LOADOUT_SLOT_BADGE,
      badgeRect.x + badgeRect.width / 2,
      badgeRect.y + badgeRect.height / 2,
      {
        size: typo.micro,
        color: token(theme, "text/on-primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawAttr(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  label: string,
  value: string,
  x: number,
  y: number,
): number {
  const size = theme.typography.caption;
  const labelWidth = estimateTextWidth(`${label} `, size);
  drawText(context, `${label} `, x, y, {
    size,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  drawText(context, value, x + labelWidth, y, {
    size,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  return x + labelWidth + estimateTextWidth(value, size) + ROW_ATTR_GAP;
}

function formationDiagramVariantFor(formationId: string): string | null {
  const id = formationId.toLowerCase();
  if (id.includes("qinglong")) return "qinglong";
  if (id.includes("shemao")) return "shemao";
  if (id.includes("bagua")) return "bagua";
  return null;
}

function drawGeneralRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rowLayout: LoadoutRowLayout,
): void {
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const { row, rect } = rowLayout;
  const rowAssetVariant = !row.unlocked
    ? "locked"
    : rowLayout.selected
      ? "selected"
      : rect.height <= 128
        ? "unlocked_84"
        : "unlocked";
  const rowSkinned = drawUiSprite(
    context,
    "comp_general_row",
    rowAssetVariant,
    rect,
  );
  if (!rowSkinned) {
    const background = rowLayout.selected
      ? token(theme, "accent-soft")
      : token(theme, "bg/raised");
    context.save();
    context.fillStyle = background;
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
    context.restore();
    if (rowLayout.selected) {
      context.save();
      context.fillStyle = token(theme, "action/primary");
      context.fillRect(rect.x, rect.y, 6, rect.height);
      context.restore();
    }
    context.save();
    context.fillStyle = token(theme, "line/list");
    context.fillRect(rect.x, rect.y + rect.height - 1, rect.width, 1);
    context.restore();
  }
  drawPressTint(context, theme, rect, 0);

  const leading = rowLayout.leadingRect;
  if (!rowSkinned) {
    fillCircle(
      context,
      leading.x + leading.width / 2,
      leading.y + leading.height / 2,
      leading.width / 2,
      token(theme, "bg/raised2"),
    );
    context.save();
    context.strokeStyle = row.unlocked
      ? token(theme, "line/strong")
      : token(theme, "line/soft");
    context.lineWidth = theme.stroke.l2;
    context.beginPath();
    context.arc(
      leading.x + leading.width / 2,
      leading.y + leading.height / 2,
      leading.width / 2 - theme.stroke.l2 / 2,
      0,
      Math.PI * 2,
    );
    context.stroke();
    context.restore();
  }
  if (!drawUiBusinessGlyph(
    context,
    row.unlocked ? row.glyph : "？",
    leading.x + leading.width / 2,
    leading.y + leading.height / 2,
    Math.min(40, leading.width - 8),
  )) {
    drawText(
      context,
      row.unlocked ? row.glyph : "？",
      leading.x + leading.width / 2,
      leading.y + leading.height / 2,
      {
        size: typo.h3,
        color: rowSkinned
          ? row.unlocked
            ? "#1E1629"
            : "#F1ECFA"
          : row.unlocked
            ? token(theme, "text/primary")
            : token(theme, "text/disabled"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }

  drawText(
    context,
    row.name,
    rowLayout.nameRect.x,
    rowLayout.nameRect.y + rowLayout.nameRect.height / 2,
    {
      size: typo.body,
      color: row.unlocked
        ? token(theme, "text/primary")
        : token(theme, "text/disabled"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    row.starText,
    rowLayout.starRect.x,
    rowLayout.starRect.y + rowLayout.starRect.height / 2,
    {
      size: typo.caption,
      color: token(theme, "decor/gold"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  const faction = rowLayout.factionRect;
  fillRoundedRect(
    context,
    faction.x,
    faction.y,
    faction.width,
    faction.height,
    theme.radius.panel,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    faction.x,
    faction.y,
    faction.width,
    faction.height,
    theme.radius.panel,
    token(theme, "line/soft"),
    theme.stroke.l1,
  );
  drawText(
    context,
    row.faction,
    faction.x + faction.width / 2,
    faction.y + faction.height / 2,
    {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  if (!row.unlocked && rowLayout.lockTagRect) {
    const lock = rowLayout.lockTagRect;
    fillRoundedRect(
      context,
      lock.x,
      lock.y,
      lock.width,
      lock.height,
      theme.radius.panel,
      token(theme, "bg/base"),
    );
    strokeRoundedRect(
      context,
      lock.x,
      lock.y,
      lock.width,
      lock.height,
      theme.radius.panel,
      token(theme, "sem/warning"),
      theme.stroke.l1,
    );
    drawText(
      context,
      "未解锁",
      lock.x + lock.width / 2,
      lock.y + lock.height / 2,
      {
        size: typo.caption,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (row.unlocked) {
    let cursor = rowLayout.attrsRect.x;
    const cy = rowLayout.attrsRect.y + rowLayout.attrsRect.height / 2;
    cursor = drawAttr(context, theme, "生命", String(row.hp), cursor, cy);
    cursor = drawAttr(context, theme, "攻", String(row.attack), cursor, cy);
    cursor = drawAttr(context, theme, "防", String(row.defense), cursor, cy);
    drawAttr(context, theme, "兵", String(row.troops), cursor, cy);
    if (rowLayout.formationBlockRect) {
      const block = rowLayout.formationBlockRect;
      const selectedBlock = rowLayout.selected;
      fillRoundedRect(
        context,
        block.x,
        block.y,
        block.width,
        block.height,
        theme.radius.panel,
        selectedBlock
          ? token(theme, "bg/selected")
          : token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        block.x,
        block.y,
        block.width,
        block.height,
        theme.radius.panel,
        token(theme, "line/list"),
        theme.stroke.l1,
      );
      const blockContentHeight = bodyLh + 4 + captionLh;
      const blockTop = block.y + Math.max(0, (block.height - blockContentHeight) / 2);
      const diagramVariant = formationDiagramVariantFor(row.formationId);
      const diagramDrawn = diagramVariant
        ? drawUiSprite(
            context,
            "form_diagram_3",
            `${diagramVariant}@1x`,
            {
              x: block.x + 8,
              y: block.y + (block.height - 30) / 2,
              width: 48,
              height: 30,
            },
          )
        : false;
      const blockTextX = block.x + (diagramDrawn ? 62 : 12);
      drawText(
        context,
        row.formationName,
        blockTextX,
        blockTop,
        {
          size: typo.body,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "left",
          baseline: "top",
          family: "serif",
        },
      );
      drawText(
        context,
        LOADOUT_FORMATION_HINT,
        blockTextX,
        blockTop + bodyLh + 4,
        {
          size: typo.caption,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        },
      );
    }
  } else if (rowLayout.fragmentBarRect && rowLayout.fragmentTextRect) {
    const bar = rowLayout.fragmentBarRect;
    const fragmentRowCenter = rowLayout.attrsRect.y + rowLayout.attrsRect.height / 2;
    drawText(
      context,
      "碎片",
      rowLayout.attrsRect.x,
      fragmentRowCenter,
      {
        size: typo.caption,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
    const barSkinned = drawUiProgress(
      context,
      "bar_progress_fragment_farm",
      "bar_progress_fragment_8_0",
      "bar_progress_fragment_8_100",
      bar,
      row.fragmentProgress,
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
        5,
        token(theme, "bg/raised2"),
      );
      const fillWidth = bar.width * row.fragmentProgress;
      if (fillWidth > 0) {
        fillRoundedRect(
          context,
          bar.x,
          bar.y,
          fillWidth,
          bar.height,
          5,
          token(theme, "sem/success"),
        );
      }
    }
    drawText(
      context,
      row.fragmentText,
      rowLayout.fragmentTextRect.x,
      rowLayout.fragmentTextRect.y + rowLayout.fragmentTextRect.height / 2,
      {
        size: typo.caption,
        color: row.unlocked
          ? token(theme, "sem/success")
          : token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
  }
}

export interface LoadoutRenderModel {
  readonly slots: readonly (string | null)[];
  readonly selectedSlot: number | null;
  readonly filter: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly validation: LoadoutValidation;
  readonly byId: ReadonlyMap<string, LoadoutGeneralRow>;
  readonly fullRows: readonly LoadoutGeneralRow[];
  readonly unitPoolOptions?: readonly LoadoutUnitPoolOption[];
  readonly poolEditing?: boolean;
  readonly poolDraftSummaryText?: string;
}

function drawUnitPoolBlock(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LoadoutLayout,
  model: LoadoutRenderModel,
): void {
  const rect = layout.poolBlockRect;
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
    theme.stroke.l1,
  );
  drawText(
    context,
    LOADOUT_UNIT_POOL_HEADING,
    layout.poolHeadingX,
    layout.poolHeadingY,
    {
      size: theme.typography.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.poolSummaryText,
    layout.poolSummaryX,
    layout.poolSummaryY,
    {
      size: theme.typography.caption,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  const selectedGlyphs = (model.unitPoolOptions ?? [])
    .filter((option) => option.selected)
    .map((option) => option.glyph);
  for (let index = 0; index < layout.poolGlyphRects.length; index += 1) {
    const rect = layout.poolGlyphRects[index];
    const glyph = selectedGlyphs[index];
    const selected = glyph !== undefined;
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, selected ? "bg/selected" : "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      selected
        ? token(theme, "action/primary")
        : token(theme, "line/strong"),
      selected ? theme.stroke.selected : theme.stroke.l1,
    );
    if (glyph) {
      drawText(
        context,
        glyph,
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
        {
          size: theme.typography.glyphGeneral,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
          family: "serif",
        },
      );
    }
  }
  drawText(
    context,
    LOADOUT_UNIT_POOL_SELECT_HINT,
    layout.poolSelectHintX,
    layout.poolSelectHintY,
    {
      size: theme.typography.caption,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    },
  );
  drawButton(context, theme, {
    id: "loadout-unit-pool-action",
    rect: layout.poolActionRect,
    label: layout.poolActionLabel,
    variant: layout.poolHasMissing ? "secondary" : "primary",
  });
  for (let index = 0; index < layout.poolCoverageLines.length; index += 1) {
    const line = layout.poolCoverageLines[index];
    drawText(
      context,
      line.text,
      layout.poolCoverageX,
      layout.poolCoverageY + index * layout.poolCoverageLineHeight,
      {
        size: theme.typography.caption,
        color:
          line.tone === "danger"
            ? token(theme, "sem/danger")
            : token(theme, "text/secondary"),
        weight: line.tone === "danger" ? "bold" : "normal",
        align: "left",
        baseline: "top",
      },
    );
  }
  drawPressTint(context, theme, layout.poolSelectRect, theme.radius.panel);
}

function drawUnitPoolPanel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LoadoutLayout,
  model: LoadoutRenderModel,
): void {
  const panel = layout.poolPanelRect;
  const listRect = layout.poolPanelListRect;
  if (!panel || !listRect) return;
  const typo = theme.typography;
  const panelSkinned = drawUiNineSlice(
    context,
    "comp_drawer_panel",
    "expanded",
    panel,
    { inset: { left: 32, top: 32, right: 32, bottom: 32 } },
  );
  if (!panelSkinned) {
    fillRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  drawText(
    context,
    LOADOUT_UNIT_POOL_PANEL_TITLE,
    layout.poolPanelHeaderX,
    layout.poolPanelHeaderY,
    {
      size: typo.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    model.poolDraftSummaryText ?? "",
    layout.poolPanelDraftSummaryX,
    layout.poolPanelDraftSummaryY,
    {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
  for (let index = 0; index < layout.poolPanelMessageLines.length; index += 1) {
    drawText(
      context,
      layout.poolPanelMessageLines[index],
      layout.poolPanelMessageX,
      layout.poolPanelMessageY + index * layout.poolPanelMessageLineHeight,
      {
        size: typo.caption,
        color:
          layout.poolPanelMessageTone === "danger"
            ? token(theme, "sem/danger")
            : token(theme, "text/secondary"),
        weight: layout.poolPanelMessageTone === "danger" ? "bold" : "normal",
        align: "left",
        baseline: "top",
      },
    );
  }
  const options = model.unitPoolOptions ?? [];
  const rowClip = context.rect;
  const clip = context.clip;
  const canClip = typeof rowClip === "function" && typeof clip === "function";
  context.save();
  if (canClip) {
    context.beginPath();
    rowClip.call(context, listRect.x, listRect.y, listRect.width, listRect.height);
    clip.call(context);
  }
  for (const row of layout.poolPanelRows) {
    const option = options[row.index];
    if (!option) continue;
    const rect = row.rect;
    const selected = option.selected;
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, selected ? "bg/selected" : "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      selected
        ? token(theme, "action/primary")
        : token(theme, "line/strong"),
      selected ? theme.stroke.selected : theme.stroke.l1,
    );
    const checkSize = 48;
    const checkRect: Rect = Object.freeze({
      x: rect.x + 16,
      y: rect.y + (rect.height - checkSize) / 2,
      width: checkSize,
      height: checkSize,
    });
    if (selected) {
      fillRoundedRect(
        context,
        checkRect.x,
        checkRect.y,
        checkRect.width,
        checkRect.height,
        theme.radius.button,
        token(theme, "action/primary"),
      );
      drawText(
        context,
        "✓",
        checkRect.x + checkRect.width / 2,
        checkRect.y + checkRect.height / 2,
        {
          size: typo.body,
          color: token(theme, "text/on-primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );
    } else {
      strokeRoundedRect(
        context,
        checkRect.x,
        checkRect.y,
        checkRect.width,
        checkRect.height,
        theme.radius.button,
        token(theme, "line/strong"),
        theme.stroke.l2,
      );
    }
    const bodyLh = lineHeightFor(theme, typo.body);
    const captionLh = lineHeightFor(theme, typo.caption);
    const contentTop =
      rect.y + (rect.height - bodyLh - 4 - captionLh) / 2;
    const nameX = checkRect.x + checkRect.width + 16;
    drawText(context, option.name, nameX, contentTop, {
      size: typo.body,
      color: token(
        theme,
        option.enabled ? "text/primary" : "text/disabled",
      ),
      weight: "bold",
      align: "left",
      baseline: "top",
    });
    const starX =
      nameX + estimateTextWidth(option.name, typo.body) + 10;
    drawText(context, option.starText, starX, contentTop, {
      size: typo.caption,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    });
    const displayTags = unitDisplayTagLabels(option.tags);
    const tagText =
      displayTags.length > 0 ? displayTags.join(" · ") : "无标签";
    drawText(context, tagText, nameX, contentTop + bodyLh + 4, {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "top",
    });
    drawText(
      context,
      selected ? "已选" : "未选",
      rect.x + rect.width - 16,
      rect.y + rect.height / 2,
      {
        size: typo.caption,
        color: selected
          ? token(theme, "action/primary")
          : token(theme, "text/secondary"),
        weight: selected ? "bold" : "normal",
        align: "right",
        baseline: "middle",
      },
    );
  }
  context.restore();
  if (layout.poolPanelScrollIndicatorRect) {
    fillRoundedRect(
      context,
      layout.poolPanelScrollIndicatorRect.x,
      layout.poolPanelScrollIndicatorRect.y,
      layout.poolPanelScrollIndicatorRect.width,
      layout.poolPanelScrollIndicatorRect.height,
      layout.poolPanelScrollIndicatorRect.width / 2,
      token(theme, "line/strong"),
    );
  }
  if (layout.poolCancelButtonRect) {
    drawButton(context, theme, {
      id: "loadout-unit-pool-cancel",
      rect: layout.poolCancelButtonRect,
      label: LOADOUT_UNIT_POOL_CANCEL_LABEL,
      variant: "secondary",
    });
  }
  if (layout.poolSaveButtonRect) {
    drawButton(context, theme, {
      id: "loadout-unit-pool-save",
      rect: layout.poolSaveButtonRect,
      label: LOADOUT_UNIT_POOL_SAVE_LABEL,
      variant: "primary",
    });
  }
}

export function drawLoadout(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LoadoutLayout,
  model: LoadoutRenderModel,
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
    title: LOADOUT_TITLE,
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

  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);

  drawText(
    context,
    LOADOUT_SLOT_HEADING,
    layout.slotHeadingX,
    layout.slotHeadingY,
    {
      size: typo.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    LOADOUT_SLOT_HINT,
    layout.slotHintX,
    layout.slotHintY,
    {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    },
  );
  for (let index = 0; index < layout.slotRects.length; index += 1) {
    const generalId = model.slots[index] ?? null;
    const general = generalId ? model.fullRows.find((row) => row.id === generalId) ?? null : null;
    drawSlotBox(
      context,
      theme,
      layout.slotRects[index],
      general,
      index === model.selectedSlot,
      layout.slotBadges[index] ?? null,
    );
    drawPressTint(context, theme, layout.slotRects[index], theme.radius.panel);
  }
  if (!model.poolEditing) drawUnitPoolBlock(context, theme, layout, model);

  if (!model.poolEditing) {
    for (const chip of layout.filterChips) {
      const labelWidth = estimateTextWidth(chip.label, typo.body);
      const chipSkinned = drawUiNineSlice(
        context,
        "chip_tab_badge",
        chip.selected ? "chip_gold_new" : "chip_default",
        chip.rect,
        { slice: [16, 12, 16, 12] },
      );
      if (!chipSkinned) {
        if (chip.selected) {
          fillRoundedRect(
            context,
            chip.rect.x,
            chip.rect.y,
            chip.rect.width,
            chip.rect.height,
            theme.radius.pill,
            token(theme, "action/primary"),
          );
        } else {
          fillRoundedRect(
            context,
            chip.rect.x,
            chip.rect.y,
            chip.rect.width,
            chip.rect.height,
            theme.radius.pill,
            token(theme, "bg/raised"),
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
        }
      }
      drawText(
        context,
        chip.label,
        chip.rect.x + (chip.rect.width - labelWidth) / 2,
        chip.rect.y + chip.rect.height / 2,
        {
          size: typo.body,
          color: chipSkinned
            ? chip.selected
              ? "#1E1629"
              : "#F1ECFA"
            : chip.selected
              ? token(theme, "text/on-primary")
              : token(theme, "text/secondary"),
          weight: chip.selected ? "bold" : "normal",
          align: "left",
          baseline: "middle",
        },
      );
      drawPressTint(context, theme, chip.rect, theme.radius.pill);
    }
  }

  if (!model.poolEditing && layout.rows.length > 0) {
    const rectFn = context.rect;
    const clipFn = context.clip;
    const canClip =
      typeof rectFn === "function" && typeof clipFn === "function";
    context.save();
    if (canClip) {
      context.beginPath();
      rectFn.call(
        context,
        layout.listRect.x,
        layout.listRect.y,
        layout.listRect.width,
        layout.listRect.height,
      );
      clipFn.call(context);
    }
    for (const rowLayout of layout.rows) {
      drawGeneralRow(context, theme, rowLayout);
    }
    context.restore();
  }
  if (!model.poolEditing && layout.scrollIndicatorRect) {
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

  if (!model.poolEditing && layout.emptyState) {
    drawUiSprite(
      context,
      "empty_state_icons",
      "empty_barracks@2x",
      {
        x: layout.emptyState.textX - 32,
        y: Math.max(layout.listRect.y, layout.emptyState.textY - 76),
        width: 64,
        height: 64,
      },
    );
    drawText(
      context,
      layout.emptyState.text,
      layout.emptyState.textX,
      layout.emptyState.textY,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
      },
    );
    if (layout.emptyState.buttonRect) {
      drawButton(context, theme, {
        id: "loadout-empty-view-all",
        rect: layout.emptyState.buttonRect,
        label: LOADOUT_VIEW_ALL,
        variant: "secondary",
      });
    }
  }
  if (model.poolEditing) {
    drawUnitPoolPanel(context, theme, layout, model);
  }

  context.save();
  context.fillStyle = token(theme, "line/list");
  if (!model.poolEditing) {
    context.fillRect(0, layout.bottomBarRect.y, LOGICAL_WIDTH, 1);
  }
  context.fillRect(0, layout.navRect.y, LOGICAL_WIDTH, 1);
  context.restore();

  if (!model.poolEditing) {
    drawText(
      context,
      layout.statusText,
      layout.statusX,
      layout.statusY,
      {
        size: typo.body,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
    const saveStatusColor =
      layout.saveStatusTone === "success"
        ? token(theme, "sem/success")
        : token(theme, "sem/danger");
    layout.saveStatusLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.saveStatusX,
        layout.saveStatusY + index * layout.saveStatusLineHeight,
        {
          size: typo.caption,
          color: saveStatusColor,
          weight: "bold",
          align: "left",
          baseline: "top",
        },
      );
    });
    drawButton(context, theme, {
      id: "loadout-save",
      rect: layout.saveButtonRect,
      label: LOADOUT_SAVE_LABEL,
      variant: "primary",
    });

    if (layout.bannerRect && layout.bannerButtonRect) {
      const banner = layout.bannerRect;
      fillRoundedRect(
        context,
        banner.x,
        banner.y,
        banner.width,
        banner.height,
        theme.radius.panel,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        banner.x,
        banner.y,
        banner.width,
        banner.height,
        theme.radius.panel,
        token(theme, "sem/warning"),
        theme.stroke.l2,
      );
      const lineHeight = layout.bannerLineHeight || captionLh;
      const lineTop =
        banner.y + (banner.height - layout.bannerLines.length * lineHeight) / 2;
      layout.bannerLines.forEach((line, index) => {
        drawText(context, line, banner.x + 20, lineTop + index * lineHeight, {
          size: typo.caption,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        });
      });
      drawButton(context, theme, {
        id: "loadout-reset-default",
        rect: layout.bannerButtonRect,
        label: LOADOUT_RESET_LABEL,
        variant: "secondary",
      });
    }
  }

  for (const item of layout.navItems) {
    drawButton(context, theme, {
      id: `loadout-nav-${item.id}`,
      rect: item.rect,
      label: item.label,
      variant: item.id === "lineup" ? "primary" : "secondary",
    });
  }
  void bodyLh;
}

function drawDetailOptionButton(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  button: LoadoutDetailOptionButton,
): void {
  const option = button.option;
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const rect = button.rect;
  const disabled = !option.selectable;
  const equipped = option.equippedHere;
  const fill = equipped
    ? token(theme, "bg/selected")
    : token(theme, "bg/raised");
  const border = disabled
    ? token(theme, "line/soft")
    : equipped
      ? token(theme, "action/primary")
      : token(theme, "line/strong");
  const borderWidth = disabled
    ? Math.max(1, theme.stroke.l1)
    : equipped
      ? theme.stroke.selected
      : theme.stroke.l2;
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.button,
    fill,
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.button,
    border,
    borderWidth,
  );
  if (!disabled) {
    drawPressTint(context, theme, rect, theme.radius.button);
  }
  if (
    option.id &&
    ["eq_qinglongdao", "eq_zhangbashemao", "eq_xuantiejia", "eq_baguapao"].includes(
      option.id,
    )
  ) {
    drawUiIcon(
      context,
      "ico_equip_system4",
      option.id,
      rect.x + 26,
      rect.y + 24,
      30,
      disabled ? 0.5 : 0.95,
    );
  }
  const subLines = wrapTextLines(
    detailOptionSublabel(option),
    typo.caption,
    Math.max(20, rect.width - 16),
    2,
  );
  const totalHeight = bodyLh + 2 + subLines.length * captionLh;
  const top = rect.y + Math.max(0, (rect.height - totalHeight) / 2);
  drawText(
    context,
    option.name,
    rect.x + rect.width / 2,
    top,
    {
      size: typo.body,
      color: disabled
        ? token(theme, "text/disabled")
        : token(theme, "text/primary"),
      weight: equipped ? "bold" : "normal",
      align: "center",
      baseline: "top",
    },
  );
  subLines.forEach((line, index) => {
    drawText(
      context,
      line,
      rect.x + rect.width / 2,
      top + bodyLh + 2 + index * captionLh,
      {
        size: typo.caption,
        color: disabled
          ? token(theme, "text/disabled")
          : token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  });
}

function drawDetailModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LoadoutDetailLayout,
): void {
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const panel = layout.panelRect;
  const panelRadius = theme.radius.overlay;
  const panelSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "detail_sheet_9slice",
    panel,
  );
  if (!panelSkinned) {
    fillRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      panelRadius,
      token(theme, "bg/selected"),
    );
    if (panel.height > panelRadius) {
      context.save();
      context.fillStyle = token(theme, "bg/selected");
      context.fillRect(
        panel.x,
        panel.y + panel.height - panelRadius,
        panel.width,
        panelRadius,
      );
      context.restore();
    }
  }

  const viewport = layout.viewportRect;
  const rectFn = context.rect;
  const clipFn = context.clip;
  const canClip =
    typeof rectFn === "function" && typeof clipFn === "function";
  context.save();
  if (canClip) {
    context.beginPath();
    rectFn.call(context, viewport.x, viewport.y, viewport.width, viewport.height);
    clipFn.call(context);
  }
  for (const metric of layout.metricTiles) {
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
      metric.rect.y + DETAIL_CARD_PADDING_Y,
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
      metric.value,
      metric.rect.x + 12,
      metric.rect.y + DETAIL_CARD_PADDING_Y + captionLh + 2,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
  }
  drawText(
    context,
    layout.nameRecipeLabel,
    layout.nameRecipeX,
    layout.nameRecipeY,
    {
      size: typo.caption,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    },
  );
  for (const chip of layout.nameRecipeChips) {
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
  if (layout.lockedNote) {
    drawText(
      context,
      layout.lockedNote,
      layout.lockedNoteX,
      layout.lockedNoteY,
      {
        size: typo.caption,
        color: token(theme, "sem/warning"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
  }
  const formationCard = layout.formationCardRect;
  fillRoundedRect(
    context,
    formationCard.x,
    formationCard.y,
    formationCard.width,
    formationCard.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    formationCard.x,
    formationCard.y,
    formationCard.width,
    formationCard.height,
    theme.radius.panel,
    token(theme, "decor/gold"),
    theme.stroke.l2,
  );
  fillRoundedRect(
    context,
    formationCard.x + 8,
    formationCard.y + 12,
    5,
    formationCard.height - 24,
    2.5,
    token(theme, "decor/gold"),
  );
  drawText(
    context,
    layout.formationCardLabel,
    layout.formationCardLabelX,
    layout.formationCardLabelY,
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
    layout.formationCardTitle,
    layout.formationCardTitleX,
    layout.formationCardTitleY,
    {
      size: typo.h3,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    },
  );
  layout.formationCardBodyLines.forEach((line, index) => {
    drawText(
      context,
      line,
      layout.formationCardBodyX,
      layout.formationCardBodyTop + index * layout.formationCardBodyLineHeight,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "top",
      },
    );
  });
  for (const section of layout.equipmentSections) {
    drawText(
      context,
      section.label,
      layout.titleX,
      section.labelY,
      {
        size: typo.body,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
    for (const button of section.options) {
      drawDetailOptionButton(context, theme, button);
    }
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

  if (!panelSkinned) {
    strokeRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      panelRadius,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }

  const headerLineY = layout.headerRect.y + layout.headerRect.height - 1;
  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(layout.headerRect.x, headerLineY, layout.headerRect.width, 1);
  context.fillRect(
    layout.footerRect.x,
    layout.footerRect.y,
    layout.footerRect.width,
    1,
  );
  context.restore();

  drawText(
    context,
    layout.detail.general.name,
    layout.titleX,
    layout.titleY,
    {
      size: layout.titleFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "top",
      family: "serif",
    },
  );
  drawText(
    context,
    `${LOADOUT_DETAIL_SUBTITLE} · ${layout.detail.starText}/${layout.detail.maxStar}★`,
    layout.subtitleX,
    layout.subtitleY,
    {
      size: layout.subtitleFontSize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "top",
    },
  );
  drawCloseButton(context, theme, layout.closeVisualRect);

  if (layout.removeButtonRect) {
    drawButton(context, theme, {
      id: "detail-remove",
      rect: layout.removeButtonRect,
      label: "下阵",
      variant: "danger",
    });
  }
  drawButton(context, theme, {
    id: "detail-close",
    rect: layout.closeButtonRect,
    label: "关闭",
    variant: "secondary",
  });
}

export type LoadoutModal =
  | { readonly type: "formation"; readonly formationId: string }
  | { readonly type: "detail"; readonly generalId: string }
  | null;

export type LoadoutBackSource = "title" | "system" | "saved";
export type LoadoutNavTarget = "lineup" | "battle" | "dex";

export interface LoadoutNotice {
  readonly tone: ToastTone;
  readonly message: string;
}

export interface LoadoutPageState {
  readonly pageId: string;
  readonly screenId: "SCR-02";
  readonly stateIds: readonly string[];
  readonly primaryStateId: string;
  readonly modalStateId: string | null;
  readonly filter: string;
  readonly slots: readonly (string | null)[];
  readonly selectedSlot: number | null;
  readonly selectedCount: number;
  readonly maxSelected: number;
  readonly statusText: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly validation: LoadoutValidation;
  readonly modal: LoadoutModal;
  readonly lastNotice: LoadoutNotice | null;
  readonly saveError: string | null;
  readonly saveErrorMessage: string | null;
  readonly saveStatusText: string;
  readonly detailScrollOffset: number;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly savedCount: number;
  readonly dirty: boolean;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
  readonly unitPool: readonly string[];
  readonly unitPoolSummaryText: string;
  readonly unitPoolCoverage: readonly LoadoutFormationCoverage[];
  readonly unitPoolEditing: boolean;
  readonly unitPoolDraft: readonly string[];
  readonly unitPoolDraftError: string | null;
  readonly unitPoolDraftSummaryText: string;
  readonly unitPoolDraftMessage: string;
  readonly unitPoolDraftMessageTone: "secondary" | "danger";
  readonly poolScrollOffset: number;
}

export interface LoadoutPageOptions {
  readonly tables: LoadoutTableRows;
  readonly saveStore: SaveStore;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly filter?: string;
  readonly onSaved?: (loadout: LoadoutState, state: LoadoutPageState) => void;
  readonly onBackRequested?: (source: LoadoutBackSource, state: LoadoutPageState) => void;
  readonly onNavigate?: (target: LoadoutNavTarget) => void;
  readonly onNotice?: (notice: LoadoutNotice) => void;
}

export interface LoadoutPage extends Page {
  getState(): LoadoutPageState;
  isDirty(): boolean;
  hasModalOpen(): boolean;
  closeModal(): boolean;
  getCatalog(): LoadoutCatalog;
}

function defaultSaveLike(): LoadoutSaveLike {
  return {
    fragments: {},
    unlocked: {
      generals: ["gen_guanyu"],
      weapons: [],
      armors: [],
    },
  };
}

function cloneLoadout(loadout: LoadoutState): LoadoutState {
  const equipmentByGeneral: Record<
    string,
    { weapon: string | null; armor: string | null }
  > = {};
  for (const generalId of Object.keys(loadout.equipment_by_general)) {
    const entry = loadout.equipment_by_general[generalId];
    equipmentByGeneral[generalId] = {
      weapon: entry?.weapon ?? null,
      armor: entry?.armor ?? null,
    };
  }
  return {
    selected_generals: [...loadout.selected_generals],
    equipment_by_general: equipmentByGeneral,
    unit_pool: [...(loadout.unit_pool ?? [])],
  };
}

function loadoutSignature(loadout: LoadoutState): string {
  return JSON.stringify({
    selected_generals: [...loadout.selected_generals],
    equipment_by_general: Object.keys(loadout.equipment_by_general)
      .sort()
      .map((generalId) => {
        const entry = loadout.equipment_by_general[generalId];
        return [generalId, entry?.weapon ?? null, entry?.armor ?? null];
      }),
    unit_pool: [...(loadout.unit_pool ?? [])],
  });
}

export function createLoadoutPage(
  options: LoadoutPageOptions,
): LoadoutPage {
  const catalog = createLoadoutCatalog(options.tables);
  const theme = options.theme ?? createTheme(options.preferences);
  let currentSave: LoadoutSaveLike = defaultSaveLike();
  let saveReady = false;
  const resolveSave = (): LoadoutSaveLike => {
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

  let working: WorkingLoadout = createWorkingLoadout(catalog, currentSave);
  let lastSavedLoadout: LoadoutState = cloneLoadout(
    buildLoadoutState(catalog, working),
  );
  let filter =
    options.filter && LOADOUT_FILTERS.includes(options.filter as never)
      ? options.filter
      : "全部";
  let modal: LoadoutModal = null;
  let lastNotice: LoadoutNotice | null = null;
  let saveError: string | null = null;
  let saveErrorMessage: string | null = null;
  let savedCount = 0;
  let entered = false;
  let detailScrollOffset = 0;
  let listScrollOffset = 0;
  let listDrag: {
    pointerId: number;
    startX: number;
    startY: number;
    startOffset: number;
    moved: boolean;
  } | null = null;
  let suppressListTap = false;
  let detailDrag: {
    pointerId: number;
    startX: number;
    startY: number;
    startOffset: number;
    moved: boolean;
  } | null = null;
  let suppressNextTap = false;
  let selectionActive = true;
  let poolEditing = false;
  let poolDraft: readonly string[] = Object.freeze([]);
  let poolDraftError: string | null = null;
  let poolScrollOffset = 0;
  let poolDrag: {
    pointerId: number;
    startX: number;
    startY: number;
    startOffset: number;
    moved: boolean;
  } | null = null;
  let suppressPoolTap = false;
  const selectedSlotIndex = (): number | null =>
    selectionActive ? working.selectedSlot : null;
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

  const currentRows = (): readonly LoadoutGeneralRow[] =>
    buildGeneralRows(catalog, currentSave, working, filter);
  const allRows = (): readonly LoadoutGeneralRow[] =>
    buildGeneralRows(catalog, currentSave, working, "全部");
  const currentValidation = (): LoadoutValidation =>
    validateLoadout(catalog, currentSave, buildLoadoutState(catalog, working));
  const isDirtyInternal = (): boolean => {
    const current = buildLoadoutState(catalog, working);
    return loadoutSignature(current) !== loadoutSignature(lastSavedLoadout);
  };
  const currentUnitPool = (): readonly string[] =>
    working.unitPool ?? Object.freeze([]);
  const currentUnitPoolCoverage = (): readonly LoadoutFormationCoverage[] =>
    getLoadoutFormationCoverage(catalog, working.slots, currentUnitPool());
  const openPoolEditor = (): void => {
    poolDraft = Object.freeze([...currentUnitPool()]);
    poolDraftError = null;
    poolScrollOffset = 0;
    poolDrag = null;
    suppressPoolTap = false;
    poolEditing = true;
    listDrag = null;
    suppressListTap = false;
  };
  const closePoolEditor = (): void => {
    poolEditing = false;
    poolDraft = Object.freeze([]);
    poolDraftError = null;
    poolScrollOffset = 0;
    poolDrag = null;
    suppressPoolTap = false;
  };

  const computeLayout = (): LoadoutLayout => {
    const dirtyNow = isDirtyInternal();
    const saveState: LoadoutSaveStatusState =
      saveErrorMessage !== null
        ? "error"
        : dirtyNow
          ? "dirty"
          : "clean";
    return computeLoadoutLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      slots: working.slots,
      selectedSlot: selectedSlotIndex(),
      filter,
      rows: currentRows(),
      issues: currentValidation().issues,
      saveState,
      saveErrorMessage,
      scrollOffset: listScrollOffset,
      unitPoolSummaryText: unitPoolSummary(catalog, currentUnitPool()),
      unitPoolCoverage: currentUnitPoolCoverage(),
      unitPoolEditing: poolEditing,
      unitPoolDraftSummaryText: unitPoolSummary(catalog, poolDraft),
      unitPoolDraftMessage: poolDraftError,
      unitPoolDraftMessageTone: poolDraftError !== null ? "danger" : "secondary",
      unitPoolOptionCount: catalog.units.length,
      poolScrollOffset,
    });
  };

  const computeDetailLayoutFor = (
    detail: GeneralDetailView,
  ): LoadoutDetailLayout =>
    computeLoadoutDetailLayout(theme, detail, {
      logicalHeight: safeArea.logicalHeight,
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      scrollOffset: detailScrollOffset,
    });

  const buildState = (): LoadoutPageState => {
    const rows = currentRows();
    const validation = currentValidation();
    const selectedCount = working.slots.filter((entry) => entry !== null).length;
    const missing = Math.max(0, catalog.maxSelectedGenerals - selectedCount);
    const stateIds: string[] = [];
    if (selectedCount >= 3) stateIds.push("SCR02-L01");
    else stateIds.push("SCR02-L02");
    if (selectedCount < catalog.maxSelectedGenerals) stateIds.push("SCR02-L03");
    if (rows.some((row) => !row.unlocked)) stateIds.push("SCR02-L04");
    if (modal?.type === "formation") stateIds.push("SCR02-L05");
    stateIds.push("SCR02-L06");
    let modalStateId: string | null = null;
    if (modal?.type === "formation") {
      modalStateId = formationOverlayStateId(modal.formationId);
    } else if (modal?.type === "detail") {
      const detail = getGeneralDetail(catalog, currentSave, working, modal.generalId);
      modalStateId = detail?.unlocked ? "SCR02-L01" : "SCR02-L04";
    }
    const statusText =
      missing > 0
        ? `已选 ${selectedCount} 名 · 可再上 ${missing} 名`
        : `已选 ${selectedCount} 名武将`;
    const dirty = isDirtyInternal();
    const saveStatus = resolveSaveStatus(dirty, saveErrorMessage);
    return Object.freeze({
      pageId: LOADOUT_PAGE_ID,
      screenId: LOADOUT_SCREEN_ID,
      stateIds: Object.freeze(stateIds),
      primaryStateId: stateIds[0] ?? "SCR02-L01",
      modalStateId,
      filter,
      slots: Object.freeze([...working.slots]),
      selectedSlot: selectedSlotIndex(),
      selectedCount,
      maxSelected: catalog.maxSelectedGenerals,
      statusText,
      rows,
      validation,
      modal,
      lastNotice,
      saveError,
      saveErrorMessage,
      saveStatusText: saveStatus.text,
      detailScrollOffset,
      scrollOffset: listScrollOffset,
      maxScroll: computeLayout().maxScroll,
      savedCount,
      dirty,
      entered,
      safeArea,
      unitPool: Object.freeze([...currentUnitPool()]),
      unitPoolSummaryText: unitPoolSummary(catalog, currentUnitPool()),
      unitPoolCoverage: currentUnitPoolCoverage(),
      unitPoolEditing: poolEditing,
      unitPoolDraft: Object.freeze([...poolDraft]),
      unitPoolDraftError: poolDraftError,
      unitPoolDraftSummaryText: unitPoolSummary(catalog, poolDraft),
      unitPoolDraftMessage: poolDraftError ?? "",
      unitPoolDraftMessageTone: poolDraftError !== null ? "danger" : "secondary",
      poolScrollOffset,
    });
  };

  const applyWorkingResult = (
    result: LoadoutActionResult<WorkingLoadout>,
    optionsOverride?: { silentSuccess?: boolean },
  ): boolean => {
    if (!result.ok) {
      notify("failure", result.message);
      return false;
    }
    working = result.value;
    if (!optionsOverride?.silentSuccess) {
      notify("success", result.message);
    }
    return true;
  };

  const openDetail = (generalId: string): void => {
    listDrag = null;
    suppressListTap = false;
    detailScrollOffset = 0;
    detailDrag = null;
    suppressNextTap = false;
    modal = Object.freeze({ type: "detail", generalId });
  };

  const openFormation = (formationId: string): void => {
    if (!catalog.getFormation(formationId)) return;
    modal = Object.freeze({ type: "formation", formationId });
  };

  const closeModal = (): boolean => {
    if (modal === null) return false;
    modal = null;
    detailScrollOffset = 0;
    detailDrag = null;
    suppressNextTap = false;
    return true;
  };

  const persistCurrent = (notifyResult: boolean): boolean => {
    const loadout = buildLoadoutState(catalog, working);
    const result = options.saveStore.update((draft) => {
      draft.loadout = cloneLoadout(loadout);
    });
    if (!result.ok) {
      saveError = `${result.code}: ${result.message}`;
      saveErrorMessage = result.message;
      if (notifyResult) {
        notify("failure", `保存失败：${result.message}`);
      }
      return false;
    }
    currentSave = result.value.save;
    saveReady = true;
    lastSavedLoadout = cloneLoadout(loadout);
    savedCount += 1;
    saveError = null;
    saveErrorMessage = null;
    if (notifyResult) {
      notify("success", "阵容已保存");
    }
    const snapshot = buildState();
    options.onSaved?.(loadout, snapshot);
    return true;
  };

  const saveCurrent = (): boolean => persistCurrent(true);

  const commitPoolDraft = (): boolean => {
    const issues = validateUnitPool(catalog, poolDraft);
    if (issues.length > 0) {
      poolDraftError = issues[0].message;
      return false;
    }
    const previous = [...currentUnitPool()];
    working = Object.freeze({
      ...working,
      unitPool: Object.freeze([...poolDraft]),
    });
    if (!persistCurrent(false)) {
      working = Object.freeze({
        ...working,
        unitPool: Object.freeze(previous),
      });
      poolEditing = true;
      poolDrag = null;
      poolDraftError = `保存失败：${saveErrorMessage ?? "未知错误"}`;
      return false;
    }
    closePoolEditor();
    notify("success", "兵种池已保存");
    return true;
  };

  const attemptLeave = (leave: () => void): boolean => {
    if (modal !== null) {
      closeModal();
      return true;
    }
    if (!isDirtyInternal()) {
      leave();
      return true;
    }
    if (!persistCurrent(false)) {
      return true;
    }
    leave();
    return true;
  };

  const resetDefault = (): void => {
    const defaults = createDefaultLoadout(catalog, currentSave.unlocked);
    working = Object.freeze({
      ...loadoutStateToWorking(catalog, defaults),
      selectedSlot: 0,
    });
    selectionActive = true;
    notify("info", "已回退默认阵容（关羽、空装备）");
  };

  const requestBack = (source: LoadoutBackSource): boolean => {
    if (modal !== null) {
      closeModal();
      return true;
    }
    if (poolEditing) {
      closePoolEditor();
      return true;
    }
    let left = false;
    attemptLeave(() => {
      left = true;
      if (options.onBackRequested) {
        options.onBackRequested(source, buildState());
      }
    });
    if (options.onBackRequested) return true;
    if (!left) return true;
    return source !== "system";
  };

  const refreshFromStore = (): void => {
    const storeState = options.saveStore.getState();
    if (storeState) {
      currentSave = storeState.save;
      saveReady = true;
    }
  };

  const handleFormationInput = (input: TouchInput): boolean => {
    if (input.type !== "tap" || modal?.type !== "formation") return true;
    const view = getFormationView(catalog, modal.formationId, currentSave);
    if (!view) {
      modal = null;
      return true;
    }
    const layout = computeFormationModalLayout(theme, view, {
      logicalHeight: safeArea.logicalHeight,
      bottomInset: safeArea.bottomSafe + 16,
    });
    const hit = hitTestFormationModal(layout, input.x, input.y);
    if (hit === "close" || hit === "dismiss") {
      modal = null;
    }
    return true;
  };

  const handleDetailInput = (input: TouchInput): boolean => {
    if (modal?.type !== "detail") return true;
    const detail = getGeneralDetail(catalog, currentSave, working, modal.generalId);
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
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        detailDrag.moved = true;
      }
      if (detailDrag.moved) {
        detailScrollOffset = Math.min(
          layout.maxScroll,
          Math.max(0, detailDrag.startOffset - dy),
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
    const hit = hitTestLoadoutDetail(layout, input.x, input.y);
    if (hit.kind === "close" || hit.kind === "dismiss") {
      closeModal();
      return true;
    }
    if (hit.kind === "remove") {
      const result = removeGeneralFromWorking(catalog, working, modal.generalId);
      if (applyWorkingResult(result)) {
        closeModal();
      }
      return true;
    }
    if (hit.kind === "option") {
      if (!hit.option.selectable) {
        notify(
          "failure",
          hit.option.reason ?? hit.option.statusText ?? "不可装备",
        );
        return true;
      }
      const result = setGeneralEquipment(
        catalog,
        currentSave,
        working,
        modal.generalId,
        hit.slot,
        hit.option.id,
      );
      applyWorkingResult(result);
      return true;
    }
    return true;
  };

  const handlePoolInput = (input: TouchInput): boolean => {
    const layout = computeLayout();
    const listRect = layout.poolPanelListRect;
    if (input.type === "start") {
      suppressPoolTap = false;
      poolDrag = null;
      if (
        listRect &&
        inside(listRect, input.x, input.y) &&
        layout.poolPanelMaxScroll > 0
      ) {
        poolDrag = {
          pointerId: input.pointerId,
          startX: input.x,
          startY: input.y,
          startOffset: layout.poolPanelScrollOffset,
          moved: false,
        };
      }
      return true;
    }
    if (input.type === "move") {
      if (!poolDrag || poolDrag.pointerId !== input.pointerId) return true;
      const dx = input.x - poolDrag.startX;
      const dy = input.y - poolDrag.startY;
      if (
        !poolDrag.moved &&
        Math.abs(dy) > 8 &&
        Math.abs(dy) >= Math.abs(dx)
      ) {
        poolDrag.moved = true;
      }
      if (poolDrag.moved) {
        poolScrollOffset = Math.min(
          layout.poolPanelMaxScroll,
          Math.max(0, poolDrag.startOffset - dy),
        );
      }
      return true;
    }
    if (input.type === "end" || input.type === "cancel") {
      if (poolDrag && poolDrag.pointerId === input.pointerId) {
        if (poolDrag.moved) suppressPoolTap = true;
        poolDrag = null;
      }
      return true;
    }
    if (input.type !== "tap") return true;
    if (suppressPoolTap) {
      suppressPoolTap = false;
      return true;
    }
    if (listRect && inside(listRect, input.x, input.y)) {
      for (const row of layout.poolPanelRows) {
        if (!inside(row.rect, input.x, input.y)) continue;
        const unit = catalog.units[row.index];
        if (!unit) return true;
        const draftWorking: WorkingLoadout = Object.freeze({
          ...working,
          unitPool: poolDraft,
        });
        const result = toggleUnitPoolUnit(catalog, draftWorking, unit.id);
        if (result.ok) {
          poolDraft = Object.freeze([...result.value.unitPool]);
          poolDraftError = null;
        } else {
          poolDraftError = result.message;
        }
        return true;
      }
      return true;
    }
    if (
      layout.poolCancelButtonRect &&
      inside(layout.poolCancelButtonRect, input.x, input.y)
    ) {
      closePoolEditor();
      return true;
    }
    if (
      layout.poolSaveButtonRect &&
      inside(layout.poolSaveButtonRect, input.x, input.y)
    ) {
      commitPoolDraft();
      return true;
    }
    return true;
  };

  const page: LoadoutPage = {
    id: LOADOUT_PAGE_ID,
    onEnter() {
      entered = true;
      listScrollOffset = 0;
      listDrag = null;
      suppressListTap = false;
      closePoolEditor();
      refreshFromStore();
    },
    onResume() {
      refreshFromStore();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeLayout();
      const rows = currentRows();
      const all = allRows();
      const model: LoadoutRenderModel = Object.freeze({
        slots: working.slots,
        selectedSlot: selectedSlotIndex(),
        filter,
        rows,
        validation: currentValidation(),
        byId: new Map(all.map((row) => [row.id, row])),
        fullRows: all,
        unitPoolOptions: buildUnitPoolOptions(
          catalog,
          currentSave,
          poolEditing ? poolDraft : currentUnitPool(),
        ),
        poolEditing,
        poolDraftSummaryText: unitPoolSummary(catalog, poolDraft),
      });
      drawLoadout(frame.context, theme, layout, model);
      if (modal?.type === "formation") {
        const view = getFormationView(catalog, modal.formationId, currentSave);
        if (view) {
          const formationLayout = computeFormationModalLayout(theme, view, {
            logicalHeight: safeArea.logicalHeight,
            bottomInset: safeArea.bottomSafe + 16,
          });
          drawFormationModal(frame.context, theme, formationLayout);
        }
      } else if (modal?.type === "detail") {
        const detail = getGeneralDetail(catalog, currentSave, working, modal.generalId);
        if (detail) {
          const detailLayout = computeDetailLayoutFor(detail);
          detailScrollOffset = detailLayout.scrollOffset;
          drawDetailModal(frame.context, theme, detailLayout);
        }
      }
    },
    onInput(input: TouchInput) {
      if (modal?.type === "detail") {
        return handleDetailInput(input);
      }
      if (modal?.type === "formation") {
        return handleFormationInput(input);
      }
      if (poolEditing) {
        return handlePoolInput(input);
      }
      const layout = computeLayout();
      if (input.type === "start") {
        suppressListTap = false;
        listDrag = null;
        if (inside(layout.listRect, input.x, input.y) && layout.maxScroll > 0) {
          listDrag = {
            pointerId: input.pointerId,
            startX: input.x,
            startY: input.y,
            startOffset: layout.scrollOffset,
            moved: false,
          };
        }
        return true;
      }
      if (input.type === "move") {
        if (!listDrag || listDrag.pointerId !== input.pointerId) return true;
        const dx = input.x - listDrag.startX;
        const dy = input.y - listDrag.startY;
        if (
          !listDrag.moved &&
          Math.abs(dy) > 8 &&
          Math.abs(dy) >= Math.abs(dx)
        ) {
          listDrag.moved = true;
        }
        if (listDrag.moved) {
          listScrollOffset = Math.min(
            layout.maxScroll,
            Math.max(0, listDrag.startOffset - dy),
          );
        }
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        if (listDrag && listDrag.pointerId === input.pointerId) {
          if (listDrag.moved) suppressListTap = true;
          listDrag = null;
        }
        return true;
      }
      if (input.type !== "tap" && input.type !== "longPress") {
        return false;
      }
      if (input.type === "tap" && suppressListTap) {
        suppressListTap = false;
        return true;
      }
      const backHit = hitTestTitleBar(layout.titleBar, input.x, input.y);
      if (input.type === "tap" && backHit?.kind === "back") {
        return requestBack("title");
      }
      if (
        input.type === "tap" &&
        layout.poolActionRect &&
        inside(layout.poolActionRect, input.x, input.y)
      ) {
        if (layout.poolHasMissing) {
          const result = fillUnitPoolFromFormations(catalog, working, currentSave);
          if (applyWorkingResult(result, { silentSuccess: true })) {
            notify("info", result.message);
          }
        } else {
          openPoolEditor();
        }
        return true;
      }
      if (
        input.type === "tap" &&
        inside(layout.poolSelectRect, input.x, input.y)
      ) {
        openPoolEditor();
        return true;
      }
      if (input.type === "longPress") {
        for (let index = 0; index < layout.slotRects.length; index += 1) {
          if (!inside(layout.slotRects[index], input.x, input.y)) continue;
          const generalId = working.slots[index] ?? null;
          if (generalId) {
            openDetail(generalId);
            return true;
          }
        }
        if (inside(layout.listRect, input.x, input.y)) {
          for (const rowLayout of layout.rows) {
            if (inside(rowLayout.rect, input.x, input.y)) {
              openDetail(rowLayout.row.id);
              return true;
            }
          }
        }
        return false;
      }
      for (let index = 0; index < layout.slotRects.length; index += 1) {
        if (inside(layout.slotRects[index], input.x, input.y)) {
          const result = selectSlot(catalog, working, index);
          if (result.ok) {
            working = result.value;
            selectionActive = true;
          } else {
            notify("failure", result.message);
          }
          return true;
        }
      }
      for (const chip of layout.filterChips) {
        if (inside(chip.hitRect, input.x, input.y) && !inside(chip.rect, input.x, input.y)) {
          filter = chip.label;
          listScrollOffset = 0;
          listDrag = null;
          return true;
        }
        if (inside(chip.rect, input.x, input.y)) {
          filter = chip.label;
          listScrollOffset = 0;
          listDrag = null;
          return true;
        }
      }
      if (inside(layout.listRect, input.x, input.y)) {
        for (const rowLayout of layout.rows) {
          if (!inside(rowLayout.rect, input.x, input.y)) continue;
          if (
            rowLayout.formationHitRect &&
            inside(rowLayout.formationHitRect, input.x, input.y)
          ) {
            openFormation(rowLayout.row.formationId);
            return true;
          }
          if (!rowLayout.row.unlocked) {
            openDetail(rowLayout.row.id);
            return true;
          }
          if (!selectionActive) {
            return true;
          }
          const result = assignGeneralToSelectedSlot(
            catalog,
            currentSave,
            working,
            rowLayout.row.id,
          );
          applyWorkingResult(result);
          return true;
        }
      }
      if (
        layout.emptyState?.buttonRect &&
        inside(layout.emptyState.buttonRect, input.x, input.y)
      ) {
        filter = "全部";
        listScrollOffset = 0;
        return true;
      }
      if (inside(layout.saveButtonRect, input.x, input.y)) {
        saveCurrent();
        return true;
      }
      if (
        layout.bannerButtonRect &&
        inside(layout.bannerButtonRect, input.x, input.y)
      ) {
        resetDefault();
        return true;
      }
      for (const item of layout.navItems) {
        if (inside(item.rect, input.x, input.y)) {
          if (item.id === "lineup") {
            notify("info", "当前已在阵容页");
          } else {
            const target = item.id as LoadoutNavTarget;
            attemptLeave(() => options.onNavigate?.(target));
          }
          return true;
        }
      }
      if (input.type === "tap" && selectionActive) {
        selectionActive = false;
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
    isDirty() {
      return isDirtyInternal();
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

export interface OpenLoadoutPageOptions
  extends Omit<LoadoutPageOptions, "onBackRequested" | "onNotice"> {
  readonly onBack?: (source: LoadoutBackSource, state: LoadoutPageState) => void;
}

export function openLoadoutPage(
  app: AppShell,
  options: OpenLoadoutPageOptions,
): LoadoutPage {
  const page = createLoadoutPage({
    ...options,
    onSaved(loadout, state) {
      options.onSaved?.(loadout, state);
    },
    onBackRequested(source, state) {
      const current = app.getState().currentPageId;
      if (current !== LOADOUT_PAGE_ID) return;
      if (page.isDirty()) {
        // Auto-save failed: stay on the page with the error shown in the status row.
        return;
      }
      app.popPage();
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}

export type LoadoutPageHit =
  | { readonly kind: "back" }
  | { readonly kind: "slot"; readonly index: number }
  | { readonly kind: "pool-select" }
  | { readonly kind: "pool-action" }
  | { readonly kind: "pool-option"; readonly index: number }
  | { readonly kind: "pool-cancel" }
  | { readonly kind: "pool-save" }
  | { readonly kind: "filter"; readonly value: string }
  | { readonly kind: "row"; readonly generalId: string }
  | { readonly kind: "formation"; readonly generalId: string; readonly formationId: string }
  | { readonly kind: "empty-view-all" }
  | { readonly kind: "save" }
  | { readonly kind: "reset-default" }
  | { readonly kind: "nav"; readonly id: string };

export function hitTestLoadout(
  layout: LoadoutLayout,
  x: number,
  y: number,
): LoadoutPageHit | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return Object.freeze({ kind: "back" });
  }
  if (layout.poolPanelRect && inside(layout.poolPanelRect, x, y)) {
    if (
      layout.poolCancelButtonRect &&
      inside(layout.poolCancelButtonRect, x, y)
    ) {
      return Object.freeze({ kind: "pool-cancel" });
    }
    if (
      layout.poolSaveButtonRect &&
      inside(layout.poolSaveButtonRect, x, y)
    ) {
      return Object.freeze({ kind: "pool-save" });
    }
    if (layout.poolPanelListRect && inside(layout.poolPanelListRect, x, y)) {
      for (const row of layout.poolPanelRows) {
        if (inside(row.rect, x, y)) {
          return Object.freeze({ kind: "pool-option", index: row.index });
        }
      }
    }
    return null;
  }
  for (let index = 0; index < layout.slotRects.length; index += 1) {
    if (inside(layout.slotRects[index], x, y)) {
      return Object.freeze({ kind: "slot", index });
    }
  }
  if (inside(layout.poolActionRect, x, y)) {
    return Object.freeze({ kind: "pool-action" });
  }
  if (inside(layout.poolSelectRect, x, y)) {
    return Object.freeze({ kind: "pool-select" });
  }
  for (const chip of layout.filterChips) {
    if (inside(chip.hitRect, x, y)) {
      return Object.freeze({ kind: "filter", value: chip.label });
    }
  }
  if (inside(layout.listRect, x, y)) {
    for (const rowLayout of layout.rows) {
      if (!inside(rowLayout.rect, x, y)) continue;
      if (
        rowLayout.formationHitRect &&
        inside(rowLayout.formationHitRect, x, y)
      ) {
        return Object.freeze({
          kind: "formation",
          generalId: rowLayout.row.id,
          formationId: rowLayout.row.formationId,
        });
      }
      return Object.freeze({ kind: "row", generalId: rowLayout.row.id });
    }
  }
  if (
    layout.emptyState?.buttonRect &&
    inside(layout.emptyState.buttonRect, x, y)
  ) {
    return Object.freeze({ kind: "empty-view-all" });
  }
  if (inside(layout.saveButtonRect, x, y)) {
    return Object.freeze({ kind: "save" });
  }
  if (layout.bannerButtonRect && inside(layout.bannerButtonRect, x, y)) {
    return Object.freeze({ kind: "reset-default" });
  }
  for (const item of layout.navItems) {
    if (inside(item.rect, x, y)) {
      return Object.freeze({ kind: "nav", id: item.id });
    }
  }
  return null;
}


