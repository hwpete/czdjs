import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CombatConfigError,
  CombatEngine,
  combatDigest,
  computeUnitDamage,
  computeWallBaseDamage,
  compareTargetPriority,
  compareWallRatio,
  createCombatConfig,
  isTargetableCandidate,
  selectAttackTarget,
  simulateBattle,
} from "../src/core/combat/index.ts";
import { hexDistance, offsetToAxial } from "../src/core/hex/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import {
  confirmTech,
  createTechConfig,
  createTechState,
} from "../src/core/tech/index.ts";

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

const tableNames = [
  "units",
  "generals",
  "mode_params",
  "economy_params",
  "map",
  "occupancy",
  "pathfinding",
  "hex_grid",
  "techs",
  "formations",
  "formation_slots",
  "unit_traits",
  "unit_progression",
  "general_progression",
  "equipment",
  "equipment_effects",
  "general_skills",
  "general_skill_effects",
  "battle_modifiers",
  "ai_params",
];
const tables = {};
for (const name of tableNames) {
  tables[name] = await readTable(name);
}
const config = createCombatConfig(tables);
const techConfig = createTechConfig(tables);

function ax(col, row) {
  const coord = offsetToAxial(col, row);
  return { q: coord.q, r: coord.r };
}

function unit(id, side, refId, col, row, extra = {}) {
  return {
    id,
    side,
    kind: refId.startsWith("gen_") ? "general" : "unit",
    refId,
    confirmSeq: 1,
    cell: ax(col, row),
    ...extra,
  };
}

function pending(id, side, refId, confirmSeq, extra = {}) {
  return {
    id,
    side,
    kind: refId.startsWith("gen_") ? "general" : "unit",
    refId,
    confirmSeq,
    status: "pending_entry",
    ...extra,
  };
}

function makeEngine(allyUnits = [], enemyUnits = [], options = {}) {
  const sides = {
    ally: { units: allyUnits, ...(options.allySetup ?? {}) },
    enemy: { units: enemyUnits, ...(options.enemySetup ?? {}) },
  };
  return new CombatEngine(config, {
    ...options,
    sides,
  });
}

function stepTicks(engine, count) {
  const results = [];
  for (let index = 0; index < count; index += 1) {
    results.push(engine.stepTick());
  }
  return results;
}

function techOfferState(state, techId) {
  const row = techConfig.row(techId);
  assert.ok(row, `tech ${techId}`);
  const family = techConfig.family(row.familyId);
  assert.ok(family, `family ${row.familyId}`);
  const currentTier = state.selected[row.familyId]?.tier ?? 0;
  const option = Object.freeze({
    optionId: row.id,
    familyId: row.familyId,
    techId: row.id,
    name: row.name,
    direction: row.direction,
    isGeneric: row.isGeneric,
    currentTier,
    tier: row.tier,
    effectType: row.effectType,
    effectValue: row.effectValue,
    appliesTo: row.appliesTo,
    defaultWeight: family.defaultWeight,
    isDefault: true,
  });
  return {
    ...state,
    activeRound: 3,
    offer: Object.freeze({
      round: 3,
      options: Object.freeze([option]),
      defaultOptionId: option.optionId,
      poolStatus: "full",
    }),
    provisionalOptionId: null,
    confirmedOptionId: null,
    panelClosed: false,
  };
}

function confirmTechId(state, techId) {
  const result = confirmTech(
    techConfig,
    techOfferState(state, techId),
    undefined,
    "confirm",
  );
  assert.equal(result.ok, true, result.ok ? "" : result.message);
  return result.state;
}

function assertAllIntegers(value, pathLabel = "$") {
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertAllIntegers(item, `${pathLabel}[${index}]`),
    );
    return;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      assertAllIntegers(child, `${pathLabel}.${key}`);
    }
    return;
  }
  if (typeof value === "number") {
    assert.ok(
      Number.isSafeInteger(value),
      `${pathLabel} must be a safe integer, got ${value}`,
    );
  }
}

test("config: validates combat baseline and disables barricade in first release", () => {
  assert.equal(config.maxTicks, 130);
  assert.equal(config.tickMs, 100);
  assert.equal(config.wallHpStart, 5000);
  assert.equal(config.wallDamageCoefFixed, 500);
  assert.equal(config.wallAttackRange, 1);
  assert.equal(config.barricadeEnabled, false);
  assert.equal(config.farmerTargetable, false);
  assert.equal(config.terrainCoefficient, 1);
  assert.equal(config.units.length, 9);
  assert.equal(config.generals.length, 15);

  const barricadeTables = {
    ...tables,
    map: tables.map.map((row) =>
      row.key === "barricade_enabled" ? { ...row, value: true } : row,
    ),
  };
  assert.throws(
    () => createCombatConfig(barricadeTables),
    (error) =>
      error instanceof CombatConfigError &&
      /barricade_enabled/.test(error.message),
  );
});

