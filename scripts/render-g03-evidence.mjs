import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { getDexDetail } from "../src/core/dex/index.ts";
import { createMetaCatalog, createMetaService } from "../src/core/meta/index.ts";
import {
  LOADOUT_SAVE_LABEL,
  computeDexDetailLayout,
  computeDexLayout,
  computeLoadoutLayout,
  createDexPage,
  createLoadoutPage,
  createResultPage,
  hitTestLoadout,
} from "../src/view/pages/index.ts";
import { computeViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "g03");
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
const defaultTheme = createTheme();
const largeContrastTheme = createTheme({
  largeText: true,
  highContrast: true,
  reducedMotion: true,
});

function createStore(overrides = {}) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.1.3" });
  const loaded = store.load();
  if (!loaded.ok) throw new Error(loaded.message);
  const updated = store.update((draft) => {
    draft.unlocked.generals = [...(overrides.generals ?? ["gen_guanyu"])];
    draft.unlocked.weapons = [...(overrides.weapons ?? [])];
    draft.unlocked.armors = [...(overrides.armors ?? [])];
    draft.fragments = { ...(overrides.fragments ?? {}) };
    draft.progression.tokens = overrides.tokens ?? 0;
    draft.progression.unit_stars = { ...(overrides.unit_stars ?? {}) };
    draft.progression.general_stars = { ...(overrides.general_stars ?? {}) };
  });
  if (!updated.ok) throw new Error(updated.message);
  return { fake, store };
}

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

function tapRect(page, rect) {
  const point = center(rect);
  tap(page, point.x, point.y);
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

function loadoutLayout(page, theme) {
  const state = page.getState();
  return computeLoadoutLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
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
    unitPoolOptionCount: tables.units.length,
    poolScrollOffset: state.poolScrollOffset,
  });
}

function dragPage(page, startX, startY, endY) {
  page.onInput({
    type: "start",
    x: startX,
    y: startY,
    screenX: startX * VIEWPORT.scale,
    screenY: startY * VIEWPORT.scale,
    pointerId: 3,
    timestamp: 0,
    durationMs: 0,
  });
  page.onInput({
    type: "move",
    x: startX,
    y: endY,
    screenX: startX * VIEWPORT.scale,
    screenY: endY * VIEWPORT.scale,
    pointerId: 3,
    timestamp: 80,
    durationMs: 80,
  });
  page.onInput({
    type: "end",
    x: startX,
    y: endY,
    screenX: startX * VIEWPORT.scale,
    screenY: endY * VIEWPORT.scale,
    pointerId: 3,
    timestamp: 160,
    durationMs: 160,
  });
}

function detailLayout(page, store, theme) {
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
  if (!detail) throw new Error("detail missing");
  return computeDexDetailLayout(theme, detail, {
    logicalHeight: state.safeArea.logicalHeight,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: state.detailScrollOffset,
    starUpgrade: state.starUpgrade,
  });
}

function ensureVisible(page, store, select, theme, align = "nearest") {
  let layout = detailLayout(page, store, theme);
  let target = select(layout);
  if (!target) throw new Error("detail control missing");
  const viewport = layout.viewportRect;
  const edgePadding = 12;
  let shift = 0;
  if (align === "top") {
    shift = target.y - (viewport.y + edgePadding);
  } else if (target.y < viewport.y + edgePadding) {
    shift = target.y - (viewport.y + edgePadding);
  } else if (target.y + target.height > viewport.y + viewport.height - edgePadding) {
    shift =
      target.y + target.height - (viewport.y + viewport.height - edgePadding);
  }
  if (shift !== 0) {
    const nextOffset = Math.min(
      layout.maxScroll,
      Math.max(0, layout.scrollOffset + shift),
    );
    const pointerDelta = -(nextOffset - layout.scrollOffset);
    const x = viewport.x + viewport.width / 2;
    const y = viewport.y + viewport.height / 2;
    page.onInput({
      type: "start",
      x,
      y,
      screenX: x * VIEWPORT.scale,
      screenY: y * VIEWPORT.scale,
      pointerId: 7,
      timestamp: 0,
      durationMs: 0,
    });
    page.onInput({
      type: "move",
      x,
      y: y + pointerDelta,
      screenX: x * VIEWPORT.scale,
      screenY: (y + pointerDelta) * VIEWPORT.scale,
      pointerId: 7,
      timestamp: 40,
      durationMs: 40,
    });
    page.onInput({
      type: "end",
      x,
      y: y + pointerDelta,
      screenX: x * VIEWPORT.scale,
      screenY: (y + pointerDelta) * VIEWPORT.scale,
      pointerId: 7,
      timestamp: 80,
      durationMs: 80,
    });
    layout = detailLayout(page, store, theme);
    target = select(layout);
    if (!target) throw new Error("detail control missing after scroll");
    const nextPoint = center(target);
    page.onInput({
      type: "start",
      x: nextPoint.x,
      y: nextPoint.y,
      screenX: nextPoint.x * VIEWPORT.scale,
      screenY: nextPoint.y * VIEWPORT.scale,
      pointerId: 8,
      timestamp: 100,
      durationMs: 0,
    });
  }
  return target;
}

