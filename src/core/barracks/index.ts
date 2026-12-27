import {
  sampleWeighted,
  type WeightedEntry,
  type Xorshift32Stream,
} from "../rng/index.ts";
import { zhexiaMap } from "../map/index.ts";

export type BarracksSide = "ally" | "enemy";

export type CharType = "unit" | "name" | "farm";

export type GamePhase =
  | "match_init"
  | "prep"
  | "lock_wait"
  | "reveal"
  | "battle"
  | "round_check"
  | "settle"
  | "abort";

export interface CharacterDef {
  readonly id: string;
  readonly glyph: string;
  readonly charType: CharType;
  readonly unitId: string | null;
  readonly generalId: string | null;
  readonly charSlot: number | null;
  readonly costGold: number;
  readonly drawWeight: number;
  readonly isGuaranteed: boolean;
  readonly enabled: boolean;
}

export interface UnitDef {
  readonly id: string;
  readonly name: string;
  readonly foodSlot: number;
  readonly costGold: number;
  readonly enabled: boolean;
}

export interface GeneralDef {
  readonly id: string;
  readonly name: string;
  readonly foodSlot: number;
  readonly enabled: boolean;
}

export interface NameRecipeEntry {
  readonly generalId: string;
  readonly charSlot: number;
  readonly charId: string;
  readonly required: boolean;
}

export interface BarracksConfig {
  readonly configVersion: string;
  readonly barracksSlots: number;
  readonly recruitDrawCostGold: number;
  readonly refreshCostGold: number;
  readonly unitDeployCostGold: number;
  readonly farmCostGold: number;
  readonly farmSlotsBase: number;
  readonly farmSlotsMax: number;
  readonly farmFirstYieldDelay: number;
  readonly farmYieldPerTick: number;
  readonly foodCapacityStart: number;
  readonly foodCap: number;
  readonly goldStart: number;
  readonly goldPerRound: number;
  readonly generalCapacity: number;
  readonly namePityEnabled: boolean;
  readonly namePityK: number;
  readonly unitPoolMin: number;
  readonly unitPoolMax: number;
  readonly charWeightUnit: number;
  readonly charWeightName: number;
  readonly charWeightFarm: number;
  readonly characters: readonly CharacterDef[];
  readonly units: readonly UnitDef[];
  readonly generals: readonly GeneralDef[];
  readonly recipes: readonly NameRecipeEntry[];
  character(id: string): CharacterDef | null;
  unit(id: string): UnitDef | null;
  general(id: string): GeneralDef | null;
  recipeFor(generalId: string): readonly NameRecipeEntry[];
}

export interface FarmSlot {
  readonly farmerId: string | null;
  readonly plantedRound: number | null;
}

export type EntityStatus = "pending_entry" | "on_field" | "awaiting_spawn";

export interface DeployedEntity {
  readonly id: string;
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly sourceCardId: string;
  readonly foodSlot: number;
  readonly status: EntityStatus;
  readonly cell: { readonly col: number; readonly row: number } | null;
}

export interface SideResourceState {
  readonly selectedGenerals: readonly string[];
  readonly unitPool: readonly string[];
  readonly round: number;
  readonly phase: GamePhase;
  readonly gold: number;
  readonly foodCapacityCurrent: number;
  readonly foodCap: number;
  readonly farmYieldPerSlot: number;
  readonly barracksSlots: readonly (string | null)[];
  readonly farmSlots: readonly FarmSlot[];
  readonly units: readonly DeployedEntity[];
  readonly namePityCounters: Readonly<Record<string, number>>;
  readonly nextSeq: number;
}

export type ResourceFailureCode =
  | "INVALID_PHASE"
  | "INVALID_SLOT"
  | "EMPTY_SLOT"
  | "NOT_UNIT_CHAR"
  | "NOT_FARM_CHAR"
  | "NOT_GENERAL_CARD"
  | "NAME_INCOMPLETE"
  | "NOT_ENOUGH_GOLD"
  | "BARRACKS_FULL"
  | "EMPTY_POOL"
  | "FOOD_INSUFFICIENT"
  | "FARM_SLOTS_FULL"
  | "DUPLICATE_GENERAL"
  | "GENERAL_CAPACITY_FULL"
  | "INVALID_FARM_SLOT"
  | "INVALID_SLOT_CONTENT";

export interface OperationFailure {
  readonly ok: false;
  readonly code: ResourceFailureCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface SynthesisInfo {
  readonly generalId: string;
  readonly integratedSlotIndex: number;
  readonly consumedSlots: readonly { readonly slotIndex: number; readonly charId: string }[];
  readonly freedSlotIndices: readonly number[];
}

export interface DrawPoolEntry {
  readonly id: string;
  readonly weight: number;
  readonly glyph: string;
  readonly charType: CharType;
  readonly generalId: string | null;
}

export interface PityTrigger {
  readonly generalId: string;
  readonly charId: string;
  readonly charSlot: number;
  readonly weight: number;
  readonly counterBefore: number;
}

export interface RecruitEntry {
  readonly slotIndex: number;
  readonly charId: string;
  readonly glyph: string;
  readonly charType: CharType;
}

export interface RecruitSuccess {
  readonly ok: true;
  readonly action: "recruit";
  readonly state: SideResourceState;
  readonly entry: RecruitEntry;
  readonly pity: PityTrigger | null;
  readonly synthesis: SynthesisInfo | null;
  readonly goldBefore: number;
  readonly goldAfter: number;
}

export type RecruitResult = RecruitSuccess | OperationFailure;

export interface RefreshSuccess {
  readonly ok: true;
  readonly action: "refresh";
  readonly state: SideResourceState;
  readonly slotIndex: number;
  readonly previousCardId: string;
  readonly entry: RecruitEntry;
  readonly synthesis: SynthesisInfo | null;
  readonly goldBefore: number;
  readonly goldAfter: number;
}

export type RefreshResult = RefreshSuccess | OperationFailure;

export interface DeployUnitSuccess {
  readonly ok: true;
  readonly action: "deploy_unit";
  readonly state: SideResourceState;
  readonly entity: DeployedEntity;
  readonly consumedCardId: string;
  readonly foodSlot: number;
}

export type DeployUnitResult = DeployUnitSuccess | OperationFailure;

export interface DeployGeneralSuccess {
  readonly ok: true;
  readonly action: "deploy_general";
  readonly state: SideResourceState;
  readonly entity: DeployedEntity;
  readonly consumedCardId: string;
  readonly foodSlot: number;
}

export type DeployGeneralResult = DeployGeneralSuccess | OperationFailure;

export interface RecruitFarmerSuccess {
  readonly ok: true;
  readonly action: "recruit_farmer";
  readonly state: SideResourceState;
  readonly farmerId: string;
  readonly farmSlotIndex: number;
  readonly consumedCardId: string;
}

export type RecruitFarmerResult = RecruitFarmerSuccess | OperationFailure;

export type SlotActionResult =
  | DeployUnitSuccess
  | DeployGeneralSuccess
  | RecruitFarmerSuccess
  | OperationFailure;

export interface AdvanceRoundResult {
  readonly state: SideResourceState;
  readonly round: number;
  readonly goldGained: number;
  readonly yieldingSlots: number;
  readonly foodPotentialGain: number;
  readonly foodAppliedGain: number;
  readonly foodOverflow: number;
}

export interface SpawnPlacement {
  readonly entityId: string;
  readonly generalId: string;
  readonly col: number;
  readonly row: number;
}

export interface SpawnResult {
  readonly state: SideResourceState;
  readonly placements: readonly SpawnPlacement[];
  readonly waiting: number;
}

export interface DeathResult {
  readonly state: SideResourceState;
  readonly removed: readonly DeployedEntity[];
}

export type OccupiedCells =
  | ReadonlySet<string>
  | ((col: number, row: number) => boolean);

export class BarracksConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BarracksConfigError";
  }
}

