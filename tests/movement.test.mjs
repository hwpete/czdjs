import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MovementConfigError,
  MovementEngine,
  MovementError,
  buildFlowField,
  cellKey,
  compareContentionPriority,
  compareOrderKey,
  createMovementConfig,
  defaultFlowGoalCells,
  findAStarPath,
  flowDistanceAt,
  forwardCandidateList,
  forwardCandidates,
  lateralCandidates,
  lateralParity,
  milliHexPerTick,
  movementDigest,
  movementSummary,
  parityPreference,
  sameCell,
} from "../src/core/movement/index.ts";
import {
  axialNeighbors,
  axialToOffset,
  hexDistance,
  offsetToAxial,
} from "../src/core/hex/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

const tables = {
  pathfinding: await readTable("pathfinding"),
  occupancy: await readTable("occupancy"),
  hex_grid: await readTable("hex_grid"),
};
const config = createMovementConfig(tables);
const map = zhexiaMap;

function ax(col, row) {
  const axial = offsetToAxial(col, row);
  return { q: axial.q, r: axial.r };
}

function cellKeyOf(cell) {
  return cellKey(cell);
}

function isPassableCell(cell) {
  const offset = axialToOffset(cell);
  if (!map.isInGrid(offset.col, offset.row)) return false;
  if (map.isBlocked(offset.col, offset.row)) return false;
  if (map.isEntryCell(offset.col, offset.row)) return false;
  return true;
}

function passableAxials() {
  const result = [];
  for (const cell of map.passableCells()) {
    if (map.isEntryCell(cell.col, cell.row)) continue;
    result.push(ax(cell.col, cell.row));
  }
  return result;
}

const allyFlowProbe = new MovementEngine(config, map).getFlowField("ally");

function findEqualForwardCell(requireParityMismatch) {
  for (let row = 5; row <= 24; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const cell = ax(col, row);
      if (!isPassableCell(cell)) continue;
      if (requireParityMismatch && lateralParity(cell) === row % 2) continue;
      const current = flowDistanceAt(allyFlowProbe, cell);
      if (current === null) continue;
      const fwd = forwardCandidates(cell, "ally");
      if (!isPassableCell(fwd.right) || !isPassableCell(fwd.left)) continue;
      const rightDistance = flowDistanceAt(allyFlowProbe, fwd.right);
      const leftDistance = flowDistanceAt(allyFlowProbe, fwd.left);
      if (rightDistance === null || leftDistance === null) continue;
      if (rightDistance !== leftDistance) continue;
      if (rightDistance > current || leftDistance > current) continue;
      return {
        cell,
        fwd,
        current,
        rightDistance,
        leftDistance,
        row,
        col,
      };
    }
  }
  return null;
}

function findInteriorLeftOnlyScenario() {
  for (let row = 8; row <= 22; row += 1) {
    for (let col = 4; col <= 15; col += 1) {
      const cell = ax(col, row);
      if (!isPassableCell(cell)) continue;
      const neighbors = axialNeighbors(cell);
      if (!neighbors.every((neighbor) => isPassableCell(neighbor))) continue;
      const lateral = lateralCandidates(cell);
      const left = lateral.left;
      const blockedExceptLeft = neighbors.filter(
        (neighbor) => !sameCell(neighbor, left),
      );
      const blockedKeys = new Set(blockedExceptLeft.map(cellKeyOf));
      const field = buildFlowField(map, "ally", {
        tick: 0,
        passabilityVersion: 1,
        goalVersion: 1,
        dynamicBlockedKeys: blockedKeys,
      });
      const current = flowDistanceAt(field, cell);
      const leftDistance = flowDistanceAt(field, left);
      if (current === null || leftDistance === null) continue;
      if (leftDistance >= current) continue;
      return {
        cell,
        left,
        neighbors,
        blockedExceptLeft,
        blockedAll: neighbors.slice(),
      };
    }
  }
  return null;
}

function findInteriorCell() {
  for (let row = 8; row <= 22; row += 1) {
    for (let col = 4; col <= 15; col += 1) {
      const cell = ax(col, row);
      if (!isPassableCell(cell)) continue;
      const neighbors = axialNeighbors(cell);
      if (!neighbors.every((neighbor) => isPassableCell(neighbor))) continue;
      return { cell, neighbors };
    }
  }
  return null;
}

function makeReady(overrides = {}) {
  return {
    id: "u1",
    side: "ally",
    confirmSeq: 1,
    cell: ax(5, 20),
    hexProgress: 999,
    moveSpeedPxPerS: 999,
    ...overrides,
  };
}

