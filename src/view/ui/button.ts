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
import { drawUiIcon, drawUiNineSlice } from "./assets.ts";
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

function actionIconNameFor(spec: ButtonSpec): string | null {
  const id = (spec.id ?? "").toLowerCase();
  const label = spec.label.trim();
  if (id.includes("back") || label === "‹" || label === "←") return "ico_action_back";
  if (id.includes("close") || label === "×" || label === "✕") return "ico_action_close";
  if (id.includes("settings") || label === "置") return "ico_action_settings";
  if (id.includes("tutorial") || id.includes("teach") || label === "教") return "ico_action_tutorial";
  if (id.includes("rules") || label === "规") return "ico_action_rules";
  if (id.includes("collapse")) return "ico_action_collapse";
  if (id.includes("expand")) return "ico_action_expand";
  if (id.includes("reset")) return "ico_action_reset";
  if (id.includes("support")) return "ico_action_support";
  if (id.includes("info")) return "ico_action_info";
  if (id.includes("zoom-in")) return "ico_action_zoom_in";
  if (id.includes("zoom-out")) return "ico_action_zoom_out";
  if (id.includes("vibrate")) return "ico_action_vibrate";
  if (id.includes("mute")) return "ico_action_mute";
  if (id.includes("sound") || id.includes("music")) return "ico_action_sound";
  if (id.includes("contrast")) return "ico_action_high_contrast";
  if (id.includes("large-text")) return "ico_action_large_text";
  if (id.includes("reduced-motion")) return "ico_action_reduced_motion";
  return null;
}

function drawAssetFocusRing(
  context: PlatformCanvas2DContext,
  rect: Rect,
): void {
  context.save();
  strokeRoundedRect(
    context,
    rect.x - 7,
    rect.y - 7,
    rect.width + 14,
    rect.height + 14,
    Math.min(18, rect.height / 2 + 4),
    "#0D0A16",
    3,
  );
  strokeRoundedRect(
    context,
    rect.x - 10,
    rect.y - 10,
    rect.width + 20,
    rect.height + 20,
    Math.min(20, rect.height / 2 + 6),
    "#FFE98A",
    4,
  );
  context.restore();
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

  let skinApplied = false;
  if (variant === "icon") {
    const frameRect: Rect =
      visual.scale === 1
        ? spec.rect
        : Object.freeze({
            x: spec.rect.x + (spec.rect.width * (1 - visual.scale)) / 2,
            y: spec.rect.y + (spec.rect.height * (1 - visual.scale)) / 2,
            width: spec.rect.width * visual.scale,
            height: spec.rect.height * visual.scale,
          });
    const frameVariant =
      state === "disabled" || state === "loading"
        ? "disabled"
        : state === "pressed"
          ? "pressed"
          : state === "focused"
            ? "selected"
            : "normal";
    skinApplied = drawUiNineSlice(
      context,
      "button_icon_frame",
      frameVariant,
      frameRect,
    );
  } else {
    const assetId =
      variant === "primary"
        ? "button_primary_9slice"
        : variant === "danger"
          ? "button_danger_9slice"
          : "button_secondary_9slice";
    const assetVariant =
      variant === "danger"
        ? state === "disabled" || state === "loading"
          ? "disabled"
          : state === "focused"
            ? "focus"
            : state === "pressed"
              ? "pressed"
              : "normal"
        : state === "disabled"
          ? "disabled"
          : state === "loading"
            ? "loading"
            : state === "pressed"
              ? "pressed"
              : "normal";
    skinApplied = drawUiNineSlice(
      context,
      assetId,
      assetVariant,
      scaledRect,
    );
  }

  if (!skinApplied) {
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
  }

  if (visual.showFocusRing) {
    if (skinApplied) {
      drawAssetFocusRing(context, variant === "icon" ? spec.rect : scaledRect);
    } else {
      const focus = token(theme, "focus/ring");
      context.save();
      context.globalAlpha = 0.45;
      strokeRoundedRect(
        context,
        scaledRect.x - 7,
        scaledRect.y - 7,
        scaledRect.width + 14,
        scaledRect.height + 14,
        theme.radius.button + 3,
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
        theme.radius.button + 2,
        focus,
        3,
      );
    }
  }

  const centerX = (variant === "icon" ? spec.rect.x : scaledRect.x) +
    (variant === "icon" ? spec.rect.width : scaledRect.width) / 2;
  const centerY = (variant === "icon" ? spec.rect.y : scaledRect.y) +
    (variant === "icon" ? spec.rect.height : scaledRect.height) / 2;
  const fontSize = theme.typography.body;
  const weight: "normal" | "bold" =
    variant === "primary" || variant === "icon" ? "bold" : "normal";
  let textColor = visual.textColor;
  if (skinApplied) {
    if (variant === "primary") {
      textColor =
        state === "disabled" ? "#8D86AB" : "#1E1629";
    } else if (variant === "danger") {
      textColor =
        state === "disabled"
          ? "#8D86AB"
          : state === "pressed"
            ? "#FFB23E"
            : "#FFB0AD";
    } else if (variant === "icon") {
      textColor =
        state === "disabled"
          ? "#8D86AB"
          : state === "pressed" || state === "focused"
            ? "#FFE98A"
            : "#F7EFE6";
    } else {
      textColor = state === "disabled" ? "#8D86AB" : "#F7EFE6";
    }
  }

  if (variant === "icon" && skinApplied) {
    const iconName = actionIconNameFor(effectiveSpec);
    if (
      iconName &&
      drawUiIcon(
        context,
        "ico_action_family",
        iconName,
        centerX,
        centerY,
        Math.min(46, Math.min(spec.rect.width, spec.rect.height) - 12),
      )
    ) {
      return visual;
    }
  }

  if (visual.showLoadingDots) {
    const dotRadius = 6;
    const gap = 24;
    for (let index = -1; index <= 1; index += 1) {
      fillCircle(
        context,
        centerX + index * gap,
        centerY - fontSize * 0.6,
        dotRadius,
        textColor,
      );
    }
    drawText(context, visual.label, centerX, centerY + 6, {
      size: theme.typography.caption,
      color: textColor,
      align: "center",
      baseline: "middle",
    });
  } else if (spec.sublabel) {
    drawText(context, visual.label, centerX, centerY - 12, {
      size: fontSize,
      color: textColor,
      weight,
      align: "center",
      baseline: "middle",
    });
    drawText(context, spec.sublabel, centerX, centerY + 22, {
      size: theme.typography.caption,
      color:
        state === "disabled"
          ? token(theme, "text/disabled")
          : skinApplied
            ? "#F1ECFA"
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
        color: textColor,
        weight,
        align: "center",
        baseline: "middle",
        family: variant === "primary" ? "serif" : "sans-serif",
      },
    );
  }
  return visual;
}
