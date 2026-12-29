import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { syncUiAssets } from "./sync-ui-assets.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESIGN_DIR =
  process.env.ZZDJS_DESIGN_DIR ?? path.resolve(ROOT, "..", "zzdjs_design");
const ASSETS_DIR = path.join(ROOT, "assets");
const MANIFEST_PATH = path.join(ROOT, "config", "resources.json");
const GENERATED_TS_PATH = path.join(
  ROOT,
  "src",
  "assets",
  "generated-manifest.ts",
);

const MAP_FILES = Object.freeze({
  "zhexia_board.png":
    "6a97abc2204ce871b8b519417bf281689649b0a507d930b0e1c77193cca1b986",
  "zhexia_terrain.png":
    "9e43cb004a3fdcfc6cb7dd828eca19b54b7ed041d730613e665774fce113e625",
  "zhexia_fortifications.png":
    "f1216b6e52a0f4570818caf54711b602dce001b001994fc3a232ae13f9e8e3e6",
  "zhexia_huizhen_v0.1.map.json":
    "e21ad7054f92133e001da7c2e16cec99038236ba2eb1a91c38f6f82204bde3f4",
  "zhexia_art_manifest.json":
    "e372eeb67fa6b805548bd540ef452f65491e711c27a858002c4fb9320edbe7e4",
});

const BUDGETS = Object.freeze({
  codeBytes: 1500000,
  configBytes: 300000,
  imageBytes: 1500000,
  audioBytes: 1024000,
  fontBytes: 500000,
  firstPackageBytes: 4 * 1024 * 1024,
  totalPackageBytes: 20 * 1024 * 1024,
});

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

const CHECK_MODE = process.argv.includes("--check");

async function copyVerified(sourcePath, destinationPath, expected) {
  const bytes = await readFile(sourcePath);
  const digest = sha256(bytes);
  if (expected && expected.sha256 && digest !== expected.sha256) {
    throw new Error(
      `source digest mismatch: ${sourcePath} (${digest} != ${expected.sha256})`,
    );
  }
  if (expected && typeof expected.bytes === "number" && bytes.byteLength !== expected.bytes) {
    throw new Error(
      `source size mismatch: ${sourcePath} (${bytes.byteLength} != ${expected.bytes})`,
    );
  }
  if (CHECK_MODE) {
    const existing = await readFile(destinationPath);
    if (sha256(existing) !== digest || existing.byteLength !== bytes.byteLength) {
      throw new Error(`local asset differs from design source: ${destinationPath}`);
    }
    return { bytes: bytes.byteLength, sha256: digest };
  }
  await mkdir(path.dirname(destinationPath), { recursive: true });
  await copyFile(sourcePath, destinationPath);
  return { bytes: bytes.byteLength, sha256: digest };
}

async function writeOrCheck(filePath, content) {
  const expected = Buffer.isBuffer(content) || content instanceof Uint8Array
    ? Buffer.from(content)
    : Buffer.from(content, "utf8");
  if (CHECK_MODE) {
    const existing = await readFile(filePath);
    if (!existing.equals(expected)) {
      throw new Error(`generated file is stale: ${filePath}`);
    }
    return;
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, expected);
}

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

