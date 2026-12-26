import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  TECH_FIXED_SCALE,
  TechConfigError,
  applyTechResourceEffects,
  applyTechWallDamage,
  applyWallDamageReduction,
  clearTechForMatchEnd,
  closeTechPanel,
  commitPendingTech,
  commitPendingTechAndApplyResources,
  commitTechOnLock,
  computeGoldBonusPerRound,
  computeWallDamageReduction,
  computeWallRegenPerRound,
  confirmTech,
  confirmTechAndApplyResources,
  createTechConfig,
  createTechState,
  drawTechOffer,
  formatEffectValue,
  getUnitTechModifiers,
  isTechRound,
  previewTechChoice,
  resolveTechDeadline,
  setProvisionalTech,
  techRoundNumbers,
  toReplayTech,
} from "../src/core/tech/index.ts";
import {
  advanceRound,
  createBarracksConfig,
  createSideResourceState,
} from "../src/core/barracks/index.ts";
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

const tableNames = ["techs", "mode_params", "barracks", "economy_params", "map", "characters", "units", "generals", "name_recipes"];
const tables = {};
for (const name of tableNames) {
  tables[name] = await readTable(name);
}
const config = createTechConfig(tables);
const barracksConfig = createBarracksConfig(tables);
const FIRST_ROUND_GOLD = barracksConfig.goldStart + barracksConfig.goldPerRound;
const GOLD_PER_ROUND = barracksConfig.goldPerRound;

function freshState() {
  return createTechState();
}

function makeOption(config, state, familyId, isDefault) {
  const family = config.family(familyId);
  assert.ok(family, `family ${familyId}`);
  const currentTier = state.selected[familyId]?.tier ?? 0;
  const row = config.rowForTier(familyId, currentTier + 1);
  assert.ok(row, `row for ${familyId} tier ${currentTier + 1}`);
  return Object.freeze({
    optionId: row.id,
    familyId,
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
    isDefault,
  });
}

function withManualOffer(state, round, familyIds) {
  const options = familyIds.map((familyId, index) =>
    makeOption(config, state, familyId, index === 0),
  );
  return {
    ...state,
    activeRound: round,
    offer: Object.freeze({
      round,
      options: Object.freeze(options),
      defaultOptionId: options[0]?.optionId ?? null,
      poolStatus: options.length === 0 ? "empty" : "full",
    }),
    provisionalOptionId: null,
    confirmedOptionId: null,
    panelClosed: false,
  };
}

function confirmFamily(state, round, familyId) {
  const withOffer = withManualOffer(state, round, [familyId]);
  const result = confirmTech(config, withOffer, undefined, "confirm");
  assert.equal(result.ok, true, result.ok ? "" : result.message);
  return result;
}

test("config: baseline has 13 families / 39 enabled rows and fixed mode params", () => {
  assert.equal(config.rows.length, 39);
  assert.equal(config.families.length, 13);
  assert.equal(config.intervalRounds, 3);
  assert.equal(config.optionsCount, 3);
  assert.equal(config.usesPrepDeadline, true);
  assert.equal(config.panelBlocksPrep, false);
  assert.equal(config.lockRequiresTechConfirmed, false);
  const counts = {};
  for (const family of config.families) {
    counts[family.direction] = (counts[family.direction] ?? 0) + 1;
    assert.equal(family.tiers.length, 3);
    for (let tier = 1; tier <= 3; tier += 1) {
      const row = config.rowForTier(family.id, tier);
      assert.ok(row);
      assert.equal(row.tier, tier);
      assert.equal(row.enabled, true);
      assert.equal(row.familyId, family.id);
      assert.equal(row.duration, "match");
      assert.equal(row.isGeneric, family.direction === "generic");
    }
  }
  assert.deepEqual(counts, {
    military: 5,
    agriculture: 3,
    defense: 3,
    generic: 2,
  });
  assert.equal(config.family("tech_g1")?.name, "扩军");
  assert.equal(config.family("tech_g3")?.name, "军费");
  assert.equal(config.family("tech_d2")?.tiers[0].effectValue, 500000);
  assert.equal(config.family("tech_m1")?.tiers[0].effectValue, 80);
  assert.equal(config.family("tech_m5")?.tiers[0].effectValue, 200);
  assert.equal(config.family("tech_d3")?.tiers[0].effectValue, 80000);
});

