import {
  createMovementConfig,
  type MovementConfig,
} from "../movement/index.ts";
import {
  createFormationConfig,
  type FormationConfig,
} from "../formation/index.ts";

export const COMBAT_TICK_MS = 100 as const;
export const COMBAT_FIXED_SCALE = 1000 as const;

export class CombatConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CombatConfigError";
  }
}

export class CombatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CombatError";
  }
}

export type CombatSide = "ally" | "enemy";
export type CombatRangeType = "melee" | "ranged";

export interface CombatUnitDef {
  readonly id: string;
  readonly kind: "unit" | "general";
  readonly name: string;
  readonly role: string;
  readonly rangeType: CombatRangeType;
  readonly rangeValue: number;
  readonly hp: number;
  readonly attack: number;
  readonly defense: number;
  readonly attackIntervalMs: number;
  readonly moveSpeed: number;
  readonly foodSlot: number;
  readonly formationId: string | null;
  readonly enabled: boolean;
}

export interface CombatConfig {
  readonly tickMs: number;
  readonly fixedScale: number;
  readonly roundsTotal: number;
  readonly battleMaxSeconds: number;
  readonly maxTicks: number;
  readonly wallHpStart: number;
  readonly wallDamageCoefFixed: number;
  readonly wallAttackRange: number;
  readonly formationJoinRadius: number;
  readonly formationConfig: FormationConfig;
  readonly targetPriority: "nearest_front_low_hp";
  readonly winRule: "wall_first_then_ratio";
  readonly doubleWallResult: "draw";
  readonly finalTiebreak: "none";
  readonly ratioCompare: "cross_multiply";
  readonly terrainCoefficient: 1;
  readonly barricadeEnabled: false;
  readonly farmerTargetable: false;
  readonly movementConfig: MovementConfig;
  readonly units: readonly CombatUnitDef[];
  readonly generals: readonly CombatUnitDef[];
  unit(id: string): CombatUnitDef | null;
  general(id: string): CombatUnitDef | null;
  combatant(kind: "unit" | "general", refId: string): CombatUnitDef | null;
}

type TableRows = Readonly<Record<string, readonly Record<string, unknown>[]>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRows(
  tables: TableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new CombatConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new CombatConfigError(`${name} row ${index + 1} must be an object`);
    }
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
      throw new CombatConfigError(`${tableName} row has invalid key`);
    }
    if (result.has(key)) {
      throw new CombatConfigError(`duplicate ${tableName} key: ${key}`);
    }
    result.set(key, row.value);
  }
  return result;
}

function expectString(
  row: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const value = row[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new CombatConfigError(`${context}.${field} must be a non-empty string`);
  }
  return value;
}

function expectNullableString(
  row: Record<string, unknown>,
  field: string,
  context: string,
): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || value.length === 0) {
    throw new CombatConfigError(`${context}.${field} must be null or a string`);
  }
  return value;
}

function expectInt(
  row: Record<string, unknown>,
  field: string,
  context: string,
): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new CombatConfigError(`${context}.${field} must be an integer`);
  }
  return value;
}

function expectPositiveInt(
  row: Record<string, unknown>,
  field: string,
  context: string,
): number {
  const value = expectInt(row, field, context);
  if (value <= 0) {
    throw new CombatConfigError(`${context}.${field} must be > 0`);
  }
  return value;
}

function expectBoolean(
  row: Record<string, unknown>,
  field: string,
  context: string,
): boolean {
  const value = row[field];
  if (typeof value !== "boolean") {
    throw new CombatConfigError(`${context}.${field} must be a boolean`);
  }
  return value;
}

function expectParam(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
): unknown {
  if (!params.has(key)) {
    throw new CombatConfigError(`missing ${tableName} param: ${key}`);
  }
  return params.get(key);
}

function expectParamNumber(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
): number {
  const value = expectParam(params, tableName, key);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CombatConfigError(`${tableName}.${key} must be a number`);
  }
  return value;
}

