import {
  axialNeighbors,
  axialToOffset,
  hexDistance,
  offsetToAxial,
  type AxialCoord,
} from "../hex/index.ts";
import { zhexiaMap, type ZhexiaMap } from "../map/index.ts";
import {
  MovementEngine,
  compareOrderKey,
  milliHexPerTick,
  type MovementTickPlan,
  type ReservationRecord,
  type WaitRecord,
} from "../movement/index.ts";

import { canonicalDigest } from "../replay/index.ts";
import {
  applyTechWallDamage,
  computeWallDamageBonusPct,
  computeWallRegenPerRound,
  createTechState,
  getUnitTechModifiers,
  type SideTechState,
} from "../tech/index.ts";
import {
  applyScatterLineInterval,
  applyZhugeliangInterval,
  computeGuanyuHealAmount,
  computeScatterLineUnitIds,
  createFormationConfig,
  DEFAULT_EFFECT_SEED,
  formationSlotCells,
  adviceForReason,
  isValidFormationSlotCell,
  matchFormationAttempt,
  resolveKnockbackTarget,
  validateFormationSlots,
  ZHUGELIANG_MAX_STACKS,
  type FormationCandidateUnit,
  type FormationConfig,
  type FormationDef,
  type FormationFailureReason,
} from "../formation/index.ts";
import { Xorshift32Stream } from "../rng/index.ts";
import {
  CombatError,
  type CombatConfig,
  type CombatEquipmentDef,
  type CombatGeneralSkillDef,
  type CombatSide,
  type CombatTraitDef,
  type CombatUnitDef,
} from "./config.ts";
import {
  compareWallRatio,
  computeUnitDamage,
  computeWallBaseDamage,
  isTargetableCandidate,
  selectAttackTarget,
  type TargetCandidate,
  type TargetKind,
} from "./formulas.ts";

const FORMATION_RETRY_COOLDOWN_TICKS = 10 as const;
export const WALL_GUARD_RELEASE_HOLD_TICKS = 10 as const;

export type CombatUnitKind = "unit" | "general" | "farmer";
export type CombatUnitStatus = "on_field" | "pending_entry" | "awaiting_spawn";

export interface CombatUnitInput {
  readonly id: string;
  readonly side: CombatSide;
  readonly kind: CombatUnitKind;
  readonly refId: string;
  readonly confirmSeq: number;
  readonly cell?: AxialCoord | null;
  readonly status?: CombatUnitStatus;
  readonly hp?: number;
  readonly hexProgress?: number;
  readonly attackPctFixed?: number;
  readonly hpPctFixed?: number;
  readonly defenseFlat?: number;
  readonly attackIntervalPct?: number;
  readonly equipmentIds?: readonly string[];
  readonly star?: number;
}

export interface CombatSideSetup {
  readonly units: readonly CombatUnitInput[];
  readonly wallHp?: number;
  readonly wallHpMax?: number;
  readonly techState?: SideTechState;
}

export interface CombatEngineOptions {
  readonly map?: ZhexiaMap;
  readonly sides: {
    readonly ally: CombatSideSetup;
    readonly enemy: CombatSideSetup;
  };
  readonly round?: number;
  readonly maxTicks?: number;
  readonly finalRound?: boolean;
  /** Isolated deterministic stream for straggler solo effects (Zhangfei knockback). */
  readonly effectSeed?: number;
}

export type CombatReason =
  | "wall_broken"
  | "double_wall"
  | "final_ratio"
  | "ratio_draw"
  | "tick_limit";

export type CombatResult = "ally_win" | "enemy_win" | "draw" | "ongoing";

export interface CombatUnitState {
  readonly id: string;
  readonly side: CombatSide;
  readonly kind: "unit" | "general";
  readonly refId: string;
  readonly confirmSeq: number;
  readonly status: CombatUnitStatus;
  readonly cell: AxialCoord | null;
  readonly nextCell: AxialCoord | null;
  readonly hexProgress: number;
  readonly progressPerTick: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly rangeType: "melee" | "ranged";
  readonly rangeValue: number;
  readonly attackIntervalMs: number;
  readonly intervalTicks: number;
  readonly moveSpeed: number;
  readonly formationId: string | null;
  readonly formationSlotIndex: number | null;
  readonly scatterLine: boolean;
  readonly soloActive: boolean;
  readonly soloIntervalStacks: number;
}

export interface CombatFormationMemberState {
  readonly unitId: string;
  readonly slotIndex: number;
  readonly line: "front" | "back";
  readonly bonusType: "hp" | "attack";
  /** Effective fixed-point bonus currently applied (half during buffer, 0 while placing). */
  readonly bonusValue: number;
  readonly arrived: boolean;
}

export interface CombatFormationState {
  readonly formationId: string;
  readonly side: CombatSide;
  readonly generalUnitId: string;
  readonly generalRefId: string;
  readonly phase: "placing" | "formed" | "buffer";
  readonly sizeClass: "small" | "large";
  readonly bufferTicksRemaining: number;
  readonly replacementUnitId: string | null;
  readonly replacementSlotIndex: number | null;
  readonly members: readonly CombatFormationMemberState[];
}

export type CombatFormationEvent =
  | {
      readonly type: "placing_started";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly memberUnitIds: readonly string[];
    }
  | {
      readonly type: "formed";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly memberUnitIds: readonly string[];
    }
  | {
      readonly type: "placement_cancelled";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly reason:
        | FormationFailureReason
        | "member_died"
        | "leader_died";
    }
  | {
      readonly type: "buffer_started";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly ticks: number;
    }
  | {
      readonly type: "replacement_started";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly slotIndex: number;
      readonly unitId: string;
    }
  | {
      readonly type: "replacement_arrived";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly slotIndex: number;
      readonly unitId: string;
    }
  | {
      readonly type: "scatter";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string;
      readonly formationId: string;
      readonly reason:
        | "leader_died"
        | "below_threshold"
        | "replacement_failed"
        | "buffer_expired"
        | "stalled";
    }
  | {
      readonly type: "scatter_line_enter" | "scatter_line_exit";
      readonly tick: number;
      readonly side: CombatSide;
      readonly unitId: string;
    }
  | {
      readonly type: "solo_heal";
      readonly tick: number;
      readonly side: CombatSide;
      readonly unitId: string;
      readonly targetId: string;
      readonly amount: number;
      readonly hpBefore: number;
      readonly hpAfter: number;
    }
  | {
      readonly type: "solo_knockback";
      readonly tick: number;
      readonly side: CombatSide;
      readonly unitId: string;
      readonly targetId: string;
      readonly from: AxialCoord;
      readonly to: AxialCoord;
    }
  | {
      readonly type: "advice";
      readonly tick: number;
      readonly side: CombatSide;
      readonly generalUnitId: string | null;
      readonly generalRefId: string;
      readonly formationId: string;
      readonly reason: FormationFailureReason;
      readonly advice: string;
      readonly missingUnitIds: readonly string[];
    };

export interface CombatFarmerState {
  readonly id: string;
  readonly side: CombatSide;
  readonly refId: string;
}

export interface CombatWallState {
  readonly side: CombatSide;
  readonly wallHp: number;
  readonly wallHpMax: number;
  readonly shieldQuota: number;
  readonly shieldRemaining: number;
}

export interface CombatState {
  readonly tick: number;
  readonly round: number;
  readonly finished: boolean;
  readonly result: CombatResult | null;
  readonly winner: CombatSide | null;
  readonly reason: CombatReason | null;
  readonly units: readonly CombatUnitState[];
  readonly farmers: readonly CombatFarmerState[];
  readonly formations: readonly CombatFormationState[];
  readonly scatterLineUnitIds: readonly string[];
  readonly walls: {
    readonly ally: CombatWallState;
    readonly enemy: CombatWallState;
  };
}

export interface CombatEntryEvent {
  readonly type: "entry";
  readonly tick: number;
  readonly unitId: string;
  readonly side: CombatSide;
  readonly cell: AxialCoord;
}

export interface CombatGeneralSpawnEvent {
  readonly type: "general_spawn";
  readonly tick: number;
  readonly unitId: string;
  readonly side: CombatSide;
  readonly cell: AxialCoord;
}

export interface CombatAttackEvent {
  readonly attackerId: string;
  readonly attackerSide: CombatSide;
  readonly targetType: "unit" | "wall";
  readonly targetId: string | null;
  readonly targetSide: CombatSide | null;
  readonly damage: number;
}

export interface CombatUnitHit {
  readonly unitId: string;
  readonly side: CombatSide;
  readonly damage: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly killed: boolean;
}

export interface CombatWallHit {
  readonly side: CombatSide;
  readonly baseDamage: number;
  readonly reducedDamage: number;
  readonly absorbedByShield: number;
  readonly overflowDamage: number;
  readonly shieldBefore: number;
  readonly shieldAfter: number;
  readonly wallHpBefore: number;
  readonly wallHpAfter: number;
}

export interface CombatWallRepair {
  readonly side: CombatSide;
  readonly amount: number;
  readonly wallHpBefore: number;
  readonly wallHpAfter: number;
}

export interface CombatRoundStartHeal {
  readonly side: CombatSide;
  readonly unitId: string;
  readonly amount: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
}

export interface CombatTickResult {
  readonly tick: number;
  readonly round: number;
  readonly entries: readonly CombatEntryEvent[];
  readonly generalSpawns: readonly CombatGeneralSpawnEvent[];
  readonly attacks: readonly CombatAttackEvent[];
  readonly unitHits: readonly CombatUnitHit[];
  readonly wallHits: readonly CombatWallHit[];
  readonly deaths: readonly string[];
  readonly moves: readonly ReservationRecord[];
  readonly waits: readonly WaitRecord[];
  readonly formationEvents: readonly CombatFormationEvent[];
  readonly advice: readonly CombatFormationEvent[];
  readonly finished: boolean;
  readonly result: CombatResult | null;
  readonly winner: CombatSide | null;
  readonly reason: CombatReason | null;
  readonly state: CombatState;
}

export interface CombatRoundOptions {
  readonly round?: number;
  readonly maxTicks?: number;
  readonly finalRound?: boolean;
}

export interface CombatRoundResult {
  readonly round: number;
  readonly ticks: number;
  readonly result: CombatResult;
  readonly winner: CombatSide | null;
  readonly reason: CombatReason;
  readonly state: CombatState;
  readonly digest: string;
}

interface RuntimeUnit {
  id: string;
  side: CombatSide;
  kind: "unit" | "general";
  refId: string;
  confirmSeq: number;
  status: CombatUnitStatus;
  cell: AxialCoord | null;
  nextCell: AxialCoord | null;
  hexProgress: number;
  baseDef: CombatUnitDef;
  inputAttackPctFixed: number;
  inputHpPctFixed: number;
  defenseFlat: number;
  inputAttackIntervalPct: number;
  formationHpPctFixed: number;
  formationAttackPctFixed: number;
  formationId: string | null;
  formationSlotIndex: number | null;
  scatterLineActive: boolean;
  soloActive: boolean;
  soloIntervalStacks: number;
  tags: readonly string[];
  wallDamagePct: number;
  trait: CombatTraitDef | null;
  skill: CombatGeneralSkillDef | null;
  equipment: readonly CombatEquipmentDef[];
  star: number;
  starHpPctFixed: number;
  starAttackPctFixed: number;
  firstAttackUsed: boolean;
  firstHitReduceUsed: boolean;
  lastStandUsed: boolean;
  consecutiveTargetId: string | null;
  consecutiveHits: number;
  moveSinceAttack: number;
  chargeReady: boolean;
  killNextAttackBonusFixed: number;
  engagedAllyStacks: number;
  backlineUnreachableTicks: number;
  backlineRetryTick: number;
  lastAttackTick: number | null;
  attackIntervalMs: number;
  intervalTicks: number;
  nextAttackTick: number | null;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  rangeType: "melee" | "ranged";
  rangeValue: number;
  moveSpeed: number;
}

interface RuntimeFormationMember {
  readonly slotIndex: number;
  arrived: boolean;
}

interface RuntimeReplacement {
  readonly unitId: string;
  readonly slotIndex: number;
}

interface RuntimeFormation {
  readonly formationId: string;
  readonly side: CombatSide;
  readonly generalUnitId: string;
  readonly generalRefId: string;
  phase: "placing" | "formed" | "buffer";
  readonly members: Map<string, RuntimeFormationMember>;
  replacement: RuntimeReplacement | null;
  bufferTicksRemaining: number;
  bufferStartedTick: number | null;
  stalledTicks: number;
}

interface RuntimeWall {
  wallHp: number;
  wallHpMax: number;
}

const SIDES: readonly CombatSide[] = ["ally", "enemy"];

function isSafeNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function oppositeSide(side: CombatSide): CombatSide {
  return side === "ally" ? "enemy" : "ally";
}

function freezeAxial(coord: AxialCoord): AxialCoord {
  return Object.freeze({ q: coord.q, r: coord.r });
}

function sameCoord(left: AxialCoord, right: AxialCoord): boolean {
  return left.q === right.q && left.r === right.r;
}

function computeMaxHp(def: CombatUnitDef, hpPctFixed: number): number {
  return Math.max(
    1,
    Math.floor((def.hp * (1000 + hpPctFixed)) / 1000),
  );
}

function computeAttack(def: CombatUnitDef, attackPctFixed: number): number {
  return Math.max(
    1,
    Math.floor((def.attack * (1000 + attackPctFixed)) / 1000),
  );
}

function computeInterval(
  def: CombatUnitDef,
  intervalPct: number,
  tickMs: number,
): { attackIntervalMs: number; intervalTicks: number } {
  const attackIntervalMs = Math.max(
    500,
    Math.floor((def.attackIntervalMs * intervalPct) / 100),
  );
  return {
    attackIntervalMs,
    intervalTicks: Math.max(1, Math.floor(attackIntervalMs / tickMs)),
  };
}

export class CombatEngine {
  readonly config: CombatConfig;
  readonly map: ZhexiaMap;

  private readonly movement: MovementEngine;
  private readonly units: Map<string, RuntimeUnit>;
  private readonly farmers: CombatFarmerState[];
  private readonly walls: { ally: RuntimeWall; enemy: RuntimeWall };
  private readonly techStates: { ally: SideTechState; enemy: SideTechState };
  private readonly wallCells: { ally: readonly AxialCoord[]; enemy: readonly AxialCoord[] };
  private readonly targetLocks: Map<string, string>;
  private readonly unitMoveOverrides: Map<string, AxialCoord>;
  private readonly guardGoals: Map<string, { readonly threatId: string; readonly goal: AxialCoord }>;
  private readonly guardLeaseUntil: Map<string, number>;
  private readonly formations: Map<string, RuntimeFormation>;
  private readonly formationRetryBlockedUntil: Map<string, number>;
  private readonly adviceCooldown: Map<string, number>;
  private readonly effectStream: Xorshift32Stream;

