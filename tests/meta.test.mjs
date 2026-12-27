import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  META_BASE_DROP_COUNT,
  META_HISTORY_STORAGE_KEY,
  META_UNLOCK_ACK_LABEL,
  META_UNLOCK_BLOCKS_HOME,
  META_UNLOCK_SKIP_LABEL,
  META_UNLOCK_AUTO_REPLACES_LOADOUT,
  TEACHING_TOTAL_STEPS,
  acknowledgeUnlock,
  applyMatchSettlementToDraft,
  applyTeachingStep,
  buildFragmentProgress,
  buildTeachingProgress,
  buildUnlockQueue,
  createDropsStream,
  createMetaCatalog,
  createMetaService,
  previewMatchSettlement,
  readMatchHistory,
  settlementInputFromMatchResult,
  skipUnlockQueue,
} from "../src/core/meta/index.ts";
import {
  assignGeneralToSelectedSlot,
  removeGeneralFromWorking,
  selectSlot,
  setGeneralEquipment,
} from "../src/core/loadout/index.ts";
import {
  SAVE_DEFAULT_UNIT_POOL,
  cloneSaveData,
  createDefaultSave,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createMatch } from "../src/core/match/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

async function loadTables() {
  const names = [
    "units",
    "unit_progression",
    "general_progression",
    "characters",
    "generals",
    "name_recipes",
    "formations",
    "formation_slots",
    "equipment",
    "techs",
    "drops_unlocks",
    "economy_params",
    "mode_params",
    "hex_grid",
    "occupancy",
    "pathfinding",
    "barracks",
    "map",
  ];
  const entries = await Promise.all(
    names.map(async (name) => [name, await readTable(name)]),
  );
  return Object.fromEntries(entries);
}

const tables = await loadTables();
const catalog = createMetaCatalog(tables);

function deterministicRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function makeSave() {
  return createDefaultSave({ playerId: "local_test", nickname: "主公0001" });
}

function makeStore(platform = createLocalPlatform()) {
  const store = createSaveStore(platform, {
    configVersion: "2.0.2",
    random: deterministicRandom(42),
  });
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  return { platform, store };
}