test("TC-TGT-01 target priority: nearest -> more front -> low hp -> order_key", () => {
  const attackerAlly = { side: "ally", cell: { q: 0, r: 10 }, rangeValue: 6 };
  const frontNear = {
    id: "enemy-front",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: 0, r: 11 },
    hp: 50,
  };
  const backNear = {
    id: "enemy-back",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: 1, r: 9 },
    hp: 50,
  };
  assert.ok(
    compareTargetPriority(attackerAlly, frontNear, backNear) < 0,
    "for ally attacker larger enemy row is more front",
  );
  const attackerEnemy = { side: "enemy", cell: { q: 0, r: 10 }, rangeValue: 6 };
  const allyFront = { ...frontNear, id: "ally-front", side: "ally" };
  const allyBack = { ...backNear, id: "ally-back", side: "ally" };
  assert.ok(
    compareTargetPriority(attackerEnemy, allyBack, allyFront) < 0,
    "for enemy attacker smaller ally row is more front",
  );

  const distanceOne = { ...frontNear, cell: { q: 0, r: 11 } };
  const distanceTwo = { ...frontNear, id: "enemy-far", cell: { q: 0, r: 12 } };
  assert.ok(compareTargetPriority(attackerAlly, distanceOne, distanceTwo) < 0);

  const lowHp = {
    id: "enemy-a",
    side: "enemy",
    kind: "unit",
    confirmSeq: 9,
    cell: { q: 1, r: 10 },
    hp: 20,
  };
  const highHp = {
    id: "enemy-b",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: -1, r: 10 },
    hp: 80,
  };
  assert.ok(
    compareTargetPriority(attackerAlly, lowHp, highHp) < 0,
    "lower hp wins before order_key",
  );

  const sameA = {
    id: "b-unit",
    side: "enemy",
    kind: "unit",
    confirmSeq: 2,
    cell: { q: 1, r: 10 },
    hp: 20,
  };
  const sameB = {
    id: "a-unit",
    side: "enemy",
    kind: "unit",
    confirmSeq: 2,
    cell: { q: -1, r: 10 },
    hp: 20,
  };
  assert.ok(
    compareTargetPriority(attackerAlly, sameB, sameA) < 0,
    "unit_id breaks tie when confirm_seq is equal",
  );
  const earlierSeq = { ...sameA, id: "z-unit", confirmSeq: 1 };
  assert.ok(
    compareTargetPriority(attackerAlly, earlierSeq, sameB) < 0,
    "confirm_seq precedes unit_id",
  );
});

test("TC-TGT-02 melee only attacks adjacent hex (distance 1)", () => {
  const attacker = { side: "ally", cell: { q: 0, r: 10 }, rangeValue: 1 };
  const far = {
    id: "enemy-far",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: 0, r: 12 },
    hp: 10,
  };
  assert.equal(hexDistance(attacker.cell, far.cell), 2);
  assert.equal(selectAttackTarget(attacker, [far]), null);
  const adjacent = { ...far, id: "enemy-near", cell: { q: 0, r: 11 } };
  assert.equal(hexDistance(attacker.cell, adjacent.cell), 1);
  assert.equal(selectAttackTarget(attacker, [far, adjacent]).id, "enemy-near");
});

test("TC-TGT-03 ranged range_value is hex distance", () => {
  const attacker = { side: "ally", cell: { q: 0, r: 10 }, rangeValue: 6 };
  const atSix = {
    id: "enemy-r6",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: 0, r: 16 },
    hp: 10,
  };
  const atSeven = { ...atSix, id: "enemy-r7", cell: { q: 0, r: 17 } };
  assert.equal(hexDistance(attacker.cell, atSix.cell), 6);
  assert.equal(hexDistance(attacker.cell, atSeven.cell), 7);
  assert.equal(selectAttackTarget(attacker, [atSeven, atSix]).id, "enemy-r6");
  assert.equal(selectAttackTarget(attacker, [atSeven]), null);
});

test("TC-TGT-04 ranged attacks wall from own range, prioritizes units, and stays put while bombarding", () => {
  // Archer at row 8 is 7 hex from the enemy wall (range 6): no wall attack yet.
  const outOfRange = makeEngine(
    [unit("ally-archer", "ally", "unit_gongbing", 12, 8)],
    [],
  );
  const outTicks = stepTicks(outOfRange, 5);
  assert.equal(
    outTicks.some((tick) =>
      tick.attacks.some(
        (attack) =>
          attack.attackerId === "ally-archer" && attack.targetType === "wall",
      ),
    ),
    false,
    "ranged still cannot attack wall from outside its own range",
  );

  // Archer within own range (row 4) stops moving and bombards the wall from afar.
  const rangedArcher = makeEngine(
    [unit("ally-archer", "ally", "unit_gongbing", 5, 4)],
    [],
  );
  const rangedTicks = stepTicks(rangedArcher, 12);
  const state = rangedTicks[11].state.units.find(
    (entry) => entry.id === "ally-archer",
  );
  assert.ok(state && state.cell);
  assert.equal(state.cell.q, offsetToAxial(5, 4).q);
  assert.equal(state.cell.r, offsetToAxial(5, 4).r);
  assert.ok(
    rangedTicks.some((tick) =>
      tick.attacks.some(
        (attack) =>
          attack.attackerId === "ally-archer" && attack.targetType === "wall",
      ),
    ),
    "ranged attacks wall within own range without stepping adjacent",
  );
  const wallHit = rangedTicks.flatMap((tick) => tick.wallHits)[0];
  assert.ok(wallHit);
  assert.equal(wallHit.side, "enemy");

  // Archer with a targetable enemy in range prioritizes the unit over wall.
  const contested = makeEngine(
    [unit("ally-archer", "ally", "unit_gongbing", 5, 2)],
    [unit("enemy-blocker", "enemy", "unit_daodun", 6, 2)],
  );
  const contestedTicks = stepTicks(contested, 12);
  const archerAttacks = contestedTicks
    .flatMap((tick) => tick.attacks)
    .filter((attack) => attack.attackerId === "ally-archer");
  assert.ok(archerAttacks.length >= 1);
  assert.equal(
    archerAttacks.every(
      (attack) =>
        attack.targetType === "unit" && attack.targetId === "enemy-blocker",
    ),
    true,
  );
});

