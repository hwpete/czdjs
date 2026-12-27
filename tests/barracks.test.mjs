import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BarracksConfigError,
  activeGeneralCount,
  advanceRound,
  applyDeaths,
  applyFarmSlotAdd,
  applyFarmYieldAdd,
  applyFoodCapAdd,
  computePityTrigger,
  createBarracksConfig,
  createSideResourceState,
  deployGeneralFromSlot,
  deployUnitFromSlot,
  effectiveDrawPool,
  foodRemaining,
  foodUsed,
  generalSpawnCells,
  isGeneralPresent,
  performSlotAction,
  recruitDraw,
  recruitFarmer,
  refreshSlot,
  setPhase,
  spawnPendingGenerals,
  toReplayBarracks,
} from "../src/core/barracks/index.ts";
import {
  DROP_FIXED_SCALE,
  createDropWeightModel,
  normalizeDropWeights,
} from "../src/core/drops/index.ts";
import { MatchRandomStreams } from "../src/core/rng/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function readTable(name) {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", `${name}.json`),
      "utf8",
    ),
  );
}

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
];

const tables = {};
for (const name of TABLE_NAMES) {
  tables[name] = await readTable(name);
}

const config = createBarracksConfig(tables);
const FIRST_ROUND_GOLD = config.goldStart + config.goldPerRound;
const GOLD_PER_ROUND = config.goldPerRound;
const ALL_GENERALS = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"];

function emptySlots() {
  return new Array(config.barracksSlots).fill(null);
}

function stateWith(overrides = {}) {
  const base = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  return { ...base, ...overrides };
}

function withSlots(slots, overrides = {}) {
  const list = emptySlots();
  for (const [index, value] of slots) {
    list[index] = value;
  }
  return stateWith({ barracksSlots: Object.freeze(list), ...overrides });
}

function fixedStream(targetId) {
  let used = 0;
  let raw = 0;
  return {
    nextUint32() {
      if (used > 0) {
        throw new Error("fixed stream consumed more than once");
      }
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
      if (index < 0) {
        throw new Error(`target ${targetId} is not in the current pool`);
      }
      let cumulative = 0;
      for (let i = 0; i < index; i += 1) cumulative += pool[i].weight;
      used = 0;
      raw = 1 + bucket * cumulative;
      return this;
    },
  };
}

function drawFixed(currentState, targetId) {
  const stream = fixedStream(targetId).prepare(currentState);
  return recruitDraw(currentState, config, stream);
}

function realDrawStream(seed = 20261219) {
  return new MatchRandomStreams(seed).draw("player");
}

test("TC-BAR-01 / TC-BAR-09 兵营固定 8 格、唯一持字区、无扩槽与库存字段", () => {
  const state = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  assert.equal(config.barracksSlots, 8);
  assert.equal(state.barracksSlots.length, 8);
  assert.equal(state.barracksSlots.every((slot) => slot === null), true);
  assert.equal(state.farmSlots.length, 4);
  const serialized = JSON.stringify(state);
  assert.equal(/candidate_slots|candidateSlots|inventory|inventorySlots/.test(serialized), false);
  assert.equal(Object.prototype.hasOwnProperty.call(state, "candidateSlots"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(state, "inventory"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(state, "inventorySlots"), false);
  const afterFarmTech = applyFarmSlotAdd(state, 3, config);
  assert.equal(afterFarmTech.farmSlots.length, 7);
  assert.equal(afterFarmTech.barracksSlots.length, 8);
  const cap = applyFarmSlotAdd(afterFarmTech, 5, config);
  assert.equal(cap.farmSlots.length, 7);
});

test("config refuses double cost fields and non-baseline weights", () => {
  const badCost = {
    ...tables,
    characters: tables.characters.map((row) =>
      row.id === "char_daodun" ? { ...row, cost_gold: 4 } : row,
    ),
  };
  assert.throws(() => createBarracksConfig(badCost), BarracksConfigError);
  const badWeight = {
    ...tables,
    barracks: tables.barracks.map((row) =>
      row.key === "char_weight_unit" ? { ...row, value: 12 } : row,
    ),
  };
  assert.throws(() => createBarracksConfig(badWeight), BarracksConfigError);
});

test("TC-BAR-02 / TC-BAR-05 回合开始不自动补字、未用字跨回合原槽保留、金币按轮发放", () => {
  let state = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  assert.equal(state.gold, FIRST_ROUND_GOLD);
  state = drawFixed(state, "char_daodun").state;
  assert.equal(state.barracksSlots[0], "char_daodun");
  const slotsBefore = [...state.barracksSlots];
  const round2 = advanceRound(state, config);
  assert.equal(round2.state.round, 2);
  assert.equal(round2.goldGained, GOLD_PER_ROUND);
  assert.equal(round2.state.gold, state.gold + GOLD_PER_ROUND);
  assert.deepEqual([...round2.state.barracksSlots], slotsBefore);
  assert.equal(round2.state.barracksSlots[0], "char_daodun");
  let totalState = round2.state;
  for (let round = 2; round < 10; round += 1) {
    totalState = advanceRound(totalState, config).state;
  }
  assert.equal(totalState.round, 10);
  assert.equal(totalState.gold, FIRST_ROUND_GOLD - 4 + 9 * GOLD_PER_ROUND);
  let untouched = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  for (let round = 1; round < 10; round += 1) {
    untouched = advanceRound(untouched, config).state;
  }
  assert.equal(untouched.gold, config.goldStart + 10 * config.goldPerRound);
  const deploy = performSlotAction(totalState, config, 0);
  assert.equal(deploy.ok, true);
  assert.equal(deploy.action, "deploy_unit");
});

test("D-05 经济基线：首轮 24 金恰好征兵 6 次，第 7 次缺金失败且不消耗随机；下轮发 16 金", () => {
  assert.equal(config.goldStart, 8);
  assert.equal(config.goldPerRound, 16);
  assert.equal(FIRST_ROUND_GOLD, 24);
  assert.equal(config.goldStart + 10 * config.goldPerRound, 168);
  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  assert.equal(state.gold, 24);
  for (let count = 0; count < 6; count += 1) {
    const drawn = drawFixed(state, "char_daodun");
    assert.equal(drawn.ok, true, `first-round draw ${count + 1}`);
    state = drawn.state;
  }
  assert.equal(state.gold, 0);
  const stream = realDrawStream();
  const drawsBefore = stream.snapshot().draws;
  const seventh = recruitDraw(state, config, stream);
  assert.equal(seventh.ok, false);
  assert.equal(seventh.code, "NOT_ENOUGH_GOLD");
  assert.equal(seventh.details.required, 4);
  assert.equal(stream.snapshot().draws, drawsBefore);
  assert.equal(state.gold, 0);
  const nextRound = advanceRound(state, config);
  assert.equal(nextRound.round, 2);
  assert.equal(nextRound.goldGained, 16);
  assert.equal(nextRound.state.gold, 16);
});

test("TC-BAR-03 征兵扣 4 金抽 1 张入空槽；兵营满失败不扣金不消耗随机", () => {
  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
    gold: 80,
  });
  const first = drawFixed(state, "char_daodun");
  assert.equal(first.ok, true);
  assert.equal(first.goldBefore, 80);
  assert.equal(first.goldAfter, 76);
  assert.equal(first.entry.slotIndex, 0);
  assert.equal(first.entry.charId, "char_daodun");
  assert.equal(first.synthesis, null);
  state = first.state;
  for (let count = 1; count < 8; count += 1) {
    const result = drawFixed(state, "char_daodun");
    assert.equal(result.ok, true, `draw ${count}`);
    assert.equal(result.entry.slotIndex, count);
    state = result.state;
  }
  assert.equal(state.barracksSlots.every((slot) => slot !== null), true);
  assert.equal(state.gold, 80 - 8 * 4);
  const stream = realDrawStream();
  const drawsBefore = stream.snapshot().draws;
  const stateBefore = state;
  const blocked = recruitDraw(state, config, stream);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "BARRACKS_FULL");
  assert.equal(state.gold, stateBefore.gold);
  assert.equal(stream.snapshot().draws, drawsBefore);
  assert.deepEqual(state, stateBefore);
});

