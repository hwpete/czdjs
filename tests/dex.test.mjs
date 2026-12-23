import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEX_ALLOW_EMPTY_LABEL,
  DEX_EMPTY_TEXT,
  DEX_STATE_LABELS,
  DEX_TABS,
  buildDexEntries,
  buildDexView,
  createDexCatalog,
  getDexDetail,
  getDexEntry,
  resolveDexState,
  unlockDexEntry,
} from "../src/core/dex/index.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  DEX_NAV_ITEMS,
  DEX_PAGE_ID,
  DEX_TITLE,
  computeDexDetailLayout,
  computeDexLayout,
  createDexPage,
  drawDex,
  hitTestDex,
  openDexPage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { computeConfirmLayout } from "../src/view/ui/modal.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import { createApp } from "../src/app/index.ts";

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
  const store = createSaveStore(fake, { configVersion: "2.0.1" });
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
      };
    }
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

function touch(page, type, x, y) {
  return page.onInput({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
}

function layoutFor(page, theme = createTheme()) {
  const state = page.getState();
  return computeDexLayout(theme, {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    view: state.view,
  });
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function tapRect(page, rect) {
  const point = centerOf(rect);
  return touch(page, "tap", point.x, point.y);
}

function confirmLayoutFor(entry) {
  return computeConfirmLayout(createTheme(), {
    title: `解锁${entry.name}？`,
    message: `消耗碎片 ${entry.fragmentText} 解锁${entry.name}。解锁后加入可用列表，不自动替换当前阵容或装备。`,
  });
}

test("B-03 catalog reads frozen config: two tabs, thresholds from drops_unlocks, slot ownership", () => {
  assert.equal(DEX_TABS.length, 2);
  assert.deepEqual(
    DEX_TABS.map((tab) => [tab.id, tab.label]),
    [
      ["general", "武将"],
      ["equipment", "装备"],
    ],
  );
  assert.deepEqual(
    catalog.generals.map((general) => general.name),
    ["关羽", "张飞", "诸葛亮"],
  );
  assert.deepEqual(
    catalog.equipment.map((item) => item.name),
    ["青龙偃月刀", "丈八蛇矛", "玄铁甲", "八卦袍"],
  );
  assert.equal(catalog.getFragmentThreshold("frag_guanyu"), 0);
  assert.equal(catalog.getFragmentThreshold("frag_zhangfei"), 3);
  assert.equal(catalog.getFragmentThreshold("frag_zhugeliang"), 5);
  assert.equal(catalog.getFragmentThreshold("frag_eq_qinglongdao"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_zhangba"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_xuantie"), 2);
  assert.equal(catalog.getFragmentThreshold("frag_eq_bagua"), 3);
  assert.equal(catalog.getFragmentThreshold("frag_missing"), null);

  const view = buildDexView(catalog, saveLike(), "general");
  assert.equal(view.tabs.length, 2);
  assert.deepEqual(
    view.tabs.map((tab) => [tab.id, tab.label, tab.count]),
    [
      ["general", "武将", 3],
      ["equipment", "装备", 4],
    ],
  );
  assert.equal(view.entries.length, 3);
  assert.deepEqual(view.collectionText, "收集 1/7");

  const equipmentView = buildDexView(catalog, saveLike(), "equipment");
  assert.equal(equipmentView.entries.length, 4);
  const qinglong = equipmentView.entries.find(
    (entry) => entry.id === "eq_qinglongdao",
  );
  assert.equal(qinglong.kind, "equipment");
  assert.equal(qinglong.slotLabel, "武器");
  assert.equal(qinglong.ownerGeneralName, "关羽");
  assert.equal(qinglong.effectText, "攻击 +10%");
  assert.equal(qinglong.fragmentThreshold, 2);
});

test("B-03 three states, fragment progress and extra fragments come from config/save", () => {
  assert.equal(resolveDexState(false, 0, 3), "locked");
  assert.equal(resolveDexState(false, 2, 3), "locked");
  assert.equal(resolveDexState(false, 3, 3), "unlockable");
  assert.equal(resolveDexState(true, 0, 3), "owned");
  assert.equal(resolveDexState(false, 5, 0), "locked");

  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: {
      frag_zhangfei: 5,
      frag_zhugeliang: 2,
      frag_eq_qinglongdao: 2,
      frag_eq_zhangba: 2,
      frag_eq_xuantie: 1,
      frag_eq_bagua: 4,
    },
  });
  const entries = buildDexEntries(catalog, save);
  const guanyu = entries.find((entry) => entry.id === "gen_guanyu");
  const zhangfei = entries.find((entry) => entry.id === "gen_zhangfei");
  const zhugeliang = entries.find((entry) => entry.id === "gen_zhugeliang");
  const qinglong = entries.find((entry) => entry.id === "eq_qinglongdao");
  const xuantie = entries.find((entry) => entry.id === "eq_xuantiejia");
  const bagua = entries.find((entry) => entry.id === "eq_baguapao");
  assert.equal(guanyu.state, "owned");
  assert.equal(guanyu.stateLabel, DEX_STATE_LABELS.owned);
  assert.equal(zhangfei.state, "unlockable");
  assert.equal(zhangfei.fragmentText, "3/3");
  assert.equal(zhangfei.fragmentCurrent, 5);
  assert.equal(zhangfei.fragmentOverflow, 2);
  assert.equal(zhangfei.fragmentProgress, 1);
  assert.equal(zhugeliang.state, "locked");
  assert.equal(zhugeliang.fragmentText, "2/5");
  assert.equal(zhugeliang.fragmentProgress, 0.4);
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
  assert.equal(view.collectionTotal, 7);
  assert.equal(view.collectionText, "收集 1/7");
  assert.equal(view.primaryStateId, "SCR03-D02");
  assert.deepEqual(
    ["SCR03-D01", "SCR03-D02", "SCR03-D03", "SCR03-D04"].filter((id) =>
      view.stateIds.includes(id),
    ),
    ["SCR03-D01", "SCR03-D02", "SCR03-D03", "SCR03-D04"],
  );
  assert.equal(view.stateIds.includes("SCR03-D06"), false);
  assert.equal(view.hintText, "碎片已满的武将可点击解锁");
  assert.equal(buildDexView(catalog, save, "equipment").hintText, "碎片已满的装备可点击解锁");
});

test("B-03 unlock only appends unlocked list, keeps fragments and never auto-replaces loadout", () => {
  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: { frag_zhangfei: 4, frag_zhugeliang: 5, frag_eq_qinglongdao: 3 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    },
  });
  const result = unlockDexEntry(catalog, save, "general", "gen_zhangfei");
  assert.equal(result.ok, true);
  assert.equal(result.code, "ok");
  assert.deepEqual(result.unlocked.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.deepEqual(result.unlocked.weapons, []);
  assert.deepEqual(result.unlocked.armors, []);
  assert.match(result.message, /已加入可用列表/);
  // Input save is untouched; fragments stay at 4; loadout is not modified here.
  assert.deepEqual(save.unlocked.generals, ["gen_guanyu"]);
  assert.equal(save.fragments.frag_zhangfei, 4);
  assert.deepEqual(save.loadout.selected_generals, ["gen_guanyu"]);

  const weapon = unlockDexEntry(catalog, save, "equipment", "eq_qinglongdao");
  assert.equal(weapon.ok, true);
  assert.deepEqual(weapon.unlocked.weapons, ["eq_qinglongdao"]);
  assert.deepEqual(weapon.unlocked.armors, []);

  const armorSave = saveLike({
    fragments: { frag_eq_bagua: 3 },
  });
  const armor = unlockDexEntry(catalog, armorSave, "equipment", "eq_baguapao");
  assert.equal(armor.ok, true);
  assert.deepEqual(armor.unlocked.armors, ["eq_baguapao"]);

  const again = unlockDexEntry(
    catalog,
    { ...save, unlocked: result.unlocked },
    "general",
    "gen_zhangfei",
  );
  assert.equal(again.ok, false);
  assert.equal(again.code, "owned");

  const lockedSave = {
    ...save,
    fragments: { ...save.fragments, frag_zhugeliang: 4 },
  };
  const locked = unlockDexEntry(catalog, lockedSave, "general", "gen_zhugeliang");
  assert.equal(locked.ok, false);
  assert.equal(locked.code, "not_unlockable");
  assert.match(locked.message, /4\/5/);

  const missing = unlockDexEntry(catalog, save, "general", "gen_missing");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "not_found");
});

