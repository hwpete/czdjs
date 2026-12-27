import { isUint32 } from "../rng/index.ts";
import {
  CanonicalSerializationError,
  canonicalDigest,
  canonicalSerialize,
} from "./canonical.ts";
import type { CanonicalValue } from "./canonical.ts";

export const REPLAY_SCHEMA_VERSION = 1 as const;

export { canonicalDigest, canonicalSerialize } from "./canonical.ts";
export type { CanonicalValue } from "./canonical.ts";
export { sha256Hex, utf8Encode } from "./sha256.ts";

export type ReplaySide = "player" | "ai";

export interface ReplayHeader {
  readonly matchSeed: number;
  readonly configVersion: string;
  readonly configDigest: string;
  readonly simVersion: string;
  readonly prngVersion: string;
}

export interface SideOpeningSnapshot {
  readonly lineup: CanonicalValue;
  readonly equipment: CanonicalValue;
  readonly stars?: CanonicalValue;
  readonly unit_pool?: CanonicalValue;
  readonly initialGold: number;
  readonly initialFood: number;
  readonly barracks: readonly (string | null)[];
}

export interface OpeningSnapshot {
  readonly mode: CanonicalValue;
  readonly map: CanonicalValue;
  readonly player: SideOpeningSnapshot;
  readonly ai: SideOpeningSnapshot;
}

export interface ReplayOrder {
  readonly side: ReplaySide;
  readonly round: number;
  readonly phase: string;
  readonly tick: number;
  readonly seq: number;
  readonly confirmSeq?: number;
  readonly action: string;
  readonly payload?: CanonicalValue;
  readonly timeoutLock: boolean;
  readonly defaultChoice: boolean;
}

export interface Replay {
  readonly schemaVersion: typeof REPLAY_SCHEMA_VERSION;
  readonly header: ReplayHeader;
  readonly openingSnapshot: OpeningSnapshot;
  readonly orders: readonly ReplayOrder[];
}

export interface ReplayEnvironment {
  readonly configVersion: string;
  readonly configDigest: string;
  readonly simVersion: string;
  readonly prngVersion: string;
}

export type ReplayValidationErrorCode =
  | "invalid_shape"
  | "invalid_value"
  | "unsupported_schema";

export type ReplayValidationResult =
  | { readonly ok: true; readonly value: Replay }
  | {
      readonly ok: false;
      readonly code: ReplayValidationErrorCode;
      readonly message: string;
      readonly path: string;
    };

export type ReplayCompatibilityErrorCode =
  | "config_version_mismatch"
  | "config_digest_mismatch"
  | "sim_version_mismatch"
  | "prng_version_mismatch";

export type ReplayCompatibilityResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: ReplayCompatibilityErrorCode;
      readonly message: string;
    };

export class ReplayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplayError";
  }
}

class ReplayShapeError extends Error {
  readonly code: ReplayValidationErrorCode;
  readonly path: string;

  constructor(code: ReplayValidationErrorCode, path: string, message: string) {
    super(message);
    this.name = "ReplayShapeError";
    this.code = code;
    this.path = path;
  }
}

function shapeFail(
  code: ReplayValidationErrorCode,
  path: string,
  message: string,
): never {
  throw new ReplayShapeError(code, path, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const HEX_DIGEST = /^[0-9a-f]{64}$/;

function readRecord(
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    shapeFail("invalid_shape", path, "must be an object");
  }
  return value;
}

function assertKnownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      shapeFail("invalid_shape", `${path}.${key}`, "unexpected property");
    }
  }
}

function readString(
  record: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) {
    shapeFail("invalid_shape", `${path}.${key}`, "must be a non-empty string");
  }
  return value;
}

function readNonNegativeInt(
  record: Record<string, unknown>,
  key: string,
  path: string,
  minimum = 0,
): number {
  const value = record[key];
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum
  ) {
    shapeFail(
      "invalid_shape",
      `${path}.${key}`,
      `must be a safe integer >= ${minimum}`,
    );
  }
  return value;
}

function readBoolean(
  record: Record<string, unknown>,
  key: string,
  path: string,
): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    shapeFail("invalid_shape", `${path}.${key}`, "must be a boolean");
  }
  return value;
}

