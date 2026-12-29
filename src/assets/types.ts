import type { PlatformResult } from "../platform/types.ts";

export type ResourceKind = "image" | "audio" | "map-data" | "json";

export interface ResourceEntry {
  readonly id: string;
  readonly kind: ResourceKind;
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly preload?: boolean;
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

export type UiPointTuple = readonly [number, number];
export type UiSliceTuple = readonly [number, number, number, number];

export type UiVariantTuple = readonly [
  key: string,
  atlasIndex: number,
  x: number,
  y: number,
  width: number,
  height: number,
  scale?: number,
  logical?: UiPointTuple | null,
  slice?: UiSliceTuple | null,
];

export type UiNineSlicePresetTuple = readonly [
  width: number,
  height: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
];

export type UiAssetTuple = readonly [
  id: string,
  group: string,
  anchor: UiPointTuple | null,
  slice: UiSliceTuple | null,
  variants: readonly UiVariantTuple[],
  resourceId?: string | null,
  presets?: readonly UiNineSlicePresetTuple[] | null,
];

export interface ArtUiMeta {
  readonly version: string;
  readonly atlasNames: readonly string[];
  readonly atlasSizes: readonly UiPointTuple[];
  readonly assets: readonly UiAssetTuple[];
  readonly supplements?: readonly UiAssetTuple[];
}

export interface UiSpriteFrame {
  readonly id: string;
  readonly assetId: string;
  readonly key: string;
  readonly group: string;
  readonly atlas: string;
  readonly atlasResourceId: string;
  readonly rect: readonly number[];
  readonly size: UiPointTuple;
  readonly logical: UiPointTuple;
  readonly anchor: UiPointTuple;
  readonly scale: number;
  readonly slice: UiSliceTuple | null;
}

export interface UiAssetFrame {
  readonly id: string;
  readonly group: string;
  readonly anchor: UiPointTuple;
  readonly slice: UiSliceTuple | null;
  readonly presets: readonly UiNineSlicePresetTuple[];
  readonly resourceId: string | null;
  readonly sprites: readonly UiSpriteFrame[];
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
    readonly ui?: ArtUiMeta;
  };
  readonly map: MapManifestMeta;
  readonly audio: AudioManifestMeta;
}

export interface LoadedImage {
  readonly path: string;
  readonly width?: number;
  readonly height?: number;
  readonly source?: unknown;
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
