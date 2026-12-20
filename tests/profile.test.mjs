import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_PROFILE_SENSITIVE_WORDS,
  PROFILE_AGREEMENT_PENDING_NOTICE,
  PROFILE_AGREEMENT_TEXT,
  PROFILE_MISSING_SAVE_NOTICE,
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
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  PROFILE_CLOSE_LABEL,
  PROFILE_KEYBOARD_UNAVAILABLE,
  PROFILE_PAGE_ID,
  PROFILE_RENAME_LABEL,
  PROFILE_RENAME_SAVE_LABEL,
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
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.0";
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

test("B-06 profile view reads local save as single source and never invents fields", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  assert.deepEqual(catalog.totals, { generals: 3, weapons: 2, armors: 2 });
  const save = buildSave();
  const view = buildProfileView(save, { catalog });

  assert.equal(view.saveState, "ready");
  assert.equal(view.nickname, "主公1234");
  assert.equal(view.playerId, "local_11111111-2222-4333-8444-555555555555");
  assert.equal(view.matchesPlayed, 32);
  assert.equal(view.wins, 18);
  assert.equal(view.winRateText, "56%");
  assert.equal(formatWinRate(0, 0), "0%");
  assert.equal(view.rankText, "天梯未开放");
  assert.deepEqual(
    view.unlockProgress.map((item) => item.text),
    ["武将 1/3", "武器 1/2", "盔甲 0/2"],
  );
  assert.equal(view.saveVersionText, "v1");
  assert.equal(view.agreementText, PROFILE_AGREEMENT_TEXT);
  assert.equal(view.levelText, "—");
  assert.equal(view.authorized, false);
  assert.equal(view.identitySource, "local_default");
  assert.equal(view.identityNotice, PROFILE_UNAUTHORIZED_NOTICE);
  assert.equal(describeProfileState(view), "unauthorized");

  const withoutCatalog = buildProfileView(save, { catalog: null });
  assert.deepEqual(
    withoutCatalog.unlockProgress.map((item) => item.text),
    ["武将 已解锁 1", "武器 已解锁 1", "盔甲 已解锁 0"],
  );
});

test("authorized platform identity displays platform nickname/avatar and falls back cleanly", () => {
  const save = buildSave();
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

  const failed = buildProfileView(save, {
    identity: {
      source: "local_default",
      failure: { code: "failed", message: "host down" },
    },
  });
  assert.equal(failed.identityNotice, "平台头像昵称暂不可用，已使用本地默认资料");

  const missing = buildProfileView(
    createDefaultSave({ random: deterministicRandom(0.1) }),
    { saveState: "missing" },
  );
  assert.equal(missing.saveState, "missing");
  assert.equal(missing.saveNotice, PROFILE_MISSING_SAVE_NOTICE);
  assert.equal(describeProfileState(missing), "no_save");
});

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

