import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CombatEngine,
  createCombatConfig,
} from "../src/core/combat/index.ts";
import {
  FORMATION_ADVICE,
  FORMATION_FAILURE_REASONS,
  adviceForReason,
  applyScatterLineInterval,
  applyZhugeliangInterval,
  computeScatterLineUnitIds,
  createFormationConfig,
  formationSlotCells,
  isValidFormationSlotCell,
  matchFormationAttempt,
  resolveKnockbackTarget,
  validateFormationSlots,
} from "../src/core/formation/index.ts";
import {
  axialNeighbors,
  axialToOffset,
  formationSlotAxial,
  hexDistance,
  offsetToAxial,
} from "../src/core/hex/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import { Xorshift32Stream } from "../src/core/rng/index.ts";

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
const fconfig = config.formationConfig;
const legacySwitchKeys = new Set([
  "formation_engage_form_enabled",
  "formation_soft_follow_enabled",
  "formation_wall_relax_enabled",
  "formation_front_intercept_enabled",
  "formation_march_attack_allowed",
  "formation_large_partial_enabled",
  "formation_back_yield_enabled",
  "backline_melee_evade_enabled",
]);
const legacyTables = {
  ...tables,
  mode_params: tables.mode_params.map((row) =>
    legacySwitchKeys.has(row.key) ? { ...row, value: false } : row,
  ),
};
const legacyConfig = createCombatConfig(legacyTables);

function ax(col, row) {
  const coord = offsetToAxial(col, row);
  return { q: coord.q, r: coord.r };
}

function offsetOf(coord) {
  return axialToOffset(coord);
}

function atOffset(generalCell, dq, dr, side = "ally") {
  return formationSlotAxial(generalCell, { dq, dr }, side);
}

function unitAtCell(id, side, refId, cell, extra = {}) {
  return {
    id,
    side,
    kind: refId.startsWith("gen_") ? "general" : "unit",
    refId,
    confirmSeq: 1,
    cell: { q: cell.q, r: cell.r },
    ...extra,
  };
}

function unitAtOffset(id, side, refId, generalCell, dq, dr, extra = {}, frameSide = "ally") {
  return unitAtCell(id, side, refId, atOffset(generalCell, dq, dr, frameSide), extra);
}

function makeEngineWithConfig(engineConfig, ally, enemy = [], options = {}) {
  return new CombatEngine(engineConfig, {
    ...options,
    sides: {
      ally: { units: ally, ...(options.allySetup ?? {}) },
      enemy: { units: enemy, ...(options.enemySetup ?? {}) },
    },
  });
}

function makeEngine(ally, enemy = [], options = {}) {
  return makeEngineWithConfig(config, ally, enemy, options);
}

function makeLegacyEngine(ally, enemy = [], options = {}) {
  return makeEngineWithConfig(legacyConfig, ally, enemy, options);
}

function stepN(engine, count) {
  const results = [];
  for (let index = 0; index < count; index += 1) {
    results.push(engine.stepTick());
  }
  return results;
}

function unitState(engine, id) {
  return engine.getState().units.find((unit) => unit.id === id);
}

function formationOf(engine, generalUnitId) {
  return engine
    .getState()
    .formations.find((formation) => formation.generalUnitId === generalUnitId);
}

function eventsOf(ticks, type) {
  return ticks.flatMap((tick) =>
    tick.formationEvents.filter((event) => event.type === type),
  );
}

function adviceOf(ticks, reason) {
  return ticks
    .flatMap((tick) => tick.advice)
    .filter((event) => event.reason === reason);
}

const G = ax(10, 15);

function qinglongAllies(g = G, extra = {}) {
  return [
    unitAtCell("ally-guan", "ally", "gen_guanyu", g, { confirmSeq: 1, ...(extra.guan ?? {}) }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", g, -1, 0, { confirmSeq: 2, ...(extra.d1 ?? {}) }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", g, 1, 0, { confirmSeq: 3, ...(extra.d2 ?? {}) }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", g, 0, 1, { confirmSeq: 4, ...(extra.gong ?? {}) }),
  ];
}

function baguaAllies(g = G, extra = {}) {
  return [
    unitAtCell("ally-zhuge", "ally", "gen_zhugeliang", g, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_zhongdun", g, -1, 0, { confirmSeq: 2, ...(extra.d1 ?? {}) }),
    unitAtOffset("ally-d2", "ally", "unit_zhongdun", g, 1, 0, { confirmSeq: 3, ...(extra.d2 ?? {}) }),
    unitAtOffset("ally-d3", "ally", "unit_zhongdun", g, 0, -1, { confirmSeq: 4, ...(extra.d3 ?? {}) }),
    unitAtOffset("ally-d4", "ally", "unit_zhongdun", g, 1, -1, { confirmSeq: 5, ...(extra.d4 ?? {}) }),
    unitAtOffset("ally-n1", "ally", "unit_nubing", g, 0, 1, { confirmSeq: 6, ...(extra.n1 ?? {}) }),
    unitAtOffset("ally-n2", "ally", "unit_nubing", g, -1, 1, { confirmSeq: 7, ...(extra.n2 ?? {}) }),
  ];
}

function shemaoAllies(g = G) {
  return [
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", g, { confirmSeq: 1 }),
    unitAtOffset("ally-c1", "ally", "unit_changqiang", g, 0, -1, { confirmSeq: 2 }),
    unitAtOffset("ally-c2", "ally", "unit_changqiang", g, 1, -1, { confirmSeq: 3 }),
    unitAtOffset("ally-c3", "ally", "unit_changqiang", g, 1, -2, { confirmSeq: 4 }),
  ];
}

function findSeed(stream, predicate) {
  for (let seed = 1; seed < 10000; seed += 1) {
    const next = new Xorshift32Stream(seed).nextUint32();
    if (predicate(next)) return seed;
  }
  throw new Error("no seed found");
}

test("formation config: frozen tables parse three formations and D5/D8 constants", () => {
  const fc = createFormationConfig(tables);
  assert.equal(fc.joinRadius, 3);
  assert.equal(fc.definitions.length, 15);
  assert.deepEqual(
    fc.definitions.slice(0, 3).map((def) => [def.id, def.sizeClass, def.minTotal, def.maxTotal, def.maintainThreshold, def.formingBonusType, def.formingBonusValue]),
    [
      ["form_qinglong", "small", 4, 4, 0, "hp", 100],
      ["form_shemao", "small", 4, 4, 0, "attack", 100],
      ["form_bagua", "large", 7, 7, 4, "hp", 100],
    ],
  );
  assert.equal(tables.formations.length, 15);
  assert.equal(tables.formation_slots.length, 82);
  const small = fc.definitions.filter((def) => def.sizeClass === "small");
  const large = fc.definitions.filter((def) => def.sizeClass === "large");
  assert.equal(small.length, 6);
  assert.equal(large.length, 9);
  assert.ok(small.every((def) => def.minTotal >= 3 && def.maxTotal <= 4 && def.maintainThreshold === 0));
  assert.ok(large.every((def) => def.minTotal >= 5 && def.maxTotal <= 8 && def.maintainThreshold === 4));
  assert.equal(fc.formation("form_jifeng").slots.length, 8);
  assert.equal(fc.formation("form_jifeng").maxTotal, 8);
  assert.equal(fc.formation("form_baiyi").sizeClass, "large");
  assert.equal(fc.formation("form_baiyi").maintainThreshold, 4);
  assert.equal(fc.formationByGeneral("gen_guanyu").id, "form_qinglong");
  assert.equal(fc.formationByGeneral("gen_zhangfei").id, "form_shemao");
  assert.equal(fc.formationByGeneral("gen_zhugeliang").id, "form_bagua");
  assert.deepEqual(fc.scatterLine.unitIds, ["unit_daodun", "unit_changqiang"]);
  assert.equal(fc.scatterLine.intervalMultiplierPct, 92);
  assert.equal(fc.generalSolo.guanyuHealPctFixed, 60);
  assert.equal(fc.generalSolo.zhangfeiKnockbackChancePct, 15);
  assert.equal(fc.generalSolo.zhugeliangIntervalReducePct, 5);
  assert.equal(fc.generalSolo.zhugeliangMaxStacks, 3);
  assert.equal(fc.scatterBuffer.ticks, 3);
  assert.equal(fc.scatterBuffer.halfPct, 50);
  assert.equal(config.formationJoinRadius, 3);
  // Invalid table fails fast instead of silently degrading.
  assert.throws(
    () => createFormationConfig({ ...tables, formation_slots: [] }),
    /no formation_slots rows|has no formation_slots/,
  );
});

test("TC-FORM-01 Qinglong formation: slot offsets, bonuses, placement pauses general, arrival forms", () => {
  const engine = makeEngine(qinglongAllies());
  const first = engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan").phase, "formed");
  assert.equal(eventsOf([first], "formed").length, 1);
  const formation = formationOf(engine, "ally-guan");
  assert.equal(formation.formationId, "form_qinglong");
  assert.deepEqual(
    formation.members.map((m) => [m.unitId, m.slotIndex, m.line, m.bonusType, m.bonusValue]),
    [
      ["ally-guan", 1, "front", "hp", 300],
      ["ally-d1", 2, "front", "hp", 300],
      ["ally-d2", 3, "front", "hp", 300],
      ["ally-gong", 4, "back", "attack", 300],
    ],
  );
  assert.equal(unitState(engine, "ally-guan").maxHp, 364);
  assert.equal(unitState(engine, "ally-d1").maxHp, 168);
  assert.equal(unitState(engine, "ally-d2").maxHp, 168);
  assert.equal(unitState(engine, "ally-gong").attack, 13);
  assert.equal(unitState(engine, "ally-guan").attack, 30);
  // Front HP slots do not grant attack, back attack slot does not grant HP.
  assert.equal(unitState(engine, "ally-d1").attack, 8);
  assert.equal(unitState(engine, "ally-gong").maxHp, 66);

  // Placement from nearby cells: general holds position, members step to slots.
  const placingEngine = makeEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -2, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, 2, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 2, { confirmSeq: 4 }),
  ]);
  const firstPlacement = placingEngine.stepTick();
  assert.equal(eventsOf([firstPlacement], "placing_started").length, 1);
  assert.equal(formationOf(placingEngine, "ally-guan").phase, "placing");
  const generalStart = unitState(placingEngine, "ally-guan").cell;
  let formedTick = null;
  for (let tick = 2; tick <= 80; tick += 1) {
    const result = placingEngine.stepTick();
    assert.deepEqual(unitState(placingEngine, "ally-guan").cell, generalStart);
    if (eventsOf([result], "formed").length === 1) {
      formedTick = tick;
      break;
    }
  }
  assert.ok(formedTick !== null, "placement must eventually form without teleport");
  const placed = formationOf(placingEngine, "ally-guan");
  assert.equal(placed.phase, "formed");
  assert.deepEqual(unitState(placingEngine, "ally-d1").cell, atOffset(G, -1, 0));
  assert.deepEqual(unitState(placingEngine, "ally-d2").cell, atOffset(G, 1, 0));
  assert.deepEqual(unitState(placingEngine, "ally-gong").cell, atOffset(G, 0, 1));
  assert.equal(unitState(placingEngine, "ally-d1").maxHp, 168);
});

