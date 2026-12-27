import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MATCH_BATTLE_MS,
  MATCH_BATTLE_SECONDS,
  MATCH_MAX_TICKS,
  MATCH_PREP_MS,
  MATCH_PREP_SECONDS,
  MATCH_REVEAL_MS,
  MATCH_REVEAL_SECONDS,
  MATCH_ROUNDS_TOTAL,
  MatchConfigError,
  createMatch,
  createMatchConfig,
} from "../src/core/match/index.ts";
import { createBarracksConfig } from "../src/core/barracks/index.ts";
import { applyTechResourceEffects } from "../src/core/tech/index.ts";
import { canonicalSerialize, validateReplay } from "../src/core/replay/index.ts";
import { PRNG_VERSION } from "../src/core/rng/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"));
  }
  return tables;
}

const tables = await readAllTables();
const barracksConfig = createBarracksConfig(tables);
const FIRST_ROUND_GOLD = barracksConfig.goldStart + barracksConfig.goldPerRound;
const GOLD_PER_ROUND = barracksConfig.goldPerRound;
const characterById = new Map(tables.characters.map((row) => [row.id, row]));

function makeMatch(overrides = {}) {
  const seed = overrides.matchSeed ?? 20261219;
  const events = overrides.events ?? [];
  const match = createMatch({
    tables,
    matchSeed: seed,
    ...overrides,
    onEvent: (event) => {
      events.push(event);
      overrides.onEvent?.(event);
    },
  });
  return { match, events };
}

function fastForwardToRound3Prep(match) {
  match.start(0);
  match.update(30000);
  match.update(31000);
  match.update(44000);
  match.update(74000);
  match.update(75000);
  match.update(88000);
  const snap = match.getState();
  assert.equal(snap.phase, "prep");
  assert.equal(snap.round, 3);
  assert.ok(snap.phaseEndsAt);
  return snap.phaseEndsAt - MATCH_PREP_MS;
}

test("C-09 config pins 30s prep, 2s reveal value, 13s battle, 130 ticks and 10 rounds", () => {
  const config = createMatchConfig(tables);
  assert.equal(config.prepSeconds, MATCH_PREP_SECONDS);
  assert.equal(config.prepMs, MATCH_PREP_MS);
  assert.equal(config.revealSeconds, MATCH_REVEAL_SECONDS);
  assert.equal(config.revealMs, MATCH_REVEAL_MS);
  assert.equal(config.battleSeconds, MATCH_BATTLE_SECONDS);
  assert.equal(config.battleMs, MATCH_BATTLE_MS);
  assert.equal(config.tickMs, 100);
  assert.equal(config.maxTicks, MATCH_MAX_TICKS);
  assert.equal(config.roundsTotal, MATCH_ROUNDS_TOTAL);
  assert.equal(config.techIntervalRounds, 3);

  function tampered(key, value) {
    return {
      ...tables,
      mode_params: tables.mode_params.map((row) =>
        row.key === key ? { ...row, value } : row,
      ),
    };
  }
  assert.throws(() => createMatchConfig(tampered("prep_seconds", 20)), MatchConfigError);
  assert.throws(() => createMatchConfig(tampered("reveal_seconds", 1)), MatchConfigError);
  assert.throws(() => createMatchConfig(tampered("battle_max_seconds", 15)), MatchConfigError);
  assert.throws(() => createMatchConfig(tampered("rounds_total", 9)), MatchConfigError);
  assert.throws(() => createMatchConfig(tampered("tech_interval_rounds", 2)), MatchConfigError);
});

test("C-09 start enters round 1 prep with fixed economy and 30s deadline", () => {
  const { match, events } = makeMatch();
  assert.equal(match.getState().phase, "match_init");
  assert.equal(match.getState().started, false);
  const snap = match.start(1000);
  assert.equal(snap.phase, "prep");
  assert.equal(snap.started, true);
  assert.equal(snap.round, 1);
  assert.equal(snap.roundsTotal, 12);
  assert.equal(snap.phaseEndsAt, 31000);
  assert.equal(snap.remainingMs, 30000);
  assert.equal(snap.remainingSeconds, 30);
  assert.equal(snap.techRound, false);
  assert.equal(snap.playerLocked, false);
  assert.equal(snap.aiLocked, false);
  assert.equal(snap.walls.player.hp, 5000);
  assert.equal(snap.walls.player.maxHp, 5000);
  assert.equal(snap.walls.ai.hp, 5000);
  assert.deepEqual(
    snap.transitions.map((entry) => [entry.from, entry.to]),
    [
      ["match_init", "round_start"],
      ["round_start", "prep"],
    ],
  );
  const player = match.getSideState("player");
  const ai = match.getSideState("ai");
  assert.equal(player.resource.gold, FIRST_ROUND_GOLD);
  assert.equal(ai.resource.gold, FIRST_ROUND_GOLD);
  assert.equal(player.resource.round, 1);
  assert.equal(player.resource.phase, "prep");
  assert.equal(ai.resource.phase, "prep");
  assert.equal(player.resource.barracksSlots.length, 8);
  assert.equal(player.resource.farmSlots.length, 4);
  assert.equal(
    events.filter((event) => event.type === "round_start").length,
    1,
  );
  assert.equal(
    events.find((event) => event.type === "round_start").firstRound,
    true,
  );
});

