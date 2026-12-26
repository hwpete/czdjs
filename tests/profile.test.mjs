import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_PROFILE_SENSITIVE_WORDS,
  PROFILE_AGREEMENT_PENDING_NOTICE,
  PROFILE_AGREEMENT_TEXT,
  PROFILE_AGREEMENT_TRAILING,
  PROFILE_COPY_FAILURE_TEXT,
  PROFILE_COPY_SUCCESS_TEXT,
  PROFILE_MISSING_SAVE_NOTICE,
  PROFILE_STATUS_DEFAULT_TEXT,
  PROFILE_STATUS_NO_SAVE_TEXT,
  PROFILE_STATS_EMPTY_HELPER,
  PROFILE_STATS_HELPER,
  PROFILE_UNAUTHORIZED_NOTICE,
  buildProfileView,
  commitNicknameRename,
  createProfileCatalog,
  describeProfileState,
  formatWinRate,
  validateNickname,
} from "../src/core/profile/index.ts";
import {
  createDefaultSave,
  createSaveStore,
} from "../src/core/save/index.ts";
import { createPlatformTextInput } from "../src/platform/keyboard.ts";
import { createPlatformClipboard } from "../src/platform/clipboard.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createDouyinPlatform } from "../src/platform/douyin/index.ts";
import {
  PROFILE_CLOSE_LABEL,
  PROFILE_KEYBOARD_UNAVAILABLE,
  PROFILE_PAGE_ID,
  PROFILE_RENAME_CANCEL_LABEL,
  PROFILE_RENAME_LABEL,
  PROFILE_RENAME_SAVE_LABEL,
  PROFILE_RENAME_TITLE,
  PROFILE_SCROLL_DRAG_THRESHOLD,
  PROFILE_TITLE,
  computeProfileLayout,
  computeProfileRenameLayout,
  createProfilePage,
  drawProfile,
  drawProfileRename,
  hitTestProfile,
  hitTestProfileRename,
  openProfilePage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createApp } from "../src/app/index.ts";
import { createHomePage, HOME_PAGE_ID } from "../src/view/pages/index.ts";
import { createGameRuntime } from "../src/game/runtime.ts";
import { computeHomeLayout } from "../src/view/pages/index.ts";
import { ok } from "../src/platform/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.2";
const PROFILE_PAGE_SOURCE = path.join(
  ROOT,
  "src",
  "view",
  "pages",
  "profile.ts",
);
const PROFILE_CORE_SOURCE = path.join(
  ROOT,
  "src",
  "core",
  "profile",
  "index.ts",
);

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

async function loadTables() {
  const tables = {};
  for (const name of ["generals", "equipment"]) {
    tables[name] = await readTable(name);
  }
  return tables;
}

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(
      await readFile(path.join(dir, `${name}.json`), "utf8"),
    );
  }
  return tables;
}

