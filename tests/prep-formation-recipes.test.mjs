import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG,
  PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS,
  PREP_FORMATION_RECIPE_GAP,
  PREP_FORMATION_RECIPE_MAX_COLUMNS,
  PREP_RECIPE_PREVIEW_MS,
  PREP_RECIPE_SWIPE_HINT,
  PREP_SWIPE_THRESHOLD,
  computePrepFormationRecipeLayout,
  computePrepLayout,
  computePrepTeamBarsLayout,
  createDefaultPrepScene,
  createPrepActionsPage,
  createPrepSession,
  formatPrepFormationRecipeText,
  resolvePrepFormationRecipeEmptyText,
  resolvePrepFormationRecipes,
} from "../src/view/pages/index.ts";
import {
  createBarracksConfig,
  createSideResourceState,
} from "../src/core/barracks/index.ts";
import {
  createLoadoutCatalog,
  getFormationRecipes,
} from "../src/core/loadout/index.ts";
import { createMatch } from "../src/core/match/index.ts";
import { createTheme, estimateTextWidth } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
const catalog = createLoadoutCatalog(tables);
const config = createBarracksConfig(tables);
const DEFAULT_SYS = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

function itemProjection(recipe) {
  return recipe.items.map((item) => ({
    kind: item.kind,
    key: item.key,
    label: item.label,
    count: item.count,
  }));
}

function createRecordingContext() {
  const ops = [];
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
      ops.push({ op: "fillRect", x, y, width, height });
    },
    strokeRect(x, y, width, height) {
      ops.push({ op: "strokeRect", x, y, width, height });
    },
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillText(text, x, y) {
      ops.push({ op: "fillText", text: String(text), x, y, font: this.font });
    },
  };
  return {
    context,
    ops,
    texts() {
      return ops.filter((entry) => entry.op === "fillText");
    },
    textStrings() {
      return this.texts().map((entry) => entry.text);
    },
  };
}

