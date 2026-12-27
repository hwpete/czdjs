import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEX_ALLOW_EMPTY_LABEL,
  DEX_STATE_LABELS,
  DEX_TABS,
  DEX_UNITS_ACTION_LABEL,
  DEX_UNITS_EMPTY_TEXT,
  buildDexEntries,
  buildDexView,
  createDexCatalog,
  getDexDetail,
  getDexEntry,
  resolveDexState,
  unlockDexEntry,
} from "../src/core/dex/index.ts";
import {
  SAVE_DEFAULT_UNIT_POOL,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  DEX_TITLE,
  computeDexDetailLayout,
  computeDexLayout,
  createDexPage,
  drawDex,
  hitTestDex,
  lineHeightFor,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

async function loadTables() {
  const names = [
    "units",
    "unit_traits",
    "unit_progression",
    "general_progression",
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
  const entries = await Promise.all(
    names.map(async (name) => [name, await readTable(name)]),
  );
  return Object.fromEntries(entries);
}

const tables = await loadTables();
const catalog = createDexCatalog(tables);

function createStoreWithSave(overrides = {}) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.1.4" });
  assert.equal(store.load().ok, true);
  const updated = store.update((draft) => {
    draft.unlocked.generals = [...(overrides.generals ?? ["gen_guanyu"])];
    draft.unlocked.weapons = [...(overrides.weapons ?? [])];
    draft.unlocked.armors = [...(overrides.armors ?? [])];
    draft.fragments = { ...(overrides.fragments ?? {}) };
    if (overrides.loadout) {
      draft.loadout = {
        selected_generals: [...overrides.loadout.selected_generals],
        equipment_by_general: JSON.parse(
          JSON.stringify(overrides.loadout.equipment_by_general),
        ),
        unit_pool: [...(overrides.loadout.unit_pool ?? SAVE_DEFAULT_UNIT_POOL)],
      };
    }
    draft.progression.unit_stars = {
      ...(overrides.progression?.unit_stars ?? {}),
    };
    draft.progression.general_stars = {
      ...(overrides.progression?.general_stars ?? {}),
    };
    draft.progression.tokens = overrides.progression?.tokens ?? 0;
  });
  assert.equal(updated.ok, true);
  return { fake, store };
}

function saveOf(store) {
  return store.getState().save;
}

function saveLike(overrides = {}) {
  return {
    fragments: overrides.fragments ?? {},
    unlocked: {
      generals: overrides.generals ?? ["gen_guanyu"],
      weapons: overrides.weapons ?? [],
      armors: overrides.armors ?? [],
    },
    loadout: overrides.loadout,
    progression: {
      unit_stars: { ...(overrides.progression?.unit_stars ?? {}) },
      general_stars: { ...(overrides.progression?.general_stars ?? {}) },
      tokens: overrides.progression?.tokens ?? 0,
    },
  };
}

function createRecordingContext() {
  const ops = [];
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        globalAlpha: this.globalAlpha,
      };
      if (op === "fillText") {
        entry.text = args[0];
        entry.font = this.font;
        entry.textAlign = this.textAlign;
        entry.textBaseline = this.textBaseline;
      }
      ops.push(entry);
    };
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    fill: make("fill"),
    stroke: make("stroke"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderedTexts(ops) {
  return ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => String(entry.text));
}

function touch(page, type, x, y, extra = {}) {
  return page.onInput({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
    ...extra,
  });
}

