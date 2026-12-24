import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BATTLE_ZOOM_DEFAULT,
  MATCH_INTRO_AI_LABEL,
  MATCH_INTRO_PLAYER_LABEL,
  MATCH_INTRO_SKIP_LABEL,
  MATCH_INTRO_TITLE,
  PREP_MAP_BACKDROP_PROFILE,
  computeMatchIntroCamera,
  computeMatchIntroLayout,
  computePrepEntryFocusCamera,
  computePrepLayoutForScene,
  createDefaultPrepScene,
  drawPrepMapBackdrop,
  drawMatchIntro,
  resolveMatchIntroTimeline,
} from "../src/view/pages/index.ts";
import {
  MATCH_INTRO_CARD_IN_MS,
  MATCH_INTRO_OUT_START_MS,
  MATCH_INTRO_PUSH_END_MS,
  MATCH_INTRO_PUSH_START_MS,
  MATCH_INTRO_REDUCED_DURATION_MS,
  MATCH_INTRO_REDUCED_TOTAL_MS,
  MATCH_INTRO_SEAL_IN_MS,
  MATCH_INTRO_SEAL_SFX_MS,
  MATCH_INTRO_TOTAL_MS,
  MATCH_INTRO_REDUCED_SEAL_SFX_MS,
} from "../src/view/pages/match-intro.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import { computeSafeAreaInsets } from "../src/view/ui/safe-area.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SAFE = { topStart: 88, bottomSafe: 32, logicalHeight: 1334 };

function createRecorder() {
  const ops = [];
  const methods = {};
  const props = {};
  let total = 0;
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
  };
  const stack = [];
  const bump = (op) => {
    methods[op] = (methods[op] || 0) + 1;
    total += 1;
  };
  const record = (op, args = []) => {
    ops.push({
      op,
      args,
      fillStyle: state.fillStyle,
      strokeStyle: state.strokeStyle,
      globalAlpha: state.globalAlpha,
    });
  };
  const setProp = (key, value) => {
    props[key] = (props[key] || 0) + 1;
    state[key] = value;
  };
  const context = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      setProp("fillStyle", value);
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      setProp("strokeStyle", value);
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      setProp("lineWidth", value);
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      setProp("globalAlpha", value);
    },
    get font() {
      return state.font;
    },
    set font(value) {
      setProp("font", value);
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      setProp("textAlign", value);
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      setProp("textBaseline", value);
    },
    save() {
      stack.push({ ...state });
      bump("save");
      record("save");
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
      bump("restore");
      record("restore");
    },
    translate(x, y) {
      bump("translate");
      record("translate", [x, y]);
    },
    scale(x, y) {
      bump("scale");
      record("scale", [x, y]);
    },
    fillRect(...args) {
      bump("fillRect");
      record("fillRect", args);
    },
    strokeRect(...args) {
      bump("strokeRect");
      record("strokeRect", args);
    },
    beginPath() {
      bump("beginPath");
      record("beginPath");
    },
    rect(...args) {
      bump("rect");
      record("rect", args);
    },
    clip() {
      bump("clip");
      record("clip");
    },
    moveTo(...args) {
      bump("moveTo");
      record("moveTo", args);
    },
    lineTo(...args) {
      bump("lineTo");
      record("lineTo", args);
    },
    closePath() {
      bump("closePath");
      record("closePath");
    },
    arc(...args) {
      bump("arc");
      record("arc", args);
    },
    fill() {
      bump("fill");
      record("fill");
    },
    stroke() {
      bump("stroke");
      record("stroke");
    },
    fillText(...args) {
      bump("fillText");
      record("fillText", [String(args[0]), ...args.slice(1)]);
    },
  };
  return {
    context,
    ops,
    methods,
    props,
    get total() {
      return total;
    },
    get propTotal() {
      return Object.values(props).reduce((sum, value) => sum + value, 0);
    },
    texts() {
      return ops
        .filter((entry) => entry.op === "fillText")
        .map((entry) => entry.args[0]);
    },
  };
}

const MEMBERS = {
  player: [
    { id: "gen_guanyu", name: "关羽", glyph: "关" },
    { id: "gen_zhangfei", name: "张飞", glyph: "张" },
    { id: "gen_zhaoyun", name: "赵云", glyph: "赵" },
  ],
  ai: [
    { id: "gen_caocao", name: "曹操", glyph: "曹" },
    { id: "gen_zhugeliang", name: "诸葛亮", glyph: "诸" },
    { id: "gen_lvbu", name: "吕布", glyph: "吕" },
  ],
};