test("C-03 config invariants, fixed-point milliHexPerTick and parity helpers", () => {
  assert.equal(config.maxUnitsPerHex, 1);
  assert.equal(config.allowPassThrough, false);
  assert.equal(config.allowSwap, false);
  assert.equal(config.reservationMode, "snapshot");
  assert.equal(config.occupancyRelease, "death_at_tick");
  assert.equal(config.wallBlocksHex, true);
  assert.equal(config.barrierBlocksHex, true);
  assert.equal(config.gateEntryOnly, true);
  assert.equal(config.formationSlotBlocks, false);
  assert.equal(config.pathMode, "flow_field_with_astar_fallback");
  assert.equal(config.flowGoal, "enemy_wallfront_open");
  assert.equal(config.flowRebuildTicks, 10);
  assert.equal(config.stuckTicksThreshold, 3);
  assert.equal(config.maxAstarPerTick, 8);
  assert.equal(config.noBacktrack, true);
  assert.equal(config.lateralAllowNonReducing, true);
  assert.equal(config.lateralParityExpression, "((q+r)%2+2)%2");
  assert.equal(config.tickMilliSeconds, 100);
  assert.equal(config.hexStepMilliPx, 31177);
  assert.equal(config.pathRecalcTicks, 20);

  assert.equal(milliHexPerTick(35, config), 112);
  assert.equal(milliHexPerTick(40, config), 128);
  assert.equal(milliHexPerTick(45, config), 144);
  assert.equal(milliHexPerTick(70, config), 224);
  assert.equal(milliHexPerTick(1000, config), 999);
  assert.equal(milliHexPerTick(40, config, 150), 192);
  assert.equal(Number.isInteger(milliHexPerTick(35, config)), true);

  const tamperedOccupancy = {
    ...tables,
    occupancy: tables.occupancy.map((row) =>
      row.key === "hex_allow_swap" ? { ...row, value: true } : row,
    ),
  };
  assert.throws(
    () => createMovementConfig(tamperedOccupancy),
    MovementConfigError,
  );
  const tamperedPath = {
    ...tables,
    pathfinding: tables.pathfinding.map((row) =>
      row.key === "no_backtrack" ? { ...row, value: false } : row,
    ),
  };
  assert.throws(() => createMovementConfig(tamperedPath), MovementConfigError);

  assert.equal(lateralParity({ q: 0, r: 0 }), 0);
  assert.equal(lateralParity({ q: 1, r: 0 }), 1);
  assert.equal(lateralParity({ q: -1, r: 0 }), 1);
  assert.equal(lateralParity({ q: 1, r: 2 }), 1);
  assert.equal(lateralParity({ q: 1, r: 2 }) === 2 % 2, false);
  assert.deepEqual(parityPreference({ q: 0, r: 0 }), ["right", "left"]);
  assert.deepEqual(parityPreference({ q: 1, r: 0 }), ["left", "right"]);
});

test("TC-AV-08 forward candidates and TC-AV-01/02 priority ordering", () => {
  for (let q = -6; q <= 6; q += 1) {
    for (let r = 0; r <= 29; r += 1) {
      const cell = { q, r };
      const ally = forwardCandidates(cell, "ally");
      assert.ok(sameCell(ally.left, { q, r: r - 1 }));
      assert.ok(sameCell(ally.right, { q: q + 1, r: r - 1 }));
      const enemy = forwardCandidates(cell, "enemy");
      assert.ok(sameCell(enemy.left, { q: q - 1, r: r + 1 }));
      assert.ok(sameCell(enemy.right, { q, r: r + 1 }));
      for (const candidate of [
        ...forwardCandidateList(cell, "ally"),
        ...forwardCandidateList(cell, "enemy"),
      ]) {
        assert.equal(hexDistance(cell, candidate), 1);
        assert.equal(
          sameCell(candidate, { q: q - 1, r: r - 1 }),
          false,
        );
        assert.equal(
          sameCell(candidate, { q: q + 1, r: r + 1 }),
          false,
        );
      }
    }
  }

  assert.ok(
    compareOrderKey({ confirmSeq: 1, unitId: "z" }, { confirmSeq: 2, unitId: "a" }) < 0,
  );
  assert.ok(
    compareOrderKey({ confirmSeq: 1, unitId: "a" }, { confirmSeq: 1, unitId: "b" }) < 0,
  );
  assert.equal(
    compareOrderKey({ confirmSeq: 1, unitId: "a" }, { confirmSeq: 1, unitId: "a" }),
    0,
  );

  const base = { confirmSeq: 1, unitId: "same", cell: { q: 0, r: 10 } };
  assert.ok(
    compareContentionPriority(
      { ...base, targetDistance: 2 },
      { ...base, targetDistance: 1 },
    ) > 0,
  );
  assert.ok(
    compareContentionPriority(
      { ...base, targetDistance: 1, cell: { q: 0, r: 11 } },
      { ...base, targetDistance: 1, cell: { q: 0, r: 10 } },
    ) > 0,
  );
  assert.ok(
    compareContentionPriority(
      { ...base, targetDistance: 1, cell: { q: 1, r: 10 } },
      { ...base, targetDistance: 1, cell: { q: 0, r: 10 } },
    ) > 0,
  );
});

test("TC-PATH-07 flow goals target enemy wall-front open cells only", () => {
  const allyGoals = defaultFlowGoalCells(map, "ally");
  assert.equal(allyGoals.length, 10);
  for (const goal of allyGoals) {
    const offset = axialToOffset(goal);
    assert.equal(offset.row, 2);
    assert.equal(map.isBlocked(offset.col, offset.row), false);
    assert.equal(map.isWallCell(offset.col, offset.row), false);
    assert.equal(map.isGateCell(offset.col, offset.row), false);
  }
  for (const entry of [ax(9, 2), ax(10, 2), ax(11, 2)]) {
    assert.equal(allyGoals.some((goal) => sameCell(goal, entry)), true);
  }
  const enemyGoals = defaultFlowGoalCells(map, "enemy");
  assert.equal(enemyGoals.length, 10);
  for (const goal of enemyGoals) {
    const offset = axialToOffset(goal);
    assert.equal(offset.row, 27);
  }
  for (const entry of [ax(8, 27), ax(9, 27), ax(10, 27)]) {
    assert.equal(enemyGoals.some((goal) => sameCell(goal, entry)), true);
  }

  const field = new MovementEngine(config, map).getFlowField("ally");
  assert.equal(field.goalCells.length, 10);
  for (const goal of field.goalCells) {
    assert.equal(flowDistanceAt(field, goal), 0);
  }
  for (const entry of [ax(8, 27), ax(9, 27), ax(10, 27)]) {
    assert.equal(flowDistanceAt(field, entry), null);
  }
  for (const entry of [ax(9, 2), ax(10, 2), ax(11, 2)]) {
    assert.equal(flowDistanceAt(field, entry), 0);
  }
  for (const cell of map.cells) {
    const axial = ax(cell.col, cell.row);
    if (
      map.isBlocked(cell.col, cell.row) ||
      (map.isEntryCell(cell.col, cell.row) && !field.goalCells.some((goal) => sameCell(goal, axial)))
    ) {
      assert.equal(flowDistanceAt(field, axial), null);
    } else {
      assert.equal(
        flowDistanceAt(field, axial) !== null,
        true,
        `flow distance missing at ${cell.col},${cell.row}`,
      );
    }
  }
});