function winInput(overrides = {}) {
  return {
    matchId: "match_1",
    outcome: "player_win",
    reason: "wall_broken",
    round: 10,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    occurredAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function findSeed(save, wantBonusSuccess, overrides = {}) {
  for (let seed = 1; seed <= 20000; seed += 1) {
    const preview = previewMatchSettlement(catalog, save, {
      ...winInput({ matchId: `seed_${seed}` }),
      matchSeed: seed,
      ...overrides,
    });
    if (preview.effects.bonusRoll?.success === wantBonusSuccess) {
      return seed;
    }
  }
  throw new Error(`no seed found for bonus=${wantBonusSuccess}`);
}

test("C-10 config: 0-1 drop weights, 30% bonus, first win reward and 3/5 thresholds", () => {
  assert.equal(catalog.bonusChance, 0.3);
  assert.equal(catalog.bonusCount, 1);
  assert.equal(catalog.firstWinReward, 1);
  assert.equal(META_BASE_DROP_COUNT, 1);

  const byId = Object.fromEntries(
    catalog.targets.map((target) => [target.fragmentId, target]),
  );
  assert.equal(byId.frag_guanyu.dropWeight, 0);
  assert.equal(byId.frag_guanyu.unlockThreshold, 0);
  assert.equal(byId.frag_zhangfei.dropWeight, 0);
  assert.equal(byId.frag_zhangfei.unlockThreshold, 0);
  assert.equal(byId.frag_zhugeliang.dropWeight, 0);
  assert.equal(byId.frag_zhugeliang.unlockThreshold, 0);
  assert.equal(catalog.targets.length, 45);
  assert.equal(byId.frag_eq_hubao.dropWeight, 0.03);
  assert.equal(byId.frag_eq_hubao.unlockThreshold, 2);
  assert.equal(byId.frag_eq_qinglongdao.dropWeight, 0.06);
  assert.equal(byId.frag_eq_qinglongdao.unlockThreshold, 2);
  assert.equal(byId.frag_eq_zhangba.dropWeight, 0.05);
  assert.equal(byId.frag_eq_xuantie.dropWeight, 0.05);
  assert.equal(byId.frag_eq_bagua.dropWeight, 0.04);
  assert.equal(byId.frag_eq_bagua.unlockThreshold, 3);

  for (const target of catalog.targets) {
    assert.equal(target.dropWeight >= 0 && target.dropWeight <= 1, true);
    assert.equal(target.rawDropWeight >= 0 && target.rawDropWeight <= 1000, true);
    assert.equal(target.name.length > 0, true);
  }
  assert.equal(catalog.getTarget("frag_guanyu").name, "关羽");
  assert.equal(catalog.getTarget("frag_eq_xuantie").name, "玄铁甲");
});

test("TC-DROP-01 / §7 first win: base 1 + bonus 30% + first-win 1, order and progress", () => {
  const baseSave = makeSave();
  const missSeed = findSeed(baseSave, false);
  const miss = previewMatchSettlement(catalog, baseSave, {
    ...winInput({ matchId: "first_miss" }),
    matchSeed: missSeed,
  });
  assert.equal(miss.effects.rewardsEligible, true);
  assert.equal(miss.effects.bonusRoll.success, false);
  assert.equal(miss.effects.fragmentsEarned, 2);
  assert.deepEqual(
    miss.effects.rewards.map((award) => award.order),
    ["base", "first_win"],
  );
  assert.equal(miss.effects.firstWin.applicable, true);
  assert.equal(miss.effects.firstWin.granted, true);
  assert.equal(miss.effects.firstWin.rewardCount, 1);
  assert.equal(miss.save.flags.first_win_rewarded, true);
  assert.deepEqual(miss.effects.meta, { matches_played: 1, wins: 1 });
  assert.equal(miss.effects.historyEntry.outcome, "win");
  assert.equal(miss.effects.historyEntry.firstWinGranted, true);
  const totalAfterMiss = Object.values(miss.save.fragments).reduce(
    (sum, count) => sum + count,
    0,
  );
  assert.equal(totalAfterMiss, 2);

  const hitSeed = findSeed(baseSave, true);
  const hit = previewMatchSettlement(catalog, baseSave, {
    ...winInput({ matchId: "first_hit" }),
    matchSeed: hitSeed,
  });
  assert.equal(hit.effects.bonusRoll.success, true);
  assert.equal(hit.effects.fragmentsEarned, 3);
  assert.deepEqual(
    hit.effects.rewards.map((award) => award.order),
    ["base", "bonus", "first_win"],
  );
  assert.equal(
    Object.values(hit.save.fragments).reduce((sum, count) => sum + count, 0),
    3,
  );

  const missSecondSeed = findSeed(miss.save, false);
  const second = previewMatchSettlement(catalog, miss.save, {
    ...winInput({ matchId: "second_miss" }),
    matchSeed: missSecondSeed,
  });
  assert.equal(second.effects.firstWin.applicable, false);
  assert.equal(second.effects.firstWin.granted, false);
  assert.equal(second.effects.fragmentsEarned, 1);
  assert.deepEqual(second.effects.meta, { matches_played: 2, wins: 2 });
  assert.equal(second.save.flags.first_win_rewarded, true);
});

test("TC-DROP-01 / §7 loss, draw, quit and teaching never drop or consume first win", () => {
  const baseSave = makeSave();

  const loss = previewMatchSettlement(catalog, baseSave, {
    matchId: "loss_1",
    outcome: "ai_win",
    reason: "wall_broken",
    round: 8,
    occurredAt: "2026-12-20T10:01:00.000Z",
  });
  assert.equal(loss.effects.fragmentsEarned, 0);
  assert.deepEqual(loss.save.fragments, {});
  assert.deepEqual(loss.effects.meta, { matches_played: 1, wins: 0 });
  assert.equal(loss.save.flags.first_win_rewarded, false);
  assert.equal(loss.effects.historyEntry.outcome, "loss");
  assert.equal(loss.effects.historyEntry.firstWinGranted, false);

  const draw = previewMatchSettlement(catalog, baseSave, {
    matchId: "draw_1",
    outcome: "draw",
    reason: "ratio_draw",
    round: 10,
  });
  assert.equal(draw.effects.fragmentsEarned, 0);
  assert.deepEqual(draw.save.fragments, {});
  assert.deepEqual(draw.effects.meta, { matches_played: 1, wins: 0 });
  assert.equal(draw.effects.historyEntry.outcome, "draw");
  assert.equal(draw.save.flags.first_win_rewarded, false);

  for (const outcome of ["aborted"]) {
    const aborted = previewMatchSettlement(catalog, baseSave, {
      matchId: "quit_1",
      outcome,
      reason: "quit",
      round: 3,
    });
    assert.equal(aborted.effects.applied, false);
    assert.equal(aborted.effects.skippedReason, "aborted");
    assert.equal(aborted.effects.fragmentsEarned, 0);
    assert.equal(aborted.effects.historyEntry, null);
    assert.deepEqual(aborted.save, baseSave);
  }

  const teaching = previewMatchSettlement(catalog, baseSave, {
    ...winInput({ matchId: "teaching_1" }),
    kind: "teaching",
  });
  assert.equal(teaching.effects.applied, false);
  assert.equal(teaching.effects.skippedReason, "teaching");
  assert.equal(teaching.effects.fragmentsEarned, 0);
  assert.equal(teaching.effects.historyEntry, null);
  assert.deepEqual(teaching.save, baseSave);

  const explicitQuit = previewMatchSettlement(catalog, baseSave, {
    ...winInput({ matchId: "quit_2" }),
    aborted: true,
    abortReason: "quit",
  });
  assert.equal(explicitQuit.effects.skippedReason, "aborted");
  assert.deepEqual(explicitQuit.save, baseSave);
});

test("TC-DROP-01 / §7 weights exclude unlocked targets and recompute pool after each fragment", () => {
  const save = makeSave();
  save.unlocked.generals = catalog.targets
    .filter((target) => target.targetType === "general")
    .map((target) => target.targetId);
  const allWeapons = catalog.targets
    .filter((target) => target.targetType === "weapon")
    .map((target) => target.targetId);
  const allArmors = catalog.targets
    .filter((target) => target.targetType === "armor")
    .map((target) => target.targetId);
  save.unlocked.weapons = allWeapons.filter((id) => id !== "eq_qinglongdao");
  save.unlocked.armors = allArmors.filter((id) => id !== "eq_baguapao");
  save.fragments = { frag_eq_qinglongdao: 1, frag_eq_bagua: 2 };
  const seed = findSeed(save, true);
  const result = previewMatchSettlement(catalog, save, {
    ...winInput({ matchId: "multi_unlock" }),
    matchSeed: seed,
  });
  assert.equal(result.effects.bonusRoll.success, true);
  assert.equal(result.effects.rewards[0].order, "base");
  assert.equal(result.effects.rewards[0].skipped, false);
  assert.equal(result.effects.rewards[0].unlocked, true);
  assert.equal(result.effects.rewards[1].order, "bonus");
  assert.equal(result.effects.rewards[1].skipped, false);
  assert.equal(result.effects.rewards[1].unlocked, true);
  assert.notEqual(
    result.effects.rewards[0].fragmentId,
    result.effects.rewards[1].fragmentId,
  );
  assert.equal(result.effects.rewards[2].order, "first_win");
  assert.equal(result.effects.rewards[2].skipped, true);
  assert.equal(result.effects.rewards[2].skipReason, "pool_empty");
  assert.equal(result.effects.poolExhausted, true);
  assert.equal(result.effects.firstWin.applicable, true);
  assert.equal(result.effects.firstWin.granted, false);
  assert.equal(result.effects.firstWin.skippedPoolEmpty, true);
  assert.equal(result.save.flags.first_win_rewarded, true);
  assert.equal(result.save.unlocked.weapons.includes("eq_qinglongdao"), true);
  assert.equal(result.save.unlocked.armors.includes("eq_baguapao"), true);
  assert.deepEqual(result.save.loadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(result.save.loadout.equipment_by_general, {
    gen_guanyu: { weapon: null, armor: null },
  });
  assert.equal(result.effects.unlockQueue.length, 2);
  assert.deepEqual(
    result.effects.unlockQueue.map((item) => item.targetId).sort(),
    ["eq_baguapao", "eq_qinglongdao"],
  );
  assert.equal(result.effects.historyEntry.fragments.length, 2);
  assert.equal(result.effects.historyEntry.unlockedTargetIds.length, 2);
  const progress = buildFragmentProgress(catalog, result.save);
  const qinglong = progress.find((item) => item.targetId === "eq_qinglongdao");
  const bagua = progress.find((item) => item.targetId === "eq_baguapao");
  assert.equal(qinglong.state, "owned");
  assert.equal(bagua.state, "owned");
});


test("TC-META-03 unlock queue: threshold order, acknowledge one by one or skip all, non-blocking", () => {
  const notices = [
    {
      fragmentId: "frag_zhugeliang",
      targetType: "general",
      targetId: "gen_zhugeliang",
      name: "诸葛亮",
      threshold: 5,
      fragmentsAtUnlock: 5,
      message: "诸葛亮已解锁，可前往阵容调整",
    },
    {
      fragmentId: "frag_eq_bagua",
      targetType: "armor",
      targetId: "eq_baguapao",
      name: "八卦袍",
      threshold: 3,
      fragmentsAtUnlock: 3,
      message: "八卦袍已解锁，可前往阵容调整",
    },
    {
      fragmentId: "frag_zhangfei",
      targetType: "general",
      targetId: "gen_zhangfei",
      name: "张飞",
      threshold: 3,
      fragmentsAtUnlock: 3,
      message: "张飞已解锁，可前往阵容调整",
    },
  ];
  const queue = buildUnlockQueue(catalog, notices);
  assert.deepEqual(
    queue.map((item) => item.targetId),
    ["gen_zhangfei", "eq_baguapao", "gen_zhugeliang"],
  );
  const afterOne = acknowledgeUnlock(queue);
  assert.equal(afterOne.length, 2);
  assert.equal(afterOne[0].targetId, "eq_baguapao");
  const afterNamed = acknowledgeUnlock(queue, "gen_zhangfei");
  assert.deepEqual(
    afterNamed.map((item) => item.targetId),
    ["eq_baguapao", "gen_zhugeliang"],
  );
  assert.equal(skipUnlockQueue(queue).length, 0);
  assert.equal(META_UNLOCK_ACK_LABEL, "知道了");
  assert.equal(META_UNLOCK_SKIP_LABEL, "一键跳过");
  assert.equal(META_UNLOCK_AUTO_REPLACES_LOADOUT, false);
  assert.equal(META_UNLOCK_BLOCKS_HOME, false);
});

test("§7 pool empty: first win is silently skipped and flag is consumed, no invalid fragment", () => {
  const save = makeSave();
  save.unlocked.generals = catalog.targets.filter((target) => target.targetType === "general").map((target) => target.targetId);
  save.unlocked.weapons = catalog.targets.filter((target) => target.targetType === "weapon").map((target) => target.targetId);
  save.unlocked.armors = catalog.targets.filter((target) => target.targetType === "armor").map((target) => target.targetId);
  const result = previewMatchSettlement(catalog, save, {
    ...winInput({ matchId: "all_unlocked" }),
  });
  assert.equal(result.effects.fragmentsEarned, 0);
  assert.equal(result.effects.poolExhausted, true);
  assert.equal(result.effects.firstWin.skippedPoolEmpty, true);
  assert.equal(result.effects.firstWin.granted, false);
  assert.equal(result.save.flags.first_win_rewarded, true);
  assert.deepEqual(result.save.fragments, {});
  assert.equal(result.effects.historyEntry.poolExhausted, true);
  assert.equal(result.effects.historyEntry.summary.includes("池空跳过碎片"), true);
  assert.equal(result.effects.rewards.every((award) => award.skipped), true);
  assert.equal(
    result.effects.rewards.every((award) => award.fragmentId === null),
    true,
  );
});

test("TC-SAVE-05 settlement is idempotent by matchId and reload keeps progress", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const seed = findSeed(store.getState().save, false);
  const first = service.settleMatch({
    ...winInput({ matchId: "match_idem", wallRatios: { player: 4200, enemy: 0 } }),
    matchSeed: seed,
  });
  assert.equal(first.ok, true);
  assert.equal(first.value.applied, true);
  assert.equal(first.value.duplicate, false);
  assert.equal(first.value.historySaved, true);
  assert.equal(first.value.fragmentsEarned, 2);
  assert.equal(first.value.save.meta.matches_played, 1);
  assert.equal(first.value.save.meta.wins, 1);
  assert.equal(first.value.save.flags.first_win_rewarded, true);
  assert.equal(store.getState().settledMatchIds.includes("match_idem"), true);
  const generationAfterFirst = store.getState().generation;
  const saveAfterFirst = cloneSaveData(store.getState().save);

  const duplicate = service.settleMatch({
    ...winInput({ matchId: "match_idem" }),
    matchSeed: seed,
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.value.applied, false);
  assert.equal(duplicate.value.duplicate, true);
  assert.equal(duplicate.value.fragmentsEarned, 0);
  assert.equal(duplicate.value.meta.matches_played, 1);
  assert.equal(duplicate.value.meta.wins, 1);
  assert.equal(duplicate.value.historyEntry.matchId, "match_idem");
  assert.equal(store.getState().generation, generationAfterFirst);
  assert.deepEqual(store.getState().save, saveAfterFirst);
  assert.equal(service.getHistory().length, 1);
  assert.equal(service.getHistory()[0].matchId, "match_idem");
  assert.deepEqual(service.getHistory()[0].wallRatios, {
    player: 4200,
    enemy: 0,
  });
  assert.equal(service.getHistory()[0].summary.includes("胜利"), true);
  assert.equal(service.getHistory()[0].summary.includes("首胜保底"), true);

  const reloaded = makeStore(platform);
  const service2 = createMetaService({
    store: reloaded.store,
    platform,
    catalog,
  });
  assert.deepEqual(reloaded.store.getState().save, saveAfterFirst);
  assert.equal(
    reloaded.store.getState().settledMatchIds.includes("match_idem"),
    true,
  );
  const duplicateAfterReload = service2.settleMatch({
    ...winInput({ matchId: "match_idem" }),
    matchSeed: seed,
  });
  assert.equal(duplicateAfterReload.ok, true);
  assert.equal(duplicateAfterReload.value.duplicate, true);
  assert.equal(service2.getHistory().length, 1);

  const secondSeed = findSeed(reloaded.store.getState().save, false);
  const second = service2.settleMatch({
    ...winInput({ matchId: "match_second" }),
    matchSeed: secondSeed,
  });
  assert.equal(second.ok, true);
  assert.equal(second.value.applied, true);
  assert.equal(second.value.fragmentsEarned, 1);
  assert.equal(second.value.firstWin.applicable, false);
  assert.deepEqual(second.value.meta, { matches_played: 2, wins: 2 });
  assert.equal(service2.getHistory().length, 2);
  assert.equal(service2.getHistory()[0].matchId, "match_second");
  assert.equal(service2.getHistory()[1].matchId, "match_idem");
});

test("C-09 result integration: aborted/quit match produces no reward, no stats, no history", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const match = createMatch({
    tables,
    matchSeed: 20261219,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(0);
  const aborted = match.abort("quit", 1200);
  assert.equal(aborted.ok, true);
  const before = cloneSaveData(store.getState().save);
  const result = service.settleMatch(
    settlementInputFromMatchResult("match_quit", aborted.result, {
      occurredAt: "2026-12-20T10:02:00.000Z",
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.applied, false);
  assert.equal(result.value.skippedReason, "aborted");
  assert.equal(result.value.fragmentsEarned, 0);
  assert.deepEqual(store.getState().save, before);
  assert.equal(service.getHistory().length, 0);
  assert.equal(store.getState().settledMatchIds.length, 0);
});

test("§7 / §8.5 teaching progress: 6 sequential steps, duplicate idempotent, order enforced", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  assert.equal(TEACHING_TOTAL_STEPS, 6);
  assert.equal(service.getTeachingProgress().text, "教学 0/6");

  const step1 = service.completeTeachingStep(1);
  assert.equal(step1.ok, true);
  assert.equal(step1.value.alreadyCompleted, false);
  assert.equal(step1.value.progress.currentStep, 2);
  assert.equal(step1.value.progress.text, "教学 1/6");
  const generation = store.getState().generation;

  const duplicate = service.completeTeachingStep(1);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.value.alreadyCompleted, true);
  assert.equal(store.getState().generation, generation);

  const skipped = service.completeTeachingStep(3);
  assert.equal(skipped.ok, false);
  assert.equal(skipped.code, "step_out_of_order");

  for (const step of [2, 3, 4, 5]) {
    const result = service.completeTeachingStep(step);
    assert.equal(result.ok, true);
    assert.equal(result.value.alreadyCompleted, false);
  }
  const finished = service.completeTeachingStep(6);
  assert.equal(finished.ok, true);
  assert.equal(finished.value.progress.completed, true);
  assert.equal(finished.value.progress.currentStep, null);
  assert.equal(finished.value.progress.text, "教学 6/6");
  assert.equal(service.completeTeachingStep(7).ok, false);
  assert.equal(service.completeTeachingStep(0).ok, false);

  const reloaded = makeStore(platform);
  const progress = buildTeachingProgress(reloaded.store.getState().save);
  assert.equal(progress.completed, true);
  assert.deepEqual(progress.completedSteps, [1, 2, 3, 4, 5, 6]);

  const pure = { teaching: { completed_steps: [1, 2], completed: false } };
  const pureFail = applyTeachingStep(pure, 4);
  assert.equal(pureFail.ok, false);
  assert.equal(pureFail.code, "step_out_of_order");
});

test("TC-SAVE-06 clear: requires explicit confirmation, rebuilds default, clears history and teaching", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const seed = findSeed(store.getState().save, false);
  const settled = service.settleMatch({
    ...winInput({ matchId: "match_before_clear" }),
    matchSeed: seed,
  });
  assert.equal(settled.ok, true);
  assert.equal(service.completeTeachingStep(1).ok, true);
  const working = service.createWorkingFromPreset();
  assert.notEqual(working, null);
  const preset = service.saveLoadoutPreset(working);
  assert.equal(preset.ok, true);
  const before = cloneSaveData(store.getState().save);
  assert.equal(Object.keys(before.fragments).length > 0, true);
  assert.equal(service.getHistory().length, 1);

  const refused = service.clearAll(false);
  assert.equal(refused.ok, false);
  assert.equal(refused.code, "confirmation_required");
  assert.deepEqual(store.getState().save, before);
  assert.equal(service.getHistory().length, 1);

  const cleared = service.clearAll(true);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.value.historyCleared, true);
  const save = cleared.value.save;
  assert.deepEqual(save.fragments, {});
  assert.equal(save.unlocked.generals.length, 15);
  assert.ok(save.unlocked.generals.includes("gen_guanyu"));
  assert.ok(save.unlocked.generals.includes("gen_zhangfei"));
  assert.ok(save.unlocked.generals.includes("gen_zhugeliang"));
  assert.deepEqual(save.unlocked.weapons, []);
  assert.deepEqual(save.unlocked.armors, []);
  assert.deepEqual(save.loadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(save.loadout.equipment_by_general, {
    gen_guanyu: { weapon: null, armor: null },
  });
  assert.deepEqual(save.meta, { matches_played: 0, wins: 0 });
  assert.deepEqual(save.flags, { first_win_rewarded: false });
  assert.deepEqual(save.teaching, { completed_steps: [], completed: false });
  assert.equal(store.getState().status, "cleared");
  assert.equal(service.getHistory().length, 0);
  const storageRead = platform.storage.getItem(META_HISTORY_STORAGE_KEY);
  assert.equal(storageRead.ok, true);
  assert.equal(storageRead.value, null);

  const reloaded = makeStore(platform);
  assert.deepEqual(reloaded.store.getState().save.fragments, {});
  assert.equal(reloaded.store.getState().save.unlocked.generals.length, 15);
  assert.deepEqual(reloaded.store.getState().save.teaching.completed_steps, []);
});

test("TC-PRE-02 preset lineup: save/use/temporary edits are isolated, single preset overwritten", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const seeded = store.update((draft) => {
    draft.unlocked.generals = ["gen_guanyu", "gen_zhangfei"];
    draft.unlocked.weapons = ["eq_qinglongdao"];
    draft.fragments = { frag_zhangfei: 3 };
  });
  assert.equal(seeded.ok, true);
  const before = cloneSaveData(store.getState().save);
  const saveLike = store.getState().save;

  let working = service.createWorkingFromPreset();
  assert.deepEqual(working.slots, ["gen_guanyu", null, null]);
  working = selectSlot(catalog.loadout, working, 1).value;
  const assigned = assignGeneralToSelectedSlot(
    catalog.loadout,
    saveLike,
    working,
    "gen_zhangfei",
  );
  assert.equal(assigned.ok, true);
  working = assigned.value;
  const equipped = setGeneralEquipment(
    catalog.loadout,
    saveLike,
    working,
    "gen_guanyu",
    "weapon",
    "eq_qinglongdao",
  );
  assert.equal(equipped.ok, true);
  working = equipped.value;

  const saved = service.saveLoadoutPreset(working);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.value.loadout.selected_generals, [
    "gen_guanyu",
    "gen_zhangfei",
  ]);
  assert.deepEqual(saved.value.loadout.equipment_by_general, {
    gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
    gen_zhangfei: { weapon: null, armor: null },
  });
  assert.equal(saved.value.validation.ok, true);
  assert.deepEqual(saved.value.save.fragments, before.fragments);
  assert.deepEqual(saved.value.save.unlocked, before.unlocked);
  assert.deepEqual(saved.value.save.meta, before.meta);
  assert.equal(saved.value.save.flags.first_win_rewarded, false);

  const removed = removeGeneralFromWorking(
    catalog.loadout,
    working,
    "gen_zhangfei",
  );
  assert.equal(removed.ok, true);
  assert.deepEqual(
    service.getLoadoutPreset().selected_generals,
    ["gen_guanyu", "gen_zhangfei"],
  );
  const fresh = service.createWorkingFromPreset();
  assert.deepEqual(fresh.slots, ["gen_guanyu", "gen_zhangfei", null]);
  assert.equal(
    fresh.equipmentByGeneral.gen_guanyu.weapon,
    "eq_qinglongdao",
  );

  const overwritten = service.saveLoadoutPreset(removed.value);
  assert.equal(overwritten.ok, true);
  assert.deepEqual(overwritten.value.loadout.selected_generals, [
    "gen_guanyu",
  ]);
  assert.deepEqual(
    overwritten.value.loadout.equipment_by_general.gen_guanyu,
    { weapon: "eq_qinglongdao", armor: null },
  );

  const emptyWorking = {
    slots: [null, null, null],
    equipmentByGeneral: {},
  };
  const invalid = service.saveLoadoutPreset(emptyWorking);
  assert.equal(invalid.ok, true);
  assert.equal(invalid.value.validation.ok, false);
  assert.equal(
    invalid.value.validation.issues.some((issue) => issue.code === "no_generals"),
    true,
  );
  const validation = service.validatePreset();
  assert.equal(validation.ok, false);
  assert.deepEqual(service.getLoadoutPreset().selected_generals, []);

  const validAgain = service.saveLoadoutPreset(working);
  assert.equal(validAgain.ok, true);
  assert.equal(service.validatePreset().ok, true);
});

test("TC-UI-04 history summary matches settlement data and is stored locally", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const seed = findSeed(store.getState().save, false);
  const settled = service.settleMatch({
    ...winInput({
      matchId: "match_summary",
      occurredAt: "2026-12-20T12:34:56.000Z",
      wallRatios: { player: 3100, enemy: 0 },
    }),
    matchSeed: seed,
  });
  assert.equal(settled.ok, true);
  const entry = settled.value.historyEntry;
  assert.equal(entry.matchId, "match_summary");
  assert.equal(entry.outcome, "win");
  assert.equal(entry.reason, "wall_broken");
  assert.equal(entry.reasonLabel, "破墙");
  assert.equal(entry.round, 10);
  assert.equal(entry.matchesPlayed, settled.value.meta.matches_played);
  assert.equal(entry.wins, settled.value.meta.wins);
  assert.deepEqual(entry.wallRatios, { player: 3100, enemy: 0 });
  assert.equal(entry.occurredAt, "2026-12-20T12:34:56.000Z");
  assert.equal(entry.fragments.length, settled.value.fragmentsEarned);
  assert.deepEqual(
    entry.fragments.map((item) => item.fragmentId),
    settled.value.rewards
      .filter((award) => !award.skipped)
      .map((award) => award.fragmentId),
  );
  assert.equal(entry.summary.includes("胜利（破墙）"), true);
  assert.equal(entry.summary.includes("首胜保底"), true);
  assert.equal(entry.firstWinGranted, settled.value.firstWin.granted);

  const raw = platform.storage.getItem(META_HISTORY_STORAGE_KEY);
  assert.equal(raw.ok, true);
  const parsed = JSON.parse(raw.value);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].matchId, "match_summary");
  const read = readMatchHistory(platform);
  assert.equal(read.ok, true);
  assert.equal(read.entries[0].summary, entry.summary);

  platform.storage.setItem(META_HISTORY_STORAGE_KEY, "{not-json");
  const corrupt = service.readHistory();
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.code, "corrupt_history");
  assert.deepEqual(service.getHistory(), []);
});

