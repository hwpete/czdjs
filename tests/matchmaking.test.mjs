import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MATCH_AI_CONFIG_FAILURE_REASON,
  MATCH_AI_MATCH_DELAY_MAX_MS,
  MATCH_AI_MATCH_DELAY_MIN_MS,
  MATCH_AI_MATCH_DELAY_MS,
  MATCH_AUTO_ENTER_MS,
  MATCH_CANCEL_LABEL,
  MATCH_ENTER_BATTLE_LABEL,
  MATCH_FAILED_REASON,
  MATCH_FRAME_IDS,
  MATCH_MATCHING_HINT,
  MATCH_MATCHING_TEXT,
  MATCH_OPPONENT_HEADING,
  MATCH_OPPONENT_PENDING_AVATAR,
  MATCH_OPPONENT_PENDING_NAME,
  MATCH_PAGE_ID,
  MATCH_PLAYER_HEADING,
  MATCH_READY_TEXT,
  MATCH_RETRY_LABEL,
  MATCH_RETURN_LABEL,
  MATCH_SCREEN_ID,
  MATCH_STATE_IDS,
  MATCH_SUCCESS_AUTO_ENTER_MS,
  MATCH_SUCCESS_HINT,
  MATCH_SUCCESS_REDUCED_AUTO_ENTER_MS,
  MATCH_SUCCESS_SUBTITLE,
  MATCH_SUCCESS_TITLE,
  MATCH_SUCCESS_SCREEN_MS,
  MATCH_SUCCESS_SCREEN_REDUCED_MS,
  MATCH_TITLE,
  MATCH_TOPBAR_HEIGHT,
  MATCH_UNIT_POOL_LABEL,
  MATCH_UNIT_POOL_PENDING,
  MATCH_SLOT_COUNT,
  computeMatchLayout,
  createMatchPage,
  drawMatch,
  generateDefaultAiLineup,
  hitTestMatch,
  openMatchPage,
  resolveLineupMembers,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  MATCH_INTRO_REDUCED_SEAL_SFX_MS,
  MATCH_INTRO_RESUME_FAST_FORWARD_MS,
  MATCH_INTRO_RESUME_FAST_FORWARD_REDUCED_MS,
  MATCH_INTRO_SEAL_SFX_MS,
  MATCH_INTRO_SKIP_OUT_MS,
  MATCH_INTRO_TITLE,
} from "../src/view/pages/match-intro.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { computeConfirmLayout, getConfirmScene } from "../src/view/pages/confirm.ts";
import {
  MATCH_ALLY_FACE,
  MATCH_ALLY_LABEL,
  MATCH_OPPONENT_FACE,
  MATCH_OPPONENT_LABEL,
  MATCH_OPPONENT_READY_STAT,
  MATCH_PLAYER_READY_STAT,
  MATCH_VS_LABEL,
} from "../src/core/matchmaking/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.2";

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
    "generals",
    "units",
    "characters",
    "formations",
    "formation_slots",
  ];
  const entries = await Promise.all(
    names.map(async (name) => [name, await readTable(name)]),
  );
  return Object.fromEntries(entries);
}

const tables = await loadTables();
const PLAYER_IDS = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"];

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

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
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

function renderMatch(theme, layout, model) {
  const { context, ops } = createRecordingContext();
  drawMatch(context, theme, layout, model);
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

function createMatchRootPage() {
  return {
    id: "SCR-01",
    render() {},
  };
}

test("match layout follows SCR-04a/04b mirror structure, safe areas and touch targets", () => {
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
      const layout = computeMatchLayout(theme, insets);
      assert.equal(layout.screenId, MATCH_SCREEN_ID);
      assert.equal(layout.topbarRect.height, MATCH_TOPBAR_HEIGHT);
      assert.equal(layout.topbarRect.y, insets.safeTop);
      assert.equal(layout.titleText, MATCH_TITLE);
      assert.equal(layout.titleX, 375);
      assert.equal(layout.backHitRect.width, 88);
      assert.equal(layout.backHitRect.height, 88);
      assert.ok(layout.backHitRect.y >= insets.safeTop);
      assert.ok(layout.backHitRect.y + layout.backHitRect.height <= insets.safeTop + MATCH_TOPBAR_HEIGHT + 1);
      assert.equal(layout.capsuleRect.x + layout.capsuleRect.width, 750 - 8);
      assert.ok(layout.backHitRect.x + layout.backHitRect.width < layout.capsuleRect.x);
      assert.equal(layout.opponent.slots.length, MATCH_SLOT_COUNT);
      assert.equal(layout.player.slots.length, MATCH_SLOT_COUNT);
      assert.equal(layout.opponent.rect.width, layout.player.rect.width);
      assert.equal(layout.opponent.rect.height, layout.player.rect.height);
      assert.equal(layout.opponent.rect.x, layout.player.rect.x);
      assert.ok(layout.opponent.rect.y + layout.opponent.rect.height <= layout.middleRect.y);
      assert.ok(layout.middleRect.y + layout.middleRect.height <= layout.player.rect.y);
      assert.ok(layout.middleRect.height > 300);
      assert.equal(layout.actionRect.height, 88);
      assert.equal(layout.actionRect.width, layout.player.rect.width);
      assert.equal(
        layout.actionRect.y + layout.actionRect.height,
        1334 - insets.safeBottom - 16,
      );
      assert.ok(layout.player.rect.y + layout.player.rect.height <= layout.actionRect.y - 10);
      for (const squad of [layout.opponent, layout.player]) {
        assert.ok(squad.unitRowRect.height >= 40);
        assert.ok(squad.unitRowRect.y >= squad.rect.y);
        assert.ok(squad.unitRowRect.y + squad.unitRowRect.height <= squad.rowY);
        assert.ok(squad.unitTileSize >= 34);
        assert.ok(squad.unitTilesWidth >= squad.unitTileSize * 6);
        for (const slot of squad.slots) {
          assert.ok(slot.rect.width >= 180);
          assert.equal(slot.avatarRect.width, 56);
          assert.equal(slot.avatarRect.height, 56);
          assert.ok(slot.avatarRect.x >= slot.rect.x);
          assert.ok(slot.avatarRect.x + slot.avatarRect.width <= slot.rect.x + slot.rect.width);
        }
      }
      assert.equal(layout.failRetryRect.height, 88);
      assert.equal(layout.failReturnRect.height, 88);
      assert.ok(layout.failRetryRect.width >= 88);
      assert.ok(layout.failReturnRect.width >= 88);
      assert.ok(layout.failRetryRect.x + layout.failRetryRect.width <= layout.failReturnRect.x);
      assert.ok(layout.failReturnRect.x + layout.failReturnRect.width <= layout.middleRect.x + layout.middleRect.width);
      assert.ok(layout.failRetryRect.y + layout.failRetryRect.height <= layout.middleRect.y + layout.middleRect.height);
      assert.ok(layout.failReasonRect.y + layout.failReasonRect.height <= layout.failRetryRect.y);
    }
  }
});

