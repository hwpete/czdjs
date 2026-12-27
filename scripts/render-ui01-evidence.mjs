import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { getDexDetail } from "../src/core/dex/index.ts";
import {
  computeDexDetailLayout,
  computeDexLayout,
  computeLoadoutLayout,
  createDexPage,
  createLoadoutPage,
} from "../src/view/pages/index.ts";
import { computeViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ui01");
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
      const id = `ui01-clip-${clipSeq}`;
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
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(
      await readFile(path.join(dir, `${name}.json`), "utf8"),
    );
  }
  return tables;
}

const tables = await readAllTables();
const BASE_SAVE = Object.freeze({
  generals: ["gen_guanyu", "gen_zhangfei"],
  weapons: ["eq_qinglongdao"],
  armors: ["eq_xuantiejia"],
  fragments: { frag_eq_qinglongdao: 2, frag_eq_xuantie: 2 },
  tokens: 80,
  general_stars: {
    gen_guanyu: 3,
    gen_zhangfei: 4,
    gen_zhugeliang: 0,
  },
  unit_stars: {
    unit_daodun: 4,
    unit_changqiang: 2,
    unit_gongbing: 3,
    unit_qibing: 1,
    unit_zhongdun: 5,
    unit_jibing: 0,
    unit_nubing: 2,
    unit_zhongqi: 4,
    unit_chongche: 3,
  },
});

function createStore(overrides = {}) {
  const scenario = { ...BASE_SAVE, ...overrides };
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.1.1" });
  store.load();
  const updated = store.update((draft) => {
    draft.unlocked.generals = [...scenario.generals];
    draft.unlocked.weapons = [...scenario.weapons];
    draft.unlocked.armors = [...scenario.armors];
    draft.fragments = { ...scenario.fragments };
    draft.progression.general_stars = { ...scenario.general_stars };
    draft.progression.unit_stars = { ...scenario.unit_stars };
    draft.progression.tokens = scenario.tokens;
  });
  if (!updated.ok) throw new Error(updated.message);
  return store;
}

function render(page) {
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

function tap(page, x, y) {
  page.onInput({
    type: "tap",
    x,
    y,
    screenX: x * VIEWPORT.scale,
    screenY: y * VIEWPORT.scale,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
}

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function dexLayout(page, theme) {
  const state = page.getState();
  return computeDexLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    view: state.view,
    configError: state.configError,
    highlighted: state.highlight,
    scrollOffset: state.scrollOffset,
    hintTextOverride: state.hintText,
    hintClickable: state.hintClickable,
  });
}

function dexDetailLayout(page, store, theme) {
  const state = page.getState();
  const catalog = page.getCatalog();
  if (!catalog || state.modal?.type !== "detail") {
    throw new Error("detail modal is not open");
  }
  const detail = getDexDetail(
    catalog,
    store.getState().save,
    state.modal.kind,
    state.modal.id,
  );
  if (!detail) throw new Error("detail entry not found");
  return computeDexDetailLayout(theme, detail, {
    logicalHeight: state.safeArea.logicalHeight,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: state.detailScrollOffset,
    starUpgrade: state.starUpgrade,
  });
}

function loadoutLayout(page, theme) {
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
    saveState: state.saveErrorMessage !== null
      ? "error"
      : state.dirty
        ? "dirty"
        : "clean",
    saveErrorMessage: state.saveErrorMessage,
    scrollOffset: state.scrollOffset,
  });
}

const scenarios = [];
const svgFiles = [];

async function recordScenario(id, title, expectedTexts, build) {
  const result = await build();
  const svg = result.svg ?? render(result.page);
  const svgPath = path.join(OUT_DIR, `${id}.svg`);
  await writeFile(svgPath, svg.toSvg(), "utf8");
  const texts = svg.texts();
  const missing = expectedTexts.filter(
    (expected) => !texts.some((text) => text.includes(expected)),
  );
  if (missing.length > 0) {
    throw new Error(`${id} missing expected texts: ${missing.join(", ")}`);
  }
  svgFiles.push(id);
  scenarios.push({
    id,
    title,
    expectedTexts,
    page: result.page.getState().pageId,
    tab: result.page.getState().tab,
    modal: result.page.getState().modal,
    stateIds: result.page.getState().stateIds,
    primaryStateId: result.page.getState().primaryStateId,
    geometry: result.geometry ?? null,
  });
}

