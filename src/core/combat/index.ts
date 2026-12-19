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
  type MovementTickPlan,
  type ReservationRecord,
  type WaitRecord,
} from "../movement/index.ts";
import { generalSpawnCells } from "../barracks/index.ts";
import { canonicalDigest } from "../replay/index.ts";
import {
  applyTechWallDamage,
  createTechState,
  getUnitTechModifiers,
  type SideTechState,
} from "../tech/index.ts";
import {
  CombatError,
  type CombatConfig,
  type CombatSide,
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
  readonly hexProgress: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly rangeType: "melee" | "ranged";
  readonly rangeValue: number;
  readonly attackIntervalMs: number;
  readonly intervalTicks: number;
  readonly moveSpeed: number;
}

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
  hexProgress: number;
  baseDef: CombatUnitDef;
  attackPctFixed: number;
  hpPctFixed: number;
  defenseFlat: number;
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

  private round: number;
  private roundTick: number;
  private maxTicks: number;
  private finalRound: boolean;
  private finished: boolean;
  private outcome: { result: CombatResult; winner: CombatSide | null; reason: CombatReason } | null;
  private history: CombatTickResult[];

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
    const techMods = getUnitTechModifiers(techState, input.refId);
    const maxHp = computeMaxHp(def, hpPctFixed + techMods.hpPctFixed);
    const attack = computeAttack(def, attackPctFixed + techMods.attackPctFixed);
    const defense = Math.max(0, def.defense + defenseFlat);
    const interval = computeInterval(def, attackIntervalPct, this.config.tickMs);
    const defaultStatus: CombatUnitStatus =
      input.status ??
      (input.cell !== undefined && input.cell !== null
        ? "on_field"
        : input.kind === "general"
          ? "awaiting_spawn"
          : "pending_entry");
    let status = defaultStatus;
    if (input.kind === "general" && status === "pending_entry") {
      throw new CombatError(
        `general ${input.id} cannot use pending_entry; use awaiting_spawn`,
      );
    }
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

    this.units.set(input.id, {
      id: input.id,
      side: input.side,
      kind: input.kind,
      refId: input.refId,
      confirmSeq: input.confirmSeq,
      status,
      cell,
      hexProgress,
      baseDef: def,
      attackPctFixed,
      hpPctFixed,
      defenseFlat,
      attackIntervalMs: interval.attackIntervalMs,
      intervalTicks: interval.intervalTicks,
      nextAttackTick: null,
      hp,
      maxHp,
      attack,
      defense,
      rangeType: def.rangeType,
      rangeValue: def.rangeValue,
      moveSpeed: def.moveSpeed,
    });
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
    const onField = inputs
      .map((input) => this.units.get(input.id))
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
      const mods = getUnitTechModifiers(techState, unit.refId);
      const maxHp = computeMaxHp(unit.baseDef, unit.hpPctFixed + mods.hpPctFixed);
      const attack = computeAttack(unit.baseDef, unit.attackPctFixed + mods.attackPctFixed);
      unit.maxHp = maxHp;
      unit.attack = attack;
      unit.hp = Math.min(unit.hp, maxHp);
    }
  }

  getTechState(side: CombatSide): SideTechState {
    return this.techStates[side];
  }

  getHistory(): readonly CombatTickResult[] {
    return this.history;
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
    for (const unit of this.units.values()) {
      if (unit.status === "on_field") {
        unit.nextAttackTick = unit.intervalTicks;
      } else {
        unit.nextAttackTick = null;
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

    this.runEntryStep(tick, entries, generalSpawns);

    const yielded = new Set<string>();
    const engagedPlan = this.prepareEngagement();
    void engagedPlan;

    let movementResult: {
      moves: readonly ReservationRecord[];
      waits: readonly WaitRecord[];
      state: { units: readonly { id: string; cell: AxialCoord; hexProgress: number }[] };
    };
    try {
      const plan: MovementTickPlan = this.movement.planTick();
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
        unit.hexProgress = moved.hexProgress;
      }
    }
    for (const move of movementResult.moves) {
      if (move.yielded) yielded.add(move.unitId);
    }

    const attacks = this.buildAttackSnapshot(tick, yielded);
    const applied = this.applyAttackBatch(attacks, tick);

    this.roundTick = tick;
    this.checkOutcome(tick);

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

      const pending = this.sortedUnitsByOrderKey().filter(
        (unit) => unit.side === side && unit.status === "pending_entry",
      );
      if (pending.length > 0) {
        const entryCellOffset = this.map.entryCell(side);
        const entryCell = freezeAxial(
          offsetToAxial(entryCellOffset.col, entryCellOffset.row),
        );
        const key = `${entryCell.q},${entryCell.r}`;
        if (!occupancy.has(key)) {
          const unit = pending[0];
          unit.status = "on_field";
          unit.cell = entryCell;
          unit.hexProgress = 0;
          unit.nextAttackTick = tick + unit.intervalTicks;
          occupancy.add(key);
          this.movement.addUnits([
            {
              id: unit.id,
              side: unit.side,
              confirmSeq: unit.confirmSeq,
              cell: entryCell,
              hexProgress: 0,
              moveSpeedPxPerS: unit.moveSpeed,
            },
          ]);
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

      const awaiting = this.sortedUnitsByOrderKey().filter(
        (unit) => unit.side === side && unit.status === "awaiting_spawn",
      );
      if (awaiting.length > 0) {
        const spawnCells = generalSpawnCells(side);
        for (const unit of awaiting) {
          let chosen: AxialCoord | null = null;
          for (const candidate of spawnCells) {
            if (this.map.isBlocked(candidate.col, candidate.row)) continue;
            const coord = freezeAxial(offsetToAxial(candidate.col, candidate.row));
            const cellKey = `${coord.q},${coord.r}`;
            if (occupancy.has(cellKey)) continue;
            chosen = coord;
            occupancy.add(cellKey);
            break;
          }
          if (chosen === null) continue;
          unit.status = "on_field";
          unit.cell = chosen;
          unit.hexProgress = 0;
          unit.nextAttackTick = tick + unit.intervalTicks;
          this.movement.addUnits([
            {
              id: unit.id,
              side: unit.side,
              confirmSeq: unit.confirmSeq,
              cell: chosen,
              hexProgress: 0,
              moveSpeedPxPerS: unit.moveSpeed,
            },
          ]);
          generalSpawns.push(
            Object.freeze({
              type: "general_spawn",
              tick,
              unitId: unit.id,
              side,
              cell: chosen,
            }),
          );
        }
      }
    }
  }

  private prepareEngagement(): void {
    const candidates = this.targetCandidates();
    for (const unit of this.sortedUnitsByOrderKey()) {
      if (unit.status !== "on_field" || unit.cell === null || unit.hp <= 0) continue;
      const target = selectAttackTarget(this.attackerView(unit), candidates);
      const engaged = target !== null;
      const offset = axialToOffset(unit.cell);
      const onEntryCell = this.map.isEntryCell(offset.col, offset.row);
      const localGoal =
        engaged && !onEntryCell ? freezeAxial(unit.cell) : null;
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
    const range = this.config.wallAttackRange;
    for (const wallCell of this.wallCells[wallSide]) {
      if (hexDistance(cell, wallCell) <= range) return true;
    }
    return false;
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
      const target = selectAttackTarget(this.attackerView(unit), candidates);
      if (target !== null) {
        if (!isTargetableCandidate(target)) continue;
        const targetUnit = this.units.get(target.id);
        if (!targetUnit || targetUnit.hp <= 0) continue;
        attacks.push(
          Object.freeze({
            attackerId: unit.id,
            attackerSide: unit.side,
            targetType: "unit" as const,
            targetId: targetUnit.id,
            targetSide: targetUnit.side,
            damage: computeUnitDamage(unit.attack, targetUnit.defense),
          }),
        );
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
            damage: computeWallBaseDamage(
              unit.attack,
              this.config.wallDamageCoefFixed,
            ),
          }),
        );
        unit.nextAttackTick = tick + unit.intervalTicks;
      }
    }
    return attacks;
  }

  private applyAttackBatch(
    attacks: readonly CombatAttackEvent[],
    tick: number,
  ): {
    attacks: readonly CombatAttackEvent[];
    unitHits: readonly CombatUnitHit[];
    wallHits: readonly CombatWallHit[];
    deaths: readonly string[];
  } {
    void tick;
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
      const damage = unitDamage.get(target.id) as number;
      const hpBefore = target.hp;
      const hpAfter = Math.max(0, hpBefore - damage);
      target.hp = hpAfter;
      const killed = hpAfter === 0;
      if (killed) deadIds.push(target.id);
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
        hexProgress: unit.hexProgress,
        hp: unit.hp,
        maxHp: unit.maxHp,
        attack: unit.attack,
        defense: unit.defense,
        rangeType: unit.rangeType,
        rangeValue: unit.rangeValue,
        attackIntervalMs: unit.attackIntervalMs,
        intervalTicks: unit.intervalTicks,
        moveSpeed: unit.moveSpeed,
      }),
    );
    const farmers = this.farmers
      .slice()
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .map((farmer) => Object.freeze({ ...farmer }));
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

