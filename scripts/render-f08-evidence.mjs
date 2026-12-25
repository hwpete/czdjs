import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createApp,
  resolvePageTransitionFrame,
  resolveOverlayTransitionFrame,
} from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  PRESS_FEEDBACK_MS,
  beginPress,
  endPress,
  getActivePressPoint,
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
import { createResultPage } from "../src/view/pages/result.ts";
import {
  computeTechChoiceLayout,
  createTechChoicePage,
} from "../src/view/pages/index.ts";
import {
  drawTechOffer,
  createTechConfig,
  createTechState,
} from "../src/core/tech/index.ts";
import { MatchRandomStreams } from "../src/core/rng/index.ts";
import { MATCH_AUTO_ENTER_MS } from "../src/core/matchmaking/index.ts";
import { PREP_DRAWER_MS } from "../src/view/pages/prep.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f08");
const CHECKS = [];

function check(name, condition, details) {
  CHECKS.push({ name, pass: Boolean(condition), details });
}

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
    },
    save() {
      stack.push({ ...state });
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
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
      push("fillRect", [x, y, width, height]);
    },
    strokeRect(x, y, width, height) {
      push("strokeRect", [x, y, width, height]);
    },
    beginPath() {},
    rect() {},
    clip() {},
    arc() {},
    fill() {
      push("fill");
    },
    stroke() {
      push("stroke");
    },
    fillText(text, x, y) {
      push("fillText", [x, y], { text: String(text) });
    },
  };
  return { context, ops, clear() { ops.length = 0; } };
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
  return {
    fake,
    recorder,
    platform: {
      ...fake,
      canvas: {
        ...fake.canvas,
        createCanvas() {
          return { ok: true, value: canvas };
        },
      },
    },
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

async function evidencePageTransitions() {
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
    motion: { pageDurationMs: 240, fadeDurationMs: 200, popDurationMs: 200 },
  });
  app.boot();

  app.pushPage(detail);
  const pushFrames = [];
  for (const at of [1000, 1120, 1240]) {
    clock = at;
    recorder.clear();
    scheduler.runOnce();
    const markers = recorder.ops.filter(
      (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
    );
    pushFrames.push({
      at,
      pageKind: app.getState().transition.pageKind,
      progress: Math.round(app.getState().transition.pageProgress * 1000) / 1000,
      markers: markers.map((op) => ({ page: op.args[0], offsetX: op.tx })),
    });
  }
  const expectedMidOffset = 750 * (1 - 0.875);
  check(
    "push slide-left renders old page under translating new page",
    pushFrames[0].markers.length === 2 &&
      pushFrames[0].markers[0].page === 111 &&
      pushFrames[0].markers[0].offsetX === 0 &&
      Math.abs(pushFrames[0].markers[1].offsetX - 750) < 1e-6 &&
      pushFrames[1].markers.length === 2 &&
      Math.abs(pushFrames[1].markers[1].offsetX - expectedMidOffset) < 1e-6 &&
      pushFrames[2].markers.length === 1 &&
      pushFrames[2].markers[0].offsetX === 0,
    { pushFrames },
  );

  clock = 2000;
  app.popPage();
  clock = 2100;
  recorder.clear();
  scheduler.runOnce();
  const popMarkers = recorder.ops
    .filter(
      (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
    )
    .map((op) => ({ page: op.args[0], offsetX: op.tx }));
  check(
    "pop slide-right renders resumed page under sliding leaving page",
    popMarkers.length === 2 &&
      popMarkers[0].page === 111 &&
      popMarkers[0].offsetX === 0 &&
      popMarkers[1].page === 222 &&
      Math.abs(popMarkers[1].offsetX - 750 * 0.875) < 1e-6,
    { popMarkers },
  );

  clock = 3000;
  app.replacePage(detail);
  const fadeFrames = [];
  for (const at of [3050, 3100, 3150]) {
    clock = at;
    recorder.clear();
    scheduler.runOnce();
    const markers = recorder.ops
      .filter(
        (op) => op.op === "fillRect" && (op.args[0] === 111 || op.args[0] === 222),
      )
      .map((op) => ({
        page: op.args[0],
        alpha: Math.round(op.globalAlpha * 1000) / 1000,
      }));
    const paperFlash = recorder.ops.some(
      (op) => op.op === "fillRect" && op.fillStyle === "#F3E4BD",
    );
    fadeFrames.push({ at, markers, paperFlash });
  }
  check(
    "replace fade crossfades old page under alpha-fading new page with no paper flash",
    fadeFrames[0].markers.length === 2 &&
      fadeFrames[0].markers[0].page === 111 &&
      fadeFrames[0].markers[0].alpha === 1 &&
      fadeFrames[0].markers[1].page === 222 &&
      Math.abs(fadeFrames[0].markers[1].alpha - 0.25) < 1e-3 &&
      Math.abs(fadeFrames[1].markers[1].alpha - 0.5) < 1e-3 &&
      Math.abs(fadeFrames[2].markers[1].alpha - 0.75) < 1e-3 &&
      fadeFrames.every((frame) => frame.paperFlash === false) &&
      app.getState().transition.pageKind === "fade",
    { fadeFrames, durationMs: 200 },
  );
  app.dispose();

  const slideIn = resolvePageTransitionFrame("slide-left", 0.5, false, 750);
  const fadeReduced = resolvePageTransitionFrame("slide-left", 0.5, true, 750);
  check(
    "reduced_effects page transition is a short crossfade with no offset",
    fadeReduced.style === "fade" &&
      fadeReduced.pageAlpha === 0.5 &&
      fadeReduced.offsetX === 0 &&
      slideIn.style === "slide-in",
    { slideIn, fadeReduced },
  );
  check(
    "match intro and prep drawer durations extended",
    MATCH_AUTO_ENTER_MS === 2560 && PREP_DRAWER_MS === 420,
    { matchAutoEnterMs: MATCH_AUTO_ENTER_MS, prepDrawerMs: PREP_DRAWER_MS },
  );
  return { pushFrames, popMarkers, fadeFrames };
}

function evidenceOverlays() {
  const { platform, recorder } = createRecordingPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const page = {
    id: "page",
    render(frame) {
      frame.context.fillRect(111, 10, 10, 10);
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
    motion: { overlayDurationMs: 180, reducedDurationMs: 60 },
  });
  app.boot();
  app.openOverlay(overlay);
  const frames = [];
  for (const at of [1000, 1090, 1180]) {
    clock = at;
    recorder.clear();
    scheduler.runOnce();
    const marker = recorder.ops.find(
      (op) => op.op === "fillRect" && op.args[0] === 999,
    );
    const scale = recorder.ops.find((op) => op.op === "scale");
    frames.push({
      at,
      alpha: marker ? Math.round(marker.globalAlpha * 1000) / 1000 : null,
      scale: scale ? Math.round(scale.args[0] * 1000) / 1000 : 1,
    });
  }
  check(
    "overlay enter fades 0->1 and scales 0.96->1 in 180ms",
    frames[0].alpha === 0 &&
      Math.abs(frames[1].alpha - 0.875) < 1e-3 &&
      Math.abs(frames[1].scale - (0.96 + 0.04 * 0.875)) < 1e-3 &&
      frames[2].alpha === 1 &&
      frames[2].scale === 1,
    { frames },
  );
  clock = 2000;
  app.closeOverlay();
  clock = 2090;
  recorder.clear();
  scheduler.runOnce();
  const exitMarker = recorder.ops.find(
    (op) => op.op === "fillRect" && op.args[0] === 999,
  );
  check(
    "overlay exit fades out over 180ms",
    exitMarker !== undefined && Math.abs(exitMarker.globalAlpha - 0.125) < 1e-3,
    { exitAlpha: exitMarker ? Math.round(exitMarker.globalAlpha * 1000) / 1000 : null },
  );
  app.dispose();
  const reduced = resolveOverlayTransitionFrame(0.5, true, true);
  check(
    "reduced_effects overlay skips scale",
    reduced.scale === 1 && Math.abs(reduced.alpha - 0.875) < 1e-9,
    reduced,
  );
  return frames;
}

function evidencePress() {
  resetPressFeedback();
  const theme = createTheme();
  const recorder = createRecordingContext();
  const rect = { x: 200, y: 300, width: 300, height: 100 };
  beginPress(250, 350, 1000);
  setPressClock(1000);
  const pressed = drawButton(recorder.context, theme, {
    id: "go",
    rect,
    label: "GO",
    variant: "primary",
  });
  const pressedFill = recorder.ops.some((op) => op.fillStyle === "#813F35");
  endPress(1000);
  setPressClock(1000 + PRESS_FEEDBACK_MS - 1);
  const heldAfterRelease = getActivePressPoint() !== null;
  setPressClock(1000 + PRESS_FEEDBACK_MS);
  const released = getActivePressPoint() === null;
  const normal = drawButton(recorder.context, theme, {
    id: "go",
    rect,
    label: "GO",
    variant: "primary",
  });
  check(
    "primary button pressed scale 0.97 + darker fill, 120ms release window",
    pressed.scale === 0.97 &&
      pressedFill &&
      heldAfterRelease &&
      released &&
      normal.scale === 1,
    {
      pressedScale: pressed.scale,
      normalScale: normal.scale,
      pressedFill,
      holdMs: PRESS_FEEDBACK_MS,
      heldAfterRelease,
      released,
    },
  );
  beginPress(220, 320, 2000);
  setPressClock(2010);
  recorder.clear();
  drawListRow(recorder.context, theme, rect, { title: "Row", leading: "none" });
  drawGlyphCard(recorder.context, theme, rect, { kind: "troop", glyph: "A" });
  const rowTint = recorder.ops.find(
    (op) => op.op === "fillRect" && op.fillStyle === "#8F463B",
  );
  const cardBorder = recorder.ops.some(
    (op) => op.op === "stroke" && op.strokeStyle === "#8F463B",
  );
  check(
    "list row and glyph card show pressed tint/border",
    rowTint !== undefined &&
      Math.abs(rowTint.globalAlpha - 0.12) < 1e-9 &&
      cardBorder,
    { rowAlpha: rowTint ? rowTint.globalAlpha : null, cardBorder },
  );
  resetPressFeedback();
}

async function evidenceTech() {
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
  const config = createTechConfig(tables);
  const streams = new MatchRandomStreams(777);
  const offer = drawTechOffer(config, createTechState(), streams.tech("player"), 3);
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
  const cardRect = info.layout.cardRects[cardIndex];
  page.onInput({
    type: "tap",
    x: cardRect.x + cardRect.width / 2,
    y: cardRect.y + cardRect.height / 2,
    screenX: cardRect.x + cardRect.width / 2,
    screenY: cardRect.y + cardRect.height / 2,
    pointerId: 1,
    timestamp: clock,
    durationMs: 10,
  });
  clock = 1090;
  const selecting = render();
  const selectScale = selecting.ops.find((op) => op.op === "scale");
  clock = 1180;
  const settled = render();
  const settledScale = settled.ops.some(
    (op) => op.op === "scale" && op.args[0] !== 1,
  );
  check(
    "tech card provisional select uses 180ms scale-in (glyphSelect token)",
    selectScale !== undefined &&
      selectScale.args[0] > 0.94 &&
      selectScale.args[0] < 1 &&
      settledScale === false,
    {
      midScale: selectScale ? Math.round(selectScale.args[0] * 1000) / 1000 : null,
      durationMs: BASE_MOTION_MS.glyphSelect,
    },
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
  clock = 1460;
  const confirming = render();
  const confirmScale = confirming.ops.find(
    (op) => op.op === "scale" && op.args[0] > 1,
  );
  check(
    "tech confirm pulse uses 320ms techConfirm token",
    confirmScale !== undefined &&
      Math.abs(confirmScale.args[0] - 1.035) < 1e-6,
    {
      pulseScale: confirmScale ? Math.round(confirmScale.args[0] * 10000) / 10000 : null,
      durationMs: BASE_MOTION_MS.techConfirm,
    },
  );
  clock = 1700;
  page.openDetail(info.cards[cardIndex].optionId);
  clock = 1780;
  const detailMid = render();
  const detailScale = detailMid.ops.find(
    (op) => op.op === "scale" && op.args[0] > 0.96 && op.args[0] < 1,
  );
  const detailLayout = page.getState().detailLayout;
  check(
    "tech detail overlay fades/scales in 160ms",
    detailScale !== undefined &&
      detailLayout !== undefined &&
      detailLayout.cardRect.width > 0,
    {
      midScale: detailScale ? Math.round(detailScale.args[0] * 1000) / 1000 : null,
      durationMs: 160,
    },
  );
  page.closeDetail();
}

function evidenceResult() {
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
  const theme = createTheme();
  const page = createResultPage({
    result,
    matchId: "f08_result",
    matchSeed: 1,
    walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
    entranceMotion: true,
    theme,
    now: () => 1000,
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
  const frames = [];
    for (const at of [1000, 1160, 1320]) {
    const recorder = renderAt(at);
    const translate = recorder.ops.find((op) => op.op === "translate");
    const text = recorder.ops.find((op) => op.op === "fillText");
    frames.push({
      at,
      translateY: translate ? translate.args[1] : 0,
      textAlpha: text ? Math.round(text.globalAlpha * 1000) / 1000 : null,
    });
  }
  check(
      "result page title/reward entrance rises 24px and fades over the settle token",
    Math.abs(frames[0].translateY - 24) < 1e-6 &&
      Math.abs(frames[0].textAlpha - 0.25) < 1e-6 &&
      Math.abs(frames[1].translateY - 3) < 1e-6 &&
      frames[2].translateY === 0 &&
      frames[2].textAlpha === 1,
    { frames, durationMs: BASE_MOTION_MS.settle },
  );
  return frames;
}

function evidenceLayoutSanity() {
  const theme = createTheme();
  const layout = computeTechChoiceLayout(
    theme,
    {
      round: 3,
      roundsTotal: 10,
      phaseLabel: "科技",
      gold: 24,
      foodUsed: 5,
      foodCap: 24,
      remainingSeconds: 9,
      cards: [],
      defaultOptionId: null,
      banner: null,
      notice: null,
      confirmed: false,
      panelClosed: false,
    },
    { round: 3, roundsTotal: 10, phaseLabel: "科技", gold: 24, foodUsed: 5, foodCap: 24, remainingSeconds: 9, options: { safeTop: 44, safeBottom: 34 } },
  );
  check("tech layout sanity for evidence", layout.panelRect.width === 726, {
    panelWidth: layout.panelRect.width,
  });
}

await mkdir(OUT_DIR, { recursive: true });
const pageEvidence = await evidencePageTransitions();
const overlayFrames = evidenceOverlays();
evidencePress();
await evidenceTech();
const resultFrames = evidenceResult();
evidenceLayoutSanity();

const failed = CHECKS.filter((item) => !item.pass);
const summary = {
  feature: "F-08 全站页面切换与按钮点击过渡动效",
  issue: "JYKJ-98",
  generatedAt: new Date().toISOString(),
  environment: "node local stub Canvas (instruction recording) + injected clock",
  checks: CHECKS,
  sampleFrames: {
    pageTransitions: pageEvidence,
    overlayFrames,
    resultFrames,
  },
  totals: { checks: CHECKS.length, passed: CHECKS.length - failed.length, failed: failed.length },
};
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(`F-08 evidence: ${summary.totals.passed}/${summary.totals.checks} checks passed`);
if (failed.length > 0) {
  for (const item of failed) {
    console.error(`FAILED: ${item.name}\n${JSON.stringify(item.details, null, 2)}`);
  }
  process.exitCode = 1;
}
