import {
  axialNeighbors,
  axialToOffset,
  formationSlotAxial,
  hexDistance,
  isAxialInGrid,
  type AxialCoord,
  type Side,
  type SlotOffset,
} from "../hex/index.ts";
import { compareOrderKey } from "../movement/index.ts";
import type { ZhexiaMap } from "../map/index.ts";

export const FORMATION_FIXED_SCALE = 1000 as const;
export const FORMATION_JOIN_RADIUS = 3 as const;
export const FORMATION_ADVICE_REPEAT_WINDOW_TICKS = 30 as const;

export const SCATTER_LINE_UNIT_IDS = [
  "unit_daodun",
  "unit_changqiang",
] as const;
export const SCATTER_LINE_INTERVAL_MULTIPLIER_PCT = 92 as const;
export const SCATTER_LINE_MIN_INTERVAL_MS = 500 as const;

export const GUANYU_HEAL_ON_KILL_PCT_FIXED = 60 as const;
export const ZHANGFEI_KNOCKBACK_CHANCE_PCT = 15 as const;
export const ZHANGFEI_KNOCKBACK_HEX = 1 as const;
export const ZHUGELIANG_INTERVAL_REDUCE_PCT = 5 as const;
export const ZHUGELIANG_MAX_STACKS = 3 as const;

export const SMALL_FORMATION_BUFFER_TICKS = 3 as const;
export const SMALL_FORMATION_BUFFER_HALF_PCT = 50 as const;

export const DEFAULT_EFFECT_SEED = 0x9e3779b9 as const;

export class FormationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormationError";
  }
}

export type FormationSizeClass = "small" | "large";
export type FormationLine = "front" | "back";
export type FormationBonusType = "hp" | "attack";

export type FormationFailureReason =
  | "missing_unit_type"
  | "out_of_range"
  | "engaged"
  | "slot_blocked"
  | "replacement_failed";

export const FORMATION_FAILURE_REASONS: readonly FormationFailureReason[] = [
  "missing_unit_type",
  "out_of_range",
  "engaged",
  "slot_blocked",
  "replacement_failed",
];

/**
 * Next-step advice per system design §10.3.4. Only uses public information
 * (own formation composition, own units, public map cells).
 */
export const FORMATION_ADVICE: Readonly<Record<FormationFailureReason, string>> =
  Object.freeze({
    missing_unit_type: "缺 1 弓兵，建议保留当前刀盾，下轮优先出弓",
    out_of_range: "成员离武将过远，先让近处单位顶线，兵到齐再排位",
    engaged: "前排已接敌，若仍想成阵，建议先补一名前排再让武将入场",
    slot_blocked: "目标格被己方单位占据，等其移动或改从侧翼绕行",
    replacement_failed: "替补不在范围内，散阵后可用散兵列阵先稳住战线",
  });

export function adviceForReason(reason: FormationFailureReason): string {
  const advice = FORMATION_ADVICE[reason];
  if (advice === undefined) {
    throw new FormationError(`unknown formation failure reason: ${String(reason)}`);
  }
  return advice;
}

export interface FormationSlotDef {
  readonly slotIndex: number;
  readonly requiredUnitId: string | null;
  readonly requiredTag: string | null;
  readonly line: FormationLine;
  readonly offsetQ: number;
  readonly offsetR: number;
  readonly bonusType: FormationBonusType;
  readonly bonusValue: number;
}

export interface FormationDef {
  readonly id: string;
  readonly name: string;
  readonly generalId: string;
  readonly sizeClass: FormationSizeClass;
  readonly minTotal: number;
  readonly maxTotal: number;
  readonly maintainThreshold: number;
  readonly formingBonusType: FormationBonusType;
  readonly formingBonusValue: number;
  readonly bonusScope: string;
  readonly enabled: boolean;
  readonly slots: readonly FormationSlotDef[];
}

export interface ScatterLineConfig {
  readonly unitIds: readonly string[];
  readonly intervalMultiplierPct: number;
  readonly minIntervalMs: number;
}

export interface GeneralSoloConfig {
  readonly guanyuHealPctFixed: number;
  readonly zhangfeiKnockbackChancePct: number;
  readonly zhangfeiKnockbackHex: number;
  readonly zhugeliangIntervalReducePct: number;
  readonly zhugeliangMaxStacks: number;
}

