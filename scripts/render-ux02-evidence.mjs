import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  computeDexDetailLayout,
  computeDexLayout,
  createDexPage,
} from "../src/view/pages/index.ts";
import { getDexDetail } from "../src/core/dex/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ux02");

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
    },
    rect(x, y, width, height) {
      pathRect = { x, y, width, height };
    },
    clip() {
      if (!pathRect) return;
      clipSeq += 1;
      const id = `ux02-clip-${clipSeq}`;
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
        .map((match) =>
          match[1]
            .replaceAll("&amp;", "&")
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">"),
        );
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

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function extraGeneralTables(count) {
  const generals = [...tables.generals];
  const drops = [...tables.drops_unlocks];
  for (let index = 0; index < count; index += 1) {
    const base = tables.generals[0];
    const id = `gen_extra_${index}`;
    const fragmentId = `frag_extra_${index}`;
    generals.push({ ...base, id, name: `将${index}`, unlock_fragment_id: fragmentId });
    drops.push({
      fragment_id: fragmentId,
      target_type: "general",
      target_id: id,
      unlock_threshold: 3,
      drop_weight: 100,
      only_on_win: true,
      round_gate: 1,
      enabled: true,
    });
  }
  return { ...tables, generals, drops_unlocks: drops };
}

function layoutFromPage(page, theme) {
  const state = page.getState();
  return computeDexLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    view: state.view,
    configError: state.configError,
    highlighted: state.highlight,
    scrollOffset: state.scrollOffset,
    hintTextOverride: state.hintText,
    hintClickable: state.hintClickable,
  });
}

function cardOf(layout, id) {
  return layout.cells.find((cell) => cell.entry.id === id);
}

function bodyPoint(cell) {
  return {
    x: cell.rect.x + cell.rect.width / 2,
    y: cell.nameRect.y + cell.nameRect.height / 2,
  };
}

async function renderScenario(scenario) {
  const height = scenario.logicalHeight ?? 1334;
  const svg = createSvgContext(height);
  const scenarioTables = scenario.scroll
    ? extraGeneralTables(9)
    : scenario.emptyPool
      ? { ...tables, generals: [], equipment: [] }
      : scenario.configError
        ? { ...tables, drops_unlocks: undefined }
        : tables;
  const store = prepareStore(scenario);
  const preferences = scenario.preferences ?? {};
  const theme = createTheme(preferences);
  let clock = 0;
  const page = createDexPage({
    tables: scenarioTables,
    saveStore: store,
    theme,
    initialTab: scenario.initialTab,
    now: () => clock,
  });
  page.onEnter();
  const viewport = makeViewport(height);
  const frame = {
    context: svg.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: height,
    now: 0,
  };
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
  const tapRect = (rect) => {
    const point = center(rect);
    touch("tap", point.x, point.y);
  };
  page.render(frame);
  let layout = layoutFromPage(page, theme);
  if (scenario.statusFilter) {
    const chip = layout.statusFilters.find(
      (option) => option.id === scenario.statusFilter,
    );
    if (chip) tapRect(chip.rect);
  }
  if (scenario.slotFilter) {
    layout = layoutFromPage(page, theme);
    const chip = layout.slotFilters.find(
      (option) => option.id === scenario.slotFilter,
    );
    if (chip) tapRect(chip.rect);
  }
  if (scenario.sortToggle) {
    layout = layoutFromPage(page, theme);
    if (layout.sortButton) tapRect(layout.sortButton.rect);
  }
  if (scenario.openCard) {
    layout = layoutFromPage(page, theme);
    const cell = cardOf(layout, scenario.openCard);
    const point = bodyPoint(cell);
    touch("tap", point.x, point.y);
  }
  if (scenario.detailScrollBy) {
    const state = page.getState();
    const catalog = page.getCatalog();
    const detail = getDexDetail(
      catalog,
      store.getState().save,
      state.modal.kind,
      state.modal.id,
    );
    const detailLayout = computeDexDetailLayout(theme, detail, {
      logicalHeight: state.safeArea.logicalHeight,
      safeTop: state.safeArea.topStart,
      safeBottom: state.safeArea.bottomSafe,
      scrollOffset: 0,
    });
    const x = LOGICAL_WIDTH / 2;
    const y = detailLayout.viewportRect.y + 60;
    touch("start", x, y);
    touch("move", x, y - scenario.detailScrollBy);
    touch("end", x, y - scenario.detailScrollBy);
  }
  if (scenario.failSave) {
    store.update = () => ({
      ok: false,
      code: "storage_failed",
      message: "quota exceeded",
    });
  }
  if (scenario.unlockCard) {
    layout = layoutFromPage(page, theme);
    if (scenario.unlockFromDetail) {
      const state = page.getState();
      const detail = getDexDetail(
        page.getCatalog(),
        store.getState().save,
        state.modal.kind,
        state.modal.id,
      );
      const detailLayout = computeDexDetailLayout(theme, detail, {
        logicalHeight: state.safeArea.logicalHeight,
        safeTop: state.safeArea.topStart,
        safeBottom: state.safeArea.bottomSafe,
        scrollOffset: state.detailScrollOffset,
      });
      if (detailLayout.unlockButtonRect) tapRect(detailLayout.unlockButtonRect);
    } else {
      const cell = cardOf(layout, scenario.unlockCard);
      tapRect(cell.actionBandRect);
    }
  }
  if (scenario.scrollBy) {
    layout = layoutFromPage(page, theme);
    const x = 200;
    const y = layout.gridRect.y + 200;
    touch("start", x, y);
    touch("move", x, y - scenario.scrollBy);
    touch("end", x, y - scenario.scrollBy);
  }
  svg.reset();
  page.render(frame);
  return { svg: svg.toSvg(), texts: svg.texts(), state: page.getState(), theme, layout: layoutFromPage(page, theme) };
}

