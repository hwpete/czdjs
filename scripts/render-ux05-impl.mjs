import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  PROFILE_AGREEMENT_PENDING_NOTICE,
  PROFILE_COPY_FAILURE_TEXT,
  PROFILE_COPY_SUCCESS_TEXT,
  PROFILE_STATUS_DEFAULT_TEXT,
  PROFILE_STATUS_NO_SAVE_TEXT,
  PROFILE_STATS_EMPTY_HELPER,
} from "../src/core/profile/index.ts";
import {
  createProfilePage,
  computeProfileLayout,
  computeProfileRenameLayout,
} from "../src/view/pages/profile.ts";
import { createTheme } from "../src/view/ui/tokens.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "ux05");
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
const TABLES = {
  generals: JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", "generals.json"),
      "utf8",
    ),
  ),
  equipment: JSON.parse(
    await readFile(
      path.join(ROOT, "config", "generated", "tables", "equipment.json"),
      "utf8",
    ),
  ),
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
function deterministicRandom(seed = 0.42) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function createCanvasSvgContext(height) {
  const ops = [];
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
  const defs = [];
  const clipDepths = [];
  let depth = 0;
  let clipCounter = 0;
  let pendingRect = null;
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
    save() {
      stack.push({ ...state });
      depth += 1;
    },
    restore() {
      while (clipDepths.length > 0 && clipDepths[clipDepths.length - 1] === depth) {
        push("</g>");
        clipDepths.pop();
      }
      if (stack.length > 0) {
        Object.assign(state, stack.pop());
        depth = Math.max(0, depth - 1);
      }
    },
    fillRect(x, y, width, height) {
      if (width <= 0 || height <= 0) return;
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
    },
    strokeRect(x, y, width, height) {
      push(`<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`);
    },
    beginPath() { pathOps = []; pendingRect = null; },
    rect(x, y, width, height) { pendingRect = { x, y, width, height }; pathOps.push({ rect: true, x, y, width, height }); },
    clip() {
      if (pendingRect) {
        clipCounter += 1;
        defs.push(
          `<clipPath id="clip${clipCounter}"><rect x="${num(pendingRect.x)}" y="${num(pendingRect.y)}" width="${num(pendingRect.width)}" height="${num(pendingRect.height)}"/></clipPath>`,
        );
        push(`<g clip-path="url(#clip${clipCounter})">`);
        clipDepths.push(depth);
        pendingRect = null;
      }
      pathOps = [];
    },
    arc(cx, cy, radius, start, end) { pathOps.push({ cx, cy, radius, start, end }); },
    fill() {
      for (const item of pathOps) {
        if (item.rect) continue;
        push(`<circle cx="${num(item.cx)}" cy="${num(item.cy)}" r="${num(item.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`);
      }
      pathOps = [];
    },
    stroke() {
      for (const item of pathOps) {
        if (item.rect) continue;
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
      const anchor = state.textAlign === "center" ? "middle" : state.textAlign === "right" ? "end" : "start";
      const baseline = state.textBaseline === "middle" ? "central" : state.textBaseline === "bottom" ? "text-after-edge" : "text-before-edge";
      push(`<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}" font-family="${esc(family)}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}">${esc(text)}</text>`);
    },
  };
  return {
    context,
    texts,
    toSvg() {
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${num(height)}" viewBox="0 0 ${WIDTH} ${num(height)}">`,
        `<rect width="${WIDTH}" height="${num(height)}" fill="#F3E4BD"/>`,
        defs.length > 0 ? `<defs>${defs.join("")}</defs>` : "",
        ...ops,
        "</svg>",
      ].join("\n");
    },
  };
}

function createStore(mutator) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, {
    configVersion: CONFIG_VERSION,
    random: deterministicRandom(0.37),
  });
  const loaded = store.load();
  if (!loaded.ok) throw new Error("failed to load local save");
  const updated = store.update((data) => {
    data.player_profile.nickname = "主公1234";
    data.player_profile.player_id =
      "local_3e1bb8c5-7e38-4f26-b8a7-cea674e4b91a";
    if (mutator) mutator(data);
  });
  if (!updated.ok) throw new Error("failed to update local save");
  return store;
}
const DEFAULT_MUTATOR = (data) => {
  data.meta.matches_played = 32;
  data.meta.wins = 18;
  data.unlocked.generals = ["gen_guanyu"];
  data.unlocked.weapons = ["eq_qinglongdao"];
  data.unlocked.armors = [];
};
const NEW_PLAYER_MUTATOR = (data) => {
  data.player_profile.nickname = "主公7321";
  data.meta.matches_played = 0;
  data.meta.wins = 0;
};