function deterministicRandom(seed = 0.42) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function createLoadedStore() {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  return { fake, store };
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

function touchInput(type, x, y, timestamp = 1000) {
  return {
    type,
    x,
    y,
    screenX: x / 2,
    screenY: y / 2,
    pointerId: 1,
    timestamp,
    durationMs: 0,
  };
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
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

function touchEvent(x, y, id = 1) {
  return { changedTouches: [{ identifier: id, screenX: x, screenY: y }] };
}

function tapLogical(platform, x, y) {
  platform.emitTouch("start", touchEvent(x * 0.5, y * 0.5));
  platform.emitTouch("end", touchEvent(x * 0.5, y * 0.5));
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
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    rect: make("rect"),
    clip: make("clip"),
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

function textOp(ops, text) {
  return ops.find(
    (entry) => entry.op === "fillText" && String(entry.text) === text,
  );
}

function buildSave(overrides = {}) {
  const base = createDefaultSave({
    playerId: "local_11111111-2222-4333-8444-555555555555",
    nickname: "主公1234",
    createdAt: "",
    random: deterministicRandom(0.2),
  });
  return {
    ...base,
    meta: { matches_played: 32, wins: 18 },
    unlocked: {
      generals: ["gen_guanyu"],
      weapons: ["eq_qinglongdao"],
      armors: [],
    },
    ...overrides,
  };
}

function withoutNickname(save) {
  const copy = structuredClone(save);
  delete copy.player_profile.nickname;
  return copy;
}

const DEFAULT_PREFERENCES_LIST = [
  {},
  { largeText: true },
  { highContrast: true },
  { reducedMotion: true },
  { largeText: true, highContrast: true, reducedMotion: true },
];

// ---------------------------------------------------------------------------
// Core view data
// ---------------------------------------------------------------------------

test("profile view reads local save as single source with v0.2 captions and status", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  assert.deepEqual(catalog.totals, { generals: 15, weapons: 15, armors: 15 });
  const save = buildSave();
  const view = buildProfileView(save, { catalog });

  assert.equal(view.saveState, "ready");
  assert.equal(view.nickname, "主公1234");
  assert.equal(view.playerId, "local_11111111-2222-4333-8444-555555555555");
  assert.equal(view.matchesPlayed, 32);
  assert.equal(view.wins, 18);
  assert.equal(view.hasPlayed, true);
  assert.equal(view.winRateText, "56%");
  assert.equal(formatWinRate(0, 0), "0%");
  assert.equal(view.rankText, "天梯未开放");
  assert.equal(view.rankFullText, "段位 · 天梯未开放");
  assert.equal(view.statsHelper, PROFILE_STATS_HELPER);
  assert.deepEqual(
    view.unlockProgress.map((item) => item.text),
    ["武将 1/15", "武器 1/15", "盔甲 0/15"],
  );
  assert.equal(view.levelText, "—");
  assert.equal(view.levelCaption, "等级 — · 本地资料");
  assert.equal(view.agreementLabel, PROFILE_AGREEMENT_TEXT);
  assert.equal(view.agreementTrailing, PROFILE_AGREEMENT_TRAILING);
  assert.equal(view.footnote, "卸载或清除应用数据后进度不可恢复。");
  assert.equal(view.playerIdLabel, "玩家 ID");
  assert.equal(view.copyLabel, "复制");
  assert.equal(view.authorized, false);
  assert.equal(view.identitySource, "local_default");
  assert.equal(view.identityNotice, PROFILE_UNAUTHORIZED_NOTICE);
  assert.deepEqual(view.baseStatus, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
  assert.equal(describeProfileState(view), "unauthorized");

  const withoutCatalog = buildProfileView(save, { catalog: null });
  for (const item of withoutCatalog.unlockProgress) {
    assert.equal(item.total, null);
    assert.match(item.text, /已解锁 \d+$/);
  }
  assert.deepEqual(
    withoutCatalog.unlockProgress.map((item) => item.text),
    ["武将 已解锁 1", "武器 已解锁 1", "盔甲 已解锁 0"],
  );
});

test("new player, authorized, denied and no-save identities derive honest captions and base status", () => {
  const save = buildSave();
  const newPlayer = buildProfileView(
    { ...save, meta: { matches_played: 0, wins: 0 } },
    {},
  );
  assert.equal(newPlayer.hasPlayed, false);
  assert.equal(newPlayer.matchesPlayed, 0);
  assert.equal(newPlayer.wins, 0);
  assert.equal(newPlayer.winRateText, "0%");
  assert.equal(newPlayer.statsHelper, PROFILE_STATS_EMPTY_HELPER);
  assert.match(newPlayer.statsHelper, /暂无对局记录 · 完成首局 AI 对战后显示战绩/);

  const authorized = buildProfileView(save, {
    identity: {
      source: "platform",
      nickname: "平台玩家甲",
      avatarUrl: "https://example.invalid/avatar.png",
      failure: null,
    },
  });
  assert.equal(authorized.authorized, true);
  assert.equal(authorized.identitySource, "platform");
  assert.equal(authorized.nickname, "平台玩家甲");
  assert.equal(authorized.avatarUrl, "https://example.invalid/avatar.png");
  assert.equal(authorized.avatarGlyph, "平");
  assert.equal(authorized.identityNotice, null);
  assert.equal(authorized.authorizedLabel, "已授权平台头像昵称");
  assert.equal(authorized.levelCaption, "等级 — · 平台昵称已授权");
  assert.deepEqual(authorized.baseStatus, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
  assert.equal(describeProfileState(authorized), "authorized");

  const renamed = buildProfileView(save, {
    identity: { source: "platform", nickname: "平台玩家甲", avatarUrl: null },
    nicknameOverride: "本地新名",
  });
  assert.equal(renamed.nickname, "本地新名");

  const denied = buildProfileView(save, {
    identity: {
      source: "local_default",
      nickname: "不会显示",
      failure: { code: "no_permission", message: "denied" },
    },
  });
  assert.equal(denied.authorized, false);
  assert.equal(denied.nickname, "主公1234");
  assert.equal(denied.avatarUrl, null);
  assert.equal(denied.identityNotice, PROFILE_UNAUTHORIZED_NOTICE);
  assert.equal(denied.levelCaption, "等级 — · 本地资料");
  assert.deepEqual(denied.baseStatus, {
    tone: "warning",
    text: PROFILE_UNAUTHORIZED_NOTICE,
  });

  const failed = buildProfileView(save, {
    identity: {
      source: "local_default",
      failure: { code: "failed", message: "host down" },
    },
  });
  assert.equal(failed.identityNotice, "平台头像昵称暂不可用，已使用本地默认资料");
  assert.deepEqual(failed.baseStatus, {
    tone: "warning",
    text: "平台头像昵称暂不可用，已使用本地默认资料",
  });

  const missing = buildProfileView(
    createDefaultSave({ random: deterministicRandom(0.1) }),
    { saveState: "missing" },
  );
  assert.equal(missing.saveState, "missing");
  assert.equal(missing.saveNotice, PROFILE_MISSING_SAVE_NOTICE);
  assert.equal(missing.levelCaption, "等级 — · 无本地存档");
  assert.deepEqual(missing.baseStatus, {
    tone: "warning",
    text: PROFILE_STATUS_NO_SAVE_TEXT,
  });
  assert.equal(describeProfileState(missing), "no_save");
});

// ---------------------------------------------------------------------------
// Validation / commit (kept rules)
// ---------------------------------------------------------------------------

test("nickname validation enforces length 2-12, Chinese/letter/digit, sensitive words, duplicate and injectable word source", () => {
  assert.equal(validateNickname("主公1234").ok, true);
  assert.equal(validateNickname("  ab  ").nickname, "ab");
  assert.equal(validateNickname("汉字12").ok, true);
  assert.equal(validateNickname("一二三四五六七八九十甲乙").ok, true);
  assert.equal(validateNickname("a").reason, "too_short");
  assert.equal(validateNickname("   ").reason, "too_short");
  assert.equal(validateNickname("一二三四五六七八九十甲乙丙").reason, "too_long");
  assert.equal(validateNickname("abc def").reason, "invalid_chars");
  assert.equal(validateNickname("名字!").reason, "invalid_chars");
  assert.equal(validateNickname("大傻逼").reason, "sensitive");
  assert.equal(validateNickname("FUCKyou").reason, "sensitive");
  assert.equal(
    validateNickname("主公1234", { currentNickname: "主公1234" }).reason,
    "duplicate",
  );
  assert.equal(
    validateNickname("主公1234", { currentNickname: "主公1234" }).message,
    "新昵称不能与当前昵称相同",
  );
  assert.equal(
    validateNickname("大坏蛋", { sensitiveWords: ["坏蛋"] }).reason,
    "sensitive",
  );
  assert.equal(validateNickname("大傻逼", { sensitiveWords: [] }).ok, true);
  assert.ok(DEFAULT_PROFILE_SENSITIVE_WORDS.length > 0);
});

test("commitNicknameRename writes only local nickname and preserves original on every failure", () => {
  const { store } = createLoadedStore();
  const before = store.getState();
  assert.equal(before.status, "created");
  const beforeData = structuredClone(before.save);
  const result = commitNicknameRename("新名A", {
    currentNickname: beforeData.player_profile.nickname,
    store,
  });
  assert.deepEqual(result, { ok: true, nickname: "新名A" });
  const after = store.getState();
  assert.equal(after.save.player_profile.nickname, "新名A");
  assert.deepEqual(
    withoutNickname(after.save),
    withoutNickname(beforeData),
  );
  assert.equal(after.save.save_version, beforeData.save_version);
  assert.deepEqual(after.settledMatchIds, before.settledMatchIds);

  const failedStore = {
    update() {
      return { ok: false, message: "storage failed" };
    },
  };
  const failed = commitNicknameRename("新名B", {
    currentNickname: after.save.player_profile.nickname,
    store: failedStore,
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, "save_failed");
  assert.equal(store.getState().save.player_profile.nickname, "新名A");

  const noStore = commitNicknameRename("新名C", {
    currentNickname: "新名A",
    store: null,
  });
  assert.equal(noStore.reason, "save_failed");

  const beforeWriteThrows = commitNicknameRename("新名D", {
    currentNickname: "新名A",
    store,
    beforeWrite() {
      throw new Error("interface down");
    },
  });
  assert.equal(beforeWriteThrows.reason, "save_failed");
  assert.equal(store.getState().save.player_profile.nickname, "新名A");
});

// ---------------------------------------------------------------------------
// Layout geometry (scheme B v0.2)
// ---------------------------------------------------------------------------

test("default layout matches approved geometry at 750x1334 safe areas and all targets are >= 88", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  const save = buildSave();
  const layout = computeProfileLayout(createTheme(), {
    view: buildProfileView(save, { catalog }),
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1334,
  });
  assert.deepEqual(layout.cardRect, {
    x: 45,
    y: 178,
    width: 660,
    height: 1075,
  });
  assert.equal(layout.statusHeight, 44);
  assert.deepEqual(layout.statusRect, { x: 65, y: 286, width: 620, height: 44 });
  assert.equal(layout.viewportTop, 338);
  assert.equal(layout.viewportBottom, 1135);
  assert.equal(layout.contentHeight, 797);
  assert.equal(layout.maxScroll, 0);
  assert.equal(layout.scroll, null);
  assert.deepEqual(layout.heroRect, { x: 65, y: 338, width: 620, height: 88 });
  assert.deepEqual(layout.renameButtonRect, {
    x: 585,
    y: 338,
    width: 100,
    height: 88,
  });
  assert.deepEqual(layout.idRect, { x: 65, y: 436, width: 620, height: 120 });
  assert.deepEqual(layout.copyButtonRect, {
    x: 585,
    y: 436,
    width: 100,
    height: 88,
  });
  assert.deepEqual(layout.statsRect, { x: 65, y: 566, width: 620, height: 202 });
  assert.deepEqual(layout.statsPanelRect, {
    x: 65,
    y: 605,
    width: 620,
    height: 126,
  });
  assert.deepEqual(layout.collectionRect, {
    x: 65,
    y: 778,
    width: 620,
    height: 221,
  });
  assert.deepEqual(layout.agreementRect, {
    x: 65,
    y: 1009,
    width: 620,
    height: 88,
  });
  assert.equal(layout.footnoteTop, 1107);
  assert.deepEqual(layout.closeButtonRect, {
    x: 65,
    y: 1145,
    width: 620,
    height: 88,
  });
  assert.deepEqual(layout.closeIconHitRect, {
    x: 597,
    y: 198,
    width: 88,
    height: 88,
  });
  assert.equal(layout.idValueLines.length, 1);
  assert.equal(layout.rankText, "段位 · 天梯未开放");
  assert.equal(layout.metrics.map((m) => m.value).join("/"), "32/18/56%");
  assert.equal(layout.metrics.map((m) => m.label).join("/"), "场次/胜场/胜率");
  assert.equal(layout.statsHelperText, PROFILE_STATS_HELPER);
  assert.deepEqual(
    layout.progressRows.map((row) => row.valueText),
    ["1/15", "1/15", "0/15"],
  );
  assert.equal(layout.progressRows[0].fillRect.width, (620 * 1) / 15);
  assert.equal(layout.progressRows[2].fillRect, null);

  // All interactive targets >= 88 and inside safe bounds.
  assert.ok(layout.cardRect.y >= 174);
  assert.ok(layout.cardRect.y + layout.cardRect.height <= 1334 - 32);
  for (const rect of [
    layout.closeIconHitRect,
    layout.renameButtonRect,
    layout.copyButtonRect,
    layout.agreementRect,
    layout.closeButtonRect,
  ]) {
    assert.ok(rect.width >= 88, `width ${rect.width}`);
    assert.ok(rect.height >= 88, `height ${rect.height}`);
  }
  assert.deepEqual(hitTestProfile(layout, ...Object.values(centerOf(layout.closeIconHitRect))), {
    kind: "close-icon",
  });
  assert.deepEqual(hitTestProfile(layout, centerOf(layout.renameButtonRect).x, centerOf(layout.renameButtonRect).y), {
    kind: "rename",
  });
  assert.deepEqual(hitTestProfile(layout, centerOf(layout.copyButtonRect).x, centerOf(layout.copyButtonRect).y), {
    kind: "copy",
  });
  assert.deepEqual(hitTestProfile(layout, centerOf(layout.agreementRect).x, centerOf(layout.agreementRect).y), {
    kind: "agreement",
  });
  assert.deepEqual(hitTestProfile(layout, centerOf(layout.closeButtonRect).x, centerOf(layout.closeButtonRect).y), {
    kind: "close-button",
  });
  assert.equal(hitTestProfile(layout, 10, 10), null);
});

test("dynamic height, safe insets and large-text/high-contrast layout follow approved formulas", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  const view = buildProfileView(buildSave(), { catalog });
  const tall = computeProfileLayout(createTheme(), {
    view,
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1624,
  });
  assert.equal(tall.cardRect.height, 1075);
  assert.equal(tall.cardRect.y, 275);
  assert.ok(tall.cardRect.y + tall.cardRect.height <= 1624 - 32);

  const largeTheme = createTheme({
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  });
  const large = computeProfileLayout(largeTheme, {
    view,
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1334,
  });
  assert.deepEqual(large.cardRect, { x: 45, y: 178, width: 660, height: 1120 });
  assert.equal(large.statusHeight, 59);
  assert.equal(large.viewportTop, 353);
  assert.equal(large.viewportBottom, 1180);
  assert.equal(large.viewportRect.height, 827);
  assert.equal(large.contentHeight, 1022);
  assert.equal(large.maxScroll, 195);
  assert.ok(large.scroll);
  assert.equal(large.scroll.trackRect.x, 691);
  assert.equal(large.scroll.trackRect.width, 6);
  assert.equal(large.idValueLines.length, 1);
  assert.equal(large.renameButtonRect.x, 585);
  assert.ok(large.renameButtonRect.y >= large.viewportTop);

  // Scroll to bottom: agreement + footnote fully inside the content viewport.
  const bottom = computeProfileLayout(largeTheme, {
    view,
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1334,
    scrollOffset: 1000,
  });
  assert.equal(bottom.scrollOffset, 195);
  assert.ok(bottom.agreementRect.y >= bottom.viewportTop);
  assert.ok(
    bottom.footnoteTop + bottom.footnoteLines.length * bottom.footnoteLineHeight <=
      bottom.viewportBottom,
  );
  // Fixed header/close do not move with scroll.
  assert.deepEqual(bottom.closeIconHitRect, large.closeIconHitRect);
  assert.deepEqual(bottom.closeButtonRect, large.closeButtonRect);
  assert.deepEqual(bottom.statusRect, large.statusRect);

  // Scrolled content clipped by viewport: hit test rejects off-viewport targets.
  const scrolled = computeProfileLayout(largeTheme, {
    view,
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1334,
    scrollOffset: 195,
  });
  assert.ok(
    scrolled.renameButtonRect.y + scrolled.renameButtonRect.height <
      scrolled.viewportTop,
  );
  assert.equal(
    hitTestProfile(
      scrolled,
      scrolled.renameButtonRect.x + 4,
      centerOf(scrolled.renameButtonRect).y,
    ),
    null,
  );

  // Unsafe huge insets still clamp inside the safe card bounds without crashing.
  const tight = computeProfileLayout(createTheme({ largeText: true }), {
    view,
    safeTop: 174,
    safeBottom: 32,
    logicalHeight: 1334,
  });
  assert.ok(tight.cardRect.height <= 1120);
  assert.ok(tight.cardRect.y >= 178);
  assert.ok(tight.cardRect.y + tight.cardRect.height <= 1298);
});

test("renders scheme B content, status tones and all field states without 存档版本 or popups", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  const theme = createTheme();
  const save = buildSave();
  const states = [
    buildProfileView(save, { catalog }),
    buildProfileView(save, {
      catalog,
      identity: {
        source: "platform",
        nickname: "平台玩家甲乙",
        avatarUrl: "https://example.invalid/a.png",
      },
    }),
    buildProfileView(save, { catalog: null }),
    buildProfileView(createDefaultSave({ random: deterministicRandom(0.3) }), {
      catalog,
      saveState: "missing",
    }),
  ];

  const renderedFor = (view, status) => {
    const layout = computeProfileLayout(theme, {
      view,
      safeTop: 174,
      safeBottom: 32,
      logicalHeight: 1334,
      status: status ?? undefined,
      scrollOffset: 0,
    });
    const { context, ops } = createRecordingContext();
    drawProfile(context, theme, layout);
    return { layout, ops, texts: renderedTexts(ops) };
  };

  const defaultView = states[0];
  const defaultRendered = renderedFor(defaultView, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
  const texts = defaultRendered.texts;
  for (const expected of [
    PROFILE_TITLE,
    PROFILE_RENAME_LABEL,
    "复制",
    "玩家 ID",
    defaultView.playerId,
    "战绩",
    "段位 · 天梯未开放",
    "场次",
    "胜场",
    "胜率",
    "32",
    "18",
    "56%",
    PROFILE_STATS_HELPER,
    "收集进度",
    "武将",
    "1/15",
    "武器",
    "1/15",
    "盔甲",
    "0/15",
    PROFILE_AGREEMENT_TEXT,
    PROFILE_AGREEMENT_TRAILING,
    "等级 — · 本地资料",
    "卸载或清除应用数据后进度不可恢复。",
    PROFILE_STATUS_DEFAULT_TEXT,
    PROFILE_CLOSE_LABEL,
  ]) {
    assert.ok(texts.includes(expected), `missing ${expected}`);
  }
  for (const forbidden of ["存档版本", "协议与隐私", "›", "已授权平台头像昵称"]) {
    assert.equal(texts.some((text) => text.includes(forbidden)), false, forbidden);
  }
  assert.equal(
    texts.filter((text) => text === "段位 · 天梯未开放").length,
    1,
  );
  assert.equal(/手机号|身份证|位置|通讯录/.test(texts.join("\n")), false);
  const defaultStatusOp = textOp(defaultRendered.ops, PROFILE_STATUS_DEFAULT_TEXT);
  assert.equal(defaultStatusOp.fillStyle, theme.colors["text/secondary"]);
  assert.equal(/^bold/.test(defaultStatusOp.font), false);

  // Status tones: warning/success/failure are bold with semantic colors.
  const toneChecks = [
    ["warning", "sem/warning", PROFILE_STATUS_NO_SAVE_TEXT],
    ["success", "sem/success", PROFILE_COPY_SUCCESS_TEXT],
    ["failure", "sem/danger", PROFILE_COPY_FAILURE_TEXT],
  ];
  for (const [tone, colorToken, text] of toneChecks) {
    const rendered = renderedFor(defaultView, { tone, text });
    const op = textOp(rendered.ops, text);
    assert.ok(op, `missing ${text}`);
    assert.equal(op.fillStyle, theme.colors[colorToken]);
    assert.match(op.font, /^bold /);
  }

  // No save: caption + warning status.
  const noSaveRendered = renderedFor(states[3]);
  assert.ok(noSaveRendered.texts.includes("等级 — · 无本地存档"));
  assert.ok(noSaveRendered.texts.includes(PROFILE_STATUS_NO_SAVE_TEXT));
  const noSaveOp = textOp(noSaveRendered.ops, PROFILE_STATUS_NO_SAVE_TEXT);
  assert.equal(noSaveOp.fillStyle, theme.colors["sem/warning"]);
  assert.match(noSaveOp.font, /^bold /);

  // Authorized: platform nickname + caption, avatar remains glyph placeholder.
  const authRendered = renderedFor(states[1]);
  assert.ok(authRendered.texts.includes("平台玩家甲乙"));
  assert.ok(authRendered.texts.includes("等级 — · 平台昵称已授权"));
  assert.equal(authRendered.layout.avatarGlyph, "平");

  // New player: real 0/0/0% + empty helper + real default unlock progress.
  const newSave = createDefaultSave({ random: deterministicRandom(0.5) });
  newSave.meta.matches_played = 0;
  newSave.meta.wins = 0;
  const newView = buildProfileView(newSave, { catalog });
  const newRendered = renderedFor(newView);
  assert.ok(newRendered.texts.includes(PROFILE_STATS_EMPTY_HELPER));
  assert.deepEqual(
    newRendered.layout.metrics.map((metric) => metric.value),
    ["0", "0", "0%"],
  );
  assert.deepEqual(
    newRendered.layout.progressRows.map((row) => row.valueText),
    ["15/15", "0/15", "0/15"],
  );
  assert.equal(newRendered.texts.some((text) => text.includes("去对战")), false);
  assert.equal(newRendered.texts.includes("0/0"), false);

  // Missing catalog: "已解锁 n" only; no n/0 or fake progress bar.
  const missingCatalogRendered = renderedFor(states[2]);
  for (const row of missingCatalogRendered.layout.progressRows) {
    assert.equal(row.total, null);
    assert.equal(row.barRect, null);
    assert.equal(row.fillRect, null);
    assert.match(row.valueText, /^已解锁 \d+$/);
  }
  assert.equal(
    missingCatalogRendered.texts.some((text) => /\d+\/0\b/.test(text)),
    false,
  );
  assert.equal(
    missingCatalogRendered.texts.some((text) => text.includes("已解锁")),
    true,
  );

  // Agreement row is not a primary-color big button and has no chevron.
  const agreementLabelOp = textOp(defaultRendered.ops, PROFILE_AGREEMENT_TEXT);
  assert.equal(agreementLabelOp.fillStyle, theme.colors["text/primary"]);
  assert.notEqual(agreementLabelOp.fillStyle, theme.colors["action/primary"]);
  const trailingOp = textOp(defaultRendered.ops, PROFILE_AGREEMENT_TRAILING);
  assert.equal(trailingOp.fillStyle, theme.colors["text/secondary"]);
  assert.equal(
    defaultRendered.texts.some((text) => text.includes("›")),
    false,
  );
});

// ---------------------------------------------------------------------------
// Status line behavior, agreement, copy ID
// ---------------------------------------------------------------------------

test("status line shows agreement placeholder feedback and preserves layout without navigation", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const page = createProfilePage({ saveStore: store, tables });
  const theme = createTheme();
  const state = page.getState();
  const layout = computeProfileLayout(theme, {
    view: state.view,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    status: state.statusLine,
  });
  const agreement = centerOf(layout.agreementRect);
  const cardBefore = { ...layout.cardRect };
  assert.equal(page.onInput(tapInput(agreement.x, agreement.y)), true);
  const after = page.getState();
  assert.deepEqual(after.statusLine, {
    tone: "warning",
    text: PROFILE_AGREEMENT_PENDING_NOTICE,
  });
  assert.equal(after.lastNotice.message, PROFILE_AGREEMENT_PENDING_NOTICE);
  assert.equal(after.scrollOffset, 0);
  const layoutAfter = computeProfileLayout(theme, {
    view: after.view,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    status: after.statusLine,
  });
  assert.deepEqual(layoutAfter.cardRect, cardBefore);
  assert.equal(layoutAfter.statusText, "协议正文待接入，当前为占位");
  const { context, ops } = createRecordingContext();
  drawProfile(context, theme, layoutAfter);
  const texts = renderedTexts(ops);
  assert.ok(texts.includes("协议正文待接入，当前为占位"));
  assert.equal(texts.some((text) => text.includes("›")), false);

  // With caller-provided handler, agreement tap delegates and leaves status base.
  const calls = [];
  const pageWithAgreement = createProfilePage({
    saveStore: store,
    tables,
    onOpenAgreement(kind) {
      calls.push(kind);
    },
  });
  const st2 = pageWithAgreement.getState();
  const layout2 = computeProfileLayout(theme, {
    view: st2.view,
    safeTop: st2.safeArea.topStart,
    safeBottom: st2.safeArea.bottomSafe,
    logicalHeight: st2.safeArea.logicalHeight,
  });
  const p2 = centerOf(layout2.agreementRect);
  pageWithAgreement.onInput(tapInput(p2.x, p2.y));
  assert.deepEqual(calls, ["agreement"]);
  assert.deepEqual(pageWithAgreement.getState().statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
});

test("copy player ID uses callback full player_id, reports success/failure in status line only", async () => {
  const tables = await loadTables();
  const theme = createTheme();
  const { store } = createLoadedStore();

  const makePage = (onCopyText) =>
    createProfilePage({ saveStore: store, tables, onCopyText });

  const tapCopy = (page) => {
    const state = page.getState();
    const layout = computeProfileLayout(theme, {
      view: state.view,
      safeTop: state.safeArea.topStart,
      safeBottom: state.safeArea.bottomSafe,
      logicalHeight: state.safeArea.logicalHeight,
      status: state.statusLine,
    });
    const point = centerOf(layout.copyButtonRect);
    page.onInput(tapInput(point.x, point.y));
  };

  // Success (async callback) copies full local_ id.
  const copied = [];
  const page = makePage(async (text) => {
    copied.push(text);
    return true;
  });
  const originalView = page.getState().view;
  tapCopy(page);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(copied, [originalView.playerId]);
  assert.match(copied[0], /^local_/);
  assert.equal(copied[0], originalView.playerId);
  assert.deepEqual(page.getState().statusLine, {
    tone: "success",
    text: PROFILE_COPY_SUCCESS_TEXT,
  });
  assert.equal(page.getState().view.playerId, originalView.playerId);
  assert.equal(page.getState().view.nickname, originalView.nickname);

  const rendered = (() => {
    const state = page.getState();
    const layout = computeProfileLayout(theme, {
      view: state.view,
      safeTop: state.safeArea.topStart,
      safeBottom: state.safeArea.bottomSafe,
      logicalHeight: state.safeArea.logicalHeight,
      status: state.statusLine,
    });
    const { context, ops } = createRecordingContext();
    drawProfile(context, theme, layout);
    return { ops, texts: renderedTexts(ops) };
  })();
  assert.ok(rendered.texts.includes(PROFILE_COPY_SUCCESS_TEXT));
  const successOp = textOp(rendered.ops, PROFILE_COPY_SUCCESS_TEXT);
  assert.equal(successOp.fillStyle, theme.colors["sem/success"]);
  assert.match(successOp.font, /^bold /);

  // Synchronous false, async rejection, throw and missing callback all fail honestly.
  const failingCases = [
    makePage(() => false),
    makePage(async () => false),
    makePage(async () => {
      throw new Error("denied");
    }),
    makePage(() => {
      throw new Error("host error");
    }),
    makePage(undefined),
    makePage(() => Promise.reject(new Error("rejected"))),
  ];
  for (const failing of failingCases) {
    tapCopy(failing);
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(failing.getState().statusLine, {
      tone: "failure",
      text: PROFILE_COPY_FAILURE_TEXT,
    });
  }
  const failureRendered = (() => {
    const failing = failingCases[0];
    const state = failing.getState();
    const layout = computeProfileLayout(theme, {
      view: state.view,
      safeTop: state.safeArea.topStart,
      safeBottom: state.safeArea.bottomSafe,
      logicalHeight: state.safeArea.logicalHeight,
      status: state.statusLine,
    });
    const { context, ops } = createRecordingContext();
    drawProfile(context, theme, layout);
    return ops;
  })();
  const failureOp = textOp(failureRendered, PROFILE_COPY_FAILURE_TEXT);
  assert.equal(failureOp.fillStyle, theme.colors["sem/danger"]);
  assert.match(failureOp.font, /^bold /);

  // Missing callback still returns handled and never fabricates success.
  const noCallback = makePage(undefined);
  tapCopy(noCallback);
  assert.equal(
    noCallback.getState().statusLine.text,
    PROFILE_COPY_FAILURE_TEXT,
  );
  assert.equal(
    noCallback.getState().statusLine.text === PROFILE_COPY_SUCCESS_TEXT,
    false,
  );

  // Copy feedback overrides no-save base status until another action changes it.
  const noSavePage = createProfilePage({
    tables,
    onCopyText: () => true,
  });
  assert.equal(noSavePage.getState().statusLine.text, PROFILE_STATUS_NO_SAVE_TEXT);
  tapCopy(noSavePage);
  assert.equal(noSavePage.getState().statusLine.text, PROFILE_COPY_SUCCESS_TEXT);
  noSavePage.handleBack();
});

test("status line clears/restores on state-changing actions and identity notices update base only", async () => {
  const tables = await loadTables();
  const theme = createTheme();
  const { store } = createLoadedStore();

  const page = createProfilePage({
    saveStore: store,
    tables,
    onCopyText: () => true,
  });
  const layoutFor = (p) => {
    const state = p.getState();
    return computeProfileLayout(theme, {
      view: state.view,
      safeTop: state.safeArea.topStart,
      safeBottom: state.safeArea.bottomSafe,
      logicalHeight: state.safeArea.logicalHeight,
      status: state.statusLine,
    });
  };
  // Copy success -> open rename restores base.
  const copyPoint = centerOf(layoutFor(page).copyButtonRect);
  page.onInput(tapInput(copyPoint.x, copyPoint.y));
  assert.equal(page.getState().statusLine.tone, "success");
  page.openRename();
  assert.deepEqual(page.getState().statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
  // Rename failure status -> editing draft clears inline error and restores base.
  page.setRenameDraft("大傻逼");
  assert.equal(page.submitRename(), false);
  assert.equal(page.getState().statusLine.tone, "failure");
  page.setRenameDraft("新名甲");
  assert.equal(page.getState().renameError, null);
  assert.deepEqual(page.getState().statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
  assert.equal(page.getState().renameOpen, true);
  // Cancel restores base too.
  page.cancelRename();
  assert.deepEqual(page.getState().statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });

  // Operation feedback is not overwritten by async identity application.
  page.onInput(tapInput(copyPoint.x, copyPoint.y));
  assert.equal(page.getState().statusLine.tone, "success");
  page.applyPlatformIdentity({
    source: "platform",
    nickname: "平台玩家甲乙",
    avatarUrl: null,
    failure: null,
  });
  assert.equal(page.getState().view.nickname, "平台玩家甲乙");
  assert.equal(page.getState().view.levelCaption, "等级 — · 平台昵称已授权");
  assert.equal(page.getState().statusLine.text, PROFILE_COPY_SUCCESS_TEXT);
  page.onEnter();
  assert.deepEqual(page.getState().statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });

  // Applying denied identity shows local profile + base warning.
  const localNickname = store.getState().save.player_profile.nickname;
  page.applyPlatformIdentity({
    source: "local_default",
    nickname: "主公主公",
    avatarUrl: null,
    failure: { code: "no_permission", message: "denied" },
  });
  assert.equal(page.getState().view.nickname, localNickname);
  assert.equal(page.getState().view.levelCaption, "等级 — · 本地资料");
  assert.deepEqual(page.getState().statusLine, {
    tone: "warning",
    text: PROFILE_UNAUTHORIZED_NOTICE,
  });

  // Base no-save warning yields to operation success, returning after onEnter refresh.
  const noSavePage = createProfilePage({ tables, onCopyText: () => true });
  const noSaveCopy = centerOf(layoutFor(noSavePage).copyButtonRect);
  noSavePage.onInput(tapInput(noSaveCopy.x, noSaveCopy.y));
  assert.equal(noSavePage.getState().statusLine.text, PROFILE_COPY_SUCCESS_TEXT);
  noSavePage.onEnter();
  assert.equal(noSavePage.getState().statusLine.text, PROFILE_STATUS_NO_SAVE_TEXT);
});

// ---------------------------------------------------------------------------
// Rename flow
// ---------------------------------------------------------------------------

test("rename panel is top-anchored above estimated keyboard with 88px targets", () => {
  const theme = createTheme();
  const layout = computeProfileRenameLayout(theme, {
    draft: "主公1234",
    error: "新昵称不能与当前昵称相同",
    currentNickname: "主公1234",
  });
  assert.deepEqual(layout.cardRect, { x: 45, y: 186, width: 660, height: 452 });
  assert.equal(layout.cardRect.y + layout.cardRect.height, 638);
  assert.equal(layout.cancelRect.y, 526);
  assert.equal(layout.cancelRect.height, 88);
  assert.equal(layout.saveRect.y, 526);
  assert.equal(layout.saveRect.height, 88);
  assert.equal(layout.cancelRect.width, 298);
  assert.equal(layout.saveRect.width, 298);
  assert.ok(layout.cardRect.y + layout.cardRect.height < 834);
  assert.equal(layout.countText, "6/12");

  const centerHit = (rect) =>
    hitTestProfileRename(layout, centerOf(rect).x, centerOf(rect).y);
  assert.equal(centerHit(layout.saveRect), "save");
  assert.equal(centerHit(layout.cancelRect), "cancel");
  assert.equal(centerHit(layout.fieldRect), "draft");
  assert.equal(hitTestProfileRename(layout, layout.cardRect.x + 4, layout.cardRect.y + 4), "inside");
  assert.equal(hitTestProfileRename(layout, 2, 2), "backdrop");

  // Large text still anchors at top and pushes buttons below error lines.
  const large = computeProfileRenameLayout(createTheme({ largeText: true }), {
    draft: "一二三四五六七八九十甲乙",
    error: "昵称长度需为 2–12 个字符",
    currentNickname: "主公1234",
  });
  assert.equal(large.cardRect.y, 186);
  assert.equal(large.cancelRect.height, 88);
  assert.equal(large.saveRect.height, 88);
  assert.ok(large.cardRect.y + large.cardRect.height <= LOGICAL_HEIGHT);
  assert.ok(large.cardRect.x >= 0);
  assert.ok(large.cardRect.x + large.cardRect.width <= LOGICAL_WIDTH);
});

test("rename opens native keyboard immediately, updates draft live, and commits success only on save", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const original = store.getState().save.player_profile.nickname;
  const requests = [];
  let changeDraft = null;
  let resolveInput = null;
  const states = [];
  const page = createProfilePage({
    saveStore: store,
    tables,
    onRenameStateChange(state) {
      states.push(state);
    },
    onRequestTextInput(current, maxLength, onChange) {
      requests.push({ current, maxLength });
      changeDraft = onChange;
      return new Promise((resolve) => {
        resolveInput = resolve;
      });
    },
  });
  assert.equal(page.openRename(), true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].current, original);
  assert.equal(requests[0].maxLength, 12);
  assert.equal(page.getState().renameState, "editing");
  changeDraft("新名甲");
  assert.equal(page.getState().renameDraft, "新名甲");
  assert.equal(page.getState().renameCount, 3);
  resolveInput("新名甲");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(page.getState().renameDraft, "新名甲");
  assert.equal(page.submitRename(), true);
  const state = page.getState();
  assert.equal(state.renameOpen, false);
  assert.equal(state.renameState, "success");
  assert.equal(state.renameError, null);
  assert.equal(state.view.nickname, "新名甲");
  assert.equal(state.renameDraft, "");
  assert.deepEqual(state.statusLine, {
    tone: "success",
    text: "昵称已更新为「新名甲」",
  });
  assert.equal(state.lastNotice.tone, "success");
  assert.deepEqual(states, ["editing", "submitting", "success"]);
  assert.equal(store.getState().save.player_profile.nickname, "新名甲");
});

test("same nickname stays open with inline error and failure status instead of silently closing", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const original = store.getState().save.player_profile.nickname;
  const beforeData = structuredClone(store.getState().save);
  const page = createProfilePage({
    saveStore: store,
    tables,
    onRequestTextInput(current) {
      return current;
    },
  });
  assert.equal(page.openRename(), true);
  assert.equal(page.getState().renameDraft, original);
  assert.equal(page.submitRename(), false);
  const state = page.getState();
  assert.equal(state.renameOpen, true);
  assert.equal(state.renameState, "failure");
  assert.equal(state.renameError, "新昵称不能与当前昵称相同");
  assert.equal(state.renameDraft, original);
  assert.deepEqual(state.statusLine, {
    tone: "failure",
    text: "新昵称不能与当前昵称相同",
  });
  assert.equal(state.lastNotice.tone, "failure");
  assert.equal(store.getState().save.player_profile.nickname, original);
  assert.deepEqual(store.getState().save, beforeData);

  // Inline panel renders error + count + cancel/save.
  const theme = createTheme();
  const renameLayout = computeProfileRenameLayout(theme, {
    draft: state.renameDraft,
    error: state.renameError,
    currentNickname: original,
  });
  const { context, ops } = createRecordingContext();
  drawProfileRename(context, theme, renameLayout);
  const texts = renderedTexts(ops);
  for (const expected of [
    PROFILE_RENAME_TITLE,
    `当前昵称：${original}`,
    `${Array.from(original).length}/12`,
    "新昵称不能与当前昵称相同",
    PROFILE_RENAME_CANCEL_LABEL,
    PROFILE_RENAME_SAVE_LABEL,
  ]) {
    assert.ok(texts.includes(expected), `missing ${expected}`);
  }
  const errorOp = textOp(ops, "新昵称不能与当前昵称相同");
  assert.equal(errorOp.fillStyle, theme.colors["sem/danger"]);
  assert.match(errorOp.font, /^bold /);

  // Editing the draft clears inline error + restores base while panel stays open.
  assert.equal(page.setRenameDraft("新名乙"), true);
  const editing = page.getState();
  assert.equal(editing.renameOpen, true);
  assert.equal(editing.renameError, null);
  assert.equal(editing.renameState, "editing");
  assert.deepEqual(editing.statusLine, {
    tone: "default",
    text: PROFILE_STATUS_DEFAULT_TEXT,
  });
});

