import test from "node:test";
import assert from "node:assert/strict";
import {
  createApp,
  createDefaultFrameScheduler,
  createInputDispatcher,
  createPageStack,
  createOverlayManager,
  createRenderLoop,
  computeViewport,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
} from "../src/app/index.ts";
import { DEMO_LAYOUT, createDemoApp } from "../src/app/demo.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import "./fullscreen-cases.mjs";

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

function touchEvent(x, y, id = 1) {
  return {
    changedTouches: [{ identifier: id, screenX: x, screenY: y }],
  };
}

function tapLogical(fake, logicalX, logicalY) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y));
  fake.emitTouch("end", touchEvent(x, y));
}

test("viewport maps 750x1334 logical space onto device screen and backing canvas", () => {
  const portrait = computeViewport({
    screenWidth: 375,
    screenHeight: 667,
    pixelRatio: 2,
  });
  assert.equal(portrait.logicalWidth, LOGICAL_WIDTH);
  assert.equal(portrait.logicalHeight, LOGICAL_HEIGHT);
  assert.equal(portrait.scale, 0.5);
  assert.equal(portrait.offsetX, 0);
  assert.equal(portrait.offsetY, 0);
  assert.equal(portrait.backingWidth, 750);
  assert.equal(portrait.backingHeight, 1334);
  assert.deepEqual(portrait.toLogical(150, 300), { x: 300, y: 600 });

  const tall = computeViewport({
    screenWidth: 400,
    screenHeight: 800,
    pixelRatio: 3,
  });
  assert.equal(tall.scale, 0.533333);
  assert.equal(tall.logicalWidth, LOGICAL_WIDTH);
  assert.equal(tall.logicalHeight, 1500);
  assert.equal(tall.offsetX, 0);
  assert.equal(tall.offsetY, 0);
  assert.equal(tall.backingWidth, 1200);
  assert.equal(tall.backingHeight, 2400);
  const center = tall.toLogical(200, 400);
  assert.ok(Math.abs(center.x - 375) < 0.01);
  assert.ok(Math.abs(center.y - 750) < 0.01);

  const landscape = computeViewport({
    windowWidth: 667,
    windowHeight: 375,
    screenWidth: 1280,
    screenHeight: 800,
    pixelRatio: 2,
  });
  assert.equal(landscape.scale, 0.5997);
  assert.ok(landscape.offsetX > 0);
});

test("page stack and overlay manager keep order and emptiness contracts", () => {
  const stack = createPageStack({ id: "root", render() {} });
  assert.equal(stack.depth(), 1);
  assert.equal(stack.current().id, "root");
  stack.push({ id: "detail", render() {} });
  stack.push({ id: "nested", render() {} });
  assert.deepEqual(
    stack.pages().map((page) => page.id),
    ["root", "detail", "nested"],
  );
  const replaced = stack.replace({ id: "next", render() {} });
  assert.equal(replaced.id, "nested");
  assert.equal(stack.current().id, "next");
  assert.equal(stack.pop().id, "next");
  assert.equal(stack.popToRoot().id, "detail");
  assert.equal(stack.depth(), 1);
  assert.equal(stack.pop().id, "root");
  assert.equal(stack.pop(), null);
  assert.equal(stack.current(), null);

  const overlays = createOverlayManager();
  assert.equal(overlays.isEmpty(), true);
  assert.equal(overlays.pop(), null);
  overlays.push({ id: "a", render() {} });
  overlays.push({ id: "b", render() {} });
  assert.equal(overlays.top().id, "b");
  assert.deepEqual(
    overlays.all().map((overlay) => overlay.id),
    ["a", "b"],
  );
  const removed = overlays.remove("a");
  assert.equal(removed.id, "a");
  assert.deepEqual(
    overlays.all().map((overlay) => overlay.id),
    ["b"],
  );
  assert.equal(overlays.remove("missing"), null);
  const cleared = overlays.clear();
  assert.equal(cleared.length, 1);
  assert.equal(overlays.isEmpty(), true);
});