await mkdir(OUT_DIR, { recursive: true });
const defaultTheme = createTheme();

await recordScenario(
  "ui01-dex-units",
  "SCR-03 小兵 Tab：9 兵种、配置属性与 0-5★",
  ["小兵 9", "兵种 9", "刀盾兵", "4★", "生命120 · 攻8 · 防40", "查看详情", "共 9 个兵种"],
  async () => {
    const page = createDexPage({
      tables,
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    render(page);
    const layout = dexLayout(page, defaultTheme);
    return {
      page,
      geometry: {
        tabCount: layout.tabs.length,
        tabWidths: layout.tabs.map((tab) => tab.rect.width),
        filtersVisible: layout.filterRow1Rect !== null,
        totalCells: layout.totalCellCount,
        visibleCells: layout.cells.length,
        maxScroll: layout.maxScroll,
        starRects: layout.cells.slice(0, 3).map((cell) => cell.starText),
      },
    };
  },
);

await recordScenario(
  "ui01-dex-unit-detail",
  "SCR-03 小兵详情：星等条、属性矩阵、标签与独立特性卡",
  [
    "兵种资料",
    "星级 4★ / 5★",
    "生命",
    "120",
    "攻击",
    "8",
    "防御",
    "40",
    "射程",
    "1 格",
    "攻速",
    "1 秒/次",
    "移速",
    "40",
    "粮耗",
    "1",
    "攻墙系数",
    "100%",
    "定位与标签",
    "近战",
    "前排",
    "盾兵",
    "兵种特性",
    "盾防",
    "受到远程单位伤害 -20%",
    "只读兵种资料",
  ],
  async () => {
    const store = createStore();
    const page = createDexPage({
      tables,
      saveStore: store,
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    render(page);
    const layout = dexLayout(page, defaultTheme);
    const card = layout.cells.find((cell) => cell.entry.id === "unit_daodun");
    const point = center(card.rect);
    tap(page, point.x, point.y);
    const svg = render(page);
    const detailLayout = dexDetailLayout(page, store, defaultTheme);
    return {
      page,
      svg,
      geometry: {
        starRect: card.starRect,
        actionBandHeight: card.actionBandRect.height,
        detailModalStateId: page.getState().modalStateId,
        starBanner: detailLayout.structured?.starBanner?.text ?? null,
        metrics: detailLayout.structured?.metrics.map((metric) => [
          metric.label,
          metric.value,
        ]) ?? [],
        tagChips: detailLayout.structured?.tagSection?.chips.map((chip) => chip.label) ?? [],
        callouts: detailLayout.structured?.callouts.map((callout) => ({
          id: callout.id,
          label: callout.label,
          title: callout.title,
        })) ?? [],
        statusRect: detailLayout.statusRect,
        contentHeight: detailLayout.contentHeight,
        maxScroll: detailLayout.maxScroll,
      },
    };
  },
);

await recordScenario(
  "ui01-dex-general-detail",
  "SCR-03 武将详情：属性矩阵、姓名配方、领阵阵法与装备卡",
  [
    "已拥有",
    "星级 3★ / 5★",
    "生命",
    "260",
    "攻击",
    "30",
    "防御",
    "45",
    "兵力",
    "4",
    "姓名配方 · 阵营 蜀",
    "关",
    "羽",
    "领阵阵法",
    "青龙偃月阵",
    "前排生命上限 +30%",
    "成阵光环：全体生命上限 +10%",
    "武器",
    "青龙偃月刀",
    "斩杀：目标HP≤35% 伤害 +25%",
    "盔甲",
    "玄铁甲",
    "不屈：首次致命保留 1 HP",
    "星级成长",
    "已拥有 · 已在阵容",
  ],
  async () => {
    const store = createStore();
    const page = createDexPage({
      tables,
      saveStore: store,
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
      initialTab: "general",
    });
    page.onEnter();
    render(page);
    const layout = dexLayout(page, defaultTheme);
    const card = layout.cells.find((cell) => cell.entry.id === "gen_guanyu");
    const point = center(card.rect);
    tap(page, point.x, point.y);
    const svg = render(page);
    const detailLayout = dexDetailLayout(page, store, defaultTheme);
    return {
      page,
      svg,
      geometry: {
        starBanner: detailLayout.structured?.starBanner?.text ?? null,
        metrics: detailLayout.structured?.metrics.map((metric) => [
          metric.label,
          metric.value,
        ]) ?? [],
        tagChips: detailLayout.structured?.tagSection?.chips.map((chip) => chip.label) ?? [],
        callouts: detailLayout.structured?.callouts.map((callout) => ({
          id: callout.id,
          label: callout.label,
          title: callout.title,
          bodyLineCount: callout.bodyLines.length,
        })) ?? [],
        contentHeight: detailLayout.contentHeight,
        maxScroll: detailLayout.maxScroll,
      },
    };
  },
);

await recordScenario(
  "ui01-dex-general-stars",
  "SCR-03 武将 Tab：星级与既有碎片/三态/筛选共存",
  ["武将 2/15", "装备 2/30", "小兵 9", "3★", "4★", "已拥有", "未解锁", "全部"],
  async () => {
    const page = createDexPage({
      tables,
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
    });
    page.onEnter();
    render(page);
    const layout = dexLayout(page, defaultTheme);
    return {
      page,
      geometry: {
        filterVisible: layout.filterRow1Rect !== null,
        sortLabel: layout.sortButton?.label ?? null,
        starRects: layout.cells.slice(0, 3).map((cell) => cell.starText),
      },
    };
  },
);

await recordScenario(
  "ui01-dex-units-empty",
  "SCR-03 小兵空配置：只读空态与返回",
  ["小兵 0", "暂无兵种资料", "返回", "武将 2/15", "装备 2/30"],
  async () => {
    const page = createDexPage({
      tables: { ...tables, units: [] },
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    return { page };
  },
);

const largePreferences = Object.freeze({
  largeText: true,
  highContrast: true,
  reducedMotion: true,
});
const largeTheme = createTheme(largePreferences);
await recordScenario(
  "ui01-dex-units-large-contrast",
  "SCR-03 小兵 Tab：大字 1.25× + 高对比 + 减少动效",
  ["小兵 9", "刀盾兵", "4★", "查看详情", "共 9 个兵种", "血120 攻8 防40"],
  async () => {
    const page = createDexPage({
      tables,
      saveStore: createStore(),
      theme: largeTheme,
      preferences: largePreferences,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    render(page);
    const layout = dexLayout(page, largeTheme);
    const starInside = layout.cells.every(
      (cell) =>
        cell.starRect &&
        cell.starRect.x >= cell.rect.x &&
        cell.starRect.x + cell.starRect.width <= cell.rect.x + cell.rect.width,
    );
    if (!starInside) throw new Error("large star badge escapes card bounds");
    return {
      page,
      geometry: {
        tabCount: layout.tabs.length,
        tabsNonOverlapping: layout.tabs.every(
          (tab, index) =>
            index === 0 ||
            layout.tabs[index - 1].rect.x + layout.tabs[index - 1].rect.width <
              tab.rect.x,
        ),
        starInside,
        totalCells: layout.totalCellCount,
        visibleCells: layout.cells.length,
      },
    };
  },
);

await recordScenario(
  "ui01-dex-unit-detail-large-contrast",
  "SCR-03 小兵详情：大字 1.25× + 高对比，结构卡片可滚动",
  [
    "兵种资料",
    "星级 4★ / 5★",
    "生命",
    "120",
    "攻墙系数",
    "100%",
    "定位与标签",
    "兵种特性",
    "盾防",
    "受到远程单位伤害 -20%",
    "只读兵种资料",
  ],
  async () => {
    const store = createStore();
    const page = createDexPage({
      tables,
      saveStore: store,
      theme: largeTheme,
      preferences: largePreferences,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    render(page);
    const grid = dexLayout(page, largeTheme);
    const card = grid.cells.find((cell) => cell.entry.id === "unit_daodun");
    const point = center(card.rect);
    tap(page, point.x, point.y);
    const svg = render(page);
    const detailLayout = dexDetailLayout(page, store, largeTheme);
    const structured = detailLayout.structured;
    if (!structured) throw new Error("large unit detail is not structured");
    const insidePanel = [
      ...structured.metrics.map((metric) => metric.rect),
      ...structured.callouts.map((callout) => callout.rect),
    ].every(
      (rect) =>
        rect.x >= 28 &&
        rect.x + rect.width <= LOGICAL_WIDTH - 28,
    );
    if (!insidePanel) throw new Error("large unit detail card escapes panel width");
    return {
      page,
      svg,
      geometry: {
        metricCount: structured.metrics.length,
        tagChipCount: structured.tagSection?.chips.length ?? 0,
        callouts: structured.callouts.map((callout) => ({
          id: callout.id,
          rect: callout.rect,
          bodyLineCount: callout.bodyLines.length,
        })),
        insidePanel,
        contentHeight: detailLayout.contentHeight,
        maxScroll: detailLayout.maxScroll,
      },
    };
  },
);

await recordScenario(
  "ui01-loadout-stars",
  "SCR-02 阵容页：槽位与列表显示武将星级",
  ["阵容", "3★", "4★", "关羽", "张飞", "攻", "防"],
  async () => {
    const page = createLoadoutPage({
      tables,
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
    });
    page.onEnter();
    render(page);
    const layout = loadoutLayout(page, defaultTheme);
    const visibleStars = layout.rows.map((row) => row.starRect);
    const overlaps = layout.rows.some(
      (row) => row.starRect.x + row.starRect.width >= row.factionRect.x,
    );
    if (overlaps) throw new Error("loadout row star overlaps faction tag");
    return {
      page,
      geometry: {
        visibleStars: visibleStars.length,
        rowStarRect: layout.rows[0].starRect,
        slotWidth: layout.slotRects[0].width,
        rowHeight: layout.rowHeight,
      },
    };
  },
);

await recordScenario(
  "ui01-loadout-detail-star",
  "SCR-02 武将详情：副标题显示当前星级/上限",
  ["详情与装备 · 3★/5★", "关羽", "武器", "盔甲", "关闭"],
  async () => {
    const page = createLoadoutPage({
      tables,
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
    });
    page.onEnter();
    render(page);
    const layout = loadoutLayout(page, defaultTheme);
    const point = center(layout.slotRects[0]);
    page.onInput({
      type: "longPress",
      x: point.x,
      y: point.y,
      screenX: point.x * VIEWPORT.scale,
      screenY: point.y * VIEWPORT.scale,
      pointerId: 1,
      timestamp: 0,
      durationMs: 450,
    });
    const svg = render(page);
    return { page, svg };
  },
);

await recordScenario(
  "ui01-loadout-formation-star",
  "SCR-02 / OVL-07 阵法弹窗：武将槽位显示星级",
  ["青龙偃月阵", "3★", "前排生命上限", "武将格", "兵种格"],
  async () => {
    const page = createLoadoutPage({
      tables,
      saveStore: createStore(),
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
    });
    page.onEnter();
    render(page);
    const layout = loadoutLayout(page, defaultTheme);
    const row = layout.rows.find((item) => item.row.id === "gen_guanyu");
    const point = center(row.formationHitRect);
    tap(page, point.x, point.y);
    const svg = render(page);
    return {
      page,
      svg,
      geometry: { modal: page.getState().modal },
    };
  },
);

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
const pngFiles = [];
if (edge) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "ui01-edge-"));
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
    // Edge may keep its temporary profile locked briefly after the last screenshot.
  }
}

await writeFile(
  path.join(OUT_DIR, "ui01-render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      task: "UI-01 / JYKJ-151",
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