test("config: invalid technologies are rejected before runtime", () => {
  const clone = () => structuredClone(tables);

  const missing = clone();
  missing.techs = missing.techs.slice(0, 32);
  assert.throws(() => createTechConfig(missing), TechConfigError);

  const mismatch = clone();
  mismatch.techs.find((row) => row.id === "tech_m1_t2").name = "错名";
  assert.throws(() => createTechConfig(mismatch), TechConfigError);

  const genericFlag = clone();
  genericFlag.techs.find((row) => row.id === "tech_g1_t1").is_generic = false;
  assert.throws(() => createTechConfig(genericFlag), TechConfigError);

  const tierMismatch = clone();
  tierMismatch.techs.find((row) => row.id === "tech_m1_t1").tier = 2;
  assert.throws(() => createTechConfig(tierMismatch), TechConfigError);

  const nonIntegerCount = clone();
  nonIntegerCount.techs.find((row) => row.id === "tech_a1_t1").effect_value = 1500;
  assert.throws(() => createTechConfig(nonIntegerCount), TechConfigError);

  const badInterval = clone();
  badInterval.mode_params.find((row) => row.key === "tech_interval_rounds").value = 4;
  assert.throws(() => createTechConfig(badInterval), TechConfigError);

  const noNonGeneric = clone();
  for (const row of noNonGeneric.techs) {
    if (row.direction !== "generic") {
      row.direction = "generic";
      row.is_generic = true;
    }
  }
  assert.throws(() => createTechConfig(noNonGeneric), TechConfigError);
});

test("tech rounds are exactly 3/6/9 and off-round draws fail", () => {
  assert.deepEqual(techRoundNumbers(config), [3, 6, 9]);
  for (const round of [1, 2, 4, 5, 7, 8, 10]) {
    assert.equal(isTechRound(config, round), false);
  }
  for (const round of [3, 6, 9]) {
    assert.equal(isTechRound(config, round), true);
  }
  const streams = new MatchRandomStreams(123);
  const off = drawTechOffer(config, freshState(), streams.tech("player"), 4);
  assert.equal(off.ok, false);
  assert.equal(off.code, "NOT_TECH_ROUND");
});

test("draw offer: one generic + two distinct non-generic families, default is generic, tech stream isolated", () => {
  const streams = new MatchRandomStreams(424242);
  const before = streams.snapshot();
  const result = drawTechOffer(config, freshState(), streams.tech("player"), 3);
  assert.equal(result.ok, true, result.ok ? "" : result.message);
  assert.equal(result.reused, false);
  const offer = result.offer;
  assert.equal(offer.round, 3);
  assert.equal(offer.poolStatus, "full");
  assert.equal(offer.options.length, 3);
  const families = offer.options.map((option) => option.familyId);
  assert.equal(new Set(families).size, 3);
  assert.equal(offer.options.filter((option) => option.isGeneric).length, 1);
  assert.equal(offer.options.filter((option) => !option.isGeneric).length, 2);
  for (const option of offer.options) {
    assert.equal(option.currentTier, 0);
    assert.equal(option.tier, 1);
    assert.equal(option.techId, `${option.familyId}_t1`);
  }
  const defaultOptions = offer.options.filter((option) => option.isDefault);
  assert.equal(defaultOptions.length, 1);
  assert.equal(defaultOptions[0].isGeneric, true);
  assert.equal(offer.defaultOptionId, defaultOptions[0].optionId);

  const after = streams.snapshot();
  assert.equal(after.streams["player.draw"].draws, before.streams["player.draw"].draws);
  assert.equal(after.streams["ai.draw"].draws, before.streams["ai.draw"].draws);
  assert.ok(after.streams["player.tech"].draws > before.streams["player.tech"].draws);
  assert.equal(after.streams["ai.tech"].draws, before.streams["ai.tech"].draws);
  assert.equal(result.state.selected && Object.keys(result.state.selected).length, 0);
});

