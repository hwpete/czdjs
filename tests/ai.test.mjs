import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import {
  AiConfigError,
  createAiConfig,
  createAiController,
  createAiObservation,
  decideNextAiAction,
} from "../src/core/ai/index.ts";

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
const aiConfig = createAiConfig(tables);

function emptyFarmSlots() {
  return Array.from({ length: 4 }, () => ({
    farmerId: null,
    plantedRound: null,
  }));
}

function makeObservation(overrides = {}) {
  const own = {
    side: "ai",
    canAct: true,
    canLock: true,
    canUseTech: false,
    techConfirmed: false,
    selectedGenerals: ["gen_guanyu"],
    round: 1,
    gold: 24,
    foodCapacityCurrent: 24,
    foodCap: 60,
    farmYieldPerSlot: 3,
    barracksSlots: Array(12).fill(null),
    farmSlots: emptyFarmSlots(),
    units: [],
    techSelectedFamilyIds: [],
    techOffer: null,
    techProvisionalOptionId: null,
    techConfirmedOptionId: null,
    ...(overrides.own ?? {}),
  };
  const pub = {
    phase: "prep",
    round: 1,
    roundsTotal: 10,
    remainingMs: 15000,
    techRound: false,
    playerLocked: false,
    aiLocked: false,
    walls: {
      player: {
        side: "player",
        hp: 5000,
        maxHp: 5000,
        shieldQuota: 0,
        shieldRemaining: 0,
      },
      ai: {
        side: "ai",
        hp: 5000,
        maxHp: 5000,
        shieldQuota: 0,
        shieldRemaining: 0,
      },
    },
    battlefield: [],
    reveal: null,
    result: null,
    ...(overrides.public ?? {}),
  };
  return { public: pub, own };
}

function unitEntity(id, refId) {
  return {
    id,
    kind: "unit",
    refId,
    sourceCardId: `char_${refId.replace("unit_", "")}`,
    foodSlot: 1,
    status: "pending_entry",
    cell: null,
  };
}

function generalEntity(id, refId) {
  return {
    id,
    kind: "general",
    refId,
    sourceCardId: refId,
    foodSlot: 2,
    status: "awaiting_spawn",
    cell: null,
  };
}

function techOption(overrides = {}) {
  return {
    optionId: "tech_m1_t1",
    familyId: "tech_m1",
    techId: "tech_m1_t1",
    name: "tech",
    direction: "military",
    isGeneric: false,
    currentTier: 0,
    tier: 1,
    effectType: "attack_pct",
    effectValue: 100,
    appliesTo: "unit_daodun",
    defaultWeight: 100,
    isDefault: false,
    ...overrides,
  };
}

function techOffer(options, defaultOptionId = options[0]?.optionId ?? null) {
  return {
    round: 3,
    options,
    defaultOptionId,
    poolStatus: "full",
  };
}

function withModeParam(key, value) {
  return {
    ...tables,
    mode_params: tables.mode_params.map((row) =>
      row.key === key ? { ...row, value } : row,
    ),
  };
}

test("C-08 config requires first-version normal AI only and reads frozen formations", () => {
  assert.equal(aiConfig.difficultyTier, 1);
  assert.equal(aiConfig.cheatHiddenInfo, false);
  const rule = aiConfig.formationByGeneral("gen_guanyu");
  assert.equal(rule.formationId, "form_qinglong");
  assert.deepEqual(rule.requiredUnits, ["unit_daodun", "unit_daodun", "unit_gongbing"]);
  assert.deepEqual(rule.requiredTags, []);
  assert.equal(aiConfig.formationByGeneral("gen_zhangfei").formationId, "form_shemao");
  assert.equal(aiConfig.formationByGeneral("gen_zhugeliang").formationId, "form_bagua");

  assert.throws(
    () => createAiConfig(withModeParam("ai_difficulty_tiers", 3)),
    AiConfigError,
  );
  assert.throws(
    () => createAiConfig(withModeParam("ai_cheat_hidden_info", true)),
    AiConfigError,
  );
});

