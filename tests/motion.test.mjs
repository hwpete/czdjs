import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createApp,
  transitionProgress,
  easeOutCubic,
  resolvePageTransitionFrame,
  resolveOverlayTransitionFrame,
  resolveAppMotion,
  isDuplicateTap,
  pageTransitionDurationMs,
  DEFAULT_PAGE_TRANSITION_MS,
  DEFAULT_FADE_TRANSITION_MS,
  DEFAULT_POP_TRANSITION_MS,
  DEFAULT_OVERLAY_TRANSITION_MS,
  DEFAULT_REDUCED_TRANSITION_MS,
} from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  PRESS_FEEDBACK_MS,
  beginPress,
  endPress,
  getActivePressPoint,
  movePress,
  resetPressFeedback,
  setPressClock,
} from "../src/view/ui/press-feedback.ts";
import {
  BASE_MOTION_MS,
  createTheme,
  drawButton,
  drawGlyphCard,
  drawListRow,
} from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createResultPage } from "../src/view/pages/result.ts";
import { createTechChoicePage } from "../src/view/pages/tech.ts";
import {
  MATCH_ENTER_BATTLE_LABEL,
  MATCH_INTRO_TITLE,
  MATCH_SUCCESS_HINT,
  MATCH_SUCCESS_TITLE,
  MATCH_TITLE,
  computeMatchLayout,
  drawMatch,
} from "../src/view/pages/index.ts";
import { drawTechOffer } from "../src/core/tech/index.ts";
import { createTechConfig, createTechState } from "../src/core/tech/index.ts";
import { MatchRandomStreams } from "../src/core/rng/index.ts";
import { MATCH_AUTO_ENTER_MS } from "../src/core/matchmaking/index.ts";
import { PREP_DRAWER_MS } from "../src/view/pages/prep.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createRecordingContext() {
  const ops = [];
  const stack = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    tx: 0,
    ty: 0,
    sx: 1,
    sy: 1,
  };
  const push = (op, args = [], extra = {}) => {
    ops.push({
      op,
      args,
      globalAlpha: state.globalAlpha,
      tx: state.tx,
      ty: state.ty,
      sx: state.sx,
      fillStyle: state.fillStyle,
      strokeStyle: state.strokeStyle,
      ...extra,
    });
  };
  const context = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      state.fillStyle = value;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      state.strokeStyle = value;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      state.lineWidth = value;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      state.globalAlpha = value;
    },
    get font() {
      return state.font;
    },
    set font(value) {
      state.font = value;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      state.textAlign = value;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      state.textBaseline = value;
    },
    setTransform(a, b, c, d, e, f) {
      state.sx = a;
      state.sy = d;
      state.tx = e;
      state.ty = f;
      push("setTransform", [a, b, c, d, e, f]);
    },
    save() {
      stack.push({ ...state });
      push("save");
    },
    restore() {
      const previous = stack.pop();
      if (previous) {
        Object.assign(state, previous);
      }
      push("restore");
    },
    translate(x, y) {
      state.tx += x * state.sx;
      state.ty += y * state.sy;
      push("translate", [x, y]);
    },
    scale(x, y) {
      state.sx *= x;
      state.sy *= y;
      push("scale", [x, y]);
    },
    fillRect(x, y, width, height) {
      push("fillRect", [x, y, width, height], {
        globalAlpha: state.globalAlpha,
      });
    },
    strokeRect(x, y, width, height) {
      push("strokeRect", [x, y, width, height]);
    },
    beginPath() {
      push("beginPath");
    },
    rect(x, y, width, height) {
      push("rect", [x, y, width, height]);
    },
    clip() {
      push("clip");
    },
    arc(x, y, radius, start, end) {
      push("arc", [x, y, radius, start, end]);
    },
    fill() {
      push("fill");
    },
    stroke() {
      push("stroke");
    },
    fillText(text, x, y) {
      push("fillText", [x, y], {
        text: String(text),
        globalAlpha: state.globalAlpha,
      });
    },
  };
  return {
    context,
    ops,
    clear() {
      ops.length = 0;
    },
  };
}

function createRecordingPlatform() {
  const fake = createLocalPlatform();
  const recorder = createRecordingContext();
  const canvas = {
    width: 0,
    height: 0,
    getContext(type) {
      return type === "2d" ? recorder.context : null;
    },
  };
  const platform = {
    ...fake,
    canvas: {
      ...fake.canvas,
      createCanvas() {
        return { ok: true, value: canvas };
      },
    },
  };
  return { fake, platform, recorder };
}