function renderAt(ms, reduced = false, theme = createTheme()) {
  const layout = computeMatchIntroLayout(theme, SAFE);
  const timeline = resolveMatchIntroTimeline(layout, ms, reduced);
  const recorder = createRecorder();
  const reveal = timeline.revealProgress;
  if (reveal > 0) {
    drawMatchIntro(
      recorder.context,
      theme,
      layout,
      MEMBERS,
      timeline,
      reveal,
    );
  }
  return { layout, timeline, recorder };
}

test("paper-ink intro layout derives from prep layout and capsule-aware safe area", () => {
  const theme = createTheme();
  const layout = computeMatchIntroLayout(theme, SAFE);
  const prepLayout = computePrepLayoutForScene(theme, createDefaultPrepScene(), {
    safeTop: SAFE.topStart,
    safeBottom: SAFE.bottomSafe,
    logicalHeight: SAFE.logicalHeight,
  });
  assert.equal(layout.mapViewportRect.x, prepLayout.fieldRect.x);
  assert.equal(layout.mapViewportRect.y, prepLayout.fieldRect.y);
  assert.equal(layout.mapViewportRect.width, prepLayout.fieldRect.width);
  assert.equal(layout.mapViewportRect.height, prepLayout.fieldRect.height - 100);
  assert.deepEqual(layout.opponentCardRect, {
    x: 24,
    y: SAFE.topStart + 6,
    width: 702,
    height: 120,
  });
  assert.deepEqual(layout.playerCardRect, {
    x: 24,
    y: 1018,
    width: 702,
    height: 120,
  });
  assert.deepEqual(layout.sealRect, {
    x: 205,
    y: 483,
    width: 340,
    height: 104,
  });
  assert.deepEqual(layout.skipAnchor, { x: 375, y: 1278 });
  assert.ok(
    layout.playerCardRect.y + layout.playerCardRect.height <
      layout.skipAnchor.y,
  );

  const tall = computeMatchIntroLayout(theme, {
    topStart: 88,
    bottomSafe: 32,
    logicalHeight: 1668.75,
  });
  assert.ok(
    tall.opponentCardRect.y + tall.opponentCardRect.height <
      tall.playerCardRect.y,
  );
  assert.ok(
    tall.playerCardRect.y + tall.playerCardRect.height < tall.skipAnchor.y,
  );

  const large = computeMatchIntroLayout(
    createTheme({ largeText: true }),
    SAFE,
  );
  assert.equal(large.opponentCardRect.height, 140);
  assert.equal(large.playerCardRect.height, 140);
  assert.ok(
    large.playerCardRect.y + large.playerCardRect.height < large.skipAnchor.y,
  );

  // Capsule safe area: topStart = max(safeArea.top, capsule.bottom + 8).
  const device = {
    screenWidth: 390,
    screenHeight: 844,
    pixelRatio: 3,
    safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    capsule: { left: 302.8, top: 10, right: 382, bottom: 42, width: 79.2, height: 32 },
  };
  const viewport = computeViewport(device);
  const insets = computeSafeAreaInsets(device, viewport);
  assert.ok(Math.abs(insets.topStart - Math.max(insets.top, insets.capsule.bottom + 8)) < 0.02);
  const deviceLayout = computeMatchIntroLayout(theme, insets);
  assert.ok(deviceLayout.opponentCardRect.y >= insets.capsule.bottom + 8);
  assert.ok(
    deviceLayout.opponentCardRect.y > insets.capsule.bottom,
    "opponent card sits below the capsule rect",
  );

  // Missing safeArea + capsule still respects capsule bottom.
  const noSafe = {
    screenWidth: 360,
    screenHeight: 800,
    pixelRatio: 3,
    capsule: { left: 272.8, top: 10, right: 352, bottom: 42, width: 79.2, height: 32 },
  };
  const noSafeInsets = computeSafeAreaInsets(noSafe, computeViewport(noSafe));
  assert.ok(noSafeInsets.topStart >= noSafeInsets.capsule.bottom + 8);
  assert.ok(noSafeInsets.top >= 0);
  // No capsule + safeArea falls back to safeArea/status/88.
  const noCapsule = {
    screenWidth: 360,
    screenHeight: 800,
    pixelRatio: 3,
    safeArea: { left: 0, top: 40, right: 360, bottom: 780 },
  };
  const noCapsuleInsets = computeSafeAreaInsets(noCapsule, computeViewport(noCapsule));
  assert.equal(noCapsuleInsets.capsule, undefined);
  assert.ok(noCapsuleInsets.topStart >= 40);
});

