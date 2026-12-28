import type {
  CombatFormationState,
  CombatSide,
  CombatTickResult,
  CombatUnitState,
} from "../combat/index.ts";
import type { BattleAllyTechView, BattleRecord } from "../match/index.ts";
import { adviceForReason } from "../formation/index.ts";
import type { FormationFailureReason } from "../formation/index.ts";
import { formatEffectValue, type TechEffectType } from "../tech/index.ts";

export const BATTLE_SCREEN_ID = "SCR-08" as const;
export const BATTLE_PAGE_ID = "SCR-08" as const;
export const BATTLE_STATE_IDS = Object.freeze({
  battle: "SCR08-B01",
  formed: "SCR08-B02",
  scatter: "SCR08-B03",
  barricadeHit: "SCR08-B04",
  lod: "SCR08-B05",
  doubleWall: "SCR08-B06",
  finalRatio: "SCR08-B07",
  roundEnd: "SCR08-B08",
  injury: "SCR08-B09",
} as const);
export const UNIT_DETAIL_OVERLAY_ID = "OVL-02" as const;

export const BATTLE_TOKEN_PX = 18 as const;
export const BATTLE_TOKEN_LOD_PX = 13 as const;
export const BATTLE_INJURY_PX = 10 as const;
export const BATTLE_INJURY_LOD_PX = 7 as const;
export const BATTLE_LOD_THRESHOLD = 100 as const;
export const BATTLE_HIT_SIZE = 88 as const;
export const BATTLE_TICK_MS = 100 as const;
export const BATTLE_BROADCAST_MAX = 3 as const;
export const BATTLE_BROADCAST_TTL_MS = 2400 as const;
export const BATTLE_FORMATION_BADGE_MS = 1200 as const;
export const BATTLE_FORMATION_BADGE_FADE_MS = 300 as const;
export const BATTLE_ROUND_END_MS = 600 as const;
export const BATTLE_ZOOM_BASE = 1 as const;
export const BATTLE_ZOOM_MIN = 0.4 as const;
export const BATTLE_ZOOM_MAX = 3 as const;
export const BATTLE_ZOOM_DEFAULT = 2 as const;
export const BATTLE_OPENING_MS = 500 as const;
export const BATTLE_ENTRY_MS = 320 as const;
export const BATTLE_ENTRY_INK_MS = 200 as const;
export const BATTLE_ENTRY_HUD_MS = 240 as const;
export const FORMATION_JOIN_RADIUS_HEX = 3 as const;

export const BATTLE_AUTO_HINT = "自动战斗中 · 不可操作";
export const BATTLE_ROUND_END_TEXT = "回合结束";
export const BATTLE_ENEMY_WALL_LABEL = "敌墙";
export const BATTLE_ALLY_WALL_LABEL = "己墙";
export const BATTLE_PENDING_ENTRY_LABEL = "待入场";
export const BATTLE_NO_PAUSE_NOTE = "无倍速 / 无暂停";
export const BATTLE_ZOOM_LABEL_PREFIX = "缩放";
export const BATTLE_DETAIL_CLOSE_LABEL = "×";
export const BATTLE_DETAIL_TITLE = "单位详情";
export const BATTLE_FORMATION_PHASE_LABELS = Object.freeze({
  placing: "排位中",
  formed: "成阵",
  buffer: "散阵",
} as const);

export type BattleUnitStateKind =
  | "marching"
  | "engaged"
  | "placing"
  | "formed"
  | "scattered"
  | "dead";

export const BATTLE_UNIT_STATE_LABELS: Readonly<
  Record<BattleUnitStateKind, string>
> = Object.freeze({
  marching: "行军",
  engaged: "接敌",
  placing: "排位中",
  formed: "成阵",
  scattered: "散阵",
  dead: "阵亡",
});

export type BattleInjuryLevel = "none" | "light" | "mid" | "heavy";

export const BATTLE_INJURY_LABELS: Readonly<
  Record<BattleInjuryLevel, string>
> = Object.freeze({
  none: "无",
  light: "轻伤",
  mid: "中伤",
  heavy: "重伤",
});

export const FORMATION_FAILURE_LABELS: Readonly<
  Record<FormationFailureReason, string>
> = Object.freeze({
  missing_unit_type: "缺兵种",
  out_of_range: "距离不足",
  engaged: "接敌",
  slot_blocked: "槽位受阻",
  replacement_failed: "补位失败",
});

export const FORMATION_SCATTER_REASON_LABELS: Readonly<
  Record<string, string>