function layoutFor(page, theme = createTheme()) {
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

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function detailLayoutFor(page, store, theme = createTheme()) {
  const state = page.getState();
  const catalog = page.getCatalog();
  assert.ok(catalog);
  assert.equal(state.modal?.type, "detail");
  const detail = getDexDetail(
    catalog,
    store.getState().save,
    state.modal.kind,
    state.modal.id,
  );
  assert.ok(detail);
  return computeDexDetailLayout(theme, detail, {
    logicalHeight: state.safeArea.logicalHeight,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: state.detailScrollOffset,
    starUpgrade: state.starUpgrade,
  });
}

function ensureDetailRectVisible(page, store, selectRect, theme = createTheme()) {
  let layout = detailLayoutFor(page, store, theme);
  let target = selectRect(layout);
  assert.ok(target, "expected detail control to exist");
  const viewport = layout.viewportRect;
  const center = centerOf(target);
  if (center.y < viewport.y || center.y > viewport.y + viewport.height) {
    const x = LOGICAL_WIDTH / 2;
    const y = viewport.y + viewport.height / 2;
    const delta = center.y - y;
    touch(page, "start", x, y);
    touch(page, "move", x, y - delta);
    touch(page, "end", x, y - delta);
    layout = detailLayoutFor(page, store, theme);
    target = selectRect(layout);
    assert.ok(target, "expected detail control after scrolling");
    const nextPoint = centerOf(target);
    touch(page, "start", nextPoint.x, nextPoint.y);
  }
  return { layout, rect: target };
}

function tapRect(page, rect) {
  const p = centerOf(rect);
  return touch(page, "tap", p.x, p.y);
}

function makeViewport(logicalHeight = LOGICAL_HEIGHT) {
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

function renderPage(page, logicalHeight = LOGICAL_HEIGHT) {
  const rec = createRecordingContext();
  page.render({
    context: rec.context,
    viewport: makeViewport(logicalHeight),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight,
    now: 0,
  });
  return rec;
}

test("B-03 catalog reads frozen config: three tabs, thresholds from drops_unlocks, slot ownership", () => {
  assert.equal(DEX_TABS.length, 3);
  assert.equal(catalog.generals.length, 15);
  assert.equal(catalog.equipment.length, 30);
  assert.equal(catalog.units.length, 9);
  assert.deepEqual(
    catalog.generals.slice(0, 3).map((general) => general.name),
    ["关羽", "张飞", "诸葛亮"],
  );
  assert.deepEqual(
    catalog.equipment.slice(0, 4).map((item) => item.name),
    ["青龙偃月刀", "丈八蛇矛", "玄铁甲", "八卦袍"],
  );
  assert.equal(catalog.getFragmentThreshold("frag_guanyu"), 0);
  assert.equal(catalog.getFragmentThreshold("frag_zhangfei"), 0);
  assert.equal(catalog.getFragmentThreshold("frag_zhugeliang"), 0);
  assert.equal(catalog.getFragmentThreshold("frag_eq_qinglongdao"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_zhangba"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_xuantie"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_bagua"), 3);
  assert.equal(catalog.getFragmentThreshold("frag_missing"), null);

  const view = buildDexView(catalog, saveLike(), "general");
  assert.equal(view.tabs.length, 3);
  assert.deepEqual(
    view.tabs.map((tab) => [tab.id, tab.label, tab.count, tab.ownedCount]),
    [
      ["general", "武将", 15, 1],
      ["units", "士兵", 9, 0],
      ["equipment", "装备", 30, 0],
    ],
  );
  assert.equal(view.entries.length, 15);
  assert.equal(view.collectionText, "收集 1/45");

  const equipmentView = buildDexView(catalog, saveLike(), "equipment");
  assert.equal(equipmentView.entries.length, 30);
  const qinglong = equipmentView.entries.find(
    (entry) => entry.id === "eq_qinglongdao",
  );
  assert.equal(qinglong.kind, "equipment");
  assert.equal(qinglong.slotLabel, "武器");
  assert.equal(qinglong.ownerGeneralName, "关羽");
  assert.equal(qinglong.effectText, "斩杀：目标HP≤35% 伤害 +25%");
  assert.equal(qinglong.fragmentThreshold, 2);
  assert.equal(qinglong.subInfoText, "武器 · 关羽");
});

test("UI-01 小兵 Tab reads 9 units, stars and trait text from config/save", () => {
  const save = saveLike({
    progression: {
      general_stars: { gen_guanyu: 3 },
      unit_stars: { unit_daodun: 4, unit_chongche: 1 },
    },
  });
  const unitView = buildDexView(catalog, save, "units");
  assert.equal(unitView.showFilters, false);
  assert.equal(unitView.statusFilters.length, 0);
  assert.equal(unitView.slotFilters.length, 0);
  assert.equal(unitView.entries.length, 9);
  assert.equal(unitView.hintText, "共 9 个兵种 · 点卡片查看属性与特性");
  assert.equal(
    unitView.entries.every(
      (entry) =>
        entry.kind === "unit" &&
        entry.state === "catalog" &&
        entry.fragmentId === null &&
        entry.fragmentProgress === null &&
        entry.fragmentCardText === null,
    ),
    true,
  );

  const daodun = unitView.entries.find((entry) => entry.id === "unit_daodun");
  assert.equal(daodun.star, 4);
  assert.equal(daodun.maxStar, 5);
  assert.equal(daodun.starText, "4★");
  assert.equal(daodun.subInfoText, "前排 · 近战");
  assert.equal(daodun.summaryText, "生命120 · 攻8 · 防40");
  assert.equal(daodun.traitName, "盾防");
  assert.equal(daodun.traitDescription, "受到远程单位伤害 -20%");

  const daodunDetail = getDexDetail(catalog, save, "unit", "unit_daodun");
  assert.equal(daodunDetail.state, "catalog");
  assert.equal(daodunDetail.statusNote, "只读兵种资料");
  assert.equal(daodunDetail.canUnlock, false);
  assert.equal(daodunDetail.canGoToLoadout, false);
  assert.equal(daodunDetail.fragmentSummary, null);
  assert.ok(daodunDetail.lines.includes("星级：4★ / 5★"));
  assert.ok(daodunDetail.lines.includes("射程 1 · 攻速 1 秒/次"));
  assert.ok(daodunDetail.lines.includes("移速 40 · 粮耗 1 · 攻墙 100%"));
  assert.ok(daodunDetail.lines.includes("标签：前排 · 近战"));
  assert.ok(daodunDetail.lines.includes("特性：盾防"));
  assert.ok(daodunDetail.lines.includes("说明：受到远程单位伤害 -20%"));

  const chongcheDetail = getDexDetail(catalog, save, "unit", "unit_chongche");
  assert.ok(chongcheDetail.lines.includes("星级：1★ / 5★"));
  assert.ok(chongcheDetail.lines.includes("射程 1 · 攻速 1.6 秒/次"));
  assert.ok(chongcheDetail.lines.includes("移速 30 · 粮耗 2 · 攻墙 400%"));
  assert.ok(chongcheDetail.lines.includes("标签：前排 · 近战"));
  assert.ok(chongcheDetail.lines.includes("特性：巨车"));
  assert.ok(
    chongcheDetail.lines.includes(
      "说明：单次受到伤害不超过最大生命的 15%",
    ),
  );

  const generalView = buildDexView(catalog, save, "general");
  const guanyu = generalView.entries.find((entry) => entry.id === "gen_guanyu");
  assert.equal(guanyu.star, 3);
  assert.equal(guanyu.starText, "3★");
  assert.ok(
    getDexDetail(catalog, save, "general", "gen_guanyu").lines.includes(
      "星级：3★ / 5★",
    ),
  );

  const tuned = createDexCatalog({
    ...tables,
    units: tables.units.map((row) =>
      row.id === "unit_daodun" ? { ...row, hp: 999 } : row,
    ),
    unit_traits: tables.unit_traits.map((row) =>
      row.id === "trait_shield_ward"
        ? { ...row, name: "试作盾防", param_a: 33 }
        : row,
    ),
    unit_progression: tables.unit_progression.filter((row) => row.star <= 4),
  });
  const tunedEntry = buildDexView(
    tuned,
    saveLike({ progression: { unit_stars: { unit_daodun: 99 } } }),
    "units",
  ).entries.find((entry) => entry.id === "unit_daodun");
  assert.equal(tunedEntry.maxStar, 4);
  assert.equal(tunedEntry.star, 4);
  assert.equal(tunedEntry.starText, "4★");
  assert.ok(tunedEntry.summaryText.includes("生命999"));
  assert.equal(tunedEntry.traitName, "试作盾防");
  assert.equal(tunedEntry.traitDescription, "受到远程单位伤害 -33%");
});

test("UI-01 missing or empty unit config keeps a read-only empty state", () => {
  const { units: _units, ...withoutUnits } = tables;
  const variants = [
    { ...tables, units: [] },
    { ...tables, unit_traits: [] },
    { ...tables, unit_progression: [] },
    withoutUnits,
  ];
  for (const variant of variants) {
    const variantCatalog = createDexCatalog(variant);
    assert.equal(variantCatalog.generals.length, 15);
    assert.equal(variantCatalog.units.length, 0);
    const view = buildDexView(variantCatalog, saveLike(), "units");
    assert.equal(view.isEmpty, true);
    assert.equal(view.entries.length, 0);
    assert.equal(view.hintText, DEX_UNITS_EMPTY_TEXT);
    assert.equal(view.showFilters, false);
    assert.equal(
      view.tabs.find((tab) => tab.id === "units").count,
      0,
    );
  }

  const { store } = createStoreWithSave();
  const emptyPage = createDexPage({
    tables: { ...tables, units: [] },
    saveStore: store,
    initialTab: "units",
  });
  emptyPage.onEnter();
  const emptyLayout = layoutFor(emptyPage);
  assert.equal(emptyLayout.emptyMode, "pool");
  assert.equal(emptyLayout.emptyText, DEX_UNITS_EMPTY_TEXT);
  assert.equal(emptyLayout.emptyActionLabel, "返回");
  const emptyRender = createRecordingContext();
  drawDex(emptyRender.context, createTheme(), emptyLayout);
  const emptyTexts = renderedTexts(emptyRender.ops);
  assert.ok(emptyTexts.includes(DEX_UNITS_EMPTY_TEXT));
  assert.ok(emptyTexts.includes("返回"));
  assert.ok(emptyTexts.includes("士兵 0"));
});

test("B-03 three states, card/detail fragment text, overflow, badges and hints come from config/save", () => {
  assert.equal(resolveDexState(false, 0, 3), "locked");
  assert.equal(resolveDexState(false, 2, 3), "locked");
  assert.equal(resolveDexState(false, 3, 3), "unlockable");
  assert.equal(resolveDexState(true, 0, 3), "owned");
  assert.equal(resolveDexState(false, 5, 0), "locked");

  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: {
      frag_eq_qinglongdao: 2,
      frag_eq_zhangba: 2,
      frag_eq_xuantie: 1,
      frag_eq_bagua: 4,
    },
  });
  const entries = buildDexEntries(catalog, save);
  const guanyu = entries.find((entry) => entry.id === "gen_guanyu");
  const qinglong = entries.find((entry) => entry.id === "eq_qinglongdao");
  const xuantie = entries.find((entry) => entry.id === "eq_xuantiejia");
  const bagua = entries.find((entry) => entry.id === "eq_baguapao");
  assert.equal(guanyu.state, "owned");
  assert.equal(guanyu.stateLabel, DEX_STATE_LABELS.owned);
  assert.equal(guanyu.fragmentCardText, null);
  assert.equal(guanyu.badgeText, "已拥有 · 未上阵");
  assert.equal(qinglong.state, "unlockable");
  assert.equal(qinglong.fragmentText, "2/2");
  assert.equal(xuantie.state, "locked");
  assert.equal(xuantie.fragmentText, "1/2");
  assert.equal(bagua.state, "unlockable");
  assert.equal(bagua.fragmentCurrent, 4);
  assert.equal(bagua.fragmentOverflow, 1);
  assert.equal(bagua.fragmentText, "3/3");

  const view = buildDexView(catalog, save, "general");
  assert.equal(view.collectionOwned, 1);
  assert.equal(view.collectionTotal, 45);
  assert.equal(view.collectionText, "收集 1/45");
  assert.equal(view.primaryStateId, "SCR03-D01");
  assert.match(view.hintText, /距解锁最近：张飞/);
  assert.equal(
    buildDexView(catalog, save, "equipment").hintText,
    "可解锁 3 项 · 点「解锁」或卡片看详情",
  );
  assert.deepEqual(
    view.statusFilters.map((option) => option.text),
    ["全部 15", "可解锁 0", "未解锁 14", "已拥有 1"],
  );

  const equippedSave = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      },
    },
  });
  const equippedEntries = buildDexEntries(catalog, equippedSave);
  const qinglongEquipped = equippedEntries.find(
    (entry) => entry.id === "eq_qinglongdao",
  );
  assert.equal(qinglongEquipped.equipped, true);
  assert.equal(qinglongEquipped.badgeText, "已拥有 · 已装备");
  const zhangbaEquipped = equippedEntries.find(
    (entry) => entry.id === "eq_zhangbashemao",
  );
  assert.equal(zhangbaEquipped.equipped, false);
  const guanyuInLoadout = equippedEntries.find(
    (entry) => entry.id === "gen_guanyu",
  );
  const zhangfeiNotInLoadout = equippedEntries.find(
    (entry) => entry.id === "gen_zhangfei",
  );
  assert.equal(guanyuInLoadout.badgeText, "已拥有");
  assert.equal(zhangfeiNotInLoadout.badgeText, "已拥有 · 未上阵");
});

