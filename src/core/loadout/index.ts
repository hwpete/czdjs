import { mirrorSlotOffset } from "../hex/index.ts";

export type LoadoutTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface LoadoutEquipmentState {
  weapon: string | null;
  armor: string | null;
}

export interface LoadoutState {
  selected_generals: string[];
  equipment_by_general: Record<string, LoadoutEquipmentState>;
  unit_pool: string[];
}

export interface LoadoutUnlockedLike {
  readonly generals: readonly string[];
  readonly weapons: readonly string[];
  readonly armors: readonly string[];
}

export interface LoadoutSaveLike {
  readonly fragments?: Readonly<Record<string, number>>;
  readonly unlocked: LoadoutUnlockedLike;
  readonly loadout?: LoadoutState;
  readonly progression?: LoadoutProgressionLike;
}

export interface LoadoutProgressionLike {
  readonly unit_stars?: Readonly<Record<string, number>>;
  readonly general_stars?: Readonly<Record<string, number>>;
}

export type LoadoutFaction = string;

export interface LoadoutFormationSlot {
  readonly slotIndex: number;
  readonly requiredUnitId: string | null;
  readonly requiredTag: string | null;
  readonly line: string;
  readonly offsetQ: number;
  readonly offsetR: number;
  readonly bonusType: string;
  readonly bonusValue: number;
}

export interface LoadoutFormation {
  readonly id: string;
  readonly name: string;
  readonly generalId: string;
  readonly sizeClass: string;
  readonly minTotal: number;
  readonly maxTotal: number;
  readonly maintainThreshold: number;
  readonly formingBonusType: string;
  readonly formingBonusValue: number;
  readonly bonusScope: string;
  readonly enabled: boolean;
  readonly slots: readonly LoadoutFormationSlot[];
  readonly bonusText: string;
}

export interface LoadoutGeneral {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly faction: LoadoutFaction;
  readonly formationId: string;
  readonly formationName: string;
  readonly hp: number;
  readonly attack: number;
  readonly defense: number;
  readonly rangeType: string;
  readonly rangeValue: number;
  readonly attackInterval: number;
  readonly moveSpeed: number;
  readonly foodSlot: number;
  readonly unlockFragmentId: string;
  readonly unlockThreshold: number;
  readonly enabled: boolean;
  readonly nameGlyphs: readonly string[];
  readonly formation: LoadoutFormation | null;
}

export interface LoadoutUnitTrait {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly tag: string | null;
  readonly paramA: number;
  readonly paramB: number;
  readonly description: string;
}

export interface LoadoutUnit {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly role: string;
  readonly rangeType: string;
  readonly rangeValue: number;
  readonly hp: number;
  readonly attack: number;
  readonly defense: number;
  readonly attackInterval: number;
  readonly moveSpeed: number;
  readonly costGold: number;
  readonly foodSlot: number;
  readonly wallDamagePct: number;
  readonly traitId: string;
  readonly trait: LoadoutUnitTrait | null;
  readonly tags: readonly string[];
  readonly enabled: boolean;
}

export type LoadoutEquipmentSlot = "weapon" | "armor";

export interface LoadoutEquipment {
  readonly id: string;
  readonly name: string;
  readonly slot: LoadoutEquipmentSlot;
  readonly effectType: string;
  readonly effectValue: number;
  readonly effectTag: string | null;
  readonly effectParam: number;
  readonly unlockFragmentId: string;
  readonly unlockThreshold: number;
  readonly allowedGeneralId: string;
  readonly stackRule: string;
  readonly enabled: boolean;
  readonly effectText: string;
}

export class LoadoutConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoadoutConfigError";
  }
}

export interface LoadoutCatalog {
  readonly maxSelectedGenerals: number;
  readonly formationJoinRadius: number;
  readonly unitPoolMin: number;
  readonly unitPoolMax: number;
  readonly generals: readonly LoadoutGeneral[];
  readonly equipment: readonly LoadoutEquipment[];
  readonly formations: readonly LoadoutFormation[];
  readonly units: readonly LoadoutUnit[];
  readonly unitMaxStar: number;
  readonly generalMaxStar: number;
  getGeneral(generalId: string): LoadoutGeneral | null;
  getFormation(formationId: string): LoadoutFormation | null;
  getEquipment(equipmentId: string): LoadoutEquipment | null;
  getUnit(unitId: string): LoadoutUnit | null;
  getUnitName(unitId: string): string;
  getUnitStar(unitId: string, save?: LoadoutSaveLike): LoadoutStar;
  getGeneralStar(generalId: string, save?: LoadoutSaveLike): LoadoutStar;
}

export interface LoadoutStar {
  readonly star: number;
  readonly maxStar: number;
  readonly text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRows(
  tables: LoadoutTableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new LoadoutConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new LoadoutConfigError(`${name} row ${index + 1} must be an object`);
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
    throw new LoadoutConfigError(`${context}.${field} must be a non-empty string`);
  }
  return value;
}

function optionalString(
  row: Record<string, unknown>,
  field: string,
): string | null {
  const value = row[field];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function requireNumber(
  row: Record<string, unknown>,
  field: string,
  context: string,
): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new LoadoutConfigError(`${context}.${field} must be a finite number`);
  }
  return value;
}

function requireBoolean(
  row: Record<string, unknown>,
  field: string,
  context: string,
): boolean {
  const value = row[field];
  if (typeof value !== "boolean") {
    throw new LoadoutConfigError(`${context}.${field} must be a boolean`);
  }
  return value;
}

function tableParamInt(
  tables: LoadoutTableRows,
  tableName: string,
  key: string,
  fallback: number,
): number {
  const rows = tables[tableName];
  if (!Array.isArray(rows)) return fallback;
  for (const row of rows) {
    if (row.key === key && typeof row.value === "number") {
      if (!Number.isSafeInteger(row.value)) {
        throw new LoadoutConfigError(`${tableName}.${key} must be an integer`);
      }
      return row.value;
    }
  }
  return fallback;
}

function paramNumber(
  tables: LoadoutTableRows,
  key: string,
  fallback: number,
): number {
  const rows = requireRows(tables, "mode_params");
  for (const row of rows) {
    if (row.key === key && typeof row.value === "number") {
      return row.value;
    }
  }
  return fallback;
}

function optionalRows(
  tables: LoadoutTableRows,
  name: string,
): readonly Record<string, unknown>[] {
  if (tables[name] === undefined) return Object.freeze([]);
  return requireRows(tables, name);
}

function progressionMaxStar(
  tables: LoadoutTableRows,
  name: "unit_progression" | "general_progression",
): number {
  const rows = optionalRows(tables, name);
  let maximum = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const star = requireNumber(
      rows[index],
      "star",
      `${name}[${index}]`,
    );
    if (!Number.isSafeInteger(star) || star < 0 || star > 5) {
      throw new LoadoutConfigError(
        `${name}[${index}].star must be an integer in [0, 5]`,
      );
    }
    if (star > maximum) maximum = star;
  }
  return maximum;
}

// Frozen config v2.0 has no faction column. These three display labels follow
// the approved UI wireframe; unknown additions fall back to 未定 instead of
// inventing a faction. Faction is presentational only and must move into
// `generals` config when new generals are added.
export const GENERAL_FACTION_DISPLAY: Readonly<Record<string, string>> =
  Object.freeze({
    gen_guanyu: "蜀",
    gen_zhangfei: "蜀",
    gen_zhugeliang: "蜀",
  });
export const UNKNOWN_GENERAL_FACTION = "未定";
export const LOADOUT_FACTION_FILTERS = Object.freeze([
  "全部",
  "蜀",
  "魏",
  "吴",
  "群",
] as const);

function factionForGeneral(generalId: string, row?: Record<string, unknown>): string {
  const raw = row && typeof row.faction === "string" ? row.faction : null;
  if (raw === "shu") return "蜀";
  if (raw === "wei") return "魏";
  if (raw === "wu") return "吴";
  return GENERAL_FACTION_DISPLAY[generalId] ?? UNKNOWN_GENERAL_FACTION;
}

function unitShortName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length > 2 && trimmed.endsWith("兵")) {
    return trimmed.slice(0, -1);
  }
  return trimmed;
}

function statLabel(bonusType: string): string {
  if (bonusType === "hp") return "生命上限";
  if (bonusType === "attack") return "攻击";
  return bonusType;
}

function percentText(bonusValue: number): string {
  const percent = bonusValue / 10;
  if (Number.isInteger(percent)) {
    return `${percent}%`;
  }
  return `${Math.round(percent * 10) / 10}%`;
}

function lineLabel(line: string): string {
  if (line === "front") return "前排";
  if (line === "back") return "后排";
  if (line === "mid" || line === "middle") return "中排";
  return line;
}

function joinChinese(items: readonly string[]): string {
  if (items.length <= 1) {
    return items[0] ?? "";
  }
  return `${items.slice(0, -1).join("、")}和${items[items.length - 1]}`;
}