test("rename validation/save failures stay inline with failure status and preserve original nickname", async () => {
  const tables = await loadTables();
  const scenarios = [
    { draft: "a", message: "昵称长度需为 2–12 个字符" },
    { draft: "一二三四五六七八九十甲乙丙", message: "昵称长度需为 2–12 个字符" },
    { draft: "abc def", message: "昵称仅支持中文、字母和数字" },
    { draft: "大傻逼", message: "昵称包含敏感词，请修改" },
  ];

  for (const scenario of scenarios) {
    const { store } = createLoadedStore();
    const original = store.getState().save.player_profile.nickname;
    const beforeData = structuredClone(store.getState().save);
    const page = createProfilePage({ saveStore: store, tables });
    const theme = createTheme();

    // Open via tap on rename button.
    const state0 = page.getState();
    const layout = computeProfileLayout(theme, {
      view: state0.view,
      safeTop: state0.safeArea.topStart,
      safeBottom: state0.safeArea.bottomSafe,
      logicalHeight: state0.safeArea.logicalHeight,
    });
    const renamePoint = centerOf(layout.renameButtonRect);
    page.onInput(tapInput(renamePoint.x, renamePoint.y));
    assert.equal(page.getState().renameOpen, true);
    assert.equal(page.getState().renameState, "editing");
    assert.equal(page.getState().renameDraft, original);

    assert.equal(page.setRenameDraft(scenario.draft), true);
    assert.equal(page.submitRename(), false);
    const state = page.getState();
    assert.equal(state.renameOpen, true);
    assert.equal(state.renameState, "failure");
    assert.equal(state.renameError, scenario.message);
    assert.deepEqual(state.statusLine, { tone: "failure", text: scenario.message });
    assert.equal(state.lastNotice.tone, "failure");
    assert.equal(state.view.nickname, original);
    assert.equal(store.getState().save.player_profile.nickname, original);
    assert.deepEqual(store.getState().save, beforeData);

    const renameLayout = computeProfileRenameLayout(theme, {
      draft: scenario.draft,
      error: scenario.message,
      currentNickname: original,
    });
    const { context, ops } = createRecordingContext();
    drawProfileRename(context, theme, renameLayout);
    const texts = renderedTexts(ops);
    assert.ok(texts.includes(scenario.draft));
    assert.ok(texts.includes(scenario.message));
  }

  // Write failure through storage.
  {
    const { fake, store } = createLoadedStore();
    const original = store.getState().save.player_profile.nickname;
    const beforeData = structuredClone(store.getState().save);
    const page = createProfilePage({ saveStore: store, tables });
    assert.equal(page.openRename(), true);
    assert.equal(page.setRenameDraft("新名B"), true);
    fake.failNext("storage.setItem", "failed");
    assert.equal(page.submitRename(), false);
    assert.equal(page.getState().renameError, "改名保存失败，已保留原昵称");
    assert.deepEqual(page.getState().statusLine, {
      tone: "failure",
      text: "改名保存失败，已保留原昵称",
    });
    assert.equal(page.getState().renameOpen, true);
    assert.equal(page.getState().view.nickname, original);
    assert.deepEqual(store.getState().save, beforeData);
    fake.clearInjected();
  }

  // No store / unreadable store: keeps original, cannot write.
  {
    const fallbackPage = createProfilePage({
      saveStore: {
        load() {
          return { ok: false, code: "storage_failed", message: "down" };
        },
        getState() {
          return null;
        },
        update() {
          return { ok: false, code: "storage_failed", message: "down" };
        },
      },
      tables,
    });
    assert.equal(fallbackPage.getState().status, "no_save");
    assert.match(fallbackPage.getState().view.nickname, /^主公\d{4}$/);
    const original = fallbackPage.getState().view.nickname;
    assert.equal(fallbackPage.openRename(), true);
    assert.equal(fallbackPage.setRenameDraft("新名字"), true);
    assert.equal(fallbackPage.submitRename(), false);
    assert.equal(fallbackPage.getState().renameState, "failure");
    assert.equal(
      fallbackPage.getState().renameError,
      "本地存档暂不可写，已保留原昵称",
    );
    assert.equal(fallbackPage.getState().renameOpen, true);
    assert.equal(fallbackPage.getState().view.nickname, original);
  }
});

