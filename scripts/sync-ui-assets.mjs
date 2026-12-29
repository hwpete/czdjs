import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { quantizeRgbaPng } from "./ui-png-quantize.mjs";

import {
  UI_V13_ASSETS,
  UI_V13_ATLAS,
  UI_V13_CHECKLIST_FILE,
  UI_V13_DESIGN_MANIFEST_FILE,
  UI_V13_DESIGN_ROOT,
  UI_V13_EXPECTED,
  UI_V13_SUPPLEMENTS,
  UI_V13_VERSION,
} from "./ui-v13-spec.mjs";

const MODULE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const UI_OUTPUT_REL = "assets/art/ui-v13";
const ATLAS_OUTPUT_REL = `${UI_OUTPUT_REL}/atlas`;
const TOKEN_OUTPUT_REL = `${UI_OUTPUT_REL}/tokens/focus_selection_states.json`;
const EVIDENCE_REL = "evidence/jykj176";
const SLICE_ORDER = "left,top,right,bottom";

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows.shift() ?? [];
  return rows
    .filter((cells) => cells.some((cell) => cell.length > 0))
    .map((cells) =>
      Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])),
    );
}

function globToRegExp(pattern) {
  let source = "^";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "*") {
      if (pattern[index + 1] === "*") {
        source += ".*";
        index += 1;
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else if (".+^${}()|[]\\".includes(char)) {
      source += `\\${char}`;
    } else {
      source += char;
    }
  }
  return new RegExp(`${source}$`);
}

function matchAny(patterns, relativePath) {
  return patterns.some((pattern) => globToRegExp(pattern).test(relativePath));
}

function safeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePngSize(bytes) {
  assert(bytes.length >= 24, "PNG is truncated");
  const signature = bytes.subarray(0, 8).toString("hex");
  assert(signature === "89504e470d0a1a0a", "invalid PNG signature");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function parseSvgSize(text) {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0] ?? "";
  const width = safeNumber(/\bwidth="([^"]+)"/i.exec(root)?.[1]);
  const height = safeNumber(/\bheight="([^"]+)"/i.exec(root)?.[1]);
  if (width && height) {
    return [width, height];
  }
  const viewBox = /\bviewBox="([^"]+)"/i.exec(root)?.[1]?.trim().split(/\s+/);
  if (viewBox?.length === 4) {
    return [Number(viewBox[2]), Number(viewBox[3])];
  }
  throw new Error("SVG has neither width/height nor viewBox");
}

function stripSvgText(svg) {
  const result = svg
    .replace(/<text\b[^>]*>[\s\S]*?<\/text>/gi, "")
    .replace(/<text\b[^>]*\/>/gi, "");
  assert(!/<text\b/i.test(result), "SVG still contains a <text> element after stripping");
  return result;
}

function variantScaleLabel(scale) {
  if (scale === 1) return "1x";
  if (Number.isInteger(scale)) return `${scale}x`;
  return `${scale}x`;
}

function variantKey(asset, fileRel, meta) {
  const ext = path.posix.extname(fileRel);
  let stem = path.posix.basename(fileRel, ext);
  const width = meta.pixelWidth;
  const height = meta.pixelHeight;
  const scale = meta.scale;

  if (asset.id === "glyph_business_12") {
    const match = /^(\d+)_([a-z]+)(?:_ink)?$/i.exec(stem);
    assert(match, `cannot parse glyph source: ${fileRel}`);
    return `g${match[1]}_${match[2]}${stem.endsWith("_ink") ? "_ink" : ""}@${variantScaleLabel(scale)}`;
  }
  if (asset.id === "title_home_brand") {
    return "main";
  }
  if (asset.id === "form_diagram_3") {
    const match = /^form_([a-z]+)_(\d+)$/i.exec(stem);
    assert(match, `cannot parse formation source: ${fileRel}`);
    return `${match[1]}@${width === 144 ? "1x" : "2x"}`;
  }
  if (asset.group === "icons") {
    if (stem === "tech_tier_badges") {
      return `tech_tier_badges@${width}x${height}`;
    }
    return `${stem}@${variantScaleLabel(scale)}`;
  }
  if (asset.id === "comp_avatar_frame") {
    return stem.replace(/^comp_avatar_/, "");
  }
  if (asset.id === "decor_cloud_fret") {
    return stem.replace(/^decor_/, "");
  }
  if (asset.id === "timer_ring") {
    return stem.replace(/^timer_/, "");
  }
  if (asset.id === "page_pill_dots") {
    if (stem.startsWith("page_pill_dots")) {
      return "main";
    }
    return stem.replace(/^page_/, "");
  }
  if (asset.id === "panel_dialog") {
    return stem.replace(/^panel_/, "");
  }

  stem = stem.replace(/_v\d+(?:\.\d+)*$/i, "");
  if (stem === asset.id) {
    return "main";
  }
  if (stem.startsWith(`${asset.id}_`)) {
    return stem.slice(asset.id.length + 1);
  }
  if (stem.startsWith(asset.id)) {
    const suffix = stem.slice(asset.id.length).replace(/^_/, "");
    return suffix || "main";
  }
  return stem;
}

function bucketForAsset(asset) {
  if (asset.group === "glyphs") return "glyphs";
  if (asset.group === "brand" || asset.group === "formation" || asset.group === "supplement") {
    return "base";
  }
  if (asset.group === "icons") {
    if (asset.id === "ico_action_family") return "icons_action";
    if (asset.id === "ico_state_reasons") return "icons_reasons";
    if (asset.id === "ico_equip_system4" || asset.id === "ico_equip_ui_extra") return "icons_equip";
    if (asset.id === "ico_tech") return "icons_tech";
    if (asset.id === "ico_fragment_unlock") return "icons_fragment";
    if (asset.id === "empty_state_icons") return "icons_empty";
  }
  if (asset.group === "controls") {
    if (asset.id.startsWith("button_")) return "buttons";
    if (asset.id === "panel_dialog") return "panels";
    if (["nav_global", "mode_button", "rail_entry"].includes(asset.id)) return "nav";
    return "chips";
  }
  if (asset.group === "hud") return "hud";
  if (asset.group === "cards" || asset.group === "bars") return "bars";
  if (asset.group === "components") return "components";
  throw new Error(`unsupported UI atlas group: ${asset.group}`);
}

function readArtAssetInfo(asset, row) {
  return {
    order: Number(row["序号"]),
    id: asset.id,
    name: row["名称"],
    category: row["大类"],
    priority: row["优先级"],
    batch: row["来源批次"],
    group: asset.group,
    pages: asset.pages,
  };
}

async function listFilesRecursive(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(absolutePath)));
    } else if (entry.isFile()) {
      files.push(absolutePath);
    }
  }
  return files;
}

async function listDesignFiles(designRoot) {
  const all = await listFilesRecursive(designRoot);
  return all
    .map((absolute) => toPosix(path.relative(designRoot, absolute)))
    .filter((relative) => {
      const top = relative.split("/")[0];
      return !["preview", "evidence", "scripts"].includes(top);
    });
}

function detectEdge() {
  const candidates = [
    process.env.ZZDJS_EDGE_PATH,
    process.env.EDGE_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/microsoft-edge",
    "/usr/bin/microsoft-edge-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const executable = candidates.find((candidate) => existsSync(candidate));
  if (!executable) {
    throw new Error("No Chromium/Edge executable found for SVG rasterization; set ZZDJS_EDGE_PATH");
  }
  let versionOutput = "";
  try {
    versionOutput = execFileSync(executable, ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15_000,
    }).trim();
  } catch (error) {
    throw new Error(`cannot determine rasterizer version: ${error instanceof Error ? error.message : String(error)}`);
  }
  const version = /(\d+\.\d+\.\d+\.\d+)/.exec(versionOutput)?.[1] ?? versionOutput;
  return {
    executable,
    info: {
      engine: "Microsoft Edge/Chromium headless",
      version,
      deviceScaleFactor: UI_V13_ATLAS.deviceScaleFactor,
      colorProfile: UI_V13_ATLAS.colorProfile,
      textPolicy: UI_V13_ATLAS.textPolicy,
    },
  };
}

