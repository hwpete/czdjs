import type {
  Platform,
  PlatformKeyboardEvent,
  PlatformResult,
  PlatformSubscription,
} from "./types.ts";

export interface PlatformTextInputOptions {
  readonly defaultValue: string;
  readonly maxLength: number;
  readonly onChange?: (value: string) => void;
}

export type PlatformTextInputRequester = (
  current: string,
  maxLength: number,
  onChange?: (value: string) => void,
) => Promise<string | null>;

function readEventValue(
  event: PlatformKeyboardEvent | undefined,
  fallback: string,
): string {
  return event && typeof event.value === "string" ? event.value : fallback;
}

export function requestPlatformTextInput(
  platform: Platform,
  options: PlatformTextInputOptions,
): Promise<string | null> {
  const keyboard = platform.keyboard;
  if (!keyboard) {
    return Promise.reject(new Error("keyboard unavailable"));
  }
  return new Promise<string | null>((resolve, reject) => {
    let settled = false;
    let latest = options.defaultValue;
    const subscriptions: PlatformSubscription[] = [];

    const disposeAll = (): void => {
      for (const subscription of subscriptions) {
        try {
          subscription.dispose();
        } catch {
          // Listener cleanup is best-effort once the input session settles.
        }
      }
      subscriptions.length = 0;
      try {
        keyboard.hide();
      } catch {
        // Hiding an already-closed keyboard is harmless.
      }
    };

    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      disposeAll();
      resolve(value);
    };

    const abort = (error: unknown): void => {
      if (settled) return;
      settled = true;
      disposeAll();
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const bind = (
      register: (
        listener: (event: PlatformKeyboardEvent) => void,
      ) => PlatformResult<PlatformSubscription>,
      listener: (event: PlatformKeyboardEvent) => void,
    ): boolean => {
      let result: PlatformResult<PlatformSubscription>;
      try {
        result = register(listener);
      } catch (error) {
        abort(error);
        return false;
      }
      if (!result.ok) {
        abort(new Error(result.message));
        return false;
      }
      subscriptions.push(result.value);
      return true;
    };

    if (
      !bind(keyboard.onInput.bind(keyboard), (event) => {
        const value = readEventValue(event, latest);
        latest = value;
        options.onChange?.(value);
      })
    ) {
      return;
    }
    if (
      !bind(keyboard.onConfirm.bind(keyboard), (event) => {
        const value = readEventValue(event, latest);
        latest = value;
        options.onChange?.(value);
        finish(value);
      })
    ) {
      return;
    }
    if (
      !bind(keyboard.onComplete.bind(keyboard), (event) => {
        const value = readEventValue(event, latest);
        latest = value;
        finish(value);
      })
    ) {
      return;
    }

    let shown: Promise<PlatformResult<void>>;
    try {
      shown = keyboard.show({
        defaultValue: options.defaultValue,
        maxLength: options.maxLength,
        multiple: false,
        confirmHold: false,
        confirmType: "done",
      });
    } catch (error) {
      abort(error);
      return;
    }
    Promise.resolve(shown).then(
      (result) => {
        if (!result.ok) {
          abort(new Error(result.message));
        }
      },
      (error) => abort(error),
    );
  });
}

export function createPlatformTextInput(
  platform: Platform,
): PlatformTextInputRequester {
  return (current, maxLength, onChange) =>
    requestPlatformTextInput(platform, {
      defaultValue: current,
      maxLength,
      onChange,
    });
}
