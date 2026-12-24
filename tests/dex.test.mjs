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
  DEX_BACK_LABEL,
  DEX_CLEAR_FILTER_LABEL,
  DEX_EMPTY_FILTER_TEXT,
  DEX_ERROR_TEXT,
  DEX_NAV_ITEMS,
  DEX_PAGE_ID,
  DEX_TITLE,
  DEX_UNLOCKED_SUFFIX,
  computeDexDetailLayout,
  computeDexLayout,
  createDexPage,
  drawDex,
  hitTestDex,
  hitTestDexDetail,
  openDexPage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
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
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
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

function detailLayoutFor(page, theme = createTheme()) {
  const state = page.getState();
  assert.equal(state.modal?.type, "detail");
  const detail = getDexDetail(
    catalog,
    saveOf(page.__store ?? { getState: () => ({ save: saveLike() }) }),
    state.modal.kind,
    state.modal.id,
  );
  return { detail, layout: computeDexDetailLayout(theme, detail) };
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function tapRect(page, rect, point = null) {
  const p = point ?? centerOf(rect);
  return touch(page, "tap", p.x, p.y);
}

function bodyPoint(cell) {
  return {
    x: cell.rect.x + cell.rect.width / 2,
    y: cell.nameRect.y + cell.nameRect.height / 2,
  };
}

function cardOf(layout, id) {
  const cell = layout.cells.find((candidate) => candidate.entry.id === id);
  assert.ok(cell, `cell ${id} should be laid out`);
  return cell;
}

function tablesWithExtraGenerals(count) {
  const extraGenerals = [...tables.generals];
  const extraDrops = [...tables.drops_unlocks];
  for (let index = 0; index < count; index += 1) {
    const base = tables.generals[0];
    const id = `gen_extra_${index}`;
    const fragmentId = `frag_extra_${index}`;
    extraGenerals.push({
      ...base,
      id,
      name: `将${index}`,
      unlock_fragment_id: fragmentId,
    });
    extraDrops.push({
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
  return { ...tables, generals: extraGenerals, drops_unlocks: extraDrops };
}

function fakeDetail(baseDetail, overrides = {}) {
  return {
    ...baseDetail,
    ...overrides,
  };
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
    view.tabs.map((tab) => [tab.id, tab.label, tab.count, tab.ownedCount]),
    [
      ["general", "武将", 3, 1],
      ["equipment", "装备", 4, 0],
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
  assert.equal(qinglong.subInfoText, "武器 · 关羽");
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
  assert.equal(guanyu.fragmentCardText, null);
  assert.equal(guanyu.badgeText, "已拥有 · 未上阵");
  assert.equal(guanyu.subInfoText, "青龙偃月阵");
  assert.equal(zhangfei.state, "unlockable");
  assert.equal(zhangfei.fragmentText, "3/3");
  assert.equal(zhangfei.fragmentCurrent, 5);
  assert.equal(zhangfei.fragmentOverflow, 2);
  assert.equal(zhangfei.fragmentProgress, 1);
  assert.equal(zhangfei.fragmentCardText, "3/3 已满");
  assert.equal(zhangfei.fragmentDetailText, "5/3 · 多余 2 片保留");
  assert.equal(zhugeliang.state, "locked");
  assert.equal(zhugeliang.fragmentText, "2/5");
  assert.equal(zhugeliang.fragmentProgress, 0.4);
  assert.equal(zhugeliang.fragmentCardText, "2/5 · 还差 3 片");
  assert.equal(zhugeliang.fragmentDetailText, "2/5");
  assert.equal(zhugeliang.badgeText, "未解锁");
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
  assert.equal(view.hintText, "可解锁 1 项 · 点「解锁」或卡片看详情");
  assert.equal(
    buildDexView(catalog, save, "equipment").hintText,
    "可解锁 3 项 · 点「解锁」或卡片看详情",
  );
  assert.deepEqual(
    view.statusFilters.map((option) => option.text),
    ["全部 3", "可解锁 1", "未解锁 1", "已拥有 1"],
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
  assert.deepEqual(save.unlocked.generals, ["gen_guanyu"]);
  assert.equal(save.fragments.frag_zhangfei, 4);
  assert.deepEqual(save.loadout.selected_generals, ["gen_guanyu"]);

  const weapon = unlockDexEntry(catalog, save, "equipment", "eq_qinglongdao");
  assert.equal(weapon.ok, true);
  assert.deepEqual(weapon.unlocked.weapons, ["eq_qinglongdao"]);
  assert.deepEqual(weapon.unlocked.armors, []);

  const armorSave = saveLike({ fragments: { frag_eq_bagua: 3 } });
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
  // threshold=0 objects do not show 0/0 progress.
  const guanyuDetail = getDexDetail(catalog, save, "general", "gen_guanyu");
  assert.equal(guanyuDetail.lines.some((line) => line.startsWith("碎片进度")), false);
  assert.equal(guanyuDetail.fragmentSummary, null);
});

test("B-03 detail shows real fragment counts and overflow, never shows drop probability or fake data", () => {
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 5, frag_zhugeliang: 2, frag_eq_qinglongdao: 2 },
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
  assert.ok(detailLocked.lines.includes("碎片进度 2/5"));
  assert.equal(detailOwned.canGoToLoadout, true);
  assert.match(detailOwned.statusNote, /尚未上阵/);
  assert.ok(detailOwned.lines.includes("碎片进度 5/3 · 多余 2 片保留"));
  assert.equal(detailEquipment.canUnlock, true);
  assert.ok(detailEquipment.lines.includes("碎片进度 2/2"));
  assert.ok(detailEquipment.lines.includes("类型 武器 · 归属 关羽"));
  assert.ok(detailEquipment.lines.includes("效果 攻击 +10%"));
  assert.ok(
    detailEquipment.lines.some((line) => line.includes(DEX_ALLOW_EMPTY_LABEL)),
  );
  for (const detail of [detailLocked, detailOwned, detailEquipment]) {
    for (const line of [detail.title, ...detail.lines, detail.statusNote]) {
      assert.equal(/概率|权重|XXX|数值待定|示意|碎片说明/.test(line), false);
    }
  }
  assert.equal(locked.fragmentText, "2/5");
  assert.equal(owned.fragmentThreshold, 3);
  assert.equal(equipment.fragmentThreshold, 2);
});

test("B-03 core filters, slot filters, stable unlock-first sort and conditional hints", () => {
  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: {
      frag_zhangfei: 3,
      frag_zhugeliang: 2,
      frag_eq_qinglongdao: 2,
      frag_eq_zhangba: 1,
    },
  });
  const allGeneral = buildDexView(catalog, save, "general");
  assert.deepEqual(
    allGeneral.entries.map((entry) => entry.id),
    ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
  );
  assert.equal(allGeneral.hintText, "可解锁 1 项 · 点「解锁」或卡片看详情");
  assert.deepEqual(
    allGeneral.statusFilters.map((option) => [option.id, option.count, option.selected]),
    [
      ["all", 3, true],
      ["unlockable", 1, false],
      ["locked", 1, false],
      ["owned", 1, false],
    ],
  );

  const lockedOnly = buildDexView(catalog, save, "general", {
    statusFilter: "locked",
  });
  assert.deepEqual(lockedOnly.entries.map((entry) => entry.id), ["gen_zhugeliang"]);
  assert.equal(lockedOnly.hintText, "距解锁最近：诸葛亮 2/5（还差 3 片）");
  assert.equal(lockedOnly.statusFilters[0].count, 3);
  assert.equal(lockedOnly.statusFilters[0].selected, false);
  assert.equal(lockedOnly.statusFilters[2].selected, true);
  assert.ok(lockedOnly.stateIds.includes("SCR03-D07"));
  assert.equal(lockedOnly.isFilteredEmpty, false);

  const ownedOnly = buildDexView(catalog, save, "general", {
    statusFilter: "owned",
  });
  assert.deepEqual(ownedOnly.entries.map((entry) => entry.id), ["gen_guanyu"]);
  assert.equal(ownedOnly.hintText, "已筛选：已拥有 1 项");

  const unlockFirst = buildDexView(catalog, save, "general", {
    sortMode: "unlockable-first",
  });
  assert.deepEqual(
    unlockFirst.entries.map((entry) => entry.id),
    ["gen_zhangfei", "gen_zhugeliang", "gen_guanyu"],
  );
  assert.equal(unlockFirst.sortLabel, "解锁优先");
  assert.ok(unlockFirst.stateIds.includes("SCR03-D07"));

  const equipmentAll = buildDexView(catalog, save, "equipment");
  assert.equal(equipmentAll.showSlotFilter, true);
  assert.equal(equipmentAll.isFilteredEmpty, false);
  const weapons = buildDexView(catalog, save, "equipment", {
    slotFilter: "weapon",
  });
  assert.deepEqual(
    weapons.entries.map((entry) => entry.id),
    ["eq_qinglongdao", "eq_zhangbashemao"],
  );
  const lockedWeapons = buildDexView(catalog, save, "equipment", {
    statusFilter: "locked",
    slotFilter: "weapon",
  });
  assert.deepEqual(lockedWeapons.entries.map((entry) => entry.id), ["eq_zhangbashemao"]);
  assert.equal(lockedWeapons.slotFilters[1].selected, true);
  assert.equal(lockedWeapons.hintText, "距解锁最近：丈八蛇矛 1/2（还差 1 片）");

  const emptyIntersection = buildDexView(catalog, save, "equipment", {
    statusFilter: "unlockable",
    slotFilter: "armor",
  });
  assert.equal(emptyIntersection.isFilteredEmpty, true);
  assert.equal(emptyIntersection.primaryStateId, "SCR03-D08");
  assert.ok(emptyIntersection.stateIds.includes("SCR03-D08"));
  assert.equal(emptyIntersection.hintText, DEX_EMPTY_FILTER_TEXT);
  assert.deepEqual(
    emptyIntersection.statusFilters.map((option) => option.text),
    ["全部 4", "可解锁 1", "未解锁 3", "已拥有 0"],
  );

  const allOwnedSave = saveLike({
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
  const allOwned = buildDexView(catalog, allOwnedSave, "general");
  assert.equal(allOwned.allOwned, true);
  assert.equal(allOwned.hintText, "本页已集齐");
  assert.equal(allOwned.primaryStateId, "SCR03-D05");
  const allOwnedFiltered = buildDexView(catalog, allOwnedSave, "general", {
    statusFilter: "owned",
  });
  assert.equal(allOwnedFiltered.hintText, "已筛选：已拥有 3 项");
});

test("B-03 state SCR03-D05: all unlocked or empty pool keeps extra fragments; empty pool offers 返回", () => {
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

  const emptyTables = { ...tables, generals: [], equipment: [] };
  const emptyCatalog = createDexCatalog(emptyTables);
  const emptyFake = createLocalPlatform();
  const emptyStore = createSaveStore(emptyFake, { configVersion: "2.0.2" });
  assert.equal(emptyStore.load().ok, true);
  const emptyBacks = [];
  const emptyPage = createDexPage({
    tables: emptyTables,
    saveStore: emptyStore,
    onBackRequested(source) {
      emptyBacks.push(source);
    },
  });
  const emptyState = emptyPage.getState();
  assert.equal(emptyState.view.isEmpty, true);
  assert.equal(emptyState.view.primaryStateId, "SCR03-D05");
  assert.ok(emptyState.stateIds.includes("SCR03-D05"));
  assert.equal(emptyCatalog.generals.length, 0);
  const emptyLayout = layoutFor(emptyPage);
  assert.equal(emptyLayout.cells.length, 0);
  assert.equal(emptyLayout.emptyMode, "pool");
  assert.equal(emptyLayout.emptyText, DEX_EMPTY_TEXT);
  assert.equal(emptyLayout.emptyActionLabel, DEX_BACK_LABEL);
  assert.ok(emptyLayout.emptyActionRect);
  assert.ok(emptyLayout.emptyIconRect);
  assert.equal(emptyLayout.emptyIconRect.width, 64);
  assert.equal(emptyLayout.emptyIconRect.height, 64);
  const { context, ops } = createRecordingContext();
  drawDex(context, createTheme(), emptyLayout);
  const texts = renderedTexts(ops);
  assert.ok(texts.includes(DEX_EMPTY_TEXT));
  assert.ok(texts.includes(DEX_BACK_LABEL));
  assert.equal(texts.includes("前往阵容"), false);
  tapRect(emptyPage, emptyLayout.emptyActionRect);
  assert.deepEqual(emptyBacks, ["empty"]);
});

test("B-03 layout: 3-column 3:4 grid, 2 visible rows, filters/tabs/nav touch zones and large-text no overlap", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
    fragments: { frag_zhugeliang: 2 },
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
  assert.equal(layout.titleHintText, "收集 3/7");
  assert.equal(layout.tabs.length, 2);
  assert.equal(layout.tabs[0].selected, true);
  assert.equal(layout.tabs[0].text, "武将 2/3");
  assert.equal(layout.tabs[1].text, "装备 1/4");
  for (const tab of layout.tabs) {
    assert.equal(tab.rect.height, 88);
  }
  assert.equal(layout.tabs[1].rect.x, layout.tabs[0].rect.x + layout.tabs[0].rect.width + 12);

  // Filter row 1: 4 status chips + sort, hit 88 / visual 56.
  assert.equal(layout.statusFilters.length, 4);
  assert.deepEqual(
    layout.statusFilters.map((chip) => chip.text),
    ["全部 3", "可解锁 0", "未解锁 1", "已拥有 2"],
  );
  for (const chip of layout.statusFilters) {
    assert.equal(chip.rect.height, 88);
    assert.equal(chip.visualRect.height, 56);
    assert.equal(chip.rect.width, layout.statusFilters[0].rect.width);
    assert.ok(chip.rect.width >= 144);
  }
  assert.equal(layout.sortButton.label, "默认顺序");
  assert.equal(layout.sortButton.rect.width, 124);
  assert.equal(layout.sortButton.rect.height, 88);
  assert.equal(layout.sortButton.visualRect.height, 56);
  assert.equal(layout.filterRow2Rect, null);
  assert.equal(layout.slotFilters.length, 0);

  assert.equal(layout.hintText, "距解锁最近：诸葛亮 2/5（还差 3 片）");
  assert.equal(layout.hintRect.height, 56);
  assert.equal(layout.cells.length, 3);
  const [first, second, third] = layout.cells;
  assert.equal(first.rect.y, second.rect.y);
  assert.equal(second.rect.y, third.rect.y);
  assert.ok(Math.abs(second.rect.x - (first.rect.x + first.rect.width + 12)) < 0.01);
  assert.ok(Math.abs(third.rect.x - (second.rect.x + second.rect.width + 12)) < 0.01);
  const expectedWidth = (LOGICAL_WIDTH - 32 - 12 * 2) / 3;
  assert.ok(Math.abs(first.rect.width - expectedWidth) < 0.01);
  assert.ok(Math.abs(first.rect.width - 231.33) < 0.01);
  assert.ok(Math.abs(first.rect.height - 308.44) < 0.01);
  assert.ok(Math.abs(first.rect.height / first.rect.width - 4 / 3) < 0.01);
  assert.equal(layout.visibleRowCount, 2);
  assert.equal(layout.maxScroll, 0);
  assert.equal(layout.hiddenCellCount, 0);
  const sizes = new Set(layout.cells.map((cell) => `${cell.rect.width}x${cell.rect.height}`));
  assert.equal(sizes.size, 1);
  assert.equal(first.state, "owned");
  assert.equal(second.state, "owned");
  assert.equal(third.state, "locked");
  for (const cell of layout.cells) {
    assert.equal(cell.actionBandRect.height, 88);
    assert.equal(cell.actionBandRect.y, cell.rect.y + cell.rect.height - 88);
    assert.equal(cell.actionKind, cell.state === "unlockable" ? "unlock" : "status");
    assert.ok(cell.actionVisualRect.width >= 88);
    assert.ok(cell.actionVisualRect.height >= 44 && cell.actionVisualRect.height <= 48);
    if (cell.nameLines.length > 1) {
      assert.ok(cell.nameLines.length <= 2);
    }
  }
  assert.equal(layout.navItems.length, DEX_NAV_ITEMS.length);
  const navWidths = new Set(layout.navItems.map((item) => item.rect.width));
  assert.equal(navWidths.size, 1);
  for (const item of layout.navItems) {
    assert.equal(item.rect.height, 92);
    assert.ok(item.rect.width >= 88);
  }
  assert.ok(layout.cells.every((cell) => cell.rect.y + cell.rect.height <= layout.navRect.y - 8 + 0.01));

  // Equipment tab: slot row visible with 3 equal 88-hit/56-visual chips.
  const equipPage = createDexPage({
    tables,
    saveStore: store,
    initialTab: "equipment",
  });
  const equipLayout = layoutFor(equipPage);
  assert.equal(equipLayout.tabs[1].selected, true);
  assert.ok(equipLayout.filterRow2Rect);
  assert.equal(equipLayout.filterRow2Rect.height, 88);
  assert.equal(equipLayout.slotFilters.length, 3);
  assert.deepEqual(
    equipLayout.slotFilters.map((chip) => chip.label),
    ["全部", "武器", "盔甲"],
  );
  for (const chip of equipLayout.slotFilters) {
    assert.equal(chip.rect.height, 88);
    assert.equal(chip.visualRect.height, 56);
    assert.ok(Math.abs(chip.rect.width - 231.33) < 0.01);
  }
  assert.equal(equipLayout.cells.length, 4);
  assert.equal(equipLayout.cells[0].rect.y, equipLayout.cells[2].rect.y);
  assert.ok(
    Math.abs(
      equipLayout.cells[3].rect.y -
        (equipLayout.cells[0].rect.y + equipLayout.cells[0].rect.height + 12),
    ) < 0.01,
  );
  assert.equal(new Set(equipLayout.cells.map((cell) => cell.rect.width)).size, 1);
  assert.ok(
    equipLayout.cells.every(
      (cell) => cell.rect.y + cell.rect.height <= equipLayout.navRect.y - 8 + 0.01,
    ),
  );
  assert.equal(equipLayout.hintText, "距解锁最近：丈八蛇矛 0/2（还差 2 片）");

  // Large text / high contrast / reduced motion: still 3 columns and no overlap.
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
    assert.equal(safeLayout.cells.length, 3);
    assert.equal(safeLayout.cells[0].rect.y, safeLayout.cells[2].rect.y);
    for (const cell of safeLayout.cells) {
      const nameBottom = cell.nameRect.y + cell.nameRect.height;
      const progressTop = cell.progressBarRect
        ? cell.progressBarRect.y
        : cell.progressTextRect
          ? cell.progressTextRect.y
          : cell.actionBandRect.y;
      assert.ok(nameBottom <= progressTop + 0.01, `${cell.entry.name} name overlaps progress`);
      if (cell.progressBarRect && cell.progressTextRect) {
        assert.ok(
          cell.progressBarRect.y + cell.progressBarRect.height <=
            cell.progressTextRect.y + 0.01,
        );
        assert.ok(
          cell.progressTextRect.y + cell.progressTextRect.height <=
            cell.actionBandRect.y + 0.01,
        );
      }
      if (cell.subInfoRect) {
        assert.ok(cell.subInfoRect.y >= nameBottom + 2 - 0.01);
        assert.ok(
          cell.subInfoRect.y + cell.subInfoRect.height <= progressTop + 0.01,
        );
      }
      assert.ok(cell.actionBandRect.y >= cell.rect.y);
      assert.ok(cell.actionBandRect.y + cell.actionBandRect.height <= cell.rect.y + cell.rect.height + 0.01);
      assert.ok(
        cell.nameRect.x >= cell.rect.x &&
          cell.nameRect.x + cell.nameRect.width <= cell.rect.x + cell.rect.width + 0.01,
      );
    }
    assert.ok(
      safeLayout.cells.every(
        (cell) => cell.rect.y + cell.rect.height <= safeLayout.navRect.y - 8 + 0.01,
      ),
    );
  }
});

test("B-03 render texts cover three states, conditional hint, badges and no old unlock flag/capsule", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    weapons: ["eq_qinglongdao"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      },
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
  assert.ok(texts.includes("收集 2/7"));
  assert.ok(texts.includes("武将 1/3"));
  assert.ok(texts.includes("装备 1/4"));
  assert.ok(texts.includes("全部 3"));
  assert.ok(texts.includes("可解锁 1"));
  assert.ok(texts.includes("未解锁 1"));
  assert.ok(texts.includes("已拥有 1"));
  assert.ok(texts.includes("默认顺序"));
  assert.ok(texts.includes("可解锁 1 项 · 点「解锁」或卡片看详情"));
  assert.ok(texts.includes("关羽"));
  assert.ok(texts.includes("张飞"));
  assert.ok(texts.includes("诸葛亮"));
  assert.ok(texts.includes("已拥有"));
  assert.ok(texts.includes("解锁"));
  assert.ok(texts.includes("未解锁"));
  assert.ok(texts.includes("3/3 已满"));
  assert.ok(texts.includes("2/5 · 还差 3 片"));
  assert.ok(texts.includes("青龙偃月阵"));
  assert.ok(texts.includes("阵容"));
  assert.ok(texts.includes("对局"));
  assert.ok(texts.includes("图鉴"));
  // Old flags/capsules/hint are gone.
  assert.equal(texts.includes("点击解锁"), false);
  assert.equal(texts.includes("碎片已满的武将可点击解锁"), false);
  assert.equal(
    texts.some((text) => /碎片说明|概率|权重|XXX|数值待定/.test(text)),
    false,
  );

  // Equipment tab renders slot row, equipped badge and 槽位 · 归属 sub info.
  touch(page, "tap", centerOf(layout.tabs[1].rect).x, centerOf(layout.tabs[1].rect).y);
  const equipLayout = layoutFor(page);
  const equipDraw = createRecordingContext();
  drawDex(equipDraw.context, createTheme(), equipLayout);
  const equipTexts = renderedTexts(equipDraw.ops);
  assert.ok(equipTexts.includes("全部"));
  assert.ok(equipTexts.includes("武器"));
  assert.ok(equipTexts.includes("盔甲"));
  assert.ok(equipTexts.includes("武器 · 关羽"));
  assert.ok(equipTexts.includes("已拥有 · 已装备"));
  assert.equal(equipTexts.includes("已上阵"), false);
  assert.equal(equipTexts.includes("未装备"), false);

  // Owned general not in loadout shows 已拥有 · 未上阵.
  const notInLoadout = createStoreWithSave({
    generals: ["gen_guanyu"],
    loadout: {
      selected_generals: [],
      equipment_by_general: {},
    },
  });
  const badgeLayout = layoutFor(
    createDexPage({ tables, saveStore: notInLoadout.store }),
  );
  const badgeDraw = createRecordingContext();
  drawDex(badgeDraw.context, createTheme(), badgeLayout);
  assert.ok(renderedTexts(badgeDraw.ops).includes("已拥有 · 未上阵"));
});

test("B-03 interaction: tab switch resets filters/sort/scroll and never writes save", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
  });
  const before = JSON.stringify(saveOf(store));
  const generationBefore = store.getState().generation;
  const page = createDexPage({ tables, saveStore: store });
  let layout = layoutFor(page);
  tapRect(page, layout.tabs[1].rect);
  assert.equal(page.getState().tab, "equipment");
  layout = layoutFor(page);
  // Choose status 未解锁, slot 盔甲, and toggle sort.
  const lockedChip = layout.statusFilters.find((chip) => chip.id === "locked");
  const armorChip = layout.slotFilters.find((chip) => chip.id === "armor");
  tapRect(page, lockedChip.rect);
  assert.equal(page.getState().view.statusFilter, "locked");
  layout = layoutFor(page);
  tapRect(page, layout.slotFilters.find((chip) => chip.id === "armor").rect);
  assert.equal(page.getState().view.slotFilter, "armor");
  layout = layoutFor(page);
  tapRect(page, layout.sortButton.rect);
  assert.equal(page.getState().view.sortMode, "unlockable-first");
  assert.deepEqual(
    page.getState().view.entries.map((entry) => entry.id),
    ["eq_xuantiejia", "eq_baguapao"],
  );
  assert.equal(
    JSON.stringify(saveOf(store)),
    before,
  );
  assert.equal(store.getState().generation, generationBefore);

  // Switch tab resets status/slot/sort/scroll.
  layout = layoutFor(page);
  tapRect(page, layout.tabs[0].rect);
  let state = page.getState();
  assert.equal(state.tab, "general");
  assert.equal(state.view.statusFilter, "all");
  assert.equal(state.view.slotFilter, "all");
  assert.equal(state.view.sortMode, "default");
  assert.equal(state.scrollOffset, 0);
  // Tapping the already selected tab keeps state as-is.
  layout = layoutFor(page);
  tapRect(page, layout.tabs[0].rect);
  state = page.getState();
  assert.equal(state.tab, "general");
  assert.equal(
    JSON.stringify(saveOf(store)),
    before,
  );
});

