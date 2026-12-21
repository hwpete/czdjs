import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatch } from "../src/core/match/index.ts";
import { axialToOffset, offsetToPixelFixed, pixelFixedToPx } from "../src/core/hex/index.ts";
import { buildBattleUnitDetail, buildBattleView } from "../src/core/battle/index.ts";
import {
  computeBattleLayout,
  createBattlePage,
  drawBattle,
} from "../src/view/pages/battle.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";
import { createTheme } from "../src/view/ui/tokens.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f11-tech");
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
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value) { state.fillStyle = value; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(value) { state.strokeStyle = value; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(value) { state.lineWidth = value; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value) { state.globalAlpha = value; },
    get font() { return state.font; },
    set font(value) { state.font = value; },
    get textAlign() { return state.textAlign; },
    set textAlign(value) { state.textAlign = value; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(value) { state.textBaseline = value; },
    save() { stack.push({ ...state }); },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; polygon = []; },
    moveTo(x, y) { polygon.push([x, y]); },
    lineTo(x, y) { polygon.push([x, y]); },
    closePath() {},
    rect(x, y, width, height) {
      polygon = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
    },
    clip() {},
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      if (polygon.length >= 3) {
        const points = polygon.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
        push(`<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    stroke() {
      if (polygon.length >= 2) {
        const points = polygon.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
        push(`<polyline points="${points}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor = state.textAlign === "center" ? "middle" : state.textAlign === "right" ? "end" : "start";
      const baseline = state.textBaseline === "middle" ? "central" : state.textBaseline === "bottom" ? "text-after-edge" : "text-before-edge";
      push(`<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`);
    },
  };
  return {
    context,
    texts: () => ops.filter((m) => m.startsWith("<text")).map((m) => m.replace(/<[^>]+>/g, "")),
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
    tables[name] = JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"));
  }
  return tables;
}

const tables = await readAllTables();
const chars = new Map(tables.characters.map((row) => [row.id, row]));
const theme = createTheme();
const viewport = computeViewport({ screenWidth: 750, screenHeight: 1334, pixelRatio: 1 });
await mkdir(OUT_DIR, { recursive: true });

function runToRound3(seed, pick, confirmExplicit) {
  const match = createMatch({
    tables,
    matchSeed: seed,
    playerSelectedGenerals: ["gen_guanyu"],
    aiSelectedGenerals: ["gen_guanyu"],
  });
  match.start(0);
  let time = 0;
  let actedRound = -1;
  const play = () => {
    const state = match.getState();
    if (state.phase !== "prep" || state.round === actedRound) return;
    actedRound = state.round;
    for (let guard = 0; guard < 8; guard += 1) {
      if (!match.recruit("player", time).ok) break;
    }
    const slots = match.getSideResourceState("player").barracksSlots;
    for (let index = 0; index < slots.length; index += 1) {
      const cardId = slots[index];
      if (cardId && chars.get(cardId)?.char_type === "unit") {
        match.deploySlot("player", index, time);
      }
    }
    if (state.techRound && state.round === 3) {
      if (confirmExplicit) match.confirmTech("player", pick, time);
      else match.setProvisionalTech("player", pick);
    }
    match.lock("player", time);
  };
  play();
  for (let guard = 0; guard < 50000; guard += 1) {
    time += 100;
    match.update(time);
    play();
    if (match.getBattleRecord(3) !== null) break;
  }
  return { match, record: match.getBattleRecord(3) };
}

function createStubController(match, record) {
  const snapshot = match.getState();
  return {
    getConfig: () => match.getConfig(),
    update: () => snapshot,
    getState: () => snapshot,
    getBattleRecord: (round) => (round === undefined || round === record.round ? record : null),
    abort: () => ({ ok: false, action: "abort", code: "WRONG_PHASE", message: "stub" }),
    getSideState: () => { throw new Error("no private side state"); },
    getSideResourceState: () => { throw new Error("no private resources"); },
    getSideTechState: () => { throw new Error("no private tech"); },
    getRevealSummary: () => null,
    getOrders: () => [],
    getResult: () => null,
  };
}

const summary = { generatedBy: "scripts/render-f11-tech-evidence.mjs", scenarios: [] };

// 1. Battle HUD: tech chip + wall shield remaining/quota.
{
  const { match, record } = runToRound3(23, "tech_d2_t1", true);
  let bestTick = 0;
  let bestRemaining = Number.POSITIVE_INFINITY;
  record.ticks.forEach((tick, index) => {
    const remaining = tick.state.walls.ally.shieldRemaining;
    if (remaining < bestRemaining) {
      bestRemaining = remaining;
      bestTick = index;
    }
  });
  const clock = record.startedAt + bestTick * 100 + 100;
  const page = createBattlePage({
    controller: createStubController(match, record),
    tables,
    now: () => clock,
    round: 3,
  });
  page.onEnter?.();
  const svg = createSvgContext();
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: 750,
    logicalHeight: 960,
    now: clock,
  });
  const state = page.getState();
  const texts = svg.texts();
  const shieldText = `护盾 ${bestRemaining}/500`;
  const checks = {
    techChip: texts.some((text) => text.includes("已选科技 1")),
    shieldText: texts.some((text) => text.includes(shieldText)),
    noPauseOrSpeed: texts.every((text) => !text.includes("暂停") && !text.includes("倍速")),
  };
  await writeFile(path.join(OUT_DIR, "SCR-08-tech-hud-shield.svg"), svg.toSvg(), "utf8");
  summary.scenarios.push({
    file: "SCR-08-tech-hud-shield.svg",
    seed: 23,
    tick: record.ticks[bestTick]?.tick ?? 0,
    shieldRemaining: bestRemaining,
    shieldQuota: state.view?.walls.ally.shieldQuota ?? null,
    techCount: state.techCount,
    checks,
  });
}