test("TC-PATH-04 fixed-point accumulation moves one hex at 1000 with remainder and never two hexes", () => {
  const equalCell = findEqualForwardCell(false);
  assert.ok(equalCell, "expected an open lane cell");
  const startCell = equalCell.cell;

  function run(speed, ticks) {
    const engine = new MovementEngine(config, map, {
      units: [
        {
          id: "u",
          side: "ally",
          confirmSeq: 1,
          cell: startCell,
          hexProgress: 0,
          moveSpeedPxPerS: speed,
        },
      ],
    });
    const history = [];
    for (let index = 0; index < ticks; index += 1) {
      const result = engine.stepTick();
      history.push({
        moves: result.moves,
        unit: engine.getUnit("u"),
      });
    }
    return history;
  }

  const history35 = run(35, 18);
  for (let index = 0; index < 8; index += 1) {
    assert.equal(history35[index].moves.length, 0);
    assert.equal(history35[index].unit.hexProgress, (index + 1) * 112);
  }
  assert.equal(history35[8].moves.length, 1);
  assert.equal(history35[8].unit.hexProgress, 8);
  assert.equal(Number.isInteger(history35[8].unit.hexProgress), true);
  for (let index = 9; index < 17; index += 1) {
    assert.equal(history35[index].moves.length, 0);
  }
  assert.equal(history35[17].moves.length, 1);
  assert.equal(history35[17].unit.hexProgress, 16);
  const totalMoves35 = history35.reduce((sum, entry) => sum + entry.moves.length, 0);
  assert.equal(totalMoves35, 2);
  assert.equal(history35[17].unit.cell.r, startCell.r - 2);
  for (const entry of history35) {
    assert.equal(Number.isInteger(entry.unit.hexProgress), true);
    assert.equal(Number.isInteger(entry.unit.cell.q), true);
    assert.equal(Number.isInteger(entry.unit.cell.r), true);
  }

  const history40 = run(40, 8);
  assert.equal(history40[6].moves.length, 0);
  assert.equal(history40[7].moves.length, 1);
  assert.equal(history40[7].unit.hexProgress, 24);

  const history45 = run(45, 7);
  assert.equal(history45[5].moves.length, 0);
  assert.equal(history45[6].moves.length, 1);
  assert.equal(history45[6].unit.hexProgress, 8);

  const history70 = run(70, 5);
  assert.equal(history70[3].moves.length, 0);
  assert.equal(history70[4].moves.length, 1);
  assert.equal(history70[4].unit.hexProgress, 120);

  const single = new MovementEngine(config, map, {
    units: [
      {
        id: "u",
        side: "ally",
        confirmSeq: 1,
        cell: startCell,
        hexProgress: 999,
        moveSpeedPxPerS: 70,
      },
    ],
  });
  const singleResult = single.stepTick();
  assert.equal(singleResult.moves.length, 1);
  assert.equal(single.getUnit("u").hexProgress, 223);
  assert.equal(hexDistance(startCell, single.getUnit("u").cell), 1);
});

test("TC-OCC-01/04 snapshot reservation: priority winner moves, old hex stays occupied until commit", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const target = interior.cell;
  const lateral = lateralCandidates(target);
  const left = lateral.left;
  const right = lateral.right;

  const engine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "a",
        confirmSeq: 1,
        cell: left,
        localGoal: target,
      }),
      makeReady({
        id: "b",
        confirmSeq: 2,
        cell: right,
        localGoal: target,
      }),
    ],
  });
  const plan = engine.planTick();
  assert.equal(plan.reservations.length, 1);
  const reservation = plan.reservations[0];
  assert.equal(reservation.unitId, "a");
  assert.ok(sameCell(reservation.to, target));

  const reservations = engine.getReservations();
  assert.equal(reservations.size, 1);
  assert.ok(reservations.has(cellKeyOf(target)));
  assert.equal(reservations.get(cellKeyOf(target)).unitId, "a");

  assert.ok(sameCell(engine.getUnit("a").cell, left));
  assert.ok(sameCell(engine.getUnit("b").cell, right));
  assert.equal(plan.waits.length, 1);
  assert.equal(plan.waits[0].unitId, "b");
  assert.equal(plan.waits[0].reason, "blocked");
  assert.equal(plan.waits[0].stuckTicks, 1);

  const result = engine.commitTick();
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0].unitId, "a");
  assert.ok(sameCell(engine.getUnit("a").cell, target));
  assert.ok(sameCell(engine.getUnit("b").cell, right));
  assert.equal(engine.getUnit("a").hexProgress, 998);
  assert.equal(engine.getUnit("b").hexProgress, 1000);
  assert.equal(engine.getReservations().size, 0);
  assert.equal(
    engine.getState().units.filter((unit) => sameCell(unit.cell, target)).length,
    1,
  );
});

