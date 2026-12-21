import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  TUTORIAL_COMPLETED_HINT,
  TUTORIAL_COMPLETED_TITLE,
  TUTORIAL_GOLD_START,
  TUTORIAL_LOCK_LABEL,
  TUTORIAL_PAGE_ID,
  TUTORIAL_PAUSE_LABEL,
  TUTORIAL_REPLAY_PAUSE_LABEL,
  TUTORIAL_REPLAY_SKIP_CONFIRM,
  TUTORIAL_REPLAY_SKIP_CONTINUE,
  TUTORIAL_REPLAY_SKIP_HINT,
  TUTORIAL_REPLAY_SKIP_TITLE,
  TUTORIAL_RETRY_NOTICE,
  TUTORIAL_SCREEN_ID,
  TUTORIAL_SKIP_LABEL,
  TUTORIAL_STATE_IDS,
  TUTORIAL_STEPS,
  TUTORIAL_TOTAL_STEPS,
  createTutorial,
} from "../src/core/tutorial/index.ts";
import { createMetaCatalog, createMetaService } from "../src/core/meta/index.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  TUTORIAL_ACTION_HEIGHT,
  TUTORIAL_RECRUIT_LABEL,
  TUTORIAL_TAP_HINT_LABEL,
  computeTutorialLayout,
  createTutorialPage,
  drawTutorial,
  hitTestTutorial,
  openTutorialPage,
} from "../src/view/pages/tutorial.ts";
import { createTheme, token } from "../src/view/ui/tokens.ts";
import { hexCellCenterInStage } from "../src/view/pages/prep.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.1";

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

function highlighted(tut) {
  return tut.getState().barracks.filter((card) => card.highlighted);
}

function tutorialTokenScreenPoint(layout, state, entry) {
  const fromLocal = hexCellCenterInStage(entry.col, entry.row);
  const from = {
    x: layout.stageRect.x + fromLocal.x * layout.stageScale,
    y: layout.stageRect.y + fromLocal.y * layout.stageScale,
  };
  if (entry.nextCol === null || entry.nextRow === null) return from;
  const progress = Math.max(
    0,
    Math.min(
      1,
      (entry.hexProgress + state.tickFraction * entry.progressPerTick) / 1000,
    ),
  );
  const toLocal = hexCellCenterInStage(entry.nextCol, entry.nextRow);
  const to = {
    x: layout.stageRect.x + toLocal.x * layout.stageScale,
    y: layout.stageRect.y + toLocal.y * layout.stageScale,
  };
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
  };
}

function advanceUntil(tut, predicate, limit = 500, stepMs = 100) {
  let guard = 0;
  while (!predicate(tut.getState()) && guard < limit) {
    tut.update(stepMs);
    guard += 1;
  }
  assert.ok(guard < limit, "tutorial did not reach expected state within guard");
  return tut.getState();
}

function playStep1(tut) {
  const state = tut.getState();
  assert.equal(state.step, 1);
  const card = highlighted(tut)[0];
  assert.ok(card, "step 1 highlights 刀");
  const result = tut.clickCard(card.slotIndex);
  assert.equal(result.ok, true);
  assert.equal(tut.getState().step, 1, "step 1 waits for movement before advancing");
  advanceUntil(tut, (s) => s.step === 2);
}

function playStep2(tut) {
  const state = tut.getState();
  assert.equal(state.step, 2);
  const card = highlighted(tut)[0];
  assert.ok(card, "step 2 highlights 农");
  assert.equal(card.glyph, "农");
  const result = tut.clickCard(card.slotIndex);
  assert.equal(result.ok, true);
  const next = tut.getState();
  assert.equal(next.step, 3);
  assert.ok(next.farmSlots.some((slot) => slot.occupied));
  assert.ok(next.farmSlots.some((slot) => slot.state === "tilling" && slot.progress > 0));
}

function playStep3(tut) {
  const state = tut.getState();
  assert.equal(state.step, 3);
  const cards = highlighted(tut);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].glyph, "关羽");
  assert.equal(cards[0].kind, "general");
  const result = tut.clickCard(cards[0].slotIndex);
  assert.equal(result.ok, true);
  const next = tut.getState();
  assert.equal(next.step, 4);
  assert.deepEqual(
    next.barracks.map((card) => card.glyph),
    ["刀", "刀", "弓"],
  );
}

function playStep4Deploy(tut) {
  for (let count = 0; count < 3; count += 1) {
    const cards = highlighted(tut);
    assert.ok(cards.length >= 1, "step 4 highlights remaining unit cards");
    const result = tut.clickCard(cards[0].slotIndex);
    assert.equal(result.ok, true);
    assert.equal(tut.getState().step, 4, "step 4 waits for all units and radius");
  }
  assert.equal(tut.getState().barracks.length, 0);
}

function advanceToStep5(tut) {
  advanceUntil(tut, (s) => s.step === 5, 500);
  const state = tut.getState();
  assert.equal(state.enemySpawned, false);
  assert.equal(state.enemyCount, 0);
  return state;
}

function advanceToStep6(tut) {
  assert.equal(tut.getState().step, 5);
  assert.equal(tut.getState().lockRequested, false);
  const result = tut.clickLock();
  assert.equal(result.ok, true);
  assert.equal(tut.getState().lockRequested, true);
  advanceUntil(tut, (s) => s.step === 6, 300);
  return tut.getState();
}

function completeTutorial(tut) {
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  advanceToStep6(tut);
  return advanceUntil(tut, (s) => s.completed, 600);
}

test("B-16 core config: 6 fixed steps, script order, gold 24, forced copy and state ids", () => {
  assert.equal(TUTORIAL_TOTAL_STEPS, 6);
  assert.equal(TUTORIAL_GOLD_START, 24);
  assert.equal(TUTORIAL_PAGE_ID, "SCR-11");
  assert.equal(TUTORIAL_SCREEN_ID, "SCR-11");
  assert.deepEqual(
    TUTORIAL_STEPS.map((step) => step.scriptGlyphs),
    [["刀"], ["农"], ["关", "羽"], ["刀", "刀", "弓"], [], []],
  );
  assert.deepEqual(
    TUTORIAL_STEPS.map((step) => step.step),
    [1, 2, 3, 4, 5, 6],
  );
  assert.ok(TUTORIAL_STEPS[0].banner.includes("单击「刀」"));
  assert.ok(TUTORIAL_STEPS[4].banner.includes("锁定本回合"));
  assert.ok(TUTORIAL_STEPS[5].banner.includes("敌墙"));
  assert.equal(TUTORIAL_STATE_IDS.step1, "SCR11-TU01");
  assert.equal(TUTORIAL_STATE_IDS.replaySkip, "SCR11-TU03");
  assert.equal(TUTORIAL_STATE_IDS.completed, "SCR11-TU04");
  assert.equal(TUTORIAL_STATE_IDS.paused, "SCR11-TU05");

  const tut = createTutorial({ tables });
  const state = tut.getState();
  assert.equal(state.stateId, "SCR11-TU01");
  assert.equal(state.mode, "forced");
  assert.equal(state.forced, true);
  assert.equal(state.allowSkip, false);
  assert.equal(state.step, 1);
  assert.equal(state.topChip, "教学 1/6 · 强制");
  assert.ok(state.banner.startsWith("首局强制 · 步骤 1/6："));
  assert.equal(state.gold, TUTORIAL_GOLD_START);
  assert.equal(state.foodUsed, 0);
  assert.equal(state.foodCapacity, 24);
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["刀"]);
  assert.equal(state.barracks[0].highlighted, true);
  assert.equal(state.highlight, "cards");
  assert.equal(state.enemySpawned, false);
  assert.equal(state.enemyCount, 0);
  assert.deepEqual(state.completedSteps, []);
  assert.equal(state.stats.fragmentsEarned, 0);
  assert.equal(state.stats.firstWinConsumed, false);
  assert.equal(state.stats.statsRecorded, false);
  assert.equal(state.stats.externalResourcesConsumed, false);
});

