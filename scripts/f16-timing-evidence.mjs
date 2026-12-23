import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f16");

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

function snapAt(match, at) {
  const snap = match.update(at);
  return {
    at,
    phase: snap.phase,
    round: snap.round,
    playerLocked: snap.playerLocked,
    aiLocked: snap.aiLocked,
    playerLockedByTimeout: snap.playerLockedByTimeout,
    aiLockedByTimeout: snap.aiLockedByTimeout,
    remainingMs: snap.remainingMs,
    phaseEndsAt: snap.phaseEndsAt,
    hasRevealSummary: snap.reveal !== null,
    revealPhaseSeen: snap.transitions.some((entry) => entry.to === "reveal"),
  };
}

function ordersOf(match) {
  return match.getOrders().map((order) => ({
    side: order.side,
    action: order.action,
    tick: order.tick,
    seq: order.seq,
    confirmSeq: order.confirmSeq,
    timeoutLock: order.timeoutLock,
    defaultChoice: order.defaultChoice,
  }));
}

const manual = createMatch({ tables, matchSeed: 20261221 });
manual.start(0);
manual.lock("player", 1000);
const manualSamples = [1000, 1999, 2000, 14999, 15000].map((at) =>
  snapAt(manual, at),
);
const manualRecord = manual.getBattleRecord(1);

const timeout = createMatch({ tables, matchSeed: 20261221 });
timeout.start(0);
const timeoutSamples = [30000, 30999, 31000, 43999, 44000].map((at) =>
  snapAt(timeout, at),
);
const timeoutRecord = timeout.getBattleRecord(1);

const background = createMatch({ tables, matchSeed: 20261221 });
background.start(0);
background.lock("player", 1000);
const backgroundSamples = [1999, 9000, 22000].map((at) =>
  snapAt(background, at),
);

const aiFirst = createMatch({ tables, matchSeed: 20261221 });
aiFirst.start(0);
aiFirst.lock("ai", 500);
aiFirst.lock("player", 800);
const aiFirstSample = snapAt(aiFirst, 800);

function run(autoLock) {
  const match = createMatch({ tables, matchSeed: 777 });
  match.start(0);
  match.lock("player", 1000);
  if (autoLock) match.update(2000);
  else match.lock("ai", 1999);
  const record = match.getBattleRecord(1);
  return {
    orders: ordersOf(match),
    startedAt: record.startedAt,
    ticks: record.ticks.length,
    durationMs: record.durationMs,
    result: record.result.result,
    digest: record.result.digest,
  };
}
const autoRun = run(true);
const explicitRun = run(false);

const report = {
  scenario: "F-16 remove per-round reveal result and 2s wait (plan A)",
  rule: "player lock -> wait AI 1000ms (F-13) -> AI lock -> direct battle; no reveal phase/results/2s wait; orders/digest unchanged",
  config: {
    reveal_seconds_frozen: manual.getConfig().revealSeconds,
    prep_seconds: manual.getConfig().prepSeconds,
    battle_max_seconds: manual.getConfig().battleSeconds,
    battle_max_ticks: manual.getConfig().maxTicks,
    rounds_total: manual.getConfig().roundsTotal,
  },
  manualLock: {
    samples: manualSamples,
    orders: ordersOf(manual),
    battleStart: manualRecord?.startedAt ?? null,
    ticks: manualRecord?.result.ticks ?? null,
    durationMs: manualRecord?.durationMs ?? null,
  },
  playerTimeout: {
    samples: timeoutSamples,
    orders: ordersOf(timeout),
    battleStart: timeoutRecord?.startedAt ?? null,
    ticks: timeoutRecord?.result.ticks ?? null,
    durationMs: timeoutRecord?.durationMs ?? null,
  },
  background: {
    samples: backgroundSamples,
    orders: ordersOf(background),
  },
  aiFirst: {
    samples: [aiFirstSample],
    battleStart: aiFirst.getBattleRecord(1)?.startedAt ?? null,
  },
  determinism: {
    autoLockAtDue: autoRun,
    explicitLockOneMsEarlier: explicitRun,
    sameDigest: autoRun.digest === explicitRun.digest,
    sameResult: autoRun.result === explicitRun.result,
  },
};

await mkdir(OUT_DIR, { recursive: true });
await writeFile(
  path.join(OUT_DIR, "timing.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/f16", file: "timing.json" }));