test("B-03 TC-META-02: 张飞无甲、诸葛亮无武器显示为允许留空，不视为缺失", () => {
  const save = saveLike();
  const zhangfei = getDexEntry(catalog, save, "general", "gen_zhangfei");
  const zhugeliang = getDexEntry(catalog, save, "general", "gen_zhugeliang");
  assert.equal(zhangfei.weaponSlot.equipmentName, "丈八蛇矛");
  assert.equal(zhangfei.weaponSlot.isEmpty, false);
  assert.equal(zhangfei.armorSlot.isEmpty, true);
  assert.equal(zhangfei.armorSlot.equipmentName, DEX_ALLOW_EMPTY_LABEL);
  assert.equal(zhangfei.armorSlot.allowsEmpty, true);
  assert.equal(zhugeliang.weaponSlot.isEmpty, true);
  assert.equal(zhugeliang.weaponSlot.equipmentName, DEX_ALLOW_EMPTY_LABEL);
  assert.equal(zhugeliang.weaponSlot.allowsEmpty, true);
  assert.equal(zhugeliang.armorSlot.isEmpty, false);
  assert.equal(zhugeliang.armorSlot.equipmentName, "八卦袍");
  assert.equal(zhugeliang.armorSlot.effectText, "生命上限 +10%");

  const zhangfeiDetail = getDexDetail(catalog, save, "general", "gen_zhangfei");
  const zhugeliangDetail = getDexDetail(catalog, save, "general", "gen_zhugeliang");
  assert.ok(zhangfeiDetail.lines.some((line) => line === `盔甲 ${DEX_ALLOW_EMPTY_LABEL}`));
  assert.ok(zhugeliangDetail.lines.some((line) => line === `武器 ${DEX_ALLOW_EMPTY_LABEL}`));
  for (const line of [...zhangfeiDetail.lines, ...zhugeliangDetail.lines]) {
    assert.equal(/缺失|未配置|缺省/.test(line), false);
  }
  assert.ok(zhangfeiDetail.lines.includes("姓名配方 张 飞"));
  assert.ok(zhangfeiDetail.lines.includes("对应阵法 蛇矛突阵"));
  assert.ok(zhangfeiDetail.lines.includes("武器 丈八蛇矛（攻击 +12%）"));
});