test("match page renders matching and success frames with mirror squads and no extra navigation", () => {
  const theme = createTheme();
  const layout = computeMatchLayout(theme, { safeTop: 44, safeBottom: 34 });
  const player = resolveLineupMembers(tables, PLAYER_IDS);
  const ai = generateDefaultAiLineup({
    attempt: 1,
    seed: 20261219,
    tables,
    maxSelected: 3,
    playerGeneralIds: PLAYER_IDS,
  });
  assert.equal(ai.ok, true);
  assert.equal(ai.members.length, 3);

  const matching = renderMatch(theme, layout, {
    phase: "matching",
    opponentReady: false,
    playerGenerals: player,
    aiGenerals: null,
    failureReason: null,
    autoEnterLabel: "2s",
    autoEnterSeconds: 2,
    now: 500,
  });
  for (const expected of [
    MATCH_TITLE,
    MATCH_OPPONENT_HEADING,
    MATCH_PLAYER_HEADING,
    MATCH_OPPONENT_PENDING_NAME,
    MATCH_OPPONENT_PENDING_AVATAR,
    MATCH_MATCHING_TEXT,
    MATCH_MATCHING_HINT,
    MATCH_CANCEL_LABEL,
    "关羽",
    "张飞",
    "诸葛亮",
  ]) {
    assert.ok(matching.texts.some((text) => text.includes(expected)), `missing matching text: ${expected}`);
  }
  const matchingJoined = matching.texts.join("\n");
  assert.equal(matchingJoined.includes(MATCH_ENTER_BATTLE_LABEL), false);
  assert.equal(matchingJoined.includes("去调整"), false);
  assert.equal(matchingJoined.includes("设置"), false);
  assert.equal(matchingJoined.includes("图鉴"), false);
  assert.equal(matchingJoined.includes("人机"), false);
  assert.equal(matchingJoined.includes("玩家"), false);
  assert.equal(matchingJoined.includes("进入战斗"), false);
  assert.equal(matchingJoined.includes("✓ 已就绪"), false);
  // Pending state shows three "?" placeholders for the opponent.
  assert.equal(matching.texts.filter((text) => text === "?").length, 3);
  // No settings icon or bottom nav: top-right and bottom corners are not interactive.
  assert.equal(hitTestMatch(layout, "matching", 650, 66), null);
  assert.equal(hitTestMatch(layout, "matching", 700, 66), null);
  assert.equal(hitTestMatch(layout, "matching", 375, 66), null);
  const cancelHit = hitTestMatch(
    layout,
    "matching",
    layout.actionRect.x + 20,
    layout.actionRect.y + 20,
  );
  assert.deepEqual(cancelHit, { kind: "cancel" });
  const backHit = hitTestMatch(layout, "matching", 46, 44);
  assert.deepEqual(backHit, { kind: "back" });

  // t=0 of success: the match-success screen is retained before the paper intro.
  const successStart = renderMatch(theme, layout, {
    phase: "success",
    opponentReady: true,
    playerGenerals: player,
    aiGenerals: ai.members,
    failureReason: null,
    autoEnterLabel: "3s",
    autoEnterSeconds: 3,
    autoEnterProgress: 1,
    introElapsedMs: 0,
  });
  const successJoined = successStart.texts.join("\n");
  assert.ok(successJoined.includes(MATCH_TITLE));
  assert.ok(successJoined.includes(MATCH_SUCCESS_TITLE));
  assert.equal(successJoined.includes(MATCH_SUCCESS_SUBTITLE), false);
  assert.ok(successJoined.includes(MATCH_ENTER_BATTLE_LABEL));
  assert.ok(successJoined.includes(MATCH_VS_LABEL));
  assert.ok(successJoined.includes(MATCH_ALLY_FACE));
  assert.ok(successJoined.includes(MATCH_OPPONENT_FACE));
  assert.ok(successJoined.includes(MATCH_ALLY_LABEL));
  assert.ok(successJoined.includes(MATCH_OPPONENT_LABEL));
  assert.ok(successJoined.includes(MATCH_OPPONENT_HEADING));
  assert.ok(successJoined.includes(MATCH_PLAYER_HEADING));
  assert.equal(successJoined.includes(MATCH_SUCCESS_HINT), false, "success screen leaves skip hint to the intro");
  assert.equal(successJoined.includes(MATCH_READY_TEXT), false);
  assert.equal(successJoined.includes(MATCH_OPPONENT_READY_STAT), false);
  assert.equal(successJoined.includes(MATCH_PLAYER_READY_STAT), false);
  assert.equal(successJoined.includes("AI"), false);
  for (const member of [...player, ...ai.members]) {
    assert.ok(
      successJoined.includes(member.name),
      `success screen keeps the matching squads: ${member.name}`,
    );
  }
  assert.equal(successJoined.includes(MATCH_INTRO_TITLE), false);

  // Mid reveal (100ms): match-success screen underneath + paper intro fading in.
  const revealed = renderMatch(theme, layout, {
    phase: "success",
    opponentReady: true,
    playerGenerals: player,
    aiGenerals: ai.members,
    failureReason: null,
    autoEnterLabel: "2s",
    autoEnterSeconds: 2,
    autoEnterProgress: 0.6,
    introElapsedMs: 100,
  });
  assert.ok(revealed.texts.includes(MATCH_TITLE));
  assert.ok(revealed.texts.includes(MATCH_SUCCESS_TITLE));
  assert.equal(revealed.texts.includes(MATCH_INTRO_TITLE), false);
  const revealedPaper = revealed.ops.find(
    (entry) =>
      entry.op === "fillRect" &&
      entry.fillStyle === "#F3E4BD" &&
      entry.globalAlpha > 0 &&
      entry.globalAlpha < 1,
  );
  assert.ok(revealedPaper, "paper intro layer fades in over match-success screen");

  // Paper-ink intro at 640ms: seal landed, both lineups, skip hint; no legacy success copy.
  const intro = renderMatch(theme, layout, {
    phase: "success",
    opponentReady: true,
    playerGenerals: player,
    aiGenerals: ai.members,
    failureReason: null,
    autoEnterLabel: "2s",
    autoEnterSeconds: 2,
    autoEnterProgress: 0.6,
    introElapsedMs: 640,
  });
  const introJoined = intro.texts.join("\n");
  assert.ok(introJoined.includes(MATCH_INTRO_TITLE));
  assert.ok(introJoined.includes("点击跳过"));
  assert.equal(introJoined.includes(MATCH_SUCCESS_TITLE), false);
  assert.equal(introJoined.includes(MATCH_READY_TEXT), false);
  assert.equal(introJoined.includes(MATCH_SUCCESS_HINT), false);
  assert.equal(introJoined.includes(MATCH_ENTER_BATTLE_LABEL), false);
  assert.equal(introJoined.includes(MATCH_VS_LABEL), false);
  assert.equal(introJoined.includes(MATCH_CANCEL_LABEL), false);
  for (const member of [...player, ...ai.members]) {
    assert.equal(
      introJoined.includes(member.name),
      false,
      `intro no longer shows lineups: ${member.name}`,
    );
  }
  assert.equal(introJoined.includes(MATCH_TITLE), false);
  assert.ok(intro.ops.some((entry) => entry.op === "arc"));
  const enterHit = hitTestMatch(layout, "success", 375, layout.actionRect.y + 44);
  assert.deepEqual(enterHit, { kind: "enter-battle" });
  assert.equal(hitTestMatch(layout, "success", 375, layout.middleRect.y + 20), null);
});

