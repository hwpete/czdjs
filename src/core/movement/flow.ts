import {
  axialNeighbors,
  axialToOffset,
  isOffsetInGrid,
  offsetToAxial,
  type AxialCoord,
  type Side,
} from "../hex/index.ts";
import type { ZhexiaMap } from "../map/index.ts";
import { cellKey, cloneAxial } from "./config.ts";

export interface FlowField {
  readonly side: Side;
  readonly builtTick: number;
  readonly passabilityVersion: number;
  readonly goalVersion: number;
  readonly goalCells: readonly AxialCoord[];
  readonly distance: ReadonlyMap<string, number>;
}

export interface FlowBuildOptions {
  readonly tick: number;
  readonly passabilityVersion: number;
  readonly goalVersion: number;
  readonly dynamicBlockedKeys?: ReadonlySet<string>;
  readonly goalOverride?: readonly AxialCoord[];
}

export function offsetCoordToAxial(col: number, row: number): AxialCoord {
  const axial = offsetToAxial(col, row);
  return { q: axial.q, r: axial.r };
}

export function isEntryCellAxial(map: ZhexiaMap, coord: AxialCoord): boolean {
  const offset = axialToOffset(coord);
  return map.isEntryCell(offset.col, offset.row);
}

export function isStaticPassable(
  map: ZhexiaMap,
  coord: AxialCoord,
): boolean {
  const offset = axialToOffset(coord);
  if (!isOffsetInGrid(offset.col, offset.row)) return false;
  return !map.isBlocked(offset.col, offset.row);
}

/**
 * Flow-field goals: enemy wall-front open cells that can attack the wall,
 * excluding gate/wall/inner-entry/spawn cells.
 */
export function defaultFlowGoalCells(
  map: ZhexiaMap,
  side: Side,
): readonly AxialCoord[] {
  const report = map.wallFront(side);
  const source =
    report.flowGoalCells.length > 0 ? report.flowGoalCells : report.wallFrontCells;
  const result: AxialCoord[] = [];
  const seen = new Set<string>();
  for (const cell of source) {
    const axial = offsetCoordToAxial(cell.col, cell.row);
    const key = cellKey(axial);
    if (seen.has(key)) continue;
    const offset = axialToOffset(axial);
    if (map.isBlocked(offset.col, offset.row)) continue;
    if (map.isEntryCell(offset.col, offset.row)) continue;
    seen.add(key);
    result.push(Object.freeze(axial));
  }
  return Object.freeze(result);
}

function normaliseFlowGoals(
  map: ZhexiaMap,
  side: Side,
  dynamicBlockedKeys: ReadonlySet<string>,
  goalOverride: readonly AxialCoord[] | undefined,
): AxialCoord[] {
  const goals: AxialCoord[] = [];
  const seen = new Set<string>();
  if (goalOverride !== undefined) {
    for (const coord of goalOverride) {
      if (
        !Number.isInteger(coord.q) ||
        !Number.isInteger(coord.r)
      ) {
        continue;
      }
      const offset = axialToOffset(coord);
      if (!isOffsetInGrid(offset.col, offset.row)) continue;
      if (map.isBlocked(offset.col, offset.row)) continue;
      if (map.isEntryCell(offset.col, offset.row)) continue;
      const key = cellKey(coord);
      if (dynamicBlockedKeys.has(key) || seen.has(key)) continue;
      seen.add(key);
      goals.push(cloneAxial(coord));
    }
    return goals;
  }
  for (const coord of defaultFlowGoalCells(map, side)) {
    const key = cellKey(coord);
    if (dynamicBlockedKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    goals.push(cloneAxial(coord));
  }
  if (goals.length > 0) return goals;
  for (const cell of map.wallFront(side).wallFrontCells) {
    const axial = offsetCoordToAxial(cell.col, cell.row);
    const offset = axialToOffset(axial);
    if (map.isBlocked(offset.col, offset.row)) continue;
    if (map.isEntryCell(offset.col, offset.row)) continue;
    const key = cellKey(axial);
    if (dynamicBlockedKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    goals.push(axial);
  }
  return goals;
}

/**
 * Shared per-side flow field. The traversal graph only contains open cells;
 * gates/walls/mountains, both inner entry cells, out-of-grid cells and
 * dynamic blockers are excluded from the graph.
 */
export function buildFlowField(
  map: ZhexiaMap,
  side: Side,
  options: FlowBuildOptions,
): FlowField {
  const dynamicBlockedKeys = options.dynamicBlockedKeys ?? new Set<string>();
  const goals = normaliseFlowGoals(
    map,
    side,
    dynamicBlockedKeys,
    options.goalOverride,
  );
  const canTraverse = (coord: AxialCoord): boolean => {
    const offset = axialToOffset(coord);
    if (!isOffsetInGrid(offset.col, offset.row)) return false;
    if (map.isBlocked(offset.col, offset.row)) return false;
    if (map.isEntryCell(offset.col, offset.row)) return false;
    if (dynamicBlockedKeys.has(cellKey(coord))) return false;
    return true;
  };

  const distance = new Map<string, number>();
  const queue: AxialCoord[] = [];
  for (const goal of goals) {
    const key = cellKey(goal);
    if (distance.has(key)) continue;
    distance.set(key, 0);
    queue.push(goal);
  }
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const currentDistance = distance.get(cellKey(current)) as number;
    for (const neighbor of axialNeighbors(current)) {
      if (!canTraverse(neighbor)) continue;
      const key = cellKey(neighbor);
      if (distance.has(key)) continue;
      distance.set(key, currentDistance + 1);
      queue.push(neighbor);
    }
  }

  return Object.freeze({
    side,
    builtTick: options.tick,
    passabilityVersion: options.passabilityVersion,
    goalVersion: options.goalVersion,
    goalCells: Object.freeze(goals.map((goal) => Object.freeze(goal))),
    distance,
  });
}

export function flowDistanceAt(
  field: FlowField,
  coord: AxialCoord,
): number | null {
  const value = field.distance.get(cellKey(coord));
  return value === undefined ? null : value;
}

export function isFlowGoal(field: FlowField, coord: AxialCoord): boolean {
  return field.distance.get(cellKey(coord)) === 0;
}

export function flowGoalSignature(field: FlowField): string {
  return field.goalCells.map(cellKey).join("|");
}
