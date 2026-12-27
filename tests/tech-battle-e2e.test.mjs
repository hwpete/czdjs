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
  confirmTech,
  createTechConfig,
  createTechState,
} from "../src/core/tech/index.ts";
import { createAiController } from "../src/core/ai/index.ts";
import { createBarracksConfig } from "../src/core/barracks/index.ts";
import { zhexiaMap } from "../src/core/map/index.ts";
import { offsetToAxial } from "../src/core/hex/index.ts";
import {
  buildBattleUnitDetail,
  buildBattleView,
} from "../src/core/battle/index.ts";
import {
  createRecordedMatch,
  runReplay,
} from "../src/core/replay/match.ts";
import {
  buildReplaySummary,
  listReplayTechSelections,
} from "../src/core/replay/index.ts";
import {
  buildBattleDetailRows,
  computeBattleLayout,
  createBattlePage,
  drawBattle,
} from "../src/view/pages/battle.ts";
import { createTheme } from "../src/view/ui/tokens.ts";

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
const techConfig = createTechConfig(tables);
const chars = new Map(tables.characters.map((row) => [row.id, row]));

function createMatchPort(match) {
  return {
    getState: (at) => match.getState(at),
    getSideState: (side, at) => match.getSideState(side, at),
    recruit: (side, at) => match.recruit(side, at),
    deploySlot: (side, slotIndex, at) => match.deploySlot(side, slotIndex, at),
    recruitFarmer: (side, charSlot, farmSlot, at) =>
      match.recruitFarmer(side, charSlot, farmSlot, at),
    refreshSlot: (side, slotIndex, at) =>
      match.refreshSlot(side, slotIndex, at),
    confirmTech: (side, optionId, at) =>
      match.confirmTech(side, optionId, at),
    lock: (side, at) => match.lock(side, at),
  };
}

function recruitAndDeployAll(match, time) {
  for (let guard = 0; guard < 8; guard += 1) {
    const result = match.recruit("player", time);
    if (!result.ok) break;
  }
  const slots = match.getSideResourceState("player").barracksSlots;
  for (let index = 0; index < slots.length; index += 1) {
    const cardId = slots[index];
    if (!cardId) continue;
    const character = chars.get(cardId);
    if (character?.char_type === "unit") {
      match.deploySlot("player", index, time);
    }
  }
}

function playMatchToRecord(seed, options = {}) {
  const match = createMatch({
    tables,
    matchSeed: seed,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
    ...(options.aiUnitPool ? { aiUnitPool: options.aiUnitPool } : {}),
  });
  const ai = options.ai
    ? createAiController(createMatchPort(match), { tables, side: "ai" })
    : null;
  match.start(0);
  let time = 0;
  let actedRound = -1;
  let round3Confirm = null;
  let round3ConfirmAgain = null;
  const playPrep = () => {
    const state = match.getState();
    if (state.phase !== "prep" || state.round === actedRound) return;
    actedRound = state.round;
    if (options.recruitPlayer) recruitAndDeployAll(match, time);
    if (ai) ai.runTurn(time);
    if (state.techRound && state.round === 3 && options.playerPick) {
      if (options.confirmExplicit) {
        round3Confirm = match.confirmTech(
          "player",
          options.playerPick,
          time,
        );
        if (options.confirmTwice) {
          round3ConfirmAgain = match.confirmTech(
            "player",
            options.playerPick,
            time,
          );
        }
      } else {
        match.setProvisionalTech("player", options.playerPick);
      }
    }
    match.lock("player", time);
  };
  playPrep();
  const stop = options.stop ?? ((m) => m.getBattleRecord(3) !== null);
  for (let guard = 0; guard < 50000; guard += 1) {
    time += 100;
    match.update(time);
    playPrep();
    if (stop(match)) break;
  }
  return {
    match,
    ai,
    time,
    round3Confirm,
    round3ConfirmAgain,
    record: match.getBattleRecord(3),
  };
}