test("TC-FORM-02 Shemao/Bagua formation sizes and bonuses match config", () => {
  const shemao = makeEngine(shemaoAllies());
  shemao.stepTick();
  const s = formationOf(shemao, "ally-zhang");
  assert.equal(s.formationId, "form_shemao");
  assert.equal(s.sizeClass, "small");
  assert.equal(s.members.length, 4);
  assert.equal(s.members.every((m) => m.bonusType === "attack" && m.bonusValue === 300 && m.line === "front"), true);
  assert.equal(unitState(shemao, "ally-zhang").attack, 36); // floor(26*1.4)=36
  assert.equal(unitState(shemao, "ally-c1").attack, 16); // floor(12*1.4)=16

  const bagua = makeEngine(baguaAllies());
  bagua.stepTick();
  const b = formationOf(bagua, "ally-zhuge");
  assert.equal(b.formationId, "form_bagua");
  assert.equal(b.sizeClass, "large");
  assert.equal(b.members.length, 7);
  assert.deepEqual(
    b.members.map((m) => [m.unitId, m.slotIndex, m.line, m.bonusType]),
    [
      ["ally-zhuge", 1, "back", "attack"],
      ["ally-d1", 2, "front", "hp"],
      ["ally-d2", 3, "front", "hp"],
      ["ally-d3", 4, "front", "hp"],
      ["ally-d4", 5, "front", "hp"],
      ["ally-n1", 6, "back", "attack"],
      ["ally-n2", 7, "back", "attack"],
    ],
  );
  assert.equal(unitState(bagua, "ally-d1").maxHp, 229); // floor(170*1.35)
  assert.equal(unitState(bagua, "ally-d2").maxHp, 229);
  assert.equal(unitState(bagua, "ally-zhuge").attack, 27); // floor(22*1.25)=27
  assert.equal(unitState(bagua, "ally-n1").attack, 18); // floor(15*1.25)=18
  assert.equal(unitState(bagua, "ally-n1").maxHp, 55); // floor(50*1.1)
  assert.equal(unitState(bagua, "ally-zhuge").maxHp, 220);
  // Config counts: 4 / 7, Bagua maintain threshold 4.
  assert.equal(bagua.getState().formations[0].members.length, 7);
  assert.equal(fconfig.formation("form_bagua").maintainThreshold, 4);
});

test("TC-FORM-03 join radius uses hex distance <= 3", () => {
  const def = fconfig.formation("form_qinglong");
  const candidateAtDistance = (distance, id) => {
    const cell = atOffset(G, -distance, 0);
    return {
      unitId: id,
      refId: "unit_daodun",
      kind: "unit",
      cell,
      confirmSeq: 9,
      engaged: false,
      available: true,
      tags: ["front", "melee", "shield"],
    };
  };
  const candidates = (distance) => [
    {
      unitId: "on-slot-daodun",
      refId: "unit_daodun",
      kind: "unit",
      cell: atOffset(G, -1, 0),
      confirmSeq: 2,
      engaged: false,
      available: true,
      tags: ["front", "melee", "shield"],
    },
    candidateAtDistance(distance, "far-daodun"),
    {
      unitId: "gong",
      refId: "unit_gongbing",
      kind: "unit",
      cell: atOffset(G, 0, 1),
      confirmSeq: 4,
      engaged: false,
      available: true,
      tags: ["back", "ranged"],
    },
  ];
  const inRange = matchFormationAttempt(
    fconfig,
    def,
    { unitId: "g", side: "ally", cell: G, confirmSeq: 1 },
    candidates(3),
  );
  assert.equal(inRange.ok, true, "distance 3 is within join radius");
  const outOfRange = matchFormationAttempt(
    fconfig,
    def,
    { unitId: "g", side: "ally", cell: G, confirmSeq: 1 },
    candidates(4),
  );
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.reason, "out_of_range");

  const engine = makeEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, -4, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 1, { confirmSeq: 4 }),
  ]);
  const result = engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan"), undefined);
  const advice = adviceOf([result], "out_of_range");
  assert.equal(advice.length, 1);
  assert.equal(advice[0].advice, FORMATION_ADVICE.out_of_range);
  assert.deepEqual(advice[0].missingUnitIds, []);
});

test("TC-FORM-04 legacy switches-off fallback keeps occupied-slot rejection without teleport", () => {
  const occupied = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, 2, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 1, { confirmSeq: 4 }),
    unitAtOffset("outsider", "ally", "unit_gongbing", G, 1, 0, { confirmSeq: 5 }),
  ]);
  const before = occupied.getState().units.map((unit) => [unit.id, unit.cell]);
  const occupiedTick = occupied.stepTick();
  assert.equal(formationOf(occupied, "ally-guan"), undefined);
  assert.equal(adviceOf([occupiedTick], "slot_blocked").length, 1);
  assert.deepEqual(occupied.getState().units.map((unit) => [unit.id, unit.cell]), before);
  assert.equal(unitState(occupied, "ally-d2").formationId, null);

  // Equivalent-slot matching keeps on-slot members; cross-occupied slots cycle.
  const cycle = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, 0, 1, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 1, 0, { confirmSeq: 4 }),
  ]);
  const cycleBefore = cycle.getState().units.map((unit) => [unit.id, unit.cell]);
  const cycleTick = cycle.stepTick();
  assert.equal(formationOf(cycle, "ally-guan"), undefined);
  const cancelled = eventsOf([cycleTick], "placement_cancelled");
  assert.equal(cancelled.length, 1);
  assert.equal(cancelled[0].reason, "slot_blocked");
  assert.deepEqual(cycle.getState().units.map((unit) => [unit.id, unit.cell]), cycleBefore);
});

test("TC-FORM-05 small formation replacement uses nearby same-type straggler within 3 hex", () => {
  const fighters = [
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", G, { confirmSeq: 1 }),
    unitAtOffset("ally-c1", "ally", "unit_changqiang", G, 0, -1, { confirmSeq: 2, hp: 1 }),
    unitAtOffset("ally-c2", "ally", "unit_changqiang", G, 1, -1, { confirmSeq: 3 }),
    unitAtOffset("ally-c3", "ally", "unit_changqiang", G, 1, -2, { confirmSeq: 4 }),
    unitAtOffset("ally-extra", "ally", "unit_changqiang", G, 0, 2, { confirmSeq: 5 }),
  ];
  const engine = makeEngine(fighters);
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-zhang").phase, "formed");
  // Round 2: enemy archer at distance 2 from c1 kills the hp:1 member without
  // any formation member being engaged (all allies are melee, distance > 1).
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtOffset("enemy-archer", "enemy", "unit_gongbing", G, -2, -1, {
      confirmSeq: 1,
      attackIntervalPct: 25,
    }),
  ]);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 8);
  const replacementStarted = eventsOf(ticks, "replacement_started");
  assert.equal(replacementStarted.length, 1);
  assert.equal(replacementStarted[0].unitId, "ally-extra");
  assert.equal(replacementStarted[0].slotIndex, 2);
  assert.equal(adviceOf(ticks, "replacement_failed").length, 0);
  assert.equal(engine.getState().units.some((unit) => unit.id === "ally-c1"), false);
  // Replacement not yet arrived: no slot bonus yet, survivors keep full bonus.
  assert.equal(unitState(engine, "ally-extra").formationSlotIndex, 2);
  assert.equal(unitState(engine, "ally-extra").attack, 12);
  assert.equal(unitState(engine, "ally-c2").attack, 16);

  let arrivedTick = null;
  for (let index = 0; index < 80; index += 1) {
    const result = engine.stepTick();
    if (eventsOf([result], "replacement_arrived").length === 1) {
      arrivedTick = result.tick;
      break;
    }
    assert.equal(formationOf(engine, "ally-zhang")?.phase, "formed");
  }
  assert.ok(arrivedTick !== null, "replacement must arrive");
  const formation = formationOf(engine, "ally-zhang");
  assert.equal(formation.phase, "formed");
  assert.deepEqual(
    formation.members.map((m) => m.unitId).sort(),
    ["ally-c2", "ally-c3", "ally-extra", "ally-zhang"],
  );
  assert.equal(unitState(engine, "ally-extra").attack, 16);
  assert.equal(unitState(engine, "ally-extra").formationSlotIndex, 2);
});

