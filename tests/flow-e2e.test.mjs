import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGameRuntime } from "../src/game/runtime.ts";
import { ok } from "../src/platform/types.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  buildGeneralRows,
  buildLoadoutState,
  createLoadoutCatalog,
  createWorkingLoadout,
  validateLoadout,
} from "../src/core/loadout/index.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";
import { computeSafeAreaInsets } from "../src/view/ui/safe-area.ts";
import {
  SAVE_SLOT_KEYS,
  createDefaultSave,
  sealEnvelope,
  serializeEnvelope,
} from "../src/core/save/index.ts";
import { visiblePrepBarracksSlotMap } from "../src/view/pages/prep.ts";
import {
  BATTLE_PAGE_ID,
  DEX_PAGE_ID,
  HOME_PAGE_ID,
  MATCH_PAGE_ID,
  PREP_MAP_ZOOM_MAX,
  PREP_PAGE_ID,
  REVEAL_PAGE_ID,
  REVEAL_STATE_IDS,
  RESULT_PAGE_ID,
  TECH_CHOICE_PAGE_ID,
  computeConfirmLayout,
  computeDexDetailLayout,
  computeDexLayout,
  computeHomeLayout,
  computeLoadoutLayout,
  getConfirmScene,
  hitTestHome,
  LOADOUT_PAGE_ID,
} from "../src/view/pages/index.ts";
import { getDexDetail } from "../src/core/dex/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.1.4";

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

function createManualScheduler() {
  let nextId = 1;
  const pending = new Map();
  return {
    request(callback) {
      const id = nextId;
      nextId += 1;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    runOnce() {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) {
        callback();
      }
    },
    get pendingCount() {
      return pending.size;
    },
  };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function dexGridLayout(page, theme = createTheme()) {
  const state = page.getState();
  return computeDexLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    view: state.view,
    configError: state.configError,
    highlighted: state.highlight,
    scrollOffset: state.scrollOffset,
    hintTextOverride: state.hintText,
    hintClickable: state.hintClickable,
  });
}

function dexDetailLayout(page, save, theme = createTheme()) {
  const state = page.getState();
  const catalog = page.getCatalog();
  assert.ok(catalog);
  assert.equal(state.modal?.type, "detail");
  const detail = getDexDetail(catalog, save, state.modal.kind, state.modal.id);
  assert.ok(detail);
  return computeDexDetailLayout(theme, detail, {
    logicalHeight: state.safeArea.logicalHeight,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: state.detailScrollOffset,
    starUpgrade: state.starUpgrade,
  });
}

function ensureDexDetailControl(page, save, select, theme = createTheme()) {
  let layout = dexDetailLayout(page, save, theme);
  let target = select(layout);
  assert.ok(target, "expected dex detail control");
  const viewport = layout.viewportRect;
  const point = centerOf(target);
  if (point.y < viewport.y || point.y > viewport.y + viewport.height) {
    const x = viewport.x + viewport.width / 2;
    const y = viewport.y + viewport.height / 2;
    const delta = point.y - y;
    page.onInput({
      type: "start",
      x,
      y,
      screenX: x * 0.5,
      screenY: y * 0.5,
      pointerId: 9,
      timestamp: 0,
      durationMs: 0,
    });
    page.onInput({
      type: "move",
      x,
      y: y - delta,
      screenX: x * 0.5,
      screenY: (y - delta) * 0.5,
      pointerId: 9,
      timestamp: 50,
      durationMs: 50,
    });
    page.onInput({
      type: "end",
      x,
      y: y - delta,
      screenX: x * 0.5,
      screenY: (y - delta) * 0.5,
      pointerId: 9,
      timestamp: 100,
      durationMs: 100,
    });
    layout = dexDetailLayout(page, save, theme);
    target = select(layout);
    assert.ok(target, "expected dex detail control after scroll");
  }
  return target;
}

function touchEvent(x, y, id = 1) {
  return {
    changedTouches: [{ identifier: id, screenX: x, screenY: y }],
  };
}

function createClock() {
  return {
    now: 0,
    advance(ms) {
      this.now += ms;
      return this.now;
    },
  };
}

function createRuntime(options = {}) {
  const platform =
    options.platform ??
    createLocalPlatform({
      initialStorage: options.initialStorage,
    });
  const scheduler = createManualScheduler();
  const clock = createClock();
  const logs = [];
  const errors = [];
  const runtime = createGameRuntime({
    platform,
    resources: { loadAll: async () => ({ failed: [] }) },
    tables,
    configVersion: CONFIG_VERSION,
    now: () => clock.now,
    scheduler,
    matchSeed: options.matchSeed ?? 20261220,
    onLog: (message) => logs.push(message),
    onError: (message) => errors.push(message),
  });
  const tapLogical = (x, y) => {
    const screenX = x * 0.5;
    const screenY = y * 0.5;
    platform.emitTouch("start", touchEvent(screenX, screenY));
    platform.emitTouch("end", touchEvent(screenX, screenY));
  };
  const tapCenter = (rect) => {
    const point = centerOf(rect);
    tapLogical(point.x, point.y);
  };
  const frames = async (totalMs, stepMs = 100) => {
    let elapsed = 0;
    while (elapsed < totalMs) {
      const advance = Math.min(stepMs, totalMs - elapsed);
      clock.advance(advance);
      elapsed += advance;
      scheduler.runOnce();
    }
    await flush();
  };
  return {
    runtime,
    platform,
    scheduler,
    clock,
    logs,
    errors,
    tapLogical,
    tapCenter,
    frames,
  };
}

