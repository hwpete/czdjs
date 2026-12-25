import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MATCH_ENTER_BATTLE_LABEL,
  MATCH_INTRO_AI_LABEL,
  MATCH_INTRO_PLAYER_LABEL,
  MATCH_INTRO_SKIP_LABEL,
  MATCH_INTRO_TITLE,
  MATCH_SUCCESS_AUTO_ENTER_MS,
  MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS,
  MATCH_SUCCESS_SCREEN_MS,
  MATCH_SUCCESS_SCREEN_REDUCED_MS,
  MATCH_SUCCESS_SUBTITLE,
  MATCH_SUCCESS_TITLE,
  PREP_MAP_BACKDROP_PROFILE,
  computeMatchIntroLayout,
  computeMatchLayout,
  computePrepEntryFocusCamera,
  computePrepLayoutForScene,
  createDefaultPrepScene,
  drawPrep,
  drawPrepMapBackdrop,
  drawMatch,
  resolveMatchIntroTimeline,
  drawMatchIntro,
} from "../src/view/pages/index.ts";
import {
  MATCH_INTRO_AUTO_ENTER_MS,
  MATCH_INTRO_PUSH_END_MS,
  MATCH_INTRO_REDUCED_HANDOFF_MS,
  MATCH_INTRO_REDUCED_TOTAL_MS,
  MATCH_INTRO_TOTAL_MS,
} from "../src/view/pages/match-intro.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import {
  MATCH_ALLY_FACE,
  MATCH_ALLY_LABEL,
  MATCH_OPPONENT_FACE,
  MATCH_OPPONENT_LABEL,
  MATCH_OPPONENT_READY_STAT,
  MATCH_PLAYER_READY_STAT,
} from "../src/core/matchmaking/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f08", "intro");
const SAFE = { topStart: 88, bottomSafe: 32, logicalHeight: 1334 };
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

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function createSvgRecorder() {
  const methods = {};
  const props = {};
  const defs = [];
  const body = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    a: 1,
    d: 1,
    e: 0,
    f: 0,
    clip: null,
  };
  const stack = [];
  let clipSeq = 0;
  let pendingRect = null;
  let currentPath = null;
  let pathKind = null;
  let moveX = 0;
  let moveY = 0;
  let commandX = 0;
  let commandY = 0;
  const bump = (name) => {
    methods[name] = (methods[name] || 0) + 1;
  };
  const prop = (name, value) => {
    props[name] = (props[name] || 0) + 1;
    state[name] = value;
  };
  const point = (x, y) => ({
    x: state.e + state.a * x,
    y: state.f + state.d * y,
  });
  const clipAttr = () =>
    state.clip ? ` clip-path="url(#${state.clip})"` : "";
  const opacityAttr = () =>
    state.globalAlpha < 1
      ? ` opacity="${Math.round(state.globalAlpha * 1000) / 1000}"`
      : "";
  const emitRect = (x, y, width, height, mode) => {
    const p = point(x, y);
    const w = state.a * width;
    const h = state.d * height;
    if (mode === "fill") {
      body.push(
        `<rect x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${esc(state.fillStyle)}"${opacityAttr()}${clipAttr()}/>`,
      );
    } else {
      body.push(
        `<rect x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${state.lineWidth}"${opacityAttr()}${clipAttr()}/>`,
      );
    }
  };
  const emitPath = (mode) => {
    if (!currentPath) {
      return;
    }
    if (currentPath.kind === "circle") {
      const p = point(currentPath.cx, currentPath.cy);
      const r = Math.abs(state.a) * currentPath.r;
      body.push(
        `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="${r.toFixed(2)}" fill="${mode === "fill" ? esc(state.fillStyle) : "none"}"${mode === "stroke" ? ` stroke="${esc(state.strokeStyle)}" stroke-width="${state.lineWidth}"` : ""}${opacityAttr()}${clipAttr()}/>`,
      );
      return;
    }
    if (currentPath.points.length < 2) {
      return;
    }
    const pts = currentPath.points
      .map(([x, y]) => {
        const p = point(x, y);
        return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
      })
      .join(" ");
    body.push(
      `<polygon points="${pts}" fill="${mode === "fill" ? esc(state.fillStyle) : "none"}"${mode === "stroke" ? ` stroke="${esc(state.strokeStyle)}" stroke-width="${state.lineWidth}"` : ""}${opacityAttr()}${clipAttr()}/>`,
    );
  };
  const context = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      prop("fillStyle", value);
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      prop("strokeStyle", value);
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      prop("lineWidth", value);
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      prop("globalAlpha", value);
    },
    get font() {
      return state.font;
    },
    set font(value) {
      prop("font", value);
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      prop("textAlign", value);
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      prop("textBaseline", value);
    },
    save() {
      stack.push({ ...state });
      bump("save");
    },
    restore() {
      const previous = stack.pop();
      if (previous) {
        Object.assign(state, previous);
      }
      bump("restore");
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      bump("quadraticCurveTo");
      commandX = x;
      commandY = y;
      if (currentPath?.kind === "polygon") {
        currentPath.points.push([x, y]);
      }
    },
    arcTo(x1, y1, x2, y2, r) {
      bump("arcTo");
      commandX = x2;
      commandY = y2;
      if (currentPath?.kind === "polygon") {
        currentPath.points.push([x2, y2]);
      }
    },
    ellipse() {
      bump("ellipse");
      currentPath = { kind: "circle", cx: 0, cy: 0, r: 0 };
    },
    rotate() {
      bump("rotate");
    },
    setTransform() {
      bump("setTransform");
    },
    resetTransform() {
      bump("resetTransform");
    },
    setLineDash() {
      bump("setLineDash");
    },
    measureText(text) {
      bump("measureText");
      return { width: String(text).length * 10 };
    },
    translate(x, y) {
      bump("translate");
      state.e += x * state.a;
      state.f += y * state.d;
    },
    scale(x, y) {
      bump("scale");
      state.a *= x;
      state.d *= y;
    },
    fillRect(x, y, width, height) {
      bump("fillRect");
      emitRect(x, y, width, height, "fill");
    },
    strokeRect(x, y, width, height) {
      bump("strokeRect");
      emitRect(x, y, width, height, "stroke");
    },
    beginPath() {
      bump("beginPath");
      pathKind = "polygon";
      currentPath = { kind: "polygon", points: [] };
      pendingRect = null;
    },
    rect(x, y, width, height) {
      bump("rect");
      pendingRect = { x, y, width, height };
    },
    clip() {
      bump("clip");
      if (pendingRect) {
        clipSeq += 1;
        const id = `clip${clipSeq}`;
        defs.push(
          `<clipPath id="${id}"><rect x="${pendingRect.x}" y="${pendingRect.y}" width="${pendingRect.width}" height="${pendingRect.height}"/></clipPath>`,
        );
        state.clip = id;
        pendingRect = null;
      }
    },
    moveTo(x, y) {
      bump("moveTo");
      commandX = x;
      commandY = y;
      moveX = x;
      moveY = y;
      if (currentPath?.kind === "polygon") {
        currentPath.points.push([x, y]);
      }
    },
    lineTo(x, y) {
      bump("lineTo");
      commandX = x;
      commandY = y;
      if (currentPath?.kind === "polygon") {
        currentPath.points.push([x, y]);
      }
    },
    closePath() {
      bump("closePath");
      if (currentPath?.kind === "polygon") {
        currentPath.points.push([moveX, moveY]);
      }
    },
    arc(cx, cy, r, start, end) {
      bump("arc");
      commandX = cx + r * Math.cos(start);
      commandY = cy + r * Math.sin(start);
      if (Math.abs(end - start) >= Math.PI * 2 - 1e-6) {
        currentPath = { kind: "circle", cx, cy, r };
        pathKind = "circle";
      }
    },
    fill() {
      bump("fill");
      emitPath("fill");
    },
    stroke() {
      bump("stroke");
      emitPath("stroke");
    },
    fillText(text, x, y) {
      bump("fillText");
      const p = point(x, y);
      const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(state.font);
      const size = sizeMatch ? Number(sizeMatch[1]) : 20;
      const weight = /bold/i.test(state.font) ? "bold" : "normal";
      const family = /serif/.test(state.font) && !/sans-serif/.test(state.font)
        ? "serif"
        : "sans-serif";
      const anchor =
        state.textAlign === "center"
          ? "middle"
          : state.textAlign === "right"
            ? "end"
            : "start";
      const baseline =
        state.textBaseline === "middle"
          ? "central"
          : state.textBaseline === "top"
            ? "text-before-edge"
            : "text-after-edge";
      body.push(
        `<text x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" fill="${esc(state.fillStyle)}" font-weight="${weight}" font-size="${(size * Math.abs(state.d)).toFixed(2)}" font-family="${family}" text-anchor="${anchor}" dominant-baseline="${baseline}"${opacityAttr()}${clipAttr()}>${esc(text)}</text>`,
      );
    },
  };
  return {
    context,
    methods,
    props,
    defs,
    body,
    get methodCalls() {
      return Object.values(methods).reduce((sum, value) => sum + value, 0);
    },
    get propertyWrites() {
      return Object.values(props).reduce((sum, value) => sum + value, 0);
    },
    get clipCalls() {
      return methods.clip || 0;
    },
    get drawImageCalls() {
      return methods.drawImage || 0;
    },
    toSvg(logicalHeight) {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="750" height="${logicalHeight}" viewBox="0 0 750 ${logicalHeight}">`,
        ...(defs.length > 0 ? [`<defs>${defs.join("")}</defs>`] : []),
        `<rect x="0" y="0" width="750" height="${logicalHeight}" fill="#F3E4BD"/>`,
        ...body,
        "</svg>",
      ].join("\n");
    },
  };
}

const theme = createTheme();
const layout = computeMatchIntroLayout(theme, SAFE);
const endCamera = computePrepEntryFocusCamera(layout.prepLayout);
const mapRecorder = createSvgRecorder();
drawPrepMapBackdrop(
  mapRecorder.context,
  theme,
  layout.prepLayout,
  { zoom: 1, panX: 0, panY: 0 },
);

const frames = [];
const svgTimes = new Set([640, 1200, 1760]);
const reducedSvgTimes = new Set([160, 540]);

function recordFrame(ms, reduced) {
  const timeline = resolveMatchIntroTimeline(layout, ms, reduced);
  const recorder = createSvgRecorder();
  if (timeline.revealProgress > 0) {
    drawMatchIntro(
      recorder.context,
      theme,
      layout,
      MEMBERS,
      timeline,
      timeline.revealProgress,
    );
  }
  const nonMapCalls = recorder.methodCalls - mapRecorder.methodCalls;
  const nonMapProps = recorder.propertyWrites - mapRecorder.propertyWrites;
  const checks = {
    methodCalls: { value: recorder.methodCalls, limit: 8600 },
    propertyWrites: { value: recorder.propertyWrites, limit: 3000 },
    clipCalls: { value: recorder.clipCalls, limit: 1 },
    drawImageCalls: { value: recorder.drawImageCalls, limit: 0 },
    nonMapCalls: { value: nonMapCalls, limit: 2000 },
    nonMapProps: { value: nonMapProps, limit: 2500 },
    mapMethodCalls: { value: mapRecorder.methodCalls, limit: 6650 },
  };
  for (const check of Object.values(checks)) {
    check.pass = check.value <= check.limit;
  }
  const texts = recorder.body
    .filter((line) => line.startsWith("<text "))
    .map((line) => line.replace(/<[^>]+>/g, ""));
  return {
    elapsedMs: timeline.elapsedMs,
    reducedMotion: reduced,
    revealProgress: Math.round(timeline.revealProgress * 1000) / 1000,
    camera: timeline.camera,
    texts,
    checks,
    pass: Object.values(checks).every((check) => check.pass),
    svg: recorder.toSvg(layout.logicalHeight),
  };
}

await mkdir(OUT_DIR, { recursive: true });
for (const ms of [100, 200, 460, 640, 1200, 1760, 2300, 2360, 2540, 2560, 2800]) {
  const frame = recordFrame(ms, false);
  const shouldWriteSvg = svgTimes.has(ms);
  frames.push({
    elapsedMs: frame.elapsedMs,
    reducedMotion: false,
    revealProgress: frame.revealProgress,
    camera: frame.camera,
    texts: frame.texts,
    checks: frame.checks,
    pass: frame.pass,
    svg: shouldWriteSvg
      ? `evidence/f08/intro/frame-${String(ms).padStart(4, "0")}.svg`
      : null,
  });
  if (shouldWriteSvg) {
    await writeFile(
      path.join(OUT_DIR, `frame-${String(ms).padStart(4, "0")}.svg`),
      `${frame.svg}\n`,
      "utf8",
    );
  }
}
for (const ms of [60, 120, 160, 540, 600]) {
  const frame = recordFrame(ms, true);
  const shouldWriteSvg = reducedSvgTimes.has(ms);
  frames.push({
    elapsedMs: frame.elapsedMs,
    reducedMotion: true,
    revealProgress: frame.revealProgress,
    camera: frame.camera,
    texts: frame.texts,
    checks: frame.checks,
    pass: frame.pass,
    svg: shouldWriteSvg
      ? `evidence/f08/intro/frame-reduced-${String(ms).padStart(3, "0")}.svg`
      : null,
  });
  if (shouldWriteSvg) {
    await writeFile(
      path.join(OUT_DIR, `frame-reduced-${String(ms).padStart(3, "0")}.svg`),
      `${frame.svg}\n`,
      "utf8",
    );
  }
}

// Same-base handoff: prep first frame (handoffFade=0) draws only paper + map.
const defaultScene = createDefaultPrepScene();
const prepLayout = computePrepLayoutForScene(theme, defaultScene, {
  safeTop: SAFE.topStart,
  safeBottom: SAFE.bottomSafe,
  logicalHeight: SAFE.logicalHeight,
});
const handoffStart = createSvgRecorder();
drawPrep(handoffStart.context, theme, prepLayout, defaultScene, 0, null, 0, null, {
  handoffFade: 0,
});
const handoffMid = createSvgRecorder();
drawPrep(handoffMid.context, theme, prepLayout, defaultScene, 0, null, 0, null, {
  handoffFade: 0.5,
});
const reducedTheme = createTheme({ reducedMotion: true });
const handoffReducedMid = createSvgRecorder();
drawPrep(
  handoffReducedMid.context,
  reducedTheme,
  prepLayout,
  defaultScene,
  0,
  null,
  1,
  null,
  { handoffFade: 0.5 },
);
const handoffDone = createSvgRecorder();
drawPrep(handoffDone.context, theme, prepLayout, defaultScene, 0, null, 1, null, {
  handoffFade: 1,
});
const handoffChecks = {
  firstFrameMethodCalls: {
    value: handoffStart.methodCalls,
    limit: 6650,
    pass: handoffStart.methodCalls <= 6650,
  },
  firstFrameClipCalls: {
    value: handoffStart.clipCalls,
    limit: 1,
    pass: handoffStart.clipCalls <= 1,
  },
  firstFrameNoText: {
    value: handoffStart.methods.fillText || 0,
    limit: 0,
    pass: (handoffStart.methods.fillText || 0) === 0,
  },
  handoffTotalStageMethodCalls: {
    value: handoffDone.methodCalls,
    limit: 8600,
    pass: handoffDone.methodCalls <= 8600,
  },
  handoffNormalMidMovesDrawers: {
    value: handoffMid.methods.translate || 0,
    limit: 2,
    pass: (handoffMid.methods.translate || 0) === 2,
  },
  handoffReducedMidNoTransform: {
    value:
      (handoffReducedMid.methods.translate || 0) +
      (handoffReducedMid.methods.scale || 0),
    limit: 0,
    pass:
      (handoffReducedMid.methods.translate || 0) === 0 &&
      (handoffReducedMid.methods.scale || 0) === 0,
  },
};

// Retained match-success screen (SCR-04b) shown before the paper intro.
const matchLayout = computeMatchLayout(theme, {
  safeTop: SAFE.topStart,
  safeBottom: SAFE.bottomSafe,
  logicalHeight: SAFE.logicalHeight,
});
const successRecorder = createSvgRecorder();
drawMatch(successRecorder.context, theme, matchLayout, {
  phase: "success",
  opponentReady: true,
  playerGenerals: MEMBERS.player,
  aiGenerals: MEMBERS.ai,
  failureReason: null,
  autoEnterLabel: "3s",
  autoEnterSeconds: 3,
  autoEnterProgress: 1,
  introElapsedMs: 0,
});
const successTexts = successRecorder.body
  .filter((line) => line.startsWith("<text "))
  .map((line) => line.replace(/<[^>]+>/g, ""));
const successJoined = successTexts.join("\n");
const successChecks = {
  successTitle: {
    pass: successJoined.includes(MATCH_SUCCESS_TITLE),
    details: { expected: MATCH_SUCCESS_TITLE },
  },
  successSubtitle: {
    pass: !successJoined.includes(MATCH_SUCCESS_SUBTITLE),
    details: { expectedAbsent: MATCH_SUCCESS_SUBTITLE },
  },
  representativeFaces: {
    pass:
      successJoined.includes(MATCH_ALLY_FACE) &&
      successJoined.includes(MATCH_OPPONENT_FACE) &&
      successJoined.includes(MATCH_ALLY_LABEL) &&
      successJoined.includes(MATCH_OPPONENT_LABEL),
  },
  matchingSquadsKept: {
    pass: MEMBERS.player.concat(MEMBERS.ai).every((member) => successJoined.includes(member.name)),
  },
  noSkipHint: {
    pass: !successJoined.includes("点击「进入战斗」立即进入") && !successJoined.includes("AI"),
  },
  enterButton: {
    pass: successJoined.includes(MATCH_ENTER_BATTLE_LABEL),
  },
  notPaperIntro: {
    pass: !successJoined.includes(MATCH_INTRO_TITLE),
  },
};

// Large-text + high-contrast intro frame (approved accessibility combination).
const accessTheme = createTheme({ largeText: true, highContrast: true });
const accessLayout = computeMatchIntroLayout(accessTheme, SAFE);
const accessRecorder = createSvgRecorder();
const accessTimeline = resolveMatchIntroTimeline(accessLayout, 1200, false);
drawMatchIntro(
  accessRecorder.context,
  accessTheme,
  accessLayout,
  MEMBERS,
  accessTimeline,
  accessTimeline.revealProgress,
);
const accessChecks = {
  methodCalls: { value: accessRecorder.methodCalls, limit: 8600 },
  propertyWrites: { value: accessRecorder.propertyWrites, limit: 3000 },
  clipCalls: { value: accessRecorder.clipCalls, limit: 1 },
  drawImageCalls: { value: accessRecorder.drawImageCalls, limit: 0 },
};
for (const check of Object.values(accessChecks)) {
  check.pass = check.value <= check.limit;
}
await writeFile(
  path.join(OUT_DIR, "frame-large-contrast.svg"),
  `${accessRecorder.toSvg(accessLayout.logicalHeight)}\n`,
  "utf8",
);

// Skip exit mid-frame: overlays fade while camera settles to the prep endpoint.
const skipRecorder = createSvgRecorder();
const skipTimeline = resolveMatchIntroTimeline(layout, 1200, false, {
  skipProgress: 0.5,
});
drawMatchIntro(
  skipRecorder.context,
  theme,
  layout,
  MEMBERS,
  skipTimeline,
  skipTimeline.revealProgress,
);
await writeFile(
  path.join(OUT_DIR, "frame-skip-mid.svg"),
  `${skipRecorder.toSvg(layout.logicalHeight)}\n`,
  "utf8",
);
await writeFile(
  path.join(OUT_DIR, "frame-success-screen.svg"),
  `${successRecorder.toSvg(matchLayout.logicalHeight)}\n`,
  "utf8",
);

const checks = [
  {
    name: "match-success screen retained before paper intro",
    pass: Object.values(successChecks).every((check) => check.pass),
    details: successChecks,
  },
  {
    name: "success screen hold and total auto-enter durations",
    pass:
      MATCH_SUCCESS_SCREEN_MS === 1000 &&
      MATCH_SUCCESS_SCREEN_REDUCED_MS === 300 &&
      MATCH_SUCCESS_AUTO_ENTER_MS === 1000 + 2560 &&
      MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS === 300 + 540,
    details: {
      screenMs: MATCH_SUCCESS_SCREEN_MS,
      screenReducedMs: MATCH_SUCCESS_SCREEN_REDUCED_MS,
      autoEnterMs: MATCH_SUCCESS_AUTO_ENTER_MS,
      reducedAutoEnterMs: MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS,
    },
  },
  {
    name: "map backdrop matches profile",
    pass:
      mapRecorder.methodCalls === PREP_MAP_BACKDROP_PROFILE.expectedMethodCalls &&
      mapRecorder.clipCalls === PREP_MAP_BACKDROP_PROFILE.clipPasses &&
      mapRecorder.drawImageCalls === 0,
    details: {
      methodCalls: mapRecorder.methodCalls,
      expected: PREP_MAP_BACKDROP_PROFILE.expectedMethodCalls,
      clipCalls: mapRecorder.clipCalls,
      profile: PREP_MAP_BACKDROP_PROFILE,
    },
  },
  {
    name: "normal intro camera settles on prep entry focus by push end and holds static",
    pass:
      JSON.stringify(resolveMatchIntroTimeline(layout, MATCH_INTRO_PUSH_END_MS, false).camera) ===
        JSON.stringify(endCamera) &&
      JSON.stringify(resolveMatchIntroTimeline(layout, MATCH_INTRO_AUTO_ENTER_MS, false).camera) ===
        JSON.stringify(endCamera) &&
      endCamera.zoom === 2,
    details: { endCamera, pushEndMs: MATCH_INTRO_PUSH_END_MS },
  },
  {
    name: "large_text + high_contrast intro frame within budget",
    pass: Object.values(accessChecks).every((check) => check.pass),
    details: accessChecks,
  },
  {
    name: "skip exit frame fades overlays and advances camera",
    pass:
      skipTimeline.opponentAlpha < resolveMatchIntroTimeline(layout, 1200, false).opponentAlpha &&
      skipTimeline.camera.zoom > resolveMatchIntroTimeline(layout, 1200, false).camera.zoom,
    details: {
      camera: skipTimeline.camera,
      opponentAlpha: skipTimeline.opponentAlpha,
    },
  },
  {
    name: "normal and reduced frames within approved budgets",
    pass: frames.every((frame) => frame.pass),
    details: frames
      .filter((frame) => !frame.pass)
      .map((frame) => ({ elapsedMs: frame.elapsedMs, checks: frame.checks })),
  },
  {
    name: "timeline total durations",
    pass:
      MATCH_INTRO_TOTAL_MS === 2800 &&
      MATCH_INTRO_REDUCED_TOTAL_MS === 600 &&
      MATCH_INTRO_REDUCED_HANDOFF_MS === 60,
    details: {
      total: MATCH_INTRO_TOTAL_MS,
      reducedTotal: MATCH_INTRO_REDUCED_TOTAL_MS,
    },
  },
  {
    name: "same-base handoff first frame is map-only",
    pass: Object.values(handoffChecks).every((check) => check.pass),
    details: handoffChecks,
  },
  {
    name: "required copy present at hold frame",
    pass: (() => {
      const hold = frames.find(
        (frame) => !frame.reducedMotion && frame.elapsedMs === 1200,
      );
      return (
        hold &&
        hold.texts.includes(MATCH_INTRO_TITLE) &&
        hold.texts.includes("征兵") &&
        hold.texts.includes("锁定本回合") &&
        hold.texts.includes(MATCH_INTRO_SKIP_LABEL) &&
        !MEMBERS.player.concat(MEMBERS.ai).some((member) => hold.texts.includes(member.name))
      );
    })(),
    details: {
      texts: frames.find(
        (frame) => !frame.reducedMotion && frame.elapsedMs === 1200,
      )?.texts,
    },
  },
];

const summary = {
  feature: "F-08 匹配成功→进入对局 纸墨入场（v1.5 去阵容/延迟抽出备战上下内容）",
  issue: "JYKJ-98",
  generatedAt: new Date().toISOString(),
  environment:
    "node local stub SVG/ops Canvas + injected timeline (not device screenshots)",
  layout: {
    mapViewportRect: layout.mapViewportRect,
    opponentCardRect: layout.opponentCardRect,
    playerCardRect: layout.playerCardRect,
    sealRect: layout.sealRect,
    skipAnchor: layout.skipAnchor,
    panelHeight: layout.panelHeight,
    sealFontSize: layout.sealFontSize,
  },
  successScreen: {
    svg: "evidence/f08/intro/frame-success-screen.svg",
    texts: successTexts,
    methodCalls: successRecorder.methodCalls,
    propertyWrites: successRecorder.propertyWrites,
    clipCalls: successRecorder.clipCalls,
    drawImageCalls: successRecorder.drawImageCalls,
    checks: successChecks,
  },
  mapProfile: PREP_MAP_BACKDROP_PROFILE,
  mapMeasured: {
    methodCalls: mapRecorder.methodCalls,
    propertyWrites: mapRecorder.propertyWrites,
    clipCalls: mapRecorder.clipCalls,
  },
  handoff: {
    firstFrame: {
      methodCalls: handoffStart.methodCalls,
      propertyWrites: handoffStart.propertyWrites,
      clipCalls: handoffStart.clipCalls,
      fillTextCalls: handoffStart.methods.fillText || 0,
    },
    mid: {
      methodCalls: handoffMid.methodCalls,
      translateCalls: handoffMid.methods.translate || 0,
    },
    done: {
      methodCalls: handoffDone.methodCalls,
      propertyWrites: handoffDone.propertyWrites,
      clipCalls: handoffDone.clipCalls,
    },
  },
  frames,
  checks,
  totals: {
    frames: frames.length,
    passedFrames: frames.filter((frame) => frame.pass).length,
    checks: checks.length,
    passedChecks: checks.filter((check) => check.pass).length,
  },
};

await mkdir(OUT_DIR, { recursive: true });
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(
  `F-08 intro evidence: ${summary.totals.passedChecks}/${summary.totals.checks} checks passed, ${summary.totals.passedFrames}/${summary.totals.frames} frames within budget`,
);
const failed = checks.filter((check) => !check.pass);
if (failed.length > 0) {
  for (const check of failed) {
    console.error(`FAILED: ${check.name}\n${JSON.stringify(check.details, null, 2)}`);
  }
  process.exitCode = 1;
}
