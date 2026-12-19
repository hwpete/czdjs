import type { PlatformCanvas2DContext } from "../../platform/types.ts";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface NineSliceCell {
  readonly row: 0 | 1 | 2;
  readonly column: 0 | 1 | 2;
  readonly source: Rect;
  readonly dest: Rect;
}

export type NineSlicePaint = (
  context: PlatformCanvas2DContext,
  cell: NineSliceCell,
) => void;

function clampInsetPair(
  first: number,
  second: number,
  total: number,
): readonly [number, number] {
  const safeFirst = Math.max(0, first);
  const safeSecond = Math.max(0, second);
  const sum = safeFirst + safeSecond;
  if (sum <= total || sum === 0) {
    return [safeFirst, safeSecond];
  }
  const factor = total / sum;
  return [safeFirst * factor, safeSecond * factor];
}

export function computeNineSlice(
  source: Rect,
  dest: Rect,
  insets: Insets,
): NineSliceCell[] {
  const [left, right] = clampInsetPair(insets.left, insets.right, dest.width);
  const [top, bottom] = clampInsetPair(insets.top, insets.bottom, dest.height);
  const sourceWidth = Math.max(0, source.width);
  const sourceHeight = Math.max(0, source.height);
  const sourceLeft = Math.min(left, sourceWidth);
  const sourceRight = Math.min(right, Math.max(0, sourceWidth - sourceLeft));
  const sourceTop = Math.min(top, sourceHeight);
  const sourceBottom = Math.min(
    bottom,
    Math.max(0, sourceHeight - sourceTop),
  );

  const srcX = [
    source.x,
    source.x + sourceLeft,
    source.x + sourceWidth - sourceRight,
  ];
  const srcW = [
    sourceLeft,
    Math.max(0, sourceWidth - sourceLeft - sourceRight),
    sourceRight,
  ];
  const srcY = [
    source.y,
    source.y + sourceTop,
    source.y + sourceHeight - sourceBottom,
  ];
  const srcH = [
    sourceTop,
    Math.max(0, sourceHeight - sourceTop - sourceBottom),
    sourceBottom,
  ];

  const dstX = [dest.x, dest.x + left, dest.x + dest.width - right];
  const dstW = [
    left,
    Math.max(0, dest.width - left - right),
    right,
  ];
  const dstY = [dest.y, dest.y + top, dest.y + dest.height - bottom];
  const dstH = [
    top,
    Math.max(0, dest.height - top - bottom),
    bottom,
  ];

  const cells: NineSliceCell[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      cells.push({
        row: row as 0 | 1 | 2,
        column: column as 0 | 1 | 2,
        source: Object.freeze({
          x: srcX[column],
          y: srcY[row],
          width: srcW[column],
          height: srcH[row],
        }),
        dest: Object.freeze({
          x: dstX[column],
          y: dstY[row],
          width: dstW[column],
          height: dstH[row],
        }),
      });
    }
  }
  return cells;
}

export function drawNineSlice(
  context: PlatformCanvas2DContext,
  cells: readonly NineSliceCell[],
  paint: NineSlicePaint,
): void {
  for (const cell of cells) {
    if (cell.dest.width <= 0 || cell.dest.height <= 0) {
      continue;
    }
    paint(context, cell);
  }
}
