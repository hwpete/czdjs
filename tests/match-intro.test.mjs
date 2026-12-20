import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BATTLE_ZOOM_DEFAULT,
  MATCH_INTRO_AI_LABEL,
  MATCH_INTRO_PLAYER_LABEL,
  MATCH_INTRO_SKIP_LABEL,
  MATCH_INTRO_TITLE,
  computeMatchIntroCamera,
  computeMatchIntroLayout,
  drawMatchIntro,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/tokens.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createRecordingContext() {
  const ops = [];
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
  const push = (op, args) => {
    ops.push({
      op,
      args,
      fillStyle: state.fillStyle,
      strokeStyle: state.strokeStyle,
      globalAlpha: state.globalAlpha,
    });
  };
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
    save() {
      stack.push({ ...state });
      push("save", []);
    },
    restore() {
      const previous = stack.pop();
      if (previous) Object.assign(state, previous);
      push("restore", []);
    },
    fillRect(...args) {
      push("fillRect", args);
    },
    strokeRect(...args) {
      push("strokeRect", args);
    },
    beginPath() {
      push("beginPath", []);
    },
    rect(...args) {
      push("rect", args);
    },
    clip() {
      push("clip", []);
    },
    arc(...args) {
      push("arc", args);
    },
    fill() {
      push("fill", []);
    },
    stroke() {
      push("stroke", []);
    },
    fillText(...args) {
      push("fillText", [String(args[0]), ...args.slice(1)]);
    },
  };
  return { context, ops };
}

const MEMBERS = {
  player: [
    { id: "gen_guanyu", name: "关羽", glyph: "关" },
    { id: "gen_zhangfei", name: "张飞", glyph: "张" },
  ],
  ai: [
    { id: "gen_caocao", name: "曹操", glyph: "曹" },
    { id: "gen_zhugeliang", name: "诸葛亮", glyph: "诸" },
  ],
};

test("merged A helpers: layout keeps panels and title within safe area", () => {
  const layout = computeMatchIntroLayout({
    topStart: 88,
    bottomSafe: 32,
    logicalHeight: 1668,
  });
  assert.ok(layout.mapRect.height > 0);
  assert.equal(layout.mapRect.x, 0);
  assert.equal(layout.mapRect.width, 750);
  assert.ok(layout.aiPanelRect.y >= layout.topStart);
  assert.ok(layout.playerPanelRect.y + layout.playerPanelRect.height <= layout.bottom);
  assert.ok(layout.titleRect.y > layout.aiPanelRect.y + layout.aiPanelRect.height);
  assert.ok(layout.titleRect.y + layout.titleRect.height < layout.playerPanelRect.y);
  assert.ok(layout.skipY <= layout.bottom);
});

test("merged A helpers: map camera zooms 100% -> 200% (default stays 200%)", () => {
  const layout = computeMatchIntroLayout({
    topStart: 88,
    bottomSafe: 32,
    logicalHeight: 1668,
  });
  const start = computeMatchIntroCamera(layout, 0, false);
  const mid = computeMatchIntroCamera(layout, 0.5, false);
  const end = computeMatchIntroCamera(layout, 1, false);
  assert.equal(start.zoom, 1);
  assert.equal(start.panX, 0);
  assert.equal(start.panY, 0);
  assert.ok(mid.zoom > 1 && mid.zoom < BATTLE_ZOOM_DEFAULT);
  assert.equal(end.zoom, BATTLE_ZOOM_DEFAULT);
  assert.equal(BATTLE_ZOOM_DEFAULT, 2);
  assert.ok(end.panX !== 0 || end.panY !== 0, "end view centers ally entry cell");
});

test("merged A helpers: reduced_effects shows 200% end state without zoom animation", () => {
  const layout = computeMatchIntroLayout({
    topStart: 88,
    bottomSafe: 32,
    logicalHeight: 1668,
  });
  const atStart = computeMatchIntroCamera(layout, 0, true);
  const atMid = computeMatchIntroCamera(layout, 0.5, true);
  assert.equal(atStart.zoom, BATTLE_ZOOM_DEFAULT);
  assert.equal(atMid.zoom, BATTLE_ZOOM_DEFAULT);
  assert.deepEqual(atStart, atMid);
});

test("merged A helpers: render shows single map intro with title, mode, lineups and skip hint", () => {
  const theme = createTheme();
  const { context, ops } = createRecordingContext();
  const layout = computeMatchIntroLayout({
    topStart: 88,
    bottomSafe: 32,
    logicalHeight: 1668,
  });
  const camera = computeMatchIntroCamera(layout, 0.5, false);
  drawMatchIntro(context, theme, layout, camera, MEMBERS, 0.5, false);
  const texts = ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.args[0]);
  for (const expected of [
    MATCH_INTRO_TITLE,
    MATCH_INTRO_AI_LABEL,
    MATCH_INTRO_PLAYER_LABEL,
    MATCH_INTRO_SKIP_LABEL,
    "关羽",
    "张飞",
    "曹操",
    "诸葛亮",
  ]) {
    assert.ok(texts.includes(expected), `missing intro text: ${expected}`);
  }
  assert.equal(
    texts.some((text) => text.includes("第 1 回合") || text.includes("人机")),
    false,
    "round subtitle is removed from the intro",
  );
  assert.ok(ops.some((entry) => entry.op === "arc"), "map hex cells drawn");
  // Early progress fades content in; reduced motion keeps a visible floor.
  const early = createRecordingContext();
  drawMatchIntro(
    early.context,
    theme,
    layout,
    computeMatchIntroCamera(layout, 0, false),
    MEMBERS,
    0,
    false,
  );
  const earlyPanel = early.ops.find(
    (entry) => entry.op === "fillText" && entry.args[0] === MATCH_INTRO_AI_LABEL,
  );
  const midPanel = ops.find(
    (entry) => entry.op === "fillText" && entry.args[0] === MATCH_INTRO_AI_LABEL,
  );
  assert.ok(earlyPanel.globalAlpha < midPanel.globalAlpha);
});

test("merged A helpers: static boundaries keep host APIs out of match intro and match page", async () => {
  for (const file of ["match-intro.ts", "match.ts"]) {
    const source = await readFile(
      path.join(ROOT, "src", "view", "pages", file),
      "utf8",
    );
    for (const forbidden of [
      "tt.",
      "wx.",
      "fetch(",
      "WebSocket",
      "createSaveStore",
      "requestPayment",
      "getSideResourceState",
      "getSideState",
    ]) {
      assert.equal(source.includes(forbidden), false, `${file} must not contain ${forbidden}`);
    }
  }
});
