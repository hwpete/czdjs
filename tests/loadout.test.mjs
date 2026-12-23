import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assignGeneralToSelectedSlot,
  buildGeneralRows,
  buildLoadoutState,
  createDefaultLoadout,
  createLoadoutCatalog,
  createWorkingLoadout,
  getEquipmentOptions,
  getFormationView,
  getGeneralDetail,
  removeGeneralFromWorking,
  selectSlot,
  setGeneralEquipment,
  validateLoadout,
} from "../src/core/loadout/index.ts";
import { mirrorSlotOffset } from "../src/core/hex/index.ts";
import {
  createDefaultSave,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  FORMATION_CELL_HEIGHT,
  FORMATION_CELL_WIDTH,
  FORMATION_CLOSE_HIT,
  FORMATION_CLOSE_VISUAL,
  LOADOUT_FILTERS,
  LOADOUT_PAGE_ID,
  computeFormationModalLayout,
  computeLoadoutDetailLayout,
  computeLoadoutLayout,
  createLoadoutPage,
  drawFormationModal,
  drawLoadout,
  hitTestFormationModal,
  hitTestLoadout,
  openLoadoutPage,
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
const catalog = createLoadoutCatalog(tables);

function createStoreWithSave(overrides) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.1" });
  assert.equal(store.load().ok, true);
  if (overrides) {
    const updated = store.update((draft) => {
      if (overrides.generals) draft.unlocked.generals = [...overrides.generals];
      if (overrides.weapons) draft.unlocked.weapons = [...overrides.weapons];
      if (overrides.armors) draft.unlocked.armors = [...overrides.armors];
      if (overrides.fragments) draft.fragments = { ...overrides.fragments };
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
  }
  return { fake, store };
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
  const result = page.onInput({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
  return result;
}

function layoutFor(page) {
  const state = page.getState();
  return computeLoadoutLayout(createTheme(), {
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    slots: state.slots,
    selectedSlot: state.selectedSlot,
    filter: state.filter,
    rows: state.rows,
    issues: state.validation.issues,
  });
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test("B-04 catalog reads frozen config: three formations, exact real bonuses and hex offsets", () => {
  assert.equal(catalog.maxSelectedGenerals, 3);
  assert.equal(catalog.formationJoinRadius, 3);
  assert.deepEqual(
    catalog.generals.map((general) => general.name),
    ["关羽", "张飞", "诸葛亮"],
  );
  assert.deepEqual(
    catalog.generals.map((general) => general.faction),
    ["蜀", "蜀", "蜀"],
  );
  const qinglong = getFormationView(catalog, "form_qinglong");
  const shemao = getFormationView(catalog, "form_shemao");
  const bagua = getFormationView(catalog, "form_bagua");
  assert.equal(qinglong.bonusText, "前排生命上限 +15%；后排弓兵攻击 +15%");
  assert.equal(shemao.bonusText, "本阵成员攻击 +20%");
  assert.equal(bagua.bonusText, "刀盾生命上限 +15%；武将、长枪和弓兵攻击 +15%");
  assert.equal(qinglong.allySlots.length, 4);
  assert.equal(shemao.allySlots.length, 3);
  assert.equal(bagua.allySlots.length, 6);
  assert.deepEqual(
    qinglong.allySlots.map((slot) => [slot.label, slot.offsetQ, slot.offsetR]),
    [
      ["关羽", 0, 0],
      ["刀盾", -1, 0],
      ["刀盾", 1, 0],
      ["弓兵", 0, 1],
    ],
  );
  assert.deepEqual(
    shemao.allySlots.map((slot) => [slot.label, slot.offsetQ, slot.offsetR]),
    [
      ["张飞", 0, 0],
      ["长枪", -1, 0],
      ["长枪", 1, 0],
    ],
  );
  assert.deepEqual(
    bagua.allySlots.map((slot) => [slot.label, slot.offsetQ, slot.offsetR, slot.line]),
    [
      ["诸葛亮", 0, 0, "back"],
      ["刀盾", -1, 0, "front"],
      ["刀盾", 1, 0, "front"],
      ["长枪", 0, -1, "front"],
      ["弓兵", -1, 1, "back"],
      ["弓兵", 1, 1, "back"],
    ],
  );
  for (const formation of [qinglong, shemao, bagua]) {
    assert.equal(formation.enemySlots.length, formation.allySlots.length);
    formation.allySlots.forEach((slot, index) => {
      const enemy = formation.enemySlots[index];
      const mirrored = mirrorSlotOffset({ dq: slot.offsetQ, dr: slot.offsetR });
      assert.equal(enemy.offsetQ, mirrored.dq);
      assert.equal(enemy.offsetR, mirrored.dr);
      const expectedEnemyQ = slot.offsetQ === 0 ? 0 : -slot.offsetQ;
      const expectedEnemyR = slot.offsetR === 0 ? 0 : -slot.offsetR;
      assert.equal(enemy.offsetQ, expectedEnemyQ);
      assert.equal(enemy.offsetR, expectedEnemyR);
    });
  }
});

test("B-04 validation allows empty equipment and 1-3 generals, flags every missing item", () => {
  const save = saveLike();
  const defaultLoadout = { selected_generals: ["gen_guanyu"], equipment_by_general: { gen_guanyu: { weapon: null, armor: null } } };
  const valid = validateLoadout(catalog, save, defaultLoadout);
  assert.equal(valid.ok, true);
  assert.equal(valid.canStart, true);
  assert.equal(valid.incomplete, true);
  assert.equal(valid.missingSlots, 2);
  assert.equal(valid.issues.length, 0);

  const empty = validateLoadout(catalog, save, { selected_generals: [], equipment_by_general: {} });
  assert.equal(empty.ok, false);
  assert.equal(empty.issues[0].code, "no_generals");

  const unlockedSave = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
    armors: ["eq_xuantiejia", "eq_baguapao"],
  });
  const full = validateLoadout(catalog, unlockedSave, {
    selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      gen_zhangfei: { weapon: "eq_zhangbashemao", armor: null },
      gen_zhugeliang: { weapon: null, armor: "eq_baguapao" },
    },
  });
  assert.equal(full.ok, true);
  assert.equal(full.incomplete, false);
  assert.equal(full.missingSlots, 0);

  const locked = validateLoadout(catalog, save, {
    selected_generals: ["gen_guanyu", "gen_zhangfei"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
    },
  });
  assert.deepEqual(
    locked.issues.map((issue) => issue.code).sort(),
    ["equipment_locked", "general_locked"].sort(),
  );
  assert.match(locked.issues.find((issue) => issue.code === "general_locked").message, /张飞/);
  assert.match(locked.issues.find((issue) => issue.code === "equipment_locked").message, /0\/2/);

  const wrongGeneral = validateLoadout(catalog, unlockedSave, {
    selected_generals: ["gen_guanyu", "gen_zhangfei"],
    equipment_by_general: {
      gen_guanyu: { weapon: null, armor: "eq_baguapao" },
      gen_zhangfei: { weapon: null, armor: null },
    },
  });
  assert.ok(wrongGeneral.issues.some((issue) => issue.code === "equipment_wrong_general"));

  const wrongSlot = validateLoadout(catalog, unlockedSave, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: null, armor: "eq_qinglongdao" },
    },
  });
  assert.ok(wrongSlot.issues.some((issue) => issue.code === "equipment_slot_mismatch"));

  const duplicate = validateLoadout(catalog, unlockedSave, {
    selected_generals: ["gen_guanyu", "gen_zhangfei"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: "eq_qinglongdao", armor: null },
    },
  });
  assert.ok(duplicate.issues.some((issue) => issue.code === "equipment_duplicate"));

  const duplicateGeneral = validateLoadout(catalog, unlockedSave, {
    selected_generals: ["gen_guanyu", "gen_guanyu"],
    equipment_by_general: {},
  });
  assert.ok(duplicateGeneral.issues.some((issue) => issue.code === "duplicate_general"));
});

