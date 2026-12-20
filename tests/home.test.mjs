import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  HOME_ACTIVE_NAV_ID,
  HOME_BRAND_TITLE,
  HOME_CAPSULE_LABEL,
  HOME_LADDER_TEXT,
  HOME_MODE_LABEL,
  HOME_NAV_ITEMS,
  HOME_RAIL_ITEMS,
  HOME_SIDEBAR_REVISIT_LABEL,
  HOME_STATE_IDS,
  HOME_TEACHING_PAUSED_LABEL,
  HOME_TEACHING_REQUIRED_TEXT,
  REFERENCE_EMPTY_DESCRIPTION,
  REFERENCE_EMPTY_HEADING,
  REFERENCE_NO_TERRAIN_TAG,
  REFERENCE_TITLE,
  buildReferenceModel,
  resolveHomeBaseStateId,
} from "../src/core/home/index.ts";
import { createDefaultSave, createSaveStore, SAVE_SLOT_KEYS } from "../src/core/save/index.ts";
import { getConfirmScene, computeConfirmLayout } from "../src/view/pages/confirm.ts";
import {
  HOME_NAV_HEIGHT,
  HOME_NOTICE_MIN_HEIGHT,
  HOME_PAGE_ID,
  HOME_RAIL_ITEM_HEIGHT,
  HOME_RAIL_ITEM_HEIGHT_LARGE,
  HOME_SCREEN_ID,
  HOME_TOPBAR_HEIGHT,
  REFERENCE_PAGE_ID,
  computeHomeLayout,
  computeReferenceLayout,
  createHomePage,
  createReferencePage,
  drawHome,
  drawReference,
  hitTestHome,
  hitTestReference,
  openHomePage,
  openReferencePage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.0";

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

async function loadTables() {
  const names = [
    "units",
    "characters",
    "generals",
    "name_recipes",
    "formations",
    "formation_slots",
    "equipment",
    "techs",
    "drops_unlocks",
    "economy_params",
    "mode_params",
    "hex_grid",
    "occupancy",
    "pathfinding",
    "barracks",
    "map",
  ];
  const entries = await Promise.all(
    names.map(async (name) => [name, await readTable(name)]),
  );
  return Object.fromEntries(entries);
}

const tables = await loadTables();

function createStore(overrides = {}) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: CONFIG_VERSION });
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  const entries = Object.entries(overrides);
  if (entries.length > 0) {
    const updated = store.update((draft) => {
      for (const [key, value] of entries) {
        if (key === "loadout") {
          draft.loadout = JSON.parse(JSON.stringify(value));
        } else if (key === "teachingCompleted") {
          draft.teaching.completed = value === true;
          if (value === true) {
            draft.teaching.completed_steps = [1, 2, 3, 4, 5, 6];
          }
        } else if (key === "matchesPlayed") {
          draft.meta.matches_played = value;
        } else if (key === "wins") {
          draft.meta.wins = value;
        } else if (key === "nickname") {
          draft.player_profile.nickname = value;
        }
      }
    });
    assert.equal(updated.ok, true);
  }
  return { fake, store };
}

