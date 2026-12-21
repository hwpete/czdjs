import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ZHEXIA_MAP_FROZEN_SHA256,
  ZHEXIA_MAP_ID,
  defaultMapData,
  parseMapData,
  zhexiaMap,
} from "../src/core/map/index.ts";
import {
  HEX_COLS,
  HEX_ROWS,
  HEX_SIZE_PX,
  HEX_STEP_MILLI_PX,
  HEX_ROW_HEIGHT_PX,
  mirrorOffset,
  offsetToAxial,
  axialToOffset,
  axialNeighbors,
} from "../src/core/hex/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const MAP_ASSET_PATH = path.join(
  ROOT,
  "assets",
  "map",
  "zhexia_huizhen_v0.1",
  "zhexia_huizhen_v0.1.map.json",
);

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(ROOT, relativePath), "utf8"));
}

test("C-02 bundled map matches frozen D-02 map JSON digest and config tables", async () => {
  const bytes = await readFile(MAP_ASSET_PATH);
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert.equal(digest, ZHEXIA_MAP_FROZEN_SHA256);

  const hexGridRows = await readJson("config/generated/tables/hex_grid.json");
  const hexGrid = new Map(hexGridRows.map((row) => [row.key, row.value]));
  const mapRows = await readJson("config/generated/tables/map.json");
  const mapParams = new Map(mapRows.map((row) => [row.key, row.value]));

  assert.equal(zhexiaMap.mapId, ZHEXIA_MAP_ID);
  assert.equal(zhexiaMap.mapId, mapParams.get("map_id"));
  assert.equal(zhexiaMap.cols, HEX_COLS);
  assert.equal(zhexiaMap.rows, HEX_ROWS);
  assert.equal(zhexiaMap.cols, hexGrid.get("hex_cols"));
  assert.equal(zhexiaMap.rows, hexGrid.get("hex_rows"));
  assert.equal(zhexiaMap.hexSizePx, HEX_SIZE_PX);
  assert.equal(zhexiaMap.hexSizePx, hexGrid.get("hex_size_px"));
  assert.equal(zhexiaMap.hexStepMilliPx, HEX_STEP_MILLI_PX);
  assert.equal(zhexiaMap.hexStepMilliPx, hexGrid.get("hex_step_px"));
  assert.equal(zhexiaMap.rowStepPx, HEX_ROW_HEIGHT_PX);
  assert.equal(zhexiaMap.rowStepPx, hexGrid.get("hex_row_height_px"));
  assert.deepEqual(zhexiaMap.viewportPx, [720, 960]);
  assert.deepEqual(zhexiaMap.originPx, [56.0251, 88.5]);
  assert.deepEqual(zhexiaMap.terrainRules, {
    terrainEffectsEnabled: false,
    barricadeEnabled: false,
    terrainMultiplier: 1,
    impassable: ["mountain"],
  });
  assert.equal(mapParams.get("terrain_effects_enabled"), false);
  assert.equal(mapParams.get("barricade_enabled"), false);
  assert.equal(mapParams.get("terrain_template_random"), false);

  const parsed = parseMapData(defaultMapData);
  assert.equal(parsed.ok, true);
});

test("TC-MAP-01 fixed 20x30 pointy-top odd-r map with row bands and 600 cells", () => {
  const map = zhexiaMap;
  assert.equal(map.cols, 20);
  assert.equal(map.rows, 30);
  assert.equal(map.orientation, "pointy-top");
  assert.equal(map.offset, "odd-r");
  assert.equal(map.cells.length, 600);
  assert.deepEqual(map.layouts.ally.wallRows, [28, 29]);
  assert.deepEqual(map.layouts.enemy.wallRows, [0, 1]);
  assert.deepEqual(map.layouts.ally.deployRows, [25, 26, 27]);
  assert.deepEqual(map.layouts.enemy.deployRows, [2, 3, 4]);

  for (let row = 0; row < 30; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const cell = map.cellAt(col, row);
      assert.ok(cell, `cell ${col},${row}`);
      assert.equal(cell.col, col);
      assert.equal(cell.row, row);
      const expectedRegion =
        row <= 1
          ? "enemy_wall"
          : row <= 4
            ? "enemy_deploy"
            : row <= 24
              ? "lane"
              : row <= 27
                ? "ally_deploy"
                : "ally_wall";
      assert.equal(cell.region, expectedRegion);
    }
  }
  assert.equal(map.cells.filter((cell) => cell.region === "lane").length, 400);
  assert.equal(
    map.cells.filter((cell) => cell.region === "enemy_deploy").length,
    60,
  );
  assert.equal(
    map.cells.filter((cell) => cell.region === "ally_deploy").length,
    60,
  );
  assert.equal(
    map.cells.filter((cell) => cell.region === "enemy_wall").length +
      map.cells.filter((cell) => cell.region === "ally_wall").length,
    80,
  );

  const report = map.validate();
  assert.equal(report.ok, true, JSON.stringify(report.checks, null, 2));
  assert.equal(
    report.checks.every((item) => item.passed),
    true,
  );
});