test("rename cancel, backdrop and system back discard draft/error without renaming", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const original = store.getState().save.player_profile.nickname;

  // Cancel button.
  {
    const page = createProfilePage({
      saveStore: store,
      tables,
      onRequestTextInput() {
        return original;
      },
    });
    page.openRename();
    page.setRenameDraft("不会保存");
    const theme = createTheme();
    const renameLayout = computeProfileRenameLayout(theme, {
      draft: "不会保存",
      error: null,
      currentNickname: original,
    });
    const cancelPoint = centerOf(renameLayout.cancelRect);
    page.onInput(tapInput(cancelPoint.x, cancelPoint.y));
    const state = page.getState();
    assert.equal(state.renameOpen, false);
    assert.equal(state.renameDraft, "");
    assert.equal(state.renameError, null);
    assert.equal(state.renameState, "idle");
    assert.equal(state.view.nickname, original);
    assert.equal(store.getState().save.player_profile.nickname, original);
    assert.deepEqual(state.statusLine, {
      tone: "default",
      text: PROFILE_STATUS_DEFAULT_TEXT,
    });
  }

  // Backdrop tap cancels.
  {
    const page = createProfilePage({ saveStore: store, tables });
    page.openRename();
    page.setRenameDraft("不会保存2");
    const theme = createTheme();
    const renameLayout = computeProfileRenameLayout(theme, {
      draft: "不会保存2",
      error: null,
      currentNickname: original,
    });
    page.onInput(tapInput(4, 4));
    assert.equal(page.getState().renameOpen, false);
    assert.equal(page.getState().renameDraft, "");
    assert.equal(store.getState().save.player_profile.nickname, original);
  }

  // System back closes rename first, then profile.
  {
    const backs = [];
    const page = createProfilePage({
      saveStore: store,
      tables,
      onBackRequested(source) {
        backs.push(source);
      },
    });
    page.openRename();
    page.setRenameDraft("不会保存3");
    assert.equal(page.handleBack(), true);
    assert.equal(page.getState().renameOpen, false);
    assert.equal(store.getState().save.player_profile.nickname, original);
    assert.equal(page.getState().view.nickname, original);
    assert.equal(page.handleBack(), true);
    assert.deepEqual(backs, ["system"]);
  }

  // Late keyboard promise after cancel is ignored (token invalidation).
  {
    let resolveLate = null;
    const page = createProfilePage({
      saveStore: store,
      tables,
      onRequestTextInput() {
        return new Promise((resolve) => {
          resolveLate = resolve;
        });
      },
    });
    page.openRename();
    page.cancelRename();
    resolveLate("迟到草稿");
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(page.getState().renameOpen, false);
    assert.equal(page.getState().renameDraft, "");
  }
});