type TableRows = Readonly<Record<string, readonly Record<string, unknown>[]>>;

const DEFAULT_GENERAL_CAPACITY = 3;
const DEFAULT_FARM_YIELD_PER_TICK = 8;
const DEFAULT_FOOD_CAP_MAX = 7;

function fail(
  code: ResourceFailureCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): OperationFailure {
  return details === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, details };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRows(
  tables: TableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new BarracksConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new BarracksConfigError(`${name} row ${index + 1} must be an object`);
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
      throw new BarracksConfigError(`${tableName} row has invalid key`);
    }
    if (result.has(key)) {
      throw new BarracksConfigError(`duplicate ${tableName} key: ${key}`);
    }
    result.set(key, row.value);
  }
  return result;
}

function expectInt(
  row: Record<string, unknown>,
  field: string,
  context: string,
): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new BarracksConfigError(`${context}.${field} must be an integer`);
  }
  return value;
}

function expectString(
  row: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const value = row[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new BarracksConfigError(`${context}.${field} must be a non-empty string`);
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
    throw new BarracksConfigError(`${context}.${field} must be null or a string`);
  }
  return value;
}

function expectNullableInt(
  row: Record<string, unknown>,
  field: string,
  context: string,
): number | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new BarracksConfigError(`${context}.${field} must be null or an integer`);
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
    throw new BarracksConfigError(`${context}.${field} must be a boolean`);
  }
  return value;
}

function expectParamInt(
  params: Map<string, unknown>,
  key: string,
  fallback?: number,
): number {
  if (!params.has(key)) {
    if (fallback !== undefined) return fallback;
    throw new BarracksConfigError(`missing economy/barracks param: ${key}`);
  }
  const value = params.get(key);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new BarracksConfigError(`param ${key} must be an integer`);
  }
  return value;
}

function expectParamBoolean(
  params: Map<string, unknown>,
  key: string,
  expected?: boolean,
): boolean {
  const value = params.get(key);
  if (typeof value !== "boolean") {
    throw new BarracksConfigError(`param ${key} must be a boolean`);
  }
  if (expected !== undefined && value !== expected) {
    throw new BarracksConfigError(`param ${key} must be ${String(expected)}`);
  }
  return value;
}

export interface CreateBarracksConfigOptions {
  readonly configVersion?: string;
}

