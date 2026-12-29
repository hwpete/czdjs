import { sha256Hex } from "../core/replay/sha256.ts";
import type { ResourceCatalog } from "./manifest.ts";
import type {
  AudioEventMeta,
  LoadedImage,
  MapManifestMeta,
  ResourceEntry,
  ResourceErrorCode,
  ResourceHost,
} from "./types.ts";

export interface ResourceFailure {
  readonly ok: false;
  readonly code: ResourceErrorCode;
  readonly id: string;
  readonly path: string | null;
  readonly message: string;
}

export interface ResourceSuccess<T> {
  readonly ok: true;
  readonly id: string;
  readonly kind: ResourceEntry["kind"];
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly value: T;
}

export type ResourceLoadResult<T = unknown> =
  | ResourceSuccess<T>
  | ResourceFailure;

export interface ResourceLoadSummary {
  readonly total: number;
  readonly loaded: readonly string[];
  readonly failed: readonly ResourceFailure[];
}

export interface ResourceLoaderOptions {
  readonly catalog: ResourceCatalog;
  readonly host: ResourceHost;
  readonly verifyDigest?: boolean;
}

export interface ResourceLoader {
  readonly catalog: ResourceCatalog;
  readonly host: ResourceHost;
  load(id: string): Promise<ResourceLoadResult>;
  loadAll(): Promise<ResourceLoadSummary>;
  getFailure(id: string): ResourceFailure | null;
  getFailures(): readonly ResourceFailure[];
  getData<T = unknown>(id: string): T | null;
  clear(): void;
}

export function bytesToHex(bytes: Uint8Array): string {
  let output = "";
  for (const byte of bytes) {
    output += byte.toString(16).padStart(2, "0");
  }
  return output;
}

type ResourceMeta = Pick<
  ResourceEntry,
  "id" | "kind" | "path" | "bytes" | "sha256"
>;

export function verifyResourceBytes(
  entry: ResourceMeta,
  bytes: Uint8Array,
): ResourceLoadResult<Uint8Array> {
  if (bytes.byteLength !== entry.bytes) {
    return {
      ok: false,
      code: "size_mismatch",
      id: entry.id,
      path: entry.path,
      message: `resource size mismatch: ${entry.path} (${bytes.byteLength} != ${entry.bytes})`,
    };
  }
  const digest = sha256Hex(bytes);
  if (digest !== entry.sha256) {
    return {
      ok: false,
      code: "checksum_mismatch",
      id: entry.id,
      path: entry.path,
      message: `resource sha256 mismatch: ${entry.path}`,
    };
  }
  return success(entry, bytes);
}

function success<T>(entry: ResourceMeta, value: T): ResourceSuccess<T> {
  return {
    ok: true,
    id: entry.id,
    kind: entry.kind,
    path: entry.path,
    bytes: entry.bytes,
    sha256: entry.sha256,
    value,
  };
}

function failure(
  code: ResourceErrorCode,
  entry: Pick<ResourceEntry, "id" | "path"> | null,
  id: string,
  message: string,
): ResourceFailure {
  return {
    ok: false,
    code,
    id,
    path: entry?.path ?? null,
    message,
  };
}

export function createResourceLoader(
  options: ResourceLoaderOptions,
): ResourceLoader {
  const { catalog, host } = options;
  const verifyDigest = options.verifyDigest ?? true;
  const loaded = new Map<string, ResourceLoadResult>();
  const failures = new Map<string, ResourceFailure>();

  const readVerified = (
    entry: ResourceEntry,
  ): { readonly ok: true } | ResourceFailure => {
    if (!host.readBytes) {
      return { ok: true };
    }
    const read = host.readBytes(entry.path);
    if (!read.ok) {
      return failure(
        "load_failed",
        entry,
        entry.id,
        `cannot read resource ${entry.path}: ${read.message}`,
      );
    }
    if (verifyDigest) {
      const verified = verifyResourceBytes(entry, read.value);
      if (!verified.ok) {
        return verified;
      }
    }
    return { ok: true };
  };

  const load = async (id: string): Promise<ResourceLoadResult> => {
    const cached = loaded.get(id);
    if (cached) {
      return cached;
    }
    const entry = catalog.getEntry(id);
    if (!entry) {
      const missing = failure(
        "missing_resource",
        null,
        id,
        `resource is not declared in manifest: ${id}`,
      );
      failures.set(id, missing);
      return missing;
    }

    const read = readVerified(entry);
    if (!read.ok) {
      failures.set(id, read);
      return read;
    }

    if (entry.kind === "image") {
      const imageResult = await host.loadImage(entry.path);
      if (!imageResult.ok) {
        const failed = failure(
          "load_failed",
          entry,
          id,
          `image load failed for ${entry.path}: ${imageResult.message}`,
        );
        failures.set(id, failed);
        return failed;
      }
      const value: LoadedImage = imageResult.value;
      const result = success(entry, value);
      loaded.set(id, result);
      return result;
    }

    if (entry.kind === "map-data") {
      if (catalog.getMap().id !== entry.id) {
        const failed = failure(
          "unsupported_kind",
          entry,
          id,
          `map data resource is not bound to the generated map: ${entry.id}`,
        );
        failures.set(id, failed);
        return failed;
      }
      const result = success(entry, catalog.getMap());
      loaded.set(id, result);
      return result;
    }

    if (entry.kind === "audio") {
      const event = catalog
        .getAudioEvents()
        .find((candidate) => candidate.resourceId === entry.id);
      const result = success<AudioEventMeta | ResourceEntry>(
        entry,
        event ?? entry,
      );
      loaded.set(id, result);
      return result;
    }

    const result = success(entry, entry);
    loaded.set(id, result);
    return result;
  };

  return {
    catalog,
    host,
    load,
    async loadAll() {
      const loadedIds: string[] = [];
      const failed: ResourceFailure[] = [];
      let total = 0;
      for (const entry of catalog.manifest.entries) {
        if (entry.preload === false) {
          continue;
        }
        total += 1;
        const result = await load(entry.id);
        if (result.ok) {
          loadedIds.push(entry.id);
        } else {
          failed.push(result);
        }
      }
      return { total, loaded: loadedIds, failed };
    },
    getFailure(id) {
      return failures.get(id) ?? null;
    },
    getFailures() {
      return [...failures.values()];
    },
    getData<T = unknown>(id: string): T | null {
      const result = loaded.get(id);
      if (!result || !result.ok) {
        return null;
      }
      return result.value as T;
    },
    clear() {
      loaded.clear();
      failures.clear();
    },
  };
}

export type { MapManifestMeta };
