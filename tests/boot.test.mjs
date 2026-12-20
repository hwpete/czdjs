import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOOT_AGE_PENDING_TEXT,
  computeBootLayout,
  createBootPage,
  resolveBootAgeDisplay,
} from "../src/view/pages/index.ts";
import {
  BOOT_ART_PLACEHOLDER_LABEL,
  BOOT_BRAND_TITLE,
  BOOT_ENTER_DELAY_MS,
  BOOT_ERROR_CODE_RESOURCE,
  BOOT_ERROR_CODE_SAVE_VERSION,
  BOOT_FAILURE_REASON,
  BOOT_FAILURE_TITLE,
  BOOT_HEALTH_ADVICE,
  BOOT_INFO_ITEMS,
  BOOT_INFO_PENDING_VALUE,
  BOOT_LOADING_TEXT,
  BOOT_MIN_DISPLAY_MS,
  BOOT_NO_POPUP_WINDOW_MS,
  BOOT_PAGE_ID,
  BOOT_RETRY_LABEL,
  BOOT_RETURN_LABEL,
  BOOT_ROUTE_MAIN,
  BOOT_ROUTE_TEACHING,
  BOOT_SCREEN_ID,
  BOOT_STATE_FAILURE,
  BOOT_STATE_LOADING,
  BOOT_STATE_ROUTING,
  BOOT_STATE_VERSION_INCOMPATIBLE,
  BOOT_VERSION_TITLE,
  createBootModel,
  runBootLoad,
} from "../src/core/boot/index.ts";
import {
  SAVE_SLOT_KEYS,
  createDefaultSave,
  createSaveStore,
  sealEnvelope,
} from "../src/core/save/index.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.1";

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

function renderFrame(now = 0) {
  const { context, ops } = createRecordingContext();
  return {
    frame: {
      context,
      viewport: computeViewport(),
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      now,
    },
    ops,
    texts: () => renderedTexts(ops),
  };
}

