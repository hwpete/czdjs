import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PREP_TEAM_COLLAPSED_LIMIT,
  PREP_TEAM_TOUCH_SIZE,
  PREP_TEAM_ZOOM_COLUMNS,
  computePrepLayoutForScene,
  computePrepTeamBarsLayout,
  createDefaultPrepScene,
  createPrepActionsPage,
  createPrepSession,
  drawPrep,
  hitTestPrepTeamBars,
} from "../src/view/pages/index.ts";
import { createTheme, token } from "../src/view/ui/index.ts";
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

test("F-12 侧边队伍栏固定左右阵营并按城墙侧排序，命中 ≥88 且不遮挡关键区域", () => {
  const theme = createTheme();
  const scene = createDefaultPrepScene();
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop: 44,
    safeBottom: 34,
  });
  const bars = computePrepTeamBarsLayout(theme, layout, scene);
  assert.ok(bars.enemy.railRect.x < LOGICAL_WIDTH / 2, "敌方栏在左侧");
  assert.ok(bars.ally.railRect.x > LOGICAL_WIDTH / 2, "我方栏在右侧");
  assert.ok(bars.enemy.railRect.x + bars.enemy.railRect.width <= layout.fieldRect.x + 200);
  assert.ok(bars.ally.railRect.x >= layout.fieldRect.x + layout.fieldRect.width - 200);
  for (const side of [bars.ally, bars.enemy]) {
    assert.ok(side.headerHitRect.width >= PREP_TEAM_TOUCH_SIZE);
    assert.ok(side.headerHitRect.height >= PREP_TEAM_TOUCH_SIZE);
    assert.ok(side.headerHitRect.x >= 0);
    assert.ok(side.headerHitRect.x + side.headerHitRect.width <= LOGICAL_WIDTH + 1e-6);
    assert.ok(side.headerHitRect.y >= 0);
    assert.ok(side.headerHitRect.y + side.headerHitRect.height <= LOGICAL_HEIGHT + 1e-6);
    // 不遮挡顶栏/屯田行/兵营操作区与墙带
    assert.ok(side.railRect.y >= layout.enemyWallBandRect.y + layout.enemyWallBandRect.height);
    assert.ok(side.railRect.y + side.railRect.height <= layout.allyWallBandRect.y);
    assert.ok(side.railRect.y + side.railRect.height <= layout.farmRect.y);
    assert.ok(side.railRect.y >= layout.topBarRect.y + layout.topBarRect.height);
  }
});