function tapInput(x, y, timestamp = 0) {
  return {
    type: "tap",
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp,
    durationMs: 0,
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
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    stroke: make("stroke"),
    fill: make("fill"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderPage(page, theme = createTheme(), now = 0) {
  const { context, ops } = createRecordingContext();
  page.render({
    context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
  return {
    texts: ops.filter((entry) => entry.op === "fillText").map((entry) => String(entry.text)),
    ops,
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

function touchEvent(x, y, id = 1) {
  return { changedTouches: [{ identifier: id, screenX: x, screenY: y }] };
}

function tapLogical(fake, logicalX, logicalY, id = 1) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y, id));
  fake.emitTouch("end", touchEvent(x, y, id));
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test("home layout follows SCR-01 dimensions, safe areas, accessibility and touch targets", () => {
  const preferencesMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  for (const preferences of preferencesMatrix) {
    const theme = createTheme(preferences);
    for (const insets of [
      { safeTop: 0, safeBottom: 0 },
      { safeTop: 44, safeBottom: 34 },
      { safeTop: 80, safeBottom: 68 },
    ]) {
      for (const railExpanded of [false, true]) {
        const layout = computeHomeLayout(theme, {
          ...insets,
          railExpanded,
          profileGlyph: "黄",
        });
        assert.equal(layout.topbarRect.height, HOME_TOPBAR_HEIGHT);
        assert.equal(layout.topbarRect.y, insets.safeTop);
        assert.equal(layout.capsuleRect.x + layout.capsuleRect.width, LOGICAL_WIDTH - 8);
        assert.equal(layout.capsuleRect.width, 166);
        assert.equal(layout.capsuleRect.height, 52);
        assert.ok(layout.capsuleRect.y >= insets.safeTop);
        assert.ok(layout.capsuleRect.y + layout.capsuleRect.height <= layout.topbarRect.y + layout.topbarRect.height);
        // Icons are horizontal 88x88 and left of the capsule reserve.
        assert.equal(layout.settings.hitRect.width, 88);
        assert.equal(layout.settings.hitRect.height, 88);
        assert.equal(layout.tutorial.hitRect.width, 88);
        assert.equal(layout.tutorial.hitRect.height, 88);
        assert.ok(layout.tutorial.hitRect.x + layout.tutorial.hitRect.width <= layout.capsuleRect.x - 20);
        assert.equal(layout.accountHitRect.height, 88);
        assert.ok(layout.accountHitRect.width >= 88);
        // Brand and mode group stay centered on 375.
        assert.equal(layout.brandFontSize, 78);
        assert.equal(layout.brandRuleRect.width, 280);
        assert.equal(layout.brandRuleRect.x + layout.brandRuleRect.width / 2, 375);
        assert.equal(layout.modeButtons.length, 2);
        assert.equal(layout.modeButtons[0].id, "ai");
        assert.equal(layout.modeButtons[1].id, "player");
        for (const button of layout.modeButtons) {
          assert.equal(button.visualRect.width, 260);
          assert.equal(button.visualRect.height, 138);
          assert.ok(button.hitRect.width >= 88 && button.hitRect.height >= 88);
        }
        const [human, player] = layout.modeButtons;
        assert.ok(human.visualRect.x >= 0);
        assert.equal(player.visualRect.x - (human.visualRect.x + human.visualRect.width), 12);
        assert.equal(human.visualRect.x + (human.visualRect.width + player.visualRect.width + 12) / 2, 375);
        assert.equal(player.enabled, false);
        assert.equal(player.tag, "未开放");
        assert.equal(human.tag, null);
        // Ladder is closed text only, non-fabricated.
        assert.equal(layout.ladderVisible, true);
        assert.ok(layout.ladderRect);
        assert.equal(layout.ladderRect.height, 36);
        // Rail handle 72x88 with touch target >= 88, no overlap with human button.
        if (!railExpanded) {
          assert.equal(layout.rail.handleRect.width, 72);
          assert.equal(layout.rail.handleRect.height, 88);
          assert.ok(layout.rail.handleHitRect.width >= 88);
          assert.ok(layout.rail.handleHitRect.height >= 88);
          assert.ok(layout.rail.handleHitRect.x + layout.rail.handleHitRect.width <= human.visualRect.x);
        } else {
          assert.equal(layout.rail.items.length, HOME_RAIL_ITEMS.length);
          assert.deepEqual(
            layout.rail.items.map((item) => item.id),
            ["shop", "monthly", "activity", "reference"],
          );
          for (const item of layout.rail.items) {
            const expectedHeight = preferences.largeText
              ? HOME_RAIL_ITEM_HEIGHT_LARGE
              : HOME_RAIL_ITEM_HEIGHT;
            assert.equal(item.visualRect.width, 100);
            assert.equal(item.visualRect.height, expectedHeight);
            assert.ok(item.hitRect.width >= 88 && item.hitRect.height >= 88);
            assert.ok(item.visualRect.x + item.visualRect.width <= human.visualRect.x);
          }
          const reference = layout.rail.items[3];
          assert.equal(reference.tag, "百科");
          assert.equal(layout.rail.items[0].tag, "即将开放");
          assert.equal(layout.rail.items[1].tag, "即将开放");
          assert.equal(layout.rail.items[2].tag, "即将开放");
          assert.ok(layout.rail.collapseHitRect.height >= 88);
          assert.ok(layout.rail.collapseHitRect.width >= 88);
        }
        // Sidebar placeholder and bottom nav sit clear of each other and within safe bottom.
        assert.equal(layout.navRect.height, HOME_NAV_HEIGHT);
        assert.equal(layout.navRect.y + layout.navRect.height, LOGICAL_HEIGHT - insets.safeBottom);
        assert.equal(layout.navButtons.length, 3);
        assert.deepEqual(layout.navButtons.map((button) => button.label), ["阵容", "对局", "图鉴"]);
        const activeNav = layout.navButtons.find((button) => button.id === HOME_ACTIVE_NAV_ID);
        assert.ok(activeNav?.active);
        for (const button of layout.navButtons) {
          assert.ok(button.visualRect.width >= 88);
          assert.ok(button.visualRect.height >= 88);
          assert.equal(button.visualRect.y + button.visualRect.height, layout.navRect.y + 10 + 92);
        }
        assert.equal(layout.sidebarPlaceholderRect.height, 60);
        assert.ok(layout.sidebarPlaceholderRect.y + layout.sidebarPlaceholderRect.height <= layout.navRect.y - 16);
        assert.ok(layout.sidebarPlaceholderRect.x >= 0);
        assert.ok(layout.sidebarPlaceholderRect.x + layout.sidebarPlaceholderRect.width <= LOGICAL_WIDTH);
        // Everything remains inside the screen.
        for (const rect of [
          layout.topbarRect,
          layout.brandRuleRect,
          layout.rail.rect,
          layout.sidebarPlaceholderRect,
          layout.navRect,
          ...layout.modeButtons.map((button) => button.visualRect),
          ...layout.navButtons.map((button) => button.visualRect),
        ]) {
          assert.ok(rect.x >= 0 && rect.y >= insets.safeTop, JSON.stringify({ rect, insets }));
          assert.ok(rect.x + rect.width <= LOGICAL_WIDTH, JSON.stringify({ rect }));
          assert.ok(rect.y + rect.height <= LOGICAL_HEIGHT - insets.safeBottom, JSON.stringify({ rect }));
        }
      }
    }
  }
});

test("home top icons align their visible boxes to the capsule-aware right boundary", () => {
  const theme = createTheme({});
  const measured = computeHomeLayout(theme, {
    safeTop: 0,
    safeBottom: 0,
    capsule: {
      x: 586.5,
      y: -148.63,
      width: 148.5,
      height: 60,
      right: 735,
      bottom: -88.63,
    },
  });
  assert.equal(measured.capsulePlaceholderVisible, false);
  // Capsule sits above the top bar: normal right margin, visible icon flush with it.
  assert.equal(measured.tutorial.hitRect.x + measured.tutorial.hitRect.width, 734);
  assert.equal(measured.tutorial.iconRect.x + measured.tutorial.iconRect.width, 734);
  assert.equal(measured.tutorial.labelCenterX, 712);
  assert.equal(measured.settings.iconRect.x + measured.settings.iconRect.width, 734 - 88 - 12);
  // Overlapping iPhone capsule: visible icon and label stay left of capsule.x - 8.
  const overlapped = computeHomeLayout(theme, {
    safeTop: 0,
    safeBottom: 0,
    capsule: {
      x: 280,
      y: 20,
      width: 100,
      height: 48,
      right: 380,
      bottom: 68,
    },
  });
  assert.equal(overlapped.capsulePlaceholderVisible, false);
  assert.equal(overlapped.tutorial.hitRect.x + overlapped.tutorial.hitRect.width, 272);
  assert.equal(overlapped.tutorial.iconRect.x + overlapped.tutorial.iconRect.width, 272);
  assert.equal(overlapped.tutorial.labelCenterX, 250);
  assert.equal(overlapped.tutorial.iconRect.x + overlapped.tutorial.iconRect.width <= 272, true);
});

test("home renders approved SCR-01 content without fake commerce or ladder scores", () => {
  const { store } = createStore({ teachingCompleted: true });
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 1000,
    systemInfo: undefined,
  });
  const { texts } = renderPage(page);
  for (const expected of [
    HOME_BRAND_TITLE,
    HOME_MODE_LABEL,
    "人机",
    "玩家",
    "未开放",
    HOME_LADDER_TEXT,
    "设置",
    "教程",
    "个人信息",
    HOME_CAPSULE_LABEL,
    "展开",
    HOME_SIDEBAR_REVISIT_LABEL,
    "阵容",
    "对局",
    "图鉴",
  ]) {
    assert.ok(texts.includes(expected), `missing text: ${expected}`);
  }
  const joined = texts.join("\n");
  for (const forbidden of [
    "立即购买",
    "立即开通",
    "限时折扣",
    "优惠券",
    "¥",
    "￥",
    "0 分",
    "青铜",
    "白银",
    "黄金",
    "AI 练习",
  ]) {
    assert.equal(joined.includes(forbidden), false, forbidden);
  }
  assert.equal(texts.includes("商城"), false);
  assert.equal(texts.includes("月卡"), false);
  assert.equal(texts.includes("活动"), false);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);
  assert.equal(page.getState().ladder.score, null);
  assert.equal(page.getState().ladder.rank, null);
});

test("M01 default, M02 returning and rail expand/collapse M09 work through hit testing", () => {
  const theme = createTheme();
  const { store } = createStore({ teachingCompleted: true });
  const notices = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 100,
    onNotice: (notice) => notices.push(notice),
  });
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);
  page.setRailExpanded(true);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.railToggle);
  assert.equal(page.getState().railExpanded, true);
  const expanded = computeHomeLayout(theme, { railExpanded: true });
  const texts = renderPage(page, theme).texts;
  for (const item of HOME_RAIL_ITEMS) {
    for (const char of Array.from(item.label)) {
      assert.ok(texts.includes(char), `${item.id} char ${char}`);
    }
    assert.ok(texts.includes(item.tag), item.tag);
  }
  assert.ok(texts.includes("收起"));
  page.setRailExpanded(false);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);
  const collapsed = computeHomeLayout(theme, { railExpanded: false });
  const handle = page;
  handle.onInput?.(tapInput(...Object.values(centerOf(collapsed.rail.handleHitRect))));
  assert.equal(page.getState().stateId, HOME_STATE_IDS.railToggle);
  assert.equal(page.getState().railExpanded, true);
  page.onInput?.(tapInput(...Object.values(centerOf(expanded.rail.collapseHitRect))));
  assert.equal(page.getState().railExpanded, false);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);
  assert.equal(notices.length, 0);

  const returning = createStore({ teachingCompleted: true, matchesPlayed: 2, wins: 1 });
  const page2 = createHomePage({ tables, saveStore: returning.store, now: () => 200 });
  assert.equal(page2.getState().stateId, HOME_STATE_IDS.returning);
});