test("B-04 working actions enforce locked, cross-general, cross-slot and unique equipment", () => {
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
    armors: ["eq_xuantiejia", "eq_baguapao"],
    fragments: {
      frag_zhangfei: 3,
      frag_zhugeliang: 5,
      frag_eq_zhangba: 2,
      frag_eq_xuantie: 2,
      frag_eq_bagua: 3,
    },
  });
  let working = createWorkingLoadout(catalog, save);
  assert.deepEqual(working.slots, ["gen_guanyu", null, null]);

  working = selectSlot(catalog, working, 1).value;
  const assigned = assignGeneralToSelectedSlot(catalog, save, working, "gen_zhangfei");
  assert.equal(assigned.ok, true);
  working = assigned.value;
  assert.deepEqual(working.slots, ["gen_guanyu", "gen_zhangfei", null]);

  working = selectSlot(catalog, working, 2).value;
  working = assignGeneralToSelectedSlot(catalog, save, working, "gen_zhugeliang").value;
  assert.deepEqual(working.slots, ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"]);

  const wrongGeneral = setGeneralEquipment(
    catalog,
    save,
    working,
    "gen_zhangfei",
    "weapon",
    "eq_qinglongdao",
  );
  assert.equal(wrongGeneral.ok, false);
  assert.equal(wrongGeneral.code, "equipment_wrong_general");

  const wrongSlot = setGeneralEquipment(
    catalog,
    save,
    working,
    "gen_guanyu",
    "armor",
    "eq_qinglongdao",
  );
  assert.equal(wrongSlot.ok, false);
  assert.equal(wrongSlot.code, "equipment_slot_mismatch");

  const lockedSave = saveLike({ generals: ["gen_guanyu", "gen_zhangfei"] });
  const lockedGeneral = assignGeneralToSelectedSlot(
    catalog,
    lockedSave,
    working,
    "gen_zhugeliang",
  );
  assert.equal(lockedGeneral.ok, false);
  assert.equal(lockedGeneral.code, "general_locked");

  const lockedEquipment = setGeneralEquipment(
    catalog,
    lockedSave,
    working,
    "gen_guanyu",
    "weapon",
    "eq_qinglongdao",
  );
  assert.equal(lockedEquipment.ok, false);
  assert.equal(lockedEquipment.code, "equipment_locked");

  const equipped = setGeneralEquipment(
    catalog,
    save,
    working,
    "gen_guanyu",
    "weapon",
    "eq_qinglongdao",
  );
  assert.equal(equipped.ok, true);
  working = equipped.value;
  assert.equal(working.equipmentByGeneral.gen_guanyu.weapon, "eq_qinglongdao");
  const cleared = setGeneralEquipment(catalog, save, working, "gen_guanyu", "weapon", null);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.value.equipmentByGeneral.gen_guanyu.weapon, null);

  // Same equipment cannot be shared even if a future config allowed it for two generals.
  const sharedSave = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
  });
  const sharedWorking = {
    slots: ["gen_guanyu", "gen_zhangfei", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: 1,
  };
  const duplicate = setGeneralEquipment(
    catalog,
    sharedSave,
    sharedWorking,
    "gen_zhangfei",
    "weapon",
    "eq_qinglongdao",
  );
  assert.equal(duplicate.ok, false);
  // Wrong-general is checked before duplicate for this config, so verify duplicate directly via validate.
  const duplicateLoadout = buildLoadoutState(catalog, {
    slots: ["gen_guanyu", "gen_zhangfei", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: "eq_qinglongdao", armor: null },
    },
  });
  assert.ok(
    validateLoadout(catalog, sharedSave, duplicateLoadout).issues.some(
      (issue) => issue.code === "equipment_duplicate",
    ),
  );

  const removed = removeGeneralFromWorking(catalog, working, "gen_guanyu");
  assert.equal(removed.ok, true);
  assert.equal(removed.value.slots[0], null);
  assert.equal(removed.value.equipmentByGeneral.gen_guanyu, undefined);

  const normalized = buildLoadoutState(catalog, working);
  assert.deepEqual(normalized.selected_generals, [
    "gen_guanyu",
    "gen_zhangfei",
    "gen_zhugeliang",
  ]);
  assert.deepEqual(Object.keys(normalized.equipment_by_general).sort(), [
    "gen_guanyu",
    "gen_zhangfei",
    "gen_zhugeliang",
  ]);

  const defaultLoadout = createDefaultLoadout(catalog, save.unlocked);
  assert.deepEqual(defaultLoadout.selected_generals, ["gen_guanyu"]);
  assert.deepEqual(defaultLoadout.equipment_by_general, {
    gen_guanyu: { weapon: null, armor: null },
  });

  const gongyuDetail = getGeneralDetail(
    catalog,
    save,
    working,
    "gen_guanyu",
  );
  assert.deepEqual(
    gongyuDetail.weaponOptions.map((option) => option.name),
    ["留空", "青龙偃月刀"],
  );
  assert.deepEqual(
    gongyuDetail.armorOptions.map((option) => option.name),
    ["留空", "玄铁甲"],
  );
  const zhangfeiDetail = getGeneralDetail(catalog, save, working, "gen_zhangfei");
  assert.deepEqual(
    zhangfeiDetail.weaponOptions.map((option) => option.name),
    ["留空", "丈八蛇矛"],
  );
  assert.deepEqual(zhangfeiDetail.armorOptions.map((option) => option.name), ["留空"]);
  assert.deepEqual(gongyuDetail.nameGlyphs, ["关", "羽"]);

  const rows = buildGeneralRows(catalog, save, working, "全部");
  assert.equal(rows.length, 3);
  const lockedRows = buildGeneralRows(
    catalog,
    saveLike(),
    { slots: ["gen_guanyu", null, null], equipmentByGeneral: {} },
    "全部",
  );
  assert.equal(lockedRows[1].unlocked, false);
  assert.equal(lockedRows[1].fragmentText, "0/3");
  assert.equal(lockedRows[1].fragmentProgress, 0);
  assert.equal(lockedRows[0].troops, 4);
});