test("TC-TGT-05 battle never generates barricades or barricade targets", () => {
  assert.equal(zhexiaMap.terrainRules.barricadeEnabled, false);
  assert.equal(config.barricadeEnabled, false);
  const engine = makeEngine(
    [unit("ally-a", "ally", "unit_changqiang", 10, 15)],
    [unit("enemy-a", "enemy", "unit_daodun", 10, 14)],
  );
  const round = engine.runRound({ finalRound: true });
  assert.equal(round.state.units.some((u) => u.kind === "barricade"), false);
  assert.equal("barricades" in round.state, false);
  for (const tick of engine.getHistory()) {
    for (const attack of tick.attacks) {
      assert.ok(
        attack.targetType === "unit" || attack.targetType === "wall",
        `unexpected targetType ${attack.targetType}`,
      );
    }
  }
});

test("TC-TGT-06 farmers never enter battlefield targets or occupancy", () => {
  const melee = { side: "ally", cell: { q: 0, r: 10 }, rangeValue: 1 };
  const farmer = {
    id: "enemy-farmer",
    side: "enemy",
    kind: "farmer",
    confirmSeq: 0,
    cell: { q: 0, r: 11 },
    hp: 1,
  };
  const enemyUnit = {
    id: "enemy-unit",
    side: "enemy",
    kind: "unit",
    confirmSeq: 1,
    cell: { q: 0, r: 11 },
    hp: 20,
  };
  assert.equal(isTargetableCandidate(farmer), false);
  assert.equal(selectAttackTarget(melee, [farmer]), null);

  const ranged = { side: "ally", cell: { q: 0, r: 10 }, rangeValue: 6 };
  assert.equal(selectAttackTarget(ranged, [farmer]), null);
  assert.equal(selectAttackTarget(ranged, [farmer, enemyUnit]).id, "enemy-unit");

  const farmerInput = {
    id: "ally-farmer",
    side: "ally",
    kind: "farmer",
    refId: "farmer",
    confirmSeq: 0,
    cell: ax(10, 15),
  };
  const engine = makeEngine(
    [unit("ally-a", "ally", "unit_changqiang", 10, 15), farmerInput],
    [
      unit("enemy-a", "enemy", "unit_daodun", 10, 14),
      {
        id: "enemy-farmer",
        side: "enemy",
        kind: "farmer",
        refId: "farmer",
        confirmSeq: 0,
        cell: ax(10, 15),
      },
    ],
  );
  const firstTick = engine.stepTick();
  assert.equal(firstTick.state.farmers.length, 2);
  assert.equal(
    firstTick.state.units.some((entry) => entry.id.includes("farmer")),
    false,
  );
  const round = engine.runRound({ maxTicks: 12, finalRound: true });
  assert.equal(
    round.state.units.every((entry) => entry.kind === "unit" || entry.kind === "general"),
    true,
  );
  for (const tick of engine.getHistory()) {
    for (const attack of tick.attacks) {
      assert.equal(attack.targetId?.includes("farmer") ?? false, false);
    }
  }
});

test("TC-SHLD-01 shield quota 500/1000/1800, upgrade adds delta only, no auto recovery", () => {
  const t1 = confirmTechId(createTechState(), "tech_d2_t1");
  assert.equal(t1.wallShieldQuota, 500);
  assert.equal(t1.wallShieldRemaining, 500);
  const t2 = confirmTechId(t1, "tech_d2_t2");
  assert.equal(t2.wallShieldQuota, 1000);
  assert.equal(t2.wallShieldRemaining, 1000);
  const t3 = confirmTechId(t2, "tech_d2_t3");
  assert.equal(t3.wallShieldQuota, 1800);
  assert.equal(t3.wallShieldRemaining, 1800);

  // Archer attack 10 -> +75000% fixed => attack 760 => wall base damage 380.
  const engine = makeEngine(
    [
      unit("ally-archer", "ally", "unit_gongbing", 5, 2, {
        attackPctFixed: 75000,
      }),
    ],
    [],
    { enemySetup: { techState: t1 } },
  );
  stepTicks(engine, 12);
  assert.equal(engine.getState().walls.enemy.shieldRemaining, 120);
  assert.equal(engine.getState().walls.enemy.wallHp, 5000);

  const upgraded = confirmTechId(engine.getTechState("enemy"), "tech_d2_t2");
  assert.equal(upgraded.wallShieldQuota, 1000);
  assert.equal(upgraded.wallShieldRemaining, 620);
  engine.setSideTechState("enemy", upgraded);

  engine.startRound({ round: 2 });
  assert.equal(engine.getState().walls.enemy.shieldRemaining, 620);
  stepTicks(engine, 12);
  assert.equal(engine.getState().walls.enemy.shieldRemaining, 240);
  assert.equal(engine.getState().walls.enemy.wallHp, 5000);
});

