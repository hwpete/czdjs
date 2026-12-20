import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIRM_DEMO_ENTRIES,
  CONFIRM_DEMO_PAGE_ID,
  CONFIRM_DEMO_ROUND_SECONDS,
  CONFIRM_DEMO_TITLE,
  CONFIRM_SCENE_DEFINITIONS,
  CONFIRM_SCENE_ORDER,
  bootConfirmDemoApp,
  computeConfirmDemoLayout,
  computeConfirmLayout,
  createConfirmDialogOverlay,
  createConfirmDemoApp,
  createConfirmScene,
  drawConfirmDialog,
  getConfirmScene,
  hitTestConfirm,
  openClearSaveConfirm,
  openConfirmScene,
  openExitConfirm,
  openQuitGameConfirm,
  openRestoreDefaultsConfirm,
} from "../src/view/pages/index.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  COLOR_TOKENS,
  createTheme,
  resolveButtonVisual,
  token,
} from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createRecordingContext() {
  const ops = [];
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        globalAlpha: this.globalAlpha,
      };
      if (op === "fillText") {
        entry.text = args[0];
        entry.font = this.font;
        entry.textAlign = this.textAlign;
        entry.textBaseline = this.textBaseline;
      }
      ops.push(entry);
    };
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    fill: make("fill"),
    stroke: make("stroke"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderedTexts(ops) {
  return ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => String(entry.text));
}

function createManualScheduler() {
  let nextId = 1;
  const pending = new Map();
  return {
    request(callback) {
      const id = nextId;
      nextId += 1;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    runOnce() {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) {
        callback();
      }
    },
  };
}

function touchEvent(x, y, id = 1) {
  return { changedTouches: [{ identifier: id, screenX: x, screenY: y }] };
}

function tapLogical(fake, logicalX, logicalY) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y));
  fake.emitTouch("end", touchEvent(x, y));
}

function inputAt(logicalX, logicalY) {
  return {
    type: "tap",
    x: logicalX,
    y: logicalY,
    screenX: logicalX * 0.5,
    screenY: logicalY * 0.5,
    pointerId: 1,
    timestamp: 1000,
    durationMs: 50,
  };
}

function renderFrame(now = 0) {
  return {
    context: createRecordingContext().context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  };
}

test("SCR-13 and OVL-04 scene definitions match state table copy and focus rules", () => {
  const exit = CONFIRM_SCENE_DEFINITIONS["SCR13-E01"];
  assert.equal(exit.screenId, "SCR-13");
  assert.equal(exit.stateId, "SCR13-E01");
  assert.equal(exit.title, "退出本局？");
  assert.equal(exit.cancelLabel, "继续对局");
  assert.equal(exit.confirmLabel, "退出并结算");
  assert.equal(exit.tone, "danger");
  assert.equal(exit.defaultAction, "cancel");
  assert.equal(exit.dismissible, true);
  assert.equal(exit.showCountdown, true);
  for (const phrase of ["无奖励", "不计战绩", "不清养成", "掉局不掉碎片"]) {
    assert.ok(exit.message.includes(phrase), `SCR-13 说明缺少「${phrase}」`);
  }
  assert.match(exit.caseId, /UI-AC-47/);

  const quit = CONFIRM_SCENE_DEFINITIONS["quit-game"];
  assert.equal(quit.title, "退出游戏？");
  assert.equal(quit.screenId, "OVL-04");
  assert.equal(quit.tone, "danger");
  assert.equal(quit.defaultAction, "cancel");
  assert.equal(quit.showCountdown, false);

  const cancelMatch = CONFIRM_SCENE_DEFINITIONS["cancel-match"];
  assert.equal(cancelMatch.tone, "default");
  assert.equal(cancelMatch.defaultAction, "cancel");
  assert.equal(cancelMatch.cancelLabel, "继续匹配");
  assert.equal(cancelMatch.confirmLabel, "取消并返回主界面");

  const restore = CONFIRM_SCENE_DEFINITIONS["restore-defaults"];
  assert.equal(restore.tone, "default");
  assert.equal(restore.defaultAction, "cancel");
  assert.match(restore.message, /仅重置.*偏好.*不清除养成/);

  const clear = CONFIRM_SCENE_DEFINITIONS["clear-save"];
  assert.equal(clear.tone, "danger");
  assert.equal(clear.defaultAction, "cancel");
  assert.match(clear.message, /清除局外进度.*重建默认档案.*不可恢复/);

  assert.deepEqual(
    [...CONFIRM_SCENE_ORDER],
    [
      "SCR13-E01",
      "quit-game",
      "cancel-match",
      "restore-defaults",
      "clear-save",
    ],
  );
  for (const id of CONFIRM_SCENE_ORDER) {
    const scene = getConfirmScene(id);
    assert.equal(scene.id, id);
    assert.equal(scene.screenId === "SCR-13" || scene.screenId === "OVL-04", true);
    assert.equal(scene.defaultAction, "cancel");
    assert.equal(scene.dismissible, true);
  }
  assert.equal(getConfirmScene(exit), exit);
  assert.throws(() => getConfirmScene("missing-scene"), RangeError);
});

