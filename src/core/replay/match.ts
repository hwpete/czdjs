import { canonicalDigest, canonicalSerialize } from "./canonical.ts";
import {
  REPLAY_SCHEMA_VERSION,
  ReplayError,
  checkReplayCompatibility,
  digestFinal,
  digestReplay,
  digestTick,
  validateReplay,
} from "./index.ts";
import type {
  OpeningSnapshot,
  Replay,
  ReplayCompatibilityErrorCode,
  ReplayEnvironment,
  ReplayOrder,
  ReplaySide,
  ReplayValidationErrorCode,
  SideOpeningSnapshot,
  TickDigestRecord,
} from "./index.ts";
import {
  MATCH_PREP_MS,
  MATCH_ROUNDS_TOTAL,
  MATCH_TICK_MS,
  createMatch,
} from "../match/index.ts";
import type {
  CreateMatchOptions,
  MatchController,
  MatchEndReason,
  MatchOrder,
  MatchOutcome,
  MatchResult,
  MatchSide,
  TableRows,
} from "../match/index.ts";
import { PRNG_VERSION } from "../rng/index.ts";
import {
  settlementInputFromMatchResult,
} from "../meta/index.ts";
import type {
  MetaService,
  MetaSettlementResult,
  WallRatios,
} from "../meta/index.ts";
import type { CanonicalValue } from "./canonical.ts";

export const SIM_VERSION = "sim.v1" as const;
export const REPLAY_ARCHIVE_VERSION = 1 as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readParam(
  tables: TableRows,
  tableName: string,
  key: string,
): unknown {
  const rows = tables[tableName];
  if (!Array.isArray(rows)) return undefined;
  for (const row of rows) {
    if (row.key === key) return row.value;
  }
  return undefined;
}

export function createReplayEnvironment(
  configVersion: string,
  configDigest: string,
): ReplayEnvironment {
  if (typeof configVersion !== "string" || configVersion.length === 0) {
    throw new ReplayError("configVersion must be a non-empty string");
  }
  if (!/^[0-9a-f]{64}$/.test(configDigest)) {
    throw new ReplayError("configDigest must be a lowercase sha256 hex digest");
  }
  return Object.freeze({
    configVersion,
    configDigest,
    simVersion: SIM_VERSION,
    prngVersion: PRNG_VERSION,
  });
}

export interface ReplayRecordOptions {
  readonly configVersion: string;
  readonly configDigest: string;
  readonly simVersion?: string;
  readonly prngVersion?: string;
  readonly mode?: CanonicalValue;
  readonly map?: CanonicalValue;
  readonly playerLineup?: CanonicalValue;
  readonly aiLineup?: CanonicalValue;
  readonly playerEquipment?: CanonicalValue;
  readonly aiEquipment?: CanonicalValue;
  readonly playerStars?: CanonicalValue;
  readonly aiStars?: CanonicalValue;
  readonly openingSnapshot?: OpeningSnapshot;
}

export type CreateRecordedMatchOptions = CreateMatchOptions & ReplayRecordOptions;

export interface RecordedMatchController extends MatchController {
  buildReplay(): Replay;
  getOpeningSnapshot(): OpeningSnapshot | null;
  getReplayEnvironment(): ReplayEnvironment;
}

function defaultMode(tables: TableRows): CanonicalValue {
  const roundsTotal = readParam(tables, "mode_params", "rounds_total");
  const tiers = readParam(tables, "mode_params", "ai_difficulty_tiers");
  return {
    modeId: "ai_normal",
    roundsTotal:
      typeof roundsTotal === "number" && Number.isSafeInteger(roundsTotal)
        ? roundsTotal
        : MATCH_ROUNDS_TOTAL,
    aiDifficultyTier:
      typeof tiers === "number" && Number.isSafeInteger(tiers) ? 1 : 1,
  };
}

function defaultMap(tables: TableRows): CanonicalValue {
  const mapId = readParam(tables, "map", "map_id");
  return {
    mapId: typeof mapId === "string" ? mapId : "zhexia_huizhen_v0.1",
    columns: 20,
    rows: 30,
  };
}

function lineupFromResource(
  match: MatchController,
  side: MatchSide,
  override: CanonicalValue | undefined,
): CanonicalValue {
  if (override !== undefined) return override;
  const resource = match.getSideResourceState(side);
  return resource.selectedGenerals.map((generalId) => ({ generalId }));
}

function captureSide(
  match: MatchController,
  side: MatchSide,
  lineup: CanonicalValue,
  equipment: CanonicalValue | undefined,
  stars: CanonicalValue | undefined,
): SideOpeningSnapshot {
  const resource = match.getSideResourceState(side);
  const unitPool = resource.unitPool ?? [];
  return {
    lineup,
    equipment: equipment ?? [],
    ...(stars !== undefined ? { stars } : {}),
    ...(unitPool.length > 0
      ? { unit_pool: Object.freeze([...unitPool]) }
      : {}),
    initialGold: resource.gold,
    initialFood: resource.foodCapacityCurrent,
    barracks: resource.barracksSlots.map((slot) => slot ?? null),
  };
}

