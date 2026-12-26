import {
  createBarracksConfig,
  type BarracksConfig,
  type CharacterDef,
  type DeployedEntity,
  type FarmSlot,
  type GeneralDef,
  type UnitDef,
} from "../barracks/index.ts";
import type {
  BattlefieldUnitSnapshot,
  MatchPhase,
  MatchResult,
  MatchSide,
  PublicMatchSnapshot,
  RevealSummary,
  SideMatchSnapshot,
  WallSnapshot,
} from "../match/index.ts";
import type { TechOffer, TechOption } from "../tech/index.ts";

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

export type TableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface AiFormationSlotRule {
  readonly slotIndex: number;
  readonly unitId: string | null;
  readonly tag: string | null;
}

export interface AiFormationRule {
  readonly formationId: string;
  readonly generalId: string;
  readonly requiredUnits: readonly string[];
  readonly requiredTags: readonly string[];
  readonly requiredSlots: readonly AiFormationSlotRule[];
}

export interface AiConfig {
  readonly configVersion: string;
  readonly difficultyTier: 1;
  readonly cheatHiddenInfo: false;
  readonly barracks: BarracksConfig;
  readonly unitTags: Readonly<Record<string, readonly string[]>>;
  readonly aiParams: Readonly<Record<string, unknown>>;
  readonly formationsByGeneral: Readonly<Record<string, AiFormationRule>>;
  readonly formationByGeneral?: (generalId: string) => AiFormationRule | null;
}

export type AiDecisionRule =
  | "general_first"
  | "farm_guarantee"
  | "fill_formation"
  | "supplement_units"
  | "recruit_for_formation"
  | "refresh_for_formation"
  | "recruit_remaining_gold"
  | "tech_main_unit"
  | "tech_owned_family"
  | "tech_generic"
  | "tech_default"
  | "no_legal_op_lock";

export type AiDecisionKind =
  | "deploy_general"
  | "recruit_farmer"
  | "deploy_unit_target"
  | "deploy_unit"
  | "recruit"
  | "refresh"
  | "tech_confirm"
  | "lock";

export interface AiDecision {
  readonly kind: AiDecisionKind;
  readonly rule: AiDecisionRule;
  readonly rationale: string;
  readonly slotIndex?: number;
  readonly farmSlotIndex?: number;
  readonly optionId?: string;
  readonly targetFormationId?: string | null;
  readonly missingUnitIds?: readonly string[];
}

export interface AiPublicObservation {
  readonly phase: MatchPhase;
  readonly round: number;
  readonly roundsTotal: number;
  readonly remainingMs: number;
  readonly techRound: boolean;
  readonly playerLocked: boolean;
  readonly aiLocked: boolean;
  readonly walls: {
    readonly player: WallSnapshot;
    readonly ai: WallSnapshot;
  };
  readonly battlefield: readonly BattlefieldUnitSnapshot[];
  readonly reveal: RevealSummary | null;
  readonly result: MatchResult | null;
}

export interface AiOwnObservation {
  readonly side: MatchSide;
  readonly canAct: boolean;
  readonly canLock: boolean;
  readonly canUseTech: boolean;
  readonly techConfirmed: boolean;
  readonly selectedGenerals: readonly string[];
  readonly round: number;
  readonly gold: number;
  readonly foodCapacityCurrent: number;
  readonly foodCap: number;
  readonly farmYieldPerSlot: number;
  readonly barracksSlots: readonly (string | null)[];
  readonly farmSlots: readonly FarmSlot[];
  readonly units: readonly DeployedEntity[];
  readonly techSelectedFamilyIds: readonly string[];
  readonly techOffer: TechOffer | null;
  readonly techProvisionalOptionId: string | null;
  readonly techConfirmedOptionId: string | null;
}

export interface AiObservation {
  readonly public: AiPublicObservation;
  readonly own: AiOwnObservation;
}

export interface AiDecisionRecord {
  readonly seq: number;
  readonly side: MatchSide;
  readonly round: number;
  readonly clockMs: number;
  readonly kind: AiDecisionKind;
  readonly rule: AiDecisionRule;
  readonly action: string;
  readonly slotIndex: number | null;
  readonly farmSlotIndex: number | null;
  readonly optionId: string | null;
  readonly targetFormationId: string | null;
  readonly missingUnitIds: readonly string[];
  readonly ok: boolean;
  readonly failureCode: string | null;
  readonly rationale: string;
  readonly goldBefore: number;
  readonly goldAfter: number;
}

export interface ReplayAiDecision {
  readonly seq: number;
  readonly side: MatchSide;
  readonly round: number;
  readonly clockMs: number;
  readonly kind: AiDecisionKind;
  readonly rule: AiDecisionRule;
  readonly action: string;
  readonly slotIndex: number | null;
  readonly farmSlotIndex: number | null;
  readonly optionId: string | null;
  readonly ok: boolean;
  readonly failureCode: string | null;
}

