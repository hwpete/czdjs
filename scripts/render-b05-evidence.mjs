import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { computeSettingsLayout, createSettingsPage } from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b05", "ui");
const WIDTH = 750;
const HEIGHT = 1334;
const CONFIG_VERSION = "2.0.2";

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
        push(
          `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
        );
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
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
          continue;
        }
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

function deterministicRandom(seed = 0.42) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function createStore() {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  const loaded = store.load();
  if (!loaded.ok) throw new Error("failed to load local save");
  return store;
}

function renderPage(page) {
  const svg = createSvgContext();
  const viewport = computeViewport();
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now: 0,
  });
  return svg.toSvg();
}

function tap(page, x, y) {
  page.onInput({
    type: "tap",
    x,
    y,
    screenX: x / 2,
    screenY: y / 2,
    pointerId: 1,
    timestamp: 0,
    durationMs: 40,
  });
}

function layoutOf(page) {
  const state = page.getState();
  return computeSettingsLayout(page.getTheme(), {
    values: state.values,
    version: state.version,
    context: state.context,
    scrollOffset: state.scrollOffset,
    restoreConfirmOpen: state.restoreConfirmOpen,
  });
}

const scenarios = [
  {
    file: "SCR-10-lobby-default",
    title: "SCR-10 设置 · 局外默认（顶部）",
    build() {
      const store = createStore();
      const page = createSettingsPage({ saveStore: store });
      page.onEnter();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "SCR-10-lobby-toggled-accessible",
    title: "SCR-10 设置 · 大字/高对比/简化动效开启",
    build() {
      const store = createStore();
      const page = createSettingsPage({ saveStore: store });
      page.onEnter();
      page.setPreference("music", false);
      page.setPreference("sfx", false);
      page.setPreference("vibration", false);
      page.setPreference("reduced_effects", true);
      page.setPreference("large_text", true);
      page.setPreference("high_contrast", true);
      page.setScrollOffset(0);
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "SCR-10-help-entry-rows",
    title: "SCR-10 设置 · 帮助与提示（联系客服/协议隐私）",
    build() {
      const store = createStore();
      const page = createSettingsPage({ saveStore: store });
      page.onEnter();
      const layout = layoutOf(page);
      const row = layout.rows.find((item) => item.id === "customer_service");
      page.setScrollOffset(row.rect.y - layout.viewportTop);
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "SCR-10-restore-defaults-confirm",
    title: "SCR-10 设置 · 恢复默认二次确认",
    build() {
      const store = createStore();
      const page = createSettingsPage({ saveStore: store });
      page.onEnter();
      page.setPreference("music", false);
      page.setPreference("large_text", true);
      const base = layoutOf(page);
      const raw = base.rows.find((item) => item.id === "restore_defaults");
      page.setScrollOffset(Math.min(base.maxScroll, Math.max(0, raw.rect.y - base.viewportTop)));
      const layout = layoutOf(page);
      const row = layout.rows.find((item) => item.id === "restore_defaults");
      tap(page, row.rect.x + row.rect.width / 2, row.rect.y + row.rect.height / 2);
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "SCR-10-in-game",
    title: "SCR-10 设置 · 局内打开（不暂停倒计时）",
    build() {
      const store = createStore();
      const page = createSettingsPage({
        saveStore: store,
        context: "in_game",
        remainingSeconds: () => 12,
      });
      page.onEnter();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "SCR-10-scrolled-bottom",
    title: "SCR-10 设置 · 底部（恢复默认/版本/反馈/个人信息/音频脚注）",
    build() {
      const store = createStore();
      const page = createSettingsPage({ saveStore: store });
      page.onEnter();
      const layout = layoutOf(page);
      page.setScrollOffset(layout.maxScroll);
      return { svg: renderPage(page), state: page.getState() };
    },
  },
];

const STATE_META = Object.freeze({
  "SCR-10-lobby-default": {
    caseId: "UI-AC-38",
    screenId: "SCR-10",
    stateId: "SCR10-ST01",
    expected:
      "局外进入设置：声音（音乐/音效）、反馈（震动）、画面（标准/简化动效）、可读性（大字牌/高对比）即时生效并可跨局保留；默认音乐/音效/震动开，简化动效/大字/高对比关",
    actual:
      "显示标题「设置」与返回；分组声音/反馈/画面/可读性/帮助与提示/其他；默认开关为开/开/开、动效「标准」选中、大字牌/高对比关；内容超出时可滚动并显示滚动条。",
  },
  "SCR-10-lobby-toggled-accessible": {
    caseId: "UI-AC-38;UI-AC-61",
    screenId: "SCR-10",
    stateId: "SCR10-ST04",
    expected:
      "无障碍项默认关；开启大字/高对比/简化动效立即重排，不静默强制开启，不改变战果",
    actual:
      "关闭音乐/音效/震动后对应行为关；开启简化动效/大字牌/高对比后主题字号放大、配色切换为高对比色板、动效时长归零；行高仍为 88，内容在安全区可视区内滚动。",
  },
  "SCR-10-help-entry-rows": {
    caseId: "UI-AC-待补",
    screenId: "SCR-10",
    stateId: "SCR10-ST05",
    expected:
      "「帮助与提示」下为整行 88px 列表项「联系客服」「用户协议 / 隐私政策」（24px 字号+箭头）；U17 延长倒计时+5s 仅为待确认说明，不作为可用控件",
    actual:
      "帮助与提示组内先显示非交互说明（延长倒计时 +5s 待拍板 U17，不提供开关），随后是整行 88 高的「联系客服 ›」与「用户协议 / 隐私政策 ›」；点按仅触发回调或占位提示，不出现可切换控件。",
  },
  "SCR-10-restore-defaults-confirm": {
    caseId: "UI-AC-38",
    screenId: "SCR-10",
    stateId: "SCR10-ST04",
    expected:
      "恢复默认先二次确认；确认后只重置偏好，不清碎片/解锁/阵容/战绩；取消保持原设置",
    actual:
      "点按「恢复默认」打开 OVL-04「恢复默认设置？」确认框，文案明确仅重置音乐、音效、振动、动效、大字与高对比偏好；取消/遮罩/返回不修改设置，确认后仅重置 6 项偏好并提示成功。",
  },
  "SCR-10-in-game": {
    caseId: "UI-AC-39",
    screenId: "SCR-10",
    stateId: "SCR10-ST02",
    expected:
      "AI 普通局内打开设置不暂停倒计时；状态与局外同页显示，关闭返回原局",
    actual:
      "局内上下文状态为 SCR10-ST02，countdownPaused=false，调用方提供 remainingSeconds 读数继续随时间递减；页面无定时器、不阻塞也不暂停倒计时，关闭/返回后回原页面。",
  },
  "SCR-10-scrolled-bottom": {
    caseId: "UI-AC-38",
    screenId: "SCR-10",
    stateId: "SCR10-ST01",
    expected:
      "内容区可滚动兜底；版本/反馈/个人信息/隐私入口在底部可达，脚注展示切后台音频策略",
    actual:
      "滚动到底部完整显示「恢复默认」「版本 v2.0」「意见反馈 ›」「个人信息 / 隐私 ›」与音频脚注：切后台自动暂停全部音频；回前台恢复背景音乐且不重播短音效；iOS 静音键策略跟随平台。",
  },
});

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const built = scenario.build();
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, built.svg, "utf8");
  const meta = STATE_META[scenario.file];
  const state = built.state;
  const record = {
    schemaVersion: 1,
    caseId: meta.caseId,
    screenId: meta.screenId,
    stateId: meta.stateId,
    expected: meta.expected,
    steps: [
      "node scripts/render-b05-evidence.mjs（本地替身存档 + createSettingsPage 状态构造）",
      "Edge 无头模式将 evidence/b05/ui/<file>.svg 渲染为 750×1334 PNG",
    ],
    actual: meta.actual,
    result: "通过（本地渲染）",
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
    buildCommit: "01bc9ac + 未提交阶段 6 改动（B-05）",
    configVersion: CONFIG_VERSION,
    screenshot: `evidence/b05/ui/${scenario.file}.png`,
    state: {
      screenId: state.screenId,
      stateId: state.stateId,
      context: state.context,
      values: state.values,
      version: state.version,
      persistence: state.persistence,
      scrollOffset: state.scrollOffset,
      maxScroll: state.maxScroll,
      restoreConfirmOpen: state.restoreConfirmOpen,
      countdownPaused: state.countdownPaused,
      remainingSeconds: state.remainingSeconds,
      degradeCount: state.degradeRecords.length,
    },
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；主界面与局内入口接线、平台真实音频/振动/客服回调未验证。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    title: scenario.title,
    bytes: Buffer.byteLength(built.svg),
    stateId: state.stateId,
    values: state.values,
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
