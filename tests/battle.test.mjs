import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import {
  CombatEngine,
  createCombatConfig,
} from "../src/core/combat/index.ts";
import {
  createFormationConfig,
  formationSlotCells,
  isValidFormationSlotCell,
} from "../src/core/formation/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import {
  axialToOffset,
  offsetToAxial,
  offsetToPixelFixed,
  pixelFixedToPx,
} from "../src/core/hex/index.ts";
import {
  BATTLE_BROADCAST_MAX,
  BATTLE_FORMATION_BADGE_MS,
  BATTLE_INJURY_LABELS,
  BATTLE_PAGE_ID,
  BATTLE_ROUND_END_MS,
  BATTLE_SCREEN_ID,
  BATTLE_STATE_IDS,
  BATTLE_TOKEN_LOD_PX,
  BATTLE_TOKEN_PX,
  BATTLE_UNIT_STATE_LABELS,
  BATTLE_ZOOM_BASE,
  BATTLE_ZOOM_MAX,
  BATTLE_ZOOM_MIN,
  FORMATION_FAILURE_LABELS,
  UNIT_DETAIL_OVERLAY_ID,
  buildBattleUnitDetail,
  buildBattleView,
  classifyInjury,
  formationBadgeAlpha,
  visibleBattleBroadcasts,
  visibleFormationBadges,
} from "../src/core/battle/index.ts";
import {
  BATTLE_AUTO_HINT,
  BATTLE_DETAIL_CLOSE_VISUAL,
  BATTLE_OPS_HEIGHT,
  BATTLE_ROUND_END_TEXT,
  BATTLE_TOP_BAR_HEIGHT,
  buildBattleDetailRows,
  computeBattleLayout,
  createBattlePage,
  drawBattle,
  hitTestBattle,
  openBattlePage,
} from "../src/view/pages/battle.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  computeConfirmLayout,
  getConfirmScene,
} from "../src/view/pages/confirm.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

const tables = await readAllTables();

function buildFormationRecord(options = {}) {
  const hpBySlot = options.hpBySlot ?? {};
  const maxTicks = options.maxTicks ?? 10;
  const combatConfig = createCombatConfig(tables);
  const formationConfig = createFormationConfig(tables);
  const def = formationConfig.formation("form_qinglong");
  let chosen = null;
  for (const coord of zhexiaMap.passableCells()) {
    if (coord.row < 15) continue;
    const axial = offsetToAxial(coord.col, coord.row);
    const cells = formationSlotCells(def, axial, "ally");
    if (
      cells.length === def.slots.length &&
      cells.every((entry) => isValidFormationSlotCell(zhexiaMap, entry.cell) === null)
    ) {
      chosen = { coord, axial, cells };
      break;
    }
  }
  assert.ok(chosen, "must find a valid formation position");
  const inputs = [
    {
      id: "g1",
      side: "ally",
      kind: "general",
      refId: "gen_guanyu",
      confirmSeq: 1,
      cell: chosen.axial,
    },
  ];
  for (const slotCell of chosen.cells) {
    if (slotCell.slotIndex === 1) continue;
    const slot = def.slots.find((entry) => entry.slotIndex === slotCell.slotIndex);
    const input = {
      id: `u${slotCell.slotIndex}`,
      side: "ally",
      kind: "unit",
      refId: slot.requiredUnitId,
      confirmSeq: slotCell.slotIndex + 1,
      cell: slotCell.cell,
    };
    if (hpBySlot[slotCell.slotIndex] !== undefined) {
      input.hp = hpBySlot[slotCell.slotIndex];
    }
    inputs.push(input);
  }
  const engine = new CombatEngine(combatConfig, {
    sides: {
      ally: { units: inputs, wallHp: 5000 },
      enemy: { units: [], wallHp: 5000 },
    },
    round: 1,
    maxTicks,
    finalRound: false,
  });
  const result = engine.runRound({
    round: 1,
    maxTicks,
    finalRound: false,
  });
  const ticks = engine.getHistory();
  return {
    round: 1,
    startedAt: 1000,
    endedAt: 1000 + result.ticks * 100,
    durationMs: result.ticks * 100,
    result,
    ticks,
  };
}

function makeStressRecord(count) {
  const base = buildFormationRecord({ maxTicks: 1 });
  const baseState = base.ticks[0].state;
  const template = baseState.units.find((unit) => unit.id === "u2");
  const cells = zhexiaMap.lanePassableCells();
  const units = [];
  for (let index = 0; index < count; index += 1) {
    const coord = cells[index % cells.length];
    const cell = offsetToAxial(coord.col, coord.row);
    const side = index < Math.ceil(count / 2) ? "ally" : "enemy";
    units.push({
      ...template,
      id: `stress_${index}`,
      side,
      kind: "unit",
      refId: "unit_daodun",
      confirmSeq: index + 1,
      status: "on_field",
      cell: { q: cell.q, r: cell.r },
      hexProgress: 0,
      hp: template.maxHp,
      maxHp: template.maxHp,
      formationId: null,
      formationSlotIndex: null,
      scatterLine: false,
      soloActive: false,
    });
  }
  const state = {
    ...baseState,
    tick: 1,
    finished: false,
    result: null,
    winner: null,
    reason: null,
    units,
    formations: [],
    scatterLineUnitIds: [],
  };
  const tickResult = {
    tick: 1,
    round: 1,
    entries: [],
    generalSpawns: [],
    attacks: [],
    unitHits: [],
    wallHits: [],
    deaths: [],
    moves: [],
    waits: [],
    formationEvents: [],
    advice: [],
    finished: false,
    result: null,
    winner: null,
    reason: null,
    state,
  };
  return {
    round: 1,
    startedAt: 1000,
    endedAt: 1100,
    durationMs: 100,
    result: {
      round: 1,
      ticks: 1,
      result: "ongoing",
      winner: null,
      reason: "tick_limit",
      state,
      digest: "stress",
    },
    ticks: [tickResult],
  };
}