test("TC-TUT-01 full 6-step scripted flow: each step completes before advancing", () => {
  const progressed = [];
  const events = [];
  const tut = createTutorial({
    tables,
    onStepComplete: (step) => progressed.push(step),
    onEvent: (event) => events.push(event.type),
  });

  // Step 1: deploy 刀, wait for entry + >=2 hex advancement.
  const step1Card = highlighted(tut)[0];
  assert.equal(step1Card.glyph, "刀");
  assert.equal(tut.clickCard(step1Card.slotIndex).ok, true);
  assert.equal(tut.getState().step, 1);
  assert.deepEqual(progressed, []);
  assert.equal(tut.update(1000).step, 1, "10 ticks is not yet 2 hex of movement");
  const afterStep1 = advanceUntil(tut, (s) => s.step === 2);
  assert.deepEqual(afterStep1.completedSteps, [1]);
  assert.deepEqual(progressed, [1]);
  assert.equal(afterStep1.gold, TUTORIAL_GOLD_START);
  assert.ok(afterStep1.tokens.some((token) => token.refId === "unit_daodun"));
  assert.equal(afterStep1.enemyCount, 0);

  // Step 2: farmer click completes immediately with tilling progress.
  playStep2(tut);
  assert.deepEqual(tut.getState().completedSteps, [1, 2]);
  assert.equal(tut.getState().foodUsed, 1);
  assert.equal(tut.getState().enemyCount, 0);

  // Step 3: 关+羽 auto-synthesizes into 关羽; click integrated general.
  const before3 = tut.getState();
  assert.equal(before3.step, 3);
  assert.deepEqual(before3.barracks.map((card) => card.glyph), ["关羽"]);
  assert.equal(before3.barracks[0].cardId, "gen_guanyu");
  playStep3(tut);
  assert.deepEqual(tut.getState().completedSteps, [1, 2, 3]);
  assert.equal(tut.getState().foodUsed, 3);
  assert.equal(tut.getState().enemyCount, 0);

  // Step 4: three cards deploy; completion waits for all + formation radius.
  playStep4Deploy(tut);
  assert.equal(tut.getState().completedSteps.includes(4), false);
  assert.equal(tut.getState().enemyCount, 0);
  const step5 = advanceToStep5(tut);
  assert.deepEqual(step5.completedSteps, [1, 2, 3, 4]);
  assert.notEqual(step5.formation.phase, "formed");
  assert.ok(step5.formation.name === null || step5.formation.name === "青龙偃月阵");
  assert.equal(step5.enemyCount, 0);

  // Step 5: no completion and no ticking before lock; then formed + wave.
  tut.update(5000);
  assert.equal(tut.getState().step, 5);
  assert.equal(tut.getState().enemySpawned, false);
  assert.equal(tut.getState().enemyCount, 0);
  const step6 = advanceToStep6(tut);
  assert.deepEqual(step6.completedSteps, [1, 2, 3, 4, 5]);
  assert.equal(step6.formation.active, true);
  assert.equal(step6.formation.phase, "formed");
  assert.ok(step6.formation.label.includes("青龙偃月阵"));
  assert.equal(step6.enemySpawned, true);
  assert.equal(step6.enemyCount, 2);

  // Step 6: wait for wall damage / wall break; finish without rewards.
  const enemyStart = step6.tokens
    .filter((token) => token.side === "enemy")
    .map((token) => `${token.col},${token.row}`);
  const enemyPositions = new Set(enemyStart);
  let guard = 0;
  while (!tut.getState().completed && guard < 600) {
    tut.update(100);
    guard += 1;
    const current = tut.getState();
    for (const token of current.tokens.filter((entry) => entry.side === "enemy")) {
      enemyPositions.add(`${token.col},${token.row}`);
    }
  }
  const final = tut.getState();
  assert.equal(final.completed, true);
  assert.equal(final.step, 6);
  assert.deepEqual(final.completedSteps, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(progressed, [1, 2, 3, 4, 5, 6]);
  assert.equal(final.stateId, "SCR11-TU04");
  assert.ok(final.banner.includes(TUTORIAL_COMPLETED_TITLE));
  assert.ok(final.banner.includes("不消耗局外资源"));
  assert.ok(final.walls.enemy.hp < 5000);
  assert.ok(enemyPositions.size > 1, "enemy wave advances after spawn");
  assert.deepEqual(final.stats, {
    fragmentsEarned: 0,
    rewardsEarned: 0,
    firstWinConsumed: false,
    statsRecorded: false,
    externalResourcesConsumed: false,
  });
  assert.ok(events.includes("completed"));
  assert.equal(events.filter((type) => type === "completed").length, 1);
  assert.equal(events.filter((type) => type === "enemy_wave_spawned").length, 1);
  assert.ok(final.gold <= TUTORIAL_GOLD_START);
});

test("TC-TUT-02 tutorial wave: no enemy in steps 1-4; 2 daodun after step 5 formation", () => {
  const tut = createTutorial({ tables });
  const events = [];
  // Recreate with recorder to assert exact ordering.
  const recorded = [];
  const tut2 = createTutorial({
    tables,
    onEvent: (event) => recorded.push(event),
  });
  void tut;

  playStep1(tut2);
  assert.equal(tut2.getState().enemySpawned, false);
  assert.equal(tut2.getState().enemyCount, 0);
  playStep2(tut2);
  assert.equal(tut2.getState().enemySpawned, false);
  assert.equal(tut2.getState().enemyCount, 0);
  playStep3(tut2);
  assert.equal(tut2.getState().enemySpawned, false);
  assert.equal(tut2.getState().enemyCount, 0);
  playStep4Deploy(tut2);
  let guard = 0;
  while (tut2.getState().step === 4 && guard < 500) {
    tut2.update(100);
    guard += 1;
    assert.equal(tut2.getState().enemySpawned, false);
    assert.equal(tut2.getState().enemyCount, 0);
  }
  assert.equal(tut2.getState().step, 5);
  assert.equal(tut2.getState().enemySpawned, false);
  assert.equal(tut2.getState().enemyCount, 0);

  const locked = tut2.clickLock();
  assert.equal(locked.ok, true);
  let sawPlacing = false;
  guard = 0;
  while (tut2.getState().step === 5 && guard < 300) {
    const before = tut2.getState();
    if (before.formation.phase === "placing") sawPlacing = true;
    assert.equal(before.enemySpawned, false);
    assert.equal(before.enemyCount, 0);
    tut2.update(100);
    guard += 1;
  }
  assert.ok(sawPlacing, "placing phase was observable before formed");
  const after = tut2.getState();
  assert.equal(after.step, 6);
  assert.equal(after.enemySpawned, true);
  assert.equal(after.enemyCount, 2);
  const enemies = after.tokens.filter((token) => token.side === "enemy");
  assert.equal(enemies.length, 2);
  assert.ok(enemies.every((token) => token.refId === "unit_daodun"));
  assert.deepEqual(
    enemies.map((token) => `${token.col},${token.row}`).sort(),
    ["11,4", "8,4"],
  );

  const spawnIndex = recorded.findIndex(
    (event) => event.type === "enemy_wave_spawned",
  );
  const step5Index = recorded.findIndex(
    (event) => event.type === "step_completed" && event.step === 5,
  );
  const step4Index = recorded.findIndex(
    (event) => event.type === "step_completed" && event.step === 4,
  );
  assert.ok(step4Index >= 0 && step5Index > step4Index && spawnIndex === step5Index + 1);
  assert.equal(recorded[spawnIndex].count, 2);
  assert.equal(recorded[spawnIndex].step, 5);

  // Enemy wave advances before tutorial finishes.
  const startCells = new Map(enemies.map((token) => [token.id, `${token.col},${token.row}`]));
  let moved = false;
  guard = 0;
  while (!tut2.getState().completed && guard < 600) {
    tut2.update(100);
    guard += 1;
    for (const token of tut2.getState().tokens.filter((entry) => entry.side === "enemy")) {
      if (startCells.get(token.id) !== `${token.col},${token.row}`) moved = true;
    }
  }
  assert.equal(tut2.getState().completed, true);
  assert.ok(moved, "enemy wave advances toward ally side");
});

test("TC-TUT-03 wrong action retries only current step without normal progress or rewards", () => {
  const steps = [];
  const events = [];
  const tut = createTutorial({
    tables,
    onStepComplete: (step) => steps.push(step),
    onEvent: (event) => events.push(event),
  });
  const firstWrong = tut.clickRecruit();
  assert.equal(firstWrong.ok, false);
  assert.equal(firstWrong.code, "WRONG_ACTION_RETRY");
  let state = tut.getState();
  assert.equal(state.step, 1);
  assert.equal(state.retries, 1);
  assert.deepEqual(state.completedSteps, []);
  assert.deepEqual(steps, []);
  assert.equal(state.notice.tone, "warning");
  assert.equal(state.notice.text, TUTORIAL_RETRY_NOTICE);
  assert.equal(state.gold, TUTORIAL_GOLD_START);
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["刀"]);
  assert.equal(state.barracks[0].highlighted, true);
  assert.equal(state.tokens.length, 0);
  assert.equal(state.stats.fragmentsEarned, 0);
  assert.ok(events.some((event) => event.type === "retry"));

  // Deploy and finish step 1, then trigger wrong action in step 2.
  playStep1(tut);
  assert.deepEqual(steps, [1]);
  const step2Snapshot = tut.getState();
  assert.equal(step2Snapshot.step, 2);
  assert.equal(tut.clickLock().ok, false, "lock is wrong outside step 5");
  state = tut.getState();
  assert.equal(state.step, 2);
  assert.equal(state.retries, 2);
  assert.deepEqual(state.completedSteps, [1]);
  assert.deepEqual(steps, [1]);
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["农"]);
  assert.ok(state.farmSlots.every((slot) => slot.occupied === false));
  assert.equal(state.gold, TUTORIAL_GOLD_START);

  // Long-press swap is also a wrong action and does not spend gold or progress.
  assert.equal(tut.longPressSwap(0).ok, false);
  state = tut.getState();
  assert.equal(state.step, 2);
  assert.equal(state.retries, 3);
  assert.deepEqual(state.completedSteps, [1]);
  assert.equal(state.gold, TUTORIAL_GOLD_START);
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["农"]);

  playStep2(tut);
  assert.deepEqual(steps, [1, 2]);
  assert.equal(tut.clickFarmSlot(0).ok, false);
  state = tut.getState();
  assert.equal(state.step, 3);
  assert.equal(state.retries, 4);
  assert.deepEqual(state.completedSteps, [1, 2]);
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["关羽"]);

  // Continue from step 3 through completion; retries did not change progress.
  playStep3(tut);
  playStep4Deploy(tut);
  // Partial step 4 wrong action resets only step 4 (tested in separate flow below).
  advanceToStep5(tut);
  advanceToStep6(tut);
  const final = advanceUntil(tut, (s) => s.completed, 600);
  assert.deepEqual(final.completedSteps, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6]);
  assert.equal(final.stats.fragmentsEarned, 0);
  assert.equal(final.stats.firstWinConsumed, false);
  assert.equal(final.stats.statsRecorded, false);
});

