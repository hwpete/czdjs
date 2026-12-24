import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SETTINGS_AUDIO_BACKGROUND_NOTE,
  SETTINGS_GROUPS,
  SETTINGS_PAGE_ID,
  SETTINGS_PLACEHOLDER_TRAILING,
  SETTINGS_PREFERENCE_KEYS,
  SETTINGS_ROW_ORDER,
  SETTINGS_SCREEN_ID,
  SETTINGS_STATE_IDS,
  SETTINGS_STATUS_AGREEMENT_NOTICE,
  SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE,
  SETTINGS_STATUS_DEFAULT_NOTICE,
  SETTINGS_STATUS_DEGRADED_NOTICE,
  SETTINGS_STATUS_FEEDBACK_NOTICE,
  SETTINGS_STATUS_RESTORE_FAILURE_NOTICE,
  SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE,
  SETTINGS_STATUS_SAVE_FAILURE_NOTICE,
  SETTINGS_TITLE,
  commitPreferenceChange,
  commitRestoreDefaultPreferences,
  getSettingsRowDefinition,
  isDefaultPreferences,
  preferencesEqual,
  readSettingsPreferences,
  readSettingsPreferencesStrict,
  resetPreferencesInSaveData,
  updatePreferenceInSaveData,
} from "../src/core/settings/index.ts";
import {
  createDefaultSave,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createAudioService } from "../src/assets/audio.ts";
import { createVibrationService } from "../src/assets/vibration.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  SETTINGS_DRAG_THRESHOLD,
  SETTINGS_GROUP_GAP,
  SETTINGS_GROUP_HEADER_HEIGHT,
  SETTINGS_NO_SAVE_DEGRADE_MESSAGE,
  SETTINGS_PAGE_TITLE,
  SETTINGS_PLACEHOLDER_ROW_IDS,
  SETTINGS_SEGMENT_LABELS,
  SETTINGS_STATUS_HEIGHT_MIN,
  computeSettingsLayout,
  createSettingsPage,
  drawSettings,
  hitTestSettings,
  openSettingsPage,
  resolveClientVersionLabel,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.2";
const SETTINGS_PAGE_SOURCE = path.join(
  ROOT,
  "src",
  "view",
  "pages",
  "settings.ts",
);
const SETTINGS_CORE_SOURCE = path.join(
  ROOT,
  "src",
  "core",
  "settings",
  "index.ts",
);

function deterministicRandom(seed = 0.42) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function createLoadedStore(fake = createLocalPlatform()) {
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  return { fake, store };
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
      for (const callback of callbacks) callback();
    },
  };
}

function touchEvent(x, y) {
  return { changedTouches: [{ identifier: 1, screenX: x, screenY: y }] };
}

function tapLogical(fake, x, y) {
  fake.emitTouch("start", touchEvent(x * 0.5, y * 0.5));
  fake.emitTouch("end", touchEvent(x * 0.5, y * 0.5));
}

function tapInput(x, y) {
  return {
    type: "tap",
    x,
    y,
    screenX: x / 2,
    screenY: y / 2,
    pointerId: 1,
    timestamp: 1000,
    durationMs: 40,
  };
}

function dragInput(type, x, y, timestamp = 1000) {
  return {
    type,
    x,
    y,
    screenX: x / 2,
    screenY: y / 2,
    pointerId: 1,
    timestamp,
    durationMs: 40,
  };
}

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
    rect: make("rect"),
    clip: make("clip"),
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

function layoutFor(page, options = {}) {
  const state = page.getState();
  return computeSettingsLayout(page.getTheme(), {
    values: state.values,
    version: state.version,
    clientVersion: state.clientVersion,
    context: state.context,
    scrollOffset: state.scrollOffset,
    restoreConfirmOpen: state.restoreConfirmOpen,
    statusMessage: state.statusMessage,
    statusTone: state.statusTone,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    remainingSeconds:
      options.remainingSeconds !== undefined
        ? options.remainingSeconds
        : state.context === "in_game"
          ? state.remainingSeconds
          : null,
    ...options,
  });
}

function rowFor(page, id) {
  let layout = layoutFor(page);
  let row = layout.rows.find((candidate) => candidate.id === id);
  if (!row || !row.visible) {
    const base = layoutFor(page, { scrollOffset: 0 });
    const raw = base.rows.find((candidate) => candidate.id === id);
    assert.ok(raw, `row ${id} exists`);
    const target = Math.max(
      0,
      Math.min(base.maxScroll, raw.rect.y - base.viewportTop),
    );
    page.setScrollOffset(target);
    layout = layoutFor(page);
    row = layout.rows.find((candidate) => candidate.id === id);
  }
  assert.ok(row, `row ${id} found`);
  assert.equal(row.visible, true, `row ${id} visible`);
  return { row, layout };
}

function tapRow(page, id) {
  const { row } = rowFor(page, id);
  return page.onInput(
    tapInput(row.rect.x + row.rect.width / 2, row.rect.y + row.rect.height / 2),
  );
}

test("B-05 settings definitions cover SCR-10 groups, state rows and U17 is not a control", () => {
  assert.equal(SETTINGS_SCREEN_ID, "SCR-10");
  assert.equal(SETTINGS_PAGE_ID, "SCR-10");
  assert.equal(SETTINGS_PAGE_TITLE, "设置");
  assert.equal(SETTINGS_TITLE, "设置");
  assert.deepEqual([...SETTINGS_STATE_IDS], [
    "SCR10-ST01",
    "SCR10-ST02",
    "SCR10-ST03",
    "SCR10-ST04",
    "SCR10-ST05",
    "SCR10-ST06",
  ]);
  assert.deepEqual(
    SETTINGS_GROUPS.map((group) => group.label),
    ["声音", "反馈", "画面", "可读性", "帮助与提示", "其他"],
  );
  assert.deepEqual([...SETTINGS_ROW_ORDER], [
    "music",
    "sfx",
    "vibration",
    "motion",
    "large_text",
    "high_contrast",
    "customer_service",
    "agreement",
    "version",
    "feedback",
    "profile",
    "restore_defaults",
  ]);
  assert.equal(SETTINGS_ROW_ORDER[SETTINGS_ROW_ORDER.length - 1], "restore_defaults");
  assert.equal(SETTINGS_ROW_ORDER.includes("guide"), false);
  const otherGroup = SETTINGS_GROUPS.find((group) => group.id === "other");
  assert.ok(otherGroup);
  assert.deepEqual(
    otherGroup.rows.map((row) => row.id),
    ["version", "feedback", "profile", "restore_defaults"],
  );
  assert.equal(
    getSettingsRowDefinition("profile").label,
    "个人信息 / 隐私",
  );
  assert.equal(getSettingsRowDefinition("version").label, "版本");
  const helpRows = SETTINGS_GROUPS.find((group) => group.id === "help").rows;
  assert.deepEqual(
    helpRows.map((row) => row.id),
    ["customer_service", "agreement"],
  );
  assert.equal(
    SETTINGS_ROW_ORDER.some((id) => /countdown|extend|extension/i.test(id)),
    false,
  );
  assert.equal(getSettingsRowDefinition("music").kind, "toggle");
  assert.equal(getSettingsRowDefinition("motion").kind, "segmented");
  assert.equal(getSettingsRowDefinition("customer_service").kind, "action");
  assert.equal(getSettingsRowDefinition("version").kind, "info");
  const helpGroup = SETTINGS_GROUPS.find((group) => group.id === "help");
  assert.ok(helpGroup);
  assert.equal(helpGroup.note, null);
  assert.equal(
    SETTINGS_GROUPS.some((group) =>
      /延长倒计时|延迟倒计时/.test(
        [group.label, group.note ?? "", ...group.rows.map((row) => row.label)].join(""),
      ),
    ),
    false,
  );
  assert.match(SETTINGS_AUDIO_BACKGROUND_NOTE, /切后台自动暂停全部音频/);
  assert.match(SETTINGS_AUDIO_BACKGROUND_NOTE, /不重播短音效/);
  assert.match(SETTINGS_AUDIO_BACKGROUND_NOTE, /iOS 静音键/);

  assert.deepEqual(DEFAULT_SETTINGS_PREFERENCES, {
    music: true,
    sfx: true,
    vibration: true,
    reduced_effects: false,
    large_text: false,
    high_contrast: false,
  });
  assert.equal(isDefaultPreferences(DEFAULT_SETTINGS_PREFERENCES), true);
  assert.equal(
    preferencesEqual(
      readSettingsPreferences(createDefaultSave().settings),
      DEFAULT_SETTINGS_PREFERENCES,
    ),
    true,
  );
  assert.deepEqual(
    readSettingsPreferencesStrict(createDefaultSave().settings),
    DEFAULT_SETTINGS_PREFERENCES,
  );
  assert.equal(SETTINGS_PREFERENCE_KEYS.length, 6);
});

