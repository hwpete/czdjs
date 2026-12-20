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
  PROFILE_LEVEL_PLACEHOLDER,
  PROFILE_MISSING_SAVE_NOTICE,
  PROFILE_NICKNAME_MAX,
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
  ProfileTableRows,
  ProfileView,
} from "../../core/profile/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton } from "../ui/button.ts";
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
  readonly notice?: ProfileNotice | null;
}

export interface ProfileValueRowLayout {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly lines: readonly string[];
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly rect: Rect;
  readonly labelX: number;
  readonly labelY: number;
  readonly valueRightX: number;
  readonly valueTop: number;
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
  readonly avatarRect: Rect;
  readonly avatarGlyph: string;
  readonly avatarGlyphY: number;
  readonly avatarFontSize: number;
  readonly nicknameX: number;
  readonly nicknameY: number;
  readonly nicknameFontSize: number;
  readonly levelLines: readonly string[];
  readonly levelX: number;
  readonly levelTop: number;
  readonly levelLineHeight: number;
  readonly nicknameRowRect: Rect;
  readonly nicknameLabelX: number;
  readonly nicknameLabelY: number;
  readonly nicknameLabelFontSize: number;
  readonly nicknameValueRightX: number;
  readonly nicknameValueY: number;
  readonly nicknameValueFontSize: number;
  readonly nicknameValueText: string;
  readonly renameButtonRect: Rect;
  readonly renameButtonLabel: string;
  readonly dividers: readonly Rect[];
  readonly rows: readonly ProfileValueRowLayout[];
  readonly agreementRect: Rect;
  readonly agreementLabel: string;
  readonly footnoteTop: number;
  readonly footnoteLines: readonly string[];
  readonly footnoteFontSize: number;
  readonly footnoteLineHeight: number;
  readonly noticeLines: readonly string[];
  readonly noticeTop: number;
  readonly noticeLineHeight: number;
  readonly noticeColor: string | null;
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

function unitLineHeight(theme: UiTheme): number {
  return Math.max(theme.typography.body * theme.lineHeight, 40);
}

function formatProgressText(view: ProfileView): string {
  return view.unlockProgress
    .map((item) =>
      item.total !== null
        ? `${item.label} ${Math.min(item.unlocked, item.total)}/${item.total}`
        : `${item.label} 已解锁 ${item.unlocked}`,
    )
    .join(" · ");
}

function levelLinesFor(view: ProfileView): readonly string[] {
  const source = view.authorized
    ? view.authorizedLabel ?? "已授权平台头像昵称"
    : view.saveState === "missing"
      ? "无本地存档，使用默认资料"
      : "本地默认资料";
  return Object.freeze([`等级 ${view.levelText} · ${source}`]);
}

export function computeProfileLayout(
  theme: UiTheme,
  input: ProfileLayoutOptions,
): ProfileLayout {
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const view = input.view;
  const width = Math.min(660, LOGICAL_WIDTH - 32);
  const padding = 20;
  const innerWidth = width - padding * 2;
  const titleFontSize = theme.typography.h3;
  const titleLineHeight = lineHeightFor(theme, titleFontSize);
  const titleRowHeight = Math.max(PROFILE_CLOSE_ICON_HIT, titleLineHeight + 24);
  const avatarFontSize = Math.round(PROFILE_AVATAR_SIZE * 0.55);
  const nicknameFontSize = theme.typography.h3;
  const nicknameLineHeight = lineHeightFor(theme, nicknameFontSize);
  const levelFontSize = theme.typography.caption;
  const levelLineHeight = Math.round(levelFontSize * theme.lineHeight);
  const levelLines = levelLinesFor(view);
  const avatarRowHeight = Math.max(
    PROFILE_AVATAR_SIZE,
    nicknameLineHeight + levelLines.length * levelLineHeight,
  );
  const nicknameRowHeight = Math.max(88, unitLineHeight(theme) + 20);
  const labelFontSize = theme.typography.body;
  const valueFontSize = theme.typography.body;
  const valueLineHeight = lineHeightFor(theme, valueFontSize);
  const microFontSize = theme.typography.micro;
  const microLineHeight = lineHeightFor(theme, microFontSize);
  const rowGap = 5;
  const blockGap = 7;
  const footnoteFontSize = theme.typography.micro;
  const footnoteLineHeight = Math.round(footnoteFontSize * theme.lineHeight);
  const noticeFontSize = theme.typography.caption;
  const noticeLineHeight = Math.round(noticeFontSize * theme.lineHeight);

  const labelSamples = ["昵称", "战绩", "段位", "解锁进度", "玩家 ID"];
  let labelWidth = 0;
  for (const sample of labelSamples) {
    labelWidth = Math.max(
      labelWidth,
      estimateTextWidth(sample, labelFontSize),
    );
  }
  labelWidth = Math.ceil(labelWidth) + 24;
  const valueWidth = Math.max(120, innerWidth - labelWidth);
  const renameLabelWidth = Math.max(
    88,
    estimateTextWidth(PROFILE_RENAME_LABEL, valueFontSize) + 44,
  );
  const nicknameValueWidth = Math.max(80, valueWidth - renameLabelWidth - 8);

  const footnoteLines = wrapTextLines(
    view.privacyFootnote,
    footnoteFontSize,
    innerWidth,
    3,
  );
  const noticeLines =
    input.notice && input.notice.message.length > 0
      ? wrapTextLines(input.notice.message, noticeFontSize, innerWidth, 2)
      : [];
  const noticeColor =
    input.notice === null || input.notice === undefined
      ? null
      : input.notice.tone === "success"
        ? token(theme, "sem/success")
        : input.notice.tone === "failure"
          ? token(theme, "sem/danger")
          : token(theme, "text/secondary");

  const statRows: Array<{
    id: string;
    label: string;
    value: string;
    fontSize: number;
    lineHeight: number;
    maxLines: number;
  }> = [
    {
      id: "stats",
      label: "战绩",
      value: `${view.matchesPlayed} 局 / ${view.wins} 胜 / 胜率 ${view.winRateText}`,
      fontSize: valueFontSize,
      lineHeight: valueLineHeight,
      maxLines: 2,
    },
    {
      id: "rank",
      label: "段位",
      value: view.rankText,
      fontSize: valueFontSize,
      lineHeight: valueLineHeight,
      maxLines: 1,
    },
    {
      id: "progress",
      label: "解锁进度",
      value: formatProgressText(view),
      fontSize: valueFontSize,
      lineHeight: valueValueLineHeightFallback(theme),
      maxLines: 2,
    },
    {
      id: "player-id",
      label: "玩家 ID",
      value: view.playerId,
      fontSize: microFontSize,
      lineHeight: microLineHeight,
      maxLines: 2,
    },
  ];

  const resolvedRows = statRows.map((row) => {
    const lines = wrapTextLines(row.value, row.fontSize, valueWidth, row.maxLines);
    const rectHeight = Math.max(
      40,
      lines.length * row.lineHeight + 10,
    );
    return { ...row, lines, rectHeight };
  });

  const heightWithoutRows =
    padding +
    titleRowHeight +
    8 +
    avatarRowHeight +
    blockGap +
    nicknameRowHeight +
    blockGap +
    1 +
    blockGap;
  let rowsHeight = 0;
  for (let index = 0; index < resolvedRows.length; index += 1) {
    rowsHeight += resolvedRows[index].rectHeight;
    if (index < resolvedRows.length - 1) rowsHeight += rowGap;
  }
  const heightAfterRows =
    rowsHeight +
    blockGap +
    1 +
    blockGap +
    88 +
    blockGap +
    footnoteLines.length * footnoteLineHeight +
    blockGap +
    (noticeLines.length > 0
      ? noticeLines.length * noticeLineHeight + blockGap
      : 0) +
    88 +
    padding;
  const cardHeight = heightWithoutRows + heightAfterRows;
  const minY = safeTop + 4;
  const maxY = Math.max(minY, logicalHeight - safeBottom - 4 - cardHeight);
  const cardY = Math.min(Math.max(minY, Math.round((logicalHeight - cardHeight) / 2)), maxY);
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const innerX = cardX + padding;
  let cursorY = cardY + padding;

  const closeIconHitRect: Rect = Object.freeze({
    x: cardX + width - padding - PROFILE_CLOSE_ICON_HIT + 12,
    y: cursorY,
    width: PROFILE_CLOSE_ICON_HIT,
    height: PROFILE_CLOSE_ICON_HIT,
  });
  const closeIconVisualSize = PROFILE_CLOSE_ICON_VISUAL;
  const closeIconVisualRect: Rect = Object.freeze({
    x: closeIconHitRect.x + (PROFILE_CLOSE_ICON_HIT - closeIconVisualSize) / 2,
    y: closeIconHitRect.y + (PROFILE_CLOSE_ICON_HIT - closeIconVisualSize) / 2,
    width: closeIconVisualSize,
    height: closeIconVisualSize,
  });
  void closeIconVisualRect;
  const titleX = innerX;
  const titleY = cursorY + titleRowHeight / 2;
  cursorY += titleRowHeight + 8;

  const avatarRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY + Math.max(0, (avatarRowHeight - PROFILE_AVATAR_SIZE) / 2),
    width: PROFILE_AVATAR_SIZE,
    height: PROFILE_AVATAR_SIZE,
  });
  const nicknameX = innerX + PROFILE_AVATAR_SIZE + 18;
  const nicknameY = cursorY + Math.max(0, (avatarRowHeight - (nicknameLineHeight + levelLines.length * levelLineHeight)) / 2) + nicknameLineHeight / 2;
  const levelTop = cursorY + Math.max(0, (avatarRowHeight - (nicknameLineHeight + levelLines.length * levelLineHeight)) / 2) + nicknameLineHeight + 2;
  cursorY += avatarRowHeight + blockGap;

  const nicknameRowRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: nicknameRowHeight,
  });
  const renameButtonRect: Rect = Object.freeze({
    x: innerX + innerWidth - renameLabelWidth,
    y: cursorY + (nicknameRowHeight - Math.max(88, unitLineHeight(theme))) / 2,
    width: renameLabelWidth,
    height: Math.max(88, unitLineHeight(theme)),
  });
  const nicknameValueText = wrapTextLines(
    view.nickname,
    valueFontSize,
    nicknameValueWidth,
    1,
  )[0] ?? view.nickname;
  const nicknameLabelX = innerX + 4;
  const nicknameLabelY = cursorY + nicknameRowHeight / 2;
  const nicknameValueRightX = renameButtonRect.x - 12;
  const nicknameValueY = cursorY + nicknameRowHeight / 2;
  cursorY += nicknameRowHeight + blockGap;

  const dividerOne: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: 1,
  });
  cursorY += 1 + blockGap;

  const rows: ProfileValueRowLayout[] = [];
  for (let index = 0; index < resolvedRows.length; index += 1) {
    const row = resolvedRows[index];
    const firstValueLineHeight = row.lineHeight;
    const rect: Rect = Object.freeze({
      x: innerX,
      y: cursorY,
      width: innerWidth,
      height: row.rectHeight,
    });
    rows.push(
      Object.freeze({
        id: row.id,
        label: row.label,
        value: row.value,
        lines: Object.freeze(row.lines),
        fontSize: row.fontSize,
        lineHeight: row.lineHeight,
        rect,
        labelX: innerX + 4,
        labelY: cursorY + Math.max(20, rect.height / 2),
        valueRightX: innerX + innerWidth - 4,
        valueTop: cursorY + Math.max(4, (rect.height - row.lines.length * firstValueLineHeight) / 2),
      }),
    );
    cursorY += rect.height + (index < resolvedRows.length - 1 ? rowGap : 0);
  }
  cursorY += blockGap;

  const dividerTwo: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: 1,
  });
  cursorY += 1 + blockGap;

  const agreementRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: 88,
  });
  cursorY += 88 + blockGap;

  const footnoteTop = cursorY;
  cursorY += footnoteLines.length * footnoteLineHeight + blockGap;

  const noticeTop = cursorY;
  if (noticeLines.length > 0) {
    cursorY += noticeLines.length * noticeLineHeight + blockGap;
  }

  const closeButtonRect: Rect = Object.freeze({
    x: innerX,
    y: cursorY,
    width: innerWidth,
    height: 88,
  });

  return Object.freeze({
    view,
    safeTop,
    safeBottom,
    logicalHeight,
    cardRect,
    padding,
    title: PROFILE_TITLE,
    titleX,
    titleY,
    titleFontSize,
    closeIconRect: closeIconVisualRect,
    closeIconHitRect,
    avatarRect,
    avatarGlyph: view.avatarGlyph,
    avatarGlyphY: avatarRect.y + avatarRect.height / 2,
    avatarFontSize,
    nicknameX,
    nicknameY,
    nicknameFontSize,
    levelLines,
    levelX: nicknameX,
    levelTop,
    levelLineHeight,
    nicknameRowRect,
    nicknameLabelX,
    nicknameLabelY,
    nicknameLabelFontSize: labelFontSize,
    nicknameValueRightX,
    nicknameValueY,
    nicknameValueFontSize: valueFontSize,
    nicknameValueText,
    renameButtonRect,
    renameButtonLabel: PROFILE_RENAME_LABEL,
    dividers: Object.freeze([dividerOne, dividerTwo]),
    rows: Object.freeze(rows),
    agreementRect,
    agreementLabel: view.agreementText,
    footnoteTop,
    footnoteLines: Object.freeze(footnoteLines),
    footnoteFontSize,
    footnoteLineHeight,
    noticeLines: Object.freeze(noticeLines),
    noticeTop,
    noticeLineHeight,
    noticeColor,
    closeButtonRect,
    closeButtonLabel: PROFILE_CLOSE_LABEL,
  });
}