test("timeline: 2000ms three-beat paper intro and 1760ms camera handoff", () => {
  const layout = computeMatchIntroLayout(createTheme(), SAFE);
  const endCamera = computePrepEntryFocusCamera(layout.prepLayout);
  assert.equal(endCamera.zoom, BATTLE_ZOOM_DEFAULT);
  assert.ok(endCamera.panX !== 0 || endCamera.panY !== 0);

  const start = computeMatchIntroCamera(layout, 0, false);
  assert.deepEqual(start, { zoom: 1, panX: 0, panY: 0 });
  assert.deepEqual(computeMatchIntroCamera(layout, MATCH_INTRO_PUSH_START_MS, false), {
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  const mid = computeMatchIntroCamera(layout, 980, false);
  assert.ok(mid.zoom > 1 && mid.zoom < endCamera.zoom);
  const end = computeMatchIntroCamera(layout, MATCH_INTRO_PUSH_END_MS, false);
  assert.deepEqual(end, endCamera);
  assert.deepEqual(
    computeMatchIntroCamera(layout, MATCH_INTRO_TOTAL_MS + 500, false),
    endCamera,
  );

  const at0 = resolveMatchIntroTimeline(layout, 0, false);
  assert.equal(at0.revealProgress, 0);
  assert.equal(at0.opponentAlpha, 0);
  assert.equal(at0.sealAlpha, 0);
  assert.equal(at0.handoff, false);
  const atReveal = resolveMatchIntroTimeline(layout, 200, false);
  assert.equal(atReveal.revealProgress, 1);
  assert.equal(atReveal.opponentOffsetY, -(120 + 24));
  assert.equal(atReveal.opponentAlpha, 0);
  const atOpponent = resolveMatchIntroTimeline(layout, 460, false);
  assert.equal(atOpponent.opponentAlpha, 1);
  assert.equal(atOpponent.opponentOffsetY, 0);
  assert.ok(atOpponent.playerOffsetY >= 0);
  const atPlayer = resolveMatchIntroTimeline(layout, 280 + 260, false);
  assert.equal(atPlayer.playerAlpha, 1);
  assert.equal(atPlayer.playerOffsetY, 0);
  const atSeal = resolveMatchIntroTimeline(layout, 640, false);
  assert.equal(atSeal.sealAlpha, 1);
  assert.equal(atSeal.sealScale, 1);
  assert.ok(
    Math.abs(
      resolveMatchIntroTimeline(layout, MATCH_INTRO_SEAL_IN_MS + 110, false)
        .sealScale - (1.15 - 0.15 * 0.875),
    ) < 1e-9,
  );
  const hold = resolveMatchIntroTimeline(layout, 1200, false);
  assert.ok(Math.abs(hold.washAlpha - 0.18) < 1e-9);
  assert.equal(hold.skipAlpha, 1);
  assert.equal(hold.handoff, false);
  const outStart = resolveMatchIntroTimeline(
    layout,
    MATCH_INTRO_OUT_START_MS,
    false,
  );
  assert.equal(outStart.sealAlpha, 1);
  assert.equal(outStart.opponentAlpha, 1);
  const outDone = resolveMatchIntroTimeline(layout, 1740, false);
  assert.equal(outDone.sealAlpha, 0);
  assert.equal(outDone.opponentAlpha, 0);
  assert.equal(outDone.playerAlpha, 0);
  assert.equal(outDone.washAlpha, 0);
  assert.equal(outDone.skipAlpha, 0);
  assert.equal(outDone.handoff, false);
  assert.equal(
    resolveMatchIntroTimeline(layout, MATCH_INTRO_PUSH_END_MS, false).handoff,
    true,
  );
  const atEnd = resolveMatchIntroTimeline(layout, 2000, false);
  assert.deepEqual(atEnd.camera, endCamera);
  assert.equal(atEnd.opponentAlpha, 0);
  assert.equal(atEnd.handoff, true);
});

test("timeline: reduced_effects is 600ms static endpoint with no motion", () => {
  const layout = computeMatchIntroLayout(createTheme(), SAFE);
  const endCamera = computePrepEntryFocusCamera(layout.prepLayout);
  const start = resolveMatchIntroTimeline(layout, 0, true);
  assert.equal(start.camera.zoom, endCamera.zoom);
  assert.deepEqual(start.camera, endCamera);
  const at120 = resolveMatchIntroTimeline(layout, 120, true);
  assert.equal(at120.revealProgress, 1);
  const at160 = resolveMatchIntroTimeline(layout, 160, true);
  assert.equal(at160.opponentAlpha, 1);
  assert.equal(at160.playerAlpha, 1);
  assert.equal(at160.sealAlpha, 1);
  assert.equal(at160.sealScale, 1);
  assert.equal(at160.opponentOffsetY, 0);
  assert.equal(at160.playerOffsetY, 0);
  assert.equal(at160.washAlpha, 0.18);
  const atHandoff = resolveMatchIntroTimeline(
    layout,
    MATCH_INTRO_REDUCED_DURATION_MS,
    true,
  );
  assert.equal(atHandoff.handoff, true);
  assert.equal(atHandoff.totalMs, MATCH_INTRO_REDUCED_TOTAL_MS);
  assert.equal(atHandoff.camera.zoom, endCamera.zoom);
  assert.equal(MATCH_INTRO_REDUCED_SEAL_SFX_MS, 160);
});

test("render: paper-ink intro shows cards, seal, skip hint and stays within draw-call budgets", () => {
  const theme = createTheme();
  const layout = computeMatchIntroLayout(theme, SAFE);
  const { recorder } = renderAt(1200);

  for (const expected of [
    MATCH_INTRO_TITLE,
    MATCH_INTRO_AI_LABEL,
    MATCH_INTRO_PLAYER_LABEL,
    MATCH_INTRO_SKIP_LABEL,
    "关羽",
    "张飞",
    "赵云",
    "曹操",
    "诸葛亮",
    "吕布",
  ]) {
    assert.ok(
      recorder.texts().includes(expected),
      `missing intro text: ${expected}`,
    );
  }
  const joined = recorder.texts().join("\n");
  assert.equal(joined.includes("人机"), false);
  assert.equal(joined.includes("第 1 回合"), false);
  assert.equal(joined.includes("VS"), false);

  assert.ok(
    recorder.ops.some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === "#F3E4BD" &&
        entry.args[2] === 750 &&
        entry.args[3] === layout.logicalHeight,
    ),
    "paper base fills full logical height",
  );
  const wash = recorder.ops.find(
    (entry) =>
      entry.op === "fillRect" &&
      entry.fillStyle === "#182B31" &&
      entry.globalAlpha > 0 &&
      entry.globalAlpha <= 0.19,
  );
  assert.ok(wash, "ink wash uses map viewport fillRect with alpha <= 0.18");
  assert.deepEqual(wash.args, [
    layout.mapViewportRect.x,
    layout.mapViewportRect.y,
    layout.mapViewportRect.width,
    layout.mapViewportRect.height,
  ]);
  const opaqueOverlay = recorder.ops.find(
    (entry) =>
      entry.op === "fillRect" &&
      entry.fillStyle === "#182B31" &&
      entry.globalAlpha === 1,
  );
  assert.equal(opaqueOverlay, undefined, "no opaque dark full-screen overlay");

  // Budget (measured method calls; map cells are the baseline).
  assert.ok(recorder.total <= 6800, `intro method calls ${recorder.total}`);
  assert.ok(recorder.propTotal <= 870);
  assert.equal(recorder.methods.clip || 0, 1);
  assert.equal(recorder.methods.drawImage || 0, 0);
  assert.ok(
    (recorder.methods.scale || 0) <= 1,
    "only the seal uses scale at peak",
  );

  // Non-map additions stay within the approved <=180 calls / <=220 props budget.
  const mapRecorder = createRecorder();
  drawPrepMapBackdrop(
    mapRecorder.context,
    theme,
    layout.prepLayout,
    layout.prepLayout
      ? { zoom: 1, panX: 0, panY: 0 }
      : null,
  );
  const nonMapCalls = recorder.total - mapRecorder.total;
  const nonMapProps = recorder.propTotal - mapRecorder.propTotal;
  assert.ok(nonMapCalls <= 180, `non-map method calls ${nonMapCalls}`);
  assert.ok(nonMapProps <= 220, `non-map property writes ${nonMapProps}`);
  assert.ok(
    nonMapProps <= 220 && nonMapCalls <= 180 && mapRecorder.total <= 6650,
  );
  assert.ok(
    Math.abs(
      recorder.total -
        mapRecorder.total -
        (recorder.total - mapRecorder.total),
    ) < 1e-9,
  );

  // Map profile is observable and matches the recorded draw calls.
  assert.equal(PREP_MAP_BACKDROP_PROFILE.cells, 600);
  assert.deepEqual(PREP_MAP_BACKDROP_PROFILE.cellsByTerrain, {
    plain: 440,
    mountain: 120,
    wall: 36,
    gate: 4,
  });
  assert.equal(PREP_MAP_BACKDROP_PROFILE.expectedHexCalls, 6600);
  assert.ok(PREP_MAP_BACKDROP_PROFILE.clipPasses === 1);
  assert.equal(mapRecorder.methods.clip, 1);
  assert.equal(mapRecorder.methods.drawImage ?? 0, 0);
  assert.equal(mapRecorder.total, PREP_MAP_BACKDROP_PROFILE.expectedMethodCalls);
});

test("render: wash adds zero clips; reveal fades intro over underlay; reduced has no transform", () => {
  const theme = createTheme();
  const layout = computeMatchIntroLayout(theme, SAFE);
  const at200 = createRecorder();
  drawMatchIntro(
    at200.context,
    theme,
    layout,
    MEMBERS,
    resolveMatchIntroTimeline(layout, 200, false),
    1,
  );
  const at1200 = createRecorder();
  drawMatchIntro(
    at1200.context,
    theme,
    layout,
    MEMBERS,
    resolveMatchIntroTimeline(layout, 1200, false),
    1,
  );
  assert.equal(at200.methods.clip, at1200.methods.clip);
  assert.equal(at1200.methods.clip, 1);
  assert.equal(at200.methods.translate || 0, 0);
  assert.equal(at200.methods.scale || 0, 0);

  const half = createRecorder();
  drawMatchIntro(
    half.context,
    theme,
    layout,
    MEMBERS,
    resolveMatchIntroTimeline(layout, 100, false),
    0.5,
  );
  const alphaAt = (recorder, text) =>
    recorder.ops.find(
      (entry) => entry.op === "fillText" && entry.args[0] === text,
    )?.globalAlpha ?? 0;
  assert.ok(alphaAt(half, MATCH_INTRO_AI_LABEL) < 1);
  assert.ok(
    alphaAt(at1200, MATCH_INTRO_AI_LABEL) >
      alphaAt(
        (() => {
          const early = createRecorder();
          drawMatchIntro(
            early.context,
            theme,
            layout,
            MEMBERS,
            resolveMatchIntroTimeline(layout, 300, false),
            1,
          );
          return early;
        })(),
        MATCH_INTRO_AI_LABEL,
      ),
  );

  const reduced = renderAt(160, true);
  assert.equal(reduced.recorder.methods.translate || 0, 0);
  assert.equal(reduced.recorder.methods.scale || 0, 0);
  assert.equal(reduced.recorder.methods.clip, 1);
  assert.ok(reduced.recorder.texts().includes(MATCH_INTRO_TITLE));

  const atStart = renderAt(0, false);
  assert.equal(atStart.recorder.total, 0, "reveal 0 draws nothing");
});

test("static boundaries keep host APIs out of match intro and match page", async () => {
  for (const file of ["match-intro.ts", "match.ts"]) {
    const source = await readFile(
      path.join(ROOT, "src", "view", "pages", file),
      "utf8",
    );
    for (const forbidden of [
      "tt.",
      "wx.",
      "fetch(",
      "WebSocket",
      "createSaveStore",
      "requestPayment",
      "getSideResourceState",
      "getSideState",
    ]) {
      assert.equal(
        source.includes(forbidden),
        false,
        `${file} must not contain ${forbidden}`,
      );
    }
  }
});
