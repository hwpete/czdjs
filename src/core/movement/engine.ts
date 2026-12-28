import {
  axialNeighbors,
  axialToOffset,
  hexDistance,
  isOffsetInGrid,
  type AxialCoord,
  type Side,
} from "../hex/index.ts";
import type { ZhexiaMap } from "../map/index.ts";
import { canonicalDigest } from "../replay/index.ts";
import {
  MILLI_HEX_PER_HEX,
  cellKey,
  compareCell,
  forwardCandidates,
  isBacktrack,
  lateralCandidates,
  lateralDirection,
  milliHexPerTick,
  parityPreference,
  sameCell,
  type ForwardCandidateSet,
  type LateralCandidateSet,
  type LateralDirection,
  type MovementConfig,
} from "./config.ts";
import { findAStarPath, type AStarResult } from "./astar.ts";
import {
  buildFlowField,
  flowDistanceAt,
  flowGoalSignature,
  type FlowField,
} from "./flow.ts";

export class MovementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MovementError";
  }
}

export type MoveSource =
  | "flow_forward"
  | "flow_lateral"
  | "astar_fallback"
  | "astar_local_goal"
  | "detour"
  | "contact_yield"
  | "formation_follow"
  | "formation_soft_follow"
  | "formation_yield"
  | "backline_evade";

export type WaitReason =
  | "at_goal"
  | "blocked"
  | "astar_queued"
  | "reservation_cancelled";

export interface MovementUnitInput {
  readonly id: string;
  readonly side: Side;
  readonly confirmSeq: number;
  readonly cell: AxialCoord;
  readonly hexProgress?: number;
  readonly moveSpeedPxPerS: number;
  readonly moveSpeedModifierPct?: number;
  readonly stuckTicks?: number;
  readonly lastLateral?: LateralDirection | null;
  readonly engaged?: boolean;
  readonly localGoal?: AxialCoord | null;
  readonly nextCell?: AxialCoord | null;
}

export interface MovementUnitState {
  readonly id: string;
  readonly side: Side;
  readonly confirmSeq: number;
  readonly cell: AxialCoord;
  readonly hexProgress: number;
  readonly moveSpeedPxPerS: number;
  readonly moveSpeedModifierPct: number;
  readonly stuckTicks: number;
  readonly lastLateral: LateralDirection | null;
  readonly engaged: boolean;
  readonly localGoal: AxialCoord | null;
  readonly nextCell: AxialCoord | null;
}

export interface MovementState {
  readonly tick: number;
  readonly phase: "idle" | "planned";
  readonly units: readonly MovementUnitState[];
}

export interface MovementEngineOptions {
  readonly units?: readonly MovementUnitInput[];
  readonly tick?: number;
}

export interface FormationGroupInput {
  readonly leaderId: string;
  readonly memberIds: readonly string[];
}

export interface TickOptions {
  readonly deadUnitIds?: readonly string[];
  readonly cancelledUnitIds?: readonly string[];
  readonly dynamicBlockedCells?: readonly AxialCoord[];
  readonly flowGoals?: Partial<Record<Side, readonly AxialCoord[]>>;
  readonly formationGroups?: readonly FormationGroupInput[];
  /** Per-unit source labels for combat-issued local goals (soft follow/yield/evade). */
  readonly moveSourceOverrides?: ReadonlyMap<string, MoveSource>;
}

export interface CommitOptions {
  readonly cancelledUnitIds?: readonly string[];
}

export interface ReservationRecord {
  readonly unitId: string;
  readonly side: Side;
  readonly from: AxialCoord;
  readonly to: AxialCoord;
  readonly source: MoveSource;
  readonly lateral: boolean;
  readonly lateralDirection: LateralDirection | null;
  readonly yielded: boolean;
}

export interface WaitRecord {
  readonly unitId: string;
  readonly side: Side;
  readonly reason: WaitReason;
  readonly stuckTicks: number;
}

export interface TickStats {
  readonly flowBuilds: number;
  readonly flowRebuilds: number;
  readonly astarRuns: number;
  readonly astarBudget: number;
  readonly astarQueued: number;
  readonly astarServedUnitIds: readonly string[];
}

export interface MovementTickPlan {
  readonly tick: number;
  readonly reservations: readonly ReservationRecord[];
  readonly waits: readonly WaitRecord[];
  readonly dead: readonly string[];
  readonly stats: TickStats;
}

export interface TickResult {
  readonly tick: number;
  readonly state: MovementState;
  readonly moves: readonly ReservationRecord[];
  readonly waits: readonly WaitRecord[];
  readonly dead: readonly string[];
  readonly cancelled: readonly string[];
  readonly stats: TickStats;
}

export interface OrderKeyInput {
  readonly confirmSeq: number;
  readonly unitId: string;
}

export interface ContentionPriorityInput extends OrderKeyInput {
  readonly targetDistance?: number | null;
  readonly cell: AxialCoord;
}

/**
 * order_key = (confirm_seq, unit_id) ascending; unit_id compares by UTF-16
 * code units so ordering is cross-platform stable.
 */
export function compareOrderKey(
  left: OrderKeyInput,
  right: OrderKeyInput,
): number {
  if (left.confirmSeq !== right.confirmSeq) {
    return left.confirmSeq - right.confirmSeq;
  }
  if (left.unitId < right.unitId) return -1;
  if (left.unitId > right.unitId) return 1;
  return 0;
}

/**
 * Anomalous same-order_key tie-break: target distance -> current (row, q)
 * -> unit_id.
 */
export function compareContentionPriority(
  left: ContentionPriorityInput,
  right: ContentionPriorityInput,
): number {
  const order = compareOrderKey(left, right);
  if (order !== 0) return order;
  const leftDistance = left.targetDistance ?? Number.POSITIVE_INFINITY;
  const rightDistance = right.targetDistance ?? Number.POSITIVE_INFINITY;
  if (leftDistance !== rightDistance) {
    return leftDistance - rightDistance;
  }
  const leftOffset = axialToOffset(left.cell);
  const rightOffset = axialToOffset(right.cell);
  if (leftOffset.row !== rightOffset.row) {
    return leftOffset.row - rightOffset.row;
  }
  if (left.cell.q !== right.cell.q) return left.cell.q - right.cell.q;
  if (left.unitId < right.unitId) return -1;
  if (left.unitId > right.unitId) return 1;
  return 0;
}

function compareUnitOrder(left: InternalUnit, right: InternalUnit): number {
  return compareOrderKey(
    { confirmSeq: left.confirmSeq, unitId: left.id },
    { confirmSeq: right.confirmSeq, unitId: right.id },
  );
}

function compareReadyUnits(left: InternalUnit, right: InternalUnit): number {
  return compareContentionPriority(
    {
      confirmSeq: left.confirmSeq,
      unitId: left.id,
      cell: left.cell,
      targetDistance: null,
    },
    {
      confirmSeq: right.confirmSeq,
      unitId: right.id,
      cell: right.cell,
      targetDistance: null,
    },
  );
}

interface InternalUnit extends MovementUnitState {}

interface CachedPath {
  readonly kind: "local_goal" | "flow_fallback";
  readonly goalKey: string;
  readonly goal: AxialCoord | null;
  readonly passabilityVersion: number;
  readonly goalVersion: number;
  readonly builtTick: number;
  readonly builtStuckTicks: number;
  readonly path: readonly AxialCoord[];
  readonly nextBlockedTick: number | null;
}