test("E2E match round 3: player hp_pct tech applies immediately to battle units", () => {
  const { match, record } = playMatchToRecord(7, {
    playerPick: "tech_m2_t1",
    recruitPlayer: true,
  });
  assert.ok(record, "round 3 battle record exists");
  assert.equal(record.round, 3);
  assert.ok(
    record.tech.player.some(
      (tech) =>
        tech.techId === "tech_m2_t1" &&
        tech.effectType === "hp_pct" &&
        tech.appliesTo === "tag:shield",
    ),
    "battle record carries the confirmed player tech",
  );
  const order = match
    .getOrders()
    .find(
      (entry) =>
        entry.side === "player" &&
        entry.round === 3 &&
        entry.action === "tech_confirm",
    );
  assert.ok(order, "early lock records atomic tech commit");
  assert.equal(order.payload.trigger, "lock");
  assert.equal(order.payload.optionId, "tech_m2_t1");
  const daodun = record.ticks[0].state.units.filter(
    (unit) => unit.side === "ally" && unit.refId === "unit_daodun",
  );
  assert.ok(daodun.length > 0, "player fielded daodun units");
  // base 120 hp * (1 + 12%) = 134
  for (const unit of daodun) {
    assert.equal(unit.maxHp, 134);
    assert.ok(unit.hp <= unit.maxHp);
  }
  assert.ok(
    daodun.some((unit) => unit.hp === 134),
    "newly fielded daodun starts at boosted max HP",
  );
});

test("E2E match round 3: shield tech commits once, shows quota in wall state and absorbs wall damage", () => {
  const {
    match,
    record,
    round3Confirm,
    round3ConfirmAgain,
  } = playMatchToRecord(2, {
    playerPick: "tech_d2_t1",
    confirmExplicit: true,
    confirmTwice: true,
    recruitPlayer: true,
  });
  assert.ok(
    round3Confirm?.ok && round3Confirm.result.applied,
    JSON.stringify(round3Confirm),
  );
  assert.equal(round3Confirm.result.optionId, "tech_d2_t1");
  const beforeTech = match.getSideTechState("player");
  assert.equal(beforeTech.wallShieldQuota, 500);
  assert.equal(round3ConfirmAgain.ok, true);
  assert.equal(round3ConfirmAgain.result.applied, false);
  assert.equal(round3ConfirmAgain.result.alreadyConfirmed, true);
  assert.equal(match.getSideTechState("player").wallShieldQuota, 500);
  assert.equal(
    match
      .getOrders()
      .filter(
        (entry) =>
          entry.side === "player" &&
          entry.round === 3 &&
          entry.action === "tech_confirm",
      ).length,
    1,
    "repeated confirm does not duplicate commit orders",
  );
  assert.ok(record);
  assert.ok(
    record.tech.player.some((tech) => tech.techId === "tech_d2_t1"),
  );
  const startWall = record.ticks[0].state.walls.ally;
  assert.equal(startWall.shieldQuota, 500);
  assert.equal(startWall.shieldRemaining, 500);
  let absorbedTotal = 0;
  for (const tick of record.ticks) {
    for (const hit of tick.wallHits) {
      if (hit.side !== "ally") continue;
      assert.ok(hit.absorbedByShield >= 0);
      assert.equal(
        hit.shieldAfter,
        Math.max(0, hit.shieldBefore - hit.absorbedByShield),
      );
      assert.equal(
        hit.wallHpAfter,
        Math.max(0, hit.wallHpBefore - hit.overflowDamage),
      );
      absorbedTotal += hit.absorbedByShield;
    }
  }
  const endWall = record.result.state.walls.ally;
  assert.equal(endWall.shieldQuota, 500);
  assert.equal(endWall.shieldRemaining, 500 - absorbedTotal);
});

