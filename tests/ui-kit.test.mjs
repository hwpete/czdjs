import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE_TYPOGRAPHY,
  COLOR_TOKENS,
  HIGH_CONTRAST_OVERRIDES,
  LARGE_TEXT_SCALE,
  OVERLAY_MASK_ALPHA,
  TOUCH_TOKENS,
  computeNineSlice,
  computeSafeAreaInsets,
  computeToastLayout,
  computeListRowLayout,
  computeGlyphCardLayout,
  computeConfirmLayout,
  contrastRatio,
  createActionGate,
  createTheme,
  decorativeGoldRetired,
  drawButton,
  drawGlyphCard,
  drawListRow,
  drawNineSlice,
  drawTitleBar,
  getButtonHitRect,
  getButtonVisualRect,
  getSafeContentRect,
  hitTestButton,
  hitTestGlyphCard,
  hitTestListRow,
  hitTestTitleBar,
  layoutTitleBar,
  resolveButtonVisual,
  resolveGlyphCardStyle,
  resolveListRowStyle,
  token,
  createConfirmOverlay,
  createToastOverlay,
  createGalleryApp,
  bootGalleryApp,
  openConfirm,
  openToast,
} from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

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
    get pendingCount() {
      return pending.size;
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

function fillOps(ops) {
  return ops.filter(
    (entry) => entry.op === "fillRect" || entry.op === "fill" || entry.op === "arc",
  );
}

function fontSizes(ops) {
  return ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => Number.parseInt(/(\d+)px/.exec(entry.font ?? "0px")[1], 10));
}

// --- tokens & preferences -------------------------------------------------

test("design tokens match the v0.1 palette, typography, spacing and gold discipline", () => {
  assert.equal(COLOR_TOKENS["bg/base"], "#F3E4BD");
  assert.equal(COLOR_TOKENS["bg/raised"], "#E9D8B4");
  assert.equal(COLOR_TOKENS["bg/raised2"], "#DECBA4");
  assert.equal(COLOR_TOKENS["bg/selected"], "#F8EFD6");
  assert.equal(COLOR_TOKENS["line/strong"], "#8A7355");
  assert.equal(COLOR_TOKENS["line/list"], "#C4B18E");
  assert.equal(COLOR_TOKENS["action/primary"], "#8F463B");
  assert.equal(COLOR_TOKENS["decor/gold"], "#7A5A1A");
  assert.notEqual(COLOR_TOKENS["decor/gold"], "#9C7A1F");
  assert.equal(COLOR_TOKENS["sem/success"], "#2F6B4F");
  assert.equal(COLOR_TOKENS["sem/warning"], "#8A6118");
  assert.equal(COLOR_TOKENS["sem/danger"], "#8E2F27");
  assert.equal(OVERLAY_MASK_ALPHA, 0.55);

  const theme = createTheme();
  assert.deepEqual(theme.spacing, [4, 8, 12, 16, 20, 24, 32]);
  assert.equal(theme.layout.pagePadding, 16);
  assert.deepEqual(theme.radius, { panel: 4, button: 4, overlay: 6, pill: 999 });
  assert.equal(theme.stroke.l1, 1);
  assert.equal(theme.stroke.l2, 2);
  assert.equal(theme.stroke.selected, 3);
  assert.equal(theme.touch.min, 88);
  assert.equal(theme.touch.capsuleAvoid, 200);
  assert.equal(theme.layout.titleBarHeight, 88);
  assert.equal(theme.layout.titleBarHeightMain, 104);
  assert.equal(theme.layout.modalButtonHeight, 88);
  assert.equal(theme.typography.body, 28);
  assert.equal(theme.typography.caption, 22);
  assert.equal(theme.typography.micro, 20);
  assert.equal(theme.typography.glyphTroop, 42);
  assert.equal(theme.typography.glyphGeneral, 30);
  assert.equal(decorativeGoldRetired(theme), true);
  assert.equal(token(theme, "accent-soft"), "#DEC6A6");
  assert.throws(() => token(theme, "missing/token"), /unknown color token/);
});

test("accessibility hooks: large text, high contrast and reduced motion", () => {
  const base = createTheme();
  const large = createTheme({ largeText: true });
  assert.equal(large.typography.body, Math.round(28 * LARGE_TEXT_SCALE));
  assert.equal(large.typography.caption, Math.round(22 * LARGE_TEXT_SCALE));
  assert.equal(large.typography.glyphTroop, Math.round(42 * LARGE_TEXT_SCALE));
  assert.equal(large.typography.glyphGeneral, Math.round(30 * LARGE_TEXT_SCALE));
  assert.ok(large.lineHeight > base.lineHeight);
  assert.ok(Math.abs(large.lineHeight - 1.68) < 0.001);
  for (const value of [
    ...Object.values(base.typography),
    ...Object.values(large.typography),
  ]) {
    assert.ok(value >= 20, `font size ${value} must be >= 20 design px`);
  }
  assert.equal(base.preferences.largeText, false);
  assert.equal(base.preferences.highContrast, false);
  assert.equal(base.preferences.reducedMotion, false);

  const contrast = createTheme({ highContrast: true });
  assert.equal(contrast.stroke.l1, 2);
  assert.equal(contrast.stroke.l2, 3);
  assert.equal(contrast.colors["line/strong"], HIGH_CONTRAST_OVERRIDES["line/strong"]);
  assert.ok(
    contrastRatio(contrast.colors["text/primary"], contrast.colors["bg/base"]) >=
      contrastRatio(base.colors["text/primary"], base.colors["bg/base"]),
  );

  const reduced = createTheme({ reducedMotion: true });
  assert.equal(reduced.motion.page, 0);
  assert.equal(reduced.motion.press, 0);
  assert.equal(reduced.motion.glyphSelect, 0);
  assert.equal(reduced.motion.techConfirm, 0);
  assert.equal(reduced.motion.push, 0);
  assert.equal(reduced.motion.settle, 0);
  assert.equal(reduced.motion.badgeFade, 0);
  assert.equal(reduced.motion.pulse, false);
  assert.equal(reduced.motion.pressedScale, 1);
  assert.equal(reduced.timings.debounce, 200);
  assert.equal(reduced.timings.toastDefault, 1500);
  assert.ok(base.motion.page > 0);
  assert.equal(base.motion.pulse, true);
});

