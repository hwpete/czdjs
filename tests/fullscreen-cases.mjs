import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, computeViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createSaveStore } from "../src/core/save/index.ts";
import { buildResultView } from "../src/core/result/index.ts";
import { buildReferenceModel } from "../src/core/home/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { computeSafeAreaInsets } from "../src/view/ui/safe-area.ts";
import { computeConfirmLayout as computeOverlayConfirmLayout } from "../src/view/ui/modal.ts";
import {
  computeBootLayout,
  computeComingSoonLayout,
  computeComplianceLayout,
  computeDexLayout,
  computeLoadoutLayout,
  computeMatchLayout,
  computePrepLayoutForScene,
  computeProfileLayout,
  computeSettingsLayout,
  computeTechChoiceLayout,
  computeTechReadonlyLayout,
  createDefaultPrepScene,
  createDexPage,
  createLoadoutPage,
  createProfilePage,
} from "../src/view/pages/index.ts";
import { computeHomeLayout } from "../src/view/pages/home.ts";
import { computeBattleLayout } from "../src/view/pages/battle.ts";
import { computeLockRevealLayout } from "../src/view/pages/lock-reveal.ts";
import { computeResultLayout } from "../src/view/pages/result.ts";
import { computeTutorialLayout } from "../src/view/pages/tutorial.ts";
import { computeReconnectLayout } from "../src/view/pages/reconnect.ts";
import { computeReferenceLayout } from "../src/view/pages/reference.ts";
import { computeConfirmLayout } from "../src/view/pages/confirm.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readAllTables() {
  const dir = path.join(ROOT, "config", "generated", "tables");
  const names = (await readdir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  const tables = {};
  for (const name of names) {
    tables[name] = JSON.parse(
      await readFile(path.join(dir, `${name}.json`), "utf8"),
    );
  }
  return tables;
}

const tables = await readAllTables();
const theme = createTheme();
const TALL_HEIGHT = 1668.75;
const SAFE_TOP = 44;
const SAFE_BOTTOM = 34;

function assertApprox(actual, expected, tolerance = 0.02) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
}

test("viewport fills portrait screens without letterbox for common devices", () => {
  const cases = [
    [400, 890, 0.533333, 1668.75],
    [390, 844, 0.52, 1623.0769],
    [360, 800, 0.48, 1666.6667],
    [375, 667, 0.5, 1334],
    [750, 1334, 1, 1334],
  ];
  for (const [width, height, scale, logicalHeight] of cases) {
    const viewport = computeViewport({
      screenWidth: width,
      screenHeight: height,
      pixelRatio: 3,
    });
    assert.equal(viewport.logicalWidth, LOGICAL_WIDTH);
    assert.equal(viewport.scale, scale, `${width}x${height} scale`);
    assert.equal(viewport.logicalHeight, logicalHeight, `${width}x${height} logicalHeight`);
    assert.equal(viewport.offsetX, 0, `${width}x${height} offsetX`);
    assert.equal(viewport.offsetY, 0, `${width}x${height} offsetY`);
    assert.equal(viewport.backingWidth, width * 3);
    assert.equal(viewport.backingHeight, height * 3);
    assert.deepEqual(viewport.toLogical(0, 0), { x: 0, y: 0 });
    const bottomRight = viewport.toLogical(width, height);
    assertApprox(bottomRight.x, LOGICAL_WIDTH, 0.01);
    assertApprox(bottomRight.y, logicalHeight, 0.02);
  }
});