test("createConfirmScene applies safe OVL-04 defaults and validates copy", () => {
  const scene = createConfirmScene({
    title: "解锁武将？",
    message: "消耗碎片解锁该武将。",
  });
  assert.equal(scene.screenId, "OVL-04");
  assert.equal(scene.tone, "default");
  assert.equal(scene.defaultAction, "cancel");
  assert.equal(scene.dismissible, true);
  assert.equal(scene.showCountdown, false);
  assert.equal(scene.confirmLabel, "确认");
  assert.equal(scene.cancelLabel, "取消");
  assert.equal(Object.isFrozen(scene), true);

  const explicit = createConfirmScene({
    id: "custom-confirm",
    title: "覆盖存档？",
    message: "将使用新存档覆盖旧存档。",
    confirmLabel: "覆盖",
    cancelLabel: "返回",
    tone: "danger",
    defaultAction: "confirm",
    dismissible: false,
  });
  assert.equal(explicit.id, "custom-confirm");
  assert.equal(explicit.tone, "danger");
  assert.equal(explicit.defaultAction, "confirm");
  assert.equal(explicit.dismissible, false);

  assert.throws(
    () => createConfirmScene({ title: " ", message: "说明" }),
    TypeError,
  );
  assert.throws(
    () => createConfirmScene({ title: "标题", message: "" }),
    TypeError,
  );
});

