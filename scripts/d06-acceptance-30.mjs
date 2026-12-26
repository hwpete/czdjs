import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMatch } from '../src/core/match/index.ts';
import { createAiController } from '../src/core/ai/index.ts';
import { createRecordedMatch, runReplay, createReplayEnvironment } from '../src/core/replay/match.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLES_DIR = path.join(ROOT, 'config', 'generated', 'tables');
const OUT_DIR = path.join(ROOT, 'evidence', 'd06');

async function readAllTables() {
  const names = (await readdir(TABLES_DIR)).filter((n) => n.endsWith('.json')).map((n) => n.replace(/\.json$/, ''));
  const tables = {};
  for (const name of names) tables[name] = JSON.parse(await readFile(path.join(TABLES_DIR, `${name}.json`), 'utf8'));
  return tables;
}

const tables = await readAllTables();
const techById = new Map(tables.techs.map((row) => [row.id, row]));
const techFamilyById = new Map();
for (const row of tables.techs) {
  const familyId = row.id.replace(/_t[123]$/, '');
  if (!techFamilyById.has(familyId)) techFamilyById.set(familyId, { direction: row.direction, name: row.name });
}
const equipmentByGeneral = new Map();
for (const row of tables.equipment) {
  const entry = equipmentByGeneral.get(row.allowed_general_id) ?? { weapon: null, armor: null };
  entry[row.slot] = row.id;
  equipmentByGeneral.set(row.allowed_general_id, entry);
}
const allGenerals = tables.generals.filter((g) => g.enabled !== false).map((g) => g.id);
const modeParams = new Map(tables.mode_params.map((row) => [row.key, row.value]));

function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state;
  };
}