function readCanonical(
  value: unknown,
  path: string,
  requireNonNull: boolean,
): CanonicalValue {
  if (value === undefined || (requireNonNull && value === null)) {
    shapeFail(
      "invalid_shape",
      path,
      requireNonNull ? "must be a non-null value" : "must be defined",
    );
  }
  try {
    canonicalSerialize(value);
  } catch (error) {
    if (error instanceof CanonicalSerializationError) {
      const suffix = error.path === "$" ? "" : error.path.slice(1);
      shapeFail("invalid_value", `${path}${suffix}`, error.message);
    }
    throw error;
  }
  return value as CanonicalValue;
}

function readOptionalUnitPool(
  record: Record<string, unknown>,
  path: string,
): readonly string[] | undefined {
  if (record.unit_pool === undefined) return undefined;
  const value = readCanonical(record.unit_pool, `${path}.unit_pool`, true);
  if (!Array.isArray(value)) {
    shapeFail("invalid_shape", `${path}.unit_pool`, "must be an array");
  }
  const pool: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const unitId = value[index];
    if (typeof unitId !== "string" || unitId.length === 0) {
      shapeFail(
        "invalid_shape",
        `${path}.unit_pool[${index}]`,
        "must be a non-empty string",
      );
    }
    if (seen.has(unitId)) {
      shapeFail(
        "invalid_shape",
        `${path}.unit_pool[${index}]`,
        "unit ids must be distinct",
      );
    }
    seen.add(unitId);
    pool.push(unitId);
  }
  return Object.freeze(pool);
}

function readSideOpening(
  value: unknown,
  path: string,
): SideOpeningSnapshot {
  const record = readRecord(value, path);
  assertKnownKeys(
    record,
    [
      "lineup",
      "equipment",
      "stars",
      "unit_pool",
      "initialGold",
      "initialFood",
      "barracks",
    ],
    path,
  );
  const lineup = readCanonical(record.lineup, `${path}.lineup`, true);
  const equipment = readCanonical(record.equipment, `${path}.equipment`, true);
  const stars =
    record.stars === undefined
      ? undefined
      : readCanonical(record.stars, `${path}.stars`, true);
  const unitPool = readOptionalUnitPool(record, path);
  const initialGold = readNonNegativeInt(record, "initialGold", path);
  const initialFood = readNonNegativeInt(record, "initialFood", path);
  if (!Array.isArray(record.barracks)) {
    shapeFail("invalid_shape", `${path}.barracks`, "must be an array");
  }
  if (record.barracks.length !== 8) {
    shapeFail(
      "invalid_shape",
      `${path}.barracks`,
      "must contain exactly 8 slots",
    );
  }
  const barracks: (string | null)[] = [];
  for (let index = 0; index < record.barracks.length; index += 1) {
    const slot: unknown = record.barracks[index];
    if (slot === null) {
      barracks.push(null);
      continue;
    }
    if (typeof slot !== "string" || slot.length === 0) {
      shapeFail(
        "invalid_shape",
        `${path}.barracks[${index}]`,
        "must be null or a non-empty string",
      );
    }
    barracks.push(slot);
  }
  return {
    lineup,
    equipment,
    ...(stars !== undefined ? { stars } : {}),
    ...(unitPool !== undefined ? { unit_pool: unitPool } : {}),
    initialGold,
    initialFood,
    barracks,
  };
}

function readOpeningSnapshot(value: unknown, path: string): OpeningSnapshot {
  const record = readRecord(value, path);
  assertKnownKeys(record, ["mode", "map", "player", "ai"], path);
  const mode = readCanonical(record.mode, `${path}.mode`, true);
  const map = readCanonical(record.map, `${path}.map`, true);
  const player = readSideOpening(record.player, `${path}.player`);
  const ai = readSideOpening(record.ai, `${path}.ai`);
  return { mode, map, player, ai };
}