test("match page displays the player's fixed six unit glyphs and the AI derived pool", () => {
  const playerUnitPoolIds = [
    "unit_daodun",
    "unit_changqiang",
    "unit_gongbing",
    "unit_qibing",
    "unit_zhongdun",
    "unit_jibing",
  ];
  let clock = 1000;
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    playerUnitPoolIds,
    aiSeed: 20261219,
    now: () => clock,
    matchDelayMs: 800,
  });
  page.onEnter?.();
  let state = page.getState();
  assert.deepEqual(
    state.playerUnitPool.map((member) => member.id),
    playerUnitPoolIds,
  );
  assert.equal(state.aiUnitPool, null);

  const theme = createTheme();
  const layout = computeMatchLayout(theme, { safeTop: 0, safeBottom: 0 });
  const matching = renderMatch(theme, layout, {
    phase: "matching",
    opponentReady: false,
    playerGenerals: state.playerGenerals,
    playerUnitPool: state.playerUnitPool,
    aiGenerals: null,
    aiUnitPool: null,
    failureReason: null,
    autoEnterLabel: "2s",
    autoEnterSeconds: 2,
  });
  assert.equal(
    matching.texts.filter((text) => text === MATCH_UNIT_POOL_LABEL).length,
    2,
    "both squads include a unit-pool row",
  );
  const pendingUnitTexts = matching.ops.filter(
    (entry) =>
      entry.op === "fillText" &&
      entry.text === MATCH_UNIT_POOL_PENDING &&
      Math.abs(entry.args[1] - layout.opponent.unitTilesX) < 0.01 &&
      Math.abs(entry.args[2] - layout.opponent.unitLabelCenterY) < 0.01,
  );
  assert.equal(
    pendingUnitTexts.length,
    1,
    "the unresolved opponent unit row is pending",
  );
  assert.equal(
    matching.ops.some(
      (entry) =>
        entry.op === "fillText" &&
        entry.text === MATCH_UNIT_POOL_PENDING &&
        Math.abs(entry.args[1] - layout.player.unitTilesX) < 0.01 &&
        Math.abs(entry.args[2] - layout.player.unitLabelCenterY) < 0.01,
    ),
    false,
    "the player unit row is never pending",
  );
  for (const member of state.playerUnitPool) {
    assert.ok(
      matching.texts.includes(member.glyph),
      `player unit glyph must render: ${member.id} ${member.glyph}`,
    );
  }

  clock += 800;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.phase, "success");
  assert.ok(state.aiUnitPool && state.aiUnitPool.length > 0);
  const success = renderMatch(theme, layout, {
    phase: "success",
    opponentReady: true,
    playerGenerals: state.playerGenerals,
    playerUnitPool: state.playerUnitPool,
    aiGenerals: state.aiGenerals,
    aiUnitPool: state.aiUnitPool,
    failureReason: null,
    autoEnterLabel: "3s",
    autoEnterSeconds: 3,
    autoEnterProgress: 1,
    introElapsedMs: 0,
  });
  assert.equal(success.texts.includes(MATCH_UNIT_POOL_PENDING), false);
  for (const member of [...state.playerUnitPool, ...state.aiUnitPool]) {
    assert.ok(
      success.texts.includes(member.glyph),
      `ready match glyph must render: ${member.id} ${member.glyph}`,
    );
  }
});

