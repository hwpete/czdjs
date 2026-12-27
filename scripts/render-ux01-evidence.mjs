import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  computeLoadoutDetailLayout,
  computeLoadoutLayout,
  createLoadoutPage,
} from "../src/view/pages/index.ts";
import {
  createLoadoutCatalog,
  createWorkingLoadout,
  getGeneralDetail,
} from "../src/core/loadout/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ux01");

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
  let clipId = null;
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
    rect: null,
    clipId: null,
  };
  const stack = [];
  const push = (markup) => {
    if (state.clipId) {
      ops.push(`<g clip-path="url(#${state.clipId})">${markup}</g>`);
    } else {
      ops.push(markup);
    }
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
      stack.push({
        fillStyle: state.fillStyle,
        strokeStyle: state.strokeStyle,
        lineWidth: state.lineWidth,
        globalAlpha: state.globalAlpha,
        font: state.font,
        textAlign: state.textAlign,
        textBaseline: state.textBaseline,
        clipId: state.clipId,
      });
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
      state.rect = null;
    },
    rect(x, y, width, height) {
      pathRect = { x, y, width, height };
      state.rect = pathRect;
    },
    clip() {
      if (!pathRect) return;
      clipSeq += 1;
      const id = `ux01-clip-${clipSeq}`;
      defs.push(
        `<clipPath id="${id}"><rect x="${num(pathRect.x)}" y="${num(pathRect.y)}" width="${num(pathRect.width)}" height="${num(pathRect.height)}"/></clipPath>`,
      );
      clipId = id;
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
        } else {
          const sx = shape.cx + shape.radius * Math.cos(shape.start);
          const sy = shape.cy + shape.radius * Math.sin(shape.start);
          const ex = shape.cx + shape.radius * Math.cos(shape.end);
          const ey = shape.cy + shape.radius * Math.sin(shape.end);
          const large = shape.end - shape.start > Math.PI ? 1 : 0;
          const sweep = shape.end > shape.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(shape.radius)} ${num(shape.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} L ${num(shape.cx)} ${num(shape.cy)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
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
            `<path d="M ${num(sx)} ${num(sy)} A ${num(shape.radius)} ${num(shape.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathShapes = [];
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
    reset() {
      ops = [];
      pathShapes = [];
      pathPoints = [];
      pathRect = null;
      clipId = null;
    },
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
        .map((match) => match[1].replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
    },
  };
}

async function readTable(name) {
  const raw = await readFile(
    path.join(ROOT, "config", "generated", "tables", `${name}.json`),
    "utf8",
  );
  return JSON.parse(raw);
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
  await Promise.all(
    tableNames.map(async (name) => [name, await readTable(name)]),
  ),
);

function makeViewport(logicalHeight) {
  const scale = 0.5;
  const snapshot = {
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight,
    screenWidth: LOGICAL_WIDTH * scale,
    screenHeight: logicalHeight * scale,
    pixelRatio: 1,
    scale,
    offsetX: 0,
    offsetY: 0,
    backingWidth: LOGICAL_WIDTH * scale,
    backingHeight: logicalHeight * scale,
  };
  return {
    ...snapshot,
    toLogical(x, y) {
      return { x: x / scale, y: y / scale };
    },
    snapshot() {
      return snapshot;
    },
  };
}

function prepareStore(scenario) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
  store.load();
  const updated = store.update((draft) => {
    draft.unlocked.generals = [...(scenario.generals ?? ["gen_guanyu"])];
    draft.unlocked.weapons = [...(scenario.weapons ?? [])];
    draft.unlocked.armors = [...(scenario.armors ?? [])];
    draft.fragments = { ...(scenario.fragments ?? {}) };
    if (scenario.loadout) {
      draft.loadout = {
        selected_generals: [...scenario.loadout.selected_generals],
        equipment_by_general: JSON.parse(
          JSON.stringify(scenario.loadout.equipment_by_general),
        ),
        unit_pool: [],
      };
    }
  });
  if (!updated.ok) throw new Error(updated.message);
  return store;
}

function inside(rect, x, y) {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

async function renderScenario(scenario) {
  const height = scenario.logicalHeight ?? 1334;
  const svg = createSvgContext(height);
  const store = prepareStore(scenario);
  const preferences = scenario.preferences ?? {};
  const theme = createTheme(preferences);
  const page = createLoadoutPage({ tables, saveStore: store, theme });
  page.onEnter();
  const viewport = makeViewport(height);
  const frame = {
    context: svg.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: height,
    now: 0,
  };
  page.render(frame);
  const state0 = page.getState();
  const layout0 = computeLoadoutLayout(theme, {
    safeTop: state0.safeArea.topStart,
    safeBottom: state0.safeArea.bottomSafe,
    logicalHeight: state0.safeArea.logicalHeight,
    capsule: state0.safeArea.capsule,
    slots: state0.slots,
    selectedSlot: state0.selectedSlot,
    filter: state0.filter,
    rows: state0.rows,
    issues: state0.validation.issues,
    saveState: state0.dirty ? "dirty" : "clean",
  });
  const touch = (type, x, y) => {
    page.onInput({
      type,
      x,
      y,
      screenX: x * 0.5,
      screenY: y * 0.5,
      pointerId: 1,
      timestamp: 0,
      durationMs: 0,
    });
  };
  if (scenario.filter) {
    const chip = layout0.filterChips.find((item) => item.label === scenario.filter);
    if (chip) {
      const point = center(chip.rect);
      touch("tap", point.x, point.y);
    }
  }
  if (scenario.openDetail) {
    const point = center(layout0.slotRects[scenario.openDetail.slot ?? 0]);
    touch("longPress", point.x, point.y);
    if (scenario.openDetail.scrollBy) {
      const state = page.getState();
      const catalog = createLoadoutCatalog(tables);
      const working = createWorkingLoadout(catalog, store.getState().save);
      const detail = getGeneralDetail(
        catalog,
        store.getState().save,
        working,
        state.modal.generalId,
      );
      const detailLayout = computeLoadoutDetailLayout(theme, detail, {
        logicalHeight: state.safeArea.logicalHeight,
        safeTop: state.safeArea.topStart,
        safeBottom: state.safeArea.bottomSafe,
        scrollOffset: 0,
      });
      const startX = LOGICAL_WIDTH / 2;
      const startY = detailLayout.viewportRect.y + 40;
      touch("start", startX, startY);
      touch("move", startX, startY - scenario.openDetail.scrollBy);
      touch("end", startX, startY - scenario.openDetail.scrollBy);
    }
  }
  svg.reset();
  page.render(frame);
  const state = page.getState();
  return { svg: svg.toSvg(), texts: svg.texts(), state, theme };
}

const shared = {
  generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
  weapons: ["eq_qinglongdao"],
  armors: ["eq_xuantiejia"],
  fragments: {
    frag_zhangfei: 3,
    frag_zhugeliang: 5,
    frag_eq_qinglongdao: 2,
    frag_eq_xuantie: 2,
  },
  loadout: {
    selected_generals: ["gen_guanyu", "gen_zhangfei"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
  },
};

const scenarios = [
  {
    file: "ux01-v0.2-main-default",
    title: "SCR-02 v0.2 默认主界面（徽标/装备摘要/两行底栏）",
    save: shared,
    expectedTexts: ["阵容", "当前替换位", "装备 未装备", "✓ 已保存"],
  },
  {
    file: "ux01-v0.2-filter-empty",
    title: "SCR-02 v0.2 筛选空态（魏）+ 查看全部",
    save: shared,
    filter: "魏",
    expectedTexts: ["该阵营暂无可上阵武将", "查看全部"],
  },
  {
    file: "ux01-v0.2-detail-panel",
    title: "SCR-02 v0.2 底部详情面板（当前装备描边/固定标题与底栏）",
    save: shared,
    openDetail: { slot: 0 },
    expectedTexts: ["详情与装备", "青龙偃月刀", "攻击 +10% · 当前", "关闭", "下阵"],
  },
  {
    file: "ux01-v0.2-large-text",
    title: "SCR-02 v0.2 大字模式主界面（不重叠）",
    save: {
      ...shared,
      loadout: {
        selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
        equipment_by_general: {
          gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
          gen_zhangfei: { weapon: null, armor: null },
          gen_zhugeliang: { weapon: null, armor: null },
        },
      },
    },
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expectedTexts: ["阵容", "当前替换位", "已选 3 名武将", "✓ 已保存"],
  },
  {
    file: "ux01-v0.2-large-detail-scroll",
    title: "SCR-02 v0.2 大字底部面板限高滚动（拖动后）",
    save: shared,
    logicalHeight: 900,
    preferences: { largeText: true },
    openDetail: { slot: 0, scrollBy: 140 },
    expectedTexts: ["详情与装备", "武器", "盔甲", "关闭"],
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const result = await renderScenario({
    ...scenario.save,
    ...scenario,
  });
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, result.svg, "utf8");
  const missingExpected = scenario.expectedTexts.filter(
    (expected) => !result.texts.some((text) => text.includes(expected)),
  );
  if (missingExpected.length > 0) {
    throw new Error(
      `${scenario.file} missing expected texts: ${missingExpected.join(", ")}`,
    );
  }
  summary.push({
    file: `${scenario.file}.svg`,
    title: scenario.title,
    logicalHeight: scenario.logicalHeight ?? 1334,
    preferences: scenario.preferences ?? {},
    filter: result.state.filter,
    modal: result.state.modal,
    dirty: result.state.dirty,
    saveStatusText: result.state.saveStatusText,
    detailScrollOffset: result.state.detailScrollOffset,
    expectedTextsChecked: scenario.expectedTexts,
  });
}
await writeFile(
  path.join(OUT_DIR, "ux01-v0.2-render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(
  JSON.stringify({
    outDir: path.relative(ROOT, OUT_DIR),
    count: summary.length,
    files: summary.map((item) => item.file),
  }),
);
