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
  PlatformFailure,
  PlatformResult,
  PlatformShowOptions,
  PlatformSubscription,
  PlatformSystemInfo,
  PlatformTouchEvent,
  PlatformTouchPhase,
} from "../types.ts";
import { readGlobalDouyinRuntime } from "./runtime.ts";
import type {
  DouyinCanvasLike,
  DouyinInnerAudioContextLike,
  DouyinRecord,
  DouyinRuntime,
  DouyinTouchHandler,
} from "./runtime.ts";

function errorMessage(error: unknown): string {
  if (typeof error === "string" && error.length > 0) {
    return error;
  }
  if (error !== null && typeof error === "object") {
    const record = error as { errMsg?: unknown; message?: unknown };
    if (typeof record.errMsg === "string" && record.errMsg.length > 0) {
      return record.errMsg;
    }
    if (typeof record.message === "string" && record.message.length > 0) {
      return record.message;
    }
  }
  return "unknown host error";
}

export function classifyDouyinError(error: unknown): PlatformFailure {
  const message = errorMessage(error);
  const lower = message.toLowerCase();
  if (lower.includes("cancel")) {
    return fail("cancelled", message);
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return fail("timeout", message);
  }
  if (
    lower.includes("auth") ||
    lower.includes("permission") ||
    lower.includes("denied") ||
    lower.includes("deny") ||
    lower.includes("unauthorized") ||
    message.includes("权限")
  ) {
    return fail("no_permission", message);
  }
  if (
    lower.includes("not support") ||
    lower.includes("unsupported") ||
    lower.includes("not available") ||
    lower.includes("unavailable") ||
    message.includes("不支持")
  ) {
    return fail("unavailable", message);
  }
  return fail("failed", message);
}

type HostFunction = (...args: unknown[]) => unknown;

function hostFunction(
  record: DouyinRecord | null,
  name: string,
): HostFunction | null {
  if (!record) {
    return null;
  }
  const candidate = record[name];
  return typeof candidate === "function"
    ? (candidate as HostFunction)
    : null;
}

function asRecord(value: unknown): DouyinRecord | null {
  return value !== null && typeof value === "object"
    ? (value as DouyinRecord)
    : null;
}

function invokeHost(
  record: DouyinRecord | null,
  name: string,
  args: readonly unknown[],
): PlatformResult<unknown> {
  const fn = hostFunction(record, name);
  if (!fn) {
    return fail("unavailable", `tt.${name} unavailable`);
  }
  try {
    return ok(fn.apply(record, [...args]));
  } catch (error) {
    return classifyDouyinError(error);
  }
}

function invokeHostVoid(
  record: DouyinRecord | null,
  name: string,
  args: readonly unknown[],
): PlatformResult<void> {
  const result = invokeHost(record, name, args);
  if (!result.ok) {
    return result;
  }
  return ok(undefined);
}

function subscribeHost(
  record: DouyinRecord | null,
  onName: string,
  offName: string,
  handler: (event: unknown) => void,
): PlatformResult<PlatformSubscription> {
  const on = hostFunction(record, onName);
  if (!on) {
    return fail("unavailable", `tt.${onName} unavailable`);
  }
  try {
    on.call(record, handler);
  } catch (error) {
    return classifyDouyinError(error);
  }
  let disposed = false;
  return ok({
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      const off = hostFunction(record, offName);
      if (!off) {
        return;
      }
      try {
        off.call(record, handler);
      } catch {
        // Unsubscribing is best-effort after the host already accepted it.
      }
    },
  });
}

function mapAudioError(error: unknown): PlatformAudioError {
  const record = asRecord(error);
  const rawCode = record?.errCode ?? record?.code;
  const code =
    typeof rawCode === "number" && Number.isFinite(rawCode) ? rawCode : null;
  return { code, message: errorMessage(error) };
}

function wrapAudioContext(
  rawContext: DouyinInnerAudioContextLike,
  options: PlatformAudioOptions,
): PlatformResult<PlatformAudioHandle> {
  const context = rawContext as unknown as DouyinRecord;
  try {
    if (options.src !== undefined) {
      rawContext.src = options.src;
    }
    if (options.loop !== undefined) {
      rawContext.loop = options.loop;
    }
    if (options.autoplay !== undefined) {
      rawContext.autoplay = options.autoplay;
    }
    if (options.volume !== undefined) {
      rawContext.volume = options.volume;
    }
  } catch (error) {
    return classifyDouyinError(error);
  }

  const handle: PlatformAudioHandle = {
    play() {
      return invokeHostVoid(context, "play", []);
    },
    pause() {
      return invokeHostVoid(context, "pause", []);
    },
    stop() {
      return invokeHostVoid(context, "stop", []);
    },
    destroy() {
      const destroy = hostFunction(context, "destroy");
      if (!destroy) {
        return;
      }
      try {
        destroy.call(context);
      } catch {
        // Destroy is best-effort cleanup for a handle the host already gave.
      }
    },
    onError(listener) {
      return subscribeHost(
        context,
        "onError",
        "offError",
        (event) => listener(mapAudioError(event)),
      );
    },
  };
  return ok(handle);
}

