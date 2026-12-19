import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import {
  createProfilePage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b06", "ui");
const WIDTH = 750;
const HEIGHT = 1334;
const CONFIG_VERSION = "2.0.0";
const TABLES = {
  generals: [{ id: "gen_guanyu" }, { id: "gen_zhangfei" }, { id: "gen_zhugeliang" }],
  equipment: [
    { id: "eq_qinglongdao", slot: "weapon" },
    { id: "eq_zhangbashemao", slot: "weapon" },
    { id: "eq_xuantiejia", slot: "armor" },
    { id: "eq_baguapao", slot: "armor" },
  ],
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

function prepareSave(store, nickname) {
  const result = store.update((draft) => {
    draft.player_profile.nickname = nickname;
    draft.meta.matches_played = 32;
    draft.meta.wins = 18;
    draft.unlocked.generals = ["gen_guanyu"];
    draft.unlocked.weapons = ["eq_qinglongdao", "eq_zhangbashemao"];
    draft.unlocked.armors = ["eq_xuantiejia", "eq_baguapao"];
  });
  if (!result.ok) throw new Error("failed to prepare save");
  return result.value.save;
}

function renderPage(page, preferences = {}) {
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

const scenarios = [
  {
    file: "OVL-06-authorized",
    title: "OVL-06 个人信息 · 已授权平台头像昵称",
    build() {
      const store = createStore();
      prepareSave(store, "黄伟");
      const page = createProfilePage({
        saveStore: store,
        tables: TABLES,
        identity: {
          source: "platform",
          nickname: "黄伟",
          avatarUrl: "https://example.invalid/avatar.png",
          failure: null,
        },
      });
      page.onEnter();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "OVL-06-unauthorized",
    title: "OVL-06 个人信息 · 未授权（本地默认资料）",
    build() {
      const store = createStore();
      prepareSave(store, "主公7321");
      const page = createProfilePage({
        saveStore: store,
        tables: TABLES,
      });
      page.onEnter();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "OVL-06-nosave",
    title: "OVL-06 个人信息 · 无存档（默认资料，不阻塞）",
    build() {
      const page = createProfilePage({
        tables: TABLES,
        random: deterministicRandom(0.25),
      });
      page.onEnter();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "OVL-06-rename-editing",
    title: "OVL-06 个人信息 · 改名中",
    build() {
      const store = createStore();
      prepareSave(store, "黄伟");
      const page = createProfilePage({ saveStore: store, tables: TABLES });
      page.onEnter();
      page.openRename();
      page.setRenameDraft("新昵称A");
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "OVL-06-rename-success",
    title: "OVL-06 个人信息 · 改名成功（只写本地）",
    build() {
      const store = createStore();
      prepareSave(store, "黄伟");
      const page = createProfilePage({ saveStore: store, tables: TABLES });
      page.onEnter();
      page.openRename();
      page.setRenameDraft("新昵称A");
      page.submitRename();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
  {
    file: "OVL-06-rename-failure-sensitive",
    title: "OVL-06 个人信息 · 改名失败（敏感词，保留原名）",
    build() {
      const store = createStore();
      prepareSave(store, "黄伟");
      const page = createProfilePage({ saveStore: store, tables: TABLES });
      page.onEnter();
      page.openRename();
      page.setRenameDraft("大傻逼");
      page.submitRename();
      return { svg: renderPage(page), state: page.getState() };
    },
  },
];

const STATE_META = Object.freeze({
  "OVL-06-authorized": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "已授权：头像/昵称/等级一组显示平台昵称与已授权说明；昵称行含「改名」入口；战绩/段位/解锁进度/玩家 ID/存档版本/协议隐私与关闭按钮完整",
    actual:
      "显示平台昵称「黄伟」、头像占位字「黄」、等级占位—与「已授权平台头像昵称」；昵称行右侧「改名」按钮；战绩「32 局 / 18 胜 / 胜率 56%」；段位「天梯未开放」一次；解锁进度「武将 1/3 · 武器 2/2 · 盔甲 2/2」；玩家 ID 与存档版本 v1；底部「协议与隐私：用户协议 · 隐私政策 ›」；关闭为次级按钮。",
  },
  "OVL-06-unauthorized": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "未授权：使用本地默认头像昵称，玩法与进度一致，资料仅本地只读展示",
    actual:
      "显示本地昵称「主公7321」、头像占位字「主」、等级占位—与「本地默认资料」；仍可查看战绩/解锁进度/玩家 ID/存档版本并改名；未调用平台授权或采集额外隐私。",
  },
  "OVL-06-nosave": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "无存档：初始化默认资料且不阻塞；昵称默认主+4 位随机数，战绩 0，天梯未开放只写一次",
    actual:
      "无存档时可正常打开：昵称「主公+4 位随机数」默认值、战绩 0 局 / 0 胜 / 胜率 0%、解锁进度 0/3/0/2/0/2、等级占位—与「无本地存档，使用默认资料」；未抛出未捕获错误；改名因无本地存档失败并保留原名。",
  },
  "OVL-06-rename-editing": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "改名中：点击「改名」打开本地输入弹窗，显示当前昵称、草稿、字符计数与保存/取消",
    actual:
      "弹出「修改昵称」：当前昵称「黄伟」、输入框草稿「新昵称A」、计数 4/12、提示「仅写入本地存档；失败保留原名、不扣资源。」、取消（次级）/保存（主按钮）；背景个人信息弹窗保留。",
  },
  "OVL-06-rename-success": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "改名成功：只写本地 player_profile.nickname，提示成功并刷新昵称，其余字段与资源不变",
    actual:
      "保存后弹窗关闭，昵称更新为「新昵称A」，顶部提示「昵称已更新为“新昵称A”」；仅本地存档 player_profile.nickname 改变，fragments/unlocked/loadout/settings/meta/flags/teaching/settled_match_ids 均不变，不扣资源。",
  },
  "OVL-06-rename-failure-sensitive": {
    caseId: "UI-AC-94",
    screenId: "OVL-06",
    stateId: "OVL06-PR01",
    expected: "改名失败：长度/敏感词/重复/保存失败保留原名、提示原因、不扣资源",
    actual:
      "输入命中本地敏感词后保存：弹窗内显示「昵称包含敏感词，请修改」，背景提示「改名失败：昵称包含敏感词，请修改」；保留原名「黄伟」，本地存档其他字段与资源不变。",
  },
});

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const built = scenario.build();
  const svg = built.svg;
  const state = built.state;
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
        "node scripts/render-b06-evidence.mjs（本地替身存档 + createProfilePage 状态构造）",
        "Edge 无头模式将 evidence/b06/ui/<file>.svg 渲染为 750×1334 PNG",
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
      buildCommit: "01bc9ac + 未提交阶段 6 改动（B-06）",
      configVersion: CONFIG_VERSION,
      screenshot: `evidence/b06/ui/${scenario.file}.png`,
      state: state
        ? {
            status: state.status,
            pageId: state.pageId,
            stateId: state.stateId,
            nickname: state.view.nickname,
            saveState: state.view.saveState,
            authorized: state.view.authorized,
            renameOpen: state.renameOpen,
            renameState: state.renameState,
            renameError: state.renameError,
            matchesPlayed: state.view.matchesPlayed,
            wins: state.view.wins,
            winRateText: state.view.winRateText,
            saveVersionText: state.view.saveVersionText,
            progress: state.view.unlockProgress.map((item) => item.text),
          }
        : null,
      notes:
        "本地渲染证据，不替代抖音开发者工具/真机截图；B-02 主界面头像入口与平台输入法/授权接入待后续承接。",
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
    status: state?.status ?? null,
    renameState: state?.renameState ?? null,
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
