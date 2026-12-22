import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PREP_TEAM_COLLAPSED_LIMIT,
  PREP_TEAM_TOUCH_SIZE,
  computePrepLayoutForScene,
  computePrepTeamBarsLayout,
  createDefaultPrepScene,
  createPrepActionsPage,
  createPrepSession,
  drawPrep,
  hitTestPrepTeamBars,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import {
  createBarracksConfig,
  createSideResourceState,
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
const DEFAULT_SYS = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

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

function touch(type, x, y, timestamp = 0, durationMs = 0, pointerId = 1) {
  return {
    type,
    x,
    y,
    screenX: x,
    screenY: y,
    pointerId,
    timestamp,
    durationMs,
  };
}

function createRecordingContext() {
  return {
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
    translate() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    rect() {},
    clip() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillText() {},
  };
}

function renderPage(page, now = 0, systemInfo = DEFAULT_SYS) {
  page.render({
    context: createRecordingContext(),
    viewport: computeViewport(systemInfo),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
}

function makeUnit(index, overrides = {}) {
  return {
    id: `ally_unit_${index}`,
    kind: "unit",
    refId: "unit_daodun",
    sourceCardId: "char_daodun",
    foodSlot: 1,
    status: "pending_entry",
    cell: null,
    ...overrides,
  };
}

function stateWith(options = {}) {
  const base = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  return {
    ...base,
    ...options,
  };
}

function makePage(options = {}) {
  const clock = options.clock ?? createClock();
  const events = [];
  const cameras = [];
  const session = createPrepSession({
    config,
    selectedGenerals: ["gen_guanyu"],
    now: clock.now,
    ...options.sessionOptions,
  });
  const page = createPrepActionsPage({
    session,
    systemInfo: DEFAULT_SYS,
    now: clock.now,
    tables,
    selectedGeneralIds: ["gen_guanyu"],
    onAction(event) {
      events.push(event);
    },
    onCameraChange(camera) {
      cameras.push(camera);
    },
    ...options.pageOptions,
  });
  renderPage(page, clock.now());
  return { page, session, clock, events, cameras };
}

function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test("F-12 侧边队伍栏固定左右阵营、命中 ≥88 且不遮挡关键区域", () => {
  const theme = createTheme();
  const scene = createDefaultPrepScene();
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop: 44,
    safeBottom: 34,
  });
  const bars = computePrepTeamBarsLayout(theme, layout, scene);
  assert.ok(bars.enemy.railRect.x < LOGICAL_WIDTH / 2, "敌方栏在左侧");
  assert.ok(bars.ally.railRect.x > LOGICAL_WIDTH / 2, "我方栏在右侧");
  assert.equal(Object.hasOwn(bars, "zoom"), false);
  for (const side of [bars.ally, bars.enemy]) {
    assert.equal(Object.hasOwn(side, "zoomButtonRect"), false);
    assert.equal(Object.hasOwn(side, "zoomHitRect"), false);
    assert.ok(side.headerHitRect.width >= PREP_TEAM_TOUCH_SIZE);
    assert.ok(side.headerHitRect.height >= PREP_TEAM_TOUCH_SIZE);
    assert.ok(side.headerHitRect.x >= 0);
    assert.ok(side.headerHitRect.x + side.headerHitRect.width <= LOGICAL_WIDTH + 1e-6);
    assert.ok(side.headerHitRect.y >= 0);
    assert.ok(side.headerHitRect.y + side.headerHitRect.height <= LOGICAL_HEIGHT + 1e-6);
    assert.ok(side.railRect.y >= layout.enemyWallBandRect.y + layout.enemyWallBandRect.height);
    assert.ok(side.railRect.y + side.railRect.height <= layout.allyWallBandRect.y);
    assert.ok(side.railRect.y + side.railRect.height <= layout.farmRect.y);
    assert.ok(side.railRect.y >= layout.topBarRect.y + layout.topBarRect.height);
  }
});

test("F-12 仅显示本回合出战队伍，不显示农民；城墙侧排序正确", () => {
  const allyUnits = [
    makeUnit(1, { cell: { col: 5, row: 22 }, status: "on_field" }),
    makeUnit(2, { cell: { col: 2, row: 26 }, status: "on_field" }),
    makeUnit(3, { status: "pending_entry", cell: null }),
    {
      id: "ally_general_4",
      kind: "general",
      refId: "gen_guanyu",
      sourceCardId: "gen_guanyu",
      foodSlot: 2,
      status: "awaiting_spawn",
      cell: null,
    },
  ];
  const farmSlots = [
    Object.freeze({ farmerId: "ally_farmer_5", plantedRound: 1 }),
    Object.freeze({ farmerId: "ally_farmer_6", plantedRound: 1 }),
  ];
  const { session } = makePage({
    sessionOptions: {
      state: stateWith({ units: allyUnits, farmSlots }),
      enemyTokens: [
        { col: 4, row: 12, glyph: "枪", side: "enemy", kind: "unit" },
        { col: 9, row: 3, glyph: "刀", side: "enemy", kind: "unit" },
        { col: 2, row: 7, glyph: "关", side: "enemy", kind: "general" },
      ],
    },
  });
  const scene = session.getScene(0);
  const ally = scene.team.ally;
  assert.equal(ally.length, 4);
  assert.deepEqual(
    ally.map((member) => member.id),
    ["ally_unit_2", "ally_unit_1", "ally_unit_3", "ally_general_4"],
  );
  assert.equal(ally.some((member) => member.kind === "farmer"), false);
  assert.equal(ally.some((member) => member.id.includes("farmer")), false);
  assert.equal(ally[0].glyph, "刀");
  assert.equal(ally[3].glyph, "关");
  assert.equal(ally[3].name, "关羽");
  const enemy = scene.team.enemy;
  assert.deepEqual(
    enemy.map((member) => member.glyph),
    ["刀", "关", "枪"],
  );
  assert.ok(enemy.every((member) => member.id.startsWith("enemy_public_")));
});

test("F-12 敌方侧栏只复用现有公开预览 token，不含兵营/资源/私有准备字段", () => {
  const { session } = makePage({
    sessionOptions: {
      enemyTokens: [
        { col: 9, row: 4, glyph: "刀", side: "enemy", kind: "unit" },
        { col: 8, row: 3, glyph: "枪", side: "enemy", kind: "unit" },
      ],
    },
  });
  const scene = session.getScene(0);
  assert.equal(scene.team.enemy.length, 2);
  for (const member of scene.team.enemy) {
    assert.deepEqual(
      Object.keys(member).sort(),
      ["glyph", "id", "kind", "name", "status"],
    );
  }
  assert.equal(Object.hasOwn(scene, "enemyGold"), false);
  assert.equal(Object.hasOwn(scene.team, "enemyBarracks"), false);
});

test("F-12 收缩态最多 10 名，无放大层入口；折叠/展开 ≥88 热区且不误触准备操作/地图拖动", () => {
  const units = Array.from({ length: 13 }, (_, index) =>
    makeUnit(index + 1, {
      cell: { col: (index % 6) + 2, row: 20 + (index % 5) },
      status: "on_field",
    }),
  );
  const enemyTokens = Array.from({ length: 12 }, (_, index) => ({
    col: index % 10,
    row: Math.floor(index / 10) + 2,
    glyph: "刀",
    side: "enemy",
    kind: "unit",
  }));
  const { page, session, events, cameras } = makePage({
    sessionOptions: {
      state: stateWith({ units }),
      enemyTokens,
    },
    pageOptions: {
      mapCamera: { zoom: 2, panX: 10, panY: -10 },
    },
  });
  let state = page.getState();
  assert.equal(state.teamBars.ally.total, 13);
  assert.equal(state.teamBars.ally.items.length, PREP_TEAM_COLLAPSED_LIMIT);
  assert.equal(state.teamBars.ally.more, true);
  assert.equal(state.teamBars.ally.moreText, "+3");
  assert.equal(Object.hasOwn(state.teamBars, "zoom"), false);
  assert.equal(state.teamBarState.zoom, undefined);
  assert.equal(state.teamBars.enemy.items.length, 10);
  assert.equal(state.teamBars.enemy.moreText, "+2");

  const historyBefore = session.getHistory().length;
  const eventsBefore = events.length;
  const countdownBefore = state.countdownText;
  const cameraBefore = state.mapCamera;
  const allyHeader = center(state.teamBars.ally.headerHitRect);
  const allyItem0 = state.teamBars.ally.items[0].rect;

  page.onInput(touch("tap", allyHeader.x, allyHeader.y, 100));
  state = page.getState();
  assert.equal(state.teamBarState.allyCollapsed, true);
  assert.equal(state.teamBars.ally.items.length, 0);
  assert.equal(state.teamBars.ally.total, 13);
  assert.equal(state.teamBarState.enemyCollapsed, false);
  assert.equal(state.teamBars.enemy.items.length, 10);
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);
  assert.equal(page.getState().countdownText, countdownBefore);
  assert.deepEqual(page.getState().mapCamera, cameraBefore);

  const enemyHeader = center(state.teamBars.enemy.headerHitRect);
  page.onInput(touch("tap", enemyHeader.x, enemyHeader.y, 200));
  assert.equal(page.getState().teamBarState.enemyCollapsed, true);
  page.onInput(touch("tap", allyHeader.x, allyHeader.y, 300));
  state = page.getState();
  assert.equal(state.teamBarState.allyCollapsed, false);
  assert.equal(state.teamBars.ally.items.length, 10);

  // 点击名单/在侧栏拖动不触发准备动作、不误触地图
  page.onInput(touch("tap", allyItem0.x + 30, allyItem0.y + 10, 350));
  page.onInput(touch("start", allyItem0.x + 30, allyItem0.y + 10, 400));
  page.onInput(touch("move", allyItem0.x + 80, allyItem0.y + 60, 410));
  page.onInput(touch("end", allyItem0.x + 80, allyItem0.y + 60, 420));
  page.onInput(touch("tap", allyItem0.x + 80, allyItem0.y + 60, 420));
  assert.deepEqual(page.getState().mapCamera, cameraBefore);
  assert.equal(cameras.length, 0);
  assert.equal(events.length, eventsBefore);
});

