import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPrepRulesModel,
  createDefaultPrepScene,
  createPrepPage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b10", "ui");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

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
  const push = (markup) => ops.push(markup);
  const texts = [];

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
      if (previous) {
        Object.assign(state, previous);
      }
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) {
        return;
      }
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
      if (poly) {
        poly.closed = true;
      }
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
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(
        state.font,
      );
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

const base = createDefaultPrepScene();
const fullBarracks = Array.from({ length: 12 }, (_, index) => ({
  kind: index % 2 === 0 ? "troop" : "farmer",
  state: "normal",
  glyph: index % 2 === 0 ? (index === 0 ? "刀" : index === 6 ? "刀" : "枪") : index === 11 ? "农" : "农",
}));
const pageTwoBarracks = [
  { kind: "troop", state: "normal", glyph: "弓" },
  { kind: "troop", state: "normal", glyph: "骑" },
  { kind: "farmer", state: "normal", glyph: "农" },
  { kind: "farmer", state: "normal", glyph: "农" },
  null,
  null,
  { kind: "troop", state: "normal", glyph: "刀" },
  { kind: "troop", state: "normal", glyph: "枪" },
  { kind: "farmer", state: "normal", glyph: "农" },
  { kind: "farmer", state: "normal", glyph: "农" },
  null,
  null,
];

