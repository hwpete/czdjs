import { fail, ok } from "../platform/types.ts";
import type {
  Platform,
  PlatformResult,
  PlatformSubscription,
} from "../platform/types.ts";
import {
  createCanvasSurface,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
} from "../view/canvas/viewport.ts";
import type {
  CanvasSurface,
  ViewportSnapshot,
} from "../view/canvas/viewport.ts";
import { bindUiArtContext } from "../view/ui/assets.ts";
import type { UiArtRenderer } from "../view/ui/assets.ts";
import { createErrorBoundary } from "./error-boundary.ts";
import type { AppErrorRecord, ErrorBoundary } from "./error-boundary.ts";
import {
  createInputDispatcher,
} from "./input-dispatcher.ts";
import type { InputDispatcher } from "./input-dispatcher.ts";
import {
  isDuplicateTap,
  pageTransitionDurationMs,
  resolveAppMotion,
  resolveOverlayTransitionFrame,
  resolvePageTransitionFrame,
  transitionProgress,
} from "./motion.ts";
import type {
  AppMotionOptions,
  OverlayAnimation,
  PageTransition,
  TapPoint,
  TransitionKind,
} from "./motion.ts";
import { createOverlayManager } from "./overlay-manager.ts";
import type { OverlayManager } from "./overlay-manager.ts";
import { createPageStack } from "./page-stack.ts";
import type { PageStack } from "./page-stack.ts";
import { createRenderLoop } from "./render-loop.ts";
import type { FrameScheduler, RenderLoop } from "./render-loop.ts";
import type {
  Overlay,
  Page,
  RenderContext,
  TouchInput,
} from "./types.ts";
import {
  beginPress,
  endPress,
  movePress,
  resetPressFeedback,
  setPressClock,
} from "../view/ui/press-feedback.ts";

export interface TransitionResolveContext {
  readonly action: "push" | "replace" | "pop";
  readonly fromPageId: string | null;
  readonly toPageId: string | null;
}

export type TransitionResolver = (
  context: TransitionResolveContext,
) => TransitionKind | undefined;

export interface AppShellOptions {
  readonly platform: Platform;
  readonly root?: Page;
  readonly longPressMs?: number;
  readonly moveTolerance?: number;
  readonly now?: () => number;
  readonly scheduler?: FrameScheduler;
  readonly motion?: AppMotionOptions;
  readonly transitionResolver?: TransitionResolver;
  readonly onError?: (error: AppErrorRecord) => void;
  readonly uiArt?: UiArtRenderer | null;
}

export const TRANSITION_SCRIM_COLOR = "#F3E4BD";

export interface AppStateSnapshot {
  readonly schemaVersion: 1;
  readonly booted: boolean;
  readonly disposed: boolean;
  readonly visible: boolean;
  readonly frameCount: number;
  readonly pageStack: readonly string[];
  readonly currentPageId: string | null;
  readonly overlays: readonly string[];
  readonly lastInput: TouchInput | null;
  readonly lastError: AppErrorRecord | null;
  readonly errorCount: number;
  readonly errorActive: boolean;
  readonly viewport: ViewportSnapshot | null;
  readonly transition: {
    readonly pageKind: TransitionKind;
    readonly pageActive: boolean;
    readonly pageProgress: number;
    readonly overlayAnimations: number;
  };
}

export interface AppShell {
  boot(): PlatformResult<void>;
  dispose(): void;
  pushPage(page: Page, transitionKind?: TransitionKind): void;
  replacePage(page: Page, transitionKind?: TransitionKind): void;
  popPage(transitionKind?: TransitionKind): boolean;
  openOverlay(overlay: Overlay): void;
  closeOverlay(): boolean;
  closeAllOverlays(): void;
  back(): boolean;
  clearError(): void;
  isBooted(): boolean;
  getState(): AppStateSnapshot;
}

function drawErrorFallback(
  context: RenderContext["context"],
  error: AppErrorRecord | null,
  logicalHeight: number = LOGICAL_HEIGHT,
): void {
  try {
    context.fillStyle = "#0f172a";
    context.fillRect(0, 0, LOGICAL_WIDTH, logicalHeight);
    context.fillStyle = "#f43f5e";
    context.font = "bold 46px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "top";
    context.fillText("应用发生错误", LOGICAL_WIDTH / 2, 420);
    context.fillStyle = "#fecdd3";
    context.font = "28px sans-serif";
    context.fillText("点按屏幕或返回键以恢复", LOGICAL_WIDTH / 2, 520);
    if (error) {
      context.fillStyle = "#94a3b8";
      context.font = "22px sans-serif";
      const summary = `${error.source}: ${error.message}`.slice(0, 48);
      context.fillText(summary, LOGICAL_WIDTH / 2, 600);
    }
  } catch {
    // The fallback screen is best effort; never throw from the error path.
  }
}