async function bootAndStartAiMatch(ctx) {
  const { runtime, scheduler, frames } = ctx;
  assert.equal(runtime.boot().ok, true);
  assert.equal(runtime.audioService.getState().unlocked, false);
  scheduler.runOnce();
  await flush();
  scheduler.runOnce();
  await flush();
  await frames(3600, 100);
  assert.equal(runtime.getState().app.currentPageId, HOME_PAGE_ID);
  assert.equal("tutorial" in runtime.getPages(), false);
  assert.equal(runtime.getState().app.overlays.length, 0);
  assert.ok(
    ctx.logs.some((line) => line.includes("boot route=SCR-01")),
    "boot routes directly to SCR-01",
  );
  assert.equal(
    ctx.logs.some((line) => line.includes("SCR-11")),
    false,
    "no tutorial route is entered on first boot",
  );
  const layout = computeHomeLayout(createTheme());
  const aiButton = layout.modeButtons.find((button) => button.id === "ai");
  assert.ok(aiButton);
  ctx.tapCenter(aiButton.visualRect);
  await flush();
  assert.equal(runtime.getState().app.currentPageId, MATCH_PAGE_ID);
  assert.equal(
    runtime.audioService.getState().unlocked,
    true,
    "first user gesture unlocks audio",
  );
}

async function waitForMatchEntry(ctx, options = {}) {
  const { runtime, frames } = ctx;
  const matchedAtStart = ctx.clock.now;
  let guard = 0;
  let sawIntro = false;
  while (
    runtime.getState().app.currentPageId === MATCH_PAGE_ID &&
    ctx.clock.now - matchedAtStart < 8000 &&
    guard < 100
  ) {
    if (runtime.getState().match?.phase === "success") {
      sawIntro = true;
      assert.equal(runtime.getState().session.active, false, "match clock waits for intro");
    }
    await frames(100, 100);
    guard += 1;
  }
  assert.equal(sawIntro, true, "match success plays the single A intro transition");
  assert.equal(
    runtime.getState().app.currentPageId,
    PREP_PAGE_ID,
    `logs=${ctx.logs.slice(-12).join(" | ")} errors=${ctx.errors.join(" | ")} match=${JSON.stringify(runtime.getPages().match?.getState().phase)}`,
  );
  const session = runtime.getState().session;
  assert.equal(session.active, true);
  assert.equal(session.phase, "prep");
  assert.equal(session.round, 1);
  if (options.tapEnter) {
    assert.ok(runtime.getPages().match?.getState().enterBattleEvents.length === 1);
  }
}

function playPrepRound(ctx, options = {}) {
  const { runtime, clock, tapCenter } = ctx;
  const prep = runtime.getPages().prep;
  if (!prep) return { round: null, techOpened: false };
  const match = runtime.getMatch();
  assert.ok(match);
  const round = prep.getState().round;
  let techOpened = false;
  const sideState = match.getSideState("player");
  if (sideState.techOffer && !sideState.techConfirmed && !options.skipTech) {
    const layout = prep.getState().layout;
    tapCenter(layout.techRect);
    const techPage = runtime.getPages().tech;
    assert.ok(techPage, "tech round opens B-12 tech choice");
    assert.equal(runtime.getState().app.currentPageId, TECH_CHOICE_PAGE_ID);
    const techState = techPage.getState();
    assert.ok(techState.cards.length >= 1);
    const cardRect = techState.layout?.cardRects[0];
    assert.ok(cardRect);
    tapCenter(cardRect);
    const confirmRect = techPage.getState().layout?.confirmButton;
    assert.ok(confirmRect);
    tapCenter(confirmRect);
    techOpened = true;
    techPage.handleBack();
    flush();
  }
  // Recruit up to the barracks capacity or until gold runs out.
  for (let guard = 0; guard < 20; guard += 1) {
    const state = prep.getState();
    if (state.gold < 4 || state.barracksOccupied >= state.barracksCapacity) break;
    tapCenter(state.layout.recruitButton);
  }
  // Deploy every playable card (troops, integrated generals, farmers).
  for (let pass = 0; pass < 4; pass += 1) {
    for (let page = 0; page < 2; page += 1) {
      prep.setPageIndex(page);
      for (let local = 0; local < 6; local += 1) {
        const state = prep.getState();
        const displayIndex = page * 6 + local;
        const actualSlot = visiblePrepBarracksSlotMap(state.scene)[displayIndex];
        const card =
          actualSlot === undefined ? null : state.scene.barracks[actualSlot];
        if (!card || (card.kind === "general" && card.state === "pending")) continue;
        if (card.state === "food_short" || card.state === "swapping") continue;
        const rect = state.layout.cardRects[local];
        if (!rect) continue;
        tapCenter(rect);
      }
    }
  }
  prep.setPageIndex(0);
  const beforeLock = runtime.getState().app.currentPageId;
  assert.equal(beforeLock, PREP_PAGE_ID);
  const lockRect = prep.getState().layout.lockButton;
  tapCenter(lockRect);
  return { round, techOpened, clockAtLock: clock.now };
}

async function advanceUntilPage(ctx, targetPredicate, maxMs = 20000) {
  const { runtime, frames } = ctx;
  let elapsed = 0;
  while (elapsed < maxMs) {
    const current = runtime.getState().app.currentPageId;
    if (targetPredicate(current, runtime)) return current;
    await frames(500, 500);
    elapsed += 500;
  }
  return runtime.getState().app.currentPageId;
}

