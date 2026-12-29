import type {
  ArtAtlasMeta,
  AudioEventMeta,
  MapManifestMeta,
  ResourceEntry,
  RuntimeResourceManifest,
  SpriteMeta,
  UiAssetFrame,
  UiAssetTuple,
  UiPointTuple,
  UiSliceTuple,
  UiSpriteFrame,
} from "./types.ts";
import { RUNTIME_RESOURCE_MANIFEST } from "./generated-manifest.ts";
import { sha256Hex } from "../core/replay/sha256.ts";

export const RESOURCE_MANIFEST_SCHEMA_VERSION = 2 as const;

export interface ManifestValidationOk {
  readonly ok: true;
}

export interface ManifestValidationFailure {
  readonly ok: false;
  readonly message: string;
}

export type ManifestValidation = ManifestValidationOk | ManifestValidationFailure;

export interface SpriteFrame {
  readonly id: string;
  readonly group: string;
  readonly label: string;
  readonly atlas: string;
  readonly atlasResourceId: string;
  readonly rect: readonly number[];
  readonly logical: readonly number[];
  readonly anchor: readonly number[];
  readonly size: readonly number[];
}

export interface ResourceCatalog {
  readonly manifest: RuntimeResourceManifest;
  getEntry(id: string): ResourceEntry | null;
  getEntryByPath(path: string): ResourceEntry | null;
  getEntries(kind: ResourceEntry["kind"]): readonly ResourceEntry[];
  getAtlas(name: string): ArtAtlasMeta | null;
  getSprite(id: string): SpriteFrame | null;
  getSprites(group?: string): readonly SpriteFrame[];
  getMap(): MapManifestMeta;
  getAudioEvent(eventName: string): AudioEventMeta | null;
  getAudioEvents(): readonly AudioEventMeta[];
  getUiAsset(id: string): UiAssetFrame | null;
  getUiSprite(id: string): UiSpriteFrame | null;
  getUiSprites(assetId?: string): readonly UiSpriteFrame[];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isUiPoint(value: unknown): value is UiPointTuple {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every(isFiniteNumber)
  );
}

function isUiSlice(value: unknown): value is UiSliceTuple {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((part) => Number.isInteger(part) && part >= 0)
  );
}

function validateUiSection(
  manifest: RuntimeResourceManifest,
): ManifestValidation {
  const ui = manifest.art.ui;
  if (ui === undefined) return { ok: true };
  const bad = (message: string): ManifestValidation => ({ ok: false, message });
  if (typeof ui !== "object" || !ui || !isNonEmptyString(ui.version)) {
    return bad("bad ui");
  }
  const names = ui.atlasNames;
  const sizes = ui.atlasSizes;
  if (
    !Array.isArray(names) ||
    names.length === 0 ||
    names.some((name) => !isNonEmptyString(name)) ||
    new Set(names).size !== names.length ||
    !Array.isArray(sizes) ||
    sizes.length !== names.length
  ) {
    return bad("bad ui atlases");
  }
  for (let index = 0; index < names.length; index += 1) {
    const size = sizes[index];
    if (
      !isUiPoint(size) ||
      !Number.isInteger(size[0]) ||
      !Number.isInteger(size[1]) ||
      size[0] <= 0 ||
      size[1] <= 0
    ) {
      return bad("bad ui atlas size");
    }
    const entry = manifest.entries.find((item) => item.id === `art:atlas:${names[index]}`);
    if (!entry || entry.kind !== "image") return bad("missing ui atlas");
  }
  if (!Array.isArray(ui.assets)) return bad("bad ui assets");
  const supplements = ui.supplements ?? [];
  if (!Array.isArray(supplements)) return bad("bad ui supplements");
  const ids = new Set<string>();
  for (const records of [ui.assets, supplements] as readonly UiAssetTuple[][]) {
    for (const record of records) {
      if (!Array.isArray(record) || record.length < 5) return bad("bad ui asset");
      const [id, group, anchor, slice, variants, resourceId] = record;
      if (!isNonEmptyString(id) || !isNonEmptyString(group) || ids.has(id)) {
        return bad("bad ui id");
      }
      ids.add(id);
      if (anchor != null && !isUiPoint(anchor)) return bad("bad ui anchor");
      if (slice != null && !isUiSlice(slice)) return bad("bad ui slice");
      if (!Array.isArray(variants)) return bad("bad ui variants");
      if (variants.length === 0) {
        const entry = manifest.entries.find((item) => item.id === resourceId);
        if (!resourceId || !entry || entry.kind !== "json") return bad("bad ui token");
      }
      const keys = new Set<string>();
      for (const variant of variants) {
        if (!Array.isArray(variant) || variant.length < 6) return bad("bad ui variant");
        const [key, atlasIndex, x, y, width, height, scaleValue, logicalValue, sliceValue] = variant;
        if (!isNonEmptyString(key) || keys.has(key)) return bad("bad ui key");
        keys.add(key);
        const size = Number.isInteger(atlasIndex) ? sizes[atlasIndex] : null;
        if (
          !size ||
          !Number.isInteger(x) ||
          !Number.isInteger(y) ||
          !Number.isInteger(width) ||
          !Number.isInteger(height) ||
          x < 0 ||
          y < 0 ||
          width <= 0 ||
          height <= 0 ||
          x + width > size[0] ||
          y + height > size[1]
        ) {
          return bad("bad ui rect");
        }
        const scale = scaleValue ?? 1;
        if (!isFiniteNumber(scale) || scale <= 0) return bad("bad ui scale");
        if (
          logicalValue != null &&
          (!isUiPoint(logicalValue) || logicalValue[0] <= 0 || logicalValue[1] <= 0)
        ) {
          return bad("bad ui logical");
        }
        const resolvedSlice = sliceValue ?? slice ?? null;
        if (
          resolvedSlice != null &&
          (!isUiSlice(resolvedSlice) ||
            resolvedSlice[0] + resolvedSlice[2] >= width ||
            resolvedSlice[1] + resolvedSlice[3] >= height)
        ) {
          return bad("bad ui slice");
        }
      }
    }
  }
  return { ok: true };
}

