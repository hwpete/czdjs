import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildReferenceModel } from "../src/core/home/index.ts";
import { createReferencePage, computeReferenceLayout } from "../src/view/pages/reference.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ux06");
const WIDTH = 750;
const SAFE_BOTTOM = 32;

const BASE_SYSTEM_INFO = Object.freeze({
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
const TALL_SYSTEM_INFO = Object.freeze({
  screenWidth: 375,
  screenHeight: 812,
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

function createCanvasSvgContext(height) {
  const ops = [];
  let pathOps = [];
  const texts = [];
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
  const defs = [];
  const clipDepths = [];
  let depth = 0;
  let clipCounter = 0;
  let pendingRect = null;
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
    save() {
      stack.push({ ...state });
      depth += 1;
    },
    restore() {
      while (clipDepths.length > 0 && clipDepths[clipDepths.length - 1] === depth) {
        push("</g>");
        clipDepths.pop();
      }
      if (stack.length > 0) {
        Object.assign(state, stack.pop());
        depth = Math.max(0, depth - 1);
      }
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; pendingRect = null; },
    rect(x, y, width, height) { pendingRect = { x, y, width, height }; pathOps.push({ rect: true, x, y, width, height }); },
    clip() {
      if (pendingRect) {
        clipCounter += 1;
        defs.push(
          `<clipPath id="clip${clipCounter}"><rect x="${num(pendingRect.x)}" y="${num(pendingRect.y)}" width="${num(pendingRect.width)}" height="${num(pendingRect.height)}"/></clipPath>`,
        );
        push(`<g clip-path="url(#clip${clipCounter})">`);
        clipDepths.push(depth);
        pendingRect = null;
      }
      pathOps = [];
    },
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      for (const item of pathOps) {
        if (item.rect) continue;
        push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.rect) continue;
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
          continue;
        }
        const sx = item.cx + item.radius * Math.cos(item.start);
        const sy = item.cy + item.radius * Math.sin(item.start);
        const ex = item.cx + item.radius * Math.cos(item.end);
        const ey = item.cy + item.radius * Math.sin(item.end);
        const large = item.end - item.start > Math.PI ? 1 : 0;
        const sweep = item.end > item.start ? 1 : 0;
        push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      texts.push(String(text));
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
    texts,
    toSvg() {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${num(height)}" viewBox="0 0 ${WIDTH} ${num(height)}">`,
        `<rect width="${WIDTH}" height="${num(height)}" fill="#F3E4BD"/>`,
        defs.length > 0 ? `<defs>${defs.join("")}</defs>` : "",
        ...ops,
        "</svg>",
      ].join("\n");
    },
  };
}

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

const tableNames = [
  "units",
  "characters",
  "generals",
  "name_recipes",
  "formations",
  "formation_slots",
  "equipment",
  "drops_unlocks",
  "techs",
  "economy_params",
  "mode_params",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "barracks",
  "map",
];
const tables = Object.fromEntries(
  await Promise.all(
    tableNames.map(async (name) => [name, await readTable(name)]),
  ),
);
const fullModel = buildReferenceModel(tables);
const partialModel = buildReferenceModel({ ...tables, units: [] });
const emptyModel = buildReferenceModel({});

function renderPage(page, systemInfo) {
  const viewport = computeViewport(systemInfo);
  const svg = createCanvasSvgContext(viewport.logicalHeight);
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: WIDTH,
    logicalHeight: viewport.logicalHeight,
    now: 0,
  });
  return { svg: svg.toSvg(), texts: svg.texts, viewport };
}

function planPage(options = {}) {
  const page = createReferencePage({
    model: options.model ?? fullModel,
    preferences: options.preferences,
    systemInfo: options.systemInfo ?? BASE_SYSTEM_INFO,
    initialTab: options.initialTab,
  });
  page.onEnter();
  renderPage(page, options.systemInfo ?? BASE_SYSTEM_INFO);
  if (options.tab) page.setActiveTab(options.tab);
  if (typeof options.scrollOffset === "number") page.setScrollOffset(options.scrollOffset);
  return page;
}