export interface ScatterBufferConfig {
  readonly ticks: number;
  readonly halfPct: number;
}

export interface FormationConfig {
  readonly joinRadius: number;
  readonly definitions: readonly FormationDef[];
  readonly scatterLine: ScatterLineConfig;
  readonly generalSolo: GeneralSoloConfig;
  readonly scatterBuffer: ScatterBufferConfig;
  readonly adviceRepeatWindowTicks: number;
  formation(id: string): FormationDef | null;
  formationByGeneral(generalId: string): FormationDef | null;
  isScatterLineUnit(refId: string): boolean;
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
    throw new FormationError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new FormationError(`${name} row ${index + 1} must be an object`);
    }
  }
  return rows;
}

function expectString(
  row: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const value = row[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new FormationError(`${context}.${field} must be a non-empty string`);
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
    throw new FormationError(`${context}.${field} must be null or a string`);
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
    throw new FormationError(`${context}.${field} must be an integer`);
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
    throw new FormationError(`${context}.${field} must be a boolean`);
  }
  return value;
}

function readJoinRadius(tables: TableRows): number {
  const modeRows = requireRows(tables, "mode_params");
  const params = new Map<string, unknown>();
  for (const row of modeRows) {
    const key = row.key;
    if (typeof key === "string" && key.length > 0) params.set(key, row.value);
  }
  if (!params.has("formation_join_radius")) {
    throw new FormationError("missing mode_params key: formation_join_radius");
  }
  const value = params.get("formation_join_radius");
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new FormationError("mode_params.formation_join_radius must be an integer");
  }
  if (value !== FORMATION_JOIN_RADIUS) {
    throw new FormationError(
      `mode_params.formation_join_radius must be ${FORMATION_JOIN_RADIUS}, got ${value}`,
    );
  }
  return value;
}