interface PendingEntry {
  readonly unitId: string;
  readonly side: Side;
  readonly oldProgress: number;
  readonly delta: number;
  readonly ready: boolean;
  nextProgress: number;
  stuckTicks: number;
  lastLateral: LateralDirection | null;
  move: ReservationRecord | null;
  cancelled: boolean;
  readonly originalStuckTicks: number;
  readonly originalLastLateral: LateralDirection | null;
}

const SIDES: readonly Side[] = ["ally", "enemy"];

function freezeCoord(coord: AxialCoord): AxialCoord {
  return Object.freeze({ q: coord.q, r: coord.r });
}

function sameCoordList(
  left: readonly AxialCoord[] | undefined,
  right: readonly AxialCoord[] | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (!sameCell(left[index], right[index])) return false;
  }
  return true;
}

function normaliseUnit(
  input: MovementUnitInput,
  map: ZhexiaMap,
): InternalUnit {
  if (typeof input.id !== "string" || input.id.length === 0) {
    throw new MovementError("unit id must be a non-empty string");
  }
  if (input.side !== "ally" && input.side !== "enemy") {
    throw new MovementError(`unit ${input.id} has invalid side`);
  }
  if (!Number.isSafeInteger(input.confirmSeq) || input.confirmSeq < 0) {
    throw new MovementError(`unit ${input.id} confirmSeq must be a non-negative integer`);
  }
  if (
    !Number.isInteger(input.cell.q) ||
    !Number.isInteger(input.cell.r)
  ) {
    throw new MovementError(`unit ${input.id} cell must be integer axial coordinates`);
  }
  const offset = axialToOffset(input.cell);
  if (!isOffsetInGrid(offset.col, offset.row)) {
    throw new MovementError(`unit ${input.id} cell is outside the map`);
  }
  if (map.isBlocked(offset.col, offset.row)) {
    throw new MovementError(`unit ${input.id} cell is blocked`);
  }
  const hexProgress = input.hexProgress ?? 0;
  if (
    !Number.isSafeInteger(hexProgress) ||
    hexProgress < 0 ||
    hexProgress > MILLI_HEX_PER_HEX
  ) {
    throw new MovementError(`unit ${input.id} hexProgress must be an integer in [0, 1000]`);
  }
  if (
    !Number.isSafeInteger(input.moveSpeedPxPerS) ||
    input.moveSpeedPxPerS < 0
  ) {
    throw new MovementError(`unit ${input.id} moveSpeedPxPerS must be a non-negative integer`);
  }
  const moveSpeedModifierPct = input.moveSpeedModifierPct ?? 100;
  if (
    !Number.isSafeInteger(moveSpeedModifierPct) ||
    moveSpeedModifierPct <= 0
  ) {
    throw new MovementError(`unit ${input.id} moveSpeedModifierPct must be a positive integer`);
  }
  const stuckTicks = input.stuckTicks ?? 0;
  if (!Number.isSafeInteger(stuckTicks) || stuckTicks < 0) {
    throw new MovementError(`unit ${input.id} stuckTicks must be a non-negative integer`);
  }
  const lastLateral = input.lastLateral ?? null;
  if (
    lastLateral !== null &&
    lastLateral !== "left" &&
    lastLateral !== "right"
  ) {
    throw new MovementError(`unit ${input.id} lastLateral must be left, right or null`);
  }
  const engaged = input.engaged ?? false;
  if (typeof engaged !== "boolean") {
    throw new MovementError(`unit ${input.id} engaged must be a boolean`);
  }
  const nextCell =
    input.nextCell !== undefined && input.nextCell !== null
      ? freezeCoord(input.nextCell)
      : null;
  let localGoal: AxialCoord | null = null;
  if (input.localGoal !== undefined && input.localGoal !== null) {
    const goal = input.localGoal;
    if (!Number.isInteger(goal.q) || !Number.isInteger(goal.r)) {
      throw new MovementError(`unit ${input.id} localGoal must be integer axial coordinates`);
    }
    const goalOffset = axialToOffset(goal);
    if (!isOffsetInGrid(goalOffset.col, goalOffset.row)) {
      throw new MovementError(`unit ${input.id} localGoal is outside the map`);
    }
    if (map.isBlocked(goalOffset.col, goalOffset.row)) {
      throw new MovementError(`unit ${input.id} localGoal is blocked`);
    }
    localGoal = freezeCoord(goal);
  }
  return Object.freeze({
    id: input.id,
    side: input.side,
    confirmSeq: input.confirmSeq,
    cell: freezeCoord(input.cell),
    hexProgress,
    moveSpeedPxPerS: input.moveSpeedPxPerS,
    moveSpeedModifierPct,
    stuckTicks,
    lastLateral,
    engaged,
    localGoal,
    nextCell,
  });
}

function assertNoDuplicateOccupancy(units: readonly InternalUnit[]): void {
  const ids = new Set<string>();
  const cells = new Set<string>();
  for (const unit of units) {
    if (ids.has(unit.id)) {
      throw new MovementError(`duplicate unit id: ${unit.id}`);
    }
    ids.add(unit.id);
    const key = cellKey(unit.cell);
    if (cells.has(key)) {
      throw new MovementError(`two units share cell ${key}`);
    }
    cells.add(key);
  }
}

export class MovementEngine {
  readonly config: MovementConfig;
  readonly map: ZhexiaMap;

  private tick: number;
  private phase: "idle" | "planned";
  private units: InternalUnit[];
  private readonly flowFields: { ally: FlowField | null; enemy: FlowField | null };
  private passabilityVersion: number;
  private goalVersion: number;
  private dynamicBlockedKeys: Set<string>;
  private flowGoalsOverride: Partial<Record<Side, readonly AxialCoord[]>>;
  private tickMoveSourceOverrides: ReadonlyMap<string, MoveSource>;
  private readonly pathCache: Map<string, CachedPath>;
  private pending: Map<string, PendingEntry> | null;
  private planData: MovementTickPlan | null;
  private flowBuildsTotal: number;
  private flowRebuildsTotal: number;
  private astarCursor: number;

  constructor(
    config: MovementConfig,
    map: ZhexiaMap,
    options: MovementEngineOptions = {},
  ) {
    this.config = config;
    this.map = map;
    const initialTick = options.tick ?? 0;
    if (!Number.isSafeInteger(initialTick) || initialTick < 0) {
      throw new MovementError("tick must be a non-negative integer");
    }
    if (config.maxUnitsPerHex !== 1) {
      throw new MovementError("movement core requires one unit per hex");
    }
    this.tick = initialTick;
    this.phase = "idle";
    this.units = (options.units ?? []).map((unit) => normaliseUnit(unit, map));
    assertNoDuplicateOccupancy(this.units);
    this.flowFields = { ally: null, enemy: null };
    this.passabilityVersion = 1;
    this.goalVersion = 1;
    this.dynamicBlockedKeys = new Set<string>();
    this.flowGoalsOverride = {};
    this.tickMoveSourceOverrides = new Map<string, MoveSource>();
    this.pathCache = new Map<string, CachedPath>();
    this.pending = null;
    this.planData = null;
    this.flowBuildsTotal = 0;
    this.flowRebuildsTotal = 0;
    this.astarCursor = 0;
  }

