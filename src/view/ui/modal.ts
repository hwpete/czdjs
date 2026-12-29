import type { AppShell } from "../../app/index.ts";
import type { Overlay, RenderContext, TouchInput } from "../../app/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawUiNineSlice } from "./assets.ts";
import { drawButton } from "./button.ts";
import {
  drawText,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "./draw.ts";
import type { Rect } from "./nine-slice.ts";
import {
  OVERLAY_MASK_ALPHA,
  token,
} from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export type ConfirmTone = "default" | "danger";

export interface ConfirmOverlayOptions {
  readonly id?: string;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: ConfirmTone;
  readonly dismissible?: boolean;
  readonly defaultAction?: "confirm" | "cancel";
  readonly onConfirm?: () => void;
  readonly onCancel?: () => void;
  readonly onDismiss?: () => void;
}

export interface ConfirmLayout {
  readonly cardRect: Rect;
  readonly titleY: number;
  readonly messageLines: readonly string[];
  readonly messageY: number;
  readonly lineHeight: number;
  readonly cancelRect: Rect;
  readonly confirmRect: Rect;
}

export interface ConfirmOverlay extends Overlay {
  readonly options: ConfirmOverlayOptions;
  readonly layout: ConfirmLayout;
  isSettled(): boolean;
}

export function computeConfirmLayout(
  theme: UiTheme,
  options: ConfirmOverlayOptions,
  logicalHeight: number = LOGICAL_HEIGHT,
): ConfirmLayout {
  const width = Math.min(590, LOGICAL_WIDTH - theme.layout.pagePadding * 2);
  const padding = 32;
  const buttonGap = 16;
  const buttonHeight = theme.layout.modalButtonHeight;
  const bodySize = theme.typography.body;
  const lineHeight = Math.round(bodySize * theme.lineHeight);
  const messageLines = wrapTextLines(
    options.message,
    bodySize,
    width - padding * 2,
    4,
  );
  const titleHeight = Math.round(theme.typography.h2 * theme.lineHeight);
  const messageBlock = messageLines.length * lineHeight;
  const cardHeight =
    padding +
    titleHeight +
    20 +
    messageBlock +
    32 +
    buttonHeight +
    padding;
  const cardX = (LOGICAL_WIDTH - width) / 2;
  const cardY = Math.max(120, (logicalHeight - cardHeight) / 2);
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width,
    height: cardHeight,
  });
  const buttonY = cardY + cardHeight - padding - buttonHeight;
  const innerWidth = width - padding * 2;
  const buttonWidth = (innerWidth - buttonGap) / 2;
  const cancelRect: Rect = Object.freeze({
    x: cardX + padding,
    y: buttonY,
    width: buttonWidth,
    height: buttonHeight,
  });
  const confirmRect: Rect = Object.freeze({
    x: cardX + padding + buttonWidth + buttonGap,
    y: buttonY,
    width: buttonWidth,
    height: buttonHeight,
  });
  return Object.freeze({
    cardRect,
    titleY: cardY + padding,
    messageLines: Object.freeze(messageLines),
    messageY: cardY + padding + titleHeight + 20,
    lineHeight,
    cancelRect,
    confirmRect,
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

export function createConfirmOverlay(
  theme: UiTheme,
  options: ConfirmOverlayOptions,
): ConfirmOverlay {
  let layout = computeConfirmLayout(theme, options);
  const dismissible = options.dismissible !== false;
  const tone = options.tone ?? "default";
  const defaultAction =
    options.defaultAction ?? (tone === "danger" ? "cancel" : "confirm");
  const id = options.id ?? "confirm-dialog";
  let settled = false;

  const settle = (kind: "confirm" | "cancel"): void => {
    if (settled) {
      return;
    }
    settled = true;
    if (kind === "confirm") {
      options.onConfirm?.();
    } else {
      options.onCancel?.();
    }
  };

  const overlay: ConfirmOverlay = {
    id,
    modal: true,
    dismissible,
    options,
    layout,
    isSettled() {
      return settled;
    },
    onClose() {
      if (!settled) {
        settled = true;
        options.onDismiss?.();
      }
    },
    render(frame: RenderContext) {
      const { context } = frame;
      layout = computeConfirmLayout(theme, options, frame.logicalHeight);
      context.save();
      context.globalAlpha = OVERLAY_MASK_ALPHA;
      context.fillStyle = token(theme, "bg/overlay");
      context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
      context.restore();

      const card = layout.cardRect;
      const skinned = drawUiNineSlice(
        context,
        "decor_cloud_fret",
        "l2_9slice",
        card,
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
      drawText(
        context,
        options.title,
        card.x + card.width / 2,
        layout.titleY,
        {
          size: theme.typography.h2,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "center",
          baseline: "top",
          family: "serif",
        },
      );
      layout.messageLines.forEach((line, index) => {
        drawText(
          context,
          line,
          card.x + card.width / 2,
          layout.messageY + index * layout.lineHeight,
          {
            size: theme.typography.body,
            color: token(theme, "text/secondary"),
            align: "center",
            baseline: "top",
          },
        );
      });
      drawButton(context, theme, {
        id: "modal-cancel",
        rect: layout.cancelRect,
        label: options.cancelLabel ?? "取消",
        variant: "secondary",
        state: defaultAction === "cancel" ? "focused" : "normal",
      });
      drawButton(context, theme, {
        id: "modal-confirm",
        rect: layout.confirmRect,
        label: options.confirmLabel ?? "确认",
        variant: tone === "danger" ? "danger" : "primary",
        state: defaultAction === "confirm" ? "focused" : "normal",
      });
    },
    onInput(input: TouchInput) {
      if (input.type === "tap") {
        if (inside(layout.confirmRect, input.x, input.y)) {
          settle("confirm");
        } else if (inside(layout.cancelRect, input.x, input.y)) {
          settle("cancel");
        } else if (
          dismissible &&
          !inside(layout.cardRect, input.x, input.y)
        ) {
          settle("cancel");
        }
      }
      return true;
    },
    handleBack() {
      if (!dismissible) {
        return true;
      }
      settle("cancel");
      return true;
    },
  };
  return overlay;
}

export function openConfirm(
  app: AppShell,
  theme: UiTheme,
  options: ConfirmOverlayOptions,
): ConfirmOverlay {
  const overlayId = options.id ?? "confirm-dialog";
  let overlay: ConfirmOverlay;
  const closeIfTop = (): void => {
    const overlays = app.getState().overlays;
    if (overlays[overlays.length - 1] === overlayId) {
      app.closeOverlay();
    }
  };
  overlay = createConfirmOverlay(theme, {
    ...options,
    id: overlayId,
    onConfirm() {
      options.onConfirm?.();
      closeIfTop();
    },
    onCancel() {
      options.onCancel?.();
      closeIfTop();
    },
  });
  app.openOverlay(overlay);
  return overlay;
}
