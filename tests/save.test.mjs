import test from "node:test";
import assert from "node:assert/strict";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  SAVE_DEFAULT_UNIT_POOL,
  SAVE_FORMAT,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_KEYS,
  SAVE_ENABLED_UNIT_IDS,
  SAVE_UNIT_POOL_MIN,
  SAVE_UNIT_POOL_MAX,
  cloneSaveData,
  computeEnvelopeDigest,
  createDefaultSave,
  createSaveStore,
  inspectRawSave,
  serializeEnvelope,
  validateSaveData,
} from "../src/core/save/index.ts";

function sequenceRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function createOptions(overrides = {}) {
  return {
    configVersion: "2.0.0",
    random: sequenceRandom(42),
    ...overrides,
  };
}

function buildRawEnvelope({
  configVersion = "2.0.0",
  generation = 1,
  data,
  settledMatchIds = [],
}) {
  const unsigned = {
    format: SAVE_FORMAT,
    config_version: configVersion,
    generation,
    data,
    settled_match_ids: settledMatchIds,
  };
  return JSON.stringify({
    ...unsigned,
    digest: computeEnvelopeDigest(unsigned),
  });
}

function storageRaw(fake, slot) {
  const result = fake.storage.getItem(SAVE_SLOT_KEYS[slot]);
  assert.equal(result.ok, true);
  return result.value;
}

function writeCount(fake) {
  return fake.calls.filter((call) => call.method === "storage.setItem").length;
}

test("TC-SAVE-01 first launch creates default profile and persists it", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());

  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "created");
  assert.equal(loaded.value.generation, 1);
  assert.equal(loaded.value.activeSlot, "a");
  assert.equal(loaded.value.configVersion, "2.0.0");

  const save = loaded.value.save;
  assert.equal(save.save_version, SAVE_SCHEMA_VERSION);
  assert.equal(save.player_profile.player_id.startsWith("local_"), true);
  assert.match(save.player_profile.nickname, /^主公\d{4}$/);
  assert.equal(save.player_profile.avatar_id, "avatar_default");
  assert.equal(save.player_profile.created_at, "");
  assert.deepEqual(save.fragments, {});
  assert.equal(save.unlocked.generals.length, 15);
  assert.ok(save.unlocked.generals.includes("gen_guanyu"));
  assert.ok(save.unlocked.generals.includes("gen_zhangfei"));
  assert.ok(save.unlocked.generals.includes("gen_zhugeliang"));
  assert.deepEqual(save.unlocked.weapons, []);
  assert.deepEqual(save.unlocked.armors, []);
  assert.deepEqual(save.loadout, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: null, armor: null },
    },
    unit_pool: [...SAVE_DEFAULT_UNIT_POOL],
  });
  assert.deepEqual(save.settings, {
    music: true,
    sfx: true,
    vibration: true,
    reduced_effects: false,
    large_text: false,
    high_contrast: false,
    help_seen: false,
    version: "v2.0",
    feedback: "",
  });
  assert.deepEqual(save.meta, { matches_played: 0, wins: 0 });
  assert.deepEqual(save.flags, { first_win_rewarded: false });
  assert.deepEqual(save.teaching, { completed_steps: [], completed: false });

  const rawA = storageRaw(fake, "a");
  assert.equal(typeof rawA, "string");
  const inspected = inspectRawSave(rawA);
  assert.equal(inspected.state, "valid");
  assert.equal(inspected.envelope.config_version, "2.0.0");
  assert.equal(inspected.envelope.generation, 1);
  assert.equal(storageRaw(fake, "b"), null);

  const second = createSaveStore(fake, createOptions());
  const reloaded = second.load();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.value.status, "ready");
  assert.equal(reloaded.value.generation, 1);
  assert.deepEqual(reloaded.value.save, save);
  assert.equal(writeCount(fake), 1);
});