test("B-03 unlock only appends unlocked list, keeps fragments and never auto-replaces loadout", () => {
  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: { frag_eq_qinglongdao: 3, frag_eq_bagua: 3 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    },
  });
  const weapon = unlockDexEntry(catalog, save, "equipment", "eq_qinglongdao");
  assert.equal(weapon.ok, true);
  assert.equal(weapon.code, "ok");
  assert.deepEqual(weapon.unlocked.weapons, ["eq_qinglongdao"]);
  assert.deepEqual(weapon.unlocked.armors, []);
  assert.match(weapon.message, /已加入可用列表/);
  assert.deepEqual(save.unlocked.weapons, []);
  assert.equal(save.fragments.frag_eq_qinglongdao, 3);
  assert.deepEqual(save.loadout.selected_generals, ["gen_guanyu"]);

  const armor = unlockDexEntry(catalog, save, "equipment", "eq_baguapao");
  assert.equal(armor.ok, true);
  assert.deepEqual(armor.unlocked.armors, ["eq_baguapao"]);

  const again = unlockDexEntry(
    catalog,
    { ...save, unlocked: weapon.unlocked },
    "equipment",
    "eq_qinglongdao",
  );
  assert.equal(again.ok, false);
  assert.equal(again.code, "owned");

  const lockedSave = {
    ...save,
    fragments: { ...save.fragments, frag_eq_xuantie: 1 },
  };
  const locked = unlockDexEntry(catalog, lockedSave, "equipment", "eq_xuantiejia");
  assert.equal(locked.ok, false);
  assert.equal(locked.code, "not_unlockable");
  assert.match(locked.message, /1\/2/);

  const ownedGeneral = unlockDexEntry(catalog, save, "general", "gen_guanyu");
  assert.equal(ownedGeneral.ok, false);
  assert.equal(ownedGeneral.code, "owned");

  const missing = unlockDexEntry(catalog, save, "general", "gen_missing");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "not_found");
});

test("B-03 TC-META-02: 15 将均有专属武器与护甲，允许留空且不视为缺失", () => {
  const save = saveLike();
  for (const general of catalog.generals) {
    const entry = getDexEntry(catalog, save, "general", general.id);
    assert.equal(entry.weaponSlot.isEmpty, false, `${general.id} weapon`);
    assert.equal(entry.armorSlot.isEmpty, false, `${general.id} armor`);
    assert.equal(entry.weaponSlot.allowsEmpty, true);
    assert.equal(entry.armorSlot.allowsEmpty, true);
  }
  const zhangfei = getDexEntry(catalog, save, "general", "gen_zhangfei");
  assert.equal(zhangfei.weaponSlot.equipmentName, "丈八蛇矛");
  assert.equal(zhangfei.armorSlot.equipmentName, "虎豹铠");
  const zhugeliang = getDexEntry(catalog, save, "general", "gen_zhugeliang");
  assert.equal(zhugeliang.weaponSlot.equipmentName, "羽扇");
  assert.equal(zhugeliang.armorSlot.equipmentName, "八卦袍");
  assert.equal(zhugeliang.armorSlot.effectText, "减伤：受远程伤害 -20%");

  const zhangfeiDetail = getDexDetail(catalog, save, "general", "gen_zhangfei");
  assert.ok(zhangfeiDetail.lines.includes("对应阵法：蛇矛突阵"));
  assert.ok(zhangfeiDetail.lines.some((line) => line.includes("丈八蛇矛")));
  for (const line of zhangfeiDetail.lines) {
    assert.equal(/缺失|未配置|缺省/.test(line), false);
  }
  const guanyuDetail = getDexDetail(catalog, save, "general", "gen_guanyu");
  assert.equal(guanyuDetail.lines.some((line) => line.startsWith("碎片进度")), false);
  assert.equal(guanyuDetail.fragmentSummary, null);
});

