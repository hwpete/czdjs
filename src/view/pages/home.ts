import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import {
  HOME_ACTIVE_NAV_ID,
  HOME_BRAND_TITLE,
  HOME_CAPSULE_LABEL,
  HOME_LADDER_TEXT,
  HOME_MODE_LABEL,
  HOME_NAV_ITEMS,
  HOME_NO_POPUP_WINDOW_MS,
  HOME_PAGE_ID,
  HOME_PROFILE_LABEL,
  HOME_RAIL_COLLAPSE_GLYPH,
  HOME_RAIL_COLLAPSE_LABEL,
  HOME_RAIL_EXPAND_GLYPH,
  HOME_RAIL_EXPAND_LABEL,
  HOME_RAIL_ITEMS,
  HOME_SCREEN_ID,
  HOME_SELECTED_MODE_ID,
  HOME_SETTINGS_GLYPH,
  HOME_SETTINGS_LABEL,
  HOME_SIDEBAR_REVISIT_GLYPH,
  HOME_SIDEBAR_REVISIT_LABEL,
  HOME_STATE_IDS,
  HOME_TEACHING_CONTINUE,
  HOME_TEACHING_PAUSED_LABEL,
  HOME_TEACHING_REQUIRED_TEXT,
  HOME_TUTORIAL_GLYPH,
  HOME_TUTORIAL_LABEL,
  buildInvalidLoadoutNotice,
  buildLadderClosedNotice,
  buildPlayerDisabledNotice,
  createHomeLoadoutCatalog,
  evaluateHomeLoadout,
  hasHomeHistory,
  homeAllowsPopups,
  resolveHomeBaseStateId,
} from "../../core/home/index.ts";
import type {
  HomeLoadoutSummary,
  HomeModeId,
  HomeNotice,
  HomeRailItemId,
  HomeStateId,
  HomeTableRows,
} from "../../core/home/index.ts";
import { createDefaultSave } from "../../core/save/index.ts";
import type { SaveData, SaveState, SaveStore } from "../../core/save/index.ts";
import type { SettingsPreferences } from "../../core/settings/index.ts";
import type { ProfileIdentityInput } from "../../core/profile/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint } from "../ui/button.ts";
import type { ButtonSpec } from "../ui/button.ts";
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
import {
  computeSafeAreaInsets,
  getCapsuleAwareContentRight,
} from "../ui/safe-area.ts";
import type {
  LogicalCapsuleRect,
  SafeAreaInsets,
} from "../ui/safe-area.ts";
import {
  openQuitGameConfirm,
} from "./confirm.ts";
import type { ConfirmResolveEvent } from "./confirm.ts";
import { openComingSoon } from "./coming-soon.ts";
import { DEX_PAGE_ID, openDexPage } from "./dex.ts";
import { LOADOUT_PAGE_ID, openLoadoutPage } from "./loadout.ts";
import { openProfilePage } from "./profile.ts";
import { openReferencePage, REFERENCE_PAGE_ID } from "./reference.ts";
import { openSettingsPage } from "./settings.ts";
const SETTINGS_PAGE_ID = "SCR-10";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export const HOME_TOPBAR_HEIGHT = 104;
export const HOME_NAV_HEIGHT = 110;
export const HOME_CAPSULE_WIDTH = 166;
export const HOME_CAPSULE_HEIGHT = 52;
export const HOME_AVATAR_SIZE = 72;
export const HOME_MODE_BUTTON_WIDTH = 260;
export const HOME_MODE_BUTTON_HEIGHT = 138;
export const HOME_MODE_GAP = 12;
export const HOME_RAIL_WIDTH = 100;
export const HOME_RAIL_COLLAPSED_WIDTH = 72;
export const HOME_RAIL_HANDLE_HEIGHT = 88;
export const HOME_RAIL_COLLAPSE_HEIGHT = 56;
export const HOME_RAIL_ITEM_HEIGHT = 132;
export const HOME_RAIL_ITEM_HEIGHT_LARGE = 148;
export const HOME_RAIL_ITEM_GAP = 10;
export const HOME_RAIL_DOC_EXTRA_MARGIN = 10;
export const HOME_SIDEBAR_PLACEHOLDER_HEIGHT = 60;
export const HOME_NOTICE_MIN_HEIGHT = 88;
export const HOME_NOTICE_ACTION_HEIGHT = 48;

export interface HomeModeButtonLayout {
  readonly id: "ai" | "player" | "teaching";
  readonly glyph: string;
  readonly label: string;
  readonly tag: string | null;
  readonly enabled: boolean;
  readonly primary: boolean;
  readonly visualRect: Rect;
  readonly hitRect: Rect;
  readonly glyphSize: number;
  readonly labelSize: number;
  readonly tagSize: number;
  readonly glyphCenterY: number;
  readonly labelCenterY: number;
  readonly tagRect: Rect | null;
}

export interface HomeTopIconLayout {
  readonly id: "settings" | "tutorial";
  readonly glyph: string;
  readonly label: string;
  readonly hitRect: Rect;
  readonly iconRect: Rect;
  readonly iconSize: number;
  readonly iconGlyphSize: number;
  readonly labelSize: number;
  readonly labelCenterX: number;
  readonly labelTop: number;
}

export interface HomeRailItemLayout {
  readonly id: HomeRailItemId;
  readonly glyph: string;
  readonly label: string;
  readonly tag: string;
  readonly group: "commerce" | "reference";
  readonly visualRect: Rect;
  readonly hitRect: Rect;
  readonly iconRect: Rect;
  readonly iconGlyphSize: number;
  readonly labelFontSize: number;
  readonly labelChars: readonly {
    readonly char: string;
    readonly cx: number;
    readonly cy: number;
  }[];
  readonly tagRect: Rect;
  readonly tagFontSize: number;
}

export interface HomeRailLayout {
  readonly expanded: boolean;
  readonly rect: Rect;
  readonly handleRect: Rect | null;
  readonly handleHitRect: Rect | null;
  readonly handleGlyphRect: Rect | null;
  readonly handleGlyph: string;
  readonly handleLabel: string;
  readonly handleFontSize: number;
  readonly collapseRect: Rect | null;
  readonly collapseHitRect: Rect | null;
  readonly collapseGlyphRect: Rect | null;
  readonly collapseLabelX: number;
  readonly collapseLabelY: number;
  readonly items: readonly HomeRailItemLayout[];
}

export interface HomeNavButtonLayout {
  readonly id: "lineup" | "battle" | "dex";
  readonly label: string;
  readonly visualRect: Rect;
  readonly hitRect: Rect;
  readonly active: boolean;
  readonly labelSize: number;
}

export interface HomeNoticeLayout {
  readonly notice: HomeNotice;
  readonly rect: Rect;
  readonly lines: readonly string[];
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly textX: number;
  readonly textTop: number;
  readonly actionRect: Rect | null;
  readonly actionLabel: string | null;
  readonly actionFontSize: number;
}

export interface HomeLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly railExpanded?: boolean;
  readonly teachingPaused?: boolean;
  readonly guard?: boolean;
  readonly profileGlyph?: string;
  readonly notice?: HomeNotice | null;
}

export interface HomeLayout {
  readonly screenId: typeof HOME_SCREEN_ID;
  readonly guard: boolean;
  readonly guardText: string;
  readonly guardFontSize: number;
  readonly guardCenterY: number;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly topbarRect: Rect;
  readonly topbarDividerY: number;
  readonly capsuleRect: Rect;
  readonly capsuleFontSize: number;
  readonly capsulePlaceholderVisible: boolean;
  readonly avatarCenter: { readonly x: number; readonly y: number };
  readonly avatarRadius: number;
  readonly avatarGlyph: string;
  readonly avatarGlyphSize: number;
  readonly profileLabelX: number;
  readonly profileLabelCenterY: number;
  readonly profileLabelSize: number;
  readonly accountHitRect: Rect;
  readonly settings: HomeTopIconLayout;
  readonly tutorial: HomeTopIconLayout;
  readonly mainRect: Rect;
  readonly brandText: string;
  readonly brandTop: number;
  readonly brandFontSize: number;
  readonly brandRuleRect: Rect;
  readonly modeLabelText: string;
  readonly modeLabelTop: number;
  readonly modeLabelSize: number;
  readonly modeButtons: readonly HomeModeButtonLayout[];
  readonly ladderVisible: boolean;
  readonly ladderRect: Rect | null;
  readonly ladderHitRect: Rect | null;
  readonly ladderFontSize: number;
  readonly rail: HomeRailLayout;
  readonly sidebarPlaceholderRect: Rect;
  readonly sidebarPlaceholderIconRect: Rect;
  readonly sidebarPlaceholderFontSize: number;
  readonly sidebarPlaceholderTextX: number;
  readonly sidebarPlaceholderText: string;
  readonly notice: HomeNoticeLayout | null;
  readonly navRect: Rect;
  readonly navDividerY: number;
  readonly navButtons: readonly HomeNavButtonLayout[];
}