test("draw offer is reproducible per seed/side and both sides use independent streams", () => {
  const a = new MatchRandomStreams(9001);
  const b = new MatchRandomStreams(9001);
  const first = drawTechOffer(config, freshState(), a.tech("player"), 3);
  const second = drawTechOffer(config, freshState(), b.tech("player"), 3);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.deepEqual(first.offer, second.offer);
  assert.deepEqual(a.snapshot(), b.snapshot());

  let differing = null;
  for (let seed = 1; seed < 200 && !differing; seed += 1) {
    const streams = new MatchRandomStreams(seed);
    const player = drawTechOffer(config, freshState(), streams.tech("player"), 3);
    const ai = drawTechOffer(config, freshState(), streams.tech("ai"), 3);
    const playerIds = player.offer.options.map((option) => option.optionId).join(",");
    const aiIds = ai.offer.options.map((option) => option.optionId).join(",");
    if (playerIds !== aiIds) differing = seed;
  }
  assert.notEqual(differing, null, "expected at least one seed with different player/AI offers");
});

test("draw offer is idempotent for same round and blocks unresolved prior round", () => {
  const streams = new MatchRandomStreams(77);
  const start = freshState();
  const first = drawTechOffer(config, start, streams.tech("player"), 3);
  const drawsAfterFirst = streams.tech("player").consumption;
  const repeated = drawTechOffer(config, first.state, streams.tech("player"), 3);
  assert.equal(repeated.ok, true);
  assert.equal(repeated.reused, true);
  assert.deepEqual(repeated.offer, first.offer);
  assert.equal(streams.tech("player").consumption, drawsAfterFirst);

  const pending = drawTechOffer(config, first.state, streams.tech("player"), 6);
  assert.equal(pending.ok, false);
  assert.equal(pending.code, "PENDING_TECH");
});

test("provisional/preview/close: preview has no effect, close does not confirm or reset timer", () => {
  const streams = new MatchRandomStreams(2026);
  const drawn = drawTechOffer(config, freshState(), streams.tech("player"), 3);
  assert.equal(drawn.ok, true);
  const offer = drawn.offer;
  const first = offer.options[0];
  const second = offer.options[1];

  const preview = previewTechChoice(config, drawn.state, first.optionId);
  assert.equal(preview.ok, true);
  assert.equal(preview.preview.beforeTier, 0);
  assert.equal(preview.preview.afterTier, 1);
  assert.equal(preview.preview.beforeDisplay, "未拥有");
  assert.equal(preview.preview.upgraded, false);
  assert.equal(preview.preview.replaced, false);
  assert.equal(drawn.state.selected[first.familyId], undefined);

  const provisional = setProvisionalTech(drawn.state, first.optionId);
  assert.equal(provisional.ok, true);
  assert.equal(provisional.state.provisionalOptionId, first.optionId);
  assert.equal(Object.keys(provisional.state.selected).length, 0);
  assert.equal(provisional.state.confirmedOptionId, null);

  const changed = setProvisionalTech(provisional.state, second.optionId);
  assert.equal(changed.ok, true);
  assert.equal(changed.state.provisionalOptionId, second.optionId);

  const invalid = setProvisionalTech(changed.state, "tech_xxxx_t1");
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "INVALID_OPTION");

  const closed = closeTechPanel(changed.state);
  assert.equal(closed.panelClosed, true);
  assert.equal(closed.confirmedOptionId, null);
  assert.equal(closed.provisionalOptionId, second.optionId);
  assert.equal(Object.keys(closed.selected).length, 0);
  assert.equal(closed.offer.round, 3);
});

