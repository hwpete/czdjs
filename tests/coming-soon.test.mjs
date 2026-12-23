import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMING_SOON_DEFINITIONS,
  COMING_SOON_DEMO_PAGE_ID,
  COMING_SOON_HEADING,
  COMING_SOON_ORDER,
  bootComingSoonDemoApp,
  computeComingSoonDemoLayout,
  computeComingSoonLayout,
  createComingSoonDemoApp,
  drawComingSoon,
  hitTestComingSoon,
  openComingSoon,
} from "../src/view/pages/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORBIDDEN_COPY = ["功能暂未实现", "敬请期待", "稍后开放"];
const FAKE_COMMERCE = [
  "立即购买",
  "立即开通",
  "限时折扣",
  "立减",
  "优惠券",
  "礼包",
  "商品名",
  "价格待定",
  "¥",
  "￥",
];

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

function touchEvent(x, y, id = 1) {
  return {
    changedTouches: [{ identifier: id, screenX: x, screenY: y }],
  };
}

function tapLogical(fake, logicalX, logicalY) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y));
  fake.emitTouch("end", touchEvent(x, y));
}

function createRecordingContext() {
  const ops = [];
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        globalAlpha: this.globalAlpha,
      };
      if (op === "fillText") {
        entry.text = args[0];
        entry.font = this.font;
        entry.textAlign = this.textAlign;
        entry.textBaseline = this.textBaseline;
      }
      ops.push(entry);
    };
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    fill: make("fill"),
    stroke: make("stroke"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderedTexts(ops) {
  return ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => String(entry.text));
}

test("F-15 definitions expose only title bar titles and the unified 即将开放 heading", () => {
  assert.equal(COMING_SOON_HEADING, "即将开放");
  assert.deepEqual(COMING_SOON_ORDER, ["activity", "shop", "monthly"]);
  assert.deepEqual(
    COMING_SOON_ORDER.map((kind) => COMING_SOON_DEFINITIONS[kind].screenId),
    ["SCR-15", "SCR-16", "SCR-17"],
  );
  assert.deepEqual(
    COMING_SOON_ORDER.map((kind) => COMING_SOON_DEFINITIONS[kind].title),
    ["活动", "商城", "月卡"],
  );
  assert.equal(COMING_SOON_DEFINITIONS.activity.stateId, "SCR15-AC01");
  assert.equal(COMING_SOON_DEFINITIONS.shop.stateId, "SCR16-SH01");
  assert.equal(COMING_SOON_DEFINITIONS.monthly.stateId, "SCR17-MC01");
  for (const kind of COMING_SOON_ORDER) {
    const definition = COMING_SOON_DEFINITIONS[kind];
    assert.equal("description" in definition, false, `${kind} has no sub copy`);
    assert.equal("glyph" in definition, false, `${kind} has no glyph`);
  }

  const allCopy = [
    COMING_SOON_HEADING,
    ...COMING_SOON_ORDER.map((kind) => COMING_SOON_DEFINITIONS[kind].title),
  ].join("\n");
  for (const forbidden of FORBIDDEN_COPY) {
    assert.equal(allCopy.includes(forbidden), false, forbidden);
  }
  for (const fake of FAKE_COMMERCE) {
    assert.equal(allCopy.includes(fake), false, fake);
  }
});

test("coming-soon layout keeps title bar back 88, safe areas and centered large heading", () => {
  const preferencesMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  for (const preferences of preferencesMatrix) {
    const theme = createTheme(preferences);
    for (const kind of COMING_SOON_ORDER) {
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        const layout = computeComingSoonLayout(theme, kind, insets);
        assert.equal(layout.definition.kind, kind);
        assert.equal(layout.headingText, COMING_SOON_HEADING);
        assert.ok(layout.titleBar.backRect);
        assert.equal(layout.titleBar.backRect.width, 88);
        assert.equal(layout.titleBar.backRect.height, 88);
        assert.equal(layout.titleBar.safeTop, insets.safeTop);
        assert.equal(layout.headingFontSize, theme.typography.h1);
        assert.ok(layout.headingRect.width >= LOGICAL_WIDTH - 48);
        assert.equal(
          layout.headingRect.x + layout.headingRect.width / 2,
          LOGICAL_WIDTH / 2,
        );
        assert.ok(layout.headingRect.y >= layout.titleBar.totalHeight);
        assert.ok(
          layout.headingRect.y + layout.headingRect.height <=
            LOGICAL_HEIGHT - insets.safeBottom,
        );
        const contentCenter =
          (layout.contentRect.y +
            layout.contentRect.height / 2);
        assert.ok(
          Math.abs(
            layout.headingRect.y +
              layout.headingRect.height / 2 -
              contentCenter,
          ) <= 1,
        );
      }
    }
  }
});

