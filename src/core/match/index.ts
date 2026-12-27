import {
  applyDeaths,
  advanceRound,
  createBarracksConfig,
  createSideResourceState,
  performSlotAction,
  recruitDraw,
  recruitFarmer as recruitFarmerFromSlot,
  refreshSlot as refreshBarracksSlot,
  setPhase,
  type BarracksConfig,
  type DeployedEntity,
  type RecruitFarmerResult,
  type RecruitResult,
  type RefreshResult,
  type SideResourceState,
  type SlotActionResult,
} from "../barracks/index.ts";
import {
  CombatEngine,
  createCombatConfig,
  type CombatConfig,
  type CombatRoundResult,
  type CombatState,
  type CombatTickResult,
  type CombatUnitInput,
} from "../combat/index.ts";
import { axialToOffset, offsetToAxial } from "../hex/index.ts";
import type { CanonicalValue } from "../replay/index.ts";
import { MatchRandomStreams, type RngSide } from "../rng/index.ts";
import {
  commitPendingTechAndApplyResources,
  computeGoldBonusPerRound,
  confirmTechAndApplyResources,
  createTechConfig,
  createTechState,
  drawTechOffer,
  isTechRound,
  setProvisionalTech as setProvisionalTechState,
  type ProvisionalTechResult,
  type SelectedTech,
  type SideTechState,
  type TechAppliedSuccess,
  type TechConfig,
  type TechDelta,
  type TechDirection,
  type TechEffectType,
  type TechOffer,
  type TechTrigger,
} from "../tech/index.ts";

export const MATCH_PREP_SECONDS = 30 as const;
export const MATCH_PREP_MS = MATCH_PREP_SECONDS * 1000;
// F-16: retained as the frozen mode_params value (config_version / replay
// compatibility). The state machine no longer waits this duration after locks.
export const MATCH_REVEAL_SECONDS = 2 as const;
export const MATCH_REVEAL_MS = MATCH_REVEAL_SECONDS * 1000;
export const MATCH_BATTLE_SECONDS = 13 as const;
export const MATCH_BATTLE_MS = MATCH_BATTLE_SECONDS * 1000;
export const MATCH_TICK_MS = 100 as const;
export const MATCH_MAX_TICKS = 130 as const;
export const MATCH_ROUNDS_TOTAL = 12 as const;
export const MATCH_TECH_INTERVAL_ROUNDS = 3 as const;
export const AI_LOCK_DELAY_AFTER_PLAYER_MS = 1000 as const;

export class MatchConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatchConfigError";
  }
}

export class MatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatchError";
  }
}

export type MatchSide = "player" | "ai";
export type CombatSide = "ally" | "enemy";

export type MatchPhase =
  | "match_init"
  | "round_start"
  | "prep"
  | "lock_wait"
  | "reveal"
  | "battle"
  | "round_check"
  | "settle"
  | "abort";

export type MatchAbortReason = "quit" | "process_killed" | "exception";

export type MatchOutcome = "player_win" | "ai_win" | "draw" | "aborted";

export type MatchEndReason =
  | "wall_broken"
  | "double_wall"
  | "final_ratio"
  | "ratio_draw"
  | "tick_limit"
  | "quit"
  | "process_killed"
  | "exception";

export interface MatchConfig {
  readonly prepSeconds: number;
  readonly prepMs: number;
  readonly revealSeconds: number;
  readonly revealMs: number;
  readonly battleSeconds: number;
  readonly battleMs: number;
  readonly tickMs: number;
  readonly maxTicks: number;
  readonly roundsTotal: number;
  readonly techIntervalRounds: number;
}

export interface MatchPhaseTransition {
  readonly from: MatchPhase;
  readonly to: MatchPhase;
  readonly at: number;
  readonly round: number;
}

export interface RevealUnitSummary {
  readonly id: string;
  readonly kind: "unit" | "general";
  readonly refId: string;
}

export interface RevealTechSummary {
  readonly optionId: string;
  readonly familyId: string;
  readonly name: string;
  readonly tier: number;
  readonly direction: string;
  readonly trigger: TechTrigger;
  readonly usedDefault: boolean;
}

export interface RevealSideSummary {
  readonly units: readonly RevealUnitSummary[];
  readonly generals: readonly string[];
  readonly tech: RevealTechSummary | null;
}

export interface RevealSummary {
  readonly round: number;
  readonly player: RevealSideSummary;
  readonly ai: RevealSideSummary;
}

export interface MatchResult {
  readonly outcome: MatchOutcome;
  readonly winner: MatchSide | null;
  readonly reason: MatchEndReason;
  readonly round: number;
  readonly rewardsEligible: boolean;
  readonly countsStats: boolean;
  readonly writesFirstWin: boolean;
  readonly resumeOnNextLaunch: false;
  readonly aborted: boolean;
  readonly abortReason: MatchAbortReason | null;
}

export interface MatchOrder {
  readonly side: MatchSide;
  readonly round: number;
  readonly phase: string;
  readonly tick: number;
  readonly seq: number;
  readonly confirmSeq: number;
  readonly action: string;
  readonly payload?: CanonicalValue;
  readonly timeoutLock: boolean;
  readonly defaultChoice: boolean;
}

export interface MatchTechCommit {
  readonly trigger: TechTrigger;
  readonly applied: boolean;
  readonly alreadyConfirmed: boolean;
  readonly optionId: string | null;
  readonly usedDefault: boolean;
  readonly delta: TechDelta | null;
}

export interface MatchLockResult {
  readonly timeout: boolean;
  readonly lockedAt: number;
  readonly tech: MatchTechCommit | null;
}

export interface WallSnapshot {
  readonly side: MatchSide;
  readonly hp: number;
  readonly maxHp: number;
  readonly shieldQuota: number;
  readonly shieldRemaining: number;
}

export interface BattlefieldUnitSnapshot {
  readonly id: string;
  readonly side: MatchSide;
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly status: "on_field" | "pending_entry" | "awaiting_spawn";
  readonly cell: { readonly q: number; readonly r: number } | null;
  readonly hp: number;
  readonly maxHp: number;
}

export interface BattleEnemyTechView {
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly tier: number;
  readonly direction: TechDirection;
}

export interface BattleAllyTechView extends BattleEnemyTechView {
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
}

export interface BattleRecordTechSnapshot {
  readonly player: readonly BattleAllyTechView[];
  readonly ai: readonly BattleEnemyTechView[];
}

export interface BattleRecord {
  readonly round: number;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly durationMs: number;
  readonly result: CombatRoundResult;
  readonly ticks: readonly CombatTickResult[];
  readonly tech?: BattleRecordTechSnapshot;
}

export interface PublicMatchSnapshot {
  readonly phase: MatchPhase;
  readonly round: number;
  readonly roundsTotal: number;
  readonly started: boolean;
  readonly hidden: boolean;
  readonly clockMs: number;
  readonly nowMs: number;
  readonly phaseEndsAt: number | null;
  readonly remainingMs: number;
  readonly remainingSeconds: number;
  readonly playerLocked: boolean;
  readonly aiLocked: boolean;
  readonly playerLockedByTimeout: boolean;
  readonly aiLockedByTimeout: boolean;
  readonly techRound: boolean;
  readonly walls: {
    readonly player: WallSnapshot;
    readonly ai: WallSnapshot;
  };
  readonly battlefield: readonly BattlefieldUnitSnapshot[];
  readonly reveal: RevealSummary | null;
  readonly result: MatchResult | null;
  readonly orderCount: number;
  readonly transitions: readonly MatchPhaseTransition[];
}