test("app boot subscribes through Platform and runs a visible-only render loop", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const events = [];
  const home = {
    id: "home",
    onEnter() {
      events.push("home.enter");
    },
    onPause() {
      events.push("home.pause");
    },
    onResume() {
      events.push("home.resume");
    },
    render() {
      events.push("home.render");
    },
    handleBack() {
      events.push("home.back");
      return false;
    },
  };
  const app = createApp({
    platform: fake,
    root: home,
    scheduler,
    now: () => clock,
  });
  assert.equal(app.isBooted(), false);
  assert.equal(scheduler.pendingCount, 0);

  const booted = app.boot();
  assert.equal(booted.ok, true);
  assert.equal(app.isBooted(), true);
  assert.equal(app.getState().currentPageId, "home");
  assert.deepEqual(app.getState().pageStack, ["home"]);
  assert.equal(app.getState().viewport.scale, 0.5);
  assert.equal(app.getState().viewport.backingWidth, 750);
  assert.equal(scheduler.pendingCount, 1);
  assert.deepEqual(events, ["home.enter"]);

  scheduler.runOnce();
  assert.equal(app.getState().frameCount, 1);
  assert.deepEqual(events, ["home.enter", "home.render"]);
  assert.equal(scheduler.pendingCount, 1);

  clock = 1016;
  scheduler.runOnce();
  assert.equal(app.getState().frameCount, 2);

  fake.emitHide();
  assert.equal(app.getState().visible, false);
  assert.equal(scheduler.pendingCount, 0);
  assert.deepEqual(events.slice(-1), ["home.pause"]);

  fake.emitShow({ scene: 1001 });
  assert.equal(app.getState().visible, true);
  assert.equal(scheduler.pendingCount, 1);
  assert.deepEqual(events.slice(-1), ["home.resume"]);

  fake.emitTouch("start", touchEvent(100, 200));
  assert.equal(app.getState().lastInput.type, "start");
  assert.equal(app.getState().lastInput.x, 200);
  assert.equal(app.getState().lastInput.y, 400);

  app.dispose();
  assert.equal(app.getState().disposed, true);
  assert.equal(scheduler.pendingCount, 0);
  fake.emitTouch("start", touchEvent(100, 200));
  assert.equal(app.getState().lastInput.type, "start");

  const second = createApp({ platform: fake, root: home, scheduler });
  assert.equal(second.boot().ok, true);
  second.dispose();
});

test("boot fails cleanly when canvas or touch subscription is unavailable", () => {
  const fake = createLocalPlatform();
  fake.failNext("canvas.createCanvas", "unavailable");
  const app = createApp({ platform: fake, root: { id: "root", render() {} } });
  const failed = app.boot();
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "unavailable");
  assert.equal(app.getState().booted, false);

  const fake2 = createLocalPlatform();
  fake2.failNext("input.onTouch", "no_permission");
  const app2 = createApp({ platform: fake2, root: { id: "root", render() {} } });
  const failed2 = app2.boot();
  assert.equal(failed2.ok, false);
  assert.equal(failed2.code, "no_permission");
  assert.equal(app2.getState().booted, false);
  app2.dispose();
});

