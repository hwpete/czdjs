import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PREP_BADGE_MS,
  PREP_HANDOFF_FADE_MS,
  PREP_HANDOFF_FADE_REDUCED_MS,
  PREP_MAP_BACKDROP_PROFILE,
  PREP_MAP_ZOOM_MAX,
  PREP_NOTICE_BARRACKS_FULL,
  PREP_NOTICE_SWAP_CANCELLED,
  PREP_NOTICE_SWAP_HOLD,
  PREP_SWAP_REVEAL_MS,
  buildEnemyPreviewTokens,
  clampPrepMapPan,
  createPrepActionsPage,
  createPrepSession,
  openPrepActionsPage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createApp } from "../src/app/index.ts";
import { createMatch } from "../src/core/match/index.ts";
import {
  createBarracksConfig,
  createSideResourceState,
  effectiveDrawPool,
  foodUsed,
} from "../src/core/barracks/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TABLE_NAMES = [
  "barracks",
  "economy_params",
  "mode_params",
  "map",
  "characters",
  "units",
  "generals",
  "name_recipes",
  "drops_unlocks",
  "equipment",
  "formations",
  "formation_slots",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "techs",
];
const tables = {};
for (const name of TABLE_NAMES) {
  tables[name] = JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}
const config = createBarracksConfig(tables);
const FIRST_ROUND_GOLD = config.goldStart + config.goldPerRound;
const GOLD_PER_ROUND = config.goldPerRound;
const AFTER_ONE_DRAW_GOLD = FIRST_ROUND_GOLD - config.recruitDrawCostGold;
const DEFAULT_SYS = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

function emptySlots() {
  return new Array(config.barracksSlots).fill(null);
}

function stateWithSlots(slots, overrides = {}) {
  const list = emptySlots();
  for (const [index, value] of slots) {
    list[index] = value;
  }
  return {
    ...createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] }),
    barracksSlots: Object.freeze(list),
    ...overrides,
  };
}

function fixedStream(targetId) {
  let used = 0;
  let raw = 0;
  return {
    nextUint32() {
      used += 1;
      return raw;
    },
    get calls() {
      return used;
    },
    prepare(currentState) {
      const pool = effectiveDrawPool(config, currentState)
        .filter((entry) => entry.weight > 0)
        .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
      const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
      const bucket = Math.floor(0xffffffff / total);
      const index = pool.findIndex((entry) => entry.id === targetId);
      if (index < 0) throw new Error(`target ${targetId} is not in pool`);
      let cumulative = 0;
      for (let i = 0; i < index; i += 1) cumulative += pool[i].weight;
      used = 0;
      raw = 1 + bucket * cumulative;
      return this;
    },
  };
}

function createClock(start = 0) {
  let current = start;
  return {
    now: () => current,
    set(value) {
      current = value;
    },
    advance(ms) {
      current += ms;
    },
  };
}

function makeSession(options = {}) {
  const clock = options.clock ?? createClock();
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    now: clock.now,
    ...options.sessionOptions,
  });
  return { session, clock };
}

function touch(type, x, y, timestamp = 0, durationMs = 0) {
  return {
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId: 1,
    timestamp,
    durationMs,
  };
}

function createRecordingContext(texts = null) {
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform() {},
    save() {},
    restore() {
      this.globalAlpha = 1;
    },
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillText(text) {
      if (texts) texts.push(String(text));
    },
  };
  return context;
}

function renderPage(page, now = 0) {
  const viewport = computeViewport(DEFAULT_SYS);
  page.render({
    context: createRecordingContext(),
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
}

function makePage(options = {}) {
  const clock = options.clock ?? createClock();
  const { session } = options.session
    ? { session: options.session }
    : makeSession({ clock, sessionOptions: options.sessionOptions });
  const page = createPrepActionsPage({
    session,
    systemInfo: DEFAULT_SYS,
    now: clock.now,
    tables,
    selectedGeneralIds: ["gen_guanyu"],
    ...options.pageOptions,
  });
  renderPage(page, clock.now());
  return { page, session, clock };
}

function cardCenter(layout, slotIndex) {
  return {
    pageIndex: 0,
    x: layout.cardRects[slotIndex].x + 40,
    y: layout.cardRects[slotIndex].y + 40,
  };
}

test("TC-BAR-03 征兵扣 4 金抽 1 张入空槽；满员/缺金失败不扣金且不消耗随机抽样", () => {
  const { session, clock } = makeSession();
  const stream = fixedStream("char_daodun").prepare(session.getResourceState());
  const recruited = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    stream,
    now: clock.now,
  }).recruit(0);
  assert.equal(recruited.ok, true);
  assert.equal(recruited.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(recruited.goldAfter, AFTER_ONE_DRAW_GOLD);
  assert.equal(recruited.slotIndex, 0);
  assert.equal(recruited.notice.text, "征兵成功：扣 4 金，抽到「刀」入空槽");
  const done = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]]),
  });
  const freshStream = fixedStream("char_daodun");
  const freshSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]]),
    stream: freshStream,
    now: () => 0,
  });
  const state = freshSession.getResourceState();
  assert.equal(state.barracksSlots[0], "char_daodun");
  void done;

  const fullSlots = Array.from({ length: 8 }, () => "char_daodun");
  const fullStream = fixedStream("char_daodun");
  const fullSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots(fullSlots.map((id, index) => [index, id])),
    stream: fullStream,
    now: () => 0,
  });
  const fullResult = fullSession.recruit(0);
  assert.equal(fullResult.ok, false);
  assert.equal(fullResult.code, "BARRACKS_FULL");
  assert.equal(fullResult.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(fullResult.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(fullStream.calls, 0);
  assert.equal(fullResult.notice.text, PREP_NOTICE_BARRACKS_FULL);
  assert.equal(fullSession.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(
    fullSession.getResourceState().barracksSlots.filter((slot) => slot !== null).length,
    8,
  );

  const poorStream = fixedStream("char_daodun");
  const poorSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([], { gold: 2 }),
    stream: poorStream,
    now: () => 0,
  });
  const poorResult = poorSession.recruit(0);
  assert.equal(poorResult.ok, false);
  assert.equal(poorResult.code, "NOT_ENOUGH_GOLD");
  assert.equal(poorResult.goldAfter, 2);
  assert.equal(poorStream.calls, 0);
  assert.equal(poorResult.notice.text, "金币不足");
  assert.equal(poorSession.getScene(0).stateId, "SCR05-P02");
  assert.equal(poorSession.getScene(0).goldShort, true);
});

