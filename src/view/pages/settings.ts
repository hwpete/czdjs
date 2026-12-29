import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { SaveStore } from "../../core/save/index.ts";
import type { SaveSettings } from "../../core/save/index.ts";
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SETTINGS_AUDIO_BACKGROUND_NOTE,
  SETTINGS_GROUPS as SETTINGS_GROUP_DEFINITIONS,
  SETTINGS_PAGE_ID,
  SETTINGS_PLACEHOLDER_TRAILING,
  SETTINGS_PROFILE_PENDING_NOTICE,
  SETTINGS_SCREEN_ID,
  SETTINGS_STATE_ID_IN_GAME,
  SETTINGS_STATE_ID_LOBBY,
  SETTINGS_STATUS_AGREEMENT_NOTICE,
  SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE,
  SETTINGS_STATUS_DEFAULT_NOTICE,
  SETTINGS_STATUS_DEGRADED_NOTICE,
  SETTINGS_STATUS_FEEDBACK_NOTICE,
  SETTINGS_STATUS_RESTORE_FAILURE_NOTICE,
  SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE,
  SETTINGS_STATUS_SAVE_FAILURE_NOTICE,
  SETTINGS_TITLE,
  commitPreferenceChange,
  commitRestoreDefaultPreferences,
  getSettingsRowDefinition,
  preferencesEqual,
  readSettingsPreferences,
  readSettingsPreferencesStrict,
  setPreferenceValue,
  type SettingsPreferenceKey,
  type SettingsPreferences,
  type SettingsRowId,
  type SettingsStoreLike,
} from "../../core/settings/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import {
  computeConfirmLayout,
  drawConfirmDialog,
  hitTestConfirm,
  type ConfirmLayout,
} from "./confirm.ts";
import {
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import { drawPressTint } from "../ui/button.ts";
import {
  drawUiIcon,
  drawUiNineSlice,
} from "../ui/assets.ts";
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
import type { UiTheme } from "../ui/tokens.ts";
import type { ToastTone } from "../ui/toast.ts";

export const SETTINGS_PAGE_ID_VALUE = SETTINGS_PAGE_ID;
export const SETTINGS_SCREEN = SETTINGS_SCREEN_ID;
export const SETTINGS_PAGE_TITLE = SETTINGS_TITLE;

export const SETTINGS_ROW_HEIGHT_VALUE = 88;
export const SETTINGS_GROUP_HEADER_HEIGHT = 44;
export const SETTINGS_DRAG_THRESHOLD = 12;
export const SETTINGS_ROW_PADDING_X = 24;
export const SETTINGS_TOGGLE_TRACK_WIDTH = 76;
export const SETTINGS_TOGGLE_TRACK_HEIGHT = 40;
export const SETTINGS_SEGMENT_WIDTH = 112;
export const SETTINGS_SEGMENT_VISUAL_HEIGHT = 56;
export const SETTINGS_SEGMENT_GAP = 8;
export const SETTINGS_SEGMENT_LABELS = Object.freeze({
  standard: "标准",
  reduced: "简化",
});
export const SETTINGS_NO_SAVE_DEGRADE_MESSAGE =
  "本地存档不可用，设置仅本次运行内生效";
export const SETTINGS_STATUS_HEIGHT_MIN = 56;
export const SETTINGS_GROUP_GAP = 12;
export const SETTINGS_PLACEHOLDER_ROW_IDS: readonly SettingsRowId[] =
  Object.freeze(["customer_service", "agreement", "feedback"]);

export type SettingsContext = "lobby" | "in_game";
export type SettingsCloseSource = "title" | "system";
export type SettingsStatusTone = "default" | "warning" | "success" | "failure";

export function resolveClientVersionLabel(
  clientVersion: string | null | undefined,
): string {
  if (typeof clientVersion !== "string") return "—";
  const trimmed = clientVersion.trim();
  if (trimmed.length === 0) return "—";
  return trimmed.startsWith("v") ? trimmed : `v${trimmed}`;
}

export interface SettingsNotice {
  readonly tone: ToastTone;
  readonly message: string;
}

export interface SettingsDegradeRecord {
  readonly capability: "storage" | "audio" | "vibration" | "entry";
  readonly operation: string;
  readonly code: string;
  readonly message: string;
  readonly at: number;
}

export interface SettingsAudioLike {
  setSettings(patch: { readonly music?: boolean; readonly sfx?: boolean }): void;
}

export interface SettingsVibrationLike {
  setEnabled(enabled: boolean): void;
}

export interface SettingsGroupLayout {
  readonly id: string;
  readonly label: string;
  readonly rect: Rect;
  readonly labelX: number;
  readonly labelY: number;
  readonly labelFontSize: number;
  readonly visible: boolean;
  readonly renderVisible: boolean;
}

export interface SettingsSegmentLayout {
  readonly value: boolean;
  readonly label: string;
  readonly hitRect: Rect;
  readonly visualRect: Rect;
  readonly selected: boolean;
}

export interface SettingsRowLayout {
  readonly id: SettingsRowId;
  readonly kind: "toggle" | "segmented" | "action" | "info";
  readonly label: string;
  readonly stateId: string;
  readonly rect: Rect;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly titleColor: string;
  readonly titleWeight: "normal" | "bold";
  readonly interactive: boolean;
  readonly visible: boolean;
  readonly renderVisible: boolean;
  readonly trailingText: string | null;
  readonly trailingX: number;
  readonly trailingY: number;
  readonly trailingFontSize: number;
  readonly trailingColor: string;
  readonly trailingWeight: "normal" | "bold";
  readonly placeholder: boolean;
  readonly switchTrackRect: Rect | null;
  readonly switchThumbRect: Rect | null;
  readonly switchOn: boolean | null;
  readonly switchStateLabel: string | null;
  readonly switchStateX: number;
  readonly switchStateY: number;
  readonly segments: readonly SettingsSegmentLayout[];
}

export interface SettingsTextItemLayout {
  readonly kind: "note" | "footnote";
  readonly groupId: string | null;
  readonly rect: Rect;
  readonly lines: readonly string[];
  readonly lineHeight: number;
  readonly fontSize: number;
  readonly visible: boolean;
  readonly renderVisible: boolean;
}

export interface SettingsCountdownLayout {
  readonly text: string;
  readonly seconds: number;
  readonly tone: "normal" | "danger";
  readonly x: number;
  readonly centerY: number;
  readonly fontSize: number;
  readonly color: string;
  readonly weight: "normal" | "bold";
  readonly width: number;
}

export interface SettingsStatusLineLayout {
  readonly rect: Rect;
  readonly text: string;
  readonly tone: SettingsStatusTone;
  readonly textX: number;
  readonly textY: number;
  readonly fontSize: number;
  readonly color: string;
  readonly weight: "normal" | "bold";
  readonly messageMaxWidth: number;
  readonly countdown: SettingsCountdownLayout | null;
}

export interface SettingsScrollbarLayout {
  readonly trackRect: Rect;
  readonly thumbRect: Rect;
}

export interface SettingsLayoutInput {
  readonly values: SettingsPreferences;
  readonly version?: string;
  readonly clientVersion?: string | null;
  readonly context?: SettingsContext;
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly scrollOffset?: number;
  readonly restoreConfirmOpen?: boolean;
  readonly statusMessage?: string;
  readonly statusTone?: SettingsStatusTone;
  readonly remainingSeconds?: number | null;
}

export interface SettingsLayout {
  readonly screenId: "SCR-10";
  readonly context: SettingsContext;
  readonly values: SettingsPreferences;
  readonly version: string;
  readonly clientVersion: string | null;
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly statusLine: SettingsStatusLineLayout;
  readonly viewportTop: number;
  readonly viewportBottom: number;
  readonly viewportHeight: number;
  readonly contentHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly groups: readonly SettingsGroupLayout[];
  readonly rows: readonly SettingsRowLayout[];
  readonly texts: readonly SettingsTextItemLayout[];
  readonly scrollbar: SettingsScrollbarLayout | null;
  readonly restoreConfirmOpen: boolean;
  readonly restoreConfirm: ConfirmLayout | null;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function fullyVisible(
  rect: Rect,
  top: number,
  bottom: number,
): boolean {
  return rect.y >= top - 0.01 && rect.y + rect.height <= bottom + 0.01;
}

function intersectsViewport(
  rect: Rect,
  top: number,
  bottom: number,
): boolean {
  return rect.y < bottom && rect.y + rect.height > top;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function toggleValueFor(
  values: SettingsPreferences,
  id: SettingsRowId,
): boolean | null {
  switch (id) {
    case "music":
      return values.music;
    case "sfx":
      return values.sfx;
    case "vibration":
      return values.vibration;
    case "large_text":
      return values.large_text;
    case "high_contrast":
      return values.high_contrast;
    case "motion":
      return values.reduced_effects;
    default:
      return null;
  }
}

function statusToneStyle(
  theme: UiTheme,
  tone: SettingsStatusTone,
): { color: string; weight: "normal" | "bold" } {
  switch (tone) {
    case "warning":
      return { color: token(theme, "sem/warning"), weight: "bold" };
    case "success":
      return { color: token(theme, "sem/success"), weight: "bold" };
    case "failure":
      return { color: token(theme, "sem/danger"), weight: "bold" };
    default:
      return { color: token(theme, "text/secondary"), weight: "normal" };
  }
}

function trailingFor(
  id: SettingsRowId,
  values: SettingsPreferences,
  clientVersion: string | null,
): string | null {
  switch (id) {
    case "music":
      return values.music ? "开" : "关";
    case "sfx":
      return values.sfx ? "开" : "关";
    case "vibration":
      return values.vibration ? "开" : "关";
    case "large_text":
      return values.large_text ? "开" : "关";
    case "high_contrast":
      return values.high_contrast ? "开" : "关";
    case "version":
      return resolveClientVersionLabel(clientVersion);
    case "motion":
      return null;
    case "restore_defaults":
      return null;
    case "customer_service":
    case "agreement":
    case "feedback":
      return SETTINGS_PLACEHOLDER_TRAILING;
    default:
      return "›";
  }
}

interface RawItem {
  readonly kind: "group" | "row" | "note" | "footnote";
  readonly y: number;
  readonly height: number;
  readonly groupId: string | null;
  readonly rowId: SettingsRowId | null;
  readonly lines: readonly string[];
}

function measureTextLines(
  text: string,
  theme: UiTheme,
  fontSize: number,
  maxWidth: number,
): { lines: readonly string[]; lineHeight: number } {
  const lineHeight = Math.round(fontSize * theme.lineHeight);
  return {
    lines: wrapTextLines(text, fontSize, maxWidth, 6),
    lineHeight,
  };
}

export function computeSettingsLayout(
  theme: UiTheme,
  input: SettingsLayoutInput,
): SettingsLayout {
  const values = input.values;
  const clientVersion =
    typeof input.clientVersion === "string" &&
    input.clientVersion.trim().length > 0
      ? input.clientVersion.trim()
      : null;
  const version = input.version ?? clientVersion ?? "";
  const context = input.context === "in_game" ? "in_game" : "lobby";
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: input.capsule,
    hasBack: true,
    title: SETTINGS_TITLE,
    centerTitle: true,
  });
  const captionFontSize = theme.typography.caption;
  const statusHeight = Math.max(
    SETTINGS_STATUS_HEIGHT_MIN,
    Math.round(captionFontSize * theme.lineHeight) + 24,
  );
  const statusRect: Rect = Object.freeze({
    x: 0,
    y: titleBar.totalHeight,
    width: LOGICAL_WIDTH,
    height: statusHeight,
  });
  const statusCenterY = statusRect.y + statusHeight / 2;
  const statusTone: SettingsStatusTone = input.statusTone ?? "default";
  const statusMessage = input.statusMessage ?? SETTINGS_STATUS_DEFAULT_NOTICE;
  const statusStyle = statusToneStyle(theme, statusTone);

  const rawRemaining = input.remainingSeconds;
  const countdownSeconds =
    context === "in_game" &&
    typeof rawRemaining === "number" &&
    Number.isFinite(rawRemaining)
      ? Math.max(0, Math.ceil(rawRemaining))
      : null;
  let countdown: SettingsCountdownLayout | null = null;
  if (countdownSeconds !== null) {
    const text = `剩 ${countdownSeconds} 秒`;
    const danger = countdownSeconds <= 5;
    countdown = Object.freeze({
      text,
      seconds: countdownSeconds,
      tone: danger ? "danger" : "normal",
      x: LOGICAL_WIDTH - SETTINGS_ROW_PADDING_X,
      centerY: statusCenterY,
      fontSize: captionFontSize,
      color: danger
        ? token(theme, "sem/danger")
        : token(theme, "text/secondary"),
      weight: danger ? "bold" : "normal",
      width: estimateTextWidth(text, captionFontSize),
    });
  }
  const messageMaxWidth = countdown
    ? LOGICAL_WIDTH -
      SETTINGS_ROW_PADDING_X -
      SETTINGS_ROW_PADDING_X -
      16 -
      countdown.width
    : LOGICAL_WIDTH - SETTINGS_ROW_PADDING_X * 2;
  const statusLine: SettingsStatusLineLayout = Object.freeze({
    rect: statusRect,
    text: statusMessage,
    tone: statusTone,
    textX: SETTINGS_ROW_PADDING_X,
    textY: statusCenterY,
    fontSize: captionFontSize,
    color: statusStyle.color,
    weight: statusStyle.weight,
    messageMaxWidth,
    countdown,
  });
  const viewportTop = titleBar.totalHeight + statusHeight;
  const viewportBottom = logicalHeight - safeBottom;
  const viewportHeight = Math.max(0, viewportBottom - viewportTop);
  const innerWidth = LOGICAL_WIDTH - SETTINGS_ROW_PADDING_X * 2;
  const groupFontSize = theme.typography.caption;
  const groupLineHeight = Math.round(groupFontSize * theme.lineHeight);
  const groupHeaderHeight = Math.max(
    SETTINGS_GROUP_HEADER_HEIGHT,
    groupLineHeight + 12,
  );
  const noteFontSize = theme.typography.caption;
  const rawItems: RawItem[] = [];
  let cursorY = viewportTop + 8;
  const contentStart = cursorY;

  let groupIndex = 0;
  for (const group of SETTINGS_GROUP_DEFINITIONS) {
    if (groupIndex > 0) {
      cursorY += SETTINGS_GROUP_GAP;
    }
    groupIndex += 1;
    rawItems.push({
      kind: "group",
      y: cursorY,
      height: groupHeaderHeight,
      groupId: group.id,
      rowId: null,
      lines: [group.label],
    });
    cursorY += groupHeaderHeight;
    if (group.note) {
      const measured = measureTextLines(
        group.note,
        theme,
        noteFontSize,
        innerWidth - 8,
      );
      const noteHeight = measured.lines.length * measured.lineHeight + 24;
      rawItems.push({
        kind: "note",
        y: cursorY,
        height: noteHeight,
        groupId: group.id,
        rowId: null,
        lines: measured.lines,
      });
      cursorY += noteHeight;
    }
    for (const row of group.rows) {
      rawItems.push({
        kind: "row",
        y: cursorY,
        height: SETTINGS_ROW_HEIGHT_VALUE,
        groupId: group.id,
        rowId: row.id,
        lines: [row.label],
      });
      cursorY += SETTINGS_ROW_HEIGHT_VALUE;
    }
  }

  const footnoteFontSize = theme.typography.micro;
  const footnoteMeasured = measureTextLines(
    SETTINGS_AUDIO_BACKGROUND_NOTE,
    theme,
    footnoteFontSize,
    innerWidth - 8,
  );
  cursorY += 16;
  const footnoteHeight =
    footnoteMeasured.lines.length * footnoteMeasured.lineHeight + 20;
  rawItems.push({
    kind: "footnote",
    y: cursorY,
    height: footnoteHeight,
    groupId: null,
    rowId: null,
    lines: footnoteMeasured.lines,
  });
  cursorY += footnoteHeight + 24;
  const contentHeight = cursorY - contentStart;
  const maxScroll = Math.max(0, contentHeight - viewportHeight);
  const scrollOffset = clamp(input.scrollOffset ?? 0, 0, maxScroll);
  const offset = scrollOffset;

  const groups: SettingsGroupLayout[] = [];
  const rows: SettingsRowLayout[] = [];
  const texts: SettingsTextItemLayout[] = [];
  const segmentTotalWidth =
    SETTINGS_SEGMENT_WIDTH * 2 + SETTINGS_SEGMENT_GAP;
  const segmentStartX =
    LOGICAL_WIDTH - SETTINGS_ROW_PADDING_X - segmentTotalWidth;

  for (const item of rawItems) {
    const screenY = item.y - offset;
    if (item.kind === "group") {
      const rect: Rect = Object.freeze({
        x: 0,
        y: screenY,
        width: LOGICAL_WIDTH,
        height: item.height,
      });
      groups.push(
        Object.freeze({
          id: item.groupId ?? "",
          label: item.lines[0] ?? "",
          rect,
          labelX: SETTINGS_ROW_PADDING_X,
          labelY: screenY + item.height / 2,
          labelFontSize: groupFontSize,
          visible: fullyVisible(rect, viewportTop, viewportBottom),
          renderVisible: intersectsViewport(rect, viewportTop, viewportBottom),
        }),
      );
      continue;
    }
    if (item.kind === "note" || item.kind === "footnote") {
      const rect: Rect = Object.freeze({
        x: 0,
        y: screenY,
        width: LOGICAL_WIDTH,
        height: item.height,
      });
      const fontSize =
        item.kind === "note" ? noteFontSize : footnoteFontSize;
      const lineHeight =
        item.kind === "note"
          ? Math.round(noteFontSize * theme.lineHeight)
          : footnoteMeasured.lineHeight;
      texts.push(
        Object.freeze({
          kind: item.kind,
          groupId: item.groupId,
          rect,
          lines: Object.freeze([...item.lines]),
          lineHeight,
          fontSize,
          visible: fullyVisible(rect, viewportTop, viewportBottom),
          renderVisible: intersectsViewport(rect, viewportTop, viewportBottom),
        }),
      );
      continue;
    }
    if (item.kind !== "row" || item.rowId === null) {
      continue;
    }
    const definition = getSettingsRowDefinition(item.rowId);
    const rect: Rect = Object.freeze({
      x: 0,
      y: screenY,
      width: LOGICAL_WIDTH,
      height: item.height,
    });
    const titleX = SETTINGS_ROW_PADDING_X;
    const titleY = screenY + item.height / 2;
    const titleFontSize = theme.typography.body;
    const isRestoreDefault = item.rowId === "restore_defaults";
    const titleColor = isRestoreDefault
      ? token(theme, "sem/danger")
      : token(theme, "text/primary");
    const titleWeight: "normal" | "bold" = isRestoreDefault ? "bold" : "normal";
    const isPlaceholder = SETTINGS_PLACEHOLDER_ROW_IDS.includes(item.rowId);
    const trailingText = trailingFor(item.rowId, values, clientVersion);
    const trailingFontSize = isPlaceholder
      ? theme.typography.caption
      : definition.kind === "action"
        ? theme.typography.h3
        : theme.typography.body;
    const trailingColor = token(theme, "text/secondary");
    const trailingWeight: "normal" | "bold" =
      definition.kind === "action" && !isPlaceholder ? "bold" : "normal";
    let switchTrackRect: Rect | null = null;
    let switchThumbRect: Rect | null = null;
    let switchOn: boolean | null = null;
    let switchStateLabel: string | null = null;
    let switchStateX = 0;
    const switchStateY = screenY + item.height / 2;
    const segments: SettingsSegmentLayout[] = [];
    if (definition.kind === "toggle") {
      const on = toggleValueFor(values, item.rowId);
      switchOn = on;
      switchStateLabel = on ? "开" : "关";
      const trackX =
        LOGICAL_WIDTH -
        SETTINGS_ROW_PADDING_X -
        SETTINGS_TOGGLE_TRACK_WIDTH;
      const trackY =
        screenY +
        (item.height - SETTINGS_TOGGLE_TRACK_HEIGHT) / 2;
      switchTrackRect = Object.freeze({
        x: trackX,
        y: trackY,
        width: SETTINGS_TOGGLE_TRACK_WIDTH,
        height: SETTINGS_TOGGLE_TRACK_HEIGHT,
      });
      const knobRadius = SETTINGS_TOGGLE_TRACK_HEIGHT / 2 - 4;
      const knobCx = on
        ? trackX + SETTINGS_TOGGLE_TRACK_WIDTH - SETTINGS_TOGGLE_TRACK_HEIGHT / 2
        : trackX + SETTINGS_TOGGLE_TRACK_HEIGHT / 2;
      switchThumbRect = Object.freeze({
        x: knobCx - knobRadius,
        y: trackY + SETTINGS_TOGGLE_TRACK_HEIGHT / 2 - knobRadius,
        width: knobRadius * 2,
        height: knobRadius * 2,
      });
      switchStateX = trackX - 12;
    } else if (definition.kind === "segmented") {
      const reduced = values.reduced_effects === true;
      const valuesList: readonly { value: boolean; label: string }[] = [
        { value: false, label: SETTINGS_SEGMENT_LABELS.standard },
        { value: true, label: SETTINGS_SEGMENT_LABELS.reduced },
      ];
      valuesList.forEach((entry, index) => {
        const visualX = segmentStartX + index * (SETTINGS_SEGMENT_WIDTH + SETTINGS_SEGMENT_GAP);
        const visualRect: Rect = Object.freeze({
          x: visualX,
          y:
            screenY +
            (item.height - SETTINGS_SEGMENT_VISUAL_HEIGHT) / 2,
          width: SETTINGS_SEGMENT_WIDTH,
          height: SETTINGS_SEGMENT_VISUAL_HEIGHT,
        });
        const hitWidth = SETTINGS_SEGMENT_WIDTH + SETTINGS_SEGMENT_GAP / 2;
        const hitRect: Rect = Object.freeze({
          x: visualX - (index === 0 ? 4 : 0),
          y: screenY,
          width: hitWidth + 4,
          height: item.height,
        });
        segments.push(
          Object.freeze({
            value: entry.value,
            label: entry.label,
            hitRect,
            visualRect,
            selected: entry.value === reduced,
          }),
        );
      });
    }
    const interactive =
      definition.kind !== "info" && fullyVisible(rect, viewportTop, viewportBottom);
    rows.push(
      Object.freeze({
        id: item.rowId,
        kind: definition.kind,
        label: definition.label,
        stateId: definition.stateId,
        rect,
        titleX,
        titleY,
        titleFontSize,
        titleColor,
        titleWeight,
        interactive,
        visible: fullyVisible(rect, viewportTop, viewportBottom),
        renderVisible: intersectsViewport(rect, viewportTop, viewportBottom),
        trailingText,
        trailingX: LOGICAL_WIDTH - SETTINGS_ROW_PADDING_X,
        trailingY: titleY,
        trailingFontSize,
        trailingColor,
        trailingWeight,
        placeholder: isPlaceholder,
        switchTrackRect,
        switchThumbRect,
        switchOn,
        switchStateLabel,
        switchStateX,
        switchStateY,
        segments: Object.freeze(segments),
      }),
    );
  }

  let scrollbar: SettingsScrollbarLayout | null = null;
  if (maxScroll > 0 && viewportHeight > 0) {
    const trackWidth = 6;
    const trackX = LOGICAL_WIDTH - trackWidth - 6;
    const trackRect: Rect = Object.freeze({
      x: trackX,
      y: viewportTop + 6,
      width: trackWidth,
      height: Math.max(0, viewportHeight - 12),
    });
    const thumbHeight = Math.max(
      48,
      Math.round((trackRect.height * viewportHeight) / contentHeight),
    );
    const thumbTravel = Math.max(0, trackRect.height - thumbHeight);
    const thumbY =
      trackRect.y +
      (maxScroll > 0 ? Math.round((thumbTravel * scrollOffset) / maxScroll) : 0);
    const thumbRect: Rect = Object.freeze({
      x: trackRect.x,
      y: thumbY,
      width: trackRect.width,
      height: Math.min(trackRect.height, thumbHeight),
    });
    scrollbar = Object.freeze({ trackRect, thumbRect });
  }

  const restoreConfirmOpen = input.restoreConfirmOpen === true;
  const restoreConfirm = restoreConfirmOpen
    ? computeConfirmLayout(theme, "restore-defaults", {
        safeTop,
        safeBottom,
        logicalHeight,
      })
    : null;

  return Object.freeze({
    screenId: "SCR-10",
    context,
    values,
    version,
    clientVersion,
    logicalHeight,
    titleBar,
    statusLine,
    viewportTop,
    viewportBottom,
    viewportHeight,
    contentHeight,
    maxScroll,
    scrollOffset,
    groups: Object.freeze(groups),
    rows: Object.freeze(rows),
    texts: Object.freeze(texts),
    scrollbar,
    restoreConfirmOpen,
    restoreConfirm,
  });
}

export type SettingsHit =
  | { readonly kind: "back" }
  | { readonly kind: "row"; readonly id: SettingsRowId }
  | { readonly kind: "segment"; readonly id: "motion"; readonly value: boolean }
  | { readonly kind: "confirm-confirm" }
  | { readonly kind: "confirm-cancel" }
  | { readonly kind: "confirm-mask" };

export function hitTestSettings(
  layout: SettingsLayout,
  x: number,
  y: number,
): SettingsHit | null {
  if (layout.restoreConfirm) {
    const hit = hitTestConfirm(layout.restoreConfirm, x, y);
    if (hit === "confirm") return Object.freeze({ kind: "confirm-confirm" });
    if (hit === "cancel") return Object.freeze({ kind: "confirm-cancel" });
    if (hit === "mask") return Object.freeze({ kind: "confirm-mask" });
    return null;
  }
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return Object.freeze({ kind: "back" });
  }
  if (
    y < layout.viewportTop ||
    y > layout.viewportBottom
  ) {
    return null;
  }
  for (const row of layout.rows) {
    if (!row.visible || !row.interactive) continue;
    if (!inside(row.rect, x, y)) continue;
    if (row.kind === "segmented") {
      for (const segment of row.segments) {
        if (inside(segment.hitRect, x, y)) {
          return Object.freeze({
            kind: "segment" as const,
            id: "motion" as const,
            value: segment.value,
          });
        }
      }
      return null;
    }
    return Object.freeze({ kind: "row" as const, id: row.id });
  }
  return null;
}

