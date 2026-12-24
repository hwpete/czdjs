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
  PlatformCapsuleRect,
  PlatformClipboardApi,
  PlatformComplianceApi,
  PlatformFailure,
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
    /\bauth\b/.test(lower) ||
    lower.includes("authorize") ||
    lower.includes("authorization") ||
    lower.includes("permission") ||
    lower.includes("denied") ||
    lower.includes("deny") ||
    lower.includes("reject") ||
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

function readCapsuleLayout(
  record: DouyinRecord | null,
  screenWidth?: number,
  pixelRatio?: number,
): PlatformCapsuleRect | null {
  const names = [
    "getMenuButtonLayout",
    "getMenuButtonBoundingClientRect",
    "getCustomButtonBoundingClientRect",
  ];
  for (const name of names) {
    const fn = hostFunction(record, name);
    if (!fn) continue;
    let raw: unknown;
    try {
      raw = fn.call(record);
    } catch {
      continue;
    }
    const rect = asRecord(raw);
    if (!rect) continue;
    let left = rect.left;
    let right = rect.right;
    let top = rect.top;
    let bottom = rect.bottom;
    let width = rect.width;
    let height = rect.height;
    if (
      typeof left !== "number" ||
      typeof right !== "number" ||
      typeof top !== "number" ||
      typeof bottom !== "number" ||
      typeof width !== "number" ||
      typeof height !== "number" ||
      !Number.isFinite(left) ||
      !Number.isFinite(right) ||
      !Number.isFinite(top) ||
      !Number.isFinite(bottom) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0 ||
      right <= left ||
      bottom <= top
    ) {
      continue;
    }
    if (
      typeof screenWidth === "number" &&
      screenWidth > 0 &&
      typeof pixelRatio === "number" &&
      pixelRatio > 1 &&
      right > screenWidth * 1.05
    ) {
      left /= pixelRatio;
      right /= pixelRatio;
      top /= pixelRatio;
      bottom /= pixelRatio;
      width /= pixelRatio;
      height /= pixelRatio;
    }
    return Object.freeze({ left, right, top, bottom, width, height });
  }
  return null;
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

function invokeCallbackHost(
  record: DouyinRecord | null,
  name: string,
  options: Record<string, unknown>,
): Promise<PlatformResult<unknown>> {
  const fn = hostFunction(record, name);
  if (!fn) {
    return Promise.resolve(fail("unavailable", `tt.${name} unavailable`));
  }
  return new Promise<PlatformResult<unknown>>((resolve) => {
    let settled = false;
    const finish = (value: PlatformResult<unknown>): void => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(value);
    };
    const payload: Record<string, unknown> = {
      ...options,
      success(value?: unknown) {
        finish(ok(value));
      },
      fail(error?: unknown) {
        finish(classifyDouyinError(error));
      },
    };
    try {
      fn.call(record, payload);
    } catch (error) {
      finish(classifyDouyinError(error));
    }
  });
}

function rawHostErrorCode(error: unknown): number | null {
  const record = asRecord(error);
  const raw = record?.errNo ?? record?.errCode ?? record?.code;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    return Number(raw);
  }
  return null;
}

function classifyRealNameAuthError(error: unknown): PlatformResult<void> {
  const code = rawHostErrorCode(error);
  const message = errorMessage(error);
  if (
    code === 21103 ||
    message.toLowerCase().includes("already verified")
  ) {
    return ok(undefined);
  }
  if (code === 21101) {
    return fail("no_permission", message);
  }
  if (code === 21102) {
    return fail("cancelled", message);
  }
  if (code === 21000) {
    return fail("unavailable", message);
  }
  return classifyDouyinError(error);
}

function classifyClipboardError(error: unknown): PlatformFailure {
  const code = rawHostErrorCode(error);
  if (code === 21000 || code === 20000 || code === 20001) {
    return fail("failed", errorMessage(error));
  }
  if (
    code === 104179 ||
    code === 104180 ||
    code === 104190 ||
    code === 104194
  ) {
    return fail("no_permission", errorMessage(error));
  }
  return classifyDouyinError(error);
}

