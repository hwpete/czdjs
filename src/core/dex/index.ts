import {
  createLoadoutCatalog,
  unitDisplayTagLabels,
  unitRoleLabel,
} from "../loadout/index.ts";
import type {
  LoadoutCatalog,
  LoadoutEquipment,
  LoadoutEquipmentSlot,
  LoadoutGeneral,
  LoadoutProgressionLike,
  LoadoutSaveLike,
  LoadoutUnit,
} from "../loadout/index.ts";
import {
  buildStarUpgradeQuote,
  createProgressionCatalog,
} from "../progression/index.ts";
import type {
  ProgressionCatalog,
  StarUpgradeQuote,
} from "../progression/index.ts";

export type DexTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export type DexTab = "general" | "equipment" | "units";
export type DexCollectibleKind = "general" | "equipment";
export type DexEntryKind = DexCollectibleKind | "unit";
export type DexState = "locked" | "unlockable" | "owned";
export type DexDisplayState = DexState | "catalog";

export const DEX_TABS = Object.freeze([
  Object.freeze({ id: "general" as const, label: "武将" }),
  Object.freeze({ id: "units" as const, label: "士兵" }),
  Object.freeze({ id: "equipment" as const, label: "装备" }),
]);
export const DEX_DEFAULT_TAB: DexTab = "general";
export const DEX_STATE_LABELS: Readonly<Record<DexState, string>> =
  Object.freeze({
    locked: "未解锁",
    unlockable: "可解锁",
    owned: "已拥有",
  });
export const DEX_ALLOW_EMPTY_LABEL = "允许留空";
export const DEX_LOCKED_GLYPH = "？";
export const DEX_EMPTY_TEXT = "暂无可收集项";
export const DEX_EMPTY_FILTER_TEXT = "当前筛选无可收集项";
export const DEX_CLEAR_FILTER_LABEL = "清除筛选";
export const DEX_BACK_LABEL = "返回";
export const DEX_ERROR_TEXT = "图鉴数据未就绪";
export const DEX_UNLOCK_LABEL = "解锁";
export const DEX_UNLOCKED_SUFFIX = "已解锁，可前往阵容调整 ›";
export const DEX_CATALOG_STATE_LABEL = "兵种资料";
export const DEX_UNITS_EMPTY_TEXT = "暂无兵种资料";
export const DEX_UNITS_ACTION_LABEL = "查看详情";
export const DEX_SLOT_LABELS: Readonly<Record<LoadoutEquipmentSlot, string>> =
  Object.freeze({
    weapon: "武器",
    armor: "盔甲",
  });

export type DexStatusFilter = "all" | "unlockable" | "locked" | "owned";
export type DexSlotFilter = "all" | "weapon" | "armor";
export type DexSortMode = "default" | "unlockable-first";

export const DEX_STATUS_FILTERS = Object.freeze([
  Object.freeze({ id: "all" as const, label: "全部" }),
  Object.freeze({ id: "unlockable" as const, label: "可解锁" }),
  Object.freeze({ id: "locked" as const, label: "未解锁" }),
  Object.freeze({ id: "owned" as const, label: "已拥有" }),
]);
export const DEX_SLOT_FILTERS = Object.freeze([
  Object.freeze({ id: "all" as const, label: "全部" }),
  Object.freeze({ id: "weapon" as const, label: "武器" }),
  Object.freeze({ id: "armor" as const, label: "盔甲" }),
]);
export const DEX_SORT_DEFAULT_LABEL = "默认顺序";
export const DEX_SORT_UNLOCKABLE_LABEL = "解锁优先";

export class DexConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DexConfigError";
  }
}

export interface DexSaveLike extends LoadoutSaveLike {
  readonly progression?: LoadoutProgressionLike & {
    readonly tokens?: number;
  };
}

export interface DexDropConfig {
  readonly fragmentId: string;
  readonly targetType: "general" | "weapon" | "armor";
  readonly targetId: string;
  readonly unlockThreshold: number;
}

export interface DexCatalog {
  readonly loadout: LoadoutCatalog;
  readonly progression: ProgressionCatalog;
  readonly generals: readonly LoadoutGeneral[];
  readonly equipment: readonly LoadoutEquipment[];
  readonly units: readonly LoadoutUnit[];
  readonly drops: readonly DexDropConfig[];
  getGeneral(generalId: string): LoadoutGeneral | null;
  getEquipment(equipmentId: string): LoadoutEquipment | null;
  getUnit(unitId: string): LoadoutUnit | null;
  getFragmentThreshold(fragmentId: string): number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRows(
  tables: DexTableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new DexConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new DexConfigError(`${name} row ${index + 1} must be an object`);
    }
  }
  return rows;
}

function requireString(
  row: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const value = row[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new DexConfigError(`${context}.${field} must be a non-empty string`);
  }
  return value;
}

function requireThreshold(
  row: Record<string, unknown>,
  context: string,
): number {
  const value = row.unlock_threshold;
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new DexConfigError(
      `${context}.unlock_threshold must be a non-negative integer`,
    );
  }
  return value;
}