export function createDouyinPlatform(runtime?: DouyinRuntime): Platform {
  const resolveRecord = (): DouyinRecord | null => {
    const host = runtime ?? readGlobalDouyinRuntime();
    return asRecord(host);
  };

  const canvas = {
    getSystemInfo(): PlatformResult<PlatformSystemInfo> {
      const record = resolveRecord();
      const result = invokeHost(record, "getSystemInfoSync", []);
      if (!result.ok) {
        return result;
      }
      const info = asRecord(result.value);
      if (!info) {
        return fail("failed", "tt.getSystemInfoSync returned invalid info");
      }
      return ok(result.value as PlatformSystemInfo);
    },
    createCanvas(): PlatformResult<PlatformCanvas> {
      const record = resolveRecord();
      const result = invokeHost(record, "createCanvas", []);
      if (!result.ok) {
        return result;
      }
      const raw = asRecord(result.value) as DouyinCanvasLike | null;
      if (!raw || typeof raw.getContext !== "function") {
        return fail("failed", "tt.createCanvas returned invalid canvas");
      }
      const wrapped: PlatformCanvas = {
        get width() {
          return raw.width;
        },
        set width(value: number) {
          raw.width = value;
        },
        get height() {
          return raw.height;
        },
        set height(value: number) {
          raw.height = value;
        },
        getContext(contextType) {
          if (contextType !== "2d") {
            return null;
          }
          const context = raw.getContext("2d");
          return context === null || context === undefined
            ? null
            : (context as PlatformCanvas2DContext);
        },
      };
      return ok(wrapped);
    },
  };

  const input = {
    onTouch(
      listener: (phase: PlatformTouchPhase, event: PlatformTouchEvent) => void,
    ): PlatformResult<PlatformSubscription> {
      const record = resolveRecord();
      const bindings: Array<{
        readonly onName: string;
        readonly offName: string;
        readonly phase: PlatformTouchPhase;
        readonly handler: DouyinTouchHandler;
      }> = (
        [
          ["onTouchStart", "offTouchStart", "start"],
          ["onTouchMove", "offTouchMove", "move"],
          ["onTouchEnd", "offTouchEnd", "end"],
          ["onTouchCancel", "offTouchCancel", "cancel"],
        ] as const
      ).map(([onName, offName, phase]) => ({
        onName,
        offName,
        phase,
        handler: (event: PlatformTouchEvent) => listener(phase, event),
      }));

      const subscriptions: PlatformSubscription[] = [];
      for (const binding of bindings) {
        const subscribed = subscribeHost(
          record,
          binding.onName,
          binding.offName,
          binding.handler as (event: unknown) => void,
        );
        if (!subscribed.ok) {
          for (const subscription of subscriptions) {
            subscription.dispose();
          }
          return subscribed;
        }
        subscriptions.push(subscribed.value);
      }

      let disposed = false;
      return ok({
        dispose() {
          if (disposed) {
            return;
          }
          disposed = true;
          for (const subscription of subscriptions) {
            subscription.dispose();
          }
        },
      });
    },
  };

  const lifecycle = {
    onShow(
      listener: (options: PlatformShowOptions) => void,
    ): PlatformResult<PlatformSubscription> {
      return subscribeHost(
        resolveRecord(),
        "onShow",
        "offShow",
        (event) => listener((event ?? {}) as PlatformShowOptions),
      );
    },
    onHide(listener: () => void): PlatformResult<PlatformSubscription> {
      return subscribeHost(
        resolveRecord(),
        "onHide",
        "offHide",
        () => listener(),
      );
    },
  };

  const storage = {
    getItem(key: string): PlatformResult<string | null> {
      const result = invokeHost(resolveRecord(), "getStorageSync", [key]);
      if (!result.ok) {
        return result;
      }
      if (result.value === undefined || result.value === null) {
        return ok(null);
      }
      return ok(
        typeof result.value === "string"
          ? result.value
          : String(result.value),
      );
    },
    setItem(key: string, value: string): PlatformResult<void> {
      return invokeHostVoid(resolveRecord(), "setStorageSync", [key, value]);
    },
    removeItem(key: string): PlatformResult<void> {
      return invokeHostVoid(resolveRecord(), "removeStorageSync", [key]);
    },
  };

  const audio = {
    createAudio(
      options: PlatformAudioOptions = {},
    ): PlatformResult<PlatformAudioHandle> {
      const result = invokeHost(
        resolveRecord(),
        "createInnerAudioContext",
        [],
      );
      if (!result.ok) {
        return result;
      }
      const raw = asRecord(result.value) as
        | DouyinInnerAudioContextLike
        | null;
      if (!raw) {
        return fail(
          "failed",
          "tt.createInnerAudioContext returned invalid context",
        );
      }
      return wrapAudioContext(raw, options);
    },
  };

  const vibration = {
    vibrateShort(
      strength?: "light" | "medium" | "heavy",
    ): PlatformResult<void> {
      const args = strength === undefined ? [] : [{ type: strength }];
      return invokeHostVoid(resolveRecord(), "vibrateShort", args);
    },
    vibrateLong(): PlatformResult<void> {
      return invokeHostVoid(resolveRecord(), "vibrateLong", []);
    },
  };

  return { canvas, input, lifecycle, storage, audio, vibration };
}