export function createBarracksConfig(
  tables: TableRows,
  options: CreateBarracksConfigOptions = {},
): BarracksConfig {
  const barracksRows = requireRows(tables, "barracks");
  const economyRows = requireRows(tables, "economy_params");
  const modeRows = requireRows(tables, "mode_params");
  const mapRows = requireRows(tables, "map");
  const characterRows = requireRows(tables, "characters");
  const unitRows = requireRows(tables, "units");
  const generalRows = requireRows(tables, "generals");
  const recipeRows = requireRows(tables, "name_recipes");

  const barracksParams = paramMap(barracksRows, "barracks");
  const economyParams = paramMap(economyRows, "economy_params");
  const modeParams = paramMap(modeRows, "mode_params");
  const mapParams = paramMap(mapRows, "map");

  const barracksSlots = expectParamInt(barracksParams, "barracks_slots");
  const areaSlots = expectParamInt(barracksParams, "barracks_area_slots");
  if (barracksSlots !== 8 || areaSlots !== 8) {
    throw new BarracksConfigError(
      `barracks capacity must be fixed 8 slots (barracks_slots=${barracksSlots}, barracks_area_slots=${areaSlots})`,
    );
  }
  if (expectParamBoolean(barracksParams, "barracks_auto_refill") !== false) {
    throw new BarracksConfigError("barracks_auto_refill must be false");
  }
  if (expectParamBoolean(barracksParams, "barracks_unused_persist") !== true) {
    throw new BarracksConfigError("barracks_unused_persist must be true");
  }
  if (barracksParams.get("summon_char_source") !== "barracks_only") {
    throw new BarracksConfigError("summon_char_source must be barracks_only");
  }
  if (barracksParams.has("card_weight_semantics") && barracksParams.get("card_weight_semantics") !== "per_char") {
    throw new BarracksConfigError("card_weight_semantics must be per_char");
  }
  if (barracksParams.has("slot_soft_pity") && barracksParams.get("slot_soft_pity") !== false) {
    throw new BarracksConfigError("slot_soft_pity must be false");
  }

  const recruitDrawCostGold = expectParamInt(barracksParams, "recruit_draw_cost_gold");
  const refreshCostGold = expectParamInt(barracksParams, "refresh_cost_gold");
  const unitDeployCostGold = expectParamInt(barracksParams, "unit_deploy_cost_gold");
  const farmCostGold = expectParamInt(barracksParams, "farm_cost_gold");
  if (recruitDrawCostGold !== 4 || refreshCostGold !== 4) {
    throw new BarracksConfigError(
      `recruit/refresh cost must be 4 gold (recruit=${recruitDrawCostGold}, refresh=${refreshCostGold})`,
    );
  }
  if (unitDeployCostGold !== 0 || farmCostGold !== 0) {
    throw new BarracksConfigError(
      `unit deploy and farm cost must be 0 gold (deploy=${unitDeployCostGold}, farm=${farmCostGold})`,
    );
  }

  const charWeightUnit = expectParamInt(barracksParams, "char_weight_unit");
  const charWeightName = expectParamInt(barracksParams, "char_weight_name");
  const charWeightFarm = expectParamInt(barracksParams, "char_weight_farm");
  if (charWeightUnit !== 16 || charWeightName !== 8 || charWeightFarm !== 4) {
    throw new BarracksConfigError(
      `per-char weights must be 16/8/4 (got ${charWeightUnit}/${charWeightName}/${charWeightFarm})`,
    );
  }

  const farmSlotsBase = expectParamInt(economyParams, "farm_slots");
  const farmFirstYieldDelay = expectParamInt(economyParams, "farm_first_yield_delay");
  const farmYieldPerTick = expectParamInt(
    economyParams,
    "farm_yield_per_tick",
    DEFAULT_FARM_YIELD_PER_TICK,
  );
  const farmSlotsMax = (
    mapParams.has("farm_slot_count_max")
      ? expectParamInt(mapParams, "farm_slot_count_max")
      : DEFAULT_FOOD_CAP_MAX
  );
  if (farmSlotsMax < farmSlotsBase) {
    throw new BarracksConfigError(
      `farm_slot_count_max ${farmSlotsMax} < farm_slots ${farmSlotsBase}`,
    );
  }
  const foodCapacityStart = expectParamInt(economyParams, "food_capacity_start");
  const foodCap = expectParamInt(economyParams, "food_cap");
  const goldStart = expectParamInt(economyParams, "gold_start");
  const goldPerRound = expectParamInt(economyParams, "gold_per_round");
  if (foodCapacityStart < 0 || foodCap < 0 || foodCapacityStart > foodCap) {
    throw new BarracksConfigError("food_capacity_start/food_cap are invalid");
  }
  if (farmSlotsBase < 0 || farmYieldPerTick < 0 || farmFirstYieldDelay < 0) {
    throw new BarracksConfigError("farm parameters must be non-negative");
  }

  const generalCapacity = expectParamInt(
    modeParams,
    "general_capacity",
    DEFAULT_GENERAL_CAPACITY,
  );
  if (generalCapacity < 1) {
    throw new BarracksConfigError("general capacity must be >= 1");
  }

  const namePityEnabled = modeParams.has("name_pity_enabled")
    ? expectParamBoolean(modeParams, "name_pity_enabled")
    : true;
  const namePityK = expectParamInt(modeParams, "name_pity_k", 6);
  if (namePityK < 1) {
    throw new BarracksConfigError("name_pity_k must be >= 1");
  }

  const units: UnitDef[] = [];
  const unitIndex = new Map<string, UnitDef>();
  for (let index = 0; index < unitRows.length; index += 1) {
    const row = unitRows[index];
    const context = `units[${index}]`;
    const id = expectString(row, "id", context);
    if (unitIndex.has(id)) {
      throw new BarracksConfigError(`duplicate unit id: ${id}`);
    }
    const costGold = expectInt(row, "cost_gold", context);
    if (costGold !== 0) {
      throw new BarracksConfigError(`units.${id}.cost_gold must be 0`);
    }
    const def: UnitDef = Object.freeze({
      id,
      name: expectString(row, "name", context),
      foodSlot: expectInt(row, "food_slot", context),
      costGold,
      enabled: expectBoolean(row, "enabled", context),
    });
    units.push(def);
    unitIndex.set(id, def);
  }

  const unitPoolMin = expectParamInt(barracksParams, "unit_pool_min", 3);
  const unitPoolMax = expectParamInt(barracksParams, "unit_pool_max", 6);
  const enabledUnitCount = units.filter((unit) => unit.enabled).length;
  if (
    unitPoolMin < 1 ||
    unitPoolMax < unitPoolMin ||
    unitPoolMax > enabledUnitCount
  ) {
    throw new BarracksConfigError(
      `unit_pool_min/unit_pool_max must satisfy 1 <= min <= max <= ${enabledUnitCount}`,
    );
  }

  const generals: GeneralDef[] = [];
  const generalIndex = new Map<string, GeneralDef>();
  for (let index = 0; index < generalRows.length; index += 1) {
    const row = generalRows[index];
    const context = `generals[${index}]`;
    const id = expectString(row, "id", context);
    if (generalIndex.has(id)) {
      throw new BarracksConfigError(`duplicate general id: ${id}`);
    }
    const def: GeneralDef = Object.freeze({
      id,
      name: expectString(row, "name", context),
      foodSlot: expectInt(row, "food_slot", context),
      enabled: expectBoolean(row, "enabled", context),
    });
    generals.push(def);
    generalIndex.set(id, def);
  }

  const characters: CharacterDef[] = [];
  const charIndex = new Map<string, CharacterDef>();
  for (let index = 0; index < characterRows.length; index += 1) {
    const row = characterRows[index];
    const context = `characters[${index}]`;
    const id = expectString(row, "id", context);
    if (charIndex.has(id)) {
      throw new BarracksConfigError(`duplicate character id: ${id}`);
    }
    const charTypeValue = row.char_type;
    if (charTypeValue !== "unit" && charTypeValue !== "name" && charTypeValue !== "farm") {
      throw new BarracksConfigError(`${context}.char_type is invalid`);
    }
    const charType: CharType = charTypeValue;
    const costGold = expectInt(row, "cost_gold", context);
    if (costGold !== 0) {
      throw new BarracksConfigError(`characters.${id}.cost_gold must be 0`);
    }
    const drawWeight = expectInt(row, "draw_weight", context);
    const unitId = expectNullableString(row, "unit_id", context);
    const generalId = expectNullableString(row, "general_id", context);
    const charSlot = expectNullableInt(row, "char_slot", context);
    const enabled = expectBoolean(row, "enabled", context);

    if (charType === "unit") {
      if (unitId === null || !unitIndex.has(unitId)) {
        throw new BarracksConfigError(`characters.${id}.unit_id is invalid`);
      }
      if (drawWeight !== charWeightUnit) {
        throw new BarracksConfigError(
          `characters.${id}.draw_weight must equal ${charWeightUnit}`,
        );
      }
    } else if (charType === "name") {
      if (generalId === null) {
        if (charSlot !== null) {
          throw new BarracksConfigError(
            `characters.${id}.char_slot must be null for shared name char`,
          );
        }
      } else {
        if (!generalIndex.has(generalId)) {
          throw new BarracksConfigError(`characters.${id}.general_id is invalid`);
        }
        if (charSlot === null || charSlot < 1) {
          throw new BarracksConfigError(`characters.${id}.char_slot is invalid`);
        }
      }
      if (drawWeight !== charWeightName) {
        throw new BarracksConfigError(
          `characters.${id}.draw_weight must equal ${charWeightName}`,
        );
      }
    } else {
      if (generalId !== null || unitId !== null) {
        throw new BarracksConfigError(`farm character ${id} must not bind unit/general`);
      }
      if (drawWeight !== charWeightFarm) {
        throw new BarracksConfigError(
          `characters.${id}.draw_weight must equal ${charWeightFarm}`,
        );
      }
    }

    const def: CharacterDef = Object.freeze({
      id,
      glyph: expectString(row, "glyph", context),
      charType,
      unitId,
      generalId,
      charSlot,
      costGold,
      drawWeight,
      isGuaranteed: expectBoolean(row, "is_guaranteed", context),
      enabled,
    });
    characters.push(def);
    charIndex.set(id, def);
  }

  const recipes: NameRecipeEntry[] = [];
  for (let index = 0; index < recipeRows.length; index += 1) {
    const row = recipeRows[index];
    const context = `name_recipes[${index}]`;
    const generalId = expectString(row, "general_id", context);
    const charSlot = expectInt(row, "char_slot", context);
    const charId = expectString(row, "char_id", context);
    const required = expectBoolean(row, "required", context);
    const generalDef = generalIndex.get(generalId);
    if (!generalDef) {
      throw new BarracksConfigError(`${context}.general_id references missing general ${generalId}`);
    }
    const charDef = charIndex.get(charId);
    if (
      !charDef ||
      charDef.charType !== "name" ||
      (charDef.generalId !== null && charDef.generalId !== generalId)
    ) {
      throw new BarracksConfigError(
        `${context}.char_id ${charId} is not a name char of ${generalId}`,
      );
    }
    if (charDef.generalId !== null && charDef.charSlot !== charSlot) {
      throw new BarracksConfigError(
        `${context}.char_slot ${charSlot} disagrees with ${charId}.char_slot`,
      );
    }
    if (required && !charDef.enabled) {
      throw new BarracksConfigError(`${context}.char_id ${charId} is disabled`);
    }
    recipes.push(Object.freeze({ generalId, charSlot, charId, required }));
  }
  recipes.sort((left, right) => {
    if (left.generalId !== right.generalId) {
      return left.generalId < right.generalId ? -1 : 1;
    }
    return left.charSlot - right.charSlot;
  });

  const recipeIndex = new Map<string, NameRecipeEntry[]>();
  for (const entry of recipes) {
    const list = recipeIndex.get(entry.generalId);
    if (list) {
      list.push(entry);
    } else {
      recipeIndex.set(entry.generalId, [entry]);
    }
  }
  for (const general of generals) {
    if (general.enabled) {
      const list = recipeIndex.get(general.id);
      if (!list || list.filter((entry) => entry.required).length === 0) {
        throw new BarracksConfigError(`general ${general.id} has no name recipe`);
      }
    }
  }

  const frozenCharacters = Object.freeze([...characters]);
  const frozenUnits = Object.freeze([...units]);
  const frozenGenerals = Object.freeze([...generals]);
  const frozenRecipes = Object.freeze([...recipes]);
  const frozenRecipeIndex: ReadonlyMap<string, readonly NameRecipeEntry[]> = new Map(
    Array.from(recipeIndex.entries()).map(([generalId, list]) => [
      generalId,
      Object.freeze([...list]),
    ]),
  );

  const config: BarracksConfig = Object.freeze({
    configVersion: options.configVersion ?? "2.0.1",
    barracksSlots,
    recruitDrawCostGold,
    refreshCostGold,
    unitDeployCostGold,
    farmCostGold,
    farmSlotsBase,
    farmSlotsMax,
    farmFirstYieldDelay,
    farmYieldPerTick,
    foodCapacityStart,
    foodCap,
    goldStart,
    goldPerRound,
    generalCapacity,
    namePityEnabled,
    namePityK,
    unitPoolMin,
    unitPoolMax,
    charWeightUnit,
    charWeightName,
    charWeightFarm,
    characters: frozenCharacters,
    units: frozenUnits,
    generals: frozenGenerals,
    recipes: frozenRecipes,
    character(id: string): CharacterDef | null {
      return charIndex.get(id) ?? null;
    },
    unit(id: string): UnitDef | null {
      return unitIndex.get(id) ?? null;
    },
    general(id: string): GeneralDef | null {
      return generalIndex.get(id) ?? null;
    },
    recipeFor(generalId: string): readonly NameRecipeEntry[] {
      return frozenRecipeIndex.get(generalId) ?? [];
    },
  });
  return config;
}