test("coming-soon render shows title bar title and only the 即将开放 heading", () => {
  const theme = createTheme();
  for (const kind of COMING_SOON_ORDER) {
    const definition = COMING_SOON_DEFINITIONS[kind];
    const layout = computeComingSoonLayout(theme, kind);
    const { context, ops } = createRecordingContext();
    drawComingSoon(context, theme, layout);
    const texts = renderedTexts(ops);

    const bodyTexts = texts.filter((text) => text !== "‹");
    assert.deepEqual(
      [...bodyTexts].sort(),
      [definition.title, COMING_SOON_HEADING].sort(),
      `${kind} renders only nav title + unified heading`,
    );
    const headingOp = ops.find(
      (entry) => entry.op === "fillText" && entry.text === COMING_SOON_HEADING,
    );
    assert.ok(headingOp, `${kind} heading`);
    assert.match(headingOp.font, new RegExp(`${layout.headingFontSize}px`));
    assert.equal(headingOp.textAlign, "center");

    const joined = texts.join("\n");
    for (const forbidden of [...FORBIDDEN_COPY, ...FAKE_COMMERCE]) {
      assert.equal(joined.includes(forbidden), false, `${kind}: ${forbidden}`);
    }
  }
});

test("hit testing exposes only the title bar back target", () => {
  const theme = createTheme();
  for (const kind of COMING_SOON_ORDER) {
    const layout = computeComingSoonLayout(theme, kind);
    assert.equal(hitTestComingSoon(layout, 52, 44), "back");
    assert.equal(
      hitTestComingSoon(
        layout,
        LOGICAL_WIDTH / 2,
        layout.headingRect.y + layout.headingRect.height / 2,
      ),
      null,
    );
    assert.equal(hitTestComingSoon(layout, 375, 1300), null);
    assert.equal(hitTestComingSoon(layout, 375, 44), null);
  }
});

test("demo app opens all three entries, renders the unified heading and returns via title/system", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createComingSoonDemoApp(fake, {
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, COMING_SOON_DEMO_PAGE_ID);
  assert.equal(app.getState().errorActive, false);

  const entryLayout = computeComingSoonDemoLayout(createTheme(), {
    safeTop: 88,
    safeBottom: 32,
  });
  const backTargets = ["title", "system", "title"];
  for (let index = 0; index < COMING_SOON_ORDER.length; index += 1) {
    const kind = COMING_SOON_ORDER[index];
    const definition = COMING_SOON_DEFINITIONS[kind];
    const entryRect = entryLayout.entries[kind];
    clock += 500;
    tapLogical(fake, entryRect.x + entryRect.width / 2, entryRect.y + entryRect.height / 2);
    scheduler.runOnce();
    let state = app.getComingSoonState();
    assert.equal(state.currentPageId, definition.screenId);
    assert.deepEqual(app.getState().pageStack, [
      COMING_SOON_DEMO_PAGE_ID,
      definition.screenId,
    ]);
    assert.equal(state.entryClicks[kind], 1);
    assert.equal(state.opened[state.opened.length - 1], kind);
    assert.equal(state.currentScreen.screenId, definition.screenId);
    assert.equal(state.currentScreen.heading, COMING_SOON_HEADING);
    assert.equal(state.currentScreen.entered, true);
    assert.equal(app.getState().errorActive, false);

    clock += 500;
    if (backTargets[index] === "title") {
      tapLogical(fake, 52, 132);
    } else {
      assert.equal(app.back(), true);
    }
    scheduler.runOnce();
    state = app.getComingSoonState();
    assert.deepEqual(state.pageStack, [COMING_SOON_DEMO_PAGE_ID]);
    assert.equal(state.currentPageId, COMING_SOON_DEMO_PAGE_ID);
    assert.equal(state.backEvents[state.backEvents.length - 1], backTargets[index]);
    assert.equal(state.currentScreen, null);
  }

  // Re-entering still works after returning, and root system back is not consumed.
  clock += 500;
  tapLogical(
    fake,
    entryLayout.entries.shop.x + entryLayout.entries.shop.width / 2,
    entryLayout.entries.shop.y + entryLayout.entries.shop.height / 2,
  );
  scheduler.runOnce();
  assert.equal(app.getComingSoonState().currentPageId, "SCR-16");
  assert.equal(app.getComingSoonState().entryClicks.shop, 2);
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.equal(app.back(), false);
  assert.equal(app.getComingSoonState().lastAction, "返回键：根页未消费");
  app.dispose();
});