test("settings core commits preference toggles and restore defaults without touching progress", () => {
  const { store } = createLoadedStore();
  const before = structuredClone(store.getState().save);
  let current = DEFAULT_SETTINGS_PREFERENCES;
  for (const key of ["music", "sfx", "vibration"]) {
    const result = commitPreferenceChange(store, current, key, false);
    assert.equal(result.ok, true);
    assert.equal(result.preferences[key], false);
    current = result.preferences;
  }
  for (const key of ["reduced_effects", "large_text", "high_contrast"]) {
    const result = commitPreferenceChange(store, current, key, true);
    assert.equal(result.ok, true);
    assert.equal(result.preferences[key], true);
    current = result.preferences;
  }
  const afterToggles = store.getState().save;
  assert.deepEqual(afterToggles.settings, {
    ...before.settings,
    music: false,
    sfx: false,
    vibration: false,
    reduced_effects: true,
    large_text: true,
    high_contrast: true,
  });
  assert.deepEqual({ ...afterToggles, settings: before.settings }, before);

  // Same value is a no-op without write.
  const generation = store.getState().generation;
  const noChange = commitPreferenceChange(store, current, "music", false);
  assert.equal(noChange.ok, true);
  assert.equal(noChange.changed, false);
  assert.equal(store.getState().generation, generation);

  // Non-preference settings survive restore defaults.
  const patch = store.update((draft) => {
    draft.settings.help_seen = true;
    draft.settings.feedback = "user feedback";
    draft.settings.version = "v9.9";
    draft.fragments.gen_zhangfei = 2;
    draft.loadout.selected_generals.push("gen_zhangfei");
    draft.meta.matches_played = 12;
    draft.meta.wins = 5;
    draft.teaching.completed_steps = [1, 2];
    draft.flags.first_win_rewarded = true;
  });
  assert.equal(patch.ok, true);
  const beforeReset = structuredClone(store.getState().save);
  const reset = commitRestoreDefaultPreferences(store);
  assert.equal(reset.ok, true);
  assert.equal(preferencesEqual(reset.preferences, DEFAULT_SETTINGS_PREFERENCES), true);
  const afterReset = store.getState().save;
  assert.deepEqual(afterReset.settings, {
    ...beforeReset.settings,
    music: true,
    sfx: true,
    vibration: true,
    reduced_effects: false,
    large_text: false,
    high_contrast: false,
  });
  assert.equal(afterReset.settings.help_seen, true);
  assert.equal(afterReset.settings.feedback, "user feedback");
  assert.equal(afterReset.settings.version, "v9.9");
  assert.deepEqual(afterReset.fragments, beforeReset.fragments);
  assert.deepEqual(afterReset.unlocked, beforeReset.unlocked);
  assert.deepEqual(afterReset.loadout, beforeReset.loadout);
  assert.deepEqual(afterReset.meta, beforeReset.meta);
  assert.deepEqual(afterReset.teaching, beforeReset.teaching);
  assert.deepEqual(afterReset.flags, beforeReset.flags);

  // Pure data helpers round-trip.
  const draft = createDefaultSave();
  updatePreferenceInSaveData(draft, "large_text", true);
  assert.equal(draft.settings.large_text, true);
  resetPreferencesInSaveData(draft);
  assert.equal(draft.settings.large_text, false);
});

test("settings page toggles immediately persist to save, sync audio/vibration services and cross-session reload", () => {
  const fake = createLocalPlatform();
  const { store } = createLoadedStore(fake);
  const audioService = createAudioService({ platform: fake });
  const vibrationService = createVibrationService({ platform: fake });
  const changes = [];
  const page = createSettingsPage({
    saveStore: store,
    audioService,
    vibrationService,
    onPreferencesChange(prefs, theme) {
      changes.push({
        prefs: { ...prefs },
        largeText: theme.preferences.largeText,
        highContrast: theme.preferences.highContrast,
        reducedMotion: theme.preferences.reducedMotion,
      });
    },
  });
  page.onEnter();
  assert.equal(changes.length, 1);
  assert.equal(page.getState().persistence, "save");
  assert.equal(page.getState().stateId, "SCR10-ST01");

  tapRow(page, "music");
  assert.equal(page.getState().values.music, false);
  assert.equal(store.getState().save.settings.music, false);
  assert.equal(audioService.getSettings().music, false);

  tapRow(page, "sfx");
  assert.equal(store.getState().save.settings.sfx, false);
  assert.equal(audioService.getSettings().sfx, false);

  tapRow(page, "vibration");
  assert.equal(store.getState().save.settings.vibration, false);
  assert.equal(vibrationService.getState().enabled, false);

  tapRow(page, "large_text");
  assert.equal(page.getState().values.large_text, true);
  assert.equal(page.getTheme().preferences.largeText, true);
  assert.ok(page.getTheme().typography.body > createTheme().typography.body);

  tapRow(page, "high_contrast");
  assert.equal(page.getState().values.high_contrast, true);
  assert.equal(page.getTheme().preferences.highContrast, true);
  assert.notEqual(
    page.getTheme().colors["bg/base"],
    createTheme().colors["bg/base"],
  );

  const { row: motionRow, layout } = rowFor(page, "motion");
  const reducedSegment = motionRow.segments.find((segment) => segment.value === true);
  page.onInput(
    tapInput(
      reducedSegment.hitRect.x + reducedSegment.hitRect.width / 2,
      reducedSegment.hitRect.y + reducedSegment.hitRect.height / 2,
    ),
  );
  assert.equal(page.getState().values.reduced_effects, true);
  assert.equal(page.getTheme().preferences.reducedMotion, true);
  assert.equal(page.getTheme().motion.pulse, false);

  const last = changes[changes.length - 1];
  assert.equal(last.prefs.reduced_effects, true);
  assert.equal(last.largeText, true);
  assert.equal(last.highContrast, true);
  assert.equal(last.reducedMotion, true);
  assert.equal(page.getState().preferencesChanged, 6);

  // Cross-session: new platform hydrated from persisted slots reads back the same preferences.
  const storageA = fake.storage.getItem("czdjs.save.slot.a").value;
  const storageB = fake.storage.getItem("czdjs.save.slot.b").value;
  const coldFake = createLocalPlatform({
    initialStorage: {
      "czdjs.save.slot.a": storageA ?? "",
      "czdjs.save.slot.b": storageB ?? "",
    },
  });
  const { store: coldStore } = createLoadedStore(coldFake);
  const coldPage = createSettingsPage({ saveStore: coldStore });
  coldPage.onEnter();
  assert.deepEqual(coldPage.getState().values, {
    music: false,
    sfx: false,
    vibration: false,
    reduced_effects: true,
    large_text: true,
    high_contrast: true,
  });
});