export function createDexCatalog(tables: DexTableRows): DexCatalog {
  const progression = createProgressionCatalog(tables);
  const hasUnitConfig =
    Array.isArray(tables.units) &&
    tables.units.length > 0 &&
    Array.isArray(tables.unit_traits) &&
    tables.unit_traits.length > 0 &&
    Array.isArray(tables.unit_progression) &&
    tables.unit_progression.length > 0;
  const loadoutTables = Array.isArray(tables.units)
    ? tables
    : Object.freeze({ ...tables, units: Object.freeze([]) });
  const loadout = createLoadoutCatalog(loadoutTables);
  const dropRows = requireRows(tables, "drops_unlocks");
  const drops: DexDropConfig[] = [];
  const thresholdByFragment = new Map<string, number>();
  const seenFragments = new Set<string>();
  for (let index = 0; index < dropRows.length; index += 1) {
    const row = dropRows[index];
    const context = `drops_unlocks[${index}]`;
    const fragmentId = requireString(row, "fragment_id", context);
    if (seenFragments.has(fragmentId)) {
      throw new DexConfigError(`duplicate fragment_id: ${fragmentId}`);
    }
    seenFragments.add(fragmentId);
    const targetType = row.target_type;
    if (
      targetType !== "general" &&
      targetType !== "weapon" &&
      targetType !== "armor"
    ) {
      throw new DexConfigError(`${context}.target_type is invalid`);
    }
    const unlockThreshold = requireThreshold(row, context);
    drops.push(
      Object.freeze({
        fragmentId,
        targetType,
        targetId: requireString(row, "target_id", context),
        unlockThreshold,
      }),
    );
    thresholdByFragment.set(fragmentId, unlockThreshold);
  }

  const generals = Object.freeze(
    loadout.generals.filter((general) => general.enabled),
  );
  const equipment = Object.freeze(
    loadout.equipment.filter((item) => item.enabled),
  );
  const enabledUnits = loadout.units.filter((unit) => unit.enabled);
  const units =
    hasUnitConfig && enabledUnits.every((unit) => unit.trait !== null)
      ? Object.freeze(enabledUnits)
      : Object.freeze([]);
  for (const general of generals) {
    if (!thresholdByFragment.has(general.unlockFragmentId)) {
      throw new DexConfigError(
        `missing drops_unlocks threshold for ${general.unlockFragmentId}`,
      );
    }
  }
  for (const item of equipment) {
    if (!thresholdByFragment.has(item.unlockFragmentId)) {
      throw new DexConfigError(
        `missing drops_unlocks threshold for ${item.unlockFragmentId}`,
      );
    }
  }

  return Object.freeze({
    loadout,
    progression,
    generals,
    equipment,
    units,
    drops: Object.freeze(drops),
    getGeneral(generalId: string) {
      return loadout.getGeneral(generalId);
    },
    getEquipment(equipmentId: string) {
      return loadout.getEquipment(equipmentId);
    },
    getUnit(unitId: string) {
      return loadout.getUnit(unitId);
    },
    getFragmentThreshold(fragmentId: string) {
      return thresholdByFragment.get(fragmentId) ?? null;
    },
  });
}

export interface DexFragmentProgress {
  readonly current: number;
  readonly threshold: number;
  readonly shown: number;
  readonly text: string;
  readonly progress: number;
  readonly overflow: number;
}

export function resolveDexState(
  owned: boolean,
  current: number,
  threshold: number,
): DexState {
  if (owned) return "owned";
  if (threshold > 0 && current >= threshold) return "unlockable";
  return "locked";
}

function fragmentProgress(
  save: DexSaveLike,
  fragmentId: string,
  threshold: number,
  owned: boolean,
): DexFragmentProgress {
  const raw = save.fragments?.[fragmentId];
  const current =
    typeof raw === "number" && Number.isFinite(raw)
      ? Math.max(0, Math.floor(raw))
      : 0;
  const shown = threshold > 0 ? Math.min(current, threshold) : current;
  const text = threshold > 0 ? `${shown}/${threshold}` : `${current}`;
  const progress =
    threshold > 0
      ? Math.max(0, Math.min(1, current / threshold))
      : owned
        ? 1
        : 0;
  return Object.freeze({
    current,
    threshold,
    shown,
    text,
    progress,
    overflow: Math.max(0, current - threshold),
  });
}

export interface DexEquipmentSlotInfo {
  readonly slot: LoadoutEquipmentSlot;
  readonly label: string;
  readonly equipmentId: string | null;
  readonly equipmentName: string;
  readonly effectText: string;
  readonly allowsEmpty: true;
  readonly isEmpty: boolean;
}

interface DexEntryBase {
  readonly kind: DexEntryKind;
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly tab: DexTab;
  readonly state: DexDisplayState;
  readonly stateLabel: string;
  readonly owned: boolean;
  readonly fragmentId: string | null;
  readonly fragmentCurrent: number | null;
  readonly fragmentThreshold: number | null;
  readonly fragmentText: string | null;
  readonly fragmentProgress: number | null;
  readonly fragmentOverflow: number | null;
  readonly fragmentCardText: string | null;
  readonly fragmentDetailText: string | null;
  readonly star: number | null;
  readonly maxStar: number | null;
  readonly starText: string | null;
  readonly subInfoText: string;
  readonly badgeText: string;
}