export function createFormationConfig(tables: TableRows): FormationConfig {
  const joinRadius = readJoinRadius(tables);
  const formationRows = requireRows(tables, "formations");
  const slotRows = requireRows(tables, "formation_slots");
  const unitIds = new Set<string>();
  if (tables.units !== undefined) {
    for (const row of requireRows(tables, "units")) {
      const id = expectString(row, "id", "units");
      unitIds.add(id);
    }
  }

  const slotsByFormation = new Map<string, FormationSlotDef[]>();
  const seenSlotKeys = new Set<string>();
  for (let index = 0; index < slotRows.length; index += 1) {
    const row = slotRows[index];
    const context = `formation_slots[${index + 1}]`;
    const formationId = expectString(row, "formation_id", context);
    const slotIndex = expectInt(row, "slot_index", context);
    if (slotIndex < 1) {
      throw new FormationError(`${context}.slot_index must be >= 1`);
    }
    const key = `${formationId}#${slotIndex}`;
    if (seenSlotKeys.has(key)) {
      throw new FormationError(`duplicate formation slot: ${key}`);
    }
    seenSlotKeys.add(key);
    const requiredUnitId = expectNullableString(row, "required_unit_id", context);
    if (
      requiredUnitId !== null &&
      requiredUnitId !== "@general" &&
      unitIds.size > 0 &&
      !unitIds.has(requiredUnitId)
    ) {
      throw new FormationError(
        `${context}.required_unit_id references unknown unit: ${requiredUnitId}`,
      );
    }
    const requiredTag = expectNullableString(row, "required_tag", context);
    if (requiredUnitId === null && requiredTag === null) {
      throw new FormationError(
        `${context} must declare required_unit_id or required_tag`,
      );
    }
    const lineValue = expectString(row, "line", context);
    if (lineValue !== "front" && lineValue !== "back") {
      throw new FormationError(`${context}.line must be front or back`);
    }
    const bonusTypeValue = expectString(row, "bonus_type", context);
    if (bonusTypeValue !== "hp" && bonusTypeValue !== "attack") {
      throw new FormationError(`${context}.bonus_type must be hp or attack`);
    }
    const bonusValue = expectInt(row, "bonus_value", context);
    if (bonusValue < 0) {
      throw new FormationError(`${context}.bonus_value must be >= 0`);
    }
    const slot: FormationSlotDef = Object.freeze({
      slotIndex,
      requiredUnitId,
      requiredTag,
      line: lineValue,
      offsetQ: expectInt(row, "offset_q", context),
      offsetR: expectInt(row, "offset_r", context),
      bonusType: bonusTypeValue,
      bonusValue,
    });
    const existing = slotsByFormation.get(formationId);
    if (existing) existing.push(slot);
    else slotsByFormation.set(formationId, [slot]);
  }

  const definitions: FormationDef[] = [];
  const seenIds = new Set<string>();
  const seenGenerals = new Set<string>();
  for (let index = 0; index < formationRows.length; index += 1) {
    const row = formationRows[index];
    const context = `formations[${index + 1}]`;
    const id = expectString(row, "id", context);
    if (seenIds.has(id)) {
      throw new FormationError(`duplicate formation id: ${id}`);
    }
    seenIds.add(id);
    const generalId = expectString(row, "general_id", context);
    if (seenGenerals.has(generalId)) {
      throw new FormationError(
        `general ${generalId} may lead at most one formation`,
      );
    }
    seenGenerals.add(generalId);
    const sizeClassValue = expectString(row, "size_class", context);
    if (sizeClassValue !== "small" && sizeClassValue !== "large") {
      throw new FormationError(`${context}.size_class must be small or large`);
    }
    const minTotal = expectInt(row, "min_total", context);
    const maxTotal = expectInt(row, "max_total", context);
    const maintainThreshold = expectInt(row, "maintain_threshold", context);
    if (minTotal < 1 || maxTotal < minTotal) {
      throw new FormationError(`${context} has invalid min/max totals`);
    }
    if (maintainThreshold < 0) {
      throw new FormationError(`${context}.maintain_threshold must be >= 0`);
    }
    if (sizeClassValue === "small" && maintainThreshold !== 0) {
      throw new FormationError(
        `${context}.maintain_threshold must be 0 for small formations`,
      );
    }
    if (sizeClassValue === "large" && maintainThreshold < 1) {
      throw new FormationError(
        `${context}.maintain_threshold must be >= 1 for large formations`,
      );
    }
    const bonusScope = expectString(row, "bonus_scope", context);
    if (bonusScope !== "self_only") {
      throw new FormationError(`${context}.bonus_scope must be self_only`);
    }
    const formingBonusTypeValue = expectString(row, "forming_bonus_type", context);
    if (formingBonusTypeValue !== "hp" && formingBonusTypeValue !== "attack") {
      throw new FormationError(`${context}.forming_bonus_type must be hp or attack`);
    }
    const formingBonusValue = expectInt(row, "forming_bonus_value", context);
    if (formingBonusValue < 0) {
      throw new FormationError(`${context}.forming_bonus_value must be >= 0`);
    }
    const slots = (slotsByFormation.get(id) ?? [])
      .slice()
      .sort((left, right) => left.slotIndex - right.slotIndex);
    if (slots.length === 0) {
      throw new FormationError(`${id} has no formation_slots rows`);
    }
    if (slots.length < minTotal || slots.length > maxTotal) {
      throw new FormationError(
        `${id} slot count ${slots.length} must be within [${minTotal}, ${maxTotal}]`,
      );
    }
    let generalSlots = 0;
    for (let slotPosition = 0; slotPosition < slots.length; slotPosition += 1) {
      const slot = slots[slotPosition];
      if (slot.slotIndex !== slotPosition + 1) {
        throw new FormationError(
          `${id} slot_index must be contiguous from 1 (got ${slot.slotIndex})`,
        );
      }
      if (slot.requiredUnitId === "@general") {
        generalSlots += 1;
        if (slot.offsetQ !== 0 || slot.offsetR !== 0) {
          throw new FormationError(
            `${id} general slot must use offset (0,0)`,
          );
        }
      }
    }
    if (generalSlots !== 1) {
      throw new FormationError(`${id} must declare exactly one @general slot`);
    }
    definitions.push(
      Object.freeze({
        id,
        name: expectString(row, "name", context),
        generalId,
        sizeClass: sizeClassValue,
        minTotal,
        maxTotal,
        maintainThreshold,
        formingBonusType: formingBonusTypeValue,
        formingBonusValue,
        bonusScope,
        enabled: expectBoolean(row, "enabled", context),
        slots: Object.freeze(slots),
      }),
    );
  }

  const formationById = new Map(definitions.map((def) => [def.id, def]));
  const formationByGeneral = new Map(
    definitions.map((def) => [def.generalId, def]),
  );
  const scatterLineUnits = SCATTER_LINE_UNIT_IDS.slice();
  const scatterLineUnitSet = new Set<string>(scatterLineUnits);

  return Object.freeze({
    joinRadius,
    definitions: Object.freeze(definitions),
    scatterLine: Object.freeze({
      unitIds: Object.freeze(scatterLineUnits),
      intervalMultiplierPct: SCATTER_LINE_INTERVAL_MULTIPLIER_PCT,
      minIntervalMs: SCATTER_LINE_MIN_INTERVAL_MS,
    }),
    generalSolo: Object.freeze({
      guanyuHealPctFixed: GUANYU_HEAL_ON_KILL_PCT_FIXED,
      zhangfeiKnockbackChancePct: ZHANGFEI_KNOCKBACK_CHANCE_PCT,
      zhangfeiKnockbackHex: ZHANGFEI_KNOCKBACK_HEX,
      zhugeliangIntervalReducePct: ZHUGELIANG_INTERVAL_REDUCE_PCT,
      zhugeliangMaxStacks: ZHUGELIANG_MAX_STACKS,
    }),
    scatterBuffer: Object.freeze({
      ticks: SMALL_FORMATION_BUFFER_TICKS,
      halfPct: SMALL_FORMATION_BUFFER_HALF_PCT,
    }),
    adviceRepeatWindowTicks: FORMATION_ADVICE_REPEAT_WINDOW_TICKS,
    formation(id: string): FormationDef | null {
      return formationById.get(id) ?? null;
    },
    formationByGeneral(generalId: string): FormationDef | null {
      return formationByGeneral.get(generalId) ?? null;
    },
    isScatterLineUnit(refId: string): boolean {
      return scatterLineUnitSet.has(refId);
    },
  });
}