test("C-10 draft helper keeps loadout and unrelated progression untouched on reward", () => {
  const save = makeSave();
  save.loadout = {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
    },
    unit_pool: [...SAVE_DEFAULT_UNIT_POOL],
  };
  save.unlocked.weapons = ["eq_qinglongdao"];
  save.fragments = { frag_zhangfei: 2 };
  const seed = findSeed(save, false);
  const draft = cloneSaveData(save);
  const effects = applyMatchSettlementToDraft(
    catalog,
    draft,
    { ...winInput({ matchId: "draft_only" }), matchSeed: seed },
  );
  assert.equal(effects.applied, true);
  assert.deepEqual(draft.loadout, save.loadout);
  assert.equal(draft.flags.first_win_rewarded, true);
  assert.equal(draft.meta.matches_played, 1);

  // Direct stream is supported too, and repeated seed replays identically.
  const streamA = createDropsStream(seed);
  const streamB = createDropsStream(seed);
  const replayA = previewMatchSettlement(catalog, save, {
    ...winInput({ matchId: "replay_a" }),
    stream: streamA,
  });
  const replayB = previewMatchSettlement(catalog, save, {
    ...winInput({ matchId: "replay_b" }),
    stream: streamB,
  });
  assert.deepEqual(replayA.save, replayB.save);
  assert.deepEqual(
    replayA.effects.rewards.map((award) => award.fragmentId),
    replayB.effects.rewards.map((award) => award.fragmentId),
  );
});

