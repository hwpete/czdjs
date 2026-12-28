import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CombatEngine,
  createCombatConfig,
} from "../src/core/combat/index.ts";
import {
  createBarracksConfig,
  createSideResourceState,
  effectiveDrawPool,
  refreshSlot,
} from "../src/core/barracks/index.ts";
import {
  confirmTech,
  createTechConfig,
  createTechState,
  getUnitTechModifiers,
  computeWallRegenPerRound,
  computeWallDamageBonusPct,
} from "../src/core/tech/index.ts";
import {
  createMetaCatalog,
  previewMatchSettlement,
} from "../src/core/meta/index.ts";
import { computeEnvelopeDigest, createDefaultSave, inspectRawSave, sealEnvelope, serializeEnvelope } from "../src/core/save/index.ts";
import { createMatch } from "../src/core/match/index.ts";
import { createRecordedMatch, runReplay } from "../src/core/replay/match.ts";
import { createReplayEnvironment } from "../src/core/replay/match.ts";
import { offsetToAxial } from "../src/core/hex/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"));
  }
  return tables;
}

const tables = await readAllTables();
const config = createCombatConfig(tables);
const d06CombatTables = {
  ...tables,
  mode_params: tables.mode_params.map((row) =>
    row.key === "backline_melee_evade_enabled" ||
    row.key === "formation_march_attack_allowed"
      ? { ...row, value: false }
      : row,
  ),
};
const d06CombatConfig = createCombatConfig(d06CombatTables);
const techConfig = createTechConfig(tables);
const barracksConfig = createBarracksConfig(tables);

function ax(col, row) {
  const coord = offsetToAxial(col, row);
  return { q: coord.q, r: coord.r };
}

function unit(id, side, refId, col, row, extra = {}) {
  return {
    id,
    side,
    kind: refId.startsWith("gen_") ? "general" : "unit",
    refId,
    confirmSeq: 1,
    cell: ax(col, row),
    ...extra,
  };
}

function makeEngine(allyUnits = [], enemyUnits = [], options = {}) {
  return new CombatEngine(d06CombatConfig, {
    ...options,
    sides: {
      ally: { units: allyUnits, ...(options.allySetup ?? {}) },
      enemy: { units: enemyUnits, ...(options.enemySetup ?? {}) },
    },
  });
}

function stepN(engine, count) {
  const results = [];
  for (let index = 0; index < count; index += 1) results.push(engine.stepTick());
  return results;
}

function techStateWith(techId) {
  const row = techConfig.row(techId);
  const family = techConfig.family(row.familyId);
  const selected = {};
  for (let tier = 1; tier < row.tier; tier += 1) {
    const prev = techConfig.rowForTier(row.familyId, tier);
    selected[row.familyId] = {
      familyId: prev.familyId,
      techId: prev.id,
      name: prev.name,
      direction: prev.direction,
      isGeneric: prev.isGeneric,
      tier: prev.tier,
      effectType: prev.effectType,
      effectValue: prev.effectValue,
      appliesTo: prev.appliesTo,
    };
  }
  const state = { ...createTechState(), selected };
  const offer = {
    round: 3,
    options: [
      {
        optionId: row.id,
        familyId: row.familyId,
        techId: row.id,
        name: row.name,
        direction: row.direction,
        isGeneric: row.isGeneric,
        currentTier: row.tier - 1,
        tier: row.tier,
        effectType: row.effectType,
        effectValue: row.effectValue,
        appliesTo: row.appliesTo,
        defaultWeight: row.defaultWeight,
        isDefault: true,
      },
    ],
    defaultOptionId: row.id,
    poolStatus: "full",
  };
  const withOffer = { ...state, activeRound: 3, offer };
  const result = confirmTech(techConfig, withOffer, row.id);
  assert.equal(result.ok, true);
  return result.state;
}

