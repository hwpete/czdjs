import { createLoadoutCatalog } from "../loadout/index.ts";
import { formatEffectValue } from "../tech/index.ts";
import type { TechEffectType } from "../tech/index.ts";

export type HomeTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export const REFERENCE_TITLE = "资料/百科";
export const REFERENCE_EMPTY_ICON = "典";
export const REFERENCE_EMPTY_HEADING = "暂无资料数据";
export const REFERENCE_EMPTY_DESCRIPTION =
  "未取到兵种 / 地图 / 阵法 / 科技配置，请返回主界面重试";
export const REFERENCE_RETURN_LABEL = "返回";
export const REFERENCE_NO_TERRAIN_TAG = "首版无地形效果";

export interface ReferenceUnitItem {
  readonly id: string;
  readonly name: string;
  readonly statText: string;
  readonly tag: string;
}

export interface ReferenceFormationItem {
  readonly id: string;
  readonly name: string;
  readonly generalName: string;
  readonly sizeText: string;
  readonly bonusText: string;
}

export interface ReferenceTechTierItem {
  readonly tier: number;
  readonly tierText: string;
  readonly effectText: string;
  readonly targetText: string;
}

export interface ReferenceTechFamilyItem {
  readonly id: string;
  readonly name: string;
  readonly directionText: string;
  readonly tiers: readonly ReferenceTechTierItem[];
}

export interface ReferenceMapLine {
  readonly label: string;
  readonly value: string;
}

export interface ReferenceModel {
  readonly hasData: boolean;
  readonly units: readonly ReferenceUnitItem[];
  readonly mapLines: readonly ReferenceMapLine[];
  readonly formations: readonly ReferenceFormationItem[];
  readonly techFamilies: readonly ReferenceTechFamilyItem[];
}

const DIRECTION_LABELS: Readonly<Record<string, string>> = Object.freeze({
  military: "军事",
  agriculture: "农业",
  defense: "城防",
  generic: "通用",
});