test("TC-MAP-02 120 mirrored mountain cells are blocked", () => {
  const mountains = zhexiaMap.cells.filter(
    (cell) => cell.terrain === "mountain",
  );
  assert.equal(mountains.length, 120);
  assert.equal(zhexiaMap.terrainRules.impassable.includes("mountain"), true);

  const mountainKeys = new Set(
    mountains.map((cell) => `${cell.col},${cell.row}`),
  );
  for (const cell of mountains) {
    const mirror = mirrorOffset(cell.col, cell.row);
    assert.equal(mountainKeys.has(`${mirror.col},${mirror.row}`), true);
    assert.equal(zhexiaMap.isBlocked(cell.col, cell.row), true);
    assert.equal(zhexiaMap.isPassable(cell.col, cell.row), false);
    assert.equal(zhexiaMap.isMountainCell(cell.col, cell.row), true);
  }
});

test("TC-MAP-03 first release disables terrain effects and barricades", () => {
  assert.equal(zhexiaMap.terrainRules.terrainEffectsEnabled, false);
  assert.equal(zhexiaMap.terrainRules.barricadeEnabled, false);
  assert.equal(zhexiaMap.terrainRules.terrainMultiplier, 1);
  for (const cell of zhexiaMap.cells) {
    assert.equal(zhexiaMap.terrainMultiplierAt(cell.col, cell.row), 1);
  }
  assert.equal(JSON.stringify(defaultMapData).toLowerCase().includes("barricade"), false);
});

test("TC-MAP-06 gates are visual/blocked and three shared entry cells exist per side", () => {
  const map = zhexiaMap;
  assert.deepEqual(
    map.gateCells("ally").map((c) => [c.col, c.row]),
    [
      [9, 29],
      [10, 28],
    ],
  );
  assert.deepEqual(
    map.gateCells("enemy").map((c) => [c.col, c.row]),
    [
      [9, 1],
      [10, 0],
    ],
  );
  assert.deepEqual(map.entryCell("ally"), { col: 8, row: 27 });
  assert.deepEqual(map.entryCell("enemy"), { col: 9, row: 2 });
  assert.deepEqual(
    map.entryCells("ally").map((c) => [c.col, c.row]),
    [[8, 27], [9, 27], [10, 27]],
  );
  assert.deepEqual(
    map.entryCells("enemy").map((c) => [c.col, c.row]),
    [[9, 2], [10, 2], [11, 2]],
  );

  assert.equal(map.cells.filter((cell) => cell.terrain === "gate").length, 4);
  assert.equal(map.cells.filter((cell) => cell.terrain === "wall").length, 36);
  assert.equal(map.cells.filter((cell) => cell.entrySide !== null).length, 6);

  for (const side of ["ally", "enemy"]) {
    for (const gate of map.gateCells(side)) {
      assert.equal(map.isGateCell(gate.col, gate.row, side), true);
      assert.equal(map.isBlocked(gate.col, gate.row), true);
      assert.equal(map.isPassable(gate.col, gate.row), false);
      assert.equal(map.isEntryCell(gate.col, gate.row), false);
      assert.equal(map.cellAt(gate.col, gate.row).region.endsWith("_wall"), true);
    }
    const entry = map.entryCell(side);
    assert.equal(map.isEntryCell(entry.col, entry.row, side), true);
    assert.equal(map.isBlocked(entry.col, entry.row), false);
    assert.equal(map.isPassable(entry.col, entry.row), true);
  }

  for (const cell of map.cells) {
    if (cell.region === "ally_wall" || cell.region === "enemy_wall") {
      assert.equal(cell.blocked, true, `wall row cell ${cell.col},${cell.row}`);
      if (cell.col >= 5 && cell.col <= 14) {
        assert.equal(map.isWallCell(cell.col, cell.row), true);
      } else {
        assert.equal(cell.terrain, "mountain");
      }
    }
    if (cell.region === "lane" || cell.region.endsWith("_deploy")) {
      assert.equal(
        map.isBlocked(cell.col, cell.row),
        cell.terrain === "mountain",
      );
    }
  }

  assert.deepEqual(
    map.wallFront("ally").wallFrontCells.map((c) => c.row).every((r) => r === 2),
    true,
  );
  assert.equal(map.wallFront("ally").wallFrontCells.length, 10);
  assert.equal(map.wallFront("ally").flowGoalCells.length, 7);
  assert.equal(
    map
      .wallFront("ally")
      .wallFrontCells.every((c) => c.col >= 5 && c.col <= 14),
    true,
  );
  for (const entry of map.entryCells("enemy")) {
    assert.equal(
      map.wallFront("ally").flowGoalCells.some(
        (c) => c.col === entry.col && c.row === entry.row,
      ),
      false,
    );
  }
  assert.equal(map.wallFront("enemy").wallFrontCells.length, 10);
  assert.equal(map.wallFront("enemy").flowGoalCells.length, 7);
  for (const entry of map.entryCells("ally")) {
    assert.equal(
      map.wallFront("enemy").flowGoalCells.some(
        (c) => c.col === entry.col && c.row === entry.row,
      ),
      false,
    );
  }
});

