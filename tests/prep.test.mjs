import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PREP_ACTION_HEIGHT,
  PREP_BARRACKS_CAPACITY,
  PREP_BARRACKS_PAGE_COUNT,
  PREP_BARRACKS_PAGE_SIZE,
  PREP_CARD_GAP,
  PREP_CARD_HEIGHT,
  PREP_CARD_HEIGHT_LARGE_TEXT,
  PREP_CARD_WIDTH,
  PREP_DEFAULT_PREP_SECONDS,
  PREP_FARM_ROW_HEIGHT,
  PREP_FIELD_WIDTH,
  PREP_HINT_LEFT,
  PREP_HINT_RIGHT,
  PREP_LOCK_LABEL,
  PREP_OPS_HEIGHT,
  PREP_CARD_HIT_WIDTH,
  PREP_RECRUIT_LABEL,
  PREP_RULES_BUTTON_WIDTH,
  PREP_RULES_LABEL,
  PREP_RULES_TITLE,
  PREP_TOP_BAR_HEIGHT,
  buildPrepRulesModel,
  clampPrepMapPan,
  computeFarmSlotRects,
  computeFarmYieldCount,
  computePrepDrawerOffsets,
  computePrepLayout,
  computePrepLayoutForScene,
  computePrepRulesLayout,
  createDefaultPrepScene,
  createPrepPage,
  drawPrep,
  hitTestPrep,
  hitTestPrepRules,
  openPrepPage,
  resolvePrepCardVisual,
  resolvePrepCountdown,
  tokenCanvasCenter,
} from "../src/view/pages/index.ts";
import { visiblePrepBarracksSlotMap } from "../src/view/pages/prep.ts";
import { createTheme, token } from "../src/view/ui/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SYS = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};
const SAFE_TOP = 44;
const SAFE_BOTTOM = 34;

async function readTables() {
  const tables = {};
  for (const name of [
    "characters",
    "generals",
    "barracks",
    "mode_params",
  ]) {
    tables[name] = JSON.parse(
      await readFile(
        path.join(ROOT, "config/generated/tables", `${name}.json`),
        "utf8",
      ),
    );
  }
  return tables;
}