function openDexDetail({
  tab,
  targetId,
  tokens,
  fragments = {},
  unitStars = {},
  generalStars = {},
  preferences,
}) {
  const theme = createTheme(preferences ?? {});
  const { store } = createStore({
    tokens,
    fragments,
    unit_stars: unitStars,
    general_stars: generalStars,
    generals: ["gen_guanyu"],
  });
  const page = createDexPage({
    tables,
    saveStore: store,
    theme,
    systemInfo: SYSTEM_INFO,
    initialTab: tab,
    ...(preferences ? { preferences } : {}),
  });
  page.onEnter();
  renderPage(page);
  const grid = dexLayout(page, theme);
  const card = grid.cells.find((cell) => cell.entry.id === targetId);
  if (!card) throw new Error(`card missing: ${targetId}`);
  tapRect(page, card.rect);
  renderPage(page);
  return { page, store, theme, card };
}

function resultViewFor(outcome) {
  const win = outcome === "player_win";
  return {
    outcome,
    reason: "wall_broken",
    round: 8,
    rewardsEligible: win,
    countsStats: true,
    writesFirstWin: win,
    aborted: false,
    abortReason: null,
  };
}

function createResultScenario(outcome) {
  const { store, fake } = createStore({ tokens: 0 });
  const meta = createMetaService({
    store,
    platform: fake,
    catalog: createMetaCatalog(tables),
  });
  const page = createResultPage({
    tables,
    result: resultViewFor(outcome),
    matchId: `g03_${outcome}`,
    matchSeed: 7,
    walls: {
      player: { hp: winWall(outcome), maxHp: 5000 },
      enemy: { hp: winWallEnemy(outcome), maxHp: 5000 },
    },
    meta,
    theme: defaultTheme,
    systemInfo: SYSTEM_INFO,
  });
  return { page, store };
}

function winWall(outcome) {
  return outcome === "player_win" ? 4200 : 0;
}

function winWallEnemy(outcome) {
  return outcome === "player_win" ? 0 : 2100;
}

const scenarios = [];
const svgFiles = [];

async function recordScenario(
  id,
  title,
  expectedTexts,
  build,
  forbiddenTexts = [],
) {
  const result = await build();
  const svg = result.svg ?? renderPage(result.page);
  const texts = svg.texts();
  const missing = expectedTexts.filter(
    (expected) => !texts.some((text) => text.includes(expected)),
  );
  if (missing.length > 0) {
    throw new Error(`${id} missing expected texts: ${missing.join(", ")}`);
  }
  const forbiddenPresent = forbiddenTexts.filter((forbidden) =>
    texts.some((text) => text.includes(forbidden)),
  );
  if (forbiddenPresent.length > 0) {
    throw new Error(`${id} contains forbidden texts: ${forbiddenPresent.join(", ")}`);
  }
  await writeFile(path.join(OUT_DIR, `${id}.svg`), svg.toSvg(), "utf8");
  svgFiles.push(id);
  const state = result.page.getState();
  scenarios.push({
    id,
    title,
    expectedTexts,
    forbiddenTexts,
    pageId: state.pageId ?? null,
    stateId: state.stateId ?? null,
    modal: state.modal ?? null,
    starUpgrade: state.starUpgrade ?? null,
    tokenAwardVisible: state.tokenAwardVisible ?? state.view?.tokenAwardVisible ?? null,
    geometry: result.geometry ?? null,
  });
}