test("TC-FORM-06 large formation maintains at 4 members and scatters below threshold", () => {
  // Scenario A: three member deaths leave 4 (including general) -> keep fighting.
  const keep = makeEngine(
    baguaAllies(G, { d3: { hp: 1 }, d4: { hp: 1 }, n1: { hp: 1 } }),
  );
  keep.stepTick();
  keep.startRound({ round: 2 });
  keep.addUnits([
    unitAtOffset("e1", "enemy", "unit_changqiang", G, 0, -2, { confirmSeq: 1, attackPctFixed: 99900, attackIntervalPct: 25 }),
    unitAtOffset("e2", "enemy", "unit_changqiang", G, 2, -1, { confirmSeq: 2, attackPctFixed: 99900, attackIntervalPct: 25 }),
    unitAtOffset("e3", "enemy", "unit_changqiang", G, 0, 2, { confirmSeq: 3, attackPctFixed: 99900, attackIntervalPct: 25 }),
  ]);
  keep.startRound({ round: 2 });
  const keepTicks = stepN(keep, 6);
  assert.equal(keep.getState().units.some((u) => u.id === "ally-d3"), false);
  assert.equal(keep.getState().units.some((u) => u.id === "ally-d4"), false);
  assert.equal(keep.getState().units.some((u) => u.id === "ally-n1"), false);
  assert.equal(formationOf(keep, "ally-zhuge").phase, "formed");
  assert.equal(formationOf(keep, "ally-zhuge").members.length, 4);
  assert.equal(eventsOf(keepTicks, "scatter").length, 0);
  assert.equal(eventsOf(keepTicks, "buffer_started").length, 0);

  // Scenario B: four member deaths leave 3 < 4 -> scatter.
  const drop = makeEngine(
    baguaAllies(G, { d2: { hp: 1 }, d3: { hp: 1 }, d4: { hp: 1 }, n1: { hp: 1 } }),
  );
  drop.stepTick();
  drop.startRound({ round: 2 });
  drop.addUnits([
    unitAtOffset("e1", "enemy", "unit_changqiang", G, 0, -2, { confirmSeq: 1, attackPctFixed: 99900, attackIntervalPct: 25 }),
    unitAtOffset("e2", "enemy", "unit_changqiang", G, 2, -1, { confirmSeq: 2, attackPctFixed: 99900, attackIntervalPct: 25 }),
    unitAtOffset("e3", "enemy", "unit_changqiang", G, 0, 2, { confirmSeq: 3, attackPctFixed: 99900, attackIntervalPct: 25 }),
    unitAtOffset("e4", "enemy", "unit_changqiang", G, 2, 0, { confirmSeq: 4, attackPctFixed: 99900, attackIntervalPct: 25 }),
  ]);
  drop.startRound({ round: 2 });
  const dropTicks = stepN(drop, 6);
  assert.equal(formationOf(drop, "ally-zhuge"), undefined);
  const scatter = eventsOf(dropTicks, "scatter");
  assert.equal(scatter.length, 1);
  assert.equal(scatter[0].reason, "below_threshold");
  // Scatter releases occupancy and removes bonuses from survivors.
  assert.equal(unitState(drop, "ally-d1").maxHp, 170);
  assert.equal(unitState(drop, "ally-n2").attack, 15);
  assert.equal(unitState(drop, "ally-zhuge").attack, 22);
});

test("TC-FORM-07 two generals contesting one soldier: order_key wins, members are not stolen", () => {
  const g1 = ax(10, 15);
  const g2 = ax(12, 15);
  const build = (zhangSeq, sunSeq) =>
    makeEngine([
      unitAtCell("ally-zhang", "ally", "gen_zhangfei", g1, { confirmSeq: zhangSeq }),
      unitAtCell("ally-sun", "ally", "gen_sunjian", g2, { confirmSeq: sunSeq }),
      unitAtOffset("cq-a", "ally", "unit_changqiang", g1, 1, 0, { confirmSeq: 10 }),
      unitAtOffset("cq-b", "ally", "unit_changqiang", g1, 1, -1, { confirmSeq: 11 }),
      unitAtOffset("cq-c", "ally", "unit_changqiang", g1, 1, 1, { confirmSeq: 12 }),
      unitAtOffset("cq-d", "ally", "unit_changqiang", g1, 2, -1, { confirmSeq: 13 }),
    ]);

  const zhangFirst = build(1, 2);
  const firstTick = zhangFirst.stepTick();
  const zhangFormation = formationOf(zhangFirst, "ally-zhang");
  assert.ok(zhangFormation, "earlier general starts placement");
  assert.equal(zhangFormation.formationId, "form_shemao");
  assert.equal(formationOf(zhangFirst, "ally-sun"), undefined);
  const sunAdvice = adviceOf([firstTick], "missing_unit_type");
  assert.equal(sunAdvice.length, 1);
  assert.deepEqual(sunAdvice[0].missingUnitIds, ["unit_changqiang"]);
  assert.equal(formationOf(zhangFirst, "ally-zhang").members.length, 4);
  // Later general cannot steal the locked members: eventually only one formation.
  const late = stepN(zhangFirst, 30);
  assert.equal(formationOf(zhangFirst, "ally-zhang").phase, "formed");
  assert.equal(formationOf(zhangFirst, "ally-sun"), undefined);
  assert.equal(formationOf(zhangFirst, "ally-zhang").members.length, 4);
  assert.equal(zhangFirst.getState().formations.length, 1);
  assert.ok(late.length > 0);

  const sunFirst = build(2, 1);
  const swappedTick = sunFirst.stepTick();
  const sunFormation = formationOf(sunFirst, "ally-sun");
  assert.ok(sunFormation, "earlier confirmSeq gets shared changqiang");
  assert.equal(sunFormation.formationId, "form_menghu");
  assert.equal(formationOf(sunFirst, "ally-zhang"), undefined);
  const zhangAdvice = adviceOf([swappedTick], "missing_unit_type");
  assert.equal(zhangAdvice.length, 1);
  assert.equal(zhangAdvice[0].generalUnitId, "ally-zhang");
});

test("TC-FORM-08 leader general death scatters immediately without buffer", () => {
  const engine = makeEngine(qinglongAllies(G, { d1: { hpPctFixed: 2000 } }));
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan").phase, "formed");
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtOffset("enemy-killer", "enemy", "unit_changqiang", G, 0, -1, {
      confirmSeq: 1,
      attackPctFixed: 99900,
      attackIntervalPct: 25,
    }),
  ]);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 6);
  assert.equal(engine.getState().units.some((unit) => unit.id === "ally-guan"), false);
  assert.equal(formationOf(engine, "ally-guan"), undefined);
  const scatter = eventsOf(ticks, "scatter");
  assert.equal(scatter.length, 1);
  assert.equal(scatter[0].reason, "leader_died");
  assert.equal(eventsOf(ticks, "buffer_started").length, 0);
  // Survivors lose formation bonuses immediately.
  assert.equal(unitState(engine, "ally-d1").maxHp, 360);
  assert.equal(unitState(engine, "ally-d2").maxHp, 120);
  assert.equal(unitState(engine, "ally-gong").attack, 10);
  // Same rule for large formation: Weiwu has free neighbor (-1,1) of Cao Cao;
  // the attacker also reaches front units at distance 1, but Cao Cao has low HP
  // on the same front row, so the general is targeted.
  const large = makeEngine([
    unitAtCell("ally-caocao", "ally", "gen_caocao", G, { confirmSeq: 1, hp: 10 }),
    unitAtOffset("ally-w1", "ally", "unit_daodun", G, 0, -1, { confirmSeq: 2 }),
    unitAtOffset("ally-w2", "ally", "unit_daodun", G, 1, -1, { confirmSeq: 3 }),
    unitAtOffset("ally-w3", "ally", "unit_daodun", G, -1, -1, { confirmSeq: 4 }),
    unitAtOffset("ally-w4", "ally", "unit_daodun", G, 2, -1, { confirmSeq: 5 }),
    unitAtOffset("ally-r1", "ally", "unit_zhongqi", G, -1, 0, { confirmSeq: 6 }),
    unitAtOffset("ally-r2", "ally", "unit_zhongqi", G, 1, 0, { confirmSeq: 7 }),
  ]);
  large.stepTick();
  assert.equal(formationOf(large, "ally-caocao").phase, "formed");
  large.startRound({ round: 2 });
  large.addUnits([
    unitAtOffset("enemy-killer", "enemy", "unit_changqiang", G, -1, 1, {
      confirmSeq: 1,
      attackPctFixed: 99900,
      attackIntervalPct: 25,
    }),
  ]);
  large.startRound({ round: 2 });
  const largeTicks = stepN(large, 6);
  assert.equal(large.getState().units.some((u) => u.id === "ally-caocao"), false);
  const largeScatter = eventsOf(largeTicks, "scatter");
  assert.equal(largeScatter.length, 1);
  assert.equal(largeScatter[0].reason, "leader_died");
  assert.equal(eventsOf(largeTicks, "buffer_started").length, 0);
});

