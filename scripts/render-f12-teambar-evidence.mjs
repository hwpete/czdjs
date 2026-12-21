import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  computePrepLayoutForScene,
  computePrepTeamBarsLayout,
  createDefaultPrepScene,
  drawPrep,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "f12-teambar", "ui");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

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
  let offsetX = 0;
  let offsetY = 0;
  const push = (markup) => ops.push(markup);
  const clipStack = [];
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
      stack.push({ ...state, offsetX, offsetY });
    },
    restore() {
      const previous = stack.pop();
      if (previous) {
        Object.assign(state, previous);
        offsetX = previous.offsetX;
        offsetY = previous.offsetY;
      }
    },
    translate(x, y) {
      offsetX += x;
      offsetY += y;
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x + offsetX)}" y="${num(y + offsetY)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      push(`<rect x="${num(x + offsetX)}" y="${num(y + offsetY)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; polygon = []; },
    moveTo(x, y) { polygon.push([x + offsetX, y + offsetY]); },
    lineTo(x, y) { polygon.push([x + offsetX, y + offsetY]); },
    closePath() {},
    rect(x, y, width, height) {
      clipStack.push({ x: x + offsetX, y: y + offsetY, width, height });
    },
    clip() {
      const clip = clipStack.pop();
      if (clip) {
        push(`<clipPath id="c${ops.length}"><rect x="${num(clip.x)}" y="${num(clip.y)}" width="${num(clip.width)}" height="${num(clip.height)}"/></clipPath>`);
      }
    },
    arc(cx, cy, radius, start, end) {
      pathOps.push({ cx: cx + offsetX, cy: cy + offsetY, radius, start, end });
    },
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
      push(`<text x="${num(x + offsetX)}" y="${num(y + offsetY)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`);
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

function members(count, side) {
  const glyphs = {
    ally: ["刀", "枪", "弓", "骑", "关", "张", "赵", "马", "黄", "典", "农"],
    enemy: ["刀", "枪", "弓", "骑", "关", "张", "赵", "马", "黄", "典", "农"],
  };
  const kinds = ["unit", "unit", "unit", "unit", "general", "general", "general", "general", "general", "general", "farmer"];
  return Array.from({ length: count }, (_, index) => ({
    id: `${side}_${index + 1}`,
    kind: kinds[index % kinds.length],
    glyph: glyphs[side][index % glyphs[side].length],
    name:
      kinds[index % kinds.length] === "general"
        ? ["关羽", "张飞", "赵云", "马超", "黄忠", "典韦"][index % 6]
        : kinds[index % kinds.length] === "farmer"
          ? "农夫"
          : ["刀盾兵", "枪兵", "弓兵", "骑兵"][index % 4],
    status: index % 7 === 0 ? "pending_entry" : "on_field",
  }));
}

const scenarios = [
  {
    file: "F12-T01-open-basic",
    title: "双方 ≤10：默认展开，我方右/敌方左，从城墙侧起",
    roster: { ally: members(6, "ally"), enemy: members(3, "enemy") },
    state: {},
  },
  {
    file: "F12-T02-collapsed-10",
    title: "双方 >10：收缩态各显示前 10 名并提示 +N",
    roster: { ally: members(13, "ally"), enemy: members(12, "enemy") },
    state: {},
  },
  {
    file: "F12-T03-fold",
    title: "我方收起仅栏头，敌方保持展开",
    roster: { ally: members(13, "ally"), enemy: members(12, "enemy") },
    state: { allyCollapsed: true },
  },
  {
    file: "F12-T04-ally-zoom",
    title: "我方放大查看全部 23 名：每排 10 名，由下侧己墙逐排向上",
    roster: { ally: members(23, "ally"), enemy: members(12, "enemy") },
    state: { zoom: "ally" },
  },
  {
    file: "F12-T05-enemy-zoom",
    title: "敌方公开队伍放大 12 名：由上侧敌墙逐排向下",
    roster: { ally: members(13, "ally"), enemy: members(12, "enemy") },
    state: { zoom: "enemy" },
  },
  {
    file: "F12-T06-large-contrast",
    title: "大字号+高对比+减少动效：13/12 名可读可点",
    roster: { ally: members(13, "ally"), enemy: members(12, "enemy") },
    state: {},
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const manifest = [];
for (const scenario of scenarios) {
  const theme = createTheme(scenario.preferences ?? {});
  const scene = createDefaultPrepScene({ team: scenario.roster });
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop: 44,
    safeBottom: 34,
    logicalHeight: LOGICAL_HEIGHT,
  });
  const bars = computePrepTeamBarsLayout(theme, layout, scene, scenario.state);
  const recorder = createSvgContext();
  const viewport = computeViewport(SYSTEM_INFO);
  const frame = {
    context: recorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  };
  void frame;
  drawPrep(recorder.context, theme, layout, scene, 0, null, 1, bars);
  const svg = recorder.toSvg();
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, svg, "utf8");
  manifest.push({
    file: scenario.file,
    title: scenario.title,
    svg: `${scenario.file}.svg`,
    png: `${scenario.file}.png`,
    allyTotal: bars.ally.total,
    allyVisible: bars.ally.visibleCount,
    allyMore: bars.ally.moreText,
    allyHeaderHit: bars.ally.headerHitRect,
    allyRailX: bars.ally.railRect.x,
    enemyTotal: bars.enemy.total,
    enemyVisible: bars.enemy.visibleCount,
    enemyMore: bars.enemy.moreText,
    enemyRailX: bars.enemy.railRect.x,
    zoom: bars.zoom
      ? {
          side: bars.zoom.side,
          rows: bars.zoom.rows.map((row) => row.length),
          panel: bars.zoom.panelRect,
        }
      : null,
  });
}
await writeFile(
  path.join(OUT_DIR, "manifest.json"),
  JSON.stringify({ viewport: `${WIDTH}x${HEIGHT}`, scenarios: manifest }, null, 2),
  "utf8",
);
console.log(`rendered ${scenarios.length} scenarios -> ${OUT_DIR}`);