test("profile page renders authorized, unauthorized and no-save states with required fields and no extra privacy", async () => {
  const tables = await loadTables();
  const { store } = createLoadedStore();
  const theme = createTheme();
  const states = [];

  const unauthorizedPage = createProfilePage({ saveStore: store, tables });
  states.push(unauthorizedPage.getState());
  assert.equal(unauthorizedPage.getState().status, "unauthorized");
  assert.equal(
    unauthorizedPage.getState().view.identityNotice,
    PROFILE_UNAUTHORIZED_NOTICE,
  );

  const authorizedPage = createProfilePage({
    saveStore: store,
    tables,
    identity: {
      source: "platform",
      nickname: "黄伟",
      avatarUrl: "https://example.invalid/a.png",
      failure: null,
    },
  });
  states.push(authorizedPage.getState());
  assert.equal(authorizedPage.getState().status, "authorized");
  assert.equal(authorizedPage.getState().view.nickname, "黄伟");

  const missingPage = createProfilePage({ tables });
  states.push(missingPage.getState());
  assert.equal(missingPage.getState().status, "no_save");
  assert.equal(missingPage.getState().view.saveState, "missing");
  assert.match(missingPage.getState().view.nickname, /^主公\d{4}$/);

  for (const state of states) {
    const layout = computeProfileLayout(theme, {
      view: state.view,
      notice: { tone: "success", message: "昵称已更新为“新名A”" },
    });
    const { context, ops } = createRecordingContext();
    drawProfile(context, theme, layout);
    const texts = renderedTexts(ops);
    assert.ok(texts.includes(PROFILE_TITLE));
    assert.ok(texts.includes("昵称"));
    assert.ok(texts.includes(PROFILE_RENAME_LABEL));
    assert.ok(texts.includes("战绩"));
    assert.ok(texts.includes("段位"));
    assert.ok(texts.includes("天梯未开放"));
    assert.ok(texts.includes("解锁进度"));
    assert.ok(texts.includes("玩家 ID"));
    assert.equal(texts.includes("存档版本"), false);
    assert.ok(texts.includes(PROFILE_AGREEMENT_TEXT));
    assert.ok(texts.includes(PROFILE_CLOSE_LABEL));
    assert.ok(texts.some((text) => text.startsWith("等级 —")));
    for (const line of layout.footnoteLines) assert.ok(texts.includes(line));
    const joined = texts.join("\n");
    assert.equal(joined.includes("等级 12"), false);
    assert.equal(/手机号|身份证|位置|通讯录/.test(joined), false);
    assert.equal(
      texts.filter((text) => text === "天梯未开放").length,
      1,
    );
    const closeOp = ops.find(
      (entry) => entry.op === "fillText" && entry.text === PROFILE_CLOSE_LABEL,
    );
    assert.equal(closeOp.fillStyle, theme.colors["text/primary"]);
  }

  const agreementCalls = [];
  const pageWithAgreement = createProfilePage({
    saveStore: store,
    tables,
    onOpenAgreement(kind) {
      agreementCalls.push(kind);
    },
  });
  const agreementLayout = computeProfileLayout(theme, {
    view: pageWithAgreement.getState().view,
  });
  pageWithAgreement.onInput(
    tapInput(
      agreementLayout.agreementRect.x + 4,
      agreementLayout.agreementRect.y + 4,
    ),
  );
  assert.deepEqual(agreementCalls, ["agreement"]);

  const pageWithPending = createProfilePage({ saveStore: store, tables });
  pageWithPending.onInput(
    tapInput(
      agreementLayout.agreementRect.x + 4,
      agreementLayout.agreementRect.y + 4,
    ),
  );
  assert.equal(
    pageWithPending.getState().lastNotice.message,
    PROFILE_AGREEMENT_PENDING_NOTICE,
  );
});

test("no-save/failing store falls back to defaults without blocking and rename stays safe", () => {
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
  assert.equal(fallbackPage.getState().view.nickname, original);

  const noStorePage = createProfilePage({});
  assert.equal(noStorePage.getState().status, "no_save");
  assert.match(noStorePage.getState().view.nickname, /^主公\d{4}$/);
});