test("C-09 countdown advances in real milliseconds and rejects actions at deadline", () => {
  const { match } = makeMatch();
  match.start(0);
  let snap = match.update(1000);
  assert.equal(snap.remainingMs, 29000);
  assert.equal(snap.remainingSeconds, 29);
  snap = match.update(29999);
  assert.equal(snap.remainingMs, 1);
  assert.equal(snap.remainingSeconds, 1);
  snap = match.update(30000);
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.playerLocked, true);
  assert.equal(snap.playerLockedByTimeout, true);
  assert.equal(snap.aiLocked, false);
  assert.equal(snap.aiLockedByTimeout, false);
  assert.equal(snap.remainingMs, 0);
  const recruitAfterDeadline = match.recruit("player", 30000);
  assert.equal(recruitAfterDeadline.ok, false);
  assert.equal(recruitAfterDeadline.code, "SIDE_LOCKED");
  snap = match.update(30999);
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.aiLocked, false);
  assert.equal(match.getOrders().length, 1);
  assert.deepEqual(
    snap.transitions.map((entry) => entry.to),
    ["round_start", "prep", "lock_wait"],
  );
  snap = match.update(31000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.aiLocked, true);
  assert.equal(snap.aiLockedByTimeout, true);
  assert.equal(snap.remainingMs, 13000);
  const orders = match.getOrders();
  assert.deepEqual(orders.map((order) => order.side), ["player", "ai"]);
  assert.ok(orders.every((order) => order.action === "lock"));
  assert.ok(orders.every((order) => order.timeoutLock === true));
  assert.deepEqual(orders.map((order) => order.tick), [300, 310]);
  assert.deepEqual(
    snap.transitions.map((entry) => entry.to),
    ["round_start", "prep", "lock_wait", "battle"],
  );
  assert.equal(snap.reveal.round, 1);
  assert.equal(snap.reveal.player.units.length, 0);
  assert.equal(snap.reveal.ai.units.length, 0);
});

test("C-09 early lock on tech round atomically commits provisional tech and applies resources", () => {
  const { match } = makeMatch();
  const prepStart = fastForwardToRound3Prep(match);
  let snap = match.getState();
  assert.equal(snap.phase, "prep");
  assert.equal(snap.round, 3);
  assert.equal(snap.techRound, true);
  const playerSide = match.getSideState("player");
  assert.ok(playerSide.techOffer);
  assert.equal(playerSide.techOffer.options.length, 3);
  assert.ok(playerSide.techOffer.defaultOptionId);
  const provisional =
    playerSide.techOffer.options.find(
      (option) => option.optionId !== playerSide.techOffer.defaultOptionId,
    ) ?? playerSide.techOffer.options[0];
  const selected = match.setProvisionalTech("player", provisional.optionId);
  assert.equal(selected.ok, true);
  assert.equal(match.getSideTechState("player").confirmedOptionId, null);
  const resourceBefore = match.getSideResourceState("player");
  const ordersBeforeLock = match.getOrders().length;

  const playerLockAt = prepStart + 1000;
  const locked = match.lock("player", playerLockAt);
  assert.equal(locked.ok, true);
  assert.equal(locked.result.timeout, false);
  assert.equal(locked.result.tech.applied, true);
  assert.equal(locked.result.tech.alreadyConfirmed, false);
  assert.equal(locked.result.tech.optionId, provisional.optionId);
  assert.equal(locked.result.tech.usedDefault, false);
  assert.equal(locked.result.tech.delta.techId, provisional.optionId);

  const techAfter = match.getSideTechState("player");
  assert.equal(techAfter.confirmedOptionId, provisional.optionId);
  assert.equal(techAfter.selected[provisional.familyId].techId, provisional.optionId);
  assert.equal(techAfter.selected[provisional.familyId].tier, provisional.tier);
  const resourceAfter = match.getSideResourceState("player");
  const expectedResource = applyTechResourceEffects(
    resourceBefore,
    locked.result.tech.delta,
    { farmSlotsMax: barracksConfig.farmSlotsMax },
  );
  assert.equal(resourceAfter.foodCapacityCurrent, expectedResource.foodCapacityCurrent);
  assert.equal(resourceAfter.foodCap, expectedResource.foodCap);
  assert.equal(resourceAfter.farmYieldPerSlot, expectedResource.farmYieldPerSlot);
  assert.equal(resourceAfter.farmSlots.length, expectedResource.farmSlots.length);
  assert.equal(resourceAfter.gold, resourceBefore.gold);

  snap = match.getState();
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.playerLocked, true);
  assert.equal(snap.aiLocked, false);
  const orders = match.getOrders().slice(ordersBeforeLock);
  assert.deepEqual(
    orders.map((order) => [order.side, order.action, order.timeoutLock, order.defaultChoice]),
    [
      ["player", "tech_confirm", false, false],
      ["player", "lock", false, false],
    ],
  );
  assert.equal(orders[1].payload.techCommittedOptionId, provisional.optionId);

  // AI waits the full 1s after player lock before locking during lock wait.
  snap = match.update(playerLockAt + 999);
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.aiLocked, false);
  snap = match.update(playerLockAt + 1000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.aiLocked, true);
  assert.equal(snap.aiLockedByTimeout, false);
  assert.equal(snap.reveal.player.tech.optionId, provisional.optionId);
  assert.equal(snap.reveal.player.tech.trigger, "lock");
  assert.equal(snap.reveal.player.tech.usedDefault, false);
  const aiOffer = match.getSideState("ai").techOffer;
  assert.equal(snap.reveal.ai.tech.optionId, aiOffer.defaultOptionId);
  assert.equal(snap.reveal.ai.tech.trigger, "lock");
  assert.equal(snap.reveal.ai.tech.usedDefault, true);
  assert.equal(snap.phaseEndsAt, playerLockAt + 1000 + 13000);
});

