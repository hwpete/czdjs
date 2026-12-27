import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assignGeneralToSelectedSlot,
  buildGeneralRows,
  buildLoadoutState,
  buildUnitPoolOptions,
  createDefaultLoadout,
  createLoadoutCatalog,
  createWorkingLoadout,
  effectiveUnitPoolIds,
  fillUnitPoolFromFormations,
  getEquipmentOptions,
  getFormationView,
  getGeneralDetail,
  getLoadoutFormationCoverage,
  removeGeneralFromWorking,
  selectSlot,
  setGeneralEquipment,
  toggleUnitPoolUnit,
  unitDisplayTagLabels,
  unitPoolSummary,
  unitTagLabel,
  validateLoadout,
  validateUnitPool,
} from "../src/core/loadout/index.ts";
import { mirrorSlotOffset } from "../src/core/hex/index.ts";
import {
  SAVE_DEFAULT_UNIT_POOL,
  createDefaultSave,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  FORMATION_CELL_HEIGHT,
  FORMATION_CELL_WIDTH,
  FORMATION_CLOSE_HIT,
  FORMATION_CLOSE_VISUAL,
  LOADOUT_DETAIL_SUBTITLE,
  LOADOUT_EMPTY_ALL,
  LOADOUT_EMPTY_FACTION,
  LOADOUT_EQUIPMENT_NONE,
  LOADOUT_FILTERS,
  LOADOUT_PAGE_ID,
  LOADOUT_SAVE_LABEL,
  LOADOUT_SAVE_STATUS_CLEAN,
  LOADOUT_SAVE_STATUS_DIRTY,
  LOADOUT_SAVE_STATUS_ERROR_PREFIX,
  LOADOUT_SLOT_BADGE,
  LOADOUT_UNIT_POOL_CANCEL_LABEL,
  LOADOUT_UNIT_POOL_FILL_LABEL,
  LOADOUT_UNIT_POOL_HEADING,
  LOADOUT_UNIT_POOL_SAVE_LABEL,
  LOADOUT_UNIT_POOL_SELECT_LABEL,
  LOADOUT_VIEW_ALL,
  computeFormationModalLayout,
  computeLoadoutDetailLayout,
  computeLoadoutLayout,
  createLoadoutPage,
  detailOptionSublabel,
  drawFormationModal,
  drawLoadout,
  hitTestFormationModal,
  hitTestLoadout,
  hitTestLoadoutDetail,
  lineHeightFor,
  openLoadoutPage,
  resolveSaveStatus,
} from "../src/view/pages/index.ts";
import { createTheme, estimateTextWidth } from "../src/view/ui/index.ts";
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
const catalog = createLoadoutCatalog(tables);