function settingsActionIconFor(row: SettingsRowLayout): string | null {
  switch (row.id) {
    case "music":
    case "sfx":
      return "ico_action_sound";
    case "vibration":
      return "ico_action_vibrate";
    case "motion":
      return "ico_action_reduced_motion";
    case "large_text":
      return "ico_action_large_text";
    case "high_contrast":
      return "ico_action_high_contrast";
    case "customer_service":
    case "feedback":
      return "ico_action_support";
    case "agreement":
    case "version":
      return "ico_action_info";
    case "restore_defaults":
      return "ico_action_reset";
    default:
      return null;
  }
}

export function drawSettings(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: SettingsLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const clipContext = context as {
    rect?: (x: number, y: number, width: number, height: number) => void;
    clip?: () => void;
  };
  const canClip =
    typeof clipContext.rect === "function" &&
    typeof clipContext.clip === "function";
  if (canClip) {
    context.save();
    context.beginPath();
    clipContext.rect?.(
      0,
      layout.viewportTop,
      LOGICAL_WIDTH,
      layout.viewportHeight,
    );
    clipContext.clip?.();
  }
  try {
    for (const group of layout.groups) {
      if (!group.renderVisible) continue;
      drawText(context, group.label, group.labelX, group.labelY, {
        size: group.labelFontSize,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
      });
    }

    for (const textItem of layout.texts) {
      if (!textItem.renderVisible) continue;
      const color =
        textItem.kind === "footnote"
          ? token(theme, "text/secondary")
          : token(theme, "text/secondary");
      textItem.lines.forEach((line, index) => {
        drawText(
          context,
          line,
          SETTINGS_ROW_PADDING_X + 4,
          textItem.rect.y +
            (textItem.kind === "note" ? 12 : 10) +
            index * textItem.lineHeight,
          {
            size: textItem.fontSize,
            color,
            align: "left",
            baseline: "top",
          },
        );
      });
    }

    for (const row of layout.rows) {
      if (!row.renderVisible) continue;
      context.save();
      context.fillStyle = token(theme, "bg/raised");
      context.fillRect(row.rect.x, row.rect.y, row.rect.width, row.rect.height);
      context.fillStyle = token(theme, "line/list");
      context.fillRect(row.rect.x, row.rect.y + row.rect.height - 1, row.rect.width, 1);
      context.restore();
      if (row.kind !== "info" && row.kind !== "segmented") {
        drawPressTint(context, theme, row.rect, 0);
      }

      const actionIcon = settingsActionIconFor(row);
      const iconShown =
        actionIcon !== null && row.kind !== "segmented";
      if (actionIcon && iconShown) {
        drawUiIcon(
          context,
          "ico_action_family",
          actionIcon,
          row.titleX + 16,
          row.rect.y + row.rect.height / 2,
          30,
          row.interactive ? 1 : 0.55,
        );
      }
      drawText(
        context,
        row.label,
        row.titleX + (iconShown ? 42 : 0),
        row.titleY,
        {
        size: row.titleFontSize,
        color: row.titleColor,
        weight: row.titleWeight,
          align: "left",
          baseline: "middle",
        },
      );

      if (row.kind === "toggle" && row.switchTrackRect && row.switchThumbRect) {
        const track = row.switchTrackRect;
        const thumb = row.switchThumbRect;
        if (row.switchStateLabel) {
          drawText(
            context,
            row.switchStateLabel,
            row.switchStateX,
            row.switchStateY,
            {
              size: theme.typography.caption,
              color: row.switchOn
                ? token(theme, "sem/success")
                : token(theme, "text/secondary"),
              weight: "bold",
              align: "right",
              baseline: "middle",
            },
          );
        }
        const switchSkinned = drawUiNineSlice(
          context,
          "comp_switch_toggle",
          !row.interactive ? "disabled" : row.switchOn ? "on" : "off",
          track,
        );
        if (!switchSkinned) {
          fillRoundedRect(
            context,
            track.x,
            track.y,
            track.width,
            track.height,
            theme.radius.pill,
            row.switchOn
              ? token(theme, "action/primary")
              : token(theme, "bg/raised2"),
          );
          strokeRoundedRect(
            context,
            track.x,
            track.y,
            track.width,
            track.height,
            theme.radius.pill,
            token(theme, "line/strong"),
            theme.stroke.l1,
          );
          fillCircle(
            context,
            thumb.x + thumb.width / 2,
            thumb.y + thumb.height / 2,
            thumb.width / 2,
            row.switchOn
              ? token(theme, "text/on-primary")
              : token(theme, "bg/base"),
          );
        }
      } else if (row.kind === "segmented") {
        const firstSegment = row.segments[0]?.visualRect ?? null;
        const lastSegment = row.segments[row.segments.length - 1]?.visualRect ?? null;
        const secondSelected = row.segments.some(
          (segment, index) => index > 0 && segment.selected,
        );
        const segmentSkinned =
          firstSegment && lastSegment
            ? drawUiNineSlice(
                context,
                "comp_tab_segment",
                secondSelected ? "segment_focus" : "segment",
                {
                  x: firstSegment.x,
                  y: firstSegment.y,
                  width: lastSegment.x + lastSegment.width - firstSegment.x,
                  height: firstSegment.height,
                },
              )
            : false;
        for (const segment of row.segments) {
          const visual = segment.visualRect;
          if (!segmentSkinned) {
            fillRoundedRect(
              context,
              visual.x,
              visual.y,
              visual.width,
              visual.height,
              theme.radius.button,
              segment.selected
                ? token(theme, "action/primary")
                : token(theme, "bg/raised2"),
            );
            strokeRoundedRect(
              context,
              visual.x,
              visual.y,
              visual.width,
              visual.height,
              theme.radius.button,
              segment.selected
                ? token(theme, "action/primary")
                : token(theme, "line/strong"),
              segment.selected ? theme.stroke.selected : theme.stroke.l1,
            );
            drawPressTint(context, theme, visual, theme.radius.button);
          }
          drawText(
            context,
            segment.label,
            visual.x + visual.width / 2,
            visual.y + visual.height / 2,
            {
              size: theme.typography.caption,
              color: segmentSkinned
                ? segment.selected
                  ? "#F9E487"
                  : "#F1ECFA"
                : segment.selected
                  ? token(theme, "text/on-primary")
                  : token(theme, "text/primary"),
              weight: segment.selected ? "bold" : "normal",
              align: "center",
              baseline: "middle",
            },
          );
        }
      } else if (row.trailingText) {
        drawText(
          context,
          row.trailingText,
          row.trailingX,
          row.trailingY,
          {
            size: row.trailingFontSize,
            color: row.trailingColor,
            weight: row.trailingWeight,
            align: "right",
            baseline: "middle",
          },
        );
      }
    }

    if (layout.scrollbar) {
      const { trackRect, thumbRect } = layout.scrollbar;
      fillRoundedRect(
        context,
        trackRect.x,
        trackRect.y,
        trackRect.width,
        trackRect.height,
        theme.radius.pill,
        token(theme, "bg/raised2"),
      );
      fillRoundedRect(
        context,
        thumbRect.x,
        thumbRect.y,
        thumbRect.width,
        thumbRect.height,
        theme.radius.pill,
        token(theme, "line/strong"),
      );
    }
  } finally {
    if (canClip) {
      context.restore();
    }
  }

  const statusLine = layout.statusLine;
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(
    statusLine.rect.x,
    statusLine.rect.y,
    statusLine.rect.width,
    statusLine.rect.height,
  );
  context.fillStyle = token(theme, "line/list");
  context.fillRect(
    statusLine.rect.x,
    statusLine.rect.y + statusLine.rect.height - 1,
    statusLine.rect.width,
    1,
  );
  drawText(context, statusLine.text, statusLine.textX, statusLine.textY, {
    size: statusLine.fontSize,
    color: statusLine.color,
    weight: statusLine.weight,
    align: "left",
    baseline: "middle",
  });
  if (statusLine.countdown) {
    drawText(
      context,
      statusLine.countdown.text,
      statusLine.countdown.x,
      statusLine.countdown.centerY,
      {
        size: statusLine.countdown.fontSize,
        color: statusLine.countdown.color,
        weight: statusLine.countdown.weight,
        align: "right",
        baseline: "middle",
      },
    );
  }
  context.restore();

  if (layout.viewportBottom < layout.logicalHeight) {
    context.save();
    context.fillStyle = token(theme, "bg/base");
    context.fillRect(
      0,
      layout.viewportBottom,
      LOGICAL_WIDTH,
      layout.logicalHeight - layout.viewportBottom,
    );
    context.restore();
  }

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: true,
    title: SETTINGS_TITLE,
    centerTitle: true,
  });

  if (layout.restoreConfirm) {
    drawConfirmDialog(context, theme, layout.restoreConfirm);
  }
}

