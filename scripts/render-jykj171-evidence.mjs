import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  PREP_MAP_ZOOM_MAX,
  clampPrepMapPan,
  createPrepActionsPage,
  createPrepSession,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import {
  createBarracksConfig,
  createSideResourceState,
} from "../src/core/barracks/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "jykj171");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};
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
  let ops = [];
  let pathOps = [];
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
  const texts = [];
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
    setTransform(a, b, c, d) {
      if (a === 1 && b === 0 && c === 0 && d === 1) {
        ops = [];
        pathOps = [];
      }
    },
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
    beginPath() { pathOps = []; },
    moveTo(x, y) { pathOps = [{ type: "poly", points: [{ x, y }], closed: false }]; },
    lineTo(x, y) {
      let poly = pathOps.find((item) => item.type === "poly");
      if (!poly) {
        poly = { type: "poly", points: [], closed: false };
        pathOps.push(poly);
      }
      poly.points.push({ x, y });
    },
    closePath() {
      const poly = pathOps.find((item) => item.type === "poly");
      if (poly) poly.closed = true;
    },
    arc(cx, cy, radius, start, end) {
      pathOps.push({ type: "arc", cx, cy, radius, start, end });
    },
    fill() {
      for (const item of pathOps) {
        if (item.type === "poly") {
          const d = item.points.map((point, index) => `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`).join(" ");
          push(`<path d="${d}${item.closed ? " Z" : ""}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        } else if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        } else {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.type === "poly") {
          const d = item.points.map((point, index) => `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`).join(" ");
          push(`<path d="${d}${item.closed ? " Z" : ""}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
        } else {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const string = String(text);
      texts.push(string);
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor = state.textAlign === "center" ? "middle" : state.textAlign === "right" ? "end" : "start";
      const baseline = state.textBaseline === "middle" ? "central" : state.textBaseline === "bottom" ? "text-after-edge" : "text-before-edge";
      push(`<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(string)}</text>`);
    },
  };
  return {
    context,
    texts,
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

const tableDir = path.join(ROOT, "config", "generated", "tables");
const tableNames = (await readdir(tableDir))
  .filter((name) => name.endsWith(".json"))
  .sort();
const tables = {};
for (const name of tableNames) {
  tables[name.replace(/\.json$/, "")] = JSON.parse(
    await readFile(path.join(tableDir, name), "utf8"),
  );
}
const config = createBarracksConfig(tables);
const theme = createTheme();
const viewport = computeViewport(SYSTEM_INFO);

function makeState(overrides = {}) {
  const base = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
    gold: config.goldStart + config.goldPerRound,
  });
  const slots = new Array(config.barracksSlots).fill(null);
  slots[0] = "char_daodun";
  slots[1] = "char_nong";
  return { ...base, barracksSlots: Object.freeze(slots), ...overrides };
}

function createPage() {
  let clock = 0;
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: makeState(),
    now: () => clock,
  });
  const events = [];
  const cameras = [];
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: SYSTEM_INFO,
    selectedGeneralIds: ["gen_guanyu"],
    skipDrawerAnimation: true,
    now: () => clock,
    onAction: (event) => events.push(event),
    onCameraChange: (camera) => cameras.push(camera),
  });
  return {
    session,
    page,
    events,
    cameras,
    setNow(value) { clock = value; },
  };
}

function pointer(type, x, y, timestamp, pointerId = 1, durationMs = 0) {
  return {
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp,
    durationMs,
  };
}

function mapPoints(page) {
  const layout = page.getState().layout;
  return {
    layout,
    x: layout.fieldRect.x + layout.fieldRect.width / 2,
    y: layout.fieldRect.y + 200,
  };
}

function pinchOut(page, startAt = 1000) {
  const { x, y } = mapPoints(page);
  page.onInput(pointer("start", x - 40, y, startAt - 10, 1));
  page.onInput(pointer("start", x + 40, y, startAt - 9, 2));
  page.onInput(pointer("move", x - 100, y, startAt, 1));
  page.onInput(pointer("move", x + 100, y, startAt + 1, 2));
  page.onInput(pointer("end", x - 100, y, startAt + 10, 1));
  page.onInput(pointer("end", x + 100, y, startAt + 10, 2));
  page.onInput(pointer("tap", x + 100, y, startAt + 10));
}

