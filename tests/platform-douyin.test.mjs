import test from "node:test";
import assert from "node:assert/strict";
import { createDouyinPlatform } from "../src/platform/douyin/index.ts";

function createAudioMock() {
  const state = {
    context: {
      src: undefined,
      loop: undefined,
      autoplay: undefined,
      volume: undefined,
      calls: [],
      errorListeners: [],
      destroyed: false,
      play() {
        this.calls.push("play");
      },
      pause() {
        this.calls.push("pause");
      },
      stop() {
        this.calls.push("stop");
      },
      destroy() {
        this.destroyed = true;
      },
      onError(listener) {
        this.errorListeners.push(listener);
      },
      offError(listener) {
        this.errorListeners = this.errorListeners.filter(
          (item) => item !== listener,
        );
      },
    },
  };
  return state;
}

function createHostMock() {
  const touchHandlers = {
    onTouchStart: [],
    onTouchMove: [],
    onTouchEnd: [],
    onTouchCancel: [],
  };
  const showHandlers = [];
  const hideHandlers = [];
  const storage = new Map();
  const vibration = [];
  const audio = createAudioMock();
  const canvas = {
    width: 0,
    height: 0,
    getContext(type) {
      return type === "2d" ? { id: "ctx" } : null;
    },
  };
  const systemInfo = {
    platform: "android",
    screenWidth: 375,
    screenHeight: 667,
    pixelRatio: 2,
  };

  const registerTouch = (name) => (listener) => {
    touchHandlers[name].push(listener);
  };
  const unregisterTouch = (name) => (listener) => {
    touchHandlers[name] = touchHandlers[name].filter(
      (item) => item !== listener,
    );
  };

  const host = {
    canvas,
    audio: audio.context,
    storage,
    vibration,
    touchHandlers,
    emitTouch(name, event) {
      for (const handler of [...touchHandlers[name]]) {
        handler(event);
      }
    },
    emitShow(options) {
      for (const handler of [...showHandlers]) {
        handler(options);
      }
    },
    emitHide() {
      for (const handler of [...hideHandlers]) {
        handler();
      }
    },
    createCanvas() {
      return canvas;
    },
    getSystemInfoSync() {
      return systemInfo;
    },
    onTouchStart: registerTouch("onTouchStart"),
    onTouchMove: registerTouch("onTouchMove"),
    onTouchEnd: registerTouch("onTouchEnd"),
    onTouchCancel: registerTouch("onTouchCancel"),
    offTouchStart: unregisterTouch("onTouchStart"),
    offTouchMove: unregisterTouch("onTouchMove"),
    offTouchEnd: unregisterTouch("onTouchEnd"),
    offTouchCancel: unregisterTouch("onTouchCancel"),
    onShow(listener) {
      showHandlers.push(listener);
    },
    onHide(listener) {
      hideHandlers.push(listener);
    },
    offShow(listener) {
      const index = showHandlers.indexOf(listener);
      if (index >= 0) {
        showHandlers.splice(index, 1);
      }
    },
    offHide(listener) {
      const index = hideHandlers.indexOf(listener);
      if (index >= 0) {
        hideHandlers.splice(index, 1);
      }
    },
    getStorageSync(key) {
      return storage.get(key);
    },
    setStorageSync(key, value) {
      storage.set(key, value);
    },
    removeStorageSync(key) {
      storage.delete(key);
    },
    createInnerAudioContext() {
      return audio.context;
    },
    vibrateShort(options) {
      vibration.push({ type: "short", options });
    },
    vibrateLong() {
      vibration.push({ type: "long" });
    },
  };

  return host;
}

