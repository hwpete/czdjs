import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createPrepActionsPage,
  createPrepSession,
} from "../src/view/pages/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import {
  createBarracksConfig,
  createSideResourceState,
} from "../src/core/barracks/index.ts";
import { createLoadoutCatalog } from "../src/core/loadout/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "jykj158");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};
const TABLE_NAMES = [
  "barracks",
  "economy_params",
  "mode_params",
  "map",
  "characters",
  "units",
  "unit_traits",
  "unit_progression",
  "general_progression",
  "generals",
  "name_recipes",
  "drops_unlocks",
  "equipment",
  "formations",
  "formation_slots",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "techs",
];
const tables = {};
for (const name of TABLE_NAMES) {
  tables[name] = JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}
const runtime = JSON.parse(
  await readFile(path.join(ROOT, "config", "runtime.json"), "utf8"),
);
const config = createBarracksConfig(tables);
const loadoutCatalog = createLoadoutCatalog(tables);
const unitPool = tables.units
  .filter((row) => row.enabled === true)
  .map((row) => row.id)
  .slice(0, config.unitPoolMin);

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
  const positions = [];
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
      positions.push({ text: string, x, y });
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
    positions,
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


function rectsOverlap(left, right) {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function renderScenario(scenario) {
  const selectedGenerals = scenario.selectedGenerals ?? [];
  const state = createSideResourceState(config, {
    selectedGenerals,
    unitPool,
    gold: 100,
  });
  const session = createPrepSession({
    config,
    selectedGenerals,
    state,
    now: () => 0,
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: SYSTEM_INFO,
    selectedGeneralIds: selectedGenerals,
    loadoutCatalog:
      scenario.loadoutCatalog === null ? null : loadoutCatalog,
    preferences: scenario.preferences ?? {},
    skipDrawerAnimation: true,
    now: () => 0,
  });
  const recording = createSvgContext();
  page.render({
    context: recording.context,
    viewport: computeViewport(SYSTEM_INFO),
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now: 0,
  });
  const pageState = page.getState();
  const recipeRect = pageState.layout.formationRecipesRect;
  for (const expected of scenario.expectedTexts) {
    if (!recording.texts.includes(expected)) {
      throw new Error(`${scenario.id}: missing text ${expected}`);
    }
    if (!recording.positions.some((entry) => entry.text === expected &&
      entry.y >= recipeRect.y && entry.y <= recipeRect.y + recipeRect.height)) {
      throw new Error(`${scenario.id}: text outside recipe panel: ${expected}`);
    }
  }
  const blockers = [
    pageState.layout.topBarRect,
    pageState.layout.fieldRect,
    pageState.layout.farmRect,
    pageState.layout.barracksRect,
    pageState.layout.actionsRect,
    pageState.layout.recruitButton,
    pageState.layout.lockButton,
  ];
  for (const blocker of blockers) {
    if (rectsOverlap(recipeRect, blocker)) {
      throw new Error(`${scenario.id}: recipe panel overlaps layout blocker`);
    }
  }
  return {
    file: `${scenario.id}.svg`,
    svg: recording.toSvg(),
    texts: recording.texts,
    formationRecipes: pageState.formationRecipes.map((recipe) => ({
      generalName: recipe.generalName,
      formationName: recipe.formationName,
      items: recipe.items.map((item) => `${item.label}×${item.count}`),
    })),
    recipeRect,
    opsRect: pageState.layout.opsRect,
    barracksRect: pageState.layout.barracksRect,
    actionsRect: pageState.layout.actionsRect,
    preferences: scenario.preferences ?? { largeText: false, highContrast: false, reducedMotion: false },
    rulesOpen: pageState.rulesOpen,
    actionCount: pageState.actionCount,
    notice: pageState.notice,
  };
}

const scenarios = [
  {
    id: "prep-1-general",
    selectedGenerals: ["gen_guanyu"],
    expectedTexts: ["关羽 · 青龙偃月阵", "主将×1 · 刀盾×2 · 弓兵×1"],
  },
  {
    id: "prep-2-generals",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei"],
    expectedTexts: [
      "关羽 · 青龙偃月阵",
      "主将×1 · 刀盾×2 · 弓兵×1",
      "张飞 · 蛇矛突阵",
      "主将×1 · 长枪×3",
    ],
  },
  {
    id: "prep-3-generals",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    expectedTexts: [
      "关羽 · 青龙偃月阵",
      "主将×1 · 刀盾×2 · 弓兵×1",
      "张飞 · 蛇矛突阵",
      "主将×1 · 长枪×3",
      "诸葛亮 · 八卦阵",
      "主将×1 · 重盾×4 · 弩兵×2",
    ],
  },
  {
    id: "prep-3-generals-large-contrast",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expectedTexts: [
      "关羽 · 青龙偃月阵",
      "主将×1 · 刀盾×2 · 弓兵×1",
      "张飞 · 蛇矛突阵",
      "主将×1 · 长枪×3",
      "诸葛亮 · 八卦阵",
      "主将×1 · 重盾×4 · 弩兵×2",
    ],
  },
  {
    id: "prep-empty-no-generals",
    selectedGenerals: [],
    expectedTexts: ["阵型配方：未选武将"],
  },
  {
    id: "prep-empty-no-config",
    selectedGenerals: ["gen_guanyu"],
    loadoutCatalog: null,
    expectedTexts: ["阵型配方：暂无配置"],
  },
];

const rendered = [];
for (const scenario of scenarios) {
  const result = renderScenario(scenario);
  rendered.push({ scenario, result });
}

await mkdir(OUT_DIR, { recursive: true });
for (const { result } of rendered) {
  await writeFile(path.join(OUT_DIR, result.file), result.svg, "utf8");
}

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
const pngFiles = [];
if (edge) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "jykj158-edge-"));
  for (const { result } of rendered) {
    const svgPath = path.join(OUT_DIR, result.file);
    const pngPath = path.join(OUT_DIR, result.file.replace(/\.svg$/, ".png"));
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
    if (screenshot.status === 0 && existsSync(pngPath)) {
      pngFiles.push(path.basename(pngPath));
    }
  }
  try {
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Edge may hold its temporary profile briefly after the last screenshot.
  }
}

const summary = {
  schemaVersion: 1,
  task: "JYKJ-158",
  configVersion: runtime.configVersion,
  contentDigest: runtime.contentDigest,
  generatedAt: "2026-12-28",
  viewport: `${WIDTH}x${HEIGHT}`,
  safeArea: { top: 44, bottom: 34 },
  pngFiles,
  scenarios: rendered.map(({ scenario, result }) => ({
    id: scenario.id,
    svg: result.file,
    png: pngFiles.includes(result.file.replace(/\.svg$/, ".png"))
      ? result.file.replace(/\.svg$/, ".png")
      : null,
    selectedGenerals: scenario.selectedGenerals ?? [],
    formationRecipes: result.formationRecipes,
    expectedTexts: scenario.expectedTexts,
    geometry: {
      opsRect: result.opsRect,
      recipeRect: result.recipeRect,
      barracksRect: result.barracksRect,
      actionsRect: result.actionsRect,
      overlaps: [],
    },
    preferences: result.preferences,
    interactionCheck: {
      rulesOpen: result.rulesOpen,
      actionCount: result.actionCount,
      notice: result.notice,
    },
  })),
  limitations: [
    "本地 SVG/PNG 证据由真实 createPrepActionsPage 渲染路径生成；PNG 为 Edge headless 导出。",
    "未运行抖音开发者工具或真机，字体、安全区、胶囊避让与触控真机表现未验证。",
  ],
};
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(summary, null, 2));

