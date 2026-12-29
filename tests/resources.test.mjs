import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

import {
  createAudioService,
  createDouyinResourceHost,
  createLocalResourceHost,
  createResourceCatalog,
  createResourceLoader,
  createVibrationService,
  RUNTIME_RESOURCE_MANIFEST,
  validateResourceManifest,
} from "../src/assets/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const DESIGN_DIR =
  process.env.ZZDJS_DESIGN_DIR ?? path.resolve(ROOT, "..", "zzdjs_design");

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function pngHeader(bytes) {
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24],
    colorType: bytes[25],
  };
}

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(ROOT, relativePath), "utf8"));
}

function createManualAudioPlatform(options = {}) {
  const fake = createLocalPlatform();
  return fake;
}

test("A-02 resources manifest matches synced assets and generated runtime manifest", async () => {
  const manifest = await readJson("config/resources.json");
  assert.equal(manifest.schemaVersion, 2);
  assert.equal(manifest.resources.length, 75);
  assert.equal(manifest.files.length, manifest.resources.length);
  assert.deepEqual(validateResourceManifest(RUNTIME_RESOURCE_MANIFEST), { ok: true });
  assert.equal(
    RUNTIME_RESOURCE_MANIFEST.entries.length,
    manifest.resources.length,
  );

  const byId = new Map(manifest.resources.map((entry) => [entry.id, entry]));
  for (const entry of manifest.resources) {
    assert.ok(entry.path.startsWith("assets/"), entry.path);
    const bytes = await readFile(path.join(ROOT, entry.path));
    assert.equal(bytes.byteLength, entry.bytes, entry.path);
    assert.equal(sha256(bytes), entry.sha256, entry.path);
  }
  for (const entry of RUNTIME_RESOURCE_MANIFEST.entries) {
    const declared = byId.get(entry.id);
    assert.ok(declared, entry.id);
    assert.equal(declared.path, entry.path);
    assert.equal(declared.bytes, entry.bytes);
    assert.equal(declared.sha256, entry.sha256);
  }
  assert.deepEqual(
    manifest.files.slice().sort(),
    manifest.resources.map((entry) => entry.path).sort(),
  );

  const totals = { image: 0, audio: 0, config: 0 };
  for (const entry of manifest.resources) {
    const category = entry.path.endsWith(".m4a")
      ? "audio"
      : entry.path.endsWith(".png")
        ? "image"
        : "config";
    totals[category] += entry.bytes;
  }
  assert.equal(totals.audio, 975348);
  assert.equal(totals.image, 866657);
  assert.ok(totals.audio <= manifest.budgets.audioBytes);
  assert.ok(totals.image <= manifest.budgets.imageBytes);
  assert.ok(totals.config <= manifest.budgets.configBytes);
});

test("A-02 assets:check verifies repository assets against design baseline", async (t) => {
  try {
    await stat(DESIGN_DIR);
  } catch {
    t.diagnostic(`设计目录不存在，跳过 assets:check: ${DESIGN_DIR}`);
    return;
  }
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, "scripts", "sync-assets.mjs"), "--check"],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /assets:check PASS \(75 resources/);
});