  getState(): MovementState {
    const units = this.units.map((unit) =>
      Object.freeze({
        ...unit,
        cell: freezeCoord(unit.cell),
        localGoal: unit.localGoal === null ? null : freezeCoord(unit.localGoal),
      }),
    );
    return Object.freeze({
      tick: this.tick,
      phase: this.phase,
      units: Object.freeze(units),
    });
  }

  getTick(): number {
    return this.tick;
  }

  getUnit(unitId: string): MovementUnitState | null {
    const unit = this.units.find((entry) => entry.id === unitId);
    if (!unit) return null;
    return Object.freeze({
      ...unit,
      cell: freezeCoord(unit.cell),
      localGoal: unit.localGoal === null ? null : freezeCoord(unit.localGoal),
    });
  }

  getFlowField(side: Side): FlowField {
    return this.flowFieldFor(side, this.tick);
  }

  invalidateFlowField(side?: Side): void {
    // Version bump forces a rebuild on next access; side is accepted for API
    // symmetry and future per-side invalidation.
    void side;
    this.goalVersion += 1;
    this.pathCache.clear();
  }

  resetFlowGoalOverride(): void {
    if (
      this.flowGoalsOverride.ally === undefined &&
      this.flowGoalsOverride.enemy === undefined
    ) {
      return;
    }
    this.flowGoalsOverride = {};
    this.goalVersion += 1;
    this.pathCache.clear();
  }

  addUnits(inputs: readonly MovementUnitInput[]): void {
    this.requireIdle();
    const added = inputs.map((input) => normaliseUnit(input, this.map));
    const next = this.units.concat(added);
    assertNoDuplicateOccupancy(next);
    this.units = next;
  }

  removeUnits(unitIds: readonly string[]): readonly string[] {
    this.requireIdle();
    const removeSet = new Set<string>(unitIds);
    if (removeSet.size === 0) return Object.freeze([]);
    const removed: string[] = [];
    const remaining: InternalUnit[] = [];
    for (const unit of this.units) {
      if (removeSet.has(unit.id)) {
        removed.push(unit.id);
        this.pathCache.delete(unit.id);
      } else {
        remaining.push(unit);
      }
    }
    if (removed.length > 0) {
      this.units = remaining;
    }
    return Object.freeze(removed);
  }

  updateUnit(
    unitId: string,
    patch: Partial<
      Pick<
        MovementUnitInput,
        "confirmSeq" | "engaged" | "localGoal" | "moveSpeedModifierPct"
      >
    >,
  ): void {
    this.requireIdle();
    const index = this.units.findIndex((entry) => entry.id === unitId);
    if (index < 0) {
      throw new MovementError(`unknown unit: ${unitId}`);
    }
    const current = this.units[index];
    const merged = normaliseUnit(
      {
        id: current.id,
        side: current.side,
        confirmSeq: patch.confirmSeq ?? current.confirmSeq,
        cell: current.cell,
        hexProgress: current.hexProgress,
        moveSpeedPxPerS: current.moveSpeedPxPerS,
        moveSpeedModifierPct:
          patch.moveSpeedModifierPct ?? current.moveSpeedModifierPct,
        stuckTicks: current.stuckTicks,
        lastLateral: current.lastLateral,
        engaged: patch.engaged ?? current.engaged,
        localGoal:
          patch.localGoal === undefined ? current.localGoal : patch.localGoal,
        nextCell: current.nextCell,
      },
      this.map,
    );
    if (
      (current.localGoal === null) !== (merged.localGoal === null) ||
      (current.localGoal !== null &&
        merged.localGoal !== null &&
        !sameCell(current.localGoal, merged.localGoal))
    ) {
      this.pathCache.delete(unitId);
    }
    const next = this.units.slice();
    next[index] = merged;
    this.units = next;
  }

  findAStarForUnit(unitId: string, localGoal?: AxialCoord): AStarResult {
    const unit = this.units.find((entry) => entry.id === unitId);
    if (!unit) {
      throw new MovementError(`unknown unit: ${unitId}`);
    }
    if (localGoal !== undefined) {
      return findAStarPath(this.map, unit.cell, [localGoal], {
        side: unit.side,
        dynamicBlockedKeys: this.dynamicBlockedKeys,
        noBacktrack: false,
      });
    }
    if (unit.localGoal !== null) {
      return findAStarPath(this.map, unit.cell, [unit.localGoal], {
        side: unit.side,
        dynamicBlockedKeys: this.dynamicBlockedKeys,
        noBacktrack: false,
      });
    }
    const field = this.flowFieldFor(unit.side, this.tick);
    return findAStarPath(this.map, unit.cell, field.goalCells, {
      side: unit.side,
      dynamicBlockedKeys: this.dynamicBlockedKeys,
      noBacktrack: this.config.noBacktrack,
    });
  }

  getReservations(): ReadonlyMap<string, ReservationRecord> {
    const result = new Map<string, ReservationRecord>();
    if (this.phase !== "planned" || this.pending === null) return result;
    for (const entry of this.pending.values()) {
      if (entry.move === null || entry.cancelled) continue;
      result.set(cellKey(entry.move.to), entry.move);
    }
    return result;
  }

  cancelReservation(unitId: string): boolean {
    if (this.phase !== "planned" || this.pending === null) return false;
    const entry = this.pending.get(unitId);
    if (!entry || entry.move === null || entry.cancelled) return false;
    entry.cancelled = true;
    entry.move = null;
    entry.nextProgress = Math.min(
      MILLI_HEX_PER_HEX,
      entry.oldProgress + entry.delta,
    );
    entry.stuckTicks = entry.originalStuckTicks;
    entry.lastLateral = entry.originalLastLateral;
    return true;
  }

