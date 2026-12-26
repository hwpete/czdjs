import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  TECH_CARD_HEIGHT,
  TECH_CARD_HEIGHT_LARGE_TEXT,
  TECH_CARD_WIDTH,
  TECH_POOL_EMPTY_NOTICE,
  TECH_POOL_SHORT_NOTICE,
  TECH_READONLY_EMPTY_TEXT,
  buildTechDetailModel,
  buildTechOfferModel,
  computeTechChoiceLayout,
  computeTechDetailLayout,
  createTechChoicePage,
  createTechReadonlyPage,
  hitTestTechChoice,
  hitTestTechDetail,
  hitTestTechReadonly,
  openTechChoicePage,
  techCardDetailHitRect,
} from "../src/view/pages/index.ts";
import {
  createTechConfig,
  createTechState,
  drawTechOffer,
} from "../src/core/tech/index.ts";
import { MatchRandomStreams } from "../src/core/rng/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createApp } from "../src/app/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SYS = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};
const SAFE_TOP = 44;
const SAFE_BOTTOM = 34;

async function readTables() {
  const tables = {};
  for (const name of [
    "techs",
    "mode_params",
    "barracks",
    "economy_params",
    "map",
    "characters",
    "units",
    "generals",
    "name_recipes",
  ]) {
    tables[name] = JSON.parse(
      await readFile(
        path.join(ROOT, "config/generated/tables", `${name}.json`),
        "utf8",
      ),
    );
  }
  return tables;
}

const tables = await readTables();
const config = createTechConfig(tables);

function freshOffer(seed = 12345, round = 3) {
  const streams = new MatchRandomStreams(seed);
  const result = drawTechOffer(
    config,
    createTechState(),
    streams.tech("player"),
    round,
  );
  assert.equal(result.ok, true);
  return result;
}

function createRecordingContext() {
  const ops = [];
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
    restore() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillText(text, x, y) {
      ops.push({
        text: String(text),
        x,
        y,
        fillStyle: this.fillStyle,
        font: this.font,
        align: this.textAlign,
        baseline: this.textBaseline,
      });
    },
  };
  return {
    context,
    ops,
    texts() {
      return ops.map((entry) => entry.text);
    },
  };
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

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function tapRect(page, rect) {
  const point = center(rect);
  return page.onInput(touch("tap", point.x, point.y, 10));
}

function tapPoint(page, x, y) {
  return page.onInput(touch("tap", x, y, 10));
}