export interface FormationSlotCell {
  readonly slotIndex: number;
  readonly requiredUnitId: string | null;
  readonly requiredTag: string | null;
  readonly line: FormationLine;
  readonly bonusType: FormationBonusType;
  readonly bonusValue: number;
  readonly offset: SlotOffset;
  readonly cell: AxialCoord;
}

/**
 * Slot cells for one side. Enemy slots mirror offsets as (-dq,-dr) per D5;
 * the general's own cell is the reference for every slot.
 */
export function formationSlotCells(
  def: FormationDef,
  generalCell: AxialCoord,
  side: Side,
): readonly FormationSlotCell[] {
  return Object.freeze(
    def.slots.map((slot) => {
      const offset: SlotOffset = { dq: slot.offsetQ, dr: slot.offsetR };
      const cell =
        slot.requiredUnitId === "@general"
          ? { q: generalCell.q, r: generalCell.r }
          : formationSlotAxial(generalCell, offset, side);
      return Object.freeze({
        slotIndex: slot.slotIndex,
        requiredUnitId: slot.requiredUnitId,
        requiredTag: slot.requiredTag,
        line: slot.line,
        bonusType: slot.bonusType,
        bonusValue: slot.bonusValue,
        offset,
        cell: Object.freeze({ q: cell.q, r: cell.r }),
      });
    }),
  );
}

export function formationSlotCell(
  def: FormationDef,
  generalCell: AxialCoord,
  slotIndex: number,
  side: Side,
): AxialCoord | null {
  const slot = def.slots.find((entry) => entry.slotIndex === slotIndex);
  if (!slot) return null;
  if (slot.requiredUnitId === "@general") {
    return { q: generalCell.q, r: generalCell.r };
  }
  return formationSlotAxial(
    generalCell,
    { dq: slot.offsetQ, dr: slot.offsetR },
    side,
  );
}

export type FormationSlotInvalidReason =
  | "out_of_bounds"
  | "wall"
  | "gate"
  | "entry"
  | "blocked";

export interface InvalidFormationSlot {
  readonly slotIndex: number;
  readonly cell: AxialCoord;
  readonly reason: FormationSlotInvalidReason;
}

export interface FormationSlotValidation {
  readonly ok: boolean;
  readonly invalid: readonly InvalidFormationSlot[];
}

