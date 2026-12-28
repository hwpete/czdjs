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
  readonly tags: readonly string[];
  readonly wallDamagePct: number;
  readonly traitId: string | null;
  readonly faction: string | null;
  readonly skillId: string | null;
}

export interface CombatTraitDef {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly tag: string | null;
  readonly paramA: number;
  readonly paramB: number;
}

export interface CombatEquipmentDef {
  readonly id: string;
  readonly name: string;
  readonly slot: "weapon" | "armor";
  readonly effectType: string;
  readonly effectValue: number;
  readonly effectTag: string | null;
  readonly effectParam: number;
  readonly allowedGeneralId: string;
}

export interface CombatGeneralSkillDef {
  readonly generalId: string;
  readonly skillId: string;
  readonly name: string;
  readonly effectType: string;
  readonly effectValue: number;
  readonly effectTag: string | null;
  readonly effectParam: number;
}

export interface CombatProgressionStep {
  readonly star: number;
  readonly hpPct: number;
  readonly attackPct: number;
  readonly upgradeTokens: number;
}

export interface CombatModifierCaps {
  readonly totalReduceCapFixed: number;
  readonly killNextAttackStacks: boolean;
  readonly lastStandMaxHp: boolean;
}

export interface CombatFormationBehaviorConfig {
  readonly engageFormEnabled: boolean;
  readonly softFollowEnabled: boolean;
  readonly wallRelaxEnabled: boolean;
  readonly anchorSearchRadius: number;
  readonly leashRadius: number;
  readonly guardRadius: number;
  readonly breakRadius: number;
  readonly breakTicks: number;
  readonly placeTimeoutTicks: number;
  readonly retryCooldownTicks: number;
  readonly rebuildCooldownTicks: number;
  readonly stallTicks: number;
  readonly memberStuckTicks: number;
  readonly frontInterceptEnabled: boolean;
  readonly marchAttackAllowed: boolean;
  readonly largePartialEnabled: boolean;
  readonly backYieldEnabled: boolean;
  readonly backlineMeleeEvadeEnabled: boolean;
  readonly backlineMeleeEvadeRadius: number;
  readonly backlineEvadeMaxStepsPerTick: number;
  readonly yieldMaxStepsPerTick: number;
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
  readonly formationBehavior: CombatFormationBehaviorConfig;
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
  readonly traits: ReadonlyMap<string, CombatTraitDef>;
  readonly equipment: ReadonlyMap<string, CombatEquipmentDef>;
  readonly generalSkills: ReadonlyMap<string, CombatGeneralSkillDef>;
  readonly unitProgression: readonly CombatProgressionStep[];
  readonly generalProgression: readonly CombatProgressionStep[];
  readonly modifierCaps: CombatModifierCaps;
  unit(id: string): CombatUnitDef | null;
  general(id: string): CombatUnitDef | null;
  combatant(kind: "unit" | "general", refId: string): CombatUnitDef | null;
  trait(id: string | null): CombatTraitDef | null;
  equipmentById(id: string): CombatEquipmentDef | null;
  generalSkill(generalId: string): CombatGeneralSkillDef | null;
  progressionStep(kind: "unit" | "general", star: number): CombatProgressionStep | null;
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
  const tags = Array.isArray(row.tags) ? row.tags.map(String) : [];
  const wallDamagePct = typeof row.wall_damage_pct === "number" ? row.wall_damage_pct : 100;
  const traitId = typeof row.trait_id === "string" ? row.trait_id : null;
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
    tags: Object.freeze(tags),
    wallDamagePct,
    traitId,
    faction: null,
    skillId: null,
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
  const faction = typeof row.faction === "string" ? row.faction : null;
  const skillId = typeof row.skill_id === "string" ? row.skill_id : null;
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
    tags: Object.freeze([]),
    wallDamagePct: 100,
    traitId: null,
    faction,
    skillId,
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
  const expectBehaviorInt = (key: string, min: number, max: number): number => {
    const value = expectParamInt(modeParams, "mode_params", key);
    if (value < min || value > max) {
      throw new CombatConfigError(
        `mode_params.${key} must be in [${min}, ${max}], got ${value}`,
      );
    }
    return value;
  };
  const expectBehaviorBool = (key: string): boolean =>
    expectParamBoolean(modeParams, "mode_params", key);
  const formationBehavior: CombatFormationBehaviorConfig = Object.freeze({
    engageFormEnabled: expectBehaviorBool("formation_engage_form_enabled"),
    softFollowEnabled: expectBehaviorBool("formation_soft_follow_enabled"),
    wallRelaxEnabled: expectBehaviorBool("formation_wall_relax_enabled"),
    anchorSearchRadius: expectBehaviorInt("formation_anchor_search_radius", 0, 10),
    leashRadius: expectBehaviorInt("formation_leash_radius", 1, 20),
    guardRadius: expectBehaviorInt("formation_guard_radius", 0, 20),
    breakRadius: expectBehaviorInt("formation_break_radius", 1, 20),
    breakTicks: expectBehaviorInt("formation_break_ticks", 0, 999),
    placeTimeoutTicks: expectBehaviorInt("formation_place_timeout_ticks", 0, 999),
    retryCooldownTicks: expectBehaviorInt("formation_retry_cooldown_ticks", 0, 999),
    rebuildCooldownTicks: expectBehaviorInt("formation_rebuild_cooldown_ticks", 0, 999),
    stallTicks: expectBehaviorInt("formation_stall_ticks", 0, 999),
    memberStuckTicks: expectBehaviorInt("formation_member_stuck_ticks", 0, 999),
    frontInterceptEnabled: expectBehaviorBool("formation_front_intercept_enabled"),
    marchAttackAllowed: expectBehaviorBool("formation_march_attack_allowed"),
    largePartialEnabled: expectBehaviorBool("formation_large_partial_enabled"),
    backYieldEnabled: expectBehaviorBool("formation_back_yield_enabled"),
    backlineMeleeEvadeEnabled: expectBehaviorBool("backline_melee_evade_enabled"),
    backlineMeleeEvadeRadius: expectBehaviorInt(
      "backline_melee_evade_radius",
      0,
      20,
    ),
    backlineEvadeMaxStepsPerTick: expectBehaviorInt(
      "backline_evade_max_steps_per_tick",
      0,
      5,
    ),
    yieldMaxStepsPerTick: expectBehaviorInt(
      "formation_yield_max_steps_per_tick",
      0,
      5,
    ),
  });
  if (formationBehavior.breakRadius < formationBehavior.leashRadius) {
    throw new CombatConfigError(
      "mode_params.formation_break_radius must be >= formation_leash_radius",
    );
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

  const traits = new Map<string, CombatTraitDef>();
  if (Array.isArray(tables.unit_traits)) {
    for (const row of tables.unit_traits) {
      if (!isRecord(row)) continue;
      const id = expectString(row, "id", "unit_traits");
      traits.set(
        id,
        Object.freeze({
          id,
          name: expectString(row, "name", `unit_traits[${id}]`),
          kind: expectString(row, "kind", `unit_traits[${id}]`),
          tag: expectNullableString(row, "tag", `unit_traits[${id}]`),
          paramA: expectInt(row, "param_a", `unit_traits[${id}]`),
          paramB: expectInt(row, "param_b", `unit_traits[${id}]`),
        }),
      );
    }
  }

  const equipment = new Map<string, CombatEquipmentDef>();
  if (Array.isArray(tables.equipment)) {
    for (const row of tables.equipment) {
      if (!isRecord(row)) continue;
      const id = expectString(row, "id", "equipment");
      const slotValue = expectString(row, "slot", `equipment[${id}]`);
      if (slotValue !== "weapon" && slotValue !== "armor") continue;
      equipment.set(
        id,
        Object.freeze({
          id,
          name: expectString(row, "name", `equipment[${id}]`),
          slot: slotValue,
          effectType: expectString(row, "effect_type", `equipment[${id}]`),
          effectValue: expectInt(row, "effect_value", `equipment[${id}]`),
          effectTag: expectNullableString(row, "effect_tag", `equipment[${id}]`),
          effectParam: expectInt(row, "effect_param", `equipment[${id}]`),
          allowedGeneralId: expectString(row, "allowed_general_id", `equipment[${id}]`),
        }),
      );
    }
  }

  const generalSkills = new Map<string, CombatGeneralSkillDef>();
  if (Array.isArray(tables.general_skills)) {
    for (const row of tables.general_skills) {
      if (!isRecord(row)) continue;
      const generalId = expectString(row, "general_id", "general_skills");
      generalSkills.set(
        generalId,
        Object.freeze({
          generalId,
          skillId: expectString(row, "skill_id", `general_skills[${generalId}]`),
          name: expectString(row, "name", `general_skills[${generalId}]`),
          effectType: expectString(row, "effect_type", `general_skills[${generalId}]`),
          effectValue: expectInt(row, "effect_value", `general_skills[${generalId}]`),
          effectTag: expectNullableString(row, "effect_tag", `general_skills[${generalId}]`),
          effectParam: expectInt(row, "effect_param", `general_skills[${generalId}]`),
        }),
      );
    }
  }

  const readProgression = (name: string): readonly CombatProgressionStep[] => {
    if (!Array.isArray(tables[name])) return Object.freeze([]);
    const steps: CombatProgressionStep[] = [];
    for (const row of tables[name]) {
      if (!isRecord(row)) continue;
      steps.push(
        Object.freeze({
          star: expectInt(row, "star", name),
          hpPct: expectInt(row, "hp_pct", name),
          attackPct: expectInt(row, "attack_pct", name),
          upgradeTokens: expectInt(row, "upgrade_tokens", name),
        }),
      );
    }
    steps.sort((left, right) => left.star - right.star);
    return Object.freeze(steps);
  };
  const unitProgression = readProgression("unit_progression");
  const generalProgression = readProgression("general_progression");

  let totalReduceCapFixed = 800;
  let killNextAttackStacks = false;
  let lastStandMaxHp = true;
  if (Array.isArray(tables.battle_modifiers)) {
    for (const row of tables.battle_modifiers) {
      if (!isRecord(row)) continue;
      const effectType = row.effect_type;
      if (effectType === "unit_damage_step3_defender") {
        const capText = String(row["上限/钳制"] ?? "");
        const match = /(\d+)%/.exec(capText);
        if (match) totalReduceCapFixed = Number(match[1]) * 10;
      }
      if (effectType === "on_kill_next_attack_pct") {
        const note = String(row["备注"] ?? "");
        if (note.includes("不叠层")) killNextAttackStacks = false;
      }
      if (effectType === "last_stand_once") {
        const cap = String(row["上限/钳制"] ?? "");
        if (cap.includes("最高")) lastStandMaxHp = true;
      }
    }
  }
  const modifierCaps: CombatModifierCaps = Object.freeze({
    totalReduceCapFixed,
    killNextAttackStacks,
    lastStandMaxHp,
  });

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
    formationBehavior,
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
    traits,
    equipment,
    generalSkills,
    unitProgression,
    generalProgression,
    modifierCaps,
    unit(id: string): CombatUnitDef | null {
      return unitById.get(id) ?? null;
    },
    general(id: string): CombatUnitDef | null {
      return generalById.get(id) ?? null;
    },
    combatant(kind: "unit" | "general", refId: string): CombatUnitDef | null {
      return kind === "unit" ? unitById.get(refId) ?? null : generalById.get(refId) ?? null;
    },
    trait(id: string | null): CombatTraitDef | null {
      return id === null ? null : traits.get(id) ?? null;
    },
    equipmentById(id: string): CombatEquipmentDef | null {
      return equipment.get(id) ?? null;
    },
    generalSkill(generalId: string): CombatGeneralSkillDef | null {
      return generalSkills.get(generalId) ?? null;
    },
    progressionStep(kind: "unit" | "general", star: number): CombatProgressionStep | null {
      const list = kind === "unit" ? unitProgression : generalProgression;
      return list.find((step) => step.star === star) ?? null;
    },
  });
}