> = Object.freeze({
  leader_died: "主将阵亡",
  below_threshold: "低于维持门槛",
  replacement_failed: "补位失败",
  buffer_expired: "溃散缓冲结束",
  timeout: "排位超时",
  detached: "成员脱节",
  stuck: "成员卡死",
  stalled: "全队停滞",
  member_died: "成员阵亡",
  engaged: "接敌",
  slot_blocked: "槽位受阻",
  out_of_range: "距离不足",
  missing_unit_type: "缺兵种",
});

export type BattleTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

function isFailureReason(value: unknown): value is FormationFailureReason {
  return typeof value === "string" && value in FORMATION_FAILURE_LABELS;
}

function rowString(
  row: Record<string, unknown>,
  key: string,
): string | null {
  const value = row[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function rowsOf(
  tables: BattleTableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  return Array.isArray(rows) ? rows : [];
}

export function lookupBattleName(
  tables: BattleTableRows,
  table: "units" | "generals" | "formations",
  id: string,
): string {
  for (const row of rowsOf(tables, table)) {
    if (row.id === id) {
      const name = rowString(row, "name");
      if (name !== null) return name;
    }
  }
  return id;
}

export interface FormationDefView {
  readonly id: string;
  readonly name: string;
  readonly generalId: string | null;
  readonly sizeClass: "small" | "large" | null;
  readonly required: readonly {
    readonly unitId: string;
    readonly label: string;
    readonly count: number;
  }[];
  readonly requiredLineupText: string;
}

export interface BattleFormationDefs {
  readonly byId: ReadonlyMap<string, FormationDefView>;
  readonly byGeneralId: ReadonlyMap<string, FormationDefView>;
}

export function buildBattleFormationDefs(
  tables: BattleTableRows,
): BattleFormationDefs {
  const slotRows = rowsOf(tables, "formation_slots");
  const byId = new Map<string, FormationDefView>();
  const byGeneralId = new Map<string, FormationDefView>();
  for (const row of rowsOf(tables, "formations")) {
    const id = rowString(row, "id");
    if (id === null) continue;
    if (row.enabled === false) continue;
    const name = lookupBattleName(tables, "formations", id);
    const generalId = rowString(row, "general_id");
    const sizeClassRaw = rowString(row, "size_class");
    const sizeClass =
      sizeClassRaw === "small" || sizeClassRaw === "large"
        ? sizeClassRaw
        : null;
    const tagLabels: Record<string, string> = {
      front: "前排",
      back: "后排",
      melee: "近战",
      ranged: "远程",
      shield: "盾兵",
      pierce: "穿刺",
      flank: "侧翼",
      cavalry: "骑兵",
      siege: "攻城",
    };
    const counts = new Map<string, { unitId: string; count: number }>();
    const ordered: string[] = [];
    for (const slot of slotRows) {
      if (slot.formation_id !== id) continue;
      const unitId = rowString(slot, "required_unit_id");
      const tag = rowString(slot, "required_tag");
      const key = unitId ?? (tag !== null ? `tag:${tag}` : null);
      if (key === null) continue;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { unitId: key, count: 1 });
        ordered.push(key);
      }
    }
    const required = ordered.map((key) => ({
      unitId: key,
      label:
        key === "@general"
          ? "武将"
          : key.startsWith("tag:")
            ? tagLabels[key.slice(4)] ?? key.slice(4)
            : lookupBattleName(tables, "units", key),
      count: counts.get(key)?.count ?? 1,
    }));
    const def: FormationDefView = Object.freeze({
      id,
      name,
      generalId,
      sizeClass,
      required: Object.freeze(required.map((entry) => Object.freeze(entry))),
      requiredLineupText: required
        .map((entry) => `${entry.label}×${entry.count}`)
        .join(" + "),
    });
    byId.set(id, def);
    if (generalId !== null && !byGeneralId.has(generalId)) {
      byGeneralId.set(generalId, def);
    }
  }
  return Object.freeze({ byId, byGeneralId });
}

export function classifyInjury(
  hp: number,
  maxHp: number,
): BattleInjuryLevel {
  if (!Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0) {
    return "none";
  }
  if (hp >= maxHp || hp <= 0) return "none";
  const ratio = hp / maxHp;
  if (ratio > 0.6) return "light";
  if (ratio > 0.3) return "mid";
  return "heavy";
}

export interface BattleFormationMemberView {
  readonly unitId: string;
  readonly slotIndex: number;
  readonly line: "front" | "back";
  readonly bonusType: "hp" | "attack";
  readonly bonusValue: number;
  readonly arrived: boolean;
}