test("keyboard unavailable stays inline, shows failure status and still allows cancel", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const page = createProfilePage({
    saveStore: store,
    tables,
    onRequestTextInput() {
      return Promise.reject(new Error("unavailable"));
    },
  });
  assert.equal(page.openRename(), true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(page.getState().renameOpen, true);
  assert.equal(page.getState().renameError, PROFILE_KEYBOARD_UNAVAILABLE);
  assert.equal(page.getState().renameState, "failure");
  assert.deepEqual(page.getState().statusLine, {
    tone: "failure",
    text: PROFILE_KEYBOARD_UNAVAILABLE,
  });
  assert.equal(page.cancelRename(), true);
  assert.equal(page.getState().renameOpen, false);
});

test("tapping input field requests keyboard again and does not fabricate input", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const calls = [];
  const page = createProfilePage({
    saveStore: store,
    tables,
    onRequestTextInput(current) {
      calls.push(current);
      return Promise.resolve(null);
    },
  });
  page.openRename();
  // First request resolves null -> keep original draft, no fake text.
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(page.getState().renameDraft, store.getState().save.player_profile.nickname);
  const theme = createTheme();
  const layout = computeProfileRenameLayout(theme, {
    draft: page.getState().renameDraft,
    error: null,
    currentNickname: page.getState().view.nickname,
  });
  const fieldPoint = centerOf(layout.fieldRect);
  page.onInput(tapInput(fieldPoint.x, fieldPoint.y));
  assert.equal(calls.length, 2);
});