  planTick(options: TickOptions = {}): MovementTickPlan {
    this.requireIdle();
    const tick = this.tick;
    const beforeFlowBuilds = this.flowBuildsTotal;
    const beforeFlowRebuilds = this.flowRebuildsTotal;

    const deadSet = new Set<string>(options.deadUnitIds ?? []);
    const dead: string[] = [];
    const remaining: InternalUnit[] = [];
    for (const unit of this.units) {
      if (deadSet.has(unit.id)) {
        dead.push(unit.id);
        this.pathCache.delete(unit.id);
      } else {
        remaining.push(unit);
      }
    }
    this.applyTickOverrides(options);
    assertNoDuplicateOccupancy(remaining);

    const snapshot = new Map<string, string>();
    for (const unit of remaining) {
      snapshot.set(cellKey(unit.cell), unit.id);
    }

    interface ActiveGroup {
      readonly leaderId: string;
      readonly members: readonly InternalUnit[];
      readonly unitIds: ReadonlySet<string>;
    }
    const activeGroupByLeader = new Map<string, ActiveGroup>();
    const activeGroupByUnit = new Map<string, ActiveGroup>();
    for (const input of options.formationGroups ?? []) {
      if (typeof input.leaderId !== "string") continue;
      const ids = new Set<string>([input.leaderId, ...(input.memberIds ?? [])]);
      const members = remaining.filter((unit) => ids.has(unit.id));
      if (members.length < 2 || members.length !== ids.size) continue;
      const leader = members.find((unit) => unit.id === input.leaderId);
      if (leader === undefined) continue;
      if (members.some((unit) => activeGroupByUnit.has(unit.id))) continue;
      const group: ActiveGroup = {
        leaderId: leader.id,
        members: Object.freeze(members.slice().sort(compareUnitOrder)),
        unitIds: ids,
      };
      activeGroupByLeader.set(leader.id, group);
      for (const member of members) activeGroupByUnit.set(member.id, group);
    }

    const sidesPresent = SIDES.filter((side) =>
      remaining.some((unit) => unit.side === side),
    );
    for (const side of sidesPresent) {
      this.flowFieldFor(side, tick);
    }

    const deltaById = new Map<string, number>();
    const readyById = new Map<string, boolean>();
    const readyUnits: InternalUnit[] = [];
    for (const unit of remaining) {
      const delta = milliHexPerTick(
        unit.moveSpeedPxPerS,
        this.config,
        unit.moveSpeedModifierPct,
      );
      deltaById.set(unit.id, delta);
      const ready = unit.hexProgress + delta >= MILLI_HEX_PER_HEX;
      readyById.set(unit.id, ready);
      if (ready) {
        readyUnits.push(unit);
      }
    }
    const plannedReady = readyUnits.filter((unit) => {
      const group = activeGroupByUnit.get(unit.id);
      if (group === undefined) return true;
      if (unit.id !== group.leaderId) return false;
      return group.members.every((member) => readyById.get(member.id) === true);
    });

    const threshold = this.config.stuckTicksThreshold;
    const budget = this.config.maxAstarPerTick;

    interface AstarNeed {
      readonly unit: InternalUnit;
      readonly kind: "local_goal" | "flow_fallback";
      readonly goalKey: string;
    }
    const needs: AstarNeed[] = [];
    for (const unit of plannedReady) {
      if (unit.localGoal !== null) {
        if (sameCell(unit.cell, unit.localGoal)) continue;
        const goalKey = cellKey(unit.localGoal);
        const cache = this.pathCache.get(unit.id);
        const valid =
          cache !== undefined &&
          this.isCacheValid(cache, "local_goal", goalKey, tick);
        const recalc =
          cache !== undefined &&
          unit.stuckTicks >= threshold &&
          (cache.builtStuckTicks < threshold ||
            cache.nextBlockedTick !== null);
        if (!valid || recalc) {
          needs.push({ unit, kind: "local_goal", goalKey });
        }
      } else {
        if (unit.stuckTicks < threshold) continue;
        const field = this.flowFields[unit.side] as FlowField;
        const goalKey = flowGoalSignature(field);
        const cache = this.pathCache.get(unit.id);
        const valid =
          cache !== undefined &&
          this.isCacheValid(cache, "flow_fallback", goalKey, tick);
        const recalc =
          cache !== undefined &&
          (cache.nextBlockedTick !== null ||
            cache.builtStuckTicks < threshold);
        if (!valid || recalc) {
          needs.push({ unit, kind: "flow_fallback", goalKey });
        }
      }
    }
    needs.sort((left, right) => compareUnitOrder(left.unit, right.unit));

    const selectedNeeds: AstarNeed[] = [];
    const totalNeeds = needs.length;
    if (totalNeeds > 0) {
      const take = Math.min(budget, totalNeeds);
      const start = this.astarCursor % totalNeeds;
      for (let index = 0; index < take; index += 1) {
        selectedNeeds.push(needs[(start + index) % totalNeeds]);
      }
      this.astarCursor = take === totalNeeds ? 0 : (start + take) % totalNeeds;
    } else {
      this.astarCursor = 0;
    }
    const selectedIds = new Set<string>();
    for (const item of selectedNeeds) selectedIds.add(item.unit.id);
    const queuedIds = new Set<string>();
    for (const item of needs) {
      if (!selectedIds.has(item.unit.id)) queuedIds.add(item.unit.id);
    }

    let astarRuns = 0;
    const astarServedUnitIds: string[] = [];
    for (const item of selectedNeeds) {
      const unit = item.unit;
      const field = this.flowFields[unit.side] as FlowField;
      let goals: readonly AxialCoord[];
      let noBacktrack: boolean;
      if (item.kind === "local_goal" && unit.localGoal !== null) {
        goals = [unit.localGoal];
        noBacktrack = false;
      } else {
        goals = field.goalCells;
        noBacktrack = this.config.noBacktrack;
      }
      const blocked =
        item.kind === "flow_fallback"
          ? (() => {
              const keys = new Set(this.dynamicBlockedKeys);
              for (const [key, occupantId] of snapshot) {
                if (occupantId !== unit.id) keys.add(key);
              }
              return keys;
            })()
          : this.dynamicBlockedKeys;
      const result = findAStarPath(this.map, unit.cell, goals, {
        side: unit.side,
        dynamicBlockedKeys: blocked,
        noBacktrack,
      });
      astarRuns += 1;
      astarServedUnitIds.push(unit.id);
      this.pathCache.set(unit.id, {
        kind: item.kind,
        goalKey: item.goalKey,
        goal: result.goal === null ? null : freezeCoord(result.goal),
        passabilityVersion: this.passabilityVersion,
        goalVersion: this.goalVersion,
        builtTick: tick,
        builtStuckTicks: unit.stuckTicks,
        path: result.found
          ? Object.freeze(result.path.map((coord) => freezeCoord(coord)))
          : Object.freeze([]),
        nextBlockedTick: null,
      });
    }

    const reserved = new Map<string, string>();
    const reservations: ReservationRecord[] = [];
    const waits: WaitRecord[] = [];
    const pending = new Map<string, PendingEntry>();

    const flowEntryGoalKeys = new Map<Side, ReadonlySet<string>>();
    for (const side of SIDES) {
      const field = this.flowFields[side];
      const keys = new Set<string>();
      if (field !== null) {
        for (const goal of field.goalCells) {
          const goalOffset = axialToOffset(goal);
          if (this.map.isEntryCell(goalOffset.col, goalOffset.row)) {
            keys.add(cellKey(goal));
          }
        }
      }
      flowEntryGoalKeys.set(side, keys);
    }
    const isAvailable = (
      target: AxialCoord,
      allowEntryKeys: ReadonlySet<string> | null = null,
    ): boolean => {
      if (!Number.isInteger(target.q) || !Number.isInteger(target.r)) {
        return false;
      }
      const offset = axialToOffset(target);
      if (!isOffsetInGrid(offset.col, offset.row)) return false;
      if (this.map.isBlocked(offset.col, offset.row)) return false;
      if (
        this.map.isEntryCell(offset.col, offset.row) &&
        !(allowEntryKeys !== null && allowEntryKeys.has(cellKey(target)))
      ) {
        return false;
      }
      const key = cellKey(target);
      if (this.dynamicBlockedKeys.has(key)) return false;
      if (snapshot.has(key)) return false;
      if (reserved.has(key)) return false;
      return true;
    };

    const orderedReady = plannedReady.slice().sort(compareReadyUnits);
    const formationDistanceCache = new Map<string, ReadonlyMap<string, number>>();
    const formationDistances = (
      group: ActiveGroup,
      side: Side,
    ): ReadonlyMap<string, number> => {
      const cached = formationDistanceCache.get(group.leaderId);
      if (cached !== undefined) return cached;
      const leader = group.members.find((member) => member.id === group.leaderId);
      const field = this.flowFields[side];
      if (leader === undefined || field === null) {
        const empty = new Map<string, number>();
        formationDistanceCache.set(group.leaderId, empty);
        return empty;
      }
      const offsets = group.members.map((member) => ({
        dq: member.cell.q - leader.cell.q,
        dr: member.cell.r - leader.cell.r,
      }));
      const validAnchor = (anchor: AxialCoord): boolean => {
        for (const offset of offsets) {
          const cell = {
            q: anchor.q + offset.dq,
            r: anchor.r + offset.dr,
          };
          const coord = axialToOffset(cell);
          if (!isOffsetInGrid(coord.col, coord.row)) return false;
          if (this.map.isBlocked(coord.col, coord.row)) return false;
          if (this.map.isEntryCell(coord.col, coord.row)) return false;
          if (this.dynamicBlockedKeys.has(cellKey(cell))) return false;
        }
        return true;
      };
      const distances = new Map<string, number>();
      const queue: AxialCoord[] = [];
      for (const goal of field.goalCells) {
        for (const offset of offsets) {
          // A formation stops once any member (not only the leader) reaches a
          // wall-front goal. Seed every valid leader anchor that places a
          // member on a goal cell, so templates with a forward member (e.g.
          // Bagua's front spear) can still approach and attack the wall.
          const anchor = {
            q: goal.q - offset.dq,
            r: goal.r - offset.dr,
          };
          if (!validAnchor(anchor)) continue;
          const key = cellKey(anchor);
          if (distances.has(key)) continue;
          distances.set(key, 0);
          queue.push(freezeCoord(anchor));
        }
      }
      let head = 0;
      while (head < queue.length) {
        const current = queue[head];
        head += 1;
        const currentKey = cellKey(current);
        const distance = distances.get(currentKey) as number;
        for (const neighbor of axialNeighbors(current)) {
          if (!validAnchor(neighbor)) continue;
          const key = cellKey(neighbor);
          if (distances.has(key)) continue;
          distances.set(key, distance + 1);
          queue.push(freezeCoord(neighbor));
        }
      }
      formationDistanceCache.set(group.leaderId, distances);
      return distances;
    };

    for (const unit of orderedReady) {
      const delta = deltaById.get(unit.id) as number;
      const tentative = unit.hexProgress + delta;
      const entry: PendingEntry = {
        unitId: unit.id,
        side: unit.side,
        oldProgress: unit.hexProgress,
        delta,
        ready: true,
        nextProgress: Math.min(MILLI_HEX_PER_HEX, tentative),
        stuckTicks: unit.stuckTicks + 1,
        lastLateral: unit.lastLateral,
        move: null,
        cancelled: false,
        originalStuckTicks: unit.stuckTicks,
        originalLastLateral: unit.lastLateral,
      };

      const entryGoalKey =
        unit.localGoal !== null &&
        (() => {
          const goalOffset = axialToOffset(unit.localGoal as AxialCoord);
          return this.map.isEntryCell(goalOffset.col, goalOffset.row);
        })()
          ? cellKey(unit.localGoal as AxialCoord)
          : null;
      const allowedEntryKeys = new Set<string>(
        flowEntryGoalKeys.get(unit.side) ?? [],
      );
      if (entryGoalKey !== null) allowedEntryKeys.add(entryGoalKey);
      const tryMove = (
        target: AxialCoord,
        source: MoveSource,
        yielded: boolean,
      ): boolean => {
        const group = activeGroupByLeader.get(unit.id);
        if (group !== undefined) {
          const dq = target.q - unit.cell.q;
          const dr = target.r - unit.cell.r;
          if (dq === 0 && dr === 0) return false;
          const plans: {
            readonly member: InternalUnit;
            readonly dest: AxialCoord;
            readonly direction: LateralDirection | null;
          }[] = [];
          const destKeys = new Set<string>();
          for (const member of group.members) {
            const dest = freezeCoord({
              q: member.cell.q + dq,
              r: member.cell.r + dr,
            });
            const offset = axialToOffset(dest);
            if (!isOffsetInGrid(offset.col, offset.row)) return false;
            if (this.map.isBlocked(offset.col, offset.row)) return false;
            if (this.map.isEntryCell(offset.col, offset.row)) return false;
            const key = cellKey(dest);
            if (this.dynamicBlockedKeys.has(key)) return false;
            if (reserved.has(key)) return false;
            if (destKeys.has(key)) return false;
            const occupant = snapshot.get(key);
            if (occupant !== undefined && !group.unitIds.has(occupant)) {
              return false;
            }
            destKeys.add(key);
            plans.push({
              member,
              dest,
              direction: lateralDirection(member.cell, dest),
            });
          }
          for (const item of plans) {
            const key = cellKey(item.dest);
            reserved.set(key, item.member.id);
            const record: ReservationRecord = Object.freeze({
              unitId: item.member.id,
              side: item.member.side,
              from: freezeCoord(item.member.cell),
              to: item.dest,
              source:
                item.member.id === unit.id
                  ? source
                  : ("formation_follow" as const),
              lateral: item.direction !== null,
              lateralDirection: item.direction,
              yielded: false,
            });
            reservations.push(record);
            if (item.member.id === unit.id) {
              entry.move = record;
              entry.nextProgress = tentative - MILLI_HEX_PER_HEX;
              entry.stuckTicks = 0;
              entry.lastLateral = item.direction;
            } else {
              const memberDelta = deltaById.get(item.member.id) as number;
              const memberTentative = item.member.hexProgress + memberDelta;
              pending.set(item.member.id, {
                unitId: item.member.id,
                side: item.member.side,
                oldProgress: item.member.hexProgress,
                delta: memberDelta,
                ready: true,
                nextProgress: memberTentative - MILLI_HEX_PER_HEX,
                stuckTicks: 0,
                lastLateral: item.direction,
                move: record,
                cancelled: false,
                originalStuckTicks: item.member.stuckTicks,
                originalLastLateral: item.member.lastLateral,
              });
            }
          }
          return true;
        }
        if (!isAvailable(target, allowedEntryKeys)) return false;
        const key = cellKey(target);
        reserved.set(key, unit.id);
        const direction = lateralDirection(unit.cell, target);
        const record: ReservationRecord = Object.freeze({
          unitId: unit.id,
          side: unit.side,
          from: freezeCoord(unit.cell),
          to: freezeCoord(target),
          source,
          lateral: direction !== null,
          lateralDirection: direction,
          yielded,
        });
        reservations.push(record);
        entry.move = record;
        entry.nextProgress = tentative - MILLI_HEX_PER_HEX;
        entry.stuckTicks = 0;
        entry.lastLateral = direction;
        return true;
      };
      const wait = (reason: WaitReason): void => {
        entry.move = null;
        entry.nextProgress = Math.min(MILLI_HEX_PER_HEX, tentative);
        entry.stuckTicks =
          reason === "at_goal"
            ? 0
            : entry.originalStuckTicks + 1;
        entry.lastLateral = null;
        waits.push(
          Object.freeze({
            unitId: unit.id,
            side: unit.side,
            reason,
            stuckTicks: entry.stuckTicks,
          }),
        );
      };

      const formationGroup = activeGroupByLeader.get(unit.id);
      if (formationGroup !== undefined && unit.localGoal === null) {
        const distances = formationDistances(formationGroup, unit.side);
        let currentDistance:
          | number
          | undefined = distances.get(cellKey(unit.cell));
        if (currentDistance === undefined) {
          for (const neighbor of axialNeighbors(unit.cell)) {
            const neighborDistance = distances.get(cellKey(neighbor));
            if (neighborDistance === undefined) continue;
            const candidate = neighborDistance + 1;
            if (currentDistance === undefined || candidate < currentDistance) {
              currentDistance = candidate;
            }
          }
        }
        if (currentDistance === 0) {
          wait("at_goal");
        } else if (currentDistance === undefined) {
          wait("blocked");
        } else {
          const forward = forwardCandidates(unit.cell, unit.side);
          const preference = parityPreference(unit.cell);
          const lateral = lateralCandidates(unit.cell);
          const forwardRank = (neighbor: AxialCoord): number => {
            if (sameCell(neighbor, forward[preference[0]])) return 0;
            if (sameCell(neighbor, forward[preference[1]])) return 1;
            if (sameCell(neighbor, lateral[preference[0]])) return 2;
            if (sameCell(neighbor, lateral[preference[1]])) return 3;
            return 4;
          };
          const candidates = axialNeighbors(unit.cell)
            .filter((neighbor) => {
              if (isBacktrack(unit.cell, neighbor, unit.side)) return false;
              const distance = distances.get(cellKey(neighbor));
              return distance !== undefined && distance < currentDistance;
            })
            .sort((left, right) => {
              const leftDistance = distances.get(cellKey(left)) as number;
              const rightDistance = distances.get(cellKey(right)) as number;
              if (leftDistance !== rightDistance) {
                return leftDistance - rightDistance;
              }
              const rankDiff = forwardRank(left) - forwardRank(right);
              if (rankDiff !== 0) return rankDiff;
              return compareCell(left, right);
            });
          let moved = false;
          for (const candidate of candidates) {
            const source: MoveSource =
              sameCell(candidate, forward.left) ||
              sameCell(candidate, forward.right)
                ? "flow_forward"
                : "flow_lateral";
            if (tryMove(candidate, source, false)) {
              moved = true;
              break;
            }
          }
          if (!moved) wait("blocked");
        }
      } else if (unit.localGoal !== null) {
        if (sameCell(unit.cell, unit.localGoal)) {
          wait("at_goal");
        } else {
          const goalKey = cellKey(unit.localGoal);
          const cache = this.validCache(unit, "local_goal", goalKey, tick);
          if (cache !== undefined && cache.path.length > 0) {
            const next = cache.path[0];
            const source = this.tickMoveSourceOverrides.get(unit.id) ?? "astar_local_goal";
            if (tryMove(next, source, false)) {
              // reserved
            } else {
              this.pathCache.set(unit.id, {
                ...cache,
                nextBlockedTick: tick,
              });
              wait("blocked");
            }
          } else if (cache !== undefined && cache.path.length === 0) {
            wait(queuedIds.has(unit.id) ? "astar_queued" : "blocked");
          } else {
            wait(queuedIds.has(unit.id) ? "astar_queued" : "blocked");
          }
        }
      } else {
        const field = this.flowFields[unit.side] as FlowField;
        const currentDistance = flowDistanceAt(field, unit.cell);
        if (currentDistance === 0) {
          wait("at_goal");
        } else {
          let moved = false;
          const forward = forwardCandidates(unit.cell, unit.side);
          const preference = parityPreference(unit.cell);
          const forwardOptions: {
            readonly direction: LateralDirection;
            readonly cell: AxialCoord;
          }[] = preference.map((direction) => ({
            direction,
            cell: forward[direction],
          }));
          forwardOptions.sort((left, right) => {
            const leftDistance = flowDistanceAt(field, left.cell);
            const rightDistance = flowDistanceAt(field, right.cell);
            const leftValue =
              leftDistance === null ? Number.POSITIVE_INFINITY : leftDistance;
            const rightValue =
              rightDistance === null ? Number.POSITIVE_INFINITY : rightDistance;
            if (leftValue !== rightValue) return leftValue - rightValue;
            return (
              preference.indexOf(left.direction) -
              preference.indexOf(right.direction)
            );
          });
          for (const candidate of forwardOptions) {
            const distance = flowDistanceAt(field, candidate.cell);
            if (distance === null) continue;
            if (currentDistance !== null && distance > currentDistance) {
              continue;
            }
            if (tryMove(candidate.cell, "flow_forward", false)) {
              moved = true;
              break;
            }
          }

          if (!moved) {
            if (unit.stuckTicks < threshold) {
              wait("blocked");
            } else {
              const goalKey = flowGoalSignature(field);
              const cache = this.validCache(
                unit,
                "flow_fallback",
                goalKey,
                tick,
              );
              if (cache !== undefined && cache.path.length > 0) {
                const next = cache.path[0];
                const nextDirection = lateralDirection(unit.cell, next);
                const reverseLateral =
                  nextDirection !== null &&
                  unit.lastLateral !== null &&
                  nextDirection !== unit.lastLateral;
                if (!reverseLateral && tryMove(next, "astar_fallback", false)) {
                  moved = true;
                } else if (!reverseLateral) {
                  this.pathCache.set(unit.id, {
                    ...cache,
                    nextBlockedTick: tick,
                  });
                }
              }

              if (!moved) {
                const candidates: {
                  readonly cell: AxialCoord;
                  readonly distance: number;
                  readonly rank: number;
                }[] = [];
                for (const neighbor of axialNeighbors(unit.cell)) {
                  if (isBacktrack(unit.cell, neighbor, unit.side)) continue;
                  if (currentDistance === null) continue;
                  const distance = flowDistanceAt(field, neighbor);
                  if (distance === null || distance >= currentDistance) {
                    continue;
                  }
                  const direction = lateralDirection(unit.cell, neighbor);
                  if (
                    direction !== null &&
                    unit.lastLateral !== null &&
                    direction !== unit.lastLateral
                  ) {
                    continue;
                  }
                  candidates.push({
                    cell: neighbor,
                    distance,
                    rank: this.parityRank(
                      unit.cell,
                      neighbor,
                      forward,
                      lateralCandidates(unit.cell),
                      preference,
                    ),
                  });
                }
                candidates.sort((left, right) => {
                  if (left.distance !== right.distance) {
                    return left.distance - right.distance;
                  }
                  if (left.rank !== right.rank) return left.rank - right.rank;
                  return compareCell(left.cell, right.cell);
                });
                for (const candidate of candidates) {
                  if (tryMove(candidate.cell, "detour", false)) {
                    moved = true;
                    break;
                  }
                }
              }

              if (
                !moved &&
                this.config.lateralAllowNonReducing &&
                !unit.engaged &&
                this.isNearForemostEngagedAlly(unit, remaining, field)
              ) {
                const lateral = lateralCandidates(unit.cell);
                const currentEnemyDistance = this.nearestEnemyDistance(
                  unit.cell,
                  unit.side,
                  remaining,
                  field,
                );
                for (const direction of preference) {
                  if (
                    unit.lastLateral !== null &&
                    direction !== unit.lastLateral
                  ) {
                    continue;
                  }
                  const target = lateral[direction];
                  const candidateDistance = this.nearestEnemyDistance(
                    target,
                    unit.side,
                    remaining,
                    field,
                  );
                  if (candidateDistance > currentEnemyDistance) continue;
                  if (tryMove(target, "contact_yield", true)) {
                    moved = true;
                    break;
                  }
                }
              }

              if (!moved) {
                wait(queuedIds.has(unit.id) ? "astar_queued" : "blocked");
              }
            }
          }
        }
      }
      pending.set(unit.id, entry);
    }

    for (const unit of remaining) {
      if (pending.has(unit.id)) continue;
      const delta = deltaById.get(unit.id) as number;
      pending.set(unit.id, {
        unitId: unit.id,
        side: unit.side,
        oldProgress: unit.hexProgress,
        delta,
        ready: false,
        nextProgress: Math.min(
          MILLI_HEX_PER_HEX,
          unit.hexProgress + delta,
        ),
        stuckTicks: unit.stuckTicks,
        lastLateral: unit.lastLateral,
        move: null,
        cancelled: false,
        originalStuckTicks: unit.stuckTicks,
        originalLastLateral: unit.lastLateral,
      });
    }

    const stats: TickStats = Object.freeze({
      flowBuilds: this.flowBuildsTotal - beforeFlowBuilds,
      flowRebuilds: this.flowRebuildsTotal - beforeFlowRebuilds,
      astarRuns,
      astarBudget: budget,
      astarQueued: totalNeeds - selectedNeeds.length,
      astarServedUnitIds: Object.freeze(astarServedUnitIds),
    });

    const plan: MovementTickPlan = Object.freeze({
      tick,
      reservations: Object.freeze(reservations),
      waits: Object.freeze(waits),
      dead: Object.freeze(dead),
      stats,
    });

    this.units = remaining;
    this.phase = "planned";
    this.pending = pending;
    this.planData = plan;
    return plan;
  }

