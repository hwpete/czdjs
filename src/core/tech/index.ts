import type { SideResourceState } from "../barracks/index.ts";
import {
  sampleWeighted,
  type WeightedEntry,
  type Xorshift32Stream,
} from "../rng/index.ts";

export const TECH_FIXED_SCALE = 1000 as const;
export const TECH_DEFAULT_FARM_SLOTS_MAX = 7 as const;

export type TechDirection = "military" | "agriculture" | "defense" | "generic";

export type TechEffectType =
  | "attack_pct"
  | "hp_pct"
  | "farm_yield_add"
  | "farm_slot_add"
  | "food_cap_add"
  | "wall_damage_reduce"
  | "wall_shield_add"
  | "wall_regen_per_round"
  | "wall_damage_bonus_pct"
  | "gold_per_round_add";

const DIRECTIONS: readonly TechDirection[] = [
  "military",
  "agriculture",
  "defense",
  "generic",
];

const EFFECT_TYPES: readonly TechEffectType[] = [
  "attack_pct",
  "hp_pct",
  "farm_yield_add",
  "farm_slot_add",
  "food_cap_add",
  "wall_damage_reduce",
  "wall_shield_add",
  "wall_regen_per_round",
  "wall_damage_bonus_pct",
  "gold_per_round_add",
];

const COUNT_EFFECT_TYPES: readonly TechEffectType[] = [
  "farm_yield_add",
  "farm_slot_add",
  "food_cap_add",
  "wall_shield_add",
  "wall_regen_per_round",
  "gold_per_round_add",
];

export class TechConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TechConfigError";
  }
}

export interface TechRowDef {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly direction: TechDirection;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
  readonly isGeneric: boolean;
  readonly duration: "match";
  readonly defaultWeight: number;
  readonly enabled: boolean;
  readonly tier: 1 | 2 | 3;
}

export interface TechFamilyDef {
  readonly id: string;
  readonly name: string;
  readonly direction: TechDirection;
  readonly effectType: TechEffectType;
  readonly appliesTo: string | null;
  readonly isGeneric: boolean;
  readonly defaultWeight: number;
  readonly tiers: readonly [TechRowDef, TechRowDef, TechRowDef];
}

export interface TechConfig {
  readonly configVersion: string;
  readonly intervalRounds: number;
  readonly techRoundCount: number;
  readonly optionsCount: number;
  readonly usesPrepDeadline: boolean;
  readonly panelBlocksPrep: boolean;
  readonly lockRequiresTechConfirmed: boolean;
  readonly rows: readonly TechRowDef[];
  readonly families: readonly TechFamilyDef[];
  family(id: string): TechFamilyDef | null;
  row(id: string): TechRowDef | null;
  rowForTier(familyId: string, tier: number): TechRowDef | null;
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
    throw new TechConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new TechConfigError(`${name} row ${index + 1} must be an object`);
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
      throw new TechConfigError(`${tableName} row has invalid key`);
    }
    if (result.has(key)) {
      throw new TechConfigError(`duplicate ${tableName} key: ${key}`);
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
    throw new TechConfigError(`${context}.${field} must be a non-empty string`);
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
    throw new TechConfigError(`${context}.${field} must be null or a string`);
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
    throw new TechConfigError(`${context}.${field} must be a boolean`);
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
    throw new TechConfigError(`${context}.${field} must be an integer`);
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
    throw new TechConfigError(`missing mode_params key: ${key}`);
  }
  const value = params.get(key);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new TechConfigError(`mode_params.${key} must be an integer`);
  }
  return value;
}

function expectParamBoolean(
  params: Map<string, unknown>,
  key: string,
  expected?: boolean,
): boolean {
  if (!params.has(key)) {
    throw new TechConfigError(`missing mode_params key: ${key}`);
  }
  const value = params.get(key);
  if (typeof value !== "boolean") {
    throw new TechConfigError(`mode_params.${key} must be a boolean`);
  }
  if (expected !== undefined && value !== expected) {
    throw new TechConfigError(`mode_params.${key} must be ${String(expected)}`);
  }
  return value;
}

const TECH_ID_PATTERN = /^tech_([a-z][0-9]+)_t([123])$/;

export interface CreateTechConfigOptions {
  readonly configVersion?: string;
}

