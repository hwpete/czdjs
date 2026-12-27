import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RESULT_ABORT_KEEP_TEXT,
  RESULT_ABORT_NO_REWARD_TEXT,
  RESULT_DETAIL_CLOSE_LABEL,
  RESULT_DETAIL_HINT,
  RESULT_DETAIL_OPEN_LABEL,
  RESULT_DUPLICATE_NOTE,
  RESULT_FIRST_WIN_LABEL,
  RESULT_PAGE_ID,
  RESULT_POOL_EMPTY_TEXT,
  RESULT_REWARD_BONUS_FULL,
  RESULT_REWARD_BONUS_SHORT,
  RESULT_SCREEN_ID,
  RESULT_STATE_IDS,
  RESULT_TITLES,
  RESULT_UNLOCK_ACK_LABEL,
  RESULT_UNLOCK_DEX_LABEL,
  RESULT_UNLOCK_LINK_LABEL,
  RESULT_UNLOCK_SKIP_LABEL,
  RESULT_WALL_HEADING,
  buildResultView,
} from "../src/core/result/index.ts";
import {
  createMetaCatalog,
  createMetaService,
  previewMatchSettlement,
} from "../src/core/meta/index.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { createMatch } from "../src/core/match/index.ts";
import {
  RESULT_BONUS_INFO_HIT,
  RESULT_HOME_BUTTON_HEIGHT,
  RESULT_REPLAY_BUTTON_HEIGHT,
  computeResultLayout,
  createResultPage,
  drawResult,
  hitTestResult,
  openResultPage,
} from "../src/view/pages/result.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_VERSION = "2.0.2";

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
const catalog = createMetaCatalog(tables);

function deterministicRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function makeStore(platform = createLocalPlatform()) {
  const store = createSaveStore(platform, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(42),
  });
  const loaded = store.load();
  assert.equal(loaded.ok, true);
  return { platform, store };
}

function winResult(overrides = {}) {
  return {
    outcome: "player_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    aborted: false,
    abortReason: null,
    ...overrides,
  };
}

function lossResult(overrides = {}) {
  return {
    outcome: "ai_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    aborted: false,
    abortReason: null,
    ...overrides,
  };
}