test("matching uses AI instant timing and auto-enters battle after the success camera intro", () => {
  let clock = 1000;
  const phaseEvents = [];
  const enterEvents = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    aiSeed: 20261219,
    now: () => clock,
    onPhaseChange: (event) => phaseEvents.push(event),
    onEnterBattle: (event) => enterEvents.push(event),
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.stateId, MATCH_STATE_IDS.matching);
  assert.equal(state.frameId, MATCH_FRAME_IDS.matching);
  assert.equal(state.phase, "matching");
  assert.equal(state.opponentReady, false);
  assert.equal(state.aiGenerals, null);
  assert.deepEqual(state.playerGeneralIds, PLAYER_IDS);
  assert.deepEqual(state.playerGenerals.map((member) => member.name), ["关羽", "张飞", "诸葛亮"]);
  assert.equal(state.matchDelayMs, MATCH_AI_MATCH_DELAY_MS);
  assert.equal(state.matchRemainingMs, MATCH_AI_MATCH_DELAY_MS);
  assert.equal(state.autoEnterMs, MATCH_SUCCESS_AUTO_ENTER_MS);

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS - 1;
  page.update?.(0, clock);
  assert.equal(page.getState().phase, "matching");
  assert.equal(page.getState().opponentReady, false);

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.stateId, MATCH_STATE_IDS.success);
  assert.equal(state.frameId, MATCH_FRAME_IDS.success);
  assert.equal(state.phase, "success");
  assert.equal(state.opponentReady, true);
  assert.equal(state.aiGenerals.length, 3);
  assert.deepEqual(state.aiGeneralIds, state.aiGenerals.map((member) => member.id));
  assert.equal(state.autoEnterRemainingMs, MATCH_SUCCESS_AUTO_ENTER_MS);
  assert.equal(state.autoEnterSeconds, 4);
  assert.equal(state.autoEnterLabel, "4s");
  assert.equal(state.introElapsedMs, 0);
  assert.equal(state.autoEnterRemainingMs, MATCH_SUCCESS_SCREEN_MS + MATCH_AUTO_ENTER_MS);
  assert.equal(state.enterEmitted, false);
  assert.equal(enterEvents.length, 0);
  assert.equal(phaseEvents.filter((event) => event.phase === "success").length, 1);

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_SCREEN_MS - 1;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.introElapsedMs, 0, "success screen holds before the paper intro starts");
  assert.equal(state.autoEnterLabel, "3s");

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS + 1000;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.introElapsedMs, 0);
  assert.equal(state.autoEnterSeconds, 3);
  assert.equal(state.autoEnterLabel, "3s");
  assert.equal(enterEvents.length, 0);

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_AUTO_ENTER_MS - 1;
  page.update?.(0, clock);
  assert.equal(enterEvents.length, 0);

  clock = 1000 + MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_AUTO_ENTER_MS;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].auto, true);
  assert.equal(enterEvents[0].source, "auto");
  assert.equal(enterEvents[0].mode, "ai");
  assert.equal(enterEvents[0].stateId, MATCH_STATE_IDS.success);
  assert.equal(enterEvents[0].frameId, MATCH_FRAME_IDS.success);
  assert.deepEqual(enterEvents[0].playerGeneralIds, PLAYER_IDS);
  assert.deepEqual(enterEvents[0].aiGeneralIds, state.aiGeneralIds);
  assert.equal(state.enterEmitted, true);
  assert.equal(state.lastEnterSource, "auto");
  assert.equal(state.autoEnterSeconds, 0);
  assert.equal(state.autoEnterLabel, "0s");

  // Auto entry is emitted only once.
  clock += 5000;
  page.update?.(0, clock);
  assert.equal(enterEvents.length, 1);
  assert.equal(page.getState().lastEnterSource, "auto");
});

test("merged A intro: success tap skips, back is swallowed, auto-enter fires once", () => {
  let clock = 0;
  const enterEvents = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    onEnterBattle: (event) => enterEvents.push(event),
  });
  page.onEnter?.();
  clock = MATCH_AI_MATCH_DELAY_MS;
  page.update?.(0, clock);
  const layout = page.getState().layout;
  assert.equal(page.getState().phase, "success");
  // Back key during the intro is swallowed and does not exit/cancel.
  assert.equal(page.handleBack?.(), true);
  assert.equal(page.getState().cancelConfirmOpen, false);
  assert.equal(enterEvents.length, 0);
  const point = centerOf(layout.actionRect);
  assert.equal(page.onInput?.(tapInput(point.x, point.y, clock)), true);
  assert.equal(enterEvents.length, 1);
  assert.equal(enterEvents[0].source, "tap");
  assert.equal(enterEvents[0].auto, false);
  // Further taps after entry do not emit again.
  page.onInput?.(tapInput(point.x, point.y, clock));
  assert.equal(enterEvents.length, 1);

  // Without a tap, auto-enter fires once after the 1500ms intro.
  let autoClock = 0;
  const autoEvents = [];
  const autoPage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => autoClock,
    onEnterBattle: (event) => autoEvents.push(event),
  });
  autoPage.onEnter?.();
  autoClock = MATCH_AI_MATCH_DELAY_MS;
  autoPage.update?.(0, autoClock);
  assert.equal(autoPage.getState().phase, "success");
  autoClock = MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_AUTO_ENTER_MS - 1;
  autoPage.update?.(0, autoClock);
  assert.equal(autoEvents.length, 0);
  autoClock = MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_AUTO_ENTER_MS;
  autoPage.update?.(0, autoClock);
  assert.equal(autoEvents.length, 1);
  assert.equal(autoEvents[0].source, "auto");
  assert.equal(autoEvents[0].auto, true);
  autoClock += 5000;
  autoPage.update?.(0, autoClock);
  assert.equal(autoEvents.length, 1);
});

test("success screen only enters from its button; intro tap plays a short exit before entering", () => {
  let clock = 0;
  const enters = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    onEnterBattle: (event) => enters.push(event),
  });
  page.onEnter?.();
  clock = MATCH_AI_MATCH_DELAY_MS;
  page.update?.(0, clock);
  const layout = page.getState().layout;
  assert.equal(page.getState().phase, "success");
  // Tapping the lineup/middle area on the success screen does not skip it.
  assert.equal(page.onInput?.(tapInput(375, layout.middleRect.y + 20, clock)), true);
  assert.equal(enters.length, 0);
  // Advancing into the paper intro, any tap plays the short exit first.
  clock = MATCH_AI_MATCH_DELAY_MS + MATCH_SUCCESS_SCREEN_MS + 300;
  page.update?.(0, clock);
  const skipAt = clock;
  assert.equal(page.onInput?.(tapInput(120, 420, clock)), true);
  assert.equal(enters.length, 0, "tap asks for skip exit instead of cutting instantly");
  clock = skipAt + MATCH_INTRO_SKIP_OUT_MS - 1;
  page.update?.(0, clock);
  assert.equal(enters.length, 0);
  clock = skipAt + MATCH_INTRO_SKIP_OUT_MS;
  page.update?.(0, clock);
  assert.equal(enters.length, 1);
  assert.equal(enters[0].source, "tap");
  assert.equal(enters[0].auto, false);
  const silentClock = { value: 0 };
  const seals = [];
  const silentPage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => silentClock.value,
    onIntroSeal: () => seals.push(silentClock.value),
  });
  silentPage.onEnter?.();
  silentClock.value = MATCH_AI_MATCH_DELAY_MS;
  silentPage.update?.(0, silentClock.value);
  silentClock.value += MATCH_SUCCESS_SCREEN_MS + 100;
  silentPage.update?.(0, silentClock.value);
  silentPage.onInput?.(tapInput(120, 420, silentClock.value));
  silentClock.value += MATCH_INTRO_SKIP_OUT_MS + 500;
  silentPage.update?.(0, silentClock.value);
  assert.equal(seals.length, 0, "skip before the seal point suppresses battle_start");
});