export interface AiActionResult {
  readonly ok: boolean;
  readonly action?: string;
  readonly code?: string;
  readonly message?: string;
}

export interface AiMatchPort {
  getState(now?: number): PublicMatchSnapshot;
  getSideState(side: MatchSide, now?: number): SideMatchSnapshot;
  recruit(side: MatchSide, now: number): AiActionResult;
  deploySlot(
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): AiActionResult;
  recruitFarmer(
    side: MatchSide,
    charSlotIndex: number,
    farmSlotIndex: number | null,
    now: number,
  ): AiActionResult;
  refreshSlot(
    side: MatchSide,
    slotIndex: number,
    now: number,
  ): AiActionResult;
  confirmTech(
    side: MatchSide,
    optionId: string | undefined,
    now: number,
  ): AiActionResult;
  lock(side: MatchSide, now: number): AiActionResult;
}

export interface CreateAiControllerOptions {
  readonly tables: TableRows;
  readonly side?: MatchSide;
  readonly config?: AiConfig;
  readonly onDecision?: (record: AiDecisionRecord) => void;
  readonly maxStepsPerTurn?: number;
}

export interface AiTurnResult {
  readonly side: MatchSide;
  readonly round: number;
  readonly acted: number;
  readonly locked: boolean;
  readonly timeoutLocked: boolean;
  readonly decisions: readonly AiDecisionRecord[];
}

export interface AiController {
  runTurn(now: number): AiTurnResult;
  getDecisionLog(): readonly AiDecisionRecord[];
  getReplayDecisions(): readonly ReplayAiDecision[];
  getConfig(): AiConfig;
}

function requireRows(
  tables: TableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new AiConfigError(`missing table: ${name}`);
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
      throw new AiConfigError(`${tableName} row has invalid key`);
    }
    if (result.has(key)) {
      throw new AiConfigError(`duplicate ${tableName} key: ${key}`);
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
    throw new AiConfigError(`${context}.${field} must be a non-empty string`);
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
    throw new AiConfigError(`${context}.${field} must be a safe integer`);
  }
  return value;
}

