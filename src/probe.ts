import type {
  Platform,
  PlatformSystemInfo,
} from "./platform/types.ts";

interface SafeAreaLike {
  readonly left?: number;
  readonly right?: number;
  readonly top?: number;
  readonly bottom?: number;
  readonly width?: number;
  readonly height?: number;
}

interface DeviceScoreLike {
  readonly cpu?: number;
  readonly gpu?: number;
  readonly memory?: number;
  readonly overall?: number;
}

interface SystemInfoLike {
  readonly system?: string;
  readonly platform?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly version?: string;
  readonly SDKVersion?: string;
  readonly appName?: string;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly windowWidth?: number;
  readonly windowHeight?: number;
  readonly pixelRatio?: number;
  readonly deviceOrientation?: string;
  readonly safeArea?: SafeAreaLike;
  readonly deviceScore?: number | DeviceScoreLike;
}

interface TouchPointLike {
  readonly identifier?: number;
  readonly screenX?: number;
  readonly screenY?: number;
}

interface TouchEventLike {
  readonly touches?: readonly TouchPointLike[];
  readonly changedTouches?: readonly TouchPointLike[];
  readonly timeStamp?: number;
}

interface ShowOptionsLike {
  readonly scene?: string | number;
  readonly showFrom?: string | number;
  readonly launch_from?: string;
  readonly location?: string;
}

interface Canvas2DContextLike {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  font: string;
  textAlign: "left" | "center" | "right";
  textBaseline: "top" | "middle" | "bottom";
  setTransform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void;
  save(): void;
  restore(): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
  ): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
}

interface ScreenCanvasLike {
  width: number;
  height: number;
  getContext(contextType: "2d"): Canvas2DContextLike | null;
}

type TouchPhase = "start" | "move" | "end" | "cancel";
type ProbePhase = "warming" | "running" | "complete";

interface LogicalRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

interface TouchObservation {
  readonly at: number;
  readonly phase: TouchPhase;
  readonly identifier: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly logicalX: number;
  readonly logicalY: number;
  readonly hit: boolean;
}

interface LifecycleEvent {
  readonly type: "boot" | "show" | "hide";
  readonly at: number;
  readonly detail?: string;
}

interface ProbeState {
  readonly schemaVersion: 1;
  readonly probeVersion: "e03-v1";
  readonly bootToken: string;
  readonly bootedAt: string;
  readonly system: {
    readonly platform: string;
    readonly system: string;
    readonly brand: string;
    readonly model: string;
    readonly hostVersion: string;
    readonly coreVersion: string;
    readonly hostApp: string;
    readonly deviceOrientation: string;
    readonly deviceScore: number | null;
    readonly deviceTier: "low" | "mid" | "high" | "unknown";
  };
  readonly viewport: {
    readonly screenWidth: number;
    readonly screenHeight: number;
    readonly windowWidth: number;
    readonly windowHeight: number;
    readonly pixelRatio: number;
  };
  readonly layout: {
    readonly logicalWidth: number;
    readonly logicalHeight: number;
    readonly scale: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly backingWidth: number;
    readonly backingHeight: number;
  };
  readonly safeAreaLogical: LogicalRect | null;
  readonly touch: {
    readonly active: boolean;
    readonly counts: Record<TouchPhase, number>;
    readonly hits: Record<TouchPhase, number>;
    readonly misses: Record<TouchPhase, number>;
    readonly last: TouchObservation | null;
    readonly recent: readonly TouchObservation[];
  };
  readonly lifecycle: {
    readonly visible: boolean;
    readonly showCount: number;
    readonly hideCount: number;
    readonly interruptionsDuringProbe: number;
    readonly events: readonly LifecycleEvent[];
  };
  readonly probe: {
    readonly state: ProbePhase;
    readonly targetTokens: number;
    readonly targetUnits: number;
    readonly durationMs: number;
    readonly sampleCount: number;
    readonly avgFps: number | null;
    readonly p50FrameMs: number | null;
    readonly p95FrameMs: number | null;
    readonly p99FrameMs: number | null;
    readonly maxFrameMs: number | null;
    readonly startedAt: number | null;
    readonly completedAt: number | null;
  };
}