test("新抽卡标记「新」1.2s，过期回 normal；牌面不带金币额度", () => {
  const { session } = makeSession({ clock: createClock(1000) });
  const stream = fixedStream("char_daodun").prepare(session.getResourceState());
  const s = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    stream,
    now: () => 1000,
  });
  s.recruit(1000);
  const fresh = s.getScene(1000);
  assert.equal(fresh.barracks[0].state, "new");
  assert.equal(fresh.barracks[0].glyph, "刀");
  const expired = s.getScene(1000 + PREP_BADGE_MS);
  assert.equal(expired.barracks[0].state, "normal");
});

test("TC-BAR-04 / TC-BAR-13 单击兵种字/已集成武将 0 金出战并占粮；出战后槽位为空", () => {
  const unitSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]]),
    now: () => 0,
  });
  const unitResult = unitSession.clickCard(0, 0);
  assert.equal(unitResult.ok, true);
  assert.equal(unitResult.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(unitResult.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(unitResult.notice.text, "「刀」出战 · 占粮 1 · 0 金");
  const unitState = unitSession.getResourceState();
  assert.equal(unitState.barracksSlots[0], null);
  assert.equal(unitState.units.length, 1);
  assert.equal(unitState.units[0].kind, "unit");
  assert.equal(foodUsed(unitState), 1);
  const scene = unitSession.getScene(0);
  assert.equal(scene.barracks[0], null);
  assert.equal(scene.foodUsed, 1);
  assert.equal(scene.pendingEntry, 1);
  assert.equal(
    scene.tokens.some((token) => token.side === "ally"),
    false,
    "pending units are not drawn inside the battlefield window",
  );

  const generalSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[2, "gen_guanyu"]]),
    now: () => 0,
  });
  assert.equal(generalSession.getScene(0).barracks[2].state, "ready");
  assert.equal(generalSession.getScene(0).barracks[2].glyph, "关羽");
  assert.equal(generalSession.getScene(0).barracks[2].stateText, "可出战");
  const generalResult = generalSession.clickCard(2, 0);
  assert.equal(generalResult.ok, true);
  assert.equal(generalResult.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(generalResult.notice.text, "「关羽」出战 · 占粮 2 · 待入场");
  assert.equal(generalSession.getResourceState().barracksSlots[2], null);
  assert.equal(generalSession.getResourceState().units[0].kind, "general");
  assert.equal(foodUsed(generalSession.getResourceState()), 2);
});

test("TC-BAR-13 未集成武将单击只提示缺字，不扣资源不改牌面；第二字自动合成不扣金", () => {
  const incomplete = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[1, "char_guan"]]),
    now: () => 0,
  });
  const scene = incomplete.getScene(0);
  assert.equal(scene.barracks[1].state, "pending");
  assert.equal(scene.barracks[1].glyph, "关");
  assert.equal(scene.barracks[1].dimGlyph, "羽");
  assert.equal(scene.barracks[1].stateText, "缺羽 1/2");
  const result = incomplete.clickCard(1, 0);
  assert.equal(result.ok, false);
  assert.equal(result.code, "NAME_INCOMPLETE");
  assert.equal(result.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(result.notice.tone, "info");
  assert.equal(result.notice.text, "缺羽 1/2，集齐自动合成");
  assert.equal(incomplete.getResourceState().barracksSlots[1], "char_guan");
  assert.equal(incomplete.getSelectedSlot(), 1);
  assert.equal(incomplete.getScene(0).stateId, "SCR05-P03");

  const autoState = stateWithSlots([[0, "char_guan"]]);
  const stream = fixedStream("char_yu").prepare(autoState);
  const autoSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: autoState,
    stream,
    now: () => 0,
  });
  const recruitResult = autoSession.recruit(0);
  assert.equal(recruitResult.ok, true);
  assert.equal(recruitResult.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(recruitResult.goldAfter, AFTER_ONE_DRAW_GOLD);
  assert.ok(recruitResult.synthesis);
  assert.equal(recruitResult.synthesis.generalId, "gen_guanyu");
  assert.equal(recruitResult.synthesis.integratedSlotIndex, 0);
  assert.equal(autoSession.getResourceState().barracksSlots[0], "gen_guanyu");
  assert.equal(autoSession.getResourceState().barracksSlots[1], null);
  assert.equal(recruitResult.notice.text, "已合成关羽，不扣金 · 可直接单击出战");
  const fused = autoSession.getScene(0);
  assert.equal(fused.stateId, "SCR05-P17");
  assert.equal(fused.barracks[0].state, "fused");
  assert.equal(fused.barracks[0].stateText, "可出战");
  assert.equal(fused.barracks[0].glyph, "关羽");
  const ready = autoSession.getScene(PREP_BADGE_MS);
  assert.equal(ready.barracks[0].state, "ready");
  // 可直接单击已集成武将出战。
  const deployed = autoSession.clickCard(0, PREP_BADGE_MS);
  assert.equal(deployed.ok, true);
  assert.equal(autoSession.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
  assert.equal(foodUsed(autoSession.getResourceState()), 2);
});

test("TC-BAR-06 农字单击 0 金招农占屯田位；屯田位满失败不扣资源", () => {
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[3, "char_nong"]]),
    now: () => 0,
  });
  const result = session.clickCard(3, 0);
  assert.equal(result.ok, true);
  assert.equal(result.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(result.notice.text, "招农成功 · 占田位 1 · 0 金");
  const state = session.getResourceState();
  assert.equal(state.barracksSlots[3], null);
  assert.equal(state.farmSlots[0].farmerId !== null, true);
  const scene = session.getScene(0);
  assert.equal(scene.farmSlots[0].state, "tilling");
  assert.equal(scene.barracks[3], null);

  const fullFarm = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  const fullFarmSlots = fullFarm.farmSlots.map((slot, index) => ({
    farmerId: `ally_farmer_${index + 1}`,
    plantedRound: 1,
  }));
  const fullSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[3, "char_nong"]], { farmSlots: Object.freeze(fullFarmSlots) }),
    now: () => 0,
  });
  const fullResult = fullSession.clickCard(3, 0);
  assert.equal(fullResult.ok, false);
  assert.equal(fullResult.code, "FARM_SLOTS_FULL");
  assert.equal(fullResult.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(fullResult.notice.text, "屯田位已满，无法招农");
  assert.equal(fullSession.getResourceState().barracksSlots[3], "char_nong");
  assert.equal(fullSession.getScene(0).stateId, "SCR05-P06");

  const farmSlotSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[3, "char_nong"]]),
    now: () => 0,
  });
  const farmTap = farmSlotSession.clickFarmSlot(2, 0);
  assert.equal(farmTap.ok, true);
  assert.equal(farmSlotSession.getResourceState().farmSlots[2].farmerId !== null, true);
  assert.equal(farmSlotSession.getResourceState().gold, FIRST_ROUND_GOLD);
});