test("confirm layout keeps one card, 88-high buttons, countdown and safe areas", () => {
  const preferencesMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  for (const preferences of preferencesMatrix) {
    const theme = createTheme(preferences);
    for (const id of CONFIRM_SCENE_ORDER) {
      const scene = CONFIRM_SCENE_DEFINITIONS[id];
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        for (const remainingSeconds of scene.showCountdown
          ? [15, 12, 5, 0, null]
          : [null]) {
          const layout = computeConfirmLayout(theme, scene, {
            ...insets,
            remainingSeconds,
          });
          assert.equal(layout.scene.id, id);
          assert.equal(layout.safeTop, insets.safeTop);
          assert.equal(layout.safeBottom, insets.safeBottom);
          assert.equal(
            layout.cardRect.x + layout.cardRect.width / 2,
            LOGICAL_WIDTH / 2,
          );
          assert.ok(layout.cardRect.width <= 590);
          assert.ok(layout.cardRect.x >= 0);
          assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
          assert.ok(layout.cardRect.y >= insets.safeTop);
          assert.ok(
            layout.cardRect.y + layout.cardRect.height <=
              LOGICAL_HEIGHT - insets.safeBottom,
          );
          assert.equal(layout.titleLines.join(""), scene.title);
          assert.equal(layout.messageLines.join(""), scene.message);
          assert.ok(layout.messageLines.length <= 4);
          assert.equal(layout.cancelLabel, scene.cancelLabel);
          assert.equal(layout.confirmLabel, scene.confirmLabel);
          assert.equal(
            layout.confirmVariant,
            scene.tone === "danger" ? "danger" : "primary",
          );
          assert.equal(layout.cancelFocused, scene.defaultAction === "cancel");
          assert.equal(layout.confirmFocused, scene.defaultAction === "confirm");

          const buttons = [layout.cancelRect, layout.confirmRect];
          for (const rect of buttons) {
            assert.equal(rect.height, 88);
            assert.ok(rect.width >= 88);
            assert.ok(rect.x >= layout.cardRect.x);
            assert.ok(
              rect.x + rect.width <=
                layout.cardRect.x + layout.cardRect.width,
            );
            assert.ok(rect.y >= layout.messageY);
            assert.ok(
              rect.y + rect.height <=
                layout.cardRect.y + layout.cardRect.height,
            );
          }
          assert.ok(
            layout.cancelRect.x + layout.cancelRect.width <
              layout.confirmRect.x,
          );

          if (scene.showCountdown && remainingSeconds !== null) {
            assert.ok(layout.countdownRect);
            assert.equal(layout.countdownLabel, `剩余 ${remainingSeconds}s`);
            assert.equal(layout.countdownUrgent, remainingSeconds <= 5);
            assert.ok(layout.countdownRect.y >= insets.safeTop);
            assert.ok(
              layout.countdownRect.y + layout.countdownRect.height <=
                layout.cardRect.y,
            );
            assert.ok(layout.countdownRect.width <= layout.cardRect.width);
          } else {
            assert.equal(layout.countdownRect, null);
            assert.equal(layout.countdownLabel, null);
            assert.equal(layout.countdownUrgent, false);
          }
        }
      }
    }
  }
});

test("confirm rendering shows title, consequence copy, live countdown and button tones", () => {
  const theme = createTheme();
  const exit = getConfirmScene("SCR13-E01");
  const layout = computeConfirmLayout(theme, exit, { remainingSeconds: 12 });
  const { context, ops } = createRecordingContext();
  drawConfirmDialog(context, theme, layout);
  const texts = renderedTexts(ops);

  for (const line of layout.titleLines) {
    assert.ok(texts.includes(line));
  }
  for (const line of layout.messageLines) {
    assert.ok(texts.includes(line));
  }
  for (const phrase of ["无奖励", "不计战绩", "不清养成"]) {
    assert.ok(layout.messageLines.join("").includes(phrase));
  }
  assert.ok(texts.includes("继续对局"));
  assert.ok(texts.includes("退出并结算"));
  assert.ok(texts.includes("剩余 12s"));
  assert.equal(texts.includes("默认焦点"), false);

  assert.ok(
    ops.some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.args[2] === LOGICAL_WIDTH &&
        entry.args[3] === LOGICAL_HEIGHT &&
        entry.fillStyle === theme.colors["bg/overlay"],
    ),
    "draws one full-screen blocking mask",
  );

  const dangerVisual = resolveButtonVisual(theme, {
    rect: layout.confirmRect,
    label: layout.confirmLabel,
    variant: layout.confirmVariant,
    state: "normal",
  });
  assert.equal(dangerVisual.border, COLOR_TOKENS["sem/danger"]);
  assert.notEqual(dangerVisual.fill, COLOR_TOKENS["action/primary"]);
  const cancelVisual = resolveButtonVisual(theme, {
    rect: layout.cancelRect,
    label: layout.cancelLabel,
    variant: layout.cancelVariant,
    state: "focused",
  });
  assert.equal(cancelVisual.showFocusRing, true);

  const restoreLayout = computeConfirmLayout(theme, "restore-defaults");
  const restoreVisual = resolveButtonVisual(theme, {
    rect: restoreLayout.confirmRect,
    label: restoreLayout.confirmLabel,
    variant: restoreLayout.confirmVariant,
  });
  assert.equal(restoreVisual.fill, COLOR_TOKENS["action/primary"]);
  assert.equal(restoreVisual.border, COLOR_TOKENS["action/primary"]);
  assert.equal(restoreLayout.cancelFocused, true);

  const hitLayout = computeConfirmLayout(theme, exit, { remainingSeconds: 12 });
  assert.equal(
    hitTestConfirm(
      hitLayout,
      hitLayout.confirmRect.x + hitLayout.confirmRect.width / 2,
      hitLayout.confirmRect.y + hitLayout.confirmRect.height / 2,
    ),
    "confirm",
  );
  assert.equal(
    hitTestConfirm(
      hitLayout,
      hitLayout.cancelRect.x + hitLayout.cancelRect.width / 2,
      hitLayout.cancelRect.y + hitLayout.cancelRect.height / 2,
    ),
    "cancel",
  );
  assert.equal(hitTestConfirm(hitLayout, 4, 4), "mask");
  assert.equal(
    hitTestConfirm(hitLayout, hitLayout.cardRect.x + 4, hitLayout.cardRect.y + 4),
    null,
  );
});