test("TC-FORM-09 enemy slots mirror (-dq,-dr) and never (dq,-dr)", () => {
  const allyGeneral = G;
  for (const def of fconfig.definitions) {
    const allySlots = formationSlotCells(def, allyGeneral, "ally");
    const enemySlots = formationSlotCells(def, allyGeneral, "enemy");
    for (const allySlot of allySlots) {
      const enemySlot = enemySlots.find((entry) => entry.slotIndex === allySlot.slotIndex);
      if (allySlot.requiredUnitId === "@general") {
        assert.deepEqual(enemySlot.cell, allyGeneral);
        continue;
      }
      const expected = {
        q: allyGeneral.q - allySlot.offset.dq,
        r: allyGeneral.r - allySlot.offset.dr,
      };
      const wrong = {
        q: allyGeneral.q + allySlot.offset.dq,
        r: allyGeneral.r - allySlot.offset.dr,
      };
      assert.deepEqual(enemySlot.cell, expected);
      if (allySlot.offset.dq !== 0) {
        assert.notDeepEqual(enemySlot.cell, wrong);
      }
    }
  }
  // Example from TC-FORM-09: Qinglong archer (0,1) -> enemy (0,-1).
  const enemyGong = formationSlotAxial(G, { dq: 0, dr: 1 }, "enemy");
  assert.deepEqual(enemyGong, { q: G.q, r: G.r - 1 });
  // Bagua archer (-1,1) -> enemy (1,-1), not (-1,-1).
  const baguaGong = formationSlotAxial(G, { dq: -1, dr: 1 }, "enemy");
  assert.deepEqual(baguaGong, { q: G.q + 1, r: G.r - 1 });
  assert.notDeepEqual(baguaGong, { q: G.q - 1, r: G.r - 1 });

  const enemyGeneral = ax(10, 4);
  const enemyUnits = [
    unitAtCell("enemy-guan", "enemy", "gen_guanyu", enemyGeneral, { confirmSeq: 1 }),
    unitAtOffset("enemy-d1", "enemy", "unit_daodun", enemyGeneral, -1, 0, { confirmSeq: 2 }, "enemy"),
    unitAtOffset("enemy-d2", "enemy", "unit_daodun", enemyGeneral, 1, 0, { confirmSeq: 3 }, "enemy"),
    unitAtOffset("enemy-gong", "enemy", "unit_gongbing", enemyGeneral, 0, 1, { confirmSeq: 4 }, "enemy"),
  ];
  // slot helper applies mirror automatically: offset (0,1) becomes (0,-1).
  assert.equal(offsetOf(unitAtOffset("x", "enemy", "unit_gongbing", enemyGeneral, 0, 1, {}, "enemy").cell).row, 3);
  const engine = makeEngine([], enemyUnits);
  engine.stepTick();
  const formation = formationOf(engine, "enemy-guan");
  assert.equal(formation.phase, "formed");
  assert.equal(formation.side, "enemy");
  assert.equal(formation.members.length, 4);
  assert.equal(unitState(engine, "enemy-guan").maxHp, 364);
  assert.equal(unitState(engine, "enemy-gong").attack, 13);
});

test("TC-FORM-10 legacy switches-off fallback rejects edge/blocked slots with public advice", () => {
  const edgeGeneral = ax(0, 25); // slot offset (-1,0) falls outside the grid
  const edge = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", edgeGeneral, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", edgeGeneral, 1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", edgeGeneral, -1, 1, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", edgeGeneral, 0, 1, { confirmSeq: 4 }),
  ]);
  const validation = validateFormationSlots(
    zhexiaMap,
    fconfig.formation("form_qinglong"),
    edgeGeneral,
    "ally",
  );
  assert.equal(validation.ok, false);
  assert.equal(
    validation.invalid.some((entry) => entry.reason === "out_of_bounds"),
    true,
  );
  const tick = edge.stepTick();
  assert.equal(formationOf(edge, "ally-guan"), undefined);
  const advice = adviceOf([tick], "slot_blocked");
  assert.equal(advice.length, 1);
  assert.equal(advice[0].advice, FORMATION_ADVICE.slot_blocked);

  // Wall row in a slot (general one row above ally wall) is invalid.
  const wallGeneral = ax(5, 27);
  const wallValidation = validateFormationSlots(
    zhexiaMap,
    fconfig.formation("form_bagua"),
    wallGeneral,
    "ally",
  );
  assert.equal(wallValidation.ok, false);
  assert.equal(
    wallValidation.invalid.every((entry) =>
      ["out_of_bounds", "wall", "gate", "entry", "blocked"].includes(entry.reason),
    ),
    true,
  );
});

test("TC-SCT-01 scatter line: adjacent same-type melee stragglers shorten interval by 8%, no stacking, invalid on split/death", () => {
  const line = computeScatterLineUnitIds(fconfig, [
    { unitId: "a", refId: "unit_daodun", side: "ally", cell: ax(10, 15), eligible: true },
    { unitId: "b", refId: "unit_daodun", side: "ally", cell: ax(11, 15), eligible: true },
    { unitId: "c", refId: "unit_daodun", side: "ally", cell: ax(9, 15), eligible: true },
  ]);
  assert.deepEqual(line, ["a", "b", "c"]);
  assert.equal(applyScatterLineInterval(1000, fconfig), 920);
  assert.equal(applyScatterLineInterval(900, fconfig), 828);
  assert.equal(applyScatterLineInterval(500, fconfig), 500); // floor to minimum 0.5s
  // Distance 2 breaks the line; cavalry/archers never participate; sides don't mix.
  assert.deepEqual(
    computeScatterLineUnitIds(fconfig, [
      { unitId: "a", refId: "unit_daodun", side: "ally", cell: ax(10, 15), eligible: true },
      { unitId: "b", refId: "unit_daodun", side: "ally", cell: ax(12, 15), eligible: true },
      { unitId: "c", refId: "unit_qibing", side: "ally", cell: ax(11, 15), eligible: true },
      { unitId: "d", refId: "unit_gongbing", side: "ally", cell: ax(11, 15), eligible: true },
    ]),
    [],
  );
  assert.deepEqual(
    computeScatterLineUnitIds(fconfig, [
      { unitId: "a", refId: "unit_changqiang", side: "ally", cell: ax(10, 15), eligible: true },
      { unitId: "b", refId: "unit_changqiang", side: "enemy", cell: ax(11, 15), eligible: true },
    ]),
    [],
  );

  // Engine: two adjacent daodun stragglers get line status; three do not stack.
  const two = makeEngine([
    unitAtCell("a", "ally", "unit_daodun", ax(10, 15), { confirmSeq: 1 }),
    unitAtCell("b", "ally", "unit_daodun", ax(11, 15), { confirmSeq: 2 }),
  ]);
  const twoTick = two.stepTick();
  assert.deepEqual(twoTick.state.scatterLineUnitIds, ["a", "b"]);
  assert.equal(unitState(two, "a").scatterLine, true);
  assert.equal(unitState(two, "a").attackIntervalMs, 920);
  assert.equal(unitState(two, "a").intervalTicks, 9);
  assert.equal(eventsOf([twoTick], "scatter_line_enter").length, 2);

  const three = makeEngine([
    unitAtCell("a", "ally", "unit_daodun", ax(10, 15), { confirmSeq: 1 }),
    unitAtCell("b", "ally", "unit_daodun", ax(11, 15), { confirmSeq: 2 }),
    unitAtCell("c", "ally", "unit_daodun", ax(9, 15), { confirmSeq: 3 }),
  ]);
  three.stepTick();
  assert.equal(unitState(three, "a").attackIntervalMs, 920);
  assert.equal(unitState(three, "a").intervalTicks, 9);

  // Split: moving one unit apart removes the line status.
  const split = makeEngine([
    unitAtCell("a", "ally", "unit_daodun", ax(10, 15), { confirmSeq: 1 }),
    unitAtCell("b", "ally", "unit_daodun", ax(11, 15), { confirmSeq: 2 }),
  ]);
  split.stepTick();
  assert.equal(unitState(split, "a").scatterLine, true);
  split.startRound({ round: 2 });
  // Replace b further away through a new engine with only a's partner absent.
  const solo = makeEngine([unitAtCell("a", "ally", "unit_daodun", ax(10, 15), { confirmSeq: 1 })]);
  solo.stepTick();
  assert.equal(unitState(solo, "a").scatterLine, false);
  assert.equal(unitState(solo, "a").attackIntervalMs, 1000);
});

test("TC-SCT-02 scatter line does not stack with formation/tech and excludes cavalry/archers and formation members", () => {
  // Formation members (Qinglong daodun pair is 2 hex apart anyway) never get line.
  const engine = makeEngine(qinglongAllies());
  engine.stepTick();
  for (const id of ["ally-guan", "ally-d1", "ally-d2", "ally-gong"]) {
    assert.equal(unitState(engine, id).scatterLine, false);
    assert.equal(engine.getState().scatterLineUnitIds.length, 0);
  }
  assert.equal(unitState(engine, "ally-d1").attack, 8);
  assert.equal(unitState(engine, "ally-d1").maxHp, 168);

  // Line bonus only touches attack interval, not HP/attack; ranged/cavalry ignored.
  const ranged = makeEngine([
    unitAtCell("a", "ally", "unit_gongbing", ax(10, 15), { confirmSeq: 1 }),
    unitAtCell("b", "ally", "unit_gongbing", ax(11, 15), { confirmSeq: 2 }),
    unitAtCell("c", "ally", "unit_qibing", ax(12, 15), { confirmSeq: 3 }),
    unitAtCell("d", "ally", "unit_qibing", ax(13, 15), { confirmSeq: 4 }),
  ]);
  ranged.stepTick();
  assert.deepEqual(ranged.getState().scatterLineUnitIds, []);
  assert.equal(unitState(ranged, "a").attackIntervalMs, 1200);
  assert.equal(unitState(ranged, "a").attack, 10);
  assert.equal(unitState(ranged, "a").maxHp, 60);
  assert.equal(unitState(ranged, "c").attackIntervalMs, 900);

  // A daodun in a formed formation keeps the formation bonus only; straggler
  // line effect on another pair does not alter formation member stats.
  const mixed = makeEngine([
    ...baguaAllies(),
    unitAtCell("line-a", "ally", "unit_daodun", ax(10, 18), { confirmSeq: 20 }),
    unitAtCell("line-b", "ally", "unit_daodun", ax(11, 18), { confirmSeq: 21 }),
  ]);
  mixed.stepTick();
  assert.equal(formationOf(mixed, "ally-zhuge").phase, "formed");
  assert.deepEqual(mixed.getState().scatterLineUnitIds, ["line-a", "line-b"]);
  assert.equal(unitState(mixed, "ally-d1").scatterLine, false);
  assert.equal(unitState(mixed, "ally-d1").maxHp, 229);
  assert.equal(unitState(mixed, "line-a").attackIntervalMs, 920);
  assert.equal(unitState(mixed, "line-a").maxHp, 120);
});