test("confirm uses provisional then default, applies once, and never spends gold (TC-TECH-01)", () => {
  const resource = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_guanyu"],
  });

  const streams = new MatchRandomStreams(303);
  const drawn = drawTechOffer(config, freshState(), streams.tech("player"), 3);
  assert.equal(drawn.ok, true);
  const provisionalOption = drawn.offer.options.find(
    (option) => option.optionId !== drawn.offer.defaultOptionId,
  );
  assert.ok(provisionalOption);
  const provisional = setProvisionalTech(drawn.state, provisionalOption.optionId);
  assert.equal(provisional.ok, true);

  const outcome = confirmTechAndApplyResources(
    config,
    closeTechPanel(provisional.state),
    resource,
  );
  assert.equal(outcome.ok, true, outcome.ok ? "" : outcome.message);
  assert.equal(outcome.result.applied, true);
  assert.equal(outcome.result.trigger, "confirm");
  assert.equal(outcome.result.tech.techId, provisionalOption.techId);
  assert.equal(outcome.techState.confirmedOptionId, provisionalOption.optionId);
  assert.equal(outcome.resourceState.gold, resource.gold);
  assert.equal(outcome.resourceState.gold, FIRST_ROUND_GOLD);

  const repeated = confirmTech(
    config,
    outcome.techState,
    drawn.offer.options[0].optionId,
    "confirm",
  );
  assert.equal(repeated.ok, true);
  assert.equal(repeated.applied, false);
  assert.equal(repeated.alreadyConfirmed, true);
  assert.equal(repeated.state, outcome.techState);

  const lockAfterConfirm = commitTechOnLock(config, outcome.techState);
  assert.equal(lockAfterConfirm.ok, true);
  assert.equal(lockAfterConfirm.applied, false);
  assert.equal(lockAfterConfirm.alreadyConfirmed, true);
  assert.equal(lockAfterConfirm.state, outcome.techState);

  const modify = setProvisionalTech(outcome.techState, drawn.offer.options[0].optionId);
  assert.equal(modify.ok, false);
  assert.equal(modify.code, "ALREADY_CONFIRMED");

  const defaultDrawn = drawTechOffer(config, freshState(), new MatchRandomStreams(304).tech("player"), 3);
  assert.equal(defaultDrawn.ok, true);
  const defaultConfirm = confirmTech(config, defaultDrawn.state);
  assert.equal(defaultConfirm.ok, true);
  assert.equal(defaultConfirm.applied, true);
  assert.equal(defaultConfirm.tech.techId, defaultDrawn.offer.defaultOptionId);
  assert.equal(
    defaultDrawn.offer.options.find((option) => option.isDefault).isGeneric,
    true,
  );
});

test("lock and timeout atomically confirm provisional else default; empty pool skips", () => {
  const streams = new MatchRandomStreams(505);
  const drawn = drawTechOffer(config, freshState(), streams.tech("player"), 3);
  assert.equal(drawn.ok, true);

  const lockWithProvisional = commitPendingTech(
    config,
    setProvisionalTech(drawn.state, drawn.offer.options[0].optionId).state,
    "lock",
  );
  assert.equal(lockWithProvisional.ok, true);
  assert.equal(lockWithProvisional.applied, true);
  assert.equal(lockWithProvisional.tech.techId, drawn.offer.options[0].optionId);
  assert.equal(lockWithProvisional.trigger, "lock");

  const timeoutDefault = resolveTechDeadline(config, drawn.state);
  assert.equal(timeoutDefault.ok, true);
  assert.equal(timeoutDefault.applied, true);
  assert.equal(timeoutDefault.tech.techId, drawn.offer.defaultOptionId);
  assert.equal(timeoutDefault.trigger, "timeout");

  const viaHelper = commitPendingTechAndApplyResources(
    config,
    drawn.state,
    createSideResourceState(barracksConfig),
    "timeout",
  );
  assert.equal(viaHelper.ok, true);
  assert.equal(viaHelper.result.tech.techId, drawn.offer.defaultOptionId);
  assert.equal(viaHelper.techState.confirmedOptionId, drawn.offer.defaultOptionId);

  const noOffer = commitTechOnLock(config, freshState());
  assert.equal(noOffer.ok, true);
  assert.equal(noOffer.applied, false);
  assert.equal(noOffer.alreadyConfirmed, false);

  const emptyOfferState = {
    ...freshState(),
    activeRound: 3,
    offer: { round: 3, options: [], defaultOptionId: null, poolStatus: "empty" },
  };
  const skipped = resolveTechDeadline(config, emptyOfferState);
  assert.equal(skipped.ok, true);
  assert.equal(skipped.applied, false);
  assert.equal(skipped.state, emptyOfferState);
});