test("A-02 resource catalog exposes atlases, sprites, map data and audio metadata", async () => {
  const catalog = createResourceCatalog();
  const map = catalog.getMap();
  assert.deepEqual(map.viewportPx, [720, 960]);
  assert.deepEqual(map.hexAlignment.cell00CenterPx, [56.0251, 88.5]);
  assert.equal(map.hexAlignment.columns, 20);
  assert.equal(map.hexAlignment.rows, 30);
  assert.deepEqual(
    map.layersBackToFront.map((layer) => layer.file),
    [
      "zhexia_board.png",
      "zhexia_terrain.png",
      "zhexia_fortifications.png",
    ],
  );
  const mapData = map.data;
  assert.equal(mapData.map.cols, 20);
  assert.equal(mapData.map.rows, 30);
  assert.equal(mapData.cells.length, 160);
  assert.deepEqual(mapData.walls.ally.entries, [
    [9, 28],
    [8, 28],
    [10, 28],
    [7, 28],
  ]);
  assert.deepEqual(mapData.walls.enemy.entries, [
    [10, 1],
    [11, 1],
    [9, 1],
    [12, 1],
  ]);

  const battle = catalog.getAtlas("battle");
  assert.equal(battle.id, "art:atlas:battle");
  assert.deepEqual(battle.size, [1024, 512]);
  assert.equal(catalog.getAtlas("ui").id, "art:atlas:ui");
  assert.equal(catalog.getSprites().length, 49);

  const frame = catalog.getSprite("unit_daodun_ally_24");
  assert.equal(frame.atlas, "battle");
  assert.equal(frame.atlasResourceId, "art:atlas:battle");
  assert.deepEqual(frame.rect, [700, 172, 48, 48]);
  assert.deepEqual(frame.logical, [24, 24]);
  assert.deepEqual(frame.anchor, [0.5, 0.5]);
  for (const sprite of catalog.getSprites()) {
    const atlas = catalog.getAtlas(sprite.atlas);
    const [sx, sy, sw, sh] = sprite.rect;
    assert.ok(sx >= 0 && sy >= 0, sprite.id);
    assert.ok(sx + sw <= atlas.size[0], sprite.id);
    assert.ok(sy + sh <= atlas.size[1], sprite.id);
    assert.ok(sprite.logical.length === 2 && sprite.logical[0] > 0, sprite.id);
  }

  const audioEvents = catalog.getAudioEvents();
  assert.equal(audioEvents.length, 41);
  assert.equal(catalog.getAudioEvent("bgm_lobby").bus, "music");
  assert.equal(catalog.getAudioEvent("bgm_lobby").loop, true);
  assert.equal(catalog.getAudioEvent("bgm_lobby").priority, 30);
  assert.equal(catalog.getAudioEvent("ui_tap").bus, "sfx");
  assert.equal(catalog.getAudioEvent("ui_tap").dedupeMs, 30);
  assert.equal(catalog.getAudioEvent("melee_hit").maxInstances, 3);
  assert.equal(catalog.getAudioEvent("formation_qinglong").preempt, true);
  assert.equal(catalog.getAudioEvent("result_stinger").bus, "sfx");
});

test("F-24 UI v1.3 assets expose 46 checklist rows, 25 atlases, slices, anchors, logical sizes and U2 frames", () => {
  const catalog = createResourceCatalog();
  const ui = catalog.manifest.art.ui;
  assert.ok(ui);
  assert.equal(ui.version, "1.3");
  assert.equal(ui.assets.length, 46);
  assert.equal(ui.supplements.length, 1);
  assert.equal(ui.atlasNames.length, 25);
  assert.equal(ui.atlasSizes.length, 25);
  assert.equal(new Set(ui.assets.map((asset) => asset[0])).size, 46);
  assert.equal(catalog.getUiSprites().length, 352);

  const expectedIds = [
    "glyph_business_12",
    "button_primary_9slice",
    "focus_selection_states",
    "form_diagram_3",
    "empty_state_icons",
    "decor_cloud_fret",
    "ico_action_family",
    "ico_tech",
    "comp_modal_confirm",
    "comp_loading_indicator",
  ];
  for (const id of expectedIds) {
    assert.ok(catalog.getUiAsset(id), id);
  }

  const primary = catalog.getUiSprite("button_primary_9slice:normal");
  assert.ok(primary);
  assert.deepEqual(primary.slice, [26, 26, 26, 26]);
  assert.deepEqual(primary.anchor, [0, 0]);
  assert.deepEqual(primary.logical, [240, 96]);
  assert.deepEqual(primary.size, [240, 96]);
  assert.equal(primary.scale, 1);
  const primaryAtlas = catalog.getAtlas(primary.atlas);
  assert.ok(primaryAtlas);
  assert.equal(primary.atlasResourceId, primaryAtlas.id);
  assert.equal(catalog.getEntry(primary.atlasResourceId).preload, false);

  const detail = catalog.getUiSprite("panel_dialog:detail_sheet_9slice");
  assert.ok(detail);
  assert.deepEqual(detail.slice, [34, 34, 34, 26]);
  assert.deepEqual(catalog.getUiSprite("panel_dialog:dialog_9slice").slice, [26, 26, 26, 26]);
  assert.deepEqual(catalog.getUiSprite("decor_cloud_fret:l2_9slice").slice, [36, 36, 36, 36]);
  assert.equal(catalog.getUiSprite("decor_cloud_fret:l2_corner").slice, null);

  const dexCell = catalog.getUiSprite("comp_dex_cell:locked");
  assert.deepEqual(dexCell.size, [232, 309]);
  assert.deepEqual(dexCell.logical, [231.33, 308.44]);

  assert.deepEqual(catalog.getUiSprite("ico_action_family:ico_action_back@1x").logical, [48, 48]);
  const action2x = catalog.getUiSprite("ico_action_family:ico_action_back@2x");
  assert.equal(action2x.scale, 2);
  assert.deepEqual(action2x.logical, [48, 48]);
  assert.deepEqual(catalog.getUiSprite("ico_tech:tech_tier_badges@144x48").logical, [48, 16]);
  assert.equal(catalog.getUiSprite("ico_tech:tech_tier_badges@144x48").scale, 3);

  assert.ok(catalog.getUiSprite("glyph_business_12:g01_dao@1x"));
  assert.ok(catalog.getUiSprite("glyph_business_12:g01_dao_ink@2x"));
  assert.deepEqual(catalog.getUiSprite("form_diagram_3:qinglong@2x").logical, [144, 88]);
  assert.equal(catalog.getUiSprite("form_diagram_3:qinglong@2x").scale, 2);
  assert.equal(catalog.getUiSprite("title_home_brand:main").logical[0], 750);

  const focus = catalog.getUiAsset("focus_selection_states");
  assert.ok(focus);
  assert.equal(focus.resourceId, "art:ui:tokens:focus_selection_states");
  assert.equal(focus.sprites.length, 0);
  assert.equal(catalog.getEntry(focus.resourceId).kind, "json");
  assert.equal(catalog.getEntry(focus.resourceId).preload, false);

  const cardFrames = catalog.getUiAsset("glyph_card_frames_v1");
  assert.ok(cardFrames);
  assert.deepEqual(cardFrames.slice, [20, 20, 20, 30]);
  assert.deepEqual(cardFrames.presets, [
    [106, 106, 20, 20, 20, 30],
    [128, 144, 20, 20, 20, 30],
    [84, 106, 16, 16, 20, 26],
  ]);
  assert.equal(cardFrames.sprites.length, 3);

  for (const sprite of catalog.getUiSprites()) {
    const atlas = catalog.getAtlas(sprite.atlas);
    assert.ok(atlas, sprite.id);
    assert.deepEqual(atlas.size, ui.atlasSizes[ui.atlasNames.indexOf(sprite.atlas)]);
    const [x, y, width, height] = sprite.rect;
    assert.ok(x >= 0 && y >= 0 && width > 0 && height > 0, sprite.id);
    assert.ok(x + width <= atlas.size[0] && y + height <= atlas.size[1], sprite.id);
    assert.ok(sprite.logical[0] > 0 && sprite.logical[1] > 0, sprite.id);
    assert.equal(sprite.anchor.length, 2, sprite.id);
    assert.equal(catalog.getEntry(sprite.atlasResourceId).preload, false, sprite.id);
  }
});

