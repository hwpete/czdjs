import mapData from "../../../assets/map/zhexia_huizhen_v0.1/zhexia_huizhen_v0.1.map.json" with { type: "json" };
import {
  HEX_COLS,
  HEX_ROWS,
  HEX_SIZE_PX,
  HEX_STEP_MILLI_PX,
  HEX_ROW_HEIGHT_PX,
  offsetToAxial,
  axialToOffset,
  axialNeighbors,
  mirrorOffset,
  isOffsetInGrid,
  type Side,
} from "../hex/index.ts";

export const ZHEXIA_MAP_ID = "zhexia_huizhen_v0.1" as const;
export const ZHEXIA_MAP_FROZEN_SHA256 =
  "e21ad7054f92133e001da7c2e16cec99038236ba2eb1a91c38f6f82204bde3f4" as const;

export type TerrainType = "plain" | "wall" | "gate" | "mountain";
export type Region =
  | "enemy_wall"
  | "enemy_deploy"
  | "lane"
  | "ally_deploy"
  | "ally_wall";

export interface CellCoord {
  readonly col: number;
  readonly row: number;
}

export interface MapCell {
  readonly col: number;
  readonly row: number;
  readonly terrain: TerrainType;
  readonly blocked: boolean;
  readonly region: Region;
  readonly entrySide: Side | null;
  readonly gateSide: Side | null;
}

export interface SideLayout {
  readonly side: Side;
  readonly wallRows: readonly number[];
  readonly deployRows: readonly number[];
  readonly gateCells: readonly CellCoord[];
  readonly entryCells: readonly CellCoord[];
  readonly entryCell: CellCoord;
}