test("C-09 already-confirmed tech is not reapplied on lock (TC-TECH-01)", () => {
  const { match } = makeMatch();
  const prepStart = fastForwardToRound3Prep(match);
  const playerSide = match.getSideState("player");
  const option = playerSide.techOffer.options[1];
  const ordersBefore = match.getOrders().length;
  const confirmed = match.confirmTech("player", option.optionId, prepStart + 1000);
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.result.applied, true);
  assert.equal(confirmed.result.trigger, "confirm");
  const techBefore = match.getSideTechState("player");
  const resourceBefore = match.getSideResourceState("player");
  assert.equal(techBefore.confirmedOptionId, option.optionId);
  assert.equal(techBefore.selected[option.familyId].techId, option.optionId);

  const duplicate = match.confirmTech("player", option.optionId, prepStart + 1500);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.result.applied, false);
  assert.equal(duplicate.result.alreadyConfirmed, true);

  const locked = match.lock("player", prepStart + 2000);
  assert.equal(locked.ok, true);
  assert.equal(locked.result.tech.applied, false);
  assert.equal(locked.result.tech.alreadyConfirmed, true);
  const techAfter = match.getSideTechState("player");
  const resourceAfter = match.getSideResourceState("player");
  assert.deepEqual(techAfter.selected, techBefore.selected);
  assert.equal(techAfter.wallShieldQuota, techBefore.wallShieldQuota);
  assert.equal(techAfter.wallShieldRemaining, techBefore.wallShieldRemaining);
  assert.equal(resourceAfter.foodCapacityCurrent, resourceBefore.foodCapacityCurrent);
  assert.equal(resourceAfter.gold, resourceBefore.gold);
  const orders = match.getOrders().slice(ordersBefore);
  assert.deepEqual(orders.map((order) => order.action), ["tech_confirm", "lock"]);
});

test("C-09 timeout commits player provisional/default tech, AI locks 1s later with timeout semantics", () => {
  const { match } = makeMatch();
  const prepStart = fastForwardToRound3Prep(match);
  const deadline = prepStart + MATCH_PREP_MS;
  const playerOffer = match.getSideState("player").techOffer;
  const aiOffer = match.getSideState("ai").techOffer;
  const playerProvisional =
    playerOffer.options.find(
      (option) => option.optionId !== playerOffer.defaultOptionId,
    ) ?? playerOffer.options[0];
  assert.equal(match.setProvisionalTech("player", playerProvisional.optionId).ok, true);
  const ordersBefore = match.getOrders().length;

  let snap = match.update(deadline);
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.playerLockedByTimeout, true);
  assert.equal(snap.aiLocked, false);
  assert.equal(
    match.getSideTechState("player").confirmedOptionId,
    playerProvisional.optionId,
  );
  assert.equal(match.getSideTechState("ai").confirmedOptionId, null);
  assert.equal(match.update(deadline + 999).phase, "lock_wait");
  assert.equal(match.getState().aiLocked, false);
  snap = match.update(deadline + 1000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.playerLockedByTimeout, true);
  assert.equal(snap.aiLockedByTimeout, true);
  assert.equal(snap.remainingMs, 13000);
  assert.equal(
    match.getSideTechState("ai").confirmedOptionId,
    aiOffer.defaultOptionId,
  );
  assert.equal(snap.reveal.player.tech.optionId, playerProvisional.optionId);
  assert.equal(snap.reveal.player.tech.trigger, "timeout");
  assert.equal(snap.reveal.player.tech.usedDefault, false);
  assert.equal(snap.reveal.ai.tech.optionId, aiOffer.defaultOptionId);
  assert.equal(snap.reveal.ai.tech.trigger, "timeout");
  assert.equal(snap.reveal.ai.tech.usedDefault, true);

  const orders = match.getOrders().slice(ordersBefore);
  const playerTech = orders.find(
    (order) => order.side === "player" && order.action === "tech_confirm",
  );
  const aiTech = orders.find(
    (order) => order.side === "ai" && order.action === "tech_confirm",
  );
  assert.equal(playerTech.timeoutLock, true);
  assert.equal(playerTech.defaultChoice, false);
  assert.equal(playerTech.payload.trigger, "timeout");
  assert.equal(playerTech.payload.optionId, playerProvisional.optionId);
  assert.equal(aiTech.timeoutLock, true);
  assert.equal(aiTech.defaultChoice, true);
  assert.equal(aiTech.payload.optionId, aiOffer.defaultOptionId);
  const locks = orders.filter((order) => order.action === "lock");
  assert.equal(locks.length, 2);
  assert.ok(locks.every((order) => order.timeoutLock === true));
  assert.deepEqual(locks.map((order) => order.tick), [1180, 1190]);
  assert.equal(snap.transitions.some((entry) => entry.to === "lock_wait"), true);
  assert.equal(snap.transitions.at(-1).to, "battle");
  assert.equal(
    snap.transitions.some((entry) => entry.to === "reveal"),
    false,
  );
});