export function createAiConfig(tables: TableRows): AiConfig {
  const modeParams = paramMap(requireRows(tables, "mode_params"), "mode_params");
  const tiers = modeParams.get("ai_difficulty_tiers");
  if (tiers !== 1) {
    throw new AiConfigError(
      `mode_params.ai_difficulty_tiers must be 1 for the first-version normal AI, got ${String(tiers)}`,
    );
  }
  const cheat = modeParams.get("ai_cheat_hidden_info");
  if (cheat !== false) {
    throw new AiConfigError(
      `mode_params.ai_cheat_hidden_info must be false, got ${String(cheat)}`,
    );
  }
  const barracks = createBarracksConfig(tables);
  const formationRows = requireRows(tables, "formations");
  const slotRows = requireRows(tables, "formation_slots");

  const formationRowsById = new Map<
    string,
    { generalId: string; enabled: boolean }
  >();
  for (let index = 0; index < formationRows.length; index += 1) {
    const row = formationRows[index];
    const context = `formations[${index}]`;
    const id = expectString(row, "id", context);
    if (formationRowsById.has(id)) {
      throw new AiConfigError(`duplicate formation id: ${id}`);
    }
    const generalId = expectString(row, "general_id", context);
    if (!barracks.general(generalId)) {
      throw new AiConfigError(
        `${context}.general_id references unknown general: ${generalId}`,
      );
    }
    if (row.enabled !== true && row.enabled !== false) {
      throw new AiConfigError(`${context}.enabled must be boolean`);
    }
    formationRowsById.set(id, { generalId, enabled: row.enabled });
  }

  const slotsByFormation = new Map<
    string,
    { slotIndex: number; unitId: string | null; tag: string | null }[]
  >();
  for (let index = 0; index < slotRows.length; index += 1) {
    const row = slotRows[index];
    const context = `formation_slots[${index}]`;
    const formationId = expectString(row, "formation_id", context);
    if (!formationRowsById.has(formationId)) {
      throw new AiConfigError(
        `${context}.formation_id references unknown formation: ${formationId}`,
      );
    }
    const slotIndex = expectInt(row, "slot_index", context);
    const requiredUnitId =
      typeof row.required_unit_id === "string" && row.required_unit_id.length > 0
        ? row.required_unit_id
        : null;
    if (requiredUnitId === "@general") continue;
    if (requiredUnitId !== null && !barracks.unit(requiredUnitId)) {
      throw new AiConfigError(
        `${context}.required_unit_id references unknown unit: ${requiredUnitId}`,
      );
    }
    const requiredTag =
      typeof row.required_tag === "string" && row.required_tag.length > 0
        ? row.required_tag
        : null;
    const list = slotsByFormation.get(formationId);
    const entry = { slotIndex, unitId: requiredUnitId, tag: requiredTag };
    if (list) {
      list.push(entry);
    } else {
      slotsByFormation.set(formationId, [entry]);
    }
  }

  const rules: Record<string, AiFormationRule> = {};
  const byFormationId = new Map<string, AiFormationRule>();
  for (const [formationId, info] of formationRowsById) {
    if (!info.enabled) continue;
    const slots = [...(slotsByFormation.get(formationId) ?? [])].sort(
      (left, right) => left.slotIndex - right.slotIndex,
    );
    const requiredUnits = Object.freeze(
      slots.filter((slot) => slot.unitId !== null).map((slot) => slot.unitId as string),
    );
    const requiredTags = Object.freeze(
      slots.filter((slot) => slot.tag !== null).map((slot) => slot.tag as string),
    );
    const requiredSlots = Object.freeze(
      slots.map((slot) =>
        Object.freeze({ slotIndex: slot.slotIndex, unitId: slot.unitId, tag: slot.tag }),
      ),
    );
    const rule: AiFormationRule = Object.freeze({
      formationId,
      generalId: info.generalId,
      requiredUnits,
      requiredTags,
      requiredSlots,
    });
    if (rules[info.generalId]) {
      throw new AiConfigError(
        `general ${info.generalId} has multiple enabled formations`,
      );
    }
    rules[info.generalId] = rule;
    byFormationId.set(formationId, rule);
  }

  const unitTags: Record<string, readonly string[]> = {};
  if (Array.isArray(tables.units)) {
    for (const row of tables.units) {
      if (!row || typeof row !== "object") continue;
      const id = typeof row.id === "string" ? row.id : null;
      if (!id) continue;
      const tags = Array.isArray(row.tags) ? row.tags.map(String) : [];
      unitTags[id] = Object.freeze(tags);
    }
  }
  const aiParams: Record<string, unknown> = {};
  if (Array.isArray(tables.ai_params)) {
    for (const row of tables.ai_params) {
      if (!row || typeof row !== "object") continue;
      if (typeof row.key === "string" && row.key.length > 0) {
        aiParams[row.key] = row.value;
      }
    }
  }

  return Object.freeze({
    configVersion: barracks.configVersion,
    difficultyTier: 1 as const,
    cheatHiddenInfo: false as const,
    barracks,
    unitTags: Object.freeze(unitTags),
    aiParams: Object.freeze(aiParams),
    formationsByGeneral: Object.freeze(rules),
    formationByGeneral(generalId: string): AiFormationRule | null {
      return rules[generalId] ?? null;
    },
  });
}

function copyTechOffer(offer: TechOffer | null): TechOffer | null {
  if (offer === null) return null;
  return Object.freeze({
    round: offer.round,
    defaultOptionId: offer.defaultOptionId,
    poolStatus: offer.poolStatus,
    options: Object.freeze(
      offer.options.map((option) => Object.freeze({ ...option })),
    ),
  });
}

function copyWall(wall: WallSnapshot): WallSnapshot {
  return Object.freeze({
    side: wall.side,
    hp: wall.hp,
    maxHp: wall.maxHp,
    shieldQuota: wall.shieldQuota,
    shieldRemaining: wall.shieldRemaining,
  });
}

function copyBattlefieldUnit(
  unit: BattlefieldUnitSnapshot,
): BattlefieldUnitSnapshot {
  return Object.freeze({
    id: unit.id,
    side: unit.side,
    kind: unit.kind,
    refId: unit.refId,
    status: unit.status,
    cell: unit.cell
      ? Object.freeze({ q: unit.cell.q, r: unit.cell.r })
      : null,
    hp: unit.hp,
    maxHp: unit.maxHp,
  });
}

