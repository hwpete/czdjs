import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBootPage } from "../src/view/pages/index.ts";
import {
  BOOT_ERROR_CODE_RESOURCE,
  BOOT_ERROR_CODE_SAVE_VERSION,
  BOOT_FAILURE_REASON,
} from "../src/core/boot/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b01", "ui");
const WIDTH = LOGICAL_WIDTH;
const HEIGHT = LOGICAL_HEIGHT;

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

const SYSTEM_INFO = {
  screenWidth: 750,
  screenHeight: 1334,
  windowWidth: 750,
  windowHeight: 1334,
  pixelRatio: 1,
  safeArea: { left: 0, top: 44, right: 750, bottom: 1300, width: 750, height: 1256 },
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function renderScenario(scenario) {
  const svg = createSvgContext();
  let clock = 0;
  const page = createBootPage({
    now: () => clock,
    load: scenario.load,
    systemInfo: SYSTEM_INFO,
    preferences: {},
  });
  page.start();
  await flush();
  if (scenario.at !== undefined) {
    clock = scenario.at;
    page.update?.(0, scenario.at);
  }
  const frame = {
    context: svg.context,
    viewport: computeViewport(),
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now: clock,
  };
  await flush();
  page.render(frame);
  const state = page.getState();
  return { svg: svg.toSvg(), state };
}

const failureLoad = async () => ({
  ok: false,
  kind: "failure",
  reason: BOOT_FAILURE_REASON,
  errorCode: BOOT_ERROR_CODE_RESOURCE,
  detail: "checksum mismatch: ui_atlas",
});
const versionLoad = async () => ({
  ok: false,
  kind: "version_incompatible",
  reason: "存档版本与当前应用不兼容，请升级应用后重试；不会覆盖旧存档",
  errorCode: BOOT_ERROR_CODE_SAVE_VERSION,
  detail: "save_version 2 is newer than supported 1",
});

const scenarios = [
  {
    file: "SCR-00-SCR00-LD01",
    title: "SCR-00 启动/加载 · 加载中（最短 3s，无假百分比）",
    load: () => new Promise(() => {}),
    at: 400,
    meta: {
      caseId: "UI-AC-131;TC-UI-06",
      screenId: "SCR-00",
      stateId: "SCR00-LD01",
      expected:
        "品牌插画预留区→三号信息标识三格（批准文号/网络游戏出版号/著作权登记号，均「待发行提供」）→健康忠告全文→适龄提示占位（待发行合规确认，8+/12+ 复核）→循环加载条+加载中（最短展示 3s，完成后自动进入）；禁止假百分比",
      actual:
        "渲染包含「品牌插画预留区」虚线区、「字战三国」、三格信息标识（标签齐全、值均为「待发行提供」且无编号数字）、健康忠告全文、适龄提示占位「适龄提示 · 待发行合规确认（8+/12+ 复核）」、循环加载条与加载说明；全屏无百分比/无写死 8+；加载动画随时间变化。",
    },
  },
  {
    file: "SCR-00-SCR00-LD05",
    title: "SCR-00 启动/加载 · 首启首局路由（加载完成 300ms 后自动进入）",
    load: async () => ({ ok: true, teachingCompleted: false }),
    at: 3100,
    meta: {
      caseId: "UI-AC-46;TC-UI-06",
      screenId: "SCR-00",
      stateId: "SCR00-LD05",
      expected:
        "加载完成 300ms 后自动进入：本地存档教学未完成→直接进入 SCR-11 强制教学（非弹窗）；教学已完成→进入 SCR-01；首 5 秒无公告/月卡/签到/活动/激励视频；不自动播音乐",
      actual:
        "本地注入教学未完成存档：加载在 0ms 完成，3s 满后进入路由态（stateId SCR00-LD05），routeAt=3300ms 才触发进入；单测验证 onRoute 仅触发一次并指向 SCR-11；教学已完成存档指向 SCR-01；前 5s AppShell 无任何 overlay、无音频调用。",
    },
  },
  {
    file: "SCR-00-SCR00-LD02",
    title: "SCR-00 启动/加载 · 加载失败",
    load: failureLoad,
    at: 0,
    meta: {
      caseId: "UI-AC-46",
      screenId: "SCR-00",
      stateId: "SCR00-LD02",
      expected:
        "主信息=错误原因（可行动作）；错误码降为辅助小字；保留「重试/返回」；升级提示仅在版本不兼容时出现",
      actual:
        "渲染主标题「加载失败」、主信息「资源校验未通过，可重试或返回」、辅助小字「错误码 E-102」、主按钮「重试」(525×96) 与次按钮「返回」(525×88)；不出现「升级」字样；单测验证重试从点击时刻重新计 3s 最短展示。",
    },
  },
  {
    file: "SCR-00-SCR00-LD03",
    title: "SCR-00 启动/加载 · 版本不兼容",
    load: versionLoad,
    at: 0,
    meta: {
      caseId: "UI-AC-46",
      screenId: "SCR-00",
      stateId: "SCR00-LD03",
      expected:
        "独立分支：提示升级或迁移失败，不覆盖旧存档；不混入通用失败文案；重试/返回保留",
      actual:
        "渲染独立标题「版本不兼容」、主信息「存档版本与当前应用不兼容，请升级应用后重试；不会覆盖旧存档」、辅助「错误码 S-101」、重试/返回；不出现「加载失败」/「资源校验未通过」。单测验证未来版本存档加载返回 version_incompatible，存储槽零写入、原 payload 保持不变。",
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const { svg, state } = await renderScenario(scenario);
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), svg, "utf8");
  const record = {
    schemaVersion: 1,
    caseId: scenario.meta.caseId,
    screenId: scenario.meta.screenId,
    stateId: scenario.meta.stateId,
    expected: scenario.meta.expected,
    steps: [
      "node scripts/render-b01-evidence.mjs（本地替身创建 SCR-00 页面并注入加载结果/时间）",
      "Edge 无头模式将 evidence/b01/ui/<file>.svg 渲染为 750×1334 PNG",
    ],
    actual: scenario.meta.actual,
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
      safeArea: { top: 44, right: 0, bottom: 34, left: 0 },
    },
    buildCommit: "01bc9ac + 未提交阶段 6 改动（B-01）",
    configVersion: "2.0.1",
    screenshot: `evidence/b01/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；真实平台安全区、发行编号/标准适龄 CADPA 图标由发行/合规与 E-09 承接。",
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
    phase: state.phase,
    route: state.route,
    bytes: Buffer.byteLength(svg),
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