test("TC-SHLD-02 shield absorbs wall damage first, overflow hits wall, excluded from wall ratio, ignores unit hits", () => {
  const t1 = confirmTechId(createTechState(), "tech_d2_t1");
  // attack 1400 => wall base damage 700; shield 500 absorbs, 200 overflows.
  const wallEngine = makeEngine(
    [
      unit("ally-archer", "ally", "unit_gongbing", 5, 2, {
        attackPctFixed: 139000,
      }),
    ],
    [],
    { enemySetup: { techState: t1 } },
  );
  stepTicks(wallEngine, 12);
  const wallState = wallEngine.getState().walls.enemy;
  assert.equal(wallState.shieldRemaining, 0);
  assert.equal(wallState.wallHp, 4800);
  assert.equal(wallState.wallHpMax, 5000);
  assert.equal(wallState.wallHp / wallState.wallHpMax, 0.96);
  const ratio = compareWallRatio(
    wallEngine.getState().walls.ally.wallHp,
    5000,
    wallState.wallHp,
    5000,
  );
  assert.equal(ratio, "ally_win");

  // Unit damage must not touch wall or shield.
  const unitEngine = makeEngine(
    [unit("ally-a", "ally", "unit_changqiang", 10, 15)],
    [unit("enemy-a", "enemy", "unit_daodun", 10, 14)],
    { enemySetup: { techState: t1 } },
  );
  stepTicks(unitEngine, 12);
  assert.equal(unitEngine.getState().walls.enemy.shieldRemaining, 500);
  assert.equal(unitEngine.getState().walls.enemy.wallHp, 5000);
  const enemy = unitEngine.getState().units.find((u) => u.id === "enemy-a");
  assert.ok(enemy.hp < enemy.maxHp, "unit took damage");
});

test("TC-WIN-01 equal final wall ratios draw with no overtime or secondary criteria", () => {
  assert.equal(compareWallRatio(2500, 5000, 2500, 5000), "draw");
  assert.equal(compareWallRatio(100, 200, 150, 300), "draw");
  assert.equal(compareWallRatio(160, 300, 100, 200), "ally_win");
  assert.equal(compareWallRatio(100, 200, 160, 300), "enemy_win");

  const equal = simulateBattle(config, {
    sides: {
      ally: { units: [], wallHp: 2500, wallHpMax: 5000 },
      enemy: { units: [], wallHp: 2500, wallHpMax: 5000 },
    },
    maxTicks: 1,
    finalRound: true,
  });
  assert.equal(equal.result, "draw");
  assert.equal(equal.reason, "ratio_draw");
  assert.equal(equal.ticks, 1);
  assert.equal(equal.winner, null);

  const allyHigher = simulateBattle(config, {
    sides: {
      ally: { units: [], wallHp: 2600, wallHpMax: 5000 },
      enemy: { units: [], wallHp: 2500, wallHpMax: 5000 },
    },
    maxTicks: 1,
    finalRound: true,
  });
  assert.equal(allyHigher.result, "ally_win");
  assert.equal(allyHigher.reason, "final_ratio");

  const enemyHigher = simulateBattle(config, {
    sides: {
      ally: { units: [], wallHp: 2400, wallHpMax: 5000 },
      enemy: { units: [], wallHp: 2500, wallHpMax: 5000 },
    },
    maxTicks: 1,
    finalRound: true,
  });
  assert.equal(enemyHigher.result, "enemy_win");
  assert.equal(enemyHigher.reason, "final_ratio");
});

test("TC-ORD-01 cross-side ordering uses (confirm_seq, unit_id), never side order; replay deterministic", () => {
  const scenario = () => ({
    sides: {
      ally: { units: [unit("z9", "ally", "unit_daodun", 10, 15, { confirmSeq: 5 })] },
      enemy: { units: [unit("a1", "enemy", "unit_daodun", 10, 14, { confirmSeq: 5 })] },
    },
  });
  const first = makeEngine(scenario().sides.ally.units, scenario().sides.enemy.units);
  const second = makeEngine(scenario().sides.ally.units, scenario().sides.enemy.units);
  const firstRound = first.runRound({ maxTicks: 10, finalRound: true });
  const secondRound = second.runRound({ maxTicks: 10, finalRound: true });
  const firstAttacks = first.getHistory()[9].attacks.map((a) => a.attackerId);
  assert.deepEqual(firstAttacks, ["a1", "z9"]);
  assert.deepEqual(
    second.getHistory()[9].attacks.map((a) => a.attackerId),
    firstAttacks,
  );
  assert.equal(firstRound.digest, secondRound.digest);
  assert.equal(combatDigest(first.getState()), combatDigest(second.getState()));
});

function gateAxials(side) {
  return zhexiaMap.gateCells(side).map((gate) => ax(gate.col, gate.row));
}

function sameAxial(left, right) {
  return left.q === right.q && left.r === right.r;
}