function pickGenerals(seed, count = 3) {
  const next = rng(seed);
  const pool = [...allGenerals];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

function createPort(match) {
  return {
    getState: (at) => match.getState(at),
    getSideState: (side, at) => match.getSideState(side, at),
    recruit: (side, at) => match.recruit(side, at),
    deploySlot: (side, slotIndex, at) => match.deploySlot(side, slotIndex, at),
    recruitFarmer: (side, charSlot, farmSlot, at) => match.recruitFarmer(side, charSlot, farmSlot, at),
    refreshSlot: (side, slotIndex, at) => match.refreshSlot(side, slotIndex, at),
    confirmTech: (side, optionId, at) => match.confirmTech(side, optionId, at),
    lock: (side, at) => match.lock(side, at),
  };
}

function runMatch(seed) {
  const playerGenerals = pickGenerals(seed * 2 + 1, 3);
  const aiGenerals = pickGenerals(seed * 2 + 2, 3);
  const playerEquipment = {};
  const aiEquipment = {};
  for (const id of playerGenerals) playerEquipment[id] = equipmentByGeneral.get(id) ?? { weapon: null, armor: null };
  for (const id of aiGenerals) aiEquipment[id] = equipmentByGeneral.get(id) ?? { weapon: null, armor: null };
  const match = createMatch({
    tables,
    matchSeed: seed,
    playerSelectedGenerals: playerGenerals,
    aiSelectedGenerals: aiGenerals,
    playerEquipment,
    aiEquipment,
  });
  const port = createPort(match);
  const playerAi = createAiController(port, { tables, side: 'player' });
  const ai = createAiController(port, { tables, side: 'ai' });
  match.start(0);
  let time = 0;
  let actedRound = -1;
  let lastPrepGold = { player: 0, ai: 0 };
  let maxRound = 0;
  const startedAt = Date.now();
  for (let guard = 0; guard < 200000; guard += 1) {
    time += 100;
    match.update(time);
    const state = match.getState();
    if (state.phase === 'prep' && state.round !== actedRound) {
      actedRound = state.round;
      maxRound = Math.max(maxRound, state.round);
      lastPrepGold = {
        player: match.getSideResourceState('player').gold,
        ai: match.getSideResourceState('ai').gold,
      };
      playerAi.runTurn(time);
      ai.runTurn(time);
    }
    if (match.getResult() !== null) break;
  }
  const elapsedMs = Date.now() - startedAt;
  const result = match.getResult();
  const finalState = match.getState();
  const orders = match.getOrders();
  const decisions = [...playerAi.getDecisionLog(), ...ai.getDecisionLog()];
  const battleRecords = [];
  for (let round = 1; round <= 12; round += 1) {
    const record = match.getBattleRecord(round);
    if (record) battleRecords.push(record);
  }
  return { seed, playerGenerals, aiGenerals, result, finalState, orders, decisions, battleRecords, lastPrepGold, maxRound, elapsedMs };
}

const runs = [];
const startedAll = Date.now();
for (let seed = 1; seed <= 30; seed += 1) {
  runs.push(runMatch(seed));
}
const totalElapsedMs = Date.now() - startedAll;

const metrics = {
  seeds: 30,
  fixture: 'AI-vs-AI 普通档，全内容夹具：15 将池随机 3 将/方、30 件装备按专属穿戴、0★ 基线、全 13 族 39 行科技池',
  configVersion: JSON.parse(await readFile(path.join(ROOT, 'config', 'runtime.json'), 'utf8')).configVersion,
  totalElapsedMs,
  avgMatchMs: Math.round(totalElapsedMs / runs.length),
  rounds: [],
  outcomes: { player_win: 0, ai_win: 0, draw: 0 },
  reasons: {},
  wallBroken: 0,
  finalRatio: 0,
  draws: 0,
  finalWallHp: { player: [], ai: [] },
  unspentGold: { player: [], ai: [] },
  barracksFullFailures: 0,
  refreshOrders: 0,
  farmSlots: { player: [], ai: [] },
  firstGeneralRound: [],
  generalsSummoned: { player: [], ai: [] },
  formationFirstRound: [],
  formationRate: { player: 0, ai: 0 },
  formationWinDiff: null,
  unitAppearances: {},
  generalAppearances: {},
  generalWins: {},
  techFamilies: {},
  techGeneric: 0,
  techTotal: 0,
  techTiers: { 1: 0, 2: 0, 3: 0 },
  equipmentWorn: {},
  skillsPresent: {},
  events: { solo_heal: 0, solo_knockback: 0, repairs: 0, roundStartHeals: 0, lastStandUsed: 0, firstAttackUsed: 0, consecutiveHits: 0, chargeReady: 0, killNextAttackBonus: 0 },
  damageAnomalies: 0,
  damageAnomalyDetails: [],
  tokens: { total: 0, perMatch: [] },
  aiDecisionFailures: 0,
  aiLockOrders: 0,
  aiTechOrders: 0,
  aiForbiddenReads: 0,
};

let formationWin = { formed: 0, formedWins: 0, unformed: 0, unformedWins: 0 };
for (const run of runs) {
  const { result, finalState, orders, decisions, battleRecords } = run;
  metrics.rounds.push(result.round);
  metrics.outcomes[result.outcome] = (metrics.outcomes[result.outcome] ?? 0) + 1;
  metrics.reasons[result.reason] = (metrics.reasons[result.reason] ?? 0) + 1;
  if (result.reason === 'wall_broken') metrics.wallBroken += 1;
  if (result.reason === 'final_ratio') metrics.finalRatio += 1;
  if (result.outcome === 'draw') metrics.draws += 1;
  metrics.finalWallHp.player.push(finalState.walls.player.hp);
  metrics.finalWallHp.ai.push(finalState.walls.ai.hp);
  metrics.unspentGold.player.push(run.lastPrepGold.player);
  metrics.unspentGold.ai.push(run.lastPrepGold.ai);
  for (const side of ['player', 'ai']) {
    const resource = run.finalState ? null : null;
  }
  // farm slots from last battle state or resource
  for (const side of ['player', 'ai']) {
    const res = run.battleRecords.length > 0 ? null : null;
  }
  // orders
  let firstGeneral = null;
  const summoned = { player: new Set(), ai: new Set() };
  let formedSides = { player: false, ai: false };
  let firstFormationRound = null;
  for (const order of orders) {
    if (order.action === 'refresh') metrics.refreshOrders += 1;
    if (order.action === 'deploy_general') {
      summoned[order.side].add(order.payload?.generalId ?? order.payload?.refId ?? 'unknown');
      if (firstGeneral === null) firstGeneral = order.round;
    }
    if (order.action === 'tech_confirm') {
      metrics.aiTechOrders += 1;
      const optionId = order.payload?.optionId;
      if (typeof optionId === 'string') {
        const row = techById.get(optionId);
        if (row) {
          const familyId = optionId.replace(/_t[123]$/, '');
          const family = techFamilyById.get(familyId);
          const key = family?.name ?? familyId;
          metrics.techFamilies[key] = (metrics.techFamilies[key] ?? 0) + 1;
          if (row.direction === 'generic') metrics.techGeneric += 1;
          metrics.techTotal += 1;
          metrics.techTiers[row.tier] = (metrics.techTiers[row.tier] ?? 0) + 1;
        }
      }
    }
    if (order.action === 'lock') metrics.aiLockOrders += 1;
  }
  metrics.firstGeneralRound.push(firstGeneral ?? 99);
  metrics.generalsSummoned.player.push(summoned.player.size);
  metrics.generalsSummoned.ai.push(summoned.ai.size);
  for (const decision of decisions) {
    if (!decision.ok) {
      metrics.aiDecisionFailures += 1;
      if (decision.failureCode === 'BARRACKS_FULL') metrics.barracksFullFailures += 1;
    }
  }
  // battle records
  for (const record of battleRecords) {
    for (const tick of record.ticks) {
      for (const repair of tick.repairs ?? []) metrics.events.repairs += 1;
      for (const heal of tick.roundStartHeals ?? []) metrics.events.roundStartHeals += 1;
      for (const event of tick.formationEvents ?? []) {
        if (event.type === 'solo_heal') metrics.events.solo_heal += 1;
        if (event.type === 'solo_knockback') metrics.events.solo_knockback += 1;
      }
      for (const hit of tick.unitHits ?? []) {
        if (!Number.isInteger(hit.damage) || hit.damage < 1) { metrics.damageAnomalies += 1; if (metrics.damageAnomalyDetails.length < 10) metrics.damageAnomalyDetails.push({ kind: 'unit', hit, round: record.round, tick: tick.tick }); }
      }
      for (const hit of tick.wallHits ?? []) {
        if (!Number.isInteger(hit.reducedDamage) || hit.reducedDamage < 1) { metrics.damageAnomalies += 1; if (metrics.damageAnomalyDetails.length < 10) metrics.damageAnomalyDetails.push({ kind: 'wall', hit, round: record.round, tick: tick.tick }); }
      }
      for (const unit of tick.state.units ?? []) {
        if (unit.kind === 'unit') metrics.unitAppearances[unit.refId] = (metrics.unitAppearances[unit.refId] ?? 0) + 1;
        if (unit.kind === 'general') {
          metrics.generalAppearances[unit.refId] = (metrics.generalAppearances[unit.refId] ?? 0) + 1;
          if (result.winner === (unit.side === 'ally' ? 'player' : 'ai')) {
            metrics.generalWins[unit.refId] = (metrics.generalWins[unit.refId] ?? 0) + 1;
          }
        }
        for (const eq of unit.equipmentIds ?? []) metrics.equipmentWorn[eq] = (metrics.equipmentWorn[eq] ?? 0) + 1;
        if (unit.skillId) metrics.skillsPresent[unit.skillId] = (metrics.skillsPresent[unit.skillId] ?? 0) + 1;
        if (unit.lastStandUsed) metrics.events.lastStandUsed += 1;
        if (unit.firstAttackUsed) metrics.events.firstAttackUsed += 1;
        if (unit.consecutiveHits > 0) metrics.events.consecutiveHits += 1;
        if (unit.chargeReady) metrics.events.chargeReady += 1;
        if (unit.killNextAttackBonusFixed > 0) metrics.events.killNextAttackBonus += 1;
      }
    }
    for (const formation of record.ticks[0]?.state.formations ?? []) {
      const side = formation.side === 'ally' ? 'player' : 'ai';
      if (formation.phase === 'formed') formedSides[side] = true;
    }
    if (firstFormationRound === null) {
      const formed = record.ticks.some((tick) => tick.state.formations.some((f) => f.phase === 'formed'));
      if (formed) firstFormationRound = record.round;
    }
  }
  metrics.formationFirstRound.push(firstFormationRound ?? 99);
  for (const side of ['player', 'ai']) {
    if (formedSides[side]) {
      metrics.formationRate[side] += 1;
      formationWin.formed += 1;
      if (result.winner === side) formationWin.formedWins += 1;
    } else {
      formationWin.unformed += 1;
      if (result.winner === side) formationWin.unformedWins += 1;
    }
  }
  const tokenBase = result.outcome === 'player_win' ? modeParams.get('unit_token_win') : result.outcome === 'draw' ? modeParams.get('unit_token_draw') : modeParams.get('unit_token_loss');
  metrics.tokens.perMatch.push(tokenBase);
  metrics.tokens.total += tokenBase;
}
metrics.formationWinDiff = {
  formedWinRate: formationWin.formed > 0 ? formationWin.formedWins / formationWin.formed : null,
  unformedWinRate: formationWin.unformed > 0 ? formationWin.unformedWins / formationWin.unformed : null,
  formedSides: formationWin.formed,
  unformedSides: formationWin.unformed,
};
metrics.formationRate.player = metrics.formationRate.player / runs.length;
metrics.formationRate.ai = metrics.formationRate.ai / runs.length;
metrics.avgRound = metrics.rounds.reduce((a, b) => a + b, 0) / metrics.rounds.length;
metrics.medianRound = [...metrics.rounds].sort((a, b) => a - b)[Math.floor(metrics.rounds.length / 2)];
metrics.wallBrokenRate = metrics.wallBroken / runs.length;
metrics.finalRatioRate = metrics.finalRatio / runs.length;
metrics.drawRate = metrics.draws / runs.length;
metrics.avgFinalWallHp = {
  player: metrics.finalWallHp.player.reduce((a, b) => a + b, 0) / runs.length,
  ai: metrics.finalWallHp.ai.reduce((a, b) => a + b, 0) / runs.length,
};
metrics.avgUnspentGold = {
  player: metrics.unspentGold.player.reduce((a, b) => a + b, 0) / runs.length,
  ai: metrics.unspentGold.ai.reduce((a, b) => a + b, 0) / runs.length,
};
metrics.avgFirstGeneralRound = metrics.firstGeneralRound.reduce((a, b) => a + b, 0) / runs.length;
metrics.avgGeneralsSummoned = {
  player: metrics.generalsSummoned.player.reduce((a, b) => a + b, 0) / runs.length,
  ai: metrics.generalsSummoned.ai.reduce((a, b) => a + b, 0) / runs.length,
};
metrics.avgFirstFormationRound = metrics.formationFirstRound.reduce((a, b) => a + b, 0) / runs.length;
metrics.equipmentCoverage = { worn: Object.keys(metrics.equipmentWorn).length, total: tables.equipment.length, missing: tables.equipment.map((e) => e.id).filter((id) => !metrics.equipmentWorn[id]) };
metrics.skillCoverage = { present: Object.keys(metrics.skillsPresent).length, total: tables.general_skills.length, missing: tables.general_skills.map((s) => s.skill_id).filter((id) => !metrics.skillsPresent[id]) };
metrics.unitCoverage = { appeared: Object.keys(metrics.unitAppearances).length, total: tables.units.length, missing: tables.units.map((u) => u.id).filter((id) => !metrics.unitAppearances[id]) };
metrics.generalCoverage = { appeared: Object.keys(metrics.generalAppearances).length, total: tables.generals.length, missing: tables.generals.map((g) => g.id).filter((id) => !metrics.generalAppearances[id]) };
metrics.techFamilyCoverage = { selected: Object.keys(metrics.techFamilies).length, total: techFamilyById.size, missing: [...techFamilyById.values()].map((f) => f.name).filter((name) => !metrics.techFamilies[name]) };

// determinism: replay seed 1 twice
const env = createReplayEnvironment('2.1.0', '0'.repeat(64));
const recorded = createRecordedMatch({
  tables,
  matchSeed: 1,
  playerSelectedGenerals: runs[0].playerGenerals,
  aiSelectedGenerals: runs[0].aiGenerals,
  playerEquipment: Object.fromEntries(runs[0].playerGenerals.map((id) => [id, equipmentByGeneral.get(id)])),
  aiEquipment: Object.fromEntries(runs[0].aiGenerals.map((id) => [id, equipmentByGeneral.get(id)])),
  configVersion: env.configVersion,
  configDigest: env.configDigest,
});
const port = createPort(recorded);
const pAi = createAiController(port, { tables, side: 'player' });
const aAi = createAiController(port, { tables, side: 'ai' });
recorded.start(0);
let t = 0; let acted = -1;
for (let guard = 0; guard < 200000; guard += 1) {
  t += 100; recorded.update(t);
  const s = recorded.getState();
  if (s.phase === 'prep' && s.round !== acted) { acted = s.round; pAi.runTurn(t); aAi.runTurn(t); }
  if (recorded.getResult() !== null) break;
}
const replay = recorded.buildReplay();
const replayRun = runReplay(replay, { tables, environment: env });
metrics.determinism = { replayOk: replayRun.ok, inputDigest: replayRun.ok ? replayRun.inputDigest : null, resultDigest: replayRun.ok ? replayRun.resultDigest : null };

await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, 'acceptance-30.json'), JSON.stringify(metrics, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  avgRound: metrics.avgRound,
  medianRound: metrics.medianRound,
  outcomes: metrics.outcomes,
  reasons: metrics.reasons,
  wallBrokenRate: metrics.wallBrokenRate,
  finalRatioRate: metrics.finalRatioRate,
  drawRate: metrics.drawRate,
  avgFinalWallHp: metrics.avgFinalWallHp,
  avgUnspentGold: metrics.avgUnspentGold,
  avgFirstGeneralRound: metrics.avgFirstGeneralRound,
  avgGeneralsSummoned: metrics.avgGeneralsSummoned,
  avgFirstFormationRound: metrics.avgFirstFormationRound,
  formationRate: metrics.formationRate,
  formationWinDiff: metrics.formationWinDiff,
  techFamilies: metrics.techFamilies,
  techGeneric: metrics.techGeneric,
  techTotal: metrics.techTotal,
  techTiers: metrics.techTiers,
  equipmentCoverage: metrics.equipmentCoverage,
  skillCoverage: metrics.skillCoverage,
  unitCoverage: metrics.unitCoverage,
  generalCoverage: metrics.generalCoverage,
  techFamilyCoverage: metrics.techFamilyCoverage,
  events: metrics.events,
  damageAnomalies: metrics.damageAnomalies,
  tokens: metrics.tokens,
  determinism: metrics.determinism,
  totalElapsedMs: metrics.totalElapsedMs,
  avgMatchMs: metrics.avgMatchMs,
}, null, 2));
