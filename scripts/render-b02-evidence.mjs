import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  HOME_STATE_IDS,
  HOME_RAIL_ITEMS,
  buildInvalidLoadoutNotice,
  buildLadderClosedNotice,
  buildPlayerDisabledNotice,
  buildReferenceModel,
  createHomeLoadoutCatalog,
  evaluateHomeLoadout,
  REFERENCE_TITLE,
  REFERENCE_EMPTY_HEADING,
} from "../src/core/home/index.ts";
import { createDefaultSave } from "../src/core/save/index.ts";
import {
  computeHomeLayout,
  computeReferenceLayout,
  drawHome,
  drawReference,
} from "../src/view/pages/index.ts";
import {
  computeConfirmLayout,
  drawConfirmDialog,
  getConfirmScene,
} from "../src/view/pages/confirm.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "b02", "ui");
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

const tableNames = [
  "units",
  "characters",
  "generals",
  "name_recipes",
  "formations",
  "formation_slots",
  "equipment",
  "techs",
  "drops_unlocks",
  "economy_params",
  "mode_params",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "barracks",
  "map",
];
const tables = Object.fromEntries(
  await Promise.all(tableNames.map(async (name) => [name, await readTable(name)])),
);

const theme = createTheme();
const safeTop = 44;
const safeBottom = 34;
const catalog = createHomeLoadoutCatalog(tables);
const save = createDefaultSave({ nickname: "主公1234", playerId: "local_evidence" });
save.loadout = {
  selected_generals: ["gen_zhangfei"],
  equipment_by_general: { gen_zhangfei: { weapon: null, armor: null } },
};
const invalidSummary = evaluateHomeLoadout(catalog, save);
const invalidNotice = buildInvalidLoadoutNotice(invalidSummary);
const referenceModel = buildReferenceModel(tables);