test("preview shows current/new tier and replacement delta for upgrades", () => {
  const t1 = confirmFamily(freshState(), 3, "tech_g3");
  assert.equal(t1.tech.tier, 1);
  const t2Offer = withManualOffer(t1.state, 6, ["tech_g3"]);
  const preview = previewTechChoice(config, t2Offer, "tech_g3_t2");
  assert.equal(preview.ok, true);
  assert.equal(preview.preview.beforeTier, 1);
  assert.equal(preview.preview.afterTier, 2);
  assert.equal(preview.preview.upgraded, true);
  assert.equal(preview.preview.replaced, true);
  assert.equal(preview.preview.beforeDisplay, "3");
  assert.equal(preview.preview.afterDisplay, "6");
  assert.equal(preview.preview.deltaDisplay, "+3");
  assert.equal(preview.preview.effectDelta, 3000);
  assert.equal(formatEffectValue("attack_pct", 80), "8%");
  assert.equal(formatEffectValue("food_cap_add", 14000), "14");
});

test("upgrade replaces old tier and applies only net delta to quota/resource effects", () => {
  let resource = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_guanyu"],
  });
  let tech = freshState();

  const capT1 = confirmFamily(tech, 3, "tech_a3");
  tech = capT1.state;
  assert.equal(capT1.tech.upgraded, false);
  assert.equal(capT1.tech.foodCapAdd, 6);
  assert.equal(tech.selected.tech_a3.effectValue, 6000);
  resource = applyTechResourceEffects(resource, capT1.tech);
  assert.equal(resource.foodCapacityCurrent, 30);
  assert.equal(resource.foodCap, 66);

  const capT2 = confirmFamily(tech, 6, "tech_a3");
  tech = capT2.state;
  assert.equal(capT2.tech.upgraded, true);
  assert.equal(capT2.tech.replaced, true);
  assert.equal(capT2.tech.previousTier, 1);
  assert.equal(capT2.tech.tier, 2);
  assert.equal(capT2.tech.previousEffectValue, 6000);
  assert.equal(capT2.tech.effectValue, 12000);
  assert.equal(capT2.tech.foodCapAdd, 6);
  assert.equal(tech.selected.tech_a3.effectValue, 12000);
  resource = applyTechResourceEffects(resource, capT2.tech);
  assert.equal(resource.foodCapacityCurrent, 36);
  assert.equal(resource.foodCap, 72);

  const capT3Result = confirmFamily(tech, 9, "tech_a3");
  tech = capT3Result.state;
  assert.equal(capT3Result.tech.tier, 3);
  assert.equal(capT3Result.tech.foodCapAdd, 8);
  resource = applyTechResourceEffects(resource, capT3Result.tech);
  assert.equal(resource.foodCapacityCurrent, 44);
  assert.equal(resource.foodCap, 80);
  assert.equal(tech.selected.tech_a3.effectValue, 20000);
});