test("contrast helpers enforce body/large/UI thresholds on base and high-contrast themes", () => {
  for (const theme of [createTheme(), createTheme({ highContrast: true })]) {
    const bg = theme.colors["bg/base"];
    const raised = theme.colors["bg/raised"];
    assert.ok(contrastRatio(theme.colors["text/primary"], bg) >= 4.5);
    assert.ok(contrastRatio(theme.colors["text/secondary"], bg) >= 4.5);
    assert.ok(contrastRatio(theme.colors["text/on-primary"], theme.colors["action/primary"]) >= 4.5);
    assert.ok(contrastRatio(theme.colors["sem/success"], bg) >= 4.5);
    assert.ok(contrastRatio(theme.colors["sem/danger"], bg) >= 4.5);
    assert.ok(contrastRatio(theme.colors["line/strong"], raised) >= 3);
    assert.ok(contrastRatio(theme.colors["focus/ring"], bg) >= 3);
    assert.ok(contrastRatio(theme.colors["decor/gold"], raised) >= 3);
    assert.ok(contrastRatio(theme.colors["line/list"], raised) >= 1.4);
  }
});

// --- nine-slice & buttons -------------------------------------------------

test("nine-slice geometry keeps corners fixed, stretches edges/center and clamps small targets", () => {
  const cells = computeNineSlice(
    { x: 0, y: 0, width: 96, height: 96 },
    { x: 10, y: 20, width: 300, height: 100 },
    { top: 16, right: 16, bottom: 16, left: 16 },
  );
  assert.equal(cells.length, 9);
  const topLeft = cells.find((cell) => cell.row === 0 && cell.column === 0);
  assert.deepEqual(topLeft.source, { x: 0, y: 0, width: 16, height: 16 });
  assert.deepEqual(topLeft.dest, { x: 10, y: 20, width: 16, height: 16 });
  const center = cells.find((cell) => cell.row === 1 && cell.column === 1);
  assert.equal(center.dest.width, 268);
  assert.equal(center.dest.height, 68);
  assert.equal(center.source.width, 64);
  const bottomRight = cells.find((cell) => cell.row === 2 && cell.column === 2);
  assert.deepEqual(bottomRight.dest, { x: 294, y: 104, width: 16, height: 16 });

  const small = computeNineSlice(
    { x: 0, y: 0, width: 96, height: 96 },
    { x: 0, y: 0, width: 20, height: 20 },
    { top: 16, right: 16, bottom: 16, left: 16 },
  );
  for (const cell of small) {
    assert.ok(cell.dest.width >= 0);
    assert.ok(cell.dest.height >= 0);
  }
  const smallCenter = small.find((cell) => cell.row === 1 && cell.column === 1);
  assert.equal(smallCenter.dest.width, 0);
  assert.equal(smallCenter.dest.height, 0);

  const visited = [];
  drawNineSlice({}, cells, (context, cell) => {
    visited.push(cell.dest);
  });
  assert.equal(visited.length, 9);
});

test("button variants follow the three-level vermilion rule, touch sizing and states", () => {
  const theme = createTheme();
  const rect = { x: 16, y: 200, width: 231, height: 96 };
  const primary = resolveButtonVisual(theme, {
    rect,
    label: "锁定本回合",
    variant: "primary",
  });
  assert.equal(primary.fill, COLOR_TOKENS["action/primary"]);
  assert.equal(primary.textColor, COLOR_TOKENS["text/on-primary"]);
  assert.equal(primary.borderWidth, 2);
  assert.equal(primary.hitRect.width, 231);

  const secondary = resolveButtonVisual(theme, {
    rect: { x: 0, y: 0, width: 231, height: 88 },
    label: "次按钮",
    variant: "secondary",
  });
  assert.equal(secondary.fill, COLOR_TOKENS["bg/raised"]);
  assert.equal(secondary.border, COLOR_TOKENS["line/strong"]);
  assert.equal(secondary.textColor, COLOR_TOKENS["text/primary"]);

  const danger = resolveButtonVisual(theme, {
    rect: { x: 0, y: 0, width: 231, height: 88 },
    label: "危险",
    variant: "danger",
  });
  assert.equal(danger.fill, COLOR_TOKENS["bg/raised"]);
  assert.notEqual(danger.fill, COLOR_TOKENS["action/primary"]);
  assert.equal(danger.border, COLOR_TOKENS["sem/danger"]);
  assert.equal(danger.textColor, COLOR_TOKENS["sem/danger"]);
  assert.equal(danger.borderWidth, 2);

  const disabled = resolveButtonVisual(theme, {
    rect,
    label: "禁用",
    variant: "secondary",
    state: "disabled",
  });
  assert.equal(disabled.textColor, COLOR_TOKENS["text/disabled"]);
  assert.equal(disabled.border, COLOR_TOKENS["line/soft"]);

  const loading = resolveButtonVisual(theme, {
    rect,
    label: "加载",
    variant: "secondary",
    state: "loading",
  });
  assert.equal(loading.label, "处理中…");
  assert.equal(loading.showLoadingDots, true);

  const focused = resolveButtonVisual(theme, {
    rect,
    label: "焦点",
    variant: "secondary",
    state: "focused",
  });
  assert.equal(focused.showFocusRing, true);

  const pressed = resolveButtonVisual(theme, {
    rect,
    label: "按下",
    variant: "primary",
    state: "pressed",
  });
  assert.equal(pressed.scale, 0.97);
  const reducedPressed = resolveButtonVisual(
    createTheme({ reducedMotion: true }),
    {
      rect,
      label: "按下",
      variant: "primary",
      state: "pressed",
    },
  );
  assert.equal(reducedPressed.scale, 1);

  const iconRect = { x: 16, y: 16, width: 88, height: 88 };
  const icon = resolveButtonVisual(theme, {
    rect: iconRect,
    label: "置",
    variant: "icon",
  });
  assert.equal(icon.visualRect.width, 48);
  assert.equal(icon.visualRect.height, 48);
  assert.equal(icon.visualRect.x, 16 + (88 - 48) / 2);
  assert.deepEqual(getButtonVisualRect({ rect: iconRect, label: "置", variant: "icon" }), icon.visualRect);
  assert.equal(icon.hitRect.width, 88);

  const tinyHit = getButtonHitRect({ x: 10, y: 10, width: 48, height: 48 });
  assert.deepEqual(tinyHit, { x: -10, y: -10, width: 88, height: 88 });
  assert.equal(hitTestButton({ rect: { x: 0, y: 0, width: 88, height: 88 }, label: "x" }, 87, 87), true);
  assert.equal(hitTestButton({ rect: { x: 0, y: 0, width: 88, height: 88 }, label: "x" }, 89, 40), false);

  const hitA = getButtonHitRect({ x: 0, y: 0, width: 88, height: 88 });
  const hitB = getButtonHitRect({ x: 96, y: 0, width: 88, height: 88 });
  assert.ok(hitA.x + hitA.width < hitB.x);
});