test("B-03 interaction: filters intersection, no-result state and 清除筛选", () => {
  const { store } = createStoreWithSave({
    fragments: { frag_eq_qinglongdao: 2, frag_zhugeliang: 2 },
  });
  const before = JSON.stringify(saveOf(store));
  const page = createDexPage({
    tables,
    saveStore: store,
    initialTab: "equipment",
  });
  let layout = layoutFor(page);
  // qinglongdao unlockable (weapon); armor + unlockable has no result.
  tapRect(
    page,
    layout.statusFilters.find((chip) => chip.id === "unlockable").rect,
  );
  layout = layoutFor(page);
  tapRect(
    page,
    layout.slotFilters.find((chip) => chip.id === "armor").rect,
  );
  let state = page.getState();
  assert.equal(state.view.isFilteredEmpty, true);
  assert.equal(state.view.statusFilter, "unlockable");
  assert.equal(state.view.slotFilter, "armor");
  layout = layoutFor(page);
  assert.equal(layout.emptyMode, "filter");
  assert.equal(layout.emptyText, DEX_EMPTY_FILTER_TEXT);
  assert.equal(layout.emptyActionLabel, DEX_CLEAR_FILTER_LABEL);
  assert.equal(layout.hintText, DEX_EMPTY_FILTER_TEXT);
  assert.equal(layout.cells.length, 0);
  const draw = createRecordingContext();
  drawDex(draw.context, createTheme(), layout);
  const texts = renderedTexts(draw.ops);
  assert.ok(texts.includes(DEX_EMPTY_FILTER_TEXT));
  assert.ok(texts.includes(DEX_CLEAR_FILTER_LABEL));
  assert.equal(texts.includes("暂无可收集项"), false);

  tapRect(page, layout.emptyActionRect);
  state = page.getState();
  assert.equal(state.view.statusFilter, "all");
  assert.equal(state.view.slotFilter, "all");
  assert.equal(state.view.sortMode, "default");
  assert.equal(state.scrollOffset, 0);
  assert.equal(state.view.entries.length, 4);
  assert.equal(JSON.stringify(saveOf(store)), before);

  // Sort button cycles default <-> unlockable-first.
  layout = layoutFor(page);
  tapRect(page, layout.sortButton.rect);
  assert.equal(page.getState().view.sortLabel, "解锁优先");
  assert.deepEqual(
    page.getState().view.entries.map((entry) => entry.id),
    ["eq_qinglongdao", "eq_zhangbashemao", "eq_xuantiejia", "eq_baguapao"],
  );
  layout = layoutFor(page);
  tapRect(page, layout.sortButton.rect);
  assert.equal(page.getState().view.sortLabel, "默认顺序");
});