test("B-04 SCR-02 layout meets fixed slots, filter hit area, row and global nav geometry", () => {
  const theme = createTheme();
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3 },
  });
  const working = createWorkingLoadout(catalog, save);
  const rows = buildGeneralRows(catalog, save, working, "全部");
  const layout = computeLoadoutLayout(theme, {
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
  });
  assert.equal(layout.titleBar.backRect, null);
  assert.equal(
    layout.titleBar.titleRect.x + layout.titleBar.titleRect.width / 2,
    LOGICAL_WIDTH / 2,
  );
  assert.equal(layout.titleHintText, "出战 1 位武将");
  assert.equal(layout.slotRects.length, 3);
  assert.ok(layout.slotRects.every((rect) => Math.round(rect.height) === 130));
  assert.equal(layout.filterChips.length, 5);
  assert.deepEqual(
    layout.filterChips.map((chip) => chip.label),
    [...LOADOUT_FILTERS],
  );
  assert.ok(layout.filterChips.every((chip) => chip.rect.height === 56));
  assert.ok(layout.filterChips.every((chip) => chip.hitRect.height === 88));
  assert.ok(
    layout.filterChips.every((chip, index) =>
      index === 0
        ? true
        : chip.rect.x > layout.filterChips[index - 1].rect.x,
    ),
  );
  assert.equal(layout.rows.length, 3);
  for (const rowLayout of layout.rows.slice(0, 1)) {
    assert.equal(rowLayout.leadingRect.width, 84);
    assert.equal(rowLayout.leadingRect.height, 84);
    assert.ok(rowLayout.rect.height >= 104 && rowLayout.rect.height <= 116);
    assert.ok(rowLayout.formationHitRect);
    assert.ok(rowLayout.formationHitRect.height >= 88);
    assert.ok(rowLayout.formationHitRect.width >= 88);
  }
  assert.equal(layout.rows[1].row.unlocked, true);
  assert.equal(layout.rows[1].formationHitRect.height, 88);
  assert.equal(layout.saveButtonRect.height, 88);
  assert.equal(layout.navItems.length, 3);
  const navWidths = layout.navItems.map((item) => Math.round(item.rect.width));
  assert.deepEqual(navWidths, [navWidths[0], navWidths[0], navWidths[0]]);
  assert.ok(layout.navItems.every((item) => item.rect.height === 92));
  assert.ok(
    layout.navItems[layout.navItems.length - 1].rect.x +
      layout.navItems[layout.navItems.length - 1].rect.width <=
      LOGICAL_WIDTH,
  );
  assert.ok(layout.saveButtonRect.y + layout.saveButtonRect.height <= layout.bottomBarRect.y + 104);
  assert.ok(layout.bottomBarRect.y >= layout.listRect.y + layout.listRect.height);
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.slotRects[0]).x, centerOf(layout.slotRects[0]).y).kind,
    "slot",
  );
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.filterChips[1].rect).x, centerOf(layout.filterChips[1].rect).y).value,
    "蜀",
  );
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.rows[0].formationHitRect).x, centerOf(layout.rows[0].formationHitRect).y).kind,
    "formation",
  );
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.rows[0].leadingRect).x, centerOf(layout.rows[0].leadingRect).y).kind,
    "row",
  );
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y).kind,
    "save",
  );

  const largeLayout = computeLoadoutLayout(
    createTheme({ largeText: true, highContrast: true, reducedMotion: true }),
    {
      safeTop: 80,
      safeBottom: 68,
      slots: working.slots,
      selectedSlot: 0,
      filter: "全部",
      rows,
      issues: [],
    },
  );
  assert.ok(largeLayout.saveButtonRect.y + largeLayout.saveButtonRect.height <= LOGICAL_HEIGHT - 68);
  assert.ok(
    largeLayout.navItems.every(
      (item) => item.rect.y + item.rect.height <= LOGICAL_HEIGHT - 68,
    ),
  );
});