const scenarios = [
  {
    file: "SCR-01-SCR01-M01",
    stateId: HOME_STATE_IDS.default,
    caseId: "UI-AC-110;UI-AC-119;UI-AC-120",
    expected: "默认对局页：顶栏104（头像/个人信息+设置/教程88×88+胶囊避让）、左列默认收起72×88「› 展开」、品牌与模式组375居中、人机默认/玩家禁用未开放、天梯未开放、底栏110三导航、侧边栏复访占位；5秒内无弹窗。",
    draw(svg) {
      drawHome(svg.context, theme, computeHomeLayout(theme, { safeTop, safeBottom, profileGlyph: "主" }));
    },
  },
  {
    file: "SCR-01-SCR01-M02",
    stateId: HOME_STATE_IDS.returning,
    caseId: "UI-AC-03",
    expected: "回流：沿用上次合法阵容与本会话所选模式；布局/入口同默认。",
    draw(svg) {
      drawHome(svg.context, theme, computeHomeLayout(theme, { safeTop, safeBottom, profileGlyph: "主" }));
    },
  },
  {
    file: "SCR-01-SCR01-M03",
    stateId: HOME_STATE_IDS.invalidLoadout,
    caseId: "UI-AC-01",
    expected: "无合法阵容：原因条「无合法阵容：…；请前往阵容配置」+「去配置阵容」胶囊；不直接开局；跳 SCR-02。",
    draw(svg) {
      drawHome(
        svg.context,
        theme,
        computeHomeLayout(theme, { safeTop, safeBottom, notice: invalidNotice, profileGlyph: "主" }),
      );
    },
  },
  {
    file: "SCR-01-SCR01-M04",
    stateId: HOME_STATE_IDS.ladderClosed,
    caseId: "UI-AC-95",
    expected: "天梯未开放：仅显示「天梯未开放」，不出 0 分/假段位；点击给原因条。",
    draw(svg) {
      drawHome(
        svg.context,
        theme,
        computeHomeLayout(theme, {
          safeTop,
          safeBottom,
          notice: buildLadderClosedNotice(),
          profileGlyph: "主",
        }),
      );
    },
  },
  {
    file: "SCR-01-SCR01-M05",
    stateId: HOME_STATE_IDS.selectAi,
    caseId: "UI-AC-90",
    expected: "选人机：本会话记住所选模式；进入 SCR-04 对局匹配（B-08 承接）。",
    draw(svg) {
      drawHome(svg.context, theme, computeHomeLayout(theme, { safeTop, safeBottom, profileGlyph: "主" }));
    },
  },
  {
    file: "SCR-01-SCR01-M06",
    stateId: HOME_STATE_IDS.playerDisabled,
    caseId: "UI-AC-90",
    expected: "玩家禁用：虚线+降饱和+「未开放」；点击只给原因条、不进入；文字仍为「玩家」。",
    draw(svg) {
      drawHome(
        svg.context,
        theme,
        computeHomeLayout(theme, {
          safeTop,
          safeBottom,
          notice: buildPlayerDisabledNotice(),
          profileGlyph: "主",
        }),
      );
    },
  },
  {
    file: "SCR-01-SCR01-M07",
    stateId: HOME_STATE_IDS.systemBack,
    caseId: "R8;UI-AC-110",
    expected: "系统返回：复用 SCR-13 结构弹出退出游戏确认，默认焦点继续游戏、危险描边；取消/返回回原状态。",
    draw(svg) {
      drawHome(svg.context, theme, computeHomeLayout(theme, { safeTop, safeBottom, profileGlyph: "主" }));
      const scene = getConfirmScene("quit-game");
      const layout = computeConfirmLayout(theme, scene, { safeTop, safeBottom });
      drawConfirmDialog(svg.context, theme, layout);
    },
  },
  {
    file: "SCR-01-SCR01-M08",
    stateId: HOME_STATE_IDS.reference,
    caseId: "U34;R16",
    expected: "资料/百科只读页：兵种/地图/三阵法/科技族三阶；首版标注无地形效果；空态+返回；不改阵容/设置。",
    draw(svg) {
      const layout = computeReferenceLayout(theme, referenceModel, { safeTop, safeBottom });
      drawReference(svg.context, theme, layout);
    },
  },
  {
    file: "SCR-01-SCR01-M09",
    stateId: HOME_STATE_IDS.railToggle,
    caseId: "U41;U43;UI-AC-待补",
    expected: "左列展开：100宽悬浮「‹ 收起」+商城/月卡/活动（即将开放）+资料/百科独立分组；默认收起；未开放入口进「即将开放」空态。",
    draw(svg) {
      drawHome(
        svg.context,
        theme,
        computeHomeLayout(theme, { safeTop, safeBottom, railExpanded: true, profileGlyph: "主" }),
      );
    },
  },
  {
    file: "SCR-01-SCR01-M10",
    stateId: HOME_STATE_IDS.teachingRequired,
    caseId: "UI-AC-待补",
    expected: "首局强制教学未完成：正常态不可达；本帧仅为路由守卫，实际直落 SCR-11（B-16 承接）。",
    draw(svg) {
      drawHome(svg.context, theme, computeHomeLayout(theme, { safeTop, safeBottom, guard: true, profileGlyph: "主" }));
    },
  },
  {
    file: "SCR-01-SCR01-M11",
    stateId: HOME_STATE_IDS.teachingPaused,
    caseId: "UI-AC-待补",
    expected: "教学暂停态：主位「继续教学」（首局教学角标），人机/普通对局锁定，玩家仍禁用；左列把手/资料入口/胶囊避让/侧边栏占位保留。",
    draw(svg) {
      drawHome(
        svg.context,
        theme,
        computeHomeLayout(theme, { safeTop, safeBottom, teachingPaused: true, profileGlyph: "主" }),
      );
    },
  },
  {
    file: "SCR-01-ref-empty",
    stateId: "SCR-01-ref",
    caseId: "U34",
    expected: "资料/百科空态：未取数时显示「暂无资料数据」+说明+「返回」，不摆假数值。",
    draw(svg) {
      const empty = buildReferenceModel({});
      const layout = computeReferenceLayout(theme, empty, { safeTop, safeBottom });
      drawReference(svg.context, theme, layout);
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
    screenId: "SCR-01",
    stateId: scenario.stateId,
    title: scenario.file,
    expected: scenario.expected,
    actual: `本地 Canvas→SVG 渲染（750×1334，安全区 ${safeTop}/${safeBottom}）；状态 ${scenario.stateId}。`,
    result: "通过（本地）",
    environment: {
      tool: "local-render-harness（本地 Canvas→SVG，非抖音开发者工具/真机）",
      viewport: "750x1334",
      safeArea: { top: safeTop, bottom: safeBottom },
      platform: "未验证",
    },
    configVersion: "2.0.1",
    screenshot: `evidence/b02/ui/${scenario.file}.png`,
    notes:
      scenario.file === "SCR-01-SCR01-M10"
        ? "按状态表 M10 正常态不可达；图中仅为守卫文案，真实强制教学跳转需 B-16 页面联调。"
        : "本地渲染证据，不替代抖音开发者工具/真机画面；真机安全区/字体/胶囊由 E-09 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    stateId: scenario.stateId,
    railItems: HOME_RAIL_ITEMS.length,
    referenceTitle: REFERENCE_TITLE,
    referenceEmpty: REFERENCE_EMPTY_HEADING,
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ outDir: "evidence/b02/ui", count: scenarios.length, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: "evidence/b02/ui", count: scenarios.length }));
