export {
  createDouyinResourceHost,
} from "../platform/douyin/resources.ts";
export {
  createLocalResourceHost,
} from "../platform/local/resources.ts";
export type { LocalResourceHost } from "../platform/local/resources.ts";
export {
  createAudioService,
} from "./audio.ts";
export type {
  AudioNotice,
  AudioPlayResult,
  AudioService,
  AudioServiceOptions,
  AudioServiceState,
  AudioSettings,
  AudioSkipReason,
} from "./audio.ts";
export {
  bytesToHex,
  createResourceLoader,
  verifyResourceBytes,
} from "./loader.ts";
export type {
  ResourceFailure,
  ResourceLoadResult,
  ResourceLoadSummary,
  ResourceLoader,
  ResourceLoaderOptions,
  ResourceSuccess,
} from "./loader.ts";
export {
  computeEntriesDigest,
  createResourceCatalog,
  RESOURCE_MANIFEST_SCHEMA_VERSION,
  RUNTIME_RESOURCE_MANIFEST,
  validateResourceManifest,
} from "./manifest.ts";
export type {
  ManifestValidation,
  ResourceCatalog,
  SpriteFrame,
} from "./manifest.ts";
export {
  createVibrationService,
  VIBRATION_CUES,
} from "./vibration.ts";
export type {
  VibrationCue,
  VibrationService,
  VibrationServiceOptions,
  VibrationServiceState,
} from "./vibration.ts";
export type {
  ArtAtlasMeta,
  ArtUiMeta,
  AudioBus,
  AudioEventMeta,
  AudioManifestMeta,
  LoadedImage,
  MapHexAlignment,
  MapLayerMeta,
  MapManifestMeta,
  ResourceEntry,
  ResourceErrorCode,
  ResourceHost,
  ResourceKind,
  RuntimeResourceManifest,
  SpriteMeta,
  UiAssetFrame,
  UiAssetTuple,
  UiNineSlicePresetTuple,
  UiPointTuple,
  UiSliceTuple,
  UiSpriteFrame,
  UiVariantTuple,
} from "./types.ts";
