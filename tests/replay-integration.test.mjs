import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  REPLAY_ARCHIVE_VERSION,
  SIM_VERSION,
  canonicalSerialize,
  createRecordedMatch,
  createReplayArchive,
  createReplayEnvironment,
  digestReplay,
  parseReplayArchive,
  runReplay,
  serializeReplayArchive,
  settleReplayMatch,
  validateReplay,
  verifyReplayArchive,
} from "../src/core/replay/index.ts";
import { PRNG_VERSION } from "../src/core/rng/index.ts";
import {
  SAVE_SLOT_KEYS,
  createSaveStore,
} from "../src/core/save/index.ts";
import {
  createMetaCatalog,
  createMetaService,
} from "../src/core/meta/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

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
const runtime = JSON.parse(
  await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"),
);
const environment = createReplayEnvironment(
  runtime.configVersion,
  runtime.contentDigest,
);
const characterById = new Map(tables.characters.map((row) => [row.id, row]));
const catalog = createMetaCatalog(tables);

function deterministicRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function recordPlayedMatch(seed = 20261220, overrides = {}) {
  const recorded = createRecordedMatch({
    tables,
    matchSeed: seed,
    configVersion: environment.configVersion,
    configDigest: environment.configDigest,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
    ...overrides,
  });
  recorded.start(0);
  let time = 0;
  let actedRound = -1;
  const guardLimit = 500000;

  const playPrep = () => {
    const state = recorded.getState();
    if (state.phase !== "prep" || state.round === actedRound) return;
    actedRound = state.round;

    if (state.techRound) {
      const playerOffer = recorded.getSideState("player").techOffer;
      if (playerOffer) {
        const pick =
          playerOffer.options.find(
            (option) => option.optionId !== playerOffer.defaultOptionId,
          ) ?? playerOffer.options[0];
        recorded.setProvisionalTech("player", pick.optionId);
      }
      if (state.round === 3) {
        const aiOffer = recorded.getSideState("ai").techOffer;
        if (aiOffer) {
          const pick =
            aiOffer.options.find(
              (option) => option.optionId !== aiOffer.defaultOptionId,
            ) ?? aiOffer.options[0];
          recorded.setProvisionalTech("ai", pick.optionId);
        }
      }
    }

    let recruits = 0;
    while (
      recorded.getSideResourceState("player").gold >= 4 &&
      recruits < 12
    ) {
      const result = recorded.recruit("player", time);
      if (!result.ok) break;
      recruits += 1;
    }
    const slots = recorded.getSideResourceState("player").barracksSlots;
    for (let index = 0; index < slots.length; index += 1) {
      const cardId = slots[index];
      if (cardId === null) continue;
      const character = characterById.get(cardId);
      if (character?.char_type !== "unit") continue;
      const deployed = recorded.deploySlot("player", index, time);
      if (!deployed.ok) break;
    }
    // Round 6 intentionally leaves the player locked out (timeout path) so the
    // replay still covers timeout provisional tech commits under F-13.
    if (state.round !== 6) {
      const locked = recorded.lock("player", time);
      assert.equal(locked.ok, true);
    }
  };

  playPrep();
  while (recorded.getResult() === null && time < guardLimit) {
    time += 100;
    recorded.update(time);
    playPrep();
  }
  assert.ok(recorded.getResult(), "recorded match should settle");
  assert.ok(time < guardLimit);
  return { recorded, replay: recorded.buildReplay(), liveTime: time };
}

const recordedFixture = recordPlayedMatch();
const replay = recordedFixture.replay;
const runOnce = runReplay(replay, { tables, environment });