export interface CreateSideStateOptions {
  readonly selectedGenerals?: readonly string[];
  readonly unitPool?: readonly string[];
  readonly gold?: number;
  readonly round?: number;
  readonly phase?: GamePhase;
}

export function createSideResourceState(
  config: BarracksConfig,
  options: CreateSideStateOptions = {},
): SideResourceState {
  const selected = [...(options.selectedGenerals ?? [])];
  const seen = new Set<string>();
  for (const generalId of selected) {
    if (seen.has(generalId)) {
      throw new BarracksConfigError(`duplicate selected general: ${generalId}`);
    }
    seen.add(generalId);
    const general = config.general(generalId);
    if (!general) {
      throw new BarracksConfigError(`unknown selected general: ${generalId}`);
    }
  }
  const unitPool = [...(options.unitPool ?? [])];
  const seenUnits = new Set<string>();
  for (const unitId of unitPool) {
    if (seenUnits.has(unitId)) {
      throw new BarracksConfigError(`duplicate unit pool id: ${unitId}`);
    }
    seenUnits.add(unitId);
    const unit = config.unit(unitId);
    if (!unit || !unit.enabled) {
      throw new BarracksConfigError(`invalid unit pool id: ${unitId}`);
    }
  }
  const counters: Record<string, number> = {};
  for (const generalId of selected) {
    counters[generalId] = 0;
  }
  const barracksSlots: (string | null)[] = [];
  for (let index = 0; index < config.barracksSlots; index += 1) {
    barracksSlots.push(null);
  }
  const farmSlots: FarmSlot[] = [];
  for (let index = 0; index < config.farmSlotsBase; index += 1) {
    farmSlots.push(Object.freeze({ farmerId: null, plantedRound: null }));
  }
  const gold = options.gold ?? config.goldStart + config.goldPerRound;
  if (!Number.isSafeInteger(gold) || gold < 0) {
    throw new BarracksConfigError("gold must be a non-negative safe integer");
  }
  return {
    selectedGenerals: Object.freeze(selected),
    unitPool: Object.freeze(unitPool),
    round: options.round ?? 1,
    phase: options.phase ?? "prep",
    gold,
    foodCapacityCurrent: config.foodCapacityStart,
    foodCap: config.foodCap,
    farmYieldPerSlot: config.farmYieldPerTick,
    barracksSlots: Object.freeze(barracksSlots),
    farmSlots: Object.freeze(farmSlots),
    units: Object.freeze([]),
    namePityCounters: Object.freeze(counters),
    nextSeq: 1,
  };
}

export function setPhase(
  state: SideResourceState,
  phase: GamePhase,
): SideResourceState {
  return { ...state, phase };
}

function ensurePrep(state: SideResourceState): OperationFailure | null {
  if (state.phase !== "prep") {
    return fail(
      "INVALID_PHASE",
      `operation requires prep phase, current phase is ${state.phase}`,
      { phase: state.phase },
    );
  }
  return null;
}

function isSlotIndex(state: SideResourceState, index: unknown): index is number {
  return (
    typeof index === "number" &&
    Number.isSafeInteger(index) &&
    index >= 0 &&
    index < state.barracksSlots.length
  );
}

export function foodUsed(state: SideResourceState): number {
  let total = 0;
  for (const entity of state.units) {
    total += entity.foodSlot;
  }
  return total;
}

export function foodRemaining(state: SideResourceState): number {
  return state.foodCapacityCurrent - foodUsed(state);
}

export function activeGeneralCount(state: SideResourceState): number {
  let count = 0;
  for (const entity of state.units) {
    if (entity.kind === "general") count += 1;
  }
  return count;
}

function isGeneralPresentInSlots(
  slots: readonly (string | null)[],
  generalId: string,
): boolean {
  for (const card of slots) {
    if (card === generalId) return true;
  }
  return false;
}