test("F-24 UI v1.3 atlases are indexed PNGs and conversion evidence covers all 46 rows", async () => {
  const catalog = createResourceCatalog();
  const conversion = await readJson("evidence/jykj176/ui-v13-conversion-manifest.json");
  const assetMap = await readJson("evidence/jykj176/ui-v13-asset-map.json");
  const checklistCsv = await readFile(
    path.join(ROOT, "evidence/jykj176/ui-v13-asset-map.csv"),
    "utf8",
  );

  assert.equal(conversion.issue, "JYKJ-176");
  assert.equal(conversion.summary.checklistRows, 46);
  assert.equal(conversion.summary.mappedFiles, 419);
  assert.equal(conversion.summary.mappedBytes, 976772);
  assert.equal(conversion.summary.runtimeImageSources, 337);
  assert.equal(conversion.summary.runtimeImages, 349);
  assert.equal(conversion.summary.tokenAssets, 1);
  assert.equal(conversion.summary.sourceOnlyFiles, 81);
  assert.equal(conversion.summary.supplementImages, 3);
  assert.equal(conversion.summary.atlasSprites, 352);
  assert.equal(conversion.summary.atlasCount, 25);
  assert.equal(conversion.summary.legacyIconFilesExcluded, 21);
  assert.equal(conversion.sourceFiles.length, 422);
  assert.equal(new Set(conversion.sourceFiles.map((file) => file.path)).size, 422);
  for (const file of conversion.sourceFiles) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/, file.path);
    assert.ok(file.bytes > 0, file.path);
  }

  assert.equal(assetMap.assets.length, 46);
  assert.equal(assetMap.supplements.length, 1);
  assert.equal(assetMap.atlases.length, 25);
  assert.equal(assetMap.atlases.reduce((total, atlas) => total + atlas.spriteCount, 0), 352);
  const mappedSpriteIds = assetMap.assets
    .flatMap((asset) => asset.variants.map((variant) => variant.id))
    .concat(assetMap.supplements.flatMap((asset) => asset.variants.map((variant) => variant.id)));
  assert.equal(mappedSpriteIds.length, 352);
  assert.equal(new Set(mappedSpriteIds).size, 352);
  for (const spriteId of mappedSpriteIds) {
    assert.ok(catalog.getUiSprite(spriteId), spriteId);
  }
  const csvLines = checklistCsv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  assert.equal(csvLines.length, 48); // header + 46 assets + U2 appendix

  for (const atlas of assetMap.atlases) {
    const bytes = await readFile(path.join(ROOT, atlas.file));
    const header = pngHeader(bytes);
    assert.deepEqual([header.width, header.height], atlas.size, atlas.name);
    assert.equal(header.bitDepth, 8, atlas.name);
    assert.equal(header.colorType, 3, atlas.name);
    assert.equal(bytes.byteLength, atlas.bytes, atlas.name);
    assert.equal(sha256(bytes), atlas.sha256, atlas.name);
  }
  assert.equal(
    assetMap.atlases.reduce((total, atlas) => total + atlas.bytes, 0),
    conversion.summary.atlasBytes,
  );
  assert.ok(conversion.summary.atlasBytes <= 700000);
});