function waitSync(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function waitForPng(filePath, expectedSize, timeoutMs = 20_000) {
  const started = Date.now();
  let lastLength = -1;
  let stableCount = 0;
  while (Date.now() - started < timeoutMs) {
    if (existsSync(filePath)) {
      try {
        const bytes = readFileSync(filePath);
        if (bytes.length > 0 && bytes.length === lastLength) {
          stableCount += 1;
          if (stableCount >= 2) {
            const size = parsePngSize(bytes);
            assert(
              size[0] === expectedSize[0] && size[1] === expectedSize[1],
              `atlas raster size mismatch: ${filePath} (${size.join("x")} != ${expectedSize.join("x")})`,
            );
            return bytes;
          }
        } else {
          stableCount = 0;
        }
        lastLength = bytes.length;
      } catch {
        stableCount = 0;
      }
    }
    waitSync(50);
  }
  throw new Error(`timed out waiting for atlas screenshot: ${filePath}`);
}

function dataUrl(kind, bytes) {
  const mime = kind === "png" ? "image/png" : "image/svg+xml";
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

async function rasterizeAtlas({ atlas, edge }) {
  const htmlPath = path.join(os.tmpdir(), `zzdjs-ui-v13-${process.pid}-${atlas.name}.html`);
  const screenshotPath = path.join(os.tmpdir(), `zzdjs-ui-v13-${process.pid}-${atlas.name}.png`);
  const profileDir = path.join(os.tmpdir(), `zzdjs-ui-v13-${process.pid}-${atlas.name}-profile`);
  const imageTags = [];
  for (const item of atlas.items) {
    const raw = await readFile(item.source.absolutePath);
    let imageSource;
    if (item.source.kind === "svg") {
      const cleaned = stripSvgText(raw.toString("utf8"));
      imageSource = dataUrl("svg", Buffer.from(cleaned, "utf8"));
    } else {
      imageSource = dataUrl("png", raw);
    }
    imageTags.push(
      `<img draggable="false" style="position:absolute;left:${item.rect[0]}px;top:${item.rect[1]}px;width:${item.rect[2]}px;height:${item.rect[3]}px" src="${imageSource}">`,
    );
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${atlas.width}px;height:${atlas.height}px;overflow:hidden;background:transparent}img{display:block;max-width:none;max-height:none}</style></head><body>${imageTags.join("")}</body></html>`;
  await writeFile(htmlPath, html, "utf8");
  await rm(screenshotPath, { force: true });
  await mkdir(profileDir, { recursive: true });

  try {
    execFileSync(
      edge.executable,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--force-color-profile=srgb",
        `--force-device-scale-factor=${UI_V13_ATLAS.deviceScaleFactor}`,
        "--default-background-color=00000000",
        "--run-all-compositor-stages-before-draw",
        `--user-data-dir=${profileDir}`,
        `--window-size=${atlas.width},${atlas.height}`,
        `--screenshot=${screenshotPath}`,
        pathToFileURL(htmlPath).href,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "ignore", "pipe"],
        timeout: 60_000,
      },
    );
    const rawPng = waitForPng(screenshotPath, [atlas.width, atlas.height]);
    const quantized = quantizeRgbaPng(rawPng, { maxColors: 256 });
    assert(
      quantized.width === atlas.width && quantized.height === atlas.height,
      `quantized atlas size mismatch: ${atlas.name}`,
    );
    return quantized.bytes;
  } finally {
    await rm(htmlPath, { force: true });
    await rm(screenshotPath, { force: true });
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}

function packBucket(bucket, items) {
  const padding = UI_V13_ATLAS.padding;
  const width = UI_V13_ATLAS.width;
  const maxHeight = UI_V13_ATLAS.maxHeight;
  const sorted = [...items].sort(
    (left, right) =>
      right.rect[3] - left.rect[3] ||
      right.rect[2] - left.rect[2] ||
      left.assetId.localeCompare(right.assetId) ||
      left.key.localeCompare(right.key),
  );
  const bins = [];
  for (const item of sorted) {
    const itemWidth = item.rect[2];
    const itemHeight = item.rect[3];
    assert(itemWidth + padding * 2 <= width, `asset is wider than atlas: ${item.assetId}:${item.key}`);
    assert(itemHeight + padding * 2 <= maxHeight, `asset is taller than atlas: ${item.assetId}:${item.key}`);
    let placed = false;
    for (const bin of bins) {
      for (const shelf of bin.shelves) {
        if (itemHeight <= shelf.height && shelf.cursorX + itemWidth + padding <= width) {
          item.rect[0] = shelf.cursorX;
          item.rect[1] = shelf.y;
          shelf.cursorX += itemWidth + padding;
          bin.items.push(item);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) {
      let bin = bins[bins.length - 1];
      const lastShelf = bin?.shelves[bin.shelves.length - 1];
      const nextShelfY = lastShelf ? lastShelf.y + lastShelf.height + padding : padding;
      if (!bin || nextShelfY + itemHeight + padding > maxHeight) {
        bin = { name: `ui_v13_${bucket}_${bins.length}`, bucket, width, height: 0, shelves: [], items: [] };
        bins.push(bin);
      }
      const y = bin.shelves.length === 0
        ? padding
        : bin.shelves[bin.shelves.length - 1].y + bin.shelves[bin.shelves.length - 1].height + padding;
      bin.shelves.push({ y, height: itemHeight, cursorX: padding + itemWidth + padding });
      item.rect[0] = padding;
      item.rect[1] = y;
      bin.items.push(item);
      placed = true;
    }
    assert(placed, `failed to pack ${item.assetId}:${item.key}`);
  }
  for (const bin of bins) {
    let bottom = 0;
    for (const item of bin.items) {
      bottom = Math.max(bottom, item.rect[1] + item.rect[3] + padding);
    }
    bin.height = Math.max(4, Math.ceil(bottom / 4) * 4);
    assert(bin.height <= maxHeight, `atlas height overflow: ${bin.name}`);
  }
  return bins;
}
function buildTokenJson(cssText, cssMeta) {
  const variables = {};
  for (const match of cssText.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    variables[match[1]] = match[2].trim();
  }
  for (const key of [
    "focus-ring",
    "outline",
    "gold-400",
    "gold-300",
    "gold-500",
    "ink-on-gold",
    "text-disabled",
  ]) {
    assert(variables[key], `focus CSS token missing: --${key}`);
  }
  return {
    schemaVersion: 1,
    version: "1.1",
    source: {
      path: "focus/focus_selection_states_v1.1.css",
      bytes: cssMeta.bytes,
      sha256: cssMeta.sha256,
    },
    tokens: Object.fromEntries(Object.entries(variables).sort(([a], [b]) => a.localeCompare(b))),
    states: {
      focusRing: {
        outlineWidthPx: 4,
        outlineColor: variables["focus-ring"],
        gapWidthPx: 3,
        gapColor: variables.outline,
        dropShadowPx: 5,
        dropShadowColor: "rgba(13, 10, 22, .80)",
      },
      focusRingOnGold: {
        outlineWidthPx: 4,
        outlineColor: variables["focus-ring"],
        outlineOffsetPx: 4,
        gapWidthPx: 3,
        gapColor: variables.outline,
      },
      selected: {
        borderWidthPx: 3,
        borderColor: variables["gold-400"],
        gapWidthPx: 3,
        gapColor: variables.outline,
        outerRingWidthPx: 3,
        outerRingColor: variables["gold-400"],
        innerGapWidthPx: 3,
      },
      selectedFlat: {
        gapWidthPx: 3,
        gapColor: variables.outline,
        outerRingWidthPx: 3,
        outerRingColor: variables["gold-400"],
      },
      listSelected: {
        stripeWidthPx: 6,
        stripeColor: variables["gold-400"],
        stripeDividerWidthPx: 3,
        stripeDividerColor: variables.outline,
        raisedTopColor: "#34315C",
        raisedBottomColor: "#2A2750",
        insetBorderWidthPx: 2,
        insetBorderColor: "rgba(138, 134, 173, .45)",
      },
      temporarySelected: {
        borderWidthPx: 3,
        borderColor: variables["gold-400"],
        gapWidthPx: 3,
        gapColor: variables.outline,
        ringWidthPx: 3,
        ringColor: variables["gold-400"],
        badgeHeightPx: 26,
        badgeTextColor: variables["ink-on-gold"],
        badgeColor: variables["gold-300"],
        badgeBorderWidthPx: 3,
        badgeBorderColor: variables.outline,
      },
      pressed: {
        translateYPx: 2,
        insetTopShadowPx: 4,
        insetShadowColor: "rgba(0, 0, 0, .24)",
        bottomShadowPx: 1,
        bottomShadowColor: "rgba(13, 10, 22, .8)",
      },
      disabled: {
        saturate: 0.18,
        brightness: 0.78,
        reasonFontSizePx: 20,
        reasonColor: "#FFB23E",
        reasonMarginTopPx: 4,
      },
      reduceMotion: {
        disableTransitions: true,
        disableAnimations: true,
        retainStateChange: true,
      },
      motion: {
        transitionMs: 120,
        easing: "ease-out",
      },
    },
    canvasPolicy: {
      bitmapExported: false,
      reason: "焦点/选中态为程序绘制令牌；不重复导位图",
    },
  };
}

function toCsvValue(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers, rows) {
  return `\uFEFF${headers.map(toCsvValue).join(",")}\n${rows
    .map((row) => headers.map((header) => toCsvValue(row[header])).join(","))
    .join("\n")}\n`;
}

async function loadDesignContext({ designDir }) {
  const designRoot = path.join(designDir, UI_V13_DESIGN_ROOT);
  const checklistPath = path.join(designRoot, UI_V13_CHECKLIST_FILE);
  const inventoryPath = path.join(designRoot, UI_V13_DESIGN_MANIFEST_FILE);
  const checklistBytes = await readFile(checklistPath);
  const inventoryBytes = await readFile(inventoryPath);
  const checklist = parseCsv(checklistBytes.toString("utf8"));
  const inventory = JSON.parse(inventoryBytes.toString("utf8"));
  assert(Array.isArray(inventory.files) && inventory.files.length > 0, "design inventory files missing");
  assert(
    checklist.length === UI_V13_EXPECTED.checklistRows,
    `expected ${UI_V13_EXPECTED.checklistRows} checklist rows, got ${checklist.length}`,
  );

  const checklistById = new Map();
  for (const row of checklist) {
    const id = row["资产ID"];
    assert(!checklistById.has(id), `duplicate checklist asset id: ${id}`);
    checklistById.set(id, row);
  }
  const inventoryByPath = new Map();
  for (const file of inventory.files) {
    assert(!inventoryByPath.has(file.path), `duplicate design inventory path: ${file.path}`);
    inventoryByPath.set(file.path, file);
  }
  return {
    designRoot,
    checklistPath,
    inventoryPath,
    checklist,
    checklistById,
    inventory,
    inventoryByPath,
    checklistSha: sha256(checklistBytes),
    inventorySha: sha256(inventoryBytes),
    checklistBytes,
    inventoryBytes,
  };
}

async function resolveSourceFile({ designRoot, inventoryByPath, fileRel, cache }) {
  if (cache.has(fileRel)) {
    return cache.get(fileRel);
  }
  const absolutePath = path.join(designRoot, ...fileRel.split("/"));
  const bytes = await readFile(absolutePath);
  const fileSha = sha256(bytes);
  const inventory = inventoryByPath.get(fileRel) ?? null;
  if (inventory) {
    assert(bytes.byteLength === inventory.bytes, `design source byte mismatch: ${fileRel}`);
    assert(fileSha === inventory.sha256, `design source sha256 mismatch: ${fileRel}`);
  }
  const ext = path.posix.extname(fileRel).toLowerCase();
  let width = inventory?.width ?? null;
  let height = inventory?.height ?? null;
  if (ext === ".png") {
    const size = parsePngSize(bytes);
    if (width !== null && height !== null) {
      assert(
        size[0] === width && size[1] === height,
        `PNG size differs from design inventory: ${fileRel}`,
      );
    }
    width = size[0];
    height = size[1];
  } else if (ext === ".svg") {
    const size = parseSvgSize(bytes.toString("utf8"));
    if (width !== null && height !== null) {
      assert(
        Math.abs(size[0] - width) < 0.01 && Math.abs(size[1] - height) < 0.01,
        `SVG size differs from design inventory: ${fileRel}`,
      );
    }
    [width, height] = size;
  }
  const resolved = {
    path: fileRel,
    absolutePath,
    bytes,
    sha256: fileSha,
    byteLength: bytes.byteLength,
    kind: ext.slice(1),
    width,
    height,
    inventory,
  };
  cache.set(fileRel, resolved);
  return resolved;
}
async function buildPlan({ designDir }) {
  const context = await loadDesignContext({ designDir });
  const sourceCache = new Map();
  const assetPlans = [];
  const matchedAllFiles = new Map();
  let mappedBytes = 0;

  for (const asset of UI_V13_ASSETS) {
    const row = context.checklistById.get(asset.id);
    assert(row, `checklist row missing for ${asset.id}`);
    const expectedCount = Number(row["文件数"]);
    const expectedBytes = Number(String(row["涉及字节"]).replace(/,/g, ""));
    const matched = context.inventory.files.filter((file) =>
      matchAny(asset.files, file.path),
    );
    assert(
      matched.length === expectedCount,
      `source mapping count mismatch for ${asset.id}: ${matched.length} != ${expectedCount}`,
    );
    const bytes = matched.reduce((total, file) => total + file.bytes, 0);
    assert(
      bytes === expectedBytes,
      `source mapping bytes mismatch for ${asset.id}: ${bytes} != ${expectedBytes}`,
    );
    for (const file of matched) {
      matchedAllFiles.set(file.path, { assetId: asset.id, file });
    }
    mappedBytes += bytes;

    const runtimeSources = [];
    if (asset.runtime === "png") {
      for (const file of matched.filter((entry) => entry.kind === "png")) {
        runtimeSources.push({ file, kind: "png" });
      }
    } else if (asset.runtime === "svg") {
      for (const file of matched.filter((entry) => entry.kind === "svg")) {
        runtimeSources.push({ file, kind: "svg" });
      }
    } else if (asset.runtime === "glyph") {
      for (const file of matched.filter((entry) => entry.kind === "png")) {
        runtimeSources.push({ file, kind: "png" });
      }
      for (const file of matched.filter(
        (entry) => entry.kind === "svg" && entry.path.includes("/svg/ink/"),
      )) {
        runtimeSources.push({ file, kind: "svg-ink" });
      }
    } else if (asset.runtime === "tokens") {
      const cssFiles = matched.filter((entry) => entry.kind === "css");
      assert(cssFiles.length === 1, `token CSS source missing for ${asset.id}`);
      runtimeSources.push({ file: cssFiles[0], kind: "css" });
    } else {
      throw new Error(`unsupported runtime mode: ${asset.runtime}`);
    }

    const variants = [];
    for (const runtimeSource of runtimeSources) {
      const source = await resolveSourceFile({
        designRoot: context.designRoot,
        inventoryByPath: context.inventoryByPath,
        fileRel: runtimeSource.file.path,
        cache: sourceCache,
      });
      if (runtimeSource.kind === "css") continue;

      if (asset.runtime === "glyph") {
        if (runtimeSource.kind === "png") {
          const size = source.width;
          const scale = size / 32;
          const meta = {
            pixelWidth: size,
            pixelHeight: size,
            scale,
            logicalOverride: null,
            source: {
              path: source.path,
              absolutePath: source.absolutePath,
              kind: "png",
              bytes: source.byteLength,
              sha256: source.sha256,
              width: source.width,
              height: source.height,
              runtimeRole: "runtime-png",
            },
            runtimeMode: "copied-png",
            textPolicy: "not-applicable",
          };
          meta.key = variantKey(asset, source.path, meta);
          variants.push(meta);
        } else {
          for (const size of [32, 64]) {
            const scale = size / 32;
            const meta = {
              pixelWidth: size,
              pixelHeight: size,
              scale,
              logicalOverride: null,
              source: {
                path: source.path,
                absolutePath: source.absolutePath,
                kind: "svg",
                bytes: source.byteLength,
                sha256: source.sha256,
                width: source.width,
                height: source.height,
                runtimeRole: "runtime-svg-derived",
              },
              runtimeMode: "rasterized-svg",
              textPolicy: "remove-svg-text-elements",
            };
            meta.key = variantKey(asset, source.path, meta);
            variants.push(meta);
          }
        }
        continue;
      }

      if (runtimeSource.kind === "png") {
        const stem = path.posix.basename(source.path, ".png");
        let logical = asset.logical;
        if (asset.id === "ico_tech") {
          logical = stem === "tech_tier_badges" ? [48, 16] : [40, 40];
        }
        assert(logical, `logical size missing for PNG asset ${asset.id}`);
        const width = source.width;
        const height = source.height;
        const scale = Number((width / logical[0]).toFixed(4));
        assert(
          Math.abs(height - logical[1] * scale) < 0.01,
          `non-uniform scaled source: ${source.path}`,
        );
        const logicalOverride =
          Math.abs(width - logical[0] * scale) > 1e-6 ||
          Math.abs(height - logical[1] * scale) > 1e-6
            ? [logical[0], logical[1]]
            : null;
        const meta = {
          pixelWidth: width,
          pixelHeight: height,
          scale,
          logicalOverride,
          source: {
            path: source.path,
            absolutePath: source.absolutePath,
            kind: "png",
            bytes: source.byteLength,
            sha256: source.sha256,
            width: source.width,
            height: source.height,
            runtimeRole: "runtime-png",
          },
          runtimeMode: "copied-png",
          textPolicy: "not-applicable",
        };
        meta.key = variantKey(asset, source.path, meta);
        variants.push(meta);
        continue;
      }

      assert(runtimeSource.kind === "svg", `unexpected source kind: ${runtimeSource.kind}`);
      const pixelWidth = Math.ceil(source.width);
      const pixelHeight = Math.ceil(source.height);
      const logical = asset.logical ?? [source.width, source.height];
      const logicalOverride =
        Math.abs(pixelWidth - logical[0]) > 1e-6 ||
        Math.abs(pixelHeight - logical[1]) > 1e-6
          ? [logical[0], logical[1]]
          : null;
      const meta = {
        pixelWidth,
        pixelHeight,
        scale: 1,
        logicalOverride,
        source: {
          path: source.path,
          absolutePath: source.absolutePath,
          kind: "svg",
          bytes: source.byteLength,
          sha256: source.sha256,
          width: source.width,
          height: source.height,
          runtimeRole: "runtime-svg-rasterized",
        },
        runtimeMode: "rasterized-svg",
        textPolicy: "remove-svg-text-elements",
      };
      meta.key = variantKey(asset, source.path, meta);
      variants.push(meta);
    }

    const seenKeys = new Set();
    for (const variant of variants) {
      assert(!seenKeys.has(variant.key), `duplicate variant key ${asset.id}:${variant.key}`);
      seenKeys.add(variant.key);
      variant.assetId = asset.id;
      variant.assetGroup = asset.group;
      variant.bucket = bucketForAsset(asset);
      variant.rect = [0, 0, variant.pixelWidth, variant.pixelHeight];
      variant.logical = variant.logicalOverride ?? [
        Number((variant.pixelWidth / variant.scale).toFixed(4)),
        Number((variant.pixelHeight / variant.scale).toFixed(4)),
      ];
      variant.anchor = asset.anchor ?? [0, 0];
      variant.slice = asset.variantSlices?.[variant.key] ?? asset.slice ?? null;
      variant.runtimeAsset = asset;
    }

    assetPlans.push({
      asset,
      row: readArtAssetInfo(asset, row),
      matched,
      runtimeSources,
      variants,
      runtimeMode: asset.runtime,
    });
  }

  const supplementPlans = [];
  const designFiles = await listDesignFiles(context.designRoot);
  for (const asset of UI_V13_SUPPLEMENTS) {
    const matched = designFiles
      .filter((fileRel) => matchAny(asset.files, fileRel))
      .map((fileRel) => ({
        path: fileRel,
        kind: path.posix.extname(fileRel).slice(1).toLowerCase(),
        bytes: 0,
        sha256: "",
      }));
    assert(matched.length > 0, `supplement source missing for ${asset.id}`);
    const variants = [];
    for (const file of matched) {
      const source = await resolveSourceFile({
        designRoot: context.designRoot,
        inventoryByPath: context.inventoryByPath,
        fileRel: file.path,
        cache: sourceCache,
      });
      const pixelWidth = Math.ceil(source.width);
      const pixelHeight = Math.ceil(source.height);
      const logical = asset.logical ?? [source.width, source.height];
      const meta = {
        assetId: asset.id,
        assetGroup: asset.group,
        bucket: bucketForAsset(asset),
        pixelWidth,
        pixelHeight,
        scale: 1,
        logicalOverride:
          Math.abs(pixelWidth - logical[0]) > 1e-6 ||
          Math.abs(pixelHeight - logical[1]) > 1e-6
            ? [logical[0], logical[1]]
            : null,
        source: {
          path: source.path,
          absolutePath: source.absolutePath,
          kind: "svg",
          bytes: source.byteLength,
          sha256: source.sha256,
          width: source.width,
          height: source.height,
          runtimeRole: "runtime-svg-rasterized",
        },
        runtimeMode: "rasterized-svg",
        textPolicy: "remove-svg-text-elements",
      };
      meta.key = variantKey(asset, source.path, meta);
      meta.rect = [0, 0, pixelWidth, pixelHeight];
      meta.logical = [logical[0], logical[1]];
      meta.anchor = asset.anchor ?? [0, 0];
      meta.slice = asset.variantSlices?.[meta.key] ?? asset.slice ?? null;
      meta.runtimeAsset = asset;
      variants.push(meta);
    }
    supplementPlans.push({
      asset,
      row: {
        order: null,
        id: asset.id,
        name: "U2 字牌卡框适配（附录）",
        category: "附录/卡框",
        priority: "P0",
        batch: "P2-2 / U2 附录 / v1.0 只读",
        group: asset.group,
        pages: asset.pages,
      },
      matched,
      runtimeSources: variants.map((variant) => ({
        file: { path: variant.source.path, kind: "svg" },
        kind: "svg",
      })),
      variants,
      runtimeMode: asset.runtime,
    });
  }

  assert(
    matchedAllFiles.size === UI_V13_EXPECTED.mappedFiles,
    `mapped file count mismatch: ${matchedAllFiles.size} != ${UI_V13_EXPECTED.mappedFiles}`,
  );
  assert(
    mappedBytes === UI_V13_EXPECTED.mappedBytes,
    `mapped bytes mismatch: ${mappedBytes} != ${UI_V13_EXPECTED.mappedBytes}`,
  );
  for (const file of supplementPlans.flatMap((plan) => plan.matched)) {
    assert(
      !context.inventoryByPath.has(file.path),
      `supplement unexpectedly in v1.3 inventory: ${file.path}`,
    );
  }

  const allVariants = [
    ...assetPlans.flatMap((plan) => plan.variants),
    ...supplementPlans.flatMap((plan) => plan.variants),
  ];
  assert(
    allVariants.length ===
      UI_V13_EXPECTED.runtimeImages + UI_V13_EXPECTED.supplementImages,
    `runtime variant count mismatch: ${allVariants.length}`,
  );

  const buckets = new Map();
  for (const variant of allVariants) {
    if (!buckets.has(variant.bucket)) buckets.set(variant.bucket, []);
    buckets.get(variant.bucket).push(variant);
  }
  const atlases = [];
  for (const bucket of [
    "glyphs",
    "base",
    "icons_action",
    "icons_reasons",
    "icons_equip",
    "icons_tech",
    "icons_fragment",
    "icons_empty",
    "buttons",
    "panels",
    "nav",
    "chips",
    "hud",
    "bars",
    "components",
  ]) {
    const items = buckets.get(bucket) ?? [];
    if (items.length === 0) continue;
    atlases.push(...packBucket(bucket, items));
  }
  const atlasIndexByName = new Map(atlases.map((atlas, index) => [atlas.name, index]));
  for (const atlas of atlases) {
    for (const variant of atlas.items) {
      variant.atlas = atlas.name;
      variant.atlasIndex = atlasIndexByName.get(atlas.name);
    }
  }
  for (const variant of allVariants) {
    assert(variant.atlas, `variant not assigned to atlas: ${variant.assetId}:${variant.key}`);
  }

  return {
    ...context,
    sourceCache,
    assetPlans,
    supplementPlans,
    atlases,
    allVariants,
    mappedBytes,
    matchedAllFiles,
  };
}
function arraysEqual(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}

function buildVariantTuple(variant, asset, atlasIndexByName) {
  const sliceOverride = variant.slice && !arraysEqual(variant.slice, asset.slice)
    ? variant.slice
    : null;
  const logicalOverride = variant.logicalOverride ?? null;
  const tuple = [
    variant.key,
    atlasIndexByName.get(variant.atlas),
    variant.rect[0],
    variant.rect[1],
    variant.rect[2],
    variant.rect[3],
  ];
  if (variant.scale !== 1 || logicalOverride || sliceOverride) {
    tuple.push(variant.scale);
    if (logicalOverride || sliceOverride) {
      tuple.push(logicalOverride ?? null);
      if (sliceOverride) {
        tuple.push(sliceOverride);
      }
    }
  }
  return tuple;
}

function trimTrailingNulls(tuple) {
  const result = [...tuple];
  while (result.length > 1 && result[result.length - 1] === null) {
    result.pop();
  }
  return result;
}

async function syncUiAssetsInternal({ root, designDir, checkMode }) {
  const plan = await buildPlan({ designDir });
  const localArtManifestPath = path.join(root, "assets", "art", "manifest.json");
  let existingMergedArtManifest = null;
  if (checkMode) {
    try {
      existingMergedArtManifest = JSON.parse(await readFile(localArtManifestPath, "utf8"));
    } catch (error) {
      throw new Error(
        `assets/art/manifest.json is required for --check: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    assert(
      existingMergedArtManifest?.ui && typeof existingMergedArtManifest.ui === "object",
      "assets/art/manifest.json has no ui section",
    );
  }

  const edge = checkMode ? null : detectEdge();
  const rasterizer = checkMode
    ? existingMergedArtManifest.ui.conversion?.rasterizer
    : edge.info;
  assert(
    rasterizer && typeof rasterizer === "object" && typeof rasterizer.version === "string",
    "rasterizer metadata unavailable for UI atlas conversion",
  );

  const cssSource = await resolveSourceFile({
    designRoot: plan.designRoot,
    inventoryByPath: plan.inventoryByPath,
    fileRel: "focus/focus_selection_states_v1.1.css",
    cache: plan.sourceCache,
  });
  const tokenJson = buildTokenJson(cssSource.bytes.toString("utf8"), {
    bytes: cssSource.byteLength,
    sha256: cssSource.sha256,
  });
  const tokenBytes = Buffer.from(`${JSON.stringify(tokenJson, null, 2)}\n`, "utf8");

  const atlasOutputs = [];
  for (const atlas of plan.atlases) {
    const relative = `${ATLAS_OUTPUT_REL}/${atlas.name}.png`;
    const absolute = path.join(root, ...relative.split("/"));
    let pngBytes;
    if (checkMode) {
      try {
        pngBytes = await readFile(absolute);
      } catch (error) {
        throw new Error(
          `missing generated UI atlas ${relative}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const size = parsePngSize(pngBytes);
      assert(
        size[0] === atlas.width && size[1] === atlas.height,
        `atlas dimensions mismatch: ${relative} (${size.join("x")} != ${atlas.width}x${atlas.height})`,
      );
    } else {
      await mkdir(path.dirname(absolute), { recursive: true });
      pngBytes = await rasterizeAtlas({ atlas, edge });
      await writeFile(absolute, pngBytes);
    }
    atlasOutputs.push({
      name: atlas.name,
      bucket: atlas.bucket,
      file: relative,
      size: [atlas.width, atlas.height],
      bytes: pngBytes.byteLength,
      sha256: sha256(pngBytes),
      spriteCount: atlas.items.length,
      items: atlas.items,
    });
  }

  const tokenAbsolute = path.join(root, ...TOKEN_OUTPUT_REL.split("/"));
  if (checkMode) {
    let existingToken;
    try {
      existingToken = await readFile(tokenAbsolute);
    } catch (error) {
      throw new Error(
        `missing generated focus token JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    assert(
      existingToken.equals(tokenBytes),
      "focus token JSON is stale; run npm run assets:sync",
    );
  } else {
    await mkdir(path.dirname(tokenAbsolute), { recursive: true });
    await writeFile(tokenAbsolute, tokenBytes);
  }
  const tokenOutput = {
    file: TOKEN_OUTPUT_REL,
    bytes: tokenBytes.byteLength,
    sha256: sha256(tokenBytes),
    resourceId: "art:ui:tokens:focus_selection_states",
    schemaVersion: tokenJson.schemaVersion,
    version: tokenJson.version,
  };

  const expectedOutputPaths = new Set([
    ...atlasOutputs.map((atlas) => atlas.file),
    TOKEN_OUTPUT_REL,
  ]);
  if (checkMode) {
    const actualFiles = (
      await listFilesRecursive(path.join(root, "assets", "art", "ui-v13"))
    ).map((absolute) => toPosix(path.relative(root, absolute)));
    const unexpected = actualFiles.filter((file) => !expectedOutputPaths.has(file));
    const missing = [...expectedOutputPaths].filter((file) => !actualFiles.includes(file));
    assert(unexpected.length === 0, `unexpected files under assets/art/ui-v13: ${unexpected.join(", ")}`);
    assert(missing.length === 0, `missing files under assets/art/ui-v13: ${missing.join(", ")}`);
  }

  const runtimeAtlasMap = Object.fromEntries(
    atlasOutputs.map((atlas) => [
      atlas.name,
      {
        id: `art:atlas:${atlas.name}`,
        size: atlas.size,
        bytes: atlas.bytes,
        sha256: atlas.sha256,
      },
    ]),
  );

  const atlasIndexByName = new Map(
    atlasOutputs.map((atlas, index) => [atlas.name, index]),
  );
  const atlasNames = atlasOutputs.map((atlas) => atlas.name);
  const compactAssets = plan.assetPlans.map((assetPlan) => {
    const asset = assetPlan.asset;
    if (asset.runtime === "tokens") {
      return trimTrailingNulls([
        asset.id,
        asset.group,
        asset.anchor,
        asset.slice,
        [],
        tokenOutput.resourceId,
        null,
      ]);
    }
    return trimTrailingNulls([
      asset.id,
      asset.group,
      asset.anchor,
      asset.slice,
      assetPlan.variants.map((variant) => buildVariantTuple(variant, asset, atlasIndexByName)),
      null,
      asset.presets,
    ]);
  });

  const compactSupplements = plan.supplementPlans.map((assetPlan) => {
    const asset = assetPlan.asset;
    return trimTrailingNulls([
      asset.id,
      asset.group,
      asset.anchor,
      asset.slice,
      assetPlan.variants.map((variant) => buildVariantTuple(variant, asset, atlasIndexByName)),
      null,
      asset.presets,
    ]);
  });

  const atlasSizes = atlasOutputs.map((atlas) => atlas.size);
  const runtimeUi = {
    version: UI_V13_VERSION,
    atlasNames,
    atlasSizes,
    assets: compactAssets,
    supplements: compactSupplements,
  };

  const assetInfo = Object.fromEntries(
    plan.assetPlans.map((assetPlan) => {
      const runtimeRuntimeSources = new Set(
        assetPlan.runtimeSources.map((entry) => entry.file.path),
      );
      return [
        assetPlan.asset.id,
        {
          order: assetPlan.row.order,
          name: assetPlan.row.name,
          category: assetPlan.row.category,
          priority: assetPlan.row.priority,
          batch: assetPlan.row.batch,
          pages: assetPlan.row.pages,
          sourceFiles: assetPlan.matched.length,
          runtimeSourceFiles: runtimeRuntimeSources.size,
          sourceOnlyFiles: assetPlan.matched.length - runtimeRuntimeSources.size,
        },
      ];
    }),
  );
  assetInfo.glyph_card_frames_v1 = {
    order: null,
    name: "U2 字牌卡框适配（附录）",
    category: "附录/卡框",
    priority: "P0",
    batch: "P2-2 / U2 附录 / v1.0 只读",
    pages: UI_V13_SUPPLEMENTS[0].pages,
    sourceFiles: plan.supplementPlans[0].matched.length,
    runtimeSourceFiles: plan.supplementPlans[0].matched.length,
    sourceOnlyFiles: 0,
  };

  const uiManifest = {
    schemaVersion: 1,
    version: UI_V13_VERSION,
    source: {
      checklist: {
        file: UI_V13_CHECKLIST_FILE,
        bytes: plan.checklistBytes.byteLength,
        sha256: plan.checklistSha,
        rows: UI_V13_EXPECTED.checklistRows,
      },
      inventory: {
        file: UI_V13_DESIGN_MANIFEST_FILE,
        bytes: plan.inventoryBytes.byteLength,
        sha256: plan.inventorySha,
        files: plan.inventory.files.length,
      },
      mappedFiles: plan.matchedAllFiles.size,
      mappedBytes: plan.mappedBytes,
    },
    conversion: {
      rasterizer,
      atlasWidth: UI_V13_ATLAS.width,
      atlasMaxHeight: UI_V13_ATLAS.maxHeight,
      padding: UI_V13_ATLAS.padding,
      sliceOrder: SLICE_ORDER,
      outputRoot: UI_OUTPUT_REL,
      textPolicy: "remove-svg-text-elements",
      quantization: {
        encoder: "indexed PNG (color type 3, 8-bit palette, alpha tRNS)",
        maxColors: 256,
        reservedOpaqueFillColors: 24,
        quantizer: "scripts/ui-png-quantize.mjs median-cut + 8-pass Lloyd refinement",
      },
    },
    atlases: Object.fromEntries(
      atlasOutputs.map((atlas) => [
        atlas.name,
        {
          file: atlas.file,
          size: atlas.size,
          bytes: atlas.bytes,
          sha256: atlas.sha256,
          bucket: atlas.bucket,
          spriteCount: atlas.spriteCount,
        },
      ]),
    ),
    token: {
      file: tokenOutput.file,
      resourceId: tokenOutput.resourceId,
      bytes: tokenOutput.bytes,
      sha256: tokenOutput.sha256,
      version: tokenOutput.version,
    },
    assetInfo,
    atlasNames,
    atlasSizes,
    assets: compactAssets,
    supplements: compactSupplements,
  };
  const sourceOnlyReasons = [];
  const assetMapAssets = [];
  for (const assetPlan of plan.assetPlans) {
    const asset = assetPlan.asset;
    const runtimeSourcePaths = new Set(assetPlan.runtimeSources.map((entry) => entry.file.path));
    const variants = assetPlan.variants.map((variant) => ({
      id: `${asset.id}:${variant.key}`,
      key: variant.key,
      atlas: variant.atlas,
      rect: variant.rect,
      size: [variant.pixelWidth, variant.pixelHeight],
      logical: variant.logical,
      anchor: variant.anchor,
      scale: variant.scale,
      slice: variant.slice ?? null,
      runtimeMode: variant.runtimeMode,
      textPolicy: variant.textPolicy,
      source: {
        path: variant.source.path,
        kind: variant.source.kind,
        bytes: variant.source.bytes,
        sha256: variant.source.sha256,
        width: variant.source.width,
        height: variant.source.height,
        role: variant.source.runtimeRole,
      },
    }));
    const sourceOnly = assetPlan.matched
      .filter((file) => !runtimeSourcePaths.has(file.path))
      .map((file) => {
        let reason = "source retained on design side; no runtime bitmap needed";
        if (file.kind === "svg") {
          reason = "SVG source retained on design side; runtime PNG is provided or generated";
        }
        if (file.kind === "csv") {
          reason = "design reference table; not packaged into the game";
        }
        if (asset.id === "focus_selection_states" && file.kind === "svg") {
          reason = "design reference sheet for focus states; runtime uses JSON tokens";
        }
        sourceOnlyReasons.push({
          assetId: asset.id,
          path: file.path,
          bytes: file.bytes,
          sha256: file.sha256,
          reason,
        });
        return {
          path: file.path,
          kind: file.kind,
          bytes: file.bytes,
          sha256: file.sha256,
          reason,
        };
      });

    assetMapAssets.push({
      order: assetPlan.row.order,
      id: asset.id,
      name: assetPlan.row.name,
      category: assetPlan.row.category,
      priority: assetPlan.row.priority,
      batch: assetPlan.row.batch,
      group: asset.group,
      runtime: asset.runtime,
      pages: asset.pages,
      anchor: asset.anchor ?? [0, 0],
      slice: asset.slice,
      presets: asset.presets,
      mappedFiles: assetPlan.matched.length,
      mappedBytes: assetPlan.matched.reduce((total, file) => total + file.bytes, 0),
      runtimeSourceFiles: runtimeSourcePaths.size,
      sourceOnlyFiles: sourceOnly.length,
      variants,
      sourceOnly,
      ...(asset.runtime === "tokens"
        ? {
            resourceId: tokenOutput.resourceId,
            path: tokenOutput.file,
            tokenSchemaVersion: tokenJson.schemaVersion,
          }
        : {}),
    });
  }

  const assetMapSupplements = plan.supplementPlans.map((assetPlan) => ({
    id: assetPlan.asset.id,
    name: assetPlan.row.name,
    category: assetPlan.row.category,
    priority: assetPlan.row.priority,
    group: assetPlan.asset.group,
    runtime: assetPlan.asset.runtime,
    pages: assetPlan.asset.pages,
    anchor: assetPlan.asset.anchor ?? [0, 0],
    slice: assetPlan.asset.slice,
    presets: assetPlan.asset.presets,
    mappedFiles: assetPlan.matched.length,
    variants: assetPlan.variants.map((variant) => ({
      id: `${assetPlan.asset.id}:${variant.key}`,
      key: variant.key,
      atlas: variant.atlas,
      rect: variant.rect,
      size: [variant.pixelWidth, variant.pixelHeight],
      logical: variant.logical,
      anchor: variant.anchor,
      scale: variant.scale,
      slice: variant.slice ?? null,
      runtimeMode: variant.runtimeMode,
      textPolicy: variant.textPolicy,
      source: {
        path: variant.source.path,
        kind: variant.source.kind,
        bytes: variant.source.bytes,
        sha256: variant.source.sha256,
        width: variant.source.width,
        height: variant.source.height,
        role: variant.source.runtimeRole,
      },
    })),
  }));

  const assetMapJson = {
    schemaVersion: 1,
    issue: "JYKJ-176",
    version: UI_V13_VERSION,
    atlasParams: {
      width: UI_V13_ATLAS.width,
      maxHeight: UI_V13_ATLAS.maxHeight,
      padding: UI_V13_ATLAS.padding,
      sliceOrder: SLICE_ORDER,
    },
    anchors: {
      default: [0, 0],
      center: [0.5, 0.5],
      note: "anchor is relative to rendered logical bounds; null in runtime tuples means [0,0]",
    },
    atlases: atlasOutputs.map((atlas) => ({
      name: atlas.name,
      bucket: atlas.bucket,
      file: atlas.file,
      size: atlas.size,
      bytes: atlas.bytes,
      sha256: atlas.sha256,
      spriteCount: atlas.spriteCount,
    })),
    token: tokenOutput,
    assets: assetMapAssets,
    supplements: assetMapSupplements,
  };
  const sourceFiles = [];
  for (const [fileRel, entry] of [...plan.matchedAllFiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const resolved = await resolveSourceFile({
      designRoot: plan.designRoot,
      inventoryByPath: plan.inventoryByPath,
      fileRel,
      cache: plan.sourceCache,
    });
    const producingVariants = plan.allVariants.filter(
      (variant) => variant.source.path === fileRel,
    );
    let role = "source-only";
    let reason = "source retained on design side";
    if (producingVariants.length > 0) {
      role = producingVariants[0].source.runtimeRole;
      if (role === "runtime-png") {
        reason = "provided PNG packed into runtime atlas";
      } else if (role === "runtime-svg-derived") {
        reason = "SVG source rasterized to runtime PNG at 32 and 64";
      } else {
        reason = "SVG source rasterized to runtime PNG after removing text elements";
      }
    } else if (entry.assetId === "focus_selection_states" && resolved.kind === "css") {
      role = "runtime-tokens";
      reason = "CSS tokens converted to Canvas JSON";
    } else if (resolved.kind === "csv") {
      reason = "design reference table; not packaged";
    } else if (resolved.kind === "svg") {
      reason = entry.assetId === "focus_selection_states"
        ? "design reference sheet; runtime uses JSON tokens"
        : "SVG source retained on design side; PNG runtime asset exists";
    }
    sourceFiles.push({
      path: fileRel,
      assetId: entry.assetId,
      kind: resolved.kind,
      bytes: resolved.byteLength,
      sha256: resolved.sha256,
      role,
      reason,
      outputs: producingVariants.map((variant) => `${variant.assetId}:${variant.key}`),
    });
  }
  for (const supplementPlan of plan.supplementPlans) {
    for (const variant of supplementPlan.variants) {
      const resolved = await resolveSourceFile({
        designRoot: plan.designRoot,
        inventoryByPath: plan.inventoryByPath,
        fileRel: variant.source.path,
        cache: plan.sourceCache,
      });
      sourceFiles.push({
        path: resolved.path,
        assetId: supplementPlan.asset.id,
        kind: resolved.kind,
        bytes: resolved.byteLength,
        sha256: resolved.sha256,
        role: variant.source.runtimeRole,
        reason: "U2 read-only baseline SVG rasterized as an appendix runtime plate; source SVG not modified",
        outputs: [`${supplementPlan.asset.id}:${variant.key}`],
      });
    }
  }
  sourceFiles.sort((left, right) => left.path.localeCompare(right.path));

  const legacyFiles = new Set();
  const designFiles = await listDesignFiles(plan.designRoot);
  for (const legacyGlob of [
    "icons/icon_*_v1.svg",
    "icons/png/48/icon_*_v1_48.png",
    "icons/png/96/icon_*_v1_96.png",
  ]) {
    for (const fileRel of designFiles) {
      if (matchAny([legacyGlob], fileRel)) {
        legacyFiles.add(fileRel);
      }
    }
  }
  const uniqueLegacyFiles = [...legacyFiles].sort();

  const conversionManifest = {
    schemaVersion: 1,
    issue: "JYKJ-176",
    version: UI_V13_VERSION,
    designBaseline: {
      designRoot: UI_V13_DESIGN_ROOT,
      checklist: {
        file: UI_V13_CHECKLIST_FILE,
        bytes: plan.checklistBytes.byteLength,
        sha256: plan.checklistSha,
        rows: UI_V13_EXPECTED.checklistRows,
      },
      inventory: {
        file: UI_V13_DESIGN_MANIFEST_FILE,
        bytes: plan.inventoryBytes.byteLength,
        sha256: plan.inventorySha,
        files: plan.inventory.files.length,
      },
      mappedFiles: plan.matchedAllFiles.size,
      mappedBytes: plan.mappedBytes,
    },
    conversion: {
      rasterizer,
      atlasWidth: UI_V13_ATLAS.width,
      atlasMaxHeight: UI_V13_ATLAS.maxHeight,
      padding: UI_V13_ATLAS.padding,
      deviceScaleFactor: UI_V13_ATLAS.deviceScaleFactor,
      colorProfile: UI_V13_ATLAS.colorProfile,
      textPolicy: UI_V13_ATLAS.textPolicy,
      svgExport: "data-URL rasterization to transparent RGBA PNG via headless Chromium",
      pngCopy: "design-provided 1x/2x PNGs are placed 1:1 in the runtime atlas",
      pngEncoding: "indexed PNG (color type 3, 8-bit palette, alpha tRNS)",
      paletteMaxColors: 256,
      reservedOpaqueFillColors: 24,
      quantizer: "scripts/ui-png-quantize.mjs median-cut + 8-pass Lloyd refinement",
      sliceOrder: SLICE_ORDER,
      anchorSpace: "normalized to logical bounds",
    },
    summary: {
      checklistRows: UI_V13_EXPECTED.checklistRows,
      mappedFiles: plan.matchedAllFiles.size,
      mappedBytes: plan.mappedBytes,
      runtimeImageSources: UI_V13_EXPECTED.runtimeImageSources,
      runtimeImages: UI_V13_EXPECTED.runtimeImages,
      tokenAssets: UI_V13_EXPECTED.tokenAssets,
      sourceOnlyFiles: sourceFiles.filter(
        (file) => file.assetId !== "glyph_card_frames_v1" && file.role === "source-only",
      ).length,
      supplementImages: UI_V13_EXPECTED.supplementImages,
      atlasSprites: plan.allVariants.length,
      atlasCount: atlasOutputs.length,
      atlasBytes: atlasOutputs.reduce((total, atlas) => total + atlas.bytes, 0),
      tokenBytes: tokenBytes.byteLength,
      legacyIconFilesExcluded: uniqueLegacyFiles.length,
    },
    sourceFiles,
    atlases: atlasOutputs.map((atlas) => ({
      name: atlas.name,
      bucket: atlas.bucket,
      file: atlas.file,
      size: atlas.size,
      bytes: atlas.bytes,
      sha256: atlas.sha256,
      spriteCount: atlas.spriteCount,
    })),
    token: tokenOutput,
    exclusions: {
      sourceOnlyFiles: sourceOnlyReasons,
      legacyBaselineFiles: uniqueLegacyFiles.map((file) => ({
        path: file,
        reason: "v1.0 IMG-07 read-only baseline; not one of the 46 checklist rows and not packaged",
      })),
      designOnlyDirectories: [
        { path: "preview/", reason: "self-check HTML/screenshots; not needed in the game" },
        { path: "evidence/", reason: "design verification evidence; not needed in the game" },
        { path: "scripts/", reason: "design-side generation scripts; not needed in the game" },
      ],
      designOnlyRootDocuments: "README, delivery tables, self-check reports, ZIP archives and manifests at design root are not packaged",
    },
  };
  const csvHeaders = [
    "序号",
    "资产ID",
    "名称",
    "大类",
    "优先级",
    "来源批次",
    "运行形态",
    "变体数",
    "运行路径/图集坐标",
    "逻辑尺寸/缩放",
    "锚点",
    "九宫切片[L,T,R,B]/预设",
    "用途/页面",
    "映射源文件数",
    "运行化源文件数",
    "仅设计侧源文件数",
    "未纳入/差异说明",
  ];
  const csvRows = [];
  for (const asset of assetMapAssets) {
    const variants = asset.variants;
    const outputs = asset.path
      ? `${asset.path} (json)`
      : variants
          .map(
            (variant) =>
              `${variant.id}@${variant.atlas}(${variant.rect.join(",")})`,
          )
          .join("; ");
    const logicals = [...new Set(
      variants.map((variant) => `${variant.logical.join("x")}@${variant.scale}x`),
    )].join("; ");
    const slices = asset.slice || variants.some((variant) => variant.slice)
      ? JSON.stringify(
          asset.slice || Object.fromEntries(
            variants
              .filter((variant) => variant.slice)
              .map((variant) => [variant.id, variant.slice]),
          ),
        )
      : "-";
    const notes = [];
    if (asset.id === "glyph_business_12") {
      notes.push("设计侧仅提供白色 32/64 PNG；墨变体由 SVG 源额外导出 32/64 PNG");
    }
    if (asset.id === "nav_global") {
      notes.push("nav_global_v1.1.svg 实际 750×130（整栏 110 + 顶部预留 20）；未裁剪，保留源尺寸");
    }
    if (asset.id === "comp_battle_banner") {
      notes.push("comp_battle_banner_queue3.svg 实际 718×246（清单备注 718×232）；以设计源尺寸为准");
    }
    if (asset.id === "comp_dex_cell") {
      notes.push("设计逻辑尺寸 231.33×308.44，位图向上取整为 232×309");
    }
    if (asset.id === "comp_slot_card") {
      notes.push("实际 SVG 232×144/132、750×132；以设计源尺寸为准，完整保留外描边");
    }
    if (asset.id === "focus_selection_states") {
      notes.push("CSS/令牌不导位图，转为 Canvas JSON");
    }
    if (asset.id === "ico_equip_ui_extra") {
      notes.push("6 件已出图；清单中 2 件缺名占位未出图，不编造");
    }
    if (asset.id === "form_diagram_3") {
      notes.push("PNG 144×88/288×176 直接引入；SVG 与坐标 CSV 仅设计侧留档");
    }
    if (asset.id === "empty_state_icons") {
      notes.push("PNG 64/128 直接引入；5 张 SVG 源不进入游戏包");
    }
    if (notes.length === 0) {
      notes.push("运行化完成；SVG 源和清单/坐标表按需研发，不进入游戏包");
    }
    csvRows.push({
      序号: asset.order,
      资产ID: asset.id,
      名称: asset.name,
      大类: asset.category,
      优先级: asset.priority,
      来源批次: asset.batch,
      运行形态: asset.path ? "tokens-json" : "atlas-sprites",
      变体数: variants.length,
      "运行路径/图集坐标": outputs,
      "逻辑尺寸/缩放": logicals || "-",
      锚点: JSON.stringify(asset.anchor),
      "九宫切片[L,T,R,B]/预设": slices,
      "用途/页面": asset.pages,
      映射源文件数: asset.mappedFiles,
      运行化源文件数: asset.runtimeSourceFiles,
      仅设计侧源文件数: asset.sourceOnlyFiles,
      "未纳入/差异说明": notes.join("；"),
    });
  }
  for (const supplement of assetMapSupplements) {
    csvRows.push({
      序号: "附录-U2",
      资产ID: supplement.id,
      名称: supplement.name,
      大类: supplement.category,
      优先级: supplement.priority,
      来源批次: "P2-2 / U2 附录 / v1.0 只读",
      运行形态: "atlas-sprites",
      变体数: supplement.variants.length,
      "运行路径/图集坐标": supplement.variants
        .map((variant) => `${variant.id}@${variant.atlas}(${variant.rect.join(",")})`)
        .join("; "),
      "逻辑尺寸/缩放": "106x106@1x",
      锚点: JSON.stringify(supplement.anchor),
      "九宫切片[L,T,R,B]/预设": `${JSON.stringify(supplement.slice)}; presets(L,T,R,B)=${supplement.presets
        .map((preset) => `${preset[0]}x${preset[1]}:${preset.slice(2).join(",")}`)
        .join(" / ")}`,
      "用途/页面": supplement.pages,
      映射源文件数: supplement.mappedFiles,
      运行化源文件数: supplement.mappedFiles,
      仅设计侧源文件数: 0,
      "未纳入/差异说明": "不计入 46 条；按 JYKJ-176 明确要求纳入 106×106 基准及 128×144/84×106 九宫适配参数",
    });
  }
  const assetMapCsv = toCsv(csvHeaders, csvRows);

  const evidenceFiles = {
    [`${EVIDENCE_REL}/ui-v13-conversion-manifest.json`]: `${JSON.stringify(conversionManifest, null, 2)}\n`,
    [`${EVIDENCE_REL}/ui-v13-asset-map.json`]: `${JSON.stringify(assetMapJson, null, 2)}\n`,
    [`${EVIDENCE_REL}/ui-v13-asset-map.csv`]: assetMapCsv,
  };

  for (const [relative, content] of Object.entries(evidenceFiles)) {
    const absolute = path.join(root, ...relative.split("/"));
    if (checkMode) {
      let existing;
      try {
        existing = await readFile(absolute, "utf8");
      } catch (error) {
        throw new Error(
          `missing UI conversion evidence ${relative}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      assert(
        existing === content,
        `UI conversion evidence is stale: ${relative}; run npm run assets:sync`,
      );
    } else {
      await mkdir(path.dirname(absolute), { recursive: true });
      await writeFile(absolute, content, "utf8");
    }
  }

  const entries = [
    ...atlasOutputs.map((atlas) => ({
      id: `art:atlas:${atlas.name}`,
      kind: "image",
      category: "image",
      path: atlas.file,
      bytes: atlas.bytes,
      sha256: atlas.sha256,
      preload: false,
    })),
    {
      id: tokenOutput.resourceId,
      kind: "json",
      category: "config",
      path: tokenOutput.file,
      bytes: tokenOutput.bytes,
      sha256: tokenOutput.sha256,
      preload: false,
    },
  ];

  return {
    entries,
    runtimeAtlases: runtimeAtlasMap,
    runtimeUi,
    uiManifest,
    evidenceFiles,
    atlasOutputs,
    conversionManifest,
  };
}

export async function syncUiAssets({ root = MODULE_ROOT, designDir, checkMode = false } = {}) {
  if (!designDir) {
    throw new Error("designDir is required");
  }
  return syncUiAssetsInternal({
    root,
    designDir,
    checkMode,
  });
}

export {
  ATLAS_OUTPUT_REL,
  EVIDENCE_REL,
  SLICE_ORDER,
  TOKEN_OUTPUT_REL,
  UI_OUTPUT_REL,
};