test("F-12 城墙侧排序：我方从下侧己墙起（row 大在前），敌方从上侧敌墙起（row 小在前）", () => {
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
  const base = createSideResourceState(config, {
    selectedGenerals: ["gen_guanyu"],
  });
  const farmSlots = [
    Object.freeze({ farmerId: "ally_farmer_5", plantedRound: 1 }),
    Object.freeze({ farmerId: null, plantedRound: null }),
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
  assert.equal(ally.length, 5);
  assert.deepEqual(
    ally.map((member) => member.id),
    ["ally_unit_2", "ally_unit_1", "ally_unit_3", "ally_general_4", "ally_farmer_5"],
  );
  assert.equal(ally[0].glyph, "刀");
  assert.equal(ally[3].glyph, "关");
  assert.equal(ally[3].name, "关羽");
  assert.equal(ally[4].kind, "farmer");
  assert.equal(ally[4].glyph, "农");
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

test("F-12 收缩态最多 10 名 + 剩余数量提示，展开/折叠 ≥88 热区且不误触准备操作/地图拖动", () => {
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
  assert.ok(state.teamBars.ally.zoomButtonRect);
  assert.ok(state.teamBars.ally.zoomHitRect.width >= PREP_TEAM_TOUCH_SIZE);
  assert.ok(state.teamBars.ally.zoomHitRect.height >= PREP_TEAM_TOUCH_SIZE);
  assert.equal(state.teamBars.enemy.items.length, 10);
  assert.equal(state.teamBars.enemy.moreText, "+2");

  const historyBefore = session.getHistory().length;
  const eventsBefore = events.length;
  const countdownBefore = state.countdownText;
  const cameraBefore = state.mapCamera;
  const allyHeader = center(state.teamBars.ally.headerHitRect);
  const allyItem0 = state.teamBars.ally.items[0].rect;

  // 点击我方栏头折叠
  page.onInput(touch("tap", allyHeader.x, allyHeader.y, 100));
  state = page.getState();
  assert.equal(state.teamBarState.allyCollapsed, true);
  assert.equal(state.teamBars.ally.items.length, 0);
  assert.equal(state.teamBars.ally.total, 13);
  assert.equal(state.teamBars.ally.zoomButtonRect, null);
  assert.equal(state.teamBarState.enemyCollapsed, false);
  assert.equal(state.teamBars.enemy.items.length, 10);

  // 折叠后不触发准备动作/不发 prep 事件/不改倒计时/不改相机
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);
  assert.equal(page.getState().countdownText, countdownBefore);
  assert.deepEqual(page.getState().mapCamera, cameraBefore);

  // 点击敌方栏头折叠，再点击我方栏头展开
  const enemyHeader = center(state.teamBars.enemy.headerHitRect);
  page.onInput(touch("tap", enemyHeader.x, enemyHeader.y, 200));
  assert.equal(page.getState().teamBarState.enemyCollapsed, true);
  page.onInput(touch("tap", allyHeader.x, allyHeader.y, 300));
  state = page.getState();
  assert.equal(state.teamBarState.allyCollapsed, false);
  assert.equal(state.teamBars.ally.items.length, 10);
  assert.equal(state.teamBars.ally.moreText, "+3");

  // 在侧栏/栏头上拖动不会平移或缩放地图（即使当前 200%）
  page.onInput(touch("start", allyItem0.x + 30, allyItem0.y + 10, 400));
  page.onInput(touch("move", allyItem0.x + 80, allyItem0.y + 60, 410));
  page.onInput(touch("end", allyItem0.x + 80, allyItem0.y + 60, 420));
  page.onInput(touch("tap", allyItem0.x + 80, allyItem0.y + 60, 420));
  assert.deepEqual(page.getState().mapCamera, cameraBefore);
  assert.equal(cameras.length, 0);
  assert.equal(events.length, eventsBefore);
});

test("F-12 放大查看全部：每排 10 名、城墙侧逐排排列、可关闭返回且不暂停/阻断备战状态", () => {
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
  const { page, session, events, clock } = makePage({
    sessionOptions: {
      state: stateWith({ units }),
      enemyTokens,
    },
  });
  const historyBefore = session.getHistory().length;
  const eventsBefore = events.length;
  let state = page.getState();
  const layout = state.layout;
  const allyZoomHit = center(state.teamBars.ally.zoomHitRect);
  page.onInput(touch("tap", allyZoomHit.x, allyZoomHit.y, 100));
  state = page.getState();
  assert.equal(state.teamBarState.zoom, "ally");
  const zoom = state.teamBars.zoom;
  assert.ok(zoom);
  assert.equal(zoom.side, "ally");
  assert.equal(zoom.items.length, 23);
  assert.equal(zoom.rows.length, Math.ceil(23 / PREP_TEAM_ZOOM_COLUMNS));
  assert.deepEqual(zoom.rows.map((row) => row.length), [10, 10, 3]);
  for (const row of zoom.rows) {
    assert.ok(row.length <= PREP_TEAM_ZOOM_COLUMNS);
    for (const item of row) {
      assert.ok(item.rect.x >= zoom.contentRect.x - 0.01);
      assert.ok(item.rect.x + item.rect.width <= zoom.contentRect.x + zoom.contentRect.width + 0.01);
      assert.ok(item.rect.y >= zoom.contentRect.y - 0.01);
      assert.ok(item.rect.y + item.rect.height <= zoom.contentRect.y + zoom.contentRect.height + 0.01);
    }
  }
  // 我方第一排贴近下侧己墙（在其余排下方）
  assert.ok(zoom.rows[0][0].rect.y > zoom.rows[1][0].rect.y);
  assert.ok(zoom.rows[1][0].rect.y > zoom.rows[2][0].rect.y);
  assert.equal(zoom.items[0].member.id, "ally_unit_21");
  assert.equal(zoom.items[0].member.id, state.scene.team.ally[0].id);

  // 放大期间点击兵营卡片/按钮不触发准备动作
  const cardCenter = {
    x: layout.cardRects[0].x + 40,
    y: layout.cardRects[0].y + 40,
  };
  // 放大层打开时点兵营卡片区域：命中遮罩关闭放大层，不触发准备动作
  page.onInput(touch("tap", cardCenter.x, cardCenter.y, 150));
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);
  assert.equal(page.getState().teamBarState.zoom, null);
  // 再次打开放大层，验证关闭按钮与内部点击不穿透
  page.onInput(touch("tap", allyZoomHit.x, allyZoomHit.y, 160));
  state = page.getState();
  const zoom2 = state.teamBars.zoom;
  assert.ok(zoom2);
  const insideCenter = {
    x: zoom2.panelRect.x + zoom2.panelRect.width / 2,
    y: zoom2.panelRect.y + zoom2.panelRect.height / 2,
  };
  page.onInput(touch("tap", insideCenter.x, insideCenter.y, 170));
  assert.equal(page.getState().teamBarState.zoom, "ally");
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);
  assert.equal(page.getState().countdownText, `${state.scene.countdownSeconds}s`);

  // 关闭按钮关闭（88 热区）
  assert.ok(zoom2.closeHitRect.width >= PREP_TEAM_TOUCH_SIZE);
  assert.ok(zoom2.closeHitRect.height >= PREP_TEAM_TOUCH_SIZE);
  const close = center(zoom2.closeHitRect);
  page.onInput(touch("tap", close.x, close.y, 200));
  state = page.getState();
  assert.equal(state.teamBarState.zoom, null);
  assert.equal(state.teamBars.zoom, null);
  assert.equal(session.getHistory().length, historyBefore);
  assert.equal(events.length, eventsBefore);

  // 敌方放大：从靠近上侧敌墙的第一排开始向下排列，遮罩/返回可关闭
  const enemyZoomHit = center(state.teamBars.enemy.zoomHitRect);
  page.onInput(touch("tap", enemyZoomHit.x, enemyZoomHit.y, 300));
  state = page.getState();
  assert.equal(state.teamBars.zoom.side, "enemy");
  const enemyZoom = state.teamBars.zoom;
  assert.equal(enemyZoom.items.length, 23);
  assert.ok(enemyZoom.rows[0][0].rect.y < enemyZoom.rows[1][0].rect.y);
  assert.equal(enemyZoom.items[0].member.id, "enemy_public_0");
  // 点击面板外遮罩关闭
  page.onInput(touch("tap", 2, 2, 400));
  assert.equal(page.getState().teamBarState.zoom, null);

  // 系统返回键先关闭放大层，不退出对局
  page.onInput(touch("tap", enemyZoomHit.x, enemyZoomHit.y, 500));
  assert.equal(page.getState().teamBarState.zoom, "enemy");
  const handled = page.handleBack();
  assert.equal(handled, true);
  assert.equal(page.getState().teamBarState.zoom, null);
  assert.equal(events.length, eventsBefore);

  // 未暂停/未改写倒计时与回合状态
  clock.advance(1000);
  assert.equal(page.getState().scene.round, state.scene.round);
  assert.equal(page.getState().teamBarState.allyCollapsed, false);
});