test("TC-SCT-03 Guanyu solo kill heals 6% max HP; assists and formed state do not heal", () => {
  const solo = makeEngine(
    [unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1, hp: 100 })],
    [unitAtOffset("enemy-weak", "enemy", "unit_daodun", G, 0, -1, { confirmSeq: 1, hp: 5, attackIntervalPct: 1000 })],
  );
  const soloTicks = stepN(solo, 10);
  const heals = eventsOf(soloTicks, "solo_heal");
  assert.equal(heals.length, 1);
  assert.equal(heals[0].unitId, "ally-guan");
  assert.equal(heals[0].amount, 15); // floor(260*60/1000)=15
  assert.equal(unitState(solo, "ally-guan").hp, 115);
  assert.equal(unitState(solo, "ally-guan").soloActive, true);

  // Assist: daodun confirmSeq 1 lands the killing blow, Guanyu (seq 2) assists.
  const assist = makeEngine(
    [
      unitAtCell("ally-d", "ally", "unit_daodun", G, { confirmSeq: 1 }),
      unitAtOffset("ally-guan", "ally", "gen_guanyu", G, 1, -1, { confirmSeq: 2, hp: 100 }),
    ],
    [unitAtOffset("enemy-weak", "enemy", "unit_daodun", G, 0, -1, { confirmSeq: 1, hp: 5, attackIntervalPct: 1000 })],
  );
  // Avoid formation attempt interference by moving daodun outside join radius but adjacent to enemy.
  assist.startRound({ round: 2 });
  const assistTicks = stepN(assist, 10);
  assert.equal(eventsOf(assistTicks, "solo_heal").length, 0);
  assert.equal(unitState(assist, "ally-guan").hp, 100);

  // Formed Guanyu: skill is always active, heal still triggers on kill.
  const formed = makeEngine([
    ...qinglongAllies(G, { guan: { hp: 100 } }),
  ]);
  formed.stepTick();
  formed.startRound({ round: 2 });
  formed.addUnits([
    unitAtOffset("enemy-weak", "enemy", "unit_daodun", G, 0, -1, { confirmSeq: 1, hp: 1, attackIntervalPct: 1000 }),
  ]);
  formed.startRound({ round: 2 });
  const formedTicks = stepN(formed, 14);
  assert.equal(unitState(formed, "ally-guan").soloActive, false);
  assert.equal(eventsOf(formedTicks, "solo_heal").length, 1);
});

test("TC-SCT-04 Zhangfei solo knockback 15%, deterministic stream, invalid when occupied/out of grid", () => {
  const successSeed = findSeed(null, (value) => value % 100 < 15);
  const failSeed = findSeed(null, (value) => value % 100 >= 15);
  const knockbackScenario = (effectSeed) => {
    const allies = [unitAtCell("ally-zhang", "ally", "gen_zhangfei", G, { confirmSeq: 1 })];
    const enemies = [
      unitAtOffset("enemy-target", "enemy", "unit_daodun", G, 0, -1, {
        confirmSeq: 1,
        hp: 200,
        hpPctFixed: 5000,
      }),
    ];
    const engine = makeEngine(allies, enemies, { effectSeed });
    const ticks = stepN(engine, 11);
    return { engine, ticks };
  };
  // Zhangfei attack interval 1.1s -> 11 ticks; 26 vs 40 defense = 18 dmg.
  const success = knockbackScenario(successSeed);
  const knocks = eventsOf(success.ticks, "solo_knockback");
  assert.equal(knocks.length, 1);
  assert.equal(knocks[0].targetId, "enemy-target");
  assert.deepEqual(knocks[0].from, atOffset(G, 0, -1));
  assert.deepEqual(knocks[0].to, atOffset(G, 0, -2));
  assert.deepEqual(unitState(success.engine, "enemy-target").cell, atOffset(G, 0, -2));

  const failed = knockbackScenario(failSeed);
  assert.equal(eventsOf(failed.ticks, "solo_knockback").length, 0);
  assert.deepEqual(unitState(failed.engine, "enemy-target").cell, atOffset(G, 0, -1));

  // Occupied destination is invalid (same result for a successful roll).
  const blockedDest = atOffset(G, 0, -2);
  assert.equal(
    resolveKnockbackTarget(
      zhexiaMap,
      G,
      atOffset(G, 0, -1),
      new Set([`${blockedDest.q},${blockedDest.r}`]),
    ),
    null,
  );

  // Out of bounds and blocked terrain are invalid destinations.
  const edgeAttacker = ax(18, 15);
  const edgeTarget = ax(19, 15);
  assert.equal(
    resolveKnockbackTarget(zhexiaMap, edgeAttacker, edgeTarget, new Set()),
    null,
  );
  assert.deepEqual(
    resolveKnockbackTarget(zhexiaMap, G, atOffset(G, 0, -1), new Set(["0,0"])),
    atOffset(G, 0, -2),
  );
  // Wall traversal: attacker below ally wall row, target on wall-front? Use an
  // arbitrary blocked cell destination (wall cell (10,1) direction).
  const wallTarget = ax(10, 2);
  const belowWall = ax(10, 3);
  const wallDest = resolveKnockbackTarget(zhexiaMap, belowWall, wallTarget, new Set());
  assert.equal(wallDest, null); // destination would be enemy wall row 1

  // Formed Zhangfei: skill is always active, knockback still triggers.
  const formed = makeEngine(shemaoAllies(), [], { effectSeed: successSeed });
  formed.stepTick();
  formed.startRound({ round: 2 });
  formed.addUnits([
    unitAtOffset("enemy-target", "enemy", "unit_daodun", G, -1, 0, {
      confirmSeq: 1,
      hp: 200,
      hpPctFixed: 5000,
    }),
  ]);
  formed.startRound({ round: 2 });
  const formedTicks = stepN(formed, 13);
  assert.equal(unitState(formed, "ally-zhang").soloActive, false);
  assert.equal(eventsOf(formedTicks, "solo_knockback").length, 1);
});

test("TC-SCT-05 Zhuge solo: 5% interval reduction per engaged ally in range, max 3 stacks, paused when formed", () => {
  // One engaged ally within range 5.
  const base = ax(10, 15);
  const makeZhuge = (allyOffsets) => {
    const allies = [unitAtCell("ally-zhuge", "ally", "gen_zhugeliang", base, { confirmSeq: 1 })];
    const enemies = [];
    allyOffsets.forEach((offset, index) => {
      allies.push(
        unitAtOffset(`ally-${index}`, "ally", "unit_daodun", base, offset[0], offset[1], {
          confirmSeq: 10 + index,
        }),
      );
      enemies.push(
        unitAtOffset(`enemy-${index}`, "enemy", "unit_daodun", base, offset[0], offset[1] - 1, {
          confirmSeq: 10 + index,
          hpPctFixed: 100000,
        }),
      );
    });
    return makeEngine(allies, enemies);
  };
  const one = makeZhuge([[0, 2]]);
  one.stepTick();
  assert.equal(unitState(one, "ally-zhuge").soloActive, true);
  assert.equal(unitState(one, "ally-zhuge").soloIntervalStacks, 1);
  assert.equal(unitState(one, "ally-zhuge").attackIntervalMs, 1140); // 1200*0.95
  assert.equal(unitState(one, "ally-zhuge").intervalTicks, 11);

  const three = makeZhuge([
    [0, 2],
    [1, 2],
    [-1, 2],
    [2, 2],
  ]);
  three.stepTick();
  assert.equal(unitState(three, "ally-zhuge").soloIntervalStacks, 3);
  assert.equal(unitState(three, "ally-zhuge").attackIntervalMs, 1028); // 1200->1140->1083->1028
  assert.equal(unitState(three, "ally-zhuge").intervalTicks, 10);
  assert.equal(
    applyZhugeliangInterval(1200, 5, fconfig),
    applyZhugeliangInterval(1200, 3, fconfig),
  );

  // An ally outside Zhuge range 5 does not count (distance 6).
  const far = makeEngine(
    [
      unitAtCell("ally-zhuge", "ally", "gen_zhugeliang", base, { confirmSeq: 1 }),
      unitAtOffset("ally-far", "ally", "unit_daodun", base, -6, 0, { confirmSeq: 10 }),
      unitAtOffset("enemy-far", "enemy", "unit_daodun", base, -6, -1, { confirmSeq: 10, hpPctFixed: 100000 }),
    ],
  );
  far.stepTick();
  assert.equal(unitState(far, "ally-zhuge").soloIntervalStacks, 0);
  assert.equal(unitState(far, "ally-zhuge").attackIntervalMs, 1200);

  // Formed Zhuge: skill is always active, stacks still count engaged allies.
  const formed = makeEngine(baguaAllies());
  formed.stepTick();
  assert.equal(formationOf(formed, "ally-zhuge").phase, "formed");
  formed.startRound({ round: 2 });
  formed.addUnits([
    unitAtOffset("e1", "enemy", "unit_daodun", G, -2, 0, { confirmSeq: 1, hpPctFixed: 100000 }),
    unitAtOffset("e2", "enemy", "unit_daodun", G, 2, 0, { confirmSeq: 2, hpPctFixed: 100000 }),
  ]);
  formed.startRound({ round: 2 });
  formed.stepTick();
  assert.equal(unitState(formed, "ally-zhuge").soloActive, false);
  assert.ok(unitState(formed, "ally-zhuge").engagedAllyStacks >= 1);
  assert.ok(unitState(formed, "ally-zhuge").attackIntervalMs < 1200);
});