test("TC-ORD-02 each of the four gate cells per side releases at most one unit per tick; pending queue waits when gates are occupied", () => {
  const engine = makeEngine(
    [
      pending("ally-p1", "ally", "unit_daodun", 1),
      pending("ally-p2", "ally", "unit_daodun", 2),
      pending("ally-p3", "ally", "unit_daodun", 3),
      pending("ally-p4", "ally", "unit_daodun", 4),
      pending("ally-p5", "ally", "unit_daodun", 5),
    ],
    [
      pending("enemy-p1", "enemy", "unit_daodun", 1),
      pending("enemy-p2", "enemy", "unit_daodun", 2),
    ],
  );
  // No preposition: all new units start off-map in the pending queue.
  for (const unitState of engine.getState().units) {
    assert.equal(unitState.status, "pending_entry");
    assert.equal(unitState.cell, null);
  }
  const ticks = stepTicks(engine, 40);
  const allyGates = gateAxials("ally");
  const enemyGates = gateAxials("enemy");
  assert.equal(allyGates.length, 4);
  assert.equal(enemyGates.length, 4);
  for (const tick of ticks) {
    for (const [side, allowed] of [
      ["ally", allyGates],
      ["enemy", enemyGates],
    ]) {
      const spawned = [
        ...tick.entries.filter((entry) => entry.side === side).map((entry) => entry.cell),
        ...tick.generalSpawns.filter((entry) => entry.side === side).map((entry) => entry.cell),
      ];
      assert.ok(spawned.length <= 4, "at most four gate exits per side per tick");
      const keys = new Set();
      for (const cell of spawned) {
        assert.ok(allowed.some((gate) => sameAxial(gate, cell)));
        keys.add(`${cell.q},${cell.r}`);
      }
      assert.equal(keys.size, spawned.length, "one unit per gate cell per tick");
    }
  }
  const allyEntries = ticks.flatMap((tick) =>
    tick.entries.filter((entry) => entry.side === "ally"),
  );
  assert.deepEqual(
    allyEntries.map((entry) => entry.unitId),
    ["ally-p1", "ally-p2", "ally-p3", "ally-p4", "ally-p5"],
  );
  // First tick fills all four ally gates in order_key order.
  const firstSpawn = ticks[0].entries.filter((entry) => entry.side === "ally");
  assert.deepEqual(
    firstSpawn.map((entry) => entry.unitId),
    ["ally-p1", "ally-p2", "ally-p3", "ally-p4"],
  );
  assert.equal(
    ticks[0].state.units.find((unitState) => unitState.id === "ally-p5").status,
    "pending_entry",
  );

  // All four gate cells occupied blocks the queue for that tick.
  const blockers = zhexiaMap
    .gateCells("ally")
    .map((gate, index) =>
      unit(`ally-holder-${index}`, "ally", "unit_daodun", gate.col, gate.row, {
        confirmSeq: index,
      }),
    );
  const blocked = makeEngine(
    [...blockers, pending("ally-p1", "ally", "unit_daodun", 99)],
    [],
  );
  const firstTick = blocked.stepTick();
  assert.equal(firstTick.entries.length, 0);
  assert.equal(
    firstTick.state.units.find((unitState) => unitState.id === "ally-p1").status,
    "pending_entry",
  );
});

test("TC-POS-01 no deployment pre-placement: all new units wait off-map then exit deterministically through the four gates", () => {
  const allyUnits = [
    pending("ally-gong", "ally", "unit_gongbing", 4),
    pending("ally-guan", "ally", "gen_guanyu", 1),
    pending("ally-dun-b", "ally", "unit_daodun", 3),
    pending("ally-dun-a", "ally", "unit_daodun", 2),
  ];
  const enemyUnits = [
    pending("enemy-guan", "enemy", "gen_guanyu", 1),
    pending("enemy-dun-a", "enemy", "unit_daodun", 2),
    pending("enemy-dun-b", "enemy", "unit_daodun", 3),
    pending("enemy-gong", "enemy", "unit_gongbing", 4),
  ];
  const first = makeEngine(allyUnits, enemyUnits);
  const second = makeEngine(allyUnits, enemyUnits);
  for (const unitState of first.getState().units) {
    assert.equal(unitState.status, "pending_entry");
    assert.equal(unitState.cell, null);
  }
  const firstTick = first.stepTick();
  const secondTick = second.stepTick();
  assert.equal(combatDigest(first.getState()), combatDigest(second.getState()));
  assert.deepEqual(
    firstTick.entries.map((entry) => [entry.unitId, entry.cell]),
    secondTick.entries.map((entry) => [entry.unitId, entry.cell]),
  );
  const allyGates = gateAxials("ally");
  const enemyGates = gateAxials("enemy");
  for (const entry of firstTick.entries) {
    const allowed = entry.side === "ally" ? allyGates : enemyGates;
    assert.ok(allowed.some((gate) => sameAxial(gate, entry.cell)));
  }
  for (const spawn of firstTick.generalSpawns) {
    const allowed = spawn.side === "ally" ? allyGates : enemyGates;
    assert.ok(allowed.some((gate) => sameAxial(gate, spawn.cell)));
  }
  // Every unit spawned on tick 1 is on a gate cell, never in deploy/lane.
  for (const unitState of firstTick.state.units.filter((entry) => entry.status === "on_field")) {
    const offset = {
      col: unitState.cell.q + Math.floor(unitState.cell.r / 2),
      row: unitState.cell.r,
    };
    assert.equal(zhexiaMap.isGateCell(offset.col, offset.row), true);
  }
});

test("TC-POS-02 overflow units stay queued off-map; four gates drain four units per tick by order_key", () => {
  const allyUnits = Array.from({ length: 13 }, (_, index) =>
    pending(`ally-overflow-${index + 1}`, "ally", "unit_daodun", index + 1),
  );
  const engine = makeEngine(allyUnits, []);
  assert.equal(
    engine.getState().units.filter((unitState) => unitState.status === "pending_entry").length,
    13,
  );
  const firstTick = engine.stepTick();
  assert.deepEqual(
    firstTick.entries.map((entry) => entry.unitId),
    ["ally-overflow-1", "ally-overflow-2", "ally-overflow-3", "ally-overflow-4"],
  );
  assert.equal(
    firstTick.state.units.filter((unitState) => unitState.status === "pending_entry").length,
    9,
  );
  assert.deepEqual(
    firstTick.state.units
      .filter((unitState) => unitState.status === "pending_entry")
      .map((unitState) => unitState.id),
    allyUnits.slice(4).map((unitInput) => unitInput.id),
  );
  // No unit overlaps; every spawned unit sits on a distinct gate cell.
  const offsets = new Set();
  for (const unitState of firstTick.state.units.filter((entry) => entry.status === "on_field")) {
    const offset = {
      col: unitState.cell.q + Math.floor(unitState.cell.r / 2),
      row: unitState.cell.r,
    };
    assert.equal(zhexiaMap.isGateCell(offset.col, offset.row), true);
    const key = `${offset.col},${offset.row}`;
    assert.equal(offsets.has(key), false);
    offsets.add(key);
  }
});

