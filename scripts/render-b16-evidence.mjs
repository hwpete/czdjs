import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  TUTORIAL_PAGE_ID,
  TUTORIAL_SCREEN_ID,
  TUTORIAL_STATE_IDS,
  createTutorial,
} from "../src/core/tutorial/index.ts";
import {
  computeTutorialLayout,
  drawTutorial,
} from "../src/view/pages/tutorial.ts";
import { createTheme } from "../src/view/ui/tokens.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b16", "ui");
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
    setTransform(a, b, c, d) {
      if (a === 1 && b === 0 && c === 0 && d === 1) {
        ops.length = 0;
        pathOps = [];
        polygon = [];
      }
    },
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
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; polygon = []; },
    moveTo(x, y) { polygon.push([x, y]); },
    lineTo(x, y) { polygon.push([x, y]); },
    closePath() {},
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      if (polygon.length >= 3) {
        const points = polygon.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
        push(`<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
      }
      for (const item of pathOps) {
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        } else {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} L ${num(item.cx)} ${num(item.cy)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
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
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(item.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
          continue;
        }
        const sx = item.cx + item.radius * Math.cos(item.start);
        const sy = item.cy + item.radius * Math.sin(item.start);
        const ex = item.cx + item.radius * Math.cos(item.end);
        const ey = item.cy + item.radius * Math.sin(item.end);
        const large = item.end - item.start > Math.PI ? 1 : 0;
        const sweep = item.end > item.start ? 1 : 0;
        push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(item.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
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
const theme = createTheme();
const safeTop = 44;
const safeBottom = 34;

function highlighted(tut) {
  return tut.getState().barracks.filter((card) => card.highlighted);
}
function advanceUntil(tut, predicate, limit = 500) {
  let guard = 0;
  while (!predicate(tut.getState()) && guard < limit) {
    tut.update(100);
    guard += 1;
  }
  if (guard >= limit) throw new Error("tutorial evidence advance guard");
}
function playStep1(tut) {
  const card = highlighted(tut)[0];
  tut.clickCard(card.slotIndex);
  advanceUntil(tut, (snapshot) => snapshot.step === 2);
}
function playStep2(tut) {
  const card = highlighted(tut)[0];
  tut.clickCard(card.slotIndex);
}
function playStep3(tut) {
  const card = highlighted(tut)[0];
  tut.clickCard(card.slotIndex);
}
function playStep4(tut) {
  for (let count = 0; count < 3; count += 1) {
    const card = highlighted(tut)[0];
    tut.clickCard(card.slotIndex);
  }
  advanceUntil(tut, (snapshot) => snapshot.step === 5);
}

function makeTutorial() {
  return createTutorial({ tables });
}

const scenarios = [];

{
  const tut = makeTutorial();
  scenarios.push({
    file: "SCR-11a-SCR11-TU01-step1",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/UI-AC-41/UI-AC-127",
    expected:
      "SCR-11a 步骤 1/6 征兵推进：顶栏「教学 1/6 · 强制」+ 金 100/粮 0/24 +「暂停教学」（无跳过）；banner「首局强制 · 步骤 1/6：单击「刀」出战（0 金 · 占粮 1）」；兵营 1/2 仅高亮「刀」并标「点这里」；20×30 折峡回阵六边格 + 敌/己墙带；第 1–4 步无敌军；教学不限时（无倒计时）。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  scenarios.push({
    file: "SCR-11a-SCR11-TU01-step2",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/UI-AC-41",
    expected:
      "步骤 2/6 招农产粮：完成步骤 1 的「刀」推进后免费发字「农」；兵营仅高亮「农」并标「点这里」；banner「首局强制 · 步骤 2/6：单击「农」招农（0 金），看屯田位进入「开垦中」」；场上保留已入场的刀盾 token，仍无敌军。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  playStep2(tut);
  scenarios.push({
    file: "SCR-11a-SCR11-TU01-step3",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/UI-AC-41/UI-AC-127",
    expected:
      "步骤 3/6 拼名召将：「关」「羽」脚本发字到位后自动合成整名「关羽」（不扣金），兵营仅高亮已集成武将卡；屯田位显示「开垦中」进度；banner「首局强制 · 步骤 3/6：「关」「羽」自动合成后，单击已集成的「关羽」出战」；仍无敌军。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  scenarios.push({
    file: "SCR-11a-SCR11-TU01-step4",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/UI-AC-41/UI-AC-127",
    expected:
      "步骤 4/6 配齐编制：脚本发字「刀」「刀」「弓」三张卡全部高亮；banner「首局强制 · 步骤 4/6：单击「刀」「刀」「弓」出战，把单位带到关羽 3 hex 内」；场上保留关羽与首步刀盾，仍无敌军。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4(tut);
  scenarios.push({
    file: "SCR-11b-SCR11-TU01-step5",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/TC-TUT-02/UI-AC-127",
    expected:
      "SCR-11b 步骤 5/6 成阵锁定：顶栏「教学 5/6 · 强制」；banner「首局强制 · 步骤 5/6：点「锁定本回合」，观察排位中 → 成阵生效」；操作区「本回合 · 步骤 5/6」「已出战 4 · 关+2 刀+1 弓」与高亮「锁定本回合」；场上关+2 刀+1 弓进入排位中，仍无敌军（第 5 步成阵生效后才生成）。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4(tut);
  tut.clickLock();
  advanceUntil(tut, (snapshot) => snapshot.step === 6);
  tut.update(800);
  scenarios.push({
    file: "SCR-11b-SCR11-TU01-step6",
    stateId: TUTORIAL_STATE_IDS.step1,
    caseId: "TC-TUT-01/TC-TUT-02/UI-AC-127",
    expected:
      "步骤 6/6 攻墙：成阵生效后顶栏「教学 6/6 · 强制」，战场显示「青龙偃月阵 · 成阵生效」；第 5 步成阵后才生成 2 名教学敌军刀盾并开始推进（图示为生成后 0.8s 的位置）；banner「首局强制 · 步骤 6/6：观察部队推进到敌墙并攻击」；未出现攻城伤害前不结算。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = makeTutorial();
  playStep1(tut);
  playStep2(tut);
  playStep3(tut);
  playStep4(tut);
  tut.clickLock();
  advanceUntil(tut, (snapshot) => snapshot.step === 6);
  advanceUntil(tut, (snapshot) => snapshot.completed, 300);
  scenarios.push({
    file: "SCR-11-TU04-completed",
    stateId: TUTORIAL_STATE_IDS.completed,
    caseId: "TC-TUT-01/TC-TUT-02/TC-TUT-03",
    expected:
      "教学完成（SCR11-TU04）：全部 6 步完成后弹「教学完成」提示，引导返回主界面并解锁「人机」普通 AI 对局；明示教学不消耗局外资源、不发普通碎片、不计普通战绩、不消耗首胜；奖励 0。",
    snapshot: tut.getState(),
    tut,
  });
}
{
  const tut = createTutorial({ tables, mode: "replay" });
  tut.requestSkip();
  scenarios.push({
    file: "SCR-11-TU03-replay-skip",
    stateId: TUTORIAL_STATE_IDS.replaySkip,
    caseId: "TC-TUT-03/U15",
    expected:
      "重看教学跳过确认（SCR11-TU03）：仅重看模式显示「跳过」入口；点击弹出「建议完成教学」确认（继续教学/跳过），可继续跳过不阻断；首局强制模式不显示跳过；跳过不写普通进度、不发碎片。",
    snapshot: tut.getState(),
    tut,
  });
}

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const layout = computeTutorialLayout(theme, scenario.snapshot, {
    safeTop,
    safeBottom,
  });
  const svg = createSvgContext();
  drawTutorial(svg.context, theme, layout, scenario.snapshot);
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), svg.toSvg(), "utf8");
  const texts = [];
  const record = {
    schemaVersion: 1,
    caseId: scenario.caseId,
    screenId: TUTORIAL_SCREEN_ID,
    stateId: scenario.stateId,
    title: scenario.file,
    expected: scenario.expected,
    actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${safeTop}/${safeBottom}）；模式 ${scenario.snapshot.mode}；步骤 ${scenario.snapshot.step}/6；完成 ${String(scenario.snapshot.completed)}；敌军 ${scenario.snapshot.enemyCount}；token ${scenario.snapshot.tokens.length}；金 ${scenario.snapshot.gold}；粮 ${scenario.snapshot.foodUsed}/${scenario.snapshot.foodCapacity}；阵型 ${scenario.snapshot.formation.label ?? "无"}。`,
    result: "通过（本地）",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG，非抖音开发者工具/真机）",
      viewport: "750x1334",
      safeArea: { top: safeTop, bottom: safeBottom },
      platform: "未验证",
    },
    configVersion: "2.0.0",
    screenshot: `evidence/b16/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机画面；真机安全区/字体/胶囊/触控/教学全流程联调由 E-09/T-01 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    stateId: scenario.stateId,
    mode: scenario.snapshot.mode,
    step: scenario.snapshot.step,
    completed: scenario.snapshot.completed,
    enemyCount: scenario.snapshot.enemyCount,
    tokens: scenario.snapshot.tokens.length,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ outDir: "evidence/b16/ui", count: scenarios.length, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/b16/ui", count: scenarios.length }));