test("C-11 replay structure packs seed, config version, opening snapshot and ordered rounds", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  const validated = validateReplay(replay);
  assert.equal(validated.ok, true);
  assert.equal(replay.schemaVersion, 1);
  assert.equal(replay.header.matchSeed, 20261220);
  assert.equal(replay.header.configVersion, runtime.configVersion);
  assert.equal(replay.header.configDigest, runtime.contentDigest);
  assert.equal(replay.header.simVersion, SIM_VERSION);
  assert.equal(replay.header.prngVersion, PRNG_VERSION);
  assert.deepEqual(replay.openingSnapshot.player.lineup, [
    { generalId: "gen_guanyu" },
  ]);
  assert.deepEqual(replay.openingSnapshot.ai.lineup, [
    { generalId: "gen_guanyu" },
  ]);
  assert.equal(typeof replay.openingSnapshot.map, "object");
  assert.equal(typeof replay.openingSnapshot.mode, "object");
  assert.equal(replay.openingSnapshot.player.barracks.length, 8);
  assert.equal(replay.openingSnapshot.ai.barracks.length, 8);
  assert.equal(replay.openingSnapshot.player.unit_pool, undefined);
  assert.deepEqual(replay.openingSnapshot.ai.unit_pool, [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_zhongdun",
    "unit_jibing",
    "unit_nubing",
    "unit_zhongqi",
    "unit_chongche",
  ]);
  assert.ok(replay.orders.length > 0);
  for (let index = 1; index < replay.orders.length; index += 1) {
    assert.ok(replay.orders[index].seq > replay.orders[index - 1].seq);
    assert.ok(replay.orders[index].round >= replay.orders[index - 1].round);
  }
  const techOrders = replay.orders.filter(
    (order) => order.action === "tech_confirm",
  );
  assert.ok(
    techOrders.some(
      (order) => order.payload?.trigger === "lock" && order.timeoutLock === false,
    ),
    "manual lock tech commit should be captured",
  );
  assert.ok(
    techOrders.some(
      (order) =>
        order.payload?.trigger === "timeout" &&
        order.timeoutLock === true &&
        order.defaultChoice === false,
    ),
    "timeout provisional tech commit should be captured",
  );
  assert.equal(recordedFixture.recorded.getOpeningSnapshot() !== null, true);
});

test("TC-DET-01/02 same replay reruns to identical orders, results and tick digests", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  const runTwice = runReplay(replay, { tables, environment });
  assert.equal(runTwice.ok, true, runTwice.ok ? "" : runTwice.message);
  if (!runOnce.ok || !runTwice.ok) return;

  assert.equal(runOnce.value.result.outcome, runTwice.value.result.outcome);
  assert.equal(runOnce.value.result.reason, runTwice.value.result.reason);
  assert.equal(runOnce.value.result.round, runTwice.value.result.round);
  assert.equal(runOnce.value.inputDigest, digestReplay(replay));
  assert.equal(runOnce.value.resultDigest, runTwice.value.resultDigest);
  assert.equal(runOnce.value.finalDigest, runTwice.value.finalDigest);
  assert.deepEqual(runOnce.value.orders, replay.orders);
  assert.deepEqual(runOnce.value.rounds, runTwice.value.rounds);
  assert.deepEqual(runOnce.value.tickDigests, runTwice.value.tickDigests);
  assert.ok(runOnce.value.rounds.length >= 1);
  assert.ok(runOnce.value.tickDigests.length >= 1);

  for (const round of runOnce.value.rounds) {
    const live = recordedFixture.recorded.getBattleRecord(round.round);
    assert.ok(live);
    assert.equal(live.result.digest, round.digest);
    assert.equal(live.ticks.length, round.ticks);
  }
  assert.equal(
    runOnce.value.result.outcome,
    recordedFixture.recorded.getResult().outcome,
  );
  assert.equal(
    runOnce.value.result.reason,
    recordedFixture.recorded.getResult().reason,
  );
});

test("TC-DET-03 replay digests canonicalize integer-only simulation state", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  if (!runOnce.ok) return;
  assert.doesNotThrow(() => canonicalSerialize(replay));
  assert.doesNotThrow(() => canonicalSerialize(runOnce.value.orders));
  assert.doesNotThrow(() => canonicalSerialize(runOnce.value.rounds));
  for (const entry of runOnce.value.tickDigests) {
    assert.equal(Number.isSafeInteger(entry.tick), true);
    assert.match(entry.digest, /^[0-9a-f]{64}$/);
  }
  assert.match(runOnce.value.resultDigest, /^[0-9a-f]{64}$/);
});

