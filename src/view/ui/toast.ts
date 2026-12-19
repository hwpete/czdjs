import type { AppShell } from "../../app/index.ts";
import type { Overlay, RenderContext, TouchInput } from "../../app/types.ts";
import { LOGICAL_WIDTH } from "../canvas/viewport.ts";
import {
  drawText,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "./draw.ts";
import type { Rect } from "./nine-slice.ts";
import { token } from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export type ToastTone = "success" | "failure" | "warning" | "info";

export interface ToastOptions {
  readonly id?: string;
  readonly tone?: ToastTone;
  readonly title?: string;
  readonly message: string;
  readonly targetRect?: Rect;
  readonly durationMs?: number;
  readonly onDismiss?: () => void;
}

interface InternalToastOptions extends ToastOptions {
  readonly onExpire?: () => void;
}

export interface ToastState {
  readonly tone: ToastTone;
  readonly title: string;
  readonly message: string;
  readonly durationMs: number;
  readonly elapsedMs: number;
  readonly remainingMs: number;
  readonly dismissed: boolean;
  readonly targetRect: Rect | null;
}

export interface ToastLayout {
  readonly cardRect: Rect;
  readonly toneColor: string;
  readonly messageLines: readonly string[];
  readonly lineHeight: number;
  readonly titleY: number;
  readonly messageY: number;
}

export interface ToastOverlay extends Overlay {
  getState(): ToastState;
  dismiss(): void;
  isDismissed(): boolean;
}

export const TOAST_DEFAULT_DURATION_MS = 1500;
export const TOAST_PERSIST_DURATION_MS = 0;

function toneColor(theme: UiTheme, tone: ToastTone): string {
  switch (tone) {
    case "success":
      return token(theme, "sem/success");
    case "failure":
      return token(theme, "sem/danger");
    case "warning":
      return token(theme, "sem/warning");
    default:
      return token(theme, "ally/blue");
  }
}

function defaultDuration(tone: ToastTone): number {
  if (tone === "success" || tone === "info") {
    return TOAST_DEFAULT_DURATION_MS;
  }
  return TOAST_PERSIST_DURATION_MS;
}

export function computeToastLayout(
  theme: UiTheme,
  options: ToastOptions,
): ToastLayout {
  const tone = options.tone ?? "failure";
  const margin = theme.layout.pagePadding;
  const width = LOGICAL_WIDTH - margin * 2;
  const padding = 20;
  const barWidth = 8;
  const textLeft = margin + padding + barWidth;
  const maxTextWidth = width - padding * 2 - barWidth;
  const bodySize = theme.typography.body;
  const lineHeight = Math.round(bodySize * theme.lineHeight);
  const messageLines = wrapTextLines(
    options.message,
    bodySize,
    maxTextWidth,
    2,
  );
  const hasTitle = Boolean(options.title);
  const titleBlock = hasTitle
    ? Math.round(theme.typography.caption * theme.lineHeight) + 8
    : 0;
  const cardHeight = padding * 2 + titleBlock + messageLines.length * lineHeight;
  const top = 104;
  const cardRect: Rect = Object.freeze({
    x: margin,
    y: top,
    width,
    height: cardHeight,
  });
  return Object.freeze({
    cardRect,
    toneColor: toneColor(theme, tone),
    messageLines: Object.freeze(messageLines),
    lineHeight,
    titleY: top + padding,
    messageY: top + padding + titleBlock,
  });
}

export function createToastOverlay(
  theme: UiTheme,
  options: InternalToastOptions,
): ToastOverlay {
  const tone = options.tone ?? "failure";
  const layout = computeToastLayout(theme, { ...options, tone });
  const durationMs =
    options.durationMs !== undefined
      ? Math.max(0, options.durationMs)
      : defaultDuration(tone);
  const id = options.id ?? "toast";
  let elapsedMs = 0;
  let dismissed = false;

  const expire = (): void => {
    if (dismissed) {
      return;
    }
    dismissed = true;
    options.onExpire?.();
    options.onDismiss?.();
  };

  const overlay: ToastOverlay = {
    id,
    modal: false,
    dismissible: true,
    render(frame: RenderContext) {
      const { context } = frame;
      const { cardRect } = layout;
      fillRoundedRect(
        context,
        cardRect.x,
        cardRect.y,
        cardRect.width,
        cardRect.height,
        theme.radius.panel,
        token(theme, "bg/selected"),
      );
      strokeRoundedRect(
        context,
        cardRect.x,
        cardRect.y,
        cardRect.width,
        cardRect.height,
        theme.radius.panel,
        token(theme, "line/strong"),
        theme.stroke.l2,
      );
      context.save();
      context.fillStyle = layout.toneColor;
      context.fillRect(
        cardRect.x + 2,
        cardRect.y + 2,
        8,
        cardRect.height - 4,
      );
      context.restore();
      if (options.title) {
        drawText(
          context,
          options.title,
          cardRect.x + 20 + 8,
          layout.titleY,
          {
            size: theme.typography.caption,
            color:
              tone === "warning"
                ? token(theme, "text/secondary")
                : layout.toneColor,
            weight: "bold",
            align: "left",
            baseline: "top",
          },
        );
      }
      layout.messageLines.forEach((line, index) => {
        drawText(
          context,
          line,
          cardRect.x + 20 + 8,
          layout.messageY + index * layout.lineHeight,
          {
            size: theme.typography.body,
            color: token(theme, "text/primary"),
            align: "left",
            baseline: "top",
          },
        );
      });
      if (options.targetRect) {
        const target = options.targetRect;
        context.save();
        context.globalAlpha = theme.preferences.highContrast ? 1 : 0.85;
        strokeRoundedRect(
          context,
          target.x - 3,
          target.y - 3,
          target.width + 6,
          target.height + 6,
          theme.radius.button + 2,
          layout.toneColor,
          theme.stroke.selected,
        );
        context.restore();
      }
    },
    onInput(_input: TouchInput) {
      return false;
    },
    update(deltaMs: number) {
      if (dismissed || durationMs <= 0) {
        return;
      }
      elapsedMs += Math.max(0, deltaMs);
      if (elapsedMs >= durationMs) {
        expire();
      }
    },
    getState(): ToastState {
      return Object.freeze({
        tone,
        title: options.title ?? "",
        message: options.message,
        durationMs,
        elapsedMs,
        remainingMs: Math.max(0, durationMs - elapsedMs),
        dismissed,
        targetRect: options.targetRect ?? null,
      });
    },
    dismiss() {
      expire();
    },
    isDismissed() {
      return dismissed;
    },
  };
  return overlay;
}

export function openToast(
  app: AppShell,
  theme: UiTheme,
  options: ToastOptions,
): ToastOverlay {
  const id = options.id ?? "toast";
  const closeIfTop = (): void => {
    const overlays = app.getState().overlays;
    if (overlays[overlays.length - 1] === id) {
      app.closeOverlay();
    }
  };
  const overlay = createToastOverlay(theme, {
    ...options,
    id,
    onExpire: closeIfTop,
  });
  app.openOverlay(overlay);
  return overlay;
}