test("TC-MAP-07 out-of-grid coordinates are non-cells and blocked", () => {
  const map = zhexiaMap;
  for (const [col, row] of [
    [-1, 0],
    [20, 0],
    [0, -1],
    [0, 30],
    [20, 30],
    [-5, -5],
    [0.5, 1],
    [1, 2.5],
  ]) {
    assert.equal(map.isInGrid(col, row), false, `${col},${row}`);
    assert.equal(map.cellAt(col, row), null);
    assert.equal(map.terrainAt(col, row), null);
    assert.equal(map.isBlocked(col, row), true);
    assert.equal(map.isPassable(col, row), false);
    assert.equal(map.regionAt(col, row), null);
  }
  assert.equal(map.reachableFrom({ col: -1, row: 0 }).length, 0);
  assert.equal(map.reachableFrom({ col: 20, row: 29 }).length, 0);
});

test("TC-MAP-08 320 lane hexes support 100/120 units without blocking deploy/entry", () => {
  const map = zhexiaMap;
  const lane = map.lanePassableCells();
  assert.equal(lane.length, 320);
  const passable = map.passableCells();
  assert.equal(passable.length, 440);
  assert.deepEqual(map.deployPassableCells("ally").length, 60);
  assert.deepEqual(map.deployPassableCells("enemy").length, 60);
  assert.deepEqual(map.deployPassableCells().length, 120);

  for (const unitCount of [100, 120]) {
    const occupied = new Set();
    const deploy = map.deployPassableCells();
    const chosen = [];
    for (const cell of deploy) {
      if (chosen.length >= unitCount) break;
      chosen.push(cell);
      occupied.add(`${cell.col},${cell.row}`);
    }
    if (chosen.length < unitCount) {
      for (const cell of lane) {
        if (chosen.length >= unitCount) break;
        const key = `${cell.col},${cell.row}`;
        if (occupied.has(key)) continue;
        chosen.push(cell);
        occupied.add(key);
      }
    }
    assert.equal(chosen.length, unitCount);
    assert.equal(occupied.size, unitCount);
    for (const cell of chosen) {
      assert.equal(map.isPassable(cell.col, cell.row), true);
      assert.equal(map.isBlocked(cell.col, cell.row), false);
    }
    for (const side of ["ally", "enemy"]) {
      const entry = map.entryCell(side);
      assert.equal(map.isPassable(entry.col, entry.row), true);
      assert.equal(map.isBlocked(entry.col, entry.row), false);
    }
    const connectivity = map.connectivity();
    assert.equal(connectivity.allyReachable, 440);
    assert.equal(connectivity.enemyReachable, 440);
    assert.equal(connectivity.allyToEnemyWallFront, 10);
    assert.equal(connectivity.enemyToAllyWallFront, 10);
  }
});

test("TC-MAP-09 counts: 600-40wall-120mountain=440 passable, lane 320, ratios", () => {
  const map = zhexiaMap;
  const count = (terrain) =>
    map.cells.filter((cell) => cell.terrain === terrain).length;
  assert.equal(count("wall") + count("gate"), 40);
  assert.equal(count("mountain"), 120);
  assert.equal(count("plain"), 440);
  assert.equal(map.passableCells().length, 440);
  assert.equal(map.lanePassableCells().length, 320);
  assert.equal(map.deployPassableCells().length, 120);
  assert.equal(map.cells.filter((cell) => cell.blocked).length, 160);
  assert.equal(100 / 320, 0.3125);
  assert.equal(120 / 320, 0.375);
});