test("E2E match round 3: gold_per_round_add tech applies to the next round income exactly once", () => {
  const match = createMatch({
    tables,
    matchSeed: 1,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(0);
  let time = 0;
  let actedRound = -1;
  let goldBeforeConfirm = null;
  let goldAfterConfirm = null;
  const playPrep = () => {
    const state = match.getState();
    if (state.phase !== "prep" || state.round === actedRound) return;
    actedRound = state.round;
    if (state.round === 3) {
      goldBeforeConfirm = match.getSideResourceState("player").gold;
      const result = match.confirmTech("player", "tech_g3_t1", time);
      assert.equal(result.ok, true);
      goldAfterConfirm = match.getSideResourceState("player").gold;
      assert.equal(goldAfterConfirm, goldBeforeConfirm, "tech costs no gold");
    }
    match.lock("player", time);
  };
  playPrep();
  for (let guard = 0; guard < 20000; guard += 1) {
    time += 100;
    match.update(time);
    const snapshot = match.getState();
    if (snapshot.phase === "prep" && snapshot.round === 4) break;
    playPrep();
  }
  const state = match.getState();
  assert.equal(state.phase, "prep");
  assert.equal(state.round, 4);
  const goldRound4 = match.getSideResourceState("player").gold;
  const baseGold = createBarracksConfig(tables).goldPerRound;
  assert.equal(goldRound4 - goldAfterConfirm, baseGold + 3);
  const techOrders = match
    .getOrders()
    .filter(
      (entry) =>
        entry.side === "player" &&
        entry.round === 3 &&
        entry.action === "tech_confirm",
    );
  assert.equal(techOrders.length, 1, "confirmed tech is not applied twice");
});

test("E2E AI tech: AI controller chooses hp_pct tech and it boosts AI battlefield units", () => {
  const { ai, record } = playMatchToRecord(99, {
    ai: true,
    aiUnitPool: ["unit_daodun"],
  });
  assert.ok(ai);
  assert.ok(record);
  const aiDecision = ai
    .getDecisionLog()
    .find(
      (entry) =>
        entry.round === 3 &&
        entry.action === "tech_confirm" &&
        entry.ok === true,
    );
  assert.ok(aiDecision, "AI confirmed a tech through the normal action port");
  assert.equal(aiDecision.optionId, "tech_m2_t1");
  assert.equal(aiDecision.rule, "tech_main_unit");
  const enemyTech = record.tech.ai.find(
    (tech) => tech.techId === "tech_m2_t1",
  );
  assert.ok(enemyTech, "AI selected tech is in the public battle record");
  assert.equal(enemyTech.name, "铁壁");
  assert.equal(enemyTech.tier, 1);
  assert.equal("effectType" in enemyTech, false);
  assert.equal("effectValue" in enemyTech, false);
  const daodun = record.ticks[0].state.units.filter(
    (unit) => unit.side === "enemy" && unit.refId === "unit_daodun",
  );
  assert.ok(daodun.length > 0, "AI fielded daodun units");
  assert.ok(
    daodun.every((unit) => unit.maxHp === 134),
    "AI hp tech boosts enemy daodun max HP from 120 to 134",
  );
});

test("combat engine: attack_pct and hp_pct tech modify unit stats from confirmed state", () => {
  const combatConfig = createCombatConfig(tables);
  const offerState = (state, techId) => {
    const row = techConfig.row(techId);
    const family = techConfig.family(row.familyId);
    const currentTier = state.selected[row.familyId]?.tier ?? 0;
    const option = Object.freeze({
      optionId: row.id,
      familyId: row.familyId,
      techId: row.id,
      name: row.name,
      direction: row.direction,
      isGeneric: row.isGeneric,
      currentTier,
      tier: row.tier,
      effectType: row.effectType,
      effectValue: row.effectValue,
      appliesTo: row.appliesTo,
      defaultWeight: family.defaultWeight,
      isDefault: true,
    });
    return {
      ...state,
      activeRound: 3,
      offer: Object.freeze({
        round: 3,
        options: Object.freeze([option]),
        defaultOptionId: option.optionId,
        poolStatus: "full",
      }),
      provisionalOptionId: null,
      confirmedOptionId: null,
      panelClosed: false,
    };
  };
  const confirmId = (state, techId) => {
    const result = confirmTech(
      techConfig,
      offerState(state, techId),
      undefined,
      "confirm",
    );
    assert.equal(result.ok, true, result.ok ? "" : result.message);
    return result.state;
  };
  const attackState = confirmId(confirmId(createTechState(), "tech_m3_t1"), "tech_m3_t2");
  const hpState = confirmId(createTechState(), "tech_m2_t1");
  const cell = offsetToAxial(10, 22);
  const engine = new CombatEngine(combatConfig, {
    sides: {
      ally: {
        techState: attackState,
        units: [
          {
            id: "spear",
            side: "ally",
            kind: "unit",
            refId: "unit_changqiang",
            confirmSeq: 1,
            cell: { q: cell.q, r: cell.r },
          },
        ],
      },
      enemy: {
        techState: hpState,
        units: [
          {
            id: "shield",
            side: "enemy",
            kind: "unit",
            refId: "unit_daodun",
            confirmSeq: 1,
            cell: { q: offsetToAxial(10, 8).q, r: offsetToAxial(10, 8).r },
          },
        ],
      },
    },
  });
  const state = engine.getState();
  const spear = state.units.find((unit) => unit.id === "spear");
  const shield = state.units.find((unit) => unit.id === "shield");
  assert.equal(spear.attack, 13, "长枪兵 12 * 1.14 = 13.68 -> 13");
  assert.equal(shield.maxHp, 134, "刀盾兵 120 * 1.12 = 134.4 -> 134");
  assert.equal(shield.hp, 134);
});

test("replay summary includes selected tech and replays identically", () => {
  const configVersion = "2.0.2";
  const configDigest = "a".repeat(64);
  const match = createRecordedMatch({
    tables,
    matchSeed: 3,
    configVersion,
    configDigest,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(0);
  let time = 0;
  let actedRound = -1;
  const playPrep = () => {
    const state = match.getState();
    if (state.phase !== "prep" || state.round === actedRound) return;
    actedRound = state.round;
    if (state.techRound && state.round === 3) {
      const offer = match.getSideState("player").techOffer;
      assert.ok(offer);
      match.setProvisionalTech("player", offer.options[0].optionId);
    }
    match.lock("player", time);
  };
  playPrep();
  for (let guard = 0; guard < 50000; guard += 1) {
    if (match.getResult() !== null) break;
    time += 100;
    match.update(time);
    playPrep();
  }
  assert.ok(match.getResult(), "recorded match settles");
  const replay = match.buildReplay();
  const summary = buildReplaySummary(replay);
  assert.ok(summary.techSelections.length >= 2, "both sides' round 3 tech captured");
  assert.ok(
    summary.techSelections.some(
      (entry) =>
        entry.side === "player" &&
        entry.round === 3 &&
        entry.optionId.startsWith("tech_"),
    ),
  );
  assert.ok(
    summary.techSelections.some(
      (entry) => entry.side === "ai" && entry.round === 3,
    ),
  );
  assert.deepEqual(summary.techSelections, listReplayTechSelections(replay));
  const environment = match.getReplayEnvironment();
  const first = runReplay(replay, { tables, environment });
  const second = runReplay(replay, { tables, environment });
  assert.equal(first.ok, true, first.ok ? "" : first.message);
  assert.equal(second.ok, true, second.ok ? "" : second.message);
  if (!first.ok || !second.ok) return;
  assert.deepEqual(first.value.rounds, second.value.rounds);
  assert.equal(first.value.resultDigest, second.value.resultDigest);
  const rerun = runReplay(replay, { tables, environment });
  assert.equal(rerun.ok, true);
});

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
    rect(...args) {
      push("rect", args);
    },
    clip() {
      push("clip", []);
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
  return {
    context,
    texts() {
      return ops
        .filter((entry) => entry.op === "fillText")
        .map((entry) => entry.args[0]);
    },
  };
}

function createStubController(match, record) {
  const snapshot = match.getState();
  return {
    getConfig: () => match.getConfig(),
    update: () => snapshot,
    getState: () => snapshot,
    getBattleRecord: (round) =>
      round === undefined || round === record.round ? record : null,
    abort: () => ({ ok: false, action: "abort", code: "WRONG_PHASE", message: "stub" }),
    getSideState: () => {
      throw new Error("battle page must not read private side state");
    },
    getSideResourceState: () => {
      throw new Error("battle page must not read private resources");
    },
    getSideTechState: () => {
      throw new Error("battle page must not read private tech state");
    },
    getRevealSummary: () => null,
    getOrders: () => [],
    getResult: () => null,
  };
}

function pageFrame(context, now) {
  return {
    context,
    viewport: {
      logicalWidth: 750,
      logicalHeight: 1334,
      screenWidth: 750,
      screenHeight: 1334,
      pixelRatio: 2,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      backingWidth: 1500,
      backingHeight: 2668,
    },
    logicalWidth: 750,
    logicalHeight: 960,
    now,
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

test("battle page: tech chip opens read-only overlay with ally full list and enemy public names only", () => {
  const { match, record } = playMatchToRecord(7, {
    playerPick: "tech_m2_t1",
    recruitPlayer: true,
  });
  assert.ok(record);
  const controller = createStubController(match, record);
  let clock = record.startedAt + 100;
  const page = createBattlePage({
    controller,
    tables,
    now: () => clock,
    round: 3,
  });
  page.onEnter?.();
  let state = page.getState();
  assert.equal(state.techCount, 1);
  assert.equal(state.layout.techChipText, "已选科技 1");
  assert.equal(state.techViews.length, 1);
  assert.equal(state.techViews[0].name, "铁壁");
  assert.equal(state.techViews[0].effectText, "生命 +12%");
  assert.ok(state.enemyTechs.length >= 1);
  assert.equal("effectText" in state.enemyTechs[0], false);
  assert.equal("appliesTo" in state.enemyTechs[0], false);

  const theme = createTheme();
  const baseRender = createRecordingContext();
  page.render(pageFrame(baseRender.context, clock));
  const baseTexts = baseRender.texts();
  assert.ok(baseTexts.some((text) => text.includes("已选科技 1")));

  state = page.getState();
  const chip = centerOf(state.layout.techChipRect);
  assert.equal(page.onInput?.(tapInput(chip.x, chip.y, "tap", clock)), true);
  clock += 200;
  page.update?.(200, clock);
  state = page.getState();
  assert.equal(state.techOverlayOpen, true);
  assert.equal(state.lastAction, "tech-overlay-open");
  assert.equal(state.zoom, 2, "opening tech list does not change zoom");
  assert.equal(state.selectedUnitId, null);
  assert.ok(state.elapsedMs > 100, "battle timer keeps advancing while list is open");

  const overlayRender = createRecordingContext();
  page.render(pageFrame(overlayRender.context, clock));
  const overlayTexts = overlayRender.texts();
  for (const expected of [
    "已选科技",
    "己方 · 1 项",
    "铁壁",
    "生命 +12%",
    "适用对象：盾兵",
    "敌方 ·",
    "仅显示已选名称",
    "只读查看 · 关闭返回战斗",
    "关闭",
  ]) {
    assert.ok(
      overlayTexts.some((text) => text.includes(expected)),
      `missing overlay text: ${expected}`,
    );
  }
  const enemy = state.enemyTechs[0];
  assert.ok(
    overlayTexts.some((text) => text.includes(`${enemy.name} ${enemy.tierText}`)),
  );
  for (const line of state.techOverlay.enemyLines) {
    assert.equal(line.text.includes("+"), false, "enemy effects are not leaked");
  }

  // Tap on the overlay card itself is swallowed: no close, no unit select, no zoom.
  const cardPoint = centerOf(state.techOverlay.cardRect);
  page.onInput?.(tapInput(cardPoint.x, cardPoint.y, "tap", clock));
  state = page.getState();
  assert.equal(state.techOverlayOpen, true);
  assert.equal(state.selectedUnitId, null);

  const tickBeforeClose = state.tick;
  const closeButton = centerOf(state.techOverlay.closeButton);
  page.onInput?.(tapInput(closeButton.x, closeButton.y, "tap", clock));
  state = page.getState();
  assert.equal(state.techOverlayOpen, false);
  assert.ok(state.lastAction?.startsWith("tech-overlay-close"));
  assert.ok(state.tick >= tickBeforeClose);

  // System back closes the overlay without leaving the battle.
  let backEvents = 0;
  const page2 = createBattlePage({
    controller,
    tables,
    now: () => clock,
    round: 3,
    onBack: () => {
      backEvents += 1;
    },
  });
  page2.onEnter?.();
  const chip2 = centerOf(page2.getState().layout.techChipRect);
  page2.onInput?.(tapInput(chip2.x, chip2.y, "tap", clock));
  assert.equal(page2.getState().techOverlayOpen, true);
  assert.equal(page2.handleBack?.(), true);
  assert.equal(page2.getState().techOverlayOpen, false);
  assert.equal(backEvents, 0);
  void theme;
});

test("battle page: wall band shows shield remaining/quota and unit detail lists ally tech source", () => {
  const { record } = playMatchToRecord(2, {
    playerPick: "tech_d2_t1",
    confirmExplicit: true,
    recruitPlayer: true,
  });
  assert.ok(record);
  const view = buildBattleView(record, tables, { elapsedMs: 0 });
  assert.equal(view.walls.ally.shieldQuota, 500);
  assert.equal(view.walls.ally.shieldRemaining, 500);
  const theme = createTheme();
  const layout = computeBattleLayout(
    theme,
    {
      stateId: "SCR08-B01",
      chipText: "第 3/12 回合 · 战斗",
      timerText: "9.9s",
      zoom: 1,
      techCount: record.tech.player.length,
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const rendered = createRecordingContext();
  drawBattle(rendered.context, theme, layout, view, { elapsedMs: 0 });
  const texts = rendered.texts();
  assert.ok(
    texts.some((text) => text.includes("护盾 500/500")),
    "ally wall band displays shield remaining/quota",
  );
  assert.ok(texts.some((text) => text.includes("已选科技 1")));

  const hpRecord = playMatchToRecord(7, {
    playerPick: "tech_m2_t1",
    recruitPlayer: true,
  }).record;
  assert.ok(hpRecord);
  const hpView = buildBattleView(hpRecord, tables, { elapsedMs: 0 });
  const daodun = hpView.tokens.find(
    (token) => token.side === "ally" && token.refId === "unit_daodun",
  );
  assert.ok(daodun);
  const detail = buildBattleUnitDetail(
    hpView,
    daodun.id,
    tables,
    hpRecord.tech.player,
  );
  assert.ok(detail);
  assert.equal(detail.techBonuses.length, 1);
  assert.equal(detail.techBonuses[0].name, "铁壁");
  assert.equal(detail.techBonuses[0].effectText, "生命 +12%");
  const rows = buildBattleDetailRows(detail);
  const techRow = rows.find((row) => row.label === "科技");
  assert.ok(techRow);
  assert.ok(techRow.value.includes("铁壁 1阶 生命 +12%"));

  const enemy = hpView.tokens.find((token) => token.side === "enemy");
  if (enemy) {
    const enemyDetail = buildBattleUnitDetail(
      hpView,
      enemy.id,
      tables,
      hpRecord.tech.player,
    );
    assert.ok(enemyDetail);
    assert.equal(
      enemyDetail.techBonuses.length,
      0,
      "enemy detail does not inherit ally tech bonuses",
    );
  }
  void techConfig;
});