function createStoreWithSave(overrides) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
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
          unit_pool: [...(overrides.loadout.unit_pool ?? SAVE_DEFAULT_UNIT_POOL)],
        };
      }
      draft.progression.unit_stars = {
        ...(overrides.progression?.unit_stars ?? {}),
      };
      draft.progression.general_stars = {
        ...(overrides.progression?.general_stars ?? {}),
      };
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
    progression: {
      unit_stars: { ...(overrides.progression?.unit_stars ?? {}) },
      general_stars: { ...(overrides.progression?.general_stars ?? {}) },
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
    unitPoolOptionCount: catalog.units.length,
    poolScrollOffset: state.poolScrollOffset,
  });
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test("B-04 catalog reads frozen config: three formations, exact real bonuses and hex offsets", () => {
  assert.equal(catalog.maxSelectedGenerals, 3);
  assert.equal(catalog.formationJoinRadius, 3);
  assert.equal(catalog.generals.length, 15);
  assert.deepEqual(
    catalog.generals.slice(0, 3).map((general) => general.name),
    ["关羽", "张飞", "诸葛亮"],
  );
  assert.deepEqual(
    catalog.generals.map((general) => general.faction),
    ["蜀", "蜀", "蜀", "蜀", "蜀", "魏", "魏", "魏", "魏", "魏", "吴", "吴", "吴", "吴", "吴"],
  );
  const qinglong = getFormationView(catalog, "form_qinglong");
  const shemao = getFormationView(catalog, "form_shemao");
  const bagua = getFormationView(catalog, "form_bagua");
  assert.equal(qinglong.bonusText, "前排生命上限 +30%；后排弓兵攻击 +30%；成阵光环：全体生命上限 +10%");
  assert.equal(shemao.bonusText, "本阵成员攻击 +30%；成阵光环：全体攻击 +10%");
  assert.equal(bagua.bonusText, "前排重盾生命上限 +25%；后排攻击 +25%；成阵光环：全体生命上限 +10%");
  assert.equal(qinglong.allySlots.length, 4);
  assert.equal(shemao.allySlots.length, 4);
  assert.equal(bagua.allySlots.length, 7);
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
      ["长枪", 0, -1],
      ["长枪", 1, -1],
      ["长枪", 1, -2],
    ],
  );
  assert.deepEqual(
    bagua.allySlots.map((slot) => [slot.label, slot.offsetQ, slot.offsetR, slot.line]),
    [
      ["诸葛亮", 0, 0, "back"],
      ["重盾", -1, 0, "front"],
      ["重盾", 1, 0, "front"],
      ["重盾", 0, -1, "front"],
      ["重盾", 1, -1, "front"],
      ["弩兵", 0, 1, "back"],
      ["弩兵", -1, 1, "back"],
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

test("UI-01 generals and units resolve 0-5★ from progression config and save", () => {
  assert.equal(catalog.units.length, 9);
  assert.equal(catalog.unitMaxStar, 5);
  assert.equal(catalog.generalMaxStar, 5);
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    progression: {
      general_stars: {
        gen_guanyu: 3,
        gen_zhangfei: 99,
        gen_zhugeliang: -2,
      },
      unit_stars: { unit_daodun: 4, unit_gongbing: 9 },
    },
  });
  const working = createWorkingLoadout(catalog, save);
  const rows = buildGeneralRows(catalog, save, working, "全部");
  const guanyu = rows.find((row) => row.id === "gen_guanyu");
  const zhangfei = rows.find((row) => row.id === "gen_zhangfei");
  const zhugeliang = rows.find((row) => row.id === "gen_zhugeliang");
  assert.deepEqual(
    [guanyu.star, guanyu.maxStar, guanyu.starText],
    [3, 5, "3★"],
  );
  assert.deepEqual(
    [zhangfei.star, zhangfei.maxStar, zhangfei.starText],
    [5, 5, "5★"],
  );
  assert.deepEqual(
    [zhugeliang.star, zhugeliang.maxStar, zhugeliang.starText],
    [0, 5, "0★"],
  );
  const daodunStar = catalog.getUnitStar("unit_daodun", save);
  assert.deepEqual(daodunStar, { star: 4, maxStar: 5, text: "4★" });
  assert.deepEqual(catalog.getUnitStar("unit_gongbing", save), {
    star: 5,
    maxStar: 5,
    text: "5★",
  });

  const detail = getGeneralDetail(catalog, save, working, "gen_guanyu");
  assert.equal(detail.star, 3);
  assert.equal(detail.maxStar, 5);
  assert.equal(detail.starText, "3★");
  const formation = getFormationView(catalog, "form_qinglong", save);
  const generalSlot = formation.allySlots.find((slot) => slot.isGeneral);
  assert.equal(generalSlot.starText, "3★");
  assert.equal(generalSlot.maxStar, 5);
  const unitSlots = formation.allySlots.filter(
    (slot) => !slot.isGeneral && slot.requiredUnitId !== null,
  );
  assert.equal(unitSlots.length, 3);
  assert.deepEqual(
    unitSlots.map((slot) => [slot.requiredUnitId, slot.starText]),
    [
      ["unit_daodun", "4★"],
      ["unit_daodun", "4★"],
      ["unit_gongbing", "5★"],
    ],
  );

  const largeLayout = computeLoadoutLayout(
    createTheme({ largeText: true, highContrast: true, reducedMotion: true }),
    {
      safeTop: 96,
      safeBottom: 48,
      logicalHeight: 1400,
      slots: working.slots,
      selectedSlot: working.selectedSlot,
      filter: "全部",
      rows,
      issues: [],
    },
  );
  assert.ok(largeLayout.rows.length > 0);
  for (const row of largeLayout.rows) {
    assert.ok(row.starRect.x >= row.nameRect.x);
    assert.ok(row.starRect.x + row.starRect.width < row.factionRect.x);
  }

  const tunedCatalog = createLoadoutCatalog({
    ...tables,
    general_progression: tables.general_progression.filter(
      (row) => row.star <= 2,
    ),
    unit_progression: tables.unit_progression.filter((row) => row.star <= 3),
  });
  assert.equal(tunedCatalog.generalMaxStar, 2);
  assert.equal(tunedCatalog.unitMaxStar, 3);
  assert.equal(
    tunedCatalog.getGeneralStar("gen_guanyu", save).text,
    "2★",
  );
  assert.equal(
    tunedCatalog.getUnitStar("unit_daodun", save).text,
    "3★",
  );
  assert.deepEqual(createLoadoutCatalog({ ...tables, unit_progression: [] }).getUnitStar("unit_daodun", save), {
    star: 0,
    maxStar: 0,
    text: "0★",
  });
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
  // Q4: removing a general keeps the equipment entry so it can be restored later.
  assert.deepEqual(removed.value.equipmentByGeneral.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: null,
  });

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
  assert.deepEqual(zhangfeiDetail.armorOptions.map((option) => option.name), ["留空", "虎豹铠"]);
  assert.deepEqual(gongyuDetail.nameGlyphs, ["关", "羽"]);

  const rows = buildGeneralRows(catalog, save, working, "全部");
  assert.equal(rows.length, 15);
  const lockedRows = buildGeneralRows(
    catalog,
    saveLike(),
    { slots: ["gen_guanyu", null, null], equipmentByGeneral: {} },
    "全部",
  );
  assert.equal(lockedRows[1].unlocked, false);
  assert.equal(lockedRows[1].fragmentText, "0");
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
  const defaultLineHeight = theme.lineHeight;
  assert.ok(
    layout.filterChips.every(
      (chip) =>
        chip.rect.height ===
        Math.max(56, Math.round(theme.typography.body * defaultLineHeight) + 20),
    ),
  );
  assert.ok(
    layout.filterChips.every(
      (chip) =>
        chip.hitRect.height ===
        Math.max(88, chip.rect.height + 32),
    ),
  );
  assert.ok(
    layout.filterChips.every((chip, index) =>
      index === 0
        ? true
        : chip.rect.x > layout.filterChips[index - 1].rect.x,
    ),
  );
  assert.ok(layout.rows.length >= 5);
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
  assert.ok(
    layout.saveButtonRect.y + layout.saveButtonRect.height <=
      layout.bottomBarRect.y + layout.bottomBarRect.height,
  );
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
    "0",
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
    ["form_qinglong", "青龙偃月阵", "OVL07-F01", 4, "前排生命上限 +30%；后排弓兵攻击 +30%；成阵光环：全体生命上限 +10%"],
    ["form_shemao", "蛇矛突阵", "OVL07-F02", 4, "本阵成员攻击 +30%；成阵光环：全体攻击 +10%"],
    ["form_bagua", "八卦阵", "OVL07-F03", 7, "前排重盾生命上限 +25%；后排攻击 +25%；成阵光环：全体生命上限 +10%"],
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
    assert.ok(Math.abs(layout.cardRect.y + layout.cardRect.height / 2 - LOGICAL_HEIGHT / 2) <= 1);
    assert.ok(layout.cardRect.y >= 0);
    assert.ok(layout.cardRect.y + layout.cardRect.height <= LOGICAL_HEIGHT);
    assert.ok(layout.cardRect.x >= 0);
    assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
    for (const cell of layout.cells) {
      assert.ok(cell.rect.x >= layout.hexAreaRect.x);
      assert.ok(cell.rect.x + cell.rect.width <= layout.hexAreaRect.x + layout.hexAreaRect.width);
      assert.ok(cell.rect.y >= layout.hexAreaRect.y);
      assert.ok(cell.rect.y + cell.rect.height <= layout.hexAreaRect.y + layout.hexAreaRect.height);
    }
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
  assert.equal(shemaoLayout.cells.length, 4);
  // 8-slot Jifeng layout stays inside the logical canvas and card.
  const jifengLayout = computeFormationModalLayout(theme, getFormationView(catalog, "form_jifeng"));
  assert.equal(jifengLayout.cells.length, 8);
  assert.ok(Math.abs(jifengLayout.cardRect.y + jifengLayout.cardRect.height / 2 - LOGICAL_HEIGHT / 2) <= 1);
  assert.ok(jifengLayout.cardRect.y >= 0);
  assert.ok(jifengLayout.cardRect.y + jifengLayout.cardRect.height <= LOGICAL_HEIGHT);
  assert.ok(jifengLayout.cardRect.x >= 0);
  assert.ok(jifengLayout.cardRect.x + jifengLayout.cardRect.width <= LOGICAL_WIDTH);
  for (const cell of jifengLayout.cells) {
    assert.ok(cell.rect.x >= jifengLayout.hexAreaRect.x);
    assert.ok(cell.rect.x + cell.rect.width <= jifengLayout.hexAreaRect.x + jifengLayout.hexAreaRect.width);
    assert.ok(cell.rect.y >= jifengLayout.hexAreaRect.y);
    assert.ok(cell.rect.y + cell.rect.height <= jifengLayout.hexAreaRect.y + jifengLayout.hexAreaRect.height);
    assert.ok(cell.rect.y + cell.rect.height <= jifengLayout.bonusTop);
  }
  // 8-slot centered card still fits on a 400x890 device with safe bottom inset.
  const shortLayout = computeFormationModalLayout(theme, getFormationView(catalog, "form_jifeng"), {
    logicalHeight: 890,
    bottomInset: 48,
  });
  assert.ok(shortLayout.cardRect.y >= 48);
  assert.ok(Math.abs(shortLayout.cardRect.y + shortLayout.cardRect.height / 2 - 890 / 2) <= 1);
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
    progression: {
      general_stars: { gen_guanyu: 3, gen_zhangfei: 2 },
      unit_stars: { unit_daodun: 4 },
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
  const initialTexts = renderedTexts(renderPage(page).ops);
  assert.ok(initialTexts.includes("3★"));
  assert.ok(initialTexts.includes("2★"));
  for (const expected of ["生命 ", "260", "攻 ", "30", "防 ", "45", "兵 ", "4"]) {
    assert.ok(initialTexts.includes(expected), `lineup row attrs include ${expected}`);
  }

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
  assert.equal(state.rows.length, 5);
  layout = layoutFor(page);
  assert.ok(layout.rows.length >= 4);
  const allChip = layout.filterChips.find((chip) => chip.label === "全部");
  touch(page, "tap", centerOf(allChip.rect).x, centerOf(allChip.rect).y);
  state = page.getState();
  assert.equal(state.rows.length, 15);

  // Formation overlay OVL-07a opens from row formation area and closes without changing loadout.
  layout = layoutFor(page);
  const guanyuRowLayout = layout.rows.find((row) => row.row.id === "gen_guanyu");
  assert.ok(guanyuRowLayout.formationBlockRect);
  for (const [themeLabel, theme] of [
    ["default", createTheme()],
    ["large-high-contrast", createTheme({ largeText: true, highContrast: true })],
  ]) {
    const size = theme.typography.caption;
    const attrs = [
      ["生命 ", "260"],
      ["攻 ", "30"],
      ["防 ", "45"],
      ["兵 ", "4"],
    ];
    let attrEnd = guanyuRowLayout.attrsRect.x;
    for (const [label, value] of attrs) {
      attrEnd +=
        estimateTextWidth(label, size) +
        estimateTextWidth(value, size) +
        12;
    }
    assert.ok(
      attrEnd - 12 <= guanyuRowLayout.formationBlockRect.x - 8,
      `lineup attrs stay before the formation block (${themeLabel})`,
    );
  }
  touch(page, "tap", centerOf(guanyuRowLayout.formationHitRect).x, centerOf(guanyuRowLayout.formationHitRect).y);
  state = page.getState();
  assert.equal(state.modal.type, "formation");
  assert.equal(state.modal.formationId, "form_qinglong");
  assert.equal(state.modalStateId, "OVL07-F01");
  assert.ok(state.stateIds.includes("SCR02-L05"));
  const formationView = getFormationView(
    catalog,
    "form_qinglong",
    store.getState().save,
  );
  assert.equal(formationView.allySlots.find((slot) => slot.isGeneral).starText, "3★");
  assert.ok(renderedTexts(renderPage(page).ops).includes("3★"));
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
  assert.ok(
    renderedTexts(renderPage(page).ops).includes(
      "详情与装备 · 3★/5★",
    ),
  );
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

  // Long press 张飞 and remove him: slot becomes empty; Q4 keeps his equipment entry for re-assignment.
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
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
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

function createFlakyStore(overrides) {
  const { fake, store } = createStoreWithSave(overrides);
  let fail = false;
  let failMessage = "写入失败（模拟）";
  const saveStore = {
    load: () => store.load(),
    getState: () => store.getState(),
    update: (mutator) =>
      fail
        ? { ok: false, code: "storage_failed", message: failMessage }
        : store.update(mutator),
    settleMatch: (id, mutator) => store.settleMatch(id, mutator),
    clear: (confirm) => store.clear(confirm),
  };
  return {
    fake,
    store,
    saveStore,
    setFail(value, message) {
      fail = value;
      if (message) failMessage = message;
    },
  };
}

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

function insideRectTest(inner, outer) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function joinedHas(texts, needle) {
  return texts.some((text) => text.includes(needle));
}

test("UX-01 v0.2 main layout derives token heights, slot badge/summary and save status rows", () => {
  const theme = createTheme();
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const microLh = lineHeightFor(theme, typo.micro);
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: { frag_zhangfei: 3 },
  });
  const working = {
    slots: ["gen_guanyu", "gen_zhangfei", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: 0,
  };
  const rows = buildGeneralRows(catalog, save, working, "全部");
  const layout = computeLoadoutLayout(theme, {
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
  });
  const expectedSlotHeight = Math.max(130, 20 + bodyLh + 6 + microLh + 16);
  const expectedRowHeight = Math.max(
    112,
    84 + 24,
    12 + bodyLh + 4 + captionLh + 12,
  );
  assert.equal(layout.slotHeight, expectedSlotHeight);
  assert.ok(layout.slotRects.every((rect) => rect.height === expectedSlotHeight));
  assert.equal(layout.rowHeight, expectedRowHeight);
  assert.ok(layout.rows.every((row) => row.rect.height === expectedRowHeight));
  assert.ok(
    layout.rows
      .filter((row) => row.row.unlocked)
      .every((row) => row.formationBlockRect.height === expectedRowHeight - 24),
  );
  assert.equal(layout.slotBadges.filter(Boolean).length, 1);
  const badge = layout.slotBadges[0];
  assert.ok(badge);
  assert.ok(badge.y < layout.slotRects[0].y, "badge sits on the slot top edge");
  assert.equal(layout.slotBadges[1], null);
  assert.equal(layout.slotBadges[2], null);
  assert.equal(layout.saveStatusLines.join(""), LOADOUT_SAVE_STATUS_CLEAN);
  assert.equal(layout.saveStatusTone, "success");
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
  assert.ok(texts.includes(LOADOUT_SLOT_BADGE));
  assert.ok(
    texts.some(
      (text) =>
        text.startsWith("装备 ") && text.endsWith("…"),
    ),
    "long equipment summary is truncated with an ellipsis",
  );
  assert.ok(texts.includes(LOADOUT_EQUIPMENT_NONE));
  assert.ok(texts.includes(LOADOUT_SAVE_STATUS_CLEAN));
  // List rows never regain inline equipment tags (only the slot card summary starts with 装备).
  const rowEquipmentLabels = texts.filter((text) => text.startsWith("装备 "));
  assert.equal(rowEquipmentLabels.length, 2);

  const dirtyLayout = computeLoadoutLayout(theme, {
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
    saveState: "dirty",
  });
  assert.equal(dirtyLayout.saveStatusLines.join(""), LOADOUT_SAVE_STATUS_DIRTY);
  assert.equal(dirtyLayout.saveStatusTone, "danger");

  const longReason =
    "磁盘空间不足，无法写入存档槽，请清理空间后重试，否则本次阵容修改会丢失";
  const errorLayout = computeLoadoutLayout(theme, {
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
    saveState: "error",
    saveErrorMessage: longReason,
  });
  assert.equal(errorLayout.saveStatusTone, "danger");
  assert.ok(errorLayout.saveStatusLines.length <= 2);
  assert.ok(errorLayout.saveStatusLines.join("").startsWith(LOADOUT_SAVE_STATUS_ERROR_PREFIX));
  assert.equal(
    errorLayout.bottomBarRect.height,
    Math.max(104, 16 + bodyLh + 4 + errorLayout.saveStatusLines.length * captionLh + 16),
  );
  assert.ok(
    errorLayout.saveButtonRect.y + errorLayout.saveButtonRect.height <=
      errorLayout.bottomBarRect.y + errorLayout.bottomBarRect.height,
  );
  assert.ok(errorLayout.saveStatusX < errorLayout.saveButtonRect.x);
});

test("UX-01 v0.2 large text layout keeps regions ordered without overlap", () => {
  const theme = createTheme({ largeText: true, highContrast: true, reducedMotion: true });
  const typo = theme.typography;
  const bodyLh = lineHeightFor(theme, typo.body);
  const captionLh = lineHeightFor(theme, typo.caption);
  const microLh = lineHeightFor(theme, typo.micro);
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
  });
  const working = createWorkingLoadout(catalog, save);
  const rows = buildGeneralRows(catalog, save, working, "全部");
  const layout = computeLoadoutLayout(theme, {
    safeTop: 96,
    safeBottom: 48,
    logicalHeight: 1400,
    slots: working.slots,
    selectedSlot: 0,
    filter: "全部",
    rows,
    issues: [],
  });
  assert.equal(layout.slotHeight, Math.max(130, 20 + bodyLh + 6 + microLh + 16));
  assert.ok(layout.slotRects.every((rect) => rect.height >= bodyLh + microLh + 26));
  assert.ok(layout.filterChips.every((chip) => chip.rect.height >= bodyLh + 20));
  assert.ok(layout.filterChips.every((chip) => chip.hitRect.height >= chip.rect.height + 32));
  assert.ok(layout.titleBar.totalHeight <= layout.slotBarRect.y);
  assert.ok(layout.slotBarRect.y + layout.slotBarRect.height <= layout.filterChips[0].rect.y);
  assert.ok(
    layout.filterChips[0].rect.y + layout.filterChips[0].rect.height <=
      layout.listRect.y,
  );
  assert.ok(layout.listRect.y + layout.listRect.height <= layout.bottomBarRect.y);
  assert.ok(
    layout.bottomBarRect.y + layout.bottomBarRect.height <= layout.navRect.y,
  );
  assert.ok(layout.navRect.y + layout.navRect.height <= 1400 - 48);
  assert.ok(layout.saveButtonRect.y >= layout.bottomBarRect.y);
  assert.ok(
    layout.saveButtonRect.y + layout.saveButtonRect.height <=
      layout.bottomBarRect.y + layout.bottomBarRect.height,
  );
  assert.ok(layout.rows.length >= 1);
  for (const row of layout.rows) {
    assert.ok(row.rect.height >= 12 + bodyLh + 4 + captionLh + 12);
    assert.ok(row.formationBlockRect.height >= 88);
    assert.equal(row.leadingRect.height, 84);
    const block = row.formationBlockRect;
    assert.ok(block.height >= bodyLh + 4 + captionLh);
  }
  assert.ok(
    layout.navItems.every((item) => item.rect.y + item.rect.height <= 1400 - 48),
  );
  const emptyLayout = computeLoadoutLayout(theme, {
    safeTop: 96,
    safeBottom: 48,
    logicalHeight: 1400,
    slots: working.slots,
    selectedSlot: 0,
    filter: "魏",
    rows: [],
    issues: [],
  });
  assert.equal(emptyLayout.emptyState.text, LOADOUT_EMPTY_FACTION);
  assert.ok(emptyLayout.emptyState.textY >= emptyLayout.listRect.y);
  assert.ok(
    emptyLayout.emptyState.buttonRect.y + emptyLayout.emptyState.buttonRect.height <=
      emptyLayout.listRect.y + emptyLayout.listRect.height,
  );
  const source = readFileSync(
    path.join(ROOT, "src", "view", "pages", "loadout.ts"),
    "utf8",
  );
  assert.equal(/size:\s*\d/.test(source), false, "loadout drawText sizes use theme tokens");
});