test("B-03 interaction: card body opens bottom detail for all states; unlock action is direct with no confirm", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    },
  });
  let clock = 1000;
  const navigations = [];
  const page = createDexPage({
    tables,
    saveStore: store,
    now: () => clock,
    onNavigate(target) {
      navigations.push(target);
    },
  });
  page.__store = store;
  let layout = layoutFor(page);
  const zhangfeiCell = cardOf(layout, "gen_zhangfei");
  tapRect(page, null, bodyPoint(zhangfeiCell));
  let state = page.getState();
  assert.equal(state.modal?.type, "detail");
  assert.equal(state.modalStateId, "SCR03-D02");
  assert.equal(page.hasModalOpen(), true);
  assert.equal(state.feedback, null);
  assert.equal(saveOf(store).unlocked.generals.includes("gen_zhangfei"), false);
  // No confirm overlay/page exists; only the detail drawer is open.
  let detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhangfei");
  assert.equal(detail.canUnlock, true);
  let detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.primaryAction, "unlock");
  assert.equal(detailLayout.primaryLabel, "解锁");
  assert.ok(detailLayout.unlockButtonRect);
  assert.equal(detailLayout.closeHitRect.width, 88);
  assert.equal(detailLayout.closeVisualRect.width, 56);
  // Close via close button.
  tapRect(page, detailLayout.closeButtonRect);
  assert.equal(page.getState().modal, null);

  // Close via mask (above the bottom panel).
  layout = layoutFor(page);
  tapRect(page, null, bodyPoint(cardOf(layout, "gen_zhangfei")));
  detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhangfei");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  touch(page, "tap", 4, 4);
  assert.equal(page.getState().modal, null);

  // Unlock from card action band: direct, no confirm, keeps fragments/loadout.
  layout = layoutFor(page);
  const zhangfeiAgain = cardOf(layout, "gen_zhangfei");
  tapRect(page, zhangfeiAgain.actionBandRect);
  state = page.getState();
  assert.equal(state.modal, null);
  assert.equal(state.unlockCount, 1);
  assert.equal(state.feedback?.tone, "success");
  assert.equal(state.feedback?.canGoLoadout, true);
  assert.match(
    state.feedback?.message ?? "",
    /^张飞 已解锁，可前往阵容调整 ›$/,
  );
  assert.ok(state.highlight);
  assert.equal(state.hintClickable, true);
  assert.equal(state.hintText, state.feedback?.message);
  const saved = saveOf(store);
  assert.deepEqual(saved.unlocked.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.equal(saved.fragments.frag_zhangfei, 3);
  assert.deepEqual(saved.loadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(saved.loadout.equipment_by_general, {
    gen_guanyu: { weapon: null, armor: null },
  });
  const after = page.getState().view.entries.find((entry) => entry.id === "gen_zhangfei");
  assert.equal(after.state, "owned");
  assert.equal(after.badgeText, "已拥有 · 未上阵");
  assert.equal(page.getState().view.collectionText, "收集 2/7");

  // Success highlight lasts <=350ms, feedback lasts ~3.5s then restores hint.
  clock = 1349;
  assert.ok(page.getState().highlight);
  layout = layoutFor(page);
  assert.equal(cardOf(layout, "gen_zhangfei").highlighted, true);
  clock = 1350;
  assert.equal(page.getState().highlight, null);
  layout = layoutFor(page);
  assert.equal(cardOf(layout, "gen_zhangfei").highlighted, false);
  clock = 4499;
  assert.equal(page.getState().feedback?.tone, "success");
  clock = 4500;
  state = page.getState();
  assert.equal(state.feedback, null);
  assert.equal(state.hintClickable, false);
  assert.equal(state.hintText, "距解锁最近：诸葛亮 2/5（还差 3 片）");

  // Unlock from detail drawer: direct again, drawer stays and flips to go-loadout.
  const { store: store2 } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_zhangfei: 3 },
  });
  const nav2 = [];
  const page2 = createDexPage({
    tables,
    saveStore: store2,
    onNavigate(target) {
      nav2.push(target);
    },
  });
  layout = layoutFor(page2);
  tapRect(page2, null, bodyPoint(cardOf(layout, "gen_zhangfei")));
  detail = getDexDetail(catalog, saveOf(store2), "general", "gen_zhangfei");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  tapRect(page2, detailLayout.unlockButtonRect);
  state = page2.getState();
  assert.equal(state.modal?.type, "detail");
  assert.equal(state.unlockCount, 1);
  assert.equal(state.feedback?.tone, "success");
  assert.deepEqual(saveOf(store2).unlocked.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.equal(saveOf(store2).fragments.frag_zhangfei, 3);
  detail = getDexDetail(catalog, saveOf(store2), "general", "gen_zhangfei");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.primaryAction, "go-loadout");
  tapRect(page2, detailLayout.goLoadoutButtonRect);
  assert.equal(page2.getState().modal, null);
  assert.deepEqual(nav2, ["lineup"]);
});