export function captureOpeningSnapshot(
  match: MatchController,
  tables: TableRows,
  options: ReplayRecordOptions = {
    configVersion: "unknown",
    configDigest: "0".repeat(64),
  },
): OpeningSnapshot {
  const player = captureSide(
    match,
    "player",
    lineupFromResource(match, "player", options.playerLineup),
    options.playerEquipment,
    options.playerStars,
  );
  const ai = captureSide(
    match,
    "ai",
    lineupFromResource(match, "ai", options.aiLineup),
    options.aiEquipment,
    options.aiStars,
  );
  return {
    mode: options.mode ?? defaultMode(tables),
    map: options.map ?? defaultMap(tables),
    player,
    ai,
  };
}

function toReplayOrder(order: MatchOrder): ReplayOrder {
  return {
    side: order.side,
    round: order.round,
    phase: order.phase,
    tick: order.tick,
    seq: order.seq,
    confirmSeq: order.confirmSeq,
    action: order.action,
    ...(order.payload !== undefined ? { payload: order.payload } : {}),
    timeoutLock: order.timeoutLock,
    defaultChoice: order.defaultChoice,
  };
}

export interface BuildReplayOptions extends ReplayRecordOptions {
  readonly matchSeed: number;
  readonly openingSnapshot: OpeningSnapshot;
}

export function buildReplayFromMatch(
  match: MatchController,
  options: BuildReplayOptions,
): Replay {
  const replay: Replay = {
    schemaVersion: REPLAY_SCHEMA_VERSION,
    header: {
      matchSeed: options.matchSeed,
      configVersion: options.configVersion,
      configDigest: options.configDigest,
      simVersion: options.simVersion ?? SIM_VERSION,
      prngVersion: options.prngVersion ?? PRNG_VERSION,
    },
    openingSnapshot: options.openingSnapshot,
    orders: match.getOrders().map(toReplayOrder),
  };
  return normalizeReplay(replay);
}

function normalizeReplay(replay: Replay): Replay {
  const validated = validateReplay(replay);
  if (!validated.ok) {
    throw new ReplayError(
      `generated replay is invalid: ${validated.code} at ${validated.path}: ${validated.message}`,
    );
  }
  return validated.value;
}

interface NormalizedSideStars {
  readonly unit?: Readonly<Record<string, number>>;
  readonly general?: Readonly<Record<string, number>>;
  readonly snapshot?: CanonicalValue;
}

