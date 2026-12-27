import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import { createAiController } from "../src/core/ai/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TABLE_DIR = path.join(ROOT, "config", "generated", "tables");
const OUT = path.join(ROOT, "evidence", "g02", "g02-balance-30.json");
const runtimeConfig = JSON.parse(
  await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"),
);

async function readAllTables() {
  const names = (await readdir(TABLE_DIR))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(
      await readFile(path.join(TABLE_DIR, `${name}.json`), "utf8"),
    );
  }
  return tables;
}

const tables = await readAllTables();
const allGenerals = tables.generals
  .filter((row) => row.enabled !== false)
  .map((row) => row.id);
const allUnitIds = tables.units
  .filter((row) => row.enabled === true)
  .map((row) => row.id);
const characterById = new Map(tables.characters.map((row) => [row.id, row]));
const equipmentByGeneral = new Map();
for (const row of tables.equipment) {
  const entry = equipmentByGeneral.get(row.allowed_general_id) ?? {
    weapon: null,
    armor: null,
  };
  entry[row.slot] = row.id;
  equipmentByGeneral.set(row.allowed_general_id, entry);
}

function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
}

function pickGenerals(seed, count = 3) {
  const next = rng(seed);
  const pool = [...allGenerals];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const target = next() % (index + 1);
    [pool[index], pool[target]] = [pool[target], pool[index]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

function createPort(match) {
  return {
    getState: (at) => match.getState(at),
    getSideState: (side, at) => match.getSideState(side, at),
    recruit: (side, at) => match.recruit(side, at),
    deploySlot: (side, slotIndex, at) => match.deploySlot(side, slotIndex, at),
    recruitFarmer: (side, charSlot, farmSlot, at) =>
      match.recruitFarmer(side, charSlot, farmSlot, at),
    refreshSlot: (side, slotIndex, at) =>
      match.refreshSlot(side, slotIndex, at),
    confirmTech: (side, optionId, at) =>
      match.confirmTech(side, optionId, at),
    lock: (side, at) => match.lock(side, at),
  };
}

function effectiveIds(resource) {
  return resource.unitPool.length > 0 ? new Set(resource.unitPool) : new Set(allUnitIds);
}

function runMatch(seed, scenario) {
  const playerGenerals = pickGenerals(seed * 2 + 1, 3);
  const aiGenerals = pickGenerals(seed * 2 + 2, 3);
  const playerEquipment = {};
  const aiEquipment = {};
  for (const id of playerGenerals) {
    playerEquipment[id] = equipmentByGeneral.get(id) ?? { weapon: null, armor: null };
  }
  for (const id of aiGenerals) {
    aiEquipment[id] = equipmentByGeneral.get(id) ?? { weapon: null, armor: null };
  }
  const match = createMatch({
    tables,
    matchSeed: seed,
    playerSelectedGenerals: playerGenerals,
    aiSelectedGenerals: aiGenerals,
    playerEquipment,
    aiEquipment,
    playerUnitPool: scenario.playerPool,
    ...(scenario.aiPool !== undefined ? { aiUnitPool: scenario.aiPool } : {}),
  });
  const playerEffective = effectiveIds(match.getSideResourceState("player"));
  const aiEffective = effectiveIds(match.getSideResourceState("ai"));
  const aiPoolSize = match.getSideResourceState("ai").unitPool.length || allUnitIds.length;
  const port = createPort(match);
  const playerAgent = createAiController(port, { tables, side: "player" });
  const aiAgent = createAiController(port, { tables, side: "ai" });
  match.start(0);
  let time = 0;
  let actedRound = -1;
  for (let guard = 0; guard < 200000; guard += 1) {
    time += 100;
    match.update(time);
    const state = match.getState();
    if (state.phase === "prep" && state.round !== actedRound) {
      actedRound = state.round;
      playerAgent.runTurn(time);
      aiAgent.runTurn(time);
    }
    if (match.getResult() !== null) break;
  }
  const result = match.getResult();
  if (!result) throw new Error(`seed ${seed} ${scenario.id} did not settle`);
  let targetDraws = 0;
  let targetRefreshes = 0;
  let targetDeploys = 0;
  let outsidePoolDraws = 0;
  for (const order of match.getOrders()) {
    if (order.action === "recruit" || order.action === "refresh") {
      const charId = order.payload?.charId;
      const character = typeof charId === "string" ? characterById.get(charId) : null;
      if (!character || character.char_type !== "unit") continue;
      const allowed = order.side === "player" ? playerEffective : aiEffective;
      if (!allowed.has(character.unit_id)) outsidePoolDraws += 1;
      if (order.side !== "player") continue;
      if (character.unit_id !== scenario.targetUnit) continue;
      if (order.action === "recruit") targetDraws += 1;
      else targetRefreshes += 1;
    } else if (
      order.side === "player" &&
      order.action === "deploy_unit" &&
      order.payload?.refId === scenario.targetUnit
    ) {
      targetDeploys += 1;
    }
  }
  return {
    seed,
    outcome: result.outcome,
    winner: result.winner,
    round: result.round,
    playerGenerals,
    aiGenerals,
    aiPoolSize,
    targetDraws,
    targetRefreshes,
    targetDeploys,
    outsidePoolDraws,
  };
}

const sharedPool = [
  "unit_daodun",
  "unit_changqiang",
  "unit_gongbing",
  "unit_jibing",
  "unit_qibing",
  "unit_zhongdun",
];
const scenarios = [
  {
    id: "baseline_all9_ai_all9",
    label: "旧行为基线：玩家全9、AI全9",
    playerPool: [],
    aiPool: [],
    targetUnit: "unit_daodun",
  },
  {
    id: "enabled_k3",
    label: "启用池 K=3 + AI阵法tag推导池",
    playerPool: sharedPool.slice(0, 3),
    targetUnit: "unit_daodun",
  },
  {
    id: "enabled_k4",
    label: "启用池 K=4 + AI阵法tag推导池",
    playerPool: sharedPool.slice(0, 4),
    targetUnit: "unit_daodun",
  },
  {
    id: "enabled_k5",
    label: "启用池 K=5 + AI阵法tag推导池",
    playerPool: sharedPool.slice(0, 5),
    targetUnit: "unit_daodun",
  },
];

const report = {
  schemaVersion: 1,
  task: "G-02 / JYKJ-152",
  generatedAt: new Date().toISOString(),
  configVersion: runtimeConfig.configVersion,
  contentDigest: runtimeConfig.contentDigest,
  seeds: 30,
  seedRange: [1, 30],
  fixture:
    "AI-vs-AI 普通档；15 将池按种子各取 3 将；专属装备全穿戴；0★；玩家池用于启用场景，AI 池由所选武将阵法 required_tag 推导",
  targetUnit: "unit_daodun",
  scenarios: [],
  analysis: {},
};

const startedAll = Date.now();
for (const scenario of scenarios) {
  const started = Date.now();
  const runs = [];
  for (let seed = 1; seed <= 30; seed += 1) {
    runs.push(runMatch(seed, scenario));
  }
  const outcomes = { player_win: 0, ai_win: 0, draw: 0, aborted: 0 };
  for (const run of runs) outcomes[run.outcome] = (outcomes[run.outcome] ?? 0) + 1;
  const sum = (field) => runs.reduce((total, run) => total + run[field], 0);
  const avg = (field) => sum(field) / runs.length;
  const entry = {
    id: scenario.id,
    label: scenario.label,
    playerPool: scenario.playerPool,
    playerPoolSize: scenario.playerPool.length || 9,
    aiPoolMode: scenario.aiPool !== undefined ? "explicit_all9" : "derived_by_formation_tags",
    outcomes,
    playerWinRate: outcomes.player_win / 30,
    playerWinRatePct: Math.round((outcomes.player_win / 30) * 10000) / 100,
    aiWinRatePct: Math.round((outcomes.ai_win / 30) * 10000) / 100,
    drawRatePct: Math.round((outcomes.draw / 30) * 10000) / 100,
    averages: {
      aiPoolSize: avg("aiPoolSize"),
      rounds: avg("round"),
      targetDraws: avg("targetDraws"),
      targetRefreshes: avg("targetRefreshes"),
      targetDeploys: avg("targetDeploys"),
    },
    totals: {
      aiDerivedPoolUnits: runs.reduce((total, run) => total + run.aiPoolSize, 0),
      targetDraws: sum("targetDraws"),
      targetRefreshes: sum("targetRefreshes"),
      targetDeploys: sum("targetDeploys"),
      targetMatchesWithDraw: runs.filter((run) => run.targetDraws + run.targetRefreshes > 0).length,
      targetMatchesWithDeploy: runs.filter((run) => run.targetDeploys > 0).length,
      outsidePoolDraws: sum("outsidePoolDraws"),
    },
    runs,
    elapsedMs: Date.now() - started,
  };
  report.scenarios.push(entry);
  console.log(
    `${scenario.id}: playerWin=${entry.playerWinRatePct}% aiWin=${entry.aiWinRatePct}% draw=${entry.drawRatePct}% targetDeploys=${entry.totals.targetDeploys} outside=${entry.totals.outsidePoolDraws} elapsed=${entry.elapsedMs}ms`,
  );
}

const baseline = report.scenarios.find((entry) => entry.id === "baseline_all9_ai_all9");
report.analysis = {
  baselinePlayerWinRatePct: baseline.playerWinRatePct,
  deltasPp: Object.fromEntries(
    report.scenarios
      .filter((entry) => entry.id !== baseline.id)
      .map((entry) => [entry.id, Math.round((entry.playerWinRatePct - baseline.playerWinRatePct) * 100) / 100]),
  ),
  targetDeployDeltaVsBaseline: Object.fromEntries(
    report.scenarios
      .filter((entry) => entry.id !== baseline.id)
      .map((entry) => [entry.id, entry.totals.targetDeploys - baseline.totals.targetDeploys]),
  ),
  guardrails: {
    allOutsidePoolDrawsZero: report.scenarios.every((entry) => entry.totals.outsidePoolDraws === 0),
    allMatchesSettled: report.scenarios.every(
      (entry) => entry.outcomes.player_win + entry.outcomes.ai_win + entry.outcomes.draw === 30,
    ),
  },
  observation:
    "供平衡观察，不等同于真人试玩或统计显著性结论；启用场景同时改变玩家抽池与 AI 阵法 tag 池。",
};
report.totalElapsedMs = Date.now() - startedAll;
await writeFile(OUT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`wrote ${path.relative(ROOT, OUT)} in ${report.totalElapsedMs}ms`);