const RAIL_LEFT = 8;
const CONTENT_MARGIN = 16;
const SECTION_GAP = 20;
const LADDER_HEIGHT = 36;

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function rect(x: number, y: number, width: number, height: number): Rect {
  return Object.freeze({ x, y, width, height });
}

function computeNoticeLayout(
  theme: UiTheme,
  notice: HomeNotice,
  topbarBottom: number,
): HomeNoticeLayout {
  const x = 12;
  const width = LOGICAL_WIDTH - 24;
  const fontSize = theme.typography.body;
  const lineHeight = Math.round(fontSize * theme.lineHeight);
  const actionFontSize = theme.typography.caption;
  const actionLabel = notice.actionLabel;
  let actionRect: Rect | null = null;
  let actionWidth = 0;
  if (actionLabel !== null) {
    actionWidth = Math.ceil(estimateTextWidth(actionLabel, actionFontSize) + 28);
    actionRect = rect(
      x + width - 12 - actionWidth,
      topbarBottom + 8 + (HOME_NOTICE_MIN_HEIGHT - HOME_NOTICE_ACTION_HEIGHT) / 2,
      actionWidth,
      HOME_NOTICE_ACTION_HEIGHT,
    );
  }
  const paddingX = 14;
  const accentWidth = 8;
  const gap = 8;
  const textX = x + paddingX + accentWidth + gap;
  const textWidth =
    width -
    paddingX * 2 -
    accentWidth -
    gap -
    (actionRect ? actionWidth + 16 : 0);
  const lines = wrapTextLines(notice.text, fontSize, Math.max(120, textWidth), 3);
  const contentHeight = Math.max(
    HOME_NOTICE_MIN_HEIGHT,
    lines.length * lineHeight + 24,
  );
  const noticeRect = rect(x, topbarBottom + 8, width, contentHeight);
  const textTop = noticeRect.y + Math.round((contentHeight - lines.length * lineHeight) / 2);
  if (actionRect) {
    actionRect = rect(
      actionRect.x,
      noticeRect.y + (contentHeight - HOME_NOTICE_ACTION_HEIGHT) / 2,
      actionWidth,
      HOME_NOTICE_ACTION_HEIGHT,
    );
  }
  return Object.freeze({
    notice,
    rect: noticeRect,
    lines: Object.freeze(lines),
    fontSize,
    lineHeight,
    textX,
    textTop,
    actionRect,
    actionLabel,
    actionFontSize,
  });
}

function buildTopIcon(
  id: "settings" | "tutorial",
  glyph: string,
  label: string,
  x: number,
  centerY: number,
  theme: UiTheme,
): HomeTopIconLayout {
  const size = 88;
  const labelSize = theme.typography.caption;
  const contentHeight = 44 + 4 + labelSize;
  const contentTop = Math.round(centerY - contentHeight / 2);
  const iconTop = contentTop;
  const iconLeft = x + (size - 44);
  const iconRect = rect(iconLeft, iconTop, 44, 44);
  const hitRect = rect(x, centerY - size / 2, size, size);
  return Object.freeze({
    id,
    glyph,
    label,
    hitRect,
    iconRect,
    iconSize: 44,
    iconGlyphSize: theme.typography.caption,
    labelSize,
    labelCenterX: iconLeft + 22,
    labelTop: contentTop + 48,
  });
}