  commitTick(options: CommitOptions = {}): TickResult {
    if (this.phase !== "planned" || this.pending === null || this.planData === null) {
      throw new MovementError("commitTick requires a planned tick");
    }
    const pending = this.pending;
    const plan = this.planData;
    const cancelled: string[] = [];
    for (const unit of this.units) {
      const entry = pending.get(unit.id);
      if (entry && entry.cancelled) cancelled.push(unit.id);
    }
    if (options.cancelledUnitIds !== undefined) {
      for (const unitId of options.cancelledUnitIds) {
        if (this.cancelReservation(unitId) && !cancelled.includes(unitId)) {
          cancelled.push(unitId);
        }
      }
    }
    const moved: ReservationRecord[] = [];
    const waits: WaitRecord[] = plan.waits.slice();

    for (const unitId of cancelled) {
      const entry = pending.get(unitId);
      if (entry) {
        waits.push(
          Object.freeze({
            unitId,
            side: entry.side,
            reason: "reservation_cancelled" as const,
            stuckTicks: entry.stuckTicks,
          }),
        );
      }
    }

    const nextUnits: InternalUnit[] = this.units.map((unit) => {
      const entry = pending.get(unit.id);
      if (!entry) {
        throw new MovementError(`missing pending entry for unit ${unit.id}`);
      }
      if (entry.move !== null) {
        moved.push(entry.move);
        const cache = this.pathCache.get(unit.id);
        if (entry.move.source === "astar_fallback" || entry.move.source === "astar_local_goal") {
          if (cache !== undefined) {
            if (
              cache.path.length > 0 &&
              sameCell(cache.path[0], entry.move.to)
            ) {
              const rest = cache.path.slice(1);
              if (rest.length === 0) {
                this.pathCache.delete(unit.id);
              } else {
                this.pathCache.set(unit.id, {
                  ...cache,
                  path: Object.freeze(rest.map((coord) => freezeCoord(coord))),
                  nextBlockedTick: null,
                });
              }
            } else {
              this.pathCache.delete(unit.id);
            }
          }
        } else if (cache !== undefined) {
          this.pathCache.delete(unit.id);
        }
        return Object.freeze({
          ...unit,
          cell: freezeCoord(entry.move.to),
          hexProgress: entry.nextProgress,
          stuckTicks: entry.stuckTicks,
          lastLateral: entry.lastLateral,
        });
      }
      return Object.freeze({
        ...unit,
        hexProgress: entry.nextProgress,
        stuckTicks: entry.stuckTicks,
        lastLateral: entry.lastLateral,
      });
    });
    assertNoDuplicateOccupancy(nextUnits);

    const occupied = new Set(nextUnits.map((unit) => cellKey(unit.cell)));
    for (let index = 0; index < nextUnits.length; index += 1) {
      const unit = nextUnits[index];
      const preview = this.previewNextCell(unit, occupied);
      nextUnits[index] = Object.freeze({ ...unit, nextCell: preview });
    }

    const executedTick = plan.tick;
    this.units = nextUnits;
    this.tick = executedTick + 1;
    this.phase = "idle";
    this.pending = null;
    this.planData = null;

    return Object.freeze({
      tick: executedTick,
      state: this.getState(),
      moves: Object.freeze(moved),
      waits: Object.freeze(waits),
      dead: plan.dead,
      cancelled: Object.freeze(cancelled),
      stats: plan.stats,
    });
  }

