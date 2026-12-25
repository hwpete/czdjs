import {
  axialNeighbors,
  axialToOffset,
  isOffsetInGrid,
  offsetToAxial,
  type AxialCoord,
  type Side,
} from "../hex/index.ts";
import type { ZhexiaMap } from "../map/index.ts";
import { cellKey, cloneAxial, compareCell } from "./config.ts";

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
  /** Friendly-occupied hex keys get a soft deterministic congestion penalty. */
  readonly congestionKeys?: ReadonlySet<string>;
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
export const FLOW_CONGESTION_PENALTY = 4 as const;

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
    if (
      map.isEntryCell(offset.col, offset.row) &&
      !goalKeys.has(cellKey(coord))
    ) {
      return false;
    }
    if (dynamicBlockedKeys.has(cellKey(coord))) return false;
    return true;
  };

  const goalKeys = new Set(goals.map((goal) => cellKey(goal)));
  const congestionKeys = options.congestionKeys ?? new Set<string>();
  const distance = new Map<string, number>();
  const settled = new Set<string>();
  // Deterministic binary heap ordered by (distance, axial cell) so weighted
  // congestion costs never depend on insertion order.
  interface HeapNode {
    readonly key: string;
    readonly coord: AxialCoord;
    readonly distance: number;
  }
  const heap: HeapNode[] = [];
  const less = (left: HeapNode, right: HeapNode): boolean => {
    if (left.distance !== right.distance) return left.distance < right.distance;
    return compareCell(left.coord, right.coord) < 0;
  };
  const heapPush = (node: HeapNode): void => {
    heap.push(node);
    let index = heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      const parentNode = heap[parent];
      const currentNode = heap[index];
      if (!parentNode || !currentNode || !less(currentNode, parentNode)) break;
      heap[index] = parentNode;
      heap[parent] = currentNode;
      index = parent;
    }
  };
  const heapPop = (): HeapNode | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (top === undefined || last === undefined) return top;
    if (heap.length === 0) return top;
    heap[0] = last;
    let index = 0;
    const length = heap.length;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < length) {
        const leftNode = heap[left];
        const smallNode = heap[smallest];
        if (leftNode && smallNode && less(leftNode, smallNode)) smallest = left;
      }
      if (right < length) {
        const rightNode = heap[right];
        const smallNode = heap[smallest];
        if (rightNode && smallNode && less(rightNode, smallNode)) smallest = right;
      }
      if (smallest === index) break;
      const a = heap[index];
      const b = heap[smallest];
      if (!a || !b) break;
      heap[index] = b;
      heap[smallest] = a;
      index = smallest;
    }
    return top;
  };
  for (const goal of goals) {
    const key = cellKey(goal);
    if (distance.has(key)) continue;
    distance.set(key, 0);
    heapPush({ key, coord: goal, distance: 0 });
  }
  while (heap.length > 0) {
    const current = heapPop();
    if (current === undefined) break;
    if (settled.has(current.key)) continue;
    if (distance.get(current.key) !== current.distance) continue;
    settled.add(current.key);
    const stepCost =
      1 + (congestionKeys.has(current.key) ? FLOW_CONGESTION_PENALTY : 0);
    for (const neighbor of axialNeighbors(current.coord)) {
      if (!canTraverse(neighbor)) continue;
      const key = cellKey(neighbor);
      if (settled.has(key)) continue;
      const candidate = current.distance + stepCost;
      const previous = distance.get(key);
      if (previous !== undefined && candidate >= previous) continue;
      distance.set(key, candidate);
      heapPush({ key, coord: neighbor, distance: candidate });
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