test("A/B slots keep the previous verified snapshot and pick the highest generation", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);

  const first = store.update((draft) => {
    draft.settings.music = false;
  });
  assert.equal(first.ok, true);
  assert.equal(first.value.generation, 2);
  assert.equal(first.value.activeSlot, "b");
  const gen1A = storageRaw(fake, "a");
  const gen2B = storageRaw(fake, "b");
  assert.equal(inspectRawSave(gen1A).envelope.generation, 1);
  assert.equal(inspectRawSave(gen2B).envelope.generation, 2);
  assert.equal(inspectRawSave(gen2B).envelope.data.settings.music, false);
  assert.equal(inspectRawSave(gen1A).envelope.data.settings.music, true);

  const second = store.update((draft) => {
    draft.settings.sfx = false;
    draft.player_profile.nickname = "主公测试";
  });
  assert.equal(second.ok, true);
  assert.equal(second.value.generation, 3);
  assert.equal(second.value.activeSlot, "a");
  assert.equal(inspectRawSave(storageRaw(fake, "b")).envelope.generation, 2);
  assert.equal(inspectRawSave(storageRaw(fake, "a")).envelope.generation, 3);

  const reloaded = createSaveStore(fake, createOptions()).load();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.value.status, "ready");
  assert.equal(reloaded.value.generation, 3);
  assert.equal(reloaded.value.activeSlot, "a");
  assert.equal(reloaded.value.save.player_profile.nickname, "主公测试");
  assert.equal(reloaded.value.save.settings.music, false);
  assert.equal(reloaded.value.save.settings.sfx, false);
});

test("write failure rolls back state and keeps the previous slot usable", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  const rawBefore = storageRaw(fake, "a");

  fake.failNext("storage.setItem", "failed", "storage full");
  const failed = store.update((draft) => {
    draft.settings.music = false;
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "storage_failed");
  assert.equal(store.getState().generation, 1);
  assert.equal(store.getState().save.settings.music, true);
  assert.equal(storageRaw(fake, "a"), rawBefore);
  assert.equal(storageRaw(fake, "b"), null);

  const retried = store.update((draft) => {
    draft.settings.music = false;
  });
  assert.equal(retried.ok, true);
  assert.equal(retried.value.generation, 2);
  assert.equal(retried.value.activeSlot, "b");
  assert.equal(inspectRawSave(storageRaw(fake, "b")).envelope.data.settings.music, false);
});

test("invalid mutations are rejected without writing", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);
  const writes = writeCount(fake);

  const thrown = store.update(() => {
    throw new Error("boom");
  });
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "invalid_mutation");

  const invalidType = store.update((draft) => {
    draft.settings.music = "yes";
  });
  assert.equal(invalidType.ok, false);
  assert.equal(invalidType.code, "invalid_mutation");

  const badNickname = store.update((draft) => {
    draft.player_profile.nickname = "x";
  });
  assert.equal(badNickname.ok, false);
  assert.equal(badNickname.code, "invalid_mutation");

  const versionChange = store.update((draft) => {
    draft.save_version = SAVE_SCHEMA_VERSION + 1;
  });
  assert.equal(versionChange.ok, false);
  assert.equal(versionChange.code, "invalid_mutation");

  assert.equal(writeCount(fake), writes);
  assert.equal(store.getState().generation, 1);
});

test("TC-SAVE-06 corrupt newest slot falls back to valid backup without overwriting it", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);
  assert.equal(store.update((draft) => { draft.settings.music = false; }).ok, true);
  assert.equal(store.update((draft) => { draft.meta.wins = 2; }).ok, true);
  const backupRaw = storageRaw(fake, "b");
  const corruptRaw = "{not-valid-json";
  // Simulate a damaged newer slot A while slot B still holds generation 2.
  assert.equal(fake.storage.setItem(SAVE_SLOT_KEYS.a, corruptRaw).ok, true);
  const writesBeforeLoad = writeCount(fake);

  const recovered = createSaveStore(fake, createOptions()).load();
  assert.equal(recovered.ok, true);
  assert.equal(recovered.value.status, "recovered_backup");
  assert.equal(recovered.value.activeSlot, "b");
  assert.equal(recovered.value.generation, 2);
  assert.equal(recovered.value.save.settings.music, false);
  assert.equal(recovered.value.save.meta.wins, 0);
  assert.equal(recovered.value.notice, "本地进度读取失败，已使用安全备份进度");
  assert.equal(storageRaw(fake, "a"), corruptRaw);
  assert.equal(storageRaw(fake, "b"), backupRaw);
  assert.equal(writeCount(fake), writesBeforeLoad);

  // Next valid write goes to the damaged slot and restores a valid pair.
  const next = store.load();
  assert.equal(next.ok, true);
  const updated = store.update((draft) => { draft.meta.matches_played = 1; });
  assert.equal(updated.ok, true);
  assert.equal(updated.value.generation, 3);
  assert.equal(updated.value.activeSlot, "a");
  assert.equal(inspectRawSave(storageRaw(fake, "a")).state, "valid");
  assert.equal(inspectRawSave(storageRaw(fake, "b")).state, "valid");
});