  stepTick(options: TickOptions = {}): TickResult {
    this.planTick(options);
    return this.commitTick({ cancelledUnitIds: options.cancelledUnitIds });
  }

  private requireIdle(): void {
    if (this.phase !== "idle") {
      throw new MovementError(
        "tick already planned; call commitTick or cancel before planning again",
      );
    }
  }

  private previewNextCell(
    unit: InternalUnit,
    occupied: ReadonlySet<string>,
  ): AxialCoord | null {
    if (unit.localGoal !== null) {
      if (sameCell(unit.cell, unit.localGoal)) return null;
      const cache = this.pathCache.get(unit.id);
      if (cache === undefined || cache.kind !== "local_goal") return null;
      if (cache.path.length === 0) return null;
      const next = freezeCoord(cache.path[0]);
      return occupied.has(cellKey(next)) ? null : next;
    }
    const field = this.flowFields[unit.side];
    if (field === null) return null;
    const currentDistance = flowDistanceAt(field, unit.cell);
    if (currentDistance === null || currentDistance === 0) return null;
    const forward = forwardCandidates(unit.cell, unit.side);
    const preference = parityPreference(unit.cell);
    const options = preference.map((direction) => ({
      direction,
      cell: forward[direction],
    }));
    options.sort((left, right) => {
      const leftDistance = flowDistanceAt(field, left.cell);
      const rightDistance = flowDistanceAt(field, right.cell);
      const leftValue =
        leftDistance === null ? Number.POSITIVE_INFINITY : leftDistance;
      const rightValue =
        rightDistance === null ? Number.POSITIVE_INFINITY : rightDistance;
      if (leftValue !== rightValue) return leftValue - rightValue;
      return (
        preference.indexOf(left.direction) -
        preference.indexOf(right.direction)
      );
    });
    for (const candidate of options) {
      const distance = flowDistanceAt(field, candidate.cell);
      if (distance === null || distance > currentDistance) continue;
      if (occupied.has(cellKey(candidate.cell))) continue;
      return freezeCoord(candidate.cell);
    }
    return null;
  }