await mkdir(OUT_DIR, { recursive: true });

await recordScenario(
  "g03-dex-unit-default",
  "G-03 士兵详情默认态：当前/下一星加成、升星消耗、兵符余额与操作",
  [
    "星级：4★ / 5★",
    "当前加成：生命 +16% · 攻击 +16%",
    "下一星加成：生命 +20% · 攻击 +20%",
    "升星消耗：60 兵符 · 当前余额 80",
    "升星 · 消耗 60 兵符",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "units",
      targetId: "unit_daodun",
      tokens: 80,
      unitStars: { unit_daodun: 4 },
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    const tagChips =
      layout.structured?.tagSection?.chips.map((chip) => chip.label) ?? [];
    if (tagChips.join("|") !== "前排|近战") {
      throw new Error(`unexpected unit tags: ${tagChips.join("|")}`);
    }
    return {
      page: opened.page,
      geometry: {
        starBanner: layout.structured?.starBanner?.text ?? null,
        tagChips,
        upgradeBlockRect: layout.upgradeBlockRect,
        upgradeButtonRect: layout.upgradeButtonRect,
        upgradeMessageLines: layout.upgradeMessageLines,
        detailScrollOffset: opened.page.getState().detailScrollOffset,
        cardStar: opened.page.getState().view.entries.find(
          (entry) => entry.id === "unit_daodun",
        )?.star,
      },
    };
  },
  ["点击升星后需二次确认", "HP +", "ATK +"],
);

await recordScenario(
  "g03-dex-unit-confirm",
  "G-03 士兵详情确认态：同区域内联二次确认与取消",
  [
    "确认升星 · 消耗 60 兵符",
    "取消",
    "星级：4★ / 5★",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "units",
      targetId: "unit_daodun",
      tokens: 80,
      unitStars: { unit_daodun: 4 },
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const button = ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeButtonRect,
      opened.theme,
    );
    tapRect(opened.page, button);
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    return {
      page: opened.page,
      geometry: {
        confirmRect: layout.upgradeConfirmRect,
        cancelRect: layout.upgradeCancelRect,
        confirmHeight: layout.upgradeConfirmRect?.height ?? null,
        cancelHeight: layout.upgradeCancelRect?.height ?? null,
        upgradeMessageLines: layout.upgradeMessageLines,
        save: opened.page.getState().starUpgrade,
      },
    };
  },
  ["点击升星后需二次确认", "二次确认后扣除兵符", "HP +", "ATK +"],
);

await recordScenario(
  "g03-dex-general-insufficient",
  "G-03 武将详情关羽碎片不足：内联差距提示，不进入确认、不改存档",
  [
    "当前加成：生命 +8% · 攻击 +8%",
    "下一星加成：生命 +12% · 攻击 +12%",
    "升星消耗：20 关羽碎片 · 当前余额 6",
    "关羽碎片不足，还差 14",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "general",
      targetId: "gen_guanyu",
      tokens: 0,
      fragments: { frag_guanyu: 6 },
      generalStars: { gen_guanyu: 2 },
    });
    const button = ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeButtonRect,
      opened.theme,
    );
    tapRect(opened.page, button);
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    return {
      page: opened.page,
      geometry: {
        starUpgrade: opened.page.getState().starUpgrade,
        upgradeButtonRect: layout.upgradeButtonRect,
        upgradeMessageLines: layout.upgradeMessageLines,
        tokens: opened.store.getState().save.progression.tokens,
        fragments: opened.store.getState().save.fragments.frag_guanyu,
        star: opened.store.getState().save.progression.general_stars.gen_guanyu,
      },
    };
  },
  ["点击升星后需二次确认", "升星 · 消耗 20 兵符", "HP +", "ATK +"],
);