test("drawButton paints nine-slice fill, border and focus ring", () => {
  const theme = createTheme();
  const recorder = createRecordingContext();
  drawButton(recorder.context, theme, {
    rect: { x: 16, y: 100, width: 231, height: 96 },
    label: "确认",
    variant: "primary",
    state: "focused",
  });
  const ops = recorder.ops;
  assert.ok(
    fillOps(ops).some(
      (entry) => entry.fillStyle === COLOR_TOKENS["action/primary"],
    ),
  );
  assert.ok(
    ops.some(
      (entry) =>
        entry.op === "fillText" &&
        entry.text === "确认" &&
        entry.fillStyle === COLOR_TOKENS["text/on-primary"],
    ),
  );
  const focusRings = ops.filter(
    (entry) =>
      entry.op === "fillRect" &&
      entry.fillStyle === COLOR_TOKENS["focus/ring"],
  );
  assert.ok(focusRings.length >= 4);
  assert.ok(ops.some((entry) => entry.op === "stroke" && entry.lineWidth === 3));

  const reducedRecorder = createRecordingContext();
  drawButton(reducedRecorder.context, createTheme({ reducedMotion: true }), {
    rect: { x: 16, y: 100, width: 231, height: 96 },
    label: "确认",
    variant: "primary",
    state: "pressed",
  });
  const pressedText = reducedRecorder.ops.find(
    (entry) => entry.op === "fillText" && entry.text === "确认",
  );
  assert.ok(pressedText);
});

// --- title bar ------------------------------------------------------------

test("title bar keeps 88px content row, capsule avoidance and non-overlapping 88px targets", () => {
  const theme = createTheme();
  const layout = layoutTitleBar(theme, {
    width: 750,
    title: "B-00 通用组件",
    hasBack: true,
    actions: [
      { id: "settings", label: "置" },
      { id: "tutorial", label: "教" },
    ],
  });
  assert.equal(layout.barHeight, 88);
  assert.equal(layout.totalHeight, 88);
  assert.equal(layout.rightLimit, 734);
  assert.deepEqual(layout.capsuleRect, { x: 734, y: 0, width: 16, height: 88 });
  assert.equal(layout.backRect.x, 8);
  assert.equal(layout.backRect.width, 88);
  assert.equal(layout.backRect.height, 88);
  assert.equal(layout.actions.length, 2);
  for (const action of layout.actions) {
    assert.equal(action.rect.width, 88);
    assert.equal(action.rect.height, 88);
    assert.ok(action.rect.x + action.rect.width <= layout.rightLimit);
  }
  assert.ok(layout.actions[0].rect.x + layout.actions[0].rect.width < layout.actions[1].rect.x);
  assert.ok(layout.backRect.x + layout.backRect.width < layout.titleRect.x);
  assert.ok(layout.titleRect.x + layout.titleRect.width <= layout.actions[0].rect.x);

  const safe = layoutTitleBar(theme, {
    width: 750,
    safeTop: 44,
    hasBack: true,
    title: "安全区",
    actions: [{ id: "settings", label: "置" }],
  });
  assert.equal(safe.contentTop, 44);
  assert.equal(safe.totalHeight, 132);
  assert.equal(safe.backRect.y, 44);
  assert.equal(safe.actions[0].rect.y, 44);
  assert.equal(safe.capsuleRect.y, 44);

  const backHit = hitTestTitleBar(layout, 50, 40);
  assert.equal(backHit.kind, "back");
  const actionHit = hitTestTitleBar(layout, layout.actions[1].rect.x + 10, 40);
  assert.equal(actionHit.id, "tutorial");
  assert.equal(hitTestTitleBar(layout, 300, 40), null);
  assert.equal(hitTestTitleBar(layout, 642, 40), null);

  const recorder = createRecordingContext();
  drawTitleBar(recorder.context, theme, {
    width: 750,
    title: "B-00 通用组件",
    hasBack: true,
    actions: [
      { id: "settings", label: "置" },
      { id: "tutorial", label: "教" },
    ],
    showCapsuleReserved: true,
  });
  const texts = recorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.ok(texts.includes("B-00 通用组件"));
  assert.ok(texts.includes("‹"));
  assert.ok(texts.includes("置"));
  assert.ok(texts.includes("教"));
});

// --- modal / confirm ------------------------------------------------------

