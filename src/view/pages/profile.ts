import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { SaveStore } from "../../core/save/index.ts";
import { createDefaultSave } from "../../core/save/index.ts";
import {
  PROFILE_AGREEMENT_PENDING_NOTICE,
  PROFILE_AGREEMENT_TEXT,
  PROFILE_COPY_FAILURE_TEXT,
  PROFILE_COPY_SUCCESS_TEXT,
  PROFILE_LEVEL_PLACEHOLDER,
  PROFILE_MISSING_SAVE_NOTICE,
  PROFILE_NICKNAME_MAX,
  PROFILE_STATUS_DEFAULT_TEXT,
  PROFILE_STATUS_NO_SAVE_TEXT,
  buildProfileView,
  commitNicknameRename,
  createProfileCatalog,
  describeProfileState,
  validateNickname,
} from "../../core/profile/index.ts";
import type {
  ProfileCatalog,
  ProfileIdentityInput,
  ProfileRenameReason,
  ProfileSaveLike,
  ProfileStatusLine,
  ProfileStatusTone,
  ProfileTableRows,
  ProfileView,
} from "../../core/profile/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton } from "../ui/button.ts";
import {
  drawUiNineSlice,
  drawUiSprite,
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
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import type { ToastTone } from "../ui/toast.ts";

export const PROFILE_PAGE_ID = "OVL-06";
export const PROFILE_SCREEN_ID = "OVL-06";
export const PROFILE_MODAL_ID = "ovl-06-profile";
export const PROFILE_TITLE = "个人信息";
export const PROFILE_RENAME_LABEL = "改名";
export const PROFILE_CLOSE_LABEL = "关闭";
export const PROFILE_RENAME_TITLE = "修改昵称";
export const PROFILE_RENAME_SAVE_LABEL = "保存";
export const PROFILE_RENAME_CANCEL_LABEL = "取消";
export const PROFILE_RENAME_PLACEHOLDER = "2–12 位中文、字母或数字";
export const PROFILE_RENAME_HINT =
  "仅写入本地存档；失败保留原名、不扣资源。";
export const PROFILE_KEYBOARD_UNAVAILABLE = "系统键盘不可用，请稍后重试";
export const PROFILE_AVATAR_SIZE = 76;
export const PROFILE_CLOSE_ICON_HIT = 88;
export const PROFILE_CLOSE_ICON_VISUAL = 48;
export const PROFILE_SCROLL_DRAG_THRESHOLD = 12;
export const PROFILE_CARD_MAX_WIDTH = 660;
export const PROFILE_CARD_PADDING = 20;
export const PROFILE_CONTENT_GAP = 8;
export const PROFILE_BLOCK_GAP = 10;
export const PROFILE_AGREEMENT_HEIGHT = 88;
export const PROFILE_CLOSE_GAP = 10;
export const PROFILE_CLOSE_HEIGHT = 88;
export const PROFILE_PADDING_BOTTOM = 20;

export type ProfileNotice = {
  readonly tone: ToastTone;
  readonly message: string;
};

export type ProfileCloseSource = "close-icon" | "close-button" | "system";
export type ProfileRenameState =
  | "idle"
  | "editing"
  | "submitting"
  | "success"
  | "failure";

export interface ProfileLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly view: ProfileView;
  readonly status?: ProfileStatusLine | null;
  readonly notice?: ProfileNotice | null;
  readonly scrollOffset?: number;
}

export interface ProfileMetricLayout {
  readonly label: string;
  readonly value: string;
  readonly centerX: number;
  readonly valueY: number;
  readonly labelY: number;
  readonly valueFontSize: number;
  readonly labelFontSize: number;
}

export interface ProfileProgressRowLayout {
  readonly id: "general" | "weapon" | "armor";
  readonly label: string;
  readonly unlocked: number;
  readonly total: number | null;
  readonly valueText: string;
  readonly rect: Rect;
  readonly labelX: number;
  readonly labelY: number;
  readonly valueRightX: number;
  readonly valueY: number;
  readonly fontSize: number;
  readonly barRect: Rect | null;
  readonly fillRect: Rect | null;
}

export interface ProfileScrollLayout {
  readonly trackRect: Rect;
  readonly thumbRect: Rect;
  readonly contentHeight: number;
  readonly viewportHeight: number;
  readonly maxScroll: number;
}

export interface ProfileLayout {
  readonly view: ProfileView;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly cardRect: Rect;
  readonly padding: number;
  readonly title: string;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly closeIconRect: Rect;
  readonly closeIconHitRect: Rect;
  readonly statusRect: Rect;
  readonly statusHeight: number;
  readonly statusText: string;
  readonly statusTone: ProfileStatusTone;
  readonly statusColor: string;
  readonly statusFontSize: number;
  readonly statusX: number;
  readonly statusY: number;
  readonly statusWeight: "normal" | "bold";
  readonly viewportTop: number;
  readonly viewportBottom: number;
  readonly viewportRect: Rect;
  readonly contentHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly scroll: ProfileScrollLayout | null;
  readonly heroRect: Rect;
  readonly avatarRect: Rect;
  readonly avatarGlyph: string;
  readonly avatarGlyphY: number;
  readonly avatarFontSize: number;
  readonly nicknameX: number;
  readonly nicknameY: number;
  readonly nicknameFontSize: number;
  readonly nicknameText: string;
  readonly levelCaption: string;
  readonly levelX: number;
  readonly levelTop: number;
  readonly levelFontSize: number;
  readonly levelLineHeight: number;
  readonly renameButtonRect: Rect;
  readonly renameButtonLabel: string;
  readonly idRect: Rect;
  readonly playerIdLabel: string;
  readonly playerIdLabelX: number;
  readonly playerIdLabelY: number;
  readonly playerIdLabelFontSize: number;
  readonly idValueLines: readonly string[];
  readonly idValueX: number;
  readonly idValueTop: number;
  readonly idValueFontSize: number;
  readonly idValueLineHeight: number;
  readonly copyButtonRect: Rect;
  readonly copyButtonLabel: string;
  readonly statsRect: Rect;
  readonly statsTitle: string;
  readonly statsTitleX: number;
  readonly statsTitleY: number;
  readonly statsTitleFontSize: number;
  readonly rankText: string;
  readonly rankX: number;
  readonly rankY: number;
  readonly rankFontSize: number;
  readonly statsPanelRect: Rect;
  readonly metrics: readonly ProfileMetricLayout[];
  readonly statsHelperText: string;
  readonly statsHelperX: number;
  readonly statsHelperY: number;
  readonly statsHelperFontSize: number;
  readonly collectionRect: Rect;
  readonly collectionTitle: string;
  readonly collectionTitleX: number;
  readonly collectionTitleY: number;
  readonly collectionTitleFontSize: number;
  readonly progressRows: readonly ProfileProgressRowLayout[];
  readonly agreementRect: Rect;
  readonly agreementLabel: string;
  readonly agreementLabelX: number;
  readonly agreementLabelY: number;
  readonly agreementLabelFontSize: number;
  readonly agreementTrailing: string;
  readonly agreementTrailingX: number;
  readonly agreementTrailingY: number;
  readonly agreementTrailingFontSize: number;
  readonly footnoteTop: number;
  readonly footnoteLines: readonly string[];
  readonly footnoteFontSize: number;
  readonly footnoteLineHeight: number;
  readonly closeButtonRect: Rect;
  readonly closeButtonLabel: string;
}

