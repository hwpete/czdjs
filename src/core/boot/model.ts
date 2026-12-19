import {
  BOOT_ENTER_DELAY_MS,
  BOOT_MIN_DISPLAY_MS,
  BOOT_NO_POPUP_WINDOW_MS,
  BOOT_ROUTE_MAIN,
  BOOT_ROUTE_TEACHING,
  BOOT_STATE_FAILURE,
  BOOT_STATE_LOADING,
  BOOT_STATE_ROUTING,
  BOOT_STATE_VERSION_INCOMPATIBLE,
} from "./constants.ts";
import type { BootStateId } from "./constants.ts";
import type { BootLoadResult } from "./loader.ts";

export type BootPhase =
  | "loading"
  | "failure"
  | "version_incompatible"
  | "routing"
  | "entered";

export type BootRoute =
  | typeof BOOT_ROUTE_TEACHING
  | typeof BOOT_ROUTE_MAIN;

export interface BootModelOptions {
  readonly minDisplayMs?: number;
  readonly enterDelayMs?: number;
  readonly noPopupWindowMs?: number;
}

export interface BootSnapshot {
  readonly phase: BootPhase;
  readonly stateId: BootStateId;
  readonly loadingStartedAt: number;
  readonly loadResolvedAt: number | null;
  readonly routeAt: number | null;
  readonly enteredAt: number | null;
  readonly route: BootRoute | null;
  readonly failure: Extract<BootLoadResult, { ok: false }> | null;
  readonly attempt: number;
  readonly minDisplayMs: number;
  readonly enterDelayMs: number;
  readonly noPopupWindowMs: number;
  readonly popupsAllowedAt: number;
  readonly autoPlayMusic: false;
}

export interface BootModel {
  reset(now: number): BootSnapshot;
  resolve(result: BootLoadResult, now: number): BootSnapshot;
  tick(now: number): BootSnapshot;
  getSnapshot(): BootSnapshot;
  allowPopups(now: number): boolean;
  shouldAutoPlayMusic(): false;
}

function stateIdFor(phase: BootPhase): BootStateId {
  switch (phase) {
    case "failure":
      return BOOT_STATE_FAILURE;
    case "version_incompatible":
      return BOOT_STATE_VERSION_INCOMPATIBLE;
    case "routing":
    case "entered":
      return BOOT_STATE_ROUTING;
    case "loading":
    default:
      return BOOT_STATE_LOADING;
  }
}

export function createBootModel(options: BootModelOptions = {}): BootModel {
  const minDisplayMs = options.minDisplayMs ?? BOOT_MIN_DISPLAY_MS;
  const enterDelayMs = options.enterDelayMs ?? BOOT_ENTER_DELAY_MS;
  const noPopupWindowMs = options.noPopupWindowMs ?? BOOT_NO_POPUP_WINDOW_MS;

  let phase: BootPhase = "loading";
  let loadingStartedAt = 0;
  let loadResolvedAt: number | null = null;
  let routeAt: number | null = null;
  let enteredAt: number | null = null;
  let route: BootRoute | null = null;
  let failure: Extract<BootLoadResult, { ok: false }> | null = null;
  let pendingReady: Extract<BootLoadResult, { ok: true }> | null = null;
  let attempt = 0;

  const snapshot = (): BootSnapshot =>
    Object.freeze({
      phase,
      stateId: stateIdFor(phase),
      loadingStartedAt,
      loadResolvedAt,
      routeAt,
      enteredAt,
      route,
      failure,
      attempt,
      minDisplayMs,
      enterDelayMs,
      noPopupWindowMs,
      popupsAllowedAt: loadingStartedAt + noPopupWindowMs,
      autoPlayMusic: false as const,
    });

  const readyBoundary = (): number =>
    loadResolvedAt === null
      ? Number.POSITIVE_INFINITY
      : Math.max(loadingStartedAt + minDisplayMs, loadResolvedAt);

  const advance = (now: number): void => {
    if (phase === "loading" && pendingReady !== null) {
      const boundary = readyBoundary();
      if (now >= boundary) {
        phase = "routing";
        route = pendingReady.teachingCompleted
          ? BOOT_ROUTE_MAIN
          : BOOT_ROUTE_TEACHING;
        routeAt = boundary + enterDelayMs;
      }
    }
    if (phase === "routing" && routeAt !== null && now >= routeAt) {
      phase = "entered";
      enteredAt = routeAt;
    }
  };

  return {
    reset(now: number) {
      attempt += 1;
      phase = "loading";
      loadingStartedAt = now;
      loadResolvedAt = null;
      routeAt = null;
      enteredAt = null;
      route = null;
      failure = null;
      pendingReady = null;
      return snapshot();
    },
    resolve(result: BootLoadResult, now: number) {
      if (phase !== "loading" || loadResolvedAt !== null) {
        return snapshot();
      }
      loadResolvedAt = now;
      if (result.ok) {
        pendingReady = Object.freeze({
          ok: true as const,
          teachingCompleted: result.teachingCompleted,
        });
      } else {
        phase =
          result.kind === "version_incompatible"
            ? "version_incompatible"
            : "failure";
        failure = Object.freeze({ ...result });
      }
      return snapshot();
    },
    tick(now: number) {
      advance(now);
      return snapshot();
    },
    getSnapshot: snapshot,
    allowPopups(now: number) {
      return now - loadingStartedAt >= noPopupWindowMs;
    },
    shouldAutoPlayMusic() {
      return false as const;
    },
  };
}
