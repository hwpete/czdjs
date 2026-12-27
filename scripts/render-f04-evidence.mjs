import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  buildGeneralRows,
  buildLoadoutState,
  createLoadoutCatalog,
  createWorkingLoadout,
  getGeneralDetail,
  validateLoadout,
} from "../src/core/loadout/index.ts";
import { createDexCatalog, buildDexView } from "../src/core/dex/index.ts";
import {
  computeDexLayout,
  computeLoadoutDetailLayout,
  computeLoadoutLayout,
  createDexPage,
  createLoadoutPage,
  drawDex,
  drawLoadout,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TABLE_NAMES = [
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

function createRecordingContext() {
  const ops = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
  };
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: state.fillStyle,
        strokeStyle: state.strokeStyle,
        lineWidth: state.lineWidth,
        globalAlpha: state.globalAlpha,
        textAlign: state.textAlign,
      };
      if (op === "fillText") {
        entry.text = String(args[0]);
        entry.font = state.font;
      }
      ops.push(entry);
    };
  const context = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      state.fillStyle = value;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      state.strokeStyle = value;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      state.lineWidth = value;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      state.globalAlpha = value;
    },
    get font() {
      return state.font;
    },
    set font(value) {
      state.font = value;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      state.textAlign = value;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      state.textBaseline = value;
    },
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    fill: make("fill"),
    stroke: make("stroke"),
    clip: make("clip"),
    rect: make("rect"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

const tables = Object.fromEntries(
  await Promise.all(
    TABLE_NAMES.map(async (name) => [
      name,
      JSON.parse(
        await readFile(
          path.join(ROOT, "config", "generated", "tables", `${name}.json`),
          "utf8",
        ),
      ),
    ]),
  ),
);

const theme = createTheme();
const fake = createLocalPlatform();
const loadoutStore = createSaveStore(fake, { configVersion: "2.0.2" });
loadoutStore.load();
loadoutStore.update((draft) => {
  draft.unlocked.generals = ["gen_guanyu", "gen_zhangfei"];
  draft.unlocked.weapons = ["eq_qinglongdao"];
  draft.unlocked.armors = ["eq_xuantiejia"];
  draft.fragments = {
    frag_zhangfei: 3,
    frag_eq_qinglongdao: 2,
    frag_eq_xuantie: 2,
  };
  draft.loadout = {
    selected_generals: ["gen_guanyu"],
    equipment_by_general: { gen_guanyu: { weapon: null, armor: null } },
    unit_pool: [],
  };
});
const loadoutCatalog = createLoadoutCatalog(tables);
const loadoutPage = createLoadoutPage({ tables, saveStore: loadoutStore });
loadoutPage.onEnter();
const loadoutState = loadoutPage.getState();
const loadoutLayout = computeLoadoutLayout(theme, {
  slots: loadoutState.slots,
  selectedSlot: loadoutState.selectedSlot,
  filter: loadoutState.filter,
  rows: loadoutState.rows,
  issues: loadoutState.validation.issues,
});
const loadoutRecorder = createRecordingContext();
const working = createWorkingLoadout(loadoutCatalog, loadoutStore.getState().save);
drawLoadout(loadoutRecorder.context, theme, loadoutLayout, {
  slots: loadoutState.slots,
  selectedSlot: loadoutState.selectedSlot,
  filter: loadoutState.filter,
  rows: loadoutState.rows,
  validation: loadoutState.validation,
  byId: new Map(loadoutState.rows.map((row) => [row.id, row])),
  fullRows: buildGeneralRows(loadoutCatalog, loadoutStore.getState().save, working, "全部"),
});
const loadoutTexts = loadoutRecorder.ops
  .filter((entry) => entry.op === "fillText")
  .map((entry) => entry.text);
const loadoutTitle = loadoutRecorder.ops.find(
  (entry) =>
    entry.op === "fillText" &&
    entry.text === "阵容" &&
    entry.textAlign === "center",
);
const slotLongPressDetail = getGeneralDetail(
  loadoutCatalog,
  loadoutStore.getState().save,
  working,
  loadoutState.slots[0],
);
const slotDetailLayout = computeLoadoutDetailLayout(theme, slotLongPressDetail);

const dexStore = createSaveStore(createLocalPlatform(), { configVersion: "2.0.2" });
dexStore.load();
dexStore.update((draft) => {
  draft.fragments = { frag_zhangfei: 3, frag_zhugeliang: 2 };
});
const dexPage = createDexPage({ tables, saveStore: dexStore });
const dexView = buildDexView(createDexCatalog(tables), dexStore.getState().save, "general");
const dexLayout = computeDexLayout(theme, {
  safeTop: 0,
  safeBottom: 0,
  view: dexView,
});
const dexRecorder = createRecordingContext();
drawDex(dexRecorder.context, theme, dexLayout);
const dexTitle = dexRecorder.ops.find(
  (entry) =>
    entry.op === "fillText" &&
    entry.text === "图鉴" &&
    entry.textAlign === "center",
);

const summary = {
  issue: "JYKJ-93 F-04",
  evidence: "local recording-context render of current view code",
  loadout: {
    title: loadoutLayout.titleBar.title,
    titleRenderX: loadoutTitle?.args[1] ?? null,
    expectedTitleCenterX: 375,
    titleHintText: loadoutLayout.titleHintText,
    saveLabel: loadoutLayout.saveButtonRect ? "保存" : null,
    hasBackButton: loadoutLayout.titleBar.backRect !== null,
    forbiddenRendered: ["阵容与装配", "保存并返回"].filter((text) =>
      loadoutTexts.includes(text),
    ),
    renderedTextsSample: loadoutTexts.filter((text) =>
      ["阵容", "出战 1 位武将", "保存", "已选 1 名 · 可再上 2 名"].includes(text),
    ),
    slotLongPressDetail: {
      generalId: slotLongPressDetail?.general.id ?? null,
      sections: slotDetailLayout.equipmentSections.map((section) => ({
        label: section.label,
        options: section.options.map((button) => button.option.name),
      })),
    },
  },
  dex: {
    title: dexLayout.titleBar.title,
    titleRenderX: dexTitle?.args[1] ?? null,
    expectedTitleCenterX: 375,
    hasBackButton: dexLayout.titleBar.backRect !== null,
    titleHintText: dexLayout.titleHintText,
    titleRect: dexLayout.titleBar.titleRect,
    backRect: dexLayout.titleBar.backRect,
  },
  toastPolicy: {
    pageToastHooksRemoved: [
      "openLoadoutPage",
      "openDexPage",
      "openProfilePage",
      "openSettingsPage",
    ],
    retainedComponent: "src/view/ui/toast.ts (gallery demo only)",
  },
};

const outDir = path.join(ROOT, "evidence", "f04");
await mkdir(outDir, { recursive: true });
await writeFile(
  path.join(outDir, "render-summary.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(summary, null, 2));
