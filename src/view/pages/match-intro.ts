import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import type { MatchLineupMember } from "../../core/matchmaking/index.ts";
import { easeOutCubic } from "../../app/motion.ts";
import { LOGICAL_WIDTH } from "../canvas/viewport.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { drawText } from "../ui/draw.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { token } from "../ui/tokens.ts";
import type { UiTheme } from "../ui/tokens.ts";
import {
  PREP_FARM_ROW_HEIGHT,
  PREP_OPS_HEIGHT,
  computePrepEntryFocusCamera,
  computePrepLayoutForScene,
  createDefaultPrepScene,
  drawPrepMapBackdrop,
  drawPrepHudOnly,
} from "./prep.ts";
import type { PrepLayout, PrepMapCamera, PrepSceneModel } from "./prep.ts";

export const MATCH_INTRO_TOTAL_MS = 2000 as const;
export const MATCH_INTRO_REDUCED_TOTAL_MS = 600 as const;
export const MATCH_INTRO_HANDOFF_MS = 240 as const;
export const MATCH_INTRO_REDUCED_HANDOFF_MS = 60 as const;
export const MATCH_INTRO_REVEAL_MS = 200 as const;
export const MATCH_INTRO_REDUCED_REVEAL_MS = 120 as const;
export const MATCH_INTRO_REDUCED_ANIM_MS = 160 as const;
export const MATCH_INTRO_PUSH_START_MS = 320 as const;
export const MATCH_INTRO_PUSH_END_MS = 1500 as const;
export const MATCH_INTRO_AUTO_ENTER_MS = 1760 as const;
export const MATCH_INTRO_OPPONENT_IN_MS = 200 as const;
export const MATCH_INTRO_PLAYER_IN_MS = 280 as const;
export const MATCH_INTRO_CARD_IN_MS = 260 as const;
export const MATCH_INTRO_CARD_VIS_MS = 160 as const;
export const MATCH_INTRO_SEAL_IN_MS = 420 as const;
export const MATCH_INTRO_SEAL_ANIM_MS = 220 as const;
export const MATCH_INTRO_SEAL_SFX_MS = 420 as const;
export const MATCH_INTRO_REDUCED_SEAL_SFX_MS = 160 as const;
export const MATCH_INTRO_OUT_START_MS = 1560 as const;
export const MATCH_INTRO_SEAL_OUT_MS = 160 as const;
export const MATCH_INTRO_CARD_OUT_MS = 180 as const;
export const MATCH_INTRO_WASH_IN_START_MS = 200 as const;
export const MATCH_INTRO_WASH_IN_MS = 300 as const;
export const MATCH_INTRO_WASH_MAX_ALPHA = 0.16 as const;
export const MATCH_INTRO_WASH_EDGE_RATIO = 1.75 as const;
export const MATCH_INTRO_WASH_EDGE_MS = 64 as const;
export const MATCH_INTRO_SKIP_OUT_MS = 160 as const;
export const MATCH_INTRO_SKIP_OUT_REDUCED_MS = 80 as const;
export const MATCH_INTRO_DOCKS_DELAY_MS = 760 as const;
export const MATCH_INTRO_DOCKS_IN_MS = 420 as const;
export const MATCH_INTRO_RESUME_FAST_FORWARD_MS = 1500 as const;
export const MATCH_INTRO_RESUME_FAST_FORWARD_REDUCED_MS = 300 as const;

export const MATCH_INTRO_TITLE = "对局开始";
export const MATCH_INTRO_AI_LABEL = "对手";
export const MATCH_INTRO_PLAYER_LABEL = "我方";
export const MATCH_INTRO_SKIP_LABEL = "点击跳过";
export const MATCH_INTRO_DURATION_MS = 1200 as const;
export const MATCH_INTRO_REDUCED_DURATION_MS = 540 as const;

export interface MatchIntroMembers {
  readonly player: readonly MatchLineupMember[];
  readonly ai: readonly MatchLineupMember[];
}

export interface MatchIntroLayout {
  readonly topStart: number;
  readonly bottom: number;
  readonly logicalHeight: number;
  readonly prepLayout: PrepLayout;
  readonly prepScene: PrepSceneModel;
  readonly mapViewportRect: Rect;
  readonly washRect: Rect;
  readonly opponentCardRect: Rect;
  readonly playerCardRect: Rect;
  readonly sealRect: Rect;
  readonly skipAnchor: Readonly<{ x: number; y: number }>;
  readonly panelHeight: number;
  readonly sealFontSize: number;
  readonly largeText: boolean;
}

