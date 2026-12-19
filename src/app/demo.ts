import type { Platform } from "../platform/types.ts";
import { createApp } from "./index.ts";
import type { AppShell, AppShellOptions } from "./index.ts";
import type {
  Overlay,
  Page,
  RenderContext,
  TouchInput,
} from "./types.ts";

export interface DemoRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const DEMO_LAYOUT = Object.freeze({
  home: Object.freeze({
    detail: Object.freeze({ x: 125, y: 360, width: 500, height: 110 }),
    overlay: Object.freeze({ x: 125, y: 500, width: 500, height: 110 }),
    back: Object.freeze({ x: 125, y: 640, width: 500, height: 110 }),
  }),
  detail: Object.freeze({
    home: Object.freeze({ x: 125, y: 360, width: 500, height: 110 }),
    overlay: Object.freeze({ x: 125, y: 500, width: 500, height: 110 }),
  }),
  overlay: Object.freeze({
    card: Object.freeze({ x: 125, y: 332, width: 500, height: 600 }),
    close: Object.freeze({ x: 225, y: 760, width: 300, height: 100 }),
  }),
});

function inside(rect: DemoRect, input: TouchInput): boolean {
  return (
    input.x >= rect.x &&
    input.x <= rect.x + rect.width &&
    input.y >= rect.y &&
    input.y <= rect.y + rect.height
  );
}

function drawButton(
  frame: RenderContext,
  rect: DemoRect,
  label: string,
  color: string,
): void {
  const { context } = frame;
  context.fillStyle = "#1e293b";
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
  context.strokeStyle = color;
  context.lineWidth = 4;
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);
  context.fillStyle = "#e2e8f0";
  context.font = "bold 30px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2);
}

function drawText(
  frame: RenderContext,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: "left" | "center" | "right" = "center",
): void {
  const { context } = frame;
  context.fillStyle = color;
  context.font = `bold ${size}px sans-serif`;
  context.textAlign = align;
  context.textBaseline = "top";
  context.fillText(text, x, y);
}

function drawFrame(
  frame: RenderContext,
  title: string,
  app: AppShell | null,
  status: string,
): void {
  const state = app?.getState();
  const { context } = frame;
  context.save();
  context.fillStyle = "#0f172a";
  context.fillRect(0, 0, frame.logicalWidth, frame.logicalHeight);
  context.strokeStyle = "#334155";
  context.lineWidth = 4;
  context.strokeRect(2, 2, frame.logicalWidth - 4, frame.logicalHeight - 4);
  drawText(frame, "A-01 APP SHELL DEMO", 375, 90, 34, "#f8fafc");
  drawText(frame, title, 375, 160, 44, "#fbbf24");
  drawText(
    frame,
    `pages=${(state?.pageStack ?? []).join(" > ") || "-"}  overlays=${
      (state?.overlays ?? []).join(",") || "-"
    }`,
    375,
    240,
    24,
    "#93c5fd",
  );
  drawText(frame, status, 375, 290, 24, "#bbf7d0");
  context.restore();
}