function normalizeSideStars(
  combined: CanonicalValue | undefined,
  directUnit: Readonly<Record<string, number>> | undefined,
  directGeneral: Readonly<Record<string, number>> | undefined,
): NormalizedSideStars {
  if (combined !== undefined) {
    const record = isRecord(combined) ? combined : null;
    const unit =
      record && isRecord(record.unit)
        ? Object.freeze({ ...(record.unit as Record<string, number>) })
        : undefined;
    const general =
      record && isRecord(record.general)
        ? Object.freeze({ ...(record.general as Record<string, number>) })
        : undefined;
    const snapshot = {
      ...(isRecord(combined) ? combined : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(general !== undefined ? { general } : {}),
    };
    return {
      ...(unit !== undefined ? { unit } : {}),
      ...(general !== undefined ? { general } : {}),
      snapshot: snapshot as CanonicalValue,
    };
  }
  if (directUnit === undefined && directGeneral === undefined) return {};
  const unit = Object.freeze({ ...(directUnit ?? {}) });
  const general = Object.freeze({ ...(directGeneral ?? {}) });
  return {
    unit,
    general,
    snapshot: { unit, general } as CanonicalValue,
  };
}

export function createRecordedMatch(
  options: CreateRecordedMatchOptions,
): RecordedMatchController {
  const playerStars = normalizeSideStars(
    options.playerStars,
    options.playerUnitStars,
    options.playerGeneralStars,
  );
  const aiStars = normalizeSideStars(
    options.aiStars,
    options.aiUnitStars,
    options.aiGeneralStars,
  );
  const match = createMatch({
    tables: options.tables,
    matchSeed: options.matchSeed,
    ...(options.playerSelectedGenerals !== undefined
      ? { playerSelectedGenerals: options.playerSelectedGenerals }
      : {}),
    ...(options.aiSelectedGenerals !== undefined
      ? { aiSelectedGenerals: options.aiSelectedGenerals }
      : {}),
    ...(options.playerUnitPool !== undefined
      ? { playerUnitPool: options.playerUnitPool }
      : {}),
    ...(options.aiUnitPool !== undefined
      ? { aiUnitPool: options.aiUnitPool }
      : {}),
    ...(options.playerEquipment !== undefined
      ? { playerEquipment: options.playerEquipment as never }
      : {}),
    ...(options.aiEquipment !== undefined
      ? { aiEquipment: options.aiEquipment as never }
      : {}),
    ...(playerStars.unit !== undefined
      ? { playerUnitStars: playerStars.unit }
      : {}),
    ...(playerStars.general !== undefined
      ? { playerGeneralStars: playerStars.general }
      : {}),
    ...(aiStars.unit !== undefined ? { aiUnitStars: aiStars.unit } : {}),
    ...(aiStars.general !== undefined
      ? { aiGeneralStars: aiStars.general }
      : {}),
    ...(options.now !== undefined ? { now: options.now } : {}),
    ...(options.onEvent !== undefined ? { onEvent: options.onEvent } : {}),
  });
  let opening: OpeningSnapshot | null = null;

  const start = (now = 0) => {
    const snapshot = match.start(now);
    if (opening === null) {
      opening =
        options.openingSnapshot ??
        captureOpeningSnapshot(match, options.tables, {
          ...options,
          ...(playerStars.snapshot !== undefined
            ? { playerStars: playerStars.snapshot }
            : {}),
          ...(aiStars.snapshot !== undefined
            ? { aiStars: aiStars.snapshot }
            : {}),
        });
    }
    return snapshot;
  };

  const buildReplay = (): Replay => {
    if (opening === null) {
      throw new ReplayError("match has not started; opening snapshot unavailable");
    }
    const replay: Replay = {
      schemaVersion: REPLAY_SCHEMA_VERSION,
      header: {
        matchSeed: options.matchSeed,
        configVersion: options.configVersion,
        configDigest: options.configDigest,
        simVersion: options.simVersion ?? SIM_VERSION,
        prngVersion: options.prngVersion ?? PRNG_VERSION,
      },
      openingSnapshot: opening,
      orders: match.getOrders().map(toReplayOrder),
    };
    return normalizeReplay(replay);
  };

  return {
    ...match,
    start,
    buildReplay,
    getOpeningSnapshot: () => opening,
    getReplayEnvironment: () =>
      createReplayEnvironment(options.configVersion, options.configDigest),
  };
}

export type ReplayRunFailureCode =
  | ReplayValidationErrorCode
  | ReplayCompatibilityErrorCode
  | "match_error"
  | "order_mismatch"
  | "order_timing"
  | "unsupported_action"
  | "action_failed"
  | "sim_failure";

export interface ReplayRoundDigest {
  readonly round: number;
  readonly ticks: number;
  readonly result: string;
  readonly winner: string | null;
  readonly reason: string;
  readonly digest: string;
}

export interface ReplayRunValue {
  readonly replay: Replay;
  readonly result: MatchResult;
  readonly orders: readonly ReplayOrder[];
  readonly rounds: readonly ReplayRoundDigest[];
  readonly tickDigests: readonly TickDigestRecord[];
  readonly inputDigest: string;
  readonly finalDigest: string;
  readonly resultDigest: string;
}

export type ReplayRunOutcome =
  | { readonly ok: true; readonly value: ReplayRunValue }
  | {
      readonly ok: false;
      readonly code: ReplayRunFailureCode;
      readonly message: string;
      readonly path?: string;
      readonly orderIndex?: number;
      readonly side?: ReplaySide;
    };

export interface ReplayRunOptions {
  readonly tables: TableRows;
  readonly environment: ReplayEnvironment;
}

class ReplayRunError extends Error {
  readonly code: ReplayRunFailureCode;
  readonly orderIndex?: number;
  readonly path?: string;
  readonly side?: ReplaySide;

  constructor(
    code: ReplayRunFailureCode,
    message: string,
    extra: { orderIndex?: number; path?: string; side?: ReplaySide } = {},
  ) {
    super(message);
    this.name = "ReplayRunError";
    this.code = code;
    this.orderIndex = extra.orderIndex;
    this.path = extra.path;
    this.side = extra.side;
  }
}

function extractGeneralIds(lineup: CanonicalValue): readonly string[] | undefined {
  if (!Array.isArray(lineup)) return undefined;
  const ids: string[] = [];
  for (const entry of lineup) {
    if (typeof entry === "string" && entry.length > 0) {
      ids.push(entry);
    } else if (isRecord(entry) && typeof entry.generalId === "string" && entry.generalId.length > 0) {
      ids.push(entry.generalId);
    } else {
      return undefined;
    }
  }
  return ids.length > 0 ? ids : undefined;
}

function payloadRecord(
  order: ReplayOrder,
  code: ReplayRunFailureCode,
  index: number,
): Record<string, unknown> {
  if (!isRecord(order.payload)) {
    throw new ReplayRunError(
      code,
      `order ${index} (${order.action}) requires an object payload`,
      { orderIndex: index },
    );
  }
  return order.payload;
}

function payloadSlotIndex(
  order: ReplayOrder,
  index: number,
): number {
  const payload = payloadRecord(order, "action_failed", index);
  const slotIndex = payload.slotIndex;
  if (
    typeof slotIndex !== "number" ||
    !Number.isSafeInteger(slotIndex) ||
    slotIndex < 0
  ) {
    throw new ReplayRunError(
      "action_failed",
      `order ${index} (${order.action}) has invalid slotIndex`,
      { orderIndex: index },
    );
  }
  return slotIndex;
}

interface OrderSyncState {
  readonly orders: readonly ReplayOrder[];
  realized: number;
}

function syncGeneratedOrders(
  match: MatchController,
  state: OrderSyncState,
  index: number,
): void {
  const generated = match.getOrders();
  while (state.realized < generated.length) {
    if (state.realized >= state.orders.length) {
      throw new ReplayRunError(
        "order_mismatch",
        `replay ended but match generated extra order at seq ${state.realized + 1}`,
        { orderIndex: index },
      );
    }
    const actual = toReplayOrder(generated[state.realized]);
    const expected = state.orders[state.realized];
    if (
      canonicalSerialize(actual) !== canonicalSerialize(expected)
    ) {
      throw new ReplayRunError(
        "order_mismatch",
        `generated order ${state.realized + 1} differs from replay (${expected.action}/${expected.side})`,
        { orderIndex: state.realized },
      );
    }
    state.realized += 1;
  }
}

function createReplayMatch(
  replay: Replay,
  tables: TableRows,
): MatchController {
  const playerGenerals = extractGeneralIds(replay.openingSnapshot.player.lineup);
  const aiGenerals = extractGeneralIds(replay.openingSnapshot.ai.lineup);
  const playerEquipment = isRecord(replay.openingSnapshot.player.equipment)
    ? (replay.openingSnapshot.player.equipment as never)
    : undefined;
  const aiEquipment = isRecord(replay.openingSnapshot.ai.equipment)
    ? (replay.openingSnapshot.ai.equipment as never)
    : undefined;
  const playerStars = isRecord(replay.openingSnapshot.player.stars)
    ? replay.openingSnapshot.player.stars
    : undefined;
  const aiStars = isRecord(replay.openingSnapshot.ai.stars)
    ? replay.openingSnapshot.ai.stars
    : undefined;
  const playerUnitPool = Array.isArray(replay.openingSnapshot.player.unit_pool)
    ? (replay.openingSnapshot.player.unit_pool as readonly string[])
    : [];
  const aiUnitPool = Array.isArray(replay.openingSnapshot.ai.unit_pool)
    ? (replay.openingSnapshot.ai.unit_pool as readonly string[])
    : [];
  return createMatch({
    tables,
    matchSeed: replay.header.matchSeed,
    playerUnitPool,
    aiUnitPool,
    ...(playerGenerals !== undefined
      ? { playerSelectedGenerals: playerGenerals }
      : {}),
    ...(aiGenerals !== undefined ? { aiSelectedGenerals: aiGenerals } : {}),
    ...(playerEquipment !== undefined ? { playerEquipment } : {}),
    ...(aiEquipment !== undefined ? { aiEquipment } : {}),
    ...(playerStars !== undefined
      ? { playerUnitStars: (playerStars as Record<string, unknown>).unit as never, playerGeneralStars: (playerStars as Record<string, unknown>).general as never }
      : {}),
    ...(aiStars !== undefined
      ? { aiUnitStars: (aiStars as Record<string, unknown>).unit as never, aiGeneralStars: (aiStars as Record<string, unknown>).general as never }
      : {}),
    now: 0,
  });
}

function runReplayInternal(
  replay: Replay,
  options: ReplayRunOptions,
): ReplayRunValue {
  let match: MatchController;
  try {
    match = createReplayMatch(replay, options.tables);
    match.start(0);
  } catch (error) {
    throw new ReplayRunError(
      "match_error",
      error instanceof Error ? error.message : String(error),
    );
  }

  const state: OrderSyncState = { orders: replay.orders, realized: 0 };
  let clock = 0;

  const advanceTo = (target: number, forceUpdate: boolean): void => {
    if (target < clock) {
      throw new ReplayRunError(
        "order_timing",
        `order time ${target} moves backwards from ${clock}`,
        { orderIndex: state.realized },
      );
    }
    if (forceUpdate || target > clock) {
      try {
        match.update(target);
      } catch (error) {
        throw new ReplayRunError(
          "match_error",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    if (target > clock) clock = target;
  };

  const primeTimeoutTech = (targetTick: number): void => {
    for (let j = state.realized; j < replay.orders.length; j += 1) {
      const candidate = replay.orders[j];
      if (candidate.tick > targetTick) break;
      if (candidate.tick !== targetTick) continue;
      if (candidate.action !== "tech_confirm" || !candidate.timeoutLock) {
        continue;
      }
      const payload = candidate.payload;
      if (
        !isRecord(payload) ||
        payload.trigger !== "timeout" ||
        payload.usedDefault === true ||
        typeof payload.optionId !== "string"
      ) {
        continue;
      }
      const techState = match.getSideTechState(candidate.side);
      if (techState.offer === null || techState.confirmedOptionId !== null) {
        continue;
      }
      const result = match.setProvisionalTech(candidate.side, payload.optionId);
      if (!result.ok) {
        throw new ReplayRunError(
          "action_failed",
          `provisional tech failed for ${candidate.side}: ${result.code} ${result.message}`,
          { orderIndex: j, side: candidate.side },
        );
      }
    }
  };

  const applyAction = (order: ReplayOrder, index: number, at: number): void => {
    const side: MatchSide = order.side;
    switch (order.action) {
      case "recruit": {
        const result = match.recruit(side, at);
        if (!result.ok) {
          throw new ReplayRunError(
            "action_failed",
            `recruit failed at order ${index + 1}: ${result.code} ${result.message}`,
            { orderIndex: index, side },
          );
        }
        return;
      }
      case "refresh": {
        const slotIndex = payloadSlotIndex(order, index);
        const result = match.refreshSlot(side, slotIndex, at);
        if (!result.ok) {
          throw new ReplayRunError(
            "action_failed",
            `refresh failed at order ${index + 1}: ${result.code} ${result.message}`,
            { orderIndex: index, side },
          );
        }
        return;
      }
      case "recruit_farmer": {
        const payload = payloadRecord(order, "action_failed", index);
        const slotIndex = payloadSlotIndex(order, index);
        const farmSlotIndex = payload.farmSlotIndex;
        if (
          farmSlotIndex !== null &&
          farmSlotIndex !== undefined &&
          (typeof farmSlotIndex !== "number" ||
            !Number.isSafeInteger(farmSlotIndex) ||
            farmSlotIndex < 0)
        ) {
          throw new ReplayRunError(
            "action_failed",
            `order ${index + 1} has invalid farmSlotIndex`,
            { orderIndex: index, side },
          );
        }
        const result = match.recruitFarmer(
          side,
          slotIndex,
          typeof farmSlotIndex === "number" ? farmSlotIndex : null,
          at,
        );
        if (!result.ok) {
          throw new ReplayRunError(
            "action_failed",
            `recruitFarmer failed at order ${index + 1}: ${result.code} ${result.message}`,
            { orderIndex: index, side },
          );
        }
        return;
      }
      case "deploy_unit":
      case "deploy_general":
      case "deploy_farmer": {
        const slotIndex = payloadSlotIndex(order, index);
        const result = match.deploySlot(side, slotIndex, at);
        if (!result.ok) {
          throw new ReplayRunError(
            "action_failed",
            `deploy failed at order ${index + 1}: ${result.code} ${result.message}`,
            { orderIndex: index, side },
          );
        }
        return;
      }
      case "tech_confirm": {
        const payload = payloadRecord(order, "action_failed", index);
        const trigger = payload.trigger;
        const optionId =
          typeof payload.optionId === "string" ? payload.optionId : undefined;
        if (trigger === "confirm") {
          const result = match.confirmTech(side, optionId, at);
          if (!result.ok) {
            throw new ReplayRunError(
              "action_failed",
              `confirmTech failed at order ${index + 1}: ${result.code} ${result.message}`,
              { orderIndex: index, side },
            );
          }
          return;
        }
        if (trigger === "lock") {
          if (optionId === undefined) {
            throw new ReplayRunError(
              "action_failed",
              `order ${index + 1} lock tech commit has no optionId`,
              { orderIndex: index, side },
            );
          }
          if (payload.usedDefault !== true) {
            const provisional = match.setProvisionalTech(side, optionId);
            if (!provisional.ok) {
              throw new ReplayRunError(
                "action_failed",
                `provisional tech failed at order ${index + 1}: ${provisional.code} ${provisional.message}`,
                { orderIndex: index, side },
              );
            }
          }
          const locked = match.lock(side, at);
          if (!locked.ok) {
            throw new ReplayRunError(
              "action_failed",
              `lock failed at order ${index + 1}: ${locked.code} ${locked.message}`,
              { orderIndex: index, side },
            );
          }
          return;
        }
        throw new ReplayRunError(
          "unsupported_action",
          `unsupported tech_confirm trigger ${String(trigger)} at order ${index + 1}`,
          { orderIndex: index, side },
        );
      }
      case "lock": {
        const result = match.lock(side, at);
        if (!result.ok) {
          throw new ReplayRunError(
            "action_failed",
            `lock failed at order ${index + 1}: ${result.code} ${result.message}`,
            { orderIndex: index, side },
          );
        }
        return;
      }
      default:
        throw new ReplayRunError(
          "unsupported_action",
          `unsupported replay action: ${order.action}`,
          { orderIndex: index, side },
        );
    }
  };

  let guard = 0;
  const maxIterations = replay.orders.length * 3 + 10;
  while (state.realized < replay.orders.length) {
    guard += 1;
    if (guard > maxIterations) {
      throw new ReplayRunError(
        "order_mismatch",
        "replay did not progress while matching orders",
        { orderIndex: state.realized },
      );
    }
    const index = state.realized;
    const order = replay.orders[index];
    const at = order.tick * MATCH_TICK_MS;
    const before = state.realized;

    if (
      order.timeoutLock &&
      (order.action === "lock" || order.action === "tech_confirm")
    ) {
      const prepStart = at - MATCH_PREP_MS;
      if (prepStart > clock) {
        advanceTo(prepStart, false);
      }
      primeTimeoutTech(order.tick);
      advanceTo(at, true);
      syncGeneratedOrders(match, state, index);
      if (state.realized === before) {
        throw new ReplayRunError(
          "order_mismatch",
          `timeout order ${index + 1} was not generated by the match clock`,
          { orderIndex: index },
        );
      }
      continue;
    }

    if (at > clock) {
      if (order.action === "tech_confirm") {
        const payload = payloadRecord(order, "action_failed", index);
        if (
          payload.trigger === "lock" &&
          payload.usedDefault !== true &&
          typeof payload.optionId === "string"
        ) {
          const techState = match.getSideTechState(order.side);
          if (techState.offer !== null && techState.confirmedOptionId === null) {
            const provisional = match.setProvisionalTech(
              order.side,
              payload.optionId,
            );
            if (!provisional.ok) {
              throw new ReplayRunError(
                "action_failed",
                `provisional tech failed at order ${index + 1}: ${provisional.code} ${provisional.message}`,
                { orderIndex: index, side: order.side },
              );
            }
          }
        }
      }
      advanceTo(at, false);
      syncGeneratedOrders(match, state, index);
      if (state.realized > index) {
        continue;
      }
    }
    if (at < clock) {
      throw new ReplayRunError(
        "order_timing",
        `order ${index + 1} time ${at} is before current clock ${clock}`,
        { orderIndex: index },
      );
    }
    applyAction(order, index, at);
    clock = Math.max(clock, at);
    syncGeneratedOrders(match, state, index);
    if (state.realized === before) {
      throw new ReplayRunError(
        "order_mismatch",
        `order ${index + 1} (${order.action}) did not produce a matching generated order`,
        { orderIndex: index },
      );
    }
  }

  syncGeneratedOrders(match, state, replay.orders.length);
  if (match.getOrders().length !== replay.orders.length) {
    throw new ReplayRunError(
      "order_mismatch",
      "replay orders do not cover all recorded orders",
    );
  }

  const maxSettleSteps = (MATCH_ROUNDS_TOTAL + 2) * 400;
  let settleSteps = 0;
  while (match.getResult() === null && match.getState().phase !== "settle") {
    settleSteps += 1;
    if (settleSteps > maxSettleSteps) {
      throw new ReplayRunError(
        "sim_failure",
        "replay did not reach settle after all orders",
      );
    }
    match.update(clock + MATCH_TICK_MS);
    clock += MATCH_TICK_MS;
    if (match.getOrders().length > replay.orders.length) {
      throw new ReplayRunError(
        "order_mismatch",
        "match generated extra orders while settling replay",
      );
    }
  }
  syncGeneratedOrders(match, state, replay.orders.length);

  const result = match.getResult();
  if (result === null) {
    throw new ReplayRunError("sim_failure", "replay finished without a result");
  }

  const rounds: ReplayRoundDigest[] = [];
  const tickDigests: TickDigestRecord[] = [];
  let globalTick = 0;
  try {
    for (let round = 1; round <= MATCH_ROUNDS_TOTAL; round += 1) {
      const record = match.getBattleRecord(round);
      if (record === null) continue;
      rounds.push({
        round: record.round,
        ticks: record.ticks.length,
        result: record.result.result,
        winner: record.result.winner,
        reason: record.result.reason,
        digest: record.result.digest,
      });
      for (const tickResult of record.ticks) {
        const digest = digestTick({
          tick: globalTick,
          state: tickResult,
        });
        tickDigests.push(Object.freeze({ tick: globalTick, digest }));
        globalTick += 1;
      }
    }
  } catch (error) {
    throw new ReplayRunError(
      "sim_failure",
      `tick digest failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const finalDigest = digestFinal(
    { result, rounds },
    tickDigests.map((entry) => entry.digest),
  );
  const inputDigest = digestReplay(replay);
  const orders = match.getOrders().map(toReplayOrder);
  const resultDigest = canonicalDigest({
    schemaVersion: replay.schemaVersion,
    inputDigest,
    matchSeed: replay.header.matchSeed,
    configVersion: replay.header.configVersion,
    configDigest: replay.header.configDigest,
    simVersion: replay.header.simVersion,
    prngVersion: replay.header.prngVersion,
    openingSnapshot: replay.openingSnapshot,
    orders,
    result,
    rounds,
    tickDigests,
    finalDigest,
  });

  return Object.freeze({
    replay,
    result,
    orders,
    rounds,
    tickDigests,
    inputDigest,
    finalDigest,
    resultDigest,
  });
}

export function runReplay(
  input: unknown,
  options: ReplayRunOptions,
): ReplayRunOutcome {
  const validated = validateReplay(input);
  if (!validated.ok) {
    return {
      ok: false,
      code: validated.code,
      message: validated.message,
      path: validated.path,
    };
  }
  const replay = validated.value;
  const compatibility = checkReplayCompatibility(replay, options.environment);
  if (!compatibility.ok) {
    return {
      ok: false,
      code: compatibility.code,
      message: compatibility.message,
    };
  }
  try {
    return {
      ok: true,
      value: runReplayInternal(replay, options),
    };
  } catch (error) {
    if (error instanceof ReplayRunError) {
      return {
        ok: false,
        code: error.code,
        message: error.message,
        ...(error.orderIndex !== undefined
          ? { orderIndex: error.orderIndex }
          : {}),
        ...(error.path !== undefined ? { path: error.path } : {}),
      };
    }
    return {
      ok: false,
      code: "sim_failure",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export interface ReplayArchiveExpected {
  readonly inputDigest: string;
  readonly resultDigest: string;
  readonly finalDigest: string;
  readonly tickDigests: readonly TickDigestRecord[];
  readonly outcome: MatchOutcome;
  readonly reason: MatchEndReason;
  readonly round: number;
  readonly rounds: readonly ReplayRoundDigest[];
}

export interface ReplayArchive {
  readonly archiveVersion: typeof REPLAY_ARCHIVE_VERSION;
  readonly replay: Replay;
  readonly expected: ReplayArchiveExpected;
}

export function createReplayArchive(run: ReplayRunValue): ReplayArchive {
  return {
    archiveVersion: REPLAY_ARCHIVE_VERSION,
    replay: run.replay,
    expected: {
      inputDigest: run.inputDigest,
      resultDigest: run.resultDigest,
      finalDigest: run.finalDigest,
      tickDigests: run.tickDigests,
      outcome: run.result.outcome,
      reason: run.result.reason,
      round: run.result.round,
      rounds: run.rounds,
    },
  };
}

export function serializeReplayArchive(archive: ReplayArchive): string {
  return canonicalSerialize(archive);
}

export type ReplayArchiveParseErrorCode =
  | ReplayValidationErrorCode
  | "invalid_archive";

export type ReplayArchiveParseOutcome =
  | { readonly ok: true; readonly value: ReplayArchive }
  | {
      readonly ok: false;
      readonly code: ReplayArchiveParseErrorCode;
      readonly message: string;
      readonly path?: string;
    };

function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function parseReplayArchive(
  input: unknown,
): ReplayArchiveParseOutcome {
  if (!isRecord(input)) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "replay archive must be an object",
      path: "$",
    };
  }
  if (input.archiveVersion !== REPLAY_ARCHIVE_VERSION) {
    return {
      ok: false,
      code: "invalid_archive",
      message: `replay archiveVersion must be ${REPLAY_ARCHIVE_VERSION}`,
      path: "$.archiveVersion",
    };
  }
  const validated = validateReplay(input.replay);
  if (!validated.ok) {
    return {
      ok: false,
      code: validated.code,
      message: validated.message,
      path: `$.replay${validated.path.slice(1)}`,
    };
  }
  const expected = input.expected;
  if (!isRecord(expected)) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "archive expected block must be an object",
      path: "$.expected",
    };
  }
  const inputDigest = expected.inputDigest;
  const resultDigest = expected.resultDigest;
  const finalDigest = expected.finalDigest;
  if (!isDigest(inputDigest)) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "expected.inputDigest must be a sha256 hex digest",
      path: "$.expected.inputDigest",
    };
  }
  if (!isDigest(resultDigest)) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "expected.resultDigest must be a sha256 hex digest",
      path: "$.expected.resultDigest",
    };
  }
  if (!isDigest(finalDigest)) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "expected.finalDigest must be a sha256 hex digest",
      path: "$.expected.finalDigest",
    };
  }
  if (
    typeof expected.outcome !== "string" ||
    typeof expected.reason !== "string" ||
    typeof expected.round !== "number" ||
    !Number.isSafeInteger(expected.round) ||
    expected.round < 0 ||
    !Array.isArray(expected.tickDigests) ||
    !Array.isArray(expected.rounds)
  ) {
    return {
      ok: false,
      code: "invalid_archive",
      message: "archive expected summary is malformed",
      path: "$.expected",
    };
  }
  for (let index = 0; index < expected.tickDigests.length; index += 1) {
    const entry = expected.tickDigests[index];
    if (
      !isRecord(entry) ||
      typeof entry.tick !== "number" ||
      !Number.isSafeInteger(entry.tick) ||
      entry.tick < 0 ||
      !isDigest(entry.digest)
    ) {
      return {
        ok: false,
        code: "invalid_archive",
        message: "archive tickDigests entry is malformed",
        path: `$.expected.tickDigests[${index}]`,
      };
    }
  }
  return {
    ok: true,
    value: {
      archiveVersion: REPLAY_ARCHIVE_VERSION,
      replay: validated.value,
      expected: {
        inputDigest,
        resultDigest,
        finalDigest,
        tickDigests: expected.tickDigests as readonly TickDigestRecord[],
        outcome: expected.outcome as MatchOutcome,
        reason: expected.reason as MatchEndReason,
        round: expected.round,
        rounds: expected.rounds as readonly ReplayRoundDigest[],
      },
    },
  };
}

export type ReplayArchiveVerifyOutcome =
  | { readonly ok: true; readonly value: ReplayRunValue }
  | {
      readonly ok: false;
      readonly code: ReplayArchiveParseErrorCode | ReplayRunFailureCode | "archive_mismatch";
      readonly message: string;
      readonly path?: string;
    };

export function verifyReplayArchive(
  input: unknown,
  options: ReplayRunOptions,
): ReplayArchiveVerifyOutcome {
  const parsed = parseReplayArchive(input);
  if (!parsed.ok) return parsed;
  const archive = parsed.value;
  const run = runReplay(archive.replay, options);
  if (!run.ok) return run;
  const value = run.value;
  const expected = archive.expected;
  if (value.inputDigest !== expected.inputDigest) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: `inputDigest mismatch: expected ${expected.inputDigest}, got ${value.inputDigest}`,
      path: "$.expected.inputDigest",
    };
  }
  if (value.resultDigest !== expected.resultDigest) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: `resultDigest mismatch: expected ${expected.resultDigest}, got ${value.resultDigest}`,
      path: "$.expected.resultDigest",
    };
  }
  if (value.finalDigest !== expected.finalDigest) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: `finalDigest mismatch: expected ${expected.finalDigest}, got ${value.finalDigest}`,
      path: "$.expected.finalDigest",
    };
  }
  if (
    value.result.outcome !== expected.outcome ||
    value.result.reason !== expected.reason ||
    value.result.round !== expected.round
  ) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: "result summary does not match archived outcome/reason/round",
      path: "$.expected",
    };
  }
  if (
    canonicalSerialize(value.rounds) !== canonicalSerialize(expected.rounds)
  ) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: "round digests do not match archived rounds",
      path: "$.expected.rounds",
    };
  }
  if (
    canonicalSerialize(value.tickDigests) !==
    canonicalSerialize(expected.tickDigests)
  ) {
    return {
      ok: false,
      code: "archive_mismatch",
      message: "tick digests do not match archived tickDigests",
      path: "$.expected.tickDigests",
    };
  }
  return { ok: true, value };
}

export interface SettleReplayOptions {
  readonly matchId: string;
  readonly meta: MetaService;
  readonly kind?: "normal" | "teaching";
  readonly occurredAt?: string;
  readonly wallRatios?: WallRatios | null;
}

export type SettleReplayOutcome =
  | {
      readonly ok: true;
      readonly value: {
        readonly simulation: ReplayRunValue;
        readonly settlement: MetaSettlementResult;
      };
    }
  | {
      readonly ok: false;
      readonly code: "invalid_input" | "settlement_failed";
      readonly message: string;
    };

export function settleReplayMatch(
  run: ReplayRunValue,
  options: SettleReplayOptions,
): SettleReplayOutcome {
  if (typeof options.matchId !== "string" || options.matchId.length === 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: "matchId must be a non-empty string",
    };
  }
  const input = settlementInputFromMatchResult(options.matchId, run.result, {
    ...(options.kind !== undefined ? { kind: options.kind } : {}),
    ...(options.occurredAt !== undefined
      ? { occurredAt: options.occurredAt }
      : {}),
    ...(options.wallRatios !== undefined
      ? { wallRatios: options.wallRatios }
      : {}),
    matchSeed: run.replay.header.matchSeed,
  });
  const settled = options.meta.settleMatch(input);
  if (!settled.ok) {
    return {
      ok: false,
      code: "settlement_failed",
      message: `${settled.code}: ${settled.message}`,
    };
  }
  return {
    ok: true,
    value: { simulation: run, settlement: settled.value },
  };
}