test("TC-BAR-08 粮不足只拦出战，提示需/余/缺与占用，不扣字/金、不消耗抽样", () => {
  const base = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  const fullFoodState = stateWithSlots([[0, "char_daodun"]], {
    foodCapacityCurrent: 24,
    units: Object.freeze([
      {
        id: "ally_unit_1",
        kind: "unit",
        refId: "unit_daodun",
        sourceCardId: "char_daodun",
        foodSlot: 24,
        status: "pending_entry",
        cell: null,
      },
    ]),
  });
  assert.equal(
    stateWithSlots([[0, "char_daodun"]], { foodCapacityCurrent: 24 }).foodCapacityCurrent,
    24,
  );
  const stream = fixedStream("char_daodun");
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: fullFoodState,
    stream,
    now: () => 0,
  });
  const scene = session.getScene(0);
  assert.equal(scene.foodUsed, 24);
  assert.equal(scene.foodCap, 24);
  assert.equal(scene.foodShort, true);
  assert.equal(scene.barracks[0].state, "food_short");
  assert.equal(scene.barracks[0].stateText, "粮不足");
  const result = session.clickCard(0, 0);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FOOD_INSUFFICIENT");
  assert.equal(result.notice.text, "粮不足：出战需 1 · 余 0 · 缺 1（占 24/24）");
  assert.equal(session.getResourceState().barracksSlots[0], "char_daodun");
  assert.equal(session.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(session.getResourceState().units.length, 1);
  assert.equal(stream.calls, 0);
  assert.equal(session.getScene(0).stateId, "SCR05-P04");

  // 缺粮不拦征兵。
  stream.prepare(session.getResourceState());
  const recruited = session.recruit(0);
  assert.equal(recruited.ok, true);
  assert.equal(session.getResourceState().units.length, 1);
  void base;
});

test("TC-BAR-07 单张置换固定 4 金可抽回同字；空槽不可置换；失败不扣金不改牌", () => {
  const stream = fixedStream("char_daodun");
  const state = stateWithSlots([[0, "char_daodun"]]);
  stream.prepare(state);
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state,
    stream,
    now: () => 0,
  });
  const begun = session.beginSwap(0, 0);
  assert.equal(begun.ok, true);
  assert.equal(begun.goldAfter, FIRST_ROUND_GOLD);
  assert.equal(session.getResourceState().gold, FIRST_ROUND_GOLD);
  const holdingScene = session.getScene(0);
  assert.equal(holdingScene.barracks[0].state, "swapping");
  assert.equal(holdingScene.barracks[0].stateText, "换字中");
  assert.equal(holdingScene.notice.text, PREP_NOTICE_SWAP_HOLD);
  const committed = session.commitSwap(0);
  assert.equal(committed.ok, true);
  assert.equal(committed.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(committed.goldAfter, AFTER_ONE_DRAW_GOLD);
  assert.equal(session.getResourceState().barracksSlots[0], "char_daodun");
  const revealing = session.getScene(0);
  assert.equal(revealing.barracks[0].state, "swapping");
  const revealed = session.getScene(PREP_SWAP_REVEAL_MS);
  assert.equal(revealed.barracks[0].state, "new");
  assert.equal(revealed.barracks[0].glyph, "刀");

  const emptySession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([]),
    now: () => 0,
  });
  const emptyResult = emptySession.beginSwap(5, 0);
  assert.equal(emptyResult.ok, false);
  assert.equal(emptyResult.code, "EMPTY_SLOT");
  assert.equal(emptySession.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(emptySession.getHistory().length, 1);
  assert.equal(emptySession.getHistory()[0].ok, false);

  const poorSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]], { gold: 3 }),
    stream: fixedStream("char_daodun"),
    now: () => 0,
  });
  const poorResult = poorSession.beginSwap(0, 0);
  assert.equal(poorResult.ok, false);
  assert.equal(poorResult.code, "NOT_ENOUGH_GOLD");
  assert.equal(poorResult.notice.text, "金币不足 · 无法换字");
  assert.equal(poorSession.getResourceState().gold, 3);
  assert.equal(poorSession.getResourceState().barracksSlots[0], "char_daodun");
});

test("置换补齐第二字自动合成不扣合成费；已确认操作不可撤销", () => {
  const state = stateWithSlots([[0, "char_guan"], [1, "char_nong"]]);
  const stream = fixedStream("char_yu").prepare(state);
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state,
    stream,
    now: () => 0,
  });
  assert.equal(session.beginSwap(1, 0).ok, true);
  const committed = session.commitSwap(0);
  assert.equal(committed.ok, true);
  assert.equal(committed.goldAfter, AFTER_ONE_DRAW_GOLD);
  assert.ok(committed.synthesis);
  assert.equal(session.getResourceState().barracksSlots[0], "gen_guanyu");
  assert.equal(session.getResourceState().barracksSlots[1], null);
  const scene = session.getScene(PREP_SWAP_REVEAL_MS);
  assert.equal(scene.barracks[0].state, "fused");
  assert.equal(scene.barracks[0].stateText, "可出战");
  // 已提交不可撤销：再次 commit 不产生第二笔操作。
  const historyBefore = session.getHistory().length;
  const again = session.commitSwap(PREP_SWAP_REVEAL_MS);
  assert.equal(again.ok, false);
  assert.equal(session.getHistory().length, historyBefore + 1);
  assert.equal(session.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
});

test("锁定后所有备战动作被拒绝且不可撤销；超时态只读", () => {
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"], [1, "char_nong"]]),
    now: () => 0,
  });
  const locked = session.lock(0);
  assert.equal(locked.ok, true);
  assert.equal(session.getLockState(), "locked");
  assert.equal(session.getResourceState().phase, "lock_wait");
  assert.equal(session.getScene(0).stateId, "SCR05-P11");
  assert.equal(session.getScene(0).phaseLabel, "备战");
  const before = session.getResourceState();
  assert.equal(session.recruit(0).code, "LOCKED");
  assert.equal(session.clickCard(0, 0).code, "LOCKED");
  assert.equal(session.beginSwap(0, 0).code, "LOCKED");
  assert.equal(session.lock(0).code, "LOCKED");
  assert.equal(session.getResourceState(), before);
  const timeoutSession = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]]),
    now: () => 0,
  });
  timeoutSession.setLockState("timeout", 0);
  assert.equal(timeoutSession.getScene(0).stateId, "SCR05-P12");
  assert.equal(timeoutSession.clickCard(0, 0).code, "LOCKED");
});