test("home expanded rail collapses on blank tap while rail items, collapse button and mode stay active", () => {
  const { store } = createStore({ teachingCompleted: true });
  const nav = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 120,
    onNavigate: (target) => nav.push(target),
  });
  const theme = createTheme();
  const collapsed = computeHomeLayout(theme);
  const expanded = computeHomeLayout(theme, { railExpanded: true });

  // Expand and tap a blank area outside all interactive regions.
  page.onInput?.(tapInput(...Object.values(centerOf(collapsed.rail.handleHitRect))));
  assert.equal(page.getState().railExpanded, true);
  const blank = { x: 700, y: 600 };
  assert.equal(hitTestHome(expanded, blank.x, blank.y), null);
  assert.equal(page.onInput?.(tapInput(blank.x, blank.y)), true);
  assert.equal(page.getState().railExpanded, false);
  assert.equal(page.getState().lastAction, "rail-collapse");

  // Expanded rail item still opens its destination instead of collapsing.
  page.onInput?.(tapInput(...Object.values(centerOf(collapsed.rail.handleHitRect))));
  assert.equal(page.getState().railExpanded, true);
  page.onInput?.(tapInput(...Object.values(centerOf(expanded.rail.items[0].visualRect))));
  assert.equal(page.getState().railExpanded, true);
  assert.equal(nav[nav.length - 1], "SCR-16");

  // Existing collapse button still collapses.
  page.onInput?.(tapInput(...Object.values(centerOf(expanded.rail.collapseHitRect))));
  assert.equal(page.getState().railExpanded, false);

  // Human mode button still starts a match after collapsing.
  page.onInput?.(tapInput(...Object.values(centerOf(collapsed.modeButtons[0].visualRect))));
  assert.equal(page.getState().matchEvents.length, 1);
  assert.equal(page.getState().matchEvents[0].mode, "ai");
});