test("TC-SAVE-06 both slots corrupt requires confirmation and preserves raw data first", () => {
  const fake = createLocalPlatform({
    initialStorage: {
      [SAVE_SLOT_KEYS.a]: "garbage-a",
      [SAVE_SLOT_KEYS.b]: "garbage-b",
    },
  });
  const store = createSaveStore(fake, createOptions());

  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "corrupt");
  assert.equal(loaded.value.hasPersistedSave, false);
  assert.equal(loaded.value.notice, "本地进度读取失败，已使用安全默认进度");
  assert.equal(loaded.value.save.player_profile.avatar_id, "avatar_default");
  assert.equal(loaded.value.save.unlocked.generals.length, 15);
  assert.equal(storageRaw(fake, "a"), "garbage-a");
  assert.equal(storageRaw(fake, "b"), "garbage-b");
  assert.equal(writeCount(fake), 0);

  const blocked = store.update((draft) => { draft.meta.wins = 1; });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "corrupt_save");

  const noConfirm = store.clear(false);
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, "confirmation_required");
  assert.equal(storageRaw(fake, "a"), "garbage-a");
  assert.equal(storageRaw(fake, "b"), "garbage-b");

  const noConfirmRecover = store.recover(false);
  assert.equal(noConfirmRecover.ok, false);
  assert.equal(noConfirmRecover.code, "confirmation_required");
  assert.equal(storageRaw(fake, "a"), "garbage-a");

  const recovered = store.recover(true);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.value.generation, 1);
  assert.deepEqual(recovered.value.save.meta, { matches_played: 0, wins: 0 });
  assert.equal(store.getState().status, "cleared");
  assert.equal(inspectRawSave(storageRaw(fake, "a")).state, "valid");
  assert.equal(inspectRawSave(storageRaw(fake, "b")).state, "valid");

  const reloaded = createSaveStore(fake, createOptions()).load();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.value.status, "ready");
  assert.equal(reloaded.value.save.save_version, SAVE_SCHEMA_VERSION);
});

test("TC-SAVE-06 clear uses two-step confirmation and rebuilds default progress", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  const initial = store.load();
  assert.equal(initial.ok, true);
  const initialId = initial.value.save.player_profile.player_id;

  const progressed = store.settleMatch("match_clear", (draft) => {
    draft.meta.matches_played = 1;
    draft.meta.wins = 1;
    draft.flags.first_win_rewarded = true;
    draft.fragments.frag_zhangfei = 2;
    draft.loadout.selected_generals.push("gen_zhangfei");
    draft.loadout.equipment_by_general.gen_zhangfei = { weapon: null, armor: null };
    draft.teaching.completed = true;
  });
  assert.equal(progressed.ok, true);
  const rawBefore = storageRaw(fake, store.getState().activeSlot);

  const rejected = store.clear(false);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, "confirmation_required");
  assert.equal(storageRaw(fake, store.getState().activeSlot), rawBefore);

  const cleared = store.clear(true);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.value.generation, progressed.value.generation + 1);
  const clearedSave = cleared.value.save;
  assert.notEqual(clearedSave.player_profile.player_id, initialId);
  assert.deepEqual(clearedSave.fragments, {});
  assert.equal(clearedSave.unlocked.generals.length, 15);
  assert.deepEqual(clearedSave.unlocked.weapons, []);
  assert.deepEqual(clearedSave.unlocked.armors, []);
  assert.deepEqual(clearedSave.loadout, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: null, armor: null },
    },
    unit_pool: [...SAVE_DEFAULT_UNIT_POOL],
  });
  assert.deepEqual(clearedSave.meta, { matches_played: 0, wins: 0 });
  assert.deepEqual(clearedSave.flags, { first_win_rewarded: false });
  assert.deepEqual(clearedSave.teaching, { completed_steps: [], completed: false });
  assert.equal(clearedSave.settings.music, true);
  assert.deepEqual(cleared.value.settledMatchIds, []);
  assert.equal(store.getState().status, "cleared");

  const rawA = inspectRawSave(storageRaw(fake, "a"));
  const rawB = inspectRawSave(storageRaw(fake, "b"));
  assert.equal(rawA.state, "valid");
  assert.equal(rawB.state, "valid");
  assert.equal(rawA.envelope.generation, cleared.value.generation);
  assert.equal(rawB.envelope.generation, cleared.value.generation);
  assert.equal(rawA.envelope.digest, rawB.envelope.digest);

  const reloaded = createSaveStore(fake, createOptions()).load();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.value.status, "ready");
  assert.deepEqual(reloaded.value.save, clearedSave);
  assert.deepEqual(reloaded.value.settledMatchIds, []);
});