test("restore defaults requires confirmation, resets only preferences and keeps progress/help/feedback/version", () => {
  const { store } = createLoadedStore();
  const page = createSettingsPage({ saveStore: store });
  page.onEnter();
  for (const key of ["music", "sfx", "vibration"]) {
    assert.equal(page.setPreference(key, false), true);
  }
  for (const key of ["reduced_effects", "large_text", "high_contrast"]) {
    assert.equal(page.setPreference(key, true), true);
  }
  store.update((draft) => {
    draft.settings.help_seen = true;
    draft.settings.feedback = "keep-me";
    draft.settings.version = "v9.9";
    draft.fragments.gen_zhangfei = 3;
    draft.loadout.equipment_by_general.gen_guanyu.weapon = "eq_qinglongdao";
    draft.meta.matches_played = 9;
    draft.meta.wins = 4;
    draft.teaching.completed_steps = [1];
    draft.flags.first_win_rewarded = true;
  });
  const before = structuredClone(store.getState().save);

  tapRow(page, "restore_defaults");
  let state = page.getState();
  assert.equal(state.restoreConfirmOpen, true);
  let layout = layoutFor(page);
  assert.ok(layout.restoreConfirm);
  // Cancel via button keeps everything.
  assert.equal(
    page.onInput(
      tapInput(
        layout.restoreConfirm.cancelRect.x + layout.restoreConfirm.cancelRect.width / 2,
        layout.restoreConfirm.cancelRect.y + layout.restoreConfirm.cancelRect.height / 2,
      ),
    ),
    true,
  );
  assert.equal(page.getState().restoreConfirmOpen, false);
  assert.deepEqual(page.getState().values, {
    music: false,
    sfx: false,
    vibration: false,
    reduced_effects: true,
    large_text: true,
    high_contrast: true,
  });
  assert.deepEqual(store.getState().save, before);

  // Reopen and cancel via mask/back.
  assert.equal(page.requestRestoreDefaults(), true);
  layout = layoutFor(page);
  assert.equal(
    page.handleBack(),
    true,
  );
  assert.equal(page.getState().restoreConfirmOpen, false);
  assert.equal(page.restoreDefaults(), true);
  state = page.getState();
  assert.equal(state.restoreConfirmOpen, false);
  assert.deepEqual(state.values, DEFAULT_SETTINGS_PREFERENCES);
  assert.equal(state.lastNotice.message, SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
  assert.equal(state.lastNotice.tone, "success");
  assert.equal(state.statusMessage, SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
  assert.equal(state.statusTone, "success");

  const after = store.getState().save;
  assert.deepEqual(after.settings, {
    ...before.settings,
    music: true,
    sfx: true,
    vibration: true,
    reduced_effects: false,
    large_text: false,
    high_contrast: false,
  });
  assert.equal(after.settings.help_seen, true);
  assert.equal(after.settings.feedback, "keep-me");
  assert.equal(after.settings.version, "v9.9");
  assert.deepEqual(after.fragments, before.fragments);
  assert.deepEqual(after.unlocked, before.unlocked);
  assert.deepEqual(after.loadout, before.loadout);
  assert.deepEqual(after.meta, before.meta);
  assert.deepEqual(after.teaching, before.teaching);
  assert.deepEqual(after.flags, before.flags);

  // Confirm via dialog tap restores again.
  assert.equal(page.setPreference("music", false), true);
  assert.equal(page.requestRestoreDefaults(), true);
  layout = layoutFor(page);
  page.onInput(
    tapInput(
      layout.restoreConfirm.confirmRect.x + layout.restoreConfirm.confirmRect.width / 2,
      layout.restoreConfirm.confirmRect.y + layout.restoreConfirm.confirmRect.height / 2,
    ),
  );
  assert.equal(page.getState().values.music, true);
  assert.equal(page.getState().restoreConfirmOpen, false);
});

test("in-game settings never pause countdown and state reflects SCR10-ST02", () => {
  let clock = 0;
  const scheduler = createManualScheduler();
  const fake = createLocalPlatform();
  const root = { id: "root", render() {} };
  const app = createApp({ platform: fake, root, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  let remaining = 15;
  const page = openSettingsPage(app, {
    context: "in_game",
    remainingSeconds: () => remaining,
  });
  assert.equal(app.getState().currentPageId, "SCR-10");
  assert.equal(page.getState().stateId, "SCR10-ST02");
  assert.equal(page.getState().inGame, true);
  assert.equal(page.getState().countdownPaused, false);
  assert.equal(page.getState().remainingSeconds, 15);

  // Countdown keeps advancing while settings is open.
  for (let index = 0; index < 5; index += 1) {
    clock += 1000;
    remaining -= 1;
    scheduler.runOnce();
  }
  assert.equal(page.getState().remainingSeconds, 10);
  assert.equal(page.getState().countdownPaused, false);
  assert.equal(app.getState().currentPageId, "SCR-10");

  // Changing prefs doesn't pause countdown either.
  const { row } = rowFor(page, "sfx");
  page.onInput(tapInput(row.rect.x + 20, row.rect.y + 20));
  assert.equal(page.getState().values.sfx, false);
  clock += 1000;
  remaining -= 1;
  scheduler.runOnce();
  assert.equal(page.getState().remainingSeconds, 9);

  // Back closes settings and returns to match.
  assert.equal(app.back(), true);
  assert.equal(app.getState().currentPageId, "root");
  app.dispose();
});

test("settings failure/degradation is recorded and keeps last persisted value", () => {
  const fake = createLocalPlatform();
  const { store } = createLoadedStore(fake);
  const degrades = [];
  const notices = [];
  const page = createSettingsPage({
    saveStore: store,
    onDegrade: (record) => degrades.push(record),
    onNotice: (notice) => notices.push(notice),
    audioService: {
      setSettings() {
        throw new Error("audio down");
      },
    },
    vibrationService: {
      setEnabled() {
        throw new Error("vibration down");
      },
    },
  });
  page.onEnter();
  assert.ok(degrades.some((record) => record.capability === "audio"));
  assert.ok(degrades.some((record) => record.capability === "vibration"));
  assert.equal(page.getState().values.music, true);

  fake.failNext("storage.setItem", "failed", "disk full");
  const result = page.togglePreference("music");
  assert.equal(result, false);
  assert.equal(page.getState().values.music, true);
  assert.equal(store.getState().save.settings.music, true);
  assert.equal(page.getState().lastNotice.tone, "failure");
  assert.equal(page.getState().lastNotice.message, SETTINGS_STATUS_SAVE_FAILURE_NOTICE);
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_SAVE_FAILURE_NOTICE);
  assert.equal(page.getState().statusTone, "failure");
  assert.ok(
    page
      .getState()
      .degradeRecords.some(
        (record) =>
          record.capability === "storage" && record.operation === "settings.music",
      ),
  );
  assert.equal(notices[notices.length - 1].tone, "failure");
  fake.clearInjected();

  // Without a usable store, settings stay usable in memory and record degradation.
  const memoryPage = createSettingsPage({});
  memoryPage.onEnter();
  assert.equal(memoryPage.getState().persistence, "memory");
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_DEGRADED_NOTICE);
  assert.equal(memoryPage.getState().statusTone, "failure");
  assert.ok(
    memoryPage
      .getState()
      .degradeRecords.some(
        (record) =>
          record.capability === "storage" &&
          record.message === SETTINGS_NO_SAVE_DEGRADE_MESSAGE,
      ),
  );
  assert.equal(memoryPage.togglePreference("music"), true);
  assert.equal(memoryPage.getState().values.music, false);
  assert.equal(memoryPage.togglePreference("large_text"), true);
  assert.equal(memoryPage.getState().values.large_text, true);
});

test("entry rows open callbacks and fall back to honest placeholder notices", () => {
  const { store } = createLoadedStore();
  const calls = [];
  const page = createSettingsPage({
    saveStore: store,
    onOpenCustomerService() {
      calls.push("customer_service");
    },
    onOpenAgreement() {
      calls.push("agreement");
    },
    onOpenProfile() {
      calls.push("profile");
    },
    onOpenFeedback() {
      calls.push("feedback");
    },
  });
  page.onEnter();
  for (const id of ["customer_service", "agreement", "profile", "feedback"]) {
    tapRow(page, id);
  }
  assert.deepEqual(calls, [
    "customer_service",
    "agreement",
    "profile",
    "feedback",
  ]);

  const placeholderPage = createSettingsPage({ saveStore: store });
  placeholderPage.onEnter();
  const placeholderCases = [
    ["customer_service", SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE],
    ["agreement", SETTINGS_STATUS_AGREEMENT_NOTICE],
    ["feedback", SETTINGS_STATUS_FEEDBACK_NOTICE],
  ];
  for (const [id, expected] of placeholderCases) {
    const { row, layout } = rowFor(placeholderPage, id);
    assert.equal(row.placeholder, true);
    assert.equal(row.trailingText, SETTINGS_PLACEHOLDER_TRAILING);
    assert.equal(row.trailingText.includes("›"), false);
    assert.equal(row.trailingWeight, "normal");
    assert.equal(row.trailingFontSize, placeholderPage.getTheme().typography.caption);
    assert.equal(
      hitTestSettings(
        layout,
        row.rect.x + row.rect.width / 2,
        row.rect.y + row.rect.height / 2,
      )?.kind,
      "row",
    );
    tapRow(placeholderPage, id);
    assert.equal(placeholderPage.getState().statusMessage, expected);
    assert.equal(placeholderPage.getState().statusTone, "warning");
    assert.equal(placeholderPage.getState().lastNotice.message, expected);
    assert.equal(placeholderPage.getState().lastNotice.tone, "info");
  }
  // Successful preference change clears the placeholder feedback to default.
  tapRow(placeholderPage, "music");
  assert.equal(placeholderPage.getState().statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);
  assert.equal(placeholderPage.getState().statusTone, "default");
  // Memory-only restore feedback overrides degradation until next feedback.
  tapRow(placeholderPage, "profile");
  assert.equal(placeholderPage.getState().lastNotice.tone, "info");
  assert.match(
    placeholderPage.getState().lastNotice.message,
    /个人信息入口待接入|个人信息/,
  );

  const throwingPage = createSettingsPage({
    saveStore: store,
    onOpenProfile() {
      throw new Error("nav failed");
    },
  });
  throwingPage.onEnter();
  tapRow(throwingPage, "profile");
  assert.equal(throwingPage.getState().lastNotice.tone, "failure");
  assert.equal(throwingPage.getState().statusTone, "failure");
  assert.equal(throwingPage.getState().statusMessage, "入口打开失败，请稍后重试");
  assert.ok(
    throwingPage
      .getState()
      .degradeRecords.some((record) => record.capability === "entry"),
  );
});

test("SCR-10 layout fits 750x1334 with safe areas/accessibility, rows are 88 high and scrollable", () => {
  const matrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  const valuesMatrix = [
    DEFAULT_SETTINGS_PREFERENCES,
    {
      music: false,
      sfx: false,
      vibration: false,
      reduced_effects: true,
      large_text: true,
      high_contrast: true,
    },
  ];
  for (const preferences of matrix) {
    const theme = createTheme(preferences);
    for (const values of valuesMatrix) {
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        const layout = computeSettingsLayout(theme, {
          values,
          clientVersion: "0.1.0",
          safeTop: insets.safeTop,
          safeBottom: insets.safeBottom,
        });
        const expectedStatusHeight = Math.max(
          SETTINGS_STATUS_HEIGHT_MIN,
          Math.round(
            theme.typography.caption * theme.lineHeight,
          ) + 24,
        );
        assert.equal(layout.statusLine.rect.height, expectedStatusHeight);
        assert.equal(layout.statusLine.rect.y, layout.titleBar.totalHeight);
        assert.equal(
          layout.viewportTop,
          layout.titleBar.totalHeight + expectedStatusHeight,
        );
        assert.equal(layout.titleBar.titleRect.x + layout.titleBar.titleRect.width / 2, 375);
        assert.equal(layout.statusLine.text, SETTINGS_STATUS_DEFAULT_NOTICE);
        assert.equal(layout.statusLine.tone, "default");
        assert.ok(layout.titleBar.backRect);
        assert.equal(layout.titleBar.backRect.width, 88);
        assert.equal(layout.titleBar.backRect.height, 88);
        assert.equal(layout.viewportBottom, LOGICAL_HEIGHT - insets.safeBottom);
        assert.ok(layout.contentHeight > layout.viewportHeight);
        assert.ok(layout.maxScroll > 0);
        assert.ok(layout.scrollbar);

        // Scroll to bottom: last row must be fully visible and hittable.
        const bottom = computeSettingsLayout(theme, {
          values,
          clientVersion: "0.1.0",
          safeTop: insets.safeTop,
          safeBottom: insets.safeBottom,
          scrollOffset: layout.maxScroll,
        });
        const profileRow = bottom.rows.find((row) => row.id === "profile");
        assert.ok(profileRow.visible);
        assert.ok(profileRow.rect.y >= bottom.viewportTop - 0.01);
        assert.ok(
          profileRow.rect.y + profileRow.rect.height <=
            bottom.viewportBottom + 0.01,
        );
        assert.equal(profileRow.rect.height, 88);
        const hit = hitTestSettings(
          bottom,
          profileRow.rect.x + profileRow.rect.width / 2,
          profileRow.rect.y + profileRow.rect.height / 2,
        );
        assert.deepEqual(hit, { kind: "row", id: "profile" });

        for (const row of bottom.rows) {
          assert.equal(row.rect.height, 88);
          assert.ok(row.rect.x >= 0);
          assert.ok(row.rect.x + row.rect.width <= LOGICAL_WIDTH);
          if (row.kind === "toggle") {
            assert.ok(row.switchTrackRect);
            assert.ok(row.switchTrackRect.x >= 0);
            assert.ok(
              row.switchTrackRect.x + row.switchTrackRect.width <=
                LOGICAL_WIDTH - 16,
            );
          }
          if (row.kind === "segmented") {
            for (const segment of row.segments) {
              assert.ok(segment.hitRect.width >= 88);
              assert.ok(segment.hitRect.height >= 88);
              assert.ok(segment.visualRect.width >= 88);
            }
          }
        }

        // Every row is reachable at some clamped scroll offset and keeps hit testing.
        for (const id of SETTINGS_ROW_ORDER) {
          const definition = getSettingsRowDefinition(id);
          const base = computeSettingsLayout(theme, {
            values,
            clientVersion: "0.1.0",
            safeTop: insets.safeTop,
            safeBottom: insets.safeBottom,
          });
          const raw = base.rows.find((row) => row.id === id);
          const offset = Math.max(
            0,
            Math.min(base.maxScroll, raw.rect.y - base.viewportTop),
          );
          const scrolled = computeSettingsLayout(theme, {
            values,
            clientVersion: "0.1.0",
            safeTop: insets.safeTop,
            safeBottom: insets.safeBottom,
            scrollOffset: offset,
          });
          const row = scrolled.rows.find((candidate) => candidate.id === id);
          assert.equal(row.visible, true, `${id} visible at ${offset}`);
          if (definition.kind === "info") {
            assert.equal(
              hitTestSettings(
                scrolled,
                row.rect.x + row.rect.width / 2,
                row.rect.y + row.rect.height / 2,
              ),
              null,
              `${id} info row is not interactive`,
            );
          } else if (definition.kind === "segmented") {
            const segment = row.segments[0];
            assert.deepEqual(
              hitTestSettings(
                scrolled,
                segment.hitRect.x + segment.hitRect.width / 2,
                segment.hitRect.y + segment.hitRect.height / 2,
              ),
              { kind: "segment", id: "motion", value: false },
            );
          } else {
            assert.deepEqual(
              hitTestSettings(
                scrolled,
                row.rect.x + row.rect.width / 2,
                row.rect.y + row.rect.height / 2,
              ),
              { kind: "row", id },
            );
          }
        }
      }
    }
  }
});

test("settings page scrolls by drag, clamps offset, suppresses tap after drag and renders required copy", () => {
  const { store } = createLoadedStore();
  const page = createSettingsPage({ saveStore: store, clientVersion: "0.1.0" });
  page.onEnter();
  page.render({
    context: createRecordingContext().context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  const base = layoutFor(page);
  assert.equal(page.getState().scrollOffset, 0);

  // Drag up by 200 logical px scrolls content down.
  const startY = base.viewportTop + 400;
  page.onInput(dragInput("start", 375, startY));
  page.onInput(dragInput("move", 375, startY - SETTINGS_DRAG_THRESHOLD - 20));
  page.onInput(dragInput("move", 375, startY - 200));
  page.onInput(dragInput("end", 375, startY - 200));
  const scrolled = page.getState().scrollOffset;
  assert.ok(scrolled > 0);
  assert.equal(
    page.onInput(tapInput(375, base.viewportTop + 100)),
    true,
    "tap right after drag is suppressed",
  );
  // Next real tap works (toggling a visible row or missing harmlessly).
  assert.equal(page.setScrollOffset(-50), 0);
  assert.equal(page.setScrollOffset(999999), base.maxScroll);

  // Render all rows across scroll positions to collect every required text.
  const texts = new Set();
  for (const offset of [0, base.maxScroll]) {
    page.setScrollOffset(offset);
    const { context, ops } = createRecordingContext();
    drawSettings(context, page.getTheme(), layoutFor(page));
    for (const text of renderedTexts(ops)) texts.add(text);
  }
  for (const required of [
    "设置",
    "声音",
    "反馈",
    "画面",
    "可读性",
    "帮助与提示",
    "其他",
    "背景音乐",
    "音效",
    "震动",
    "动效",
    "大字牌",
    "高对比",
    "联系客服",
    "用户协议 / 隐私政策",
    "恢复默认",
    "版本",
    "意见反馈",
    "个人信息 / 隐私",
    SETTINGS_SEGMENT_LABELS.standard,
    SETTINGS_SEGMENT_LABELS.reduced,
    "开",
    "关",
    "v0.1.0",
    "待接入",
    SETTINGS_STATUS_DEFAULT_NOTICE,
  ]) {
    assert.ok(texts.has(required), `missing text: ${required}`);
  }
  const joined = [...texts].join("\n");
  assert.equal(/延长倒计时|延迟倒计时|\+5s/.test(joined), false);
  assert.ok(joined.includes("切后台自动暂停全部音频"));
  assert.equal(/功能暂未实现|敬请期待/.test(joined), false);
  assert.equal(/tt\.|wx\./.test(joined), false);
});

test("SCR-10 scrolling keeps viewport/background stable and clips content to the viewport", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const root = { id: "root", render() {} };
  const app = createApp({ platform: fake, root, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const page = openSettingsPage(app, {});
  scheduler.runOnce();
  const viewportBefore = JSON.stringify(app.getState().viewport);
  const canvasCallsBefore = fake.calls.filter(
    (call) => call.method === "canvas.createCanvas",
  ).length;
  const base = layoutFor(page);

  const startY = base.viewportTop + 400;
  page.onInput(dragInput("start", 375, startY));
  page.onInput(dragInput("move", 375, startY - 120));
  page.onInput(dragInput("move", 375, startY - 300));
  page.onInput(dragInput("end", 375, startY - 300));
  clock += 100;
  scheduler.runOnce();
  page.onInput(dragInput("start", 375, startY - 300));
  page.onInput(dragInput("move", 375, startY - 200));
  page.onInput(dragInput("end", 375, startY - 200));
  clock += 100;
  scheduler.runOnce();

  assert.equal(JSON.stringify(app.getState().viewport), viewportBefore);
  assert.equal(
    fake.calls.filter((call) => call.method === "canvas.createCanvas").length,
    canvasCallsBefore,
  );
  assert.equal(app.getState().errorActive, false);

  const layoutStart = layoutFor(page, { scrollOffset: 0 });
  const layoutEnd = layoutFor(page, { scrollOffset: layoutStart.maxScroll });
  for (const key of ["viewportTop", "viewportBottom", "viewportHeight", "contentHeight", "maxScroll"]) {
    assert.equal(layoutStart[key], layoutEnd[key], key);
  }
  assert.deepEqual(layoutStart.titleBar, layoutEnd.titleBar);

  const { context, ops } = createRecordingContext();
  drawSettings(context, page.getTheme(), layoutStart);
  assert.ok(
    ops.some(
      (entry) =>
        entry.op === "rect" &&
        entry.args[0] === 0 &&
        entry.args[1] === layoutStart.viewportTop &&
        entry.args[2] === LOGICAL_WIDTH &&
        entry.args[3] === layoutStart.viewportHeight,
    ),
    "settings content is clipped to the fixed viewport",
  );
  assert.ok(ops.some((entry) => entry.op === "clip"));
  const bgFill = ops.find(
    (entry) =>
      entry.op === "fillRect" &&
      entry.args[0] === 0 &&
      entry.args[1] === 0 &&
      entry.args[2] === LOGICAL_WIDTH &&
      entry.args[3] === LOGICAL_HEIGHT,
  );
  assert.ok(bgFill);
  assert.equal(bgFill.fillStyle, page.getTheme().colors["bg/base"]);
  app.dispose();
});

test("openSettingsPage integrates with AppShell, silent notices and back/title closures", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const root = { id: "root", render() {} };
  const app = createApp({ platform: fake, root, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const backs = [];
  const page = openSettingsPage(app, {
    onBack(source) {
      backs.push(source);
    },
  });
  assert.equal(app.getState().currentPageId, "SCR-10");
  assert.equal(page.getState().entered, true);

  // Placeholder entry only records a silent log; no toast overlay or input blocker.
  const { row } = rowFor(page, "customer_service");
  clock += 500;
  tapLogical(
    fake,
    row.rect.x + row.rect.width / 2,
    row.rect.y + row.rect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(page.getState().lastNotice.message, SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE);
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE);
  assert.equal(page.getState().statusTone, "warning");
  assert.equal(app.getState().errorActive, false);
  assert.equal(app.getState().currentPageId, "SCR-10");

  // Title bar back closes settings.
  const titleLayout = layoutFor(page);
  const backRect = titleLayout.titleBar.backRect;
  clock += 500;
  tapLogical(
    fake,
    backRect.x + backRect.width / 2,
    backRect.y + backRect.height / 2,
  );
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["title"]);
  app.dispose();
});

test("UX-04 approved geometry: centered title, fixed status line, 12px group gaps and exact 750x1334 layout", () => {
  const theme = createTheme();
  const capsule = { x: 576, y: 114, width: 166, height: 52 };
  const base = computeSettingsLayout(theme, {
    values: DEFAULT_SETTINGS_PREFERENCES,
    clientVersion: "0.1.0",
    safeTop: 174,
    safeBottom: 32,
    capsule,
  });
  assert.equal(base.titleBar.totalHeight, 262);
  assert.equal(base.titleBar.titleRect.x + base.titleBar.titleRect.width / 2, 375);
  assert.equal(base.statusLine.rect.y, 262);
  assert.equal(base.statusLine.rect.height, 56);
  assert.equal(base.statusLine.rect.width, LOGICAL_WIDTH);
  assert.equal(base.statusLine.text, SETTINGS_STATUS_DEFAULT_NOTICE);
  assert.equal(base.statusLine.tone, "default");
  assert.equal(base.statusLine.color, theme.colors["text/secondary"]);
  assert.equal(base.statusLine.weight, "normal");
  assert.equal(base.statusLine.countdown, null);
  assert.equal(base.viewportTop, 318);
  assert.equal(base.viewportBottom, 1302);
  assert.equal(base.viewportHeight, 984);
  assert.equal(base.contentHeight, 1496);
  assert.equal(base.maxScroll, 512);

  const expectedRows = [
    ["music", 370],
    ["sfx", 458],
    ["vibration", 602],
    ["motion", 746],
    ["large_text", 890],
    ["high_contrast", 978],
    ["customer_service", 1122],
    ["agreement", 1210],
    ["version", 1354],
    ["feedback", 1442],
    ["profile", 1530],
    ["restore_defaults", 1618],
  ];
  for (const [id, y] of expectedRows) {
    const row = base.rows.find((candidate) => candidate.id === id);
    assert.ok(row, `row ${id}`);
    assert.equal(row.rect.y, y, `row ${id} y`);
    assert.equal(row.rect.height, 88);
  }
  const groups = base.groups.map((group) => group.rect.y);
  assert.deepEqual(groups, [326, 558, 702, 846, 1078, 1310]);
  for (const [index, group] of base.groups.entries()) {
    assert.equal(group.rect.height, SETTINGS_GROUP_HEADER_HEIGHT);
    if (index > 0) {
      const previousBottom = Math.max(
        ...base.rows
          .filter((row) => row.rect.y < group.rect.y)
          .map((row) => row.rect.y + row.rect.height),
      );
      assert.equal(group.rect.y - previousBottom, SETTINGS_GROUP_GAP);
      assert.equal(SETTINGS_GROUP_GAP, 12);
    }
  }
  assert.equal(base.texts.length, 1);
  assert.equal(base.texts[0].kind, "footnote");
  assert.equal(base.texts[0].rect.y, 1722);

  const restore = base.rows.find((row) => row.id === "restore_defaults");
  assert.equal(restore.trailingText, null);
  assert.equal(restore.titleColor, theme.colors["sem/danger"]);
  assert.equal(restore.titleWeight, "bold");
  assert.equal(restore.titleFontSize, theme.typography.body);
  const version = base.rows.find((row) => row.id === "version");
  assert.equal(version.kind, "info");
  assert.equal(version.trailingText, "v0.1.0");
  assert.equal(version.trailingFontSize, theme.typography.body);
  assert.equal(version.interactive, false);
  assert.equal(
    hitTestSettings(base, version.rect.x + 375, version.rect.y + 44),
    null,
  );
  const profile = base.rows.find((row) => row.id === "profile");
  assert.equal(profile.trailingText, "›");
  assert.equal(profile.trailingWeight, "bold");
  assert.equal(profile.label, "个人信息 / 隐私");
  for (const id of SETTINGS_PLACEHOLDER_ROW_IDS) {
    const row = base.rows.find((candidate) => candidate.id === id);
    assert.equal(row.trailingText, SETTINGS_PLACEHOLDER_TRAILING);
    assert.equal(row.trailingText.includes("›"), false);
    assert.equal(row.trailingWeight, "normal");
  }
  // Status line is never a hit target.
  assert.equal(
    hitTestSettings(base, 375, base.statusLine.rect.y + 28),
    null,
  );

  // Dynamic height and capsule safe area.
  const tall = computeSettingsLayout(theme, {
    values: DEFAULT_SETTINGS_PREFERENCES,
    clientVersion: "0.1.0",
    safeTop: 174,
    safeBottom: 68,
    logicalHeight: 1624,
    capsule,
  });
  assert.equal(tall.viewportTop, 318);
  assert.equal(tall.viewportBottom, 1556);
  assert.equal(tall.viewportHeight, 1238);
  assert.equal(tall.maxScroll, Math.max(0, tall.contentHeight - 1238));
  assert.equal(
    tall.titleBar.titleRect.x + tall.titleBar.titleRect.width / 2,
    375,
  );
});

test("UX-04 status line covers placeholder, save failure, degradation and restore feedback priority", () => {
  const fake = createLocalPlatform();
  const { store } = createLoadedStore(fake);
  const page = createSettingsPage({ saveStore: store, clientVersion: "0.1.0" });
  page.onEnter();
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);
  assert.equal(page.getState().statusTone, "default");

  // Placeholder rows update the fixed status line without overlays/navigation.
  const placeholders = [
    ["customer_service", SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE],
    ["agreement", SETTINGS_STATUS_AGREEMENT_NOTICE],
    ["feedback", SETTINGS_STATUS_FEEDBACK_NOTICE],
  ];
  for (const [id, message] of placeholders) {
    tapRow(page, id);
    assert.equal(page.getState().statusMessage, message);
    assert.equal(page.getState().statusTone, "warning");
    const layout = layoutFor(page);
    assert.equal(layout.statusLine.text, message);
    assert.equal(layout.statusLine.color, page.getTheme().colors["sem/warning"]);
    assert.equal(layout.statusLine.weight, "bold");
  }

  // Successful preference write clears feedback back to the default line.
  tapRow(page, "music");
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);
  assert.equal(page.getState().statusTone, "default");

  // Save failure keeps old value and shows failure tone.
  fake.failNext("storage.setItem", "failed", "disk full");
  assert.equal(page.setPreference("music", true), false);
  assert.equal(page.getState().values.music, false);
  const failureLayout = layoutFor(page);
  assert.equal(failureLayout.statusLine.text, SETTINGS_STATUS_SAVE_FAILURE_NOTICE);
  assert.equal(failureLayout.statusLine.tone, "failure");
  assert.equal(
    failureLayout.statusLine.color,
    page.getTheme().colors["sem/danger"],
  );
  assert.equal(failureLayout.statusLine.weight, "bold");
  fake.clearInjected();

  // Next successful write clears failure to default/degraded.
  assert.equal(page.setPreference("music", true), true);
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);

  // Restore failure keeps preferences and reports failure in status line.
  fake.failNext("storage.setItem", "failed", "disk full");
  assert.equal(page.requestRestoreDefaults(), true);
  assert.equal(page.restoreDefaults(), false);
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_RESTORE_FAILURE_NOTICE);
  assert.equal(page.getState().statusTone, "failure");
  assert.equal(page.getState().values.music, true);
  fake.clearInjected();

  // Restore success reports success tone.
  assert.equal(page.setPreference("large_text", true), true);
  assert.equal(page.requestRestoreDefaults(), true);
  assert.equal(page.restoreDefaults(), true);
  assert.equal(page.getState().statusMessage, SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
  assert.equal(page.getState().statusTone, "success");
  const successLayout = layoutFor(page);
  assert.equal(successLayout.statusLine.color, page.getTheme().colors["sem/success"]);
  assert.equal(successLayout.statusLine.weight, "bold");

  // Degraded storage (memory only): degrade copy by default, feedback overrides,
  // and after feedback clears the degrade copy returns (never claims auto-save).
  const memoryPage = createSettingsPage({ clientVersion: "0.1.0" });
  memoryPage.onEnter();
  assert.equal(memoryPage.getState().persistence, "memory");
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_DEGRADED_NOTICE);
  assert.equal(memoryPage.getState().statusTone, "failure");
  const degradedLayout = layoutFor(memoryPage);
  assert.equal(degradedLayout.statusLine.text, SETTINGS_STATUS_DEGRADED_NOTICE);
  assert.match(degradedLayout.statusLine.text, /本地存档不可用/);
  assert.equal(degradedLayout.statusLine.countdown, null);
  tapRow(memoryPage, "agreement");
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_AGREEMENT_NOTICE);
  assert.equal(memoryPage.getState().statusTone, "warning");
  assert.equal(memoryPage.togglePreference("music"), true);
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_DEGRADED_NOTICE);
  assert.equal(memoryPage.getState().statusTone, "failure");
  // Memory-only restore is still possible and reports success feedback first.
  assert.equal(memoryPage.requestRestoreDefaults(), true);
  assert.equal(memoryPage.restoreDefaults(), true);
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE);
  assert.equal(memoryPage.getState().statusTone, "success");
  assert.equal(memoryPage.togglePreference("music"), true);
  assert.equal(memoryPage.getState().statusMessage, SETTINGS_STATUS_DEGRADED_NOTICE);
});