function findSeed(save, predicate) {
  for (let seed = 1; seed <= 20000; seed += 1) {
    const preview = previewMatchSettlement(catalog, save, {
      matchId: `seed_${seed}`,
      outcome: "player_win",
      reason: "wall_broken",
      round: 8,
      rewardsEligible: true,
      countsStats: true,
      writesFirstWin: true,
      matchSeed: seed,
    });
    if (predicate(preview.effects)) return seed;
  }
  throw new Error("no seed found");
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
      };
      if (op === "fillText") {
        entry.text = String(args[0]);
        entry.font = this.font;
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

function renderPage(page) {
  const { context, ops } = createRecordingContext();
  page.render({
    context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  return {
    texts: ops.filter((entry) => entry.op === "fillText").map((entry) => entry.text),
    ops,
  };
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

function centerOf(target) {
  return {
    x: target.x + target.width / 2,
    y: target.y + target.height / 2,
  };
}

function insideRect(target, x, y) {
  return (
    x >= target.x &&
    x <= target.x + target.width &&
    y >= target.y &&
    y <= target.y + target.height
  );
}

test("B-15 core view: win/loss/draw/abort titles, reasons and wall ratios", () => {
  const walls = {
    player: { hp: 4200, maxHp: 5000 },
    enemy: { hp: 0, maxHp: 5000 },
  };
  const win = buildResultView({
    result: winResult(),
    walls,
    keyFormations: ["青龙偃月阵"],
  });
  assert.equal(win.screenId, RESULT_SCREEN_ID);
  assert.equal(win.stateId, RESULT_STATE_IDS.win);
  assert.equal(win.title, RESULT_TITLES.win);
  assert.equal(win.reasonLabel, "拆墙胜利");
  assert.equal(win.chipText, "拆墙胜利 · 第 8 回合");
  assert.equal(win.walls.length, 2);
  assert.equal(win.walls[0].ratioText, "84.0%");
  assert.equal(win.walls[1].ratioText, "0.0%");
  assert.equal(win.keyFormationsText, "青龙偃月阵");
  assert.equal(win.failureLines.length, 0);

  const loss = buildResultView({
    result: lossResult(),
    walls: { player: { hp: 0, maxHp: 5000 }, enemy: { hp: 2100, maxHp: 5000 } },
  });
  assert.equal(loss.stateId, RESULT_STATE_IDS.loseDraw);
  assert.equal(loss.title, RESULT_TITLES.loss);
  assert.equal(loss.reasonLabel, "城墙被破");
  assert.equal(loss.rewardVisible, false);
  assert.equal(loss.rewardRows.length, 0);
  assert.equal(loss.noRewardText, "本局无碎片奖励");
  assert.ok(loss.failureLines.some((line) => line.includes("己方城墙被破")));

  const ratioLoss = buildResultView({
    result: lossResult({ reason: "final_ratio" }),
    walls: {
      player: { hp: 1052.5, maxHp: 2500 },
      enemy: { hp: 950, maxHp: 2500 },
    },
  });
  assert.match(ratioLoss.reasonLabel, /^末轮比例负（42\.1% vs 38\.0%）$/);
  assert.ok(
    ratioLoss.failureLines.some((line) =>
      line.includes("未破墙且城墙余量比例落后"),
    ),
  );

  const draw = buildResultView({
    result: {
      ...lossResult({ reason: "double_wall", round: 5 }),
      outcome: "draw",
    },
    walls: { player: { hp: 0, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
  });
  assert.equal(draw.stateId, RESULT_STATE_IDS.loseDraw);
  assert.equal(draw.title, RESULT_TITLES.draw);
  assert.equal(draw.reasonLabel, "双方城墙同破判平");
  assert.ok(draw.failureLines.length >= 1);

  const ratioDraw = buildResultView({
    result: {
      ...lossResult({ reason: "ratio_draw", round: 10 }),
      outcome: "draw",
    },
    walls: { player: { hp: 2500, maxHp: 5000 }, enemy: { hp: 2500, maxHp: 5000 } },
  });
  assert.equal(ratioDraw.reasonLabel, "末轮比例相同判平（50.0% vs 50.0%）");

  const aborted = buildResultView({
    result: {
      ...lossResult({ reason: "quit", round: 3 }),
      outcome: "aborted",
      aborted: true,
      abortReason: "quit",
    },
  });
  assert.equal(aborted.stateId, RESULT_STATE_IDS.abort);
  assert.equal(aborted.title, RESULT_TITLES.abort);
  assert.equal(aborted.reasonLabel, "主动离局");
  assert.equal(aborted.rewardVisible, false);
  assert.equal(aborted.noRewardText, RESULT_ABORT_NO_REWARD_TEXT);
  assert.equal(aborted.abortKeepText, RESULT_ABORT_KEEP_TEXT);
  assert.equal(aborted.rewardRows.length, 0);
  assert.equal(aborted.failureLines.length, 0);

  const missingWalls = buildResultView({ result: winResult() });
  assert.equal(missingWalls.hasWalls, false);
  assert.equal(missingWalls.walls.length, 0);
});

test("B-15 failure summary uses public facts only and never fakes stats", () => {
  const view = buildResultView({
    result: lossResult({ reason: "final_ratio", round: 10 }),
    walls: {
      player: { hp: 2100, maxHp: 5000 },
      enemy: { hp: 3100, maxHp: 5000 },
    },
    details: {
      damageDealt: 1200,
      damageTaken: 1800,
      formationsFormed: 0,
      wallContribution: 800,
      shieldAbsorbed: 300,
    },
  });
  assert.ok(
    view.failureLines.some((line) => line.includes("未破墙且城墙余量比例落后")),
  );
  assert.ok(view.failureLines.some((line) => line.includes("关键阵法未兑现")));
  assert.ok(view.failureLines.some((line) => line.includes("护盾抵消")));
  assert.equal(view.detailRows.length, 4);
  assert.deepEqual(
    view.detailRows.map((row) => [row.label, row.valueText]),
    [
      ["伤害", "1200"],
      ["承伤", "1800"],
      ["成阵", "0 次"],
      ["拆墙贡献", "800"],
    ],
  );
  const emptyDetail = buildResultView({ result: lossResult() });
  assert.equal(emptyDetail.detailRows.length, 0);
  assert.equal(emptyDetail.hasDetails, false);
});

test("B-15 win rewards: fragments, first win, unlock progress and no probability/weight", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => effects.bonusRoll?.success === false);
  const page = createResultPage({
    result: winResult(),
    matchId: "b15_win_first",
    matchSeed: seed,
    walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
    meta: service,
    now: () => 1000,
  });
  const state = page.getState();
  assert.equal(state.stateId, RESULT_STATE_IDS.win);
  assert.equal(state.settlementApplied, true);
  assert.equal(state.settlementDuplicate, false);
  assert.equal(state.settleCalls, 1);
  const view = state.view;
  assert.equal(view.rewardVisible, true);
  assert.equal(view.firstWinGranted, true);
  assert.equal(view.firstWinChipText, RESULT_FIRST_WIN_LABEL);
  assert.equal(view.rewardRows.length, 2);
  assert.equal(view.fragmentsEarned, 2);
  assert.equal(state.tokenAwardVisible, true);
  assert.equal(state.tokensEarned, 5);
  assert.equal(state.tokensAfter, 5);
  assert.equal(view.tokenAwardVisible, true);
  assert.equal(view.tokenEarned, 5);
  assert.equal(view.tokenBalance, 5);
  assert.equal(view.tokenAwardText, "兵符 +5");
  assert.equal(view.tokenBalanceText, "当前余额 5");
  assert.equal(
    view.rewardRows.reduce((sum, row) => sum + row.count, 0),
    view.fragmentsEarned,
  );
  for (const row of view.rewardRows) {
    assert.ok(row.name.length > 0);
    assert.ok(row.glyph.length > 0);
    assert.match(row.progressText, /^\d+\/\d+$/);
    assert.ok(
      row.stateText === "可解锁" ||
        row.stateText === "已解锁" ||
        row.stateText.startsWith("距解锁还差 "),
    );
  }
  const rendered = renderPage(page);
  assert.ok(rendered.texts.includes(view.title));
  assert.ok(rendered.texts.includes(RESULT_WALL_HEADING));
  assert.ok(rendered.texts.includes(RESULT_REWARD_BONUS_SHORT));
  assert.ok(rendered.texts.includes(RESULT_FIRST_WIN_LABEL));
  assert.ok(rendered.texts.includes("兵符 +5"));
  assert.ok(rendered.texts.includes("当前余额 5"));
  for (const row of view.rewardRows) {
    assert.ok(
      rendered.texts.some((text) => text.includes(`${row.name}碎片`)),
      `missing fragment row for ${row.name}`,
    );
  }
  const joined = rendered.texts.join(" ");
  assert.equal(/30%|0\.30|300\/1000|权重|概率\s*\d/.test(joined), false);
  assert.equal(joined.includes(RESULT_REWARD_BONUS_FULL), false);

  // Second win in same account: first win chip must disappear.
  const page2 = createResultPage({
    result: winResult(),
    matchId: "b15_win_second",
    matchSeed: seed,
    meta: service,
  });
  assert.equal(page2.getState().view.firstWinGranted, false);
  assert.equal(page2.getState().view.firstWinChipText, null);
});

test("B-15 loss/draw/abort show no unobtained fragments and do not touch progress", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const fragmentsBefore = JSON.stringify(store.getState().save.fragments);
  const unlockedBefore = JSON.stringify(store.getState().save.unlocked);

  const lossPage = createResultPage({
    result: lossResult(),
    matchId: "b15_loss",
    walls: { player: { hp: 0, maxHp: 5000 }, enemy: { hp: 2100, maxHp: 5000 } },
    meta: service,
  });
  assert.equal(lossPage.getState().stateId, RESULT_STATE_IDS.loseDraw);
  assert.equal(lossPage.getState().view.rewardVisible, false);
  assert.equal(lossPage.getState().view.rewardRows.length, 0);
  assert.equal(lossPage.getState().view.noRewardText, "本局无碎片奖励");
  assert.equal(lossPage.getState().tokenAwardVisible, true);
  assert.equal(lossPage.getState().tokensEarned, 1);
  assert.equal(lossPage.getState().tokensAfter, 1);
  assert.equal(lossPage.getState().view.tokenAwardText, "兵符 +1");
  assert.equal(lossPage.getState().view.tokenBalanceText, "当前余额 1");
  const lossRender = renderPage(lossPage);
  assert.ok(lossRender.texts.includes("战败"));
  assert.ok(lossRender.texts.includes("本局无碎片奖励"));
  assert.ok(lossRender.texts.includes("兵符 +1"));
  assert.ok(lossRender.texts.includes("当前余额 1"));
  assert.equal(
    lossRender.texts.some((text) => text.includes("碎片 ×")),
    false,
  );
  assert.equal(lossRender.texts.some((text) => text.includes("进度 ")), false);

  const drawPage = createResultPage({
    result: {
      ...lossResult({ reason: "double_wall", round: 5 }),
      outcome: "draw",
    },
    matchId: "b15_draw",
    meta: service,
  });
  assert.equal(drawPage.getState().view.rewardRows.length, 0);
  assert.equal(drawPage.getState().view.noRewardText, "本局无碎片奖励");
  assert.equal(drawPage.getState().tokenAwardVisible, true);
  assert.equal(drawPage.getState().tokensEarned, 1);
  assert.equal(drawPage.getState().tokensAfter, 2);
  const drawRender = renderPage(drawPage);
  assert.ok(drawRender.texts.includes("平局"));
  assert.ok(drawRender.texts.includes("兵符 +1"));
  assert.ok(drawRender.texts.includes("当前余额 2"));
  assert.equal(drawRender.texts.some((text) => text.includes("碎片 ×")), false);

  // Real C-09 quit result -> aborted, no rewards, no stats.
  assert.equal(JSON.stringify(store.getState().save.fragments), fragmentsBefore);
  assert.equal(JSON.stringify(store.getState().save.unlocked), unlockedBefore);
  const stateBeforeAbort = store.getState().generation;
  const saveBeforeAbort = JSON.stringify(store.getState().save);
  const match = createMatch({
    tables,
    matchSeed: 20261220,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(0);
  const aborted = match.abort("quit", 1200);
  assert.equal(aborted.ok, true);
  const abortPage = createResultPage({
    result: aborted.result,
    matchId: "b15_quit",
    meta: service,
  });
  const abortState = abortPage.getState();
  assert.equal(abortState.stateId, RESULT_STATE_IDS.abort);
  assert.equal(abortState.title, "离局");
  assert.equal(abortState.reasonLabel, "主动离局");
  assert.equal(abortState.settlementApplied, false);
  assert.equal(abortState.fragmentsEarned, 0);
  assert.equal(abortState.view.rewardRows.length, 0);
  assert.equal(abortState.view.noRewardText, RESULT_ABORT_NO_REWARD_TEXT);
  assert.equal(abortState.view.abortKeepText, RESULT_ABORT_KEEP_TEXT);
  assert.equal(abortState.tokenAwardVisible, false);
  assert.equal(abortState.view.tokenAwardVisible, false);
  assert.equal(abortState.view.tokenAwardText, null);
  const abortRender = renderPage(abortPage);
  assert.ok(abortRender.texts.includes(RESULT_ABORT_NO_REWARD_TEXT));
  assert.ok(abortRender.texts.includes(RESULT_ABORT_KEEP_TEXT));
  assert.equal(abortRender.texts.some((text) => text.includes("兵符 +")), false);
  assert.equal(
    abortRender.texts.some((text) => text.includes("碎片 ×")),
    false,
  );

  assert.equal(store.getState().generation, stateBeforeAbort);
  assert.equal(JSON.stringify(store.getState().save), saveBeforeAbort);
  assert.equal(service.getHistory().length, 2);
  assert.equal(
    service.getHistory().some((entry) => entry.matchId === "b15_quit"),
    false,
  );
});

test("B-15 pool exhausted: no fake fragment row, no unobtained progress", () => {
  const { platform, store } = makeStore();
  const updated = store.update((draft) => {
    draft.unlocked.generals = catalog.targets.filter((t) => t.targetType === "general").map((t) => t.targetId);
    draft.unlocked.weapons = catalog.targets.filter((t) => t.targetType === "weapon").map((t) => t.targetId);
    draft.unlocked.armors = catalog.targets.filter((t) => t.targetType === "armor").map((t) => t.targetId);
  });
  assert.equal(updated.ok, true);
  const service = createMetaService({ store, platform, catalog });
  const page = createResultPage({
    result: winResult(),
    matchId: "b15_pool_empty",
    matchSeed: 7,
    meta: service,
  });
  const state = page.getState();
  assert.equal(state.view.rewardVisible, true);
  assert.equal(state.view.rewardRows.length, 0);
  assert.equal(state.view.poolExhausted, true);
  assert.equal(state.view.poolExhaustedText, RESULT_POOL_EMPTY_TEXT);
  assert.equal(state.view.rewardEmptyText, RESULT_POOL_EMPTY_TEXT);
  assert.equal(state.view.fragmentsEarned, 0);
  assert.equal(state.view.tokenAwardVisible, true);
  assert.equal(state.tokensEarned, 5);
  const rendered = renderPage(page);
  assert.ok(rendered.texts.includes(RESULT_POOL_EMPTY_TEXT));
  assert.ok(rendered.texts.includes("兵符 +5"));
  assert.ok(rendered.texts.includes("当前余额 5"));
  assert.equal(rendered.texts.some((text) => text.includes("碎片 ×")), false);
  assert.equal(rendered.texts.includes(RESULT_FIRST_WIN_LABEL), false);
});

test("B-15 repeated entry is idempotent by matchId and does not re-award", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => effects.bonusRoll?.success === true);
  const first = createResultPage({
    result: winResult(),
    matchId: "b15_idem",
    matchSeed: seed,
    meta: service,
  });
  assert.equal(first.getState().settlementApplied, true);
  assert.equal(first.getState().settlementDuplicate, false);
  const fragmentsAfterFirst = first.getState().fragmentsEarned;
  assert.ok(fragmentsAfterFirst >= 1);
  const generation = store.getState().generation;
  const saveSnapshot = JSON.stringify(store.getState().save);
  const metaAfterFirst = JSON.stringify(store.getState().save.meta);

  const second = createResultPage({
    result: winResult(),
    matchId: "b15_idem",
    matchSeed: seed,
    meta: service,
  });
  const secondState = second.getState();
  assert.equal(secondState.settlementDuplicate, true);
  assert.equal(secondState.settlementApplied, false);
  assert.equal(secondState.fragmentsEarned, 0);
  assert.equal(secondState.tokenAwardVisible, false);
  assert.equal(secondState.tokensEarned, 0);
  assert.equal(secondState.tokensAfter, 0);
  assert.equal(secondState.view.tokenAwardText, null);
  const duplicateTokenRender = renderPage(second);
  assert.equal(duplicateTokenRender.texts.some((text) => text.includes("兵符 +")), false);
  assert.equal(secondState.view.rewardRows.length, 0);
  assert.equal(secondState.view.duplicate, true);
  assert.equal(secondState.view.duplicateText, RESULT_DUPLICATE_NOTE);
  assert.equal(secondState.view.rewardEmptyText, RESULT_DUPLICATE_NOTE);
  assert.equal(store.getState().generation, generation);
  assert.equal(JSON.stringify(store.getState().save), saveSnapshot);
  assert.equal(JSON.stringify(store.getState().save.meta), metaAfterFirst);
  assert.equal(service.getHistory().length, 1);
  const secondRender = renderPage(second);
  assert.ok(
    secondRender.texts.some((text) => text.includes(RESULT_DUPLICATE_NOTE)),
  );
  assert.equal(secondRender.texts.some((text) => text.includes("碎片 ×")), false);

  // Same page enter() repeated never settles again.
  assert.equal(first.getState().settleCalls, 1);
  first.enter();
  first.enter();
  assert.equal(first.getState().settleCalls, 1);
});

test("TC-META-03 unlock queue: threshold order, acknowledge or skip, non-blocking return", () => {
  const { platform, store } = makeStore();
  const setup = store.update((draft) => {
    draft.unlocked.generals = catalog.targets.filter((t) => t.targetType === "general").map((t) => t.targetId);
    draft.unlocked.weapons = catalog.targets.filter((t) => t.targetType === "weapon" && t.targetId !== "eq_qinglongdao").map((t) => t.targetId);
    draft.unlocked.armors = catalog.targets.filter((t) => t.targetType === "armor" && t.targetId !== "eq_baguapao").map((t) => t.targetId);
    draft.fragments = { frag_eq_qinglongdao: 1, frag_eq_bagua: 2 };
  });
  assert.equal(setup.ok, true);
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => {
    if (effects.unlockQueue.length < 2) return false;
    return effects.unlockQueue.map((item) => item.targetId).includes("eq_baguapao");
  });
  const service = createMetaService({ store, platform, catalog });
  const page = createResultPage({
    result: winResult(),
    matchId: "b15_unlocks",
    matchSeed: seed,
    meta: service,
    now: () => 2000,
  });
  const state = page.getState();
  assert.equal(state.view.hasUnlocks, true);
  assert.ok(state.view.unlockQueue.length >= 2);
  assert.deepEqual(
    state.view.unlockQueue.map((item) => item.threshold),
    [...state.view.unlockQueue.map((item) => item.threshold)].sort((a, b) => a - b),
  );
  const rendered = renderPage(page);
  assert.ok(rendered.texts.some((text) => text.includes(RESULT_UNLOCK_LINK_LABEL)));

  const layout = state.layout;
  const linkPoint = centerOf(layout.unlockLinkRect);
  assert.deepEqual(hitTestResult(layout, linkPoint.x, linkPoint.y), {
    type: "unlock-link",
  });
  assert.equal(page.onInput(tapInput(linkPoint.x, linkPoint.y)), true);
  const opened = page.getState();
  assert.equal(opened.unlocksOpen, true);
  assert.equal(opened.activeUnlocks.length, state.view.unlockQueue.length);
  const dialogRender = renderPage(page);
  assert.ok(dialogRender.texts.includes(RESULT_UNLOCK_ACK_LABEL));
  assert.equal(dialogRender.texts.includes(RESULT_UNLOCK_SKIP_LABEL), false);
  assert.ok(dialogRender.texts.includes(RESULT_UNLOCK_DEX_LABEL));
  assert.ok(dialogRender.texts.includes("×"));
  assert.ok(dialogRender.texts.some((text) => text.includes("新解锁")));

  // Acknowledge first item one by one in threshold order.
  const firstTarget = opened.activeUnlocks[0].targetId;
  const ackPoint = centerOf(opened.layout.unlockAckRect);
  assert.equal(page.onInput(tapInput(ackPoint.x, ackPoint.y)), true);
  const afterAck = page.getState();
  assert.equal(afterAck.activeUnlocks.length, opened.activeUnlocks.length - 1);
  assert.deepEqual(afterAck.acknowledgedUnlockIds, [firstTarget]);
  assert.equal(afterAck.unlocksOpen, true);
  assert.equal(afterAck.events.at(-1).type, "unlock-ack");
  assert.equal(afterAck.events.at(-1).targetId, firstTarget);

  // Non-blocking return: back while dialog open skips remaining and returns home.
  assert.equal(page.handleBack(), true);
  const afterBack = page.getState();
  assert.equal(afterBack.unlocksOpen, false);
  assert.equal(afterBack.activeUnlocks.length, 0);
  assert.equal(afterBack.unlocksSkipped, true);
  assert.equal(afterBack.homeCount, 1);
  assert.equal(afterBack.events.at(-1).type, "return-home");
  assert.equal(afterBack.events.at(-1).source, "back");

  // Repeated entry with the same matchId only returns a duplicate idempotent result.
  const duplicatePage = createResultPage({
    result: winResult(),
    matchId: "b15_unlocks",
    matchSeed: seed,
    meta: service,
  });
  const duplicateState = duplicatePage.getState();
  assert.equal(duplicateState.settlementDuplicate, true);
  assert.equal(duplicateState.view.hasUnlocks, false);
  assert.equal(duplicateState.fragmentsEarned, 0);
});

test("B-15 unlock dialog skip and dex path with precomputed settlement", () => {
  const { platform, store } = makeStore();
  const setup = store.update((draft) => {
    draft.unlocked.generals = catalog.targets.filter((t) => t.targetType === "general").map((t) => t.targetId);
    draft.unlocked.weapons = catalog.targets.filter((t) => t.targetType === "weapon" && t.targetId !== "eq_qinglongdao").map((t) => t.targetId);
    draft.unlocked.armors = catalog.targets.filter((t) => t.targetType === "armor" && t.targetId !== "eq_baguapao").map((t) => t.targetId);
    draft.fragments = { frag_eq_qinglongdao: 1, frag_eq_bagua: 2 };
  });
  assert.equal(setup.ok, true);
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => {
    if (effects.unlockQueue.length < 2) return false;
    return effects.unlockQueue.map((item) => item.targetId).includes("eq_baguapao");
  });
  const service = createMetaService({ store, platform, catalog });
  const settled = service.settleMatch({
    matchId: "b15_unlocks_skip",
    outcome: "player_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    matchSeed: seed,
  });
  assert.equal(settled.ok, true);
  const page = createResultPage({
    result: winResult(),
    matchId: "b15_unlocks_skip",
    settlement: settled.value,
    onOpenDex: (event) => dexEvents.push(event),
    onUnlocksSkipped: (event) => skipEvents.push(event),
  });
  const dexEvents = [];
  const skipEvents = [];
  const layout = page.getState().layout;
  const linkPoint = centerOf(layout.unlockLinkRect);
  assert.equal(page.onInput(tapInput(linkPoint.x, linkPoint.y)), true);
  const opened = page.getState();
  assert.equal(opened.unlocksOpen, true);
  const dexPoint = centerOf(opened.layout.unlockDexRect);
  assert.equal(page.onInput(tapInput(dexPoint.x, dexPoint.y)), true);
  const afterDex = page.getState();
  assert.equal(afterDex.unlocksOpen, false);
  assert.equal(afterDex.activeUnlocks.length, 0);
  assert.equal(afterDex.unlocksSkipped, true);
  assert.equal(afterDex.dexCount, 1);
  assert.equal(skipEvents.length, 1);
  assert.equal(dexEvents.length, 1);
  assert.equal(dexEvents[0].type, "open-dex");
  assert.equal(dexEvents[0].source, "unlock-dialog");
});

test("B-15 layout matrix: all states within bounds across preferences and safe areas", () => {
  const preferencesList = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true },
  ];
  const insetsList = [
    { safeTop: 0, safeBottom: 0 },
    { safeTop: 44, safeBottom: 34 },
    { safeTop: 80, safeBottom: 68 },
  ];
  const { platform, store } = makeStore();
  const setup = store.update((draft) => {
    draft.unlocked.generals = catalog.targets.filter((t) => t.targetType === "general").map((t) => t.targetId);
    draft.unlocked.weapons = catalog.targets.filter((t) => t.targetType === "weapon" && t.targetId !== "eq_qinglongdao").map((t) => t.targetId);
    draft.unlocked.armors = catalog.targets.filter((t) => t.targetType === "armor" && t.targetId !== "eq_baguapao").map((t) => t.targetId);
    draft.fragments = { frag_eq_qinglongdao: 1, frag_eq_bagua: 2 };
  });
  assert.equal(setup.ok, true);
  const service = createMetaService({ store, platform, catalog });
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => effects.unlockQueue.length >= 2);
  const winSettled = service.settleMatch({
    matchId: "b15_layout_win",
    outcome: "player_win",
    reason: "final_ratio",
    round: 10,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    matchSeed: seed,
    wallRatios: { player: 2105, enemy: 1900 },
  });
  assert.equal(winSettled.ok, true);
  const views = [
    buildResultView({
      result: winResult({ reason: "final_ratio", round: 10 }),
      settlement: winSettled.value,
      walls: { player: { hp: 2105, maxHp: 5000 }, enemy: { hp: 1900, maxHp: 5000 } },
      keyFormations: ["青龙偃月阵"],
      details: {
        damageDealt: 3200,
        damageTaken: 2800,
        formationsFormed: 1,
        wallContribution: 3100,
      },
    }),
    buildResultView({
      result: lossResult({ reason: "final_ratio", round: 10 }),
      walls: { player: { hp: 2100, maxHp: 5000 }, enemy: { hp: 3100, maxHp: 5000 } },
      details: {
        damageDealt: 1200,
        damageTaken: 1800,
        formationsFormed: 0,
        wallContribution: 800,
      },
    }),
    buildResultView({
      result: { ...lossResult({ reason: "double_wall", round: 5 }), outcome: "draw" },
    }),
    buildResultView({
      result: {
        ...lossResult({ reason: "quit", round: 3 }),
        outcome: "aborted",
        aborted: true,
        abortReason: "quit",
      },
    }),
  ];
  for (const preferences of preferencesList) {
    const theme = createTheme(preferences);
    for (const insets of insetsList) {
      for (const view of views) {
        for (const detailExpanded of [false, true]) {
          const layout = computeResultLayout(theme, view, {
            ...insets,
            detailExpanded,
          });
          const rects = [
            layout.titleRect,
            layout.chipRect,
            layout.wallPanelRect,
            layout.rewardPanelRect,
            layout.detailToggleRect,
            layout.replayButtonRect,
            layout.homeButtonRect,
            layout.unlocksDialogRect,
          ];
          for (const target of rects) {
            assert.ok(target.x >= 0, "x within screen");
            assert.ok(target.y >= 0, "y within screen");
            assert.ok(target.x + target.width <= LOGICAL_WIDTH, "right within screen");
            assert.ok(target.y + target.height <= LOGICAL_HEIGHT, "bottom within screen");
          }
          assert.equal(layout.replayButtonRect.height, RESULT_REPLAY_BUTTON_HEIGHT);
          assert.equal(layout.homeButtonRect.height, RESULT_HOME_BUTTON_HEIGHT);
          assert.ok(layout.titleRect.y >= insets.safeTop);
          assert.ok(
            layout.homeButtonRect.y + layout.homeButtonRect.height <=
              LOGICAL_HEIGHT - insets.safeBottom,
          );
          assert.ok(layout.replayButtonRect.y + layout.replayButtonRect.height <= layout.homeButtonRect.y);
          assert.ok(layout.chipRect.y >= layout.titleRect.y + layout.titleRect.height);
          assert.ok(layout.wallPanelRect.y >= layout.chipRect.y + layout.chipRect.height);
          assert.ok(layout.rewardPanelRect.y >= layout.wallPanelRect.y + layout.wallPanelRect.height);
          assert.ok(layout.detailToggleRect.y >= layout.rewardPanelRect.y + layout.rewardPanelRect.height);
          if (detailExpanded) {
            assert.ok(layout.detailPanelRect !== null);
            assert.ok(
              layout.detailPanelRect.y + layout.detailPanelRect.height <=
                layout.replayButtonRect.y - 12,
            );
            for (const row of layout.detailRowLayouts) {
              assert.ok(row.rect.y + row.rect.height <= layout.detailPanelRect.y + layout.detailPanelRect.height);
            }
          } else {
            assert.equal(layout.detailPanelRect, null);
          }
          for (const row of layout.rewardRowLayouts) {
            assert.ok(row.rect.x >= layout.rewardPanelRect.x);
            assert.ok(row.rect.x + row.rect.width <= layout.rewardPanelRect.x + layout.rewardPanelRect.width);
            assert.ok(row.rect.y + row.rect.height <= layout.rewardPanelRect.y + layout.rewardPanelRect.height);
          }
          if (layout.bonusInfoHitRect !== null) {
            assert.equal(layout.bonusInfoHitRect.width, RESULT_BONUS_INFO_HIT);
            assert.equal(layout.bonusInfoHitRect.height, RESULT_BONUS_INFO_HIT);
            assert.ok(
              layout.bonusInfoHitRect.x + layout.bonusInfoHitRect.width <=
                layout.rewardPanelRect.x + layout.rewardPanelRect.width,
            );
            assert.ok(
              layout.bonusInfoHitRect.y + layout.bonusInfoHitRect.height <=
                layout.rewardPanelRect.y + layout.rewardPanelRect.height,
            );
          }
          for (const target of [
            layout.unlockAckRect,
            layout.unlockSkipRect,
            layout.unlockDexRect,
            layout.unlockCloseRect,
          ]) {
            assert.ok(target.height >= 88);
            assert.ok(target.x >= layout.unlocksDialogRect.x);
            assert.ok(target.x + target.width <= layout.unlocksDialogRect.x + layout.unlocksDialogRect.width);
          }
        }
      }
    }
  }
});