test("TC-BAR-04 兵种字出战 0 金、占粮并进入入场队列；阵亡释放占用不回退容量；无人数硬上限", () => {
  let state = withSlots([
    [0, "char_daodun"],
    [1, "char_gongbing"],
  ]);
  const goldBefore = state.gold;
  const deployOne = deployUnitFromSlot(state, config, 0);
  assert.equal(deployOne.ok, true);
  assert.equal(deployOne.foodSlot, 1);
  assert.equal(deployOne.state.gold, goldBefore);
  assert.equal(deployOne.entity.kind, "unit");
  assert.equal(deployOne.entity.refId, "unit_daodun");
  assert.equal(deployOne.entity.status, "pending_entry");
  assert.equal(deployOne.state.barracksSlots[0], null);
  assert.equal(foodUsed(deployOne.state), 1);
  assert.equal(foodRemaining(deployOne.state), 23);

  const deployTwo = deployUnitFromSlot(deployOne.state, config, 1);
  assert.equal(deployTwo.ok, true);
  assert.equal(foodUsed(deployTwo.state), 2);
  const stillCard = {
    ...deployTwo.state,
    barracksSlots: Object.freeze([
      "char_daodun",
      ...deployTwo.state.barracksSlots.slice(1),
    ]),
  };
  const insufficient = deployUnitFromSlot(
    { ...stillCard, foodCapacityCurrent: 2 },
    config,
    0,
  );
  assert.equal(insufficient.ok, false);
  assert.equal(insufficient.code, "FOOD_INSUFFICIENT");
  assert.equal(foodUsed(stillCard), 2);
  assert.equal(stillCard.barracksSlots[0], "char_daodun");
  assert.equal(stillCard.gold, deployTwo.state.gold);

  const dead = applyDeaths(deployTwo.state, [deployOne.entity.id, deployTwo.entity.id]);
  assert.equal(dead.removed.length, 2);
  assert.equal(foodUsed(dead.state), 0);
  assert.equal(dead.state.foodCapacityCurrent, 24);
  assert.equal(dead.state.foodCap, 60);

  const manyChars = emptySlots();
  for (let index = 0; index < 8; index += 1) manyChars[index] = "char_daodun";
  let manyState = stateWith({ barracksSlots: Object.freeze(manyChars) });
  const ids = [];
  for (let index = 0; index < 8; index += 1) {
    const result = deployUnitFromSlot(manyState, config, index);
    assert.equal(result.ok, true, `deploy ${index}`);
    ids.push(result.entity.id);
    manyState = result.state;
  }
  assert.equal(activeGeneralCount(manyState), 0);
  assert.equal(manyState.units.length, 8);
  assert.equal(foodUsed(manyState), 8);
  assert.equal(new Set(ids).size, 8);
});