export interface DexGeneralEntry extends DexEntryBase {
  readonly kind: "general";
  readonly tab: "general";
  readonly state: DexState;
  readonly fragmentId: string;
  readonly fragmentCurrent: number;
  readonly fragmentThreshold: number;
  readonly fragmentText: string;
  readonly fragmentProgress: number;
  readonly fragmentOverflow: number;
  readonly fragmentCardText: string | null;
  readonly fragmentDetailText: string | null;
  readonly star: number;
  readonly maxStar: number;
  readonly starText: string;
  readonly general: LoadoutGeneral;
  readonly faction: string;
  readonly formationId: string;
  readonly formationName: string;
  readonly nameGlyphs: readonly string[];
  readonly weaponSlot: DexEquipmentSlotInfo;
  readonly armorSlot: DexEquipmentSlotInfo;
  readonly inLoadout: boolean;
}

export interface DexEquipmentEntry extends DexEntryBase {
  readonly kind: "equipment";
  readonly tab: "equipment";
  readonly state: DexState;
  readonly fragmentId: string;
  readonly fragmentCurrent: number;
  readonly fragmentThreshold: number;
  readonly fragmentText: string;
  readonly fragmentProgress: number;
  readonly fragmentOverflow: number;
  readonly fragmentCardText: string | null;
  readonly fragmentDetailText: string | null;
  readonly equipment: LoadoutEquipment;
  readonly slot: LoadoutEquipmentSlot;
  readonly slotLabel: string;
  readonly ownerGeneralId: string;
  readonly ownerGeneralName: string;
  readonly effectText: string;
  readonly equipped: boolean;
}

export interface DexUnitEntry extends DexEntryBase {
  readonly kind: "unit";
  readonly tab: "units";
  readonly state: "catalog";
  readonly unit: LoadoutUnit;
  readonly star: number;
  readonly maxStar: number;
  readonly starText: string;
  readonly roleLabel: string;
  readonly tagLabels: readonly string[];
  readonly tagsText: string;
  readonly summaryText: string;
  readonly traitName: string;
  readonly traitDescription: string;
}

export type DexEntry = DexGeneralEntry | DexEquipmentEntry | DexUnitEntry;

function firstGlyph(value: string): string {
  return Array.from(value)[0] ?? value;
}

function slotInfoForGeneral(
  catalog: DexCatalog,
  generalId: string,
  slot: LoadoutEquipmentSlot,
): DexEquipmentSlotInfo {
  const item =
    catalog.equipment.find(
      (candidate) =>
        candidate.slot === slot && candidate.allowedGeneralId === generalId,
    ) ?? null;
  return Object.freeze({
    slot,
    label: DEX_SLOT_LABELS[slot],
    equipmentId: item?.id ?? null,
    equipmentName: item?.name ?? DEX_ALLOW_EMPTY_LABEL,
    effectText: item?.effectText ?? "",
    allowsEmpty: true as const,
    isEmpty: item === null,
  });
}

function isEquipmentOwned(save: DexSaveLike, item: LoadoutEquipment): boolean {
  if (item.slot === "weapon") {
    return save.unlocked.weapons.includes(item.id);
  }
  return save.unlocked.armors.includes(item.id);
}

function thresholdFor(catalog: DexCatalog, fragmentId: string): number {
  const threshold = catalog.getFragmentThreshold(fragmentId);
  if (threshold === null) {
    throw new DexConfigError(
      `missing drops_unlocks threshold for ${fragmentId}`,
    );
  }
  return threshold;
}

function cardFragmentText(
  progress: DexFragmentProgress,
): string | null {
  if (progress.threshold <= 0) return null;
  if (progress.current >= progress.threshold) {
    return `${progress.shown}/${progress.threshold} 已满`;
  }
  return `${progress.shown}/${progress.threshold} · 还差 ${progress.threshold - progress.current} 片`;
}

function detailFragmentText(
  progress: DexFragmentProgress,
  state: DexState,
): string | null {
  if (progress.threshold <= 0) return null;
  if (progress.overflow > 0) {
    return `${progress.current}/${progress.threshold} · 多余 ${progress.overflow} 片保留`;
  }
  if (state === "locked") {
    return `${progress.shown}/${progress.threshold}`;
  }
  return `${progress.current}/${progress.threshold}`;
}

function isEquipmentEquipped(
  save: DexSaveLike,
  item: LoadoutEquipment,
): boolean {
  const map = save.loadout?.equipment_by_general;
  if (!map) return false;
  for (const state of Object.values(map)) {
    if (!state) continue;
    const value = item.slot === "weapon" ? state.weapon : state.armor;
    if (value === item.id) return true;
  }
  return false;
}

type DexCollectibleEntryBase = Omit<
  DexEntryBase,
  | "state"
  | "fragmentId"
  | "fragmentCurrent"
  | "fragmentThreshold"
  | "fragmentText"
  | "fragmentProgress"
  | "fragmentOverflow"
> & {
  readonly state: DexState;
  readonly fragmentId: string;
  readonly fragmentCurrent: number;
  readonly fragmentThreshold: number;
  readonly fragmentText: string;
  readonly fragmentProgress: number;
  readonly fragmentOverflow: number;
};