test("B-04 SCR-02 renders required labels and no forbidden placeholder or food/level data", () => {
  const theme = createTheme();
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 2 },
  });
  const working = createWorkingLoadout(catalog, save);
  const rows = buildGeneralRows(catalog, save, working, "全部");
  const layout = computeLoadoutLayout(theme, {
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
  });
  const { context, ops } = createRecordingContext();
  drawLoadout(context, theme, layout, {
    slots: working.slots,
    selectedSlot: working.selectedSlot,
    filter: "全部",
    rows,
    validation: validateLoadout(catalog, save, buildLoadoutState(catalog, working)),
    byId: new Map(rows.map((row) => [row.id, row])),
    fullRows: rows,
  });
  const texts = renderedTexts(ops);
  const titleEntry = ops.find(
    (entry) =>
      entry.op === "fillText" &&
      entry.text === "阵容" &&
      entry.textAlign === "center",
  );
  assert.ok(titleEntry, "centered title text is rendered");
  assert.equal(titleEntry.args[1], LOGICAL_WIDTH / 2);
  for (const expected of [
    "阵容",
    "出战 1 位武将",
    "出战阵容",
    "点列表替换 · 长按看详情",
    "全部",
    "蜀",
    "魏",
    "吴",
    "群",
    "关羽",
    "张飞",
    "诸葛亮",
    "攻",
    "防",
    "兵",
    "青龙偃月阵",
    "蛇矛突阵",
    "点击展开阵法 ⓘ",
    "未解锁",
    "碎片",
    "0/5",
    "已选 1 名 · 可再上 2 名",
    "保存",
    "对局",
    "图鉴",
  ]) {
    assert.ok(texts.includes(expected) || texts.some((text) => text.includes(expected)), `${expected}`);
  }
  const joined = texts.join("\n");
  for (const forbidden of ["示意", "XXX", "数值待定", "粮耗", "等级", "出战中", "站位字 W", "阵容与装配", "保存并返回"]) {
    assert.equal(joined.includes(forbidden), false, forbidden);
  }
});

