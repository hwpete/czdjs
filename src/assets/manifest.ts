import type {
  ArtAtlasMeta,
  AudioEventMeta,
  MapManifestMeta,
  ResourceEntry,
  RuntimeResourceManifest,
  SpriteMeta,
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
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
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
      return manifest.art.atlases[name] ?? null;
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
  };
}

export { RUNTIME_RESOURCE_MANIFEST };
export type { SpriteMeta };
