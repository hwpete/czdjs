import type { AppShell } from "../../app/index.ts";
import type { Overlay, RenderContext, TouchInput } from "../../app/types.ts";
import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import { drawUiNineSlice } from "../ui/assets.ts";
import type { ButtonVariant } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { OVERLAY_MASK_ALPHA, token } from "../ui/tokens.ts";
import type { UiTheme } from "../ui/tokens.ts";

export type ConfirmTone = "default" | "danger";
export type ConfirmFocus = "cancel" | "confirm";
export type ConfirmActionId = "cancel" | "confirm";
export type ConfirmResolveKind = "confirm" | "cancel";
export type ConfirmCancelReason = "cancel" | "mask" | "back" | "dismiss";
export type ConfirmScreenId = "SCR-13" | "OVL-04";

export interface ConfirmSceneDefinition {
  readonly id: string;
  readonly screenId: ConfirmScreenId;
  readonly stateId: string;
  readonly name: string;
  readonly caseId: string;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly tone: ConfirmTone;
  readonly defaultAction: ConfirmFocus;
  readonly dismissible: boolean;
  readonly showCountdown: boolean;
}

export const CONFIRM_DEFAULT_CONFIRM_LABEL = "确认";
export const CONFIRM_DEFAULT_CANCEL_LABEL = "取消";

export const CONFIRM_SCENE_DEFINITIONS: Readonly<
  Record<string, ConfirmSceneDefinition>
> = Object.freeze({
  "SCR13-E01": Object.freeze({
    id: "SCR13-E01",
    screenId: "SCR-13",
    stateId: "SCR13-E01",
    name: "退出/离局确认 · 退出AI局",
    caseId: "UI-AC-47;UI-AC-40;UI-AC-50;UI-AC-105",
    title: "退出本局？",
    message:
      "本局将结束：无奖励、不计战绩、掉局不掉碎片、不清养成；本轮操作不再结算。",
    confirmLabel: "退出并结算",
    cancelLabel: "继续对局",
    tone: "danger",
    defaultAction: "cancel",
    dismissible: true,
    showCountdown: true,
  }),
  "quit-game": Object.freeze({
    id: "quit-game",
    screenId: "OVL-04",
    stateId: "OVL04-QUIT",
    name: "退出游戏确认（复用 SCR-13 危险确认结构）",
    caseId: "UI-AC-110;UI-AC-50;UI-AC-105",
    title: "退出游戏？",
    message: "将返回系统桌面；本地养成、碎片与战绩已保留。",
    confirmLabel: "退出游戏",
    cancelLabel: "继续游戏",
    tone: "danger",
    defaultAction: "cancel",
    dismissible: true,
    showCountdown: false,
  }),
  "cancel-match": Object.freeze({
    id: "cancel-match",
    screenId: "OVL-04",
    stateId: "SCR04-M05",
    name: "取消匹配确认（SCR-04c，非危险语气）",
    caseId: "UI-AC-112;UI-AC-50;UI-AC-105",
    title: "取消匹配？",
    message: "取消后返回主界面，不扣资源、不计败绩；可随时重新开始匹配。",
    confirmLabel: "取消并返回主界面",
    cancelLabel: "继续匹配",
    tone: "default",
    defaultAction: "cancel",
    dismissible: true,
    showCountdown: false,
  }),
  "restore-defaults": Object.freeze({
    id: "restore-defaults",
    screenId: "OVL-04",
    stateId: "OVL04-RESTORE",
    name: "恢复默认设置确认",
    caseId: "UI-AC-50;UI-AC-61;UI-AC-64;UI-AC-105",
    title: "恢复默认设置？",
    message:
      "仅重置音乐、音效、振动、动效、大字与高对比偏好；不清除养成、碎片与战绩。",
    confirmLabel: "恢复默认",
    cancelLabel: "取消",
    tone: "default",
    defaultAction: "cancel",
    dismissible: true,
    showCountdown: false,
  }),
  "clear-save": Object.freeze({
    id: "clear-save",
    screenId: "OVL-04",
    stateId: "OVL04-CLEAR",
    name: "清除存档确认",
    caseId: "TC-SAVE-06;UI-AC-50;UI-AC-105",
    title: "清除存档？",
    message:
      "将清除局外进度、碎片、战绩与首胜标记，并重建默认档案；此操作不可恢复。",
    confirmLabel: "清除存档",
    cancelLabel: "取消",
    tone: "danger",
    defaultAction: "cancel",
    dismissible: true,
    showCountdown: false,
  }),
});