test("page navigation runs enter/pause/resume/exit and back falls back to pop", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const events = [];
  const home = {
    id: "home",
    onEnter() {
      events.push("home.enter");
    },
    onPause() {
      events.push("home.pause");
    },
    onResume() {
      events.push("home.resume");
    },
    onExit() {
      events.push("home.exit");
    },
    render() {},
    handleBack() {
      events.push("home.back");
      return false;
    },
  };
  const detail = {
    id: "detail",
    onEnter() {
      events.push("detail.enter");
    },
    onPause() {
      events.push("detail.pause");
    },
    onResume() {
      events.push("detail.resume");
    },
    onExit() {
      events.push("detail.exit");
    },
    render() {},
  };
  const app = createApp({ platform: fake, root: home, scheduler });
  app.boot();
  app.pushPage(detail);
  assert.deepEqual(app.getState().pageStack, ["home", "detail"]);
  assert.deepEqual(events, [
    "home.enter",
    "home.pause",
    "detail.enter",
  ]);

  assert.equal(app.back(), true);
  assert.deepEqual(app.getState().pageStack, ["home"]);
  assert.deepEqual(events.slice(-2), ["detail.exit", "home.resume"]);

  assert.equal(app.back(), false);
  assert.deepEqual(events.slice(-1), ["home.back"]);
  assert.equal(app.getState().pageStack.length, 1);

  app.replacePage(detail);
  assert.deepEqual(app.getState().pageStack, ["detail"]);
  assert.equal(app.popPage(), false);
  assert.equal(app.getState().currentPageId, "detail");
  app.dispose();
});

test("overlays consume input and back before pages; non-dismissible overlays block back", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const pageInputs = [];
  const overlayInputs = [];
  const events = [];
  const page = {
    id: "page",
    render() {},
    onInput(input) {
      pageInputs.push(input.type);
      return false;
    },
  };
  const overlay = {
    id: "confirm",
    onOpen() {
      events.push("open");
    },
    onClose() {
      events.push("close");
    },
    render() {},
    onInput(input) {
      overlayInputs.push(input.type);
      return true;
    },
  };
  const app = createApp({ platform: fake, root: page, scheduler });
  app.boot();

  app.openOverlay(overlay);
  assert.deepEqual(app.getState().overlays, ["confirm"]);
  assert.deepEqual(events, ["open"]);
  fake.emitTouch("start", touchEvent(100, 200));
  fake.emitTouch("end", touchEvent(100, 200));
  assert.deepEqual(overlayInputs, ["start", "end", "tap"]);
  assert.deepEqual(pageInputs, []);

  assert.equal(app.back(), true);
  assert.deepEqual(app.getState().overlays, []);
  assert.deepEqual(events, ["open", "close"]);

  const nonModal = {
    id: "toast",
    modal: false,
    render() {},
  };
  app.openOverlay(nonModal);
  fake.emitTouch("start", touchEvent(100, 200));
  fake.emitTouch("end", touchEvent(100, 200));
  assert.deepEqual(pageInputs, ["start", "end", "tap"]);
  app.closeAllOverlays();

  const blocking = {
    id: "blocking",
    dismissible: false,
    render() {},
  };
  app.openOverlay(blocking);
  assert.equal(app.back(), true);
  assert.deepEqual(app.getState().overlays, ["blocking"]);
  assert.equal(app.closeOverlay(), true);
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.closeOverlay(), false);
  app.dispose();
});

test("input dispatcher emits tap/longPress/cancel and cancels gestures on move", () => {
  const fake = createLocalPlatform();
  let clock = 5000;
  const viewport = computeViewport(fake.canvas.getSystemInfo().value);
  const inputs = [];
  const dispatcher = createInputDispatcher({
    viewport,
    onInput(input) {
      inputs.push(input);
    },
    now: () => clock,
  });

  dispatcher.handleTouch("start", touchEvent(100, 200));
  dispatcher.handleTouch("end", touchEvent(100, 200));
  assert.deepEqual(
    inputs.map((input) => input.type),
    ["start", "end", "tap"],
  );
  assert.equal(inputs[0].x, 200);
  assert.equal(inputs[0].y, 400);

  inputs.length = 0;
  clock = 6000;
  dispatcher.handleTouch("start", touchEvent(100, 200));
  dispatcher.tick(6399);
  assert.deepEqual(inputs.map((input) => input.type), ["start"]);
  dispatcher.tick(6400);
  assert.deepEqual(inputs.map((input) => input.type), ["start", "longPress"]);
  assert.equal(inputs[1].durationMs, 400);
  dispatcher.handleTouch("end", touchEvent(100, 200));
  assert.deepEqual(
    inputs.map((input) => input.type),
    ["start", "longPress", "end"],
  );

  inputs.length = 0;
  clock = 7000;
  dispatcher.handleTouch("start", touchEvent(100, 200));
  dispatcher.handleTouch("move", touchEvent(130, 200));
  dispatcher.handleTouch("end", touchEvent(130, 200));
  assert.deepEqual(
    inputs.map((input) => input.type),
    ["start", "move", "end"],
  );

  inputs.length = 0;
  clock = 8000;
  dispatcher.handleTouch("start", touchEvent(100, 200));
  dispatcher.handleTouch("cancel", touchEvent(100, 200));
  assert.deepEqual(
    inputs.map((input) => input.type),
    ["start", "cancel"],
  );

  inputs.length = 0;
  clock = 9000;
  dispatcher.handleTouch("start", touchEvent(100, 200));
  clock = 9400;
  dispatcher.handleTouch("end", touchEvent(100, 200));
  assert.deepEqual(
    inputs.map((input) => input.type),
    ["start", "longPress", "end"],
  );
  dispatcher.dispose();
  dispatcher.handleTouch("start", touchEvent(100, 200));
  assert.equal(dispatcher.isPressed(), false);
  assert.equal(inputs.length, 3);
});