test("B-03 detail shows real fragment counts and overflow, never shows drop probability or fake data", () => {
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_eq_qinglongdao: 2, frag_eq_xuantie: 1 },
  });
  const entries = buildDexEntries(catalog, save);
  const locked = entries.find((entry) => entry.id === "eq_xuantiejia");
  const owned = entries.find((entry) => entry.id === "gen_zhangfei");
  const equipment = entries.find((entry) => entry.id === "eq_qinglongdao");
  const detailLocked = getDexDetail(catalog, save, "equipment", "eq_xuantiejia");
  const detailOwned = getDexDetail(catalog, save, "general", "gen_zhangfei");
  const detailEquipment = getDexDetail(catalog, save, "equipment", "eq_qinglongdao");
  assert.equal(detailLocked.canUnlock, false);
  assert.equal(detailLocked.canGoToLoadout, false);
  assert.match(detailLocked.statusNote, /还需 1 片碎片解锁/);
  assert.ok(detailLocked.lines.includes("碎片进度 1/2"));
  assert.equal(detailOwned.canGoToLoadout, true);
  assert.match(detailOwned.statusNote, /尚未上阵/);
  assert.equal(detailEquipment.canUnlock, true);
  assert.ok(detailEquipment.lines.includes("碎片进度 2/2"));
  assert.ok(detailEquipment.lines.includes("类型 武器 · 归属 关羽"));
  assert.ok(detailEquipment.lines.includes("效果 斩杀：目标HP≤35% 伤害 +25%"));
  assert.ok(
    detailEquipment.lines.some((line) => line.includes(DEX_ALLOW_EMPTY_LABEL)),
  );
  for (const detail of [detailLocked, detailOwned, detailEquipment]) {
    for (const line of [detail.title, ...detail.lines, detail.statusNote]) {
      assert.equal(/概率|权重|XXX|数值待定|示意|碎片说明/.test(line), false);
    }
  }
  assert.equal(locked.fragmentText, "1/2");
  assert.equal(owned.fragmentThreshold, 0);
  assert.equal(equipment.fragmentThreshold, 2);
});

test("B-03 core filters, slot filters, stable unlock-first sort and conditional hints", () => {
  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: {
      frag_eq_qinglongdao: 2,
      frag_eq_zhangba: 1,
      frag_eq_xuantie: 2,
    },
  });
  const allGeneral = buildDexView(catalog, save, "general");
  assert.equal(allGeneral.entries.length, 15);
  assert.equal(allGeneral.entries[0].id, "gen_guanyu");
  assert.match(allGeneral.hintText, /距解锁最近：张飞/);
  assert.deepEqual(
    allGeneral.statusFilters.map((option) => [option.id, option.count, option.selected]),
    [
      ["all", 15, true],
      ["unlockable", 0, false],
      ["locked", 14, false],
      ["owned", 1, false],
    ],
  );

  const equipmentView = buildDexView(catalog, save, "equipment");
  assert.equal(equipmentView.entries.length, 30);
  assert.equal(equipmentView.hintText, "可解锁 2 项 · 点「解锁」或卡片看详情");
  const unlockable = buildDexView(catalog, save, "equipment", {
    statusFilter: "unlockable",
  });
  assert.deepEqual(
    unlockable.entries.map((entry) => entry.id).sort(),
    ["eq_qinglongdao", "eq_xuantiejia"],
  );
  const sorted = buildDexView(catalog, save, "equipment", {
    sortMode: "unlockable-first",
  });
  assert.equal(sorted.entries[0].id, "eq_qinglongdao");
  assert.equal(sorted.entries[1].id, "eq_xuantiejia");
  const armorOnly = buildDexView(catalog, save, "equipment", {
    slotFilter: "armor",
  });
  assert.equal(armorOnly.entries.length, 15);
  assert.equal(armorOnly.entries.every((entry) => entry.slot === "armor"), true);
});

test("B-03 layout, render and hit testing cover the new 15/30 catalog", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    weapons: ["eq_qinglongdao"],
    fragments: { frag_eq_qinglongdao: 2, frag_eq_zhangba: 1 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      },
    },
    progression: {
      general_stars: { gen_guanyu: 2 },
      unit_stars: { unit_daodun: 4, unit_changqiang: 2 },
    },
  });
  const page = createDexPage({ tables, saveStore: store });
  const layout = layoutFor(page);
  const { context, ops } = createRecordingContext();
  drawDex(context, createTheme(), layout);
  const texts = renderedTexts(ops);
  const titleEntry = ops.find(
    (entry) =>
      entry.op === "fillText" &&
      entry.text === DEX_TITLE &&
      entry.textAlign === "center",
  );
  assert.ok(titleEntry, "centered title text is rendered");
  assert.equal(titleEntry.args[1], LOGICAL_WIDTH / 2);
  assert.ok(texts.includes("收集 2/45"));
  assert.ok(texts.includes("武将 1/15"));
  assert.ok(texts.includes("装备 1/30"));
  assert.ok(texts.includes("士兵 9"));
  assert.ok(texts.includes("2★"));
  assert.ok(texts.includes("关羽"));
  assert.ok(texts.includes("张飞"));
  assert.ok(texts.includes("诸葛亮"));
  assert.ok(texts.includes("已拥有"));
  assert.ok(texts.includes("未解锁"));
  assert.equal(layout.tabs.length, 3);
  assert.equal(layout.tabs[0].rect.width, layout.tabs[1].rect.width);
  assert.equal(layout.tabs[0].rect.width, layout.tabs[2].rect.width);
  assert.ok(layout.tabs[0].rect.x + layout.tabs[0].rect.width < layout.tabs[1].rect.x);
  assert.ok(layout.tabs[1].rect.x + layout.tabs[1].rect.width < layout.tabs[2].rect.x);
  assert.equal(
    texts.some((text) => /碎片说明|概率|权重|XXX|数值待定/.test(text)),
    false,
  );

  tapRect(page, layout.tabs[2].rect);
  const equipLayout = layoutFor(page);
  assert.equal(page.getState().tab, "equipment");
  const equipDraw = createRecordingContext();
  drawDex(equipDraw.context, createTheme(), equipLayout);
  const equipTexts = renderedTexts(equipDraw.ops);
  assert.ok(equipTexts.includes("全部"));
  assert.ok(equipTexts.includes("武器"));
  assert.ok(equipTexts.includes("盔甲"));
  assert.ok(equipTexts.includes("武器 · 关羽"));
  assert.ok(equipTexts.includes("已拥有 · 已装备"));

  const hit = hitTestDex(equipLayout, centerOf(equipLayout.tabs[0].rect).x, centerOf(equipLayout.tabs[0].rect).y);
  assert.equal(hit.kind, "tab");
  assert.equal(hit.tab, "general");
  tapRect(page, equipLayout.tabs[0].rect);
  assert.equal(page.getState().tab, "general");
});