test("wrong action during partial step 4 restores current-step cards and keeps completed steps", () => {
  const steps = [];
  const tut = createTutorial({ tables, onStepComplete: (step) => steps.push(step) });
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  assert.deepEqual(steps, [1, 2, 3]);
  const firstCard = highlighted(tut)[0];
  assert.equal(tut.clickCard(firstCard.slotIndex).ok, true);
  assert.equal(tut.getState().barracks.length, 2);
  assert.equal(tut.clickRecruit().ok, false);
  const afterRetry = tut.getState();
  assert.equal(afterRetry.step, 4);
  assert.deepEqual(afterRetry.completedSteps, [1, 2, 3]);
  assert.deepEqual(steps, [1, 2, 3]);
  assert.deepEqual(afterRetry.barracks.map((card) => card.glyph), ["刀", "刀", "弓"]);
  assert.equal(afterRetry.gold, TUTORIAL_GOLD_START);
  assert.equal(afterRetry.notice.text, TUTORIAL_RETRY_NOTICE);
  // The partially deployed step-4 unit is removed; only previous steps remain.
  assert.equal(afterRetry.tokens.filter((token) => token.refId === "unit_daodun").length, 1);
  assert.ok(steps.length === 3);
});

test("tutorial progress persists to local save; retry and replay skip never write ordinary progress", async () => {
  const platform = createLocalPlatform();
  const store = createSaveStore(platform, { configVersion: CONFIG_VERSION });
  assert.equal(store.load().ok, true);
  const catalog = createMetaCatalog(tables);
  const meta = createMetaService({ store, platform, catalog });
  const persisted = [];
  const errors = [];
  const tut = createTutorial({
    tables,
    onStepComplete(step) {
      persisted.push(step);
      const saved = meta.completeTeachingStep(step);
      if (!saved.ok) errors.push(saved.message);
    },
  });
  playStep1(tut);
  assert.deepEqual(
    store.getState().save.teaching.completed_steps,
    [1],
  );
  assert.equal(store.getState().save.teaching.completed, false);
  // Wrong action at step 2 must not write progress.
  assert.equal(tut.clickRecruit().ok, false);
  assert.deepEqual(
    store.getState().save.teaching.completed_steps,
    [1],
  );
  assert.deepEqual(persisted, [1]);

  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  advanceToStep6(tut);
  advanceUntil(tut, (s) => s.completed, 600);
  assert.deepEqual(errors, []);
  assert.deepEqual(persisted, [1, 2, 3, 4, 5, 6]);
  const save = store.getState().save;
  assert.deepEqual(save.teaching.completed_steps, [1, 2, 3, 4, 5, 6]);
  assert.equal(save.teaching.completed, true);
  assert.equal(save.meta.matches_played, 0);
  assert.equal(save.meta.wins, 0);
  assert.equal(save.flags.first_win_rewarded, false);
  assert.deepEqual(save.fragments, {});
  assert.equal(meta.getTeachingProgress().completed, true);

  // Fresh save: replay skip never persists progress or awards fragments.
  const platform2 = createLocalPlatform();
  const store2 = createSaveStore(platform2, { configVersion: CONFIG_VERSION });
  assert.equal(store2.load().ok, true);
  const meta2 = createMetaService({
    store: store2,
    platform: platform2,
    catalog,
  });
  const skippedSteps = [];
  const replay = createTutorial({
    tables,
    mode: "replay",
    onStepComplete: (step) => skippedSteps.push(step),
    onEvent: (event) => {
      if (event.type === "step_completed") {
        meta2.completeTeachingStep(event.step);
      }
    },
  });
  const prompt = replay.requestSkip();
  assert.equal(prompt.ok, true);
  assert.equal(replay.getState().skipPromptOpen, true);
  assert.equal(replay.getState().stateId, "SCR11-TU03");
  assert.equal(replay.cancelSkip().ok, true);
  assert.equal(replay.getState().skipPromptOpen, false);
  assert.equal(replay.getState().stateId, "SCR11-TU01");
  assert.equal(replay.requestSkip().ok, true);
  assert.equal(replay.confirmSkip().ok, true);
  const skipped = replay.getState();
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.completed, false);
  assert.deepEqual(skipped.completedSteps, []);
  assert.deepEqual(skippedSteps, []);
  assert.equal(store2.getState().save.teaching.completed, false);
  assert.deepEqual(store2.getState().save.teaching.completed_steps, []);
  assert.deepEqual(store2.getState().save.fragments, {});
});