test("confirm modal layout uses 88px buttons and the danger tone is outline-only", () => {
  const theme = createTheme();
  const layout = computeConfirmLayout(theme, {
    title: "退出当前对局？",
    message: "掉局不掉碎片、不清养成。",
    tone: "danger",
  });
  assert.ok(layout.cardRect.x >= 0);
  assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
  assert.ok(layout.cardRect.y >= 0);
  assert.ok(layout.cardRect.y + layout.cardRect.height <= LOGICAL_HEIGHT);
  assert.equal(layout.cancelRect.height, 88);
  assert.equal(layout.confirmRect.height, 88);
  assert.ok(layout.cancelRect.width >= 88);
  assert.ok(layout.confirmRect.width >= 88);
  assert.ok(layout.messageLines.length >= 1);
  assert.ok(layout.messageLines.length <= 4);
  const dangerVisual = resolveButtonVisual(theme, {
    rect: layout.confirmRect,
    label: "确认",
    variant: "danger",
  });
  assert.notEqual(dangerVisual.fill, COLOR_TOKENS["action/primary"]);
  assert.equal(dangerVisual.border, COLOR_TOKENS["sem/danger"]);

  const overlay = createConfirmOverlay(theme, {
    title: "退出当前对局？",
    message: "掉局不掉碎片、不清养成。",
    tone: "danger",
  });
  assert.equal(overlay.modal, true);
  assert.equal(overlay.dismissible, true);
  assert.equal(overlay.isSettled(), false);
  const recorder = createRecordingContext();
  overlay.render({
    context: recorder.context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  assert.ok(
    recorder.ops.some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["bg/overlay"] &&
        Math.abs(entry.globalAlpha - OVERLAY_MASK_ALPHA) < 0.001,
    ),
  );
  const texts = recorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.ok(texts.includes("退出当前对局？"));
  assert.ok(texts.includes("取消"));
  assert.ok(texts.includes("确认"));
  assert.ok(texts.includes("掉局不掉碎片、不清养成。"));
});

test("openConfirm settles once, closes on confirm/cancel/back and blocks when non-dismissible", () => {
  const theme = createTheme();
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let confirms = 0;
  let cancels = 0;
  let dismisses = 0;
  const app = createGalleryApp(fake, { scheduler });
  app.boot();
  scheduler.runOnce();

  const danger = openConfirm(app, theme, {
    title: "退出当前对局？",
    message: "掉局不掉碎片、不清养成。",
    tone: "danger",
    onConfirm() {
      confirms += 1;
    },
    onCancel() {
      cancels += 1;
    },
  });
  assert.deepEqual(app.getState().overlays, [danger.id]);
  const cancelX = danger.layout.cancelRect.x + danger.layout.cancelRect.width / 2;
  const cancelY = danger.layout.cancelRect.y + danger.layout.cancelRect.height / 2;
  tapLogical(fake, cancelX, cancelY);
  assert.equal(cancels, 1);
  assert.equal(confirms, 0);
  assert.deepEqual(app.getState().overlays, []);

  const second = openConfirm(app, theme, {
    title: "确认操作？",
    message: "该操作将立即生效，是否继续？",
    onConfirm() {
      confirms += 1;
    },
    onCancel() {
      cancels += 1;
    },
  });
  const confirmX = second.layout.confirmRect.x + second.layout.confirmRect.width / 2;
  const confirmY = second.layout.confirmRect.y + second.layout.confirmRect.height / 2;
  tapLogical(fake, confirmX, confirmY);
  assert.equal(confirms, 1);
  assert.equal(cancels, 1);
  assert.deepEqual(app.getState().overlays, []);

  const third = openConfirm(app, theme, {
    title: "确认操作？",
    message: "该操作将立即生效，是否继续？",
    onConfirm() {
      confirms += 1;
    },
    onCancel() {
      cancels += 1;
    },
  });
  assert.equal(app.back(), true);
  assert.equal(cancels, 2);
  assert.deepEqual(app.getState().overlays, []);
  assert.equal(third.isSettled(), true);

  const locked = openConfirm(app, theme, {
    title: "不可关闭",
    message: "必须做出选择",
    dismissible: false,
    onConfirm() {
      confirms += 1;
    },
    onCancel() {
      cancels += 1;
    },
    onDismiss() {
      dismisses += 1;
    },
  });
  const before = { confirms, cancels };
  assert.equal(app.back(), true);
  assert.deepEqual(app.getState().overlays, [locked.id]);
  tapLogical(fake, 4, 4);
  assert.deepEqual(app.getState().overlays, [locked.id]);
  assert.deepEqual({ confirms, cancels }, before);
  tapLogical(
    fake,
    locked.layout.confirmRect.x + locked.layout.confirmRect.width / 2,
    locked.layout.confirmRect.y + locked.layout.confirmRect.height / 2,
  );
  assert.equal(confirms, before.confirms + 1);
  assert.equal(locked.isSettled(), true);

  const dismissed = createConfirmOverlay(theme, {
    title: "外部关闭",
    message: "返回键或点击外部关闭",
    onDismiss() {
      dismisses += 1;
    },
  });
  dismissed.onClose();
  dismissed.onClose();
  assert.equal(dismisses, 1);
  app.dispose();
});

// --- toast / OVL-03 -------------------------------------------------------

test("toast OVL-03 wraps to two lines and auto-dismisses every tone in 1.5s", () => {
  const theme = createTheme();
  const layout = computeToastLayout(theme, {
    tone: "failure",
    title: "操作失败",
    message: "金币不足，还差 2 金；请先屯田或等待下一回合获得金币后再试。",
    targetRect: { x: 16, y: 200, width: 231, height: 96 },
  });
  assert.ok(layout.cardRect.x >= 0);
  assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
  assert.ok(layout.messageLines.length <= 2);
  assert.ok(layout.messageLines.length >= 1);
  assert.equal(layout.toneColor, COLOR_TOKENS["sem/danger"]);

  const success = createToastOverlay(theme, {
    tone: "success",
    title: "已保存",
    message: "阵容已保存",
  });
  assert.equal(success.modal, false);
  assert.equal(success.getState().durationMs, 1500);
  assert.equal(success.getState().dismissed, false);
  success.update(1400);
  assert.equal(success.isDismissed(), false);
  assert.equal(success.getState().remainingMs, 100);
  success.update(100);
  assert.equal(success.isDismissed(), true);
  success.update(100);
  assert.equal(success.getState().elapsedMs, 1500);

  const failure = createToastOverlay(theme, {
    tone: "failure",
    title: "操作失败",
    message: "金币不足，还差 2 金",
    targetRect: { x: 16, y: 200, width: 231, height: 96 },
  });
  assert.equal(failure.getState().durationMs, 1500);
  failure.update(1400);
  assert.equal(failure.isDismissed(), false);
  failure.update(100);
  assert.equal(failure.isDismissed(), true);

  // Explicit durationMs: 0 remains the only persistent mode when a caller asks for it.
  const persistent = createToastOverlay(theme, {
    tone: "failure",
    title: "操作失败",
    message: "金币不足，还差 2 金",
    durationMs: 0,
  });
  assert.equal(persistent.getState().durationMs, 0);
  persistent.update(60000);
  assert.equal(persistent.isDismissed(), false);
  persistent.dismiss();
  assert.equal(persistent.isDismissed(), true);
  persistent.dismiss();
  assert.equal(persistent.getState().dismissed, true);

  const recorder = createRecordingContext();
  const failureWithTarget = createToastOverlay(theme, {
    tone: "failure",
    title: "操作失败",
    message: "金币不足，还差 2 金",
    targetRect: { x: 16, y: 200, width: 231, height: 96 },
  });
  failureWithTarget.render({
    context: recorder.context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  const texts = recorder.ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => entry.text);
  assert.ok(texts.includes("操作失败"));
  assert.ok(texts.some((text) => text.includes("金币不足")));
  assert.ok(
    fillOps(recorder.ops).some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["sem/danger"] &&
        entry.args[2] === 8,
    ),
  );
  assert.ok(
    recorder.ops.some(
      (entry) =>
        entry.op === "fillRect" && entry.fillStyle === COLOR_TOKENS["sem/danger"],
    ),
  );
});

test("openToast is non-blocking and auto-dismisses via render loop for every tone", () => {
  const theme = createTheme();
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createGalleryApp(fake, { scheduler, now: () => clock });
  app.boot();
  scheduler.runOnce();

  const toast = openToast(app, theme, {
    id: "toast",
    tone: "success",
    title: "已保存",
    message: "阵容已保存",
  });
  assert.deepEqual(app.getState().overlays, ["toast"]);
  const stateBefore = app.getGalleryState();

  // Non-modal: a tap still reaches the page below the toast.
  tapLogical(fake, 131.5, 254);
  assert.equal(app.getGalleryState().preferences.largeText, true);
  assert.equal(stateBefore.preferences.largeText, false);

  for (let index = 0; index < 15; index += 1) {
    clock += 100;
    scheduler.runOnce();
  }
  assert.equal(toast.isDismissed(), true);
  assert.ok(!app.getState().overlays.includes("toast"));

  const failure = openToast(app, theme, {
    id: "toast",
    tone: "failure",
    title: "操作失败",
    message: "金币不足，还差 2 金",
    targetRect: { x: 16, y: 200, width: 231, height: 96 },
  });
  for (let index = 0; index < 20; index += 1) {
    clock += 100;
    scheduler.runOnce();
  }
  assert.equal(failure.isDismissed(), true);
  assert.deepEqual(app.getState().overlays, []);
  app.dispose();
});

// --- list row -------------------------------------------------------------

test("list row uses no outer border, 1px line/list separator and 6px selected bar", () => {
  const theme = createTheme();
  const rect = { x: 16, y: 100, width: 718, height: 108 };
  const selectedStyle = resolveListRowStyle(theme, { title: "关羽", selected: true });
  assert.equal(selectedStyle.background, COLOR_TOKENS["accent-soft"]);
  assert.equal(selectedStyle.selectedBar, COLOR_TOKENS["action/primary"]);
  assert.equal(selectedStyle.selectedBarWidth, 6);
  assert.equal(selectedStyle.separatorColor, COLOR_TOKENS["line/list"]);
  assert.equal(selectedStyle.separatorHeight, 1);
  assert.equal(selectedStyle.outlined, false);

  const unselected = resolveListRowStyle(theme, { title: "张飞" });
  assert.equal(unselected.background, COLOR_TOKENS["bg/raised"]);
  assert.equal(unselected.selectedBar, null);

  const disabled = resolveListRowStyle(theme, { title: "张飞", disabled: true });
  assert.equal(disabled.titleColor, COLOR_TOKENS["text/disabled"]);

  const layout = computeListRowLayout(theme, rect, {
    title: "关羽",
    subtitle: "蜀 · 骑兵",
    leading: "avatar",
    leadingText: "关",
    trailingText: "已选",
    selected: true,
  });
  assert.equal(layout.leadingRect.width, 84);
  assert.equal(layout.selectedBarRect.width, 6);
  assert.equal(layout.selectedBarRect.height, 108);
  assert.equal(layout.separatorRect.height, 1);
  assert.equal(layout.separatorRect.width, 718);
  assert.equal(hitTestListRow(rect, 30, 120), true);
  assert.equal(hitTestListRow(rect, 10, 120), false);

  const recorder = createRecordingContext();
  drawListRow(recorder.context, theme, rect, {
    title: "关羽",
    subtitle: "蜀 · 骑兵",
    leading: "avatar",
    leadingText: "关",
    trailingText: "已选",
    selected: true,
  });
  const ops = recorder.ops;
  assert.ok(
    fillOps(ops).some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["accent-soft"] &&
        entry.args[2] === 718,
    ),
  );
  assert.ok(
    fillOps(ops).some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["action/primary"] &&
        entry.args[2] === 6,
    ),
  );
  assert.ok(
    fillOps(ops).some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["line/list"] &&
        entry.args[3] === 1,
    ),
  );
  assert.ok(
    !ops.some(
      (entry) =>
        entry.op === "fillRect" &&
        entry.fillStyle === COLOR_TOKENS["line/strong"] &&
        entry.args[2] >= 718,
    ),
  );

  const fragmentRecorder = createRecordingContext();
  drawListRow(fragmentRecorder.context, theme, rect, {
    title: "张飞",
    leading: "fragment",
    leadingText: "飞",
    disabled: true,
  });
  assert.ok(
    fragmentRecorder.ops.some(
      (entry) => entry.op === "fillRect" && entry.fillStyle === COLOR_TOKENS["line/strong"],
    ),
  );
});