const scenarios = [
  {
    id: "impl-units",
    title: "方案 A 已实现兵种 Tab（居中标题、带计数 Tab、4 张属性卡、4 列属性格）",
    build: () => planPage(),
    expected: [
      "资料/百科",
      "兵种",
      "刀盾兵",
      "前排 · 近战",
      "攻",
      "防",
      "生命",
      "射程",
      "40",
      "120",
    ],
    forbidden: ["地图", "T1", "(0,0)"],
    check: (layout) => {
      if (layout.totalHeight !== 700 || layout.maxScroll !== 0) throw new Error("units geometry mismatch");
      if (layout.rows.length !== 4) throw new Error("units card count mismatch");
    },
  },
  {
    id: "impl-formations",
    title: "方案 A 已实现阵法 Tab（3 张阵位卡、2 列阵位、去坐标、完整槽位）",
    build: () => planPage({ tab: "formations" }),
    expected: [
      "青龙偃月阵",
      "关羽 · 4 人阵",
      "蛇矛突阵",
      "八卦阵",
      "1 前排 武将 · 生命上限 +15%",
      "4 后排 弓兵 · 攻击 +15%",
    ],
    forbidden: ["(0,0)", "(-1,0)", "(1,0)", "(0,1)", "T1"],
    check: (layout) => {
      if (layout.totalHeight !== 671 || layout.maxScroll !== 0) throw new Error("formations geometry mismatch");
      if (!layout.rows.every((row) => row.kind === "formation" && row.cols === 2)) throw new Error("formations should be 2 columns");
    },
  },
  {
    id: "impl-tech",
    title: "方案 A 已实现科技 Tab（4 方向分组、11 族两行、默认 1354/430、滚动条 6px @x=734）",
    build: () => planPage({ tab: "tech" }),
    expected: [
      "军事",
      "农业",
      "城防",
      "强弩",
      "一阶 攻击 +8% · 二阶 攻击 +14% · 三阶 攻击 +22%",
      "一阶 屯田位 +1 · 二阶 屯田位 +2 · 三阶 屯田位 +3",
      "3 族",
    ],
    forbidden: ["T1", "T2", "T3", "屯田位 +1 · 屯田位", "11 族"],
    check: (layout) => {
      if (layout.totalHeight !== 1354 || layout.maxScroll !== 430) throw new Error("tech geometry mismatch");
      if (!layout.scrollbar || layout.scrollbar.track.x !== 734 || layout.scrollbar.track.width !== 6) throw new Error("tech scrollbar geometry mismatch");
    },
  },
  {
    id: "impl-tech-bottom",
    title: "方案 A 已实现科技 Tab 滚到底（军费末行完整可见、滚动条贴内、底部安全区留空）",
    build: () => planPage({ tab: "tech", scrollOffset: 430 }),
    expected: ["通用", "2 族", "军费", "一阶 每回合金币 +3 · 二阶 每回合金币 +6 · 三阶 每回合金币 +10"],
    forbidden: ["T1", "T2", "T3"],
    check: (layout) => {
      if (layout.scrollOffset !== 430) throw new Error("tech bottom offset mismatch");
      const thumb = layout.scrollbar.thumb;
      if (thumb.y + thumb.height > 1294) throw new Error("scrollbar thumb enters bottom safe area");
    },
  },
  {
    id: "impl-empty-partial",
    title: "方案 A 已实现部分缺失空态（兵种 0 / 阵法 3 / 科技 11，按 Tab 文案 + 返回）",
    build: () => planPage({ model: partialModel }),
    expected: [
      "暂无资料数据",
      "未取到兵种配置，可切换其他分类查看",
      "返回",
      "阵法",
      "科技",
    ],
    forbidden: ["未取到兵种 / 阵法 / 科技配置"],
    check: (layout) => {
      if (!layout.empty || layout.emptyGlobal) throw new Error("partial empty classification mismatch");
      if (layout.tabs.map((tab) => tab.count).join("/") !== "0/3/11") throw new Error("partial counts mismatch");
    },
  },
  {
    id: "impl-empty-global",
    title: "方案 A 已实现三类全缺空态（全局原文案 + 返回，Tab 0/0/0）",
    build: () => planPage({ model: emptyModel }),
    expected: [
      "暂无资料数据",
      "未取到兵种 / 阵法 / 科技配置，请返回主界面重试",
      "返回",
    ],
    forbidden: ["刀盾兵", "青龙偃月阵", "强弩"],
    check: (layout) => {
      if (!layout.empty || !layout.emptyGlobal) throw new Error("global empty classification mismatch");
      if (layout.tabs.map((tab) => tab.count).join("/") !== "0/0/0") throw new Error("global counts mismatch");
    },
  },
  {
    id: "impl-large-contrast-tech",
    title: "方案 A 已实现大字 1.25× + 高对比 + 减少动效科技 Tab（2175 / maxScroll 1251，无截断）",
    build: () =>
      planPage({
        tab: "tech",
        preferences: { largeText: true, highContrast: true, reducedMotion: true },
      }),
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expected: ["军事", "强弩", "一阶 攻击 +8%", "二阶 攻击 +14%", "三阶 攻击 +22%"],
    forbidden: ["T1", "T2", "T3"],
    check: (layout) => {
      if (layout.totalHeight !== 2175 || layout.maxScroll !== 1251) throw new Error("large tech geometry mismatch");
      if (!layout.scrollbar || layout.scrollbar.track.x !== 734) throw new Error("large tech scrollbar mismatch");
    },
  },
  {
    id: "impl-large-contrast-formations",
    title: "方案 A 已实现大字 1.25× + 高对比阵法 Tab（自动 1 列、1209 / maxScroll 285）",
    build: () =>
      planPage({
        tab: "formations",
        preferences: { largeText: true, highContrast: true, reducedMotion: true },
      }),
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expected: ["青龙偃月阵", "1 前排 武将 · 生命上限 +15%", "八卦阵", "6 后排 弓兵 · 攻击 +15%"],
    forbidden: ["(0,0)", "(1,1)"],
    check: (layout) => {
      if (layout.totalHeight !== 1209 || layout.maxScroll !== 285) throw new Error("large formations geometry mismatch");
      if (!layout.rows.every((row) => row.kind === "formation" && row.cols === 1)) throw new Error("large formations should be 1 column");
    },
  },
  {
    id: "impl-tall-units",
    title: "方案 A 已实现高屏 750×1624 兵种 Tab（内容顶部 370、contentBottom 1584、仍一屏 700/0）",
    systemInfo: TALL_SYSTEM_INFO,
    build: () => planPage({ systemInfo: TALL_SYSTEM_INFO }),
    expected: ["资料/百科", "兵种", "刀盾兵", "弓兵"],
    forbidden: ["地图"],
    check: (layout) => {
      if (layout.logicalHeight !== 1624 || layout.contentBottom !== 1584) throw new Error("tall viewport mismatch");
      if (layout.totalHeight !== 700 || layout.maxScroll !== 0) throw new Error("tall units geometry mismatch");
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
const svgFiles = [];
for (const scenario of scenarios) {
  const page = scenario.build();
  const preferences = scenario.preferences ?? {};
  const rendered = renderPage(page, scenario.systemInfo ?? BASE_SYSTEM_INFO);
  const texts = rendered.texts;
  for (const expected of scenario.expected) {
    if (!texts.some((item) => item.includes(expected))) {
      throw new Error(`${scenario.id} missing expected text: ${expected}`);
    }
  }
  for (const forbidden of scenario.forbidden ?? []) {
    if (texts.some((item) => item.includes(forbidden))) {
      throw new Error(`${scenario.id} contains forbidden text: ${forbidden}`);
    }
  }
  const state = page.getState();
  const layout = computeReferenceLayoutForState(page, preferences);
  scenario.check?.(layout);
  const record = {
    id: scenario.id,
    task: "F-20 / UX-06",
    title: scenario.title,
    viewport: { width: WIDTH, height: rendered.viewport.logicalHeight },
    expected: scenario.expected,
    forbidden: scenario.forbidden ?? [],
    visibleTexts: texts,
    state: {
      activeTab: state.activeTab,
      counts: state.counts,
      scrollOffset: state.scrollOffset,
      maxScroll: state.maxScroll,
      empty: state.empty,
    },
    geometry: {
      titleCenterX: layout.titleBar.titleRect.x + layout.titleBar.titleRect.width / 2,
      safeTop: layout.titleBar.safeTop,
      tabsTop: layout.tabsRect.y,
      tabs: layout.tabs.map((tab) => ({
        id: tab.id,
        label: tab.label,
        count: tab.count,
        selected: tab.selected,
        x: tab.rect.x,
        y: tab.rect.y,
        width: tab.rect.width,
        height: tab.rect.height,
      })),
      contentTop: layout.contentTop,
      contentBottom: layout.contentBottom,
      viewportHeight: layout.contentRect.height,
      contentHeight: layout.totalHeight,
      maxScroll: layout.maxScroll,
      offset: layout.scrollOffset,
      scrollbar: layout.scrollbar
        ? {
            trackX: layout.scrollbar.track.x,
            trackWidth: layout.scrollbar.track.width,
            thumbY: layout.scrollbar.thumb.y,
            thumbHeight: layout.scrollbar.thumb.height,
          }
        : null,
      activeTab: layout.activeTab,
      empty: layout.empty,
      emptyGlobal: layout.emptyGlobal,
      emptyDescription: layout.emptyDescription,
      returnButton: layout.returnButton,
    },
  };
  await writeFile(path.join(OUT_DIR, `${scenario.id}.svg`), rendered.svg, "utf8");
  await writeFile(
    path.join(OUT_DIR, `${scenario.id}.state.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  svgFiles.push(scenario.id);
  summary.push({
    id: scenario.id,
    title: scenario.title,
    contentHeight: layout.totalHeight,
    maxScroll: layout.maxScroll,
    empty: layout.empty,
    visibleTextCount: texts.length,
  });
}

function computeReferenceLayoutForState(page, preferences) {
  const state = page.getState();
  const theme = createTheme(preferences);
  return computeReferenceLayout(theme, page.getModel(), {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    scrollOffset: state.scrollOffset,
    activeTab: state.activeTab,
  });
}

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
const pngFiles = [];
if (edge) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "ux06-impl-edge-"));
  for (const id of svgFiles) {
    const svgPath = path.join(OUT_DIR, `${id}.svg`);
    const pngPath = path.join(OUT_DIR, `${id}.png`);
    const record = JSON.parse(
      await readFile(path.join(OUT_DIR, `${id}.state.json`), "utf8"),
    );
    const height = record.viewport.height;
    const url = `file:///${svgPath.replaceAll("\\", "/")}`;
    const result = spawnSync(
      edge,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        `--user-data-dir=${profileDir}`,
        `--window-size=750,${height}`,
        `--screenshot=${pngPath}`,
        url,
      ],
      { stdio: "ignore", timeout: 60000 },
    );
    if (result.status === 0 && existsSync(pngPath)) {
      pngFiles.push(id);
    }
  }
  rmSync(profileDir, { recursive: true, force: true });
}
await writeFile(
  path.join(OUT_DIR, "ux06-impl-render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      task: "F-20 / UX-06",
      viewport: "750x1334 + 750x1624",
      safeArea: { top: 174, bottom: SAFE_BOTTOM },
      svg: svgFiles,
      png: pngFiles,
      scenarios: summary,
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
  }),
);