export function createTechConfig(
  tables: TableRows,
  options: CreateTechConfigOptions = {},
): TechConfig {
  const techRows = requireRows(tables, "techs");
  const modeRows = requireRows(tables, "mode_params");
  const modeParams = paramMap(modeRows, "mode_params");

  const intervalRounds = expectParamInt(modeParams, "tech_interval_rounds");
  const techRoundCount = expectParamInt(modeParams, "tech_round_count", 3);
  const optionsCount = expectParamInt(modeParams, "tech_options_count");
  if (intervalRounds !== 3) {
    throw new TechConfigError(
      `tech_interval_rounds must be 3 (got ${intervalRounds})`,
    );
  }
  if (techRoundCount < 1) {
    throw new TechConfigError(
      `tech_round_count must be >= 1 (got ${techRoundCount})`,
    );
  }
  if (optionsCount !== 3) {
    throw new TechConfigError(
      `tech_options_count must be 3 (got ${optionsCount})`,
    );
  }
  const usesPrepDeadline = expectParamBoolean(
    modeParams,
    "tech_uses_prep_deadline",
    true,
  );
  const panelBlocksPrep = expectParamBoolean(
    modeParams,
    "tech_panel_blocks_prep",
    false,
  );
  const lockRequiresTechConfirmed = expectParamBoolean(
    modeParams,
    "lock_requires_tech_confirmed",
    false,
  );

  if (techRows.length !== 39) {
    throw new TechConfigError(
      `techs must contain 39 rows (13 families x 3 tiers), got ${techRows.length}`,
    );
  }

  const rows: TechRowDef[] = [];
  const rowIndex = new Map<string, TechRowDef>();
  const familyTiers = new Map<string, Map<number, TechRowDef>>();
  const familyMeta = new Map<
    string,
    {
      name: string;
      direction: TechDirection;
      effectType: TechEffectType;
      appliesTo: string | null;
      isGeneric: boolean;
      defaultWeight: number;
    }
  >();

  for (let index = 0; index < techRows.length; index += 1) {
    const row = techRows[index];
    const context = `techs[${index}]`;
    const id = expectString(row, "id", context);
    const match = TECH_ID_PATTERN.exec(id);
    if (!match) {
      throw new TechConfigError(`${context}.id is invalid: ${id}`);
    }
    const familyId = `tech_${match[1]}`;
    const tier = Number(match[2]);
    if (tier !== 1 && tier !== 2 && tier !== 3) {
      throw new TechConfigError(`${context}.tier is invalid: ${id}`);
    }
    const declaredTier = expectInt(row, "tier", context);
    if (declaredTier !== tier) {
      throw new TechConfigError(
        `${context}.tier ${declaredTier} disagrees with id suffix ${id}`,
      );
    }
    if (rowIndex.has(id)) {
      throw new TechConfigError(`duplicate tech id: ${id}`);
    }

    const directionValue = expectString(row, "direction", context);
    if (!(DIRECTIONS as readonly string[]).includes(directionValue)) {
      throw new TechConfigError(`${context}.direction is invalid: ${directionValue}`);
    }
    const direction = directionValue as TechDirection;

    const effectTypeValue = expectString(row, "effect_type", context);
    if (!(EFFECT_TYPES as readonly string[]).includes(effectTypeValue)) {
      throw new TechConfigError(
        `${context}.effect_type is invalid: ${effectTypeValue}`,
      );
    }
    const effectType = effectTypeValue as TechEffectType;

    const effectValue = expectInt(row, "effect_value", context);
    if (effectValue < 0) {
      throw new TechConfigError(`${context}.effect_value must be >= 0`);
    }
    if (
      (COUNT_EFFECT_TYPES as readonly string[]).includes(effectType) &&
      effectValue % TECH_FIXED_SCALE !== 0
    ) {
      throw new TechConfigError(
        `${context}.effect_value must be an integer amount for ${effectType}`,
      );
    }

    const appliesTo = expectNullableString(row, "applies_to", context);
    if ((effectType === "attack_pct" || effectType === "hp_pct") && appliesTo === null) {
      throw new TechConfigError(
        `${context}.applies_to is required for ${effectType}`,
      );
    }

    const isGeneric = expectBoolean(row, "is_generic", context);
    if (isGeneric !== (direction === "generic")) {
      throw new TechConfigError(
        `${context}.is_generic must match direction === "generic"`,
      );
    }

    const durationValue = expectString(row, "duration", context);
    if (durationValue !== "match") {
      throw new TechConfigError(`${context}.duration must be match`);
    }
    const duration = "match" as const;

    const defaultWeight = expectInt(row, "default_weight", context);
    if (defaultWeight < 0 || defaultWeight > 1000) {
      throw new TechConfigError(`${context}.default_weight must be in [0, 1000]`);
    }
    const enabled = expectBoolean(row, "enabled", context);
    if (!enabled) {
      throw new TechConfigError(`${context}.enabled must be true in v2.0`);
    }

    const def: TechRowDef = Object.freeze({
      id,
      familyId,
      name: expectString(row, "name", context),
      direction,
      effectType,
      effectValue,
      appliesTo,
      isGeneric,
      duration,
      defaultWeight,
      enabled,
      tier,
    });

    const existingMeta = familyMeta.get(familyId);
    if (existingMeta) {
      if (
        existingMeta.name !== def.name ||
        existingMeta.direction !== def.direction ||
        existingMeta.effectType !== def.effectType ||
        existingMeta.appliesTo !== def.appliesTo ||
        existingMeta.isGeneric !== def.isGeneric ||
        existingMeta.defaultWeight !== def.defaultWeight
      ) {
        throw new TechConfigError(
          `family ${familyId} rows disagree on name/direction/effect/applies_to/is_generic/default_weight`,
        );
      }
    } else {
      familyMeta.set(familyId, {
        name: def.name,
        direction: def.direction,
        effectType: def.effectType,
        appliesTo: def.appliesTo,
        isGeneric: def.isGeneric,
        defaultWeight: def.defaultWeight,
      });
    }

    let tiers = familyTiers.get(familyId);
    if (!tiers) {
      tiers = new Map<number, TechRowDef>();
      familyTiers.set(familyId, tiers);
    }
    if (tiers.has(tier)) {
      throw new TechConfigError(`duplicate tier ${tier} in family ${familyId}`);
    }
    tiers.set(tier, def);
    rows.push(def);
    rowIndex.set(id, def);
  }

  if (familyTiers.size !== 13) {
    throw new TechConfigError(
      `techs must define 13 base families, got ${familyTiers.size}`,
    );
  }

  const names = new Set<string>();
  const families: TechFamilyDef[] = [];
  for (const familyId of [...familyTiers.keys()].sort()) {
    const tiers = familyTiers.get(familyId);
    const meta = familyMeta.get(familyId);
    if (!tiers || !meta) {
      throw new TechConfigError(`family ${familyId} is incomplete`);
    }
    const t1 = tiers.get(1);
    const t2 = tiers.get(2);
    const t3 = tiers.get(3);
    if (!t1 || !t2 || !t3) {
      throw new TechConfigError(
        `family ${familyId} must define tiers 1, 2 and 3`,
      );
    }
    if (names.has(meta.name)) {
      throw new TechConfigError(`duplicate tech family name: ${meta.name}`);
    }
    names.add(meta.name);
    if (meta.defaultWeight <= 0) {
      throw new TechConfigError(
        `family ${familyId} default_weight must be > 0 for an enabled family`,
      );
    }
    families.push(
      Object.freeze({
        id: familyId,
        name: meta.name,
        direction: meta.direction,
        effectType: meta.effectType,
        appliesTo: meta.appliesTo,
        isGeneric: meta.isGeneric,
        defaultWeight: meta.defaultWeight,
        tiers: Object.freeze([t1, t2, t3] as const),
      }),
    );
  }

  const genericFamilies = families.filter((family) => family.isGeneric);
  const nonGenericFamilies = families.filter((family) => !family.isGeneric);
  if (genericFamilies.length < 1) {
    throw new TechConfigError(
      "tech pool cannot satisfy the required generic family per round",
    );
  }
  if (nonGenericFamilies.length < 2) {
    throw new TechConfigError(
      "tech pool cannot satisfy two distinct non-generic families per round",
    );
  }
  if (optionsCount > 1 + Math.min(2, nonGenericFamilies.length)) {
    throw new TechConfigError(
      `tech pool cannot fill ${optionsCount} options per round`,
    );
  }

  const frozenFamilies = Object.freeze([...families]);
  const frozenRows = Object.freeze([...rows]);
  const frozenFamilyIndex: ReadonlyMap<string, TechFamilyDef> = new Map(
    frozenFamilies.map((family) => [family.id, family]),
  );
  const frozenRowIndex: ReadonlyMap<string, TechRowDef> = new Map(
    frozenRows.map((row) => [row.id, row]),
  );

  return Object.freeze({
    configVersion: options.configVersion ?? "2.1.1",
    intervalRounds,
    techRoundCount,
    optionsCount,
    usesPrepDeadline,
    panelBlocksPrep,
    lockRequiresTechConfirmed,
    rows: frozenRows,
    families: frozenFamilies,
    family(id: string): TechFamilyDef | null {
      return frozenFamilyIndex.get(id) ?? null;
    },
    row(id: string): TechRowDef | null {
      return frozenRowIndex.get(id) ?? null;
    },
    rowForTier(familyId: string, tier: number): TechRowDef | null {
      if (!Number.isInteger(tier) || tier < 1 || tier > 3) return null;
      const family = frozenFamilyIndex.get(familyId);
      if (!family) return null;
      return family.tiers[tier - 1];
    },
  });
}

