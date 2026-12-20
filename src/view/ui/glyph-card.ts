import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import {
  drawDashedRect,
  drawText,
  fillRoundedRect,
  strokeRoundedRect,
} from "./draw.ts";
import type { Rect } from "./nine-slice.ts";
import { getActivePressPoint } from "./press-feedback.ts";
import { token } from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export type GlyphCardKind = "troop" | "general" | "farmer";
export type GlyphCardState = "normal" | "selected" | "disabled" | "empty" | "swapping";

export interface GlyphCardSpec {
  readonly kind: GlyphCardKind;
  readonly state?: GlyphCardState;
  readonly glyph: string;
  readonly stateText?: string;
  readonly progress?: number;
  readonly progressText?: string;
}

export interface GlyphCardStyle {
  readonly fill: string;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly textColor: string;
  readonly typeBarColor: string;
  readonly typeBarHeight: number;
  readonly progressColor: string;
  readonly glyphSize: number;
  readonly dashed: boolean;
  readonly textureColor: string | null;
  readonly usesDecorGold: boolean;
}

export interface GlyphCardLayout {
  readonly rect: Rect;
  readonly style: GlyphCardStyle;
  readonly typeBarRect: Rect;
  readonly progressTrackRect: Rect | null;
  readonly progressFillRect: Rect | null;
  readonly glyphX: number;
  readonly glyphY: number;
  readonly stateTextY: number | null;
}

function typeBarColor(theme: UiTheme, kind: GlyphCardKind): string {
  if (kind === "general") {
    return token(theme, "bar/general");
  }
  if (kind === "farmer") {
    return token(theme, "bar/farmer");
  }
  return token(theme, "bar/bronze");
}

export function resolveGlyphCardStyle(
  theme: UiTheme,
  kind: GlyphCardKind,
  state: GlyphCardState = "normal",
): GlyphCardStyle {
  const disabled = state === "disabled";
  const empty = state === "empty";
  const selected = state === "selected";
  const swapping = state === "swapping";
  const borderColor = selected
    ? token(theme, "action/primary")
    : disabled || empty
      ? token(theme, "line/soft")
      : token(theme, "line/strong");
  const borderWidth = selected
    ? theme.stroke.selected
    : disabled
      ? Math.max(1, theme.stroke.l1)
      : theme.stroke.l2;
  const fill =
    empty || disabled || swapping
      ? token(theme, "bg/raised")
      : token(theme, "bg/raised2");
  return Object.freeze({
    fill,
    borderColor,
    borderWidth,
    textColor:
      disabled || empty
        ? token(theme, "text/disabled")
        : token(theme, "text/primary"),
    typeBarColor: typeBarColor(theme, kind),
    typeBarHeight: 4,
    progressColor: token(theme, "sem/success"),
    glyphSize:
      kind === "general"
        ? theme.typography.glyphGeneral
        : theme.typography.glyphTroop,
    dashed: empty || swapping,
    textureColor: state === "normal" || selected ? token(theme, "line/soft") : null,
    usesDecorGold: false,
  });
}

export function computeGlyphCardLayout(
  theme: UiTheme,
  rect: Rect,
  spec: GlyphCardSpec,
): GlyphCardLayout {
  const state = spec.state ?? "normal";
  const style = resolveGlyphCardStyle(theme, spec.kind, state);
  const typeBarRect: Rect = Object.freeze({
    x: rect.x + 2,
    y: rect.y + rect.height - style.typeBarHeight - 1,
    width: Math.max(0, rect.width - 4),
    height: style.typeBarHeight,
  });
  const hasProgress = typeof spec.progress === "number";
  const progressHeight = 8;
  const progressTrackRect = hasProgress
    ? Object.freeze({
        x: rect.x + 8,
        y: rect.y + rect.height - style.typeBarHeight - 10 - progressHeight,
        width: Math.max(0, rect.width - 16),
        height: progressHeight,
      })
    : null;
  const clampedProgress = hasProgress
    ? Math.max(0, Math.min(1, spec.progress ?? 0))
    : 0;
  const progressFillRect =
    progressTrackRect !== null
      ? Object.freeze({
          x: progressTrackRect.x,
          y: progressTrackRect.y,
          width: progressTrackRect.width * clampedProgress,
          height: progressTrackRect.height,
        })
      : null;
  const stateLineHeight = spec.stateText
    ? Math.round(theme.typography.caption * theme.lineHeight)
    : 0;
  const bottomReserve =
    style.typeBarHeight +
    4 +
    (progressTrackRect ? progressHeight + 6 : 0) +
    stateLineHeight;
  const glyphAreaHeight = Math.max(24, rect.height - bottomReserve);
  const glyphX = rect.x + rect.width / 2;
  const glyphY = rect.y + glyphAreaHeight / 2 + 2;
  const stateTextY = spec.stateText
    ? rect.y +
      rect.height -
      style.typeBarHeight -
      4 -
      (progressTrackRect ? progressHeight + 6 : 0) -
      stateLineHeight / 2
    : null;
  return Object.freeze({
    rect,
    style,
    typeBarRect,
    progressTrackRect,
    progressFillRect,
    glyphX,
    glyphY,
    stateTextY,
  });
}