test("D-06 data: 31-sheet config exposes 9 units/15 generals/30 equipment/15 skills/13 tech families", () => {
  assert.equal(tables.units.length, 9);
  assert.equal(tables.unit_traits.length, 9);
  assert.equal(tables.unit_progression.length, 6);
  assert.equal(tables.generals.length, 15);
  assert.equal(tables.general_progression.length, 6);
  const expectedProgression = [
    [0, 0, 0, 4],
    [1, 4, 4, 10],
    [2, 8, 8, 20],
    [3, 12, 12, 35],
    [4, 16, 16, 60],
    [5, 20, 20, 0],
  ];
  assert.deepEqual(
    tables.unit_progression.map((row) => [
      row.star,
      row.hp_pct,
      row.attack_pct,
      row.upgrade_tokens,
    ]),
    expectedProgression,
  );
  assert.deepEqual(
    tables.general_progression.map((row) => [
      row.star,
      row.hp_pct,
      row.attack_pct,
      row.upgrade_tokens,
    ]),
    expectedProgression,
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((star) => config.progressionStep("unit", star)?.hpPct),
    [0, 4, 8, 12, 16, 20],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((star) => config.progressionStep("general", star)?.attackPct),
    [0, 4, 8, 12, 16, 20],
  );
  assert.equal(tables.formations.length, 15);
  assert.equal(tables.formation_slots.length, 82);
  assert.equal(tables.equipment.length, 30);
  assert.equal(tables.equipment_effects.length, 12);
  assert.equal(tables.general_skills.length, 15);
  assert.equal(tables.general_skill_effects.length, 11);
  assert.equal(tables.techs.length, 39);
  assert.equal(tables.characters.length, 39);
  assert.equal(tables.name_recipes.length, 34);
  assert.equal(tables.drops_unlocks.length, 45);
  assert.equal(tables.battle_modifiers.length, 39);
  assert.equal(tables.acceptance_metrics.length, 28);
  assert.equal(tables.ai_params.length, 35);
  assert.equal(config.units.length, 9);
  assert.equal(config.generals.length, 15);
  assert.equal(config.equipment.size, 30);
  assert.equal(config.generalSkills.size, 15);
  assert.equal(config.traits.size, 9);
  assert.equal(config.modifierCaps.totalReduceCapFixed, 800);
  assert.equal(config.modifierCaps.killNextAttackStacks, false);
  for (const unitDef of config.units) {
    assert.ok(unitDef.traitId);
    assert.ok(config.trait(unitDef.traitId));
    assert.ok(unitDef.tags.length > 0);
  }
  for (const general of config.generals) {
    assert.ok(general.skillId);
    assert.ok(config.generalSkill(general.id));
  }
});

test("D-06 unit traits: shield ward/wall, anti-cavalry, armor pierce, long shot, ram cap", () => {
  // shield_ward: ranged damage -20% (10 vs 40 def => 7 base => 5)
  const ward = makeEngine(
    [unit("d", "ally", "unit_daodun", 10, 15)],
    [unit("g", "enemy", "unit_gongbing", 10, 14, { attackIntervalPct: 100 })],
  );
  const wardTick = stepN(ward, 13).flatMap((t) => t.unitHits).find((h) => h.unitId === "d");
  assert.equal(wardTick.damage, 5);

  // shield_wall: melee damage -30% (12 vs 55 def => 7 base => 4)
  const wall = makeEngine(
    [unit("z", "ally", "unit_zhongdun", 10, 15)],
    [unit("c", "enemy", "unit_changqiang", 10, 14, { attackIntervalPct: 100 })],
  );
  const wallTick = stepN(wall, 11).flatMap((t) => t.unitHits).find((h) => h.unitId === "z");
  assert.equal(wallTick.damage, 4);

  // anti_cavalry: +30% vs cavalry (12 vs 15 def => 10 base => 13)
  const anti = makeEngine(
    [unit("q", "ally", "unit_qibing", 10, 15, { attackIntervalPct: 100 })],
    [unit("c", "enemy", "unit_changqiang", 10, 14, { attackIntervalPct: 100 })],
  );
  const antiTick = stepN(anti, 10).flatMap((t) => t.unitHits).find((h) => h.unitId === "q");
  assert.equal(antiTick.damage, 13);

  // armor_pierce: 25% defense ignore (17 vs 40 def => eff 30 => 13)
  const pierce = makeEngine(
    [unit("d", "ally", "unit_daodun", 10, 15)],
    [unit("j", "enemy", "unit_jibing", 10, 14, { attackIntervalPct: 100 })],
  );
  const pierceTick = stepN(pierce, 16).flatMap((t) => t.unitHits).find((h) => h.unitId === "d");
  assert.equal(pierceTick.damage, 13);

  // long_shot: distance >=4 +15% (10 vs 40 def => 7 base => 8)
  const longShot = makeEngine(
    [unit("c", "ally", "unit_changqiang", 10, 16)],
    [unit("g", "enemy", "unit_gongbing", 10, 11, { attackIntervalPct: 100 })],
  );
  const longTick = stepN(longShot, 13).flatMap((t) => t.unitHits).find((h) => h.unitId === "c");
  // base floor(10*100/120)=8; *1.15=9
  assert.equal(longTick.damage, 9);

  // ram_armor: single hit <= 15% max HP (160*0.15=24)
  const ram = makeEngine(
    [unit("c", "ally", "unit_chongche", 10, 15)],
    [unit("g", "enemy", "unit_gongbing", 10, 14, { attackPctFixed: 99900, attackIntervalPct: 100 })],
  );
  const ramTick = stepN(ram, 13).flatMap((t) => t.unitHits).find((h) => h.unitId === "c");
  assert.ok(ramTick.damage <= 24, `ram cap got ${ramTick.damage}`);
});