test("input dispatcher tracks concurrent pointers for pinch gestures", () => {
  const fake = createLocalPlatform();
  const viewport = computeViewport(fake.canvas.getSystemInfo().value);
  const inputs = [];
  const dispatcher = createInputDispatcher({
    viewport,
    onInput(input) {
      inputs.push(input);
    },
    now: () => 1000,
  });

  dispatcher.handleTouch("start", {
    changedTouches: [{ identifier: 1, screenX: 100, screenY: 200 }],
    touches: [{ identifier: 1, screenX: 100, screenY: 200 }],
  });
  dispatcher.handleTouch("start", {
    changedTouches: [{ identifier: 2, screenX: 200, screenY: 200 }],
    touches: [
      { identifier: 1, screenX: 100, screenY: 200 },
      { identifier: 2, screenX: 200, screenY: 200 },
    ],
  });
  assert.deepEqual(
    inputs.map((input) => `${input.type}:${input.pointerId}`),
    ["start:1", "start:2"],
  );
  assert.equal(dispatcher.isPressed(), true);

  dispatcher.handleTouch("move", {
    touches: [
      { identifier: 1, screenX: 80, screenY: 200 },
      { identifier: 2, screenX: 220, screenY: 200 },
    ],
  });
  assert.deepEqual(
    inputs.slice(2).map((input) => `${input.type}:${input.pointerId}`),
    ["move:1", "move:2"],
  );

  dispatcher.handleTouch("end", {
    changedTouches: [{ identifier: 1, screenX: 80, screenY: 200 }],
    touches: [{ identifier: 2, screenX: 220, screenY: 200 }],
  });
  assert.equal(
    inputs.filter((input) => input.type === "end" && input.pointerId === 1).length,
    1,
  );
  assert.equal(
    inputs.some((input) => input.type === "tap" && input.pointerId === 1),
    false,
  );
  assert.equal(dispatcher.isPressed(), true);

  dispatcher.handleTouch("end", {
    changedTouches: [{ identifier: 2, screenX: 220, screenY: 200 }],
    touches: [],
  });
  assert.equal(
    inputs.filter((input) => input.type === "end" && input.pointerId === 2).length,
    1,
  );
  assert.equal(dispatcher.isPressed(), false);
  dispatcher.dispose();
});