async function main() {
  const artManifestPath = path.join(ASSETS_DIR, "art", "manifest.json");
  const mapDir = path.join(
    DESIGN_DIR,
    "map_design",
    "zhexia_huizhen_v0.1",
  );
  const audioManifestPath = path.join(
    DESIGN_DIR,
    "music_design",
    "audio_manifest.json",
  );

  // The legacy v0.1 atlas baseline lives in this repository and is read-only
  // for EXT-01. Read it before any generated output is replaced so older
  // atlases are never deleted or overwritten by a sync.
  const existingArtManifestBytes = await readFile(artManifestPath);
  const existingArtManifest = JSON.parse(
    existingArtManifestBytes.toString("utf8"),
  );
  const { ui: _existingUi, ...artManifest } = existingArtManifest;
  let previousResourceManifest = null;
  try {
    previousResourceManifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
  } catch {
    previousResourceManifest = null;
  }
  const artManifestSourceSha256 =
    previousResourceManifest?.designBaseline?.artManifestSha256 ??
    sha256(Buffer.from(`${JSON.stringify(artManifest, null, 2)}\n`, "utf8"));
  const audioManifest = JSON.parse(await readFile(audioManifestPath, "utf8"));
  const mapData = JSON.parse(
    await readFile(
      path.join(mapDir, "zhexia_huizhen_v0.1.map.json"),
      "utf8",
    ),
  );
  const mapArtManifest = JSON.parse(
    await readFile(path.join(mapDir, "zhexia_art_manifest.json"), "utf8"),
  );

  if (!CHECK_MODE) {
    await mkdir(ASSETS_DIR, { recursive: true });
    await rm(path.join(ASSETS_DIR, "audio"), { recursive: true, force: true });
    await rm(path.join(ASSETS_DIR, "map"), { recursive: true, force: true });
    await rm(path.join(ASSETS_DIR, "art", "ui-v13"), {
      recursive: true,
      force: true,
    });
  }

  const entries = [];
  const pushEntry = (entry) => {
    entries.push(entry);
  };

  const atlases = {};
  for (const [name, atlas] of Object.entries(artManifest.atlases)) {
    const fileName = path.basename(atlas.file);
    const relativePath = `assets/art/atlas/${fileName}`;
    const bytes = await readFile(path.join(ROOT, relativePath));
    const digest = sha256(bytes);
    if (typeof atlas.bytes === "number" && bytes.byteLength !== atlas.bytes) {
      throw new Error(`legacy atlas byte size mismatch: ${relativePath}`);
    }
    if (atlas.sha256 && digest !== atlas.sha256) {
      throw new Error(`legacy atlas sha256 mismatch: ${relativePath}`);
    }
    const id = `art:atlas:${name}`;
    pushEntry({
      id,
      kind: "image",
      category: "image",
      path: relativePath,
      bytes: bytes.byteLength,
      sha256: digest,
    });
    atlases[name] = {
      id,
      size: atlas.size,
      bytes: bytes.byteLength,
      sha256: digest,
    };
  }

  const uiSync = await syncUiAssets({
    root: ROOT,
    designDir: DESIGN_DIR,
    checkMode: CHECK_MODE,
  });
  for (const entry of uiSync.entries) {
    pushEntry(entry);
  }

  const artManifestRelative = "assets/art/manifest.json";
  const mergedArtManifest = {
    ...artManifest,
    ui: uiSync.uiManifest,
  };
  // The packaged manifest is machine-generated and carries dense runtime
  // tuples; keep it compact so the config budget is spent on actual metadata.
  const mergedArtManifestBytes = Buffer.from(
    `${JSON.stringify(mergedArtManifest)}\n`,
    "utf8",
  );
  await writeOrCheck(
    path.join(ROOT, artManifestRelative),
    mergedArtManifestBytes,
  );
  pushEntry({
    id: "art:manifest",
    kind: "json",
    category: "config",
    path: artManifestRelative,
    bytes: mergedArtManifestBytes.byteLength,
    sha256: sha256(mergedArtManifestBytes),
  });

  const mapLayerIds = {
    "zhexia_board.png": "map:zhexia:board",
    "zhexia_terrain.png": "map:zhexia:terrain",
    "zhexia_fortifications.png": "map:zhexia:fortifications",
  };
  const layers = [];
  for (const fileName of mapArtManifest.layersBackToFront) {
    const relativePath = `assets/map/zhexia_huizhen_v0.1/${fileName}`;
    const copied = await copyVerified(
      path.join(mapDir, fileName),
      path.join(ROOT, relativePath),
      { sha256: MAP_FILES[fileName] },
    );
    const id = mapLayerIds[fileName];
    pushEntry({
      id,
      kind: "image",
      category: "image",
      path: relativePath,
      bytes: copied.bytes,
      sha256: copied.sha256,
    });
    layers.push({ id, file: fileName, path: relativePath });
  }

  const mapDataRelative =
    "assets/map/zhexia_huizhen_v0.1/zhexia_huizhen_v0.1.map.json";
  const mapDataCopied = await copyVerified(
    path.join(mapDir, "zhexia_huizhen_v0.1.map.json"),
    path.join(ROOT, mapDataRelative),
    { sha256: MAP_FILES["zhexia_huizhen_v0.1.map.json"] },
  );
  pushEntry({
    id: "map:zhexia",
    kind: "map-data",
    category: "config",
    path: mapDataRelative,
    bytes: mapDataCopied.bytes,
    sha256: mapDataCopied.sha256,
  });

  const mapManifestRelative =
    "assets/map/zhexia_huizhen_v0.1/zhexia_art_manifest.json";
  const mapManifestCopied = await copyVerified(
    path.join(mapDir, "zhexia_art_manifest.json"),
    path.join(ROOT, mapManifestRelative),
    { sha256: MAP_FILES["zhexia_art_manifest.json"] },
  );
  pushEntry({
    id: "map:zhexia:manifest",
    kind: "json",
    category: "config",
    path: mapManifestRelative,
    bytes: mapManifestCopied.bytes,
    sha256: mapManifestCopied.sha256,
  });

  const audioEvents = [];
  let audioBytes = 0;
  for (const event of audioManifest.events) {
    const fileName = path.basename(event.runtime_file);
    const relativePath = `assets/audio/${fileName}`;
    const copied = await copyVerified(
      path.join(DESIGN_DIR, "music_design", event.runtime_file),
      path.join(ROOT, relativePath),
      { bytes: event.runtime_bytes },
    );
    const id = `audio:${event.event}`;
    pushEntry({
      id,
      kind: "audio",
      category: "audio",
      path: relativePath,
      bytes: copied.bytes,
      sha256: copied.sha256,
    });
    audioBytes += copied.bytes;
    audioEvents.push({
      id: event.id,
      event: event.event,
      category: event.category,
      bus: event.bus,
      loop: event.loop === true,
      priority: event.priority,
      durationMs:
        typeof event.duration_ms_measured === "number"
          ? event.duration_ms_measured
          : event.duration_ms,
      maxInstances: event.concurrency?.max_instances ?? 1,
      dedupeMs: event.concurrency?.dedupe_ms ?? 0,
      preempt: event.concurrency?.preempt === true,
      trigger: event.trigger,
      resourceId: id,
      path: relativePath,
      bytes: copied.bytes,
      sha256: copied.sha256,
    });
  }

  const sprites = artManifest.sprites.map((sprite) => ({
    id: sprite.id,
    group: sprite.group,
    label: sprite.label,
    atlas: sprite.atlas,
    rect: sprite.rect,
    logical: sprite.logical,
    anchor: sprite.anchor,
    size: sprite.size,
  }));

  const files = entries.map((entry) => entry.path);
  const resourceManifest = {
    schemaVersion: 2,
    assetRevision: "A-02+F-24.2026-12-29",
    designBaseline: {
      art: artManifest.version,
      artManifestSha256: artManifestSourceSha256,
      uiVersion: uiSync.runtimeUi.version,
      uiChecklistSha256: uiSync.uiManifest.source.checklist.sha256,
      uiInventorySha256: uiSync.uiManifest.source.inventory.sha256,
      map: mapArtManifest.assetId,
      mapManifestSha256: mapManifestCopied.sha256,
      mapDataSha256: mapDataCopied.sha256,
      audio: audioManifest.version,
      audioManifestSha256: sha256(await readFile(audioManifestPath)),
    },
    budgets: BUDGETS,
    files,
    resources: entries,
  };

  await writeOrCheck(
    MANIFEST_PATH,
    `${JSON.stringify(resourceManifest, null, 2)}\n`,
  );

  const runtimeManifest = {
    schemaVersion: 2,
    assetRevision: resourceManifest.assetRevision,
    entries: entries.map(({ id, kind, path: entryPath, bytes, sha256: digest, preload }) => ({
      id,
      kind,
      path: entryPath,
      bytes,
      sha256: digest,
      ...(preload === false ? { preload: false } : {}),
    })),
    art: {
      manifestPath: artManifestRelative,
      version: artManifest.version,
      baseDesignVersion: artManifest.base_design_version,
      anchorSpace: artManifest.anchor_space,
      atlases,
      sprites,
      ui: uiSync.runtimeUi,
    },
    map: {
      id: "map:zhexia",
      assetId: mapArtManifest.assetId,
      manifestPath: mapManifestRelative,
      dataPath: mapDataRelative,
      viewportPx: mapArtManifest.viewportPx,
      imageTopLeftPx: mapArtManifest.imageTopLeftPx,
      layersBackToFront: layers,
      hexAlignment: mapArtManifest.hexAlignment,
      data: mapData,
    },
    audio: {
      version: audioManifest.version,
      busContract: audioManifest.bus_contract,
      busGainRecommendation: audioManifest.bus_gain_recommendation,
      events: audioEvents,
    },
  };

  await writeOrCheck(
    GENERATED_TS_PATH,
    `import type { RuntimeResourceManifest } from "./types.ts";\n\n// Generated by scripts/sync-assets.mjs from ${toPosix(path.relative(ROOT, DESIGN_DIR))}; do not edit by hand.\nexport const RUNTIME_RESOURCE_MANIFEST: RuntimeResourceManifest = ${JSON.stringify(runtimeManifest, null, 2)};\n`,
  );

  console.log(
    `assets:${CHECK_MODE ? "check" : "sync"} PASS (${entries.length} resources, ${entries.reduce((total, entry) => total + entry.bytes, 0)} bytes, audio ${audioBytes} bytes)`,
  );
}

await main();