test("图鉴士兵 Tab：列表不显示属性值，定位标签与详情属性保持分离", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: {
      general_stars: { gen_guanyu: 3 },
      unit_stars: { unit_daodun: 4, unit_changqiang: 2 },
    },
  });
  const page = createDexPage({
    tables,
    saveStore: store,
    initialTab: "units",
  });
  page.onEnter();
  let state = page.getState();
  assert.equal(state.tab, "units");
  assert.equal(state.view.entries.length, 9);
  assert.equal(state.hintText, "共 9 个兵种 · 点卡片查看属性与特性");
  assert.equal(state.primaryStateId, "SCR03-D04");

  let layout = layoutFor(page);
  assert.equal(layout.filterRow1Rect, null);
  assert.equal(layout.sortButton, null);
  assert.equal(layout.statusFilters.length, 0);
  assert.equal(layout.slotFilters.length, 0);
  assert.equal(layout.totalCellCount, 9);
  assert.ok(layout.maxScroll > 0);
  assert.ok(layout.hintRect.y > layout.tabsRect.y + layout.tabsRect.height);
  assert.ok(layout.gridRect.y > layout.hintRect.y);

  const render = createRecordingContext();
  drawDex(render.context, createTheme(), layout);
  const texts = renderedTexts(render.ops);
  for (const expected of [
    "兵种 9",
    "士兵 9",
    "刀盾兵",
    "4★",
    "长枪兵",
    "2★",
    DEX_UNITS_ACTION_LABEL,
    "前排 · 近战",
  ]) {
    assert.ok(texts.includes(expected), expected);
  }
  assert.equal(
    texts.some((text) => /生命\d|血\d|攻\d|防\d/.test(text)),
    false,
    "unit grid cards must not show attribute values",
  );

  const daodun = layout.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.equal(daodun.progressText, null);
  assert.equal(daodun.subInfoText, "前排 · 近战");
  assert.ok(daodun.starRect);
  assert.ok(daodun.starRect.x >= daodun.rect.x);
  assert.ok(daodun.starRect.x + daodun.starRect.width <= daodun.rect.x + daodun.rect.width);
  assert.ok(daodun.starRect.y >= daodun.rect.y);
  tapRect(page, daodun.rect);
  state = page.getState();
  assert.equal(state.modal?.kind, "unit");
  assert.equal(state.modal?.id, "unit_daodun");
  assert.equal(state.modalStateId, "SCR03-D04");
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().modal, null);

  tapRect(page, layout.tabs[0].rect);
  state = page.getState();
  assert.equal(state.tab, "general");
  layout = layoutFor(page);
  assert.ok(layout.filterRow1Rect);
  assert.equal(layout.sortButton?.label, "默认顺序");
  const generalRender = createRecordingContext();
  drawDex(generalRender.context, createTheme(), layout);
  assert.ok(renderedTexts(generalRender.ops).includes("3★"));

  tapRect(page, layout.tabs[1].rect);
  assert.equal(page.getState().tab, "units");
  layout = layoutFor(page);
  const beforeY = layout.cells.find(
    (cell) => cell.entry.id === "unit_daodun",
  ).rect.y;
  const x = layout.gridRect.x + layout.gridRect.width / 2;
  const y = layout.gridRect.y + 160;
  touch(page, "start", x, y);
  touch(page, "move", x, y - 220);
  touch(page, "end", x, y - 220);
  layout = layoutFor(page);
  assert.ok(layout.scrollOffset > 0);
  const afterY = layout.cells.find(
    (cell) => cell.entry.id === "unit_daodun",
  ).rect.y;
  assert.ok(afterY < beforeY);

  const preferences = {
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  };
  const largeTheme = createTheme(preferences);
  const largePage = createDexPage({
    tables,
    saveStore: store,
    initialTab: "units",
    preferences,
  });
  largePage.onEnter();
  const largeLayout = layoutFor(largePage, largeTheme);
  assert.equal(largeLayout.tabs.length, 3);
  for (let index = 1; index < largeLayout.tabs.length; index += 1) {
    const previous = largeLayout.tabs[index - 1].rect;
    assert.ok(previous.x + previous.width < largeLayout.tabs[index].rect.x);
  }
  assert.ok(largeLayout.cells.length > 0);
  for (const cell of largeLayout.cells) {
    assert.ok(cell.starRect);
    assert.ok(cell.starRect.x >= cell.rect.x);
    assert.ok(cell.starRect.x + cell.starRect.width <= cell.rect.x + cell.rect.width);
  }
  const largeRender = createRecordingContext();
  drawDex(largeRender.context, largeTheme, largeLayout);
  const largeTexts = renderedTexts(largeRender.ops);
  assert.ok(largeTexts.includes("4★"));
  assert.ok(largeTexts.includes("前排 · 近战"));
  assert.equal(
    largeTexts.some((text) => /生命\d|血\d|攻\d|防\d/.test(text)),
    false,
    "large-text unit grid cards also hide attribute values",
  );
});