test("F-12 >10 名不提供放大层：只显示靠城墙侧前 10 名，靠墙首项顺序稳定", () => {
  const units = Array.from({ length: 23 }, (_, index) =>
    makeUnit(index + 1, {
      cell: { col: (index % 10) + 1, row: 10 + Math.floor(index / 10) },
      status: "on_field",
    }),
  );
  const enemyTokens = Array.from({ length: 23 }, (_, index) => ({
    col: index % 10,
    row: Math.floor(index / 10),
    glyph: "刀",
    side: "enemy",
    kind: "unit",
  }));
  const { page, session, events } = makePage({
    sessionOptions: {
      state: stateWith({ units }),
      enemyTokens,
    },
  });
  const historyBefore = session.getHistory().length;
  const eventsBefore = events.length;
  const state = page.getState();
  assert.equal(state.teamBars.ally.total, 23);
  assert.equal(state.teamBars.ally.items.length, 10);
  assert.equal(state.teamBars.ally.moreText, "+13");
  assert.equal(state.teamBars.enemy.total, 23);
  assert.equal(state.teamBars.enemy.items.length, 10);
  assert.equal(state.teamBars.enemy.moreText, "+13");
  assert.equal(state.teamBars.zoom, undefined);
  assert.equal(state.teamBarState.zoom, undefined);
  // 我方 item 0 为最靠下侧己墙的单位（row 最大）
  assert.equal(state.teamBars.ally.items[0].member.id, "ally_unit_21");
  assert.ok(
    state.teamBars.ally.items[0].rect.y >
      state.teamBars.ally.items[1].rect.y,
  );
  // 敌方 item 0 为最靠上侧敌墙的单位（row 最小）
  assert.equal(state.teamBars.enemy.items[0].member.id, "enemy_public_0");
  assert.ok(
    state.teamBars.enemy.items[0].rect.y <
      state.teamBars.enemy.items[1].rect.y,
  );
  // 原放大按钮区域/名单点击均不产生遮罩、关闭按钮或准备动作
  const layout = state.layout;
  const cardCenter = {
    x: layout.cardRects[0].x + 40,
    y: layout.cardRects[0].y + 40,
  };
  page.onInput(touch("tap", cardCenter.x, cardCenter.y, 100));
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);
  assert.equal(page.getState().teamBarState.zoom, undefined);
  assert.equal(hitTestPrepTeamBars(state.teamBars, 2, 2), null);
});