export type TechFailureCode =
  | "INVALID_ROUND"
  | "NOT_TECH_ROUND"
  | "NO_OFFER"
  | "PENDING_TECH"
  | "INVALID_OPTION"
  | "NO_DEFAULT"
  | "ALREADY_CONFIRMED"
  | "EMPTY_POOL";

export interface TechFailure {
  readonly ok: false;
  readonly code: TechFailureCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

function fail(
  code: TechFailureCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): TechFailure {
  return details === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, details };
}

export interface SelectedTech {
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly direction: TechDirection;
  readonly isGeneric: boolean;
  readonly tier: number;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
}

export interface TechOption {
  readonly optionId: string;
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly direction: TechDirection;
  readonly isGeneric: boolean;
  readonly currentTier: number;
  readonly tier: number;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
  readonly defaultWeight: number;
  readonly isDefault: boolean;
}

export interface TechOffer {
  readonly round: number;
  readonly options: readonly TechOption[];
  readonly defaultOptionId: string | null;
  readonly poolStatus: "full" | "short" | "empty";
}

export interface SideTechState {
  readonly selected: Readonly<Record<string, SelectedTech>>;
  readonly activeRound: number | null;
  readonly offer: TechOffer | null;
  readonly provisionalOptionId: string | null;
  readonly confirmedOptionId: string | null;
  readonly panelClosed: boolean;
  readonly wallShieldQuota: number;
  readonly wallShieldRemaining: number;
}