function render(page) {
  const recorder = createRecordingContext();
  const viewport = computeViewport(DEFAULT_SYS);
  page.render({
    context: recorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  return recorder;
}

function layoutInput(model, extra = {}) {
  return {
    round: model.round || 3,
    roundsTotal: 10,
    phaseLabel: "科技",
    gold: 24,
    foodUsed: 5,
    foodCap: 24,
    remainingSeconds: 9,
    options: { safeTop: SAFE_TOP, safeBottom: SAFE_BOTTOM },
    ...extra,
  };
}

function makePage(options = {}) {
  const remaining = { value: 9 };
  const page = createTechChoicePage({
    config,
    state:
      options.state ??
      freshOffer(options.seed ?? 12345, options.round ?? 3).state,
    tables,
    prepScene: options.prepScene,
    systemInfo: DEFAULT_SYS,
    remainingSeconds: () => remaining.value,
    ...options.pageOptions,
  });
  return { page, remaining };
}

function rowOption(familyId, tier, currentTier, isDefault = false) {
  const family = config.family(familyId);
  const row = config.rowForTier(familyId, tier);
  assert.ok(family && row);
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

function makeStateWithOffer(offer, overrides = {}) {
  return {
    ...createTechState(),
    activeRound: offer.round,
    offer: Object.freeze(offer),
    ...overrides,
  };
}

test("SCR-06 opens with three cards, default badge and shared countdown (UI-AC-22)", () => {
  const { offer, state } = freshOffer(777, 3);
  const { page } = makePage({ state });
  const info = page.getState();
  assert.equal(info.stateId, "SCR06-T01");
  assert.equal(info.round, 3);
  assert.equal(info.cards.length, 3);
  assert.equal(info.countdownUrgent, false);
  assert.equal(info.remainingText, "09s");
  const defaults = info.cards.filter((card) => card.isDefault);
  assert.equal(defaults.length, 1);
  assert.equal(defaults[0].optionId, offer.defaultOptionId);
  assert.equal(defaults[0].direction, "generic");
  assert.ok(info.cards.every((card) => card.state === "normal"));
  const texts = render(page).texts();
  for (const expected of [
    "选择科技",
    "默认项：未选时自动采用",
    "默认",
    "确认科技并锁定本回合",
    "确认后立即锁定本回合，不可改选",
    "关闭不确认，倒计时继续 · 到点自动采用暂选/默认项",
    "详情 ›",
    "第 3/12 回合 · 科技",
    "金 24 · 粮 5/24",
    "09s",
  ]) {
    assert.ok(texts.includes(expected), `missing text: ${expected}`);
  }
  for (const card of info.cards) {
    assert.ok(texts.includes(card.name));
    assert.ok(texts.includes(card.directionTierText));
    assert.ok(texts.includes(card.effectText));
    assert.ok(texts.includes(card.targetText));
  }
  const attackCard = info.cards.find(
    (card) => card.effectType === "attack_pct" || card.effectType === "hp_pct",
  );
  assert.ok(attackCard);
  assert.match(attackCard.effectText, /^(攻击|生命) \+/);
  const defaultCard = info.cards.find((card) => card.isDefault);
  assert.ok(defaultCard.effectText.length > 0);
  assert.ok(defaultCard.targetLabel.length > 0);
});

test("SCR-06 tap card = provisional preview only, no gains (SCR06-T02)", () => {
  const { state } = freshOffer(778, 3);
  const { page } = makePage({ state });
  const card = page.getState().cards.find((item) => !item.isDefault);
  const layout = page.getState().layout;
  const index = page
    .getState()
    .cards.findIndex((item) => item.optionId === card.optionId);
  tapRect(page, layout.cardRects[index]);
  const info = page.getState();
  assert.equal(info.stateId, "SCR06-T02");
  assert.equal(info.provisionalOptionId, card.optionId);
  assert.equal(info.confirmedOptionId, null);
  assert.equal(info.cards[index].state, "provisional");
  const techState = page.getSession().getState();
  assert.deepEqual(techState.selected, {});
  assert.equal(techState.wallShieldQuota, 0);
  assert.equal(techState.wallShieldRemaining, 0);
  assert.equal(techState.confirmedOptionId, null);
  const texts = render(page).texts();
  assert.ok(texts.includes("暂选"));
  assert.equal(info.cards[index].tierChangeText.startsWith("未拥有 → "), true);
  const defaultIndex = info.cards.findIndex((item) => item.isDefault);
  tapRect(page, layout.cardRects[defaultIndex]);
  const switched = page.getState();
  assert.equal(switched.provisionalOptionId, info.cards[defaultIndex].optionId);
  assert.equal(switched.cards[defaultIndex].state, "provisional");
  assert.equal(switched.cards[index].state, "normal");
});

test("SCR-06 close does not confirm or abandon; reopen keeps provisional and timer (UI-AC-23)", () => {
  const { state } = freshOffer(779, 3);
  const closes = [];
  const { page, remaining } = makePage({
    state,
    pageOptions: { onClose: (event) => closes.push(event) },
  });
  const card = page.getState().cards.find((item) => !item.isDefault);
  const index = page
    .getState()
    .cards.findIndex((item) => item.optionId === card.optionId);
  tapRect(page, page.getState().layout.cardRects[index]);
  remaining.value = 7;
  tapRect(page, page.getState().layout.closeHitRect);
  assert.equal(closes.length, 1);
  assert.equal(closes[0].reason, "close");
  let info = page.getState();
  assert.equal(info.closed, true);
  assert.equal(info.stateId, "SCR06-T06");
  assert.equal(info.panelClosed, true);
  assert.equal(info.provisionalOptionId, card.optionId);
  assert.equal(info.confirmedOptionId, null);
  assert.equal(info.remainingText, "07s");
  assert.deepEqual(page.getSession().getState().selected, {});
  page.reopen();
  info = page.getState();
  assert.equal(info.closed, false);
  assert.equal(info.panelClosed, false);
  assert.equal(info.stateId, "SCR06-T02");
  assert.equal(info.provisionalOptionId, card.optionId);
  assert.equal(info.remainingText, "07s");
  assert.equal(info.cards[index].state, "provisional");
  const texts = render(page).texts();
  assert.ok(texts.includes("暂选"));
  assert.ok(texts.includes("07s"));
});

test("SCR-06 closes via backdrop tap or slow press on close after selecting/confirming", () => {
  const { state } = freshOffer(871, 3);
  const closes = [];
  const { page } = makePage({
    state,
    pageOptions: { onClose: (event) => closes.push(event) },
  });
  const layout = page.getState().layout;
  tapRect(page, layout.cardRects[0]);
  assert.ok(page.getState().provisionalOptionId);
  tapPoint(page, layout.panelRect.x - 4, layout.panelRect.y + 40);
  assert.equal(closes.length, 1);
  assert.equal(closes[0].reason, "close");
  assert.equal(page.getState().closed, true);
  assert.ok(page.getState().provisionalOptionId);

  const second = freshOffer(872, 3);
  const secondCloses = [];
  const { page: confirmed } = makePage({
    state: second.state,
    pageOptions: { onClose: (event) => secondCloses.push(event) },
  });
  const confirmedLayout = confirmed.getState().layout;
  tapRect(confirmed, confirmedLayout.cardRects[0]);
  tapRect(confirmed, confirmedLayout.confirmButton);
  assert.equal(confirmed.getState().confirmed, true);
  const closePoint = center(confirmed.getState().layout.closeHitRect);
  confirmed.onInput(touch("longPress", closePoint.x, closePoint.y, 500, 420));
  assert.equal(secondCloses.length, 1);
  assert.equal(confirmed.getState().closed, true);
  assert.equal(confirmed.getState().confirmed, true);
});

test("SCR-06 confirm applies provisional and locks other cards (SCR06-T03, UI-AC-26)", () => {
  const { state } = freshOffer(780, 3);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const cards = page.getState().cards;
  const nonDefaultIndex = cards.findIndex((item) => !item.isDefault);
  const defaultIndex = cards.findIndex((item) => item.isDefault);
  const layout = page.getState().layout;
  tapRect(page, layout.cardRects[nonDefaultIndex]);
  tapRect(page, layout.confirmButton);
  let info = page.getState();
  assert.equal(info.stateId, "SCR06-T03");
  assert.equal(info.confirmedOptionId, cards[nonDefaultIndex].optionId);
  assert.equal(info.provisionalOptionId, cards[nonDefaultIndex].optionId);
  assert.equal(info.cards[nonDefaultIndex].state, "confirmed");
  assert.equal(info.cards[defaultIndex].state, "disabled");
  assert.equal(resolves.length, 1);
  assert.equal(resolves[0].trigger, "confirm");
  assert.equal(resolves[0].applied, true);
  assert.equal(resolves[0].tech.techId, cards[nonDefaultIndex].optionId);
  assert.equal(
    page.getSession().getState().selected[cards[nonDefaultIndex].familyId].techId,
    cards[nonDefaultIndex].optionId,
  );
  const texts = render(page).texts();
  assert.ok(texts.includes("已确认"));
  assert.ok(texts.includes("本轮科技已生效，不可改选"));
  assert.ok(texts.includes("关闭面板返回备战 · 已选科技可在只读页查看"));
  const beforeSelected = page.getSession().getState().selected;
  tapRect(page, layout.cardRects[defaultIndex]);
  const firstCenter = center(layout.cardRects[0]);
  tapPoint(page, firstCenter.x, firstCenter.y);
  tapRect(page, layout.confirmButton);
  info = page.getState();
  assert.equal(info.confirmedOptionId, cards[nonDefaultIndex].optionId);
  assert.equal(info.cards[defaultIndex].state, "disabled");
  assert.equal(
    page.getSession().getState().selected[cards[nonDefaultIndex].familyId].techId,
    cards[nonDefaultIndex].optionId,
  );
  assert.equal(
    page.getSession().getState().selected[cards[defaultIndex].familyId],
    undefined,
  );
  assert.equal(resolves.length, 1, "no duplicate confirm event");
  assert.deepEqual(page.getSession().getState().selected, beforeSelected);
});

test("SCR-06 confirm with no provisional applies the default item (UI-AC-25)", () => {
  const { state, offer } = freshOffer(781, 3);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const layout = page.getState().layout;
  tapRect(page, layout.confirmButton);
  const info = page.getState();
  assert.equal(info.confirmedOptionId, offer.defaultOptionId);
  assert.equal(info.stateId, "SCR06-T03");
  const defaultCard = info.cards.find((card) => card.isDefault);
  assert.equal(defaultCard.state, "confirmed");
  assert.equal(resolves[0].trigger, "confirm");
  assert.equal(resolves[0].tech.techId, offer.defaultOptionId);
});

test("SCR-06 timeout with provisional auto-confirms it (SCR06-T04, UI-AC-24)", () => {
  const { state } = freshOffer(782, 3);
  const resolves = [];
  const { page, remaining } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const card = page.getState().cards.find((item) => !item.isDefault);
  const index = page
    .getState()
    .cards.findIndex((item) => item.optionId === card.optionId);
  tapRect(page, page.getState().layout.cardRects[index]);
  remaining.value = 0;
  const result = page.handleDeadline();
  assert.equal(result.ok, true);
  assert.equal(result.applied, true);
  assert.equal(result.trigger, "timeout");
  const info = page.getState();
  assert.equal(info.stateId, "SCR06-T04");
  assert.equal(info.confirmedOptionId, card.optionId);
  assert.equal(info.cards[index].state, "confirmed");
  assert.equal(info.remainingText, "00s");
  assert.equal(info.countdownUrgent, true);
  assert.equal(info.banner.text, `已自动确认暂选科技：${card.name}`);
  assert.equal(resolves.length, 1);
  assert.equal(resolves[0].trigger, "timeout");
  assert.equal(resolves[0].usedProvisional, true);
  assert.equal(resolves[0].tech.techId, card.optionId);
  const texts = render(page).texts();
  assert.ok(texts.includes(`已自动确认暂选科技：${card.name}`));
  page.handleDeadline();
  assert.equal(resolves.length, 1, "already resolved does not duplicate");
});

test("SCR-06 timeout without provisional applies default and announces it (SCR06-T05, UI-AC-25)", () => {
  const { state, offer } = freshOffer(783, 3);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const result = page.handleDeadline();
  assert.equal(result.ok, true);
  assert.equal(result.applied, true);
  const info = page.getState();
  assert.equal(info.stateId, "SCR06-T05");
  assert.equal(info.confirmedOptionId, offer.defaultOptionId);
  const defaultCard = info.cards.find((card) => card.isDefault);
  assert.equal(info.banner.text, `已应用默认项：${defaultCard.name}`);
  assert.equal(resolves.length, 1);
  assert.equal(resolves[0].trigger, "timeout");
  assert.equal(resolves[0].usedProvisional, false);
  const texts = render(page).texts();
  assert.ok(texts.includes(`已应用默认项：${defaultCard.name}`));
  assert.ok(texts.includes("已确认"));
});

test("SCR-06 early lock commits provisional atomically; repeated lock is idempotent (TC-TECH-01)", () => {
  const { state } = freshOffer(784, 6);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const card = page.getState().cards.find((item) => !item.isDefault);
  const index = page
    .getState()
    .cards.findIndex((item) => item.optionId === card.optionId);
  tapRect(page, page.getState().layout.cardRects[index]);
  const result = page.handleLock();
  assert.equal(result.ok, true);
  assert.equal(result.applied, true);
  assert.equal(result.trigger, "lock");
  const info = page.getState();
  assert.equal(info.stateId, "SCR06-T03");
  assert.equal(info.confirmedOptionId, card.optionId);
  assert.equal(info.banner.text, `已随锁定确认暂选科技：${card.name}`);
  assert.equal(resolves.length, 1);
  assert.equal(resolves[0].trigger, "lock");
  assert.equal(resolves[0].usedProvisional, true);
  const selectedSnapshot = JSON.stringify(page.getSession().getState().selected);
  const again = page.handleLock();
  assert.equal(again.ok, true);
  assert.equal(again.applied, false);
  assert.equal(again.alreadyConfirmed, true);
  assert.equal(
    JSON.stringify(page.getSession().getState().selected),
    selectedSnapshot,
  );
  assert.equal(resolves.length, 1);
});

test("SCR-06 early lock without provisional uses the default item", () => {
  const { state, offer } = freshOffer(785, 9);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const result = page.handleLock();
  assert.equal(result.ok, true);
  assert.equal(result.applied, true);
  const info = page.getState();
  assert.equal(info.confirmedOptionId, offer.defaultOptionId);
  assert.equal(resolves[0].usedProvisional, false);
  const defaultCard = info.cards.find((card) => card.isDefault);
  assert.equal(info.banner.text, `已随锁定应用默认项：${defaultCard.name}`);
});

test("OVL-05 detail opens by button or long press, closes without confirm/abandon, timer untouched (UI-AC-49/72)", () => {
  const { state } = freshOffer(786, 3);
  const closes = [];
  const { page, remaining } = makePage({
    state,
    pageOptions: { onClose: (event) => closes.push(event) },
  });
  const cards = page.getState().cards;
  const index = cards.findIndex((item) => !item.isDefault);
  const layout = page.getState().layout;
  const cardRect = layout.cardRects[index];
  const detailHit = techCardDetailHitRect(cardRect);
  assert.equal(detailHit.width, 88);
  assert.equal(detailHit.height, 88);
  const hit = hitTestTechChoice(
    layout,
    cards,
    center(detailHit).x,
    center(detailHit).y,
  );
  assert.equal(hit.type, "card-detail");
  remaining.value = 8;
  tapRect(page, detailHit);
  let info = page.getState();
  assert.equal(info.detailOpen, true);
  assert.equal(info.detailOptionId, cards[index].optionId);
  assert.equal(info.detail.name, cards[index].name);
  assert.equal(info.provisionalOptionId, null);
  assert.equal(info.confirmedOptionId, null);
  assert.equal(info.remainingText, "08s");
  const detailLayout = info.detailLayout;
  assert.equal(detailLayout.overlayId, "OVL-05");
  const detailTexts = render(page).texts();
  for (const expected of [
    "科技详情",
    cards[index].name,
    cards[index].directionTierText,
    cards[index].effectText,
    cards[index].targetLabel,
    "方向 · 等级",
    "档位变化",
    "差值",
    "叠加",
    "同类型加算；同名替换旧档",
    "时长",
    "本局",
    "生效",
    "确认后本轮（不追补已结算）",
    "点空白或关闭收起 · 关闭 ≠ 确认/放弃，计时不重置",
    "确认科技并锁定本回合",
  ]) {
    assert.ok(detailTexts.includes(expected), `missing detail text: ${expected}`);
  }
  tapPoint(page, 10, LOGICAL_HEIGHT - 20);
  info = page.getState();
  assert.equal(info.detailOpen, false);
  assert.equal(info.provisionalOptionId, null);
  assert.equal(info.confirmedOptionId, null);
  assert.equal(info.remainingText, "08s");
  assert.equal(closes.length, 0);
  assert.deepEqual(page.getSession().getState().selected, {});

  const longPressPoint = { x: cardRect.x + 40, y: cardRect.y + 60 };
  page.onInput(touch("longPress", longPressPoint.x, longPressPoint.y, 400, 400));
  info = page.getState();
  assert.equal(info.detailOpen, true);
  assert.equal(info.provisionalOptionId, null);
  remaining.value = 6;
  tapRect(page, info.detailLayout.closeHitRect);
  info = page.getState();
  assert.equal(info.detailOpen, false);
  assert.equal(info.remainingText, "06s");
  assert.equal(info.provisionalOptionId, null);
});

test("OVL-05 confirm button confirms that card and closes detail; confirmed detail is read-only", () => {
  const { state } = freshOffer(787, 3);
  const resolves = [];
  const { page } = makePage({
    state,
    pageOptions: { onResolve: (event) => resolves.push(event) },
  });
  const cards = page.getState().cards;
  const index = cards.findIndex((item) => !item.isDefault);
  const layout = page.getState().layout;
  tapRect(page, techCardDetailHitRect(layout.cardRects[index]));
  let info = page.getState();
  tapRect(page, info.detailLayout.confirmButton);
  info = page.getState();
  assert.equal(info.detailOpen, false);
  assert.equal(info.confirmedOptionId, cards[index].optionId);
  assert.equal(info.confirmed, true);
  assert.equal(resolves.length, 1);
  assert.equal(resolves[0].trigger, "confirm");
  assert.equal(resolves[0].tech.techId, cards[index].optionId);
  const confirmedLayout = page.getState().layout;
  tapRect(page, techCardDetailHitRect(confirmedLayout.cardRects[index]));
  info = page.getState();
  assert.equal(info.detailOpen, true);
  assert.equal(info.detail.confirmed, true);
  assert.equal(info.detail.canConfirm, false);
  const detailLayout = info.detailLayout;
  assert.equal(detailLayout.confirmLabel, "已确认");
  assert.equal(detailLayout.confirmDisabled, true);
  const before = page.getState().confirmedOptionId;
  const hit = hitTestTechDetail(
    detailLayout,
    center(detailLayout.confirmButton).x,
    center(detailLayout.confirmButton).y,
  );
  assert.equal(hit.type, "inside");
  tapRect(page, detailLayout.confirmButton);
  assert.equal(page.getState().confirmedOptionId, before);
  assert.equal(resolves.length, 1);
});

test("same-family upgrade shows replacement (not stack) in card, detail and state (UI-AC-27)", () => {
  const m1t1 = config.rowForTier("tech_m1", 1);
  const selected = Object.freeze({
    tech_m1: Object.freeze({
      familyId: "tech_m1",
      techId: m1t1.id,
      name: m1t1.name,
      direction: m1t1.direction,
      isGeneric: m1t1.isGeneric,
      tier: 1,
      effectType: m1t1.effectType,
      effectValue: m1t1.effectValue,
      appliesTo: m1t1.appliesTo,
    }),
  });
  const offer = {
    round: 6,
    options: Object.freeze([
      rowOption("tech_g3", 1, 0, true),
      rowOption("tech_m1", 2, 1, false),
      rowOption("tech_d1", 1, 0, false),
    ]),
    defaultOptionId: "tech_g3_t1",
    poolStatus: "full",
  };
  const state = makeStateWithOffer(offer, { selected });
  const { page } = makePage({ state });
  const info = page.getState();
  const upgradeCard = info.cards.find(
    (card) => card.optionId === "tech_m1_t2",
  );
  assert.ok(upgradeCard);
  assert.equal(upgradeCard.upgrade, true);
  assert.equal(upgradeCard.tierChangeText, "当前 T1 → T2（替换旧档）");
  assert.equal(upgradeCard.deltaText, "+6%");
  assert.equal(upgradeCard.effectText, "攻击 +14%");
  const layout = info.layout;
  const upgradeIndex = info.cards.findIndex(
    (card) => card.optionId === "tech_m1_t2",
  );
  tapRect(page, layout.cardRects[upgradeIndex]);
  tapRect(page, page.getState().layout.confirmButton);
  const techState = page.getSession().getState();
  assert.equal(techState.selected.tech_m1.tier, 2);
  assert.equal(techState.selected.tech_m1.effectValue, 140);
  assert.equal(techState.selected.tech_m1.techId, "tech_m1_t2");
  assert.equal(Object.keys(techState.selected).length, 1);
  const detailState = makeStateWithOffer(offer, { selected });
  const detailModel = buildTechDetailModel(
    config,
    detailState,
    "tech_m1_t2",
    tables,
  );
  assert.ok(detailModel);
  assert.equal(
    detailModel.rows.find((row) => row.label === "档位变化").value,
    "当前 T1 → T2（替换旧档）",
  );
  assert.equal(
    detailModel.rows.find((row) => row.label === "差值").value,
    "较当前档 +6%",
  );
  const detailLayout = computeTechDetailLayout(createTheme(), detailModel, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
  });
  assert.ok(detailLayout.cardRect.y >= SAFE_TOP + 88);
  assert.ok(
    detailLayout.cardRect.y + detailLayout.cardRect.height <=
      LOGICAL_HEIGHT - SAFE_BOTTOM,
  );
});

test("SCR-06 pool short and empty states degrade without crashing (SCR06-T07, UI-AC-28)", () => {
  const shortOffer = {
    round: 3,
    options: Object.freeze([
      rowOption("tech_g1", 1, 0, true),
      rowOption("tech_m1", 1, 0, false),
    ]),
    defaultOptionId: "tech_g1_t1",
    poolStatus: "short",
  };
  const shortState = makeStateWithOffer(shortOffer);
  const shortPage = makePage({ state: shortState }).page;
  let info = shortPage.getState();
  assert.equal(info.stateId, "SCR06-T07");
  assert.equal(info.cards.length, 2);
  assert.equal(info.banner.text, TECH_POOL_SHORT_NOTICE);
  assert.equal(info.layout.confirmDisabled, false);
  let texts = render(shortPage).texts();
  assert.ok(texts.includes(TECH_POOL_SHORT_NOTICE));
  assert.ok(texts.includes("默认项：未选时自动采用"));
  tapRect(shortPage, info.layout.confirmButton);
  assert.equal(shortPage.getState().confirmedOptionId, "tech_g1_t1");
  assert.equal(shortPage.getState().stateId, "SCR06-T03");

  const emptyOffer = {
    round: 3,
    options: Object.freeze([]),
    defaultOptionId: null,
    poolStatus: "empty",
  };
  const emptyState = makeStateWithOffer(emptyOffer);
  const emptyPage = makePage({ state: emptyState }).page;
  info = emptyPage.getState();
  assert.equal(info.stateId, "SCR06-T07");
  assert.equal(info.cards.length, 0);
  assert.equal(info.banner.text, TECH_POOL_EMPTY_NOTICE);
  assert.equal(info.layout.confirmDisabled, true);
  texts = render(emptyPage).texts();
  assert.ok(texts.includes(TECH_POOL_EMPTY_NOTICE));
  tapRect(emptyPage, info.layout.confirmButton);
  assert.equal(emptyPage.getState().confirmedOptionId, null);
  const timeoutResult = emptyPage.handleDeadline();
  assert.equal(timeoutResult.ok, true);
  assert.equal(timeoutResult.applied, false);
  assert.equal(emptyPage.getState().banner.text, TECH_POOL_EMPTY_NOTICE);
});

test("SCR-05i read-only list shows only confirmed techs with count and applied state", () => {
  const m1t2 = config.rowForTier("tech_m1", 2);
  const d1t1 = config.rowForTier("tech_d1", 1);
  const selected = {
    tech_m1: {
      familyId: "tech_m1",
      techId: m1t2.id,
      name: m1t2.name,
      direction: m1t2.direction,
      isGeneric: m1t2.isGeneric,
      tier: 2,
      effectType: m1t2.effectType,
      effectValue: m1t2.effectValue,
      appliesTo: m1t2.appliesTo,
    },
    tech_d1: {
      familyId: "tech_d1",
      techId: d1t1.id,
      name: d1t1.name,
      direction: d1t1.direction,
      isGeneric: d1t1.isGeneric,
      tier: 1,
      effectType: d1t1.effectType,
      effectValue: d1t1.effectValue,
      appliesTo: d1t1.appliesTo,
    },
  };
  const closes = [];
  const page = createTechReadonlyPage({
    techState: { ...createTechState(), selected },
    tables,
    systemInfo: DEFAULT_SYS,
    onClose: (event) => closes.push(event),
  });
  let info = page.getState();
  assert.equal(info.stateId, "SCR05I-V01");
  assert.equal(info.count, 2);
  assert.equal(info.items[0].name, "强弩");
  assert.equal(info.items[0].directionTierText, "军事 · T2");
  assert.equal(info.items[0].effectText, "攻击 +14%");
  assert.equal(info.items[0].targetText, "适用对象：远程兵种");
  assert.equal(info.items[1].name, "加固");
  assert.equal(info.items[1].directionTierText, "城防 · T1");
  assert.equal(info.items[1].effectText, "城墙减伤 +8%");
  assert.equal(info.items[1].targetText, "适用对象：己方城墙");
  const texts = render(page).texts();
  for (const expected of [
    "已选科技",
    "已生效科技 · 2 项",
    "强弩",
    "军事 · T2",
    "攻击 +14%",
    "适用对象：远程兵种",
    "加固",
    "城防 · T1",
    "城墙减伤 +8%",
    "适用对象：己方城墙",
    "已生效",
    "只读查看 · 关闭返回备战",
    "关闭",
  ]) {
    assert.ok(texts.includes(expected), `missing readonly text: ${expected}`);
  }
  const joined = texts.join("");
  assert.ok(joined.includes("只读查看：只列已生效科技，不展示候选科技"));
  assert.ok(joined.includes("暂无已生效科技"));
  assert.equal(texts.includes("暂选"), false);
  assert.equal(texts.includes("默认"), false);
  assert.equal(texts.includes("确认科技"), false);
  const count = info.count;
  tapPoint(page, 5, 5);
  info = page.getState();
  assert.equal(info.closed, true);
  assert.equal(info.count, count);
  assert.equal(closes.length, 1);
  assert.equal(closes[0].reason, "backdrop");
});

test("SCR-05i empty state shows explicit empty copy and hides candidates (SCR05I-V02)", () => {
  const closes = [];
  const page = createTechReadonlyPage({
    techState: createTechState(),
    tables,
    systemInfo: DEFAULT_SYS,
    onClose: (event) => closes.push(event),
  });
  let info = page.getState();
  assert.equal(info.stateId, "SCR05I-V02");
  assert.equal(info.empty, true);
  assert.equal(info.count, 0);
  const texts = render(page).texts();
  assert.ok(texts.includes("已选科技"));
  assert.ok(texts.includes("已生效科技 · 0 项"));
  assert.ok(texts.includes(TECH_READONLY_EMPTY_TEXT));
  assert.ok(texts.includes("只读查看 · 关闭返回备战"));
  for (const name of [
    "强弩",
    "铁壁",
    "锋矢",
    "精耕",
    "广屯",
    "丰仓",
    "加固",
    "瓮城",
    "修补",
    "扩军",
    "军费",
  ]) {
    assert.equal(texts.includes(name), false, `candidate tech ${name} must not show`);
  }
  assert.equal(texts.includes("默认"), false);
  const layout = info.layout;
  tapRect(page, layout.closeButton);
  info = page.getState();
  assert.equal(info.closed, true);
  assert.equal(closes.length, 1);
  assert.equal(closes[0].reason, "close-button");
});

test("SCR-05i close paths (icon, button, backdrop, system back) all close", () => {
  for (const kind of ["icon", "button", "backdrop", "system"]) {
    const closes = [];
    const page = createTechReadonlyPage({
      techState: {
        ...createTechState(),
        selected: {
          tech_g1: {
            familyId: "tech_g1",
            techId: "tech_g1_t1",
            name: "扩军",
            direction: "generic",
            isGeneric: true,
            tier: 1,
            effectType: "food_cap_add",
            effectValue: 4000,
            appliesTo: null,
          },
        },
      },
      tables,
      systemInfo: DEFAULT_SYS,
      onClose: (event) => closes.push(event),
    });
    const layout = page.getState().layout;
    if (kind === "icon") {
      tapRect(page, layout.closeHitRect);
    } else if (kind === "button") {
      tapRect(page, layout.closeButton);
    } else if (kind === "backdrop") {
      tapPoint(page, 5, 5);
    } else {
      assert.equal(page.handleBack(), true);
    }
    assert.equal(page.getState().closed, true, kind);
    assert.equal(closes.length, 1, kind);
    assert.equal(
      closes[0].reason,
      kind === "icon"
        ? "close-icon"
        : kind === "button"
          ? "close-button"
          : kind === "backdrop"
            ? "backdrop"
            : "system",
    );
  }
});

test("layout budgets: 3 cards fit, 88px targets, large text and detail stay inside viewport", () => {
  const { state } = freshOffer(799, 3);
  const model = buildTechOfferModel(config, state, tables);
  for (const theme of [
    createTheme(),
    createTheme({ largeText: true }),
    createTheme({ highContrast: true }),
  ]) {
    const layout = computeTechChoiceLayout(theme, model, layoutInput(model));
    assert.equal(layout.cardRects.length, 3);
    assert.equal(layout.cardRects[0].width, TECH_CARD_WIDTH);
    assert.equal(layout.cardRects[0].y, layout.cardRects[1].y);
    assert.ok(layout.cardRects[0].x >= 0);
    assert.ok(
      layout.cardRects[2].x + layout.cardRects[2].width <= LOGICAL_WIDTH,
    );
    for (let i = 1; i < layout.cardRects.length; i += 1) {
      assert.ok(
        layout.cardRects[i - 1].x + layout.cardRects[i - 1].width <=
          layout.cardRects[i].x,
      );
    }
    assert.ok(layout.panelRect.y >= SAFE_TOP + 88);
    assert.ok(
      layout.panelRect.y + layout.panelRect.height <=
        LOGICAL_HEIGHT - SAFE_BOTTOM,
    );
    assert.equal(layout.confirmButton.height, 88);
    assert.equal(layout.closeHitRect.width, 88);
    assert.equal(layout.closeHitRect.height, 88);
    assert.ok(
      layout.closeHitRect.x + layout.closeHitRect.width <=
        LOGICAL_WIDTH - 16,
    );
    assert.ok(layout.timerRect.x + layout.timerRect.width <= layout.closeHitRect.x);
    const cardHeight = theme.preferences.largeText
      ? TECH_CARD_HEIGHT_LARGE_TEXT
      : TECH_CARD_HEIGHT;
    assert.equal(layout.cardRects[0].height, cardHeight);
    for (const rect of layout.cardRects) {
      const hit = techCardDetailHitRect(rect);
      assert.equal(hit.width, 88);
      assert.equal(hit.height, 88);
      assert.ok(hit.x >= rect.x && hit.x + hit.width <= rect.x + rect.width);
      assert.ok(hit.y >= rect.y && hit.y + hit.height <= rect.y + rect.height);
    }
    assert.ok(
      layout.footnoteLines[1].y + layout.footnoteLines[1].size <=
        layout.panelRect.y + layout.panelRect.height,
    );
  }
  const detailModel = buildTechDetailModel(
    config,
    state,
    state.offer.options[0].optionId,
    tables,
  );
  const detailLayout = computeTechDetailLayout(
    createTheme({ largeText: true }),
    detailModel,
    {
      safeTop: SAFE_TOP,
      safeBottom: SAFE_BOTTOM,
    },
  );
  assert.ok(detailLayout.maskRect.y >= SAFE_TOP + 88);
  assert.ok(detailLayout.cardRect.y >= SAFE_TOP + 88);
  assert.ok(
    detailLayout.cardRect.y + detailLayout.cardRect.height <=
      LOGICAL_HEIGHT - SAFE_BOTTOM,
  );
  assert.equal(detailLayout.confirmButton.height, 88);
  assert.equal(detailLayout.closeHitRect.width, 88);
  assert.equal(detailLayout.closeHitRect.height, 88);
});

test("readonly layout targets stay 88px and inside viewport for 3 techs", () => {
  const rows = ["tech_m1", "tech_d1", "tech_g1"].map((familyId) => {
    const row = config.rowForTier(familyId, 1);
    return {
      familyId,
      techId: row.id,
      name: row.name,
      direction: row.direction,
      tier: 1,
      effectType: row.effectType,
      effectValue: row.effectValue,
      appliesTo: row.appliesTo,
    };
  });
  const page = createTechReadonlyPage({
    selected: Object.fromEntries(rows.map((row) => [row.familyId, row])),
    tables,
    systemInfo: DEFAULT_SYS,
  });
  const info = page.getState();
  assert.equal(info.count, 3);
  const layout = info.layout;
  assert.ok(layout.cardRect.y >= SAFE_TOP);
  assert.ok(
    layout.cardRect.y + layout.cardRect.height <= LOGICAL_HEIGHT - SAFE_BOTTOM,
  );
  assert.equal(layout.closeButton.height, 88);
  assert.equal(layout.closeHitRect.width, 88);
  assert.equal(layout.closeHitRect.height, 88);
  const outside = hitTestTechReadonly(layout, 5, 5);
  assert.equal(outside.type, "close");
  assert.equal(outside.source, "backdrop");
});

test("openTechChoicePage integrates with the app shell and local platform", () => {
  const platform = createLocalPlatform();
  let clock = 0;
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
    runOnce() {
      const entries = [...pending.entries()];
      pending.clear();
      for (const [, callback] of entries) callback(clock);
    },
  };
  const app = createApp({
    platform,
    scheduler,
    now: () => clock,
  });
  app.boot();
  const { state } = freshOffer(800, 3);
  let resolved = 0;
  const page = openTechChoicePage(app, {
    state,
    tables,
    systemInfo: DEFAULT_SYS,
    remainingSeconds: () => 9,
    onResolve: () => {
      resolved += 1;
    },
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "SCR-06");
  const layout = page.getState().layout;
  const confirm = center(layout.confirmButton);
  platform.emitTouch("start", {
    changedTouches: [{ identifier: 1, screenX: confirm.x * 0.5, screenY: confirm.y * 0.5 }],
  });
  platform.emitTouch("end", {
    changedTouches: [{ identifier: 1, screenX: confirm.x * 0.5, screenY: confirm.y * 0.5 }],
  });
  assert.equal(resolved, 1);
  assert.equal(page.getState().confirmed, true);
  app.dispose();
});

test("tech view modules keep platform/network/payment boundaries", async () => {
  const techSource = await readFile(
    path.join(ROOT, "src/view/pages/tech.ts"),
    "utf8",
  );
  const readonlySource = await readFile(
    path.join(ROOT, "src/view/pages/tech-readonly.ts"),
    "utf8",
  );
  const combined = `${techSource}\n${readonlySource}`;
  assert.equal(/from ".*platform\/douyin/.test(combined), false);
  assert.equal(/from ".*core\/barracks/.test(combined), false);
  assert.equal(
    /\b(requestPayment|requestMidasPayment|tt\.pay|wx\.requestPayment|tt\.login|wx\.login)\b/.test(
      combined,
    ),
    false,
  );
  assert.equal(/from ".*core\/save/.test(combined), false);
  assert.equal(combined.includes("功能暂未实现"), false);
  assert.equal(combined.includes("敬请期待"), false);
});