test("B-03 detail/footer never shows drop probability or fake data", () => {
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhugeliang: 2, frag_eq_qinglongdao: 2 },
  });
  const entries = buildDexEntries(catalog, save);
  const locked = entries.find((entry) => entry.id === "gen_zhugeliang");
  const owned = entries.find((entry) => entry.id === "gen_zhangfei");
  const equipment = entries.find((entry) => entry.id === "eq_qinglongdao");
  const detailLocked = getDexDetail(catalog, save, "general", "gen_zhugeliang");
  const detailOwned = getDexDetail(catalog, save, "general", "gen_zhangfei");
  const detailEquipment = getDexDetail(catalog, save, "equipment", "eq_qinglongdao");
  assert.equal(detailLocked.canUnlock, false);
  assert.equal(detailLocked.canGoToLoadout, false);
  assert.match(detailLocked.statusNote, /还需 3 片碎片解锁/);
  assert.equal(detailOwned.canGoToLoadout, true);
  assert.match(detailOwned.statusNote, /尚未上阵/);
  assert.equal(detailEquipment.canUnlock, true);
  assert.ok(detailEquipment.lines.includes("类型 武器 · 归属 关羽"));
  assert.ok(detailEquipment.lines.includes("效果 攻击 +10%"));
  assert.ok(detailEquipment.lines.some((line) => line.includes(DEX_ALLOW_EMPTY_LABEL)));
  for (const detail of [detailLocked, detailOwned, detailEquipment]) {
    for (const line of [detail.title, ...detail.lines, detail.statusNote]) {
      assert.equal(/概率|权重|XXX|数值待定|示意|碎片说明/.test(line), false);
    }
  }
  assert.equal(locked.fragmentText, "2/5");
  assert.equal(owned.fragmentThreshold, 3);
  assert.equal(equipment.fragmentThreshold, 2);
});