test("OVL-06 layout fits 750x1334 with safe areas and large text; all interactive targets are >= 88", async () => {
  const tables = await loadTables();
  const catalog = createProfileCatalog(tables);
  const save = buildSave({
    unlocked: {
      generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      weapons: ["eq_qinglongdao", "eq_zhangbashemao"],
      armors: ["eq_xuantiejia", "eq_baguapao"],
    },
  });
  const views = [
    buildProfileView(save, { catalog }),
    buildProfileView(save, {
      catalog,
      identity: {
        source: "platform",
        nickname: "平台十二字测试昵称",
        avatarUrl: "https://example.invalid/a.png",
      },
    }),
    buildProfileView(createDefaultSave({ random: deterministicRandom(0.3) }), {
      catalog,
      saveState: "missing",
      saveNotice: "本地存档读取失败，当前使用安全默认资料，不影响开局与进展展示。",
    }),
  ];
  const preferenceMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  for (const preferences of preferenceMatrix) {
    const theme = createTheme(preferences);
    for (const view of views) {
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        const layout = computeProfileLayout(theme, {
          view,
          ...insets,
          notice: { tone: "success", message: "昵称已更新为“主公新名”" },
        });
        assert.ok(layout.cardRect.x >= 0);
        assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
        assert.ok(layout.cardRect.y >= insets.safeTop, `top ${layout.cardRect.y} >= ${insets.safeTop}`);
        assert.ok(
          layout.cardRect.y + layout.cardRect.height <=
            LOGICAL_HEIGHT - insets.safeBottom,
          `bottom ${layout.cardRect.y + layout.cardRect.height} <= ${LOGICAL_HEIGHT - insets.safeBottom}`,
        );
        assert.equal(layout.closeIconHitRect.width, 88);
        assert.equal(layout.closeIconHitRect.height, 88);
        assert.ok(layout.renameButtonRect.width >= 88);
        assert.ok(layout.renameButtonRect.height >= 88);
        assert.equal(layout.agreementRect.height, 88);
        assert.ok(layout.agreementRect.width >= 88);
        assert.equal(layout.closeButtonRect.height, 88);
        assert.ok(layout.closeButtonRect.width >= 88);

        const centerX = (rect) => rect.x + rect.width / 2;
        const centerY = (rect) => rect.y + rect.height / 2;
        assert.deepEqual(
          hitTestProfile(layout, centerX(layout.closeIconHitRect), centerY(layout.closeIconHitRect)),
          { kind: "close-icon" },
        );
        assert.deepEqual(
          hitTestProfile(layout, centerX(layout.renameButtonRect), centerY(layout.renameButtonRect)),
          { kind: "rename" },
        );
        assert.deepEqual(
          hitTestProfile(layout, centerX(layout.agreementRect), centerY(layout.agreementRect)),
          { kind: "agreement" },
        );
        assert.deepEqual(
          hitTestProfile(layout, centerX(layout.closeButtonRect), centerY(layout.closeButtonRect)),
          { kind: "close-button" },
        );

        const renameLayout = computeProfileRenameLayout(theme, {
          draft: "新名字A",
          error: "昵称包含敏感词，请修改",
          currentNickname: view.nickname,
        });
        assert.ok(renameLayout.cardRect.x >= 0);
        assert.ok(
          renameLayout.cardRect.x + renameLayout.cardRect.width <=
            LOGICAL_WIDTH,
        );
        assert.ok(renameLayout.cardRect.y >= 0);
        assert.ok(
          renameLayout.cardRect.y + renameLayout.cardRect.height <=
            LOGICAL_HEIGHT,
        );
        assert.equal(renameLayout.fieldRect.height, 88);
        assert.equal(renameLayout.cancelRect.height, 88);
        assert.equal(renameLayout.saveRect.height, 88);
        assert.ok(renameLayout.cancelRect.width >= 88);
        assert.ok(renameLayout.saveRect.width >= 88);
        assert.equal(
          hitTestProfileRename(
            renameLayout,
            renameLayout.fieldRect.x + 4,
            renameLayout.fieldRect.y + 4,
          ),
          "draft",
        );
        assert.equal(
          hitTestProfileRename(
            renameLayout,
            renameLayout.cancelRect.x + 4,
            renameLayout.cancelRect.y + 4,
          ),
          "cancel",
        );
        assert.equal(
          hitTestProfileRename(
            renameLayout,
            renameLayout.saveRect.x + 4,
            renameLayout.saveRect.y + 4,
          ),
          "save",
        );
        assert.equal(
          hitTestProfileRename(
            renameLayout,
            renameLayout.cardRect.x + 4,
            renameLayout.cardRect.y + 4,
          ),
          "inside",
        );
        assert.equal(hitTestProfileRename(renameLayout, 2, 2), "backdrop");
      }
    }
  }
});