test("F-24 validateResourceManifest rejects malformed UI atlas, anchor, logical and slice metadata", () => {
  const cloned = () => structuredClone(RUNTIME_RESOURCE_MANIFEST);
  const assetIndex = (manifest, id) =>
    manifest.art.ui.assets.findIndex((asset) => asset[0] === id);

  const badAtlas = cloned();
  badAtlas.art.ui.assets[assetIndex(badAtlas, "button_primary_9slice")][4][0][1] = 999;
  assert.equal(validateResourceManifest(badAtlas).ok, false);

  const badRect = cloned();
  badRect.art.ui.assets[assetIndex(badRect, "button_primary_9slice")][4][0][2] = 1000;
  assert.equal(validateResourceManifest(badRect).ok, false);

  const badAnchor = cloned();
  badAnchor.art.ui.assets[assetIndex(badAnchor, "title_home_brand")][2] = [0.5];
  assert.equal(validateResourceManifest(badAnchor).ok, false);

  const badLogical = cloned();
  const dex = badLogical.art.ui.assets[assetIndex(badLogical, "comp_dex_cell")];
  dex[4][0][7] = [0, 0];
  assert.equal(validateResourceManifest(badLogical).ok, false);

  const badSlice = cloned();
  const primary = badSlice.art.ui.assets[assetIndex(badSlice, "button_primary_9slice")];
  primary[4][0][8] = [130, 60, 130, 60];
  assert.equal(validateResourceManifest(badSlice).ok, false);

  const badToken = cloned();
  const focus = badToken.art.ui.assets[assetIndex(badToken, "focus_selection_states")];
  focus[5] = "art:ui:tokens:missing";
  assert.equal(validateResourceManifest(badToken).ok, false);

  const badAtlasSize = cloned();
  badAtlasSize.art.ui.atlasSizes[0] = [0, 0];
  assert.equal(validateResourceManifest(badAtlasSize).ok, false);
});

test("A-02 resource loader loads every asset and reports missing/checksum/decode failures", async () => {
  const catalog = createResourceCatalog();
  const host = createLocalResourceHost();
  for (const entry of catalog.manifest.entries) {
    const bytes = await readFile(path.join(ROOT, entry.path));
    host.registerFile(entry.path, new Uint8Array(bytes));
    if (entry.kind === "image") {
      host.registerImage(entry.path, { width: 1024, height: 512 });
    }
  }
  const loader = createResourceLoader({ catalog, host });
  const deferredEntries = catalog.manifest.entries.filter((entry) => entry.preload === false);
  assert.equal(deferredEntries.length, 26);
  const summary = await loader.loadAll();
  assert.equal(summary.total, 49);
  assert.equal(summary.loaded.length, 49);
  assert.equal(summary.total + deferredEntries.length, catalog.manifest.entries.length);
  assert.deepEqual(summary.failed, []);
  assert.deepEqual(loader.getFailures(), []);

  const image = await loader.load("art:atlas:battle");
  assert.equal(image.ok, true);
  assert.equal(image.value.path, "assets/art/atlas/battle_v01.png");
  const map = await loader.load("map:zhexia");
  assert.equal(map.ok, true);
  assert.equal(map.value.viewportPx[0], 720);
  const audio = await loader.load("audio:bgm_lobby");
  assert.equal(audio.ok, true);
  assert.equal(audio.value.event, "bgm_lobby");

  const missing = await loader.load("art:atlas:does-not-exist");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "missing_resource");
  assert.equal(missing.id, "art:atlas:does-not-exist");
  assert.equal(loader.getFailure("art:atlas:does-not-exist").code, "missing_resource");

  const corruptHost = createLocalResourceHost();
  const wrongDigest = new Uint8Array(110428);
  corruptHost.registerFile("assets/art/atlas/battle_v01.png", wrongDigest);
  corruptHost.registerImage("assets/art/atlas/battle_v01.png");
  const corruptLoader = createResourceLoader({ catalog, host: corruptHost });
  const corrupt = await corruptLoader.load("art:atlas:battle");
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.code, "checksum_mismatch");

  const shortHost = createLocalResourceHost();
  shortHost.registerFile("assets/art/atlas/battle_v01.png", new Uint8Array(10));
  shortHost.registerImage("assets/art/atlas/battle_v01.png");
  const shortLoader = createResourceLoader({ catalog, host: shortHost });
  const short = await shortLoader.load("art:atlas:battle");
  assert.equal(short.ok, false);
  assert.equal(short.code, "size_mismatch");

  const failingHost = createLocalResourceHost();
  const uiBytes = await readFile(
    path.join(ROOT, "assets/art/atlas/ui_v01.png"),
  );
  failingHost.registerFile("assets/art/atlas/ui_v01.png", new Uint8Array(uiBytes));
  failingHost.failNextLoadImage("unavailable");
  const failingLoader = createResourceLoader({ catalog, host: failingHost });
  const failedImage = await failingLoader.load("art:atlas:ui");
  assert.equal(failedImage.ok, false);
  assert.equal(failedImage.code, "load_failed");
  assert.match(failedImage.message, /unavailable/);
});