// 2. Read-only tech overlay open over battle (ally full list, enemy public names only).
{
  const { match, record } = runToRound3(3, "tech_m2_t1", false);
  let clock = record.startedAt + 100;
  const page = createBattlePage({
    controller: createStubController(match, record),
    tables,
    now: () => clock,
    round: 3,
  });
  page.onEnter?.();
  let state = page.getState();
  const chip = state.layout.techChipRect;
  page.onInput?.({
    type: "tap",
    x: chip.x + chip.width / 2,
    y: chip.y + chip.height / 2,
    screenX: 0,
    screenY: 0,
    pointerId: 1,
    timestamp: clock,
    durationMs: 0,
  });
  clock += 200;
  page.update?.(200, clock);
  const svg = createSvgContext();
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: 750,
    logicalHeight: 960,
    now: clock,
  });
  state = page.getState();
  const texts = svg.texts();
  const checks = {
    overlayOpen: state.techOverlayOpen,
    timerAdvanced: state.elapsedMs > 100,
    allyFull: texts.some((text) => text.includes("生命 +12%")) && texts.some((text) => text.includes("适用对象：刀盾兵")),
    enemyPublicOnly: texts.some((text) => text.includes("仅显示已选名称")),
    closeHint: texts.some((text) => text.includes("只读查看 · 关闭返回战斗")),
  };
  await writeFile(path.join(OUT_DIR, "SCR-08-tech-overlay.svg"), svg.toSvg(), "utf8");
  summary.scenarios.push({
    file: "SCR-08-tech-overlay.svg",
    seed: 3,
    techCount: state.techCount,
    enemyTechs: state.enemyTechs.map((item) => `${item.name} ${item.tierText}`),
    checks,
  });
}

// 3. Unit detail OVL-02 with tech source + value.
{
  const { record } = runToRound3(3, "tech_m2_t1", false);
  const view = buildBattleView(record, tables, { elapsedMs: 0 });
  const token = view.tokens.find((entry) => entry.side === "ally" && entry.refId === "unit_daodun");
  const detail = buildBattleUnitDetail(view, token.id, tables, record.tech.player);
  const layout = computeBattleLayout(
    theme,
    {
      stateId: "SCR08-B01",
      chipText: "第 3/10 回合 · 战斗",
      timerText: "9.9s",
      zoom: 1,
      techCount: record.tech.player.length,
      detail,
      selectedAnchor: null,
    },
    { safeTop: 44, safeBottom: 34 },
  );
  const svg = createSvgContext();
  drawBattle(svg.context, theme, layout, view, { detail, elapsedMs: 0 });
  const texts = svg.texts();
  const checks = {
    detailTechBonus: texts.some((text) => text.includes("铁壁 1阶 生命 +12%")),
    techChip: texts.some((text) => text.includes("已选科技 1")),
  };
  await writeFile(path.join(OUT_DIR, "SCR-08-tech-unit-detail.svg"), svg.toSvg(), "utf8");
  summary.scenarios.push({
    file: "SCR-08-tech-unit-detail.svg",
    seed: 3,
    unitName: detail.name,
    techBonuses: detail.techBonuses.map((entry) => `${entry.name} ${entry.tier}阶 ${entry.effectText}`),
    checks,
  });
}

await writeFile(path.join(OUT_DIR, "render-summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
console.log(JSON.stringify(summary, null, 2));
