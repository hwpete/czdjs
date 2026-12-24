import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE,
  SETTINGS_STATUS_DEFAULT_NOTICE,
  SETTINGS_STATUS_DEGRADED_NOTICE,
} from "../src/core/settings/index.ts";
import {
  createSettingsPage,
} from "../src/view/pages/index.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ux04");
const WIDTH = 750;
const HEIGHT = 1334;
const CONFIG_VERSION = "2.0.2";
const SYSTEM_INFO = Object.freeze({
  screenWidth: 375,
  screenHeight: 667,
  pixelRatio: 2,
  capsule: Object.freeze({
    left: 288,
    top: 57,
    width: 83,
    height: 26,
    right: 371,
    bottom: 83,
  }),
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
  let ops = [];
  let pathOps = [];
  const texts = [];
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
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value) { state.fillStyle = value; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(value) { state.strokeStyle = value; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(value) { state.lineWidth = value; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value) { state.globalAlpha = value; },
    get font() { return state.font; },
    set font(value) { state.font = value; },
    get textAlign() { return state.textAlign; },
    set textAlign(value) { state.textAlign = value; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(value) { state.textBaseline = value; },
    save() { stack.push({ ...state }); },
    restore() { const previous = stack.pop(); if (previous) Object.assign(state, previous); },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; },
    rect(x, y, width, height) { pathOps.push({ x, y, width, height }); },
    clip() {},
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      for (const item of pathOps) {
        if (item.cx !== undefined) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
        }
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.cx === undefined) continue;
        if (item.end - item.start >= Math.PI * 2 - 0.001) {
          push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
          continue;
        }
        const sx = item.cx + item.radius * Math.cos(item.start);
        const sy = item.cy + item.radius * Math.sin(item.start);
        const ex = item.cx + item.radius * Math.cos(item.end);
        const ey = item.cy + item.radius * Math.sin(item.end);
        const large = item.end - item.start > Math.PI ? 1 : 0;
        const sweep = item.end > item.start ? 1 : 0;
        push(`<path d="M ${num(sx)} ${num(sy)} A ${num(item.radius)} ${num(item.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
      }
      pathOps = [];
    },
    fillText(text, x, y) {
      texts.push(String(text));
      const match = /^(?:(bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(state.font);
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
      push(`<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`);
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
  const systemInfo = SYSTEM_INFO;
  page.render({
    context: svg.context,
    viewport: computeViewport(systemInfo),
    logicalWidth: WIDTH,
    logicalHeight: HEIGHT,
    now: 0,
  });
  return { svg: svg.toSvg(), texts: svg.texts };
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
  return {
    values: state.values,
    statusMessage: state.statusMessage,
    statusTone: state.statusTone,
    scrollOffset: state.scrollOffset,
    restoreConfirmOpen: state.restoreConfirmOpen,
  };
}
import { computeSettingsLayout } from "../src/view/pages/index.ts";
function fullLayout(page) {
  const state = page.getState();
  return computeSettingsLayout(page.getTheme(), {
    values: state.values,
    clientVersion: state.clientVersion,
    context: state.context,
    scrollOffset: state.scrollOffset,
    restoreConfirmOpen: state.restoreConfirmOpen,
    statusMessage: state.statusMessage,
    statusTone: state.statusTone,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    remainingSeconds: state.context === "in_game" ? state.remainingSeconds : null,
  });
}
function scrollToRow(page, id, margin = 0) {
  const state = page.getState();
  const base = computeSettingsLayout(page.getTheme(), {
    values: state.values,
    clientVersion: state.clientVersion,
    context: state.context,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    capsule: state.safeArea.capsule,
    statusMessage: state.statusMessage,
    statusTone: state.statusTone,
  });
  const row = base.rows.find((item) => item.id === id);
  const target = Math.max(0, Math.min(base.maxScroll, row.rect.y - base.viewportTop - margin));
  page.setScrollOffset(target);
  return fullLayout(page);
}

const scenarios = [
  {
    file: "impl-lobby-default",
    title: "实现 SCR-10 大厅默认（标题居中/固定状态行/待接入）",
    expected: ["设置", SETTINGS_STATUS_DEFAULT_NOTICE, "联系客服", "用户协议 / 隐私政策", "待接入"],
    forbidden: [],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      return page;
    },
  },
  {
    file: "impl-scrolled-bottom",
    title: "实现 SCR-10 滚动到底（版本 v0.1.0/意见反馈/个人信息/恢复默认末位危险色/脚注）",
    expected: ["版本", "v0.1.0", "意见反馈", "个人信息 / 隐私", "恢复默认", "切后台自动暂停全部音频"],
    forbidden: ["v2.0", "玩法与规则说明", "清除存档"],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      const layout = fullLayout(page);
      page.setScrollOffset(layout.maxScroll);
      return page;
    },
  },
  {
    file: "impl-ingame-countdown",
    title: "实现 SCR-10 局内打开（状态行右侧 剩 12 秒，不暂停）",
    expected: ["设置", SETTINGS_STATUS_DEFAULT_NOTICE, "剩 12 秒"],
    forbidden: ["延长倒计时", "延迟倒计时"],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", context: "in_game", remainingSeconds: () => 12, systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      return page;
    },
  },
  {
    file: "impl-placeholder-feedback",
    title: "实现 SCR-10 点按占位入口反馈（联系客服待接入，无弹窗/toast）",
    expected: ["设置", SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE, "待接入"],
    forbidden: ["联系客服入口待接入（抖音 IM 客服）"],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      const layout = fullLayout(page);
      const row = layout.rows.find((item) => item.id === "customer_service");
      tap(page, row.rect.x + row.rect.width / 2, row.rect.y + row.rect.height / 2);
      return page;
    },
  },
  {
    file: "impl-degraded",
    title: "实现 SCR-10 存储降级常驻提示（本地存档不可用）",
    expected: ["设置", SETTINGS_STATUS_DEGRADED_NOTICE],
    forbidden: ["设置即时生效，自动保存"],
    build() {
      const page = createSettingsPage({ clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      return page;
    },
  },
  {
    file: "impl-large-contrast",
    title: "实现 SCR-10 大字 1.25x + 高对比（状态行 71，不重叠可滚动）",
    expected: ["设置", SETTINGS_STATUS_DEFAULT_NOTICE],
    forbidden: [],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      page.setPreference("large_text", true);
      page.setPreference("high_contrast", true);
      page.setPreference("reduced_effects", true);
      page.setScrollOffset(0);
      return page;
    },
  },
  {
    file: "impl-restore-confirm",
    title: "实现 SCR-10 恢复默认 OVL-04 二次确认（末位行）",
    expected: ["恢复默认设置？", "恢复默认", "个人信息 / 隐私"],
    forbidden: [],
    build() {
      const page = createSettingsPage({ saveStore: createStore(), clientVersion: "0.1.0", systemInfo: SYSTEM_INFO });
      page.onEnter();
      renderPage(page);
      const layout = scrollToRow(page, "restore_defaults", 200);
      const row = layout.rows.find((item) => item.id === "restore_defaults");
      tap(page, row.rect.x + row.rect.width / 2, row.rect.y + row.rect.height / 2);
      return page;
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const page = scenario.build();
  const { svg, texts } = renderPage(page);
  const missing = scenario.expected.filter((text) => !texts.some((item) => item.includes(text)));
  if (missing.length > 0) {
    throw new Error(`${scenario.file} missing expected text: ${missing.join(", ")}`);
  }
  for (const forbidden of scenario.forbidden) {
    if (texts.some((item) => item.includes(forbidden))) {
      throw new Error(`${scenario.file} contains forbidden text: ${forbidden}`);
    }
  }
  const layout = fullLayout(page);
  const state = page.getState();
  const checks = {
    titleCenterX: layout.titleBar.titleRect.x + layout.titleBar.titleRect.width / 2,
    statusHeight: layout.statusLine.rect.height,
    statusY: layout.statusLine.rect.y,
    viewportTop: layout.viewportTop,
    viewportBottom: layout.viewportBottom,
    viewportHeight: layout.viewportHeight,
    contentHeight: layout.contentHeight,
    maxScroll: layout.maxScroll,
    scrollOffset: layout.scrollOffset,
    rowCount: layout.rows.length,
  };
  if (checks.titleCenterX !== 375) throw new Error(`${scenario.file} title not centered`);
  if (checks.statusY !== layout.titleBar.totalHeight) throw new Error(`${scenario.file} status line not under title bar`);
  await writeFile(path.join(OUT_DIR, `${scenario.file}.svg`), svg, "utf8");
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.state.json`),
    `${JSON.stringify({
      file: scenario.file,
      stateId: state.stateId,
      context: state.context,
      statusMessage: state.statusMessage,
      statusTone: state.statusTone,
      persistence: state.persistence,
      countdownPaused: state.countdownPaused,
      remainingSeconds: state.remainingSeconds,
      clientVersion: state.clientVersion,
      checkedTexts: scenario.expected,
      forbiddenTexts: scenario.forbidden,
      checks,
      layout: {
        statusLine: {
          text: layout.statusLine.text,
          tone: layout.statusLine.tone,
          countdown: layout.statusLine.countdown,
        },
        rows: layout.rows.map((row) => ({ id: row.id, y: row.rect.y, trailing: row.trailingText, color: row.titleColor, weight: row.titleWeight })),
      },
    }, null, 2)}\n`,
    "utf8",
  );
  summary.push({ file: scenario.file, title: scenario.title, checks, expected: scenario.expected });
}
await writeFile(
  path.join(OUT_DIR, "ux04-render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, task: "JYKJ-127 / UX-04", viewport: "750x1334", safeArea: { top: 174, bottom: 32 }, scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: path.relative(ROOT, OUT_DIR), count: summary.length }));