interface ProbeAutomation {
  getState(): ProbeState;
}

declare const console: {
  log(...values: unknown[]): void;
  error(...values: unknown[]): void;
};
declare function requestAnimationFrame(callback: () => void): number;
interface ProbeGlobalScope {
  __gameAutomation__?: ProbeAutomation;
}

const LOGICAL_WIDTH = 750;
const LOGICAL_HEIGHT = 1334;
const PROBE_DURATION_MS = 5000;
const WARMUP_FRAMES = 10;
const TOKEN_COUNT = 100;
const UNIT_COUNT = 120;
const RECENT_TOUCH_LIMIT = 32;
const EVENT_LIMIT = 32;
const TARGET_RECT: LogicalRect = Object.freeze({
  left: 125,
  top: 430,
  right: 625,
  bottom: 770,
  width: 500,
  height: 340,
});

interface TokenEntity {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

interface UnitEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function positiveOr(value: number | undefined, fallback: number): number {
  const resolved = finiteOr(value, fallback);
  return resolved > 0 ? resolved : fallback;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) {
    return null;
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return round(sorted[index] ?? 0, 2);
}

function deviceScoreOf(value: SystemInfoLike["deviceScore"]): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "object" && value !== null) {
    const overall = (value as DeviceScoreLike).overall;
    if (typeof overall === "number" && Number.isFinite(overall)) {
      return overall;
    }
  }
  return null;
}

function deviceTierOf(score: number | null): ProbeState["system"]["deviceTier"] {
  if (score === null || score < 0) {
    return "unknown";
  }
  if (score < 7.3) {
    return "low";
  }
  if (score < 8.51) {
    return "mid";
  }
  return "high";
}

function toLogicalRect(
  safeArea: SafeAreaLike | undefined,
  screenWidth: number,
  screenHeight: number,
  offsetX: number,
  offsetY: number,
  scale: number,
): LogicalRect | null {
  if (!safeArea) {
    return null;
  }
  const leftScreen = finiteOr(safeArea.left, 0);
  const topScreen = finiteOr(safeArea.top, 0);
  const rightScreen = finiteOr(
    safeArea.right,
    leftScreen + positiveOr(safeArea.width, screenWidth),
  );
  const bottomScreen = finiteOr(
    safeArea.bottom,
    topScreen + positiveOr(safeArea.height, screenHeight),
  );
  const left = Math.max(0, (leftScreen - offsetX) / scale);
  const top = Math.max(0, (topScreen - offsetY) / scale);
  const right = Math.min(LOGICAL_WIDTH, (rightScreen - offsetX) / scale);
  const bottom = Math.min(LOGICAL_HEIGHT, (bottomScreen - offsetY) / scale);
  if (!Number.isFinite(left + top + right + bottom) || right <= left || bottom <= top) {
    return null;
  }
  return {
    left: round(left, 2),
    top: round(top, 2),
    right: round(right, 2),
    bottom: round(bottom, 2),
    width: round(right - left, 2),
    height: round(bottom - top, 2),
  };
}

function createTokens(): readonly TokenEntity[] {
  const tokens: TokenEntity[] = [];
  for (let index = 0; index < TOKEN_COUNT; index += 1) {
    const x = 32 + ((index * 79 + (index % 5) * 13) % 674);
    const y = 250 + ((index * 149 + (index % 7) * 19) % 760);
    tokens.push({ x, y, size: 12 + (index % 3) * 2 });
  }
  return tokens;
}

function createUnits(): UnitEntity[] {
  const units: UnitEntity[] = [];
  for (let index = 0; index < UNIT_COUNT; index += 1) {
    const angle = (index / UNIT_COUNT) * Math.PI * 2;
    const speed = 42 + (index % 7) * 9;
    units.push({
      x: 42 + ((index * 83 + 31) % 666),
      y: 260 + ((index * 173 + 47) % 742),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 6 + (index % 3),
    });
  }
  return units;
}

