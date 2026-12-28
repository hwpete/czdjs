import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CombatEngine, combatDigest, createCombatConfig } from "../src/core/combat/index.ts";
import {
  formationSlotCells,
  planFormationAnchor,
  validateFormationSlots,
} from "../src/core/formation/index.ts";
import { axialNeighbors, axialToOffset, formationSlotAxial, hexDistance, offsetToAxial } from "../src/core/hex/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  const tables = {};
  for (const name of names) {
    tables[name.replace(/\.json$/, "")] = JSON.parse(
      await readFile(path.join(dir, name), "utf8"),
    );
  }
  return tables;
}
const tables = await readAllTables();
const config = createCombatConfig(tables);
const formationConfig = config.formationConfig;
const G = offsetToAxial(10, 15);

function ax(col, row) {
  return offsetToAxial(col, row);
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
function configWith(overrides) {
  return createCombatConfig({
    ...tables,
    mode_params: tables.mode_params.map((row) =>
      Object.prototype.hasOwnProperty.call(overrides, row.key)
        ? { ...row, value: overrides[row.key] }
        : row,
    ),
  });
}
function makeEngine(ally, enemy = [], engineConfig = config) {
  return new CombatEngine(engineConfig, {
    sides: { ally: { units: ally }, enemy: { units: enemy } },
  });
}
function stepN(engine, count) {
  const result = [];
  for (let index = 0; index < count; index += 1) result.push(engine.stepTick());
  return result;
}
function formationOf(engine, generalUnitId) {
  return engine.getState().formations.find((entry) => entry.generalUnitId === generalUnitId);
}
function unitState(engine, id) {
  return engine.getState().units.find((entry) => entry.id === id);
}
function eventsOf(ticks, type) {
  return ticks.flatMap((tick) => tick.formationEvents.filter((event) => event.type === type));
}
function qinglongAllies(g = G, extra = {}) {
  return [
    unitAtCell("ally-guan", "ally", "gen_guanyu", g, { confirmSeq: 1, ...(extra.guan ?? {}) }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", g, -1, 0, { confirmSeq: 2, ...(extra.d1 ?? {}) }),
    unitAtOffset("ally-d2", "ally", "unit_daodun", g, 1, 0, { confirmSeq: 3, ...(extra.d2 ?? {}) }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", g, 0, 1, { confirmSeq: 4, ...(extra.gong ?? {}) }),
  ];
}
function baguaAllies(g = G) {
  return [
    unitAtCell("ally-zhuge", "ally", "gen_zhugeliang", g, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_zhongdun", g, -1, 0, { confirmSeq: 2 }),
    unitAtOffset("ally-d2", "ally", "unit_zhongdun", g, 1, 0, { confirmSeq: 3 }),
    unitAtOffset("ally-d3", "ally", "unit_zhongdun", g, 0, -1, { confirmSeq: 4 }),
    unitAtOffset("ally-d4", "ally", "unit_zhongdun", g, 1, -1, { confirmSeq: 5 }),
    unitAtOffset("ally-n1", "ally", "unit_nubing", g, 0, 1, { confirmSeq: 6 }),
    unitAtOffset("ally-n2", "ally", "unit_nubing", g, -1, 1, { confirmSeq: 7 }),
  ];
}

test("G-05 config: 21 new mode params expose the frozen G-04 defaults and validate ranges", () => {
  assert.deepEqual(config.formationBehavior, {
    engageFormEnabled: true,
    softFollowEnabled: true,
    wallRelaxEnabled: true,
    anchorSearchRadius: 3,
    leashRadius: 5,
    guardRadius: 4,
    breakRadius: 6,
    breakTicks: 20,
    placeTimeoutTicks: 20,
    retryCooldownTicks: 15,
    rebuildCooldownTicks: 30,
    stallTicks: 12,
    memberStuckTicks: 15,
    frontInterceptEnabled: true,
    marchAttackAllowed: true,
    largePartialEnabled: true,
    backYieldEnabled: true,
    backlineMeleeEvadeEnabled: true,
    backlineMeleeEvadeRadius: 3,
    backlineEvadeMaxStepsPerTick: 1,
    yieldMaxStepsPerTick: 1,
  });
  assert.throws(
    () => configWith({ formation_leash_radius: 6, formation_break_radius: 5 }),
    /formation_break_radius/,
  );
  const off = configWith({
    formation_engage_form_enabled: false,
    formation_soft_follow_enabled: false,
    formation_wall_relax_enabled: false,
    formation_front_intercept_enabled: false,
    formation_march_attack_allowed: false,
    formation_large_partial_enabled: false,
    formation_back_yield_enabled: false,
    backline_melee_evade_enabled: false,
  });
  assert.equal(
    [
      off.formationBehavior.engageFormEnabled,
      off.formationBehavior.softFollowEnabled,
      off.formationBehavior.wallRelaxEnabled,
      off.formationBehavior.frontInterceptEnabled,
      off.formationBehavior.marchAttackAllowed,
      off.formationBehavior.largePartialEnabled,
      off.formationBehavior.backYieldEnabled,
      off.formationBehavior.backlineMeleeEvadeEnabled,
    ].some(Boolean),
    false,
  );
});

test("G-05 anchor search: nearby legal anchors and large partial compression work near walls", () => {
  const def = formationConfig.formation("form_bagua");
  let found = null;
  for (let row = 2; row <= 9 && found === null; row += 1) {
    for (let col = 3; col <= 16; col += 1) {
      const cell = ax(col, row);
      if (validateFormationSlots(zhexiaMap, def, cell, "ally").ok) continue;
      const plan = planFormationAnchor(zhexiaMap, def, cell, "ally", {
        searchRadius: 3,
        wallRelaxEnabled: true,
        largePartialEnabled: true,
      });
      if (plan !== null && plan.partial && plan.validSlotIndices.length >= def.maintainThreshold) {
        found = { cell, plan };
        break;
      }
    }
  }
  assert.ok(found, "expected at least one wall-front partial Bagua anchor");
  assert.ok(hexDistance(found.cell, found.plan.anchor) <= 3);
  assert.ok(found.plan.validSlotIndices.length >= 4);
  const strictPlan = planFormationAnchor(zhexiaMap, def, found.cell, "ally", {
    searchRadius: 0,
    wallRelaxEnabled: false,
    largePartialEnabled: false,
  });
  assert.equal(strictPlan, null, "switches-off path keeps strict current-cell slots");
  const fullOnlyPlan = planFormationAnchor(zhexiaMap, def, found.cell, "ally", {
    searchRadius: 3,
    wallRelaxEnabled: false,
    largePartialEnabled: false,
  });
  if (fullOnlyPlan !== null) assert.equal(fullOnlyPlan.partial, false);
});

test("G-05 engaged formation: engaged units still enter forming and no engaged advice is emitted", () => {
  const enemy = [
    unitAtOffset("enemy-adj", "enemy", "unit_daodun", G, 0, -1, {
      confirmSeq: 1,
      hpPctFixed: 100000,
    }),
  ];
  const engine = makeEngine(qinglongAllies(), enemy);
  const tick = engine.stepTick();
  assert.equal(formationOf(engine, "ally-guan")?.phase, "formed");
  assert.equal(tick.advice.some((event) => event.reason === "engaged"), false);
});

test("G-05 C3: ranged units keep attacking while marching when the switch is enabled", () => {
  const engine = makeEngine(
    [unitAtCell("ally-nu", "ally", "unit_nubing", ax(10, 18), { confirmSeq: 1, attackIntervalPct: 36 })],
    [unitAtCell("enemy-dummy", "enemy", "unit_gongbing", ax(10, 14), { confirmSeq: 1, hpPctFixed: 100000, attackIntervalPct: 100000 })],
  );
  const ticks = stepN(engine, 30);
  const both = ticks.find((tick) => {
    const attacked = tick.attacks.some((event) => event.attackerId === "ally-nu");
    const moved = tick.moves.some((event) => event.unitId === "ally-nu");
    return attacked && moved;
  });
  assert.ok(both, "ranged unit should have at least one tick with move + attack");
});

test("G-05 wall_committed: an unengaged wall attacker is exempt from formation call-up", () => {
  const wallGeneral = ax(10, 3);
  const engine = makeEngine([
    unitAtCell("ally-guan", "ally", "gen_guanyu", wallGeneral, { confirmSeq: 1 }),
    unitAtOffset("ally-d1", "ally", "unit_daodun", wallGeneral, -1, 0, { confirmSeq: 2 }),
    unitAtCell("ally-d2", "ally", "unit_daodun", ax(10, 2), { confirmSeq: 3 }),
    unitAtOffset("ally-gong", "ally", "unit_gongbing", wallGeneral, 0, 1, { confirmSeq: 4 }),
  ]);
  const tick = engine.stepTick();
  assert.equal(unitState(engine, "ally-d2")?.wallCommitted, true);
  assert.equal(formationOf(engine, "ally-guan"), undefined);
  assert.ok(tick.advice.some((event) => event.reason === "missing_unit_type"));
});

test("G-05 soft follow: members stay within leash, do not overlap, and the anchor advances", () => {
  const engine = makeEngine(qinglongAllies());
  engine.stepTick();
  const ticks = stepN(engine, 40);
  const formation = formationOf(engine, "ally-guan");
  assert.equal(formation?.phase, "formed");
  const general = unitState(engine, "ally-guan");
  assert.ok(general && general.cell);
  assert.ok(axialToOffset(general.cell).row < 15, "anchor advances toward enemy wall");
  const cells = new Set();
  const state = engine.getState();
  for (const unit of state.units) {
    if (!unit.cell) continue;
    const key = `${unit.cell.q},${unit.cell.r}`;
    assert.equal(cells.has(key), false, `overlap at ${key}`);
    cells.add(key);
  }
  for (const member of formation.members) {
    const unit = state.units.find((entry) => entry.id === member.unitId);
    assert.ok(unit?.cell);
    assert.ok(hexDistance(unit.cell, general.cell) <= 5, `${member.unitId} exceeds leash`);
  }
  assert.ok(ticks.some((tick) => tick.moves.some((move) => move.source === "formation_soft_follow")));
});

test("G-05 backline evade: non-formed ranged units step away from an adjacent melee threat", () => {
  const threatenCell = ax(10, 14);
  const engine = makeEngine(
    [unitAtCell("ally-archer", "ally", "unit_gongbing", ax(10, 15), { confirmSeq: 1 })],
    [unitAtCell("enemy-melee", "enemy", "unit_daodun", threatenCell, { confirmSeq: 1, hpPctFixed: 100000 })],
  );
  const ticks = stepN(engine, 40);
  const evade = ticks.flatMap((tick) => tick.moves).find(
    (move) => move.unitId === "ally-archer" && move.source === "backline_evade",
  );
  assert.ok(evade, "ranged unit emitted backline_evade move");
  assert.ok(
    hexDistance(evade.to, threatenCell) > hexDistance(evade.from, threatenCell),
    "evade increases distance to the melee threat",
  );
});

test("G-05 front intercept: front members react to a threat next to the backline", () => {
  const g = G;
  const enemyCell = atOffset(g, 1, 1);
  const engine = makeEngine(baguaAllies(g), [
    unitAtCell("enemy-threat", "enemy", "unit_daodun", enemyCell, {
      confirmSeq: 1,
      hpPctFixed: 100000,
      attackIntervalPct: 100000,
    }),
  ]);
  const ticks = stepN(engine, 25);
  assert.equal(formationOf(engine, "ally-zhuge")?.phase, "formed");
  const frontMoved = ticks.some((tick) =>
    tick.moves.some(
      (move) =>
        (move.unitId === "ally-d1" || move.unitId === "ally-d2" || move.unitId === "ally-d3") &&
        move.source === "formation_soft_follow",
    ),
  );
  assert.ok(frontMoved, "at least one front member moved to cover the threat");
});

test("G-05 formed backline evade: backline moves away within leash and never crosses the front line", () => {
  const g = G;
  const engine = makeEngine(baguaAllies(g), [
    unitAtCell("enemy-threat", "enemy", "unit_daodun", atOffset(g, 1, 1), {
      confirmSeq: 1,
      hpPctFixed: 100000,
      attackIntervalPct: 100000,
    }),
  ]);
  const ticks = stepN(engine, 30);
  const evade = ticks.flatMap((tick) => tick.moves).find(
    (move) => move.unitId === "ally-n1" && move.source === "backline_evade",
  );
  assert.ok(evade, "formed backline member emitted backline_evade");
  const state = engine.getState();
  const formation = state.formations.find((entry) => entry.generalUnitId === "ally-zhuge");
  assert.equal(formation?.phase, "formed");
  const general = state.units.find((entry) => entry.id === "ally-zhuge");
  const backline = state.units.find((entry) => entry.id === "ally-n1");
  const frontRows = formation.members
    .filter((entry) => entry.line === "front")
    .map((entry) => state.units.find((unit) => unit.id === entry.unitId)?.cell)
    .filter(Boolean)
    .map((cell) => axialToOffset(cell).row);
  assert.ok(general?.cell && backline?.cell);
  assert.ok(hexDistance(backline.cell, general.cell) <= 5, "formed backline obeys leash");
  assert.ok(
    axialToOffset(backline.cell).row >= Math.min(...frontRows),
    "formed backline does not cross in front of the front line",
  );
});

test("G-05 cooldowns: idle placement times out, idle formed team stalls, and rebuild cooldown is honored", () => {
  const timeoutConfig = configWith({
    formation_place_timeout_ticks: 2,
    formation_retry_cooldown_ticks: 4,
    formation_rebuild_cooldown_ticks: 4,
    formation_stall_ticks: 2,
  });
  const slow = makeEngine(
    [
      unitAtCell("ally-guan", "ally", "gen_guanyu", G, { confirmSeq: 1 }),
      unitAtOffset("ally-d1", "ally", "unit_daodun", G, -2, 0, { confirmSeq: 2 }),
      unitAtOffset("ally-d2", "ally", "unit_daodun", G, 2, 0, { confirmSeq: 3 }),
      unitAtOffset("ally-gong", "ally", "unit_gongbing", G, 0, 2, { confirmSeq: 4 }),
    ],
    [],
    timeoutConfig,
  );
  const first = stepN(slow, 5);
  assert.ok(
    eventsOf(first, "placement_cancelled").some((event) => event.reason === "timeout"),
    "idle placement reaches timeout",
  );
  const afterCancel = eventsOf(first.slice(3), "placing_started");
  assert.equal(afterCancel.length, 0, "retry cooldown blocks immediate restart");

  const ringFormation = qinglongAllies();
  const ringOccupied = new Set(ringFormation.map((unit) => `${unit.cell.q},${unit.cell.r}`));
  const blockers = [];
  let blockerSeq = 100;
  for (const member of ringFormation) {
    for (const neighbor of axialNeighbors(member.cell)) {
      const offset = axialToOffset(neighbor);
      if (!zhexiaMap.isInGrid(offset.col, offset.row)) continue;
      if (zhexiaMap.isBlocked(offset.col, offset.row)) continue;
      const key = `${neighbor.q},${neighbor.r}`;
      if (ringOccupied.has(key)) continue;
      ringOccupied.add(key);
      blockers.push(
        unitAtCell(`blocker-${blockerSeq}`, "ally", "unit_daodun", neighbor, {
          confirmSeq: blockerSeq,
        }),
      );
      blockerSeq += 1;
    }
  }
  const formed = makeEngine([...ringFormation, ...blockers], [], timeoutConfig);
  for (const blocker of blockers) formed.setUnitMoveGoal(blocker.id, blocker.cell);
  const formedTicks = stepN(formed, 6);
  const stalled = eventsOf(formedTicks, "scatter").find((event) => event.reason === "stalled");
  assert.ok(stalled, "idle formed team scatters as stalled");
  const resumed = formedTicks
    .flatMap((tick) => tick.formationEvents)
    .filter(
      (event) =>
        event.type === "placing_started" &&
        event.tick >= stalled.tick &&
        event.tick < stalled.tick + 4,
    );
  assert.equal(resumed.length, 0, "rebuild cooldown blocks immediate re-form");
});

test("G-05 determinism: identical default inputs produce identical tick state digests", () => {
  const run = () => {
    const engine = makeEngine(baguaAllies(), [
      unitAtCell("enemy-front", "enemy", "unit_changqiang", ax(10, 13), { confirmSeq: 1, hpPctFixed: 100000 }),
    ]);
    return stepN(engine, 35).map((tick) => combatDigest(tick.state));
  };
  assert.deepEqual(run(), run());
});