function baseEntry(
  kind: DexCollectibleKind,
  tab: DexTab,
  id: string,
  name: string,
  glyph: string,
  fragmentId: string,
  threshold: number,
  owned: boolean,
  progress: DexFragmentProgress,
  state: DexState,
  subInfoText: string,
  badgeText: string,
): DexCollectibleEntryBase {
  return {
    kind,
    id,
    name,
    glyph,
    tab,
    state,
    stateLabel: DEX_STATE_LABELS[state],
    owned,
    fragmentId,
    fragmentCurrent: progress.current,
    fragmentThreshold: threshold,
    fragmentText: progress.text,
    fragmentProgress: progress.progress,
    fragmentOverflow: progress.overflow,
    fragmentCardText: cardFragmentText(progress),
    fragmentDetailText: detailFragmentText(progress, state),
    star: null,
    maxStar: null,
    starText: null,
    subInfoText,
    badgeText,
  };
}

export function unitAttackIntervalText(intervalMs: number): string {
  const seconds = intervalMs / 1000;
  const text = Number.isInteger(seconds)
    ? String(seconds)
    : String(Math.round(seconds * 100) / 100);
  return `${text} 秒/次`;
}

function unitCardSummary(unit: LoadoutUnit): string {
  return `生命${unit.hp} · 攻${unit.attack} · 防${unit.defense}`;
}

export function buildDexEntries(
  catalog: DexCatalog,
  save: DexSaveLike,
): readonly DexEntry[] {
  const entries: DexEntry[] = [];
  const selectedGenerals = save.loadout?.selected_generals ?? [];
  for (const general of catalog.generals) {
    const threshold = thresholdFor(catalog, general.unlockFragmentId);
    const owned = save.unlocked.generals.includes(general.id);
    const progress = fragmentProgress(
      save,
      general.unlockFragmentId,
      threshold,
      owned,
    );
    const state = resolveDexState(owned, progress.current, threshold);
    const inLoadout = selectedGenerals.includes(general.id);
    const star = catalog.loadout.getGeneralStar(general.id, save);
    const badgeText =
      state === "owned"
        ? inLoadout
          ? "已拥有"
          : "已拥有 · 未上阵"
        : DEX_STATE_LABELS[state];
    const base = baseEntry(
      "general",
      "general",
      general.id,
      general.name,
      firstGlyph(general.name),
      general.unlockFragmentId,
      threshold,
      owned,
      progress,
      state,
      general.formationName,
      badgeText,
    );
    entries.push(
      Object.freeze({
        ...base,
        kind: "general",
        tab: "general",
        star: star.star,
        maxStar: star.maxStar,
        starText: star.text,
        general,
        faction: general.faction,
        formationId: general.formationId,
        formationName: general.formationName,
        nameGlyphs: general.nameGlyphs,
        weaponSlot: slotInfoForGeneral(catalog, general.id, "weapon"),
        armorSlot: slotInfoForGeneral(catalog, general.id, "armor"),
        inLoadout,
      }),
    );
  }
  for (const item of catalog.equipment) {
    const threshold = thresholdFor(catalog, item.unlockFragmentId);
    const owned = isEquipmentOwned(save, item);
    const progress = fragmentProgress(
      save,
      item.unlockFragmentId,
      threshold,
      owned,
    );
    const state = resolveDexState(owned, progress.current, threshold);
    const owner = catalog.getGeneral(item.allowedGeneralId);
    const ownerGeneralName = owner?.name ?? item.allowedGeneralId;
    const equipped = isEquipmentEquipped(save, item);
    const badgeText =
      state === "owned"
        ? equipped
          ? "已拥有 · 已装备"
          : "已拥有"
        : DEX_STATE_LABELS[state];
    const base = baseEntry(
      "equipment",
      "equipment",
      item.id,
      item.name,
      firstGlyph(item.name),
      item.unlockFragmentId,
      threshold,
      owned,
      progress,
      state,
      `${DEX_SLOT_LABELS[item.slot]} · ${ownerGeneralName}`,
      badgeText,
    );
    entries.push(
      Object.freeze({
        ...base,
        kind: "equipment",
        tab: "equipment",
        equipment: item,
        slot: item.slot,
        slotLabel: DEX_SLOT_LABELS[item.slot],
        ownerGeneralId: item.allowedGeneralId,
        ownerGeneralName,
        effectText: item.effectText,
        equipped,
      }),
    );
  }
  for (const unit of catalog.units) {
    const trait = unit.trait;
    if (!trait) continue;
    const star = catalog.loadout.getUnitStar(unit.id, save);
    const roleLabel = unitRoleLabel(unit.role);
    const tagLabels = unitDisplayTagLabels(unit.tags);
    const tagsText = tagLabels.join(" · ");
    entries.push(
      Object.freeze({
        kind: "unit",
        tab: "units",
        id: unit.id,
        name: unit.name,
        glyph: firstGlyph(unit.name),
        state: "catalog",
        stateLabel: DEX_CATALOG_STATE_LABEL,
        owned: false,
        fragmentId: null,
        fragmentCurrent: null,
        fragmentThreshold: null,
        fragmentText: null,
        fragmentProgress: null,
        fragmentOverflow: null,
        fragmentCardText: null,
        fragmentDetailText: null,
        star: star.star,
        maxStar: star.maxStar,
        starText: star.text,
        subInfoText: tagsText,
        badgeText: DEX_CATALOG_STATE_LABEL,
        unit,
        roleLabel,
        tagLabels,
        tagsText,
        summaryText: unitCardSummary(unit),
        traitName: trait.name,
        traitDescription: trait.description,
      }),
    );
  }
  return Object.freeze(entries);
}

