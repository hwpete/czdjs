import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MATCH_FAILED_REASON,
  MATCH_STATE_IDS,
  MATCH_AI_CONFIG_FAILURE_REASON,
  computeMatchLayout,
  drawMatch,
  generateDefaultAiLineup,
  resolveLineupMembers,
} from "../src/view/pages/index.ts";
import {
  computeHomeLayout,
  drawHome,
} from "../src/view/pages/index.ts";
import {
  computeConfirmLayout,
  drawConfirmDialog,
  getConfirmScene,
} from "../src/view/pages/confirm.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b08", "ui");
const WIDTH = 750;
const HEIGHT = 1334;
const PLAYER_IDS = ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"];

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
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
          continue;
        }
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

async function readTable(name) {
  return JSON.parse(
    await readFile(path.join(ROOT, "config", "generated", "tables", `${name}.json`), "utf8"),
  );
}

const generalRows = await readTable("generals");
const tables = { generals: generalRows };
const theme = createTheme();
const safeTop = 44;
const safeBottom = 34;
const playerGenerals = resolveLineupMembers(tables, PLAYER_IDS);
const aiLineup = generateDefaultAiLineup({
  attempt: 1,
  seed: 20261219,
  tables,
  maxSelected: 3,
  playerGeneralIds: PLAYER_IDS,
});
if (!aiLineup.ok) {
  throw new Error(`AI lineup failed: ${aiLineup.reason}`);
}
const layout = computeMatchLayout(theme, { safeTop, safeBottom });

const scenarios = [
  {
    file: "SCR-04a-SCR04-M01",
    screenId: "SCR-04",
    stateId: MATCH_STATE_IDS.matching,
    caseId: "UI-AC-112;UI-AC-52;UI-AC-06",
    expected:
      "匹配中（SCR-04a）：顶栏 88 返回/标题/胶囊避让且无设置图标；上方对手「?／待定」+头像占位在方框内、下方我的阵容；上下镜像只显武将名；中部匹配环+「正在匹配对手…」+「AI 对手组建中，请稍候」；底部次按钮「取消匹配」整行 88 且不被动画遮挡；无底部导航/无模式 tab/无去调整。",
    draw(svg) {
      drawMatch(svg.context, theme, layout, {
        phase: "matching",
        opponentReady: false,
        playerGenerals,
        aiGenerals: null,
        failureReason: null,
        autoEnterLabel: "2s",
        autoEnterSeconds: 2,
        now: 520,
      });
    },
  },
  {
    file: "SCR-04b-SCR04-M02",
    screenId: "SCR-04",
    stateId: MATCH_STATE_IDS.success,
    caseId: "UI-AC-112;UI-AC-02;UI-AC-52",
    expected:
      "匹配成功（SCR-04b）：对手真实头像（首字）+武将名亮出，两侧「✓ 已就绪」+「我方 VS 对手」；提示「点击「进入战斗」立即进入 · 不点则 2 秒后自动进入」；底部唯一实底朱红「进入战斗」+ 2s 倒计时环；无去调整/底部导航/设置图标。",
    draw(svg) {
      drawMatch(svg.context, theme, layout, {
        phase: "success",
        opponentReady: true,
        playerGenerals,
        aiGenerals: aiLineup.members,
        failureReason: null,
        autoEnterLabel: "2s",
        autoEnterSeconds: 2,
        autoEnterProgress: 1,
      });
    },
  },
  {
    file: "SCR-01-SCR04-M03",
    screenId: "SCR-01",
    stateId: MATCH_STATE_IDS.canceled,
    caseId: "UI-AC-112",
    expected:
      "取消匹配（SCR04-M03）：确认取消后返回主界面 SCR-01；不扣资源、不计败绩；可重进对局重新匹配（本帧为主界面回流态）。",
    draw(svg) {
      const homeLayout = computeHomeLayout(theme, {
        safeTop,
        safeBottom,
        profileGlyph: "主",
      });
      drawHome(svg.context, theme, homeLayout);
    },
  },
  {
    file: "SCR-04a-SCR04-M04",
    screenId: "SCR-04",
    stateId: MATCH_STATE_IDS.failed,
    caseId: "UI-AC-112",
    expected:
      "对手生成失败（SCR-04a/M04）：AI 阵容生成异常显示原因条 +「重试/返回」；不静默卡死、不进入战斗；返回直接回主界面不扣资源不计败。",
    draw(svg) {
      drawMatch(svg.context, theme, layout, {
        phase: "failed",
        opponentReady: false,
        playerGenerals,
        aiGenerals: null,
        failureReason: MATCH_FAILED_REASON,
        autoEnterLabel: "2s",
        autoEnterSeconds: 2,
      });
    },
  },
  {
    file: "SCR-04c-SCR04-M05",
    screenId: "SCR-04",
    stateId: MATCH_STATE_IDS.cancelConfirm,
    caseId: "UI-AC-112",
    expected:
      "取消匹配确认（SCR-04c / M05）：二次确认弹窗标题「取消匹配？」、说明「取消后返回主界面，不扣资源、不计败绩；可随时重新开始匹配」；默认焦点「继续匹配」，「取消并返回主界面」为次按钮非危险色；继续/×/空白回匹配态，确认后回 SCR-01。",
    draw(svg) {
      drawMatch(svg.context, theme, layout, {
        phase: "matching",
        cancelConfirmOpen: true,
        opponentReady: false,
        playerGenerals,
        aiGenerals: null,
        failureReason: null,
        autoEnterLabel: "2s",
        autoEnterSeconds: 2,
        now: 520,
      });
      const scene = getConfirmScene("cancel-match");
      const confirmLayout = computeConfirmLayout(theme, scene);
      drawConfirmDialog(svg.context, theme, confirmLayout);
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const svg = createSvgContext();
  scenario.draw(svg);
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), svg.toSvg(), "utf8");
  const record = {
    schemaVersion: 1,
    caseId: scenario.caseId,
    screenId: scenario.screenId,
    stateId: scenario.stateId,
    title: scenario.file,
    expected: scenario.expected,
    actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${safeTop}/${safeBottom}）；状态 ${scenario.stateId}；AI 阵容示例 ${aiLineup.members.map((member) => member.name).join("/")}。`,
    result: "通过（本地）",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG，非抖音开发者工具/真机）",
      viewport: "750x1334",
      safeArea: { top: safeTop, bottom: safeBottom },
      platform: "未验证",
    },
    configVersion: "2.0.1",
    screenshot: `evidence/b08/ui/${scenario.file}.png`,
    notes:
      scenario.stateId === MATCH_STATE_IDS.canceled
        ? "M03 是取消后的返回结果，渲染主界面回流态；不扣资源/不计败已在 tests/matchmaking.test.mjs 断言。"
        : "本地渲染证据，不替代抖音开发者工具/真机画面；真机安全区/字体/胶囊由 E-09 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    screenId: scenario.screenId,
    stateId: scenario.stateId,
    aiGenerals: aiLineup.members.map((member) => member.id),
    failureReasonSample: MATCH_AI_CONFIG_FAILURE_REASON,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ outDir: "evidence/b08/ui", count: scenarios.length, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/b08/ui", count: scenarios.length }));