function createRecordingContext() {
  const ops = [];
  let pathPoints = 0;
  let closePathCount = 0;
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform() {},
    save() {},
    restore() {
      this.globalAlpha = 1;
    },
    fillRect(x, y, width, height) {
      ops.push({
        op: "fillRect",
        x,
        y,
        width,
        height,
        fillStyle: this.fillStyle,
        globalAlpha: this.globalAlpha,
      });
    },
    strokeRect(x, y, width, height) {
      ops.push({ op: "strokeRect", x, y, width, height });
    },
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {
      pathPoints += 1;
    },
    lineTo() {
      pathPoints += 1;
    },
    closePath() {
      closePathCount += 1;
    },
    fillText(text, x, y) {
      ops.push({
        op: "fillText",
        text: String(text),
        x,
        y,
        fillStyle: this.fillStyle,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
  };
  return {
    context,
    ops,
    get closePathCount() {
      return closePathCount;
    },
    get pathPoints() {
      return pathPoints;
    },
    texts() {
      return ops.filter((entry) => entry.op === "fillText");
    },
    textStrings() {
      return this.texts().map((entry) => entry.text);
    },
  };
}

function renderPage(page, systemInfo = DEFAULT_SYS) {
  const recorder = createRecordingContext();
  const viewport = computeViewport(systemInfo);
  page.render({
    context: recorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  return recorder;
}

function makePage(overrides = {}, options = {}) {
  const scene = createDefaultPrepScene(overrides);
  const page = createPrepPage({
    scene,
    systemInfo: DEFAULT_SYS,
    ...options,
  });
  renderPage(page);
  return page;
}

function touch(type, x, y, timestamp = 0, durationMs = 0) {
  return {
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp,
    durationMs,
  };
}

function tapCenter(rect, timestamp = 0) {
  return touch("tap", rect.x + rect.width / 2, rect.y + rect.height / 2, timestamp);
}

function mountManual() {
  let clock = 0;
  let nextId = 1;
  const pending = new Map();
  const scheduler = {
    request(callback) {
      const id = nextId;
      nextId += 1;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    runOnce() {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) {
        callback();
      }
    },
  };
  return {
    scheduler,
    now: () => clock,
    advance(ms) {
      clock += ms;
    },
  };
}

test("B-10 layout matches SCR-05 vertical budget and safe area", () => {
  const theme = createTheme();
  const layout = computePrepLayoutForScene(theme, createDefaultPrepScene(), {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
  });
  assert.equal(layout.topBarRect.height, 88);
  assert.equal(layout.topBarRect.y, 44);
  assert.equal(layout.fieldRect.x, 12);
  assert.equal(layout.fieldRect.width, 726);
  assert.equal(layout.fieldRect.height, 860);
  assert.equal(layout.farmRect.height, 100);
  assert.equal(layout.opsRect.height, 308);
  assert.equal(layout.opsRect.y + layout.opsRect.height, 1334 - 34);
  assert.ok(Math.abs(layout.stageScale - 760 / 960) < 0.0001);
  assert.ok(Math.abs(layout.stageRect.width - 570) < 0.01);
  assert.ok(Math.abs(layout.stageRect.height - 760) < 0.01);
  assert.ok(Math.abs(layout.stageRect.x - 90) < 0.01);
  assert.equal(layout.farmYieldText, "粮 +1/回合");
  assert.equal(layout.barracksOccupied, 6);
  assert.equal(layout.cardRects.length, PREP_BARRACKS_PAGE_SIZE);
  for (const rect of layout.cardRects) {
    assert.equal(rect.width, PREP_CARD_WIDTH);
    assert.equal(rect.height, PREP_CARD_HEIGHT);
    assert.equal(rect.y + rect.height, layout.barracksRect.y + PREP_CARD_HEIGHT);
  }
  const lastCard = layout.cardRects[layout.cardRects.length - 1];
  assert.equal(lastCard.x + lastCard.width, 750 - layout.cardRects[0].x);
  // Every top-level box stays inside the screen.
  for (const rect of [
    layout.topBarRect,
    layout.fieldRect,
    layout.opsRect,
    layout.actionsRect,
    layout.rulesButton,
    layout.recruitButton,
    layout.lockButton,
  ]) {
    assert.ok(rect.x >= 0 && rect.x + rect.width <= LOGICAL_WIDTH, "x fits");
    assert.ok(rect.y >= 0 && rect.y + rect.height <= LOGICAL_HEIGHT, "y fits");
  }
});

test("large text and high contrast layouts keep card height 120-132 and stay in bounds", () => {
  const theme = createTheme({ largeText: true, highContrast: true });
  const layout = computePrepLayoutForScene(theme, createDefaultPrepScene(), {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
  });
  assert.ok(layout.cardHeight >= 120 && layout.cardHeight <= 132);
  assert.equal(layout.cardHeight, PREP_CARD_HEIGHT_LARGE_TEXT);
  assert.ok(layout.hintFontSize > 16);
  assert.equal(
    layout.actionsRect.y + layout.actionsRect.height <= layout.opsRect.y + 308,
    true,
  );
  const texts = renderPage(makePage({}, { preferences: { largeText: true, highContrast: true } }));
  assert.equal(texts.textStrings().includes(PREP_HINT_LEFT), false);
  assert.equal(texts.textStrings().includes(PREP_HINT_RIGHT), false);
});

test("top bar draws round/phase/timer and places tech/settings left of capsule avoid", () => {
  const page = makePage();
  const layout = page.getState().layout;
  assert.ok(layout.contentRight <= 750 - 16);
  assert.ok(layout.statusChipRect.x >= layout.rulesButton.x + 88);
  assert.ok(layout.statusChipRect.x + layout.statusChipRect.width <= layout.timerRect.x - 8 + 0.01);
  assert.ok(layout.timerRect.x + layout.timerRect.width <= layout.contentRight + 0.01);
  assert.equal(layout.techRect.x < layout.settingsRect.x, true);
  assert.equal(layout.settingsRect.x < layout.rulesButton.x, true);
  assert.equal(layout.rulesButton.x, layout.settingsRect.x + layout.settingsRect.width);
  assert.equal(layout.rulesButton.y, layout.settingsRect.y);
  assert.equal(layout.recruitButton.width, layout.lockButton.width);
  assert.equal(
    layout.lockButton.x - (layout.recruitButton.x + layout.recruitButton.width),
    8,
  );
  assert.equal(layout.recruitButton.x, layout.actionsRect.x);
  assert.equal(
    layout.lockButton.x + layout.lockButton.width,
    layout.actionsRect.x + layout.actionsRect.width,
  );
  // Rules glyph uses the same icon-button style as settings (48px visual).
  const iconRecorder = renderPage(page);
  const rulesText = iconRecorder
    .texts()
    .find((entry) => entry.text === PREP_RULES_LABEL);
  const settingsText = iconRecorder
    .texts()
    .find((entry) => entry.text === "置");
  assert.ok(rulesText);
  assert.ok(settingsText);
  assert.equal(rulesText.fillStyle, settingsText.fillStyle);
  assert.equal(rulesText.font, settingsText.font);
  assert.equal(layout.rulesButton.width, 88);
  assert.equal(layout.rulesButton.height, 88);
  assert.equal(layout.rulesButton.x < layout.statusChipRect.x, true);
  assert.equal(layout.backRect.width, 88);
  assert.equal(layout.techRect.width, 88);
  assert.equal(layout.settingsRect.width, 88);
  assert.ok(renderPage(page).textStrings().includes(PREP_RECRUIT_LABEL));
  assert.ok(renderPage(page).textStrings().includes("4金币"));
  const texts = renderPage(page).textStrings();
  assert.ok(texts.includes("第 3/12 回合 · 备战"));
  assert.ok(texts.includes("30s"));
  assert.ok(texts.includes("‹"));
  assert.ok(texts.includes("技"));
  assert.ok(texts.includes("置"));
});

test("countdown states: >5s normal, <=5s urgent, locked placeholder", () => {
  assert.deepEqual(resolvePrepCountdown(createDefaultPrepScene()), {
    text: "30s",
    urgent: false,
  });
  assert.deepEqual(
    resolvePrepCountdown(createDefaultPrepScene({ countdownSeconds: 6 })),
    { text: "06s", urgent: false },
  );
  assert.deepEqual(
    resolvePrepCountdown(createDefaultPrepScene({ countdownSeconds: 5 })),
    { text: "05s", urgent: true },
  );
  assert.deepEqual(
    resolvePrepCountdown(createDefaultPrepScene({ countdownSeconds: 0 })),
    { text: "00s", urgent: true },
  );
  assert.deepEqual(
    resolvePrepCountdown(
      createDefaultPrepScene({ countdownSeconds: 15, lockState: "locked" }),
    ),
    { text: "—", urgent: false },
  );

  const theme = createTheme();
  const urgentPage = makePage({ countdownSeconds: 5 });
  assert.equal(urgentPage.getState().countdownUrgent, true);
  const urgentRecorder = renderPage(urgentPage);
  const timerText = urgentRecorder
    .texts()
    .find((entry) => entry.text === "05s");
  assert.ok(timerText);
  assert.equal(timerText.fillStyle, token(theme, "sem/warning"));

  const normalPage = makePage({ countdownSeconds: 6 });
  assert.equal(normalPage.getState().countdownUrgent, false);
  const normalRecorder = renderPage(normalPage);
  const normalTimer = normalRecorder.texts().find((entry) => entry.text === "06s");
  assert.equal(normalTimer.fillStyle, token(theme, "text/primary"));
});

test("prep map camera defaults to panorama fit and clamps a provided previous-round camera", () => {
  const defaultPage = makePage();
  const defaultCamera = defaultPage.getState().mapCamera;
  assert.equal(defaultCamera.zoom, 1);
  assert.equal(defaultCamera.panX, 0);
  assert.equal(defaultCamera.panY, 0);

  const custom = makePage({}, { mapCamera: { zoom: 1.37, panX: 30, panY: -20 } });
  assert.deepEqual(custom.getState().mapCamera, { zoom: 1.37, panX: 30, panY: -20 });
  const clamped = makePage({}, { mapCamera: { zoom: 9, panX: 0, panY: 0 } });
  assert.equal(clamped.getState().mapCamera.zoom, 3);
  const preserved = makePage({}, { mapCamera: { zoom: 1, panX: 999, panY: -999 } });
  assert.deepEqual(preserved.getState().mapCamera, { zoom: 1, panX: 999, panY: -999 });
  const baseLayout = computePrepLayout(createTheme(), {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: LOGICAL_HEIGHT,
  });
  assert.deepEqual(clampPrepMapPan(baseLayout, 1, 999, -999), { panX: 0, panY: 0 });
  const zoomedPan = clampPrepMapPan(baseLayout, 2, 999, -999);
  assert.ok(zoomedPan.panX > 0 && zoomedPan.panY < 0);
});

test("prep drawers slide in from top and bottom edges instead of popping in", () => {
  const theme = createTheme();
  const page = makePage();
  const layout = page.getState().layout;
  const startOffsets = computePrepDrawerOffsets(layout, 0);
  assert.ok(startOffsets.topOffset < 0, "top bar starts above the screen");
  assert.ok(
    Math.abs(startOffsets.topOffset) >= layout.topBarRect.height,
    "top bar is fully hidden above before sliding in",
  );
  assert.ok(startOffsets.bottomOffset > 0, "bottom drawer starts below the screen");
  assert.ok(
    startOffsets.bottomOffset >= layout.height - layout.farmRect.y,
    "bottom drawer is fully hidden below before sliding in",
  );
  const midOffsets = computePrepDrawerOffsets(layout, 0.5);
  assert.ok(midOffsets.topOffset < 0 && midOffsets.topOffset > startOffsets.topOffset);
  assert.ok(midOffsets.bottomOffset > 0 && midOffsets.bottomOffset < startOffsets.bottomOffset);
  const endOffsets = computePrepDrawerOffsets(layout, 1);
  assert.equal(endOffsets.topOffset, 0);
  assert.equal(endOffsets.bottomOffset, 0);

  const scene = createDefaultPrepScene();
  const translations = [];
  const recorder = createRecordingContext();
  const translateContext = {
    ...recorder.context,
    translate(x, y) {
      translations.push({ x, y });
    },
  };
  drawPrep(translateContext, theme, layout, scene, 0, null, 0);
  assert.equal(translations.length, 2, "top and bottom drawers each translate");
  assert.equal(translations[0].x, 0);
  assert.ok(Math.abs(translations[0].y - startOffsets.topOffset) < 1e-9);
  assert.ok(Math.abs(translations[1].y - startOffsets.bottomOffset) < 1e-9);
  translations.length = 0;
  drawPrep(translateContext, theme, layout, scene, 0, null, 1);
  assert.equal(translations.length, 0, "no translation once drawers are open");

  // reduced_effects skips the drawer animation.
  const reducedTheme = createTheme({ reducedMotion: true });
  drawPrep(translateContext, reducedTheme, layout, scene, 0, null, 0);
  assert.equal(translations.length, 0);
});

test("battlefield renders 20x30 hex map without grid strokes, wall bands and wait count", () => {
  const page = makePage();
  const recorder = renderPage(page);
  const layout = page.getState().layout;
  assert.equal(recorder.closePathCount, zhexiaMap.cells.length);
  assert.equal(zhexiaMap.cells.length, 600);
  const texts = recorder.textStrings();
  assert.ok(texts.includes("敌墙"));
  assert.ok(texts.includes("5000"));
  assert.ok(texts.includes("己墙"));
  assert.ok(texts.includes("100%"));
  assert.ok(texts.includes("待入场 2"));
  const enemyBand = layout.enemyWallBandRect;
  const allyBand = layout.allyWallBandRect;
  assert.equal(enemyBand.y, layout.stageRect.y, "enemy wall band hugs stage top edge");
  assert.ok(
    enemyBand.y + enemyBand.height <=
      layout.stageRect.y + 64 * layout.stageScale + 1e-6,
    "enemy wall band stays within the top wall rows",
  );
  assert.equal(
    allyBand.y + allyBand.height,
    layout.stageRect.y + layout.stageRect.height,
    "ally wall band hugs stage bottom edge",
  );
  assert.ok(
    allyBand.y >=
      layout.stageRect.y + layout.stageRect.height - 64 * layout.stageScale - 1e-6,
    "ally wall band stays within the bottom wall rows",
  );
  assert.ok(
    allyBand.y + allyBand.height <= layout.farmRect.y,
    "ally wall band never covers the farm row",
  );
  assert.ok(enemyBand.x >= layout.fieldRect.x);
  assert.ok(enemyBand.x + enemyBand.width <= layout.fieldRect.x + layout.fieldRect.width);
  // Tokens use the C-01 hex conversion and stay in the stage.
  const enemyToken = tokenCanvasCenter(layout, 9, 8);
  assert.ok(enemyToken.x > layout.stageRect.x && enemyToken.x < layout.stageRect.x + layout.stageRect.width);
  assert.ok(enemyToken.y > layout.stageRect.y && enemyToken.y < layout.stageRect.y + layout.stageRect.height);
  // Wall ratio: partial HP outputs percentage and shrinks fill.
  const partial = makePage({
    enemyWall: { hp: 2500, maxHp: 5000 },
    allyWall: { hp: 1000, maxHp: 5000 },
  });
  const partialTexts = renderPage(partial).textStrings();
  assert.ok(partialTexts.includes("50%"));
  assert.ok(partialTexts.includes("20%"));
  // No gate indicators / terrain effects / barricades in first version UI.
  for (const forbidden of ["城门", "地形", "拒马"]) {
    assert.equal(
      texts.some((text) => text.includes(forbidden)),
      false,
      `unexpected ${forbidden}`,
    );
  }
});

test("F-10 wall bands hug stage top/bottom across font and safe-area combos", () => {
  const combos = [
    {
      theme: createTheme(),
      safeTop: 44,
      safeBottom: 34,
      logicalHeight: 1334,
    },
    {
      theme: createTheme({ largeText: true }),
      safeTop: 87,
      safeBottom: 32,
      logicalHeight: 1668,
    },
    {
      theme: createTheme({ largeText: true, highContrast: true }),
      safeTop: 100,
      safeBottom: 68,
      logicalHeight: 1668,
    },
  ];
  for (const combo of combos) {
    const layout = computePrepLayout(combo.theme, {
      safeTop: combo.safeTop,
      safeBottom: combo.safeBottom,
      logicalHeight: combo.logicalHeight,
    });
    const enemy = layout.enemyWallBandRect;
    const ally = layout.allyWallBandRect;
    assert.equal(enemy.y, layout.stageRect.y);
    assert.equal(ally.y + ally.height, layout.stageRect.y + layout.stageRect.height);
    assert.ok(enemy.y >= layout.fieldRect.y);
    assert.ok(ally.y + ally.height <= layout.farmRect.y);
    assert.ok(ally.y >= layout.stageRect.y);
    assert.ok(enemy.x >= layout.fieldRect.x);
    assert.ok(enemy.x + enemy.width <= layout.fieldRect.x + layout.fieldRect.width);
    assert.ok(ally.x >= layout.fieldRect.x);
    assert.ok(ally.x + ally.width <= layout.fieldRect.x + layout.fieldRect.width);
    assert.ok(enemy.height >= 40);
    assert.ok(ally.height >= 40);
  }
});

test("F-10 prep tokens show HP bars above the figure and general bars are enlarged", () => {
  const theme = createTheme();
  const page = makePage({
    tokens: [
      { col: 9, row: 8, glyph: "刀", side: "enemy", kind: "unit", hpRatio: 0.5 },
      { col: 10, row: 22, glyph: "枪", side: "ally", kind: "unit", hpRatio: 0.8 },
      { col: 11, row: 24, glyph: "关", side: "ally", kind: "general", hpRatio: 0.75 },
    ],
  });
  const layout = page.getState().layout;
  const rendered = renderPage(page);
  const scale = layout.stageScale;
  const generalBarHeight = 5 * scale * 1.5;
  const soldierBarHeight = 5 * scale;
  assert.ok(generalBarHeight > soldierBarHeight);
  for (const marker of [
    { col: 9, row: 8, ratio: 0.5, kind: "unit" },
    { col: 10, row: 22, ratio: 0.8, kind: "unit" },
    { col: 11, row: 24, ratio: 0.75, kind: "general" },
  ]) {
    const center = tokenCanvasCenter(layout, marker.col, marker.row);
    const isGeneral = marker.kind === "general";
    const barWidth = 28 * scale * (isGeneral ? 1.5 : 1);
    const barHeight = 5 * scale * (isGeneral ? 1.5 : 1);
    const topExtent = 9 * scale + (isGeneral ? 2 : 0);
    const expectedX = center.x - barWidth / 2;
    const expectedY = center.y - topExtent - 3 * scale - barHeight;
    const bar = rendered.ops.find(
      (op) =>
        op.op === "fillRect" &&
        op.fillStyle === token(theme, "sem/success") &&
        Math.abs(op.x - expectedX) < 1e-6 &&
        Math.abs(op.y - expectedY) < 1e-6 &&
        Math.abs(op.width - barWidth * marker.ratio) < 1e-6 &&
        Math.abs(op.height - barHeight) < 1e-6,
    );
    assert.ok(bar, `prep token at ${marker.col},${marker.row} renders HP bar above`);
    assert.ok(bar.y + bar.height < center.y, "HP bar is above the token center");
  }
});

test("farm row four states, yield pill changes and has no '屯田 n/4' label", () => {
  const scene = createDefaultPrepScene();
  assert.equal(computeFarmYieldCount(scene.farmSlots), 1);
  const recorder = renderPage(makePage());
  const texts = recorder.textStrings();
  assert.ok(texts.includes("产粮中"));
  assert.ok(texts.includes("开垦中"));
  assert.ok(texts.includes("招农"));
  assert.ok(texts.includes("+1/回合"));
  assert.equal(texts.some((text) => /屯田\s*\d+\/\d+/.test(text)), false);
  assert.equal(texts.some((text) => text.includes("屯田")), false);

  const shortPage = makePage({
    farmSlots: [
      { state: "producing", progress: 1 },
      { state: "producing", progress: 0.35 },
      { state: "tilling", progress: 0.1 },
      { state: "short_gold", shortfall: 3 },
    ],
  });
  assert.equal(shortPage.getState().farmYieldCount, 2);
  const shortTexts = renderPage(shortPage).textStrings();
  assert.ok(shortTexts.includes("+2/回合"));
  assert.ok(shortTexts.includes("缺3金"));
  assert.ok(shortTexts.includes("产粮中"));
  assert.ok(shortTexts.includes("开垦中"));

  const emptyPage = makePage({
    farmSlots: [{ state: "empty" }, { state: "empty" }, { state: "empty" }, { state: "empty" }],
  });
  assert.ok(renderPage(emptyPage).textStrings().includes("+0/回合"));

  // 5 and 7 farm slots fit with every plot >= 88 design px wide.
  const farmRect = { x: 12, y: 0, width: 726, height: 100 };
  for (const count of [4, 5, 6, 7]) {
    const rects = computeFarmSlotRects(farmRect, 143, count);
    assert.equal(rects.length, count);
    for (const rect of rects) {
      assert.ok(rect.width >= 88, `slot width ${rect.width} for ${count}`);
      assert.equal(rect.height, 88);
      assert.ok(rect.x >= farmRect.x && rect.x + rect.width <= farmRect.x + farmRect.width);
    }
  }
  const fivePage = makePage({
    farmSlots: [
      { state: "producing", progress: 1 },
      { state: "producing", progress: 1 },
      { state: "tilling", progress: 0.5 },
      { state: "empty" },
      { state: "empty" },
    ],
  });
  assert.equal(fivePage.getState().layout.farmSlotRects.length, 5);
  assert.ok(renderPage(fivePage).textStrings().includes("+2/回合"));
});

test("barracks 8 slots single row: no pager, 88px hit zones and no page flip", () => {
  const page = makePage();
  const state = page.getState();
  const layout = state.layout;
  assert.equal(state.barracksCapacity, 8);
  assert.equal(state.barracksCapacity, PREP_BARRACKS_CAPACITY);
  assert.equal(state.barracksOccupied, 6);
  assert.equal(state.pageIndex, 0);
  assert.equal(state.pageCount, 1);
  assert.equal(state.pageCount, PREP_BARRACKS_PAGE_COUNT);
  assert.equal("pager" in layout, false);
  assert.equal(layout.cardRects.length, 8);
  assert.equal(layout.cardRects.length, PREP_BARRACKS_PAGE_SIZE);
  assert.equal(layout.cardHitRects.length, 8);
  for (const rect of layout.cardRects) {
    assert.equal(rect.width, PREP_CARD_WIDTH);
    assert.equal(rect.height, PREP_CARD_HEIGHT);
    assert.ok(rect.x >= 0 && rect.x + rect.width <= LOGICAL_WIDTH);
  }
  for (let index = 0; index < layout.cardHitRects.length; index += 1) {
    const hit = layout.cardHitRects[index];
    assert.equal(hit.width, PREP_CARD_HIT_WIDTH);
    assert.ok(hit.width >= 88, "card hit zone meets 88px minimum");
    assert.ok(hit.x >= 0 && hit.x + hit.width <= LOGICAL_WIDTH);
    if (index > 0) {
      const prev = layout.cardHitRects[index - 1];
      assert.ok(hit.x >= prev.x + prev.width, "card hit zones do not overlap");
    }
  }

  // Page APIs clamp to the single page; horizontal swipe never flips pages.
  page.setPageIndex(1);
  assert.equal(page.getState().pageIndex, 0);
  const midY = layout.cardRects[0].y + 40;
  const beforeSwipe = page.getState().actionCount;
  page.onInput(touch("start", 600, midY, 1000));
  page.onInput(touch("end", 400, midY, 1010));
  assert.equal(page.getState().pageIndex, 0);
  assert.equal(page.getState().lastPageSource, null);
  assert.equal(page.getState().actionCount, beforeSwipe);
  // No swipe-tap suppression anymore: a tap still reaches the card.
  page.onInput(tapCenter(layout.cardRects[2], 1020));
  assert.equal(page.getState().actionCount, beforeSwipe + 1);
  assert.equal(page.getState().lastAction, "card");
});

test("single row 8 slots renders all 8 filled cards without overlap", () => {
  const glyphs = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const cards = glyphs.map((glyph, index) => ({
    kind: index === 7 ? "farmer" : "troop",
    state: "normal",
    glyph,
  }));
  const page = makePage({ barracks: cards });
  const state = page.getState();
  assert.equal(state.barracksOccupied, 8);
  assert.equal(state.pageIndex, 0);
  const texts = renderPage(page).textStrings();
  for (const glyph of glyphs) {
    assert.equal(texts.includes(glyph), true, glyph);
  }
  const rects = state.layout.cardRects;
  assert.equal(rects.length, 8);
  for (let index = 1; index < rects.length; index += 1) {
    assert.equal(
      rects[index].x,
      rects[index - 1].x + PREP_CARD_WIDTH + PREP_CARD_GAP,
    );
  }
  assert.ok(rects[7].x + rects[7].width <= LOGICAL_WIDTH);
});

test("card visual states: pending/ready/fused/new/swapping/food_short/empty", () => {
  const theme = createTheme();
  const empty = resolvePrepCardVisual(theme, null);
  assert.equal(empty.empty, true);
  assert.equal(empty.dashed, true);

  const pending = resolvePrepCardVisual(theme, {
    kind: "general",
    state: "pending",
    glyph: "关",
    dimGlyph: "羽",
    stateText: "缺羽 1/2",
  });
  assert.equal(pending.dimAlpha, 0.38);
  assert.equal(pending.typeBarColor, token(theme, "bar/general"));
  assert.equal(pending.badgeText, null);

  const ready = resolvePrepCardVisual(theme, {
    kind: "general",
    state: "ready",
    glyph: "关羽",
    stateText: "可出战",
  });
  assert.equal(ready.borderColor, token(theme, "action/primary"));
  assert.equal(ready.borderWidth, 2);
  assert.equal(ready.glyphColor, token(theme, "action/primary"));

  const fused = resolvePrepCardVisual(theme, {
    kind: "general",
    state: "fused",
    glyph: "关羽",
    stateText: "可出战",
  });
  assert.equal(fused.badgeText, "已合成");
  assert.equal(fused.badgePosition, "right");

  const fresh = resolvePrepCardVisual(theme, {
    kind: "troop",
    state: "new",
    glyph: "刀",
  });
  assert.equal(fresh.badgeText, "新");
  assert.equal(fresh.badgePosition, "left");

  const swapping = resolvePrepCardVisual(theme, {
    kind: "troop",
    state: "swapping",
    glyph: "刀",
    stateText: "换字中",
    swapProgress: 0.5,
  });
  assert.equal(swapping.dashed, true);
  assert.equal(swapping.lifted, true);
  assert.equal(swapping.showSpinner, true);

  const foodShort = resolvePrepCardVisual(theme, {
    kind: "troop",
    state: "food_short",
    glyph: "刀",
    stateText: "粮不足",
  });
  assert.equal(foodShort.dimAlpha, 0.5);
  assert.equal(foodShort.stateTextColor, token(theme, "sem/danger"));

  const selected = resolvePrepCardVisual(
    theme,
    { kind: "troop", state: "normal", glyph: "刀" },
    true,
  );
  assert.equal(selected.borderColor, token(theme, "action/primary"));
  assert.equal(selected.borderWidth, 3);
  const farmer = resolvePrepCardVisual(theme, {
    kind: "farmer",
    state: "normal",
    glyph: "农",
  });
  assert.equal(farmer.typeBarColor, token(theme, "bar/farmer"));
});

test("gold shortage state shows shortfall, disables recruit and keeps 0-cost deploy cards usable", () => {
  const theme = createTheme();
  const page = makePage({
    stateId: "SCR05-P02",
    gold: 2,
    selectedSlot: 2,
    barracks: [
      { kind: "troop", state: "normal", glyph: "刀" },
      { kind: "general", state: "ready", glyph: "关羽", stateText: "可出战" },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    notice: { tone: "failure", text: "金币不足，还差 2 金 · 可单击关羽出战" },
  });
  const recorder = renderPage(page);
  const texts = recorder.textStrings();
  assert.ok(texts.includes("2"));
  assert.equal(texts.some((text) => text.includes("还差")), false, "no shortfall copy in prep UI");
  assert.ok(texts.includes(PREP_RECRUIT_LABEL));
  assert.ok(texts.includes("4金币"));
  assert.ok(texts.includes("可出战"));
  assert.equal(texts.includes("金币不足，还差 2 金 · 可单击关羽出战"), false);
  const goldEntry = recorder
    .texts()
    .find((entry) => entry.text === "2" && entry.fillStyle === token(theme, "sem/danger"));
  assert.ok(goldEntry);
  // Recruit is disabled visually: text uses disabled color.
  const recruitEntry = recorder
    .texts()
    .find((entry) => entry.text === PREP_RECRUIT_LABEL);
  assert.equal(recruitEntry.fillStyle, token(theme, "text/disabled"));
  const recruitHint = recorder
    .texts()
    .find((entry) => entry.text === "4金币");
  assert.equal(recruitHint.fillStyle, token(theme, "text/disabled"));
  // Tapping the recruit button still emits an action for B-11 to reject.
  const before = page.getState().actionCount;
  page.onInput(tapCenter(page.getState().layout.recruitButton));
  assert.equal(page.getState().actionCount, before + 1);
  assert.equal(page.getState().lastAction, "recruit");
});

test("food shortage state shows required/remaining/short and only marks deploy card", () => {
  const theme = createTheme();
  const page = makePage({
    stateId: "SCR05-P04",
    foodUsed: 23,
    foodCap: 24,
    foodShort: true,
    barracks: [
      { kind: "troop", state: "food_short", glyph: "刀", stateText: "粮不足" },
      { kind: "troop", state: "normal", glyph: "枪" },
      { kind: "general", state: "pending", glyph: "关", dimGlyph: "羽", stateText: "缺羽 1/2" },
      { kind: "troop", state: "normal", glyph: "弓" },
      { kind: "farmer", state: "normal", glyph: "农" },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    notice: { tone: "failure", text: "粮不足：出战需 2 · 余 1 · 缺 1（占 23/24）" },
  });
  const recorder = renderPage(page);
  const texts = recorder.textStrings();
  assert.ok(texts.includes("23/24"));
  assert.ok(texts.includes("粮不足"));
  assert.equal(texts.includes("粮不足：出战需 2 · 余 1 · 缺 1（占 23/24）"), false);
  const foodEntry = recorder
    .texts()
    .find((entry) => entry.text === "23/24");
  assert.equal(foodEntry.fillStyle, token(theme, "sem/danger"));
  // Recruit stays available (food shortage does not block recruit/swap).
  const recruitEntry = recorder
    .texts()
    .find((entry) => entry.text === PREP_RECRUIT_LABEL);
  assert.notEqual(recruitEntry.fillStyle, token(theme, "text/disabled"));
});

test("all SCR-05 state frames render expected state copy", () => {
  const base = createDefaultPrepScene();
  const fullBarracks = Array.from({ length: 8 }, (_, index) => ({
    kind: index % 2 === 0 ? "troop" : "farmer",
    state: "normal",
    glyph: index % 2 === 0 ? "刀" : "农",
  }));
  const frames = [
    { stateId: "SCR05-P01" },
    {
      stateId: "SCR05-P03",
      selectedSlot: 2,
      notice: { tone: "info", text: "缺羽 1/2，集齐自动合成" },
      expect: ["缺羽 1/2"],
    },
    {
      stateId: "SCR05-P05",
      barracks: fullBarracks,
      notice: { tone: "failure", text: "兵营已满：无空槽，不扣金" },
      expect: [],
    },
    {
      stateId: "SCR05-P06",
      farmSlots: [
        { state: "producing", progress: 1 },
        { state: "producing", progress: 0.5 },
        { state: "tilling", progress: 0.4 },
        { state: "producing", progress: 0.7 },
      ],
      notice: { tone: "failure", text: "屯田位已满，无法招农" },
      expect: ["+3/回合"],
    },
    {
      stateId: "SCR05-P07",
      notice: { tone: "info", text: "当前无合法操作，可提前锁定等待" },
      expect: [],
    },
    {
      stateId: "SCR05-P08",
      notice: { tone: "failure", text: "字库异常：有效池为空" },
      expect: [],
    },
    {
      stateId: "SCR05-P11",
      lockState: "locked",
      expect: ["已锁定", "等待对手…", "锁定后不可再操作", "—"],
    },
    {
      stateId: "SCR05-P12",
      lockState: "timeout",
      countdownSeconds: 0,
      expect: ["已到截止时间", "本轮已自动提交，无法补做", "等待对手…", "—"],
    },
    { stateId: "SCR05-P13" },
    { stateId: "SCR05-P14" },
    {
      stateId: "SCR05-P15",
      countdownSeconds: 5,
      expect: ["05s"],
    },
    { stateId: "SCR05-P16" },
    {
      stateId: "SCR05-P17",
      barracks: [
        { kind: "general", state: "fused", glyph: "关羽", stateText: "可出战" },
        ...base.barracks.slice(1),
      ],
      notice: { tone: "success", text: "已合成关羽，不扣金 · 可直接单击出战" },
      expect: ["已合成", "可出战"],
    },
    {
      stateId: "SCR05-P18",
      barracks: [
        { kind: "general", state: "ready", glyph: "关羽", stateText: "可出战" },
        ...base.barracks.slice(1),
      ],
      expect: ["关羽", "可出战"],
    },
    {
      stateId: "SCR05-P19",
      barracks: [
        { kind: "troop", state: "normal", glyph: "刀" },
        {
          kind: "troop",
          state: "swapping",
          glyph: "枪",
          stateText: "换字中",
          swapProgress: 0.4,
        },
        ...base.barracks.slice(2),
      ],
      notice: { tone: "info", text: "长按 400ms · 松手扣 4 金重掷该格" },
      expect: ["换字中"],
    },
    {
      stateId: "SCR05-P20",
      barracks: [
        { kind: "troop", state: "new", glyph: "刀" },
        ...base.barracks.slice(1),
      ],
      notice: { tone: "success", text: "征兵成功：扣 4 金，抽到「刀」入空槽" },
      expect: ["新"],
    },
    {
      stateId: "SCR05-P21",
      selectedSlot: 2,
      barracks: [base.barracks[0], base.barracks[1], null, ...base.barracks.slice(3)],
      notice: { tone: "info", text: "占粮 2" },
      expect: ["空位"],
    },
    {
      stateId: "SCR05-P22",
      notice: { tone: "failure", text: "换字失败：退回 4 金，牌面保留原字" },
      expect: [],
    },
    {
      stateId: "SCR05-P23",
      barracks: new Array(8).fill(null),
      expect: ["空位"],
    },
    {
      stateId: "SCR05-P24",
      round: 4,
      notice: { tone: "info", text: "未用字跨回合保留" },
      expect: [],
    },
    {
      stateId: "SCR05-P25",
      notice: { tone: "success", text: "征兵成功：扣 4 金，抽到「枪」入空槽" },
      expect: [],
    },
    {
      stateId: "SCR05-F01",
      farmSlots: [{ state: "empty" }, { state: "empty" }, { state: "empty" }, { state: "empty" }],
      expect: ["招农"],
    },
    {
      stateId: "SCR05-F02",
      farmSlots: [{ state: "tilling", progress: 0.4 }, { state: "empty" }, { state: "empty" }, { state: "empty" }],
      expect: ["开垦中"],
    },
    {
      stateId: "SCR05-F03",
      farmSlots: [{ state: "producing", progress: 1 }, { state: "producing", progress: 0.5 }, { state: "empty" }, { state: "empty" }],
      expect: ["产粮中", "+2/回合"],
    },
    {
      stateId: "SCR05-F04",
      farmSlots: [{ state: "short_gold", shortfall: 4 }, { state: "tilling", progress: 0.3 }, { state: "empty" }, { state: "empty" }],
      expect: ["缺4金", "开垦中"],
    },
  ];
  for (const frame of frames) {
    const { expect: expected = [], ...overrides } = frame;
    const page = makePage(overrides);
    const recorder = renderPage(page);
    const texts = recorder.textStrings();
    for (const text of expected) {
      assert.ok(
        texts.includes(text),
        `${frame.stateId} should render text: ${text}`,
      );
    }
    if (overrides.notice) {
      assert.equal(
        texts.includes(overrides.notice.text),
        false,
        `${frame.stateId} must not render operation notice popup`,
      );
    }
    // Every frame renders base chrome.
    assert.ok(texts.includes(PREP_RECRUIT_LABEL), frame.stateId);
    assert.ok(texts.some((text) => text.includes("4金币")), frame.stateId);
    assert.ok(texts.includes(PREP_RULES_LABEL));
    assert.ok(texts.includes(PREP_LOCK_LABEL));
  }
});

test("locked and timeout frames block all prep actions except back", () => {
  for (const lockState of ["locked", "timeout"]) {
    const events = [];
    const page = makePage(
      { lockState },
      { onAction: (event) => events.push(event) },
    );
    const layout = page.getState().layout;
    const before = page.getState().actionCount;
    for (const point of [
      { x: layout.cardRects[0].x + 20, y: layout.cardRects[0].y + 20 },
      { x: layout.recruitButton.x + 20, y: layout.recruitButton.y + 20 },
      { x: layout.lockButton.x + 20, y: layout.lockButton.y + 20 },
      { x: layout.rulesButton.x + 20, y: layout.rulesButton.y + 20 },
      { x: layout.farmSlotRects[0].x + 20, y: layout.farmSlotRects[0].y + 20 },
      { x: layout.techRect.x + 40, y: layout.techRect.y + 40 },
      { x: layout.settingsRect.x + 40, y: layout.settingsRect.y + 40 },
      { x: layout.cardHitRects[7].x + 10, y: layout.cardHitRects[7].y + 10 },
    ]) {
      page.onInput(touch("tap", point.x, point.y));
    }
    page.onInput(touch("longPress", layout.cardRects[0].x + 20, layout.cardRects[0].y + 20));
    assert.equal(page.getState().actionCount, before);
    assert.equal(events.length, 0);
    page.onInput(tapCenter(layout.backRect));
    assert.equal(page.getState().lastAction, "back");
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "back");
  }
});

test("JYKJ-171 锁定/超时遮罩仅覆盖底部操作区，不覆盖地图视口", () => {
  const theme = createTheme();
  for (const lockState of ["locked", "timeout"]) {
    const scene = createDefaultPrepScene({ lockState });
    const layout = computePrepLayoutForScene(theme, scene, {
      safeTop: SAFE_TOP,
      safeBottom: SAFE_BOTTOM,
    });
    const mapViewportBottom =
      layout.fieldRect.y + layout.fieldRect.height - PREP_FARM_ROW_HEIGHT;
    assert.equal(layout.lockedCoverRect.x, 0);
    assert.equal(layout.lockedCoverRect.width, LOGICAL_WIDTH);
    assert.equal(layout.lockedCoverRect.y, layout.opsRect.y);
    assert.equal(layout.lockedCoverRect.height, PREP_OPS_HEIGHT);
    assert.ok(
      layout.lockedCoverRect.y >= mapViewportBottom,
      `${lockState} locked cover must start below the map viewport`,
    );
  }
});

test("card tap and long-press emit actions without touching resources", () => {
  const events = [];
  const page = makePage({}, { onAction: (event) => events.push(event) });
  const layout = page.getState().layout;
  const cardRect = layout.cardRects[2];
  page.onInput(touch("longPress", cardRect.x + 20, cardRect.y + 20, 400, 400));
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "card-long-press");
  assert.equal(events[0].slotIndex, 2);
  page.onInput(touch("tap", cardRect.x + 20, cardRect.y + 20, 500));
  assert.equal(events.length, 2);
  assert.equal(events[1].type, "card");
  assert.equal(events[1].slotIndex, 2);
  // Empty slot tap does not emit a card action.
  const eventCountBeforeEmpty = events.length;
  page.onInput(tapCenter(layout.cardRects[6], 650));
  assert.equal(events.length, eventCountBeforeEmpty);
  // Recruit / lock / tech / settings / farm actions are surfaced for B-11.
  page.onInput(tapCenter(layout.recruitButton, 700));
  page.onInput(tapCenter(layout.lockButton, 800));
  page.onInput(tapCenter(layout.techRect, 900));
  page.onInput(tapCenter(layout.settingsRect, 1000));
  page.onInput(tapCenter(layout.farmSlotRects[2], 1100));
  const types = events.map((event) => event.type);
  assert.ok(types.includes("recruit"));
  assert.ok(types.includes("lock"));
  assert.ok(types.includes("tech"));
  assert.ok(types.includes("settings"));
  assert.ok(types.includes("farm"));
  // No transaction logic lives in the page: scene is unchanged.
  const scene = page.getScene();
  assert.equal(scene.gold, 24);
  assert.equal(scene.barracks[2].state, "pending");
  assert.equal(scene.farmSlots[2].state, "empty");
});

test("rules modal: config-driven probabilities, open/close, system back", () => {
  const tablesPromise = readTables();
  return tablesPromise.then((tables) => {
    const onlyGuanyu = buildPrepRulesModel(tables, ["gen_guanyu"]);
    assert.equal(onlyGuanyu.totalWeight, 164);
    assert.deepEqual(
      onlyGuanyu.groups.map((group) => [group.key, group.weight, group.percentText]),
      [
        ["unit", 144, "87.80%"],
        ["name", 16, "9.76%"],
        ["farm", 4, "2.44%"],
      ],
    );
    const threeGenerals = buildPrepRulesModel(tables, [
      "gen_guanyu",
      "gen_zhangfei",
      "gen_zhugeliang",
    ]);
    assert.equal(threeGenerals.totalWeight, 204);
    assert.deepEqual(
      threeGenerals.groups.map((group) => group.percentText),
      ["70.59%", "27.45%", "1.96%"],
    );
    assert.equal(threeGenerals.pityK, 6);
    assert.equal(threeGenerals.pityEnabled, true);

    const theme = createTheme();
    const rulesLayout = computePrepRulesLayout(theme, onlyGuanyu, {
      safeTop: 44,
      safeBottom: 34,
    });
    assert.equal(rulesLayout.overflowed, false);
    assert.ok(rulesLayout.cardRect.y >= 44);
    assert.ok(rulesLayout.cardRect.y + rulesLayout.cardRect.height <= 1334 - 34);
    assert.equal(rulesLayout.closeHitRect.width, 88);
    assert.equal(rulesLayout.closeHitRect.height, 88);
    assert.equal(rulesLayout.closeButton.height, 88);
    assert.equal(rulesLayout.probRows.length, 3);

    const events = [];
    const page = makePage(
      {},
      {
        tables,
        selectedGeneralIds: ["gen_guanyu"],
        onAction: (event) => events.push(event),
      },
    );
    const layout = page.getState().layout;
    page.onInput(tapCenter(layout.rulesButton, 10));
    assert.equal(page.getState().rulesOpen, true);
    const openRecorder = renderPage(page);
    const texts = openRecorder.textStrings();
    assert.ok(texts.includes(PREP_RULES_TITLE));
    assert.ok(texts.includes("当前池概率速览"));
    assert.ok(texts.includes("87.80%"));
    assert.ok(texts.includes("9.76%"));
    assert.ok(texts.includes("2.44%"));
    assert.ok(texts.includes("关闭"));
    assert.ok(texts.some((text) => text.includes("K=6")));
    assert.ok(texts.some((text) => text.includes("不展示付费购买")));
    assert.equal(texts.some((text) => text.includes("科技")), false);
    assert.equal(page.getState().actionCount, events.length, "rules is UI-local");

    // Backdrop tap closes the modal.
    const modalLayout = computePrepRulesLayout(theme, onlyGuanyu, {
      safeTop: 44,
      safeBottom: 34,
    });
    assert.equal(hitTestPrepRules(modalLayout, 2, 2), "backdrop");
    page.onInput(touch("tap", 2, 2, 20));
    assert.equal(page.getState().rulesOpen, false);

    // Open again; system back closes rules first, then emits back.
    page.onInput(tapCenter(layout.rulesButton, 30));
    assert.equal(page.handleBack(), true);
    assert.equal(page.getState().rulesOpen, false);
    assert.equal(events.length, 0);
    page.handleBack();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "back");
    assert.equal(events[0].source, "system");

    // Close button also closes.
    page.onInput(tapCenter(layout.rulesButton, 40));
    page.onInput(tapCenter(modalLayout.closeButton, 50));
    assert.equal(page.getState().rulesOpen, false);

    // Large text rules modal still fits inside the viewport.
    const largeTheme = createTheme({ largeText: true });
    const largeRulesLayout = computePrepRulesLayout(largeTheme, threeGenerals, {
      safeTop: 44,
      safeBottom: 34,
    });
    assert.equal(largeRulesLayout.overflowed, false);
    assert.ok(
      largeRulesLayout.cardRect.y + largeRulesLayout.cardRect.height <=
        1334 - 34,
    );
  });
});

test("openPrepPage integrates with the app shell and local platform", () => {
  const platform = createLocalPlatform();
  const manual = mountManual();
  const events = [];
  const app = createApp({
    platform,
    scheduler: manual.scheduler,
    now: manual.now,
  });
  app.boot();
  const page = openPrepPage(app, {
    systemInfo: DEFAULT_SYS,
    onAction: (event) => events.push(event),
  });
  manual.scheduler.runOnce();
  const cardCenter = page.getState().layout.cardRects[2];
  const screenX = (cardCenter.x + 40) * 0.5;
  const screenY = (cardCenter.y + 40) * 0.5;
  platform.emitTouch("start", {
    changedTouches: [{ identifier: 1, screenX, screenY }],
  });
  platform.emitTouch("end", {
    changedTouches: [{ identifier: 1, screenX, screenY }],
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "card");
  assert.equal(events[0].slotIndex, 2);
  assert.equal(app.getState().currentPageId, "SCR-05");
  app.dispose();
});

test("prep module is display-only: no transaction or network/payment imports", async () => {
  const source = await readFile(
    path.join(ROOT, "src/view/pages/prep.ts"),
    "utf8",
  );
  const rulesSource = await readFile(
    path.join(ROOT, "src/view/pages/prep-rules.ts"),
    "utf8",
  );
  const combined = `${source}\n${rulesSource}`;
  assert.equal(/from ".*core\/barracks/.test(combined), false);
  assert.equal(/from ".*platform\/douyin/.test(combined), false);
  assert.equal(/\b(requestPayment|requestMidasPayment|tt\.pay|wx\.requestPayment)\b/.test(combined), false);
  assert.equal(combined.includes("功能暂未实现"), false);
  assert.equal(/from ".*core\/techs/.test(combined), false);
  // Rules content comes from injected tables, not hardcoded percentages.
  assert.equal(combined.includes("76.19"), false);
  assert.equal(combined.includes("51.61"), false);
});

test("F-11 prep barracks compacts non-empty cards in one row and maps clicks to real slots", () => {
  const base = createDefaultPrepScene();
  const barracks = new Array(PREP_BARRACKS_CAPACITY).fill(null);
  barracks[1] = { ...base.barracks[0], glyph: "A" };
  barracks[4] = { ...base.barracks[1], glyph: "B" };
  barracks[7] = { ...base.barracks[4], glyph: "C" };
  const events = [];
  const page = createPrepPage({
    scene: createDefaultPrepScene({ barracks }),
    systemInfo: DEFAULT_SYS,
    onAction: (event) => events.push(event),
  });
  renderPage(page);
  const state = page.getState();
  assert.equal(state.pageIndex, 0);
  const map = visiblePrepBarracksSlotMap(page.getScene());
  assert.deepEqual(Array.from(map), [1, 4, 7]);
  page.onInput(tapCenter(state.layout.cardRects[0], 10));
  assert.equal(events[events.length - 1].type, "card");
  assert.equal(events[events.length - 1].slotIndex, 1);
  page.onInput(tapCenter(state.layout.cardRects[1], 20));
  assert.equal(events[events.length - 1].slotIndex, 4);
  page.onInput(tapCenter(state.layout.cardRects[2], 30));
  assert.equal(events[events.length - 1].slotIndex, 7);
  // Empty card rect emits nothing.
  const afterCards = events.length;
  page.onInput(tapCenter(state.layout.cardRects[3], 40));
  assert.equal(events.length, afterCards);
});

test("P-04 wall bands paint above battlefield tokens so HP text is never covered", () => {
  const page = makePage({
    tokens: [
      { col: 9, row: 2, glyph: "甲", side: "enemy", kind: "unit" },
      { col: 9, row: 27, glyph: "乙", side: "ally", kind: "unit" },
    ],
  });
  const recorder = renderPage(page);
  const ops = recorder.ops;
  const indexOfText = (text) =>
    ops.findIndex((entry) => entry.op === "fillText" && entry.text === text);
  const enemyToken = indexOfText("甲");
  const enemyBand = indexOfText("敌墙");
  const allyToken = indexOfText("乙");
  const allyBand = indexOfText("己墙");
  assert.ok(enemyToken >= 0 && enemyBand >= 0 && allyToken >= 0 && allyBand >= 0);
  assert.ok(enemyBand > enemyToken, "enemy wall band is drawn after tokens");
  assert.ok(allyBand > allyToken, "ally wall band is drawn after tokens");
});
