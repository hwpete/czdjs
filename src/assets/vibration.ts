import type {
  Platform,
  PlatformResult,
  PlatformVibrationStrength,
} from "../platform/types.ts";

export type VibrationCue = "lock" | "formation" | "hit";

export const VIBRATION_CUES: Readonly<
  Record<VibrationCue, PlatformVibrationStrength>
> = Object.freeze({
  lock: "medium",
  formation: "heavy",
  hit: "light",
});

export interface VibrationSettings {
  readonly vibration: boolean;
}

export interface VibrationServiceState {
  readonly enabled: boolean;
  readonly degraded: boolean;
  readonly attempted: number;
  readonly succeeded: number;
  readonly lastFailureCode: string | null;
}

export interface VibrationServiceOptions {
  readonly platform: Platform;
  readonly enabled?: boolean;
}

export interface VibrationService {
  vibrateCue(cue: VibrationCue): PlatformResult<void>;
  vibrateShort(strength?: PlatformVibrationStrength): PlatformResult<void>;
  vibrateLong(): PlatformResult<void>;
  setEnabled(enabled: boolean): void;
  getState(): VibrationServiceState;
}

export function createVibrationService(
  options: VibrationServiceOptions,
): VibrationService {
  const { platform } = options;
  let enabled = options.enabled ?? true;
  let degraded = false;
  let attempted = 0;
  let succeeded = 0;
  let lastFailureCode: string | null = null;

  const run = (
    action: () => PlatformResult<void>,
  ): PlatformResult<void> => {
    if (!enabled) {
      return { ok: true, value: undefined };
    }
    if (degraded) {
      return {
        ok: false,
        code: "unavailable",
        message: "vibration unavailable; visual feedback remains",
      };
    }
    attempted += 1;
    let result: PlatformResult<void>;
    try {
      result = action();
    } catch {
      result = {
        ok: false,
        code: "failed",
        message: "host threw while vibrating",
      };
    }
    if (!result.ok) {
      degraded = true;
      lastFailureCode = result.code;
      return result;
    }
    succeeded += 1;
    return result;
  };

  return {
    vibrateCue(cue) {
      const strength = VIBRATION_CUES[cue];
      if (!strength) {
        return {
          ok: false,
          code: "failed",
          message: `unknown vibration cue: ${String(cue)}`,
        };
      }
      return run(() => platform.vibration.vibrateShort(strength));
    },
    vibrateShort(strength) {
      return run(() => platform.vibration.vibrateShort(strength));
    },
    vibrateLong() {
      return run(() => platform.vibration.vibrateLong());
    },
    setEnabled(next) {
      enabled = next === true;
    },
    getState() {
      return Object.freeze({
        enabled,
        degraded,
        attempted,
        succeeded,
        lastFailureCode,
      });
    },
  };
}
