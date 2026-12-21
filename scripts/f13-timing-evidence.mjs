import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(
      await readFile(path.join(dir, `${name}.json`), "utf8"),
    );
  }
  return tables;
}

const tables = await readAllTables();

function snapshotAt(match, at) {
  const snap = match.update(at);
  return {
    at,
    phase: snap.phase,
    playerLocked: snap.playerLocked,
    aiLocked: snap.aiLocked,
    playerLockedByTimeout: snap.playerLockedByTimeout,
    aiLockedByTimeout: snap.aiLockedByTimeout,
    remainingMs: snap.remainingMs,
    phaseEndsAt: snap.phaseEndsAt,
  };
}

const manual = createMatch({ tables, matchSeed: 20261221 });
manual.start(0);
manual.lock("player", 1000);
const manualSamples = [1000, 1999, 2000, 3999, 4000].map((at) =>
  snapshotAt(manual, at),
);
const manualOrders = manual.getOrders().map((order) => ({
  side: order.side,
  action: order.action,
  tick: order.tick,
  timeoutLock: order.timeoutLock,
}));

const timeout = createMatch({ tables, matchSeed: 20261221 });
timeout.start(0);
const timeoutSamples = [15000, 15999, 16000, 17999, 18000].map((at) =>
  snapshotAt(timeout, at),
);
const timeoutOrders = timeout.getOrders().map((order) => ({
  side: order.side,
  action: order.action,
  tick: order.tick,
  timeoutLock: order.timeoutLock,
}));

const background = createMatch({ tables, matchSeed: 20261221 });
background.start(0);
background.lock("player", 1000);
const backgroundSamples = [1999, 9000, 10999, 11000].map((at) =>
  snapshotAt(background, at),
);

const aiFirst = createMatch({ tables, matchSeed: 20261221 });
aiFirst.start(0);
aiFirst.lock("ai", 500);
aiFirst.lock("player", 800);
const aiFirstSample = snapshotAt(aiFirst, 800);

const report = {
  scenario: "F-13 human vs AI AI-lock timing",
  rule: "AI locks 1000ms after player lock (manual or timeout) and then enters 2s reveal",
  manualLock: { samples: manualSamples, orders: manualOrders },
  playerTimeout: { samples: timeoutSamples, orders: timeoutOrders },
  backgroundResume: { samples: backgroundSamples },
  aiFirst: { sample: aiFirstSample },
};

const outDir = path.join(ROOT, "evidence", "f13");
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, "timing.json");
await writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(outFile);
