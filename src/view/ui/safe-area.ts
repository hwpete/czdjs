import type {
  PlatformSafeArea,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type {
  Viewport,
  ViewportSnapshot,
} from "../canvas/viewport.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";

export interface SafeAreaInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
  readonly contentWidth: number;
  readonly contentHeight: number;
}

export interface SafeContentRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolveSafeAreaEdges(
  safeArea: PlatformSafeArea | undefined,
  snapshot: ViewportSnapshot,
): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const screenWidth = snapshot.screenWidth;
  const screenHeight = snapshot.screenHeight;
  if (!safeArea) {
    return {
      left: 0,
      top: 0,
      right: screenWidth,
      bottom: screenHeight,
    };
  }
  const left = finiteOr(safeArea.left, 0);
  const top = finiteOr(safeArea.top, 0);
  const right = finiteOr(
    safeArea.right,
    safeArea.width !== undefined ? left + finiteOr(safeArea.width, 0) : screenWidth,
  );
  const bottom = finiteOr(
    safeArea.bottom,
    safeArea.height !== undefined
      ? top + finiteOr(safeArea.height, 0)
      : screenHeight,
  );
  return { left, top, right, bottom };
}

export function computeSafeAreaInsets(
  systemInfo: PlatformSystemInfo | undefined,
  viewport: Viewport | ViewportSnapshot,
): SafeAreaInsets {
  const snapshot: ViewportSnapshot =
    "snapshot" in viewport && typeof viewport.snapshot === "function"
      ? viewport.snapshot()
      : (viewport as ViewportSnapshot);
  const edges = resolveSafeAreaEdges(systemInfo?.safeArea, snapshot);
  const scale = snapshot.scale > 0 ? snapshot.scale : 1;
  const logicalLeftEdge = snapshot.offsetX;
  const logicalTopEdge = snapshot.offsetY;
  const logicalRightEdge =
    snapshot.offsetX + LOGICAL_WIDTH * snapshot.scale;
  const logicalBottomEdge =
    snapshot.offsetY + LOGICAL_HEIGHT * snapshot.scale;

  let left = clamp(
    (edges.left - logicalLeftEdge) / scale,
    0,
    LOGICAL_WIDTH,
  );
  let top = clamp(
    (edges.top - logicalTopEdge) / scale,
    0,
    LOGICAL_HEIGHT,
  );
  let right = clamp(
    (logicalRightEdge - edges.right) / scale,
    0,
    LOGICAL_WIDTH,
  );
  let bottom = clamp(
    (logicalBottomEdge - edges.bottom) / scale,
    0,
    LOGICAL_HEIGHT,
  );
  if (left + right > LOGICAL_WIDTH) {
    const factor = LOGICAL_WIDTH / (left + right);
    left *= factor;
    right *= factor;
  }
  if (top + bottom > LOGICAL_HEIGHT) {
    const factor = LOGICAL_HEIGHT / (top + bottom);
    top *= factor;
    bottom *= factor;
  }
  const round = (value: number): number => Math.round(value * 100) / 100;
  return Object.freeze({
    top: round(top),
    right: round(right),
    bottom: round(bottom),
    left: round(left),
    contentWidth: round(LOGICAL_WIDTH - left - right),
    contentHeight: round(LOGICAL_HEIGHT - top - bottom),
  });
}

export function getSafeContentRect(
  insets: SafeAreaInsets,
  width: number = LOGICAL_WIDTH,
  height: number = LOGICAL_HEIGHT,
): SafeContentRect {
  return Object.freeze({
    x: insets.left,
    y: insets.top,
    width: Math.max(0, width - insets.left - insets.right),
    height: Math.max(0, height - insets.top - insets.bottom),
  });
}