function expectParamInt(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
): number {
  const value = expectParamNumber(params, tableName, key);
  if (!Number.isSafeInteger(value)) {
    throw new CombatConfigError(`${tableName}.${key} must be an integer`);
  }
  return value;
}

function expectParamString(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
): string {
  const value = expectParam(params, tableName, key);
  if (typeof value !== "string" || value.length === 0) {
    throw new CombatConfigError(`${tableName}.${key} must be a string`);
  }
  return value;
}

function expectExactParam<T>(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
  expected: T,
): T {
  const value = expectParam(params, tableName, key);
  if (value !== expected) {
    throw new CombatConfigError(
      `${tableName}.${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`,
    );
  }
  return expected;
}

function expectParamBoolean(
  params: Map<string, unknown>,
  tableName: string,
  key: string,
  expected?: boolean,
): boolean {
  const value = expectParam(params, tableName, key);
  if (typeof value !== "boolean") {
    throw new CombatConfigError(`${tableName}.${key} must be a boolean`);
  }
  if (expected !== undefined && value !== expected) {
    throw new CombatConfigError(`${tableName}.${key} must be ${String(expected)}`);
  }
  return value;
}

function parseUnitRow(row: Record<string, unknown>, context: string): CombatUnitDef {
  const id = expectString(row, "id", context);
  const name = expectString(row, "name", context);
  const rangeType = expectString(row, "range_type", context);
  if (rangeType !== "melee" && rangeType !== "ranged") {
    throw new CombatConfigError(`${context}.range_type must be melee or ranged`);
  }
  const rangeValue = expectPositiveInt(row, "range_value", context);
  if (rangeType === "melee" && rangeValue !== 1) {
    throw new CombatConfigError(`${context}.range_value must be 1 for melee`);
  }
  const hp = expectPositiveInt(row, "hp", context);
  const attack = expectPositiveInt(row, "attack", context);
  const defense = expectInt(row, "defense", context);
  if (defense < 0) {
    throw new CombatConfigError(`${context}.defense must be >= 0`);
  }
  const attackIntervalMs = expectPositiveInt(row, "attack_interval", context);
  const moveSpeed = expectPositiveInt(row, "move_speed", context);
  const foodSlot = expectPositiveInt(row, "food_slot", context);
  const enabled = expectBoolean(row, "enabled", context);
  const role = typeof row.role === "string" ? row.role : "general";
  return Object.freeze({
    id,
    kind: "unit",
    name,
    role,
    rangeType,
    rangeValue,
    hp,
    attack,
    defense,
    attackIntervalMs,
    moveSpeed,
    foodSlot,
    formationId: null,
    enabled,
  });
}

function parseGeneralRow(
  row: Record<string, unknown>,
  context: string,
): CombatUnitDef {
  const id = expectString(row, "id", context);
  const name = expectString(row, "name", context);
  const rangeType = expectString(row, "range_type", context);
  if (rangeType !== "melee" && rangeType !== "ranged") {
    throw new CombatConfigError(`${context}.range_type must be melee or ranged`);
  }
  const rangeValue = expectPositiveInt(row, "range_value", context);
  if (rangeType === "melee" && rangeValue !== 1) {
    throw new CombatConfigError(`${context}.range_value must be 1 for melee`);
  }
  const hp = expectPositiveInt(row, "hp", context);
  const attack = expectPositiveInt(row, "attack", context);
  const defense = expectInt(row, "defense", context);
  if (defense < 0) {
    throw new CombatConfigError(`${context}.defense must be >= 0`);
  }
  const attackIntervalMs = expectPositiveInt(row, "attack_interval", context);
  const moveSpeed = expectPositiveInt(row, "move_speed", context);
  const foodSlot = expectPositiveInt(row, "food_slot", context);
  const enabled = expectBoolean(row, "enabled", context);
  const formationId = expectNullableString(row, "formation_id", context);
  return Object.freeze({
    id,
    kind: "general",
    name,
    role: "general",
    rangeType,
    rangeValue,
    hp,
    attack,
    defense,
    attackIntervalMs,
    moveSpeed,
    foodSlot,
    formationId,
    enabled,
  });
}