test("B-03 interaction: unlock success hint bar navigates to lineup; reducedMotion disables highlight", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_zhangfei: 3 },
  });
  const navigations = [];
  const page = createDexPage({
    tables,
    saveStore: store,
    theme: createTheme({ reducedMotion: true }),
    onNavigate(target) {
      navigations.push(target);
    },
  });
  const layout = layoutFor(page, createTheme({ reducedMotion: true }));
  tapRect(page, cardOf(layout, "gen_zhangfei").actionBandRect);
  const state = page.getState();
  assert.equal(state.feedback?.tone, "success");
  assert.equal(state.highlight, null);
  assert.equal(state.hintClickable, true);
  assert.equal(state.hintText, state.feedback.message);
  const reducedLayout = layoutFor(page, createTheme({ reducedMotion: true }));
  assert.equal(reducedLayout.hintClickable, true);
  tapRect(page, reducedLayout.hintRect);
  assert.deepEqual(navigations, ["lineup"]);
  assert.equal(page.getState().feedback, null);
});

test("B-03 interaction: tapping success hint while detail drawer is open closes drawer and navigates", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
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
  page.__store = store;
  let layout = layoutFor(page);
  tapRect(page, null, bodyPoint(cardOf(layout, "gen_zhangfei")));
  let detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhangfei");
  let detailLayout = computeDexDetailLayout(createTheme(), detail);
  tapRect(page, detailLayout.unlockButtonRect);
  assert.equal(page.getState().modal?.type, "detail");
  assert.equal(page.getState().feedback?.tone, "success");
  assert.equal(page.getState().hintClickable, true);
  layout = layoutFor(page);
  assert.ok(layout.hintRect.y + layout.hintRect.height < detailLayout.panelRect.y);
  const hintCenter = centerOf(layout.hintRect);
  touch(page, "tap", hintCenter.x, hintCenter.y);
  assert.equal(page.getState().modal, null);
  assert.deepEqual(navigations, ["lineup"]);
});