test("F-24 local and Douyin hosts load UI v1.3 atlas lazily and failures stay isolated from legacy assets", async () => {
  const catalog = createResourceCatalog();
  const atlasId = "art:atlas:ui_v13_icons_action_0";
  const atlasEntry = catalog.getEntry(atlasId);

  const localHost = createLocalResourceHost();
  for (const entry of catalog.manifest.entries) {
    localHost.registerFile(entry.path, new Uint8Array(await readFile(path.join(ROOT, entry.path))));
    if (entry.kind === "image") {
      localHost.registerImage(entry.path, { width: 1024, height: 512 });
    }
  }
  const localLoader = createResourceLoader({ catalog, host: localHost });
  const localUi = await localLoader.load(atlasId);
  assert.equal(localUi.ok, true);
  assert.equal(localUi.value.path, atlasEntry.path);
  const token = await localLoader.load("art:ui:tokens:focus_selection_states");
  assert.equal(token.ok, true);
  assert.equal(token.value.kind, "json");

  const failingUiHost = createLocalResourceHost();
  for (const entry of catalog.manifest.entries) {
    if (entry.kind === "image") {
      failingUiHost.registerFile(
        entry.path,
        new Uint8Array(await readFile(path.join(ROOT, entry.path))),
      );
      failingUiHost.registerImage(entry.path, { width: 1024, height: 512 });
    } else {
      failingUiHost.registerFile(entry.path, new Uint8Array(await readFile(path.join(ROOT, entry.path))));
    }
  }
  failingUiHost.failNextLoadImage("unavailable");
  const failingLoader = createResourceLoader({ catalog, host: failingUiHost });
  const uiFailure = await failingLoader.load(atlasId);
  assert.equal(uiFailure.ok, false);
  assert.equal(uiFailure.code, "load_failed");
  const legacyStillLoads = await failingLoader.load("art:atlas:battle");
  assert.equal(legacyStillLoads.ok, true);

  let assignedSrc = "";
  let loadListener = null;
  const fakeImage = {
    width: 1024,
    height: 248,
    onload(listener) {
      loadListener = listener;
    },
    onerror() {},
    set src(value) {
      assignedSrc = value;
    },
    get src() {
      return assignedSrc;
    },
  };
  const douyinHost = createDouyinResourceHost({
    createImage() {
      return fakeImage;
    },
  });
  const douyinLoader = createResourceLoader({ catalog, host: douyinHost });
  const douyinPending = douyinLoader.load(atlasId);
  assert.equal(assignedSrc, atlasEntry.path);
  loadListener();
  const douyinLoaded = await douyinPending;
  assert.equal(douyinLoaded.ok, true);
  assert.equal(douyinLoaded.value.path, atlasEntry.path);
  assert.equal(douyinLoaded.value.width, 1024);
  assert.equal(douyinLoaded.value.height, 248);

  let errorListener = null;
  const failingDouyinHost = createDouyinResourceHost({
    createImage() {
      return {
        src: "",
        onload() {},
        onerror(listener) {
          errorListener = listener;
        },
      };
    },
  });
  const failingDouyinLoader = createResourceLoader({ catalog, host: failingDouyinHost });
  const rejectedPending = failingDouyinLoader.load(atlasId);
  assert.ok(errorListener);
  errorListener({ errCode: 1001, errMsg: "decode failed" });
  const rejected = await rejectedPending;
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, "load_failed");
  assert.match(rejected.message, /decode failed/);
  assert.equal(failingDouyinLoader.getFailure(atlasId).code, "load_failed");
});