  private flowFieldFor(side: Side, tick: number): FlowField {
    const existing = this.flowFields[side];
    const due =
      existing === null ||
      existing.passabilityVersion !== this.passabilityVersion ||
      existing.goalVersion !== this.goalVersion ||
      tick < existing.builtTick ||
      tick - existing.builtTick >= this.config.flowRebuildTicks;
    if (!due && existing !== null) return existing;
    const congestionKeys = new Set<string>();
    for (const unit of this.units) {
      if (unit.side === side) congestionKeys.add(cellKey(unit.cell));
    }
    const field = buildFlowField(this.map, side, {
      tick,
      passabilityVersion: this.passabilityVersion,
      goalVersion: this.goalVersion,
      dynamicBlockedKeys: this.dynamicBlockedKeys,
      goalOverride: this.flowGoalsOverride[side],
      congestionKeys,
    });
    this.flowFields[side] = field;
    this.flowBuildsTotal += 1;
    if (existing !== null) {
      this.flowRebuildsTotal += 1;
    }
    return field;
  }

  private applyTickOverrides(options: TickOptions): void {
    if (options.dynamicBlockedCells !== undefined) {
      const next = new Set<string>();
      for (const coord of options.dynamicBlockedCells) {
        next.add(cellKey(coord));
      }
      if (
        next.size !== this.dynamicBlockedKeys.size ||
        Array.from(next).some((key) => !this.dynamicBlockedKeys.has(key))
      ) {
        this.dynamicBlockedKeys = next;
        this.passabilityVersion += 1;
        this.pathCache.clear();
      }
    }
    if (options.flowGoals !== undefined) {
      let changed = false;
      const nextOverride: Partial<Record<Side, readonly AxialCoord[]>> = {
        ...this.flowGoalsOverride,
      };
      for (const side of SIDES) {
        const goals = options.flowGoals[side];
        if (goals === undefined) continue;
        if (!sameCoordList(this.flowGoalsOverride[side], goals)) {
          nextOverride[side] = Object.freeze(
            goals.map((coord) => freezeCoord(coord)),
          );
          changed = true;
        }
      }
      if (changed) {
        this.flowGoalsOverride = nextOverride;
        this.goalVersion += 1;
        this.pathCache.clear();
      }
    }
    this.tickMoveSourceOverrides = options.moveSourceOverrides ?? new Map<string, MoveSource>();
  }

