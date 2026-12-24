import {
  fail,
  ok,
} from "../types.ts";
import type {
  Platform,
  PlatformAudioError,
  PlatformAudioHandle,
  PlatformAudioOptions,
  PlatformCanvas,
  PlatformCanvas2DContext,
  PlatformComplianceApi,
  PlatformFailureCode,
  PlatformKeyboardApi,
  PlatformKeyboardEvent,
  PlatformKeyboardListener,
  PlatformProfileApi,
  PlatformRealNameStatus,
  PlatformResult,
  PlatformShowKeyboardOptions,
  PlatformShowOptions,
  PlatformSubscription,
  PlatformSystemInfo,
  PlatformTouchEvent,
  PlatformTouchPhase,
  PlatformUserProfile,
  PlatformVibrationStrength,
} from "../types.ts";

export type LocalPlatformMethod =
  | "canvas.getSystemInfo"
  | "canvas.createCanvas"
  | "input.onTouch"
  | "lifecycle.onShow"
  | "lifecycle.onHide"
  | "lifecycle.onBack"
  | "lifecycle.exitMiniProgram"
  | "storage.getItem"
  | "storage.setItem"
  | "storage.removeItem"
  | "audio.createAudio"
  | "audio.play"
  | "audio.pause"
  | "audio.stop"
  | "audio.onError"
  | "vibration.vibrateShort"
  | "vibration.vibrateLong"
  | "profile.getUserProfile"
  | "compliance.getRealNameStatus"
  | "compliance.requestRealNameAuth"
  | "keyboard.showKeyboard"
  | "keyboard.hideKeyboard"
  | "keyboard.onInput"
  | "keyboard.onConfirm"
  | "keyboard.onComplete"
  | "clipboard.setText";

export interface LocalCall {
  readonly method: LocalPlatformMethod;
  readonly args: readonly unknown[];
}

export interface LocalKeyboardStub {
  show?(options: PlatformShowKeyboardOptions): PlatformResult<void> | void;
  hide?(): void;
}

export interface LocalClipboardStub {
  setText?(text: string): PlatformResult<void> | void;
}

export interface LocalPlatformOptions {
  readonly systemInfo?: PlatformSystemInfo;
  readonly initialStorage?: Readonly<Record<string, string>>;
  readonly keyboard?: LocalKeyboardStub;
  readonly clipboard?: LocalClipboardStub;
}

export interface LocalPlatform extends Platform {
  readonly calls: readonly LocalCall[];
  enqueue(
    method: LocalPlatformMethod,
    ...results: readonly PlatformResult<unknown>[]
  ): void;
  failNext(
    method: LocalPlatformMethod,
    code: PlatformFailureCode,
    message?: string,
  ): void;
  clearInjected(): void;
  emitTouch(phase: PlatformTouchPhase, event: PlatformTouchEvent): void;
  emitShow(options?: PlatformShowOptions): void;
  emitHide(): void;
  emitBack(): void;
  emitAudioError(error: PlatformAudioError): void;
  emitKeyboardInput(value: string): void;
  emitKeyboardConfirm(value: string): void;
  emitKeyboardComplete(value: string): void;
}

const DEFAULT_USER_PROFILE: PlatformUserProfile = Object.freeze({
  nickName: "本地玩家",
  avatarUrl: "local://avatar/default",
});

const DEFAULT_SYSTEM_INFO: PlatformSystemInfo = Object.freeze({
  system: "local-node",
  platform: "node",
  brand: "local",
  model: "local",
  version: "0.0.0",
  SDKVersion: "0",
  appName: "czdjs-local-platform",
  screenWidth: 375,
  screenHeight: 667,
  windowWidth: 375,
  windowHeight: 667,
  pixelRatio: 2,
  deviceOrientation: "portrait",
  safeArea: Object.freeze({
    left: 0,
    top: 0,
    right: 375,
    bottom: 667,
    width: 375,
    height: 667,
  }),
});

function createStubContext(): PlatformCanvas2DContext {
  return {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform() {},
    save() {},
    restore() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    rect() {},
    clip() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText() {},
  };
}

function createFakeCanvas(): PlatformCanvas {
  const context = createStubContext();
  return {
    width: 0,
    height: 0,
    getContext(contextType) {
      return contextType === "2d" ? context : null;
    },
  };
}

