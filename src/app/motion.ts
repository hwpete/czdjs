import type { Page } from "./types.ts";

export type TransitionKind =
  | "none"
  | "fade"
  | "slide-left"
  | "slide-right"
  | "push"
  | "pop";

export interface AppMotionOptions {
  readonly enabled?: boolean;
  readonly pageDurationMs?: number;
  readonly fadeDurationMs?: number;
  readonly popDurationMs?: number;
  readonly overlayDurationMs?: number;
  readonly reducedDurationMs?: number;
  readonly duplicateTapGuardMs?: number;
  readonly pushKind?: TransitionKind;
  readonly popKind?: TransitionKind;
  readonly replaceKind?: TransitionKind;
  readonly reducedMotion?: () => boolean;
}

export interface ResolvedAppMotion {
  readonly enabled: boolean;
  readonly pageDurationMs: number;
  readonly fadeDurationMs: number;
  readonly popDurationMs: number;
  readonly overlayDurationMs: number;
  readonly reducedDurationMs: number;
  readonly duplicateTapGuardMs: number;
  readonly pushKind: TransitionKind;
  readonly popKind: TransitionKind;
  readonly replaceKind: TransitionKind;
  readonly reducedMotion: () => boolean;
}

export const DEFAULT_PAGE_TRANSITION_MS = 240;
export const DEFAULT_FADE_TRANSITION_MS = 200;
export const DEFAULT_POP_TRANSITION_MS = 200;
export const DEFAULT_OVERLAY_TRANSITION_MS = 180;
export const DEFAULT_REDUCED_TRANSITION_MS = 60;
export const DEFAULT_DUPLICATE_TAP_GUARD_MS = 120;
export const DUPLICATE_TAP_RADIUS = 36;
export const OVERLAY_ENTER_SCALE_FROM = 0.96;

function duration(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

export function resolveAppMotion(
  options: AppMotionOptions = {},
): ResolvedAppMotion {
  const enabled = options.enabled !== false;
  return Object.freeze({
    enabled,
    pageDurationMs: enabled
      ? duration(options.pageDurationMs, DEFAULT_PAGE_TRANSITION_MS)
      : 0,
    fadeDurationMs: enabled
      ? duration(options.fadeDurationMs, DEFAULT_FADE_TRANSITION_MS)
      : 0,
    popDurationMs: enabled
      ? duration(options.popDurationMs, DEFAULT_POP_TRANSITION_MS)
      : 0,
    overlayDurationMs: enabled
      ? duration(options.overlayDurationMs, DEFAULT_OVERLAY_TRANSITION_MS)
      : 0,
    reducedDurationMs: enabled
      ? duration(options.reducedDurationMs, DEFAULT_REDUCED_TRANSITION_MS)
      : 0,
    duplicateTapGuardMs: enabled
      ? duration(options.duplicateTapGuardMs, DEFAULT_DUPLICATE_TAP_GUARD_MS)
      : 0,
    pushKind: options.pushKind ?? "slide-left",
    popKind: options.popKind ?? "slide-right",
    replaceKind: options.replaceKind ?? "fade",
    reducedMotion: options.reducedMotion ?? (() => false),
  });
}

export interface PageTransition {
  readonly from: Page | null;
  readonly kind: TransitionKind;
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface OverlayAnimation {
  readonly startedAt: number;
  readonly durationMs: number;
  readonly phase: "enter" | "exit";
}

export interface PageTransitionFrame {
  readonly style: "none" | "slide-in" | "slide-out" | "fade-out" | "fade-in";
  readonly offsetX: number;
  readonly scrimAlpha: number;
}

export interface OverlayTransitionFrame {
  readonly alpha: number;
  readonly scale: number;
}

export interface TapPoint {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

export function transitionProgress(
  startedAt: number,
  durationMs: number,
  at: number,
): number {
  if (durationMs <= 0) {
    return 1;
  }
  const raw = (at - startedAt) / durationMs;
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return raw >= 1 ? 1 : raw;
}

export function easeOutCubic(progress: number): number {
  const clamped = progress <= 0 ? 0 : progress >= 1 ? 1 : progress;
  const inverted = 1 - clamped;
  return 1 - inverted * inverted * inverted;
}

export function pageTransitionDurationMs(
  kind: TransitionKind,
  motion: ResolvedAppMotion,
  reducedMotion: boolean,
): number {
  if (!motion.enabled || kind === "none") {
    return 0;
  }
  if (reducedMotion) {
    return motion.reducedDurationMs;
  }
  if (kind === "fade") {
    return motion.fadeDurationMs;
  }
  if (kind === "pop" || kind === "slide-right") {
    return motion.popDurationMs;
  }
  return motion.pageDurationMs;
}

export function resolvePageTransitionFrame(
  kind: TransitionKind,
  progress: number,
  reducedMotion: boolean,
  width: number,
): PageTransitionFrame {
  if (kind === "none" || progress >= 1) {
    return Object.freeze({ style: "none", offsetX: 0, scrimAlpha: 0 });
  }
  if (reducedMotion) {
    return Object.freeze({
      style: "fade-in",
      offsetX: 0,
      scrimAlpha: Math.max(0, 1 - easeOutCubic(progress)),
    });
  }
  if (kind === "fade") {
    if (progress < 0.5) {
      return Object.freeze({
        style: "fade-out",
        offsetX: 0,
        scrimAlpha: easeOutCubic(progress / 0.5),
      });
    }
    return Object.freeze({
      style: "fade-in",
      offsetX: 0,
      scrimAlpha: 1 - easeOutCubic((progress - 0.5) / 0.5),
    });
  }
  const eased = easeOutCubic(progress);
  if (kind === "slide-left" || kind === "push") {
    return Object.freeze({
      style: "slide-in",
      offsetX: (1 - eased) * width,
      scrimAlpha: 0,
    });
  }
  return Object.freeze({
    style: "slide-out",
    offsetX: eased * width,
    scrimAlpha: 0,
  });
}

export function resolveOverlayTransitionFrame(
  progress: number,
  reducedMotion: boolean,
  entering: boolean,
): OverlayTransitionFrame {
  const eased = easeOutCubic(progress);
  const visibility = entering ? eased : 1 - eased;
  const scale = reducedMotion
    ? 1
    : OVERLAY_ENTER_SCALE_FROM + (1 - OVERLAY_ENTER_SCALE_FROM) * eased;
  return Object.freeze({
    alpha: visibility <= 0 ? 0 : visibility >= 1 ? 1 : visibility,
    scale,
  });
}

export function isDuplicateTap(
  previous: TapPoint | null,
  x: number,
  y: number,
  at: number,
  lastNavigationAt: number,
  guardMs: number,
): boolean {
  if (guardMs <= 0 || previous === null) {
    return false;
  }
  if (at - lastNavigationAt >= guardMs) {
    return false;
  }
  if (at - previous.at >= guardMs) {
    return false;
  }
  return Math.hypot(x - previous.x, y - previous.y) <= DUPLICATE_TAP_RADIUS;
}
