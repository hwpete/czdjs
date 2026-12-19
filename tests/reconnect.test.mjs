import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RECONNECT_FIRST_VERSION_REACHABLE,
  RECONNECT_FRAME_DEFINITIONS,
  RECONNECT_RETAINED_NOTE,
  RECONNECT_SCREEN_ID,
  RECONNECT_STATE_DEFINITIONS,
  RECONNECT_STATE_ORDER,
  computeReconnectLayout,
  createReconnectPage,
  drawReconnectPage,
  hitTestReconnect,
  openReconnectPage,
} from "../src/view/pages/index.ts";
import { createApp } from "../src/app/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { createTheme } from "../src/view/ui/index.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, computeViewport } from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
  return { changedTouches: [{ identifier: id, screenX: x, screenY: y }] };
}

function tapLogical(fake, logicalX, logicalY) {
  const x = logicalX * 0.5;
  const y = logicalY * 0.5;
  fake.emitTouch("start", touchEvent(x, y));
  fake.emitTouch("end", touchEvent(x, y));
}

function inputAt(logicalX, logicalY) {
  return {
    type: "tap",
    x: logicalX,
    y: logicalY,
    screenX: logicalX * 0.5,
    screenY: logicalY * 0.5,
    pointerId: 1,
    timestamp: 1000,
    durationMs: 50,
  };
}

test("SCR-12 definitions cover UI state rows and stay marked retained for first version", () => {
  assert.equal(RECONNECT_SCREEN_ID, "SCR-12");
  assert.equal(RECONNECT_RETAINED_NOTE, "首版不可达（保留页面）");
  assert.equal(RECONNECT_FIRST_VERSION_REACHABLE, false);
  assert.deepEqual(RECONNECT_STATE_ORDER, [
    "SCR12-R01",
    "SCR12-R02",
    "SCR12-R03",
    "SCR12-R04",
    "SCR12-R05",
  ]);

  const r01 = RECONNECT_STATE_DEFINITIONS["SCR12-R01"];
  assert.equal(r01.frameId, "SCR-12a");
  assert.equal(r01.presentation, "overlay");
  assert.equal(r01.title, "正在重新连接…");
  assert.equal(r01.message, "请稍候，不会重放开局。");
  assert.deepEqual(
    r01.actions.map((item) => item.label),
    ["重试", "离开"],
  );

  const r02 = RECONNECT_STATE_DEFINITIONS["SCR12-R02"];
  assert.equal(r02.frameId, "SCR-12c");
  assert.equal(r02.title, "已恢复");
  assert.equal(r02.badge, "本轮已自动提交");
  assert.equal(r02.message, "已到截止时间，无法补做本轮操作");
  assert.deepEqual(
    r02.actions.map((item) => item.label),
    ["继续对局", "返回主界面"],
  );

  assert.match(
    RECONNECT_STATE_DEFINITIONS["SCR12-R03"].message,
    /下一轮生效.*不追溯/,
  );
  assert.match(
    RECONNECT_STATE_DEFINITIONS["SCR12-R04"].message,
    /直接进入战斗.*不重放/,
  );
  assert.match(
    RECONNECT_STATE_DEFINITIONS["SCR12-R05"].message,
    /倒计时按权威值继续.*不会暂停/,
  );

  for (const stateId of RECONNECT_STATE_ORDER) {
    const definition = RECONNECT_STATE_DEFINITIONS[stateId];
    assert.equal(definition.screenId, "SCR-12");
    assert.equal(definition.firstVersionReachable, false);
    assert.equal(definition.retainedNote, "首版不可达（保留页面）");
    assert.equal(definition.caseId, "U37");
    assert.ok(definition.actions.length >= 1);
    for (const item of definition.actions) {
      assert.ok(item.label.length >= 2);
    }
  }

  assert.equal(RECONNECT_FRAME_DEFINITIONS["SCR-12a"].stateId, "SCR12-R01");
  assert.equal(RECONNECT_FRAME_DEFINITIONS["SCR-12b"].stateId, "SCR12-R05");
  assert.equal(RECONNECT_FRAME_DEFINITIONS["SCR-12c"].stateId, "SCR12-R02");
});

