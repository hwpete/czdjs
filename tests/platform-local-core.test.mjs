import test from "node:test";
import assert from "node:assert/strict";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createCoreSession } from "../src/core/session.ts";

const FAILURE_CODES = [
  "cancelled",
  "timeout",
  "failed",
  "unavailable",
  "no_permission",
];

test("local fake success paths cover every capability without a real host", () => {
  const fake = createLocalPlatform({
    initialStorage: { seed: "1" },
  });

  const info = fake.canvas.getSystemInfo();
  assert.equal(info.ok, true);
  assert.equal(info.value.platform, "node");

  const canvas = fake.canvas.createCanvas();
  assert.equal(canvas.ok, true);
  canvas.value.width = 375;
  canvas.value.height = 667;
  assert.equal(canvas.value.width, 375);
  assert.equal(canvas.value.height, 667);
  const context = canvas.value.getContext("2d");
  assert.ok(context);
  context.fillRect(0, 0, 1, 1);

  const touches = [];
  const touchSub = fake.input.onTouch((phase, event) => {
    touches.push([phase, event.timeStamp]);
  });
  assert.equal(touchSub.ok, true);
  fake.emitTouch("start", { timeStamp: 10 });
  fake.emitTouch("cancel", { timeStamp: 11 });
  assert.deepEqual(touches, [
    ["start", 10],
    ["cancel", 11],
  ]);
  touchSub.value.dispose();
  fake.emitTouch("end", { timeStamp: 12 });
  assert.equal(touches.length, 2);

  const shows = [];
  let hides = 0;
  const showSub = fake.lifecycle.onShow((options) => shows.push(options));
  const hideSub = fake.lifecycle.onHide(() => {
    hides += 1;
  });
  assert.equal(showSub.ok, true);
  assert.equal(hideSub.ok, true);
  fake.emitShow({ scene: 1001 });
  fake.emitHide();
  assert.deepEqual(shows, [{ scene: 1001 }]);
  assert.equal(hides, 1);
  showSub.value.dispose();
  hideSub.value.dispose();
  fake.emitShow({ scene: 1002 });
  fake.emitHide();
  assert.equal(shows.length, 1);
  assert.equal(hides, 1);

  assert.equal(fake.storage.getItem("seed").value, "1");
  assert.equal(fake.storage.getItem("none").value, null);
  assert.equal(fake.storage.setItem("k", "v").ok, true);
  assert.equal(fake.storage.getItem("k").value, "v");
  assert.equal(fake.storage.removeItem("k").ok, true);
  assert.equal(fake.storage.getItem("k").value, null);

  const audio = fake.audio.createAudio({ src: "a.mp3" });
  assert.equal(audio.ok, true);
  assert.equal(audio.value.play().ok, true);
  assert.equal(audio.value.pause().ok, true);
  assert.equal(audio.value.stop().ok, true);
  const audioErrors = [];
  const errorSub = audio.value.onError((error) => audioErrors.push(error));
  assert.equal(errorSub.ok, true);
  fake.emitAudioError({ code: 7, message: "local audio error" });
  assert.deepEqual(audioErrors, [
    { code: 7, message: "local audio error" },
  ]);
  errorSub.value.dispose();
  fake.emitAudioError({ code: 8, message: "ignored" });
  assert.equal(audioErrors.length, 1);
  audio.value.destroy();

  assert.equal(fake.vibration.vibrateShort("light").ok, true);
  assert.equal(fake.vibration.vibrateLong().ok, true);

  assert.ok(fake.calls.some((call) => call.method === "storage.setItem"));
  assert.ok(fake.calls.some((call) => call.method === "audio.play"));
  assert.ok(
    fake.calls.some((call) => call.method === "vibration.vibrateLong"),
  );
});

test("local fake clipboard records setText and supports failure injection", async () => {
  const fake = createLocalPlatform();
  const success = await fake.clipboard.setText("local_player_id");
  assert.equal(success.ok, true);
  const call = fake.calls.find((entry) => entry.method === "clipboard.setText");
  assert.deepEqual(call.args, ["local_player_id"]);
  fake.failNext("clipboard.setText", "no_permission", "denied");
  const failed = await fake.clipboard.setText("x");
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "no_permission");
});