test("forced pause and replay skip/boundaries; replay can complete without forced prefix", () => {
  const tut = createTutorial({ tables });
  const events = [];
  const pausedTut = createTutorial({
    tables,
    onEvent: (event) => events.push(event),
  });
  const skip = pausedTut.requestSkip();
  assert.equal(skip.ok, false);
  assert.equal(skip.code, "SKIP_NOT_ALLOWED");
  assert.equal(pausedTut.getState().skipPromptOpen, false);
  const pause = pausedTut.pause();
  assert.equal(pause.ok, true);
  assert.equal(pausedTut.getState().step, 1);
  assert.ok(events.some((event) => event.type === "paused"));
  assert.equal(pausedTut.getState().allowSkip, false);
  void tut;

  const replay = createTutorial({ tables, mode: "replay" });
  const state = replay.getState();
  assert.equal(state.mode, "replay");
  assert.equal(state.forced, false);
  assert.equal(state.allowSkip, true);
  assert.equal(state.topChip, "教学 1/6 · 重看");
  assert.ok(!state.banner.startsWith("首局强制 · "));
  assert.ok(state.banner.includes("步骤 1/6："));
  const completed = completeTutorial(replay);
  assert.equal(completed.completed, true);
  assert.equal(completed.completedSteps.length, 6);
  assert.equal(completed.allowSkip, false);
  assert.equal(completed.stats.fragmentsEarned, 0);
});