test("TC-SAVE-05 settlement is idempotent per match id and survives reload", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);

  let calls = 0;
  const first = store.settleMatch("match_001", (draft) => {
    calls += 1;
    draft.meta.matches_played += 1;
    draft.meta.wins += 1;
    draft.flags.first_win_rewarded = true;
    draft.fragments.frag_zhangfei = 1;
  });
  assert.equal(first.ok, true);
  assert.equal(first.value.applied, true);
  assert.equal(first.value.duplicate, false);
  assert.equal(first.value.save.meta.wins, 1);
  assert.equal(first.value.save.flags.first_win_rewarded, true);
  assert.equal(first.value.save.fragments.frag_zhangfei, 1);
  assert.deepEqual(first.value.settledMatchIds, ["match_001"]);
  assert.equal(calls, 1);

  const writesAfterFirst = writeCount(fake);
  const rawAfterFirst = storageRaw(fake, "b");
  const duplicate = store.settleMatch("match_001", (draft) => {
    calls += 1;
    draft.meta.wins += 1;
    draft.fragments.frag_zhangfei += 1;
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.value.applied, false);
  assert.equal(duplicate.value.duplicate, true);
  assert.equal(duplicate.value.save.meta.wins, 1);
  assert.equal(duplicate.value.save.fragments.frag_zhangfei, 1);
  assert.equal(calls, 1);
  assert.equal(writeCount(fake), writesAfterFirst);
  assert.equal(storageRaw(fake, "b"), rawAfterFirst);

  const reloaded = createSaveStore(fake, createOptions());
  const loaded = reloaded.load();
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.value.settledMatchIds, ["match_001"]);
  assert.equal(loaded.value.save.meta.wins, 1);
  assert.equal(loaded.value.save.fragments.frag_zhangfei, 1);

  const replayDuplicate = reloaded.settleMatch("match_001", () => {
    calls += 1;
  });
  assert.equal(replayDuplicate.ok, true);
  assert.equal(replayDuplicate.value.duplicate, true);
  assert.equal(calls, 1);

  // A failed write does not record the match id, so a retry can apply once.
  fake.failNext("storage.setItem", "failed", "quota");
  const failed = reloaded.settleMatch("match_002", (draft) => {
    draft.meta.matches_played += 1;
    draft.meta.wins += 1;
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "storage_failed");
  assert.equal(reloaded.getState().save.meta.wins, 1);
  assert.deepEqual(reloaded.getState().settledMatchIds, ["match_001"]);

  const retried = reloaded.settleMatch("match_002", (draft) => {
    draft.meta.matches_played += 1;
    draft.meta.wins += 1;
    draft.fragments.frag_zhugeliang = 1;
  });
  assert.equal(retried.ok, true);
  assert.equal(retried.value.applied, true);
  assert.equal(retried.value.save.meta.wins, 2);
  assert.equal(retried.value.save.fragments.frag_zhugeliang, 1);
  assert.deepEqual(retried.value.settledMatchIds, ["match_001", "match_002"]);

  const invalidId = reloaded.settleMatch("", () => {});
  assert.equal(invalidId.ok, false);
  assert.equal(invalidId.code, "invalid_mutation");
});

