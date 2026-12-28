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
  const state = createSideResourceState(config, {
    selectedGenerals: selectedGeneralIds,
    gold: 24,
  });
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
  }
});

test("JYKJ-158 prep/actions page renders 1/2/3 general recipes plus empty states without changing interaction state", () => {
  const cases = [
    {
      ids: ["gen_guanyu"],
      expected: [
        "关羽 · 青龙偃月阵",
        "主将×1 · 刀盾×2 · 弓兵×1",
      ],
    },
    {
      ids: ["gen_guanyu", "gen_zhangfei"],
      expected: [
        "关羽 · 青龙偃月阵",
        "主将×1 · 刀盾×2 · 弓兵×1",
        "张飞 · 蛇矛突阵",
        "主将×1 · 长枪×3",
      ],
    },
    {
      ids: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      expected: [
        "关羽 · 青龙偃月阵",
        "主将×1 · 刀盾×2 · 弓兵×1",
        "张飞 · 蛇矛突阵",
        "主将×1 · 长枪×3",
        "诸葛亮 · 八卦阵",
        "主将×1 · 重盾×4 · 弩兵×2",
      ],
    },
  ];

  for (const scenario of cases) {
    const { page } = makePrepPage(scenario.ids);
    const recorder = renderPage(page, 0);
    const state = page.getState();
    const recipeRect = state.layout.formationRecipesRect;
    const renderedRecipeTexts = recorder
      .texts()
      .filter((entry) => entry.y >= recipeRect.y && entry.y <= recipeRect.y + recipeRect.height)
      .map((entry) => entry.text);
    assert.deepEqual(renderedRecipeTexts, scenario.expected);
    assert.equal(state.rulesOpen, false);
    assert.equal(state.actionCount, 0);
    assert.equal(state.formationRecipes.length, scenario.ids.length);
    for (const text of scenario.expected) {
      const op = recorder.texts().find((entry) => entry.text === text);
      assert.ok(op, `rendered ${text}`);
      assert.ok(op.y >= recipeRect.y && op.y <= recipeRect.y + recipeRect.height);
    }
  }

  const noSelection = makePrepPage([]);
  const noSelectionTexts = renderPage(noSelection.page, 0).textStrings();
  assert.ok(noSelectionTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS));
  assert.equal(noSelection.page.getState().formationRecipes.length, 0);

  const missingConfig = makePrepPage(["gen_guanyu"], {
    pageOptions: { loadoutCatalog: null },
  });
  const missingTexts = renderPage(missingConfig.page, 0).textStrings();
  assert.ok(missingTexts.includes(PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG));
  assert.equal(missingConfig.page.getState().formationRecipes.length, 0);
});

test("JYKJ-158 recipe rendering does not advance or pause the match clock and keeps controls responsive", () => {
  const selectedGenerals = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"];
  const match = createMatch({
    tables,
    matchSeed: 20261228,
    playerSelectedGenerals: selectedGenerals,
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(1000);
  const clockBefore = match.getState().clockMs;
  let now = 1000;
  const session = createPrepSession({
    config,
    selectedGenerals,
    match,
    matchSide: "player",
    now: () => now,
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: DEFAULT_SYS,
    selectedGeneralIds: selectedGenerals,
    loadoutCatalog: catalog,
    now: () => now,
  });
  const first = renderPage(page, 1000).textStrings();
  assert.ok(first.includes("关羽 · 青龙偃月阵"));
  assert.equal(first.includes(PREP_FORMATION_RECIPE_EMPTY_NO_GENERALS), false);
  assert.equal(match.getState().clockMs, clockBefore);
  const firstRemaining = match.getState().remainingSeconds;
  page.update(16, 1000);
  assert.equal(match.getState().clockMs, clockBefore);
  now = 1016;
  const second = renderPage(page, now).textStrings();
  assert.ok(second.includes("诸葛亮 · 八卦阵"));
  assert.equal(match.getState().clockMs, 1016);
  now = 5000;
  const later = renderPage(page, now).textStrings();
  assert.ok(later.includes("张飞 · 蛇矛突阵"));
  assert.equal(match.getState().clockMs, 5000);
  assert.ok(match.getState().remainingSeconds < firstRemaining);
  assert.equal(page.getState().rulesOpen, false);
  assert.equal(page.getState().notice, null);
  assert.equal(page.getState().actionCount, 0);
});