test("resume from saved completed steps reconstructs prefix and reports only new steps", () => {
  const steps = [];
  const tut = createTutorial({
    tables,
    initialCompletedSteps: [1, 2],
    onStepComplete: (step) => steps.push(step),
  });
  const state = tut.getState();
  assert.equal(state.step, 3);
  assert.deepEqual(state.completedSteps, [1, 2]);
  assert.deepEqual(steps, []);
  assert.equal(state.topChip, "教学 3/6 · 强制");
  assert.deepEqual(state.barracks.map((card) => card.glyph), ["关羽"]);
  assert.ok(state.farmSlots.some((slot) => slot.occupied));
  assert.equal(state.enemySpawned, false);

  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  advanceToStep6(tut);
  const final = advanceUntil(tut, (s) => s.completed, 600);
  assert.deepEqual(final.completedSteps, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(steps, [3, 4, 5, 6]);

  // Non-contiguous saved progress falls back to contiguous prefix.
  const normalized = createTutorial({
    tables,
    initialCompletedSteps: [1, 3, 4],
  });
  assert.equal(normalized.getState().step, 2);
  assert.deepEqual(normalized.getState().completedSteps, [1]);
  // All six completed steps in forced mode shows completion overlay only.
  const allDone = createTutorial({
    tables,
    initialCompletedSteps: [1, 2, 3, 4, 5, 6],
  });
  assert.equal(allDone.getState().completed, true);
  assert.equal(allDone.getState().completedOverlay, true);
  assert.equal(allDone.getState().step, 6);
});

function createRecordingContext() {
  const ops = [];
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
      };
      if (op === "fillText") {
        entry.text = String(args[0]);
        entry.font = this.font;
      }
      ops.push(entry);
    };
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    stroke: make("stroke"),
    fill: make("fill"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderPage(page, theme = createTheme(), now = 0) {
  const { context, ops } = createRecordingContext();
  page.render({
    context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
  return {
    texts: ops.filter((entry) => entry.op === "fillText").map((entry) => entry.text),
    ops,
  };
}

function tapInput(x, y, timestamp = 0) {
  return {
    type: "tap",
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp,
    durationMs: 0,
  };
}

function centerOf(target) {
  return {
    x: target.x + target.width / 2,
    y: target.y + target.height / 2,
  };
}

test("B-16 page layout: 20x30 stage, capsule avoidance, 88px targets, safe areas and text styles", () => {
  const matrices = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true },
  ];
  for (const preferences of matrices) {
    const theme = createTheme(preferences);
    const tut = createTutorial({ tables });
    const snapshot = tut.getState();
    for (const insets of [
      { safeTop: 0, safeBottom: 0 },
      { safeTop: 44, safeBottom: 34 },
      { safeTop: 80, safeBottom: 68 },
    ]) {
      const layout = computeTutorialLayout(theme, snapshot, insets);
      assert.equal(layout.screenId, "SCR-11");
      assert.equal(layout.stateId, "SCR11-TU01");
      assert.equal(layout.topBarRect.y, insets.safeTop);
      assert.equal(layout.topBarRect.height, 88);
      const contentRight = LOGICAL_WIDTH - 16;
      assert.ok(
        layout.chipRect.x + layout.chipRect.width <=
          layout.actionHitRect.x - 4,
      );
      assert.equal(
        layout.actionHitRect.x + layout.actionHitRect.width,
        contentRight,
      );
      assert.ok(layout.actionHitRect.height >= 88);
      assert.ok(layout.chipRect.height >= 44);
      assert.ok(layout.resourceX + 120 <= layout.actionHitRect.x);
      assert.ok(layout.fieldRect.y >= layout.topBarRect.y + 88);
      assert.ok(layout.opsRect.y + layout.opsRect.height <= LOGICAL_HEIGHT);
      assert.ok(layout.stageRect.x >= layout.fieldRect.x);
      assert.ok(layout.stageRect.y >= layout.fieldRect.y);
      assert.ok(layout.stageRect.x + layout.stageRect.width <= LOGICAL_WIDTH);
      assert.ok(layout.stageRect.y + layout.stageRect.height <= layout.fieldRect.y + layout.fieldRect.height);
      assert.ok(layout.farmRect.height === 100);
      assert.equal(layout.farmSlotRects.length, 4);
      assert.ok(layout.recruitButtonRect.height === TUTORIAL_ACTION_HEIGHT);
      assert.ok(layout.cardRects.length === 6);
      assert.ok(layout.bannerRect.x >= layout.fieldRect.x);
      assert.ok(layout.bannerRect.x + layout.bannerRect.width <= LOGICAL_WIDTH);
      assert.ok(layout.noticeRect === null);
    }
  }

  // Step 5/6 layout uses the compact ops panel and highlights lock.
  const tut = createTutorial({ tables });
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  const step5State = tut.getState();
  const step5Layout = computeTutorialLayout(createTheme(), step5State);
  assert.ok(step5Layout.opsHeight < 308);
  assert.equal(step5Layout.lockButtonRect.height, 88);
  assert.ok(step5Layout.lockButtonRect.x >= 0);
  assert.ok(step5Layout.lockButtonRect.y + step5Layout.lockButtonRect.height <= LOGICAL_HEIGHT);
  const lockPoint = centerOf(step5Layout.lockButtonRect);
  assert.deepEqual(hitTestTutorial(step5Layout, lockPoint.x, lockPoint.y), {
    type: "lock",
  });
  const actionPoint = centerOf(step5Layout.actionHitRect);
  assert.deepEqual(hitTestTutorial(step5Layout, actionPoint.x, actionPoint.y), {
    type: "action",
  });

  // Step 1 hit targets: highlighted card, empty card ignored by page input, recruit, farm, action.
  const first = computeTutorialLayout(createTheme(), createTutorial({ tables }).getState());
  const cardPoint = centerOf(first.cardRects[0]);
  assert.deepEqual(hitTestTutorial(first, cardPoint.x, cardPoint.y), {
    type: "card",
    slotIndex: 0,
  });
  const emptyPoint = centerOf(first.cardRects[1]);
  assert.deepEqual(hitTestTutorial(first, emptyPoint.x, emptyPoint.y), {
    type: "card",
    slotIndex: 1,
  });
  const recruitPoint = centerOf(first.recruitButtonRect);
  assert.deepEqual(hitTestTutorial(first, recruitPoint.x, recruitPoint.y), {
    type: "recruit",
  });
  const farmPoint = centerOf(first.farmSlotRects[0]);
  assert.deepEqual(hitTestTutorial(first, farmPoint.x, farmPoint.y), {
    type: "farm",
    slotIndex: 0,
  });
  const action = centerOf(first.actionHitRect);
  assert.deepEqual(hitTestTutorial(first, action.x, action.y), {
    type: "action",
  });
});

test("B-16 page renders required copy and handles forced pause, replay skip, completion return", async () => {
  const pageEvents = [];
  const progressed = [];
  const page = createTutorialPage({
    tables,
    mode: "forced",
    theme: createTheme(),
    onStepComplete: (step) => progressed.push(step),
    onPaused: (event) => pageEvents.push(event),
    onCompleted: (event) => pageEvents.push(event),
    onReturnHome: (event) => pageEvents.push(event),
  });
  assert.equal(page.id, "SCR-11");
  const initialRender = renderPage(page);
  assert.ok(initialRender.texts.includes("教学 1/6 · 强制"));
  assert.ok(initialRender.texts.includes(TUTORIAL_PAUSE_LABEL));
  assert.ok(initialRender.texts.includes(TUTORIAL_RECRUIT_LABEL));
  assert.ok(initialRender.texts.includes("4金币"));
  assert.ok(initialRender.texts.some((text) => text.includes("首局强制 · 步骤 1/6")));
  assert.ok(initialRender.texts.includes("刀"));
  assert.ok(initialRender.texts.includes("空田"));
  assert.equal(
    initialRender.texts.some((text) => text.includes("跳过")),
    false,
    "forced mode does not render skip",
  );

  // Wrong action records a silent retry log only; no notice strip is painted.
  const wrongController = page.getController();
  assert.equal(wrongController.clickRecruit().ok, false);
  assert.equal(page.getState().notice.text, TUTORIAL_RETRY_NOTICE);
  const wrongRender = renderPage(page);
  assert.equal(wrongRender.texts.includes(TUTORIAL_RETRY_NOTICE), false);
  assert.equal(wrongRender.texts.some((text) => text.includes("请按提示")), false);

  // Page input: empty slot ignored; highlighted card deploys; pause returns home.
  let state = page.getState();
  let layout = computeTutorialLayout(createTheme(), state, {
    safeTop: 88,
    safeBottom: 32,
  });
  const emptyPoint = centerOf(layout.cardRects[1]);
  assert.equal(page.onInput(tapInput(emptyPoint.x, emptyPoint.y)), false);
  const cardPoint = centerOf(layout.cardRects[0]);
  assert.equal(page.onInput(tapInput(cardPoint.x, cardPoint.y)), true);
  assert.equal(page.getState().step, 1);
  // Advance through page update loop (100ms per update) until step 2.
  let guard = 0;
  while (page.getState().step === 1 && guard < 50) {
    page.update(100, guard * 100);
    guard += 1;
  }
  assert.equal(page.getState().step, 2);
  assert.deepEqual(progressed, [1]);
  state = page.getState();
  layout = computeTutorialLayout(createTheme(), state, {
    safeTop: 88,
    safeBottom: 32,
  });
  const actionPoint = centerOf(layout.actionHitRect);
  assert.equal(page.onInput(tapInput(actionPoint.x, actionPoint.y)), true);
  const paused = page.getState();
  assert.equal(paused.pauseCount, 1);
  assert.equal(paused.step, 2);
  assert.deepEqual(paused.completedSteps, [1]);
  assert.equal(pageEvents.filter((event) => event.paused === true).length, 1);

  // Complete tutorial through page methods and render completion overlay.
  const controller = page.getController();
  playStep2(controller);
  playStep3(controller);
  playStep4Deploy(controller);
  advanceToStep5(controller);
  const step5PageState = page.getState();
  assert.equal(step5PageState.step, 5);
  const step5Layout = computeTutorialLayout(createTheme(), step5PageState);
  const step5Render = renderPage(page);
  assert.ok(step5Render.texts.includes("教学 5/6 · 强制"));
  assert.ok(step5Render.texts.includes(TUTORIAL_LOCK_LABEL));
  assert.ok(step5Render.texts.some((text) => text.includes("本回合 · 步骤 5/6")));
  assert.ok(step5Render.texts.includes("已出战 4 · 关+2 刀+1 弓"));
  const lockPoint = centerOf(step5Layout.lockButtonRect);
  assert.equal(page.onInput(tapInput(lockPoint.x, lockPoint.y)), true);
  assert.equal(page.getState().lockRequested, true);
  guard = 0;
  while (page.getState().step === 5 && guard < 300) {
    page.update(100, guard * 100);
    guard += 1;
  }
  assert.equal(page.getState().step, 6);
  guard = 0;
  while (!page.getState().completed && guard < 600) {
    page.update(100, guard * 100);
    guard += 1;
  }
  state = page.getState();
  assert.equal(state.completed, true);
  assert.equal(state.completedOverlay, true);
  assert.equal(state.stateId, "SCR11-TU04");
  const completedRender = renderPage(page);
  assert.ok(completedRender.texts.includes(TUTORIAL_COMPLETED_TITLE));
  assert.ok(completedRender.texts.includes("返回主界面"));
  assert.ok(
    completedRender.texts.some((text) => text.includes("不消耗局外资源")),
  );
  assert.ok(
    completedRender.texts.includes("普通碎片 0 · 首胜未消耗"),
  );
  assert.equal(pageEvents.filter((event) => event.completed === true).length, 1);
  assert.deepEqual(progressed, [1, 2, 3, 4, 5, 6]);

  layout = computeTutorialLayout(createTheme(), state, {
    safeTop: 88,
    safeBottom: 32,
  });
  const returnPoint = centerOf(layout.completedReturnRect);
  assert.deepEqual(
    hitTestTutorial(layout, returnPoint.x, returnPoint.y),
    { type: "completed-return" },
  );
  assert.equal(page.onInput(tapInput(returnPoint.x, returnPoint.y)), true);
  const returned = page.getState();
  assert.equal(returned.returnHomeCount, 1);
  assert.equal(pageEvents.filter((event) => event.completed === true).length, 2);

  // Replay page: skip prompt overlay with continue/skip, confirmation event.
  const replayEvents = [];
  const replay = createTutorialPage({
    tables,
    mode: "replay",
    theme: createTheme(),
    onSkipConfirmed: (event) => replayEvents.push(event),
  });
  const replayRender = renderPage(replay);
  assert.ok(replayRender.texts.includes("教学 1/6 · 重看"));
  assert.ok(replayRender.texts.includes(TUTORIAL_SKIP_LABEL));
  assert.ok(replayRender.texts.some((text) => text.includes("步骤 1/6")));
  assert.equal(replayRender.texts.some((text) => text.includes("首局强制")), false);
  let replayState = replay.getState();
  let replayLayout = computeTutorialLayout(createTheme(), replayState, {
    safeTop: 88,
    safeBottom: 32,
  });
  const replayAction = centerOf(replayLayout.actionHitRect);
  assert.equal(replay.onInput(tapInput(replayAction.x, replayAction.y)), true);
  replayState = replay.getState();
  assert.equal(replayState.skipPromptOpen, true);
  assert.equal(replayState.stateId, "SCR11-TU03");
  replayLayout = computeTutorialLayout(createTheme(), replayState, {
    safeTop: 88,
    safeBottom: 32,
  });
  assert.deepEqual(
    hitTestTutorial(replayLayout, ...Object.values(centerOf(replayLayout.skipContinueRect))),
    { type: "skip-continue" },
  );
  const skipRender = renderPage(replay);
  assert.ok(skipRender.texts.includes(TUTORIAL_REPLAY_SKIP_TITLE));
  assert.ok(skipRender.texts.includes(TUTORIAL_REPLAY_SKIP_CONTINUE));
  assert.ok(skipRender.texts.includes(TUTORIAL_REPLAY_SKIP_CONFIRM));
  const continuePoint = centerOf(replayLayout.skipContinueRect);
  assert.equal(replay.onInput(tapInput(continuePoint.x, continuePoint.y)), true);
  assert.equal(replay.getState().skipPromptOpen, false);
  assert.equal(replay.getState().stateId, "SCR11-TU01");
  assert.equal(replay.getState().completed, false);
  assert.equal(replayEvents.length, 0);
  // Request skip again and confirm.
  replay.requestAction();
  replayState = replay.getState();
  assert.equal(replayState.skipPromptOpen, true);
  replayLayout = computeTutorialLayout(createTheme(), replayState, {
    safeTop: 88,
    safeBottom: 32,
  });
  const confirmPoint = centerOf(replayLayout.skipConfirmRect);
  assert.equal(replay.onInput(tapInput(confirmPoint.x, confirmPoint.y)), true);
  const skipped = replay.getState();
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.completed, false);
  assert.deepEqual(skipped.completedSteps, []);
  assert.equal(replayEvents.length, 1);
  assert.equal(replayEvents[0].skipped, true);

  // System back on forced pauses; on replay exits.
  const forcedBack = createTutorialPage({ tables, mode: "forced" });
  assert.equal(forcedBack.handleBack(), true);
  assert.equal(forcedBack.getState().pauseCount, 1);
  const replayBack = createTutorialPage({ tables, mode: "replay" });
  assert.equal(replayBack.handleBack(), true);
  assert.equal(replayBack.getState().exitCount, 1);
});