function dragMap(page, dx, dy, startAt = 2000) {
  const { x, y } = mapPoints(page);
  page.onInput(pointer("start", x, y, startAt, 1));
  page.onInput(pointer("move", x + dx, y + dy, startAt + 10, 1));
  page.onInput(pointer("end", x + dx, y + dy, startAt + 20, 1));
  page.onInput(pointer("tap", x + dx, y + dy, startAt + 20));
}

function doubleTapReset(page, startAt = 3000) {
  const { x, y } = mapPoints(page);
  page.onInput(pointer("tap", x, y, startAt, 1));
  page.onInput(pointer("tap", x, y, startAt + 100, 1));
}

function renderPage(page, now = 0) {
  const recording = createSvgContext();
  page.render({
    context: recording.context,
    viewport,
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now,
  });
  return recording;
}

async function writeSvg(name, recording) {
  await writeFile(path.join(OUT_DIR, name), recording.toSvg(), "utf8");
}

await mkdir(OUT_DIR, { recursive: true });

const lockedRun = createPage();
lockedRun.setNow(0);
const lockedLayout = lockedRun.page.getState().layout;
const lockPoint = {
  x: lockedLayout.lockButton.x + lockedLayout.lockButton.width / 2,
  y: lockedLayout.lockButton.y + lockedLayout.lockButton.height / 2,
};
lockedRun.page.onInput(pointer("tap", lockPoint.x, lockPoint.y, 0));
check("locked state entered", lockedRun.page.getState().locked === "locked", lockedRun.page.getState().locked);
const lockedEventCount = lockedRun.events.length;

pinchOut(lockedRun.page, 1000);
const lockedZoom = lockedRun.page.getState().mapCamera;
check("locked pinch changes zoom", lockedZoom.zoom > 1 && lockedZoom.zoom <= PREP_MAP_ZOOM_MAX, lockedZoom);
dragMap(lockedRun.page, -80, -60, 2000);
const lockedDragged = lockedRun.page.getState().mapCamera;
const lockedExpected = clampPrepMapPan(
  lockedRun.page.getState().layout,
  lockedZoom.zoom,
  lockedZoom.panX - 80,
  lockedZoom.panY - 60,
);
check(
  "locked drag respects clampPrepMapPan",
  lockedDragged.panX === lockedExpected.panX && lockedDragged.panY === lockedExpected.panY,
  { actual: lockedDragged, expected: lockedExpected },
);
const lockedZoomedSvg = renderPage(lockedRun.page, 0);
await writeSvg("prep-locked-zoomed.svg", lockedZoomedSvg);

doubleTapReset(lockedRun.page, 3000);
const lockedReset = lockedRun.page.getState().mapCamera;
check(
  "locked double-tap resets to default camera",
  lockedReset.zoom === 1 && lockedReset.panX === 0 && lockedReset.panY === 0,
  lockedReset,
);
const lockedResetSvg = renderPage(lockedRun.page, 0);
await writeSvg("prep-locked-reset.svg", lockedResetSvg);
check(
  "lock hint remains rendered without map cover text",
  lockedResetSvg.texts.includes("已锁定") && !lockedResetSvg.texts.includes("锁定后不可再操作"),
  { lockedHint: lockedResetSvg.texts.includes("已锁定") },
);

const map = lockedRun.page.getState().layout.fieldRect;
const mapBottom = map.y + map.height - 100;
const lockedCoverRect = lockedRun.page.getState().layout.lockedCoverRect;
check(
  "locked cover stays below the map viewport",
  lockedCoverRect.y >= mapBottom,
  { lockedCoverRect, mapBottom },
);
check(
  "locked camera gestures do not emit actions",
  lockedRun.events.length === lockedEventCount && lockedRun.page.getState().actionCount === lockedEventCount,
  { events: lockedRun.events.length, actionCount: lockedRun.page.getState().actionCount },
);

