import {
  createBarracksConfig,
  createSideResourceState,
  foodRemaining,
  foodUsed,
  performSlotAction,
  type BarracksConfig,
  type CharacterDef,
  type DeployedEntity,
  type SideResourceState,
  type SynthesisInfo,
} from "../barracks/index.ts";
import {
  CombatEngine,
  createCombatConfig,
  type CombatConfig,
  type CombatTickResult,
} from "../combat/index.ts";
import { createFormationConfig, type FormationConfig } from "../formation/index.ts";
import {
  axialToOffset,
  hexDistance,
  offsetToAxial,
  type AxialCoord,
  type Side,
} from "../hex/index.ts";
import { zhexiaMap } from "../map/index.ts";

export const TUTORIAL_PAGE_ID = "SCR-11" as const;
export const TUTORIAL_SCREEN_ID = "SCR-11" as const;
export const TUTORIAL_TOTAL_STEPS = 6 as const;
export const TUTORIAL_GOLD_START = 24 as const;
export const TUTORIAL_FARM_SLOTS = 4 as const;
export const TUTORIAL_JOIN_RADIUS = 3 as const;
export const TUTORIAL_TICK_MS = 100 as const;
export const TUTORIAL_MAX_TICKS_PER_ROUND = 130 as const;
export const TUTORIAL_WALL_HP = 5000 as const;
export const TUTORIAL_PREP_LABEL = "教学模式 · 不限时";
export const TUTORIAL_PAUSE_LABEL = "暂停教学";
export const TUTORIAL_REPLAY_PAUSE_LABEL = "暂停";
export const TUTORIAL_SKIP_LABEL = "跳过";
export const TUTORIAL_LOCK_LABEL = "锁定本回合";
export const TUTORIAL_FORMATION_HOLD_TICKS = 20 as const;
export const TUTORIAL_COMPLETED_TITLE = "教学完成";
export const TUTORIAL_COMPLETED_HINT =
  "教学不消耗局外资源、不发普通碎片、不计普通战绩、不消耗首胜。已解锁「人机」普通 AI 对局。";
export const TUTORIAL_REPLAY_SKIP_TITLE = "建议完成教学";
export const TUTORIAL_REPLAY_SKIP_HINT =
  "可继续完成教学；跳过不影响普通进度，教学不发普通碎片。";
export const TUTORIAL_REPLAY_SKIP_CONTINUE = "继续教学";
export const TUTORIAL_REPLAY_SKIP_CONFIRM = "跳过";
export const TUTORIAL_RETRY_NOTICE =
  "用错字：已重试当前步骤，不影响普通进度";
export const TUTORIAL_RETRY_CARD_NOTICE =
  "用错字：只重试当前步骤，不影响普通进度";
export const TUTORIAL_NO_REWARD_NOTE =
  "教学不发普通碎片、不消耗首胜、不计战绩（奖励 0）";
export const TUTORIAL_FORMATION_NAME = "青龙偃月阵";

export const TUTORIAL_STATE_IDS = Object.freeze({
  step1: "SCR11-TU01",
  replaySkip: "SCR11-TU03",
  completed: "SCR11-TU04",
  paused: "SCR11-TU05",
} as const);

export type TutorialMode = "forced" | "replay";

export type TutorialStateId =
  (typeof TUTORIAL_STATE_IDS)[keyof typeof TUTORIAL_STATE_IDS];

export interface TutorialStepDefinition {
  readonly step: number;
  readonly id: string;
  readonly title: string;
  readonly scriptGlyphs: readonly string[];
  readonly guide: string;
  readonly banner: string;
  readonly completion: string;
  readonly highlight: "cards" | "lock" | "observe";
}

export const TUTORIAL_STEPS: readonly TutorialStepDefinition[] = Object.freeze([
  Object.freeze({
    step: 1,
    id: "SCR11-TU01-S1",
    title: "征兵推进",
    scriptGlyphs: Object.freeze(["刀"]),
    guide: "单击「刀」出战（0 金 ※ 占粮 1）",
    banner: "单击「刀」出战（0 金 · 占粮 1）",
    completion: "刀盾入场且推进 ≥2 hex",
    highlight: "cards",
  }),
  Object.freeze({
    step: 2,
    id: "SCR11-TU01-S2",
    title: "招农产粮",
    scriptGlyphs: Object.freeze(["农"]),
    guide: "单击「农」招农（0 金），看屯田位进入「开垦中」",
    banner: "单击「农」招农（0 金），看屯田位进入「开垦中」",
    completion: "田位出现开垦进度",
    highlight: "cards",
  }),
  Object.freeze({
    step: 3,
    id: "SCR11-TU01-S3",
    title: "拼名召将",
    scriptGlyphs: Object.freeze(["关", "羽"]),
    guide: "「关」「羽」自动合成后，单击已集成的「关羽」出战",
    banner: "「关」「羽」自动合成后，单击已集成的「关羽」出战",
    completion: "关羽进入待入场或已入场",
    highlight: "cards",
  }),
  Object.freeze({
    step: 4,
    id: "SCR11-TU01-S4",
    title: "配齐编制",
    scriptGlyphs: Object.freeze(["刀", "刀", "弓"]),
    guide: "单击「刀」「刀」「弓」出战，把单位带到关羽 3 hex 内",
    banner: "单击「刀」「刀」「弓」出战，把单位带到关羽 3 hex 内",
    completion: "关羽 + 2 刀盾 + 1 弓兵同场且在成阵半径内",
    highlight: "cards",
  }),
  Object.freeze({
    step: 5,
    id: "SCR11-TU01-S5",
    title: "成阵",
    scriptGlyphs: Object.freeze([]),
    guide: "点「锁定本回合」，观察排位中 → 成阵生效",
    banner: "点「锁定本回合」，观察排位中 → 成阵生效",
    completion: "青龙偃月阵生效且显示阵名",
    highlight: "lock",
  }),
  Object.freeze({
    step: 6,
    id: "SCR11-TU01-S6",
    title: "攻墙",
    scriptGlyphs: Object.freeze([]),
    guide: "观察部队推进到敌墙并攻击",
    banner: "观察部队推进到敌墙并攻击",
    completion: "出现攻城伤害或破墙结算",
    highlight: "observe",
  }),
]);

export type TutorialTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export class TutorialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TutorialError";
  }
}

export interface TutorialNotice {
  readonly tone: "info" | "success" | "warning" | "failure";
  readonly text: string;
}

export interface TutorialCardView {
  readonly slotIndex: number;
  readonly cardId: string;
  readonly kind: "troop" | "general" | "farmer" | "name";
  readonly glyph: string;
  readonly dimGlyph: string | null;
  readonly highlighted: boolean;
  readonly stateText: string | null;
  readonly canDeploy: boolean;
}

export interface TutorialFarmSlotView {
  readonly slotIndex: number;
  readonly state: "empty" | "tilling" | "producing";
  readonly progress: number;
  readonly occupied: boolean;
}

