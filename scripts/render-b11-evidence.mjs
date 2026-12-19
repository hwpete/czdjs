import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPrepActionsPage,
  createPrepSession,
} from "../src/view/pages/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import {
  createBarracksConfig,
  createSideResourceState,
  effectiveDrawPool,
} from "../src/core/barracks/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b11", "ui");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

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
  let ops = [];
  let pathOps = [];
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
  const texts = [];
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
        ops = [];
        pathOps = [];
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
    },
    moveTo(x, y) {
      pathOps = [{ type: "poly", points: [{ x, y }], closed: false }];
    },
    lineTo(x, y) {
      let poly = pathOps.find((item) => item.type === "poly");
      if (!poly) {
        poly = { type: "poly", points: [], closed: false };
        pathOps.push(poly);
      }
      poly.points.push({ x, y });
    },
    closePath() {
      const poly = pathOps.find((item) => item.type === "poly");
      if (poly) poly.closed = true;
    },
    arc(cx, cy, radius, start, end) {
      pathOps.push({ type: "arc", cx, cy, radius, start, end });
    },
    fill() {
      for (const item of pathOps) {
        if (item.type === "poly") {
          const d = item.points
            .map((point, index) => `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`)
            .join(" ");
          push(
            `<path d="${d}${item.closed ? " Z" : ""}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else if (item.end - item.start >= Math.PI * 2 - 0.001) {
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
            `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.type === "poly") {
          const d = item.points
            .map((point, index) => `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`)
            .join(" ");
          push(
            `<path d="${d}${item.closed ? " Z" : ""}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else {
          const sx = item.cx + item.radius * Math.cos(item.start);
          const sy = item.cy + item.radius * Math.sin(item.start);
          const ex = item.cx + item.radius * Math.cos(item.end);
          const ey = item.cy + item.radius * Math.sin(item.end);
          const large = item.end - item.start > Math.PI ? 1 : 0;
          const sweep = item.end > item.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      const string = String(text);
      texts.push(string);
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
      const weight = match?.[1] === "bold" ? "bold" : "normal";
      const size = match ? Number(match[2]) : 16;
      const family = match?.[3] ?? "sans-serif";
      const anchor =
        state.textAlign === "center" ? "middle" : state.textAlign === "right" ? "end" : "start";
      const baseline =
        state.textBaseline === "middle"
          ? "central"
          : state.textBaseline === "bottom"
            ? "text-after-edge"
            : "text-before-edge";
      push(
        `<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(string)}</text>`,
      );
    },
  };
  return {
    context,
    texts,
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

function fixedStream(targetId, currentState) {
  const pool = effectiveDrawPool(config, currentState)
    .filter((entry) => entry.weight > 0)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
  const bucket = Math.floor(0xffffffff / total);
  const index = pool.findIndex((entry) => entry.id === targetId);
  if (index < 0) throw new Error(`target ${targetId} is not in pool`);
  let cumulative = 0;
  for (let i = 0; i < index; i += 1) cumulative += pool[i].weight;
  const raw = 1 + bucket * cumulative;
  return {
    nextUint32() {
      return raw;
    },
  };
}

function slotsState(slots, overrides = {}) {
  const list = new Array(config.barracksSlots).fill(null);
  for (const [index, value] of slots) list[index] = value;
  return {
    ...createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] }),
    barracksSlots: Object.freeze(list),
    ...overrides,
  };
}

const scenarios = [];

function addScenario(file, title, caseId, expected, build) {
  scenarios.push({ file, title, caseId, expected, build });
}

addScenario(
  "B11-R01",
  "征兵成功：扣 4 金抽「刀」入空槽",
  "TC-BAR-03;UI-AC-118",
  "金 58→54；空槽 1 出现「刀」并带「新」角标 1.2s；原因条「征兵成功：扣 4 金，抽到「刀」入空槽」。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([]),
      stream: fixedStream("char_daodun", slotsState([])),
      now: () => 0,
    });
    session.recruit(0);
    return { session, now: 0, checks: ["54", "刀", "新", "征兵成功：扣 4 金，抽到「刀」入空槽"] };
  },
);

addScenario(
  "B11-R02",
  "兵营已满：点征兵不扣金",
  "TC-BAR-03;TC-BAR-08",
  "12 格全占，征兵失败提示「兵营已满：无空槽，不扣金」，金币保持 58，不消耗抽样。",
  () => {
    const slots = Array.from({ length: 12 }, (_, index) => [index, "char_daodun"]);
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState(slots),
      now: () => 0,
    });
    session.recruit(0);
    return { session, now: 0, checks: ["58", "兵营已满：无空槽，不扣金"] };
  },
);

addScenario(
  "B11-R03",
  "缺金币：征兵/换字禁用写差额，已集成武将仍可单击出战",
  "TC-BAR-08;UI-AC-12;UI-AC-118",
  "金 2 红显「还差 2 金」，征兵按钮禁用「征兵 · 还差 2 金」，原因条提示金币不足。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[1, "gen_guanyu"]], { gold: 2 }),
      now: () => 0,
    });
    session.recruit(0);
    return { session, now: 0, checks: ["2", "还差 2 金", "征兵 · 还差 2 金", "金币不足，还差 2 金"] };
  },
);

addScenario(
  "B11-R04",
  "单击兵种字出战：0 金占粮 1，槽位立即为空",
  "TC-BAR-04;TC-BAR-13;UI-AC-116",
  "点击「刀」后槽位变空，战场出现己方 token，粮占用 0→1，金保持 58。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_daodun"], [2, "char_nong"]]),
      now: () => 0,
    });
    session.clickCard(0, 0);
    return { session, now: 0, checks: ["58", "1/24", "空位", "「刀」出战 · 占粮 1 · 0 金"] };
  },
);

addScenario(
  "B11-R05",
  "自动合成：第二字到位合成关羽，不扣合成费",
  "TC-BAR-13;UI-AC-117",
  "已持「关」再抽到「羽」：槽位 0 变为整名「关羽」，红框内「已合成」+「可出战」，仅征兵扣 4 金。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_guan"]]),
      stream: fixedStream("char_yu", slotsState([[0, "char_guan"]])),
      now: () => 0,
    });
    session.recruit(0);
    return {
      session,
      now: 0,
      checks: ["54", "关羽", "可出战", "已合成", "已合成关羽，不扣金 · 可直接单击出战"],
    };
  },
);

addScenario(
  "B11-R06",
  "待招募武将单击：只提示缺字不扣费",
  "TC-BAR-13;UI-AC-117",
  "持有「关」未齐：牌面显示「缺羽 1/2」，单击仅原因条提示缺字并选中，不扣金、不改牌。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[1, "char_guan"]]),
      now: () => 0,
    });
    session.clickCard(1, 0);
    return { session, now: 0, checks: ["58", "缺羽 1/2", "缺羽 1/2，集齐自动合成"] };
  },
);

addScenario(
  "B11-R07",
  "粮不足：只拦出战并写需/余/缺/占用",
  "TC-BAR-08;UI-AC-13;UI-AC-118",
  "占满 24/24 时该牌降饱和标「粮不足」，原因条「粮不足：出战需 1 · 余 0 · 缺 1（占 24/24）」，不扣字/金。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_daodun"]], {
        foodCapacityCurrent: 24,
        units: Object.freeze([
          {
            id: "ally_unit_1",
            kind: "unit",
            refId: "unit_daodun",
            sourceCardId: "char_daodun",
            foodSlot: 24,
            status: "pending_entry",
            cell: null,
          },
        ]),
      }),
      now: () => 0,
    });
    session.clickCard(0, 0);
    return {
      session,
      now: 0,
      checks: ["24/24", "粮不足", "粮不足：出战需 1 · 余 0 · 缺 1（占 24/24）"],
    };
  },
);

addScenario(
  "B11-R08",
  "长按 400ms 换字中：松手前不扣金",
  "TC-BAR-07;TC-BAR-13;UI-AC-115",
  "长按进入「换字中」旋转/进度状态与提示「长按 400ms · 松手扣 4 金重掷该格」，此时金币仍 58；cancel 不扣金。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_daodun"], [1, "char_changqiang"]]),
      stream: fixedStream("char_gongbing", slotsState([[0, "char_daodun"], [1, "char_changqiang"]])),
      now: () => 1000,
    });
    session.beginSwap(0, 1000);
    return {
      session,
      now: 1000,
      checks: ["58", "换字中", "长按 400ms · 松手扣 4 金重掷该格"],
    };
  },
);

addScenario(
  "B11-R09",
  "换字松手扣 4 金，240ms 出新字「弓」",
  "TC-BAR-07;UI-AC-15;UI-AC-115",
  "松手提交后金 58→54；240ms 后槽位 0 出现新字「弓」并带「新」角标，原因条「换字成功：扣 4 金，抽到「弓」」。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_daodun"], [1, "char_changqiang"]]),
      stream: fixedStream("char_gongbing", slotsState([[0, "char_daodun"], [1, "char_changqiang"]])),
      now: () => 1000,
    });
    session.beginSwap(0, 1000);
    session.commitSwap(1010);
    return {
      session,
      now: 1010 + 240,
      checks: ["54", "弓", "新", "换字成功：扣 4 金，抽到「弓」"],
    };
  },
);

addScenario(
  "B11-R10",
  "屯田位满：招农失败不扣资源",
  "TC-BAR-06;TC-BAR-08;UI-AC-15",
  "4 个田位全占时单击农字提示「屯田位已满，无法招农」，牌面保留、金不变。",
  () => {
    const base = createSideResourceState(config, { selectedGenerals: ["gen_guanyu"] });
    const farmSlots = base.farmSlots.map((_, index) => ({
      farmerId: `ally_farmer_${index + 1}`,
      plantedRound: 1,
    }));
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[3, "char_nong"]], { farmSlots: Object.freeze(farmSlots) }),
      now: () => 0,
    });
    session.clickCard(3, 0);
    return { session, now: 0, checks: ["58", "农", "屯田位已满，无法招农"] };
  },
);

addScenario(
  "B11-R11",
  "锁定本回合：只读遮罩，后续操作全部拒绝",
  "TC-BAR-08;UI-AC-16",
  "锁定后显示「已锁定」「等待对手…」，倒计时「—」；再点征兵/卡牌/换字均被拒绝且资源不变。",
  () => {
    const session = createPrepSession({
      config,
      selectedGenerals: ["gen_guanyu"],
      state: slotsState([[0, "char_daodun"]]),
      now: () => 0,
    });
    session.lock(0);
    session.recruit(10);
    session.clickCard(0, 20);
    return { session, now: 100, checks: ["58", "已锁定", "等待对手…", "锁定后不可再操作", "—"] };
  },
);

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
const errors = [];
for (const scenario of scenarios) {
  const { session, now, checks } = scenario.build();
  const page = createPrepActionsPage({
    session,
    systemInfo: SYSTEM_INFO,
    tables,
    selectedGeneralIds: ["gen_guanyu"],
    now: () => now,
  });
  const recorder = createSvgContext();
  const viewport = computeViewport(SYSTEM_INFO);
  page.render({
    context: recorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now,
  });
  const state = page.getState();
  const missing = checks.filter((text) => !recorder.texts.includes(text));
  if (missing.length > 0) {
    errors.push(`${scenario.file}: missing ${missing.join(", ")}`);
  }
  const svg = recorder.toSvg();
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), svg, "utf8");
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    JSON.stringify(
      {
        file: scenario.file,
        title: scenario.title,
        caseId: scenario.caseId,
        expected: scenario.expected,
        checks,
        missing,
        state: {
          stateId: state.stateId,
          gold: state.gold,
          foodUsed: state.foodUsed,
          foodCap: state.foodCap,
          locked: state.locked,
          selectedSlot: state.selectedSlot,
          notice: state.notice,
          history: state.history,
        },
        scene: state.scene,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  summary.push({
    file: `${scenario.file}.svg`,
    png: `${scenario.file}.png`,
    title: scenario.title,
    caseId: scenario.caseId,
    pass: missing.length === 0,
    missing,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  JSON.stringify(
    {
      module: "B-11 备战页动作与字牌交互（SCR-05 子单）",
      generatedAt: new Date().toISOString(),
      frames: summary.length,
      passed: summary.filter((item) => item.pass).length,
      failed: summary.filter((item) => !item.pass).length,
      errors,
      framesDetail: summary,
    },
    null,
    2,
  ) + "\n",
  "utf8",
);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Rendered ${summary.length} B-11 evidence frames to ${OUT_DIR}`);