test("B-03 state SCR03-D05: all unlocked or empty pool keeps extra fragments without error", () => {
  const allSave = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
    armors: ["eq_xuantiejia", "eq_baguapao"],
    fragments: {
      frag_zhangfei: 9,
      frag_zhugeliang: 9,
      frag_eq_qinglongdao: 9,
      frag_eq_zhangba: 9,
      frag_eq_xuantie: 9,
      frag_eq_bagua: 9,
    },
  });
  const view = buildDexView(catalog, allSave, "general");
  assert.equal(view.allOwned, true);
  assert.equal(view.primaryStateId, "SCR03-D05");
  assert.ok(view.stateIds.includes("SCR03-D05"));
  assert.equal(view.collectionText, "收集 7/7");
  const zhangfei = view.entries.find((entry) => entry.id === "gen_zhangfei");
  assert.equal(zhangfei.state, "owned");
  assert.equal(zhangfei.fragmentCurrent, 9);
  assert.equal(zhangfei.fragmentText, "3/3");
  assert.equal(zhangfei.fragmentOverflow, 6);
  const again = unlockDexEntry(catalog, allSave, "general", "gen_zhangfei");
  assert.equal(again.ok, false);
  assert.equal(again.code, "owned");

  // An empty catalog tab renders the unified empty state and offers 前往阵容.
  const emptyTables = {
    ...tables,
    generals: [],
    equipment: [],
  };
  const emptyCatalog = createDexCatalog(emptyTables);
  const emptyFake = createLocalPlatform();
  const emptyStore = createSaveStore(emptyFake, { configVersion: "2.0.1" });
  assert.equal(emptyStore.load().ok, true);
  const emptyPage = createDexPage({ tables: emptyTables, saveStore: emptyStore });
  const emptyState = emptyPage.getState();
  assert.equal(emptyState.view.isEmpty, true);
  assert.equal(emptyState.view.primaryStateId, "SCR03-D05");
  assert.ok(emptyState.stateIds.includes("SCR03-D05"));
  assert.equal(emptyCatalog.generals.length, 0);
  const emptyLayout = layoutFor(emptyPage);
  assert.equal(emptyLayout.cells.length, 0);
  assert.ok(emptyLayout.emptyActionRect);
  assert.ok(emptyLayout.emptyIconRect);
  assert.equal(emptyLayout.emptyIconRect.width, 64);
  assert.equal(emptyLayout.emptyIconRect.height, 64);
  const { context, ops } = createRecordingContext();
  drawDex(context, createTheme(), emptyLayout);
  const texts = renderedTexts(ops);
  assert.ok(texts.includes(DEX_EMPTY_TEXT));
  assert.ok(texts.includes("前往阵容"));
});