test("C-09 AI locking first keeps player in prep; player lock wait blocks player actions", () => {
  const first = makeMatch();
  first.match.start(0);
  const aiLock = first.match.lock("ai", 2000);
  assert.equal(aiLock.ok, true);
  let snap = first.match.getState();
  assert.equal(snap.phase, "prep");
  assert.equal(snap.aiLocked, true);
  assert.equal(snap.playerLocked, false);
  assert.equal(first.match.getSideState("ai").resource.phase, "lock_wait");
  assert.equal(first.match.getSideState("player").resource.phase, "prep");
  assert.equal(first.match.getSideState("ai").canAct, false);
  assert.equal(first.match.getSideState("player").canAct, true);
  assert.equal(first.match.recruit("player", 2500).ok, true);
  const playerLock = first.match.lock("player", 3000);
  assert.equal(playerLock.ok, true);
  snap = first.match.getState();
  assert.equal(snap.phase, "battle");
  assert.equal(snap.phaseEndsAt, 16000);
  const revealTransitions = snap.transitions
    .filter((entry) => entry.at === 3000)
    .map((entry) => [entry.from, entry.to]);
  assert.deepEqual(revealTransitions, [
    ["prep", "lock_wait"],
    ["lock_wait", "battle"],
  ]);

  const second = makeMatch();
  second.match.start(0);
  const playerLock2 = second.match.lock("player", 1000);
  assert.equal(playerLock2.ok, true);
  snap = second.match.getState();
  assert.equal(snap.phase, "lock_wait");
  assert.equal(second.match.recruit("player", 1500).ok, false);
  assert.equal(second.match.lock("player", 1500).code, "SIDE_LOCKED");
  assert.equal(second.match.recruit("ai", 1500).ok, true);
  snap = second.match.update(1999);
  assert.equal(snap.phase, "lock_wait");
  assert.equal(snap.aiLocked, false);
  snap = second.match.update(2000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.playerLocked, true);
  assert.equal(snap.aiLocked, true);
  assert.equal(snap.phaseEndsAt, 15000);
});

test("C-09 no reveal wait, battle 13s/130 ticks, then next round starts with economy", () => {
  const { match } = makeMatch();
  match.start(0);
  assert.equal(match.update(30000).phase, "lock_wait");
  const battleAtLock = match.update(31000);
  assert.equal(battleAtLock.phase, "battle");
  assert.equal(battleAtLock.remainingMs, 13000);
  assert.equal(match.update(43999).phase, "battle");
  const battle = match.update(44000);
  assert.equal(battle.phase, "prep");
  assert.equal(battle.round, 2);
  const record = match.getBattleRecord(1);
  assert.ok(record);
  assert.equal(record.round, 1);
  assert.equal(record.startedAt, 31000);
  assert.equal(record.result.ticks, 130);
  assert.equal(record.durationMs, 13000);
  assert.equal(record.endedAt, 44000);
  assert.equal(record.ticks.length, 130);
  assert.ok(record.result.digest.match(/^[0-9a-f]{64}$/));
  assert.equal(battle.remainingMs, 30000);
  assert.equal(battle.phaseEndsAt, 74000);
  assert.equal(match.getSideResourceState("player").gold, FIRST_ROUND_GOLD + GOLD_PER_ROUND);
  assert.equal(match.getSideResourceState("ai").gold, FIRST_ROUND_GOLD + GOLD_PER_ROUND);
  assert.equal(match.getSideState("player").resource.round, 2);
  assert.deepEqual(
    battle.transitions
      .filter((entry) => entry.at === 44000)
      .map((entry) => [entry.from, entry.to]),
    [
      ["battle", "round_check"],
      ["round_check", "round_start"],
      ["round_start", "prep"],
    ],
  );
});

test("C-09 full AI-local match reaches settle after 12 rounds with no rewards for draw", () => {
  const { match } = makeMatch();
  match.start(0);
  let snap = match.getState();
  for (let tick = 1; tick <= 7000; tick += 1) {
    snap = match.update(tick * 100);
    if (snap.phase === "settle") break;
  }
  assert.equal(snap.phase, "settle");
  assert.equal(snap.round, 12);
  assert.equal(snap.result.outcome, "draw");
  assert.equal(snap.result.reason, "ratio_draw");
  assert.equal(snap.result.winner, null);
  assert.equal(snap.result.rewardsEligible, false);
  assert.equal(snap.result.countsStats, true);
  assert.equal(snap.result.writesFirstWin, false);
  assert.equal(snap.result.resumeOnNextLaunch, false);
  assert.equal(snap.result.aborted, false);
  assert.equal(match.getBattleRecord().round, 12);
  const records = [];
  for (let round = 1; round <= 12; round += 1) {
    records.push(match.getBattleRecord(round));
  }
  assert.ok(records.every((record) => record && record.result.ticks === 130));
  const techOrders = match.getOrders().filter((order) => order.action === "tech_confirm");
  assert.equal(techOrders.length, 6);
  assert.ok(techOrders.every((order) => order.timeoutLock === true));
  assert.ok(techOrders.every((order) => order.defaultChoice === true));
  assert.deepEqual(
    [...new Set(techOrders.map((order) => order.round))],
    [3, 6, 9],
  );
  assert.equal(match.getBattleRecord(12).round, 12);
  const lockOrders = match.getOrders().filter((order) => order.action === "lock");
  assert.equal(lockOrders.length, 24);
  const finalTime = match.getState().clockMs;
  assert.equal(match.recruit("player", finalTime + 1000).ok, false);
  assert.equal(match.getState(finalTime + 1001).phase, "settle");
});