test("UX-04 version row reads client package version and never save version/config version", () => {
  assert.equal(resolveClientVersionLabel("0.1.0"), "v0.1.0");
  assert.equal(resolveClientVersionLabel("v0.1.0"), "v0.1.0");
  assert.equal(resolveClientVersionLabel(""), "—");
  assert.equal(resolveClientVersionLabel("  "), "—");
  assert.equal(resolveClientVersionLabel(null), "—");
  assert.equal(resolveClientVersionLabel(undefined), "—");

  const { store } = createLoadedStore();
  store.update((draft) => {
    draft.settings.version = "v9.9";
  });
  const withClient = createSettingsPage({ saveStore: store, clientVersion: "0.1.0" });
  withClient.onEnter();
  const versionRow = layoutFor(withClient).rows.find((row) => row.id === "version");
  assert.equal(versionRow.trailingText, "v0.1.0");
  assert.equal(versionRow.trailingText.includes("9.9"), false);
  assert.equal(versionRow.trailingText.includes("2.0"), false);

  const withoutClient = createSettingsPage({ saveStore: store });
  withoutClient.onEnter();
  const fallbackRow = layoutFor(withoutClient).rows.find((row) => row.id === "version");
  assert.equal(fallbackRow.trailingText, "—");
  assert.equal(withoutClient.getState().clientVersion, null);
  assert.equal(withoutClient.getState().statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);
});