async function playMatchToResult(ctx, options = {}) {
  const rounds = [];
  let techOpened = false;
  let guard = 0;
  while (guard < 40) {
    guard += 1;
    const current = ctx.runtime.getState().app.currentPageId;
    if (current === RESULT_PAGE_ID) break;
    if (current === TECH_CHOICE_PAGE_ID) {
      const techPage = ctx.runtime.getPages().tech;
      assert.ok(techPage, "auto-opened B-12 tech choice page is available");
      if (!techPage.getState().confirmed) {
        const cardRect = techPage.getState().layout?.cardRects[0];
        assert.ok(cardRect);
        ctx.tapCenter(cardRect);
        const confirmRect = techPage.getState().layout?.confirmButton;
        assert.ok(confirmRect);
        ctx.tapCenter(confirmRect);
      }
      techOpened = true;
      await flush();
      assert.notEqual(
        ctx.runtime.getState().app.currentPageId,
        TECH_CHOICE_PAGE_ID,
        "confirming tech auto-closes the panel and ends the tech round prep",
      );
      const match = ctx.runtime.getMatch();
      assert.ok(match);
      assert.equal(match.getState().playerLocked, true);
      assert.equal(
        match.getSideState("player").canAct,
        false,
        "confirming tech ends prep so no further recruit/deploy is allowed",
      );
      assert.equal(
        match.recruit("player", ctx.clock.now).ok,
        false,
        "prep recruit after tech confirm is rejected",
      );
      const playedRound = match.getState().round;
      if (!rounds.includes(playedRound)) rounds.push(playedRound);
      continue;
    }
    if (current === PREP_PAGE_ID) {
      const result = playPrepRound(ctx, options);
      rounds.push(result.round);
      techOpened = techOpened || result.techOpened;
      await flush();
      const afterLock = ctx.runtime.getState().app.currentPageId;
      if (afterLock === PREP_PAGE_ID) {
        // Lock tap did not route (for example a failure); advance frames.
        await ctx.frames(200, 100);
      }
      await advanceUntilPage(
        ctx,
        (page) =>
          page === REVEAL_PAGE_ID ||
          page === BATTLE_PAGE_ID ||
          page === RESULT_PAGE_ID,
        3000,
      );
      continue;
    }
    if (current === REVEAL_PAGE_ID) {
      await advanceUntilPage(
        ctx,
        (page) => page === BATTLE_PAGE_ID || page === RESULT_PAGE_ID || page === PREP_PAGE_ID,
        20000,
      );
      continue;
    }
    if (current === BATTLE_PAGE_ID) {
      await advanceUntilPage(
        ctx,
        (page) => page === RESULT_PAGE_ID || page === PREP_PAGE_ID,
        20000,
      );
      continue;
    }
    await ctx.frames(500, 500);
  }
  assert.equal(
    ctx.runtime.getState().app.currentPageId,
    RESULT_PAGE_ID,
    `rounds=${rounds.join(",")} logs=${ctx.logs.slice(-25).join(" | ")}`,
  );
  return { rounds, techOpened };
}

test("E2E: open in-game settings during battle and return without error", async () => {
  const ctx = createRuntime({ matchSeed: 20261220 });
  await bootAndStartAiMatch(ctx);
  await waitForMatchEntry(ctx);
  playPrepRound(ctx, { skipTech: true });
  await flush();
  await advanceUntilPage(
    ctx,
    (page) => page === BATTLE_PAGE_ID || page === RESULT_PAGE_ID,
    8000,
  );
  const battle = ctx.runtime.getPages().battle;
  assert.ok(battle);
  assert.equal(ctx.runtime.getState().app.currentPageId, BATTLE_PAGE_ID);
  const layout = battle.getState().layout;
  ctx.tapCenter(layout.settingsRect);
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, "SCR-10");
  await ctx.frames(200, 100);
  ctx.tapLogical(48, 132);
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, BATTLE_PAGE_ID);
  await ctx.frames(300, 100);
  assert.deepEqual(ctx.errors, []);
  assert.equal(ctx.runtime.getState().app.errorActive, false);

  // Also return after the battle has ended while settings stayed open.
  const battle2 = ctx.runtime.getPages().battle;
  assert.ok(battle2);
  ctx.tapCenter(battle2.getState().layout.settingsRect);
  await flush();
  await ctx.frames(14000, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, "SCR-10");
  ctx.tapLogical(48, 132);
  await flush();
  await ctx.frames(500, 100);
  assert.deepEqual(ctx.errors, []);
  assert.equal(
    ctx.runtime.getState().app.errorActive,
    false,
    `settings return caused app error: ${JSON.stringify(ctx.runtime.getState().app.lastError)}`,
  );
  ctx.runtime.dispose();
});