function tapInput(logicalX, logicalY, timestamp = 0) {
  return {
    type: "tap",
    x: logicalX,
    y: logicalY,
    screenX: logicalX * 0.5,
    screenY: logicalY * 0.5,
    pointerId: 1,
    timestamp,
    durationMs: 40,
  };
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

async function flushAsync() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("B-01 compliance copy follows D-04/UI R19/R24 without fake numbers or hardcoded 8+", () => {
  assert.deepEqual(
    BOOT_INFO_ITEMS.map((item) => item.label),
    ["批准文号", "网络游戏出版号", "著作权登记号"],
  );
  assert.equal(BOOT_INFO_PENDING_VALUE, "待发行提供");
  for (const item of BOOT_INFO_ITEMS) {
    assert.equal(item.value, "待发行提供");
    assert.equal(/\d/.test(item.value), false);
  }
  assert.equal(
    BOOT_HEALTH_ADVICE,
    "抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。",
  );
  assert.equal(BOOT_AGE_PENDING_TEXT, "待发行合规确认（8+/12+ 复核）");
  const pending = resolveBootAgeDisplay();
  assert.equal(pending.status, "pending_issuer");
  assert.equal(pending.label, "适龄提示");
  assert.equal(pending.detail, "待发行合规确认（8+/12+ 复核）");
  assert.equal(pending.detail === "8+", false);
  assert.equal(BOOT_LOADING_TEXT, "加载中…（最短展示 3s，完成后自动进入）");
  assert.equal(BOOT_LOADING_TEXT.includes("%"), false);
  assert.equal(BOOT_MIN_DISPLAY_MS, 3000);
  assert.equal(BOOT_ENTER_DELAY_MS, 300);
  assert.equal(BOOT_NO_POPUP_WINDOW_MS, 5000);
  assert.equal(BOOT_SCREEN_ID, "SCR-00");
  assert.equal(BOOT_PAGE_ID, "SCR-00");

  const provided = resolveBootAgeDisplay({
    level: "12+",
    text: "适龄提示 12+",
    iconAsset: "assets/age_12_standard.png",
  });
  assert.equal(provided.status, "provided");
  assert.equal(provided.detail, "12+");
  assert.equal(provided.label, "适龄提示");
  assert.equal(provided.level, "12+");
  assert.equal(provided.iconAsset, "assets/age_12_standard.png");
});

test("LD01 loading frame renders brand placeholder, three id cells, full health advice, age placeholder and no fake percentage", () => {
  const theme = createTheme();
  const layout = computeBootLayout(theme, {
    safeTop: 44,
    safeBottom: 34,
    phase: "loading",
    now: 0,
  });
  assert.equal(layout.stateId, BOOT_STATE_LOADING);
  assert.equal(layout.infoCellRects.length, 3);
  for (const rect of layout.infoCellRects) {
    assert.ok(rect.x >= 24);
    assert.ok(rect.x + rect.width <= LOGICAL_WIDTH - 24);
  }
  assert.ok(layout.infoCellRects[1].x > layout.infoCellRects[0].x);
  assert.ok(layout.artRect.y >= 44);
  assert.ok(layout.loadingTextY + layout.loadingTextFontSize <= LOGICAL_HEIGHT - 34);

  const { frame, texts } = renderFrame(0);
  const page = createBootPage({
    load: () => new Promise(() => {}),
    preferences: {},
  });
  page.render(frame);
  const rendered = texts();
  assert.ok(rendered.includes(BOOT_ART_PLACEHOLDER_LABEL));
  assert.ok(rendered.includes(BOOT_BRAND_TITLE));
  for (const item of BOOT_INFO_ITEMS) {
    assert.ok(rendered.includes(item.label), item.label);
  }
  assert.equal(
    rendered.filter((text) => text === "待发行提供").length,
    3,
  );
  assert.equal(layout.healthLines.join(""), BOOT_HEALTH_ADVICE);
  for (const line of layout.healthLines) {
    assert.ok(rendered.includes(line), line);
  }
  assert.ok(rendered.includes("适龄提示"));
  assert.ok(rendered.includes("待发行合规确认（8+/12+ 复核）"));
  assert.ok(rendered.includes(BOOT_LOADING_TEXT));
  for (const text of rendered) {
    assert.equal(/%/.test(text), false, `unexpected percentage: ${text}`);
    assert.notEqual(text.trim(), "8+");
  }

  // Looping indeterminate bar moves over time; reduced motion keeps it stable.
  const layoutAt0 = computeBootLayout(theme, { safeTop: 44, safeBottom: 34, now: 0 });
  const layoutAt800 = computeBootLayout(theme, {
    safeTop: 44,
    safeBottom: 34,
    now: 800,
  });
  assert.notEqual(layoutAt0.progressThumbRect.x, layoutAt800.progressThumbRect.x);
  const reducedA = computeBootLayout(theme, {
    safeTop: 44,
    safeBottom: 34,
    now: 0,
    reducedMotion: true,
  });
  const reducedB = computeBootLayout(theme, {
    safeTop: 44,
    safeBottom: 34,
    now: 800,
    reducedMotion: true,
  });
  assert.equal(reducedA.progressThumbRect.x, reducedB.progressThumbRect.x);
  assert.ok(layoutAt0.progressThumbRect.x >= layoutAt0.progressRect.x);
  assert.ok(layoutAt800.progressThumbRect.x >= layoutAt800.progressRect.x);
});

test("LD02 failure frame keeps actionable reason first, error code secondary, retry/return present", () => {
  const theme = createTheme();
  const failure = {
    ok: false,
    kind: "failure",
    reason: BOOT_FAILURE_REASON,
    errorCode: BOOT_ERROR_CODE_RESOURCE,
    detail: "checksum mismatch",
  };
  const layout = computeBootLayout(theme, {
    safeTop: 44,
    safeBottom: 34,
    phase: "failure",
    failure,
  });
  assert.equal(layout.stateId, BOOT_STATE_FAILURE);
  assert.equal(layout.errorTitle, BOOT_FAILURE_TITLE);
  assert.ok(layout.errorTitleFontSize > layout.errorCodeFontSize);
  assert.ok(layout.retryButton);
  assert.ok(layout.returnButton);
  assert.ok(layout.retryButton.rect.height >= 88);
  assert.ok(layout.returnButton.rect.height >= 88);
  assert.ok(layout.retryButton.rect.y + layout.retryButton.rect.height <= LOGICAL_HEIGHT - 34);
  assert.equal(layout.retryButton.label, BOOT_RETRY_LABEL);
  assert.equal(layout.returnButton.label, BOOT_RETURN_LABEL);

  const page = createBootPage({
    load: async () => failure,
    now: () => 100,
  });
  page.start();
  page.onEnter?.();
  return flushAsync().then(() => {
    const { frame, texts } = renderFrame(100);
    page.render(frame);
    const rendered = texts();
    assert.ok(rendered.includes("加载失败"));
    assert.ok(rendered.join("").includes("资源校验未通过，可重试或返回"));
    assert.ok(rendered.includes("错误码 E-102"));
    assert.ok(rendered.includes("重试"));
    assert.ok(rendered.includes("返回"));
    assert.equal(rendered.join("").includes("升级"), false);
    assert.equal(page.getState().stateId, BOOT_STATE_FAILURE);
  });
});

test("LD03 version-incompatible frame is an independent branch using upgrade/migration copy and never overwrites save", async () => {
  const theme = createTheme();
  const failure = {
    ok: false,
    kind: "version_incompatible",
    reason: "存档版本与当前应用不兼容，请升级应用后重试；不会覆盖旧存档",
    errorCode: BOOT_ERROR_CODE_SAVE_VERSION,
    detail: "save_version 2 is newer than supported 1",
  };
  const layout = computeBootLayout(theme, {
    phase: "version_incompatible",
    failure,
  });
  assert.equal(layout.stateId, BOOT_STATE_VERSION_INCOMPATIBLE);
  assert.equal(layout.errorTitle, BOOT_VERSION_TITLE);
  assert.notEqual(layout.errorTitle, BOOT_FAILURE_TITLE);

  const rawFuture = JSON.stringify({
    format: "czdjs.save",
    config_version: CONFIG_VERSION,
    generation: 3,
    digest: "0".repeat(64),
    data: { save_version: 99 },
    settled_match_ids: [],
  });
  const fake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: rawFuture },
  });
  const store = createSaveStore(fake, { configVersion: CONFIG_VERSION });
  const loaded = await runBootLoad({ save: store });
  assert.equal(loaded.ok, false);
  assert.equal(loaded.kind, "version_incompatible");
  assert.ok(loaded.reason.includes("升级"));
  assert.ok(loaded.reason.includes("不会覆盖旧存档"));
  assert.equal(loaded.errorCode, BOOT_ERROR_CODE_SAVE_VERSION);
  assert.equal(fake.storage.getItem(SAVE_SLOT_KEYS.a).value, rawFuture);
  assert.equal(fake.storage.getItem(SAVE_SLOT_KEYS.b).value, null);
  const writeCalls = fake.calls.filter((call) => call.method === "storage.setItem");
  assert.equal(writeCalls.length, 0);

  const migrationFailure = await runBootLoad({
    save: {
      load: () => ({
        ok: false,
        code: "migration_failed",
        message: "missing migration path",
      }),
    },
  });
  assert.equal(migrationFailure.ok, false);
  assert.equal(migrationFailure.kind, "version_incompatible");
  assert.ok(migrationFailure.reason.includes("迁移失败"));
  assert.ok(migrationFailure.reason.includes("升级"));
  assert.ok(migrationFailure.reason.includes("不会覆盖旧存档"));

  const page = createBootPage({ load: async () => loaded, now: () => 0 });
  page.start();
  await flushAsync();
  const { frame, texts } = renderFrame(0);
  page.render(frame);
  const rendered = texts();
  assert.ok(rendered.includes("版本不兼容"));
  assert.ok(rendered.join("").includes("请升级应用后重试"));
  assert.ok(rendered.join("").includes("不会覆盖旧存档"));
  assert.equal(rendered.includes("加载失败"), false);
  assert.equal(rendered.join("").includes("资源校验未通过"), false);
  assert.equal(page.getState().stateId, BOOT_STATE_VERSION_INCOMPATIBLE);
});