test("B-03 interaction: unlock save failure shows inline failure, state unchanged, button remains usable", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    fragments: { frag_zhangfei: 3 },
  });
  const originalUpdate = store.update.bind(store);
  store.update = () => ({
    ok: false,
    code: "storage_failed",
    message: "quota exceeded",
  });
  const page = createDexPage({ tables, saveStore: store });
  let layout = layoutFor(page);
  tapRect(page, cardOf(layout, "gen_zhangfei").actionBandRect);
  let state = page.getState();
  assert.equal(state.feedback?.tone, "failure");
  assert.equal(state.feedback?.canGoLoadout, false);
  assert.equal(state.hintClickable, false);
  assert.match(state.feedback?.message ?? "", /保存失败：quota exceeded，未解锁/);
  assert.equal(state.highlight, null);
  assert.equal(state.modal, null);
  assert.equal(state.unlockCount, 0);
  assert.deepEqual(saveOf(store).unlocked.generals, ["gen_guanyu"]);
  const afterFailure = state.view.entries.find((entry) => entry.id === "gen_zhangfei");
  assert.equal(afterFailure.state, "unlockable");
  layout = layoutFor(page);
  assert.equal(cardOf(layout, "gen_zhangfei").actionKind, "unlock");
  assert.equal(cardOf(layout, "gen_zhangfei").actionLabel, "解锁");
  assert.ok(layout.hintText.startsWith("保存失败"));

  // Restore write path: same button retries immediately and succeeds.
  store.update = originalUpdate;
  tapRect(page, cardOf(layout, "gen_zhangfei").actionBandRect);
  state = page.getState();
  assert.equal(state.feedback?.tone, "success");
  assert.deepEqual(saveOf(store).unlocked.generals, ["gen_guanyu", "gen_zhangfei"]);
});