export interface SettingsPageState {
  readonly screenId: "SCR-10";
  readonly pageId: "SCR-10";
  readonly stateId: string;
  readonly context: SettingsContext;
  readonly inGame: boolean;
  readonly countdownPaused: false;
  readonly remainingSeconds: number | null;
  readonly values: SettingsPreferences;
  readonly preferences: SettingsPreferences;
  readonly version: string;
  readonly clientVersion: string | null;
  readonly statusMessage: string;
  readonly statusTone: SettingsStatusTone;
  readonly helpSeen: boolean;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly restoreConfirmOpen: boolean;
  readonly persistence: "save" | "memory";
  readonly preferencesChanged: number;
  readonly lastAction: string | null;
  readonly lastNotice: SettingsNotice | null;
  readonly degradeRecords: readonly SettingsDegradeRecord[];
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface SettingsPageOptions {
  readonly saveStore?: SettingsStoreLike | SaveStore | null;
  readonly initialPreferences?: Partial<SettingsPreferences>;
  readonly preferences?: Partial<SettingsPreferences>;
  readonly clientVersion?: string | null;
  readonly context?: SettingsContext;
  readonly systemInfo?: PlatformSystemInfo;
  readonly audioService?: SettingsAudioLike | null;
  readonly vibrationService?: SettingsVibrationLike | null;
  readonly now?: () => number;
  readonly remainingSeconds?: () => number;
  readonly onPreferencesChange?: (
    preferences: SettingsPreferences,
    theme: UiTheme,
  ) => void;
  readonly onNotice?: (notice: SettingsNotice) => void;
  readonly onDegrade?: (record: SettingsDegradeRecord) => void;
  readonly onOpenCustomerService?: () => void;
  readonly onOpenAgreement?: () => void;
  readonly onOpenProfile?: () => void;
  readonly onOpenFeedback?: () => void;
  readonly onOpenHelp?: () => void;
  readonly onBackRequested?: (
    source: SettingsCloseSource,
    state: SettingsPageState,
  ) => void;
  readonly onClosed?: (
    source: SettingsCloseSource,
    state: SettingsPageState,
  ) => void;
}

export interface SettingsPage extends Page {
  getState(): SettingsPageState;
  getPreferences(): SettingsPreferences;
  getTheme(): UiTheme;
  setPreference(key: SettingsPreferenceKey, value: boolean): boolean;
  togglePreference(key: SettingsPreferenceKey): boolean;
  requestRestoreDefaults(): boolean;
  restoreDefaults(): boolean;
  cancelRestoreDefaults(): boolean;
  setScrollOffset(offset: number): number;
  scrollBy(delta: number): number;
  refresh(): void;
  close(source?: SettingsCloseSource): boolean;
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

function themeFor(preferences: SettingsPreferences): UiTheme {
  return createTheme({
    largeText: preferences.large_text,
    highContrast: preferences.high_contrast,
    reducedMotion: preferences.reduced_effects,
  });
}

export function createSettingsPage(
  options: SettingsPageOptions = {},
): SettingsPage {
  const now = options.now ?? Date.now;
  const context: SettingsContext =
    options.context === "in_game" ? "in_game" : "lobby";
  const inGame = context === "in_game";
  const store = options.saveStore ?? null;
  const clientVersion =
    typeof options.clientVersion === "string" &&
    options.clientVersion.trim().length > 0
      ? options.clientVersion.trim()
      : null;
  const legacyVersion = clientVersion ?? "";
  let preferences: SettingsPreferences = readSettingsPreferences(
    options.initialPreferences ?? options.preferences ?? null,
  );
  interface StatusFeedback {
    readonly tone: SettingsStatusTone;
    readonly message: string;
  }
  let statusFeedback: StatusFeedback | null = null;
  let helpSeen = false;
  let persistence: "save" | "memory" = "memory";
  let degradeRecords: SettingsDegradeRecord[] = [];
  let lastAction: string | null = null;
  let lastNotice: SettingsNotice | null = null;
  let preferencesChanged = 0;
  let restoreConfirmOpen = false;
  let scrollOffset = 0;
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let entered = false;
  let dragged = false;
  let suppressNextTap = false;
  let dragStartY = 0;
  let dragStartOffset = 0;
  let dragging = false;
  let missingStoreRecorded = false;

  const recordDegrade = (
    capability: SettingsDegradeRecord["capability"],
    operation: string,
    code: string,
    message: string,
  ): SettingsDegradeRecord => {
    const record: SettingsDegradeRecord = Object.freeze({
      capability,
      operation,
      code,
      message,
      at: now(),
    });
    degradeRecords = [...degradeRecords, record];
    options.onDegrade?.(record);
    return record;
  };

  const notify = (tone: ToastTone, message: string): SettingsNotice => {
    lastNotice = Object.freeze({ tone, message });
    options.onNotice?.(lastNotice);
    return lastNotice;
  };

  const syncMetaFromSave = (save: {
    readonly settings?: unknown;
  }): void => {
    const settings = save.settings as
      | { version?: unknown; help_seen?: unknown; feedback?: unknown }
      | undefined;
    if (settings && typeof settings.help_seen === "boolean") {
      helpSeen = settings.help_seen;
    }
  };

  const resolveSave = (): void => {
    if (!store) {
      if (!missingStoreRecorded) {
        missingStoreRecorded = true;
        recordDegrade(
          "storage",
          "settings.load",
          "storage_unavailable",
          SETTINGS_NO_SAVE_DEGRADE_MESSAGE,
        );
      }
      persistence = "memory";
      return;
    }
    let state = store.getState();
    if (!state && typeof store.load === "function") {
      const loaded = store.load();
      if (loaded && loaded.ok) {
        state = store.getState();
      } else {
        persistence = "memory";
        recordDegrade(
          "storage",
          "settings.load",
          (loaded && typeof loaded.code === "string" && loaded.code) ||
            "storage_failed",
          (loaded && typeof loaded.message === "string" && loaded.message) ||
            "本地存档读取失败，设置仅本次运行内生效",
        );
        return;
      }
    }
    if (!state) {
      persistence = "memory";
      if (!missingStoreRecorded) {
        missingStoreRecorded = true;
        recordDegrade(
          "storage",
          "settings.load",
          "storage_unavailable",
          SETTINGS_NO_SAVE_DEGRADE_MESSAGE,
        );
      }
      return;
    }
    persistence = "save";
    try {
      preferences = readSettingsPreferencesStrict(
        (state.save.settings ?? {}) as SaveSettings,
      );
    } catch {
      preferences = readSettingsPreferences(
        (state.save.settings ?? null) as Partial<SaveSettings>,
      );
    }
    syncMetaFromSave(state.save);
  };

  const getTheme = (): UiTheme => themeFor(preferences);

  const syncServices = (): void => {
    // Synced on enter and after every effective change; failures are recorded.
    if (options.audioService) {
      try {
        options.audioService.setSettings({
          music: preferences.music,
          sfx: preferences.sfx,
        });
      } catch (error) {
        recordDegrade(
          "audio",
          "audio.setSettings",
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    if (options.vibrationService) {
      try {
        options.vibrationService.setEnabled(preferences.vibration);
      } catch (error) {
        recordDegrade(
          "vibration",
          "vibration.setEnabled",
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
  };

  const emitPreferencesChange = (): void => {
    options.onPreferencesChange?.(preferences, getTheme());
  };

  const resolveStatus = (): StatusFeedback => {
    if (statusFeedback) return statusFeedback;
    if (persistence === "memory") {
      return {
        tone: "failure",
        message: SETTINGS_STATUS_DEGRADED_NOTICE,
      };
    }
    return {
      tone: "default",
      message: SETTINGS_STATUS_DEFAULT_NOTICE,
    };
  };

  const readRemainingSeconds = (): number | null =>
    typeof options.remainingSeconds === "function"
      ? options.remainingSeconds()
      : null;

  const buildLayout = (
    offset = scrollOffset,
    confirmOpen = restoreConfirmOpen,
  ): SettingsLayout => {
    const status = resolveStatus();
    return computeSettingsLayout(getTheme(), {
      values: preferences,
      version: legacyVersion,
      clientVersion,
      context,
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      scrollOffset: offset,
      restoreConfirmOpen: confirmOpen,
      statusMessage: status.message,
      statusTone: status.tone,
      remainingSeconds: readRemainingSeconds(),
    });
  };

  const buildState = (layout?: SettingsLayout): SettingsPageState => {
    const current = layout ?? buildLayout();
    const remainingSeconds =
      typeof options.remainingSeconds === "function"
        ? options.remainingSeconds()
        : null;
    const status = current.statusLine;
    return Object.freeze({
      screenId: "SCR-10",
      pageId: "SCR-10",
      stateId: inGame ? SETTINGS_STATE_ID_IN_GAME : SETTINGS_STATE_ID_LOBBY,
      context,
      inGame,
      countdownPaused: false as const,
      remainingSeconds,
      values: preferences,
      preferences,
      version: legacyVersion,
      clientVersion,
      statusMessage: status.text,
      statusTone: status.tone,
      helpSeen,
      scrollOffset: current.scrollOffset,
      maxScroll: current.maxScroll,
      restoreConfirmOpen,
      persistence,
      preferencesChanged,
      lastAction,
      lastNotice,
      degradeRecords: Object.freeze([...degradeRecords]),
      entered,
      safeArea,
    });
  };

  const setScrollOffset = (offset: number): number => {
    const base = buildLayout(0, false);
    const next = clamp(offset, 0, base.maxScroll);
    scrollOffset = next;
    return next;
  };

  const recordMemoryDegrade = (operation: string): void => {
    recordDegrade(
      "storage",
      operation,
      "storage_unavailable",
      SETTINGS_NO_SAVE_DEGRADE_MESSAGE,
    );
  };

  const applyPreferences = (
    next: SettingsPreferences,
    changed: boolean,
  ): void => {
    preferences = next;
    if (changed) {
      preferencesChanged += 1;
      syncServices();
      emitPreferencesChange();
    }
  };

  const setPreference = (
    key: SettingsPreferenceKey,
    value: boolean,
  ): boolean => {
    const next = setPreferenceValue(preferences, key, value);
    if (preferencesEqual(next, preferences)) {
      return true;
    }
    lastAction = `set:${key}=${value ? "on" : "off"}`;
    if (persistence === "save" && store) {
      const result = commitPreferenceChange(store, preferences, key, value, {
        now,
      });
      if (!result.ok) {
        recordDegrade(
          "storage",
          result.degrade.operation,
          result.code,
          result.message,
        );
        statusFeedback = {
          tone: "failure",
          message: SETTINGS_STATUS_SAVE_FAILURE_NOTICE,
        };
        notify("failure", SETTINGS_STATUS_SAVE_FAILURE_NOTICE);
        return false;
      }
      statusFeedback = null;
      syncMetaFromSave(result.save);
      applyPreferences(result.preferences, result.changed);
      return true;
    }
    recordMemoryDegrade(`settings.${key}`);
    statusFeedback = null;
    applyPreferences(next, true);
    return true;
  };

  const togglePreference = (key: SettingsPreferenceKey): boolean =>
    setPreference(key, !preferences[key]);

  const requestRestoreDefaults = (): boolean => {
    if (restoreConfirmOpen) return false;
    restoreConfirmOpen = true;
    lastAction = "request-restore-defaults";
    return true;
  };

  const cancelRestoreDefaults = (): boolean => {
    if (!restoreConfirmOpen) return false;
    restoreConfirmOpen = false;
    lastAction = "cancel-restore-defaults";
    return true;
  };

  const restoreDefaults = (): boolean => {
    restoreConfirmOpen = false;
    lastAction = "restore-defaults";
    if (persistence === "save" && store) {
      const result = commitRestoreDefaultPreferences(store, { now });
      if (!result.ok) {
        recordDegrade(
          "storage",
          result.degrade.operation,
          result.code,
          result.message,
        );
        statusFeedback = {
          tone: "failure",
          message: SETTINGS_STATUS_RESTORE_FAILURE_NOTICE,
        };
        notify("failure", SETTINGS_STATUS_RESTORE_FAILURE_NOTICE);
        return false;
      }
      syncMetaFromSave(result.save);
      const changed = !preferencesEqual(preferences, result.preferences);
      applyPreferences(result.preferences, changed);
      const base = buildLayout(0, false);
      scrollOffset = clamp(scrollOffset, 0, base.maxScroll);
      statusFeedback = {
        tone: "success",
        message: SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE,
      };
      notify("success", SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
      return true;
    }
    recordMemoryDegrade("settings.restore_defaults");
    const changed = !preferencesEqual(preferences, DEFAULT_SETTINGS_PREFERENCES);
    applyPreferences(DEFAULT_SETTINGS_PREFERENCES, changed);
    const base = buildLayout(0, false);
    scrollOffset = clamp(scrollOffset, 0, base.maxScroll);
    statusFeedback = {
      tone: "success",
      message: SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE,
    };
    notify("success", SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
    return true;
  };

  const openEntry = (
    operation: string,
    handler: (() => void) | undefined,
    pendingMessage: string,
  ): void => {
    lastAction = `open:${operation}`;
    if (!handler) {
      statusFeedback = { tone: "warning", message: pendingMessage };
      notify("info", pendingMessage);
      return;
    }
    try {
      handler();
    } catch (error) {
      recordDegrade(
        "entry",
        operation,
        "failed",
        error instanceof Error ? error.message : String(error),
      );
      statusFeedback = {
        tone: "failure",
        message: "入口打开失败，请稍后重试",
      };
      notify("failure", "入口打开失败，请稍后重试");
    }
  };

  const rowAction = (id: SettingsRowId): void => {
    switch (id) {
      case "restore_defaults":
        requestRestoreDefaults();
        return;
      case "customer_service":
        openEntry(
          "customer_service",
          options.onOpenCustomerService,
          SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE,
        );
        return;
      case "agreement":
        openEntry(
          "agreement",
          options.onOpenAgreement,
          SETTINGS_STATUS_AGREEMENT_NOTICE,
        );
        return;
      case "feedback":
        openEntry(
          "feedback",
          options.onOpenFeedback,
          SETTINGS_STATUS_FEEDBACK_NOTICE,
        );
        return;
      case "profile":
        openEntry(
          "profile",
          options.onOpenProfile,
          SETTINGS_PROFILE_PENDING_NOTICE,
        );
        return;
      case "music":
        togglePreference("music");
        return;
      case "sfx":
        togglePreference("sfx");
        return;
      case "vibration":
        togglePreference("vibration");
        return;
      case "large_text":
        togglePreference("large_text");
        return;
      case "high_contrast":
        togglePreference("high_contrast");
        return;
      case "motion":
      case "version":
      default:
        return;
    }
  };

  const close = (
    source: SettingsCloseSource = "system",
  ): boolean => {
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

  const applyScroll = (nextOffset: number): void => {
    scrollOffset = setScrollOffset(nextOffset);
  };

  resolveSave();
  syncServices();
  statusFeedback = null;

  const page: SettingsPage = {
    id: SETTINGS_PAGE_ID,
    onEnter() {
      entered = true;
      statusFeedback = null;
      resolveSave();
      syncServices();
      emitPreferencesChange();
    },
    onResume() {
      emitPreferencesChange();
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = buildLayout();
      drawSettings(frame.context, getTheme(), layout);
    },
    onInput(input: TouchInput) {
      const layout = buildLayout();
      if (input.type === "start") {
        suppressNextTap = false;
        dragged = false;
        if (restoreConfirmOpen) return true;
        if (
          input.y >= layout.viewportTop &&
          input.y <= layout.viewportBottom
        ) {
          dragging = true;
          dragStartY = input.y;
          dragStartOffset = scrollOffset;
        }
        return false;
      }
      if (input.type === "move") {
        if (dragging && !restoreConfirmOpen) {
          const delta = dragStartY - input.y;
          if (Math.abs(delta) > SETTINGS_DRAG_THRESHOLD) {
            dragged = true;
          }
          if (dragged) {
            applyScroll(dragStartOffset + delta);
          }
          return true;
        }
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        if (dragging) {
          if (dragged) {
            suppressNextTap = true;
          }
          dragging = false;
        }
        return false;
      }
      if (input.type !== "tap") {
        return false;
      }
      if (suppressNextTap) {
        suppressNextTap = false;
        return true;
      }
      const hit = hitTestSettings(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.kind === "back") {
        return close("title");
      }
      if (hit.kind === "confirm-confirm") {
        return restoreDefaults();
      }
      if (hit.kind === "confirm-cancel" || hit.kind === "confirm-mask") {
        return cancelRestoreDefaults();
      }
      if (hit.kind === "segment") {
        lastAction = `segment:motion=${hit.value ? "reduced" : "standard"}`;
        return setPreference("reduced_effects", hit.value);
      }
      if (hit.kind === "row") {
        rowAction(hit.id);
        return true;
      }
      return false;
    },
    handleBack() {
      if (restoreConfirmOpen) {
        cancelRestoreDefaults();
        return true;
      }
      return close("system");
    },
    getState() {
      return buildState();
    },
    getPreferences() {
      return preferences;
    },
    getTheme,
    setPreference,
    togglePreference,
    requestRestoreDefaults,
    restoreDefaults,
    cancelRestoreDefaults,
    setScrollOffset(offset) {
      lastAction = "scroll";
      return setScrollOffset(offset);
    },
    scrollBy(delta) {
      lastAction = "scroll";
      applyScroll(scrollOffset + delta);
      return scrollOffset;
    },
    refresh() {
      resolveSave();
      syncServices();
      emitPreferencesChange();
    },
    close,
  };
  return page;
}

export interface OpenSettingsPageOptions
  extends Omit<SettingsPageOptions, "onNotice" | "onBackRequested"> {
  readonly onBack?: (
    source: SettingsCloseSource,
    state: SettingsPageState,
  ) => void;
}

export function openSettingsPage(
  app: AppShell,
  options: OpenSettingsPageOptions = {},
): SettingsPage {
  let page: SettingsPage;
  page = createSettingsPage({
    ...options,
    onBackRequested(source, state) {
      const current = app.getState().currentPageId;
      if (current !== SETTINGS_PAGE_ID) return;
      app.popPage();
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}