export function createApp(options: AppShellOptions): AppShell {
  const platform = options.platform;
  const now = options.now ?? Date.now;
  const boundary: ErrorBoundary = createErrorBoundary({
    now,
    onError: options.onError,
  });
  const stack: PageStack = createPageStack(options.root);
  const overlays: OverlayManager = createOverlayManager();
  const motion = resolveAppMotion(options.motion);
  resetPressFeedback();

  let pageTransition: PageTransition | null = null;
  const overlayAnimations = new Map<Overlay, OverlayAnimation>();
  const exitingOverlays: { readonly overlay: Overlay; readonly animation: OverlayAnimation }[] = [];
  let lastNavigationAt = Number.NEGATIVE_INFINITY;
  let navigationCount = 0;
  let guardedTap: TapPoint | null = null;
  let guardedNavigationAt = Number.NEGATIVE_INFINITY;

  let booted = false;
  let disposed = false;
  let visible = true;
  let errorActive = false;
  let frameCount = 0;
  let surface: CanvasSurface | null = null;
  let dispatcher: InputDispatcher | null = null;
  let touchSubscription: PlatformSubscription | null = null;
  let showSubscription: PlatformSubscription | null = null;
  let hideSubscription: PlatformSubscription | null = null;
  let lastInput: TouchInput | null = null;

  const clearError = (): void => {
    errorActive = false;
    boundary.clear();
  };

  const guardActivate = (source: string, action: () => void): void => {
    const result = boundary.guard(source, action);
    if (!result.ok) {
      errorActive = true;
    }
  };

  const invokePage = <T>(
    source: string,
    page: Page,
    action: (self: Page) => T,
    activate: boolean,
  ): { ok: boolean; value?: T } => {
    const result = boundary.guard(source, () => action(page));
    if (!result.ok && activate) {
      errorActive = true;
    }
    return result.ok
      ? { ok: true, value: result.value }
      : { ok: false };
  };

  const invokeOverlay = <T>(
    source: string,
    overlay: Overlay,
    action: (self: Overlay) => T,
    activate: boolean,
  ): { ok: boolean; value?: T } => {
    const result = boundary.guard(source, () => action(overlay));
    if (!result.ok && activate) {
      errorActive = true;
    }
    return result.ok
      ? { ok: true, value: result.value }
      : { ok: false };
  };

  const routeInput = (input: TouchInput): void => {
    lastInput = input;
    setPressClock(input.timestamp);
    if (input.type === "start") {
      beginPress(input.x, input.y, input.timestamp);
    } else if (input.type === "move") {
      movePress(input.x, input.y);
    } else if (input.type === "end" || input.type === "cancel") {
      endPress(input.timestamp);
    }
    if (errorActive) {
      if (
        input.type === "tap" ||
        input.type === "longPress" ||
        input.type === "start"
      ) {
        clearError();
      }
      return;
    }
    if (
      input.type === "tap" &&
      guardedTap !== null &&
      isDuplicateTap(
        guardedTap,
        input.x,
        input.y,
        input.timestamp,
        guardedNavigationAt,
        motion.duplicateTapGuardMs,
      )
    ) {
      return;
    }
    const navigationBefore = navigationCount;
    if (input.type === "tap") {
      guardedTap = null;
    }
    dispatchInput(input);
    if (
      input.type === "tap" &&
      navigationCount !== navigationBefore
    ) {
      guardedTap = Object.freeze({
        x: input.x,
        y: input.y,
        at: input.timestamp,
      });
      guardedNavigationAt = lastNavigationAt;
    }
  };

  const dispatchInput = (input: TouchInput): void => {
    const topOverlay = overlays.top();
    if (topOverlay) {
      const handler = topOverlay.onInput;
      if (handler) {
        const result = invokeOverlay(
          "overlay.input",
          topOverlay,
          (self) => handler.call(self, input),
          true,
        );
        if (!result.ok) {
          return;
        }
        if (result.value === true) {
          return;
        }
      }
      if (topOverlay.modal !== false) {
        return;
      }
    }
    const page = stack.current();
    const pageHandler = page?.onInput;
    if (page && pageHandler) {
      invokePage(
        "page.input",
        page,
        (self) => pageHandler.call(self, input),
        true,
      );
    }
  };

  const renderFrame = (at: number): void => {
    if (!surface) {
      return;
    }
    const frameAt = Math.max(at, now());
    const { context, viewport } = surface;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.fillStyle = "#020617";
    context.fillRect(0, 0, surface.canvas.width, surface.canvas.height);
    context.setTransform(
      viewport.pixelRatio * viewport.scale,
      0,
      0,
      viewport.pixelRatio * viewport.scale,
      viewport.pixelRatio * viewport.offsetX,
      viewport.pixelRatio * viewport.offsetY,
    );
    bindUiArtContext(context, options.uiArt ?? null);
    const frame: RenderContext = Object.freeze({
      context,
      viewport,
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: viewport.logicalHeight,
      now: frameAt,
      uiArt: options.uiArt ?? null,
    });
    const clip = context as {
      rect?: (x: number, y: number, width: number, height: number) => void;
      clip?: () => void;
    };
    const canClip =
      typeof clip.rect === "function" && typeof clip.clip === "function";
    if (canClip) {
      context.save();
      context.beginPath();
      clip.rect?.(0, 0, LOGICAL_WIDTH, viewport.logicalHeight);
      clip.clip?.();
    }
    const renderPageGuarded = (
      page: Page,
      offsetX: number,
      alpha: number = 1,
    ): boolean => {
      context.save();
      if (alpha !== 1) {
        context.globalAlpha = context.globalAlpha * alpha;
      }
      if (offsetX !== 0 && typeof context.translate === "function") {
        context.translate(offsetX, 0);
      }
      const result = boundary.guard("page.render", () => page.render(frame));
      context.restore();
      if (!result.ok) {
        errorActive = true;
        drawErrorFallback(context, result.error, viewport.logicalHeight);
        return false;
      }
      return true;
    };
    const renderOverlayGuarded = (
      overlay: Overlay,
      animation: OverlayAnimation | null,
    ): boolean => {
      let alpha = 1;
      let scale = 1;
      if (animation) {
        const progress = transitionProgress(
          animation.startedAt,
          animation.durationMs,
          frameAt,
        );
        if (progress < 1) {
          const style = resolveOverlayTransitionFrame(
            progress,
            motion.reducedMotion(),
            animation.phase === "enter",
          );
          alpha = style.alpha;
          scale = style.scale;
        }
      }
      context.save();
      if (alpha !== 1) {
        context.globalAlpha = context.globalAlpha * alpha;
      }
      if (
        scale !== 1 &&
        typeof context.translate === "function" &&
        typeof context.scale === "function"
      ) {
        const centerX = LOGICAL_WIDTH / 2;
        const centerY = viewport.logicalHeight / 2;
        context.translate(centerX, centerY);
        context.scale(scale, scale);
        context.translate(-centerX, -centerY);
      }
      const result = boundary.guard("overlay.render", () =>
        overlay.render(frame),
      );
      context.restore();
      if (!result.ok) {
        errorActive = true;
        drawErrorFallback(context, result.error, viewport.logicalHeight);
        return false;
      }
      return true;
    };
    const drawPaperBackdrop = (): void => {
      context.save();
      context.fillStyle = TRANSITION_SCRIM_COLOR;
      context.fillRect(0, 0, LOGICAL_WIDTH, viewport.logicalHeight);
      context.restore();
    };
    try {
      if (errorActive) {
        drawErrorFallback(context, boundary.getLastError(), viewport.logicalHeight);
        return;
      }
      const page = stack.current();
      const transition = pageTransition;
      const progress =
        transition && transition.kind !== "none"
          ? transitionProgress(
              transition.startedAt,
              transition.durationMs,
              frameAt,
            )
          : 1;
      const style = transition
        ? resolvePageTransitionFrame(
            transition.kind,
            progress,
            motion.reducedMotion(),
            LOGICAL_WIDTH,
          )
        : { style: "none" as const, offsetX: 0, pageAlpha: 1 };
      if (style.style === "slide-in") {
        if (transition?.from && transition.from !== page) {
          if (!renderPageGuarded(transition.from, 0)) {
            return;
          }
        }
        if (page && !renderPageGuarded(page, style.offsetX)) {
          return;
        }
      } else if (style.style === "slide-out") {
        if (page && !renderPageGuarded(page, 0)) {
          return;
        }
        if (transition?.from && transition.from !== page) {
          if (!renderPageGuarded(transition.from, style.offsetX)) {
            return;
          }
        }
      } else if (style.style === "fade") {
        if (transition?.from && transition.from !== page) {
          if (!renderPageGuarded(transition.from, 0, 1)) {
            return;
          }
        } else if (page) {
          drawPaperBackdrop();
        }
        if (page && !renderPageGuarded(page, 0, style.pageAlpha)) {
          return;
        }
      } else {
        if (page && !renderPageGuarded(page, 0)) {
          return;
        }
      }
      if (pageTransition === transition && progress >= 1) {
        pageTransition = null;
      }
      for (const overlay of overlays.all()) {
        if (!renderOverlayGuarded(overlay, overlayAnimations.get(overlay) ?? null)) {
          return;
        }
      }
      for (const [overlay, animation] of overlayAnimations) {
        if (
          animation.phase === "enter" &&
          transitionProgress(animation.startedAt, animation.durationMs, frameAt) >= 1
        ) {
          overlayAnimations.delete(overlay);
        }
      }
      for (let index = exitingOverlays.length - 1; index >= 0; index -= 1) {
        const entry = exitingOverlays[index];
        if (!entry) {
          continue;
        }
        if (
          transitionProgress(
            entry.animation.startedAt,
            entry.animation.durationMs,
            frameAt,
          ) >= 1
        ) {
          exitingOverlays.splice(index, 1);
          continue;
        }
        if (!renderOverlayGuarded(entry.overlay, entry.animation)) {
          return;
        }
      }
    } finally {
      if (canClip) {
        context.restore();
      }
    }
  };

  const onFrame = (deltaMs: number, at: number): void => {
    if (!booted || !surface) {
      return;
    }
    frameCount += 1;
    setPressClock(at);
    dispatcher?.tick(at);
    if (!errorActive) {
      const page = stack.current();
      const pageUpdate = page?.update;
      if (page && pageUpdate) {
        invokePage(
          "page.update",
          page,
          (self) => pageUpdate.call(self, deltaMs, at),
          true,
        );
      }
      if (!errorActive) {
        for (const overlay of overlays.all()) {
          const overlayUpdate = overlay.update;
          if (overlayUpdate) {
            invokeOverlay(
              "overlay.update",
              overlay,
              (self) => overlayUpdate.call(self, deltaMs, at),
              true,
            );
            if (errorActive) {
              break;
            }
          }
        }
      }
    }
    renderFrame(at);
  };

  const loop: RenderLoop = createRenderLoop({
    onFrame,
    scheduler: options.scheduler,
    now,
  });

  const startPageTransition = (
    from: Page | null,
    to: Page | null,
    action: "push" | "replace" | "pop",
    explicitKind?: TransitionKind,
  ): void => {
    lastNavigationAt = now();
    navigationCount += 1;
    const defaultKind =
      action === "push"
        ? motion.pushKind
        : action === "pop"
          ? motion.popKind
          : motion.replaceKind;
    const kind =
      explicitKind ??
      options.transitionResolver?.({
        action,
        fromPageId: from?.id ?? null,
        toPageId: to?.id ?? null,
      }) ??
      defaultKind;
    if (
      !motion.enabled ||
      kind === "none" ||
      from === null
    ) {
      pageTransition = null;
      return;
    }
    const durationMs = pageTransitionDurationMs(
      kind,
      motion,
      motion.reducedMotion(),
    );
    pageTransition =
      durationMs > 0
        ? Object.freeze({
            from,
            kind,
            startedAt: now(),
            durationMs,
          })
        : null;
  };

  const overlayTransitionDuration = (): number =>
    motion.enabled
      ? motion.reducedMotion()
        ? motion.reducedDurationMs
        : motion.overlayDurationMs
      : 0;

  const pushPage = (
    page: Page,
    transitionKind?: TransitionKind,
  ): void => {
    const previous = stack.current();
    if (previous) {
      invokePage("page.onPause", previous, (self) => self.onPause?.(), true);
    }
    stack.push(page);
    invokePage("page.onEnter", page, (self) => self.onEnter?.(), true);
    startPageTransition(previous, page, "push", transitionKind);
  };

  const replacePage = (
    page: Page,
    transitionKind?: TransitionKind,
  ): void => {
    const previous = stack.current();
    if (previous) {
      invokePage("page.onExit", previous, (self) => self.onExit?.(), true);
    }
    stack.replace(page);
    invokePage("page.onEnter", page, (self) => self.onEnter?.(), true);
    startPageTransition(previous, page, "replace", transitionKind);
  };

  const popPage = (transitionKind?: TransitionKind): boolean => {
    if (stack.depth() <= 1) {
      return false;
    }
    const leaving = stack.current();
    if (leaving) {
      invokePage("page.onExit", leaving, (self) => self.onExit?.(), true);
    }
    stack.pop();
    const resumed = stack.current();
    if (resumed) {
      invokePage("page.onResume", resumed, (self) => self.onResume?.(), true);
    }
    startPageTransition(leaving, resumed, "pop", transitionKind);
    return true;
  };

  const openOverlay = (overlay: Overlay): void => {
    overlays.push(overlay);
    const durationMs = overlayTransitionDuration();
    if (durationMs > 0) {
      overlayAnimations.set(
        overlay,
        Object.freeze({
          startedAt: now(),
          durationMs,
          phase: "enter" as const,
        }),
      );
    }
    for (let index = exitingOverlays.length - 1; index >= 0; index -= 1) {
      if (exitingOverlays[index]?.overlay === overlay) {
        exitingOverlays.splice(index, 1);
      }
    }
    invokeOverlay("overlay.onOpen", overlay, (self) => self.onOpen?.(), true);
  };

  const closeOverlay = (): boolean => {
    const top = overlays.pop();
    if (!top) {
      return false;
    }
    overlayAnimations.delete(top);
    const durationMs = overlayTransitionDuration();
    if (durationMs > 0) {
      exitingOverlays.push({
        overlay: top,
        animation: Object.freeze({
          startedAt: now(),
          durationMs,
          phase: "exit" as const,
        }),
      });
    }
    invokeOverlay("overlay.onClose", top, (self) => self.onClose?.(), true);
    return true;
  };

  const closeAllOverlays = (): void => {
    while (overlays.top()) {
      closeOverlay();
    }
  };

  const back = (): boolean => {
    if (errorActive) {
      clearError();
      return true;
    }
    const top = overlays.top();
    if (top) {
      const handler = top.handleBack;
      if (handler) {
        const result = invokeOverlay(
          "overlay.back",
          top,
          (self) => handler.call(self),
          true,
        );
        if (!result.ok) {
          return true;
        }
        if (result.value === true) {
          return true;
        }
      }
      if (top.dismissible !== false) {
        closeOverlay();
      }
      return true;
    }
    const page = stack.current();
    const pageBack = page?.handleBack;
    if (page && pageBack) {
      const result = invokePage(
        "page.back",
        page,
        (self) => pageBack.call(self),
        true,
      );
      if (!result.ok) {
        return true;
      }
      if (result.value === true) {
        return true;
      }
    }
    if (stack.depth() > 1) {
      popPage();
      return true;
    }
    return false;
  };

  const handleHide = (): void => {
    if (!booted || !visible) {
      return;
    }
    visible = false;
    loop.setVisible(false);
    const page = stack.current();
    if (page) {
      invokePage("page.onPause", page, (self) => self.onPause?.(), true);
    }
  };

  const handleShow = (): void => {
    if (!booted || visible) {
      return;
    }
    visible = true;
    loop.setVisible(true);
    const page = stack.current();
    if (page) {
      invokePage("page.onResume", page, (self) => self.onResume?.(), true);
    }
  };

  const boot = (): PlatformResult<void> => {
    if (disposed) {
      return fail("unavailable", "app shell has been disposed");
    }
    if (booted) {
      return ok(undefined);
    }
    const surfaceResult = createCanvasSurface(platform);
    if (!surfaceResult.ok) {
      return surfaceResult;
    }
    surface = surfaceResult.value;
    dispatcher = createInputDispatcher({
      viewport: surface.viewport,
      onInput: routeInput,
      longPressMs: options.longPressMs,
      moveTolerance: options.moveTolerance,
      now,
    });
    const touchResult = platform.input.onTouch((phase, event) => {
      dispatcher?.handleTouch(phase, event);
    });
    if (!touchResult.ok) {
      surface = null;
      dispatcher = null;
      return touchResult;
    }
    touchSubscription = touchResult.value;

    const showResult = platform.lifecycle.onShow(() => handleShow());
    if (showResult.ok) {
      showSubscription = showResult.value;
    } else {
      boundary.record("lifecycle.onShow.bind", showResult.message);
    }
    const hideResult = platform.lifecycle.onHide(() => handleHide());
    if (hideResult.ok) {
      hideSubscription = hideResult.value;
    } else {
      boundary.record("lifecycle.onHide.bind", hideResult.message);
    }

    booted = true;
    visible = true;
    const root = stack.current();
    if (root) {
      invokePage("page.onEnter", root, (self) => self.onEnter?.(), true);
    }
    loop.start();
    return ok(undefined);
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    booted = false;
    loop.dispose();
    pageTransition = null;
    overlayAnimations.clear();
    exitingOverlays.length = 0;
    resetPressFeedback();
    touchSubscription?.dispose();
    touchSubscription = null;
    showSubscription?.dispose();
    showSubscription = null;
    hideSubscription?.dispose();
    hideSubscription = null;
    dispatcher?.dispose();
    dispatcher = null;
  };

  const getState = (): AppStateSnapshot => {
    const pages = stack.pages().map((page) => page.id);
    const overlayIds = overlays.all().map((overlay) => overlay.id);
    const at = now();
    const pageProgress = pageTransition
      ? transitionProgress(
          pageTransition.startedAt,
          pageTransition.durationMs,
          at,
        )
      : 1;
    const activeOverlayAnimations =
      overlayAnimations.size + exitingOverlays.length;
    return Object.freeze({
      schemaVersion: 1 as const,
      booted,
      disposed,
      visible,
      frameCount,
      pageStack: Object.freeze(pages),
      currentPageId: stack.current()?.id ?? null,
      overlays: Object.freeze(overlayIds),
      lastInput,
      lastError: boundary.getLastError(),
      errorCount: boundary.getCount(),
      errorActive,
      viewport: surface
        ? (surface.viewport.snapshot() as ViewportSnapshot)
        : null,
      transition: Object.freeze({
        pageKind: pageTransition?.kind ?? ("none" as const),
        pageActive: pageTransition !== null && pageProgress < 1,
        pageProgress,
        overlayAnimations: activeOverlayAnimations,
      }),
    });
  };

  return {
    boot,
    dispose,
    pushPage,
    replacePage,
    popPage,
    openOverlay,
    closeOverlay,
    closeAllOverlays,
    back,
    clearError,
    isBooted() {
      return booted;
    },
    getState,
  };
}

