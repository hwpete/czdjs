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

interface PointSample {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function collectPoints(event: PlatformTouchEvent): PointSample[] {
  const collected: PointSample[] = [];
  const seen = new Set<number>();
  const candidates = [...(event.changedTouches ?? []), ...(event.touches ?? [])];
  for (const point of candidates) {
    const id = finiteOr(point.identifier, 0);
    if (seen.has(id)) continue;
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
    seen.add(id);
    collected.push({ id, x, y });
  }
  return collected;
}

export function createInputDispatcher(
  options: InputDispatcherOptions,
): InputDispatcher {
  const viewport = options.viewport;
  const longPressMs = options.longPressMs ?? DEFAULT_LONG_PRESS_MS;
  const moveTolerance = options.moveTolerance ?? DEFAULT_MOVE_TOLERANCE;
  const now = options.now ?? Date.now;
  const active = new Map<number, ActivePointer>();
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

  const updatePosition = (pointer: ActivePointer, sample: PointSample): void => {
    pointer.screenX = sample.x;
    pointer.screenY = sample.y;
  };

  const finishPointer = (
    pointer: ActivePointer,
    phase: "end" | "cancel",
    at: number,
  ): void => {
    const elapsed = Math.max(0, at - pointer.startTime);
    if (phase === "cancel") {
      emit("cancel", pointer.screenX, pointer.screenY, pointer.pointerId, at, elapsed);
      return;
    }
    const qualifiesAsTap = !pointer.moved && !pointer.longFired;
    if (qualifiesAsTap && elapsed >= longPressMs) {
      pointer.longFired = true;
      emit("longPress", pointer.screenX, pointer.screenY, pointer.pointerId, at, elapsed);
    }
    emit("end", pointer.screenX, pointer.screenY, pointer.pointerId, at, elapsed);
    if (qualifiesAsTap && !pointer.longFired) {
      emit("tap", pointer.screenX, pointer.screenY, pointer.pointerId, at, elapsed);
    }
  };

  return {
    handleTouch(phase, event) {
      if (disposed) {
        return;
      }
      const at = now();
      if (phase === "start") {
        for (const sample of collectPoints(event)) {
          if (active.has(sample.id)) continue;
          active.set(sample.id, {
            pointerId: sample.id,
            screenX: sample.x,
            screenY: sample.y,
            startScreenX: sample.x,
            startScreenY: sample.y,
            startTime: at,
            moved: false,
            longFired: false,
          });
          emit("start", sample.x, sample.y, sample.id, at, 0);
        }
        return;
      }

      if (phase === "move") {
        if (active.size === 0) return;
        const samples = collectPoints(event);
        const movedIds = new Set<number>();
        for (const sample of samples) {
          const pointer = active.get(sample.id);
          if (!pointer) continue;
          updatePosition(pointer, sample);
          movedIds.add(sample.id);
        }
        if (movedIds.size === 0) {
          for (const sample of samples) {
            const pointer = active.get(sample.id);
            if (pointer) updatePosition(pointer, sample);
          }
        }
        const ordered = [...active.values()].sort((a, b) => a.pointerId - b.pointerId);
        for (const pointer of ordered) {
          if (samples.length > 0 && !movedIds.has(pointer.pointerId)) continue;
          if (
            distance(
              pointer.screenX,
              pointer.screenY,
              pointer.startScreenX,
              pointer.startScreenY,
            ) > moveTolerance
          ) {
            pointer.moved = true;
          }
          emit(
            "move",
            pointer.screenX,
            pointer.screenY,
            pointer.pointerId,
            at,
            Math.max(0, at - pointer.startTime),
          );
        }
        return;
      }

      if (active.size === 0) {
        return;
      }

      const explicitSamples = collectPoints({
        changedTouches: event.changedTouches,
      });
      const targetIds =
        explicitSamples.length > 0
          ? explicitSamples.map((sample) => sample.id)
          : [...active.keys()];
      const sampleById = new Map<number, PointSample>();
      for (const sample of explicitSamples) sampleById.set(sample.id, sample);
      const ending = targetIds
        .map((id) => active.get(id))
        .filter((pointer): pointer is ActivePointer => pointer !== undefined)
        .sort((a, b) => a.pointerId - b.pointerId);

      if (phase === "end" || phase === "cancel") {
        for (const pointer of ending) {
          const sample = sampleById.get(pointer.pointerId);
          if (sample) updatePosition(pointer, sample);
          active.delete(pointer.pointerId);
          finishPointer(pointer, phase, at);
        }
        return;
      }
    },
    tick(at?: number): void {
      if (disposed || active.size === 0) {
        return;
      }
      const timestamp = at ?? now();
      const ordered = [...active.values()].sort((a, b) => a.pointerId - b.pointerId);
      for (const pointer of ordered) {
        if (pointer.longFired || pointer.moved) continue;
        const elapsed = Math.max(0, timestamp - pointer.startTime);
        if (elapsed >= longPressMs) {
          pointer.longFired = true;
          emit("longPress", pointer.screenX, pointer.screenY, pointer.pointerId, timestamp, elapsed);
        }
      }
    },
    isPressed() {
      return active.size > 0;
    },
    dispose() {
      disposed = true;
      active.clear();
    },
  };
}