test("C-11 cross-end digest ignores JSON key order and rejects env mismatch", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  if (!runOnce.ok) return;

  const reordered = JSON.parse(
    JSON.stringify({
      orders: replay.orders,
      openingSnapshot: replay.openingSnapshot,
      header: replay.header,
      schemaVersion: replay.schemaVersion,
    }),
  );
  const other = runReplay(reordered, { tables, environment });
  assert.equal(other.ok, true, other.ok ? "" : other.message);
  if (!other.ok) return;
  assert.equal(other.value.inputDigest, runOnce.value.inputDigest);
  assert.equal(other.value.resultDigest, runOnce.value.resultDigest);
  assert.equal(other.value.finalDigest, runOnce.value.finalDigest);

  const badVersion = runReplay(replay, {
    tables,
    environment: { ...environment, configVersion: "9.9.9" },
  });
  assert.equal(badVersion.ok, false);
  assert.equal(badVersion.code, "config_version_mismatch");

  const badDigest = runReplay(replay, {
    tables,
    environment: { ...environment, configDigest: "f".repeat(64) },
  });
  assert.equal(badDigest.ok, false);
  assert.equal(badDigest.code, "config_digest_mismatch");

  const badSim = runReplay(replay, {
    tables,
    environment: { ...environment, simVersion: "sim.v0" },
  });
  assert.equal(badSim.ok, false);
  assert.equal(badSim.code, "sim_version_mismatch");

  const badPrng = runReplay(replay, {
    tables,
    environment: { ...environment, prngVersion: "xorshift32.v0" },
  });
  assert.equal(badPrng.ok, false);
  assert.equal(badPrng.code, "prng_version_mismatch");
});

test("C-11 replay archive round-trips, verifies and detects tampering", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  if (!runOnce.ok) return;
  const archive = createReplayArchive(runOnce.value);
  assert.equal(archive.archiveVersion, REPLAY_ARCHIVE_VERSION);
  const serialized = serializeReplayArchive(archive);
  const parsed = parseReplayArchive(JSON.parse(serialized));
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.message);
  if (!parsed.ok) return;

  const verified = verifyReplayArchive(JSON.parse(serialized), {
    tables,
    environment,
  });
  assert.equal(verified.ok, true, verified.ok ? "" : verified.message);

  const tampered = JSON.parse(serialized);
  tampered.expected.resultDigest = "0".repeat(64);
  const badDigest = verifyReplayArchive(tampered, { tables, environment });
  assert.equal(badDigest.ok, false);
  assert.equal(badDigest.code, "archive_mismatch");

  const badOrder = JSON.parse(JSON.stringify(replay));
  const first = badOrder.orders[0];
  assert.equal(first.action, "recruit");
  first.payload.slotIndex = 99;
  const mismatch = runReplay(badOrder, { tables, environment });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, "order_mismatch");

  const broken = JSON.parse(serialized);
  broken.replay.header.matchSeed = -1;
  const invalid = verifyReplayArchive(broken, { tables, environment });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid_shape");

  const tamperedRounds = JSON.parse(serialized);
  tamperedRounds.expected.rounds[0].digest = "1".repeat(64);
  const badRounds = verifyReplayArchive(tamperedRounds, {
    tables,
    environment,
  });
  assert.equal(badRounds.ok, false);
  assert.equal(badRounds.code, "archive_mismatch");
});

test("TC-SAVE-05 replay simulation is pure; settlement writes A/B save idempotently by matchId", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  if (!runOnce.ok) return;
  assert.equal(runOnce.value.result.outcome, "player_win");
  assert.equal(runOnce.value.result.rewardsEligible, true);

  const platform = createLocalPlatform();
  const store = createSaveStore(platform, {
    configVersion: environment.configVersion,
    random: deterministicRandom(42),
  });
  assert.equal(store.load().ok, true);
  const writesBeforeSimulation = platform.calls.filter(
    (call) => call.method === "storage.setItem",
  ).length;
  const simAgain = runReplay(replay, { tables, environment });
  assert.equal(simAgain.ok, true);
  assert.equal(simAgain.ok ? simAgain.value.resultDigest : "", runOnce.value.resultDigest);
  assert.equal(
    platform.calls.filter((call) => call.method === "storage.setItem").length,
    writesBeforeSimulation,
    "deterministic simulation must not write save slots",
  );

  const meta = createMetaService({ store, platform, catalog });
  const first = settleReplayMatch(runOnce.value, {
    matchId: "match_c11_replay",
    meta,
  });
  assert.equal(first.ok, true, first.ok ? "" : first.message);
  if (!first.ok) return;
  assert.equal(first.value.settlement.applied, true);
  assert.equal(first.value.settlement.duplicate, false);
  assert.equal(first.value.settlement.meta.wins, 1);
  assert.ok(first.value.settlement.fragmentsEarned >= 1);
  const saveAfterFirst = first.value.settlement.save;
  const slotWritesAfterFirst = platform.calls.filter(
    (call) =>
      call.method === "storage.setItem" &&
      call.args[0] === SAVE_SLOT_KEYS.a ||
      (call.method === "storage.setItem" && call.args[0] === SAVE_SLOT_KEYS.b),
  ).length;
  assert.ok(slotWritesAfterFirst >= 1);
  assert.equal(
    store.getState().settledMatchIds.includes("match_c11_replay"),
    true,
  );

  const second = settleReplayMatch(runOnce.value, {
    matchId: "match_c11_replay",
    meta,
  });
  assert.equal(second.ok, true, second.ok ? "" : second.message);
  if (!second.ok) return;
  assert.equal(second.value.settlement.applied, false);
  assert.equal(second.value.settlement.duplicate, true);
  assert.equal(second.value.settlement.fragmentsEarned, 0);
  assert.deepEqual(store.getState().save, saveAfterFirst);
  assert.equal(
    platform.calls.filter(
      (call) =>
        call.method === "storage.setItem" &&
        (call.args[0] === SAVE_SLOT_KEYS.a || call.args[0] === SAVE_SLOT_KEYS.b),
    ).length,
    slotWritesAfterFirst,
  );

  const reloaded = createSaveStore(platform, {
    configVersion: environment.configVersion,
    random: deterministicRandom(7),
  });
  const loaded = reloaded.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "ready");
  assert.deepEqual(loaded.value.save, saveAfterFirst);
  assert.equal(
    loaded.value.settledMatchIds.includes("match_c11_replay"),
    true,
  );
});