test("UX-01 v0.2 detail panel is bottom-anchored, height-limited, scrollable and clips scrolled options", () => {
  const theme = createTheme();
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: {
      frag_zhangfei: 3,
      frag_eq_qinglongdao: 2,
      frag_eq_xuantie: 2,
    },
  });
  const working = {
    slots: ["gen_guanyu", "gen_zhangfei", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: null },
      gen_zhangfei: { weapon: null, armor: null },
    },
    selectedSlot: 0,
  };
  const detail = getGeneralDetail(catalog, save, working, "gen_guanyu");
  const logicalHeight = 620;
  const options = { logicalHeight, safeTop: 60, safeBottom: 30, scrollOffset: 0 };
  const layout = computeLoadoutDetailLayout(theme, detail, options);
  assert.equal(layout.maxHeight, logicalHeight - 60 - 32);
  assert.equal(layout.panelRect.x, 0);
  assert.equal(layout.panelRect.width, LOGICAL_WIDTH);
  assert.equal(layout.panelRect.height, layout.maxHeight);
  assert.equal(layout.panelRect.y, logicalHeight - layout.maxHeight);
  assert.ok(layout.naturalHeight > layout.maxHeight);
  assert.ok(layout.maxScroll > 0);
  assert.equal(layout.headerRect.y, layout.panelRect.y);
  assert.equal(layout.footerRect.y + layout.footerRect.height, logicalHeight);
  assert.ok(layout.closeHitRect.width === 88 && layout.closeHitRect.height === 88);
  assert.ok(layout.closeVisualRect.width === 56 && layout.closeVisualRect.height === 56);
  assert.ok(layout.closeButtonRect.y >= layout.footerRect.y);
  assert.ok(layout.removeButtonRect);
  assert.ok(insideRectTest(layout.removeButtonRect, layout.footerRect));
  assert.ok(insideRectTest(layout.closeButtonRect, layout.footerRect));
  assert.equal(layout.removeButtonRect.y, layout.closeButtonRect.y);
  const typo = theme.typography;
  assert.ok(
    layout.titleY + lineHeightFor(theme, typo.h2) <= layout.headerRect.y + layout.headerRect.height,
  );
  assert.ok(
    layout.subtitleY + lineHeightFor(theme, typo.caption) <=
      layout.headerRect.y + layout.headerRect.height,
  );
  const maxLayout = computeLoadoutDetailLayout(theme, detail, {
    ...options,
    scrollOffset: layout.maxScroll,
  });
  assert.equal(maxLayout.scrollOffset, layout.maxScroll);
  assert.deepEqual(maxLayout.headerRect, layout.headerRect);
  assert.deepEqual(maxLayout.footerRect, layout.footerRect);
  assert.deepEqual(maxLayout.closeHitRect, layout.closeHitRect);
  assert.equal(maxLayout.infoTop, layout.infoTop - layout.maxScroll);
  const firstOption = layout.equipmentSections[0].options[0];
  const firstOptionScrolled = maxLayout.equipmentSections[0].options[0];
  assert.equal(firstOptionScrolled.rect.y, firstOption.rect.y - layout.maxScroll);
  const offscreenPoint = {
    x: centerOf(firstOptionScrolled.rect).x,
    y: firstOptionScrolled.rect.y + 4,
  };
  assert.ok(offscreenPoint.y < maxLayout.viewportRect.y);
  const hitOut = hitTestLoadoutDetail(maxLayout, offscreenPoint.x, offscreenPoint.y);
  assert.equal(hitOut.kind === "option", false, "point outside the scroll viewport cannot hit an option");
  const lastSection = maxLayout.equipmentSections[1];
  const lastOption = lastSection.options[lastSection.options.length - 1];
  assert.ok(insideRectTest(lastOption.rect, maxLayout.viewportRect));
  const hitIn = hitTestLoadoutDetail(
    maxLayout,
    centerOf(lastOption.rect).x,
    centerOf(lastOption.rect).y,
  );
  assert.equal(hitIn.kind, "option");
  assert.equal(hitIn.option.id, lastOption.option.id);
  assert.equal(hitIn.slot, "armor");
  assert.equal(
    hitTestLoadoutDetail(layout, centerOf(layout.closeHitRect).x, centerOf(layout.closeHitRect).y).kind,
    "close",
  );
  assert.equal(hitTestLoadoutDetail(layout, 10, 10).kind, "dismiss");
  assert.equal(
    hitTestLoadoutDetail(
      layout,
      centerOf(layout.removeButtonRect).x,
      centerOf(layout.removeButtonRect).y,
    ).kind,
    "remove",
  );
  assert.equal(
    hitTestLoadoutDetail(
      layout,
      centerOf(layout.closeButtonRect).x,
      centerOf(layout.closeButtonRect).y,
    ).kind,
    "close",
  );
  const lockedSave = saveLike({ generals: ["gen_guanyu"], weapons: [], armors: [] });
  const lockedDetail = getGeneralDetail(catalog, lockedSave, working, "gen_zhugeliang");
  const lockedLayout = computeLoadoutDetailLayout(theme, lockedDetail, options);
  assert.equal(lockedLayout.removeButtonRect, null);
  assert.ok(lockedLayout.lockedNote?.includes("未解锁"));
  const metricLabels = layout.metricTiles.map((metric) => metric.label);
  assert.deepEqual(metricLabels, ["生命", "攻击", "防御", "兵力"]);
  assert.deepEqual(
    layout.metricTiles.map((metric) => metric.value),
    ["260", "30", "45", "4"],
  );
  assert.equal(layout.nameRecipeLabel, "姓名配方 · 阵营：蜀");
  assert.deepEqual(
    layout.nameRecipeChips.map((chip) => chip.label),
    ["关", "羽"],
  );
  assert.equal(layout.formationCardLabel, "领阵阵法");
  assert.equal(layout.formationCardTitle, "青龙偃月阵");
  assert.ok(
    layout.formationCardBodyLines.some((line) =>
      line.includes("前排生命上限 +30%；后排弓兵攻击 +30%"),
    ),
  );
  assert.ok(
    layout.formationCardBodyLines.some((line) =>
      line.includes("成阵光环：全体生命上限 +10%"),
    ),
  );
  const weaponSection = layout.equipmentSections.find((s) => s.slot === "weapon");
  const current = weaponSection.options.find((b) => b.option.id === "eq_qinglongdao");
  assert.equal(current.option.equippedHere, true);
  assert.equal(current.option.selectable, true);
  assert.equal(detailOptionSublabel(current.option), "斩杀：目标HP≤35% 伤害 +25% · 当前");
  const largeTheme = createTheme({ largeText: true });
  const largeLayout = computeLoadoutDetailLayout(largeTheme, detail, {
    logicalHeight: 900,
    safeTop: 60,
    safeBottom: 40,
    scrollOffset: 0,
  });
  assert.ok(largeLayout.maxScroll > 0);
  assert.equal(largeLayout.panelRect.height, largeLayout.maxHeight);
  const largeOption = largeLayout.equipmentSections[0].options[0].rect;
  assert.ok(
    largeOption.height >=
      12 +
        lineHeightFor(largeTheme, largeTheme.typography.body) +
        lineHeightFor(largeTheme, largeTheme.typography.caption) +
        12,
  );
});