export interface MatchIntroTimeline {
  readonly elapsedMs: number;
  readonly totalMs: number;
  readonly reducedMotion: boolean;
  readonly revealProgress: number;
  readonly camera: PrepMapCamera;
  readonly opponentProgress: number;
  readonly playerProgress: number;
  readonly opponentOffsetY: number;
  readonly playerOffsetY: number;
  readonly opponentAlpha: number;
  readonly playerAlpha: number;
  readonly sealProgress: number;
  readonly sealAlpha: number;
  readonly sealScale: number;
  readonly washAlpha: number;
  readonly skipAlpha: number;
  readonly handoff: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function easeOut(value: number): number {
  return value >= 1 ? 1 : value <= 0 ? 0 : easeOutCubic(value);
}

export function computeMatchIntroLayout(
  theme: UiTheme,
  safeArea: Pick<SafeAreaInsets, "topStart" | "bottomSafe" | "logicalHeight">,
  previewScene?: PrepSceneModel | null,
): MatchIntroLayout {
  const topStart = safeArea.topStart;
  const logicalHeight = safeArea.logicalHeight;
  const bottom = logicalHeight - safeArea.bottomSafe;
  const prepScene = previewScene ?? createDefaultPrepScene();
  const prepLayout = computePrepLayoutForScene(theme, prepScene, {
    safeTop: topStart,
    safeBottom: safeArea.bottomSafe,
    logicalHeight,
  });
  const field = prepLayout.fieldRect;
  const mapViewportRect: Rect = Object.freeze({
    x: field.x,
    y: field.y,
    width: field.width,
    height: Math.max(0, field.height - PREP_FARM_ROW_HEIGHT),
  });
  const washRect = mapViewportRect;
  const largeText = theme.preferences.largeText === true;
  const panelHeight = largeText ? 140 : 120;
  const panelWidth = Math.max(300, Math.min(LOGICAL_WIDTH - 48, mapViewportRect.width - 24));
  const panelX = (LOGICAL_WIDTH - panelWidth) / 2;
  const opponentCardRect: Rect = Object.freeze({
    x: panelX,
    y: topStart + 6,
    width: panelWidth,
    height: panelHeight,
  });
  const playerCardRect: Rect = Object.freeze({
    x: panelX,
    y: Math.max(
      opponentCardRect.y + panelHeight + 8,
      logicalHeight - safeArea.bottomSafe - PREP_OPS_HEIGHT + 24,
    ),
    width: panelWidth,
    height: panelHeight,
  });
  const sealFontSize = Math.max(44, theme.typography.h2 + 6);
  const sealHeight = Math.max(
    116,
    Math.ceil(sealFontSize * theme.lineHeight) + 36,
  );
  const sealWidth = Math.min(380, LOGICAL_WIDTH - 32);
  const sealRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - sealWidth) / 2,
    y: mapViewportRect.y + Math.max(0, (mapViewportRect.height - sealHeight) / 2),
    width: sealWidth,
    height: sealHeight,
  });
  return Object.freeze({
    topStart,
    bottom,
    logicalHeight,
    prepLayout,
    prepScene,
    mapViewportRect,
    washRect,
    opponentCardRect,
    playerCardRect,
    sealRect,
    skipAnchor: Object.freeze({
      x: LOGICAL_WIDTH / 2,
      y: mapViewportRect.y + mapViewportRect.height - 16,
    }),
    panelHeight,
    sealFontSize,
    largeText,
  });
}

export function computeMatchIntroCamera(
  layout: MatchIntroLayout,
  elapsedMs: number,
  reducedMotion: boolean,
): PrepMapCamera {
  const end = computePrepEntryFocusCamera(layout.prepLayout);
  if (reducedMotion) {
    return end;
  }
  const elapsed = clamp(elapsedMs, 0, MATCH_INTRO_TOTAL_MS);
  if (elapsed <= MATCH_INTRO_PUSH_START_MS) {
    return Object.freeze({ zoom: 1, panX: 0, panY: 0 });
  }
  const s = smoothstep(
    clamp(
      (elapsed - MATCH_INTRO_PUSH_START_MS) /
        (MATCH_INTRO_PUSH_END_MS - MATCH_INTRO_PUSH_START_MS),
      0,
      1,
    ),
  );
  return Object.freeze({
    zoom: 1 + (end.zoom - 1) * s,
    panX: end.panX * s,
    panY: end.panY * s,
  });
}

