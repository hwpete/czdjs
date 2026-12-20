export const PRESS_FEEDBACK_MS = 120;
export const PRESS_MOVE_TOLERANCE = 24;

export interface PressPoint {
  readonly x: number;
  readonly y: number;
}

let active = false;
let pointX = 0;
let pointY = 0;
let pressedAt = Number.NEGATIVE_INFINITY;
let clockMs = 0;

export function setPressClock(now: number): void {
  if (Number.isFinite(now)) {
    clockMs = now;
  }
}

export function beginPress(x: number, y: number, at: number): void {
  if (Number.isFinite(at)) {
    clockMs = at;
  }
  active = true;
  pointX = x;
  pointY = y;
  pressedAt = clockMs;
}

export function movePress(
  x: number,
  y: number,
  tolerance: number = PRESS_MOVE_TOLERANCE,
): void {
  if (!active) {
    return;
  }
  if (Math.hypot(x - pointX, y - pointY) > tolerance) {
    active = false;
    pressedAt = Number.NEGATIVE_INFINITY;
  }
}

export function endPress(at: number): void {
  if (Number.isFinite(at)) {
    clockMs = at;
  }
  active = false;
}

export function isPressVisualActive(): boolean {
  if (pressedAt === Number.NEGATIVE_INFINITY) {
    return false;
  }
  return active || clockMs < pressedAt + PRESS_FEEDBACK_MS;
}

export function getActivePressPoint(): PressPoint | null {
  if (!isPressVisualActive()) {
    return null;
  }
  return Object.freeze({ x: pointX, y: pointY });
}

export interface PressRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function isPressInsideRect(rect: PressRect, margin = 0): boolean {
  const point = getActivePressPoint();
  if (!point) {
    return false;
  }
  return (
    point.x >= rect.x - margin &&
    point.x <= rect.x + rect.width + margin &&
    point.y >= rect.y - margin &&
    point.y <= rect.y + rect.height + margin
  );
}

export function resetPressFeedback(): void {
  active = false;
  pointX = 0;
  pointY = 0;
  pressedAt = Number.NEGATIVE_INFINITY;
  clockMs = 0;
}