test("local fake injects every failure code on each capability", () => {
  for (const code of FAILURE_CODES) {
    const fake = createLocalPlatform({
      initialStorage: { keep: "old" },
    });

    fake.failNext("canvas.createCanvas", code);
    assert.equal(fake.canvas.createCanvas().code, code);

    fake.failNext("canvas.getSystemInfo", code);
    assert.equal(fake.canvas.getSystemInfo().code, code);

    fake.failNext("input.onTouch", code);
    const touchSub = fake.input.onTouch(() => {});
    assert.equal(touchSub.code, code);

    fake.failNext("lifecycle.onShow", code);
    assert.equal(fake.lifecycle.onShow(() => {}).code, code);

    fake.failNext("lifecycle.onHide", code);
    assert.equal(fake.lifecycle.onHide(() => {}).code, code);

    fake.failNext("storage.getItem", code);
    assert.equal(fake.storage.getItem("keep").code, code);

    fake.failNext("storage.setItem", code);
    assert.equal(fake.storage.setItem("keep", "new").code, code);
    assert.equal(fake.storage.getItem("keep").value, "old");

    fake.failNext("storage.removeItem", code);
    assert.equal(fake.storage.removeItem("keep").code, code);
    assert.equal(fake.storage.getItem("keep").value, "old");

    fake.failNext("audio.createAudio", code);
    assert.equal(fake.audio.createAudio().code, code);

    const audio = fake.audio.createAudio();
    assert.equal(audio.ok, true);
    fake.failNext("audio.play", code);
    assert.equal(audio.value.play().code, code);
    fake.failNext("audio.pause", code);
    assert.equal(audio.value.pause().code, code);
    fake.failNext("audio.stop", code);
    assert.equal(audio.value.stop().code, code);
    fake.failNext("audio.onError", code);
    assert.equal(audio.value.onError(() => {}).code, code);

    fake.failNext("vibration.vibrateShort", code);
    assert.equal(fake.vibration.vibrateShort().code, code);
    fake.failNext("vibration.vibrateLong", code);
    assert.equal(fake.vibration.vibrateLong().code, code);
  }
});

test("core session keeps state intact when host failures are injected", () => {
  const fake = createLocalPlatform();
  const session = createCoreSession(fake);

  assert.deepEqual(session.getState(), {
    schemaVersion: 1,
    visible: true,
    touchCount: 0,
    lastTouchPhase: null,
    audioState: "idle",
    storage: {},
    revision: 0,
  });

  assert.equal(session.writeStorage("progress", "1").ok, true);
  const saved = session.getState();
  assert.equal(saved.storage.progress, "1");
  assert.equal(saved.revision, 1);

  for (const code of FAILURE_CODES) {
    const before = session.getState();
    fake.failNext("storage.setItem", code);
    const write = session.writeStorage("progress", "2");
    assert.equal(write.ok, false);
    assert.equal(write.code, code);
    assert.equal(session.getState(), before);

    fake.failNext("storage.getItem", code);
    const read = session.readStorage("progress");
    assert.equal(read.ok, false);
    assert.equal(read.code, code);
    assert.equal(session.getState(), before);

    fake.failNext("storage.removeItem", code);
    const remove = session.removeStorage("progress");
    assert.equal(remove.ok, false);
    assert.equal(remove.code, code);
    assert.equal(session.getState(), before);
  }
  assert.equal(session.getState().storage.progress, "1");
  assert.equal(fake.storage.getItem("progress").value, "1");

  fake.failNext("input.onTouch", "no_permission");
  const failedInput = session.bindInput();
  assert.equal(failedInput.ok, false);
  assert.equal(failedInput.code, "no_permission");
  assert.equal(session.getState().revision, 1);

  fake.failNext("lifecycle.onShow", "timeout");
  const failedShow = session.bindLifecycle();
  assert.equal(failedShow.ok, false);
  assert.equal(failedShow.code, "timeout");
  assert.equal(session.getState().revision, 1);

  const partialFake = createLocalPlatform();
  const partialSession = createCoreSession(partialFake);
  partialFake.failNext("lifecycle.onShow", "no_permission");
  const showFailed = partialSession.bindLifecycle();
  assert.equal(showFailed.ok, false);
  assert.equal(showFailed.code, "no_permission");
  assert.equal(partialSession.getState().revision, 0);

  partialFake.failNext("lifecycle.onHide", "timeout");
  const hideFailed = partialSession.bindLifecycle();
  assert.equal(hideFailed.ok, false);
  assert.equal(hideFailed.code, "timeout");
  partialFake.emitShow({ scene: 1001 });
  assert.equal(partialSession.getState().revision, 0);
  assert.equal(partialSession.getState().visible, true);
});