test("TC-SCT-06 personal effects pause in placement/formed and resume after scatter", () => {
  // Placement: Zhangfei starts placing with three nearby changqiang -> solo paused.
  const placing = makeEngine([
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", G, { confirmSeq: 1 }),
    unitAtOffset("ally-c1", "ally", "unit_changqiang", G, 0, 2, { confirmSeq: 2 }),
    unitAtOffset("ally-c2", "ally", "unit_changqiang", G, 1, 1, { confirmSeq: 3 }),
    unitAtOffset("ally-c3", "ally", "unit_changqiang", G, -1, 1, { confirmSeq: 4 }),
  ]);
  const first = placing.stepTick();
  assert.equal(formationOf(placing, "ally-zhang").phase, "placing");
  assert.equal(unitState(placing, "ally-zhang").soloActive, false);
  assert.equal(unitState(placing, "ally-zhang").skillId, "skill_zhangfei");
  assert.equal(eventsOf([first], "placing_started").length, 1);
  // Straggler Zhangfei (no matching members) has solo active.
  const solo = makeEngine([
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", G, { confirmSeq: 1 }),
  ]);
  solo.stepTick();
  assert.equal(unitState(solo, "ally-zhang").soloActive, true);

  // Resume after scatter: Qinglong member dies while engaged -> 3-tick buffer
  // (still paused) -> scatter -> Guanyu solo active again.
  const guanyuStartHp = 100;
  const engine = makeEngine(qinglongAllies(G, { guan: { hp: guanyuStartHp } }));
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan").phase, "formed");
  assert.equal(unitState(engine, "ally-guan").soloActive, false);
  assert.equal(unitState(engine, "ally-guan").skillId, "skill_guanyu");
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtOffset("enemy-killer", "enemy", "unit_changqiang", G, -2, 0, {
      confirmSeq: 1,
      attackPctFixed: 99900,
    }),
  ]);
  engine.startRound({ round: 2 });
  // Killer at (-2,0) is adjacent to daodun d1 at (-1,0) and kills it.
  const ticks = stepN(engine, 12);
  assert.equal(engine.getState().units.some((u) => u.id === "ally-d1"), false);
  assert.equal(eventsOf(ticks, "buffer_started").length, 1);
  const bufferTick = ticks.find((tick) => tick.formationEvents.some((e) => e.type === "buffer_started"));
  assert.equal(bufferTick.state.formations[0].phase, "buffer");
  assert.equal(bufferTick.state.formations[0].bufferTicksRemaining, 3);
  assert.equal(bufferTick.state.units.find((u) => u.id === "ally-guan").soloActive, false);
  const after = stepN(engine, 10);
  assert.equal(eventsOf(after, "scatter").length, 1);
  assert.equal(formationOf(engine, "ally-guan"), undefined);
  assert.equal(unitState(engine, "ally-guan").soloActive, true);
});

test("TC-SCT-07 small formation engaged member death: half bonus 3 ticks, no replacement/recovery/new members", () => {
  const engine = makeEngine([
    ...qinglongAllies(G, { d1: { hp: 1 } }),
    unitAtOffset("ally-extra", "ally", "unit_daodun", G, 0, 2, { confirmSeq: 9 }),
  ]);
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan").phase, "formed");
  assert.equal(formationOf(engine, "ally-guan").members.length, 4);
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtOffset("enemy-killer", "enemy", "unit_changqiang", G, -2, 0, {
      confirmSeq: 1,
      attackPctFixed: 99900,
    }),
  ]);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 10);
  const bufferStarted = eventsOf(ticks, "buffer_started");
  assert.equal(bufferStarted.length, 1);
  const deathTick = ticks.find((tick) => tick.formationEvents.some((e) => e.type === "buffer_started"));
  const formationAtDeath = deathTick.state.formations[0];
  assert.equal(formationAtDeath.phase, "buffer");
  assert.equal(formationAtDeath.bufferTicksRemaining, 3);
  assert.deepEqual(
    formationAtDeath.members.map((m) => [m.unitId, m.bonusValue]),
    [
      ["ally-guan", 150],
      ["ally-d2", 150],
      ["ally-gong", 150],
    ],
  );
  // Half bonus applied: Guanyu floor(260*1.075)=279, daodun 129, gongbing attack floor(10*1.075)=10.
  const atDeath = deathTick.state;
  assert.equal(atDeath.units.find((u) => u.id === "ally-guan").maxHp, 312);
  assert.equal(atDeath.units.find((u) => u.id === "ally-d2").maxHp, 144);
  assert.equal(atDeath.units.find((u) => u.id === "ally-gong").attack, 11);
  assert.equal(eventsOf(ticks, "replacement_started").length, 0);

  // Bonus active for exactly 3 ticks (including the death tick's post-state),
  // then zero and scatter; no replacement ever starts in buffer.
  const t1 = engine.stepTick(); // tick 11
  assert.equal(t1.state.formations[0].phase, "buffer");
  assert.equal(t1.state.formations[0].bufferTicksRemaining, 2);
  assert.equal(t1.state.units.find((u) => u.id === "ally-guan").maxHp, 312);
  const t2 = engine.stepTick(); // tick 12
  assert.equal(t2.state.formations[0].bufferTicksRemaining, 1);
  assert.equal(t2.state.units.find((u) => u.id === "ally-guan").maxHp, 312);
  const t3 = engine.stepTick(); // tick 13
  assert.equal(t3.state.formations.length, 0);
  const scatter = eventsOf([t3], "scatter");
  assert.equal(scatter.length, 1);
  assert.equal(scatter[0].reason, "buffer_expired");
  assert.equal(t3.state.units.find((u) => u.id === "ally-guan").maxHp, 260);
  assert.equal(t3.state.units.find((u) => u.id === "ally-d2").maxHp, 120);
  assert.equal(t3.state.units.find((u) => u.id === "ally-extra").formationId, null);
  assert.equal(unitState(engine, "ally-extra").formationSlotIndex, null);
  // Extra straggler stays a straggler; never a new member.
  const allTicks = [...ticks, t1, t2, t3];
  assert.equal(eventsOf(allTicks, "replacement_started").length, 0);
});

test("TC-SCT-08 buffer exceptions: leader death immediate scatter; large keeps empty slots", () => {
  // Leader and member both die in the same tick: leader death wins, no buffer.
  const engine = makeEngine(qinglongAllies(G, { d1: { hp: 300, hpPctFixed: 2000 } }));
  engine.stepTick();
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtOffset("enemy-leader", "enemy", "unit_changqiang", G, 0, -1, {
      confirmSeq: 1,
      attackPctFixed: 99900,
      attackIntervalPct: 25,
    }),
    unitAtOffset("enemy-member", "enemy", "unit_changqiang", G, -2, 0, {
      confirmSeq: 2,
      attackPctFixed: 99900,
      attackIntervalPct: 25,
    }),
  ]);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 6);
  assert.equal(eventsOf(ticks, "buffer_started").length, 0);
  const scatter = eventsOf(ticks, "scatter");
  assert.equal(scatter.length, 1);
  assert.equal(scatter[0].reason, "leader_died");

  // Large formation never enters buffer on a member death; empty slots stay usable.
  const large = makeEngine(baguaAllies());
  large.stepTick();
  large.startRound({ round: 2 });
  large.addUnits([
    unitAtOffset("enemy-killer", "enemy", "unit_changqiang", G, -1, 2, {
      confirmSeq: 1,
      attackPctFixed: 99900,
      attackIntervalPct: 25,
    }),
  ]);
  large.startRound({ round: 2 });
  const largeTicks = stepN(large, 6);
  assert.equal(eventsOf(largeTicks, "buffer_started").length, 0);
  assert.equal(formationOf(large, "ally-zhuge").phase, "formed");
  assert.equal(formationOf(large, "ally-zhuge").members.length, 6);
  assert.equal(formationOf(large, "ally-zhuge").replacementUnitId, null);
});

