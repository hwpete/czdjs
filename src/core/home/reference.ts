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
  "未取到兵种 / 阵法 / 科技配置，请返回主界面重试";
export const REFERENCE_EMPTY_TAB_DESCRIPTIONS: Readonly<
  Record<ReferenceTab, string>
> = Object.freeze({
  units: "未取到兵种配置，可切换其他分类查看",
  formations: "未取到阵法配置，可切换其他分类查看",
  tech: "未取到科技配置，可切换其他分类查看",
});
export const REFERENCE_RETURN_LABEL = "返回";

export function referenceEmptyDescription(
  model: ReferenceModel,
  tab: ReferenceTab,
): string {
  const allEmpty =
    model.units.length === 0 &&
    model.formations.length === 0 &&
    model.techFamilies.length === 0;
  if (allEmpty) {
    return REFERENCE_EMPTY_DESCRIPTION;
  }
  return REFERENCE_EMPTY_TAB_DESCRIPTIONS[tab];
}

export function referenceTierLabel(tier: number): string {
  if (tier === 1) return "一阶";
  if (tier === 2) return "二阶";
  if (tier === 3) return "三阶";
  return `${tier} 阶`;
}

export type ReferenceTab = "units" | "formations" | "tech";

export interface ReferenceTabDefinition {
  readonly id: ReferenceTab;
  readonly label: string;
}

export const REFERENCE_TABS: readonly ReferenceTabDefinition[] = Object.freeze([
  Object.freeze({ id: "units", label: "兵种" }),
  Object.freeze({ id: "formations", label: "阵法" }),
  Object.freeze({ id: "tech", label: "科技" }),
]);

export const REFERENCE_DEFAULT_TAB: ReferenceTab = "units";

export interface ReferenceUnitStat {
  readonly label: string;
  readonly value: string;
}

export interface ReferenceUnitItem {
  readonly id: string;
  readonly name: string;
  readonly statText: string;
  readonly stats: readonly ReferenceUnitStat[];
  readonly roleText: string;
  readonly tag: string;
}

export interface ReferenceFormationItem {
  readonly id: string;
  readonly name: string;
  readonly generalName: string;
  readonly sizeText: string;
  readonly bonusText: string;
  readonly slotLines: readonly string[];
}

export interface ReferenceTechTierItem {
  readonly tier: number;
  readonly name: string;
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

export interface ReferenceModel {
  readonly hasData: boolean;
  readonly units: readonly ReferenceUnitItem[];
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
  wall_regen_per_round: "每轮修墙",
  wall_damage_bonus_pct: "对墙增伤",
  gold_per_round_add: "每回合金币",
});

const TAG_LABELS: Readonly<Record<string, string>> = Object.freeze({
  front: "前排",
  back: "后排",
  flank: "侧翼",
  melee: "近战",
  ranged: "远程",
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

function roleTextOf(row: Record<string, unknown>): string {
  const tags = row.tags;
  const labels: string[] = [];
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (typeof tag !== "string") continue;
      const label = TAG_LABELS[tag];
      if (label && !labels.includes(label)) {
        labels.push(label);
      }
    }
  }
  if (labels.length === 0) {
    const role = asString(row.role);
    if (role !== null && TAG_LABELS[role]) {
      labels.push(TAG_LABELS[role]);
    }
  }
  return labels.join(" · ");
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
    const parts: string[] = [];
    const stats: ReferenceUnitStat[] = [];
    const pushStat = (label: string, value: number | null): void => {
      if (value === null) return;
      const text = String(value);
      parts.push(`${label} ${text}`);
      stats.push(Object.freeze({ label, value: text }));
    };
    pushStat("攻", attack);
    pushStat("防", defense);
    pushStat("生命", hp);
    pushStat("射程", rangeValue);
    const tag = asString(row.range_type) === "ranged" ? "远程" : "近战";
    const roleText = roleTextOf(row);
    items.push(
      Object.freeze({
        id,
        name,
        statText: parts.join(" · "),
        stats: Object.freeze(stats),
        roleText,
        tag,
      }),
    );
  }
  return Object.freeze(items);
}

const BONUS_LABELS: Readonly<Record<string, string>> = Object.freeze({
  hp: "生命上限",
  attack: "攻击",
});

const FORMATION_LINE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  front: "前排",
  back: "后排",
  mid: "中排",
  middle: "中排",
});

function slotPercentText(value: number): string {
  const percent = value / 10;
  if (Number.isInteger(percent)) return `${percent}%`;
  return `${Math.round(percent * 10) / 10}%`;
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
    const generalName = general?.name ?? formation.generalId;
    const sizeText =
      formation.minTotal === formation.maxTotal
        ? `${formation.minTotal} 人阵`
        : `${formation.minTotal}–${formation.maxTotal} 人阵`;
    const slotLines = formation.slots.map((slot) => {
      const required =
        slot.requiredUnitId === "@general"
          ? "武将"
          : slot.requiredUnitId !== null
            ? catalog.getUnitName(slot.requiredUnitId)
            : ({
                front: "前排单位",
                back: "后排单位",
                melee: "近战单位",
                ranged: "远程单位",
                shield: "盾兵单位",
                pierce: "穿刺单位",
                flank: "侧翼单位",
                cavalry: "骑兵单位",
                siege: "攻城单位",
              } as Record<string, string>)[slot.requiredTag ?? ""] ?? `标签:${slot.requiredTag ?? ""}`;
      const line =
        FORMATION_LINE_LABELS[slot.line] ?? slot.line;
      const bonus = BONUS_LABELS[slot.bonusType] ?? slot.bonusType;
      return `${slot.slotIndex} ${line} ${required} · ${bonus} +${slotPercentText(slot.bonusValue)}`;
    });
    items.push(
      Object.freeze({
        id: formation.id,
        name: formation.name,
        generalName,
        sizeText,
        bonusText: formation.bonusText,
        slotLines: Object.freeze(slotLines),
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
  if (effectType === "attack_pct" || effectType === "hp_pct" || effectType === "wall_damage_bonus_pct") {
    if (appliesTo === null) return "全阵";
    if (appliesTo === "tag:all") return "全体己方兵种";
    if (appliesTo.startsWith("tag:")) {
      const tag = appliesTo.slice(4);
      const labels: Record<string, string> = { ranged: "远程兵种", shield: "盾兵", pierce: "穿刺兵种", cavalry: "骑兵", siege: "攻城兵种" };
      return labels[tag] ?? appliesTo;
    }
    return unitNames.get(appliesTo) ?? appliesTo;
  }
  if (effectType === "farm_yield_add" || effectType === "farm_slot_add") {
    return "屯田位";
  }
  if (
    effectType === "wall_damage_reduce" ||
    effectType === "wall_shield_add" ||
    effectType === "wall_regen_per_round"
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
    const rowName = asString(row.name) ?? key;
    let family = families.get(key);
    if (!family) {
      family = {
        id: key,
        name: rowName,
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
        name: rowName,
        tierText: referenceTierLabel(tier),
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
  const formations = buildFormations(tables);
  const techFamilies = buildTechFamilies(tables);
  return Object.freeze({
    hasData: units.length > 0 || formations.length > 0 || techFamilies.length > 0,
    units,
    formations,
    techFamilies,
  });
}