test("UI-01 detail drawer groups general and unit facts into scannable cards", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: { frag_eq_qinglongdao: 2, frag_eq_xuantie: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      },
    },
    progression: {
      tokens: 80,
      general_stars: { gen_guanyu: 3 },
      unit_stars: { unit_daodun: 4 },
    },
  });
  const page = createDexPage({
    tables,
    saveStore: store,
    initialTab: "units",
  });
  page.onEnter();

  let grid = layoutFor(page);
  const unitCard = grid.cells.find(
    (cell) => cell.entry.id === "unit_daodun",
  );
  assert.ok(unitCard);
  tapRect(page, unitCard.rect);
  const unitLayout = detailLayoutFor(page, store);
  const unit = unitLayout.structured;
  assert.ok(unit);
  assert.equal(unit.kind, "unit");
  assert.equal(unitLayout.infoLines.length, 0);
  assert.equal(unit.starBanner?.text, "星级：4★ / 5★");
  assert.deepEqual(
    unit.metrics.map((metric) => [metric.label, metric.value]),
    [
      ["生命", "120"],
      ["攻击", "8"],
      ["防御", "40"],
      ["射程", "1 格"],
      ["攻速", "1 秒/次"],
      ["移速", "40"],
      ["粮耗", "1"],
      ["攻墙系数", "100%"],
    ],
  );
  assert.equal(unit.metrics.length, 8);
  for (const metric of unit.metrics) {
    assert.equal(metric.rect.height, 88);
    assert.ok(metric.rect.x >= 28);
    assert.ok(metric.rect.x + metric.rect.width <= LOGICAL_WIDTH - 28);
  }
  assert.equal(unit.tagSection?.title, "定位与标签");
  assert.deepEqual(
    unit.tagSection?.chips.map((chip) => chip.label),
    ["前排", "近战"],
  );
  assert.deepEqual(
    unit.callouts.map((callout) => callout.id),
    ["trait"],
  );
  const trait = unit.callouts[0];
  assert.equal(trait.label, "兵种特性");
  assert.equal(trait.title, "盾防");
  assert.ok(trait.bodyLines.join("").includes("受到远程单位伤害 -20%"));
  assert.ok(unit.statusRect);
  assert.deepEqual(unitLayout.statusLines, ["只读兵种资料"]);
  assert.equal(unitLayout.statusFontSize, createTheme().typography.caption);

  const unitTexts = renderedTexts(renderPage(page).ops);
  for (const expected of [
    "星级：4★ / 5★",
    "生命",
    "120",
    "攻墙系数",
    "100%",
    "定位与标签",
    "兵种特性",
    "盾防",
    "受到远程单位伤害 -20%",
    "只读兵种资料",
  ]) {
    assert.ok(unitTexts.includes(expected), expected);
  }

  assert.equal(page.handleBack(), true);
  grid = layoutFor(page);
  tapRect(page, grid.tabs[0].rect);
  grid = layoutFor(page);
  const generalCard = grid.cells.find(
    (cell) => cell.entry.id === "gen_guanyu",
  );
  assert.ok(generalCard);
  tapRect(page, generalCard.rect);
  const generalLayout = detailLayoutFor(page, store);
  const general = generalLayout.structured;
  assert.ok(general);
  assert.equal(general.kind, "general");
  assert.equal(generalLayout.infoLines.length, 0);
  assert.equal(general.starBanner?.text, "星级：3★ / 5★");
  assert.deepEqual(
    general.metrics.map((metric) => [metric.label, metric.value]),
    [
      ["生命", "260"],
      ["攻击", "30"],
      ["防御", "45"],
      ["兵力", "4"],
    ],
  );
  assert.equal(general.tagSection?.title, "姓名配方 · 阵营：蜀");
  assert.deepEqual(
    general.tagSection?.chips.map((chip) => chip.label),
    ["关", "羽"],
  );
  assert.deepEqual(
    general.callouts.map((callout) => callout.id),
    ["formation", "weapon", "armor"],
  );
  const formation = general.callouts[0];
  assert.equal(formation.label, "领阵阵法");
  assert.equal(formation.title, "青龙偃月阵");
  assert.deepEqual(formation.bodyLines, [
    "前排生命上限 +30%；后排弓兵攻击 +30%",
    "成阵光环：全体生命上限 +10%",
  ]);
  const weapon = general.callouts[1];
  const armor = general.callouts[2];
  assert.equal(weapon.label, "武器");
  assert.equal(weapon.title, "青龙偃月刀");
  assert.ok(weapon.bodyLines.join("").includes("斩杀：目标HP≤35% 伤害 +25%"));
  assert.equal(armor.label, "盔甲");
  assert.equal(armor.title, "玄铁甲");
  assert.ok(armor.bodyLines.join("").includes("不屈：首次致命保留 1 HP"));
  assert.equal(weapon.rect.y, armor.rect.y);
  assert.equal(weapon.rect.width, armor.rect.width);
  assert.ok(weapon.rect.x + weapon.rect.width < armor.rect.x);
  assert.ok(general.statusRect);
  assert.deepEqual(generalLayout.statusLines, ["已拥有 · 已在阵容"]);

  const generalTexts = renderedTexts(renderPage(page).ops);
  for (const expected of [
    "星级：3★ / 5★",
    "生命",
    "260",
    "姓名配方 · 阵营：蜀",
    "领阵阵法",
    "青龙偃月阵",
    "前排生命上限 +30%；后排弓兵攻击 +30%",
    "成阵光环：全体生命上限 +10%",
    "青龙偃月刀",
    "玄铁甲",
    "已拥有 · 已在阵容",
  ]) {
    assert.ok(generalTexts.includes(expected), expected);
  }
});

test("UI-01 structured detail fits large text, high contrast and scrolls", () => {
  const preferences = {
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  };
  const theme = createTheme(preferences);
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: {
      tokens: 80,
      general_stars: { gen_guanyu: 3 },
      unit_stars: { unit_daodun: 4 },
    },
  });
  const page = createDexPage({
    tables,
    saveStore: store,
    initialTab: "units",
    preferences,
  });
  page.onEnter();
  const grid = layoutFor(page, theme);
  const card = grid.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.ok(card);
  tapRect(page, card.rect);
  let layout = detailLayoutFor(page, store, theme);
  const structured = layout.structured;
  assert.ok(structured);
  assert.equal(structured.metrics.length, 8);
  for (const metric of structured.metrics) {
    assert.ok(metric.rect.x >= 28);
    assert.ok(metric.rect.x + metric.rect.width <= LOGICAL_WIDTH - 28);
    assert.ok(metric.rect.height > 88);
    assert.ok(
      metric.rect.height >=
        8 +
          lineHeightFor(theme, theme.typography.caption) +
          2 +
          lineHeightFor(theme, theme.typography.body) +
          8,
    );
  }
  const row1 = structured.metrics.slice(0, 4);
  const row2 = structured.metrics.slice(4);
  for (let index = 1; index < row1.length; index += 1) {
    assert.ok(
      row1[index - 1].rect.x + row1[index - 1].rect.width <
        row1[index].rect.x,
    );
  }
  assert.ok(row2.every((metric) => metric.rect.y > row1[0].rect.y));
  assert.ok(row2.every((metric) => metric.rect.y > row1[3].rect.y));

  const trait = structured.callouts.find((callout) => callout.id === "trait");
  assert.ok(trait);
  assert.ok(trait.rect.x >= 28);
  assert.ok(trait.rect.x + trait.rect.width <= LOGICAL_WIDTH - 28);
  assert.ok(trait.bodyLines.join("").includes("受到远程单位伤害 -20%"));
  assert.ok(structured.statusRect);
  assert.ok(structured.statusRect.y > trait.rect.y + trait.rect.height);
  assert.ok(layout.contentHeight > layout.viewportRect.height);
  assert.ok(layout.maxScroll > 0);

  const largeTexts = renderedTexts(renderPage(page).ops);
  for (const expected of [
    "星级：4★ / 5★",
    "攻墙系数",
    "100%",
    "定位与标签",
    "兵种特性",
    "盾防",
    "受到远程单位伤害 -20%",
  ]) {
    assert.ok(largeTexts.includes(expected), expected);
  }

  const viewport = layout.viewportRect;
  const startY = viewport.y + viewport.height / 2;
  touch(page, "start", LOGICAL_WIDTH / 2, startY);
  touch(page, "move", LOGICAL_WIDTH / 2, startY - 120);
  touch(page, "end", LOGICAL_WIDTH / 2, startY - 120);
  assert.ok(page.getState().detailScrollOffset > 0);
  layout = detailLayoutFor(page, store, theme);
  assert.ok(layout.structured?.statusRect);
});

test("B-03 page unlock success and failure keep state and never auto-replace loadout", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_eq_qinglongdao: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    },
  });
  const page = createDexPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  tapRect(page, layout.tabs[2].rect);
  layout = layoutFor(page);
  const cell = layout.cells.find((entry) => entry.entry.id === "eq_qinglongdao");
  assert.ok(cell);
  tapRect(page, cell.rect);
  const state = page.getState();
  assert.equal(state.modal?.type, "detail");
  assert.equal(state.modal.kind, "equipment");
  assert.equal(state.modal.id, "eq_qinglongdao");
  assert.equal(page.handleBack(), true);
  assert.equal(page.hasModalOpen(), false);
  assert.deepEqual(saveOf(store).loadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(saveOf(store).unlocked.weapons, []);
});