test("C-09 abort during prep settles as aborted with no rewards/stats and rejects further actions", () => {
  const { match } = makeMatch();
  match.start(0);
  assert.equal(match.recruit("player", 100).ok, true);
  const aborted = match.abort("quit", 2000);
  assert.equal(aborted.ok, true);
  assert.equal(aborted.result.outcome, "aborted");
  assert.equal(aborted.result.reason, "quit");
  assert.equal(aborted.result.aborted, true);
  assert.equal(aborted.result.abortReason, "quit");
  assert.equal(aborted.result.rewardsEligible, false);
  assert.equal(aborted.result.countsStats, false);
  assert.equal(aborted.result.writesFirstWin, false);
  assert.equal(aborted.result.resumeOnNextLaunch, false);
  const snap = match.getState();
  assert.equal(snap.phase, "settle");
  assert.equal(snap.result.outcome, "aborted");
  assert.deepEqual(
    snap.transitions.slice(-2).map((entry) => [entry.from, entry.to]),
    [
      ["prep", "abort"],
      ["abort", "settle"],
    ],
  );
  const again = match.abort("quit", 3000);
  assert.equal(again.ok, false);
  assert.equal(again.code, "MATCH_ENDED");
  assert.equal(match.lock("ai", 3000).code, "MATCH_ENDED");
  assert.equal(match.getOrders().length, 1);
});

test("C-09 process kill voids the match without rewards, stats, first win or resume", () => {
  const { match } = makeMatch();
  match.start(0);
  assert.equal(match.lock("player", 1000).ok, true);
  assert.equal(match.getState().phase, "lock_wait");
  const result = match.handleProcessKilled(2000);
  assert.equal(result.outcome, "aborted");
  assert.equal(result.reason, "process_killed");
  assert.equal(result.abortReason, "process_killed");
  assert.equal(result.rewardsEligible, false);
  assert.equal(result.countsStats, false);
  assert.equal(result.writesFirstWin, false);
  assert.equal(result.resumeOnNextLaunch, false);
  const snap = match.getState();
  assert.equal(snap.phase, "settle");
  assert.deepEqual(
    snap.transitions.slice(-2).map((entry) => [entry.from, entry.to]),
    [
      ["lock_wait", "abort"],
      ["abort", "settle"],
    ],
  );
  assert.equal(match.handleProcessKilled(3000), result);

  const battleKill = makeMatch();
  battleKill.match.start(0);
  battleKill.match.update(30000);
  battleKill.match.update(31000);
  assert.equal(battleKill.match.getState().phase, "battle");
  const killed = battleKill.match.handleProcessKilled(34000);
  assert.equal(killed.reason, "process_killed");
  assert.equal(killed.rewardsEligible, false);
  assert.equal(battleKill.match.getState().phase, "settle");
});

test("C-09 background time keeps running; returning foreground catches up without pausing", () => {
  const first = makeMatch();
  first.match.start(0);
  first.match.update(5000);
  first.match.onAppHide(6000);
  let snap = first.match.getState();
  assert.equal(snap.hidden, true);
  assert.equal(snap.remainingMs, 24000);
  snap = first.match.onAppShow(10000);
  assert.equal(snap.hidden, false);
  assert.equal(snap.phase, "prep");
  assert.equal(snap.remainingMs, 20000);
  assert.equal(snap.playerLocked, false);
  const showEvent = first.events.find((event) => event.type === "app_show");
  assert.equal(showEvent.elapsedMs, 4000);

  const second = makeMatch();
  second.match.start(0);
  second.match.onAppHide(5000);
  snap = second.match.onAppShow(35000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.playerLockedByTimeout, true);
  assert.equal(snap.aiLockedByTimeout, true);
  assert.equal(snap.remainingMs, 13000);
  const orders = second.match.getOrders();
  assert.equal(orders.length, 2);
  assert.ok(orders.every((order) => order.timeoutLock === true));
  assert.deepEqual(orders.map((order) => order.tick), [300, 350]);
  const transitions = snap.transitions.map((entry) => [entry.from, entry.to, entry.at]);
  assert.deepEqual(transitions, [
    ["match_init", "round_start", 0],
    ["round_start", "prep", 0],
    ["prep", "lock_wait", 30000],
    ["lock_wait", "battle", 35000],
  ]);
  assert.equal(second.match.update(48000).phase, "prep");

  // Long background time still waits the 1s AI lock and enters battle directly.
  const third = makeMatch();
  third.match.start(0);
  third.match.onAppHide(1000);
  snap = third.match.onAppShow(110000);
  assert.equal(snap.phase, "battle");
  assert.equal(snap.round, 1);
  assert.equal(snap.remainingMs, 13000);
  assert.equal(snap.playerLockedByTimeout, true);
  assert.equal(third.match.getOrders().length, 2);
  assert.equal(third.match.getState().phase, "battle");
  assert.equal(third.match.update(123000).phase, "prep");
});