export function hitTestGlyphCard(
  rect: Rect,
  x: number,
  y: number,
): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function drawGlyphCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  spec: GlyphCardSpec,
): GlyphCardLayout {
  const layout = computeGlyphCardLayout(theme, rect, spec);
  const { style } = layout;
  const radius = theme.radius.panel;
  const state = spec.state ?? "normal";
  const press = getActivePressPoint();
  const pressed =
    press !== null &&
    state !== "disabled" &&
    state !== "empty" &&
    state !== "swapping" &&
    press.x >= rect.x &&
    press.x <= rect.x + rect.width &&
    press.y >= rect.y &&
    press.y <= rect.y + rect.height;
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    radius,
    style.fill,
  );

  if (style.textureColor) {
    context.save();
    context.globalAlpha = 0.25;
    context.fillStyle = style.textureColor;
    const inset = 8;
    context.fillRect(rect.x + inset, rect.y + inset + 12, rect.width - inset * 2, 1);
    context.fillRect(rect.x + inset + 10, rect.y + rect.height * 0.58, rect.width - inset * 2 - 14, 1);
    context.restore();
  }

  if (style.dashed) {
    drawDashedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      style.borderColor,
      Math.max(2, style.borderWidth),
      10,
      6,
    );
  } else {
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      style.borderColor,
      style.borderWidth,
    );
  }

  if (spec.glyph.length > 0 && (spec.state ?? "normal") !== "empty") {
    drawText(
      context,
      spec.glyph,
      layout.glyphX,
      layout.glyphY,
      {
        size: style.glyphSize,
        color: style.textColor,
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }

  if (spec.stateText && layout.stateTextY !== null) {
    drawText(
      context,
      spec.stateText,
      layout.rect.x + layout.rect.width / 2,
      layout.stateTextY,
      {
        size: theme.typography.caption,
        color:
          (spec.state ?? "normal") === "disabled"
            ? token(theme, "text/disabled")
            : token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (layout.progressTrackRect && layout.progressFillRect) {
    context.save();
    context.fillStyle = token(theme, "bg/raised");
    context.fillRect(
      layout.progressTrackRect.x,
      layout.progressTrackRect.y,
      layout.progressTrackRect.width,
      layout.progressTrackRect.height,
    );
    if (layout.progressFillRect.width > 0) {
      context.fillStyle = style.progressColor;
      context.fillRect(
        layout.progressFillRect.x,
        layout.progressFillRect.y,
        layout.progressFillRect.width,
        layout.progressFillRect.height,
      );
    }
    context.restore();
    if (spec.progressText) {
      drawText(
        context,
        spec.progressText,
        layout.rect.x + layout.rect.width / 2,
        layout.progressTrackRect.y - 2,
        {
          size: theme.typography.micro,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "bottom",
        },
      );
    }
  }

  context.save();
  context.fillStyle = style.typeBarColor;
  context.fillRect(
    layout.typeBarRect.x,
    layout.typeBarRect.y,
    layout.typeBarRect.width,
    layout.typeBarRect.height,
  );
  context.restore();
  if (pressed) {
    context.save();
    context.globalAlpha = context.globalAlpha * 0.14;
    context.fillStyle = token(theme, "action/primary");
    if (typeof context.fillRect === "function") {
      context.fillRect(rect.x, rect.y, rect.width, rect.height);
    }
    context.restore();
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      token(theme, "action/primary"),
      theme.stroke.l2,
    );
  }
  return layout;
}