test("A-02 Douyin resource host maps success, onerror, missing API and invalid state", async () => {
  const missingHost = createDouyinResourceHost({});
  const missing = await missingHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "unavailable");

  const throwingHost = createDouyinResourceHost({
    createImage() {
      throw new Error("permission denied");
    },
  });
  const thrown = await throwingHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "no_permission");

  const badValueHost = createDouyinResourceHost({
    createImage() {
      return null;
    },
  });
  const badValue = await badValueHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.equal(badValue.ok, false);
  assert.equal(badValue.code, "failed");

  let errorListener = null;
  let loadListener = null;
  let assignedSrc = null;
  const image = {
    width: 1024,
    height: 512,
    onload(listener) {
      loadListener = listener;
    },
    onerror(listener) {
      errorListener = listener;
    },
    set src(value) {
      assignedSrc = value;
    },
    get src() {
      return assignedSrc;
    },
  };
  const okHost = createDouyinResourceHost({
    createImage() {
      return image;
    },
  });
  const pending = okHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.equal(assignedSrc, "assets/art/atlas/battle_v01.png");
  loadListener();
  const loaded = await pending;
  assert.equal(loaded.ok, true);
  assert.equal(loaded.value.path, "assets/art/atlas/battle_v01.png");
  assert.equal(loaded.value.width, 1024);
  assert.equal(loaded.value.height, 512);

  const errorHost = createDouyinResourceHost({
    createImage() {
      return {
        src: "",
        onload() {},
        onerror(listener) {
          errorListener = listener;
        },
      };
    },
  });
  const rejected = errorHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.ok(errorListener);
  errorListener({ errCode: 1001, errMsg: "decode failed" });
  const failed = await rejected;
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "failed");
  assert.match(failed.message, /decode failed/);
});

test("A-02 audio service gates BGM on first gesture, isolates buses, dedupes and enforces concurrency", () => {
  let now = 1000;
  const fake = createLocalPlatform();
  const notices = [];
  const audio = createAudioService({
    platform: fake,
    now: () => now,
    onNotice: (notice) => notices.push(notice),
  });

  const locked = audio.playMusic("bgm_lobby");
  assert.deepEqual(locked, {
    ok: true,
    played: false,
    event: "bgm_lobby",
    reason: "locked",
  });
  assert.equal(audio.getState().desiredBgm, "bgm_lobby");
  assert.equal(
    fake.calls.filter((call) => call.method === "audio.play").length,
    0,
  );

  audio.unlock();
  assert.equal(audio.getState().unlocked, true);
  const audioCalls = fake.calls.filter(
    (call) => call.method === "audio.createAudio",
  );
  assert.equal(audioCalls.length, 1);
  assert.equal(audioCalls[0].args[0].src, "assets/audio/bgm_lobby.m4a");
  assert.equal(audioCalls[0].args[0].loop, true);
  assert.equal(audioCalls[0].args[0].volume, 0.8);
  assert.equal(
    fake.calls.filter((call) => call.method === "audio.play").length,
    1,
  );

  const again = audio.playMusic("bgm_lobby");
  assert.equal(again.played, false);
  assert.equal(again.reason, "already_playing");
  assert.equal(
    audio.playMusic("ui_tap").code,
    "invalid_bus",
  );

  const firstSfx = audio.playSfx("ui_tap");
  assert.equal(firstSfx.ok, true);
  assert.equal(firstSfx.played, true);
  const deduped = audio.playSfx("ui_tap");
  assert.equal(deduped.played, false);
  assert.equal(deduped.reason, "deduped");
  now += 31;
  assert.equal(audio.playSfx("ui_tap").played, true);
  assert.equal(audio.playSfx("bgm_lobby").code, "invalid_bus");

  now += 1000;
  for (let index = 0; index < 3; index += 1) {
    assert.equal(audio.playSfx("unit_death").played, true);
    now += 60;
  }
  const limited = audio.playSfx("unit_death");
  assert.equal(limited.played, false);
  assert.equal(limited.reason, "max_instances");

  now += 200;
  assert.equal(audio.playSfx("formation_qinglong").played, true);

  const bgmCreatesBefore = fake.calls.filter(
    (call) =>
      call.method === "audio.createAudio" &&
      call.args[0]?.src === "assets/audio/bgm_lobby.m4a",
  ).length;
  audio.setSettings({ music: false });
  const musicOffCalls = fake.calls.filter(
    (call) => call.method === "audio.stop",
  );
  assert.ok(musicOffCalls.length >= 1);
  assert.equal(audio.playMusic("bgm_lobby").reason, "disabled");
  audio.setSettings({ music: true });
  assert.equal(
    fake.calls.filter(
      (call) =>
        call.method === "audio.createAudio" &&
        call.args[0]?.src === "assets/audio/bgm_lobby.m4a",
    ).length,
    bgmCreatesBefore + 1,
  );

  audio.setSettings({ sfx: false });
  assert.equal(audio.playSfx("ui_tap").reason, "disabled");
  audio.setSettings({ sfx: true });
  assert.equal(audio.getSettings().musicVolume, 100);
  assert.equal(audio.getSettings().sfxVolume, 100);
  assert.equal(notices.length, 0);

  audio.dispose();
});

