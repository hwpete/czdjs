export type PlatformFailureCode =
  | "cancelled"
  | "timeout"
  | "failed"
  | "unavailable"
  | "no_permission";

export interface PlatformSuccess<T> {
  readonly ok: true;
  readonly value: T;
}

export interface PlatformFailure {
  readonly ok: false;
  readonly code: PlatformFailureCode;
  readonly message: string;
}

export type PlatformResult<T> = PlatformSuccess<T> | PlatformFailure;

export function ok<T>(value: T): PlatformSuccess<T> {
  return { ok: true, value };
}

export function fail(
  code: PlatformFailureCode,
  message: string,
): PlatformFailure {
  return { ok: false, code, message };
}

export interface PlatformSubscription {
  dispose(): void;
}

export interface PlatformSafeArea {
  readonly left?: number;
  readonly right?: number;
  readonly top?: number;
  readonly bottom?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface PlatformDeviceScore {
  readonly cpu?: number;
  readonly gpu?: number;
  readonly memory?: number;
  readonly overall?: number;
}

export interface PlatformCapsuleRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

export interface PlatformSystemInfo {
  readonly system?: string;
  readonly platform?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly version?: string;
  readonly SDKVersion?: string;
  readonly appName?: string;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly windowWidth?: number;
  readonly windowHeight?: number;
  readonly pixelRatio?: number;
  readonly statusBarHeight?: number;
  readonly deviceOrientation?: string;
  readonly safeArea?: PlatformSafeArea;
  readonly capsule?: PlatformCapsuleRect;
  readonly deviceScore?: number | PlatformDeviceScore;
}

export interface PlatformCanvas2DContext {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  font: string;
  textAlign: "left" | "center" | "right";
  textBaseline: "top" | "middle" | "bottom";
  setTransform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void;
  save(): void;
  restore(): void;
  translate?(x: number, y: number): void;
  scale?(x: number, y: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  rect?(x: number, y: number, width: number, height: number): void;
  clip?(): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
  ): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  drawImage?(
    image: unknown,
    sourceX: number,
    sourceY: number,
    sourceWidth: number,
    sourceHeight: number,
    destinationX: number,
    destinationY: number,
    destinationWidth: number,
    destinationHeight: number,
  ): void;
}

export interface PlatformCanvas {
  width: number;
  height: number;
  getContext(contextType: "2d"): PlatformCanvas2DContext | null;
}

export interface PlatformCanvasApi {
  getSystemInfo(): PlatformResult<PlatformSystemInfo>;
  createCanvas(): PlatformResult<PlatformCanvas>;
}

export type PlatformTouchPhase = "start" | "move" | "end" | "cancel";

export interface PlatformTouchPoint {
  readonly identifier?: number;
  readonly screenX?: number;
  readonly screenY?: number;
}

export interface PlatformTouchEvent {
  readonly touches?: readonly PlatformTouchPoint[];
  readonly changedTouches?: readonly PlatformTouchPoint[];
  readonly timeStamp?: number;
}

export interface PlatformInputApi {
  onTouch(
    listener: (phase: PlatformTouchPhase, event: PlatformTouchEvent) => void,
  ): PlatformResult<PlatformSubscription>;
}

export interface PlatformShowOptions {
  readonly scene?: string | number;
  readonly showFrom?: string | number;
  readonly launch_from?: string;
  readonly location?: string;
}

export interface PlatformLifecycleApi {
  onShow(
    listener: (options: PlatformShowOptions) => void,
  ): PlatformResult<PlatformSubscription>;
  onHide(listener: () => void): PlatformResult<PlatformSubscription>;
  onBack(listener: () => void): PlatformResult<PlatformSubscription>;
  exitMiniProgram(): PlatformResult<void>;
}

export interface PlatformUserProfile {
  readonly nickName: string;
  readonly avatarUrl: string;
}

export interface PlatformProfileApi {
  getUserProfile(): Promise<PlatformResult<PlatformUserProfile>>;
}

export type PlatformRealNameStatus = "certified" | "uncertified";

export interface PlatformComplianceApi {
  getRealNameStatus(): Promise<PlatformResult<PlatformRealNameStatus>>;
  requestRealNameAuth(): Promise<PlatformResult<void>>;
}

export interface PlatformStorageApi {
  getItem(key: string): PlatformResult<string | null>;
  setItem(key: string, value: string): PlatformResult<void>;
  removeItem(key: string): PlatformResult<void>;
}

export interface PlatformAudioOptions {
  readonly src?: string;
  readonly loop?: boolean;
  readonly autoplay?: boolean;
  readonly volume?: number;
}

export interface PlatformAudioError {
  readonly code: number | null;
  readonly message: string;
}

export interface PlatformAudioHandle {
  play(): PlatformResult<void>;
  pause(): PlatformResult<void>;
  stop(): PlatformResult<void>;
  destroy(): void;
  onError(
    listener: (error: PlatformAudioError) => void,
  ): PlatformResult<PlatformSubscription>;
}

export interface PlatformAudioApi {
  createAudio(
    options?: PlatformAudioOptions,
  ): PlatformResult<PlatformAudioHandle>;
}

export type PlatformVibrationStrength = "light" | "medium" | "heavy";

export interface PlatformVibrationApi {
  vibrateShort(
    strength?: PlatformVibrationStrength,
  ): PlatformResult<void>;
  vibrateLong(): PlatformResult<void>;
}

export interface PlatformShowKeyboardOptions {
  readonly defaultValue: string;
  readonly maxLength: number;
  readonly multiple?: boolean;
  readonly confirmHold?: boolean;
  readonly confirmType?: "done" | "next" | "search" | "go" | "send";
}

export interface PlatformKeyboardEvent {
  readonly value?: string;
}

export type PlatformKeyboardListener = (event: PlatformKeyboardEvent) => void;

export interface PlatformKeyboardApi {
  show(options: PlatformShowKeyboardOptions): Promise<PlatformResult<void>>;
  hide(): PlatformResult<void>;
  onInput(listener: PlatformKeyboardListener): PlatformResult<PlatformSubscription>;
  onConfirm(
    listener: PlatformKeyboardListener,
  ): PlatformResult<PlatformSubscription>;
  onComplete(
    listener: PlatformKeyboardListener,
  ): PlatformResult<PlatformSubscription>;
}

export interface PlatformClipboardApi {
  setText(text: string): Promise<PlatformResult<void>>;
}

export interface Platform {
  readonly canvas: PlatformCanvasApi;
  readonly input: PlatformInputApi;
  readonly lifecycle: PlatformLifecycleApi;
  readonly storage: PlatformStorageApi;
  readonly audio: PlatformAudioApi;
  readonly vibration: PlatformVibrationApi;
  readonly profile: PlatformProfileApi;
  readonly compliance: PlatformComplianceApi;
  readonly keyboard: PlatformKeyboardApi;
  readonly clipboard?: PlatformClipboardApi;
}
