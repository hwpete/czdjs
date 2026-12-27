import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  LOADOUT_UNIT_POOL_CANCEL_LABEL,
  LOADOUT_UNIT_POOL_FILL_LABEL,
  LOADOUT_UNIT_POOL_HEADING,
  LOADOUT_UNIT_POOL_RESTORE_LABEL,
  LOADOUT_UNIT_POOL_SAVE_LABEL,
  computeLoadoutLayout,
  createLoadoutPage,
  hitTestLoadout,
} from "../src/view/pages/index.ts";
import { computeViewport, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "g02");
const SYSTEM_INFO = Object.freeze({
  screenWidth: 375,
  screenHeight: 667,
  pixelRatio: 2,
  capsule: Object.freeze({
    left: 288,
    top: 57,
    width: 83,
    height: 26,
    right: 371,
    bottom: 83,
  }),
});
const VIEWPORT = computeViewport(SYSTEM_INFO);
await mkdir(OUT_DIR, { recursive: true });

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

function createSvgContext(height) {
  let ops = [];
  let pathShapes = [];
  let pathPoints = [];
  let pathRect = null;
  let clipSeq = 0;
  const defs = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    clipId: null,
  };
  const stack = [];
  const push = (markup) => {
    ops.push(
      state.clipId
        ? `<g clip-path="url(#${state.clipId})">${markup}</g>`
        : markup,
    );
  };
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
        pathShapes = [];
        pathPoints = [];
        pathRect = null;
      }
    },
    save() {
      stack.push({ ...state });
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
      );
    },
    strokeRect(x, y, width, height) {
      push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
      );
    },
    beginPath() {
      pathShapes = [];
      pathPoints = [];
      pathRect = null;
    },
    rect(x, y, width, height) {
      pathRect = { x, y, width, height };
    },
    clip() {
      if (!pathRect) return;
      clipSeq += 1;
      const id = `g03-clip-${clipSeq}`;
      defs.push(
        `<clipPath id="${id}"><rect x="${num(pathRect.x)}" y="${num(pathRect.y)}" width="${num(pathRect.width)}" height="${num(pathRect.height)}"/></clipPath>`,
      );
      state.clipId = id;
      pathRect = null;
    },
    moveTo(x, y) {
      pathPoints.push([x, y]);
    },
    lineTo(x, y) {
      pathPoints.push([x, y]);
    },
    closePath() {
      if (pathPoints.length > 0) {
        pathShapes.push({ kind: "polygon", points: [...pathPoints] });
        pathPoints = [];
      }
    },
    arc(cx, cy, radius, start, end) {
      pathShapes.push({ kind: "arc", cx, cy, radius, start, end });
    },
    fill() {
      for (const shape of pathShapes) {
        if (shape.kind === "polygon") {
          const points = shape.points
            .map(([x, y]) => `${num(x)},${num(y)}`)
            .join(" ");
          push(
            `<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else if (shape.end - shape.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(shape.cx)}" cy="${num(shape.cy)}" r="${num(shape.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathShapes = [];
    },
    stroke() {
      for (const shape of pathShapes) {
        if (shape.kind === "polygon") {
          const points = shape.points
            .map(([x, y]) => `${num(x)},${num(y)}`)
            .join(" ");
          push(
            `<polygon points="${points}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else {
          const sx = shape.cx + shape.radius * Math.cos(shape.start);
          const sy = shape.cy + shape.radius * Math.sin(shape.start);
          const ex = shape.cx + shape.radius * Math.cos(shape.end);
          const ey = shape.cy + shape.radius * Math.sin(shape.end);
          const large = shape.end - shape.start > Math.PI ? 1 : 0;
          const sweep = shape.end > shape.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(shape.radius)} ${num(shape.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(shape.lineWidth)}" stroke-linecap="round" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathShapes = [];
    },
    fillText(text, x, y) {
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor =
        state.textAlign === "center"
          ? "middle"
          : state.textAlign === "right"
            ? "end"
            : "start";
      const baseline =
        state.textBaseline === "middle"
          ? "central"
          : state.textBaseline === "bottom"
            ? "text-after-edge"
            : "text-before-edge";
      push(
        `<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`,
      );
    },
  };
  return {
    context,
    toSvg() {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${LOGICAL_WIDTH}" height="${height}" viewBox="0 0 ${LOGICAL_WIDTH} ${height}">`,
        `<defs>${defs.join("")}</defs>`,
        `<rect width="${LOGICAL_WIDTH}" height="${height}" fill="#F3E4BD"/>`,
        ...ops,
        "</svg>",
      ].join("\n");
    },
    texts() {
      return ops
        .flatMap((entry) => [...entry.matchAll(/<text[^>]*>([^<]*)<\/text>/g)])
        .map((match) =>
          match[1]
            .replaceAll("&amp;", "&")
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">"),
        );
    },
  };
}

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const result = {};
  for (const name of names) {
    result[name] = JSON.parse(
      await readFile(path.join(dir, `${name}.json`), "utf8"),
    );
  }
  return result;
}