  private round: number;
  private roundTick: number;
  private maxTicks: number;
  private finalRound: boolean;
  private finished: boolean;
  private outcome: { result: CombatResult; winner: CombatSide | null; reason: CombatReason } | null;
  private history: CombatTickResult[];
  private pendingRepairs: CombatWallRepair[];
  private pendingRoundStartHeals: CombatRoundStartHeal[];

  constructor(config: CombatConfig, options: CombatEngineOptions) {
    this.config = config;
    this.map = options.map ?? zhexiaMap;
    this.units = new Map();
    this.farmers = [];
    this.walls = {
      ally: { wallHp: 0, wallHpMax: 0 },
      enemy: { wallHp: 0, wallHpMax: 0 },
    };
    this.techStates = {
      ally: options.sides.ally.techState ?? createTechState(),
      enemy: options.sides.enemy.techState ?? createTechState(),
    };
    this.wallCells = {
      ally: this.collectWallCells("ally"),
      enemy: this.collectWallCells("enemy"),
    };
    this.targetLocks = new Map();
    this.unitMoveOverrides = new Map();
    this.guardGoals = new Map();
    this.guardLeaseUntil = new Map();
    this.formations = new Map();
    this.formationRetryBlockedUntil = new Map();
    this.adviceCooldown = new Map();
    const effectSeed = options.effectSeed ?? DEFAULT_EFFECT_SEED;
    if (
      typeof effectSeed !== "number" ||
      !Number.isInteger(effectSeed) ||
      effectSeed < 0 ||
      effectSeed > 0xffffffff ||
      effectSeed === 0
    ) {
      throw new CombatError("effectSeed must be a non-zero unsigned 32-bit integer");
    }
    this.effectStream = new Xorshift32Stream(effectSeed);
    this.round = options.round ?? 1;
    if (!Number.isSafeInteger(this.round) || this.round < 1) {
      throw new CombatError("round must be a positive integer");
    }
    this.roundTick = 0;
    this.maxTicks = options.maxTicks ?? config.maxTicks;
    this.validateMaxTicks(this.maxTicks);
    this.finalRound = options.finalRound ?? this.round >= config.roundsTotal;
    this.finished = false;
    this.outcome = null;
    this.history = [];
    this.pendingRepairs = [];
    this.pendingRoundStartHeals = [];

    for (const side of SIDES) {
      const setup = options.sides[side];
      const wallHpMax = setup.wallHpMax ?? config.wallHpStart;
      if (!isSafeNonNegInt(wallHpMax) || wallHpMax <= 0) {
        throw new CombatError(`${side}.wallHpMax must be a positive safe integer`);
      }
      const wallHp = setup.wallHp ?? wallHpMax;
      if (!isSafeNonNegInt(wallHp) || wallHp > wallHpMax) {
        throw new CombatError(`${side}.wallHp must be in [0, ${wallHpMax}]`);
      }
      this.walls[side] = { wallHp, wallHpMax };
      for (const input of setup.units) {
        this.registerUnit(input, this.techStates[side]);
      }
    }

    const movementInitial: {
      id: string;
      side: CombatSide;
      confirmSeq: number;
      cell: AxialCoord;
      hexProgress: number;
      moveSpeedPxPerS: number;
    }[] = [];
    for (const unit of this.sortedUnitsByOrderKey()) {
      if (unit.status !== "on_field" || unit.cell === null) continue;
      movementInitial.push({
        id: unit.id,
        side: unit.side,
        confirmSeq: unit.confirmSeq,
        cell: unit.cell,
        hexProgress: unit.hexProgress,
        moveSpeedPxPerS: unit.moveSpeed,
      });
    }
    try {
      this.movement = new MovementEngine(config.movementConfig, this.map, {
        units: movementInitial,
      });
    } catch (error) {
      throw new CombatError(
        `initial battlefield state is invalid: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    for (const unit of this.units.values()) {
      if (unit.status === "on_field") {
        unit.lastAttackTick = 0;
        unit.nextAttackTick = unit.intervalTicks;
      }
    }
  }

  private validateMaxTicks(value: number): void {
    if (!Number.isSafeInteger(value) || value < 1 || value > this.config.maxTicks) {
      throw new CombatError(
        `maxTicks must be an integer in [1, ${this.config.maxTicks}]`,
      );
    }
  }

  private collectWallCells(side: CombatSide): readonly AxialCoord[] {
    const region = side === "ally" ? "ally_wall" : "enemy_wall";
    const cells: AxialCoord[] = [];
    for (const cell of this.map.cells) {
      if (cell.region !== region) continue;
      if (cell.terrain !== "wall" && cell.terrain !== "gate") continue;
      cells.push(freezeAxial(offsetToAxial(cell.col, cell.row)));
    }
    return Object.freeze(cells);
  }

  private registerUnit(input: CombatUnitInput, techState: SideTechState): void {
    if (typeof input.id !== "string" || input.id.length === 0) {
      throw new CombatError("unit id must be a non-empty string");
    }
    if (input.side !== "ally" && input.side !== "enemy") {
      throw new CombatError(`unit ${input.id} has invalid side`);
    }
    if (this.units.has(input.id) || this.farmers.some((f) => f.id === input.id)) {
      throw new CombatError(`duplicate unit id: ${input.id}`);
    }
    if (!isSafeNonNegInt(input.confirmSeq)) {
      throw new CombatError(`unit ${input.id} confirmSeq must be a non-negative integer`);
    }
    if (input.kind === "farmer") {
      if (typeof input.refId !== "string" || input.refId.length === 0) {
        throw new CombatError(`farmer ${input.id} refId must be a non-empty string`);
      }
      // Farmers live in the non-hex city farm strip: never on the battlefield,
      // never occupying hexes, never targetable.
      this.farmers.push(
        Object.freeze({ id: input.id, side: input.side, refId: input.refId }),
      );
      return;
    }
    if (input.kind !== "unit" && input.kind !== "general") {
      throw new CombatError(`unit ${input.id} has invalid kind`);
    }
    const def = this.config.combatant(input.kind, input.refId);
    if (!def || !def.enabled) {
      throw new CombatError(
        `${input.kind} ${input.refId} for ${input.id} is missing or disabled`,
      );
    }
    const attackPctFixed = input.attackPctFixed ?? 0;
    const hpPctFixed = input.hpPctFixed ?? 0;
    const defenseFlat = input.defenseFlat ?? 0;
    const attackIntervalPct = input.attackIntervalPct ?? 100;
    for (const [label, value] of [
      ["attackPctFixed", attackPctFixed],
      ["hpPctFixed", hpPctFixed],
      ["defenseFlat", defenseFlat],
      ["attackIntervalPct", attackIntervalPct],
    ] as const) {
      if (!Number.isSafeInteger(value)) {
        throw new CombatError(`unit ${input.id} ${label} must be an integer`);
      }
    }
    if (attackIntervalPct <= 0) {
      throw new CombatError(`unit ${input.id} attackIntervalPct must be > 0`);
    }
    const techMods = getUnitTechModifiers(techState, input.refId, def.tags);
    const star = input.star ?? 0;
    if (!Number.isSafeInteger(star) || star < 0 || star > 5) {
      throw new CombatError(`unit ${input.id} star must be an integer in [0, 5]`);
    }
    const progression = this.config.progressionStep(input.kind, star);
    // progression tables store integer percent points (4 = +4%); combat
    // multipliers are held at fixed ×1000 scale, so each point adds 10.
    const starHpPctFixed = (progression?.hpPct ?? 0) * 10;
    const starAttackPctFixed = (progression?.attackPct ?? 0) * 10;
    const trait = this.config.trait(def.traitId);
    const skill = input.kind === "general" ? this.config.generalSkill(def.id) : null;
    const equipment: CombatEquipmentDef[] = [];
    for (const equipmentId of input.equipmentIds ?? []) {
      const item = this.config.equipmentById(equipmentId);
      if (!item) continue;
      if (input.kind === "general" && item.allowedGeneralId !== def.id) continue;
      equipment.push(item);
    }
    const maxHp = computeMaxHp(def, hpPctFixed + techMods.hpPctFixed + starHpPctFixed);
    const defense = Math.max(0, def.defense + defenseFlat);
    const defaultStatus: CombatUnitStatus =
      input.status ??
      (input.cell !== undefined && input.cell !== null
        ? "on_field"
        : input.kind === "general"
          ? "awaiting_spawn"
          : "pending_entry");
    let status = defaultStatus;
    if (input.kind === "unit" && status === "awaiting_spawn") {
      throw new CombatError(`unit ${input.id} cannot use awaiting_spawn`);
    }
    let cell: AxialCoord | null = null;
    let hexProgress = 0;
    let hp = maxHp;
    if (status === "on_field") {
      if (!input.cell) {
        throw new CombatError(`unit ${input.id} on_field requires cell`);
      }
      const coord = input.cell;
      if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r)) {
        throw new CombatError(`unit ${input.id} cell must be integer axial coordinates`);
      }
      const offset = axialToOffset(coord);
      if (!this.map.isInGrid(offset.col, offset.row)) {
        throw new CombatError(`unit ${input.id} cell is outside the map`);
      }
      if (this.map.isBlocked(offset.col, offset.row)) {
        throw new CombatError(`unit ${input.id} cell is blocked`);
      }
      cell = freezeAxial(coord);
      const rawProgress = input.hexProgress ?? 0;
      if (!isSafeNonNegInt(rawProgress) || rawProgress > 1000) {
        throw new CombatError(`unit ${input.id} hexProgress must be in [0, 1000]`);
      }
      hexProgress = rawProgress;
      if (input.hp !== undefined) {
        if (!Number.isSafeInteger(input.hp) || input.hp <= 0) {
          throw new CombatError(`unit ${input.id} hp must be a positive integer`);
        }
        hp = Math.min(input.hp, maxHp);
      }
    } else if (input.cell !== undefined && input.cell !== null) {
      throw new CombatError(`unit ${input.id} ${status} must not have a cell`);
    }

    const runtime: RuntimeUnit = {
      id: input.id,
      side: input.side,
      kind: input.kind,
      refId: input.refId,
      confirmSeq: input.confirmSeq,
      status,
      cell,
      nextCell: null,
      hexProgress,
      baseDef: def,
      inputAttackPctFixed: attackPctFixed,
      inputHpPctFixed: hpPctFixed,
      defenseFlat,
      inputAttackIntervalPct: attackIntervalPct,
      formationHpPctFixed: 0,
      formationAttackPctFixed: 0,
      formationId: null,
      formationSlotIndex: null,
      scatterLineActive: false,
      soloActive: false,
      soloIntervalStacks: 0,
      tags: def.tags,
      wallDamagePct: def.wallDamagePct,
      trait,
      skill,
      equipment: Object.freeze(equipment),
      star,
      starHpPctFixed,
      starAttackPctFixed,
      firstAttackUsed: false,
      firstHitReduceUsed: false,
      lastStandUsed: false,
      consecutiveTargetId: null,
      consecutiveHits: 0,
      moveSinceAttack: 0,
      chargeReady: false,
      killNextAttackBonusFixed: 0,
      engagedAllyStacks: 0,
      backlineUnreachableTicks: 0,
      backlineRetryTick: 0,
      lastAttackTick: null,
      attackIntervalMs: 0,
      intervalTicks: 1,
      nextAttackTick: null,
      hp,
      maxHp,
      attack: 1,
      defense,
      rangeType: def.rangeType,
      rangeValue: def.rangeValue,
      moveSpeed: def.moveSpeed,
    };
    this.units.set(input.id, runtime);
    this.refreshUnitStats(runtime);
  }

  private refreshUnitStats(unit: RuntimeUnit): void {
    const techMods = getUnitTechModifiers(
      this.techStates[unit.side],
      unit.refId,
      unit.tags,
    );
    const previousIntervalTicks = unit.intervalTicks;
    const hpPctFixed =
      unit.inputHpPctFixed +
      techMods.hpPctFixed +
      unit.formationHpPctFixed +
      unit.starHpPctFixed;
    const attackPctFixed =
      unit.inputAttackPctFixed +
      techMods.attackPctFixed +
      unit.formationAttackPctFixed +
      unit.starAttackPctFixed;
    unit.maxHp = computeMaxHp(unit.baseDef, hpPctFixed);
    unit.attack = computeAttack(unit.baseDef, attackPctFixed);
    unit.defense = Math.max(0, unit.baseDef.defense + unit.defenseFlat);
    if (unit.hp > unit.maxHp) unit.hp = unit.maxHp;
    const baseInterval = computeInterval(
      unit.baseDef,
      unit.inputAttackIntervalPct,
      this.config.tickMs,
    ).attackIntervalMs;
    let intervalMs = baseInterval;
    if (unit.scatterLineActive) {
      intervalMs = applyScatterLineInterval(intervalMs, this.config.formationConfig);
    }
    if (unit.skill?.effectType === "engaged_ally_interval_reduce_pct" && unit.engagedAllyStacks > 0) {
      const stacks = Math.min(unit.engagedAllyStacks, unit.skill.effectParam);
      for (let index = 0; index < stacks; index += 1) {
        intervalMs = Math.max(
          500,
          Math.floor((intervalMs * (1000 - unit.skill.effectValue)) / 1000),
        );
      }
    } else if (
      unit.skill === null &&
      unit.refId === "gen_zhugeliang" &&
      unit.soloIntervalStacks > 0
    ) {
      intervalMs = applyZhugeliangInterval(
        intervalMs,
        unit.soloIntervalStacks,
        this.config.formationConfig,
      );
    }
    unit.attackIntervalMs = intervalMs;
    unit.intervalTicks = Math.max(1, Math.floor(intervalMs / this.config.tickMs));
    if (
      unit.intervalTicks !== previousIntervalTicks &&
      unit.nextAttackTick !== null &&
      unit.lastAttackTick !== null
    ) {
      unit.nextAttackTick = unit.lastAttackTick + unit.intervalTicks;
    }
  }

  private refreshAllUnitStats(): void {
    for (const unit of this.units.values()) {
      this.refreshUnitStats(unit);
    }
  }

  addUnits(inputs: readonly CombatUnitInput[]): void {
    if (!this.finished && this.roundTick > 0) {
      throw new CombatError("addUnits is only allowed between rounds");
    }
    for (const input of inputs) {
      const techState =
        input.side === "ally" ? this.techStates.ally : this.techStates.enemy;
      this.registerUnit(input, techState);
    }
    const movementIds = new Set<string>(inputs.map((input) => input.id));
    const onField = [...movementIds]
      .map((id) => this.units.get(id))
      .filter((unit): unit is RuntimeUnit =>
        unit !== undefined && unit.status === "on_field" && unit.cell !== null,
      );
    if (onField.length > 0) {
      try {
        this.movement.addUnits(
          onField.map((unit) => ({
            id: unit.id,
            side: unit.side,
            confirmSeq: unit.confirmSeq,
            cell: unit.cell as AxialCoord,
            hexProgress: unit.hexProgress,
            moveSpeedPxPerS: unit.moveSpeed,
          })),
        );
      } catch (error) {
        throw new CombatError(
          `cannot add battlefield units: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  setSideTechState(side: CombatSide, techState: SideTechState): void {
    this.techStates[side] = techState;
    for (const unit of this.units.values()) {
      if (unit.side !== side) continue;
      this.refreshUnitStats(unit);
    }
  }

  getTechState(side: CombatSide): SideTechState {
    return this.techStates[side];
  }

  getHistory(): readonly CombatTickResult[] {
    return this.history;
  }

  setUnitMoveGoal(unitId: string, goal: AxialCoord | null): void {
    const unit = this.units.get(unitId);
    if (!unit) return;
    if (goal === null) {
      this.unitMoveOverrides.delete(unitId);
      return;
    }
    if (!Number.isInteger(goal.q) || !Number.isInteger(goal.r)) {
      throw new CombatError(`unit ${unitId} move goal must be integer axial coordinates`);
    }
    const offset = axialToOffset(goal);
    if (!this.map.isInGrid(offset.col, offset.row)) {
      throw new CombatError(`unit ${unitId} move goal is outside the map`);
    }
    if (this.map.isBlocked(offset.col, offset.row)) {
      throw new CombatError(`unit ${unitId} move goal is blocked`);
    }
    this.unitMoveOverrides.set(unitId, freezeAxial(goal));
  }

  clearUnitMoveGoals(): void {
    this.unitMoveOverrides.clear();
  }

  startRound(options: CombatRoundOptions = {}): void {
    if (options.round !== undefined) {
      if (!Number.isSafeInteger(options.round) || options.round < 1) {
        throw new CombatError("round must be a positive integer");
      }
      this.round = options.round;
    }
    if (options.maxTicks !== undefined) {
      this.validateMaxTicks(options.maxTicks);
      this.maxTicks = options.maxTicks;
    }
    if (options.finalRound !== undefined) {
      this.finalRound = options.finalRound;
    } else if (options.round !== undefined) {
      this.finalRound = this.round >= this.config.roundsTotal;
    }
    this.roundTick = 0;
    this.finished = false;
    this.outcome = null;
    this.history = [];
    this.targetLocks.clear();
    this.unitMoveOverrides.clear();
    this.guardGoals.clear();
    this.pendingRepairs = [];
    this.pendingRoundStartHeals = [];
    for (const unit of this.units.values()) {
      unit.firstAttackUsed = false;
      unit.firstHitReduceUsed = false;
      unit.lastStandUsed = false;
      unit.consecutiveTargetId = null;
      unit.consecutiveHits = 0;
      unit.moveSinceAttack = 0;
      unit.chargeReady = false;
      unit.killNextAttackBonusFixed = 0;
      unit.engagedAllyStacks = 0;
      unit.backlineUnreachableTicks = 0;
      unit.backlineRetryTick = 0;
      if (unit.status === "on_field") {
        unit.lastAttackTick = 0;
        unit.nextAttackTick = unit.intervalTicks;
      } else {
        unit.lastAttackTick = null;
        unit.nextAttackTick = null;
      }
    }
    if (this.round >= 4) {
      for (const side of SIDES) {
        const regen = computeWallRegenPerRound(this.techStates[side]);
        if (regen <= 0) continue;
        const wall = this.walls[side];
        if (wall.wallHp <= 0) continue;
        const before = wall.wallHp;
        const after = Math.min(wall.wallHpMax, before + regen);
        if (after > before) {
          wall.wallHp = after;
          this.pendingRepairs.push(
            Object.freeze({
              side,
              amount: after - before,
              wallHpBefore: before,
              wallHpAfter: after,
            }),
          );
        }
      }
    }
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.hp <= 0) continue;
      if (unit.skill?.effectType !== "round_start_heal_pct") continue;
      const amount = Math.max(
        1,
        Math.floor((unit.maxHp * unit.skill.effectValue) / 1000),
      );
      const before = unit.hp;
      const after = Math.min(unit.maxHp, before + amount);
      if (after > before) {
        unit.hp = after;
        this.pendingRoundStartHeals.push(
          Object.freeze({
            side: unit.side,
            unitId: unit.id,
            amount: after - before,
            hpBefore: before,
            hpAfter: after,
          }),
        );
      }
    }
  }

  runRound(options: CombatRoundOptions = {}): CombatRoundResult {
    this.startRound(options);
    while (!this.finished && this.roundTick < this.maxTicks) {
      this.stepTick();
    }
    const outcome = this.outcome;
    if (outcome === null) {
      throw new CombatError("round did not produce an outcome");
    }
    const state = this.getState();
    return Object.freeze({
      round: this.round,
      ticks: this.roundTick,
      result: outcome.result,
      winner: outcome.winner,
      reason: outcome.reason,
      state,
      digest: combatDigest(state),
    });
  }

  stepTick(): CombatTickResult {
    if (this.finished) {
      throw new CombatError("battle round is already finished");
    }
    if (this.roundTick >= this.maxTicks) {
      throw new CombatError("battle round reached maxTicks");
    }
    const tick = this.roundTick + 1;
    const entries: CombatEntryEvent[] = [];
    const generalSpawns: CombatGeneralSpawnEvent[] = [];
    const formationEvents: CombatFormationEvent[] = [];
    const repairs = tick === 1 ? this.pendingRepairs : [];
    const roundStartHeals = tick === 1 ? this.pendingRoundStartHeals : [];
    if (tick === 1) {
      this.pendingRepairs = [];
      this.pendingRoundStartHeals = [];
    }

    this.runEntryStep(tick, entries, generalSpawns);

    const yielded = new Set<string>();
    this.prepareEngagement();
    this.applyFormationMovement();

    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      if (unit.trait?.kind !== "backline_charge" || unit.trait.tag === null) continue;
      if (this.unitInFormation(unit.id)) continue;
      if (tick < unit.backlineRetryTick) continue;
      let best: RuntimeUnit | null = null;
      let bestDistance = Number.MAX_SAFE_INTEGER;
      for (const other of this.units.values()) {
        if (other.side === unit.side) continue;
        if (other.status !== "on_field" || other.cell === null || other.hp <= 0) continue;
        if (!other.tags.includes(unit.trait.tag)) continue;
        const distance = hexDistance(unit.cell, other.cell);
        if (
          distance < bestDistance ||
          (distance === bestDistance &&
            best !== null &&
            compareOrderKey(
              { confirmSeq: other.confirmSeq, unitId: other.id },
              { confirmSeq: best.confirmSeq, unitId: best.id },
            ) < 0)
        ) {
          best = other;
          bestDistance = distance;
        }
      }
      if (best !== null && best.cell !== null) {
        this.unitMoveOverrides.set(unit.id, freezeAxial(best.cell));
        unit.backlineUnreachableTicks = 0;
      } else {
        this.unitMoveOverrides.delete(unit.id);
        unit.backlineUnreachableTicks += 1;
        if (unit.backlineUnreachableTicks >= 5) {
          unit.backlineRetryTick = tick + 5;
          unit.backlineUnreachableTicks = 0;
        }
      }
    }
    const cellsBeforeMove = new Map<string, AxialCoord>();
    for (const unit of this.units.values()) {
      if (unit.status === "on_field" && unit.cell !== null) {
        cellsBeforeMove.set(unit.id, freezeAxial(unit.cell));
      }
    }
    let movementResult: {
      moves: readonly ReservationRecord[];
      waits: readonly WaitRecord[];
      state: {
        units: readonly {
          id: string;
          cell: AxialCoord;
          nextCell: AxialCoord | null;
          hexProgress: number;
        }[];
      };
    };
    try {
      const plan: MovementTickPlan = this.movement.planTick({
        formationGroups: this.formationGroupsForMovement(),
      });
      movementResult = this.movement.commitTick();
      void plan;
    } catch (error) {
      throw new CombatError(
        `movement step failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const movementUnits = new Map(
      movementResult.state.units.map((entry) => [entry.id, entry]),
    );
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field") continue;
      const moved = movementUnits.get(unit.id);
      if (moved !== undefined) {
        unit.cell = freezeAxial(moved.cell);
        unit.nextCell =
          moved.nextCell === null ? null : freezeAxial(moved.nextCell);
        unit.hexProgress = moved.hexProgress;
      }
    }
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null) continue;
      const before = cellsBeforeMove.get(unit.id);
      if (!before) continue;
      const movedHexes = hexDistance(before, unit.cell);
      if (movedHexes > 0) {
        unit.moveSinceAttack += movedHexes;
        if (
          unit.trait?.kind === "shock_charge" &&
          unit.moveSinceAttack >= unit.trait.paramA
        ) {
          unit.chargeReady = true;
        }
        if (
          unit.trait?.kind === "backline_charge" &&
          unit.moveSinceAttack >= unit.trait.paramA
        ) {
          unit.chargeReady = true;
        }
      }
    }
    for (const move of movementResult.moves) {
      if (move.yielded) yielded.add(move.unitId);
    }
    this.releaseStalledFormations(tick, movementResult, formationEvents);

    const engagedAfterMove = this.computeEngagedMap();
    this.runFormationPreAttack(tick, engagedAfterMove, formationEvents);
    this.syncFormationBonuses();
    this.applyStragglerState(tick, engagedAfterMove, formationEvents);
    this.refreshAllUnitStats();

    const attacks = this.buildAttackSnapshot(tick, yielded);
    const applied = this.applyAttackBatch(attacks, tick, formationEvents);

    this.runFormationPostDamage(tick, engagedAfterMove, formationEvents);
    this.syncFormationBonuses();
    const engagedAfterDamage = this.computeEngagedMap();
    this.applyStragglerState(tick, engagedAfterDamage, formationEvents);
    this.refreshAllUnitStats();

    this.roundTick = tick;
    this.checkOutcome(tick);

    const adviceEvents = formationEvents.filter(
      (event): event is Extract<CombatFormationEvent, { type: "advice" }> =>
        event.type === "advice",
    );
    const result: CombatTickResult = Object.freeze({
      tick,
      round: this.round,
      entries: Object.freeze(entries),
      generalSpawns: Object.freeze(generalSpawns),
      attacks: Object.freeze(applied.attacks),
      unitHits: Object.freeze(applied.unitHits),
      wallHits: Object.freeze(applied.wallHits),
      deaths: Object.freeze(applied.deaths),
      moves: movementResult.moves,
      waits: movementResult.waits,
      formationEvents: Object.freeze(formationEvents),
      advice: Object.freeze(adviceEvents),
      repairs: Object.freeze(repairs),
      roundStartHeals: Object.freeze(roundStartHeals),
      finished: this.finished,
      result: this.outcome?.result ?? null,
      winner: this.outcome?.winner ?? null,
      reason: this.outcome?.reason ?? null,
      state: this.getState(),
    });
    this.history.push(result);
    return result;
  }

  private runEntryStep(
    tick: number,
    entries: CombatEntryEvent[],
    generalSpawns: CombatGeneralSpawnEvent[],
  ): void {
    for (const side of SIDES) {
      const occupancy = new Set<string>();
      for (const unit of this.units.values()) {
        if (unit.status !== "on_field" || unit.cell === null) continue;
        occupancy.add(`${unit.cell.q},${unit.cell.r}`);
      }

      const entryCells = this.map
        .entryCells(side)
        .slice()
        .sort((left, right) => left.col - right.col)
        .map((entry) => freezeAxial(offsetToAxial(entry.col, entry.row)));
      const queue = this.sortedUnitsByOrderKey().filter(
        (unit) =>
          unit.side === side &&
          (unit.status === "pending_entry" || unit.status === "awaiting_spawn"),
      );
      if (queue.length === 0) continue;

      const spawnedInputs: {
        id: string;
        side: CombatSide;
        confirmSeq: number;
        cell: AxialCoord;
        hexProgress: number;
        moveSpeedPxPerS: number;
      }[] = [];
      let queueIndex = 0;
      for (const entryCell of entryCells) {
        if (queueIndex >= queue.length) break;
        const key = `${entryCell.q},${entryCell.r}`;
        if (occupancy.has(key)) continue;
        const unit = queue[queueIndex];
        queueIndex += 1;
        unit.status = "on_field";
        unit.cell = entryCell;
        unit.nextCell = null;
        unit.hexProgress = 0;
        unit.lastAttackTick = tick;
        unit.nextAttackTick = tick + unit.intervalTicks;
        occupancy.add(key);
        spawnedInputs.push({
          id: unit.id,
          side: unit.side,
          confirmSeq: unit.confirmSeq,
          cell: entryCell,
          hexProgress: 0,
          moveSpeedPxPerS: unit.moveSpeed,
        });
        if (unit.kind === "general") {
          generalSpawns.push(
            Object.freeze({
              type: "general_spawn",
              tick,
              unitId: unit.id,
              side,
              cell: freezeAxial(entryCell),
            }),
          );
        } else {
          entries.push(
            Object.freeze({
              type: "entry",
              tick,
              unitId: unit.id,
              side,
              cell: freezeAxial(entryCell),
            }),
          );
        }
      }
      if (spawnedInputs.length > 0) {
        this.movement.addUnits(spawnedInputs);
      }
    }
  }

  private selectTargetWithLock(
    unit: RuntimeUnit,
    candidates: readonly TargetCandidate[],
  ): TargetCandidate | null {
    let pool: readonly TargetCandidate[] = candidates;
    if (
      unit.trait?.kind === "backline_charge" &&
      unit.trait.tag !== null &&
      unit.cell !== null
    ) {
      const preferred = candidates.filter((candidate) => {
        if (candidate.side === unit.side) return false;
        if (!isTargetableCandidate(candidate)) return false;
        if (candidate.cell === null) return false;
        if (hexDistance(unit.cell as AxialCoord, candidate.cell) > unit.rangeValue) {
          return false;
        }
        const targetUnit = this.units.get(candidate.id);
        return targetUnit !== undefined && targetUnit.tags.includes(unit.trait!.tag as string);
      });
      if (preferred.length > 0) pool = preferred;
    }
    const lockedId = this.targetLocks.get(unit.id);
    if (lockedId !== undefined) {
      const locked = pool.find((candidate) => candidate.id === lockedId);
      if (
        locked !== undefined &&
        locked.side !== unit.side &&
        isTargetableCandidate(locked) &&
        unit.cell !== null &&
        hexDistance(unit.cell, locked.cell as AxialCoord) <= unit.rangeValue
      ) {
        return locked;
      }
      this.targetLocks.delete(unit.id);
    }
    const selected = selectAttackTarget(this.attackerView(unit), pool);
    if (selected !== null) {
      this.targetLocks.set(unit.id, selected.id);
    }
    return selected;
  }

  private wallAttackRangeFor(unit: RuntimeUnit): number {
    return unit.rangeType === "ranged"
      ? Math.max(this.config.wallAttackRange, unit.rangeValue)
      : this.config.wallAttackRange;
  }

  private inOwnHalf(unit: RuntimeUnit): boolean {
    if (unit.cell === null) return false;
    const row = axialToOffset(unit.cell).row;
    return unit.side === "ally" ? row >= 15 : row <= 14;
  }

  private guardThreatFor(
    unit: RuntimeUnit,
    candidates: readonly TargetCandidate[],
  ): TargetCandidate | null {
    if (unit.cell === null) return null;
    if (!this.inOwnHalf(unit)) return null;
    const threats: TargetCandidate[] = [];
    for (const candidate of candidates) {
      if (candidate.side === unit.side) continue;
      if (!isTargetableCandidate(candidate)) continue;
      const candidateCell = candidate.cell as AxialCoord;
      const enemyUnit = this.units.get(candidate.id);
      const enemyWallRange = enemyUnit
        ? this.wallAttackRangeFor(enemyUnit)
        : this.config.wallAttackRange;
      let adjacent = false;
      for (const wallCell of this.wallCells[unit.side]) {
        if (hexDistance(candidateCell, wallCell) <= enemyWallRange) {
          adjacent = true;
          break;
        }
      }
      if (!adjacent) continue;
      threats.push(candidate);
    }
    if (threats.length === 0) return null;
    threats.sort((left, right) => {
      const leftDistance = hexDistance(
        unit.cell as AxialCoord,
        left.cell as AxialCoord,
      );
      const rightDistance = hexDistance(
        unit.cell as AxialCoord,
        right.cell as AxialCoord,
      );
      if (leftDistance !== rightDistance) return leftDistance - rightDistance;
      return compareOrderKey(
        { confirmSeq: left.confirmSeq, unitId: left.id },
        { confirmSeq: right.confirmSeq, unitId: right.id },
      );
    });
    return threats[0];
  }

  private guardApproachCells(
    unit: RuntimeUnit,
    threatCell: AxialCoord,
  ): readonly AxialCoord[] {
    const maxRange = Math.max(1, unit.rangeValue);
    const seen = new Set<string>([`${threatCell.q},${threatCell.r}`]);
    const frontier: { readonly coord: AxialCoord; readonly distance: number }[] = [
      { coord: threatCell, distance: 0 },
    ];
    const result: AxialCoord[] = [];
    for (let head = 0; head < frontier.length; head += 1) {
      const current = frontier[head];
      if (current.distance >= maxRange) continue;
      for (const neighbor of axialNeighbors(current.coord)) {
        const key = `${neighbor.q},${neighbor.r}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const offset = axialToOffset(neighbor);
        if (!this.map.isInGrid(offset.col, offset.row)) continue;
        if (this.map.isBlocked(offset.col, offset.row)) continue;
        const next = { coord: freezeAxial(neighbor), distance: current.distance + 1 };
        if (next.distance <= maxRange) {
          result.push(next.coord);
          frontier.push(next);
        }
      }
    }
    return result;
  }

