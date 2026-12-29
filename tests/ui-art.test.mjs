import test from "node:test";
import assert from "node:assert/strict";
import { createResourceCatalog } from "../src/assets/index.ts";
import {
  bindUiArtContext,
  createUiArt,
  drawUiBusinessGlyph,
  drawUiFramedPanel,
  drawUiIcon,
  drawUiNineSlice,
  drawUiProgress,
  drawUiSprite,
  equipmentIconKeyFor,
  techIconKeyFor,
} from "../src/view/ui/assets.ts";

function createRecordingContext() {
  const ops = [];
  const state = { globalAlpha: 1, fillStyle: "#000000" };
  const context = {
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value) { state.globalAlpha = value; },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value) { state.fillStyle = value; },
    save() { ops.push(["save", state.globalAlpha, state.fillStyle]); },
    restore() { ops.push(["restore", state.globalAlpha, state.fillStyle]); },
    fillRect(x, y, width, height) { ops.push(["fillRect", x, y, width, height, state.fillStyle]); },
    drawImage(...args) { ops.push(["drawImage", ...args, state.globalAlpha]); },
  };
  return { context, ops };
}

function createArt() {
  const catalog = createResourceCatalog();
  const loaded = new Map();
  const calls = [];
  const resources = {
    catalog,
    async load(id) {
      calls.push(id);
      loaded.set(id, { path: `${id}.png`, source: { kind: "fake-image", id } });
      return { ok: true, id, kind: "image", path: `${id}.png`, bytes: 1, sha256: "0", value: loaded.get(id) };
    },
    getData(id) { return loaded.get(id) ?? null; },
  };
  return { art: createUiArt(resources), catalog, calls };
}

test("ui-v13 art preloads the 25 runtime atlases and resolves manifest sprites", async () => {
  const { art, catalog, calls } = createArt();
  const summary = await art.preload();
  assert.equal(summary.requested, 25);
  assert.equal(summary.loaded.length, 25);
  assert.deepEqual(summary.failed, []);
  assert.equal(calls.length, 25);
  assert.equal(catalog.getUiAsset("title_home_brand")?.sprites.length, 1);
  assert.equal(art.getSprite("title_home_brand", "main")?.key, "main");
  assert.equal(art.getSprite("button_primary_9slice", "normal")?.slice?.[0], 26);
  assert.equal(art.getSprite("ico_action_family", "ico_action_back")?.key, "ico_action_back@2x");
});

test("ui-v13 sprite and nine-slice drawing map atlas coordinates to Canvas drawImage", async () => {
  const { art } = createArt();
  await art.preload();
  const { context, ops } = createRecordingContext();
  bindUiArtContext(context, art);
  assert.equal(drawUiSprite(context, "title_home_brand", "main", { x: 0, y: 10, width: 750, height: 104 }), true);
  const first = ops.find((entry) => entry[0] === "drawImage");
  assert.equal(first[1].kind, "fake-image");
  assert.deepEqual(first.slice(2, 10), [218, 180, 750, 104, 0, 10, 750, 104]);

  ops.length = 0;
  const rect = { x: 10, y: 20, width: 300, height: 88 };
  assert.equal(drawUiNineSlice(context, "button_primary_9slice", "normal", rect), true);
  const sliceOps = ops.filter((entry) => entry[0] === "drawImage");
  assert.equal(sliceOps.length, 9);
  assert.deepEqual(sliceOps[0].slice(2, 10), [486, 2, 26, 26, 10, 20, 26, 26]);
  assert.deepEqual(sliceOps[8].slice(6, 10), [284, 82, 26, 26]);
});

test("ui-v13 icons, glyph mapping, progress clipping and fallback keep behavior explicit", async () => {
  const { art } = createArt();
  await art.preload();
  const { context, ops } = createRecordingContext();
  bindUiArtContext(context, art);
  assert.equal(techIconKeyFor("tech_m5_t2"), "tech_pocheng");
  assert.equal(techIconKeyFor("tech_a1_t1"), "tech_jinggeng");
  assert.equal(equipmentIconKeyFor("eq_baguapao"), "eq_baguapao");
  assert.equal(equipmentIconKeyFor("eq_unknown"), null);

  assert.equal(drawUiIcon(context, "ico_action_family", "ico_action_settings", 100, 100, 48), true);
  assert.equal(ops.filter((entry) => entry[0] === "drawImage").length, 1);
  ops.length = 0;
  assert.equal(drawUiBusinessGlyph(context, "关羽", 120, 80, 32), true);
  assert.equal(drawUiBusinessGlyph(context, "粮", 120, 80, 32), false);

  ops.length = 0;
  assert.equal(
    drawUiProgress(
      context,
      "bar_progress_fragment_farm",
      "bar_progress_fragment_8_0",
      "bar_progress_fragment_8_100",
      { x: 10, y: 10, width: 300, height: 8 },
      0.5,
      8,
      4,
    ),
    true,
  );
  const progressOps = ops.filter((entry) => entry[0] === "drawImage");
  assert.equal(progressOps.length, 2);
  assert.equal(progressOps[1][4] < progressOps[0][4], true);

  const fallback = createRecordingContext();
  assert.equal(drawUiSprite(fallback.context, "title_home_brand", "main", { x: 0, y: 0, width: 10, height: 10 }), false);
  bindUiArtContext(context, null);
  assert.equal(drawUiSprite(context, "title_home_brand", "main", { x: 0, y: 0, width: 10, height: 10 }), false);
});
test("ui-v13 framed component art preserves the host content surface", async () => {
  const { art } = createArt();
  await art.preload();
  const { context, ops } = createRecordingContext();
  bindUiArtContext(context, art);
  const rect = { x: 10, y: 20, width: 360, height: 180 };
  assert.equal(
    drawUiFramedPanel(context, "comp_result_reward_card", "win", rect, {
      inset: 18,
      background: "#2e2b52",
      gradient: [
        { at: 0, color: "#3b3963" },
        { at: 0.25, color: "#2e2b52" },
        { at: 1, color: "#221f44" },
      ],
    }),
    true,
  );
  const draw = ops.find((entry) => entry[0] === "drawImage");
  assert.deepEqual(draw?.slice(2, 10), [2, 564, 654, 420, 10, 20, 360, 180]);
  const fills = ops.filter((entry) => entry[0] === "fillRect");
  assert.equal(fills.length, 24);
  assert.equal(fills[0][1], 28);
  assert.equal(fills[0][2], 38);
  assert.equal(fills[0][3], 324);
  assert.equal(fills.at(-1)[2] + fills.at(-1)[4], 182);
  assert.equal(ops.at(-1)?.[0], "restore");
  assert.equal(
    drawUiFramedPanel(context, "comp_result_reward_card", "win", {
      x: 0,
      y: 0,
      width: 30,
      height: 30,
    }),
    false,
  );
});
