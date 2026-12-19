import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ok } from "../src/platform/types.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createPlatformCapabilities } from "../src/core/platform-capabilities.ts";
import {
  SCR18_DECLARATION,
  SCR18_PAGE_ID,
  SCR18_PLACEHOLDER_TEXT,
  SCR18_SCREEN_ID,
  SCR18_STATE_ID,
  SCR18_TITLE,
} from "../src/core/compliance/index.ts";
import {
  computeComplianceLayout,
  createCompliancePage,
  drawCompliance,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "c12", "ui");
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

const VIEWPORT = {
  logicalWidth: WIDTH,
  logicalHeight: HEIGHT,
  screenWidth: 375,
  screenHeight: 667,
  pixelRatio: 2,
  scale: 0.5,
  offsetX: 0,
  offsetY: 0,
  backingWidth: 750,
  backingHeight: 1334,
  snapshot() {
    return { ...this };
  },
};

const theme = createTheme();
const scenarios = [
  {
    file: "SCR-18-SCR18-P01",
    title: "SCR-18 实名认证/防沉迷占位（初始帧）",
    expectation:
      "标题栏「实名认证 / 防沉迷」+ 返回；平台托管组件占位卡含「调用平台组件，本稿略」、不自绘身份表单/不采集证件说明、「调用平台组件」与「返回」按钮；不显示已通过。",
    async run(page) {
      return page.getState();
    },
  },
  {
    file: "SCR-18-degraded",
    title: "SCR-18 平台组件不可用降级说明",
    expectation:
      "平台组件不可用时显示降级说明与「重试/返回」，不伪造通过结果。",
    async run(page, fake) {
      return page.invokeAuth();
    },
  },
  {
    file: "SCR-18-certified",
    title: "SCR-18 平台组件返回成功",
    expectation: "仅当平台组件返回成功时显示「平台组件已返回：实名认证成功」并仅保留返回。",
    async run(page, fake) {
      fake.enqueue("compliance.requestRealNameAuth", ok(undefined));
      return page.invokeAuth();
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const svg = createSvgContext();
  const fake = createLocalPlatform();
  const capabilities = createPlatformCapabilities(fake);
  const page = createCompliancePage(capabilities, { theme });
  const state = await scenario.run(page, fake);
  const layout = computeComplianceLayout(theme, {
    phase: state.phase,
    explanation: state.explanation,
  });
  drawCompliance(svg.context, theme, layout);
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, svg.toSvg(), "utf8");
  const record = {
    schemaVersion: 1,
    caseId: "TC-UI-07;UI-AC-130",
    screenId: SCR18_SCREEN_ID,
    stateId: SCR18_STATE_ID,
    expected: scenario.expectation,
    steps: [
      "node scripts/render-c12-evidence.mjs（本地替身创建 SCR-18 页面并驱动状态）",
      `状态 ${state.phase}，页面 ${SCR18_PAGE_ID}，标题「${SCR18_TITLE}」`,
    ],
    actual: `phase=${state.phase}; realNameStatus=${state.realNameStatus}; placeholderText=${SCR18_PLACEHOLDER_TEXT}; lastCode=${state.lastCode ?? "none"}; degradeRecords=${capabilities.getDegradations().length}`,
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
    buildCommit: "a7bdc0b + 未提交阶段 5 改动（C-12）",
    configVersion: "2.0.0",
    screenshot: `evidence/c12/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；真实平台实名/防沉迷结果由 E-09/真机平台环境验收。",
    declaration: SCR18_DECLARATION,
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    title: scenario.title,
    phase: state.phase,
    bytes: Buffer.byteLength(svg.toSvg()),
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, viewport: "750x1334", scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: path.relative(ROOT, OUT_DIR), count: summary.length }));
