import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  PREP_RECIPE_PREVIEW_MS,
  PREP_RECIPE_SWIPE_HINT,
  PREP_SWIPE_THRESHOLD,
  computePrepFormationRecipeLayout,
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

function swipeCardUp(page) {
  const rect = page.getState().layout.cardRects[0];
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  const touch = (type, at, durationMs = 0) => ({
    type,
    x,
    y: y - (type === "start" ? 0 : PREP_SWIPE_THRESHOLD + 8),
    screenX: x,
    screenY: y - (type === "start" ? 0 : PREP_SWIPE_THRESHOLD + 8),
    pointerId: 1,
    timestamp: at,
    durationMs,
  });
  page.onInput(touch("start", 0));
  page.onInput(touch("move", 16));
  page.onInput(touch("end", 32));
}

function recordRender(page, now = 0) {
  const recording = createSvgContext();
  page.render({
    context: recording.context,
    viewport: computeViewport(SYSTEM_INFO),
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now,
  });
  return recording;
}

function renderScenario(scenario) {
  const selectedGenerals = scenario.selectedGenerals ?? [];
  const baseState = createSideResourceState(config, {
    selectedGenerals,
    unitPool,
    gold: 100,
  });
  const slots = [...baseState.barracksSlots];
  slots[0] = scenario.cardGeneralId;
  const state = { ...baseState, barracksSlots: Object.freeze(slots) };
  let current = 0;
  const session = createPrepSession({
    config,
    selectedGenerals,
    state,
    now: () => current,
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
    now: () => current,
  });
  const idle = recordRender(page);
  if (idle.texts.includes("关羽 · 青龙偃月阵")) {
    throw new Error(`${scenario.id}: recipe leaked into idle view`);
  }
  const before = {
    gold: session.getResourceState().gold,
    slots: [...session.getResourceState().barracksSlots],
    units: session.getResourceState().units.length,
  };
  if (scenario.swipeUp) {
    swipeCardUp(page);
  }
  const finalRecording = recordRender(page);
  const pageState = page.getState();
  const recipeRect = pageState.layout.formationRecipesRect;
  const previewRecipe = pageState.recipePreview?.recipe ?? null;
  const previewEmptyText = pageState.recipePreview?.emptyText ?? null;
  const previewLayout = computePrepFormationRecipeLayout(
    createTheme(scenario.preferences ?? {}),
    recipeRect,
    previewRecipe ? [previewRecipe] : [],
    previewEmptyText,
  );
  const expectedRecipeTexts =
    previewRecipe !== null
      ? previewLayout.columns.flatMap((column) => [
          ...column.headerLines,
          ...column.recipeLines,
        ])
      : previewEmptyText !== null
        ? [previewEmptyText]
        : [];
  for (const expected of scenario.expectedTexts) {
    if (!finalRecording.texts.includes(expected)) {
      throw new Error(`${scenario.id}: missing text ${expected}`);
    }
  }
  for (const forbidden of scenario.forbiddenTexts ?? []) {
    if (finalRecording.texts.includes(forbidden)) {
      throw new Error(`${scenario.id}: unexpected text ${forbidden}`);
    }
  }
  for (const expected of expectedRecipeTexts) {
    if (!finalRecording.texts.includes(expected)) {
      throw new Error(`${scenario.id}: missing recipe line ${expected}`);
    }
    if (
      !finalRecording.positions.some(
        (entry) =>
          entry.text === expected &&
          entry.x >= recipeRect.x &&
          entry.x <= recipeRect.x + recipeRect.width &&
          entry.y >= recipeRect.y &&
          entry.y <= recipeRect.y + recipeRect.height,
      )
    ) {
      throw new Error(`${scenario.id}: recipe text outside panel: ${expected}`);
    }
  }
  const layout = pageState.layout;
  const blockers = [
    layout.topBarRect,
    layout.enemyWallBandRect,
    layout.allyWallBandRect,
    layout.farmRect,
    layout.opsRect,
    layout.barracksRect,
    layout.actionsRect,
    layout.recruitButton,
    layout.lockButton,
    pageState.teamBars.enemy.railRect,
    pageState.teamBars.enemy.headerHitRect,
    pageState.teamBars.enemy.itemZoneRect,
    pageState.teamBars.ally.railRect,
    pageState.teamBars.ally.headerHitRect,
    pageState.teamBars.ally.itemZoneRect,
  ];
  if (!rectsOverlap(recipeRect, layout.fieldRect)) {
    throw new Error(`${scenario.id}: recipe panel is not on the battlefield`);
  }
  if (
    recipeRect.x < layout.stageRect.x ||
    recipeRect.x + recipeRect.width > layout.stageRect.x + layout.stageRect.width + 0.01 ||
    recipeRect.y < layout.stageRect.y ||
    recipeRect.y + recipeRect.height > layout.stageRect.y + layout.stageRect.height + 0.01
  ) {
    throw new Error(`${scenario.id}: recipe panel escapes the arena`);
  }
  if (
    recipeRect.y <
    layout.enemyWallBandRect.y + layout.enemyWallBandRect.height
  ) {
    throw new Error(`${scenario.id}: recipe panel is above the enemy wall`);
  }
  for (const blocker of blockers) {
    if (rectsOverlap(recipeRect, blocker)) {
      throw new Error(`${scenario.id}: recipe panel overlaps layout blocker`);
    }
  }
  const after = {
    gold: session.getResourceState().gold,
    slots: [...session.getResourceState().barracksSlots],
    units: session.getResourceState().units.length,
  };
  if (JSON.stringify(after) !== JSON.stringify(before)) {
    throw new Error(`${scenario.id}: swipe mutated resources`);
  }
  if (pageState.actionCount !== 0 || pageState.rulesOpen || pageState.notice !== null) {
    throw new Error(`${scenario.id}: swipe mutated interaction state`);
  }
  return {
    file: `${scenario.id}.svg`,
    svg: finalRecording.toSvg(),
    texts: finalRecording.texts,
    preview: pageState.recipePreview
      ? {
          generalId: pageState.recipePreview.generalId,
          formationName: pageState.recipePreview.recipe?.formationName ?? null,
          emptyText: pageState.recipePreview.emptyText,
          expiresAt: pageState.recipePreview.expiresAt,
        }
      : null,
    expectedRecipeTexts,
    recipeRect,
    fieldRect: layout.fieldRect,
    stageRect: layout.stageRect,
    enemyWallBandRect: layout.enemyWallBandRect,
    topBarRect: layout.topBarRect,
    teamBars: pageState.teamBars,
    opsRect: layout.opsRect,
    barracksRect: layout.barracksRect,
    actionsRect: layout.actionsRect,
    preferences: {
      largeText: scenario.preferences?.largeText === true,
      highContrast: scenario.preferences?.highContrast === true,
      reducedMotion: scenario.preferences?.reducedMotion === true,
    },
    rulesOpen: pageState.rulesOpen,
    actionCount: pageState.actionCount,
    notice: pageState.notice,
    resources: after,
  };
}