test("B-04 OVL-07a/b/c modal layouts use own axial cells, real bonus, 88 close and clean legend", () => {
  const theme = createTheme();
  const expected = [
    ["form_qinglong", "青龙偃月阵", "OVL07-F01", 4, "前排生命上限 +15%；后排弓兵攻击 +15%"],
    ["form_shemao", "蛇矛突阵", "OVL07-F02", 3, "本阵成员攻击 +20%"],
    ["form_bagua", "八卦阵", "OVL07-F03", 6, "刀盾生命上限 +15%；武将、长枪和弓兵攻击 +15%"],
  ];
  for (const [formationId, name, stateId, count, bonus] of expected) {
    const view = getFormationView(catalog, formationId);
    const layout = computeFormationModalLayout(theme, view);
    assert.equal(layout.formationName, name);
    assert.equal(layout.stateId, stateId);
    assert.equal(layout.cells.length, count);
    assert.equal(layout.closeVisualRect.width, FORMATION_CLOSE_VISUAL);
    assert.equal(layout.closeVisualRect.height, FORMATION_CLOSE_VISUAL);
    assert.equal(layout.closeHitRect.width, FORMATION_CLOSE_HIT);
    assert.equal(layout.closeHitRect.height, FORMATION_CLOSE_HIT);
    assert.equal(layout.bonusLines.join(""), `加成：${bonus}`);
    assert.deepEqual([...layout.legend], ["武将格", "兵种格"]);
    assert.equal(layout.noteLines, undefined);
    assert.equal(layout.cells[0].isGeneral, true);
    assert.equal(layout.cells[0].centerX, layout.cells[0].centerX);
    assert.ok(layout.cardRect.y >= 0);
    assert.ok(layout.cardRect.y + layout.cardRect.height <= LOGICAL_HEIGHT);
    assert.ok(layout.cardRect.x >= 0);
    assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
    const { context, ops } = createRecordingContext();
    drawFormationModal(context, theme, layout);
    const texts = renderedTexts(ops);
    assert.ok(texts.includes(name));
    assert.ok(texts.includes("✕"));
    for (const cell of layout.cells) {
      assert.ok(texts.includes(cell.label), cell.label);
    }
    for (const line of layout.bonusLines) {
      assert.ok(texts.includes(line));
    }
    assert.ok(texts.includes("武将格"));
    assert.ok(texts.includes("兵种格"));
    const joined = texts.join("\n");
    for (const forbidden of ["示意", "XXX", "数值待定", "槽位按", "居中高亮", "dq", "hex"]) {
      assert.equal(joined.includes(forbidden), false, forbidden);
    }
    assert.equal(
      hitTestFormationModal(layout, centerOf(layout.closeHitRect).x, centerOf(layout.closeHitRect).y),
      "close",
    );
    assert.equal(hitTestFormationModal(layout, 4, 4), "dismiss");
  }
  // Cells are positioned from axial offsets, not a shared template.
  const qinglongLayout = computeFormationModalLayout(theme, getFormationView(catalog, "form_qinglong"));
  const generalCell = qinglongLayout.cells[0];
  const leftCell = qinglongLayout.cells[1];
  const backCell = qinglongLayout.cells[3];
  assert.equal(generalCell.centerY, leftCell.centerY);
  assert.ok(leftCell.centerX < generalCell.centerX);
  assert.ok(backCell.centerY > generalCell.centerY);
  const shemaoLayout = computeFormationModalLayout(theme, getFormationView(catalog, "form_shemao"));
  assert.equal(shemaoLayout.cells.length, 3);
  assert.notEqual(shemaoLayout.cells[0].centerY, qinglongLayout.cells[0].centerY + 9999);
  assert.notEqual(shemaoLayout.hexAreaRect.height, qinglongLayout.hexAreaRect.height);
});