test("UX-04 in-game status line shows live remaining seconds without pausing or resetting countdown", () => {
  const { store } = createLoadedStore();
  let remaining = 12;
  const page = createSettingsPage({
    saveStore: store,
    clientVersion: "0.1.0",
    context: "in_game",
    remainingSeconds: () => remaining,
  });
  page.onEnter();
  const state = page.getState();
  assert.equal(state.countdownPaused, false);
  assert.equal(state.remainingSeconds, 12);
  assert.equal(state.statusMessage, SETTINGS_STATUS_DEFAULT_NOTICE);

  const layout12 = layoutFor(page);
  assert.equal(layout12.context, "in_game");
  assert.ok(layout12.statusLine.countdown);
  assert.equal(layout12.statusLine.countdown.text, "剩 12 秒");
  assert.equal(layout12.statusLine.countdown.tone, "normal");
  assert.equal(layout12.statusLine.countdown.weight, "normal");
  assert.equal(layout12.statusLine.countdown.x, 726);
  assert.equal(layout12.statusLine.countdown.fontSize, page.getTheme().typography.caption);
  assert.equal(
    layout12.statusLine.countdown.color,
    page.getTheme().colors["text/secondary"],
  );
  assert.equal(layout12.statusLine.text, SETTINGS_STATUS_DEFAULT_NOTICE);
  assert.ok(layout12.statusLine.messageMaxWidth > 0);
  assert.ok(layout12.statusLine.messageMaxWidth < 702);

  // Per-frame buildLayout reads fresh remainingSeconds (no cached value).
  remaining = 5;
  const layout5 = layoutFor(page);
  assert.equal(layout5.statusLine.countdown.text, "剩 5 秒");
  assert.equal(layout5.statusLine.countdown.tone, "danger");
  assert.equal(layout5.statusLine.countdown.weight, "bold");
  assert.equal(
    layout5.statusLine.countdown.color,
    page.getTheme().colors["sem/danger"],
  );

  // Fractional / negative values are ceiled and clamped.
  remaining = 5.1;
  assert.equal(layoutFor(page).statusLine.countdown.text, "剩 6 秒");
  assert.equal(layoutFor(page).statusLine.countdown.tone, "normal");
  remaining = 0.2;
  assert.equal(layoutFor(page).statusLine.countdown.text, "剩 1 秒");
  assert.equal(layoutFor(page).statusLine.countdown.tone, "danger");
  remaining = -3;
  const layout0 = layoutFor(page);
  assert.equal(layout0.statusLine.countdown.text, "剩 0 秒");
  assert.equal(layout0.statusLine.countdown.tone, "danger");
  assert.equal(layout0.statusLine.countdown.weight, "bold");

  // Feedback text and countdown coexist; countdown keeps reading live clock.
  tapRow(page, "customer_service");
  remaining = 4;
  const feedbackLayout = layoutFor(page);
  assert.equal(feedbackLayout.statusLine.text, SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE);
  assert.equal(feedbackLayout.statusLine.tone, "warning");
  assert.equal(feedbackLayout.statusLine.countdown.text, "剩 4 秒");
  assert.equal(page.getState().countdownPaused, false);
  assert.equal(page.getState().remainingSeconds, 4);

  // Toggling preferences never pauses or resets the countdown.
  remaining = 3;
  tapRow(page, "music");
  assert.equal(page.getState().countdownPaused, false);
  assert.equal(layoutFor(page).statusLine.countdown.text, "剩 3 秒");

  // Null remainingSeconds hides countdown; lobby context never shows it.
  const noClock = createSettingsPage({
    saveStore: store,
    clientVersion: "0.1.0",
    context: "in_game",
  });
  noClock.onEnter();
  assert.equal(layoutFor(noClock).statusLine.countdown, null);

  const lobby = createSettingsPage({
    saveStore: store,
    clientVersion: "0.1.0",
    context: "lobby",
    remainingSeconds: () => 12,
  });
  lobby.onEnter();
  assert.equal(layoutFor(lobby).statusLine.countdown, null);
});