test("UX-01 v0.2 detail page: long-press entry, drag scroll, tap suppression, no extra buttons, close paths", () => {
  const flaky = createFlakyStore({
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
  const page = createLoadoutPage({ tables, saveStore: flaky.saveStore });
  page.onEnter();
  let rec = renderPage(page, 700);
  assert.ok(renderedTexts(rec.ops).includes("阵容"));
  let layout = layoutFor(page);
  touch(page, "longPress", centerOf(layout.slotRects[0]).x, centerOf(layout.slotRects[0]).y);
  let state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.modal.generalId, "gen_guanyu");
  assert.equal(state.detailScrollOffset, 0);
  rec = renderPage(page, 700);
  const detailTexts = renderedTexts(rec.ops);
  for (const expected of [
    "关羽",
    LOADOUT_DETAIL_SUBTITLE,
    "武器",
    "盔甲",
    "留空",
    "青龙偃月刀",
    "玄铁甲",
    "关闭",
    "下阵",
  ]) {
    assert.ok(detailTexts.includes(expected) || detailTexts.some((t) => t.includes(expected)), expected);
  }
  for (const forbidden of ["上阵至槽", "装配并上阵", "一键装备"]) {
    assert.equal(joinedHas(detailTexts, forbidden), false, forbidden);
  }
  const detailForPage = getGeneralDetail(
    catalog,
    flaky.store.getState().save,
    {
      slots: state.slots,
      equipmentByGeneral: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
      selectedSlot: state.selectedSlot,
    },
    "gen_guanyu",
  );
  let detailLayout = computeLoadoutDetailLayout(createTheme(), detailForPage, {
    logicalHeight: 700,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: 0,
  });
  assert.ok(detailLayout.maxScroll > 0);
  const dragX = 375;
  const dragStartY = detailLayout.viewportRect.y + 40;
  const dragDistance = Math.min(detailLayout.maxScroll, 320);
  touch(page, "start", dragX, dragStartY);
  touch(page, "move", dragX, dragStartY - dragDistance);
  touch(page, "end", dragX, dragStartY - dragDistance);
  state = page.getState();
  assert.ok(state.detailScrollOffset > 0, "dragging up scrolls the content");
  const scrolledOffset = state.detailScrollOffset;
  // A tap right after a drag is suppressed and must not close/change the panel.
  touch(page, "tap", centerOf(detailLayout.closeHitRect).x, centerOf(detailLayout.closeHitRect).y);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.detailScrollOffset, scrolledOffset);
  // Options hit-testing uses the current scroll offset: tap an option visible in the scrolled viewport.
  detailLayout = computeLoadoutDetailLayout(createTheme(), detailForPage, {
    logicalHeight: 700,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    scrollOffset: state.detailScrollOffset,
  });
  const selectable = detailLayout.equipmentSections
    .flatMap((section) =>
      section.options.map((button) => ({ slot: section.slot, button })),
    )
    .find(
      ({ button }) =>
        button.option.selectable &&
        !button.option.equippedHere &&
        insideRectTest(button.rect, detailLayout.viewportRect),
    );
  assert.ok(selectable);
  touch(page, "tap", centerOf(selectable.button.rect).x, centerOf(selectable.button.rect).y);
  state = page.getState();
  assert.equal(state.modal.type, "detail");
  assert.equal(state.dirty, true);
  if (selectable.slot === "weapon") {
    assert.ok(state.rows.find((row) => row.id === "gen_guanyu").weaponId);
  } else {
    assert.ok(state.rows.find((row) => row.id === "gen_guanyu").armorId);
  }
  // System back closes the panel first, does not leave or save, and resets scroll.
  const savedBefore = state.savedCount;
  assert.equal(page.handleBack(), true);
  state = page.getState();
  assert.equal(state.modal, null);
  assert.equal(state.detailScrollOffset, 0);
  assert.equal(state.savedCount, savedBefore);
  assert.equal(state.dirty, true);
  // Reopen via long-press on the deployed slot; scroll again, then close via mask tap.
  layout = layoutFor(page);
  const slot0Center = centerOf(layout.slotRects[0]);
  touch(page, "longPress", slot0Center.x, slot0Center.y);
  assert.equal(page.getState().modal.type, "detail");
  touch(page, "start", dragX, dragStartY);
  touch(page, "move", dragX, dragStartY - 60);
  touch(page, "end", dragX, dragStartY - 60);
  assert.ok(page.getState().detailScrollOffset > 0);
  touch(page, "start", 20, 20);
  touch(page, "tap", 20, 20);
  state = page.getState();
  assert.equal(state.modal, null);
  assert.equal(state.detailScrollOffset, 0);
  assert.equal(state.savedCount, savedBefore);
  // Reopen and close via footer 关闭.
  const detailLayoutForState = (currentState) => {
    const row = currentState.rows.find((item) => item.id === "gen_guanyu");
    const equipment = {
      gen_guanyu: {
        weapon: row.weaponId ?? null,
        armor: row.armorId ?? null,
      },
      gen_zhangfei: { weapon: null, armor: null },
    };
    return computeLoadoutDetailLayout(
      createTheme(),
      getGeneralDetail(
        catalog,
        flaky.store.getState().save,
        {
          slots: currentState.slots,
          equipmentByGeneral: equipment,
          selectedSlot: currentState.selectedSlot,
        },
        "gen_guanyu",
      ),
      {
        logicalHeight: 700,
        safeTop: currentState.safeArea.topStart,
        safeBottom: currentState.safeArea.bottomSafe,
      },
    );
  };
  touch(page, "longPress", slot0Center.x, slot0Center.y);
  state = page.getState();
  detailLayout = detailLayoutForState(state);
  touch(page, "tap", centerOf(detailLayout.closeButtonRect).x, centerOf(detailLayout.closeButtonRect).y);
  assert.equal(page.getState().modal, null);
  // Reopen and close via X (closeHitRect).
  touch(page, "longPress", slot0Center.x, slot0Center.y);
  state = page.getState();
  detailLayout = detailLayoutForState(state);
  touch(page, "tap", centerOf(detailLayout.closeHitRect).x, centerOf(detailLayout.closeHitRect).y);
  assert.equal(page.getState().modal, null);
});

test("UX-01 v0.2 filter empty states, view-all and config with no generals", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  assert.equal(layout.filterChips.length, 5);
  assert.equal(layout.emptyState, null);
  const wei = layout.filterChips.find((chip) => chip.label === "魏");
  touch(page, "tap", centerOf(wei.rect).x, centerOf(wei.rect).y);
  let state = page.getState();
  assert.equal(state.filter, "魏");
  assert.equal(state.rows.length, 5);
  assert.equal(state.dirty, false);
  layout = layoutFor(page);
  assert.equal(layout.emptyState, null);
  const rec = renderPage(page);
  const texts = renderedTexts(rec.ops);
  assert.ok(texts.some((text) => text.includes("曹操")));
  const allChip = layout.filterChips.find((chip) => chip.label === "全部");
  touch(page, "tap", centerOf(allChip.rect).x, centerOf(allChip.rect).y);
  state = page.getState();
  assert.equal(state.filter, "全部");
  assert.equal(state.rows.length, 15);
  assert.equal(state.dirty, false);

  const emptyTables = { ...tables, generals: [] };
  const { store: emptyStore } = createStoreWithSave({ generals: [] });
  const emptyPage = createLoadoutPage({ tables: emptyTables, saveStore: emptyStore });
  emptyPage.onEnter();
  const emptyState = emptyPage.getState();
  assert.equal(emptyState.rows.length, 0);
  const emptyLayout = layoutFor(emptyPage);
  assert.equal(emptyLayout.filterChips.length, 5);
  assert.ok(emptyLayout.emptyState);
  assert.equal(emptyLayout.emptyState.text, LOADOUT_EMPTY_ALL);
  assert.equal(emptyLayout.emptyState.buttonRect, null);
});