export const CONFIRM_SCENE_ORDER: readonly string[] = Object.freeze([
  "SCR13-E01",
  "quit-game",
  "cancel-match",
  "restore-defaults",
  "clear-save",
]);

export interface ConfirmSceneInput {
  readonly id?: string;
  readonly screenId?: ConfirmScreenId;
  readonly stateId?: string;
  readonly name?: string;
  readonly caseId?: string;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: ConfirmTone;
  readonly defaultAction?: ConfirmFocus;
  readonly dismissible?: boolean;
  readonly showCountdown?: boolean;
}

function requireText(value: string, field: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new TypeError(`confirm scene ${field} must be a non-empty string`);
  }
  return trimmed;
}

export function createConfirmScene(
  input: ConfirmSceneInput,
): ConfirmSceneDefinition {
  const id = input.id?.trim() || `confirm-${input.title.trim() || "dialog"}`;
  const tone: ConfirmTone = input.tone === "danger" ? "danger" : "default";
  const defaultAction: ConfirmFocus =
    input.defaultAction === "confirm" ? "confirm" : "cancel";
  const confirmLabel = requireText(
    input.confirmLabel ?? CONFIRM_DEFAULT_CONFIRM_LABEL,
    "confirmLabel",
  );
  const cancelLabel = requireText(
    input.cancelLabel ?? CONFIRM_DEFAULT_CANCEL_LABEL,
    "cancelLabel",
  );
  return Object.freeze({
    id,
    screenId: input.screenId ?? "OVL-04",
    stateId: input.stateId ?? id,
    name: input.name ?? "通用二次确认",
    caseId: input.caseId ?? "UI-AC-50;UI-AC-105",
    title: requireText(input.title, "title"),
    message: requireText(input.message, "message"),
    confirmLabel,
    cancelLabel,
    tone,
    defaultAction,
    dismissible: input.dismissible !== false,
    showCountdown: input.showCountdown === true,
  });
}

export function getConfirmScene(
  sceneOrId: ConfirmSceneDefinition | string,
): ConfirmSceneDefinition {
  if (typeof sceneOrId !== "string") {
    return sceneOrId;
  }
  const scene = CONFIRM_SCENE_DEFINITIONS[sceneOrId];
  if (!scene) {
    throw new RangeError(`unknown confirm scene: ${sceneOrId}`);
  }
  return scene;
}

export interface ConfirmLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly remainingSeconds?: number | null;
}

export interface ConfirmLayout {
  readonly scene: ConfirmSceneDefinition;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly countdownRect: Rect | null;
  readonly countdownLabel: string | null;
  readonly countdownFontSize: number;
  readonly countdownUrgent: boolean;
  readonly cardRect: Rect;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly titleLineHeight: number;
  readonly titleLines: readonly string[];
  readonly messageY: number;
  readonly messageFontSize: number;
  readonly messageLineHeight: number;
  readonly messageLines: readonly string[];
  readonly cancelRect: Rect;
  readonly confirmRect: Rect;
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly cancelVariant: ButtonVariant;
  readonly confirmVariant: ButtonVariant;
  readonly cancelFocused: boolean;
  readonly confirmFocused: boolean;
}

const CARD_MAX_WIDTH = 590;
const CARD_PADDING = 32;
const TITLE_MESSAGE_GAP = 16;
const MESSAGE_ACTION_GAP = 28;
const ACTION_GAP = 16;
const COUNTDOWN_GAP = 16;
const EDGE_MARGIN = 16;
const MAX_TITLE_LINES = 2;
const MAX_MESSAGE_LINES = 4;

function clampSeconds(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.ceil(value));
}