test("M06 player disabled logs silently without a reason popup and never blocks the page", () => {
  const { store } = createStore({ teachingCompleted: true });
  const notices = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 300,
    onNotice: (notice) => notices.push(notice),
  });
  const layout = computeHomeLayout(createTheme());
  const player = layout.modeButtons[1];
  const { x, y } = centerOf(player.visualRect);
  page.onInput?.(tapInput(x, y));
  let state = page.getState();
  assert.equal(state.stateId, HOME_STATE_IDS.playerDisabled);
  assert.match(state.notice.text, /玩家/);
  assert.match(state.notice.text, /未开放/);
  assert.equal(state.notice.action, null);
  assert.equal(state.matchEvents.length, 0);
  assert.equal(state.openedPages.length, 0);
  assert.equal(notices.length, 1);
  const rendered = renderPage(page).texts;
  assert.equal(rendered.some((text) => text.includes("玩家对战未开放")), false);
  const layoutWithNotice = computeHomeLayout(createTheme(), {
    notice: page.getState().notice,
  });
  assert.equal(layoutWithNotice.notice, null);
  // Repeated taps keep the page responsive; no notice layer consumes input.
  page.onInput?.(tapInput(x, y));
  assert.equal(page.getState().openedPages.length, 0);
  const ai = layout.modeButtons[0];
  const aiCenter = centerOf(ai.visualRect);
  page.onInput?.(tapInput(aiCenter.x, aiCenter.y));
  assert.equal(page.getState().matchEvents.length, 1);
  assert.equal(page.getState().matchEvents[0].mode, "ai");
});

test("M04 ladder displays closed state without a reason popup when tapped", () => {
  const { store } = createStore({ teachingCompleted: true });
  const page = createHomePage({ tables, saveStore: store, now: () => 400 });
  const { texts } = renderPage(page);
  assert.ok(texts.includes(HOME_LADDER_TEXT));
  const layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  assert.ok(layout.ladderHitRect);
  const { x, y } = centerOf(layout.ladderHitRect);
  page.onInput?.(tapInput(x, y));
  const state = page.getState();
  assert.equal(state.stateId, HOME_STATE_IDS.ladderClosed);
  assert.match(state.notice.text, /天梯未开放/);
  assert.equal(state.ladder.score, null);
  assert.equal(state.ladder.rank, null);
  const rendered = renderPage(page).texts;
  assert.equal(rendered.includes(state.notice.text), false);
  assert.equal(
    computeHomeLayout(createTheme(), { notice: state.notice }).notice,
    null,
  );
});

test("M03 invalid loadout routes to loadout with silent log and no reason popup", () => {
  const { store } = createStore({
    teachingCompleted: true,
    loadout: {
      selected_generals: ["gen_zhangfei"],
      equipment_by_general: { gen_zhangfei: { weapon: null, armor: null } },
    },
  });
  const nav = [];
  const notices = [];
  const matchEvents = [];
  const openedPages = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 500,
    onNavigate: (target) => nav.push(target),
    onNotice: (notice) => notices.push(notice),
    onStartMatch: (event) => matchEvents.push(event),
  });
  let state = page.getState();
  assert.equal(state.baseStateId, HOME_STATE_IDS.invalidLoadout);
  assert.equal(state.loadout.valid, false);
  assert.match(state.loadout.firstIssue, /未解锁/);
  const layout = computeHomeLayout(createTheme());
  const human = layout.modeButtons[0];
  const { x, y } = centerOf(human.visualRect);
  page.onInput?.(tapInput(x, y));
  state = page.getState();
  assert.equal(state.stateId, HOME_STATE_IDS.invalidLoadout);
  assert.ok(state.notice);
  assert.equal(state.notice.action, "open-loadout");
  assert.equal(state.notice.actionLabel, "去配置阵容");
  assert.match(state.notice.text, /无合法阵容/);
  assert.match(state.notice.text, /去配置阵容|前往阵容配置/);
  assert.equal(state.matchEvents.length, 0);
  assert.deepEqual(nav, ["SCR-02"]);
  assert.equal(notices.length, 1);
  assert.equal(openedPages.length, 0);
  assert.equal(renderPage(page).texts.some((text) => text.includes("去配置阵容")), false);
  assert.equal(
    computeHomeLayout(createTheme(), { notice: state.notice }).notice,
    null,
  );

  // Fixing the loadout in the save and refreshing unlocks opening a match (M05).
  const fixed = store.update((draft) => {
    draft.unlocked.generals = ["gen_guanyu"];
    draft.loadout.selected_generals = ["gen_guanyu"];
    draft.loadout.equipment_by_general = {
      gen_guanyu: { weapon: null, armor: null },
    };
  });
  assert.equal(fixed.ok, true);
  page.refresh();
  state = page.getState();
  assert.equal(state.baseStateId, HOME_STATE_IDS.default);
  assert.equal(state.stateId, HOME_STATE_IDS.default);
  page.onInput?.(tapInput(x, y));
  state = page.getState();
  assert.equal(state.stateId, HOME_STATE_IDS.selectAi);
  assert.equal(state.matchEvents.length, 1);
  assert.equal(state.matchEvents[0].mode, "ai");
  assert.deepEqual(state.matchEvents[0].selectedGeneralIds, ["gen_guanyu"]);
  assert.equal(state.selectedMode, "ai");
  assert.equal(nav[nav.length - 1], "SCR-04");
  assert.equal(page.getState().openedPages.length, 0);
});

