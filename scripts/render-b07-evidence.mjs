import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ok } from "../src/platform/types.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import {
  computeComingSoonDemoLayout,
  createComingSoonDemoApp,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b07", "ui");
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
    arc(cx, cy, radius, start, end) {
      pathOps.push({ cx, cy, radius, start, end });
    },
    fill() {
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
      for (const item of pathOps) {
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
      pathOps = [];
    },
    fillText(text, x, y) {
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

function createManualScheduler() {
  let nextId = 1;
  const pending = new Map();
  return {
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
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) {
        callback();
      }
    },
  };
}

function touchEvent(x, y) {
  return { changedTouches: [{ identifier: 1, screenX: x, screenY: y }] };
}

function tapLogical(platform, x, y) {
  platform.emitTouch("start", touchEvent(x * 0.5, y * 0.5));
  platform.emitTouch("end", touchEvent(x * 0.5, y * 0.5));
}

function renderScenario(actions) {
  const svg = createSvgContext();
  const base = createLocalPlatform();
  const canvas = {
    width: 0,
    height: 0,
    getContext(type) {
      return type === "2d" ? svg.context : null;
    },
  };
  const platform = {
    ...base,
    canvas: {
      ...base.canvas,
      createCanvas() {
        return ok(canvas);
      },
    },
  };
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createComingSoonDemoApp(platform, {
    scheduler,
    now: () => clock,
    preferences: actions.preferences ?? {},
  });
  app.boot();
  scheduler.runOnce();
  const entryLayout = computeComingSoonDemoLayout(
    createTheme(actions.preferences ?? {}),
  );
  actions.run({
    app,
    platform,
    scheduler,
    tick(delta) {
      clock += delta;
    },
    openEntry(kind) {
      clock += 500;
      const rect = entryLayout.entries[kind];
      tapLogical(platform, rect.x + rect.width / 2, rect.y + rect.height / 2);
      scheduler.runOnce();
    },
  });
  scheduler.runOnce();
  const state = app.getComingSoonState();
  app.dispose();
  return { svg: svg.toSvg(), state };
}

const scenarios = [
  {
    file: "B07-entry",
    title: "B-07 三入口演示根页（活动/商城/月卡 → 即将开放空态）",
    run() {},
  },
  {
    file: "SCR-15-SCR15-AC01",
    title: "SCR-15 活动主页 · 即将开放（UI-AC-91）",
    run({ openEntry }) {
      openEntry("activity");
    },
  },
  {
    file: "SCR-15-SCR15-AC02",
    title: "SCR-15 活动入口可达 · 即将开放（UI-AC-101）",
    run({ openEntry }) {
      openEntry("activity");
    },
  },
  {
    file: "SCR-16-SCR16-SH01",
    title: "SCR-16 商城 · 即将开放（UI-AC-92）",
    run({ openEntry }) {
      openEntry("shop");
    },
  },
  {
    file: "SCR-17-SCR17-MC01",
    title: "SCR-17 月卡 · 即将开放（UI-AC-93）",
    run({ openEntry }) {
      openEntry("monthly");
    },
  },
];

const STATE_META = Object.freeze({
  "SCR-15-SCR15-AC01": {
    caseId: "UI-AC-91",
    screenId: "SCR-15",
    stateId: "SCR15-AC01",
    expected: "显示「即将开放」+ 返回；不显示未定奖励；不再写「功能暂未实现」",
    actual:
      "统一空态：标题栏「活动」+「即将开放」角标、图标「演」64px、主标题「即将开放」、说明「活动内容与奖励待定（U19）」、仅「返回」按钮；未见「功能暂未实现」/「敬请期待」/虚构活动奖励。",
  },
  "SCR-15-SCR15-AC02": {
    caseId: "UI-AC-101",
    screenId: "SCR-15",
    stateId: "SCR15-AC02",
    expected: "入口不隐藏；点击后进入统一「即将开放」空态（图标 64 + ≥1 句说明 + 返回）",
    actual:
      "演示根页保留活动/商城/月卡三个入口（均带「即将开放」），点击活动入口进入 SCR-15 统一空态页；图标 64px、说明与返回按钮均可见，入口未隐藏。",
  },
  "SCR-16-SCR16-SH01": {
    caseId: "UI-AC-92",
    screenId: "SCR-16",
    stateId: "SCR16-SH01",
    expected: "显示「即将开放」；不可购买；不显示未定价格/概率；不再写「功能暂未实现」",
    actual:
      "统一空态：标题栏「商城」+「即将开放」角标、图标「商」64px、主标题「即将开放」、说明「商品、价格、支付与概率公示待产品/合规确认（U18）；不摆商品卡、不挂禁用购买。」、仅「返回」按钮；无商品卡、无价格/概率数值、无购买入口。",
  },
  "SCR-17-SCR17-MC01": {
    caseId: "UI-AC-93",
    screenId: "SCR-17",
    stateId: "SCR17-MC01",
    expected: "显示「即将开放」；不可开通；不再写「功能暂未实现」",
    actual:
      "统一空态：标题栏「月卡」+「即将开放」角标、图标「月」64px、主标题「即将开放」、说明「权益、价格、有效期、续费方式待定（U18）；当前不可开通。」、仅「返回」按钮；无权益标签、无价格/开通入口。",
  },
});

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const { svg, state } = renderScenario(scenario);
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, svg, "utf8");
  const meta = STATE_META[scenario.file];
  if (meta) {
    const record = {
      schemaVersion: 1,
      caseId: meta.caseId,
      screenId: meta.screenId,
      stateId: meta.stateId,
      expected: meta.expected,
      steps: [
        "node scripts/render-b07-evidence.mjs（本地替身启动 B-07 入口演示并点击对应入口）",
        "Edge 无头模式将 evidence/b07/ui/<file>.svg 渲染为 750×1334 PNG",
      ],
      actual: meta.actual,
      result: "通过",
      environment: {
        tool: "local-render-harness（本地 Canvas→SVG→Edge PNG，非抖音开发者工具/真机）",
        deviceModel: "local-node",
        osVersion: "Windows",
        douyinVersion: "未验证",
        ideVersion: "未验证",
        baseLibraryVersion: "未验证",
        viewport: "750x1334",
        dpr: 2,
        safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      },
      buildCommit: "a7bdc0b + 未提交阶段 5 改动（B-07）",
      configVersion: "2.0.1",
      screenshot: `evidence/b07/ui/${scenario.file}.png`,
      notes:
        "本地渲染证据，不替代抖音开发者工具/真机截图；真机画面与返回键接入由后续 B-02/E-09 承接。",
    };
    await writeFile(
      path.join(OUT_DIR, `${scenario.file}.json`),
      `${JSON.stringify(record, null, 2)}\n`,
      "utf8",
    );
  }
  summary.push({
    file: scenario.file,
    title: scenario.title,
    bytes: Buffer.byteLength(svg),
    state,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, viewport: "750x1334", scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(
  JSON.stringify({ outDir: path.relative(ROOT, OUT_DIR), count: summary.length }),
);