function renderPage(page) {
  const viewport = computeViewport(SYSTEM_INFO);
  const svg = createCanvasSvgContext(viewport.logicalHeight);
  page.render({
    context: svg.context,
    viewport,
    logicalWidth: WIDTH,
    logicalHeight: viewport.logicalHeight,
    now: 0,
  });
  return { svg: svg.toSvg(), texts: svg.texts };
}

function snapshot(page, preferences = {}) {
  const state = page.getState();
  const theme = createTheme(preferences);
  const layout = computeProfileLayout(theme, {
    view: state.view,
    safeTop: state.safeArea.topStart,
    safeBottom: state.safeArea.bottomSafe,
    logicalHeight: state.safeArea.logicalHeight,
    status: state.statusLine,
    scrollOffset: state.scrollOffset,
  });
  return {
    stateId: state.stateId,
    status: state.status,
    renameOpen: state.renameOpen,
    renameState: state.renameState,
    renameError: state.renameError,
    renameDraft: state.renameDraft,
    lastNotice: state.lastNotice,
    statusLine: state.statusLine,
    scrollOffset: state.scrollOffset,
    maxScroll: state.maxScroll,
    safeArea: {
      topStart: state.safeArea.topStart,
      bottomSafe: state.safeArea.bottomSafe,
      logicalHeight: state.safeArea.logicalHeight,
    },
    card: {
      x: layout.cardRect.x,
      y: layout.cardRect.y,
      width: layout.cardRect.width,
      height: layout.cardRect.height,
      bottom: layout.cardRect.y + layout.cardRect.height,
    },
    statusRect: layout.statusRect,
    statusHeight: layout.statusHeight,
    viewportTop: layout.viewportTop,
    viewportBottom: layout.viewportBottom,
    viewportHeight: layout.viewportRect.height,
    contentHeight: layout.contentHeight,
    targets: {
      closeIcon: layout.closeIconHitRect,
      rename: layout.renameButtonRect,
      copy: layout.copyButtonRect,
      agreement: layout.agreementRect,
      closeButton: layout.closeButtonRect,
    },
    metrics: layout.metrics,
    progressRows: layout.progressRows.map((row) => ({
      id: row.id,
      label: row.label,
      valueText: row.valueText,
      total: row.total,
      barRect: row.barRect,
      fillRect: row.fillRect,
    })),
    view: {
      authorized: state.view.authorized,
      identitySource: state.view.identitySource,
      avatarGlyph: state.view.avatarGlyph,
      nickname: state.view.nickname,
      levelCaption: state.view.levelCaption,
      playerId: state.view.playerId,
      saveState: state.view.saveState,
      matchesPlayed: state.view.matchesPlayed,
      wins: state.view.wins,
      winRateText: state.view.winRateText,
      rankFullText: state.view.rankFullText,
      statsHelper: state.view.statsHelper,
      agreementLabel: state.view.agreementLabel,
      agreementTrailing: state.view.agreementTrailing,
    },
  };
}

function planPage(options) {
  const page = createProfilePage({
    tables: TABLES,
    saveStore: options.store,
    systemInfo: SYSTEM_INFO,
    preferences: options.preferences,
    identity: options.identity,
    onCopyText: options.onCopyText,
    onRequestTextInput: options.onRequestTextInput,
    random: deterministicRandom(0.5),
  });
  page.onEnter();
  if (options.prepare) options.prepare(page);
  return page;
}