test("M10 teaching incomplete is unreachable normal state and routes to forced teaching", () => {
  const { store } = createStore();
  const tutorialEvents = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 600,
    onRequireTeaching: (event) => tutorialEvents.push(event),
    onContinueTeaching: (event) => tutorialEvents.push(event),
    onOpenTutorial: (event) => tutorialEvents.push(event),
  });
  assert.equal(page.getState().stateId, HOME_STATE_IDS.teachingRequired);
  assert.equal(page.getState().teaching.completed, false);
  assert.equal(page.getState().teaching.locked, true);
  assert.equal(tutorialEvents.length, 1);
  assert.equal(tutorialEvents[0].kind, "forced");
  assert.equal(tutorialEvents[0].stateId, HOME_STATE_IDS.teachingRequired);
  const { texts } = renderPage(page);
  assert.ok(texts.includes(HOME_TEACHING_REQUIRED_TEXT));
  assert.equal(texts.includes("人机"), false);
  const layout = computeHomeLayout(createTheme(), { guard: true });
  assert.equal(hitTestHome(layout, 200, 400), null);
  assert.equal(page.handleBack?.(), false);
  assert.equal(page.getState().matchEvents.length, 0);
});

test("M11 paused teaching shows continue-teaching, locks human match and unlocks after completion", () => {
  const { store } = createStore();
  const events = [];
  const nav = [];
  const page = createHomePage({
    tables,
    saveStore: store,
    now: () => 700,
    initialTeachingPaused: true,
    onContinueTeaching: (event) => events.push(event),
    onRequireTeaching: (event) => events.push(event),
    onStartMatch: () => assert.fail("must not start match during paused teaching"),
    onNavigate: (target) => nav.push(target),
  });
  let state = page.getState();
  assert.equal(state.stateId, HOME_STATE_IDS.teachingPaused);
  assert.equal(state.teaching.paused, true);
  const texts = renderPage(page).texts;
  assert.ok(texts.includes(HOME_TEACHING_PAUSED_LABEL));
  assert.ok(texts.includes("继续教学"));
  assert.ok(texts.includes("首局教学"));
  assert.ok(texts.includes("玩家"));
  assert.ok(texts.includes("未开放"));
  assert.equal(texts.includes("选择对战模式"), false);
  const layout = computeHomeLayout(createTheme(), { teachingPaused: true });
  assert.equal(layout.modeButtons[0].id, "teaching");
  assert.equal(layout.modeButtons[0].label, "继续教学");
  assert.equal(layout.modeButtons[1].id, "player");
  assert.equal(layout.ladderVisible, false);
  // Continue teaching via main CTA.
  page.onInput?.(tapInput(...Object.values(centerOf(layout.modeButtons[0].visualRect))));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "continue");
  assert.equal(page.getState().stateId, HOME_STATE_IDS.teachingPaused);
  // Player remains disabled and logs silently; no notice layer consumes the rail tap.
  page.onInput?.(tapInput(...Object.values(centerOf(layout.modeButtons[1].visualRect))));
  assert.equal(page.getState().stateId, HOME_STATE_IDS.playerDisabled);
  assert.equal(
    computeHomeLayout(createTheme(), {
      teachingPaused: true,
      notice: page.getState().notice,
    }).notice,
    null,
  );
  const baseLayout = computeHomeLayout(createTheme(), { teachingPaused: true });
  page.onInput?.(tapInput(...Object.values(centerOf(baseLayout.rail.handleHitRect))));
  state = page.getState();
  assert.equal(state.railExpanded, true);
  assert.equal(state.stateId, HOME_STATE_IDS.teachingPaused);
  const expanded = computeHomeLayout(createTheme(), {
    teachingPaused: true,
    railExpanded: true,
  });
  page.onInput?.(tapInput(...Object.values(centerOf(expanded.rail.items[3].visualRect))));
  assert.equal(nav[nav.length - 1], "SCR-01-ref");
  // Completing teaching unlocks the normal screen and human mode.
  const done = store.update((draft) => {
    draft.teaching.completed = true;
    draft.teaching.completed_steps = [1, 2, 3, 4, 5, 6];
  });
  assert.equal(done.ok, true);
  page.refresh();
  state = page.getState();
  assert.notEqual(state.stateId, HOME_STATE_IDS.teachingPaused);
  assert.equal(state.teaching.completed, true);
  assert.equal(state.teaching.paused, false);
  const normal = computeHomeLayout(createTheme());
  assert.equal(normal.modeButtons[0].id, "ai");
});