test("B-03 layout: 4-column 3:4 grid, ≥88 tabs, global nav, no scaling on unlockable", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
  });
  const page = createDexPage({ tables, saveStore: store });
  const theme = createTheme();
  const layout = layoutFor(page, theme);
  assert.equal(layout.titleBar.title, DEX_TITLE);
  const titleCenterX = layout.titleBar.titleRect.x + layout.titleBar.titleRect.width / 2;
  assert.equal(titleCenterX, LOGICAL_WIDTH / 2);
  assert.equal(layout.titleBar.backRect, null);
  assert.ok(
    layout.titleBar.titleRect.x + layout.titleBar.titleRect.width <=
      layout.titleBar.capsuleRect.x - 8,
  );
  assert.equal(layout.titleHintText, "收集 1/7");
  assert.equal(layout.tabs.length, 2);
  assert.equal(layout.tabs[0].selected, true);
  assert.equal(layout.tabs[0].text, "武将 3");
  assert.equal(layout.tabs[1].text, "装备 4");
  for (const tab of layout.tabs) {
    assert.equal(tab.rect.height, 88);
    assert.ok(tab.rect.height >= 88);
  }
  assert.equal(layout.tabs[1].rect.x, layout.tabs[0].rect.x + layout.tabs[0].rect.width + 12);
  assert.equal(layout.cells.length, 3);
  const [first, second, third] = layout.cells;
  assert.equal(first.rect.y, second.rect.y);
  assert.equal(second.rect.y, third.rect.y);
  assert.equal(second.rect.x, first.rect.x + first.rect.width + 12);
  assert.equal(third.rect.x, second.rect.x + second.rect.width + 12);
  const expectedWidth = (LOGICAL_WIDTH - 32 - 12 * 3) / 4;
  assert.ok(Math.abs(first.rect.width - expectedWidth) < 0.01);
  assert.ok(Math.abs(first.rect.height / first.rect.width - 4 / 3) < 0.01);
  // Unlockable cells are not enlarged: every cell shares the exact same size.
  const sizes = new Set(layout.cells.map((cell) => `${cell.rect.width}x${cell.rect.height}`));
  assert.equal(sizes.size, 1);
  // Unlockable does not get a separate flag rect that pushes the grid or changes cell state.
  assert.equal(first.state, "owned");
  assert.equal(second.state, "unlockable");
  assert.equal(third.state, "locked");
  // Global nav 3 equal items, 图鉴 highlighted by draw variant; all ≥88.
  assert.equal(layout.navItems.length, DEX_NAV_ITEMS.length);
  const navWidths = new Set(layout.navItems.map((item) => item.rect.width));
  assert.equal(navWidths.size, 1);
  for (const item of layout.navItems) {
    assert.equal(item.rect.height, 92);
    assert.ok(item.rect.width >= 88);
  }
  assert.ok(layout.cells.every((cell) => cell.rect.y + cell.rect.height <= layout.navRect.y - 8 + 0.01));

  // Equipment tab: 4 columns on the second tab too, and tab switch keeps state counts.
  const equipPage = createDexPage({
    tables,
    saveStore: store,
    initialTab: "equipment",
  });
  const equipLayout = layoutFor(equipPage);
  assert.equal(equipLayout.tabs[1].selected, true);
  assert.equal(equipLayout.cells.length, 4);
  assert.equal(equipLayout.cells[0].rect.y, equipLayout.cells[3].rect.y);
  assert.equal(new Set(equipLayout.cells.map((cell) => cell.rect.width)).size, 1);

  // Safe area + large text + high contrast still keep tabs/hint/nav from overlapping.
  for (const preferences of [
    { largeText: true },
    { highContrast: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ]) {
    const prefTheme = createTheme(preferences);
    const safeLayout = computeDexLayout(prefTheme, {
      safeTop: 80,
      safeBottom: 68,
      view: page.getState().view,
    });
    assert.ok(safeLayout.tabsRect.y >= 80 + 88 + 8);
    assert.ok(safeLayout.hintRect.y > safeLayout.tabsRect.y + safeLayout.tabsRect.height);
    assert.ok(safeLayout.navRect.y + safeLayout.navRect.height <= LOGICAL_HEIGHT - 68 + 0.01);
    assert.ok(
      safeLayout.cells.every(
        (cell) => cell.rect.y + cell.rect.height <= safeLayout.navRect.y - 8 + 0.01,
      ),
    );
  }
});