export function createTechState(): SideTechState {
  return Object.freeze({
    selected: Object.freeze({}),
    activeRound: null,
    offer: null,
    provisionalOptionId: null,
    confirmedOptionId: null,
    panelClosed: false,
    wallShieldQuota: 0,
    wallShieldRemaining: 0,
  });
}

export function isTechRound(config: TechConfig, round: number): boolean {
  return (
    Number.isSafeInteger(round) &&
    round >= 1 &&
    round % config.intervalRounds === 0 &&
    round / config.intervalRounds <= config.techRoundCount
  );
}

export function techRoundNumbers(config: TechConfig, totalRounds = 12): readonly number[] {
  const rounds: number[] = [];
  const last =
    config.intervalRounds * config.techRoundCount;
  for (
    let round = config.intervalRounds;
    round <= totalRounds && round <= last;
    round += config.intervalRounds
  ) {
    rounds.push(round);
  }
  return Object.freeze(rounds);
}

function selectedTier(state: SideTechState, familyId: string): number {
  return state.selected[familyId]?.tier ?? 0;
}

function buildOption(
  family: TechFamilyDef,
  state: SideTechState,
): TechOption {
  const currentTier = selectedTier(state, family.id);
  const targetTier = currentTier + 1;
  const row = family.tiers[Math.min(3, targetTier) - 1];
  return Object.freeze({
    optionId: row.id,
    familyId: family.id,
    techId: row.id,
    name: row.name,
    direction: row.direction,
    isGeneric: row.isGeneric,
    currentTier,
    tier: row.tier,
    effectType: row.effectType,
    effectValue: row.effectValue,
    appliesTo: row.appliesTo,
    defaultWeight: family.defaultWeight,
    isDefault: false,
  });
}

function weightedFamilies(
  stream: Xorshift32Stream,
  families: readonly TechFamilyDef[],
  excluded: ReadonlySet<string>,
): TechFamilyDef | null {
  const entries: WeightedEntry<TechFamilyDef>[] = [];
  for (const family of families) {
    if (excluded.has(family.id)) continue;
    if (family.defaultWeight <= 0) continue;
    entries.push({
      id: family.id,
      weight: family.defaultWeight,
      value: family,
    });
  }
  if (entries.length === 0) return null;
  return sampleWeighted(stream, entries).value;
}

export interface DrawTechOfferSuccess {
  readonly ok: true;
  readonly state: SideTechState;
  readonly offer: TechOffer;
  readonly reused: boolean;
}

export type DrawTechOfferResult = DrawTechOfferSuccess | TechFailure;

export function drawTechOffer(
  config: TechConfig,
  state: SideTechState,
  stream: Xorshift32Stream,
  round: number,
): DrawTechOfferResult {
  if (!Number.isSafeInteger(round) || round < 1) {
    return fail("INVALID_ROUND", `invalid round: ${String(round)}`);
  }
  if (!isTechRound(config, round)) {
    return fail(
      "NOT_TECH_ROUND",
      `round ${round} is not a tech round (every ${config.intervalRounds} rounds)`,
      { round, intervalRounds: config.intervalRounds },
    );
  }
  if (
    state.offer !== null &&
    state.offer.round === round &&
    state.activeRound === round
  ) {
    return {
      ok: true,
      state,
      offer: state.offer,
      reused: true,
    };
  }
  if (
    state.offer !== null &&
    state.activeRound !== null &&
    state.activeRound !== round &&
    state.confirmedOptionId === null &&
    state.offer.options.length > 0
  ) {
    return fail(
      "PENDING_TECH",
      `tech round ${state.activeRound} is not confirmed yet`,
      { round: state.activeRound },
    );
  }

  const eligible = config.families.filter(
    (family) => selectedTier(state, family.id) < 3,
  );
  const genericEligible = eligible.filter((family) => family.isGeneric);
  const nonGenericEligible = eligible.filter((family) => !family.isGeneric);

  const pickedFamilies: TechFamilyDef[] = [];
  const excluded = new Set<string>();

  if (genericEligible.length > 0) {
    const generic = weightedFamilies(stream, genericEligible, excluded);
    if (generic) {
      pickedFamilies.push(generic);
      excluded.add(generic.id);
    }
    let nonGenericNeeded = Math.min(2, config.optionsCount - pickedFamilies.length);
    while (nonGenericNeeded > 0) {
      const picked = weightedFamilies(stream, nonGenericEligible, excluded);
      if (!picked) break;
      pickedFamilies.push(picked);
      excluded.add(picked.id);
      nonGenericNeeded -= 1;
    }
  } else {
    let needed = Math.min(config.optionsCount, nonGenericEligible.length);
    while (needed > 0) {
      const picked = weightedFamilies(stream, nonGenericEligible, excluded);
      if (!picked) break;
      pickedFamilies.push(picked);
      excluded.add(picked.id);
      needed -= 1;
    }
  }

  const rawOptions = pickedFamilies.map((family) => buildOption(family, state));
  rawOptions.sort((left, right) =>
    left.familyId < right.familyId ? -1 : left.familyId > right.familyId ? 1 : 0,
  );

  let defaultOptionId: string | null = null;
  if (rawOptions.length > 0) {
    const genericOption = rawOptions.find((option) => option.isGeneric);
    defaultOptionId = (genericOption ?? rawOptions[0]).optionId;
  }

  const options = Object.freeze(
    rawOptions.map((option) =>
      Object.freeze({
        ...option,
        isDefault: option.optionId === defaultOptionId,
      }),
    ),
  );
  const poolStatus: TechOffer["poolStatus"] =
    options.length === 0
      ? "empty"
      : options.length < config.optionsCount
        ? "short"
        : "full";
  const offer: TechOffer = Object.freeze({
    round,
    options,
    defaultOptionId,
    poolStatus,
  });
  const nextState: SideTechState = Object.freeze({
    ...state,
    activeRound: round,
    offer,
    provisionalOptionId: null,
    confirmedOptionId: null,
    panelClosed: false,
  });

  if (options.length === 0) {
    return { ok: true, state: nextState, offer, reused: false };
  }
  return { ok: true, state: nextState, offer, reused: false };
}