test("TC-AV-01 engine priority: confirm_seq then unit_id decides same-hex contention", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const target = interior.cell;
  const lateral = lateralCandidates(target);

  const bySeq = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "z",
        confirmSeq: 1,
        cell: lateral.left,
        localGoal: target,
      }),
      makeReady({
        id: "a",
        confirmSeq: 2,
        cell: lateral.right,
        localGoal: target,
      }),
    ],
  });
  const seqResult = bySeq.stepTick();
  assert.equal(seqResult.moves.length, 1);
  assert.equal(seqResult.moves[0].unitId, "z");

  const byId = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "b",
        confirmSeq: 1,
        cell: lateral.left,
        localGoal: target,
      }),
      makeReady({
        id: "a",
        confirmSeq: 1,
        cell: lateral.right,
        localGoal: target,
      }),
    ],
  });
  const idResult = byId.stepTick();
  assert.equal(idResult.moves.length, 1);
  assert.equal(idResult.moves[0].unitId, "a");
});

test("TC-OCC-02 opposite-side moves never swap through each other", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const x = interior.cell;
  const y = lateralCandidates(x).left;

  const engine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "ally-a",
        side: "ally",
        confirmSeq: 1,
        cell: x,
        localGoal: y,
      }),
      makeReady({
        id: "enemy-z",
        side: "enemy",
        confirmSeq: 1,
        cell: y,
        localGoal: x,
      }),
    ],
  });
  const result = engine.stepTick();
  assert.equal(result.moves.length, 0);
  assert.equal(result.waits.length, 2);
  assert.ok(sameCell(engine.getUnit("ally-a").cell, x));
  assert.ok(sameCell(engine.getUnit("enemy-z").cell, y));
  assert.equal(result.waits.every((entry) => entry.reason === "blocked"), true);
});

test("TC-OCC-03 / TC-AV-03 / TC-PATH-05 blocked forward uses deterministic parity side move, never pass-through", () => {
  const found = findEqualForwardCell(true);
  assert.ok(found, "expected a parity-mismatch open cell with equal forward distances");
  const { cell, fwd, current } = found;
  const parity = lateralParity(cell);
  const preference = parity === 0 ? ["right", "left"] : ["left", "right"];
  const blockedDirection = preference[0];
  const expectedDirection = preference[1];
  assert.notEqual(parity, axialToOffset(cell).row % 2);

  const blocker = {
    id: "blocker",
    side: "ally",
    confirmSeq: 99,
    cell: fwd[blockedDirection],
    hexProgress: 0,
    moveSpeedPxPerS: 0,
  };
  const engine = new MovementEngine(config, map, {
    units: [
      makeReady({ id: "mover", confirmSeq: 1, cell }),
      blocker,
    ],
  });
  const result = engine.stepTick();
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0].unitId, "mover");
  assert.equal(result.moves[0].source, "flow_forward");
  assert.equal(result.moves[0].lateral, false);
  assert.ok(sameCell(result.moves[0].to, fwd[expectedDirection]));
  assert.equal(result.moves[0].to.r, cell.r - 1);
  assert.ok(sameCell(engine.getUnit("blocker").cell, fwd[blockedDirection]));
  assert.equal(
    sameCell(result.moves[0].to, fwd[blockedDirection]),
    false,
  );
  assert.equal(hexDistance(cell, result.moves[0].to), 1);
  const field = engine.getFlowField("ally");
  assert.ok(
    flowDistanceAt(field, result.moves[0].to) <= current,
    "blocked side move should not move away from the flow target",
  );

  const bothBlocked = new MovementEngine(config, map, {
    units: [
      makeReady({ id: "mover", confirmSeq: 1, cell }),
      {
        id: "blocker-left",
        side: "ally",
        confirmSeq: 98,
        cell: fwd.left,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
      {
        id: "blocker-right",
        side: "ally",
        confirmSeq: 99,
        cell: fwd.right,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
    ],
  });
  const blockedResult = bothBlocked.stepTick();
  assert.equal(blockedResult.moves.length, 0);
  const moversWait = blockedResult.waits.find((entry) => entry.unitId === "mover");
  assert.ok(moversWait);
  assert.equal(moversWait.reason, "blocked");
  assert.equal(moversWait.stuckTicks, 1);
  assert.ok(sameCell(bothBlocked.getUnit("mover").cell, cell));
  assert.equal(bothBlocked.getUnit("mover").hexProgress, 1000);
});