test("cancel confirm cancels back to home without consuming resources or recording a loss", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 1000;
  const app = createApp({
    platform: fake,
    root: createMatchRootPage(),
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const cancelEvents = [];
  const page = openMatchPage(app, {
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    onCancelMatch: (event) => cancelEvents.push(event),
  });
  scheduler.runOnce();
  let state = page.getState();
  assert.equal(state.stateId, MATCH_STATE_IDS.matching);
  assert.equal(app.getState().currentPageId, MATCH_PAGE_ID);
  assert.deepEqual(app.getState().pageStack, ["SCR-01", "SCR-04"]);

  // Tap 取消匹配 -> SCR-04c confirm overlay, default focus 继续匹配.
  const cancelPoint = centerOf(state.layout.actionRect);
  tapLogical(fake, cancelPoint.x, cancelPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:cancel-match"]);
  state = page.getState();
  assert.equal(state.stateId, MATCH_STATE_IDS.cancelConfirm);
  assert.equal(state.cancelConfirmOpen, true);
  assert.equal(state.canceled, false);
  assert.equal(cancelEvents.length, 0);

  // While the confirm is open the AI matching timer is paused.
  clock = 20000;
  scheduler.runOnce();
  state = page.getState();
  assert.equal(state.phase, "matching");
  assert.equal(state.cancelConfirmOpen, true);
  assert.equal(state.stateId, MATCH_STATE_IDS.cancelConfirm);

  const theme = createTheme();
  const confirmLayout = computeConfirmLayout(theme, getConfirmScene("cancel-match"));
  assert.equal(confirmLayout.confirmLabel, "取消并返回主界面");
  assert.equal(confirmLayout.cancelLabel, "继续匹配");
  // Continue matching: overlay closes, timer resumes with remaining time preserved.
  const continuePoint = centerOf(confirmLayout.cancelRect);
  tapLogical(fake, continuePoint.x, continuePoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  state = page.getState();
  assert.equal(state.cancelConfirmOpen, false);
  assert.equal(state.phase, "matching");
  assert.equal(state.canceled, false);
  assert.equal(cancelEvents.length, 0);
  assert.equal(state.matchRemainingMs, MATCH_AI_MATCH_DELAY_MS);

  clock = 20000 + MATCH_AI_MATCH_DELAY_MS;
  scheduler.runOnce();
  state = page.getState();
  assert.equal(state.phase, "success");
  assert.equal(state.stateId, MATCH_STATE_IDS.success);

  // During the merged A intro (success) the back key is swallowed:
  // no cancel confirm opens and the match page stays active.
  assert.equal(page.handleBack?.(), true);
  assert.equal(page.getState().cancelConfirmOpen, false);
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(page.getState().phase, "success");
  assert.equal(cancelEvents.length, 0);
  app.dispose();
});

test("system back opens the cancel confirm and cancel confirm can be dismissed", () => {
  let clock = 0;
  const cancelEvents = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    onCancelMatch: (event) => cancelEvents.push(event),
  });
  page.onEnter?.();
  assert.equal(page.handleBack?.(), true);
  assert.equal(page.getState().cancelConfirmOpen, true);
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.cancelConfirm);
  page.resolveCancelConfirm(false, "back");
  assert.equal(page.getState().cancelConfirmOpen, false);
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.matching);
  assert.equal(cancelEvents.length, 0);
  assert.equal(page.handleBack?.(), true);
  page.resolveCancelConfirm(true, "confirm");
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.canceled);
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.canceled);
  assert.equal(page.getState().phase, "matching");
  assert.equal(cancelEvents.length, 1);
  assert.equal(cancelEvents[0].reason, "confirmed");
  assert.equal(cancelEvents[0].resourcesConsumed, false);
  assert.equal(cancelEvents[0].lossRecorded, false);
});

test("AI lineup failure shows reason with retry/return and retry can recover", () => {
  let clock = 0;
  let calls = 0;
  const cancelEvents = [];
  const retryEvents = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    matchDelayMs: MATCH_AI_MATCH_DELAY_MIN_MS,
    onCancelMatch: (event) => cancelEvents.push(event),
    onRetry: (event) => retryEvents.push(event),
    aiLineupGenerator(context) {
      calls += 1;
      if (calls === 1) {
        return { ok: false, reason: "AI 阵容生成异常：模拟失败" };
      }
      assert.equal(context.attempt, 2);
      return [
        { id: "gen_zhugeliang", name: "诸葛亮" },
        { id: "gen_guanyu", name: "关羽" },
        { id: "gen_zhangfei", name: "张飞" },
      ];
    },
  });
  page.onEnter?.();
  clock = MATCH_AI_MATCH_DELAY_MIN_MS;
  page.update?.(0, clock);
  let state = page.getState();
  assert.equal(state.phase, "failed");
  assert.equal(state.stateId, MATCH_STATE_IDS.failed);
  assert.equal(state.frameId, MATCH_FRAME_IDS.failed);
  assert.equal(state.failureReason, "AI 阵容生成异常：模拟失败");
  assert.equal(state.aiGenerals, null);
  assert.equal(state.opponentReady, false);
  assert.ok(state.seenStateIds.includes(MATCH_STATE_IDS.matching));
  assert.ok(state.seenStateIds.includes(MATCH_STATE_IDS.failed));

  const theme = createTheme();
  const layout = computeMatchLayout(theme, { safeTop: 44, safeBottom: 34 });
  const failed = renderMatch(theme, layout, {
    phase: "failed",
    opponentReady: false,
    playerGenerals: state.playerGenerals,
    aiGenerals: null,
    failureReason: state.failureReason,
    autoEnterLabel: "2s",
    autoEnterSeconds: 2,
  });
  for (const expected of [
    "AI 阵容生成异常：模拟失败",
    MATCH_RETRY_LABEL,
    MATCH_RETURN_LABEL,
    MATCH_TITLE,
  ]) {
    assert.ok(failed.texts.some((text) => text.includes(expected)), `missing failed text: ${expected}`);
  }
  assert.equal(failed.texts.join("\n").includes(MATCH_ENTER_BATTLE_LABEL), false);
  const failedState = page.getState();
  assert.deepEqual(
    hitTestMatch(failedState.layout, "failed", failedState.layout.failRetryRect.x + 10, failedState.layout.failRetryRect.y + 10),
    { kind: "retry" },
  );
  assert.deepEqual(
    hitTestMatch(failedState.layout, "failed", failedState.layout.failReturnRect.x + 10, failedState.layout.failReturnRect.y + 10),
    { kind: "return-home" },
  );

  // Retry returns to matching and succeeds on the next AI lineup attempt.
  const retryPoint = centerOf(failedState.layout.failRetryRect);
  assert.equal(page.onInput?.(tapInput(retryPoint.x, retryPoint.y, clock)), true);
  state = page.getState();
  assert.equal(state.phase, "matching");
  assert.equal(state.stateId, MATCH_STATE_IDS.matching);
  assert.equal(state.attempt, 2);
  assert.equal(retryEvents.length, 1);
  assert.equal(retryEvents[0].attempt, 2);
  assert.equal(state.failureReason, null);
  clock += MATCH_AI_MATCH_DELAY_MIN_MS;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.phase, "success");
  assert.equal(state.aiGenerals.length, 3);
  assert.equal(state.stateId, MATCH_STATE_IDS.success);
  assert.equal(calls, 2);

  // Return from failure exits directly to home with no resource/loss side effects.
  const failPage = createMatchPage({
    tables: {},
    playerGeneralIds: PLAYER_IDS,
    now: () => clock,
    matchDelayMs: MATCH_AI_MATCH_DELAY_MS,
    onCancelMatch: (event) => cancelEvents.push(event),
  });
  failPage.onEnter?.();
  clock += MATCH_AI_MATCH_DELAY_MS;
  failPage.update?.(0, clock);
  const failState = failPage.getState();
  assert.equal(failState.phase, "failed");
  assert.equal(failState.failureReason, MATCH_AI_CONFIG_FAILURE_REASON);
  assert.equal(failPage.handleBack?.(), true);
  assert.equal(failPage.getState().stateId, MATCH_STATE_IDS.canceled);
  assert.equal(cancelEvents.length, 1);
  assert.equal(cancelEvents[0].reason, "failed-return");
  assert.equal(cancelEvents[0].confirmReason, null);
  assert.equal(cancelEvents[0].resourcesConsumed, false);
  assert.equal(cancelEvents[0].lossRecorded, false);
  assert.equal(failPage.getState().cancelConfirmOpen, false);
});