test("app shell renders and hit-tests in the fullscreen logical height on 400x890", () => {
  const systemInfo = {
    screenWidth: 400,
    screenHeight: 890,
    windowWidth: 400,
    windowHeight: 890,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 400, bottom: 890, width: 400, height: 866 },
  };
  const fake = createLocalPlatform({ systemInfo });
  let nextId = 1;
  const pending = new Map();
  const scheduler = {
    request(callback) {
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    runOnce() {
      for (const callback of [...pending.values()]) callback();
      pending.clear();
    },
  };
  let capturedFrame = null;
  const inputs = [];
  const app = createApp({
    platform: fake,
    scheduler,
    now: () => 1000,
    root: {
      id: "probe",
      render(frame) {
        capturedFrame = frame;
      },
      onInput(input) {
        inputs.push(input);
      },
    },
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const state = app.getState();
  assert.equal(state.viewport.logicalHeight, TALL_HEIGHT);
  assert.equal(state.viewport.offsetX, 0);
  assert.equal(state.viewport.offsetY, 0);
  assert.equal(capturedFrame.logicalHeight, TALL_HEIGHT);
  assert.equal(capturedFrame.viewport.backingWidth, 1200);
  assert.equal(capturedFrame.viewport.backingHeight, 2670);

  const event = { changedTouches: [{ identifier: 1, screenX: 200, screenY: 445 }] };
  fake.emitTouch("start", event);
  fake.emitTouch("end", event);
  const tap = inputs.find((entry) => entry.type === "tap");
  assert.ok(tap);
  assertApprox(tap.x, 375, 0.01);
  assertApprox(tap.y, 834.375, 0.01);
  app.dispose();
});

test("safe area converts bottom inset against dynamic fullscreen logical height", () => {
  const viewport = computeViewport({
    screenWidth: 400,
    screenHeight: 890,
    pixelRatio: 3,
  });
  const insets = computeSafeAreaInsets(
    {
      safeArea: { left: 0, top: 24, right: 400, bottom: 834, width: 400, height: 810 },
    },
    viewport,
  );
  assert.equal(insets.logicalHeight, TALL_HEIGHT);
  assertApprox(insets.top, 45, 0.01);
  assertApprox(insets.bottom, 105, 0.01);
  assertApprox(insets.contentHeight, 1518.75, 0.02);
  assert.equal(insets.capsule, undefined);
});

test("major page layouts anchor to dynamic logicalHeight without clipping", () => {
  // Boot
  const boot = computeBootLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(boot.logicalHeight, TALL_HEIGHT);
  assert.ok(boot.progressRect.y + boot.progressRect.height <= TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(boot.retryButton === null);

  // Home bottom navigation
  const home = computeHomeLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
    guard: false,
  });
  assert.equal(home.logicalHeight, TALL_HEIGHT);
  assert.equal(home.navRect.y + home.navRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  for (const button of home.navButtons) {
    assert.ok(button.visualRect.y >= home.navRect.y);
    assert.ok(button.visualRect.y + button.visualRect.height <= TALL_HEIGHT - SAFE_BOTTOM);
  }
  assert.ok(home.topbarRect.y === SAFE_TOP);

  // Settings scroll viewport and bottom fill
  const settings = computeSettingsLayout(theme, {
    values: {
      music: true,
      sfx: true,
      vibration: true,
      reduced_effects: false,
      large_text: false,
      high_contrast: false,
    },
    version: "v2.0",
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(settings.logicalHeight, TALL_HEIGHT);
  assert.equal(settings.viewportBottom, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(settings.viewportHeight > 0);
  assert.ok(settings.viewportTop >= SAFE_TOP);

  // Loadout bottom bar and navigation
  const loadout = computeLoadoutLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
    slots: [null, null, null],
    selectedSlot: 0,
    filter: "全部",
    rows: [],
    issues: [],
  });
  assert.equal(loadout.logicalHeight, TALL_HEIGHT);
  assert.equal(loadout.navRect.y + loadout.navRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(loadout.listRect.y + loadout.listRect.height <= loadout.bottomBarRect.y);

  // Profile card centered and inside safe area
  const profileView = createProfilePage({}).getState().view;
  const profile = computeProfileLayout(theme, {
    view: profileView,
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(profile.logicalHeight, TALL_HEIGHT);
  assert.ok(profile.cardRect.y >= SAFE_TOP);
  assert.ok(profile.cardRect.y + profile.cardRect.height <= TALL_HEIGHT - SAFE_BOTTOM);
  assertApprox(profile.cardRect.y + profile.cardRect.height / 2, TALL_HEIGHT / 2, 1);

  // Match action anchored to bottom and content does not overlap it
  const match = computeMatchLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(match.logicalHeight, TALL_HEIGHT);
  assert.equal(match.actionRect.y + match.actionRect.height, TALL_HEIGHT - SAFE_BOTTOM - 16);
  assert.ok(match.contentRect.y + match.contentRect.height <= match.actionRect.y);
  assert.ok(
    match.player.rect.y + match.player.rect.height <=
      match.contentRect.y + match.contentRect.height,
  );

  // Prep ops anchored, field grows with available height
  const prepScene = createDefaultPrepScene();
  const prep = computePrepLayoutForScene(theme, prepScene, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  const prepBaseline = computePrepLayoutForScene(theme, prepScene, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: LOGICAL_HEIGHT,
  });
  assert.equal(prep.height, TALL_HEIGHT);
  assert.equal(prep.opsRect.y + prep.opsRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(prep.fieldRect.y + prep.fieldRect.height <= prep.opsRect.y);
  assert.ok(prep.fieldRect.height > prepBaseline.fieldRect.height);

  // Lock/reveal ops anchored and field above
  const reveal = computeLockRevealLayout(
    theme,
    { stateId: "SCR07-W01", chipText: "第 10/10 回合 · 等待" },
    { safeTop: SAFE_TOP, safeBottom: SAFE_BOTTOM, logicalHeight: TALL_HEIGHT },
  );
  assert.equal(reveal.logicalHeight, TALL_HEIGHT);
  assert.equal(reveal.opsRect.y + reveal.opsRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(reveal.fieldRect.y + reveal.fieldRect.height <= reveal.opsRect.y);

  // Battle ops anchored, field above and stage within field
  const battle = computeBattleLayout(
    theme,
    { stateId: "SCR08-B01", chipText: "第 1/10 回合 · 战斗", timerText: "9.9s", zoom: 1 },
    { safeTop: SAFE_TOP, safeBottom: SAFE_BOTTOM, logicalHeight: TALL_HEIGHT },
  );
  assert.equal(battle.logicalHeight, TALL_HEIGHT);
  assert.equal(battle.opsRect.y + battle.opsRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(battle.fieldRect.y + battle.fieldRect.height <= battle.opsRect.y);
  assert.ok(battle.stageRect.y >= battle.fieldRect.y);
  assert.ok(battle.stageRect.y + battle.stageRect.height <= battle.fieldRect.y + battle.fieldRect.height);

  // Tutorial ops anchored and completion dialog centered
  const snapshot = {
    stateId: "SCR11-TU01",
    mode: "forced",
    step: 1,
    forced: true,
    topChip: "教学 1/6 · 强制",
    gold: 100,
    foodUsed: 0,
    foodCapacity: 300,
    completed: false,
    completedOverlay: true,
    skipPromptOpen: false,
    banner: "步骤 1/6：征兵推进",
    formation: { label: null },
    notice: null,
  };
  const tutorial = computeTutorialLayout(theme, snapshot, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(tutorial.logicalHeight, TALL_HEIGHT);
  assert.equal(tutorial.opsRect.y + tutorial.opsRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(tutorial.fieldRect.y + tutorial.fieldRect.height <= tutorial.opsRect.y);
  assertApprox(tutorial.completedDialogRect.y + tutorial.completedDialogRect.height / 2, TALL_HEIGHT / 2, 1);

  // Result buttons anchored to bottom
  const resultView = buildResultView({
    result: {
      outcome: "player_win",
      reason: "wall_broken",
      round: 8,
      rewardsEligible: true,
      countsStats: true,
      writesFirstWin: true,
      aborted: false,
      abortReason: null,
    },
    walls: {
      player: { hp: 4200, maxHp: 5000 },
      enemy: { hp: 0, maxHp: 5000 },
    },
    keyFormations: ["青龙偃月阵"],
  });
  const result = computeResultLayout(theme, resultView, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(result.logicalHeight, TALL_HEIGHT);
  assert.equal(result.homeButtonRect.y + result.homeButtonRect.height, TALL_HEIGHT - SAFE_BOTTOM - 16);
  assert.ok(result.replayButtonRect.y + result.replayButtonRect.height <= result.homeButtonRect.y);
  assert.ok(result.titleRect.y >= SAFE_TOP);

  // Tech choice panel centered vertically in the dynamic height
  const techModel = { confirmed: false, cards: [], banner: null };
  const tech = computeTechChoiceLayout(
    theme,
    techModel,
    {
      round: 3,
      roundsTotal: 10,
      gold: 0,
      foodUsed: 0,
      foodCap: 300,
      remainingSeconds: 15,
      options: { safeTop: SAFE_TOP, safeBottom: SAFE_BOTTOM, logicalHeight: TALL_HEIGHT },
    },
  );
  assert.equal(tech.height, TALL_HEIGHT);
  assert.ok(tech.panelRect.y >= SAFE_TOP + 88);
  assert.ok(tech.panelRect.y + tech.panelRect.height <= TALL_HEIGHT - SAFE_BOTTOM);
  assertApprox(tech.panelRect.y + tech.panelRect.height / 2, (SAFE_TOP + 88 + TALL_HEIGHT - SAFE_BOTTOM) / 2, 1);

  // Tech readonly modal mask covers the full logical height
  const techReadonly = computeTechReadonlyLayout(theme, [], {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(techReadonly.height, TALL_HEIGHT);
  assert.equal(techReadonly.maskRect.height, TALL_HEIGHT);
  assert.ok(techReadonly.cardRect.y + techReadonly.cardRect.height <= TALL_HEIGHT - SAFE_BOTTOM);

  // Reconnect content bottom and field
  const reconnect = computeReconnectLayout(theme, "SCR12-R01", {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(reconnect.logicalHeight, TALL_HEIGHT);
  assert.equal(reconnect.contentBottom, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(reconnect.fieldRect.y + reconnect.fieldRect.height <= TALL_HEIGHT - SAFE_BOTTOM);

  // Reference scroll area bottom
  const reference = computeReferenceLayout(theme, buildReferenceModel(null), {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(reference.logicalHeight, TALL_HEIGHT);
  assert.equal(reference.contentBottom, TALL_HEIGHT - SAFE_BOTTOM - 8);

  // Coming soon and compliance centered content
  const comingSoon = computeComingSoonLayout(theme, "activity", {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(comingSoon.logicalHeight, TALL_HEIGHT);
  assert.ok(comingSoon.returnButton.y + comingSoon.returnButton.height <= TALL_HEIGHT - SAFE_BOTTOM);

  const compliance = computeComplianceLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(compliance.logicalHeight, TALL_HEIGHT);
  assert.ok(compliance.cardRect.y + compliance.cardRect.height <= TALL_HEIGHT - SAFE_BOTTOM);

  // Confirm dialogs center in dynamic height and cover full mask
  const confirmPage = computeConfirmLayout(theme, "quit-game", {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
  });
  assert.equal(confirmPage.logicalHeight, TALL_HEIGHT);
  assertApprox(
    confirmPage.cardRect.y + confirmPage.cardRect.height / 2,
    (SAFE_TOP + TALL_HEIGHT - SAFE_BOTTOM) / 2,
    1,
  );

  const overlayConfirm = computeOverlayConfirmLayout(
    theme,
    { title: "退出游戏？", message: "返回系统桌面" },
    TALL_HEIGHT,
  );
  assertApprox(overlayConfirm.cardRect.y + overlayConfirm.cardRect.height / 2, TALL_HEIGHT / 2, 1);
});

test("dex layout uses tall viewport and navigation sits at bottom", async () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.0" });
  assert.equal(store.load().ok, true);
  const page = createDexPage({ tables, saveStore: store, theme });
  const view = page.getState().view;
  const baseline = computeDexLayout(theme, { safeTop: SAFE_TOP, safeBottom: SAFE_BOTTOM, view });
  const tall = computeDexLayout(theme, {
    safeTop: SAFE_TOP,
    safeBottom: SAFE_BOTTOM,
    logicalHeight: TALL_HEIGHT,
    view,
  });
  assert.equal(tall.logicalHeight, TALL_HEIGHT);
  assert.equal(tall.navRect.y + tall.navRect.height, TALL_HEIGHT - SAFE_BOTTOM);
  assert.ok(tall.gridRect.height > baseline.gridRect.height);
  assert.ok(tall.gridRect.y + tall.gridRect.height <= tall.navRect.y);
});

test("loadout page layout reactivates bottom anchoring on 400x890", async () => {
  const fake = createLocalPlatform();
  const store = createSaveStore(fake, { configVersion: "2.0.0" });
  assert.equal(store.load().ok, true);
  const page = createLoadoutPage({ tables, saveStore: store, theme });
  const state = page.getState();
  assert.equal(state.safeArea.logicalHeight, LOGICAL_HEIGHT);
  const layout = computeLoadoutLayout(theme, {
    safeTop: state.safeArea.top,
    safeBottom: state.safeArea.bottom,
    logicalHeight: state.safeArea.logicalHeight,
    slots: state.slots,
    selectedSlot: state.selectedSlot,
    filter: state.filter,
    rows: state.rows,
    issues: state.validation.issues,
  });
  assert.ok(layout.navRect.y + layout.navRect.height <= TALL_HEIGHT);
  assert.ok(layout.rows.every((row) => row.rect.y + row.rect.height <= layout.listRect.y + layout.listRect.height + 1));
});