test("回合推进保留未用字牌；上回合招农下回合开始产粮", () => {
  const state = stateWithSlots([[0, "char_daodun"], [1, "char_nong"]], { round: 1 });
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state,
    now: () => 0,
  });
  assert.equal(session.clickCard(1, 0).ok, true);
  assert.equal(session.getScene(0).farmSlots[0].state, "tilling");
  const advanced = session.advanceRound(0);
  assert.equal(advanced.ok, true);
  assert.equal(session.getResourceState().round, 2);
  assert.equal(session.getResourceState().gold, FIRST_ROUND_GOLD + GOLD_PER_ROUND);
  assert.equal(session.getResourceState().barracksSlots[0], "char_daodun");
  assert.equal(session.getScene(0).farmSlots[0].state, "producing");
});

test("手势：单击=出战；400ms 分界（399ms 仍单击，400ms 长按进入换字中）松手才扣金", () => {
  // 399ms 短按：单击出战，0 金，不换字。
  const tapRun = makePage({
    sessionOptions: { state: stateWithSlots([[0, "char_daodun"]]) },
  });
  const layout1 = tapRun.page.getState().layout;
  const c1 = cardCenter(layout1, 0);
  tapRun.clock.set(0);
  tapRun.page.onInput(touch("start", c1.x, c1.y, 0));
  tapRun.clock.set(399);
  tapRun.page.onInput(touch("end", c1.x, c1.y, 399));
  tapRun.page.onInput(touch("tap", c1.x, c1.y, 399, 399));
  assert.equal(tapRun.session.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(tapRun.session.getResourceState().barracksSlots[0], null);
  assert.equal(tapRun.session.getResourceState().units.length, 1);
  assert.equal(tapRun.session.getSwapState(), null);

  // 400ms 长按：进入换字中但未扣金；松手提交扣 4 金；240ms 后出新字。
  const stream = fixedStream("char_daodun");
  const holdState = stateWithSlots([[0, "char_daodun"]]);
  stream.prepare(holdState);
  const holdRun = makePage({
    sessionOptions: { state: holdState, stream },
  });
  const layout2 = holdRun.page.getState().layout;
  const c2 = cardCenter(layout2, 0);
  holdRun.clock.set(1000);
  holdRun.page.onInput(touch("start", c2.x, c2.y, 1000));
  holdRun.clock.set(1400);
  holdRun.page.onInput(touch("longPress", c2.x, c2.y, 1400, 400));
  assert.equal(holdRun.session.getSwapState().phase, "holding");
  assert.equal(holdRun.session.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(holdRun.page.getState().scene.barracks[0].state, "swapping");
  assert.equal(holdRun.page.getState().scene.barracks[0].stateText, "换字中");
  assert.equal(holdRun.session.getHistory().at(-1).action, "swap-begin");
  holdRun.clock.set(1420);
  holdRun.page.onInput(touch("end", c2.x, c2.y, 1420));
  assert.equal(holdRun.session.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
  assert.equal(holdRun.session.getSwapState().phase, "revealing");
  assert.equal(holdRun.session.getHistory().at(-1).action, "swap-commit");
  assert.equal(holdRun.page.getState().scene.barracks[0].state, "swapping");
  holdRun.clock.set(1420 + PREP_SWAP_REVEAL_MS);
  assert.equal(holdRun.page.getState().scene.barracks[0].state, "new");
  assert.equal(holdRun.session.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
});

test("手势取消：长按中 cancel/移出/松手前取消均不扣金、不改牌、不消耗随机", () => {
  const stream = fixedStream("char_daodun");
  const state = stateWithSlots([[0, "char_daodun"]]);
  stream.prepare(state);
  const { page, session, clock } = makePage({
    sessionOptions: { state, stream },
  });
  const layout = page.getState().layout;
  const c = cardCenter(layout, 0);

  clock.set(0);
  page.onInput(touch("start", c.x, c.y, 0));
  clock.set(400);
  page.onInput(touch("longPress", c.x, c.y, 400, 400));
  assert.equal(session.getSwapState().phase, "holding");
  page.onInput(touch("cancel", c.x, c.y, 400));
  assert.equal(session.getSwapState(), null);
  assert.equal(session.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(session.getResourceState().barracksSlots[0], "char_daodun");
  assert.equal(session.getHistory().at(-1).action, "swap-cancel");
  assert.equal(session.getHistory().at(-1).ok, true);
  assert.equal(page.getState().notice.text, PREP_NOTICE_SWAP_CANCELLED);
  assert.equal(stream.calls, 0);

  // 长按后移动超过容差视为取消。
  clock.set(1000);
  page.onInput(touch("start", c.x, c.y, 1000));
  clock.set(1400);
  page.onInput(touch("longPress", c.x, c.y, 1400, 400));
  clock.set(1410);
  page.onInput(touch("move", c.x + 40, c.y, 1410));
  assert.equal(session.getSwapState(), null);
  clock.set(1420);
  page.onInput(touch("end", c.x + 40, c.y, 1420));
  assert.equal(session.getResourceState().gold, FIRST_ROUND_GOLD);
  assert.equal(session.getResourceState().barracksSlots[0], "char_daodun");
  assert.equal(stream.calls, 0);

  // 400ms 到点未收到 longPress、松手时直接判定长按换字并提交一次。
  clock.set(2000);
  page.onInput(touch("start", c.x, c.y, 2000));
  clock.set(2450);
  page.onInput(touch("end", c.x, c.y, 2450));
  assert.equal(session.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
  assert.equal(session.getHistory().at(-1).action, "swap-commit");
  assert.equal(session.getSwapState().phase, "revealing");
  assert.equal(page.getState().lastAction, "card-long-press");
});

test("页面：征兵按钮、规则弹层、翻页、锁定、返回与滑动防误触", () => {
  const events = [];
  const { page, session, clock } = makePage({
    sessionOptions: { state: stateWithSlots([[0, "char_daodun"]]) },
    pageOptions: { onAction: (event) => events.push(event) },
  });
  const layout = page.getState().layout;
  clock.set(10);
  page.onInput(touch("tap", layout.recruitButton.x + 20, layout.recruitButton.y + 20, 10));
  assert.equal(session.getResourceState().gold, AFTER_ONE_DRAW_GOLD);
  assert.equal(events.at(-1).type, "recruit");
  assert.equal(events.at(-1).source, "tap");

  page.onInput(touch("tap", layout.rulesButton.x + 20, layout.rulesButton.y + 20, 20));
  assert.equal(page.getState().rulesOpen, true);
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().rulesOpen, false);
  assert.equal(events.some((event) => event.type === "back"), false);
  page.handleBack();
  assert.equal(events.at(-1).type, "back");
  assert.equal(events.at(-1).source, "system");

  // 单页 8 格无翻页：pageIndex 恒为 0，横滑不产生 page 事件。
  page.setPageIndex(1);
  assert.equal(page.getState().pageIndex, 0);
  const beforeSwipe = page.getState().actionCount;
  const midY = layout.cardRects[0].y + 40;
  clock.set(1000);
  page.onInput(touch("start", 400, midY, 1000));
  page.onInput(touch("end", 600, midY, 1010));
  assert.equal(page.getState().pageIndex, 0);
  assert.equal(page.getState().lastPageSource, null);
  assert.equal(page.getState().actionCount, beforeSwipe);

  clock.set(2000);
  page.onInput(touch("tap", layout.lockButton.x + 20, layout.lockButton.y + 20, 2000));
  assert.equal(session.getLockState(), "locked");
  assert.equal(page.getState().locked, "locked");
  const goldBefore = session.getResourceState().gold;
  page.onInput(touch("tap", layout.recruitButton.x + 20, layout.recruitButton.y + 20, 2010));
  assert.equal(session.getResourceState().gold, goldBefore);
  page.onInput(touch("tap", layout.backRect.x + 40, layout.backRect.y + 40, 2020));
  assert.equal(events.at(-1).type, "back");
  assert.equal(events.at(-1).source, "tap");
});

test("prep actions page slides drawers out over 420ms each round entry", () => {
  const clock = createClock(1000);
  const { page } = makePage({ clock });
  assert.equal(page.getState().drawerProgress, 0);
  clock.advance(210);
  assert.ok(Math.abs(page.getState().drawerProgress - 0.5) < 1e-9);
  clock.advance(210);
  assert.equal(page.getState().drawerProgress, 1);
  clock.advance(2000);
  assert.equal(page.getState().drawerProgress, 1);

  const reducedClock = createClock(1000);
  const reduced = makePage({
    clock: reducedClock,
    pageOptions: { preferences: { reducedMotion: true } },
  });
  assert.equal(reduced.page.getState().drawerProgress, 1);
});

test("openPrepActionsPage integrates with app shell and local platform", () => {
  const platform = createLocalPlatform();
  let nextId = 1;
  const pending = new Map();
  const scheduler = {
    request(callback) {
      const id = nextId;
      nextId += 1;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
  };
  let clock = 0;
  const app = createApp({
    platform,
    scheduler,
    now: () => clock,
  });
  app.boot();
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    state: stateWithSlots([[0, "char_daodun"]]),
    now: () => clock,
  });
  const page = openPrepActionsPage(app, {
    session,
    systemInfo: DEFAULT_SYS,
    now: () => clock,
  });
  const callback = [...pending.values()][0];
  if (callback) callback();
  const layout = page.getState().layout;
  const c = cardCenter(layout, 0);
  const screenX = c.x * 0.5;
  const screenY = c.y * 0.5;
  platform.emitTouch("start", {
    changedTouches: [{ identifier: 1, screenX, screenY }],
  });
  clock = 50;
  platform.emitTouch("end", {
    changedTouches: [{ identifier: 1, screenX, screenY }],
  });
  assert.equal(session.getResourceState().barracksSlots[0], null);
  assert.equal(session.getResourceState().units.length, 1);
  assert.equal(app.getState().currentPageId, "SCR-05");
  app.dispose();
});

test("prep-actions 模块复用 core/barracks，不含平台宿主/网络/支付依赖", async () => {
  const source = await readFile(
    path.join(ROOT, "src/view/pages/prep-actions.ts"),
    "utf8",
  );
  assert.equal(/from ".*core\/barracks/.test(source), true);
  assert.equal(/from ".*platform\/douyin/.test(source), false);
  assert.equal(/\b(requestPayment|requestMidasPayment|tt\.pay|wx\.requestPayment)\b/.test(source), false);
  assert.equal(source.includes("功能暂未实现"), false);
  assert.equal(/from ".*core\/tech\//.test(source), false);
  const prepSource = await readFile(
    path.join(ROOT, "src/view/pages/prep.ts"),
    "utf8",
  );
  assert.equal(/from ".*core\/barracks/.test(prepSource), false);
});

test("F-10 prep shows enemy soldier previews in the enemy deploy zone while own pending stay hidden", () => {
  const enemyTokens = buildEnemyPreviewTokens(config, [
    {
      id: "enemy-g",
      kind: "general",
      refId: "gen_guanyu",
      sourceCardId: "",
      foodSlot: 2,
      status: "awaiting_spawn",
      cell: null,
    },
    {
      id: "enemy-u",
      kind: "unit",
      refId: "unit_daodun",
      sourceCardId: "",
      foodSlot: 1,
      status: "pending_entry",
      cell: null,
    },
  ]);
  assert.equal(enemyTokens.length, 2);
  assert.ok(enemyTokens.every((token) => token.side === "enemy"));
  assert.ok(enemyTokens.every((token) => token.row >= 2 && token.row <= 4));
  assert.equal(enemyTokens[0].kind, "general");
  assert.equal(enemyTokens[0].glyph, "关");
  assert.equal(enemyTokens[1].glyph, "刀");

  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    enemyTokens,
    now: () => 0,
  });
  const scene = session.getScene(0);
  assert.equal(scene.tokens.filter((token) => token.side === "enemy").length, 2);
  assert.equal(
    scene.tokens.some((token) => token.side === "ally"),
    false,
    "own pending units remain hidden from the battlefield window",
  );
});

test("F-10 备战地图相机：默认全景 fit、单指平移/双指缩放、双点复位且不误触", () => {
  const events = [];
  const cameras = [];
  const { page } = makePage({
    pageOptions: {
      onAction: (event) => events.push(event),
      onCameraChange: (camera) => cameras.push(camera),
    },
  });
  renderPage(page);
  let state = page.getState();
  assert.deepEqual(state.mapCamera, { zoom: 1, panX: 0, panY: 0 });
  const layout = state.layout;
  const mapCenterX = layout.fieldRect.x + layout.fieldRect.width / 2;
  const mapCenterY = layout.fieldRect.y + 200;
  const pointer = (type, x, y, timestamp, pointerId = 1, durationMs = 0) => ({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp,
    durationMs,
  });
  const actionCountBefore = events.length;

  // Dragging at panorama fit cannot reveal blank space and never emits card/button actions.
  page.onInput(pointer("start", mapCenterX, mapCenterY, 1000));
  page.onInput(pointer("move", mapCenterX + 120, mapCenterY + 80, 1010));
  page.onInput(pointer("end", mapCenterX + 120, mapCenterY + 80, 1020));
  page.onInput(pointer("tap", mapCenterX + 120, mapCenterY + 80, 1020));
  assert.deepEqual(page.getState().mapCamera, { zoom: 1, panX: 0, panY: 0 });
  assert.equal(events.length, actionCountBefore);

  // Pinch out to ~2.5x around the map; lift-off tap is suppressed.
  page.onInput(pointer("start", mapCenterX - 40, mapCenterY, 2000, 1));
  page.onInput(pointer("start", mapCenterX + 40, mapCenterY, 2001, 2));
  page.onInput(pointer("move", mapCenterX - 100, mapCenterY, 2010, 1));
  page.onInput(pointer("move", mapCenterX + 100, mapCenterY, 2011, 2));
  page.onInput(pointer("end", mapCenterX - 100, mapCenterY, 2020, 1));
  page.onInput(pointer("end", mapCenterX + 100, mapCenterY, 2020, 2));
  page.onInput(pointer("tap", mapCenterX + 100, mapCenterY, 2020));
  state = page.getState();
  assert.ok(state.mapCamera.zoom > 2);
  assert.ok(cameras.length >= 1);
  assert.equal(events.length, actionCountBefore);
  const zoomed = state.mapCamera;

  // Single-finger drag pans at zoomed scale and is clamped inside the map viewport.
  page.onInput(pointer("start", mapCenterX, mapCenterY, 3000, 1));
  page.onInput(pointer("move", mapCenterX - 80, mapCenterY - 60, 3010, 1));
  page.onInput(pointer("end", mapCenterX - 80, mapCenterY - 60, 3020, 1));
  page.onInput(pointer("tap", mapCenterX - 80, mapCenterY - 60, 3020));
  state = page.getState();
  assert.ok(
    state.mapCamera.panX !== zoomed.panX || state.mapCamera.panY !== zoomed.panY,
  );
  assert.equal(events.length, actionCountBefore);
  const moved = state.mapCamera;
  const maxPanX =
    (720 * state.layout.stageScale * moved.zoom - state.layout.fieldRect.width) / 2;
  const maxPanY =
    (960 * state.layout.stageScale * moved.zoom -
      (state.layout.fieldRect.height - 100)) /
    2;
  assert.ok(Math.abs(moved.panX) <= Math.max(0, maxPanX) + 1e-6);
  assert.ok(Math.abs(moved.panY) <= Math.max(0, maxPanY) + 1e-6);

  // Switching barracks pages keeps the camera.
  page.setPageIndex(1);
  assert.deepEqual(page.getState().mapCamera, moved);
  page.setPageIndex(0);

  // Double-tap blank map resets to panorama fit.
  page.onInput(pointer("tap", mapCenterX, mapCenterY, 4000, 1));
  page.onInput(pointer("tap", mapCenterX, mapCenterY, 4100, 1));
  assert.deepEqual(page.getState().mapCamera, { zoom: 1, panX: 0, panY: 0 });
  assert.equal(page.getState().lastAction, "camera-reset");
});

test("JYKJ-171 锁定与超时下地图拖拽/双指缩放/双击复位生效，改动作仍拒绝", () => {
  for (const lockState of ["locked", "timeout"]) {
    const events = [];
    const cameras = [];
    const { page, session } = makePage({
      sessionOptions: {
        state: stateWithSlots([[0, "char_daodun"], [1, "char_nong"]]),
      },
      pageOptions: {
        onAction: (event) => events.push(event),
        onCameraChange: (camera) => cameras.push(camera),
      },
    });
    renderPage(page);
    const layout = page.getState().layout;
    const mapCenterX = layout.fieldRect.x + layout.fieldRect.width / 2;
    const mapCenterY = layout.fieldRect.y + 200;
    const pointer = (type, x, y, timestamp, pointerId = 1, durationMs = 0) => ({
      type,
      x,
      y,
      screenX: x,
      screenY: y,
      pointerId,
      timestamp,
      durationMs,
    });

    if (lockState === "locked") {
      page.onInput(
        pointer(
          "tap",
          layout.lockButton.x + layout.lockButton.width / 2,
          layout.lockButton.y + layout.lockButton.height / 2,
          0,
        ),
      );
      assert.equal(events.at(-1)?.type, "lock");
    } else {
      session.setLockState("timeout", 0);
    }
    assert.equal(session.getLockState(), lockState);
    assert.equal(page.getState().locked, lockState);
    assert.equal(
      page.getState().scene.stateId,
      lockState === "locked" ? "SCR05-P11" : "SCR05-P12",
    );

    const blockedEventCount = events.length;
    const blockedActionCount = page.getState().actionCount;
    const lockedResource = session.getResourceState();
    const lockedGold = lockedResource.gold;
    const lockedSlots = [...lockedResource.barracksSlots];
    const lockedUnitCount = lockedResource.units.length;

    // Pinch is available while locked/timeout; the lift-off tap stays suppressed.
    page.onInput(pointer("start", mapCenterX - 40, mapCenterY, 1000, 1));
    page.onInput(pointer("start", mapCenterX + 40, mapCenterY, 1001, 2));
    page.onInput(pointer("move", mapCenterX - 100, mapCenterY, 1010, 1));
    page.onInput(pointer("move", mapCenterX + 100, mapCenterY, 1011, 2));
    page.onInput(pointer("end", mapCenterX - 100, mapCenterY, 1020, 1));
    page.onInput(pointer("end", mapCenterX + 100, mapCenterY, 1020, 2));
    page.onInput(pointer("tap", mapCenterX + 100, mapCenterY, 1020));
    const zoomed = page.getState().mapCamera;
    assert.ok(zoomed.zoom > 2);
    assert.ok(zoomed.zoom <= PREP_MAP_ZOOM_MAX);
    assert.ok(cameras.length > 0);
    assert.equal(events.length, blockedEventCount);

    // Single-finger drag pans and remains bounded by clampPrepMapPan.
    page.onInput(pointer("start", mapCenterX, mapCenterY, 2000));
    page.onInput(pointer("move", mapCenterX - 80, mapCenterY - 60, 2010));
    page.onInput(pointer("end", mapCenterX - 80, mapCenterY - 60, 2020));
    page.onInput(pointer("tap", mapCenterX - 80, mapCenterY - 60, 2020));
    const dragged = page.getState().mapCamera;
    const expectedPan = clampPrepMapPan(
      page.getState().layout,
      zoomed.zoom,
      zoomed.panX - 80,
      zoomed.panY - 60,
    );
    assert.deepEqual(
      { panX: dragged.panX, panY: dragged.panY },
      expectedPan,
    );
    assert.notDeepEqual(dragged, zoomed);
    assert.equal(events.length, blockedEventCount);

    // Double-tap blank map resets to panorama fit while locked/timeout.
    page.onInput(pointer("tap", mapCenterX, mapCenterY, 3000));
    page.onInput(pointer("tap", mapCenterX, mapCenterY, 3100));
    assert.deepEqual(page.getState().mapCamera, { zoom: 1, panX: 0, panY: 0 });
    assert.equal(page.getState().lastAction, "camera-reset");
    assert.equal(events.length, blockedEventCount);

    // Card tap/long-press, recruit and farm gestures remain blocked without actions.
    const card = layout.cardRects[0];
    const cardX = card.x + card.width / 2;
    const cardY = card.y + card.height / 2;
    page.onInput(pointer("tap", cardX, cardY, 4000));
    page.onInput(
      pointer(
        "tap",
        layout.recruitButton.x + layout.recruitButton.width / 2,
        layout.recruitButton.y + layout.recruitButton.height / 2,
        4100,
      ),
    );
    page.onInput(
      pointer(
        "tap",
        layout.farmSlotRects[0].x + layout.farmSlotRects[0].width / 2,
        layout.farmSlotRects[0].y + layout.farmSlotRects[0].height / 2,
        4200,
      ),
    );
    page.onInput(pointer("start", cardX, cardY, 4300));
    page.onInput(pointer("longPress", cardX, cardY, 4700, 1, 400));
    page.onInput(pointer("end", cardX, cardY, 4720));

    assert.equal(events.length, blockedEventCount);
    assert.equal(page.getState().actionCount, blockedActionCount);
    assert.equal(session.getSwapState(), null);
    assert.equal(session.recruit(5000).code, "LOCKED");
    assert.equal(session.clickCard(0, 5001).code, "LOCKED");
    assert.equal(session.beginSwap(0, 5003).code, "LOCKED");
    assert.equal(session.clickFarmSlot(0, 5004).code, "LOCKED");
    assert.equal(session.lock(5005).code, "LOCKED");
    assert.equal(session.getResourceState(), lockedResource);
    assert.equal(session.getResourceState().gold, lockedGold);
    assert.deepEqual(session.getResourceState().barracksSlots, lockedSlots);
    assert.equal(session.getResourceState().units.length, lockedUnitCount);
  }
});

test("JYKJ-171 规则弹层期间禁用相机，关闭后恢复且跨轮保持相机", () => {
  const cameras = [];
  const { page, session } = makePage({
    pageOptions: { onCameraChange: (camera) => cameras.push(camera) },
  });
  renderPage(page);
  const layout = page.getState().layout;
  const mapCenterX = layout.fieldRect.x + layout.fieldRect.width / 2;
  const mapCenterY = layout.fieldRect.y + 200;
  const pointer = (type, x, y, timestamp, pointerId = 1, durationMs = 0) => ({
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp,
    durationMs,
  });
  const pinchOut = (startAt) => {
    page.onInput(pointer("start", mapCenterX - 40, mapCenterY, startAt, 1));
    page.onInput(pointer("start", mapCenterX + 40, mapCenterY, startAt + 1, 2));
    page.onInput(pointer("move", mapCenterX - 100, mapCenterY, startAt + 10, 1));
    page.onInput(pointer("move", mapCenterX + 100, mapCenterY, startAt + 11, 2));
    page.onInput(pointer("end", mapCenterX - 100, mapCenterY, startAt + 20, 1));
    page.onInput(pointer("end", mapCenterX + 100, mapCenterY, startAt + 20, 2));
  };
  const drag = (startAt, dx, dy) => {
    page.onInput(pointer("start", mapCenterX, mapCenterY, startAt));
    page.onInput(pointer("move", mapCenterX + dx, mapCenterY + dy, startAt + 10));
    page.onInput(pointer("end", mapCenterX + dx, mapCenterY + dy, startAt + 20));
  };

  page.openRules();
  assert.equal(page.getState().rulesOpen, true);
  pinchOut(1000);
  drag(1100, 70, 50);
  assert.deepEqual(page.getState().mapCamera, { zoom: 1, panX: 0, panY: 0 });
  assert.equal(cameras.length, 0);

  page.closeRules();
  pinchOut(2000);
  const zoomed = page.getState().mapCamera;
  assert.ok(zoomed.zoom > 2);

  page.openRules();
  const protectedCamera = page.getState().mapCamera;
  drag(3000, -80, -60);
  pinchOut(3100);
  assert.deepEqual(page.getState().mapCamera, protectedCamera);

  page.closeRules();
  drag(4000, 80, 60);
  const resumed = page.getState().mapCamera;
  assert.notDeepEqual(resumed, protectedCamera);

  session.setLockState("locked", 5000);
  session.setLockState("none", 5100);
  assert.deepEqual(page.getState().mapCamera, resumed);

  const nextRound = makePage({
    sessionOptions: {
      state: stateWithSlots([[0, "char_daodun"]], { round: 2 }),
    },
    pageOptions: { mapCamera: resumed },
  });
  assert.equal(nextRound.page.getState().round, 2);
  assert.deepEqual(nextRound.page.getState().mapCamera, resumed);
});

test("prep render and update use the frame timestamp instead of advancing the match clock", () => {
  const match = createMatch({
    tables,
    matchSeed: 20261220,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(1000);
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    match,
    matchSide: "player",
    now: () => 5000,
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: DEFAULT_SYS,
    now: () => 5000,
    selectedGeneralIds: ["gen_guanyu"],
  });
  page.render({
    context: createRecordingContext(),
    viewport: computeViewport(DEFAULT_SYS),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 1000,
  });
  assert.equal(match.getState().clockMs, 1000);
  page.update(16, 1000);
  assert.equal(match.getState().clockMs, 1000);
});

test("F-13 locked prep background suppresses lock popup and rules modal behind SCR-07 modal", () => {
  const match = createMatch({
    tables,
    matchSeed: 20261220,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(1000);
  assert.equal(match.lock("player", 1100).ok, true);
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    match,
    matchSide: "player",
    now: () => 1100,
  });
  const page = createPrepActionsPage({
    session,
    tables,
    systemInfo: DEFAULT_SYS,
    now: () => 1100,
    selectedGeneralIds: ["gen_guanyu"],
  });
  const renderTexts = (options) => {
    const texts = [];
    page.render(
      {
        context: createRecordingContext(texts),
        viewport: computeViewport(DEFAULT_SYS),
        logicalWidth: LOGICAL_WIDTH,
        logicalHeight: LOGICAL_HEIGHT,
        now: 1100,
      },
      options,
    );
    return texts;
  };

  assert.equal(page.getState().locked, "locked");
  const lockedTexts = renderTexts();
  assert.equal(
    lockedTexts.some((text) => text.includes("锁定后不可再操作")),
    false,
    "locked prep no longer shows a separate lock popup; controls are simply disabled",
  );
  assert.ok(
    lockedTexts.includes("已锁定"),
    "locked prep shows a small 已锁定 line at the bottom",
  );
  const actionsDisabled = page.getState().locked;
  assert.equal(actionsDisabled, "locked");

  page.openRules();
  assert.ok(
    renderTexts().some((text) => text.includes("规则")),
    "normal open rules modal still draws",
  );
  const suppressedTexts = renderTexts({
    suppressLockedCover: true,
    suppressRulesModal: true,
  });
  assert.equal(
    suppressedTexts.some((text) => text.includes("规则")),
    false,
    "SCR-07 modal background must not draw the prep rules modal",
  );
});

test("F-12 enemy preview keeps surviving unit cells and only fallback pending units use deploy slots", () => {
  const tokens = buildEnemyPreviewTokens(config, [
    {
      id: "enemy-live",
      kind: "unit",
      refId: "unit_daodun",
      sourceCardId: "",
      foodSlot: 1,
      status: "on_field",
      cell: { col: 6, row: 18 },
    },
    {
      id: "enemy-new",
      kind: "unit",
      refId: "unit_daodun",
      sourceCardId: "",
      foodSlot: 1,
      status: "pending_entry",
      cell: null,
    },
  ]);
  assert.equal(tokens.length, 2);
  assert.equal(tokens[0].col, 6);
  assert.equal(tokens[0].row, 18);
  assert.ok(tokens[1].row >= 2 && tokens[1].row <= 4);
  assert.notEqual(`${tokens[1].col},${tokens[1].row}`, "6,18");
});

function createIntroHandoffRecorder() {
  const ops = [];
  const methods = {};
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
  const bump = (name) => {
    methods[name] = (methods[name] || 0) + 1;
  };
  const context = {
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get font() { return state.font; },
    set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    save() { stack.push({ ...state }); bump("save"); },
    restore() { const s = stack.pop(); if (s) Object.assign(state, s); bump("restore"); },
    translate() { bump("translate"); },
    scale() { bump("scale"); },
    fillRect() { bump("fillRect"); ops.push({ op: "fillRect", alpha: state.globalAlpha }); },
    strokeRect() { bump("strokeRect"); ops.push({ op: "strokeRect", alpha: state.globalAlpha }); },
    beginPath() { bump("beginPath"); },
    rect() { bump("rect"); },
    clip() { bump("clip"); },
    arc() { bump("arc"); },
    fill() { bump("fill"); },
    stroke() { bump("stroke"); },
    moveTo() { bump("moveTo"); },
    lineTo() { bump("lineTo"); },
    closePath() { bump("closePath"); },
    fillText(text) {
      bump("fillText");
      ops.push({ op: "fillText", text: String(text), alpha: state.globalAlpha });
    },
  };
  return { context, ops, methods };
}

test("intro handoff: first frame draws only paper+map; non-map layers fade in 240ms and drawers start together", () => {
  const clock = createClock(1000);
  const { page } = makePage({
    clock,
    pageOptions: { introHandoff: true },
  });
  page.onEnter?.();
  const renderAt = (at) => {
    clock.set(at);
    const recorder = createIntroHandoffRecorder();
    const viewport = computeViewport(DEFAULT_SYS);
    page.render({
      context: recorder.context,
      viewport,
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      now: at,
    });
    return recorder;
  };
  assert.equal(page.getState().mapCamera.zoom, 2, "round-1 handoff holds the intro end camera");
  assert.equal(page.getState().drawerProgress, 0);

  const start = renderAt(1000);
  assert.equal(start.methods.clip, 1, "first frame draws only the map backdrop");
  assert.equal(start.methods.translate ?? 0, 0);
  assert.equal(start.methods.scale ?? 0, 0);
  assert.equal(
    start.ops.filter((op) => op.op === "fillText").length,
    0,
    "first handoff frame has no HUD/wall/team text",
  );
  assert.ok(
    Object.values(start.methods).reduce((sum, value) => sum + value, 0) <=
      PREP_MAP_BACKDROP_PROFILE.expectedMethodCalls + 40,
    "first handoff frame matches the map-only budget",
  );

  const mid = renderAt(1000 + PREP_HANDOFF_FADE_MS / 2);
  const midTexts = mid.ops.filter((op) => op.op === "fillText");
  assert.ok(midTexts.length > 0, "non-map layers are present during fade-in");
  const midMinAlpha = Math.min(...midTexts.map((op) => op.alpha));
  assert.ok(midMinAlpha > 0 && midMinAlpha < 1, "non-map layers use eased handoffFade alpha");
  assert.ok((mid.methods.translate ?? 0) > 0, "drawers start sliding at handoff start");

  const end = renderAt(1000 + PREP_HANDOFF_FADE_MS);
  const endTexts = end.ops.filter((op) => op.op === "fillText");
  assert.ok(endTexts.length > 0);
  assert.equal(
    Math.max(...endTexts.map((op) => op.alpha)),
    1,
    "HUD alpha returns to 1 after 240ms",
  );
  assert.equal(page.getState().drawerProgress, PREP_HANDOFF_FADE_MS / 420);

  // After the player touches the camera, the entry-focus hold ends.
  page.resetMapCamera();
  assert.deepEqual(page.getState().mapCamera, { zoom: 1, panX: 0, panY: 0 });
});

test("intro handoff reduced_effects: alpha-only 60ms fade, drawers direct, no transforms", () => {
  const clock = createClock(2000);
  const { page } = makePage({
    clock,
    pageOptions: {
      introHandoff: true,
      preferences: { reducedMotion: true },
    },
  });
  page.onEnter?.();
  assert.equal(page.getState().mapCamera.zoom, 2, "reduced handoff keeps the static end camera");
  assert.equal(page.getState().drawerProgress, 1);
  const draw = (at) => {
    clock.set(at);
    const recorder = createIntroHandoffRecorder();
    const viewport = computeViewport(DEFAULT_SYS);
    page.render({
      context: recorder.context,
      viewport,
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      now: at,
    });
    return recorder;
  };
  const start = draw(2000);
  assert.equal(start.ops.filter((op) => op.op === "fillText").length, 0);
  assert.equal(start.methods.translate ?? 0, 0);
  assert.equal(start.methods.scale ?? 0, 0);
  const mid = draw(2000 + PREP_HANDOFF_FADE_REDUCED_MS / 2);
  const midTexts = mid.ops.filter((op) => op.op === "fillText");
  assert.ok(midTexts.length > 0);
  assert.ok(Math.min(...midTexts.map((op) => op.alpha)) < 1);
  assert.equal(mid.methods.translate ?? 0, 0, "reduced handoff never translates drawers");
  assert.equal(mid.methods.scale ?? 0, 0);
  const end = draw(2000 + PREP_HANDOFF_FADE_REDUCED_MS);
  assert.equal(
    Math.max(...end.ops.filter((op) => op.op === "fillText").map((op) => op.alpha)),
    1,
  );
});