test("match delay, generator normalization and default AI lineup are deterministic", () => {
  assert.throws(() => createMatchPage({ matchDelayMs: 100 }), RangeError);
  assert.throws(() => createMatchPage({ matchDelayMs: 5000 }), RangeError);
  assert.equal(MATCH_AI_MATCH_DELAY_MIN_MS, 800);
  assert.equal(MATCH_AI_MATCH_DELAY_MAX_MS, 1500);

  const first = generateDefaultAiLineup({
    attempt: 1,
    seed: 20261219,
    tables,
    maxSelected: 3,
    playerGeneralIds: PLAYER_IDS,
  });
  const second = generateDefaultAiLineup({
    attempt: 9,
    seed: 20261219,
    tables,
    maxSelected: 3,
    playerGeneralIds: PLAYER_IDS,
  });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.deepEqual(first.members, second.members);
  assert.equal(new Set(first.members.map((member) => member.id)).size, 3);

  const missing = generateDefaultAiLineup({
    attempt: 1,
    seed: 1,
    tables: {},
    maxSelected: 3,
    playerGeneralIds: [],
  });
  assert.deepEqual(missing, { ok: false, reason: MATCH_AI_CONFIG_FAILURE_REASON });

  const empty = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => 0,
    matchDelayMs: 1500,
    aiLineupGenerator: () => [],
  });
  empty.onEnter?.();
  empty.update?.(0, 1500);
  assert.equal(empty.getState().phase, "failed");
  assert.equal(empty.getState().failureReason, MATCH_AI_CONFIG_FAILURE_REASON);

  const thrown = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => 0,
    aiLineupGenerator: () => {
      throw new Error("boom");
    },
  });
  thrown.onEnter?.();
  thrown.update?.(0, 1500);
  assert.equal(thrown.getState().phase, "failed");
  assert.equal(thrown.getState().failureReason, MATCH_FAILED_REASON);
});

test("main wires home start-match to match page and enter-battle hand-off", async () => {
  const main = await readFile(path.join(ROOT, "src", "main.ts"), "utf8");
  const runtime = await readFile(path.join(ROOT, "src", "game", "runtime.ts"), "utf8");
  assert.ok(runtime.includes("openMatchFromHome"));
  assert.ok(runtime.includes("createMatchPage("));
  assert.ok(runtime.includes("onStartMatch(event)"));
  assert.ok(runtime.includes("onEnterBattle(enterEvent"));
  assert.ok(runtime.includes("startMatchSession(enterEvent)"));
  assert.ok(main.includes("__matchPage__"));
  const matchSource = await readFile(
    path.join(ROOT, "src", "view", "pages", "match.ts"),
    "utf8",
  );
  for (const forbidden of [
    "wx.",
    "tt.",
    "request(",
    "fetch(",
    "WebSocket",
    "saveStore",
    "clearSave",
    "reward",
    "payment",
    "https://",
    "http://",
  ]) {
    assert.equal(
      matchSource.includes(forbidden),
      false,
      `match.ts must not contain ${forbidden}`,
    );
  }
  const coreSource = await readFile(
    path.join(ROOT, "src", "core", "matchmaking", "index.ts"),
    "utf8",
  );
  for (const forbidden of ["wx.", "tt.", "fetch(", "WebSocket", "https://", "http://", "payment"]) {
    assert.equal(
      coreSource.includes(forbidden),
      false,
      `core/matchmaking must not contain ${forbidden}`,
    );
  }
});

test("match page can be created standalone and renders with no-app state transitions", () => {
  let clock = 0;
  const page = createMatchPage({
    tables,
    playerGenerals: [
      { id: "gen_guanyu", name: "关羽", glyph: "关" },
      { id: "gen_zhangfei", name: "张飞", glyph: "张" },
    ],
    now: () => clock,
  });
  page.onEnter?.();
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.matching);
  assert.equal(page.getState().playerGenerals.length, 2);
  assert.equal(page.getState().playerGenerals[1].glyph, "张");
  clock = 1500;
  page.update?.(0, clock);
  const state = page.getState();
  assert.equal(state.phase, "success");
  assert.equal(state.aiGenerals.length, 3);
  // Requesting cancel twice while confirm open does not open twice or emit yet.
  page.requestCancel();
  page.requestCancel();
  assert.equal(page.getState().cancelConfirmOpen, true);
  assert.equal(page.getState().cancelEvents.length, 0);
  assert.equal(page.getState().stateId, MATCH_STATE_IDS.cancelConfirm);
});