const EFFECT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  attack_pct: "攻击",
  hp_pct: "生命",
  farm_yield_add: "屯田产出",
  farm_slot_add: "屯田位",
  food_cap_add: "粮食上限",
  wall_damage_reduce: "城墙减伤",
  wall_shield_add: "城墙护盾",
  gold_per_round_add: "每回合金币",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rowsOf(
  tables: HomeTableRows | null | undefined,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables?.[name];
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.filter(isRecord);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function parameterMap(
  tables: HomeTableRows | null | undefined,
  name: string,
): ReadonlyMap<string, unknown> {
  const map = new Map<string, unknown>();
  for (const row of rowsOf(tables, name)) {
    const key = asString(row.key);
    if (key !== null) {
      map.set(key, row.value);
    }
  }
  return map;
}

function buildUnits(
  tables: HomeTableRows | null | undefined,
): readonly ReferenceUnitItem[] {
  const items: ReferenceUnitItem[] = [];
  for (const row of rowsOf(tables, "units")) {
    if (asBoolean(row.enabled) === false) continue;
    const id = asString(row.id);
    const name = asString(row.name);
    if (id === null || name === null) continue;
    const attack = asNumber(row.attack);
    const defense = asNumber(row.defense);
    const hp = asNumber(row.hp);
    const rangeValue = asNumber(row.range_value);
    const rangeType = asString(row.range_type);
    const parts: string[] = [];
    if (attack !== null) parts.push(`攻 ${attack}`);
    if (defense !== null) parts.push(`防 ${defense}`);
    if (hp !== null) parts.push(`生命 ${hp}`);
    if (rangeValue !== null) parts.push(`射程 ${rangeValue}`);
    const tag = rangeType === "ranged" ? "远程" : "近战";
    items.push(
      Object.freeze({
        id,
        name,
        statText: parts.join(" · "),
        tag,
      }),
    );
  }
  return Object.freeze(items);
}

function buildMapLines(
  tables: HomeTableRows | null | undefined,
): readonly ReferenceMapLine[] {
  const params = parameterMap(tables, "map");
  if (params.size === 0) {
    return Object.freeze([]);
  }
  const lines: ReferenceMapLine[] = [];
  const mapSize = asString(params.get("map_size"));
  if (mapSize !== null) {
    lines.push(Object.freeze({ label: "地图尺寸", value: `${mapSize} 六边格` }));
  }
  const symmetry = asString(params.get("symmetry"));
  if (symmetry !== null) {
    lines.push(Object.freeze({ label: "镜像规则", value: symmetry }));
  }
  const terrainEnabled = asBoolean(params.get("terrain_effects_enabled"));
  if (terrainEnabled !== null) {
    lines.push(
      Object.freeze({
        label: "地形效果",
        value: terrainEnabled ? "开启" : "关闭（首版无地形效果）",
      }),
    );
  } else {
    lines.push(
      Object.freeze({ label: "地形效果", value: "首版无地形效果" }),
    );
  }
  const barricadeEnabled = asBoolean(params.get("barricade_enabled"));
  if (barricadeEnabled !== null) {
    lines.push(
      Object.freeze({
        label: "拒马",
        value: barricadeEnabled ? "开启" : "关闭（首版无拒马）",
      }),
    );
  }
  const gateClear = asString(params.get("gate_clear_cells"));
  if (gateClear !== null) {
    lines.push(Object.freeze({ label: "城门净空格", value: gateClear }));
  }
  return Object.freeze(lines);
}

function buildFormations(
  tables: HomeTableRows | null | undefined,
): readonly ReferenceFormationItem[] {
  let catalog;
  try {
    catalog = createLoadoutCatalog(tables ?? {});
  } catch {
    return Object.freeze([]);
  }
  const items: ReferenceFormationItem[] = [];
  for (const formation of catalog.formations) {
    if (!formation.enabled) continue;
    const general = catalog.getGeneral(formation.generalId);
    const sizeText =
      formation.minTotal === formation.maxTotal
        ? `${formation.minTotal} 人阵`
        : `${formation.minTotal}–${formation.maxTotal} 人阵`;
    items.push(
      Object.freeze({
        id: formation.id,
        name: formation.name,
        generalName: general?.name ?? formation.generalId,
        sizeText,
        bonusText: formation.bonusText,
      }),
    );
  }
  return Object.freeze(items);
}

function techFamilyKey(id: string): string {
  return id.replace(/_t\d+$/, "");
}

function techTargetText(
  effectType: string,
  appliesTo: string | null,
  unitNames: ReadonlyMap<string, string>,
): string {
  if (effectType === "attack_pct" || effectType === "hp_pct") {
    if (appliesTo === null) return "全阵";
    return unitNames.get(appliesTo) ?? appliesTo;
  }
  if (effectType === "farm_yield_add" || effectType === "farm_slot_add") {
    return "屯田位";
  }
  if (
    effectType === "wall_damage_reduce" ||
    effectType === "wall_shield_add"
  ) {
    return "己方城墙";
  }
  return "己方全局";
}

function buildTechFamilies(
  tables: HomeTableRows | null | undefined,
): readonly ReferenceTechFamilyItem[] {
  const unitNames = new Map<string, string>();
  for (const row of rowsOf(tables, "units")) {
    const id = asString(row.id);
    const name = asString(row.name);
    if (id !== null && name !== null) unitNames.set(id, name);
  }
  const families = new Map<
    string,
    {
      readonly id: string;
      name: string;
      directionText: string;
      tiers: ReferenceTechTierItem[];
    }
  >();
  for (const row of rowsOf(tables, "techs")) {
    if (asBoolean(row.enabled) === false) continue;
    const id = asString(row.id);
    if (id === null) continue;
    const tier = asNumber(row.tier);
    if (tier === null) continue;
    const effectType = asString(row.effect_type);
    const effectValue = asNumber(row.effect_value);
    if (effectType === null || effectValue === null) continue;
    const key = techFamilyKey(id);
    let family = families.get(key);
    if (!family) {
      family = {
        id: key,
        name: asString(row.name) ?? key,
        directionText: DIRECTION_LABELS[asString(row.direction) ?? ""] ?? "通用",
        tiers: [],
      };
      families.set(key, family);
    }
    const label = EFFECT_LABELS[effectType] ?? effectType;
    let amount: string;
    try {
      amount = formatEffectValue(effectType as TechEffectType, effectValue);
    } catch {
      amount = String(effectValue);
    }
    family.tiers.push(
      Object.freeze({
        tier,
        tierText: `T${tier}`,
        effectText: `${label} +${amount}`,
        targetText: techTargetText(
          effectType,
          asString(row.applies_to),
          unitNames,
        ),
      }),
    );
  }
  const items: ReferenceTechFamilyItem[] = [];
  for (const family of families.values()) {
    items.push(
      Object.freeze({
        id: family.id,
        name: family.name,
        directionText: family.directionText,
        tiers: Object.freeze(
          [...family.tiers].sort((left, right) => left.tier - right.tier),
        ),
      }),
    );
  }
  return Object.freeze(items);
}

export function buildReferenceModel(
  tables?: HomeTableRows | null,
): ReferenceModel {
  const units = buildUnits(tables);
  const mapLines = buildMapLines(tables);
  const formations = buildFormations(tables);
  const techFamilies = buildTechFamilies(tables);
  return Object.freeze({
    hasData:
      units.length > 0 ||
      mapLines.length > 0 ||
      formations.length > 0 ||
      techFamilies.length > 0,
    units,
    mapLines,
    formations,
    techFamilies,
  });
}