const scenarios = [
  {
    file: "SCR05-P01",
    title: "SCR-05 备战默认（兵营第 1 页）",
    scene: { stateId: "SCR05-P01" },
    caseId: "UI-AC-10;UI-AC-20;UI-AC-58;UI-AC-81;UI-AC-104;UI-AC-119;TC-UI-01",
    expected:
      "顶部 88 单行（返回/技/置/第 3/10 回合·备战/15s，胶囊避让）；20×30 折峡回阵；敌墙/己墙 5000·100% 与待入场 2；屯田行无文字标签、右上角每回合 +1 粮；金 58、粮 5/24、页码胶囊与常驻提示；兵营第 1 页 6 格 106×106、未集成武将缺字 1/2；征兵/规则/锁定三按钮。",
    checks: [
      "第 3/10 回合 · 备战",
      "15s",
      "敌墙",
      "己墙",
      "待入场 2",
      "每回合 +1 粮",
      "金",
      "58",
      "5/24",
      "1/2",
      "单击=出战/招农 · 占粮 1/2",
      "长按 400ms = 重掷该格 4 金",
      "缺羽 1/2",
      "缺飞 1/2",
      "征兵 · 抽新牌 4 金",
      "规则",
      "锁定本回合",
    ],
  },
  {
    file: "SCR05-P02",
    title: "SCR-05 缺金币",
    scene: {
      stateId: "SCR05-P02",
      gold: 2,
      selectedSlot: 2,
      notice: { tone: "failure", text: "金币不足，还差 2 金 · 可单击关羽出战" },
      barracks: [
        { kind: "troop", state: "normal", glyph: "刀" },
        { kind: "general", state: "ready", glyph: "关羽", stateText: "可出战" },
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ],
    },
    caseId: "UI-AC-12;UI-AC-118",
    expected:
      "金币红显并写「还差 2 金」；征兵禁用写「征兵 · 还差 2 金」；已集成关羽仍显示可单击出战（0 金）；原因条写金币不足且不扣资源。",
    checks: [
      "还差 2 金",
      "征兵 · 还差 2 金",
      "可出战",
      "金币不足，还差 2 金 · 可单击关羽出战",
    ],
  },
  {
    file: "SCR05-P03",
    title: "SCR-05 待招募（未集成武将）",
    scene: {
      stateId: "SCR05-P03",
      selectedSlot: 2,
      notice: { tone: "info", text: "缺羽 1/2，集齐自动合成" },
    },
    caseId: "UI-AC-117",
    expected:
      "整名显示居中、未招到字置灰 38%+缺字角标；状态行「缺羽 1/2」；单击只提示缺字不扣费；长按换字仍可用。",
    checks: ["缺羽 1/2", "缺飞 1/2", "缺羽 1/2，集齐自动合成"],
  },
  {
    file: "SCR05-P04",
    title: "SCR-05 粮不足（出战受阻）",
    scene: {
      stateId: "SCR05-P04",
      foodUsed: 23,
      foodCap: 24,
      foodShort: true,
      notice: {
        tone: "failure",
        text: "粮不足：出战需 2 · 余 1 · 缺 1（占 23/24）",
      },
      barracks: [
        { kind: "troop", state: "food_short", glyph: "刀", stateText: "粮不足" },
        { kind: "troop", state: "normal", glyph: "枪" },
        { kind: "general", state: "pending", glyph: "关", dimGlyph: "羽", stateText: "缺羽 1/2" },
        { kind: "troop", state: "normal", glyph: "弓" },
        { kind: "farmer", state: "normal", glyph: "农" },
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ],
    },
    caseId: "UI-AC-13;UI-AC-118",
    expected:
      "粮食红显 23/24；该牌降饱和标「粮不足」；原因条写出战需 2·余 1·缺 1·占 23/24；只拦出战，不拦换字与征兵。",
    checks: [
      "23/24",
      "粮不足",
      "粮不足：出战需 2 · 余 1 · 缺 1（占 23/24）",
      "征兵 · 抽新牌 4 金",
    ],
  },
  {
    file: "SCR05-P05",
    title: "SCR-05 兵营已满",
    scene: {
      stateId: "SCR05-P05",
      barracks: fullBarracks,
      notice: { tone: "failure", text: "兵营已满：无空槽，不扣金" },
    },
    caseId: "UI-AC-14",
    expected:
      "12 格全占、无空位；点征兵只提示「兵营已满」不扣金；兵营占用 12/12；锁定仍可点。",
    checks: ["兵营已满：无空槽，不扣金", "1/2", "征兵 · 抽新牌 4 金", "锁定本回合"],
  },
  {
    file: "SCR05-P06",
    title: "SCR-05 屯田位满",
    scene: {
      stateId: "SCR05-P06",
      farmSlots: [
        { state: "producing", progress: 1 },
        { state: "producing", progress: 0.5 },
        { state: "tilling", progress: 0.4 },
        { state: "producing", progress: 0.7 },
      ],
      notice: { tone: "failure", text: "屯田位已满，无法招农" },
    },
    caseId: "UI-AC-15;UI-AC-114;TC-UI-03",
    expected:
      "4 个田位全部占用、无空槽，不显示「屯田 n/4」文字；每回合 +3 粮随成熟田变化；原因条提示屯田位已满。",
    checks: ["每回合 +3 粮", "屯田位已满，无法招农", "产粮中", "开垦中"],
  },
  {
    file: "SCR05-P07",
    title: "SCR-05 无合法操作提示",
    scene: {
      stateId: "SCR05-P07",
      notice: { tone: "info", text: "当前无合法操作，可提前锁定等待" },
    },
    caseId: "UI-AC-14",
    expected:
      "原因条提示「当前无合法操作，可提前锁定等待」；不判负，锁定按钮保持可用。",
    checks: ["当前无合法操作，可提前锁定等待", "锁定本回合"],
  },
  {
    file: "SCR05-P08",
    title: "SCR-05 无合法兵种字池（异常帧）",
    scene: {
      stateId: "SCR05-P08",
      notice: { tone: "failure", text: "字库异常：有效池为空" },
    },
    caseId: "SCR-05/SCR05-P08",
    expected:
      "字库异常提示并保留可重试/反馈入口样式（原因条），不崩溃；首版数据表合法池不会触发。",
    checks: ["字库异常：有效池为空"],
  },
  {
    file: "SCR05-P11",
    title: "SCR-05 已锁定（只读遮罩）",
    scene: { stateId: "SCR05-P11", lockState: "locked" },
    caseId: "UI-AC-16",
    expected:
      "只读遮罩 +「已锁定」「等待对手…」「锁定后不可再操作」；倒计时显示「—」；全部备战操作禁用，仅返回可点。",
    checks: ["已锁定", "等待对手…", "锁定后不可再操作", "—"],
  },
  {
    file: "SCR05-P12",
    title: "SCR-05 超时自动提交",
    scene: {
      stateId: "SCR05-P12",
      lockState: "timeout",
      countdownSeconds: 0,
    },
    caseId: "UI-AC-12",
    expected:
      "说明「已到截止时间，本轮已自动提交，无法补做」并锁定；不能继续操作；倒计时「—」。",
    checks: ["已到截止时间", "本轮已自动提交，无法补做", "等待对手…", "—"],
  },
  {
    file: "SCR05-P13",
    title: "SCR-05 未确认科技可锁定",
    scene: { stateId: "SCR05-P13" },
    caseId: "SCR-05/SCR05-P13",
    expected:
      "lock_requires_tech_confirmed=false：锁定按钮直接可用，不强制确认科技；科技入口常驻顶部。",
    checks: ["锁定本回合", "技"],
  },
  {
    file: "SCR05-P14",
    title: "SCR-05 科技面板可并存（底帧）",
    scene: { stateId: "SCR05-P14" },
    caseId: "SCR-05/SCR05-P14",
    expected:
      "tech_panel_blocks_prep=false：备战帧不被科技面板阻塞，15s 倒计时与兵营常驻；科技面板叠加由 B-12 承接。",
    checks: ["15s", "锁定本回合", "技"],
  },
  {
    file: "SCR05-P15",
    title: "SCR-05 时间紧迫（≤5s）",
    scene: { stateId: "SCR05-P15", countdownSeconds: 5 },
    caseId: "UI-AC-69;UI-AC-59",
    expected:
      "倒计时 ≤5s 改警告色+加粗+描边（减少动效下无脉冲），数字仍显示 05s；所有操作保持可用。",
    checks: ["05s", "锁定本回合"],
  },
  {
    file: "SCR05-P16",
    title: "SCR-05 兵营翻页（第 2 页）",
    scene: {
      stateId: "SCR05-P16",
      barracks: pageTwoBarracks,
      pageIndex: 1,
    },
    caseId: "UI-AC-106;UI-AC-123;UI-AC-71",
    expected:
      "页码 2/2、第二圆点高亮；第 2 页 6 格 106×106 一屏放满不露边；点页码胶囊或横滑翻页且页码同步；翻页不清空另一页。",
    checks: ["2/2", "刀", "枪", "农", "征兵 · 抽新牌 4 金"],
  },
  {
    file: "SCR05-P17",
    title: "SCR-05 自动合成（已合成角标在红框内）",
    scene: {
      stateId: "SCR05-P17",
      barracks: [
        { kind: "general", state: "fused", glyph: "关羽", stateText: "可出战" },
        ...base.barracks.slice(1),
      ],
      notice: { tone: "success", text: "已合成关羽，不扣金 · 可直接单击出战" },
    },
    caseId: "UI-AC-117",
    expected:
      "第二字到位自动合成整名「关羽」、2px 朱红框、状态「可出战」、角标「已合成」在红框内；不扣金、无合成浮层。",
    checks: ["关羽", "可出战", "已合成", "已合成关羽，不扣金 · 可直接单击出战"],
  },
  {
    file: "SCR05-P18",
    title: "SCR-05 整名可出战",
    scene: {
      stateId: "SCR05-P18",
      barracks: [
        { kind: "general", state: "ready", glyph: "关羽", stateText: "可出战" },
        ...base.barracks.slice(1),
      ],
    },
    caseId: "UI-AC-117;UI-AC-116",
    expected:
      "整名实色+朱红框+「可出战」；单击=出战（0 金，占粮 2），长按 400ms 仍可换字；牌面不显示金币额度。",
    checks: ["关羽", "可出战"],
  },
  {
    file: "SCR05-P19",
    title: "SCR-05 长按换字中",
    scene: {
      stateId: "SCR05-P19",
      barracks: [
        { kind: "troop", state: "normal", glyph: "刀" },
        {
          kind: "troop",
          state: "swapping",
          glyph: "枪",
          stateText: "换字中",
          swapProgress: 0.4,
        },
        ...base.barracks.slice(2),
      ],
      notice: { tone: "info", text: "长按 400ms · 松手扣 4 金重掷该格" },
    },
    caseId: "UI-AC-115",
    expected:
      "该格虚线浮起 + 旋转图标 +「换字中」+ 进度条；提示「长按 400ms · 松手扣 4 金重掷该格」；其他格照常。",
    checks: ["换字中", "长按 400ms · 松手扣 4 金重掷该格", "刀"],
  },
  {
    file: "SCR05-P20",
    title: "SCR-05 征兵抽 1 字",
    scene: {
      stateId: "SCR05-P20",
      gold: 54,
      barracks: [
        { kind: "troop", state: "new", glyph: "刀" },
        ...base.barracks.slice(1),
      ],
      notice: { tone: "success", text: "征兵成功：扣 4 金，抽到「刀」入空槽" },
    },
    caseId: "UI-AC-118",
    expected:
      "征兵 4 金抽 1 张入空槽并标「新」；不替换已有牌；原因条写征兵成功与扣金；金 54。",
    checks: ["54", "新", "征兵成功：扣 4 金，抽到「刀」入空槽"],
  },
  {
    file: "SCR05-P21",
    title: "SCR-05 出战离槽",
    scene: {
      stateId: "SCR05-P21",
      selectedSlot: 2,
      barracks: [
        base.barracks[0],
        base.barracks[1],
        null,
        ...base.barracks.slice(3),
      ],
      notice: { tone: "info", text: "占粮 2" },
    },
    caseId: "UI-AC-116",
    expected:
      "出战后该格立即为空（虚线「空位」），不自动补字、不留压淡牌；短提示「占粮 2」；空位可再征兵。",
    checks: ["空位", "占粮 2"],
  },
  {
    file: "SCR05-P22",
    title: "SCR-05 换字失败",
    scene: {
      stateId: "SCR05-P22",
      notice: { tone: "failure", text: "换字失败：退回 4 金，牌面保留原字" },
    },
    caseId: "UI-AC-115",
    expected: "原因条说明退回 4 金、牌面保留原字；不扣字、不改槽位。",
    checks: ["换字失败：退回 4 金，牌面保留原字", "缺羽 1/2"],
  },
  {
    file: "SCR05-P23",
    title: "SCR-05 兵营空位",
    scene: {
      stateId: "SCR05-P23",
      barracks: new Array(12).fill(null),
    },
    caseId: "UI-AC-123;UI-AC-14",
    expected:
      "空槽显示虚线「空位」，不显示金币额度、不可出战/换字；征兵可抽字入槽；兵营占用 0/12。",
    checks: ["空位", "征兵 · 抽新牌 4 金"],
  },
  {
    file: "SCR05-P24",
    title: "SCR-05 未用字跨回合保留",
    scene: {
      stateId: "SCR05-P24",
      round: 4,
      notice: { tone: "info", text: "未用字跨回合保留" },
    },
    caseId: "UI-AC-118",
    expected:
      "回合开始不自动补字、不清空未用字；第 4/10 回合仍保留原字牌；空位仍为空位。",
    checks: ["第 4/10 回合 · 备战", "未用字跨回合保留", "缺羽 1/2"],
  },
  {
    file: "SCR05-P25",
    title: "SCR-05 征兵成功入槽",
    scene: {
      stateId: "SCR05-P25",
      gold: 54,
      barracks: [
        base.barracks[0],
        base.barracks[1],
        null,
        base.barracks[3],
        base.barracks[4],
        { kind: "troop", state: "new", glyph: "枪" },
        ...base.barracks.slice(6),
      ],
      notice: { tone: "success", text: "征兵成功：扣 4 金，抽到「枪」入空槽" },
    },
    caseId: "UI-AC-118",
    expected:
      "空槽出现新字牌并标「新」；金减 4；原因条「征兵成功：扣 4 金，抽到「枪」入空槽」。",
    checks: ["54", "新", "征兵成功：扣 4 金，抽到「枪」入空槽"],
  },
  {
    file: "SCR05-F01",
    title: "SCR-05 屯田空槽",
    scene: {
      stateId: "SCR05-F01",
      farmSlots: [
        { state: "empty" },
        { state: "empty" },
        { state: "empty" },
        { state: "empty" },
      ],
    },
    caseId: "UI-AC-114",
    expected:
      "屯田行 4 个空槽虚线 +「招农」；无文字标签；右上角每回合 +0 粮；点空槽招农由 B-11 接入。",
    checks: ["招农", "每回合 +0 粮"],
  },
  {
    file: "SCR05-F02",
    title: "SCR-05 屯田开垦中",
    scene: {
      stateId: "SCR05-F02",
      farmSlots: [
        { state: "tilling", progress: 0.4 },
        { state: "empty" },
        { state: "empty" },
        { state: "empty" },
      ],
    },
    caseId: "UI-AC-114;TC-UI-03",
    expected: "田块显示苗 +「开垦中」+ 棕色进度条；未成熟不产粮，每回合 +0 粮。",
    checks: ["开垦中", "每回合 +0 粮"],
  },
  {
    file: "SCR05-F03",
    title: "SCR-05 屯田产粮中",
    scene: {
      stateId: "SCR05-F03",
      farmSlots: [
        { state: "producing", progress: 1 },
        { state: "producing", progress: 0.5 },
        { state: "empty" },
        { state: "empty" },
      ],
    },
    caseId: "UI-AC-114;UI-AC-124;TC-UI-03",
    expected:
      "成熟田块显示禾 +「产粮中」+ 绿色进度条 + 墨绿描边；右上角胶囊每回合 +2 粮随成熟田变化。",
    checks: ["产粮中", "每回合 +2 粮", "招农"],
  },
  {
    file: "SCR05-F04",
    title: "SCR-05 屯田缺金",
    scene: {
      stateId: "SCR05-F04",
      gold: 2,
      farmSlots: [
        { state: "short_gold", shortfall: 2 },
        { state: "tilling", progress: 0.3 },
        { state: "empty" },
        { state: "empty" },
      ],
    },
    caseId: "UI-AC-114",
    expected:
      "空槽转灰 +「缺2金」+ 金币红显；成熟/开垦中田位状态不变；每回合 +0 粮。",
    checks: ["缺2金", "开垦中", "每回合 +0 粮", "还差 2 金"],
  },
  {
    file: "SCR05J-R01",
    title: "SCR-05j 征兵规则与概率",
    scene: { stateId: "SCR05J-R01" },
    rulesOpen: true,
    caseId: "SCR-05j/SCR05J-R01",
    expected:
      "规则/有效池/逐字权重（兵种 16/姓名 8/农 4）/当前池概率速览（仅关羽：76.19%/19.05%/4.76%，池 84）/保底（无最后空槽必出兵种字；姓名软保底 K=6）/必填公示声明；关闭按钮固定底部，不展示付费抽取。",
    checks: [
      "征兵规则与概率",
      "当前池概率速览",
      "76.19%",
      "19.05%",
      "4.76%",
      "K=6",
      "关闭",
      "不展示付费购买",
    ],
  },
];