test("createConfirmDialogOverlay settles once for confirm/cancel/mask/back and respects non-dismissible", () => {
  const theme = createTheme();
  const events = [];
  const overlay = createConfirmDialogOverlay(theme, "SCR13-E01", {
    remainingSeconds: () => 12,
    onResolve(event) {
      events.push(event);
    },
  });
  assert.equal(overlay.modal, true);
  assert.equal(overlay.dismissible, true);
  assert.equal(overlay.isSettled(), false);
  overlay.render(renderFrame(0));
  const layout = computeConfirmLayout(theme, "SCR13-E01", {
    remainingSeconds: 12,
  });

  assert.equal(
    overlay.onInput(
      inputAt(
        layout.cancelRect.x + layout.cancelRect.width / 2,
        layout.cancelRect.y + layout.cancelRect.height / 2,
      ),
    ),
    true,
  );
  assert.equal(overlay.isSettled(), true);
  assert.equal(overlay.getState().outcomeKind, "cancel");
  assert.equal(overlay.getState().outcomeReason, "cancel");
  assert.equal(overlay.getState().cancelCalls, 1);
  assert.equal(overlay.getState().confirmCalls, 0);
  assert.equal(events.length, 1);

  overlay.onInput(
    inputAt(
      layout.confirmRect.x + layout.confirmRect.width / 2,
      layout.confirmRect.y + layout.confirmRect.height / 2,
    ),
  );
  overlay.handleBack();
  overlay.onClose();
  assert.equal(events.length, 1, "settled dialog ignores later input/back/close");
  assert.equal(overlay.getState().confirmCalls, 0);

  for (const [name, trigger, expectedReason, expectedKind] of [
    [
      "confirm",
      (dialog, l) =>
        dialog.onInput(
          inputAt(
            l.confirmRect.x + l.confirmRect.width / 2,
            l.confirmRect.y + l.confirmRect.height / 2,
          ),
        ),
      "confirm",
      "confirm",
    ],
    [
      "mask",
      (dialog) => dialog.onInput(inputAt(4, 4)),
      "mask",
      "cancel",
    ],
    ["back", (dialog) => dialog.handleBack(), "back", "cancel"],
  ]) {
    const seen = [];
    const dialog = createConfirmDialogOverlay(theme, "SCR13-E01", {
      remainingSeconds: () => 8,
      onResolve(event) {
        seen.push(event);
      },
    });
    dialog.render(renderFrame(0));
    const l = computeConfirmLayout(theme, "SCR13-E01", {
      remainingSeconds: 8,
    });
    trigger(dialog, l);
    assert.equal(dialog.isSettled(), true, name);
    assert.equal(seen.length, 1, name);
    assert.equal(seen[0].reason, expectedReason, name);
    assert.equal(seen[0].kind, expectedKind, name);
    assert.equal(seen[0].sceneId, "SCR13-E01", name);
  }

  const lockedSeen = [];
  const locked = createConfirmDialogOverlay(
    theme,
    {
      ...getConfirmScene("clear-save"),
      dismissible: false,
    },
    {
      onResolve(event) {
        lockedSeen.push(event);
      },
    },
  );
  locked.render(renderFrame(0));
  const lockedLayout = computeConfirmLayout(theme, "clear-save");
  assert.equal(locked.onInput(inputAt(4, 4)), true);
  assert.equal(locked.handleBack(), true);
  assert.equal(locked.isSettled(), false);
  assert.equal(lockedSeen.length, 0);
  locked.onInput(
    inputAt(
      lockedLayout.cancelRect.x + lockedLayout.cancelRect.width / 2,
      lockedLayout.cancelRect.y + lockedLayout.cancelRect.height / 2,
    ),
  );
  assert.equal(locked.isSettled(), true);
  assert.equal(lockedSeen.length, 1);
  assert.equal(lockedSeen[0].reason, "cancel");
});