export function getDexEntry(
  catalog: DexCatalog,
  save: DexSaveLike,
  kind: DexEntryKind,
  id: string,
): DexEntry | null {
  return (
    buildDexEntries(catalog, save).find(
      (entry) => entry.kind === kind && entry.id === id,
    ) ?? null
  );
}

export interface DexTabSummary {
  readonly id: DexTab;
  readonly label: string;
  readonly count: number;
  readonly ownedCount: number;
  readonly unlockableCount: number;
  readonly lockedCount: number;
}

export interface DexViewOptions {
  readonly statusFilter?: DexStatusFilter;
  readonly slotFilter?: DexSlotFilter;
  readonly sortMode?: DexSortMode;
}

export interface DexStatusFilterOption {
  readonly id: DexStatusFilter;
  readonly label: string;
  readonly count: number;
  readonly text: string;
  readonly selected: boolean;
}

export interface DexSlotFilterOption {
  readonly id: DexSlotFilter;
  readonly label: string;
  readonly selected: boolean;
}

export interface DexStatusCounts {
  readonly all: number;
  readonly unlockable: number;
  readonly locked: number;
  readonly owned: number;
}

export interface DexView {
  readonly tab: DexTab;
  readonly tabLabel: string;
  readonly entries: readonly DexEntry[];
  readonly tabEntries: readonly DexEntry[];
  readonly allEntries: readonly DexEntry[];
  readonly tabs: readonly DexTabSummary[];
  readonly collectionOwned: number;
  readonly collectionTotal: number;
  readonly collectionText: string;
  readonly hintText: string;
  readonly hasUnlockable: boolean;
  readonly hasLocked: boolean;
  readonly hasOwned: boolean;
  readonly allOwned: boolean;
  readonly isEmpty: boolean;
  readonly isFilteredEmpty: boolean;
  readonly statusFilter: DexStatusFilter;
  readonly slotFilter: DexSlotFilter;
  readonly sortMode: DexSortMode;
  readonly sortLabel: string;
  readonly showFilters: boolean;
  readonly showSlotFilter: boolean;
  readonly statusCounts: DexStatusCounts;
  readonly statusFilters: readonly DexStatusFilterOption[];
  readonly slotFilters: readonly DexSlotFilterOption[];
  readonly stateIds: readonly string[];
  readonly primaryStateId: string;
}

export function dexTabLabel(tab: DexTab): string {
  if (tab === "equipment") return "装备";
  if (tab === "units") return "士兵";
  return "武将";
}

export function dexSortLabel(mode: DexSortMode): string {
  return mode === "unlockable-first"
    ? DEX_SORT_UNLOCKABLE_LABEL
    : DEX_SORT_DEFAULT_LABEL;
}

function normalizeStatusFilter(
  value: DexStatusFilter | undefined,
): DexStatusFilter {
  return DEX_STATUS_FILTERS.some((option) => option.id === value)
    ? (value as DexStatusFilter)
    : "all";
}

function normalizeSlotFilter(value: DexSlotFilter | undefined): DexSlotFilter {
  return DEX_SLOT_FILTERS.some((option) => option.id === value)
    ? (value as DexSlotFilter)
    : "all";
}

function normalizeSortMode(value: DexSortMode | undefined): DexSortMode {
  return value === "unlockable-first" ? "unlockable-first" : "default";
}

function buildStatusFilters(
  counts: DexStatusCounts,
  selected: DexStatusFilter,
): readonly DexStatusFilterOption[] {
  return Object.freeze(
    DEX_STATUS_FILTERS.map((definition) =>
      Object.freeze({
        id: definition.id,
        label: definition.label,
        count: counts[definition.id],
        text: `${definition.label} ${counts[definition.id]}`,
        selected: definition.id === selected,
      }),
    ),
  );
}

function buildSlotFilters(
  selected: DexSlotFilter,
): readonly DexSlotFilterOption[] {
  return Object.freeze(
    DEX_SLOT_FILTERS.map((definition) =>
      Object.freeze({
        id: definition.id,
        label: definition.label,
        selected: definition.id === selected,
      }),
    ),
  );
}

const EMPTY_STATUS_COUNTS: DexStatusCounts = Object.freeze({
  all: 0,
  unlockable: 0,
  locked: 0,
  owned: 0,
});