test("UX-01 v0.2 bottom bar save status transitions, manual save failure stays, retry succeeds", () => {
  const flaky = createFlakyStore({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 3 },
  });
  const page = createLoadoutPage({ tables, saveStore: flaky.saveStore });
  page.onEnter();
  let state = page.getState();
  assert.equal(state.dirty, false);
  assert.equal(state.saveStatusText, LOADOUT_SAVE_STATUS_CLEAN);
  let layout = layoutFor(page);
  assert.equal(layout.saveStatusLines.join(""), LOADOUT_SAVE_STATUS_CLEAN);
  touch(page, "tap", centerOf(layout.slotRects[1]).x, centerOf(layout.slotRects[1]).y);
  layout = layoutFor(page);
  const zhangfeiRow = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page, "tap", centerOf(zhangfeiRow.leadingRect).x, centerOf(zhangfeiRow.leadingRect).y);
  state = page.getState();
  assert.equal(state.dirty, true);
  assert.equal(state.saveStatusText, LOADOUT_SAVE_STATUS_DIRTY);
  layout = layoutFor(page);
  assert.equal(layout.saveStatusLines.join(""), LOADOUT_SAVE_STATUS_DIRTY);
  flaky.setFail(true, "写入失败（模拟）");
  touch(page, "tap", centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y);
  state = page.getState();
  assert.equal(state.dirty, true);
  assert.equal(state.savedCount, 0);
  assert.equal(state.saveErrorMessage, "写入失败（模拟）");
  assert.equal(state.saveStatusText, `${LOADOUT_SAVE_STATUS_ERROR_PREFIX}写入失败（模拟）`);
  assert.ok(state.saveError.includes("写入失败（模拟）"));
  layout = layoutFor(page);
  assert.equal(layout.saveStatusTone, "danger");
  assert.ok(layout.saveStatusLines.join("").includes("写入失败（模拟）"));
  const rec = renderPage(page);
  assert.ok(joinedHas(renderedTexts(rec.ops), "保存失败：写入失败（模拟）"));
  flaky.setFail(false);
  touch(page, "tap", centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y);
  state = page.getState();
  assert.equal(state.dirty, false);
  assert.equal(state.savedCount, 1);
  assert.equal(state.saveErrorMessage, null);
  assert.equal(state.saveStatusText, LOADOUT_SAVE_STATUS_CLEAN);
  assert.equal(flaky.store.getState().save.loadout.selected_generals.length, 2);
});

test("UX-01 v0.2 leaving auto-saves (nav/back), failure blocks leave, modal closes first, clean does not rewrite", () => {
  const flaky = createFlakyStore({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 3 },
  });
  const navigated = [];
  const backs = [];
  const saved = [];
  const page = createLoadoutPage({
    tables,
    saveStore: flaky.saveStore,
    onNavigate(target) {
      navigated.push(target);
    },
    onBackRequested(source) {
      backs.push(source);
    },
    onSaved(loadout) {
      saved.push(loadout);
    },
  });
  page.onEnter();
  let layout = layoutFor(page);
  const dexItem = layout.navItems.find((item) => item.id === "dex");
  touch(page, "tap", centerOf(dexItem.rect).x, centerOf(dexItem.rect).y);
  assert.deepEqual(navigated, ["dex"]);
  assert.equal(page.getState().savedCount, 0);
  assert.deepEqual(saved, []);
  assert.equal(page.getState().dirty, false);
  layout = layoutFor(page);
  const zhangfeiRow = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page, "tap", centerOf(zhangfeiRow.leadingRect).x, centerOf(zhangfeiRow.leadingRect).y);
  assert.equal(page.getState().dirty, true);
  flaky.setFail(true, "写入失败（模拟）");
  touch(page, "tap", centerOf(dexItem.rect).x, centerOf(dexItem.rect).y);
  assert.deepEqual(navigated, ["dex"]);
  let state = page.getState();
  assert.equal(state.savedCount, 0);
  assert.equal(state.dirty, true);
  assert.equal(state.saveStatusText, `${LOADOUT_SAVE_STATUS_ERROR_PREFIX}写入失败（模拟）`);
  assert.deepEqual(backs, []);
  assert.equal(page.handleBack(), true);
  assert.deepEqual(backs, []);
  assert.equal(page.getState().dirty, true);
  flaky.setFail(false);
  touch(page, "tap", centerOf(dexItem.rect).x, centerOf(dexItem.rect).y);
  assert.deepEqual(navigated, ["dex", "dex"]);
  state = page.getState();
  assert.equal(state.dirty, false);
  assert.equal(state.savedCount, 1);
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].selected_generals, ["gen_zhangfei"]);
  assert.deepEqual(flaky.store.getState().save.loadout.selected_generals, ["gen_zhangfei"]);
  assert.equal(page.handleBack(), true);
  assert.deepEqual(backs, ["system"]);
  assert.equal(page.getState().savedCount, 1);

  const flaky2 = createFlakyStore({
    generals: ["gen_guanyu", "gen_zhangfei"],
    fragments: { frag_zhangfei: 3 },
  });
  const backs2 = [];
  const saved2 = [];
  const page2 = createLoadoutPage({
    tables,
    saveStore: flaky2.saveStore,
    onBackRequested(source) {
      backs2.push(source);
    },
    onSaved(loadout) {
      saved2.push(loadout);
    },
  });
  page2.onEnter();
  let layout2 = layoutFor(page2);
  const zhangfeiRow2 = layout2.rows.find((row) => row.row.id === "gen_zhangfei");
  touch(page2, "tap", centerOf(zhangfeiRow2.leadingRect).x, centerOf(zhangfeiRow2.leadingRect).y);
  assert.equal(page2.getState().dirty, true);
  touch(page2, "longPress", centerOf(layout2.slotRects[0]).x, centerOf(layout2.slotRects[0]).y);
  assert.equal(page2.getState().modal.type, "detail");
  assert.equal(page2.handleBack(), true);
  assert.equal(page2.getState().modal, null);
  assert.equal(page2.getState().savedCount, 0);
  assert.equal(page2.getState().dirty, true);
  assert.deepEqual(backs2, []);
  assert.deepEqual(saved2, []);
  touch(page2, "tap", centerOf(zhangfeiRow2.formationHitRect).x, centerOf(zhangfeiRow2.formationHitRect).y);
  assert.equal(page2.getState().modal.type, "formation");
  assert.equal(page2.handleBack(), true);
  assert.equal(page2.getState().modal, null);
  assert.equal(page2.getState().savedCount, 0);
  assert.deepEqual(backs2, []);
});

test("UX-01 v0.2 Q4 keeps equipment on replace/remove/swap, persists unselected entries, keeps validation strict", () => {
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
    armors: ["eq_xuantiejia", "eq_baguapao"],
  });
  let working = {
    slots: ["gen_guanyu", null, null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
    },
    selectedSlot: 0,
  };
  let assigned = assignGeneralToSelectedSlot(catalog, save, working, "gen_zhangfei");
  assert.equal(assigned.ok, true);
  working = assigned.value;
  assert.deepEqual(working.slots, ["gen_zhangfei", null, null]);
  assert.deepEqual(working.equipmentByGeneral.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  assert.deepEqual(working.equipmentByGeneral.gen_zhangfei, {
    weapon: null,
    armor: null,
  });
  working = selectSlot(catalog, working, 0).value;
  assigned = assignGeneralToSelectedSlot(catalog, save, working, "gen_guanyu");
  assert.equal(assigned.ok, true);
  working = assigned.value;
  assert.deepEqual(working.equipmentByGeneral.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  const removed = removeGeneralFromWorking(catalog, working, "gen_guanyu");
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.value.slots, [null, null, null]);
  assert.deepEqual(removed.value.equipmentByGeneral.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  const built = buildLoadoutState(catalog, removed.value);
  assert.deepEqual(built.selected_generals, []);
  assert.deepEqual(built.equipment_by_general.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  const okValidation = validateLoadout(catalog, save, {
    selected_generals: ["gen_zhangfei"],
    equipment_by_general: {
      gen_zhangfei: { weapon: "eq_zhangbashemao", armor: null },
      gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
    },
  });
  assert.equal(okValidation.ok, true);
  const wrongGeneral = validateLoadout(catalog, save, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhangfei: { weapon: "eq_qinglongdao", armor: null },
    },
  });
  assert.ok(wrongGeneral.issues.some((issue) => issue.code === "equipment_wrong_general"));
  const badSlot = validateLoadout(catalog, save, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_xuantiejia", armor: null },
    },
  });
  assert.ok(badSlot.issues.some((issue) => issue.code === "equipment_slot_mismatch"));
  const missing = validateLoadout(catalog, save, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: {
      gen_guanyu: { weapon: "eq_missing", armor: null },
    },
  });
  assert.ok(missing.issues.some((issue) => issue.code === "equipment_not_found"));
  const both = {
    slots: ["gen_guanyu", "gen_zhangfei", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      gen_zhangfei: { weapon: "eq_zhangbashemao", armor: null },
    },
    selectedSlot: 1,
  };
  const swapped = assignGeneralToSelectedSlot(catalog, save, both, "gen_guanyu");
  assert.equal(swapped.ok, true);
  assert.deepEqual(swapped.value.slots, ["gen_zhangfei", "gen_guanyu", null]);
  assert.deepEqual(swapped.value.equipmentByGeneral.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  assert.deepEqual(swapped.value.equipmentByGeneral.gen_zhangfei, {
    weapon: "eq_zhangbashemao",
    armor: null,
  });

  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: { frag_zhangfei: 3, frag_eq_qinglongdao: 2, frag_eq_xuantie: 2 },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      },
    },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  touch(page, "longPress", centerOf(layout.slotRects[0]).x, centerOf(layout.slotRects[0]).y);
  let state = page.getState();
  const detail = getGeneralDetail(
    catalog,
    store.getState().save,
    {
      slots: state.slots,
      equipmentByGeneral: {
        gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" },
      },
      selectedSlot: state.selectedSlot,
    },
    "gen_guanyu",
  );
  const detailLayout = computeLoadoutDetailLayout(createTheme(), detail);
  touch(page, "tap", centerOf(detailLayout.removeButtonRect).x, centerOf(detailLayout.removeButtonRect).y);
  assert.deepEqual(page.getState().slots, [null, null, null]);
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.saveButtonRect).x, centerOf(layout.saveButtonRect).y);
  assert.equal(page.getState().dirty, false);
  assert.deepEqual(store.getState().save.loadout.equipment_by_general.gen_guanyu, {
    weapon: "eq_qinglongdao",
    armor: "eq_xuantiejia",
  });
  const restarted = createLoadoutPage({ tables, saveStore: store });
  restarted.onEnter();
  let rState = restarted.getState();
  assert.deepEqual(rState.slots, [null, null, null]);
  assert.equal(rState.rows.find((row) => row.id === "gen_guanyu").weaponId, "eq_qinglongdao");
  let rLayout = layoutFor(restarted);
  touch(restarted, "tap", centerOf(rLayout.slotRects[0]).x, centerOf(rLayout.slotRects[0]).y);
  rLayout = layoutFor(restarted);
  const guanyuRow = rLayout.rows.find((row) => row.row.id === "gen_guanyu");
  touch(restarted, "tap", centerOf(guanyuRow.leadingRect).x, centerOf(guanyuRow.leadingRect).y);
  rState = restarted.getState();
  assert.deepEqual(rState.slots, ["gen_guanyu", null, null]);
  assert.equal(rState.rows.find((row) => row.id === "gen_guanyu").weaponId, "eq_qinglongdao");
  assert.equal(rState.rows.find((row) => row.id === "gen_guanyu").armorId, "eq_xuantiejia");
  assert.equal(rState.validation.ok, true);
});