function readRatioFixed(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CombatConfigError(`${label} must be a number`);
  }
  if (Number.isSafeInteger(value) && value > 1) return value;
  return Math.round(value * COMBAT_FIXED_SCALE);
}

export function createCombatConfig(tables: TableRows): CombatConfig {
  const unitRows = requireRows(tables, "units");
  const generalRows = requireRows(tables, "generals");
  const modeParams = paramMap(requireRows(tables, "mode_params"), "mode_params");
  const economyParams = paramMap(
    requireRows(tables, "economy_params"),
    "economy_params",
  );
  const mapParams = tables.map === undefined ? null : paramMap(requireRows(tables, "map"), "map");

  const roundsTotal = expectParamInt(modeParams, "mode_params", "rounds_total");
  if (roundsTotal < 1) {
    throw new CombatConfigError("mode_params.rounds_total must be >= 1");
  }
  const battleMaxSeconds = expectParamNumber(
    modeParams,
    "mode_params",
    "battle_max_seconds",
  );
  if (!Number.isSafeInteger(battleMaxSeconds) || battleMaxSeconds < 1) {
    throw new CombatConfigError("mode_params.battle_max_seconds must be a positive integer");
  }
  const tickRaw = expectParamNumber(modeParams, "mode_params", "tick_seconds");
  const tickMs = tickRaw < 1 ? Math.round(tickRaw * 1000) : Math.round(tickRaw);
  if (tickMs !== COMBAT_TICK_MS) {
    throw new CombatConfigError(
      `mode_params.tick_seconds must be 0.1s (${COMBAT_TICK_MS}ms), got ${tickRaw}`,
    );
  }
  const fixedScale = expectParamInt(modeParams, "mode_params", "fixed_point_scale");
  if (fixedScale !== COMBAT_FIXED_SCALE) {
    throw new CombatConfigError("mode_params.fixed_point_scale must be 1000");
  }
  const maxTicks = Math.floor((battleMaxSeconds * 1000) / tickMs);
  if (maxTicks !== 130) {
    throw new CombatConfigError(
      `battle_max_seconds 13 at 0.1s tick must yield 130 ticks, got ${maxTicks}`,
    );
  }
  const wallDamageCoefFixed = readRatioFixed(
    expectParam(modeParams, "mode_params", "wall_damage_coef"),
    "mode_params.wall_damage_coef",
  );
  if (wallDamageCoefFixed !== 500) {
    throw new CombatConfigError(
      `mode_params.wall_damage_coef must be 0.5 (fixed 500), got ${wallDamageCoefFixed}`,
    );
  }
  const wallAttackRange = expectParamInt(modeParams, "mode_params", "wall_attack_range");
  if (wallAttackRange !== 1) {
    throw new CombatConfigError("mode_params.wall_attack_range must be 1");
  }
  const formationJoinRadius = expectParamInt(
    modeParams,
    "mode_params",
    "formation_join_radius",
  );
  if (formationJoinRadius !== 3) {
    throw new CombatConfigError("mode_params.formation_join_radius must be 3");
  }
  const targetPriority = expectExactParam(
    modeParams,
    "mode_params",
    "target_priority",
    "nearest_front_low_hp",
  );
  const winRule = expectExactParam(
    modeParams,
    "mode_params",
    "win_rule",
    "wall_first_then_ratio",
  );
  const doubleWallResult = expectExactParam(
    modeParams,
    "mode_params",
    "double_wall_result",
    "draw",
  );
  const finalTiebreak = expectExactParam(
    modeParams,
    "mode_params",
    "final_tiebreak",
    "none",
  );
  const ratioCompare = expectExactParam(
    modeParams,
    "mode_params",
    "ratio_compare",
    "cross_multiply",
  );
  const noOvertime = expectParamBoolean(modeParams, "mode_params", "no_overtime", true);
  const farmerTargetable = expectParamBoolean(
    modeParams,
    "mode_params",
    "farmer_targetable",
    false,
  );
  const unitIdUnique = expectParamBoolean(
    modeParams,
    "mode_params",
    "unit_id_globally_unique",
    true,
  );
  const cutoffRule = expectExactParam(
    modeParams,
    "mode_params",
    "battle_cutoff_rule",
    "snapshot_then_end",
  );
  void noOvertime;
  void unitIdUnique;
  void cutoffRule;

  const wallHpStart = expectParamInt(economyParams, "economy_params", "wall_hp_start");
  if (wallHpStart <= 0) {
    throw new CombatConfigError("economy_params.wall_hp_start must be > 0");
  }

  const terrainCoefficientRaw = mapParams?.get("terrain_coefficient");
  const terrainCoefficient =
    terrainCoefficientRaw === undefined ? 1 : terrainCoefficientRaw;
  if (terrainCoefficient !== 1) {
    throw new CombatConfigError("map.terrain_coefficient must be 1 in first release");
  }
  if (mapParams !== null && mapParams.has("terrain_effects_enabled")) {
    const enabled = mapParams.get("terrain_effects_enabled");
    if (enabled !== false) {
      throw new CombatConfigError("map.terrain_effects_enabled must be false");
    }
  }
  const barricadeEnabled =
    mapParams !== null && mapParams.has("barricade_enabled")
      ? mapParams.get("barricade_enabled")
      : false;
  if (barricadeEnabled !== false) {
    throw new CombatConfigError("map.barricade_enabled must be false in first release");
  }

  const unitIds = new Set<string>();
  const units: CombatUnitDef[] = [];
  for (let index = 0; index < unitRows.length; index += 1) {
    const context = `units[${index + 1}]`;
    const def = parseUnitRow(unitRows[index], context);
    if (unitIds.has(def.id)) {
      throw new CombatConfigError(`duplicate unit id: ${def.id}`);
    }
    unitIds.add(def.id);
    units.push(def);
  }
  const generalIds = new Set<string>();
  const generals: CombatUnitDef[] = [];
  for (let index = 0; index < generalRows.length; index += 1) {
    const context = `generals[${index + 1}]`;
    const def = parseGeneralRow(generalRows[index], context);
    if (generalIds.has(def.id) || unitIds.has(def.id)) {
      throw new CombatConfigError(`duplicate general/unit id: ${def.id}`);
    }
    generalIds.add(def.id);
    generals.push(def);
  }
  if (units.length === 0 || generals.length === 0) {
    throw new CombatConfigError("units and generals tables must both be non-empty");
  }

  const unitById = new Map(units.map((def) => [def.id, def]));
  const generalById = new Map(generals.map((def) => [def.id, def]));
  const movementConfig = createMovementConfig(tables);
  const formationConfig = createFormationConfig(tables);

  return Object.freeze({
    tickMs,
    fixedScale,
    roundsTotal,
    battleMaxSeconds,
    maxTicks,
    wallHpStart,
    wallDamageCoefFixed,
    wallAttackRange,
    formationJoinRadius,
    formationConfig,
    targetPriority,
    winRule,
    doubleWallResult,
    finalTiebreak,
    ratioCompare,
    terrainCoefficient: 1 as const,
    barricadeEnabled: false as const,
    farmerTargetable: false as const,
    movementConfig,
    units: Object.freeze(units),
    generals: Object.freeze(generals),
    unit(id: string): CombatUnitDef | null {
      return unitById.get(id) ?? null;
    },
    general(id: string): CombatUnitDef | null {
      return generalById.get(id) ?? null;
    },
    combatant(kind: "unit" | "general", refId: string): CombatUnitDef | null {
      return kind === "unit" ? unitById.get(refId) ?? null : generalById.get(refId) ?? null;
    },
  });
}