test("SCR-12 layout keeps one card, 88-high actions, safe areas and no overflow", () => {
  const preferencesMatrix = [
    {},
    { largeText: true },
    { highContrast: true },
    { reducedMotion: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ];
  for (const preferences of preferencesMatrix) {
    const theme = createTheme(preferences);
    for (const stateId of RECONNECT_STATE_ORDER) {
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        const layout = computeReconnectLayout(theme, stateId, insets);
        const definition = RECONNECT_STATE_DEFINITIONS[stateId];
        assert.equal(layout.definition.stateId, stateId);
        assert.equal(layout.safeTop, insets.safeTop);
        assert.equal(layout.safeBottom, insets.safeBottom);
        assert.equal(
          layout.cardRect.x + layout.cardRect.width / 2,
          LOGICAL_WIDTH / 2,
        );
        assert.ok(layout.cardRect.x >= 0);
        assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
        assert.ok(layout.cardRect.y >= insets.safeTop);
        assert.ok(
          layout.cardRect.y + layout.cardRect.height <=
            LOGICAL_HEIGHT - insets.safeBottom,
        );
        assert.ok(layout.fieldRect.y >= layout.topBarRect.y + layout.topBarRect.height);
        assert.ok(
          layout.fieldRect.y + layout.fieldRect.height <=
            LOGICAL_HEIGHT - insets.safeBottom,
        );
        assert.equal(layout.titleLines.join(""), definition.title);
        assert.equal(layout.messageLines.join(""), definition.message);
        assert.equal(
          layout.actions.length,
          definition.actions.length,
        );
        let previousBottom = layout.messageY + layout.messageLines.length * layout.messageLineHeight;
        if (layout.footnoteY !== null) {
          assert.ok(layout.footnoteY >= previousBottom);
          assert.equal(
            layout.footnoteLines.join(""),
            definition.footnote,
          );
          previousBottom =
            layout.footnoteY + layout.footnoteLines.length * layout.footnoteLineHeight;
        }
        for (const button of layout.actions) {
          assert.ok(button.rect.width >= 88);
          assert.ok(button.rect.height >= 88);
          assert.equal(button.rect.height, 88);
          assert.ok(button.rect.y >= previousBottom);
          assert.ok(button.rect.x >= layout.cardRect.x);
          assert.ok(
            button.rect.x + button.rect.width <=
              layout.cardRect.x + layout.cardRect.width,
          );
          assert.ok(
            button.rect.y + button.rect.height <=
              layout.cardRect.y + layout.cardRect.height,
          );
          previousBottom = button.rect.y + button.rect.height;
        }
        assert.equal(layout.badgeLabel, definition.badge);
        if (definition.badge) {
          assert.ok(layout.badgeRect);
          assert.ok(layout.badgeRect.width <= layout.cardRect.width);
          assert.ok(
            layout.badgeRect.y >=
              layout.titleY + layout.titleLines.length * layout.titleLineHeight,
          );
          assert.ok(layout.badgeRect.y + layout.badgeRect.height <= layout.messageY);
        } else {
          assert.equal(layout.badgeRect, null);
        }
      }
    }
  }
});

test("SCR-12 render shows required copy and only the state actions", () => {
  const theme = createTheme();
  for (const stateId of RECONNECT_STATE_ORDER) {
    const definition = RECONNECT_STATE_DEFINITIONS[stateId];
    const layout = computeReconnectLayout(theme, stateId);
    const { context, ops } = createRecordingContext();
    drawReconnectPage(context, theme, layout);
    const texts = renderedTexts(ops);

    assert.ok(texts.includes("第 5/10 回合"));
    for (const line of layout.titleLines) {
      assert.ok(texts.includes(line), `${stateId} title`);
    }
    for (const line of layout.messageLines) {
      assert.ok(texts.includes(line), `${stateId} message`);
    }
    if (definition.badge) {
      assert.ok(texts.includes(definition.badge), `${stateId} badge`);
    }
    if (definition.footnote) {
      for (const line of layout.footnoteLines) {
        assert.ok(texts.includes(line), `${stateId} footnote`);
      }
    }
    for (const action of definition.actions) {
      assert.ok(texts.includes(action.label), `${stateId} action ${action.label}`);
    }
    const labels = texts.filter((text) =>
      definition.actions.some((item) => item.label === text),
    );
    assert.deepEqual(
      labels,
      definition.actions.map((item) => item.label),
    );
    assert.equal(texts.includes("确认支付"), false);
    assert.equal(texts.includes("重新开局"), false);
  }

  const overlay = computeReconnectLayout(theme, "SCR12-R01");
  const { context, ops } = createRecordingContext();
  drawReconnectPage(context, theme, overlay);
  assert.ok(
    ops.some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.args[2] === LOGICAL_WIDTH &&
        entry.args[3] === LOGICAL_HEIGHT &&
        entry.fillStyle === theme.colors["bg/overlay"],
    ),
    "connecting state draws one blocking overlay mask",
  );
});