test("TC-BAR-06 / TC-BAR-13 核心：农字 0 金招农；未集成单击仅缺字；第二字自动合成；已集成 0 金出战占粮 2", () => {
  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  let gold = state.gold;
  const farmDrawn = drawFixed(state, "char_nong");
  assert.equal(farmDrawn.ok, true);
  state = farmDrawn.state;
  gold -= 4;
  const farmer = performSlotAction(state, config, 0);
  assert.equal(farmer.ok, true);
  assert.equal(farmer.action, "recruit_farmer");
  assert.equal(farmer.state.gold, gold);
  assert.equal(farmer.state.barracksSlots[0], null);
  assert.equal(farmer.state.farmSlots[0].farmerId, farmer.farmerId);
  assert.equal(farmer.state.farmSlots[0].plantedRound, 1);
  assert.equal(farmer.state.units.length, 0);
  assert.equal(foodUsed(farmer.state), 0);
  state = farmer.state;

  const firstChar = drawFixed(state, "char_guan");
  assert.equal(firstChar.ok, true);
  state = firstChar.state;
  gold -= 4;
  assert.equal(state.barracksSlots[0], "char_guan");
  const incomplete = performSlotAction(state, config, 0);
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.code, "NAME_INCOMPLETE");
  assert.deepEqual(incomplete.details.missingCharIds, ["char_yu"]);
  assert.equal(state.barracksSlots[0], "char_guan");
  assert.equal(state.gold, gold);

  const secondChar = drawFixed(state, "char_yu");
  assert.equal(secondChar.ok, true);
  state = secondChar.state;
  gold -= 4;
  assert.equal(secondChar.synthesis.generalId, "gen_guanyu");
  assert.equal(secondChar.synthesis.integratedSlotIndex, 0);
  assert.equal(state.barracksSlots[0], "gen_guanyu");
  assert.equal(state.barracksSlots[1], null);
  assert.equal(state.gold, gold);

  const deployed = performSlotAction(state, config, 0);
  assert.equal(deployed.ok, true);
  assert.equal(deployed.action, "deploy_general");
  assert.equal(deployed.state.gold, gold);
  assert.equal(deployed.foodSlot, 2);
  assert.equal(foodUsed(deployed.state), 2);
  assert.equal(deployed.state.barracksSlots[0], null);
  assert.equal(deployed.entity.kind, "general");
  assert.equal(deployed.entity.refId, "gen_guanyu");
  assert.equal(deployed.entity.status, "awaiting_spawn");
  assert.equal(activeGeneralCount(deployed.state), 1);
  assert.equal(isGeneralPresent(deployed.state, "gen_guanyu"), true);
});

test("TC-BAR-06 同字取最小槽 ID：重复姓名字保留多余字，合成消耗最小槽", () => {
  let state = withSlots([
    [0, "char_guan"],
    [2, "char_guan"],
  ]);
  const drawn = drawFixed(state, "char_yu");
  assert.equal(drawn.ok, true);
  assert.equal(drawn.entry.slotIndex, 1);
  assert.equal(drawn.synthesis.generalId, "gen_guanyu");
  assert.deepEqual(
    drawn.synthesis.consumedSlots.map((item) => item.slotIndex),
    [0, 1],
  );
  state = drawn.state;
  assert.equal(state.barracksSlots[0], "gen_guanyu");
  assert.equal(state.barracksSlots[1], null);
  assert.equal(state.barracksSlots[2], "char_guan");
  const leftover = performSlotAction(state, config, 2);
  assert.equal(leftover.ok, false);
  assert.equal(leftover.code, "NAME_INCOMPLETE");
});

test("TC-BAR-07 单张置换固定 4 金、可抽回同字、空槽不可置换、不提供丢弃", () => {
  let state = withSlots([[0, "char_daodun"]]);
  const stream = fixedStream("char_daodun").prepare(state);
  const refreshed = refreshSlot(state, config, stream, 0);
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.goldBefore, FIRST_ROUND_GOLD);
  assert.equal(refreshed.goldAfter, FIRST_ROUND_GOLD - config.refreshCostGold);
  assert.equal(refreshed.entry.charId, "char_daodun");
  assert.equal(refreshed.state.barracksSlots[0], "char_daodun");
  state = refreshed.state;
  const empty = refreshSlot(state, config, realDrawStream(), 1);
  assert.equal(empty.ok, false);
  assert.equal(empty.code, "EMPTY_SLOT");
  const openCtx = { ...state, gold: 3 };
  const stream2 = realDrawStream();
  const before = stream2.snapshot().draws;
  const noGold = refreshSlot(openCtx, config, stream2, 0);
  assert.equal(noGold.ok, false);
  assert.equal(noGold.code, "NOT_ENOUGH_GOLD");
  assert.equal(stream2.snapshot().draws, before);
  assert.equal(openCtx.gold, 3);
  assert.equal(openCtx.barracksSlots[0], "char_daodun");
  assert.equal(Object.prototype.hasOwnProperty.call(config, "discard"), false);
});