test("TC-OCC-05 death releases the cell in the same tick; cancel immediately releases reservation", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const target = interior.cell;
  const neighbor = lateralCandidates(target).left;

  const deathEngine = new MovementEngine(config, map, {
    units: [
      {
        id: "dead",
        side: "ally",
        confirmSeq: 1,
        cell: target,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
      makeReady({
        id: "mover",
        confirmSeq: 2,
        cell: neighbor,
        localGoal: target,
      }),
    ],
  });
  const deathResult = deathEngine.stepTick({ deadUnitIds: ["dead"] });
  assert.deepEqual(deathResult.dead, ["dead"]);
  assert.equal(deathEngine.getUnit("dead"), null);
  assert.equal(deathResult.moves.length, 1);
  assert.equal(deathResult.moves[0].unitId, "mover");
  assert.ok(sameCell(deathEngine.getUnit("mover").cell, target));

  const cancelEngine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "mover",
        confirmSeq: 1,
        cell: neighbor,
        localGoal: target,
      }),
    ],
  });
  const plan = cancelEngine.planTick();
  assert.equal(plan.reservations.length, 1);
  assert.ok(cancelEngine.getReservations().has(cellKeyOf(target)));
  assert.equal(cancelEngine.cancelReservation("mover"), true);
  assert.equal(cancelEngine.cancelReservation("mover"), false);
  assert.equal(cancelEngine.getReservations().size, 0);
  const afterCancel = cancelEngine.commitTick();
  assert.equal(afterCancel.moves.length, 0);
  assert.deepEqual(afterCancel.cancelled, ["mover"]);
  assert.equal(afterCancel.waits.some((entry) => entry.reason === "reservation_cancelled"), true);
  assert.ok(sameCell(cancelEngine.getUnit("mover").cell, neighbor));
  assert.equal(cancelEngine.getUnit("mover").stuckTicks, 0);
  assert.equal(cancelEngine.getUnit("mover").hexProgress, 1000);

  const stepCancelEngine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "mover",
        confirmSeq: 1,
        cell: neighbor,
        localGoal: target,
      }),
    ],
  });
  const stepCancelResult = stepCancelEngine.stepTick({
    cancelledUnitIds: ["mover"],
  });
  assert.equal(stepCancelResult.moves.length, 0);
  assert.deepEqual(stepCancelResult.cancelled, ["mover"]);
  assert.ok(sameCell(stepCancelEngine.getUnit("mover").cell, neighbor));
});

test("TC-OCC-06 walls/mountains/gates block, entry cells only accept entry, formation slots do not block", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const start = interior.cell;

  const blockedCells = [
    map.cells.find((cell) => cell.terrain === "mountain"),
    map.cells.find((cell) => cell.terrain === "wall"),
    map.cells.find((cell) => cell.terrain === "gate"),
  ];
  for (const blocked of blockedCells) {
    assert.ok(blocked);
    const axial = ax(blocked.col, blocked.row);
    const field = new MovementEngine(config, map).getFlowField("ally");
    assert.equal(flowDistanceAt(field, axial), null);
    const path = findAStarPath(map, start, [axial], {
      side: "ally",
      noBacktrack: false,
    });
    assert.equal(path.found, false);
  }

  const entries = [ax(8, 27), ax(9, 27), ax(10, 27), ax(9, 2), ax(10, 2), ax(11, 2)];
  for (const entry of entries) {
    const offset = axialToOffset(entry);
    assert.equal(map.isEntryCell(offset.col, offset.row), true);
    assert.equal(map.isBlocked(offset.col, offset.row), false);
    const occlusionFlow = new MovementEngine(config, map).getFlowField("ally");
    const ownEntry = offset.row === 27;
    assert.equal(
      flowDistanceAt(occlusionFlow, entry),
      ownEntry ? null : 0,
      "own entry stays out of flow; opponent gate front is a wall attack goal",
    );
    const path = findAStarPath(map, start, [entry], {
      side: "ally",
      noBacktrack: false,
    });
    assert.equal(path.found, true);
    assert.ok(path.path.length > 0);
    assert.ok(sameCell(path.path[path.path.length - 1], entry));
  }
  const entryGoalEngine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "enterer",
        cell: start,
        localGoal: ax(9, 27),
      }),
    ],
  });
  assert.ok(entryGoalEngine.getUnit("enterer"));

  const entryKeys = new Set(
    [ax(8, 27), ax(9, 27), ax(10, 27), ax(9, 2), ax(10, 2), ax(11, 2)].map(cellKeyOf),
  );
  const detourPath = findAStarPath(map, ax(8, 26), [ax(5, 2)], {
    side: "ally",
    noBacktrack: false,
  });
  assert.equal(detourPath.found, true);
  assert.equal(
    detourPath.path.some((cell) => entryKeys.has(cellKeyOf(cell))),
    false,
  );

  const allyEntry = ax(9, 27);
  const exitEngine = new MovementEngine(config, map, {
    units: [makeReady({ id: "newbie", cell: allyEntry })],
  });
  const exitResult = exitEngine.stepTick();
  assert.equal(exitResult.moves.length, 1);
  assert.ok(sameCell(exitResult.moves[0].from, allyEntry));
  assert.equal(sameCell(exitResult.moves[0].to, allyEntry), false);
  assert.equal(hexDistance(allyEntry, exitResult.moves[0].to), 1);
  assert.equal(exitResult.moves[0].to.r, allyEntry.r - 1);

  assert.equal(config.formationSlotBlocks, false);
  const slotCell = interior.neighbors[0];
  assert.equal(isPassableCell(slotCell), true);
  const slotEngine = new MovementEngine(config, map, {
    units: [
      makeReady({ id: "slot-mover", cell: interior.cell, localGoal: slotCell }),
    ],
  });
  const slotResult = slotEngine.stepTick();
  assert.equal(slotResult.moves.some((move) => sameCell(move.to, slotCell)), true);
});