test("B-03 render texts cover three states, tab counts, hint and collection", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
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
  assert.ok(texts.includes("图鉴"));
  assert.ok(texts.includes(DEX_TITLE));
  assert.ok(texts.includes("收集 1/7"));
  assert.ok(texts.includes("武将 3"));
  assert.ok(texts.includes("装备 4"));
  assert.ok(texts.includes("可解锁"));
  assert.ok(texts.includes("碎片已满的武将可点击解锁"));
  assert.ok(texts.includes("关羽"));
  assert.ok(texts.includes("张飞"));
  assert.ok(texts.includes("诸葛亮"));
  assert.ok(texts.includes("已拥有"));
  assert.ok(texts.includes("点击解锁"));
  assert.ok(texts.includes("未解锁"));
  assert.ok(texts.includes("3/3"));
  assert.ok(texts.includes("2/5"));
  assert.ok(texts.includes("阵容"));
  assert.ok(texts.includes("对局"));
  assert.ok(texts.includes("图鉴"));
  // Old 碎片说明 page and forbidden content are gone.
  assert.equal(texts.some((text) => /碎片说明|概率|权重|XXX|数值待定/.test(text)), false);
});

test("B-03 interaction: tab switch keeps progress; unlock needs confirm; no auto loadout change", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    },
  });
  const page = createDexPage({ tables, saveStore: store });
  // Switch to equipment and back: tab counts and fragment progress are preserved.
  let layout = layoutFor(page);
  tapRect(page, layout.tabs[1].rect);
  assert.equal(page.getState().tab, "equipment");
  assert.equal(page.getState().view.entries[0].id, "eq_qinglongdao");
  assert.equal(page.getState().view.collectionText, "收集 1/7");
  layout = layoutFor(page);
  tapRect(page, layout.tabs[0].rect);
  assert.equal(page.getState().tab, "general");
  assert.equal(
    page.getState().view.entries.find((entry) => entry.id === "gen_zhangfei").fragmentText,
    "3/3",
  );

  // Tap unlockable 张飞 → confirm dialog opens, nothing unlocked yet.
  layout = layoutFor(page);
  const zhangfeiCell = layout.cells.find((cell) => cell.entry.id === "gen_zhangfei");
  tapRect(page, zhangfeiCell.rect);
  let state = page.getState();
  assert.deepEqual(state.confirming, { kind: "general", id: "gen_zhangfei" });
  assert.equal(state.modalStateId, "SCR03-D02");
  assert.equal(page.hasModalOpen(), true);
  assert.equal(saveOf(store).unlocked.generals.includes("gen_zhangfei"), false);

  // Cancel keeps locked/unlockable state and closes the confirm.
  const cancelLayout = confirmLayoutFor(zhangfeiCell.entry);
  tapRect(page, cancelLayout.cancelRect);
  state = page.getState();
  assert.equal(state.confirming, null);
  assert.equal(page.hasModalOpen(), false);
  assert.equal(saveOf(store).unlocked.generals.includes("gen_zhangfei"), false);

  // Tap again and confirm → persists unlocked list, keeps fragments and loadout untouched.
  layout = layoutFor(page);
  const zhangfeiAgain = layout.cells.find((cell) => cell.entry.id === "gen_zhangfei");
  tapRect(page, zhangfeiAgain.rect);
  const confirmLayout = confirmLayoutFor(zhangfeiAgain.entry);
  tapRect(page, confirmLayout.confirmRect);
  state = page.getState();
  assert.equal(state.confirming, null);
  assert.equal(state.unlockCount, 1);
  assert.equal(state.lastNotice.tone, "success");
  assert.match(state.lastNotice.message, /已加入可用列表/);
  const saved = saveOf(store);
  assert.deepEqual(saved.unlocked.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.equal(saved.fragments.frag_zhangfei, 3);
  assert.deepEqual(saved.loadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(saved.loadout.equipment_by_general, {
    gen_guanyu: { weapon: null, armor: null },
  });
  const after = page.getState().view.entries.find((entry) => entry.id === "gen_zhangfei");
  assert.equal(after.state, "owned");
  assert.equal(after.stateLabel, "已拥有");
  assert.equal(after.fragmentText, "3/3");
  // Collection count increased from 1/7 to 2/7.
  assert.equal(page.getState().view.collectionText, "收集 2/7");

  // Re-entering the page from the store keeps unlocked state.
  const reopened = createDexPage({ tables, saveStore: store });
  assert.equal(
    reopened.getState().view.entries.find((entry) => entry.id === "gen_zhangfei").state,
    "owned",
  );
});

