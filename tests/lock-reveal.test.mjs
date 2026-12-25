import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import {
  REVEAL_AI_PREPARING_LABEL,
  REVEAL_PAGE_ID,
  REVEAL_PLAYER_LOCKED_LABEL,
  REVEAL_SCREEN_ID,
  REVEAL_STATE_IDS,
  REVEAL_WAIT_HINT,
  REVEAL_WAIT_OP_LABEL,
  REVEAL_WAIT_TITLE,
  buildLockRevealView,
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

const REMOVED_REVEAL_COPY = [
  "本轮结果",
  "新兵入场",
  "召出武将",
  "科技选择",
  "跳过展示",
  "展示结束自动进入战斗",
];

test("SCR-07 only resolves the wait state and never exposes a result summary view", () => {
  assert.equal(resolveLockRevealStateId("lock_wait"), REVEAL_STATE_IDS.wait);
  assert.equal(resolveLockRevealStateId("reveal"), null);
  assert.equal(resolveLockRevealStateId("prep"), null);
  assert.equal(resolveLockRevealStateId("battle"), null);
  assert.deepEqual(Object.keys(REVEAL_STATE_IDS), ["wait"]);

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
  assert.equal(waitView.enemyWall.hpText, "5000");
  assert.equal(waitView.enemyWall.percentText, "100%");
  assert.equal(waitView.allyWall.hpText, "5000");
  assert.equal(waitView.allyWall.pendingEntry, 0);
  assert.equal("revealSides" in waitView, false);
  assert.equal("revealTitle" in waitView, false);
  assert.equal("skipLabel" in waitView, false);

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
  const battleSnapshot = match.update(2000);
  assert.equal(battleSnapshot.phase, "battle");
  assert.equal(battleSnapshot.aiLocked, true);
  assert.equal(
    battleSnapshot.transitions.some((entry) => entry.to === "reveal"),
    false,
  );
  const battleView = buildLockRevealView(battleSnapshot, tables);
  assert.equal(battleView.stateId, null);
  assert.equal("revealSides" in battleView, false);
});

test("SCR-07 layout keeps wait topbar, 720x960 stage, wall bands, overlay and ops within 750x1334", () => {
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
      const layout = computeLockRevealLayout(
        theme,
        { stateId: REVEAL_STATE_IDS.wait, chipText: "第 10/10 回合 · 等待" },
        insets,
      );
      assert.equal(layout.screenId, REVEAL_SCREEN_ID);
      assert.equal(layout.stateId, REVEAL_STATE_IDS.wait);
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
      assert.ok(layout.fieldRect.x + layout.fieldRect.width <= 750);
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
      for (const band of [layout.enemyWallBandRect, layout.allyWallBandRect]) {
        assert.ok(band.x >= layout.stageRect.x - 0.5);
        assert.ok(
          band.x + band.width <= layout.stageRect.x + layout.stageRect.width + 0.5,
        );
      }
      assert.equal(layout.opsRect.height, 72);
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
      assert.ok(layout.overlayRect.y + layout.overlayRect.height <= layout.opsRect.y);
      assert.equal("skipButtonRect" in layout, false);
      assert.equal("skipHitRect" in layout, false);
    }
  }
});

test("wait frame renders locked status, no result/skip, and only back/settings are interactive", () => {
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
  for (const removed of REMOVED_REVEAL_COPY) {
    assert.equal(joined.includes(removed), false, `must not render ${removed}`);
  }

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

test("AI opponent path: wait shows until AI locks 1s after player, then enters battle directly", () => {
  let clock = 1000;
  const match = makeMatch();
  assert.equal(match.lock("player", clock).ok, true);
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

  // At 1000ms after player lock, AI locks and battle starts immediately (no 2s reveal).
  clock = 2000;
  page.update?.(1, clock);
  state = page.getState();
  assert.equal(state.aiLocked, true);
  assert.equal(state.enteredBattle, true);
  assert.equal(state.phase, "battle");
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].source, "auto");
  assert.equal(enterEvents[0].stateId, REVEAL_STATE_IDS.wait);
  assert.equal(enterEvents[0].round, 1);
  assert.equal(enterEvents[0].at, 2000);
  assert.equal(match.getState(clock).phase, "battle");
  assert.equal(match.getBattleRecord(1)?.startedAt, 2000);
  assert.equal(stateEvents.length, 1);
  assert.deepEqual(state.seenStateIds, [REVEAL_STATE_IDS.wait]);

  clock = 5000;
  page.update?.(0, clock);
  assert.equal(enterEvents.length, 1);
});