export interface MapCheck {
  readonly id: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface MapValidationReport {
  readonly ok: boolean;
  readonly checks: readonly MapCheck[];
}

export interface TerrainRules {
  readonly terrainEffectsEnabled: false;
  readonly barricadeEnabled: false;
  readonly terrainMultiplier: 1;
  readonly impassable: readonly TerrainType[];
}

export interface WallFrontReport {
  readonly wallFrontCells: readonly CellCoord[];
  readonly flowGoalCells: readonly CellCoord[];
}

export interface ConnectivityReport {
  readonly allyReachable: number;
  readonly enemyReachable: number;
  readonly allyToEnemyWallFront: number;
  readonly enemyToAllyWallFront: number;
  readonly allyWallFrontTotal: number;
  readonly enemyWallFrontTotal: number;
  readonly allyMonotoneToEnemyWallFront: number;
  readonly enemyMonotoneToAllyWallFront: number;
}

export interface ZhexiaMap {
  readonly mapId: string;
  readonly version: string;
  readonly cols: number;
  readonly rows: number;
  readonly orientation: "pointy-top";
  readonly offset: "odd-r";
  readonly hexSizePx: number;
  readonly hexStepMilliPx: number;
  readonly rowStepPx: number;
  readonly viewportPx: readonly [number, number];
  readonly originPx: readonly [number, number];
  readonly terrainRules: TerrainRules;
  readonly layouts: Readonly<Record<Side, SideLayout>>;
  readonly cells: readonly MapCell[];
  cellAt(col: number, row: number): MapCell | null;
  terrainAt(col: number, row: number): TerrainType | null;
  isInGrid(col: number, row: number): boolean;
  isBlocked(col: number, row: number): boolean;
  isPassable(col: number, row: number): boolean;
  isEntryCell(col: number, row: number, side?: Side): boolean;
  isGateCell(col: number, row: number, side?: Side): boolean;
  isWallCell(col: number, row: number): boolean;
  isMountainCell(col: number, row: number): boolean;
  regionAt(col: number, row: number): Region | null;
  entryCell(side: Side): CellCoord;
  entryCells(side: Side): readonly CellCoord[];
  gateCells(side: Side): readonly CellCoord[];
  wallFront(side: Side): WallFrontReport;
  terrainMultiplierAt(col: number, row: number): number;
  passableCells(): readonly CellCoord[];
  lanePassableCells(): readonly CellCoord[];
  deployPassableCells(side?: Side): readonly CellCoord[];
  reachableFrom(start: CellCoord, options?: ReachOptions): readonly CellCoord[];
  connectivity(): ConnectivityReport;
  validate(): MapValidationReport;
}

export interface ReachOptions {
  readonly monotone?: "none" | "ally" | "enemy";
}

export interface MapLoadFailure {
  readonly ok: false;
  readonly message: string;
}

export interface MapLoadSuccess {
  readonly ok: true;
  readonly map: ZhexiaMap;
}

export type MapLoadResult = MapLoadSuccess | MapLoadFailure;

interface RawMapData {
  readonly format?: unknown;
  readonly version?: unknown;
  readonly name?: unknown;
  readonly map?: Record<string, unknown>;
  readonly walls?: Record<string, unknown>;
  readonly rules?: Record<string, unknown>;
  readonly cells?: unknown;
}

const TERRAINS = new Set<TerrainType>(["plain", "wall", "gate", "mountain"]);
const CELL_BY_KEY = (col: number, row: number): string => `${col},${row}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCoord(value: unknown): value is readonly [number, number] {
  if (!Array.isArray(value) || value.length < 2) return false;
  return (
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1])
  );
}

function parseRaw(raw: unknown): RawMapData {
  if (typeof raw === "string") {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      throw new Error("map data must be a JSON object");
    }
    return parsed as RawMapData;
  }
  if (!isRecord(raw)) {
    throw new Error("map data must be an object or JSON string");
  }
  return raw as RawMapData;
}

function regionOfRow(row: number): Region {
  if (row <= 1) return "enemy_wall";
  if (row <= 4) return "enemy_deploy";
  if (row <= 24) return "lane";
  if (row <= 27) return "ally_deploy";
  return "ally_wall";
}

function buildLayouts(walls: Record<string, unknown>): Record<Side, SideLayout> {
  const readSide = (side: Side): SideLayout => {
    const entry = walls[side];
    if (!isRecord(entry)) {
      throw new Error(`map walls.${side} is missing`);
    }
    const rows = entry.rows;
    const gates = entry.gates;
    const rawEntries = Array.isArray(entry.entries)
      ? entry.entries
      : isCoord(entry.entry)
        ? [entry.entry]
        : null;
    if (
      !Array.isArray(rows) ||
      rows.length !== 2 ||
      typeof rows[0] !== "number" ||
      typeof rows[1] !== "number"
    ) {
      throw new Error(`map walls.${side}.rows must be two row numbers`);
    }
    if (!Array.isArray(gates) || gates.length !== 4 || !gates.every(isCoord)) {
      throw new Error(`map walls.${side}.gates must be four coordinates`);
    }
    if (
      !Array.isArray(rawEntries) ||
      rawEntries.length === 0 ||
      !rawEntries.every(isCoord)
    ) {
      throw new Error(`map walls.${side}.entries must be coordinates`);
    }
    const wallRows = [rows[0], rows[1]] as const;
    const deployRows =
      side === "ally" ? ([25, 26, 27] as const) : ([2, 3, 4] as const);
    return Object.freeze({
      side,
      wallRows,
      deployRows,
      gateCells: Object.freeze(
        gates.map((coord) => Object.freeze({ col: coord[0], row: coord[1] })),
      ),
      entryCells: Object.freeze(
        rawEntries.map((coord) => Object.freeze({ col: coord[0], row: coord[1] })),
      ),
      entryCell: Object.freeze({ col: rawEntries[0][0], row: rawEntries[0][1] }),
    });
  };
  return Object.freeze({ ally: readSide("ally"), enemy: readSide("enemy") });
}

function createMapFromRaw(raw: RawMapData): ZhexiaMap {
  const header = raw.map;
  if (!isRecord(header)) {
    throw new Error("map header is missing");
  }
  const cols = header.cols;
  const rows = header.rows;
  if (cols !== HEX_COLS || rows !== HEX_ROWS) {
    throw new Error(`map size must be ${HEX_COLS}x${HEX_ROWS}`);
  }
  if (header.orientation !== "pointy-top" || header.offset !== "odd-r") {
    throw new Error("map must be pointy-top odd-r");
  }
  if (
    header.side !== HEX_SIZE_PX ||
    header.hexRadius !== HEX_SIZE_PX ||
    header.hexHeight !== HEX_ROW_HEIGHT_PX * 4 / 3 ||
    header.rowStep !== HEX_ROW_HEIGHT_PX ||
    Math.round(Number(header.hexWidth) * 1000) !== HEX_STEP_MILLI_PX
  ) {
    throw new Error("map hex geometry does not match C-01 constants");
  }
  if (!Array.isArray(raw.cells)) {
    throw new Error("map cells must be an array");
  }
  if (!isRecord(raw.walls)) {
    throw new Error("map walls are missing");
  }
  const layouts = buildLayouts(raw.walls);

  const terrainByKey = new Map<string, TerrainType>();
  for (const entry of raw.cells) {
    if (
      !Array.isArray(entry) ||
      entry.length < 3 ||
      typeof entry[0] !== "number" ||
      typeof entry[1] !== "number" ||
      typeof entry[2] !== "string"
    ) {
      throw new Error("map cell entry must be [col, row, terrain]");
    }
    const [col, row, terrain] = entry as [number, number, string];
    if (!isOffsetInGrid(col, row)) {
      throw new Error(`map cell out of bounds: ${col},${row}`);
    }
    if (!TERRAINS.has(terrain as TerrainType)) {
      throw new Error(`unknown terrain at ${col},${row}: ${terrain}`);
    }
    if (terrain === "plain") {
      throw new Error(`explicit plain cell is not allowed: ${col},${row}`);
    }
    const key = CELL_BY_KEY(col, row);
    if (terrainByKey.has(key)) {
      throw new Error(`duplicate map cell: ${col},${row}`);
    }
    terrainByKey.set(key, terrain as TerrainType);
  }

  const cellByKey = new Map<string, MapCell>();
  const cells: MapCell[] = [];
  const gateSideByKey = new Map<string, Side>();
  for (const side of ["ally", "enemy"] as const) {
    for (const gate of layouts[side].gateCells) {
      gateSideByKey.set(CELL_BY_KEY(gate.col, gate.row), side);
    }
  }
  const entrySideByKey = new Map<string, Side>();
  for (const side of ["ally", "enemy"] as const) {
    for (const entry of layouts[side].entryCells) {
      entrySideByKey.set(CELL_BY_KEY(entry.col, entry.row), side);
    }
  }

  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      const key = CELL_BY_KEY(col, row);
      const terrain = terrainByKey.get(key) ?? "plain";
      const blocked = terrain === "wall" || terrain === "mountain";
      const cell: MapCell = Object.freeze({
        col,
        row,
        terrain,
        blocked,
        region: regionOfRow(row),
        entrySide: entrySideByKey.get(key) ?? null,
        gateSide: terrain === "gate" ? (gateSideByKey.get(key) ?? null) : null,
      });
      cells.push(cell);
      cellByKey.set(key, cell);
    }
  }

  const terrainRules: TerrainRules = Object.freeze({
    terrainEffectsEnabled: false,
    barricadeEnabled: false,
    terrainMultiplier: 1,
    impassable: Object.freeze(["mountain"] as const),
  });

  const cellAt = (col: number, row: number): MapCell | null => {
    if (!isOffsetInGrid(col, row)) return null;
    return cellByKey.get(CELL_BY_KEY(col, row)) ?? null;
  };

  const isBlocked = (col: number, row: number): boolean => {
    const cell = cellAt(col, row);
    return cell === null || cell.blocked;
  };

  let passableCellCache: readonly CellCoord[] | null = null;
  const passableCells = (): readonly CellCoord[] => {
    if (passableCellCache === null) {
      passableCellCache = Object.freeze(
        cells
          .filter((cell) => !cell.blocked)
          .map((cell) => Object.freeze({ col: cell.col, row: cell.row })),
      );
    }
    return passableCellCache;
  };

  const wallColumnsFor = (wallSide: Side): ReadonlySet<number> => {
    const wallRows = layouts[wallSide].wallRows;
    const cols = new Set<number>();
    for (const row of wallRows) {
      for (let col = 0; col < HEX_COLS; col += 1) {
        const terrain = cellByKey.get(CELL_BY_KEY(col, row))?.terrain;
        if (terrain === "wall" || terrain === "gate") cols.add(col);
      }
    }
    return cols;
  };
  const allyWallColumns = wallColumnsFor("ally");
  const enemyWallColumns = wallColumnsFor("enemy");

  const wallFront = (side: Side): WallFrontReport => {
    const targetSide: Side = side === "ally" ? "enemy" : "ally";
    const row = targetSide === "enemy" ? 2 : 27;
    const wallCols =
      targetSide === "enemy" ? enemyWallColumns : allyWallColumns;
    const wallFrontCells: CellCoord[] = [];
    for (let col = 0; col < HEX_COLS; col += 1) {
      if (!wallCols.has(col)) continue;
      if (!isBlocked(col, row)) {
        wallFrontCells.push(Object.freeze({ col, row }));
      }
    }
    const flowGoalCells = wallFrontCells.slice();
    return Object.freeze({
      wallFrontCells: Object.freeze(wallFrontCells),
      flowGoalCells: Object.freeze(flowGoalCells),
    });
  };

  const reachableFrom = (
    start: CellCoord,
    options: ReachOptions = {},
  ): readonly CellCoord[] => {
    if (isBlocked(start.col, start.row)) return [];
    const monotone = options.monotone ?? "none";
    const seen = new Set<string>([CELL_BY_KEY(start.col, start.row)]);
    const queue: CellCoord[] = [start];
    const result: CellCoord[] = [];
    while (queue.length > 0) {
      const current = queue.shift() as CellCoord;
      result.push(current);
      const axial = offsetToAxial(current.col, current.row);
      for (const neighbor of axialNeighbors(axial)) {
        const offset = axialToOffset(neighbor);
        if (!isOffsetInGrid(offset.col, offset.row)) continue;
        if (isBlocked(offset.col, offset.row)) continue;
        if (monotone === "ally" && offset.row > current.row) continue;
        if (monotone === "enemy" && offset.row < current.row) continue;
        const key = CELL_BY_KEY(offset.col, offset.row);
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push(Object.freeze({ col: offset.col, row: offset.row }));
      }
    }
    return result;
  };

  const connectivity = (): ConnectivityReport => {
    const unionReach = (
      starts: readonly CellCoord[],
      options?: ReachOptions,
    ): CellCoord[] => {
      const merged = new Map<string, CellCoord>();
      for (const start of starts) {
        for (const cell of reachableFrom(start, options)) {
          merged.set(CELL_BY_KEY(cell.col, cell.row), cell);
        }
      }
      return [...merged.values()];
    };
    const allyReach = unionReach(layouts.ally.entryCells);
    const enemyReach = unionReach(layouts.enemy.entryCells);
    const allyReachKeys = new Set(allyReach.map((c) => CELL_BY_KEY(c.col, c.row)));
    const enemyReachKeys = new Set(enemyReach.map((c) => CELL_BY_KEY(c.col, c.row)));
    const enemyFront = wallFront("ally").wallFrontCells;
    const allyFront = wallFront("enemy").wallFrontCells;
    const allyMonotone = new Set(
      unionReach(layouts.ally.entryCells, { monotone: "ally" }).map((c) =>
        CELL_BY_KEY(c.col, c.row),
      ),
    );
    const enemyMonotone = new Set(
      unionReach(layouts.enemy.entryCells, { monotone: "enemy" }).map((c) =>
        CELL_BY_KEY(c.col, c.row),
      ),
    );
    return Object.freeze({
      allyReachable: allyReach.length,
      enemyReachable: enemyReach.length,
      allyToEnemyWallFront: enemyFront.filter((c) => allyReachKeys.has(CELL_BY_KEY(c.col, c.row))).length,
      enemyToAllyWallFront: allyFront.filter((c) => enemyReachKeys.has(CELL_BY_KEY(c.col, c.row))).length,
      allyWallFrontTotal: enemyFront.length,
      enemyWallFrontTotal: allyFront.length,
      allyMonotoneToEnemyWallFront: enemyFront.filter((c) => allyMonotone.has(CELL_BY_KEY(c.col, c.row))).length,
      enemyMonotoneToAllyWallFront: allyFront.filter((c) => enemyMonotone.has(CELL_BY_KEY(c.col, c.row))).length,
    });
  };

  let laneCellCache: readonly CellCoord[] | null = null;
  const deployCellCache: {
    ally: readonly CellCoord[] | null;
    enemy: readonly CellCoord[] | null;
    all: readonly CellCoord[] | null;
  } = { ally: null, enemy: null, all: null };

  const map: ZhexiaMap = {
    mapId: ZHEXIA_MAP_ID,
    version: typeof raw.version === "string" ? raw.version : "0.2",
    cols: HEX_COLS,
    rows: HEX_ROWS,
    orientation: "pointy-top",
    offset: "odd-r",
    hexSizePx: HEX_SIZE_PX,
    hexStepMilliPx: HEX_STEP_MILLI_PX,
    rowStepPx: HEX_ROW_HEIGHT_PX,
    viewportPx: Object.freeze([720, 960] as const),
    originPx: Object.freeze([56.0251, 88.5] as const),
    terrainRules,
    layouts,
    cells: Object.freeze(cells),
    cellAt,
    terrainAt(col, row) {
      return cellAt(col, row)?.terrain ?? null;
    },
    isInGrid(col, row) {
      return isOffsetInGrid(col, row);
    },
    isBlocked,
    isPassable(col, row) {
      return !isBlocked(col, row);
    },
    isEntryCell(col, row, side) {
      const cell = cellAt(col, row);
      if (cell === null || cell.entrySide === null) return false;
      return side === undefined || cell.entrySide === side;
    },
    isGateCell(col, row, side) {
      const cell = cellAt(col, row);
      if (cell === null || cell.terrain !== "gate") return false;
      return side === undefined || cell.gateSide === side;
    },
    isWallCell(col, row) {
      const cell = cellAt(col, row);
      return cell !== null && (cell.terrain === "wall" || cell.terrain === "gate");
    },
    isMountainCell(col, row) {
      return cellAt(col, row)?.terrain === "mountain";
    },
    regionAt(col, row) {
      return cellAt(col, row)?.region ?? null;
    },
    entryCell(side) {
      return layouts[side].entryCell;
    },
    entryCells(side) {
      return layouts[side].entryCells;
    },
    gateCells(side) {
      return layouts[side].gateCells;
    },
    wallFront,
    terrainMultiplierAt(col, row) {
      if (isBlocked(col, row)) return 1;
      return terrainRules.terrainMultiplier;
    },
    passableCells,
    lanePassableCells() {
      laneCellCache ??= Object.freeze(
        passableCells().filter((coord) => regionOfRow(coord.row) === "lane"),
      );
      return laneCellCache;
    },
    deployPassableCells(side) {
      const key = side ?? "all";
      const cached = deployCellCache[key];
      if (cached !== null) return cached;
      const result = Object.freeze(
        passableCells().filter((coord) => {
          const region = regionOfRow(coord.row);
          if (side === "ally") return region === "ally_deploy";
          if (side === "enemy") return region === "enemy_deploy";
          return region === "ally_deploy" || region === "enemy_deploy";
        }),
      );
      deployCellCache[key] = result;
      return result;
    },
    reachableFrom,
    connectivity,
    validate() {
      return validateZhexiaMap(map, raw);
    },
  };

  return map;
}

function check(
  id: string,
  passed: boolean,
  detail: string,
): MapCheck {
  return Object.freeze({ id, passed, detail });
}

function validateZhexiaMap(map: ZhexiaMap, raw?: RawMapData): MapValidationReport {
  const checks: MapCheck[] = [];
  const header = raw?.map;
  checks.push(
    check(
      "MAP-01-grid",
      map.cols === 20 &&
        map.rows === 30 &&
        map.cells.length === 600 &&
        map.cells.every((cell) => isOffsetInGrid(cell.col, cell.row)) &&
        map.orientation === "pointy-top" &&
        map.offset === "odd-r",
      `20x30 pointy-top odd-r, ${map.cells.length} logical cells`,
    ),
  );

  const terrainCount = (terrain: TerrainType): number =>
    map.cells.filter((cell) => cell.terrain === terrain).length;
  const wall = terrainCount("wall");
  const gate = terrainCount("gate");
  const mountain = terrainCount("mountain");
  const plain = terrainCount("plain");
  const passable = map.passableCells().length;
  const blocked = map.cells.length - passable;
  const lanePassable = map.lanePassableCells().length;
  const allyDeployPassable = map.deployPassableCells("ally").length;
  const enemyDeployPassable = map.deployPassableCells("enemy").length;
  const deployPassable = map.deployPassableCells().length;

  checks.push(
    check(
      "MAP-01-rows",
      map.regionAt(0, 0) === "enemy_wall" &&
        map.regionAt(0, 1) === "enemy_wall" &&
        map.regionAt(0, 2) === "enemy_deploy" &&
        map.regionAt(0, 4) === "enemy_deploy" &&
        map.regionAt(0, 5) === "lane" &&
        map.regionAt(0, 24) === "lane" &&
        map.regionAt(0, 25) === "ally_deploy" &&
        map.regionAt(0, 27) === "ally_deploy" &&
        map.regionAt(0, 28) === "ally_wall" &&
        map.regionAt(0, 29) === "ally_wall" &&
        map.layouts.ally.wallRows.join(",") === "28,29" &&
        map.layouts.enemy.wallRows.join(",") === "0,1" &&
        map.layouts.ally.deployRows.join(",") === "25,26,27" &&
        map.layouts.enemy.deployRows.join(",") === "2,3,4",
      "walls 2 rows each, deploy 3 rows each, lane 20 rows",
    ),
  );

  let symmetryOk = true;
  for (const cell of map.cells) {
    const mirror = mirrorOffset(cell.col, cell.row);
    const other = map.cellAt(mirror.col, mirror.row);
    if (other === null || other.terrain !== cell.terrain) {
      symmetryOk = false;
      break;
    }
  }
  checks.push(
    check(
      "MAP-02-mountain",
      mountain === 120 &&
        symmetryOk &&
        map.cells
          .filter((cell) => cell.terrain === "mountain")
          .every((cell) => map.isBlocked(cell.col, cell.row)),
      `${mountain} mirrored mountain cells are blocked and symmetric under (19-col,29-row)`,
    ),
  );

  const rules = raw?.rules;
  const terrainEffects =
    isRecord(rules) && isRecord(rules.terrainEffects)
      ? Object.keys(rules.terrainEffects).length
      : -1;
  const impassable =
    isRecord(rules) && Array.isArray(rules.impassable)
      ? rules.impassable.join(",")
      : "";
  const barricadeKeys =
    raw === undefined
      ? []
      : JSON.stringify(raw).match(/barricade/gi) ?? [];
  checks.push(
    check(
      "MAP-03-terrain",
      map.terrainRules.terrainEffectsEnabled === false &&
        map.terrainRules.barricadeEnabled === false &&
        map.terrainRules.terrainMultiplier === 1 &&
        terrainEffects === 0 &&
        impassable === "mountain" &&
        barricadeKeys.length === 0 &&
        map.cells.every((cell) => map.terrainMultiplierAt(cell.col, cell.row) === 1),
      "terrain multiplier always 1, no terrain effects, no barricade data",
    ),
  );

  const gateOk =
    map.isGateCell(9, 28, "ally") &&
    map.isGateCell(8, 28, "ally") &&
    map.isGateCell(10, 28, "ally") &&
    map.isGateCell(7, 28, "ally") &&
    map.isGateCell(10, 1, "enemy") &&
    map.isGateCell(11, 1, "enemy") &&
    map.isGateCell(9, 1, "enemy") &&
    map.isGateCell(12, 1, "enemy") &&
    gate === 8 &&
    map.gateCells("ally").length === 4 &&
    map.gateCells("enemy").length === 4 &&
    map.gateCells("ally").every((c) => !map.isBlocked(c.col, c.row)) &&
    map.gateCells("enemy").every((c) => !map.isBlocked(c.col, c.row)) &&
    map.gateCells("ally").every((c) => map.isEntryCell(c.col, c.row, "ally")) &&
    map.gateCells("enemy").every((c) => map.isEntryCell(c.col, c.row, "enemy")) &&
    map.passableCells().filter((c) => map.isEntryCell(c.col, c.row)).length === 8 &&
    map.cells.filter((cell) => cell.entrySide !== null).length === 8 &&
    !map.isBlocked(9, 28) &&
    !map.isBlocked(10, 1) &&
    map.cells
      .filter((cell) => cell.region === "ally_wall" || cell.region === "enemy_wall")
      .filter((cell) => cell.terrain === "wall")
      .every((cell) => cell.blocked) &&
    wall === 32 &&
    wall + gate === 40;
  checks.push(check("MAP-06-gates", gateOk, "8 passable gate/entry cells (4 per side), 32 blocked wall cells"));

  const oobChecks = [
    map.isInGrid(-1, 0) === false,
    map.isInGrid(20, 0) === false,
    map.isInGrid(0, -1) === false,
    map.isInGrid(0, 30) === false,
    map.isInGrid(0.5, 0) === false,
    map.isBlocked(-1, 0) === true,
    map.isBlocked(20, 0) === true,
    map.isBlocked(0, -1) === true,
    map.isBlocked(0, 30) === true,
    map.isPassable(20, 29) === false,
    map.terrainAt(-1, 0) === null,
    map.cellAt(20, 30) === null,
  ];
  checks.push(
    check(
      "MAP-07-bounds",
      oobChecks.every(Boolean),
      "out-of-grid coordinates are non-cells and blocked for pathfinding",
    ),
  );

  const connectivity = map.connectivity();
  const connectivityOk =
    connectivity.allyReachable === 448 &&
    connectivity.enemyReachable === 448 &&
    connectivity.allyToEnemyWallFront === 10 &&
    connectivity.enemyToAllyWallFront === 10 &&
    connectivity.allyWallFrontTotal === 10 &&
    connectivity.enemyWallFrontTotal === 10 &&
    connectivity.allyMonotoneToEnemyWallFront === 10 &&
    connectivity.enemyMonotoneToAllyWallFront === 10;
  checks.push(
    check(
      "CONNECTIVITY",
      connectivityOk,
      `ally ${connectivity.allyReachable}/448, enemy ${connectivity.enemyReachable}/448, wall front ally->enemy ${connectivity.allyToEnemyWallFront}/${connectivity.allyWallFrontTotal}, enemy->ally ${connectivity.enemyToAllyWallFront}/${connectivity.enemyWallFrontTotal}, monotone ${connectivity.allyMonotoneToEnemyWallFront}/10 & ${connectivity.enemyMonotoneToAllyWallFront}/10`,
    ),
  );

  checks.push(
    check(
      "MAP-09-counts",
      wall === 32 &&
        gate === 8 &&
        mountain === 120 &&
        plain === 440 &&
        blocked === 152 &&
        passable === 448 &&
        lanePassable === 320 &&
        deployPassable === 120 &&
        allyDeployPassable === 60 &&
        enemyDeployPassable === 60 &&
        Math.abs(100 / lanePassable - 0.3125) < 1e-12 &&
        Math.abs(120 / lanePassable - 0.375) < 1e-12,
      `600-32wall-120mountain=448 passable (incl 8 gates), lane 320, deploy ${deployPassable} (60/side), 100/320=31.25%, 120/320=37.5%`,
    ),
  );

  const headerKeysOk =
    header === undefined ||
    (header.cols === 20 &&
      header.rows === 30 &&
      header.orientation === "pointy-top" &&
      header.offset === "odd-r");
  checks.push(
    check(
      "HEADER",
      headerKeysOk && map.mapId === ZHEXIA_MAP_ID,
      `map_id=${map.mapId}`,
    ),
  );

  return Object.freeze({
    ok: checks.every((item) => item.passed),
    checks: Object.freeze(checks),
  });
}

export function parseMapData(raw: unknown): MapLoadResult {
  try {
    const parsed = parseRaw(raw);
    const map = createMapFromRaw(parsed);
    const report = validateZhexiaMap(map, parsed);
    if (!report.ok) {
      const failed = report.checks
        .filter((item) => !item.passed)
        .map((item) => `${item.id}: ${item.detail}`)
        .join(" | ");
      return { ok: false, message: `map validation failed: ${failed}` };
    }
    return { ok: true, map };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function createDefaultMap(): ZhexiaMap {
  const loaded = parseMapData(mapData);
  if (!loaded.ok) {
    throw new Error(`bundled zhexia map is invalid: ${loaded.message}`);
  }
  return loaded.map;
}

export const zhexiaMap: ZhexiaMap = createDefaultMap();
export const defaultMapData: unknown = Object.freeze(mapData);