// ---------------------------------------------------------------------------
// Scrolling / drag threshold
// ---------------------------------------------------------------------------

test("large text scrolls inside viewport with 12px drag threshold and suppresses tap after drag", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const profileSystemInfo = {
    screenWidth: 375,
    screenHeight: 667,
    pixelRatio: 2,
    capsule: { left: 288, top: 57, width: 83, height: 26, right: 371, bottom: 83 },
  };
  const page = createProfilePage({
    saveStore: store,
    tables,
    systemInfo: profileSystemInfo,
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
  });
  const frameContext = createRecordingContext();
  const viewport = computeViewport(profileSystemInfo);
  page.render({
    context: frameContext.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: viewport.logicalHeight,
    now: 0,
  });
  assert.equal(page.getState().safeArea.topStart, 174);
  assert.equal(page.getState().maxScroll, 195);
  assert.equal(page.getState().scrollOffset, 0);
  assert.equal(page.setScrollOffset(-50), true);
  assert.equal(page.getState().scrollOffset, 0);
  assert.equal(page.setScrollOffset(999), true);
  assert.equal(page.getState().scrollOffset, 195);
  assert.equal(page.setScrollOffset(0), true);

  // Small move below threshold does not scroll or consume.
  page.onInput(touchInput("start", 300, 700));
  assert.equal(page.onInput(touchInput("move", 300, 700 - 11)), false);
  assert.equal(page.getState().scrollOffset, 0);
  // Tap after sub-threshold move still works (rename opens).
  const theme = createTheme({
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  });
  const state = page.getState();
  const layout = computeProfileLayout(theme, {
    view: state.view,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    status: state.statusLine,
  });
  const renameCenter = centerOf(layout.renameButtonRect);
  page.onInput(touchInput("end", 300, 689));
  page.onInput(tapInput(renameCenter.x, renameCenter.y));
  assert.equal(page.getState().renameOpen, true);
  page.cancelRename();

  // Drag >= threshold scrolls; the following tap is suppressed.
  page.onInput(touchInput("start", 300, 900));
  const dragged = page.onInput(
    touchInput("move", 300, 900 - PROFILE_SCROLL_DRAG_THRESHOLD, 1010),
  );
  assert.equal(dragged, true);
  assert.ok(page.getState().scrollOffset >= PROFILE_SCROLL_DRAG_THRESHOLD);
  const afterDrag = page.getState().scrollOffset;
  page.onInput(touchInput("end", 300, 900 - PROFILE_SCROLL_DRAG_THRESHOLD, 1020));
  // Post-drag tap at close button must be swallowed (no close).
  const closed = [];
  page.onInput(tapInput(centerOf(layout.closeButtonRect).x, centerOf(layout.closeButtonRect).y));
  assert.equal(page.getState().scrollOffset, afterDrag);
});