test("TC-AV-04 lateral move retries forward next tick and refuses immediate reverse lateral", () => {
  const scenario = findInteriorLeftOnlyScenario();
  assert.ok(scenario, "expected an interior cell whose only free neighbour is the left lateral");
  const { cell, left, blockedExceptLeft } = scenario;

  const engine = new MovementEngine(config, map, {
    units: [makeReady({ id: "u", cell, stuckTicks: 3 })],
  });
  const lateralResult = engine.stepTick({
    dynamicBlockedCells: blockedExceptLeft,
  });
  assert.equal(lateralResult.moves.length, 1);
  assert.ok(sameCell(lateralResult.moves[0].to, left));
  assert.equal(lateralResult.moves[0].lateral, true);
  assert.equal(lateralResult.moves[0].lateralDirection, "left");
  assert.equal(lateralResult.moves[0].to.r, cell.r);
  assert.equal(engine.getUnit("u").lastLateral, "left");
  assert.equal(engine.getUnit("u").stuckTicks, 0);

  const forwardResult = engine.stepTick({ dynamicBlockedCells: [] });
  assert.equal(forwardResult.moves.length, 1);
  assert.equal(forwardResult.moves[0].lateral, false);
  assert.equal(forwardResult.moves[0].to.r, left.r - 1);
  assert.equal(engine.getUnit("u").lastLateral, null);

  const reverseEngine = new MovementEngine(config, map, {
    units: [
      makeReady({ id: "u", cell, stuckTicks: 3, lastLateral: "right" }),
    ],
  });
  const reverseResult = reverseEngine.stepTick({
    dynamicBlockedCells: blockedExceptLeft,
  });
  assert.equal(reverseResult.moves.length, 0);
  const wait = reverseResult.waits.find((entry) => entry.unitId === "u");
  assert.ok(wait);
  assert.equal(wait.reason, "blocked");
  assert.equal(wait.stuckTicks, 4);
  assert.ok(sameCell(reverseEngine.getUnit("u").cell, cell));
});

test("TC-AV-05 three blocked ticks unlock non-backtracking lateral detour, otherwise wait; progress caps at 1000", () => {
  const scenario = findInteriorLeftOnlyScenario();
  assert.ok(scenario);
  const { cell, left, neighbors, blockedExceptLeft } = scenario;
  const blockedAll = neighbors;

  const engine = new MovementEngine(config, map, {
    units: [makeReady({ id: "u", cell, stuckTicks: 0 })],
  });
  for (let index = 0; index < 3; index += 1) {
    const result = engine.stepTick({ dynamicBlockedCells: blockedAll });
    assert.equal(result.moves.length, 0);
    const wait = result.waits.find((entry) => entry.unitId === "u");
    assert.equal(wait.reason, "blocked");
    assert.equal(wait.stuckTicks, index + 1);
    assert.ok(sameCell(engine.getUnit("u").cell, cell));
    assert.equal(engine.getUnit("u").hexProgress, 1000);
  }

  const detour = engine.stepTick({ dynamicBlockedCells: blockedExceptLeft });
  assert.equal(detour.moves.length, 1);
  assert.ok(sameCell(detour.moves[0].to, left));
  assert.equal(detour.moves[0].lateral, true);
  assert.equal(detour.moves[0].to.r, cell.r);
  assert.equal(engine.getUnit("u").stuckTicks, 0);

  const stuckEngine = new MovementEngine(config, map, {
    units: [makeReady({ id: "u", cell, stuckTicks: 0 })],
  });
  for (let index = 0; index < 4; index += 1) {
    const result = stuckEngine.stepTick({ dynamicBlockedCells: blockedAll });
    assert.equal(result.moves.length, 0);
    assert.ok(sameCell(stuckEngine.getUnit("u").cell, cell));
    assert.equal(stuckEngine.getUnit("u").hexProgress, 1000);
  }
  assert.equal(stuckEngine.getUnit("u").stuckTicks, 4);
  assert.ok(
    stuckEngine
      .getState()
      .units.every((unit) => unit.hexProgress <= 1000),
  );
});

test("TC-AV-06 chain contention reserves in priority order with no overlap or swap", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const target = interior.cell;
  const neighborCells = axialNeighbors(target).slice(0, 4);
  assert.equal(neighborCells.every(isPassableCell), true);

  const engine = new MovementEngine(config, map, {
    units: neighborCells.map((cell, index) =>
      makeReady({
        id: `u${index}`,
        confirmSeq: index + 1,
        cell,
        localGoal: target,
      }),
    ),
  });
  const result = engine.stepTick();
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0].unitId, "u0");
  assert.ok(sameCell(result.moves[0].to, target));
  assert.equal(result.waits.length, neighborCells.length - 1);
  assert.equal(
    result.waits.every((entry) => entry.reason === "blocked"),
    true,
  );

  const state = engine.getState();
  const cellKeys = new Set(state.units.map((unit) => cellKeyOf(unit.cell)));
  assert.equal(cellKeys.size, state.units.length);
  for (let index = 1; index < neighborCells.length; index += 1) {
    assert.ok(sameCell(engine.getUnit(`u${index}`).cell, neighborCells[index]));
  }
  assert.equal(
    state.units.filter((unit) => sameCell(unit.cell, target)).length,
    1,
  );
});

test("TC-PATH-01 shared per-side flow field is cached, rebuilt every 10 ticks, and independent of unit count", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const engine = new MovementEngine(config, map, {
    units: [
      {
        id: "u",
        side: "ally",
        confirmSeq: 1,
        cell: interior.cell,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
    ],
  });
  const buildCounts = [];
  for (let index = 0; index < 11; index += 1) {
    const result = engine.stepTick();
    buildCounts.push(result.stats.flowBuilds);
    if (index === 0) {
      const firstField = engine.getFlowField("ally");
      assert.equal(engine.getFlowField("ally"), firstField);
      assert.equal(firstField.distance.size, 437);
    }
  }
  assert.deepEqual(buildCounts, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);

  const cells = passableAxials().filter((cell) => {
    const offset = axialToOffset(cell);
    return offset.row >= 20 && offset.row <= 27;
  });
  assert.ok(cells.length >= 20);
  const manyEngine = new MovementEngine(config, map, {
    units: cells.slice(0, 20).map((cell, index) => ({
      id: `m${index}`,
      side: "ally",
      confirmSeq: index,
      cell,
      hexProgress: 0,
      moveSpeedPxPerS: 0,
    })),
  });
  const manyResult = manyEngine.stepTick();
  assert.equal(manyEngine.getState().units.length, 20);
  assert.equal(manyResult.stats.flowBuilds, 1);
  assert.equal(manyEngine.getFlowField("ally").distance.size, 437);
  const secondStep = manyEngine.stepTick();
  assert.equal(secondStep.stats.flowBuilds, 0);
});