test("E2E: first boot empty storage -> home -> AI match -> full round set -> settled reward -> replay/home", async () => {
  const ctx = createRuntime({ matchSeed: 20261220 });
  await bootAndStartAiMatch(ctx);
  await waitForMatchEntry(ctx);
  const firstStartLog = ctx.logs.filter((line) =>
    line.includes("match session started"),
  ).at(-1);
  assert.ok(firstStartLog);
  assert.ok(firstStartLog.includes("ai=gen_guanyu"));
  assert.equal(firstStartLog.includes("gen_zhangfei"), false);
  assert.equal(firstStartLog.includes("gen_zhugeliang"), false);
  const home = ctx.runtime.getPages().home;
  assert.ok(home);
  const result = await playMatchToResult(ctx);
  assert.ok(result.rounds.length >= 1, "at least one prep round completed");
  assert.ok(result.rounds.includes(3), "round 3 tech round was played");
  assert.equal(result.techOpened, true, "B-12 tech choice was opened and confirmed");
  const resultPage = ctx.runtime.getPages().result;
  assert.ok(resultPage);
  const state = resultPage.getState();
  const saveAfter = ctx.runtime.saveStore.getState()?.save;
  assert.ok(saveAfter);
  const settledMatchId = ctx.runtime.getState().session.matchId;
  assert.ok(settledMatchId);
  const playerWon = state.outcome === "player_win";
  assert.ok(
    playerWon || state.outcome === "ai_win" || state.outcome === "draw",
    `settled match outcome is a completed non-aborted result, got ${state.outcome}`,
  );
  assert.equal(state.settlementApplied, true);
  assert.equal(state.settlementDuplicate, false);
  assert.equal(state.tokenAwardVisible, true);
  assert.ok(state.tokensEarned > 0);
  assert.equal(state.tokensAfter, saveAfter.progression.tokens);
  assert.equal(state.view.tokenAwardText, `兵符 +${state.tokensEarned}`);
  assert.equal(state.view.tokenBalanceText, `当前余额 ${state.tokensAfter}`);
  if (playerWon) {
    assert.ok(state.fragmentsEarned >= 1, "win grants at least one fragment");
    assert.equal(saveAfter.meta.wins, 1);
  } else {
    assert.equal(state.fragmentsEarned, 0);
    assert.equal(saveAfter.meta.wins, 0);
  }
  assert.equal(saveAfter.meta.matches_played, 1);
  assert.ok(ctx.runtime.vibrationService.getState().attempted >= 1);

  // Open dex from the result flow, upgrade a general with its own fragments
  // through the inline confirm state, then return to the result page.
  const topup = ctx.runtime.saveStore.update((draft) => {
    draft.fragments.frag_guanyu = Math.max(draft.fragments.frag_guanyu ?? 0, 4);
  });
  assert.equal(topup.ok, true);
  const upgradeBefore = ctx.runtime.saveStore.getState().save;
  const tokensBeforeUpgrade = upgradeBefore.progression.tokens;
  const fragmentsBeforeUpgrade = upgradeBefore.fragments.frag_guanyu ?? 0;
  const starBeforeUpgrade = upgradeBefore.progression.general_stars.gen_guanyu ?? 0;
  resultPage.openDex();
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, DEX_PAGE_ID);
  const dexPage = ctx.runtime.getPages().dex;
  assert.ok(dexPage);
  const dexTheme = createTheme();
  let dexGrid = dexGridLayout(dexPage, dexTheme);
  let generalCard = dexGrid.cells.find((cell) => cell.entry.id === "gen_guanyu");
  assert.ok(generalCard, "Guanyu card is visible in dex");
  ctx.tapCenter(generalCard.rect);
  await flush();
  assert.equal(dexPage.getState().modal?.kind, "general");
  assert.equal(dexPage.getState().modal?.id, "gen_guanyu");
  let upgradeButton = ensureDexDetailControl(
    dexPage,
    ctx.runtime.saveStore.getState().save,
    (layout) => layout.upgradeButtonRect,
    dexTheme,
  );
  ctx.tapCenter(upgradeButton);
  await flush();
  assert.equal(dexPage.getState().starUpgrade?.mode, "confirm");
  assert.equal(
    ctx.runtime.saveStore.getState().save.progression.tokens,
    tokensBeforeUpgrade,
  );
  assert.equal(
    ctx.runtime.saveStore.getState().save.fragments.frag_guanyu,
    fragmentsBeforeUpgrade,
  );
  const confirmButton = ensureDexDetailControl(
    dexPage,
    ctx.runtime.saveStore.getState().save,
    (layout) => layout.upgradeConfirmRect,
    dexTheme,
  );
  ctx.tapCenter(confirmButton);
  await flush();
  const upgradedState = dexPage.getState();
  assert.equal(upgradedState.starUpgrade?.mode, "success");
  const upgradedSave = ctx.runtime.saveStore.getState().save;
  assert.equal(
    upgradedSave.progression.general_stars.gen_guanyu,
    starBeforeUpgrade + 1,
  );
  assert.equal(upgradedSave.progression.tokens, tokensBeforeUpgrade);
  assert.equal(upgradedSave.fragments.frag_guanyu, fragmentsBeforeUpgrade - 4);
  dexGrid = dexGridLayout(dexPage, dexTheme);
  generalCard = dexGrid.cells.find((cell) => cell.entry.id === "gen_guanyu");
  assert.equal(generalCard?.entry.star, starBeforeUpgrade + 1);

  assert.equal(dexPage.closeModal(), true);
  await flush();
  ctx.runtime.app.back();
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, RESULT_PAGE_ID);
  const beforeDuplicate = ctx.runtime.saveStore.getState().save;
  const winsBefore = beforeDuplicate.meta.wins;
  const fragmentsBefore = JSON.stringify(beforeDuplicate.fragments);
  const tokensBeforeDuplicate = beforeDuplicate.progression.tokens;
  const starBeforeDuplicate = beforeDuplicate.progression.general_stars.gen_guanyu;
  assert.equal(ctx.runtime.showResultAgain(), true);
  await flush();
  const duplicate = ctx.runtime.getPages().result.getState();
  assert.equal(duplicate.settlementDuplicate, true);
  assert.equal(duplicate.settlementApplied, false);
  assert.equal(duplicate.tokenAwardVisible, false);
  const saveDuplicate = ctx.runtime.saveStore.getState().save;
  assert.equal(saveDuplicate.meta.wins, winsBefore);
  assert.equal(JSON.stringify(saveDuplicate.fragments), fragmentsBefore);
  assert.equal(saveDuplicate.progression.tokens, tokensBeforeDuplicate);
  assert.equal(
    saveDuplicate.progression.general_stars.gen_guanyu,
    starBeforeDuplicate,
  );
  assert.deepEqual(ctx.errors, []);

  // Replay from result returns to matchmaking without confirmation.
  ctx.runtime.getPages().result.clickReplay();
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, MATCH_PAGE_ID);
  assert.equal(ctx.runtime.getState().session.active, false);
  await waitForMatchEntry(ctx);
  assert.notEqual(ctx.runtime.getState().session.matchId, settledMatchId);
  const secondStartLog = ctx.logs.filter((line) =>
    line.includes("match session started"),
  ).at(-1);
  assert.ok(secondStartLog);
  const aiPart = secondStartLog.split("ai=")[1]?.split(" ")[0] ?? "";
  assert.equal(aiPart.split(",").filter(Boolean).length, 3);
  assert.equal(
    ctx.runtime.saveStore.getState().save.progression.general_stars.gen_guanyu,
    starBeforeUpgrade + 1,
    "next match starts from the upgraded star snapshot",
  );

  // Exit the replay through SCR-13 and return home from the abort result.
  const replayPrep = ctx.runtime.getPages().prep;
  assert.ok(replayPrep);
  ctx.tapCenter(replayPrep.getState().layout.backRect);
  await flush();
  const exitLayout = computeConfirmLayout(
    createTheme(),
    getConfirmScene("SCR13-E01"),
    { remainingSeconds: 15 },
  );
  ctx.tapCenter(exitLayout.confirmRect);
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, RESULT_PAGE_ID);
  assert.equal(ctx.runtime.getPages().result.getState().outcome, "aborted");
  ctx.runtime.getPages().result.clickHome();
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, HOME_PAGE_ID);
  assert.equal(ctx.runtime.getState().session.active, false);
  assert.deepEqual(ctx.errors, []);
});

