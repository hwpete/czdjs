import type {
  PlatformCapsuleRect,
  PlatformSafeArea,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type {
  Viewport,
  ViewportSnapshot,
} from "../canvas/viewport.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";

export interface LogicalCapsuleRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

export interface SafeAreaInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
  readonly contentWidth: number;
  readonly contentHeight: number;
  readonly logicalHeight: number;
  readonly topStart: number;
  readonly bottomSafe: number;
  readonly capsule?: LogicalCapsuleRect | null;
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
  const logicalHeight =
    typeof snapshot.logicalHeight === "number" &&
    Number.isFinite(snapshot.logicalHeight) &&
    snapshot.logicalHeight > 0
      ? snapshot.logicalHeight
      : LOGICAL_HEIGHT;
  const logicalLeftEdge = snapshot.offsetX;
  const logicalTopEdge = snapshot.offsetY;
  const logicalRightEdge =
    snapshot.offsetX + LOGICAL_WIDTH * snapshot.scale;
  const logicalBottomEdge =
    snapshot.offsetY + logicalHeight * snapshot.scale;
  const capsule = resolveLogicalCapsule(systemInfo?.capsule, snapshot);

  let left = clamp(
    (edges.left - logicalLeftEdge) / scale,
    0,
    LOGICAL_WIDTH,
  );
  let top = clamp(
    (edges.top - logicalTopEdge) / scale,
    0,
    logicalHeight,
  );
  let right = clamp(
    (logicalRightEdge - edges.right) / scale,
    0,
    LOGICAL_WIDTH,
  );
  let bottom = clamp(
    (logicalBottomEdge - edges.bottom) / scale,
    0,
    logicalHeight,
  );
  if (left + right > LOGICAL_WIDTH) {
    const factor = LOGICAL_WIDTH / (left + right);
    left *= factor;
    right *= factor;
  }
  if (top + bottom > logicalHeight) {
    const factor = logicalHeight / (top + bottom);
    top *= factor;
    bottom *= factor;
  }
  const round = (value: number): number => Math.round(value * 100) / 100;
  const rawTop = round(top);
  const rawBottom = round(bottom);
  const bottomSafe = round(
    Math.min(logicalHeight, Math.max(rawBottom, MIN_CORNER_SAFE_DESIGN_PX)),
  );
  const statusBarLogical = resolveStatusBarLogical(systemInfo, scale);
  const topStartRaw = capsule
    ? Math.max(rawTop, capsule.bottom + TOP_START_GAP)
    : Math.max(
        rawTop,
        statusBarLogical,
        FALLBACK_TOP_SAFE_DESIGN_PX,
      );
  const topStart = round(
    Math.min(Math.max(0, logicalHeight - bottomSafe), Math.max(0, topStartRaw)),
  );
  return Object.freeze({
    top: rawTop,
    right: round(right),
    bottom: rawBottom,
    left: round(left),
    contentWidth: round(LOGICAL_WIDTH - left - right),
    contentHeight: round(logicalHeight - top - bottom),
    logicalHeight: round(logicalHeight),
    topStart,
    bottomSafe,
    ...(capsule ? { capsule } : {}),
  });
}

function resolveStatusBarLogical(
  systemInfo: PlatformSystemInfo | undefined,
  scale: number,
): number {
  const statusBarHeight = systemInfo?.statusBarHeight;
  if (
    typeof statusBarHeight !== "number" ||
    !Number.isFinite(statusBarHeight) ||
    statusBarHeight <= 0
  ) {
    return 0;
  }
  return statusBarHeight / scale;
}

function resolveLogicalCapsule(
  capsule: PlatformCapsuleRect | undefined,
  snapshot: ViewportSnapshot,
): LogicalCapsuleRect | null {
  if (!capsule) {
    return null;
  }
  const scale = snapshot.scale > 0 ? snapshot.scale : 1;
  const x = (capsule.left - snapshot.offsetX) / scale;
  const y = (capsule.top - snapshot.offsetY) / scale;
  const width = capsule.width / scale;
  const height = capsule.height / scale;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  const round = (value: number): number => Math.round(value * 100) / 100;
  return Object.freeze({
    x: round(x),
    y: round(y),
    width: round(width),
    height: round(height),
    right: round(x + width),
    bottom: round(y + height),
  });
}

export const CAPSULE_CONTENT_GAP = 8;
export const TOP_BAR_NORMAL_RIGHT_MARGIN = 16;
export const TOP_START_GAP = 8;
export const FALLBACK_TOP_SAFE_DESIGN_PX = 88;
export const MIN_CORNER_SAFE_DESIGN_PX = 32;

export function getCapsuleAwareContentRight(
  capsule: LogicalCapsuleRect | null | undefined,
  topBarTop: number,
  topBarBottom: number,
  _fallbackCapsuleAvoid: number = 200,
): number {
  const normalRight = LOGICAL_WIDTH - TOP_BAR_NORMAL_RIGHT_MARGIN;
  if (!capsule) {
    return normalRight;
  }
  const overlapsVertically =
    capsule.bottom > topBarTop && capsule.y < topBarBottom;
  if (!overlapsVertically) {
    return normalRight;
  }
  return Math.max(
    0,
    Math.min(normalRight, Math.round(capsule.x - CAPSULE_CONTENT_GAP)),
  );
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