test("minimum 3s display, 300ms enter delay, 5s no-popup window and no auto music are enforced by the model", () => {
  const model = createBootModel();
  model.reset(0);
  model.resolve({ ok: true, teachingCompleted: false }, 100);
  assert.equal(model.getSnapshot().phase, "loading");
  assert.equal(model.tick(2999).stateId, BOOT_STATE_LOADING);
  assert.equal(model.tick(2999).phase, "loading");
  const routing = model.tick(3000);
  assert.equal(routing.phase, "routing");
  assert.equal(routing.stateId, BOOT_STATE_ROUTING);
  assert.equal(routing.route, BOOT_ROUTE_TEACHING);
  assert.equal(routing.routeAt, 3300);
  assert.equal(model.tick(3299).phase, "routing");
  const entered = model.tick(3300);
  assert.equal(entered.phase, "entered");
  assert.equal(entered.stateId, BOOT_STATE_ROUTING);
  assert.equal(entered.route, BOOT_ROUTE_TEACHING);
  assert.equal(entered.enteredAt, 3300);
  assert.equal(entered.autoPlayMusic, false);
  assert.equal(model.shouldAutoPlayMusic(), false);
  assert.equal(entered.popupsAllowedAt, 5000);
  assert.equal(model.allowPopups(4999), false);
  assert.equal(model.allowPopups(5000), true);

  // Teaching completed routes to SCR-01; slow load waits for completion + 300ms.
  const slow = createBootModel();
  slow.reset(0);
  slow.resolve({ ok: true, teachingCompleted: true }, 4000);
  const slowRouting = slow.tick(4000);
  assert.equal(slowRouting.phase, "routing");
  assert.equal(slowRouting.routeAt, 4300);
  assert.equal(slowRouting.route, BOOT_ROUTE_MAIN);
  assert.equal(slow.tick(4299).phase, "routing");
  const slowEntered = slow.tick(4300);
  assert.equal(slowEntered.phase, "entered");
  assert.equal(slowEntered.route, BOOT_ROUTE_MAIN);

  // Failure and version branches resolve immediately.
  const failing = createBootModel();
  failing.reset(0);
  const failed = failing.resolve(
    { ok: false, kind: "failure", reason: "x", errorCode: "E-102", detail: "" },
    50,
  );
  assert.equal(failed.phase, "failure");
  assert.equal(failed.stateId, BOOT_STATE_FAILURE);
  const version = createBootModel();
  version.reset(0);
  const versioned = version.resolve(
    {
      ok: false,
      kind: "version_incompatible",
      reason: "y",
      errorCode: "S-101",
      detail: "",
    },
    50,
  );
  assert.equal(versioned.phase, "version_incompatible");
  assert.equal(versioned.stateId, BOOT_STATE_VERSION_INCOMPATIBLE);
});