  private isCacheValid(
    cache: CachedPath,
    kind: "local_goal" | "flow_fallback",
    goalKey: string,
    tick: number,
  ): boolean {
    if (cache.kind !== kind) return false;
    if (cache.goalKey !== goalKey) return false;
    if (cache.passabilityVersion !== this.passabilityVersion) return false;
    if (cache.goalVersion !== this.goalVersion) return false;
    if (tick - cache.builtTick >= this.config.pathRecalcTicks) return false;
    return true;
  }

  private validCache(
    unit: InternalUnit,
    kind: "local_goal" | "flow_fallback",
    goalKey: string,
    tick: number,
  ): CachedPath | undefined {
    const cache = this.pathCache.get(unit.id);
    if (cache === undefined) return undefined;
    if (!this.isCacheValid(cache, kind, goalKey, tick)) return undefined;
    return cache;
  }

  private parityRank(
    cell: AxialCoord,
    neighbor: AxialCoord,
    forward: ForwardCandidateSet,
    lateral: LateralCandidateSet,
    preference: readonly LateralDirection[],
  ): number {
    let direction: LateralDirection | "other" = "other";
    if (sameCell(neighbor, forward.right) || sameCell(neighbor, lateral.right)) {
      direction = "right";
    } else if (
      sameCell(neighbor, forward.left) ||
      sameCell(neighbor, lateral.left)
    ) {
      direction = "left";
    }
    if (direction === "other") return 2;
    return preference.indexOf(direction);
  }

  private targetDistance(coord: AxialCoord, field: FlowField): number {
    const flowDistance = flowDistanceAt(field, coord);
    if (flowDistance !== null) return flowDistance;
    let best = Number.POSITIVE_INFINITY;
    for (const goal of field.goalCells) {
      const distance = hexDistance(coord, goal);
      if (distance < best) best = distance;
    }
    return best === Number.POSITIVE_INFINITY ? Number.MAX_SAFE_INTEGER : best;
  }

  private isNearForemostEngagedAlly(
    unit: InternalUnit,
    allUnits: readonly InternalUnit[],
    field: FlowField,
  ): boolean {
    const engagedAllies = allUnits.filter(
      (other) => other.side === unit.side && other.engaged,
    );
    if (engagedAllies.length === 0) return false;
    let minimum = Number.POSITIVE_INFINITY;
    const distances = new Map<string, number>();
    for (const ally of engagedAllies) {
      const distance = this.targetDistance(ally.cell, field);
      distances.set(ally.id, distance);
      if (distance < minimum) minimum = distance;
    }
    for (const ally of engagedAllies) {
      if (distances.get(ally.id) !== minimum) continue;
      if (hexDistance(unit.cell, ally.cell) <= 3) return true;
    }
    return false;
  }

  private nearestEnemyDistance(
    coord: AxialCoord,
    side: Side,
    allUnits: readonly InternalUnit[],
    field: FlowField,
  ): number {
    let best = Number.POSITIVE_INFINITY;
    for (const other of allUnits) {
      if (other.side === side) continue;
      const distance = hexDistance(coord, other.cell);
      if (distance < best) best = distance;
    }
    if (best !== Number.POSITIVE_INFINITY) return best;
    for (const goal of field.goalCells) {
      const distance = hexDistance(coord, goal);
      if (distance < best) best = distance;
    }
    return best === Number.POSITIVE_INFINITY ? 0 : best;
  }
}

export interface MovementSummary {
  readonly tick: number;
  readonly units: readonly {
    readonly id: string;
    readonly side: Side;
    readonly confirmSeq: number;
    readonly q: number;
    readonly r: number;
    readonly hexProgress: number;
    readonly stuckTicks: number;
    readonly lastLateral: LateralDirection | null;
    readonly engaged: boolean;
    readonly localGoalQ: number | null;
    readonly localGoalR: number | null;
  }[];
}

export function movementSummary(state: MovementState): MovementSummary {
  const units = state.units
    .slice()
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
    .map((unit) => ({
      id: unit.id,
      side: unit.side,
      confirmSeq: unit.confirmSeq,
      q: unit.cell.q,
      r: unit.cell.r,
      hexProgress: unit.hexProgress,
      stuckTicks: unit.stuckTicks,
      lastLateral: unit.lastLateral,
      engaged: unit.engaged,
      localGoalQ: unit.localGoal === null ? null : unit.localGoal.q,
      localGoalR: unit.localGoal === null ? null : unit.localGoal.r,
    }));
  return { tick: state.tick, units };
}

export function movementDigest(state: MovementState): string {
  return canonicalDigest(movementSummary(state));
}

export function findMovementAStar(
  map: ZhexiaMap,
  start: AxialCoord,
  goals: readonly AxialCoord[],
  options: {
    readonly side: Side;
    readonly dynamicBlockedKeys?: ReadonlySet<string>;
    readonly noBacktrack?: boolean;
  },
): AStarResult {
  return findAStarPath(map, start, goals, options);
}