function matchLayout(theme) {
  return computeMatchLayout(theme, {
    safeTop: 0,
    safeBottom: 0,
    logicalHeight: LOGICAL_HEIGHT,
  });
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

test("motion helpers: defaults, progress, easing, frames and duplicate tap", () => {
  const defaults = resolveAppMotion();
  assert.equal(defaults.enabled, true);
  assert.equal(defaults.pageDurationMs, DEFAULT_PAGE_TRANSITION_MS);
  assert.equal(defaults.fadeDurationMs, DEFAULT_FADE_TRANSITION_MS);
  assert.equal(defaults.popDurationMs, DEFAULT_POP_TRANSITION_MS);
  assert.equal(defaults.overlayDurationMs, DEFAULT_OVERLAY_TRANSITION_MS);
  assert.equal(defaults.reducedDurationMs, DEFAULT_REDUCED_TRANSITION_MS);
  assert.equal(defaults.pushKind, "slide-left");
  assert.equal(defaults.popKind, "slide-right");
  assert.equal(defaults.replaceKind, "fade");
  assert.equal(pageTransitionDurationMs("slide-left", defaults, false), 240);
  assert.equal(pageTransitionDurationMs("fade", defaults, false), 200);
  assert.equal(pageTransitionDurationMs("slide-right", defaults, false), 200);
  assert.equal(pageTransitionDurationMs("slide-left", defaults, true), 60);
  assert.equal(pageTransitionDurationMs("none", defaults, false), 0);

  const disabled = resolveAppMotion({ enabled: false });
  assert.equal(disabled.pageDurationMs, 0);
  assert.equal(disabled.fadeDurationMs, 0);
  assert.equal(disabled.popDurationMs, 0);
  assert.equal(disabled.overlayDurationMs, 0);
  assert.equal(disabled.reducedDurationMs, 0);
  assert.equal(disabled.duplicateTapGuardMs, 0);

  assert.equal(transitionProgress(1000, 0, 1000), 1);
  assert.equal(transitionProgress(1000, 240, 900), 0);
  assert.equal(transitionProgress(1000, 240, 1120), 0.5);
  assert.equal(transitionProgress(1000, 240, 1240), 1);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(Math.abs(easeOutCubic(0.5) - 0.875) < 1e-9);

  const slideIn = resolvePageTransitionFrame("slide-left", 0.5, false, 750);
  assert.equal(slideIn.style, "slide-in");
  assert.ok(Math.abs(slideIn.offsetX - 750 * 0.125) < 1e-9);
  const slideOut = resolvePageTransitionFrame("slide-right", 0.5, false, 750);
  assert.equal(slideOut.style, "slide-out");
  assert.ok(Math.abs(slideOut.offsetX - 750 * 0.875) < 1e-9);
  const fadeEarly = resolvePageTransitionFrame("fade", 0.25, false, 750);
  assert.equal(fadeEarly.style, "fade");
  assert.equal(fadeEarly.pageAlpha, 0.25);
  assert.equal(fadeEarly.offsetX, 0);
  const fadeMid = resolvePageTransitionFrame("fade", 0.5, false, 750);
  assert.equal(fadeMid.style, "fade");
  assert.equal(fadeMid.pageAlpha, 0.5);
  const fadeLate = resolvePageTransitionFrame("fade", 0.75, false, 750);
  assert.equal(fadeLate.style, "fade");
  assert.equal(fadeLate.pageAlpha, 0.75);
  assert.equal(fadeLate.offsetX, 0);
  const reduced = resolvePageTransitionFrame("slide-left", 0.5, true, 750);
  assert.equal(reduced.style, "fade");
  assert.equal(reduced.pageAlpha, 0.5);
  assert.equal(reduced.offsetX, 0);
  assert.equal(resolvePageTransitionFrame("none", 0.5, false, 750).style, "none");
  assert.equal(resolvePageTransitionFrame("fade", 1, false, 750).style, "none");
  assert.equal(MATCH_AUTO_ENTER_MS, 2560);
  assert.equal(PREP_DRAWER_MS, 420);

  const overlayEnter = resolveOverlayTransitionFrame(0.5, false, true);
  assert.ok(Math.abs(overlayEnter.alpha - 0.875) < 1e-9);
  assert.ok(overlayEnter.scale > 0.96 && overlayEnter.scale <= 1);
  const overlayExit = resolveOverlayTransitionFrame(0.5, false, false);
  assert.ok(Math.abs(overlayExit.alpha - 0.125) < 1e-9);
  const overlayReduced = resolveOverlayTransitionFrame(0.5, true, true);
  assert.equal(overlayReduced.scale, 1);

  assert.equal(isDuplicateTap(null, 10, 10, 1000, 1000, 120), false);
  assert.equal(
    isDuplicateTap({ x: 10, y: 10, at: 1000 }, 12, 12, 1100, 1000, 120),
    true,
  );
  assert.equal(
    isDuplicateTap({ x: 10, y: 10, at: 1000 }, 120, 120, 1100, 1000, 120),
    false,
  );
  assert.equal(
    isDuplicateTap({ x: 10, y: 10, at: 1000 }, 12, 12, 1130, 1000, 120),
    false,
  );
});

test("app shell animates push/pop/replace page transitions without delaying navigation", () => {
  const { platform, recorder } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const home = {
    id: "home",
    render(frame) {
      frame.context.fillRect(111, 10, 10, 10);
    },
  };
  const detail = {
    id: "detail",
    render(frame) {
      frame.context.fillRect(222, 10, 10, 10);
    },
  };
  const app = createApp({
    platform,
    root: home,
    scheduler,
    now: () => clock,
    motion: {
      pageDurationMs: 240,
      fadeDurationMs: 240,
      popDurationMs: 240,
      overlayDurationMs: 180,
      reducedDurationMs: 60,
    },
  });
  assert.equal(app.boot().ok, true);

  app.pushPage(detail);
  assert.deepEqual(app.getState().pageStack, ["home", "detail"]);
  assert.equal(app.getState().transition.pageKind, "slide-left");
  assert.equal(app.getState().transition.pageActive, true);
  assert.equal(app.getState().transition.pageProgress, 0);

  recorder.clear();
  clock = 1120;
  scheduler.runOnce();
  const markers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(markers.length, 2, "old and new page both render mid-push");
  const homeMarker = markers.find((op) => op.args[0] === 111);
  const detailMarker = markers.find((op) => op.args[0] === 222);
  assert.equal(homeMarker.tx, 0);
  assert.ok(Math.abs(detailMarker.tx - 750 * 0.125) < 1e-6);
  assert.equal(app.getState().transition.pageActive, true);

  recorder.clear();
  clock = 1240;
  scheduler.runOnce();
  const finalMarkers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(finalMarkers.length, 1);
  assert.equal(finalMarkers[0].args[0], 222);
  assert.equal(finalMarkers[0].tx, 0);
  assert.equal(app.getState().transition.pageActive, false);
  assert.equal(app.getState().transition.pageKind, "none");

  clock = 2000;
  assert.equal(app.popPage(), true);
  assert.equal(app.getState().transition.pageKind, "slide-right");
  recorder.clear();
  clock = 2120;
  scheduler.runOnce();
  const popMarkers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(popMarkers.length, 2);
  assert.equal(popMarkers[0].args[0], 111);
  assert.equal(popMarkers[0].tx, 0);
  assert.equal(popMarkers[1].args[0], 222);
  assert.ok(Math.abs(popMarkers[1].tx - 750 * 0.875) < 1e-6);

  clock = 2240;
  scheduler.runOnce();
  assert.equal(app.getState().transition.pageActive, false);

  clock = 3000;
  app.replacePage(detail);
  assert.equal(app.getState().transition.pageKind, "fade");
  recorder.clear();
  clock = 3060;
  scheduler.runOnce();
  const fadeStartMarkers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(fadeStartMarkers.length, 2, "crossfade keeps old page under new");
  assert.equal(fadeStartMarkers[0].args[0], 111);
  assert.equal(fadeStartMarkers[0].globalAlpha, 1);
  assert.equal(fadeStartMarkers[1].args[0], 222);
  assert.ok(Math.abs(fadeStartMarkers[1].globalAlpha - 0.25) < 1e-6);
  assert.equal(
    recorder.ops.some(
      (op) => op.op === "fillRect" && op.fillStyle === "#F3E4BD",
    ),
    false,
    "crossfade never flashes a full paper scrim",
  );

  recorder.clear();
  clock = 3180;
  scheduler.runOnce();
  const fadeInMarkers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(fadeInMarkers.length, 2);
  assert.equal(fadeInMarkers[0].args[0], 111);
  assert.equal(fadeInMarkers[1].args[0], 222);
  assert.ok(Math.abs(fadeInMarkers[1].globalAlpha - 0.75) < 1e-6);
  assert.equal(fadeInMarkers[1].tx, 0);

  clock = 3240;
  scheduler.runOnce();
  recorder.clear();
  clock = 3300;
  scheduler.runOnce();
  const settledScrim = recorder.ops.find(
    (op) => op.op === "fillRect" && op.fillStyle === "#F3E4BD",
  );
  assert.equal(settledScrim, undefined);
  app.dispose();
});

test("match success shows the retained success screen, then reveals the paper intro over it", () => {
  const theme = createTheme();
  const layout = matchLayout(theme);
  const renderModel = (introElapsedMs) => {
    const recorder = createRecordingContext();
    drawMatch(recorder.context, theme, layout, {
      phase: "success",
      opponentReady: true,
      playerGenerals: [],
      aiGenerals: [],
      failureReason: null,
      autoEnterLabel: "2s",
      autoEnterSeconds: 2,
      introElapsedMs,
    });
    return recorder;
  };
  const start = renderModel(0);
  const startTexts = start.ops.filter((op) => op.op === "fillText").map((op) => op.text);
  assert.ok(startTexts.includes(MATCH_TITLE), "match-success top bar is visible first");
  assert.ok(startTexts.includes(MATCH_SUCCESS_TITLE), "match-success title is retained");
  assert.equal(
    startTexts.includes(MATCH_SUCCESS_HINT),
    false,
    "success screen leaves the skip hint to the paper intro",
  );
  assert.ok(startTexts.includes(MATCH_ENTER_BATTLE_LABEL), "enter-battle button is retained");
  assert.equal(startTexts.includes(MATCH_INTRO_TITLE), false);

  const middle = renderModel(100);
  const middleTexts = middle.ops.filter((op) => op.op === "fillText").map((op) => op.text);
  assert.ok(middleTexts.includes(MATCH_TITLE));
  assert.ok(middleTexts.includes(MATCH_SUCCESS_TITLE), "success screen remains under the reveal");
  assert.equal(middleTexts.includes(MATCH_INTRO_TITLE), false);
  const middlePaper = middle.ops.find(
    (op) =>
      op.op === "fillRect" &&
      op.fillStyle === "#F3E4BD" &&
      op.globalAlpha > 0 &&
      op.globalAlpha < 1,
  );
  assert.ok(middlePaper, "paper layer fades in at half alpha over matching");

  const end = renderModel(640);
  const endTexts = end.ops.filter((op) => op.op === "fillText").map((op) => op.text);
  assert.equal(endTexts.includes(MATCH_TITLE), false, "success screen is gone once reveal completes");
  assert.equal(endTexts.includes(MATCH_SUCCESS_TITLE), false);
  assert.ok(endTexts.includes(MATCH_INTRO_TITLE));
  assert.equal(
    end.ops.some((op) => op.op === "fillRect" && op.fillStyle === "#F3E4BD"),
    true,
  );
});

test("reduced_effects uses short fade-only page and overlay transitions", () => {
  const { platform, recorder } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const home = {
    id: "home",
    render(frame) {
      frame.context.fillRect(111, 10, 10, 10);
    },
  };
  const detail = {
    id: "detail",
    render(frame) {
      frame.context.fillRect(222, 10, 10, 10);
    },
  };
  const overlay = {
    id: "modal",
    render(frame) {
      frame.context.fillRect(999, 20, 10, 10);
    },
  };
  const app = createApp({
    platform,
    root: home,
    scheduler,
    now: () => clock,
    motion: {
      reducedMotion: () => true,
      pageDurationMs: 240,
      overlayDurationMs: 180,
      reducedDurationMs: 60,
    },
  });
  app.boot();

  app.pushPage(detail);
  recorder.clear();
  clock = 1030;
  scheduler.runOnce();
  assert.equal(
    recorder.ops.some((op) => op.op === "translate"),
    false,
    "reduced page transition never translates",
  );
  assert.equal(
    recorder.ops.some((op) => op.op === "scale"),
    false,
    "reduced page transition never scales",
  );
  const reducedMarkers = recorder.ops.filter(
    (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
  );
  assert.equal(reducedMarkers.length, 2, "reduced fade keeps old page under new");
  assert.equal(reducedMarkers[0].args[0], 111);
  assert.equal(reducedMarkers[1].args[0], 222);
  assert.equal(reducedMarkers[1].tx, 0);
  assert.ok(Math.abs(reducedMarkers[1].globalAlpha - 0.5) < 1e-6);
  assert.equal(
    recorder.ops.some(
      (op) => op.op === "fillRect" && op.fillStyle === "#F3E4BD",
    ),
    false,
  );
  clock = 1060;
  scheduler.runOnce();
  assert.equal(app.getState().transition.pageActive, false);

  clock = 2000;
  app.openOverlay(overlay);
  assert.equal(app.getState().transition.overlayAnimations, 1);
  recorder.clear();
  clock = 2030;
  scheduler.runOnce();
  assert.equal(
    recorder.ops.some((op) => op.op === "scale"),
    false,
    "reduced overlay transition never scales",
  );
  const overlayMarker = recorder.ops.find(
    (op) => op.op === "fillRect" && op.args[0] === 999,
  );
  assert.ok(overlayMarker);
  assert.ok(overlayMarker.globalAlpha < 1 && overlayMarker.globalAlpha > 0);
  clock = 2060;
  scheduler.runOnce();
  assert.equal(app.getState().transition.overlayAnimations, 0);

  clock = 3000;
  assert.equal(app.closeOverlay(), true);
  assert.equal(app.getState().transition.overlayAnimations, 1);
  recorder.clear();
  clock = 3030;
  scheduler.runOnce();
  const exiting = recorder.ops.find(
    (op) => op.op === "fillRect" && op.args[0] === 999,
  );
  assert.ok(exiting);
  assert.ok(exiting.globalAlpha < 1);
  clock = 3060;
  scheduler.runOnce();
  assert.equal(app.getState().transition.overlayAnimations, 0);
  app.dispose();
});

test("overlay enter/exit fades and scales without blocking page input", () => {
  const { platform, recorder } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  let pageTaps = 0;
  const page = {
    id: "page",
    render(frame) {
      frame.context.fillRect(111, 10, 10, 10);
    },
    onInput(input) {
      if (input.type === "tap") {
        pageTaps += 1;
      }
      return true;
    },
  };
  const overlay = {
    id: "modal",
    modal: true,
    render(frame) {
      frame.context.fillRect(999, 20, 10, 10);
    },
  };
  const app = createApp({
    platform,
    root: page,
    scheduler,
    now: () => clock,
    motion: { pageDurationMs: 240, overlayDurationMs: 180, reducedDurationMs: 60 },
  });
  app.boot();
  app.openOverlay(overlay);
  assert.equal(app.getState().overlays.length, 1);
  recorder.clear();
  clock = 1090;
  scheduler.runOnce();
  const enterMarker = recorder.ops.find(
    (op) => op.op === "fillRect" && op.args[0] === 999,
  );
  assert.ok(enterMarker);
  assert.ok(enterMarker.globalAlpha > 0.8 && enterMarker.globalAlpha < 1);
  const scaleOp = recorder.ops.find((op) => op.op === "scale");
  assert.ok(scaleOp, "overlay enter scales from 0.96 to 1");
  assert.ok(scaleOp.args[0] > 0.96 && scaleOp.args[0] <= 1);

  clock = 1180;
  scheduler.runOnce();
  assert.equal(app.getState().transition.overlayAnimations, 0);

  clock = 2000;
  assert.equal(app.closeOverlay(), true);
  assert.equal(app.getState().overlays.length, 0);
  recorder.clear();
  clock = 2090;
  scheduler.runOnce();
  const exitMarker = recorder.ops.find(
    (op) => op.op === "fillRect" && op.args[0] === 999,
  );
  assert.ok(exitMarker);
  assert.ok(exitMarker.globalAlpha > 0 && exitMarker.globalAlpha < 0.3);
  clock = 2180;
  scheduler.runOnce();
  assert.equal(app.getState().transition.overlayAnimations, 0);
  assert.equal(
    recorder.ops.some((op) => op.op === "fillRect" && op.args[0] === 999),
    true,
  );

  fakeTap();
  assert.equal(pageTaps, 1);
  app.dispose();

  function fakeTap() {
    tapLogical(platform, 300, 300);
  }
});

test("duplicate tap guard swallows rapid re-tap on the control that navigated", () => {
  const { platform, fake } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  let detailTaps = 0;
  let app;
  const home = {
    id: "home",
    render() {},
    onInput(input) {
      if (input.type === "tap") {
        app.pushPage(detail);
        return true;
      }
      return false;
    },
  };
  const detail = {
    id: "detail",
    render() {},
    onInput(input) {
      if (input.type === "tap") {
        detailTaps += 1;
        return true;
      }
      return false;
    },
  };
  app = createApp({
    platform,
    root: home,
    scheduler,
    now: () => clock,
    motion: { pageDurationMs: 240, duplicateTapGuardMs: 120 },
  });
  app.boot();

  clock = 1000;
  tapLogical(fake, 200, 400);
  assert.deepEqual(app.getState().pageStack, ["home", "detail"]);

  clock = 1050;
  tapLogical(fake, 200, 400);
  assert.equal(detailTaps, 0, "rapid duplicate tap on the same control is swallowed");

  clock = 1060;
  tapLogical(fake, 320, 520);
  assert.equal(detailTaps, 1, "a tap on another control is allowed");

  clock = 1200;
  tapLogical(fake, 200, 400);
  assert.equal(detailTaps, 2, "after the guard window the control works again");
  app.dispose();

  const second = createRecordingPlatform();
  let clock2 = 1000;
  let secondTaps = 0;
  const secondApp = createApp({
    platform: second.platform,
    root: home,
    scheduler,
    now: () => clock2,
    motion: { pageDurationMs: 240, duplicateTapGuardMs: 120 },
  });
  const secondDetail = {
    id: "detail",
    render() {},
    onInput(input) {
      if (input.type === "tap") {
        secondTaps += 1;
        return true;
      }
      return false;
    },
  };
  secondApp.boot();
  clock2 = 1000;
  secondApp.pushPage(secondDetail);
  clock2 = 1010;
  tapLogical(second.fake, 300, 300);
  assert.equal(secondTaps, 1, "programmatic navigation does not guard earlier taps");
  secondApp.dispose();
});

test("transition resolver uses fade for lineup/dex/settings/profile/match routes", () => {
  const { platform } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const fadeIds = new Set(["SCR-02", "SCR-03", "SCR-10", "OVL-06", "SCR-04"]);
  const makePage = (id) => ({
    id,
    render() {},
  });
  const home = makePage("SCR-01");
  const loadout = makePage("SCR-02");
  const dex = makePage("SCR-03");
  const settings = makePage("SCR-10");
  const profile = makePage("OVL-06");
  const match = makePage("SCR-04");
  const comingSoon = makePage("SCR-15");
  const app = createApp({
    platform,
    root: home,
    scheduler,
    now: () => clock,
    motion: {
      pageDurationMs: 240,
      fadeDurationMs: 240,
      popDurationMs: 200,
      overlayDurationMs: 180,
      reducedDurationMs: 60,
    },
    transitionResolver: ({ fromPageId, toPageId }) =>
      (fromPageId !== null && fadeIds.has(fromPageId)) ||
      (toPageId !== null && fadeIds.has(toPageId))
        ? "fade"
        : undefined,
  });
  app.boot();

  clock = 1000;
  app.pushPage(loadout);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.popPage();
  assert.equal(app.getState().transition.pageKind, "fade");

  app.pushPage(dex);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.pushPage(loadout);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.popPage();
  app.popPage();

  app.pushPage(settings);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.pushPage(profile);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.popPage();
  assert.equal(app.getState().transition.pageKind, "fade");
  app.popPage();
  assert.equal(app.getState().transition.pageKind, "fade");

  app.pushPage(match);
  assert.equal(app.getState().transition.pageKind, "fade");
  app.popPage();
  assert.equal(app.getState().transition.pageKind, "fade");

  app.pushPage(comingSoon);
  assert.equal(
    app.getState().transition.pageKind,
    "slide-left",
    "placeholder pages keep the default push transition",
  );
  app.popPage();
  assert.equal(app.getState().transition.pageKind, "slide-right");
  app.dispose();
});

test("button, list row and glyph card show pressed feedback and release after 120ms", () => {
  resetPressFeedback();
  const theme = createTheme();
  const recorder = createRecordingContext();
  const rect = { x: 200, y: 300, width: 300, height: 100 };

  beginPress(250, 350, 1000);
  setPressClock(1000);
  assert.deepEqual(getActivePressPoint(), { x: 250, y: 350 });
  recorder.clear();
  const pressed = drawButton(recorder.context, theme, {
    id: "go",
    rect,
    label: "GO",
    variant: "primary",
  });
  assert.equal(pressed.scale, 0.97);
  assert.ok(recorder.ops.some((op) => op.fillStyle === "#813F35"));
  assert.ok(recorder.ops.some((op) => op.op === "save"));

  endPress(1000);
  setPressClock(1000 + PRESS_FEEDBACK_MS - 1);
  assert.ok(getActivePressPoint() !== null, "quick tap keeps pressed visual for 120ms");
  setPressClock(1000 + PRESS_FEEDBACK_MS);
  assert.equal(getActivePressPoint(), null);
  const normal = drawButton(recorder.context, theme, {
    id: "go",
    rect,
    label: "GO",
    variant: "primary",
  });
  assert.equal(normal.scale, 1);

  beginPress(250, 350, 2000);
  movePress(340, 350);
  assert.equal(getActivePressPoint(), null);

  beginPress(250, 350, 3000);
  const disabled = drawButton(recorder.context, theme, {
    id: "off",
    rect,
    label: "OFF",
    state: "disabled",
  });
  assert.equal(disabled.scale, 1);

  const reducedTheme = createTheme({ reducedMotion: true });
  beginPress(250, 350, 4000);
  setPressClock(4010);
  const reducedPressed = drawButton(recorder.context, reducedTheme, {
    id: "go",
    rect,
    label: "GO",
    variant: "primary",
  });
  assert.equal(reducedPressed.scale, 1, "reduced_effects keeps scale 1 while pressed");
  assert.ok(
    recorder.ops.some((op) => op.fillStyle === "#813F35"),
    "pressed fill still shows without scaling",
  );

  beginPress(220, 320, 5000);
  setPressClock(5010);
  recorder.clear();
  drawListRow(recorder.context, theme, rect, { title: "Row", leading: "none" });
  const rowPress = recorder.ops.find(
    (op) => op.op === "fillRect" && op.fillStyle === "#8F463B",
  );
  assert.ok(rowPress, "list row shows pressed tint");
  assert.ok(Math.abs(rowPress.globalAlpha - 0.12) < 1e-9);

  drawGlyphCard(recorder.context, theme, rect, { kind: "troop", glyph: "A" });
  assert.ok(
    recorder.ops.some((op) => op.op === "fillRect" && op.fillStyle === "#8F463B"),
    "glyph card shows pressed tint",
  );
  assert.ok(
    recorder.ops.some((op) => op.op === "stroke" && op.strokeStyle === "#8F463B"),
    "glyph card shows pressed border",
  );
  resetPressFeedback();
});

test("app shell feeds pointer press state to button rendering", () => {
  const { platform, fake, recorder } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const theme = createTheme();
  const rect = { x: 200, y: 300, width: 300, height: 100 };
  const page = {
    id: "press",
    render(frame) {
      drawButton(frame.context, theme, {
        id: "go",
        rect,
        label: "GO",
        variant: "primary",
      });
    },
  };
  const app = createApp({ platform, root: page, scheduler, now: () => clock });
  app.boot();
  clock = 1000;
  platform.emitTouch("start", touchEvent(250 * 0.5, 350 * 0.5));
  recorder.clear();
  scheduler.runOnce();
  assert.ok(
    recorder.ops.some((op) => op.fillStyle === "#813F35"),
    "pointer down renders the button in pressed state",
  );

  clock = 1040;
  platform.emitTouch("end", touchEvent(250 * 0.5, 350 * 0.5));
  recorder.clear();
  clock = 1050;
  scheduler.runOnce();
  assert.ok(
    recorder.ops.some((op) => op.fillStyle === "#813F35"),
    "quick release keeps pressed state within 120ms",
  );
  recorder.clear();
  clock = 1160;
  scheduler.runOnce();
  assert.equal(
    recorder.ops.some((op) => op.fillStyle === "#813F35"),
    false,
    "pressed state clears after the press window",
  );
  assert.equal(
    recorder.ops.some((op) => op.fillStyle === "#8F463B"),
    true,
  );
  app.dispose();
});

async function readTechTables() {
  const tables = {};
  for (const name of [
    "techs",
    "mode_params",
    "barracks",
    "economy_params",
    "map",
    "characters",
    "units",
    "generals",
    "name_recipes",
  ]) {
    tables[name] = JSON.parse(
      await readFile(
        path.join(ROOT, "config/generated/tables", `${name}.json`),
        "utf8",
      ),
    );
  }
  return tables;
}

test("tech card select/confirm and detail overlay play motion unless reduced", async () => {
  const tables = await readTechTables();
  const config = createTechConfig(tables);
  const streams = new MatchRandomStreams(777);
  const offer = drawTechOffer(config, createTechState(), streams.tech("player"), 3);
  assert.equal(offer.ok, true);
  const systemInfo = {
    screenWidth: 750,
    screenHeight: 1334,
    pixelRatio: 1,
    safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
  };
  let clock = 1000;
  const page = createTechChoicePage({
    config,
    state: offer.state,
    tables,
    systemInfo,
    remainingSeconds: () => 9,
    now: () => clock,
  });
  const viewport = computeViewport(systemInfo);
  const render = () => {
    const recorder = createRecordingContext();
    page.render({
      context: recorder.context,
      viewport,
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      now: clock,
    });
    return recorder;
  };
  const info = page.getState();
  const cardIndex = info.cards.findIndex((card) => !card.isDefault);
  assert.ok(cardIndex >= 0);
  const cardRect = info.layout.cardRects[cardIndex];
  const center = { x: cardRect.x + cardRect.width / 2, y: cardRect.y + cardRect.height / 2 };
  page.onInput({
    type: "tap",
    x: center.x,
    y: center.y,
    screenX: center.x,
    screenY: center.y,
    pointerId: 1,
    timestamp: clock,
    durationMs: 10,
  });
  assert.equal(page.getState().provisionalOptionId, info.cards[cardIndex].optionId);
  clock = 1090;
  const selecting = render();
  const selectScale = selecting.ops.find((op) => op.op === "scale");
  assert.ok(selectScale, "selected card scales up over 180ms");
  assert.ok(selectScale.args[0] > 0.94 && selectScale.args[0] < 1);
  clock = 1180;
  const settled = render();
  assert.equal(
    settled.ops.some((op) => op.op === "scale" && op.args[0] !== 1),
    false,
  );

  clock = 1300;
  const confirmRect = page.getState().layout.confirmButton;
  page.onInput({
    type: "tap",
    x: confirmRect.x + confirmRect.width / 2,
    y: confirmRect.y + confirmRect.height / 2,
    screenX: confirmRect.x + confirmRect.width / 2,
    screenY: confirmRect.y + confirmRect.height / 2,
    pointerId: 1,
    timestamp: clock,
    durationMs: 10,
  });
  assert.equal(page.getState().confirmed, true);
  clock = 1460;
  const confirming = render();
  const confirmScale = confirming.ops.find(
    (op) => op.op === "scale" && op.args[0] > 1,
  );
  assert.ok(confirmScale, "confirm pulses the chosen card over 320ms");

  clock = 1700;
  page.openDetail(info.cards[cardIndex].optionId);
  assert.equal(page.getState().detailOpen, true);
  clock = 1780;
  const detailMid = render();
  const detailScale = detailMid.ops.find(
    (op) => op.op === "scale" && op.args[0] > 0.96 && op.args[0] < 1,
  );
  assert.ok(detailScale, "tech detail fades/scales in over 160ms");
  clock = 1880;
  const detailSettled = render();
  assert.equal(
    detailSettled.ops.some((op) => op.op === "scale" && op.args[0] !== 1),
    false,
  );
  page.closeDetail();

  let reducedClock = 1000;
  const reducedPage = createTechChoicePage({
    config,
    state: offer.state,
    tables,
    systemInfo,
    remainingSeconds: () => 9,
    preferences: { reducedMotion: true },
    now: () => reducedClock,
  });
  const reducedInfo = reducedPage.getState();
  const reducedCard = reducedInfo.layout.cardRects[cardIndex];
  reducedPage.onInput({
    type: "tap",
    x: reducedCard.x + reducedCard.width / 2,
    y: reducedCard.y + reducedCard.height / 2,
    screenX: reducedCard.x + reducedCard.width / 2,
    screenY: reducedCard.y + reducedCard.height / 2,
    pointerId: 1,
    timestamp: reducedClock,
    durationMs: 10,
  });
  reducedClock = 1090;
  const reducedRecorder = createRecordingContext();
  reducedPage.render({
    context: reducedRecorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: reducedClock,
  });
  assert.equal(
    reducedRecorder.ops.some((op) => op.op === "scale"),
    false,
    "reduced_effects skips tech card motion",
  );
});

test("result page entrance motion fades/rises over 320ms and is skipped when reduced", () => {
  const result = {
    outcome: "player_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    aborted: false,
    abortReason: null,
  };
  let clock = 1000;
  const theme = createTheme();
  const page = createResultPage({
    result,
    matchId: "motion_result",
    matchSeed: 1,
    walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
    entranceMotion: true,
    theme,
    now: () => clock,
  });
  page.onEnter();
  const viewport = computeViewport({
    screenWidth: 750,
    screenHeight: 1334,
    pixelRatio: 1,
  });
  const renderAt = (at) => {
    const recorder = createRecordingContext();
    page.render({
      context: recorder.context,
      viewport,
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      now: at,
    });
    return recorder;
  };
  const start = renderAt(1000);
  const startTranslate = start.ops.find(
    (op) => op.op === "translate" && op.args[0] === 0 && op.args[1] > 20,
  );
  assert.ok(startTranslate, "entrance starts with a slight rise");
  const startText = start.ops.find((op) => op.op === "fillText");
  assert.ok(startText.globalAlpha >= 0.25 && startText.globalAlpha < 0.3);

  const middle = renderAt(1000 + BASE_MOTION_MS.settle / 2);
  const middleText = middle.ops.find((op) => op.op === "fillText");
  assert.ok(Math.abs(middleText.globalAlpha - (0.25 + 0.75 * 0.875)) < 1e-6);

  const end = renderAt(1000 + BASE_MOTION_MS.settle);
  assert.equal(
    end.ops.some((op) => op.op === "translate"),
    false,
    "entrance finishes after settle token",
  );
  const endText = end.ops.find((op) => op.op === "fillText");
  assert.equal(endText.globalAlpha, 1);

  let reducedClock = 2000;
  const reducedPage = createResultPage({
    result,
    matchId: "motion_result_reduced",
    matchSeed: 1,
    walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
    entranceMotion: true,
    preferences: { reducedMotion: true },
    now: () => reducedClock,
  });
  reducedPage.onEnter();
  const reducedRecorder = createRecordingContext();
  reducedPage.render({
    context: reducedRecorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: reducedClock,
  });
  assert.equal(
    reducedRecorder.ops.some((op) => op.op === "translate"),
    false,
  );
  const reducedText = reducedRecorder.ops.find((op) => op.op === "fillText");
  assert.equal(reducedText.globalAlpha, 1);
});