test("TC-SAVE-06 clear after replay settlement requires confirmation and rebuilds default save", () => {
  assert.equal(runOnce.ok, true, runOnce.ok ? "" : runOnce.message);
  if (!runOnce.ok) return;
  const platform = createLocalPlatform();
  const store = createSaveStore(platform, {
    configVersion: environment.configVersion,
    random: deterministicRandom(42),
  });
  assert.equal(store.load().ok, true);
  const meta = createMetaService({ store, platform, catalog });
  const settled = settleReplayMatch(runOnce.value, {
    matchId: "match_c11_clear",
    meta,
  });
  assert.equal(settled.ok, true, settled.ok ? "" : settled.message);
  if (!settled.ok) return;
  assert.equal(settled.value.settlement.applied, true);

  const unconfirmed = store.clear(false);
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.code, "confirmation_required");
  assert.equal(
    store.getState().settledMatchIds.includes("match_c11_clear"),
    true,
  );

  const cleared = store.clear(true);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.value.save.meta.matches_played, 0);
  assert.equal(cleared.value.save.meta.wins, 0);
  assert.deepEqual(cleared.value.save.fragments, {});
  assert.deepEqual(cleared.value.settledMatchIds, []);

  const reloaded = createSaveStore(platform, {
    configVersion: environment.configVersion,
    random: deterministicRandom(7),
  });
  const loaded = reloaded.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.save.meta.matches_played, 0);
  assert.deepEqual(loaded.value.save.fragments, {});
  assert.deepEqual(loaded.value.settledMatchIds, []);
});


test("G-02 replay captures configured/derived unit pools and legacy missing pools replay as all 9", () => {
  const playerPool = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ];
  const configured = recordPlayedMatch(20261221, {
    playerSelectedGenerals: ["gen_guanyu", "gen_zhangfei"],
    aiSelectedGenerals: ["gen_zhangfei"],
    playerUnitPool: playerPool,
  });
  assert.deepEqual(configured.replay.openingSnapshot.player.unit_pool, playerPool);
  assert.deepEqual(configured.replay.openingSnapshot.ai.unit_pool, [
    "unit_changqiang",
    "unit_qibing",
    "unit_jibing",
    "unit_zhongqi",
  ]);
  const first = runReplay(configured.replay, { tables, environment });
  const second = runReplay(configured.replay, { tables, environment });
  assert.equal(first.ok, true, first.ok ? "" : first.message);
  assert.equal(second.ok, true, second.ok ? "" : second.message);
  if (first.ok && second.ok) {
    assert.equal(first.value.inputDigest, second.value.inputDigest);
    assert.equal(first.value.resultDigest, second.value.resultDigest);
    assert.equal(first.value.finalDigest, second.value.finalDigest);
    assert.equal(first.value.orders.length, configured.replay.orders.length);
  }

  const legacy = recordPlayedMatch(20261222, {
    aiSelectedGenerals: ["gen_guanyu"],
    aiUnitPool: [],
  });
  assert.equal(legacy.replay.openingSnapshot.player.unit_pool, undefined);
  assert.equal(legacy.replay.openingSnapshot.ai.unit_pool, undefined);
  const legacyRun = runReplay(legacy.replay, { tables, environment });
  assert.equal(legacyRun.ok, true, legacyRun.ok ? "" : legacyRun.message);
});
