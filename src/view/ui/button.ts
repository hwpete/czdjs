import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import {
  drawText,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
} from "./draw.ts";
import { computeNineSlice, drawNineSlice } from "./nine-slice.ts";
import type { Rect } from "./nine-slice.ts";
import { getActivePressPoint, isPressInsideRect } from "./press-feedback.ts";
import { hexToRgb, token } from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export type ButtonVariant = "primary" | "secondary" | "danger" | "icon";
export type ButtonStateName =
  | "normal"
  | "pressed"
  | "disabled"
  | "loading"
  | "focused";

export interface ButtonSpec {
  readonly id?: string;
  readonly rect: Rect;
  readonly label: string;
  readonly variant?: ButtonVariant;
  readonly state?: ButtonStateName;
  readonly disabledReason?: string;
  readonly sublabel?: string;
}

export interface ButtonVisual {
  readonly fill: string;
  readonly border: string;
  readonly borderWidth: number;
  readonly textColor: string;
  readonly label: string;
  readonly scale: number;
  readonly showFocusRing: boolean;
  readonly showLoadingDots: boolean;
  readonly visualRect: Rect;
  readonly hitRect: Rect;
}

const BUTTON_SOURCE: Rect = Object.freeze({
  x: 0,
  y: 0,
  width: 96,
  height: 96,
});
const BUTTON_INSETS = Object.freeze({
  top: 16,
  right: 16,
  bottom: 16,
  left: 16,
});

function shade(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (value: number): number =>
    Math.max(0, Math.min(255, Math.round(value)));
  const toHex = (value: number): string =>
    clamp(value).toString(16).padStart(2, "0");
  return `#${toHex(r * factor)}${toHex(g * factor)}${toHex(b * factor)}`.toUpperCase();
}

export function getButtonHitRect(rect: Rect): Rect {
  const width = Math.max(rect.width, 88);
  const height = Math.max(rect.height, 88);
  return Object.freeze({
    x: rect.x - (width - rect.width) / 2,
    y: rect.y - (height - rect.height) / 2,
    width,
    height,
  });
}

export function getButtonVisualRect(spec: ButtonSpec): Rect {
  const variant = spec.variant ?? "secondary";
  if (variant === "icon") {
    const size = 48;
    return Object.freeze({
      x: spec.rect.x + (spec.rect.width - size) / 2,
      y: spec.rect.y + (spec.rect.height - size) / 2,
      width: size,
      height: size,
    });
  }
  return spec.rect;
}

export function resolveButtonVisual(
  theme: UiTheme,
  spec: ButtonSpec,
): ButtonVisual {
  const variant = spec.variant ?? "secondary";
  const state = spec.state ?? "normal";
  const disabled = state === "disabled";
  const pressed = state === "pressed";
  const loading = state === "loading";
  const hitRect = getButtonHitRect(spec.rect);
  const visualRect = getButtonVisualRect(spec);
  const actionPrimary = token(theme, "action/primary");
  const raised = token(theme, "bg/raised");
  const lineStrong = token(theme, "line/strong");
  const lineSoft = token(theme, "line/soft");
  const textPrimary = token(theme, "text/primary");
  const textDisabled = token(theme, "text/disabled");
  const onPrimary = token(theme, "text/on-primary");
  const danger = token(theme, "sem/danger");

  let fill = raised;
  let border = lineStrong;
  let textColor = textPrimary;
  let borderWidth: number = theme.stroke.l2;
  let label = spec.label;

  if (variant === "primary") {
    fill = actionPrimary;
    border = pressed ? shade(actionPrimary, 0.8) : actionPrimary;
    textColor = onPrimary;
    borderWidth = theme.stroke.l2;
  } else if (variant === "danger") {
    fill = raised;
    border = danger;
    textColor = danger;
    borderWidth = theme.stroke.l2;
  } else if (variant === "icon") {
    fill = raised;
    border = lineStrong;
    textColor = textPrimary;
    borderWidth = theme.stroke.l2;
  }

  if (disabled) {
    fill = variant === "primary" ? token(theme, "bg/raised2") : raised;
    border = lineSoft;
    textColor = textDisabled;
    borderWidth = Math.max(1, theme.stroke.l1);
  } else if (pressed) {
    if (variant === "primary") {
      fill = shade(actionPrimary, 0.9);
    } else if (variant === "danger") {
      fill = shade(raised, 0.93);
    } else {
      fill = shade(raised, 0.93);
      border = token(theme, "line/strong");
    }
  }
  if (loading) {
    label = "处理中…";
  }

  const scale = pressed ? theme.motion.pressedScale : 1;
  const scaledRect: Rect =
    scale === 1
      ? spec.rect
      : Object.freeze({
          x: spec.rect.x + (spec.rect.width * (1 - scale)) / 2,
          y: spec.rect.y + (spec.rect.height * (1 - scale)) / 2,
          width: spec.rect.width * scale,
          height: spec.rect.height * scale,
        });

  return Object.freeze({
    fill,
    border,
    borderWidth,
    textColor,
    label,
    scale,
    showFocusRing: state === "focused",
    showLoadingDots: loading,
    visualRect,
    hitRect,
  });
}