export interface BattleFormationView {
  readonly formationId: string;
  readonly name: string;
  readonly side: CombatSide;
  readonly generalUnitId: string;
  readonly generalRefId: string;
  readonly phase: CombatFormationState["phase"];
  readonly phaseLabel: string;
  readonly sizeClass: "small" | "large";
  readonly bufferTicksRemaining: number;
  readonly replacementUnitId: string | null;
  readonly replacementSlotIndex: number | null;
  readonly members: readonly BattleFormationMemberView[];
}

export interface BattleWallView {
  readonly side: "enemy" | "ally";
  readonly hp: number;
  readonly maxHp: number;
  readonly ratio: number;
  readonly hpText: string;
  readonly percentText: string;
  readonly shieldRemaining: number;
  readonly shieldQuota: number;
  readonly pendingEntry: number | null;
}

export interface BattleTokenView {
  readonly id: string;
  readonly side: CombatSide;
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly name: string;
  readonly glyph: string;
  readonly status: CombatUnitState["status"];
  readonly cell: { readonly q: number; readonly r: number } | null;
  readonly nextCell: { readonly q: number; readonly r: number } | null;
  readonly hexProgress: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly hpRatio: number;
  readonly hpText: string;
  readonly attack: number;
  readonly defense: number;
  readonly rangeType: "melee" | "ranged";
  readonly rangeValue: number;
  readonly rangeText: string;
  readonly injury: BattleInjuryLevel;
  readonly injuryLabel: string;
  readonly stateKind: BattleUnitStateKind;
  readonly stateLabel: string;
  readonly formationId: string | null;
  readonly formationName: string | null;
  readonly formationSlotIndex: number | null;
  readonly scatterLine: boolean;
  readonly soloActive: boolean;
  readonly dead: boolean;
}

export interface BattleGeneralAdviceView {
  readonly generalUnitId: string;
  readonly generalRefId: string;
  readonly generalName: string;
  readonly formationId: string;
  readonly formationName: string;
  readonly reason: FormationFailureReason;
  readonly reasonLabel: string;
  readonly advice: string;
  readonly missingUnitIds: readonly string[];
  readonly tick: number;
}

export type BattleBroadcastKind = "formed" | "scatter" | "advice";

export interface BattleBroadcast {
  readonly id: string;
  readonly kind: BattleBroadcastKind;
  readonly tick: number;
  readonly atMs: number;
  readonly expiresAtMs: number;
  readonly side: CombatSide;
  readonly generalUnitId: string | null;
  readonly formationId: string | null;
  readonly formationName: string | null;
  readonly reason: string | null;
  readonly reasonLabel: string | null;
  readonly text: string;
}

export interface BattleFormationBadge {
  readonly formationId: string;
  readonly name: string;
  readonly side: CombatSide;
  readonly generalUnitId: string;
  readonly tick: number;
  readonly atMs: number;
  readonly steadyUntilMs: number;
  readonly expiresAtMs: number;
}

export interface BattleView {
  readonly screenId: typeof BATTLE_SCREEN_ID;
  readonly pageId: typeof BATTLE_PAGE_ID;
  readonly round: number;
  readonly tick: number;
  readonly tickIndex: number;
  readonly tickCount: number;
  readonly durationMs: number;
  readonly finished: boolean;
  readonly result: string | null;
  readonly reason: string | null;
  readonly lod: boolean;
  readonly onFieldCount: number;
  readonly tokenSizePx: number;
  readonly injurySizePx: number;
  readonly tokens: readonly BattleTokenView[];
  readonly deadTokens: readonly BattleTokenView[];
  readonly formations: readonly BattleFormationView[];
  readonly generalAdvice: readonly BattleGeneralAdviceView[];
  readonly walls: {
    readonly enemy: BattleWallView;
    readonly ally: BattleWallView;
  };
  readonly broadcasts: readonly BattleBroadcast[];
  readonly visibleBroadcasts: readonly BattleBroadcast[];
  readonly formationBadges: readonly BattleFormationBadge[];
}

function glyphOf(name: string): string {
  const chars = Array.from(name);
  return chars.length > 0 ? chars[0] : "?";
}

function resolveStateKind(
  unit: CombatUnitState,
  formation: BattleFormationView | undefined,
  engagedIds: ReadonlySet<string>,
): BattleUnitStateKind {
  if (unit.hp <= 0) return "dead";
  if (formation !== undefined) {
    if (formation.phase === "placing") return "placing";
    if (formation.phase === "formed") return "formed";
    return "scattered";
  }
  if (unit.scatterLine) return "scattered";
  if (engagedIds.has(unit.id)) return "engaged";
  return "marching";
}