test("B-03 interaction: owned detail goes to lineup; locked detail only closes; back closes drawer first", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhugeliang: 2 },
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
  page.__store = store;
  let layout = layoutFor(page);
  const guanyuCell = cardOf(layout, "gen_guanyu");
  tapRect(page, null, bodyPoint(guanyuCell));
  let state = page.getState();
  assert.equal(state.modal?.type, "detail");
  assert.equal(state.modalStateId, "SCR03-D03");
  let detail = getDexDetail(catalog, saveOf(store), "general", "gen_guanyu");
  let detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.primaryAction, "go-loadout");
  assert.ok(detailLayout.goLoadoutButtonRect);
  assert.equal(detailLayout.stateLabelText, "已拥有");
  tapRect(page, detailLayout.goLoadoutButtonRect);
  assert.deepEqual(navigations, ["lineup"]);
  assert.equal(page.getState().modal, null);

  // Owned not-in-loadout badge appears in detail pill.
  layout = layoutFor(page);
  tapRect(page, null, bodyPoint(cardOf(layout, "gen_zhangfei")));
  detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhangfei");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.stateLabelText, "已拥有 · 未上阵");
  assert.match(detail.statusNote, /尚未上阵/);
  // System back closes the drawer first, does not report page back.
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().modal, null);
  assert.deepEqual(backs, []);

  // Locked detail: read-only, only close button, no fake go/unlock action.
  layout = layoutFor(page);
  tapRect(page, null, bodyPoint(cardOf(layout, "gen_zhugeliang")));
  state = page.getState();
  assert.equal(state.modal?.type, "detail");
  assert.equal(state.modalStateId, "SCR03-D01");
  detail = getDexDetail(catalog, saveOf(store), "general", "gen_zhugeliang");
  detailLayout = computeDexDetailLayout(createTheme(), detail);
  assert.equal(detailLayout.primaryAction, null);
  assert.equal(detailLayout.goLoadoutButtonRect, null);
  assert.equal(detailLayout.unlockButtonRect, null);
  assert.match(detail.statusNote, /还需 3 片碎片解锁/);
  assert.equal(saveOf(store).unlocked.generals.includes("gen_zhugeliang"), false);
  tapRect(page, detailLayout.closeButtonRect);
  assert.equal(page.getState().modal, null);

  // System back with no modal triggers page back callback.
  assert.equal(page.handleBack(), true);
  assert.deepEqual(backs, ["system"]);

  // Title area has no back button; tapping top-left does nothing.
  layout = layoutFor(page);
  assert.equal(hitTestDex(layout, 40, 40), null);
  assert.equal(touch(page, "tap", 40, 40), false);
  assert.deepEqual(backs, ["system"]);
});