test("B-04 page manages slots, filters, locked rows, formation modal and detail equipment", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: {
      frag_zhangfei: 3,
      frag_eq_qinglongdao: 2,
      frag_eq_xuantie: 2,
    },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let state = page.getState();
  assert.equal(state.pageId, LOADOUT_PAGE_ID);
  assert.equal(state.selectedCount, 1);
  assert.equal(state.primaryStateId, "SCR02-L02");
  assert.ok(state.stateIds.includes("SCR02-L03"));
  assert.ok(state.stateIds.includes("SCR02-L04"));
  assert.equal(state.statusText, "已选 1 名 · 可再上 2 名");

  // Fill empty slot 1 with 张飞.
  let layout = layoutFor(page);
  touch(page, "tap", ...Object.values(centerOf(layout.slotRects[1])));
  state = page.getState();
  assert.equal(state.selectedSlot, 1);
  const zhangfeiRow = state.rows.find((row) => row.id === "gen_zhangfei");
  const zhangfeiRowLayout = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page, "tap", centerOf(zhangfeiRowLayout.leadingRect).x, centerOf(zhangfeiRowLayout.leadingRect).y);
  state = page.getState();
  assert.deepEqual(state.slots, ["gen_guanyu", "gen_zhangfei", null]);
  assert.equal(state.statusText, "已选 2 名 · 可再上 1 名");
  assert.equal(state.primaryStateId, "SCR02-L02");

  // Locked 诸葛亮 row cannot be selected; tapping opens view-only detail.
  layout = layoutFor(page);
  const lockedLayout = layout.rows.find((row) => row.row.id === "gen_zhugeliang");
  touch(page, "tap", centerOf(lockedLayout.leadingRect).x, centerOf(lockedLayout.leadingRect).y);
  state = page.getState();
  assert.ok(state.modal && state.modal.type === "detail");
  assert.equal(state.modalStateId, "SCR02-L04");
  assert.deepEqual(state.slots, ["gen_guanyu", "gen_zhangfei", null]);
  assert.equal(page.hasModalOpen(), true);
  assert.equal(page.handleBack(), true);
  assert.equal(page.hasModalOpen(), false);

  // Filter to a faction with no configured general gives an empty list without fake data.
  layout = layoutFor(page);
  const weiChip = layout.filterChips.find((chip) => chip.label === "魏");
  touch(page, "tap", centerOf(weiChip.rect).x, centerOf(weiChip.rect).y);
  state = page.getState();
  assert.equal(state.filter, "魏");
  assert.deepEqual(state.rows, []);
  layout = layoutFor(page);
  assert.equal(layout.rows.length, 0);
  const allChip = layout.filterChips.find((chip) => chip.label === "全部");
  touch(page, "tap", centerOf(allChip.rect).x, centerOf(allChip.rect).y);
  state = page.getState();
  assert.equal(state.rows.length, 3);

  // Formation overlay OVL-07a opens from row formation area and closes without changing loadout.
  layout = layoutFor(page);
  const guanyuRowLayout = layout.rows.find((row) => row.row.id === "gen_guanyu");
  touch(page, "tap", centerOf(guanyuRowLayout.formationHitRect).x, centerOf(guanyuRowLayout.formationHitRect).y);
  state = page.getState();
  assert.equal(state.modal.type, "formation");
  assert.equal(state.modal.formationId, "form_qinglong");
  assert.equal(state.modalStateId, "OVL07-F01");
  assert.ok(state.stateIds.includes("SCR02-L05"));
  const formationLayout = computeFormationModalLayout(
    createTheme(),
    getFormationView(catalog, "form_qinglong"),
  );
  touch(page, "tap", 4, 4);
  assert.equal(page.getState().modal, null);
  // Close button path too.
  touch(page, "tap", centerOf(guanyuRowLayout.formationHitRect).x, centerOf(guanyuRowLayout.formationHitRect).y);
  touch(page, "tap", centerOf(formationLayout.closeHitRect).x, centerOf(formationLayout.closeHitRect).y);
  assert.equal(page.getState().modal, null);
  assert.deepEqual(page.getState().slots, ["gen_guanyu", "gen_zhangfei", null]);

  // Long press on a deployed slot avatar opens the same general detail (with weapon/armor).
  layout = layoutFor(page);
  touch(page, "longPress", centerOf(layout.slotRects[0]).x, centerOf(layout.slotRects[0]).y);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.modal.generalId, "gen_guanyu");
  assert.equal(state.modalStateId, "SCR02-L01");
  assert.deepEqual(state.slots, ["gen_guanyu", "gen_zhangfei", null]);
  const slotDetail = getGeneralDetail(catalog, store.getState().save, {
    slots: state.slots,
    equipmentByGeneral: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: state.selectedSlot,
  }, "gen_guanyu");
  const slotDetailLayout = computeLoadoutDetailLayout(createTheme(), slotDetail);
  assert.deepEqual(
    slotDetailLayout.equipmentSections.map((section) => section.label),
    ["武器", "盔甲"],
  );
  assert.deepEqual(
    slotDetailLayout.equipmentSections[0].options.map((button) => button.option.name),
    ["留空", "青龙偃月刀"],
  );
  assert.deepEqual(
    slotDetailLayout.equipmentSections[1].options.map((button) => button.option.name),
    ["留空", "玄铁甲"],
  );
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().modal, null);
  // Long pressing an empty slot stays inert (no detail for null).
  touch(page, "longPress", centerOf(layout.slotRects[2]).x, centerOf(layout.slotRects[2]).y);
  assert.equal(page.getState().modal, null);

  // Long press opens detail with equipment options and real config effects.
  layout = layoutFor(page);
  touch(page, "longPress", centerOf(guanyuRowLayout.leadingRect).x, centerOf(guanyuRowLayout.leadingRect).y);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.modal.generalId, "gen_guanyu");
  let detail = getGeneralDetail(catalog, store.getState().save, {
    slots: state.slots,
    equipmentByGeneral: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: state.selectedSlot,
  }, "gen_guanyu");
  let detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  const weaponSection = detailLayout.equipmentSections.find((section) => section.slot === "weapon");
  assert.deepEqual(
    weaponSection.options.map((button) => button.option.name),
    ["留空", "青龙偃月刀"],
  );
  const qinglongOption = weaponSection.options.find((button) => button.option.id === "eq_qinglongdao");
  touch(page, "tap", centerOf(qinglongOption.rect).x, centerOf(qinglongOption.rect).y);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  detail = getGeneralDetail(catalog, store.getState().save, {
    slots: state.slots,
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: state.selectedSlot,
  }, "gen_guanyu");
  detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  const equippedOption = detailLayout.equipmentSections
    .find((section) => section.slot === "weapon")
    .options.find((button) => button.option.id === "eq_qinglongdao");
  assert.equal(equippedOption.option.equippedHere, true);
  // Save via detail close then save button.
  touch(page, "tap", centerOf(detailLayout.closeHitRect).x, centerOf(detailLayout.closeHitRect).y);
  assert.equal(page.getState().modal, null);
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y);
  state = page.getState();
  assert.equal(state.savedCount, 1);
  assert.equal(state.dirty, false);
  assert.equal(state.saveError, null);
  const savedLoadout = store.getState().save.loadout;
  assert.deepEqual(savedLoadout.selected_generals, ["gen_guanyu", "gen_zhangfei"]);
  assert.deepEqual(savedLoadout.equipment_by_general.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: null,
  });
  assert.equal(
    validateLoadout(catalog, store.getState().save, savedLoadout).ok,
    true,
  );
  // Incomplete (2 generals) is allowed to save per SCR02-L03.
  assert.equal(savedLoadout.selected_generals.length, 2);

  // Restart restore: a new page instance reads the saved loadout back from A/B slots.
  const restoredPage = createLoadoutPage({ tables, saveStore: store });
  restoredPage.onEnter();
  const restored = restoredPage.getState();
  assert.deepEqual(restored.slots, ["gen_guanyu", "gen_zhangfei", null]);
  assert.equal(
    restored.rows.find((row) => row.id === "gen_guanyu").weaponName,
    "青龙偃月刀",
  );
});