test("intro seal sfx fires once at 420ms (reduced 160ms) and not after early tap", () => {
  const clock = { value: 0 };
  const seals = [];
  const enters = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock.value,
    onIntroSeal: () => seals.push(clock.value),
    onEnterBattle: (event) => enters.push(event),
  });
  page.onEnter?.();
  clock.value = MATCH_AI_MATCH_DELAY_MS;
  page.update?.(0, clock.value);
  assert.equal(page.getState().phase, "success");
  const readyAt = clock.value;
  clock.value = readyAt + MATCH_SUCCESS_SCREEN_MS + MATCH_INTRO_SEAL_SFX_MS - 1;
  page.update?.(0, clock.value);
  assert.equal(seals.length, 0, "seal sfx waits for the success screen plus 420ms");
  clock.value = readyAt + MATCH_SUCCESS_SCREEN_MS + MATCH_INTRO_SEAL_SFX_MS;
  page.update?.(0, clock.value);
  assert.deepEqual(seals, [clock.value]);
  clock.value += 500;
  page.update?.(0, clock.value);
  assert.equal(seals.length, 1, "seal sfx never replays in the same match");
  assert.equal(enters.length, 0);

  const earlyClock = { value: 0 };
  const earlySeals = [];
  const earlyEnters = [];
  const early = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => earlyClock.value,
    onIntroSeal: () => earlySeals.push(earlyClock.value),
    onEnterBattle: (event) => earlyEnters.push(event),
  });
  early.onEnter?.();
  earlyClock.value = MATCH_AI_MATCH_DELAY_MS;
  early.update?.(0, earlyClock.value);
  const earlyReady = earlyClock.value;
  earlyClock.value = earlyReady + 100;
  early.update?.(0, earlyClock.value);
  const layout = early.getState().layout;
  const point = centerOf(layout.actionRect);
  early.onInput?.(tapInput(point.x, point.y, earlyClock.value));
  assert.equal(earlyEnters.length, 1);
  assert.equal(earlyEnters[0].source, "tap");
  earlyClock.value = earlyReady + 600;
  early.update?.(0, earlyClock.value);
  assert.equal(earlySeals.length, 0, "tap before seal point suppresses battle_start");

  const reducedClock = { value: 0 };
  const reducedSeals = [];
  const reduced = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => reducedClock.value,
    preferences: { reducedMotion: true },
    onIntroSeal: () => reducedSeals.push(reducedClock.value),
  });
  reduced.onEnter?.();
  reducedClock.value = MATCH_AI_MATCH_DELAY_MS;
  reduced.update?.(0, reducedClock.value);
  const reducedReady = reducedClock.value;
  reducedClock.value =
    reducedReady + MATCH_SUCCESS_SCREEN_REDUCED_MS + MATCH_INTRO_REDUCED_SEAL_SFX_MS - 1;
  reduced.update?.(0, reducedClock.value);
  assert.equal(reducedSeals.length, 0);
  reducedClock.value =
    reducedReady + MATCH_SUCCESS_SCREEN_REDUCED_MS + MATCH_INTRO_REDUCED_SEAL_SFX_MS;
  reduced.update?.(0, reducedClock.value);
  assert.deepEqual(reducedSeals, [reducedClock.value]);
});

test("background resume: long absence fast-forwards handoff, short absence replays intro", () => {
  // Long absence during success -> terminal handoff on resume, no seal replay.
  const longClock = { value: 0 };
  const longSeals = [];
  const longEnters = [];
  const longPage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => longClock.value,
    onIntroSeal: () => longSeals.push(longClock.value),
    onEnterBattle: (event) => longEnters.push(event),
  });
  longPage.onEnter?.();
  longClock.value = MATCH_AI_MATCH_DELAY_MS;
  longPage.update?.(0, longClock.value);
  const longReady = longClock.value;
  longClock.value = longReady + 300;
  longPage.update?.(0, longClock.value);
  assert.equal(longPage.getState().phase, "success");
  longPage.onPause?.();
  longClock.value += MATCH_INTRO_RESUME_FAST_FORWARD_MS + 5000;
  longPage.onResume?.();
  assert.equal(longEnters.length, 0, "resume itself does not re-enter dispatch");
  longPage.update?.(0, longClock.value);
  assert.equal(longEnters.length, 1);
  assert.equal(longEnters[0].source, "auto");
  assert.equal(longEnters[0].auto, true);
  assert.equal(longSeals.length, 0, "fast-forward never plays seal sfx");
  assert.equal(longPage.getState().introElapsedMs, 2800);
  longClock.value += 5000;
  longPage.update?.(0, longClock.value);
  assert.equal(longEnters.length, 1, "auto enter only once");

  // Short absence before seal -> reset intro from 0 and play seal at new +420.
  const shortClock = { value: 0 };
  const shortSeals = [];
  const shortEnters = [];
  const shortPage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => shortClock.value,
    onIntroSeal: () => shortSeals.push(shortClock.value),
    onEnterBattle: (event) => shortEnters.push(event),
  });
  shortPage.onEnter?.();
  shortClock.value = MATCH_AI_MATCH_DELAY_MS;
  shortPage.update?.(0, shortClock.value);
  const shortReady = shortClock.value;
  shortClock.value = shortReady + 300;
  shortPage.update?.(0, shortClock.value);
  shortPage.onPause?.();
  shortClock.value += 500;
  shortPage.onResume?.();
  shortPage.update?.(0, shortClock.value);
  const resetAt = shortClock.value;
  assert.equal(shortEnters.length, 0);
  assert.equal(shortPage.getState().introElapsedMs, 0);
  shortClock.value = resetAt + MATCH_SUCCESS_SCREEN_MS + MATCH_INTRO_SEAL_SFX_MS - 1;
  shortPage.update?.(0, shortClock.value);
  assert.equal(shortSeals.length, 0);
  shortClock.value = resetAt + MATCH_SUCCESS_SCREEN_MS + MATCH_INTRO_SEAL_SFX_MS;
  shortPage.update?.(0, shortClock.value);
  assert.deepEqual(shortSeals, [shortClock.value]);
  shortClock.value = resetAt + MATCH_SUCCESS_AUTO_ENTER_MS - 1;
  shortPage.update?.(0, shortClock.value);
  assert.equal(shortEnters.length, 0);
  shortClock.value = resetAt + MATCH_SUCCESS_AUTO_ENTER_MS;
  shortPage.update?.(0, shortClock.value);
  assert.equal(shortEnters.length, 1);
  assert.equal(shortEnters[0].source, "auto");

  // Already-played seal sfx is not replayed after reset.
  const dedupeClock = { value: 0 };
  const dedupeSeals = [];
  const dedupePage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => dedupeClock.value,
    onIntroSeal: () => dedupeSeals.push(dedupeClock.value),
  });
  dedupePage.onEnter?.();
  dedupeClock.value = MATCH_AI_MATCH_DELAY_MS;
  dedupePage.update?.(0, dedupeClock.value);
  const dedupeReady = dedupeClock.value;
  dedupeClock.value = dedupeReady + MATCH_SUCCESS_SCREEN_MS + MATCH_INTRO_SEAL_SFX_MS + 50;
  dedupePage.update?.(0, dedupeClock.value);
  assert.equal(dedupeSeals.length, 1);
  dedupePage.onPause?.();
  dedupeClock.value += 400;
  dedupePage.onResume?.();
  dedupePage.update?.(0, dedupeClock.value);
  dedupeClock.value += MATCH_INTRO_SEAL_SFX_MS + 100;
  dedupePage.update?.(0, dedupeClock.value);
  assert.equal(dedupeSeals.length, 1, "seal sfx never replays after reset");
});