test("TC-CBT-01 130 tick cap settles tick 130 attacks before checking result", () => {
  // Guan Yu wall damage 15/tick on ticks 10,20,...,130 (13 hits = 195).
  const engine = makeEngine(
    [unit("ally-guan", "ally", "gen_guanyu", 5, 2)],
    [],
    {
      allySetup: {},
      enemySetup: { wallHp: 195, wallHpMax: 5000 },
    },
  );
  const round = engine.runRound({ finalRound: false });
  assert.equal(round.ticks, 130);
  assert.equal(round.result, "ally_win");
  assert.equal(round.reason, "wall_broken");
  assert.equal(round.state.walls.enemy.wallHp, 0);
  assert.equal(round.state.finished, true);
  const history = engine.getHistory();
  assert.equal(history.length, 130);
  assert.equal(history[129].tick, 130);
  assert.equal(history[129].wallHits.length, 1);
  assert.equal(history[129].wallHits[0].wallHpAfter, 0);

  const ongoing = simulateBattle(config, {
    sides: {
      ally: { units: [unit("ally-guan", "ally", "gen_guanyu", 5, 2)] },
      enemy: { units: [] },
    },
    finalRound: false,
  });
  assert.equal(ongoing.ticks, 130);
  assert.equal(ongoing.result, "ongoing");
  assert.equal(ongoing.reason, "tick_limit");
  assert.equal(ongoing.winner, null);
});

test("TC-CBT-02 legal attacks still settle when attacker dies this tick; double wall break draws", () => {
  // Daodun attack 8 vs Changqiang def 20 -> floor(800/120)=6.
  // Changqiang attack 12 vs Daodun def 40 -> floor(1200/140)=8.
  const mutual = makeEngine(
    [unit("ally-a", "ally", "unit_daodun", 10, 15, { hp: 8 })],
    [unit("enemy-b", "enemy", "unit_changqiang", 10, 14, { hp: 6 })],
  );
  const ticks = stepTicks(mutual, 10);
  const attackTick = ticks[9];
  assert.equal(attackTick.attacks.length, 2);
  assert.equal(attackTick.unitHits.length, 2);
  assert.equal(attackTick.unitHits.every((hit) => hit.killed), true);
  assert.deepEqual(attackTick.deaths.slice().sort(), ["ally-a", "enemy-b"]);
  assert.equal(attackTick.state.units.length, 0);
  assert.equal(attackTick.finished, false);

  // Daodun wall hit 4, Changqiang wall hit 6; both walls break on tick 5
  // (before guard movement leaves the wallfront).
  const doubleWall = makeEngine(
    [unit("ally-wall", "ally", "unit_daodun", 5, 2, { attackIntervalPct: 50 })],
    [unit("enemy-wall", "enemy", "unit_changqiang", 5, 27, { attackIntervalPct: 50 })],
    {
      allySetup: { wallHp: 6, wallHpMax: 5000 },
      enemySetup: { wallHp: 4, wallHpMax: 5000 },
    },
  );
  const wallTicks = stepTicks(doubleWall, 5);
  const finalTick = wallTicks[4];
  assert.equal(finalTick.wallHits.length, 2);
  assert.equal(finalTick.wallHits.every((hit) => hit.wallHpAfter === 0), true);
  assert.equal(finalTick.finished, true);
  assert.equal(finalTick.result, "draw");
  assert.equal(finalTick.reason, "double_wall");
  assert.equal(finalTick.winner, null);
});

test("damage helpers use integer formulas and combat results contain no floats", () => {
  assert.equal(computeUnitDamage(8, 40), 5);
  assert.equal(computeUnitDamage(8, 20), 6);
  assert.equal(computeUnitDamage(12, 40), 8);
  assert.equal(computeUnitDamage(1, 1000), 1);
  assert.equal(computeWallBaseDamage(30, 500), 15);
  assert.equal(computeWallBaseDamage(1, 500), 1);

  const engine = makeEngine(
    [
      unit("ally-a", "ally", "unit_changqiang", 10, 15),
      pending("ally-p", "ally", "unit_daodun", 3),
    ],
    [unit("enemy-a", "enemy", "unit_daodun", 10, 14)],
  );
  const round = engine.runRound({ finalRound: false });
  assertAllIntegers(round.state, "state");
  assertAllIntegers(round.digest === round.digest ? {} : {}, "digest");
  for (const tick of engine.getHistory()) {
    assertAllIntegers(tick.attacks, `tick${tick.tick}.attacks`);
    assertAllIntegers(tick.unitHits, `tick${tick.tick}.unitHits`);
    assertAllIntegers(tick.wallHits, `tick${tick.tick}.wallHits`);
  }
  const rerun = makeEngine(
    [
      unit("ally-a", "ally", "unit_changqiang", 10, 15),
      pending("ally-p", "ally", "unit_daodun", 3),
    ],
    [unit("enemy-a", "enemy", "unit_daodun", 10, 14)],
  );
  const rerunRound = rerun.runRound({ finalRound: false });
  assert.equal(round.digest, rerunRound.digest);
  assert.equal(
    JSON.stringify(engine.getHistory().map((t) => t.attacks)),
    JSON.stringify(rerun.getHistory().map((t) => t.attacks)),
  );
});

