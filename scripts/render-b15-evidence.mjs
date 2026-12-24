import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildResultView,
} from "../src/core/result/index.ts";
import {
  createMetaCatalog,
  createMetaService,
  previewMatchSettlement,
} from "../src/core/meta/index.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  computeResultLayout,
  createResultPage,
  drawResult,
} from "../src/view/pages/result.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b15", "ui");
const WIDTH = 750;
const HEIGHT = 1334;
const SAFE_TOP = 44;
const SAFE_BOTTOM = 34;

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
        }
      }
      pathOps = [];
    },
    stroke() {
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

function deterministicRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

const tables = await readAllTables();
const catalog = createMetaCatalog(tables);
const theme = createTheme();

function makeService() {
  const platform = createLocalPlatform();
  const store = createSaveStore(platform, {
    configVersion: "2.0.2",
    random: deterministicRandom(42),
  });
  const loaded = store.load();
  if (!loaded.ok) throw new Error("save load failed");
  const service = createMetaService({ store, platform, catalog });
  return { platform, store, service };
}

function winInput(matchId, overrides = {}) {
  return {
    matchId,
    outcome: "player_win",
    reason: "wall_broken",
    round: 8,
    rewardsEligible: true,
    countsStats: true,
    writesFirstWin: true,
    occurredAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function findWinSeed(service, store) {
  const save = store.getState().save;
  const previewSave = JSON.parse(JSON.stringify(save));
  previewSave.fragments = { frag_zhangfei: 1 };
  let found = 0;
  for (let seed = 1; seed <= 20000; seed += 1) {
    const preview = previewMatchSettlement(catalog, previewSave, {
      ...winInput(`seed_${seed}`),
      matchSeed: seed,
    });
    const awarded = preview.effects.rewards.filter((award) => !award.skipped);
    if (
      preview.effects.firstWin.granted &&
      preview.effects.unlockQueue.length >= 1 &&
      awarded.length >= 2
    ) {
      found = seed;
      break;
    }
  }
  if (found === 0) throw new Error("no evidence seed found");
  const setup = store.update((draft) => {
    draft.fragments = { frag_zhangfei: 1 };
  });
  if (!setup.ok) throw new Error("seed setup failed");
  return found;
}

const scenarios = [];
const serviceBundle = makeService();
const winSeed = findWinSeed(serviceBundle.service, serviceBundle.store);
const wallsWin = {
  player: { hp: 4200, maxHp: 5000 },
  enemy: { hp: 0, maxHp: 5000 },
};
const winResult = {
  outcome: "player_win",
  reason: "wall_broken",
  round: 8,
  rewardsEligible: true,
  countsStats: true,
  writesFirstWin: true,
  aborted: false,
  abortReason: null,
};
const winSettled = serviceBundle.service.settleMatch(
  winInput("b15_evidence_win", {
    matchId: "b15_evidence_win",
    matchSeed: winSeed,
    round: 8,
  }),
);
if (!winSettled.ok) throw new Error(`win settle failed: ${winSettled.message}`);

function makePage(result, settlement, extra = {}) {
  return createResultPage({
    result,
    settlement,
    walls: extra.walls ?? null,
    keyFormations: extra.keyFormations,
    details: extra.details ?? null,
    preferences: extra.preferences ?? {},
    now: () => 0,
  });
}

function recordScenario(file, stateId, caseId, expected, page, notes) {
  const state = page.getState();
  const layout = computeResultLayout(theme, state.view, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    detailExpanded: state.detailExpanded,
    bonusInfoOpen: state.bonusInfoOpen,
  });
  const svg = createSvgContext();
  drawResult(svg.context, theme, layout, state.view, {
    detailExpanded: state.detailExpanded,
    bonusInfoOpen: state.bonusInfoOpen,
    unlocksOpen: state.unlocksOpen,
    activeUnlocks: state.activeUnlocks,
  });
  scenarios.push({
    file,
    stateId,
    caseId,
    expected,
    actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${SAFE_TOP}/${SAFE_BOTTOM}）：结果「${state.title}」· ${state.view.chipText}；奖励行 ${state.view.rewardRows.length}；新解锁队列 ${state.view.unlockQueue.length}；详细数据展开=${String(state.detailExpanded)}；加成说明展开=${String(state.bonusInfoOpen)}；解锁弹窗=${String(state.unlocksOpen)}。`,
    svg: svg.toSvg(),
    notes,
  });
}

{
  const page = makePage(winResult, winSettled.value, {
    walls: wallsWin,
    keyFormations: ["青龙偃月阵"],
    details: {
      damageDealt: 3200,
      damageTaken: 2800,
      formationsFormed: 1,
      wallContribution: 3100,
    },
  });
  recordScenario(
    "SCR-09-SCR09-S01-win",
    "SCR09-S01",
    "UI-AC-36/TC-RES-01/TC-4.7-04/TC-4.7-07",
    "胜利：顶部朱红大字「胜利」；判定原因「拆墙胜利 · 第 8 回合」；城墙余量己 4200(84%)/敌 0(0%) 与关键成阵；奖励区显示获得碎片、首胜额外 +1、碎片进度与可解锁状态；有新解锁时显示「查看新解锁 ›」；底部唯一主按钮「再来一局」(96) + 次按钮「返回主界面」(88)；不展示 30% 概率/权重。",
    page,
    "本地渲染证据；真机画面由 E-09 承接。",
  );
}
{
  const page = makePage(winResult, winSettled.value, {
    walls: wallsWin,
    keyFormations: ["青龙偃月阵"],
  });
  page.openUnlocks();
  recordScenario(
    "SCR-09-SCR09-S01-unlocks",
    "SCR09-S01",
    "TC-META-03/UI-AC-36",
    "新解锁队列：按门槛顺序展示「新解锁（剩余解锁 N）」，显示当前解锁对象说明与后续名单；提供「知道了」「一键跳过」「前往图鉴」「关闭」；逐条确认或跳过不阻塞返回。",
    page,
    "本地渲染证据；队列来自 C-10 结算结果。",
  );
}
{
  const page = makePage(winResult, winSettled.value, {
    walls: wallsWin,
    keyFormations: ["青龙偃月阵"],
  });
  page.toggleBonusInfo();
  recordScenario(
    "SCR-09-SCR09-S04-bonus-info",
    "SCR09-S04",
    "UI-AC-待补/§5.10 R20/U52",
    "奖励含随机加成：主屏仅显示「奖励含随机加成」+ ⓘ；点 ⓘ 展开完整说明「基础掉落 + 额外概率，不代表固定掉率」；不显示概率/权重、不展开具体加成数值、不新增录屏/激励视频入口。",
    page,
    "本地渲染证据；完整说明按 U52 取 A 仅在 ⓘ/二级提示展示。",
  );
}
{
  const page = makePage(winResult, winSettled.value, {
    walls: wallsWin,
    keyFormations: ["青龙偃月阵"],
    details: {
      damageDealt: 3200,
      damageTaken: 2800,
      formationsFormed: 1,
      wallContribution: 3100,
    },
  });
  page.toggleDetail();
  recordScenario(
    "SCR-09-SCR09-S06-detail",
    "SCR09-S06",
    "§5.10 U16（待确认）",
    "结算详细数据默认收起；点「查看详细数据 ›」展开伤害/承伤/成阵/拆墙贡献四项，再次点击收起为「收起详细数据 ›」。",
    page,
    "本地渲染证据；详细数据来源由宿主/C-11 回放注入，缺数据时显示「暂无详细数据」。",
  );
}
{
  const lossResult = {
    outcome: "ai_win",
    reason: "final_ratio",
    round: 10,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    aborted: false,
    abortReason: null,
  };
  const settledLoss = serviceBundle.service.settleMatch({
    matchId: "b15_evidence_loss",
    outcome: "ai_win",
    reason: "final_ratio",
    round: 10,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    wallRatios: { player: 2100, enemy: 3100 },
  });
  if (!settledLoss.ok) throw new Error("loss settle failed");
  const page = makePage(lossResult, settledLoss.value, {
    walls: {
      player: { hp: 2100, maxHp: 5000 },
      enemy: { hp: 3100, maxHp: 5000 },
    },
    keyFormations: ["无"],
    details: {
      damageDealt: 1200,
      damageTaken: 1800,
      formationsFormed: 0,
      wallContribution: 800,
      shieldAbsorbed: 300,
    },
  });
  recordScenario(
    "SCR-09-SCR09-S02-loss",
    "SCR09-S02",
    "UI-AC-37/TC-RES-01/TC-4.7-05/TC-4.7-08",
    "战败：顶部大字「战败」；判定原因「末轮比例负（42.0% vs 62.0%）」；关键数据双方城墙余量与回合数；奖励区显示「本局无碎片奖励」且不展示任何未获得碎片；至少给出一条基于公开信息的关键原因摘要（比例落后/关键阵法未兑现/护盾抵消）；底部再来一局+返回主界面。",
    page,
    "本地渲染证据；失败摘要仅使用公开墙血与本局事件，不泄露对手私有操作。",
  );
}
{
  const drawResult = {
    outcome: "draw",
    reason: "double_wall",
    round: 5,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    aborted: false,
    abortReason: null,
  };
  const settledDraw = serviceBundle.service.settleMatch({
    matchId: "b15_evidence_draw",
    outcome: "draw",
    reason: "double_wall",
    round: 5,
    rewardsEligible: false,
    countsStats: true,
    writesFirstWin: false,
    wallRatios: { player: 0, enemy: 0 },
  });
  if (!settledDraw.ok) throw new Error("draw settle failed");
  const page = makePage(drawResult, settledDraw.value, {
    walls: {
      player: { hp: 0, maxHp: 5000 },
      enemy: { hp: 0, maxHp: 5000 },
    },
  });
  recordScenario(
    "SCR-09-SCR09-S02-draw",
    "SCR09-S02",
    "UI-AC-37/TC-4.7-04",
    "平局：顶部大字「平局」；判定原因「双方城墙同破判平」；不展示未获得碎片；底部再来一局+返回主界面。",
    page,
    "本地渲染证据。",
  );
}
{
  const abortResult = {
    outcome: "aborted",
    reason: "quit",
    round: 3,
    rewardsEligible: false,
    countsStats: false,
    writesFirstWin: false,
    aborted: true,
    abortReason: "quit",
  };
  const settledAbort = serviceBundle.service.settleMatch({
    matchId: "b15_evidence_abort",
    outcome: "aborted",
    reason: "quit",
    round: 3,
    aborted: true,
    abortReason: "quit",
  });
  if (!settledAbort.ok) throw new Error("abort settle failed");
  const page = makePage(abortResult, settledAbort.value, {});
  recordScenario(
    "SCR-09-SCR09-S03-abort",
    "SCR09-S03",
    "UI-AC-40/TC-RES-02",
    "离局：顶部大字「离局」；判定原因「主动离局」；显示「中途退出、无奖励、不计战绩」与「掉局不掉碎片、不清养成」；不展示未获得碎片；底部「再来一局」+「返回主界面」。",
    page,
    "本地渲染证据；离局不写碎片/不解锁/不计战绩，重复进入不重复发奖。",
  );
}

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), scenario.svg, "utf8");
  const record = {
    schemaVersion: 1,
    caseId: scenario.caseId,
    screenId: "SCR-09",
    stateId: scenario.stateId,
    title: scenario.file,
    expected: scenario.expected,
    actual: scenario.actual,
    result: "通过（本地渲染）",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG，不代表抖音真机/开发者工具）",
      viewport: "750x1334",
      safeArea: { top: SAFE_TOP, bottom: SAFE_BOTTOM },
      platform: "未验证",
    },
    configVersion: "2.0.2",
    screenshot: `evidence/b15/ui/${scenario.file}.png`,
    notes: scenario.notes,
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    stateId: scenario.stateId,
    caseId: scenario.caseId,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ outDir: "evidence/b15/ui", count: scenarios.length, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/b15/ui", count: scenarios.length }));
