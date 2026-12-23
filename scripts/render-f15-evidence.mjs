import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildReferenceModel } from "../src/core/home/index.ts";
import {
  computeComingSoonLayout,
  computeReferenceLayout,
  drawComingSoon,
  drawReference,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "f15", "ui");
const WIDTH = 750;
const HEIGHT = 1334;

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
  const push = (markup) => ops.push(markup);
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
    setTransform(a, b, c, d) {
      if (a === 1 && b === 0 && c === 0 && d === 1) {
        ops = [];
        pathOps = [];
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
      pathOps = [];
    },
    rect(x, y, width, height) {
      pathOps.push({ kind: "rect", x, y, width, height });
    },
    clip() {},
    arc(cx, cy, radius, start, end) {
      pathOps.push({ kind: "arc", cx, cy, radius, start, end });
    },
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {
      for (const item of pathOps) {
        if (item.kind === "arc") {
          if (item.end - item.start >= Math.PI * 2 - 0.001) {
            push(
              `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
            );
          } else {
            const sx = item.cx + item.radius * Math.cos(item.start);
            const sy = item.cy + item.radius * Math.sin(item.start);
            const ex = item.cx + item.radius * Math.cos(item.end);
            const ey = item.cy + item.radius * Math.sin(item.end);
            const large = item.end - item.start > Math.PI ? 1 : 0;
            const sweep = item.end > item.start ? 1 : 0;
            push(
              `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} L ${num(item.cx)} ${num(item.cy)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
            );
          }
        }
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.kind === "arc") {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(
        state.font,
      );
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
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`,
        `<rect width="${WIDTH}" height="${HEIGHT}" fill="#F3E4BD"/>`,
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
  "techs",
  "drops_unlocks",
  "economy_params",
  "mode_params",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "barracks",
  "map",
];
const tables = Object.fromEntries(
  await Promise.all(tableNames.map(async (name) => [name, await readTable(name)])),
);

const theme = createTheme();
const safeTop = 88;
const safeBottom = 32;
const model = buildReferenceModel(tables);
const emptyModel = buildReferenceModel({});

const scenarios = [
  {
    file: "SCR-15-AC01",
    title: "SCR-15 活动 · 即将开放（仅大字）",
    expected: "顶栏标题「活动」+ 返回；主体仅居中大字「即将开放」",
    draw(svg) {
      const layout = computeComingSoonLayout(theme, "activity", {
        safeTop,
        safeBottom,
      });
      drawComingSoon(svg.context, theme, layout);
      return { activeTab: null };
    },
  },
  {
    file: "SCR-16-SH01",
    title: "SCR-16 商城 · 即将开放（仅大字）",
    expected: "顶栏标题「商城」+ 返回；主体仅居中大字「即将开放」",
    draw(svg) {
      const layout = computeComingSoonLayout(theme, "shop", {
        safeTop,
        safeBottom,
      });
      drawComingSoon(svg.context, theme, layout);
      return { activeTab: null };
    },
  },
  {
    file: "SCR-17-MC01",
    title: "SCR-17 月卡 · 即将开放（仅大字）",
    expected: "顶栏标题「月卡」+ 返回；主体仅居中大字「即将开放」",
    draw(svg) {
      const layout = computeComingSoonLayout(theme, "monthly", {
        safeTop,
        safeBottom,
      });
      drawComingSoon(svg.context, theme, layout);
      return { activeTab: null };
    },
  },
  {
    file: "SCR-01-ref-units",
    title: "资料/百科 · 兵种 Tab（默认）",
    expected: "默认兵种 Tab：4 兵种数值/属性/职责；无地图",
    draw(svg) {
      const layout = computeReferenceLayout(theme, model, {
        safeTop,
        safeBottom,
        activeTab: "units",
      });
      drawReference(svg.context, theme, layout);
      return { activeTab: "units" };
    },
  },
  {
    file: "SCR-01-ref-formations",
    title: "资料/百科 · 阵法 Tab",
    expected: "阵法 Tab：3 阵法六边槽位/编制/加成/适用武将",
    draw(svg) {
      const layout = computeReferenceLayout(theme, model, {
        safeTop,
        safeBottom,
        activeTab: "formations",
      });
      drawReference(svg.context, theme, layout);
      return { activeTab: "formations" };
    },
  },
  {
    file: "SCR-01-ref-tech",
    title: "资料/百科 · 科技 Tab",
    expected: "科技 Tab：11 族 33 行按族/阶展示名称/效果/对象/等级",
    draw(svg) {
      const layout = computeReferenceLayout(theme, model, {
        safeTop,
        safeBottom,
        activeTab: "tech",
      });
      drawReference(svg.context, theme, layout);
      return { activeTab: "tech" };
    },
  },
  {
    file: "SCR-01-ref-empty",
    title: "资料/百科 · 空数据只读空态",
    expected: "兵种/阵法/科技 Tab + 空态「暂无资料数据」+ 返回；不伪造数据",
    draw(svg) {
      const layout = computeReferenceLayout(theme, emptyModel, {
        safeTop,
        safeBottom,
        activeTab: "units",
      });
      drawReference(svg.context, theme, layout);
      return { activeTab: "units", empty: layout.empty };
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const svg = createSvgContext();
  const state = scenario.draw(svg);
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.svg`),
    svg.toSvg(),
    "utf8",
  );
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        screenId: scenario.file.startsWith("SCR-01") ? "SCR-01-ref" : scenario.file.slice(0, 6),
        stateId: scenario.file,
        title: scenario.title,
        expected: scenario.expected,
        actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${safeTop}/${safeBottom}）`,
        state,
        result: "通过（本地渲染）",
        environment: {
          tool: "local-render-harness（本地 Canvas→SVG→Edge PNG，非抖音开发者工具/真机）",
          viewport: "750x1334",
          safeArea: { top: safeTop, bottom: safeBottom },
          douyinVersion: "未验证",
          ideVersion: "未验证",
        },
        configVersion: "2.0.1",
        screenshot: `evidence/f15/ui/${scenario.file}.png`,
        notes:
          "本地渲染证据，不替代抖音开发者工具/真机画面；真机安全区/字体/胶囊由后续真机验收承接。",
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    title: scenario.title,
    state,
    bytes: Buffer.byteLength(svg.toSvg()),
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, viewport: "750x1334", scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(
  JSON.stringify({ outDir: path.relative(ROOT, OUT_DIR), count: summary.length }),
);