test("error boundary isolates render and input failures and recovers on back/tap", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let throwRender = true;
  let throwInput = false;
  const errors = [];
  const page = {
    id: "fragile",
    render() {
      if (throwRender) {
        throw new Error("render boom");
      }
    },
    onInput() {
      if (throwInput) {
        throw new Error("input boom");
      }
    },
  };
  const app = createApp({
    platform: fake,
    root: page,
    scheduler,
    onError(error) {
      errors.push(error);
    },
  });
  app.boot();
  scheduler.runOnce();
  let state = app.getState();
  assert.equal(state.errorActive, true);
  assert.equal(state.errorCount, 1);
  assert.equal(state.lastError.source, "page.render");
  assert.equal(state.lastError.message, "render boom");
  assert.equal(errors.length, 1);
  assert.equal(scheduler.pendingCount, 1);

  scheduler.runOnce();
  state = app.getState();
  assert.equal(state.frameCount, 2);
  assert.equal(state.errorCount, 1);
  assert.equal(state.errorActive, true);

  throwRender = false;
  assert.equal(app.back(), true);
  assert.equal(app.getState().errorActive, false);
  scheduler.runOnce();
  assert.equal(app.getState().errorCount, 1);

  throwInput = true;
  fake.emitTouch("start", touchEvent(100, 200));
  state = app.getState();
  assert.equal(state.errorActive, true);
  assert.equal(state.lastError.source, "page.input");
  assert.equal(state.lastError.message, "input boom");

  throwRender = false;
  throwInput = false;
  fake.emitTouch("end", touchEvent(100, 200));
  fake.emitTouch("start", touchEvent(100, 200));
  assert.equal(app.getState().errorActive, false);
  scheduler.runOnce();
  assert.equal(app.getState().frameCount, 4);
  app.dispose();
});

test("render loop clamps delta, pauses when hidden and uses injected scheduler", () => {
  const scheduler = createManualScheduler();
  let clock = 0;
  const frames = [];
  const loop = createRenderLoop({
    scheduler,
    now: () => clock,
    maxDeltaMs: 100,
    onFrame(delta, at) {
      frames.push([delta, at]);
    },
  });
  assert.equal(loop.isScheduled(), false);
  loop.start();
  assert.equal(loop.isScheduled(), true);

  clock = 1000;
  scheduler.runOnce();
  clock = 2000;
  scheduler.runOnce();
  assert.deepEqual(frames, [
    [0, 1000],
    [100, 2000],
  ]);
  assert.equal(loop.frameCount(), 2);

  loop.setVisible(false);
  assert.equal(loop.isScheduled(), false);
  loop.setVisible(true);
  assert.equal(loop.isScheduled(), true);
  clock = 2016;
  scheduler.runOnce();
  assert.deepEqual(frames[2], [0, 2016]);

  loop.stop();
  assert.equal(loop.isScheduled(), false);
  loop.dispose();
  assert.equal(loop.isScheduled(), false);

  const fallback = createDefaultFrameScheduler({
    requestAnimationFrame(callback) {
      callback();
      return 7;
    },
    cancelAnimationFrame() {},
  });
  let called = 0;
  fallback.request(() => {
    called += 1;
  });
  assert.equal(called, 1);
});

test("local stub demo covers boot -> switch page -> back -> overlay chain", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const app = createDemoApp(fake, { scheduler });
  const booted = app.boot();
  assert.equal(booted.ok, true);
  assert.equal(app.getState().currentPageId, "home");
  scheduler.runOnce();
  assert.ok(app.getState().frameCount >= 1);

  tapLogical(fake, 375, DEMO_LAYOUT.home.detail.y + 55);
  assert.equal(app.getState().currentPageId, "detail");
  scheduler.runOnce();

  assert.equal(app.back(), true);
  assert.equal(app.getState().currentPageId, "home");
  scheduler.runOnce();

  tapLogical(fake, 375, DEMO_LAYOUT.home.overlay.y + 55);
  assert.deepEqual(app.getState().overlays, ["demo-overlay"]);
  scheduler.runOnce();

  tapLogical(
    fake,
    DEMO_LAYOUT.overlay.close.x + 150,
    DEMO_LAYOUT.overlay.close.y + 50,
  );
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().currentPageId, "home");

  assert.equal(app.back(), false);
  assert.equal(app.getState().currentPageId, "home");
  app.dispose();
});