// ---------------------------------------------------------------------------
// App shell integration
// ---------------------------------------------------------------------------

test("openProfilePage integrates with AppShell and back closes rename before profile", async () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const root = { id: "root", render() {} };
  const app = createApp({
    platform: fake,
    root,
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  const store = createSaveStore(fake, { configVersion: "2.0.2" });
  assert.equal(store.load().ok, true);
  const backs = [];
  clock += 500;
  const page = openProfilePage(app, {
    saveStore: store,
    onBack(source) {
      backs.push(source);
    },
  });
  assert.equal(app.getState().currentPageId, PROFILE_PAGE_ID);
  assert.equal(page.getState().entered, true);

  const layout = computeProfileLayout(createTheme(), {
    view: page.getState().view,
  });
  clock += 500;
  page.openRename();
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(page.isRenameOpen(), false);
  assert.equal(app.getState().currentPageId, PROFILE_PAGE_ID);
  assert.deepEqual(backs, []);

  // Rename success stays silent (log only, no toast/overlay).
  clock += 500;
  assert.equal(page.openRename(), true);
  assert.equal(page.setRenameDraft("主公新名"), true);
  assert.equal(page.submitRename(), true);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(page.getState().lastNotice.tone, "success");
  assert.equal(page.getState().statusLine.text, "昵称已更新为「主公新名」");
  assert.equal(app.getState().currentPageId, PROFILE_PAGE_ID);

  // Rename failure also has no toast/popup overlay.
  clock += 500;
  assert.equal(page.openRename(), true);
  assert.equal(page.setRenameDraft("主公新名"), true);
  assert.equal(page.submitRename(), false);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(page.getState().renameOpen, true);
  page.cancelRename();

  clock += 500;
  tapLogical(
    fake,
    layout.closeIconHitRect.x + layout.closeIconHitRect.width / 2,
    layout.closeIconHitRect.y + layout.closeIconHitRect.height / 2,
  );
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["close-icon"]);
  app.dispose();
});

// ---------------------------------------------------------------------------
// Clipboard platform adapter
// ---------------------------------------------------------------------------

test("Douyin clipboard adapters setText and map success/failure codes", async () => {
  const calls = [];
  const successPlatform = createDouyinPlatform({
    setClipboardData(options) {
      calls.push(options.data);
      options.success?.({});
    },
  });
  const success = await successPlatform.clipboard.setText("local_abc");
  assert.equal(success.ok, true);
  assert.deepEqual(calls, ["local_abc"]);

  for (const code of [21000, 20000, 20001]) {
    const mapped = await createDouyinPlatform({
      setClipboardData(options) {
        options.fail?.({ errCode: code, errMsg: `fail ${code}` });
      },
    }).clipboard.setText("x");
    assert.equal(mapped.ok, false, `code ${code}`);
    assert.equal(mapped.code, "failed", `code ${code}`);
  }
  for (const code of [104179, 104180, 104190, 104194]) {
    const mapped = await createDouyinPlatform({
      setClipboardData(options) {
        options.fail?.({ errCode: code, errMsg: `fail ${code}` });
      },
    }).clipboard.setText("x");
    assert.equal(mapped.ok, false, `code ${code}`);
    assert.equal(mapped.code, "no_permission", `code ${code}`);
  }
  const missing = await createDouyinPlatform({}).clipboard.setText("x");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "unavailable");
  const thrown = await createDouyinPlatform({
    setClipboardData() {
      throw new Error("host refused");
    },
  }).clipboard.setText("x");
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "failed");
});