export function tickIndexForElapsed(
  record: BattleRecord,
  elapsedMs: number,
): number {
  const count = record.ticks.length;
  if (count === 0) return 0;
  const index = Math.floor(Math.max(0, elapsedMs) / BATTLE_TICK_MS);
  return Math.max(0, Math.min(count - 1, index));
}

function buildBroadcasts(
  ticks: readonly CombatTickResult[],
  tables: BattleTableRows,
): {
  readonly broadcasts: readonly BattleBroadcast[];
  readonly formationBadges: readonly BattleFormationBadge[];
} {
  const broadcasts: BattleBroadcast[] = [];
  const formationBadges: BattleFormationBadge[] = [];
  for (let tickIndex = 0; tickIndex < ticks.length; tickIndex += 1) {
    const tickResult = ticks[tickIndex];
    const tick = tickResult.tick;
    const atMs = tick * BATTLE_TICK_MS;
    const events = tickResult.formationEvents;
    for (let eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
      const event = events[eventIndex];
      const base = {
        id: `${tick}:${eventIndex}:${event.type}`,
        tick,
        atMs,
        expiresAtMs: atMs + BATTLE_BROADCAST_TTL_MS,
        side: event.side,
      };
      if (event.type === "formed") {
        const formationName = lookupBattleName(
          tables,
          "formations",
          event.formationId,
        );
        broadcasts.push(
          Object.freeze({
            ...base,
            kind: "formed" as const,
            generalUnitId: event.generalUnitId,
            formationId: event.formationId,
            formationName,
            reason: null,
            reasonLabel: null,
            text: `成阵：${formationName}`,
          }),
        );
        formationBadges.push(
          Object.freeze({
            formationId: event.formationId,
            name: formationName,
            side: event.side,
            generalUnitId: event.generalUnitId,
            tick,
            atMs,
            steadyUntilMs: atMs + BATTLE_FORMATION_BADGE_MS,
            expiresAtMs:
              atMs + BATTLE_FORMATION_BADGE_MS + BATTLE_FORMATION_BADGE_FADE_MS,
          }),
        );
      } else if (event.type === "scatter") {
        const formationName = lookupBattleName(
          tables,
          "formations",
          event.formationId,
        );
        const reasonLabel =
          FORMATION_SCATTER_REASON_LABELS[event.reason] ?? event.reason;
        broadcasts.push(
          Object.freeze({
            ...base,
            kind: "scatter" as const,
            generalUnitId: event.generalUnitId,
            formationId: event.formationId,
            formationName,
            reason: event.reason,
            reasonLabel,
            text: `散阵：${reasonLabel}`,
          }),
        );
      } else if (event.type === "advice") {
        const formationName = lookupBattleName(
          tables,
          "formations",
          event.formationId,
        );
        broadcasts.push(
          Object.freeze({
            ...base,
            kind: "advice" as const,
            generalUnitId: event.generalUnitId,
            formationId: event.formationId,
            formationName,
            reason: event.reason,
            reasonLabel: FORMATION_FAILURE_LABELS[event.reason],
            text: `建议：${event.advice}`,
          }),
        );
      }
    }
  }
  return Object.freeze({
    broadcasts: Object.freeze(broadcasts),
    formationBadges: Object.freeze(formationBadges),
  });
}

export function buildBattleBroadcastTimeline(
  record: BattleRecord,
  tables: BattleTableRows,
): {
  readonly broadcasts: readonly BattleBroadcast[];
  readonly formationBadges: readonly BattleFormationBadge[];
} {
  return buildBroadcasts(record.ticks, tables);
}

export function visibleBattleBroadcasts(
  broadcasts: readonly BattleBroadcast[],
  elapsedMs: number,
  max: number = BATTLE_BROADCAST_MAX,
): readonly BattleBroadcast[] {
  const visible = broadcasts.filter(
    (entry) => entry.atMs <= elapsedMs && elapsedMs < entry.expiresAtMs,
  );
  return Object.freeze(
    visible.length > max ? visible.slice(visible.length - max) : visible,
  );
}

export function visibleFormationBadges(
  badges: readonly BattleFormationBadge[],
  elapsedMs: number,
): readonly BattleFormationBadge[] {
  return Object.freeze(
    badges.filter(
      (badge) => badge.atMs <= elapsedMs && elapsedMs < badge.expiresAtMs,
    ),
  );
}

export function formationBadgeAlpha(
  badge: BattleFormationBadge,
  elapsedMs: number,
): number {
  if (elapsedMs <= badge.steadyUntilMs) return 1;
  const remaining = badge.expiresAtMs - elapsedMs;
  if (remaining <= 0) return 0;
  return Math.max(
    0,
    Math.min(
      1,
      remaining / BATTLE_FORMATION_BADGE_FADE_MS,
    ),
  );
}