test("TC-BAR-08 失败回滚且不消耗随机：缺金/满营/空槽/粮不足/田位满/缺字/容量满", () => {
  const base = withSlots([[0, "char_daodun"]]);
  const stream = realDrawStream();
  const draws = stream.snapshot().draws;
  const poor = { ...base, gold: 3 };
  const poorResult = recruitDraw(poor, config, stream);
  assert.equal(poorResult.ok, false);
  assert.equal(poorResult.code, "NOT_ENOUGH_GOLD");
  assert.equal(stream.snapshot().draws, draws);
  assert.deepEqual(poor, { ...base, gold: 3 });

  const full = withSlots(
    Array.from({ length: 8 }, (_, index) => [index, "char_daodun"]),
    { gold: 100 },
  );
  const fullStream = realDrawStream();
  const fullDraws = fullStream.snapshot().draws;
  const fullResult = recruitDraw(full, config, fullStream);
  assert.equal(fullResult.ok, false);
  assert.equal(fullResult.code, "BARRACKS_FULL");
  assert.equal(fullStream.snapshot().draws, fullDraws);
  assert.equal(full.barracksSlots[0], "char_daodun");
  assert.equal(full.gold, 100);

  const noFood = { ...base, foodCapacityCurrent: 0 };
  const foodResult = deployUnitFromSlot(noFood, config, 0);
  assert.equal(foodResult.ok, false);
  assert.equal(foodResult.code, "FOOD_INSUFFICIENT");
  assert.equal(noFood.barracksSlots[0], "char_daodun");
  assert.equal(noFood.gold, FIRST_ROUND_GOLD);

  const locked = setPhase(base, "lock_wait");
  const lockStream = realDrawStream();
  const lockDraws = lockStream.snapshot().draws;
  const lockedResult = recruitDraw(locked, config, lockStream);
  assert.equal(lockedResult.ok, false);
  assert.equal(lockedResult.code, "INVALID_PHASE");
  assert.equal(lockStream.snapshot().draws, lockDraws);
  assert.deepEqual(locked.barracksSlots, base.barracksSlots);

  const farmFull = withSlots([[0, "char_nong"]], {
    farmSlots: Object.freeze(
      Array.from({ length: 4 }, (_, index) => ({
        farmerId: `ally_farmer_${index + 1}`,
        plantedRound: 1,
      })),
    ),
  });
  const farmFullResult = recruitFarmer(farmFull, config, 0);
  assert.equal(farmFullResult.ok, false);
  assert.equal(farmFullResult.code, "FARM_SLOTS_FULL");
  assert.equal(farmFull.barracksSlots[0], "char_nong");

  const forceCard = withSlots([[0, "gen_guanyu"]]);
  const threeActive = {
    ...forceCard,
    units: Object.freeze([
      { id: "ally_general_1", kind: "general", refId: "gen_guanyu", sourceCardId: "gen_guanyu", foodSlot: 2, status: "on_field", cell: null },
      { id: "ally_general_2", kind: "general", refId: "gen_guanyu", sourceCardId: "gen_guanyu", foodSlot: 2, status: "on_field", cell: null },
      { id: "ally_general_3", kind: "general", refId: "gen_guanyu", sourceCardId: "gen_guanyu", foodSlot: 2, status: "on_field", cell: null },
    ]),
  };
  const capCard = withSlots([[0, "gen_zhangfei"]], {
    units: threeActive.units,
    selectedGenerals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
  });
  const capResult = deployGeneralFromSlot(capCard, config, 0);
  assert.equal(capResult.ok, false);
  assert.equal(capResult.code, "GENERAL_CAPACITY_FULL");
  assert.equal(capCard.barracksSlots[0], "gen_zhangfei");
});

test("TC-BAR-10 同名已在场/排队不可再召；阵亡后姓名重新入池；容量满不扣配方/金币", () => {
  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  state = drawFixed(state, "char_guan").state;
  state = drawFixed(state, "char_yu").state;
  assert.equal(state.barracksSlots[0], "gen_guanyu");
  const deployed = performSlotAction(state, config, 0);
  assert.equal(deployed.ok, true);
  state = deployed.state;
  const pool = effectiveDrawPool(config, state);
  assert.equal(pool.some((entry) => entry.id === "char_guan"), false);
  assert.equal(pool.some((entry) => entry.id === "char_yu"), false);

  const duplicateState = withSlots([[0, "gen_guanyu"]], {
    units: state.units,
  });
  const duplicate = deployGeneralFromSlot(duplicateState, config, 0);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.code, "DUPLICATE_GENERAL");
  assert.equal(duplicateState.barracksSlots[0], "gen_guanyu");

  const dead = applyDeaths(state, [deployed.entity.id]);
  assert.equal(dead.removed.length, 1);
  assert.equal(foodUsed(dead.state), 0);
  assert.equal(dead.state.foodCapacityCurrent, 24);
  const restoredPool = effectiveDrawPool(config, dead.state);
  assert.equal(restoredPool.some((entry) => entry.id === "char_guan"), true);
  assert.equal(restoredPool.some((entry) => entry.id === "char_yu"), true);
  const redraw = drawFixed(dead.state, "char_guan");
  assert.equal(redraw.ok, true);
  assert.equal(redraw.entry.charId, "char_guan");
});

test("TC-BAR-11 持字状态只含 barracks_slots；同 seed/orders 抽字与召将可复现", () => {
  const run = (seed) => {
    const streams = new MatchRandomStreams(seed);
    const stream = streams.draw("player");
    let state = createSideResourceState(config, {
      selectedGenerals: ["gen_guanyu", "gen_zhangfei"],
    });
    const log = [];
    for (let index = 0; index < 4; index += 1) {
      const result = recruitDraw(state, config, stream);
      assert.equal(result.ok, true);
      log.push(result.entry.charId);
      state = result.state;
    }
    const slotsSnapshot = toReplayBarracks(state);
    assert.equal(slotsSnapshot.length, 8);
    assert.equal(Array.isArray(slotsSnapshot), true);
    assert.equal(/candidate_slots|inventory/.test(JSON.stringify(state)), false);
    return { state, log, rng: streams.snapshot() };
  };
  const left = run(987654321);
  const right = run(987654321);
  assert.deepEqual(left.log, right.log);
  assert.deepEqual(left.state, right.state);
  assert.deepEqual(left.rng, right.rng);
  const other = run(987654322);
  assert.notDeepEqual(other.log, left.log);
});