test("runBootLoad loads resources and save teaching progress to decide first-launch route", async () => {
  const resourceFailure = await runBootLoad({
    resources: {
      loadAll: async () => ({
        failed: [{ code: "checksum_mismatch", id: "ui_atlas", message: "bad sha" }],
      }),
    },
  });
  assert.equal(resourceFailure.ok, false);
  assert.equal(resourceFailure.kind, "failure");
  assert.ok(resourceFailure.reason.includes("资源校验未通过"));
  assert.equal(resourceFailure.errorCode, BOOT_ERROR_CODE_RESOURCE);

  const ok = await runBootLoad({
    resources: { loadAll: async () => ({ failed: [] }) },
  });
  assert.deepEqual(ok, { ok: true, teachingCompleted: false });

  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: CONFIG_VERSION });
  const fresh = await runBootLoad({ save: store });
  assert.deepEqual(fresh, { ok: true, teachingCompleted: false });
  const updated = store.update((draft) => {
    draft.teaching.completed = true;
    draft.teaching.completed_steps = [1, 2, 3, 4, 5, 6];
  });
  assert.equal(updated.ok, true);

  // Reload into a fresh store (cold start) and confirm completed teaching routes to SCR-01.
  const coldFake = createLocalPlatform({
    initialStorage: {
      [SAVE_SLOT_KEYS.a]: fake.storage.getItem(SAVE_SLOT_KEYS.a).value ?? "",
      [SAVE_SLOT_KEYS.b]: fake.storage.getItem(SAVE_SLOT_KEYS.b).value ?? "",
    },
  });
  const coldStore = createSaveStore(coldFake, { configVersion: CONFIG_VERSION });
  const resumed = await runBootLoad({ save: coldStore });
  assert.deepEqual(resumed, { ok: true, teachingCompleted: true });

  const model = createBootModel();
  model.reset(0);
  model.resolve(resumed, 0);
  model.tick(3000);
  assert.equal(model.tick(3300).route, BOOT_ROUTE_MAIN);

  const teachingModel = createBootModel();
  teachingModel.reset(0);
  teachingModel.resolve(fresh, 0);
  teachingModel.tick(3000);
  assert.equal(teachingModel.tick(3300).route, BOOT_ROUTE_TEACHING);

  // Corrupt save (no readable slot and no backup) is a generic failure, not version incompatibility.
  const corruptFake = createLocalPlatform({
    initialStorage: { [SAVE_SLOT_KEYS.a]: "{not-json" },
  });
  const corruptStore = createSaveStore(corruptFake, { configVersion: CONFIG_VERSION });
  const corrupt = await runBootLoad({ save: corruptStore });
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.kind, "failure");
  assert.ok(corrupt.reason.includes("本地存档读取失败"));
});

