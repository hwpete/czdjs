import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTheme } from "../src/view/ui/tokens.ts";
import { computeViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import {
  TUTORIAL_REPLAY_PAUSE_LABEL,
  TUTORIAL_SKIP_LABEL,
  createTutorial,
} from "../src/core/tutorial/index.ts";
import {
  computeTutorialLayout,
  createTutorialPage,
  drawTutorial,
  hitTestTutorial,
} from "../src/view/pages/tutorial.ts";
import {
  computePrepLayout,
  createDefaultPrepScene,
  createPrepPage,
  drawPrep,
  resolvePrepMapCamera,
} from "../src/view/pages/prep.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f10");
const WIDTH = 750;
const HEIGHT = 1334;
const CHECKS = [];

function check(name, condition, details) {
  CHECKS.push({ name, pass: Boolean(condition), details });
}

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function num(value) {
  return Math.round(value * 100) / 100;
}

function createSvgContext() {
  const ops = [];
  let pathOps = [];
  let polygon = [];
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
  const push = (markup) => ops.push(markup);
  const context = {
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value) { state.fillStyle = value; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(value) { state.strokeStyle = value; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(value) { state.lineWidth = value; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value) { state.globalAlpha = value; },
    get font() { return state.font; },
    set font(value) { state.font = value; },
    get textAlign() { return state.textAlign; },
    set textAlign(value) { state.textAlign = value; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(value) { state.textBaseline = value; },
    save() { stack.push({ ...state }); },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; polygon = []; },
    moveTo(x, y) { polygon.push([x, y]); },
    lineTo(x, y) { polygon.push([x, y]); },
    closePath() {},
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      if (polygon.length >= 3) {
        const points = polygon.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
        push(`<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    stroke() {
      if (polygon.length >= 2) {
        const points = polygon.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
        push(`<polyline points="${points}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor = state.textAlign === "center" ? "middle" : state.textAlign === "right" ? "end" : "start";
      const baseline = state.textBaseline === "middle" ? "central" : state.textBaseline === "bottom" ? "text-after-edge" : "text-before-edge";
      push(`<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`);
    },
  };
  return {
    context,
    toSvg() {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`,
        `<rect width="${WIDTH}" height="${HEIGHT}" fill="#F3E4BD"/>`,
        ...ops,
        "</svg>",
      ].join("\n");
    },
  };
}

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"));
  }
  return tables;
}

const tables = await readAllTables();
await mkdir(OUT_DIR, { recursive: true });
const theme = createTheme();
const viewport = computeViewport({ screenWidth: 750, screenHeight: 1334, pixelRatio: 1 });

// 1. Tutorial replay pause button layout + SVG snapshot.
{
  const page = createTutorialPage({ tables, mode: "replay", theme });
  const svg = createSvgContext();
  const snapshot = page.getState();
  const layout = computeTutorialLayout(theme, snapshot, { safeTop: 44, safeBottom: 34 });
  drawTutorial(svg.context, theme, layout, snapshot);
  await writeFile(path.join(OUT_DIR, "SCR-11-replay-pause.svg"), svg.toSvg(), "utf8");
  check("tutorial replay pause button exists", layout.pauseButtonRect !== null && layout.pauseHitRect !== null, {
    pauseButtonRect: layout.pauseButtonRect,
    pauseHitRect: layout.pauseHitRect,
  });
  check("tutorial replay pause hit >= 88", layout.pauseHitRect && layout.pauseHitRect.width >= 88 && layout.pauseHitRect.height >= 88, layout.pauseHitRect);
  check("tutorial pause/skip hit not overlapping", layout.pauseHitRect && layout.pauseHitRect.x + layout.pauseHitRect.width <= layout.actionHitRect.x, {
    pauseRight: layout.pauseHitRect ? layout.pauseHitRect.x + layout.pauseHitRect.width : null,
    skipLeft: layout.actionHitRect.x,
  });
  const pauseCenter = { x: layout.pauseHitRect.x + layout.pauseHitRect.width / 2, y: layout.pauseHitRect.y + layout.pauseHitRect.height / 2 };
  check("tutorial pause hit target", hitTestTutorial(layout, pauseCenter.x, pauseCenter.y)?.type === "pause", { pauseCenter });
  check("tutorial labels", layout.actionLabel === TUTORIAL_SKIP_LABEL && layout.pauseLabel === TUTORIAL_REPLAY_PAUSE_LABEL, {
    actionLabel: layout.actionLabel,
    pauseLabel: layout.pauseLabel,
  });
  const forced = createTutorial({ tables, mode: "forced" });
  const forcedLayout = computeTutorialLayout(theme, forced.getState(), { safeTop: 44, safeBottom: 34 });
  check("tutorial forced keeps single pause action", forcedLayout.pauseButtonRect === null, {
    actionLabel: forcedLayout.actionLabel,
  });
}

// 2. Prep wall bands + panorama fit + pending token absence + SVG snapshots.
{
  const scene = createDefaultPrepScene({ pendingEntry: 2 });
  const page = createPrepPage({ scene, theme, systemInfo: { screenWidth: 750, screenHeight: 1334, pixelRatio: 1 } });
  page.render({ context: createSvgContext().context, viewport, logicalWidth: LOGICAL_WIDTH, logicalHeight: LOGICAL_HEIGHT, now: 0 });
  const state = page.getState();
  const layout = state.layout;
  const camera = resolvePrepMapCamera(layout, { zoom: 1, panX: 0, panY: 0 });
  const svg = createSvgContext();
  drawPrep(svg.context, theme, layout, scene, 0, camera, 1);
  const prepSvg = svg.toSvg();
  await writeFile(path.join(OUT_DIR, "SCR-05-prep-fit.svg"), prepSvg, "utf8");

  const zoomSvg = createSvgContext();
  const zoomCamera = resolvePrepMapCamera(layout, { zoom: 2, panX: -160, panY: -120 });
  drawPrep(zoomSvg.context, theme, layout, scene, 0, zoomCamera, 1);
  await writeFile(path.join(OUT_DIR, "SCR-05-prep-camera-zoomed.svg"), zoomSvg.toSvg(), "utf8");

  check("prep default camera is panorama fit", state.mapCamera.zoom === 1 && state.mapCamera.panX === 0 && state.mapCamera.panY === 0, state.mapCamera);
  check("prep enemy wall band at stage top edge", layout.enemyWallBandRect.y === layout.stageRect.y, {
    enemyBand: layout.enemyWallBandRect,
    stageRect: layout.stageRect,
  });
  check("prep ally wall band at stage bottom edge",
    layout.allyWallBandRect.y + layout.allyWallBandRect.height === layout.stageRect.y + layout.stageRect.height &&
      layout.allyWallBandRect.y + layout.allyWallBandRect.height <= layout.farmRect.y,
    { allyBand: layout.allyWallBandRect, farmRect: layout.farmRect },
  );
  check("prep default scene has no ally pending tokens drawn inside stage",
    scene.tokens.every((token) => token.side !== "ally"),
    { tokens: scene.tokens },
  );
  check(
    "prep wall band labels/values rendered",
    prepSvg.includes("待入场 2") && prepSvg.includes("敌墙") && prepSvg.includes("己墙"),
    { pendingEntry: scene.pendingEntry },
  );
}

const summary = {
  generatedAt: new Date().toISOString(),
  passed: CHECKS.every((entry) => entry.pass),
  total: CHECKS.length,
  checks: CHECKS,
  outputs: [
    "SCR-11-replay-pause.svg",
    "SCR-05-prep-fit.svg",
    "SCR-05-prep-camera-zoomed.svg",
  ],
};
await writeFile(path.join(OUT_DIR, "render-summary.json"), JSON.stringify(summary, null, 2), "utf8");
console.log(JSON.stringify({ passed: summary.passed, total: summary.total }, null, 2));
if (!summary.passed) process.exitCode = 1;