function readHeader(value: unknown, path: string): ReplayHeader {
  const record = readRecord(value, path);
  assertKnownKeys(
    record,
    [
      "matchSeed",
      "configVersion",
      "configDigest",
      "simVersion",
      "prngVersion",
    ],
    path,
  );
  const matchSeed = record.matchSeed;
  if (!isUint32(matchSeed)) {
    shapeFail("invalid_shape", `${path}.matchSeed`, "must be a uint32");
  }
  const configVersion = readString(record, "configVersion", path);
  const configDigest = readString(record, "configDigest", path);
  if (!HEX_DIGEST.test(configDigest)) {
    shapeFail(
      "invalid_shape",
      `${path}.configDigest`,
      "must be a lowercase sha256 hex digest",
    );
  }
  const simVersion = readString(record, "simVersion", path);
  const prngVersion = readString(record, "prngVersion", path);
  return {
    matchSeed,
    configVersion,
    configDigest,
    simVersion,
    prngVersion,
  };
}

const ORDER_KEYS = [
  "side",
  "round",
  "phase",
  "tick",
  "seq",
  "confirmSeq",
  "action",
  "payload",
  "timeoutLock",
  "defaultChoice",
] as const;

function readOrder(value: unknown, path: string): ReplayOrder {
  const record = readRecord(value, path);
  assertKnownKeys(record, ORDER_KEYS, path);
  const side = record.side;
  if (side !== "player" && side !== "ai") {
    shapeFail(
      "invalid_shape",
      `${path}.side`,
      'must be "player" or "ai"',
    );
  }
  const round = readNonNegativeInt(record, "round", path, 1);
  const phase = readString(record, "phase", path);
  const tick = readNonNegativeInt(record, "tick", path);
  const seq = readNonNegativeInt(record, "seq", path);
  let confirmSeq: number | undefined;
  if (record.confirmSeq !== undefined) {
    confirmSeq = readNonNegativeInt(record, "confirmSeq", path);
  }
  const action = readString(record, "action", path);
  const payload =
    record.payload === undefined
      ? undefined
      : readCanonical(record.payload, `${path}.payload`, false);
  const timeoutLock = readBoolean(record, "timeoutLock", path);
  const defaultChoice = readBoolean(record, "defaultChoice", path);
  return {
    side,
    round,
    phase,
    tick,
    seq,
    ...(confirmSeq !== undefined ? { confirmSeq } : {}),
    action,
    ...(payload !== undefined ? { payload } : {}),
    timeoutLock,
    defaultChoice,
  };
}

function readOrders(
  value: unknown,
  path: string,
): readonly ReplayOrder[] {
  if (!Array.isArray(value)) {
    shapeFail("invalid_shape", path, "must be an array");
  }
  const orders: ReplayOrder[] = [];
  let previousSeq: number | null = null;
  let previousRound: number | null = null;
  const lastConfirmSeq: Record<ReplaySide, number | null> = {
    player: null,
    ai: null,
  };
  for (let index = 0; index < value.length; index += 1) {
    const orderPath = `${path}[${index}]`;
    const order = readOrder(value[index], orderPath);
    if (previousSeq !== null && order.seq <= previousSeq) {
      shapeFail(
        "invalid_shape",
        `${orderPath}.seq`,
        "order seq must be strictly increasing in replay order",
      );
    }
    if (previousRound !== null && order.round < previousRound) {
      shapeFail(
        "invalid_shape",
        `${orderPath}.round`,
        "order round must not decrease in replay order",
      );
    }
    if (order.confirmSeq !== undefined) {
      const last = lastConfirmSeq[order.side];
      if (last !== null && order.confirmSeq <= last) {
        shapeFail(
          "invalid_shape",
          `${orderPath}.confirmSeq`,
          "confirmSeq must strictly increase per side",
        );
      }
      lastConfirmSeq[order.side] = order.confirmSeq;
    }
    previousSeq = order.seq;
    previousRound = order.round;
    orders.push(order);
  }
  return orders;
}

function normalizeReplay(input: unknown): Replay {
  const record = readRecord(input, "$");
  assertKnownKeys(record, ["schemaVersion", "header", "openingSnapshot", "orders"], "$");
  if (record.schemaVersion !== REPLAY_SCHEMA_VERSION) {
    shapeFail(
      "unsupported_schema",
      "$.schemaVersion",
      `replay schemaVersion must be ${REPLAY_SCHEMA_VERSION}`,
    );
  }
  return {
    schemaVersion: REPLAY_SCHEMA_VERSION,
    header: readHeader(record.header, "$.header"),
    openingSnapshot: readOpeningSnapshot(
      record.openingSnapshot,
      "$.openingSnapshot",
    ),
    orders: readOrders(record.orders, "$.orders"),
  };
}