export function isValidFormationSlotCell(
  map: ZhexiaMap,
  cell: AxialCoord,
): FormationSlotInvalidReason | null {
  if (!isAxialInGrid(cell)) return "out_of_bounds";
  const offset = axialToOffset(cell);
  if (!map.isInGrid(offset.col, offset.row)) return "out_of_bounds";
  if (map.isGateCell(offset.col, offset.row)) return "gate";
  if (map.isWallCell(offset.col, offset.row)) return "wall";
  if (map.isEntryCell(offset.col, offset.row)) return "entry";
  if (map.isBlocked(offset.col, offset.row)) return "blocked";
  return null;
}

export function validateFormationSlots(
  map: ZhexiaMap,
  def: FormationDef,
  generalCell: AxialCoord,
  side: Side,
): FormationSlotValidation {
  const invalid: InvalidFormationSlot[] = [];
  for (const slot of formationSlotCells(def, generalCell, side)) {
    const reason = isValidFormationSlotCell(map, slot.cell);
    if (reason !== null) {
      invalid.push(
        Object.freeze({
          slotIndex: slot.slotIndex,
          cell: slot.cell,
          reason,
        }),
      );
    }
  }
  return Object.freeze({
    ok: invalid.length === 0,
    invalid: Object.freeze(invalid),
  });
}

export interface FormationCandidateUnit {
  readonly unitId: string;
  readonly refId: string;
  readonly kind: "unit" | "general";
  readonly cell: AxialCoord;
  readonly confirmSeq: number;
  readonly engaged: boolean;
  /** On field, alive, not in another formation and not reserved by a placement. */
  readonly available: boolean;
  readonly tags?: readonly string[];
  /** Wall-front attacker that Q2 keeps out of a new formation call-up. */
  readonly wallCommitted?: boolean;
}

export interface FormationMatchOptions {
  /** G-04: engaged units may join when the engage-form switch is enabled. */
  readonly allowEngaged?: boolean;
  /** Anchor location when it differs from the general's current cell. */
  readonly anchorCell?: AxialCoord;
  /** Valid slots after wall-front compression / anchor search. */
  readonly allowedSlotIndices?: ReadonlySet<number>;
  /** Large formations may complete with maintain_threshold members. */
  readonly minimumAssignments?: number;
  /** Q2: wall-committed attackers are not called away from the wall. */
  readonly excludeWallCommitted?: boolean;
}

export interface FormationAnchorPlan {
  readonly anchor: AxialCoord;
  readonly validSlotIndices: readonly number[];
  readonly partial: boolean;
}

export interface FormationGeneralInput {
  readonly unitId: string;
  readonly side: Side;
  readonly cell: AxialCoord;
  readonly confirmSeq: number;
}

export interface FormationMemberAssignment {
  readonly unitId: string;
  readonly slotIndex: number;
  readonly requiredUnitId: string | null;
  readonly requiredTag: string | null;
  readonly line: FormationLine;
  readonly bonusType: FormationBonusType;
  readonly bonusValue: number;
  readonly offsetQ: number;
  readonly offsetR: number;
}

export interface MissingUnitSummary {
  readonly unitId: string;
  readonly shortfall: number;
}

export type FormationAttemptMatch =
  | {
      readonly ok: true;
      readonly assignments: readonly FormationMemberAssignment[];
    }
  | {
      readonly ok: false;
      readonly reason: FormationFailureReason;
      readonly missing: readonly MissingUnitSummary[];
    };

function sameGridCell(left: AxialCoord, right: AxialCoord): boolean {
  return left.q === right.q && left.r === right.r;
}

function slotKey(slot: FormationSlotDef): string {
  if (slot.requiredUnitId !== null) return slot.requiredUnitId;
  return `tag:${slot.requiredTag ?? ""}`;
}

function slotMatchesUnit(
  slot: FormationSlotDef,
  unit: FormationCandidateUnit,
): boolean {
  if (slot.requiredUnitId !== null) {
    return unit.refId === slot.requiredUnitId;
  }
  if (slot.requiredTag === null) return false;
  return (unit.tags ?? []).includes(slot.requiredTag);
}

/**
 * §6.1/§6.2 matching: slot order; prefer the same-type member already standing
 * on the target slot; then nearest to target slot; then order_key.
 * Members already in another formation/locked are unavailable; engaged units
 * and the general never join while engaged.
 */