export { createDouyinPlatform } from "../platform/douyin/index.ts";
export { createLocalPlatform } from "../platform/local/fake.ts";
export { createErrorBoundary } from "./error-boundary.ts";
export type { AppErrorRecord, ErrorBoundary, GuardResult } from "./error-boundary.ts";
export { createInputDispatcher, DEFAULT_LONG_PRESS_MS, DEFAULT_MOVE_TOLERANCE } from "./input-dispatcher.ts";
export type { InputDispatcher, InputDispatcherOptions } from "./input-dispatcher.ts";
export {
  DEFAULT_DUPLICATE_TAP_GUARD_MS,
  DEFAULT_FADE_TRANSITION_MS,
  DEFAULT_OVERLAY_TRANSITION_MS,
  DEFAULT_PAGE_TRANSITION_MS,
  DEFAULT_POP_TRANSITION_MS,
  DEFAULT_REDUCED_TRANSITION_MS,
  DUPLICATE_TAP_RADIUS,
  OVERLAY_ENTER_SCALE_FROM,
  easeOutCubic,
  isDuplicateTap,
  pageTransitionDurationMs,
  resolveAppMotion,
  resolveOverlayTransitionFrame,
  resolvePageTransitionFrame,
  transitionProgress,
} from "./motion.ts";
export type {
  AppMotionOptions,
  OverlayAnimation,
  OverlayTransitionFrame,
  PageTransition,
  PageTransitionFrame,
  ResolvedAppMotion,
  TapPoint,
  TransitionKind,
} from "./motion.ts";

export { createOverlayManager } from "./overlay-manager.ts";
export type { OverlayManager } from "./overlay-manager.ts";
export { createPageStack } from "./page-stack.ts";
export type { PageStack } from "./page-stack.ts";
export { createDefaultFrameScheduler, createRenderLoop } from "./render-loop.ts";
export type { FrameScheduler, RenderLoop, RenderLoopOptions } from "./render-loop.ts";
export type {
  Overlay,
  Page,
  RenderContext,
  TouchInput,
  TouchInputType,
} from "./types.ts";
export {
  computeViewport,
  createCanvasSurface,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
} from "../view/canvas/viewport.ts";
export type {
  CanvasSurface,
  Point,
  Viewport,
  ViewportSnapshot,
} from "../view/canvas/viewport.ts";