function isGeneralActiveInUnits(
  units: readonly DeployedEntity[],
  generalId: string,
): boolean {
  for (const entity of units) {
    if (entity.kind === "general" && entity.refId === generalId) return true;
  }
  return false;
}

export function isGeneralPresent(
  state: SideResourceState,
  generalId: string,
): boolean {
  return (
    isGeneralPresentInSlots(state.barracksSlots, generalId) ||
    isGeneralActiveInUnits(state.units, generalId)
  );
}

export function effectiveDrawPool(
  config: BarracksConfig,
  state: SideResourceState,
): readonly DrawPoolEntry[] {
  const entries: DrawPoolEntry[] = [];
  for (const character of config.characters) {
    if (!character.enabled) continue;
    if (character.charType === "unit") {
      const unitId = character.unitId;
      const unit = unitId ? config.unit(unitId) : null;
      if (!unit || !unit.enabled) continue;
      if (state.unitPool.length > 0 && !state.unitPool.includes(unitId as string)) {
        continue;
      }
    } else if (character.charType === "name") {
      const generalId = character.generalId;
      if (generalId !== null) {
        if (!state.selectedGenerals.includes(generalId)) continue;
        const general = config.general(generalId);
        if (!general || !general.enabled) continue;
        if (isGeneralPresent(state, generalId)) continue;
      } else {
        const needed = state.selectedGenerals.some((selectedId) => {
          if (isGeneralPresent(state, selectedId)) return false;
          const general = config.general(selectedId);
          if (!general || !general.enabled) return false;
          return config
            .recipeFor(selectedId)
            .some((entry) => entry.required && entry.charId === character.id);
        });
        if (!needed) continue;
      }
    }
    entries.push(
      Object.freeze({
        id: character.id,
        weight: character.drawWeight,
        glyph: character.glyph,
        charType: character.charType,
        generalId: character.generalId,
      }),
    );
  }
  entries.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return Object.freeze(entries);
}

export function computePityTrigger(
  config: BarracksConfig,
  state: SideResourceState,
): PityTrigger | null {
  if (!config.namePityEnabled) return null;
  for (const generalId of state.selectedGenerals) {
    if (isGeneralPresent(state, generalId)) continue;
    const counter = state.namePityCounters[generalId] ?? 0;
    if (counter < config.namePityK) continue;
    const general = config.general(generalId);
    if (!general || !general.enabled) continue;
    const held = new Set<string>();
    for (const card of state.barracksSlots) {
      if (card !== null) held.add(card);
    }
    let best: CharacterDef | null = null;
    const recipe = config.recipeFor(generalId);
    for (const entry of recipe) {
      if (!entry.required) continue;
      if (held.has(entry.charId)) continue;
      const character = config.character(entry.charId);
      if (!character || !character.enabled) continue;
      if (
        best === null ||
        character.drawWeight > best.drawWeight ||
        (character.drawWeight === best.drawWeight &&
          (character.charSlot ?? 0) < (best.charSlot ?? 0))
      ) {
        best = character;
      }
    }
    if (!best) continue;
    return Object.freeze({
      generalId,
      charId: best.id,
      charSlot: best.charSlot ?? 0,
      weight: best.drawWeight,
      counterBefore: counter,
    });
  }
  return null;
}

interface SynthesisAttempt {
  readonly slots: (string | null)[];
  readonly synthesis: SynthesisInfo | null;
}

function maybeSynthesize(
  config: BarracksConfig,
  inputSlots: readonly (string | null)[],
  drawnChar: CharacterDef,
  selectedGenerals: readonly string[],
): SynthesisAttempt {
  const keep = (): SynthesisAttempt => ({
    slots: inputSlots as (string | null)[],
    synthesis: null,
  });
  if (drawnChar.charType !== "name") {
    return keep();
  }
  const candidates =
    drawnChar.generalId !== null
      ? [drawnChar.generalId]
      : selectedGenerals.filter((generalId) =>
          config
            .recipeFor(generalId)
            .some((entry) => entry.required && entry.charId === drawnChar.id),
        );
  for (const generalId of candidates) {
    if (isGeneralPresentInSlots(inputSlots, generalId)) continue;
    const recipe = config.recipeFor(generalId).filter((entry) => entry.required);
    if (recipe.length === 0) continue;
    const used = new Set<number>();
    const picked: { slotIndex: number; charId: string }[] = [];
    let complete = true;
    for (const entry of recipe) {
      let found = -1;
      for (let index = 0; index < inputSlots.length; index += 1) {
        if (used.has(index)) continue;
        if (inputSlots[index] === entry.charId) {
          found = index;
          break;
        }
      }
      if (found < 0) {
        complete = false;
        break;
      }
      used.add(found);
      picked.push({ slotIndex: found, charId: entry.charId });
    }
    if (!complete) continue;
    picked.sort((left, right) => left.slotIndex - right.slotIndex);
    const targetSlot = picked[0].slotIndex;
    const slots = [...inputSlots];
    for (const item of picked) {
      if (item.slotIndex !== targetSlot) slots[item.slotIndex] = null;
    }
    slots[targetSlot] = generalId;
    const freedSlotIndices = picked
      .slice(1)
      .map((item) => item.slotIndex)
      .sort((left, right) => left - right);
    const synthesis: SynthesisInfo = Object.freeze({
      generalId,
      integratedSlotIndex: targetSlot,
      consumedSlots: Object.freeze(picked.map((item) => Object.freeze({ ...item }))),
      freedSlotIndices: Object.freeze(freedSlotIndices),
    });
    return { slots, synthesis };
  }
  return keep();
}

function placeCharAndSynthesize(
  config: BarracksConfig,
  inputSlots: readonly (string | null)[],
  slotIndex: number,
  charId: string,
  selectedGenerals: readonly string[],
): SynthesisAttempt {
  const slots = [...inputSlots];
  slots[slotIndex] = charId;
  const character = config.character(charId);
  if (!character) {
    return { slots, synthesis: null };
  }
  const result = maybeSynthesize(config, slots, character, selectedGenerals);
  return {
    slots: result.slots === slots ? slots : result.slots,
    synthesis: result.synthesis,
  };
}

function normalizePresentCounters(
  state: SideResourceState,
  slots: readonly (string | null)[],
  units: readonly DeployedEntity[],
  baseCounters: Readonly<Record<string, number>>,
  drawnGeneralId: string | null,
): Readonly<Record<string, number>> {
  const counters: Record<string, number> = {};
  for (const generalId of state.selectedGenerals) {
    const previous = baseCounters[generalId] ?? 0;
    const present =
      isGeneralPresentInSlots(slots, generalId) ||
      isGeneralActiveInUnits(units, generalId);
    if (drawnGeneralId === generalId) {
      counters[generalId] = 0;
    } else if (present) {
      counters[generalId] = 0;
    } else {
      counters[generalId] = previous + 1;
    }
  }
  return Object.freeze(counters);
}

