export const DROP_FIXED_SCALE = 1000 as const;

export interface DropWeightEntry {
  readonly fragmentId: string;
  readonly targetType: "general" | "weapon" | "armor";
  readonly targetId: string;
  readonly unlockThreshold: number;
  readonly dropWeight: number;
  readonly rawDropWeight: number;
  readonly onlyOnWin: boolean;
  readonly roundGate: number;
  readonly enabled: boolean;
}

export interface DropWeightModel {
  readonly entries: readonly DropWeightEntry[];
  readonly bonusChance: number;
  readonly rawBonusChance: number;
  readonly bonusCount: number;
}

export interface NormalizedDropWeight {
  readonly fragmentId: string;
  readonly targetType: "general" | "weapon" | "armor";
  readonly targetId: string;
  readonly dropWeight: number;
  readonly probability: number;
}

export interface NormalizedDropTable {
  readonly totalWeight: number;
  readonly entries: readonly NormalizedDropWeight[];
}

export class DropWeightConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DropWeightConfigError";
  }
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
    throw new DropWeightConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new DropWeightConfigError(`${name} row ${index + 1} must be an object`);
    }
  }
  return rows;
}

function requireFixedUnit(row: Record<string, unknown>, field: string, context: string): number {
  const value = row[field];
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > DROP_FIXED_SCALE
  ) {
    throw new DropWeightConfigError(
      `${context}.${field} must be an integer in [0, ${DROP_FIXED_SCALE}] (fixed scale 1000)`,
    );
  }
  return value;
}

function requireInt(row: Record<string, unknown>, field: string, context: string): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new DropWeightConfigError(`${context}.${field} must be a non-negative integer`);
  }
  return value;
}

function requireString(row: Record<string, unknown>, field: string, context: string): string {
  const value = row[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new DropWeightConfigError(`${context}.${field} must be a non-empty string`);
  }
  return value;
}

function requireBoolean(row: Record<string, unknown>, field: string, context: string): boolean {
  const value = row[field];
  if (typeof value !== "boolean") {
    throw new DropWeightConfigError(`${context}.${field} must be a boolean`);
  }
  return value;
}

export function createDropWeightModel(tables: TableRows): DropWeightModel {
  const dropRows = requireRows(tables, "drops_unlocks");
  const modeRows = requireRows(tables, "mode_params");

  const modeParams = new Map<string, unknown>();
  for (const row of modeRows) {
    const key = requireString(row, "key", "mode_params");
    modeParams.set(key, row.value);
  }
  const rawBonusChance = modeParams.get("drop_bonus_chance");
  if (
    typeof rawBonusChance !== "number" ||
    !Number.isSafeInteger(rawBonusChance) ||
    rawBonusChance < 0 ||
    rawBonusChance > DROP_FIXED_SCALE
  ) {
    throw new DropWeightConfigError(
      `mode_params.drop_bonus_chance must be an integer in [0, ${DROP_FIXED_SCALE}]`,
    );
  }
  const rawBonusCount = modeParams.get("drop_bonus_count");
  if (
    typeof rawBonusCount !== "number" ||
    !Number.isSafeInteger(rawBonusCount) ||
    rawBonusCount < 0
  ) {
    throw new DropWeightConfigError("mode_params.drop_bonus_count must be a non-negative integer");
  }

  const entries: DropWeightEntry[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < dropRows.length; index += 1) {
    const row = dropRows[index];
    const context = `drops_unlocks[${index}]`;
    const fragmentId = requireString(row, "fragment_id", context);
    if (seen.has(fragmentId)) {
      throw new DropWeightConfigError(`duplicate fragment_id: ${fragmentId}`);
    }
    seen.add(fragmentId);
    const targetTypeValue = row.target_type;
    if (
      targetTypeValue !== "general" &&
      targetTypeValue !== "weapon" &&
      targetTypeValue !== "armor"
    ) {
      throw new DropWeightConfigError(`${context}.target_type is invalid`);
    }
    const rawDropWeight = requireFixedUnit(row, "drop_weight", context);
    entries.push(
      Object.freeze({
        fragmentId,
        targetType: targetTypeValue,
        targetId: requireString(row, "target_id", context),
        unlockThreshold: requireInt(row, "unlock_threshold", context),
        dropWeight: rawDropWeight / DROP_FIXED_SCALE,
        rawDropWeight,
        onlyOnWin: requireBoolean(row, "only_on_win", context),
        roundGate: requireInt(row, "round_gate", context),
        enabled: requireBoolean(row, "enabled", context),
      }),
    );
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    bonusChance: rawBonusChance / DROP_FIXED_SCALE,
    rawBonusChance,
    bonusCount: rawBonusCount,
  });
}

export interface NormalizeDropOptions {
  readonly round?: number;
  readonly includeDisabled?: boolean;
  readonly excludeFragmentIds?: readonly string[];
}

export function normalizeDropWeights(
  model: DropWeightModel,
  options: NormalizeDropOptions = {},
): NormalizedDropTable {
  const excluded = new Set(options.excludeFragmentIds ?? []);
  const active = model.entries.filter((entry) => {
    if (!options.includeDisabled && !entry.enabled) return false;
    if (entry.dropWeight <= 0) return false;
    if (excluded.has(entry.fragmentId)) return false;
    if (options.round !== undefined && options.round < entry.roundGate) return false;
    return true;
  });
  let totalWeight = 0;
  for (const entry of active) {
    totalWeight += entry.dropWeight;
  }
  const entries = active.map((entry) =>
    Object.freeze({
      fragmentId: entry.fragmentId,
      targetType: entry.targetType,
      targetId: entry.targetId,
      dropWeight: entry.dropWeight,
      probability: totalWeight > 0 ? entry.dropWeight / totalWeight : 0,
    }),
  );
  return Object.freeze({
    totalWeight,
    entries: Object.freeze(entries),
  });
}