test("G-03 star upgrade consumes tokens for units and own fragments for generals and persists", () => {
  const { platform, store } = makeStore();
  const startingTokens = 300;
  const startingFragments = 300;
  const seeded = store.update((draft) => {
    draft.progression.tokens = startingTokens;
    draft.progression.unit_stars = {};
    draft.progression.general_stars = {};
    draft.fragments.frag_guanyu = startingFragments;
  });
  assert.equal(seeded.ok, true);
  const service = createMetaService({ store, platform, catalog });
  const costs = [4, 10, 20, 35, 60];
  let expectedTokens = startingTokens;
  let expectedFragments = startingFragments;

  for (const target of [
    {
      kind: "unit",
      targetId: "unit_daodun",
      currency: "tokens",
      currencyLabel: "兵符",
    },
    {
      kind: "general",
      targetId: "gen_guanyu",
      currency: "general_fragments",
      currencyLabel: "关羽碎片",
    },
  ]) {
    for (let star = 0; star < 5; star += 1) {
      const quote = service.getStarUpgradeQuote(target.kind, target.targetId);
      assert.equal(quote.ok, true, quote.ok ? "" : quote.message);
      assert.equal(quote.value.status, "ready");
      assert.equal(quote.value.currency, target.currency);
      assert.equal(quote.value.currencyLabel, target.currencyLabel);
      assert.equal(quote.value.currentStar, star);
      assert.equal(quote.value.currentHpPct, star * 4);
      assert.equal(quote.value.currentAttackPct, star * 4);
      assert.equal(quote.value.nextHpPct, (star + 1) * 4);
      assert.equal(quote.value.nextAttackPct, (star + 1) * 4);
      assert.equal(quote.value.upgradeCost, costs[star]);
      assert.equal(
        quote.value.balance,
        target.kind === "unit" ? expectedTokens : expectedFragments,
      );

      const unconfirmed = service.upgradeStar(target.kind, target.targetId, star, false);
      assert.equal(unconfirmed.ok, false);
      assert.equal(unconfirmed.code, "confirmation_required");
      const stale = service.upgradeStar(target.kind, target.targetId, star + 1, true);
      assert.equal(stale.ok, false);
      assert.equal(stale.code, "stale_star");
      assert.equal(store.getState().save.progression.tokens, expectedTokens);
      assert.equal(store.getState().save.fragments.frag_guanyu, expectedFragments);

      const balanceBefore =
        target.kind === "unit" ? expectedTokens : expectedFragments;
      const upgraded = service.upgradeStar(target.kind, target.targetId, star, true);
      assert.equal(upgraded.ok, true, upgraded.ok ? "" : upgraded.message);
      assert.equal(upgraded.value.starBefore, star);
      assert.equal(upgraded.value.starAfter, star + 1);
      assert.equal(upgraded.value.currency, target.currency);
      assert.equal(upgraded.value.currencyLabel, target.currencyLabel);
      assert.equal(upgraded.value.cost, costs[star]);
      assert.equal(upgraded.value.balanceBefore, balanceBefore);
      if (target.kind === "unit") {
        expectedTokens -= costs[star];
        assert.equal(upgraded.value.balanceAfter, expectedTokens);
        assert.equal(store.getState().save.progression.tokens, expectedTokens);
        assert.equal(store.getState().save.fragments.frag_guanyu, expectedFragments);
      } else {
        expectedFragments -= costs[star];
        assert.equal(upgraded.value.balanceAfter, expectedFragments);
        assert.equal(store.getState().save.fragments.frag_guanyu, expectedFragments);
        assert.equal(store.getState().save.progression.tokens, expectedTokens);
      }
    }
    const maxQuote = service.getStarUpgradeQuote(target.kind, target.targetId);
    assert.equal(maxQuote.ok, true);
    assert.equal(maxQuote.value.status, "max_star");
    assert.equal(maxQuote.value.canUpgrade, false);
    assert.equal(maxQuote.value.upgradeCost, null);
    const rejected = service.upgradeStar(target.kind, target.targetId, 5, true);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.code, "max_star");
    assert.equal(store.getState().save.progression.tokens, expectedTokens);
    assert.equal(store.getState().save.fragments.frag_guanyu, expectedFragments);
  }

  const reloaded = createSaveStore(platform, {
    configVersion: "2.0.2",
    random: deterministicRandom(42),
  });
  const loaded = reloaded.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.save.progression.unit_stars.unit_daodun, 5);
  assert.equal(loaded.value.save.progression.general_stars.gen_guanyu, 5);
  assert.equal(loaded.value.save.progression.tokens, startingTokens - 129);
  assert.equal(loaded.value.save.fragments.frag_guanyu, startingFragments - 129);
});