test("C-09 prep actions are transactional, record replay-compatible orders and reject illegal states", () => {
  const { match } = makeMatch();
  match.start(0);
  const initialGold = match.getSideResourceState("player").gold;
  const emptyDeploy = match.deploySlot("player", 0, 100);
  assert.equal(emptyDeploy.ok, false);
  assert.equal(emptyDeploy.code, "EMPTY_SLOT");
  assert.equal(match.getSideResourceState("player").gold, initialGold);
  assert.equal(match.getOrders().length, 0);

  const firstRecruit = match.recruit("player", 100);
  assert.equal(firstRecruit.ok, true);
  assert.equal(firstRecruit.result.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(firstRecruit.result.goldAfter, FIRST_ROUND_GOLD - 4);
  assert.equal(match.getSideResourceState("player").gold, FIRST_ROUND_GOLD - 4);
  assert.equal(match.getOrders().length, 1);
  const order = match.getOrders()[0];
  assert.equal(order.side, "player");
  assert.equal(order.round, 1);
  assert.equal(order.phase, "prep");
  assert.equal(order.action, "recruit");
  assert.equal(order.timeoutLock, false);
  assert.equal(order.defaultChoice, false);
  assert.equal(order.seq, 1);
  assert.equal(order.confirmSeq, 1);
  assert.equal(order.tick, 1);
  assert.equal(order.payload.slotIndex, firstRecruit.result.entry.slotIndex);
  assert.equal(order.payload.charId, firstRecruit.result.entry.charId);
  assert.doesNotThrow(() => canonicalSerialize(order.payload));

  // Same seed on the other side uses independent draw stream.
  const aiRecruit = match.recruit("ai", 100);
  assert.equal(aiRecruit.ok, true);
  assert.equal(match.getOrders()[1].side, "ai");
  assert.equal(match.getOrders()[1].confirmSeq, 1);

  // Wrong phase / invalid side do not mutate state or add orders.
  const badSide = match.recruit("spectator", 200);
  assert.equal(badSide.ok, false);
  assert.equal(badSide.code, "INVALID_SIDE");
  const beforeOrders = match.getOrders().length;
  const beforeGold = match.getSideResourceState("player").gold;
  const badSlot = match.refreshSlot("player", 99, 200);
  assert.equal(badSlot.ok, false);
  assert.equal(badSlot.code, "INVALID_SLOT");
  assert.equal(match.getOrders().length, beforeOrders);
  assert.equal(match.getSideResourceState("player").gold, beforeGold);

  const refresh = match.refreshSlot("player", firstRecruit.result.entry.slotIndex, 300);
  assert.equal(refresh.ok, true);
  assert.equal(refresh.result.goldAfter, beforeGold - 4);
  assert.equal(match.getOrders().at(-1).action, "refresh");
  assert.equal(match.getOrders().at(-1).payload.slotIndex, firstRecruit.result.entry.slotIndex);

  // Fill barracks on a high-gold fixture match so 8 slots are reachable regardless of baseline gold.
  const richTables = {
    ...tables,
    economy_params: tables.economy_params.map((row) =>
      row.key === "gold_start" ? { ...row, value: 100 } : row,
    ),
  };
  const { match: rich } = makeMatch({ tables: richTables });
  rich.start(0);
  let guard = 0;
  while (rich.getSideResourceState("player").barracksSlots.some((slot) => slot === null)) {
    guard += 1;
    assert.ok(guard < 20);
    const result = rich.recruit("player", 300 + guard);
    assert.equal(result.ok, true);
  }
  const fullGold = rich.getSideResourceState("player").gold;
  const fullOrders = rich.getOrders().length;
  const full = rich.recruit("player", 400);
  assert.equal(full.ok, false);
  assert.equal(full.code, "BARRACKS_FULL");
  assert.equal(rich.getSideResourceState("player").gold, fullGold);
  assert.equal(rich.getOrders().length, fullOrders);

  // Find a unit card and deploy it; deploy frees its slot and records an order.
  const slots = rich.getSideResourceState("player").barracksSlots;
  const unitSlot = slots.findIndex((cardId) => {
    if (cardId === null) return false;
    return characterById.get(cardId)?.char_type === "unit";
  });
  assert.ok(unitSlot >= 0, "seed fixture should contain a unit card");
  const deploy = rich.deploySlot("player", unitSlot, 500);
  assert.equal(deploy.ok, true);
  assert.equal(deploy.action, "deploy_unit");
  assert.equal(rich.getSideResourceState("player").units.length, 1);
  assert.equal(rich.getOrders().at(-1).action, "deploy_unit");
  assert.ok(rich.getOrders().at(-1).payload.entityId.startsWith("ally_unit_"));

  // Validate recorded orders against E-07 replay contract.
  const orders = rich.getOrders();
  for (let index = 1; index < orders.length; index += 1) {
    assert.ok(orders[index].seq > orders[index - 1].seq);
  }
  const perSide = { player: 0, ai: 0 };
  for (const item of orders) {
    assert.ok(item.confirmSeq > perSide[item.side]);
    perSide[item.side] = item.confirmSeq;
  }
  const replay = {
    schemaVersion: 1,
    header: {
      matchSeed: 20261219,
      configVersion: "2.0.2",
      configDigest: "a".repeat(64),
      simVersion: "match-sim.v1",
      prngVersion: PRNG_VERSION,
    },
    openingSnapshot: {
      mode: { mode: "ai_local" },
      map: { id: "zhexia_huizhen_v0.1" },
      player: { lineup: [], equipment: [], initialGold: FIRST_ROUND_GOLD, initialFood: 24, barracks: new Array(8).fill(null) },
      ai: { lineup: [], equipment: [], initialGold: FIRST_ROUND_GOLD, initialFood: 24, barracks: new Array(8).fill(null) },
    },
    orders: orders.map((item) => ({ ...item })),
  };
  const validation = validateReplay(replay);
  assert.equal(validation.ok, true, JSON.stringify(validation));
});

test("C-09 deployed units enter battle and battle outcome syncs back to side resources", () => {
  const { match } = makeMatch();
  match.start(0);
  let unitSlot = -1;
  const maxDraws = Math.floor(FIRST_ROUND_GOLD / barracksConfig.recruitDrawCostGold);
  for (let index = 0; index < maxDraws && unitSlot < 0; index += 1) {
    const result = match.recruit("player", 100 + index);
    assert.equal(result.ok, true);
    const slotIndex = result.result.entry.slotIndex;
    const cardId = match.getSideResourceState("player").barracksSlots[slotIndex];
    if (cardId !== null && characterById.get(cardId)?.char_type === "unit") {
      unitSlot = slotIndex;
    }
  }
  assert.ok(unitSlot >= 0, "seed fixture should contain a unit card");
  const deployed = match.deploySlot("player", unitSlot, 500);
  assert.equal(deployed.ok, true);
  const entityId = deployed.result.entity.id;
  assert.equal(match.getSideResourceState("player").units[0].status, "pending_entry");

  assert.equal(match.lock("player", 1000).ok, true);
  assert.equal(match.lock("ai", 1000).ok, true);
  match.update(3000);
  assert.equal(match.getState().phase, "battle");
  const record = match.getBattleRecord(1);
  assert.ok(record);
  assert.ok(record.result.state.units.some((unit) => unit.id === entityId));
  const firstTick = record.ticks[0];
  const deployedUnit = firstTick.state.units.find((unit) => unit.id === entityId);
  assert.equal(deployedUnit.status, "on_field");
  assert.ok(deployedUnit.cell);
  const entryEvent = firstTick.entries.find((entry) => entry.unitId === entityId);
  assert.ok(entryEvent, "new unit exits through a gate on the first battle tick");
  const entryOffset = {
    col: entryEvent.cell.q + Math.floor(entryEvent.cell.r / 2),
    row: entryEvent.cell.r,
  };
  assert.equal(
    zhexiaMap.isGateCell(entryOffset.col, entryOffset.row, "ally"),
    true,
  );
  assert.deepEqual(deployedUnit.cell, entryEvent.cell);
  assert.equal(
    firstTick.entries.filter((entry) => entry.unitId === entityId).length,
    1,
  );
  match.update(16000);
  assert.equal(match.getState().round, 2);
  const units = match.getSideResourceState("player").units;
  assert.equal(units.length, 1);
  assert.equal(units[0].id, entityId);
  assert.equal(units[0].status, "on_field");
  assert.ok(units[0].cell);
  assert.equal(units[0].cell.col >= 0 && units[0].cell.col < 20, true);
  assert.equal(units[0].cell.row >= 0 && units[0].cell.row < 30, true);
});

test("C-09 public snapshot hides AI private state until reveal", () => {
  const { match } = makeMatch();
  const prepStart = fastForwardToRound3Prep(match);
  assert.equal(match.recruit("ai", prepStart + 100).ok, true);
  const publicSnap = match.getState();
  const serialized = JSON.stringify(publicSnap);
  assert.equal("player" in publicSnap && "resource" in publicSnap.player, false);
  assert.equal("ai" in publicSnap, false);
  assert.equal(publicSnap.reveal, null);
  assert.equal(serialized.includes("barracksSlots"), false);
  assert.equal(serialized.includes("techOffer"), false);
  assert.equal(serialized.includes("gold"), false);
  const playerSide = match.getSideState("player");
  assert.equal(playerSide.side, "player");
  assert.ok(playerSide.resource.barracksSlots.length === 8);
  assert.ok(playerSide.techOffer);
  assert.equal("ai" in playerSide, false);
  // AI private state is only available through explicit side accessor.
  const aiSide = match.getSideState("ai");
  assert.equal(aiSide.side, "ai");
  assert.ok(aiSide.resource.units.length === 0);
  assert.equal(aiSide.resource.barracksSlots.filter((slot) => slot !== null).length, 1);
  // After both lock, the round enters battle directly with only public results.
  assert.equal(match.lock("ai", prepStart + 200).ok, true);
  assert.equal(match.lock("player", prepStart + 300).ok, true);
  const revealSnap = match.getState();
  assert.equal(revealSnap.phase, "battle");
  assert.ok(revealSnap.reveal);
  assert.equal(revealSnap.reveal.ai.units.length, 0);
  assert.equal(revealSnap.reveal.ai.generals.length, 0);
  const revealText = JSON.stringify(revealSnap);
  assert.equal(revealText.includes("barracksSlots"), false);
  assert.equal(revealText.includes("gold"), false);
});

test("F-16 auto AI lock 1s after player lock equals explicit lock at that time with no reveal wait", () => {
  function run(autoLock) {
    const { match } = makeMatch({ matchSeed: 777 });
    match.start(0);
    assert.equal(match.lock("player", 1000).ok, true);
    if (autoLock) {
      const snap = match.update(2000);
      assert.equal(snap.phase, "battle");
    } else {
      assert.equal(match.lock("ai", 1999).ok, true);
    }
    const record = match.getBattleRecord(1);
    assert.ok(record);
    return {
      orders: match.getOrders(),
      recordStart: record.startedAt,
      ticks: record.ticks.length,
      digest: record.result.digest,
      result: record.result.result,
      snapshot: match.getState(),
    };
  }
  const auto = run(true);
  const explicit = run(false);
  assert.equal(auto.recordStart, 2000);
  assert.equal(explicit.recordStart, 1999);
  assert.deepEqual(
    auto.orders.map((order) => [
      order.side,
      order.action,
      order.tick,
      order.seq,
      order.confirmSeq,
    ]),
    [
      ["player", "lock", 10, 1, 1],
      ["ai", "lock", 20, 2, 1],
    ],
  );
  assert.equal(auto.ticks, 130);
  assert.equal(auto.ticks, explicit.ticks);
  assert.equal(auto.digest, explicit.digest);
  assert.equal(auto.result, explicit.result);
  assert.equal(auto.snapshot.phase, "battle");
  assert.equal(
    auto.snapshot.transitions.some((entry) => entry.to === "reveal"),
    false,
  );
});

test("C-09 same seed and orders produce identical orders, battle digests and results", () => {
  function run() {
    const { match } = makeMatch({ matchSeed: 777 });
    match.start(0);
    match.recruit("player", 100);
    match.recruit("ai", 100);
    match.recruit("player", 200);
    match.recruit("ai", 200);
    match.lock("player", 1000);
    match.lock("ai", 1000);
    match.update(3000);
    match.update(16000);
    return {
      orders: match.getOrders(),
      digest1: match.getBattleRecord(1).result.digest,
      round2: match.getSideState("player").resource,
      state: match.getState(),
    };
  }
  const left = run();
  const right = run();
  assert.deepEqual(left.orders, right.orders);
  assert.equal(left.digest1, right.digest1);
  assert.equal(left.round2.gold, right.round2.gold);
  assert.equal(left.state.phase, right.state.phase);
  assert.equal(left.state.round, right.state.round);
});


test("G-02 AI unit pool is the config-ordered tag union of selected generals' formations", () => {
  const playerPool = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ];
  const expected = new Map([
    ["gen_zhangfei", ["unit_changqiang", "unit_qibing", "unit_jibing", "unit_zhongqi"]],
    ["gen_sunjian", ["unit_daodun", "unit_changqiang", "unit_zhongdun", "unit_jibing", "unit_zhongqi", "unit_chongche"]],
    ["gen_guanyu", ["unit_daodun", "unit_changqiang", "unit_gongbing", "unit_zhongdun", "unit_jibing", "unit_nubing", "unit_zhongqi", "unit_chongche"]],
    ["gen_zhugeliang", tables.units.filter((row) => row.enabled === true).map((row) => row.id)],
    ["gen_caoren", ["unit_daodun", "unit_changqiang", "unit_qibing", "unit_zhongdun", "unit_jibing", "unit_zhongqi", "unit_chongche"]],
  ]);
  for (const [generalId, pool] of expected) {
    const { match } = makeMatch({
      matchSeed: 11,
      playerSelectedGenerals: ["gen_guanyu"],
      aiSelectedGenerals: [generalId],
      playerUnitPool: playerPool,
    });
    assert.deepEqual(match.getSideResourceState("player").unitPool, playerPool);
    assert.deepEqual(match.getSideResourceState("ai").unitPool, pool, generalId);
  }
  const { match: defaultAi } = makeMatch({ matchSeed: 12 });
  assert.equal(defaultAi.getSideResourceState("ai").selectedGenerals[0], "gen_guanyu");
  assert.equal(defaultAi.getSideResourceState("ai").unitPool.length, 8);
  const { match: legacyExplicitAll } = makeMatch({
    matchSeed: 13,
    aiSelectedGenerals: ["gen_zhangfei"],
    aiUnitPool: [],
  });
  assert.deepEqual(legacyExplicitAll.getSideResourceState("ai").unitPool, []);
  assert.throws(
    () => makeMatch({
      matchSeed: 14,
      playerSelectedGenerals: ["gen_guanyu"],
      playerUnitPool: ["unit_daodun", "unit_gongbing"],
    }),
    MatchConfigError,
  );
  assert.throws(
    () => makeMatch({
      matchSeed: 15,
      playerSelectedGenerals: ["gen_guanyu"],
      playerUnitPool: ["unit_daodun", "unit_gongbing", "unit_unknown"],
    }),
  );
});