export function matchFormationAttempt(
  config: FormationConfig,
  def: FormationDef,
  general: FormationGeneralInput,
  allies: readonly FormationCandidateUnit[],
  options: FormationMatchOptions = {},
): FormationAttemptMatch {
  const anchorCell = options.anchorCell ?? general.cell;
  const slots = formationSlotCells(def, anchorCell, general.side);
  const allowedSlotIndices = options.allowedSlotIndices ?? null;
  const eligibleSlots = slots.filter(
    (slot) => allowedSlotIndices === null || allowedSlotIndices.has(slot.slotIndex),
  );
  const usable = allies.filter(
    (unit) =>
      unit.available &&
      unit.kind === "unit" &&
      !(options.excludeWallCommitted === true && unit.wallCommitted === true) &&
      (options.allowEngaged === true || !unit.engaged),
  );
  const used = new Set<string>();
  const assignments: FormationMemberAssignment[] = [];
  for (const slot of eligibleSlots) {
    const defSlot = def.slots.find((entry) => entry.slotIndex === slot.slotIndex);
    if (!defSlot) continue;
    if (defSlot.requiredUnitId === "@general") {
      assignments.push(
        Object.freeze({
          unitId: general.unitId,
          slotIndex: defSlot.slotIndex,
          requiredUnitId: defSlot.requiredUnitId,
          requiredTag: defSlot.requiredTag,
          line: defSlot.line,
          bonusType: defSlot.bonusType,
          bonusValue: defSlot.bonusValue,
          offsetQ: defSlot.offsetQ,
          offsetR: defSlot.offsetR,
        }),
      );
      continue;
    }
    const candidates = usable.filter(
      (unit) =>
        !used.has(unit.unitId) &&
        slotMatchesUnit(defSlot, unit) &&
        hexDistance(unit.cell, general.cell) <= config.joinRadius,
    );
    if (candidates.length === 0) continue;
    candidates.sort((left, right) => {
      const leftOnSlot = sameGridCell(left.cell, slot.cell) ? 0 : 1;
      const rightOnSlot = sameGridCell(right.cell, slot.cell) ? 0 : 1;
      if (leftOnSlot !== rightOnSlot) return leftOnSlot - rightOnSlot;
      const leftDistance = hexDistance(left.cell, slot.cell);
      const rightDistance = hexDistance(right.cell, slot.cell);
      if (leftDistance !== rightDistance) return leftDistance - rightDistance;
      return compareOrderKey(
        { confirmSeq: left.confirmSeq, unitId: left.unitId },
        { confirmSeq: right.confirmSeq, unitId: right.unitId },
      );
    });
    const chosen = candidates[0];
    used.add(chosen.unitId);
    assignments.push(
      Object.freeze({
        unitId: chosen.unitId,
        slotIndex: defSlot.slotIndex,
        requiredUnitId: defSlot.requiredUnitId,
        requiredTag: defSlot.requiredTag,
        line: defSlot.line,
        bonusType: defSlot.bonusType,
        bonusValue: defSlot.bonusValue,
        offsetQ: defSlot.offsetQ,
        offsetR: defSlot.offsetR,
      }),
    );
  }
  const requiredAssignments =
    options.minimumAssignments === undefined
      ? eligibleSlots.length
      : Math.min(eligibleSlots.length, Math.max(1, options.minimumAssignments));
  if (assignments.length >= requiredAssignments) {
    return Object.freeze({
      ok: true as const,
      assignments: Object.freeze(assignments),
    });
  }

  const needed = new Map<string, number>();
  const neededOrder: string[] = [];
  const neededSlot = new Map<string, FormationSlotDef>();
  for (const slotCell of eligibleSlots) {
    const slot = def.slots.find((entry) => entry.slotIndex === slotCell.slotIndex);
    if (!slot || slot.requiredUnitId === "@general") continue;
    const key = slotKey(slot);
    if (!needed.has(key)) {
      neededOrder.push(key);
      neededSlot.set(key, slot);
    }
    needed.set(key, (needed.get(key) ?? 0) + 1);
  }
  const available = allies.filter(
    (unit) =>
      unit.available &&
      unit.kind === "unit" &&
      !(options.excludeWallCommitted === true && unit.wallCommitted === true),
  );
  const missing: MissingUnitSummary[] = [];
  for (const key of neededOrder) {
    const count = needed.get(key) ?? 0;
    const slot = neededSlot.get(key) as FormationSlotDef;
    const total = available.filter((unit) => slotMatchesUnit(slot, unit)).length;
    if (total < count) {
      missing.push(Object.freeze({ unitId: key, shortfall: count - total }));
    }
  }
  if (missing.length > 0) {
    return Object.freeze({
      ok: false as const,
      reason: "missing_unit_type" as const,
      missing: Object.freeze(missing),
    });
  }
  if (options.allowEngaged !== true) {
    for (const key of neededOrder) {
      const count = needed.get(key) ?? 0;
      const slot = neededSlot.get(key) as FormationSlotDef;
      const unengaged = available.filter(
        (unit) => slotMatchesUnit(slot, unit) && !unit.engaged,
      ).length;
      if (unengaged < count) {
        return Object.freeze({
          ok: false as const,
          reason: "engaged" as const,
          missing: Object.freeze([]),
        });
      }
    }
  }
  return Object.freeze({
    ok: false as const,
    reason: "out_of_range" as const,
    missing: Object.freeze([]),
  });
}