test("B-03 interaction: owned opens detail with 前往阵容; locked opens read-only detail; back closes modal", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
  });
  const navigations = [];
  const backs = [];
  const page = createDexPage({
    tables,
    saveStore: store,
    onNavigate(target) {
      navigations.push(target);
    },
    onBackRequested(source) {
      backs.push(source);
    },
  });
  let layout = layoutFor(page);
  const guanyuCell = layout.cells.find((cell) => cell.entry.id === "gen_guanyu");
  tapRect(page, guanyuCell.rect);
  let state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.modalStateId, "SCR03-D03");
  let detail = getDexDetail(catalog, saveOf(store), "general", "gen_guanyu");
  let detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.ok(detailLayout.goLoadoutButtonRect);
  assert.equal(detailLayout.closeVisualRect.width, 56);
  assert.equal(detailLayout.closeHitRect.width, 88);
  tapRect(page, detailLayout.goLoadoutButtonRect);
  assert.deepEqual(navigations, ["lineup"]);
  assert.equal(page.getState().modal, null);

  // Locked 诸葛亮 opens read-only detail: no 前往阵容 and no unlock action.
  layout = layoutFor(page);
  const zhugeliangCell = layout.cells.find((cell) => cell.entry.id === "gen_zhugeliang");
  tapRect(page, zhugeliangCell.rect);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.modalStateId, "SCR03-D01");
  detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhugeliang");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.goLoadoutButtonRect, null);
  assert.equal(saveOf(store).unlocked.generals.includes("gen_zhugeliang"), false);
  // System back closes modal first and does not trigger page back.
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().modal, null);
  assert.deepEqual(backs, []);

  // Tapping blank outside the detail card closes it.
  layout = layoutFor(page);
  tapRect(page, layout.cells.find((cell) => cell.entry.id === "gen_zhugeliang").rect);
  touch(page, "tap", 4, LOGICAL_HEIGHT - 4);
  assert.equal(page.getState().modal, null);

  // System back with no modal triggers page back callback.
  assert.equal(page.handleBack(), true);
  assert.deepEqual(backs, ["system"]);

  // Title area has no back button; tapping top-left does nothing.
  assert.equal(hitTestDex(layout, 40, 40), null);
  assert.equal(touch(page, "tap", 40, 40), false);
  assert.deepEqual(backs, ["system"]);
});

test("B-03 hitTestDex exposes tab/cell/empty/nav without a title back button and nav 图鉴 stays on page", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_zhangfei: 3 },
  });
  const navigations = [];
  const page = createDexPage({
    tables,
    saveStore: store,
    onNavigate(target) {
      navigations.push(target);
    },
  });
  const layout = layoutFor(page);
  assert.equal(layout.titleBar.backRect, null);
  const backAreaHit = hitTestDex(layout, 40, 40);
  assert.equal(backAreaHit, null);
  const tabHit = hitTestDex(
    layout,
    layout.tabs[1].rect.x + 10,
    layout.tabs[1].rect.y + 10,
  );
  assert.equal(tabHit.kind, "tab");
  assert.equal(tabHit.tab, "equipment");
  const zhangfeiCell = layout.cells.find((cell) => cell.entry.id === "gen_zhangfei");
  const cellHit = hitTestDex(
    layout,
    zhangfeiCell.rect.x + 12,
    zhangfeiCell.rect.y + 12,
  );
  assert.equal(cellHit.kind, "cell");
  assert.equal(cellHit.state, "unlockable");
  const dexNav = layout.navItems.find((item) => item.id === "dex");
  const navHit = hitTestDex(
    layout,
    dexNav.rect.x + 12,
    dexNav.rect.y + 12,
  );
  assert.equal(navHit.kind, "nav");
  assert.equal(navHit.id, "dex");
  tapRect(page, dexNav.rect);
  assert.equal(page.getState().lastNotice.tone, "info");
  assert.match(page.getState().lastNotice.message, /当前已在图鉴页/);
  assert.deepEqual(navigations, []);
  // The gap between the first and second grid columns returns null.
  const firstCell = layout.cells[0];
  assert.equal(
    hitTestDex(
      layout,
      firstCell.rect.x + firstCell.rect.width + 6,
      firstCell.rect.y + 12,
    ),
    null,
  );
});