export function computeHomeLayout(
  theme: UiTheme,
  options: HomeLayoutOptions = {},
): HomeLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const railExpanded = options.railExpanded === true;
  const teachingPaused = options.teachingPaused === true;
  const guard = options.guard === true;

  const topbarRect = rect(0, safeTop, LOGICAL_WIDTH, HOME_TOPBAR_HEIGHT);
  const topbarCenterY = safeTop + HOME_TOPBAR_HEIGHT / 2;
  const topbarBottom = safeTop + HOME_TOPBAR_HEIGHT;
  const topbarDividerY = topbarBottom - 1;

  const hostCapsule = options.capsule ?? null;
  const capsuleRect = hostCapsule
    ? rect(
        hostCapsule.x,
        hostCapsule.y,
        hostCapsule.width,
        hostCapsule.height,
      )
    : rect(
        LOGICAL_WIDTH - 8 - HOME_CAPSULE_WIDTH,
        topbarCenterY - HOME_CAPSULE_HEIGHT / 2,
        HOME_CAPSULE_WIDTH,
        HOME_CAPSULE_HEIGHT,
      );
  const capsuleFontSize = theme.typography.micro;
  const capsulePlaceholderVisible = hostCapsule === null;

  const avatarCenter = Object.freeze({
    x: CONTENT_MARGIN + HOME_AVATAR_SIZE / 2,
    y: topbarCenterY,
  });
  const avatarRadius = HOME_AVATAR_SIZE / 2;
  const profileLabelSize = theme.typography.caption;
  const profileLabelX = CONTENT_MARGIN + HOME_AVATAR_SIZE + 16;
  const profileLabelWidth = estimateTextWidth(HOME_PROFILE_LABEL, profileLabelSize);
  const accountHitRect = rect(
    8,
    topbarCenterY - 44,
    profileLabelX + profileLabelWidth + 16 - 8,
    88,
  );

  const iconsRightLimit = hostCapsule
    ? getCapsuleAwareContentRight(
        hostCapsule,
        safeTop,
        safeTop + HOME_TOPBAR_HEIGHT,
        theme.touch.capsuleAvoid,
      )
    : Math.max(
        0,
        capsuleRect.x - 20,
      );
  const tutorialX = iconsRightLimit - 88;
  const settingsX = tutorialX - 12 - 88;
  const settings = buildTopIcon(
    "settings",
    HOME_SETTINGS_GLYPH,
    HOME_SETTINGS_LABEL,
    settingsX,
    topbarCenterY,
    theme,
  );
  const tutorial = buildTopIcon(
    "tutorial",
    HOME_TUTORIAL_GLYPH,
    HOME_TUTORIAL_LABEL,
    tutorialX,
    topbarCenterY,
    theme,
  );

  const navY = logicalHeight - safeBottom - HOME_NAV_HEIGHT;
  const navRect = rect(0, navY, LOGICAL_WIDTH, HOME_NAV_HEIGHT);
  const navDividerY = navY;
  const navGap = 12;
  const navPaddingX = 16;
  const navButtonWidth = (LOGICAL_WIDTH - navPaddingX * 2 - navGap * 2) / 3;
  const navButtonHeight = 92;
  const navButtonTop = navY + 10;
  const navLabelSize = theme.typography.glyphGeneral;
  const navButtons: HomeNavButtonLayout[] = HOME_NAV_ITEMS.map(
    (item, index) => {
      const visualRect = rect(
        navPaddingX + index * (navButtonWidth + navGap),
        navButtonTop,
        navButtonWidth,
        navButtonHeight,
      );
      return Object.freeze({
        id: item.id,
        label: item.label,
        visualRect,
        hitRect: visualRect,
        active: item.id === HOME_ACTIVE_NAV_ID,
        labelSize: navLabelSize,
      });
    },
  );

  const noticeLayout: HomeNoticeLayout | null = null;
  const mainTop = topbarBottom;
  const mainRect = rect(0, mainTop, LOGICAL_WIDTH, Math.max(0, navY - mainTop));

  const brandFontSize = 78;
  const brandTop = mainTop + 52;
  const brandRuleRect = rect(
    (LOGICAL_WIDTH - 280) / 2,
    brandTop + brandFontSize + 14,
    280,
    1,
  );
  const modeLabelSize = theme.typography.body;
  const modeLabelText = teachingPaused
    ? HOME_TEACHING_PAUSED_LABEL
    : HOME_MODE_LABEL;

  const glyphSize = theme.typography.glyphTroop;
  const modeLabelSizeForButton = theme.typography.glyphGeneral;
  const tagSize = theme.typography.micro;
  const modeButtonWidth = HOME_MODE_BUTTON_WIDTH;
  const modeButtonHeight = HOME_MODE_BUTTON_HEIGHT;
  const modeGap = HOME_MODE_GAP;
  const groupWidth = modeButtonWidth * 2 + modeGap;
  const firstModeX = (LOGICAL_WIDTH - groupWidth) / 2;
  const secondModeX = firstModeX + modeButtonWidth + modeGap;

  const buildModeButton = (
    id: "ai" | "player" | "teaching",
    glyph: string,
    label: string,
    tag: string | null,
    enabled: boolean,
    primary: boolean,
    x: number,
    y: number,
  ): HomeModeButtonLayout => {
    const visualRect = rect(x, y, modeButtonWidth, modeButtonHeight);
    const contentHeight = glyphSize + 6 + modeLabelSizeForButton;
    const contentTop = y + Math.max(10, Math.round((modeButtonHeight - contentHeight) / 2));
    let tagRect: Rect | null = null;
    if (tag !== null) {
      const width = Math.ceil(estimateTextWidth(tag, tagSize) + 12);
      const height = tagSize + 8;
      tagRect = rect(
        visualRect.x + visualRect.width - 6 - width,
        visualRect.y + 6,
        width,
        height,
      );
    }
    return Object.freeze({
      id,
      glyph,
      label,
      tag,
      enabled,
      primary,
      visualRect,
      hitRect: visualRect,
      glyphSize,
      labelSize: modeLabelSizeForButton,
      tagSize,
      glyphCenterY: contentTop + glyphSize / 2,
      labelCenterY: contentTop + glyphSize + 6 + modeLabelSizeForButton / 2,
      tagRect,
    });
  };

  const modeBodyTop = brandRuleRect.y + brandRuleRect.height + 1;
  const modeBodyBottom = navY - 20;
  const modeBodyHeight = Math.max(0, modeBodyBottom - modeBodyTop);
  const ladderVisible = !teachingPaused;
  const blockHeight =
    modeLabelSize +
    SECTION_GAP +
    modeButtonHeight +
    (ladderVisible ? 16 + LADDER_HEIGHT : 0);
  const blockTop =
    modeBodyTop + Math.max(0, Math.round((modeBodyHeight - blockHeight) / 2));
  const modeLabelTop = blockTop;
  const modeButtonsTop = modeLabelTop + modeLabelSize + SECTION_GAP;
  const modeButtons: HomeModeButtonLayout[] = teachingPaused
    ? [
        buildModeButton(
          "teaching",
          HOME_TEACHING_CONTINUE.glyph,
          HOME_TEACHING_CONTINUE.label,
          HOME_TEACHING_CONTINUE.tag,
          true,
          true,
          firstModeX,
          modeButtonsTop,
        ),
        buildModeButton(
          "player",
          "玩",
          "玩家",
          "未开放",
          false,
          false,
          secondModeX,
          modeButtonsTop,
        ),
      ]
    : [
        buildModeButton(
          "ai",
          "人",
          "人机",
          null,
          true,
          true,
          firstModeX,
          modeButtonsTop,
        ),
        buildModeButton(
          "player",
          "玩",
          "玩家",
          "未开放",
          false,
          false,
          secondModeX,
          modeButtonsTop,
        ),
      ];

  let ladderRect: Rect | null = null;
  let ladderHitRect: Rect | null = null;
  const ladderFontSize = theme.typography.caption;
  if (ladderVisible) {
    const ladderWidth = Math.max(
      88,
      Math.ceil(estimateTextWidth(HOME_LADDER_TEXT, ladderFontSize) + 28),
    );
    ladderRect = rect(
      (LOGICAL_WIDTH - ladderWidth) / 2,
      modeButtonsTop + modeButtonHeight + 16,
      ladderWidth,
      LADDER_HEIGHT,
    );
    ladderHitRect = rect(
      ladderRect.x - 12,
      ladderRect.y - 8,
      ladderRect.width + 24,
      ladderRect.height + 16,
    );
  }

  const mainCenterY = mainTop + Math.round((navY - mainTop) / 2);
  const itemHeight =
    theme.preferences.largeText === true
      ? HOME_RAIL_ITEM_HEIGHT_LARGE
      : HOME_RAIL_ITEM_HEIGHT;
  const railLabelFontSize = theme.typography.caption;
  const railTagFontSize = Math.min(theme.typography.micro, 23);
  const rail: HomeRailLayout = (() => {
    if (!railExpanded) {
      const handleRect = rect(
        RAIL_LEFT,
        mainCenterY - HOME_RAIL_HANDLE_HEIGHT / 2,
        HOME_RAIL_COLLAPSED_WIDTH,
        HOME_RAIL_HANDLE_HEIGHT,
      );
      const handleHitRect = rect(
        RAIL_LEFT - 8,
        handleRect.y - 8,
        HOME_RAIL_COLLAPSED_WIDTH + 16,
        HOME_RAIL_HANDLE_HEIGHT + 16,
      );
      const handleGlyphRect = rect(
        handleRect.x + (handleRect.width - 36) / 2,
        handleRect.y + 16,
        36,
        32,
      );
      return Object.freeze({
        expanded: false,
        rect: rect(RAIL_LEFT, handleRect.y, HOME_RAIL_COLLAPSED_WIDTH, HOME_RAIL_HANDLE_HEIGHT),
        handleRect,
        handleHitRect,
        handleGlyphRect,
        handleGlyph: HOME_RAIL_EXPAND_GLYPH,
        handleLabel: HOME_RAIL_EXPAND_LABEL,
        handleFontSize: railLabelFontSize,
        collapseRect: null,
        collapseHitRect: null,
        collapseGlyphRect: null,
        collapseLabelX: 0,
        collapseLabelY: 0,
        items: Object.freeze([]),
      });
    }
    const itemCount = HOME_RAIL_ITEMS.length;
    const totalHeight =
      HOME_RAIL_COLLAPSE_HEIGHT +
      HOME_RAIL_ITEM_GAP +
      itemCount * itemHeight +
      (itemCount - 1) * HOME_RAIL_ITEM_GAP +
      HOME_RAIL_DOC_EXTRA_MARGIN;
    const railTop = Math.max(
      mainTop + 8,
      mainCenterY - Math.round(totalHeight / 2),
    );
    const collapseRect = rect(
      RAIL_LEFT,
      railTop,
      HOME_RAIL_WIDTH,
      HOME_RAIL_COLLAPSE_HEIGHT,
    );
    const collapseHitRect = rect(
      RAIL_LEFT,
      collapseRect.y - 16,
      HOME_RAIL_WIDTH,
      HOME_RAIL_COLLAPSE_HEIGHT + 32,
    );
    const collapseGlyphRect = rect(
      collapseRect.x + 16,
      collapseRect.y + (HOME_RAIL_COLLAPSE_HEIGHT - 30) / 2,
      30,
      30,
    );
    const items: HomeRailItemLayout[] = [];
    let cursor = collapseRect.y + HOME_RAIL_COLLAPSE_HEIGHT + HOME_RAIL_ITEM_GAP;
    HOME_RAIL_ITEMS.forEach((item, index) => {
      if (index === itemCount - 1) {
        cursor += HOME_RAIL_DOC_EXTRA_MARGIN;
      }
      const visualRect = rect(RAIL_LEFT, cursor, HOME_RAIL_WIDTH, itemHeight);
      const contentHeight =
        44 +
        4 +
        2 * (railLabelFontSize + 2) +
        4 +
        (railTagFontSize + 4);
      const contentTop = visualRect.y + Math.max(4, Math.round((itemHeight - contentHeight) / 2));
      const iconRect = rect(
        visualRect.x + (HOME_RAIL_WIDTH - 44) / 2,
        contentTop,
        44,
        44,
      );
      const labelStartY = iconRect.y + 44 + 4;
      const labelChars = Array.from(item.label).map((char, charIndex) =>
        Object.freeze({
          char,
          cx: visualRect.x + HOME_RAIL_WIDTH / 2,
          cy: labelStartY + charIndex * (railLabelFontSize + 2) + railLabelFontSize / 2,
        }),
      );
      const tagWidth = Math.ceil(estimateTextWidth(item.tag, railTagFontSize) + 8);
      const tagHeight = railTagFontSize + 4;
      const tagRect = rect(
        visualRect.x + Math.round((HOME_RAIL_WIDTH - tagWidth) / 2),
        labelStartY + 2 * (railLabelFontSize + 2) + 4,
        tagWidth,
        tagHeight,
      );
      items.push(
        Object.freeze({
          id: item.id,
          glyph: item.glyph,
          label: item.label,
          tag: item.tag,
          group: item.group,
          visualRect,
          hitRect: visualRect,
          iconRect,
          iconGlyphSize: theme.typography.caption,
          labelFontSize: railLabelFontSize,
          labelChars: Object.freeze(labelChars),
          tagRect,
          tagFontSize: railTagFontSize,
        }),
      );
      cursor += itemHeight + HOME_RAIL_ITEM_GAP;
    });
    return Object.freeze({
      expanded: true,
      rect: rect(
        RAIL_LEFT,
        railTop,
        HOME_RAIL_WIDTH,
        cursor - HOME_RAIL_ITEM_GAP - railTop,
      ),
      handleRect: null,
      handleHitRect: null,
      handleGlyphRect: null,
      handleGlyph: "",
      handleLabel: "",
      handleFontSize: railLabelFontSize,
      collapseRect,
      collapseHitRect,
      collapseGlyphRect,
      collapseLabelX: collapseGlyphRect.x + 30 + 6,
      collapseLabelY: collapseRect.y + collapseRect.height / 2,
      items: Object.freeze(items),
    });
  })();

  const sidebarFontSize = theme.typography.caption;
  const sidebarTextWidth = estimateTextWidth(
    HOME_SIDEBAR_REVISIT_LABEL,
    sidebarFontSize,
  );
  const sidebarWidth = Math.ceil(16 * 2 + 34 + 8 + sidebarTextWidth + 16);
  const sidebarPlaceholderRect = rect(
    12,
    navY - 18 - HOME_SIDEBAR_PLACEHOLDER_HEIGHT,
    sidebarWidth,
    HOME_SIDEBAR_PLACEHOLDER_HEIGHT,
  );
  const sidebarPlaceholderIconRect = rect(
    sidebarPlaceholderRect.x + 16,
    sidebarPlaceholderRect.y +
      (HOME_SIDEBAR_PLACEHOLDER_HEIGHT - 34) / 2,
    34,
    34,
  );
  const sidebarPlaceholderTextX =
    sidebarPlaceholderIconRect.x + 34 + 8;

  const profileGlyph = (() => {
    const trimmed = (options.profileGlyph ?? "").trim();
    return trimmed.length > 0 ? Array.from(trimmed)[0] ?? "主" : "主";
  })();

  return Object.freeze({
    screenId: HOME_SCREEN_ID,
    guard,
    guardText: HOME_TEACHING_REQUIRED_TEXT,
    guardFontSize: theme.typography.body,
    guardCenterY: logicalHeight / 2,
    safeTop,
    safeBottom,
    logicalHeight,
    topbarRect,
    topbarDividerY,
    capsuleRect,
    capsuleFontSize,
    capsulePlaceholderVisible,
    avatarCenter,
    avatarRadius,
    avatarGlyph: profileGlyph,
    avatarGlyphSize: theme.typography.glyphGeneral,
    profileLabelX,
    profileLabelCenterY: topbarCenterY,
    profileLabelSize,
    accountHitRect,
    settings,
    tutorial,
    mainRect,
    brandText: HOME_BRAND_TITLE,
    brandTop,
    brandFontSize,
    brandRuleRect,
    modeLabelText,
    modeLabelTop,
    modeLabelSize,
    modeButtons: Object.freeze(modeButtons),
    ladderVisible,
    ladderRect,
    ladderHitRect,
    ladderFontSize,
    rail,
    sidebarPlaceholderRect,
    sidebarPlaceholderIconRect,
    sidebarPlaceholderFontSize: sidebarFontSize,
    sidebarPlaceholderTextX,
    sidebarPlaceholderText: HOME_SIDEBAR_REVISIT_LABEL,
    notice: noticeLayout,
    navRect,
    navDividerY: navDividerY,
    navButtons: Object.freeze(navButtons),
  });
}