test("D-06 precision consecutive hits and backline charge target preference", () => {
  // precision: nubing 15 vs gongbing 10 def => 13 base; 2nd +8% => 14; 3rd +16% => 15
  const precision = makeEngine(
    [unit("n", "ally", "unit_nubing", 10, 15, { attackIntervalPct: 100 })],
    [unit("g", "enemy", "unit_gongbing", 10, 11, { hpPctFixed: 100000, attackIntervalPct: 1000 })],
  );
  const hits = stepN(precision, 45)
    .flatMap((t) => t.unitHits)
    .filter((h) => h.unitId === "g")
    .map((h) => h.damage);
  assert.ok(hits.length >= 3);
  assert.equal(hits[0], 13);
  assert.equal(hits[1], 14);
  assert.equal(hits[2], 15);

  // backline_charge: qibing prefers back-tag target when both in range
  const backline = makeEngine(
    [unit("q", "ally", "unit_qibing", 10, 15, { attackIntervalPct: 100 })],
    [
      unit("front", "enemy", "unit_daodun", 10, 14, { hpPctFixed: 100000, attackIntervalPct: 1000 }),
      unit("back", "enemy", "unit_gongbing", 11, 14, { hpPctFixed: 100000, attackIntervalPct: 1000 }),
    ],
  );
  const firstAttack = stepN(backline, 10).flatMap((t) => t.attacks).find((a) => a.attackerId === "q");
  assert.equal(firstAttack.targetId, "back");
});

test("D-06 stars: unit and general 0-5 star progression adds +4% HP/ATK per star", () => {
  const unitDef = config.unit("unit_daodun");
  const generalDef = config.general("gen_guanyu");
  assert.ok(unitDef);
  assert.ok(generalDef);
  for (let star = 0; star <= 5; star += 1) {
    const engine = makeEngine(
      [
        unit("d", "ally", "unit_daodun", 10, 15, { star }),
        unit("g", "ally", "gen_guanyu", 11, 15, { star }),
      ],
      [],
    );
    const state = engine.getState();
    const daodun = state.units.find((u) => u.id === "d");
    const guanyu = state.units.find((u) => u.id === "g");
    assert.ok(daodun);
    assert.ok(guanyu);
    const multiplierHundredths = 100 + star * 4;
    assert.equal(
      daodun.maxHp,
      Math.floor((unitDef.hp * multiplierHundredths) / 100),
    );
    assert.equal(
      daodun.attack,
      Math.floor((unitDef.attack * multiplierHundredths) / 100),
    );
    assert.equal(
      guanyu.maxHp,
      Math.floor((generalDef.hp * multiplierHundredths) / 100),
    );
    assert.equal(
      guanyu.attack,
      Math.floor((generalDef.attack * multiplierHundredths) / 100),
    );
    assert.equal(daodun.star, star);
    assert.equal(guanyu.star, star);
  }
  const aiDefault = makeEngine(
    [],
    [unit("ai", "enemy", "unit_daodun", 10, 14)],
  ).getState().units.find((item) => item.id === "ai");
  assert.ok(aiDefault);
  assert.equal(aiDefault.star, 0);
  assert.equal(aiDefault.maxHp, unitDef.hp);
  assert.equal(aiDefault.attack, unitDef.attack);
});