test("UX-01 follow-up: tapping blank cancels the selected deployed slot and row tap needs a selection", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let state = page.getState();
  assert.equal(state.selectedSlot, 0);
  let layout = layoutFor(page);
  assert.ok(layout.slotBadges[0]);
  // Click deployed slot 1: selected target moves to slot 1 and badge follows it.
  touch(page, "tap", centerOf(layout.slotRects[1]).x, centerOf(layout.slotRects[1]).y);
  state = page.getState();
  assert.equal(state.selectedSlot, 1);
  layout = layoutFor(page);
  assert.equal(layout.slotBadges[0], null);
  assert.ok(layout.slotBadges[1]);
  // Tap blank area below the list rows: selection is cancelled, nothing is dirty.
  const blankX = LOGICAL_WIDTH / 2;
  const blankY = layout.listRect.y + layout.listRect.height + 4;
  assert.equal(hitTestLoadout(layout, blankX, blankY), null);
  touch(page, "tap", blankX, blankY);
  state = page.getState();
  assert.equal(state.selectedSlot, null);
  assert.equal(state.dirty, false);
  layout = layoutFor(page);
  assert.ok(layout.slotBadges.every((badge) => badge === null));
  assert.ok(layout.rows.every((row) => !row.selected));
  const rec = renderPage(page);
  assert.equal(renderedTexts(rec.ops).includes(LOADOUT_SLOT_BADGE), false);
  // With no selected slot, tapping an unlocked roster row does not replace any slot.
  const zhangfeiRow = layout.rows.find((row) => row.row.id === "gen_zhangfei");
  assert.ok(zhangfeiRow);
  touch(page, "tap", centerOf(zhangfeiRow.leadingRect).x, centerOf(zhangfeiRow.leadingRect).y);
  state = page.getState();
  assert.deepEqual(state.slots, ["gen_guanyu", null, null]);
  assert.equal(state.selectedSlot, null);
  assert.equal(state.dirty, false);
  // Tapping a deployed slot again restores selection + badge.
  touch(page, "tap", centerOf(layout.slotRects[0]).x, centerOf(layout.slotRects[0]).y);
  state = page.getState();
  assert.equal(state.selectedSlot, 0);
  layout = layoutFor(page);
  assert.ok(layout.slotBadges[0]);
  // Filter and other controls are not blank: selection stays; blank tap then cancels again.
  const shu = layout.filterChips.find((chip) => chip.label === "蜀");
  touch(page, "tap", centerOf(shu.rect).x, centerOf(shu.rect).y);
  assert.equal(page.getState().selectedSlot, 0);
  layout = layoutFor(page);
  touch(page, "tap", blankX, layout.listRect.y + layout.listRect.height + 4);
  assert.equal(page.getState().selectedSlot, null);
  // Long press on a row still opens the detail panel even without a selected slot.
  const guanyuRow = layout.rows.find((row) => row.row.id === "gen_guanyu");
  touch(page, "longPress", centerOf(guanyuRow.leadingRect).x, centerOf(guanyuRow.leadingRect).y);
  assert.equal(page.getState().modal.type, "detail");
  assert.equal(page.getState().selectedSlot, null);
});


test("B-04 阵容页列表可上下拖动滚动且不误触行点击", () => {
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu"],
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  const layout = layoutFor(page);
  assert.ok(layout.maxScroll > 0, "15 generals must overflow the list");
  const startX = layout.listRect.x + layout.listRect.width / 2;
  const startY = layout.listRect.y + 120;
  const beforeRows = page.getState().rows;
  const beforeOffset = page.getState().scrollOffset;
  page.onInput({
    type: "start",
    x: startX,
    y: startY,
    screenX: startX,
    screenY: startY,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
  page.onInput({
    type: "move",
    x: startX,
    y: startY - 320,
    screenX: startX,
    screenY: startY - 320,
    pointerId: 1,
    timestamp: 100,
    durationMs: 100,
  });
  page.onInput({
    type: "end",
    x: startX,
    y: startY - 320,
    screenX: startX,
    screenY: startY - 320,
    pointerId: 1,
    timestamp: 200,
    durationMs: 200,
  });
  const afterState = page.getState();
  assert.ok(afterState.scrollOffset > beforeOffset, "drag up should increase scroll offset");
  assert.equal(afterState.modal, null, "dragging must not open a detail modal");
  const scrolledLayout = layoutFor(page);
  assert.ok(scrolledLayout.rows.length > 0);
  assert.notDeepEqual(
    scrolledLayout.rows.map((row) => row.row.id),
    layout.rows.map((row) => row.row.id),
    "visible rows must change after scrolling",
  );
});


test("G-02 unit pool core: fixed six, config order, soft formation coverage and deterministic fill", () => {
  assert.equal(catalog.unitPoolMin, 6);
  assert.equal(catalog.unitPoolMax, 6);
  const enabledUnitIds = catalog.units
    .filter((unit) => unit.enabled)
    .map((unit) => unit.id);
  const save = saveLike({
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    progression: {
      unit_stars: { unit_daodun: 4, unit_gongbing: 2 },
    },
  });
  const initial = createWorkingLoadout(catalog, save);
  assert.deepEqual(initial.unitPool, enabledUnitIds.slice(0, 6));
  assert.deepEqual(effectiveUnitPoolIds(catalog, initial.unitPool), initial.unitPool);
  assert.deepEqual(effectiveUnitPoolIds(catalog, []), initial.unitPool);
  assert.equal(unitPoolSummary(catalog, initial.unitPool), "6/6");

  const validSix = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_jibing",
    "unit_nubing",
  ];
  assert.equal(unitPoolSummary(catalog, validSix), "6/6");
  assert.deepEqual(validateUnitPool(catalog, validSix), []);
  assert.equal(validateUnitPool(catalog, [])[0].code, "unit_pool_too_few");
  assert.equal(
    validateUnitPool(catalog, validSix.slice(0, 5))[0].code,
    "unit_pool_too_few",
  );
  assert.equal(
    validateUnitPool(catalog, enabledUnitIds.slice(0, 7))[0].code,
    "unit_pool_too_many",
  );
  assert.ok(
    validateUnitPool(catalog, [
      "unit_daodun",
      "unit_daodun",
      "unit_gongbing",
      "unit_qibing",
      "unit_jibing",
      "unit_nubing",
    ]).some((issue) => issue.code === "unit_pool_duplicate"),
  );
  assert.ok(
    validateUnitPool(catalog, [
      "unit_daodun",
      "unit_changqiang",
      "unit_unknown",
      "unit_qibing",
      "unit_jibing",
      "unit_nubing",
    ]).some((issue) => issue.code === "unit_not_found"),
  );
  const disabledTables = {
    ...tables,
    units: tables.units.map((row) =>
      row.id === "unit_chongche" ? { ...row, enabled: false } : row,
    ),
  };
  const disabledCatalog = createLoadoutCatalog(disabledTables);
  assert.ok(
    validateUnitPool(disabledCatalog, [
      "unit_daodun",
      "unit_changqiang",
      "unit_gongbing",
      "unit_qibing",
      "unit_jibing",
      "unit_chongche",
    ]).some((issue) => issue.code === "unit_disabled"),
  );

  const invalidLoadout = validateLoadout(catalog, save, {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    unit_pool: validSix.slice(0, 5),
  });
  assert.equal(invalidLoadout.ok, false);
  assert.ok(
    invalidLoadout.issues.some((issue) => issue.code === "unit_pool_too_few"),
  );

  const explicit = createWorkingLoadout(catalog, {
    ...save,
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
      unit_pool: validSix,
    },
  });
  const overLimit = toggleUnitPoolUnit(catalog, explicit, "unit_zhongdun");
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.code, "unit_pool_limit");
  const removed = toggleUnitPoolUnit(catalog, explicit, "unit_daodun");
  assert.equal(removed.ok, true);
  assert.equal(removed.value.unitPool.length, 5);
  const replaced = toggleUnitPoolUnit(catalog, removed.value, "unit_zhongdun");
  assert.equal(replaced.ok, true);
  assert.deepEqual(replaced.value.unitPool, [
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
    "unit_nubing",
  ]);
  const oneLeft = Object.freeze({
    ...explicit,
    unitPool: Object.freeze(["unit_daodun"]),
  });
  const lastRemoved = toggleUnitPoolUnit(catalog, oneLeft, "unit_daodun");
  assert.equal(lastRemoved.ok, false);
  assert.equal(lastRemoved.code, "unit_pool_last");

  const defaultOptions = buildUnitPoolOptions(catalog, save, []);
  assert.equal(defaultOptions.length, 9);
  assert.equal(
    defaultOptions.filter((option) => option.selected).length,
    6,
  );
  const daodunOption = defaultOptions.find((option) => option.id === "unit_daodun");
  assert.equal(daodunOption.starText, "4★");
  assert.equal(daodunOption.glyph, "刀");
  assert.equal(daodunOption.selected, true);
  const explicitOptions = buildUnitPoolOptions(catalog, save, validSix);
  assert.equal(
    explicitOptions.find((option) => option.id === "unit_zhongdun").selected,
    false,
  );

  const coverage = getLoadoutFormationCoverage(
    catalog,
    ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    ["unit_daodun", "unit_gongbing", "unit_qibing"],
  );
  assert.equal(coverage.length, 3);
  assert.deepEqual(coverage[0].missingUnitIds, []);
  assert.deepEqual(coverage[0].missingTags, []);
  assert.deepEqual(coverage[1].missingUnitIds, ["unit_changqiang"]);
  assert.deepEqual(coverage[1].missingUnitNames, ["长枪"]);
  assert.deepEqual(coverage[2].missingUnitIds, ["unit_zhongdun", "unit_nubing"]);
  assert.deepEqual(coverage[2].missingUnitNames, ["重盾", "弩兵"]);
  assert.equal(unitTagLabel("back"), "后排");
  assert.equal(unitTagLabel("flank"), "侧翼");

  const needsNubing = {
    slots: ["gen_guanyu", "gen_zhugeliang", null],
    equipmentByGeneral: {
      gen_guanyu: { weapon: null, armor: null },
      gen_zhugeliang: { weapon: null, armor: null },
    },
    selectedSlot: 0,
    unitPool: [
      "unit_daodun",
      "unit_changqiang",
      "unit_gongbing",
      "unit_qibing",
      "unit_zhongdun",
      "unit_chongche",
    ],
  };
  const filled = fillUnitPoolFromFormations(catalog, needsNubing);
  assert.equal(filled.ok, true);
  assert.deepEqual(filled.value.unitPool, [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_nubing",
  ]);
  assert.match(filled.message, /移除冲车/);
  assert.match(filled.message, /加入弩兵/);
  const afterFillCoverage = getLoadoutFormationCoverage(
    catalog,
    filled.value.slots,
    filled.value.unitPool,
  );
  assert.ok(afterFillCoverage.every((entry) => entry.covered));
  assert.equal(needsNubing.unitPool.length, 6, "fill never mutates its input");
  assert.equal(
    validateLoadout(catalog, save, buildLoadoutState(catalog, filled.value)).ok,
    true,
    "soft coverage warning must not block saving",
  );
  const noOp = fillUnitPoolFromFormations(catalog, initial);
  assert.equal(noOp.ok, true);
  assert.equal(noOp.value, initial, "full covering cohort remains untouched");
});