test("Douyin adapter success paths route through the injected host", async () => {
  const host = createHostMock();
  const platform = createDouyinPlatform(host);

  const info = platform.canvas.getSystemInfo();
  assert.equal(info.ok, true);
  assert.equal(info.value.platform, "android");

  const created = platform.canvas.createCanvas();
  assert.equal(created.ok, true);
  created.value.width = 750;
  created.value.height = 1334;
  assert.equal(host.canvas.width, 750);
  assert.equal(host.canvas.height, 1334);
  assert.deepEqual(created.value.getContext("2d"), { id: "ctx" });

  const phases = [];
  const touch = platform.input.onTouch((phase, event) => {
    phases.push([phase, event.timeStamp]);
  });
  assert.equal(touch.ok, true);
  host.emitTouch("onTouchStart", { timeStamp: 1, touches: [] });
  host.emitTouch("onTouchMove", { timeStamp: 2, touches: [] });
  host.emitTouch("onTouchEnd", { timeStamp: 3, changedTouches: [] });
  host.emitTouch("onTouchCancel", { timeStamp: 4, changedTouches: [] });
  assert.deepEqual(phases, [
    ["start", 1],
    ["move", 2],
    ["end", 3],
    ["cancel", 4],
  ]);
  touch.value.dispose();
  host.emitTouch("onTouchStart", { timeStamp: 5 });
  assert.equal(phases.length, 4);

  const shows = [];
  let hides = 0;
  const show = platform.lifecycle.onShow((options) => {
    shows.push(options);
  });
  const hide = platform.lifecycle.onHide(() => {
    hides += 1;
  });
  assert.equal(show.ok, true);
  assert.equal(hide.ok, true);
  host.emitShow({ scene: 1001, showFrom: 2 });
  host.emitHide();
  assert.deepEqual(shows, [{ scene: 1001, showFrom: 2 }]);
  assert.equal(hides, 1);
  show.value.dispose();
  hide.value.dispose();
  host.emitShow({ scene: 1002 });
  host.emitHide();
  assert.equal(shows.length, 1);
  assert.equal(hides, 1);

  assert.equal(platform.storage.getItem("missing").value, null);
  assert.equal(platform.storage.setItem("k", "v").ok, true);
  assert.equal(platform.storage.getItem("k").value, "v");
  assert.equal(platform.storage.removeItem("k").ok, true);
  assert.equal(platform.storage.getItem("k").value, null);

  const createdAudio = platform.audio.createAudio({
    src: "bgm.mp3",
    loop: true,
    autoplay: false,
    volume: 0.5,
  });
  assert.equal(createdAudio.ok, true);
  assert.equal(host.audio.src, "bgm.mp3");
  assert.equal(host.audio.loop, true);
  assert.equal(host.audio.volume, 0.5);
  assert.equal(createdAudio.value.play().ok, true);
  assert.equal(createdAudio.value.pause().ok, true);
  assert.equal(createdAudio.value.stop().ok, true);
  assert.deepEqual(host.audio.calls, ["play", "pause", "stop"]);
  const errors = [];
  const audioError = createdAudio.value.onError((error) => {
    errors.push(error);
  });
  assert.equal(audioError.ok, true);
  host.audio.errorListeners[0]({ errCode: 1001, errMsg: "decode failed" });
  assert.deepEqual(errors, [
    { code: 1001, message: "decode failed" },
  ]);
  audioError.value.dispose();
  assert.equal(host.audio.errorListeners.length, 0);
  createdAudio.value.destroy();
  assert.equal(host.audio.destroyed, true);

  assert.equal(platform.vibration.vibrateShort("heavy").ok, true);
  assert.equal(platform.vibration.vibrateLong().ok, true);
  assert.deepEqual(host.vibration, [
    { type: "short", options: { type: "heavy" } },
    { type: "long" },
  ]);
});

test("Douyin getSystemInfo attaches real capsule layout when available", () => {
  const host = createHostMock();
  host.getMenuButtonLayout = () => ({
    left: 300,
    right: 360,
    top: 40,
    bottom: 72,
    width: 60,
    height: 32,
  });
  const platform = createDouyinPlatform(host);
  const info = platform.canvas.getSystemInfo();
  assert.equal(info.ok, true);
  assert.deepEqual(info.value.capsule, {
    left: 300,
    right: 360,
    top: 40,
    bottom: 72,
    width: 60,
    height: 32,
  });
  const noCapsuleHost = createHostMock();
  const noCapsule = createDouyinPlatform(noCapsuleHost).canvas.getSystemInfo();
  assert.equal(noCapsule.ok, true);
  assert.equal(noCapsule.value.capsule, undefined);
});