test("farm quota effects: 广屯 adds empty slots to max 7, 精耕 raises future yield only", () => {
  let resource = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_guanyu"],
  });
  let tech = freshState();

  const slotT1 = confirmFamily(tech, 3, "tech_a2");
  tech = slotT1.state;
  assert.equal(slotT1.tech.farmSlotAdd, 1);
  resource = applyTechResourceEffects(resource, slotT1.tech);
  assert.equal(resource.farmSlots.length, 5);
  assert.equal(resource.farmSlots.every((slot) => slot.farmerId === null), true);
  assert.equal(resource.units.length, 0);

  const slotT2 = confirmFamily(tech, 6, "tech_a2");
  tech = slotT2.state;
  resource = applyTechResourceEffects(resource, slotT2.tech);
  assert.equal(resource.farmSlots.length, 6);

  const slotT3 = confirmFamily(tech, 9, "tech_a2");
  tech = slotT3.state;
  resource = applyTechResourceEffects(resource, slotT3.tech);
  assert.equal(resource.farmSlots.length, 7);
  assert.equal(slotT3.tech.farmSlotAdd, 1);

  const capped = applyTechResourceEffects(resource, {
    ...slotT3.tech,
    farmSlotAdd: 3,
  });
  assert.equal(capped.farmSlots.length, 7);

  let yieldTech = freshState();
  let yieldResource = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_guanyu"],
  });
  const yieldT1 = confirmFamily(yieldTech, 3, "tech_a1");
  yieldTech = yieldT1.state;
  assert.equal(yieldT1.tech.farmYieldAdd, 2);
  assert.equal(yieldT1.tech.foodCapAdd, 0);
  const foodBefore = yieldResource.foodCapacityCurrent;
  yieldResource = applyTechResourceEffects(yieldResource, yieldT1.tech);
  assert.equal(yieldResource.farmYieldPerSlot, 10);
  assert.equal(yieldResource.foodCapacityCurrent, foodBefore);

  const yieldT2 = confirmFamily(yieldTech, 6, "tech_a1");
  yieldTech = yieldT2.state;
  assert.equal(yieldT2.tech.farmYieldAdd, 2);
  yieldResource = applyTechResourceEffects(yieldResource, yieldT2.tech);
  assert.equal(yieldResource.farmYieldPerSlot, 12);
  const yieldT3 = confirmFamily(yieldTech, 9, "tech_a1");
  yieldTech = yieldT3.state;
  yieldResource = applyTechResourceEffects(yieldResource, yieldT3.tech);
  assert.equal(yieldResource.farmYieldPerSlot, 15);
  assert.equal(yieldTech.selected.tech_a1.effectValue, 7000);
});

test("military percents replace per family and aggregate per target", () => {
  let tech = freshState();
  const bowT1 = confirmFamily(tech, 3, "tech_m1");
  tech = bowT1.state;
  assert.deepEqual(getUnitTechModifiers(tech, "unit_gongbing", ["back", "ranged"]), {
    unitId: "unit_gongbing",
    attackPctFixed: 80,
    hpPctFixed: 0,
  });
  assert.deepEqual(getUnitTechModifiers(tech, "unit_daodun", ["front", "melee", "shield"]), {
    unitId: "unit_daodun",
    attackPctFixed: 0,
    hpPctFixed: 0,
  });

  const bowT2 = confirmFamily(tech, 6, "tech_m1");
  tech = bowT2.state;
  assert.equal(getUnitTechModifiers(tech, "unit_gongbing", ["back", "ranged"]).attackPctFixed, 140);
  assert.equal(tech.selected.tech_m1.effectValue, 140);

  const wallT1 = confirmFamily(tech, 3, "tech_m2");
  tech = wallT1.state;
  assert.deepEqual(getUnitTechModifiers(tech, "unit_daodun", ["front", "melee", "shield"]), {
    unitId: "unit_daodun",
    attackPctFixed: 0,
    hpPctFixed: 120,
  });
  const wallT2 = confirmFamily(tech, 6, "tech_m2");
  assert.equal(getUnitTechModifiers(wallT2.state, "unit_daodun", ["front", "melee", "shield"]).hpPctFixed, 200);
});

test("gold_per_round_add applies from next round only and never touches tech gold cost", () => {
  let tech = freshState();
  let resource = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_guanyu"],
  });
  const t1 = confirmFamily(tech, 3, "tech_g3");
  tech = t1.state;
  assert.equal(resource.gold, FIRST_ROUND_GOLD);
  assert.equal(computeGoldBonusPerRound(tech), 3);
  assert.equal(t1.tech.goldPerRoundAdd, 3);
  const next = advanceRound(resource, barracksConfig, {
    goldBonus: computeGoldBonusPerRound(tech),
  });
  assert.equal(next.state.gold, FIRST_ROUND_GOLD + GOLD_PER_ROUND + 3);

  const t2 = confirmFamily(tech, 6, "tech_g3");
  tech = t2.state;
  assert.equal(computeGoldBonusPerRound(tech), 6);
  assert.equal(t2.tech.goldPerRoundAdd, 3);

  // Existing gold was not retroactively topped up by the upgrade.
  assert.equal(resource.gold, FIRST_ROUND_GOLD);
  assert.equal(next.state.gold, FIRST_ROUND_GOLD + GOLD_PER_ROUND + 3);
});

