export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(id: number): void;
}

interface FrameGlobal {
  requestAnimationFrame?: (callback: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  setTimeout?: (callback: () => void, delayMs: number) => number;
  clearTimeout?: (id: number) => void;
}

export function createDefaultFrameScheduler(
  scope: unknown = globalThis,
): FrameScheduler {
  const host = scope as FrameGlobal;
  if (typeof host.requestAnimationFrame === "function") {
    const request = host.requestAnimationFrame.bind(host);
    const cancel = host.cancelAnimationFrame?.bind(host);
    return {
      request(callback) {
        return request(callback);
      },
      cancel(id) {
        if (cancel) {
          cancel(id);
        }
      },
    };
  }
  if (typeof host.setTimeout === "function") {
    const setTimer = host.setTimeout.bind(host);
    const clearTimer = host.clearTimeout?.bind(host);
    return {
      request(callback) {
        return setTimer(callback, 16);
      },
      cancel(id) {
        if (clearTimer) {
          clearTimer(id);
        }
      },
    };
  }
  return {
    request() {
      throw new Error("no frame scheduler available on this host");
    },
    cancel() {},
  };
}

export interface RenderLoopOptions {
  readonly onFrame: (deltaMs: number, now: number) => void;
  readonly scheduler?: FrameScheduler;
  readonly now?: () => number;
  readonly maxDeltaMs?: number;
}

export interface RenderLoop {
  start(): void;
  stop(): void;
  setVisible(visible: boolean): void;
  isRunning(): boolean;
  isScheduled(): boolean;
  isVisible(): boolean;
  frameCount(): number;
  dispose(): void;
}

export function createRenderLoop(options: RenderLoopOptions): RenderLoop {
  const scheduler = options.scheduler ?? createDefaultFrameScheduler();
  const now = options.now ?? Date.now;
  const maxDeltaMs = options.maxDeltaMs ?? 100;
  let running = false;
  let visible = true;
  let disposed = false;
  let scheduledId: number | null = null;
  let lastFrameAt: number | null = null;
  let frames = 0;

  const cancelPending = (): void => {
    if (scheduledId !== null) {
      const id = scheduledId;
      scheduledId = null;
      scheduler.cancel(id);
    }
  };

  const schedule = (): void => {
    if (disposed || !running || !visible || scheduledId !== null) {
      return;
    }
    scheduledId = scheduler.request(onTick);
  };

  const onTick = (): void => {
    scheduledId = null;
    if (disposed || !running || !visible) {
      return;
    }
    const at = now();
    const delta =
      lastFrameAt === null
        ? 0
        : Math.min(maxDeltaMs, Math.max(0, at - lastFrameAt));
    lastFrameAt = at;
    frames += 1;
    try {
      options.onFrame(delta, at);
    } finally {
      schedule();
    }
  };

  return {
    start() {
      if (disposed) {
        return;
      }
      if (running) {
        schedule();
        return;
      }
      running = true;
      lastFrameAt = null;
      schedule();
    },
    stop() {
      running = false;
      cancelPending();
      lastFrameAt = null;
    },
    setVisible(next) {
      if (next === visible) {
        return;
      }
      visible = next;
      if (!visible) {
        cancelPending();
        lastFrameAt = null;
      } else {
        schedule();
      }
    },
    isRunning() {
      return running;
    },
    isScheduled() {
      return scheduledId !== null;
    },
    isVisible() {
      return visible;
    },
    frameCount() {
      return frames;
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      running = false;
      cancelPending();
      lastFrameAt = null;
    },
  };
}
