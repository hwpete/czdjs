import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import {
  REVEAL_AI_HEADING,
  REVEAL_AI_PREPARING_LABEL,
  REVEAL_AUTO_HINT,
  REVEAL_AUTO_ENTER_MS,
  REVEAL_PAGE_ID,
  REVEAL_PLAYER_HEADING,
  REVEAL_PLAYER_LOCKED_LABEL,
  REVEAL_PRIVACY_NOTE,
  REVEAL_SCREEN_ID,
  REVEAL_SKIP_LABEL,
  REVEAL_STATE_IDS,
  REVEAL_TITLE,
  REVEAL_WAIT_HINT,
  REVEAL_WAIT_OP_LABEL,
  REVEAL_WAIT_TITLE,
  buildLockRevealView,
  buildRevealSideView,
  createLockRevealPage,
  computeLockRevealLayout,
  drawLockReveal,
  drawLockRevealModal,
  hitTestLockReveal,
  openLockRevealPage,
  resolveLockRevealStateId,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  computeConfirmLayout,
  getConfirmScene,
} from "../src/view/pages/confirm.ts";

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

function makeMatch() {
  const match = createMatch({
    tables,
    matchSeed: 20261219,
  });
  match.start(0);
  return match;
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

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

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

function renderView(theme, layout, view) {
  const { context, ops } = createRecordingContext();
  drawLockReveal(context, theme, layout, view);
  return {
    texts: ops
      .filter((entry) => entry.op === "fillText")
      .map((entry) => entry.text),
    ops,
  };
}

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
      for (const callback of callbacks) callback();
    },
  };
}

function touchEvent(x, y, id = 1) {
  return { changedTouches: [{ identifier: id, screenX: x, screenY: y }] };
}

function tapLogical(fake, logicalX, logicalY, id = 1) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y, id));
  fake.emitTouch("end", touchEvent(x, y, id));
}

function createRootPage() {
  return {
    id: "SCR-01",
    render() {},
  };
}