test("future save_version is preserved and blocks writes until confirmation", () => {
  const futureData = createDefaultSave({ playerId: "local_future", random: sequenceRandom(7) });
  futureData.save_version = SAVE_SCHEMA_VERSION + 1;
  const futureRaw = buildRawEnvelope({
    configVersion: "9.0.0",
    generation: 7,
    data: futureData,
    settledMatchIds: ["m_future"],
  });
  const fake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: futureRaw },
  });
  const store = createSaveStore(fake, createOptions());

  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "future_version");
  assert.equal(loaded.value.hasPersistedSave, false);
  assert.equal(loaded.value.notice.includes("更高版本"), true);
  assert.equal(storageRaw(fake, "a"), futureRaw);
  assert.equal(writeCount(fake), 0);

  const blocked = store.update((draft) => { draft.settings.music = false; });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "future_version");
  const blockedSettle = store.settleMatch("m1", () => {});
  assert.equal(blockedSettle.ok, false);
  assert.equal(blockedSettle.code, "future_version");
  assert.equal(storageRaw(fake, "a"), futureRaw);

  const recovered = store.recover(true);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.value.save.save_version, SAVE_SCHEMA_VERSION);
  assert.deepEqual(recovered.value.settledMatchIds, []);
  assert.equal(storageRaw(fake, "a") === futureRaw, false);
  assert.equal(inspectRawSave(storageRaw(fake, "a")).state, "valid");
});

test("older save_version migrates through pure migration functions and persists a new generation", () => {
  const legacyData = createDefaultSave({
    playerId: "local_legacy",
    nickname: "主公0001",
    random: sequenceRandom(5),
  });
  delete legacyData.teaching;
  legacyData.save_version = 0;
  legacyData.meta.wins = 3;
  const legacyRaw = buildRawEnvelope({
    configVersion: "1.9.0",
    generation: 4,
    data: legacyData,
    settledMatchIds: ["old_match"],
  });
  const migrations = {
    0: (data) => ({
      ...data,
      save_version: 1,
      teaching: { completed_steps: [1, 2], completed: false },
    }),
  };
  const fake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: legacyRaw },
  });
  const store = createSaveStore(fake, createOptions({ migrations }));
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "migrated");
  assert.equal(loaded.value.generation, 5);
  assert.equal(loaded.value.activeSlot, "b");
  assert.equal(loaded.value.save.save_version, SAVE_SCHEMA_VERSION);
  assert.equal(loaded.value.save.meta.wins, 3);
  assert.deepEqual(loaded.value.save.loadout.unit_pool, SAVE_DEFAULT_UNIT_POOL);
  assert.deepEqual(loaded.value.save.teaching, {
    completed_steps: [1, 2],
    completed: false,
  });
  assert.deepEqual(loaded.value.settledMatchIds, ["old_match"]);
  assert.equal(storageRaw(fake, "a"), legacyRaw);
  const migratedB = inspectRawSave(storageRaw(fake, "b"));
  assert.equal(migratedB.state, "valid");
  assert.equal(migratedB.envelope.generation, 5);
  assert.equal(migratedB.envelope.config_version, "2.0.0");

  const reloaded = createSaveStore(fake, createOptions({ migrations })).load();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.value.status, "ready");
  assert.equal(reloaded.value.generation, 5);
  assert.equal(reloaded.value.save.meta.wins, 3);
});

test("failed migration preserves raw data and falls back to safe default", () => {
  const legacyData = createDefaultSave({
    playerId: "local_old",
    nickname: "主公0002",
    random: sequenceRandom(6),
  });
  delete legacyData.teaching;
  legacyData.save_version = 0;
  const legacyRaw = buildRawEnvelope({
    generation: 2,
    data: legacyData,
  });
  const failingMigrations = {
    0: () => {
      throw new Error("unsupported legacy shape");
    },
  };
  const fake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: legacyRaw },
  });
  const store = createSaveStore(fake, createOptions({ migrations: failingMigrations }));
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "corrupt");
  assert.equal(loaded.value.notice, "本地进度读取失败，已使用安全默认进度");
  assert.equal(storageRaw(fake, "a"), legacyRaw);
  assert.equal(writeCount(fake), 0);
  assert.equal(inspectRawSave(legacyRaw, failingMigrations).state, "corrupt");

  const missing = createSaveStore(fake, createOptions()).load();
  assert.equal(missing.ok, true);
  assert.equal(missing.value.status, "corrupt");
  assert.equal(storageRaw(fake, "a"), legacyRaw);
});