export function computeEntriesDigest(
  entries: readonly Pick<ResourceEntry, "id" | "path" | "bytes" | "sha256">[],
): string {
  return sha256Hex(JSON.stringify(entries));
}

export function validateResourceManifest(
  manifest: RuntimeResourceManifest,
): ManifestValidation {
  if (
    !manifest ||
    typeof manifest !== "object" ||
    manifest.schemaVersion !== RESOURCE_MANIFEST_SCHEMA_VERSION
  ) {
    return { ok: false, message: "resource manifest schemaVersion must be 2" };
  }
  if (!isNonEmptyString(manifest.assetRevision)) {
    return { ok: false, message: "resource manifest assetRevision is missing" };
  }
  if (!Array.isArray(manifest.entries) || manifest.entries.length === 0) {
    return { ok: false, message: "resource manifest entries must not be empty" };
  }

  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const entry of manifest.entries) {
    if (!isNonEmptyString(entry.id)) {
      return { ok: false, message: "resource manifest entry id is missing" };
    }
    if (ids.has(entry.id)) {
      return { ok: false, message: `duplicate resource id: ${entry.id}` };
    }
    ids.add(entry.id);
    if (!isNonEmptyString(entry.path)) {
      return { ok: false, message: `resource path is missing: ${entry.id}` };
    }
    if (
      !entry.path.startsWith("assets/") ||
      entry.path.includes("\\") ||
      entry.path.split("/").includes("..")
    ) {
      return {
        ok: false,
        message: `resource path must stay under assets/: ${entry.path}`,
      };
    }
    if (paths.has(entry.path)) {
      return { ok: false, message: `duplicate resource path: ${entry.path}` };
    }
    paths.add(entry.path);
    if (
      !["image", "audio", "map-data", "json"].includes(entry.kind)
    ) {
      return {
        ok: false,
        message: `unsupported resource kind: ${entry.kind}`,
      };
    }
    if (!Number.isInteger(entry.bytes) || entry.bytes < 0) {
      return {
        ok: false,
        message: `invalid resource byte size: ${entry.id}`,
      };
    }
    if (!isSha256(entry.sha256)) {
      return {
        ok: false,
        message: `invalid resource sha256: ${entry.id}`,
      };
    }
    if (entry.preload !== undefined && typeof entry.preload !== "boolean") {
      return {
        ok: false,
        message: `invalid resource preload flag: ${entry.id}`,
      };
    }
  }

  const art = manifest.art;
  if (!art || typeof art !== "object") {
    return { ok: false, message: "resource manifest art section is missing" };
  }
  if (!paths.has(art.manifestPath)) {
    return {
      ok: false,
      message: `art manifest is not in the package entries: ${art.manifestPath}`,
    };
  }
  const atlasNames = new Set(Object.keys(art.atlases ?? {}));
  for (const [name, atlas] of Object.entries(art.atlases ?? {})) {
    if (!ids.has(atlas.id)) {
      return {
        ok: false,
        message: `atlas resource is not declared: ${name}`,
      };
    }
    if (!Array.isArray(atlas.size) || atlas.size.length !== 2) {
      return { ok: false, message: `atlas size is invalid: ${name}` };
    }
  }
  const spriteIds = new Set<string>();
  for (const sprite of art.sprites ?? []) {
    if (!isNonEmptyString(sprite.id) || spriteIds.has(sprite.id)) {
      return {
        ok: false,
        message: `invalid or duplicate sprite id: ${String(sprite.id)}`,
      };
    }
    spriteIds.add(sprite.id);
    if (!atlasNames.has(sprite.atlas)) {
      return {
        ok: false,
        message: `sprite ${sprite.id} references unknown atlas ${sprite.atlas}`,
      };
    }
    if (!Array.isArray(sprite.rect) || sprite.rect.length !== 4) {
      return {
        ok: false,
        message: `sprite ${sprite.id} has invalid rect`,
      };
    }
    if (!Array.isArray(sprite.logical) || sprite.logical.length !== 2) {
      return {
        ok: false,
        message: `sprite ${sprite.id} has invalid logical size`,
      };
    }
    if (!Array.isArray(sprite.anchor) || sprite.anchor.length !== 2) {
      return {
        ok: false,
        message: `sprite ${sprite.id} has invalid anchor`,
      };
    }
  }

  const uiValidation = validateUiSection(manifest);
  if (!uiValidation.ok) {
    return uiValidation;
  }

  const map = manifest.map;
  if (!map || typeof map !== "object") {
    return { ok: false, message: "resource manifest map section is missing" };
  }
  if (!isNonEmptyString(map.id) || !ids.has(map.id)) {
    return { ok: false, message: `map data resource is not declared: ${String(map.id)}` };
  }
  if (!paths.has(map.manifestPath)) {
    return {
      ok: false,
      message: `map manifest is not in the package entries: ${map.manifestPath}`,
    };
  }
  if (!Array.isArray(map.layersBackToFront) || map.layersBackToFront.length === 0) {
    return { ok: false, message: "map layers must not be empty" };
  }
  for (const layer of map.layersBackToFront) {
    if (!ids.has(layer.id)) {
      return {
        ok: false,
        message: `map layer resource is not declared: ${layer.id}`,
      };
    }
  }
  if (
    !Array.isArray(map.hexAlignment.cell00CenterPx) ||
    map.hexAlignment.cell00CenterPx.length !== 2
  ) {
    return { ok: false, message: "map hexAlignment is invalid" };
  }

  const audio = manifest.audio;
  if (!audio || typeof audio !== "object" || !Array.isArray(audio.events)) {
    return { ok: false, message: "resource manifest audio section is missing" };
  }
  const eventNames = new Set<string>();
  for (const event of audio.events) {
    if (!isNonEmptyString(event.event) || eventNames.has(event.event)) {
      return {
        ok: false,
        message: `invalid or duplicate audio event: ${String(event.event)}`,
      };
    }
    eventNames.add(event.event);
    if (!ids.has(event.resourceId)) {
      return {
        ok: false,
        message: `audio event ${event.event} references unknown resource ${event.resourceId}`,
      };
    }
    if (event.bus !== "music" && event.bus !== "sfx") {
      return {
        ok: false,
        message: `audio event ${event.event} has invalid bus`,
      };
    }
  }

  return { ok: true };
}