export interface TutorialTokenView {
  readonly id: string;
  readonly side: "ally" | "enemy";
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly glyph: string;
  readonly col: number;
  readonly row: number;
  readonly nextCol: number | null;
  readonly nextRow: number | null;
  readonly hexProgress: number;
  readonly progressPerTick: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly hpRatio: number;
}

export interface TutorialWallView {
  readonly hp: number;
  readonly maxHp: number;
  readonly ratio: number;
}

export interface TutorialFormationView {
  readonly active: boolean;
  readonly phase: "placing" | "formed" | null;
  readonly id: string | null;
  readonly name: string | null;
  readonly label: string | null;
}

export interface TutorialStatsView {
  readonly fragmentsEarned: 0;
  readonly rewardsEarned: 0;
  readonly firstWinConsumed: false;
  readonly statsRecorded: false;
  readonly externalResourcesConsumed: false;
}

export interface TutorialSnapshot {
  readonly pageId: typeof TUTORIAL_PAGE_ID;
  readonly screenId: typeof TUTORIAL_SCREEN_ID;
  readonly stateId: TutorialStateId;
  readonly mode: TutorialMode;
  readonly forced: boolean;
  readonly allowSkip: boolean;
  readonly step: number;
  readonly totalSteps: number;
  readonly stepTitle: string;
  readonly guide: string;
  readonly banner: string;
  readonly completionCondition: string;
  readonly topChip: string;
  readonly completed: boolean;
  readonly skipped: boolean;
  readonly completedSteps: readonly number[];
  readonly highlight: TutorialStepDefinition["highlight"];
  readonly gold: number;
  readonly foodUsed: number;
  readonly foodRemaining: number;
  readonly foodCapacity: number;
  readonly foodCap: number;
  readonly barracks: readonly TutorialCardView[];
  readonly pageIndex: number;
  readonly pageCount: number;
  readonly pageSize: number;
  readonly farmSlots: readonly TutorialFarmSlotView[];
  readonly tokens: readonly TutorialTokenView[];
  readonly pendingEntry: number;
  readonly walls: Readonly<{ ally: TutorialWallView; enemy: TutorialWallView }>;
  readonly enemySpawned: boolean;
  readonly enemyCount: number;
  readonly formation: TutorialFormationView;
  readonly lockRequested: boolean;
  readonly notice: TutorialNotice | null;
  readonly retries: number;
  readonly completedOverlay: boolean;
  readonly skipPromptOpen: boolean;
  readonly stats: TutorialStatsView;
  readonly elapsedTicks: number;
  readonly tickFraction: number;
}

export type TutorialEvent =
  | {
      readonly type: "step_completed";
      readonly step: number;
      readonly completedSteps: readonly number[];
      readonly completed: boolean;
    }
  | {
      readonly type: "retry";
      readonly step: number;
      readonly reason: string;
      readonly retries: number;
    }
  | {
      readonly type: "enemy_wave_spawned";
      readonly count: number;
      readonly step: number;
    }
  | {
      readonly type: "skip_prompt";
      readonly step: number;
    }
  | {
      readonly type: "skip_cancelled";
      readonly step: number;
    }
  | {
      readonly type: "skipped";
      readonly step: number;
      readonly completedSteps: readonly number[];
    }
  | {
      readonly type: "completed";
      readonly completedSteps: readonly number[];
      readonly stats: TutorialStatsView;
    }
  | {
      readonly type: "paused";
      readonly step: number;
      readonly completedSteps: readonly number[];
    };

export interface CreateTutorialOptions {
  readonly tables: TutorialTableRows;
  readonly mode?: TutorialMode;
  readonly initialCompletedSteps?: readonly number[];
  readonly onStepComplete?: (step: number) => void;
  readonly onEvent?: (event: TutorialEvent) => void;
}

export interface TutorialActionResult {
  readonly ok: boolean;
  readonly action: string;
  readonly code: string | null;
  readonly message: string;
  readonly step: number;
  readonly notice: TutorialNotice | null;
}

export interface TutorialController {
  getState(): TutorialSnapshot;
  update(deltaMs: number): TutorialSnapshot;
  clickCard(slotIndex: number): TutorialActionResult;
  clickLock(): TutorialActionResult;
  clickRecruit(): TutorialActionResult;
  longPressSwap(slotIndex: number): TutorialActionResult;
  clickFarmSlot(slotIndex: number): TutorialActionResult;
  retryCurrentStep(reason?: string): TutorialActionResult;
  requestSkip(): TutorialActionResult;
  confirmSkip(): TutorialActionResult;
  cancelSkip(): TutorialActionResult;
  pause(): TutorialActionResult;
  getConfig(): TutorialConfigView;
}

export interface TutorialConfigView {
  readonly configVersion: string;
  readonly goldStart: number;
  readonly joinRadius: number;
  readonly totalSteps: number;
  readonly enemyWaveCount: number;
  readonly entryCell: { readonly col: number; readonly row: number };
  readonly enemyCells: readonly string[];
  readonly tickMs: number;
  readonly wallHpStart: number;
}

interface WorldUnit {
  readonly id: string;
  readonly side: Side;
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly confirmSeq: number;
  status: "on_field" | "pending_entry" | "awaiting_spawn";
  cell: AxialCoord | null;
  hp: number;
  maxHp: number;
}

interface StepSnapshot {
  readonly step: number;
  readonly resourceState: SideResourceState;
  readonly worldUnits: readonly WorldUnit[];
  readonly enemySpawned: boolean;
  readonly formationActive: boolean;
  readonly formationPhase: "placing" | "formed" | null;
  readonly formationId: string | null;
  readonly formationName: string | null;
  readonly lockRequested: boolean;
  readonly step4DeployedCount: number;
  readonly farmStartedTick: number | null;
  readonly elapsedTicks: number;
  readonly generalStopCell: AxialCoord | null;
}

const TUTORIAL_ENEMY_CELLS: readonly (readonly [number, number])[] = Object.freeze([
  Object.freeze([8, 4] as const),
  Object.freeze([11, 4] as const),
  Object.freeze([9, 3] as const),
  Object.freeze([10, 3] as const),
]);

const UNIT_GLYPHS: Readonly<Record<string, string>> = Object.freeze({
  unit_daodun: "刀",
  unit_changqiang: "枪",
  unit_gongbing: "弓",
  unit_qibing: "骑",
});

function normalizeCompletedPrefix(steps: readonly number[] | undefined): number[] {
  if (!steps) return [];
  const present = new Set<number>();
  for (const step of steps) {
    if (
      typeof step === "number" &&
      Number.isSafeInteger(step) &&
      step >= 1 &&
      step <= TUTORIAL_TOTAL_STEPS
    ) {
      present.add(step);
    }
  }
  const prefix: number[] = [];
  for (let step = 1; step <= TUTORIAL_TOTAL_STEPS; step += 1) {
    if (!present.has(step)) break;
    prefix.push(step);
  }
  return prefix;
}