await recordScenario(
  "g03-dex-unit-success",
  "G-03 士兵升星成功：扣兵符、升星、卡片/详情同步刷新",
  [
    "升星成功：刀盾兵 5★",
    "星级：5★ / 5★",
    "下一星加成：已满星",
    "当前余额：20 兵符 · 已满星",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "units",
      targetId: "unit_daodun",
      tokens: 80,
      unitStars: { unit_daodun: 4 },
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const button = ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeButtonRect,
      opened.theme,
    );
    tapRect(opened.page, button);
    const confirm = ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeConfirmRect,
      opened.theme,
    );
    tapRect(opened.page, confirm);
    return {
      page: opened.page,
      geometry: {
        tokensAfter: opened.store.getState().save.progression.tokens,
        starAfter: opened.store.getState().save.progression.unit_stars.unit_daodun,
        cardStar: opened.page.getState().view.entries.find(
          (entry) => entry.id === "unit_daodun",
        )?.star,
        notice: opened.page.getState().lastNotice,
      },
    };
  },
);

await recordScenario(
  "g03-dex-unit-max",
  "G-03 士兵已满星：只显示满星态，不提供升星按钮",
  [
    "星级：5★ / 5★",
    "当前加成：生命 +20% · 攻击 +20%",
    "下一星加成：已满星",
    "当前余额：20 兵符 · 已满星",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "units",
      targetId: "unit_daodun",
      tokens: 20,
      unitStars: { unit_daodun: 5 },
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    return {
      page: opened.page,
      geometry: {
        upgradeButtonRect: layout.upgradeButtonRect,
        upgradeBlockRect: layout.upgradeBlockRect,
        upgradeMessageLines: layout.upgradeMessageLines,
      },
    };
  },
  ["点击升星后需二次确认", "HP +", "ATK +"],
);

await recordScenario(
  "g03-dex-general-large-contrast",
  "G-03 大字高对比确认态：武将使用关羽碎片，升级块清晰分组、按钮 88px 热区",
  [
    "确认升星 · 消耗 20 关羽碎片",
    "取消",
    "当前加成：生命 +8% · 攻击 +8%",
    "下一星加成：生命 +12% · 攻击 +12%",
  ],
  async () => {
    const preferences = {
      largeText: true,
      highContrast: true,
      reducedMotion: true,
    };
    const opened = openDexDetail({
      tab: "general",
      targetId: "gen_guanyu",
      tokens: 0,
      fragments: { frag_guanyu: 50 },
      generalStars: { gen_guanyu: 2 },
      preferences,
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      largeContrastTheme,
      "top",
    );
    const button = ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeButtonRect,
      largeContrastTheme,
    );
    tapRect(opened.page, button);
    const layout = detailLayout(opened.page, opened.store, largeContrastTheme);
    return {
      page: opened.page,
      geometry: {
        upgradeBlockRect: layout.upgradeBlockRect,
        confirmRect: layout.upgradeConfirmRect,
        cancelRect: layout.upgradeCancelRect,
        confirmHeight: layout.upgradeConfirmRect?.height ?? null,
        cancelHeight: layout.upgradeCancelRect?.height ?? null,
        upgradeMessageLines: layout.upgradeMessageLines,
        viewportRect: layout.viewportRect,
        scrollOffset: layout.scrollOffset,
      },
    };
  },
  ["点击升星后需二次确认", "二次确认后扣除兵符", "HP +", "ATK +"],
);

function createLineupScenario() {
  const { store } = createStore({
    generals: tables.generals.map((general) => general.id),
    general_stars: { gen_guanyu: 3 },
    tokens: 0,
  });
  const page = createLoadoutPage({
    tables,
    saveStore: store,
    theme: defaultTheme,
    systemInfo: SYSTEM_INFO,
  });
  page.onEnter();
  renderPage(page);
  return { page, store };
}