const card = lockedLayout.cardRects[0];
const cardX = card.x + card.width / 2;
const cardY = card.y + card.height / 2;
lockedRun.page.onInput(pointer("tap", cardX, cardY, 4000));
lockedRun.page.onInput(pointer("tap", lockPoint.x, lockPoint.y, 4100));
lockedRun.page.onInput(pointer("start", cardX, cardY, 4200));
lockedRun.page.onInput(pointer("longPress", cardX, cardY, 4600, 1, 400));
lockedRun.page.onInput(pointer("end", cardX, cardY, 4620));
const lockedActionCodes = {
  recruit: lockedRun.session.recruit(5000).code,
  card: lockedRun.session.clickCard(0, 5001).code,
  swap: lockedRun.session.beginSwap(0, 5002).code,
  farm: lockedRun.session.clickFarmSlot(0, 5003).code,
};
check(
  "locked mutating actions stay rejected",
  Object.values(lockedActionCodes).every((code) => code === "LOCKED") &&
    lockedRun.events.length === lockedEventCount &&
    lockedRun.session.getSwapState() === null,
  lockedActionCodes,
);

const timeoutRun = createPage();
timeoutRun.setNow(0);
timeoutRun.session.setLockState("timeout", 0);
check("timeout state entered", timeoutRun.page.getState().locked === "timeout", timeoutRun.page.getState().locked);
const timeoutEventCount = timeoutRun.events.length;
pinchOut(timeoutRun.page, 1000);
const timeoutZoom = timeoutRun.page.getState().mapCamera;
dragMap(timeoutRun.page, -80, -60, 2000);
const timeoutDragged = timeoutRun.page.getState().mapCamera;
check(
  "timeout pinch and drag change camera without actions",
  timeoutZoom.zoom > 1 &&
    timeoutZoom.zoom <= PREP_MAP_ZOOM_MAX &&
    (timeoutDragged.panX !== timeoutZoom.panX || timeoutDragged.panY !== timeoutZoom.panY) &&
    timeoutRun.events.length === timeoutEventCount,
  { zoom: timeoutZoom, dragged: timeoutDragged },
);
doubleTapReset(timeoutRun.page, 3000);
const timeoutReset = timeoutRun.page.getState().mapCamera;
check(
  "timeout double-tap resets to default camera",
  timeoutReset.zoom === 1 && timeoutReset.panX === 0 && timeoutReset.panY === 0,
  timeoutReset,
);
const timeoutSvg = renderPage(timeoutRun.page, 0);
await writeSvg("prep-timeout-reset.svg", timeoutSvg);

const svgOutputs = [
  "prep-locked-zoomed.svg",
  "prep-locked-reset.svg",
  "prep-timeout-reset.svg",
];
const pngFiles = [];
const edgeCandidates = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = edgeCandidates.find((candidate) => existsSync(candidate));
if (edge) {
  const tempRoot = path.resolve(os.tmpdir());
  const profileDir = mkdtempSync(path.join(tempRoot, "jykj171-edge-"));
  try {
    for (const svgName of svgOutputs) {
      const svgPath = path.join(OUT_DIR, svgName);
      const pngName = svgName.replace(/\.svg$/, ".png");
      const pngPath = path.join(OUT_DIR, pngName);
      const url = `file:///${svgPath.replaceAll("\\", "/")}`;
      const screenshot = spawnSync(
        edge,
        [
          "--headless=new",
          "--disable-gpu",
          "--hide-scrollbars",
          `--user-data-dir=${profileDir}`,
          `--window-size=${WIDTH},${HEIGHT}`,
          `--screenshot=${pngPath}`,
          url,
        ],
        { stdio: "ignore", timeout: 60000 },
      );
      if (screenshot.status === 0 && existsSync(pngPath)) pngFiles.push(pngName);
    }
  } finally {
    const resolvedProfile = path.resolve(profileDir);
    if (resolvedProfile.startsWith(`${tempRoot}${path.sep}`)) {
      try {
        rmSync(resolvedProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // Edge may hold its temporary profile briefly after the last screenshot.
      }
    }
  }
}

const summary = {
  generatedAt: new Date().toISOString(),
  passed: CHECKS.every((entry) => entry.pass),
  total: CHECKS.length,
  checks: CHECKS,
  outputs: svgOutputs,
  pngFiles,
  scenarios: {
    locked: {
      zoomedCamera: lockedZoom,
      draggedCamera: lockedDragged,
      resetCamera: lockedReset,
      lockedCoverRect,
      mapViewportBottom: mapBottom,
      blockedActionCodes: lockedActionCodes,
    },
    timeout: {
      zoomedCamera: timeoutZoom,
      draggedCamera: timeoutDragged,
      resetCamera: timeoutReset,
    },
  },
};
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ passed: summary.passed, total: summary.total }, null, 2));
if (!summary.passed) process.exitCode = 1;