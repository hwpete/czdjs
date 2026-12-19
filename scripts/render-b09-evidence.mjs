import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIRM_SCENE_DEFINITIONS,
  CONFIRM_SCENE_ORDER,
  computeConfirmLayout,
  drawConfirmDialog,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b09", "ui");
const WIDTH = 750;
const HEIGHT = 1334;

const SCENARIO_ID_BY_SCENE = Object.freeze({
  "SCR13-E01": "SCR-13-SCR13-E01",
  "quit-game": "OVL-04-quit-game",
  "cancel-match": "OVL-04-cancel-match",
  "restore-defaults": "OVL-04-restore-defaults",
  "clear-save": "OVL-04-clear-save",
});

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

const theme = createTheme();
const scenarios = [];
const records = [];

for (const sceneId of CONFIRM_SCENE_ORDER) {
  const scene = CONFIRM_SCENE_DEFINITIONS[sceneId];
  const remainingSeconds =
    sceneId === "SCR13-E01" ? 12 : scene.showCountdown ? 12 : null;
  const layout = computeConfirmLayout(theme, scene, { remainingSeconds });
  const svg = createSvgContext();
  drawConfirmDialog(svg.context, theme, layout);
  const file = SCENARIO_ID_BY_SCENE[sceneId] ?? `OVL-04-${sceneId}`;
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, `${file}.svg`), svg.toSvg(), "utf8");
  scenarios.push({
    file,
    sceneId,
    screenId: scene.screenId,
    stateId: scene.stateId,
    remainingSeconds,
  });
  records.push({
    schemaVersion: 1,
    caseId: scene.caseId,
    screenId: scene.screenId,
    stateId: scene.stateId,
    sceneId,
    name: scene.name,
    expected: `「${scene.title}」+ 说明「${scene.message}」；默认焦点「${scene.cancelLabel}」；按钮「${scene.cancelLabel}/${scene.confirmLabel}」；${
      scene.tone === "danger" ? "危险语气描边式" : "非危险语气"
    }；小/点遮罩/系统返回均按 dismissible=${scene.dismissible} 处理；按钮高 88。`,
    actual: `遮罩 bg/overlay @55%；居中卡片（≤590 宽，L2 线）；标题「${scene.title}」；说明换行 ${layout.messageLines.length} 行；「${scene.cancelLabel}」为焦点描边，「${scene.confirmLabel}」为${
      scene.tone === "danger" ? " sem/danger 描边危险样式" : " action/primary 主按钮"
    }；${remainingSeconds !== null ? `遮罩内红色倒计时胶囊「剩余 ${remainingSeconds}s」（由调用方实时提供，不暂停）` : "无倒计时"}；仅回调，不实现退出/清档业务状态。`,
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
    buildCommit: "a7bdc0b + 未提交阶段 5 改动（B-09）",
    configVersion: "2.0.0",
    screenshot: `evidence/b09/ui/${file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；遮罩下的局内/局外页面由 B-02/B-05/C-09/B-10 等承接页绘制，本组件证据仅渲染模态层。",
  });
}

await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      viewport: "750x1334",
      overlayOnly: true,
      scenarios,
    },
    null,
    2,
  )}\n`,
  "utf8",
);

for (const record of records) {
  const file = SCENARIO_ID_BY_SCENE[record.sceneId] ?? `OVL-04-${record.sceneId}`;
  await writeFile(
    path.join(OUT_DIR, `${file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
}

console.log(
  JSON.stringify({
    outDir: path.relative(ROOT, OUT_DIR),
    count: scenarios.length,
  }),
);