test("D-06 shared surname chars: pool includes shared char and synthesis matches multiple generals", () => {
  const state = createSideResourceState(barracksConfig, {
    selectedGenerals: ["gen_caocao", "gen_caoren"],
  });
  const pool = effectiveDrawPool(barracksConfig, state);
  const shared = pool.find((entry) => entry.id === "char_cao");
  assert.ok(shared, "shared surname char is in the pool");
  assert.equal(shared.generalId, null);

  // Put char_caocao in slot 0, then refresh slot 1 to draw shared char_cao -> synthesizes gen_caocao.
  const baseState = {
    ...state,
    barracksSlots: Object.freeze(["char_caocao", "char_nong", null, null, null, null, null, null]),
  };
  const poolNow = effectiveDrawPool(barracksConfig, baseState);
  const ordered = poolNow
    .filter((entry) => entry.weight > 0)
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const total = ordered.reduce((sum, entry) => sum + entry.weight, 0);
  const bucket = Math.floor(0x100000000 / total);
  let cumulative = 0;
  let target = 0;
  for (const entry of ordered) {
    if (entry.id === "char_cao") break;
    cumulative += entry.weight;
    target += entry.weight;
  }
  const raw = target * bucket + 1;
  const stream = { nextUint32: () => raw };
  const refreshed = refreshSlot(baseState, barracksConfig, stream, 1);
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.synthesis?.generalId, "gen_caocao");
  assert.equal(refreshed.state.barracksSlots[0], "gen_caocao");
});

test("D-06 equipment mechanics: execute, last stand, first hit, damage cap, reduce, wall bonus", () => {
  // execute: guanyu + qinglongdao vs low HP target (<=35%) => +25%
  const execute = makeEngine(
    [unit("g", "ally", "gen_guanyu", 10, 15, { equipmentIds: ["eq_qinglongdao"], attackIntervalPct: 100 })],
    [unit("d", "enemy", "unit_daodun", 10, 14, { hp: 30, attackIntervalPct: 1000 })],
  );
  const execHit = stepN(execute, 10).flatMap((t) => t.unitHits).find((h) => h.unitId === "d");
  // base floor(30*100/140)=21; *1.25=26
  assert.equal(execHit.damage, 26);

  // last stand: guanyu + xuantiejia survives lethal once at 1 HP
  const lastStand = makeEngine(
    [unit("g", "ally", "gen_guanyu", 10, 15, { equipmentIds: ["eq_xuantiejia"], hp: 1 })],
    [unit("e", "enemy", "unit_changqiang", 10, 14, { attackPctFixed: 99900, attackIntervalPct: 100 })],
  );
  const lsTick = stepN(lastStand, 10);
  const hit = lsTick.flatMap((t) => t.unitHits).find((h) => h.unitId === "g");
  assert.equal(hit.killed, false);
  assert.equal(hit.hpAfter, 1);
  assert.equal(lastStand.getState().units.find((u) => u.id === "g").lastStandUsed, true);

  // first hit bonus: zhugeliang + yushan first attack +35%
  const firstHit = makeEngine(
    [unit("z", "ally", "gen_zhugeliang", 10, 15, { equipmentIds: ["eq_yushan"], attackIntervalPct: 100 })],
    [unit("c", "enemy", "unit_changqiang", 10, 11, { hpPctFixed: 100000, attackIntervalPct: 1000 })],
  );
  const fhHits = stepN(firstHit, 26).flatMap((t) => t.unitHits).filter((h) => h.unitId === "c");
  // base floor(22*100/120)=18; first *1.35=24; second 18
  assert.equal(fhHits[0].damage, 24);
  assert.equal(fhHits[1].damage, 18);

  // damage cap: liubei + rende cap 15% max HP (240*0.15=36)
  const cap = makeEngine(
    [unit("l", "ally", "gen_liubei", 10, 15, { equipmentIds: ["eq_rende"] })],
    [unit("e", "enemy", "unit_changqiang", 10, 14, { attackPctFixed: 99900, attackIntervalPct: 100 })],
  );
  const capHit = stepN(cap, 10).flatMap((t) => t.unitHits).find((h) => h.unitId === "l");
  assert.ok(capHit.damage <= 36, `cap got ${capHit.damage}`);

  // reduce from tag: zhangfei + hubaojia takes -20% melee
  const reduce = makeEngine(
    [unit("z", "ally", "gen_zhangfei", 10, 15, { equipmentIds: ["eq_hubaojia"] })],
    [unit("e", "enemy", "unit_changqiang", 10, 14, { attackIntervalPct: 100 })],
  );
  const reduceHit = stepN(reduce, 11).flatMap((t) => t.unitHits).find((h) => h.unitId === "z");
  // base floor(12*100/150)=8; *0.8=6
  assert.equal(reduceHit.damage, 6);

  // wall bonus: zhouyu + jiaowei +25% wall damage
  const wall = makeEngine(
    [unit("z", "ally", "gen_zhouyu", 10, 3, { equipmentIds: ["eq_jiaowei"], attackIntervalPct: 100 })],
    [],
    { allySetup: { wallHp: 5000 } },
  );
  const wallHit = stepN(wall, 13).flatMap((t) => t.wallHits).find((h) => h.side === "enemy");
  assert.ok(wallHit);
  // base floor(25*500/1000)=12; wall_damage_pct 100; *1.25=15
  assert.equal(wallHit.baseDamage, 15);
});