export interface SideMatchSnapshot extends PublicMatchSnapshot {
  readonly side: MatchSide;
  readonly locked: boolean;
  readonly lockedByTimeout: boolean;
  readonly canAct: boolean;
  readonly canLock: boolean;
  readonly canUseTech: boolean;
  readonly techConfirmed: boolean;
  readonly resource: SideResourceState;
  readonly tech: SideTechState;
  readonly techOffer: TechOffer | null;
}

export type MatchActionFailure = {
  readonly ok: false;
  readonly action: string;
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
};

export type MatchActionOutcome<T> =
  | {
      readonly ok: true;
      readonly action: string;
      readonly result: T;
    }
  | MatchActionFailure;

export type MatchEvent =
  | {
      readonly type: "phase";
      readonly from: MatchPhase;
      readonly to: MatchPhase;
      readonly at: number;
      readonly round: number;
    }
  | {
      readonly type: "round_start";
      readonly round: number;
      readonly at: number;
      readonly firstRound: boolean;
    }
  | {
      readonly type: "tech_offered";
      readonly side: MatchSide;
      readonly round: number;
      readonly optionCount: number;
      readonly poolStatus: TechOffer["poolStatus"];
    }
  | { readonly type: "order"; readonly order: MatchOrder }
  | {
      readonly type: "tech_committed";
      readonly side: MatchSide;
      readonly commit: MatchTechCommit;
    }
  | {
      readonly type: "lock";
      readonly side: MatchSide;
      readonly timeout: boolean;
      readonly at: number;
      readonly techOptionId: string | null;
    }
  | {
      readonly type: "reveal_started";
      readonly summary: RevealSummary;
      readonly at: number;
    }
  | {
      readonly type: "battle_started";
      readonly round: number;
      readonly at: number;
      readonly ticks: number;
      readonly digest: string;
    }
  | {
      readonly type: "battle_finished";
      readonly round: number;
      readonly result: CombatRoundResult["result"];
      readonly reason: CombatRoundResult["reason"];
      readonly at: number;
    }
  | { readonly type: "round_end"; readonly round: number; readonly at: number }
  | {
      readonly type: "settled";
      readonly result: MatchResult;
      readonly at: number;
    }
  | { readonly type: "aborted"; readonly reason: MatchAbortReason; readonly at: number }
  | { readonly type: "app_hide"; readonly at: number }
  | { readonly type: "app_show"; readonly at: number; readonly elapsedMs: number };

export type TableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

function requireRows(tables: TableRows, name: string): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new MatchConfigError(`missing table: ${name}`);
  }
  return rows;
}

function paramMap(
  rows: readonly Record<string, unknown>[],
  tableName: string,
): Map<string, unknown> {
  const result = new Map<string, unknown>();
  for (const row of rows) {
    const key = row.key;
    if (typeof key !== "string" || key.length === 0) {
      throw new MatchConfigError(`${tableName} row has invalid key`);
    }
    if (result.has(key)) {
      throw new MatchConfigError(`duplicate ${tableName} key: ${key}`);
    }
    result.set(key, row.value);
  }
  return result;
}

function expectParamInt(
  params: Map<string, unknown>,
  key: string,
  expected?: number,
): number {
  const value = params.get(key);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new MatchConfigError(`mode_params.${key} must be an integer`);
  }
  if (expected !== undefined && value !== expected) {
    throw new MatchConfigError(
      `mode_params.${key} must be ${expected}, got ${value}`,
    );
  }
  return value;
}

export function createMatchConfig(tables: TableRows): MatchConfig {
  const modeParams = paramMap(requireRows(tables, "mode_params"), "mode_params");
  const prepSeconds = expectParamInt(modeParams, "prep_seconds", MATCH_PREP_SECONDS);
  const revealSeconds = expectParamInt(modeParams, "reveal_seconds", MATCH_REVEAL_SECONDS);
  const battleSeconds = expectParamInt(
    modeParams,
    "battle_max_seconds",
    MATCH_BATTLE_SECONDS,
  );
  const roundsTotal = expectParamInt(modeParams, "rounds_total", MATCH_ROUNDS_TOTAL);
  const tickRaw = paramsTickSeconds(modeParams);
  const tickMs = tickRaw < 1 ? Math.round(tickRaw * 1000) : Math.round(tickRaw);
  if (tickMs !== MATCH_TICK_MS) {
    throw new MatchConfigError(
      `mode_params.tick_seconds must be 0.1s (${MATCH_TICK_MS}ms), got ${tickRaw}`,
    );
  }
  const maxTicks = Math.floor((battleSeconds * 1000) / tickMs);
  if (maxTicks !== MATCH_MAX_TICKS) {
    throw new MatchConfigError(
      `battle_max_seconds ${battleSeconds} at 0.1s tick must yield ${MATCH_MAX_TICKS} ticks, got ${maxTicks}`,
    );
  }
  const techIntervalRounds = expectParamInt(
    modeParams,
    "tech_interval_rounds",
    MATCH_TECH_INTERVAL_ROUNDS,
  );
  return Object.freeze({
    prepSeconds,
    prepMs: prepSeconds * 1000,
    revealSeconds,
    revealMs: revealSeconds * 1000,
    battleSeconds,
    battleMs: battleSeconds * 1000,
    tickMs,
    maxTicks,
    roundsTotal,
    techIntervalRounds,
  });
}

function paramsTickSeconds(params: Map<string, unknown>): number {
  const value = params.get("tick_seconds");
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new MatchConfigError("mode_params.tick_seconds must be positive");
  }
  return value;
}

function isMatchSide(value: unknown): value is MatchSide {
  return value === "player" || value === "ai";
}

function oppositeSide(side: MatchSide): MatchSide {
  return side === "player" ? "ai" : "player";
}

function toCombatSide(side: MatchSide): CombatSide {
  return side === "player" ? "ally" : "enemy";
}

function toRngSide(side: MatchSide): RngSide {
  return side === "player" ? "player" : "ai";
}

function sameSideList(): readonly MatchSide[] {
  return ["player", "ai"] as const;
}

function failure(
  action: string,
  code: string,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): MatchActionFailure {
  return details === undefined
    ? { ok: false, action, code, message }
    : { ok: false, action, code, message, details };
}

function success<T>(action: string, result: T): MatchActionOutcome<T> {
  return { ok: true, action, result };
}

export interface MatchEquipmentMap {
  readonly [generalId: string]: {
    readonly weapon?: string | null;
    readonly armor?: string | null;
  };
}