test("E2E: player lock stays on prep with actions disabled, waits 1s for AI lock then enters battle", async () => {
  const ctx = createRuntime({ matchSeed: 20261221 });
  await bootAndStartAiMatch(ctx);
  await waitForMatchEntry(ctx);
  playPrepRound(ctx);
  await flush();
  const match = ctx.runtime.getMatch();
  assert.ok(match);
  const lockedAt = ctx.clock.now;
  assert.equal(match.getState().phase, "lock_wait");
  assert.equal(match.getState().playerLocked, true);
  assert.equal(match.getState().aiLocked, false);
  assert.equal(ctx.runtime.getState().app.currentPageId, PREP_PAGE_ID);
  assert.equal(ctx.runtime.getPages().reveal, null, "no separate lock-wait page is opened");
  const prep = ctx.runtime.getPages().prep;
  assert.ok(prep);
  assert.equal(prep.getState().locked, "locked");

  const lockedCamera = prep.getState().mapCamera;
  const lockedGold = match.getSideResourceState("player").gold;
  const lockedSlots = [...match.getSideResourceState("player").barracksSlots];
  const map = prep.getState().layout.fieldRect;
  const mapX = map.x + map.width / 2;
  const mapY = map.y + 200;
  const pointer = (type, x, y, pointerId, timestamp) => ({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp,
    durationMs: 0,
  });
  prep.onInput(pointer("start", mapX - 40, mapY, 1, lockedAt));
  prep.onInput(pointer("start", mapX + 40, mapY, 2, lockedAt + 1));
  prep.onInput(pointer("move", mapX - 100, mapY, 1, lockedAt + 10));
  prep.onInput(pointer("move", mapX + 100, mapY, 2, lockedAt + 11));
  prep.onInput(pointer("end", mapX - 100, mapY, 1, lockedAt + 20));
  prep.onInput(pointer("end", mapX + 100, mapY, 2, lockedAt + 20));
  const lockedZoomed = prep.getState().mapCamera;
  assert.ok(lockedZoomed.zoom > lockedCamera.zoom);
  assert.ok(lockedZoomed.zoom <= PREP_MAP_ZOOM_MAX);
  assert.equal(match.getState().phase, "lock_wait");
  assert.equal(match.getSideResourceState("player").gold, lockedGold);
  assert.deepEqual(match.getSideResourceState("player").barracksSlots, lockedSlots);

  await ctx.frames(999, 100);
  assert.equal(ctx.clock.now, lockedAt + 999);
  assert.equal(match.getState().aiLocked, false);
  assert.equal(match.getState().phase, "lock_wait");
  assert.equal(ctx.runtime.getState().app.currentPageId, PREP_PAGE_ID);
  assert.equal(prep.getState().locked, "locked");

  await ctx.frames(1, 1);
  await flush();
  assert.equal(ctx.clock.now, lockedAt + 1000);
  assert.equal(match.getState().aiLocked, true);
  assert.equal(match.getState().phase, "battle");
  assert.equal(
    match.getState().transitions.some((entry) => entry.to === "reveal"),
    false,
    "no reveal phase or 2s reveal wait is entered",
  );
  const record = match.getBattleRecord(1);
  assert.ok(record);
  assert.equal(record.startedAt, lockedAt + 1000);
  assert.equal(ctx.runtime.getState().app.currentPageId, BATTLE_PAGE_ID);
  assert.equal(ctx.runtime.getPages().reveal, null);
  assert.deepEqual(ctx.errors, []);
});