function cloneResourceState(state: SideResourceState): SideResourceState {
  return {
    ...state,
    selectedGenerals: Object.freeze([...state.selectedGenerals]),
    barracksSlots: Object.freeze([...state.barracksSlots]),
    farmSlots: Object.freeze(
      state.farmSlots.map((slot) => Object.freeze({ ...slot })),
    ),
    units: Object.freeze(state.units.map((unit) => Object.freeze({ ...unit }))),
    namePityCounters: Object.freeze({ ...state.namePityCounters }),
  };
}

function cloneWorldUnit(unit: WorldUnit): WorldUnit {
  return {
    ...unit,
    cell: unit.cell ? Object.freeze({ ...unit.cell }) : null,
  };
}

function isGeneralInSlots(
  slots: readonly (string | null)[],
  generalId: string,
): boolean {
  for (const card of slots) {
    if (card === generalId) return true;
  }
  return false;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function createTutorial(
  options: CreateTutorialOptions,
): TutorialController {
  const config: BarracksConfig = createBarracksConfig(options.tables);
  const combatConfig: CombatConfig = createCombatConfig(options.tables);
  const formationConfig: FormationConfig = createFormationConfig(options.tables);
  const mode: TutorialMode = options.mode === "replay" ? "replay" : "forced";

  const charIdByGlyph = new Map<string, string>();
  for (const character of config.characters) {
    if (character.enabled && !charIdByGlyph.has(character.glyph)) {
      charIdByGlyph.set(character.glyph, character.id);
    }
  }
  const qinglong = formationConfig.formation("form_qinglong");
  const formationName = qinglong?.name ?? TUTORIAL_FORMATION_NAME;
  const joinRadius =
    Math.min(
      formationConfig.joinRadius > 0
        ? formationConfig.joinRadius
        : TUTORIAL_JOIN_RADIUS,
      TUTORIAL_JOIN_RADIUS,
    ) || TUTORIAL_JOIN_RADIUS;

  let resourceState: SideResourceState = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
    gold: TUTORIAL_GOLD_START,
    round: 1,
    phase: "prep",
  });
  let step = 1;
  let completedSteps: number[] = [];
  let completed = false;
  let retries = 0;
  let attemptsInStep = 0;
  let skipped = false;
  let skipPromptOpen = false;
  let lastNotice: TutorialNotice | null = null;
  let noticeUntilMs = 0;
  let virtualMs = 0;
  let tickAccumulatorMs = 0;
  let elapsedTicks = 0;
  let generalStopCell: AxialCoord | null = null;
  let formationFormedAtTick: number | null = null;
  let gameRound = 1;
  let engine: CombatEngine | null = null;
  let worldUnits: WorldUnit[] = [];
  let nextConfirmSeq = 0;
  let enemySpawned = false;
  let formationActive = false;
  let formationPhase: "placing" | "formed" | null = null;
  let formationId: string | null = null;
  let logicalFormationName: string | null = null;
  let lockRequested = false;
  let step4DeployedCount = 0;
  let farmStartedTick: number | null = null;
  let stepSnapshot: StepSnapshot | null = null;
  let reconstructing = false;

  const entryOffset = zhexiaMap.entryCell("ally");
  const entryAxial = offsetToAxial(entryOffset.col, entryOffset.row);

  const emit = (event: TutorialEvent): void => {
    options.onEvent?.(event);
  };

  const setNotice = (
    tone: TutorialNotice["tone"],
    text: string,
    durationMs = 1800,
  ): TutorialNotice => {
    lastNotice = Object.freeze({ tone, text });
    noticeUntilMs = virtualMs + durationMs;
    return lastNotice;
  };

  const expireNotice = (): void => {
    if (lastNotice && virtualMs >= noticeUntilMs) {
      lastNotice = null;
    }
  };

  function currentStepDef(): TutorialStepDefinition {
    const def = TUTORIAL_STEPS[Math.max(0, Math.min(5, step - 1))];
    if (!def) throw new TutorialError(`invalid tutorial step: ${step}`);
    return def;
  }

  function unitGlyph(refId: string, kind: "unit" | "general"): string {
    if (kind === "general") {
      const general = config.general(refId);
      return general ? Array.from(general.name)[0] ?? general.name : refId;
    }
    return UNIT_GLYPHS[refId] ?? config.unit(refId)?.name?.slice(0, 1) ?? refId;
  }

  function buildEngineFromWorld(): CombatEngine {
    const inputs = worldUnits.map((unit) => ({
      id: unit.id,
      side: unit.side,
      kind: unit.kind,
      refId: unit.refId,
      confirmSeq: unit.confirmSeq,
      status: unit.status,
      ...(unit.cell ? { cell: { q: unit.cell.q, r: unit.cell.r } } : {}),
    }));
    const next = new CombatEngine(combatConfig, {
      round: gameRound,
      maxTicks: TUTORIAL_MAX_TICKS_PER_ROUND,
      sides: {
        ally: {
          units: inputs.filter((unit) => unit.side === "ally"),
          wallHp: TUTORIAL_WALL_HP,
          wallHpMax: TUTORIAL_WALL_HP,
        },
        enemy: {
          units: inputs.filter((unit) => unit.side === "enemy"),
          wallHp: TUTORIAL_WALL_HP,
          wallHpMax: TUTORIAL_WALL_HP,
        },
      },
    });
    next.startRound({
      round: gameRound,
      maxTicks: TUTORIAL_MAX_TICKS_PER_ROUND,
      finalRound: false,
    });
    return next;
  }

  function syncWorldFromEngine(): void {
    if (engine === null) return;
    const state = engine.getState();
    worldUnits = state.units.map((unit) => ({
      id: unit.id,
      side: unit.side === "ally" ? "ally" : "enemy",
      kind: unit.kind === "general" ? "general" : "unit",
      refId: unit.refId,
      confirmSeq: unit.confirmSeq,
      status: unit.status,
      cell: unit.cell ? Object.freeze({ q: unit.cell.q, r: unit.cell.r }) : null,
      hp: unit.hp,
      maxHp: unit.maxHp,
    }));
    const allyFormation = state.formations.find(
      (formation) => formation.side === "ally",
    );
    if (allyFormation) {
      if (!(formationActive && step >= 6)) {
        formationPhase = allyFormation.phase === "formed" ? "formed" : "placing";
      }
      formationId = allyFormation.formationId;
      const def = formationConfig.formation(allyFormation.formationId);
      logicalFormationName = def?.name ?? allyFormation.formationId;
    } else if (!formationActive) {
      formationPhase = null;
      formationId = null;
      logicalFormationName = null;
    }
  }

  function applyTutorialDirections(): void {
    if (engine === null) return;
    const state = engine.getState();
    if (state.formations.some((formation) => formation.side === "ally")) {
      engine.clearUnitMoveGoals();
      return;
    }
    if (step < 3 || step > 5) {
      engine.clearUnitMoveGoals();
      return;
    }
    const general = state.units.find(
      (unit) =>
        unit.side === "ally" &&
        unit.kind === "general" &&
        unit.refId === "gen_guanyu" &&
        unit.status === "on_field" &&
        unit.cell !== null,
    );
    if (!general || general.cell === null) return;
    if (
      generalStopCell === null &&
      hexDistance(entryAxial, general.cell) >= 2
    ) {
      generalStopCell = Object.freeze({
        q: general.cell.q,
        r: general.cell.r,
      });
    }
    if (generalStopCell !== null) {
      engine.setUnitMoveGoal(general.id, generalStopCell);
    }
    const seekCell = generalStopCell ?? general.cell;
    for (const unit of state.units) {
      if (unit.side !== "ally" || unit.kind !== "unit") continue;
      if (unit.status !== "on_field" || unit.cell === null) continue;
      if (unit.confirmSeq <= general.confirmSeq) continue;
      engine.setUnitMoveGoal(unit.id, seekCell);
    }
  }

  function ensureEngine(): CombatEngine {
    if (engine === null) {
      engine = buildEngineFromWorld();
    }
    return engine;
  }

  function rebuildEngine(): void {
    syncWorldFromEngine();
    engine = buildEngineFromWorld();
    applyTutorialDirections();
  }

  function insertScriptCards(scriptGlyphs: readonly string[]): SynthesisInfo | null {
    if (scriptGlyphs.length === 0) return null;
    const slots = [...resourceState.barracksSlots];
    let synthesis: SynthesisInfo | null = null;
    for (const glyph of scriptGlyphs) {
      const charId = charIdByGlyph.get(glyph);
      if (!charId) {
        throw new TutorialError(`script char not found in frozen config: ${glyph}`);
      }
      const emptyIndex = slots.indexOf(null);
      if (emptyIndex < 0) {
        throw new TutorialError("tutorial script requires an empty barracks slot");
      }
      slots[emptyIndex] = charId;
      const character: CharacterDef | null = config.character(charId);
      if (character?.charType === "name" && character.generalId !== null) {
        const generalId = character.generalId;
        const generalActive = resourceState.units.some(
          (unit) => unit.kind === "general" && unit.refId === generalId,
        );
        if (!isGeneralInSlots(slots, generalId) && !generalActive) {
          const recipe = config
            .recipeFor(generalId)
            .filter((entry) => entry.required);
          const used = new Set<number>();
          const picked: { slotIndex: number; charId: string }[] = [];
          let allHeld = recipe.length > 0;
          for (const entry of recipe) {
            let found = -1;
            for (let index = 0; index < slots.length; index += 1) {
              if (used.has(index)) continue;
              if (slots[index] === entry.charId) {
                found = index;
                break;
              }
            }
            if (found < 0) {
              allHeld = false;
              break;
            }
            used.add(found);
            picked.push({ slotIndex: found, charId: entry.charId });
          }
          if (allHeld) {
            picked.sort((left, right) => left.slotIndex - right.slotIndex);
            const targetSlot = picked[0].slotIndex;
            const freed: number[] = [];
            for (const item of picked) {
              if (item.slotIndex !== targetSlot) {
                slots[item.slotIndex] = null;
                freed.push(item.slotIndex);
              }
            }
            slots[targetSlot] = generalId;
            freed.sort((left, right) => left - right);
            synthesis = Object.freeze({
              generalId,
              integratedSlotIndex: targetSlot,
              consumedSlots: Object.freeze(
                picked.map((item) => Object.freeze({ ...item })),
              ),
              freedSlotIndices: Object.freeze(freed),
            });
          }
        }
      }
    }
    resourceState = {
      ...resourceState,
      barracksSlots: Object.freeze(slots),
    };
    return synthesis;
  }

  function captureSnapshot(): StepSnapshot {
    syncWorldFromEngine();
    return Object.freeze({
      step,
      resourceState: cloneResourceState(resourceState),
      worldUnits: Object.freeze(worldUnits.map(cloneWorldUnit)),
      enemySpawned,
      formationActive,
      formationPhase,
      formationId,
      formationName: logicalFormationName,
      lockRequested,
      step4DeployedCount,
      farmStartedTick,
      elapsedTicks,
      generalStopCell:
        generalStopCell === null
          ? null
          : Object.freeze({ q: generalStopCell.q, r: generalStopCell.r }),
    });
  }

  function restoreSnapshot(snapshot: StepSnapshot): void {
    resourceState = cloneResourceState(snapshot.resourceState);
    worldUnits = snapshot.worldUnits.map(cloneWorldUnit);
    enemySpawned = snapshot.enemySpawned;
    formationActive = snapshot.formationActive;
    formationPhase = snapshot.formationPhase;
    formationId = snapshot.formationId;
    logicalFormationName = snapshot.formationName;
    lockRequested = snapshot.lockRequested;
    step4DeployedCount = snapshot.step4DeployedCount;
    farmStartedTick = snapshot.farmStartedTick;
    elapsedTicks = snapshot.elapsedTicks;
    generalStopCell =
      snapshot.generalStopCell === null
        ? null
        : Object.freeze({
            q: snapshot.generalStopCell.q,
            r: snapshot.generalStopCell.r,
          });
    tickAccumulatorMs = 0;
    if (worldUnits.length === 0) {
      engine = null;
    } else {
      engine = buildEngineFromWorld();
    }
    syncWorldFromEngine();
    applyTutorialDirections();
    if (snapshot.formationPhase !== null) {
      formationPhase = snapshot.formationPhase;
      formationId = snapshot.formationId;
      logicalFormationName = snapshot.formationName;
    }
  }

  function beginStep(nextStep: number): void {
    step = nextStep;
    attemptsInStep = 0;
    step4DeployedCount = 0;
    if (nextStep <= 3) generalStopCell = null;
    if (nextStep === 5) formationFormedAtTick = null;
    const def = currentStepDef();
    lockRequested = false;
    const synthesis = insertScriptCards(def.scriptGlyphs);
    if (synthesis) {
      const general = config.general(synthesis.generalId);
      setNotice(
        "success",
        `已合成「${general?.name ?? synthesis.generalId}」，不扣金 · 可直接单击出战`,
      );
    }
    stepSnapshot = captureSnapshot();
  }

  function cardKindFor(
    cardId: string,
  ): "troop" | "general" | "farmer" | "name" {
    const character = config.character(cardId);
    if (character) {
      if (character.charType === "unit") return "troop";
      if (character.charType === "farm") return "farmer";
      return "name";
    }
    if (config.general(cardId)) return "general";
    return "name";
  }

  function highlightedSlotsForStep(): Set<number> {
    const highlighted = new Set<number>();
    if (completed || step < 1 || step > 4) return highlighted;
    const def = currentStepDef();
    const wantedGlyphs = new Set(def.scriptGlyphs);
    for (let index = 0; index < resourceState.barracksSlots.length; index += 1) {
      const cardId = resourceState.barracksSlots[index];
      if (cardId === null) continue;
      const character = config.character(cardId);
      const general = config.general(cardId);
      if (step === 1 && character?.glyph === "刀") highlighted.add(index);
      else if (step === 2 && character?.glyph === "农") highlighted.add(index);
      else if (step === 3 && general?.id === "gen_guanyu") highlighted.add(index);
      else if (
        step === 4 &&
        character &&
        character.charType === "unit" &&
        wantedGlyphs.has(character.glyph)
      ) {
        highlighted.add(index);
      }
    }
    return highlighted;
  }

  function buildSnapshot(): TutorialSnapshot {
    expireNotice();
    const def = currentStepDef();
    const highlighted = highlightedSlotsForStep();
    const barracks: TutorialCardView[] = [];
    for (let index = 0; index < resourceState.barracksSlots.length; index += 1) {
      const cardId = resourceState.barracksSlots[index];
      if (cardId === null) continue;
      const character = config.character(cardId);
      const general = config.general(cardId);
      const kind = cardKindFor(cardId);
      let glyph = "";
      let dimGlyph: string | null = null;
      let stateText: string | null = null;
      if (general) {
        glyph = general.name;
      } else if (character) {
        glyph = character.glyph;
        if (character.charType === "name" && character.generalId) {
          const recipe = config
            .recipeFor(character.generalId)
            .filter((entry) => entry.required);
          const held = new Set(
            resourceState.barracksSlots.filter(
              (entry): entry is string => entry !== null,
            ),
          );
          const allHeld = recipe.every((entry) => held.has(entry.charId));
          if (!allHeld) {
            stateText = "缺字，集齐自动合成";
          }
        }
      }
      const isHighlighted = highlighted.has(index);
      if (isHighlighted) stateText = "点这里";
      if (step === 4 && kind === "troop" && !isHighlighted) {
        stateText = "已出战";
      }
      barracks.push(
        Object.freeze({
          slotIndex: index,
          cardId,
          kind,
          glyph,
          dimGlyph,
          highlighted: isHighlighted,
          stateText,
          canDeploy: isHighlighted,
        }),
      );
    }

    const farmProgress =
      farmStartedTick === null
        ? 0
        : Math.min(
            0.85,
            0.15 + (Math.max(0, elapsedTicks - farmStartedTick) / 24) * 0.7,
          );
    const farmSlots: TutorialFarmSlotView[] = resourceState.farmSlots.map(
      (slot, index) => {
        if (slot.farmerId === null) {
          return Object.freeze({
            slotIndex: index,
            state: "empty" as const,
            progress: 0,
            occupied: false,
          });
        }
        return Object.freeze({
          slotIndex: index,
          state: "tilling" as const,
          progress: farmProgress,
          occupied: true,
        });
      },
    );

    let tokens: TutorialTokenView[] = [];
    if (engine !== null) {
      const combatState = engine.getState();
      tokens = combatState.units
        .filter((unit) => unit.status === "on_field" && unit.cell !== null)
        .map((unit) => {
          const offset = axialToOffset(unit.cell ?? { q: 0, r: 0 });
          const nextOffset =
            unit.nextCell === null ? null : axialToOffset(unit.nextCell);
          const ratio = unit.maxHp > 0 ? clamp01(unit.hp / unit.maxHp) : 0;
          return Object.freeze({
            id: unit.id,
            side: unit.side === "ally" ? ("ally" as const) : ("enemy" as const),
            kind: unit.kind === "general" ? ("general" as const) : ("unit" as const),
            refId: unit.refId,
            glyph: unitGlyph(unit.refId, unit.kind === "general" ? "general" : "unit"),
            col: offset.col,
            row: offset.row,
            nextCol: nextOffset === null ? null : nextOffset.col,
            nextRow: nextOffset === null ? null : nextOffset.row,
            hexProgress: unit.hexProgress,
            progressPerTick: unit.progressPerTick,
            hp: unit.hp,
            maxHp: unit.maxHp,
            hpRatio: ratio,
          });
        });
    }
    const pendingEntry = worldUnits.filter(
      (unit) =>
        unit.side === "ally" &&
        (unit.status === "pending_entry" || unit.status === "awaiting_spawn"),
    ).length;
    const enemyCount = worldUnits.filter((unit) => unit.side === "enemy").length;

    let allyWallHp: number = TUTORIAL_WALL_HP;
    let enemyWallHp: number = TUTORIAL_WALL_HP;
    if (engine !== null) {
      const walls = engine.getState().walls;
      allyWallHp = walls.ally.wallHp;
      enemyWallHp = walls.enemy.wallHp;
    }
    const walls = Object.freeze({
      ally: Object.freeze({
        hp: allyWallHp,
        maxHp: TUTORIAL_WALL_HP,
        ratio: clamp01(allyWallHp / TUTORIAL_WALL_HP),
      }),
      enemy: Object.freeze({
        hp: enemyWallHp,
        maxHp: TUTORIAL_WALL_HP,
        ratio: clamp01(enemyWallHp / TUTORIAL_WALL_HP),
      }),
    });

    const formation: TutorialFormationView = Object.freeze({
      active: formationActive || formationPhase === "formed",
      phase: formationPhase,
      id: formationId,
      name: logicalFormationName,
      label:
        formationPhase === "placing"
          ? "排位中"
          : formationPhase === "formed" || formationActive
            ? `${logicalFormationName ?? formationName} · 成阵生效`
            : null,
    });

    const stateId: TutorialStateId = completed
      ? TUTORIAL_STATE_IDS.completed
      : skipPromptOpen
        ? TUTORIAL_STATE_IDS.replaySkip
        : TUTORIAL_STATE_IDS.step1;
    const topChip = `教学 ${Math.min(step, TUTORIAL_TOTAL_STEPS)}/6 · ${
      mode === "forced" ? "强制" : mode === "replay" && completed ? "重看" : "重看"
    }`;
    const bannerPrefix = mode === "forced" ? "首局强制 · " : "";
    const banner = completed
      ? `${TUTORIAL_COMPLETED_TITLE}：${TUTORIAL_COMPLETED_HINT}`
      : `${bannerPrefix}步骤 ${step}/6：${def.banner}`;

    return Object.freeze({
      pageId: TUTORIAL_PAGE_ID,
      screenId: TUTORIAL_SCREEN_ID,
      stateId,
      mode,
      forced: mode === "forced",
      allowSkip: mode === "replay" && !completed,
      step,
      totalSteps: TUTORIAL_TOTAL_STEPS,
      stepTitle: def.title,
      guide: def.guide,
      banner,
      completionCondition: def.completion,
      topChip,
      completed,
      skipped,
      completedSteps: Object.freeze([...completedSteps]),
      highlight: def.highlight,
      gold: resourceState.gold,
      foodUsed: foodUsed(resourceState),
      foodRemaining: foodRemaining(resourceState),
      foodCapacity: resourceState.foodCapacityCurrent,
      foodCap: resourceState.foodCap,
      barracks: Object.freeze(barracks),
      pageIndex: 0,
      pageCount: 2,
      pageSize: 6,
      farmSlots: Object.freeze(farmSlots),
      tokens: Object.freeze(tokens),
      pendingEntry,
      walls,
      enemySpawned,
      enemyCount,
      formation,
      lockRequested,
      notice: lastNotice,
      retries,
      completedOverlay: completed,
      skipPromptOpen,
      stats: Object.freeze({
        fragmentsEarned: 0 as const,
        rewardsEarned: 0 as const,
        firstWinConsumed: false as const,
        statsRecorded: false as const,
        externalResourcesConsumed: false as const,
      }),
      elapsedTicks,
      tickFraction: clamp01(tickAccumulatorMs / TUTORIAL_TICK_MS),
    });
  }

  function recordStepCompleted(completedStep: number): void {
    if (!completedSteps.includes(completedStep)) {
      completedSteps = [...completedSteps, completedStep].sort(
        (left, right) => left - right,
      );
    }
    if (!reconstructing) {
      try {
        options.onStepComplete?.(completedStep);
      } catch {
        // Save persistence failure must not break tutorial flow; host logs it.
      }
      emit({
        type: "step_completed",
        step: completedStep,
        completedSteps: Object.freeze([...completedSteps]),
        completed: completedStep === TUTORIAL_TOTAL_STEPS,
      });
    }
  }

  function spawnEnemyWave(): void {
    if (enemySpawned) return;
    syncWorldFromEngine();
    const occupied = new Set(
      worldUnits
        .filter((unit) => unit.cell !== null)
        .map((unit) => {
          const offset = axialToOffset(unit.cell ?? { q: 0, r: 0 });
          return `${offset.col},${offset.row}`;
        }),
    );
    const chosen: { col: number; row: number }[] = [];
    for (const [col, row] of TUTORIAL_ENEMY_CELLS) {
      if (chosen.length >= 2) break;
      if (!zhexiaMap.isPassable(col, row)) continue;
      if (occupied.has(`${col},${row}`)) continue;
      chosen.push({ col, row });
      occupied.add(`${col},${row}`);
    }
    if (chosen.length < 2) {
      throw new TutorialError("tutorial enemy wave cells are unavailable");
    }
    const added: WorldUnit[] = [];
    for (const cell of chosen) {
      nextConfirmSeq += 1;
      const confirmSeq = nextConfirmSeq;
      added.push({
        id: `tutorial_enemy_${confirmSeq}`,
        side: "enemy",
        kind: "unit",
        refId: "unit_daodun",
        confirmSeq,
        status: "on_field",
        cell: Object.freeze(offsetToAxial(cell.col, cell.row)),
        hp: 120,
        maxHp: 120,
      });
    }
    worldUnits = [...worldUnits, ...added];
    enemySpawned = true;
    engine = buildEngineFromWorld();
    emit({ type: "enemy_wave_spawned", count: added.length, step });
  }

  function finishStep(completedStep: number): void {
    recordStepCompleted(completedStep);
    if (completedStep >= TUTORIAL_TOTAL_STEPS) {
      completed = true;
      lockRequested = false;
      setNotice("success", TUTORIAL_COMPLETED_TITLE, 100000);
      emit({
        type: "completed",
        completedSteps: Object.freeze([...completedSteps]),
        stats: Object.freeze({
          fragmentsEarned: 0 as const,
          rewardsEarned: 0 as const,
          firstWinConsumed: false as const,
          statsRecorded: false as const,
          externalResourcesConsumed: false as const,
        }),
      });
      return;
    }
    if (completedStep === 5) {
      formationActive = true;
      logicalFormationName = logicalFormationName ?? formationName;
      formationPhase = "formed";
      formationId = formationId ?? qinglong?.id ?? "form_qinglong";
      spawnEnemyWave();
      beginStep(6);
      return;
    }
    beginStep(completedStep + 1);
  }

  function checkStepCompletionAfterTick(tick: CombatTickResult): boolean {
    if (step === 1) {
      const unit = worldUnits.find(
        (entry) =>
          entry.side === "ally" &&
          entry.kind === "unit" &&
          entry.refId === "unit_daodun" &&
          entry.status === "on_field" &&
          entry.cell !== null,
      );
      if (unit?.cell) {
        const distance = hexDistance(entryAxial, unit.cell);
        if (distance >= 2) {
          finishStep(1);
          return true;
        }
      }
      return false;
    }
    if (step === 4) {
      const general = worldUnits.find(
        (entry) =>
          entry.side === "ally" &&
          entry.kind === "general" &&
          entry.refId === "gen_guanyu" &&
          entry.status === "on_field" &&
          entry.cell !== null,
      );
      if (!general?.cell) return false;
      const allies = worldUnits.filter(
        (entry) =>
          entry.side === "ally" &&
          entry.kind === "unit" &&
          entry.status === "on_field" &&
          entry.cell !== null,
      );
      const daodun = allies.filter((entry) => entry.refId === "unit_daodun");
      const gongbing = allies.filter((entry) => entry.refId === "unit_gongbing");
      if (daodun.length < 2 || gongbing.length < 1) return false;
      if (step4DeployedCount < 3) return false;
      const inRadius = allies.filter(
        (entry) =>
          entry.cell !== null &&
          hexDistance(entry.cell, general.cell as AxialCoord) <= joinRadius,
      );
      const nearDaodun = inRadius.filter(
        (entry) => entry.refId === "unit_daodun",
      );
      const nearGongbing = inRadius.filter(
        (entry) => entry.refId === "unit_gongbing",
      );
      if (nearDaodun.length >= 2 && nearGongbing.length >= 1) {
        finishStep(4);
        return true;
      }
      return false;
    }
    if (step === 5) {
      if (!lockRequested) return false;
      if (formationPhase === "formed") {
        finishStep(5);
        return true;
      }
      return false;
    }
    if (step === 6) {
      const wallHit =
        tick.wallHits.some((hit) => hit.side === "enemy") ||
        (engine !== null && engine.getState().walls.enemy.wallHp < TUTORIAL_WALL_HP);
      if (wallHit) {
        finishStep(6);
        return true;
      }
      return false;
    }
    return false;
  }

  function afterTick(tick: CombatTickResult): void {
    syncWorldFromEngine();
    applyTutorialDirections();
    if (completed) return;
    if (step === 5) {
      if (!lockRequested) return;
      if (formationPhase === "formed") {
        if (formationFormedAtTick === null) {
          formationFormedAtTick = elapsedTicks;
        }
        if (
          elapsedTicks - formationFormedAtTick >=
          TUTORIAL_FORMATION_HOLD_TICKS
        ) {
          finishStep(5);
        }
      }
      return;
    }
    checkStepCompletionAfterTick(tick);
  }

  function simulateOneTick(): void {
    if (completed) return;
    if (step === 5 && !lockRequested) return;
    let currentEngine = ensureEngine();
    if (currentEngine.getState().finished) {
      const finishedState = currentEngine.getState();
      if (step === 6 && finishedState.walls.enemy.wallHp < TUTORIAL_WALL_HP) {
        finishStep(6);
        return;
      }
      gameRound += 1;
      currentEngine.startRound({
        round: gameRound,
        maxTicks: TUTORIAL_MAX_TICKS_PER_ROUND,
        finalRound: false,
      });
    }
    const tick = currentEngine.stepTick();
    elapsedTicks += 1;
    afterTick(tick);
  }

  function deployEntityFromResult(
    previousUnitIds: Set<string>,
    resultingState: SideResourceState,
  ): void {
    const entity: DeployedEntity | undefined = resultingState.units.find(
      (unit) => !previousUnitIds.has(unit.id),
    );
    syncWorldFromEngine();
    if (!entity) return;
    nextConfirmSeq += 1;
    if (entity.kind === "general") {
      worldUnits.push({
        id: entity.id,
        side: "ally",
        kind: "general",
        refId: entity.refId,
        confirmSeq: nextConfirmSeq,
        status: "awaiting_spawn",
        cell: null,
        hp: 260,
        maxHp: 260,
      });
    } else {
      worldUnits.push({
        id: entity.id,
        side: "ally",
        kind: "unit",
        refId: entity.refId,
        confirmSeq: nextConfirmSeq,
        status: "pending_entry",
        cell: null,
        hp: 100,
        maxHp: 100,
      });
    }
    engine = buildEngineFromWorld();
    applyTutorialDirections();
  }

  function expectedCard(slotIndex: number): boolean {
    const cardId = resourceState.barracksSlots[slotIndex];
    if (cardId === null || cardId === undefined) return false;
    const character = config.character(cardId);
    const general = config.general(cardId);
    if (step === 1) return character?.glyph === "刀";
    if (step === 2) return character?.glyph === "农";
    if (step === 3) return general?.id === "gen_guanyu";
    if (step === 4) {
      const def = currentStepDef();
      return (
        character !== null &&
        character.charType === "unit" &&
        def.scriptGlyphs.includes(character.glyph)
      );
    }
    return false;
  }

  function retryCurrentStepInternal(
    reason: string,
    action: string,
  ): TutorialActionResult {
    retries += 1;
    attemptsInStep += 1;
    if (stepSnapshot) {
      restoreSnapshot(stepSnapshot);
    }
    const notice = setNotice("warning", TUTORIAL_RETRY_NOTICE);
    emit({ type: "retry", step, reason, retries });
    return Object.freeze({
      ok: false,
      action,
      code: "WRONG_ACTION_RETRY",
      message: TUTORIAL_RETRY_NOTICE,
      step,
      notice,
    });
  }

  function findStepTargetSlot(target: number): number {
    for (let index = 0; index < resourceState.barracksSlots.length; index += 1) {
      const cardId = resourceState.barracksSlots[index];
      if (cardId === null) continue;
      const character = config.character(cardId);
      const general = config.general(cardId);
      if (target === 1 && character?.glyph === "刀") return index;
      if (target === 2 && character?.glyph === "农") return index;
      if (target === 3 && general?.id === "gen_guanyu") return index;
      if (target === 4 && character?.charType === "unit") {
        const def = currentStepDef();
        if (def.scriptGlyphs.includes(character.glyph)) return index;
      }
    }
    return -1;
  }

  function advanceUntilStepChanges(guardLimit = 2000): void {
    const startingStep = step;
    let guard = 0;
    while (step === startingStep && !completed && guard < guardLimit) {
      guard += 1;
      simulateOneTick();
    }
    if (guard >= guardLimit) {
      throw new TutorialError("tutorial prefix simulation exceeded guard");
    }
  }

  function initialize(): void {
    reconstructing = true;
    const prefix =
      mode === "replay"
        ? []
        : normalizeCompletedPrefix(options.initialCompletedSteps);
    if (prefix.length === TUTORIAL_TOTAL_STEPS) {
      completedSteps = [...prefix];
      completed = true;
      step = TUTORIAL_TOTAL_STEPS;
      reconstructing = false;
      return;
    }
    beginStep(1);
    for (const target of prefix) {
      if (step !== target) {
        throw new TutorialError(
          "tutorial resume prefix must be contiguous from step 1",
        );
      }
      if (target === 1) {
        const slot = findStepTargetSlot(1);
        if (slot >= 0) performStepAction(slot, false);
        advanceUntilStepChanges();
      } else if (target === 2) {
        const slot = findStepTargetSlot(2);
        if (slot >= 0) performStepAction(slot, false);
      } else if (target === 3) {
        const slot = findStepTargetSlot(3);
        if (slot >= 0) performStepAction(slot, false);
      } else if (target === 4) {
        for (let count = 0; count < 3; count += 1) {
          const slot = findStepTargetSlot(4);
          if (slot < 0) break;
          performStepAction(slot, false);
        }
        advanceUntilStepChanges();
      } else if (target === 5) {
        lockRequested = true;
        advanceUntilStepChanges();
      } else if (target === 6) {
        advanceUntilStepChanges();
      }
    }
    reconstructing = false;
    if (!completed) {
      const nextStep = Math.min(TUTORIAL_TOTAL_STEPS, prefix.length + 1);
      if (step !== nextStep) {
        beginStep(nextStep);
      }
    }
  }

  function performStepAction(slotIndex: number, emitEvents: boolean): TutorialActionResult {
    if (completed) {
      return Object.freeze({
        ok: false,
        action: "card",
        code: "COMPLETED",
        message: "教学已完成",
        step,
        notice: lastNotice,
      });
    }
    if (step < 1 || step > 4) {
      return emitEvents
        ? retryCurrentStepInternal("wrong-card", "card")
        : failureResult("card", "WRONG_ACTION_RETRY", TUTORIAL_RETRY_NOTICE);
    }
    if (slotIndex < 0 || slotIndex >= resourceState.barracksSlots.length) {
      return emitEvents
        ? retryCurrentStepInternal("invalid-slot", "card")
        : failureResult("card", "INVALID_SLOT", "该格为空，无法操作");
    }
    if (!expectedCard(slotIndex)) {
      return emitEvents
        ? retryCurrentStepInternal("wrong-card", "card")
        : failureResult("card", "WRONG_CARD", TUTORIAL_RETRY_CARD_NOTICE);
    }
    const previousIds = new Set(resourceState.units.map((unit) => unit.id));
    const result = performSlotAction(resourceState, config, slotIndex, "ally");
    if (!result.ok) {
      const notice = setNotice("failure", result.message);
      return Object.freeze({
        ok: false,
        action: "card",
        code: result.code,
        message: result.message,
        step,
        notice,
      });
    }
    resourceState = result.state;
    if (result.action === "deploy_unit" || result.action === "deploy_general") {
      deployEntityFromResult(previousIds, resourceState);
      if (result.action === "deploy_unit") {
        if (step === 4) step4DeployedCount += 1;
        const character = config.character(result.consumedCardId);
        const notice = setNotice(
          "success",
          `「${character?.glyph ?? "?"}」出战 · 占粮 ${result.foodSlot} · 0 金`,
        );
        if (emitEvents) {
          if (step === 1) {
            // completion waits for movement >= 2 hex
          } else if (step === 4) {
            stepSnapshot = stepSnapshot ?? captureSnapshot();
          }
        }
        return Object.freeze({
          ok: true,
          action: "card",
          code: null,
          message: notice.text,
          step,
          notice,
        });
      }
      const general = config.general(result.entity.refId);
      const notice = setNotice(
        "success",
        `「${general?.name ?? result.entity.refId}」出战 · 占粮 ${result.foodSlot} · 0 金`,
      );
      if (step === 3) {
        finishStep(3);
        return Object.freeze({
          ok: true,
          action: "card",
          code: null,
          message: notice.text,
          step,
          notice,
        });
      }
      return Object.freeze({
        ok: true,
        action: "card",
        code: null,
        message: notice.text,
        step,
        notice,
      });
    }
    if (result.action === "recruit_farmer") {
      farmStartedTick = elapsedTicks;
      const notice = setNotice(
        "success",
        `招农成功 · 占田位 ${result.farmSlotIndex + 1} · 0 金 · 开垦中`,
      );
      if (step === 2) {
        finishStep(2);
      }
      return Object.freeze({
        ok: true,
        action: "card",
        code: null,
        message: notice.text,
        step,
        notice,
      });
    }
    const notice = setNotice("info", "该牌当前不可操作");
    return Object.freeze({
      ok: false,
      action: "card",
      code: "NOOP",
      message: "该牌当前不可操作",
      step,
      notice,
    });
  }

  function failureResult(
    action: string,
    code: string,
    message: string,
  ): TutorialActionResult {
    return Object.freeze({
      ok: false,
      action,
      code,
      message,
      step,
      notice: lastNotice,
    });
  }

  function clickLockInternal(): TutorialActionResult {
    if (completed) {
      return Object.freeze({
        ok: false,
        action: "lock",
        code: "COMPLETED",
        message: "教学已完成",
        step,
        notice: lastNotice,
      });
    }
    if (step !== 5) {
      return retryCurrentStepInternal("wrong-lock", "lock");
    }
    if (lockRequested) {
      return Object.freeze({
        ok: true,
        action: "lock",
        code: null,
        message: "已锁定本回合",
        step,
        notice: lastNotice,
      });
    }
    lockRequested = true;
    const notice = setNotice(
      "info",
      "已锁定本回合 · 观察「排位中 → 成阵生效」",
    );
    return Object.freeze({
      ok: true,
      action: "lock",
      code: null,
      message: notice.text,
      step,
      notice,
    });
  }

  // Prefix reconstruction helper must be defined after performStepAction.
  initialize();

  return {
    getState: buildSnapshot,
    update(deltaMs: number): TutorialSnapshot {
      if (typeof deltaMs !== "number" || !Number.isFinite(deltaMs) || deltaMs < 0) {
        throw new TutorialError("deltaMs must be a non-negative finite number");
      }
      virtualMs += deltaMs;
      expireNotice();
      if (!completed && !skipPromptOpen) {
        if (step === 5 && !lockRequested) {
          tickAccumulatorMs = 0;
        } else {
          tickAccumulatorMs += deltaMs;
          let guard = 0;
          while (tickAccumulatorMs >= TUTORIAL_TICK_MS && !completed && guard < 100000) {
            guard += 1;
            tickAccumulatorMs -= TUTORIAL_TICK_MS;
            if (step === 5 && !lockRequested) {
              tickAccumulatorMs = 0;
              break;
            }
            simulateOneTick();
          }
        }
      }
      return buildSnapshot();
    },
    clickCard(slotIndex: number): TutorialActionResult {
      return performStepAction(slotIndex, true);
    },
    clickLock(): TutorialActionResult {
      return clickLockInternal();
    },
    clickRecruit(): TutorialActionResult {
      return retryCurrentStepInternal("recruit-not-in-tutorial", "recruit");
    },
    longPressSwap(_slotIndex: number): TutorialActionResult {
      return retryCurrentStepInternal("swap-not-in-tutorial", "swap");
    },
    clickFarmSlot(_slotIndex: number): TutorialActionResult {
      return retryCurrentStepInternal("farm-click-not-in-tutorial", "farm");
    },
    retryCurrentStep(reason = "wrong-action"): TutorialActionResult {
      return retryCurrentStepInternal(reason, "retry");
    },
    requestSkip(): TutorialActionResult {
      if (mode !== "replay") {
        return failureResult("skip", "SKIP_NOT_ALLOWED", "首局强制教学不可跳过");
      }
      if (completed) {
        return failureResult("skip", "COMPLETED", "教学已完成");
      }
      skipPromptOpen = true;
      setNotice("info", TUTORIAL_REPLAY_SKIP_TITLE, 100000);
      emit({ type: "skip_prompt", step });
      return Object.freeze({
        ok: true,
        action: "skip",
        code: null,
        message: TUTORIAL_REPLAY_SKIP_TITLE,
        step,
        notice: lastNotice,
      });
    },
    confirmSkip(): TutorialActionResult {
      if (!skipPromptOpen) {
        return failureResult("skip-confirm", "NO_SKIP_PROMPT", "未打开跳过确认");
      }
      skipPromptOpen = false;
      skipped = true;
      setNotice("info", "已跳过教学（不写普通进度、不发碎片）", 100000);
      emit({
        type: "skipped",
        step,
        completedSteps: Object.freeze([...completedSteps]),
      });
      return Object.freeze({
        ok: true,
        action: "skip-confirm",
        code: null,
        message: "已跳过教学",
        step,
        notice: lastNotice,
      });
    },
    cancelSkip(): TutorialActionResult {
      if (!skipPromptOpen) {
        return failureResult("skip-cancel", "NO_SKIP_PROMPT", "未打开跳过确认");
      }
      skipPromptOpen = false;
      lastNotice = null;
      emit({ type: "skip_cancelled", step });
      return Object.freeze({
        ok: true,
        action: "skip-cancel",
        code: null,
        message: "继续教学",
        step,
        notice: null,
      });
    },
    pause(): TutorialActionResult {
      const notice = setNotice("info", "已暂停教学，进度保留", 100000);
      emit({
        type: "paused",
        step,
        completedSteps: Object.freeze([...completedSteps]),
      });
      return Object.freeze({
        ok: true,
        action: "pause",
        code: null,
        message: notice.text,
        step,
        notice,
      });
    },
    getConfig(): TutorialConfigView {
      return Object.freeze({
        configVersion: config.configVersion,
        goldStart: TUTORIAL_GOLD_START,
        joinRadius,
        totalSteps: TUTORIAL_TOTAL_STEPS,
        enemyWaveCount: 2,
        entryCell: Object.freeze({
          col: entryOffset.col,
          row: entryOffset.row,
        }),
        enemyCells: Object.freeze(
          TUTORIAL_ENEMY_CELLS.map(([col, row]) => `${col},${row}`),
        ),
        tickMs: TUTORIAL_TICK_MS,
        wallHpStart: TUTORIAL_WALL_HP,
      });
    },
  };
}