test("F-12 大字号/高对比/减少动效/全屏安全区下队伍栏完整可读可点", () => {
  const combos = [
    { theme: createTheme(), safeTop: 44, safeBottom: 34, logicalHeight: 1334 },
    {
      theme: createTheme({ largeText: true }),
      safeTop: 87,
      safeBottom: 32,
      logicalHeight: 1668,
    },
    {
      theme: createTheme({ largeText: true, highContrast: true, reducedMotion: true }),
      safeTop: 100,
      safeBottom: 68,
      logicalHeight: 1668,
    },
    { theme: createTheme(), safeTop: 20, safeBottom: 16, logicalHeight: 960 },
  ];
  for (const combo of combos) {
    const scene = createDefaultPrepScene({
      team: {
        ally: Array.from({ length: 12 }, (_, i) => ({
          id: `a${i}`,
          kind: i === 0 ? "general" : "unit",
          glyph: i === 0 ? "关" : "刀",
          name: i === 0 ? "关羽" : "刀盾兵",
          status: "on_field",
        })),
        enemy: Array.from({ length: 11 }, (_, i) => ({
          id: `e${i}`,
          kind: "unit",
          glyph: "枪",
          name: "枪兵",
          status: "pending_entry",
        })),
      },
    });
    const layout = computePrepLayoutForScene(combo.theme, scene, {
      safeTop: combo.safeTop,
      safeBottom: combo.safeBottom,
      logicalHeight: combo.logicalHeight,
    });
    const bars = computePrepTeamBarsLayout(combo.theme, layout, scene);
    for (const side of [bars.ally, bars.enemy]) {
      assert.equal(side.items.length, 10);
      assert.equal(side.more, true);
      assert.ok(side.headerHitRect.width >= PREP_TEAM_TOUCH_SIZE);
      assert.ok(side.headerHitRect.height >= PREP_TEAM_TOUCH_SIZE);
      assert.ok(side.railRect.y >= layout.topBarRect.y + layout.topBarRect.height);
      assert.ok(side.railRect.y + side.railRect.height <= layout.farmRect.y + 0.01);
      assert.ok(side.railRect.x >= 0 && side.railRect.x + side.railRect.width <= LOGICAL_WIDTH);
      for (const item of side.items) {
        assert.ok(item.rect.height >= 18, "item remains legible");
        assert.ok(item.rect.y >= side.itemZoneRect.y - 0.01);
        assert.ok(item.rect.y + item.rect.height <= side.itemZoneRect.y + side.itemZoneRect.height + 0.01);
      }
    }
  }
});