test("E2E: next round prep and battle inherit the previous round ending battle camera", async () => {
  const ctx = createRuntime({ matchSeed: 20261220 });
  await bootAndStartAiMatch(ctx);
  await waitForMatchEntry(ctx);
  const prep1 = ctx.runtime.getPages().prep;
  assert.ok(prep1);
  assert.equal(prep1.getState().round, 1);
  assert.equal(
    prep1.getState().scene.tokens.some((token) => token.side === "enemy"),
    false,
    "round 1 prep hides the opponent's private current-round deployment (§6.3)",
  );
  assert.equal(
    prep1.getState().scene.tokens.some((token) => token.side === "ally"),
    false,
    "own pending units are still hidden during prep",
  );
  const openingCamera = prep1.getState().mapCamera;
  assert.ok(
    openingCamera.zoom > 1 && openingCamera.zoom <= 2,
    "round 1 prep starts from the match intro zoom instead of snapping to 100%",
  );
  await ctx.frames(600, 100);
  assert.deepEqual(
    prep1.getState().mapCamera,
    openingCamera,
    "round 1 prep stays at the 200% match-intro camera instead of returning to panorama",
  );

  playPrepRound(ctx);
  await flush();
  const afterLock = await advanceUntilPage(
    ctx,
    (page) =>
      page === REVEAL_PAGE_ID || page === BATTLE_PAGE_ID || page === RESULT_PAGE_ID,
    3000,
  );
  if (afterLock === REVEAL_PAGE_ID) {
    const revealPage = ctx.runtime.getPages().reveal;
    assert.ok(revealPage);
    assert.equal(
      revealPage.getState().presentation,
      "modal",
      "lock result is shown as a modal over the prep background",
    );
    await advanceUntilPage(
      ctx,
      (page) => page === BATTLE_PAGE_ID || page === RESULT_PAGE_ID,
      8000,
    );
  }
  const battle1 = ctx.runtime.getPages().battle;
  assert.ok(battle1);
  const field = battle1.getState().layout.fieldRect;
  const fx = field.x + field.width / 2;
  const fy = field.y + field.height / 2;
  const touch = (x, y, type, pointerId) => ({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp: ctx.clock.now,
    durationMs: type === "longPress" ? 450 : 0,
  });
  battle1.onInput?.(touch(fx - 50, fy, "start", 1));
  battle1.onInput?.(touch(fx + 50, fy, "start", 2));
  battle1.onInput?.(touch(fx - 34.25, fy, "move", 1));
  battle1.onInput?.(touch(fx + 34.25, fy, "move", 2));
  battle1.onInput?.(touch(fx - 34.25, fy, "end", 1));
  battle1.onInput?.(touch(fx + 34.25, fy, "end", 2));
  const saved = battle1.getState();
  assert.ok(Math.abs(saved.zoom - 2 * 0.685) < 1e-9);
  const endingCamera = { zoom: saved.zoom, panX: saved.panX, panY: saved.panY };

  await advanceUntilPage(
    ctx,
    (page) => page === PREP_PAGE_ID || page === RESULT_PAGE_ID,
    20000,
  );
  assert.equal(ctx.runtime.getState().app.currentPageId, PREP_PAGE_ID);
  const prep2 = ctx.runtime.getPages().prep;
  assert.ok(prep2);
  assert.equal(prep2.getState().round, 2);
  assert.deepEqual(
    prep2.getState().mapCamera,
    endingCamera,
    "next-round prep keeps the previous battle camera instead of panorama fit",
  );
  const round2EnemyTokens = prep2
    .getState()
    .scene.tokens.filter((token) => token.side === "enemy");
  assert.ok(
    round2EnemyTokens.length > 0,
    "next-round prep previews publicly known opponent soldiers",
  );
  const matchController = ctx.runtime.getMatch();
  assert.ok(matchController);
  const publicEnemyCount = matchController
    .getState(ctx.clock.now)
    .battlefield.filter((unit) => unit.side === "ai").length;
  assert.ok(
    round2EnemyTokens.length <= publicEnemyCount,
    "prep never previews the opponent's private current-round deployments",
  );

  playPrepRound(ctx);
  await flush();
  await advanceUntilPage(
    ctx,
    (page) => page === BATTLE_PAGE_ID || page === RESULT_PAGE_ID,
    8000,
  );
  const battle2 = ctx.runtime.getPages().battle;
  assert.ok(battle2);
  assert.equal(battle2.getState().round, 2);
  assert.equal(battle2.getState().zoom, endingCamera.zoom);
  assert.equal(battle2.getState().panX, endingCamera.panX);
  assert.equal(battle2.getState().panY, endingCamera.panY);
  assert.deepEqual(ctx.errors, []);
});