test("TC-BAR-12 成本字段：characters/units cost_gold=0，抽字仅由 recruit_draw_cost_gold=4 收取", () => {
  for (const character of config.characters) {
    assert.equal(character.costGold, 0, character.id);
  }
  for (const unit of config.units) {
    assert.equal(unit.costGold, 0, unit.id);
  }
  for (const row of tables.characters) {
    assert.equal(row.cost_gold, 0, row.id);
  }
  for (const row of tables.units) {
    assert.equal(row.cost_gold, 0, row.id);
  }
  assert.equal(config.recruitDrawCostGold, 4);
  assert.equal(config.refreshCostGold, 4);
  assert.equal(config.unitDeployCostGold, 0);
  assert.equal(config.farmCostGold, 0);
  const state = withSlots([
    [0, "char_daodun"],
    [1, "char_nong"],
    [2, "gen_guanyu"],
  ]);
  const deploy = performSlotAction(state, config, 0);
  assert.equal(deploy.ok, true);
  assert.equal(deploy.state.gold, FIRST_ROUND_GOLD);
  const farm = performSlotAction(deploy.state, config, 1);
  assert.equal(farm.ok, true);
  assert.equal(farm.state.gold, FIRST_ROUND_GOLD);
  const general = performSlotAction(farm.state, config, 2);
  assert.equal(general.ok, true);
  assert.equal(general.state.gold, FIRST_ROUND_GOLD);
});

test("TC-BAR-14 抽字权重为逐字权重：兵种 16 / 姓名字 8 / 农 4，按有效池归一化", () => {
  const state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu", "gen_zhangfei"],
  });
  const pool = effectiveDrawPool(config, state);
  const byType = { unit: [], name: [], farm: [] };
  for (const entry of pool) byType[entry.charType].push(entry);
  assert.equal(byType.unit.length, 9);
  assert.equal(byType.name.length, 4);
  assert.equal(byType.farm.length, 1);
  for (const entry of byType.unit) assert.equal(entry.weight, 16);
  for (const entry of byType.name) assert.equal(entry.weight, 8);
  for (const entry of byType.farm) assert.equal(entry.weight, 4);
  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  assert.equal(totalWeight, 9 * 16 + 4 * 8 + 4);
  assert.equal(
    effectiveDrawPool(config, createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] })).reduce(
      (sum, entry) => sum + entry.weight,
      0,
    ),
    9 * 16 + 2 * 8 + 4,
  );
});

test("TC-BAR-15 槽位挤兑：未齐姓名占槽、无免费清槽、齐名自动合成消耗、仅 4 金置换", () => {
  let state = withSlots([
    [0, "char_zhang"],
    [1, "char_guan"],
    [2, "char_guan"],
  ]);
  assert.equal(state.barracksSlots.filter((slot) => slot !== null).length, 3);
  const incomplete = performSlotAction(state, config, 0);
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.code, "NAME_INCOMPLETE");
  const refresh = refreshSlot(state, config, fixedStream("char_nong").prepare(state), 1);
  assert.equal(refresh.ok, true);
  assert.equal(refresh.state.gold, FIRST_ROUND_GOLD - config.refreshCostGold);
  assert.equal(refresh.state.barracksSlots[1], "char_nong");
  state = refresh.state;
  const synth = drawFixed(state, "char_yu");
  assert.equal(synth.ok, true);
  assert.equal(synth.synthesis.generalId, "gen_guanyu");
  state = synth.state;
  assert.equal(state.barracksSlots[0], "char_zhang");
  assert.equal(state.barracksSlots[1], "char_nong");
  assert.equal(state.barracksSlots[2], "gen_guanyu");
  assert.equal(state.barracksSlots.filter((slot) => slot !== null).length, 3);
});

test("TC-BAR-16 武将不再走特殊出生行：与士兵共用 4 格城门队列；无空门位等待下一 tick", () => {
  const allyCells = generalSpawnCells("ally");
  const enemyCells = generalSpawnCells("enemy");
  assert.deepEqual(allyCells, [
    { col: 9, row: 28 },
    { col: 8, row: 28 },
    { col: 10, row: 28 },
    { col: 7, row: 28 },
  ]);
  assert.equal(allyCells.length, 4);
  assert.deepEqual(enemyCells, [
    { col: 10, row: 1 },
    { col: 11, row: 1 },
    { col: 9, row: 1 },
    { col: 12, row: 1 },
  ]);
  assert.equal(enemyCells.length, 4);

  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu", "gen_zhangfei"],
  });
  state = drawFixed(state, "char_guan").state;
  state = drawFixed(state, "char_yu").state;
  state = drawFixed(state, "char_zhang").state;
  state = drawFixed(state, "char_fei").state;
  // slots: guanyu integrated at 0, zhangfei integrated at 1 (char_zhang placed at 1)
  const guanyuSlot = state.barracksSlots.indexOf("gen_guanyu");
  const zhangfeiSlot = state.barracksSlots.indexOf("gen_zhangfei");
  assert.notEqual(guanyuSlot, -1);
  assert.notEqual(zhangfeiSlot, -1);
  const deploy1 = deployGeneralFromSlot(state, config, guanyuSlot);
  assert.equal(deploy1.ok, true);
  const deploy2 = deployGeneralFromSlot(deploy1.state, config, zhangfeiSlot);
  assert.equal(deploy2.ok, true);
  const occupied = new Set();
  const spawned = spawnPendingGenerals(deploy2.state, "ally", occupied);
  assert.equal(spawned.placements.length, 2);
  assert.deepEqual(spawned.placements[0], {
    entityId: deploy1.entity.id,
    generalId: "gen_guanyu",
    col: 9,
    row: 28,
  });
  assert.deepEqual(spawned.placements[1], {
    entityId: deploy2.entity.id,
    generalId: "gen_zhangfei",
    col: 8,
    row: 28,
  });
  const spawnedUnits = spawned.state.units.filter((unit) => unit.status === "on_field");
  assert.equal(spawnedUnits.length, 2);
  assert.deepEqual(spawnedUnits[0].cell, { col: 9, row: 28 });

  const fullWait = spawnPendingGenerals(deploy2.state, "ally", () => true);
  assert.equal(fullWait.placements.length, 0);
  assert.equal(fullWait.waiting, 2);
  assert.equal(fullWait.state.units.every((unit) => unit.status === "awaiting_spawn"), true);
  const oneFree = spawnPendingGenerals(deploy2.state, "ally", new Set(["9,28"]));
  assert.deepEqual(oneFree.placements[0], {
    entityId: deploy1.entity.id,
    generalId: "gen_guanyu",
    col: 8,
    row: 28,
  });
  const enemy = spawnPendingGenerals(deploy2.state, "enemy", new Set());
  assert.equal(enemy.placements[0].col, 10);
  assert.equal(enemy.placements[0].row, 1);
});

