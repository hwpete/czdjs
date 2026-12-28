import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import { createAiController } from "../src/core/ai/index.ts";
import { generateDefaultAiLineup } from "../src/core/matchmaking/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tables = {};
for (const name of await readdir(path.join(ROOT, "config", "generated", "tables"))) {
  if (!name.endsWith(".json")) continue;
  tables[name.replace(/\.json$/, "")] = JSON.parse(
    await readFile(path.join(ROOT, "config", "generated", "tables", name), "utf8"),
  );
}
const SEEDS = [
  6209, 181698, 390067, 548566, 711389, 891162, 1047545, 1219674, 1398653, 1568312,
  1742101, 1917490, 2088869, 2263348, 2441267, 2618006, 2796495, 2969384, 3144713, 3319522,
  3497831, 3672480, 3849229, 4027618, 4201587, 4380016, 4551295, 4743364, 4919823, 5116762,
];
const aiLineupFor = (index) => {
  const result = generateDefaultAiLineup({
    attempt: 1,
    seed: SEEDS[index % SEEDS.length],
    tables,
    maxSelected: 3,
    playerGeneralIds: ["gen_guanyu"],
    playerMatchesPlayed: index === 0 ? 0 : 1,
  });
  return result.ok ? result.members.map((member) => member.id) : null;
};
const TECH_ACTIONS = new Set(["tech_confirm", "lock"]);
const results = [];
let failures = 0;
for (let index = 0; index < SEEDS.length; index += 1) {
  const seed = SEEDS[index];
  const aiGenerals = aiLineupFor(index);
  const errors = [];
  const match = createMatch({
    tables,
    matchSeed: seed,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: aiGenerals,
    now: 0,
  });
  const ai = createAiController(
    {
      getState: (at) => match.getState(at),
      getSideState: (side, at) => match.getSideState(side, at),
      recruit: (side, at) => match.recruit(side, at),
      deploySlot: (side, slot, at) => match.deploySlot(side, slot, at),
      recruitFarmer: (side, a, b, at) => match.recruitFarmer(side, a, b, at),
      refreshSlot: (side, slot, at) => match.refreshSlot(side, slot, at),
      confirmTech: (side, option, at) => match.confirmTech(side, option, at),
      lock: (side, at) => (side === "ai" ? { ok: true, action: "lock" } : match.lock(side, at)),
    },
    { tables, side: "ai" },
  );
  let now = 0;
  let snap = match.start(now);
  const techRoundsSeen = [];
  let aiTechRoundActionViolation = null;
  let guard = 0;
  while (snap.phase !== "settle" && guard < 5000) {
    guard += 1;
    if (snap.phase === "prep") {
      if (snap.techRound) {
        techRoundsSeen.push(snap.round);
        const before = match.getOrders().length;
        ai.runTurn(now);
        const decisions = match.getOrders().slice(before);
        const aiActions = decisions.filter((order) => order.side === "ai");
        for (const order of aiActions) {
          if (!TECH_ACTIONS.has(order.action)) {
            aiTechRoundActionViolation = {
              round: snap.round,
              action: order.action,
            };
          }
        }
      }
      now += snap.remainingMs + 1;
      snap = match.update(now);
      continue;
    }
    if (snap.phase === "lock_wait") {
      now += 1200;
      snap = match.update(now);
      continue;
    }
    if (snap.phase === "battle") {
      now += snap.remainingMs + 1;
      snap = match.update(now);
      continue;
    }
    now += 100;
    snap = match.update(now);
  }
  const orders = match.getOrders();
  const techConfirmRounds = [
    ...new Set(
      orders
        .filter((order) => order.side === "ai" && order.action === "tech_confirm")
        .map((order) => order.round),
    ),
  ];
  const aiTechOrdersInvalid = orders.filter(
    (order) =>
      order.side === "ai" &&
      techRoundsSeen.includes(order.round) &&
      !TECH_ACTIONS.has(order.action),
  );
  const result = match.getResult();
  const wallRounds = orders.filter((order) => order.action === "lock").length;
  const entryCells = new Set();
  for (const round of [1]) {
    const record = match.getBattleRecord(round);
    if (record) {
      for (const tick of record.ticks) {
        for (const entry of [...tick.entries, ...tick.generalSpawns]) {
          const offset = {
            col: entry.cell.q + Math.floor(entry.cell.r / 2),
            row: entry.cell.r,
          };
          if (zhexiaMap.isGateCell(offset.col, offset.row)) entryCells.add(`${offset.col},${offset.row}`);
        }
      }
    }
  }
  const checks = {
    firstMatchAiOnlyGuanyu: index !== 0 || JSON.stringify(aiGenerals) === '["gen_guanyu"]',
    secondMatchAiThree: index !== 1 || (aiGenerals?.length === 3),
    settled: snap.phase === "settle" && result !== null,
    noRoundBeyond12: snap.round <= 12,
    techRoundsAre369: JSON.stringify(techRoundsSeen) === "[3,6,9]" || snap.round < 9,
    aiTechRoundNoPrepActions: aiTechRoundActionViolation === null && aiTechOrdersInvalid.length === 0,
    techConfirmOnly369:
      techConfirmRounds.every((round) => [3, 6, 9].includes(round)),
    lockOrdersMultipleOfTwo: wallRounds % 2 === 0,
  };
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([key]) => key);
  if (failed.length > 0) failures += 1;
  results.push({
    index,
    seed,
    aiGenerals,
    round: snap.round,
    outcome: snap.result?.outcome ?? null,
    reason: snap.result?.reason ?? null,
    techRoundsSeen,
    techConfirmRounds,
    aiTechRoundActionViolation,
    checks,
    failed,
  });
}
const out = {
  generatedAt: new Date().toISOString(),
  configVersion: JSON.parse(await readFile(path.join(ROOT, "config", "runtime.json"), "utf8")).configVersion,
  matches: results.length,
  failures,
  ok: failures === 0,
  results,
};
const outDir = process.env.G05_EVIDENCE_DIR
  ? path.join(ROOT, process.env.G05_EVIDENCE_DIR)
  : path.join(ROOT, "evidence", "f21");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "regression.json"), JSON.stringify(out, null, 2) + "\n", "utf8");
console.log(`F-21 regression: ${out.matches - out.failures}/${out.matches} PASS (config ${out.configVersion})`);
if (failures > 0) {
  for (const result of results.filter((entry) => entry.failed.length > 0).slice(0, 5)) {
    console.log(JSON.stringify(result));
  }
  process.exitCode = 1;
}