test("background resume: matching crossing into success applies the same threshold rule", () => {
  const clock = { value: 0 };
  const seals = [];
  const enters = [];
  const page = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => clock.value,
    onIntroSeal: () => seals.push(clock.value),
    onEnterBattle: (event) => enters.push(event),
  });
  page.onEnter?.();
  assert.equal(page.getState().phase, "matching");
  page.onPause?.();
  clock.value = 12000;
  page.onResume?.();
  page.update?.(0, clock.value);
  assert.equal(page.getState().phase, "success");
  assert.equal(enters.length, 1, "success long past threshold goes straight to handoff");
  assert.equal(enters[0].source, "auto");
  assert.equal(seals.length, 0);

  const shortClock = { value: 0 };
  const shortEnters = [];
  const shortPage = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => shortClock.value,
    onEnterBattle: (event) => shortEnters.push(event),
  });
  shortPage.onEnter?.();
  shortPage.onPause?.();
  shortClock.value = MATCH_AI_MATCH_DELAY_MS + 50;
  shortPage.onResume?.();
  shortPage.update?.(0, shortClock.value);
  assert.equal(shortPage.getState().phase, "success");
  assert.equal(shortEnters.length, 0);
  assert.equal(
    shortPage.getState().autoEnterRemainingMs,
    MATCH_SUCCESS_AUTO_ENTER_MS,
    "short matching absence resets the success screen + intro timeline from now",
  );
  assert.equal(shortClock.value, MATCH_AI_MATCH_DELAY_MS + 50);

  const reducedClock = { value: 0 };
  const reducedEnters = [];
  const reduced = createMatchPage({
    tables,
    playerGeneralIds: PLAYER_IDS,
    now: () => reducedClock.value,
    preferences: { reducedMotion: true },
    onEnterBattle: (event) => reducedEnters.push(event),
  });
  reduced.onEnter?.();
  reducedClock.value = MATCH_AI_MATCH_DELAY_MS;
  reduced.update?.(0, reducedClock.value);
  const reducedReady = reducedClock.value;
  reduced.onPause?.();
  reducedClock.value += MATCH_INTRO_RESUME_FAST_FORWARD_REDUCED_MS - 1;
  reduced.onResume?.();
  reduced.update?.(0, reducedClock.value);
  assert.equal(reducedEnters.length, 0, "reduced under threshold resets");
  reducedClock.value = reducedReady + 10000;
  reduced.onPause?.();
  reduced.onResume?.();
  reduced.update?.(0, reducedClock.value);
  assert.equal(reducedEnters.length, 1, "reduced over 300ms fast-forwards");
});


test("F-21 first AI match uses only gen_guanyu; second and legacy saves restore the full lineup", () => {
  const base = {
    attempt: 1,
    seed: 20261219,
    tables,
    maxSelected: 3,
    playerGeneralIds: ["gen_guanyu"],
  };
  const first = generateDefaultAiLineup({ ...base, playerMatchesPlayed: 0 });
  assert.equal(first.ok, true);
  assert.deepEqual(first.members.map((member) => member.id), ["gen_guanyu"]);

  const second = generateDefaultAiLineup({ ...base, playerMatchesPlayed: 1 });
  assert.equal(second.ok, true);
  assert.equal(second.members.length, 3);
  const secondIds = second.members.map((member) => member.id);
  assert.equal(new Set(secondIds).size, 3);
  const enabledIds = tables.generals.filter((row) => row.enabled !== false).map((row) => row.id);
  assert.ok(secondIds.every((id) => enabledIds.includes(id)));

  const legacy = generateDefaultAiLineup(base);
  assert.equal(legacy.ok, true);
  assert.equal(legacy.members.length, 3);
  const beforeSettle = generateDefaultAiLineup({ ...base, playerMatchesPlayed: 5 });
  assert.equal(beforeSettle.ok, true);
  assert.equal(beforeSettle.members.length, 3);
});

test("F-21 match page forwards playerMatchesPlayed into the AI lineup generator", () => {
  const seen = [];
  let clock = 1000;
  const page = createMatchPage({
    tables,
    playerGeneralIds: ["gen_guanyu"],
    maxOpponentGenerals: 3,
    playerMatchesPlayed: 0,
    aiLineupGenerator: (context) => {
      seen.push(context.playerMatchesPlayed);
      return generateDefaultAiLineup(context);
    },
    now: () => clock,
  });
  page.onEnter?.();
  clock = 1000 + MATCH_AI_MATCH_DELAY_MS;
  page.update?.(0, clock);
  assert.deepEqual(seen, [0]);
  assert.deepEqual(page.getState().aiGeneralIds, ["gen_guanyu"]);
});