export function createEmptyDexView(
  tab: DexTab = DEX_DEFAULT_TAB,
  hintText: string = DEX_EMPTY_TEXT,
): DexView {
  const tabs: DexTabSummary[] = DEX_TABS.map((definition) =>
    Object.freeze({
      id: definition.id,
      label: definition.label,
      count: 0,
      ownedCount: 0,
      unlockableCount: 0,
      lockedCount: 0,
    }),
  );
  return Object.freeze({
    tab,
    tabLabel: dexTabLabel(tab),
    entries: Object.freeze([]),
    tabEntries: Object.freeze([]),
    allEntries: Object.freeze([]),
    tabs: Object.freeze(tabs),
    collectionOwned: 0,
    collectionTotal: 0,
    collectionText: "收集 0/0",
    hintText,
    hasUnlockable: false,
    hasLocked: false,
    hasOwned: false,
    allOwned: false,
    isEmpty: true,
    isFilteredEmpty: false,
    statusFilter: "all",
    slotFilter: "all",
    sortMode: "default",
    sortLabel: DEX_SORT_DEFAULT_LABEL,
    showFilters: tab !== "units",
    showSlotFilter: tab === "equipment",
    statusCounts: EMPTY_STATUS_COUNTS,
    statusFilters: buildStatusFilters(EMPTY_STATUS_COUNTS, "all"),
    slotFilters: buildSlotFilters("all"),
    stateIds: Object.freeze([]),
    primaryStateId: "SCR03-D05",
  });
}

function buildDexHint(
  entries: readonly DexEntry[],
  tabEntries: readonly DexEntry[],
  statusFilter: DexStatusFilter,
  slotFilter: DexSlotFilter,
  tab: DexTab,
): string {
  if (tab === "units") {
    return entries.length === 0
      ? DEX_UNITS_EMPTY_TEXT
      : `共 ${entries.length} 个兵种 · 点卡片查看属性与特性`;
  }
  if (entries.length === 0) {
    return tabEntries.length === 0 ? DEX_EMPTY_TEXT : DEX_EMPTY_FILTER_TEXT;
  }
  const collectionEntries = entries.filter(
    (entry): entry is DexGeneralEntry | DexEquipmentEntry =>
      entry.kind !== "unit",
  );
  const unlockable = collectionEntries.filter(
    (entry) => entry.state === "unlockable",
  );
  if (unlockable.length > 0) {
    return `可解锁 ${unlockable.length} 项 · 点「解锁」或卡片看详情`;
  }
  const locked = collectionEntries.filter((entry) => entry.state === "locked");
  if (locked.length > 0) {
    let closest = locked[0];
    for (const entry of locked) {
      if (entry.fragmentProgress > closest.fragmentProgress) {
        closest = entry;
      }
    }
    if (closest.fragmentThreshold > 0) {
      const remaining = Math.max(
        0,
        closest.fragmentThreshold - closest.fragmentCurrent,
      );
      return `距解锁最近：${closest.name} ${closest.fragmentText}（还差 ${remaining} 片）`;
    }
    return `距解锁最近：${closest.name}`;
  }
  const filtered = statusFilter !== "all" || slotFilter !== "all";
  return filtered ? `已筛选：已拥有 ${entries.length} 项` : "本页已集齐";
}