test("TC-PITY-01 姓名软保底 K=6：第 7 次征兵直接触发、必出缺失高分字、不消耗常规抽样；多将按配置顺序", () => {
  let state = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
    gold: 80,
  });
  for (let draw = 0; draw < 6; draw += 1) {
    const result = drawFixed(state, "char_daodun");
    assert.equal(result.ok, true);
    assert.equal(result.pity, null);
    assert.equal(result.entry.charId, "char_daodun");
    assert.equal(result.state.namePityCounters.gen_guanyu, draw + 1);
    state = result.state;
  }
  assert.equal(computePityTrigger(config, state).charId, "char_guan");
  const realStream = realDrawStream();
  const drawsBefore = realStream.snapshot().draws;
  const pityDraw = recruitDraw(state, config, realStream);
  assert.equal(pityDraw.ok, true);
  assert.notEqual(pityDraw.pity, null);
  assert.equal(pityDraw.pity.generalId, "gen_guanyu");
  assert.equal(pityDraw.pity.charId, "char_guan");
  assert.equal(pityDraw.entry.charId, "char_guan");
  assert.equal(pityDraw.entry.slotIndex, 6);
  assert.equal(realStream.snapshot().draws, drawsBefore);
  assert.equal(pityDraw.state.namePityCounters.gen_guanyu, 0);
  state = pityDraw.state;

  const heldOne = { ...state, namePityCounters: { gen_guanyu: 6 } };
  const pityMissing = computePityTrigger(config, heldOne);
  assert.equal(pityMissing.charId, "char_yu");

  const firstNormal = drawFixed(state, "char_yu");
  assert.equal(firstNormal.ok, true);
  assert.equal(firstNormal.pity, null);
  assert.equal(firstNormal.synthesis.generalId, "gen_guanyu");
  state = firstNormal.state;
  assert.equal(state.barracksSlots.filter((slot) => slot === "gen_guanyu").length, 1);

  let multi = createSideResourceState(config, {
    selectedGenerals: ["gen_zhangfei", "gen_guanyu"],
  });
  multi = {
    ...multi,
    namePityCounters: Object.freeze({ gen_zhangfei: 6, gen_guanyu: 6 }),
  };
  const first = recruitDraw(multi, config, realDrawStream());
  assert.equal(first.ok, true);
  assert.equal(first.pity.generalId, "gen_zhangfei");
  assert.equal(first.entry.charId, "char_zhang");
  assert.equal(first.state.namePityCounters.gen_zhangfei, 0);
  assert.equal(first.state.namePityCounters.gen_guanyu, 7);
  const second = recruitDraw(first.state, config, realDrawStream());
  assert.equal(second.pity.generalId, "gen_guanyu");
  assert.equal(second.entry.charId, "char_guan");
  assert.equal(second.state.namePityCounters.gen_guanyu, 0);
});

test("TC-FARM-01 / TC-FARM-02 屯田核心：基础 4 位、广屯最多 7 位、农夫不占出战/不入目标池、双方独立", () => {
  let state = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  assert.equal(config.farmSlotsBase, 4);
  assert.equal(config.farmSlotsMax, 7);
  assert.equal(state.farmSlots.length, 4);
  state = applyFarmSlotAdd(state, 1, config);
  assert.equal(state.farmSlots.length, 5);
  state = applyFarmSlotAdd(state, 10, config);
  assert.equal(state.farmSlots.length, 7);
  assert.equal(state.farmSlots.every((slot) => slot.farmerId === null), true);

  let enemy = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
  enemy = drawFixed(enemy, "char_nong").state;
  const enemyFarmer = performSlotAction(enemy, config, 0, "enemy");
  assert.equal(enemyFarmer.ok, true);
  assert.equal(enemyFarmer.farmSlotIndex, 0);
  assert.equal(enemyFarmer.state.farmSlots[0].farmerId.startsWith("enemy_farmer_"), true);
  assert.equal(enemyFarmer.state.units.length, 0);
  assert.equal(foodUsed(enemyFarmer.state), 0);

  const forState = withSlots([[0, "char_nong"]]);
  const farmer = performSlotAction(forState, config, 0, "ally");
  assert.equal(farmer.ok, true);
  assert.equal(farmer.state.units.length, 0);
  assert.equal(foodUsed(farmer.state), 0);
  assert.equal(farmer.state.barracksSlots[0], null);
  assert.equal(farmer.state.farmSlots[0].farmerId, farmer.farmerId);
});