await recordScenario(
  "g03-followup-lineup-list",
  "第三轮微调：阵容列表武将属性补充生命值，并保持与星级/阵营及阵法块间距",
  ["阵容", "关羽", "3★", "蜀", "青龙偃月阵", "生命 ", "260", "攻 ", "30", "防 ", "45", "兵 ", "4"],
  async () => {
    const { page } = createLineupScenario();
    const layout = loadoutLayout(page, defaultTheme);
    const guanyu = layout.rows.find((row) => row.row.id === "gen_guanyu");
    if (!guanyu) throw new Error("Guanyu row missing");
    const starFactionGap =
      guanyu.factionRect.x - (guanyu.starRect.x + guanyu.starRect.width);
    if (starFactionGap < 16) {
      throw new Error(`star/faction gap too small: ${starFactionGap}`);
    }
    const belowListHit = hitTestLoadout(
      layout,
      layout.listRect.x + layout.listRect.width / 2,
      layout.listRect.y + layout.listRect.height + 4,
    );
    if (belowListHit?.kind === "row" || belowListHit?.kind === "formation") {
      throw new Error("clipped row captured a tap below the list viewport");
    }
    return {
      page,
      geometry: {
        starFactionGap,
        listRect: layout.listRect,
        visibleRows: layout.rows.length,
        lastRowBottom:
          layout.rows.at(-1).rect.y + layout.rows.at(-1).rect.height,
        belowListHit,
      },
    };
  },
);

await recordScenario(
  "g03-followup-lineup-scroll",
  "跟进修复：阵容滑动到底部时末行补齐视口，无空白闪带与越界命中",
  ["阵容", "蜀"],
  async () => {
    const { page } = createLineupScenario();
    const before = loadoutLayout(page, defaultTheme);
    dragPage(
      page,
      before.listRect.x + before.listRect.width / 2,
      before.listRect.y + before.listRect.height * 0.7,
      before.listRect.y + before.listRect.height * 0.7 - 210,
    );
    const layout = loadoutLayout(page, defaultTheme);
    const first = layout.rows[0];
    const last = layout.rows.at(-1);
    if (!first || !last) throw new Error("scrolled rows missing");
    const bottom = layout.listRect.y + layout.listRect.height;
    if (first.rect.y > layout.listRect.y + 0.001) {
      throw new Error("top edge uncovered after scroll");
    }
    if (last.rect.y + last.rect.height < bottom - 0.001) {
      throw new Error("bottom edge uncovered after scroll");
    }
    return {
      page,
      geometry: {
        scrollOffset: layout.scrollOffset,
        maxScroll: layout.maxScroll,
        listRect: layout.listRect,
        visibleRows: layout.rows.length,
        firstRowTop: first.rect.y,
        lastRowBottom: last.rect.y + last.rect.height,
      },
    };
  },
);

await recordScenario(
  "g03-followup2-lineup-pool-sheet",
  "第二轮修复：兵种面板覆盖阵容保存按钮，仅保留面板内取消/保存兵种池",
  [
    "选择兵种",
    "取消",
    "保存兵种池",
    "6/6",
  ],
  async () => {
    const { page } = createLineupScenario();
    const mainLayout = loadoutLayout(page, defaultTheme);
    tapRect(page, mainLayout.poolSelectRect);
    renderPage(page);
    const layout = loadoutLayout(page, defaultTheme);
    if (!layout.poolPanelRect || !layout.poolPanelListRect) {
      throw new Error("unit pool panel missing while editing");
    }
    if (
      layout.poolPanelRect.y + layout.poolPanelRect.height <
      layout.saveButtonRect.y + layout.saveButtonRect.height
    ) {
      throw new Error("unit pool panel does not cover the lineup save button");
    }
    const texts = renderPage(page).texts();
    const exactSaveCount = texts.filter((text) => text === LOADOUT_SAVE_LABEL).length;
    if (exactSaveCount !== 0) {
      throw new Error(`underlying lineup save button still rendered: ${exactSaveCount}`);
    }
    return {
      page,
      geometry: {
        panelRect: layout.poolPanelRect,
        saveButtonRect: layout.saveButtonRect,
        navTop: layout.navRect.y,
        exactSaveCount,
        poolEditing: page.getState().unitPoolEditing,
      },
    };
  },
  ["草稿", "恢复全部"],
);