function drawFromPool(
  config: BarracksConfig,
  state: SideResourceState,
  stream: Xorshift32Stream,
): { ok: true; character: CharacterDef } | OperationFailure {
  const pool = effectiveDrawPool(config, state);
  if (pool.length === 0) {
    return fail("EMPTY_POOL", "effective draw pool is empty");
  }
  const entries: WeightedEntry<DrawPoolEntry>[] = pool.map((entry) => ({
    id: entry.id,
    weight: entry.weight,
    value: entry,
  }));
  const selection = sampleWeighted(stream, entries);
  const character = config.character(selection.id);
  if (!character) {
    return fail("EMPTY_POOL", `drawn character ${selection.id} is missing`);
  }
  return { ok: true, character };
}

export function recruitDraw(
  state: SideResourceState,
  config: BarracksConfig,
  stream: Xorshift32Stream,
): RecruitResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (state.gold < config.recruitDrawCostGold) {
    return fail(
      "NOT_ENOUGH_GOLD",
      `recruit requires ${config.recruitDrawCostGold} gold, have ${state.gold}`,
      { required: config.recruitDrawCostGold, gold: state.gold },
    );
  }
  const emptyIndex = state.barracksSlots.indexOf(null);
  if (emptyIndex < 0) {
    return fail("BARRACKS_FULL", "barracks has no empty slot");
  }

  const pity = computePityTrigger(config, state);
  let character: CharacterDef;
  if (pity) {
    const selected = config.character(pity.charId);
    if (!selected) {
      return fail("EMPTY_POOL", `pity character ${pity.charId} is missing`);
    }
    character = selected;
  } else {
    const drawn = drawFromPool(config, state, stream);
    if (!drawn.ok) return drawn;
    character = drawn.character;
  }

  const placed = placeCharAndSynthesize(
    config,
    state.barracksSlots,
    emptyIndex,
    character.id,
    state.selectedGenerals,
  );
  const goldBefore = state.gold;
  const goldAfter = goldBefore - config.recruitDrawCostGold;
  const slots = Object.freeze(placed.slots);
  const counters = normalizePresentCounters(
    state,
    slots,
    state.units,
    state.namePityCounters,
    placed.synthesis?.generalId ??
      (character.charType === "name" ? character.generalId : null),
  );
  const nextState: SideResourceState = {
    ...state,
    gold: goldAfter,
    barracksSlots: slots,
    namePityCounters: counters,
  };
  return {
    ok: true,
    action: "recruit",
    state: nextState,
    entry: Object.freeze({
      slotIndex: emptyIndex,
      charId: character.id,
      glyph: character.glyph,
      charType: character.charType,
    }),
    pity,
    synthesis: placed.synthesis,
    goldBefore,
    goldAfter,
  };
}

export function refreshSlot(
  state: SideResourceState,
  config: BarracksConfig,
  stream: Xorshift32Stream,
  slotIndex: number,
): RefreshResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (!isSlotIndex(state, slotIndex)) {
    return fail("INVALID_SLOT", `invalid barracks slot: ${String(slotIndex)}`, {
      slotIndex,
    });
  }
  const previousCardId = state.barracksSlots[slotIndex];
  if (previousCardId === null) {
    return fail("EMPTY_SLOT", "empty slot cannot be refreshed", { slotIndex });
  }
  if (state.gold < config.refreshCostGold) {
    return fail(
      "NOT_ENOUGH_GOLD",
      `refresh requires ${config.refreshCostGold} gold, have ${state.gold}`,
      { required: config.refreshCostGold, gold: state.gold },
    );
  }
  const drawn = drawFromPool(config, state, stream);
  if (!drawn.ok) return drawn;
  const character = drawn.character;
  const placed = placeCharAndSynthesize(
    config,
    state.barracksSlots,
    slotIndex,
    character.id,
    state.selectedGenerals,
  );
  const goldBefore = state.gold;
  const goldAfter = goldBefore - config.refreshCostGold;
  const slots = Object.freeze(placed.slots);
  const nextCounters: Record<string, number> = { ...state.namePityCounters };
  if (placed.synthesis) {
    nextCounters[placed.synthesis.generalId] = 0;
  }
  const nextState: SideResourceState = {
    ...state,
    gold: goldAfter,
    barracksSlots: slots,
    namePityCounters: Object.freeze(nextCounters),
  };
  return {
    ok: true,
    action: "refresh",
    state: nextState,
    slotIndex,
    previousCardId,
    entry: Object.freeze({
      slotIndex,
      charId: character.id,
      glyph: character.glyph,
      charType: character.charType,
    }),
    synthesis: placed.synthesis,
    goldBefore,
    goldAfter,
  };
}

export function deployUnitFromSlot(
  state: SideResourceState,
  config: BarracksConfig,
  slotIndex: number,
  side: BarracksSide = "ally",
): DeployUnitResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (!isSlotIndex(state, slotIndex)) {
    return fail("INVALID_SLOT", `invalid barracks slot: ${String(slotIndex)}`, {
      slotIndex,
    });
  }
  const cardId = state.barracksSlots[slotIndex];
  if (cardId === null) {
    return fail("EMPTY_SLOT", "empty slot cannot deploy", { slotIndex });
  }
  const character = config.character(cardId);
  if (!character || character.charType !== "unit" || character.unitId === null) {
    return fail("NOT_UNIT_CHAR", `slot ${slotIndex} does not hold a unit char`, {
      slotIndex,
      cardId,
    });
  }
  const unit = config.unit(character.unitId);
  if (!unit || !unit.enabled) {
    return fail("INVALID_SLOT_CONTENT", `unit ${character.unitId} is unavailable`, {
      slotIndex,
      cardId,
    });
  }
  const cost = config.unitDeployCostGold + character.costGold + unit.costGold;
  if (state.gold < cost) {
    return fail(
      "NOT_ENOUGH_GOLD",
      `unit deploy requires ${cost} gold, have ${state.gold}`,
      { required: cost, gold: state.gold },
    );
  }
  const remaining = foodRemaining(state);
  if (remaining < unit.foodSlot) {
    return fail(
      "FOOD_INSUFFICIENT",
      `unit deploy needs ${unit.foodSlot} food, remaining ${remaining}`,
      {
        required: unit.foodSlot,
        remaining,
        foodCapacityCurrent: state.foodCapacityCurrent,
        foodUsed: foodUsed(state),
      },
    );
  }
  const slots = [...state.barracksSlots];
  slots[slotIndex] = null;
  const entity: DeployedEntity = Object.freeze({
    id: `${side}_unit_${state.nextSeq}`,
    kind: "unit",
    refId: unit.id,
    sourceCardId: character.id,
    foodSlot: unit.foodSlot,
    status: "pending_entry",
    cell: null,
  });
  const nextState: SideResourceState = {
    ...state,
    gold: state.gold - cost,
    barracksSlots: Object.freeze(slots),
    units: Object.freeze([...state.units, entity]),
    nextSeq: state.nextSeq + 1,
  };
  return {
    ok: true,
    action: "deploy_unit",
    state: nextState,
    entity,
    consumedCardId: character.id,
    foodSlot: unit.foodSlot,
  };
}