test("G-02 SCR-02 page: six glyph tiles, inline fill, and fixed-six selector without guidance/restore", () => {
  const initialPool = [
    "unit_daodun",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_nubing",
    "unit_zhongqi",
  ];
  const { store } = createStoreWithSave({
    generals: ["gen_guanyu", "gen_zhangfei"],
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
      unit_pool: initialPool,
    },
    progression: {
      unit_stars: { unit_daodun: 4, unit_changqiang: 2 },
    },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let state = page.getState();
  assert.deepEqual(state.unitPool, initialPool);
  assert.equal(state.unitPoolSummaryText, "6/6");
  assert.equal(state.unitPoolCoverage.length, 2);
  assert.deepEqual(state.unitPoolCoverage[0].missingUnitIds, []);
  assert.deepEqual(state.unitPoolCoverage[0].missingTags, []);
  assert.deepEqual(state.unitPoolCoverage[1].missingUnitIds, ["unit_changqiang"]);
  assert.deepEqual(state.unitPoolCoverage[1].missingUnitNames, ["长枪"]);

  let layout = layoutFor(page);
  assert.equal(layout.poolGlyphRects.length, 6);
  assert.ok(layout.poolBlockRect.height > 104);
  assert.equal(layout.poolActionRect.height, 88);
  assert.ok(layout.poolSelectRect.height >= 88);
  for (const glyphRect of layout.poolGlyphRects) {
    assert.ok(glyphRect.x >= layout.poolBlockRect.x);
    assert.ok(glyphRect.x + glyphRect.width <= layout.poolActionRect.x - 8);
    assert.ok(glyphRect.y + glyphRect.height <= layout.poolCoverageY);
  }
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.poolActionRect).x, centerOf(layout.poolActionRect).y).kind,
    "pool-action",
  );
  assert.equal(
    hitTestLoadout(layout, centerOf(layout.poolSelectRect).x, centerOf(layout.poolSelectRect).y).kind,
    "pool-select",
  );
  const initialOps = renderPage(page).ops.filter((op) => op.op === "fillText");
  const selectedGlyphs = buildUnitPoolOptions(catalog, store.getState().save, initialPool)
    .filter((option) => option.selected)
    .map((option) => option.glyph);
  assert.equal(selectedGlyphs.length, 6);
  layout.poolGlyphRects.forEach((glyphRect, index) => {
    assert.ok(
      initialOps.some(
        (op) =>
          op.text === selectedGlyphs[index] &&
          Math.abs(op.args[1] - (glyphRect.x + glyphRect.width / 2)) < 0.01 &&
          Math.abs(op.args[2] - (glyphRect.y + glyphRect.height / 2)) < 0.01,
      ),
      `glyph tile ${index} must render ${selectedGlyphs[index]}`,
    );
  });
  let texts = renderedTexts(initialOps);
  for (const expected of [
    LOADOUT_UNIT_POOL_HEADING,
    "6/6",
    LOADOUT_UNIT_POOL_FILL_LABEL,
    "阵法缺：长枪",
  ]) {
    assert.ok(texts.some((text) => text.includes(expected)), expected);
  }

  touch(
    page,
    "tap",
    centerOf(layout.poolActionRect).x,
    centerOf(layout.poolActionRect).y,
  );
  state = page.getState();
  assert.deepEqual(state.unitPool, [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_nubing",
  ]);
  assert.equal(state.dirty, true);
  assert.deepEqual(store.getState().save.loadout.unit_pool, initialPool);
  assert.ok(state.unitPoolCoverage.every((entry) => entry.covered));

  layout = layoutFor(page);
  assert.equal(layout.poolActionLabel, LOADOUT_UNIT_POOL_SELECT_LABEL);
  assert.ok(
    renderedTexts(renderPage(page).ops).some((text) =>
      text.includes("阵法覆盖：2 阵均满足"),
    ),
  );
  touch(
    page,
    "tap",
    centerOf(layout.poolSelectRect).x,
    centerOf(layout.poolSelectRect).y,
  );
  state = page.getState();
  assert.equal(state.unitPoolEditing, true);
  assert.deepEqual(state.unitPoolDraft, state.unitPool);
  assert.equal(state.unitPoolDraftSummaryText, "6/6");
  assert.equal(state.unitPoolDraftMessage, "");
  layout = layoutFor(page);
  assert.ok(layout.poolPanelRect);
  assert.equal("poolRestoreButtonRect" in layout, false);
  assert.equal(layout.poolCancelButtonRect.height, 88);
  assert.equal(layout.poolSaveButtonRect.height, 88);
  assert.ok(layout.poolPanelRows.length > 0);
  assert.ok(layout.poolPanelRows.every((row) => row.rect.height >= 88));
  assert.equal(
    layout.poolPanelRect.y + layout.poolPanelRect.height,
    layout.navRect.y,
    "unit-pool panel covers the lineup bottom bar",
  );
  assert.ok(
    layout.poolPanelRect.y <= layout.saveButtonRect.y &&
      layout.poolPanelRect.y + layout.poolPanelRect.height >=
        layout.saveButtonRect.y + layout.saveButtonRect.height,
    "unit-pool panel covers the lineup save button",
  );
  assert.notEqual(
    hitTestLoadout(
      layout,
      centerOf(layout.saveButtonRect).x,
      centerOf(layout.saveButtonRect).y,
    )?.kind,
    "save",
  );
  const selectorTexts = renderedTexts(renderPage(page).ops);
  for (const expected of [
    LOADOUT_UNIT_POOL_CANCEL_LABEL,
    LOADOUT_UNIT_POOL_SAVE_LABEL,
    "4★",
    "2★",
    "6/6",
  ]) {
    assert.ok(selectorTexts.some((text) => text.includes(expected)), expected);
  }
  assert.equal(
    selectorTexts.some((text) => text === LOADOUT_SAVE_LABEL),
    false,
    "underlying lineup save button is not rendered while selecting units",
  );
  for (const forbidden of ["草稿", "恢复全部", "勾选", "覆盖", "阵法缺"]) {
    assert.equal(
      selectorTexts.some((text) => text.includes(forbidden)),
      false,
      `selector must not render guidance: ${forbidden}`,
    );
  }

  // Deselect a unit, then cancel; the already-applied six-unit working pool stays.
  const firstRow = layout.poolPanelRows.find((row) => row.index === 0);
  assert.ok(firstRow);
  touch(page, "tap", centerOf(firstRow.rect).x, centerOf(firstRow.rect).y);
  state = page.getState();
  assert.equal(state.unitPoolDraft.length, 5);
  layout = layoutFor(page);
  touch(
    page,
    "tap",
    centerOf(layout.poolCancelButtonRect).x,
    centerOf(layout.poolCancelButtonRect).y,
  );
  state = page.getState();
  assert.equal(state.unitPoolEditing, false);
  assert.equal(state.unitPool.length, 6);

  // Reopen and save the valid six-unit pool; persistence updates atomically.
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.poolSelectRect).x, centerOf(layout.poolSelectRect).y);
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.poolSaveButtonRect).x, centerOf(layout.poolSaveButtonRect).y);
  state = page.getState();
  assert.equal(state.unitPoolEditing, false);
  assert.deepEqual(store.getState().save.loadout.unit_pool, state.unitPool);
  assert.equal(state.savedCount, 1);

  // A five-unit draft cannot save; repair it to six and persist.
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.poolSelectRect).x, centerOf(layout.poolSelectRect).y);
  layout = layoutFor(page);
  const selectedRow = layout.poolPanelRows.find((row) =>
    state.unitPool.includes(catalog.units[row.index].id),
  );
  assert.ok(selectedRow);
  touch(page, "tap", centerOf(selectedRow.rect).x, centerOf(selectedRow.rect).y);
  state = page.getState();
  assert.equal(state.unitPoolDraft.length, 5);
  const savedBeforeInvalid = JSON.stringify(store.getState().save);
  touch(page, "tap", centerOf(layout.poolSaveButtonRect).x, centerOf(layout.poolSaveButtonRect).y);
  state = page.getState();
  assert.equal(state.unitPoolEditing, true);
  assert.match(state.unitPoolDraftError, /兵种池必须选择 6 个兵种（当前 5）/);
  assert.equal(state.unitPool.length, 6);
  assert.equal(JSON.stringify(store.getState().save), savedBeforeInvalid);
  layout = layoutFor(page);
  const repairRow = layout.poolPanelRows.find((row) => row.index === selectedRow.index);
  assert.ok(repairRow);
  touch(page, "tap", centerOf(repairRow.rect).x, centerOf(repairRow.rect).y);
  state = page.getState();
  assert.equal(state.unitPoolDraft.length, 6);
  assert.equal(state.unitPoolDraftError, null);
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.poolSaveButtonRect).x, centerOf(layout.poolSaveButtonRect).y);
  state = page.getState();
  assert.equal(state.unitPoolEditing, false);
  assert.deepEqual(store.getState().save.loadout.unit_pool, state.unitPool);
  assert.equal(state.savedCount, 2);

  // Dragging the selector list scrolls without toggling or flickering into the base list.
  layout = layoutFor(page);
  touch(page, "tap", centerOf(layout.poolSelectRect).x, centerOf(layout.poolSelectRect).y);
  layout = layoutFor(page);
  assert.ok(layout.poolPanelMaxScroll > 0);
  const list = layout.poolPanelListRect;
  const startX = centerOf(list).x;
  const startY = list.y + Math.min(160, list.height / 2);
  state = page.getState();
  const draftBeforeDrag = state.unitPoolDraft;
  page.onInput({
    type: "start",
    x: startX,
    y: startY,
    screenX: startX,
    screenY: startY,
    pointerId: 1,
    timestamp: 0,
    durationMs: 0,
  });
  page.onInput({
    type: "move",
    x: startX,
    y: startY - 180,
    screenX: startX,
    screenY: startY - 180,
    pointerId: 1,
    timestamp: 100,
    durationMs: 100,
  });
  page.onInput({
    type: "end",
    x: startX,
    y: startY - 180,
    screenX: startX,
    screenY: startY - 180,
    pointerId: 1,
    timestamp: 200,
    durationMs: 200,
  });
  state = page.getState();
  assert.ok(state.poolScrollOffset > 0);
  assert.deepEqual(state.unitPoolDraft, draftBeforeDrag);
  assert.equal(state.unitPoolEditing, true);
  const draggedTexts = renderedTexts(renderPage(page).ops);
  assert.equal(
    draggedTexts.some((text) => text === LOADOUT_UNIT_POOL_HEADING),
    false,
    "selector overlay replaces the base pool block/list instead of drawing beneath it",
  );

  // Large-text/high-contrast/reduced-motion geometry remains ordered with 88px actions.
  const largeTheme = createTheme({
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  });
  const largeLayout = computeLoadoutLayout(largeTheme, {
    safeTop: 96,
    safeBottom: 68,
    logicalHeight: 1400,
    slots: state.slots,
    selectedSlot: 0,
    filter: "全部",
    rows: state.rows,
    issues: state.validation.issues,
    unitPoolSummaryText: "6/6",
    unitPoolCoverage: state.unitPoolCoverage,
    unitPoolEditing: true,
    unitPoolDraftSummaryText: "5/6",
    unitPoolDraftMessage: "兵种池必须选择 6 个兵种（当前 5），请先取消一个再选择另一个以完成替换",
    unitPoolDraftMessageTone: "danger",
    unitPoolOptionCount: 9,
    poolScrollOffset: 0,
  });
  assert.equal(largeLayout.poolPanelRect.y, largeLayout.poolBlockRect.y);
  assert.equal(largeLayout.poolGlyphRects.length, 6);
  assert.ok(largeLayout.poolPanelListRect.height >= 88);
  assert.ok(
    largeLayout.poolPanelListRect.y + largeLayout.poolPanelListRect.height <=
      largeLayout.poolCancelButtonRect.y,
  );
  assert.equal(largeLayout.poolCancelButtonRect.height, 88);
  assert.equal(largeLayout.poolSaveButtonRect.height, 88);
  assert.ok(largeLayout.poolRowHeight >= 88);
  assert.ok(
    largeLayout.poolSaveButtonRect.x + largeLayout.poolSaveButtonRect.width <=
      largeLayout.poolPanelRect.x + largeLayout.poolPanelRect.width,
  );
});