await recordScenario(
  "g03-followup-lineup-detail",
  "第二轮修复：阵容武将详情参考图鉴，属性卡片、姓名配方、阵法卡片分层展示",
  [
    "详情与装备 · 3★/5★",
    "生命",
    "260",
    "攻击",
    "30",
    "防御",
    "45",
    "兵力",
    "4",
    "姓名配方 · 阵营：蜀",
    "关",
    "羽",
    "领阵阵法",
    "青龙偃月阵",
    "前排生命上限 +30%；后排攻击 +30%",
    "成阵光环：全体生命上限 +10%",
  ],
  async () => {
    const { page } = createLineupScenario();
    const layout = loadoutLayout(page, defaultTheme);
    const guanyu = layout.rows.find((row) => row.row.id === "gen_guanyu");
    if (!guanyu) throw new Error("Guanyu row missing");
    const point = center(guanyu.leadingRect);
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
    renderPage(page);
    return {
      page,
      geometry: {
        modal: page.getState().modal,
        panelStateId: page.getState().modalStateId,
      },
    };
  },
);

await recordScenario(
  "g03-followup-dex-unit-detail",
  "跟进修复：图鉴顺序为武将/士兵/装备，士兵详情卡片化且标签仅保留前后排与近战远程",
  [
    "武将 1/15",
    "士兵 9",
    "装备 0/30",
    "星级：4★ / 5★",
    "生命",
    "攻击",
    "防御",
    "射程",
    "攻速",
    "移速",
    "粮耗",
    "攻墙系数",
    "定位与标签",
    "前排",
    "近战",
    "兵种特性",
    "盾防",
    "受到远程单位伤害 -20%",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "units",
      targetId: "unit_daodun",
      tokens: 80,
      unitStars: { unit_daodun: 4 },
    });
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    const structured = layout.structured;
    const chips = structured?.tagSection?.chips.map((chip) => chip.label) ?? [];
    if (chips.join("|") !== "前排|近战") {
      throw new Error(`unit chip labels mismatch: ${chips.join("|")}`);
    }
    const tabs = dexLayout(opened.page, opened.theme).tabs.map((tab) => tab.label);
    if (tabs.join("|") !== "武将|士兵|装备") {
      throw new Error(`dex tab order mismatch: ${tabs.join("|")}`);
    }
    return {
      page: opened.page,
      geometry: {
        tabs,
        starBanner: structured?.starBanner?.text ?? null,
        tagSectionTitle: structured?.tagSection?.title ?? null,
        chips,
        metricCount: structured?.metrics.length ?? 0,
      },
    };
  },
  ["HP +", "ATK +", "点击升星后需二次确认"],
);

await recordScenario(
  "g03-followup3-dex-units-grid",
  "第四轮微调：图鉴士兵首页不显示属性值，只在详情页展示；列表保留定位标签",
  [
    "兵种 9",
    "士兵 9",
    "刀盾兵",
    "4★",
    "前排 · 近战",
    "查看详情",
  ],
  async () => {
    const { store } = createStore({
      generals: ["gen_guanyu"],
      unit_stars: { unit_daodun: 4, unit_changqiang: 2 },
    });
    const page = createDexPage({
      tables,
      saveStore: store,
      theme: defaultTheme,
      systemInfo: SYSTEM_INFO,
      initialTab: "units",
    });
    page.onEnter();
    const layout = dexLayout(page, defaultTheme);
    const daodun = layout.cells.find((cell) => cell.entry.id === "unit_daodun");
    if (!daodun) throw new Error("刀盾兵 unit card missing");
    if (daodun.progressText !== null) {
      throw new Error(`unit grid still renders attributes: ${daodun.progressText}`);
    }
    if (daodun.subInfoText !== "前排 · 近战") {
      throw new Error(`unit grid tags mismatch: ${daodun.subInfoText}`);
    }
    return {
      page,
      geometry: {
        cellCount: layout.cells.length,
        progressText: daodun.progressText,
        subInfoText: daodun.subInfoText,
      },
    };
  },
  ["生命120", "血120", "攻8", "防40", "生命 120"],
);