test("B-03 hitTestDex exposes filters/sort/cell areas/empty/nav; nav 图鉴 is a no-op with no notice", () => {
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
  assert.equal(hitTestDex(layout, 40, 40), null);
  const statusChip = layout.statusFilters[1];
  const statusHit = hitTestDex(layout, statusChip.rect.x + 4, statusChip.rect.y + 4);
  assert.equal(statusHit.kind, "filter-status");
  assert.equal(statusHit.id, "unlockable");
  const sortHit = hitTestDex(
    layout,
    layout.sortButton.rect.x + 4,
    layout.sortButton.rect.y + 4,
  );
  assert.equal(sortHit.kind, "sort");
  const tabHit = hitTestDex(
    layout,
    layout.tabs[1].rect.x + 10,
    layout.tabs[1].rect.y + 10,
  );
  assert.equal(tabHit.kind, "tab");
  assert.equal(tabHit.tab, "equipment");

  const zhangfeiCell = cardOf(layout, "gen_zhangfei");
  const bodyHit = hitTestDex(layout, bodyPoint(zhangfeiCell).x, bodyPoint(zhangfeiCell).y);
  assert.equal(bodyHit.kind, "cell");
  assert.equal(bodyHit.state, "unlockable");
  assert.equal(bodyHit.area, "body");
  const actionHit = hitTestDex(
    layout,
    zhangfeiCell.actionVisualRect.x + 4,
    zhangfeiCell.actionVisualRect.y + 4,
  );
  assert.equal(actionHit.kind, "cell");
  assert.equal(actionHit.area, "action");

  const dexNav = layout.navItems.find((item) => item.id === "dex");
  const navHit = hitTestDex(layout, dexNav.rect.x + 12, dexNav.rect.y + 12);
  assert.equal(navHit.kind, "nav");
  assert.equal(navHit.id, "dex");
  tapRect(page, dexNav.rect);
  assert.equal(page.getState().lastNotice, null);
  assert.deepEqual(navigations, []);
  const lineupNav = layout.navItems.find((item) => item.id === "lineup");
  tapRect(page, lineupNav.rect);
  assert.deepEqual(navigations, ["lineup"]);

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

test("B-03 scrolling: >6 items scroll with drag threshold, clamp, clipped hit test and top reset", async () => {
  const scrollTables = tablesWithExtraGenerals(9);
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
  assert.equal(store.load().ok, true);
  const page = createDexPage({ tables: scrollTables, saveStore: store });
  let layout = layoutFor(page);
  assert.equal(layout.totalCellCount, 12);
  assert.ok(layout.maxScroll > 0);
  assert.equal(layout.visibleRowCount, 2);
  assert.equal(layout.hiddenCellCount, layout.totalCellCount - layout.cells.length);
  assert.ok(layout.cells.length >= 6);
  assert.ok(layout.scrollIndicatorRect);
  // Hidden entries are reachable at max scroll.
  const maxed = computeDexLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
    view: page.getState().view,
    scrollOffset: layout.maxScroll,
  });
  assert.equal(maxed.scrollOffset, layout.maxScroll);
  assert.ok(maxed.cells.some((cell) => cell.entry.id === "gen_extra_8"));
  assert.ok(
    maxed.cells.every((cell) => cell.rect.y + cell.rect.height <= maxed.gridRect.y + maxed.gridRect.height + 0.01),
  );
  const lastCell = maxed.cells.find((cell) => cell.entry.id === "gen_extra_8");
  assert.ok(lastCell.rect.y >= maxed.gridRect.y);
  const lastHit = hitTestDex(
    maxed,
    bodyPoint(lastCell).x,
    bodyPoint(lastCell).y,
  );
  assert.equal(lastHit.kind, "cell");
  assert.equal(lastHit.id, "gen_extra_8");

  // Small move (<=12) does not scroll; tap still works.
  const startPoint = { x: 200, y: layout.gridRect.y + 200 };
  touch(page, "start", startPoint.x, startPoint.y);
  touch(page, "move", startPoint.x, startPoint.y - 8);
  assert.equal(page.getState().scrollOffset, 0);
  touch(page, "end", startPoint.x, startPoint.y - 8);
  assert.equal(page.getState().scrollOffset, 0);

  // Drag >12px scrolls; tap right after drag is suppressed.
  touch(page, "start", startPoint.x, startPoint.y);
  touch(page, "move", startPoint.x, startPoint.y - 200, { pointerId: 1 });
  touch(page, "end", startPoint.x, startPoint.y - 200, { pointerId: 1 });
  assert.equal(page.getState().scrollOffset, 200);
  layout = layoutFor(page);
  assert.equal(layout.scrollOffset, 200);
  // Cell partially above grid is not hittable outside grid.
  const topCell = layout.cells[0];
  assert.ok(topCell.rect.y < layout.gridRect.y);
  assert.equal(hitTestDex(layout, topCell.rect.x + 10, layout.gridRect.y - 4), null);
  // Tap after drag suppressed.
  const visibleCell = layout.cells.find(
    (cell) => cell.rect.y >= layout.gridRect.y && cell.rect.y + cell.rect.height <= layout.gridRect.y + layout.gridRect.height,
  );
  const tapPoint = bodyPoint(visibleCell);
  touch(page, "tap", tapPoint.x, tapPoint.y);
  assert.equal(page.getState().modal, null);
  // Next tap opens detail.
  touch(page, "tap", tapPoint.x, tapPoint.y);
  assert.equal(page.getState().modal?.type, "detail");
  page.closeModal();

  // Clamp at max scroll.
  touch(page, "start", startPoint.x, startPoint.y);
  touch(page, "move", startPoint.x, startPoint.y - 5000, { pointerId: 1 });
  touch(page, "end", startPoint.x, startPoint.y - 5000, { pointerId: 1 });
  assert.equal(page.getState().scrollOffset, layout.maxScroll);

  // Changing filter resets scroll to top (new gesture starts after drag).
  touch(page, "start", 10, 10);
  touch(page, "end", 10, 10);
  layout = layoutFor(page);
  tapRect(
    page,
    layout.statusFilters.find((chip) => chip.id === "locked").rect,
  );
  assert.equal(page.getState().scrollOffset, 0);
  // Switching tab also resets scroll.
  touch(page, "start", startPoint.x, startPoint.y);
  touch(page, "move", startPoint.x, startPoint.y - 200, { pointerId: 1 });
  touch(page, "end", startPoint.x, startPoint.y - 200, { pointerId: 1 });
  assert.ok(page.getState().scrollOffset > 0);
  touch(page, "start", 10, 10);
  touch(page, "end", 10, 10);
  layout = layoutFor(page);
  tapRect(page, layout.statusFilters.find((chip) => chip.id === "all").rect);
  layout = layoutFor(page);
  tapRect(page, layout.tabs[1].rect);
  assert.equal(page.getState().scrollOffset, 0);
  assert.equal(page.getState().tab, "equipment");
});