test("G-03 follow-up lineup: readable detail copy, wider star/faction gap, continuous bottom coverage and clipped row hits", () => {
  const allGenerals = tables.generals.map((row) => row.id);
  const { store } = createStoreWithSave({
    generals: allGenerals,
    progression: { general_stars: { gen_guanyu: 0 } },
  });
  const page = createLoadoutPage({ tables, saveStore: store });
  page.onEnter();
  let layout = layoutFor(page);
  assert.ok(layout.rows.length > 0);
  for (const row of layout.rows) {
    assert.ok(row.starRect.x >= row.nameRect.x);
    assert.ok(
      row.factionRect.x - (row.starRect.x + row.starRect.width) >= 16,
      "star and faction keep a readable 16px gap",
    );
  }

  const list = layout.listRect;
  const startX = list.x + list.width / 2;
  const startY = list.y + list.height * 0.65;
  touch(page, "start", startX, startY);
  touch(page, "move", startX, startY - 180);
  touch(page, "end", startX, startY - 180);
  layout = layoutFor(page);
  assert.ok(layout.scrollOffset > 0);
  const first = layout.rows[0];
  const last = layout.rows[layout.rows.length - 1];
  assert.ok(first.rect.y <= layout.listRect.y + 0.001);
  assert.ok(
    last.rect.y + last.rect.height >=
      layout.listRect.y + layout.listRect.height - 0.001,
    "partially visible row fills the bottom of the list while scrolling",
  );
  const belowList = hitTestLoadout(
    layout,
    layout.listRect.x + layout.listRect.width / 2,
    layout.listRect.y + layout.listRect.height + 4,
  );
  assert.notEqual(belowList?.kind, "row");
  assert.notEqual(belowList?.kind, "formation");

  const detailPage = createLoadoutPage({ tables, saveStore: store });
  detailPage.onEnter();
  const detailGrid = layoutFor(detailPage);
  const guanyuRow = detailGrid.rows.find((row) => row.row.id === "gen_guanyu");
  assert.ok(guanyuRow);
  touch(
    detailPage,
    "longPress",
    centerOf(guanyuRow.leadingRect).x,
    centerOf(guanyuRow.leadingRect).y,
  );
  assert.equal(detailPage.getState().modal.type, "detail");
  const detail = getGeneralDetail(
    catalog,
    store.getState().save,
    { slots: [], equipmentByGeneral: {}, selectedSlot: null },
    "gen_guanyu",
  );
  assert.ok(detail);
  const detailLayout = computeLoadoutDetailLayout(createTheme(), detail, {
    logicalHeight: LOGICAL_HEIGHT,
  });
  assert.deepEqual(
    detailLayout.metricTiles.map((metric) => [metric.label, metric.value]),
    [
      ["生命", "260"],
      ["攻击", "30"],
      ["防御", "45"],
      ["兵力", "4"],
    ],
  );
  assert.equal(detailLayout.nameRecipeLabel, "姓名配方 · 阵营：蜀");
  assert.deepEqual(
    detailLayout.nameRecipeChips.map((chip) => chip.label),
    ["关", "羽"],
  );
  assert.equal(detailLayout.formationCardTitle, "青龙偃月阵");
  assert.ok(
    detailLayout.formationCardBodyLines.some((line) =>
      line.includes("前排生命上限 +30%；后排弓兵攻击 +30%"),
    ),
  );
  assert.ok(
    detailLayout.formationCardBodyLines.some((line) =>
      line.includes("成阵光环：全体生命上限 +10%"),
    ),
  );
  const texts = renderedTexts(renderPage(detailPage).ops);
  for (const expected of [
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
    "前排生命上限 +30%；后排弓兵攻击 +30%",
    "成阵光环：全体生命上限 +10%",
  ]) {
    assert.ok(texts.includes(expected), expected);
  }

  assert.deepEqual(unitDisplayTagLabels(["front", "melee", "shield"]), [
    "前排",
    "近战",
  ]);
  assert.deepEqual(unitDisplayTagLabels(["back", "ranged"]), ["后排", "远程"]);
  assert.deepEqual(unitDisplayTagLabels(["flank", "melee", "cavalry"]), [
    "近战",
  ]);
});