function makeWallView(
  side: "enemy" | "ally",
  wall: {
    readonly wallHp: number;
    readonly wallHpMax: number;
    readonly shieldRemaining: number;
    readonly shieldQuota: number;
  },
  pendingEntry: number | null,
): BattleWallView {
  const maxHp = Math.max(0, wall.wallHpMax);
  const hp = Math.max(0, wall.wallHp);
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  return Object.freeze({
    side,
    hp,
    maxHp,
    ratio,
    hpText: String(Math.round(hp)),
    percentText: `${Math.round(ratio * 100)}%`,
    shieldRemaining: wall.shieldRemaining,
    shieldQuota: wall.shieldQuota,
    pendingEntry,
  });
}

export function buildBattleView(
  record: BattleRecord,
  tables: BattleTableRows = {},
  elapsedOrIndex:
    | { readonly tickIndex: number }
    | { readonly elapsedMs: number }
    | number = { tickIndex: 0 },
): BattleView {
  const ticks = record.ticks;
  let tickIndex = 0;
  if (typeof elapsedOrIndex === "number") {
    tickIndex = elapsedOrIndex;
  } else if ("elapsedMs" in elapsedOrIndex) {
    tickIndex = tickIndexForElapsed(record, elapsedOrIndex.elapsedMs);
  } else {
    tickIndex = elapsedOrIndex.tickIndex;
  }
  const clampedIndex =
    ticks.length === 0 ? 0 : Math.max(0, Math.min(ticks.length - 1, tickIndex));
  const tickResult = ticks[clampedIndex] ?? null;
  const state = tickResult?.state ?? record.result.state;
  // Renderer interpolation must follow the cell the unit will actually move to
  // next. The movement core's speculative previewNextCell can differ from the
  // real next move (blocked/detour/formation/goal changes), which made tokens
  // appear to teleport or stand still. Resolve it from the recorded tick chain.
  const actualNextCellById = new Map<
    string,
    { readonly q: number; readonly r: number } | null
  >();
  for (const unit of state.units) {
    if (
      unit.cell === null ||
      unit.hp <= 0 ||
      unit.status !== "on_field"
    ) {
      actualNextCellById.set(unit.id, null);
      continue;
    }
    let nextCell: { readonly q: number; readonly r: number } | null = null;
    for (let index = clampedIndex + 1; index < ticks.length; index += 1) {
      const futureUnit = ticks[index]?.state.units.find(
        (entry) => entry.id === unit.id,
      );
      if (
        futureUnit === undefined ||
        futureUnit.cell === null ||
        futureUnit.hp <= 0 ||
        futureUnit.status !== "on_field"
      ) {
        break;
      }
      if (
        futureUnit.cell.q !== unit.cell.q ||
        futureUnit.cell.r !== unit.cell.r
      ) {
        nextCell = { q: futureUnit.cell.q, r: futureUnit.cell.r };
        break;
      }
    }
    actualNextCellById.set(unit.id, nextCell);
  }
  const formationDefs = buildBattleFormationDefs(tables);
  const formationResults = buildBroadcasts(
    ticks.slice(0, clampedIndex + 1),
    tables,
  );

  const formations: BattleFormationView[] = state.formations.map((inst) => {
    const def = formationDefs.byId.get(inst.formationId);
    return Object.freeze({
      formationId: inst.formationId,
      name: def?.name ?? lookupBattleName(tables, "formations", inst.formationId),
      side: inst.side,
      generalUnitId: inst.generalUnitId,
      generalRefId: inst.generalRefId,
      phase: inst.phase,
      phaseLabel: BATTLE_FORMATION_PHASE_LABELS[inst.phase],
      sizeClass: inst.sizeClass,
      bufferTicksRemaining: inst.bufferTicksRemaining,
      replacementUnitId: inst.replacementUnitId,
      replacementSlotIndex: inst.replacementSlotIndex,
      members: Object.freeze(
        inst.members.map((member) => Object.freeze({ ...member })),
      ),
    });
  });
  const formationByUnit = new Map<
    string,
    { readonly formation: BattleFormationView; readonly slotIndex: number | null }
  >();
  for (const formation of formations) {
    for (const member of formation.members) {
      formationByUnit.set(member.unitId, {
        formation,
        slotIndex: member.slotIndex,
      });
    }
  }

  const engagedIds = new Set<string>();
  if (tickResult !== null) {
    for (const attack of tickResult.attacks) {
      engagedIds.add(attack.attackerId);
    }
  }

  const buildToken = (
    unit: CombatUnitState,
    forceDead: boolean,
  ): BattleTokenView => {
    const formationInfo = formationByUnit.get(unit.id);
    const formation = formationInfo?.formation;
    const stateKind: BattleUnitStateKind = forceDead
      ? "dead"
      : resolveStateKind(unit, formation, engagedIds);
    const name = lookupBattleName(
      tables,
      unit.kind === "general" ? "generals" : "units",
      unit.refId,
    );
    const injury =
      forceDead || unit.hp <= 0
        ? "none"
        : classifyInjury(unit.hp, unit.maxHp);
    const hpRatio =
      unit.maxHp > 0 ? Math.max(0, Math.min(1, unit.hp / unit.maxHp)) : 0;
    const formationDef = formationDefs.byId.get(
      unit.formationId ?? formation?.formationId ?? "",
    );
    const formationId = formation?.formationId ?? unit.formationId ?? null;
    const actualNextCell = forceDead
      ? null
      : (actualNextCellById.get(unit.id) ?? null);
    return Object.freeze({
      id: unit.id,
      side: unit.side,
      kind: unit.kind,
      refId: unit.refId,
      name,
      glyph: glyphOf(name),
      status: unit.status,
      cell: unit.cell === null ? null : Object.freeze({ ...unit.cell }),
      nextCell:
        actualNextCell === null
          ? null
          : Object.freeze({ q: actualNextCell.q, r: actualNextCell.r }),
      hexProgress: unit.hexProgress,
      hp: unit.hp,
      maxHp: unit.maxHp,
      hpRatio,
      hpText: `${unit.hp}/${unit.maxHp}`,
      attack: unit.attack,
      defense: unit.defense,
      rangeType: unit.rangeType,
      rangeValue: unit.rangeValue,
      rangeText: `${unit.rangeType === "melee" ? "近战" : "远程"} ${unit.rangeValue}`,
      injury,
      injuryLabel: BATTLE_INJURY_LABELS[injury],
      stateKind,
      stateLabel: BATTLE_UNIT_STATE_LABELS[stateKind],
      formationId,
      formationName:
        formation?.name ??
        (formationDef?.name ??
          (formationId !== null
            ? lookupBattleName(tables, "formations", formationId)
            : null)),
      formationSlotIndex:
        formationInfo?.slotIndex ?? unit.formationSlotIndex ?? null,
      scatterLine: unit.scatterLine,
      soloActive: unit.soloActive,
      dead: forceDead || unit.hp <= 0,
    });
  };

  const tokens = state.units.map((unit) => buildToken(unit, unit.hp <= 0));
  const liveIds = new Set(tokens.map((token) => token.id));
  const deadTokens: BattleTokenView[] = [];
  const deadSeen = new Set<string>();
  const lastKnown = new Map<string, CombatUnitState>();
  for (let index = 0; index <= clampedIndex && index < ticks.length; index += 1) {
    const tick = ticks[index];
    for (const unit of tick.state.units) {
      lastKnown.set(unit.id, unit);
    }
    for (const deadId of tick.deaths) {
      if (liveIds.has(deadId) || deadSeen.has(deadId)) continue;
      const previous = lastKnown.get(deadId);
      if (!previous) continue;
      deadSeen.add(deadId);
      const deadUnit: CombatUnitState = { ...previous, hp: 0 };
      deadTokens.push(buildToken(deadUnit, true));
    }
  }

  const generalAdviceMap = new Map<
    string,
    {
      generalUnitId: string;
      generalRefId: string;
      formationId: string;
      reason: FormationFailureReason;
      advice: string;
      missingUnitIds: readonly string[];
      tick: number;
    }
  >();
  for (let index = 0; index <= clampedIndex && index < ticks.length; index += 1) {
    const tick = ticks[index];
    for (const event of tick.formationEvents) {
      if (event.type === "formed") {
        generalAdviceMap.delete(event.generalUnitId);
      } else if (event.type === "advice") {
        if (event.generalUnitId === null) continue;
        generalAdviceMap.set(event.generalUnitId, {
          generalUnitId: event.generalUnitId,
          generalRefId: event.generalRefId,
          formationId: event.formationId,
          reason: event.reason,
          advice: event.advice,
          missingUnitIds: event.missingUnitIds,
          tick: event.tick,
        });
      } else if (
        event.type === "placement_cancelled" &&
        isFailureReason(event.reason)
      ) {
        const existing = generalAdviceMap.get(event.generalUnitId);
        if (existing === undefined || existing.tick < event.tick) {
          const refUnit = state.units.find(
            (unit) => unit.id === event.generalUnitId,
          );
          generalAdviceMap.set(event.generalUnitId, {
            generalUnitId: event.generalUnitId,
            generalRefId: refUnit?.refId ?? "",
            formationId: event.formationId,
            reason: event.reason,
            advice: adviceForReason(event.reason),
            missingUnitIds: Object.freeze([]),
            tick: event.tick,
          });
        }
      }
    }
  }
  const generalAdvice: BattleGeneralAdviceView[] = [...generalAdviceMap.values()].map(
    (entry) => {
      const generalRefId =
        entry.generalRefId.length > 0
          ? entry.generalRefId
          : (state.units.find((unit) => unit.id === entry.generalUnitId)
              ?.refId ?? "");
      const def = formationDefs.byId.get(entry.formationId);
      return Object.freeze({
        generalUnitId: entry.generalUnitId,
        generalRefId,
        generalName: lookupBattleName(tables, "generals", generalRefId),
        formationId: entry.formationId,
        formationName:
          def?.name ?? lookupBattleName(tables, "formations", entry.formationId),
        reason: entry.reason,
        reasonLabel: FORMATION_FAILURE_LABELS[entry.reason],
        advice: entry.advice,
        missingUnitIds: entry.missingUnitIds,
        tick: entry.tick,
      });
    },
  );

  const onFieldUnits = state.units.filter(
    (unit) => unit.status === "on_field" && unit.hp > 0,
  );
  const onFieldCount = onFieldUnits.length;
  const lod = onFieldCount >= BATTLE_LOD_THRESHOLD;
  const pendingEntry = state.units.filter(
    (unit) => unit.side === "ally" && unit.status === "pending_entry",
  ).length;

  const elapsedMs =
    (tickResult?.tick ?? clampedIndex + 1) * BATTLE_TICK_MS;
  const durationMs =
    record.durationMs > 0
      ? record.durationMs
      : record.ticks.length * BATTLE_TICK_MS;

  return Object.freeze({
    screenId: BATTLE_SCREEN_ID,
    pageId: BATTLE_PAGE_ID,
    round: record.round,
    tick: tickResult?.tick ?? 0,
    tickIndex: clampedIndex,
    tickCount: ticks.length,
    durationMs,
    finished: tickResult?.finished ?? false,
    result: tickResult?.result ?? null,
    reason: tickResult?.reason ?? null,
    lod,
    onFieldCount,
    tokenSizePx: lod ? BATTLE_TOKEN_LOD_PX : BATTLE_TOKEN_PX,
    injurySizePx: lod ? BATTLE_INJURY_LOD_PX : BATTLE_INJURY_PX,
    tokens: Object.freeze(tokens),
    deadTokens: Object.freeze(deadTokens),
    formations: Object.freeze(formations),
    generalAdvice: Object.freeze(generalAdvice),
    walls: Object.freeze({
      enemy: makeWallView("enemy", state.walls.enemy, null),
      ally: makeWallView("ally", state.walls.ally, pendingEntry),
    }),
    broadcasts: formationResults.broadcasts,
    visibleBroadcasts: visibleBattleBroadcasts(
      formationResults.broadcasts,
      elapsedMs,
    ),
    formationBadges: visibleFormationBadges(
      formationResults.formationBadges,
      elapsedMs,
    ),
  });
}