test("E2E: mid-match quit aborts without rewards, stats or clearing progression", async () => {
  const ctx = createRuntime({ matchSeed: 20261220 });
  await bootAndStartAiMatch(ctx);
  // Play one round to obtain a result first via a fresh runtime-free path:
  const before = ctx.runtime.saveStore.getState()?.save;
  assert.ok(before);
  const metaBefore = { ...before.meta };
  const fragmentsBefore = JSON.stringify(before.fragments);
  await waitForMatchEntry(ctx);
  // Trigger the in-game system back key; prep consumes it into SCR-13.
  ctx.platform.emitBack();
  await flush();
  assert.ok(ctx.runtime.getState().app.overlays.length > 0, "system back opens exit confirm overlay");
  const exitLayout = computeConfirmLayout(
    createTheme(),
    getConfirmScene("SCR13-E01"),
    { remainingSeconds: 15 },
  );
  ctx.tapCenter(exitLayout.confirmRect);
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, RESULT_PAGE_ID);
  const resultState = ctx.runtime.getPages().result.getState();
  assert.equal(resultState.outcome, "aborted");
  assert.equal(resultState.stateId, "SCR09-S03");
  assert.equal(resultState.settlementApplied, false);
  assert.equal(resultState.fragmentsEarned, 0);
  const saveAfter = ctx.runtime.saveStore.getState().save;
  assert.deepEqual(saveAfter.meta, metaBefore);
  assert.equal(JSON.stringify(saveAfter.fragments), fragmentsBefore);
  assert.deepEqual(saveAfter.teaching, before.teaching);
  // Return home from the abort result page.
  ctx.runtime.getPages().result.clickHome();
  await flush();
  assert.equal(ctx.runtime.getState().app.currentPageId, HOME_PAGE_ID);
  assert.deepEqual(ctx.errors, []);
});

test("E2E: legacy save with only Guanyu unlocked is granted Zhang Fei and Zhuge Liang on boot", async () => {
  const legacy = createDefaultSave({
    playerId: "local_legacy",
    nickname: "旧档0001",
  });
  legacy.unlocked.generals = ["gen_guanyu"];
  const legacyRaw = serializeEnvelope(
    sealEnvelope(CONFIG_VERSION, 1, legacy, []),
  );
  const ctx = createRuntime({
    initialStorage: { [SAVE_SLOT_KEYS.a]: legacyRaw },
  });
  assert.equal(ctx.runtime.boot().ok, true);
  for (let index = 0; index < 6; index += 1) {
    ctx.scheduler.runOnce();
    await flush();
  }
  const save = ctx.runtime.saveStore.getState().save;
  assert.equal(save.unlocked.generals.length, 15);
  assert.ok(save.unlocked.generals.includes("gen_guanyu"));
  assert.ok(save.unlocked.generals.includes("gen_zhangfei"));
  assert.ok(save.unlocked.generals.includes("gen_zhugeliang"));
  assert.equal(save.loadout.selected_generals.includes("gen_zhangfei"), false);
  assert.deepEqual(ctx.errors, []);
});