// --- glyph card -----------------------------------------------------------

test("glyph card frame follows type bar, selected/dashed states and green progress", () => {
  const theme = createTheme();
  const normal = resolveGlyphCardStyle(theme, "troop", "normal");
  assert.equal(normal.borderColor, COLOR_TOKENS["line/strong"]);
  assert.equal(normal.borderWidth, 2);
  assert.equal(normal.fill, COLOR_TOKENS["bg/raised2"]);
  assert.equal(normal.glyphSize, 42);
  assert.equal(normal.typeBarColor, COLOR_TOKENS["bar/bronze"]);
  assert.equal(normal.typeBarHeight, 4);
  assert.equal(normal.progressColor, COLOR_TOKENS["sem/success"]);
  assert.equal(normal.usesDecorGold, false);

  const general = resolveGlyphCardStyle(theme, "general", "normal");
  assert.equal(general.glyphSize, 30);
  assert.equal(general.typeBarColor, COLOR_TOKENS["bar/general"]);
  assert.equal(general.typeBarColor, COLOR_TOKENS["action/primary"]);

  const farmer = resolveGlyphCardStyle(theme, "farmer", "normal");
  assert.equal(farmer.typeBarColor, COLOR_TOKENS["bar/farmer"]);
  assert.equal(farmer.typeBarColor, COLOR_TOKENS["sem/success"]);

  const selected = resolveGlyphCardStyle(theme, "troop", "selected");
  assert.equal(selected.borderColor, COLOR_TOKENS["action/primary"]);
  assert.equal(selected.borderWidth, 3);

  const disabled = resolveGlyphCardStyle(theme, "troop", "disabled");
  assert.equal(disabled.borderColor, COLOR_TOKENS["line/soft"]);
  assert.equal(disabled.textColor, COLOR_TOKENS["text/disabled"]);

  const empty = resolveGlyphCardStyle(theme, "troop", "empty");
  assert.equal(empty.dashed, true);
  const swapping = resolveGlyphCardStyle(theme, "troop", "swapping");
  assert.equal(swapping.dashed, true);

  const large = createTheme({ largeText: true });
  assert.equal(resolveGlyphCardStyle(large, "troop").glyphSize, 53);
  assert.equal(resolveGlyphCardStyle(large, "general").glyphSize, 38);

  const rect = { x: 16, y: 100, width: 106, height: 106 };
  const layout = computeGlyphCardLayout(theme, rect, {
    kind: "general",
    state: "normal",
    glyph: "关羽",
    stateText: "已合成",
    progress: 0.5,
  });
  assert.equal(layout.typeBarRect.y, rect.y + 106 - 4 - 1);
  assert.equal(layout.typeBarRect.height, 4);
  assert.equal(layout.progressFillRect.width, layout.progressTrackRect.width * 0.5);
  assert.equal(hitTestGlyphCard(rect, 20, 120), true);
  assert.equal(hitTestGlyphCard(rect, 10, 120), false);

  const recorder = createRecordingContext();
  drawGlyphCard(recorder.context, theme, rect, {
    kind: "general",
    state: "selected",
    glyph: "关羽",
    stateText: "已合成",
    progress: 1,
  });
  const ops = recorder.ops;
  assert.ok(fillOps(ops).some((entry) => entry.fillStyle === COLOR_TOKENS["bar/general"]));
  assert.ok(fillOps(ops).some((entry) => entry.fillStyle === COLOR_TOKENS["sem/success"]));
  assert.ok(ops.some((entry) => entry.op === "stroke" && entry.lineWidth === 3 && entry.strokeStyle === COLOR_TOKENS["action/primary"]));
  assert.ok(
    ops
      .filter((entry) => entry.op === "fillText")
      .some((entry) => entry.text === "关羽"),
  );
  for (const entry of ops) {
    assert.notEqual(entry.fillStyle, "#9C7A1F");
    assert.notEqual(entry.strokeStyle, "#9C7A1F");
  }
});