export interface BattleTechBonusView {
  readonly techId: string;
  readonly familyId: string;
  readonly name: string;
  readonly tier: number;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly effectText: string;
}

export interface BattleUnitDetailView {
  readonly overlayId: typeof UNIT_DETAIL_OVERLAY_ID;
  readonly unitId: string;
  readonly name: string;
  readonly kind: "unit" | "general";
  readonly isGeneral: boolean;
  readonly side: CombatSide;
  readonly sideLabel: string;
  readonly glyph: string;
  readonly stateKind: BattleUnitStateKind;
  readonly stateLabel: string;
  readonly injury: BattleInjuryLevel;
  readonly injuryLabel: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly hpText: string;
  readonly hpRatio: number;
  readonly attack: number;
  readonly defense: number;
  readonly rangeText: string;
  readonly formationId: string | null;
  readonly formationName: string | null;
  readonly formationSlotIndex: number | null;
  readonly requiredLineupText: string | null;
  readonly failureReason: FormationFailureReason | null;
  readonly failureReasonLabel: string | null;
  readonly advice: string | null;
  readonly joinRadiusHex: number;
  readonly techBonuses: readonly BattleTechBonusView[];
  readonly dead: boolean;
}

const TECH_UNIT_EFFECT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  attack_pct: "攻击",
  hp_pct: "生命",
});