test("TC-FOOD-01 产粮口径：每个产粮位每周期 +8 只加当前总容量、达到上限溢出丢弃、招募后下轮首产", () => {
  let state = withSlots([[0, "char_nong"], [1, "char_nong"]]);
  const farm1 = performSlotAction(state, config, 0);
  assert.equal(farm1.ok, true);
  state = farm1.state;
  const round2 = advanceRound(state, config);
  assert.equal(round2.round, 2);
  assert.equal(round2.yieldingSlots, 1);
  assert.equal(round2.foodPotentialGain, 8);
  assert.equal(round2.foodAppliedGain, 8);
  assert.equal(round2.state.foodCapacityCurrent, 32);
  assert.equal(round2.state.foodCap, 60);
  state = round2.state;
  const farm2 = performSlotAction(state, config, 1);
  assert.equal(farm2.ok, true);
  state = farm2.state;
  const round3 = advanceRound(state, config);
  assert.equal(round3.yieldingSlots, 2);
  assert.equal(round3.foodPotentialGain, 16);
  assert.equal(round3.state.foodCapacityCurrent, 48);
  assert.equal(round3.state.foodCap, 60);

  const sameRoundState = withSlots([[0, "char_nong"]]);
  const farmed = performSlotAction(sameRoundState, config, 0).state;
  const noRoundSame = advanceRound({ ...farmed, round: 1 }, config);
  assert.equal(noRoundSame.state.foodCapacityCurrent, 32);

  const nearCap = {
    ...state,
    foodCapacityCurrent: 52,
    foodCap: 60,
    farmYieldPerSlot: 8,
  };
  const overflow = advanceRound(nearCap, config);
  assert.equal(overflow.yieldingSlots, 2);
  assert.equal(overflow.foodPotentialGain, 16);
  assert.equal(overflow.foodAppliedGain, 8);
  assert.equal(overflow.foodOverflow, 8);
  assert.equal(overflow.state.foodCapacityCurrent, 60);
  assert.equal(overflow.state.foodCap, 60);

  const firstDelayState = withSlots([[0, "char_nong"]], { round: 2 });
  const lateFarm = performSlotAction(firstDelayState, config, 0).state;
  const next = advanceRound(lateFarm, config);
  assert.equal(next.round, 3);
  assert.equal(next.state.foodCapacityCurrent, 32);
});

test("TC-FOOD-02 容量叠加：food_cap_add 同加当前/上限；farm_yield_add 只改产量；阵亡释放占用不回退容量", () => {
  let state = withSlots([[0, "char_nong"]]);
  const before = applyFoodCapAdd(state, 6);
  assert.equal(before.foodCapacityCurrent, 30);
  assert.equal(before.foodCap, 66);
  const atCap = applyFoodCapAdd({ ...state, foodCapacityCurrent: 60 }, 6);
  assert.equal(atCap.foodCapacityCurrent, 66);
  assert.equal(atCap.foodCap, 66);

  const farmed = performSlotAction(state, config, 0).state;
  const bonus = { ...farmed, farmYieldPerSlot: applyFarmYieldAdd(farmed, 4).farmYieldPerSlot };
  assert.equal(bonus.farmYieldPerSlot, 12);
  const next = advanceRound(bonus, config);
  assert.equal(next.state.foodCapacityCurrent, 24 + 12);
  assert.equal(next.state.foodCap, 60);

  const unitState = withSlots([[0, "char_daodun"]], { foodCapacityCurrent: 36 });
  const deployed = deployUnitFromSlot(unitState, config, 0);
  assert.equal(deployed.ok, true);
  const dead = applyDeaths(deployed.state, [deployed.entity.id]);
  assert.equal(foodUsed(dead.state), 0);
  assert.equal(dead.state.foodCapacityCurrent, 36);
  assert.equal(dead.state.foodCap, 60);
});

test("TC-DROP-01 掉落单位：drop_weight 0–1、bonus 0.30、归一化相对比例与旧值一致", () => {
  const model = createDropWeightModel(tables);
  assert.equal(DROP_FIXED_SCALE, 1000);
  assert.equal(model.bonusChance, 0.3);
  assert.equal(model.bonusCount, 1);
  const weights = Object.fromEntries(
    model.entries.map((entry) => [entry.fragmentId, entry.dropWeight]),
  );
  assert.equal(weights.frag_guanyu, 0);
  assert.equal(weights.frag_zhangfei, 0);
  assert.equal(weights.frag_zhugeliang, 0);
  assert.equal(weights.frag_eq_hubao, 0.03);
  assert.equal(weights.frag_eq_qinglongdao, 0.06);
  assert.equal(weights.frag_eq_zhangba, 0.05);
  assert.equal(weights.frag_eq_xuantie, 0.05);
  assert.equal(weights.frag_eq_bagua, 0.04);
  for (const entry of model.entries) {
    assert.equal(entry.rawDropWeight >= 0 && entry.rawDropWeight <= 1000, true);
    assert.equal(entry.dropWeight >= 0 && entry.dropWeight <= 1, true);
  }

  const normalized = normalizeDropWeights(model, { round: 1 });
  const byId = Object.fromEntries(
    normalized.entries.map((entry) => [entry.fragmentId, entry.probability]),
  );
  const oldWeights = {
    frag_eq_qinglongdao: 0.06,
    frag_eq_zhangba: 0.05,
    frag_eq_xuantie: 0.05,
    frag_eq_bagua: 0.04,
    frag_eq_hubao: 0.03,
  };
  const oldTotal = 0.98;
  for (const [fragmentId, weight] of Object.entries(oldWeights)) {
    assert.ok(Math.abs(byId[fragmentId] - weight / oldTotal) < 1e-12, fragmentId);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(byId, "frag_guanyu"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(byId, "frag_zhangfei"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(byId, "frag_zhugeliang"), false);
  const roundZero = normalizeDropWeights(model, { round: 0 });
  assert.equal(roundZero.entries.length, 0);
});


test("G-02 自然归一化：有效兵种池只过滤未选兵种字，权重仍 16/8/4且全部9与基线逐字节等价", () => {
  assert.equal(config.unitPoolMin, 3);
  assert.equal(config.unitPoolMax, 6);
  const enabledUnitIds = tables.units
    .filter((row) => row.enabled === true)
    .map((row) => row.id);
  for (const [count, expectedPct] of [
    [3, 14.81],
    [4, 12.90],
    [5, 11.43],
    [6, 10.26],
  ]) {
    const unitPool = enabledUnitIds.slice(0, count);
    const state = createSideResourceState(config, {
      selectedGenerals: ALL_GENERALS,
      unitPool,
    });
    const pool = effectiveDrawPool(config, state);
    const units = pool.filter((entry) => entry.charType === "unit");
    const names = pool.filter((entry) => entry.charType === "name");
    const farms = pool.filter((entry) => entry.charType === "farm");
    assert.equal(units.length, count);
    assert.equal(names.length, 7);
    assert.equal(farms.length, 1);
    assert.ok(units.every((entry) => entry.weight === 16));
    assert.ok(names.every((entry) => entry.weight === 8));
    assert.ok(farms.every((entry) => entry.weight === 4));
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    assert.equal(total, count * 16 + 7 * 8 + 4);
    const singleUnitPct = Math.round((16 / total) * 10000) / 100;
    assert.equal(singleUnitPct, expectedPct);
  }
  const oneGeneral = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
    unitPool: enabledUnitIds.slice(0, 4),
  });
  const onePool = effectiveDrawPool(config, oneGeneral);
  const oneTotal = onePool.reduce((sum, entry) => sum + entry.weight, 0);
  assert.equal(oneTotal, 4 * 16 + 2 * 8 + 4);
  assert.equal(Math.round((16 / oneTotal) * 10000) / 100, 19.05);

  const baselineState = createSideResourceState(config, {
    selectedGenerals: ALL_GENERALS,
  });
  const explicitAllState = createSideResourceState(config, {
    selectedGenerals: ALL_GENERALS,
    unitPool: enabledUnitIds,
  });
  assert.deepEqual(
    effectiveDrawPool(config, explicitAllState),
    effectiveDrawPool(config, baselineState),
  );
  const initialSlots = Object.freeze(["char_nong", null, null, null, null, null, null, null]);
  let baseline = Object.freeze({
    ...baselineState,
    gold: 2000 * config.refreshCostGold,
    barracksSlots: initialSlots,
  });
  let explicitAll = Object.freeze({
    ...explicitAllState,
    gold: 2000 * config.refreshCostGold,
    barracksSlots: initialSlots,
  });
  const baselineStream = new MatchRandomStreams(20261227).draw("player");
  const explicitStream = new MatchRandomStreams(20261227).draw("player");
  for (let index = 0; index < 2000; index += 1) {
    const left = refreshSlot(baseline, config, baselineStream, 0);
    const right = refreshSlot(explicitAll, config, explicitStream, 0);
    assert.equal(left.ok, true);
    assert.equal(right.ok, true);
    assert.equal(left.entry.charId, right.entry.charId);
    baseline = left.state;
    explicitAll = right.state;
  }
});