export function createDemoApp(
  platform: Platform,
  options?: Omit<AppShellOptions, "platform" | "root">,
): AppShell {
  let app: AppShell | null = null;
  let status = "ready";

  const detail: Page = {
    id: "detail",
    onEnter() {
      status = "detail.onEnter";
    },
    render(frame) {
      drawFrame(frame, "PAGE: DETAIL", app, status);
      drawButton(frame, DEMO_LAYOUT.detail.home, "BACK TO HOME", "#38bdf8");
      drawButton(frame, DEMO_LAYOUT.detail.overlay, "OPEN OVERLAY", "#f59e0b");
    },
    onInput(input) {
      if (input.type !== "tap") {
        return false;
      }
      if (inside(DEMO_LAYOUT.detail.home, input)) {
        app?.popPage();
        return true;
      }
      if (inside(DEMO_LAYOUT.detail.overlay, input)) {
        app?.openOverlay(demoOverlay);
        return true;
      }
      return false;
    },
  };

  const demoOverlay: Overlay = {
    id: "demo-overlay",
    dismissible: true,
    modal: true,
    onOpen() {
      status = "overlay.onOpen";
    },
    onClose() {
      status = "overlay.onClose";
    },
    render(frame) {
      const { context } = frame;
      context.save();
      context.globalAlpha = 0.7;
      context.fillStyle = "#020617";
      context.fillRect(0, 0, frame.logicalWidth, frame.logicalHeight);
      context.restore();
      const card = DEMO_LAYOUT.overlay.card;
      context.fillStyle = "#1e293b";
      context.fillRect(card.x, card.y, card.width, card.height);
      context.strokeStyle = "#f59e0b";
      context.lineWidth = 4;
      context.strokeRect(card.x, card.y, card.width, card.height);
      drawText(frame, "OVERLAY", 375, card.y + 70, 40, "#f8fafc");
      drawText(frame, "generic modal demo", 375, card.y + 150, 24, "#cbd5e1");
      drawText(frame, status, 375, card.y + 210, 24, "#bbf7d0");
      drawButton(frame, DEMO_LAYOUT.overlay.close, "CLOSE", "#f43f5e");
    },
    onInput(input) {
      if (input.type !== "tap") {
        return false;
      }
      const card = DEMO_LAYOUT.overlay.card;
      if (
        inside(DEMO_LAYOUT.overlay.close, input) ||
        !inside(card, input)
      ) {
        app?.closeOverlay();
      }
      return true;
    },
  };

  const home: Page = {
    id: "home",
    onEnter() {
      status = "home.onEnter";
    },
    onResume() {
      status = "home.onResume";
    },
    render(frame) {
      drawFrame(frame, "PAGE: HOME", app, status);
      drawButton(frame, DEMO_LAYOUT.home.detail, "GO DETAIL", "#38bdf8");
      drawButton(frame, DEMO_LAYOUT.home.overlay, "OPEN OVERLAY", "#f59e0b");
      drawButton(frame, DEMO_LAYOUT.home.back, "SYSTEM BACK", "#f43f5e");
      drawText(
        frame,
        "long press anywhere for longPress input",
        375,
        840,
        22,
        "#94a3b8",
      );
      drawText(frame, status, 375, 900, 24, "#bbf7d0");
    },
    onInput(input) {
      if (input.type === "longPress") {
        status = `longPress @${Math.round(input.x)},${Math.round(input.y)}`;
        return true;
      }
      if (input.type !== "tap") {
        return false;
      }
      if (inside(DEMO_LAYOUT.home.detail, input)) {
        app?.pushPage(detail);
        return true;
      }
      if (inside(DEMO_LAYOUT.home.overlay, input)) {
        app?.openOverlay(demoOverlay);
        return true;
      }
      if (inside(DEMO_LAYOUT.home.back, input)) {
        const handled = app?.back() ?? false;
        status = handled ? "back handled" : "root back unhandled";
        return true;
      }
      return false;
    },
    handleBack() {
      status = "root back unhandled";
      return false;
    },
  };

  app = createApp({
    ...options,
    platform,
    root: home,
  });
  return app;
}

export function bootDemoApp(
  platform: Platform,
  options?: Omit<AppShellOptions, "platform" | "root">,
): AppShell {
  const app = createDemoApp(platform, options);
  const booted = app.boot();
  if (!booted.ok) {
    const host = globalThis as unknown as {
      console?: { error?: (...values: unknown[]) => void };
    };
    host.console?.error?.(
      `[CZDJS_A01] app boot degraded code=${booted.code} message=${booted.message}`,
    );
    return app;
  }
  const scope = globalThis as unknown as {
    __appShell__?: AppShell;
    __gameAutomation__?: { getState: () => unknown };
  };
  scope.__appShell__ = app;
  scope.__gameAutomation__ = {
    getState: () => app.getState(),
  };
  return app;
}
