import { fail, ok } from "../platform/types.ts";
import type {
  Platform,
  PlatformAudioHandle,
  PlatformAudioOptions,
  PlatformFailure,
  PlatformResult,
  PlatformSubscription,
  PlatformTouchPhase,
  PlatformVibrationStrength,
} from "../platform/types.ts";

export interface CoreState {
  readonly schemaVersion: 1;
  readonly visible: boolean;
  readonly touchCount: number;
  readonly lastTouchPhase: PlatformTouchPhase | null;
  readonly audioState: "idle" | "playing" | "paused";
  readonly storage: Readonly<Record<string, string>>;
  readonly revision: number;
}

export interface CoreSession {
  getState(): CoreState;
  writeStorage(key: string, value: string): PlatformResult<void>;
  readStorage(key: string): PlatformResult<string | null>;
  removeStorage(key: string): PlatformResult<void>;
  startAudio(
    options?: PlatformAudioOptions,
  ): PlatformResult<PlatformAudioHandle>;
  playAudio(): PlatformResult<void>;
  pauseAudio(): PlatformResult<void>;
  stopAudio(): PlatformResult<void>;
  vibrateShort(strength?: PlatformVibrationStrength): PlatformResult<void>;
  vibrateLong(): PlatformResult<void>;
  bindInput(): PlatformResult<PlatformSubscription>;
  bindLifecycle(): PlatformResult<PlatformSubscription>;
  dispose(): void;
}

function createInitialState(): CoreState {
  return Object.freeze({
    schemaVersion: 1 as const,
    visible: true,
    touchCount: 0,
    lastTouchPhase: null,
    audioState: "idle" as const,
    storage: Object.freeze({}),
    revision: 0,
  });
}

export function createCoreSession(platform: Platform): CoreSession {
  let state = createInitialState();
  let audioHandle: PlatformAudioHandle | null = null;
  let inputSubscription: PlatformSubscription | null = null;
  let lifecycleSubscription: PlatformSubscription | null = null;

  const update = (next: CoreState): void => {
    state = Object.freeze(next);
  };

  const stateWithStorage = (
    storage: Readonly<Record<string, string>>,
  ): CoreState => ({
    ...state,
    storage: Object.freeze(storage),
    revision: state.revision + 1,
  });

  const requireAudioHandle = (): PlatformResult<PlatformAudioHandle> => {
    if (!audioHandle) {
      return fail("unavailable", "audio handle has not been started");
    }
    return ok(audioHandle);
  };

  return {
    getState() {
      return state;
    },
    writeStorage(key, value) {
      const result = platform.storage.setItem(key, value);
      if (!result.ok) {
        return result;
      }
      update(stateWithStorage({ ...state.storage, [key]: value }));
      return result;
    },
    readStorage(key) {
      const result = platform.storage.getItem(key);
      if (!result.ok) {
        return result;
      }
      if (result.value === null) {
        if (Object.prototype.hasOwnProperty.call(state.storage, key)) {
          const nextStorage = { ...state.storage };
          delete nextStorage[key];
          update(stateWithStorage(nextStorage));
        }
        return result;
      }
      if (state.storage[key] !== result.value) {
        update(
          stateWithStorage({ ...state.storage, [key]: result.value }),
        );
      }
      return result;
    },
    removeStorage(key) {
      const result = platform.storage.removeItem(key);
      if (!result.ok) {
        return result;
      }
      if (Object.prototype.hasOwnProperty.call(state.storage, key)) {
        const nextStorage = { ...state.storage };
        delete nextStorage[key];
        update(stateWithStorage(nextStorage));
      }
      return result;
    },
    startAudio(options) {
      const created = platform.audio.createAudio(options);
      if (!created.ok) {
        return created;
      }
      if (audioHandle) {
        audioHandle.destroy();
      }
      audioHandle = created.value;
      return created;
    },
    playAudio() {
      const handle = requireAudioHandle();
      if (!handle.ok) {
        return handle;
      }
      const result = handle.value.play();
      if (!result.ok) {
        return result;
      }
      update({
        ...state,
        audioState: "playing",
        revision: state.revision + 1,
      });
      return result;
    },
    pauseAudio() {
      const handle = requireAudioHandle();
      if (!handle.ok) {
        return handle;
      }
      const result = handle.value.pause();
      if (!result.ok) {
        return result;
      }
      update({
        ...state,
        audioState: "paused",
        revision: state.revision + 1,
      });
      return result;
    },
    stopAudio() {
      const handle = requireAudioHandle();
      if (!handle.ok) {
        return handle;
      }
      const result = handle.value.stop();
      if (!result.ok) {
        return result;
      }
      update({
        ...state,
        audioState: "idle",
        revision: state.revision + 1,
      });
      return result;
    },
    vibrateShort(strength) {
      return platform.vibration.vibrateShort(strength);
    },
    vibrateLong() {
      return platform.vibration.vibrateLong();
    },
    bindInput() {
      const result = platform.input.onTouch((phase) => {
        update({
          ...state,
          touchCount: state.touchCount + 1,
          lastTouchPhase: phase,
          revision: state.revision + 1,
        });
      });
      if (!result.ok) {
        return result;
      }
      inputSubscription?.dispose();
      inputSubscription = result.value;
      return result;
    },
    bindLifecycle() {
      const showResult = platform.lifecycle.onShow(() => {
        update({
          ...state,
          visible: true,
          revision: state.revision + 1,
        });
      });
      if (!showResult.ok) {
        return showResult;
      }
      const hideResult = platform.lifecycle.onHide(() => {
        update({
          ...state,
          visible: false,
          revision: state.revision + 1,
        });
      });
      if (!hideResult.ok) {
        showResult.value.dispose();
        return hideResult;
      }
      lifecycleSubscription?.dispose();
      lifecycleSubscription = {
        dispose() {
          showResult.value.dispose();
          hideResult.value.dispose();
        },
      };
      return ok(lifecycleSubscription);
    },
    dispose() {
      inputSubscription?.dispose();
      inputSubscription = null;
      lifecycleSubscription?.dispose();
      lifecycleSubscription = null;
      audioHandle?.destroy();
      audioHandle = null;
    },
  };
}

export function isPlatformFailure(
  result: PlatformResult<unknown>,
): result is PlatformFailure {
  return !result.ok;
}