test("boot page inside AppShell shows no popup/audio in first 5s, navigates once, and retries keep min 3s", async () => {
  let clock = 0;
  const scheduler = createManualScheduler();
  let loadCount = 0;
  let resolveLoad = null;
  let routeEvents = [];
  const page = createBootPage({
    now: () => clock,
    load: () => {
      loadCount += 1;
      return new Promise((resolve) => {
        resolveLoad = resolve;
      });
    },
    onRoute: (event) => routeEvents.push(event),
  });
  const base = createLocalPlatform();
  const app = createApp({
    platform: base,
    root: page,
    now: () => clock,
    scheduler,
  });
  assert.equal(app.boot().ok, true);
  await flushAsync();
  assert.equal(loadCount, 1);
  scheduler.runOnce();
  // Load completes early; promise resolves asynchronously.
  resolveLoad({ ok: true, teachingCompleted: false });
  await flushAsync();

  const step = (to) => {
    clock = to;
    scheduler.runOnce();
  };
  step(500);
  let state = app.getState();
  state = app.getState();
  assert.deepEqual(state.overlays, []);
  assert.equal(state.currentPageId, "SCR-00");
  assert.equal(page.getState().stateId, BOOT_STATE_LOADING);

  for (let at = 400; at <= 5000; at += 200) {
    step(at);
    assert.deepEqual(app.getState().overlays, [], `overlay appeared at ${at}`);
    if (at < 3300) {
      assert.equal(routeEvents.length, 0);
    }
  }
  assert.equal(routeEvents.length, 1);
  assert.equal(routeEvents[0].route, BOOT_ROUTE_TEACHING);
  assert.equal(routeEvents[0].teachingCompleted, false);
  assert.equal(page.getState().allowPopups, true);

  // Re-run the allowPopups boundary explicitly from a fresh page.
  clock = 0;
  const boundaryPage = createBootPage({
    now: () => clock,
    load: () => new Promise(() => {}),
  });
  boundaryPage.start();
  clock = 4999;
  boundaryPage.update?.(0, 4999);
  assert.equal(boundaryPage.getState().allowPopups, false);
  clock = 5000;
  boundaryPage.update?.(0, 5000);
  assert.equal(boundaryPage.getState().allowPopups, true);

  clock = 5500;
  step(5500);
  step(8000);
  assert.equal(routeEvents.length, 1, "route event must fire once");
  assert.equal(page.getState().navigated, true);
  const audioCalls = base.calls.filter(
    (call) => call.method === "audio.createAudio" || call.method === "audio.play",
  );
  assert.equal(audioCalls.length, 0);
  assert.deepEqual(app.getState().overlays, []);
  app.dispose();

  // Retry from failure restarts loading and re-applies the 3s minimum.
  clock = 10000;
  const retryScheduler = createManualScheduler();
  let attempts = 0;
  let pendingResolve = null;
  const retryPage = createBootPage({
    now: () => clock,
    load: () => {
      attempts += 1;
      return new Promise((resolve) => {
        pendingResolve = resolve;
      });
    },
  });
  const retryApp = createApp({
    platform: createLocalPlatform(),
    root: retryPage,
    now: () => clock,
    scheduler: retryScheduler,
  });
  retryApp.boot();
  await flushAsync();
  retryScheduler.runOnce();
  pendingResolve({
    ok: false,
    kind: "failure",
    reason: BOOT_FAILURE_REASON,
    errorCode: BOOT_ERROR_CODE_RESOURCE,
    detail: "bad resource",
  });
  await flushAsync();
  retryPage.render(renderFrame(10000).frame);
  assert.equal(retryPage.getState().stateId, BOOT_STATE_FAILURE);

  // Tap retry button (logical coordinates from layout).
  const layout = computeBootLayout(createTheme(), {
    safeTop: 0,
    safeBottom: 0,
    phase: "failure",
    failure: retryPage.getState().failure,
  });
  const retryRect = layout.retryButton.rect;
  retryPage.onInput?.(
    tapInput(retryRect.x + retryRect.width / 2, retryRect.y + retryRect.height / 2),
  );
  await flushAsync();
  assert.equal(attempts, 2);
  assert.equal(retryPage.getState().retryCalls, 1);
  assert.equal(retryPage.getState().stateId, BOOT_STATE_LOADING);
  clock = 10050;
  pendingResolve({ ok: true, teachingCompleted: true });
  await flushAsync();
  // 3s is measured from retry start (10000), not from the original start.
  clock = 12999;
  retryScheduler.runOnce();
  assert.equal(retryPage.getState().phase, "loading");
  clock = 13000;
  retryScheduler.runOnce();
  assert.equal(retryPage.getState().phase, "routing");
  clock = 13300;
  retryScheduler.runOnce();
  assert.equal(retryPage.getState().phase, "entered");
  assert.equal(retryPage.getState().route, BOOT_ROUTE_MAIN);
  retryApp.dispose();
});