await recordScenario(
  "g03-followup-dex-general-detail",
  "第二轮修复：武将详情展示关羽碎片消耗与余额，不再使用兵符",
  [
    "星级：3★ / 5★",
    "生命",
    "260",
    "攻击",
    "防御",
    "兵力",
    "姓名配方 · 阵营：蜀",
    "领阵阵法",
    "青龙偃月阵",
    "前排生命上限 +30%；后排攻击 +30%",
    "成阵光环：全体生命上限 +10%",
    "武器",
    "青龙偃月刀",
    "玄铁甲",
    "已拥有 · 已在阵容",
    "升星消耗：35 关羽碎片 · 当前余额 80",
    "升星 · 消耗 35 关羽碎片",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "general",
      targetId: "gen_guanyu",
      tokens: 0,
      fragments: { frag_guanyu: 80 },
      generalStars: { gen_guanyu: 3 },
    });
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    const structured = layout.structured;
    return {
      page: opened.page,
      geometry: {
        starBanner: structured?.starBanner?.text ?? null,
        tagSectionTitle: structured?.tagSection?.title ?? null,
        calloutIds: structured?.callouts.map((callout) => callout.id) ?? [],
      },
    };
  },
  ["HP +", "ATK +", "点击升星后需二次确认", "兵符"],
);

await recordScenario(
  "g03-followup2-dex-general-fragments",
  "第二轮修复：武将默认升星态使用关羽碎片，显示消耗、余额与操作",
  [
    "星级：3★ / 5★",
    "当前加成：生命 +12% · 攻击 +12%",
    "下一星加成：生命 +16% · 攻击 +16%",
    "升星消耗：35 关羽碎片 · 当前余额 80",
    "升星 · 消耗 35 关羽碎片",
  ],
  async () => {
    const opened = openDexDetail({
      tab: "general",
      targetId: "gen_guanyu",
      tokens: 0,
      fragments: { frag_guanyu: 80 },
      generalStars: { gen_guanyu: 3 },
    });
    ensureVisible(
      opened.page,
      opened.store,
      (layout) => layout.upgradeBlockRect,
      opened.theme,
      "top",
    );
    const layout = detailLayout(opened.page, opened.store, opened.theme);
    return {
      page: opened.page,
      geometry: {
        upgradeBlockRect: layout.upgradeBlockRect,
        upgradeButtonRect: layout.upgradeButtonRect,
        currency: layout.upgrade?.currency ?? null,
        currencyLabel: layout.upgrade?.currencyLabel ?? null,
        balance: layout.upgrade?.balance ?? null,
      },
    };
  },
  ["兵符", "点击升星后需二次确认", "HP +", "ATK +"],
);

await recordScenario(
  "g03-result-win-tokens",
  "G-03 结算页普通胜利：显示兵符 +5（含一次性首胜 +2）与当前余额",
  ["胜利", "兵符 +5", "当前余额 5"],
  async () => {
    const { page, store } = createResultScenario("player_win");
    return {
      page,
      geometry: {
        tokensEarned: page.getState().tokensEarned,
        tokensAfter: page.getState().tokensAfter,
        saveTokens: store.getState().save.progression.tokens,
        tokenRowRect: page.getState().layout.tokenRowRect,
      },
    };
  },
);

await recordScenario(
  "g03-result-loss-tokens",
  "G-03 结算页普通失败：碎片无奖励但仍显示兵符 +1 与当前余额",
  ["战败", "本局无碎片奖励", "兵符 +1", "当前余额 1"],
  async () => {
    const { page, store } = createResultScenario("ai_win");
    return {
      page,
      geometry: {
        tokensEarned: page.getState().tokensEarned,
        tokensAfter: page.getState().tokensAfter,
        saveTokens: store.getState().save.progression.tokens,
        tokenRowRect: page.getState().layout.tokenRowRect,
      },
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
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "g03-edge-"));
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
  path.join(OUT_DIR, "g03-render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      task: "G-03 / JYKJ-153 follow-up polish",
      configVersion: "2.1.3",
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