test("B-03 图鉴网格可上下拖动滚动并更新可见卡片", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
  });
  const page = createDexPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  assert.ok(layout.maxScroll > 0);
  const beforeCells = layout.cells.map((cell) => cell.entry.id);
  const x = layout.gridRect.x + layout.gridRect.width / 2;
  const y = layout.gridRect.y + 160;
  page.onInput({
    type: "start",
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
  page.onInput({
    type: "move",
    x,
    y: y - 320,
    screenX: x,
    screenY: y - 320,
    pointerId: 1,
    timestamp: 100,
    durationMs: 100,
  });
  page.onInput({
    type: "end",
    x,
    y: y - 320,
    screenX: x,
    screenY: y - 320,
    pointerId: 1,
    timestamp: 200,
    durationMs: 200,
  });
  assert.ok(page.getState().scrollOffset > 0);
  layout = layoutFor(page);
  assert.notDeepEqual(
    layout.cells.map((cell) => cell.entry.id),
    beforeCells,
  );
});

test("G-03 dex detail exposes current/next bonus, currency balance and max/config guards", () => {
  const ready = saveLike({
    fragments: { frag_guanyu: 80 },
    progression: {
      tokens: 80,
      general_stars: { gen_guanyu: 1 },
      unit_stars: { unit_daodun: 4 },
    },
  });
  const generalDetail = getDexDetail(catalog, ready, "general", "gen_guanyu");
  assert.ok(generalDetail?.upgrade);
  assert.equal(generalDetail.upgrade.status, "ready");
  assert.equal(generalDetail.upgrade.currency, "general_fragments");
  assert.equal(generalDetail.upgrade.currencyLabel, "关羽碎片");
  assert.equal(generalDetail.upgrade.fragmentId, "frag_guanyu");
  assert.equal(generalDetail.upgrade.currentStar, 1);
  assert.equal(generalDetail.upgrade.maxStar, 5);
  assert.equal(generalDetail.upgrade.currentHpPct, 4);
  assert.equal(generalDetail.upgrade.currentAttackPct, 4);
  assert.equal(generalDetail.upgrade.nextHpPct, 8);
  assert.equal(generalDetail.upgrade.nextAttackPct, 8);
  assert.equal(generalDetail.upgrade.upgradeCost, 10);
  assert.equal(generalDetail.upgrade.balance, 80);
  assert.equal(generalDetail.upgrade.canUpgrade, true);

  const unitDetail = getDexDetail(catalog, ready, "unit", "unit_daodun");
  assert.ok(unitDetail?.upgrade);
  assert.equal(unitDetail.upgrade.status, "ready");
  assert.equal(unitDetail.upgrade.currency, "tokens");
  assert.equal(unitDetail.upgrade.currencyLabel, "兵符");
  assert.equal(unitDetail.upgrade.balance, 80);
  assert.equal(unitDetail.upgrade.currentHpPct, 16);
  assert.equal(unitDetail.upgrade.nextHpPct, 20);
  assert.equal(unitDetail.upgrade.upgradeCost, 60);

  const maxed = getDexDetail(
    catalog,
    saveLike({
      fragments: { frag_guanyu: 200 },
      progression: { tokens: 200, general_stars: { gen_guanyu: 5 } },
    }),
    "general",
    "gen_guanyu",
  );
  assert.equal(maxed?.upgrade?.status, "max_star");
  assert.equal(maxed?.upgrade?.balance, 200);
  assert.equal(maxed?.upgrade?.upgradeCost, null);
  assert.equal(maxed?.upgrade?.nextHpPct, null);

  const invalid = getDexDetail(
    catalog,
    saveLike({
      fragments: { frag_guanyu: 20 },
      progression: { tokens: 20, general_stars: { gen_guanyu: 99 } },
    }),
    "general",
    "gen_guanyu",
  );
  assert.equal(invalid?.upgrade?.status, "invalid_star");

  const brokenCatalog = createDexCatalog({
    ...tables,
    general_progression: tables.general_progression.slice(0, 5),
  });
  const broken = getDexDetail(
    brokenCatalog,
    saveLike({ fragments: { frag_guanyu: 20 }, progression: { tokens: 20 } }),
    "general",
    "gen_guanyu",
  );
  assert.equal(broken?.upgrade?.status, "config_not_ready");
  assert.equal(broken?.upgrade?.canUpgrade, false);
});

test("G-03 unit detail inline confirm/cancel/outside-cancel upgrades and refreshes cards", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: { tokens: 80, unit_stars: { unit_daodun: 4 } },
  });
  const page = createDexPage({ tables, saveStore: store, initialTab: "units" });
  page.onEnter();
  const grid = layoutFor(page);
  const card = grid.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.ok(card);
  tapRect(page, card.rect);
  assert.equal(page.getState().modal?.kind, "unit");

  let found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  assert.ok(found.rect.height >= 88);
  assert.equal(found.layout.upgradeMessageLines.length, 0);
  assert.equal(
    found.layout.upgradeLines.some((line) => /HP|ATK|点击升星后需二次确认/.test(line)),
    false,
  );
  assert.ok(
    found.layout.upgradeLines.some((line) =>
      line.includes("当前加成：生命 +16% · 攻击 +16%"),
    ),
  );
  assert.ok(
    found.layout.upgradeLines.some((line) =>
      line.includes("下一星加成：生命 +20% · 攻击 +20%"),
    ),
  );
  assert.ok(
    found.layout.upgradeLines.some((line) =>
      line.includes("升星消耗：60 兵符 · 当前余额 80"),
    ),
  );
  tapRect(page, found.rect);
  let state = page.getState();
  assert.equal(state.starUpgrade?.mode, "confirm");
  assert.equal(state.starUpgrade?.expectedStar, 4);
  assert.equal(state.starUpgrade?.cost, 60);
  assert.equal(state.lastNotice, null);
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 4);
  assert.equal(store.getState().save.progression.tokens, 80);

  let detailLayout = detailLayoutFor(page, store);
  assert.ok(detailLayout.upgradeConfirmRect);
  assert.ok(detailLayout.upgradeCancelRect);
  assert.equal(detailLayout.upgradeConfirmRect.height, 88);
  assert.equal(detailLayout.upgradeCancelRect.height, 88);
  assert.equal(detailLayout.upgradeMessageLines.length, 0);
  assert.ok(detailLayout.upgradeConfirmLabel?.includes("确认升星 · 消耗 60 兵符"));

  tapRect(page, detailLayout.upgradeCancelRect);
  state = page.getState();
  assert.equal(state.starUpgrade, null);
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 4);

  found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  tapRect(page, found.rect);
  detailLayout = detailLayoutFor(page, store);
  assert.equal(page.getState().starUpgrade?.mode, "confirm");
  touch(
    page,
    "tap",
    detailLayout.panelRect.x + 8,
    detailLayout.viewportRect.y + detailLayout.viewportRect.height / 2,
  );
  assert.equal(page.getState().starUpgrade, null);
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 4);

  found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  tapRect(page, found.rect);
  const confirm = ensureDetailRectVisible(page, store, (layout) => layout.upgradeConfirmRect);
  tapRect(page, confirm.rect);
  state = page.getState();
  assert.equal(state.starUpgrade?.mode, "success");
  assert.ok(state.starUpgrade?.message.includes("升星成功"));
  assert.equal(state.lastNotice, null);
  assert.equal(store.getState().save.progression.unit_stars.unit_daodun, 5);
  assert.equal(store.getState().save.progression.tokens, 20);
  const refreshed = state.view.entries.find((entry) => entry.id === "unit_daodun");
  assert.equal(refreshed?.star, 5);
  assert.equal(refreshed?.starText, "5★");
  detailLayout = detailLayoutFor(page, store);
  assert.equal(detailLayout.upgrade?.status, "max_star");
  assert.equal(detailLayout.upgradeButtonRect, null);
  assert.ok(
    detailLayout.upgradeLines.some((line) => line.includes("下一星加成：已满星")),
  );
});