test("A-02 audio service lifecycle pauses/resumes BGM without replaying SFX and degrades once", () => {
  let now = 0;
  const fake = createLocalPlatform();
  const notices = [];
  const audio = createAudioService({
    platform: fake,
    now: () => now,
    onNotice: (notice) => notices.push(notice),
  });
  audio.unlock();
  audio.playMusic("bgm_lobby");
  let playCount = fake.calls.filter((call) => call.method === "audio.play").length;
  audio.playSfx("ui_tap");
  playCount = fake.calls.filter((call) => call.method === "audio.play").length;
  const pauseBefore = fake.calls.filter((call) => call.method === "audio.pause").length;

  fake.emitHide();
  assert.equal(audio.getState().hidden, true);
  assert.ok(
    fake.calls.filter((call) => call.method === "audio.pause").length >
      pauseBefore,
  );
  assert.equal(audio.playSfx("ui_tap").reason, "hidden");
  assert.equal(audio.playMusic("bgm_battle").reason, "hidden");

  fake.emitShow();
  assert.equal(audio.getState().hidden, false);
  assert.equal(
    fake.calls.filter((call) => call.method === "audio.play").length,
    playCount + 1,
    "onShow resumes BGM only, not SFX",
  );
  assert.equal(audio.getState().desiredBgm, "bgm_battle");
  assert.equal(audio.getState().activeSfx.length, 0);

  const failing = createLocalPlatform();
  const failureNotices = [];
  const failingAudio = createAudioService({
    platform: failing,
    now: () => now,
    onNotice: (notice) => failureNotices.push(notice),
  });
  failing.failNext("audio.createAudio", "unavailable", "tt.createInnerAudioContext unavailable");
  const failed = failingAudio.playSfx("ui_tap");
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "platform_failure");
  assert.equal(failingAudio.getState().muted, true);
  assert.equal(failingAudio.getState().noticeCount, 1);
  assert.deepEqual(failureNotices, [
    { code: "audio_muted", message: "音频加载失败，已静音" },
  ]);
  const muted = failingAudio.playSfx("ui_tap");
  assert.equal(muted.ok, true);
  assert.equal(muted.played, false);
  assert.equal(muted.reason, "muted");
  failingAudio.playMusic("bgm_lobby");
  assert.equal(failureNotices.length, 1, "muted notice is emitted once");

  const errorFake = createLocalPlatform();
  const errorNotices = [];
  const errorAudio = createAudioService({
    platform: errorFake,
    now: () => now,
    onNotice: (notice) => errorNotices.push(notice),
  });
  errorAudio.unlock();
  errorAudio.playMusic("bgm_lobby");
  errorFake.emitAudioError({ code: 1001, message: "decode failed" });
  assert.equal(errorAudio.getState().muted, true);
  assert.equal(errorNotices.length, 1);
  assert.equal(errorNotices[0].message, "音频加载失败，已静音");
  assert.equal(errorAudio.getState().desiredBgm, "bgm_lobby");

  audio.dispose();
  failingAudio.dispose();
  errorAudio.dispose();
});

test("A-02 vibration service maps cues, respects settings and degrades silently", () => {
  const fake = createLocalPlatform();
  const vibration = createVibrationService({ platform: fake });
  const result = vibration.vibrateCue("lock");
  assert.equal(result.ok, true);
  assert.deepEqual(fake.calls.at(-1), {
    method: "vibration.vibrateShort",
    args: ["medium"],
  });
  assert.equal(vibration.vibrateCue("formation").ok, true);
  assert.deepEqual(fake.calls.at(-1).args, ["heavy"]);
  assert.equal(vibration.vibrateCue("hit").ok, true);
  assert.deepEqual(fake.calls.at(-1).args, ["light"]);
  assert.equal(vibration.getState().succeeded, 3);

  vibration.setEnabled(false);
  const callsBefore = fake.calls.length;
  assert.equal(vibration.vibrateCue("lock").ok, true);
  assert.equal(fake.calls.length, callsBefore);
  assert.equal(vibration.getState().succeeded, 3);

  const failingFake = createLocalPlatform();
  const failing = createVibrationService({ platform: failingFake });
  failingFake.failNext("vibration.vibrateShort", "unavailable");
  const failed = failing.vibrateCue("lock");
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "unavailable");
  assert.equal(failing.getState().degraded, true);
  assert.equal(failing.getState().lastFailureCode, "unavailable");
  const callsAfterFailure = failingFake.calls.length;
  assert.equal(failing.vibrateCue("lock").ok, false);
  assert.equal(failingFake.calls.length, callsAfterFailure);
  assert.equal(failing.vibrateLong().ok, false);
});