export function computeConfirmLayout(
  theme: UiTheme,
  sceneOrId: ConfirmSceneDefinition | string,
  options: ConfirmLayoutOptions = {},
): ConfirmLayout {
  const scene = getConfirmScene(sceneOrId);
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const contentTop = safeTop;
  const contentBottom = logicalHeight - safeBottom;
  const cardWidth = Math.min(
    CARD_MAX_WIDTH,
    LOGICAL_WIDTH - theme.layout.pagePadding * 2,
  );
  const cardX = (LOGICAL_WIDTH - cardWidth) / 2;
  const innerWidth = cardWidth - CARD_PADDING * 2;
  const buttonHeight = theme.layout.modalButtonHeight;
  const buttonWidth = (innerWidth - ACTION_GAP) / 2;

  const titleFontSize = theme.typography.h2;
  const titleLineHeight = Math.round(titleFontSize * theme.lineHeight);
  const messageFontSize = theme.typography.body;
  const messageLineHeight = Math.round(messageFontSize * theme.lineHeight);
  const titleLines = wrapTextLines(
    scene.title,
    titleFontSize,
    innerWidth,
    MAX_TITLE_LINES,
  );
  const messageLines = wrapTextLines(
    scene.message,
    messageFontSize,
    innerWidth,
    MAX_MESSAGE_LINES,
  );

  const showCountdown =
    scene.showCountdown &&
    typeof options.remainingSeconds === "number" &&
    Number.isFinite(options.remainingSeconds);
  const countdownFontSize = theme.typography.caption;
  const countdownSeconds = showCountdown
    ? clampSeconds(options.remainingSeconds as number)
    : null;
  const countdownLabel =
    countdownSeconds === null ? null : `剩余 ${countdownSeconds}s`;
  const countdownHeight = Math.max(44, Math.round(countdownFontSize * 1.8));
  const countdownWidth = countdownLabel
    ? Math.min(
        innerWidth,
        Math.ceil(estimateTextWidth(countdownLabel, countdownFontSize) + 40),
      )
    : 0;
  const countdownBlock = showCountdown ? countdownHeight + COUNTDOWN_GAP : 0;

  const titleBlock = titleLines.length * titleLineHeight;
  const messageBlock = messageLines.length * messageLineHeight;
  const cardHeight =
    CARD_PADDING +
    titleBlock +
    TITLE_MESSAGE_GAP +
    messageBlock +
    MESSAGE_ACTION_GAP +
    buttonHeight +
    CARD_PADDING;
  const totalHeight = countdownBlock + cardHeight;

  const availableHeight = contentBottom - contentTop;
  const centeredTop =
    contentTop + Math.round((availableHeight - totalHeight) / 2);
  const blockTop = Math.max(contentTop + EDGE_MARGIN, centeredTop);
  const cardY = blockTop + countdownBlock;

  const countdownRect: Rect | null = showCountdown
    ? Object.freeze({
        x: (LOGICAL_WIDTH - countdownWidth) / 2,
        y: blockTop,
        width: countdownWidth,
        height: countdownHeight,
      })
    : null;
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width: cardWidth,
    height: cardHeight,
  });
  const titleY = cardY + CARD_PADDING;
  const messageY = titleY + titleBlock + TITLE_MESSAGE_GAP;
  const buttonY = cardY + cardHeight - CARD_PADDING - buttonHeight;
  const cancelRect: Rect = Object.freeze({
    x: cardX + CARD_PADDING,
    y: buttonY,
    width: buttonWidth,
    height: buttonHeight,
  });
  const confirmRect: Rect = Object.freeze({
    x: cardX + CARD_PADDING + buttonWidth + ACTION_GAP,
    y: buttonY,
    width: buttonWidth,
    height: buttonHeight,
  });
  const cancelFocused = scene.defaultAction === "cancel";
  const confirmFocused = scene.defaultAction === "confirm";

  return Object.freeze({
    scene,
    safeTop,
    safeBottom,
    logicalHeight,
    countdownRect,
    countdownLabel,
    countdownFontSize,
    countdownUrgent: countdownSeconds !== null && countdownSeconds <= 5,
    cardRect,
    titleY,
    titleFontSize,
    titleLineHeight,
    titleLines: Object.freeze(titleLines),
    messageY,
    messageFontSize,
    messageLineHeight,
    messageLines: Object.freeze(messageLines),
    cancelRect,
    confirmRect,
    cancelLabel: scene.cancelLabel,
    confirmLabel: scene.confirmLabel,
    cancelVariant: "secondary",
    confirmVariant: scene.tone === "danger" ? "danger" : "primary",
    cancelFocused,
    confirmFocused,
  });
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function drawConfirmDialog(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ConfirmLayout,
): void {
  context.save();
  context.globalAlpha = OVERLAY_MASK_ALPHA;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  if (layout.countdownRect && layout.countdownLabel) {
    const chip = layout.countdownRect;
    fillRoundedRect(
      context,
      chip.x,
      chip.y,
      chip.width,
      chip.height,
      theme.radius.pill,
      token(theme, "sem/danger"),
    );
    strokeRoundedRect(
      context,
      chip.x,
      chip.y,
      chip.width,
      chip.height,
      theme.radius.pill,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    drawText(
      context,
      layout.countdownLabel,
      chip.x + chip.width / 2,
      chip.y + chip.height / 2,
      {
        size: layout.countdownFontSize,
        color: token(theme, "text/on-primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  const card = layout.cardRect;
  const modalVariant =
    layout.scene.id === "quit-game"
      ? "exit"
      : layout.scene.id === "cancel-match"
        ? "cancel_match"
        : layout.scene.id === "restore-defaults" || layout.scene.id === "clear-save"
          ? "reset_default"
          : "unlock_reference";
  const cardSkinned = drawUiNineSlice(
    context,
    "comp_modal_confirm",
    modalVariant,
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

  for (let index = 0; index < layout.titleLines.length; index += 1) {
    drawText(
      context,
      layout.titleLines[index],
      LOGICAL_WIDTH / 2,
      layout.titleY + index * layout.titleLineHeight,
      {
        size: layout.titleFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
        family: "serif",
      },
    );
  }
  for (let index = 0; index < layout.messageLines.length; index += 1) {
    drawText(
      context,
      layout.messageLines[index],
      LOGICAL_WIDTH / 2,
      layout.messageY + index * layout.messageLineHeight,
      {
        size: layout.messageFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }

  drawButton(context, theme, {
    id: `${layout.scene.id}-cancel`,
    rect: layout.cancelRect,
    label: layout.cancelLabel,
    variant: layout.cancelVariant,
    state: layout.cancelFocused ? "focused" : "normal",
  });
  drawButton(context, theme, {
    id: `${layout.scene.id}-confirm`,
    rect: layout.confirmRect,
    label: layout.confirmLabel,
    variant: layout.confirmVariant,
    state: layout.confirmFocused ? "focused" : "normal",
  });
}

export function hitTestConfirm(
  layout: ConfirmLayout,
  x: number,
  y: number,
): ConfirmActionId | "mask" | null {
  if (
    hitTestButton(
      {
        id: `${layout.scene.id}-confirm`,
        rect: layout.confirmRect,
        label: layout.confirmLabel,
        variant: layout.confirmVariant,
      },
      x,
      y,
    )
  ) {
    return "confirm";
  }
  if (
    hitTestButton(
      {
        id: `${layout.scene.id}-cancel`,
        rect: layout.cancelRect,
        label: layout.cancelLabel,
        variant: layout.cancelVariant,
      },
      x,
      y,
    )
  ) {
    return "cancel";
  }
  if (!inside(layout.cardRect, x, y)) {
    return "mask";
  }
  return null;
}

export interface ConfirmResolveEvent {
  readonly sceneId: string;
  readonly screenId: ConfirmScreenId;
  readonly stateId: string;
  readonly kind: ConfirmResolveKind;
  readonly reason: ConfirmResolveKind | ConfirmCancelReason;
  readonly actionId: ConfirmActionId;
  readonly label: string;
}

export interface ConfirmDialogOptions {
  readonly remainingSeconds?: () => number | undefined;
  readonly onConfirm?: () => void;
  readonly onCancel?: (reason: ConfirmCancelReason) => void;
  readonly onResolve?: (event: ConfirmResolveEvent) => void;
}

export interface ConfirmDialogState {
  readonly sceneId: string;
  readonly screenId: ConfirmScreenId;
  readonly stateId: string;
  readonly name: string;
  readonly title: string;
  readonly message: string;
  readonly settled: boolean;
  readonly outcomeKind: ConfirmResolveKind | null;
  readonly outcomeReason: ConfirmResolveKind | ConfirmCancelReason | null;
  readonly confirmCalls: number;
  readonly cancelCalls: number;
  readonly countdownLabel: string | null;
  readonly countdownUrgent: boolean;
}

export interface ConfirmDialogOverlay extends Overlay {
  readonly scene: ConfirmSceneDefinition;
  readonly theme: UiTheme;
  isSettled(): boolean;
  getOutcome(): ConfirmResolveEvent | null;
  getState(): ConfirmDialogState;
}

interface InternalConfirmOptions extends ConfirmDialogOptions {
  readonly autoClose?: () => void;
}

export function createConfirmDialogOverlay(
  theme: UiTheme,
  sceneOrId: ConfirmSceneDefinition | string,
  options: ConfirmDialogOptions & { readonly autoClose?: () => void } = {},
): ConfirmDialogOverlay {
  const scene = getConfirmScene(sceneOrId);
  const internal = options as InternalConfirmOptions;
  let settled = false;
  let outcome: ConfirmResolveEvent | null = null;
  let confirmCalls = 0;
  let cancelCalls = 0;
  let lastLayout: ConfirmLayout | null = null;

  const settle = (
    kind: ConfirmResolveKind,
    reason: ConfirmResolveKind | ConfirmCancelReason,
  ): void => {
    if (settled) {
      return;
    }
    settled = true;
    const label = kind === "confirm" ? scene.confirmLabel : scene.cancelLabel;
    const event: ConfirmResolveEvent = Object.freeze({
      sceneId: scene.id,
      screenId: scene.screenId,
      stateId: scene.stateId,
      kind,
      reason,
      actionId: kind,
      label,
    });
    outcome = event;
    if (kind === "confirm") {
      confirmCalls += 1;
      options.onConfirm?.();
    } else {
      cancelCalls += 1;
      options.onCancel?.(reason as ConfirmCancelReason);
    }
    options.onResolve?.(event);
    internal.autoClose?.();
  };

  const overlay: ConfirmDialogOverlay = {
    id: `confirm:${scene.id}`,
    modal: true,
    dismissible: scene.dismissible,
    scene,
    theme,
    isSettled() {
      return settled;
    },
    getOutcome() {
      return outcome;
    },
    getState() {
      return Object.freeze({
        sceneId: scene.id,
        screenId: scene.screenId,
        stateId: scene.stateId,
        name: scene.name,
        title: scene.title,
        message: scene.message,
        settled,
        outcomeKind: outcome?.kind ?? null,
        outcomeReason: outcome?.reason ?? null,
        confirmCalls,
        cancelCalls,
        countdownLabel: lastLayout?.countdownLabel ?? null,
        countdownUrgent: lastLayout?.countdownUrgent ?? false,
      });
    },
    render(frame: RenderContext) {
      const remainingSeconds = options.remainingSeconds?.();
      lastLayout = computeConfirmLayout(theme, scene, {
        remainingSeconds: remainingSeconds ?? null,
        logicalHeight: frame.logicalHeight,
      });
      drawConfirmDialog(frame.context, theme, lastLayout);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return true;
      }
      const layout =
        lastLayout ??
        computeConfirmLayout(theme, scene, {
          remainingSeconds: options.remainingSeconds?.() ?? null,
        });
      const hit = hitTestConfirm(layout, input.x, input.y);
      if (hit === "confirm") {
        settle("confirm", "confirm");
      } else if (hit === "cancel") {
        settle("cancel", "cancel");
      } else if (hit === "mask" && scene.dismissible) {
        settle("cancel", "mask");
      }
      return true;
    },
    handleBack() {
      if (scene.dismissible) {
        settle("cancel", "back");
      }
      return true;
    },
    onClose() {
      if (!settled) {
        settle("cancel", "dismiss");
      }
    },
  };
  return overlay;
}

export function openConfirmScene(
  app: AppShell,
  theme: UiTheme,
  sceneOrId: ConfirmSceneDefinition | string,
  options: ConfirmDialogOptions = {},
): ConfirmDialogOverlay {
  let overlay: ConfirmDialogOverlay;
  const closeIfTop = (): void => {
    const overlays = app.getState().overlays;
    if (overlays[overlays.length - 1] === overlay.id) {
      app.closeOverlay();
    }
  };
  overlay = createConfirmDialogOverlay(theme, sceneOrId, {
    ...options,
    autoClose: closeIfTop,
  });
  app.openOverlay(overlay);
  return overlay;
}

export function openExitConfirm(
  app: AppShell,
  theme: UiTheme,
  options: ConfirmDialogOptions = {},
): ConfirmDialogOverlay {
  return openConfirmScene(app, theme, "SCR13-E01", options);
}

export function openQuitGameConfirm(
  app: AppShell,
  theme: UiTheme,
  options: ConfirmDialogOptions = {},
): ConfirmDialogOverlay {
  return openConfirmScene(app, theme, "quit-game", options);
}

export function openRestoreDefaultsConfirm(
  app: AppShell,
  theme: UiTheme,
  options: ConfirmDialogOptions = {},
): ConfirmDialogOverlay {
  return openConfirmScene(app, theme, "restore-defaults", options);
}

export function openClearSaveConfirm(
  app: AppShell,
  theme: UiTheme,
  options: ConfirmDialogOptions = {},
): ConfirmDialogOverlay {
  return openConfirmScene(app, theme, "clear-save", options);
}
