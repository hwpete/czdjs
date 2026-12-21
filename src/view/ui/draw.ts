import type { PlatformCanvas2DContext } from "../../platform/types.ts";

export interface TextDrawOptions {
  readonly size: number;
  readonly color: string;
  readonly weight?: "normal" | "bold";
  readonly align?: "left" | "center" | "right";
  readonly baseline?: "top" | "middle" | "bottom";
  readonly family?: string;
}

const DEFAULT_UI_FAMILY = "sans-serif";
const DEFAULT_DISPLAY_FAMILY = "serif";

export function fontFamilyFor(kind: "ui" | "display" | "glyph"): string {
  if (kind === "display") {
    return DEFAULT_DISPLAY_FAMILY;
  }
  return DEFAULT_UI_FAMILY;
}

export function setFont(
  context: PlatformCanvas2DContext,
  size: number,
  weight: "normal" | "bold" = "normal",
  family: string = DEFAULT_UI_FAMILY,
): void {
  context.font = `${weight === "bold" ? "bold " : ""}${size}px ${family}`;
}

export function drawText(
  context: PlatformCanvas2DContext,
  text: string,
  x: number,
  y: number,
  options: TextDrawOptions,
): void {
  context.save();
  setFont(
    context,
    options.size,
    options.weight ?? "normal",
    options.family ?? DEFAULT_UI_FAMILY,
  );
  context.fillStyle = options.color;
  context.textAlign = options.align ?? "left";
  context.textBaseline = options.baseline ?? "top";
  context.fillText(text, x, y);
  context.restore();
}

export function fillCircle(
  context: PlatformCanvas2DContext,
  centerX: number,
  centerY: number,
  radius: number,
  color: string,
): void {
  context.save();
  context.fillStyle = color;
  context.beginPath();
  context.arc(centerX, centerY, Math.max(0, radius), 0, Math.PI * 2);
  context.fill();
  context.restore();
}

export interface TokenHpBarRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const GENERAL_HP_BAR_SCALE = 1.5 as const;

export function computeTokenHpBarAbove(
  centerX: number,
  centerY: number,
  tokenTopExtent: number,
  barWidth: number,
  barHeight: number,
  gap: number,
): TokenHpBarRect {
  return Object.freeze({
    x: centerX - barWidth / 2,
    y: centerY - tokenTopExtent - gap - barHeight,
    width: barWidth,
    height: barHeight,
  });
}

export function fillRoundedRect(
  context: PlatformCanvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  color: string,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  const clamped = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.save();
  context.fillStyle = color;
  if (clamped === 0) {
    context.fillRect(x, y, width, height);
    context.restore();
    return;
  }
  context.fillRect(x + clamped, y, width - clamped * 2, height);
  context.fillRect(x, y + clamped, width, height - clamped * 2);
  fillCircle(context, x + clamped, y + clamped, clamped, color);
  fillCircle(context, x + width - clamped, y + clamped, clamped, color);
  fillCircle(context, x + clamped, y + height - clamped, clamped, color);
  fillCircle(context, x + width - clamped, y + height - clamped, clamped, color);
  context.restore();
}

export function strokeRoundedRect(
  context: PlatformCanvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  color: string,
  lineWidth: number,
): void {
  if (width <= 0 || height <= 0 || lineWidth <= 0) {
    return;
  }
  const thickness = Math.min(lineWidth, width / 2, height / 2);
  const clamped = Math.max(
    0,
    Math.min(radius, width / 2, height / 2),
  );
  context.save();
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = thickness;
  if (clamped <= thickness) {
    context.fillRect(x, y, width, thickness);
    context.fillRect(x, y + height - thickness, width, thickness);
    context.fillRect(x, y, thickness, height);
    context.fillRect(x + width - thickness, y, thickness, height);
    context.restore();
    return;
  }
  const arcRadius = clamped - thickness / 2;
  context.fillRect(x + clamped, y, width - clamped * 2, thickness);
  context.fillRect(
    x + clamped,
    y + height - thickness,
    width - clamped * 2,
    thickness,
  );
  context.fillRect(x, y + clamped, thickness, height - clamped * 2);
  context.fillRect(
    x + width - thickness,
    y + clamped,
    thickness,
    height - clamped * 2,
  );
  const corners: ReadonlyArray<readonly [number, number, number]> = [
    [x + clamped, y + clamped, Math.PI],
    [x + width - clamped, y + clamped, Math.PI * 1.5],
    [x + width - clamped, y + height - clamped, 0],
    [x + clamped, y + height - clamped, Math.PI * 0.5],
  ];
  for (const [centerX, centerY, start] of corners) {
    context.beginPath();
    context.arc(centerX, centerY, arcRadius, start, start + Math.PI * 0.5);
    context.stroke();
  }
  context.restore();
}

export function drawDashedRect(
  context: PlatformCanvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  lineWidth: number,
  dash = 10,
  gap = 6,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  context.save();
  context.fillStyle = color;
  const step = dash + gap;
  for (let offset = 0; offset < width; offset += step) {
    const length = Math.min(dash, width - offset);
    context.fillRect(x + offset, y, length, lineWidth);
    context.fillRect(x + offset, y + height - lineWidth, length, lineWidth);
  }
  for (let offset = 0; offset < height; offset += step) {
    const length = Math.min(dash, height - offset);
    context.fillRect(x, y + offset, lineWidth, length);
    context.fillRect(x + width - lineWidth, y + offset, lineWidth, length);
  }
  context.restore();
}

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (char === " ") {
      width += fontSize * 0.3;
    } else if (code >= 0x2e80) {
      width += fontSize;
    } else if (/[0-9]/.test(char)) {
      width += fontSize * 0.56;
    } else if (/[A-Z]/.test(char)) {
      width += fontSize * 0.66;
    } else if (/[a-z]/.test(char)) {
      width += fontSize * 0.52;
    } else {
      width += fontSize * 0.42;
    }
  }
  return width;
}

export function wrapTextLines(
  text: string,
  fontSize: number,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const paragraph of paragraphs) {
    let current = "";
    for (const char of paragraph) {
      const candidate = current + char;
      if (
        current.length > 0 &&
        estimateTextWidth(candidate, fontSize) > maxWidth
      ) {
        lines.push(current);
        if (lines.length >= maxLines) {
          return lines;
        }
        current = char;
      } else {
        current = candidate;
      }
    }
    if (lines.length >= maxLines) {
      break;
    }
    lines.push(current);
  }
  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines;
}