test("B-03 config error fallback: page renders inline error and 返回 without crashing", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
  assert.equal(store.load().ok, true);
  const brokenTables = { ...tables, drops_unlocks: undefined };
  const backs = [];
  const page = createDexPage({
    tables: brokenTables,
    saveStore: store,
    onBackRequested(source) {
      backs.push(source);
    },
  });
  const state = page.getState();
  assert.ok(state.configError && state.configError.length > 0);
  assert.equal(page.getCatalog(), null);
  assert.equal(state.view.isEmpty, true);
  const layout = layoutFor(page);
  assert.equal(layout.emptyMode, "error");
  assert.equal(layout.emptyText, DEX_ERROR_TEXT);
  assert.equal(layout.emptyActionLabel, DEX_BACK_LABEL);
  assert.ok(layout.emptyActionRect);
  assert.equal(layout.tabs.length, 0);
  assert.equal(layout.statusFilters.length, 0);
  assert.equal(layout.titleHintText, "");
  const draw = createRecordingContext();
  drawDex(draw.context, createTheme(), layout);
  const texts = renderedTexts(draw.ops);
  assert.ok(texts.includes(DEX_ERROR_TEXT));
  assert.ok(texts.includes(DEX_BACK_LABEL));
  assert.equal(texts.includes("前往阵容"), false);
  tapRect(page, layout.emptyActionRect);
  assert.deepEqual(backs, ["error"]);
});

test("B-03 detail layout: bottom drawer, max 72% height, fixed header/footer, scrollable content and large text", () => {
  const save = saveLike({
    generals: ["gen_guanyu"],
    fragments: { frag_zhugeliang: 1 },
  });
  const baseDetail = getDexDetail(catalog, save, "general", "gen_zhugeliang");
  const longDetail = fakeDetail(baseDetail, {
    lines: Array.from({ length: 40 }, (_, index) => `说明行 ${index + 1}`),
    statusNote: "还需要继续收集碎片才能解锁该对象。",
    canUnlock: false,
    canGoToLoadout: false,
  });
  const layout = computeDexDetailLayout(createTheme(), longDetail, {
    logicalHeight: LOGICAL_HEIGHT,
    safeTop: 88,
    safeBottom: 32,
  });
  const maxHeight = Math.floor(LOGICAL_HEIGHT * 0.72);
  assert.equal(layout.panelRect.width, LOGICAL_WIDTH);
  assert.equal(layout.panelRect.height, maxHeight);
  assert.equal(layout.panelRect.y, LOGICAL_HEIGHT - maxHeight);
  assert.equal(layout.headerRect.y, layout.panelRect.y);
  assert.equal(layout.footerRect.y + layout.footerRect.height, LOGICAL_HEIGHT);
  assert.ok(layout.maxScroll > 0);
  assert.equal(layout.scrollOffset, 0);
  assert.equal(layout.primaryAction, null);
  assert.equal(layout.primaryButtonRect, null);
  assert.equal(layout.closeHitRect.width, 88);
  assert.equal(layout.closeVisualRect.width, 56);
  const scrolled = computeDexDetailLayout(createTheme(), longDetail, {
    logicalHeight: LOGICAL_HEIGHT,
    safeTop: 88,
    safeBottom: 32,
    scrollOffset: 200,
  });
  assert.equal(scrolled.scrollOffset, 200);
  assert.equal(scrolled.infoTop, layout.infoTop - 200);
  assert.equal(scrolled.statusTop, layout.statusTop - 200);
  assert.equal(scrolled.headerRect.y, layout.headerRect.y);
  assert.equal(scrolled.footerRect.y, layout.footerRect.y);
  const clamped = computeDexDetailLayout(createTheme(), longDetail, {
    logicalHeight: LOGICAL_HEIGHT,
    safeTop: 88,
    safeBottom: 32,
    scrollOffset: 99999,
  });
  assert.equal(clamped.scrollOffset, clamped.maxScroll);
  assert.equal(
    hitTestDexDetail(layout, 10, layout.panelRect.y - 4).kind,
    "dismiss",
  );
  assert.equal(
    hitTestDexDetail(layout, layout.closeHitRect.x + 4, layout.closeHitRect.y + 4).kind,
    "close",
  );
  assert.equal(
    hitTestDexDetail(layout, layout.closeButtonRect.x + 4, layout.closeButtonRect.y + 4).kind,
    "close",
  );

  // Large text: title/pill/close do not overlap; content lines may scroll.
  const largeTheme = createTheme({ largeText: true, highContrast: true });
  const largeLayout = computeDexDetailLayout(largeTheme, longDetail, {
    logicalHeight: LOGICAL_HEIGHT,
    safeTop: 88,
    safeBottom: 32,
  });
  assert.ok(
    largeLayout.titleX + largeLayout.titleFontSize * 2 <=
      largeLayout.stateLabelRect.x + 0.01,
  );
  assert.ok(
    largeLayout.stateLabelRect.x + largeLayout.stateLabelRect.width <=
      largeLayout.closeHitRect.x - 8 + 0.01,
  );
  assert.ok(largeLayout.maxScroll > 0);
  assert.equal(largeLayout.primaryAction, null);
});

test("B-03 openDexPage integrates app page stack, direct unlock feedback and back pop", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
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
  assert.equal(page.hasModalOpen(), false);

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
  const zhangfeiCell = cardOf(layout, "gen_zhangfei");
  const actionCenter = centerOf(zhangfeiCell.actionBandRect);
  tapLogical(actionCenter.x, actionCenter.y);
  assert.equal(unlocked.length, 1);
  assert.deepEqual(unlocked[0].lists.generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.equal(store.getState().save.fragments.frag_zhangfei, 3);
  assert.equal(app.getState().overlays.length, 0);
  assert.equal(page.getState().feedback?.tone, "success");
  assert.equal(page.getState().highlight?.id, "gen_zhangfei");
  assert.equal(page.hasModalOpen(), false);

  // Clicking the temporary hint bar navigates to lineup.
  layout = layoutFor(page);
  assert.equal(layout.hintClickable, true);
  const hintCenter = centerOf(layout.hintRect);
  tapLogical(hintCenter.x, hintCenter.y);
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