export function deployGeneralFromSlot(
  state: SideResourceState,
  config: BarracksConfig,
  slotIndex: number,
  side: BarracksSide = "ally",
): DeployGeneralResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (!isSlotIndex(state, slotIndex)) {
    return fail("INVALID_SLOT", `invalid barracks slot: ${String(slotIndex)}`, {
      slotIndex,
    });
  }
  const cardId = state.barracksSlots[slotIndex];
  if (cardId === null) {
    return fail("EMPTY_SLOT", "empty slot cannot deploy general", { slotIndex });
  }
  const general = config.general(cardId);
  if (!general) {
    return fail("NOT_GENERAL_CARD", `slot ${slotIndex} does not hold an integrated general`, {
      slotIndex,
      cardId,
    });
  }
  if (!general.enabled) {
    return fail("INVALID_SLOT_CONTENT", `general ${general.id} is unavailable`, {
      slotIndex,
      cardId,
    });
  }
  if (isGeneralActiveInUnits(state.units, general.id)) {
    return fail(
      "DUPLICATE_GENERAL",
      `general ${general.id} is already active or waiting`,
      { generalId: general.id },
    );
  }
  if (activeGeneralCount(state) >= config.generalCapacity) {
    return fail(
      "GENERAL_CAPACITY_FULL",
      `general capacity ${config.generalCapacity} is full`,
      { capacity: config.generalCapacity },
    );
  }
  const remaining = foodRemaining(state);
  if (remaining < general.foodSlot) {
    return fail(
      "FOOD_INSUFFICIENT",
      `general deploy needs ${general.foodSlot} food, remaining ${remaining}`,
      {
        required: general.foodSlot,
        remaining,
        foodCapacityCurrent: state.foodCapacityCurrent,
        foodUsed: foodUsed(state),
      },
    );
  }
  const slots = [...state.barracksSlots];
  slots[slotIndex] = null;
  const entity: DeployedEntity = Object.freeze({
    id: `${side}_general_${state.nextSeq}`,
    kind: "general",
    refId: general.id,
    sourceCardId: general.id,
    foodSlot: general.foodSlot,
    status: "awaiting_spawn",
    cell: null,
  });
  const nextState: SideResourceState = {
    ...state,
    barracksSlots: Object.freeze(slots),
    units: Object.freeze([...state.units, entity]),
    nextSeq: state.nextSeq + 1,
  };
  return {
    ok: true,
    action: "deploy_general",
    state: nextState,
    entity,
    consumedCardId: general.id,
    foodSlot: general.foodSlot,
  };
}

export function recruitFarmer(
  state: SideResourceState,
  config: BarracksConfig,
  charSlotIndex: number,
  side: BarracksSide = "ally",
  farmSlotIndex?: number,
): RecruitFarmerResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (!isSlotIndex(state, charSlotIndex)) {
    return fail("INVALID_SLOT", `invalid barracks slot: ${String(charSlotIndex)}`, {
      slotIndex: charSlotIndex,
    });
  }
  const cardId = state.barracksSlots[charSlotIndex];
  if (cardId === null) {
    return fail("EMPTY_SLOT", "empty slot cannot recruit farmer", {
      slotIndex: charSlotIndex,
    });
  }
  const character = config.character(cardId);
  if (!character || character.charType !== "farm") {
    return fail("NOT_FARM_CHAR", `slot ${charSlotIndex} does not hold a farm char`, {
      slotIndex: charSlotIndex,
      cardId,
    });
  }
  let targetFarmSlot = -1;
  if (farmSlotIndex !== undefined) {
    if (
      typeof farmSlotIndex !== "number" ||
      !Number.isSafeInteger(farmSlotIndex) ||
      farmSlotIndex < 0 ||
      farmSlotIndex >= state.farmSlots.length
    ) {
      return fail("INVALID_FARM_SLOT", `invalid farm slot: ${String(farmSlotIndex)}`, {
        farmSlotIndex,
      });
    }
    if (state.farmSlots[farmSlotIndex].farmerId !== null) {
      return fail("FARM_SLOTS_FULL", `farm slot ${farmSlotIndex} is occupied`, {
        farmSlotIndex,
      });
    }
    targetFarmSlot = farmSlotIndex;
  } else {
    for (let index = 0; index < state.farmSlots.length; index += 1) {
      if (state.farmSlots[index].farmerId === null) {
        targetFarmSlot = index;
        break;
      }
    }
    if (targetFarmSlot < 0) {
      return fail("FARM_SLOTS_FULL", "no empty farm slot available", {
        farmSlots: state.farmSlots.length,
      });
    }
  }
  const cost = config.farmCostGold + character.costGold;
  if (state.gold < cost) {
    return fail(
      "NOT_ENOUGH_GOLD",
      `farmer recruit requires ${cost} gold, have ${state.gold}`,
      { required: cost, gold: state.gold },
    );
  }
  const slots = [...state.barracksSlots];
  slots[charSlotIndex] = null;
  const farmerId = `${side}_farmer_${state.nextSeq}`;
  const farmSlots = [...state.farmSlots];
  farmSlots[targetFarmSlot] = Object.freeze({
    farmerId,
    plantedRound: state.round,
  });
  const nextState: SideResourceState = {
    ...state,
    gold: state.gold - cost,
    barracksSlots: Object.freeze(slots),
    farmSlots: Object.freeze(farmSlots),
    nextSeq: state.nextSeq + 1,
  };
  return {
    ok: true,
    action: "recruit_farmer",
    state: nextState,
    farmerId,
    farmSlotIndex: targetFarmSlot,
    consumedCardId: character.id,
  };
}

export function performSlotAction(
  state: SideResourceState,
  config: BarracksConfig,
  slotIndex: number,
  side: BarracksSide = "ally",
): SlotActionResult {
  const phaseError = ensurePrep(state);
  if (phaseError) return phaseError;
  if (!isSlotIndex(state, slotIndex)) {
    return fail("INVALID_SLOT", `invalid barracks slot: ${String(slotIndex)}`, {
      slotIndex,
    });
  }
  const cardId = state.barracksSlots[slotIndex];
  if (cardId === null) {
    return fail("EMPTY_SLOT", "slot is empty", { slotIndex });
  }
  const character = config.character(cardId);
  if (character) {
    if (character.charType === "unit") {
      return deployUnitFromSlot(state, config, slotIndex, side);
    }
    if (character.charType === "farm") {
      return recruitFarmer(state, config, slotIndex, side);
    }
    const generalId = character.generalId;
    const candidateGenerals =
      generalId !== null
        ? [generalId]
        : state.selectedGenerals.filter((selectedId) =>
            config
              .recipeFor(selectedId)
              .some((entry) => entry.required && entry.charId === character.id),
          );
    if (candidateGenerals.length > 0) {
      const held = new Set<string>();
      for (const card of state.barracksSlots) {
        if (card !== null) held.add(card);
      }
      const targetGeneralId = candidateGenerals[0];
      const recipe = config.recipeFor(targetGeneralId);
      const missing = recipe
        .filter((entry) => entry.required && !held.has(entry.charId))
        .map((entry) => entry.charId);
      return fail(
        "NAME_INCOMPLETE",
        `name char ${character.id} is not integrated; missing ${missing.length} char(s)`,
        { generalId: targetGeneralId, cardId, missingCharIds: missing },
      );
    }
    return fail("INVALID_SLOT_CONTENT", `invalid name char ${character.id}`);
  }
  const general = config.general(cardId);
  if (general) {
    return deployGeneralFromSlot(state, config, slotIndex, side);
  }
  return fail("INVALID_SLOT_CONTENT", `unknown card in slot ${slotIndex}: ${cardId}`, {
    slotIndex,
    cardId,
  });
}

