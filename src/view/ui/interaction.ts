export interface ActionGateOptions {
  readonly debounceMs?: number;
  readonly swipeLockMs?: number;
  readonly now?: () => number;
}

export type ActionGateReason = "started" | "duplicate" | "swipe_locked";

export interface ActionGateDecision {
  readonly allowed: boolean;
  readonly reason: ActionGateReason;
  readonly processing: boolean;
  readonly actionId: string;
}

export interface ActionGate {
  tryBegin(actionId: string): ActionGateDecision;
  isProcessing(at?: number): boolean;
  noteSwipeEnd(at?: number): void;
  isSwipeLocked(at?: number): boolean;
  reset(): void;
}

export function createActionGate(
  options: ActionGateOptions = {},
): ActionGate {
  const debounceMs = options.debounceMs ?? 200;
  const swipeLockMs = options.swipeLockMs ?? 200;
  const now = options.now ?? Date.now;
  let processingUntil = 0;
  let swipeLockedUntil = 0;

  const isProcessing = (at: number = now()): boolean => at < processingUntil;
  const isSwipeLocked = (at: number = now()): boolean =>
    at < swipeLockedUntil;

  return {
    tryBegin(actionId: string): ActionGateDecision {
      const at = now();
      if (at < swipeLockedUntil) {
        return Object.freeze({
          allowed: false,
          reason: "swipe_locked",
          processing: isProcessing(at),
          actionId,
        });
      }
      if (at < processingUntil) {
        return Object.freeze({
          allowed: false,
          reason: "duplicate",
          processing: true,
          actionId,
        });
      }
      processingUntil = at + debounceMs;
      return Object.freeze({
        allowed: true,
        reason: "started",
        processing: true,
        actionId,
      });
    },
    isProcessing,
    noteSwipeEnd(at?: number) {
      swipeLockedUntil = (at ?? now()) + swipeLockMs;
    },
    isSwipeLocked,
    reset() {
      processingUntil = 0;
      swipeLockedUntil = 0;
    },
  };
}