test("G-03 general fragments upgrade; insufficient and write failure keep save unchanged", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_guanyu: 20 },
    progression: { tokens: 20, general_stars: { gen_guanyu: 0 } },
  });
  const page = createDexPage({ tables, saveStore: store });
  page.onEnter();
  let grid = layoutFor(page);
  let card = grid.cells.find((cell) => cell.entry.id === "gen_guanyu");
  assert.ok(card);
  tapRect(page, card.rect);
  let found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  assert.equal(found.layout.upgrade?.currencyLabel, "关羽碎片");
  assert.ok(
    found.layout.upgradeLines.some((line) =>
      line.includes("升星消耗：4 关羽碎片 · 当前余额 20"),
    ),
  );
  tapRect(page, found.rect);
  let confirm = ensureDetailRectVisible(page, store, (layout) => layout.upgradeConfirmRect);
  assert.ok(confirm.layout.upgradeConfirmLabel?.includes("确认升星 · 消耗 4 关羽碎片"));
  tapRect(page, confirm.rect);
  assert.equal(store.getState().save.progression.general_stars.gen_guanyu, 1);
  assert.equal(store.getState().save.fragments.frag_guanyu, 16);
  assert.equal(store.getState().save.progression.tokens, 20);

  found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  tapRect(page, found.rect);
  confirm = ensureDetailRectVisible(page, store, (layout) => layout.upgradeConfirmRect);
  tapRect(page, confirm.rect);
  assert.equal(store.getState().save.progression.general_stars.gen_guanyu, 2);
  assert.equal(store.getState().save.fragments.frag_guanyu, 6);
  assert.equal(store.getState().save.progression.tokens, 20);

  found = ensureDetailRectVisible(page, store, (layout) => layout.upgradeButtonRect);
  tapRect(page, found.rect);
  assert.equal(page.getState().starUpgrade?.mode, "insufficient");
  assert.ok(page.getState().starUpgrade?.message.includes("关羽碎片不足，还差 14"));
  const insufficientLayout = detailLayoutFor(page, store);
  assert.equal(insufficientLayout.upgradeButtonRect, null);
  assert.ok(
    insufficientLayout.upgradeMessageLines.some((line) =>
      line.includes("关羽碎片不足，还差 14"),
    ),
  );
  assert.equal(store.getState().save.progression.general_stars.gen_guanyu, 2);
  assert.equal(store.getState().save.fragments.frag_guanyu, 6);
  assert.equal(store.getState().save.progression.tokens, 20);

  const failure = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: { tokens: 20, unit_stars: { unit_daodun: 0 } },
  });
  const failPage = createDexPage({
    tables,
    saveStore: failure.store,
    initialTab: "units",
  });
  failPage.onEnter();
  grid = layoutFor(failPage);
  card = grid.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.ok(card);
  tapRect(failPage, card.rect);
  found = ensureDetailRectVisible(
    failPage,
    failure.store,
    (layout) => layout.upgradeButtonRect,
  );
  tapRect(failPage, found.rect);
  confirm = ensureDetailRectVisible(
    failPage,
    failure.store,
    (layout) => layout.upgradeConfirmRect,
  );
  const generation = failure.store.getState().generation;
  const before = JSON.stringify(failure.store.getState().save);
  failure.fake.failNext("storage.setItem", "failed", "quota");
  tapRect(failPage, confirm.rect);
  const failedState = failPage.getState();
  assert.equal(failedState.starUpgrade?.mode, "failure");
  assert.ok(failedState.starUpgrade?.message.includes("升星失败"));
  assert.equal(failure.store.getState().generation, generation);
  assert.equal(JSON.stringify(failure.store.getState().save), before);
  assert.equal(failedState.view.entries.find((entry) => entry.id === "unit_daodun")?.star, 0);
});

test("G-03 upgrade block stays disabled for invalid config and fits large text", () => {
  const brokenTables = {
    ...tables,
    unit_progression: tables.unit_progression.slice(0, 5),
  };
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: { tokens: 50, unit_stars: { unit_daodun: 4 } },
  });
  const brokenPage = createDexPage({
    tables: brokenTables,
    saveStore: store,
    initialTab: "units",
  });
  brokenPage.onEnter();
  const brokenGrid = layoutFor(brokenPage);
  const brokenCard = brokenGrid.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.ok(brokenCard);
  tapRect(brokenPage, brokenCard.rect);
  const brokenLayout = detailLayoutFor(brokenPage, store);
  assert.equal(brokenLayout.upgrade?.status, "config_not_ready");
  assert.equal(brokenLayout.upgradeButtonRect, null);
  assert.ok(
    brokenLayout.upgradeLines.some((line) => line.includes("配置未就绪")),
  );

  const preferences = {
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  };
  const largeTheme = createTheme(preferences);
  const large = createStoreWithSave({
    generals: ["gen_guanyu"],
    progression: { tokens: 100, unit_stars: { unit_daodun: 3 } },
  });
  const page = createDexPage({
    tables,
    saveStore: large.store,
    initialTab: "units",
    preferences,
  });
  page.onEnter();
  const grid = layoutFor(page, largeTheme);
  const card = grid.cells.find((cell) => cell.entry.id === "unit_daodun");
  assert.ok(card);
  tapRect(page, card.rect);
  const found = ensureDetailRectVisible(
    page,
    large.store,
    (layout) => layout.upgradeButtonRect,
    largeTheme,
  );
  assert.ok(found.layout.upgradeBlockRect);
  assert.ok(found.rect.height >= 88);
  assert.ok(found.layout.upgradeBlockRect.width <= LOGICAL_WIDTH - 56);
  tapRect(page, found.rect);
  const confirm = ensureDetailRectVisible(
    page,
    large.store,
    (layout) => layout.upgradeConfirmRect,
    largeTheme,
  );
  assert.ok(confirm.rect.height >= 88);
  assert.ok(confirm.layout.upgradeCancelRect?.height >= 88);
  assert.equal(confirm.layout.upgradeMessageLines.length, 0);
  assert.equal(
    confirm.layout.upgradeLines.some((line) => /HP|ATK|点击升星后需二次确认/.test(line)),
    false,
  );
  assert.equal(page.getState().lastNotice, null);
  assert.equal(page.getState().feedback, null);
});
