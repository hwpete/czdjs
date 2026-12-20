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
  createDefaultLoadout,
  createLoadoutCatalog,
  createWorkingLoadout,
  getEquipmentOptions,
  getFormationView,
  getGeneralDetail,
  loadoutStateToWorking,
  removeGeneralFromWorking,
  selectSlot,
  setGeneralEquipment,
  validateLoadout,
} from "../../core/loadout/index.ts";
import type {
  GeneralDetailView,
  LoadoutActionResult,
  LoadoutCatalog,
  LoadoutEquipmentOption,
  LoadoutEquipmentSlot,
  LoadoutGeneralRow,
  LoadoutIssue,
  LoadoutSaveLike,
  LoadoutState,
  LoadoutTableRows,
  LoadoutValidation,
  WorkingLoadout,
} from "../../core/loadout/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint, hitTestButton } from "../ui/button.ts";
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

const PAGE_PADDING = 16;
const SLOT_HEIGHT = 130;
const SLOT_GAP = 12;
const ROW_HEIGHT = 112;
const FILTER_VISUAL_HEIGHT = 56;
const FILTER_HIT_HEIGHT = 88;
const NAV_HEIGHT = 110;
const NAV_ITEM_HEIGHT = 92;
const BOTTOM_BAR_HEIGHT = 104;
const BANNER_HEIGHT = 104;
const SAVE_BUTTON_WIDTH = 236;
const SAVE_BUTTON_HEIGHT = 88;
const BANNER_BUTTON_WIDTH = 148;
const BANNER_BUTTON_HEIGHT = 88;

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
  const nameY = rect.y + (row.unlocked ? 12 : 20);
  const nameRect: Rect = Object.freeze({
    x: mainX,
    y: nameY,
    width: Math.min(mainWidth, 150),
    height: 38,
  });
  const factionWidth = Math.max(40, theme.typography.caption * 2);
  const factionRect: Rect = Object.freeze({
    x: mainX + estimateTextWidth(row.name, theme.typography.h3) + 12,
    y: nameY + 4,
    width: factionWidth,
    height: 30,
  });
  const lockTagRect = row.unlocked
    ? null
    : Object.freeze({
        x: factionRect.x + factionRect.width + 8,
        y: nameY + 4,
        width: 88,
        height: 30,
      });
  const attrsRect: Rect = Object.freeze({
    x: mainX,
    y: rect.y + (row.unlocked ? 52 : 60),
    width: mainWidth,
    height: 32,
  });
  const fragmentBarRect = row.unlocked
    ? null
    : Object.freeze({
        x: mainX + 56,
        y: rect.y + 70,
        width: Math.min(220, mainWidth - 120),
        height: 10,
      });
  const fragmentTextRect = row.unlocked
    ? null
    : Object.freeze({
        x:
          (mainX + 56) +
          Math.min(220, mainWidth - 120) +
          12,
        y: rect.y + 60,
        width: 90,
        height: 32,
      });
  const formationBlockRect = row.unlocked
    ? Object.freeze({
        x: rect.x + rect.width - 16 - formationWidth,
        y: rect.y + 12,
        width: formationWidth,
        height: 88,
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

export interface LoadoutLayoutInput {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly slots: readonly (string | null)[];
  readonly selectedSlot: number;
  readonly filter: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly issues: readonly LoadoutIssue[];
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
  readonly filterChips: readonly LoadoutFilterChipLayout[];
  readonly listRect: Rect;
  readonly rows: readonly LoadoutRowLayout[];
  readonly bannerRect: Rect | null;
  readonly bannerLines: readonly string[];
  readonly bannerButtonRect: Rect | null;
  readonly bottomBarRect: Rect;
  readonly statusText: string;
  readonly statusX: number;
  readonly statusY: number;
  readonly saveButtonRect: Rect;
  readonly navRect: Rect;
  readonly navItems: readonly {
    readonly id: string;
    readonly label: string;
    readonly rect: Rect;
  }[];
}

export function computeLoadoutLayout(
  theme: UiTheme,
  input: LoadoutLayoutInput,
): LoadoutLayout {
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
  const slotBarTop = titleBar.totalHeight + 8;
  const slotHeadingY = slotBarTop + 4;
  const slotHintY = slotBarTop + 4;
  const slotRectsTop = slotBarTop + 44;
  const slotCount = Math.max(1, input.slots.length);
  const slotWidth = (contentWidth - SLOT_GAP * (slotCount - 1)) / slotCount;
  const slotRects: Rect[] = [];
  for (let index = 0; index < slotCount; index += 1) {
    slotRects.push(
      Object.freeze({
        x: contentX + index * (slotWidth + SLOT_GAP),
        y: slotRectsTop,
        width: slotWidth,
        height: SLOT_HEIGHT,
      }),
    );
  }
  const slotBarRect: Rect = Object.freeze({
    x: contentX,
    y: slotBarTop,
    width: contentWidth,
    height: 44 + SLOT_HEIGHT,
  });

  const filterTop = slotRectsTop + SLOT_HEIGHT + 14;
  const filterChips: LoadoutFilterChipLayout[] = [];
  const chipGap = 10;
  const chipWidth = (contentWidth - chipGap * (LOADOUT_FILTERS.length - 1)) / LOADOUT_FILTERS.length;
  for (let index = 0; index < LOADOUT_FILTERS.length; index += 1) {
    const label = LOADOUT_FILTERS[index];
    const rect: Rect = Object.freeze({
      x: contentX + index * (chipWidth + chipGap),
      y: filterTop,
      width: chipWidth,
      height: FILTER_VISUAL_HEIGHT,
    });
    filterChips.push(
      Object.freeze({
        label,
        rect,
        hitRect: Object.freeze({
          x: rect.x,
          y: rect.y - (FILTER_HIT_HEIGHT - FILTER_VISUAL_HEIGHT) / 2,
          width: rect.width,
          height: FILTER_HIT_HEIGHT,
        }),
        selected: label === input.filter,
      }),
    );
  }

  const listTop = filterTop + FILTER_VISUAL_HEIGHT + 20;
  const navRect: Rect = Object.freeze({
    x: 0,
    y: logicalHeight - safeBottom - NAV_HEIGHT,
    width: LOGICAL_WIDTH,
    height: NAV_HEIGHT,
  });
  const bottomBarRect: Rect = Object.freeze({
    x: 0,
    y: navRect.y - BOTTOM_BAR_HEIGHT,
    width: LOGICAL_WIDTH,
    height: BOTTOM_BAR_HEIGHT,
  });

  let bannerRect: Rect | null = null;
  let bannerLines: readonly string[] = Object.freeze([]);
  let bannerButtonRect: Rect | null = null;
  if (input.issues.length > 0) {
    const bannerY = bottomBarRect.y - BANNER_HEIGHT - 8;
    bannerRect = Object.freeze({
      x: contentX,
      y: bannerY,
      width: contentWidth,
      height: BANNER_HEIGHT,
    });
    bannerButtonRect = Object.freeze({
      x: bannerRect.x + bannerRect.width - 16 - BANNER_BUTTON_WIDTH,
      y: bannerRect.y + (BANNER_HEIGHT - BANNER_BUTTON_HEIGHT) / 2,
      width: BANNER_BUTTON_WIDTH,
      height: BANNER_BUTTON_HEIGHT,
    });
    const textWidth = bannerButtonRect.x - (bannerRect.x + 20) - 12;
    const message = `缺项：${input.issues.map((issue) => issue.message).join("；")}`;
    bannerLines = Object.freeze(
      wrapTextLines(message, theme.typography.caption, textWidth, 2),
    );
  }
  const listBottom = (bannerRect ? bannerRect.y : bottomBarRect.y) - 8;
  const listRect: Rect = Object.freeze({
    x: contentX,
    y: listTop,
    width: contentWidth,
    height: Math.max(0, listBottom - listTop),
  });

  const activeRowId = input.slots[input.selectedSlot] ?? null;
  const rowLayouts: LoadoutRowLayout[] = [];
  const maxVisible = Math.max(0, Math.floor(listRect.height / ROW_HEIGHT));
  for (let index = 0; index < Math.min(input.rows.length, maxVisible); index += 1) {
    const rect: Rect = Object.freeze({
      x: contentX,
      y: listRect.y + index * ROW_HEIGHT,
      width: contentWidth,
      height: ROW_HEIGHT,
    });
    rowLayouts.push(
      computeLoadoutRowLayout(theme, input.rows[index], rect, activeRowId),
    );
  }

  const selectedCountForStatus = selectedCount;
  const maxSelected = input.slots.length;
  const missing = Math.max(0, maxSelected - selectedCountForStatus);
  const statusText =
    missing > 0
      ? `已选 ${selectedCountForStatus} 名 · 可再上 ${missing} 名`
      : `已选 ${selectedCountForStatus} 名武将`;
  const saveButtonRect: Rect = Object.freeze({
    x: contentX + contentWidth - SAVE_BUTTON_WIDTH,
    y: bottomBarRect.y + (BOTTOM_BAR_HEIGHT - SAVE_BUTTON_HEIGHT) / 2,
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
    filterChips: Object.freeze(filterChips),
    listRect,
    rows: Object.freeze(rowLayouts),
    bannerRect,
    bannerLines,
    bannerButtonRect,
    bottomBarRect,
    statusText,
    statusX: contentX,
    statusY: bottomBarRect.y + BOTTOM_BAR_HEIGHT / 2,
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

export interface LoadoutDetailLayout {
  readonly detail: GeneralDetailView;
  readonly stateId: string;
  readonly cardRect: Rect;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly closeHitRect: Rect;
  readonly closeVisualRect: Rect;
  readonly infoTop: number;
  readonly infoFontSize: number;
  readonly infoLineHeight: number;
  readonly infoLines: readonly string[];
  readonly formationTop: number;
  readonly formationLines: readonly string[];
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

const DETAIL_OPTION_HEIGHT = 96;
const DETAIL_OPTION_GAP = 12;
const DETAIL_OPTION_COLS = 2;
const DETAIL_BUTTON_HEIGHT = 88;
const DETAIL_BUTTON_WIDTH = 180;

export function computeLoadoutDetailLayout(
  theme: UiTheme,
  detail: GeneralDetailView,
  logicalHeight: number = LOGICAL_HEIGHT,
): LoadoutDetailLayout {
  const width = Math.min(660, LOGICAL_WIDTH - 32);
  const padding = 28;
  const innerWidth = width - padding * 2;
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const titleRowHeight = 88;
  const infoFontSize = theme.typography.body;
  const infoLineHeight = Math.round(infoFontSize * theme.lineHeight);
  const infoLines: string[] = [];
  infoLines.push(
    `阵营 ${detail.faction} · 攻 ${detail.general.attack} · 防 ${detail.general.defense} · 兵 ${detail.troops}`,
  );
  infoLines.push(
    `生命 ${detail.general.hp} · 姓名配方 ${detail.nameGlyphs.join(" ")}`,
  );
  if (!detail.unlocked) {
    infoLines.push(`未解锁 · 碎片 ${detail.fragmentText}`);
  }
  const formationName = detail.formation?.name ?? detail.general.formationName;
  const formationLines: string[] = [];
  formationLines.push(...wrapTextLines(`领阵阵法：${formationName}`, theme.typography.body, innerWidth, 1));
  if (detail.formation?.bonusText) {
    formationLines.push(
      ...wrapTextLines(
        `加成：${detail.formation.bonusText}`,
        theme.typography.caption,
        innerWidth,
        2,
      ),
    );
  }
  const captionLineHeight = Math.round(
    theme.typography.caption * theme.lineHeight,
  );
  const sectionBySlot: Record<LoadoutEquipmentSlot, {
    slot: LoadoutEquipmentSlot;
    label: string;
    labelY: number;
    options: LoadoutDetailOptionButton[];
  }> = {
    weapon: { slot: "weapon", label: "武器", labelY: 0, options: [] },
    armor: { slot: "armor", label: "盔甲", labelY: 0, options: [] },
  };
  const computeButtonRect = (
    optionIndex: number,
    rowTopAbsolute: number,
  ): Rect => {
    const col = optionIndex % DETAIL_OPTION_COLS;
    const buttonWidth = (innerWidth - DETAIL_OPTION_GAP) / DETAIL_OPTION_COLS;
    return Object.freeze({
      x: cardX + padding + col * (buttonWidth + DETAIL_OPTION_GAP),
      y: rowTopAbsolute,
      width: buttonWidth,
      height: DETAIL_OPTION_HEIGHT,
    });
  };

  // First pass: build relative heights to calculate card height.
  const tempSections: Array<{
    slot: LoadoutEquipmentSlot;
    label: string;
    options: LoadoutEquipmentOption[];
  }> = [
    { slot: "weapon", label: "武器", options: [...detail.weaponOptions] },
    { slot: "armor", label: "盔甲", options: [...detail.armorOptions] },
  ];
  const infoHeight = infoLines.length * infoLineHeight;
  const formationHeight = formationLines.length * captionLineHeight;
  let relativeY =
    padding + titleRowHeight + 8 + infoHeight + 12 + formationHeight + 16;
  for (const section of tempSections) {
    const labelHeight = Math.round(theme.typography.body * theme.lineHeight);
    relativeY += labelHeight + 8;
    const rows = Math.ceil(section.options.length / DETAIL_OPTION_COLS);
    relativeY += rows * DETAIL_OPTION_HEIGHT + Math.max(0, rows - 1) * DETAIL_OPTION_GAP + 16;
  }
  const hasRemove = detail.selected;
  const bottomRowTop = relativeY;
  const cardHeight = bottomRowTop + DETAIL_BUTTON_HEIGHT + padding;
  const cardY = Math.max(36, Math.round((logicalHeight - cardHeight) / 2));
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const titleX = cardX + padding;
  const titleY = cardY + padding + titleRowHeight / 2;
  const closeHitRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - 12 - 88,
    y: cardRect.y + 8,
    width: 88,
    height: 88,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: closeHitRect.x + (88 - 56) / 2,
    y: closeHitRect.y + (88 - 56) / 2,
    width: 56,
    height: 56,
  });
  const infoTop = cardY + padding + titleRowHeight + 8;
  const formationTop = infoTop + infoHeight + 12;
  let absoluteY = formationTop + formationHeight + 16;
  for (const section of tempSections) {
    const labelHeight = Math.round(theme.typography.body * theme.lineHeight);
    const labelY = absoluteY;
    absoluteY += labelHeight + 8;
    const buttons: LoadoutDetailOptionButton[] = [];
    for (let index = 0; index < section.options.length; index += 1) {
      const rowIndex = Math.floor(index / DETAIL_OPTION_COLS);
      const rect = computeButtonRect(
        index,
        absoluteY + rowIndex * (DETAIL_OPTION_HEIGHT + DETAIL_OPTION_GAP),
      );
      buttons.push(
        Object.freeze({
          slot: section.slot,
          option: section.options[index],
          rect,
        }),
      );
    }
    const rows = Math.ceil(section.options.length / DETAIL_OPTION_COLS);
    absoluteY += rows * DETAIL_OPTION_HEIGHT + Math.max(0, rows - 1) * DETAIL_OPTION_GAP + 16;
    sectionBySlot[section.slot] = {
      slot: section.slot,
      label: section.label,
      labelY,
      options: buttons,
    };
  }
  const bottomY = cardY + cardHeight - padding - DETAIL_BUTTON_HEIGHT;
  const closeButtonRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - padding - DETAIL_BUTTON_WIDTH,
    y: bottomY,
    width: DETAIL_BUTTON_WIDTH,
    height: DETAIL_BUTTON_HEIGHT,
  });
  const removeButtonRect = hasRemove
    ? Object.freeze({
        x: cardRect.x + padding,
        y: bottomY,
        width: DETAIL_BUTTON_WIDTH,
        height: DETAIL_BUTTON_HEIGHT,
      })
    : null;
  return Object.freeze({
    detail,
    stateId: detail.selected ? "SCR02-L06" : detail.unlocked ? "SCR02-L01" : "SCR02-L04",
    cardRect,
    titleX,
    titleY,
    titleFontSize: theme.typography.h2,
    closeHitRect,
    closeVisualRect,
    infoTop,
    infoFontSize,
    infoLineHeight,
    infoLines: Object.freeze(infoLines),
    formationTop,
    formationLines: Object.freeze(formationLines),
    equipmentSections: Object.freeze([
      Object.freeze(sectionBySlot.weapon),
      Object.freeze(sectionBySlot.armor),
    ]),
    removeButtonRect,
    closeButtonRect,
    logicalHeight,
  });
}

function drawCloseButton(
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

function drawSlotBox(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  general: LoadoutGeneralRow | null,
  selected: boolean,
): void {
  const fill = selected
    ? token(theme, "bg/selected")
    : token(theme, "bg/raised");
  if (general) {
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
    const avatar = 64;
    const avatarX = rect.x + 18;
    const avatarY = rect.y + (rect.height - avatar) / 2;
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
    drawText(context, general.glyph, avatarX + avatar / 2, avatarY + avatar / 2, {
      size: 34,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    drawText(
      context,
      general.name,
      avatarX + avatar + 14,
      rect.y + rect.height / 2,
      {
        size: 26,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
    return;
  }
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
  drawText(
    context,
    "＋",
    rect.x + rect.width / 2,
    rect.y + rect.height / 2 - 20,
    {
      size: 42,
      color: selected
        ? token(theme, "action/primary")
        : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    LOADOUT_EMPTY_SLOT_LABEL,
    rect.x + rect.width / 2,
    rect.y + rect.height / 2 + 28,
    {
      size: 20,
      color: selected
        ? token(theme, "action/primary")
        : token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
}

function drawAttr(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  label: string,
  value: string,
  x: number,
  y: number,
): number {
  const size = 24;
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
  return x + labelWidth + estimateTextWidth(value, size) + 22;
}

function drawGeneralRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rowLayout: LoadoutRowLayout,
): void {
  const { row, rect } = rowLayout;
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
  drawPressTint(context, theme, rect, 0);

  const leading = rowLayout.leadingRect;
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
  drawText(
    context,
    row.unlocked ? row.glyph : "？",
    leading.x + leading.width / 2,
    leading.y + leading.height / 2,
    {
      size: row.unlocked ? 38 : 34,
      color: row.unlocked
        ? token(theme, "text/primary")
        : token(theme, "text/disabled"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );

  drawText(
    context,
    row.name,
    rowLayout.nameRect.x,
    rowLayout.nameRect.y + rowLayout.nameRect.height / 2,
    {
      size: 28,
      color: row.unlocked
        ? token(theme, "text/primary")
        : token(theme, "text/disabled"),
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
      size: theme.typography.caption,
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
        size: theme.typography.caption,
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
      drawText(
        context,
        row.formationName,
        block.x + 12,
        block.y + 28,
        {
          size: 24,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "left",
          baseline: "middle",
          family: "serif",
        },
      );
      drawText(
        context,
        LOADOUT_FORMATION_HINT,
        block.x + 12,
        block.y + 64,
        {
          size: theme.typography.caption,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "middle",
        },
      );
    }
  } else if (rowLayout.fragmentBarRect && rowLayout.fragmentTextRect) {
    const bar = rowLayout.fragmentBarRect;
    drawText(
      context,
      "碎片",
      rowLayout.attrsRect.x,
      bar.y + bar.height / 2,
      {
        size: theme.typography.caption,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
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
    drawText(
      context,
      row.fragmentText,
      rowLayout.fragmentTextRect.x,
      rowLayout.fragmentTextRect.y + 16,
      {
        size: theme.typography.caption,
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
  readonly selectedSlot: number;
  readonly filter: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly validation: LoadoutValidation;
  readonly byId: ReadonlyMap<string, LoadoutGeneralRow>;
  readonly fullRows: readonly LoadoutGeneralRow[];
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

  drawText(
    context,
    LOADOUT_SLOT_HEADING,
    layout.slotHeadingX,
    layout.slotHeadingY + 18,
    {
      size: 26,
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
    layout.slotHintY + 18,
    {
      size: theme.typography.caption,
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
    );
    drawPressTint(context, theme, layout.slotRects[index], theme.radius.panel);
  }

  for (const chip of layout.filterChips) {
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
      const labelWidth = estimateTextWidth(chip.label, 26);
      drawText(
        context,
        chip.label,
        chip.rect.x + (chip.rect.width - labelWidth) / 2,
        chip.rect.y + chip.rect.height / 2,
        {
          size: 26,
          color: token(theme, "text/on-primary"),
          weight: "bold",
          align: "left",
          baseline: "middle",
        },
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
      const labelWidth = estimateTextWidth(chip.label, 26);
      drawText(
        context,
        chip.label,
        chip.rect.x + (chip.rect.width - labelWidth) / 2,
        chip.rect.y + chip.rect.height / 2,
        {
          size: 26,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "middle",
        },
      );
    }
    drawPressTint(context, theme, chip.rect, theme.radius.pill);
  }

  for (const rowLayout of layout.rows) {
    drawGeneralRow(context, theme, rowLayout);
  }

  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(0, layout.bottomBarRect.y, LOGICAL_WIDTH, 1);
  context.fillRect(0, layout.navRect.y, LOGICAL_WIDTH, 1);
  context.restore();

  drawText(
    context,
    layout.statusText,
    layout.statusX,
    layout.statusY,
    {
      size: 24,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawButton(context, theme, {
    id: "loadout-save",
    rect: layout.saveButtonRect,
    label: LOADOUT_SAVE_LABEL,
    variant: "primary",
  });

  for (const item of layout.navItems) {
    drawButton(context, theme, {
      id: `loadout-nav-${item.id}`,
      rect: item.rect,
      label: item.label,
      variant: item.id === "lineup" ? "primary" : "secondary",
    });
  }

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
    const lineTop = banner.y + (banner.height - layout.bannerLines.length * 31) / 2;
    layout.bannerLines.forEach((line, index) => {
      drawText(context, line, banner.x + 20, lineTop + index * 31, {
        size: theme.typography.caption,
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

function drawDetailModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: LoadoutDetailLayout,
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
      baseline: "middle",
      family: "serif",
    },
  );
  drawCloseButton(context, theme, layout.closeVisualRect);

  layout.infoLines.forEach((line, index) => {
    drawText(
      context,
      line,
      card.x + 28,
      layout.infoTop + index * layout.infoLineHeight,
      {
        size: layout.infoFontSize,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "top",
      },
    );
  });
  const captionSize = theme.typography.caption;
  const captionLineHeight = Math.round(captionSize * theme.lineHeight);
  layout.formationLines.forEach((line, index) => {
    drawText(
      context,
      line,
      card.x + 28,
      layout.formationTop + index * captionLineHeight,
      {
        size: index === 0 ? layout.infoFontSize : captionSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });

  for (const section of layout.equipmentSections) {
    drawText(
      context,
      section.label,
      card.x + 28,
      section.labelY + 16,
      {
        size: layout.infoFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
    for (const button of section.options) {
      const option = button.option;
      const state = option.equippedHere
        ? "focused"
        : option.selectable
          ? "normal"
          : "disabled";
      const sublabel = option.selectable
        ? `${option.effectText} · ${option.equippedHere ? "当前" : "可装备"}`
        : option.locked
          ? `未解锁（碎片 ${option.fragmentText}）`
          : option.equippedByOtherName
            ? `已被${option.equippedByOtherName}装备`
            : option.reason ?? "不可用";
      drawButton(context, theme, {
        id: `detail-${section.slot}-${option.id ?? "empty"}`,
        rect: button.rect,
        label: option.name,
        sublabel,
        variant: option.equippedHere ? "primary" : "secondary",
        state,
      });
    }
  }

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
  readonly selectedSlot: number;
  readonly selectedCount: number;
  readonly maxSelected: number;
  readonly statusText: string;
  readonly rows: readonly LoadoutGeneralRow[];
  readonly validation: LoadoutValidation;
  readonly modal: LoadoutModal;
  readonly lastNotice: LoadoutNotice | null;
  readonly saveError: string | null;
  readonly savedCount: number;
  readonly dirty: boolean;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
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
  let savedCount = 0;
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

  const currentRows = (): readonly LoadoutGeneralRow[] =>
    buildGeneralRows(catalog, currentSave, working, filter);
  const allRows = (): readonly LoadoutGeneralRow[] =>
    buildGeneralRows(catalog, currentSave, working, "全部");
  const currentValidation = (): LoadoutValidation =>
    validateLoadout(catalog, currentSave, buildLoadoutState(catalog, working));
  const computeLayout = (): LoadoutLayout =>
    computeLoadoutLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      slots: working.slots,
      selectedSlot: working.selectedSlot,
      filter,
      rows: currentRows(),
      issues: currentValidation().issues,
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
    return Object.freeze({
      pageId: LOADOUT_PAGE_ID,
      screenId: LOADOUT_SCREEN_ID,
      stateIds: Object.freeze(stateIds),
      primaryStateId: stateIds[0] ?? "SCR02-L01",
      modalStateId,
      filter,
      slots: Object.freeze([...working.slots]),
      selectedSlot: working.selectedSlot,
      selectedCount,
      maxSelected: catalog.maxSelectedGenerals,
      statusText,
      rows,
      validation,
      modal,
      lastNotice,
      saveError,
      savedCount,
      dirty: isDirtyInternal(),
      entered,
      safeArea,
    });
  };

  const isDirtyInternal = (): boolean => {
    const current = buildLoadoutState(catalog, working);
    return loadoutSignature(current) !== loadoutSignature(lastSavedLoadout);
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
    modal = Object.freeze({ type: "detail", generalId });
  };

  const openFormation = (formationId: string): void => {
    if (!catalog.getFormation(formationId)) return;
    modal = Object.freeze({ type: "formation", formationId });
  };

  const closeModal = (): boolean => {
    if (modal === null) return false;
    modal = null;
    return true;
  };

  const saveCurrent = (): boolean => {
    const loadout = buildLoadoutState(catalog, working);
    const result = options.saveStore.update((draft) => {
      draft.loadout = cloneLoadout(loadout);
    });
    if (!result.ok) {
      saveError = `${result.code}: ${result.message}`;
      notify("failure", `保存失败：${result.message}`);
      return false;
    }
    currentSave = result.value.save;
    saveReady = true;
    lastSavedLoadout = cloneLoadout(loadout);
    savedCount += 1;
    saveError = null;
    notify("success", "阵容已保存");
    const snapshot = buildState();
    options.onSaved?.(loadout, snapshot);
    return true;
  };

  const resetDefault = (): void => {
    const defaults = createDefaultLoadout(catalog, currentSave.unlocked);
    working = Object.freeze({
      ...loadoutStateToWorking(catalog, defaults),
      selectedSlot: 0,
    });
    notify("info", "已回退默认阵容（关羽、空装备）");
  };

  const requestBack = (source: LoadoutBackSource): boolean => {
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

  const refreshFromStore = (): void => {
    const storeState = options.saveStore.getState();
    if (storeState) {
      currentSave = storeState.save;
      saveReady = true;
    }
  };

  const handleFormationInput = (input: TouchInput): boolean => {
    if (input.type !== "tap" || modal?.type !== "formation") return true;
    const view = getFormationView(catalog, modal.formationId);
    if (!view) {
      modal = null;
      return true;
    }
    const layout = computeFormationModalLayout(theme, view, {
      logicalHeight: safeArea.logicalHeight,
    });
    const hit = hitTestFormationModal(layout, input.x, input.y);
    if (hit === "close" || hit === "dismiss") {
      modal = null;
    }
    return true;
  };

  const handleDetailInput = (input: TouchInput): boolean => {
    if (modal?.type !== "detail") return true;
    if (input.type !== "tap") return true;
    const detail = getGeneralDetail(catalog, currentSave, working, modal.generalId);
    if (!detail) {
      modal = null;
      return true;
    }
    const layout = computeLoadoutDetailLayout(theme, detail, safeArea.logicalHeight);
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
      layout.removeButtonRect &&
      inside(layout.removeButtonRect, input.x, input.y)
    ) {
      const result = removeGeneralFromWorking(catalog, working, modal.generalId);
      if (applyWorkingResult(result)) {
        modal = null;
      }
      return true;
    }
    for (const section of layout.equipmentSections) {
      for (const button of section.options) {
        if (!inside(button.rect, input.x, input.y)) continue;
        if (!button.option.selectable) {
          notify(
            "failure",
            button.option.reason ?? button.option.statusText ?? "不可装备",
          );
          return true;
        }
        const result = setGeneralEquipment(
          catalog,
          currentSave,
          working,
          modal.generalId,
          section.slot,
          button.option.id,
        );
        applyWorkingResult(result);
        return true;
      }
    }
    return true;
  };

  const page: LoadoutPage = {
    id: LOADOUT_PAGE_ID,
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
      const rows = currentRows();
      const all = allRows();
      const model: LoadoutRenderModel = Object.freeze({
        slots: working.slots,
        selectedSlot: working.selectedSlot,
        filter,
        rows,
        validation: currentValidation(),
        byId: new Map(all.map((row) => [row.id, row])),
        fullRows: all,
      });
      drawLoadout(frame.context, theme, layout, model);
      if (modal?.type === "formation") {
        const view = getFormationView(catalog, modal.formationId);
        if (view) {
          const formationLayout = computeFormationModalLayout(theme, view, {
            logicalHeight: safeArea.logicalHeight,
          });
          drawFormationModal(frame.context, theme, formationLayout);
        }
      } else if (modal?.type === "detail") {
        const detail = getGeneralDetail(catalog, currentSave, working, modal.generalId);
        if (detail) {
          const detailLayout = computeLoadoutDetailLayout(theme, detail, safeArea.logicalHeight);
          drawDetailModal(frame.context, theme, detailLayout);
        }
      }
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap" && input.type !== "longPress") {
        return false;
      }
      if (modal?.type === "formation") {
        return handleFormationInput(input);
      }
      if (modal?.type === "detail") {
        return handleDetailInput(input);
      }
      const layout = computeLayout();
      const backHit = hitTestTitleBar(layout.titleBar, input.x, input.y);
      if (input.type === "tap" && backHit?.kind === "back") {
        return requestBack("title");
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
        for (const rowLayout of layout.rows) {
          if (inside(rowLayout.rect, input.x, input.y)) {
            openDetail(rowLayout.row.id);
            return true;
          }
        }
        return false;
      }
      for (let index = 0; index < layout.slotRects.length; index += 1) {
        if (inside(layout.slotRects[index], input.x, input.y)) {
          const result = selectSlot(catalog, working, index);
          if (result.ok) {
            working = result.value;
          } else {
            notify("failure", result.message);
          }
          return true;
        }
      }
      for (const chip of layout.filterChips) {
        if (inside(chip.hitRect, input.x, input.y) && !inside(chip.rect, input.x, input.y)) {
          filter = chip.label;
          return true;
        }
        if (inside(chip.rect, input.x, input.y)) {
          filter = chip.label;
          return true;
        }
      }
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
        const result = assignGeneralToSelectedSlot(
          catalog,
          currentSave,
          working,
          rowLayout.row.id,
        );
        applyWorkingResult(result);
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
            options.onNavigate?.(item.id as LoadoutNavTarget);
          }
          return true;
        }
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
        // Leave confirmation is handled by the caller-provided hook if present.
        if (options.onBack) {
          options.onBack(source, state);
          return;
        }
        app.popPage();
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
  | { readonly kind: "filter"; readonly value: string }
  | { readonly kind: "row"; readonly generalId: string }
  | { readonly kind: "formation"; readonly generalId: string; readonly formationId: string }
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
  for (let index = 0; index < layout.slotRects.length; index += 1) {
    if (inside(layout.slotRects[index], x, y)) {
      return Object.freeze({ kind: "slot", index });
    }
  }
  for (const chip of layout.filterChips) {
    if (inside(chip.hitRect, x, y)) {
      return Object.freeze({ kind: "filter", value: chip.label });
    }
  }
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