async function ensureDouyinLogin(
  record: DouyinRecord | null,
): Promise<PlatformResult<void>> {
  if (!hostFunction(record, "login")) {
    return ok(undefined);
  }
  const result = await invokeCallbackHost(record, "login", {});
  if (!result.ok) {
    return result;
  }
  return ok(undefined);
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
      const systemInfo = {
        ...(result.value as PlatformSystemInfo),
      } as PlatformSystemInfo;
      const screenWidth =
        typeof systemInfo.screenWidth === "number"
          ? systemInfo.screenWidth
          : systemInfo.windowWidth;
      const pixelRatio = systemInfo.pixelRatio;
      Object.defineProperty(systemInfo, "capsule", {
        configurable: true,
        enumerable: true,
        get() {
          return readCapsuleLayout(record, screenWidth, pixelRatio) ?? undefined;
        },
      });
      return ok(systemInfo);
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
    onBack(listener: () => void): PlatformResult<PlatformSubscription> {
      const record = resolveRecord();
      if (!hostFunction(record, "onKeyDown")) {
        return fail(
          "unavailable",
          "tt.onKeyDown back-key listener unavailable",
        );
      }
      return subscribeHost(record, "onKeyDown", "offKeyDown", (event) => {
        const key = asRecord(event)?.key;
        if (key === "Escape") {
          listener();
        }
      });
    },
    exitMiniProgram(): PlatformResult<void> {
      return invokeHostVoid(resolveRecord(), "exitMiniProgram", [
        { isFullExit: true },
      ]);
    },
  };

  const storage = {
    getItem(key: string): PlatformResult<string | null> {
      const result = invokeHost(resolveRecord(), "getStorageSync", [key]);
      if (!result.ok) {
        return result;
      }
      if (
        result.value === undefined ||
        result.value === null ||
        result.value === ""
      ) {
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

  const profile: PlatformProfileApi = {
    async getUserProfile(): Promise<PlatformResult<PlatformUserProfile>> {
      const record = resolveRecord();
      if (!hostFunction(record, "getUserInfo")) {
        return fail("unavailable", "tt.getUserInfo unavailable");
      }
      const login = await ensureDouyinLogin(record);
      if (!login.ok) {
        return login;
      }
      const result = await invokeCallbackHost(record, "getUserInfo", {});
      if (!result.ok) {
        return result;
      }
      const payload = asRecord(result.value);
      const info = asRecord(payload?.userInfo);
      if (!info) {
        return fail(
          "failed",
          "tt.getUserInfo returned invalid userInfo",
        );
      }
      const nickName =
        typeof info.nickName === "string" ? info.nickName.trim() : "";
      const avatarUrl =
        typeof info.avatarUrl === "string" ? info.avatarUrl.trim() : "";
      if (nickName.length === 0 || avatarUrl.length === 0) {
        return fail(
          "failed",
          "tt.getUserInfo returned empty nickName or avatarUrl",
        );
      }
      return ok({ nickName, avatarUrl });
    },
  };

  const compliance: PlatformComplianceApi = {
    async getRealNameStatus(): Promise<
      PlatformResult<PlatformRealNameStatus>
    > {
      const record = resolveRecord();
      if (!hostFunction(record, "getUserInfo")) {
        return fail("unavailable", "tt.getUserInfo unavailable");
      }
      const login = await ensureDouyinLogin(record);
      if (!login.ok) {
        return login;
      }
      const result = await invokeCallbackHost(record, "getUserInfo", {
        withRealNameAuthenticationInfo: true,
      });
      if (!result.ok) {
        return result;
      }
      const payload = asRecord(result.value);
      const status = payload?.realNameAuthenticationStatus;
      if (status === "certified" || status === "uncertified") {
        return ok(status);
      }
      return fail(
        "failed",
        "tt.getUserInfo did not return realNameAuthenticationStatus",
      );
    },
    async requestRealNameAuth(): Promise<PlatformResult<void>> {
      const record = resolveRecord();
      const fn = hostFunction(record, "authenticateRealName");
      if (!fn) {
        return fail(
          "unavailable",
          "tt.authenticateRealName unavailable",
        );
      }
      const login = await ensureDouyinLogin(record);
      if (!login.ok) {
        return login;
      }
      return new Promise<PlatformResult<void>>((resolve) => {
        let settled = false;
        const finish = (value: PlatformResult<void>): void => {
          if (settled) {
            return;
          }
          settled = true;
          resolve(value);
        };
        try {
          fn.call(record, {
            success() {
              finish(ok(undefined));
            },
            fail(error: unknown) {
              finish(classifyRealNameAuthError(error));
            },
          });
        } catch (error) {
          finish(classifyRealNameAuthError(error));
        }
      });
    },
  };

  const keyboard: PlatformKeyboardApi = {
    async show(
      options: PlatformShowKeyboardOptions,
    ): Promise<PlatformResult<void>> {
      const record = resolveRecord();
      const result = await invokeCallbackHost(record, "showKeyboard", {
        defaultValue: options.defaultValue,
        maxLength: options.maxLength,
        multiple: options.multiple === true,
        confirmHold: options.confirmHold === true,
        confirmType: options.confirmType ?? "done",
      });
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },
    hide(): PlatformResult<void> {
      return invokeHostVoid(resolveRecord(), "hideKeyboard", []);
    },
    onInput(
      listener: PlatformKeyboardListener,
    ): PlatformResult<PlatformSubscription> {
      return subscribeKeyboard(
        resolveRecord(),
        "onKeyboardInput",
        "offKeyboardInput",
        listener,
      );
    },
    onConfirm(
      listener: PlatformKeyboardListener,
    ): PlatformResult<PlatformSubscription> {
      return subscribeKeyboard(
        resolveRecord(),
        "onKeyboardConfirm",
        "offKeyboardConfirm",
        listener,
      );
    },
    onComplete(
      listener: PlatformKeyboardListener,
    ): PlatformResult<PlatformSubscription> {
      return subscribeKeyboard(
        resolveRecord(),
        "onKeyboardComplete",
        "offKeyboardComplete",
        listener,
      );
    },
  };

  const clipboard: PlatformClipboardApi = {
    setText(text: string): Promise<PlatformResult<void>> {
      const record = resolveRecord();
      const fn = hostFunction(record, "setClipboardData");
      if (!fn) {
        return Promise.resolve(
          fail("unavailable", "tt.setClipboardData unavailable"),
        );
      }
      return new Promise<PlatformResult<void>>((resolve) => {
        let settled = false;
        const finish = (value: PlatformResult<void>): void => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        try {
          fn.call(record, {
            data: text,
            success() {
              finish(ok(undefined));
            },
            fail(error?: unknown) {
              finish(classifyClipboardError(error));
            },
          });
        } catch (error) {
          finish(classifyClipboardError(error));
        }
      });
    },
  };

  return {
    canvas,
    input,
    lifecycle,
    storage,
    audio,
    vibration,
    profile,
    compliance,
    keyboard,
    clipboard,
  };
}

function readKeyboardValue(event: unknown): string | undefined {
  const record = asRecord(event);
  return typeof record?.value === "string" ? record.value : undefined;
}

function subscribeKeyboard(
  record: DouyinRecord | null,
  onName: string,
  offName: string,
  listener: PlatformKeyboardListener,
): PlatformResult<PlatformSubscription> {
  return subscribeHost(record, onName, offName, (event) => {
    const parsed: PlatformKeyboardEvent = {};
    const value = readKeyboardValue(event);
    listener(value === undefined ? parsed : Object.freeze({ value }));
  });
}