test("F-10 tutorial replay pause: visible pause button, 88 hit, progress kept, forced unchanged", () => {
  const pausedEvents = [];
  const replay = createTutorialPage({
    tables,
    mode: "replay",
    theme: createTheme(),
    onPaused: (event) => pausedEvents.push(event),
  });
  const rendered = renderPage(replay);
  assert.ok(rendered.texts.includes(TUTORIAL_REPLAY_PAUSE_LABEL));
  assert.ok(rendered.texts.includes(TUTORIAL_SKIP_LABEL));

  for (const preferences of [{}, { largeText: true }, { highContrast: true }]) {
    const layout = computeTutorialLayout(createTheme(preferences), replay.getState(), {
      safeTop: 88,
      safeBottom: 32,
    });
    assert.ok(layout.pauseButtonRect !== null);
    assert.ok(layout.pauseHitRect !== null);
    assert.ok(layout.pauseHitRect.width >= 88);
    assert.ok(layout.pauseHitRect.height >= 88);
    assert.ok(
      layout.pauseHitRect.x + layout.pauseHitRect.width <= layout.actionHitRect.x,
      "pause hit and skip hit never overlap",
    );
    assert.ok(
      layout.pauseButtonRect.x >= layout.chipRect.x + layout.chipRect.width,
      "pause button never overlaps chip",
    );
    const pause = centerOf(layout.pauseHitRect);
    assert.deepEqual(hitTestTutorial(layout, pause.x, pause.y), { type: "pause" });
  }

  // Advance replay to step 2, then pause: step and completed progress remain.
  const controller = replay.getController();
  const layout = computeTutorialLayout(createTheme(), replay.getState(), {
    safeTop: 88,
    safeBottom: 32,
  });
  const cardPoint = centerOf(layout.cardRects[0]);
  assert.equal(replay.onInput(tapInput(cardPoint.x, cardPoint.y)), true);
  let guard = 0;
  while (replay.getState().step === 1 && guard < 60) {
    replay.update(100, guard * 100);
    guard += 1;
  }
  assert.equal(replay.getState().step, 2);
  const progressBefore = [...replay.getState().completedSteps];
  const nextLayout = computeTutorialLayout(createTheme(), replay.getState(), {
    safeTop: 88,
    safeBottom: 32,
  });
  const pausePoint = centerOf(nextLayout.pauseHitRect);
  assert.equal(replay.onInput(tapInput(pausePoint.x, pausePoint.y)), true);
  const paused = replay.getState();
  assert.equal(paused.pauseCount, 1);
  assert.equal(paused.lastAction, "pause");
  assert.equal(paused.step, 2);
  assert.deepEqual(paused.completedSteps, progressBefore);
  assert.equal(pausedEvents.length, 1);
  assert.equal(pausedEvents[0].paused, true);
  assert.equal(pausedEvents[0].mode, "replay");
  assert.equal(pausedEvents[0].step, 2);
  void controller;

  // Forced mode keeps its single "暂停教学" action and no separate pause button.
  const forced = createTutorialPage({ tables, mode: "forced", theme: createTheme() });
  const forcedLayout = computeTutorialLayout(createTheme(), forced.getState(), {
    safeTop: 88,
    safeBottom: 32,
  });
  assert.equal(forcedLayout.pauseButtonRect, null);
  assert.equal(forcedLayout.pauseHitRect, null);
  assert.equal(forcedLayout.actionLabel, TUTORIAL_PAUSE_LABEL);

  // Core allows replay pause directly and preserves progress.
  const coreReplay = createTutorial({ tables, mode: "replay" });
  const before = coreReplay.getState();
  const pausedResult = coreReplay.pause();
  assert.equal(pausedResult.ok, true);
  assert.equal(pausedResult.action, "pause");
  assert.equal(coreReplay.getState().step, before.step);
  assert.deepEqual(coreReplay.getState().completedSteps, before.completedSteps);
});