const scenarios = [
  {
    id: "impl-default",
    title: "方案 B 已实现默认态（32 局/18 胜/56%，本地资料，卡内状态行/身份/ID+复制/三指标/收集/协议/脚注）",
    build: () =>
      planPage({
        store: createStore(DEFAULT_MUTATOR),
        prepare: (page) => {
          const state = page.getState();
          const layout = computeProfileLayout(createTheme(), {
            view: state.view,
            safeTop: state.safeArea.topStart,
            safeBottom: state.safeArea.bottomSafe,
            logicalHeight: state.safeArea.logicalHeight,
          });
          const copy = layout.copyButtonRect;
          page.onInput({ type: "tap", x: copy.x + 50, y: copy.y + 44, screenX: (copy.x + 50) / 2, screenY: (copy.y + 44) / 2, pointerId: 1, timestamp: 0, durationMs: 40 });
          page.onEnter();
        },
      }),
    expected: [
      "个人信息",
      "改名",
      "复制",
      "玩家 ID",
      "local_3e1bb8c5-7e38-4f26-b8a7-cea674e4b91a",
      "32",
      "18",
      "56%",
      "段位 · 天梯未开放",
      "首版仅支持 AI 本地对局",
      "收集进度",
      "用户协议 / 隐私政策",
      "待接入",
      "关闭",
      PROFILE_STATUS_DEFAULT_TEXT,
    ],
    forbidden: ["存档版本", "协议与隐私", "›"],
    check: (snap) => {
      if (snap.card.x !== 45 || snap.card.y !== 178 || snap.card.width !== 660 || snap.card.height !== 1075) throw new Error("default card geometry mismatch");
      if (snap.maxScroll !== 0) throw new Error("default should fit one screen");
      if (snap.viewportTop !== 338 || snap.viewportBottom !== 1135) throw new Error("default viewport mismatch");
      if (snap.statusHeight !== 44) throw new Error("default status height mismatch");
    },
  },
  {
    id: "impl-new-player",
    title: "方案 B 已实现新玩家空战绩（0/0/0% + 空态提示 + 真实默认收集 3/3、0/2、0/2）",
    build: () => planPage({ store: createStore(NEW_PLAYER_MUTATOR) }),
    expected: ["0%", PROFILE_STATS_EMPTY_HELPER, "3/3", "0/2", "武将", "武器", "盔甲"],
    forbidden: ["去对战", "0/0"],
    check: (snap) => {
      if (snap.metrics.map((m) => m.value).join("/") !== "0/0/0%") throw new Error("new player metrics mismatch");
      if (snap.progressRows.map((r) => r.valueText).join(",") !== "3/3,0/2,0/2") throw new Error("new player progress mismatch");
    },
  },
  {
    id: "impl-authorized",
    title: "方案 B 已实现已授权平台昵称（来源小字更新，头像仍首字占位）",
    build: () =>
      planPage({
        store: createStore(DEFAULT_MUTATOR),
        identity: {
          source: "platform",
          nickname: "平台玩家甲乙",
          avatarUrl: "https://example.invalid/avatar.png",
          failure: null,
        },
      }),
    expected: ["平台玩家甲乙", "等级 — · 平台昵称已授权"],
    forbidden: ["存档版本"],
    check: (snap) => {
      if (snap.view.avatarGlyph !== "平") throw new Error("authorized glyph mismatch");
      if (snap.view.levelCaption !== "等级 — · 平台昵称已授权") throw new Error("authorized caption mismatch");
    },
  },
  {
    id: "impl-no-save",
    title: "方案 B 已实现无本地存档（默认资料，来源小字 + 状态行 warning，不阻塞）",
    build: () => planPage({}),
    expected: ["等级 — · 无本地存档", PROFILE_STATUS_NO_SAVE_TEXT],
    forbidden: ["存档版本"],
    check: (snap) => {
      if (snap.view.saveState !== "missing") throw new Error("no-save state mismatch");
      if (snap.statusLine.tone !== "warning") throw new Error("no-save status tone mismatch");
    },
  },
  {
    id: "impl-copy-success",
    title: "方案 B 已实现复制玩家 ID 成功（固定状态行 success，无弹窗/toast）",
    build: () => {
      let copied = null;
      const page = planPage({
        store: createStore(DEFAULT_MUTATOR),
        onCopyText: async (text) => {
          copied = text;
          return true;
        },
        prepare: (p) => {
          const state = p.getState();
          const layout = computeProfileLayout(createTheme(), {
            view: state.view,
            safeTop: state.safeArea.topStart,
            safeBottom: state.safeArea.bottomSafe,
            logicalHeight: state.safeArea.logicalHeight,
          });
          const copy = layout.copyButtonRect;
          p.onInput({ type: "tap", x: copy.x + 50, y: copy.y + 44, screenX: (copy.x + 50) / 2, screenY: (copy.y + 44) / 2, pointerId: 1, timestamp: 0, durationMs: 40 });
        },
      });
      return page;
    },
    afterRender: null,
    expected: [PROFILE_COPY_SUCCESS_TEXT, "复制", "local_3e1bb8c5-7e38-4f26-b8a7-cea674e4b91a"],
    forbidden: ["复制失败"],
    check: (snap) => {
      if (snap.statusLine.text !== PROFILE_COPY_SUCCESS_TEXT || snap.statusLine.tone !== "success") throw new Error("copy success status mismatch");
    },
  },
  {
    id: "impl-copy-failure",
    title: "方案 B 已实现复制玩家 ID 失败/不支持（固定状态行 failure，不伪造成功）",
    build: () =>
      planPage({
        store: createStore(DEFAULT_MUTATOR),
        onCopyText: () => false,
        prepare: (p) => {
          const state = p.getState();
          const layout = computeProfileLayout(createTheme(), {
            view: state.view,
            safeTop: state.safeArea.topStart,
            safeBottom: state.safeArea.bottomSafe,
            logicalHeight: state.safeArea.logicalHeight,
          });
          const copy = layout.copyButtonRect;
          p.onInput({ type: "tap", x: copy.x + 50, y: copy.y + 44, screenX: (copy.x + 50) / 2, screenY: (copy.y + 44) / 2, pointerId: 1, timestamp: 0, durationMs: 40 });
        },
      }),
    expected: [PROFILE_COPY_FAILURE_TEXT],
    forbidden: [PROFILE_COPY_SUCCESS_TEXT],
    check: (snap) => {
      if (snap.statusLine.text !== PROFILE_COPY_FAILURE_TEXT || snap.statusLine.tone !== "failure") throw new Error("copy failure status mismatch");
    },
  },
  {
    id: "impl-agreement-feedback",
    title: "方案 B 已实现协议占位行点击（固定状态行 warning 说明，无跳转/弹窗/位移）",
    build: () =>
      planPage({
        store: createStore(DEFAULT_MUTATOR),
        prepare: (p) => {
          const state = p.getState();
          const layout = computeProfileLayout(createTheme(), {
            view: state.view,
            safeTop: state.safeArea.topStart,
            safeBottom: state.safeArea.bottomSafe,
            logicalHeight: state.safeArea.logicalHeight,
          });
          const rect = layout.agreementRect;
          p.onInput({ type: "tap", x: rect.x + 300, y: rect.y + 44, screenX: (rect.x + 300) / 2, screenY: (rect.y + 44) / 2, pointerId: 1, timestamp: 0, durationMs: 40 });
        },
      }),
    expected: ["用户协议 / 隐私政策", "待接入", PROFILE_AGREEMENT_PENDING_NOTICE],
    forbidden: ["存档版本"],
    check: (snap) => {
      if (snap.statusLine.text !== "协议正文待接入，当前为占位") throw new Error("agreement status mismatch");
      if (snap.card.y !== 178) throw new Error("agreement tap shifted layout");
    },
  },
  {
    id: "impl-rename-same-nickname",
    title: "方案 B 已实现改名校验相同昵称（顶部锚定面板停留 + 内联错误 + 状态行 failure）",
    build: () => {
      const page = planPage({
        store: createStore(DEFAULT_MUTATOR),
        onRequestTextInput: (current) => current,
      });
      page.openRename();
      page.submitRename();
      return page;
    },
    expected: [
      "修改昵称",
      "当前昵称：主公1234",
      "6/12",
      "新昵称不能与当前昵称相同",
      "取消",
      "保存",
    ],
    forbidden: ["存档版本"],
    checkRename: (renameLayout) => {
      if (renameLayout.cardRect.x !== 45 || renameLayout.cardRect.y !== 186 || renameLayout.cardRect.width !== 660) throw new Error("rename panel top anchor mismatch");
      if (renameLayout.cancelRect.y !== 526 || renameLayout.saveRect.y !== 526) throw new Error("rename buttons y mismatch");
      if (renameLayout.cancelRect.height !== 88 || renameLayout.saveRect.height !== 88) throw new Error("rename buttons height mismatch");
      if (renameLayout.cardRect.y + renameLayout.cardRect.height >= 834) throw new Error("rename panel overlaps estimated keyboard");
    },
  },
  {
    id: "impl-large-contrast",
    title: "方案 B 已实现大字 1.25× + 高对比 + 减少动效（卡高 1120、状态行 59、内部滚动 maxScroll=195、固定头/底）",
    build: () =>
      planPage({
        store: createStore(DEFAULT_MUTATOR),
        preferences: { largeText: true, highContrast: true, reducedMotion: true },
      }),
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
    expected: ["个人信息", PROFILE_STATUS_DEFAULT_TEXT, "关闭", "用户协议 / 隐私政策", "待接入"],
    forbidden: ["存档版本"],
    check: (snap) => {
      if (snap.card.height !== 1120 || snap.card.bottom !== 1298) throw new Error("large card geometry mismatch");
      if (snap.statusHeight !== 59) throw new Error("large status height mismatch");
      if (snap.viewportTop !== 353 || snap.viewportBottom !== 1180) throw new Error("large viewport mismatch");
      if (snap.maxScroll !== 195) throw new Error("large maxScroll mismatch");
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
const svgFiles = [];
for (const scenario of scenarios) {
  const page = scenario.build();
  const rendered = renderPage(page);
  const preferences = scenario.preferences ?? {};
  if (scenario.id === "impl-copy-success") {
    await Promise.resolve();
    await Promise.resolve();
  }
  const second = renderPage(page);
  const texts = second.texts;
  for (const expected of scenario.expected) {
    if (!texts.some((item) => item.includes(expected))) {
      throw new Error(`${scenario.id} missing expected text: ${expected}`);
    }
  }
  for (const forbidden of scenario.forbidden ?? []) {
    if (texts.some((item) => item.includes(forbidden))) {
      throw new Error(`${scenario.id} contains forbidden text: ${forbidden}`);
    }
  }
  const snap = snapshot(page, preferences);
  scenario.check?.(snap);
  const state = page.getState();
  const theme = createTheme(preferences);
  let renameLayout = null;
  if (state.renameOpen) {
    renameLayout = computeProfileRenameLayout(theme, {
      draft: state.renameDraft,
      error: state.renameError,
      currentNickname: state.view.nickname,
      logicalHeight: state.safeArea.logicalHeight,
    });
    scenario.checkRename?.(renameLayout);
  }
  const record = {
    id: scenario.id,
    task: "JYKJ-130 / F-19",
    title: scenario.title,
    viewport: { width: WIDTH, height: second.viewport?.logicalHeight ?? HEIGHT },
    expected: scenario.expected,
    forbidden: scenario.forbidden ?? [],
    visibleTexts: texts,
    snapshot: snap,
    renameLayout: renameLayout
      ? {
          cardRect: renameLayout.cardRect,
          fieldRect: renameLayout.fieldRect,
          cancelRect: renameLayout.cancelRect,
          saveRect: renameLayout.saveRect,
        }
      : null,
  };
  await writeFile(path.join(OUT_DIR, `${scenario.id}.svg`), second.svg, "utf8");
  await writeFile(
    path.join(OUT_DIR, `${scenario.id}.state.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  svgFiles.push(scenario.id);
  summary.push({
    id: scenario.id,
    title: scenario.title,
    card: snap.card,
    statusLine: snap.statusLine,
    maxScroll: snap.maxScroll,
    visibleTextCount: texts.length,
  });
}

// Rasterize SVGs to PNG with Edge headless when available (same local tool as prior evidence).
const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
const pngFiles = [];
if (edge) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "ux05-edge-"));
  for (const id of svgFiles) {
    const svgPath = path.join(OUT_DIR, `${id}.svg`);
    const pngPath = path.join(OUT_DIR, `${id}.png`);
    const url = `file:///${svgPath.replaceAll("\\", "/")}`;
    const result = spawnSync(
      edge,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        `--user-data-dir=${profileDir}`,
        "--window-size=750,1334",
        `--screenshot=${pngPath}`,
        url,
      ],
      { stdio: "ignore", timeout: 60000 },
    );
    if (result.status === 0 && existsSync(pngPath)) {
      pngFiles.push(id);
    }
  }
  rmSync(profileDir, { recursive: true, force: true });
}
await writeFile(
  path.join(OUT_DIR, "ux05-impl-render-summary.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      task: "JYKJ-130 / F-19",
      viewport: "750x1334",
      safeArea: { top: 174, bottom: 32 },
      svg: svgFiles,
      png: pngFiles,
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
    svg: svgFiles.length,
    png: pngFiles.length,
  }),
);
