import {
  previewTechChoice,
  type DrawTechOfferResult,
  type ProvisionalTechResult,
  type SideTechState,
  type TechAppliedResult,
  type TechConfig,
  type TechDelta,
  type TechFailure,
  type TechFailureCode,
  type TechTrigger,
} from "../core/tech/index.ts";
import type { MatchController } from "../core/match/index.ts";
import type {
  TechNotice,
  TechResolution,
  TechSession,
  TechSessionEvent,
} from "../view/pages/tech.ts";

export interface MatchTechSessionOptions {
  readonly match: MatchController;
  readonly config: TechConfig;
  readonly side?: "player";
  readonly now?: () => number;
  readonly onEvent?: (event: TechSessionEvent) => void;
}

function failureText(failure: TechFailure): string {
  if (failure.code === "ALREADY_CONFIRMED") return "科技已确认，不可改选";
  if (failure.code === "NO_OFFER") return "当前没有可确认的科技";
  if (failure.code === "NO_DEFAULT") return "本轮没有可选科技";
  return failure.message;
}

function confirmMessage(trigger: TechTrigger, tech: TechDelta): string {
  if (trigger === "timeout") return `已自动确认暂选科技：${tech.name}`;
  if (trigger === "lock") return `已随锁定确认暂选科技：${tech.name}`;
  return `已确认科技：${tech.name}`;
}

export function createMatchTechSession(
  options: MatchTechSessionOptions,
): TechSession {
  const { match, config } = options;
  const side = options.side ?? "player";
  const now = options.now ?? Date.now;
  let panelClosed = false;
  let notice: TechNotice | null = null;
  let lastResolution: TechResolution | null = null;

  const emit = (event: TechSessionEvent): void => {
    options.onEvent?.(event);
  };

  const stateOf = (): SideTechState => {
    const base = match.getSideTechState(side);
    return base.panelClosed === panelClosed
      ? base
      : Object.freeze({ ...base, panelClosed });
  };

  const toFailure = (failure: { code: string; message: string }): TechFailure =>
    Object.freeze({
      ok: false as const,
      code: failure.code as TechFailureCode,
      message: failure.message,
    });

  const commitOnLock = (): TechAppliedResult => {
    const state = stateOf();
    if (state.confirmedOptionId !== null) {
      return {
        ok: true,
        state,
        applied: false,
        alreadyConfirmed: true,
        trigger: "lock",
        tech: null,
      };
    }
    const failure = Object.freeze({
      ok: false as const,
      code: "NO_OFFER" as const,
      message: "lock commit is applied atomically by the match controller",
    });
    notice = { tone: "warning", text: failureText(failure) };
    return failure;
  };

  return {
    getConfig(): TechConfig {
      return config;
    },
    getState(): SideTechState {
      return stateOf();
    },
    setState(): void {
      // The match controller owns the authoritative tech state.
    },
    getNotice(): TechNotice | null {
      return notice;
    },
    clearNotice(): void {
      notice = null;
    },
    setNotice(next: TechNotice | null): void {
      notice = next;
    },
    getLastResolution(): TechResolution | null {
      return lastResolution;
    },
    openRound(round: number, _stream): DrawTechOfferResult {
      const state = stateOf();
      if (state.offer && state.offer.round === round) {
        return { ok: true, state, offer: state.offer, reused: true };
      }
      const failure = Object.freeze({
        ok: false as const,
        code: "NO_OFFER" as const,
        message: "match controller owns the tech offer",
      });
      notice = { tone: "warning", text: failureText(failure) };
      return failure;
    },
    select(optionId: string | null): ProvisionalTechResult {
      const result = match.setProvisionalTech(side, optionId);
      if (!result.ok) {
        if (result.code !== "ALREADY_CONFIRMED") {
          notice = { tone: "warning", text: failureText(result) };
        }
        return result;
      }
      emit({ type: "provisional", optionId: result.optionId });
      return result;
    },
    preview(optionId: string) {
      return previewTechChoice(config, stateOf(), optionId);
    },
    confirm(optionId?: string): TechAppliedResult {
      const before = stateOf();
      const outcome = match.confirmTech(side, optionId, now());
      if (!outcome.ok) {
        const failure = toFailure(outcome);
        notice = { tone: "warning", text: failureText(failure) };
        return failure;
      }
      const commit = outcome.result;
      const after = stateOf();
      if (commit.applied && commit.delta) {
        const usedProvisional =
          before.provisionalOptionId === commit.delta.techId;
        const message = confirmMessage("confirm", commit.delta);
        notice = { tone: "success", text: message };
        lastResolution = Object.freeze({
          trigger: "confirm",
          applied: true,
          usedProvisional,
          tech: commit.delta,
        });
        emit({
          type: "confirmed",
          trigger: "confirm",
          applied: true,
          alreadyConfirmed: false,
          tech: commit.delta,
          message,
        });
        return {
          ok: true,
          state: after,
          applied: true,
          alreadyConfirmed: false,
          trigger: "confirm",
          tech: commit.delta,
        };
      }
      if (commit.alreadyConfirmed) {
        notice = { tone: "info", text: "科技已确认，不可改选" };
        lastResolution = Object.freeze({
          trigger: "confirm",
          applied: false,
          usedProvisional: false,
          tech: null,
        });
        emit({
          type: "confirmed",
          trigger: "confirm",
          applied: false,
          alreadyConfirmed: true,
          tech: null,
          message: null,
        });
        return {
          ok: true,
          state: after,
          applied: false,
          alreadyConfirmed: true,
          trigger: "confirm",
          tech: null,
        };
      }
      return {
        ok: true,
        state: after,
        applied: false,
        alreadyConfirmed: false,
        trigger: "confirm",
        tech: null,
      };
    },
    closePanel(): SideTechState {
      panelClosed = true;
      emit({ type: "closed" });
      return stateOf();
    },
    reopenPanel(): SideTechState {
      panelClosed = false;
      emit({ type: "reopened" });
      return stateOf();
    },
    commitOnLock,
    resolveDeadline(): TechAppliedResult {
      return commitOnLock();
    },
  };
}