test("digest tampering and non-JSON payloads are detected as corrupt", () => {
  const fake = createLocalPlatform();
  const seedStore = createSaveStore(fake, createOptions());
  assert.equal(seedStore.load().ok, true);
  const raw = storageRaw(fake, "a");
  const parsed = JSON.parse(raw);
  parsed.data.meta.wins = 99;
  const tampered = JSON.stringify(parsed);
  assert.equal(tampered === raw, false);
  assert.equal(inspectRawSave(tampered).state, "corrupt");
  assert.equal(inspectRawSave("{").state, "corrupt");
  assert.equal(inspectRawSave("null").state, "corrupt");
  assert.equal(
    inspectRawSave(JSON.stringify({ ...parsed, digest: "x" })).state,
    "corrupt",
  );

  const tamperedFake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.b]: tampered },
  });
  const loaded = createSaveStore(tamperedFake, createOptions()).load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "corrupt");
  assert.equal(storageRaw(tamperedFake, "b"), tampered);
});

test("storage read errors surface as storage_failed and do not create a save", () => {
  const fake = createLocalPlatform();
  fake.failNext("storage.getItem", "failed", "io error");
  const store = createSaveStore(fake, createOptions());
  const loaded = store.load();
  assert.equal(loaded.ok, false);
  assert.equal(loaded.code, "storage_failed");
  assert.equal(store.getState(), null);
  assert.equal(writeCount(fake), 0);
  const update = store.update(() => {});
  assert.equal(update.ok, false);
  assert.equal(update.code, "not_ready");
});

test("quota failure during first-run creation returns storage_failed", () => {
  const fake = createLocalPlatform();
  fake.failNext("storage.setItem", "failed", "quota exceeded");
  const store = createSaveStore(fake, createOptions());
  const loaded = store.load();
  assert.equal(loaded.ok, false);
  assert.equal(loaded.code, "storage_failed");
  assert.equal(store.getState(), null);
});

test("serialized envelopes are deterministic and independent of key order", () => {
  const data = createDefaultSave({
    playerId: "local_fixed",
    nickname: "主公1234",
    createdAt: "2026-12-18T00:00:00Z",
    random: sequenceRandom(1),
  });
  const raw = buildRawEnvelope({
    generation: 2,
    data,
    settledMatchIds: ["b", "a"],
  });
  const inspected = inspectRawSave(raw);
  assert.equal(inspected.state, "valid");
  assert.equal(inspected.envelope.settled_match_ids[0], "b");
  const clone = cloneSaveData(data);
  clone.settings.large_text = true;
  assert.equal(data.settings.large_text, false);
  assert.equal(
    serializeEnvelope(inspected.envelope),
    JSON.stringify(inspected.envelope),
  );
});