test("F-12 大字号/高对比/减少动效/全屏安全区下队伍栏仍完整可读可点", () => {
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
      assert.ok(side.zoomHitRect.width >= PREP_TEAM_TOUCH_SIZE);
      assert.ok(side.zoomHitRect.height >= PREP_TEAM_TOUCH_SIZE);
      assert.ok(side.railRect.y >= layout.topBarRect.y + layout.topBarRect.height);
      assert.ok(side.railRect.y + side.railRect.height <= layout.farmRect.y + 0.01);
      assert.ok(side.railRect.x >= 0 && side.railRect.x + side.railRect.width <= LOGICAL_WIDTH);
      for (const item of side.items) {
        assert.ok(item.rect.height >= 18, "item remains legible");
        assert.ok(item.rect.y >= side.itemZoneRect.y - 0.01);
        assert.ok(item.rect.y + item.rect.height <= side.itemZoneRect.y + side.itemZoneRect.height + 0.01);
      }
    }
    // 放大层在安全区内且全部项可达
    const zoomBars = computePrepTeamBarsLayout(combo.theme, layout, scene, {
      zoom: "ally",
    });
    assert.ok(zoomBars.zoom.items.length === 12);
    assert.ok(zoomBars.zoom.panelRect.y >= layout.topBarRect.y + layout.topBarRect.height);
    assert.ok(zoomBars.zoom.panelRect.y + zoomBars.zoom.panelRect.height <= layout.opsRect.y);
    assert.ok(zoomBars.zoom.closeHitRect.width >= PREP_TEAM_TOUCH_SIZE);
    assert.ok(zoomBars.zoom.closeHitRect.x >= 0);
    assert.ok(zoomBars.zoom.closeHitRect.x + zoomBars.zoom.closeHitRect.width <= LOGICAL_WIDTH + 0.01);
  }
});

test("F-12 100/120 单位压测：侧栏只读绘制与放大布局稳定且都在内容区", () => {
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
  const zoomed = computePrepTeamBarsLayout(theme, layout, scene, { zoom: "ally" });
  assert.equal(zoomed.zoom.items.length, 120);
  assert.equal(zoomed.zoom.rows.length, 12);
  for (const row of zoomed.zoom.rows) {
    assert.equal(row.length, 10);
    for (const item of row) {
      assert.ok(item.rect.y >= zoomed.zoom.contentRect.y - 0.01);
      assert.ok(item.rect.y + item.rect.height <= zoomed.zoom.contentRect.y + zoomed.zoom.contentRect.height + 0.01);
    }
  }
  const started = performance.now();
  const context = createRecordingContext();
  drawPrep(context, theme, layout, scene, 0, null, 1, bars);
  drawPrep(context, theme, layout, scene, 0, null, 1, zoomed);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `draw took ${elapsed}ms`);
  assert.equal(token(theme, "ally/blue").length > 0, true);
  assert.equal(hitTestPrepTeamBars(bars, 2, 2), null);
});

test("F-12 侧栏绘制使用双方阵营令牌与不伪造数量提示", () => {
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