// --- safe area ------------------------------------------------------------

test("safe area baseline 750x1334 maps to zero insets and notch/landscape insets convert to logical px", () => {
  const baselineViewport = computeViewport({
    screenWidth: 375,
    screenHeight: 667,
    pixelRatio: 2,
    safeArea: { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 },
  });
  const baseline = computeSafeAreaInsets(
    {
      safeArea: { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 },
    },
    baselineViewport,
  );
  assert.deepEqual(baseline, {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    contentWidth: 750,
    contentHeight: 1334,
    logicalHeight: 1334,
    topStart: 88,
    bottomSafe: 32,
  });
  assert.deepEqual(getSafeContentRect(baseline), {
    x: 0,
    y: 0,
    width: 750,
    height: 1334,
  });

  const viewport = computeViewport({
    screenWidth: 375,
    screenHeight: 812,
    pixelRatio: 2,
  });
  assert.equal(viewport.scale, 0.5);
  assert.equal(viewport.offsetY, 0);
  assert.equal(viewport.logicalHeight, 1624);
  const notch = computeSafeAreaInsets(
    {
      safeArea: {
        left: 0,
        top: 122.5,
        right: 375,
        bottom: 778,
        width: 375,
        height: 655.5,
      },
    },
    viewport,
  );
  assert.equal(notch.top, 245);
  assert.equal(notch.bottom, 68);
  assert.equal(notch.left, 0);
  assert.equal(notch.right, 0);
  assert.equal(notch.contentHeight, 1311);

  const landscapeViewport = computeViewport({
    windowWidth: 667,
    windowHeight: 375,
    screenWidth: 667,
    screenHeight: 375,
    pixelRatio: 2,
  });
  const landscape = computeSafeAreaInsets(
    {
      safeArea: {
        left: 250,
        top: 0,
        right: 410,
        bottom: 375,
        width: 160,
        height: 375,
      },
    },
    landscapeViewport,
  );
  assert.ok(landscape.left > 0);
  assert.ok(landscape.right > 0);
  assert.ok(landscape.left + landscape.right <= 750);
  assert.equal(landscape.top, 0);
  assert.equal(landscape.bottom, 0);

  const noSafeArea = computeSafeAreaInsets(undefined, baselineViewport);
  assert.equal(noSafeArea.top, 0);
  assert.equal(noSafeArea.contentWidth, 750);
});