test("TC-PATH-02 A* fallback is capped at 8 per tick and rotates by order_key", () => {
  const starts = passableAxials()
    .filter((cell) => {
      const offset = axialToOffset(cell);
      return offset.row === 25 || offset.row === 26;
    })
    .slice(0, 10);
  const laneGoals = passableAxials().filter((cell) => {
    const offset = axialToOffset(cell);
    return offset.row >= 8 && offset.row <= 12;
  });
  const goalsA = laneGoals.slice(0, 10);
  const goalsB = laneGoals.slice(10, 20);
  assert.equal(starts.length, 10);
  assert.equal(goalsA.length, 10);
  assert.equal(goalsB.length, 10);
  assert.deepEqual(
    goalsA.map(cellKeyOf).filter((key) => goalsB.map(cellKeyOf).includes(key)),
    [],
  );

  const confirmSeqs = [3, 9, 4, 0, 7, 2, 8, 1, 6, 5];
  const units = starts.map((cell, index) =>
    makeReady({
      id: `u${String(index).padStart(2, "0")}`,
      confirmSeq: confirmSeqs[index],
      cell,
      localGoal: goalsA[index],
    }),
  );
  const sortedOrder = units
    .slice()
    .sort((left, right) => {
      if (left.confirmSeq !== right.confirmSeq) {
        return left.confirmSeq - right.confirmSeq;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    })
    .map((unit) => unit.id);

  const engine = new MovementEngine(config, map, { units });
  const first = engine.stepTick();
  assert.equal(first.stats.astarBudget, 8);
  assert.equal(first.stats.astarRuns, 8);
  assert.equal(first.stats.astarQueued, 2);
  assert.deepEqual(first.stats.astarServedUnitIds, sortedOrder.slice(0, 8));

  for (let index = 0; index < units.length; index += 1) {
    engine.updateUnit(units[index].id, { localGoal: goalsB[index] });
  }
  const second = engine.stepTick();
  assert.equal(second.stats.astarRuns, 8);
  assert.equal(second.stats.astarQueued, 2);
  assert.deepEqual(second.stats.astarServedUnitIds, [
    ...sortedOrder.slice(8),
    ...sortedOrder.slice(0, 6),
  ]);
});

test("TC-PATH-03 flow rebuilds on goal change and A* recalculates on goal change/stuck", () => {
  const interior = findInteriorCell();
  assert.ok(interior);
  const cell = interior.cell;
  const goalCells = passableAxials().filter((candidate) => {
    const offset = axialToOffset(candidate);
    return (
      hexDistance(cell, candidate) >= 10 &&
      !axialNeighbors(cell).some((neighbor) => sameCell(neighbor, candidate))
    );
  });
  assert.ok(goalCells.length >= 2);
  const goalA = goalCells[0];
  const goalB = goalCells[goalCells.length - 1];
  assert.equal(sameCell(goalA, goalB), false);

  const flowEngine = new MovementEngine(config, map, {
    units: [
      {
        id: "u",
        side: "ally",
        confirmSeq: 1,
        cell,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
    ],
  });
  const first = flowEngine.stepTick();
  assert.equal(first.stats.flowBuilds, 1);
  const overrideGoal = passableAxials().find((candidate) => {
    const offset = axialToOffset(candidate);
    return offset.row === 12 && hexDistance(cell, candidate) >= 4;
  });
  assert.ok(overrideGoal);
  const changed = flowEngine.stepTick({ flowGoals: { ally: [overrideGoal] } });
  assert.equal(changed.stats.flowBuilds, 1);
  assert.equal(changed.stats.flowRebuilds, 1);
  const overridden = flowEngine.getFlowField("ally");
  assert.equal(overridden.goalCells.length, 1);
  assert.ok(sameCell(overridden.goalCells[0], overrideGoal));
  assert.equal(flowDistanceAt(overridden, overrideGoal), 0);

  const goalEngine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "u",
        cell,
        localGoal: goalA,
      }),
    ],
  });
  const goalTick0 = goalEngine.stepTick();
  assert.equal(goalTick0.stats.astarRuns, 1);
  const goalTick1 = goalEngine.stepTick();
  assert.equal(goalTick1.stats.astarRuns, 0);
  goalEngine.updateUnit("u", { localGoal: goalB });
  const goalTick2 = goalEngine.stepTick();
  assert.equal(goalTick2.stats.astarRuns, 1);

  const target = lateralCandidates(cell).left;
  const stuckEngine = new MovementEngine(config, map, {
    units: [
      makeReady({
        id: "u",
        cell,
        localGoal: target,
      }),
      {
        id: "blocker",
        side: "ally",
        confirmSeq: 99,
        cell: target,
        hexProgress: 0,
        moveSpeedPxPerS: 0,
      },
    ],
  });
  const runs = [];
  for (let index = 0; index < 4; index += 1) {
    const result = stuckEngine.stepTick();
    runs.push(result.stats.astarRuns);
    assert.equal(result.moves.length, 0);
    assert.ok(sameCell(stuckEngine.getUnit("u").cell, cell));
  }
  assert.deepEqual(runs, [1, 0, 0, 1]);
  assert.equal(stuckEngine.getUnit("u").stuckTicks, 4);
});