test("re-entering wait page keeps real lock-wait elapsed and enters battle directly when resumed", () => {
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
  assert.equal(first.getState(clock).phase, "lock_wait");
  clock = 2000;
  pageB.update?.(1, clock);
  assert.equal(pageB.getState().aiLocked, true);
  assert.equal(pageB.getState().enteredBattle, true);
  assert.equal(first.getState(clock).phase, "battle");
  assert.equal(first.getBattleRecord(1)?.startedAt, 2000);

  // If the delay already elapsed, returning locks at return time and enters battle directly.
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
  assert.equal(state.aiLocked, true);
  assert.equal(state.enteredBattle, true);
  assert.equal(second.getState(clock).phase, "battle");
  assert.equal(second.getState(clock).phaseEndsAt, 22000);
  assert.equal(second.getBattleRecord(1)?.startedAt, 9000);
});

test("AI-first path enters battle directly when player locks without a wait or reveal phase", () => {
  let clock = 1000;
  const match = makeMatch();
  assert.equal(match.lock("ai", 1000).ok, true);
  let snapshot = match.getState(1000);
  assert.equal(snapshot.phase, "prep");
  assert.equal(snapshot.aiLocked, true);
  assert.equal(match.lock("player", 1200).ok, true);
  snapshot = match.getState(1200);
  assert.equal(snapshot.phase, "battle");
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
  const state = page.getState();
  assert.equal(state.playerLocked, true);
  assert.equal(state.aiLocked, true);
  assert.equal(state.enteredBattle, true);
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].at, 1200);
  assert.equal(match.getState(clock).phase, "battle");
  assert.equal(match.getBattleRecord(1)?.startedAt, 1200);
  assert.deepEqual(stateEvents, []);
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

test("modal presentation keeps the previous background; wait popup renders only when drawn directly", () => {
  const theme = createTheme();
  const match = makeMatch();
  match.lock("player", 1000);
  const waitView = buildLockRevealView(match.getState(1000), tables);
  const waitLayout = computeLockRevealLayout(
    theme,
    { stateId: waitView.stateId, chipText: waitView.chipText },
    { safeTop: 44, safeBottom: 34 },
  );
  let backgroundCalls = 0;
  const recorder = createRecordingContext();
  drawLockRevealModal(
    recorder.context,
    theme,
    waitLayout,
    waitView,
    () => {
      backgroundCalls += 1;
    },
  );
  assert.equal(backgroundCalls, 1);
  const texts = recorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.ok(
    texts.some((text) => text.includes("第 1/10 回合") && text.includes("对手准备中")),
    "modal lock wait shows only a compact top status capsule",
  );
  assert.equal(texts.some((text) => text.includes(REVEAL_WAIT_TITLE)), false);
  const joined = texts.join("\n");
  for (const removed of REMOVED_REVEAL_COPY) {
    assert.equal(joined.includes(removed), false, `must not render ${removed}`);
  }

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

test("modal lock_wait retracts prep drawers and shows only a top status capsule", () => {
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
  assert.ok(
    waitTexts.some((text) => text.includes("对手准备中")),
    "waiting state is a compact top capsule",
  );
  assert.equal(waitTexts.includes(REVEAL_WAIT_TITLE), false, "no 已锁定 card");
  assert.equal(waitTexts.includes(REVEAL_WAIT_HINT), false);
  assert.equal(
    waitTexts.some((text) => text.includes("本轮结果") || text.includes("跳过展示")),
    false,
    "lock_wait modal never shows a result dialog",
  );
  const darkOverlay = waitRecorder.ops.find(
    (entry) =>
      entry.op === "fillRect" &&
      entry.fillStyle === "#182B31" &&
      entry.args[2] === 750 &&
      entry.args[3] === 1334 &&
      entry.globalAlpha >= 1,
  );
  assert.equal(darkOverlay, undefined, "no opaque dark full-screen mask over prep");

  clock = 2000;
  page.update?.(1000, clock);
  assert.equal(match.getState().phase, "battle");
  assert.equal(page.getState().enteredBattle, true);
  const afterRecorder = createRecordingContext();
  page.render({
    context: afterRecorder.context,
    viewport,
    logicalWidth: 750,
    logicalHeight: 960,
    now: clock,
  });
  assert.equal(backgroundCalls, 2);
  const afterTexts = afterRecorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.equal(
    afterTexts.some((text) => text.includes("对手准备中")),
    false,
    "modal capsule disappears once battle starts",
  );
});

test("F-16 wait page static boundaries: no result panel copy, host API, network, save, payment or private enemy reads", async () => {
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
    for (const removed of REMOVED_REVEAL_COPY) {
      assert.equal(source.includes(removed), false, `source must not keep ${removed}`);
    }
    assert.equal(source.includes("SCR07-W02"), false);
    assert.equal(source.includes("REVEAL_SKIP_LABEL"), false);
    assert.equal(source.includes("REVEAL_AUTO_ENTER_MS"), false);
  }
  // Core reveal only consumes the public snapshot fields.
  assert.ok(coreSource.includes("PublicMatchSnapshot"));
  assert.ok(pageSource.includes("buildLockRevealView"));
});