test("rename flow supports success, failure reasons, back handling and keeps original nickname untouched", async () => {
  const tables = await loadTables();
  const theme = createTheme();
  const scenarios = [
    { draft: "a", reason: "too_short", message: "昵称长度需为 2–12 个字符" },
    {
      draft: "一二三四五六七八九十甲乙丙",
      reason: "too_long",
      message: "昵称长度需为 2–12 个字符",
    },
    {
      draft: "abc def",
      reason: "invalid_chars",
      message: "昵称仅支持中文、字母和数字",
    },
    {
      draft: "大傻逼",
      reason: "sensitive",
      message: "昵称包含敏感词，请修改",
    },
  ];

  for (const scenario of scenarios) {
    const { store } = createLoadedStore();
    const original = store.getState().save.player_profile.nickname;
    const originalData = structuredClone(store.getState().save);
    const page = createProfilePage({ saveStore: store, tables });
    const layout = computeProfileLayout(theme, {
      view: page.getState().view,
    });
    page.onInput(
      tapInput(
        layout.renameButtonRect.x + layout.renameButtonRect.width / 2,
        layout.renameButtonRect.y + layout.renameButtonRect.height / 2,
      ),
    );
    assert.equal(page.getState().renameOpen, true);
    assert.equal(page.getState().renameState, "editing");
    assert.equal(page.getState().renameDraft, original);

    assert.equal(page.setRenameDraft(scenario.draft), true);
    assert.equal(page.submitRename(), false);
    const state = page.getState();
    assert.equal(state.renameState, "failure");
    assert.equal(state.renameError, scenario.message);
    assert.equal(state.renameOpen, true);
    assert.equal(state.view.nickname, original);
    assert.equal(state.lastNotice.tone, "failure");
    assert.ok(state.lastNotice.message.includes(scenario.message));
    assert.equal(store.getState().save.player_profile.nickname, original);
    assert.deepEqual(store.getState().save, originalData);

    const renameLayout = computeProfileRenameLayout(theme, {
      draft: scenario.draft,
      error: scenario.message,
      currentNickname: original,
    });
    const { context, ops } = createRecordingContext();
    drawProfileRename(context, theme, renameLayout);
    const texts = renderedTexts(ops);
    assert.ok(texts.includes("修改昵称"));
    assert.ok(texts.includes(scenario.draft));
    assert.ok(texts.includes(scenario.message));
    assert.ok(texts.includes(PROFILE_RENAME_SAVE_LABEL));
    assert.ok(texts.includes("取消"));
    assert.ok(texts.some((text) => /^\d+\/12$/.test(text)));
  }

  {
    const { store } = createLoadedStore();
    const original = store.getState().save.player_profile.nickname;
    const page = createProfilePage({ saveStore: store, tables });
    assert.equal(page.openRename(), true);
    assert.equal(page.setRenameDraft(original), true);
    assert.equal(page.submitRename(), true);
    assert.equal(page.getState().renameOpen, false);
    assert.equal(page.getState().renameError, null);
    assert.equal(page.getState().renameState, "idle");
    assert.equal(page.getState().renameDraft, "");
    assert.equal(page.getState().lastNotice, null);
    assert.equal(store.getState().save.player_profile.nickname, original);
  }

  {
    const { fake, store } = createLoadedStore();
    const original = store.getState().save.player_profile.nickname;
    const originalData = structuredClone(store.getState().save);
    const states = [];
    const page = createProfilePage({
      saveStore: store,
      tables,
      onRenameStateChange(state) {
        states.push(state);
      },
    });
    assert.equal(page.openRename(), true);
    assert.equal(page.setRenameDraft("新名B"), true);
    fake.failNext("storage.setItem", "failed");
    assert.equal(page.submitRename(), false);
    assert.equal(page.getState().renameState, "failure");
    assert.equal(
      page.getState().renameError,
      "改名保存失败，已保留原昵称",
    );
    assert.equal(page.getState().view.nickname, original);
    assert.equal(store.getState().save.player_profile.nickname, original);
    assert.deepEqual(store.getState().save, originalData);
    assert.ok(states.includes("submitting"));
    fake.clearInjected();
  }

  {
    const { store } = createLoadedStore();
    const originalData = structuredClone(store.getState().save);
    const states = [];
    const page = createProfilePage({
      saveStore: store,
      tables,
      onRenameStateChange(state) {
        states.push(state);
      },
    });
    assert.equal(page.openRename(), true);
    assert.equal(page.setRenameDraft("新名B"), true);
    assert.equal(page.submitRename(), true);
    const state = page.getState();
    assert.equal(state.renameOpen, false);
    assert.equal(state.renameState, "success");
    assert.equal(state.renameError, null);
    assert.equal(state.view.nickname, "新名B");
    assert.equal(state.renameCount, 0);
    assert.equal(state.lastNotice.tone, "success");
    assert.ok(state.lastNotice.message.includes("新名B"));
    assert.deepEqual(states, ["editing", "submitting", "success"]);
    assert.equal(store.getState().save.player_profile.nickname, "新名B");
    assert.deepEqual(
      withoutNickname(store.getState().save),
      withoutNickname(originalData),
    );

    const layout = computeProfileLayout(theme, {
      view: state.view,
    });
    const { context, ops } = createRecordingContext();
    drawProfile(context, theme, layout);
    const texts = renderedTexts(ops);
    assert.ok(texts.includes("新名B"));
    assert.equal(texts.includes(state.lastNotice.message), false);
    assert.equal(page.getState().lastNotice.tone, "success");

    assert.equal(page.openRename(), true);
    assert.equal(page.getState().renameDraft, "新名B");
    assert.equal(page.handleBack(), true);
    assert.equal(page.getState().renameOpen, false);
    assert.equal(page.handleBack(), false);
  }

  {
    const { store } = createLoadedStore();
    const originalNickname = store.getState().save.player_profile.nickname;
    const backs = [];
    const page = createProfilePage({
      saveStore: store,
      tables,
      onBackRequested(source, state) {
        backs.push([source, state.view.nickname]);
      },
    });
    const layout = computeProfileLayout(theme, {
      view: page.getState().view,
    });
    page.onInput(
      tapInput(
        layout.closeIconHitRect.x + 4,
        layout.closeIconHitRect.y + 4,
      ),
    );
    assert.deepEqual(backs, [["close-icon", originalNickname]]);
    page.onInput(
      tapInput(
        layout.closeButtonRect.x + 4,
        layout.closeButtonRect.y + 4,
      ),
    );
    assert.deepEqual(backs[1], ["close-button", originalNickname]);
    page.handleBack();
    assert.deepEqual(backs[2], ["system", originalNickname]);
  }
});