export function createAiObservation(
  publicState: PublicMatchSnapshot,
  ownState: SideMatchSnapshot,
): AiObservation {
  const publicView: AiPublicObservation = Object.freeze({
    phase: publicState.phase,
    round: publicState.round,
    roundsTotal: publicState.roundsTotal,
    remainingMs: publicState.remainingMs,
    techRound: publicState.techRound,
    playerLocked: publicState.playerLocked,
    aiLocked: publicState.aiLocked,
    walls: Object.freeze({
      player: copyWall(publicState.walls.player),
      ai: copyWall(publicState.walls.ai),
    }),
    battlefield: Object.freeze(
      publicState.battlefield.map(copyBattlefieldUnit),
    ),
    reveal: publicState.reveal,
    result: publicState.result,
  });
  const ownView: AiOwnObservation = Object.freeze({
    side: ownState.side,
    canAct: ownState.canAct,
    canLock: ownState.canLock,
    canUseTech: ownState.canUseTech,
    techConfirmed: ownState.techConfirmed,
    selectedGenerals: Object.freeze([...ownState.resource.selectedGenerals]),
    round: ownState.resource.round,
    gold: ownState.resource.gold,
    foodCapacityCurrent: ownState.resource.foodCapacityCurrent,
    foodCap: ownState.resource.foodCap,
    farmYieldPerSlot: ownState.resource.farmYieldPerSlot,
    barracksSlots: Object.freeze([...ownState.resource.barracksSlots]),
    farmSlots: Object.freeze(
      ownState.resource.farmSlots.map((slot) =>
        Object.freeze({
          farmerId: slot.farmerId,
          plantedRound: slot.plantedRound,
        }),
      ),
    ),
    units: Object.freeze(
      ownState.resource.units.map((entity) =>
        Object.freeze({
          id: entity.id,
          kind: entity.kind,
          refId: entity.refId,
          sourceCardId: entity.sourceCardId,
          foodSlot: entity.foodSlot,
          status: entity.status,
          cell: entity.cell
            ? Object.freeze({ col: entity.cell.col, row: entity.cell.row })
            : null,
        }),
      ),
    ),
    techSelectedFamilyIds: Object.freeze(Object.keys(ownState.tech.selected)),
    techOffer: copyTechOffer(ownState.techOffer),
    techProvisionalOptionId: ownState.tech.provisionalOptionId,
    techConfirmedOptionId: ownState.tech.confirmedOptionId,
  });
  return Object.freeze({ public: publicView, own: ownView });
}

function ownFoodUsed(observation: AiObservation): number {
  let total = 0;
  for (const entity of observation.own.units) {
    total += entity.foodSlot;
  }
  return total;
}

function ownFoodRemaining(observation: AiObservation): number {
  return observation.own.foodCapacityCurrent - ownFoodUsed(observation);
}

function ownActiveGeneralCount(observation: AiObservation): number {
  let count = 0;
  for (const entity of observation.own.units) {
    if (entity.kind === "general") count += 1;
  }
  return count;
}

function hasActiveGeneral(
  observation: AiObservation,
  generalId: string,
): boolean {
  return observation.own.units.some(
    (entity) => entity.kind === "general" && entity.refId === generalId,
  );
}

function resolveTargetFormation(
  observation: AiObservation,
  config: AiConfig,
): AiFormationRule | null {
  const order: string[] = [];
  for (const entity of observation.own.units) {
    if (entity.kind === "general" && !order.includes(entity.refId)) {
      order.push(entity.refId);
    }
  }
  for (const generalId of observation.own.selectedGenerals) {
    if (!order.includes(generalId)) order.push(generalId);
  }
  for (const generalId of order) {
    const rule = config.formationByGeneral?.(generalId) ?? null;
    if (rule) return rule;
  }
  return null;
}