test("D-06 general skills: always active in formed and straggler states", () => {
  // liubei round start heal 5% (240*0.05=12)
  const liubei = makeEngine(
    [unit("l", "ally", "gen_liubei", 10, 15, { hp: 100 })],
    [],
  );
  liubei.startRound({ round: 1 });
  const tick = liubei.stepTick();
  assert.equal(tick.roundStartHeals.length, 1);
  assert.equal(tick.roundStartHeals[0].amount, 12);
  assert.equal(liubei.getState().units.find((u) => u.id === "l").hp, 112);

  // xiahoudun last stand once
  const xhd = makeEngine(
    [unit("x", "ally", "gen_xiahoudun", 10, 15, { hp: 1 })],
    [unit("e", "enemy", "unit_changqiang", 10, 14, { attackPctFixed: 99900, attackIntervalPct: 100 })],
  );
  const xhdHit = stepN(xhd, 10).flatMap((t) => t.unitHits).find((h) => h.unitId === "x");
  assert.equal(xhdHit.killed, false);
  assert.equal(xhdHit.hpAfter, 1);

  // caoren first hit reduce 25%: base floor(12*100/135)=8; *0.75=6
  const caoren = makeEngine(
    [unit("c", "ally", "gen_caoren", 10, 15)],
    [unit("e", "enemy", "unit_changqiang", 10, 14, { attackIntervalPct: 100 })],
  );
  const cHits = stepN(caoren, 22).flatMap((t) => t.unitHits).filter((h) => h.unitId === "c");
  assert.equal(cHits[0].damage, 5);
  assert.equal(cHits[1].damage, 7);

  // sunquan first hit bonus 25%: base floor(25*100/140)=17; *1.25=21
  const sunquan = makeEngine(
    [unit("s", "ally", "gen_sunquan", 10, 15, { attackIntervalPct: 100 })],
    [unit("d", "enemy", "unit_daodun", 10, 14, { hpPctFixed: 100000, attackIntervalPct: 1000 })],
  );
  const sHits = stepN(sunquan, 22).flatMap((t) => t.unitHits).filter((h) => h.unitId === "d");
  assert.equal(sHits[0].damage, 21);
  assert.equal(sHits[1].damage, 17);
});

test("D-06 tech optimization: wall regen, wall damage bonus, tag:all hp, tag:ranged attack", () => {
  const regenState = techStateWith("tech_d3_t1");
  assert.equal(computeWallRegenPerRound(regenState), 80);
  const regenEngine = makeEngine([], [], {
    round: 4,
    allySetup: { wallHp: 4000, wallHpMax: 5000, techState: regenState },
  });
  regenEngine.startRound({ round: 4 });
  const regenTick = regenEngine.stepTick();
  assert.equal(regenTick.repairs.length, 1);
  assert.equal(regenTick.repairs[0].amount, 80);
  assert.equal(regenEngine.getState().walls.ally.wallHp, 4080);

  // wall_damage_bonus_pct: chongche 8 attack, coef 0.5 => 4; wall_damage_pct 400 => 16; +20% => 19
  const siegeState = techStateWith("tech_m5_t1");
  assert.equal(computeWallDamageBonusPct(siegeState, ["front", "melee", "siege"]), 200);
  const siege = makeEngine(
    [unit("c", "ally", "unit_chongche", 10, 3, { attackIntervalPct: 100 })],
    [],
    { allySetup: { techState: siegeState } },
  );
  const siegeHit = stepN(siege, 17).flatMap((t) => t.wallHits).find((h) => h.side === "enemy");
  assert.equal(siegeHit.baseDamage, 19);

  // tag:all hp_pct (扩军 5%) applies to all units
  const allHp = techStateWith("tech_g1_t1");
  assert.equal(getUnitTechModifiers(allHp, "unit_daodun", ["front", "melee", "shield"]).hpPctFixed, 50);
  assert.equal(getUnitTechModifiers(allHp, "unit_gongbing", ["back", "ranged"]).hpPctFixed, 50);
  // tag:ranged attack_pct (强弩 8%) only ranged
  const ranged = techStateWith("tech_m1_t1");
  assert.equal(getUnitTechModifiers(ranged, "unit_gongbing", ["back", "ranged"]).attackPctFixed, 80);
  assert.equal(getUnitTechModifiers(ranged, "unit_daodun", ["front", "melee", "shield"]).attackPctFixed, 0);
});