test("Douyin getSystemInfo falls back to bounding-rect API and normalizes physical px", () => {
  const host = createHostMock();
  host.getMenuButtonBoundingClientRect = () => ({
    left: 600,
    right: 720,
    top: 40,
    bottom: 104,
    width: 120,
    height: 64,
  });
  const platform = createDouyinPlatform(host);
  const info = platform.canvas.getSystemInfo();
  assert.equal(info.ok, true);
  assert.deepEqual(info.value.capsule, {
    left: 300,
    right: 360,
    top: 20,
    bottom: 52,
    width: 60,
    height: 32,
  });
});

test("Douyin getStorageSync empty string is treated as missing save slot", () => {
  const host = createHostMock();
  host.getStorageSync = () => "";
  const platform = createDouyinPlatform(host);
  const read = platform.storage.getItem("czdjs.save.slot.a");
  assert.equal(read.ok, true);
  assert.equal(read.value, null);
});

test("missing host methods return unavailable without throwing", () => {
  const empty = createDouyinPlatform({});
  assert.equal(empty.canvas.getSystemInfo().code, "unavailable");
  assert.equal(empty.canvas.createCanvas().code, "unavailable");
  assert.equal(empty.input.onTouch(() => {}).code, "unavailable");
  assert.equal(empty.lifecycle.onShow(() => {}).code, "unavailable");
  assert.equal(empty.lifecycle.onHide(() => {}).code, "unavailable");
  assert.equal(empty.storage.getItem("k").code, "unavailable");
  assert.equal(empty.storage.setItem("k", "v").code, "unavailable");
  assert.equal(empty.storage.removeItem("k").code, "unavailable");
  assert.equal(empty.audio.createAudio().code, "unavailable");
  assert.equal(empty.vibration.vibrateShort().code, "unavailable");
  assert.equal(empty.vibration.vibrateLong().code, "unavailable");

  const fallback = createDouyinPlatform();
  assert.equal(fallback.canvas.createCanvas().code, "unavailable");
});

test("host exceptions map to cancelled/timeout/permission/unavailable/failed", () => {
  const host = createHostMock();
  host.setStorageSync = () => {
    throw { errMsg: "setStorageSync:fail cancel" };
  };
  host.getStorageSync = () => {
    throw new Error("request timeout");
  };
  host.vibrateShort = () => {
    throw { errMsg: "vibrateShort:fail auth deny" };
  };
  host.createInnerAudioContext = () => {
    throw { errMsg: "createInnerAudioContext:fail not support" };
  };
  host.createCanvas = () => {
    throw new Error("unexpected canvas failure");
  };
  host.onShow = () => {
    throw { errMsg: "permission denied" };
  };

  const platform = createDouyinPlatform(host);
  assert.equal(platform.storage.setItem("k", "v").code, "cancelled");
  assert.equal(platform.storage.getItem("k").code, "timeout");
  assert.equal(platform.vibration.vibrateShort().code, "no_permission");
  assert.equal(platform.audio.createAudio().code, "unavailable");
  assert.equal(platform.canvas.createCanvas().code, "failed");
  assert.equal(platform.lifecycle.onShow(() => {}).code, "no_permission");
});

test("partial touch registration rolls back already registered listeners", () => {
  const host = createHostMock();
  let removed = 0;
  host.offTouchStart = () => {
    removed += 1;
  };
  host.offTouchMove = () => {
    removed += 1;
  };
  host.offTouchEnd = () => {
    removed += 1;
  };
  delete host.onTouchCancel;

  const platform = createDouyinPlatform(host);
  const result = platform.input.onTouch(() => {});
  assert.equal(result.ok, false);
  assert.equal(result.code, "unavailable");
  assert.equal(removed, 3);
});

