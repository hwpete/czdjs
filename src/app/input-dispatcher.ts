import type { PlatformTouchEvent, PlatformTouchPhase } from "../platform/types.ts";
import type { Viewport } from "../view/canvas/viewport.ts";
import type { TouchInput, TouchInputType } from "./types.ts";

export const DEFAULT_LONG_PRESS_MS = 400;
export const DEFAULT_MOVE_TOLERANCE = 12;

export interface InputDispatcherOptions {
  readonly viewport: Viewport;
  readonly onInput: (input: TouchInput) => void;
  readonly longPressMs?: number;
  readonly moveTolerance?: number;
  readonly now?: () => number;
}

export interface InputDispatcher {
  handleTouch(phase: PlatformTouchPhase, event: PlatformTouchEvent): void;
  tick(now?: number): void;
  isPressed(): boolean;
  dispose(): void;
}

interface ActivePointer {
  readonly pointerId: number;
  screenX: number;
  screenY: number;
  readonly startScreenX: number;
  readonly startScreenY: number;
  readonly startTime: number;
  moved: boolean;
  longFired: boolean;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function pickPoint(
  event: PlatformTouchEvent,
  pointerId: number | null,
): { x: number; y: number; id: number } | null {
  const candidates = [...(event.changedTouches ?? []), ...(event.touches ?? [])];
  let chosen = null;
  for (const point of candidates) {
    const id = finiteOr(point.identifier, 0);
    if (pointerId !== null && id !== pointerId) {
      continue;
    }
    const x = point.screenX;
    const y = point.screenY;
    if (
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      typeof y !== "number" ||
      !Number.isFinite(y)
    ) {
      continue;
    }
    chosen = { x, y, id };
    break;
  }
  return chosen;
}

export function createInputDispatcher(
  options: InputDispatcherOptions,
): InputDispatcher {
  const viewport = options.viewport;
  const longPressMs = options.longPressMs ?? DEFAULT_LONG_PRESS_MS;
  const moveTolerance = options.moveTolerance ?? DEFAULT_MOVE_TOLERANCE;
  const now = options.now ?? Date.now;
  let active: ActivePointer | null = null;
  let disposed = false;

  const emit = (
    type: TouchInputType,
    screenX: number,
    screenY: number,
    pointerId: number,
    timestamp: number,
    durationMs: number,
  ): void => {
    const logical = viewport.toLogical(screenX, screenY);
    const input: TouchInput = Object.freeze({
      type,
      x: logical.x,
      y: logical.y,
      screenX,
      screenY,
      pointerId,
      timestamp,
      durationMs,
    });
    options.onInput(input);
  };

  const distance = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): number => Math.hypot(ax - bx, ay - by);

  return {
    handleTouch(phase, event) {
      if (disposed) {
        return;
      }
      if (phase === "start") {
        if (active !== null) {
          return;
        }
        const point = pickPoint(event, null);
        if (!point) {
          return;
        }
        const at = now();
        active = {
          pointerId: point.id,
          screenX: point.x,
          screenY: point.y,
          startScreenX: point.x,
          startScreenY: point.y,
          startTime: at,
          moved: false,
          longFired: false,
        };
        emit("start", point.x, point.y, point.id, at, 0);
        return;
      }

      if (active === null) {
        return;
      }
      const current = active;
      const point = pickPoint(event, current.pointerId);
      if (point) {
        current.screenX = point.x;
        current.screenY = point.y;
      } else if (phase === "move") {
        return;
      }
      const at = now();
      const elapsed = Math.max(0, at - current.startTime);

      if (phase === "move") {
        if (
          distance(
            current.screenX,
            current.screenY,
            current.startScreenX,
            current.startScreenY,
          ) > moveTolerance
        ) {
          current.moved = true;
        }
        emit(
          "move",
          current.screenX,
          current.screenY,
          current.pointerId,
          at,
          elapsed,
        );
        return;
      }

      if (phase === "end") {
        const qualifiesAsTap = !current.moved && !current.longFired;
        if (qualifiesAsTap && elapsed >= longPressMs) {
          current.longFired = true;
          emit(
            "longPress",
            current.screenX,
            current.screenY,
            current.pointerId,
            at,
            elapsed,
          );
        }
        emit(
          "end",
          current.screenX,
          current.screenY,
          current.pointerId,
          at,
          elapsed,
        );
        if (qualifiesAsTap && !current.longFired) {
          emit(
            "tap",
            current.screenX,
            current.screenY,
            current.pointerId,
            at,
            elapsed,
          );
        }
        active = null;
        return;
      }

      emit(
        "cancel",
        current.screenX,
        current.screenY,
        current.pointerId,
        at,
        elapsed,
      );
      active = null;
    },
    tick(at?: number): void {
      if (disposed || active === null) {
        return;
      }
      if (active.longFired || active.moved) {
        return;
      }
      const timestamp = at ?? now();
      const elapsed = Math.max(0, timestamp - active.startTime);
      if (elapsed >= longPressMs) {
        active.longFired = true;
        emit(
          "longPress",
          active.screenX,
          active.screenY,
          active.pointerId,
          timestamp,
          elapsed,
        );
      }
    },
    isPressed() {
      return active !== null;
    },
    dispose() {
      disposed = true;
      active = null;
    },
  };
}