function valueValueLineHeightFallback(theme: UiTheme): number {
  return lineHeightFor(theme, theme.typography.body);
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
  const width = Math.min(620, LOGICAL_WIDTH - 48);
  const padding = 26;
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const innerWidth = width - padding * 2;
  const titleFontSize = theme.typography.h3;
  const titleLineHeight = lineHeightFor(theme, titleFontSize);
  const titleHeight = Math.max(64, titleLineHeight + 16);
  const currentFontSize = theme.typography.caption;
  const currentLineHeight = Math.round(currentFontSize * theme.lineHeight);
  const fieldHeight = 88;
  const fieldFontSize = theme.typography.body;
  const countFontSize = theme.typography.micro;
  const countLineHeight = Math.round(countFontSize * theme.lineHeight);
  const hintFontSize = theme.typography.micro;
  const hintLineHeight = Math.round(hintFontSize * theme.lineHeight);
  const hintLines = wrapTextLines(
    PROFILE_RENAME_HINT,
    hintFontSize,
    innerWidth,
    2,
  );
  const errorFontSize = theme.typography.caption;
  const errorLineHeight = Math.round(errorFontSize * theme.lineHeight);
  const errorLines = input.error
    ? wrapTextLines(input.error, errorFontSize, innerWidth, 2)
    : [];
  const buttonGap = 16;
  const buttonHeight = 88;
  const buttonWidth = (innerWidth - buttonGap) / 2;
  const cardHeight =
    padding +
    titleHeight +
    8 +
    currentLineHeight +
    12 +
    fieldHeight +
    6 +
    countLineHeight +
    10 +
    hintLines.length * hintLineHeight +
    (errorLines.length > 0 ? 10 + errorLines.length * errorLineHeight : 0) +
    24 +
    buttonHeight +
    padding;
  const cardY = Math.max(
    60,
    Math.round((logicalHeight - cardHeight) / 2),
  );
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const innerX = cardX + padding;
  let cursorY = cardY + padding;
  const titleY = cursorY + titleHeight / 2;
  cursorY += titleHeight + 8;
  const currentTop = cursorY;
  const currentText = wrapTextLines(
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
  cursorY += fieldHeight + 6;
  const countText = `${Array.from(input.draft).length}/${PROFILE_NICKNAME_MAX}`;
  const countRightX = innerX + innerWidth;
  const countY = cursorY + countLineHeight / 2;
  cursorY += countLineHeight + 10;
  const hintTop = cursorY;
  cursorY += hintLines.length * hintLineHeight;
  const errorTop = cursorY + 10;
  if (errorLines.length > 0) {
    cursorY += 10 + errorLines.length * errorLineHeight;
  }
  cursorY += 24;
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

  fillCircle(
    context,
    layout.avatarRect.x + layout.avatarRect.width / 2,
    layout.avatarRect.y + layout.avatarRect.height / 2,
    layout.avatarRect.width / 2,
    token(theme, "bg/raised"),
  );
  context.save();
  context.strokeStyle = token(theme, "line/strong");
  context.lineWidth = theme.stroke.l2;
  context.beginPath();
  context.arc(
    layout.avatarRect.x + layout.avatarRect.width / 2,
    layout.avatarRect.y + layout.avatarRect.height / 2,
    layout.avatarRect.width / 2 - context.lineWidth / 2,
    0,
    Math.PI * 2,
  );
  context.stroke();
  context.restore();
  drawText(
    context,
    layout.avatarGlyph,
    layout.avatarRect.x + layout.avatarRect.width / 2,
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
  drawText(context, layout.view.nickname, layout.nicknameX, layout.nicknameY, {
    size: layout.nicknameFontSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  layout.levelLines.forEach((line, index) => {
    drawText(
      context,
      line,
      layout.levelX,
      layout.levelTop + index * layout.levelLineHeight,
      {
        size: theme.typography.caption,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });

  drawText(context, "昵称", layout.nicknameLabelX, layout.nicknameLabelY, {
    size: layout.nicknameLabelFontSize,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  drawText(
    context,
    layout.nicknameValueText,
    layout.nicknameValueRightX,
    layout.nicknameValueY,
    {
      size: layout.nicknameValueFontSize,
      color: token(theme, "text/primary"),
      align: "right",
      baseline: "middle",
    },
  );
  drawButton(context, theme, {
    id: "profile-rename",
    rect: layout.renameButtonRect,
    label: layout.renameButtonLabel,
    variant: "secondary",
  });

  for (const divider of layout.dividers) {
    context.save();
    context.fillStyle = token(theme, "line/list");
    context.fillRect(divider.x, divider.y, divider.width, divider.height);
    context.restore();
  }

  for (const row of layout.rows) {
    drawText(context, row.label, row.labelX, row.labelY, {
      size: theme.typography.body,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
    row.lines.forEach((line, index) => {
      drawText(
        context,
        line,
        row.valueRightX,
        row.valueTop + index * row.lineHeight,
        {
          size: row.fontSize,
          color: token(theme, "text/primary"),
          align: "right",
          baseline: "top",
        },
      );
    });
  }

  fillRoundedRect(
    context,
    layout.agreementRect.x,
    layout.agreementRect.y,
    layout.agreementRect.width,
    layout.agreementRect.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    layout.agreementRect.x,
    layout.agreementRect.y,
    layout.agreementRect.width,
    layout.agreementRect.height,
    theme.radius.panel,
    token(theme, "line/soft"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.agreementLabel,
    layout.agreementRect.x + layout.agreementRect.width / 2,
    layout.agreementRect.y + layout.agreementRect.height / 2,
    {
      size: theme.typography.body,
      color: token(theme, "action/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  layout.footnoteLines.forEach((line, index) => {
    drawText(
      context,
      line,
      layout.cardRect.x + layout.padding,
      layout.footnoteTop + index * layout.footnoteLineHeight,
      {
        size: layout.footnoteFontSize,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "top",
      },
    );
  });

  if (layout.noticeColor) {
    layout.noticeLines.forEach((line, index) => {
      drawText(
        context,
        line,
        layout.cardRect.x + layout.padding,
        layout.noticeTop + index * layout.noticeLineHeight,
        {
          size: theme.typography.caption,
          color: layout.noticeColor as string,
          weight: "bold",
          align: "left",
          baseline: "top",
        },
      );
    });
  }

  drawButton(context, theme, {
    id: "profile-close-button",
    rect: layout.closeButtonRect,
    label: layout.closeButtonLabel,
    variant: "secondary",
  });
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
  fillRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    theme.radius.panel,
    token(theme, "action/primary"),
    theme.stroke.l1,
  );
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
      layout.cardRect.x + 26,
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
      layout.cardRect.x + 26,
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
  if (inside(layout.renameButtonRect, x, y)) {
    return Object.freeze({ kind: "rename" });
  }
  if (inside(layout.agreementRect, x, y)) {
    return Object.freeze({ kind: "agreement" });
  }
  if (inside(layout.closeButtonRect, x, y)) {
    return Object.freeze({ kind: "close-button" });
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
  let lastNotice: ProfileNotice | null = null;
  let entered = false;
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let inputRequestToken = 0;
  let inputRequestActive = false;

  const setRenameState = (next: ProfileRenameState): void => {
    if (renameState === next) return;
    renameState = next;
    options.onRenameStateChange?.(next);
  };

  const notify = (tone: ToastTone, message: string): void => {
    lastNotice = Object.freeze({ tone, message });
    options.onNotice?.(lastNotice);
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

  const buildState = (): ProfilePageState => {
    const view = currentView();
    return Object.freeze({
      pageId: PROFILE_PAGE_ID,
      screenId: PROFILE_SCREEN_ID,
      stateId: "OVL06-PR01",
      status: describeProfileState(view),
      view,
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

  const computeLayout = (view?: ProfileView): ProfileLayout =>
    computeProfileLayout(theme, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      view: view ?? currentView(),
      notice: null,
    });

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
      notify("info", PROFILE_KEYBOARD_UNAVAILABLE);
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
    setRenameState("editing");
    requestKeyboardInput();
    return true;
  };

  const setRenameDraft = (value: string): boolean => {
    if (!renameOpen) return false;
    renameDraft = typeof value === "string" ? value : "";
    if (renameError) renameError = null;
    if (renameState === "failure") setRenameState("editing");
    return true;
  };

  const cancelRename = (): boolean => {
    if (!renameOpen) return false;
    inputRequestToken += 1;
    inputRequestActive = false;
    renameOpen = false;
    renameDraft = "";
    renameError = null;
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
      if (result.reason === "duplicate") {
        inputRequestToken += 1;
        inputRequestActive = false;
        renameOpen = false;
        renameDraft = "";
        renameError = null;
        setRenameState("idle");
        return true;
      }
      renameError = result.message;
      setRenameState("failure");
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
    notify("success", `昵称已更新为“${result.nickname}”`);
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
      resolveSave();
    },
    onResume() {
      resolveSave();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const view = currentView();
      const layout = computeLayout(view);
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
      if (input.type !== "tap") return false;
      const layout = computeLayout();
      const hit = hitTestProfile(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "close-icon") return closeProfile("close-icon");
      if (hit.kind === "close-button") return closeProfile("close-button");
      if (hit.kind === "rename") return openRename();
      if (hit.kind === "agreement") {
        if (options.onOpenAgreement) {
          options.onOpenAgreement("agreement");
        } else {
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

export type { ProfileRenameReason };
export { PROFILE_LEVEL_PLACEHOLDER, PROFILE_AGREEMENT_TEXT };
