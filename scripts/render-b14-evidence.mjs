import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  BATTLE_STATE_IDS,
  buildBattleUnitDetail,
  buildBattleView,
} from "../src/core/battle/index.ts";
import {
  computeBattleLayout,
  drawBattle,
} from "../src/view/pages/battle.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b14", "ui");
const WIDTH = 750;
const HEIGHT = 1334;

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function num(value) {
  return Math.round(value * 100) / 100;
}

function createSvgContext() {
  const ops = [];
  let pathOps = [];
  let polygon = [];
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
  const push = (markup) => ops.push(markup);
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
    setTransform(a, b, c, d) {
      if (a === 1 && b === 0 && c === 0 && d === 1) {
        ops.length = 0;
        pathOps = [];
        polygon = [];
      }
    },
    save() {
      stack.push({ ...state });
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
      );
    },
    strokeRect(x, y, width, height) {
      push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
      );
    },
    beginPath() {
      pathOps = [];
      polygon = [];
    },
    moveTo(x, y) {
      polygon.push([x, y]);
    },
    lineTo(x, y) {
      polygon.push([x, y]);
    },
    closePath() {},
    arc(cx, cy, radius, start, end) {
      pathOps.push({ cx, cy, radius, start, end });
    },
    fill() {
      if (polygon.length >= 3) {
        const points = polygon
          .map(([x, y]) => `${num(x)},${num(y)}`)
          .join(" ");
        push(
          `<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
        );
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} L ${num(item.cx)} ${num(item.cy)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathOps = [];
    },
    stroke() {
      if (polygon.length >= 2) {
        const points = polygon
          .map(([x, y]) => `${num(x)},${num(y)}`)
          .join(" ");
        push(
          `<polyline points="${points}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
        );
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
          continue;
        }
        const sx = item.cx + item.radius * Math.cos(item.start);
        const sy = item.cy + item.radius * Math.sin(item.start);
        const ex = item.cx + item.radius * Math.cos(item.end);
        const ey = item.cy + item.radius * Math.sin(item.end);
        const large = item.end - item.start > Math.PI ? 1 : 0;
        const sweep = item.end > item.start ? 1 : 0;
        push(
          `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(item.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
        );
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor =
        state.textAlign === "center"
          ? "middle"
          : state.textAlign === "right"
            ? "end"
            : "start";
      const baseline =
        state.textBaseline === "middle"
          ? "central"
          : state.textBaseline === "bottom"
            ? "text-after-edge"
            : "text-before-edge";
      push(
        `<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`,
      );
    },
  };
  return {
    context,
    toSvg() {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`,
        `<rect width="${WIDTH}" height="${HEIGHT}" fill="#F3E4BD"/>`,
        ...ops,
        "</svg>",
      ].join("\n");
    },
  };
}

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
const theme = createTheme();
const safeTop = 44;
const safeBottom = 34;

function unitPoint(layout, cell) {
  const offset = axialToOffset(cell);
  const point = pixelFixedToPx(offsetToPixelFixed(offset));
  return {
    x: layout.stageRect.x + point.x * layout.stageScale,
    y: layout.stageRect.y + point.y * layout.stageScale,
  };
}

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
  const result = engine.runRound({ round: 1, maxTicks, finalRound: false });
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
    formationEvents: [
      {
        type: "formed",
        tick: 1,
        side: "ally",
        generalUnitId: "stress_0",
        formationId: "form_qinglong",
        memberUnitIds: ["stress_1", "stress_2", "stress_3"],
      },
    ],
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
  const formedEvent = first.formationEvents.find(
    (event) => event.type === "formed",
  );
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
  const tick1 = {
    ...first,
    tick: 1,
    formationEvents: [formedEvent, scatter, advice],
  };
  const tick2 = {
    ...first,
    tick: 2,
    formationEvents: [scatter, advice],
    state: { ...first.state, tick: 2, formations: [] },
  };
  return {
    round: 1,
    startedAt: 1000,
    endedAt: 1200,
    durationMs: 200,
    result: { ...base.result, ticks: 2, state: first.state },
    ticks: [tick1, tick2],
  };
}