test("SCR-13 countdown keeps running while open and callbacks do not implement business state", () => {
  const theme = createTheme();
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  let ticks = 0;
  let paused = 0;
  const actions = [];
  const rootPage = {
    id: "prep-stub",
    onPause() {
      paused += 1;
    },
    update() {
      ticks += 1;
    },
    render() {},
  };
  const app = createApp({
    platform: fake,
    root: rootPage,
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  const openedAt = clock;
  let confirms = 0;
  let cancels = [];
  const overlay = openExitConfirm(app, theme, {
    remainingSeconds: () => Math.max(0, (15000 - (clock - openedAt)) / 1000),
    onConfirm() {
      confirms += 1;
      actions.push("confirm");
    },
    onCancel(reason) {
      cancels.push(reason);
      actions.push(`cancel:${reason}`);
    },
  });
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, [overlay.id]);
  assert.equal(app.getState().currentPageId, "prep-stub");
  assert.equal(paused, 0, "opening exit confirm must not pause the page timer");
  assert.ok(ticks > 0, "underlying page update keeps running");
  assert.equal(overlay.getState().countdownLabel, "剩余 15s");

  const ticksBefore = ticks;
  clock += 3000;
  scheduler.runOnce();
  assert.ok(ticks > ticksBefore, "page timer still ticks behind modal");
  assert.equal(overlay.getState().countdownLabel, "剩余 12s");
  assert.equal(overlay.getState().countdownUrgent, false);

  clock += 8000;
  scheduler.runOnce();
  assert.equal(overlay.getState().countdownLabel, "剩余 4s");
  assert.equal(overlay.getState().countdownUrgent, true);

  const layout = computeConfirmLayout(theme, "SCR13-E01", {
    remainingSeconds: 4,
  });
  clock += 500;
  tapLogical(
    fake,
    layout.cancelRect.x + layout.cancelRect.width / 2,
    layout.cancelRect.y + layout.cancelRect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(cancels, ["cancel"]);
  assert.equal(confirms, 0);
  assert.deepEqual(app.getState().overlays, []);
  assert.deepEqual(app.getState().pageStack, ["prep-stub"]);
  assert.equal(app.getState().errorActive, false);

  const second = openExitConfirm(app, theme, {
    remainingSeconds: () => 10,
    onConfirm() {
      confirms += 1;
      actions.push("second-confirm");
    },
  });
  scheduler.runOnce();
  const secondLayout = computeConfirmLayout(theme, "SCR13-E01", {
    remainingSeconds: 10,
  });
  clock += 500;
  tapLogical(
    fake,
    secondLayout.confirmRect.x + secondLayout.confirmRect.width / 2,
    secondLayout.confirmRect.y + secondLayout.confirmRect.height / 2,
  );
  scheduler.runOnce();
  assert.equal(confirms, 1);
  assert.equal(second.isSettled(), true);
  assert.equal(second.getState().outcomeReason, "confirm");
  assert.deepEqual(app.getState().overlays, []);
  assert.deepEqual(actions, ["cancel:cancel", "second-confirm"]);
  app.dispose();
});

test("OVL-04 presets are reusable by B-02/B-05/C-09 without closing the page", () => {
  const theme = createTheme();
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const rootPage = {
    id: "root",
    render() {},
  };
  const app = createApp({
    platform: fake,
    root: rootPage,
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  const opened = [
    ["quit-game", openQuitGameConfirm],
    ["restore-defaults", openRestoreDefaultsConfirm],
    ["clear-save", openClearSaveConfirm],
  ];
  for (const [sceneId, open] of opened) {
    const resolved = [];
    const overlay = open(app, theme, {
      onResolve(event) {
        resolved.push(event);
      },
    });
    scheduler.runOnce();
    assert.equal(app.getState().overlays.length, 1);
    assert.equal(app.getState().currentPageId, "root");
    const layout = computeConfirmLayout(theme, sceneId);
    clock += 500;
    tapLogical(
      fake,
      layout.confirmRect.x + layout.confirmRect.width / 2,
      layout.confirmRect.y + layout.confirmRect.height / 2,
    );
    scheduler.runOnce();
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].sceneId, sceneId);
    assert.equal(resolved[0].kind, "confirm");
    assert.equal(overlay.isSettled(), true);
    assert.deepEqual(app.getState().overlays, []);
    assert.equal(app.getState().currentPageId, "root");
  }

  const custom = createConfirmScene({
    id: "custom-ovl04",
    title: "覆盖存档？",
    message: "将使用新存档覆盖旧存档。",
    confirmLabel: "覆盖",
    cancelLabel: "返回",
    tone: "danger",
  });
  const customEvents = [];
  const customOverlay = openConfirmScene(app, theme, custom, {
    onResolve(event) {
      customEvents.push(event);
    },
  });
  scheduler.runOnce();
  assert.equal(customOverlay.getState().sceneId, "custom-ovl04");
  const customLayout = computeConfirmLayout(theme, custom);
  clock += 500;
  tapLogical(fake, 4, 4);
  scheduler.runOnce();
  assert.equal(customOverlay.isSettled(), true);
  assert.equal(customEvents[0].reason, "mask");
  assert.equal(customEvents[0].kind, "cancel");
  assert.deepEqual(app.getState().overlays, []);
  app.dispose();
});

test("confirm module stays static: no core/platform/network/timer or business-state wiring", async () => {
  const source = await readFile(
    path.join(ROOT, "src/view/pages/confirm.ts"),
    "utf8",
  );
  const imports = source.split("\n").filter((line) => line.includes("import "));
  for (const line of imports) {
    assert.equal(
      /core\/|platform\/douyin|network|socket|account|match|payment|save/i.test(
        line,
      ),
      false,
      `confirm import must stay static: ${line}`,
    );
    assert.equal(/\btt\.|\bwx\./.test(line), false, line);
  }
  for (const forbidden of [
    "fetch(",
    "WebSocket",
    "XMLHttpRequest",
    "tt.",
    "wx.",
    "requestPayment",
    "createReward",
    "grantDrop",
    "setTimeout",
    "setInterval",
    "clearSave(",
    "deleteSave",
    "saveStore",
  ]) {
    assert.equal(
      source.includes(forbidden),
      false,
      `confirm must not wire ${forbidden}`,
    );
  }
  const pagesIndex = await readFile(
    path.join(ROOT, "src/view/pages/index.ts"),
    "utf8",
  );
  assert.ok(pagesIndex.includes("./confirm.ts"));
  const tokenValue = token(createTheme(), "sem/danger");
  assert.equal(tokenValue, COLOR_TOKENS["sem/danger"]);
});

test("B-09 preview entry boots SCR-13/OVL-04 scenarios and keeps countdown running", async () => {
  const theme = createTheme();
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createConfirmDemoApp(fake, { scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  let state = app.getConfirmDemoState();
  assert.equal(state.currentPageId, CONFIRM_DEMO_PAGE_ID);
  assert.equal(app.getState().currentPageId, CONFIRM_DEMO_PAGE_ID);
  assert.equal(state.remainingSeconds, CONFIRM_DEMO_ROUND_SECONDS);
  assert.equal(state.countdownLabel, `剩余 ${CONFIRM_DEMO_ROUND_SECONDS}s`);
  assert.equal(state.openedScenes.length, 0);
  assert.equal(state.lastOutcome, null);

  const layout = computeConfirmDemoLayout(theme, {
    safeTop: 88,
    safeBottom: 32,
  });
  const entryRegion = layout.entries.exit;
  const exitEntry = CONFIRM_DEMO_ENTRIES.find((entry) => entry.id === "exit");
  assert.ok(exitEntry);
  clock += 500;
  tapLogical(
    fake,
    entryRegion.x + entryRegion.width / 2,
    entryRegion.y + entryRegion.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:SCR13-E01"]);
  state = app.getConfirmDemoState();
  assert.deepEqual([...state.openedScenes], ["SCR13-E01"]);
  assert.equal(state.entryClicks.exit, 1);
  assert.equal(app.getState().currentPageId, CONFIRM_DEMO_PAGE_ID);

  const exitOverlay = computeConfirmLayout(theme, "SCR13-E01", {
    remainingSeconds: 14,
  });
  clock += 3000;
  scheduler.runOnce();
  state = app.getConfirmDemoState();
  assert.equal(state.remainingSeconds, 12);
  assert.equal(state.countdownLabel, "剩余 12s");
  assert.equal(state.countdownUrgent, false);

  tapLogical(
    fake,
    exitOverlay.cancelRect.x + exitOverlay.cancelRect.width / 2,
    exitOverlay.cancelRect.y + exitOverlay.cancelRect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  state = app.getConfirmDemoState();
  assert.equal(state.lastOutcome.kind, "cancel");
  assert.equal(state.lastOutcome.label, "继续对局");
  assert.match(state.lastAction, /继续对局.*cancel.*cancel/);

  const clearRegion = layout.entries["clear-save"];
  clock += 500;
  tapLogical(
    fake,
    clearRegion.x + clearRegion.width / 2,
    clearRegion.y + clearRegion.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:clear-save"]);
  const clearOverlay = computeConfirmLayout(theme, "clear-save");
  clock += 500;
  tapLogical(
    fake,
    clearOverlay.confirmRect.x + clearOverlay.confirmRect.width / 2,
    clearOverlay.confirmRect.y + clearOverlay.confirmRect.height / 2,
  );
  scheduler.runOnce();
  state = app.getConfirmDemoState();
  assert.equal(state.lastOutcome.sceneId, "clear-save");
  assert.equal(state.lastOutcome.kind, "confirm");
  assert.match(state.lastAction, /清除存档.*confirm/);
  assert.deepEqual(app.getState().overlays, []);

  const quitRegion = layout.entries["quit-game"];
  clock += 500;
  tapLogical(
    fake,
    quitRegion.x + quitRegion.width / 2,
    quitRegion.y + quitRegion.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:quit-game"]);
  clock += 500;
  assert.equal(app.back(), true);
  scheduler.runOnce();
  state = app.getConfirmDemoState();
  assert.equal(state.lastOutcome.kind, "cancel");
  assert.equal(state.lastOutcome.reason, "back");
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().errorActive, false);
  app.dispose();

  const bootFake = createLocalPlatform();
  const bootScheduler = createManualScheduler();
  const booted = bootConfirmDemoApp(bootFake, {
    scheduler: bootScheduler,
    now: () => 0,
  });
  bootScheduler.runOnce();
  assert.equal(booted.getConfirmDemoState().currentPageId, CONFIRM_DEMO_PAGE_ID);
  assert.equal(CONFIRM_DEMO_TITLE, "B-09 退出/确认预览");
  booted.dispose();

  const main = await readFile(path.join(ROOT, "src/main.ts"), "utf8");
  const runtime = await readFile(path.join(ROOT, "src", "game", "runtime.ts"), "utf8");
  assert.ok(runtime.includes("createBootPage"));
  assert.ok(runtime.includes("runBootLoad"));
  assert.equal(main.includes("bootConfirmDemoApp"), false);
  assert.equal(main.includes("bootComingSoonDemoApp"), false);
  assert.equal(main.includes("createConfirmDemoApp"), false);
  assert.equal(/reconnect|SCR-12/i.test(main), false);
  assert.equal(/reconnect|SCR-12/i.test(runtime), false);
});