export function validateReplay(input: unknown): ReplayValidationResult {
  try {
    const replay = normalizeReplay(input);
    canonicalSerialize(replay);
    return { ok: true, value: replay };
  } catch (error) {
    if (error instanceof ReplayShapeError) {
      return {
        ok: false,
        code: error.code,
        message: error.message,
        path: error.path,
      };
    }
    if (error instanceof CanonicalSerializationError) {
      return {
        ok: false,
        code: "invalid_value",
        message: error.message,
        path: error.path,
      };
    }
    throw error;
  }
}

export function parseReplayJson(text: string): ReplayValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      code: "invalid_shape",
      message: `replay is not valid JSON: ${
        error instanceof Error ? error.message : String(error)
      }`,
      path: "$",
    };
  }
  return validateReplay(parsed);
}

export function checkReplayCompatibility(
  replay: Replay,
  environment: ReplayEnvironment,
): ReplayCompatibilityResult {
  const header = replay.header;
  if (header.configVersion !== environment.configVersion) {
    return {
      ok: false,
      code: "config_version_mismatch",
      message: `replay requires config_version ${header.configVersion}, available ${environment.configVersion}`,
    };
  }
  if (header.configDigest !== environment.configDigest) {
    return {
      ok: false,
      code: "config_digest_mismatch",
      message: `replay config_digest ${header.configDigest} does not match ${environment.configDigest}`,
    };
  }
  if (header.simVersion !== environment.simVersion) {
    return {
      ok: false,
      code: "sim_version_mismatch",
      message: `replay requires sim_version ${header.simVersion}, available ${environment.simVersion}`,
    };
  }
  if (header.prngVersion !== environment.prngVersion) {
    return {
      ok: false,
      code: "prng_version_mismatch",
      message: `replay requires prng_version ${header.prngVersion}, available ${environment.prngVersion}`,
    };
  }
  return { ok: true };
}

export function serializeReplay(replay: Replay): string {
  return canonicalSerialize(replay);
}

export function digestReplay(replay: Replay): string {
  return canonicalDigest(replay);
}

export interface ReplayTechSelectionSummary {
  readonly side: ReplaySide;
  readonly round: number;
  readonly optionId: string;
  readonly trigger: string;
  readonly usedDefault: boolean;
}

export interface ReplaySummary {
  readonly schemaVersion: typeof REPLAY_SCHEMA_VERSION;
  readonly matchSeed: number;
  readonly configVersion: string;
  readonly configDigest: string;
  readonly simVersion: string;
  readonly prngVersion: string;
  readonly orderCount: number;
  readonly lastOrderRound: number;
  readonly techSelections: readonly ReplayTechSelectionSummary[];
  readonly inputDigest: string;
}

export function listReplayTechSelections(
  replay: Replay,
): readonly ReplayTechSelectionSummary[] {
  const selections: ReplayTechSelectionSummary[] = [];
  for (const order of replay.orders) {
    if (order.action !== "tech_confirm") continue;
    const payload =
      order.payload !== null &&
      typeof order.payload === "object" &&
      !Array.isArray(order.payload)
        ? (order.payload as Readonly<Record<string, CanonicalValue>>)
        : null;
    if (payload === null || typeof payload.optionId !== "string") continue;
    const trigger =
      typeof payload.trigger === "string"
        ? payload.trigger
        : order.timeoutLock
          ? "timeout"
          : "confirm";
    const usedDefault =
      typeof payload.usedDefault === "boolean"
        ? payload.usedDefault
        : order.defaultChoice;
    selections.push(
      Object.freeze({
        side: order.side,
        round: order.round,
        optionId: payload.optionId,
        trigger,
        usedDefault,
      }),
    );
  }
  return Object.freeze(selections);
}