test("back on failure/version invokes handler with source; back during loading is swallowed", async () => {
  let clock = 0;
  const backEvents = [];
  const failingPage = createBootPage({
    now: () => clock,
    load: async () => ({
      ok: false,
      kind: "failure",
      reason: BOOT_FAILURE_REASON,
      errorCode: BOOT_ERROR_CODE_RESOURCE,
      detail: "x",
    }),
    onBack: (event) => backEvents.push(event),
  });
  failingPage.start();
  await flushAsync();
  assert.equal(failingPage.handleBack?.(), true);
  assert.equal(backEvents.length, 1);
  assert.equal(backEvents[0].source, "system");
  const layout = computeBootLayout(createTheme(), {
    phase: "failure",
    failure: failingPage.getState().failure,
  });
  const returnRect = layout.returnButton.rect;
  failingPage.onInput?.(
    tapInput(returnRect.x + returnRect.width / 2, returnRect.y + returnRect.height / 2),
  );
  assert.equal(backEvents.length, 2);
  assert.equal(backEvents[1].source, "button");
  assert.equal(failingPage.getState().backCalls, 2);

  const loadingPage = createBootPage({
    load: () => new Promise(() => {}),
    now: () => clock,
    onBack: (event) => backEvents.push(event),
  });
  loadingPage.start();
  assert.equal(loadingPage.handleBack?.(), true);
  assert.equal(backEvents.length, 2);
  // Tapping buttons during loading does nothing (no retry/back targets exist).
  loadingPage.onInput?.(tapInput(250, 700, 0));
  assert.equal(loadingPage.getState().retryCalls, 0);
  assert.equal(backEvents.length, 2);
});