export function createLocalPlatform(
  options: LocalPlatformOptions = {},
): LocalPlatform {
  const queues = new Map<
    LocalPlatformMethod,
    PlatformResult<unknown>[]
  >();
  const calls: LocalCall[] = [];
  const storage = new Map<string, string>(
    Object.entries(options.initialStorage ?? {}),
  );
  const touchListeners = new Set<
    (phase: PlatformTouchPhase, event: PlatformTouchEvent) => void
  >();
  const showListeners = new Set<(options: PlatformShowOptions) => void>();
  const hideListeners = new Set<() => void>();
  const backListeners = new Set<() => void>();
  const audioErrorListeners = new Set<
    (error: PlatformAudioError) => void
  >();
  const keyboardInputListeners = new Set<PlatformKeyboardListener>();
  const keyboardConfirmListeners = new Set<PlatformKeyboardListener>();
  const keyboardCompleteListeners = new Set<PlatformKeyboardListener>();
  const systemInfo = options.systemInfo ?? DEFAULT_SYSTEM_INFO;

  const consume = <T>(
    method: LocalPlatformMethod,
    args: readonly unknown[],
    fallback: () => PlatformResult<T>,
  ): PlatformResult<T> => {
    calls.push({ method, args });
    const queue = queues.get(method);
    if (queue && queue.length > 0) {
      const injected = queue.shift();
      if (queue.length === 0) {
        queues.delete(method);
      }
      if (injected) {
        return injected as PlatformResult<T>;
      }
    }
    return fallback();
  };

  const makeSubscription = (
    dispose: () => void,
  ): PlatformSubscription => {
    let disposed = false;
    return {
      dispose() {
        if (disposed) {
          return;
        }
        disposed = true;
        dispose();
      },
    };
  };

  const createAudioHandle = (): PlatformAudioHandle => ({
    play() {
      return consume("audio.play", [], () => ok(undefined));
    },
    pause() {
      return consume("audio.pause", [], () => ok(undefined));
    },
    stop() {
      return consume("audio.stop", [], () => ok(undefined));
    },
    destroy() {
      // The local fake owns no native resources to release.
    },
    onError(listener) {
      return consume("audio.onError", [], () => {
        audioErrorListeners.add(listener);
        return ok(
          makeSubscription(() => {
            audioErrorListeners.delete(listener);
          }),
        );
      });
    },
  });

  const platform: LocalPlatform = {
    calls,
    canvas: {
      getSystemInfo() {
        return consume("canvas.getSystemInfo", [], () => ok(systemInfo));
      },
      createCanvas() {
        return consume("canvas.createCanvas", [], () =>
          ok(createFakeCanvas()),
        );
      },
    },
    input: {
      onTouch(listener) {
        return consume("input.onTouch", [], () => {
          touchListeners.add(listener);
          return ok(
            makeSubscription(() => {
              touchListeners.delete(listener);
            }),
          );
        });
      },
    },
    lifecycle: {
      onShow(listener) {
        return consume("lifecycle.onShow", [], () => {
          showListeners.add(listener);
          return ok(
            makeSubscription(() => {
              showListeners.delete(listener);
            }),
          );
        });
      },
      onHide(listener) {
        return consume("lifecycle.onHide", [], () => {
          hideListeners.add(listener);
          return ok(
            makeSubscription(() => {
              hideListeners.delete(listener);
            }),
          );
        });
      },
      onBack(listener) {
        return consume("lifecycle.onBack", [], () => {
          backListeners.add(listener);
          return ok(
            makeSubscription(() => {
              backListeners.delete(listener);
            }),
          );
        });
      },
      exitMiniProgram() {
        return consume("lifecycle.exitMiniProgram", [], () => ok(undefined));
      },
    },
    storage: {
      getItem(key) {
        return consume("storage.getItem", [key], () => {
          const value = storage.get(key);
          return ok(value === undefined ? null : value);
        });
      },
      setItem(key, value) {
        return consume("storage.setItem", [key, value], () => {
          storage.set(key, value);
          return ok(undefined);
        });
      },
      removeItem(key) {
        return consume("storage.removeItem", [key], () => {
          storage.delete(key);
          return ok(undefined);
        });
      },
    },
    audio: {
      createAudio(audioOptions?: PlatformAudioOptions) {
        return consume(
          "audio.createAudio",
          audioOptions === undefined ? [] : [audioOptions],
          () => ok(createAudioHandle()),
        );
      },
    },
    vibration: {
      vibrateShort(strength?: PlatformVibrationStrength) {
        return consume(
          "vibration.vibrateShort",
          strength === undefined ? [] : [strength],
          () => ok(undefined),
        );
      },
      vibrateLong() {
        return consume("vibration.vibrateLong", [], () =>
          ok(undefined),
        );
      },
    },
    profile: {
      getUserProfile(): Promise<PlatformResult<PlatformUserProfile>> {
        return Promise.resolve(
          consume("profile.getUserProfile", [], () =>
            ok(DEFAULT_USER_PROFILE),
          ),
        );
      },
    } satisfies PlatformProfileApi,
    compliance: {
      getRealNameStatus(): Promise<PlatformResult<PlatformRealNameStatus>> {
        return Promise.resolve(
          consume("compliance.getRealNameStatus", [], () =>
            fail(
              "unavailable",
              "local compliance component is not configured",
            ),
          ),
        );
      },
      requestRealNameAuth(): Promise<PlatformResult<void>> {
        return Promise.resolve(
          consume("compliance.requestRealNameAuth", [], () =>
            fail(
              "unavailable",
              "local compliance component is not configured",
            ),
          ),
        );
      },
    } satisfies PlatformComplianceApi,
    keyboard: {
      show(
        keyboardOptions: PlatformShowKeyboardOptions,
      ): Promise<PlatformResult<void>> {
        const result = consume(
          "keyboard.showKeyboard",
          [keyboardOptions],
          () => {
            try {
              const injected = options.keyboard?.show?.(keyboardOptions);
              if (
                injected &&
                typeof injected === "object" &&
                "ok" in injected
              ) {
                return injected as PlatformResult<void>;
              }
              return ok(undefined);
            } catch (error) {
              return fail(
                "failed",
                error instanceof Error ? error.message : String(error),
              );
            }
          },
        );
        return Promise.resolve(result);
      },
      hide(): PlatformResult<void> {
        return consume("keyboard.hideKeyboard", [], () => {
          try {
            options.keyboard?.hide?.();
          } catch (error) {
            return fail(
              "failed",
              error instanceof Error ? error.message : String(error),
            );
          }
          return ok(undefined);
        });
      },
      onInput(
        listener: PlatformKeyboardListener,
      ): PlatformResult<PlatformSubscription> {
        return consume("keyboard.onInput", [], () => {
          keyboardInputListeners.add(listener);
          return ok(
            makeSubscription(() => {
              keyboardInputListeners.delete(listener);
            }),
          );
        });
      },
      onConfirm(
        listener: PlatformKeyboardListener,
      ): PlatformResult<PlatformSubscription> {
        return consume("keyboard.onConfirm", [], () => {
          keyboardConfirmListeners.add(listener);
          return ok(
            makeSubscription(() => {
              keyboardConfirmListeners.delete(listener);
            }),
          );
        });
      },
      onComplete(
        listener: PlatformKeyboardListener,
      ): PlatformResult<PlatformSubscription> {
        return consume("keyboard.onComplete", [], () => {
          keyboardCompleteListeners.add(listener);
          return ok(
            makeSubscription(() => {
              keyboardCompleteListeners.delete(listener);
            }),
          );
        });
      },
    } satisfies PlatformKeyboardApi,
    clipboard: {
      setText(text: string): Promise<PlatformResult<void>> {
        return Promise.resolve(
          consume("clipboard.setText", [text], () => {
            try {
              const injected = options.clipboard?.setText?.(text);
              if (
                injected &&
                typeof injected === "object" &&
                "ok" in injected
              ) {
                return injected as PlatformResult<void>;
              }
              return ok(undefined);
            } catch (error) {
              return fail(
                "failed",
                error instanceof Error ? error.message : String(error),
              );
            }
          }),
        );
      },
    },
    enqueue(method, ...results) {
      const queue = queues.get(method) ?? [];
      queue.push(...results);
      queues.set(method, queue);
    },
    failNext(method, code, message = `injected ${code} for ${method}`) {
      const queue = queues.get(method) ?? [];
      queue.push(fail(code, message));
      queues.set(method, queue);
    },
    clearInjected() {
      queues.clear();
    },
    emitTouch(phase, event) {
      for (const listener of [...touchListeners]) {
        listener(phase, event);
      }
    },
    emitShow(showOptions = {}) {
      for (const listener of [...showListeners]) {
        listener(showOptions);
      }
    },
    emitHide() {
      for (const listener of [...hideListeners]) {
        listener();
      }
    },
    emitBack() {
      for (const listener of [...backListeners]) {
        listener();
      }
    },
    emitAudioError(error) {
      for (const listener of [...audioErrorListeners]) {
        listener(error);
      }
    },
    emitKeyboardInput(value: string) {
      const event: PlatformKeyboardEvent = Object.freeze({ value });
      for (const listener of [...keyboardInputListeners]) {
        listener(event);
      }
    },
    emitKeyboardConfirm(value: string) {
      const event: PlatformKeyboardEvent = Object.freeze({ value });
      for (const listener of [...keyboardConfirmListeners]) {
        listener(event);
      }
    },
    emitKeyboardComplete(value: string) {
      const event: PlatformKeyboardEvent = Object.freeze({ value });
      for (const listener of [...keyboardCompleteListeners]) {
        listener(event);
      }
    },
  };

  return platform;
}
