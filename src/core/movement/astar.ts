import {
  axialNeighbors,
  axialToOffset,
  hexDistance,
  isOffsetInGrid,
  type AxialCoord,
  type Side,
} from "../hex/index.ts";
import type { ZhexiaMap } from "../map/index.ts";
import { cellKey, isBacktrack } from "./config.ts";

export interface AStarOptions {
  readonly side: Side;
  readonly dynamicBlockedKeys?: ReadonlySet<string>;
  readonly noBacktrack?: boolean;
  readonly maxExpanded?: number;
}

export interface AStarResult {
  readonly found: boolean;
  readonly path: readonly AxialCoord[];
  readonly goal: AxialCoord | null;
  readonly expanded: number;
  readonly cost: number;
}

interface OpenNode {
  readonly key: string;
  readonly coord: AxialCoord;
  readonly g: number;
  readonly h: number;
  readonly f: number;
}

class MinHeap {
  private readonly items: OpenNode[] = [];
  private readonly compare: (left: OpenNode, right: OpenNode) => number;

  constructor(compare: (left: OpenNode, right: OpenNode) => number) {
    this.compare = compare;
  }

  get size(): number {
    return this.items.length;
  }

  push(node: OpenNode): void {
    const items = this.items;
    items.push(node);
    let index = items.length - 1;
    while (index > 0) {
      const parentIndex = (index - 1) >> 1;
      if (this.compare(items[index], items[parentIndex]) >= 0) break;
      const tmp = items[parentIndex];
      items[parentIndex] = items[index];
      items[index] = tmp;
      index = parentIndex;
    }
  }

  pop(): OpenNode | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0];
    const last = items.pop() as OpenNode;
    if (items.length > 0) {
      items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < items.length && this.compare(items[left], items[smallest]) < 0) {
          smallest = left;
        }
        if (right < items.length && this.compare(items[right], items[smallest]) < 0) {
          smallest = right;
        }
        if (smallest === index) break;
        const tmp = items[smallest];
        items[smallest] = items[index];
        items[index] = tmp;
        index = smallest;
      }
    }
    return top;
  }
}

function compareNodes(left: OpenNode, right: OpenNode): number {
  if (left.f !== right.f) return left.f - right.f;
  if (left.h !== right.h) return left.h - right.h;
  if (left.coord.q !== right.coord.q) return left.coord.q - right.coord.q;
  if (left.coord.r !== right.coord.r) return left.coord.r - right.coord.r;
  if (left.g !== right.g) return left.g - right.g;
  return 0;
}

export const DEFAULT_ASTAR_MAX_EXPANDED = 1200;

/**
 * Deterministic multi-goal A*. Path excludes the start cell (next step first).
 * Entry cells are allowed only as the start cell; they are never used as an
 * intermediate cell. Gates/walls/mountains, out-of-grid cells and dynamic
 * blockers are never traversable.
 */