test("SCR-07 view resolves wait and reveal states from public match snapshots only", () => {
  assert.equal(resolveLockRevealStateId("lock_wait"), REVEAL_STATE_IDS.wait);
  assert.equal(resolveLockRevealStateId("reveal"), REVEAL_STATE_IDS.reveal);
  assert.equal(resolveLockRevealStateId("prep"), null);
  assert.equal(resolveLockRevealStateId("battle"), null);

  const match = makeMatch();
  const lock = match.lock("player", 1000);
  assert.equal(lock.ok, true);
  const waitSnapshot = match.getState(1000);
  assert.equal(waitSnapshot.phase, "lock_wait");
  const waitView = buildLockRevealView(waitSnapshot, tables);
  assert.equal(waitView.screenId, REVEAL_SCREEN_ID);
  assert.equal(waitView.stateId, REVEAL_STATE_IDS.wait);
  assert.equal(waitView.phase, "lock_wait");
  assert.equal(waitView.chipText, "第 1/10 回合 · 等待");
  assert.equal(waitView.timerText, "—");
  assert.equal(waitView.playerLocked, true);
  assert.equal(waitView.aiLocked, false);
  assert.equal(waitView.playerStatusLabel, REVEAL_PLAYER_LOCKED_LABEL);
  assert.equal(waitView.aiStatusLabel, REVEAL_AI_PREPARING_LABEL);
  assert.equal(waitView.waitTitle, REVEAL_WAIT_TITLE);
  assert.equal(waitView.waitHint, REVEAL_WAIT_HINT);
  assert.equal(waitView.skipAllowed, false);
  assert.equal(waitView.revealRemainingMs, 0);
  assert.equal(waitView.enemyWall.hpText, "5000");
  assert.equal(waitView.enemyWall.percentText, "100%");
  assert.equal(waitView.allyWall.hpText, "5000");
  assert.equal(waitView.allyWall.pendingEntry, 0);
  // Lock wait view must not expose private prep state.
  const waitSerialized = JSON.stringify(waitView);
  for (const privateKey of [
    "gold",
    "barracks",
    "techOffer",
    "drawCount",
    "foodUsed",
    "orders",
  ]) {
    assert.equal(waitSerialized.includes(privateKey), false, privateKey);
  }

  assert.equal(match.getState(1999).phase, "lock_wait");
  assert.equal(match.getState(1999).aiLocked, false);
  match.update(2000);
  const revealSnapshot = match.getState(2000);
  assert.equal(revealSnapshot.phase, "reveal");
  const revealView = buildLockRevealView(revealSnapshot, tables);
  assert.equal(revealView.stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(revealView.phase, "reveal");
  assert.equal(revealView.chipText, "第 1/10 回合 · 公开");
  assert.equal(revealView.playerLocked, true);
  assert.equal(revealView.aiLocked, true);
  assert.equal(revealView.skipAllowed, true);
  assert.equal(revealView.skipLabel, REVEAL_SKIP_LABEL);
  assert.equal(revealView.autoHint, REVEAL_AUTO_HINT);
  assert.equal(revealView.revealTitle, REVEAL_TITLE);
  assert.equal(revealView.revealSides.length, 2);
  assert.equal(revealView.revealSides[0].heading, REVEAL_PLAYER_HEADING);
  assert.equal(revealView.revealSides[1].heading, REVEAL_AI_HEADING);
  assert.equal(revealView.revealRemainingMs, REVEAL_AUTO_ENTER_MS);
  assert.ok(revealView.revealSides.every((side) => side.rows.length === 3));
  assert.equal(revealView.privacyNote, REVEAL_PRIVACY_NOTE);
});

test("reveal side rows aggregate new units, generals and tech from public result only", () => {
  const summary = {
    round: 3,
    player: {
      units: [
        { id: "u1", kind: "unit", refId: "unit_daodun" },
        { id: "u2", kind: "unit", refId: "unit_daodun" },
        { id: "u3", kind: "unit", refId: "unit_gongbing" },
        { id: "g1", kind: "general", refId: "gen_guanyu" },
      ],
      generals: ["gen_guanyu", "gen_guanyu"],
      tech: {
        optionId: "t1",
        familyId: "f1",
        name: "强弩",
        tier: 2,
        direction: "attack",
        trigger: "lock",
        usedDefault: false,
      },
    },
    ai: {
      units: [],
      generals: [],
      tech: null,
    },
  };
  const player = buildRevealSideView("player", summary.player, tables);
  assert.equal(player.units.value, "刀盾兵 ×2 · 弓兵 ×1");
  assert.deepEqual(player.units.entries, ["刀盾兵 ×2", "弓兵 ×1"]);
  assert.equal(player.generals.value, "关羽");
  assert.equal(player.tech.value, "强弩 T2");
  assert.deepEqual(
    player.rows.map((row) => row.label),
    ["新兵入场", "召出武将", "科技选择"],
  );
  const ai = buildRevealSideView("ai", summary.ai, tables);
  assert.equal(ai.units.value, "无");
  assert.equal(ai.generals.value, "无");
  assert.equal(ai.tech.value, "无");

  const snapshot = makeMatch().getState(0);
  const view = buildLockRevealView(
    {
      ...snapshot,
      phase: "reveal",
      reveal: summary,
      remainingMs: 1200,
    },
    tables,
  );
  assert.equal(view.stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(view.revealSides[0].units.value, "刀盾兵 ×2 · 弓兵 ×1");
  assert.equal(view.revealSides[1].units.value, "无");
  assert.equal(view.revealRemainingMs, 1200);
});

test("SCR-07 layout keeps topbar, 720x960 stage, wall bands, overlay and ops within 750x1334", () => {
  const preferencesMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  const insetsMatrix = [
    { safeTop: 0, safeBottom: 0 },
    { safeTop: 44, safeBottom: 34 },
    { safeTop: 80, safeBottom: 68 },
  ];
  for (const preferences of preferencesMatrix) {
    const theme = createTheme(preferences);
    for (const insets of insetsMatrix) {
      for (const stateId of [REVEAL_STATE_IDS.wait, REVEAL_STATE_IDS.reveal]) {
        const layout = computeLockRevealLayout(
          theme,
          { stateId, chipText: "第 10/10 回合 · 等待" },
          insets,
        );
        assert.equal(layout.screenId, REVEAL_SCREEN_ID);
        assert.equal(layout.stateId, stateId);
        assert.equal(layout.topBarRect.height, 88);
        assert.equal(layout.topBarRect.y, insets.safeTop);
        assert.equal(layout.backRect.width, 88);
        assert.equal(layout.backRect.height, 88);
        assert.equal(layout.settingsRect.width, 88);
        assert.equal(layout.settingsRect.height, 88);
        assert.equal(layout.timerText, "—");
        assert.ok(
          layout.statusChipRect.x + layout.statusChipRect.width <=
            layout.timerRect.x - 7,
        );
        assert.ok(layout.timerRect.x + layout.timerRect.width <= 734);
        assert.ok(layout.fieldRect.y >= insets.safeTop + 88);
        assert.ok(layout.fieldRect.x >= 0);
        assert.ok(
          layout.fieldRect.x + layout.fieldRect.width <= 750,
        );
        assert.ok(layout.stageScale > 0 && layout.stageScale <= 1);
        assert.ok(layout.stageRect.x >= layout.fieldRect.x - 0.5);
        assert.ok(
          layout.stageRect.x + layout.stageRect.width <=
            layout.fieldRect.x + layout.fieldRect.width + 0.5,
        );
        assert.ok(layout.stageRect.y >= layout.fieldRect.y - 0.5);
        assert.ok(
          layout.stageRect.y + layout.stageRect.height <=
            layout.opsRect.y + 0.5,
        );
        for (const band of [
          layout.enemyWallBandRect,
          layout.allyWallBandRect,
        ]) {
          assert.ok(band.x >= layout.stageRect.x - 0.5);
          assert.ok(
            band.x + band.width <=
              layout.stageRect.x + layout.stageRect.width + 0.5,
          );
        }
        const expectedOpsHeight =
          stateId === REVEAL_STATE_IDS.reveal ? 88 : 72;
        assert.equal(layout.opsRect.height, expectedOpsHeight);
        assert.equal(
          layout.opsRect.y + layout.opsRect.height,
          1334 - insets.safeBottom,
        );
        assert.ok(layout.opsRect.y >= layout.fieldRect.y);
        assert.ok(layout.overlayRect.x >= layout.fieldRect.x);
        assert.ok(
          layout.overlayRect.x + layout.overlayRect.width <=
            layout.fieldRect.x + layout.fieldRect.width,
        );
        assert.ok(layout.overlayRect.y >= layout.fieldRect.y);
        assert.ok(
          layout.overlayRect.y + layout.overlayRect.height <=
            layout.opsRect.y,
        );
        if (stateId === REVEAL_STATE_IDS.reveal) {
          assert.ok(layout.skipHitRect.width >= 88);
          assert.ok(layout.skipHitRect.height >= 88);
          assert.ok(layout.skipHitRect.y >= layout.opsRect.y - 1);
          assert.ok(
            layout.skipHitRect.y + layout.skipHitRect.height <=
              layout.opsRect.y + layout.opsRect.height + 1,
          );
          assert.ok(layout.skipButtonRect.width >= 88);
        }
      }
    }
  }
});

test("wait frame renders locked status, no skip, and only back/settings are interactive", () => {
  const theme = createTheme();
  const match = makeMatch();
  match.lock("player", 1000);
  const snapshot = match.getState(1000);
  const view = buildLockRevealView(snapshot, tables);
  const layout = computeLockRevealLayout(
    theme,
    { stateId: view.stateId, chipText: view.chipText },
    { safeTop: 44, safeBottom: 34 },
  );
  const rendered = renderView(theme, layout, view);
  for (const expected of [
    "‹",
    "置",
    "第 1/10 回合 · 等待",
    "—",
    "敌墙",
    "己墙",
    REVEAL_WAIT_TITLE,
    REVEAL_PLAYER_LOCKED_LABEL,
    REVEAL_AI_PREPARING_LABEL,
    REVEAL_WAIT_HINT,
    REVEAL_WAIT_OP_LABEL,
  ]) {
    assert.ok(
      rendered.texts.some((text) => text.includes(expected)),
      `missing text: ${expected}`,
    );
  }
  const joined = rendered.texts.join("\n");
  assert.equal(joined.includes(REVEAL_TITLE), false);
  assert.equal(joined.includes(REVEAL_SKIP_LABEL), false);
  assert.equal(joined.includes(REVEAL_AUTO_HINT), false);
  assert.equal(joined.includes("新兵入场"), false);
  assert.equal(joined.includes("跳过"), false);

  const backPoint = centerOf(layout.backRect);
  assert.deepEqual(hitTestLockReveal(layout, backPoint.x, backPoint.y), {
    kind: "back",
  });
  const settingsPoint = centerOf(layout.settingsRect);
  assert.deepEqual(hitTestLockReveal(layout, settingsPoint.x, settingsPoint.y), {
    kind: "settings",
  });
  // Locked battlefield / prep area is not interactive.
  const stagePoint = centerOf(layout.stageRect);
  assert.equal(hitTestLockReveal(layout, stagePoint.x, stagePoint.y), null);
  const opsPoint = centerOf(layout.opsRect);
  assert.equal(hitTestLockReveal(layout, opsPoint.x, opsPoint.y), null);
});

test("reveal frame renders public results, privacy note and skip action", () => {
  const theme = createTheme();
  const match = makeMatch();
  match.lock("player", 1000);
  match.lock("ai", 2000);
  const snapshot = match.getState(2000);
  const view = buildLockRevealView(snapshot, tables);
  const layout = computeLockRevealLayout(
    theme,
    { stateId: view.stateId, chipText: view.chipText },
    { safeTop: 44, safeBottom: 34 },
  );
  const rendered = renderView(theme, layout, view);
  for (const expected of [
    "第 1/10 回合 · 公开",
    "—",
    REVEAL_TITLE,
    REVEAL_PLAYER_HEADING,
    REVEAL_AI_HEADING,
    "新兵入场",
    "召出武将",
    "科技选择",
    REVEAL_PRIVACY_NOTE,
    REVEAL_SKIP_LABEL,
    REVEAL_AUTO_HINT,
  ]) {
    assert.ok(
      rendered.texts.some((text) => text.includes(expected)),
      `missing text: ${expected}`,
    );
  }
  const joined = rendered.texts.join("\n");
  assert.equal(joined.includes(REVEAL_WAIT_TITLE), false);
  assert.equal(joined.includes(REVEAL_WAIT_OP_LABEL), false);
  // Reveal only shows results; no operation replay or private values.
  assert.equal(joined.includes("操作过程回放"), false);
  assert.equal(joined.includes("征"), false);

  const skipPoint = centerOf(layout.skipButtonRect);
  assert.deepEqual(hitTestLockReveal(layout, skipPoint.x, skipPoint.y), {
    kind: "skip-reveal",
  });
  const backPoint = centerOf(layout.backRect);
  assert.deepEqual(hitTestLockReveal(layout, backPoint.x, backPoint.y), {
    kind: "back",
  });
});

test("AI opponent path: wait shows until AI locks 1s after player, reveal lasts 2s then enters battle once", () => {
  let clock = 1000;
  const match = makeMatch();
  assert.equal(match.lock("player", clock).ok, true);
  const stateEvents = [];
  const enterEvents = [];
  const skipEvents = [];
  const page = createLockRevealPage({
    controller: match,
    tables,
    now: () => clock,
    onStateChange: (event) => stateEvents.push(event),
    onEnterBattle: (event) => enterEvents.push(event),
    onSkipReveal: (event) => skipEvents.push(event),
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.pageId, REVEAL_PAGE_ID);
  assert.equal(state.screenId, REVEAL_SCREEN_ID);
  assert.equal(state.stateId, REVEAL_STATE_IDS.wait);
  assert.deepEqual(state.seenStateIds, [REVEAL_STATE_IDS.wait]);
  assert.equal(state.enteredBattle, false);
  assert.equal(match.getState(1000).phase, "lock_wait");
  assert.equal(match.getState(1000).aiLocked, false);

  // Locked player cannot act on prep operations during wait.
  const ordersBefore = match.getOrders().length;
  const goldBefore = match.getSideResourceState("player").gold;
  assert.equal(match.recruit("player", 1100).ok, false);
  clock = 1400;
  page.update?.(400, clock);
  state = page.getState();
  assert.equal(state.stateId, REVEAL_STATE_IDS.wait);
  assert.equal(state.aiLocked, false);
  assert.equal(state.aiStatusLabel, REVEAL_AI_PREPARING_LABEL);
  // No prep hit targets; tapping battlefield does not mutate match state.
  const point = centerOf(state.layout.stageRect);
  page.onInput?.(tapInput(point.x, point.y, clock));
  assert.equal(match.getOrders().length, ordersBefore);
  assert.equal(match.getSideResourceState("player").gold, goldBefore);
  assert.equal(match.getState(clock).phase, "lock_wait");

  // At 999ms after player lock, AI is still preparing.
  clock = 1999;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.stateId, REVEAL_STATE_IDS.wait);
  assert.equal(state.aiLocked, false);
  assert.equal(match.getState(clock).phase, "lock_wait");

  // At 1000ms after player lock, AI locks and phase moves to reveal.
  clock = 2000;
  page.update?.(1, clock);
  state = page.getState();
  assert.equal(state.stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(state.phase, "reveal");
  assert.equal(state.aiLocked, true);
  assert.equal(state.chipText, "第 1/10 回合 · 公开");
  assert.equal(stateEvents.length, 2);
  assert.equal(stateEvents[1].stateId, REVEAL_STATE_IDS.reveal);
  assert.deepEqual(state.seenStateIds, [
    REVEAL_STATE_IDS.wait,
    REVEAL_STATE_IDS.reveal,
  ]);
  assert.equal(state.revealRemainingMs, REVEAL_AUTO_ENTER_MS);
  assert.equal(state.enteredBattle, false);

  // Skip only records the request and does not alter the 2s match flow.
  const skipPoint = centerOf(state.layout.skipButtonRect);
  clock = 2100;
  page.update?.(100, clock);
  assert.equal(page.onInput?.(tapInput(skipPoint.x, skipPoint.y, 2100)), true);
  assert.equal(skipEvents.length, 1);
  assert.equal(skipEvents[0].stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(skipEvents[0].remainingMs, 1900);
  assert.equal(page.getState().skipRequested, true);
  assert.equal(match.getState(2100).phase, "reveal");
  clock = 2150;
  page.update?.(50, clock);
  page.onInput?.(tapInput(skipPoint.x, skipPoint.y, 2150));
  assert.equal(skipEvents.length, 1);

  clock = 3999;
  page.update?.(0, clock);
  assert.equal(page.getState().enteredBattle, false);
  assert.equal(enterEvents.length, 0);
  assert.equal(match.getState(clock).phase, "reveal");

  clock = 4000;
  page.update?.(1, clock);
  state = page.getState();
  assert.equal(state.enteredBattle, true);
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].source, "auto");
  assert.equal(enterEvents[0].stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(enterEvents[0].round, 1);
  assert.equal(enterEvents[0].at, 4000);
  assert.equal(match.getState(clock).phase, "battle");

  clock = 5000;
  page.update?.(0, clock);
  assert.equal(enterEvents.length, 1);
});

test("re-entering wait page keeps real lock-wait elapsed and resume shows full reveal", () => {
  const first = makeMatch();
  assert.equal(first.lock("player", 1000).ok, true);
  let clock = 1500;
  const pageA = createLockRevealPage({
    controller: first,
    tables,
    now: () => clock,
  });
  pageA.onEnter?.();
  assert.equal(pageA.getState().stateId, REVEAL_STATE_IDS.wait);
  assert.equal(pageA.getState().aiLocked, false);

  // Re-entering 500ms after player lock leaves 500ms, not a fresh 1000ms.
  const pageB = createLockRevealPage({
    controller: first,
    tables,
    now: () => clock,
  });
  pageB.onEnter?.();
  clock = 1999;
  pageB.update?.(0, clock);
  assert.equal(pageB.getState().aiLocked, false);
  clock = 2000;
  pageB.update?.(1, clock);
  assert.equal(pageB.getState().stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(pageB.getState().aiLocked, true);
  assert.equal(pageB.getState().revealRemainingMs, 2000);

  // If the delay already elapsed, returning locks at return time with full 2s reveal.
  const second = makeMatch();
  assert.equal(second.lock("player", 1000).ok, true);
  clock = 9000;
  const resumed = createLockRevealPage({
    controller: second,
    tables,
    now: () => clock,
  });
  resumed.onEnter?.();
  const state = resumed.getState();
  assert.equal(state.stateId, REVEAL_STATE_IDS.reveal);
  assert.equal(state.aiLocked, true);
  assert.equal(state.revealRemainingMs, 2000);
  assert.equal(second.getState(clock).phase, "reveal");
  assert.equal(second.getState(clock).phaseEndsAt, 11000);
});

test("AI-first path enters reveal directly without a wait frame and still enters battle at reveal end", () => {
  let clock = 1000;
  const match = makeMatch();
  assert.equal(match.lock("ai", 1000).ok, true);
  let snapshot = match.getState(1000);
  assert.equal(snapshot.phase, "prep");
  assert.equal(snapshot.aiLocked, true);
  assert.equal(match.lock("player", 1200).ok, true);
  snapshot = match.getState(1200);
  assert.equal(snapshot.phase, "reveal");
  clock = 1200;

  const stateEvents = [];
  const enterEvents = [];
  const page = createLockRevealPage({
    controller: match,
    tables,
    now: () => clock,
    onStateChange: (event) => stateEvents.push(event),
    onEnterBattle: (event) => enterEvents.push(event),
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.stateId, REVEAL_STATE_IDS.reveal);
  assert.deepEqual(state.seenStateIds, [REVEAL_STATE_IDS.reveal]);
  assert.equal(state.playerLocked, true);
  assert.equal(state.aiLocked, true);
  assert.equal(state.revealRemainingMs, 2000);

  clock = 3200;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.enteredBattle, true);
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].at, 3200);
  assert.equal(match.getState(clock).phase, "battle");
});

test("back opens SCR-13 exit confirm; cancel resumes, confirm aborts with quit result", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const app = createApp({
    platform: fake,
    root: createRootPage(),
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  const match = makeMatch();
  assert.equal(match.lock("player", clock).ok, true);
  const backEvents = [];
  const exitEvents = [];
  const page = openLockRevealPage(app, {
    controller: match,
    tables,
    now: () => clock,
    onBack: (event) => backEvents.push(event),
    onExitConfirmed: (event) => exitEvents.push(event),
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, REVEAL_PAGE_ID);
  assert.deepEqual(app.getState().pageStack, ["SCR-01", REVEAL_PAGE_ID]);
  assert.equal(page.getState().stateId, REVEAL_STATE_IDS.wait);

  const state = page.getState();
  const backPoint = centerOf(state.layout.backRect);
  tapLogical(fake, backPoint.x, backPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:SCR13-E01"]);
  assert.equal(backEvents.length, 1);
  assert.equal(backEvents[0].source, "tap");
  assert.equal(exitEvents.length, 0);
  assert.equal(match.getState(clock).phase, "lock_wait");

  const theme = createTheme();
  const confirmLayout = computeConfirmLayout(
    theme,
    getConfirmScene("SCR13-E01"),
  );
  // Cancel keeps the page and does not abort the match.
  const cancelPoint = centerOf(confirmLayout.cancelRect);
  tapLogical(fake, cancelPoint.x, cancelPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().currentPageId, REVEAL_PAGE_ID);
  assert.equal(match.getState(clock).phase, "lock_wait");
  assert.equal(exitEvents.length, 0);

  // System back also routes through SCR-13; confirm aborts and pops the page.
  clock = 1200;
  assert.equal(page.handleBack?.(), true);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:SCR13-E01"]);
  const confirmPoint = centerOf(confirmLayout.confirmRect);
  tapLogical(fake, confirmPoint.x, confirmPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().currentPageId, "SCR-01");
  assert.deepEqual(app.getState().pageStack, ["SCR-01"]);
  assert.equal(exitEvents.length, 1);
  assert.equal(exitEvents[0].result.outcome, "aborted");
  assert.equal(exitEvents[0].result.reason, "quit");
  assert.equal(exitEvents[0].result.aborted, true);
  assert.equal(match.getResult()?.outcome, "aborted");
  app.dispose();
});

test("modal presentation keeps the previous background and only pops a round-result dialog", () => {
  const theme = createTheme();
  const match = makeMatch();
  match.lock("player", 1000);
  const waitView = buildLockRevealView(match.getState(1000), tables);
  const waitLayout = computeLockRevealLayout(
    theme,
    { stateId: waitView.stateId, chipText: waitView.chipText },
    { safeTop: 44, safeBottom: 34 },
  );
  let waitBackgroundCalls = 0;
  const waitRecorder = createRecordingContext();
  drawLockRevealModal(
    waitRecorder.context,
    theme,
    waitLayout,
    waitView,
    () => {
      waitBackgroundCalls += 1;
    },
  );
  assert.equal(waitBackgroundCalls, 1);
  const waitTexts = waitRecorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  for (const expected of [
    REVEAL_WAIT_TITLE,
    REVEAL_WAIT_HINT,
    REVEAL_WAIT_OP_LABEL,
    REVEAL_PLAYER_LOCKED_LABEL,
    REVEAL_AI_PREPARING_LABEL,
  ]) {
    assert.ok(waitTexts.some((text) => text.includes(expected)), `missing modal wait text: ${expected}`);
  }
  assert.equal(waitTexts.join("\n").includes(REVEAL_SKIP_LABEL), false);

  match.lock("ai", 2000);
  const revealView = buildLockRevealView(match.getState(2000), tables);
  const revealLayout = computeLockRevealLayout(
    theme,
    { stateId: revealView.stateId, chipText: revealView.chipText },
    { safeTop: 44, safeBottom: 34 },
  );
  let revealBackgroundCalls = 0;
  const revealRecorder = createRecordingContext();
  drawLockRevealModal(
    revealRecorder.context,
    theme,
    revealLayout,
    revealView,
    () => {
      revealBackgroundCalls += 1;
    },
  );
  assert.equal(revealBackgroundCalls, 1);
  const revealTexts = revealRecorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  for (const expected of [
    REVEAL_TITLE,
    REVEAL_PLAYER_HEADING,
    REVEAL_AI_HEADING,
    REVEAL_PRIVACY_NOTE,
    REVEAL_SKIP_LABEL,
    REVEAL_AUTO_HINT,
  ]) {
    assert.ok(revealTexts.some((text) => text.includes(expected)), `missing modal reveal text: ${expected}`);
  }
  assert.equal(revealTexts.join("\n").includes(REVEAL_WAIT_TITLE), false);
  assert.equal(revealTexts.join("\n").includes(REVEAL_WAIT_OP_LABEL), false);

  const modalPage = createLockRevealPage({
    controller: makeMatch(),
    tables,
    now: () => 0,
    presentation: "modal",
  });
  assert.equal(modalPage.getState().presentation, "modal");
  const pageMode = createLockRevealPage({
    controller: makeMatch(),
    tables,
    now: () => 0,
  });
  assert.equal(pageMode.getState().presentation, "page");
});

test("modal lock_wait hides locked popup and only draws prep background; reveal still draws result dialog", () => {
  const match = makeMatch();
  let clock = 1000;
  assert.equal(match.lock("player", clock).ok, true);
  const viewport = {
    logicalWidth: 750,
    logicalHeight: 1334,
    screenWidth: 750,
    screenHeight: 1334,
    pixelRatio: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    backingWidth: 750,
    backingHeight: 1334,
  };
  let backgroundCalls = 0;
  const page = createLockRevealPage({
    controller: match,
    tables,
    now: () => clock,
    presentation: "modal",
    background(frame) {
      backgroundCalls += 1;
      frame.context.fillRect(0, 0, 750, 1334);
    },
  });
  const waitRecorder = createRecordingContext();
  page.render({
    context: waitRecorder.context,
    viewport,
    logicalWidth: 750,
    logicalHeight: 960,
    now: clock,
  });
  assert.equal(backgroundCalls, 1);
  const waitTexts = waitRecorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.deepEqual(waitTexts, [], "lock_wait modal must not pop up any 已锁定 dialog");

  clock = 2000;
  page.update?.(1000, clock);
  assert.equal(match.getState().phase, "reveal");
  const revealRecorder = createRecordingContext();
  page.render({
    context: revealRecorder.context,
    viewport,
    logicalWidth: 750,
    logicalHeight: 960,
    now: clock,
  });
  assert.equal(backgroundCalls, 2);
  const revealTexts = revealRecorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.ok(revealTexts.some((text) => text.includes(REVEAL_TITLE)));
  assert.equal(revealTexts.join("\n").includes(REVEAL_WAIT_TITLE), false);
});

test("reveal page static boundaries: no host API, network, save, payment or private enemy reads", async () => {
  const pageSource = await readFile(
    path.join(ROOT, "src", "view", "pages", "lock-reveal.ts"),
    "utf8",
  );
  const coreSource = await readFile(
    path.join(ROOT, "src", "core", "reveal", "index.ts"),
    "utf8",
  );
  for (const source of [pageSource, coreSource]) {
    assert.equal(source.includes("tt."), false);
    assert.equal(source.includes("wx."), false);
    assert.equal(source.includes("fetch("), false);
    assert.equal(source.includes("WebSocket"), false);
    assert.equal(source.includes("createSaveStore"), false);
    assert.equal(source.includes("requestPayment"), false);
    assert.equal(source.includes("getSideResourceState"), false);
    assert.equal(source.includes("getSideState"), false);
    assert.equal(source.includes("getSideTechState"), false);
  }
  // Core reveal only consumes the public snapshot fields.
  assert.ok(coreSource.includes("PublicMatchSnapshot"));
  assert.equal(coreSource.includes("RevealSideSummary"), true);
  assert.ok(pageSource.includes("buildLockRevealView"));
});