test("F-10 all tutorial tokens render HP bars above the figure", () => {
  const theme = createTheme();
  const page = createTutorialPage({ tables, mode: "forced", theme });
  const controller = page.getController();
  const highlightedCard = controller.getState().barracks.find((card) => card.highlighted);
  assert.ok(highlightedCard);
  controller.clickCard(highlightedCard.slotIndex);
  let guard = 0;
  while (page.getState().step === 1 && guard < 60) {
    page.update(100, guard * 100);
    guard += 1;
  }
  const state = page.getState();
  assert.equal(state.step, 2);
  assert.ok(state.tokens.length > 0);
  assert.ok(state.tokens.every((entry) => entry.kind !== "general"));
  const rendered = renderPage(page, theme);
  const layout = computeTutorialLayout(theme, state, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
  });
  const barFills = rendered.ops.filter(
    (op) => op.op === "fillRect" && op.fillStyle === token(theme, "sem/success"),
  );
  assert.ok(barFills.length >= state.tokens.length, "every soldier token draws an HP bar");
  for (const entry of state.tokens) {
    const tokenPoint = tutorialTokenScreenPoint(layout, state, entry);
    const tokenX = tokenPoint.x;
    const tokenY = tokenPoint.y;
    const barWidth = 28 * layout.stageScale;
    const bar = barFills.find(
      (op) =>
        Math.abs(op.args[0] - (tokenX - barWidth / 2)) < 1e-6 &&
        op.args[1] + op.args[3] < tokenY,
    );
    assert.ok(bar, `token ${entry.id} HP bar sits above the token`);
  }
});

test("F-10 tutorial general HP bar is enlarged compared with soldier bars", () => {
  const theme = createTheme();
  const page = createTutorialPage({ tables, mode: "forced", theme });
  const tut = page.getController();
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  const state = page.getState();
  const general = state.tokens.find((entry) => entry.kind === "general");
  const soldier = state.tokens.find((entry) => entry.kind !== "general");
  assert.ok(general && soldier);
  const rendered = renderPage(page, theme);
  const layout = computeTutorialLayout(theme, state, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
  });
  const scale = layout.stageScale;
  const soldierBarHeight = Math.max(3, 5 * scale);
  const generalBarHeight = soldierBarHeight * 1.5;
  assert.ok(generalBarHeight > soldierBarHeight);
  const barFills = rendered.ops.filter(
    (op) => op.op === "fillRect" && op.fillStyle === token(theme, "sem/success"),
  );
  const tokenPoint = tutorialTokenScreenPoint(layout, state, general);
  const tokenX = tokenPoint.x;
  const tokenY = tokenPoint.y;
  const generalBar = barFills.find(
    (op) =>
      Math.abs(op.args[0] - (tokenX - (28 * scale * 1.5) / 2)) < 1e-6 &&
      Math.abs(op.args[3] - generalBarHeight) < 1e-6 &&
      op.args[1] + op.args[3] < tokenY,
  );
  assert.ok(generalBar, "general HP bar is larger and sits above the general token");
});