test("Douyin keyboard adapter maps showKeyboard, hideKeyboard and keyboard event subscriptions", async () => {
  const listeners = {
    onKeyboardInput: [],
    offKeyboardInput: [],
    onKeyboardConfirm: [],
    offKeyboardConfirm: [],
    onKeyboardComplete: [],
    offKeyboardComplete: [],
  };
  const calls = [];
  const host = {
    showKeyboard(options) {
      calls.push({ name: "show", options });
      options.success?.({});
    },
    hideKeyboard(options) {
      calls.push({ name: "hide", options });
      options?.success?.({});
    },
    onKeyboardInput(listener) {
      listeners.onKeyboardInput.push(listener);
    },
    offKeyboardInput(listener) {
      listeners.offKeyboardInput.push(listener);
    },
    onKeyboardConfirm(listener) {
      listeners.onKeyboardConfirm.push(listener);
    },
    offKeyboardConfirm(listener) {
      listeners.offKeyboardConfirm.push(listener);
    },
    onKeyboardComplete(listener) {
      listeners.onKeyboardComplete.push(listener);
    },
    offKeyboardComplete(listener) {
      listeners.offKeyboardComplete.push(listener);
    },
  };
  const platform = createDouyinPlatform(host);
  const events = [];
  const inputSub = platform.keyboard.onInput((event) => events.push(["input", event.value]));
  const confirmSub = platform.keyboard.onConfirm((event) => events.push(["confirm", event.value]));
  const completeSub = platform.keyboard.onComplete((event) => events.push(["complete", event.value]));
  assert.equal(inputSub.ok, true);
  assert.equal(confirmSub.ok, true);
  assert.equal(completeSub.ok, true);
  const shown = await platform.keyboard.show({
    defaultValue: "主公1234",
    maxLength: 12,
    confirmType: "done",
  });
  assert.equal(shown.ok, true);
  assert.deepEqual(calls[0].options, {
    defaultValue: "主公1234",
    maxLength: 12,
    multiple: false,
    confirmHold: false,
    confirmType: "done",
    success: calls[0].options.success,
    fail: calls[0].options.fail,
  });
  for (const listener of listeners.onKeyboardInput) listener({ value: "新名" });
  for (const listener of listeners.onKeyboardConfirm) listener({ value: "新名" });
  for (const listener of listeners.onKeyboardComplete) listener({ value: "新名" });
  assert.deepEqual(events, [
    ["input", "新名"],
    ["confirm", "新名"],
    ["complete", "新名"],
  ]);
  assert.equal(platform.keyboard.hide().ok, true);
  assert.equal(calls[1].name, "hide");
  inputSub.value.dispose();
  confirmSub.value.dispose();
  completeSub.value.dispose();
  assert.equal(listeners.offKeyboardInput.length, 1);
  assert.equal(listeners.offKeyboardConfirm.length, 1);
  assert.equal(listeners.offKeyboardComplete.length, 1);

  const missing = createDouyinPlatform({});
  assert.equal((await missing.keyboard.show({ defaultValue: "", maxLength: 12 })).code, "unavailable");
  assert.equal(missing.keyboard.hide().code, "unavailable");
  assert.equal(missing.keyboard.onInput(() => {}).code, "unavailable");
});

test("Douyin clipboard adapter wraps tt.setClipboardData and degrades error codes to failure", async () => {
  const payloads = [];
  const host = {
    setClipboardData(options) {
      payloads.push(options.data);
      options.success?.({ errMsg: "setClipboardData:ok" });
    },
  };
  const platform = createDouyinPlatform(host);
  const done = await platform.clipboard.setText("local_clipboard_id");
  assert.equal(done.ok, true);
  assert.deepEqual(payloads, ["local_clipboard_id"]);

  for (const code of [21000, 20000, 20001]) {
    const mapped = await createDouyinPlatform({
      setClipboardData(options) {
        options.fail?.({ errCode: code, errMsg: `setClipboardData:fail ${code}` });
      },
    }).clipboard.setText("x");
    assert.equal(mapped.ok, false);
    assert.equal(mapped.code, "failed");
  }
  for (const code of [104179, 104180, 104190, 104194]) {
    const mapped = await createDouyinPlatform({
      setClipboardData(options) {
        options.fail?.({ errCode: code, errMsg: `setClipboardData:fail ${code}` });
      },
    }).clipboard.setText("x");
    assert.equal(mapped.ok, false);
    assert.equal(mapped.code, "no_permission");
  }
  const missing = await createDouyinPlatform({}).clipboard.setText("x");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "unavailable");
  const thrown = await createDouyinPlatform({
    setClipboardData() {
      throw new Error("host boom");
    },
  }).clipboard.setText("x");
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "failed");
});
