import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CombatEngine, combatDigest, createCombatConfig } from "../src/core/combat/index.ts";
import { axialToOffset, offsetToAxial } from "../src/core/hex/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TABLE_DIR = path.join(ROOT, "config", "generated", "tables");
const runtime = JSON.parse(await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"));
const fixture = JSON.parse(await readFile(path.join(ROOT, "fixtures", "stress", "load-100-120.json"), "utf8"));
const tables = {};
for (const name of (await readdir(TABLE_DIR)).filter((n) => n.endsWith(".json"))) {
  tables[name.replace(/\.json$/, "")] = JSON.parse(await readFile(path.join(TABLE_DIR, name), "utf8"));
}
const config = createCombatConfig(tables);
const switches = [
  "formation_engage_form_enabled",
  "formation_soft_follow_enabled",
  "formation_wall_relax_enabled",
  "formation_front_intercept_enabled",
  "formation_march_attack_allowed",
  "formation_large_partial_enabled",
  "formation_back_yield_enabled",
  "backline_melee_evade_enabled",
];
const legacyTables = {
  ...tables,
  mode_params: tables.mode_params.map((row) =>
    switches.includes(row.key) ? { ...row, value: false } : row,
  ),
};
const legacyConfig = createCombatConfig(legacyTables);

function sideOf(value) {
  return value === "player" || value === "ally" ? "ally" : "enemy";
}
const units = fixture.simUnits.map((entry, index) => ({
  id: `g05-${entry.id}`,
  side: sideOf(entry.side),
  kind: entry.entityKind === "general" ? "general" : "unit",
  refId: entry.entityId,
  confirmSeq: index + 1,
  cell: offsetToAxial(entry.col, entry.row),
}));
if (units.length !== 120) throw new Error(`stress fixture must provide 120 units, got ${units.length}`);

function validateState(state, tick, violations) {
  const seen = new Set();
  for (const unit of state.units) {
    if (unit.status !== "on_field") continue;
    if (unit.cell === null) {
      violations.push(`t${tick}: ${unit.id} on_field without cell`);
      continue;
    }
    const offset = axialToOffset(unit.cell);
    if (!zhexiaMap.isInGrid(offset.col, offset.row)) {
      violations.push(`t${tick}: ${unit.id} out of grid ${offset.col},${offset.row}`);
    } else if (zhexiaMap.isBlocked(offset.col, offset.row)) {
      violations.push(`t${tick}: ${unit.id} on blocked ${offset.col},${offset.row}`);
    }
    const key = `${unit.cell.q},${unit.cell.r}`;
    if (seen.has(key)) violations.push(`t${tick}: duplicate cell ${key}`);
    seen.add(key);
  }
}

function run(engineConfig) {
  const violations = [];
  const digestTrace = [];
  let attacks = 0;
  const started = process.hrtime.bigint();
  const engine = new CombatEngine(engineConfig, {
    sides: { ally: { units: units.filter((u) => u.side === "ally") }, enemy: { units: units.filter((u) => u.side === "enemy") } },
  });
  for (let index = 0; index < 130; index += 1) {
    const tick = engine.stepTick();
    validateState(tick.state, tick.tick, violations);
    attacks += tick.attacks.length;
    digestTrace.push(combatDigest(tick.state));
  }
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const memory = process.memoryUsage();
  return {
    elapsedMs,
    attacks,
    violations,
    digestTrace,
    heapUsedMb: Math.round((memory.heapUsed / 1048576) * 100) / 100,
    rssMb: Math.round((memory.rss / 1048576) * 100) / 100,
  };
}

// Warm up both configurations before measuring.
run(legacyConfig);
run(config);
const legacyTimings = [];
const currentTimings = [];
let legacyRun = null;
let currentRun = null;
for (let index = 0; index < 3; index += 1) {
  legacyRun = run(legacyConfig);
  legacyTimings.push(legacyRun.elapsedMs);
  currentRun = run(config);
  currentTimings.push(currentRun.elapsedMs);
}
const currentRepeat = run(config);
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
const medianLegacy = median(legacyTimings);
const medianCurrent = median(currentTimings);
const overheadPct = ((medianCurrent - medianLegacy) / medianLegacy) * 100;
const digestDeterministic =
  currentRun.digestTrace.length === currentRepeat.digestTrace.length &&
  currentRun.digestTrace.every((digest, index) => digest === currentRepeat.digestTrace[index]);
const report = {
  generatedAt: new Date().toISOString(),
  environment: { node: process.version, platform: process.platform, configVersion: runtime.configVersion, contentDigest: runtime.contentDigest },
  fixture: "fixtures/stress/load-100-120.json",
  units: units.length,
  ticks: 130,
  baselineDefinition: "same code with all G-04 switches set to 0 (legacy fallback)",
  legacy: {
    timingsMs: legacyTimings.map((value) => Math.round(value * 100) / 100),
    medianMs: Math.round(medianLegacy * 100) / 100,
    heapUsedMb: legacyRun.heapUsedMb,
    rssMb: legacyRun.rssMb,
    attacks: legacyRun.attacks,
    violationCount: legacyRun.violations.length,
  },
  current: {
    timingsMs: currentTimings.map((value) => Math.round(value * 100) / 100),
    medianMs: Math.round(medianCurrent * 100) / 100,
    heapUsedMb: currentRun.heapUsedMb,
    rssMb: currentRun.rssMb,
    attacks: currentRun.attacks,
    violationCount: currentRun.violations.length,
    digestDeterministic,
  },
  overheadPct: Math.round(overheadPct * 100) / 100,
  overheadWithin20Pct: overheadPct <= 20,
  violationSamples: [...legacyRun.violations, ...currentRun.violations].slice(0, 20),
  sampleTickDigests: currentRun.digestTrace.slice(0, 5),
  ok:
    legacyRun.violations.length === 0 &&
    currentRun.violations.length === 0 &&
    digestDeterministic &&
    overheadPct <= 20,
};
await writeFile(path.join(ROOT, "evidence", "g05", "stress-perf.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exitCode = 1;