export interface FormationAnchorSearchOptions {
  readonly searchRadius: number;
  readonly wallRelaxEnabled: boolean;
  readonly largePartialEnabled: boolean;
}

/**
 * G-04 anchor search + wall-front compression. Full-slot anchors are preferred;
 * a large formation may use the nearest partial anchor with at least
 * maintain_threshold valid slots. An already-valid current cell always wins.
 */
export function planFormationAnchor(
  map: ZhexiaMap,
  def: FormationDef,
  generalCell: AxialCoord,
  side: Side,
  options: FormationAnchorSearchOptions,
): FormationAnchorPlan | null {
  const radius = Math.max(0, Math.floor(options.searchRadius));
  const distanceByKey = new Map<string, number>();
  const coordByKey = new Map<string, AxialCoord>();
  const startKey = `${generalCell.q},${generalCell.r}`;
  distanceByKey.set(startKey, 0);
  coordByKey.set(startKey, generalCell);
  const queue: AxialCoord[] = [generalCell];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const distance = distanceByKey.get(`${current.q},${current.r}`) as number;
    if (distance >= radius) continue;
    for (const neighbor of axialNeighbors(current)) {
      const key = `${neighbor.q},${neighbor.r}`;
      if (distanceByKey.has(key)) continue;
      distanceByKey.set(key, distance + 1);
      coordByKey.set(key, freezeAxialCoord(neighbor));
      queue.push(coordByKey.get(key) as AxialCoord);
    }
  }
  const candidates = [...coordByKey.values()].sort((left, right) => {
    const leftKey = `${left.q},${left.r}`;
    const rightKey = `${right.q},${right.r}`;
    const distanceDiff =
      (distanceByKey.get(leftKey) as number) - (distanceByKey.get(rightKey) as number);
    if (distanceDiff !== 0) return distanceDiff;
    const leftOffset = axialToOffset(left);
    const rightOffset = axialToOffset(right);
    if (leftOffset.row !== rightOffset.row) return leftOffset.row - rightOffset.row;
    if (leftOffset.col !== rightOffset.col) return leftOffset.col - rightOffset.col;
    return left.q - right.q;
  });
  const slots = formationSlotCells(def, generalCell, side);
  const generalSlot = slots.find((slot) => slot.requiredUnitId === "@general");
  const partialAllowed =
    def.sizeClass === "large" &&
    options.wallRelaxEnabled &&
    options.largePartialEnabled;
  const requiredCount =
    def.sizeClass === "large" ? Math.max(1, def.maintainThreshold) : slots.length;
  let bestFull: FormationAnchorPlan | null = null;
  let bestPartial: FormationAnchorPlan | null = null;
  for (const candidate of candidates) {
    if (isValidFormationSlotCell(map, candidate) !== null) continue;
    const candidateSlots = formationSlotCells(def, candidate, side);
    const validSlotIndices = candidateSlots
      .filter((slot) => isValidFormationSlotCell(map, slot.cell) === null)
      .map((slot) => slot.slotIndex);
    if (validSlotIndices.length === 0) continue;
    if (generalSlot !== undefined && !validSlotIndices.includes(generalSlot.slotIndex)) {
      continue;
    }
    const full = validSlotIndices.length === candidateSlots.length;
    if (full) {
      const plan: FormationAnchorPlan = Object.freeze({
        anchor: candidate,
        validSlotIndices: Object.freeze(validSlotIndices.slice()),
        partial: false,
      });
      if (candidate === generalCell || (candidate.q === generalCell.q && candidate.r === generalCell.r)) {
        return plan;
      }
      if (bestFull === null) bestFull = plan;
      continue;
    }
    if (partialAllowed && validSlotIndices.length >= requiredCount) {
      const partialPlan: FormationAnchorPlan = Object.freeze({
        anchor: candidate,
        validSlotIndices: Object.freeze(validSlotIndices.slice()),
        partial: true,
      });
      if (candidate.q === generalCell.q && candidate.r === generalCell.r) {
        return partialPlan;
      }
      if (bestPartial === null) bestPartial = partialPlan;
    }
  }
  return bestFull ?? bestPartial;
}