function techMatchesUnit(
  appliesTo: string | null,
  refId: string,
  unitTags: readonly string[],
): boolean {
  if (appliesTo === null) return false;
  if (appliesTo.startsWith("tag:")) {
    const tag = appliesTo.slice(4);
    if (tag === "all") return true;
    return unitTags.includes(tag);
  }
  return appliesTo === refId;
}

function buildUnitTechBonuses(
  side: CombatSide,
  refId: string,
  techSelections: readonly BattleAllyTechView[] | undefined,
  unitTags: readonly string[] = [],
): readonly BattleTechBonusView[] {
  if (side !== "ally" || !Array.isArray(techSelections)) {
    return Object.freeze([]);
  }
  const bonuses: BattleTechBonusView[] = [];
  for (const tech of techSelections) {
    if (!techMatchesUnit(tech.appliesTo, refId, unitTags)) continue;
    if (tech.effectType !== "attack_pct" && tech.effectType !== "hp_pct") {
      continue;
    }
    const label = TECH_UNIT_EFFECT_LABELS[tech.effectType] ?? tech.effectType;
    bonuses.push(
      Object.freeze({
        techId: tech.techId,
        familyId: tech.familyId,
        name: tech.name,
        tier: tech.tier,
        effectType: tech.effectType,
        effectValue: tech.effectValue,
        effectText: `${label} +${formatEffectValue(tech.effectType, tech.effectValue)}`,
      }),
    );
  }
  return Object.freeze(
    bonuses.sort((left, right) =>
      left.familyId < right.familyId ? -1 : left.familyId > right.familyId ? 1 : 0,
    ),
  );
}