function makeEventRecord() {
  const base = buildFormationRecord({ maxTicks: 1 });
  const first = base.ticks[0];
  const formedEvents = first.formationEvents;
  const formedEvent = formedEvents.find((event) => event.type === "formed");
  const scatter = {
    type: "scatter",
    tick: 1,
    side: "ally",
    generalUnitId: "g1",
    formationId: "form_qinglong",
    reason: "below_threshold",
  };
  const advice = {
    type: "advice",
    tick: 1,
    side: "ally",
    generalUnitId: "g1",
    generalRefId: "gen_guanyu",
    formationId: "form_qinglong",
    reason: "missing_unit_type",
    advice: "缺 1 弓兵，建议保留当前刀盾，下轮优先出弓",
    missingUnitIds: [],
  };
  const scatter2 = { ...scatter, reason: "replacement_failed", tick: 2 };
  const tick1 = {
    ...first,
    tick: 1,
    formationEvents: [formedEvent, scatter, advice, { ...scatter, tick: 1 }],
  };
  const emptyState = {
    ...first.state,
    formations: [],
    tick: 2,
  };
  const tick2 = {
    ...first,
    tick: 2,
    formationEvents: [advice, advice],
    state: emptyState,
  };
  const formedAgain = { ...formedEvent, tick: 3 };
  const tick3 = {
    ...first,
    tick: 3,
    formationEvents: [formedAgain],
    state: { ...first.state, tick: 3 },
  };
  const state = first.state;
  return {
    round: 1,
    startedAt: 1000,
    endedAt: 1300,
    durationMs: 300,
    result: {
      ...base.result,
      ticks: 3,
      state,
    },
    ticks: [tick1, tick2, tick3],
    scatter2,
  };
}

function createRecordingContext() {
  const ops = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
  };
  const stack = [];
  const push = (op, args) => {
    ops.push({
      op,
      args,
      fillStyle: state.fillStyle,
      strokeStyle: state.strokeStyle,
      globalAlpha: state.globalAlpha,
    });
  };
  const context = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      state.fillStyle = value;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      state.strokeStyle = value;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      state.lineWidth = value;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      state.globalAlpha = value;
    },
    get font() {
      return state.font;
    },
    set font(value) {
      state.font = value;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      state.textAlign = value;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      state.textBaseline = value;
    },
    setTransform(...args) {
      push("setTransform", args);
    },
    save() {
      stack.push({ ...state });
      push("save", []);
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
      push("restore", []);
    },
    fillRect(...args) {
      push("fillRect", args);
    },
    strokeRect(...args) {
      push("strokeRect", args);
    },
    beginPath() {
      push("beginPath", []);
    },
    arc(...args) {
      push("arc", args);
    },
    fill() {
      push("fill", []);
    },
    stroke() {
      push("stroke", []);
    },
    fillText(...args) {
      push("fillText", [String(args[0]), ...args.slice(1)]);
    },
  };
  return { context, ops };
}