test("home integrates profile, settings, loadout, dex, coming-soon and reference pages", async () => {
  const { fake, store } = createStore({ teachingCompleted: true });
  const scheduler = createManualScheduler();
  const clockRef = { value: 0 };
  const app = createApp({ platform: fake, root: undefined, scheduler, now: () => clockRef.value });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const home = openHomePage(app, {
    tables,
    saveStore: store,
    now: () => clockRef.value,
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  assert.equal(app.getState().errorActive, false);

  const tap = (logicalX, logicalY) => {
    clockRef.value += 100;
    tapLogical(fake, logicalX, logicalY);
    scheduler.runOnce();
  };

  // Profile overlay (OVL-06).
  let layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  tap(centerOf(layout.accountHitRect).x, centerOf(layout.accountHitRect).y);
  assert.equal(app.getState().currentPageId, "OVL-06");
  assert.equal(home.getState().openedPages.includes("OVL-06"), true);
  // Close profile via system back (profile page is a page in stack).
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  home.refresh();

  // Settings page (SCR-10).
  layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  tap(centerOf(layout.settings.hitRect).x, centerOf(layout.settings.hitRect).y);
  assert.equal(app.getState().currentPageId, "SCR-10");
  assert.equal(home.getState().openedPages.includes("SCR-10"), true);
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  home.refresh();

  // Bottom nav -> dex (SCR-03) and back.
  layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  const dexNav = layout.navButtons.find((button) => button.id === "dex");
  tap(centerOf(dexNav.visualRect).x, centerOf(dexNav.visualRect).y);
  assert.equal(app.getState().currentPageId, "SCR-03");
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  home.refresh();

  // Bottom nav -> lineup (SCR-02) and back.
  layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  const lineupNav = layout.navButtons.find((button) => button.id === "lineup");
  tap(centerOf(lineupNav.visualRect).x, centerOf(lineupNav.visualRect).y);
  assert.equal(app.getState().currentPageId, "SCR-02");
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  home.refresh();

  // Expand rail -> coming soon pages (SCR-16/17/15) are reachable but not fake.
  layout = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  tap(centerOf(layout.rail.handleHitRect).x, centerOf(layout.rail.handleHitRect).y);
  assert.equal(home.getState().railExpanded, true);
  const expanded = computeHomeLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
    railExpanded: true,
  });
  const expectedPages = { shop: "SCR-16", monthly: "SCR-17", activity: "SCR-15" };
  for (const [index, id] of ["shop", "monthly", "activity"].entries()) {
    const item = expanded.rail.items.find((entry) => entry.id === id);
    tap(centerOf(item.visualRect).x, centerOf(item.visualRect).y);
    assert.equal(app.getState().currentPageId, expectedPages[id]);
    assert.equal(app.back(), true);
    scheduler.runOnce();
    assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
    home.refresh();
  }

  // Rail -> 资料/百科 read-only page (M08).
  const referenceItem = expanded.rail.items[3];
  tap(centerOf(referenceItem.visualRect).x, centerOf(referenceItem.visualRect).y);
  assert.equal(app.getState().currentPageId, REFERENCE_PAGE_ID);
  assert.equal(home.getState().stateId, HOME_STATE_IDS.reference);
  const reference = app.getState();
  assert.equal(reference.errorActive, false);
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);
  assert.equal(home.getState().stateId, HOME_STATE_IDS.railToggle);
  assert.equal(app.getState().errorActive, false);
  app.dispose();
});

