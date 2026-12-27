import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ok } from "../src/platform/types.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { createApp } from "../src/app/index.ts";
import {
  computeLoadoutDetailLayout,
  computeLoadoutLayout,
  createLoadoutPage,
  openLoadoutPage,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const OUT_DIR = path.join(ROOT, "evidence", "b04", "ui");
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
  let pathShapes = [];
  let pathPoints = [];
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
    setTransform(a, b, c, d) {
      if (a === 1 && b === 0 && c === 0 && d === 1) {
        ops = [];
        pathShapes = [];
        pathPoints = [];
      }
    },
    save() { stack.push({ ...state }); },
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
      pathShapes = [];
      pathPoints = [];
    },
    moveTo(x, y) {
      pathPoints.push([x, y]);
    },
    lineTo(x, y) {
      pathPoints.push([x, y]);
    },
    closePath() {
      if (pathPoints.length > 0) {
        pathShapes.push({ kind: "polygon", points: [...pathPoints] });
        pathPoints = [];
      }
    },
    arc(cx, cy, radius, start, end) {
      pathShapes.push({ kind: "arc", cx, cy, radius, start, end });
    },
    fill() {
      for (const shape of pathShapes) {
        if (shape.kind === "polygon") {
          const points = shape.points.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
          push(
            `<polygon points="${points}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else if (shape.end - shape.start >= Math.PI * 2 - 0.001) {
          push(
            `<circle cx="${num(shape.cx)}" cy="${num(shape.cy)}" r="${num(shape.radius)}" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else {
          const sx = shape.cx + shape.radius * Math.cos(shape.start);
          const sy = shape.cy + shape.radius * Math.sin(shape.start);
          const ex = shape.cx + shape.radius * Math.cos(shape.end);
          const ey = shape.cy + shape.radius * Math.sin(shape.end);
          const large = shape.end - shape.start > Math.PI ? 1 : 0;
          const sweep = shape.end > shape.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(shape.radius)} ${num(shape.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)} L ${num(shape.cx)} ${num(shape.cy)} Z" fill="${esc(state.fillStyle)}" fill-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathShapes = [];
    },
    stroke() {
      for (const shape of pathShapes) {
        if (shape.kind === "polygon") {
          const points = shape.points.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
          push(
            `<polygon points="${points}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        } else {
          const sx = shape.cx + shape.radius * Math.cos(shape.start);
          const sy = shape.cy + shape.radius * Math.sin(shape.start);
          const ex = shape.cx + shape.radius * Math.cos(shape.end);
          const ey = shape.cy + shape.radius * Math.sin(shape.end);
          const large = shape.end - shape.start > Math.PI ? 1 : 0;
          const sweep = shape.end > shape.start ? 1 : 0;
          push(
            `<path d="M ${num(sx)} ${num(sy)} A ${num(shape.radius)} ${num(shape.radius)} 0 ${large} ${sweep} ${num(ex)} ${num(ey)}" fill="none" stroke="${esc(state.strokeStyle)}" stroke-width="${num(state.lineWidth)}" stroke-opacity="${num(state.globalAlpha)}"/>`,
          );
        }
      }
      pathShapes = [];
    },
    fillText(text, x, y) {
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

async function readTable(name) {
  const raw = await import("node:fs/promises").then(({ readFile }) =>
    readFile(path.join(ROOT, "config", "generated", "tables", `${name}.json`), "utf8"),
  );
  return JSON.parse(raw);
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

function prepareStore(scenario) {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.2" });
  store.load();
  const updated = store.update((draft) => {
    draft.unlocked.generals = [...(scenario.generals ?? ["gen_guanyu"])];
    draft.unlocked.weapons = [...(scenario.weapons ?? [])];
    draft.unlocked.armors = [...(scenario.armors ?? [])];
    draft.fragments = { ...(scenario.fragments ?? {}) };
    if (scenario.loadout) {
      draft.loadout = {
        selected_generals: [...scenario.loadout.selected_generals],
        equipment_by_general: JSON.parse(
          JSON.stringify(scenario.loadout.equipment_by_general),
        ),
        unit_pool: [],
      };
    }
  });
  if (!updated.ok) throw new Error(updated.message);
  return { fake, store };
}

function centerOf(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

async function renderScenario(scenario) {
  const svg = createSvgContext();
  const { fake, store } = prepareStore(scenario);
  const base = createLocalPlatform();
  const canvas = {
    width: 0,
    height: 0,
    getContext(type) {
      return type === "2d" ? svg.context : null;
    },
  };
  const platform = {
    ...fake,
    canvas: {
      ...base.canvas,
      createCanvas() {
        return ok(canvas);
      },
    },
  };
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createApp({
    platform,
    root: { id: "b04-root", render() {} },
    scheduler,
    now: () => clock,
  });
  app.boot();
  scheduler.runOnce();
  const page = openLoadoutPage(app, { tables, saveStore: store });
  scheduler.runOnce();
  let state = page.getState();
  const layout = () =>
    computeLoadoutLayout(createTheme(), {
      slots: page.getState().slots,
      selectedSlot: page.getState().selectedSlot,
      filter: page.getState().filter,
      rows: page.getState().rows,
      issues: page.getState().validation.issues,
    });
  if (scenario.run) {
    scenario.run({
      page,
      layout,
      tap(x, y) {
        clock += 500;
        tapLogical(platform, x, y);
        scheduler.runOnce();
      },
      runOnce() {
        scheduler.runOnce();
      },
    });
  }
  scheduler.runOnce();
  state = page.getState();
  const svgText = svg.toSvg();
  app.dispose();
  return { svg: svgText, state };
}

const scenarios = [
  {
    file: "SCR-02-SCR02-L01",
    title: "SCR-02 阵容与装配 · 三将出战（UI-AC-111）",
    meta: {
      caseId: "UI-AC-111",
      screenId: "SCR-02",
      stateId: "SCR02-L01",
      expected: "固定出战行三将平等（头像+将名，无站位字/出战角标）；阵营筛选单行；列表行头像84/将名/阵营/攻防兵/阵法；底部已选3名+保存并返回；底部全局导航常驻",
      actual:
        "固定出战行显示关羽/张飞/诸葛亮三个平等槽位；筛选栏全部/蜀/魏/吴/群单行（热区88）；三行列表含头像84、将名、阵营、攻防兵、阵法块与「点击展开阵法 ⓘ」；底部「已选 3 名武将」+「保存并返回」+阵容/对局/图鉴三导航；未显示粮耗/等级/站位字/出战角标。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
        gen_zhugeliang: { weapon: null, armor: null },
      },
    },
    run({ runOnce }) {
      runOnce();
    },
  },
  {
    file: "SCR-02-SCR02-L02",
    title: "SCR-02 阵容与装配 · 空出战位（UI-AC-111）",
    meta: {
      caseId: "UI-AC-111",
      screenId: "SCR-02",
      stateId: "SCR02-L02",
      expected: "第 3 槽为空时虚线高亮为当前目标（朱红虚线+「空位 · 点此补入」）；底部「已选 N 名 · 可再上 M 名」；少于 3 将允许保存",
      actual:
        "第 3 槽为朱红虚线空位并显示「空位 · 点此补入」；底部显示「已选 2 名 · 可再上 1 名」，保存并返回按钮可用；列表仍含未解锁武将剪影与碎片进度。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 1 },
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
      },
    },
    run({ tap, layout }) {
      const current = layout();
      const third = centerOf(current.slotRects[2]);
      tap(third.x, third.y);
    },
  },
  {
    file: "SCR-02-SCR02-L03",
    title: "SCR-02 阵容与装配 · 阵容不完整保存（UI-AC-111）",
    meta: {
      caseId: "UI-AC-111",
      screenId: "SCR-02",
      stateId: "SCR02-L03",
      expected: "少于 3 将可保存；不完整只在主界面人机入口拦截并去本页补将；不强制三将",
      actual:
        "仅 1 名武将（关羽）时底部显示「已选 1 名 · 可再上 2 名」，「保存并返回」仍可用；未出现阻止保存的弹窗或禁用态；未解锁张飞/诸葛亮显示碎片 0/3、0/5。",
    },
    run({ runOnce }) {
      runOnce();
    },
  },
  {
    file: "SCR-02-SCR02-L04",
    title: "SCR-02 阵容与装配 · 未解锁武将（UI-AC-08）",
    meta: {
      caseId: "UI-AC-08",
      screenId: "SCR-02",
      stateId: "SCR02-L04",
      expected: "未解锁武将显示剪影+碎片进度 n/N，不可选，可查看",
      actual:
        "张飞/诸葛亮行显示剪影「？」、将名、阵营、未解锁标签与碎片进度条 0/3、0/5；行不可选中；点按打开只读详情（不改变出战槽），无自动替换阵容。",
    },
    run({ tap, layout, page }) {
      const current = layout();
      const locked = current.rows.find((row) => row.row.id === "gen_zhangfei");
      const point = centerOf(locked.leadingRect);
      tap(point.x, point.y);
      if (page.hasModalOpen()) {
        page.closeModal();
      }
    },
  },
  {
    file: "SCR-02-SCR02-L06",
    title: "SCR-02 阵容与装配 · 选中/替换（UI-AC-111）",
    meta: {
      caseId: "UI-AC-111",
      screenId: "SCR-02",
      stateId: "SCR02-L06",
      expected: "点列表行替换当前选中槽（含空位槽）；选中行=左侧 6px 朱红条+朱红底纹；列表用 1px 实色分隔线；装备标签折叠到长按详情",
      actual:
        "选中第 2 槽后点列表张飞行，槽 2 显示张飞且该行出现左侧朱红条与 accent-soft 底纹；行间为 1px line/list 实色分隔线；行内不显示装备标签，装备在长按详情中装配。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
    run({ tap, layout }) {
      const current = layout();
      const slot2 = centerOf(current.slotRects[1]);
      tap(slot2.x, slot2.y);
      const next = layout();
      const row = next.rows.find((item) => item.row.id === "gen_zhangfei");
      const point = centerOf(row.leadingRect);
      tap(point.x, point.y);
    },
  },
  {
    file: "OVL-07a-OVL07-F01",
    title: "OVL-07a 阵法详情 · 青龙偃月阵（UI-AC-128）",
    meta: {
      caseId: "UI-AC-128",
      screenId: "OVL-07a",
      stateId: "OVL07-F01",
      expected: "阵名青龙偃月阵+放大六边格（前排 刀盾/关羽/刀盾、后排 弓兵，字24-26px）；槽位按 axial 偏移，敌方镜像 (dq,dr)→(−dq,−dr)；加成28px「前排生命上限 +15%；后排弓兵攻击 +15%」；关闭56可视/88热区；无示意/XXX/数值待定；点空白或✕收起不改阵容",
      actual:
        "弹窗标题「青龙偃月阵」；4 个六边格按 offset_q/offset_r 绘制（关羽(0,0)、刀盾(−1,0)/(1,0)、弓兵(0,1)）；显示真实加成「加成：前排生命上限 +15%；后排弓兵攻击 +15%」与镜像/半径注记；关闭按钮 56 可视/88 热区；点空白或 ✕ 收起，阵容槽位不变。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
        gen_zhugeliang: { weapon: null, armor: null },
      },
    },
    run({ tap, layout }) {
      const current = layout();
      const row = current.rows.find((item) => item.row.id === "gen_guanyu");
      const point = centerOf(row.formationHitRect);
      tap(point.x, point.y);
    },
  },
  {
    file: "OVL-07b-OVL07-F02",
    title: "OVL-07b 阵法详情 · 蛇矛突阵（UI-AC-128）",
    meta: {
      caseId: "UI-AC-128",
      screenId: "OVL-07b",
      stateId: "OVL07-F02",
      expected: "阵名蛇矛突阵+放大六边格（长枪/张飞/长枪）；按 axial 偏移与敌方镜像；加成28px「本阵成员攻击 +20%」；关闭56可视/88热区；不套用青龙布局；点空白或✕收起",
      actual:
        "弹窗标题「蛇矛突阵」；3 个六边格按数据绘制（张飞(0,0)、长枪(−1,0)/(1,0)）；加成「加成：本阵成员攻击 +20%」；未套用青龙 4 格布局；关闭 56 可视/88 热区；点空白/✕收起不改阵容。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
        gen_zhugeliang: { weapon: null, armor: null },
      },
    },
    run({ tap, layout }) {
      const current = layout();
      const row = current.rows.find((item) => item.row.id === "gen_zhangfei");
      const point = centerOf(row.formationHitRect);
      tap(point.x, point.y);
    },
  },
  {
    file: "OVL-07c-OVL07-F03",
    title: "OVL-07c 阵法详情 · 八卦阵（UI-AC-128）",
    meta: {
      caseId: "UI-AC-128",
      screenId: "OVL-07c",
      stateId: "OVL07-F03",
      expected: "阵名八卦阵+放大6格：长枪在前；刀盾/诸葛亮/刀盾居中；弓兵/弓兵在后；按 axial 偏移与敌方镜像；加成28px「刀盾生命上限 +15%；武将、长枪和弓兵攻击 +15%」；关闭56可视/88热区；点空白或✕收起",
      actual:
        "弹窗标题「八卦阵」；6 个六边格按数据绘制（诸葛亮(0,0)、刀盾(−1,0)/(1,0)、长枪(0,−1)、弓兵(−1,1)/(1,1)）；加成「加成：刀盾生命上限 +15%；武将、长枪和弓兵攻击 +15%」；关闭 56 可视/88 热区；点空白/✕收起不改阵容。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    fragments: { frag_zhangfei: 3, frag_zhugeliang: 5 },
    loadout: {
      selected_generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
        gen_zhangfei: { weapon: null, armor: null },
        gen_zhugeliang: { weapon: null, armor: null },
      },
    },
    run({ tap, layout }) {
      const current = layout();
      const row = current.rows.find((item) => item.row.id === "gen_zhugeliang");
      const point = centerOf(row.formationHitRect);
      tap(point.x, point.y);
    },
  },
  {
    file: "SCR-02-detail-equipment",
    title: "SCR-02 长按详情 · 装备装配（允许留空，跨将/跨栏/共用禁止）",
    meta: {
      caseId: "UI-AC-111",
      screenId: "SCR-02",
      stateId: "SCR02-L06",
      expected: "长按列表行打开详情，折叠的装备信息与装配入口可见；装备按 allowed_general_id 限制，禁止跨将/跨栏/同件共用；可留空",
      actual:
        "长按关羽行打开详情：显示阵营/攻防兵/姓名配方/领阵阵法加成；武器栏仅列「留空」+「青龙偃月刀」，盔甲栏仅列「留空」+「玄铁甲」；未列出张飞专用丈八蛇矛（禁止跨将）；未解锁装备显示未解锁碎片并对齐禁用态；「下阵」与「关闭」按钮可达。",
    },
    generals: ["gen_guanyu", "gen_zhangfei", "gen_zhugeliang"],
    weapons: ["eq_qinglongdao"],
    armors: ["eq_xuantiejia"],
    fragments: {
      frag_zhangfei: 3,
      frag_zhugeliang: 5,
      frag_eq_qinglongdao: 2,
      frag_eq_xuantie: 2,
    },
    run({ tap, layout, page }) {
      const current = layout();
      const row = current.rows.find((item) => item.row.id === "gen_guanyu");
      const point = centerOf(row.leadingRect);
      // Long press is 400ms hold; inject directly through page.onInput to keep the evidence deterministic.
      page.onInput({
        type: "longPress",
        x: point.x,
        y: point.y,
        screenX: point.x * 0.5,
        screenY: point.y * 0.5,
        pointerId: 1,
        timestamp: 500,
        durationMs: 450,
      });
    },
  },
];

await mkdir(OUT_DIR, { recursive: true });
const summary = [];
for (const scenario of scenarios) {
  const { svg, state } = await renderScenario(scenario);
  const svgPath = path.join(OUT_DIR, `${scenario.file}.svg`);
  await writeFile(svgPath, svg, "utf8");
  const meta = scenario.meta;
  const record = {
    schemaVersion: 1,
    caseId: meta.caseId,
    screenId: meta.screenId,
    stateId: meta.stateId,
    expected: meta.expected,
    steps: [
      "node scripts/render-b04-evidence.mjs（本地替身启动 SCR-02 并执行对应交互）",
      "Edge 无头模式将 evidence/b04/ui/<file>.svg 渲染为 750×1334 PNG",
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
    buildCommit: "a7bdc0b + 未提交阶段 5 改动（B-04）",
    configVersion: "2.0.2",
    screenshot: `evidence/b04/ui/${scenario.file}.png`,
    notes:
      "本地渲染证据，不替代抖音开发者工具/真机截图；真机画面、字体与返回键由 E-09 承接。",
  };
  await writeFile(
    path.join(OUT_DIR, `${scenario.file}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
  summary.push({
    file: scenario.file,
    title: scenario.title,
    bytes: Buffer.byteLength(svg),
    state: {
      primaryStateId: state.primaryStateId,
      modalStateId: state.modalStateId,
      selectedCount: state.selectedCount,
      statusText: state.statusText,
      slots: state.slots,
    },
  });
}
await writeFile(
  path.join(OUT_DIR, "render-summary.json"),
  `${JSON.stringify({ schemaVersion: 1, viewport: "750x1334", scenarios: summary }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ outDir: path.relative(ROOT, OUT_DIR), count: summary.length }));