export function bootstrapProbe(platform: Platform): void {
  const systemInfoResult = platform.canvas.getSystemInfo();
  if (!systemInfoResult.ok) {
    console.error(
      `[CZDJS_E03] platform:getSystemInfo degraded code=${systemInfoResult.code} message=${systemInfoResult.message}`,
    );
  }
  const systemInfo: PlatformSystemInfo = systemInfoResult.ok
    ? systemInfoResult.value
    : {};
  const screenWidth = positiveOr(systemInfo.screenWidth, 375);
  const screenHeight = positiveOr(systemInfo.screenHeight, 667);
  const windowWidth = positiveOr(systemInfo.windowWidth, screenWidth);
  const windowHeight = positiveOr(systemInfo.windowHeight, screenHeight);
  const pixelRatio = positiveOr(systemInfo.pixelRatio, 1);
  const scale = Math.min(
    screenWidth / LOGICAL_WIDTH,
    screenHeight / LOGICAL_HEIGHT,
  );
  const offsetX = (screenWidth - LOGICAL_WIDTH * scale) / 2;
  const offsetY = (screenHeight - LOGICAL_HEIGHT * scale) / 2;
  const backingWidth = Math.max(1, Math.round(screenWidth * pixelRatio));
  const backingHeight = Math.max(1, Math.round(screenHeight * pixelRatio));
  const score = deviceScoreOf(systemInfo.deviceScore);

  const canvasResult = platform.canvas.createCanvas();
  if (!canvasResult.ok) {
    console.error(
      `[CZDJS_E03] platform:createCanvas degraded code=${canvasResult.code} message=${canvasResult.message}`,
    );
    return;
  }
  const canvas = canvasResult.value;
  canvas.width = backingWidth;
  canvas.height = backingHeight;
  const contextOrNull = canvas.getContext("2d");
  if (!contextOrNull) {
    console.error("[CZDJS_E03] canvas 2d context unavailable");
    return;
  }
  const context: Canvas2DContextLike = contextOrNull;

  const bootAt = Date.now();
  const tokens = createTokens();
  const units = createUnits();
  const intervals: number[] = [];
  let warmupFrames = WARMUP_FRAMES;
  let lastFrameAt: number | null = null;
  let lastTickAt = bootAt;
  let loopRequested = false;
  let destroyed = false;

  const emptyCounts = (): Record<TouchPhase, number> => ({
    start: 0,
    move: 0,
    end: 0,
    cancel: 0,
  });

  const state: {
    -readonly [K in keyof ProbeState]: ProbeState[K];
  } & {
    touch: {
      active: boolean;
      counts: Record<TouchPhase, number>;
      hits: Record<TouchPhase, number>;
      misses: Record<TouchPhase, number>;
      last: TouchObservation | null;
      recent: TouchObservation[];
    };
    lifecycle: {
      visible: boolean;
      showCount: number;
      hideCount: number;
      interruptionsDuringProbe: number;
      events: LifecycleEvent[];
    };
    probe: {
      state: ProbePhase;
      targetTokens: number;
      targetUnits: number;
      durationMs: number;
      sampleCount: number;
      avgFps: number | null;
      p50FrameMs: number | null;
      p95FrameMs: number | null;
      p99FrameMs: number | null;
      maxFrameMs: number | null;
      startedAt: number | null;
      completedAt: number | null;
    };
  } = {
    schemaVersion: 1,
    probeVersion: "e03-v1",
    bootToken: `${bootAt.toString(36)}-${Math.floor(Math.random() * 0xffffffff)
      .toString(36)
      .padStart(8, "0")}`,
    bootedAt: new Date(bootAt).toISOString(),
    system: {
      platform: textOr(systemInfo.platform, "unknown"),
      system: textOr(systemInfo.system, "unknown"),
      brand: textOr(systemInfo.brand, "unknown"),
      model: textOr(systemInfo.model, "unknown"),
      hostVersion: textOr(systemInfo.version, "unknown"),
      coreVersion: textOr(systemInfo.SDKVersion, "unknown"),
      hostApp: textOr(systemInfo.appName, "unknown"),
      deviceOrientation: textOr(systemInfo.deviceOrientation, "unknown"),
      deviceScore: score,
      deviceTier: deviceTierOf(score),
    },
    viewport: {
      screenWidth,
      screenHeight,
      windowWidth,
      windowHeight,
      pixelRatio,
    },
    layout: {
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight: LOGICAL_HEIGHT,
      scale: round(scale, 6),
      offsetX: round(offsetX, 4),
      offsetY: round(offsetY, 4),
      backingWidth,
      backingHeight,
    },
    safeAreaLogical: toLogicalRect(
      systemInfo.safeArea,
      screenWidth,
      screenHeight,
      offsetX,
      offsetY,
      scale,
    ),
    touch: {
      active: false,
      counts: emptyCounts(),
      hits: emptyCounts(),
      misses: emptyCounts(),
      last: null,
      recent: [],
    },
    lifecycle: {
      visible: true,
      showCount: 0,
      hideCount: 0,
      interruptionsDuringProbe: 0,
      events: [],
    },
    probe: {
      state: "warming",
      targetTokens: TOKEN_COUNT,
      targetUnits: UNIT_COUNT,
      durationMs: 0,
      sampleCount: 0,
      avgFps: null,
      p50FrameMs: null,
      p95FrameMs: null,
      p99FrameMs: null,
      maxFrameMs: null,
      startedAt: null,
      completedAt: null,
    },
  };

  function pushEvent(type: LifecycleEvent["type"], detail?: string): void {
    const event: LifecycleEvent = detail
      ? { type, at: Date.now(), detail }
      : { type, at: Date.now() };
    state.lifecycle.events.push(event);
    if (state.lifecycle.events.length > EVENT_LIMIT) {
      state.lifecycle.events.splice(
        0,
        state.lifecycle.events.length - EVENT_LIMIT,
      );
    }
  }

  function resetFrameMeasurement(): void {
    intervals.length = 0;
    warmupFrames = WARMUP_FRAMES;
    lastFrameAt = null;
    lastTickAt = Date.now();
    state.probe.state = "warming";
    state.probe.startedAt = null;
    state.probe.sampleCount = 0;
    state.probe.durationMs = 0;
  }

  function snapshot(): ProbeState {
    return JSON.parse(JSON.stringify(state)) as ProbeState;
  }

  function insideTarget(logicalX: number, logicalY: number): boolean {
    return (
      logicalX >= TARGET_RECT.left &&
      logicalX <= TARGET_RECT.right &&
      logicalY >= TARGET_RECT.top &&
      logicalY <= TARGET_RECT.bottom
    );
  }

  function toPoint(point: TouchPointLike | undefined): {
    identifier: number;
    screenX: number;
    screenY: number;
    logicalX: number;
    logicalY: number;
  } | null {
    if (!point) {
      return null;
    }
    const screenX = finiteOr(point.screenX, Number.NaN);
    const screenY = finiteOr(point.screenY, Number.NaN);
    if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) {
      return null;
    }
    return {
      identifier: finiteOr(point.identifier, -1),
      screenX: round(screenX, 2),
      screenY: round(screenY, 2),
      logicalX: round((screenX - offsetX) / scale, 2),
      logicalY: round((screenY - offsetY) / scale, 2),
    };
  }

  function onTouch(phase: TouchPhase, event: TouchEventLike): void {
    const points =
      (event.changedTouches && event.changedTouches.length > 0
        ? event.changedTouches
        : event.touches) ?? [];
    const at = Date.now();
    const mapped = points
      .map((rawPoint) => toPoint(rawPoint))
      .filter((point): point is NonNullable<ReturnType<typeof toPoint>> => point !== null);
    if (mapped.length === 0) {
      return;
    }

    const observations: TouchObservation[] = mapped.map((point) => ({
      at,
      phase,
      identifier: point.identifier,
      screenX: point.screenX,
      screenY: point.screenY,
      logicalX: point.logicalX,
      logicalY: point.logicalY,
      hit: insideTarget(point.logicalX, point.logicalY),
    }));
    const eventHit = observations.some((observation) => observation.hit);
    const first = observations[0];
    const last = observations[observations.length - 1];
    if (!first || !last) {
      return;
    }

    state.touch.counts[phase] += 1;
    if (eventHit) {
      state.touch.hits[phase] += 1;
    } else {
      state.touch.misses[phase] += 1;
    }
    state.touch.last = last;
    for (const observation of observations) {
      state.touch.recent.push(observation);
    }
    if (state.touch.recent.length > RECENT_TOUCH_LIMIT) {
      state.touch.recent.splice(
        0,
        state.touch.recent.length - RECENT_TOUCH_LIMIT,
      );
    }
    if (phase === "start") {
      state.touch.active = true;
    } else if (phase === "end" || phase === "cancel") {
      state.touch.active = false;
    }
    console.log(
      `[CZDJS_E03] touch:${phase} hit=${String(eventHit)} points=${observations.length} id=${first.identifier} screen=(${first.screenX},${first.screenY}) logical=(${first.logicalX},${first.logicalY})`,
    );
    render();
  }
  function updateUnits(deltaSeconds: number): void {
    for (const unit of units) {
      unit.x += unit.vx * deltaSeconds;
      unit.y += unit.vy * deltaSeconds;
      if (unit.x < 22) {
        unit.x = 22;
        unit.vx = Math.abs(unit.vx);
      } else if (unit.x > LOGICAL_WIDTH - 22) {
        unit.x = LOGICAL_WIDTH - 22;
        unit.vx = -Math.abs(unit.vx);
      }
      if (unit.y < 230) {
        unit.y = 230;
        unit.vy = Math.abs(unit.vy);
      } else if (unit.y > 1030) {
        unit.y = 1030;
        unit.vy = -Math.abs(unit.vy);
      }
    }
  }

  function drawText(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: "left" | "center" | "right" = "left",
  ): void {
    context.font = `bold ${size}px sans-serif`;
    context.textAlign = align;
    context.textBaseline = "top";
    context.fillStyle = color;
    context.fillText(text, x, y);
  }

  function render(): void {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.fillStyle = "#020617";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.setTransform(
      pixelRatio * scale,
      0,
      0,
      pixelRatio * scale,
      pixelRatio * offsetX,
      pixelRatio * offsetY,
    );
    context.fillStyle = "#0f172a";
    context.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    context.strokeStyle = "#475569";
    context.lineWidth = 4;
    context.strokeRect(2, 2, LOGICAL_WIDTH - 4, LOGICAL_HEIGHT - 4);

    context.fillStyle = "#f59e0b";
    for (const token of tokens) {
      context.fillRect(token.x, token.y, token.size, token.size);
    }

    context.fillStyle = "#38bdf8";
    for (const unit of units) {
      context.beginPath();
      context.arc(unit.x, unit.y, unit.radius, 0, Math.PI * 2);
      context.fill();
    }

    if (state.safeAreaLogical) {
      const safe = state.safeAreaLogical;
      context.strokeStyle = "#34d399";
      context.lineWidth = 4;
      context.strokeRect(safe.left, safe.top, safe.width, safe.height);
      drawText("SAFE AREA", safe.left + 12, safe.top + 10, 20, "#34d399");
    }

    context.globalAlpha = 0.14;
    context.fillStyle = "#f43f5e";
    context.fillRect(
      TARGET_RECT.left,
      TARGET_RECT.top,
      TARGET_RECT.width,
      TARGET_RECT.height,
    );
    context.globalAlpha = 1;
    context.strokeStyle = state.touch.active ? "#fb7185" : "#f43f5e";
    context.lineWidth = 8;
    context.strokeRect(
      TARGET_RECT.left,
      TARGET_RECT.top,
      TARGET_RECT.width,
      TARGET_RECT.height,
    );
    drawText(
      "TOUCH TARGET",
      TARGET_RECT.left + TARGET_RECT.width / 2,
      TARGET_RECT.top + 28,
      34,
      "#fecdd3",
      "center",
    );

    const probe = state.probe;
    const fpsText =
      probe.avgFps === null ? "pending" : `${probe.avgFps.toFixed(2)} fps`;
    const p50 = probe.p50FrameMs === null ? "n/a" : `${probe.p50FrameMs} ms`;
    const p99 = probe.p99FrameMs === null ? "n/a" : `${probe.p99FrameMs} ms`;
    const touchCounts = state.touch.counts;
    const hits = state.touch.hits;
    const misses = state.touch.misses;

    drawText(
      "CZDJS E-03 HOST PROBE",
      LOGICAL_WIDTH / 2,
      44,
      40,
      "#f8fafc",
      "center",
    );
    drawText(
      `LOGICAL 750x1334  DPR ${pixelRatio.toFixed(2)}  SCALE ${scale.toFixed(3)}`,
      40,
      104,
      26,
      "#93c5fd",
    );
    drawText(
      `RUNTIME ${state.system.platform}/${state.system.system}  HOST ${state.system.hostVersion}  CORE ${state.system.coreVersion}`,
      40,
      146,
      23,
      "#cbd5e1",
    );
    drawText(
      `MODEL ${state.system.brand} ${state.system.model}  SCREEN ${screenWidth}x${screenHeight}`,
      40,
      184,
      23,
      "#cbd5e1",
    );
    drawText(
      `PROBE 100 TOKENS + 120 UNITS: ${probe.state.toUpperCase()}  ${fpsText}`,
      40,
      1035,
      26,
      "#fef08a",
    );
    drawText(
      `P50 ${p50}  P99 ${p99}  SAMPLES ${probe.sampleCount}`,
      40,
      1078,
      24,
      "#fde68a",
    );
    drawText(
      `TOUCH S/M/E/C ${touchCounts.start}/${touchCounts.move}/${touchCounts.end}/${touchCounts.cancel}  HIT ${hits.start + hits.move + hits.end + hits.cancel}  MISS ${misses.start + misses.move + misses.end + misses.cancel}`,
      40,
      1130,
      25,
      "#bae6fd",
    );
    drawText(
      `LIFECYCLE show=${state.lifecycle.showCount} hide=${state.lifecycle.hideCount} visible=${String(state.lifecycle.visible)}`,
      40,
      1174,
      24,
      "#bbf7d0",
    );
    drawText(
      `LAST TOUCH ${state.touch.last ? `${state.touch.last.phase.toUpperCase()} HIT=${String(state.touch.last.hit)}` : "NONE"}`,
      40,
      1218,
      24,
      "#fecdd3",
    );

    if (state.touch.last) {
      const last = state.touch.last;
      context.beginPath();
      context.arc(last.logicalX, last.logicalY, 26, 0, Math.PI * 2);
      context.strokeStyle = last.hit ? "#22c55e" : "#ef4444";
      context.lineWidth = 6;
      context.stroke();
    }
  }

  function finishProbe(now: number): void {
    if (state.probe.startedAt === null) {
      return;
    }
    const sorted = intervals.slice().sort((left, right) => left - right);
    const totalMs = intervals.reduce((total, value) => total + value, 0);
    const durationMs = intervals.length > 0 ? totalMs : now - state.probe.startedAt;
    const avgFps = durationMs > 0 ? (intervals.length * 1000) / durationMs : 0;
    state.probe.state = "complete";
    state.probe.durationMs = round(durationMs, 2);
    state.probe.sampleCount = intervals.length;
    state.probe.avgFps = round(avgFps, 2);
    state.probe.p50FrameMs = percentile(sorted, 50);
    state.probe.p95FrameMs = percentile(sorted, 95);
    state.probe.p99FrameMs = percentile(sorted, 99);
    state.probe.maxFrameMs = sorted.length > 0 ? round(sorted[sorted.length - 1] ?? 0, 2) : null;
    state.probe.completedAt = now;
    intervals.length = 0;
    render();
    console.log(
      `[CZDJS_E03] probe:complete tokens=${TOKEN_COUNT} units=${UNIT_COUNT} avgFps=${state.probe.avgFps} p50=${state.probe.p50FrameMs} p95=${state.probe.p95FrameMs} p99=${state.probe.p99FrameMs} max=${state.probe.maxFrameMs} samples=${state.probe.sampleCount} durationMs=${state.probe.durationMs}`,
    );
  }

  function sampleFrame(now: number): void {
    if (state.probe.state === "complete") {
      return;
    }
    if (warmupFrames > 0) {
      warmupFrames -= 1;
      lastFrameAt = now;
      if (warmupFrames === 0) {
        state.probe.state = "running";
        state.probe.startedAt = now;
      }
      return;
    }
    if (lastFrameAt === null) {
      lastFrameAt = now;
      return;
    }
    const delta = now - lastFrameAt;
    lastFrameAt = now;
    if (delta > 0 && delta < 1000) {
      intervals.push(delta);
    }
    const elapsed = now - (state.probe.startedAt ?? now);
    if (elapsed >= PROBE_DURATION_MS && intervals.length >= 30) {
      finishProbe(now);
    }
  }

  function isProbeComplete(): boolean {
    return state.probe.state === "complete";
  }

  function tick(): void {
    loopRequested = false;
    if (destroyed || !state.lifecycle.visible || isProbeComplete()) {
      return;
    }
    const now = Date.now();
    const deltaSeconds = Math.min(0.05, Math.max(0, (now - lastTickAt) / 1000));
    lastTickAt = now;
    updateUnits(deltaSeconds);
    render();
    sampleFrame(now);
    if (state.lifecycle.visible && !isProbeComplete()) {
      loopRequested = true;
      requestAnimationFrame(tick);
    }
  }

  function ensureProbeLoop(): void {
    if (
      !loopRequested &&
      !destroyed &&
      state.lifecycle.visible &&
      !isProbeComplete()
    ) {
      loopRequested = true;
      requestAnimationFrame(tick);
    }
  }

  const touchResult = platform.input.onTouch((phase, event) => {
    onTouch(phase, event as TouchEventLike);
  });
  if (!touchResult.ok) {
    console.error(
      `[CZDJS_E03] platform:onTouch degraded code=${touchResult.code} message=${touchResult.message}`,
    );
  }
  const hideResult = platform.lifecycle.onHide(() => {
    if (!state.lifecycle.visible) {
      return;
    }
    state.lifecycle.visible = false;
    state.lifecycle.hideCount += 1;
    if (state.probe.state !== "complete") {
      state.lifecycle.interruptionsDuringProbe += 1;
      resetFrameMeasurement();
    }
    pushEvent("hide");
    console.log(
      `[CZDJS_E03] lifecycle:hide count=${state.lifecycle.hideCount}`,
    );
    render();
  });
  if (!hideResult.ok) {
    console.error(
      `[CZDJS_E03] platform:onHide degraded code=${hideResult.code} message=${hideResult.message}`,
    );
  }
  const showResult = platform.lifecycle.onShow((options) => {
    const wasVisible = state.lifecycle.visible;
    state.lifecycle.visible = true;
    state.lifecycle.showCount += 1;
    const scene = options.scene === undefined ? "na" : String(options.scene);
    const showFrom =
      options.showFrom === undefined ? "na" : String(options.showFrom);
    const detail = `scene=${scene} showFrom=${showFrom}`;
    pushEvent("show", detail);
    if (!wasVisible) {
      if (state.probe.state !== "complete") {
        resetFrameMeasurement();
      }
      ensureProbeLoop();
    }
    console.log(
      `[CZDJS_E03] lifecycle:show count=${state.lifecycle.showCount} scene=${scene} showFrom=${showFrom}`,
    );
    render();
  });
  if (!showResult.ok) {
    console.error(
      `[CZDJS_E03] platform:onShow degraded code=${showResult.code} message=${showResult.message}`,
    );
  }

  pushEvent("boot", `core=${state.system.coreVersion} dpr=${pixelRatio}`);
  (globalThis as unknown as ProbeGlobalScope).__gameAutomation__ = Object.freeze({
    getState: snapshot,
  });
  console.log("[CZDJS_E03] env=" + JSON.stringify({ system: state.system, viewport: state.viewport, layout: state.layout, safeAreaLogical: state.safeAreaLogical }));
  console.log(
    `[CZDJS_E03] boot platform=${state.system.platform} system=${state.system.system} model=${state.system.brand}/${state.system.model} host=${state.system.hostVersion} core=${state.system.coreVersion} screen=${screenWidth}x${screenHeight} dpr=${pixelRatio} safeArea=${state.safeAreaLogical ? "present" : "missing"}`,
  );
  render();
  ensureProbeLoop();

  // Keep the module instance alive for the lifetime of the mini-game host.
  void destroyed;
}