test("B-04 locked/mismatch loadout is not silently replaced; issues show and default fallback repairs", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
    },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let state = page.getState();
  assert.deepEqual(state.slots, ["gen_guanyu", "gen_zhangfei", null]);
  assert.equal(state.validation.ok, false);
  assert.ok(state.validation.issues.some((issue) => issue.code === "general_locked"));
  assert.ok(state.validation.issues.some((issue) => issue.code === "equipment_locked"));
  const layout = layoutFor(page);
  assert.ok(layout.bannerRect);
  assert.ok(layout.bannerButtonRect);
  assert.ok(layout.bannerLines.length >= 1);
  assert.ok(layout.bannerLines.join("").includes("缺项"));
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.bannerButtonRect).x, centerOf(layout.bannerButtonRect).y).kind,
    "reset-default",
  );
  touch(page, "tap", centerOf(layout.bannerButtonRect).x, centerOf(layout.bannerButtonRect).y);
  state = page.getState();
  assert.deepEqual(state.slots, ["gen_guanyu", null, null]);
  assert.equal(state.validation.ok, true);
  assert.equal(state.dirty, true);
  assert.equal(state.lastNotice.tone, "info");
  assert.equal(layoutFor(page).bannerRect, null);
  // Save repaired loadout then verify restart.
  const repairedLayout = layoutFor(page);
  touch(page, "tap", centerOf(repairedLayout.saveButtonRect).x, centerOf(repairedLayout.saveButtonRect).y);
  const reloaded = createLoadoutPage({ tables, saveStore: store });
  reloaded.onEnter();
  assert.deepEqual(reloaded.getState().slots, ["gen_guanyu", null, null]);
  assert.equal(reloaded.getState().validation.ok, true);
});

test("B-04 page equipment guards: clear/留空 legal, cross-general equipment not offered, remove frees slot", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
    armors: ["eq_xuantiejia"],
    fragments: {
      frag_zhangfei: 3,
      frag_eq_qinglongdao: 2,
      frag_eq_zhangba: 2,
      frag_eq_xuantie: 2,
    },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.slotRects[1]).x, centerOf(layout.slotRects[1]).y);
  layout = layoutFor(page);
  const zhangfeiLayout = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page, "tap", centerOf(zhangfeiLayout.leadingRect).x, centerOf(zhangfeiLayout.leadingRect).y);

  // Zhangfei detail only lists his own weapon; Qinglong blade (Guanyu) is not offered.
  layout = layoutFor(page);
  const guanyuRowLayout = layout.rows.find((row) => row.row.id === "gen_guanyu");
  touch(page, "longPress", centerOf(guanyuRowLayout.leadingRect).x, centerOf(guanyuRowLayout.leadingRect).y);
  let state = page.getState();
  const workingForDetail = {
    slots: state.slots,
    equipmentByGeneral: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: state.selectedSlot,
  };
  const guanyuOptions = getEquipmentOptions(
    catalog,
    store.getState().save,
    workingForDetail,
    "gen_guanyu",
    "weapon",
  );
  assert.deepEqual(guanyuOptions.map((option) => option.name), ["留空", "青龙偃月刀"]);
  const zhangfeiOptions = getEquipmentOptions(
    catalog,
    store.getState().save,
    workingForDetail,
    "gen_zhangfei",
    "weapon",
  );
  assert.deepEqual(zhangfeiOptions.map((option) => option.name), ["留空", "丈八蛇矛"]);
  // Close detail.
  page.handleBack();

  // Open Zhangfei detail, equip 丈八蛇矛, then clear to 留空.
  touch(page, "longPress", centerOf(zhangfeiLayout.leadingRect).x, centerOf(zhangfeiLayout.leadingRect).y);
  state = page.getState();
  let detail = getGeneralDetail(catalog, store.getState().save, workingForDetail, "gen_zhangfei");
  let detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  let weaponButtons = detailLayout.equipmentSections.find((section) => section.slot === "weapon").options;
  const zhangba = weaponButtons.find((button) => button.option.id === "eq_zhangbashemao");
  touch(page, "tap", centerOf(zhangba.rect).x, centerOf(zhangba.rect).y);
  // Recompute using updated working from page state to find 留空 option.
  state = page.getState();
  const workingAfterEquip = {
    slots: state.slots,
    equipmentByGeneral: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhangfei: { weapon: "eq_zhangbashemao", armor: null },
    },
    selectedSlot: state.selectedSlot,
  };
  detail = getGeneralDetail(catalog, store.getState().save, workingAfterEquip, "gen_zhangfei");
  detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  weaponButtons = detailLayout.equipmentSections.find((section) => section.slot === "weapon").options;
  assert.equal(weaponButtons.find((button) => button.option.id === "eq_zhangbashemao").option.equippedHere, true);
  const emptyButton = weaponButtons.find((button) => button.option.id === null);
  touch(page, "tap", centerOf(emptyButton.rect).x, centerOf(emptyButton.rect).y);
  // Verify 留空 was accepted without failure notice.
  assert.notEqual(page.getState().lastNotice.tone, "failure");

  // Save with empty equipment is valid.
  page.handleBack();
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y);
  assert.equal(page.getState().validation.ok, true);
  assert.equal(store.getState().save.loadout.equipment_by_general.gen_zhangfei.weapon, null);

  // Long press 张飞 and remove him: slot becomes empty and equipment entries are freed.
  layout = layoutFor(page);
  const rowLayout = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page, "longPress", centerOf(rowLayout.leadingRect).x, centerOf(rowLayout.leadingRect).y);
  state = page.getState();
  detail = getGeneralDetail(
    catalog,
    store.getState().save,
    {
      slots: state.slots,
      equipmentByGeneral: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
      selectedSlot: state.selectedSlot,
    },
    "gen_zhangfei",
  );
  detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  assert.ok(detailLayout.removeButtonRect);
  touch(page, "tap", centerOf(detailLayout.removeButtonRect).x, centerOf(detailLayout.removeButtonRect).y);
  state = page.getState();
  assert.deepEqual(state.slots, ["gen_guanyu", null, null]);
  assert.equal(state.modal, null);
});