test("G-03 star upgrade keeps save atomic on rejection and storage failure", () => {
  const { platform, store } = makeStore();
  store.update((draft) => {
    draft.progression.tokens = 3;
    draft.fragments.frag_guanyu = 3;
  });
  const service = createMetaService({ store, platform, catalog });
  const beforeInsufficient = JSON.stringify(store.getState().save);
  const quote = service.getStarUpgradeQuote("unit", "unit_daodun");
  assert.equal(quote.ok, true);
  assert.equal(quote.value.status, "insufficient_tokens");
  assert.equal(quote.value.shortfall, 1);
  const insufficient = service.upgradeStar("unit", "unit_daodun", 0, true);
  assert.equal(insufficient.ok, false);
  assert.equal(insufficient.code, "insufficient_tokens");
  assert.equal(JSON.stringify(store.getState().save), beforeInsufficient);

  const generalQuote = service.getStarUpgradeQuote("general", "gen_guanyu");
  assert.equal(generalQuote.ok, true);
  assert.equal(generalQuote.value.status, "insufficient_fragments");
  assert.equal(generalQuote.value.currencyLabel, "关羽碎片");
  assert.equal(generalQuote.value.shortfall, 1);
  const generalInsufficient = service.upgradeStar(
    "general",
    "gen_guanyu",
    0,
    true,
  );
  assert.equal(generalInsufficient.ok, false);
  assert.equal(generalInsufficient.code, "insufficient_fragments");
  assert.equal(generalInsufficient.message, "关羽碎片不足，还差 1");
  assert.equal(JSON.stringify(store.getState().save), beforeInsufficient);

  const missing = service.upgradeStar("unit", "unit_missing", 0, true);
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "invalid_target");
  assert.equal(JSON.stringify(store.getState().save), beforeInsufficient);

  const brokenCatalog = createMetaCatalog({
    ...tables,
    unit_progression: tables.unit_progression.slice(0, 5),
  });
  const brokenService = createMetaService({
    store,
    platform,
    catalog: brokenCatalog,
  });
  const brokenQuote = brokenService.getStarUpgradeQuote("unit", "unit_daodun");
  assert.equal(brokenQuote.ok, true);
  assert.equal(brokenQuote.value.status, "config_not_ready");
  const brokenUpgrade = brokenService.upgradeStar("unit", "unit_daodun", 0, true);
  assert.equal(brokenUpgrade.ok, false);
  assert.equal(brokenUpgrade.code, "config_not_ready");
  assert.equal(JSON.stringify(store.getState().save), beforeInsufficient);

  const funded = store.update((draft) => {
    draft.progression.tokens = 10;
  });
  assert.equal(funded.ok, true);
  const beforeWriteFailure = JSON.stringify(store.getState().save);
  const generation = store.getState().generation;
  platform.failNext("storage.setItem", "failed", "quota");
  const writeFailed = service.upgradeStar("unit", "unit_daodun", 0, true);
  assert.equal(writeFailed.ok, false);
  assert.equal(writeFailed.code, "storage_failed");
  assert.equal(store.getState().generation, generation);
  assert.equal(JSON.stringify(store.getState().save), beforeWriteFailure);

  const retry = service.upgradeStar("unit", "unit_daodun", 0, true);
  assert.equal(retry.ok, true, retry.ok ? "" : retry.message);
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 1);
  assert.equal(store.getState().save.progression.tokens, 6);
  const duplicate = service.upgradeStar("unit", "unit_daodun", 0, true);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.code, "stale_star");
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 1);
  assert.equal(store.getState().save.progression.tokens, 6);

  const fundedGeneral = store.update((draft) => {
    draft.fragments.frag_guanyu = 10;
  });
  assert.equal(fundedGeneral.ok, true);
  const beforeGeneralFailure = JSON.stringify(store.getState().save);
  const generalGeneration = store.getState().generation;
  platform.failNext("storage.setItem", "failed", "quota");
  const generalWriteFailed = service.upgradeStar("general", "gen_guanyu", 0, true);
  assert.equal(generalWriteFailed.ok, false);
  assert.equal(generalWriteFailed.code, "storage_failed");
  assert.equal(store.getState().generation, generalGeneration);
  assert.equal(JSON.stringify(store.getState().save), beforeGeneralFailure);
  const generalRetry = service.upgradeStar("general", "gen_guanyu", 0, true);
  assert.equal(generalRetry.ok, true, generalRetry.ok ? "" : generalRetry.message);
  assert.equal(store.getState().save.progression.general_stars.gen_guanyu, 1);
  assert.equal(store.getState().save.fragments.frag_guanyu, 6);
  assert.equal(store.getState().save.progression.tokens, 6);
});