function unitTagsFromTables(tables: BattleTableRows, refId: string): readonly string[] {
  const rows = tables.units;
  if (!Array.isArray(rows)) return [];
  for (const row of rows) {
    if (row && typeof row === "object" && (row as Record<string, unknown>).id === refId) {
      const tags = (row as Record<string, unknown>).tags;
      return Array.isArray(tags) ? tags.map(String) : [];
    }
  }
  return [];
}

export function buildBattleUnitDetail(
  view: BattleView,
  unitId: string,
  tables: BattleTableRows = {},
  techSelections?: readonly BattleAllyTechView[],
): BattleUnitDetailView | null {
  let token: BattleTokenView | undefined = view.tokens.find(
    (entry) => entry.id === unitId,
  );
  if (token === undefined) {
    token = view.deadTokens.find((entry) => entry.id === unitId);
  }
  if (token === undefined) return null;
  const isGeneral = token.kind === "general";
  const formationDefs = buildBattleFormationDefs(tables);
  const formationDef =
    (token.formationId !== null
      ? formationDefs.byId.get(token.formationId)
      : undefined) ?? formationDefs.byGeneralId.get(token.refId);
  const adviceEntry = isGeneral
    ? view.generalAdvice.find((entry) => entry.generalUnitId === unitId) ??
      null
    : null;
  return Object.freeze({
    overlayId: UNIT_DETAIL_OVERLAY_ID,
    unitId: token.id,
    name: token.name,
    kind: token.kind,
    isGeneral,
    side: token.side,
    sideLabel: token.side === "ally" ? "己方" : "敌方",
    glyph: token.glyph,
    stateKind: token.stateKind,
    stateLabel: token.stateLabel,
    injury: token.injury,
    injuryLabel: token.injuryLabel,
    hp: token.hp,
    maxHp: token.maxHp,
    hpText: token.hpText,
    hpRatio: token.hpRatio,
    attack: token.attack,
    defense: token.defense,
    rangeText: token.rangeText,
    formationId: formationDef?.id ?? token.formationId,
    formationName:
      token.formationName ?? formationDef?.name ?? null,
    formationSlotIndex: token.formationSlotIndex,
    requiredLineupText: isGeneral
      ? (formationDef?.requiredLineupText ?? null)
      : null,
    failureReason: adviceEntry?.reason ?? null,
    failureReasonLabel: adviceEntry?.reasonLabel ?? null,
    advice: adviceEntry?.advice ?? null,
    joinRadiusHex: FORMATION_JOIN_RADIUS_HEX,
    techBonuses: buildUnitTechBonuses(token.side, token.refId, techSelections, unitTagsFromTables(tables, token.refId)),
    dead: token.dead,
  });
}

export function resolveBattleStateId(
  elapsedMs: number,
  durationMs: number,
  lod: boolean,
): string {
  if (durationMs > 0 && elapsedMs >= durationMs) {
    return BATTLE_STATE_IDS.roundEnd;
  }
  return lod ? BATTLE_STATE_IDS.lod : BATTLE_STATE_IDS.battle;
}