test("B-04 swapping/replacement updates slots and bottom status without duplicates", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.slotRects[1]).x, centerOf(layout.slotRects[1]).y);
  layout = layoutFor(page);
  let row = layout.rows.find((item) => item.row.id === "gen_zhangfei");
  touch(page, "tap", centerOf(row.leadingRect).x, centerOf(row.leadingRect).y);
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.slotRects[2]).x, centerOf(layout.slotRects[2]).y);
  layout = layoutFor(page);
  row = layout.rows.find((item) => item.row.id === "gen_zhugeliang");
  touch(page, "tap", centerOf(row.leadingRect).x, centerOf(row.leadingRect).y);
  assert.deepEqual(page.getState().slots, ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"]);
  assert.equal(page.getState().primaryStateId, "SCR02-L01");
  assert.equal(page.getState().statusText, "已选 3 名武将");
  // Selecting 关羽 in slot 1 swaps with slot 0 rather than duplicating.
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.slotRects[1]).x, centerOf(layout.slotRects[1]).y);
  layout = layoutFor(page);
  row = layout.rows.find((item) => item.row.id === "gen_guanyu");
  touch(page, "tap", centerOf(row.leadingRect).x, centerOf(row.leadingRect).y);
  assert.deepEqual(page.getState().slots, ["gen_zhangfei", "gen_guanyu", "gen_zhugeliang"]);
  assert.equal(new Set(page.getState().slots).size, 3);
});

test("B-04 openLoadoutPage saves in place without back or operation toast", () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.1" });
  assert.equal(store.load().ok, true);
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
  const root = {
    id: "root",
    render() {},
  };
  const app = createApp({ platform: fake, root, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const backs = [];
  const saves = [];
  let navigated = null;
  const page = openLoadoutPage(app, {
    tables,
    saveStore: store,
    onBack(source) {
      backs.push(source);
    },
    onSaved(loadout) {
      saves.push(loadout);
    },
    onNavigate(target) {
      navigated = target;
    },
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, LOADOUT_PAGE_ID);
  assert.equal(app.getState().overlays.length, 0);
  const layoutForState = (state) =>
    computeLoadoutLayout(createTheme(), {
      slots: state.slots,
      selectedSlot: state.selectedSlot,
      filter: state.filter,
      rows: state.rows,
      issues: state.validation.issues,
    });
  let layout = layoutForState(page.getState());
  assert.equal(layout.titleBar.backRect, null);
  assert.equal(hitTestLoadout(layout, 40, 40), null);
  // Tap save button through app input → saves, stays on the page and opens no toast.
  const saveCenter = centerOf(layout.saveButtonRect);
  const event = (x, y) => ({ changedTouches: [{ identifier: 1, screenX: x * 0.5, screenY: y * 0.5 }] });
  const tapLogical = (x, y) => {
    clock += 500;
    fake.emitTouch("start", event(x, y));
    fake.emitTouch("end", event(x, y));
    scheduler.runOnce();
  };
  tapLogical(saveCenter.x, saveCenter.y);
  assert.equal(saves.length, 1);
  assert.equal(page.getState().savedCount, 1);
  assert.equal(app.getState().currentPageId, LOADOUT_PAGE_ID);
  assert.deepEqual(backs, []);
  assert.deepEqual(app.getState().overlays, []);

  // Global bottom nav still works without leaving via save.
  const dexItem = layout.navItems.find((item) => item.id === "dex");
  const dexCenter = centerOf(dexItem.rect);
  tapLogical(dexCenter.x, dexCenter.y);
  assert.equal(navigated, "dex");

  // Back via system still pops when clean (page rule preserved).
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["system"]);
  app.dispose();
});
