import { HEX_STEP_MILLI_PX, type AxialCoord, type Side } from "../hex/index.ts";

export const DEFAULT_TICK_MILLI_SECONDS = 100;
export const DEFAULT_PATH_RECALC_TICKS = 20;
export const MILLI_HEX_PER_HEX = 1000;
export const MAX_MILLI_HEX_PER_TICK = 999;

export type LateralDirection = "left" | "right";

export interface MovementConfig {
  readonly maxUnitsPerHex: number;
  readonly allowPassThrough: boolean;
  readonly allowSwap: boolean;
  readonly reservationMode: "snapshot";
  readonly occupancyRelease: "death_at_tick";
  readonly wallBlocksHex: boolean;
  readonly barrierBlocksHex: boolean;
  readonly gateEntryOnly: boolean;
  readonly formationSlotBlocks: boolean;
  readonly pathMode: "flow_field_with_astar_fallback";
  readonly flowGoal: "enemy_wallfront_open";
  readonly flowRebuildTicks: number;
  readonly stuckTicksThreshold: number;
  readonly maxAstarPerTick: number;
  readonly noBacktrack: boolean;
  readonly lateralAllowNonReducing: boolean;
  readonly lateralParityExpression: "((q+r)%2+2)%2";
  readonly tickMilliSeconds: number;
  readonly hexStepMilliPx: number;
  readonly pathRecalcTicks: number;
}

export class MovementConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MovementConfigError";
  }
}

type TableRows = Readonly<Record<string, readonly Record<string, unknown>[]>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readParamMap(
  tables: TableRows,
  tableName: string,
): Map<string, unknown> {
  const rows = tables[tableName];
  if (!Array.isArray(rows)) {
    throw new MovementConfigError(`missing table: ${tableName}`);
  }
  const map = new Map<string, unknown>();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (!isRecord(row)) {
      throw new MovementConfigError(
        `${tableName} row ${index + 1} must be an object`,
      );
    }
    const key = row.key;
    if (typeof key !== "string" || key.length === 0) {
      throw new MovementConfigError(`${tableName} row has invalid key`);
    }
    if (map.has(key)) {
      throw new MovementConfigError(`duplicate ${tableName} key: ${key}`);
    }
    map.set(key, row.value);
  }
  return map;
}

function expectExact<T>(
  map: Map<string, unknown>,
  tableName: string,
  key: string,
  expected: T,
): T {
  const value = map.get(key);
  if (value !== expected) {
    throw new MovementConfigError(
      `${tableName}.${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`,
    );
  }
  return expected;
}

function expectPositiveInt(
  map: Map<string, unknown>,
  tableName: string,
  key: string,
  max: number,
): number {
  const value = map.get(key);
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new MovementConfigError(
      `${tableName}.${key} must be an integer in [1, ${max}]`,
    );
  }
  return value;
}

export interface MovementConfigOptions {
  readonly tickMilliSeconds?: number;
  readonly pathRecalcTicks?: number;
}

export function createMovementConfig(
  tables: TableRows,
  options: MovementConfigOptions = {},
): MovementConfig {
  const occupancy = readParamMap(tables, "occupancy");
  const pathfinding = readParamMap(tables, "pathfinding");

  const maxUnitsPerHex = expectExact(occupancy, "occupancy", "hex_max_units_per_hex", 1);
  const allowPassThrough = expectExact(occupancy, "occupancy", "hex_allow_pass_through", false);
  const allowSwap = expectExact(occupancy, "occupancy", "hex_allow_swap", false);
  const reservationMode = expectExact(occupancy, "occupancy", "hex_reservation", "snapshot");
  const occupancyRelease = expectExact(
    occupancy,
    "occupancy",
    "occupancy_release",
    "death_at_tick",
  );
  const wallBlocksHex = expectExact(occupancy, "occupancy", "wall_blocks_hex", true);
  const barrierBlocksHex = expectExact(occupancy, "occupancy", "barrier_blocks_hex", true);
  const gateEntryOnly = expectExact(occupancy, "occupancy", "gate_entry_only", true);
  const formationSlotBlocks = expectExact(
    occupancy,
    "occupancy",
    "formation_slot_blocks",
    false,
  );

  const pathMode = expectExact(
    pathfinding,
    "pathfinding",
    "path_mode",
    "flow_field_with_astar_fallback",
  );
  const flowGoal = expectExact(
    pathfinding,
    "pathfinding",
    "flow_goal",
    "enemy_wallfront_open",
  );
  const flowRebuildTicks = expectPositiveInt(
    pathfinding,
    "pathfinding",
    "flow_rebuild_ticks",
    1000,
  );
  const stuckTicksThreshold = expectPositiveInt(
    pathfinding,
    "pathfinding",
    "stuck_ticks_threshold",
    100,
  );
  const maxAstarPerTick = expectPositiveInt(
    pathfinding,
    "pathfinding",
    "max_astar_per_tick",
    1000,
  );
  const noBacktrack = expectExact(pathfinding, "pathfinding", "no_backtrack", true);
  const lateralParityExpression = expectExact(
    pathfinding,
    "pathfinding",
    "lateral_parity",
    "((q+r)%2+2)%2",
  );
  const lateralAllow = pathfinding.get("lateral_allow_non_reducing");
  if (typeof lateralAllow !== "boolean") {
    throw new MovementConfigError(
      "pathfinding.lateral_allow_non_reducing must be a boolean",
    );
  }

  const tickMilliSeconds =
    options.tickMilliSeconds ?? DEFAULT_TICK_MILLI_SECONDS;
  if (
    !Number.isSafeInteger(tickMilliSeconds) ||
    tickMilliSeconds < 1 ||
    tickMilliSeconds > 10000
  ) {
    throw new MovementConfigError(
      "tickMilliSeconds must be an integer in [1, 10000]",
    );
  }
  const pathRecalcTicks = options.pathRecalcTicks ?? DEFAULT_PATH_RECALC_TICKS;
  if (
    !Number.isSafeInteger(pathRecalcTicks) ||
    pathRecalcTicks < 1 ||
    pathRecalcTicks > 1000
  ) {
    throw new MovementConfigError(
      "pathRecalcTicks must be an integer in [1, 1000]",
    );
  }

  let hexStepMilliPx = HEX_STEP_MILLI_PX;
  if (tables.hex_grid !== undefined) {
    const hexGrid = readParamMap(tables, "hex_grid");
    const configured = hexGrid.get("hex_step_px");
    if (configured !== undefined) {
      if (
        typeof configured !== "number" ||
        !Number.isSafeInteger(configured) ||
        configured < 1
      ) {
        throw new MovementConfigError(
          "hex_grid.hex_step_px must be a positive integer",
        );
      }
      hexStepMilliPx = configured;
    }
  }

  return Object.freeze({
    maxUnitsPerHex,
    allowPassThrough,
    allowSwap,
    reservationMode,
    occupancyRelease,
    wallBlocksHex,
    barrierBlocksHex,
    gateEntryOnly,
    formationSlotBlocks,
    pathMode,
    flowGoal,
    flowRebuildTicks,
    stuckTicksThreshold,
    maxAstarPerTick,
    noBacktrack,
    lateralAllowNonReducing: lateralAllow,
    lateralParityExpression,
    tickMilliSeconds,
    hexStepMilliPx,
    pathRecalcTicks,
  });
}