function drawTopIcon(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  icon: HomeTopIconLayout,
): void {
  const { iconRect } = icon;
  fillRoundedRect(
    context,
    iconRect.x,
    iconRect.y,
    iconRect.width,
    iconRect.height,
    theme.radius.button,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    iconRect.x,
    iconRect.y,
    iconRect.width,
    iconRect.height,
    theme.radius.button,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawText(
    context,
    icon.glyph,
    iconRect.x + iconRect.width / 2,
    iconRect.y + iconRect.height / 2,
    {
      size: icon.iconGlyphSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    icon.label,
    icon.labelCenterX,
    icon.labelTop,
    {
      size: icon.labelSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "top",
    },
  );
  drawPressTint(context, theme, iconRect, theme.radius.button);
}

function drawModeButton(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  button: HomeModeButtonLayout,
): void {
  const rect = button.visualRect;
  const radius = theme.radius.overlay;
  const fill = button.enabled
    ? button.primary
      ? token(theme, "bg/raised2")
      : token(theme, "bg/raised")
    : token(theme, "bg/raised");
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    radius,
    fill,
  );
  if (button.enabled) {
    drawPressTint(context, theme, rect, radius);
  }
  if (button.enabled && button.primary) {
    strokeRoundedRect(
      context,
      rect.x - 3,
      rect.y - 3,
      rect.width + 6,
      rect.height + 6,
      radius + 2,
      token(theme, "accent-soft"),
      theme.stroke.l2,
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      token(theme, "action/primary"),
      Math.max(3, theme.stroke.selected),
    );
  } else if (button.enabled) {
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  } else {
    drawDashedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      token(theme, "line/strong"),
      Math.max(1, theme.stroke.l1),
      12,
      8,
    );
  }
  const glyphColor = button.enabled
    ? token(theme, "text/primary")
    : token(theme, "text/disabled");
  const labelColor = button.enabled
    ? token(theme, "text/primary")
    : token(theme, "text/disabled");
  drawText(
    context,
    button.glyph,
    rect.x + rect.width / 2,
    button.glyphCenterY,
    {
      size: button.glyphSize,
      color: glyphColor,
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  drawText(
    context,
    button.label,
    rect.x + rect.width / 2,
    button.labelCenterY,
    {
      size: button.labelSize,
      color: labelColor,
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  if (button.tag && button.tagRect) {
    const tag = button.tagRect;
    fillRoundedRect(
      context,
      tag.x,
      tag.y,
      tag.width,
      tag.height,
      theme.radius.button,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      tag.x,
      tag.y,
      tag.width,
      tag.height,
      theme.radius.button,
      token(theme, "line/soft"),
      theme.stroke.l1,
    );
    drawText(
      context,
      button.tag,
      tag.x + tag.width / 2,
      tag.y + tag.height / 2,
      {
        size: button.tagSize,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawRail(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rail: HomeRailLayout,
): void {
  if (!rail.expanded) {
    const handle = rail.handleRect;
    const glyphRect = rail.handleGlyphRect;
    if (!handle || !glyphRect) return;
    fillRoundedRect(
      context,
      handle.x,
      handle.y,
      handle.width,
      handle.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      handle.x,
      handle.y,
      handle.width,
      handle.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    drawPressTint(context, theme, handle, theme.radius.panel);
    fillRoundedRect(
      context,
      glyphRect.x,
      glyphRect.y,
      glyphRect.width,
      glyphRect.height,
      theme.radius.panel,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      glyphRect.x,
      glyphRect.y,
      glyphRect.width,
      glyphRect.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
    drawText(
      context,
      rail.handleGlyph,
      glyphRect.x + glyphRect.width / 2,
      glyphRect.y + glyphRect.height / 2,
      {
        size: Math.max(22, theme.typography.caption),
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
    drawText(
      context,
      rail.handleLabel,
      handle.x + handle.width / 2,
      glyphRect.y + glyphRect.height + 4,
      {
        size: rail.handleFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
    return;
  }

  const collapse = rail.collapseRect;
  const collapseGlyph = rail.collapseGlyphRect;
  if (collapse && collapseGlyph) {
    fillRoundedRect(
      context,
      collapse.x,
      collapse.y,
      collapse.width,
      collapse.height,
      theme.radius.panel,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      collapse.x,
      collapse.y,
      collapse.width,
      collapse.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    drawPressTint(context, theme, collapse, theme.radius.panel);
    fillRoundedRect(
      context,
      collapseGlyph.x,
      collapseGlyph.y,
      collapseGlyph.width,
      collapseGlyph.height,
      theme.radius.button,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      collapseGlyph.x,
      collapseGlyph.y,
      collapseGlyph.width,
      collapseGlyph.height,
      theme.radius.button,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    drawText(
      context,
      HOME_RAIL_COLLAPSE_GLYPH,
      collapseGlyph.x + collapseGlyph.width / 2,
      collapseGlyph.y + collapseGlyph.height / 2,
      {
        size: Math.max(22, theme.typography.caption),
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
    drawText(
      context,
      HOME_RAIL_COLLAPSE_LABEL,
      rail.collapseLabelX,
      rail.collapseLabelY,
      {
        size: rail.handleFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
  }

  for (const item of rail.items) {
    const rect = item.visualRect;
    const isDoc = item.group === "reference";
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      isDoc ? token(theme, "bg/raised2") : token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      isDoc ? token(theme, "line/strong") : token(theme, "line/soft"),
      theme.stroke.l1,
    );
    drawPressTint(context, theme, rect, theme.radius.panel);
    fillRoundedRect(
      context,
      item.iconRect.x,
      item.iconRect.y,
      item.iconRect.width,
      item.iconRect.height,
      theme.radius.panel,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      item.iconRect.x,
      item.iconRect.y,
      item.iconRect.width,
      item.iconRect.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
    drawText(
      context,
      item.glyph,
      item.iconRect.x + item.iconRect.width / 2,
      item.iconRect.y + item.iconRect.height / 2,
      {
        size: item.iconGlyphSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
    for (const char of item.labelChars) {
      drawText(context, char.char, char.cx, char.cy, {
        size: item.labelFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      });
    }
    fillRoundedRect(
      context,
      item.tagRect.x,
      item.tagRect.y,
      item.tagRect.width,
      item.tagRect.height,
      theme.radius.button,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      item.tagRect.x,
      item.tagRect.y,
      item.tagRect.width,
      item.tagRect.height,
      theme.radius.button,
      token(theme, "line/soft"),
      theme.stroke.l1,
    );
    drawText(
      context,
      item.tag,
      item.tagRect.x + item.tagRect.width / 2,
      item.tagRect.y + item.tagRect.height / 2,
      {
        size: item.tagFontSize,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawNotice(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: HomeNoticeLayout,
): void {
  const rect = layout.rect;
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
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  const toneColor =
    layout.notice.tone === "failure"
      ? token(theme, "sem/danger")
      : layout.notice.tone === "warning"
        ? token(theme, "sem/warning")
        : layout.notice.tone === "success"
          ? token(theme, "sem/success")
          : token(theme, "ally/blue");
  context.save();
  context.fillStyle = toneColor;
  context.fillRect(rect.x + 2, rect.y + 2, 8, rect.height - 4);
  context.restore();
  for (let index = 0; index < layout.lines.length; index += 1) {
    drawText(
      context,
      layout.lines[index],
      layout.textX,
      layout.textTop + index * layout.lineHeight,
      {
        size: layout.fontSize,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "top",
      },
    );
  }
  if (layout.actionRect && layout.actionLabel) {
    const action = layout.actionRect;
    fillRoundedRect(
      context,
      action.x,
      action.y,
      action.width,
      action.height,
      action.height / 2,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      action.x,
      action.y,
      action.width,
      action.height,
      action.height / 2,
      token(theme, "action/primary"),
      theme.stroke.l2,
    );
    drawText(
      context,
      layout.actionLabel,
      action.x + action.width / 2,
      action.y + action.height / 2,
      {
        size: layout.actionFontSize,
        color: token(theme, "action/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }
}

export function drawHome(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: HomeLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  if (layout.guard) {
    drawText(
      context,
      layout.guardText,
      LOGICAL_WIDTH / 2,
      layout.guardCenterY,
      {
        size: layout.guardFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }

  // Top bar.
  drawTopIcon(context, theme, layout.settings);
  drawTopIcon(context, theme, layout.tutorial);

  fillCircle(
    context,
    layout.avatarCenter.x,
    layout.avatarCenter.y,
    layout.avatarRadius,
    token(theme, "bg/selected"),
  );
  context.save();
  context.beginPath();
  context.arc(
    layout.avatarCenter.x,
    layout.avatarCenter.y,
    layout.avatarRadius,
    0,
    Math.PI * 2,
  );
  context.strokeStyle = token(theme, "line/strong");
  context.lineWidth = theme.stroke.l2;
  context.stroke();
  context.restore();
  drawPressTint(
    context,
    theme,
    {
      x: layout.avatarCenter.x - layout.avatarRadius,
      y: layout.avatarCenter.y - layout.avatarRadius,
      width: layout.avatarRadius * 2,
      height: layout.avatarRadius * 2,
    },
    layout.avatarRadius,
  );
  drawText(
    context,
    layout.avatarGlyph,
    layout.avatarCenter.x,
    layout.avatarCenter.y,
    {
      size: layout.avatarGlyphSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  drawText(
    context,
    HOME_PROFILE_LABEL,
    layout.profileLabelX,
    layout.profileLabelCenterY,
    {
      size: layout.profileLabelSize,
      color: token(theme, "text/primary"),
      align: "left",
      baseline: "middle",
    },
  );

  if (layout.capsulePlaceholderVisible) {
    drawDashedRect(
      context,
      layout.capsuleRect.x,
      layout.capsuleRect.y,
      layout.capsuleRect.width,
      layout.capsuleRect.height,
      token(theme, "line/strong"),
      theme.stroke.l1,
      8,
      6,
    );
    drawText(
      context,
      HOME_CAPSULE_LABEL,
      layout.capsuleRect.x + layout.capsuleRect.width / 2,
      layout.capsuleRect.y + layout.capsuleRect.height / 2,
      {
        size: layout.capsuleFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(0, layout.topbarDividerY, LOGICAL_WIDTH, 1);
  context.restore();

  // Brand and mode area.
  drawText(
    context,
    layout.brandText,
    LOGICAL_WIDTH / 2,
    layout.brandTop,
    {
      size: layout.brandFontSize,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "top",
      family: "serif",
    },
  );
  context.save();
  context.fillStyle = token(theme, "line/soft");
  context.fillRect(
    layout.brandRuleRect.x,
    layout.brandRuleRect.y,
    layout.brandRuleRect.width,
    layout.brandRuleRect.height,
  );
  context.restore();
  drawText(
    context,
    layout.modeLabelText,
    LOGICAL_WIDTH / 2,
    layout.modeLabelTop,
    {
      size: layout.modeLabelSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "top",
    },
  );
  for (const button of layout.modeButtons) {
    drawModeButton(context, theme, button);
  }
  if (layout.ladderVisible && layout.ladderRect) {
    const ladder = layout.ladderRect;
    fillRoundedRect(
      context,
      ladder.x,
      ladder.y,
      ladder.width,
      ladder.height,
      ladder.height / 2,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      ladder.x,
      ladder.y,
      ladder.width,
      ladder.height,
      ladder.height / 2,
      token(theme, "line/soft"),
      theme.stroke.l1,
    );
    drawText(
      context,
      HOME_LADDER_TEXT,
      ladder.x + ladder.width / 2,
      ladder.y + ladder.height / 2,
      {
        size: layout.ladderFontSize,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
  }

  // Sidebar revisit placeholder (U50: placeholder only, non-interactive).
  const placeholder = layout.sidebarPlaceholderRect;
  fillRoundedRect(
    context,
    placeholder.x,
    placeholder.y,
    placeholder.width,
    placeholder.height,
    placeholder.height / 2,
    token(theme, "bg/raised2"),
  );
  drawDashedRect(
    context,
    placeholder.x,
    placeholder.y,
    placeholder.width,
    placeholder.height,
    token(theme, "line/strong"),
    theme.stroke.l1,
    8,
    6,
  );
  const placeholderIcon = layout.sidebarPlaceholderIconRect;
  fillRoundedRect(
    context,
    placeholderIcon.x,
    placeholderIcon.y,
    placeholderIcon.width,
    placeholderIcon.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    placeholderIcon.x,
    placeholderIcon.y,
    placeholderIcon.width,
    placeholderIcon.height,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    HOME_SIDEBAR_REVISIT_GLYPH,
    placeholderIcon.x + placeholderIcon.width / 2,
    placeholderIcon.y + placeholderIcon.height / 2,
    {
      size: layout.sidebarPlaceholderFontSize,
      color: token(theme, "text/primary"),
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.sidebarPlaceholderText,
    layout.sidebarPlaceholderTextX,
    placeholder.y + placeholder.height / 2,
    {
      size: layout.sidebarPlaceholderFontSize,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    },
  );

  drawRail(context, theme, layout.rail);

  if (layout.notice) {
    drawNotice(context, theme, layout.notice);
  }

  // Bottom navigation.
  context.save();
  context.fillStyle = token(theme, "bg/raised");
  context.fillRect(
    layout.navRect.x,
    layout.navRect.y,
    layout.navRect.width,
    layout.navRect.height,
  );
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(0, layout.navRect.y, LOGICAL_WIDTH, 2);
  context.restore();
  for (const button of layout.navButtons) {
    const spec: ButtonSpec = {
      id: `home-nav-${button.id}`,
      rect: button.visualRect,
      label: button.label,
      variant: button.active ? "primary" : "secondary",
    };
    drawButton(context, theme, spec);
  }
}

export type HomeHitTarget =
  | { readonly kind: "profile" }
  | { readonly kind: "settings" }
  | { readonly kind: "tutorial" }
  | { readonly kind: "mode"; readonly id: "ai" | "player" | "teaching" }
  | { readonly kind: "ladder" }
  | { readonly kind: "rail-toggle" }
  | { readonly kind: "rail-item"; readonly id: HomeRailItemId }
  | { readonly kind: "nav"; readonly id: "lineup" | "battle" | "dex" }
  | { readonly kind: "notice" };

export function hitTestHome(
  layout: HomeLayout,
  x: number,
  y: number,
): HomeHitTarget | null {
  if (layout.guard) return null;
  if (layout.notice && inside(layout.notice.rect, x, y)) {
    return Object.freeze({ kind: "notice" as const });
  }
  if (inside(layout.accountHitRect, x, y)) {
    return Object.freeze({ kind: "profile" as const });
  }
  if (inside(layout.settings.hitRect, x, y)) {
    return Object.freeze({ kind: "settings" as const });
  }
  if (inside(layout.tutorial.hitRect, x, y)) {
    return Object.freeze({ kind: "tutorial" as const });
  }
  if (layout.rail.expanded) {
    if (layout.rail.collapseHitRect && inside(layout.rail.collapseHitRect, x, y)) {
      return Object.freeze({ kind: "rail-toggle" as const });
    }
    for (const item of layout.rail.items) {
      if (inside(item.hitRect, x, y)) {
        return Object.freeze({ kind: "rail-item" as const, id: item.id });
      }
    }
  } else if (layout.rail.handleHitRect && inside(layout.rail.handleHitRect, x, y)) {
    return Object.freeze({ kind: "rail-toggle" as const });
  }
  for (const button of layout.modeButtons) {
    if (inside(button.hitRect, x, y)) {
      return Object.freeze({ kind: "mode" as const, id: button.id });
    }
  }
  if (layout.ladderHitRect && inside(layout.ladderHitRect, x, y)) {
    return Object.freeze({ kind: "ladder" as const });
  }
  for (const button of layout.navButtons) {
    if (inside(button.hitRect, x, y)) {
      return Object.freeze({ kind: "nav" as const, id: button.id });
    }
  }
  return null;
}

export interface HomeMatchEvent {
  readonly pageId: typeof HOME_PAGE_ID;
  readonly screenId: typeof HOME_SCREEN_ID;
  readonly stateId: typeof HOME_STATE_IDS.selectAi;
  readonly mode: "ai";
  readonly selectedGeneralIds: readonly string[];
  readonly at: number;
}

export type HomeTutorialEventKind = "forced" | "continue" | "replay";

export interface HomeTutorialEvent {
  readonly pageId: typeof HOME_PAGE_ID;
  readonly screenId: typeof HOME_SCREEN_ID;
  readonly stateId: HomeStateId;
  readonly kind: HomeTutorialEventKind;
  readonly at: number;
}

export interface HomeExitEvent {
  readonly pageId: typeof HOME_PAGE_ID;
  readonly screenId: typeof HOME_SCREEN_ID;
  readonly stateId: typeof HOME_STATE_IDS.systemBack;
  readonly action: "confirm" | "cancel";
  readonly reason: string | null;
  readonly at: number;
}

export type HomeNavTarget =
  | "OVL-06"
  | "SCR-01-ref"
  | "SCR-02"
  | "SCR-03"
  | "SCR-04"
  | "SCR-10"
  | "SCR-11"
  | "SCR-15"
  | "SCR-16"
  | "SCR-17";

export interface HomePageOptions {
  readonly app?: AppShell | null;
  readonly tables: HomeTableRows;
  readonly saveStore: SaveStore;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly identity?: ProfileIdentityInput | null;
  readonly sensitiveWords?: readonly string[];
  readonly now?: () => number;
  readonly initialMode?: HomeModeId;
  readonly initialRailExpanded?: boolean;
  readonly initialTeachingPaused?: boolean;
  readonly onStartMatch?: (event: HomeMatchEvent) => void;
  readonly onRequireTeaching?: (event: HomeTutorialEvent) => void;
  readonly onContinueTeaching?: (event: HomeTutorialEvent) => void;
  readonly onOpenTutorial?: (event: HomeTutorialEvent) => void;
  readonly onExitConfirmed?: (event: HomeExitEvent) => void;
  readonly onNavigate?: (target: HomeNavTarget) => void;
  readonly onNotice?: (notice: HomeNotice) => void;
  readonly onRequestTextInput?: (
    current: string,
    maxLength: number,
    onChange?: (value: string) => void,
  ) => Promise<string | null> | string | null;
  readonly onPreferencesChange?: (
    preferences: SettingsPreferences,
    theme: UiTheme,
  ) => void;
}

export interface HomePageState {
  readonly pageId: typeof HOME_PAGE_ID;
  readonly screenId: typeof HOME_SCREEN_ID;
  readonly stateId: HomeStateId;
  readonly baseStateId: HomeStateId;
  readonly seenStateIds: readonly HomeStateId[];
  readonly selectedMode: HomeModeId;
  readonly modeRemembered: true;
  readonly railExpanded: boolean;
  readonly railMode: "collapsed" | "expanded";
  readonly teaching: {
    readonly completed: boolean;
    readonly paused: boolean;
    readonly locked: boolean;
    readonly progressSteps: number;
  };
  readonly loadout: HomeLoadoutSummary;
  readonly profile: {
    readonly nickname: string;
    readonly glyph: string;
  };
  readonly ladder: {
    readonly status: "closed";
    readonly text: typeof HOME_LADDER_TEXT;
    readonly score: null;
    readonly rank: null;
  };
  readonly sidebarRevisitPlaceholder: true;
  readonly notice: HomeNotice | null;
  readonly lastAction: string | null;
  readonly lastTutorialEvent: HomeTutorialEvent | null;
  readonly matchEvents: readonly HomeMatchEvent[];
  readonly tutorialEvents: readonly HomeTutorialEvent[];
  readonly exitEvents: readonly HomeExitEvent[];
  readonly openedPages: readonly string[];
  readonly navHistory: readonly HomeNavTarget[];
  readonly exitConfirmOpen: boolean;
  readonly exitConfirmCount: number;
  readonly popupsAllowedAt: number | null;
  readonly noPopupWindowMs: typeof HOME_NO_POPUP_WINDOW_MS;
  readonly allowPopups: boolean;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
  readonly saveLoaded: boolean;
}

export interface HomePage extends Page {
  readonly screenId: typeof HOME_SCREEN_ID;
  getState(): HomePageState;
  setRailExpanded(expanded: boolean): void;
  setTeachingPaused(paused: boolean): void;
  refresh(): void;
  isRailExpanded(): boolean;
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

function firstGlyph(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > 0 ? chars[0] : "主";
}

export function createHomePage(options: HomePageOptions): HomePage {
  const now = options.now ?? Date.now;
  const app = options.app ?? null;
  const catalog = createHomeLoadoutCatalog(options.tables);
  let theme = options.theme ?? createTheme(options.preferences);
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let entered = false;
  let enteredAt: number | null = null;
  let saveLoaded = false;
  let saveState: SaveState | null = null;
  let save: SaveData = createDefaultSave({ random: () => 0.5 });
  let teachingCompleted = false;
  let teachingPaused = options.initialTeachingPaused === true;
  let loadoutSummary: HomeLoadoutSummary = evaluateHomeLoadout(catalog, save);
  let hasHistory = false;
  let nickname = save.player_profile.nickname;
  let nicknameGlyph = firstGlyph(nickname);
  let railExpanded = options.initialRailExpanded === true;
  let selectedMode: HomeModeId = HOME_SELECTED_MODE_ID;
  let notice: HomeNotice | null = null;
  let exitConfirmOpen = false;
  let exitConfirmCount = 0;
  let referenceOpen = false;
  let matchActive = false;
  let lastAction: string | null = null;
  let lastTutorialEvent: HomeTutorialEvent | null = null;
  const seenStateIds: HomeStateId[] = [];
  const matchEvents: HomeMatchEvent[] = [];
  const tutorialEvents: HomeTutorialEvent[] = [];
  const exitEvents: HomeExitEvent[] = [];
  const openedPages: string[] = [];
  const navHistory: HomeNavTarget[] = [];
  let forcedTutorialTriggeredForEntry = false;

  const recordState = (stateId: HomeStateId): void => {
    if (seenStateIds[seenStateIds.length - 1] !== stateId) {
      seenStateIds.push(stateId);
    }
  };

  const refreshSave = (): void => {
    const store = options.saveStore;
    const existing = store.getState();
    if (existing) {
      saveState = existing;
    } else {
      const loaded = store.load();
      saveState = loaded.ok ? loaded.value : null;
    }
    if (saveState) {
      saveLoaded = true;
      save = saveState.save;
      hasHistory = hasHomeHistory(save, saveState.settledMatchIds);
    } else {
      saveLoaded = false;
      save = createDefaultSave({ random: () => 0.5 });
      hasHistory = false;
    }
    teachingCompleted = save.teaching.completed === true;
    if (teachingCompleted) {
      teachingPaused = false;
    }
    loadoutSummary = evaluateHomeLoadout(catalog, save);
    if (
      notice &&
      notice.action === "open-loadout" &&
      loadoutSummary.valid
    ) {
      notice = null;
    }
    nickname = save.player_profile.nickname;
    nicknameGlyph = firstGlyph(nickname);
  };

  const baseStateId = (): HomeStateId =>
    resolveHomeBaseStateId({
      teachingCompleted,
      teachingPaused,
      loadoutValid: loadoutSummary.valid,
      hasHistory,
    });

  const computeCurrentStateId = (): HomeStateId => {
    const base = baseStateId();
    if (base === HOME_STATE_IDS.teachingRequired) return base;
    if (notice) return notice.stateId;
    if (exitConfirmOpen) return HOME_STATE_IDS.systemBack;
    if (referenceOpen) return HOME_STATE_IDS.reference;
    if (matchActive) return HOME_STATE_IDS.selectAi;
    if (
      railExpanded &&
      (base === HOME_STATE_IDS.default ||
        base === HOME_STATE_IDS.returning ||
        base === HOME_STATE_IDS.invalidLoadout)
    ) {
      return HOME_STATE_IDS.railToggle;
    }
    return base;
  };

  const syncState = (): HomeStateId => {
    const next = computeCurrentStateId();
    recordState(next);
    if (baseStateId() === HOME_STATE_IDS.teachingRequired) {
      if (!forcedTutorialTriggeredForEntry) {
        forcedTutorialTriggeredForEntry = true;
        emitTutorial("forced", baseStateId());
      }
    }
    return next;
  };

  const emitTutorial = (
    kind: HomeTutorialEventKind,
    stateId: HomeStateId,
  ): void => {
    const event: HomeTutorialEvent = Object.freeze({
      pageId: HOME_PAGE_ID,
      screenId: HOME_SCREEN_ID,
      stateId,
      kind,
      at: now(),
    });
    lastTutorialEvent = event;
    tutorialEvents.push(event);
    if (kind === "forced") {
      options.onRequireTeaching?.(event);
    } else if (kind === "continue") {
      options.onContinueTeaching?.(event);
    } else {
      options.onOpenTutorial?.(event);
    }
  };

  const currentNotice = (): HomeNotice | null => notice;

  const layoutFor = (): HomeLayout =>
    computeHomeLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      railExpanded,
      teachingPaused: !teachingCompleted && teachingPaused,
      guard: baseStateId() === HOME_STATE_IDS.teachingRequired,
      profileGlyph: nicknameGlyph,
      notice: currentNotice(),
    });

  const recordNotice = (next: HomeNotice | null): void => {
    notice = next;
    if (next) {
      options.onNotice?.(next);
    }
  };

  const noteNav = (target: HomeNavTarget): void => {
    navHistory.push(target);
    options.onNavigate?.(target);
  };

  const openProfile = (): void => {
    if (!app) return;
    openedPages.push("OVL-06");
    openProfilePage(app, {
      saveStore: options.saveStore,
      tables: options.tables,
      theme,
      systemInfo: options.systemInfo,
      identity: options.identity,
      sensitiveWords: options.sensitiveWords,
      onRequestTextInput: options.onRequestTextInput,
      onBack() {
        refreshSave();
      },
    });
  };

  const openSettings = (): void => {
    if (!app) return;
    openedPages.push(SETTINGS_PAGE_ID);
    openSettingsPage(app, {
      saveStore: options.saveStore,
      context: "lobby",
      systemInfo: options.systemInfo,
      onPreferencesChange(nextPreferences, nextTheme) {
        theme = nextTheme;
        options.onPreferencesChange?.(nextPreferences, nextTheme);
        refreshSave();
      },
      onOpenProfile() {
        openProfile();
      },
      onBack() {
        refreshSave();
      },
    });
  };

  const popToHome = (): void => {
    if (!app) return;
    while (
      app.getState().currentPageId !== HOME_PAGE_ID &&
      app.getState().pageStack.length > 1
    ) {
      if (!app.popPage()) break;
    }
  };

  const openLoadout = (): void => {
    noteNav("SCR-02");
    if (!app) return;
    openedPages.push(LOADOUT_PAGE_ID);
    openLoadoutPage(app, {
      tables: options.tables,
      saveStore: options.saveStore,
      theme,
      systemInfo: options.systemInfo,
      onSaved() {
        refreshSave();
      },
      onNavigate(target) {
        if (target === "dex") openDex();
        else if (target === "battle") {
          lastAction = "nav-battle";
          popToHome();
        }
      },
      onBack() {
        refreshSave();
        if (app.getState().currentPageId === LOADOUT_PAGE_ID) {
          app.popPage();
        }
      },
    });
  };

  const openDex = (): void => {
    noteNav("SCR-03");
    if (!app) return;
    openedPages.push(DEX_PAGE_ID);
    openDexPage(app, {
      tables: options.tables,
      saveStore: options.saveStore,
      theme,
      systemInfo: options.systemInfo,
      onNavigate(target) {
        if (target === "lineup") openLoadout();
        else if (target === "battle") {
          lastAction = "nav-battle";
          popToHome();
        }
      },
      onBack() {
        refreshSave();
      },
    });
  };

  const openReference = (): void => {
    referenceOpen = true;
    noteNav("SCR-01-ref");
    if (!app) return;
    openedPages.push(REFERENCE_PAGE_ID);
    openReferencePage(app, {
      tables: options.tables,
      theme,
      systemInfo: options.systemInfo,
      onBack() {
        refreshSave();
      },
    });
  };

  const openComingSoonEntry = (id: HomeRailItemId): void => {
    const definition = HOME_RAIL_ITEMS.find((item) => item.id === id);
    if (!definition?.comingSoonKind) return;
    const target: HomeNavTarget =
      definition.comingSoonKind === "shop"
        ? "SCR-16"
        : definition.comingSoonKind === "monthly"
          ? "SCR-17"
          : "SCR-15";
    noteNav(target);
    if (!app) return;
    openedPages.push(target);
    openComingSoon(app, definition.comingSoonKind, {
      theme,
      systemInfo: options.systemInfo,
      onBack() {
        refreshSave();
      },
    });
  };

  const emitMatch = (): void => {
    const event: HomeMatchEvent = Object.freeze({
      pageId: HOME_PAGE_ID,
      screenId: HOME_SCREEN_ID,
      stateId: HOME_STATE_IDS.selectAi,
      mode: "ai",
      selectedGeneralIds: Object.freeze([...save.loadout.selected_generals]),
      at: now(),
    });
    matchEvents.push(event);
    options.onStartMatch?.(event);
    noteNav("SCR-04");
  };

  const resolveExit = (event: ConfirmResolveEvent): void => {
    exitConfirmOpen = false;
    const action = event.kind === "confirm" ? "confirm" : "cancel";
    const exitEvent: HomeExitEvent = Object.freeze({
      pageId: HOME_PAGE_ID,
      screenId: HOME_SCREEN_ID,
      stateId: HOME_STATE_IDS.systemBack,
      action,
      reason: action === "cancel" ? event.reason : null,
      at: now(),
    });
    exitEvents.push(exitEvent);
    if (action === "confirm") {
      options.onExitConfirmed?.(exitEvent);
    }
    lastAction = action === "confirm" ? "exit-confirmed" : "exit-cancelled";
    refreshSave();
    syncState();
  };

  const requestExitConfirm = (): boolean => {
    refreshSave();
    recordState(HOME_STATE_IDS.systemBack);
    if (app) {
      exitConfirmOpen = true;
      exitConfirmCount += 1;
      openQuitGameConfirm(app, theme, {
        onResolve(event) {
          resolveExit(event);
        },
      });
    } else {
      exitConfirmOpen = true;
      exitConfirmCount += 1;
    }
    return true;
  };

  const handleModeHit = (id: "ai" | "player" | "teaching"): void => {
    if (id === "teaching") {
      emitTutorial("continue", HOME_STATE_IDS.teachingPaused);
      lastAction = "continue-teaching";
      return;
    }
    if (id === "player") {
      recordNotice(buildPlayerDisabledNotice());
      lastAction = "player-disabled";
      return;
    }
    refreshSave();
    if (!loadoutSummary.valid) {
      recordNotice(buildInvalidLoadoutNotice(loadoutSummary));
      lastAction = "invalid-loadout";
      openLoadout();
      return;
    }
    selectedMode = "ai";
    matchActive = true;
    lastAction = "select-ai";
    emitMatch();
  };

  const handleHit = (hit: HomeHitTarget): void => {
    if (hit.kind !== "notice") {
      recordNotice(null);
    }
    switch (hit.kind) {
      case "profile":
        noteNav("OVL-06");
        lastAction = "open-profile";
        openProfile();
        return;
      case "settings":
        noteNav("SCR-10");
        lastAction = "open-settings";
        openSettings();
        return;
      case "tutorial":
        lastAction = "open-tutorial";
        if (!teachingCompleted && teachingPaused) {
          emitTutorial("continue", HOME_STATE_IDS.teachingPaused);
        } else {
          emitTutorial("replay", baseStateId());
        }
        return;
      case "mode":
        handleModeHit(hit.id);
        return;
      case "ladder":
        recordNotice(buildLadderClosedNotice());
        lastAction = "ladder-closed";
        return;
      case "rail-toggle":
        railExpanded = !railExpanded;
        lastAction = railExpanded ? "rail-expand" : "rail-collapse";
        return;
      case "rail-item":
        lastAction = `rail-${hit.id}`;
        if (hit.id === "reference") {
          openReference();
        } else {
          openComingSoonEntry(hit.id);
        }
        return;
      case "nav":
        if (hit.id === "battle") {
          handleModeHit("ai");
        } else if (hit.id === "lineup") {
          lastAction = "nav-lineup";
          openLoadout();
        } else {
          lastAction = "nav-dex";
          openDex();
        }
        return;
      case "notice": {
        const current = notice;
        if (current?.action === "open-loadout") {
          lastAction = "notice-open-loadout";
          openLoadout();
        } else {
          recordNotice(null);
          lastAction = "notice-dismiss";
        }
        return;
      }
      default:
        return;
    }
  };

  const page: HomePage = {
    id: HOME_PAGE_ID,
    screenId: HOME_SCREEN_ID,
    onEnter() {
      entered = true;
      if (enteredAt === null) {
        enteredAt = now();
      }
      refreshSave();
      syncState();
    },
    onPause() {
      // Overlays/pushed pages keep state; nothing to timer-pause.
    },
    onResume() {
      refreshSave();
      notice = null;
      matchActive = false;
      referenceOpen = false;
      syncState();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      syncState();
      const layout = layoutFor();
      drawHome(frame.context, theme, layout);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") return false;
      refreshSave();
      const state = syncState();
      if (state === HOME_STATE_IDS.teachingRequired) return false;
      const layout = layoutFor();
      const hit = hitTestHome(layout, input.x, input.y);
      if (!hit) {
        if (railExpanded) {
          railExpanded = false;
          lastAction = "rail-collapse";
          syncState();
          return true;
        }
        return false;
      }
      handleHit(hit);
      syncState();
      return true;
    },
    handleBack() {
      refreshSave();
      const state = syncState();
      if (state === HOME_STATE_IDS.teachingRequired) {
        return false;
      }
      return requestExitConfirm();
    },
    getState() {
      refreshSave();
      const state = syncState();
      const base = baseStateId();
      const pausedView = !teachingCompleted && teachingPaused;
      return Object.freeze({
        pageId: HOME_PAGE_ID,
        screenId: HOME_SCREEN_ID,
        stateId: state,
        baseStateId: base,
        seenStateIds: Object.freeze([...seenStateIds]),
        selectedMode,
        modeRemembered: true as const,
        railExpanded,
        railMode: railExpanded ? ("expanded" as const) : ("collapsed" as const),
        teaching: Object.freeze({
          completed: teachingCompleted,
          paused: pausedView,
          locked: !teachingCompleted,
          progressSteps: save.teaching.completed_steps.length,
        }),
        loadout: loadoutSummary,
        profile: Object.freeze({
          nickname,
          glyph: nicknameGlyph,
        }),
        ladder: Object.freeze({
          status: "closed" as const,
          text: HOME_LADDER_TEXT,
          score: null,
          rank: null,
        }),
        sidebarRevisitPlaceholder: true as const,
        notice,
        lastAction,
        lastTutorialEvent,
        matchEvents: Object.freeze([...matchEvents]),
        tutorialEvents: Object.freeze([...tutorialEvents]),
        exitEvents: Object.freeze([...exitEvents]),
        openedPages: Object.freeze([...openedPages]),
        navHistory: Object.freeze([...navHistory]),
        exitConfirmOpen,
        exitConfirmCount,
        popupsAllowedAt:
          enteredAt === null ? null : enteredAt + HOME_NO_POPUP_WINDOW_MS,
        noPopupWindowMs: HOME_NO_POPUP_WINDOW_MS,
        allowPopups: homeAllowsPopups(enteredAt, now()),
        entered,
        safeArea,
        saveLoaded,
      });
    },
    setRailExpanded(next: boolean) {
      railExpanded = next === true;
      recordNotice(null);
      syncState();
    },
    setTeachingPaused(next: boolean) {
      teachingPaused = next === true;
      if (!teachingPaused) {
        forcedTutorialTriggeredForEntry = false;
      }
      recordNotice(null);
      syncState();
    },
    refresh() {
      refreshSave();
      syncState();
    },
    isRailExpanded() {
      return railExpanded;
    },
  };

  refreshSave();
  recordState(computeCurrentStateId());
  return page;
}

export interface OpenHomePageOptions
  extends Omit<HomePageOptions, "app"> {
  readonly app?: AppShell | null;
}

export function openHomePage(
  app: AppShell,
  options: OpenHomePageOptions,
): HomePage {
  const page = createHomePage({ ...options, app });
  app.pushPage(page);
  return page;
}

export { buildLadderClosedNotice };
export { HOME_PAGE_ID, HOME_SCREEN_ID };

export type { SettingsPreferences };