test("G-02 player and AI recruit/refresh paths stay inside each side's effective unit pool", () => {
  const playerPool = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ];
  const { match } = makeMatch({
    matchSeed: 20261227,
    playerSelectedGenerals: ["gen_guanyu", "gen_zhangfei"],
    aiSelectedGenerals: ["gen_zhangfei"],
    playerUnitPool: playerPool,
  });
  match.start(0);
  let time = 100;
  const at = () => {
    time += 10;
    return time;
  };
  for (const side of ["player", "ai"]) {
    const allowed = new Set(match.getSideResourceState(side).unitPool);
    assert.equal(allowed.size, side === "player" ? 6 : 4);
    let unitCharsSeen = 0;
    const inspect = (charId) => {
      const character = characterById.get(charId);
      assert.ok(character);
      if (character.char_type !== "unit") return;
      unitCharsSeen += 1;
      assert.ok(
        allowed.has(character.unit_id),
        `${side} drew excluded unit char ${charId} -> ${character.unit_id}`,
      );
    };
    const first = match.recruit(side, at());
    assert.equal(first.ok, true);
    inspect(first.result.entry.charId);
    const refreshed = match.refreshSlot(side, 0, at());
    assert.equal(refreshed.ok, true);
    inspect(refreshed.result.entry.charId);
    for (let index = 0; index < 4; index += 1) {
      const drawn = match.recruit(side, at());
      assert.equal(drawn.ok, true);
      inspect(drawn.result.entry.charId);
    }
    assert.ok(unitCharsSeen > 0, `${side} should draw at least one unit char`);
  }
});
