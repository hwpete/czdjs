import { fail, ok } from "../../platform/types.ts";
import type {
  Platform,
  PlatformCanvas,
  PlatformCanvas2DContext,
  PlatformResult,
  PlatformSystemInfo,
} from "../../platform/types.ts";

export const LOGICAL_WIDTH = 750;
export const LOGICAL_HEIGHT = 1334;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ViewportSnapshot {
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly pixelRatio: number;
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly backingWidth: number;
  readonly backingHeight: number;
}

export interface Viewport extends ViewportSnapshot {
  toLogical(screenX: number, screenY: number): Point;
  snapshot(): ViewportSnapshot;
}

export interface CanvasSurface {
  readonly canvas: PlatformCanvas;
  readonly context: PlatformCanvas2DContext;
  readonly viewport: Viewport;
}

function finitePositive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computeViewport(
  systemInfo: PlatformSystemInfo = {},
): Viewport {
  const screenWidth = finitePositive(
    systemInfo.screenWidth,
    finitePositive(systemInfo.windowWidth, 375),
  );
  const screenHeight = finitePositive(
    systemInfo.screenHeight,
    finitePositive(systemInfo.windowHeight, 667),
  );
  const pixelRatio = finitePositive(systemInfo.pixelRatio, 1);
  const widthScale = screenWidth / LOGICAL_WIDTH;
  const heightScale = screenHeight / LOGICAL_HEIGHT;
  const fillsPortrait =
    screenHeight >= screenWidth && heightScale >= widthScale;
  const scale = fillsPortrait
    ? widthScale
    : Math.min(widthScale, heightScale);
  const logicalHeight = fillsPortrait
    ? round(screenHeight / scale, 4)
    : LOGICAL_HEIGHT;
  const offsetX = (screenWidth - LOGICAL_WIDTH * scale) / 2;
  const offsetY = fillsPortrait
    ? 0
    : (screenHeight - LOGICAL_HEIGHT * scale) / 2;
  const backingWidth = Math.max(1, Math.round(screenWidth * pixelRatio));
  const backingHeight = Math.max(1, Math.round(screenHeight * pixelRatio));
  const snapshot: ViewportSnapshot = Object.freeze({
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight,
    screenWidth,
    screenHeight,
    pixelRatio,
    scale: round(scale, 6),
    offsetX: round(offsetX, 4),
    offsetY: round(offsetY, 4),
    backingWidth,
    backingHeight,
  });
  return Object.freeze({
    ...snapshot,
    toLogical(screenX: number, screenY: number): Point {
      return {
        x: round((screenX - snapshot.offsetX) / snapshot.scale, 2),
        y: round((screenY - snapshot.offsetY) / snapshot.scale, 2),
      };
    },
    snapshot(): ViewportSnapshot {
      return snapshot;
    },
  });
}

export function createCanvasSurface(
  platform: Platform,
): PlatformResult<CanvasSurface> {
  const infoResult = platform.canvas.getSystemInfo();
  const systemInfo = infoResult.ok ? infoResult.value : {};
  const viewport = computeViewport(systemInfo);
  const canvasResult = platform.canvas.createCanvas();
  if (!canvasResult.ok) {
    return canvasResult;
  }
  const canvas = canvasResult.value;
  canvas.width = viewport.backingWidth;
  canvas.height = viewport.backingHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    return fail("failed", "canvas 2d context unavailable");
  }
  return ok({ canvas, context, viewport });
}