test("M07 system back opens quit confirmation and resolves cancel/confirm once", () => {
  const { fake, store } = createStore({ teachingCompleted: true });
  const scheduler = createManualScheduler();
  const clockRef = { value: 0 };
  const exits = [];
  let app;
  app = createApp({ platform: fake, root: undefined, scheduler, now: () => clockRef.value });
  const page = openHomePage(app, {
    tables,
    saveStore: store,
    now: () => clockRef.value,
    onExitConfirmed: (event) => exits.push(event),
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, HOME_PAGE_ID);

  // Cancel through the overlay's cancel button.
  assert.equal(page.handleBack?.(), true);
  scheduler.runOnce();
  let state = app.getState();
  assert.deepEqual(state.overlays, ["confirm:quit-game"]);
  const scene = getConfirmScene("quit-game");
  assert.equal(scene.screenId, "OVL-04");
  assert.equal(scene.title, "退出游戏？");
  let confirmLayout = computeConfirmLayout(createTheme(), scene);
  tapLogical(
    fake,
    confirmLayout.cancelRect.x + confirmLayout.cancelRect.width / 2,
    confirmLayout.cancelRect.y + confirmLayout.cancelRect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  state = page.getState();
  assert.equal(state.exitConfirmOpen, false);
  assert.equal(state.exitEvents.length, 1);
  assert.equal(state.exitEvents[0].action, "cancel");
  assert.equal(state.exitEvents[0].reason, "cancel");
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);

  // Confirm through the overlay's confirm button.
  assert.equal(page.handleBack?.(), true);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:quit-game"]);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.systemBack);
  confirmLayout = computeConfirmLayout(createTheme(), scene);
  tapLogical(
    fake,
    confirmLayout.confirmRect.x + confirmLayout.confirmRect.width / 2,
    confirmLayout.confirmRect.y + confirmLayout.confirmRect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(exits.length, 1);
  assert.equal(exits[0].action, "confirm");
  assert.equal(page.getState().exitEvents.length, 2);
  assert.equal(page.getState().exitConfirmCount, 2);
  assert.equal(page.getState().stateId, HOME_STATE_IDS.default);
  app.dispose();
});

test("home opens no overlays or popups within the first 5 seconds after entering", () => {
  const { fake, store } = createStore({ teachingCompleted: true });
  const scheduler = createManualScheduler();
  let clock = 1000;
  const app = createApp({ platform: fake, root: undefined, scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const home = openHomePage(app, { tables, saveStore: store, now: () => clock });
  scheduler.runOnce();
  const enteredAt = home.getState().popupsAllowedAt - 5000;
  assert.equal(home.getState().popupsAllowedAt, enteredAt + 5000);
  assert.equal(home.getState().allowPopups, false);
  for (const offset of [0, 500, 1200, 2500, 4999]) {
    clock = enteredAt + offset;
    scheduler.runOnce();
    assert.deepEqual(app.getState().overlays, [], `overlay at ${offset}ms`);
    assert.equal(home.getState().notice, null);
    assert.equal(home.getState().allowPopups, false);
  }
  clock = enteredAt + 5000;
  scheduler.runOnce();
  assert.equal(home.getState().allowPopups, true);
  assert.deepEqual(app.getState().overlays, []);
  app.dispose();
});

test("reference page renders units, map, formations and tech tiers read-only, with empty fallback", () => {
  const model = buildReferenceModel(tables);
  assert.equal(model.hasData, true);
  assert.equal(model.units.length, 4);
  assert.ok(model.mapLines.length > 0);
  assert.equal(model.formations.length, 3);
  assert.equal(model.techFamilies.length, 11);
  for (const family of model.techFamilies) {
    assert.deepEqual(family.tiers.map((tier) => tier.tierText), ["T1", "T2", "T3"]);
  }
  const theme = createTheme();
  const layout = computeReferenceLayout(theme, model, { safeTop: 44, safeBottom: 34 });
  assert.equal(layout.empty, false);
  assert.equal(layout.returnButton, null);
  assert.ok(layout.maxScroll > 0);
  const page = createReferencePage({ tables, theme });
  page.onEnter?.();
  const { texts } = renderPage(page, theme);
  for (const expected of [
    REFERENCE_TITLE,
    "兵种",
    "地图",
    REFERENCE_NO_TERRAIN_TAG,
    "刀盾兵",
    "青龙偃月阵",
    "刀盾",
  ]) {
    assert.ok(texts.some((text) => text.includes(expected)), `missing reference text: ${expected}`);
  }
  const formationRow = layout.rows.find(
    (row) => row.kind === "section" && row.title === "三阵法",
  );
  assert.ok(formationRow);
  page.setScrollOffset(Math.max(0, formationRow.y - 40));
  const formationTexts = renderPage(page, theme).texts;
  for (const expected of ["三阵法", "青龙偃月阵", "八卦阵"]) {
    assert.ok(
      formationTexts.some((text) => text.includes(expected)),
      `missing formation reference text: ${expected}`,
    );
  }
  page.setScrollOffset(0);
  const joined = texts.join("\n");
  assert.equal(joined.includes("价格"), false);
  assert.equal(joined.includes("购买"), false);
  // Scrolling is bounded and reaches the lower tech section.
  assert.equal(page.setScrollOffset(-100), 0);
  const max = page.scrollBy(99999);
  assert.equal(max, page.getState().maxScroll);
  assert.ok(max > 0);
  const scrolledTexts = renderPage(page, theme).texts;
  for (const expected of [
    "T1",
    "T2",
    "T3",
    model.techFamilies[model.techFamilies.length - 1].name,
  ]) {
    assert.ok(
      scrolledTexts.some((text) => text.includes(expected)),
      `missing bottom reference text: ${expected}`,
    );
  }
  const techHeaderRow = layout.rows.find(
    (row) => row.kind === "section" && row.title === "科技族三阶",
  );
  assert.ok(techHeaderRow);
  page.setScrollOffset(Math.max(0, techHeaderRow.y - 40));
  const techTexts = renderPage(page, theme).texts;
  for (const expected of ["科技族三阶", "T1", "T2", "T3"]) {
    assert.ok(
      techTexts.some((text) => text.includes(expected)),
      `missing scrolled reference text: ${expected}`,
    );
  }
  assert.equal(page.setScrollOffset(10), 10);
  const scrolled = renderPage(page, theme).texts;
  assert.ok(scrolled.includes(REFERENCE_TITLE));
  // Title back and system back work.
  const backs = [];
  const paged = createReferencePage({
    model,
    theme,
    onBack: (source) => backs.push(source),
  });
  paged.onEnter?.();
  const refLayout = computeReferenceLayout(theme, model, {
    safeTop: 88,
    safeBottom: 32,
  });
  const backHit = hitTestReference(refLayout, 52, 44);
  if (backHit !== null) {
    paged.onInput?.(tapInput(52, 44));
    assert.equal(backs[backs.length - 1], "title");
  }
  paged.handleBack?.();
  assert.equal(backs[backs.length - 1], "system");

  // Empty data fallback shows empty state and return, never fabricated values.
  const emptyModel = buildReferenceModel({});
  assert.equal(emptyModel.hasData, false);
  const emptyPage = createReferencePage({ tables: {}, theme });
  emptyPage.onEnter?.();
  const emptyState = emptyPage.getState();
  assert.equal(emptyState.empty, true);
  assert.equal(emptyState.hasData, false);
  assert.equal(emptyState.maxScroll, 0);
  const emptyTexts = renderPage(emptyPage, theme).texts;
  assert.ok(emptyTexts.includes(REFERENCE_EMPTY_HEADING));
  assert.ok(emptyTexts.includes("返回"));
  for (const line of REFERENCE_EMPTY_DESCRIPTION.split(" / ")) {
    assert.ok(emptyTexts.some((text) => text.includes(line)), line);
  }
  const emptyLayout = computeReferenceLayout(theme, emptyModel);
  assert.ok(emptyLayout.returnButton);
  assert.equal(hitTestReference(emptyLayout, 375, 44), null);
  const returnCenter = centerOf(emptyLayout.returnButton);
  assert.equal(hitTestReference(emptyLayout, returnCenter.x, returnCenter.y), "return");
  const emptyBacks = [];
  const emptyWithBack = createReferencePage({
    model: emptyModel,
    theme,
    onBack: (source) => emptyBacks.push(source),
  });
  emptyWithBack.onInput?.(tapInput(returnCenter.x, returnCenter.y));
  assert.deepEqual(emptyBacks, ["button"]);

  // openReferencePage pushes and pops cleanly.
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const rootPage = { id: "test-root", render() {} };
  const app = createApp({ platform: fake, root: rootPage, scheduler });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const opened = openReferencePage(app, { tables, theme });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, REFERENCE_PAGE_ID);
  assert.equal(opened.getState().entered, true);
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "test-root");
  app.dispose();
});

test("home/reference stay within platform and module boundaries; production entry routes SCR-01", async () => {
  for (const relativePath of ["src/view/pages/home.ts", "src/view/pages/reference.ts"]) {
    const source = await readFile(path.join(ROOT, relativePath), "utf8");
    assert.equal(/\btt\.|\bwx\./.test(source), false, relativePath);
    assert.equal(/requestPayment|createReward|grantDrop|getGameRecorderManager|createInnerAudioContext/.test(source), false, relativePath);
    assert.equal(source.includes("platform/douyin"), false, relativePath);
    assert.equal(source.includes("https://") || source.includes("http://"), false, relativePath);
  }
  const homeSource = await readFile(path.join(ROOT, "src/view/pages/home.ts"), "utf8");
  assert.ok(homeSource.includes("token(theme"));
  const referenceCore = await readFile(path.join(ROOT, "src/core/home/reference.ts"), "utf8");
  assert.equal(/\btt\.|\bwx\./.test(referenceCore), false);
  const main = await readFile(path.join(ROOT, "src/main.ts"), "utf8");
  const runtime = await readFile(path.join(ROOT, "src", "game", "runtime.ts"), "utf8");
  assert.ok(runtime.includes("createHomePage"));
  assert.ok(runtime.includes('event.route === "SCR-01"'));
  assert.ok(runtime.includes("app.replacePage(home)"));
  assert.ok(main.includes("loadValidatedTables"));
  assert.ok(main.includes("createGameRuntime"));
});

test("base state resolution follows teaching/loadout/history priority", () => {
  assert.equal(
    resolveHomeBaseStateId({ teachingCompleted: false, teachingPaused: false, loadoutValid: true, hasHistory: true }),
    HOME_STATE_IDS.teachingRequired,
  );
  assert.equal(
    resolveHomeBaseStateId({ teachingCompleted: false, teachingPaused: true, loadoutValid: false, hasHistory: true }),
    HOME_STATE_IDS.teachingPaused,
  );
  assert.equal(
    resolveHomeBaseStateId({ teachingCompleted: true, teachingPaused: false, loadoutValid: false, hasHistory: true }),
    HOME_STATE_IDS.invalidLoadout,
  );
  assert.equal(
    resolveHomeBaseStateId({ teachingCompleted: true, teachingPaused: false, loadoutValid: true, hasHistory: true }),
    HOME_STATE_IDS.returning,
  );
  assert.equal(
    resolveHomeBaseStateId({ teachingCompleted: true, teachingPaused: false, loadoutValid: true, hasHistory: false }),
    HOME_STATE_IDS.default,
  );
  // Default save teaching/loadout shape sanity.
  const save = createDefaultSave({ nickname: "主公1234", playerId: "local_test" });
  assert.equal(save.teaching.completed, false);
  assert.equal(save.player_profile.nickname, "主公1234");
  assert.ok(SAVE_SLOT_KEYS.a.length > 0);
});