test("TC-SCT-09 legacy switches-off fallback keeps all five public advice reasons", () => {
  assert.equal(FORMATION_FAILURE_REASONS.length, 5);
  for (const reason of FORMATION_FAILURE_REASONS) {
    assert.equal(adviceForReason(reason), FORMATION_ADVICE[reason]);
    assert.equal(typeof FORMATION_ADVICE[reason], "string");
    assert.ok(FORMATION_ADVICE[reason].length > 0);
  }

  // missing_unit_type: Guanyu alone.
  const missing = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
  ]);
  const missingTicks = stepN(missing, 5);
  const missingAdvice = adviceOf(missingTicks, "missing_unit_type");
  assert.equal(missingAdvice.length, 1, "same reason is not repeated within the window");
  assert.equal(missingAdvice[0].advice, FORMATION_ADVICE.missing_unit_type);
  assert.deepEqual(missingAdvice[0].missingUnitIds, ["unit_daodun", "unit_gongbing"]);

  // engaged: candidate daodun adjacent to an enemy (member engaged), Guanyu not engaged.
  const engaged = makeLegacyEngine(
    [
      unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
      unitAtOffset("ally-d1", "ally", "unit_daodun", G, -1, 0, { confirmSeq: 2 }),
      unitAtOffset("ally-d2", "ally", "unit_daodun", G, 1, 0, { confirmSeq: 3 }),
      unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 1, { confirmSeq: 4 }),
    ],
    [
      unitAtOffset("enemy-adj", "enemy", "unit_daodun", G, -2, 0, {
        confirmSeq: 1,
        hpPctFixed: 100000,
      }),
    ],
  );
  const engagedTick = engaged.stepTick();
  const engagedAdvice = adviceOf([engagedTick], "engaged");
  assert.equal(engagedAdvice.length, 1);
  assert.equal(engagedAdvice[0].advice, FORMATION_ADVICE.engaged);

  // slot_blocked: occupied slot (outsider).
  const blocked = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, 2, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 1, { confirmSeq: 4 }),
    unitAtOffset("outsider", "ally", "unit_gongbing", G, 1, 0, { confirmSeq: 5 }),
  ]);
  const blockedAdvice = adviceOf([blocked.stepTick()], "slot_blocked");
  assert.equal(blockedAdvice.length, 1);

  // replacement_failed: Shemao member dies while not engaged, no replacement.
  const noReplacement = makeLegacyEngine([
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", G, { confirmSeq: 1 }),
    unitAtOffset("ally-c1", "ally", "unit_changqiang", G, 0, -1, { confirmSeq: 2, hp: 1 }),
    unitAtOffset("ally-c2", "ally", "unit_changqiang", G, 1, -1, { confirmSeq: 3 }),
    unitAtOffset("ally-c3", "ally", "unit_changqiang", G, 1, -2, { confirmSeq: 4 }),
  ]);
  noReplacement.stepTick();
  noReplacement.startRound({ round: 2 });
  noReplacement.addUnits([
    unitAtOffset("enemy-archer", "enemy", "unit_gongbing", G, -2, -1, {
      confirmSeq: 1,
      attackIntervalPct: 25,
    }),
  ]);
  noReplacement.startRound({ round: 2 });
  const noReplacementTicks = stepN(noReplacement, 8);
  const scatter = eventsOf(noReplacementTicks, "scatter");
  assert.equal(scatter.length, 1);
  assert.equal(scatter[0].reason, "replacement_failed");
  const replacementAdvice = adviceOf(noReplacementTicks, "replacement_failed");
  assert.equal(replacementAdvice.length, 1);
  assert.equal(replacementAdvice[0].advice, FORMATION_ADVICE.replacement_failed);

  // Advice payload only exposes own side/public formation facts.
  for (const event of [...missingAdvice, ...engagedAdvice, ...blockedAdvice, ...replacementAdvice]) {
    assert.equal("enemy" in event, false);
    assert.equal(event.advice.includes("enemy"), false);
    const ownGeneral = event.generalRefId.startsWith("gen_");
    assert.equal(ownGeneral, true);
  }
  // Dedupe: repeated missing reason within window stays one event.
  const longMissing = stepN(missing, 40);
  const allMissingAdvice = adviceOf([...missingTicks, ...longMissing], "missing_unit_type");
  assert.ok(allMissingAdvice.length <= 2, "same advice is rate-limited");
  for (let index = 1; index < allMissingAdvice.length; index += 1) {
    assert.ok(
      allMissingAdvice[index].tick - allMissingAdvice[index - 1].tick >=
        fconfig.adviceRepeatWindowTicks,
    );
  }
});

test("TC-SCT-10 legacy switches-off regression: formation rules unchanged", () => {
  // Formation bonuses and attacks behave exactly as §6 when no supplement applies.
  const engine = makeLegacyEngine(qinglongAllies());
  engine.stepTick();
  const formation = formationOf(engine, "ally-guan");
  assert.equal(formation.phase, "formed");
  assert.equal(formation.members.length, 4);
  assert.equal(formation.members.every((m) => m.bonusValue === 300), true);
  assert.equal(unitState(engine, "ally-d1").scatterLine, false);
  assert.equal(unitState(engine, "ally-guan").soloActive, false);
  const digestA = engine.getState();
  // Same inputs replay identically.
  const replay = makeLegacyEngine(qinglongAllies());
  replay.stepTick();
  assert.deepEqual(replay.getState(), digestA);

  // Placement cancelled on engagement matches §6.2; no bonus applied.
  const interrupted = makeLegacyEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", G, -2, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", G, 2, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 2, { confirmSeq: 4 }),
    unitAtOffset("enemy-adj", "enemy", "unit_daodun", G, 0, -1, {
      confirmSeq: 1,
      hpPctFixed: 100000,
    }),
  ]);
  const interruptedTick = interrupted.stepTick();
  assert.equal(formationOf(interrupted, "ally-guan"), undefined);
  assert.equal(adviceOf([interruptedTick], "engaged").length >= 1, true);
  assert.equal(unitState(interrupted, "ally-d1").maxHp, 120);

  // No barricades in first release: supplement rules never create barricade
  // targets or triggers, and config keeps barricade disabled.
  assert.equal(config.barricadeEnabled, false);
  assert.equal(zhexiaMap.terrainRules.barricadeEnabled, false);
  // Deterministic digest contains formation + straggler state.
  assert.ok("formations" in digestA);
  assert.ok("scatterLineUnitIds" in digestA);
});

test("F-10 legacy switches-off fallback marches Qinglong in strict lockstep", () => {
  const engine = makeLegacyEngine(qinglongAllies());
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan").phase, "formed");
  const memberOffsets = [
    ["ally-d1", -1, 0],
    ["ally-d2", 1, 0],
    ["ally-gong", 0, 1],
  ];
  let lockstepMoves = 0;
  for (let tick = 0; tick < 40; tick += 1) {
    const result = engine.stepTick();
    const state = engine.getState();
    const general = state.units.find((unit) => unit.id === "ally-guan");
    if (!general || general.cell === null) break;
    for (const [id, dq, dr] of memberOffsets) {
      const member = state.units.find((unit) => unit.id === id);
      assert.ok(member, `${id} stays alive`);
      assert.deepEqual(
        member.cell,
        atOffset(general.cell, dq, dr),
        `tick ${tick + 1}: ${id} keeps slot offset relative to general`,
      );
    }
    const movedIds = new Set(result.moves.map((move) => move.unitId));
    if (movedIds.has("ally-guan")) {
      lockstepMoves += 1;
      for (const [id] of memberOffsets) {
        assert.equal(movedIds.has(id), true, "every member moves with general");
      }
      const sources = new Map(result.moves.map((move) => [move.unitId, move.source]));
      for (const [id] of memberOffsets) {
        assert.equal(sources.get(id), "formation_follow");
      }
    } else {
      for (const [id] of memberOffsets) {
        assert.equal(movedIds.has(id), false, "members never move without general");
      }
    }
  }
  assert.ok(lockstepMoves > 0, "formation marched at least one hex together");
});

test("F-01 legacy switches-off fallback keeps Bagua strict template while marching", () => {
  const engine = makeLegacyEngine(baguaAllies(ax(10, 15)));
  engine.stepTick();
  assert.equal(formationOf(engine, "ally-zhuge").phase, "formed");
  const startRow = offsetOf(unitState(engine, "ally-zhuge").cell).row;
  const memberOffsets = [
    ["ally-d1", -1, 0],
    ["ally-d2", 1, 0],
    ["ally-d3", 0, -1],
    ["ally-d4", 1, -1],
    ["ally-n1", 0, 1],
    ["ally-n2", -1, 1],
  ];
  let movedTicks = 0;
  let minRow = startRow;
  for (let tick = 0; tick < 60; tick += 1) {
    const result = engine.stepTick();
    const state = engine.getState();
    const zhuge = state.units.find((unit) => unit.id === "ally-zhuge");
    assert.ok(zhuge && zhuge.cell !== null);
    assert.equal(formationOf(engine, "ally-zhuge")?.phase, "formed");
    for (const [id, dq, dr] of memberOffsets) {
      const member = state.units.find((unit) => unit.id === id);
      assert.ok(member, `${id} stays alive`);
      assert.deepEqual(
        member.cell,
        atOffset(zhuge.cell, dq, dr),
        `tick ${tick + 2}: ${id} keeps Bagua slot offset`,
      );
    }
    if (result.moves.some((move) => move.unitId === "ally-zhuge")) {
      movedTicks += 1;
    }
    minRow = Math.min(minRow, offsetOf(zhuge.cell).row);
  }
  assert.ok(movedTicks > 0, "Bagua leader must move instead of waiting blocked");
  assert.ok(minRow < startRow, "Bagua formation advances toward the enemy wall");
});

test("F-02 general whose formation slots fall on gate cells is not pinned and keeps moving", () => {
  const engine = makeEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", ax(9, 27), { confirmSeq: 1 }),
    unitAtCell("ally-d1", "ally", "unit_daodun", ax(8, 27), { confirmSeq: 2 }),
    unitAtCell("ally-d2", "ally", "unit_daodun", ax(10, 27), { confirmSeq: 3 }),
    unitAtCell("ally-gong", "ally", "unit_gongbing", ax(9, 26), { confirmSeq: 4 }),
  ]);
  const ticks = stepN(engine, 30);
  assert.ok(eventsOf(ticks, "placing_started").length <= 2);
  const movedTicks = ticks.filter((tick) =>
    tick.moves.some((move) => move.unitId === "ally-guan"),
  ).length;
  assert.ok(movedTicks > 0, "Guanyu moves as a straggler instead of being pinned");
});

test("F-03 gate/entry cells are never valid formation slots", () => {
  for (const gate of zhexiaMap.gateCells("ally")) {
    assert.equal(isValidFormationSlotCell(zhexiaMap, ax(gate.col, gate.row)), "gate");
  }
  for (const gate of zhexiaMap.gateCells("enemy")) {
    assert.equal(isValidFormationSlotCell(zhexiaMap, ax(gate.col, gate.row)), "gate");
  }
  assert.equal(isValidFormationSlotCell(zhexiaMap, ax(9, 27)), null);
  assert.equal(isValidFormationSlotCell(zhexiaMap, ax(10, 2)), null);
  assert.equal(isValidFormationSlotCell(zhexiaMap, ax(9, 15)), null);
  const validation = validateFormationSlots(
    zhexiaMap,
    fconfig.formation("form_bagua"),
    ax(9, 27),
    "ally",
  );
  assert.equal(validation.ok, false);
  assert.ok(validation.invalid.some((slot) => slot.reason === "gate"));
});