test("UX-04 in-game countdown continues while settings stays open in AppShell", () => {
  let clock = 0;
  const scheduler = createManualScheduler();
  const fake = createLocalPlatform();
  const root = { id: "root", render() {} };
  const app = createApp({ platform: fake, root, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const remaining = { value: 15 };
  const page = openSettingsPage(app, {
    context: "in_game",
    clientVersion: "0.1.0",
    remainingSeconds: () => remaining.value,
  });
  page.onEnter();
  assert.equal(layoutFor(page).statusLine.countdown.text, "剩 15 秒");
  for (let index = 0; index < 5; index += 1) {
    clock += 1000;
    remaining.value -= 1;
    scheduler.runOnce();
  }
  assert.equal(page.getState().remainingSeconds, 10);
  assert.equal(page.getState().countdownPaused, false);
  assert.equal(layoutFor(page).statusLine.countdown.text, "剩 10 秒");
  remaining.value = 2;
  clock += 8000;
  scheduler.runOnce();
  const layout = layoutFor(page);
  assert.equal(layout.statusLine.countdown.text, "剩 2 秒");
  assert.equal(layout.statusLine.countdown.tone, "danger");
  assert.equal(app.getState().currentPageId, "SCR-10");
  app.dispose();
});

test("UX-04 large text/high contrast/group headers keep status line, rows and footnote layout scrollable", () => {
  for (const preferences of [
    { largeText: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ]) {
    const theme = createTheme(preferences);
    const layout = computeSettingsLayout(theme, {
      values: {
        ...DEFAULT_SETTINGS_PREFERENCES,
        large_text: preferences.largeText === true,
        high_contrast: preferences.highContrast === true,
        reduced_effects: preferences.reducedMotion === true,
      },
      clientVersion: "0.1.0",
      safeTop: 174,
      safeBottom: 32,
    });
    assert.equal(layout.statusLine.rect.height, 71);
    assert.equal(layout.statusLine.rect.y, 262);
    assert.equal(layout.statusLine.fontSize, 28);
    assert.equal(layout.statusLine.text, SETTINGS_STATUS_DEFAULT_NOTICE);
    assert.equal(layout.statusLine.weight, "normal");
    assert.equal(layout.viewportTop, 333);
    assert.equal(layout.viewportBottom, 1302);
    assert.equal(layout.viewportHeight, 969);
    assert.equal(layout.maxScroll, layout.contentHeight - layout.viewportHeight);
    for (const group of layout.groups) {
      assert.equal(group.rect.height, 59);
      assert.equal(group.labelFontSize, 28);
    }
    for (const row of layout.rows) {
      assert.equal(row.rect.height, 88);
    }
    assert.equal(layout.titleBar.backRect.width, 88);
    assert.equal(layout.titleBar.backRect.height, 88);
    const restore = layout.rows.find((row) => row.id === "restore_defaults");
    assert.equal(restore.titleFontSize, 35);
    assert.equal(restore.titleWeight, "bold");
    const bottom = computeSettingsLayout(theme, {
      values: layout.values,
      clientVersion: "0.1.0",
      safeTop: 174,
      safeBottom: 32,
      scrollOffset: layout.maxScroll,
    });
    const profile = bottom.rows.find((row) => row.id === "profile");
    assert.equal(profile.visible, true);
    assert.ok(profile.rect.y >= bottom.viewportTop - 0.01);
    assert.ok(profile.rect.y + profile.rect.height <= bottom.viewportBottom + 0.01);
    const restoreBottom = bottom.rows.find((row) => row.id === "restore_defaults");
    assert.equal(restoreBottom.visible, true);
    assert.ok(
      restoreBottom.rect.y + restoreBottom.rect.height <=
        bottom.viewportBottom + 0.01,
    );
    assert.equal(
      hitTestSettings(bottom, restoreBottom.rect.x + 375, restoreBottom.rect.y + 44)?.kind,
      "row",
    );
  }
});

test("UX-04 in-game large text status line keeps left message width separate from countdown", () => {
  const theme = createTheme({ largeText: true, highContrast: true });
  for (const remaining of [0, 5, 12, 130]) {
    const layout = computeSettingsLayout(theme, {
      values: {
        ...DEFAULT_SETTINGS_PREFERENCES,
        large_text: true,
        high_contrast: true,
      },
      clientVersion: "0.1.0",
      context: "in_game",
      safeTop: 174,
      safeBottom: 32,
      statusMessage: SETTINGS_STATUS_DEGRADED_NOTICE,
      statusTone: "failure",
      remainingSeconds: remaining,
    });
    assert.ok(layout.statusLine.countdown);
    assert.equal(layout.statusLine.countdown.text, `剩 ${remaining} 秒`);
    assert.equal(layout.statusLine.countdown.fontSize, 28);
    assert.ok(layout.statusLine.messageMaxWidth > 0);
    assert.ok(
      layout.statusLine.textX + layout.statusLine.messageMaxWidth <
        layout.statusLine.countdown.x,
    );
    assert.equal(layout.statusLine.weight, "bold");
    assert.equal(layout.statusLine.tone, "failure");
  }
});

test("settings page/core stay local-only without raw host, payment, network or audio playback calls", async () => {
  for (const file of [SETTINGS_PAGE_SOURCE, SETTINGS_CORE_SOURCE]) {
    const source = await readFile(file, "utf8");
    const imports = source.split("\n").filter((line) => line.includes("import "));
    for (const line of imports) {
      assert.equal(
        /platform\/douyin|network|payment|requestPayment|getPhoneNumber|getLocation|chooseAddress|getUserInfo/i.test(
          line,
        ),
        false,
        `${path.basename(file)}: ${line}`,
      );
      assert.equal(/\btt\.|\bwx\./.test(line), false, line);
    }
    assert.equal(
      /requestPayment|createReward|grantDrop|tt\.getUserInfo|\btt\./.test(source),
      false,
      path.basename(file),
    );
  }
  const pageSource = await readFile(SETTINGS_PAGE_SOURCE, "utf8");
  assert.equal(
    /from "\.\.\/\.\.\/platform\/(?!types\.ts")/.test(pageSource),
    false,
  );
  assert.equal(/createInnerAudioContext|vibrateShort|vibrateLong/.test(pageSource), false);
});