const tables = await readAllTables();
const runtimeConfig = JSON.parse(
  await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"),
);
const defaultTheme = createTheme();
const largeTheme = createTheme({
  largeText: true,
  highContrast: true,
  reducedMotion: true,
});

function renderPage(page) {
  const svg = createSvgContext(VIEWPORT.logicalHeight);
  page.render({
    context: svg.context,
    viewport: VIEWPORT,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: VIEWPORT.logicalHeight,
    now: 0,
  });
  return svg;
}

function layoutFor(page, theme) {
  const state = page.getState();
  return computeLoadoutLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    slots: state.slots,
    selectedSlot: state.selectedSlot,
    filter: state.filter,
    rows: state.rows,
    issues: state.validation.issues,
    saveState:
      state.saveErrorMessage !== null
        ? "error"
        : state.dirty
          ? "dirty"
          : "clean",
    saveErrorMessage: state.saveErrorMessage,
    scrollOffset: state.scrollOffset,
    unitPoolSummaryText: state.unitPoolSummaryText,
    unitPoolCoverage: state.unitPoolCoverage,
    unitPoolEditing: state.unitPoolEditing,
    unitPoolDraftSummaryText: state.unitPoolDraftSummaryText,
    unitPoolDraftMessage: state.unitPoolDraftMessage,
    unitPoolDraftMessageTone: state.unitPoolDraftMessageTone,
    unitPoolOptionCount: page.getCatalog().units.length,
    poolScrollOffset: state.poolScrollOffset,
  });
}

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function tap(page, rect) {
  const point = center(rect);
  page.onInput({
    type: "tap",
    x: point.x,
    y: point.y,
    screenX: point.x * VIEWPORT.scale,
    screenY: point.y * VIEWPORT.scale,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
}

function createStore(overrides = {}) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: runtimeConfig.configVersion,
  });
  const loaded = store.load();
  if (!loaded.ok) throw new Error(loaded.message);
  const updated = store.update((draft) => {
    draft.unlocked.generals = [
      ...(overrides.generals ??
        ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"]),
    ];
    draft.loadout = {
      selected_generals: [...(overrides.selected_generals ?? ["gen_guanyu", "gen_zhangfei"])],
      equipment_by_general: JSON.parse(
        JSON.stringify(overrides.equipment_by_general ?? {
          gen_guanyu: { weapon: null, armor: null },
          gen_zhangfei: { weapon: null, armor: null },
          gen_zhugeliang: { weapon: null, armor: null },
        }),
      ),
      unit_pool: [...(overrides.unit_pool ?? [])],
    };
    draft.progression.unit_stars = { ...(overrides.unit_stars ?? {}) };
  });
  if (!updated.ok) throw new Error(updated.message);
  return store;
}

function createPage(options) {
  const page = createLoadoutPage({
    tables,
    saveStore: options.store,
    theme: options.theme,
    systemInfo: SYSTEM_INFO,
  });
  page.onEnter();
  renderPage(page);
  return page;
}

function assertTexts(texts, expected, scenario) {
  for (const needle of expected) {
    if (!texts.some((text) => text.includes(needle))) {
      throw new Error(`${scenario}: missing rendered text ${needle}; texts=${texts.slice(-40).join(" | ")}`);
    }
  }
}

const scenarios = {};
const svgFiles = [];
const renderedSvgs = new Map();

function recordScenario(id, title, page, expectedTexts, stateSelect) {
  const svg = renderPage(page);
  const texts = svg.texts();
  assertTexts(texts, expectedTexts, id);
  const state = page.getState();
  scenarios[id] = {
    title,
    state: stateSelect(state),
    checkedTexts: expectedTexts,
    renderedTextCount: texts.length,
  };
  svgFiles.push(id);
  renderedSvgs.set(id, svg);
  return { svg, texts, state };
}

const initialPool = ["unit_daodun", "unit_changqiang", "unit_jibing"];

// 1. Main loadout block: explicit 3/6 pool with inline missing tags.
const mainStore = createStore({
  unit_pool: initialPool,
  unit_stars: { unit_daodun: 4, unit_changqiang: 2, unit_jibing: 1 },
});
const mainPage = createPage({ store: mainStore, theme: defaultTheme });
recordScenario(
  "g02-01-loadout-missing-tags",
  "阵容页兵种池摘要 + 当前阵法缺失 tag 内联提示",
  mainPage,
  [LOADOUT_UNIT_POOL_HEADING, "3/6", LOADOUT_UNIT_POOL_FILL_LABEL, "阵法缺：后排、侧翼"],
  (state) => ({
    unitPool: state.unitPool,
    summary: state.unitPoolSummaryText,
    coverage: state.unitPoolCoverage,
    poolEditing: state.unitPoolEditing,
    dirty: state.dirty,
  }),
);