export function buildDexView(
  catalog: DexCatalog,
  save: DexSaveLike,
  tab: DexTab = DEX_DEFAULT_TAB,
  options: DexViewOptions = {},
): DexView {
  const statusFilter = normalizeStatusFilter(options.statusFilter);
  const slotFilter = normalizeSlotFilter(options.slotFilter);
  const sortMode = normalizeSortMode(options.sortMode);
  const allEntries = buildDexEntries(catalog, save);
  const isUnitTab = tab === "units";
  const tabEntries = Object.freeze(
    allEntries.filter((entry) => entry.tab === tab),
  );
  const collectionEntries = allEntries.filter(
    (entry) => entry.kind !== "unit",
  );
  const statusCounts: DexStatusCounts = Object.freeze(
    isUnitTab
      ? EMPTY_STATUS_COUNTS
      : {
          all: tabEntries.length,
          unlockable: tabEntries.filter(
            (entry) => entry.state === "unlockable",
          ).length,
          locked: tabEntries.filter((entry) => entry.state === "locked")
            .length,
          owned: tabEntries.filter((entry) => entry.state === "owned").length,
        },
  );
  const filtered = isUnitTab
    ? tabEntries.map((entry, index) => ({ entry, index }))
    : tabEntries
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => {
          if (statusFilter !== "all" && entry.state !== statusFilter) {
            return false;
          }
          if (
            tab === "equipment" &&
            slotFilter !== "all" &&
            entry.kind === "equipment" &&
            entry.slot !== slotFilter
          ) {
            return false;
          }
          return true;
        });
  const rank: Readonly<Record<DexState, number>> = {
    unlockable: 0,
    locked: 1,
    owned: 2,
  };
  const sorted =
    !isUnitTab && sortMode === "unlockable-first"
      ? [...filtered].sort((left, right) => {
          const byState =
            rank[left.entry.state as DexState] -
            rank[right.entry.state as DexState];
          return byState !== 0 ? byState : left.index - right.index;
        })
      : filtered;
  const entries = Object.freeze(sorted.map(({ entry }) => entry));

  const tabs: DexTabSummary[] = DEX_TABS.map((definition) => {
    const items = allEntries.filter((entry) => entry.tab === definition.id);
    return Object.freeze({
      id: definition.id,
      label: definition.label,
      count: items.length,
      ownedCount: items.filter((entry) => entry.state === "owned").length,
      unlockableCount: items.filter((entry) => entry.state === "unlockable")
        .length,
      lockedCount: items.filter((entry) => entry.state === "locked").length,
    });
  });
  const collectionOwned = collectionEntries.filter(
    (entry) => entry.state === "owned",
  ).length;
  const collectionTotal = collectionEntries.length;
  const tabLabel = dexTabLabel(tab);
  const hasUnlockable = statusCounts.unlockable > 0;
  const hasLocked = statusCounts.locked > 0;
  const hasOwned = statusCounts.owned > 0;
  const allOwned =
    collectionTotal > 0 &&
    collectionEntries.every((entry) => entry.state === "owned");
  const isEmpty = tabEntries.length === 0;
  const isFilteredEmpty = !isEmpty && entries.length === 0;
  const filterActive =
    !isUnitTab &&
    (statusFilter !== "all" ||
      (tab === "equipment" && slotFilter !== "all") ||
      sortMode !== "default");
  const stateIds: string[] = [];
  if (DEX_TABS.length >= 2) stateIds.push("SCR03-D04");
  if (!isUnitTab) {
    if (hasLocked) stateIds.push("SCR03-D01");
    if (hasUnlockable) stateIds.push("SCR03-D02");
    if (hasOwned) stateIds.push("SCR03-D03");
    if (isEmpty || allOwned) stateIds.push("SCR03-D05");
    if (filterActive) stateIds.push("SCR03-D07");
    if (isFilteredEmpty) stateIds.push("SCR03-D08");
  } else if (isEmpty) {
    stateIds.push("SCR03-D05");
  }
  let primaryStateId = "SCR03-D03";
  if (isEmpty) primaryStateId = "SCR03-D05";
  else if (isUnitTab) primaryStateId = "SCR03-D04";
  else if (isFilteredEmpty) primaryStateId = "SCR03-D08";
  else if (allOwned) primaryStateId = "SCR03-D05";
  else if (hasUnlockable) primaryStateId = "SCR03-D02";
  else if (hasLocked) primaryStateId = "SCR03-D01";
  return Object.freeze({
    tab,
    tabLabel,
    entries,
    tabEntries,
    allEntries,
    tabs: Object.freeze(tabs),
    collectionOwned,
    collectionTotal,
    collectionText: `收集 ${collectionOwned}/${collectionTotal}`,
    hintText: buildDexHint(
      entries,
      tabEntries,
      statusFilter,
      slotFilter,
      tab,
    ),
    hasUnlockable,
    hasLocked,
    hasOwned,
    allOwned,
    isEmpty,
    isFilteredEmpty,
    statusFilter,
    slotFilter,
    sortMode,
    sortLabel: dexSortLabel(sortMode),
    showFilters: !isUnitTab,
    showSlotFilter: tab === "equipment",
    statusCounts,
    statusFilters: isUnitTab
      ? Object.freeze([])
      : buildStatusFilters(statusCounts, statusFilter),
    slotFilters:
      tab === "equipment"
        ? buildSlotFilters(slotFilter)
        : Object.freeze([]),
    stateIds: Object.freeze(stateIds),
    primaryStateId,
  });
}

export interface DexDetail {
  readonly entry: DexEntry;
  readonly state: DexDisplayState;
  readonly stateLabel: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly statusNote: string;
  readonly upgrade: StarUpgradeQuote | null;
  readonly canUnlock: boolean;
  readonly canGoToLoadout: boolean;
  readonly fragmentSummary: string | null;
}

function pushEquipmentSlotDetail(
  lines: string[],
  slot: DexEquipmentSlotInfo,
): void {
  if (slot.isEmpty) {
    lines.push(`${slot.label}：${DEX_ALLOW_EMPTY_LABEL}`);
    return;
  }
  lines.push(`${slot.label}：${slot.equipmentName}`);
  lines.push(`${slot.label}效果：${slot.effectText}`);
}

