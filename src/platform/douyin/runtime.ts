import type {
  PlatformShowOptions,
  PlatformSystemInfo,
  PlatformTouchEvent,
} from "../types.ts";

export type DouyinTouchHandler = (event: PlatformTouchEvent) => void;
export type DouyinShowHandler = (options: PlatformShowOptions) => void;
export type DouyinHideHandler = () => void;

export interface DouyinCanvasLike {
  width: number;
  height: number;
  getContext(contextType: "2d"): unknown;
}

export interface DouyinInnerAudioContextLike {
  src?: string;
  loop?: boolean;
  autoplay?: boolean;
  volume?: number;
  play?(): void;
  pause?(): void;
  stop?(): void;
  destroy?(): void;
  onError?(listener: (error: unknown) => void): void;
  offError?(listener: (error: unknown) => void): void;
}

export interface DouyinImageLike {
  src: string;
  width?: number;
  height?: number;
  onload?(listener: () => void): void;
  onerror?(listener: (error: unknown) => void): void;
}

export interface DouyinRuntime {
  createCanvas?(): DouyinCanvasLike;
  createImage?(): DouyinImageLike;
  getSystemInfoSync?(): PlatformSystemInfo;
  onTouchStart?(listener: DouyinTouchHandler): void;
  onTouchMove?(listener: DouyinTouchHandler): void;
  onTouchEnd?(listener: DouyinTouchHandler): void;
  onTouchCancel?(listener: DouyinTouchHandler): void;
  offTouchStart?(listener: DouyinTouchHandler): void;
  offTouchMove?(listener: DouyinTouchHandler): void;
  offTouchEnd?(listener: DouyinTouchHandler): void;
  offTouchCancel?(listener: DouyinTouchHandler): void;
  onShow?(listener: DouyinShowHandler): void;
  onHide?(listener: DouyinHideHandler): void;
  offShow?(listener: DouyinShowHandler): void;
  offHide?(listener: DouyinHideHandler): void;
  getStorageSync?(key: string): unknown;
  setStorageSync?(key: string, value: string): void;
  removeStorageSync?(key: string): void;
  createInnerAudioContext?(): DouyinInnerAudioContextLike;
  vibrateShort?(options?: { readonly type?: string }): void;
  vibrateLong?(): void;
}

export type DouyinRecord = Record<string, unknown>;

export function readGlobalDouyinRuntime(): DouyinRuntime | null {
  const scope = globalThis as unknown as { tt?: unknown };
  return scope.tt && typeof scope.tt === "object"
    ? (scope.tt as DouyinRuntime)
    : null;
}