const baseSave = {
  generals: ["gen_guanyu"],
  weapons: [],
  armors: [],
  fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
  loadout: {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
  },
};

const equipmentSave = {
  generals: ["gen_guanyu", "gen_zhangfei"],
  weapons: ["eq_qinglongdao"],
  armors: [],
  fragments: {
    frag_eq_zhangba: 2,
    frag_eq_xuantie: 1,
    frag_eq_bagua: 4,
    frag_zhugeliang: 2,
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
    file: "ux02-01-default-three-states",
    title: "SCR-03 默认武将页：3 列 3:4 网格、三态、Tab 已拥有/总数、条件提示",
    save: baseSave,
    expectedTexts: [
      "图鉴",
      "收集 1/7",
      "武将 1/3",
      "装备 0/4",
      "全部 3",
      "可解锁 1",
      "默认顺序",
      "可解锁 1 项 · 点「解锁」或卡片看详情",
      "关羽",
      "张飞",
      "诸葛亮",
      "3/3 已满",
      "2/5 · 还差 3 片",
      "解锁",
    ],
  },
  {
    file: "ux02-02-equipment-slots-equipped",
    title: "SCR-03 装备页：槽位筛选行、武器·归属副信息、已拥有·已装备",
    save: equipmentSave,
    initialTab: "equipment",
    expectedTexts: [
      "装备 1/4",
      "全部",
      "武器",
      "盔甲",
      "已拥有 · 已装备",
      "武器 · 关羽",
      "武器 · 张飞",
      "盔甲 · 诸葛亮",
      "可解锁 2 项 · 点「解锁」或卡片看详情",
    ],
  },
  {
    file: "ux02-03-filter-status-sort",
    title: "SCR-03 筛选/排序：未解锁状态 + 解锁优先顺序",
    save: baseSave,
    statusFilter: "locked",
    sortToggle: true,
    expectedTexts: ["未解锁 1", "解锁优先", "距解锁最近：诸葛亮 2/5（还差 3 片）"],
  },
  {
    file: "ux02-04-no-result-clear",
    title: "SCR-03 无结果态：装备 可解锁∩盔甲 为空 + 清除筛选",
    save: {
      ...equipmentSave,
      weapons: [],
      fragments: { frag_eq_qinglongdao: 2, frag_eq_xuantie: 1 },
    },
    initialTab: "equipment",
    statusFilter: "unlockable",
    slotFilter: "armor",
    expectedTexts: ["当前筛选无可收集项", "清除筛选"],
  },
  {
    file: "ux02-05-detail-locked",
    title: "SCR-03 详情底部抽屉（未解锁）：滑块、状态胶囊、关闭",
    save: baseSave,
    openCard: "gen_zhugeliang",
    expectedTexts: ["诸葛亮", "未解锁", "碎片进度 2/5", "姓名配方 诸 葛 亮", "还需 3 片碎片解锁", "关闭"],
  },
  {
    file: "ux02-06-detail-unlockable",
    title: "SCR-03 详情底部抽屉（可解锁）：多余碎片保留 + 主按钮解锁",
    save: {
      ...baseSave,
      fragments: { frag_zhangfei: 5, frag_zhugeliang: 2 },
    },
    openCard: "gen_zhangfei",
    expectedTexts: ["张飞", "可解锁", "碎片进度 5/3 · 多余 2 片保留", "解锁", "关闭"],
  },
  {
    file: "ux02-07-detail-owned",
    title: "SCR-03 详情底部抽屉（已拥有）：前往阵容 + 关闭",
    save: {
      ...baseSave,
      generals: ["gen_guanyu", "gen_zhangfei"],
    },
    openCard: "gen_zhangfei",
    expectedTexts: ["张飞", "已拥有 · 未上阵", "前往阵容", "关闭"],
  },
  {
    file: "ux02-08-unlock-success",
    title: "SCR-03 解锁成功：卡面切换已拥有 + 页内提示条（无弹窗/toast）",
    save: baseSave,
    unlockCard: "gen_zhangfei",
    expectedTexts: [
      "张飞 已解锁，可前往阵容调整 ›",
      "已拥有 · 未上阵",
      "收集 2/7",
      "武将 2/3",
    ],
  },
  {
    file: "ux02-09-unlock-failure",
    title: "SCR-03 解锁失败：页内失败提示、状态不变、无弹窗",
    save: baseSave,
    failSave: true,
    unlockCard: "gen_zhangfei",
    expectedTexts: ["保存失败：quota exceeded，未解锁", "解锁", "收集 1/7"],
  },
  {
    file: "ux02-10-empty-pool",
    title: "SCR-03 空池态：暂无可收集项 + 返回",
    save: baseSave,
    emptyPool: true,
    expectedTexts: ["暂无可收集项", "返回"],
  },
  {
    file: "ux02-11-config-error",
    title: "SCR-03 配置错误态：图鉴数据未就绪 + 返回",
    save: baseSave,
    configError: true,
    expectedTexts: ["图鉴数据未就绪", "返回"],
  },
  {
    file: "ux02-12-large-text-high-contrast",
    title: "SCR-03 大字 1.25× + 高对比：仍 3 列 3:4、不重叠",
    save: equipmentSave,
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expectedTexts: ["图鉴", "武将 2/3", "装备 1/4", "距解锁最近：诸葛亮 2/5（还差 3 片）"],
  },
  {
    file: "ux02-13-grid-scroll",
    title: "SCR-03 滚动：12 项（4 行）拖动滚动、滚动指示、截断消除",
    save: baseSave,
    scroll: true,
    scrollBy: 500,
    expectedTexts: ["将8", "默认顺序", "图鉴"],
  },
  {
    file: "ux02-14-large-detail-scroll",
    title: "SCR-03 大字详情抽屉限高滚动（短屏拖动）",
    save: baseSave,
    logicalHeight: 760,
    preferences: { largeText: true },
    openCard: "gen_zhugeliang",
    detailScrollBy: 80,
    expectedTexts: ["诸葛亮", "未解锁", "关闭"],
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const result = await renderScenario({ ...scenario.save, ...scenario });
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, result.svg, "utf8");
  const missing = scenario.expectedTexts.filter(
    (expected) => !result.texts.some((text) => text.includes(expected)),
  );
  if (missing.length > 0) {
    throw new Error(`${scenario.file} missing expected texts: ${missing.join(", ")}`);
  }
  const state = result.state;
  const layout = result.layout;
  const firstCell = layout.cells[0];
  summary.push({
    file: `${scenario.file}.svg`,
    title: scenario.title,
    logicalHeight: scenario.logicalHeight ?? 1334,
    preferences: scenario.preferences ?? {},
    tab: state.tab,
    statusFilter: state.view.statusFilter,
    slotFilter: state.view.slotFilter,
    sortMode: state.view.sortMode,
    hintText: state.hintText,
    modal: state.modal,
    modalStateId: state.modalStateId,
    feedback: state.feedback,
    highlight: state.highlight,
    scrollOffset: state.scrollOffset,
    maxScroll: state.maxScroll,
    detailScrollOffset: state.detailScrollOffset,
    configError: state.configError,
    geometry: {
      gridColumns: 3,
      cellWidth: firstCell ? firstCell.rect.width : null,
      cellHeight: firstCell ? firstCell.rect.height : null,
      visibleRows: layout.visibleRowCount,
      totalCells: layout.totalCellCount,
      visibleCells: layout.cells.length,
      hintHeight: layout.hintRect.height,
      tabHeight: layout.tabs[0] ? layout.tabs[0].rect.height : null,
    },
    expectedTextsChecked: scenario.expectedTexts,
  });
}
await writeFile(
  path.join(OUT_DIR, "ux02-render-summary.json"),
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