test("TC-PATH-06 identical inputs produce identical flow rebuilds, A* paths and movement digests", () => {
  const cells = passableAxials().filter((cell) => {
    const offset = axialToOffset(cell);
    return offset.row >= 18 && offset.row <= 26;
  });
  assert.ok(cells.length >= 12);
  const goals = passableAxials().filter((cell) => axialToOffset(cell).row <= 8);
  assert.ok(goals.length >= 3);

  function buildUnits() {
    const specs = [];
    for (let index = 0; index < 6; index += 1) {
      specs.push(
        makeReady({
          id: `ally-${index}`,
          side: "ally",
          confirmSeq: index % 3,
          cell: cells[index * 2],
          hexProgress: index % 2 === 0 ? 999 : 500,
          moveSpeedPxPerS: index % 2 === 0 ? 999 : 35,
        }),
      );
    }
    for (let index = 0; index < 4; index += 1) {
      specs.push(
        makeReady({
          id: `enemy-${index}`,
          side: "enemy",
          confirmSeq: index % 2,
          cell: cells[index * 2 + 1],
          hexProgress: 999,
          moveSpeedPxPerS: 300,
        }),
      );
    }
    specs.push(
      makeReady({
        id: "ally-local",
        side: "ally",
        confirmSeq: 5,
        cell: cells[11],
        localGoal: goals[0],
      }),
    );
    return specs;
  }

  const scenario = findInteriorLeftOnlyScenario();
  assert.ok(scenario);
  const blockerAtTick3 = scenario.neighbors;
  const script = [];
  for (let tick = 0; tick < 12; tick += 1) {
    if (tick === 3) {
      script.push({ dynamicBlockedCells: blockerAtTick3 });
    } else if (tick === 6) {
      script.push({ dynamicBlockedCells: [] });
    } else if (tick === 7) {
      script.push({ flowGoals: { ally: [goals[1]] } });
    } else if (tick === 9) {
      script.push({});
    } else {
      script.push({});
    }
  }

  const engines = [
    new MovementEngine(config, map, { units: buildUnits() }),
    new MovementEngine(config, map, { units: buildUnits() }),
  ];

  for (let tick = 0; tick < script.length; tick += 1) {
    if (tick === 10) {
      engines[0].resetFlowGoalOverride();
      engines[1].resetFlowGoalOverride();
    }
    const results = engines.map((engine) =>
      engine.stepTick(script[tick]),
    );
    assert.equal(movementDigest(results[0].state), movementDigest(results[1].state));
    assert.deepEqual(movementSummary(results[0].state), movementSummary(results[1].state));
    assert.deepEqual(results[0].moves, results[1].moves);
    assert.deepEqual(results[0].waits, results[1].waits);
    assert.deepEqual(results[0].stats, results[1].stats);

    const fields = engines.map((engine) => engine.getFlowField("ally"));
    assert.deepEqual(
      Array.from(fields[0].distance.entries()).sort(),
      Array.from(fields[1].distance.entries()).sort(),
    );
    assert.deepEqual(
      fields[0].goalCells.map(cellKeyOf),
      fields[1].goalCells.map(cellKeyOf),
    );
    const astarPaths = engines.map((engine) =>
      engine.findAStarForUnit("ally-local"),
    );
    assert.deepEqual(astarPaths[0], astarPaths[1]);
  }
});

test("F-12 opponent gate-front entry cells are usable wall attack goals", () => {
  const entryGoal = ax(9, 2);
  const engine = new MovementEngine(config, map, {
    units: [makeReady({ id: "attacker", side: "ally", cell: ax(9, 3) })],
  });
  const result = engine.stepTick({ flowGoals: { ally: [entryGoal] } });
  assert.equal(result.moves.length, 1);
  assert.equal(sameCell(result.moves[0].to, entryGoal), true);
  const field = engine.getFlowField("ally");
  assert.equal(flowDistanceAt(field, entryGoal), 0);
});

test("F-13 congestion-aware flow penalizes friendly-occupied cells deterministically", () => {
  const goal = ax(9, 2);
  const base = buildFlowField(map, "ally", {
    tick: 0,
    passabilityVersion: 1,
    goalVersion: 1,
    goalOverride: [goal],
  });
  const congestedKeys = new Set();
  for (let col = 5; col <= 14; col += 1) {
    const cell = ax(col, 3);
    congestedKeys.add(`${cell.q},${cell.r}`);
  }
  const congested = buildFlowField(map, "ally", {
    tick: 0,
    passabilityVersion: 1,
    goalVersion: 1,
    goalOverride: [goal],
    congestionKeys: congestedKeys,
  });
  const probe = ax(9, 4);
  const baseDistance = flowDistanceAt(base, probe);
  const congestedDistance = flowDistanceAt(congested, probe);
  assert.ok(baseDistance !== null && congestedDistance !== null);
  assert.ok(
    congestedDistance > baseDistance,
    `occupied cell should raise path cost (${baseDistance} -> ${congestedDistance})`,
  );
  const again = buildFlowField(map, "ally", {
    tick: 0,
    passabilityVersion: 1,
    goalVersion: 1,
    goalOverride: [goal],
    congestionKeys: congestedKeys,
  });
  assert.equal(flowDistanceAt(again, probe), congestedDistance);
});