function computeMissingUnitIds(
  observation: AiObservation,
  config: AiConfig,
  rule: AiFormationRule | null,
): readonly string[] {
  if (!rule) return [];
  const counts = new Map<string, number>();
  const tagCounts = new Map<string, number>();
  for (const entity of observation.own.units) {
    if (entity.kind !== "unit") continue;
    counts.set(entity.refId, (counts.get(entity.refId) ?? 0) + 1);
    for (const tag of config.unitTags[entity.refId] ?? []) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const missing: string[] = [];
  const need = new Map<string, number>();
  const slots = rule.requiredSlots ?? [];
  for (const slot of slots) {
    if (slot.unitId !== null) {
      need.set(slot.unitId, (need.get(slot.unitId) ?? 0) + 1);
      const have = counts.get(slot.unitId) ?? 0;
      if (need.get(slot.unitId)! > have) missing.push(slot.unitId);
    } else if (slot.tag !== null) {
      const key = `tag:${slot.tag}`;
      need.set(key, (need.get(key) ?? 0) + 1);
      const have = tagCounts.get(slot.tag) ?? 0;
      if (need.get(key)! > have) missing.push(key);
    }
  }
  return missing;
}

function computeMainUnitId(
  observation: AiObservation,
  rule: AiFormationRule | null,
): string | null {
  const counts = new Map<string, number>();
  for (const entity of observation.own.units) {
    if (entity.kind !== "unit") continue;
    counts.set(entity.refId, (counts.get(entity.refId) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = -1;
  let bestOrder = Number.MAX_SAFE_INTEGER;
  const required = rule ? rule.requiredUnits : [];
  for (const [unitId, count] of counts) {
    const requiredIndex = required.indexOf(unitId);
    const order =
      requiredIndex < 0 ? Number.MAX_SAFE_INTEGER : requiredIndex;
    const better =
      count > bestCount ||
      (count === bestCount &&
        (order < bestOrder ||
          (order === bestOrder && best !== null && unitId < best)));
    if (better) {
      best = unitId;
      bestCount = count;
      bestOrder = order;
    }
  }
  return best;
}

function chooseTechDecision(
  observation: AiObservation,
  config: AiConfig,
  rule: AiFormationRule | null,
): AiDecision | null {
  const offer = observation.own.techOffer;
  if (!offer || offer.options.length === 0) return null;
  const mainUnitId = computeMainUnitId(observation, rule);
  const mainUnitTags = mainUnitId === null ? [] : config.unitTags[mainUnitId] ?? [];
  const ownedFamilies = new Set(observation.own.techSelectedFamilyIds);
  const weightMain = typeof config.aiParams.ai_tech_weight_main_unit_tag === "number" ? config.aiParams.ai_tech_weight_main_unit_tag : 3;
  const weightOwned = typeof config.aiParams.ai_tech_weight_owned_family_upgrade === "number" ? config.aiParams.ai_tech_weight_owned_family_upgrade : 2;
  const weightGeneric = typeof config.aiParams.ai_tech_weight_generic_fallback === "number" ? config.aiParams.ai_tech_weight_generic_fallback : 1;
  const weightOther = typeof config.aiParams.ai_tech_weight_other_non_generic === "number" ? config.aiParams.ai_tech_weight_other_non_generic : 0.25;
  let best: TechOption | null = null;
  let bestScore = -1;
  let bestRule: AiDecisionRule = "tech_default";
  const sortedOptions = [...offer.options].sort((left, right) =>
    left.optionId < right.optionId ? -1 : left.optionId > right.optionId ? 1 : 0,
  );
  for (const option of sortedOptions) {
    let score = weightOther;
    let candidateRule: AiDecisionRule = "tech_default";
    const appliesTo = option.appliesTo;
    const matchesMain =
      mainUnitId !== null &&
      (appliesTo === mainUnitId ||
        (appliesTo !== null &&
          appliesTo.startsWith("tag:") &&
          (appliesTo === "tag:all" || mainUnitTags.includes(appliesTo.slice(4)))));
    if (matchesMain) {
      score = weightMain;
      candidateRule = "tech_main_unit";
    } else if (ownedFamilies.has(option.familyId)) {
      score = weightOwned;
      candidateRule = "tech_owned_family";
    } else if (option.isGeneric) {
      score = weightGeneric;
      candidateRule = "tech_generic";
    }
    if (score > bestScore) {
      best = option;
      bestScore = score;
      bestRule = candidateRule;
    }
  }
  if (best === null) return null;
  if (bestScore <= weightOther && offer.defaultOptionId !== null) {
    const fallback = offer.options.find(
      (option) => option.optionId === offer.defaultOptionId,
    );
    if (fallback) {
      return {
        kind: "tech_confirm",
        rule: "tech_default",
        optionId: fallback.optionId,
        rationale: "没有匹配的科技选项，选择默认项",
      };
    }
  }
  if (bestScore <= 0) {
    return {
      kind: "tech_confirm",
      rule: "tech_default",
      optionId: best.optionId,
      rationale: "没有匹配的科技选项，按选项顺序选择第一项",
    };
  }
  const rationale =
    bestRule === "tech_main_unit"
      ? `科技优先提升当前主力兵种 ${mainUnitId}`
      : bestRule === "tech_owned_family"
        ? `科技优先提升已有科技族 ${best.familyId}`
        : "科技优先选择通用项";
  return {
    kind: "tech_confirm",
    rule: bestRule,
    optionId: best.optionId,
    rationale,
  };
}

function findCard(
  config: AiConfig,
  cardId: string | null,
): { character: CharacterDef | null; general: GeneralDef | null } {
  if (cardId === null) return { character: null, general: null };
  return {
    character: config.barracks.character(cardId),
    general: config.barracks.general(cardId),
  };
}

function unitDeployCost(
  config: AiConfig,
  character: CharacterDef,
  unit: UnitDef,
): number {
  return (
    config.barracks.unitDeployCostGold +
    character.costGold +
    unit.costGold
  );
}

function farmRecruitCost(
  config: AiConfig,
  character: CharacterDef,
): number {
  return config.barracks.farmCostGold + character.costGold;
}

function chooseDeployGeneral(
  observation: AiObservation,
  config: AiConfig,
): AiDecision | null {
  const own = observation.own;
  if (ownActiveGeneralCount(observation) >= config.barracks.generalCapacity) {
    return null;
  }
  for (let slotIndex = 0; slotIndex < own.barracksSlots.length; slotIndex += 1) {
    const card = findCard(config, own.barracksSlots[slotIndex]);
    const general = card.general;
    if (!general || !general.enabled) continue;
    if (hasActiveGeneral(observation, general.id)) continue;
    if (ownFoodRemaining(observation) < general.foodSlot) continue;
    return {
      kind: "deploy_general",
      rule: "general_first",
      slotIndex,
      rationale: "能召将先召将：容量未满且姓名齐",
    };
  }
  return null;
}

function chooseRecruitFarmer(
  observation: AiObservation,
  config: AiConfig,
): AiDecision | null {
  const own = observation.own;
  let charSlotIndex = -1;
  let character: CharacterDef | null = null;
  for (let index = 0; index < own.barracksSlots.length; index += 1) {
    const found = findCard(config, own.barracksSlots[index]).character;
    if (found && found.enabled && found.charType === "farm") {
      charSlotIndex = index;
      character = found;
      break;
    }
  }
  if (charSlotIndex < 0 || character === null) return null;
  const targetFarmers = typeof config.aiParams.ai_farm_target_farmers === "number" ? config.aiParams.ai_farm_target_farmers : 1;
  const activeFarmers = own.farmSlots.filter((slot) => slot.farmerId !== null).length;
  if (activeFarmers >= targetFarmers) return null;
  const farmSlotIndex = own.farmSlots.findIndex(
    (slot) => slot.farmerId === null,
  );
  if (farmSlotIndex < 0) return null;
  if (own.gold < farmRecruitCost(config, character)) return null;
  return {
    kind: "recruit_farmer",
    rule: "farm_guarantee",
    slotIndex: charSlotIndex,
    farmSlotIndex,
    rationale: "空田位且可招农时保证产粮位",
  };
}

function chooseDeployTargetUnit(
  observation: AiObservation,
  config: AiConfig,
  missingUnitIds: readonly string[],
  targetFormationId: string | null,
): AiDecision | null {
  if (missingUnitIds.length === 0) return null;
  const own = observation.own;
  const missingOrder = Array.from(new Set(missingUnitIds));
  for (const unitId of missingOrder) {
    for (
      let slotIndex = 0;
      slotIndex < own.barracksSlots.length;
      slotIndex += 1
    ) {
      const card = findCard(config, own.barracksSlots[slotIndex]);
      const character = card.character;
      if (
        !character ||
        !character.enabled ||
        character.charType !== "unit" ||
        character.unitId === null
      ) {
        continue;
      }
      const unit = config.barracks.unit(character.unitId);
      const matches =
        unitId.startsWith("tag:")
          ? (config.unitTags[character.unitId] ?? []).includes(unitId.slice(4))
          : character.unitId === unitId;
      if (!matches) continue;
      if (!unit || !unit.enabled) continue;
      if (own.gold < unitDeployCost(config, character, unit)) continue;
      if (ownFoodRemaining(observation) < unit.foodSlot) continue;
      return {
        kind: "deploy_unit_target",
        rule: "fill_formation",
        slotIndex,
        targetFormationId,
        missingUnitIds: [...missingUnitIds],
        rationale: `补齐目标阵法缺的兵种 ${unitId}`,
      };
    }
  }
  return null;
}

function chooseFormationRecruit(
  observation: AiObservation,
  config: AiConfig,
  missingUnitIds: readonly string[],
  targetFormationId: string | null,
): AiDecision | null {
  if (missingUnitIds.length === 0) return null;
  const own = observation.own;
  const emptySlotIndex = own.barracksSlots.indexOf(null);
  if (
    emptySlotIndex >= 0 &&
    own.gold >= config.barracks.recruitDrawCostGold
  ) {
    return {
      kind: "recruit",
      rule: "recruit_for_formation",
      targetFormationId,
      missingUnitIds: [...missingUnitIds],
      rationale: "剩余金币征兵补齐目标阵法缺的兵种",
    };
  }
  const refreshEnabled = config.aiParams.ai_refresh_enabled !== 0 && config.aiParams.ai_refresh_enabled !== false;
  if (
    refreshEnabled &&
    emptySlotIndex < 0 &&
    own.gold >= config.barracks.refreshCostGold
  ) {
    const missingSet = new Set(missingUnitIds);
    for (
      let slotIndex = 0;
      slotIndex < own.barracksSlots.length;
      slotIndex += 1
    ) {
      const character = findCard(
        config,
        own.barracksSlots[slotIndex],
      ).character;
      if (!character || !character.enabled) continue;
      if (character.charType !== "unit") continue;
      if (character.unitId !== null && missingSet.has(character.unitId)) {
        continue;
      }
      return {
        kind: "refresh",
        rule: "refresh_for_formation",
        slotIndex,
        targetFormationId,
        missingUnitIds: [...missingUnitIds],
        rationale: "兵营已满且目标阵法仍缺兵种，置换非目标兵种字",
      };
    }
  }
  return null;
}

function chooseDeployAnyUnit(
  observation: AiObservation,
  config: AiConfig,
): AiDecision | null {
  const own = observation.own;
  for (let slotIndex = 0; slotIndex < own.barracksSlots.length; slotIndex += 1) {
    const character = findCard(config, own.barracksSlots[slotIndex]).character;
    if (!character || !character.enabled || character.charType !== "unit") {
      continue;
    }
    if (character.unitId === null) continue;
    const unit = config.barracks.unit(character.unitId);
    if (!unit || !unit.enabled) continue;
    if (own.gold < unitDeployCost(config, character, unit)) continue;
    if (ownFoodRemaining(observation) < unit.foodSlot) continue;
    return {
      kind: "deploy_unit",
      rule: "supplement_units",
      slotIndex,
      rationale: "补充现有兵种并本回合出战",
    };
  }
  return null;
}

function chooseRecruitRemaining(
  observation: AiObservation,
  config: AiConfig,
  targetFormationId: string | null,
): AiDecision | null {
  const own = observation.own;
  if (own.gold < config.barracks.recruitDrawCostGold) return null;
  if (own.barracksSlots.indexOf(null) < 0) return null;
  return {
    kind: "recruit",
    rule: "recruit_remaining_gold",
    targetFormationId,
    rationale: "剩余金币继续征兵",
  };
}

export function decideNextAiAction(
  observation: AiObservation,
  config: AiConfig,
): AiDecision | null {
  const own = observation.own;
  if (!own.canAct || own.canLock === false) {
    return null;
  }

  const target = resolveTargetFormation(observation, config);
  const targetFormationId = target ? target.formationId : null;

  if (observation.public.techRound) {
    if (
      own.canUseTech &&
      !own.techConfirmed &&
      own.techConfirmedOptionId === null
    ) {
      const tech = chooseTechDecision(observation, config, target);
      if (tech) return tech;
    }
    if (own.canLock) {
      return {
        kind: "lock",
        rule: "no_legal_op_lock",
        rationale: "科技回合不出兵且不做备战动作，确认科技后直接锁定",
      };
    }
    return null;
  }

  const missingUnitIds = computeMissingUnitIds(observation, config, target);

  const deployGeneral = chooseDeployGeneral(observation, config);
  if (deployGeneral) return deployGeneral;

  const recruitFarmer = chooseRecruitFarmer(observation, config);
  if (recruitFarmer) return recruitFarmer;

  const deployTarget = chooseDeployTargetUnit(
    observation,
    config,
    missingUnitIds,
    targetFormationId,
  );
  if (deployTarget) return deployTarget;

  const formationRecruit = chooseFormationRecruit(
    observation,
    config,
    missingUnitIds,
    targetFormationId,
  );
  if (formationRecruit) return formationRecruit;

  const deployAny = chooseDeployAnyUnit(observation, config);
  if (deployAny) return deployAny;

  const remainingRecruit = chooseRecruitRemaining(
    observation,
    config,
    targetFormationId,
  );
  if (remainingRecruit) return remainingRecruit;

  if (
    own.canUseTech &&
    !own.techConfirmed &&
    own.techConfirmedOptionId === null
  ) {
    const tech = chooseTechDecision(observation, config, target);
    if (tech) return tech;
  }

  if (own.canLock) {
    return {
      kind: "lock",
      rule: "no_legal_op_lock",
      rationale: "无合法操作，提前锁定",
    };
  }
  return null;
}

function decisionActionName(decision: AiDecision): string {
  switch (decision.kind) {
    case "deploy_general":
      return "deploy_general";
    case "deploy_unit_target":
    case "deploy_unit":
      return "deploy_unit";
    case "recruit_farmer":
      return "recruit_farmer";
    case "recruit":
      return "recruit";
    case "refresh":
      return "refresh";
    case "tech_confirm":
      return "tech_confirm";
    case "lock":
      return "lock";
  }
}

export function createAiController(
  match: AiMatchPort,
  options: CreateAiControllerOptions,
): AiController {
  const config = options.config ?? createAiConfig(options.tables);
  const side: MatchSide = options.side ?? "ai";
  const maxSteps = options.maxStepsPerTurn ?? 400;
  const log: AiDecisionRecord[] = [];
  let seqCounter = 0;

  const pushRecord = (
    decision: AiDecision,
    round: number,
    clockMs: number,
    result: AiActionResult,
    sideStateAfter: SideMatchSnapshot,
    goldBefore: number,
  ): AiDecisionRecord => {
    const record: AiDecisionRecord = Object.freeze({
      seq: seqCounter + 1,
      side,
      round,
      clockMs,
      kind: decision.kind,
      rule: decision.rule,
      action: decisionActionName(decision),
      slotIndex: decision.slotIndex ?? null,
      farmSlotIndex: decision.farmSlotIndex ?? null,
      optionId: decision.optionId ?? null,
      targetFormationId: decision.targetFormationId ?? null,
      missingUnitIds: Object.freeze([...(decision.missingUnitIds ?? [])]),
      ok: result.ok,
      failureCode: result.ok ? null : (result.code ?? "UNKNOWN"),
      rationale: decision.rationale,
      goldBefore,
      goldAfter: sideStateAfter.resource.gold,
    });
    seqCounter += 1;
    log.push(record);
    options.onDecision?.(record);
    return record;
  };

  const runTurn = (now: number): AiTurnResult => {
    const turnStart = log.length;
    let sideState = match.getSideState(side, now);
    const round = sideState.round;
    const seenFailures = new Map<string, number>();
    let steps = 0;
    let didLock = false;
    let locked = sideState.locked;
    let timeoutLocked = sideState.lockedByTimeout;

    while (steps < maxSteps) {
      if (!sideState.canAct) break;
      const publicState = match.getState();
      const observation = createAiObservation(publicState, sideState);
      const decision = decideNextAiAction(observation, config);
      if (!decision) break;
      const goldBefore = sideState.resource.gold;
      const key = `${decision.kind}:${decision.slotIndex ?? decision.farmSlotIndex ?? decision.optionId ?? ""}`;
      if ((seenFailures.get(key) ?? 0) >= 2) {
        break;
      }
      let result: AiActionResult;
      if (decision.kind === "deploy_general" || decision.kind === "deploy_unit_target" || decision.kind === "deploy_unit") {
        result = match.deploySlot(side, decision.slotIndex!, now);
      } else if (decision.kind === "recruit_farmer") {
        result = match.recruitFarmer(
          side,
          decision.slotIndex!,
          decision.farmSlotIndex!,
          now,
        );
      } else if (decision.kind === "recruit") {
        result = match.recruit(side, now);
      } else if (decision.kind === "refresh") {
        result = match.refreshSlot(side, decision.slotIndex!, now);
      } else if (decision.kind === "tech_confirm") {
        result = match.confirmTech(side, decision.optionId!, now);
      } else {
        result = match.lock(side, now);
      }
      sideState = match.getSideState(side);
      const record = pushRecord(
        decision,
        round,
        now,
        result,
        sideState,
        goldBefore,
      );
      steps += 1;
      if (!result.ok) {
        seenFailures.set(key, (seenFailures.get(key) ?? 0) + 1);
        continue;
      }
      seenFailures.delete(key);
      if (decision.kind === "lock") {
        didLock = true;
        locked = result.ok;
        timeoutLocked = sideState.lockedByTimeout;
        break;
      }
    }

    if (!didLock) {
      sideState = match.getSideState(side, now);
      if (sideState.canLock) {
        const goldBefore = sideState.resource.gold;
        const lockDecision: AiDecision = {
          kind: "lock",
          rule: "no_legal_op_lock",
          rationale: "无合法操作，提前锁定",
        };
        const result = match.lock(side, now);
        sideState = match.getSideState(side);
        pushRecord(lockDecision, round, now, result, sideState, goldBefore);
        didLock = result.ok;
        if (result.ok) {
          locked = true;
          timeoutLocked = sideState.lockedByTimeout;
        }
      } else {
        locked = sideState.locked;
        timeoutLocked = sideState.lockedByTimeout;
      }
    }

    const decisions = Object.freeze(log.slice(turnStart));
    return Object.freeze({
      side,
      round,
      acted: decisions.filter((record) => record.ok).length,
      locked,
      timeoutLocked,
      decisions,
    });
  };

  const getDecisionLog = (): readonly AiDecisionRecord[] =>
    Object.freeze([...log]);

  const getReplayDecisions = (): readonly ReplayAiDecision[] =>
    Object.freeze(
      log.map((record) =>
        Object.freeze({
          seq: record.seq,
          side: record.side,
          round: record.round,
          clockMs: record.clockMs,
          kind: record.kind,
          rule: record.rule,
          action: record.action,
          slotIndex: record.slotIndex,
          farmSlotIndex: record.farmSlotIndex,
          optionId: record.optionId,
          ok: record.ok,
          failureCode: record.failureCode,
        }),
      ),
    );

  return Object.freeze({
    runTurn,
    getDecisionLog,
    getReplayDecisions,
    getConfig(): AiConfig {
      return config;
    },
  });
}