test("production entry src/main.ts boots SCR-00 boot page instead of B-09 preview", async () => {
  const main = await readFile(path.join(ROOT, "src", "main.ts"), "utf8");
  const runtime = await readFile(path.join(ROOT, "src", "game", "runtime.ts"), "utf8");
  assert.ok(runtime.includes("createBootPage"));
  assert.ok(runtime.includes("runBootLoad"));
  assert.ok(main.includes("createDouyinPlatform"));
  assert.ok(main.includes("createSaveStore"));
  assert.ok(runtime.includes("exitMiniProgram"));
  assert.equal(main.includes("bootConfirmDemoApp"), false);
  assert.equal(main.includes("confirm-demo"), false);
  assert.equal(main.includes("bootComingSoonDemoApp"), false);
});

test("Douyin image adapter supports addEventListener and assignable onload/onerror properties", async () => {
  const { createDouyinResourceHost } = await import("../src/assets/index.ts");
  const listeners = new Map();
  const removed = [];
  let assignedSrc = "";
  const addHost = createDouyinResourceHost({
    createImage() {
      return {
        width: 1024,
        height: 512,
        get src() {
          return assignedSrc;
        },
        set src(value) {
          assignedSrc = value;
        },
        addEventListener(type, listener) {
          listeners.set(type, listener);
        },
        removeEventListener(type) {
          removed.push(type);
        },
      };
    },
  });
  const addPending = addHost.loadImage("assets/art/atlas/ui_v01.png");
  assert.equal(assignedSrc, "assets/art/atlas/ui_v01.png");
  assert.ok(listeners.get("load"));
  assert.ok(listeners.get("error"));
  listeners.get("load")();
  const addLoaded = await addPending;
  assert.equal(addLoaded.ok, true);
  assert.equal(addLoaded.value.width, 1024);
  assert.equal(addLoaded.value.height, 512);
  assert.deepEqual(removed.sort(), ["error", "load"]);

  const propHandlers = {};
  const propHost = createDouyinResourceHost({
    createImage() {
      return {
        width: 320,
        height: 180,
        get src() {
          return assignedSrc;
        },
        set src(value) {
          assignedSrc = value;
        },
        set onload(listener) {
          propHandlers.load = listener;
        },
        set onerror(listener) {
          propHandlers.error = listener;
        },
      };
    },
  });
  const propPending = propHost.loadImage("assets/art/atlas/battle_v01.png");
  assert.equal(typeof propHandlers.load, "function");
  assert.equal(typeof propHandlers.error, "function");
  propHandlers.load({ type: "load" });
  const propLoaded = await propPending;
  assert.equal(propLoaded.ok, true);
  assert.equal(propLoaded.value.width, 320);
  assert.equal(propLoaded.value.height, 180);
});

test("boot source stays within platform boundary and uses design tokens", async () => {
  const source = await readFile(
    path.join(ROOT, "src", "view", "pages", "boot.ts"),
    "utf8",
  );
  assert.equal(/\btt\./.test(source), false);
  assert.equal(source.includes("createInnerAudioContext"), false);
  assert.equal(source.includes("audio.createAudio"), false);
  assert.equal(source.includes("Math.random"), false);
  assert.ok(source.includes("token(theme"));
  const coreSource = await readFile(
    path.join(ROOT, "src", "core", "boot", "loader.ts"),
    "utf8",
  );
  assert.equal(/\btt\./.test(coreSource), false);
  const modelSource = await readFile(
    path.join(ROOT, "src", "core", "boot", "model.ts"),
    "utf8",
  );
  assert.equal(/Date\.now/.test(modelSource), false);
});