test("B-15 page interactions: replay, home, detail, bonus info and hit areas", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const save = store.getState().save;
  const seed = findSeed(save, (effects) => effects.bonusRoll?.success === false);
  const events = [];
  const page = createResultPage({
    result: winResult(),
    matchId: "b15_interact",
    matchSeed: seed,
    walls: { player: { hp: 4200, maxHp: 5000 }, enemy: { hp: 0, maxHp: 5000 } },
    meta: service,
    mode: "ai",
    selectedGeneralIds: ["gen_guanyu"],
    details: {
      damageDealt: 3200,
      damageTaken: 2800,
      formationsFormed: 1,
      wallContribution: 3100,
    },
    now: () => 5000,
    onReplay: (event) => events.push(event),
    onReturnHome: (event) => events.push(event),
    onEvent: (event) => events.push({ ...event, generic: true }),
  });
  assert.equal(page.id, RESULT_PAGE_ID);
  const initial = page.getState();
  assert.equal(initial.detailExpanded, false);
  assert.equal(initial.bonusInfoOpen, false);
  const initialRender = renderPage(page);
  assert.ok(initialRender.texts.includes(RESULT_DETAIL_HINT));
  assert.ok(initialRender.texts.includes(RESULT_DETAIL_OPEN_LABEL));
  assert.equal(initialRender.texts.some((text) => text.includes("拆墙贡献")), true);
  assert.equal(initialRender.texts.some((text) => text === "3200"), false);

  // Detail toggle.
  const detailPoint = centerOf(initial.layout.detailToggleRect);
  assert.deepEqual(hitTestResult(initial.layout, detailPoint.x, detailPoint.y), {
    type: "detail-toggle",
  });
  assert.equal(page.onInput(tapInput(detailPoint.x, detailPoint.y)), true);
  const expanded = page.getState();
  assert.equal(expanded.detailExpanded, true);
  assert.ok(expanded.seenStateIds.includes(RESULT_STATE_IDS.detail));
  const detailRender = renderPage(page);
  assert.ok(detailRender.texts.includes(RESULT_DETAIL_CLOSE_LABEL));
  assert.ok(detailRender.texts.includes("3200"));
  assert.ok(detailRender.texts.includes("3100"));
  assert.ok(detailRender.texts.includes("1 次"));
  // Detail rows visible within panel and above replay button.
  assert.ok(expanded.layout.detailPanelRect !== null);
  assert.ok(
    expanded.layout.detailPanelRect.y + expanded.layout.detailPanelRect.height <=
      expanded.layout.replayButtonRect.y - 12,
  );

  // Bonus info toggle shows full explanation, hides probability.
  const bonusPoint = centerOf(expanded.layout.bonusInfoHitRect);
  assert.deepEqual(
    hitTestResult(expanded.layout, bonusPoint.x, bonusPoint.y),
    { type: "bonus-info" },
  );
  assert.equal(page.onInput(tapInput(bonusPoint.x, bonusPoint.y)), true);
  const bonusState = page.getState();
  assert.equal(bonusState.bonusInfoOpen, true);
  assert.ok(bonusState.seenStateIds.includes(RESULT_STATE_IDS.bonusNote));
  const bonusRender = renderPage(page);
  assert.ok(bonusRender.texts.includes(RESULT_REWARD_BONUS_SHORT));
  assert.ok(
    bonusRender.texts.some((text) => text.includes(RESULT_REWARD_BONUS_FULL)),
  );
  const bonusJoined = bonusRender.texts.join(" ");
  assert.equal(/30%|0\.30|权重/.test(bonusJoined), false);
  // Tap elsewhere closes tooltip.
  assert.equal(page.onInput(tapInput(10, 10)), true);
  assert.equal(page.getState().bonusInfoOpen, false);

  // Replay click.
  const replayPoint = centerOf(page.getState().layout.replayButtonRect);
  assert.deepEqual(hitTestResult(page.getState().layout, replayPoint.x, replayPoint.y), {
    type: "replay",
  });
  assert.equal(page.onInput(tapInput(replayPoint.x, replayPoint.y)), true);
  const afterReplay = page.getState();
  assert.equal(afterReplay.replayCount, 1);
  assert.ok(afterReplay.seenStateIds.includes(RESULT_STATE_IDS.replay));
  const replayEvent = events.find((event) => event.type === "replay");
  assert.ok(replayEvent);
  assert.equal(replayEvent.mode, "ai");
  assert.deepEqual(replayEvent.selectedGeneralIds, ["gen_guanyu"]);
  assert.equal(replayEvent.matchId, "b15_interact");

  // Home button click.
  const homePoint = centerOf(page.getState().layout.homeButtonRect);
  assert.deepEqual(hitTestResult(page.getState().layout, homePoint.x, homePoint.y), {
    type: "home",
  });
  assert.equal(page.onInput(tapInput(homePoint.x, homePoint.y)), true);
  const homeEvent = events.find((event) => event.type === "return-home");
  assert.ok(homeEvent);
  assert.equal(homeEvent.source, "button");
  assert.equal(page.getState().homeCount, 1);

  // System back returns home.
  assert.equal(page.handleBack(), true);
  assert.equal(page.getState().homeCount, 2);
  const lastHome = events.filter((event) => event.type === "return-home").at(-1);
  assert.equal(lastHome.source, "back");
  // Generic onEvent received callbacks too.
  assert.ok(events.some((event) => event.generic === true));
});