test("瓮城 shield: quota per tier, upgrade adds delta without reset, persists, absorbs before wall", () => {
  let tech = freshState();
  const t1 = confirmFamily(tech, 3, "tech_d2");
  tech = t1.state;
  assert.equal(t1.tech.wallShieldAdd, 500);
  assert.equal(tech.wallShieldQuota, 500);
  assert.equal(tech.wallShieldRemaining, 500);

  const hit380 = applyTechWallDamage(tech, 380);
  assert.equal(hit380.reducedDamage, 380);
  assert.equal(hit380.absorbedByShield, 380);
  assert.equal(hit380.overflowDamage, 0);
  assert.equal(hit380.shieldRemaining, 120);
  tech = hit380.state;
  assert.equal(tech.wallShieldRemaining, 120);
  assert.equal(tech.wallShieldQuota, 500);

  const t2 = confirmFamily(tech, 6, "tech_d2");
  tech = t2.state;
  assert.equal(t2.tech.wallShieldAdd, 500);
  assert.equal(tech.wallShieldQuota, 1000);
  assert.equal(tech.wallShieldRemaining, 620);

  const big = applyTechWallDamage(tech, 700);
  assert.equal(big.absorbedByShield, 620);
  assert.equal(big.overflowDamage, 80);
  assert.equal(big.shieldRemaining, 0);
  tech = big.state;

  const t3 = confirmFamily(tech, 9, "tech_d2");
  tech = t3.state;
  assert.equal(t3.tech.wallShieldAdd, 800);
  assert.equal(tech.wallShieldQuota, 1800);
  assert.equal(tech.wallShieldRemaining, 800);

  // Shield stays as-is across rounds (no automatic recovery).
  const untouched = { ...tech, activeRound: null, offer: null, confirmedOptionId: null, provisionalOptionId: null };
  const nextRoundStreams = new MatchRandomStreams(808);
  const nextOffer = drawTechOffer(config, untouched, nextRoundStreams.tech("player"), 9);
  assert.equal(nextOffer.ok, true);
  assert.equal(nextOffer.offer.options.some((option) => option.familyId === "tech_d2"), false);
  assert.equal(tech.wallShieldRemaining, 800);
});

test("wall damage reduction: 加固 upgrade replaces, 修补 adds on same target, shield sees reduced damage", () => {
  let tech = freshState();
  const d1t1 = confirmFamily(tech, 3, "tech_d1");
  tech = d1t1.state;
  assert.equal(computeWallDamageReduction(tech).fixedPoint, 80);
  assert.equal(applyWallDamageReduction(tech, 500).damage, 460);

  const d1t2 = confirmFamily(tech, 6, "tech_d1");
  tech = d1t2.state;
  assert.equal(computeWallDamageReduction(tech).fixedPoint, 140);
  assert.equal(applyWallDamageReduction(tech, 500).damage, 430);

  const d3t1 = confirmFamily(tech, 3, "tech_d3");
  tech = d3t1.state;
  assert.equal(computeWallRegenPerRound(tech), 80);
  assert.equal(computeWallDamageReduction(tech).fixedPoint, 140);
  assert.equal(applyWallDamageReduction(tech, 500).damage, 430);

  const shieldState = {
    ...tech,
    wallShieldQuota: 500,
    wallShieldRemaining: 500,
  };
  const routed = applyTechWallDamage(shieldState, 500);
  assert.equal(routed.reducedDamage, 430);
  assert.equal(routed.absorbedByShield, 430);
  assert.equal(routed.overflowDamage, 0);
  assert.equal(routed.shieldRemaining, 70);

  const abnormalState = {
    ...tech,
    selected: {
      ...tech.selected,
      tech_d1: {
        ...tech.selected.tech_d1,
        tier: 3,
        effectValue: 1000,
      },
    },
  };
  const summary = computeWallDamageReduction(abnormalState);
  assert.equal(summary.fixedPoint, 1000);
  assert.equal(summary.appliedFixedPoint, TECH_FIXED_SCALE);
  assert.equal(summary.abnormal, true);
  assert.equal(applyWallDamageReduction(abnormalState, 500).damage, 1);
});