export function createResourceCatalog(
  manifest: RuntimeResourceManifest = RUNTIME_RESOURCE_MANIFEST,
): ResourceCatalog {
  const validation = validateResourceManifest(manifest);
  if (!validation.ok) {
    throw new Error(`invalid resource manifest: ${validation.message}`);
  }
  const entriesById = new Map<string, ResourceEntry>();
  const entriesByPath = new Map<string, ResourceEntry>();
  for (const entry of manifest.entries) {
    entriesById.set(entry.id, entry);
    entriesByPath.set(entry.path, entry);
  }
  const spritesById = new Map<string, SpriteFrame>();
  for (const sprite of manifest.art.sprites) {
    const atlas = manifest.art.atlases[sprite.atlas];
    spritesById.set(sprite.id, {
      id: sprite.id,
      group: sprite.group,
      label: sprite.label,
      atlas: sprite.atlas,
      atlasResourceId: atlas.id,
      rect: sprite.rect,
      logical: sprite.logical,
      anchor: sprite.anchor,
      size: sprite.size,
    });
  }
  const audioByEvent = new Map<string, AudioEventMeta>();
  for (const event of manifest.audio.events) {
    audioByEvent.set(event.event, event);
  }

  const uiAssetsById = new Map<string, UiAssetFrame>();
  const uiSpritesById = new Map<string, UiSpriteFrame>();
  const uiAtlasNames = manifest.art.ui?.atlasNames ?? [];
  const uiAtlasSizes = manifest.art.ui?.atlasSizes ?? [];
  const uiAtlasMap = new Map<string, ArtAtlasMeta>();
  for (let index = 0; index < uiAtlasNames.length; index += 1) {
    const name = uiAtlasNames[index];
    const entry = entriesById.get(`art:atlas:${name}`);
    if (entry) {
      uiAtlasMap.set(name, {
        id: entry.id,
        size: uiAtlasSizes[index],
        bytes: entry.bytes,
        sha256: entry.sha256,
      });
    }
  }
  const allUiRecords = [
    ...(manifest.art.ui?.assets ?? []),
    ...(manifest.art.ui?.supplements ?? []),
  ];
  for (const record of allUiRecords) {
    const [assetId, group, anchorValue, sliceValue, variantTuples, resourceId, presetsValue] = record;
    const anchorList: UiPointTuple = anchorValue ?? [0, 0];
    const assetSlice: UiSliceTuple | null = sliceValue ?? null;
    const sprites: UiSpriteFrame[] = [];
    for (const variant of variantTuples) {
      const [key, atlasIndex, x, y, width, height, scaleValue, logicalValue, sliceValueOverride] = variant;
      const scale = scaleValue ?? 1;
      const atlasName = uiAtlasNames[atlasIndex];
      const logical: UiPointTuple = logicalValue ?? [width / scale, height / scale];
      const slice: UiSliceTuple | null = sliceValueOverride ?? assetSlice;
      const sprite: UiSpriteFrame = {
        id: `${assetId}:${key}`,
        assetId,
        key,
        group,
        atlas: atlasName,
        atlasResourceId: `art:atlas:${atlasName}`,
        rect: [x, y, width, height],
        size: [width, height],
        logical,
        anchor: anchorList,
        scale,
        slice,
      };
      sprites.push(sprite);
      uiSpritesById.set(sprite.id, sprite);
    }
    uiAssetsById.set(assetId, {
      id: assetId,
      group,
      anchor: anchorList,
      slice: assetSlice,
      presets: presetsValue ?? [],
      resourceId: resourceId ?? null,
      sprites,
    });
  }

  return {
    manifest,
    getEntry(id) {
      return entriesById.get(id) ?? null;
    },
    getEntryByPath(path) {
      return entriesByPath.get(path) ?? null;
    },
    getEntries(kind) {
      return manifest.entries.filter((entry) => entry.kind === kind);
    },
    getAtlas(name) {
      return manifest.art.atlases[name] ?? uiAtlasMap.get(name) ?? null;
    },
    getSprite(id) {
      return spritesById.get(id) ?? null;
    },
    getSprites(group) {
      const frames = [...spritesById.values()];
      return group
        ? frames.filter((frame) => frame.group === group)
        : frames;
    },
    getMap() {
      return manifest.map;
    },
    getAudioEvent(eventName) {
      return audioByEvent.get(eventName) ?? null;
    },
    getAudioEvents() {
      return manifest.audio.events;
    },
    getUiAsset(id) {
      return uiAssetsById.get(id) ?? null;
    },
    getUiSprite(id) {
      const direct = uiSpritesById.get(id);
      if (direct) {
        return direct;
      }
      if (!id.includes(":")) {
        const asset = uiAssetsById.get(id);
        if (asset && asset.sprites.length === 1) {
          return asset.sprites[0];
        }
      }
      return null;
    },
    getUiSprites(assetId) {
      if (assetId) {
        return [...(uiAssetsById.get(assetId)?.sprites ?? [])];
      }
      return [...uiSpritesById.values()];
    },
  };
}

export { RUNTIME_RESOURCE_MANIFEST };
export type { SpriteMeta };