test("openTutorialPage replaces the AppShell page and exposes controller state", () => {
  const platform = createLocalPlatform();
  const rootPage = { id: "root", render() {} };
  const app = createApp({ platform, root: rootPage });
  const page = openTutorialPage(app, { tables });
  const appState = app.getState();
  assert.equal(appState.currentPageId, "SCR-11");
  assert.equal(page.id, "SCR-11");
  assert.equal(page.getController().getState().step, 1);
  void drawTutorial;
});

test("B-16 static boundaries: no platform/network/save/payment calls in tutorial modules", async () => {
  const sources = await Promise.all([
    readFile(path.join(ROOT, "src", "core", "tutorial", "index.ts"), "utf8"),
    readFile(path.join(ROOT, "src", "view", "pages", "tutorial.ts"), "utf8"),
  ]);
  for (const source of sources) {
    for (const banned of [
      "tt.",
      "wx.",
      "fetch(",
      "WebSocket",
      "requestPayment",
      "createSaveStore",
      "getSideState",
      "getSideResourceState",
      "getSideTechState",
    ]) {
      assert.equal(
        source.includes(banned),
        false,
        `tutorial module must not reference ${banned}`,
      );
    }
  }
  // Core is deterministic: no wall-clock reads or random APIs.
  assert.equal(sources[0].includes("Date.now"), false);
  assert.equal(sources[0].includes("Math.random"), false);
});


test("F-11 tutorial wall bands hug battle window edges and prompt banner is prominent", () => {
  const theme = createTheme();
  const tut = createTutorial({ tables });
  const state = tut.getState();
  const layout = computeTutorialLayout(theme, state);
  assert.equal(layout.enemyWallBandRect.y, layout.stageRect.y);
  assert.equal(
    layout.allyWallBandRect.y + layout.allyWallBandRect.height,
    layout.stageRect.y + layout.stageRect.height,
  );
  assert.ok(layout.bannerFontSize >= 30, "banner prompt is large");
  assert.ok(layout.bannerRect.x >= layout.stageRect.x);
  assert.ok(layout.bannerRect.y >= layout.stageRect.y + layout.enemyWallBandRect.height);
  const rendered = renderPage(createTutorialPage({ tables, mode: "forced", theme }), theme);
  const bannerOp = rendered.ops.find(
    (op) => op.op === "fillText" && op.text.includes("步骤 1/6"),
  );
  assert.ok(bannerOp);
  assert.ok(bannerOp.font.includes("bold"), bannerOp.font);
  const bannerSize = Number(/\d+(?:\.\d+)?px/.exec(bannerOp.font)?.[0]?.replace("px", "") ?? 0);
  assert.ok(bannerSize >= 30, bannerOp.font);
});

test("F-11 tutorial renders clear tap guide for cards and lock button", () => {
  const theme = createTheme();
  const page = createTutorialPage({ tables, mode: "forced", theme });
  const tut = page.getController();
  const step1Render = renderPage(page, theme);
  assert.ok(step1Render.texts.includes(TUTORIAL_TAP_HINT_LABEL));
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  const step5Render = renderPage(page, theme);
  assert.ok(step5Render.texts.includes(TUTORIAL_TAP_HINT_LABEL));
});

test("F-11 tutorial tokens carry continuous movement progress for interpolation", () => {
  const theme = createTheme();
  const page = createTutorialPage({ tables, mode: "forced", theme });
  const tut = page.getController();
  const card = highlighted(tut)[0];
  tut.clickCard(card.slotIndex);
  let sawMoving = false;
  for (let index = 0; index < 30; index += 1) {
    tut.update(50);
    const state = tut.getState();
    const token = state.tokens.find((entry) => entry.refId === "unit_daodun");
    if (
      token &&
      token.nextCol !== null &&
      token.nextRow !== null &&
      token.hexProgress > 0 &&
      state.tickFraction >= 0 &&
      state.tickFraction <= 1
    ) {
      sawMoving = true;
      break;
    }
  }
  assert.equal(sawMoving, true, "tutorial token exposes next cell and progress");
  const state = tut.getState();
  const token = state.tokens.find((entry) => entry.refId === "unit_daodun");
  assert.ok(token && token.nextCol !== null && token.progressPerTick > 0);
  assert.equal(typeof state.tickFraction, "number");
  renderPage(page, theme);
});

test("F-11 tutorial Guan Yu stops after a few steps and later soldiers seek him to form formation", () => {
  const tut = createTutorial({ tables });
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  const entry = { col: 8, row: 27 };
  const cards = highlighted(tut);
  for (const card of cards) {
    assert.equal(tut.clickCard(card.slotIndex).ok, true);
  }
  let maxDistance = 0;
  let guard = 0;
  while (tut.getState().step === 4 && guard < 200) {
    tut.update(100);
    guard += 1;
    const general = tut
      .getState()
      .tokens.find((token) => token.kind === "general");
    if (general) {
      const dq = general.col - entry.col;
      const dr = general.row - entry.row;
      const axialDistance = Math.max(
        Math.abs(dq),
        Math.abs(dr),
        Math.abs(dq + dr),
      );
      maxDistance = Math.max(maxDistance, axialDistance);
    }
  }
  const state = tut.getState();
  assert.equal(state.step, 5);
  assert.ok(guard < 200, "soldiers reach and form with Guan Yu without long chase");
  assert.ok(maxDistance <= 2, `Guan Yu walks only a few steps (max ${maxDistance})`);
  assert.ok(
    state.tokens.some((token) => token.kind === "general") &&
      state.tokens.filter((token) => token.kind === "unit").length >= 4,
  );
});

test("F-12 tutorial holds the formed formation before advancing/ending", () => {
  const tut = createTutorial({ tables });
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4Deploy(tut);
  advanceToStep5(tut);
  tut.clickLock();
  let guard = 0;
  while (tut.getState().formation.phase !== "formed" && guard < 200) {
    tut.update(100);
    guard += 1;
  }
  assert.equal(tut.getState().formation.phase, "formed");
  assert.equal(tut.getState().step, 5);
  const holdTicks = 20;
  for (let index = 0; index < holdTicks - 1; index += 1) {
    tut.update(100);
    assert.equal(tut.getState().step, 5, "formation stays visible during hold");
  }
  tut.update(100);
  assert.equal(tut.getState().step, 6, "tutorial advances after the hold");
  assert.equal(tut.getState().enemySpawned, true);
});