/**
 * Fixed-point movement budget per tick:
 * floor(move_speed * tick_seconds * 1_000_000 / hex_step_px), with the
 * optional speed modifier applied before flooring, capped below one full hex.
 */
export function milliHexPerTick(
  moveSpeedPxPerS: number,
  config: MovementConfig,
  modifierPct = 100,
): number {
  if (
    typeof moveSpeedPxPerS !== "number" ||
    !Number.isFinite(moveSpeedPxPerS) ||
    moveSpeedPxPerS < 0
  ) {
    throw new MovementConfigError("moveSpeedPxPerS must be a non-negative number");
  }
  if (
    typeof modifierPct !== "number" ||
    !Number.isFinite(modifierPct) ||
    modifierPct <= 0
  ) {
    throw new MovementConfigError("modifierPct must be a positive number");
  }
  const raw = Math.floor(
    (moveSpeedPxPerS * modifierPct * config.tickMilliSeconds * 10) /
      config.hexStepMilliPx,
  );
  if (!Number.isFinite(raw) || raw < 0) {
    throw new MovementConfigError("milli-hex conversion produced an invalid value");
  }
  return Math.min(MAX_MILLI_HEX_PER_TICK, raw);
}

export function cellKey(coord: AxialCoord): string {
  return `${coord.q},${coord.r}`;
}

export function sameCell(left: AxialCoord, right: AxialCoord): boolean {
  return left.q === right.q && left.r === right.r;
}

export function cloneAxial(coord: AxialCoord): AxialCoord {
  return { q: coord.q, r: coord.r };
}

/** Deterministic coordinate tie-break: (row, q) ascending. */
export function compareCell(left: AxialCoord, right: AxialCoord): number {
  if (left.r !== right.r) return left.r - right.r;
  if (left.q !== right.q) return left.q - right.q;
  return 0;
}

/** Six-hex two-colouring: ((q + r) % 2 + 2) % 2, never row parity. */
export function lateralParity(coord: AxialCoord): 0 | 1 {
  return (((coord.q + coord.r) % 2 + 2) % 2) as 0 | 1;
}

export function parityPreference(
  coord: AxialCoord,
): readonly ["right", "left"] | readonly ["left", "right"] {
  return lateralParity(coord) === 0
    ? (["right", "left"] as const)
    : (["left", "right"] as const);
}

export interface ForwardCandidateSet {
  readonly right: AxialCoord;
  readonly left: AxialCoord;
}

/**
 * Forward candidates (axial neighbours) for the two side orientations.
 * ally: (q, r-1) left-forward and (q+1, r-1) right-forward.
 * enemy: (q-1, r+1) left-forward and (q, r+1) right-forward.
 */
export function forwardCandidates(
  coord: AxialCoord,
  side: Side,
): ForwardCandidateSet {
  if (side === "ally") {
    return {
      right: { q: coord.q + 1, r: coord.r - 1 },
      left: { q: coord.q, r: coord.r - 1 },
    };
  }
  return {
    right: { q: coord.q, r: coord.r + 1 },
    left: { q: coord.q - 1, r: coord.r + 1 },
  };
}

export function forwardCandidateList(
  coord: AxialCoord,
  side: Side,
): readonly AxialCoord[] {
  const candidates = forwardCandidates(coord, side);
  return [candidates.right, candidates.left];
}

export interface LateralCandidateSet {
  readonly right: AxialCoord;
  readonly left: AxialCoord;
}

export function lateralCandidates(coord: AxialCoord): LateralCandidateSet {
  return {
    right: { q: coord.q + 1, r: coord.r },
    left: { q: coord.q - 1, r: coord.r },
  };
}

export function lateralDirection(
  from: AxialCoord,
  to: AxialCoord,
): LateralDirection | null {
  if (to.r !== from.r) return null;
  if (to.q - from.q === 1) return "right";
  if (to.q - from.q === -1) return "left";
  return null;
}

export function isBacktrack(
  from: AxialCoord,
  to: AxialCoord,
  side: Side,
): boolean {
  return side === "ally" ? to.r > from.r : to.r < from.r;
}