test("D-06 wall repair triggers at most 9 times over rounds 4-12", () => {
  const regenState = techStateWith("tech_d3_t3");
  const engine = makeEngine([], [], {
    allySetup: { wallHp: 1000, wallHpMax: 5000, techState: regenState },
  });
  let total = 0;
  for (let round = 4; round <= 12; round += 1) {
    engine.startRound({ round });
    const tick = engine.stepTick();
    total += tick.repairs.reduce((sum, item) => sum + item.amount, 0);
  }
  assert.equal(total, 9 * 260);
  assert.equal(engine.getState().walls.ally.wallHp, 1000 + 9 * 260);
});

test("D-06 save migration adds progression defaults and tokens settle per match", () => {
  const base = createDefaultSave({ playerId: "local_legacy", nickname: "旧档0001" });
  const legacy = { ...base, save_version: 1 };
  delete legacy.progression;
  const unsigned = {
    format: "czdjs.save",
    config_version: "2.0.3",
    generation: 1,
    data: legacy,
    settled_match_ids: [],
  };
  const raw = JSON.stringify({ ...unsigned, digest: computeEnvelopeDigest(unsigned) });
  const inspected = inspectRawSave(raw);
  assert.equal(inspected.state, "valid");
  assert.equal(inspected.migratedFrom, 1);
  assert.equal(inspected.envelope.data.save_version, 4);
  assert.deepEqual(inspected.envelope.data.progression, {
    unit_stars: {},
    general_stars: {},
    tokens: 0,
  });

  const catalog = createMetaCatalog(tables);
  const save = createDefaultSave({ playerId: "local_tokens", nickname: "兵符0001" });
  const win = previewMatchSettlement(catalog, save, {
    matchId: "token_win",
    outcome: "player_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    matchSeed: 7,
  });
  assert.equal(win.effects.tokenAward.earned, 5); // 3 win + 2 first win
  assert.equal(win.save.progression.tokens, 5);
  const draw = previewMatchSettlement(catalog, save, {
    matchId: "token_draw",
    outcome: "draw",
    reason: "ratio_draw",
    round: 12,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    matchSeed: 7,
  });
  assert.equal(draw.effects.tokenAward.earned, 1);
  assert.equal(draw.save.progression.tokens, 1);
});

test("D-06 replay determinism with equipment and stars", () => {
  const env = createReplayEnvironment("2.1.3", "0".repeat(64));
  const recorded = createRecordedMatch({
    tables,
    matchSeed: 20261226,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
    playerEquipment: { gen_guanyu: { weapon: "eq_qinglongdao", armor: "eq_xuantiejia" } },
    playerUnitStars: { unit_daodun: 2 },
    playerGeneralStars: { gen_guanyu: 1 },
    configVersion: env.configVersion,
    configDigest: env.configDigest,
  });
  recorded.start(0);
  assert.deepEqual(recorded.getOpeningSnapshot()?.player.stars, {
    unit: { unit_daodun: 2 },
    general: { gen_guanyu: 1 },
  });
  let now = 0;
  for (let guard = 0; guard < 50000; guard += 1) {
    now += 100;
    recorded.update(now);
    const state = recorded.getState();
    if (state.phase === "prep") {
      recorded.lock("player", now);
    }
    if (recorded.getResult() !== null) break;
  }
  const replay = recorded.buildReplay();
  const run = runReplay(replay, { tables, environment: env });
  assert.equal(run.ok, true, run.ok ? "" : run.message);
});