test("platform keyboard adapter wires show/input/confirm/complete and local stub injection", async () => {
  const showCalls = [];
  let autoConfirm = true;
  let fake;
  fake = createLocalPlatform({
    keyboard: {
      show(options) {
        showCalls.push(options);
        if (autoConfirm) {
          autoConfirm = false;
          fake.emitKeyboardConfirm("确认名");
        }
      },
      hide() {
        fake.emitKeyboardComplete("");
      },
    },
  });
  const requester = createPlatformTextInput(fake);
  const drafts = [];
  const confirmed = await requester("旧名", 12, (value) => drafts.push(value));
  assert.equal(confirmed, "确认名");
  assert.deepEqual(drafts, ["确认名"]);
  assert.equal(showCalls.length, 1);
  assert.equal(showCalls[0].defaultValue, "旧名");
  assert.equal(showCalls[0].maxLength, 12);
  assert.equal(fake.calls.some((call) => call.method === "keyboard.showKeyboard"), true);
  assert.equal(fake.calls.some((call) => call.method === "keyboard.hideKeyboard"), true);

  // onKeyboardComplete also settles the pending input.
  fake.clearInjected();
  const completed = requester("旧名", 12);
  await Promise.resolve();
  fake.emitKeyboardInput("完成名");
  fake.emitKeyboardComplete("完成名");
  assert.equal(await completed, "完成名");

  // Unavailable host degrades as a rejection the page can surface honestly.
  fake.failNext("keyboard.showKeyboard", "unavailable", "keyboard unavailable");
  await assert.rejects(requester("旧名", 12), /keyboard unavailable/);
});

test("rename opens keyboard immediately, updates draft live, saves and silently closes same nickname", async () => {
  const tables = await loadTables();
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  assert.equal(store.load().ok, true);
  const original = store.getState().save.player_profile.nickname;
  const requests = [];
  let changeDraft = null;
  let resolveInput = null;
  const page = createProfilePage({
    saveStore: store,
    tables,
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
  changeDraft("新名甲");
  assert.equal(page.getState().renameDraft, "新名甲");
  resolveInput("新名甲");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(page.getState().renameDraft, "新名甲");
  assert.equal(page.submitRename(), true);
  assert.equal(store.getState().save.player_profile.nickname, "新名甲");

  // Same nickname closes editing without an error dialog or toast.
  const page2 = createProfilePage({
    saveStore: store,
    tables,
    onRequestTextInput(current) {
      return current;
    },
  });
  assert.equal(page2.openRename(), true);
  assert.equal(page2.getState().renameDraft, "新名甲");
  assert.equal(page2.submitRename(), true);
  assert.equal(page2.getState().renameOpen, false);
  assert.equal(page2.getState().renameError, null);
  assert.equal(page2.getState().lastNotice, null);
  assert.equal(store.getState().save.player_profile.nickname, "新名甲");

  // Keyboard failure gives an honest inline hint and still allows cancel.
  const page3 = createProfilePage({
    saveStore: store,
    tables,
    onRequestTextInput() {
      return Promise.reject(new Error("unavailable"));
    },
  });
  assert.equal(page3.openRename(), true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(page3.getState().renameError, PROFILE_KEYBOARD_UNAVAILABLE);
  assert.equal(page3.getState().renameOpen, true);
  assert.equal(page3.cancelRename(), true);
});

test("openProfilePage integrates with AppShell and back closes rename before profile", () => {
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

  const store = createSaveStore(fake, { configVersion: "2.0.0" });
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

  // Rename success stays silent (log only, no toast overlay).
  clock += 500;
  assert.equal(page.openRename(), true);
  assert.equal(page.setRenameDraft("主公新名"), true);
  assert.equal(page.submitRename(), true);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(page.getState().lastNotice.tone, "success");
  assert.equal(app.getState().currentPageId, PROFILE_PAGE_ID);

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

test("profile page/core stay local-only without raw host, payment, network or extra privacy APIs", async () => {
  for (const file of [PROFILE_PAGE_SOURCE, PROFILE_CORE_SOURCE]) {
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
  const pageSource = await readFile(PROFILE_PAGE_SOURCE, "utf8");
  assert.equal(
    /from "\.\.\/\.\.\/platform\/(?!types\.ts")/.test(pageSource),
    false,
  );
  assert.equal(/getPhoneNumber|getLocation|chooseAddress/.test(pageSource), false);
});