// 2. Inline selector panel with unit stars, tags, selected states, and draft actions.
const mainLayout = layoutFor(mainPage, defaultTheme);
tap(mainPage, mainLayout.poolSelectRect);
recordScenario(
  "g02-02-unit-pool-panel",
  "阵容页内联兵种池选择面板（星级/tag/选中态/恢复全部/取消/保存）",
  mainPage,
  [
    LOADOUT_UNIT_POOL_RESTORE_LABEL,
    LOADOUT_UNIT_POOL_CANCEL_LABEL,
    LOADOUT_UNIT_POOL_SAVE_LABEL,
    "4★",
    "2★",
    "草稿：3/6",
  ],
  (state) => ({
    unitPoolDraft: state.unitPoolDraft,
    unitPoolEditing: state.unitPoolEditing,
    draftSummary: state.unitPoolDraftSummaryText,
    draftMessage: state.unitPoolDraftMessage,
  }),
);

// 3. Invalid draft (2 units) is rejected inline and leaves saved data unchanged.
const panelLayout = layoutFor(mainPage, defaultTheme);
const firstRow = panelLayout.poolPanelRows.find((row) => row.index === 0);
tap(mainPage, firstRow.rect);
tap(mainPage, panelLayout.poolSaveButtonRect);
recordScenario(
  "g02-03-unit-pool-invalid-save",
  "兵种池少于 3 个时内联拒绝保存并保留旧值",
  mainPage,
  ["至少选择 3 个兵种", "草稿：2/6"],
  (state) => ({
    unitPool: state.unitPool,
    unitPoolDraft: state.unitPoolDraft,
    error: state.unitPoolDraftError,
    savedPool: mainStore.getState().save.loadout.unit_pool,
  }),
);

// 4. One-click soft fill: adds config-ordered units, does not remove existing selections.
const fillStore = createStore({
  unit_pool: initialPool,
  unit_stars: { unit_daodun: 4, unit_changqiang: 2, unit_jibing: 1 },
});
const fillPage = createPage({ store: fillStore, theme: defaultTheme });
const fillLayout = layoutFor(fillPage, defaultTheme);
tap(fillPage, fillLayout.poolActionRect);
recordScenario(
  "g02-04-loadout-filled",
  "按当前阵法一键补齐后软提示消失（只增不减、未自动保存）",
  fillPage,
  ["5/6", "阵法覆盖：2 阵均满足", "选择兵种"],
  (state) => ({
    unitPool: state.unitPool,
    summary: state.unitPoolSummaryText,
    coverage: state.unitPoolCoverage,
    dirty: state.dirty,
    savedPool: fillStore.getState().save.loadout.unit_pool,
    lastNotice: state.lastNotice,
  }),
);

// 5. Large text / high contrast / reduced motion panel geometry.
const largeStore = createStore({
  selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
  unit_pool: [
    "unit_daodun",
    "unit_gongbing",
    "unit_qibing",
    "unit_jibing",
  ],
  unit_stars: { unit_daodun: 5, unit_gongbing: 3, unit_qibing: 1 },
});
const largePage = createPage({ store: largeStore, theme: largeTheme });
const largeLayout = layoutFor(largePage, largeTheme);
tap(largePage, largeLayout.poolSelectRect);
recordScenario(
  "g02-05-unit-pool-large-contrast",
  "大字/高对比/减少动效内联选择面板（胶囊与底部安全区）",
  largePage,
  ["草稿：4/6", LOADOUT_UNIT_POOL_SAVE_LABEL, "5★"],
  (state) => ({
    unitPoolDraft: state.unitPoolDraft,
    poolEditing: state.unitPoolEditing,
    safeArea: state.safeArea,
    optionCount: largePage.getCatalog().units.length,
  }),
);

for (const id of svgFiles) {
  const svg = renderedSvgs.get(id);
  if (!svg) throw new Error(`missing rendered SVG for ${id}`);
  await writeFile(path.join(OUT_DIR, `${id}.svg`), svg.toSvg(), "utf8");
}

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
const pngFiles = [];
if (edge) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "g02-edge-"));
  for (const id of svgFiles) {
    const svgPath = path.join(OUT_DIR, `${id}.svg`);
    const pngPath = path.join(OUT_DIR, `${id}.png`);
    const url = `file:///${svgPath.replaceAll("\\", "/")}`;
    const result = spawnSync(
      edge,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        `--user-data-dir=${profileDir}`,
        `--window-size=${LOGICAL_WIDTH},${Math.round(VIEWPORT.logicalHeight)}`,
        `--screenshot=${pngPath}`,
        url,
      ],
      { stdio: "ignore", timeout: 60000 },
    );
    if (result.status === 0 && existsSync(pngPath)) pngFiles.push(id);
  }
  try {
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Edge may hold its temporary profile briefly after the last screenshot.
  }
}

await writeFile(
  path.join(OUT_DIR, "g02-render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      task: "G-02 / JYKJ-152",
      configVersion: runtimeConfig.configVersion,
      contentDigest: runtimeConfig.contentDigest,
      viewport: `${LOGICAL_WIDTH}x${Math.round(VIEWPORT.logicalHeight)}`,
      safeArea: { top: 174, bottom: 32 },
      svg: svgFiles,
      png: pngFiles,
      scenarios,
    },
    null,
    2,
  )}\n`,
  "utf8",
);
console.log(
  JSON.stringify({
    outDir: path.relative(ROOT, OUT_DIR),
    svg: svgFiles.length,
    png: pngFiles.length,
    scenarios: svgFiles,
  }),
);