test("capsule layout converts to logical px and only avoids the top bar when it overlaps", async () => {
  const { getCapsuleAwareContentRight } = await import(
    "../src/view/ui/safe-area.ts"
  );
  const viewport = computeViewport({
    screenWidth: 375,
    screenHeight: 667,
    pixelRatio: 2,
  });
  const insets = computeSafeAreaInsets(
    {
      capsule: {
        left: 300,
        right: 340,
        top: 20,
        bottom: 50,
        width: 40,
        height: 30,
      },
    },
    viewport,
  );
  assert.deepEqual(insets.capsule, {
    x: 600,
    y: 40,
    width: 80,
    height: 60,
    right: 680,
    bottom: 100,
  });
  // Capsule overlaps 0..88 top bar: keep an 8px gap left of capsule.
  assert.equal(
    getCapsuleAwareContentRight(insets.capsule, 0, 88),
    592,
  );
  // Capsule is below the top bar: use normal right margin.
  assert.equal(
    getCapsuleAwareContentRight(insets.capsule, 120, 208),
    734,
  );
  // Fullscreen portrait extends under the capsule; overlap keeps an 8px gap.
  const fullscreen = computeViewport({
    screenWidth: 375,
    screenHeight: 812,
    pixelRatio: 2,
  });
  const android = computeSafeAreaInsets(
    {
      capsule: {
        left: 300,
        right: 340,
        top: 20,
        bottom: 50,
        width: 40,
        height: 30,
      },
    },
    fullscreen,
  );
  assert.equal(android.capsule.y, 40);
  assert.equal(
    getCapsuleAwareContentRight(android.capsule, 0, 88),
    592,
  );
});

test("measured Android capsule 400x890 px=3 sits inside the fullscreen top bar and avoids it", async () => {
  const { getCapsuleAwareContentRight } = await import(
    "../src/view/ui/safe-area.ts"
  );
  const viewport = computeViewport({
    screenWidth: 400,
    screenHeight: 890,
    pixelRatio: 3,
  });
  assert.equal(viewport.logicalHeight, 1668.75);
  assert.equal(viewport.offsetY, 0);
  const insets = computeSafeAreaInsets(
    {
      capsule: {
        left: 312.8,
        right: 392,
        top: 10,
        bottom: 42,
        width: 79.2,
        height: 32,
      },
    },
    viewport,
  );
  assert.ok(Math.abs(insets.capsule.x - 586.5) < 0.05);
  assert.ok(Math.abs(insets.capsule.y - 18.75) < 0.05);
  assert.ok(Math.abs(insets.capsule.right - 735) < 0.05);
  assert.ok(Math.abs(insets.capsule.bottom - 78.75) < 0.05);
  assert.equal(getCapsuleAwareContentRight(insets.capsule, 0, 88), 579);
});

// --- action gate (200ms debounce / swipe lock) ----------------------------

test("action gate enforces 200ms duplicate suppression and post-swipe lock", () => {
  let clock = 1000;
  const gate = createActionGate({ now: () => clock });
  const first = gate.tryBegin("primary");
  assert.equal(first.allowed, true);
  assert.equal(first.reason, "started");
  assert.equal(gate.isProcessing(), true);
  const duplicate = gate.tryBegin("primary");
  assert.equal(duplicate.allowed, false);
  assert.equal(duplicate.reason, "duplicate");
  clock = 1199;
  assert.equal(gate.isProcessing(), true);
  assert.equal(gate.tryBegin("primary").allowed, false);
  clock = 1200;
  assert.equal(gate.isProcessing(), false);
  assert.equal(gate.tryBegin("primary").allowed, true);

  clock = 2000;
  gate.noteSwipeEnd();
  assert.equal(gate.isSwipeLocked(), true);
  const locked = gate.tryBegin("resource");
  assert.equal(locked.allowed, false);
  assert.equal(locked.reason, "swipe_locked");
  clock = 2199;
  assert.equal(gate.tryBegin("resource").allowed, false);
  clock = 2200;
  assert.equal(gate.isSwipeLocked(), false);
  assert.equal(gate.tryBegin("resource").allowed, true);
  gate.reset();
  assert.equal(gate.isProcessing(), false);
  assert.equal(gate.isSwipeLocked(), false);
});

// --- gallery interactions -------------------------------------------------