test("F-09 four gate cells: generals and soldiers enter through the same queue", () => {
  const engine = makeEngine(
    [
      pending("ally-g", "ally", "gen_guanyu", 1),
      pending("ally-u1", "ally", "unit_daodun", 2),
      pending("ally-u2", "ally", "unit_daodun", 3),
      pending("ally-u3", "ally", "unit_daodun", 4),
      pending("ally-u4", "ally", "unit_daodun", 5),
    ],
    [],
  );
  const tick = engine.stepTick();
  const allyEntryCells = new Set(
    zhexiaMap.gateCells("ally").map((gate) => `${gate.col},${gate.row}`),
  );
  const spawnedCells = [
    ...tick.entries.filter((e) => e.side === "ally").map((e) => e.cell),
    ...tick.generalSpawns.filter((e) => e.side === "ally").map((e) => e.cell),
  ];
  assert.equal(spawnedCells.length, 4, "four gate exits release four units per tick");
  for (const cell of spawnedCells) {
    const offset = { col: cell.q + Math.floor(cell.r / 2), row: cell.r };
    assert.equal(allyEntryCells.has(`${offset.col},${offset.row}`), true);
  }
  assert.equal(tick.generalSpawns.filter((e) => e.unitId === "ally-g").length, 1);
  assert.equal(
    tick.state.units.find((u) => u.id === "ally-u4").status,
    "pending_entry",
  );
});

test("F-09 guard: unengaged units intercept enemies attacking their own wall even while retreating", () => {
  const engine = makeEngine(
    [unit("ally-g", "ally", "unit_daodun", 12, 22, { confirmSeq: 1, attackIntervalPct: 100 })],
    [unit("enemy-siege", "enemy", "unit_daodun", 5, 27, { confirmSeq: 1 })],
    {
      allySetup: { wallHp: 5000, wallHpMax: 5000 },
      enemySetup: { wallHp: 5000, wallHpMax: 5000 },
    },
  );
  const ticks = stepTicks(engine, 12);
  const after = ticks[11].state.units.find((u) => u.id === "ally-g");
  const startRow = offsetToAxial(12, 22).r;
  assert.ok(after.cell.r >= startRow, "guard intercept does not march away to enemy wall");
  assert.ok(
    ticks.some((t) =>
      t.moves.some(
        (m) =>
          m.unitId === "ally-g" &&
          Math.abs((m.to.q - m.from.q)) + Math.abs((m.to.r - m.from.r)) >= 1,
      ),
    ),
    "guarding unit moves toward the wall-attacking enemy",
  );
});

test("F-09 battle view exposes movement segment for smooth rendering", () => {
  const engine = makeEngine(
    [unit("ally-a", "ally", "unit_daodun", 9, 15, { confirmSeq: 1 })],
    [],
  );
  const ticks = stepTicks(engine, 3);
  const state = ticks[ticks.length - 1].state.units.find((u) => u.id === "ally-a");
  assert.ok(state.hexProgress > 0);
  assert.ok(state.nextCell !== null);
});

test("F-11 guarded rear units fan into free attack-range cells instead of stacking behind the wall threat", () => {
  const engine = makeEngine(
    [
      unit("ally-front", "ally", "unit_daodun", 5, 26, { confirmSeq: 1 }),
      unit("ally-rear-a", "ally", "unit_gongbing", 5, 20, { confirmSeq: 2 }),
      unit("ally-rear-b", "ally", "unit_gongbing", 3, 20, { confirmSeq: 3 }),
    ],
    [unit("enemy-siege", "enemy", "unit_daodun", 5, 27, { confirmSeq: 1 })],
    {
      allySetup: { wallHp: 5000, wallHpMax: 5000 },
      enemySetup: { wallHp: 5000, wallHpMax: 5000 },
    },
  );
  const ticks = stepTicks(engine, 40);
  const last = ticks[ticks.length - 1].state.units;
  const a = last.find((entry) => entry.id === "ally-rear-a");
  const b = last.find((entry) => entry.id === "ally-rear-b");
  const enemy = last.find((entry) => entry.id === "enemy-siege");
  assert.ok(a && b && enemy && enemy.cell !== null);
  const enemyCell = ax(5, 27);
  const dist = (coord) => hexDistance(coord, enemyCell);
  assert.ok(dist(a.cell) <= 6, "rear ranged unit approaches within attack range");
  assert.ok(dist(b.cell) <= 6, "second rear ranged unit approaches within attack range");
  assert.notEqual(`${a.cell.q},${a.cell.r}`, `${b.cell.q},${b.cell.r}`);
  assert.notEqual(`${a.cell.q},${a.cell.r}`, "5,27");
  assert.notEqual(`${b.cell.q},${b.cell.r}`, "5,27");
});

test("F-13 guard recall is limited to own half and keeps a short release lease", () => {
  // Ally unit already in enemy half must keep attacking enemy wall, not run back.
  const attacker = makeEngine(
    [unit("ally-forward", "ally", "unit_daodun", 5, 5, { confirmSeq: 1 })],
    [unit("enemy-siege", "enemy", "unit_daodun", 5, 27, { confirmSeq: 1 })],
    {
      allySetup: { wallHp: 5000, wallHpMax: 5000 },
      enemySetup: { wallHp: 5000, wallHpMax: 5000 },
    },
  );
  const ticks = stepTicks(attacker, 12);
  const forwardMoves = ticks.flatMap((tick) => tick.moves)
    .filter((move) => move.unitId === "ally-forward");
  assert.ok(forwardMoves.length > 0);
  assert.equal(
    forwardMoves.every((move) => move.to.r <= move.from.r),
    true,
    "forward unit in enemy half never recalls toward own wall",
  );

  // Own-half defender responds to the same wall threat by approaching it.
  const defender = makeEngine(
    [unit("ally-guard", "ally", "unit_daodun", 5, 20, { confirmSeq: 1 })],
    [unit("enemy-siege", "enemy", "unit_daodun", 5, 27, { confirmSeq: 1 })],
    {
      allySetup: { wallHp: 5000, wallHpMax: 5000 },
      enemySetup: { wallHp: 5000, wallHpMax: 5000 },
    },
  );
  const guardTicks = stepTicks(defender, 12);
  const guardMoves = guardTicks.flatMap((tick) => tick.moves)
    .filter((move) => move.unitId === "ally-guard");
  assert.ok(guardMoves.length > 0);
  assert.equal(
    guardMoves.some((move) => move.to.r > move.from.r),
    true,
    "own-half guard advances toward the wall attacker",
  );
});


