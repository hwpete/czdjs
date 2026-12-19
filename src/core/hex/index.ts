export interface AxialCoord {
  readonly q: number;
  readonly r: number;
}

export interface OffsetCoord {
  readonly col: number;
  readonly row: number;
}

export interface SlotOffset {
  readonly dq: number;
  readonly dr: number;
}

export interface PixelFixed {
  readonly x: number;
  readonly y: number;
}

export interface PixelPx {
  readonly x: number;
  readonly y: number;
}

export type Side = "ally" | "enemy";

export const HEX_COLS = 20;
export const HEX_ROWS = 30;
export const HEX_SIZE_PX = 18;
export const HEX_STEP_MILLI_PX = 31177;
export const HEX_ROW_HEIGHT_PX = 27;
export const HEX_MAP_WIDTH_PX = 628;
export const HEX_MAP_HEIGHT_PX = 819;
export const HEX_ORIGIN_X = 56.0251;
export const HEX_ORIGIN_Y = 88.5;

export const PIXEL_FIXED_SCALE = 10000;
export const HEX_STEP_FIXED = 311770;
export const HEX_ROW_HEIGHT_FIXED = 270000;
export const HEX_ORIGIN_X_FIXED = 560251;
export const HEX_ORIGIN_Y_FIXED = 885000;

export const AXIAL_DIRECTIONS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
] as const satisfies readonly AxialCoord[];

export function offsetToAxial(col: number, row: number): AxialCoord {
  return { q: col - Math.floor(row / 2), r: row };
}

export function axialToOffset(coord: AxialCoord): OffsetCoord {
  return { col: coord.q + Math.floor(coord.r / 2), row: coord.r };
}

export function axialAdd(left: AxialCoord, right: AxialCoord): AxialCoord {
  return { q: left.q + right.q, r: left.r + right.r };
}

export function axialSub(left: AxialCoord, right: AxialCoord): AxialCoord {
  return { q: left.q - right.q, r: left.r - right.r };
}

export function axialNeighbors(coord: AxialCoord): AxialCoord[] {
  return AXIAL_DIRECTIONS.map((direction) => axialAdd(coord, direction));
}

export function hexDistance(from: AxialCoord, to: AxialCoord): number {
  const dq = to.q - from.q;
  const dr = to.r - from.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

export function mirrorOffset(col: number, row: number): OffsetCoord {
  return { col: HEX_COLS - 1 - col, row: HEX_ROWS - 1 - row };
}

export function mirrorAxial(coord: AxialCoord): AxialCoord {
  return { q: 5 - coord.q, r: 29 - coord.r };
}

export function mirrorSlotOffset(offset: SlotOffset): SlotOffset {
  return { dq: 0 - offset.dq, dr: 0 - offset.dr };
}

export function formationSlotAxial(
  general: AxialCoord,
  offset: SlotOffset,
  side: Side,
): AxialCoord {
  const applied = side === "enemy" ? mirrorSlotOffset(offset) : offset;
  return { q: general.q + applied.dq, r: general.r + applied.dr };
}

export function isOffsetInGrid(col: number, row: number): boolean {
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < HEX_COLS &&
    row >= 0 &&
    row < HEX_ROWS
  );
}

export function isAxialInGrid(coord: AxialCoord): boolean {
  if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r)) {
    return false;
  }
  const offset = axialToOffset(coord);
  return isOffsetInGrid(offset.col, offset.row);
}

export function axialToPixelFixed(coord: AxialCoord): PixelFixed {
  const x =
    HEX_ORIGIN_X_FIXED + (HEX_STEP_FIXED * (2 * coord.q + coord.r)) / 2;
  const y = HEX_ORIGIN_Y_FIXED + HEX_ROW_HEIGHT_FIXED * coord.r;
  return { x, y };
}

export function offsetToPixelFixed(coord: OffsetCoord): PixelFixed {
  return axialToPixelFixed(offsetToAxial(coord.col, coord.row));
}

export function pixelFixedToPx(pixel: PixelFixed): PixelPx {
  return {
    x: pixel.x / PIXEL_FIXED_SCALE,
    y: pixel.y / PIXEL_FIXED_SCALE,
  };
}
