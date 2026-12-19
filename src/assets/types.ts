import type { PlatformResult } from "../platform/types.ts";

export type ResourceKind = "image" | "audio" | "map-data" | "json";

export interface ResourceEntry {
  readonly id: string;
  readonly kind: ResourceKind;
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface ArtAtlasMeta {
  readonly id: string;
  readonly size: readonly number[];
  readonly bytes: number;
  readonly sha256: string;
}

export interface SpriteMeta {
  readonly id: string;
  readonly group: string;
  readonly label: string;
  readonly atlas: string;
  readonly rect: readonly number[];
  readonly logical: readonly number[];
  readonly anchor: readonly number[];
  readonly size: readonly number[];
}

export interface MapLayerMeta {
  readonly id: string;
  readonly file: string;
  readonly path: string;
}

export interface MapHexAlignment {
  readonly layout: string;
  readonly columns: number;
  readonly rows: number;
  readonly radiusPx: number;
  readonly cell00CenterPx: readonly number[];
  readonly columnStepPx: number;
  readonly rowStepPx: number;
  readonly oddRowShiftPx: number;
}

export interface MapManifestMeta {
  readonly id: string;
  readonly assetId: string;
  readonly manifestPath: string;
  readonly dataPath: string;
  readonly viewportPx: readonly number[];
  readonly imageTopLeftPx: readonly number[];
  readonly layersBackToFront: readonly MapLayerMeta[];
  readonly hexAlignment: MapHexAlignment;
  readonly data: unknown;
}

export type AudioBus = "music" | "sfx";

export interface AudioEventMeta {
  readonly id: string;
  readonly event: string;
  readonly category: string;
  readonly bus: AudioBus;
  readonly loop: boolean;
  readonly priority: number;
  readonly durationMs: number;
  readonly maxInstances: number;
  readonly dedupeMs: number;
  readonly preempt: boolean;
  readonly trigger: string;
  readonly resourceId: string;
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface AudioBusContractMeta {
  readonly music: Readonly<Record<string, unknown>>;
  readonly sfx: Readonly<Record<string, unknown>>;
  readonly rules: readonly string[];
}

export interface AudioManifestMeta {
  readonly version: string;
  readonly busContract: AudioBusContractMeta;
  readonly busGainRecommendation: Readonly<Record<string, unknown>>;
  readonly events: readonly AudioEventMeta[];
}

export interface RuntimeResourceManifest {
  readonly schemaVersion: 2;
  readonly assetRevision: string;
  readonly entries: readonly ResourceEntry[];
  readonly art: {
    readonly manifestPath: string;
    readonly version: string;
    readonly baseDesignVersion: string;
    readonly anchorSpace: string;
    readonly atlases: Readonly<Record<string, ArtAtlasMeta>>;
    readonly sprites: readonly SpriteMeta[];
  };
  readonly map: MapManifestMeta;
  readonly audio: AudioManifestMeta;
}

export interface LoadedImage {
  readonly path: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ResourceHost {
  loadImage(path: string): Promise<PlatformResult<LoadedImage>>;
  readBytes?(path: string): PlatformResult<Uint8Array>;
}

export type ResourceErrorCode =
  | "missing_resource"
  | "checksum_mismatch"
  | "size_mismatch"
  | "load_failed"
  | "unsupported_kind";