test("gallery renders components and drives preferences, modal, toast and debounce", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  let clock = 0;
  const app = createGalleryApp(fake, { scheduler, now: () => clock });
  assert.equal(app.boot().ok, true);
  scheduler.runOnce();
  assert.equal(app.getState().currentPageId, "gallery");
  assert.equal(app.getState().errorActive, false);
  let state = app.getGalleryState();
  assert.equal(state.bodyFontSize, 28);
  assert.deepEqual(state.preferences, {
    largeText: false,
    highContrast: false,
    reducedMotion: false,
  });

  // Preference toggles at y=144 -> x centers 131.5 / 374.5 / 617.5
  tapLogical(fake, 131.5, 254);
  state = app.getGalleryState();
  assert.equal(state.preferences.largeText, true);
  assert.equal(state.bodyFontSize, 35);
  assert.equal(state.lastAction, "大字：开");
  tapLogical(fake, 374.5, 254);
  state = app.getGalleryState();
  assert.equal(state.preferences.highContrast, true);
  tapLogical(fake, 617.5, 254);
  state = app.getGalleryState();
  assert.equal(state.preferences.reducedMotion, true);
  assert.equal(state.reducedMotion, true);
  scheduler.runOnce();
  assert.equal(app.getState().errorActive, false);

  // Turn preferences back off to keep expected layout coordinates stable.
  tapLogical(fake, 131.5, 254);
  tapLogical(fake, 374.5, 254);
  tapLogical(fake, 617.5, 254);
  assert.deepEqual(app.getGalleryState().preferences, {
    largeText: false,
    highContrast: false,
    reducedMotion: false,
  });

  // Title bar: back and actions
  tapLogical(fake, 52, 132);
  assert.equal(app.getGalleryState().lastAction, "顶栏返回（根页未消费）");
  tapLogical(fake, 594, 132);
  assert.equal(app.getGalleryState().lastAction, "顶栏：设置");
  tapLogical(fake, 690, 132);
  assert.equal(app.getGalleryState().lastAction, "顶栏：教程");

  // Primary button: 200ms debounce + success toast auto-dismiss
  clock = 1000;
  tapLogical(fake, 131.5, 384);
  state = app.getGalleryState();
  assert.equal(state.lastAction, "提示：已触发");
  assert.equal(state.toastVisible, true);
  assert.equal(state.toastTone, "success");
  assert.equal(state.gateProcessing, true);
  tapLogical(fake, 131.5, 384);
  assert.equal(app.getGalleryState().lastAction, "主按钮：200ms 去重");
  clock = 1200;
  tapLogical(fake, 131.5, 384);
  assert.equal(app.getGalleryState().lastAction, "提示：已触发");

  // Toast is non-modal: secondary button still receives taps while toast shows.
  tapLogical(fake, 374.5, 384);
  assert.equal(app.getGalleryState().lastAction, "按下：次按钮");
  assert.equal(app.getGalleryState().toastVisible, true);
  for (let index = 0; index < 15; index += 1) {
    clock += 100;
    scheduler.runOnce();
  }
  assert.equal(app.getGalleryState().toastVisible, false);

  // Danger button opens danger confirm; cancel closes; confirm closes.
  tapLogical(fake, 617.5, 384);
  assert.equal(app.getState().overlays.length, 1);
  const dangerLayout = computeConfirmLayout(createTheme(), {
    title: "退出当前对局？",
    message: "掉局不掉碎片、不清养成。",
    tone: "danger",
  });
  tapLogical(
    fake,
    dangerLayout.cancelRect.x + dangerLayout.cancelRect.width / 2,
    dangerLayout.cancelRect.y + dangerLayout.cancelRect.height / 2,
  );
  state = app.getGalleryState();
  assert.equal(state.confirmResult, "取消");
  assert.equal(state.cancelCalls, 1);
  assert.equal(app.getState().overlays.length, 0);

  tapLogical(fake, 191, 1038);
  const dangerLayout2 = computeConfirmLayout(createTheme(), {
    title: "退出当前对局？",
    message: "掉局不掉碎片、不清养成。",
    tone: "danger",
  });
  tapLogical(
    fake,
    dangerLayout2.confirmRect.x + dangerLayout2.confirmRect.width / 2,
    dangerLayout2.confirmRect.y + dangerLayout2.confirmRect.height / 2,
  );
  state = app.getGalleryState();
  assert.equal(state.confirmResult, "确认");
  assert.equal(state.confirmCalls, 1);

  // Generic confirm default action is confirm.
  tapLogical(fake, 559, 1038);
  const defaultLayout = computeConfirmLayout(createTheme(), {
    title: "确认操作？",
    message: "该操作将立即生效，是否继续？",
    tone: "default",
  });
  tapLogical(
    fake,
    defaultLayout.cancelRect.x + defaultLayout.cancelRect.width / 2,
    defaultLayout.cancelRect.y + defaultLayout.cancelRect.height / 2,
  );
  assert.equal(app.getGalleryState().confirmResult, "取消");
  assert.equal(app.getGalleryState().cancelCalls, 2);

  // Disabled button shows failure toast with target highlight and auto-dismisses.
  tapLogical(fake, 283, 514);
  state = app.getGalleryState();
  assert.equal(state.lastAction, "提示：操作失败");
  assert.equal(state.toastTone, "failure");
  assert.equal(state.toastVisible, true);
  for (let index = 0; index < 20; index += 1) {
    clock += 100;
    scheduler.runOnce();
  }
  assert.equal(app.getGalleryState().toastVisible, false);

  // A new success toast shows normally after the failure auto-dismissed.
  tapLogical(fake, 191, 1134);
  state = app.getGalleryState();
  assert.equal(state.toastTone, "success");
  assert.equal(state.toastVisible, true);

  // List row selection and disabled row reason.
  tapLogical(fake, 300, 650);
  assert.equal(app.getGalleryState().selectedRow, 0);
  assert.equal(app.getGalleryState().lastAction, "列表行：关羽");
  tapLogical(fake, 300, 758);
  state = app.getGalleryState();
  assert.equal(state.lastAction, "提示：未解锁");
  assert.equal(state.selectedRow, 0);

  // Glyph card selection and disabled/failure tap.
  tapLogical(fake, 69, 903);
  assert.equal(app.getGalleryState().selectedGlyph, 0);
  tapLogical(fake, 541, 903);
  assert.equal(app.getGalleryState().selectedGlyph, 4);
  tapLogical(fake, 423, 903);
  state = app.getGalleryState();
  assert.equal(state.lastAction, "提示：操作失败");
  assert.equal(state.selectedGlyph, 4);

  // Root back closes the dismissible toast first, then reaches page.handleBack.
  assert.equal(app.back(), true);
  assert.equal(app.getGalleryState().toastVisible, false);
  assert.equal(app.back(), false);
  assert.equal(app.getGalleryState().lastAction, "返回键：根页未消费");
  assert.equal(app.getState().currentPageId, "gallery");
  app.dispose();
});

test("bootGalleryApp exposes the gallery probe and builds through the app shell", () => {
  const fake = createLocalPlatform();
  const scheduler = createManualScheduler();
  const app = bootGalleryApp(fake, { scheduler });
  assert.equal(app.getState().errorActive, false);
  const scope = globalThis;
  assert.equal(scope.__galleryApp__, app);
  assert.equal(typeof scope.__gameAutomation__.getState, "function");
  const probe = scope.__gameAutomation__.getState();
  assert.equal(probe.bodyFontSize, 28);
  assert.equal(probe.preferences.largeText, false);
  delete scope.__galleryApp__;
  delete scope.__gameAutomation__;
  app.dispose();
});

test("touch and edge hooks meet 88px minimum and 40-48px gesture inset", () => {
  assert.ok(TOUCH_TOKENS.min >= 88);
  assert.ok(TOUCH_TOKENS.edgeGestureInset >= 40);
  assert.ok(TOUCH_TOKENS.edgeGestureInset <= 48);
  assert.ok(TOUCH_TOKENS.iconGap >= 40);
  const hit = getButtonHitRect({ x: 0, y: 0, width: 48, height: 48 });
  assert.ok(hit.width >= 88 && hit.height >= 88);
});