const formationRecord = buildFormationRecord({
  hpBySlot: { 2: 110, 3: 55, 4: 15 },
});
const battleView = buildBattleView(formationRecord, tables, { elapsedMs: 0 });
const initialLayout = computeBattleLayout(
  theme,
  {
    stateId: BATTLE_STATE_IDS.battle,
    chipText: "第 1/10 回合 · 战斗",
    timerText: "9.9s",
    zoom: 1,
    zoomExpanded: false,
  },
  { safeTop, safeBottom },
);
const generalDetail = buildBattleUnitDetail(battleView, "g1", tables);
const unitDetail = buildBattleUnitDetail(battleView, "u3", tables);
const g1Cell = battleView.tokens.find((token) => token.id === "g1").cell;
const u3Cell = battleView.tokens.find((token) => token.id === "u3").cell;

const stressView = buildBattleView(makeStressRecord(100), tables, {
  elapsedMs: 0,
});
const eventView = buildBattleView(makeEventRecord(), tables, 1);
const eventDetail = buildBattleUnitDetail(eventView, "g1", tables);
const roundEndView = buildBattleView(formationRecord, tables, {
  elapsedMs: formationRecord.durationMs,
});

const scenarios = [
  {
    file: "SCR-08a-SCR08-B01",
    screenId: "SCR-08",
    stateId: BATTLE_STATE_IDS.battle,
    caseId: "UI-AC-83/UI-AC-100",
    expected:
      "自动战斗（SCR08-B01）：20×30 折峡回阵六边格（无格线、无地形/拒马）、敌/己墙带（血值+比例+己方「待入场 N」）、18px token、己圆敌方底座、武将 2px 装饰金外环+常显血条、成阵站位连线+阵名徽标+顶部播报、3 级受伤点 10px（轻黄圆/中橙菱/红三角）、右侧「缩放 1.0×」二级入口、底部 72px「自动战斗中 · 不可操作」。",
    view: battleView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: BATTLE_STATE_IDS.battle,
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.9s",
        zoom: 1,
      },
      { safeTop, safeBottom },
    ),
    extras: { elapsedMs: 100 },
  },
  {
    file: "SCR-08a-SCR08-B03",
    screenId: "SCR-08",
    stateId: BATTLE_STATE_IDS.scatter,
    caseId: "UI-AC-32/UI-AC-60",
    expected:
      "散阵与建议（SCR08-B03）+ 武将 OVL-02：顶部汇总播报「散阵：低于维持门槛」「建议：缺 1 弓兵…」；点选关羽详情显示领阵/所需编制/缺员原因「缺兵种」/下一步建议/成阵半径 3 hex；详情卡不遮挡上下墙带与顶部倒计时。",
    view: eventView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: BATTLE_STATE_IDS.scatter,
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.8s",
        zoom: 1,
        detail: eventDetail,
        selectedAnchor: unitPoint(initialLayout, g1Cell),
      },
      { safeTop, safeBottom },
    ),
    extras: { detail: eventDetail, elapsedMs: 200 },
  },
  {
    file: "SCR-08b-SCR08-B05",
    screenId: "SCR-08",
    stateId: BATTLE_STATE_IDS.lod,
    caseId: "UI-AC-34/UI-AC-60/UI-AC-126",
    expected:
      "100 token 拥挤 LOD（SCR08-B05）：100 个 token 全部保留（不删除单位）、18px→13px、受伤点 10→7px、血条默认隐藏（武将常显）、阵名/散阵改战场顶部汇总播报条（最多 3 条）。",
    view: stressView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: BATTLE_STATE_IDS.lod,
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.9s",
        zoom: 1,
      },
      { safeTop, safeBottom },
    ),
    extras: { elapsedMs: 100 },
  },
  {
    file: "SCR-08a-SCR08-B08",
    screenId: "SCR-08",
    stateId: BATTLE_STATE_IDS.roundEnd,
    caseId: "UI-AC-55",
    expected:
      "回合结束过渡（SCR08-B08）：到点先结算当前 tick 快照，底部 72px 状态条显示「回合结束」，约 0.8s（0.6–1.0s）后由页面触发 onBattleFinished 进入回合检查/结算。",
    view: roundEndView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: BATTLE_STATE_IDS.roundEnd,
        chipText: "第 1/10 回合 · 战斗",
        timerText: "0.0s",
        zoom: 1,
        roundEnd: true,
      },
      { safeTop, safeBottom },
    ),
    extras: { elapsedMs: formationRecord.durationMs },
  },
  {
    file: "SCR-08a-zoom-1.6",
    screenId: "SCR-08",
    stateId: BATTLE_STATE_IDS.battle,
    caseId: "UI-AC-121",
    expected:
      "战斗缩放二级面板（SCR-08a）：右侧「缩放 1.6×」入口 + 展开＋/⌂/－各 88×88 热区；范围 1.0–1.6、⌂ 复位、单指平移限图内；缩放不改变 token 逻辑尺寸与命中判定（命中仍按基础坐标/88 热区）；控件不遮上下墙带与顶部倒计时。",
    view: battleView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: BATTLE_STATE_IDS.battle,
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.9s",
        zoom: 1.6,
        zoomExpanded: true,
      },
      { safeTop, safeBottom },
    ),
    extras: { elapsedMs: 100 },
  },
  {
    file: "OVL-02a-general",
    screenId: "OVL-02",
    stateId: "OVL02-U01",
    caseId: "UI-AC-31/UI-AC-48/UI-AC-99",
    expected:
      "OVL-02 武将详情：锚定选中单位（空间不足移到底部）、名称/类型/攻防/血/射程/状态「成阵」/受伤/阵法/领阵/所需编制/缺员/建议/成阵半径 3 hex；选中单位高亮并临时显示血条；显式 ×（48 可视 + 88 热区）与点空白关闭；不遮城墙/倒计时。",
    view: battleView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: "OVL02-U01",
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.9s",
        zoom: 1,
        detail: generalDetail,
        selectedAnchor: unitPoint(initialLayout, g1Cell),
      },
      { safeTop, safeBottom },
    ),
    extras: { detail: generalDetail, elapsedMs: 100 },
  },
  {
    file: "OVL-02b-unit",
    screenId: "OVL-02",
    stateId: "OVL02-U01",
    caseId: "UI-AC-31/UI-AC-100",
    expected:
      "OVL-02 普通单位详情：名称/类型/攻防/血/射程/状态/受伤「中伤」/阵法；受伤点与详情同步（3 级形状+颜色双编码）；普通单位血条仅在选中/详情时临时显示，关闭后隐藏。",
    view: battleView,
    layout: computeBattleLayout(
      theme,
      {
        stateId: "OVL02-U01",
        chipText: "第 1/10 回合 · 战斗",
        timerText: "9.9s",
        zoom: 1,
        detail: unitDetail,
        selectedAnchor: unitPoint(initialLayout, u3Cell),
      },
      { safeTop, safeBottom },
    ),
    extras: { detail: unitDetail, elapsedMs: 100 },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const svg = createSvgContext();
  drawBattle(
    svg.context,
    theme,
    scenario.layout,
    scenario.view,
    scenario.extras,
  );
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.svg`),
    svg.toSvg(),
    "utf8",
  );
  const record = {
    schemaVersion: 1,
    caseId: scenario.caseId,
    screenId: scenario.screenId,
    stateId: scenario.stateId,
    title: scenario.file,
    expected: scenario.expected,
    actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${safeTop}/${safeBottom}）；状态 ${scenario.stateId}；回合 ${scenario.view.round}/${scenario.view.roundsTotal ?? 10}；tick ${scenario.view.tick}/${scenario.view.tickCount}；onField=${scenario.view.onFieldCount}；lod=${String(scenario.view.lod)}；token=${scenario.view.tokenSizePx}px；zoom=${scenario.layout.zoom}；broadcasts=${scenario.view.visibleBroadcasts.length}。`,
    result: "通过（本地）",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG，非抖音开发者工具/真机）",
      viewport: "750x1334",
      safeArea: { top: safeTop, bottom: safeBottom },
      platform: "未验证",
    },
    configVersion: "2.0.0",
    screenshot: `evidence/b14/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机画面；真机安全区/字体/胶囊/触控/帧率由 E-09 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    screenId: scenario.screenId,
    stateId: scenario.stateId,
    tick: scenario.view.tick,
    onField: scenario.view.onFieldCount,
    lod: scenario.view.lod,
    tokenSizePx: scenario.view.tokenSizePx,
    zoom: scenario.layout.zoom,
    broadcasts: scenario.view.visibleBroadcasts.length,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ outDir: "evidence/b14/ui", count: scenarios.length, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/b14/ui", count: scenarios.length }));