export function findAStarPath(
  map: ZhexiaMap,
  start: AxialCoord,
  goals: readonly AxialCoord[],
  options: AStarOptions,
): AStarResult {
  const dynamicBlockedKeys = options.dynamicBlockedKeys ?? new Set<string>();
  const noBacktrack = options.noBacktrack === true;
  const maxExpanded = options.maxExpanded ?? DEFAULT_ASTAR_MAX_EXPANDED;

  const startOffset = axialToOffset(start);
  const startInGrid = isOffsetInGrid(startOffset.col, startOffset.row);
  if (
    !startInGrid ||
    !Number.isInteger(start.q) ||
    !Number.isInteger(start.r) ||
    map.isBlocked(startOffset.col, startOffset.row) ||
    dynamicBlockedKeys.has(cellKey(start))
  ) {
    return Object.freeze({ found: false, path: Object.freeze([]), goal: null, expanded: 0, cost: 0 });
  }

  const validGoals: AxialCoord[] = [];
  const goalKeys = new Set<string>();
  for (const goal of goals) {
    if (!Number.isInteger(goal.q) || !Number.isInteger(goal.r)) continue;
    const offset = axialToOffset(goal);
    if (!isOffsetInGrid(offset.col, offset.row)) continue;
    if (map.isBlocked(offset.col, offset.row)) continue;
    const key = cellKey(goal);
    if (dynamicBlockedKeys.has(key) || goalKeys.has(key)) continue;
    goalKeys.add(key);
    validGoals.push(goal);
  }
  if (validGoals.length === 0) {
    return Object.freeze({ found: false, path: Object.freeze([]), goal: null, expanded: 0, cost: 0 });
  }

  const startKey = cellKey(start);
  if (goalKeys.has(startKey)) {
    return Object.freeze({
      found: true,
      path: Object.freeze([]),
      goal: Object.freeze({ q: start.q, r: start.r }),
      expanded: 0,
      cost: 0,
    });
  }

  const heuristicCache = new Map<string, number>();
  const heuristic = (coord: AxialCoord): number => {
    const key = cellKey(coord);
    const cached = heuristicCache.get(key);
    if (cached !== undefined) return cached;
    let best = Number.POSITIVE_INFINITY;
    for (const goal of validGoals) {
      const distance = hexDistance(coord, goal);
      if (distance < best) best = distance;
    }
    const result = best === Number.POSITIVE_INFINITY ? 0 : best;
    heuristicCache.set(key, result);
    return result;
  };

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

  const open = new MinHeap(compareNodes);
  const bestG = new Map<string, number>();
  const parent = new Map<string, string>();
  const coords = new Map<string, AxialCoord>();
  const h0 = heuristic(start);
  bestG.set(startKey, 0);
  coords.set(startKey, { q: start.q, r: start.r });
  open.push({ key: startKey, coord: start, g: 0, h: h0, f: h0 });

  let expanded = 0;
  let goalKey: string | null = null;
  let goalCoord: AxialCoord | null = null;

  while (open.size > 0 && expanded < maxExpanded) {
    const current = open.pop();
    if (!current) break;
    const currentBest = bestG.get(current.key);
    if (currentBest === undefined || current.g > currentBest) continue;
    if (goalKeys.has(current.key)) {
      goalKey = current.key;
      goalCoord = current.coord;
      break;
    }
    expanded += 1;
    for (const neighbor of axialNeighbors(current.coord)) {
      if (!canTraverse(neighbor)) continue;
      if (noBacktrack && isBacktrack(current.coord, neighbor, options.side)) {
        continue;
      }
      const key = cellKey(neighbor);
      const tentative = current.g + 1;
      const previous = bestG.get(key);
      if (previous !== undefined && tentative >= previous) continue;
      bestG.set(key, tentative);
      parent.set(key, current.key);
      coords.set(key, { q: neighbor.q, r: neighbor.r });
      const h = heuristic(neighbor);
      open.push({
        key,
        coord: neighbor,
        g: tentative,
        h,
        f: tentative + h,
      });
    }
  }

  if (goalKey === null || goalCoord === null) {
    return Object.freeze({
      found: false,
      path: Object.freeze([]),
      goal: null,
      expanded,
      cost: 0,
    });
  }

  const reversed: AxialCoord[] = [];
  let cursor: string | undefined = goalKey;
  while (cursor !== undefined && cursor !== startKey) {
    const coord = coords.get(cursor);
    if (coord) {
      reversed.push({ q: coord.q, r: coord.r });
    }
    cursor = parent.get(cursor);
  }
  reversed.reverse();
  return Object.freeze({
    found: true,
    path: Object.freeze(reversed.map((coord) => Object.freeze(coord))),
    goal: Object.freeze({ q: goalCoord.q, r: goalCoord.r }),
    expanded,
    cost: bestG.get(goalKey) ?? 0,
  });
}