test("G-02 未选兵种字在征兵/置换/保底池外，固定种子 10 万次抽样偏差 <= 0.3 个百分点", () => {
  const allUnitIds = tables.units
    .filter((row) => row.enabled === true)
    .map((row) => row.id);
  const unitPool = allUnitIds.slice(0, 4);
  const target = "unit_daodun";
  const iterations = 100000;
  let state = createSideResourceState(config, {
    selectedGenerals: ALL_GENERALS,
    unitPool,
    gold: iterations * config.refreshCostGold,
  });
  state = Object.freeze({
    ...state,
    barracksSlots: Object.freeze(["char_nong", null, null, null, null, null, null, null]),
  });
  const stream = new MatchRandomStreams(20261227).draw("player");
  let targetHits = 0;
  let outsideUnitChars = 0;
  for (let index = 0; index < iterations; index += 1) {
    const result = refreshSlot(state, config, stream, 0);
    assert.equal(result.ok, true);
    const character = config.character(result.entry.charId);
    assert.ok(character);
    if (character.charType === "unit") {
      if (!unitPool.includes(character.unitId)) outsideUnitChars += 1;
      if (character.unitId === target) targetHits += 1;
    }
    state = result.state;
  }
  assert.equal(outsideUnitChars, 0);
  const observedPct = (targetHits / iterations) * 100;
  const theoryPct = (16 / (4 * 16 + 7 * 8 + 4)) * 100;
  assert.ok(
    Math.abs(observedPct - theoryPct) <= 0.3,
    `observed ${observedPct.toFixed(3)}% vs theory ${theoryPct.toFixed(3)}%`,
  );

  const pityBase = createSideResourceState(config, {
    selectedGenerals: ALL_GENERALS,
    unitPool,
  });
  const pityState = Object.freeze({
    ...pityBase,
    namePityCounters: Object.freeze({ ...pityBase.namePityCounters, gen_guanyu: config.namePityK }),
  });
  const pity = computePityTrigger(config, pityState);
  assert.ok(pity);
  const pityChar = config.character(pity.charId);
  assert.equal(pityChar?.charType, "name");
  const pityResult = recruitDraw(
    pityState,
    config,
    new MatchRandomStreams(7).draw("player"),
  );
  assert.equal(pityResult.ok, true);
  assert.equal(pityResult.pity?.charId, pity.charId);
});

test("G-02 兵种池运行态拒绝重复/未知/禁用 id 且无空池路径", () => {
  assert.throws(
    () => createSideResourceState(config, {
      selectedGenerals: ["gen_guanyu"],
      unitPool: ["unit_daodun", "unit_daodun"],
    }),
    BarracksConfigError,
  );
  assert.throws(
    () => createSideResourceState(config, {
      selectedGenerals: ["gen_guanyu"],
      unitPool: ["unit_daodun", "unit_gongbing", "unit_missing"],
    }),
    BarracksConfigError,
  );
  const disabledTables = {
    ...tables,
    units: tables.units.map((row) =>
      row.id === "unit_chongche" ? { ...row, enabled: false } : row,
    ),
  };
  const disabledConfig = createBarracksConfig(disabledTables);
  assert.throws(
    () => createSideResourceState(disabledConfig, {
      selectedGenerals: ["gen_guanyu"],
      unitPool: ["unit_daodun", "unit_gongbing", "unit_chongche"],
    }),
    BarracksConfigError,
  );
});