  private prepareEngagement(): void {
    const candidates = this.targetCandidates();
    const ordered = this.sortedUnitsByOrderKey().filter(
      (unit) =>
        unit.status === "on_field" &&
        unit.cell !== null &&
        unit.hp > 0,
    );
    const occupiedBy = new Map<string, string>();
    for (const unit of ordered) {
      if (unit.cell !== null) {
        occupiedBy.set(`${unit.cell.q},${unit.cell.r}`, unit.id);
      }
    }
    const tick = this.roundTick;
    interface GuardEntry {
      readonly threatId: string;
      readonly goal: AxialCoord;
    }
    interface GuardPlan {
      readonly unit: RuntimeUnit;
      readonly goal: AxialCoord;
    }
    const guardPlans: GuardPlan[] = [];
    const claimedGoals = new Map<string, string>();
    const nextGuardGoals = new Map<string, GuardEntry>();
    const nextLease = new Map<string, number>();
    const activeGuardGoal = new Map<string, AxialCoord>();
    const claimExisting = (
      unit: RuntimeUnit,
      existing: GuardEntry,
      threatId: string,
      leaseUntil: number,
    ): boolean => {
      const goalKey = `${existing.goal.q},${existing.goal.r}`;
      if (claimedGoals.has(goalKey)) return false;
      const occupant = occupiedBy.get(goalKey);
      if (occupant !== undefined && occupant !== unit.id) return false;
      claimedGoals.set(goalKey, unit.id);
      nextGuardGoals.set(unit.id, { threatId, goal: existing.goal });
      nextLease.set(unit.id, leaseUntil);
      activeGuardGoal.set(unit.id, existing.goal);
      return true;
    };
    for (const unit of ordered) {
      const target = this.selectTargetWithLock(unit, candidates);
      if (target !== null) continue;
      if (this.unitMoveOverrides.has(unit.id)) continue;
      const threat = this.guardThreatFor(unit, candidates);
      const existing = this.guardGoals.get(unit.id);
      if (threat !== null && threat.cell !== null) {
        const leaseUntil = tick + WALL_GUARD_RELEASE_HOLD_TICKS;
        if (
          existing !== undefined &&
          existing.threatId === threat.id &&
          hexDistance(existing.goal, threat.cell) <= unit.rangeValue
        ) {
          claimExisting(unit, existing, threat.id, leaseUntil);
        }
      } else if (existing !== undefined) {
        const leaseUntil = this.guardLeaseUntil.get(unit.id) ?? -1;
        if (leaseUntil >= tick) {
          claimExisting(unit, existing, existing.threatId, leaseUntil);
        }
      }
    }
    for (const unit of ordered) {
      const target = this.selectTargetWithLock(unit, candidates);
      if (target !== null || this.unitMoveOverrides.has(unit.id)) continue;
      const active = activeGuardGoal.get(unit.id);
      if (active !== undefined) {
        guardPlans.push({ unit, goal: active });
        continue;
      }
      const threat = this.guardThreatFor(unit, candidates);
      if (threat === null || threat.cell === null) continue;
      const candidatesCells = this.guardApproachCells(unit, threat.cell)
        .filter((cell) => {
          const key = `${cell.q},${cell.r}`;
          if (claimedGoals.has(key)) return false;
          const occupant = occupiedBy.get(key);
          return occupant === undefined || occupant === unit.id;
        })
        .sort((left, right) => {
          const leftDistance = hexDistance(unit.cell as AxialCoord, left);
          const rightDistance = hexDistance(unit.cell as AxialCoord, right);
          if (leftDistance !== rightDistance) {
            return leftDistance - rightDistance;
          }
          if (left.r !== right.r) return left.r - right.r;
          return left.q - right.q;
        });
      const goal = candidatesCells[0];
      if (goal === undefined) continue;
      const key = `${goal.q},${goal.r}`;
      claimedGoals.set(key, unit.id);
      const entry: GuardEntry = {
        threatId: threat.id,
        goal: freezeAxial(goal),
      };
      nextGuardGoals.set(unit.id, entry);
      nextLease.set(unit.id, tick + WALL_GUARD_RELEASE_HOLD_TICKS);
      guardPlans.push({ unit, goal: entry.goal });
    }
    this.guardGoals.clear();
    for (const [unitId, entry] of nextGuardGoals) {
      this.guardGoals.set(unitId, entry);
    }
    this.guardLeaseUntil.clear();
    for (const [unitId, lease] of nextLease) {
      this.guardLeaseUntil.set(unitId, lease);
    }
    const goalForUnit = new Map<string, AxialCoord>();
    for (const plan of guardPlans) {
      goalForUnit.set(plan.unit.id, plan.goal);
    }

    for (const unit of ordered) {
      const target = this.selectTargetWithLock(unit, candidates);
      let engaged = target !== null;
      let localGoal: AxialCoord | null = null;
      const cell = unit.cell as AxialCoord;
      const offset = axialToOffset(cell);
      const onEntryCell = this.map.isEntryCell(offset.col, offset.row);
      if (target !== null) {
        localGoal = onEntryCell ? null : freezeAxial(cell);
      } else if (this.unitMoveOverrides.has(unit.id)) {
        const goal = this.unitMoveOverrides.get(unit.id) as AxialCoord;
        localGoal = freezeAxial(goal);
        engaged = false;
      } else {
        const guardGoal = goalForUnit.get(unit.id);
        if (guardGoal !== undefined) {
          localGoal = freezeAxial(guardGoal);
        } else if (this.isAdjacentToWall(unit, oppositeSide(unit.side))) {
          localGoal = freezeAxial(cell);
        } else if (
          unit.kind === "general" &&
          !this.formations.has(unit.id) &&
          !this.unitInFormation(unit.id)
        ) {
          const def = this.config.formationConfig.formationByGeneral(unit.refId);
          const blockedUntil = this.formationRetryBlockedUntil.get(unit.id);
          const retryBlocked =
            blockedUntil !== undefined && this.roundTick + 1 < blockedUntil;
          if (def && def.enabled && !retryBlocked) {
            const anchor = this.stagingAnchorFor(unit, def);
            if (anchor !== null && this.shouldHoldForPreExitFormation(unit, anchor)) {
              localGoal = anchor;
            }
          }
        }
        engaged = false;
      }
      try {
        this.movement.updateUnit(unit.id, { engaged, localGoal });
      } catch (error) {
        throw new CombatError(
          `cannot update movement state for ${unit.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private formationDef(inst: RuntimeFormation): FormationDef {
    const def = this.config.formationConfig.formation(inst.formationId);
    if (!def) {
      throw new CombatError(`unknown formation: ${inst.formationId}`);
    }
    return def;
  }

  private slotCellFor(
    inst: RuntimeFormation,
    slotIndex: number,
    generalCell: AxialCoord,
  ): AxialCoord | null {
    const def = this.formationDef(inst);
    const result = formationSlotCells(def, generalCell, inst.side).find(
      (entry) => entry.slotIndex === slotIndex,
    );
    return result ? result.cell : null;
  }

  private occupantAt(cell: AxialCoord): string | null {
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      if (unit.cell.q === cell.q && unit.cell.r === cell.r) return unit.id;
    }
    return null;
  }

  private stagingAnchorFor(
    general: RuntimeUnit,
    def: FormationDef,
  ): AxialCoord | null {
    const side = general.side;
    const idealOffset = side === "ally" ? { col: 9, row: 26 } : { col: 10, row: 3 };
    const ideal = offsetToAxial(idealOffset.col, idealOffset.row);
    const candidates = this.map
      .deployPassableCells(side)
      .filter((cell) => !this.map.isEntryCell(cell.col, cell.row, side))
      .map((cell) => freezeAxial(offsetToAxial(cell.col, cell.row)))
      .sort((left, right) => {
        const leftDistance = hexDistance(left, ideal);
        const rightDistance = hexDistance(right, ideal);
        if (leftDistance !== rightDistance) return leftDistance - rightDistance;
        if (left.r !== right.r) return left.r - right.r;
        return left.q - right.q;
      });
    for (const cell of candidates) {
      if (!validateFormationSlots(this.map, def, cell, side).ok) continue;
      const occupant = this.occupantAt(cell);
      if (occupant !== null && occupant !== general.id) continue;
      return cell;
    }
    return null;
  }

  private shouldHoldForPreExitFormation(
    general: RuntimeUnit,
    anchor: AxialCoord,
  ): boolean {
    const def = this.config.formationConfig.formationByGeneral(general.refId);
    if (!def || !def.enabled) return false;
    const requiredSlots = def.slots.filter(
      (slot) => slot.requiredUnitId !== "@general",
    );
    if (requiredSlots.length === 0) return false;
    const matchesRequired = (unit: RuntimeUnit): boolean =>
      requiredSlots.some((slot) =>
        slot.requiredUnitId !== null
          ? unit.refId === slot.requiredUnitId
          : slot.requiredTag !== null && unit.tags.includes(slot.requiredTag),
      );
    for (const unit of this.units.values()) {
      if (unit.side !== general.side || unit.kind !== "unit") continue;
      if (!matchesRequired(unit)) continue;
      if (this.unitInFormation(unit.id)) continue;
      if (unit.status === "pending_entry" || unit.status === "awaiting_spawn") {
        return true;
      }
      if (
        unit.status === "on_field" &&
        unit.cell !== null &&
        unit.hp > 0 &&
        hexDistance(unit.cell, anchor) <=
          this.config.formationJoinRadius + 2
      ) {
        return true;
      }
    }
    return false;
  }

  private unitInFormation(unitId: string): boolean {
    for (const inst of this.formations.values()) {
      if (inst.members.has(unitId)) return true;
      if (inst.replacement !== null && inst.replacement.unitId === unitId) return true;
    }
    return false;
  }

  private isInFormedFormation(unitId: string): boolean {
    for (const inst of this.formations.values()) {
      if (inst.phase !== "formed") continue;
      if (inst.members.has(unitId)) return true;
      if (inst.replacement !== null && inst.replacement.unitId === unitId) {
        return true;
      }
    }
    return false;
  }

  private computeEngagedMap(): Map<string, boolean> {
    const candidates = this.targetCandidates();
    const result = new Map<string, boolean>();
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      result.set(
        unit.id,
        this.selectTargetWithLock(unit, candidates) !== null,
      );
    }
    return result;
  }

  private holdMovement(unit: RuntimeUnit): void {
    if (unit.cell === null) return;
    if (this.movement.getUnit(unit.id) === null) return;
    this.movement.updateUnit(unit.id, {
      engaged: true,
      localGoal: freezeAxial(unit.cell),
    });
  }

  private occupiedKeysExcluding(excludeUnitId: string): Set<string> {
    const occupied = new Set<string>();
    for (const other of this.units.values()) {
      if (other.id === excludeUnitId) continue;
      if (other.status !== "on_field" || other.cell === null || other.hp <= 0) continue;
      occupied.add(`${other.cell.q},${other.cell.r}`);
    }
    return occupied;
  }

  /**
   * Deterministic BFS local step on the static passable grid, treating other
   * units' start-of-tick cells as blocked (no pass-through, no swap, no
   * following a cell vacated in the same tick). Returns the immediate next
   * cell toward the goal, or null when the goal is unreachable.
   */
  private findStepToward(
    from: AxialCoord,
    to: AxialCoord,
    occupied: ReadonlySet<string>,
  ): AxialCoord | null {
    if (sameCoord(from, to)) return from;
    const goalKey = `${to.q},${to.r}`;
    if (occupied.has(goalKey)) return null;
    const startKey = `${from.q},${from.r}`;
    const parent = new Map<string, string | null>();
    const coordByKey = new Map<string, AxialCoord>([[startKey, from]]);
    parent.set(startKey, null);
    const queue: AxialCoord[] = [from];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      const currentKey = `${current.q},${current.r}`;
      if (currentKey === goalKey) {
        let stepKey: string = goalKey;
        let previous = parent.get(stepKey);
        while (previous !== null && previous !== undefined && previous !== startKey) {
          stepKey = previous;
          previous = parent.get(stepKey);
        }
        return coordByKey.get(stepKey) ?? null;
      }
      for (const neighbor of axialNeighbors(current)) {
        const offset = axialToOffset(neighbor);
        if (!this.map.isInGrid(offset.col, offset.row)) continue;
        if (this.map.isBlocked(offset.col, offset.row)) continue;
        const key = `${neighbor.q},${neighbor.r}`;
        if (parent.has(key) || occupied.has(key)) continue;
        parent.set(key, currentKey);
        coordByKey.set(key, freezeAxial(neighbor));
        queue.push(freezeAxial(neighbor));
      }
    }
    return null;
  }

  private placeStep(unit: RuntimeUnit, target: AxialCoord): void {
    if (unit.cell === null) return;
    if (sameCoord(unit.cell, target)) {
      this.holdMovement(unit);
      return;
    }
    const occupied = this.occupiedKeysExcluding(unit.id);
    const next = this.findStepToward(unit.cell, target, occupied);
    if (next === null || sameCoord(next, unit.cell)) {
      this.holdMovement(unit);
      return;
    }
    if (this.movement.getUnit(unit.id) === null) return;
    this.movement.updateUnit(unit.id, {
      engaged: false,
      localGoal: freezeAxial(next),
    });
  }

  private formationGroupsForMovement(): readonly {
    readonly leaderId: string;
    readonly memberIds: readonly string[];
  }[] {
    const groups: {
      readonly leaderId: string;
      readonly memberIds: readonly string[];
    }[] = [];
    for (const inst of this.sortedFormations()) {
      if (inst.phase !== "formed" || inst.replacement !== null) continue;
      const memberIds = [...inst.members.keys()];
      if (memberIds.length < 2) continue;
      let allAlive = true;
      for (const unitId of memberIds) {
        const unit = this.units.get(unitId);
        if (
          unit === undefined ||
          unit.status !== "on_field" ||
          unit.cell === null ||
          unit.hp <= 0
        ) {
          allAlive = false;
          break;
        }
      }
      if (!allAlive) continue;
      groups.push(
        Object.freeze({
          leaderId: inst.generalUnitId,
          memberIds: Object.freeze(memberIds.slice()),
        }),
      );
    }
    return Object.freeze(groups);
  }

  /**
   * Placement: the leader general holds position and members walk local steps
   * to their slot cells. Replacement transit also holds the general/arrived
   * members while the replacement walks to the vacant slot. Once formed, the
   * whole formation is passed to the movement engine as a lockstep group so
   * members always translate together with their relative slot offsets.
   */
  private applyFormationMovement(): void {
    for (const inst of this.formations.values()) {
      const general = this.units.get(inst.generalUnitId);
      if (!general || general.cell === null || general.hp <= 0) continue;
      if (inst.phase === "placing") {
        this.holdMovement(general);
        for (const [unitId, member] of inst.members) {
          if (unitId === inst.generalUnitId) continue;
          const unit = this.units.get(unitId);
          if (!unit || unit.cell === null || unit.hp <= 0) continue;
          const target = this.slotCellFor(inst, member.slotIndex, general.cell);
          if (target !== null) this.placeStep(unit, target);
        }
      } else if (inst.phase === "formed" && inst.replacement !== null) {
        this.holdMovement(general);
        for (const unitId of inst.members.keys()) {
          const unit = this.units.get(unitId);
          if (unit && unit.cell !== null) this.holdMovement(unit);
        }
        const replacement = this.units.get(inst.replacement.unitId);
        if (replacement && replacement.cell !== null && replacement.hp > 0) {
          const target = this.slotCellFor(
            inst,
            inst.replacement.slotIndex,
            general.cell,
          );
          if (target !== null) this.placeStep(replacement, target);
        }
      } else if (inst.phase === "formed") {
        // Strict formation marching: if any member is engaged, the whole
        // formation holds position to fight; otherwise the movement engine
        // translates all members together with the leader.
        let anyEngaged = false;
        for (const unitId of inst.members.keys()) {
          const unit = this.units.get(unitId);
          if (!unit || unit.cell === null || unit.hp <= 0) continue;
          for (const other of this.units.values()) {
            if (
              other.side === unit.side ||
              other.status !== "on_field" ||
              other.cell === null ||
              other.hp <= 0
            ) {
              continue;
            }
            if (hexDistance(unit.cell, other.cell) <= 1) {
              anyEngaged = true;
              break;
            }
          }
          if (anyEngaged) break;
        }
        if (anyEngaged) {
          for (const unitId of inst.members.keys()) {
            const unit = this.units.get(unitId);
            if (unit && unit.cell !== null) this.holdMovement(unit);
          }
        }
      }
    }
  }

  private sortedFormations(): RuntimeFormation[] {
    return [...this.formations.values()].sort((left, right) => {
      const leftUnit = this.units.get(left.generalUnitId);
      const rightUnit = this.units.get(right.generalUnitId);
      const leftKey = {
        confirmSeq: leftUnit?.confirmSeq ?? 0,
        unitId: left.generalUnitId,
      };
      const rightKey = {
        confirmSeq: rightUnit?.confirmSeq ?? 0,
        unitId: right.generalUnitId,
      };
      return compareOrderKey(leftKey, rightKey);
    });
  }

  private memberUnitIds(inst: RuntimeFormation): readonly string[] {
    return Object.freeze(
      [...inst.members.entries()]
        .sort(
          (left, right) =>
            left[1].slotIndex - right[1].slotIndex ||
            (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0),
        )
        .map((entry) => entry[0]),
    );
  }

  private emitAdvice(
    tick: number,
    side: CombatSide,
    generalUnitId: string | null,
    generalRefId: string,
    formationId: string,
    reason: FormationFailureReason,
    missingUnitIds: readonly string[],
    events: CombatFormationEvent[],
  ): void {
    const key = `${side}|${generalRefId}|${reason}`;
    const last = this.adviceCooldown.get(key);
    const window = this.config.formationConfig.adviceRepeatWindowTicks;
    if (last !== undefined && tick - last < window) return;
    this.adviceCooldown.set(key, tick);
    events.push(
      Object.freeze({
        type: "advice" as const,
        tick,
        side,
        generalUnitId,
        generalRefId,
        formationId,
        reason,
        advice: adviceForReason(reason),
        missingUnitIds: Object.freeze(missingUnitIds.slice()),
      }),
    );
  }

  private releaseFormationMovement(inst: RuntimeFormation): void {
    const ids = new Set<string>([
      inst.generalUnitId,
      ...inst.members.keys(),
    ]);
    if (inst.replacement !== null) {
      ids.add(inst.replacement.unitId);
    }
    for (const unitId of ids) {
      if (this.movement.getUnit(unitId) === null) continue;
      this.movement.updateUnit(unitId, {
        engaged: false,
        localGoal: null,
      });
    }
  }

  private cancelPlacement(
    inst: RuntimeFormation,
    tick: number,
    reason: FormationFailureReason | "member_died" | "leader_died",
    events: CombatFormationEvent[],
  ): void {
    this.formations.delete(inst.generalUnitId);
    this.releaseFormationMovement(inst);
    this.formationRetryBlockedUntil.set(
      inst.generalUnitId,
      tick + FORMATION_RETRY_COOLDOWN_TICKS,
    );
    events.push(
      Object.freeze({
        type: "placement_cancelled" as const,
        tick,
        side: inst.side,
        generalUnitId: inst.generalUnitId,
        formationId: inst.formationId,
        reason,
      }),
    );
    if (
      reason === "engaged" ||
      reason === "slot_blocked" ||
      reason === "out_of_range" ||
      reason === "missing_unit_type" ||
      reason === "replacement_failed"
    ) {
      this.emitAdvice(
        tick,
        inst.side,
        inst.generalUnitId,
        inst.generalRefId,
        inst.formationId,
        reason,
        [],
        events,
      );
    }
  }

  private releaseStalledFormations(
    tick: number,
    movementResult: {
      readonly moves: readonly { readonly unitId: string }[];
      readonly waits: readonly { readonly unitId: string; readonly reason: string }[];
    },
    events: CombatFormationEvent[],
  ): void {
    const movedIds = new Set(movementResult.moves.map((move) => move.unitId));
    const blockedIds = new Set(
      movementResult.waits
        .filter((wait) => wait.reason === "blocked")
        .map((wait) => wait.unitId),
    );
    for (const inst of this.sortedFormations()) {
      if (inst.phase !== "formed" || inst.replacement !== null) continue;
      let moved = false;
      let blocked = false;
      for (const unitId of inst.members.keys()) {
        if (movedIds.has(unitId)) moved = true;
        if (blockedIds.has(unitId)) blocked = true;
      }
      if (moved) {
        inst.stalledTicks = 0;
        continue;
      }
      if (!blocked) {
        inst.stalledTicks = 0;
        continue;
      }
      inst.stalledTicks += 1;
      if (inst.stalledTicks >= 6) {
        this.scatterInstance(inst, tick, "stalled", events);
        this.formationRetryBlockedUntil.set(inst.generalUnitId, tick + 999);
      }
    }
  }

  private scatterInstance(
    inst: RuntimeFormation,
    tick: number,
    reason:
      | "leader_died"
      | "below_threshold"
      | "replacement_failed"
      | "buffer_expired"
      | "stalled",
    events: CombatFormationEvent[],
  ): void {
    this.formations.delete(inst.generalUnitId);
    this.formationRetryBlockedUntil.set(inst.generalUnitId, tick + 1);
    events.push(
      Object.freeze({
        type: "scatter" as const,
        tick,
        side: inst.side,
        generalUnitId: inst.generalUnitId,
        formationId: inst.formationId,
        reason,
      }),
    );
    if (reason === "replacement_failed") {
      this.emitAdvice(
        tick,
        inst.side,
        inst.generalUnitId,
        inst.generalRefId,
        inst.formationId,
        "replacement_failed",
        [],
        events,
      );
    }
  }

  private hasPlacementCycle(
    inst: RuntimeFormation,
    generalCell: AxialCoord,
  ): boolean {
    const cellOwner = new Map<string, string>();
    for (const [unitId, member] of inst.members) {
      if (unitId === inst.generalUnitId) continue;
      const unit = this.units.get(unitId);
      if (!unit || unit.cell === null) continue;
      cellOwner.set(`${unit.cell.q},${unit.cell.r}`, unitId);
    }
    const targetByUnit = new Map<string, string>();
    for (const [unitId, member] of inst.members) {
      if (unitId === inst.generalUnitId) continue;
      const target = this.slotCellFor(inst, member.slotIndex, generalCell);
      if (target === null) continue;
      targetByUnit.set(unitId, `${target.q},${target.r}`);
    }
    for (const start of targetByUnit.keys()) {
      const visited = new Set<string>();
      let current: string | undefined = start;
      while (current !== undefined) {
        if (visited.has(current)) return true;
        visited.add(current);
        const targetKey = targetByUnit.get(current);
        if (targetKey === undefined) break;
        const occupant = cellOwner.get(targetKey);
        if (occupant === undefined || occupant === current) break;
        current = occupant;
      }
    }
    return false;
  }

  private findReplacementUnit(
    inst: RuntimeFormation,
    def: FormationDef,
    slotIndex: number,
    deadUnitId: string,
    engaged: ReadonlyMap<string, boolean>,
    generalCell: AxialCoord,
  ): RuntimeUnit | null {
    const slot = def.slots.find((entry) => entry.slotIndex === slotIndex);
    if (!slot) return null;
    const slotCell = this.slotCellFor(inst, slotIndex, generalCell);
    const candidates: RuntimeUnit[] = [];
    for (const unit of this.units.values()) {
      if (unit.id === deadUnitId) continue;
      if (unit.side !== inst.side || unit.kind !== "unit") continue;
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      const matchesSlot =
        slot.requiredUnitId !== null
          ? unit.refId === slot.requiredUnitId
          : slot.requiredTag !== null && unit.tags.includes(slot.requiredTag);
      if (!matchesSlot) continue;
      if (this.unitInFormation(unit.id)) continue;
      if (engaged.get(unit.id) === true) continue;
      if (hexDistance(unit.cell, generalCell) > this.config.formationConfig.joinRadius) {
        continue;
      }
      candidates.push(unit);
    }
    if (candidates.length === 0) return null;
    candidates.sort((left, right) => {
      const leftOnSlot =
        slotCell !== null && sameCoord(left.cell as AxialCoord, slotCell) ? 0 : 1;
      const rightOnSlot =
        slotCell !== null && sameCoord(right.cell as AxialCoord, slotCell) ? 0 : 1;
      if (leftOnSlot !== rightOnSlot) return leftOnSlot - rightOnSlot;
      if (slotCell !== null) {
        const leftDistance = hexDistance(left.cell as AxialCoord, slotCell);
        const rightDistance = hexDistance(right.cell as AxialCoord, slotCell);
        if (leftDistance !== rightDistance) return leftDistance - rightDistance;
      }
      return compareOrderKey(
        { confirmSeq: left.confirmSeq, unitId: left.id },
        { confirmSeq: right.confirmSeq, unitId: right.id },
      );
    });
    return candidates[0];
  }

  private runFormationPreAttack(
    tick: number,
    engaged: ReadonlyMap<string, boolean>,
    events: CombatFormationEvent[],
  ): void {
    for (const inst of this.sortedFormations()) {
      if (!this.formations.has(inst.generalUnitId)) continue;
      const general = this.units.get(inst.generalUnitId);
      const generalAlive =
        general !== undefined &&
        general.status === "on_field" &&
        general.cell !== null &&
        general.hp > 0;
      if (!generalAlive) {
        if (inst.phase === "placing") {
          this.cancelPlacement(inst, tick, "leader_died", events);
        } else {
          this.scatterInstance(inst, tick, "leader_died", events);
        }
        continue;
      }
      const generalCell = (general as RuntimeUnit).cell as AxialCoord;
      if (inst.phase === "placing") {
        let missingMember = false;
        for (const unitId of inst.members.keys()) {
          if (!this.units.has(unitId)) {
            missingMember = true;
            break;
          }
        }
        if (missingMember) {
          this.cancelPlacement(inst, tick, "member_died", events);
          continue;
        }
        let engagedNow = engaged.get(inst.generalUnitId) === true;
        if (!engagedNow) {
          for (const unitId of inst.members.keys()) {
            if (engaged.get(unitId) === true) {
              engagedNow = true;
              break;
            }
          }
        }
        if (engagedNow) {
          this.cancelPlacement(inst, tick, "engaged", events);
          continue;
        }
        let slotBlocked = false;
        for (const [unitId, member] of inst.members) {
          if (unitId === inst.generalUnitId) continue;
          const target = this.slotCellFor(inst, member.slotIndex, generalCell);
          if (target === null || isValidFormationSlotCell(this.map, target) !== null) {
            slotBlocked = true;
            break;
          }
          const occupant = this.occupantAt(target);
          if (occupant !== null && !inst.members.has(occupant)) {
            slotBlocked = true;
            break;
          }
        }
        if (slotBlocked) {
          this.cancelPlacement(inst, tick, "slot_blocked", events);
          continue;
        }
        let allArrived = true;
        for (const [unitId, member] of inst.members) {
          if (unitId === inst.generalUnitId) {
            member.arrived = true;
            continue;
          }
          const unit = this.units.get(unitId) as RuntimeUnit;
          const target = this.slotCellFor(inst, member.slotIndex, generalCell);
          const arrived =
            target !== null &&
            unit.cell !== null &&
            sameCoord(unit.cell, target);
          member.arrived = arrived;
          if (!arrived) allArrived = false;
        }
        if (allArrived) {
          inst.phase = "formed";
          events.push(
            Object.freeze({
              type: "formed" as const,
              tick,
              side: inst.side,
              generalUnitId: inst.generalUnitId,
              formationId: inst.formationId,
              memberUnitIds: this.memberUnitIds(inst),
            }),
          );
        } else if (this.hasPlacementCycle(inst, generalCell)) {
          this.cancelPlacement(inst, tick, "slot_blocked", events);
        } else {
          let noLegalPath = false;
          for (const [unitId, member] of inst.members) {
            if (unitId === inst.generalUnitId || member.arrived) continue;
            const unit = this.units.get(unitId) as RuntimeUnit;
            const target = this.slotCellFor(inst, member.slotIndex, generalCell);
            if (target === null || unit.cell === null) continue;
            const occupied = this.occupiedKeysExcluding(unitId);
            if (occupied.has(`${target.q},${target.r}`)) continue;
            if (this.findStepToward(unit.cell, target, occupied) === null) {
              noLegalPath = true;
              break;
            }
          }
          if (noLegalPath) {
            this.cancelPlacement(inst, tick, "slot_blocked", events);
          }
        }
        continue;
      }
      if (inst.phase === "buffer") {
        continue;
      }
      // formed
      if (inst.replacement !== null) {
        const replacementId = inst.replacement.unitId;
        const replacement = this.units.get(replacementId);
        if (
          !replacement ||
          replacement.cell === null ||
          replacement.hp <= 0 ||
          engaged.get(replacementId) === true
        ) {
          this.scatterInstance(inst, tick, "replacement_failed", events);
          continue;
        }
        const target = this.slotCellFor(inst, inst.replacement.slotIndex, generalCell);
        if (target === null || isValidFormationSlotCell(this.map, target) !== null) {
          this.scatterInstance(inst, tick, "replacement_failed", events);
          continue;
        }
        const occupant = this.occupantAt(target);
        if (occupant !== null && occupant !== replacementId && !inst.members.has(occupant)) {
          this.scatterInstance(inst, tick, "replacement_failed", events);
          continue;
        }
        if (sameCoord(replacement.cell, target)) {
          const slotIndex = inst.replacement.slotIndex;
          inst.members.set(replacementId, { slotIndex, arrived: true });
          inst.replacement = null;
          events.push(
            Object.freeze({
              type: "replacement_arrived" as const,
              tick,
              side: inst.side,
              generalUnitId: inst.generalUnitId,
              formationId: inst.formationId,
              slotIndex,
              unitId: replacementId,
            }),
          );
        } else if (occupant === null) {
          const occupied = this.occupiedKeysExcluding(replacementId);
          if (this.findStepToward(replacement.cell, target, occupied) === null) {
            this.scatterInstance(inst, tick, "replacement_failed", events);
            continue;
          }
        }
      }
    }

    const generals = [...this.units.values()]
      .filter(
        (unit) =>
          unit.kind === "general" &&
          unit.status === "on_field" &&
          unit.cell !== null &&
          unit.hp > 0,
      )
      .sort((left, right) =>
        compareOrderKey(
          { confirmSeq: left.confirmSeq, unitId: left.id },
          { confirmSeq: right.confirmSeq, unitId: right.id },
        ),
      );
    for (const general of generals) {
      if (this.formations.has(general.id)) continue;
      const blockedUntil = this.formationRetryBlockedUntil.get(general.id);
      if (blockedUntil !== undefined && tick < blockedUntil) continue;
      const def = this.config.formationConfig.formationByGeneral(general.refId);
      if (!def || !def.enabled) continue;
      const generalCell = general.cell as AxialCoord;
      if (engaged.get(general.id) === true) {
        this.emitAdvice(
          tick,
          general.side,
          general.id,
          general.refId,
          def.id,
          "engaged",
          [],
          events,
        );
        continue;
      }
      const allies: FormationCandidateUnit[] = [];
      for (const unit of this.units.values()) {
        if (unit.side !== general.side || unit.kind !== "unit") continue;
        if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
        allies.push({
          unitId: unit.id,
          refId: unit.refId,
          kind: "unit",
          cell: unit.cell,
          confirmSeq: unit.confirmSeq,
          engaged: engaged.get(unit.id) === true,
          available: !this.unitInFormation(unit.id),
          tags: unit.tags,
        });
      }
      const slotValidation = validateFormationSlots(this.map, def, generalCell, general.side);
      if (!slotValidation.ok) {
        this.emitAdvice(
          tick,
          general.side,
          general.id,
          general.refId,
          def.id,
          "slot_blocked",
          [],
          events,
        );
        continue;
      }
      const match = matchFormationAttempt(
        this.config.formationConfig,
        def,
        {
          unitId: general.id,
          side: general.side,
          cell: generalCell,
          confirmSeq: general.confirmSeq,
        },
        allies,
      );
      if (!match.ok) {
        this.emitAdvice(
          tick,
          general.side,
          general.id,
          general.refId,
          def.id,
          match.reason,
          match.missing.map((entry) => entry.unitId),
          events,
        );
        continue;
      }
      const assignedIds = new Set(match.assignments.map((entry) => entry.unitId));
      let slotOccupiedByOutsider = false;
      for (const assignment of match.assignments) {
        const cell = this.slotCellFor(
          {
            formationId: def.id,
            side: general.side,
            generalUnitId: general.id,
            generalRefId: general.refId,
            phase: "placing",
            members: new Map(),
            replacement: null,
            bufferTicksRemaining: 0,
            bufferStartedTick: null,
            stalledTicks: 0,
          },
          assignment.slotIndex,
          generalCell,
        );
        if (cell === null) {
          slotOccupiedByOutsider = true;
          break;
        }
        const occupant = this.occupantAt(cell);
        if (occupant !== null && !assignedIds.has(occupant)) {
          slotOccupiedByOutsider = true;
          break;
        }
      }
      if (slotOccupiedByOutsider) {
        this.emitAdvice(
          tick,
          general.side,
          general.id,
          general.refId,
          def.id,
          "slot_blocked",
          [],
          events,
        );
        continue;
      }
      const members = new Map<string, RuntimeFormationMember>();
      for (const assignment of match.assignments) {
        members.set(assignment.unitId, {
          slotIndex: assignment.slotIndex,
          arrived: assignment.unitId === general.id,
        });
      }
      const inst: RuntimeFormation = {
        formationId: def.id,
        side: general.side,
        generalUnitId: general.id,
        generalRefId: general.refId,
        phase: "placing",
        members,
        replacement: null,
        bufferTicksRemaining: 0,
        bufferStartedTick: null,
        stalledTicks: 0,
      };
      this.formations.set(general.id, inst);
      events.push(
        Object.freeze({
          type: "placing_started" as const,
          tick,
          side: inst.side,
          generalUnitId: inst.generalUnitId,
          formationId: inst.formationId,
          memberUnitIds: this.memberUnitIds(inst),
        }),
      );
      let allArrived = true;
      for (const [unitId, member] of inst.members) {
        if (unitId === general.id) {
          member.arrived = true;
          continue;
        }
        const unit = this.units.get(unitId) as RuntimeUnit;
        const target = this.slotCellFor(inst, member.slotIndex, generalCell);
        const arrived =
          target !== null && unit.cell !== null && sameCoord(unit.cell, target);
        member.arrived = arrived;
        if (!arrived) allArrived = false;
      }
      if (allArrived) {
        inst.phase = "formed";
        events.push(
          Object.freeze({
            type: "formed" as const,
            tick,
            side: inst.side,
            generalUnitId: inst.generalUnitId,
            formationId: inst.formationId,
            memberUnitIds: this.memberUnitIds(inst),
          }),
        );
      } else if (this.hasPlacementCycle(inst, generalCell)) {
        this.cancelPlacement(inst, tick, "slot_blocked", events);
      }
    }
  }

  private runFormationPostDamage(
    tick: number,
    engagedAtSnapshot: ReadonlyMap<string, boolean>,
    events: CombatFormationEvent[],
  ): void {
    for (const inst of this.sortedFormations()) {
      if (!this.formations.has(inst.generalUnitId)) continue;
      const general = this.units.get(inst.generalUnitId);
      const generalAlive =
        general !== undefined &&
        general.status === "on_field" &&
        general.hp > 0;
      if (inst.phase === "placing") {
        if (!generalAlive) {
          this.cancelPlacement(inst, tick, "leader_died", events);
          continue;
        }
        let memberDied = false;
        for (const unitId of inst.members.keys()) {
          if (!this.units.has(unitId)) {
            memberDied = true;
            break;
          }
        }
        if (memberDied) {
          this.cancelPlacement(inst, tick, "member_died", events);
        }
        continue;
      }
      if (!generalAlive) {
        this.scatterInstance(inst, tick, "leader_died", events);
        continue;
      }
      if (inst.phase === "buffer") {
        for (const unitId of [...inst.members.keys()]) {
          if (unitId === inst.generalUnitId) continue;
          if (!this.units.has(unitId)) inst.members.delete(unitId);
        }
        if (inst.bufferStartedTick !== null && inst.bufferStartedTick < tick) {
          inst.bufferTicksRemaining -= 1;
          if (inst.bufferTicksRemaining <= 0) {
            this.scatterInstance(inst, tick, "buffer_expired", events);
          }
        }
        continue;
      }
      // formed
      const engagedNow = (() => {
        for (const unitId of inst.members.keys()) {
          if (engagedAtSnapshot.get(unitId) === true) return true;
        }
        return engagedAtSnapshot.get(inst.generalUnitId) === true;
      })();
      if (inst.replacement !== null) {
        const replacementAlive = this.units.has(inst.replacement.unitId);
        let memberDied = false;
        for (const unitId of inst.members.keys()) {
          if (!this.units.has(unitId)) {
            memberDied = true;
            break;
          }
        }
        if (!replacementAlive || memberDied) {
          this.scatterInstance(inst, tick, "replacement_failed", events);
        }
        continue;
      }
      const deadMembers: { unitId: string; slotIndex: number }[] = [];
      for (const [unitId, member] of inst.members) {
        if (unitId === inst.generalUnitId) continue;
        if (!this.units.has(unitId)) {
          deadMembers.push({ unitId, slotIndex: member.slotIndex });
        }
      }
      if (deadMembers.length === 0) continue;
      const def = this.formationDef(inst);
      for (const dead of deadMembers) inst.members.delete(dead.unitId);
      if (def.sizeClass === "small") {
        if (engagedNow) {
          const ticks = this.config.formationConfig.scatterBuffer.ticks;
          inst.phase = "buffer";
          inst.bufferTicksRemaining = ticks;
          inst.bufferStartedTick = tick;
          events.push(
            Object.freeze({
              type: "buffer_started" as const,
              tick,
              side: inst.side,
              generalUnitId: inst.generalUnitId,
              formationId: inst.formationId,
              ticks,
            }),
          );
        } else if (deadMembers.length === 1) {
          const generalCell = (general as RuntimeUnit).cell as AxialCoord;
          const dead = deadMembers[0];
          const replacement = this.findReplacementUnit(
            inst,
            def,
            dead.slotIndex,
            dead.unitId,
            engagedAtSnapshot,
            generalCell,
          );
          if (replacement === null) {
            this.scatterInstance(inst, tick, "replacement_failed", events);
          } else {
            const slotCell = this.slotCellFor(inst, dead.slotIndex, generalCell);
            events.push(
              Object.freeze({
                type: "replacement_started" as const,
                tick,
                side: inst.side,
                generalUnitId: inst.generalUnitId,
                formationId: inst.formationId,
                slotIndex: dead.slotIndex,
                unitId: replacement.id,
              }),
            );
            if (
              slotCell !== null &&
              replacement.cell !== null &&
              sameCoord(replacement.cell, slotCell)
            ) {
              inst.members.set(replacement.id, {
                slotIndex: dead.slotIndex,
                arrived: true,
              });
              events.push(
                Object.freeze({
                  type: "replacement_arrived" as const,
                  tick,
                  side: inst.side,
                  generalUnitId: inst.generalUnitId,
                  formationId: inst.formationId,
                  slotIndex: dead.slotIndex,
                  unitId: replacement.id,
                }),
              );
            } else {
              inst.replacement = {
                unitId: replacement.id,
                slotIndex: dead.slotIndex,
              };
            }
          }
        } else {
          this.scatterInstance(inst, tick, "replacement_failed", events);
        }
      } else if (inst.members.size < def.maintainThreshold) {
        this.scatterInstance(inst, tick, "below_threshold", events);
      }
    }
  }

  private syncFormationBonuses(): void {
    for (const unit of this.units.values()) {
      unit.formationHpPctFixed = 0;
      unit.formationAttackPctFixed = 0;
      unit.formationId = null;
      unit.formationSlotIndex = null;
    }
    for (const inst of this.formations.values()) {
      const def = this.formationDef(inst);
      const scalePct =
        inst.phase === "formed"
          ? 100
          : inst.phase === "buffer"
            ? this.config.formationConfig.scatterBuffer.halfPct
            : 0;
      const auraBonus = Math.floor((def.formingBonusValue * scalePct) / 100);
      for (const [unitId, member] of inst.members) {
        const unit = this.units.get(unitId);
        if (!unit) continue;
        const slot = def.slots.find((entry) => entry.slotIndex === member.slotIndex);
        if (!slot) continue;
        const effectiveBonus = Math.floor((slot.bonusValue * scalePct) / 100);
        if (slot.bonusType === "hp") {
          unit.formationHpPctFixed += effectiveBonus;
        } else {
          unit.formationAttackPctFixed += effectiveBonus;
        }
        if (auraBonus > 0) {
          if (def.formingBonusType === "hp") {
            unit.formationHpPctFixed += auraBonus;
          } else {
            unit.formationAttackPctFixed += auraBonus;
          }
        }
        unit.formationId = inst.formationId;
        unit.formationSlotIndex = member.slotIndex;
      }
      if (inst.replacement !== null) {
        const replacement = this.units.get(inst.replacement.unitId);
        if (replacement) {
          replacement.formationId = inst.formationId;
          replacement.formationSlotIndex = inst.replacement.slotIndex;
        }
      }
    }
  }

  private applyStragglerState(
    tick: number,
    engaged: ReadonlyMap<string, boolean>,
    events: CombatFormationEvent[],
  ): void {
    const candidates = [];
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      candidates.push({
        unitId: unit.id,
        refId: unit.refId,
        side: unit.side,
        cell: unit.cell,
        eligible: !this.unitInFormation(unit.id),
      });
    }
    const lineIds = new Set(
      computeScatterLineUnitIds(this.config.formationConfig, candidates),
    );
    for (const unit of this.units.values()) {
      const next = lineIds.has(unit.id);
      if (unit.scatterLineActive !== next) {
        unit.scatterLineActive = next;
        events.push(
          Object.freeze({
            type: next
              ? ("scatter_line_enter" as const)
              : ("scatter_line_exit" as const),
            tick,
            side: unit.side,
            unitId: unit.id,
          }),
        );
      }
    }
    for (const unit of this.units.values()) {
      if (unit.kind !== "general") {
        unit.soloActive = false;
        unit.soloIntervalStacks = 0;
        unit.engagedAllyStacks = 0;
        continue;
      }
      const active =
        unit.status === "on_field" &&
        unit.cell !== null &&
        unit.hp > 0 &&
        !this.unitInFormation(unit.id);
      unit.soloActive = active;
      let stacks = 0;
      const skillAlways =
        unit.skill?.effectType === "engaged_ally_interval_reduce_pct";
      const legacySolo =
        unit.skill === null &&
        active &&
        unit.refId === "gen_zhugeliang";
      if (
        (skillAlways || legacySolo) &&
        unit.status === "on_field" &&
        unit.cell !== null &&
        unit.hp > 0
      ) {
        let count = 0;
        for (const ally of this.units.values()) {
          if (ally.id === unit.id) continue;
          if (ally.side !== unit.side || ally.status !== "on_field") continue;
          if (ally.cell === null || ally.hp <= 0) continue;
          if (engaged.get(ally.id) !== true) continue;
          if (hexDistance(unit.cell, ally.cell) > unit.rangeValue) continue;
          count += 1;
        }
        const maxStacks = skillAlways
          ? unit.skill!.effectParam
          : ZHUGELIANG_MAX_STACKS;
        stacks = Math.min(count, maxStacks);
      }
      unit.soloIntervalStacks = stacks;
      unit.engagedAllyStacks = stacks;
    }
  }

  private attackerView(unit: RuntimeUnit): {
    side: CombatSide;
    cell: AxialCoord;
    rangeValue: number;
  } {
    return {
      side: unit.side,
      cell: unit.cell as AxialCoord,
      rangeValue: unit.rangeValue,
    };
  }

  private targetCandidates(): TargetCandidate[] {
    const candidates: TargetCandidate[] = [];
    for (const unit of this.units.values()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      candidates.push({
        id: unit.id,
        side: unit.side,
        kind: unit.kind,
        confirmSeq: unit.confirmSeq,
        cell: unit.cell,
        hp: unit.hp,
      });
    }
    for (const farmer of this.farmers) {
      candidates.push({
        id: farmer.id,
        side: farmer.side,
        kind: "farmer" as TargetKind,
        confirmSeq: 0,
        cell: null,
        hp: 1,
      });
    }
    return candidates;
  }

  private isAdjacentToWall(unit: RuntimeUnit, wallSide: CombatSide): boolean {
    const cell = unit.cell;
    if (cell === null) return false;
    const range = this.wallAttackRangeFor(unit);
    for (const wallCell of this.wallCells[wallSide]) {
      if (hexDistance(cell, wallCell) <= range) return true;
    }
    return false;
  }

  private effectiveTags(unit: RuntimeUnit): readonly string[] {
    if (unit.tags.length > 0) return unit.tags;
    if (unit.kind === "general") return [unit.rangeType];
    return unit.tags;
  }

  private traitPercentFixed(value: number): number {
    return value * 10;
  }

  private unitAttackBonusFixed(
    attacker: RuntimeUnit,
    target: RuntimeUnit,
    distance: number,
  ): number {
    let bonus = 0;
    const targetTags = this.effectiveTags(target);
    const trait = attacker.trait;
    if (trait) {
      switch (trait.kind) {
        case "bonus_vs_tag_pct":
          if (trait.tag !== null && targetTags.includes(trait.tag)) {
            bonus += this.traitPercentFixed(trait.paramA);
          }
          break;
        case "bonus_at_min_range_pct":
          if (distance >= trait.paramA) {
            bonus += this.traitPercentFixed(trait.paramB);
          }
          break;
        case "consecutive_hit_pct":
          if (attacker.consecutiveTargetId === target.id) {
            const layers = Math.min(attacker.consecutiveHits, trait.paramB);
            bonus += layers * this.traitPercentFixed(trait.paramA);
          }
          break;
        case "shock_charge":
          if (attacker.chargeReady && trait.tag !== null && targetTags.includes(trait.tag)) {
            bonus += this.traitPercentFixed(trait.paramB);
          }
          break;
        case "backline_charge":
          if (attacker.chargeReady && trait.tag !== null && targetTags.includes(trait.tag)) {
            bonus += this.traitPercentFixed(trait.paramB);
          }
          break;
        default:
          break;
      }
    }
    const sources: Array<{ effectType: string; effectValue: number; effectTag: string | null; effectParam: number }> = [
      ...attacker.equipment,
    ];
    if (attacker.skill) sources.push(attacker.skill);
    for (const source of sources) {
      switch (source.effectType) {
        case "execute_bonus_pct":
          if (target.hp * 100 <= target.maxHp * source.effectParam) {
            bonus += source.effectValue;
          }
          break;
        case "bonus_vs_tag_pct":
          if (source.effectTag !== null && targetTags.includes(source.effectTag)) {
            bonus += source.effectValue;
          }
          break;
        case "first_hit_bonus_pct":
          if (!attacker.firstAttackUsed) bonus += source.effectValue;
          break;
        case "move_charge_bonus_pct":
          if (attacker.moveSinceAttack >= source.effectParam) {
            bonus += source.effectValue;
          }
          break;
        case "bonus_at_min_range_pct":
          if (distance >= source.effectParam) bonus += source.effectValue;
          break;
        default:
          break;
      }
    }
    bonus += attacker.killNextAttackBonusFixed;
    return bonus;
  }

  private unitDamageReductionFixed(
    attacker: RuntimeUnit,
    target: RuntimeUnit,
  ): number {
    let reduce = 0;
    const attackerTags = this.effectiveTags(attacker);
    const trait = target.trait;
    if (trait) {
      if (
        trait.kind === "ranged_damage_reduce_pct" &&
        (attacker.rangeType === "ranged" || attackerTags.includes("ranged"))
      ) {
        reduce += this.traitPercentFixed(trait.paramA);
      }
      if (
        trait.kind === "melee_damage_reduce_pct" &&
        (attacker.rangeType === "melee" || attackerTags.includes("melee"))
      ) {
        reduce += this.traitPercentFixed(trait.paramA);
      }
    }
    const sources: Array<{ effectType: string; effectValue: number; effectTag: string | null; effectParam: number }> = [
      ...target.equipment,
    ];
    if (target.skill) sources.push(target.skill);
    for (const source of sources) {
      if (source.effectType === "reduce_from_tag_pct") {
        if (source.effectTag !== null && attackerTags.includes(source.effectTag)) {
          reduce += source.effectValue;
        }
      } else if (source.effectType === "first_hit_reduce_pct") {
        if (!target.firstHitReduceUsed) reduce += source.effectValue;
      }
    }
    return reduce;
  }

  private unitDamageCapFixed(target: RuntimeUnit): number | null {
    let cap: number | null = null;
    const trait = target.trait;
    if (trait?.kind === "damage_cap_max_hp_pct") {
      cap = this.traitPercentFixed(trait.paramA);
    }
    const sources: Array<{ effectType: string; effectValue: number }> = [
      ...target.equipment,
    ];
    if (target.skill) sources.push(target.skill);
    for (const source of sources) {
      if (source.effectType === "damage_cap_max_hp_pct") {
        cap = cap === null ? source.effectValue : Math.min(cap, source.effectValue);
      }
    }
    return cap;
  }

  private computeUnitAttackDamage(
    attacker: RuntimeUnit,
    target: RuntimeUnit,
    distance: number,
  ): number {
    let ignoreFixed = 0;
    if (attacker.trait?.kind === "defense_ignore_pct") {
      ignoreFixed += this.traitPercentFixed(attacker.trait.paramA);
    }
    const effectiveDefense = Math.max(
      0,
      Math.floor((target.defense * (1000 - Math.min(ignoreFixed, 1000))) / 1000),
    );
    const base = computeUnitDamage(attacker.attack, effectiveDefense);
    const bonus = this.unitAttackBonusFixed(attacker, target, distance);
    let damage = Math.max(1, Math.floor((base * (1000 + bonus)) / 1000));
    const reduce = this.unitDamageReductionFixed(attacker, target);
    const capReduce = this.config.modifierCaps.totalReduceCapFixed;
    const appliedReduce = Math.min(reduce, capReduce);
    damage = Math.max(
      1,
      Math.floor((damage * (1000 - appliedReduce)) / 1000),
    );
    const cap = this.unitDamageCapFixed(target);
    if (cap !== null) {
      const maxDamage = Math.max(1, Math.floor((target.maxHp * cap) / 1000));
      damage = Math.min(damage, maxDamage);
    }
    return Math.max(1, damage);
  }

  private computeWallAttackDamage(unit: RuntimeUnit): number {
    const base = computeWallBaseDamage(unit.attack, this.config.wallDamageCoefFixed);
    const scaled = Math.max(
      1,
      Math.floor((base * unit.wallDamagePct) / 100),
    );
    let bonus = 0;
    const sources: Array<{ effectType: string; effectValue: number }> = [
      ...unit.equipment,
    ];
    if (unit.skill) sources.push(unit.skill);
    for (const source of sources) {
      if (source.effectType === "wall_bonus_pct") bonus += source.effectValue;
    }
    bonus += computeWallDamageBonusPct(
      this.techStates[unit.side],
      this.effectiveTags(unit),
    );
    return Math.max(1, Math.floor((scaled * (1000 + bonus)) / 1000));
  }

  private buildAttackSnapshot(
    tick: number,
    yielded: ReadonlySet<string>,
  ): CombatAttackEvent[] {
    const attacks: CombatAttackEvent[] = [];
    const candidates = this.targetCandidates();
    for (const unit of this.sortedUnitsByOrderKey()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      if (yielded.has(unit.id)) continue;
      if (unit.nextAttackTick === null || tick < unit.nextAttackTick) continue;
      const target = this.selectTargetWithLock(unit, candidates);
      if (target !== null) {
        if (!isTargetableCandidate(target)) continue;
        const targetUnit = this.units.get(target.id);
        if (!targetUnit || targetUnit.hp <= 0) continue;
        const distance = hexDistance(unit.cell, targetUnit.cell as AxialCoord);
        const damage = this.computeUnitAttackDamage(unit, targetUnit, distance);
        attacks.push(
          Object.freeze({
            attackerId: unit.id,
            attackerSide: unit.side,
            targetType: "unit" as const,
            targetId: targetUnit.id,
            targetSide: targetUnit.side,
            damage,
          }),
        );
        unit.firstAttackUsed = true;
        if (unit.consecutiveTargetId === targetUnit.id) {
          unit.consecutiveHits += 1;
        } else {
          unit.consecutiveTargetId = targetUnit.id;
          unit.consecutiveHits = 1;
        }
        unit.moveSinceAttack = 0;
        unit.chargeReady = false;
        unit.killNextAttackBonusFixed = 0;
        targetUnit.firstHitReduceUsed = true;
        unit.lastAttackTick = tick;
        unit.nextAttackTick = tick + unit.intervalTicks;
        continue;
      }
      const enemyWall = oppositeSide(unit.side);
      if (this.isAdjacentToWall(unit, enemyWall)) {
        attacks.push(
          Object.freeze({
            attackerId: unit.id,
            attackerSide: unit.side,
            targetType: "wall" as const,
            targetId: null,
            targetSide: enemyWall,
            damage: this.computeWallAttackDamage(unit),
          }),
        );
        unit.firstAttackUsed = true;
        unit.consecutiveTargetId = null;
        unit.consecutiveHits = 0;
        unit.moveSinceAttack = 0;
        unit.chargeReady = false;
        unit.killNextAttackBonusFixed = 0;
        unit.lastAttackTick = tick;
        unit.nextAttackTick = tick + unit.intervalTicks;
      }
    }
    return attacks;
  }

  private applyAttackBatch(
    attacks: readonly CombatAttackEvent[],
    tick: number,
    events: CombatFormationEvent[],
  ): {
    attacks: readonly CombatAttackEvent[];
    unitHits: readonly CombatUnitHit[];
    wallHits: readonly CombatWallHit[];
    deaths: readonly string[];
  } {
    const attackerInfo = new Map<
      string,
      { cell: AxialCoord; refId: string; soloActive: boolean }
    >();
    for (const unit of this.units.values()) {
      if (unit.cell === null) continue;
      attackerInfo.set(unit.id, {
        cell: freezeAxial(unit.cell),
        refId: unit.refId,
        soloActive: unit.soloActive,
      });
    }
    const unitDamage = new Map<string, number>();
    const wallBase: Record<CombatSide, number> = { ally: 0, enemy: 0 };
    for (const attack of attacks) {
      if (attack.targetType === "unit" && attack.targetId !== null) {
        unitDamage.set(
          attack.targetId,
          (unitDamage.get(attack.targetId) ?? 0) + attack.damage,
        );
      } else if (attack.targetType === "wall" && attack.targetSide !== null) {
        wallBase[attack.targetSide] += attack.damage;
      }
    }

    const unitHits: CombatUnitHit[] = [];
    const deadIds: string[] = [];
    const killCredit = new Map<string, string>();
    const hitTargets = [...unitDamage.keys()]
      .map((id) => this.units.get(id))
      .filter((unit): unit is RuntimeUnit => unit !== undefined)
      .sort((left, right) =>
        compareOrderKey(
          { confirmSeq: left.confirmSeq, unitId: left.id },
          { confirmSeq: right.confirmSeq, unitId: right.id },
        ),
      );
    for (const target of hitTargets) {
      let damage = unitDamage.get(target.id) as number;
      const hpBefore = target.hp;
      let hpAfter = Math.max(0, hpBefore - damage);
      let killed = hpAfter === 0;
      if (killed) {
        let lastStandHp = 0;
        const sources: Array<{ effectType: string; effectParam: number }> = [
          ...target.equipment,
        ];
        if (target.skill) sources.push(target.skill);
        for (const source of sources) {
          if (source.effectType === "last_stand_once") {
            lastStandHp = Math.max(lastStandHp, source.effectParam);
          }
        }
        if (lastStandHp > 0 && !target.lastStandUsed) {
          target.lastStandUsed = true;
          hpAfter = Math.min(target.maxHp, Math.max(1, lastStandHp));
          killed = false;
        }
      }
      target.hp = hpAfter;
      if (killed) {
        deadIds.push(target.id);
        let cumulative = 0;
        for (const attack of attacks) {
          if (attack.targetType !== "unit" || attack.targetId !== target.id) continue;
          cumulative += attack.damage;
          if (cumulative >= hpBefore) {
            killCredit.set(target.id, attack.attackerId);
            break;
          }
        }
      }
      unitHits.push(
        Object.freeze({
          unitId: target.id,
          side: target.side,
          damage,
          hpBefore,
          hpAfter,
          killed,
        }),
      );
    }

    const wallHits: CombatWallHit[] = [];
    for (const side of SIDES) {
      const baseDamage = wallBase[side];
      if (baseDamage <= 0) continue;
      const techBefore = this.techStates[side];
      const shieldBefore = techBefore.wallShieldRemaining;
      const wallHpBefore = this.walls[side].wallHp;
      const applied = applyTechWallDamage(techBefore, baseDamage);
      this.techStates[side] = applied.state;
      const wallHpAfter = Math.max(0, wallHpBefore - applied.overflowDamage);
      this.walls[side].wallHp = wallHpAfter;
      wallHits.push(
        Object.freeze({
          side,
          baseDamage,
          reducedDamage: applied.reducedDamage,
          absorbedByShield: applied.absorbedByShield,
          overflowDamage: applied.overflowDamage,
          shieldBefore,
          shieldAfter: applied.shieldRemaining,
          wallHpBefore,
          wallHpAfter,
        }),
      );
    }

    const deadSorted = deadIds.slice().sort((left, right) => {
      const leftUnit = this.units.get(left) as RuntimeUnit;
      const rightUnit = this.units.get(right) as RuntimeUnit;
      return compareOrderKey(
        { confirmSeq: leftUnit.confirmSeq, unitId: left },
        { confirmSeq: rightUnit.confirmSeq, unitId: right },
      );
    });
    if (deadSorted.length > 0) {
      for (const id of deadSorted) {
        this.units.delete(id);
      }
      this.movement.removeUnits(deadSorted);
    }

    // BM-20 knockback: Zhangfei skill (always active) or legacy straggler fallback.
    const formationConfig = this.config.formationConfig;
    for (const attack of attacks) {
      if (attack.targetType !== "unit" || attack.targetId === null) continue;
      const attacker = this.units.get(attack.attackerId);
      if (!attacker) continue;
      let chancePct = 0;
      let knockbackHex = 1;
      if (attacker.skill?.effectType === "knockback_chance_pct") {
        chancePct = Math.floor(attacker.skill.effectValue / 10);
        knockbackHex = attacker.skill.effectParam;
      } else if (
        attacker.skill === null &&
        attacker.refId === "gen_zhangfei" &&
        attacker.soloActive
      ) {
        chancePct = formationConfig.generalSolo.zhangfeiKnockbackChancePct;
        knockbackHex = formationConfig.generalSolo.zhangfeiKnockbackHex;
      }
      if (chancePct <= 0) continue;
      const info = attackerInfo.get(attack.attackerId);
      if (!info) continue;
      const target = this.units.get(attack.targetId);
      if (!target || target.cell === null || target.hp <= 0) continue;
      if (this.isInFormedFormation(target.id)) continue;
      const roll = this.effectStream.nextUint32() % 100;
      if (roll >= chancePct) continue;
      const occupied = new Set<string>();
      for (const other of this.units.values()) {
        if (other.id === target.id) continue;
        if (other.status !== "on_field" || other.cell === null || other.hp <= 0) continue;
        occupied.add(`${other.cell.q},${other.cell.r}`);
      }
      let current = target.cell;
      let moved = false;
      for (let step = 0; step < Math.max(1, knockbackHex); step += 1) {
        const destination = resolveKnockbackTarget(
          this.map,
          info.cell,
          current,
          occupied,
        );
        if (destination === null) break;
        current = destination;
        moved = true;
      }
      if (!moved) continue;
      const from = freezeAxial(target.cell);
      target.cell = current;
      target.hexProgress = 0;
      this.movement.removeUnits([target.id]);
      this.movement.addUnits([
        {
          id: target.id,
          side: target.side,
          confirmSeq: target.confirmSeq,
          cell: current,
          hexProgress: 0,
          moveSpeedPxPerS: target.moveSpeed,
        },
      ]);
      events.push(
        Object.freeze({
          type: "solo_knockback" as const,
          tick,
          side: target.side,
          unitId: attack.attackerId,
          targetId: target.id,
          from,
          to: freezeAxial(current),
        }),
      );
    }

    // BM-19 kill heal and BM-09 kill-next-attack.
    for (const [killedId, attackerId] of killCredit) {
      const attacker = this.units.get(attackerId);
      if (!attacker || attacker.hp <= 0) continue;
      const sources: Array<{ effectType: string; effectValue: number }> = [
        ...attacker.equipment,
      ];
      if (attacker.skill) sources.push(attacker.skill);
      let healPctFixed = 0;
      let nextAttackFixed = 0;
      for (const source of sources) {
        if (source.effectType === "on_kill_heal_pct") {
          healPctFixed += source.effectValue;
        }
        if (source.effectType === "on_kill_next_attack_pct") {
          nextAttackFixed += source.effectValue;
        }
      }
      if (
        attacker.skill === null &&
        attacker.refId === "gen_guanyu" &&
        attacker.soloActive
      ) {
        healPctFixed += formationConfig.generalSolo.guanyuHealPctFixed;
      }
      if (healPctFixed > 0) {
        const amount = Math.max(
          1,
          Math.floor((attacker.maxHp * healPctFixed) / 1000),
        );
        const hpBefore = attacker.hp;
        const hpAfter = Math.min(attacker.maxHp, hpBefore + amount);
        if (hpAfter > hpBefore) {
          attacker.hp = hpAfter;
          events.push(
            Object.freeze({
              type: "solo_heal" as const,
              tick,
              side: attacker.side,
              unitId: attacker.id,
              targetId: killedId,
              amount: hpAfter - hpBefore,
              hpBefore,
              hpAfter,
            }),
          );
        }
      }
      if (nextAttackFixed > 0) {
        if (this.config.modifierCaps.killNextAttackStacks) {
          attacker.killNextAttackBonusFixed += nextAttackFixed;
        } else {
          attacker.killNextAttackBonusFixed = Math.max(
            attacker.killNextAttackBonusFixed,
            nextAttackFixed,
          );
        }
      }
    }

    return {
      attacks,
      unitHits,
      wallHits,
      deaths: Object.freeze(deadSorted),
    };
  }

  private checkOutcome(tick: number): void {
    const allyWall = this.walls.ally.wallHp;
    const enemyWall = this.walls.enemy.wallHp;
    const allyZero = allyWall <= 0;
    const enemyZero = enemyWall <= 0;
    if (allyZero && enemyZero) {
      this.finish("draw", null, "double_wall");
      return;
    }
    if (enemyZero) {
      this.finish("ally_win", "ally", "wall_broken");
      return;
    }
    if (allyZero) {
      this.finish("enemy_win", "enemy", "wall_broken");
      return;
    }
    if (tick < this.maxTicks) return;
    if (!this.finalRound) {
      this.finish("ongoing", null, "tick_limit");
      return;
    }
    const outcome = compareWallRatio(
      allyWall,
      this.walls.ally.wallHpMax,
      enemyWall,
      this.walls.enemy.wallHpMax,
    );
    if (outcome === "draw") {
      this.finish("draw", null, "ratio_draw");
      return;
    }
    this.finish(outcome, outcome === "ally_win" ? "ally" : "enemy", "final_ratio");
  }

  private finish(
    result: CombatResult,
    winner: CombatSide | null,
    reason: CombatReason,
  ): void {
    this.finished = true;
    this.outcome = { result, winner, reason };
  }

  private sortedUnitsByOrderKey(): RuntimeUnit[] {
    return [...this.units.values()].sort((left, right) =>
      compareOrderKey(
        { confirmSeq: left.confirmSeq, unitId: left.id },
        { confirmSeq: right.confirmSeq, unitId: right.id },
      ),
    );
  }

  getState(): CombatState {
    const units = this.sortedUnitsByOrderKey().map((unit) =>
      Object.freeze({
        id: unit.id,
        side: unit.side,
        kind: unit.kind,
        refId: unit.refId,
        confirmSeq: unit.confirmSeq,
        status: unit.status,
        cell: unit.cell === null ? null : freezeAxial(unit.cell),
        nextCell: unit.nextCell === null ? null : freezeAxial(unit.nextCell),
        hexProgress: unit.hexProgress,
        progressPerTick: (() => {
          try {
            return milliHexPerTick(unit.moveSpeed, this.config.movementConfig);
          } catch {
            return 0;
          }
        })(),
        hp: unit.hp,
        maxHp: unit.maxHp,
        attack: unit.attack,
        defense: unit.defense,
        rangeType: unit.rangeType,
        rangeValue: unit.rangeValue,
        attackIntervalMs: unit.attackIntervalMs,
        intervalTicks: unit.intervalTicks,
        moveSpeed: unit.moveSpeed,
        formationId: unit.formationId,
        formationSlotIndex: unit.formationSlotIndex,
        scatterLine: unit.scatterLineActive,
        soloActive: unit.soloActive,
        soloIntervalStacks: unit.soloIntervalStacks,
        star: unit.star,
        equipmentIds: Object.freeze(unit.equipment.map((item) => item.id)),
        traitId: unit.trait?.id ?? null,
        skillId: unit.skill?.skillId ?? null,
        firstAttackUsed: unit.firstAttackUsed,
        firstHitReduceUsed: unit.firstHitReduceUsed,
        lastStandUsed: unit.lastStandUsed,
        consecutiveHits: unit.consecutiveHits,
        consecutiveTargetId: unit.consecutiveTargetId,
        moveSinceAttack: unit.moveSinceAttack,
        chargeReady: unit.chargeReady,
        killNextAttackBonusFixed: unit.killNextAttackBonusFixed,
        engagedAllyStacks: unit.engagedAllyStacks,
      }),
    );
    const farmers = this.farmers
      .slice()
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .map((farmer) => Object.freeze({ ...farmer }));
    const formations = this.sortedFormations().map((inst) => {
      const def = this.formationDef(inst);
      const scalePct =
        inst.phase === "formed"
          ? 100
          : inst.phase === "buffer"
            ? this.config.formationConfig.scatterBuffer.halfPct
            : 0;
      const members = [...inst.members.entries()]
        .sort(
          (left, right) =>
            left[1].slotIndex - right[1].slotIndex ||
            (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0),
        )
        .map(([unitId, member]) => {
          const slot = def.slots.find((entry) => entry.slotIndex === member.slotIndex);
          return Object.freeze({
            unitId,
            slotIndex: member.slotIndex,
            line: slot?.line ?? "front",
            bonusType: slot?.bonusType ?? "hp",
            bonusValue:
              slot === undefined
                ? 0
                : Math.floor((slot.bonusValue * scalePct) / 100),
            arrived: member.arrived,
          });
        });
      return Object.freeze({
        formationId: inst.formationId,
        side: inst.side,
        generalUnitId: inst.generalUnitId,
        generalRefId: inst.generalRefId,
        phase: inst.phase,
        sizeClass: def.sizeClass,
        bufferTicksRemaining: inst.bufferTicksRemaining,
        replacementUnitId: inst.replacement?.unitId ?? null,
        replacementSlotIndex: inst.replacement?.slotIndex ?? null,
        members: Object.freeze(members),
      });
    });
    const scatterLineUnitIds = units
      .filter((unit) => unit.scatterLine)
      .map((unit) => unit.id)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const wallState = (side: CombatSide): CombatWallState =>
      Object.freeze({
        side,
        wallHp: this.walls[side].wallHp,
        wallHpMax: this.walls[side].wallHpMax,
        shieldQuota: this.techStates[side].wallShieldQuota,
        shieldRemaining: this.techStates[side].wallShieldRemaining,
      });
    return Object.freeze({
      tick: this.roundTick,
      round: this.round,
      finished: this.finished,
      result: this.outcome?.result ?? null,
      winner: this.outcome?.winner ?? null,
      reason: this.outcome?.reason ?? null,
      units: Object.freeze(units),
      farmers: Object.freeze(farmers),
      formations: Object.freeze(formations),
      scatterLineUnitIds: Object.freeze(scatterLineUnitIds),
      walls: Object.freeze({
        ally: wallState("ally"),
        enemy: wallState("enemy"),
      }),
    });
  }
}

export function combatDigest(state: CombatState): string {
  return canonicalDigest(state);
}

export function simulateBattle(
  config: CombatConfig,
  options: CombatEngineOptions & CombatRoundOptions,
): CombatRoundResult {
  const engine = new CombatEngine(config, options);
  return engine.runRound({
    round: options.round,
    maxTicks: options.maxTicks,
    finalRound: options.finalRound,
  });
}

export * from "./config.ts";
export * from "./formulas.ts";