test("local fake clipboard records calls and supports injected success/failure/unavailable/throw", async () => {
  const copies = [];
  const fake = createLocalPlatform({
    clipboard: {
      setText(text) {
        copies.push(text);
        return ok(undefined);
      },
    },
  });
  assert.equal((await fake.clipboard.setText("local_z")).ok, true);
  assert.deepEqual(copies, ["local_z"]);
  assert.ok(fake.calls.some((call) => call.method === "clipboard.setText"));

  fake.failNext("clipboard.setText", "no_permission", "denied");
  const denied = await fake.clipboard.setText("local_y");
  assert.equal(denied.ok, false);
  assert.equal(denied.code, "no_permission");

  const throwing = createLocalPlatform({
    clipboard: {
      setText() {
        throw new Error("explode");
      },
    },
  });
  const thrown = await throwing.clipboard.setText("local_x");
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "failed");

  const noApi = createLocalPlatform();
  delete noApi.clipboard;
  const missing = await createPlatformClipboard(noApi).setText("x");
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "unavailable");
});

// ---------------------------------------------------------------------------
// Runtime identity wiring (Q7)
// ---------------------------------------------------------------------------

function createRuntimeHarness(tables) {
  const platform = createLocalPlatform();
  const scheduler = createManualScheduler();
  const clock = { now: 0 };
  const runtime = createGameRuntime({
    platform,
    resources: { loadAll: async () => ({ failed: [] }) },
    tables,
    configVersion: CONFIG_VERSION,
    now: () => clock.now,
    scheduler,
  });
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const frames = async (totalMs) => {
    let elapsed = 0;
    while (elapsed < totalMs) {
      clock.now += 100;
      elapsed += 100;
      scheduler.runOnce();
    }
    await flush();
  };
  const tapAt = async (x, y) => {
    platform.emitTouch("start", touchEvent(x * 0.5, y * 0.5));
    platform.emitTouch("end", touchEvent(x * 0.5, y * 0.5));
    await flush();
    scheduler.runOnce();
    await flush();
  };
  return { platform, scheduler, clock, runtime, frames, flush, tapAt };
}

test("runtime resolves platform identity only when OVL-06 first opens and caches success/failure", async () => {
  const tables = await readAllTables();
  for (const failProfile of [false, true]) {
    const harness = createRuntimeHarness(tables);
    const { runtime, platform, frames, tapAt } = harness;
    assert.equal(runtime.boot().ok, true);
    harness.scheduler.runOnce();
    await harness.flush();
    harness.scheduler.runOnce();
    await harness.flush();
    await frames(3600);
    assert.equal(runtime.getState().app.currentPageId, HOME_PAGE_ID);
    const profileCalls = () =>
      platform.calls.filter((call) => call.method === "profile.getUserProfile")
        .length;
    // Boot/home must not trigger authorization.
    assert.equal(profileCalls(), 0);

    if (failProfile) {
      platform.failNext("profile.getUserProfile", "no_permission", "denied");
    }
    const home = runtime.getPages().home;
    const homeState = home.getState();
    const homeLayout = computeHomeLayout(createTheme(), {
      safeTop: homeState.safeArea.topStart,
      safeBottom: homeState.safeArea.bottomSafe,
      logicalHeight: homeState.safeArea.logicalHeight,
      capsule: homeState.safeArea.capsule,
    });
    const account = centerOf(homeLayout.accountHitRect);
    await tapAt(account.x, account.y);
    assert.equal(runtime.getState().app.currentPageId, PROFILE_PAGE_ID);
    await harness.flush();
    assert.equal(profileCalls(), 1);
    // Open profile page is on stack; closing then reopening reuses cached result.
    await harness.tapAt(0, 0); // no-op outside card
    assert.equal(runtime.app.back(), true);
    harness.scheduler.runOnce();
    await harness.flush();
    assert.equal(runtime.getState().app.currentPageId, HOME_PAGE_ID);
    await tapAt(account.x, account.y);
    await harness.flush();
    assert.equal(profileCalls(), 1, "second open must not re-request authorization");
    runtime.dispose();
  }
});

test("home profile entry shares identity resolver and copy callback and applies identity to page", async () => {
  const tables = await loadTables();
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  assert.equal(store.load().ok, true);

  const pushed = [];
  let currentId = HOME_PAGE_ID;
  const stubApp = {
    getState: () => ({ currentPageId: currentId }),
    pushPage(page) {
      pushed.push(page);
      currentId = page.id;
    },
    popPage() {
      currentId = HOME_PAGE_ID;
      return true;
    },
  };
  const copied = [];
  let resolveIdentity = null;
  const home = createHomePage({
    app: stubApp,
    tables,
    saveStore: store,
    onCopyText(text) {
      copied.push(text);
      return true;
    },
    resolveProfileIdentity(onResolved) {
      resolveIdentity = onResolved;
    },
  });
  home.onEnter?.();
  const homeState = home.getState();
  const layout = computeHomeLayout(createTheme(), {
    safeTop: homeState.safeArea.topStart,
    safeBottom: homeState.safeArea.bottomSafe,
    logicalHeight: homeState.safeArea.logicalHeight,
    capsule: homeState.safeArea.capsule,
  });
  const account = centerOf(layout.accountHitRect);
  home.onInput(tapInput(account.x, account.y));
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].id, PROFILE_PAGE_ID);
  const page = pushed[0];
  const profile = page.getState();
  assert.equal(
    profile.view.nickname,
    store.getState().save.player_profile.nickname,
  );
  assert.equal(typeof resolveIdentity, "function");
  // Resolve identity asynchronously after first open.
  resolveIdentity({
    source: "platform",
    nickname: "平台玩家甲乙",
    avatarUrl: null,
    failure: null,
  });
  assert.equal(page.getState().view.nickname, "平台玩家甲乙");
  assert.equal(page.getState().view.levelCaption, "等级 — · 平台昵称已授权");
  // Copy callback wired through home entry.
  const theme = createTheme();
  const pstate = page.getState();
  const profileLayout = computeProfileLayout(theme, {
    view: pstate.view,
    safeTop: pstate.safeArea.topStart,
    safeBottom: pstate.safeArea.bottomSafe,
    logicalHeight: pstate.safeArea.logicalHeight,
  });
  const copyCenter = centerOf(profileLayout.copyButtonRect);
  page.onInput(tapInput(copyCenter.x, copyCenter.y));
  assert.deepEqual(copied, [pstate.view.playerId]);
  assert.equal(page.getState().statusLine.text, PROFILE_COPY_SUCCESS_TEXT);
});

// ---------------------------------------------------------------------------
// Static boundary
// ---------------------------------------------------------------------------

test("profile page/core stay local-only without raw host, payment, network or extra privacy APIs", async () => {
  for (const file of [PROFILE_PAGE_SOURCE, PROFILE_CORE_SOURCE]) {
    const source = await readFile(file, "utf8");
    const imports = source.split("\n").filter((line) => line.includes("import "));
    for (const line of imports) {
      assert.equal(
        /platform\/douyin|network|payment|requestPayment|getPhoneNumber|getLocation|chooseAddress|getUserInfo|clipboard/i.test(
          line,
        ),
        false,
        `${path.basename(file)}: ${line}`,
      );
      assert.equal(/\btt\.|\bwx\./.test(line), false, line);
    }
    assert.equal(
      /requestPayment|createReward|grantDrop|tt\.getUserInfo|\btt\.|setClipboardData/.test(source),
      false,
      path.basename(file),
    );
  }
  const pageSource = await readFile(PROFILE_PAGE_SOURCE, "utf8");
  assert.equal(
    /from "\.\.\/\.\.\/platform\/(?!types\.ts")/.test(pageSource),
    false,
  );
  assert.equal(/getPhoneNumber|getLocation|chooseAddress/.test(pageSource), false);
});