export interface CreateMatchOptions {
  readonly tables: TableRows;
  readonly matchSeed: number;
  readonly playerSelectedGenerals?: readonly string[];
  readonly aiSelectedGenerals?: readonly string[];
  readonly playerUnitPool?: readonly string[];
  readonly aiUnitPool?: readonly string[];
  readonly playerEquipment?: MatchEquipmentMap;
  readonly aiEquipment?: MatchEquipmentMap;
  readonly playerUnitStars?: Readonly<Record<string, number>>;
  readonly aiUnitStars?: Readonly<Record<string, number>>;
  readonly playerGeneralStars?: Readonly<Record<string, number>>;
  readonly aiGeneralStars?: Readonly<Record<string, number>>;
  readonly now?: number;
  readonly onEvent?: (event: MatchEvent) => void;
}

export interface MatchController {
  start(now?: number): PublicMatchSnapshot;
  update(now: number): PublicMatchSnapshot;
  onAppHide(now: number): void;
  onAppShow(now: number): PublicMatchSnapshot;
  handleProcessKilled(now?: number): MatchResult;
  abort(
    reason: MatchAbortReason,
    now: number,
  ): MatchActionOutcome<MatchResult>;
  recruit(side: MatchSide, now: number): MatchActionOutcome<RecruitResult>;
  deploySlot(
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): MatchActionOutcome<SlotActionResult>;
  recruitFarmer(
    side: MatchSide,
    charSlotIndex: number,
    farmSlotIndex: number | null,
    now: number,
  ): MatchActionOutcome<RecruitFarmerResult>;
  refreshSlot(
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): MatchActionOutcome<RefreshResult>;
  setProvisionalTech(
    side: MatchSide,
    optionId: string | null,
  ): ProvisionalTechResult;
  confirmTech(
    side: MatchSide,
    optionId: string | undefined,
    now: number,
  ): MatchActionOutcome<MatchTechCommit>;
  lock(side: MatchSide, now: number): MatchActionOutcome<MatchLockResult>;
  getState(now?: number): PublicMatchSnapshot;
  getSideState(side: MatchSide, now?: number): SideMatchSnapshot;
  getSideResourceState(side: MatchSide): SideResourceState;
  getSideTechState(side: MatchSide): SideTechState;
  getRevealSummary(): RevealSummary | null;
  getOrders(): readonly MatchOrder[];
  getBattleRecord(round?: number): BattleRecord | null;
  getResult(): MatchResult | null;
  getConfig(): MatchConfig;
}

interface InternalTechCommitOutcome {
  readonly ok: true;
  readonly commit: MatchTechCommit;
}

interface InternalTechCommitFailure {
  readonly ok: false;
  readonly code: string;
  readonly message: string;
}