test("C-08 decision priority: general first, then guaranteed farm, then formation units", () => {
  const generalFirst = decideNextAiAction(
    makeObservation({
      own: {
        barracksSlots: ["char_nong", "gen_guanyu", "char_gongbing", ...Array(9).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(generalFirst.kind, "deploy_general");
  assert.equal(generalFirst.rule, "general_first");
  assert.equal(generalFirst.slotIndex, 1);

  const capacityFull = decideNextAiAction(
    makeObservation({
      own: {
        units: [
          generalEntity("ai_general_1", "gen_guanyu"),
          generalEntity("ai_general_2", "gen_zhangfei"),
          generalEntity("ai_general_3", "gen_zhugeliang"),
        ],
        barracksSlots: ["gen_guanyu", "char_nong", ...Array(10).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(capacityFull.kind, "recruit_farmer");
  assert.equal(capacityFull.rule, "farm_guarantee");
  assert.equal(capacityFull.farmSlotIndex, 0);

  const farmWhenEmpty = decideNextAiAction(
    makeObservation({
      own: {
        barracksSlots: ["char_nong", ...Array(11).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(farmWhenEmpty.kind, "recruit_farmer");
  assert.equal(farmWhenEmpty.slotIndex, 0);
  assert.equal(farmWhenEmpty.farmSlotIndex, 0);

  const farmFullFallsThrough = decideNextAiAction(
    makeObservation({
      own: {
        farmSlots: Array.from({ length: 4 }, (_, index) => ({
          farmerId: `ai_farmer_${index + 1}`,
          plantedRound: 1,
        })),
        barracksSlots: ["char_nong", "char_daodun", ...Array(10).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(farmFullFallsThrough.kind, "deploy_unit_target");
  assert.equal(farmFullFallsThrough.rule, "fill_formation");
  assert.equal(farmFullFallsThrough.slotIndex, 1);
});

test("C-08 decision priority: fill target formation units before other units", () => {
  const picksTarget = decideNextAiAction(
    makeObservation({
      own: {
        barracksSlots: ["char_qibing", "char_gongbing", ...Array(10).fill(null)],
        gold: 8,
      },
    }),
    aiConfig,
  );
  assert.equal(picksTarget.kind, "deploy_unit_target");
  assert.equal(picksTarget.rule, "fill_formation");
  assert.equal(picksTarget.slotIndex, 1);
  assert.deepEqual(picksTarget.missingUnitIds, [
    "unit_daodun",
    "unit_daodun",
    "unit_gongbing",
  ]);

  const completeFallsBack = decideNextAiAction(
    makeObservation({
      own: {
        units: [
          unitEntity("ai_unit_1", "unit_daodun"),
          unitEntity("ai_unit_2", "unit_daodun"),
          unitEntity("ai_unit_3", "unit_gongbing"),
        ],
        barracksSlots: ["char_qibing", ...Array(11).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(completeFallsBack.kind, "deploy_unit");
  assert.equal(completeFallsBack.rule, "supplement_units");
  assert.equal(completeFallsBack.slotIndex, 0);
});

test("C-08 decision priority: spend gold on formation gaps and refresh wrong cards", () => {
  const recruitForGap = decideNextAiAction(
    makeObservation({ own: { gold: 10 } }),
    aiConfig,
  );
  assert.equal(recruitForGap.kind, "recruit");
  assert.equal(recruitForGap.rule, "recruit_for_formation");

  const refreshWhenFull = decideNextAiAction(
    makeObservation({
      own: {
        gold: 10,
        barracksSlots: ["char_qibing", ...Array(11).fill("char_guan")],
      },
    }),
    aiConfig,
  );
  assert.equal(refreshWhenFull.kind, "deploy_unit");
  assert.equal(refreshWhenFull.rule, "supplement_units");
  assert.equal(refreshWhenFull.slotIndex, 0);

  const noGoldSupplement = decideNextAiAction(
    makeObservation({
      own: {
        gold: 3,
        barracksSlots: ["char_qibing", ...Array(11).fill(null)],
      },
    }),
    aiConfig,
  );
  assert.equal(noGoldSupplement.kind, "deploy_unit");
  assert.equal(noGoldSupplement.rule, "supplement_units");

  const remainingGoldRecruit = decideNextAiAction(
    makeObservation({
      own: {
        gold: 8,
        units: [
          unitEntity("ai_unit_1", "unit_daodun"),
          unitEntity("ai_unit_2", "unit_daodun"),
          unitEntity("ai_unit_3", "unit_gongbing"),
        ],
      },
    }),
    aiConfig,
  );
  assert.equal(remainingGoldRecruit.kind, "recruit");
  assert.equal(remainingGoldRecruit.rule, "recruit_remaining_gold");

  const noLegalLock = decideNextAiAction(
    makeObservation({ own: { gold: 3 } }),
    aiConfig,
  );
  assert.equal(noLegalLock.kind, "lock");
  assert.equal(noLegalLock.rule, "no_legal_op_lock");
});

test("C-08 tech priority: main unit, then owned family, then generic/default", () => {
  const mainOption = techOption({
    optionId: "tech_m2_t1",
    familyId: "tech_m2",
    techId: "tech_m2_t1",
    appliesTo: "unit_daodun",
  });
  const ownedOption = techOption({
    optionId: "tech_a1_t2",
    familyId: "tech_a1",
    techId: "tech_a1_t2",
    direction: "agriculture",
    appliesTo: null,
    currentTier: 1,
    tier: 2,
  });
  const genericOption = techOption({
    optionId: "tech_g1_t1",
    familyId: "tech_g1",
    techId: "tech_g1_t1",
    direction: "generic",
    isGeneric: true,
    appliesTo: null,
  });
  const baseOwn = {
    gold: 0,
    canUseTech: true,
    techOffer: techOffer([genericOption, ownedOption, mainOption]),
    techSelectedFamilyIds: ["tech_a1"],
    units: [
      unitEntity("ai_unit_1", "unit_daodun"),
      unitEntity("ai_unit_2", "unit_daodun"),
      unitEntity("ai_unit_3", "unit_gongbing"),
    ],
  };

  const mainDecision = decideNextAiAction(
    makeObservation({ own: baseOwn }),
    aiConfig,
  );
  assert.equal(mainDecision.kind, "tech_confirm");
  assert.equal(mainDecision.rule, "tech_main_unit");
  assert.equal(mainDecision.optionId, "tech_m2_t1");

  const ownedDecision = decideNextAiAction(
    makeObservation({
      own: {
        ...baseOwn,
        techOffer: techOffer([genericOption, ownedOption]),
      },
    }),
    aiConfig,
  );
  assert.equal(ownedDecision.rule, "tech_owned_family");
  assert.equal(ownedDecision.optionId, "tech_a1_t2");

  const genericDecision = decideNextAiAction(
    makeObservation({
      own: {
        ...baseOwn,
        techSelectedFamilyIds: [],
        techOffer: techOffer([ownedOption, genericOption]),
      },
    }),
    aiConfig,
  );
  assert.equal(genericDecision.rule, "tech_generic");
  assert.equal(genericDecision.optionId, "tech_g1_t1");

  const unrelatedOption = techOption({
    optionId: "tech_d1_t1",
    familyId: "tech_d1",
    techId: "tech_d1_t1",
    direction: "defense",
    appliesTo: null,
  });
  const defaultDecision = decideNextAiAction(
    makeObservation({
      own: {
        ...baseOwn,
        techSelectedFamilyIds: [],
        techOffer: techOffer([ownedOption, unrelatedOption], "tech_d1_t1"),
      },
    }),
    aiConfig,
  );
  assert.equal(defaultDecision.rule, "tech_default");
  assert.equal(defaultDecision.optionId, "tech_d1_t1");
});

test("C-08 observation exposes only public battlefield and own side state", () => {
  const match = createMatch({ tables, matchSeed: 20261219 });
  match.start(0);
  const observation = createAiObservation(
    match.getState(),
    match.getSideState("ai"),
  );
  assert.deepEqual(Object.keys(observation).sort(), ["own", "public"]);
  assert.equal(observation.own.side, "ai");
  for (const forbidden of [
    "player",
    "opponent",
    "enemy",
    "resource",
    "tech",
    "wall",
  ]) {
    assert.equal(forbidden in observation.own, false);
  }
  for (const forbidden of [
    "resource",
    "tech",
    "techOffer",
    "barracksSlots",
    "gold",
    "farmSlots",
  ]) {
    assert.equal(forbidden in observation.public, false);
  }
  assert.equal(Object.isFrozen(observation.own.barracksSlots), true);
  assert.equal(Object.isFrozen(observation.public.battlefield), true);
});

test("C-08 controller never reads opponent private state or acts for opponent", () => {
  const match = createMatch({ tables, matchSeed: 20261219 });
  match.start(0);
  const forbidden = new Set(["getSideResourceState", "getSideTechState"]);
  const actionMethods = new Set([
    "recruit",
    "deploySlot",
    "recruitFarmer",
    "refreshSlot",
    "confirmTech",
    "lock",
  ]);
  const calls = [];
  const guarded = {};
  for (const name of [
    "getState",
    "getSideState",
    "recruit",
    "deploySlot",
    "recruitFarmer",
    "refreshSlot",
    "confirmTech",
    "lock",
  ]) {
    guarded[name] = (...args) => {
      calls.push([name, ...args]);
      if (forbidden.has(name)) {
        throw new Error(`AI called forbidden method ${name}`);
      }
      if (name === "getSideState" && args[0] !== "ai") {
        throw new Error("AI read opponent side snapshot");
      }
      if (actionMethods.has(name) && args[0] !== "ai") {
        throw new Error(`AI acted for opponent side ${String(args[0])}`);
      }
      return match[name](...args);
    };
  }
  const controller = createAiController(guarded, { tables });
  const turn = controller.runTurn(0);
  assert.equal(turn.locked, true);
  assert.ok(calls.length > 0);
  assert.ok(calls.some(([name]) => name === "getState"));
  assert.ok(calls.some(([name, side]) => name === "getSideState" && side === "ai"));
});

test("C-08 decisions ignore opponent private resource and barracks changes", () => {
  const matchA = createMatch({ tables, matchSeed: 20261219 });
  const matchB = createMatch({ tables, matchSeed: 20261219 });
  matchA.start(0);
  matchB.start(0);
  const playerRecruit = matchB.recruit("player", 0);
  assert.equal(playerRecruit.ok, true);
  assert.notEqual(
    matchA.getSideState("player").resource.barracksSlots[0],
    matchB.getSideState("player").resource.barracksSlots[0],
  );

  const aiA = createAiController(matchA, { tables });
  const aiB = createAiController(matchB, { tables });
  aiA.runTurn(0);
  aiB.runTurn(0);
  assert.deepEqual(aiA.getReplayDecisions(), aiB.getReplayDecisions());
  assert.equal(aiA.getDecisionLog().length, aiB.getDecisionLog().length);
});

function driveMatch(seed) {
  const events = [];
  const match = createMatch({
    tables,
    matchSeed: seed,
    onEvent: (event) => events.push(event),
  });
  const ai = createAiController(match, { tables });
  match.start(0);
  let t = 0;
  let roundsPlayed = 0;
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const state = match.getState(t);
    if (state.phase === "settle" || state.phase === "abort") break;
    if (state.phase === "prep" && !state.aiLocked) {
      const turn = ai.runTurn(t);
      assert.equal(turn.locked, true);
      assert.equal(turn.timeoutLocked, false);
      const playerLock = match.lock("player", t);
      assert.equal(playerLock.ok, true);
      roundsPlayed += 1;
    } else if (state.phase === "lock_wait" && !state.aiLocked) {
      const turn = ai.runTurn(t);
      assert.equal(turn.locked, true);
      roundsPlayed += 1;
    }
    const after = match.getState(t);
    if (after.phase === "settle" || after.phase === "abort") break;
    const step = after.remainingMs > 0 ? after.remainingMs : 100;
    t += step;
    match.update(t);
  }
  assert.ok(guard < 400, `match did not settle within guard for seed ${seed}`);
  return { match, ai, events, roundsPlayed };
}

test("C-08 fixed seeds naturally finish with legal operations and replayable decisions", () => {
  const seeds = [20261219, 20261220, 20261221, 7, 99];
  const summaries = [];
  for (const seed of seeds) {
    const { match, ai, events, roundsPlayed } = driveMatch(seed);
    const result = match.getResult();
    assert.ok(result, `seed ${seed} should settle`);
    assert.notEqual(result.outcome, "aborted");
    assert.ok(result.round >= 1 && result.round <= 10);
    assert.ok(roundsPlayed >= 1 && roundsPlayed <= 10);
    assert.equal(result.resumeOnNextLaunch, false);
    assert.equal(
      events.some((event) => event.type === "settled"),
      true,
    );
    const log = ai.getDecisionLog();
    assert.ok(log.length > 0);
    for (const record of log) {
      assert.equal(record.side, "ai");
      assert.equal(record.ok, true, `illegal AI action ${record.action}:${record.failureCode}`);
      assert.ok(record.round >= 1 && record.round <= 10);
    }
    const aiOrders = match.getOrders().filter((order) => order.side === "ai");
    assert.equal(log.length, aiOrders.length);
    for (let index = 0; index < log.length; index += 1) {
      assert.equal(log[index].action, aiOrders[index].action);
      assert.equal(log[index].round, aiOrders[index].round);
    }
    const aiGold = match.getSideState("ai").resource.gold;
    assert.ok(Number.isSafeInteger(aiGold) && aiGold >= 0);
    assert.equal(
      log.some((record) => record.kind === "recruit"),
      true,
      `seed ${seed} should recruit with gold`,
    );
    assert.equal(
      log.some((record) => record.kind === "deploy_unit" || record.kind === "deploy_unit_target" || record.kind === "deploy_general"),
      true,
      `seed ${seed} should deploy units`,
    );
    summaries.push({ seed, log, result });
  }

  const primary = summaries.find((entry) => entry.seed === 20261219);
  assert.ok(primary.log.some((record) => record.kind === "tech_confirm"));
  assert.ok(primary.log.some((record) => record.rule === "no_legal_op_lock"));

  for (const seed of [20261219, 20261220]) {
    const first = driveMatch(seed);
    const second = driveMatch(seed);
    assert.deepEqual(
      first.ai.getReplayDecisions(),
      second.ai.getReplayDecisions(),
      `decisions should deterministically replay for seed ${seed}`,
    );
    assert.deepEqual(first.match.getOrders(), second.match.getOrders());
    assert.deepEqual(first.match.getResult(), second.match.getResult());
    assert.equal(
      JSON.stringify(first.ai.getReplayDecisions()),
      JSON.stringify(second.ai.getReplayDecisions()),
    );
  }
});


test("F-21 AI tech round only confirms tech then locks: no recruit, deploy, refresh or farm actions", () => {
  const offer = techOffer([techOption()]);
  const slots = ["char_nong", "gen_guanyu", "char_daodun", "char_gongbing", ...Array(8).fill(null)];
  const first = decideNextAiAction(
    makeObservation({
      public: { round: 3, techRound: true },
      own: {
        round: 3,
        canUseTech: true,
        techOffer: offer,
        gold: 100,
        barracksSlots: slots,
      },
    }),
    aiConfig,
  );
  assert.ok(first);
  assert.equal(first.kind, "tech_confirm");
  assert.equal(first.optionId, "tech_m1_t1");

  const afterTech = decideNextAiAction(
    makeObservation({
      public: { round: 3, techRound: true },
      own: {
        round: 3,
        canUseTech: true,
        techConfirmed: true,
        techConfirmedOptionId: "tech_m1_t1",
        techOffer: offer,
        gold: 100,
        barracksSlots: slots,
      },
    }),
    aiConfig,
  );
  assert.ok(afterTech);
  assert.equal(afterTech.kind, "lock");
  assert.equal(afterTech.rule, "no_legal_op_lock");

  const blocked = decideNextAiAction(
    makeObservation({
      public: { round: 3, techRound: true },
      own: {
        round: 3,
        canUseTech: false,
        canLock: false,
        techConfirmed: true,
        techConfirmedOptionId: "tech_m1_t1",
        gold: 100,
        barracksSlots: slots,
      },
    }),
    aiConfig,
  );
  assert.equal(blocked, null);
});