function buildBonusText(
  slots: readonly LoadoutFormationSlot[],
  unitsById: ReadonlyMap<string, string>,
  generalName: string,
  formingBonusType = "hp",
  formingBonusValue = 0,
): string {
  const sorted = [...slots].sort((left, right) => left.slotIndex - right.slotIndex);
  const groups = new Map<
    string,
    {
      bonusType: string;
      bonusValue: number;
      slots: LoadoutFormationSlot[];
    }
  >();
  for (const slot of sorted) {
    const key = `${slot.bonusType}:${slot.bonusValue}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        bonusType: slot.bonusType,
        bonusValue: slot.bonusValue,
        slots: [],
      };
      groups.set(key, group);
    }
    group.slots.push(slot);
  }
  const phrases: string[] = [];
  const orderedGroups = [...groups.values()].sort((left, right) => {
    if (left.bonusType === right.bonusType) return 0;
    if (left.bonusType === "hp") return -1;
    if (right.bonusType === "hp") return 1;
    return 0;
  });
  for (const group of orderedGroups) {
    const stat = statLabel(group.bonusType);
    const pct = `+${percentText(group.bonusValue)}`;
    if (group.slots.length === sorted.length) {
      phrases.push(`本阵成员${stat} ${pct}`);
      continue;
    }
    const indices = new Set(group.slots.map((slot) => slot.slotIndex));
    const lines = new Set(group.slots.map((slot) => slot.line));
    const lineSlots = sorted.filter(
      (slot) => lines.size === 1 && slot.line === group.slots[0].line,
    );
    const coversWholeLine =
      lines.size === 1 &&
      lineSlots.length > 0 &&
      lineSlots.every((slot) => indices.has(slot.slotIndex));
    const hasGeneral = group.slots.some(
      (slot) => slot.requiredUnitId === "@general",
    );
    const typeLabels: string[] = [];
    for (const slot of group.slots) {
      const label =
        slot.requiredUnitId === "@general"
          ? "武将"
          : slot.requiredUnitId !== null
            ? unitShortName(unitsById.get(slot.requiredUnitId) ?? slot.requiredUnitId)
            : unitTagLabel(slot.requiredTag);
      if (!typeLabels.includes(label)) {
        typeLabels.push(label);
      }
    }
    if (coversWholeLine && !hasGeneral && typeLabels.length === 1) {
      const lineText = lineLabel(group.slots[0].line);
      const typeText = typeLabels[0] === lineText ? "" : typeLabels[0];
      phrases.push(`${lineText}${typeText}${stat} ${pct}`);
      continue;
    }
    if (coversWholeLine && hasGeneral) {
      phrases.push(`${lineLabel(group.slots[0].line)}${stat} ${pct}`);
      continue;
    }
    if (hasGeneral || typeLabels.length > 1) {
      phrases.push(`${joinChinese(typeLabels)}${stat} ${pct}`);
      continue;
    }
    if (typeLabels.length === 1) {
      phrases.push(`${typeLabels[0]}${stat} ${pct}`);
      continue;
    }
    phrases.push(`${stat} ${pct}`);
  }
  const aura =
    formingBonusValue > 0
      ? `；成阵光环：全体${statLabel(formingBonusType)} +${percentText(formingBonusValue)}`
      : "";
  return `${phrases.join("；")}${aura}`;
}

export function unitTagLabel(tag: string | null): string {
  if (tag === "front") return "前排";
  if (tag === "back") return "后排";
  if (tag === "melee") return "近战";
  if (tag === "ranged") return "远程";
  if (tag === "shield") return "盾兵";
  if (tag === "cavalry") return "骑兵";
  if (tag === "pierce") return "穿刺";
  if (tag === "flank") return "侧翼";
  if (tag === "siege") return "攻城";
  return tag ?? "";
}

export function unitRoleLabel(role: string): string {
  if (role === "melee") return "近战";
  if (role === "ranged") return "远程";
  return role;
}

export function unitDisplayTagLabels(
  tags: readonly string[],
): readonly string[] {
  const labels: string[] = [];
  if (tags.includes("front")) labels.push("前排");
  else if (tags.includes("back")) labels.push("后排");
  if (tags.includes("melee")) labels.push("近战");
  else if (tags.includes("ranged")) labels.push("远程");
  return Object.freeze(labels);
}

export function formatUnitTraitDescription(
  trait: Pick<LoadoutUnitTrait, "kind" | "tag" | "paramA" | "paramB">,
): string {
  const tag = unitTagLabel(trait.tag);
  switch (trait.kind) {
    case "ranged_damage_reduce_pct":
      return `受到远程单位伤害 -${trait.paramA}%`;
    case "melee_damage_reduce_pct":
      return `受到近战单位伤害 -${trait.paramA}%`;
    case "bonus_vs_tag_pct":
      return `对${tag}单位伤害 +${trait.paramA}%`;
    case "defense_ignore_pct":
      return `攻击时无视目标 ${trait.paramA}% 防御`;
    case "bonus_at_min_range_pct":
      return `距离 ≥${trait.paramA} 时伤害 +${trait.paramB}%`;
    case "consecutive_hit_pct":
      return `连续攻击同一目标最多累计 ${trait.paramB} 层，每层伤害 +${trait.paramA}%`;
    case "backline_charge":
      return `优先攻击${tag}目标；移动 ≥${trait.paramA} 格后下次对其伤害 +${trait.paramB}%`;
    case "shock_charge":
      return `移动 ≥${trait.paramA} 格后下次攻击对${tag}目标伤害 +${trait.paramB}%`;
    case "damage_cap_max_hp_pct":
      return `单次受到伤害不超过最大生命的 ${trait.paramA}%`;
    default: {
      const tagPart = trait.tag ? `/${trait.tag}` : "";
      const paramPart =
        trait.paramB !== 0
          ? `${trait.paramA}/${trait.paramB}`
          : String(trait.paramA);
      return `${trait.kind}${tagPart}（${paramPart}）`;
    }
  }
}

export function formatStarText(star: number): string {
  return `${star}★`;
}

export function resolveProgressionStar(
  raw: unknown,
  maxStar: number,
): LoadoutStar {
  const maximum = Number.isFinite(maxStar)
    ? Math.max(0, Math.floor(maxStar))
    : 0;
  const value =
    typeof raw === "number" && Number.isFinite(raw)
      ? Math.max(0, Math.min(maximum, Math.floor(raw)))
      : 0;
  return Object.freeze({
    star: value,
    maxStar: maximum,
    text: formatStarText(value),
  });
}

function effectText(
  effectType: string,
  effectValue: number,
  effectTag: string | null = null,
  effectParam = 0,
): string {
  const pct = percentText(effectValue);
  switch (effectType) {
    case "execute_bonus_pct":
      return `斩杀：目标HP≤${effectParam}% 伤害 +${pct}`;
    case "bonus_vs_tag_pct":
      return `克制：对${unitTagLabel(effectTag)}伤害 +${pct}`;
    case "first_hit_bonus_pct":
      return `先手：首次攻击 +${pct}`;
    case "on_kill_heal_pct":
      return `回气：击杀回复 ${pct} 生命`;
    case "move_charge_bonus_pct":
      return `突进：移动≥${effectParam}格后下次攻击 +${pct}`;
    case "on_kill_next_attack_pct":
      return `追击：击杀后下次攻击 +${pct}`;
    case "bonus_at_min_range_pct":
      return `远射：距离≥${effectParam} 伤害 +${pct}`;
    case "wall_bonus_pct":
      return `火攻：对墙伤害 +${pct}`;
    case "last_stand_once":
      return `不屈：首次致命保留 ${effectParam} HP`;
    case "reduce_from_tag_pct":
      return `减伤：受${unitTagLabel(effectTag)}伤害 -${pct}`;
    case "damage_cap_max_hp_pct":
      return `铁壁：单次受伤≤${pct} 最大生命`;
    case "first_hit_reduce_pct":
      return `首御：首次受伤 -${pct}`;
    default:
      return `${effectType} ${pct}`;
  }
}

export function createLoadoutCatalog(tables: LoadoutTableRows): LoadoutCatalog {
  const unitRows = requireRows(tables, "units");
  const generalRows = requireRows(tables, "generals");
  const formationRows = requireRows(tables, "formations");
  const slotRows = requireRows(tables, "formation_slots");
  const equipmentRows = requireRows(tables, "equipment");
  const dropRows = requireRows(tables, "drops_unlocks");
  const characterRows = requireRows(tables, "characters");
  const unitTraitRows = optionalRows(tables, "unit_traits");
  const unitMaxStar = progressionMaxStar(tables, "unit_progression");
  const generalMaxStar = progressionMaxStar(tables, "general_progression");

  const unitTraitById = new Map<string, LoadoutUnitTrait>();
  for (const row of unitTraitRows) {
    const id = requireString(row, "id", "unit_traits");
    const name = requireString(row, "name", `unit_traits[${id}]`);
    const kind = requireString(row, "kind", `unit_traits[${id}]`);
    const tag = optionalString(row, "tag");
    const paramA = requireNumber(row, "param_a", `unit_traits[${id}]`);
    const paramB = requireNumber(row, "param_b", `unit_traits[${id}]`);
    unitTraitById.set(
      id,
      Object.freeze({
        id,
        name,
        kind,
        tag,
        paramA,
        paramB,
        description: formatUnitTraitDescription({
          kind,
          tag,
          paramA,
          paramB,
        }),
      }),
    );
  }

  const unitGlyphByUnitId = new Map<string, string>();
  for (const row of characterRows) {
    if (row.char_type !== "unit") continue;
    const unitId = optionalString(row, "unit_id");
    const glyph = optionalString(row, "glyph");
    if (unitId !== null && glyph !== null && !unitGlyphByUnitId.has(unitId)) {
      unitGlyphByUnitId.set(unitId, Array.from(glyph)[0] ?? glyph);
    }
  }
  const units: LoadoutUnit[] = [];
  const unitsById = new Map<string, string>();
  for (const row of unitRows) {
    const id = requireString(row, "id", "units");
    const name = requireString(row, "name", `units[${id}]`);
    unitsById.set(id, name);
    const traitId = requireString(row, "trait_id", `units[${id}]`);
    const tags = Array.isArray(row.tags)
      ? row.tags.filter((tag): tag is string => typeof tag === "string")
      : [];
    units.push(
      Object.freeze({
        id,
        name,
        glyph: unitGlyphByUnitId.get(id) ?? Array.from(name)[0] ?? name,
        role: requireString(row, "role", `units[${id}]`),
        rangeType: requireString(row, "range_type", `units[${id}]`),
        rangeValue: requireNumber(row, "range_value", `units[${id}]`),
        hp: requireNumber(row, "hp", `units[${id}]`),
        attack: requireNumber(row, "attack", `units[${id}]`),
        defense: requireNumber(row, "defense", `units[${id}]`),
        attackInterval: requireNumber(row, "attack_interval", `units[${id}]`),
        moveSpeed: requireNumber(row, "move_speed", `units[${id}]`),
        costGold: requireNumber(row, "cost_gold", `units[${id}]`),
        foodSlot: requireNumber(row, "food_slot", `units[${id}]`),
        wallDamagePct: requireNumber(
          row,
          "wall_damage_pct",
          `units[${id}]`,
        ),
        traitId,
        trait: unitTraitById.get(traitId) ?? null,
        tags: Object.freeze(tags),
        enabled: requireBoolean(row, "enabled", `units[${id}]`),
      }),
    );
  }

  const thresholds = new Map<string, number>();
  for (const row of dropRows) {
    const fragmentId = requireString(row, "fragment_id", "drops_unlocks");
    const threshold = requireNumber(row, "unlock_threshold", `drops_unlocks[${fragmentId}]`);
    thresholds.set(fragmentId, threshold);
  }

  const generalNames = new Map<string, string>();
  for (const row of generalRows) {
    const id = requireString(row, "id", "generals");
    generalNames.set(id, requireString(row, "name", `generals[${id}]`));
  }

  const formationById = new Map<string, LoadoutFormation>();
  const slotsByFormation = new Map<string, LoadoutFormationSlot[]>();
  for (const row of slotRows) {
    const formationId = requireString(row, "formation_id", "formation_slots");
    const slot: LoadoutFormationSlot = Object.freeze({
      slotIndex: requireNumber(row, "slot_index", `formation_slots[${formationId}]`),
      requiredUnitId: optionalString(row, "required_unit_id"),
      requiredTag: optionalString(row, "required_tag"),
      line: requireString(row, "line", `formation_slots[${formationId}]`),
      offsetQ: requireNumber(row, "offset_q", `formation_slots[${formationId}]`),
      offsetR: requireNumber(row, "offset_r", `formation_slots[${formationId}]`),
      bonusType: requireString(row, "bonus_type", `formation_slots[${formationId}]`),
      bonusValue: requireNumber(row, "bonus_value", `formation_slots[${formationId}]`),
    });
    const list = slotsByFormation.get(formationId) ?? [];
    list.push(slot);
    slotsByFormation.set(formationId, list);
  }
  for (const row of formationRows) {
    const id = requireString(row, "id", "formations");
    const generalId = requireString(row, "general_id", `formations[${id}]`);
    const slots = Object.freeze(
      [...(slotsByFormation.get(id) ?? [])].sort(
        (left, right) => left.slotIndex - right.slotIndex,
      ),
    );
    const generalName = generalNames.get(generalId) ?? generalId;
    const formation: LoadoutFormation = Object.freeze({
      id,
      name: requireString(row, "name", `formations[${id}]`),
      generalId,
      sizeClass: requireString(row, "size_class", `formations[${id}]`),
      minTotal: requireNumber(row, "min_total", `formations[${id}]`),
      maxTotal: requireNumber(row, "max_total", `formations[${id}]`),
      maintainThreshold: requireNumber(row, "maintain_threshold", `formations[${id}]`),
      formingBonusType: typeof row.forming_bonus_type === "string" ? row.forming_bonus_type : "hp",
      formingBonusValue: typeof row.forming_bonus_value === "number" ? row.forming_bonus_value : 0,
      bonusScope: requireString(row, "bonus_scope", `formations[${id}]`),
      enabled: requireBoolean(row, "enabled", `formations[${id}]`),
      slots,
      bonusText: buildBonusText(slots, unitsById, generalName, typeof row.forming_bonus_type === "string" ? row.forming_bonus_type : "hp", typeof row.forming_bonus_value === "number" ? row.forming_bonus_value : 0),
    });
    formationById.set(id, formation);
  }

  const charGlyphById = new Map<string, string>();
  for (const row of characterRows) {
    const cid = requireString(row, "id", "characters");
    charGlyphById.set(cid, requireString(row, "glyph", `characters[${cid}]`));
  }
  const nameGlyphEntries = new Map<
    string,
    Array<{ readonly glyph: string; readonly slot: number }>
  >();
  const recipeRows = Array.isArray(tables.name_recipes) ? tables.name_recipes : [];
  for (const row of recipeRows) {
    const generalId = requireString(row, "general_id", "name_recipes");
    const charId = requireString(row, "char_id", `name_recipes[${generalId}]`);
    const glyph = charGlyphById.get(charId);
    if (!glyph) continue;
    const slot = typeof row.char_slot === "number" ? row.char_slot : 0;
    const list = nameGlyphEntries.get(generalId) ?? [];
    list.push({ glyph, slot });
    nameGlyphEntries.set(generalId, list);
  }
  const glyphLists = new Map<string, readonly string[]>();
  for (const [generalId, entries] of nameGlyphEntries) {
    const resolved = entries
      .slice()
      .sort((left, right) => left.slot - right.slot)
      .map((entry) => entry.glyph);
    glyphLists.set(generalId, Object.freeze(resolved));
  }

  const generals: LoadoutGeneral[] = [];
  for (const row of generalRows) {
    const id = requireString(row, "id", "generals");
    const formationId = requireString(row, "formation_id", `generals[${id}]`);
    const formation = formationById.get(formationId) ?? null;
    const unlockFragmentId = requireString(
      row,
      "unlock_fragment_id",
      `generals[${id}]`,
    );
    const name = requireString(row, "name", `generals[${id}]`);
    generals.push(
      Object.freeze({
        id,
        name,
        glyph: Array.from(name)[0] ?? name,
        faction: factionForGeneral(id, row),
        formationId,
        formationName: formation?.name ?? formationId,
        hp: requireNumber(row, "hp", `generals[${id}]`),
        attack: requireNumber(row, "attack", `generals[${id}]`),
        defense: requireNumber(row, "defense", `generals[${id}]`),
        rangeType: requireString(row, "range_type", `generals[${id}]`),
        rangeValue: requireNumber(row, "range_value", `generals[${id}]`),
        attackInterval: requireNumber(row, "attack_interval", `generals[${id}]`),
        moveSpeed: requireNumber(row, "move_speed", `generals[${id}]`),
        foodSlot: requireNumber(row, "food_slot", `generals[${id}]`),
        unlockFragmentId,
        unlockThreshold: thresholds.get(unlockFragmentId) ?? 0,
        enabled: requireBoolean(row, "enabled", `generals[${id}]`),
        nameGlyphs: glyphLists.get(id) ?? Object.freeze(Array.from(name)),
        formation,
      }),
    );
  }

  const equipment: LoadoutEquipment[] = [];
  for (const row of equipmentRows) {
    const id = requireString(row, "id", "equipment");
    const slotValue = requireString(row, "slot", `equipment[${id}]`);
    if (slotValue !== "weapon" && slotValue !== "armor") {
      throw new LoadoutConfigError(`equipment[${id}].slot must be weapon or armor`);
    }
    const unlockFragmentId = requireString(
      row,
      "unlock_fragment_id",
      `equipment[${id}]`,
    );
    const effectType = requireString(row, "effect_type", `equipment[${id}]`);
    const effectValue = requireNumber(row, "effect_value", `equipment[${id}]`);
    const effectTag = optionalString(row, "effect_tag");
    const effectParam = typeof row.effect_param === "number" ? row.effect_param : 0;
    equipment.push(
      Object.freeze({
        id,
        name: requireString(row, "name", `equipment[${id}]`),
        slot: slotValue,
        effectType,
        effectValue,
        effectTag,
        effectParam,
        unlockFragmentId,
        unlockThreshold: thresholds.get(unlockFragmentId) ?? 0,
        allowedGeneralId: requireString(
          row,
          "allowed_general_id",
          `equipment[${id}]`,
        ),
        stackRule: requireString(row, "stack_rule", `equipment[${id}]`),
        enabled: requireBoolean(row, "enabled", `equipment[${id}]`),
        effectText: effectText(effectType, effectValue, effectTag, effectParam),
      }),
    );
  }

  const generalById = new Map(generals.map((general) => [general.id, general]));
  const equipmentById = new Map(equipment.map((item) => [item.id, item]));
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const unitPoolMin = tableParamInt(tables, "barracks", "unit_pool_min", 6);
  const unitPoolMax = tableParamInt(tables, "barracks", "unit_pool_max", 6);
  const enabledUnitCount = units.filter((unit) => unit.enabled).length;
  if (
    unitPoolMin < 1 ||
    unitPoolMax < unitPoolMin ||
    (enabledUnitCount > 0 && unitPoolMax > enabledUnitCount)
  ) {
    throw new LoadoutConfigError(
      `barracks.unit_pool_min/max must satisfy 1 <= min <= max <= ${enabledUnitCount}`,
    );
  }
  return Object.freeze({
    maxSelectedGenerals: Math.max(
      1,
      Math.floor(paramNumber(tables, "max_selected_generals", 3)),
    ),
    formationJoinRadius: paramNumber(tables, "formation_join_radius", 3),
    unitPoolMin,
    unitPoolMax,
    generals: Object.freeze(generals),
    equipment: Object.freeze(equipment),
    formations: Object.freeze([...formationById.values()]),
    units: Object.freeze(units),
    unitMaxStar,
    generalMaxStar,
    getGeneral(generalId: string) {
      return generalById.get(generalId) ?? null;
    },
    getFormation(formationId: string) {
      return formationById.get(formationId) ?? null;
    },
    getEquipment(equipmentId: string) {
      return equipmentById.get(equipmentId) ?? null;
    },
    getUnit(unitId: string) {
      return unitById.get(unitId) ?? null;
    },
    getUnitName(unitId: string) {
      return unitsById.get(unitId) ?? unitId;
    },
    getUnitStar(unitId: string, save?: LoadoutSaveLike) {
      return resolveProgressionStar(
        save?.progression?.unit_stars?.[unitId],
        unitMaxStar,
      );
    },
    getGeneralStar(generalId: string, save?: LoadoutSaveLike) {
      return resolveProgressionStar(
        save?.progression?.general_stars?.[generalId],
        generalMaxStar,
      );
    },
  });
}

export type LoadoutIssueCode =
  | "no_generals"
  | "duplicate_general"
  | "general_not_found"
  | "general_disabled"
  | "general_locked"
  | "too_many_generals"
  | "equipment_not_found"
  | "equipment_disabled"
  | "equipment_slot_mismatch"
  | "equipment_wrong_general"
  | "equipment_locked"
  | "equipment_duplicate"
  | "unit_pool_too_few"
  | "unit_pool_too_many"
  | "unit_pool_duplicate"
  | "unit_not_found"
  | "unit_disabled";

export interface LoadoutIssue {
  readonly code: LoadoutIssueCode;
  readonly message: string;
  readonly generalId?: string;
  readonly unitId?: string;
  readonly equipmentId?: string;
  readonly slot?: LoadoutEquipmentSlot | "selected_generals" | "unit_pool";
}

export interface LoadoutValidation {
  readonly ok: boolean;
  readonly canStart: boolean;
  readonly selectedCount: number;
  readonly maxSelected: number;
  readonly missingSlots: number;
  readonly incomplete: boolean;
  readonly selectedGeneralIds: readonly string[];
  readonly issues: readonly LoadoutIssue[];
}

export function equipmentFragmentProgress(
  save: LoadoutSaveLike,
  equipment: LoadoutEquipment,
): { readonly current: number; readonly threshold: number; readonly text: string } {
  const current = save.fragments?.[equipment.unlockFragmentId] ?? 0;
  const threshold = equipment.unlockThreshold;
  const shown = threshold > 0 ? Math.min(current, threshold) : current;
  return Object.freeze({
    current,
    threshold,
    text: threshold > 0 ? `${shown}/${threshold}` : `${current}`,
  });
}

export function generalFragmentProgress(
  save: LoadoutSaveLike,
  general: LoadoutGeneral,
): { readonly current: number; readonly threshold: number; readonly text: string } {
  const current = save.fragments?.[general.unlockFragmentId] ?? 0;
  const threshold = general.unlockThreshold;
  const shown = threshold > 0 ? Math.min(current, threshold) : current;
  return Object.freeze({
    current,
    threshold,
    text: threshold > 0 ? `${shown}/${threshold}` : `${current}`,
  });
}

function isEquipmentUnlocked(
  save: LoadoutSaveLike,
  equipment: LoadoutEquipment,
): boolean {
  if (equipment.slot === "weapon") {
    return save.unlocked.weapons.includes(equipment.id);
  }
  return save.unlocked.armors.includes(equipment.id);
}

function validateEquipmentEntry(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  generalId: string,
  slot: LoadoutEquipmentSlot,
  equipmentId: string,
  usedEquipment: Map<string, string>,
  issues: LoadoutIssue[],
): void {
  const equipment = catalog.getEquipment(equipmentId);
  if (!equipment) {
    issues.push({
      code: "equipment_not_found",
      message: `装备不存在：${equipmentId}`,
      generalId,
      equipmentId,
      slot,
    });
    return;
  }
  if (!equipment.enabled) {
    issues.push({
      code: "equipment_disabled",
      message: `装备不可用：${equipment.name}`,
      generalId,
      equipmentId,
      slot,
    });
  }
  if (equipment.slot !== slot) {
    issues.push({
      code: "equipment_slot_mismatch",
      message: `装备栏位不符：${equipment.name} 不能放入${slot === "weapon" ? "武器" : "盔甲"}栏`,
      generalId,
      equipmentId,
      slot,
    });
  }
  if (equipment.allowedGeneralId !== generalId) {
    const owner = catalog.getGeneral(equipment.allowedGeneralId);
    issues.push({
      code: "equipment_wrong_general",
      message: `装备不可跨将：${equipment.name} 仅限${owner?.name ?? equipment.allowedGeneralId}`,
      generalId,
      equipmentId,
      slot,
    });
  }
  if (!isEquipmentUnlocked(save, equipment)) {
    const progress = equipmentFragmentProgress(save, equipment);
    issues.push({
      code: "equipment_locked",
      message: `装备未解锁：${equipment.name}（碎片 ${progress.text}）`,
      generalId,
      equipmentId,
      slot,
    });
  }
  const previousOwner = usedEquipment.get(equipmentId);
  if (previousOwner !== undefined) {
    issues.push({
      code: "equipment_duplicate",
      message: `同一件装备不可共用：${equipment.name}（${catalog.getGeneral(previousOwner)?.name ?? previousOwner} 已装备）`,
      generalId,
      equipmentId,
      slot,
    });
  } else {
    usedEquipment.set(equipmentId, generalId);
  }
}

export function defaultUnitPoolIds(catalog: LoadoutCatalog): readonly string[] {
  return Object.freeze(
    catalog.units
      .filter((unit) => unit.enabled)
      .map((unit) => unit.id)
      .slice(0, catalog.unitPoolMin),
  );
}

export function effectiveUnitPoolIds(
  catalog: LoadoutCatalog,
  unitPool: readonly string[] = [],
): readonly string[] {
  const source = unitPool.length > 0 ? unitPool : defaultUnitPoolIds(catalog);
  const selected = new Set(source);
  return Object.freeze(
    catalog.units
      .filter((unit) => unit.enabled && selected.has(unit.id))
      .map((unit) => unit.id),
  );
}

export function unitPoolSummary(
  catalog: LoadoutCatalog,
  unitPool: readonly string[] = [],
): string {
  return `${unitPool.length}/${catalog.unitPoolMax}`;
}

export function validateUnitPool(
  catalog: LoadoutCatalog,
  unitPool: readonly string[],
): readonly LoadoutIssue[] {
  const issues: LoadoutIssue[] = [];
  if (unitPool.length < catalog.unitPoolMin) {
    issues.push({
      code: "unit_pool_too_few",
      message:
        catalog.unitPoolMin === catalog.unitPoolMax
          ? `兵种池必须选择 ${catalog.unitPoolMin} 个兵种（当前 ${unitPool.length}）`
          : `兵种池至少选择 ${catalog.unitPoolMin} 个兵种（当前 ${unitPool.length}）`,
      slot: "unit_pool",
    });
  }
  if (unitPool.length > catalog.unitPoolMax) {
    issues.push({
      code: "unit_pool_too_many",
      message: `兵种池最多选择 ${catalog.unitPoolMax} 个兵种（当前 ${unitPool.length}）`,
      slot: "unit_pool",
    });
  }
  const seen = new Set<string>();
  for (const unitId of unitPool) {
    if (seen.has(unitId)) {
      issues.push({
        code: "unit_pool_duplicate",
        message: `兵种重复：${catalog.getUnitName(unitId)}`,
        unitId,
        slot: "unit_pool",
      });
      continue;
    }
    seen.add(unitId);
    const unit = catalog.getUnit(unitId);
    if (!unit) {
      issues.push({
        code: "unit_not_found",
        message: `兵种不存在：${unitId}`,
        unitId,
        slot: "unit_pool",
      });
    } else if (!unit.enabled) {
      issues.push({
        code: "unit_disabled",
        message: `兵种不可用：${unit.name}`,
        unitId,
        slot: "unit_pool",
      });
    }
  }
  return Object.freeze(issues);
}

export function validateLoadout(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  loadout: Pick<LoadoutState, "selected_generals"> &
    Partial<Pick<LoadoutState, "equipment_by_general" | "unit_pool">>,
): LoadoutValidation {
  const issues: LoadoutIssue[] = [];
  const selected = loadout.selected_generals ?? [];
  const maxSelected = catalog.maxSelectedGenerals;

  if (selected.length === 0) {
    issues.push({
      code: "no_generals",
      message: "未选将：至少选择 1 名武将才能开局",
      slot: "selected_generals",
    });
  }
  if (selected.length > maxSelected) {
    issues.push({
      code: "too_many_generals",
      message: `出战武将超出上限：最多 ${maxSelected} 名`,
      slot: "selected_generals",
    });
  }
  const seenGenerals = new Set<string>();
  for (const generalId of selected) {
    if (seenGenerals.has(generalId)) {
      const general = catalog.getGeneral(generalId);
      issues.push({
        code: "duplicate_general",
        message: `武将重复：${general?.name ?? generalId}`,
        generalId,
        slot: "selected_generals",
      });
      continue;
    }
    seenGenerals.add(generalId);
    const general = catalog.getGeneral(generalId);
    if (!general) {
      issues.push({
        code: "general_not_found",
        message: `武将不存在：${generalId}`,
        generalId,
        slot: "selected_generals",
      });
      continue;
    }
    if (!general.enabled) {
      issues.push({
        code: "general_disabled",
        message: `武将不可用：${general.name}`,
        generalId,
        slot: "selected_generals",
      });
    }
    if (!save.unlocked.generals.includes(generalId)) {
      const progress = generalFragmentProgress(save, general);
      issues.push({
        code: "general_locked",
        message: `武将未解锁：${general.name}（碎片 ${progress.text}）`,
        generalId,
        slot: "selected_generals",
      });
    }
  }

  if (loadout.unit_pool !== undefined) {
    issues.push(...validateUnitPool(catalog, loadout.unit_pool));
  }

  const usedEquipment = new Map<string, string>();
  const equipmentMap = loadout.equipment_by_general ?? {};
  for (const generalId of Object.keys(equipmentMap)) {
    const entry = equipmentMap[generalId];
    if (!entry) continue;
    if (!catalog.getGeneral(generalId)) {
      issues.push({
        code: "general_not_found",
        message: `阵容中存在未知武将：${generalId}`,
        generalId,
      });
    }
    for (const slot of ["weapon", "armor"] as const) {
      const equipmentId = entry[slot];
      if (equipmentId === null || equipmentId === undefined) {
        continue;
      }
      validateEquipmentEntry(
        catalog,
        save,
        generalId,
        slot,
        equipmentId,
        usedEquipment,
        issues,
      );
    }
  }

  return Object.freeze({
    ok: issues.length === 0,
    canStart: issues.length === 0,
    selectedCount: selected.length,
    maxSelected,
    missingSlots: Math.max(0, maxSelected - selected.length),
    incomplete: selected.length < maxSelected,
    selectedGeneralIds: Object.freeze([...selected]),
    issues: Object.freeze(issues),
  });
}

export interface LoadoutGeneralRow {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly faction: string;
  readonly star: number;
  readonly maxStar: number;
  readonly starText: string;
  readonly attack: number;
  readonly defense: number;
  readonly troops: number;
  readonly hp: number;
  readonly unlocked: boolean;
  readonly fragmentCurrent: number;
  readonly fragmentThreshold: number;
  readonly fragmentText: string;
  readonly fragmentProgress: number;
  readonly formationId: string;
  readonly formationName: string;
  readonly formationBonusText: string;
  readonly weaponId: string | null;
  readonly weaponName: string | null;
  readonly armorId: string | null;
  readonly armorName: string | null;
  readonly selected: boolean;
  readonly slotIndex: number | null;
}

export interface WorkingLoadout {
  readonly slots: readonly (string | null)[];
  readonly equipmentByGeneral: Readonly<Record<string, LoadoutEquipmentState>>;
  readonly selectedSlot: number;
  readonly unitPool: readonly string[];
}

export function cloneEquipmentMap(
  map: Readonly<Record<string, LoadoutEquipmentState>>,
): Record<string, LoadoutEquipmentState> {
  const result: Record<string, LoadoutEquipmentState> = {};
  for (const [generalId, entry] of Object.entries(map)) {
    result[generalId] = { weapon: entry.weapon ?? null, armor: entry.armor ?? null };
  }
  return result;
}

export function createDefaultLoadout(catalog: LoadoutCatalog, unlocked?: LoadoutUnlockedLike): LoadoutState {
  const unlockedSet = new Set(unlocked?.generals ?? []);
  const candidates = catalog.generals.filter(
    (general) =>
      general.enabled && (unlockedSet.size === 0 || unlockedSet.has(general.id)),
  );
  const first = candidates[0] ?? null;
  if (!first) {
    return {
      selected_generals: [],
      equipment_by_general: {},
      unit_pool: [...defaultUnitPoolIds(catalog)],
    };
  }
  return {
    selected_generals: [first.id],
    equipment_by_general: { [first.id]: { weapon: null, armor: null } },
    unit_pool: [...defaultUnitPoolIds(catalog)],
  };
}

export function createWorkingLoadout(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
): WorkingLoadout {
  const max = catalog.maxSelectedGenerals;
  const slots: Array<string | null> = Array.from({ length: max }, () => null);
  const sourceLoadout = save.loadout ?? createDefaultLoadout(catalog, save.unlocked);
  for (let index = 0; index < Math.min(max, sourceLoadout.selected_generals.length); index += 1) {
    slots[index] = sourceLoadout.selected_generals[index] ?? null;
  }
  const equipment = cloneEquipmentMap(sourceLoadout.equipment_by_general ?? {});
  for (const generalId of slots) {
    if (generalId && !equipment[generalId]) {
      equipment[generalId] = { weapon: null, armor: null };
    }
  }
  const sourceUnitPool = Array.isArray(sourceLoadout.unit_pool)
    ? sourceLoadout.unit_pool.filter(
        (unitId): unitId is string => typeof unitId === "string",
      )
    : [];
  const unitPool =
    sourceUnitPool.length > 0
      ? sourceUnitPool
      : [...defaultUnitPoolIds(catalog)];
  return Object.freeze({
    slots: Object.freeze(slots),
    equipmentByGeneral: Object.freeze(equipment),
    selectedSlot: 0,
    unitPool: Object.freeze(unitPool),
  });
}

export function buildLoadoutState(
  catalog: LoadoutCatalog,
  working: Pick<WorkingLoadout, "slots" | "equipmentByGeneral"> &
    Partial<Pick<WorkingLoadout, "unitPool">>,
): LoadoutState {
  const selectedGenerals: string[] = [];
  for (const generalId of working.slots) {
    if (!generalId) continue;
    if (selectedGenerals.includes(generalId)) continue;
    selectedGenerals.push(generalId);
  }
  const equipmentByGeneral: Record<string, LoadoutEquipmentState> = {};
  for (const [generalId, entry] of Object.entries(working.equipmentByGeneral)) {
    equipmentByGeneral[generalId] = {
      weapon: entry?.weapon ?? null,
      armor: entry?.armor ?? null,
    };
  }
  for (const generalId of selectedGenerals) {
    if (!equipmentByGeneral[generalId]) {
      equipmentByGeneral[generalId] = { weapon: null, armor: null };
    }
  }
  return {
    selected_generals: selectedGenerals.slice(0, catalog.maxSelectedGenerals),
    equipment_by_general: equipmentByGeneral,
    unit_pool: Array.isArray(working.unitPool)
      ? [...working.unitPool]
      : [...defaultUnitPoolIds(catalog)],
  };
}

export function loadoutStateToWorking(
  catalog: LoadoutCatalog,
  loadout: LoadoutState,
): WorkingLoadout {
  const saveLike: LoadoutSaveLike = {
    unlocked: { generals: [], weapons: [], armors: [] },
    loadout,
  };
  return createWorkingLoadout(catalog, saveLike);
}

export function workingToValidationInput(
  catalog: LoadoutCatalog,
  working: WorkingLoadout,
  save: LoadoutSaveLike,
): { loadout: LoadoutState; validation: LoadoutValidation } {
  const loadout = buildLoadoutState(catalog, working);
  return {
    loadout,
    validation: validateLoadout(catalog, save, loadout),
  };
}

export type LoadoutActionCode =
  | "ok"
  | "slot_out_of_range"
  | "general_not_found"
  | "general_disabled"
  | "general_locked"
  | "general_not_selected"
  | "equipment_not_found"
  | "equipment_disabled"
  | "equipment_slot_mismatch"
  | "equipment_wrong_general"
  | "equipment_locked"
  | "equipment_duplicate"
  | "unit_not_found"
  | "unit_disabled"
  | "unit_pool_limit"
  | "unit_pool_last";

export type LoadoutActionResult<T> =
  | { readonly ok: true; readonly value: T; readonly message: string }
  | { readonly ok: false; readonly code: LoadoutActionCode; readonly message: string };

function fail<T>(code: LoadoutActionCode, message: string): LoadoutActionResult<T> {
  return Object.freeze({ ok: false, code, message });
}

export function selectSlot(
  catalog: LoadoutCatalog,
  working: WorkingLoadout,
  slotIndex: number,
): LoadoutActionResult<WorkingLoadout> {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= catalog.maxSelectedGenerals) {
    return fail("slot_out_of_range", "出战槽位无效");
  }
  if (working.selectedSlot === slotIndex) {
    return Object.freeze({ ok: true, value: working, message: "已选槽位" });
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({ ...working, selectedSlot: slotIndex }),
    message: "已选槽位",
  });
}

function workingWithSlots(
  working: WorkingLoadout,
  slots: readonly (string | null)[],
  equipment: Readonly<Record<string, LoadoutEquipmentState>>,
): WorkingLoadout {
  return Object.freeze({
    slots: Object.freeze([...slots]),
    equipmentByGeneral: Object.freeze(cloneEquipmentMap(equipment)),
    selectedSlot: working.selectedSlot,
    unitPool: working.unitPool ?? Object.freeze([]),
  });
}

export function assignGeneralToSelectedSlot(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  working: WorkingLoadout,
  generalId: string,
): LoadoutActionResult<WorkingLoadout> {
  const general = catalog.getGeneral(generalId);
  if (!general) {
    return fail("general_not_found", `武将不存在：${generalId}`);
  }
  if (!general.enabled) {
    return fail("general_disabled", `武将不可用：${general.name}`);
  }
  if (!save.unlocked.generals.includes(generalId)) {
    const progress = generalFragmentProgress(save, general);
    return fail(
      "general_locked",
      `未解锁：${general.name}（碎片 ${progress.text}）`,
    );
  }
  const slots = [...working.slots];
  const slotIndex = working.selectedSlot;
  if (slots[slotIndex] === generalId) {
    return Object.freeze({ ok: true, value: working, message: `已选中 ${general.name}` });
  }
  const existingIndex = slots.indexOf(generalId);
  const equipment = cloneEquipmentMap(working.equipmentByGeneral);
  if (existingIndex >= 0) {
    const displaced = slots[slotIndex];
    slots[existingIndex] = displaced;
    slots[slotIndex] = generalId;
    if (displaced && !equipment[displaced]) {
      equipment[displaced] = { weapon: null, armor: null };
    }
  } else {
    slots[slotIndex] = generalId;
    if (!equipment[generalId]) {
      equipment[generalId] = { weapon: null, armor: null };
    }
  }
  for (const id of slots) {
    if (id && !equipment[id]) {
      equipment[id] = { weapon: null, armor: null };
    }
  }
  return Object.freeze({
    ok: true,
    value: workingWithSlots(working, slots, equipment),
    message: `${general.name}已上阵`,
  });
}

export function removeGeneralFromWorking(
  catalog: LoadoutCatalog,
  working: WorkingLoadout,
  generalId: string,
): LoadoutActionResult<WorkingLoadout> {
  const index = working.slots.indexOf(generalId);
  if (index < 0) {
    return fail("general_not_selected", "该武将未在出战阵容中");
  }
  const slots = [...working.slots];
  slots[index] = null;
  const equipment = cloneEquipmentMap(working.equipmentByGeneral);
  const general = catalog.getGeneral(generalId);
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      slots: Object.freeze(slots),
      equipmentByGeneral: Object.freeze(equipment),
      selectedSlot: index,
      unitPool: working.unitPool ?? Object.freeze([]),
    }),
    message: `${general?.name ?? generalId}已下阵`,
  });
}

export function setGeneralEquipment(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  working: WorkingLoadout,
  generalId: string,
  slot: LoadoutEquipmentSlot,
  equipmentId: string | null,
): LoadoutActionResult<WorkingLoadout> {
  if (slot !== "weapon" && slot !== "armor") {
    return fail("equipment_not_found", "装备栏位无效");
  }
  if (!working.slots.includes(generalId)) {
    return fail("general_not_selected", "该武将未在出战阵容中，无法装配");
  }
  const equipment = cloneEquipmentMap(working.equipmentByGeneral);
  const current = equipment[generalId] ?? { weapon: null, armor: null };
  if (equipmentId === null) {
    equipment[generalId] = { ...current, [slot]: null };
    return Object.freeze({
      ok: true,
      value: Object.freeze({
        slots: working.slots,
        equipmentByGeneral: Object.freeze(equipment),
        selectedSlot: working.selectedSlot,
        unitPool: working.unitPool ?? Object.freeze([]),
      }),
      message: "已留空",
    });
  }
  const item = catalog.getEquipment(equipmentId);
  if (!item) {
    return fail("equipment_not_found", `装备不存在：${equipmentId}`);
  }
  if (!item.enabled) {
    return fail("equipment_disabled", `装备不可用：${item.name}`);
  }
  if (item.slot !== slot) {
    return fail(
      "equipment_slot_mismatch",
      `装备栏位不符：${item.name} 不能放入${slot === "weapon" ? "武器" : "盔甲"}栏`,
    );
  }
  if (item.allowedGeneralId !== generalId) {
    const owner = catalog.getGeneral(item.allowedGeneralId);
    return fail(
      "equipment_wrong_general",
      `装备不可跨将：${item.name} 仅限${owner?.name ?? item.allowedGeneralId}`,
    );
  }
  if (!isEquipmentUnlocked(save, item)) {
    const progress = equipmentFragmentProgress(save, item);
    return fail(
      "equipment_locked",
      `装备未解锁：${item.name}（碎片 ${progress.text}）`,
    );
  }
  for (const otherGeneralId of working.slots) {
    if (!otherGeneralId || otherGeneralId === generalId) continue;
    const other = equipment[otherGeneralId];
    if (!other) continue;
    if (other.weapon === equipmentId || other.armor === equipmentId) {
      const owner = catalog.getGeneral(otherGeneralId);
      return fail(
        "equipment_duplicate",
        `同一件装备不可共用：${item.name} 已由${owner?.name ?? otherGeneralId}装备`,
      );
    }
  }
  const otherSlot: LoadoutEquipmentSlot = slot === "weapon" ? "armor" : "weapon";
  if (current[otherSlot] === equipmentId) {
    return fail("equipment_duplicate", `同一件装备不可共用：${item.name}`);
  }
  equipment[generalId] = { ...current, [slot]: equipmentId };
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      slots: working.slots,
      equipmentByGeneral: Object.freeze(equipment),
      selectedSlot: working.selectedSlot,
      unitPool: working.unitPool ?? Object.freeze([]),
    }),
    message: `${item.name}已装备`,
  });
}

function workingWithUnitPool(
  working: WorkingLoadout,
  unitPool: readonly string[],
): WorkingLoadout {
  return Object.freeze({
    slots: working.slots,
    equipmentByGeneral: working.equipmentByGeneral,
    selectedSlot: working.selectedSlot,
    unitPool: Object.freeze([...unitPool]),
  });
}

export function toggleUnitPoolUnit(
  catalog: LoadoutCatalog,
  working: WorkingLoadout,
  unitId: string,
): LoadoutActionResult<WorkingLoadout> {
  const unit = catalog.getUnit(unitId);
  if (!unit) {
    return fail("unit_not_found", `兵种不存在：${unitId}`);
  }
  if (!unit.enabled) {
    return fail("unit_disabled", `兵种不可用：${unit.name}`);
  }
  const enabledIds = catalog.units
    .filter((entry) => entry.enabled)
    .map((entry) => entry.id);
  const currentSource =
    working.unitPool && working.unitPool.length > 0
      ? working.unitPool
      : defaultUnitPoolIds(catalog);
  const explicit = enabledIds.filter((id) => currentSource.includes(id));
  const existingIndex = explicit.indexOf(unitId);
  if (existingIndex >= 0) {
    if (explicit.length <= 1) {
      return fail("unit_pool_last", "至少保留 1 个兵种");
    }
    explicit.splice(existingIndex, 1);
    return Object.freeze({
      ok: true,
      value: workingWithUnitPool(working, explicit),
      message: `已取消${unit.name}`,
    });
  }
  if (explicit.length >= catalog.unitPoolMax) {
    return fail(
      "unit_pool_limit",
      `兵种池需固定选择 ${catalog.unitPoolMax} 个兵种；请先取消一个再选择`,
    );
  }
  explicit.push(unitId);
  const configOrdered = enabledIds.filter((id) => explicit.includes(id));
  return Object.freeze({
    ok: true,
    value: workingWithUnitPool(working, configOrdered),
    message: `已选择${unit.name}`,
  });
}

export interface LoadoutUnitPoolOption {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly star: number;
  readonly maxStar: number;
  readonly starText: string;
  readonly tags: readonly string[];
  readonly selected: boolean;
  readonly enabled: boolean;
}

export function buildUnitPoolOptions(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  unitPool: readonly string[] = [],
): readonly LoadoutUnitPoolOption[] {
  const selectedIds = new Set(effectiveUnitPoolIds(catalog, unitPool));
  return Object.freeze(
    catalog.units.map((unit) => {
      const star = catalog.getUnitStar(unit.id, save);
      return Object.freeze({
        id: unit.id,
        name: unit.name,
        glyph: unit.glyph,
        star: star.star,
        maxStar: star.maxStar,
        starText: star.text,
        tags: unit.tags,
        selected: unit.enabled && selectedIds.has(unit.id),
        enabled: unit.enabled,
      });
    }),
  );
}

export interface LoadoutFormationCoverage {
  readonly generalId: string;
  readonly generalName: string;
  readonly formationId: string;
  readonly formationName: string;
  readonly requiredUnitIds: readonly string[];
  readonly missingUnitIds: readonly string[];
  readonly missingUnitNames: readonly string[];
  readonly requiredTags: readonly string[];
  readonly missingTags: readonly string[];
  readonly covered: boolean;
}

export function getLoadoutFormationCoverage(
  catalog: LoadoutCatalog,
  selectedGenerals: readonly (string | null)[],
  unitPool: readonly string[] = [],
): readonly LoadoutFormationCoverage[] {
  const effectiveIds = new Set(effectiveUnitPoolIds(catalog, unitPool));
  const pooledTags = catalog.units
    .filter((unit) => unit.enabled && effectiveIds.has(unit.id))
    .map((unit) => unit.tags);
  const seenGenerals = new Set<string>();
  const coverage: LoadoutFormationCoverage[] = [];
  for (const generalId of selectedGenerals) {
    if (!generalId || seenGenerals.has(generalId)) continue;
    seenGenerals.add(generalId);
    const general = catalog.getGeneral(generalId);
    const formation = general ? catalog.getFormation(general.formationId) : null;
    if (!general || !formation) continue;
    const requiredUnitIds: string[] = [];
    const requiredTags: string[] = [];
    for (const slot of formation.slots) {
      if (slot.requiredUnitId === "@general") continue;
      if (slot.requiredUnitId !== null) {
        if (!requiredUnitIds.includes(slot.requiredUnitId)) {
          requiredUnitIds.push(slot.requiredUnitId);
        }
        continue;
      }
      if (slot.requiredTag && !requiredTags.includes(slot.requiredTag)) {
        requiredTags.push(slot.requiredTag);
      }
    }
    const missingUnitIds = requiredUnitIds.filter(
      (unitId) => !effectiveIds.has(unitId),
    );
    const missingUnitNames = missingUnitIds.map((unitId) =>
      unitShortName(catalog.getUnitName(unitId)),
    );
    const missingTags = requiredTags.filter(
      (tag) => !pooledTags.some((tags) => tags.includes(tag)),
    );
    coverage.push(
      Object.freeze({
        generalId,
        generalName: general.name,
        formationId: formation.id,
        formationName: formation.name,
        requiredUnitIds: Object.freeze(requiredUnitIds),
        missingUnitIds: Object.freeze(missingUnitIds),
        missingUnitNames: Object.freeze(missingUnitNames),
        requiredTags: Object.freeze(requiredTags),
        missingTags: Object.freeze(missingTags),
        covered: missingUnitIds.length === 0 && missingTags.length === 0,
      }),
    );
  }
  return Object.freeze(coverage);
}

function missingTagsFromCoverage(
  coverage: readonly LoadoutFormationCoverage[],
): Set<string> {
  const result = new Set<string>();
  for (const entry of coverage) {
    for (const tag of entry.missingTags) result.add(tag);
    for (const unitId of entry.missingUnitIds) result.add(`unit:${unitId}`);
  }
  return result;
}

function requiredKeysForCoverage(
  coverage: readonly LoadoutFormationCoverage[],
): readonly string[] {
  const required: string[] = [];
  for (const entry of coverage) {
    for (const unitId of entry.requiredUnitIds) {
      const key = `unit:${unitId}`;
      if (!required.includes(key)) required.push(key);
    }
    for (const tag of entry.requiredTags) {
      const key = `tag:${tag}`;
      if (!required.includes(key)) required.push(key);
    }
  }
  return Object.freeze(required);
}

function unitMatchesRequirement(
  unit: { readonly id: string; readonly tags: readonly string[] },
  requirementKey: string,
): boolean {
  if (requirementKey.startsWith("unit:")) {
    return unit.id === requirementKey.slice("unit:".length);
  }
  if (requirementKey.startsWith("tag:")) {
    return unit.tags.includes(requirementKey.slice("tag:".length));
  }
  return false;
}

function coveredRequirementCount(
  catalog: LoadoutCatalog,
  pool: readonly string[],
  requiredKeys: readonly string[],
): number {
  const covered = new Set<string>();
  for (const unitId of pool) {
    const unit = catalog.getUnit(unitId);
    if (!unit || !unit.enabled) continue;
    for (const key of requiredKeys) {
      if (unitMatchesRequirement(unit, key)) covered.add(key);
    }
  }
  return covered.size;
}

function requirementLabel(catalog: LoadoutCatalog, key: string): string {
  if (key.startsWith("unit:")) {
    return unitShortName(catalog.getUnitName(key.slice("unit:".length)));
  }
  if (key.startsWith("tag:")) {
    return unitTagLabel(key.slice("tag:".length));
  }
  return key;
}

export function fillUnitPoolFromFormations(
  catalog: LoadoutCatalog,
  working: WorkingLoadout,
  save?: LoadoutSaveLike,
): LoadoutActionResult<WorkingLoadout> {
  const sourcePool = effectiveUnitPoolIds(catalog, working.unitPool ?? []);
  let pool = catalog.units
    .filter((unit) => unit.enabled && sourcePool.includes(unit.id))
    .map((unit) => unit.id);
  const workingCoverage = getLoadoutFormationCoverage(
    catalog,
    working.slots,
    effectiveUnitPoolIds(catalog, working.unitPool ?? []),
  );
  const requiredKeys = requiredKeysForCoverage(workingCoverage);
  const requiredSet = new Set(requiredKeys);
  const original = [...pool];
  const added: string[] = [];
  const removed: string[] = [];

  for (let pass = 0; pass < catalog.units.length; pass += 1) {
    const coverage = getLoadoutFormationCoverage(
      catalog,
      working.slots,
      pool,
    );
    const missing = missingTagsFromCoverage(coverage);
    if (missing.size === 0) break;
    let changed = false;
    for (const key of requiredKeys) {
      if (!missing.has(key)) continue;
      const candidate = catalog.units.find(
        (unit) =>
          unit.enabled &&
          !pool.includes(unit.id) &&
          unitMatchesRequirement(unit, key),
      );
      if (!candidate) continue;
      if (pool.length < catalog.unitPoolMax) {
        pool.push(candidate.id);
        added.push(candidate.id);
        changed = true;
        break;
      }
      const beforeScore = coveredRequirementCount(catalog, pool, requiredKeys);
      let removeIndex = -1;
      let bestCovered = beforeScore;
      let bestUseful = Number.POSITIVE_INFINITY;
      let bestStar = Number.POSITIVE_INFINITY;
      for (let index = 0; index < pool.length; index += 1) {
        const unitId = pool[index];
        const trial = [
          ...pool.slice(0, index),
          ...pool.slice(index + 1),
          candidate.id,
        ];
        const covered = coveredRequirementCount(catalog, trial, requiredKeys);
        if (covered <= beforeScore || covered < bestCovered) continue;
        const unit = catalog.getUnit(unitId);
        const useful = unit
          ? requiredKeys.filter((entry) => unitMatchesRequirement(unit, entry)).length
          : Number.POSITIVE_INFINITY;
        const star = save ? catalog.getUnitStar(unitId, save).star : 0;
        const better =
          covered > bestCovered ||
          (covered === bestCovered &&
            (useful < bestUseful ||
              (useful === bestUseful &&
                (star < bestStar ||
                  (star === bestStar && index > removeIndex)))));
        if (better) {
          bestCovered = covered;
          bestUseful = useful;
          bestStar = star;
          removeIndex = index;
        }
      }
      if (removeIndex < 0) continue;
      const removedId = pool[removeIndex];
      pool = pool.filter((_, index) => index !== removeIndex);
      pool.push(candidate.id);
      removed.push(removedId);
      added.push(candidate.id);
      changed = true;
      break;
    }
    if (!changed) break;
  }

  if (pool.length < catalog.unitPoolMin) {
    for (const unit of catalog.units) {
      if (pool.length >= catalog.unitPoolMin) break;
      if (!unit.enabled || pool.includes(unit.id)) continue;
      pool.push(unit.id);
      added.push(unit.id);
    }
  }
  const orderedPool = catalog.units
    .filter((unit) => unit.enabled && pool.includes(unit.id))
    .map((unit) => unit.id)
    .slice(0, catalog.unitPoolMax);
  const normalizedBefore = catalog.units
    .filter((unit) => unit.enabled && original.includes(unit.id))
    .map((unit) => unit.id)
    .slice(0, catalog.unitPoolMax);
  const remaining = missingTagsFromCoverage(
    getLoadoutFormationCoverage(catalog, working.slots, orderedPool),
  );
  const remainingLabels = Array.from(remaining).map((key) =>
    requirementLabel(catalog, key),
  );
  if (
    orderedPool.length === normalizedBefore.length &&
    orderedPool.every((id, index) => id === normalizedBefore[index]) &&
    added.length === 0 &&
    removed.length === 0
  ) {
    return Object.freeze({
      ok: true,
      value: working,
      message:
        remaining.size > 0
          ? `当前兵种池仍缺${remainingLabels.join("、")}`
          : "当前已选武将的阵法兵种已覆盖",
    });
  }
  const next = workingWithUnitPool(working, orderedPool);
  const addedNames = added.map((id) => catalog.getUnitName(id)).join("、");
  const removedNames = removed.map((id) => catalog.getUnitName(id)).join("、");
  const actionText =
    removed.length > 0
      ? `已按当前阵法替换补齐：移除${removedNames}，加入${addedNames}`
      : added.length > 0
        ? `已按当前阵法补齐：${addedNames}`
        : "当前兵种池未变化";
  const message =
    remaining.size > 0
      ? `${actionText}；仍缺${remainingLabels.join("、")}`
      : actionText;
  return Object.freeze({ ok: true, value: next, message });
}

export interface LoadoutEquipmentOption {
  readonly id: string | null;
  readonly name: string;
  readonly effectText: string;
  readonly allowed: boolean;
  readonly unlocked: boolean;
  readonly locked: boolean;
  readonly equippedByOther: string | null;
  readonly equippedByOtherName: string | null;
  readonly equippedHere: boolean;
  readonly selectable: boolean;
  readonly statusText: string;
  readonly fragmentText: string;
  readonly reason: string | null;
}

export function getEquipmentOptions(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  working: Pick<WorkingLoadout, "slots" | "equipmentByGeneral">,
  generalId: string,
  slot: LoadoutEquipmentSlot,
): readonly LoadoutEquipmentOption[] {
  const options: LoadoutEquipmentOption[] = [];
  const current = working.equipmentByGeneral[generalId]?.[slot] ?? null;
  options.push(
    Object.freeze({
      id: null,
      name: "留空",
      effectText: "允许留空",
      allowed: true,
      unlocked: true,
      locked: false,
      equippedByOther: null,
      equippedByOtherName: null,
      equippedHere: current === null,
      selectable: true,
      statusText: current === null ? "当前" : "留空",
      fragmentText: "",
      reason: null,
    }),
  );
  for (const item of catalog.equipment) {
    if (!item.enabled || item.slot !== slot) continue;
    if (item.allowedGeneralId !== generalId) continue;
    const unlocked = isEquipmentUnlocked(save, item);
    const progress = equipmentFragmentProgress(save, item);
    let equippedByOther: string | null = null;
    for (const otherGeneralId of working.slots) {
      if (!otherGeneralId || otherGeneralId === generalId) continue;
      const other = working.equipmentByGeneral[otherGeneralId];
      if (other && (other.weapon === item.id || other.armor === item.id)) {
        equippedByOther = otherGeneralId;
        break;
      }
    }
    const equippedByOtherName = equippedByOther
      ? catalog.getGeneral(equippedByOther)?.name ?? equippedByOther
      : null;
    const equippedHere = current === item.id;
    const locked = !unlocked;
    let reason: string | null = null;
    if (locked) reason = `未解锁（碎片 ${progress.text}）`;
    else if (equippedByOther) reason = `已被${equippedByOtherName}装备`;
    const selectable = unlocked && equippedByOther === null;
    options.push(
      Object.freeze({
        id: item.id,
        name: item.name,
        effectText: item.effectText,
        allowed: true,
        unlocked,
        locked,
        equippedByOther,
        equippedByOtherName,
        equippedHere,
        selectable,
        statusText: equippedHere
          ? "当前"
          : locked
            ? "未解锁"
            : equippedByOther
              ? `已被${equippedByOtherName}装备`
              : "可装备",
        fragmentText: progress.text,
        reason,
      }),
    );
  }
  return Object.freeze(options);
}

export function buildGeneralRows(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  working: Pick<WorkingLoadout, "slots" | "equipmentByGeneral">,
  factionFilter: string = "全部",
): readonly LoadoutGeneralRow[] {
  const rows: LoadoutGeneralRow[] = [];
  for (const general of catalog.generals) {
    if (!general.enabled) continue;
    if (factionFilter !== "全部" && general.faction !== factionFilter) continue;
    const unlocked = save.unlocked.generals.includes(general.id);
    const progress = generalFragmentProgress(save, general);
    const fraction =
      progress.threshold > 0
        ? Math.max(0, Math.min(1, progress.current / progress.threshold))
        : unlocked
          ? 1
          : 0;
    const slotIndex = working.slots.indexOf(general.id);
    const entry = working.equipmentByGeneral[general.id];
    const weapon = entry?.weapon ? catalog.getEquipment(entry.weapon) : null;
    const armor = entry?.armor ? catalog.getEquipment(entry.armor) : null;
    const star = catalog.getGeneralStar(general.id, save);
    rows.push(
      Object.freeze({
        id: general.id,
        name: general.name,
        glyph: general.glyph,
        faction: general.faction,
        star: star.star,
        maxStar: star.maxStar,
        starText: star.text,
        attack: general.attack,
        defense: general.defense,
        troops: general.formation?.minTotal ?? 0,
        hp: general.hp,
        unlocked,
        fragmentCurrent: progress.current,
        fragmentThreshold: progress.threshold,
        fragmentText: progress.text,
        fragmentProgress: fraction,
        formationId: general.formationId,
        formationName: general.formationName,
        formationBonusText: general.formation?.bonusText ?? "",
        weaponId: weapon?.id ?? null,
        weaponName: weapon?.name ?? null,
        armorId: armor?.id ?? null,
        armorName: armor?.name ?? null,
        selected: slotIndex >= 0,
        slotIndex: slotIndex >= 0 ? slotIndex : null,
      }),
    );
  }
  return Object.freeze(rows);
}

export interface FormationSlotDisplay {
  readonly slotIndex: number;
  readonly requiredUnitId: string | null;
  readonly requiredTag: string | null;
  readonly label: string;
  readonly isGeneral: boolean;
  readonly star: number | null;
  readonly maxStar: number | null;
  readonly starText: string | null;
  readonly line: string;
  readonly offsetQ: number;
  readonly offsetR: number;
  readonly appliedQ: number;
  readonly appliedR: number;
  readonly bonusType: string;
  readonly bonusValue: number;
  readonly bonusText: string;
}

export interface FormationView {
  readonly id: string;
  readonly name: string;
  readonly generalId: string;
  readonly generalName: string;
  readonly minTotal: number;
  readonly maxTotal: number;
  readonly maintainThreshold: number;
  readonly bonusText: string;
  readonly joinRadius: number;
  readonly allySlots: readonly FormationSlotDisplay[];
  readonly enemySlots: readonly FormationSlotDisplay[];
}

export function getFormationView(
  catalog: LoadoutCatalog,
  formationId: string,
  save?: LoadoutSaveLike,
): FormationView | null {
  const formation = catalog.getFormation(formationId);
  if (!formation) return null;
  const general = catalog.getGeneral(formation.generalId);
  const generalName = general?.name ?? formation.generalId;
  const makeSlots = (side: "ally" | "enemy"): readonly FormationSlotDisplay[] =>
    Object.freeze(
      formation.slots.map((slot) => {
        const offset =
          side === "enemy"
            ? mirrorSlotOffset({ dq: slot.offsetQ, dr: slot.offsetR })
            : { dq: slot.offsetQ, dr: slot.offsetR };
        const isGeneral = slot.requiredUnitId === "@general";
        const label = isGeneral
          ? generalName
          : slot.requiredUnitId !== null
            ? unitShortName(catalog.getUnitName(slot.requiredUnitId))
            : unitTagLabel(slot.requiredTag);
        const star = isGeneral
          ? catalog.getGeneralStar(formation.generalId, save)
          : slot.requiredUnitId !== null
            ? catalog.getUnitStar(slot.requiredUnitId, save)
            : null;
        return Object.freeze({
          slotIndex: slot.slotIndex,
          requiredUnitId: slot.requiredUnitId,
          requiredTag: slot.requiredTag,
          label,
          isGeneral,
          star: star?.star ?? null,
          maxStar: star?.maxStar ?? null,
          starText: star?.text ?? null,
          line: slot.line,
          offsetQ: offset.dq,
          offsetR: offset.dr,
          appliedQ: offset.dq,
          appliedR: offset.dr,
          bonusType: slot.bonusType,
          bonusValue: slot.bonusValue,
          bonusText: `${statLabel(slot.bonusType)} +${percentText(slot.bonusValue)}`,
        });
      }),
    );
  return Object.freeze({
    id: formation.id,
    name: formation.name,
    generalId: formation.generalId,
    generalName,
    minTotal: formation.minTotal,
    maxTotal: formation.maxTotal,
    maintainThreshold: formation.maintainThreshold,
    bonusText: formation.bonusText,
    joinRadius: catalog.formationJoinRadius,
    allySlots: makeSlots("ally"),
    enemySlots: makeSlots("enemy"),
  });
}

export interface FormationRecipeItem {
  readonly kind: "general" | "unit" | "tag";
  readonly key: string;
  readonly label: string;
  readonly count: number;
}

export interface FormationRecipe {
  readonly generalId: string;
  readonly generalName: string;
  readonly formationId: string;
  readonly formationName: string;
  readonly slotCount: number;
  readonly items: readonly FormationRecipeItem[];
  readonly bonusText: string;
}

export function getFormationRecipes(
  catalog: LoadoutCatalog,
  selectedGeneralIds: readonly (string | null | undefined)[],
): readonly FormationRecipe[] {
  const seenGenerals = new Set<string>();
  const recipes: FormationRecipe[] = [];
  for (const generalId of selectedGeneralIds) {
    if (!generalId || seenGenerals.has(generalId)) continue;
    seenGenerals.add(generalId);
    const general = catalog.getGeneral(generalId);
    const formation = general ? catalog.getFormation(general.formationId) : null;
    if (!general || !formation) continue;
    let generalCount = 0;
    const itemCounts = new Map<
      string,
      { kind: FormationRecipeItem["kind"]; label: string; count: number }
    >();
    for (const slot of formation.slots) {
      if (slot.requiredUnitId === "@general") {
        generalCount += 1;
        continue;
      }
      const kind: FormationRecipeItem["kind"] =
        slot.requiredUnitId !== null ? "unit" : "tag";
      const key =
        slot.requiredUnitId !== null
          ? `unit:${slot.requiredUnitId}`
          : slot.requiredTag !== null
            ? `tag:${slot.requiredTag}`
            : null;
      if (key === null) continue;
      const existing = itemCounts.get(key);
      if (existing) {
        existing.count += 1;
        continue;
      }
      const label =
        slot.requiredUnitId !== null
          ? unitShortName(catalog.getUnitName(slot.requiredUnitId))
          : unitTagLabel(slot.requiredTag) || slot.requiredTag || "未标注";
      itemCounts.set(key, { kind, label, count: 1 });
    }
    const items: FormationRecipeItem[] = [];
    if (generalCount > 0) {
      items.push(
        Object.freeze({
          kind: "general" as const,
          key: "general",
          label: "主将",
          count: generalCount,
        }),
      );
    }
    for (const [key, item] of itemCounts) {
      items.push(
        Object.freeze({
          kind: item.kind,
          key,
          label: item.label,
          count: item.count,
        }),
      );
    }
    recipes.push(
      Object.freeze({
        generalId: general.id,
        generalName: general.name,
        formationId: formation.id,
        formationName: formation.name,
        slotCount: formation.slots.length,
        items: Object.freeze(items),
        bonusText: formation.bonusText,
      }),
    );
  }
  return Object.freeze(recipes);
}

export interface GeneralDetailView {
  readonly general: LoadoutGeneral;
  readonly unlocked: boolean;
  readonly selected: boolean;
  readonly slotIndex: number | null;
  readonly faction: string;
  readonly star: number;
  readonly maxStar: number;
  readonly starText: string;
  readonly troops: number;
  readonly fragmentText: string;
  readonly nameGlyphs: readonly string[];
  readonly formation: FormationView | null;
  readonly weaponOptions: readonly LoadoutEquipmentOption[];
  readonly armorOptions: readonly LoadoutEquipmentOption[];
}

export function getGeneralDetail(
  catalog: LoadoutCatalog,
  save: LoadoutSaveLike,
  working: WorkingLoadout,
  generalId: string,
): GeneralDetailView | null {
  const general = catalog.getGeneral(generalId);
  if (!general) return null;
  const unlocked = save.unlocked.generals.includes(general.id);
  const progress = generalFragmentProgress(save, general);
  const slotIndex = working.slots.indexOf(general.id);
  const star = catalog.getGeneralStar(general.id, save);
  return Object.freeze({
    general,
    unlocked,
    selected: slotIndex >= 0,
    slotIndex: slotIndex >= 0 ? slotIndex : null,
    faction: general.faction,
    star: star.star,
    maxStar: star.maxStar,
    starText: star.text,
    troops: general.formation?.minTotal ?? 0,
    fragmentText: progress.text,
    nameGlyphs: general.nameGlyphs,
    formation: getFormationView(catalog, general.formationId, save),
    weaponOptions: getEquipmentOptions(catalog, save, working, general.id, "weapon"),
    armorOptions: getEquipmentOptions(catalog, save, working, general.id, "armor"),
  });
}