function renderPage(page, now) {
  const recorder = createRecordingContext();
  page.render({
    context: recorder.context,
    viewport: computeViewport(DEFAULT_SYS),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
  return recorder;
}

function overlaps(left, right) {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function assertInside(inner, outer, label) {
  assert.ok(inner.x >= outer.x, `${label} left`);
  assert.ok(inner.y >= outer.y, `${label} top`);
  assert.ok(inner.x + inner.width <= outer.x + outer.width, `${label} right`);
  assert.ok(inner.y + inner.height <= outer.y + outer.height, `${label} bottom`);
}

function makePrepPage(selectedGeneralIds, options = {}) {
  let current = options.now ?? 0;
  const base = createSideResourceState(config, {
    selectedGenerals: selectedGeneralIds,
    gold: options.gold ?? 24,
  });
  const slots = [...base.barracksSlots];
  const cardId =
    options.cardGeneralId === undefined
      ? selectedGeneralIds[0] ?? null
      : options.cardGeneralId;
  if (cardId !== null) {
    slots[options.slotIndex ?? 0] = cardId;
  }
  const state = {
    ...base,
    barracksSlots: Object.freeze(slots),
  };
  const session = createPrepSession({
    config,
    selectedGenerals: selectedGeneralIds,
    state,
    now: () => current,
    ...(options.sessionOptions ?? {}),
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: DEFAULT_SYS,
    selectedGeneralIds,
    loadoutCatalog: catalog,
    now: () => current,
    ...(options.pageOptions ?? {}),
  });
  return {
    page,
    session,
    setNow(value) {
      current = value;
    },
    getNow() {
      return current;
    },
  };
}
test("JYKJ-158 formation recipes follow config for 1/2/3 generals, dedupe and skip unknown ids", () => {
  const one = getFormationRecipes(catalog, [
    null,
    "gen_guanyu",
    "gen_guanyu",
    "unknown_general",
  ]);
  assert.equal(one.length, 1);
  assert.equal(one[0].generalId, "gen_guanyu");
  assert.equal(one[0].generalName, "关羽");
  assert.equal(one[0].formationId, "form_qinglong");
  assert.equal(one[0].formationName, "青龙偃月阵");
  assert.equal(one[0].slotCount, 4);
  assert.equal(
    formatPrepFormationRecipeText(one[0]),
    "主将×1 · 刀盾×2 · 弓兵×1",
  );
  assert.deepEqual(itemProjection(one[0]), [
    { kind: "general", key: "general", label: "主将", count: 1 },
    { kind: "unit", key: "unit:unit_daodun", label: "刀盾", count: 2 },
    { kind: "unit", key: "unit:unit_gongbing", label: "弓兵", count: 1 },
  ]);
  assert.equal(
    one[0].bonusText,
    catalog.getFormation("form_qinglong").bonusText,
  );

  const two = getFormationRecipes(catalog, ["gen_guanyu", "gen_zhangfei"]);
  assert.deepEqual(
    two.map((recipe) => [
      recipe.generalName,
      recipe.formationName,
      formatPrepFormationRecipeText(recipe),
    ]),
    [
      ["关羽", "青龙偃月阵", "主将×1 · 刀盾×2 · 弓兵×1"],
      ["张飞", "蛇矛突阵", "主将×1 · 长枪×3"],
    ],
  );

  const three = getFormationRecipes(catalog, [
    "gen_guanyu",
    "gen_zhangfei",
    "gen_zhugeliang",
  ]);
  assert.deepEqual(
    three.map((recipe) => [
      recipe.generalName,
      recipe.formationName,
      formatPrepFormationRecipeText(recipe),
    ]),
    [
      ["关羽", "青龙偃月阵", "主将×1 · 刀盾×2 · 弓兵×1"],
      ["张飞", "蛇矛突阵", "主将×1 · 长枪×3"],
      ["诸葛亮", "八卦阵", "主将×1 · 重盾×4 · 弩兵×2"],
    ],
  );
  assert.deepEqual(getFormationRecipes(catalog, []), []);
  assert.deepEqual(getFormationRecipes(catalog, ["unknown_general"]), []);
});

test("JYKJ-158 formation recipe labels and counts are read from formation config including tag requirements", () => {
  const mutated = structuredClone(tables);
  const general = mutated.generals.find((row) => row.id === "gen_guanyu");
  const formation = mutated.formations.find((row) => row.id === "form_qinglong");
  general.name = "试将";
  formation.name = "试阵";
  for (const slot of mutated.formation_slots.filter(
    (row) => row.formation_id === "form_qinglong" && row.required_unit_id !== "@general",
  )) {
    slot.required_unit_id = "";
    slot.required_tag = "melee";
  }
  const mutatedCatalog = createLoadoutCatalog(mutated);
  const [recipe] = getFormationRecipes(mutatedCatalog, ["gen_guanyu"]);
  assert.equal(recipe.generalName, "试将");
  assert.equal(recipe.formationName, "试阵");
  assert.deepEqual(itemProjection(recipe), [
    { kind: "general", key: "general", label: "主将", count: 1 },
    { kind: "tag", key: "tag:melee", label: "近战", count: 3 },
  ]);
});

test("JYKJ-158 resolver and empty states distinguish no selection from missing config", () => {
  assert.equal(
    resolvePrepFormationRecipeEmptyText([]),
    PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS,
  );
  assert.equal(
    resolvePrepFormationRecipeEmptyText(["   "]),
    PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS,
  );
  assert.equal(
    resolvePrepFormationRecipeEmptyText(["gen_guanyu"]),
    PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG,
  );
  assert.equal(
    resolvePrepFormationRecipes(["gen_guanyu"], undefined, null).length,
    0,
  );
  assert.equal(
    resolvePrepFormationRecipes(["gen_guanyu"], undefined, catalog)[0]
      .formationName,
    "青龙偃月阵",
  );
  assert.deepEqual(resolvePrepFormationRecipes(["gen_guanyu"], [], catalog), []);
});

test("JYKJ-158 recipe panel stays inside operations and clear of battlefield, farm, barracks, actions, safe area and team rails", () => {
  const recipes = getFormationRecipes(catalog, [
    "gen_guanyu",
    "gen_zhangfei",
    "gen_zhugeliang",
  ]);
  const scene = createDefaultPrepScene({
    team: {
      ally: [
        { id: "a1", kind: "unit", glyph: "刀", status: "on_field" },
        { id: "a2", kind: "general", glyph: "关", name: "关羽", status: "on_field" },
      ],
      enemy: [
        { id: "e1", kind: "unit", glyph: "枪", status: "on_field" },
        { id: "e2", kind: "general", glyph: "张", name: "张飞", status: "pending_entry" },
      ],
    },
  });
  const settings = [
    { label: "default", prefs: {} },
    {
      label: "large-contrast",
      prefs: { largeText: true, highContrast: true, reducedMotion: true },
    },
  ];

  for (const setting of settings) {
    const theme = createTheme(setting.prefs);
    const capsule = { x: 626, y: 44, width: 72, height: 32 };
    const layout = computePrepLayout(theme, {
      safeTop: 44,
      safeBottom: 34,
      logicalHeight: LOGICAL_HEIGHT,
      capsule,
    });
    const rect = layout.formationRecipesRect;
    assertInside(rect, layout.opsRect, `${setting.label} recipe panel`);
    assert.ok(
      rect.y >= layout.titleRect.y + 40,
      `${setting.label} recipe panel stays below resource row`,
    );
    assert.ok(
      rect.y + rect.height <= layout.barracksRect.y,
      `${setting.label} recipe panel ends before barracks cards`,
    );
    const blockers = {
      topBar: layout.topBarRect,
      battlefield: layout.fieldRect,
      farm: layout.farmRect,
      barracksCards: layout.barracksRect,
      actionButtons: layout.actionsRect,
      recruit: layout.recruitButton,
      lock: layout.lockButton,
      rules: layout.rulesButton,
      back: layout.backRect,
      tech: layout.techRect,
      settings: layout.settingsRect,
    };
    for (const [name, blocker] of Object.entries(blockers)) {
      assert.equal(
        overlaps(rect, blocker),
        false,
        `${setting.label} recipe panel overlaps ${name}`,
      );
    }
    const teamBars = computePrepTeamBarsLayout(theme, layout, scene);
    for (const side of [teamBars.ally, teamBars.enemy]) {
      assert.equal(overlaps(rect, side.railRect), false, `${setting.label} ${side.side} rail`);
      assert.equal(overlaps(rect, side.headerHitRect), false, `${setting.label} ${side.side} header`);
      assert.equal(overlaps(rect, side.itemZoneRect), false, `${setting.label} ${side.side} items`);
    }
    assert.ok(rect.x >= 0 && rect.x + rect.width <= LOGICAL_WIDTH);
    assert.ok(rect.y >= 44 + 88, `${setting.label} below top safe area`);

    const recipeLayout = computePrepFormationRecipeLayout(
      theme,
      rect,
      recipes,
      null,
    );
    assert.equal(recipeLayout.columns.length, PREP_FORMATION_RECIPE_MAX_COLUMNS);
    for (const column of recipeLayout.columns) {
      assertInside(column.rect, rect, `${setting.label} column`);
      const maxTextWidth = column.rect.width - 16;
      assert.ok(
        estimateTextWidth(column.headerText, column.headerSize) <= maxTextWidth + 0.01,
        `${setting.label} header fits one line`,
      );
      assert.ok(
        estimateTextWidth(column.recipeText, column.recipeSize) * 1.2 <= maxTextWidth + 0.01,
        `${setting.label} recipe fits one line`,
      );
      assert.ok(column.headerY >= column.rect.y);
      assert.ok(column.recipeY + column.recipeSize <= column.rect.y + column.rect.height + 0.01);
    }
    for (let index = 1; index < recipeLayout.columns.length; index += 1) {
      const previous = recipeLayout.columns[index - 1].rect;
      const current = recipeLayout.columns[index].rect;
      assert.ok(current.x - (previous.x + previous.width) >= PREP_FORMATION_RECIPE_GAP - 0.01);
    }
    const inlineLayout = computePrepFormationRecipeLayout(theme, rect, [recipes[0]], null);
    assert.equal(inlineLayout.columns.length, 1);
    const inlineColumn = inlineLayout.columns[0];
    assert.equal(inlineColumn.headerY, inlineColumn.recipeY);
    assert.ok(inlineColumn.recipeX > inlineColumn.headerX);
    assert.ok(
      inlineColumn.recipeX +
        estimateTextWidth(inlineColumn.recipeText, inlineColumn.recipeSize) <=
        rect.x + rect.width - 12,
      `${setting.label} inline preview fits inside recipe panel`,
    );
    assert.ok(inlineColumn.headerSize >= (setting.label === "default" ? 20 : 22));
  }
});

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

function dragCard(page, { dx = 0, dy = 0, time = 0, sendTap = false } = {}) {
  const rect = page.getState().layout.cardRects[0];
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  page.onInput(touch("start", x, y, time));
  page.onInput(touch("move", x + dx, y + dy, time + 16));
  page.onInput(touch("end", x + dx, y + dy, time + 32));
  if (sendTap) {
    page.onInput(touch("tap", x + dx, y + dy, time + 32, 32));
  }
}

function swipeCardUp(page, options = {}) {
  dragCard(page, {
    dx: options.dx ?? 0,
    dy: -(options.distance ?? PREP_SWIPE_THRESHOLD + 8),
    time: options.time ?? 0,
    sendTap: options.sendTap ?? false,
  });
}

function tapCard(page, time = 100) {
  const rect = page.getState().layout.cardRects[0];
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  page.onInput(touch("start", x, y, time));
  page.onInput(touch("end", x, y, time + 20));
  page.onInput(touch("tap", x, y, time + 20, 20));
}

const ALL_RECIPE_HEADERS = [
  "关羽 · 青龙偃月阵",
  "张飞 · 蛇矛突阵",
  "诸葛亮 · 八卦阵",
];

test("JYKJ-158 idle hides recipes; swipe-up previews only the swiped general for 1/2/3 selected generals", () => {
  const cases = [
    {
      ids: ["gen_guanyu"],
      cardGeneralId: "gen_guanyu",
      header: "关羽 · 青龙偃月阵",
      recipe: "主将×1 · 刀盾×2 · 弓兵×1",
    },
    {
      ids: ["gen_guanyu", "gen_zhangfei"],
      cardGeneralId: "gen_zhangfei",
      header: "张飞 · 蛇矛突阵",
      recipe: "主将×1 · 长枪×3",
    },
    {
      ids: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      cardGeneralId: "gen_zhugeliang",
      header: "诸葛亮 · 八卦阵",
      recipe: "主将×1 · 重盾×4 · 弩兵×2",
    },
  ];

  for (const scenario of cases) {
    const events = [];
    const { page, session, setNow } = makePrepPage(scenario.ids, {
      cardGeneralId: scenario.cardGeneralId,
      pageOptions: { onAction: (event) => events.push(event) },
    });
    const resourcesBefore = session.getResourceState();
    const idleTexts = renderPage(page, 0).textStrings();
    assert.ok(idleTexts.includes(PREP_RECIPE_SWIPE_HINT));
    for (const header of ALL_RECIPE_HEADERS) {
      assert.equal(idleTexts.includes(header), false, `idle hides ${header}`);
    }
    assert.equal(idleTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS), false);
    assert.equal(idleTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG), false);
    assert.equal(page.getState().recipePreview, null);

    swipeCardUp(page);
    const state = page.getState();
    assert.equal(state.recipePreview?.generalId, scenario.cardGeneralId);
    assert.equal(state.recipePreview?.recipe?.generalName, scenario.header.split(" · ")[0]);
    assert.equal(state.recipePreview?.emptyText, null);
    assert.equal(state.actionCount, 0);
    assert.equal(state.rulesOpen, false);
    assert.equal(state.notice, null);
    assert.equal(events.length, 0);
    assert.deepEqual(session.getHistory(), []);
    assert.equal(session.getResourceState().units.length, resourcesBefore.units.length);
    assert.equal(session.getResourceState().gold, resourcesBefore.gold);
    assert.equal(session.getResourceState().barracksSlots[0], scenario.cardGeneralId);
    assert.equal(page.getState().formationRecipes.length, scenario.ids.length);

    const previewTexts = renderPage(page, 0).textStrings();
    assert.ok(previewTexts.includes(scenario.header));
    assert.ok(previewTexts.includes(scenario.recipe));
    assert.equal(previewTexts.includes(PREP_RECIPE_SWIPE_HINT), true);
    assert.deepEqual(
      ALL_RECIPE_HEADERS.filter((header) => previewTexts.includes(header)),
      [scenario.header],
    );
    const recipeRect = state.layout.formationRecipesRect;
    const headerOp = renderPage(page, 0)
      .texts()
      .find((entry) => entry.text === scenario.header);
    assert.ok(headerOp);
    assert.ok(headerOp.y >= recipeRect.y && headerOp.y <= recipeRect.y + recipeRect.height);

    setNow(PREP_RECIPE_PREVIEW_MS - 1);
    assert.ok(page.getState().recipePreview);
    setNow(PREP_RECIPE_PREVIEW_MS);
    assert.equal(page.getState().recipePreview, null);
    const expiredTexts = renderPage(page, PREP_RECIPE_PREVIEW_MS).textStrings();
    assert.equal(expiredTexts.includes(scenario.header), false);
    assert.equal(expiredTexts.includes(scenario.recipe), false);
  }
});

test("JYKJ-158 swipe-up keeps single-tap deploy and long-press swap; wrong direction/non-general cards stay inert", () => {
  const events = [];
  const run = makePrepPage(["gen_guanyu"], {
    cardGeneralId: "gen_guanyu",
    pageOptions: { onAction: (event) => events.push(event) },
  });
  const resourcesBefore = run.session.getResourceState();
  run.setNow(0);
  swipeCardUp(run.page, { sendTap: true });
  assert.equal(run.page.getState().recipePreview?.generalId, "gen_guanyu");
  assert.equal(run.session.getResourceState().barracksSlots[0], "gen_guanyu");
  assert.equal(run.session.getResourceState().units.length, 0);
  assert.equal(run.session.getResourceState().gold, resourcesBefore.gold);
  assert.equal(events.length, 0);
  assert.equal(run.page.getState().actionCount, 0);

  // A new tap still deploys and closes the preview.
  run.setNow(100);
  tapCard(run.page, 100);
  assert.equal(run.session.getResourceState().barracksSlots[0], null);
  assert.equal(run.session.getResourceState().units.length, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "card");
  assert.equal(events[0].source, "tap");
  assert.equal(run.page.getState().recipePreview, null);

  for (const gesture of [
    { dx: 50, dy: -20 },
    { dx: 0, dy: PREP_SWIPE_THRESHOLD },
    { dx: 0, dy: -(PREP_SWIPE_THRESHOLD - 1) },
  ]) {
    const wrong = makePrepPage(["gen_guanyu"], { cardGeneralId: "gen_guanyu" });
    dragCard(wrong.page, gesture);
    assert.equal(wrong.page.getState().recipePreview, null, JSON.stringify(gesture));
    assert.equal(wrong.session.getResourceState().barracksSlots[0], "gen_guanyu");
    assert.equal(wrong.session.getResourceState().units.length, 0);
    assert.equal(wrong.page.getState().actionCount, 0);
  }

  const offSlot = makePrepPage(["gen_guanyu"], {
    cardGeneralId: "gen_guanyu",
    slotIndex: 2,
  });
  swipeCardUp(offSlot.page);
  assert.equal(offSlot.page.getState().recipePreview?.generalId, "gen_guanyu");
  assert.equal(offSlot.session.getResourceState().barracksSlots[2], "gen_guanyu");
  assert.equal(offSlot.session.getResourceState().units.length, 0);

  const troop = makePrepPage(["gen_guanyu"], { cardGeneralId: "char_daodun" });
  swipeCardUp(troop.page);
  assert.equal(troop.page.getState().recipePreview, null);
  assert.equal(troop.session.getResourceState().barracksSlots[0], "char_daodun");
  assert.equal(troop.session.getResourceState().units.length, 0);
  assert.equal(troop.page.getState().actionCount, 0);

  const hold = makePrepPage(["gen_guanyu"], { cardGeneralId: "gen_guanyu" });
  const rect = hold.page.getState().layout.cardRects[0];
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  hold.setNow(1000);
  hold.page.onInput(touch("start", x, y, 1000));
  hold.setNow(1400);
  hold.page.onInput(touch("longPress", x, y, 1400, 400));
  assert.equal(hold.session.getSwapState()?.phase, "holding");
  hold.setNow(1420);
  hold.page.onInput(touch("end", x, y, 1420));
  assert.equal(hold.session.getSwapState()?.phase, "revealing");
  assert.ok(hold.session.getHistory().some((entry) => entry.action === "swap-commit"));
  assert.equal(hold.page.getState().recipePreview, null);
});

test("JYKJ-158 no-selection stays blank and missing catalog only reports empty state after swipe", () => {
  const noSelection = makePrepPage([], { cardGeneralId: null });
  const blankTexts = renderPage(noSelection.page, 0).textStrings();
  assert.equal(blankTexts.includes(PREP_RECIPE_SWIPE_HINT), false);
  assert.equal(blankTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS), false);
  assert.equal(blankTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG), false);
  assert.equal(noSelection.page.getState().formationRecipes.length, 0);

  const missing = makePrepPage(["gen_guanyu"], {
    cardGeneralId: "gen_guanyu",
    pageOptions: { loadoutCatalog: null },
  });
  const idle = renderPage(missing.page, 0).textStrings();
  assert.ok(idle.includes(PREP_RECIPE_SWIPE_HINT));
  assert.equal(idle.includes(PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG), false);
  swipeCardUp(missing.page);
  assert.equal(missing.page.getState().recipePreview?.generalId, "gen_guanyu");
  assert.equal(missing.page.getState().recipePreview?.recipe, null);
  assert.equal(
    missing.page.getState().recipePreview?.emptyText,
    PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG,
  );
  const preview = renderPage(missing.page, 0).textStrings();
  assert.ok(preview.includes(PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG));
});