test("B-15 openResultPage replaces the AppShell page and exposes state", () => {
  const platform = createLocalPlatform();
  const rootPage = { id: "root", render() {} };
  const app = createApp({ platform, root: rootPage });
  const page = openResultPage(app, {
    result: lossResult(),
    matchId: "b15_app",
    now: () => 0,
  });
  const appState = app.getState();
  assert.equal(appState.currentPageId, RESULT_PAGE_ID);
  assert.equal(page.id, RESULT_PAGE_ID);
  assert.equal(page.getState().stateId, RESULT_STATE_IDS.loseDraw);
  assert.equal(page.getState().settlementApplied, false);
  void drawResult;
});

test("B-15 static boundaries: no platform/network/save/payment calls", async () => {
  const sources = await Promise.all([
    readFile(path.join(ROOT, "src", "core", "result", "index.ts"), "utf8"),
    readFile(path.join(ROOT, "src", "view", "pages", "result.ts"), "utf8"),
  ]);
  for (const source of sources) {
    for (const banned of [
      "tt.",
      "wx.",
      "fetch(",
      "WebSocket",
      "requestPayment",
      "createSaveStore",
      "getSideState",
      "getSideResourceState",
      "getSideTechState",
    ]) {
      assert.equal(
        source.includes(banned),
        false,
        `result module must not reference ${banned}`,
      );
    }
  }
  assert.equal(sources[0].includes("Date.now"), false);
  assert.equal(sources[0].includes("Math.random"), false);
});

test("G-03 result tokens stay hidden for teaching and unapplied settlements", () => {
  const { platform, store } = makeStore();
  const service = createMetaService({ store, platform, catalog });
  const teachingPage = createResultPage({
    result: winResult(),
    matchId: "g03_teaching",
    kind: "teaching",
    meta: service,
  });
  const teachingState = teachingPage.getState();
  assert.equal(teachingState.settlementApplied, false);
  assert.equal(teachingState.tokenAwardVisible, false);
  assert.equal(teachingState.tokensEarned, 0);
  assert.equal(teachingState.view.tokenAwardText, null);
  const teachingRender = renderPage(teachingPage);
  assert.equal(teachingRender.texts.some((text) => text.includes("兵符 +")), false);

  const standalone = buildResultView({ result: winResult() });
  assert.equal(standalone.tokenAwardVisible, false);
  assert.equal(standalone.tokenAwardText, null);
  assert.equal(standalone.tokenBalanceText, null);
});