test("hit testing exposes only action buttons and ignores the backdrop", () => {
  const theme = createTheme();
  for (const stateId of RECONNECT_STATE_ORDER) {
    const layout = computeReconnectLayout(theme, stateId);
    assert.equal(hitTestReconnect(layout, 375, 1300), null);
    assert.equal(
      hitTestReconnect(layout, layout.cardRect.x + 4, layout.cardRect.y + 4),
      null,
    );
    for (const button of layout.actions) {
      assert.equal(
        hitTestReconnect(
          layout,
          button.rect.x + button.rect.width / 2,
          button.rect.y + button.rect.height / 2,
        ),
        button.id,
      );
    }
  }
});

test("createReconnectPage tracks actions, consumes back and stays non-networked", () => {
  const theme = createTheme();
  const actions = [];
  const page = createReconnectPage("SCR12-R02", {
    theme,
    onAction(event) {
      actions.push(event);
    },
  });
  assert.equal(page.id, "SCR-12");
  page.onEnter?.();
  const layout = computeReconnectLayout(theme, "SCR12-R02");
  const { context } = createRecordingContext();
  page.render({
    context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  for (const button of layout.actions) {
    assert.equal(
      page.onInput?.(
        inputAt(
          button.rect.x + button.rect.width / 2,
          button.rect.y + button.rect.height / 2,
        ),
      ),
      true,
    );
  }
  assert.equal(page.onInput?.(inputAt(10, 1300)), false);
  assert.equal(page.handleBack?.(), true);
  const state = page.getState();
  assert.equal(state.stateId, "SCR12-R02");
  assert.equal(state.frameId, "SCR-12c");
  assert.equal(state.retainedNote, "首版不可达（保留页面）");
  assert.equal(state.firstVersionReachable, false);
  assert.equal(state.entered, true);
  assert.equal(state.actionCalls, 2);
  assert.equal(state.lastAction, "leave");
  assert.equal(state.backCalls, 1);
  assert.deepEqual(
    actions.map((event) => [event.actionId, event.label]),
    [
      ["continue", "继续对局"],
      ["leave", "返回主界面"],
    ],
  );
  for (const event of actions) {
    assert.equal(event.firstVersionReachable, false);
    assert.equal(event.screenId, "SCR-12");
  }
});

test("openReconnectPage is opt-in only and no production entry reaches SCR-12", async () => {
  const main = await readFile(path.join(ROOT, "src/main.ts"), "utf8");
  assert.equal(/reconnect/i.test(main), false, "main must not mount SCR-12");
  assert.equal(main.includes("SCR-12"), false);

  const pagesIndex = await readFile(
    path.join(ROOT, "src/view/pages/index.ts"),
    "utf8",
  );
  assert.ok(pagesIndex.includes("./reconnect.ts"));

  const otherPages = [
    "src/view/pages/coming-soon.ts",
    "src/view/pages/coming-soon-demo.ts",
    "src/view/pages/compliance.ts",
    "src/view/pages/loadout.ts",
    "src/view/pages/formation-modal.ts",
  ];
  for (const relativePath of otherPages) {
    const source = await readFile(path.join(ROOT, relativePath), "utf8");
    assert.equal(/reconnect|SCR-12/i.test(source), false, relativePath);
  }

  const reconnectSource = await readFile(
    path.join(ROOT, "src/view/pages/reconnect.ts"),
    "utf8",
  );
  const imports = reconnectSource
    .split("\n")
    .filter((line) => line.includes("import "));
  for (const line of imports) {
    assert.equal(
      /core\/|platform\/douyin|network|socket|account|match|payment/i.test(line),
      false,
      `reconnect import must stay static: ${line}`,
    );
    assert.equal(/\btt\.|\bwx\./.test(line), false, line);
  }
  for (const forbidden of [
    "fetch(",
    "WebSocket",
    "XMLHttpRequest",
    "tt.",
    "wx.",
    "requestPayment",
    "createReward",
    "grantDrop",
    "setTimeout",
    "setInterval",
  ]) {
    assert.equal(
      reconnectSource.includes(forbidden),
      false,
      `reconnect must not wire ${forbidden}`,
    );
  }

  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const rootPage = {
    id: "root",
    render() {},
  };
  const app = createApp({
    platform: fake,
    root: rootPage,
    scheduler,
    now: () => clock,
  });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  const actionEvents = [];
  const page = openReconnectPage(app, "SCR12-R01", {
    onAction(event) {
      actionEvents.push(event);
    },
  });
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "SCR-12");
  assert.equal(page.getState().frameId, "SCR-12a");
  const layout = computeReconnectLayout(createTheme(), "SCR12-R01");
  const retry = layout.actions[0];
  clock += 500;
  tapLogical(
    fake,
    retry.rect.x + retry.rect.width / 2,
    retry.rect.y + retry.rect.height / 2,
  );
  scheduler.runOnce();
  assert.deepEqual(
    actionEvents.map((event) => event.actionId),
    ["retry"],
  );
  assert.equal(app.getState().errorActive, false);
  app.dispose();
});