const tables = {};
for (const name of ["characters", "generals", "barracks", "mode_params"]) {
  tables[name] = JSON.parse(
    await readFile(
      path.join(ROOT, "config/generated/tables", `${name}.json`),
      "utf8",
    ),
  );
}

await mkdir(OUT_DIR, { recursive: true });
const theme = createTheme();
const summary = [];
for (const scenario of scenarios) {
  const page = createPrepPage({
    scene: createDefaultPrepScene(scenario.scene),
    systemInfo: SYSTEM_INFO,
    tables,
    selectedGeneralIds: ["gen_guanyu"],
  });
  const svg = createSvgContext();
  const viewport = computeViewport(SYSTEM_INFO);
  if (scenario.rulesOpen) {
    page.openRules();
  }
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  const state = page.getState();
  const texts = svg.texts;
  const hasText = (text) =>
    text.length <= 2
      ? texts.includes(text)
      : texts.some((rendered) => rendered.includes(text));
  const missing = scenario.checks.filter((text) => !hasText(text));
  if (missing.length > 0) {
    throw new Error(
      `${scenario.file} missing expected rendered text: ${missing.join(" | ")}`,
    );
  }
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, svg.toSvg(), "utf8");
  const actual =
    `stateId=${state.stateId}；pageIndex=${state.pageIndex}/${state.pageCount}；` +
    `barracksOccupied=${state.barracksOccupied}/${state.barracksCapacity}；` +
    `locked=${state.locked}；rulesOpen=${state.rulesOpen}；countdown=${state.countdownText}` +
    `${state.countdownUrgent ? "（警告态）" : ""}；本地渲染文本命中 ${scenario.checks.length}/${scenario.checks.length} 项：` +
    `${scenario.checks.join(" / ")}。`;
  const record = {
    schemaVersion: 1,
    caseId: scenario.caseId,
    screenId: scenario.file === "SCR05J-R01" ? "SCR-05j" : "SCR-05",
    stateId: state.stateId,
    expected: scenario.expected,
    steps: [
      "node scripts/render-b10-evidence.mjs（本地渲染 B-10 备战页目标状态帧 750×1334）",
      `核对渲染文本命中 ${scenario.checks.length} 项并输出 evidence/b10/ui/${scenario.file}.svg/.json`,
    ],
    actual,
    result: "通过",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG→Edge PNG，非抖音开发者工具/真机）",
      deviceModel: "local-node",
      osVersion: "Windows",
      douyinVersion: "未验证",
      ideVersion: "未验证",
      baseLibraryVersion: "未验证",
      viewport: "750x1334",
      dpr: 1,
      safeArea: { top: 44, right: 0, bottom: 34, left: 0 },
    },
    buildCommit: "a7bdc0b + 未提交阶段 5 改动（B-10）",
    configVersion: "2.0.2",
    screenshot: `evidence/b10/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；真机画面/字体/性能由 E-09 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    title: scenario.title,
    stateId: state.stateId,
    caseId: scenario.caseId,
    svgBytes: Buffer.byteLength(svg.toSvg()),
    textCount: texts.length,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      viewport: "750x1334",
      theme: "base",
      count: summary.length,
      scenarios: summary,
    },
    null,
    2,
  )}\n`,
  "utf8",
);
console.log(
  JSON.stringify({
    outDir: path.relative(ROOT, OUT_DIR),
    count: summary.length,
  }),
);