function findOption(offer: TechOffer, optionId: string): TechOption | null {
  for (const option of offer.options) {
    if (option.optionId === optionId || option.techId === optionId) {
      return option;
    }
  }
  return null;
}

function formatAmount(value: number): string {
  if (value % TECH_FIXED_SCALE === 0) return String(value / TECH_FIXED_SCALE);
  return (value / TECH_FIXED_SCALE).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatEffectValue(effectType: TechEffectType, fixedValue: number): string {
  if (
    effectType === "attack_pct" ||
    effectType === "hp_pct" ||
    effectType === "wall_damage_reduce" ||
    effectType === "wall_damage_bonus_pct"
  ) {
    return `${formatAmount(fixedValue * 100)}%`;
  }
  return formatAmount(fixedValue);
}

export interface TechPreview {
  readonly option: TechOption;
  readonly previous: SelectedTech | null;
  readonly beforeTier: number;
  readonly afterTier: number;
  readonly previousEffectValue: number | null;
  readonly nextEffectValue: number;
  readonly effectDelta: number;
  readonly upgraded: boolean;
  readonly replaced: boolean;
  readonly beforeDisplay: string;
  readonly afterDisplay: string;
  readonly deltaDisplay: string;
}

export interface TechPreviewSuccess {
  readonly ok: true;
  readonly preview: TechPreview;
}

export type TechPreviewResult = TechPreviewSuccess | TechFailure;

export function previewTechChoice(
  config: TechConfig,
  state: SideTechState,
  optionId: string,
): TechPreviewResult {
  if (!state.offer) {
    return fail("NO_OFFER", "no active tech offer");
  }
  const option = findOption(state.offer, optionId);
  if (!option) {
    return fail("INVALID_OPTION", `option ${optionId} is not in current offer`, {
      optionId,
    });
  }
  const family = config.family(option.familyId);
  if (!family) {
    return fail("INVALID_OPTION", `unknown tech family ${option.familyId}`);
  }
  const previous = state.selected[option.familyId] ?? null;
  const previousValue = previous?.effectValue ?? null;
  const delta = option.effectValue - (previousValue ?? 0);
  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
  const absDelta = Math.abs(delta);
  const beforeText = previous
    ? formatEffectValue(option.effectType, previous.effectValue)
    : "未拥有";
  const afterText = formatEffectValue(option.effectType, option.effectValue);
  const deltaText =
    delta === 0
      ? "±0"
      : `${sign}${formatEffectValue(option.effectType, absDelta)}`;
  return {
    ok: true,
    preview: Object.freeze({
      option,
      previous,
      beforeTier: previous?.tier ?? 0,
      afterTier: option.tier,
      previousEffectValue: previousValue,
      nextEffectValue: option.effectValue,
      effectDelta: delta,
      upgraded: previous !== null,
      replaced: previous !== null,
      beforeDisplay: beforeText,
      afterDisplay: afterText,
      deltaDisplay: deltaText,
    }),
  };
}

export interface ProvisionalTechSuccess {
  readonly ok: true;
  readonly state: SideTechState;
  readonly optionId: string | null;
}

export type ProvisionalTechResult = ProvisionalTechSuccess | TechFailure;

export function setProvisionalTech(
  state: SideTechState,
  optionId: string | null,
): ProvisionalTechResult {
  if (!state.offer) {
    return fail("NO_OFFER", "no active tech offer");
  }
  if (state.confirmedOptionId !== null) {
    return fail("ALREADY_CONFIRMED", "confirmed tech cannot be changed");
  }
  if (optionId === null) {
    return { ok: true, state: { ...state, provisionalOptionId: null }, optionId: null };
  }
  const option = findOption(state.offer, optionId);
  if (!option) {
    return fail("INVALID_OPTION", `option ${optionId} is not in current offer`, {
      optionId,
    });
  }
  return {
    ok: true,
    state: { ...state, provisionalOptionId: option.optionId },
    optionId: option.optionId,
  };
}

export function closeTechPanel(state: SideTechState): SideTechState {
  return { ...state, panelClosed: true };
}

export type TechTrigger = "confirm" | "lock" | "timeout" | "default";

export interface TechDelta {
  readonly familyId: string;
  readonly techId: string;
  readonly name: string;
  readonly direction: TechDirection;
  readonly isGeneric: boolean;
  readonly previousTier: number;
  readonly tier: number;
  readonly previousEffectValue: number | null;
  readonly effectValue: number;
  readonly effectDelta: number;
  readonly upgraded: boolean;
  readonly replaced: boolean;
  readonly foodCapAdd: number;
  readonly farmSlotAdd: number;
  readonly farmYieldAdd: number;
  readonly goldPerRoundAdd: number;
  readonly wallShieldAdd: number;
  readonly wallRegenPerRound: number;
  readonly wallDamageBonusPct: number;
}

export interface TechAppliedSuccess {
  readonly ok: true;
  readonly state: SideTechState;
  readonly applied: boolean;
  readonly alreadyConfirmed: boolean;
  readonly trigger: TechTrigger;
  readonly tech: TechDelta | null;
}

export type TechAppliedResult = TechAppliedSuccess | TechFailure;

function amountFromFixed(value: number): number {
  if (value % TECH_FIXED_SCALE !== 0) {
    throw new TechConfigError(`count effect value ${value} is not an integer amount`);
  }
  return value / TECH_FIXED_SCALE;
}

export function confirmTech(
  config: TechConfig,
  state: SideTechState,
  optionId?: string,
  trigger: TechTrigger = "confirm",
): TechAppliedResult {
  if (!state.offer) {
    return fail("NO_OFFER", "no active tech offer");
  }
  if (state.confirmedOptionId !== null) {
    return {
      ok: true,
      state,
      applied: false,
      alreadyConfirmed: true,
      trigger,
      tech: null,
    };
  }
  const chosenId =
    optionId ?? state.provisionalOptionId ?? state.offer.defaultOptionId;
  if (chosenId === null) {
    return fail("NO_DEFAULT", "tech offer has no selectable option");
  }
  const option = findOption(state.offer, chosenId);
  if (!option) {
    return fail("INVALID_OPTION", `option ${chosenId} is not in current offer`, {
      optionId: chosenId,
    });
  }
  const previous = state.selected[option.familyId] ?? null;
  const expectedTier = (previous?.tier ?? 0) + 1;
  if (option.tier !== expectedTier || option.currentTier !== expectedTier - 1) {
    return fail(
      "INVALID_OPTION",
      `option ${option.optionId} does not match current family tier`,
      { expectedTier, option },
    );
  }
  const previousValue = previous?.effectValue ?? null;
  const effectDelta = option.effectValue - (previousValue ?? 0);

  let shieldDelta = 0;
  if (option.effectType === "wall_shield_add") {
    shieldDelta = amountFromFixed(effectDelta);
  }

  const tech: TechDelta = Object.freeze({
    familyId: option.familyId,
    techId: option.techId,
    name: option.name,
    direction: option.direction,
    isGeneric: option.isGeneric,
    previousTier: previous?.tier ?? 0,
    tier: option.tier,
    previousEffectValue: previousValue,
    effectValue: option.effectValue,
    effectDelta,
    upgraded: previous !== null,
    replaced: previous !== null,
    foodCapAdd:
      option.effectType === "food_cap_add" ? amountFromFixed(effectDelta) : 0,
    farmSlotAdd:
      option.effectType === "farm_slot_add" ? amountFromFixed(effectDelta) : 0,
    farmYieldAdd:
      option.effectType === "farm_yield_add" ? amountFromFixed(effectDelta) : 0,
    goldPerRoundAdd:
      option.effectType === "gold_per_round_add"
        ? amountFromFixed(effectDelta)
        : 0,
    wallShieldAdd: shieldDelta,
    wallRegenPerRound:
      option.effectType === "wall_regen_per_round"
        ? amountFromFixed(effectDelta)
        : 0,
    wallDamageBonusPct:
      option.effectType === "wall_damage_bonus_pct" ? effectDelta : 0,
  });

  const selected: SelectedTech = Object.freeze({
    familyId: option.familyId,
    techId: option.techId,
    name: option.name,
    direction: option.direction,
    isGeneric: option.isGeneric,
    tier: option.tier,
    effectType: option.effectType,
    effectValue: option.effectValue,
    appliesTo: option.appliesTo,
  });
  const nextSelected: Record<string, SelectedTech> = { ...state.selected };
  nextSelected[option.familyId] = selected;

  const nextState: SideTechState = Object.freeze({
    ...state,
    selected: Object.freeze(nextSelected),
    provisionalOptionId: option.optionId,
    confirmedOptionId: option.optionId,
    wallShieldQuota: state.wallShieldQuota + shieldDelta,
    wallShieldRemaining: state.wallShieldRemaining + shieldDelta,
  });

  return {
    ok: true,
    state: nextState,
    applied: true,
    alreadyConfirmed: false,
    trigger,
    tech,
  };
}

export function commitPendingTech(
  config: TechConfig,
  state: SideTechState,
  trigger: "lock" | "timeout",
): TechAppliedResult {
  if (state.confirmedOptionId !== null) {
    return {
      ok: true,
      state,
      applied: false,
      alreadyConfirmed: true,
      trigger,
      tech: null,
    };
  }
  if (!state.offer) {
    return {
      ok: true,
      state,
      applied: false,
      alreadyConfirmed: false,
      trigger,
      tech: null,
    };
  }
  if (state.offer.options.length === 0 || state.offer.defaultOptionId === null) {
    return {
      ok: true,
      state,
      applied: false,
      alreadyConfirmed: false,
      trigger,
      tech: null,
    };
  }
  const chosen = state.provisionalOptionId ?? state.offer.defaultOptionId;
  return confirmTech(config, state, chosen, trigger);
}

export function commitTechOnLock(
  config: TechConfig,
  state: SideTechState,
): TechAppliedResult {
  return commitPendingTech(config, state, "lock");
}

export function resolveTechDeadline(
  config: TechConfig,
  state: SideTechState,
): TechAppliedResult {
  return commitPendingTech(config, state, "timeout");
}

export interface TechResourceApplyOptions {
  readonly farmSlotsMax?: number;
}

export function applyTechResourceEffects(
  resourceState: SideResourceState,
  tech: TechDelta | null,
  options: TechResourceApplyOptions = {},
): SideResourceState {
  if (!tech) return resourceState;
  const farmSlotsMax = options.farmSlotsMax ?? TECH_DEFAULT_FARM_SLOTS_MAX;
  if (!Number.isSafeInteger(farmSlotsMax) || farmSlotsMax < 0) {
    throw new RangeError("farmSlotsMax must be a non-negative safe integer");
  }
  let next = resourceState;
  if (tech.foodCapAdd !== 0 || tech.farmYieldAdd !== 0) {
    next = {
      ...next,
      foodCapacityCurrent: next.foodCapacityCurrent + tech.foodCapAdd,
      foodCap: next.foodCap + tech.foodCapAdd,
      farmYieldPerSlot: next.farmYieldPerSlot + tech.farmYieldAdd,
    };
  }
  if (tech.farmSlotAdd > 0) {
    const room = Math.max(0, farmSlotsMax - next.farmSlots.length);
    const added = Math.min(tech.farmSlotAdd, room);
    if (added > 0) {
      const farmSlots = [...next.farmSlots];
      for (let index = 0; index < added; index += 1) {
        farmSlots.push(Object.freeze({ farmerId: null, plantedRound: null }));
      }
      next = { ...next, farmSlots: Object.freeze(farmSlots) };
    }
  }
  return next;
}

export interface TechConfirmAndApplyResult {
  readonly ok: true;
  readonly techState: SideTechState;
  readonly resourceState: SideResourceState;
  readonly result: TechAppliedSuccess;
}

export type TechConfirmAndApplyOutcome =
  | TechConfirmAndApplyResult
  | TechFailure;

export function confirmTechAndApplyResources(
  config: TechConfig,
  techState: SideTechState,
  resourceState: SideResourceState,
  optionId?: string,
  options: TechResourceApplyOptions = {},
): TechConfirmAndApplyOutcome {
  const result = confirmTech(config, techState, optionId, "confirm");
  if (!result.ok) return result;
  return {
    ok: true,
    techState: result.state,
    resourceState: applyTechResourceEffects(
      resourceState,
      result.tech,
      options,
    ),
    result,
  };
}

export function commitPendingTechAndApplyResources(
  config: TechConfig,
  techState: SideTechState,
  resourceState: SideResourceState,
  trigger: "lock" | "timeout",
  options: TechResourceApplyOptions = {},
): TechConfirmAndApplyOutcome {
  const result = commitPendingTech(config, techState, trigger);
  if (!result.ok) return result;
  return {
    ok: true,
    techState: result.state,
    resourceState: applyTechResourceEffects(
      resourceState,
      result.tech,
      options,
    ),
    result,
  };
}

export interface UnitTechModifiers {
  readonly unitId: string;
  readonly attackPctFixed: number;
  readonly hpPctFixed: number;
}

export function techAppliesToUnit(
  appliesTo: string | null,
  unitId: string,
  unitTags: readonly string[] = [],
): boolean {
  if (appliesTo === null) return false;
  if (appliesTo.startsWith("tag:")) {
    const tag = appliesTo.slice(4);
    if (tag === "all") return true;
    return unitTags.includes(tag);
  }
  return appliesTo === unitId;
}

export function getUnitTechModifiers(
  state: SideTechState,
  unitId: string,
  unitTags: readonly string[] = [],
): UnitTechModifiers {
  let attackPctFixed = 0;
  let hpPctFixed = 0;
  for (const tech of Object.values(state.selected)) {
    if (!techAppliesToUnit(tech.appliesTo, unitId, unitTags)) continue;
    if (tech.effectType === "attack_pct") attackPctFixed += tech.effectValue;
    if (tech.effectType === "hp_pct") hpPctFixed += tech.effectValue;
  }
  return Object.freeze({ unitId, attackPctFixed, hpPctFixed });
}

export function getAllUnitTechModifiers(
  state: SideTechState,
): readonly UnitTechModifiers[] {
  const unitIds = new Set<string>();
  for (const tech of Object.values(state.selected)) {
    if (tech.appliesTo !== null) unitIds.add(tech.appliesTo);
  }
  return Object.freeze(
    [...unitIds]
      .sort()
      .map((unitId) => getUnitTechModifiers(state, unitId)),
  );
}

export function computeGoldBonusPerRound(state: SideTechState): number {
  let bonus = 0;
  for (const tech of Object.values(state.selected)) {
    if (tech.effectType === "gold_per_round_add") {
      bonus += amountFromFixed(tech.effectValue);
    }
  }
  return bonus;
}

export interface WallDamageReductionSummary {
  readonly fixedPoint: number;
  readonly appliedFixedPoint: number;
  readonly abnormal: boolean;
}

export function computeWallDamageReduction(
  state: SideTechState,
): WallDamageReductionSummary {
  let fixedPoint = 0;
  for (const tech of Object.values(state.selected)) {
    if (tech.effectType === "wall_damage_reduce") {
      fixedPoint += tech.effectValue;
    }
  }
  const appliedFixedPoint = Math.min(fixedPoint, TECH_FIXED_SCALE);
  return Object.freeze({
    fixedPoint,
    appliedFixedPoint,
    abnormal: fixedPoint >= TECH_FIXED_SCALE,
  });
}

export function applyWallDamageReduction(
  state: SideTechState,
  baseDamage: number,
): {
  readonly damage: number;
  readonly reduction: WallDamageReductionSummary;
} {
  if (!Number.isSafeInteger(baseDamage) || baseDamage < 0) {
    throw new RangeError("baseDamage must be a non-negative safe integer");
  }
  const reduction = computeWallDamageReduction(state);
  if (baseDamage === 0) {
    return { damage: 0, reduction };
  }
  const remainingScale = TECH_FIXED_SCALE - reduction.appliedFixedPoint;
  const reduced = Math.floor(
    (baseDamage * remainingScale) / TECH_FIXED_SCALE,
  );
  return { damage: Math.max(1, reduced), reduction };
}

export interface TechWallDamageResult {
  readonly ok: true;
  readonly state: SideTechState;
  readonly baseDamage: number;
  readonly reducedDamage: number;
  readonly absorbedByShield: number;
  readonly overflowDamage: number;
  readonly reduction: WallDamageReductionSummary;
  readonly shieldRemaining: number;
}

export function applyTechWallDamage(
  state: SideTechState,
  baseDamage: number,
): TechWallDamageResult {
  const reduced = applyWallDamageReduction(state, baseDamage);
  const remaining = state.wallShieldRemaining;
  const absorbedByShield = Math.min(remaining, reduced.damage);
  const overflowDamage = reduced.damage - absorbedByShield;
  const nextRemaining = remaining - absorbedByShield;
  return {
    ok: true,
    state:
      absorbedByShield === 0
        ? state
        : { ...state, wallShieldRemaining: nextRemaining },
    baseDamage,
    reducedDamage: reduced.damage,
    absorbedByShield,
    overflowDamage,
    reduction: reduced.reduction,
    shieldRemaining: nextRemaining,
  };
}

export function computeWallRegenPerRound(state: SideTechState): number {
  let total = 0;
  for (const tech of Object.values(state.selected)) {
    if (tech.effectType === "wall_regen_per_round") {
      total += amountFromFixed(tech.effectValue);
    }
  }
  return total;
}

export function computeWallDamageBonusPct(
  state: SideTechState,
  unitTags: readonly string[] = [],
): number {
  let total = 0;
  for (const tech of Object.values(state.selected)) {
    if (tech.effectType !== "wall_damage_bonus_pct") continue;
    if (!techAppliesToUnit(tech.appliesTo, "", unitTags)) continue;
    total += tech.effectValue;
  }
  return total;
}

export interface ReplayTechSnapshot {
  readonly selected: readonly {
    readonly familyId: string;
    readonly techId: string;
    readonly tier: number;
  }[];
  readonly wallShieldQuota: number;
  readonly wallShieldRemaining: number;
}

export function toReplayTech(state: SideTechState): ReplayTechSnapshot {
  const selected = Object.values(state.selected)
    .sort((left, right) =>
      left.familyId < right.familyId ? -1 : left.familyId > right.familyId ? 1 : 0,
    )
    .map((tech) =>
      Object.freeze({
        familyId: tech.familyId,
        techId: tech.techId,
        tier: tech.tier,
      }),
    );
  return Object.freeze({
    selected: Object.freeze(selected),
    wallShieldQuota: state.wallShieldQuota,
    wallShieldRemaining: state.wallShieldRemaining,
  });
}

export function clearTechForMatchEnd(): SideTechState {
  return createTechState();
}