test("JYKJ-158 swipe-up preview does not pause the match countdown and expires independently", () => {
  const selectedGenerals = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"];
  const baseMatch = createMatch({
    tables,
    matchSeed: 20261228,
    playerSelectedGenerals: selectedGenerals,
    aiSelectedGenerals: ["gen_guanyu"],
  });
  baseMatch.start(1000);
  const baseState = createSideResourceState(config, {
    selectedGenerals,
    gold: 24,
  });
  const slots = [...baseState.barracksSlots];
  slots[0] = "gen_zhugeliang";
  const matchState = {
    ...baseState,
    barracksSlots: Object.freeze(slots),
  };
  let current = 1000;
  const match = {
    ...baseMatch,
    getSideResourceState(side) {
      return side === "player"
        ? matchState
        : baseMatch.getSideResourceState(side);
    },
  };
  const session = createPrepSession({
    config,
    selectedGenerals,
    match,
    matchSide: "player",
    now: () => current,
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: DEFAULT_SYS,
    selectedGeneralIds: selectedGenerals,
    loadoutCatalog: catalog,
    now: () => current,
  });

  renderPage(page, current);
  const firstRemaining = baseMatch.getState().remainingSeconds;
  swipeCardUp(page, { time: 1000 });
  assert.equal(page.getState().recipePreview?.generalId, "gen_zhugeliang");
  assert.equal(baseMatch.getState().clockMs, 1000);

  current = 2000;
  const duringPreview = renderPage(page, current).textStrings();
  assert.ok(duringPreview.includes("诸葛亮 · 八卦阵"));
  assert.ok(duringPreview.includes("主将×1 · 重盾×4 · 弩兵×2"));
  assert.equal(baseMatch.getState().clockMs, 2000);
  assert.ok(baseMatch.getState().remainingSeconds < firstRemaining);
  assert.equal(page.getState().actionCount, 0);
  assert.equal(page.getState().rulesOpen, false);

  current = 4000;
  const afterExpiry = renderPage(page, current).textStrings();
  assert.equal(page.getState().recipePreview, null);
  assert.equal(afterExpiry.includes("诸葛亮 · 八卦阵"), false);
  assert.equal(baseMatch.getState().clockMs, 4000);
});
