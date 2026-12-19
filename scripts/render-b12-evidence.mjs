import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createTechChoicePage,
  createTechReadonlyPage,
} from "../src/view/pages/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createTechConfig, createTechState } from "../src/core/tech/index.ts";
import { createDefaultPrepScene } from "../src/view/pages/prep.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b12", "ui");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;
const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300 },
};

const TABLE_NAMES = [
  "techs",
  "mode_params",
  "barracks",
  "economy_params",
  "map",
  "characters",
  "units",
  "generals",
  "name_recipes",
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
const config = createTechConfig(tables);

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
            .map(
              (point, index) =>
                `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`,
            )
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
            .map(
              (point, index) =>
                `${index === 0 ? "M" : "L"} ${num(point.x)} ${num(point.y)}`,
            )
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

function rowOption(familyId, tier, currentTier, isDefault = false) {
  const family = config.family(familyId);
  const row = config.rowForTier(familyId, tier);
  if (!family || !row) throw new Error(`missing tech ${familyId} t${tier}`);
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

function techSelected(familyId, tier) {
  const row = config.rowForTier(familyId, tier);
  if (!row) throw new Error(`missing tech ${familyId} t${tier}`);
  return Object.freeze({
    familyId,
    techId: row.id,
    name: row.name,
    direction: row.direction,
    isGeneric: row.isGeneric,
    tier: row.tier,
    effectType: row.effectType,
    effectValue: row.effectValue,
    appliesTo: row.appliesTo,
  });
}

const fullOffer = Object.freeze({
  round: 6,
  options: Object.freeze([
    rowOption("tech_m1", 2, 1, false),
    rowOption("tech_g1", 1, 0, true),
    rowOption("tech_d1", 1, 0, false),
  ]),
  defaultOptionId: "tech_g1_t1",
  poolStatus: "full",
});

const selectedM1T1 = Object.freeze({ tech_m1: techSelected("tech_m1", 1) });

function makeState(overrides = {}) {
  return {
    ...createTechState(),
    activeRound: fullOffer.round,
    offer: fullOffer,
    ...overrides,
  };
}

function prepScene(round = 6) {
  return createDefaultPrepScene({
    round,
    phaseLabel: "备战",
    countdownSeconds: 9,
    gold: 58,
    foodUsed: 5,
    foodCap: 24,
  });
}

const scenarios = [];

function addScenario(file, title, caseId, expected, build) {
  scenarios.push({ file, title, caseId, expected, build });
}

addScenario(
  "SCR-06-SCR06-T01",
  "科技三选一：未选（三卡 + 默认角标 + 共用倒计时）",
  "UI-AC-22;SCR06-T01",
  "三卡横排 224×240：强弩 军事·T2 攻击 +14%（对象 弓兵）、扩军 通用·T1 粮食上限 +4（默认角标、对象 己方全局）、加固 城防·T1 城墙减伤 +8%（对象 己方城墙）；确认科技主按钮；共用倒计时 09s。",
  () => {
    const page = createTechChoicePage({
      config,
      state: makeState({ selected: selectedM1T1 }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 9,
    });
    return {
      page,
      checks: [
        "第 6/10 回合 · 科技",
        "金 58 · 粮 5/24",
        "09s",
        "选择科技",
        "默认项：未选时自动采用",
        "默认",
        "强弩",
        "军事 · T2",
        "攻击 +14%",
        "对象 弓兵",
        "扩军",
        "通用 · T1",
        "粮食上限 +4",
        "对象 己方全局",
        "加固",
        "城防 · T1",
        "城墙减伤 +8%",
        "对象 己方城墙",
        "确认科技",
        "确认后本轮立即生效，不可改选",
        "关闭 × ≠ 确认；到点自动采用暂选/默认项。",
      ],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T02",
  "科技三选一：暂选（朱红描边 +「暂选」，仅预览）",
  "UI-AC-23;SCR06-T02",
  "强弩卡 3px 朱红描边 + 右上「暂选」角标；不产生收益；默认项角标仍可解释；计时不重置。",
  () => {
    const page = createTechChoicePage({
      config,
      state: makeState({
        selected: selectedM1T1,
        provisionalOptionId: "tech_m1_t2",
      }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 9,
    });
    return {
      page,
      checks: ["暂选", "强弩", "默认", "确认科技", "09s"],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T03",
  "科技三选一：已确认（锁定不可改选）",
  "UI-AC-26;SCR06-T03",
  "强弩卡锁定为「已确认」，其他卡禁用；主按钮变为「已确认」；说明「本轮科技已生效，不可改选」。",
  () => {
    const page = createTechChoicePage({
      config,
      state: makeState({
        selected: { tech_m1: techSelected("tech_m1", 2) },
        provisionalOptionId: "tech_m1_t2",
        confirmedOptionId: "tech_m1_t2",
      }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 9,
    });
    return {
      page,
      checks: [
        "已确认",
        "已确认，不可改选",
        "本轮科技已生效，不可改选",
        "关闭面板返回备战 · 已选科技可在只读页查看",
        "强弩",
        "扩军",
        "加固",
      ],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T04",
  "科技三选一：超时·有暂选（自动确认暂选）",
  "UI-AC-24;SCR06-T04",
  "倒计时 00s；有暂选时超时自动确认暂选并提示「已自动确认暂选科技：强弩」；面板状态为已确认。",
  () => {
    const remaining = { value: 0 };
    const page = createTechChoicePage({
      config,
      state: makeState({
        selected: selectedM1T1,
        provisionalOptionId: "tech_m1_t2",
      }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(6),
      remainingSeconds: () => remaining.value,
    });
    page.handleDeadline();
    return {
      page,
      checks: [
        "00s",
        "已自动确认暂选科技：强弩",
        "已确认",
        "已确认，不可改选",
      ],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T05",
  "科技三选一：超时·无暂选（应用默认项并提示）",
  "UI-AC-25;SCR06-T05",
  "倒计时 00s；无暂选时超时应用默认项并提示「已应用默认项：扩军」，展示已确认状态。",
  () => {
    const remaining = { value: 0 };
    const page = createTechChoicePage({
      config,
      state: makeState({ selected: selectedM1T1 }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(6),
      remainingSeconds: () => remaining.value,
    });
    page.handleDeadline();
    return {
      page,
      checks: ["00s", "已应用默认项：扩军", "已确认", "已确认，不可改选"],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T06",
  "科技三选一：关闭面板（不确认、不重置计时，返回备战背景）",
  "UI-AC-23;SCR06-T06",
  "点 × 后关闭面板：未确认、未放弃；暂选保留；共用倒计时 07s 不变；重新打开仍为暂选态。本帧显示关闭后的备战背景。",
  () => {
    const remaining = { value: 7 };
    const page = createTechChoicePage({
      config,
      state: makeState({
        selected: selectedM1T1,
        provisionalOptionId: "tech_m1_t2",
      }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(6),
      remainingSeconds: () => remaining.value,
    });
    const layout = page.getState().layout;
    const hit = layout.closeHitRect;
    page.onInput({
      type: "tap",
      x: hit.x + hit.width / 2,
      y: hit.y + hit.height / 2,
      screenX: hit.x + hit.width / 2,
      screenY: hit.y + hit.height / 2,
      pointerId: 1,
      timestamp: 10,
      durationMs: 0,
    });
    return {
      page,
      checks: ["第 6/10 回合 · 科技"],
      verify(state) {
        if (state.closed !== true) throw new Error("panel should be closed");
        if (state.provisionalOptionId !== "tech_m1_t2") {
          throw new Error("provisional should be preserved");
        }
        if (state.confirmedOptionId !== null) {
          throw new Error("close must not confirm");
        }
        if (state.remainingText !== "07s") {
          throw new Error(`timer changed: ${state.remainingText}`);
        }
        if (state.stateId !== "SCR06-T06") {
          throw new Error(`unexpected stateId ${state.stateId}`);
        }
      },
    };
  },
);

addScenario(
  "SCR-06-SCR06-T07-short",
  "科技三选一：池不足（2 张可选，提示「本轮可选科技不足」）",
  "UI-AC-28;SCR06-T07",
  "池不足时只显示 2 张候选并提示「本轮可选科技不足」；不报错卡死；确认按钮仍可用。",
  () => {
    const shortOffer = Object.freeze({
      round: 6,
      options: Object.freeze([
        rowOption("tech_m1", 2, 1, false),
        rowOption("tech_g1", 1, 0, true),
      ]),
      defaultOptionId: "tech_g1_t1",
      poolStatus: "short",
    });
    const page = createTechChoicePage({
      config,
      state: {
        ...createTechState(),
        activeRound: shortOffer.round,
        offer: shortOffer,
        selected: selectedM1T1,
      },
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 9,
    });
    return {
      page,
      checks: [
        "本轮可选科技不足",
        "强弩",
        "扩军",
        "默认",
        "确认科技",
      ],
    };
  },
);

addScenario(
  "SCR-06-SCR06-T07-empty",
  "科技三选一：空池（跳过科技并记录）",
  "UI-AC-28;SCR06-T07",
  "空池时显示「本回合跳过科技」，不渲染卡片、不卡死；确认按钮禁用。",
  () => {
    const emptyOffer = Object.freeze({
      round: 6,
      options: Object.freeze([]),
      defaultOptionId: null,
      poolStatus: "empty",
    });
    const page = createTechChoicePage({
      config,
      state: {
        ...createTechState(),
        activeRound: emptyOffer.round,
        offer: emptyOffer,
      },
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 9,
    });
    return {
      page,
      checks: ["本回合跳过科技", "选择科技", "确认科技", "09s"],
    };
  },
);

addScenario(
  "OVL-05-OVL05-TD01",
  "科技卡详情（OVL-05）：强弩 T2（当前 T1 → 升阶替换）",
  "UI-AC-49;UI-AC-72;OVL05-TD01",
  "点卡片右下「详情」或长按展开详情：名称/方向·等级/核心收益/对象优先；显示档位变化 当前 T1 → T2（替换旧档）、差值 较当前档 +6%、叠加/时长/生效；顶部信息条与倒计时 08s 不被遮挡；关闭≠确认/放弃。",
  () => {
    const page = createTechChoicePage({
      config,
      state: makeState({ selected: selectedM1T1 }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 8,
    });
    page.openDetail("tech_m1_t2");
    return {
      page,
      checks: [
        "科技详情",
        "强弩",
        "军事 · T2",
        "攻击 +14%",
        "弓兵",
        "方向 · 等级",
        "档位变化",
        "当前 T1 → T2（替换旧档）",
        "差值",
        "较当前档 +6%",
        "叠加",
        "同类型加算；同名替换旧档",
        "时长",
        "本局",
        "生效",
        "确认后本轮（不追补已结算）",
        "点空白或关闭收起 · 关闭 ≠ 确认/放弃，计时不重置",
        "确认科技",
        "08s",
      ],
    };
  },
);

addScenario(
  "OVL-05-OVL05-TD01-default",
  "科技卡详情（OVL-05）：默认项「扩军」+ 默认采用说明",
  "UI-AC-49;UI-AC-72;OVL05-TD01",
  "默认项详情显示方向/等级/效果/目标，并写明「默认项：未选时自动采用」；确认按钮只确认当前卡。",
  () => {
    const page = createTechChoicePage({
      config,
      state: makeState({ selected: selectedM1T1 }),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(),
      remainingSeconds: () => 8,
    });
    page.openDetail("tech_g1_t1");
    return {
      page,
      checks: [
        "科技详情",
        "扩军",
        "通用 · T1",
        "粮食上限 +4",
        "己方全局",
        "默认项",
        "未选时自动采用",
        "默认项：未选时自动采用",
        "确认科技",
      ],
    };
  },
);

addScenario(
  "SCR-05i-SCR05I-V01",
  "已选科技只读（SCR-05i）：已生效 2 项",
  "SCR05I-V01",
  "只读弹层「已选科技」+ 条目数 2 项；只列已生效：强弩 军事·T2 攻击 +14% 适用对象：弓兵；加固 城防·T1 城墙减伤 +8% 适用对象：己方城墙；每行「已生效」；底部「只读查看 · 关闭返回备战」+ 关闭按钮；不展示候选/不改选。",
  () => {
    const selected = {
      tech_m1: techSelected("tech_m1", 2),
      tech_d1: techSelected("tech_d1", 1),
    };
    const page = createTechReadonlyPage({
      techState: { ...createTechState(), selected },
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(6),
    });
    return {
      page,
      checks: [
        "已选科技",
        "已生效科技 · 2 项",
        "强弩",
        "军事 · T2",
        "攻击 +14%",
        "适用对象：弓兵",
        "加固",
        "城防 · T1",
        "城墙减伤 +8%",
        "适用对象：己方城墙",
        "已生效",
        "只读查看 · 关闭返回备战",
        "关闭",
      ],
      forbid: ["暂选", "默认", "确认科技"],
    };
  },
);

addScenario(
  "SCR-05i-SCR05I-V02",
  "已选科技只读（SCR-05i）：空态「暂无已生效科技」",
  "SCR05I-V02",
  "无已生效科技时显示明确空状态「暂无已生效科技」；不展示任何候选科技、不展示暂选/默认；可关闭返回备战。",
  () => {
    const page = createTechReadonlyPage({
      techState: createTechState(),
      tables,
      systemInfo: SYSTEM_INFO,
      prepScene: prepScene(6),
    });
    return {
      page,
      checks: [
        "已选科技",
        "已生效科技 · 0 项",
        "暂无已生效科技",
        "只读查看 · 关闭返回备战",
        "关闭",
      ],
      forbid: ["暂选", "默认", "确认科技", "强弩", "扩军", "加固"],
    };
  },
);

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
const errors = [];
for (const scenario of scenarios) {
  const { page, checks, forbid = [], verify } = scenario.build();
  const recorder = createSvgContext();
  const viewport = computeViewport(SYSTEM_INFO);
  page.render({
    context: recorder.context,
    viewport,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  const state = page.getState();
  const missing = checks.filter((text) => !recorder.texts.includes(text));
  const forbidden = forbid.filter((text) => recorder.texts.includes(text));
  if (verify) {
    try {
      verify(state);
    } catch (error) {
      errors.push(`${scenario.file}: ${error.message}`);
    }
  }
  if (missing.length > 0) {
    errors.push(`${scenario.file}: missing ${missing.join(", ")}`);
  }
  if (forbidden.length > 0) {
    errors.push(`${scenario.file}: forbidden ${forbidden.join(", ")}`);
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
        forbidden,
        state: {
          stateId: state.stateId,
          screenId: state.screenId,
          round: state.round,
          roundsTotal: state.roundsTotal,
          remainingText: state.remainingText,
          remainingSeconds: state.remainingSeconds,
          countdownUrgent: state.countdownUrgent,
          gold: state.gold,
          foodUsed: state.foodUsed,
          foodCap: state.foodCap,
          poolStatus: state.poolStatus,
          optionCount: state.optionCount ?? state.count,
          defaultOptionId: state.defaultOptionId,
          provisionalOptionId: state.provisionalOptionId,
          confirmedOptionId: state.confirmedOptionId,
          panelClosed: state.panelClosed,
          closed: state.closed,
          banner: state.banner,
          cards: state.cards,
          items: state.items,
          detailOpen: state.detailOpen,
          detailOptionId: state.detailOptionId,
          detail: state.detail,
          lastResolution: state.lastResolution,
        },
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
    pass: missing.length === 0 && forbidden.length === 0,
    missing,
    forbidden,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  JSON.stringify(
    {
      module: "B-12 科技三选一（SCR-06）+ 已选科技只读（SCR-05i）+ 科技详情（OVL-05）",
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
console.log(`Rendered ${summary.length} B-12 evidence frames to ${OUT_DIR}`);