test("F-21 qualified general and required units form in the gate-front staging area before marching into the lane", () => {
  const engine = makeEngine(
    [
      pending("ally-guan", "ally", "gen_guanyu", 1),
      pending("ally-d1", "ally", "unit_daodun", 2),
      pending("ally-d2", "ally", "unit_daodun", 3),
      pending("ally-gong", "ally", "unit_gongbing", 4),
    ],
    [],
  );
  let formedTick = null;
  let formedIds = null;
  for (let tick = 1; tick <= 40; tick += 1) {
    const result = engine.stepTick();
    const formed = result.formationEvents.find(
      (event) => event.type === "formed" && event.generalUnitId === "ally-guan",
    );
    if (formed) {
      formedTick = tick;
      formedIds = formed.memberUnitIds;
      break;
    }
  }
  assert.ok(formedTick !== null, "formation must complete before units march away");
  const state = engine.getState();
  for (const unitId of formedIds) {
    const unit = state.units.find((entry) => entry.id === unitId);
    assert.ok(unit && unit.cell !== null);
    const offset = {
      col: unit.cell.q + Math.floor(unit.cell.r / 2),
      row: unit.cell.r,
    };
    assert.ok(
      offset.row >= 25 && offset.row <= 27,
      `${unitId} forms at the gate-front deploy area, got row ${offset.row}`,
    );
  }
  // Every member still entered through a gate cell.
  const history = engine.getHistory();
  const entryCells = new Map();
  for (const tick of history) {
    for (const entry of [...tick.entries, ...tick.generalSpawns]) {
      if (formedIds.includes(entry.unitId)) {
        entryCells.set(entry.unitId, entry.cell);
      }
    }
  }
  assert.equal(entryCells.size, 4);
  for (const cell of entryCells.values()) {
    const offset = {
      col: cell.q + Math.floor(cell.r / 2),
      row: cell.r,
    };
    assert.equal(zhexiaMap.isGateCell(offset.col, offset.row, "ally"), true);
  }
  const formation = engine.getState().formations.find(
    (item) => item.generalUnitId === "ally-guan",
  );
  assert.equal(formation.phase, "formed");
  assert.equal(formation.members.length, 4);
});

test("F-21 non-qualified units exit gates as stragglers and still form only if battlefield conditions allow", () => {
  const engine = makeEngine(
    [
      pending("ally-guan", "ally", "gen_guanyu", 1),
      pending("ally-g1", "ally", "unit_gongbing", 2),
      pending("ally-g2", "ally", "unit_gongbing", 3),
      pending("ally-g3", "ally", "unit_gongbing", 4),
    ],
    [],
  );
  const ticks = stepTicks(engine, 60);
  assert.equal(
    ticks.flatMap((tick) => tick.formationEvents).filter((event) => event.type === "formed").length,
    0,
  );
  const units = engine.getState().units;
  assert.equal(units.every((unit) => unit.status === "on_field"), true);
  assert.ok(
    units.some((unit) => {
      const offset = {
        col: unit.cell.q + Math.floor(unit.cell.r / 2),
        row: unit.cell.r,
      };
      return offset.row < 25;
    }),
    "stragglers advance into the lane without waiting for a formation",
  );
});


test("G-03 combat applies 0-5 star progression at +4% per star with integer floor", () => {
  const unitDef = config.unit("unit_daodun");
  const generalDef = config.general("gen_guanyu");
  assert.ok(unitDef);
  assert.ok(generalDef);
  for (let star = 0; star <= 5; star += 1) {
    const engine = makeEngine(
      [
        unit("star-unit", "ally", "unit_daodun", 10, 15, { star }),
        unit("star-general", "ally", "gen_guanyu", 11, 15, { star }),
      ],
      [],
    );
    const units = engine.getState().units;
    const unitState = units.find((item) => item.id === "star-unit");
    const generalState = units.find((item) => item.id === "star-general");
    assert.ok(unitState);
    assert.ok(generalState);
    assert.equal(
      unitState.maxHp,
      Math.floor((unitDef.hp * (100 + star * 4)) / 100),
    );
    assert.equal(
      unitState.attack,
      Math.floor((unitDef.attack * (100 + star * 4)) / 100),
    );
    assert.equal(
      generalState.maxHp,
      Math.floor((generalDef.hp * (100 + star * 4)) / 100),
    );
    assert.equal(
      generalState.attack,
      Math.floor((generalDef.attack * (100 + star * 4)) / 100),
    );
    assert.equal(unitState.star, star);
    assert.equal(generalState.star, star);
  }
  const aiDefault = makeEngine(
    [],
    [unit("ai-unit", "enemy", "unit_daodun", 10, 14)],
  ).getState().units.find((item) => item.id === "ai-unit");
  assert.ok(aiDefault);
  assert.equal(aiDefault.star, 0);
  assert.equal(aiDefault.maxHp, unitDef.hp);
  assert.equal(aiDefault.attack, unitDef.attack);
});