const scenarios = [
  {
    id: "prep-idle",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    cardGeneralId: "gen_zhugeliang",
    swipeUp: false,
    expectedTexts: [PREP_RECIPE_SWIPE_HINT],
    forbiddenTexts: [
      "关羽 · 青龙偃月阵",
      "主将×1 · 刀盾×2 · 弓兵×1",
      "张飞 · 蛇矛突阵",
      "主将×1 · 长枪×3",
      "诸葛亮 · 八卦阵",
      "主将×1 · 重盾×4 · 弩兵×2",
    ],
  },
  {
    id: "prep-swipe-guanyu",
    selectedGenerals: ["gen_guanyu"],
    cardGeneralId: "gen_guanyu",
    swipeUp: true,
    expectedTexts: [
      PREP_RECIPE_SWIPE_HINT,
      "关羽 · 青龙偃月阵",
      "主将×1 · 刀盾×2 · 弓兵×1",
    ],
    forbiddenTexts: ["张飞 · 蛇矛突阵", "诸葛亮 · 八卦阵"],
  },
  {
    id: "prep-swipe-zhangfei",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei"],
    cardGeneralId: "gen_zhangfei",
    swipeUp: true,
    expectedTexts: [
      PREP_RECIPE_SWIPE_HINT,
      "张飞 · 蛇矛突阵",
      "主将×1 · 长枪×3",
    ],
    forbiddenTexts: ["关羽 · 青龙偃月阵", "诸葛亮 · 八卦阵"],
  },
  {
    id: "prep-swipe-zhugeliang",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    cardGeneralId: "gen_zhugeliang",
    swipeUp: true,
    expectedTexts: [
      PREP_RECIPE_SWIPE_HINT,
      "诸葛亮 · 八卦阵",
      "主将×1 · 重盾×4 · 弩兵×2",
    ],
    forbiddenTexts: ["关羽 · 青龙偃月阵", "张飞 · 蛇矛突阵"],
  },
  {
    id: "prep-swipe-zhugeliang-large-contrast",
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    cardGeneralId: "gen_zhugeliang",
    swipeUp: true,
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expectedTexts: [PREP_RECIPE_SWIPE_HINT, "诸葛亮 · 八卦阵"],
    forbiddenTexts: ["关羽 · 青龙偃月阵", "张飞 · 蛇矛突阵"],
  },
  {
    id: "prep-swipe-no-config",
    selectedGenerals: ["gen_guanyu"],
    cardGeneralId: "gen_guanyu",
    swipeUp: true,
    loadoutCatalog: null,
    expectedTexts: [PREP_RECIPE_SWIPE_HINT, "阵型配方：暂无配置"],
    expectedRecipeTexts: ["阵型配方：暂无配置"],
    forbiddenTexts: ["关羽 · 青龙偃月阵"],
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
  followUpTask: "JYKJ-169",
  revision: "battlefield-upper-right-recipe-preview",
  configVersion: runtime.configVersion,
  contentDigest: runtime.contentDigest,
  generatedAt: "2026-12-28",
  viewport: `${WIDTH}x${HEIGHT}`,
  safeArea: { top: 44, bottom: 34 },
  gesture: {
    action: "upward-swipe-on-general-card",
    threshold: PREP_SWIPE_THRESHOLD,
    previewMs: PREP_RECIPE_PREVIEW_MS,
    hint: PREP_RECIPE_SWIPE_HINT,
    tapDeployPreserved: true,
    longPressSwapPreserved: true,
  },
  placement: {
    region: "battlefield-upper-right-below-enemy-wall",
    anchoredRight: true,
    expandsLeft: true,
    barracksStripRemoved: true,
    readOnlyNoHitTest: true,
  },
  pngFiles,
  scenarios: rendered.map(({ scenario, result }) => ({
    id: scenario.id,
    svg: result.file,
    png: pngFiles.includes(result.file.replace(/\.svg$/, ".png"))
      ? result.file.replace(/\.svg$/, ".png")
      : null,
    selectedGenerals: scenario.selectedGenerals ?? [],
    cardGeneralId: scenario.cardGeneralId,
    swipeUp: scenario.swipeUp === true,
    preview: result.preview,
    expectedTexts: scenario.expectedTexts,
    expectedRecipeTexts: result.expectedRecipeTexts,
    forbiddenTexts: scenario.forbiddenTexts ?? [],
    geometry: {
      fieldRect: result.fieldRect,
      stageRect: result.stageRect,
      topBarRect: result.topBarRect,
      enemyWallBandRect: result.enemyWallBandRect,
      opsRect: result.opsRect,
      recipeRect: result.recipeRect,
      barracksRect: result.barracksRect,
      actionsRect: result.actionsRect,
      enemyTeamRailRect: result.teamBars.enemy.railRect,
      allyTeamRailRect: result.teamBars.ally.railRect,
      overlaps: [],
    },
    preferences: result.preferences,
    interactionCheck: {
      rulesOpen: result.rulesOpen,
      actionCount: result.actionCount,
      notice: result.notice,
      resources: result.resources,
    },
  })),
  limitations: [
    "本地 SVG/PNG 证据由真实 createPrepActionsPage 渲染与上滑手势路径生成；PNG 为 Edge headless 导出。",
    "已断言面板位于战场右上、敌墙下方、敌徽标右侧，且不压顶栏、敌墙、队伍栏、农田、兵营或操作区；未覆盖长阵型名/窄屏的截图场景，由单元测试覆盖。",
    "未运行抖音开发者工具或真机，字体、安全区、胶囊避让与触控真机表现未验证。",
  ],
};
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(summary, null, 2));