test("G-03 save validation caps stars at 5, requires non-negative integer tokens and clear resets progression", () => {
  const base = createDefaultSave({
    playerId: "local_star_bounds",
    nickname: "星档0001",
  });
  base.progression.unit_stars.unit_daodun = 5;
  base.progression.general_stars.gen_guanyu = 0;
  base.progression.tokens = 129;
  assert.doesNotThrow(() => validateSaveData(base));

  for (const badStar of [6, -1, 1.5, Number.NaN]) {
    const candidate = cloneSaveData(base);
    candidate.progression.unit_stars.unit_daodun = badStar;
    assert.throws(
      () => validateSaveData(candidate),
      /star must be in \[0, 5\]|must be a non-negative safe integer/,
    );
  }
  for (const badTokens of [-1, 1.5, Number.NaN]) {
    const candidate = cloneSaveData(base);
    candidate.progression.tokens = badTokens;
    assert.throws(
      () => validateSaveData(candidate),
      /must be a non-negative safe integer/,
    );
  }

  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);
  const updated = store.update((draft) => {
    draft.progression.unit_stars.unit_daodun = 5;
    draft.progression.general_stars.gen_guanyu = 4;
    draft.progression.tokens = 35;
  });
  assert.equal(updated.ok, true);
  const beforeInvalid = JSON.stringify(store.getState().save);
  const invalid = store.update((draft) => {
    draft.progression.unit_stars.unit_daodun = 6;
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid_mutation");
  assert.equal(JSON.stringify(store.getState().save), beforeInvalid);

  const cleared = store.clear(true);
  assert.equal(cleared.ok, true);
  assert.deepEqual(store.getState().save.progression, {
    unit_stars: {},
    general_stars: {},
    tokens: 0,
  });
});


test("G-02 save v2 migrates to v4 with the canonical six-unit pool and keeps earlier defaults", () => {
  const legacy = createDefaultSave({
    playerId: "local_v2_pool",
    nickname: "旧池0001",
    random: sequenceRandom(82),
  });
  legacy.save_version = 2;
  delete legacy.loadout.unit_pool;
  legacy.meta.wins = 2;
  const raw = buildRawEnvelope({
    configVersion: "2.1.1",
    generation: 3,
    data: legacy,
  });
  const inspected = inspectRawSave(raw);
  assert.equal(inspected.state, "valid");
  assert.equal(inspected.migratedFrom, 2);
  assert.equal(inspected.envelope.data.save_version, SAVE_SCHEMA_VERSION);
  assert.deepEqual(inspected.envelope.data.loadout.unit_pool, SAVE_DEFAULT_UNIT_POOL);
  assert.equal(inspected.envelope.data.meta.wins, 2);

  const fake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: raw },
  });
  const store = createSaveStore(fake, createOptions());
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.status, "migrated");
  assert.equal(loaded.value.save.loadout.unit_pool.length, 6);
  const migrated = inspectRawSave(storageRaw(fake, "b"));
  assert.equal(migrated.state, "valid");
  assert.equal(migrated.envelope.data.save_version, SAVE_SCHEMA_VERSION);
  assert.equal(migrated.envelope.generation, 4);
});

test("G-02 new save validates unit_pool bounds, duplicates, enabled ids and persists round trips", () => {
  assert.equal(SAVE_UNIT_POOL_MIN, 6);
  assert.equal(SAVE_UNIT_POOL_MAX, 6);
  const base = createDefaultSave({
    playerId: "local_pool_bounds",
    nickname: "池子0001",
    random: sequenceRandom(83),
  });
  const validSix = SAVE_ENABLED_UNIT_IDS.slice(0, 6);
  base.loadout.unit_pool = [...validSix];
  assert.doesNotThrow(() => validateSaveData(base));

  const invalidPools = [
    SAVE_ENABLED_UNIT_IDS.slice(0, 5),
    SAVE_ENABLED_UNIT_IDS.slice(0, 7),
    [validSix[0], validSix[1], validSix[0], validSix[3], validSix[4], validSix[5]],
    [validSix[0], validSix[1], "unit_unknown", validSix[3], validSix[4], validSix[5]],
    "unit_daodun",
    [validSix[0], validSix[1], 123, validSix[3], validSix[4], validSix[5]],
  ];
  for (const pool of invalidPools) {
    const candidate = cloneSaveData(base);
    candidate.loadout.unit_pool = pool;
    assert.throws(() => validateSaveData(candidate));
  }

  const fake = createLocalPlatform();
  const store = createSaveStore(fake, createOptions());
  assert.equal(store.load().ok, true);
  const updated = store.update((draft) => {
    draft.loadout.unit_pool = [
      "unit_daodun",
      "unit_changqiang",
      "unit_gongbing",
      "unit_qibing",
      "unit_zhongdun",
      "unit_jibing",
    ];
  });
  assert.equal(updated.ok, true);
  const beforeInvalid = JSON.stringify(store.getState().save);
  const invalid = store.update((draft) => {
    draft.loadout.unit_pool = ["unit_daodun", "unit_changqiang", "unit_gongbing", "unit_qibing", "unit_jibing"];
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid_mutation");
  assert.equal(JSON.stringify(store.getState().save), beforeInvalid);

  const reloaded = createSaveStore(fake, createOptions()).load();
  assert.equal(reloaded.ok, true);
  assert.deepEqual(reloaded.value.save.loadout.unit_pool, [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ]);
  const cleared = store.clear(true);
  assert.equal(cleared.ok, true);
  assert.deepEqual(cleared.value.save.loadout.unit_pool, SAVE_DEFAULT_UNIT_POOL);
});