export interface ProfileRenameLayout {
  readonly title: string;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly currentText: string;
  readonly currentX: number;
  readonly currentTop: number;
  readonly currentFontSize: number;
  readonly fieldRect: Rect;
  readonly fieldText: string;
  readonly fieldPlaceholder: string;
  readonly fieldFontSize: number;
  readonly fieldTextX: number;
  readonly fieldTextY: number;
  readonly countText: string;
  readonly countRightX: number;
  readonly countY: number;
  readonly countFontSize: number;
  readonly hintLines: readonly string[];
  readonly hintTop: number;
  readonly hintFontSize: number;
  readonly hintLineHeight: number;
  readonly errorLines: readonly string[];
  readonly errorTop: number;
  readonly errorFontSize: number;
  readonly errorLineHeight: number;
  readonly cancelRect: Rect;
  readonly saveRect: Rect;
  readonly cancelLabel: string;
  readonly saveLabel: string;
  readonly cardRect: Rect;
  readonly logicalHeight: number;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function lineHeightFor(theme: UiTheme, size: number): number {
  return Math.round(size * theme.lineHeight);
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function profileStatusColor(
  theme: UiTheme,
  tone: ProfileStatusTone,
): string {
  switch (tone) {
    case "warning":
      return token(theme, "sem/warning");
    case "success":
      return token(theme, "sem/success");
    case "failure":
      return token(theme, "sem/danger");
    default:
      return token(theme, "text/secondary");
  }
}

function resolveStatus(
  view: ProfileView,
  input: ProfileLayoutOptions,
): ProfileStatusLine {
  if (input.status) return input.status;
  if (input.notice && input.notice.message.length > 0) {
    const tone: ProfileStatusTone =
      input.notice.tone === "success"
        ? "success"
        : input.notice.tone === "failure"
          ? "failure"
          : "default";
    return Object.freeze({ tone, text: input.notice.message });
  }
  return view.baseStatus;
}

export function computeProfileLayout(
  theme: UiTheme,
  input: ProfileLayoutOptions,
): ProfileLayout {
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const view = input.view;
  const width = Math.min(PROFILE_CARD_MAX_WIDTH, LOGICAL_WIDTH - 32);
  const padding = PROFILE_CARD_PADDING;
  const innerWidth = width - padding * 2;
  const innerX = (LOGICAL_WIDTH - width) / 2 + padding;
  const innerRight = innerX + innerWidth;
  const innerLeft = innerX;

  const h3 = theme.typography.h3;
  const h2 = theme.typography.h2;
  const body = theme.typography.body;
  const caption = theme.typography.caption;
  const micro = theme.typography.micro;
  const h3LH = lineHeightFor(theme, h3);
  const h2LH = lineHeightFor(theme, h2);
  const bodyLH = lineHeightFor(theme, body);
  const capLH = lineHeightFor(theme, caption);
  const microLH = lineHeightFor(theme, micro);
  const large = theme.preferences.largeText;

  const headerH = 88;
  const statusH = Math.max(44, Math.round(caption * theme.lineHeight) + 12);
  const contentGap = PROFILE_CONTENT_GAP;
  const blockGap = PROFILE_BLOCK_GAP;
  const agreementH = PROFILE_AGREEMENT_HEIGHT;
  const closeGap = PROFILE_CLOSE_GAP;
  const closeH = PROFILE_CLOSE_HEIGHT;
  const paddingBottom = PROFILE_PADDING_BOTTOM;

  const heroH = Math.max(88, PROFILE_AVATAR_SIZE, h3LH + 4 + capLH);
  const idValueLines = wrapTextLines(view.playerId, micro, innerWidth, 2);
  const idH = 88 + 4 + idValueLines.length * microLH;
  const statsPanelH = 16 + h2LH + 4 + capLH + 16;
  const statsH = capLH + 8 + statsPanelH + 6 + capLH;
  const collectionRowGap = large ? 14 : 10;
  const collectionRowH = bodyLH + 5 + 10;
  const collectionRowsH =
    3 * collectionRowH + 2 * collectionRowGap;
  const collectionH = capLH + 8 + collectionRowsH;
  const footnoteLines = wrapTextLines(view.footnote, micro, innerWidth, 2);
  const footnoteH = footnoteLines.length * microLH;

  const contentHeight =
    heroH +
    blockGap +
    idH +
    blockGap +
    statsH +
    blockGap +
    collectionH +
    blockGap +
    agreementH +
    blockGap +
    footnoteH;

  const fixedTop = padding + headerH + statusH + contentGap;
  const fixedBottom = closeGap + closeH + paddingBottom;
  const naturalHeight = fixedTop + contentHeight + fixedBottom;
  const minY = safeTop + 4;
  const maxY = logicalHeight - safeBottom - 4;
  const maxCardHeight = maxY - minY;
  const cardHeight = Math.min(naturalHeight, maxCardHeight);
  const cardY = Math.min(
    Math.max(minY, Math.round((logicalHeight - cardHeight) / 2)),
    maxY - cardHeight,
  );
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const cardBottom = cardY + cardHeight;
  const viewportTop = cardY + fixedTop;
  const closeY = cardBottom - paddingBottom - closeH;
  const viewportBottom = closeY - closeGap;
  const viewportHeight = Math.max(0, viewportBottom - viewportTop);
  const maxScroll = Math.max(0, contentHeight - viewportHeight);
  const scrollOffset = clamp(input.scrollOffset ?? 0, 0, maxScroll);
  const baseY = viewportTop - scrollOffset;

  const heroTop = baseY;
  const idTop = heroTop + heroH + blockGap;
  const statsTop = idTop + idH + blockGap;
  const statsPanelY = statsTop + capLH + 8;
  const statsHelperTop = statsPanelY + statsPanelH + 6;
  const collectionTop = statsTop + statsH + blockGap;
  const collectionRowsTop = collectionTop + capLH + 8;
  const agreementTop = collectionTop + collectionH + blockGap;
  const footnoteTop = agreementTop + agreementH + blockGap;

  const closeIconHitRect: Rect = Object.freeze({
    x: cardX + width - padding - PROFILE_CLOSE_ICON_HIT,
    y: cardY + padding,
    width: PROFILE_CLOSE_ICON_HIT,
    height: PROFILE_CLOSE_ICON_HIT,
  });
  const closeIconRect: Rect = Object.freeze({
    x: closeIconHitRect.x + (PROFILE_CLOSE_ICON_HIT - PROFILE_CLOSE_ICON_VISUAL) / 2,
    y: closeIconHitRect.y + (PROFILE_CLOSE_ICON_HIT - PROFILE_CLOSE_ICON_VISUAL) / 2,
    width: PROFILE_CLOSE_ICON_VISUAL,
    height: PROFILE_CLOSE_ICON_VISUAL,
  });
  const statusRect: Rect = Object.freeze({
    x: innerLeft,
    y: cardY + padding + headerH,
    width: innerWidth,
    height: statusH,
  });
  const status = resolveStatus(view, input);
  const statusTone = status.tone;
  const statusColor = profileStatusColor(theme, statusTone);
  const statusWeight: "normal" | "bold" =
    statusTone === "default" ? "normal" : "bold";

  const viewportRect: Rect = Object.freeze({
    x: innerLeft,
    y: viewportTop,
    width: innerWidth,
    height: viewportHeight,
  });

  const avatarSize = PROFILE_AVATAR_SIZE;
  const avatarRect: Rect = Object.freeze({
    x: innerLeft,
    y: heroTop + (heroH - avatarSize) / 2,
    width: avatarSize,
    height: avatarSize,
  });
  const avatarFontSize = Math.round(avatarSize * 0.55);
  const heroTextX = innerLeft + avatarSize + 18;
  const heroTextH = h3LH + 4 + capLH;
  const heroTextTop = heroTop + (heroH - heroTextH) / 2;
  const nicknameText =
    wrapTextLines(
      view.nickname,
      h3,
      Math.max(120, innerRight - 100 - 12 - heroTextX),
      1,
    )[0] ?? view.nickname;
  const renameButtonRect: Rect = Object.freeze({
    x: innerRight - 100,
    y: heroTop + heroH / 2 - 44,
    width: 100,
    height: 88,
  });
  const heroRect: Rect = Object.freeze({
    x: innerLeft,
    y: heroTop,
    width: innerWidth,
    height: heroH,
  });

  const idRect: Rect = Object.freeze({
    x: innerLeft,
    y: idTop,
    width: innerWidth,
    height: idH,
  });
  const copyButtonRect: Rect = Object.freeze({
    x: innerRight - 100,
    y: idTop,
    width: 100,
    height: 88,
  });

  const statsRect: Rect = Object.freeze({
    x: innerLeft,
    y: statsTop,
    width: innerWidth,
    height: statsH,
  });
  const statsPanelRect: Rect = Object.freeze({
    x: innerLeft,
    y: statsPanelY,
    width: innerWidth,
    height: statsPanelH,
  });
  const metricsValues: readonly [string, string][] = [
    [String(view.matchesPlayed), "场次"],
    [String(view.wins), "胜场"],
    [view.winRateText, "胜率"],
  ];
  const columnWidth = innerWidth / 3;
  const metrics: readonly ProfileMetricLayout[] = Object.freeze(
    metricsValues.map(([value, label], index) =>
      Object.freeze({
        label,
        value,
        centerX: innerLeft + columnWidth * (index + 0.5),
        valueY: statsPanelY + 16 + h2LH / 2,
        labelY: statsPanelY + 16 + h2LH + 4 + capLH / 2,
        valueFontSize: h2,
        labelFontSize: caption,
      }),
    ),
  );

  const statsHelperText = view.statsHelper;
  const statsHelperFontSize = caption;
  const statsHelperX = innerLeft;
  const statsHelperY = statsHelperTop + capLH / 2;

  const collectionRect: Rect = Object.freeze({
    x: innerLeft,
    y: collectionTop,
    width: innerWidth,
    height: collectionH,
  });
  const progressRows: ProfileProgressRowLayout[] = [];
  for (let index = 0; index < view.unlockProgress.length; index += 1) {
    const item = view.unlockProgress[index];
    const rowTop =
      collectionRowsTop + index * (collectionRowH + collectionRowGap);
    const valueText =
      item.total !== null
        ? `${Math.min(item.unlocked, item.total)}/${item.total}`
        : `已解锁 ${item.unlocked}`;
    const showBar = item.total !== null && item.total > 0;
    const barRect: Rect | null = showBar
      ? Object.freeze({
          x: innerLeft,
          y: rowTop + bodyLH + 5,
          width: innerWidth,
          height: 10,
        })
      : null;
    const ratio =
      showBar && item.total !== null
        ? clamp(item.unlocked / item.total, 0, 1)
        : 0;
    const fillRect: Rect | null =
      showBar && barRect && ratio > 0
        ? Object.freeze({
            x: innerLeft,
            y: barRect.y,
            width: Math.max(10, innerWidth * ratio),
            height: barRect.height,
          })
        : null;
    progressRows.push(
      Object.freeze({
        id: item.id,
        label: item.label,
        unlocked: item.unlocked,
        total: item.total,
        valueText,
        rect: Object.freeze({
          x: innerLeft,
          y: rowTop,
          width: innerWidth,
          height: collectionRowH,
        }),
        labelX: innerLeft,
        labelY: rowTop + bodyLH / 2,
        valueRightX: innerRight,
        valueY: rowTop + bodyLH / 2,
        fontSize: body,
        barRect,
        fillRect,
      }),
    );
  }

  const agreementRect: Rect = Object.freeze({
    x: innerLeft,
    y: agreementTop,
    width: innerWidth,
    height: agreementH,
  });

  const closeButtonRect: Rect = Object.freeze({
    x: innerLeft,
    y: closeY,
    width: innerWidth,
    height: closeH,
  });

  let scroll: ProfileScrollLayout | null = null;
  if (maxScroll > 0) {
    const trackRect: Rect = Object.freeze({
      x: innerRight + 6,
      y: viewportTop,
      width: 6,
      height: viewportHeight,
    });
    const thumbHeight = Math.max(
      48,
      (viewportHeight * viewportHeight) / contentHeight,
    );
    const thumbY =
      viewportTop +
      (maxScroll > 0
        ? (scrollOffset / maxScroll) * (viewportHeight - thumbHeight)
        : 0);
    scroll = Object.freeze({
      trackRect,
      thumbRect: Object.freeze({
        x: trackRect.x,
        y: thumbY,
        width: 6,
        height: thumbHeight,
      }),
      contentHeight,
      viewportHeight,
      maxScroll,
    });
  }

  return Object.freeze({
    view,
    safeTop,
    safeBottom,
    logicalHeight,
    cardRect,
    padding,
    title: PROFILE_TITLE,
    titleX: innerLeft,
    titleY: cardY + padding + headerH / 2,
    titleFontSize: h3,
    closeIconRect,
    closeIconHitRect,
    statusRect,
    statusHeight: statusH,
    statusText: status.text,
    statusTone,
    statusColor,
    statusFontSize: caption,
    statusX: statusRect.x + 12,
    statusY: statusRect.y + statusH / 2,
    statusWeight,
    viewportTop,
    viewportBottom,
    viewportRect,
    contentHeight,
    maxScroll,
    scrollOffset,
    scroll,
    heroRect,
    avatarRect,
    avatarGlyph: view.avatarGlyph,
    avatarGlyphY: avatarRect.y + avatarRect.height / 2,
    avatarFontSize,
    nicknameX: heroTextX,
    nicknameY: heroTextTop + h3LH / 2,
    nicknameFontSize: h3,
    nicknameText,
    levelCaption: view.levelCaption,
    levelX: heroTextX,
    levelTop: heroTextTop + h3LH + 4,
    levelFontSize: caption,
    levelLineHeight: capLH,
    renameButtonRect,
    renameButtonLabel: PROFILE_RENAME_LABEL,
    idRect,
    playerIdLabel: view.playerIdLabel,
    playerIdLabelX: innerLeft,
    playerIdLabelY: idTop + 44,
    playerIdLabelFontSize: micro,
    idValueLines: Object.freeze(idValueLines),
    idValueX: innerLeft,
    idValueTop: idTop + 88 + 4,
    idValueFontSize: micro,
    idValueLineHeight: microLH,
    copyButtonRect,
    copyButtonLabel: view.copyLabel,
    statsRect,
    statsTitle: "战绩",
    statsTitleX: innerLeft,
    statsTitleY: statsTop + capLH / 2,
    statsTitleFontSize: caption,
    rankText: view.rankFullText,
    rankX: innerRight,
    rankY: statsTop + capLH / 2,
    rankFontSize: caption,
    statsPanelRect,
    metrics,
    statsHelperText,
    statsHelperX,
    statsHelperY,
    statsHelperFontSize,
    collectionRect,
    collectionTitle: view.collectionTitle,
    collectionTitleX: innerLeft,
    collectionTitleY: collectionTop + capLH / 2,
    collectionTitleFontSize: caption,
    progressRows: Object.freeze(progressRows),
    agreementRect,
    agreementLabel: view.agreementLabel,
    agreementLabelX: innerLeft + 16,
    agreementLabelY: agreementTop + agreementH / 2,
    agreementLabelFontSize: body,
    agreementTrailing: view.agreementTrailing,
    agreementTrailingX: innerRight - 16,
    agreementTrailingY: agreementTop + agreementH / 2,
    agreementTrailingFontSize: caption,
    footnoteTop,
    footnoteLines: Object.freeze(footnoteLines),
    footnoteFontSize: micro,
    footnoteLineHeight: microLH,
    closeButtonRect,
    closeButtonLabel: PROFILE_CLOSE_LABEL,
  });
}

export interface ProfileRenameLayoutOptions {
  readonly draft: string;
  readonly error: string | null;
  readonly currentNickname: string;
  readonly logicalHeight?: number;
}

export function computeProfileRenameLayout(
  theme: UiTheme,
  input: ProfileRenameLayoutOptions,
): ProfileRenameLayout {
  const width = Math.min(PROFILE_CARD_MAX_WIDTH, LOGICAL_WIDTH - 32);
  const padding = 24;
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const innerWidth = width - padding * 2;
  const x = (LOGICAL_WIDTH - width) / 2;
  const y = 186;
  const titleFontSize = theme.typography.h3;
  const titleLineHeight = lineHeightFor(theme, titleFontSize);
  const currentFontSize = theme.typography.caption;
  const currentLineHeight = lineHeightFor(theme, currentFontSize);
  const fieldHeight = 88;
  const fieldFontSize = theme.typography.body;
  const countFontSize = theme.typography.micro;
  const countLineHeight = lineHeightFor(theme, countFontSize);
  const hintFontSize = theme.typography.micro;
  const hintLineHeight = lineHeightFor(theme, hintFontSize);
  const hintLines = wrapTextLines(
    PROFILE_RENAME_HINT,
    hintFontSize,
    innerWidth,
    2,
  );
  const errorFontSize = theme.typography.caption;
  const errorLineHeight = lineHeightFor(theme, errorFontSize);
  const errorLines = input.error
    ? wrapTextLines(input.error, errorFontSize, innerWidth, 2)
    : [];
  const buttonGap = 16;
  const buttonHeight = 88;
  const buttonWidth = (innerWidth - buttonGap) / 2;
  const cardHeight =
    padding +
    titleLineHeight +
    8 +
    currentLineHeight +
    12 +
    fieldHeight +
    8 +
    countLineHeight +
    8 +
    hintLines.length * hintLineHeight +
    10 +
    errorLines.length * errorLineHeight +
    16 +
    buttonHeight +
    padding;
  const cardRect: Rect = Object.freeze({
    x,
    y,
    width,
    height: cardHeight,
  });
  const innerX = x + padding;
  let cursorY = y + padding;
  const titleY = cursorY + titleLineHeight / 2;
  cursorY += titleLineHeight + 8;
  const currentTop = cursorY;
  const currentText =
    wrapTextLines(
      `当前昵称：${input.currentNickname}`,
      currentFontSize,
      innerWidth,
      1,
    )[0] ?? `当前昵称：${input.currentNickname}`;
  cursorY += currentLineHeight + 12;
  const fieldRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: fieldHeight,
  });
  cursorY += fieldHeight + 8;
  const countText = `${Array.from(input.draft).length}/${PROFILE_NICKNAME_MAX}`;
  const countRightX = innerX + innerWidth;
  const countY = cursorY + countLineHeight / 2;
  cursorY += countLineHeight + 8;
  const hintTop = cursorY;
  cursorY += hintLines.length * hintLineHeight + 10;
  const errorTop = cursorY;
  cursorY += errorLines.length * errorLineHeight + 16;
  const cancelRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: buttonWidth,
    height: buttonHeight,
  });
  const saveRect: Rect = Object.freeze({
    x: innerX + buttonWidth + buttonGap,
    y: cursorY,
    width: buttonWidth,
    height: buttonHeight,
  });
  return Object.freeze({
    title: PROFILE_RENAME_TITLE,
    titleX: innerX,
    titleY,
    titleFontSize,
    currentText,
    currentX: innerX,
    currentTop,
    currentFontSize,
    fieldRect,
    fieldText: input.draft,
    fieldPlaceholder: PROFILE_RENAME_PLACEHOLDER,
    fieldFontSize,
    fieldTextX: innerX + 16,
    fieldTextY: fieldRect.y + fieldRect.height / 2,
    countText,
    countRightX,
    countY,
    countFontSize,
    hintLines: Object.freeze(hintLines),
    hintTop,
    hintFontSize,
    hintLineHeight,
    errorLines: Object.freeze(errorLines),
    errorTop,
    errorFontSize,
    errorLineHeight,
    cancelRect,
    saveRect,
    cancelLabel: PROFILE_RENAME_CANCEL_LABEL,
    saveLabel: PROFILE_RENAME_SAVE_LABEL,
    cardRect,
    logicalHeight,
  });
}

function drawCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  card: Rect,
): void {
  const skinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "detail_sheet_9slice",
    card,
    { inset: { left: 32, top: 32, right: 32, bottom: 32 } },
  );
  if (!skinned) {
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
}

export function drawProfile(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ProfileLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawCard(context, theme, layout.cardRect);

  const cardFill = token(theme, "bg/selected");
  const strokeWidth = theme.stroke.l1;

  const drawScrollable = (): void => {
    // Hero row: avatar + nickname + level caption + rename button.
    const avatar = layout.avatarRect;
    fillCircle(
      context,
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
      avatar.width / 2,
      token(theme, "bg/raised"),
    );
    context.save();
    context.strokeStyle = token(theme, "line/strong");
    context.lineWidth = theme.stroke.l2;
    context.beginPath();
    context.arc(
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
      avatar.width / 2 - context.lineWidth / 2,
      0,
      Math.PI * 2,
    );
    context.stroke();
    context.restore();
    drawText(
      context,
      layout.avatarGlyph,
      avatar.x + avatar.width / 2,
      layout.avatarGlyphY,
      {
        size: layout.avatarFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
    drawUiSprite(context, "comp_avatar_frame", "frame_72", avatar);
    drawText(
      context,
      layout.nicknameText,
      layout.nicknameX,
      layout.nicknameY,
      {
        size: layout.nicknameFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
    drawText(
      context,
      layout.levelCaption,
      layout.levelX,
      layout.levelTop,
      {
        size: layout.levelFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
    drawButton(context, theme, {
      id: "profile-rename",
      rect: layout.renameButtonRect,
      label: layout.renameButtonLabel,
      variant: "secondary",
    });

    // Player ID block: label + copy button, then full ID lines.
    drawText(
      context,
      layout.playerIdLabel,
      layout.playerIdLabelX,
      layout.playerIdLabelY,
      {
        size: layout.playerIdLabelFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
    drawButton(context, theme, {
      id: "profile-copy",
      rect: layout.copyButtonRect,
      label: layout.copyButtonLabel,
      variant: "secondary",
    });
    layout.idValueLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.idValueX,
        layout.idValueTop + index * layout.idValueLineHeight,
        {
          size: layout.idValueFontSize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "top",
        },
      );
    });

    // Stats block.
    drawText(context, layout.statsTitle, layout.statsTitleX, layout.statsTitleY, {
      size: layout.statsTitleFontSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    drawText(context, layout.rankText, layout.rankX, layout.rankY, {
      size: layout.rankFontSize,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
    const panel = layout.statsPanelRect;
    fillRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      theme.radius.overlay,
      token(theme, "bg/raised"),
    );
    for (const metric of layout.metrics) {
      drawText(context, metric.value, metric.centerX, metric.valueY, {
        size: metric.valueFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      });
      drawText(context, metric.label, metric.centerX, metric.labelY, {
        size: metric.labelFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      });
    }
    drawText(
      context,
      layout.statsHelperText,
      layout.statsHelperX,
      layout.statsHelperY,
      {
        size: layout.statsHelperFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );

    // Collection block.
    drawText(
      context,
      layout.collectionTitle,
      layout.collectionTitleX,
      layout.collectionTitleY,
      {
        size: layout.collectionTitleFontSize,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      },
    );
    for (const row of layout.progressRows) {
      drawText(context, row.label, row.labelX, row.labelY, {
        size: row.fontSize,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "middle",
      });
      drawText(context, row.valueText, row.valueRightX, row.valueY, {
        size: row.fontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "right",
        baseline: "middle",
      });
      if (row.barRect) {
        fillRoundedRect(
          context,
          row.barRect.x,
          row.barRect.y,
          row.barRect.width,
          row.barRect.height,
          5,
          token(theme, "bg/raised2"),
        );
        if (row.fillRect) {
          fillRoundedRect(
            context,
            row.fillRect.x,
            row.fillRect.y,
            row.fillRect.width,
            row.fillRect.height,
            5,
            token(theme, "action/primary"),
          );
        }
      }
    }

    // Agreement placeholder row.
    fillRoundedRect(
      context,
      layout.agreementRect.x,
      layout.agreementRect.y,
      layout.agreementRect.width,
      layout.agreementRect.height,
      theme.radius.overlay,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      layout.agreementRect.x,
      layout.agreementRect.y,
      layout.agreementRect.width,
      layout.agreementRect.height,
      theme.radius.overlay,
      token(theme, "line/soft"),
      strokeWidth,
    );
    drawText(
      context,
      layout.agreementLabel,
      layout.agreementLabelX,
      layout.agreementLabelY,
      {
        size: layout.agreementLabelFontSize,
        color: token(theme, "text/primary"),
        align: "left",
        baseline: "middle",
      },
    );
    drawText(
      context,
      layout.agreementTrailing,
      layout.agreementTrailingX,
      layout.agreementTrailingY,
      {
        size: layout.agreementTrailingFontSize,
        color: token(theme, "text/secondary"),
        align: "right",
        baseline: "middle",
      },
    );

    // Footnote.
    layout.footnoteLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.viewportRect.x,
        layout.footnoteTop + index * layout.footnoteLineHeight,
        {
          size: layout.footnoteFontSize,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        },
      );
    });
  };

  const viewport = layout.viewportRect;
  context.save();
  if (typeof context.rect === "function" && typeof context.clip === "function") {
    const clip = context.clip.bind(context);
    context.beginPath();
    context.rect(viewport.x, viewport.y, viewport.width, viewport.height);
    clip();
  }
  drawScrollable();
  context.restore();

  // Fixed top band: cover any scroll overflow under header/status.
  const card = layout.cardRect;
  context.save();
  context.fillStyle = cardFill;
  context.fillRect(
    card.x + strokeWidth,
    card.y + strokeWidth,
    card.width - strokeWidth * 2,
    layout.viewportTop - card.y - strokeWidth,
  );
  context.restore();

  drawText(context, layout.title, layout.titleX, layout.titleY, {
    size: layout.titleFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });
  drawButton(context, theme, {
    id: "profile-close-icon",
    rect: layout.closeIconHitRect,
    label: "✕",
    variant: "icon",
  });

  fillRoundedRect(
    context,
    layout.statusRect.x,
    layout.statusRect.y,
    layout.statusRect.width,
    layout.statusRect.height,
    theme.radius.overlay,
    token(theme, "bg/raised2"),
  );
  drawText(
    context,
    layout.statusText,
    layout.statusX,
    layout.statusY,
    {
      size: layout.statusFontSize,
      color: layout.statusColor,
      weight: layout.statusWeight,
      align: "left",
      baseline: "middle",
    },
  );

  // Fixed bottom band: cover content and draw the close button.
  context.save();
  context.fillStyle = cardFill;
  context.fillRect(
    card.x + strokeWidth,
    layout.viewportBottom,
    card.width - strokeWidth * 2,
    card.y + card.height - strokeWidth - layout.viewportBottom,
  );
  context.restore();
  drawButton(context, theme, {
    id: "profile-close-button",
    rect: layout.closeButtonRect,
    label: layout.closeButtonLabel,
    variant: "secondary",
  });

  if (layout.scroll) {
    const { trackRect, thumbRect } = layout.scroll;
    fillRoundedRect(
      context,
      trackRect.x,
      trackRect.y,
      trackRect.width,
      trackRect.height,
      3,
      token(theme, "bg/raised2"),
    );
    fillRoundedRect(
      context,
      thumbRect.x,
      thumbRect.y,
      thumbRect.width,
      thumbRect.height,
      3,
      token(theme, "line/strong"),
    );
  }

  // Redraw card border on top of content and bands.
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

export function drawProfileRename(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ProfileRenameLayout,
): void {
  context.save();
  context.globalAlpha = 0.55;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  drawCard(context, theme, layout.cardRect);
  drawText(context, layout.title, layout.titleX, layout.titleY, {
    size: layout.titleFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });
  drawText(context, layout.currentText, layout.currentX, layout.currentTop, {
    size: layout.currentFontSize,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "top",
  });
  const field = layout.fieldRect;
  const fieldVariant =
    layout.errorLines.length > 0
      ? "error"
      : layout.fieldText.length > 0
        ? "focus"
        : "default";
  const fieldSkinned = drawUiNineSlice(
    context,
    "comp_text_input",
    fieldVariant,
    field,
    { inset: { left: 28, top: 28, right: 28, bottom: 28 } },
  );
  if (!fieldSkinned) {
    fillRoundedRect(
      context,
      field.x,
      field.y,
      field.width,
      field.height,
      theme.radius.overlay,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      field.x,
      field.y,
      field.width,
      field.height,
      theme.radius.overlay,
      token(theme, "action/primary"),
      theme.stroke.l2,
    );
  }
  const empty = layout.fieldText.length === 0;
  const shown = empty ? layout.fieldPlaceholder : layout.fieldText;
  const maxWidth = field.width - 32;
  const fittedLines = wrapTextLines(shown, layout.fieldFontSize, maxWidth, 1);
  const fitted = fittedLines[0] ?? "";
  drawText(
    context,
    fitted,
    layout.fieldTextX,
    layout.fieldTextY,
    {
      size: layout.fieldFontSize,
      color: empty
        ? token(theme, "text/disabled")
        : token(theme, "text/primary"),
      align: "left",
      baseline: "middle",
    },
  );
  drawText(context, layout.countText, layout.countRightX, layout.countY, {
    size: layout.countFontSize,
    color: token(theme, "text/secondary"),
    align: "right",
    baseline: "middle",
  });
  layout.hintLines.forEach((line, index) => {
    drawText(
      context,
      line,
      layout.cardRect.x + 24,
      layout.hintTop + index * layout.hintLineHeight,
      {
        size: layout.hintFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });
  layout.errorLines.forEach((line, index) => {
    drawText(
      context,
      line,
      layout.cardRect.x + 24,
      layout.errorTop + index * layout.errorLineHeight,
      {
        size: layout.errorFontSize,
        color: token(theme, "sem/danger"),
        weight: "bold",
        align: "left",
        baseline: "top",
      },
    );
  });
  drawButton(context, theme, {
    id: "profile-rename-cancel",
    rect: layout.cancelRect,
    label: layout.cancelLabel,
    variant: "secondary",
  });
  drawButton(context, theme, {
    id: "profile-rename-save",
    rect: layout.saveRect,
    label: layout.saveLabel,
    variant: "primary",
  });
}

export type ProfileHit =
  | { readonly kind: "close-icon" }
  | { readonly kind: "rename" }
  | { readonly kind: "copy" }
  | { readonly kind: "agreement" }
  | { readonly kind: "close-button" };

export function hitTestProfile(
  layout: ProfileLayout,
  x: number,
  y: number,
): ProfileHit | null {
  if (!inside(layout.cardRect, x, y)) return null;
  if (inside(layout.closeIconHitRect, x, y)) {
    return Object.freeze({ kind: "close-icon" });
  }
  if (inside(layout.closeButtonRect, x, y)) {
    return Object.freeze({ kind: "close-button" });
  }
  if (
    inside(layout.viewportRect, x, y) &&
    inside(layout.renameButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "rename" });
  }
  if (
    inside(layout.viewportRect, x, y) &&
    inside(layout.copyButtonRect, x, y)
  ) {
    return Object.freeze({ kind: "copy" });
  }
  if (
    inside(layout.viewportRect, x, y) &&
    inside(layout.agreementRect, x, y)
  ) {
    return Object.freeze({ kind: "agreement" });
  }
  return null;
}

export type ProfileRenameHit = "draft" | "cancel" | "save" | "inside" | "backdrop";

export function hitTestProfileRename(
  layout: ProfileRenameLayout,
  x: number,
  y: number,
): ProfileRenameHit {
  if (inside(layout.saveRect, x, y)) return "save";
  if (inside(layout.cancelRect, x, y)) return "cancel";
  if (inside(layout.fieldRect, x, y)) return "draft";
  if (inside(layout.cardRect, x, y)) return "inside";
  return "backdrop";
}

export interface ProfilePageState {
  readonly pageId: string;
  readonly screenId: "OVL-06";
  readonly stateId: string;
  readonly status: "authorized" | "unauthorized" | "no_save";
  readonly view: ProfileView;
  readonly statusLine: ProfileStatusLine;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly renameOpen: boolean;
  readonly renameState: ProfileRenameState;
  readonly renameDraft: string;
  readonly renameError: string | null;
  readonly renameCount: number;
  readonly lastNotice: ProfileNotice | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface ProfilePageOptions {
  readonly saveStore?: SaveStore | null;
  readonly tables?: ProfileTableRows;
  readonly catalog?: ProfileCatalog;
  readonly identity?: ProfileIdentityInput | null;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly sensitiveWords?: readonly string[];
  readonly random?: () => number;
  readonly beforeRenameWrite?: () => void;
  readonly onRequestTextInput?: (
    current: string,
    maxLength: number,
    onChange?: (value: string) => void,
  ) => Promise<string | null> | string | null;
  readonly onCopyText?: (text: string) => Promise<boolean> | boolean;
  readonly onOpenAgreement?: (kind: "agreement" | "privacy") => void;
  readonly onNotice?: (notice: ProfileNotice) => void;
  readonly onRenameStateChange?: (state: ProfileRenameState) => void;
  readonly onBackRequested?: (
    source: ProfileCloseSource,
    state: ProfilePageState,
  ) => void;
  readonly onClosed?: (
    source: ProfileCloseSource,
    state: ProfilePageState,
  ) => void;
}

export interface ProfilePage extends Page {
  getState(): ProfilePageState;
  openRename(): boolean;
  setRenameDraft(value: string): boolean;
  submitRename(): boolean;
  cancelRename(): boolean;
  close(): boolean;
  isRenameOpen(): boolean;
  setScrollOffset(offset: number): boolean;
  applyPlatformIdentity(identity: ProfileIdentityInput): void;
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

function createFallbackSave(random?: () => number): ProfileSaveLike {
  return createDefaultSave({ random: random ?? Math.random });
}

export function createProfilePage(options: ProfilePageOptions): ProfilePage {
  const theme = options.theme ?? createTheme(options.preferences);
  const catalog =
    options.catalog ??
    createProfileCatalog(options.tables ?? undefined);
  let currentSave: ProfileSaveLike = createFallbackSave(options.random);
  let loadedFromStore = false;
  let usingFallback = false;
  let saveState: "ready" | "missing" = "missing";
  let saveNotice: string | null = PROFILE_MISSING_SAVE_NOTICE;
  let identity: ProfileIdentityInput | null = options.identity ?? null;
  let nicknameOverride: string | null = null;
  let renameOpen = false;
  let renameState: ProfileRenameState = "idle";
  let renameDraft = "";
  let renameError: string | null = null;
  let actionStatus: ProfileStatusLine | null = null;
  let scrollOffset = 0;
  let lastNotice: ProfileNotice | null = null;
  let entered = false;
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let inputRequestToken = 0;
  let inputRequestActive = false;
  let copyRequestToken = 0;
  let scrollDrag: { startY: number; startScroll: number; moved: boolean } | null =
    null;
  let suppressTap = false;

  const setRenameState = (next: ProfileRenameState): void => {
    if (renameState === next) return;
    renameState = next;
    options.onRenameStateChange?.(next);
  };

  const notify = (tone: ToastTone, message: string): void => {
    lastNotice = Object.freeze({ tone, message });
    options.onNotice?.(lastNotice);
  };

  const setActionStatus = (
    tone: ProfileStatusTone,
    text: string,
  ): void => {
    actionStatus = Object.freeze({ tone, text });
  };

  const applyStoreState = (
    state: {
      readonly save: ProfileSaveLike;
      readonly hasPersistedSave: boolean;
      readonly notice: string | null;
    } | null,
  ): void => {
    if (state) {
      currentSave = state.save;
      loadedFromStore = true;
      usingFallback = false;
      saveState = state.hasPersistedSave ? "ready" : "missing";
      saveNotice = state.hasPersistedSave
        ? state.notice
        : state.notice ?? PROFILE_MISSING_SAVE_NOTICE;
      return;
    }
    if (!usingFallback) {
      currentSave = createFallbackSave(options.random);
      usingFallback = true;
    }
    loadedFromStore = false;
    saveState = "missing";
    saveNotice = PROFILE_MISSING_SAVE_NOTICE;
  };

  const resolveSave = (): void => {
    const store = options.saveStore ?? null;
    if (!store) {
      if (!loadedFromStore && !usingFallback) {
        applyStoreState(null);
      }
      return;
    }
    const existing = store.getState();
    if (existing) {
      applyStoreState(existing);
      return;
    }
    const loaded = store.load();
    if (loaded.ok) {
      applyStoreState(loaded.value);
    } else {
      if (!usingFallback) {
        currentSave = createFallbackSave(options.random);
        usingFallback = true;
      }
      loadedFromStore = false;
      saveState = "missing";
      saveNotice = PROFILE_MISSING_SAVE_NOTICE;
    }
  };
  resolveSave();

  const currentView = (): ProfileView =>
    buildProfileView(currentSave, {
      saveState,
      saveNotice,
      identity,
      catalog,
      nicknameOverride,
    });

  const currentStatusLine = (view: ProfileView): ProfileStatusLine =>
    actionStatus ?? view.baseStatus;

  const computeLayout = (
    view?: ProfileView,
    offset?: number,
  ): ProfileLayout => {
    const resolvedView = view ?? currentView();
    return computeProfileLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      view: resolvedView,
      status: currentStatusLine(resolvedView),
      scrollOffset: offset ?? scrollOffset,
    });
  };

  const buildState = (): ProfilePageState => {
    const view = currentView();
    const layout = computeLayout(view);
    return Object.freeze({
      pageId: PROFILE_PAGE_ID,
      screenId: PROFILE_SCREEN_ID,
      stateId: "OVL06-PR01",
      status: describeProfileState(view),
      view,
      statusLine: currentStatusLine(view),
      scrollOffset: layout.scrollOffset,
      maxScroll: layout.maxScroll,
      renameOpen,
      renameState,
      renameDraft,
      renameError,
      renameCount: Array.from(renameDraft).length,
      lastNotice,
      entered,
      safeArea,
    });
  };

  const closeProfile = (source: ProfileCloseSource): boolean => {
    if (options.onBackRequested) {
      options.onBackRequested(source, buildState());
      return true;
    }
    if (options.onClosed) {
      options.onClosed(source, buildState());
      return true;
    }
    return source !== "system";
  };

  const requestKeyboardInput = (): void => {
    if (!renameOpen || inputRequestActive) return;
    const handler = options.onRequestTextInput;
    if (!handler) return;
    inputRequestActive = true;
    const token = ++inputRequestToken;
    const isCurrent = (): boolean => renameOpen && token === inputRequestToken;
    const applyValue = (value: unknown): void => {
      if (!isCurrent() || typeof value !== "string") return;
      setRenameDraft(value);
    };
    const handleFailure = (): void => {
      if (token === inputRequestToken) inputRequestActive = false;
      if (!isCurrent()) return;
      renameError = PROFILE_KEYBOARD_UNAVAILABLE;
      setRenameState("failure");
      setActionStatus("failure", PROFILE_KEYBOARD_UNAVAILABLE);
      notify("failure", PROFILE_KEYBOARD_UNAVAILABLE);
    };
    try {
      const result = handler(renameDraft, PROFILE_NICKNAME_MAX, (value) => {
        applyValue(value);
      });
      if (typeof result === "string") {
        inputRequestActive = false;
        applyValue(result);
      } else if (result && typeof result.then === "function") {
        result.then(
          (value) => {
            if (token === inputRequestToken) inputRequestActive = false;
            if (typeof value === "string") applyValue(value);
          },
          () => handleFailure(),
        );
      } else {
        inputRequestActive = false;
      }
    } catch {
      handleFailure();
    }
  };

  const openRename = (): boolean => {
    if (renameOpen) return false;
    renameOpen = true;
    renameDraft = currentView().nickname;
    renameError = null;
    actionStatus = null;
    copyRequestToken += 1;
    setRenameState("editing");
    requestKeyboardInput();
    return true;
  };

  const setRenameDraft = (value: string): boolean => {
    if (!renameOpen) return false;
    renameDraft = typeof value === "string" ? value : "";
    if (renameError) renameError = null;
    if (renameState === "failure") setRenameState("editing");
    if (actionStatus) actionStatus = null;
    return true;
  };

  const cancelRename = (): boolean => {
    if (!renameOpen) return false;
    inputRequestToken += 1;
    inputRequestActive = false;
    renameOpen = false;
    renameDraft = "";
    renameError = null;
    actionStatus = null;
    setRenameState("idle");
    return true;
  };

  const submitRename = (): boolean => {
    if (!renameOpen) return false;
    resolveSave();
    const viewBefore = currentView();
    setRenameState("submitting");
    const result = commitNicknameRename(renameDraft, {
      currentNickname: viewBefore.nickname,
      sensitiveWords: options.sensitiveWords,
      store:
        loadedFromStore && options.saveStore ? options.saveStore : null,
      beforeWrite: options.beforeRenameWrite,
    });
    if (!result.ok) {
      renameError = result.message;
      setRenameState("failure");
      setActionStatus("failure", result.message);
      notify("failure", `改名失败：${result.message}`);
      return false;
    }
    if (options.saveStore) {
      const state = options.saveStore.getState();
      if (state) applyStoreState(state);
    }
    nicknameOverride = result.nickname;
    inputRequestToken += 1;
    inputRequestActive = false;
    renameOpen = false;
    renameDraft = "";
    renameError = null;
    setRenameState("success");
    const message = `昵称已更新为「${result.nickname}」`;
    setActionStatus("success", message);
    notify("success", message);
    return true;
  };

  const copyPlayerId = (): boolean => {
    const text = currentView().playerId;
    const handler = options.onCopyText;
    const token = ++copyRequestToken;
    const applyResult = (ok: boolean): void => {
      if (token !== copyRequestToken) return;
      if (ok) {
        setActionStatus("success", PROFILE_COPY_SUCCESS_TEXT);
        notify("success", PROFILE_COPY_SUCCESS_TEXT);
      } else {
        setActionStatus("failure", PROFILE_COPY_FAILURE_TEXT);
        notify("failure", PROFILE_COPY_FAILURE_TEXT);
      }
    };
    if (!handler) {
      applyResult(false);
      return true;
    }
    try {
      const result: boolean | Promise<boolean> = handler(text);
      const asyncResult = result as boolean | Promise<boolean>;
      if (
        typeof asyncResult === "object" &&
        asyncResult !== null &&
        typeof asyncResult.then === "function"
      ) {
        asyncResult.then(
          (value: boolean) => applyResult(value === true),
          () => applyResult(false),
        );
      } else {
        applyResult(asyncResult === true);
      }
    } catch {
      applyResult(false);
    }
    return true;
  };

  const handleRenameInput = (input: TouchInput): boolean => {
    if (!renameOpen) return true;
    if (input.type !== "tap") return true;
    const layout = computeProfileRenameLayout(theme, {
      draft: renameDraft,
      error: renameError,
      currentNickname: currentView().nickname,
      logicalHeight: safeArea.logicalHeight,
    });
    const hit = hitTestProfileRename(layout, input.x, input.y);
    if (hit === "save") {
      submitRename();
      return true;
    }
    if (hit === "cancel" || hit === "backdrop") {
      cancelRename();
      return true;
    }
    if (hit === "draft") {
      requestKeyboardInput();
      return true;
    }
    return true;
  };

  const page: ProfilePage = {
    id: PROFILE_PAGE_ID,
    onEnter() {
      entered = true;
      actionStatus = null;
      scrollOffset = 0;
      resolveSave();
    },
    onResume() {
      resolveSave();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const view = currentView();
      const layout = computeLayout(view);
      scrollOffset = layout.scrollOffset;
      drawProfile(frame.context, theme, layout);
      if (renameOpen) {
        const renameLayout = computeProfileRenameLayout(theme, {
          draft: renameDraft,
          error: renameError,
          currentNickname: view.nickname,
          logicalHeight: safeArea.logicalHeight,
        });
        drawProfileRename(frame.context, theme, renameLayout);
      }
    },
    onInput(input: TouchInput) {
      if (renameOpen) return handleRenameInput(input);
      if (input.type === "start") {
        scrollDrag = { startY: input.y, startScroll: scrollOffset, moved: false };
        suppressTap = false;
        return false;
      }
      if (input.type === "move") {
        if (!scrollDrag) return false;
        const dy = input.y - scrollDrag.startY;
        if (!scrollDrag.moved && Math.abs(dy) >= PROFILE_SCROLL_DRAG_THRESHOLD) {
          scrollDrag.moved = true;
        }
        if (scrollDrag.moved) {
          const maxScroll = computeLayout().maxScroll;
          scrollOffset = clamp(scrollDrag.startScroll - dy, 0, maxScroll);
          suppressTap = true;
          return true;
        }
        return false;
      }
      if (input.type === "cancel") {
        scrollDrag = null;
        return false;
      }
      if (input.type === "end") {
        if (scrollDrag?.moved) suppressTap = true;
        scrollDrag = null;
        return false;
      }
      if (input.type !== "tap") return false;
      if (suppressTap) {
        suppressTap = false;
        return true;
      }
      const layout = computeLayout();
      const hit = hitTestProfile(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "close-icon") return closeProfile("close-icon");
      if (hit.kind === "close-button") return closeProfile("close-button");
      if (hit.kind === "rename") return openRename();
      if (hit.kind === "copy") return copyPlayerId();
      if (hit.kind === "agreement") {
        if (options.onOpenAgreement) {
          options.onOpenAgreement("agreement");
        } else {
          copyRequestToken += 1;
          setActionStatus("warning", PROFILE_AGREEMENT_PENDING_NOTICE);
          notify("info", PROFILE_AGREEMENT_PENDING_NOTICE);
        }
        return true;
      }
      return false;
    },
    handleBack() {
      if (renameOpen) {
        cancelRename();
        return true;
      }
      return closeProfile("system");
    },
    getState() {
      return buildState();
    },
    openRename,
    setRenameDraft,
    submitRename,
    cancelRename,
    close() {
      if (renameOpen) return cancelRename();
      return closeProfile("close-button");
    },
    isRenameOpen() {
      return renameOpen;
    },
    setScrollOffset(offset) {
      const numeric = Number.isFinite(offset) ? offset : 0;
      const maxScroll = computeLayout().maxScroll;
      scrollOffset = clamp(numeric, 0, maxScroll);
      return true;
    },
    applyPlatformIdentity(next) {
      identity = next;
      nicknameOverride = null;
    },
  };
  return page;
}

export interface OpenProfilePageOptions
  extends Omit<ProfilePageOptions, "onBackRequested" | "onNotice"> {
  readonly onBack?: (
    source: ProfileCloseSource,
    state: ProfilePageState,
  ) => void;
}

export function openProfilePage(
  app: AppShell,
  options: OpenProfilePageOptions,
): ProfilePage {
  const page = createProfilePage({
    ...options,
    onBackRequested(source, state) {
      const current = app.getState().currentPageId;
      if (current !== PROFILE_PAGE_ID) return;
      app.popPage();
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}

export function previewRenameValidation(
  draft: string,
  currentNickname: string,
  sensitiveWords?: readonly string[],
): ReturnType<typeof validateNickname> {
  return validateNickname(draft, { currentNickname, sensitiveWords });
}

export type { ProfileRenameReason, ProfileStatusLine, ProfileStatusTone };
export {
  PROFILE_AGREEMENT_TEXT,
  PROFILE_LEVEL_PLACEHOLDER,
  PROFILE_STATUS_DEFAULT_TEXT,
  PROFILE_STATUS_NO_SAVE_TEXT,
};