export function getDexDetail(
  catalog: DexCatalog,
  save: DexSaveLike,
  kind: DexEntryKind,
  id: string,
): DexDetail | null {
  const entry = getDexEntry(catalog, save, kind, id);
  if (!entry) return null;
  const lines: string[] = [];
  let statusNote = "";
  let upgrade: StarUpgradeQuote | null = null;
  if (entry.kind === "unit") {
    const unit = entry.unit;
    lines.push(`星级：${entry.starText} / ${entry.maxStar}★`);
    lines.push(`生命 ${unit.hp} · 攻击 ${unit.attack} · 防御 ${unit.defense}`);
    lines.push(
      `射程 ${unit.rangeValue} · 攻速 ${unitAttackIntervalText(unit.attackInterval)}`,
    );
    lines.push(
      `移速 ${unit.moveSpeed} · 粮耗 ${unit.foodSlot} · 攻墙 ${unit.wallDamagePct}%`,
    );
    lines.push(
      `标签：${entry.tagLabels.length > 0 ? entry.tagLabels.join(" · ") : "无"}`,
    );
    lines.push(`特性：${entry.traitName}`);
    lines.push(`说明：${entry.traitDescription}`);
    upgrade = buildStarUpgradeQuote(
      catalog.progression,
      "unit",
      entry.id,
      save.progression?.unit_stars?.[entry.id] ?? 0,
      save.progression?.tokens ?? 0,
    );
    statusNote = "只读兵种资料";
  } else if (entry.kind === "general") {
    lines.push(`星级：${entry.starText} / ${entry.maxStar}★`);
    if (entry.fragmentDetailText) {
      lines.push(`碎片进度：${entry.fragmentDetailText}`);
    }
    lines.push(`姓名配方：${entry.nameGlyphs.join("")}`);
    lines.push(`对应阵法：${entry.formationName}`);
    pushEquipmentSlotDetail(lines, entry.weaponSlot);
    pushEquipmentSlotDetail(lines, entry.armorSlot);
    upgrade = buildStarUpgradeQuote(
      catalog.progression,
      "general",
      entry.id,
      save.progression?.general_stars?.[entry.id] ?? 0,
      save.fragments?.[entry.fragmentId] ?? 0,
    );
    if (entry.state === "owned") {
      statusNote = entry.inLoadout
        ? "已拥有 · 已在阵容"
        : "已拥有 · 尚未上阵（可前往阵容调整）";
    } else if (entry.state === "unlockable") {
      statusNote = "碎片已满，解锁后加入可用列表";
    } else {
      const remaining = Math.max(
        0,
        entry.fragmentThreshold - entry.fragmentCurrent,
      );
      statusNote =
        entry.fragmentThreshold > 0
          ? `还需 ${remaining} 片碎片解锁`
          : "暂未解锁";
    }
  } else {
    if (entry.fragmentDetailText) {
      lines.push(`碎片进度 ${entry.fragmentDetailText}`);
    }
    lines.push(`类型 ${entry.slotLabel} · 归属 ${entry.ownerGeneralName}`);
    lines.push(`效果 ${entry.effectText}`);
    lines.push(`说明 解锁后可前往阵容为${entry.ownerGeneralName}装备；${DEX_ALLOW_EMPTY_LABEL}`);
    if (entry.state === "owned") {
      statusNote = `已拥有 · 可前往阵容为${entry.ownerGeneralName}装备`;
    } else if (entry.state === "unlockable") {
      statusNote = "碎片已满，解锁后加入可用列表";
    } else {
      const remaining = Math.max(
        0,
        entry.fragmentThreshold - entry.fragmentCurrent,
      );
      statusNote =
        entry.fragmentThreshold > 0
          ? `还需 ${remaining} 片碎片解锁`
          : "暂未解锁";
    }
  }
  return Object.freeze({
    entry,
    state: entry.state,
    stateLabel: entry.stateLabel,
    title: entry.name,
    lines: Object.freeze(lines),
    statusNote,
    upgrade,
    canUnlock: entry.kind !== "unit" && entry.state === "unlockable",
    canGoToLoadout: entry.kind !== "unit" && entry.state === "owned",
    fragmentSummary: entry.kind === "unit" ? null : entry.fragmentDetailText,
  });
}

export type DexUnlockCode = "ok" | "not_found" | "owned" | "not_unlockable";

export interface DexUnlockedLists {
  readonly generals: readonly string[];
  readonly weapons: readonly string[];
  readonly armors: readonly string[];
}

export type DexUnlockResult =
  | {
      readonly ok: true;
      readonly code: "ok";
      readonly kind: DexCollectibleKind;
      readonly id: string;
      readonly name: string;
      readonly message: string;
      readonly unlocked: DexUnlockedLists;
      readonly stateBefore: DexState;
    }
  | {
      readonly ok: false;
      readonly code: Exclude<DexUnlockCode, "ok">;
      readonly kind: DexCollectibleKind;
      readonly id: string;
      readonly message: string;
    };

export function unlockDexEntry(
  catalog: DexCatalog,
  save: DexSaveLike,
  kind: DexCollectibleKind,
  id: string,
): DexUnlockResult {
  const entry = getDexEntry(catalog, save, kind, id);
  if (!entry) {
    return Object.freeze({
      ok: false,
      code: "not_found",
      kind,
      id,
      message: `图鉴对象不存在：${id}`,
    });
  }
  if (entry.kind === "unit") {
    return Object.freeze({
      ok: false,
      code: "not_found",
      kind,
      id,
      message: `图鉴对象不存在：${id}`,
    });
  }
  if (entry.state === "owned") {
    return Object.freeze({
      ok: false,
      code: "owned",
      kind,
      id,
      message: `${entry.name}已拥有`,
    });
  }
  if (entry.state !== "unlockable") {
    return Object.freeze({
      ok: false,
      code: "not_unlockable",
      kind,
      id,
      message: `${entry.name}碎片未满（${entry.fragmentText}）`,
    });
  }
  const generals = [...save.unlocked.generals];
  const weapons = [...save.unlocked.weapons];
  const armors = [...save.unlocked.armors];
  if (entry.kind === "general") {
    if (!generals.includes(entry.id)) generals.push(entry.id);
  } else if (entry.equipment.slot === "weapon") {
    if (!weapons.includes(entry.id)) weapons.push(entry.id);
  } else {
    if (!armors.includes(entry.id)) armors.push(entry.id);
  }
  return Object.freeze({
    ok: true,
    code: "ok",
    kind,
    id,
    name: entry.name,
    message: `${entry.name}已加入可用列表`,
    unlocked: Object.freeze({
      generals: Object.freeze(generals),
      weapons: Object.freeze(weapons),
      armors: Object.freeze(armors),
    }),
    stateBefore: entry.state,
  });
}