export function createMatch(options: CreateMatchOptions): MatchController {
  const config = createMatchConfig(options.tables);
  const techConfig = createTechConfig(options.tables);
  const barracksConfig = createBarracksConfig(options.tables);
  const combatConfig = createCombatConfig(options.tables);
  const streams = new MatchRandomStreams(options.matchSeed);
  const emit = (event: MatchEvent): void => {
    options.onEvent?.(event);
  };

  const enabledGenerals = barracksConfig.generals
    .filter((general) => general.enabled)
    .map((general) => general.id);
  const defaultGenerals =
    enabledGenerals.length > 0 ? [enabledGenerals[0]] : [];
  const playerGenerals = options.playerSelectedGenerals
    ? [...options.playerSelectedGenerals]
    : defaultGenerals;
  const aiGenerals = options.aiSelectedGenerals
    ? [...options.aiSelectedGenerals]
    : defaultGenerals;
  const playerUnitPool = [...(options.playerUnitPool ?? [])];
  if (
    playerUnitPool.length > 0 &&
    (playerUnitPool.length < barracksConfig.unitPoolMin ||
      playerUnitPool.length > barracksConfig.unitPoolMax)
  ) {
    throw new MatchConfigError(
      `playerUnitPool must be empty or contain ${barracksConfig.unitPoolMin}-${barracksConfig.unitPoolMax} units`,
    );
  }
  const aiRequiredTags = new Set<string>();
  for (const generalId of aiGenerals) {
    const formation = combatConfig.formationConfig.formationByGeneral(generalId);
    if (!formation) continue;
    for (const slot of formation.slots) {
      if (slot.requiredUnitId === "@general" || slot.requiredTag === null) continue;
      aiRequiredTags.add(slot.requiredTag);
    }
  }
  const derivedAiUnitPool =
    aiRequiredTags.size === 0
      ? []
      : combatConfig.units
          .filter(
            (unit) =>
              unit.enabled && unit.tags.some((tag) => aiRequiredTags.has(tag)),
          )
          .map((unit) => unit.id);
  const aiUnitPool = options.aiUnitPool
    ? [...options.aiUnitPool]
    : derivedAiUnitPool;

  const resourceStates: Record<MatchSide, SideResourceState> = {
    player: createSideResourceState(barracksConfig, {
      selectedGenerals: playerGenerals,
      unitPool: playerUnitPool,
      round: 1,
      phase: "match_init",
    }),
    ai: createSideResourceState(barracksConfig, {
      selectedGenerals: aiGenerals,
      unitPool: aiUnitPool,
      round: 1,
      phase: "match_init",
    }),
  };
  const techStates: Record<MatchSide, SideTechState> = {
    player: createTechState(),
    ai: createTechState(),
  };

  const combatEngine = new CombatEngine(combatConfig, {
    round: 1,
    sides: {
      ally: {
        units: [],
        wallHp: combatConfig.wallHpStart,
        wallHpMax: combatConfig.wallHpStart,
        techState: techStates.player,
      },
      enemy: {
        units: [],
        wallHp: combatConfig.wallHpStart,
        wallHpMax: combatConfig.wallHpStart,
        techState: techStates.ai,
      },
    },
  });

  let phase: MatchPhase = "match_init";
  let round = 0;
  let started = false;
  let startedAt = 0;
  let clockNow = options.now ?? 0;
  let hidden = false;
  let hiddenSince: number | null = null;

  const locked: Record<MatchSide, boolean> = { player: false, ai: false };
  const lockedByTimeout: Record<MatchSide, boolean> = {
    player: false,
    ai: false,
  };
  const lockedAt: Record<MatchSide, number | null> = {
    player: null,
    ai: null,
  };

  let prepStartedAt = 0;
  let prepDeadlineAt = 0;
  let battleStartedAt = 0;
  let battleEndsAt = 0;

  const transitions: MatchPhaseTransition[] = [];
  const orders: MatchOrder[] = [];
  const sideConfirmSeq: Record<MatchSide, number> = { player: 0, ai: 0 };
  const roundStartUnitIds: Record<MatchSide, Set<string>> = {
    player: new Set(),
    ai: new Set(),
  };
  const battleRecords: BattleRecord[] = [];
  const roundTechCommit: Record<MatchSide, MatchTechCommit | null> = {
    player: null,
    ai: null,
  };
  const registeredCombatIds = new Set<string>();
  const combatConfirmSeq: Record<MatchSide, number> = { player: 0, ai: 0 };

  let currentReveal: RevealSummary | null = null;
  let currentBattle: BattleRecord | null = null;
  let matchResult: MatchResult | null = null;

  const assertNow = (now: number, label = "now"): void => {
    if (typeof now !== "number" || !Number.isSafeInteger(now) || now < 0) {
      throw new MatchError(`${label} must be a non-negative safe integer`);
    }
    if (now < clockNow) {
      throw new MatchError(
        `${label} ${now} moves backwards from ${clockNow}`,
      );
    }
  };

  const assertSide = (side: unknown, action: string): MatchActionFailure | null => {
    if (!isMatchSide(side)) {
      return failure(action, "INVALID_SIDE", `invalid side: ${String(side)}`);
    }
    return null;
  };

  const resolveSideResourcePhase = (side: MatchSide):
    | "match_init"
    | "prep"
    | "lock_wait"
    | "reveal"
    | "battle"
    | "round_check"
    | "settle"
    | "abort" => {
    if (phase === "match_init") return "match_init";
    if (phase === "prep" || phase === "round_start") {
      return locked[side] ? "lock_wait" : "prep";
    }
    if (phase === "lock_wait") {
      if (side === "player") return "lock_wait";
      return locked.ai ? "lock_wait" : "prep";
    }
    return phase;
  };

  const syncResourcePhases = (): void => {
    for (const side of sameSideList()) {
      const nextPhase = resolveSideResourcePhase(side);
      if (resourceStates[side].phase !== nextPhase) {
        resourceStates[side] = setPhase(resourceStates[side], nextPhase);
      }
    }
  };

  const transition = (to: MatchPhase, at: number): void => {
    if (phase === to) return;
    const from = phase;
    phase = to;
    const entry: MatchPhaseTransition = Object.freeze({
      from,
      to,
      at,
      round,
    });
    transitions.push(entry);
    emit({ type: "phase", from, to, at, round });
  };

  const recordOrder = (
    side: MatchSide,
    action: string,
    payload: CanonicalValue | undefined,
    timeoutLock: boolean,
    defaultChoice: boolean,
    at: number,
  ): MatchOrder => {
    sideConfirmSeq[side] += 1;
    const orderPhase =
      phase === "prep" || phase === "lock_wait" || phase === "match_init"
        ? "prep"
        : phase;
    const order: MatchOrder = Object.freeze({
      side,
      round: Math.max(1, round),
      phase: orderPhase,
      tick: Math.max(0, Math.floor((at - startedAt) / config.tickMs)),
      seq: orders.length + 1,
      confirmSeq: sideConfirmSeq[side],
      action,
      ...(payload !== undefined ? { payload } : {}),
      timeoutLock,
      defaultChoice,
    });
    orders.push(order);
    emit({ type: "order", order });
    return order;
  };

  const walls = (): { player: WallSnapshot; ai: WallSnapshot } => {
    const state = combatEngine.getState();
    const ally = state.walls.ally;
    const enemy = state.walls.enemy;
    return Object.freeze({
      player: Object.freeze({
        side: "player" as const,
        hp: ally.wallHp,
        maxHp: ally.wallHpMax,
        shieldQuota: ally.shieldQuota,
        shieldRemaining: ally.shieldRemaining,
      }),
      ai: Object.freeze({
        side: "ai" as const,
        hp: enemy.wallHp,
        maxHp: enemy.wallHpMax,
        shieldQuota: enemy.shieldQuota,
        shieldRemaining: enemy.shieldRemaining,
      }),
    });
  };

  const battlefield = (): readonly BattlefieldUnitSnapshot[] => {
    const units = combatEngine.getState().units;
    return Object.freeze(
      units.map((unit) =>
        Object.freeze({
          id: unit.id,
          side: unit.side === "ally" ? ("player" as const) : ("ai" as const),
          kind: unit.kind,
          refId: unit.refId,
          status: unit.status,
          cell: unit.cell
            ? Object.freeze({ q: unit.cell.q, r: unit.cell.r })
            : null,
          hp: unit.hp,
          maxHp: unit.maxHp,
        }),
      ),
    );
  };

  const buildRevealSummary = (): RevealSummary => {
    const buildSide = (side: MatchSide): RevealSideSummary => {
      const state = resourceStates[side];
      const startIds = roundStartUnitIds[side];
      const newUnits: RevealUnitSummary[] = [];
      for (const entity of state.units) {
        if (startIds.has(entity.id)) continue;
        newUnits.push(
          Object.freeze({
            id: entity.id,
            kind: entity.kind,
            refId: entity.refId,
          }),
        );
      }
      const generals = newUnits
        .filter((unit) => unit.kind === "general")
        .map((unit) => unit.refId);
      let tech: RevealTechSummary | null = null;
      const commit = roundTechCommit[side];
      if (commit && commit.optionId !== null) {
        const selected = Object.values(techStates[side].selected).find(
          (entry) => entry.techId === commit.optionId,
        );
        if (selected) {
          tech = Object.freeze({
            optionId: selected.techId,
            familyId: selected.familyId,
            name: selected.name,
            tier: selected.tier,
            direction: selected.direction,
            trigger: commit.trigger,
            usedDefault: commit.usedDefault,
          });
        }
      }
      return Object.freeze({
        units: Object.freeze(newUnits),
        generals: Object.freeze(generals),
        tech,
      });
    };
    return Object.freeze({
      round,
      player: buildSide("player"),
      ai: buildSide("ai"),
    });
  };

  const commitTechForSide = (
    side: MatchSide,
    trigger: "lock" | "timeout",
    at: number,
  ): InternalTechCommitOutcome | InternalTechCommitFailure => {
    const before = techStates[side];
    const offer = before.offer;
    if (!offer || offer.round !== round) {
      return {
        ok: true,
        commit: Object.freeze({
          trigger,
          applied: false,
          alreadyConfirmed: false,
          optionId: null,
          usedDefault: false,
          delta: null,
        }),
      };
    }
    const outcome = commitPendingTechAndApplyResources(
      techConfig,
      before,
      resourceStates[side],
      trigger,
    );
    if (!outcome.ok) {
      return { ok: false, code: outcome.code, message: outcome.message };
    }
    techStates[side] = outcome.techState;
    resourceStates[side] = outcome.resourceState;
    const appliedResult = outcome.result;
    if (appliedResult.applied && appliedResult.tech) {
      const usedDefault =
        before.provisionalOptionId === null &&
        before.offer?.defaultOptionId === appliedResult.tech.techId;
      const commit: MatchTechCommit = Object.freeze({
        trigger,
        applied: true,
        alreadyConfirmed: false,
        optionId: appliedResult.tech.techId,
        usedDefault,
        delta: appliedResult.tech,
      });
      roundTechCommit[side] = commit;
      recordOrder(
        side,
        "tech_confirm",
        Object.freeze({
          optionId: commit.optionId,
          trigger,
          usedDefault,
          applied: true,
          alreadyConfirmed: false,
        }),
        trigger === "timeout",
        usedDefault,
        at,
      );
      emit({ type: "tech_committed", side, commit });
      return { ok: true, commit };
    }
    const commit: MatchTechCommit = Object.freeze({
      trigger,
      applied: false,
      alreadyConfirmed: appliedResult.alreadyConfirmed,
      optionId: appliedResult.alreadyConfirmed
        ? techStates[side].confirmedOptionId
        : null,
      usedDefault: false,
      delta: null,
    });
    if (appliedResult.alreadyConfirmed) {
      emit({ type: "tech_committed", side, commit });
    }
    return { ok: true, commit };
  };

  const enterReveal = (at: number): void => {
    // F-16 (方案 A): no 2s result reveal wait. The summary is still recorded
    // on the public snapshot (battle/battle records) but a round goes directly
    // from locks to battle without any reveal-only phase or delay.
    if (phase === "prep") {
      transition("lock_wait", at);
    }
    syncResourcePhases();
    currentReveal = buildRevealSummary();
    emit({ type: "reveal_started", summary: currentReveal, at });
    startBattle(at);
  };

  const processPrepDeadline = (at: number): void => {
    const techOutcome = commitTechForSide("player", "timeout", at);
    if (!techOutcome.ok) {
      throw new MatchError(
        `timeout tech commit failed for player: ${techOutcome.message}`,
      );
    }
    locked.player = true;
    lockedByTimeout.player = true;
    lockedAt.player = at;
    recordOrder(
      "player",
      "lock",
      Object.freeze({
        trigger: "timeout",
        techCommittedOptionId: techOutcome.commit.optionId,
      }),
      true,
      techOutcome.commit.usedDefault,
      at,
    );
    emit({
      type: "lock",
      side: "player",
      timeout: true,
      at,
      techOptionId: techOutcome.commit.optionId,
    });
    if (locked.ai) {
      enterReveal(at);
    } else {
      transition("lock_wait", at);
    }
    syncResourcePhases();
  };

  const autoLockAiAfterPlayer = (now: number): void => {
    if (locked.ai || !locked.player) return;
    const timeout = now >= prepDeadlineAt;
    const techOutcome = commitTechForSide(
      "ai",
      timeout ? "timeout" : "lock",
      now,
    );
    if (!techOutcome.ok) {
      throw new MatchError(
        `ai lock tech commit failed: ${techOutcome.message}`,
      );
    }
    locked.ai = true;
    lockedByTimeout.ai = timeout;
    lockedAt.ai = now;
    recordOrder(
      "ai",
      "lock",
      Object.freeze({
        trigger: timeout ? "timeout" : "manual",
        techCommittedOptionId: techOutcome.commit.optionId,
      }),
      timeout,
      techOutcome.commit.usedDefault,
      now,
    );
    emit({
      type: "lock",
      side: "ai",
      timeout,
      at: now,
      techOptionId: techOutcome.commit.optionId,
    });
    syncResourcePhases();
    enterReveal(now);
  };

  const addNewUnitsToCombat = (): void => {
    combatEngine.setSideTechState("ally", techStates.player);
    combatEngine.setSideTechState("enemy", techStates.ai);
    for (const side of sameSideList()) {
      const state = resourceStates[side];
      const inputs: CombatUnitInput[] = [];
      const combatSide = toCombatSide(side);
      for (const entity of state.units) {
        if (registeredCombatIds.has(entity.id)) continue;
        combatConfirmSeq[side] += 1;
        let cell: { q: number; r: number } | undefined;
        if (entity.status === "on_field") {
          if (entity.cell === null) {
            throw new MatchError(
              `on_field entity ${entity.id} has no cell`,
            );
          }
          const axial = offsetToAxial(entity.cell.col, entity.cell.row);
          cell = { q: axial.q, r: axial.r };
        }
        const equipmentMap =
          side === "player" ? options.playerEquipment : options.aiEquipment;
        const unitStars =
          side === "player" ? options.playerUnitStars : options.aiUnitStars;
        const generalStars =
          side === "player" ? options.playerGeneralStars : options.aiGeneralStars;
        const equipmentIds: string[] = [];
        if (entity.kind === "general" && equipmentMap) {
          const equipped = equipmentMap[entity.refId];
          if (equipped?.weapon) equipmentIds.push(equipped.weapon);
          if (equipped?.armor) equipmentIds.push(equipped.armor);
        }
        const star =
          entity.kind === "general"
            ? generalStars?.[entity.refId] ?? 0
            : unitStars?.[entity.refId] ?? 0;
        inputs.push({
          id: entity.id,
          side: combatSide,
          kind: entity.kind,
          refId: entity.refId,
          confirmSeq: combatConfirmSeq[side],
          status: entity.status,
          ...(cell !== undefined ? { cell } : {}),
          ...(equipmentIds.length > 0 ? { equipmentIds } : {}),
          ...(star > 0 ? { star } : {}),
        });
        registeredCombatIds.add(entity.id);
      }
      if (inputs.length > 0) {
        combatEngine.addUnits(inputs);
      }
    }
  };

  const buildBattleTechSnapshot = (): BattleRecordTechSnapshot => {
    const sorted = (side: MatchSide): SelectedTech[] =>
      Object.values(techStates[side].selected).sort((left, right) =>
        left.familyId < right.familyId
          ? -1
          : left.familyId > right.familyId
            ? 1
            : 0,
      );
    const player = sorted("player").map((tech) =>
      Object.freeze({
        familyId: tech.familyId,
        techId: tech.techId,
        name: tech.name,
        tier: tech.tier,
        direction: tech.direction,
        effectType: tech.effectType,
        effectValue: tech.effectValue,
        appliesTo: tech.appliesTo,
      }),
    );
    const ai = sorted("ai").map((tech) =>
      Object.freeze({
        familyId: tech.familyId,
        techId: tech.techId,
        name: tech.name,
        tier: tech.tier,
        direction: tech.direction,
      }),
    );
    return Object.freeze({
      player: Object.freeze(player),
      ai: Object.freeze(ai),
    });
  };

  const startBattle = (at: number): void => {
    transition("battle", at);
    syncResourcePhases();
    addNewUnitsToCombat();
    const result = combatEngine.runRound({
      round,
      finalRound: round >= config.roundsTotal,
    });
    techStates.player = combatEngine.getTechState("ally");
    techStates.ai = combatEngine.getTechState("enemy");
    const ticks = Object.freeze(
      combatEngine.getHistory().map((tick) => tick),
    );
    const durationMs = result.ticks * config.tickMs;
    const record: BattleRecord = Object.freeze({
      round,
      startedAt: at,
      endedAt: at + durationMs,
      durationMs,
      result,
      ticks,
      tech: buildBattleTechSnapshot(),
    });
    battleRecords.push(record);
    currentBattle = record;
    battleStartedAt = at;
    battleEndsAt = at + durationMs;
    emit({
      type: "battle_started",
      round,
      at,
      ticks: result.ticks,
      digest: result.digest,
    });
  };

  const applyBattleOutcomeToResources = (state: CombatState): void => {
    const aliveById = new Map(state.units.map((unit) => [unit.id, unit]));
    for (const side of sameSideList()) {
      const current = resourceStates[side];
      const dead: string[] = [];
      for (const entity of current.units) {
        if (!aliveById.has(entity.id)) {
          dead.push(entity.id);
        }
      }
      let nextState =
        dead.length > 0 ? applyDeaths(current, dead).state : current;
      let changed = dead.length > 0;
      const patched: DeployedEntity[] = [];
      for (const entity of nextState.units) {
        const alive = aliveById.get(entity.id);
        if (!alive) continue;
        const offset = alive.cell ? axialToOffset(alive.cell) : null;
        const nextCell = offset
          ? Object.freeze({ col: offset.col, row: offset.row })
          : null;
        const sameCell =
          (entity.cell === null && nextCell === null) ||
          (entity.cell !== null &&
            nextCell !== null &&
            entity.cell.col === nextCell.col &&
            entity.cell.row === nextCell.row);
        if (entity.status === alive.status && sameCell) {
          patched.push(entity);
        } else {
          changed = true;
          patched.push(
            Object.freeze({
              ...entity,
              status: alive.status,
              cell: nextCell,
            }),
          );
        }
      }
      if (changed) {
        nextState = {
          ...nextState,
          units: Object.freeze(patched),
        };
      }
      resourceStates[side] = nextState;
    }
  };

  const toMatchResultFromCombat = (
    result: CombatRoundResult,
  ): MatchResult => {
    let outcome: MatchOutcome;
    let winner: MatchSide | null;
    if (result.result === "ally_win") {
      outcome = "player_win";
      winner = "player";
    } else if (result.result === "enemy_win") {
      outcome = "ai_win";
      winner = "ai";
    } else if (result.result === "draw") {
      outcome = "draw";
      winner = null;
    } else {
      outcome = "draw";
      winner = null;
    }
    const reason: MatchEndReason =
      result.result === "ongoing" ? "tick_limit" : result.reason;
    const playerWon = outcome === "player_win";
    return Object.freeze({
      outcome,
      winner,
      reason,
      round,
      rewardsEligible: playerWon,
      countsStats: true,
      writesFirstWin: playerWon,
      resumeOnNextLaunch: false as const,
      aborted: false,
      abortReason: null,
    });
  };

  const beginRound = (roundNumber: number, at: number): void => {
    round = roundNumber;
    transition("round_start", at);
    const firstRound = roundNumber === 1;
    emit({ type: "round_start", round: roundNumber, at, firstRound });
    for (const side of sameSideList()) {
      if (!firstRound) {
        const advanced = advanceRound(resourceStates[side], barracksConfig, {
          goldBonus: computeGoldBonusPerRound(techStates[side]),
        });
        resourceStates[side] = advanced.state;
      }
      roundStartUnitIds[side] = new Set(
        resourceStates[side].units.map((entity) => entity.id),
      );
      const baseTech: SideTechState = {
        ...techStates[side],
        offer: null,
        activeRound: null,
        provisionalOptionId: null,
        confirmedOptionId: null,
        panelClosed: false,
      };
      if (isTechRound(techConfig, roundNumber)) {
        const drawn = drawTechOffer(
          techConfig,
          baseTech,
          streams.tech(toRngSide(side)),
          roundNumber,
        );
        if (!drawn.ok) {
          throw new MatchError(
            `tech offer failed for ${side} round ${roundNumber}: ${drawn.message}`,
          );
        }
        techStates[side] = drawn.state;
        emit({
          type: "tech_offered",
          side,
          round: roundNumber,
          optionCount: drawn.offer.options.length,
          poolStatus: drawn.offer.poolStatus,
        });
      } else {
        techStates[side] = baseTech;
      }
      locked[side] = false;
      lockedByTimeout[side] = false;
      lockedAt[side] = null;
      roundTechCommit[side] = null;
    }
    currentReveal = null;
    currentBattle = null;
    prepStartedAt = at;
    prepDeadlineAt = at + config.prepMs;
    syncResourcePhases();
    transition("prep", at);
  };

  const finishBattleRound = (at: number): void => {
    const record = currentBattle;
    if (record === null) {
      throw new MatchError("battle finished without a battle record");
    }
    transition("round_check", at);
    syncResourcePhases();
    emit({
      type: "battle_finished",
      round: record.round,
      result: record.result.result,
      reason: record.result.reason,
      at,
    });
    applyBattleOutcomeToResources(record.result.state);
    const needsNextRound =
      record.result.result === "ongoing" && round < config.roundsTotal;
    if (needsNextRound) {
      emit({ type: "round_end", round, at });
      beginRound(round + 1, at);
      return;
    }
    const result = toMatchResultFromCombat(record.result);
    matchResult = result;
    transition("settle", at);
    syncResourcePhases();
    emit({ type: "settled", result, at });
  };

  const processDue = (now: number): void => {
    if (!started) return;
    for (let guard = 0; guard < 10000; guard += 1) {
      if (phase === "prep") {
        if (now >= prepDeadlineAt) {
          processPrepDeadline(prepDeadlineAt);
          continue;
        }
        return;
      }
      if (phase === "lock_wait") {
        const aiDueAt =
          locked.player && lockedAt.player !== null
            ? lockedAt.player + AI_LOCK_DELAY_AFTER_PLAYER_MS
            : null;
        if (!locked.ai && aiDueAt !== null && now >= aiDueAt) {
          autoLockAiAfterPlayer(now);
          continue;
        }
        return;
      }
      if (phase === "battle") {
        if (now >= battleEndsAt) {
          finishBattleRound(battleEndsAt);
          continue;
        }
        return;
      }
      return;
    }
    throw new MatchError("match state machine exceeded catch-up guard");
  };

  const update = (now: number): PublicMatchSnapshot => {
    assertNow(now);
    clockNow = now;
    processDue(now);
    return buildPublicSnapshot();
  };

  const buildPublicSnapshot = (): PublicMatchSnapshot => {
    let phaseEndsAt: number | null = null;
    if (phase === "prep" || phase === "lock_wait") {
      phaseEndsAt = prepDeadlineAt;
    } else if (phase === "battle") {
      phaseEndsAt = battleEndsAt;
    }
    const remainingMs =
      phaseEndsAt === null ? 0 : Math.max(0, phaseEndsAt - clockNow);
    const revealVisible =
      phase === "reveal" || phase === "battle" ? currentReveal : null;
    return Object.freeze({
      phase,
      round,
      roundsTotal: config.roundsTotal,
      started,
      hidden,
      clockMs: clockNow,
      nowMs: clockNow,
      phaseEndsAt,
      remainingMs,
      remainingSeconds: remainingMs === 0 ? 0 : Math.ceil(remainingMs / 1000),
      playerLocked: locked.player,
      aiLocked: locked.ai,
      playerLockedByTimeout: lockedByTimeout.player,
      aiLockedByTimeout: lockedByTimeout.ai,
      techRound: started && isTechRound(techConfig, round),
      walls: walls(),
      battlefield: battlefield(),
      reveal: revealVisible,
      result: matchResult,
      orderCount: orders.length,
      transitions: Object.freeze([...transitions]),
    });
  };

  const canSideAct = (side: MatchSide): boolean => {
    if (!started) return false;
    if (locked[side]) return false;
    if (phase === "prep") return true;
    if (phase === "lock_wait" && side === "ai") return true;
    return false;
  };

  const buildSideSnapshot = (side: MatchSide): SideMatchSnapshot => {
    const base = buildPublicSnapshot();
    const canAct = canSideAct(side);
    const tech = techStates[side];
    const offer = tech.offer && tech.offer.round === round ? tech.offer : null;
    return Object.freeze({
      ...base,
      side,
      locked: locked[side],
      lockedByTimeout: lockedByTimeout[side],
      canAct,
      canLock: canAct,
      canUseTech: canAct && offer !== null,
      techConfirmed: tech.confirmedOptionId !== null,
      resource: resourceStates[side],
      tech,
      techOffer: offer,
    });
  };

  const beginSideAction = (
    side: MatchSide,
    now: number,
    action: string,
  ): MatchActionFailure | null => {
    const sideFailure = assertSide(side, action);
    if (sideFailure) return sideFailure;
    assertNow(now);
    if (!started) {
      return failure(action, "MATCH_NOT_STARTED", "match has not started");
    }
    update(now);
    if (phase === "settle" || phase === "abort") {
      return failure(action, "MATCH_ENDED", `match is in ${phase}`);
    }
    if (phase === "lock_wait" && locked[side]) {
      return failure(
        action,
        "SIDE_LOCKED",
        `${side} is already locked for round ${round}`,
      );
    }
    if (phase !== "prep" && !(phase === "lock_wait" && side === "ai")) {
      return failure(action, "WRONG_PHASE", `cannot ${action} in ${phase}`);
    }
    if (locked[side]) {
      return failure(
        action,
        "SIDE_LOCKED",
        `${side} is already locked for round ${round}`,
      );
    }
    return null;
  };

  const start = (now = 0): PublicMatchSnapshot => {
    if (started) {
      throw new MatchError("match has already started");
    }
    assertNow(now, "start time");
    started = true;
    startedAt = now;
    clockNow = now;
    beginRound(1, now);
    return buildPublicSnapshot();
  };

  const lock = (
    side: MatchSide,
    now: number,
  ): MatchActionOutcome<MatchLockResult> => {
    const guard = beginSideAction(side, now, "lock");
    if (guard) return guard;
    const beforePhase = phase;
    const techOutcome = commitTechForSide(side, "lock", now);
    if (!techOutcome.ok) {
      return failure("lock", techOutcome.code, techOutcome.message);
    }
    locked[side] = true;
    lockedByTimeout[side] = false;
    lockedAt[side] = now;
    recordOrder(
      side,
      "lock",
      Object.freeze({
        trigger: "manual",
        techCommittedOptionId: techOutcome.commit.optionId,
      }),
      false,
      techOutcome.commit.usedDefault,
      now,
    );
    emit({
      type: "lock",
      side,
      timeout: false,
      at: now,
      techOptionId: techOutcome.commit.optionId,
    });
    syncResourcePhases();
    const bothLocked = locked.player && locked.ai;
    if (bothLocked) {
      enterReveal(now);
      void beforePhase;
    } else if (side === "player") {
      transition("lock_wait", now);
      syncResourcePhases();
    }
    return success("lock", {
      timeout: false,
      lockedAt: now,
      tech: techOutcome.commit,
    });
  };

  const recruit = (
    side: MatchSide,
    now: number,
  ): MatchActionOutcome<RecruitResult> => {
    const guard = beginSideAction(side, now, "recruit");
    if (guard) return guard;
    const result = recruitDraw(
      resourceStates[side],
      barracksConfig,
      streams.draw(toRngSide(side)),
    );
    if (!result.ok) {
      return failure("recruit", result.code, result.message, result.details);
    }
    resourceStates[side] = result.state;
    recordOrder(
      side,
      "recruit",
      Object.freeze({
        slotIndex: result.entry.slotIndex,
        charId: result.entry.charId,
        synthesisGeneralId: result.synthesis?.generalId ?? null,
      }),
      false,
      false,
      now,
    );
    return success("recruit", result);
  };

  const deploySlot = (
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): MatchActionOutcome<SlotActionResult> => {
    const guard = beginSideAction(side, now, "deploy");
    if (guard) return guard;
    const result = performSlotAction(
      resourceStates[side],
      barracksConfig,
      slotIndex,
      toCombatSide(side),
    );
    if (!result.ok) {
      return failure("deploy", result.code, result.message, result.details);
    }
    resourceStates[side] = result.state;
    let payload: CanonicalValue;
    if (result.action === "deploy_unit") {
      payload = Object.freeze({
        slotIndex,
        entityId: result.entity.id,
        refId: result.entity.refId,
        foodSlot: result.foodSlot,
      });
    } else if (result.action === "deploy_general") {
      payload = Object.freeze({
        slotIndex,
        entityId: result.entity.id,
        generalId: result.entity.refId,
        foodSlot: result.foodSlot,
      });
    } else {
      payload = Object.freeze({
        slotIndex,
        farmerId: result.farmerId,
        farmSlotIndex: result.farmSlotIndex,
      });
    }
    recordOrder(side, result.action, payload, false, false, now);
    return success(result.action, result);
  };

  const recruitFarmer = (
    side: MatchSide,
    charSlotIndex: number,
    farmSlotIndex: number | null,
    now: number,
  ): MatchActionOutcome<RecruitFarmerResult> => {
    const guard = beginSideAction(side, now, "recruit_farmer");
    if (guard) return guard;
    const result = recruitFarmerFromSlot(
      resourceStates[side],
      barracksConfig,
      charSlotIndex,
      toCombatSide(side),
      farmSlotIndex ?? undefined,
    );
    if (!result.ok) {
      return failure(
        "recruit_farmer",
        result.code,
        result.message,
        result.details,
      );
    }
    resourceStates[side] = result.state;
    recordOrder(
      side,
      "recruit_farmer",
      Object.freeze({
        slotIndex: charSlotIndex,
        farmerId: result.farmerId,
        farmSlotIndex: result.farmSlotIndex,
      }),
      false,
      false,
      now,
    );
    return success("recruit_farmer", result);
  };

  const refreshSlot = (
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): MatchActionOutcome<RefreshResult> => {
    const guard = beginSideAction(side, now, "refresh");
    if (guard) return guard;
    const result = refreshBarracksSlot(
      resourceStates[side],
      barracksConfig,
      streams.draw(toRngSide(side)),
      slotIndex,
    );
    if (!result.ok) {
      return failure("refresh", result.code, result.message, result.details);
    }
    resourceStates[side] = result.state;
    recordOrder(
      side,
      "refresh",
      Object.freeze({
        slotIndex,
        previousCardId: result.previousCardId,
        charId: result.entry.charId,
        synthesisGeneralId: result.synthesis?.generalId ?? null,
      }),
      false,
      false,
      now,
    );
    return success("refresh", result);
  };

  const setProvisionalTech = (
    side: MatchSide,
    optionId: string | null,
  ): ProvisionalTechResult => {
    const sideFailure = assertSide(side, "provisional_tech");
    if (sideFailure) {
      return {
        ok: false,
        code: "INVALID_OPTION",
        message: sideFailure.message,
        details: { side: String(side) },
      };
    }
    if (!started) {
      return { ok: false, code: "NO_OFFER", message: "match has not started" };
    }
    if (!canSideAct(side)) {
      return {
        ok: false,
        code: "NO_OFFER",
        message: `${side} cannot select tech in ${phase}`,
      };
    }
    const offer = techStates[side].offer;
    if (!offer || offer.round !== round) {
      return {
        ok: false,
        code: "NO_OFFER",
        message: "no active tech offer for this round",
      };
    }
    const result = setProvisionalTechState(techStates[side], optionId);
    if (!result.ok) return result;
    techStates[side] = result.state;
    return result;
  };

  const confirmTech = (
    side: MatchSide,
    optionId: string | undefined,
    now: number,
  ): MatchActionOutcome<MatchTechCommit> => {
    const guard = beginSideAction(side, now, "confirm_tech");
    if (guard) return guard;
    const before = techStates[side];
    const offer = before.offer;
    if (!offer || offer.round !== round) {
      return failure("confirm_tech", "NO_OFFER", "no active tech offer for this round");
    }
    const outcome = confirmTechAndApplyResources(
      techConfig,
      before,
      resourceStates[side],
      optionId,
    );
    if (!outcome.ok) {
      return failure("confirm_tech", outcome.code, outcome.message);
    }
    techStates[side] = outcome.techState;
    resourceStates[side] = outcome.resourceState;
    const appliedResult = outcome.result;
    if (appliedResult.applied && appliedResult.tech) {
      const chosen = appliedResult.tech.techId;
      const usedDefault =
        optionId === undefined &&
        before.provisionalOptionId === null &&
        before.offer?.defaultOptionId === chosen;
      const commit: MatchTechCommit = Object.freeze({
        trigger: "confirm",
        applied: true,
        alreadyConfirmed: false,
        optionId: chosen,
        usedDefault,
        delta: appliedResult.tech,
      });
      roundTechCommit[side] = commit;
      recordOrder(
        side,
        "tech_confirm",
        Object.freeze({
          optionId: chosen,
          trigger: "confirm",
          usedDefault,
          applied: true,
          alreadyConfirmed: false,
        }),
        false,
        usedDefault,
        now,
      );
      emit({ type: "tech_committed", side, commit });
      return success("confirm_tech", commit);
    }
    const commit: MatchTechCommit = Object.freeze({
      trigger: "confirm",
      applied: false,
      alreadyConfirmed: appliedResult.alreadyConfirmed,
      optionId: techStates[side].confirmedOptionId,
      usedDefault: false,
      delta: null,
    });
    if (appliedResult.alreadyConfirmed) {
      emit({ type: "tech_committed", side, commit });
    }
    return success("confirm_tech", commit);
  };

  const abortInternal = (
    reason: MatchAbortReason,
    at: number,
    optionsArg: { readonly processNow: boolean },
  ): MatchResult => {
    if (phase === "settle" && matchResult !== null) {
      throw new MatchError("match is already settled");
    }
    if (optionsArg.processNow && started) {
      assertNow(at);
      clockNow = at;
      processDue(at);
      if (phase === "settle" && matchResult !== null) {
        throw new MatchError("match is already settled");
      }
    } else {
      assertNow(at);
      clockNow = at;
    }
    transition("abort", at);
    emit({ type: "aborted", reason, at });
    const result: MatchResult = Object.freeze({
      outcome: "aborted",
      winner: null,
      reason,
      round: Math.max(0, round),
      rewardsEligible: false,
      countsStats: false,
      writesFirstWin: false,
      resumeOnNextLaunch: false as const,
      aborted: true,
      abortReason: reason,
    });
    matchResult = result;
    transition("settle", at);
    syncResourcePhases();
    emit({ type: "settled", result, at });
    return result;
  };

  const abort = (
    reason: MatchAbortReason,
    now: number,
  ): MatchActionOutcome<MatchResult> => {
    if (reason !== "quit" && reason !== "process_killed" && reason !== "exception") {
      return failure("abort", "INVALID_REASON", `invalid abort reason: ${String(reason)}`);
    }
    assertNow(now);
    if (phase === "settle" || phase === "abort") {
      return failure("abort", "MATCH_ENDED", `match is already in ${phase}`);
    }
    if (!started) {
      return failure("abort", "MATCH_NOT_STARTED", "match has not started");
    }
    try {
      const result = abortInternal(reason, now, { processNow: true });
      return success("abort", result);
    } catch (error) {
      if (error instanceof MatchError && /already settled/.test(error.message)) {
        return failure("abort", "MATCH_ENDED", error.message);
      }
      throw error;
    }
  };

  const handleProcessKilled = (now?: number): MatchResult => {
    const at = now ?? clockNow;
    if (phase === "settle" && matchResult !== null) {
      return matchResult;
    }
    return abortInternal("process_killed", at, { processNow: false });
  };

  const onAppHide = (now: number): void => {
    assertNow(now);
    if (started) {
      update(now);
    } else {
      clockNow = now;
    }
    hidden = true;
    hiddenSince = now;
    emit({ type: "app_hide", at: now });
  };

  const onAppShow = (now: number): PublicMatchSnapshot => {
    assertNow(now);
    const elapsedMs = hiddenSince === null ? 0 : now - hiddenSince;
    hidden = false;
    hiddenSince = null;
    emit({ type: "app_show", at: now, elapsedMs });
    if (started) {
      update(now);
    } else {
      clockNow = now;
    }
    return buildPublicSnapshot();
  };

  const getState = (now?: number): PublicMatchSnapshot => {
    if (now !== undefined) {
      return update(now);
    }
    return buildPublicSnapshot();
  };

  const getSideState = (side: MatchSide, now?: number): SideMatchSnapshot => {
    if (!isMatchSide(side)) {
      throw new MatchError(`invalid side: ${String(side)}`);
    }
    if (now !== undefined) {
      update(now);
    }
    return buildSideSnapshot(side);
  };

  const getSideResourceState = (side: MatchSide): SideResourceState => {
    if (!isMatchSide(side)) {
      throw new MatchError(`invalid side: ${String(side)}`);
    }
    return resourceStates[side];
  };

  const getSideTechState = (side: MatchSide): SideTechState => {
    if (!isMatchSide(side)) {
      throw new MatchError(`invalid side: ${String(side)}`);
    }
    return techStates[side];
  };

  const getRevealSummary = (): RevealSummary | null => currentReveal;

  const getOrders = (): readonly MatchOrder[] => Object.freeze([...orders]);

  const getBattleRecord = (roundNumber?: number): BattleRecord | null => {
    if (roundNumber === undefined) {
      return battleRecords.length > 0
        ? battleRecords[battleRecords.length - 1]
        : null;
    }
    return battleRecords.find((record) => record.round === roundNumber) ?? null;
  };

  const getResult = (): MatchResult | null => matchResult;

  const getConfig = (): MatchConfig => config;

  return Object.freeze({
    start,
    update,
    onAppHide,
    onAppShow,
    handleProcessKilled,
    abort,
    recruit,
    deploySlot,
    recruitFarmer,
    refreshSlot,
    setProvisionalTech,
    confirmTech,
    lock,
    getState,
    getSideState,
    getSideResourceState,
    getSideTechState,
    getRevealSummary,
    getOrders,
    getBattleRecord,
    getResult,
    getConfig,
  });
}