export function drawPressTint(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  radius: number = theme.radius.button,
): boolean {
  if (!isPressInsideRect(rect)) {
    return false;
  }
  context.save();
  context.globalAlpha = context.globalAlpha * 0.14;
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    radius,
    token(theme, "action/primary"),
  );
  context.restore();
  return true;
}

export function hitTestButton(spec: ButtonSpec, x: number, y: number): boolean {
  const rect = getButtonHitRect(spec.rect);
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function drawButton(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  spec: ButtonSpec,
): ButtonVisual {
  let effectiveSpec = spec;
  const originalState = spec.state ?? "normal";
  if (originalState !== "disabled" && originalState !== "loading") {
    const press = getActivePressPoint();
    if (press) {
      const hit = getButtonHitRect(spec.rect);
      if (
        press.x >= hit.x &&
        press.x <= hit.x + hit.width &&
        press.y >= hit.y &&
        press.y <= hit.y + hit.height
      ) {
        effectiveSpec = { ...spec, state: "pressed" };
      }
    }
  }
  const visual = resolveButtonVisual(theme, effectiveSpec);
  const variant = effectiveSpec.variant ?? "secondary";
  const state = effectiveSpec.state ?? "normal";
  const rect = visual.visualRect;
  const scaledRect: Rect =
    visual.scale === 1
      ? rect
      : Object.freeze({
          x: rect.x + (rect.width * (1 - visual.scale)) / 2,
          y: rect.y + (rect.height * (1 - visual.scale)) / 2,
          width: rect.width * visual.scale,
          height: rect.height * visual.scale,
        });
  const radius = theme.radius.button;
  const cells = computeNineSlice(BUTTON_SOURCE, scaledRect, BUTTON_INSETS);
  drawNineSlice(context, cells, (ctx, cell) => {
    const { x, y, width, height } = cell.dest;
    const corner = Math.min(radius, width / 2, height / 2);
    if (corner === 0 || cell.row === 1 || cell.column === 1) {
      fillRoundedRect(ctx, x, y, width, height, 0, visual.fill);
      return;
    }
    const top = cell.row === 0;
    const left = cell.column === 0;
    const circleX = left ? x + corner : x + width - corner;
    const circleY = top ? y + corner : y + height - corner;
    ctx.save();
    ctx.fillStyle = visual.fill;
    if (left) {
      ctx.fillRect(x + corner, y, width - corner, height);
      ctx.fillRect(x, top ? y + corner : y, width, height - corner);
    } else {
      ctx.fillRect(x, y, width - corner, height);
      ctx.fillRect(x, top ? y + corner : y, width, height - corner);
    }
    ctx.restore();
    fillCircle(ctx, circleX, circleY, corner, visual.fill);
  });
  strokeRoundedRect(
    context,
    scaledRect.x,
    scaledRect.y,
    scaledRect.width,
    scaledRect.height,
    radius,
    visual.border,
    visual.borderWidth,
  );

  if (visual.showFocusRing) {
    const focus = token(theme, "focus/ring");
    context.save();
    context.globalAlpha = 0.45;
    strokeRoundedRect(
      context,
      scaledRect.x - 7,
      scaledRect.y - 7,
      scaledRect.width + 14,
      scaledRect.height + 14,
      radius + 3,
      focus,
      2,
    );
    context.restore();
    strokeRoundedRect(
      context,
      scaledRect.x - 2,
      scaledRect.y - 2,
      scaledRect.width + 4,
      scaledRect.height + 4,
      radius + 2,
      focus,
      3,
    );
  }

  const centerX = scaledRect.x + scaledRect.width / 2;
  const centerY = scaledRect.y + scaledRect.height / 2;
  const fontSize =
    variant === "icon" ? theme.typography.body : theme.typography.body;
  const weight: "normal" | "bold" =
    variant === "primary" || variant === "icon" ? "bold" : "normal";

  if (visual.showLoadingDots) {
    const dotRadius = 6;
    const gap = 24;
    for (let index = -1; index <= 1; index += 1) {
      fillCircle(
        context,
        centerX + index * gap,
        centerY - fontSize * 0.6,
        dotRadius,
        visual.textColor,
      );
    }
    drawText(context, visual.label, centerX, centerY + 6, {
      size: theme.typography.caption,
      color: visual.textColor,
      align: "center",
      baseline: "middle",
    });
  } else if (spec.sublabel) {
    drawText(context, visual.label, centerX, centerY - 12, {
      size: fontSize,
      color: visual.textColor,
      weight,
      align: "center",
      baseline: "middle",
    });
    drawText(context, spec.sublabel, centerX, centerY + 22, {
      size: theme.typography.caption,
      color:
        state === "disabled"
          ? token(theme, "text/disabled")
          : token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    });
  } else {
    drawText(
      context,
      visual.label,
      centerX,
      centerY,
      {
        size: fontSize,
        color: visual.textColor,
        weight,
        align: "center",
        baseline: "middle",
        family: variant === "primary" ? "serif" : "sans-serif",
      },
    );
  }
  return visual;
}