test("F-12 100/120 单位压测：侧栏只读绘制稳定且仅保留前 10 名", () => {
  const theme = createTheme();
  const members = Array.from({ length: 120 }, (_, i) => ({
    id: `m${i}`,
    kind: i % 17 === 0 ? "general" : "unit",
    glyph: i % 17 === 0 ? "关" : "刀",
    name: i % 17 === 0 ? "关羽" : "刀盾兵",
    status: "on_field",
  }));
  const scene = createDefaultPrepScene({
    team: { ally: members, enemy: members.slice(0, 100) },
    tokens: members.slice(0, 100).map((_, index) => ({
      col: index % 20,
      row: Math.floor(index / 20),
      glyph: "刀",
      side: "enemy",
      kind: "unit",
    })),
  });
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop: 44,
    safeBottom: 34,
  });
  const bars = computePrepTeamBarsLayout(theme, layout, scene);
  assert.equal(bars.ally.items.length, 10);
  assert.equal(bars.ally.moreText, "+110");
  assert.equal(bars.enemy.items.length, 10);
  assert.equal(bars.enemy.moreText, "+90");
  const started = performance.now();
  const context = createRecordingContext();
  drawPrep(context, theme, layout, scene, 0, null, 1, bars);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `draw took ${elapsed}ms`);
});

test("F-12 不伪造数量提示且空阵营不显示条目", () => {
  const theme = createTheme();
  const scene = createDefaultPrepScene({
    team: {
      ally: Array.from({ length: 11 }, (_, i) => ({
        id: `a${i}`,
        kind: "unit",
        glyph: "刀",
        name: "刀盾兵",
      })),
      enemy: [],
    },
  });
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop: 44,
    safeBottom: 34,
  });
  const bars = computePrepTeamBarsLayout(theme, layout, scene);
  assert.equal(bars.ally.moreText, "+1");
  assert.equal(bars.ally.items.length, 10);
  assert.equal(bars.ally.countText, "11");
  assert.equal(bars.enemy.total, 0);
  assert.equal(bars.enemy.items.length, 0);
  assert.equal(bars.enemy.more, false);
  assert.equal(bars.enemy.moreText, null);
});