test("connectivity: all entries reach all 440 passable cells and all 10 enemy wall-front cells", () => {
  const map = zhexiaMap;
  const report = map.connectivity();
  assert.deepEqual(
    {
      allyReachable: report.allyReachable,
      enemyReachable: report.enemyReachable,
      allyToEnemyWallFront: report.allyToEnemyWallFront,
      enemyToAllyWallFront: report.enemyToAllyWallFront,
      allyWallFrontTotal: report.allyWallFrontTotal,
      enemyWallFrontTotal: report.enemyWallFrontTotal,
      allyMonotoneToEnemyWallFront: report.allyMonotoneToEnemyWallFront,
      enemyMonotoneToAllyWallFront: report.enemyMonotoneToAllyWallFront,
    },
    {
      allyReachable: 440,
      enemyReachable: 440,
      allyToEnemyWallFront: 10,
      enemyToAllyWallFront: 10,
      allyWallFrontTotal: 10,
      enemyWallFrontTotal: 10,
      allyMonotoneToEnemyWallFront: 10,
      enemyMonotoneToAllyWallFront: 10,
    },
  );

  const allySet = new Set(
    map.reachableFrom(map.entryCell("ally")).map((c) => `${c.col},${c.row}`),
  );
  const enemySet = new Set(
    map.reachableFrom(map.entryCell("enemy")).map((c) => `${c.col},${c.row}`),
  );
  assert.equal(allySet.size, 440);
  assert.equal(enemySet.size, 440);
  for (const key of allySet) assert.equal(enemySet.has(key), true);

  const sample = { col: 5, row: 15 };
  const distances = [];
  const visited = new Set([`${sample.col},${sample.row}`]);
  const queue = [[sample, 0]];
  while (queue.length > 0) {
    const [current, dist] = queue.shift();
    distances.push(dist);
    const axial = offsetToAxial(current.col, current.row);
    for (const neighbor of axialNeighbors(axial)) {
      const offset = axialToOffset(neighbor);
      if (!map.isPassable(offset.col, offset.row)) continue;
      const key = `${offset.col},${offset.row}`;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push([{ col: offset.col, row: offset.row }, dist + 1]);
    }
  }
  assert.equal(distances.length, 440);
});

test("parseMapData rejects malformed or tampered map data", () => {
  const clone = () => JSON.parse(JSON.stringify(defaultMapData));

  assert.equal(parseMapData("not json").ok, false);
  assert.equal(parseMapData(null).ok, false);

  const wrongSize = clone();
  wrongSize.map.cols = 21;
  assert.equal(parseMapData(wrongSize).ok, false);

  const wrongScale = clone();
  wrongScale.map.hexRadius = 20;
  assert.equal(parseMapData(wrongScale).ok, false);

  const outOfBounds = clone();
  outOfBounds.cells.push([20, 0, "wall"]);
  assert.equal(parseMapData(outOfBounds).ok, false);

  const duplicate = clone();
  duplicate.cells.push([0, 0, "wall"]);
  assert.equal(parseMapData(duplicate).ok, false);

  const unknownTerrain = clone();
  unknownTerrain.cells.push([1, 1, "river"]);
  assert.equal(parseMapData(unknownTerrain).ok, false);

  const missingMountain = clone();
  missingMountain.cells = missingMountain.cells.filter(
    (entry) => !(entry[0] === 0 && entry[1] === 8),
  );
  assert.equal(parseMapData(missingMountain).ok, false);

  const brokenConnectivity = clone();
  for (let col = 0; col < 20; col += 1) {
    brokenConnectivity.cells.push([col, 5, "wall"]);
  }
  assert.equal(parseMapData(brokenConnectivity).ok, false);

  const blockedGate = clone();
  blockedGate.cells = blockedGate.cells.map((entry) =>
    entry[0] === 9 && entry[1] === 29 ? [9, 29, "wall"] : entry,
  );
  assert.equal(parseMapData(blockedGate).ok, false);

  const terrainEffect = clone();
  terrainEffect.rules.terrainEffects = { mountain: { slow: 0.5 } };
  const loaded = parseMapData(terrainEffect);
  assert.equal(loaded.ok, false);
});