function freezeAxialCoord(coord: AxialCoord): AxialCoord {
  return Object.freeze({ q: coord.q, r: coord.r });
}

export interface ScatterLineCandidate {
  readonly unitId: string;
  readonly refId: string;
  readonly side: Side;
  readonly cell: AxialCoord;
  readonly eligible: boolean;
}

/**
 * §10.3.1: two same-type eligible melee stragglers in hex adjacency get
 * "line" status; multiple adjacency never stacks; recomputed per tick.
 */
export function computeScatterLineUnitIds(
  config: FormationConfig,
  candidates: readonly ScatterLineCandidate[],
): readonly string[] {
  const eligible = candidates.filter(
    (unit) => unit.eligible && config.isScatterLineUnit(unit.refId),
  );
  const active = new Set<string>();
  for (let leftIndex = 0; leftIndex < eligible.length; leftIndex += 1) {
    const left = eligible[leftIndex];
    for (let rightIndex = leftIndex + 1; rightIndex < eligible.length; rightIndex += 1) {
      const right = eligible[rightIndex];
      if (left.side !== right.side || left.refId !== right.refId) continue;
      if (hexDistance(left.cell, right.cell) !== 1) continue;
      active.add(left.unitId);
      active.add(right.unitId);
    }
  }
  return Object.freeze([...active].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function applyScatterLineInterval(
  baseIntervalMs: number,
  config: FormationConfig,
): number {
  const scaled = Math.floor(
    (baseIntervalMs * config.scatterLine.intervalMultiplierPct) / 100,
  );
  return Math.max(config.scatterLine.minIntervalMs, scaled);
}

export function applyZhugeliangInterval(
  baseIntervalMs: number,
  stacks: number,
  config: FormationConfig,
): number {
  const capped = Math.max(
    0,
    Math.min(stacks, config.generalSolo.zhugeliangMaxStacks),
  );
  let value = baseIntervalMs;
  for (let index = 0; index < capped; index += 1) {
    value = Math.floor(
      (value * (100 - config.generalSolo.zhugeliangIntervalReducePct)) / 100,
    );
  }
  return Math.max(500, value);
}

export function computeGuanyuHealAmount(maxHp: number, config: FormationConfig): number {
  return Math.max(
    1,
    Math.floor((maxHp * config.generalSolo.guanyuHealPctFixed) / FORMATION_FIXED_SCALE),
  );
}

/**
 * §10.3.2 Zhangfei knockback destination: extend one hex along the
 * attacker -> target direction. Returns null when out of bounds, blocked
 * (wall/mountain/gate) or occupied by another unit.
 */
export function resolveKnockbackTarget(
  map: ZhexiaMap,
  attackerCell: AxialCoord,
  targetCell: AxialCoord,
  occupiedCells: ReadonlySet<string>,
): AxialCoord | null {
  const dq = targetCell.q - attackerCell.q;
  const dr = targetCell.r - attackerCell.r;
  let direction: AxialCoord | null = null;
  for (const neighbor of axialNeighbors({ q: 0, r: 0 })) {
    if (neighbor.q === dq && neighbor.r === dr) {
      direction = neighbor;
      break;
    }
  }
  if (direction === null) return null;
  const destination = {
    q: targetCell.q + direction.q * ZHANGFEI_KNOCKBACK_HEX,
    r: targetCell.r + direction.r * ZHANGFEI_KNOCKBACK_HEX,
  };
  if (!isAxialInGrid(destination)) return null;
  const offset = axialToOffset(destination);
  if (map.isBlocked(offset.col, offset.row)) return null;
  if (map.isEntryCell(offset.col, offset.row)) return null;
  if (occupiedCells.has(`${destination.q},${destination.r}`)) return null;
  return Object.freeze(destination);
}