test("core session success paths update state only after platform ok", () => {
  const fake = createLocalPlatform();
  const session = createCoreSession(fake);

  assert.equal(session.bindInput().ok, true);
  fake.emitTouch("start", { changedTouches: [{ identifier: 1 }] });
  assert.equal(session.getState().touchCount, 1);
  assert.equal(session.getState().lastTouchPhase, "start");
  fake.emitTouch("cancel", {});
  assert.equal(session.getState().touchCount, 2);
  assert.equal(session.getState().lastTouchPhase, "cancel");

  assert.equal(session.bindLifecycle().ok, true);
  fake.emitHide();
  assert.equal(session.getState().visible, false);
  fake.emitShow({ scene: 1001 });
  assert.equal(session.getState().visible, true);

  const noAudio = session.playAudio();
  assert.equal(noAudio.ok, false);
  assert.equal(noAudio.code, "unavailable");
  assert.equal(session.getState().audioState, "idle");

  fake.failNext("audio.createAudio", "unavailable");
  const failedCreate = session.startAudio();
  assert.equal(failedCreate.ok, false);
  assert.equal(failedCreate.code, "unavailable");
  assert.equal(session.getState().audioState, "idle");

  const created = session.startAudio({ src: "bgm.mp3" });
  assert.equal(created.ok, true);
  const beforePlayFailure = session.getState();
  fake.failNext("audio.play", "no_permission");
  const failedPlay = session.playAudio();
  assert.equal(failedPlay.ok, false);
  assert.equal(failedPlay.code, "no_permission");
  assert.equal(session.getState(), beforePlayFailure);

  assert.equal(session.playAudio().ok, true);
  assert.equal(session.getState().audioState, "playing");
  const beforePauseFailure = session.getState();
  fake.failNext("audio.pause", "timeout");
  const failedPause = session.pauseAudio();
  assert.equal(failedPause.ok, false);
  assert.equal(failedPause.code, "timeout");
  assert.equal(session.getState(), beforePauseFailure);
  assert.equal(session.pauseAudio().ok, true);
  assert.equal(session.getState().audioState, "paused");
  assert.equal(session.stopAudio().ok, true);
  assert.equal(session.getState().audioState, "idle");

  const beforeVibration = session.getState();
  fake.failNext("vibration.vibrateShort", "no_permission");
  const failedVibration = session.vibrateShort("heavy");
  assert.equal(failedVibration.ok, false);
  assert.equal(failedVibration.code, "no_permission");
  assert.equal(session.getState(), beforeVibration);
  assert.equal(session.vibrateShort("light").ok, true);
  assert.equal(session.vibrateLong().ok, true);
  assert.equal(session.getState(), beforeVibration);

  assert.equal(session.writeStorage("progress", "2").ok, true);
  assert.equal(session.readStorage("progress").value, "2");
  assert.equal(session.getState().storage.progress, "2");
  assert.equal(session.removeStorage("progress").ok, true);
  assert.equal(session.getState().storage.progress, undefined);

  session.dispose();
});