export function advanceRound(
  state: SideResourceState,
  config: BarracksConfig,
  options: { readonly goldBonus?: number; readonly yieldBonusPerSlot?: number } = {},
): AdvanceRoundResult {
  const nextRound = state.round + 1;
  const goldBonus = options.goldBonus ?? 0;
  if (!Number.isSafeInteger(goldBonus) || goldBonus < 0) {
    throw new RangeError("goldBonus must be a non-negative safe integer");
  }
  const yieldBonus = options.yieldBonusPerSlot ?? 0;
  if (!Number.isSafeInteger(yieldBonus) || yieldBonus < 0) {
    throw new RangeError("yieldBonusPerSlot must be a non-negative safe integer");
  }
  let producingSlots = 0;
  for (const slot of state.farmSlots) {
    if (
      slot.farmerId !== null &&
      slot.plantedRound !== null &&
      slot.plantedRound + config.farmFirstYieldDelay <= nextRound
    ) {
      producingSlots += 1;
    }
  }
  const perSlot = state.farmYieldPerSlot + yieldBonus;
  const potential = producingSlots * perSlot;
  const before = state.foodCapacityCurrent;
  const capped = Math.min(state.foodCap, before + potential);
  const applied = capped - before;
  const overflow = potential - applied;
  const goldGained = config.goldPerRound + goldBonus;
  const nextState: SideResourceState = {
    ...state,
    round: nextRound,
    phase: "prep",
    gold: state.gold + goldGained,
    foodCapacityCurrent: capped,
  };
  return {
    state: nextState,
    round: nextRound,
    goldGained,
    yieldingSlots: producingSlots,
    foodPotentialGain: potential,
    foodAppliedGain: applied,
    foodOverflow: overflow,
  };
}

export function applyFoodCapAdd(
  state: SideResourceState,
  delta: number,
): SideResourceState {
  if (!Number.isSafeInteger(delta) || delta < 0) {
    throw new RangeError("food_cap_add delta must be a non-negative safe integer");
  }
  if (delta === 0) return state;
  return {
    ...state,
    foodCapacityCurrent: state.foodCapacityCurrent + delta,
    foodCap: state.foodCap + delta,
  };
}

export function applyFarmSlotAdd(
  state: SideResourceState,
  delta: number,
  config: BarracksConfig,
): SideResourceState {
  if (!Number.isSafeInteger(delta) || delta < 0) {
    throw new RangeError("farm_slot_add delta must be a non-negative safe integer");
  }
  const room = config.farmSlotsMax - state.farmSlots.length;
  const added = Math.min(delta, Math.max(0, room));
  if (added === 0) return state;
  const farmSlots = [...state.farmSlots];
  for (let index = 0; index < added; index += 1) {
    farmSlots.push(Object.freeze({ farmerId: null, plantedRound: null }));
  }
  return { ...state, farmSlots: Object.freeze(farmSlots) };
}

export function applyFarmYieldAdd(
  state: SideResourceState,
  delta: number,
): SideResourceState {
  if (!Number.isSafeInteger(delta) || delta < 0) {
    throw new RangeError("farm_yield_add delta must be a non-negative safe integer");
  }
  if (delta === 0) return state;
  return { ...state, farmYieldPerSlot: state.farmYieldPerSlot + delta };
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function generalSpawnCells(
  side: BarracksSide,
): readonly { readonly col: number; readonly row: number }[] {
  return Object.freeze(
    zhexiaMap.gateCells(side).map((cell) =>
      Object.freeze({ col: cell.col, row: cell.row }),
    ),
  );
}

export function spawnPendingGenerals(
  state: SideResourceState,
  side: BarracksSide,
  occupied: OccupiedCells,
): SpawnResult {
  const candidates = generalSpawnCells(side);
  const added = new Set<string>();
  const occupiedCheck = (col: number, row: number): boolean => {
    const key = cellKey(col, row);
    if (added.has(key)) return true;
    if (typeof occupied === "function") return occupied(col, row);
    return occupied.has(key);
  };
  const placements: SpawnPlacement[] = [];
  const updated = new Map<string, DeployedEntity>();
  let waiting = 0;
  for (const entity of state.units) {
    if (entity.kind !== "general" || entity.status !== "awaiting_spawn") continue;
    let chosen: { col: number; row: number } | null = null;
    for (const cell of candidates) {
      if (!occupiedCheck(cell.col, cell.row)) {
        chosen = { col: cell.col, row: cell.row };
        break;
      }
    }
    if (chosen === null) {
      waiting += 1;
      continue;
    }
    added.add(cellKey(chosen.col, chosen.row));
    const moved: DeployedEntity = Object.freeze({
      ...entity,
      status: "on_field",
      cell: Object.freeze({ col: chosen.col, row: chosen.row }),
    });
    updated.set(entity.id, moved);
    placements.push(
      Object.freeze({
        entityId: entity.id,
        generalId: entity.refId,
        col: chosen.col,
        row: chosen.row,
      }),
    );
  }
  if (placements.length === 0) {
    return { state, placements: Object.freeze([]), waiting };
  }
  const units = state.units.map((entity) => updated.get(entity.id) ?? entity);
  return {
    state: { ...state, units: Object.freeze(units) },
    placements: Object.freeze(placements),
    waiting,
  };
}

export function applyDeaths(
  state: SideResourceState,
  entityIds: readonly string[],
): DeathResult {
  const ids = new Set(entityIds);
  const removed: DeployedEntity[] = [];
  const units: DeployedEntity[] = [];
  for (const entity of state.units) {
    if (ids.has(entity.id)) {
      removed.push(entity);
    } else {
      units.push(entity);
    }
  }
  if (removed.length === 0) {
    return { state, removed: Object.freeze([]) };
  }
  const counters: Record<string, number> = { ...state.namePityCounters };
  for (const entity of removed) {
    if (entity.kind === "general" && Object.prototype.hasOwnProperty.call(counters, entity.refId)) {
      counters[entity.refId] = 0;
    }
  }
  const nextState: SideResourceState = {
    ...state,
    units: Object.freeze(units),
    namePityCounters: Object.freeze(counters),
  };
  return { state: nextState, removed: Object.freeze(removed) };
}

export function toReplayBarracks(
  state: SideResourceState,
): readonly (string | null)[] {
  return Object.freeze([...state.barracksSlots]);
}