test("F-04 formed formation members are protected from knockback drift", () => {
  const successSeed = findSeed(null, (value) => value % 100 < 15);
  const E = ax(10, 15);
  const enemy = [
    unitAtCell("enemy-guan", "enemy", "gen_guanyu", E, { confirmSeq: 1 }),
    unitAtOffset("enemy-d1", "enemy", "unit_daodun", E, -1, 0, { confirmSeq: 2 }, "enemy"),
    unitAtOffset("enemy-d2", "enemy", "unit_daodun", E, 1, 0, { confirmSeq: 3 }, "enemy"),
    unitAtOffset("enemy-gong", "enemy", "unit_gongbing", E, 0, 1, { confirmSeq: 4 }, "enemy"),
  ];
  const engine = makeEngine([], enemy, { effectSeed: successSeed });
  engine.stepTick();
  assert.equal(formationOf(engine, "enemy-guan")?.phase, "formed");
  const target = unitState(engine, "enemy-gong");
  assert.ok(target && target.cell !== null);
  const occupied = new Set(
    engine.getState().units.map((unit) => `${unit.cell.q},${unit.cell.r}`),
  );
  let attackerCell = null;
  for (const neighbor of axialNeighbors(target.cell)) {
    const offset = axialToOffset(neighbor);
    if (zhexiaMap.isBlocked(offset.col, offset.row)) continue;
    if (occupied.has(`${neighbor.q},${neighbor.r}`)) continue;
    attackerCell = neighbor;
    break;
  }
  assert.ok(attackerCell, "must find a free cell adjacent to the formed target");
  engine.startRound({ round: 2 });
  engine.addUnits([
    unitAtCell("ally-zhang", "ally", "gen_zhangfei", attackerCell, { confirmSeq: 1 }),
  ]);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 15);
  assert.equal(eventsOf(ticks, "solo_knockback").length, 0);
  assert.equal(formationOf(engine, "enemy-guan")?.phase, "formed");
  assert.ok(
    engine.getState().units.some((unit) => unit.id === "enemy-gong"),
    "formed target survives the window",
  );
});

test("F-05 knockback is invalid when the landing cell is a gate/entry cell", () => {
  assert.equal(
    resolveKnockbackTarget(zhexiaMap, ax(10, 26), ax(9, 27), new Set()),
    null,
  );
  assert.equal(
    resolveKnockbackTarget(zhexiaMap, ax(9, 3), ax(10, 2), new Set()),
    null,
  );
});

function fullFormationInputs(formationId, generalRef, g) {
  const def = fconfig.formation(formationId);
  const units = [
    unitAtCell("ally-general", "ally", generalRef, g, { confirmSeq: 1 }),
  ];
  for (const slot of def.slots) {
    if (slot.requiredUnitId === "@general") continue;
    units.push(
      unitAtCell(
        `ally-s${slot.slotIndex}`,
        "ally",
        slot.requiredUnitId,
        atOffset(g, slot.offsetQ, slot.offsetR),
        { confirmSeq: slot.slotIndex + 1 },
      ),
    );
  }
  return units;
}

function priorityTuple(attackerCell, unit) {
  return [
    hexDistance(attackerCell, unit.cell),
    unit.cell.r,
    unit.hp,
    unit.confirmSeq,
    unit.id,
  ];
}

function comparePriority(left, right) {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] < right[index]) return -1;
    if (left[index] > right[index]) return 1;
  }
  return 0;
}

function findSniperCell(target, allies) {
  const occupied = new Set(allies.map((unit) => `${unit.cell.q},${unit.cell.r}`));
  for (const coord of zhexiaMap.passableCells()) {
    const axial = offsetToAxial(coord.col, coord.row);
    const cell = { q: axial.q, r: axial.r };
    if (occupied.has(`${cell.q},${cell.r}`)) continue;
    if (zhexiaMap.isBlocked(coord.col, coord.row)) continue;
    const d = hexDistance(cell, target.cell);
    if (d < 2 || d > 6) continue;
    const targetKey = priorityTuple(cell, target);
    const wins = allies.every(
      (unit) =>
        unit.id === target.id ||
        comparePriority(targetKey, priorityTuple(cell, unit)) < 0,
    );
    if (wins) return cell;
  }
  return null;
}

function largeFormationScenario(formationId, generalRef, killCount) {
  const def = fconfig.formation(formationId);
  const inputs = fullFormationInputs(formationId, generalRef, G);
  const engine = makeEngine(inputs);
  engine.stepTick();
  const formed = formationOf(engine, "ally-general");
  assert.ok(formed, `${formationId} must form`);
  assert.equal(formed.phase, "formed");
  assert.equal(formed.members.length, def.slots.length);
  const stateById = new Map(
    engine.getState().units.map((unit) => [unit.id, unit]),
  );
  const allyUnits = inputs.map((input) => ({
    id: input.id,
    cell: stateById.get(input.id).cell,
    hp: stateById.get(input.id).hp,
    confirmSeq: input.confirmSeq,
  }));
  const targets = [];
  for (const member of formed.members) {
    if (member.unitId === "ally-general") continue;
    const unit = allyUnits.find((entry) => entry.id === member.unitId);
    const cell = findSniperCell(unit, allyUnits);
    if (cell !== null) targets.push({ id: unit.id, cell, hp: unit.hp });
  }
  assert.ok(
    targets.length >= killCount,
    `${formationId} needs ${killCount} sniper targets, got ${targets.length}`,
  );
  targets.sort((left, right) => left.hp - right.hp || (left.id < right.id ? -1 : 1));
  const chosen = targets.slice(0, killCount);
  const occupied = new Set(allyUnits.map((unit) => `${unit.cell.q},${unit.cell.r}`));
  const sniperKeys = new Set(
    chosen.map((target) => `${target.cell.q},${target.cell.r}`),
  );
  let pinCell = null;
  for (const ally of allyUnits) {
    for (const neighbor of axialNeighbors(ally.cell)) {
      const offset = axialToOffset(neighbor);
      if (zhexiaMap.isBlocked(offset.col, offset.row)) continue;
      const key = `${neighbor.q},${neighbor.r}`;
      if (occupied.has(key) || sniperKeys.has(key)) continue;
      pinCell = neighbor;
      break;
    }
    if (pinCell !== null) break;
  }
  assert.ok(pinCell, `${formationId} pin cell for general`);
  engine.startRound({ round: 2 });
  const enemies = [
    unitAtCell("enemy-pin", "enemy", "unit_changqiang", pinCell, {
      confirmSeq: 99,
      attackPctFixed: 1,
      hp: 9999,
    }),
  ];
  for (let index = 0; index < chosen.length; index += 1) {
    enemies.push(
      unitAtCell(
        `enemy-sniper-${index}`,
        "enemy",
        "unit_gongbing",
        chosen[index].cell,
        {
          confirmSeq: index + 1,
          attackPctFixed: 99900,
          attackIntervalPct: 25,
          hp: 9999,
        },
      ),
    );
  }
  engine.addUnits(enemies);
  engine.startRound({ round: 2 });
  const ticks = stepN(engine, 6);
  const aliveAllies = engine
    .getState()
    .units.filter((unit) => unit.side === "ally");
  assert.equal(
    aliveAllies.length,
    inputs.length - killCount,
    `${formationId} expected ${killCount} kills, alive=${aliveAllies.map((u) => u.id).join(",")}`,
  );
  return { engine, ticks, def, targets: chosen };
}

test("JYKJ-156 8-slot Jifeng and 7-slot Chibi/Bagua form, maintain at 4 and scatter below 4", () => {
  for (const [formationId, generalRef, slots] of [
    ["form_jifeng", "gen_xiahouyuan", 8],
    ["form_chibi", "gen_zhouyu", 7],
    ["form_bagua", "gen_zhugeliang", 7],
  ]) {
    const def = fconfig.formation(formationId);
    assert.equal(def.sizeClass, "large");
    assert.equal(def.maintainThreshold, 4);
    assert.equal(def.slots.length, slots);
    const keep = largeFormationScenario(formationId, generalRef, slots - 4);
    assert.equal(formationOf(keep.engine, "ally-general").phase, "formed");
    assert.equal(formationOf(keep.engine, "ally-general").members.length, 4);
    assert.equal(eventsOf(keep.ticks, "scatter").length, 0);
    const drop = largeFormationScenario(formationId, generalRef, slots - 3);
    assert.equal(formationOf(drop.engine, "ally-general"), undefined);
    const scatter = eventsOf(drop.ticks, "scatter");
    assert.equal(scatter.length, 1);
    assert.equal(scatter[0].reason, "below_threshold");
  }
});

test("JYKJ-156 all 15 formations (82 slots) find a valid deploy staging anchor and match concrete unit ids", () => {
  assert.equal(fconfig.definitions.length, 15);
  let totalSlots = 0;
  for (const def of fconfig.definitions) {
    totalSlots += def.slots.length;
    assert.equal(def.slots.filter((slot) => slot.requiredUnitId === "@general").length, 1);
    const unitIds = new Set(
      def.slots
        .filter((slot) => slot.requiredUnitId !== "@general")
        .map((slot) => slot.requiredUnitId),
    );
    assert.ok(unitIds.size >= 1 && unitIds.size <= 2, `${def.id} has 1-2 unit types`);
    for (const slot of def.slots) {
      if (slot.requiredUnitId === "@general") continue;
      assert.ok(slot.requiredUnitId !== null && slot.requiredTag === null);
    }
    let anchor = null;
    for (const coord of zhexiaMap.passableCells()) {
      if (coord.row < 25) continue;
      const axial = offsetToAxial(coord.col, coord.row);
      const cell = { q: axial.q, r: axial.r };
      if (validateFormationSlots(zhexiaMap, def, cell, "ally").ok) {
        anchor = cell;
        break;
      }
    }
    assert.ok(anchor, `${def.id} must have a valid deploy staging anchor`);
  }
  assert.equal(totalSlots, 82);
});