test("A-02 build and package check include resources within category and total budgets", async () => {
  const build = spawnSync(
    process.execPath,
    [path.join(ROOT, "esbuild.config.mjs")],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const check = spawnSync(
    process.execPath,
    [path.join(ROOT, "scripts", "check-package.mjs")],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(check.status, 0, check.stderr || check.stdout);
  assert.match(check.stdout, /package:check PASS/);

  const report = await readJson("dist/meta/package-report.json");
  assert.equal(report.status, "pass");
  assert.deepEqual(report.violations, []);
  assert.equal(report.categories.audio.bytes, 975348);
  assert.equal(report.categories.image.bytes, 866657);
  assert.ok(report.categoryBudgets.audio.withinBudget);
  assert.ok(report.categoryBudgets.image.withinBudget);
  assert.ok(report.categoryBudgets.config.withinBudget);
  assert.ok(report.categoryBudgets.code.withinBudget);
  assert.ok(report.totals.bytes <= report.budgets.firstPackageBytes);
  for (const resource of report.resources) {
    assert.ok(resource.sha256.length === 64, resource.id);
    assert.ok(report.declaredResources.includes(resource.path), resource.id);
  }
});

test("A-02 audio preload reuses a single battle_start handle and releases it on every exit", () => {
  let now = 1000;
  const fake = createLocalPlatform();
  const audio = createAudioService({ platform: fake, now: () => now });
  audio.unlock();
  const creates = () => fake.calls.filter((call) => call.method === "audio.createAudio");
  const plays = () => fake.calls.filter((call) => call.method === "audio.play");
  assert.equal(creates().length, 0);

  audio.preloadSfx("battle_start");
  audio.preloadSfx("battle_start");
  assert.equal(creates().length, 1, "one preloaded instance per event");
  assert.equal(creates()[0].args[0].src, "assets/audio/battle_start.m4a");
  assert.equal(plays().length, 0, "preload never starts playback");
  assert.deepEqual(audio.getState().preloadedSfx, ["battle_start"]);

  now = 1420;
  const played = audio.playSfx("battle_start");
  assert.equal(played.played, true);
  assert.equal(plays().length, 1);
  assert.equal(creates().length, 1, "play consumes the preloaded handle without creating a new one");
  assert.deepEqual(audio.getState().preloadedSfx, []);
  assert.deepEqual(audio.getState().activeSfx, ["battle_start"]);

  audio.releaseSfx("battle_start");
  assert.deepEqual(audio.getState().activeSfx, []);
  assert.deepEqual(audio.getState().preloadedSfx, []);

  audio.preloadSfx("battle_start");
  assert.equal(creates().length, 2);
  fake.emitHide();
  assert.equal(audio.getState().hidden, true);
  assert.deepEqual(audio.getState().preloadedSfx, [], "hide destroys preloaded handles");
  fake.emitShow();
  assert.deepEqual(audio.getState().preloadedSfx, []);
  assert.equal(plays().length, 1, "onShow does not replay preloaded SFX");

  audio.preloadSfx("battle_start");
  assert.equal(creates().length, 3);
  audio.setSettings({ sfx: false });
  assert.deepEqual(audio.getState().preloadedSfx, [], "disabling SFX clears preload cache");
  audio.preloadSfx("battle_start");
  assert.equal(creates().length, 3, "no preload while SFX is disabled");
  audio.setSettings({ sfx: true });
  audio.preloadSfx("battle_start");
  assert.equal(creates().length, 4);
  audio.dispose();
  assert.deepEqual(audio.getState().preloadedSfx, []);

  // Active preloaded SFX expires via the existing prune path.
  const pruneFake = createLocalPlatform();
  let pruneNow = 0;
  const pruneAudio = createAudioService({ platform: pruneFake, now: () => pruneNow });
  pruneAudio.unlock();
  pruneAudio.preloadSfx("battle_start");
  pruneAudio.playSfx("battle_start");
  pruneNow = 600;
  pruneAudio.playSfx("ui_tap");
  assert.deepEqual(pruneAudio.getState().activeSfx, ["ui_tap"]);
  pruneAudio.dispose();
});