export function buildReplaySummary(replay: Replay): ReplaySummary {
  let lastOrderRound = 0;
  for (const order of replay.orders) {
    if (order.round > lastOrderRound) {
      lastOrderRound = order.round;
    }
  }
  return {
    schemaVersion: REPLAY_SCHEMA_VERSION,
    matchSeed: replay.header.matchSeed,
    configVersion: replay.header.configVersion,
    configDigest: replay.header.configDigest,
    simVersion: replay.header.simVersion,
    prngVersion: replay.header.prngVersion,
    orderCount: replay.orders.length,
    lastOrderRound,
    techSelections: listReplayTechSelections(replay),
    inputDigest: digestReplay(replay),
  };
}

export interface TickDigestFrame {
  readonly tick: number;
  readonly state: unknown;
  readonly events?: readonly unknown[];
  readonly rng?: unknown;
}

export interface TickDigestRecord {
  readonly tick: number;
  readonly digest: string;
}

export interface ReplayDigestTrace {
  readonly schemaVersion: typeof REPLAY_SCHEMA_VERSION;
  readonly tickDigests: readonly TickDigestRecord[];
  readonly finalDigest: string | null;
}

function assertTick(tick: number): void {
  if (
    typeof tick !== "number" ||
    !Number.isSafeInteger(tick) ||
    tick < 0
  ) {
    throw new ReplayError("tick must be a non-negative safe integer");
  }
}

export function digestTick(frame: TickDigestFrame): string {
  assertTick(frame.tick);
  if (frame.state === undefined) {
    throw new ReplayError("tick digest state must be defined");
  }
  return canonicalDigest({
    tick: frame.tick,
    state: frame.state,
    events: frame.events ?? [],
    rng: frame.rng ?? {},
  });
}

export function digestFinal(
  state: unknown,
  events: readonly unknown[] = [],
): string {
  if (state === undefined) {
    throw new ReplayError("final digest state must be defined");
  }
  return canonicalDigest({ state, events });
}

export interface DigestSequenceComparison {
  readonly equal: boolean;
  readonly reason: "none" | "digest" | "tick" | "length";
  readonly firstMismatchIndex: number | null;
  readonly expected: TickDigestRecord | null;
  readonly actual: TickDigestRecord | null;
}

export function compareDigestSequences(
  expected: readonly TickDigestRecord[],
  actual: readonly TickDigestRecord[],
): DigestSequenceComparison {
  const sharedLength = Math.min(expected.length, actual.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const left = expected[index];
    const right = actual[index];
    if (left.tick !== right.tick) {
      return {
        equal: false,
        reason: "tick",
        firstMismatchIndex: index,
        expected: left,
        actual: right,
      };
    }
    if (left.digest !== right.digest) {
      return {
        equal: false,
        reason: "digest",
        firstMismatchIndex: index,
        expected: left,
        actual: right,
      };
    }
  }
  if (expected.length !== actual.length) {
    return {
      equal: false,
      reason: "length",
      firstMismatchIndex: sharedLength,
      expected: expected[sharedLength] ?? null,
      actual: actual[sharedLength] ?? null,
    };
  }
  return {
    equal: true,
    reason: "none",
    firstMismatchIndex: null,
    expected: null,
    actual: null,
  };
}

export class ReplayDigestRecorder {
  private readonly ticks: TickDigestRecord[] = [];
  private finalValue: string | null = null;

  recordTick(frame: TickDigestFrame): string {
    const digest = digestTick(frame);
    const last = this.ticks[this.ticks.length - 1];
    if (last !== undefined && frame.tick <= last.tick) {
      throw new ReplayError(
        "tick digests must be recorded in strictly increasing tick order",
      );
    }
    this.ticks.push(Object.freeze({ tick: frame.tick, digest }));
    return digest;
  }

  recordFinal(state: unknown, events: readonly unknown[] = []): string {
    if (this.finalValue !== null) {
      throw new ReplayError("final digest has already been recorded");
    }
    const digest = digestFinal(state, events);
    this.finalValue = digest;
    return digest;
  }

  get tickDigests(): readonly TickDigestRecord[] {
    return [...this.ticks];
  }

  get finalDigest(): string | null {
    return this.finalValue;
  }

  toTrace(): ReplayDigestTrace {
    return {
      schemaVersion: REPLAY_SCHEMA_VERSION,
      tickDigests: this.tickDigests,
      finalDigest: this.finalValue,
    };
  }
}

export * from "./match.ts";