export interface MatchIntroTimelineOptions {
  readonly skipProgress?: number;
}

function applySkipExit(
  layout: MatchIntroLayout,
  base: MatchIntroTimeline,
  skipProgress: number,
): MatchIntroTimeline {
  const clamped = clamp(skipProgress, 0, 1);
  if (clamped <= 0) {
    return base;
  }
  const eased = easeOut(clamped);
  const endCamera = computePrepEntryFocusCamera(layout.prepLayout);
  const fade = 1 - eased;
  return Object.freeze({
    ...base,
    camera: Object.freeze({
      zoom: base.camera.zoom + (endCamera.zoom - base.camera.zoom) * eased,
      panX: base.camera.panX + (endCamera.panX - base.camera.panX) * eased,
      panY: base.camera.panY + (endCamera.panY - base.camera.panY) * eased,
    }),
    opponentAlpha: base.opponentAlpha * fade,
    playerAlpha: base.playerAlpha * fade,
    opponentOffsetY: base.opponentOffsetY - 16 * eased,
    playerOffsetY: base.playerOffsetY + 16 * eased,
    sealAlpha: base.sealAlpha * fade,
    washAlpha: base.washAlpha * fade,
    skipAlpha: base.skipAlpha * fade,
  });
}

export function resolveMatchIntroTimeline(
  layout: MatchIntroLayout,
  elapsedMs: number,
  reducedMotion: boolean,
  options: MatchIntroTimelineOptions = {},
): MatchIntroTimeline {
  const skipProgress = options.skipProgress;
  if (reducedMotion) {
    const elapsed = clamp(elapsedMs, 0, MATCH_INTRO_REDUCED_TOTAL_MS);
    const reveal = clamp(elapsed / MATCH_INTRO_REDUCED_REVEAL_MS, 0, 1);
    const appear = clamp(elapsed / MATCH_INTRO_REDUCED_ANIM_MS, 0, 1);
    return applySkipExit(
      layout,
      Object.freeze({
        elapsedMs: elapsed,
        totalMs: MATCH_INTRO_REDUCED_TOTAL_MS,
        reducedMotion: true,
        revealProgress: reveal,
        camera: computePrepEntryFocusCamera(layout.prepLayout),
        opponentProgress: appear,
        playerProgress: appear,
        opponentOffsetY: 0,
        playerOffsetY: 0,
        opponentAlpha: appear,
        playerAlpha: appear,
        sealProgress: appear,
        sealAlpha: appear,
        sealScale: 1,
        washAlpha: MATCH_INTRO_WASH_MAX_ALPHA,
        skipAlpha: appear,
        handoff: elapsed >= MATCH_INTRO_REDUCED_DURATION_MS,
      }),
      typeof skipProgress === "number" ? skipProgress : 0,
    );
  }
  const elapsed = clamp(elapsedMs, 0, MATCH_INTRO_TOTAL_MS);
  const reveal = clamp(elapsed / MATCH_INTRO_REVEAL_MS, 0, 1);
  const oppRaw = clamp(
    (elapsed - MATCH_INTRO_OPPONENT_IN_MS) / MATCH_INTRO_CARD_IN_MS,
    0,
    1,
  );
  const oppIn = easeOut(oppRaw);
  const oppVis = clamp(
    (elapsed - MATCH_INTRO_OPPONENT_IN_MS) / MATCH_INTRO_CARD_VIS_MS,
    0,
    1,
  );
  const playerRaw = clamp(
    (elapsed - MATCH_INTRO_PLAYER_IN_MS) / MATCH_INTRO_CARD_IN_MS,
    0,
    1,
  );
  const playerIn = easeOut(playerRaw);
  const playerVis = clamp(
    (elapsed - MATCH_INTRO_PLAYER_IN_MS) / MATCH_INTRO_CARD_VIS_MS,
    0,
    1,
  );
  const sealIn = easeOut(
    clamp(
      (elapsed - MATCH_INTRO_SEAL_IN_MS) / MATCH_INTRO_SEAL_ANIM_MS,
      0,
      1,
    ),
  );
  const out = easeOut(
    clamp(
      (elapsed - MATCH_INTRO_OUT_START_MS) / MATCH_INTRO_CARD_OUT_MS,
      0,
      1,
    ),
  );
  const sealOut = easeOut(
    clamp(
      (elapsed - MATCH_INTRO_OUT_START_MS) / MATCH_INTRO_SEAL_OUT_MS,
      0,
      1,
    ),
  );
  const washIn = smoothstep(
    clamp(
      (elapsed - MATCH_INTRO_WASH_IN_START_MS) / MATCH_INTRO_WASH_IN_MS,
      0,
      1,
    ),
  );
  const shift = layout.panelHeight + 24;
  const outShift = 16 * out;
  const opponentOffsetY = -shift * (1 - oppIn) - outShift;
  const playerOffsetY = shift * (1 - playerIn) + outShift;
  return applySkipExit(
    layout,
    Object.freeze({
      elapsedMs: elapsed,
      totalMs: MATCH_INTRO_TOTAL_MS,
      reducedMotion: false,
      revealProgress: reveal,
      camera: computeMatchIntroCamera(layout, elapsed, false),
      opponentProgress: oppIn,
      playerProgress: playerIn,
      opponentOffsetY: opponentOffsetY === 0 ? 0 : opponentOffsetY,
      playerOffsetY: playerOffsetY === 0 ? 0 : playerOffsetY,
      opponentAlpha: oppVis * (1 - out),
      playerAlpha: playerVis * (1 - out),
      sealProgress: sealIn,
      sealAlpha: sealIn * (1 - sealOut),
      sealScale: sealIn >= 1 ? 1 : 1.15 - 0.15 * sealIn,
      washAlpha: MATCH_INTRO_WASH_MAX_ALPHA * washIn * (1 - out),
      skipAlpha: reveal * (1 - out),
      handoff: elapsed >= MATCH_INTRO_AUTO_ENTER_MS,
    }),
    typeof skipProgress === "number" ? skipProgress : 0,
  );
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function drawPaperCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchIntroLayout,
  rect: Rect,
  heading: string,
  side: "enemy" | "ally",
  members: readonly MatchLineupMember[],
  alpha: number,
  offsetY: number,
): void {
  if (alpha <= 0) {
    return;
  }
  context.save();
  context.globalAlpha = alpha;
  if (offsetY !== 0 && typeof context.translate === "function") {
    context.translate(0, offsetY);
  }
  context.save();
  context.globalAlpha = alpha * 0.22;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(rect.x + 4, rect.y + 5, rect.width, rect.height);
  context.restore();
  context.fillStyle = token(theme, "bg/raised");
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
  context.fillStyle =
    side === "enemy" ? token(theme, "enemy/red") : token(theme, "ally/blue");
  context.fillRect(rect.x, rect.y, 6, rect.height);
  context.strokeStyle = token(theme, "line/strong");
  context.lineWidth = theme.stroke.l2;
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);

  drawText(context, heading, rect.x + 20, rect.y + 12, {
    size: Math.max(20, theme.typography.caption + 2),
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "top",
    family: "serif",
  });

  const total = members.length;
  if (total === 0) {
    context.restore();
    return;
  }
  const maxVisible = 5;
  const shown = Math.min(total, maxVisible);
  const overflow = total > shown ? total - shown : 0;
  const suffixWidth = overflow > 0 ? 88 : 0;
  const memberLeft = rect.x + 96;
  const memberWidth = Math.max(0, rect.width - 96 - 16 - suffixWidth);
  const slotWidth = memberWidth / Math.max(3, shown);
  const radius = layout.largeText ? 27 : 24;
  const cy = rect.y + (layout.largeText ? 66 : 58);
  const glyphSize = Math.max(
    18,
    Math.min(theme.typography.h3 - 2, radius * 2 * 1.15),
  );
  for (let index = 0; index < shown; index += 1) {
    const member = members[index];
    if (!member) {
      continue;
    }
    const cx = memberLeft + slotWidth * (index + 0.5);
    context.fillStyle = token(theme, "bg/raised2");
    context.strokeStyle = token(theme, "line/strong");
    context.lineWidth = theme.stroke.l2;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    drawText(context, member.glyph || "字", cx, cy, {
      size: glyphSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    const chars = Math.max(1, Array.from(member.name).length);
    const nameSize = Math.max(
      16,
      Math.min(theme.typography.caption - 2, Math.floor((slotWidth - 10) / chars)),
    );
    drawText(context, member.name, cx, cy + radius + 4, {
      size: nameSize,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "top",
    });
  }
  if (overflow > 0) {
    drawText(context, `其余 ${overflow} 人`, rect.x + rect.width - 16, cy, {
      size: Math.max(16, theme.typography.caption - 4),
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
  }
  context.restore();
}

export function drawMatchIntro(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchIntroLayout,
  members: MatchIntroMembers,
  timeline: MatchIntroTimeline,
  layerAlpha = 1,
): void {
  const baseAlpha =
    context.globalAlpha * Math.max(0, Math.min(1, layerAlpha));
  if (baseAlpha <= 0) {
    return;
  }

  context.save();
  context.globalAlpha = baseAlpha;
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  context.save();
  context.globalAlpha = baseAlpha;
  drawPrepMapBackdrop(
    context,
    theme,
    layout.prepLayout,
    timeline.camera,
  );
  context.restore();

  if (timeline.washAlpha > 0) {
    const wash = layout.washRect;
    const edge = MATCH_INTRO_WASH_EDGE_MS;
    context.save();
    context.fillStyle = token(theme, "line/strong");
    context.globalAlpha = baseAlpha * timeline.washAlpha;
    context.fillRect(wash.x, wash.y, wash.width, wash.height);
    context.globalAlpha =
      baseAlpha * timeline.washAlpha * MATCH_INTRO_WASH_EDGE_RATIO;
    context.fillRect(wash.x, wash.y, wash.width, edge);
    context.fillRect(wash.x, wash.y + wash.height - edge, wash.width, edge);
    context.fillRect(wash.x, wash.y + edge, edge, Math.max(0, wash.height - edge * 2));
    context.fillRect(
      wash.x + wash.width - edge,
      wash.y + edge,
      edge,
      Math.max(0, wash.height - edge * 2),
    );
    context.restore();
  }

  const dockProgress = timeline.reducedMotion
    ? 1
    : easeOut(
        clamp(
          (timeline.elapsedMs - MATCH_INTRO_DOCKS_DELAY_MS) /
            MATCH_INTRO_DOCKS_IN_MS,
          0,
          1,
        ),
      );
  if (dockProgress > 0) {
    context.save();
    context.globalAlpha = baseAlpha;
    drawPrepHudOnly(
      context,
      theme,
      layout.prepLayout,
      layout.prepScene,
      dockProgress,
    );
    context.restore();
  }
  void members;

  if (timeline.sealAlpha > 0) {
    const rect = layout.sealRect;
    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;
    context.save();
    context.globalAlpha = baseAlpha * timeline.sealAlpha;
    if (
      timeline.sealScale !== 1 &&
      typeof context.translate === "function" &&
      typeof context.scale === "function"
    ) {
      context.translate(centerX, centerY);
      context.scale(timeline.sealScale, timeline.sealScale);
      context.translate(-centerX, -centerY);
    }
    context.save();
    context.globalAlpha = baseAlpha * timeline.sealAlpha * 0.25;
    context.fillStyle = token(theme, "bg/overlay");
    context.fillRect(rect.x + 5, rect.y + 6, rect.width, rect.height);
    context.restore();
    context.fillStyle = token(theme, "action/primary");
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
    context.strokeStyle = token(theme, "enemy/red");
    context.lineWidth = theme.stroke.l2;
    context.strokeRect(rect.x, rect.y, rect.width, rect.height);
    context.fillStyle = token(theme, "bg/base");
    context.fillRect(rect.x - 3, rect.y + Math.round(rect.height * 0.28), 9, 7);
    context.fillRect(
      rect.x + Math.round(rect.width * 0.62),
      rect.y - 3,
      12,
      6,
    );
    context.fillRect(
      rect.x + rect.width - 6,
      rect.y + Math.round(rect.height * 0.6),
      8,
      9,
    );
    context.fillRect(
      rect.x + Math.round(rect.width * 0.16),
      rect.y + rect.height - 4,
      13,
      6,
    );
    drawText(context, MATCH_INTRO_TITLE, centerX, centerY, {
      size: layout.sealFontSize,
      color: token(theme, "text/on-primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    context.restore();
  }

  if (timeline.skipAlpha > 0) {
    context.save();
    context.globalAlpha = baseAlpha * timeline.skipAlpha;
    drawText(
      context,
      MATCH_INTRO_SKIP_LABEL,
      layout.skipAnchor.x,
      layout.skipAnchor.y,
      {
        size: Math.max(20, theme.typography.caption - 2),
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "bottom",
      },
    );
    context.restore();
  }
}

export { inside as matchIntroRectContains };