test("B-03 openDexPage integrates app page stack, toast on unlock and back pop", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.1" });
  assert.equal(store.load().ok, true);
  const seeded = store.update((draft) => {
    draft.unlocked.generals = ["gen_guanyu"];
    draft.fragments = { frag_zhangfei: 3 };
  });
  assert.equal(seeded.ok, true);
  const scheduler = {
    pending: new Map(),
    nextId: 1,
    request(callback) {
      const id = this.nextId++;
      this.pending.set(id, callback);
      return id;
    },
    cancel(id) {
      this.pending.delete(id);
    },
    runOnce() {
      for (const callback of [...this.pending.values()]) callback();
      this.pending.clear();
    },
  };
  let clock = 0;
  const app = createApp({
    platform: fake,
    root: { id: "root", render() {} },
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const backs = [];
  const navigations = [];
  const unlocked = [];
  const page = openDexPage(app, {
    tables,
    saveStore: store,
    onBack(source) {
      backs.push(source);
    },
    onNavigate(target) {
      navigations.push(target);
    },
    onUnlocked(lists, state) {
      unlocked.push({ lists, state });
    },
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, DEX_PAGE_ID);
  assert.equal(app.getState().overlays.length, 0);

  // Tap unlockable through app touch input → confirm overlay → tap confirm → unlock without toast/popup.
  const event = (x, y) => ({
    changedTouches: [{ identifier: 1, screenX: x * 0.5, screenY: y * 0.5 }],
  });
  const tapLogical = (x, y) => {
    clock += 500;
    fake.emitTouch("start", event(x, y));
    fake.emitTouch("end", event(x, y));
    scheduler.runOnce();
  };
  let layout = layoutFor(page);
  const zhangfeiCell = layout.cells.find((cell) => cell.entry.id === "gen_zhangfei");
  const cellCenter = centerOf(zhangfeiCell.rect);
  tapLogical(cellCenter.x, cellCenter.y);
  const confirmLayout = confirmLayoutFor(zhangfeiCell.entry);
  const confirmCenter = centerOf(confirmLayout.confirmRect);
  tapLogical(confirmCenter.x, confirmCenter.y);
  assert.equal(unlocked.length, 1);
  assert.deepEqual(unlocked[0].lists.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.equal(store.getState().save.fragments.frag_zhangfei, 3);
  assert.equal(app.getState().overlays.length, 0);
  assert.equal(page.getState().lastNotice.tone, "success");
  assert.match(page.getState().lastNotice.message, /已加入可用列表/);

  // No toast layer to dismiss; navigate via bottom nav 阵容.
  layout = layoutFor(page);
  const lineupNav = layout.navItems.find((item) => item.id === "lineup");
  const navCenter = centerOf(lineupNav.rect);
  tapLogical(navCenter.x, navCenter.y);
  assert.deepEqual(navigations, ["lineup"]);

  // System back pops the page and reports source "system".
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["system"]);

  // Re-open: no title back button; title-area tap stays on page, system back still pops.
  clock += 500;
  const secondPage = openDexPage(app, {
    tables,
    saveStore: store,
    onBack(source) {
      backs.push(source);
    },
  });
  scheduler.runOnce();
  const reopenedLayout = layoutFor(secondPage);
  assert.equal(reopenedLayout.titleBar.backRect, null);
  assert.equal(hitTestDex(reopenedLayout, 40, 40), null);
  tapLogical(40, 40);
  assert.equal(app.getState().currentPageId, DEX_PAGE_ID);
  assert.deepEqual(backs, ["system"]);
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["system", "system"]);
});