function renderBattleFrame(theme, layout, view, extras = {}) {
  const { context, ops } = createRecordingContext();
  drawBattle(context, theme, layout, view, extras);
  return {
    ops,
    texts: ops
      .filter((entry) => entry.op === "fillText")
      .map((entry) => entry.args[0]),
  };
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function tapInput(x, y, type = "tap", timestamp = 0) {
  return {
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp,
    durationMs: type === "longPress" ? 450 : 0,
  };
}

function unitPoint(layout, cell) {
  const offset = axialToOffset(cell);
  const point = pixelFixedToPx(offsetToPixelFixed(offset));
  return {
    x: layout.stageRect.x + point.x * layout.stageScale,
    y: layout.stageRect.y + point.y * layout.stageScale,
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

function createStubController(record) {
  const state = {
    phase: "battle",
    round: record.round,
    roundsTotal: 10,
    started: true,
    remainingMs: 0,
    walls: record.result.state.walls,
    battlefield: [],
    reveal: null,
    result: null,
    transitions: [],
  };
  let abortResult = null;
  return {
    start() {},
    update() {
      return state;
    },
    onAppHide() {},
    onAppShow() {},
    handleProcessKilled() {},
    abort(reason) {
      abortResult = {
        outcome: "aborted",
        winner: null,
        reason,
        round: record.round,
        rewardsEligible: false,
        countsStats: false,
        writesFirstWin: false,
        resumeOnNextLaunch: false,
        aborted: true,
        abortReason: reason,
      };
      return { ok: true, action: "abort", result: abortResult };
    },
    recruit() {
      return { ok: false, action: "recruit", code: "WRONG_PHASE", message: "battle" };
    },
    deploySlot() {
      return { ok: false, action: "deploy", code: "WRONG_PHASE", message: "battle" };
    },
    recruitFarmer() {
      return { ok: false, action: "farm", code: "WRONG_PHASE", message: "battle" };
    },
    refreshSlot() {
      return { ok: false, action: "swap", code: "WRONG_PHASE", message: "battle" };
    },
    setProvisionalTech() {
      return { ok: false, action: "tech", code: "WRONG_PHASE", message: "battle" };
    },
    confirmTech() {
      return { ok: false, action: "tech", code: "WRONG_PHASE", message: "battle" };
    },
    lock() {
      return { ok: false, action: "lock", code: "WRONG_PHASE", message: "battle" };
    },
    getState() {
      return state;
    },
    getSideState() {
      throw new Error("private side state must not be read");
    },
    getSideResourceState() {
      throw new Error("private side resource state must not be read");
    },
    getSideTechState() {
      throw new Error("private side tech state must not be read");
    },
    getRevealSummary() {
      return null;
    },
    getOrders() {
      return [];
    },
    getBattleRecord(roundNumber) {
      if (roundNumber === undefined || roundNumber === record.round) return record;
      return null;
    },
    getResult() {
      return abortResult;
    },
    getConfig() {
      return { roundsTotal: 10, tickMs: 100, maxTicks: 1300 };
    },
  };
}

function createRootPage() {
  return {
    id: "SCR-01",
    render() {},
  };
}

test("SCR-08 view maps real C-05/C-06 records: tokens, walls, formation, injury and detail", () => {
  const record = buildFormationRecord({
    hpBySlot: { 2: 110, 3: 55, 4: 15 },
  });
  const view = buildBattleView(record, tables, { elapsedMs: 0 });
  assert.equal(view.screenId, BATTLE_SCREEN_ID);
  assert.equal(view.pageId, BATTLE_PAGE_ID);
  assert.equal(view.round, 1);
  assert.equal(view.tick, 1);
  assert.equal(view.tickCount, 10);
  assert.equal(view.lod, false);
  assert.equal(view.tokenSizePx, BATTLE_TOKEN_PX);
  assert.equal(view.injurySizePx, 10);
  assert.equal(view.tokens.length, 4);
  assert.equal(view.walls.enemy.hpText, "5000");
  assert.equal(view.walls.enemy.percentText, "100%");
  assert.equal(view.walls.ally.hpText, "5000");
  assert.equal(view.walls.ally.pendingEntry, 0);

  const general = view.tokens.find((token) => token.id === "g1");
  assert.equal(general.kind, "general");
  assert.equal(general.name, "关羽");
  assert.equal(general.stateKind, "formed");
  assert.equal(general.stateLabel, BATTLE_UNIT_STATE_LABELS.formed);
  assert.equal(general.formationId, "form_qinglong");
  assert.equal(general.formationName, "青龙偃月阵");
  assert.equal(general.formationSlotIndex, 1);

  const light = view.tokens.find((token) => token.id === "u2");
  const mid = view.tokens.find((token) => token.id === "u3");
  const heavy = view.tokens.find((token) => token.id === "u4");
  assert.equal(light.injury, "light");
  assert.equal(light.injuryLabel, BATTLE_INJURY_LABELS.light);
  assert.equal(mid.injury, "mid");
  assert.equal(mid.injuryLabel, BATTLE_INJURY_LABELS.mid);
  assert.equal(heavy.injury, "heavy");
  assert.equal(heavy.injuryLabel, BATTLE_INJURY_LABELS.heavy);
  assert.equal(light.name, "刀盾兵");
  assert.equal(heavy.name, "弓兵");

  assert.equal(view.formations.length, 1);
  assert.equal(view.formations[0].phase, "formed");
  assert.equal(view.formations[0].phaseLabel, "成阵");
  assert.equal(view.formations[0].members.length, 4);
  assert.equal(view.formationBadges.length, 1);
  assert.equal(view.formationBadges[0].name, "青龙偃月阵");
  assert.ok(
    view.visibleBroadcasts.some((entry) => entry.text === "成阵：青龙偃月阵"),
    "formed broadcast must be visible",
  );
  assert.equal(view.generalAdvice.length, 0);

  const generalDetail = buildBattleUnitDetail(view, "g1", tables);
  assert.equal(generalDetail.overlayId, UNIT_DETAIL_OVERLAY_ID);
  assert.equal(generalDetail.isGeneral, true);
  assert.equal(generalDetail.sideLabel, "己方");
  assert.equal(generalDetail.stateLabel, "成阵");
  assert.equal(generalDetail.formationName, "青龙偃月阵");
  assert.ok(generalDetail.requiredLineupText.includes("刀盾兵×2"));
  assert.ok(generalDetail.requiredLineupText.includes("弓兵×1"));
  assert.ok(generalDetail.requiredLineupText.includes("武将×1"));
  assert.equal(generalDetail.joinRadiusHex, 3);
  assert.equal(generalDetail.failureReasonLabel, null);
  assert.equal(generalDetail.advice, null);

  const unitDetail = buildBattleUnitDetail(view, "u3", tables);
  assert.equal(unitDetail.isGeneral, false);
  assert.equal(unitDetail.requiredLineupText, null);
  assert.equal(unitDetail.injuryLabel, "中伤");
  assert.equal(unitDetail.hpText, "55/138");
  assert.equal(unitDetail.stateLabel, "成阵");

  assert.equal(classifyInjury(100, 100), "none");
  assert.equal(classifyInjury(80, 100), "light");
  assert.equal(classifyInjury(50, 100), "mid");
  assert.equal(classifyInjury(20, 100), "heavy");
  assert.equal(classifyInjury(0, 100), "none");
  assert.equal(classifyInjury(10, 0), "none");
});

test("SCR08-B05 LOD switches 18->13 at 100 tokens and keeps all 100/120 tokens", () => {
  const below = makeStressRecord(99);
  const belowView = buildBattleView(below, tables, { elapsedMs: 0 });
  assert.equal(belowView.lod, false);
  assert.equal(belowView.tokenSizePx, 18);
  assert.equal(belowView.injurySizePx, 10);
  assert.equal(belowView.tokens.length, 99);

  const at100 = makeStressRecord(100);
  const view100 = buildBattleView(at100, tables, { elapsedMs: 0 });
  assert.equal(view100.lod, true);
  assert.equal(view100.tokenSizePx, BATTLE_TOKEN_LOD_PX);
  assert.equal(view100.injurySizePx, 7);
  assert.equal(view100.onFieldCount, 100);
  assert.equal(view100.tokens.length, 100);
  assert.ok(view100.tokens.every((token) => token.cell !== null));
  assert.equal(view100.tokens.filter((token) => token.dead).length, 0);

  const at120 = makeStressRecord(120);
  const view120 = buildBattleView(at120, tables, { elapsedMs: 0 });
  assert.equal(view120.lod, true);
  assert.equal(view120.tokens.length, 120);
  assert.equal(view120.onFieldCount, 120);

  const theme = createTheme();
  const layout100 = computeBattleLayout(
    theme,
    {
      stateId: BATTLE_STATE_IDS.lod,
      chipText: "第 1/10 回合 · 战斗",
      timerText: "0.0s",
      zoom: 1,
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const rendered = renderBattleFrame(theme, layout100, view100);
  const glyphs = rendered.texts.filter((text) =>
    Array.from(text).length === 1,
  );
  assert.ok(glyphs.length >= 100, "all 100 tokens must be drawn");
  assert.ok(rendered.texts.some((text) => text.includes("自动战斗中")));
});

test("battle layout fits 750x1334 for all preference/safe-area combos and keeps detail off walls/timer", () => {
  const record = buildFormationRecord({ hpBySlot: { 3: 55, 4: 15 } });
  const view = buildBattleView(record, tables, { elapsedMs: 0 });
  const detail = buildBattleUnitDetail(view, "g1", tables);
  const prefsMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  const insetsMatrix = [
    { safeTop: 0, safeBottom: 0 },
    { safeTop: 44, safeBottom: 34 },
    { safeTop: 80, safeBottom: 68 },
  ];
  for (const preferences of prefsMatrix) {
    const theme = createTheme(preferences);
    for (const insets of insetsMatrix) {
      const anchorPoint = unitPoint(
        computeBattleLayout(
          theme,
          { zoom: 1 },
          insets,
        ),
        view.tokens.find((token) => token.id === "g1").cell,
      );
      const layout = computeBattleLayout(
        theme,
        {
          stateId: BATTLE_STATE_IDS.battle,
          chipText: "第 10/10 回合 · 战斗",
          timerText: "12.5s",
          zoom: 1,
          zoomExpanded: true,
          detail,
          selectedAnchor: anchorPoint,
        },
        insets,
      );
      assert.equal(layout.screenId, BATTLE_SCREEN_ID);
      assert.equal(layout.topBarRect.height, BATTLE_TOP_BAR_HEIGHT);
      assert.equal(layout.topBarRect.y, insets.safeTop);
      assert.equal(layout.backRect.width, 88);
      assert.equal(layout.backRect.height, 88);
      assert.equal(layout.settingsRect.width, 88);
      assert.equal(layout.settingsRect.height, 88);
      assert.ok(
        layout.statusChipRect.x + layout.statusChipRect.width <=
          layout.timerRect.x - 7,
      );
      assert.ok(layout.timerRect.x + layout.timerRect.width <= 734);
      assert.ok(layout.fieldRect.y >= insets.safeTop + BATTLE_TOP_BAR_HEIGHT);
      assert.ok(layout.fieldRect.x >= 0);
      assert.ok(layout.fieldRect.x + layout.fieldRect.width <= 750);
      assert.ok(layout.stageRect.x >= layout.fieldRect.x - 0.5);
      assert.ok(
        layout.stageRect.x + layout.stageRect.width <=
          layout.fieldRect.x + layout.fieldRect.width + 0.5,
      );
      assert.ok(layout.stageRect.y >= layout.fieldRect.y - 0.5);
      assert.ok(
        layout.stageRect.y + layout.stageRect.height <= layout.opsRect.y + 0.5,
      );
      assert.equal(layout.opsRect.height, BATTLE_OPS_HEIGHT);
      assert.equal(
        layout.opsRect.y + layout.opsRect.height,
        1334 - insets.safeBottom,
      );
      for (const band of [layout.enemyWallBandRect, layout.allyWallBandRect]) {
        assert.ok(band.x >= layout.stageRect.x - 0.5);
        assert.ok(
          band.x + band.width <=
            layout.stageRect.x + layout.stageRect.width + 0.5,
        );
      }
      assert.equal(layout.zoomToggleRect.width, 88);
      assert.equal(layout.zoomToggleRect.height, 88);
      assert.ok(layout.zoomToggleRect.y >= layout.enemyWallBandRect.y + layout.enemyWallBandRect.height);
      assert.ok(layout.zoomToggleRect.y + layout.zoomToggleRect.height <= layout.allyWallBandRect.y);
      for (const rect of [
        layout.zoomPlusRect,
        layout.zoomResetRect,
        layout.zoomMinusRect,
      ]) {
        assert.equal(rect.width, 88);
        assert.equal(rect.height, 88);
        assert.ok(rect.x >= layout.fieldRect.x);
        assert.ok(rect.x + rect.width <= layout.fieldRect.x + layout.fieldRect.width);
        assert.ok(rect.y >= layout.fieldRect.y);
        assert.ok(rect.y + rect.height <= layout.opsRect.y);
      }
      assert.ok(layout.detailRect !== null);
      assert.equal(layout.detailCloseVisualRect.width, BATTLE_DETAIL_CLOSE_VISUAL);
      assert.equal(layout.detailCloseVisualRect.height, BATTLE_DETAIL_CLOSE_VISUAL);
      assert.equal(layout.detailCloseHitRect.width, 88);
      assert.equal(layout.detailCloseHitRect.height, 88);
      assert.ok(layout.detailRect.x >= layout.fieldRect.x);
      assert.ok(layout.detailRect.x + layout.detailRect.width <= layout.fieldRect.x + layout.fieldRect.width);
      assert.ok(
        layout.detailRect.y >=
          layout.enemyWallBandRect.y + layout.enemyWallBandRect.height,
        "detail must not cover enemy wall band",
      );
      assert.ok(
        layout.detailRect.y + layout.detailRect.height <=
          layout.allyWallBandRect.y,
        "detail must not cover ally wall band",
      );
      assert.ok(layout.detailRect.y + layout.detailRect.height <= layout.opsRect.y);
      assert.ok(layout.detailRows.length >= 6);
    }
  }

  const theme = createTheme();
  const detailRows = buildBattleDetailRows(detail);
  assert.ok(detailRows.some((row) => row.label === "领阵"));
  assert.ok(detailRows.some((row) => row.label === "编制"));
  assert.ok(detailRows.some((row) => row.label === "建议"));
  assert.ok(detailRows.some((row) => row.label === "成阵半径"));
});

test("drawBattle renders SCR-08: walls, auto hint, zoom entry, injury glyphs and no gate/pause controls", () => {
  const record = buildFormationRecord({ hpBySlot: { 2: 110, 3: 55, 4: 15 } });
  const view = buildBattleView(record, tables, { elapsedMs: 0 });
  const theme = createTheme();
  const layout = computeBattleLayout(
    theme,
    {
      stateId: BATTLE_STATE_IDS.battle,
      chipText: "第 1/10 回合 · 战斗",
      timerText: "9.9s",
      zoom: 1,
      zoomExpanded: false,
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const rendered = renderBattleFrame(theme, layout, view, {
    elapsedMs: 100,
  });
  for (const expected of [
    "‹",
    "置",
    "第 1/10 回合 · 战斗",
    "9.9s",
    "敌墙",
    "己墙",
    "5000",
    "100%",
    "待入场 0",
    BATTLE_AUTO_HINT,
    "tick 1",
    "缩放 1.0×",
    "成阵：青龙偃月阵",
    "青龙偃月阵",
    "◆",
    "▲",
  ]) {
    assert.ok(
      rendered.texts.some((text) => text.includes(expected)),
      `missing text: ${expected}`,
    );
  }
  const joined = rendered.texts.join("\n");
  for (const forbidden of ["暂停", "倍速", "城门", "队列", "拒马"]) {
    assert.equal(joined.includes(forbidden), false, forbidden);
  }
  // No interactive buttons beyond back/settings/zoom in the status bar.
  assert.equal(joined.includes("锁定"), false);

  const detail = buildBattleUnitDetail(view, "g1", tables);
  const detailLayout = computeBattleLayout(
    theme,
    {
      stateId: BATTLE_STATE_IDS.battle,
      chipText: "第 1/10 回合 · 战斗",
      timerText: "9.9s",
      zoom: 1,
      detail,
      selectedAnchor: unitPoint(layout, view.tokens.find((token) => token.id === "g1").cell),
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const withDetail = renderBattleFrame(theme, detailLayout, view, {
    detail,
    elapsedMs: 100,
  });
  for (const expected of [
    "关羽",
    "己方",
    "领阵",
    "编制",
    "刀盾兵×2",
    "缺员",
    "无",
    "建议",
    "成阵半径",
    "3 hex",
    "×",
  ]) {
    assert.ok(
      withDetail.texts.some((text) => text.includes(expected)),
      `missing detail text: ${expected}`,
    );
  }

  const roundEndLayout = computeBattleLayout(
    theme,
    {
      stateId: BATTLE_STATE_IDS.roundEnd,
      chipText: "第 1/10 回合 · 战斗",
      timerText: "0.0s",
      zoom: 1,
      roundEnd: true,
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const roundEndRendered = renderBattleFrame(theme, roundEndLayout, view);
  assert.ok(roundEndRendered.texts.some((text) => text === BATTLE_ROUND_END_TEXT));
  assert.equal(roundEndRendered.texts.includes(BATTLE_AUTO_HINT), false);
});

test("tap/longPress opens OVL-02, × and blank close, overlap picks nearest, zoom is bounded and hit-invariant", () => {
  const record = buildFormationRecord({
    maxTicks: 10,
    hpBySlot: { 2: 110, 3: 55, 4: 15 },
  });
  let clock = 1000;
  const controller = createStubController(record);
  const selectEvents = [];
  const closeEvents = [];
  const zoomEvents = [];
  const page = createBattlePage({
    controller,
    tables,
    now: () => clock,
    onUnitSelect: (event) => selectEvents.push(event),
    onUnitDetailClose: (event) => closeEvents.push(event),
    onZoomChange: (event) => zoomEvents.push(event),
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.pageId, BATTLE_PAGE_ID);
  assert.equal(state.screenId, BATTLE_SCREEN_ID);
  assert.equal(state.stateId, BATTLE_STATE_IDS.battle);
  assert.equal(state.tick, 1);
  assert.equal(state.zoom, 1);
  assert.equal(state.zoomExpanded, false);
  assert.equal(state.selectedUnitId, null);
  assert.equal(state.detail, null);

  const g1Token = state.view.tokens.find((token) => token.id === "g1");
  const u3Token = state.view.tokens.find((token) => token.id === "u3");
  const g1Point = unitPoint(state.layout, g1Token.cell);
  assert.equal(page.onInput?.(tapInput(g1Point.x, g1Point.y, "tap", clock)), true);
  state = page.getState();
  assert.equal(state.selectedUnitId, "g1");
  assert.equal(state.detail.overlayId, UNIT_DETAIL_OVERLAY_ID);
  assert.equal(state.detail.name, "关羽");
  assert.equal(selectEvents.length, 1);
  assert.equal(selectEvents[0].source, "tap");
  assert.ok(state.layout.detailRect !== null);

  // Close × (88 hit area around 48 visual) closes detail.
  const closeCenter = centerOf(state.layout.detailCloseVisualRect);
  assert.deepEqual(
    hitTestBattle(
      state.layout,
      state.view,
      closeCenter.x,
      closeCenter.y,
    ),
    { kind: "detail-close" },
  );
  page.onInput?.(tapInput(closeCenter.x, closeCenter.y, "tap", clock));
  state = page.getState();
  assert.equal(state.selectedUnitId, null);
  assert.equal(state.detail, null);
  assert.equal(closeEvents.length, 1);
  assert.equal(closeEvents[0].source, "close");

  // Long press opens detail and stays open after release.
  const u3Point = unitPoint(state.layout, u3Token.cell);
  page.onInput?.(tapInput(u3Point.x, u3Point.y, "longPress", clock));
  state = page.getState();
  assert.equal(state.selectedUnitId, "u3");
  assert.equal(selectEvents[selectEvents.length - 1].source, "longPress");
  assert.equal(state.detail.injuryLabel, "中伤");

  // Blank tap closes detail.
  const blankPoint = {
    x: state.layout.fieldRect.x + 120,
    y: state.layout.fieldRect.y + 150,
  };
  assert.equal(page.onInput?.(tapInput(blankPoint.x, blankPoint.y, "tap", clock)), true);
  state = page.getState();
  assert.equal(state.selectedUnitId, null);
  assert.equal(closeEvents[closeEvents.length - 1].source, "blank");

  // Overlapping 88 hit zones: choose the unit nearest to the touch.
  const g1Base = unitPoint(state.layout, g1Token.cell);
  const u2Token = state.view.tokens.find((token) => token.id === "u2");
  const u2Base = unitPoint(state.layout, u2Token.cell);
  const nearG1 = {
    x: g1Base.x + (u2Base.x - g1Base.x) * 0.15,
    y: g1Base.y + (u2Base.y - g1Base.y) * 0.15,
  };
  page.onInput?.(tapInput(nearG1.x, nearG1.y, "tap", clock));
  state = page.getState();
  assert.equal(state.selectedUnitId, "g1");
  // Tapping another unit (left of g1, outside g1 card) while detail is open reselects it.
  const nearU2 = {
    x: u2Base.x + (g1Base.x - u2Base.x) * 0.15,
    y: u2Base.y + (g1Base.y - u2Base.y) * 0.15,
  };
  page.onInput?.(tapInput(nearU2.x, nearU2.y, "tap", clock));
  state = page.getState();
  assert.equal(state.selectedUnitId, "u2");
  assert.ok(closeEvents.some((event) => event.source === "reselect"));

  // Blank close then zoom flow.
  page.onInput?.(tapInput(blankPoint.x, blankPoint.y, "tap", clock));
  state = page.getState();
  assert.equal(state.selectedUnitId, null);

  const toggle = centerOf(state.layout.zoomToggleRect);
  page.onInput?.(tapInput(toggle.x, toggle.y, "tap", clock));
  state = page.getState();
  assert.equal(state.zoomExpanded, true);
  assert.ok(zoomEvents.some((event) => event.expanded === true));

  const plus = centerOf(state.layout.zoomPlusRect);
  for (let index = 0; index < 8; index += 1) {
    page.onInput?.(tapInput(plus.x, plus.y, "tap", clock));
  }
  state = page.getState();
  assert.equal(state.zoom, BATTLE_ZOOM_MAX);
  assert.equal(state.zoomExpanded, true);

  // Pan is clamped inside the map while zoomed.
  const field = state.layout.fieldRect;
  const startX = field.x + 200;
  const startY = field.y + 150;
  const maxPanX =
    (state.layout.stageRect.width * (BATTLE_ZOOM_MAX - 1)) / 2;
  const maxPanY =
    (state.layout.stageRect.height * (BATTLE_ZOOM_MAX - 1)) / 2;
  page.onInput?.({
    ...tapInput(startX, startY, "start", clock),
    pointerId: 2,
  });
  page.onInput?.({
    ...tapInput(startX + 2000, startY + 2000, "move", clock),
    pointerId: 2,
  });
  page.onInput?.({
    ...tapInput(startX + 2000, startY + 2000, "end", clock),
    pointerId: 2,
  });
  state = page.getState();
  assert.equal(state.panX, maxPanX);
  assert.equal(state.panY, maxPanY);
  assert.equal(state.lastAction, "pan");

  // Zoom does not change unit hit testing (base coordinates remain valid).
  const zoomedU3Point = unitPoint(
    computeBattleLayout(
      createTheme(),
      { zoom: 1 },
      { safeTop: state.safeArea.top, safeBottom: state.safeArea.bottom },
    ),
    u3Token.cell,
  );
  // At zoom 1.6 hitTestBattle uses base coordinates (field contains base point).
  const hitAtZoom = hitTestBattle(
    state.layout,
    state.view,
    zoomedU3Point.x,
    zoomedU3Point.y,
  );
  assert.notEqual(hitAtZoom, null);
  assert.equal(hitAtZoom.kind, "unit");

  const minus = centerOf(state.layout.zoomMinusRect);
  page.onInput?.(tapInput(minus.x, minus.y, "tap", clock));
  state = page.getState();
  assert.equal(state.zoom, 1.5);

  const reset = centerOf(state.layout.zoomResetRect);
  page.onInput?.(tapInput(reset.x, reset.y, "tap", clock));
  state = page.getState();
  assert.equal(state.zoom, BATTLE_ZOOM_BASE);
  assert.equal(state.panX, 0);
  assert.equal(state.panY, 0);

  // Map can shrink below base zoom to inspect the full battlefield.
  for (let index = 0; index < 5; index += 1) {
    const minusNow = centerOf(page.getState().layout.zoomMinusRect);
    page.onInput?.(tapInput(minusNow.x, minusNow.y, "tap", clock));
  }
  state = page.getState();
  assert.equal(state.zoom, BATTLE_ZOOM_MIN);
  assert.equal(state.panX, 0);
  assert.equal(state.panY, 0);

  const toggleAgain = centerOf(state.layout.zoomToggleRect);
  page.onInput?.(tapInput(toggleAgain.x, toggleAgain.y, "tap", clock));
  state = page.getState();
  assert.equal(state.zoomExpanded, false);
});

test("formation/scatter broadcasts cap at 3, fade, and general advice clears after forming", () => {
  const record = makeEventRecord();
  const viewTick1 = buildBattleView(record, tables, 0);
  assert.equal(
    visibleBattleBroadcasts(
      viewTick1.broadcasts,
      100,
      BATTLE_BROADCAST_MAX,
    ).length,
    BATTLE_BROADCAST_MAX,
  );
  assert.equal(viewTick1.visibleBroadcasts.length, BATTLE_BROADCAST_MAX);
  const joined = viewTick1.visibleBroadcasts
    .map((entry) => entry.text)
    .join("\n");
  assert.ok(joined.includes("散阵："));
  assert.ok(joined.includes("建议："));

  const viewTick2 = buildBattleView(record, tables, 1);
  assert.ok(viewTick2.generalAdvice.length >= 1);
  const advice = viewTick2.generalAdvice[0];
  assert.equal(advice.generalUnitId, "g1");
  assert.equal(advice.reason, "missing_unit_type");
  assert.equal(advice.reasonLabel, FORMATION_FAILURE_LABELS.missing_unit_type);
  assert.ok(advice.advice.length > 0);
  const detail2 = buildBattleUnitDetail(viewTick2, "g1", tables);
  assert.equal(detail2.failureReason, "missing_unit_type");
  assert.equal(detail2.failureReasonLabel, "缺兵种");
  assert.equal(detail2.advice, advice.advice);

  const viewTick3 = buildBattleView(record, tables, 2);
  assert.equal(viewTick3.generalAdvice.length, 0);
  const detail3 = buildBattleUnitDetail(viewTick3, "g1", tables);
  assert.equal(detail3.failureReasonLabel, null);
  assert.equal(detail3.advice, null);
  assert.equal(detail3.stateLabel, "成阵");

  assert.ok(viewTick1.formationBadges.length >= 1);
  const badge = viewTick1.formationBadges[0];
  assert.equal(badge.name, "青龙偃月阵");
  assert.equal(formationBadgeAlpha(badge, badge.atMs), 1);
  assert.equal(
    formationBadgeAlpha(badge, badge.atMs + BATTLE_FORMATION_BADGE_MS - 1),
    1,
  );
  assert.ok(
    formationBadgeAlpha(badge, badge.atMs + BATTLE_FORMATION_BADGE_MS + 100) < 1,
  );
  assert.equal(
    formationBadgeAlpha(badge, badge.atMs + BATTLE_FORMATION_BADGE_MS + 300),
    0,
  );
  assert.equal(
    visibleFormationBadges([badge], badge.atMs + 1500).length,
    0,
  );
  assert.equal(
    visibleFormationBadges([badge], badge.atMs + 1000).length,
    1,
  );
});

test("real C-09 match playback: ticks advance, round-end bar lasts 0.8s, finish emitted once, read-only", () => {
  let clock = 1000;
  const match = createMatch({ tables, matchSeed: 20261219 });
  match.start(0);
  assert.equal(match.lock("player", 1000).ok, true);
  assert.equal(match.lock("ai", 2000).ok, true);
  assert.equal(match.getState(4000).phase, "battle");
  const record = match.getBattleRecord(1);
  assert.ok(record);
  const ordersBefore = match.getOrders().length;
  const goldBefore = match.getSideResourceState("player").gold;

  const stateEvents = [];
  const finishEvents = [];
  const roundEndEvents = [];
  clock = 4000;
  const page = createBattlePage({
    controller: match,
    tables,
    now: () => clock,
    onStateChange: (event) => stateEvents.push(event),
    onRoundEndStart: (event) => roundEndEvents.push(event),
    onBattleFinished: (event) => finishEvents.push(event),
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.phase, "battle");
  assert.equal(state.round, 1);
  assert.equal(state.roundsTotal, 10);
  assert.equal(state.tick, 1);
  assert.equal(state.stateId, BATTLE_STATE_IDS.battle);
  assert.equal(state.roundEndActive, false);
  assert.equal(state.view.walls.enemy.hpText, "5000");

  clock = 4100;
  page.update?.(100, clock);
  state = page.getState();
  assert.equal(state.tick, 2);
  assert.equal(state.tick, 2);

  clock = 5000;
  page.update?.(900, clock);
  state = page.getState();
  assert.equal(state.tick, 11);

  // Battle is read-only: no prep actions available, orders/resources unchanged.
  assert.equal(match.getOrders().length, ordersBefore);
  assert.equal(match.getSideResourceState("player").gold, goldBefore);
  const blank = { x: state.layout.fieldRect.x + 200, y: state.layout.fieldRect.y + 200 };
  page.onInput?.(tapInput(blank.x, blank.y, "tap", clock));
  assert.equal(match.getOrders().length, ordersBefore);
  assert.equal(match.getSideResourceState("player").gold, goldBefore);

  const endedAt = record.startedAt + record.durationMs;
  clock = endedAt;
  page.update?.(0, clock);
  state = page.getState();
  assert.equal(state.roundEndActive, true);
  assert.equal(state.stateId, BATTLE_STATE_IDS.roundEnd);
  assert.equal(roundEndEvents.length, 1);
  assert.equal(roundEndEvents[0].round, 1);
  assert.equal(finishEvents.length, 0);

  clock = endedAt + BATTLE_ROUND_END_MS - 1;
  page.update?.(0, clock);
  assert.equal(finishEvents.length, 0);

  clock = endedAt + BATTLE_ROUND_END_MS;
  page.update?.(1, clock);
  state = page.getState();
  assert.equal(state.finished, true);
  assert.equal(finishEvents.length, 1);
  assert.equal(finishEvents[0].round, 1);
  assert.equal(finishEvents[0].result, record.result.result);
  assert.equal(finishEvents[0].reason, record.result.reason);
  assert.equal(finishEvents[0].record, record);
  assert.ok(
    state.seenStateIds.includes(BATTLE_STATE_IDS.battle),
  );
  assert.ok(state.seenStateIds.includes(BATTLE_STATE_IDS.roundEnd));

  clock = endedAt + 5000;
  page.update?.(0, clock);
  assert.equal(finishEvents.length, 1);
  assert.equal(roundEndEvents.length, 1);
});

test("back opens SCR-13 exit confirm; cancel keeps battle, confirm aborts and pops", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 4000;
  const app = createApp({
    platform: fake,
    root: createRootPage(),
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();

  const match = createMatch({ tables, matchSeed: 20261219 });
  match.start(0);
  match.lock("player", 1000);
  match.lock("ai", 2000);
  assert.equal(match.getState(4000).phase, "battle");

  const backEvents = [];
  const exitEvents = [];
  const page = openBattlePage(app, {
    controller: match,
    tables,
    now: () => clock,
    onBack: (event) => backEvents.push(event),
    onExitConfirmed: (event) => exitEvents.push(event),
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, BATTLE_PAGE_ID);
  assert.deepEqual(app.getState().pageStack, ["SCR-01", BATTLE_PAGE_ID]);
  const state = page.getState();
  const backPoint = centerOf(state.layout.backRect);
  tapLogical(fake, backPoint.x, backPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:SCR13-E01"]);
  assert.equal(backEvents.length, 1);
  assert.equal(backEvents[0].source, "tap");
  assert.equal(exitEvents.length, 0);
  assert.equal(match.getState(clock).phase, "battle");

  const theme = createTheme();
  const confirmLayout = computeConfirmLayout(theme, getConfirmScene("SCR13-E01"));
  const cancelPoint = centerOf(confirmLayout.cancelRect);
  tapLogical(fake, cancelPoint.x, cancelPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().currentPageId, BATTLE_PAGE_ID);
  assert.equal(match.getState(clock).phase, "battle");
  assert.equal(exitEvents.length, 0);

  clock = 4100;
  assert.equal(page.handleBack?.(), true);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, ["confirm:SCR13-E01"]);
  const confirmPoint = centerOf(confirmLayout.confirmRect);
  tapLogical(fake, confirmPoint.x, confirmPoint.y);
  scheduler.runOnce();
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(app.getState().currentPageId, "SCR-01");
  assert.deepEqual(app.getState().pageStack, ["SCR-01"]);
  assert.equal(exitEvents.length, 1);
  assert.equal(exitEvents[0].result.outcome, "aborted");
  assert.equal(exitEvents[0].result.reason, "quit");
  assert.equal(exitEvents[0].result.aborted, true);
  assert.equal(match.getResult()?.outcome, "aborted");
  app.dispose();
});

test("battle static boundaries: no host API, network, save, payment or private side reads", async () => {
  const pageSource = await readFile(
    path.join(ROOT, "src", "view", "pages", "battle.ts"),
    "utf8",
  );
  const coreSource = await readFile(
    path.join(ROOT, "src", "core", "battle", "index.ts"),
    "utf8",
  );
  for (const source of [pageSource, coreSource]) {
    assert.equal(source.includes("tt."), false);
    assert.equal(source.includes("wx."), false);
    assert.equal(source.includes("fetch("), false);
    assert.equal(source.includes("WebSocket"), false);
    assert.equal(source.includes("createSaveStore"), false);
    assert.equal(source.includes("requestPayment"), false);
    assert.equal(source.includes("getSideResourceState"), false);
    assert.equal(source.includes("getSideState"), false);
    assert.equal(source.includes("getSideTechState"), false);
  }
  assert.ok(pageSource.includes("buildBattleView"));
  assert.ok(coreSource.includes("BattleRecord"));
});