function createTextRecordingPlatform(options = {}) {
  const base = createLocalPlatform(options);
  const originalCanvas = base.canvas.createCanvas();
  if (!originalCanvas.ok) throw new Error("failed to create recording canvas");
  const originalContext = originalCanvas.value.getContext("2d");
  if (!originalContext) throw new Error("missing 2d context");
  let texts = [];
  const recordingContext = new Proxy(originalContext, {
    get(target, property) {
      if (property === "fillText") {
        return (text, x, y) => {
          texts.push(String(text));
          target.fillText(text, x, y);
        };
      }
      const value = target[property];
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext(contextType) {
      return contextType === "2d" ? recordingContext : null;
    },
  };
  const platform = {
    ...base,
    canvas: {
      ...base.canvas,
      createCanvas() {
        return ok(canvas);
      },
    },
  };
  return {
    platform,
    texts() {
      return texts;
    },
    clearTexts() {
      texts = [];
    },
  };
}

test("E2E: loadout home->edit->auto-save on leave->re-enter restore; failure stays with bottom error and retry succeeds", async () => {
  const recorder = createTextRecordingPlatform({});
  const ctx = createRuntime({ platform: recorder.platform });
  assert.equal(ctx.runtime.boot().ok, true);
  ctx.scheduler.runOnce();
  await flush();
  ctx.scheduler.runOnce();
  await flush();
  await ctx.frames(3600, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, HOME_PAGE_ID);

  const homeLayout = computeHomeLayout(createTheme());
  const homeLineup = homeLayout.navButtons.find((button) => button.id === "lineup");
  assert.ok(homeLineup);
  ctx.tapCenter(homeLineup.visualRect);
  await ctx.frames(200, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, LOADOUT_PAGE_ID);

  const infoResult = recorder.platform.canvas.getSystemInfo();
  const systemInfo = infoResult.ok ? infoResult.value : {};
  const viewport = computeViewport(systemInfo);
  const insets = computeSafeAreaInsets(systemInfo, viewport);
  const theme = createTheme();
  const catalog = createLoadoutCatalog(tables);
  const layoutForSave = (saveData, selectedSlot = 0, filter = "全部") => {
    const working = {
      ...createWorkingLoadout(catalog, saveData),
      selectedSlot,
    };
    const rows = buildGeneralRows(catalog, saveData, working, filter);
    return computeLoadoutLayout(theme, {
      safeTop: insets.topStart,
      safeBottom: insets.bottomSafe,
      logicalHeight: insets.logicalHeight,
      capsule: insets.capsule,
      slots: working.slots,
      selectedSlot,
      filter,
      rows,
      issues: validateLoadout(
        catalog,
        saveData,
        buildLoadoutState(catalog, working),
      ).issues,
    });
  };

  // Modify: select slot 1 and assign Zhang Fei -> dirty.
  const savedBefore = ctx.runtime.saveStore.getState().save;
  const baseLayout = layoutForSave(savedBefore, 0, "全部");
  ctx.tapCenter(baseLayout.slotRects[1]);
  const zhangfeiRow = baseLayout.rows.find(
    (rowLayout) => rowLayout.row.id === "gen_zhangfei",
  );
  assert.ok(zhangfeiRow);
  ctx.tapCenter(zhangfeiRow.leadingRect);
  recorder.clearTexts();
  await ctx.frames(100, 100);
  assert.ok(recorder.texts().includes("已选 2 名 · 可再上 1 名"));
  assert.ok(recorder.texts().includes("● 未保存 · 离开时自动保存"));
  assert.equal(ctx.runtime.getState().app.currentPageId, LOADOUT_PAGE_ID);

  // Leave via bottom nav 对局 -> auto-save succeeds and returns home.
  const battleNav = baseLayout.navItems.find((item) => item.id === "battle");
  assert.ok(battleNav);
  ctx.tapCenter(battleNav.rect);
  await ctx.frames(200, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, HOME_PAGE_ID);
  assert.deepEqual(
    ctx.runtime.saveStore.getState().save.loadout.selected_generals,
    ["gen_guanyu", "gen_zhangfei"],
  );

  // Re-enter loadout: restored loadout shows 2 selected and clean status.
  ctx.tapCenter(homeLineup.visualRect);
  await ctx.frames(200, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, LOADOUT_PAGE_ID);
  recorder.clearTexts();
  await ctx.frames(100, 100);
  assert.ok(recorder.texts().includes("已选 2 名 · 可再上 1 名"));
  assert.ok(recorder.texts().includes("✓ 已保存"));

  // Modify again: slot 2 -> Zhuge Liang, then inject a storage write failure.
  const savedTwo = ctx.runtime.saveStore.getState().save;
  const layoutTwo = layoutForSave(savedTwo, 0, "全部");
  ctx.tapCenter(layoutTwo.slotRects[2]);
  const zhugeRow = layoutTwo.rows.find(
    (rowLayout) => rowLayout.row.id === "gen_zhugeliang",
  );
  assert.ok(zhugeRow);
  ctx.tapCenter(zhugeRow.leadingRect);
  recorder.platform.failNext(
    "storage.setItem",
    "failed",
    "模拟写入失败",
  );
  recorder.clearTexts();
  // Leave attempt fails: stay on loadout, store keeps previous 2 generals, failure reason is shown in bottom bar.
  ctx.tapCenter(battleNav.rect);
  await ctx.frames(200, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, LOADOUT_PAGE_ID);
  assert.deepEqual(
    ctx.runtime.saveStore.getState().save.loadout.selected_generals,
    ["gen_guanyu", "gen_zhangfei"],
  );
  const failureTexts = recorder.texts();
  const failureJoined = failureTexts.join("\n");
  const failureCleaned = failureJoined.replace(/\s+/g, "");
  assert.ok(failureCleaned.includes("保存失败："));
  assert.ok(failureCleaned.includes("模拟"));
  assert.ok(failureCleaned.includes("写入失败"));
  assert.ok(failureTexts.some((text) => text.includes("已选 3 名武将")));

  // Retry without failure: auto-save succeeds and leaves to home.
  recorder.clearTexts();
  ctx.tapCenter(battleNav.rect);
  await ctx.frames(200, 100);
  assert.equal(ctx.runtime.getState().app.currentPageId, HOME_PAGE_ID);
  assert.deepEqual(
    ctx.runtime.saveStore.getState().save.loadout.selected_generals,
    ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
  );
  assert.deepEqual(ctx.errors, []);
});


test("E2E: saved unit_pool reaches live player state and AI derived pool is traceable in logs", async () => {
  const save = createDefaultSave({
    playerId: "local_g02_pool",
    nickname: "池测0001",
    createdAt: "2026-12-27T00:00:00Z",
  });
  const playerPool = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ];
  save.loadout.unit_pool = [...playerPool];
  const raw = serializeEnvelope(
    sealEnvelope(CONFIG_VERSION, 1, save, []),
  );
  const ctx = createRuntime({
    initialStorage: { [SAVE_SLOT_KEYS.a]: raw },
    matchSeed: 20261227,
  });
  await bootAndStartAiMatch(ctx);
  await waitForMatchEntry(ctx);
  const match = ctx.runtime.getMatch();
  assert.ok(match);
  assert.deepEqual(match.getSideResourceState("player").unitPool, playerPool);
  assert.deepEqual(match.getSideResourceState("ai").unitPool, [
    "unit_daodun",
    "unit_gongbing",
  ]);
  assert.ok(
    ctx.logs.some((line) =>
      line.includes(
        `[CZDJS] match unit-pool player=${playerPool.join(",")} ai=unit_daodun,unit_gongbing`,
      ),
    ),
    `missing unit-pool log: ${ctx.logs.filter((line) => line.includes("unit-pool")).join(" | ")}`,
  );
});