test("maxed families leave the pool; when all generic families are maxed the offer uses non-generic families", () => {
  const selectFamily = (state, familyId) => {
    let current = state;
    for (let tier = 1; tier <= 3; tier += 1) {
      const withOffer = withManualOffer(current, tier * 3, [familyId]);
      const result = confirmTech(config, withOffer);
      assert.equal(result.ok, true, result.ok ? "" : result.message);
      current = result.state;
    }
    return current;
  };

  let state = freshState();
  state = selectFamily(state, "tech_m1");
  assert.equal(state.selected.tech_m1.tier, 3);
  const drawBase = { ...state, activeRound: null, offer: null, confirmedOptionId: null, provisionalOptionId: null };
  for (let seed = 1; seed <= 30; seed += 1) {
    const streams = new MatchRandomStreams(seed);
    const result = drawTechOffer(config, drawBase, streams.tech("player"), 6);
    assert.equal(result.ok, true);
    assert.equal(result.offer.options.some((option) => option.familyId === "tech_m1"), false);
  }

  let noGeneric = freshState();
  noGeneric = selectFamily(noGeneric, "tech_g1");
  noGeneric = selectFamily(noGeneric, "tech_g3");
  assert.equal(noGeneric.selected.tech_g1.tier, 3);
  assert.equal(noGeneric.selected.tech_g3.tier, 3);
  const noGenericBase = { ...noGeneric, activeRound: null, offer: null, confirmedOptionId: null, provisionalOptionId: null };
  const result = drawTechOffer(
    config,
    noGenericBase,
    new MatchRandomStreams(606).tech("player"),
    9,
  );
  assert.equal(result.ok, true);
  assert.equal(result.offer.options.length, 3);
  assert.equal(result.offer.options.every((option) => !option.isGeneric), true);
  assert.equal(new Set(result.offer.options.map((option) => option.familyId)).size, 3);
  assert.equal(result.offer.poolStatus, "full");
});

test("replay snapshot stores selected tech/shield and new match clears all tech", () => {
  let tech = freshState();
  const cap = confirmFamily(tech, 3, "tech_g1");
  tech = cap.state;
  const shield = confirmFamily(tech, 6, "tech_d2");
  tech = shield.state;

  const snapshot = toReplayTech(tech);
  assert.deepEqual(snapshot.selected, [
    { familyId: "tech_d2", techId: "tech_d2_t1", tier: 1 },
    { familyId: "tech_g1", techId: "tech_g1_t1", tier: 1 },
  ]);
  assert.equal(snapshot.wallShieldQuota, 500);
  assert.equal(snapshot.wallShieldRemaining, 500);

  const reset = clearTechForMatchEnd();
  assert.deepEqual(reset, freshState());
  assert.equal(reset.wallShieldQuota, 0);
  assert.equal(reset.wallShieldRemaining, 0);
  assert.equal(Object.keys(reset.selected).length, 0);
});


test("F-21 12-round match has exactly three tech rounds 3/6/9 and rounds 10-12 are normal", () => {
  assert.deepEqual(techRoundNumbers(config, 12), [3, 6, 9]);
  for (const round of [1, 2, 4, 5, 7, 8, 10, 11, 12]) {
    assert.equal(isTechRound(config, round), false, `round ${round}`);
  }
  for (const round of [3, 6, 9]) {
    assert.equal(isTechRound(config, round), true, `round ${round}`);
  }
});