test("coming-soon pages work with safe-area system info and accessibility preferences", () => {
  const systemInfo = {
    system: "local-node",
    platform: "node",
    brand: "local",
    model: "notch",
    version: "0.0.0",
    SDKVersion: "0",
    appName: "czdjs-local-platform",
    screenWidth: 375,
    screenHeight: 667,
    windowWidth: 375,
    windowHeight: 667,
    pixelRatio: 2,
    deviceOrientation: "portrait",
    safeArea: { left: 0, top: 20, right: 375, bottom: 647, width: 375, height: 627 },
  };
  const fake = createLocalPlatform({ systemInfo });
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createComingSoonDemoApp(fake, {
    scheduler,
    now: () => clock,
    preferences: { largeText: true, highContrast: true, reducedMotion: true },
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const entryLayout = computeComingSoonDemoLayout(createTheme({
    largeText: true,
    highContrast: true,
    reducedMotion: true,
  }), { safeTop: 88, safeBottom: 40 });
  for (const kind of COMING_SOON_ORDER) {
    const rect = entryLayout.entries[kind];
    clock += 500;
    tapLogical(fake, rect.x + rect.width / 2, rect.y + rect.height / 2);
    scheduler.runOnce();
    assert.equal(app.getComingSoonState().currentScreen.safeArea.top, 40);
    assert.equal(app.getComingSoonState().currentScreen.safeArea.bottom, 40);
    assert.equal(app.getState().errorActive, false);
    assert.equal(app.back(), true);
    scheduler.runOnce();
  }
  app.dispose();
});

test("openComingSoon reuses the shared template on any AppShell root", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createComingSoonDemoApp(fake, {
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const backs = [];
  clock += 500;
  const page = openComingSoon(app, "activity", {
    onBack(event) {
      backs.push(event.source);
    },
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "SCR-15");
  assert.equal(page.getState().screenId, "SCR-15");
  assert.equal(app.back(), true);
  scheduler.runOnce();
  assert.deepEqual(backs, ["system"]);
  assert.equal(app.getState().currentPageId, COMING_SOON_DEMO_PAGE_ID);
  app.dispose();
});

test("bootComingSoonDemoApp exposes probe and pages stay decoupled from gameplay/payment modules", async () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const app = bootComingSoonDemoApp(fake, { scheduler });
  assert.equal(app.getState().errorActive, false);
  const scope = globalThis;
  assert.equal(scope.__comingSoonApp__, app);
  assert.equal(typeof scope.__gameAutomation__.getState, "function");
  const probe = scope.__gameAutomation__.getState();
  assert.equal(probe.currentPageId, COMING_SOON_DEMO_PAGE_ID);
  delete scope.__comingSoonApp__;
  delete scope.__gameAutomation__;
  app.dispose();

  for (const relativePath of [
    "src/view/pages/coming-soon.ts",
    "src/view/pages/coming-soon-demo.ts",
  ]) {
    const source = await readFile(path.join(ROOT, relativePath), "utf8");
    const imports = source
      .split("\n")
      .filter((line) => line.includes("import "));
    for (const line of imports) {
      assert.equal(/core\/(save|drops|barracks)|platform\/douyin|payment|network/i.test(line), false, `${relativePath}: ${line}`);
      assert.equal(/\btt\.|\bwx\./.test(line), false, `${relativePath}: ${line}`);
    }
    assert.equal(/requestPayment|createReward|paySuccess|grantDrop/.test(source), false, relativePath);
  }
});
