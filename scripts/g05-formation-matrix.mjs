import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CombatEngine, createCombatConfig } from "../src/core/combat/index.ts";
import {
  formationSlotAxial,
  hexDistance,
  offsetToAxial,
  axialToOffset,
} from "../src/core/hex/index.ts";
import { formationSlotCells, validateFormationSlots } from "../src/core/formation/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import { Xorshift32Stream } from "../src/core/rng/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const tables = {};
  for (const name of (await readdir(dir)).filter((item) => item.endsWith(".json"))) {
    tables[name.replace(/\.json$/, "")] = JSON.parse(
      await readFile(path.join(dir, name), "utf8"),
    );
  }
  return tables;
}

const tables = await readAllTables();
const config = createCombatConfig(tables);
const fconfig = config.formationConfig;
const runtimeJson = JSON.parse(
  await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"),
);

function ax(col, row) {
  return offsetToAxial(col, row);
}
function off(cell) {
  return axialToOffset(cell);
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
function unitAtColRow(id, side, refId, col, row, extra = {}) {
  return unitAtCell(id, side, refId, ax(col, row), extra);
}

function buildFormation(side, def, col, row, seqBase = 1) {
  const g = ax(col, row);
  const units = [];
  let seq = seqBase;
  for (const slot of def.slots) {
    seq += 1;
    const cell = formationSlotAxial(g, { dq: slot.offsetQ, dr: slot.offsetR }, side);
    if (slot.requiredUnitId === "@general") {
      units.push(
        unitAtCell(`${side}-${def.generalId}`, side, def.generalId, cell, {
          confirmSeq: seq,
        }),
      );
    } else {
      units.push(
        unitAtCell(
          `${side}-${def.generalId}-s${slot.slotIndex}`,
          side,
          slot.requiredUnitId,
          cell,
          { confirmSeq: seq },
        ),
      );
    }
  }
  return units;
}

function makeEngine(ally, enemy, options = {}) {
  return new CombatEngine(config, {
    ...options,
    sides: {
      ally: { units: ally, ...(options.allySetup ?? {}) },
      enemy: { units: enemy, ...(options.enemySetup ?? {}) },
    },
  });
}

function enemyWallCells() {
  const cells = [];
  for (let row = 0; row <= 1; row += 1) {
    for (let col = 5; col <= 14; col += 1) {
      cells.push(ax(col, row));
    }
  }
  return cells;
}
const WALL_CELLS = enemyWallCells();

function adjacentToEnemyWall(cell) {
  return WALL_CELLS.some((w) => hexDistance(cell, w) <= 1);
}

function nearestValidWallAnchor(def) {
  let best = null;
  for (const coord of zhexiaMap.passableCells()) {
    if (coord.row < 2 || coord.row > 10) continue;
    const cell = ax(coord.col, coord.row);
    if (!validateFormationSlots(zhexiaMap, def, cell, "ally").ok) continue;
    const score = Math.abs(coord.col - 10) * 100 + coord.row;
    if (best === null || score < best.score) best = { cell, score, col: coord.col, row: coord.row };
  }
  return best;
}

function findPassableAtDistance(center, targetDistance, side = "ally") {
  let best = null;
  for (const coord of zhexiaMap.passableCells()) {
    if (coord.row < 3 || coord.row > 27) continue;
    const cell = ax(coord.col, coord.row);
    if (zhexiaMap.isGateCell(coord.col, coord.row, side)) continue;
    const d = hexDistance(center, cell);
    if (d !== targetDistance) continue;
    if (best === null || Math.abs(coord.col - 10) < Math.abs(best.col - 10)) {
      best = { cell, col: coord.col, row: coord.row };
    }
  }
  return best;
}

function findKnockbackSeed() {
  for (let seed = 1; seed < 10000; seed += 1) {
    const next = new Xorshift32Stream(seed).nextUint32();
    if (next % 100 < 15) return seed;
  }
  throw new Error("no knockback seed");
}
const KNOCKBACK_SEED = findKnockbackSeed();

function summarizeRun(name, def, engine, opts = {}) {
  const generalId = `ally-${def.generalId}`;
  const memberIds = new Set(
    engine.getState().units.filter((u) => u.side === "ally").map((u) => u.id),
  );
  const startState = engine.getState();
  const startGen = startState.units.find((u) => u.id === generalId);
  const startRow = startGen?.cell ? off(startGen.cell).row : null;
  const startCol = startGen?.cell ? off(startGen.cell).col : null;
  const maxTicks = opts.maxTicks ?? 130;
  const ticks = [];
  let error = null;
  let rounds = 1;
  try {
    for (let i = 0; i < maxTicks; i += 1) {
      const result = engine.stepTick();
      ticks.push(result);
      if (result.finished) {
        if (opts.multiRound && i < maxTicks - 1) {
          rounds += 1;
          engine.startRound({ round: rounds });
          continue;
        }
        break;
      }
    }
  } catch (e) {
    error = e?.message ?? String(e);
  }
  const formedEvents = [];
  const scatterEvents = [];
  const cancelEvents = [];
  const placingEvents = [];
  const replacementStarted = [];
  const replacementArrived = [];
  const knockbackEvents = [];
  let minGenRow = startRow ?? 999;
  let wallReachTick = null;
  let blockedTicks = 0;
  let zeroProgressTicks = 0;
  let zeroProgressStreak = 0;
  let maxZeroProgressStreak = 0;
  let noMoveStreak = 0;
  let maxNoMoveStreak = 0;
  let noActionStreak = 0;
  let maxNoActionStreak = 0;
  let firstWallAttackTick = null;
  let wallAttackTicks = 0;
  let attacksByMembers = 0;
  let wallDamageDealt = 0;
  let wallDamageTaken = 0;
  let movedTicks = 0;
  let driftTicks = 0;
  let formedTicks = 0;
  let bonusTicks = 0;
  let overlapTicks = 0;
  let illegalMoveTicks = 0;
  let leashViolationTicks = 0;
  let maxLeashDistance = 0;
  for (const r of ticks) {
    const t = r.tick;
    for (const ev of r.formationEvents) {
      if (ev.type === "formed") formedEvents.push({ tick: t, formationId: ev.formationId });
      if (ev.type === "scatter") scatterEvents.push({ tick: t, reason: ev.reason });
      if (ev.type === "placement_cancelled") cancelEvents.push({ tick: t, reason: ev.reason });
      if (ev.type === "placing_started") placingEvents.push(t);
      if (ev.type === "replacement_started") replacementStarted.push({ tick: t, unitId: ev.unitId });
      if (ev.type === "replacement_arrived") replacementArrived.push({ tick: t, unitId: ev.unitId });
      if (ev.type === "solo_knockback") {
        knockbackEvents.push({
          tick: t,
          unitId: ev.targetId,
          from: `${off(ev.from).col},${off(ev.from).row}`,
          to: `${off(ev.to).col},${off(ev.to).row}`,
        });
      }
    }
    const gen = r.state.units.find((u) => u.id === generalId);
    if (gen?.cell) minGenRow = Math.min(minGenRow, off(gen.cell).row);
    if (wallReachTick === null) {
      const onWall = r.state.units.some(
        (u) => memberIds.has(u.id) && u.cell !== null && adjacentToEnemyWall(u.cell),
      );
      if (onWall) wallReachTick = t;
    }
    const memberMoves = r.moves.filter((m) => memberIds.has(m.unitId));
    if (memberMoves.length > 0) movedTicks += 1;
    blockedTicks += r.waits.filter(
      (w) => memberIds.has(w.unitId) && w.reason === "blocked",
    ).length;
    const memberAttacks = r.attacks.filter((a) => memberIds.has(a.attackerId));
    attacksByMembers += memberAttacks.length;
    for (const hit of r.wallHits) {
      if (hit.side === "enemy") wallDamageDealt += hit.overflowDamage;
      if (hit.side === "ally") wallDamageTaken += hit.overflowDamage;
    }
    const occupied = new Set();
    for (const unit of r.state.units) {
      if (unit.cell === null) continue;
      const key = `${unit.cell.q},${unit.cell.r}`;
      if (occupied.has(key)) overlapTicks += 1;
      occupied.add(key);
    }
    const illegalMove = r.moves.some((move) => {
      const to = off(move.to);
      return (
        !zhexiaMap.isInGrid(to.col, to.row) ||
        zhexiaMap.isBlocked(to.col, to.row) ||
        zhexiaMap.isEntryCell(to.col, to.row, move.side)
      );
    });
    if (illegalMove) illegalMoveTicks += 1;
    const formation = r.state.formations.find((f) => f.generalUnitId === generalId);
    if (formation?.phase === "formed") {
      formedTicks += 1;
      const memberUnits = r.state.units.filter(
        (u) => formation.members.some((m) => m.unitId === u.id) && u.cell !== null,
      );
      let drift = false;
      const defNow = fconfig.formation(formation.formationId);
      const g = r.state.units.find((u) => u.id === generalId);
      if (defNow && g?.cell) {
        const slots = formationSlotCells(defNow, g.cell, "ally");
        for (const m of formation.members) {
          const unit = r.state.units.find((u) => u.id === m.unitId);
          const expected = slots.find((s) => s.slotIndex === m.slotIndex)?.cell;
          if (unit?.cell && expected) {
            if (unit.cell.q !== expected.q || unit.cell.r !== expected.r) drift = true;
          }
        }
      }
      if (drift) driftTicks += 1;
      const withFormation = memberUnits.filter((u) => u.formationId !== null).length;
      if (withFormation === formation.members.length && formation.members.length > 0) bonusTicks += 1;
      if (g?.cell) {
        for (const unit of memberUnits) {
          const distance = hexDistance(unit.cell, g.cell);
          if (distance > maxLeashDistance) maxLeashDistance = distance;
          if (distance > config.formationBehavior.leashRadius) leashViolationTicks += 1;
        }
      }
    }
    // zero progress: formation exists (formed) and no member moved + no member attacked
    if (formation?.phase === "formed") {
      if (memberMoves.length === 0) {
        noMoveStreak += 1;
        if (noMoveStreak > maxNoMoveStreak) maxNoMoveStreak = noMoveStreak;
      } else {
        noMoveStreak = 0;
      }
      const memberWallHits = r.wallHits.filter(
        (h) => h.side === "enemy" && memberAttacks.length > 0,
      ).length;
      if (memberMoves.length === 0 && memberAttacks.length === 0 && memberWallHits === 0) {
        zeroProgressTicks += 1;
        zeroProgressStreak += 1;
        if (zeroProgressStreak > maxZeroProgressStreak) maxZeroProgressStreak = zeroProgressStreak;
        noActionStreak += 1;
        if (noActionStreak > maxNoActionStreak) maxNoActionStreak = noActionStreak;
      } else {
        zeroProgressStreak = 0;
        noActionStreak = 0;
      }
    } else {
      zeroProgressStreak = 0;
      noMoveStreak = 0;
      noActionStreak = 0;
    }
    if (memberAttacks.length > 0 && r.wallHits.some((h) => h.side === "enemy")) {
      wallAttackTicks += 1;
      if (firstWallAttackTick === null) firstWallAttackTick = t;
    }
  }
  const finalState = engine.getState();
  const finalFormation = finalState.formations.find((f) => f.generalUnitId === generalId);
  return {
    name,
    ok: error === null,
    error,
    formation: def.id,
    sizeClass: def.sizeClass,
    slots: def.slots.length,
    startCol,
    startRow,
    ticks: ticks.length,
    formed: formedEvents.length > 0,
    formedTick: formedEvents[0]?.tick ?? null,
    placingAttempts: placingEvents.length,
    cancellationCount: cancelEvents.length,
    cancellationReasons: [...new Set(cancelEvents.map((e) => e.reason))],
    scatterCount: scatterEvents.length,
    scatterReasons: [...new Set(scatterEvents.map((e) => e.reason))],
    replacementStarted: replacementStarted.length,
    replacementArrived: replacementArrived.length,
    finalPhase: finalFormation?.phase ?? null,
    finalMembers: finalFormation?.members.length ?? 0,
    advanceRows: startRow === null ? null : startRow - minGenRow,
    minGenRow: startRow === null ? null : minGenRow,
    wallReachTick,
    blockedTicks,
    formedTicks,
    bonusTicks,
    movedTicks,
    zeroProgressTicks,
    maxZeroProgressStreak,
    maxNoMoveStreak,
    maxNoActionStreak,
    stalled: maxNoActionStreak >= 30,
    firstWallAttackTick,
    wallAttackTicks,
    attacksByMembers,
    wallDamageDealt,
    wallDamageTaken,
    driftTicks,
    overlapTicks,
    illegalMoveTicks,
    leashViolationTicks,
    maxLeashDistance,
    knockbackEvents,
    finishResult: finalState.result ?? null,
    finishReason: finalState.reason ?? null,
  };
}

function makeScenario(def, scenario) {
  const generalRef = def.generalId;
  if (scenario === "open_march") {
    const units = buildFormation("ally", def, 10, 15);
    return { engine: makeEngine(units, []), maxTicks: 130 };
  }
  if (scenario === "choke_march") {
    const units = buildFormation("ally", def, 10, 24);
    return { engine: makeEngine(units, []), maxTicks: 130 };
  }
  if (scenario === "choke_long") {
    const units = buildFormation("ally", def, 10, 24);
    return { engine: makeEngine(units, []), maxTicks: 390, multiRound: true };
  }
  if (scenario === "wall_anchor") {
    const anchor = nearestValidWallAnchor(def);
    if (!anchor) return { engine: null, error: "no valid wall anchor" };
    const units = buildFormation("ally", def, anchor.col, anchor.row);
    return { engine: makeEngine(units, []), maxTicks: 60, anchor: `${anchor.col},${anchor.row}` };
  }
  if (scenario === "wall_front_attempt") {
    const g = ax(10, 2);
    const units = [unitAtCell("ally-" + generalRef, "ally", generalRef, g, { confirmSeq: 1 })];
    const used = new Set([`${g.q},${g.r}`]);
    let seq = 2;
    for (const slot of def.slots) {
      if (slot.requiredUnitId === "@general") continue;
      let desired = formationSlotAxial(g, { dq: slot.offsetQ, dr: slot.offsetR }, "ally");
      let chosen = null;
      const dOff = axialToOffset(desired);
      if (zhexiaMap.isInGrid(dOff.col, dOff.row) && !zhexiaMap.isBlocked(dOff.col, dOff.row) && !zhexiaMap.isEntryCell(dOff.col, dOff.row, "ally") && !used.has(`${desired.q},${desired.r}`)) {
        chosen = desired;
      } else {
        const cands = [];
        for (const coord of zhexiaMap.passableCells()) {
          if (coord.row < 2 || coord.row > 8) continue;
          if (zhexiaMap.isEntryCell(coord.col, coord.row, "ally")) continue;
          const cell = ax(coord.col, coord.row);
          if (hexDistance(cell, g) > 3) continue;
          if (used.has(`${cell.q},${cell.r}`)) continue;
          cands.push({ cell, d: hexDistance(cell, desired) });
        }
        cands.sort((a, b) => a.d - b.d);
        chosen = cands[0]?.cell ?? null;
      }
      if (!chosen) continue;
      used.add(`${chosen.q},${chosen.r}`);
      units.push(unitAtCell(`ally-${generalRef}-s${slot.slotIndex}`, "ally", slot.requiredUnitId, chosen, { confirmSeq: seq++ }));
    }
    return { engine: makeEngine(units, []), maxTicks: 60 };
  }
  if (scenario === "entry_gate") {
    const g = ax(9, 28);
    const units = [
      unitAtCell("ally-" + generalRef, "ally", generalRef, g, { confirmSeq: 1 }),
    ];
    // place each required unit at a distinct valid deploy cell within radius 3 of the general
    const used = new Set([`${g.q},${g.r}`]);
    const candidates = [];
    for (const coord of zhexiaMap.deployPassableCells("ally")) {
      if (zhexiaMap.isEntryCell(coord.col, coord.row, "ally")) continue;
      const cell = ax(coord.col, coord.row);
      if (hexDistance(cell, g) > 3) continue;
      candidates.push({ cell, d: hexDistance(cell, g) });
    }
    candidates.sort((a, b) => a.d - b.d);
    let ci = 0;
    let seq = 2;
    for (const slot of def.slots) {
      if (slot.requiredUnitId === "@general") continue;
      while (ci < candidates.length && used.has(`${candidates[ci].cell.q},${candidates[ci].cell.r}`)) ci += 1;
      if (ci >= candidates.length) break;
      const c = candidates[ci++];
      used.add(`${c.cell.q},${c.cell.r}`);
      units.push(unitAtCell(`ally-${generalRef}-s${slot.slotIndex}`, "ally", slot.requiredUnitId, c.cell, { confirmSeq: seq++ }));
    }
    return { engine: makeEngine(units, [], { maxTicks: 130 }), maxTicks: 130 };
  }
  if (scenario === "engage") {
    const units = buildFormation("ally", def, 10, 15);
    const gCell = ax(10, 15);
    const pick = findPassableAtDistance(gCell, 5, "ally");
    const enemy = pick
      ? [unitAtCell("enemy-dummy", "enemy", "unit_daodun", pick.cell, { confirmSeq: 1, hpPctFixed: 50000 })]
      : [];
    return { engine: makeEngine(units, enemy), maxTicks: 130 };
  }
  if (scenario === "enemy_wallfront") {
    const units = buildFormation("ally", def, 15, 12);
    const enemy = [];
    for (let col = 6; col <= 13; col += 1) {
      enemy.push(
        unitAtColRow(`enemy-w${col}`, "enemy", "unit_daodun", col, 2, {
          confirmSeq: 100 + col,
          hpPctFixed: 50000,
        }),
      );
    }
    return { engine: makeEngine(units, enemy), maxTicks: 130 };
  }
  if (scenario === "knockback") {
    // Enemy formation at (10,15); ally Zhangfei adjacent to a member after forming.
    const enemyUnits = buildFormation("enemy", def, 10, 15).map((u) => ({
      ...u,
      hpPctFixed: 50000,
    }));
    const engine = makeEngine([], enemyUnits, { effectSeed: KNOCKBACK_SEED });
    engine.stepTick();
    const state1 = engine.getState();
    const form1 = state1.formations[0];
    const enemyGeneralId = "enemy-" + def.generalId;
    const member = form1?.members.find((m) => m.unitId !== enemyGeneralId) ?? form1?.members[0];
    const memberUnit = state1.units.find((u) => u.id === member?.unitId);
    if (!form1 || !memberUnit?.cell) return { engine: null, error: "no formed member for knockback" };
    const occupied = new Set(state1.units.map((u) => `${u.cell.q},${u.cell.r}`));
    let attackerCell = null;
    for (const coord of zhexiaMap.passableCells()) {
      const cell = ax(coord.col, coord.row);
      if (occupied.has(`${cell.q},${cell.r}`)) continue;
      if (hexDistance(cell, memberUnit.cell) !== 1) continue;
      attackerCell = cell;
      break;
    }
    if (!attackerCell) return { engine: null, error: "no free attacker cell" };
    engine.startRound({ round: 2 });
    engine.addUnits([
      unitAtCell("ally-zhang", "ally", "gen_zhangfei", attackerCell, {
        confirmSeq: 1,
        hpPctFixed: 50000,
      }),
    ]);
    engine.startRound({ round: 2 });
    const drifts = [];
    const knockEvents = [];
    let formedPhaseTicks = 0;
    for (let i = 0; i < 30; i += 1) {
      const r = engine.stepTick();
      for (const ev of r.formationEvents) {
        if (ev.type === "solo_knockback") {
          knockEvents.push({ tick: r.tick, targetId: ev.targetId, attackerId: ev.unitId });
        }
      }
      const f = r.state.formations.find((x) => x.side === "enemy");
      if (f?.phase === "formed") {
        formedPhaseTicks += 1;
        const defNow = fconfig.formation(f.formationId);
        const g = r.state.units.find((u) => u.id === f.generalUnitId);
        if (defNow && g?.cell) {
          const slots = formationSlotCells(defNow, g.cell, "enemy");
          for (const m of f.members) {
            const u = r.state.units.find((x) => x.id === m.unitId);
            const expected = slots.find((x) => x.slotIndex === m.slotIndex)?.cell;
            if (u?.cell && expected && (u.cell.q !== expected.q || u.cell.r !== expected.r)) {
              drifts.push({ tick: r.tick, unitId: m.unitId });
            }
          }
        }
      }
    }
    const final = engine.getState();
    const finalForm = final.formations.find((f) => f.side === "enemy");
    return {
      engine: null,
      custom: {
        name: "knockback",
        formation: def.id,
        sizeClass: def.sizeClass,
        slots: def.slots.length,
        ok: true,
        beforePhase: "formed",
        finalPhase: finalForm?.phase ?? null,
        formedPhaseTicks,
        driftTicks: drifts.length,
        knockbackEvents: knockEvents,
        targetProtected: knockEvents.filter((e) => e.targetId.startsWith("enemy-")).length === 0,
        totalAlly: 1,
        bonusUnits: finalForm?.members.length ?? 0,
      },
    };
  }
  if (scenario === "cross_round") {
    const units = buildFormation("ally", def, 10, 15);
    const engine = makeEngine(units, []);
    for (let i = 0; i < 5; i += 1) engine.stepTick();
    const before = engine.getState();
    const generalId = "ally-" + generalRef;
    const beforeForm = before.formations.find((f) => f.generalUnitId === generalId);
    engine.startRound({ round: 2 });
    engine.startRound({ round: 2 });
    const startState = engine.getState();
    const startForm = startState.formations.find((f) => f.generalUnitId === generalId);
    // run 5 more ticks and record
    const tickSummary = [];
    for (let i = 0; i < 5; i += 1) {
      const r = engine.stepTick();
      tickSummary.push({
        tick: r.tick,
        phase: r.state.formations.find((f) => f.generalUnitId === generalId)?.phase ?? null,
        formedEvents: r.formationEvents.filter((e) => e.type === "formed").length,
        scatterEvents: r.formationEvents.filter((e) => e.type === "scatter").length,
      });
    }
    const after = engine.getState();
    const afterForm = after.formations.find((f) => f.generalUnitId === generalId);
    const afterUnits = after.units.filter((u) => u.side === "ally");
    const bonusCount = afterUnits.filter((u) => u.formationId !== null).length;
    return {
      engine: null,
      custom: {
        name: "cross_round",
        formation: def.id,
        sizeClass: def.sizeClass,
        slots: def.slots.length,
        beforePhase: beforeForm?.phase ?? null,
        afterRestartPhase: startForm?.phase ?? null,
        finalPhase: afterForm?.phase ?? null,
        afterRestartMembers: startForm?.members.length ?? 0,
        finalMembers: afterForm?.members.length ?? 0,
        bonusUnits: bonusCount,
        totalAlly: afterUnits.length,
        ticks: tickSummary,
        ok: true,
      },
    };
  }
  throw new Error(`unknown scenario ${scenario}`);
}

const scenarioNames = [
  "open_march",
  "choke_march",
  "choke_long",
  "wall_anchor",
  "wall_front_attempt",
  "entry_gate",
  "engage",
  "enemy_wallfront",
  "knockback",
  "cross_round",
];

const results = [];
for (const def of fconfig.definitions) {
  for (const scenario of scenarioNames) {
    let built;
    try {
      built = makeScenario(def, scenario);
    } catch (e) {
      results.push({ formation: def.id, sizeClass: def.sizeClass, slots: def.slots.length, name: scenario, ok: false, error: e?.message ?? String(e) });
      continue;
    }
    if (built.custom) {
      results.push({ ...built.custom, name: `${scenario}:${def.id}`, scenario });
      continue;
    }
    if (!built.engine) {
      results.push({ formation: def.id, sizeClass: def.sizeClass, slots: def.slots.length, name: scenario, scenario, ok: false, error: built.error });
      continue;
    }
    const summary = summarizeRun(`${scenario}:${def.id}`, def, built.engine, { maxTicks: built.maxTicks, multiRound: built.multiRound === true });
    results.push({ ...summary, scenario, anchor: built.anchor, preFormed: built.preFormed ?? false });
  }
}

// Aggregates per scenario
const aggregation = {};
for (const scenario of scenarioNames) {
  const rows = results.filter((r) => r.scenario === scenario && r.ok);
  const byClass = (sizeClass) => rows.filter((r) => r.sizeClass === sizeClass);
  const agg = (list) => {
    if (list.length === 0) return null;
    const avg = (f) => Number((list.reduce((s, r) => s + (f(r) ?? 0), 0) / list.length).toFixed(2));
    return {
      n: list.length,
      formedRate: Number((list.filter((r) => r.formed === true || r.beforePhase === "formed").length / list.length).toFixed(3)),
      avgAdvanceRows: avg((r) => r.advanceRows),
      reachedWallRate: scenario === "open_march" || scenario === "choke_march" || scenario === "engage" || scenario === "enemy_wallfront"
        ? Number((list.filter((r) => r.wallReachTick !== null).length / list.length).toFixed(3))
        : null,
      avgBlockedTicks: avg((r) => r.blockedTicks),
      avgZeroProgressTicks: avg((r) => r.zeroProgressTicks),
      maxZeroProgressStreak: Math.max(0, ...list.map((r) => r.maxZeroProgressStreak ?? 0)),
      maxNoMoveStreak: Math.max(0, ...list.map((r) => r.maxNoMoveStreak ?? 0)),
      maxNoActionStreak: Math.max(0, ...list.map((r) => r.maxNoActionStreak ?? 0)),
      stalledRate: Number((list.filter((r) => r.stalled === true).length / list.length).toFixed(3)),
      avgFirstWallAttackTick: avg((r) => r.firstWallAttackTick),
      scatterReasons: [...new Set(list.flatMap((r) => r.scatterReasons ?? []))],
      cancellationReasons: [...new Set(list.flatMap((r) => r.cancellationReasons ?? []))],
      avgWallDamageDealt: avg((r) => r.wallDamageDealt),
      avgAttacks: avg((r) => r.attacksByMembers),
      driftTicksAvg: avg((r) => r.driftTicks),
      overlapTicks: avg((r) => r.overlapTicks),
      illegalMoveTicks: avg((r) => r.illegalMoveTicks),
      leashViolationTicks: avg((r) => r.leashViolationTicks),
      maxLeashDistance: Math.max(0, ...list.map((r) => r.maxLeashDistance ?? 0)),
    };
  };
  aggregation[scenario] = {
    all: agg(rows),
    small: agg(byClass("small")),
    large: agg(byClass("large")),
  };
}

const scenarioRows = (name) => results.filter((r) => r.scenario === name && r.ok);
const countWhere = (rows, predicate) => rows.filter(predicate).length;
const gates = {
  formationCount: fconfig.definitions.length,
  formationSlotCount: fconfig.definitions.reduce((sum, def) => sum + def.slots.length, 0),
  engageFormedWithin20: countWhere(
    scenarioRows("engage"),
    (r) => r.formed === true && r.formedTick !== null && r.formedTick <= 20,
  ),
  wallAnchorFormed: countWhere(scenarioRows("wall_anchor"), (r) => r.formed === true),
  wallFrontFormed: countWhere(scenarioRows("wall_front_attempt"), (r) => r.formed === true),
  openMarchReachWall: countWhere(scenarioRows("open_march"), (r) => r.wallReachTick !== null),
  runsWithOverlap: countWhere(results, (r) => (r.overlapTicks ?? 0) > 0),
  runsWithIllegalMove: countWhere(results, (r) => (r.illegalMoveTicks ?? 0) > 0),
  runsWithLeashViolation: countWhere(results, (r) => (r.leashViolationTicks ?? 0) > 0),
  maxObservedLeashDistance: Math.max(0, ...results.map((r) => r.maxLeashDistance ?? 0)),
  stalledScatterRuns: countWhere(results, (r) => (r.scatterReasons ?? []).includes("stalled")),
  detachedScatterRuns: countWhere(results, (r) => (r.scatterReasons ?? []).includes("detached")),
  stuckScatterRuns: countWhere(results, (r) => (r.scatterReasons ?? []).includes("stuck")),
  maxCancellations: Math.max(0, ...results.map((r) => r.cancellationCount ?? 0)),
  maxPlacingAttempts: Math.max(0, ...results.map((r) => r.placingAttempts ?? 0)),
};

const report = {
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    configVersion: runtimeJson.configVersion,
    contentDigest: runtimeJson.contentDigest,
  },
  formations: fconfig.definitions.map((d) => ({
    id: d.id,
    name: d.name,
    sizeClass: d.sizeClass,
    slots: d.slots.length,
    maintainThreshold: d.maintainThreshold,
  })),
  scenarioNames,
  aggregation,
  gates,
  results,
};
await writeFile(
  path.join(ROOT, "evidence", "g05", "matrix-after.json"),
  JSON.stringify(report, null, 2) + "\n",
  "utf8",
);
console.log(JSON.stringify({ scenarioNames, gates, aggregation }, null, 2));
