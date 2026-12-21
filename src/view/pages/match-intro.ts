import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import type { MatchLineupMember } from "../../core/matchmaking/index.ts";
import { LOGICAL_WIDTH } from "../canvas/viewport.ts";
import type { Rect } from "../ui/nine-slice.ts";
import {
  drawText,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
} from "../ui/draw.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { token } from "../ui/tokens.ts";
import type { UiTheme } from "../ui/tokens.ts";
import {
  computeBattleMapEntryCamera,
  drawBattleMapCamera,
} from "./battle.ts";
import type { BattleMapCameraView } from "./battle.ts";

export const MATCH_INTRO_DURATION_MS = 1200 as const;
export const MATCH_INTRO_REVEAL_MS = 260 as const;
export const MATCH_INTRO_REDUCED_DURATION_MS = 500 as const;
export const MATCH_INTRO_TITLE = "对局开始";
export const MATCH_INTRO_AI_LABEL = "对手";
export const MATCH_INTRO_PLAYER_LABEL = "我方";
export const MATCH_INTRO_SKIP_LABEL = "点击跳过";

const LIGHT_TEXT_SOFT = "#E7D5AC";

export interface MatchIntroMembers {
  readonly player: readonly MatchLineupMember[];
  readonly ai: readonly MatchLineupMember[];
}

export interface MatchIntroLayout {
  readonly topStart: number;
  readonly bottom: number;
  readonly logicalHeight: number;
  readonly mapRect: Rect;
  readonly aiPanelRect: Rect;
  readonly playerPanelRect: Rect;
  readonly titleRect: Rect;
  readonly skipY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

export function computeMatchIntroLayout(
  safeArea: Pick<SafeAreaInsets, "topStart" | "bottomSafe" | "logicalHeight">,
): MatchIntroLayout {
  const topStart = safeArea.topStart;
  const logicalHeight = safeArea.logicalHeight;
  const bottom = logicalHeight - safeArea.bottomSafe;
  const contentHeight = Math.max(320, bottom - topStart);
  const mapTop = topStart + 4;
  const skipBand = 44;
  const contentBottom = bottom - skipBand;
  const mapRect: Rect = Object.freeze({
    x: 0,
    y: mapTop,
    width: LOGICAL_WIDTH,
    height: Math.max(0, contentBottom - mapTop),
  });
  const panelWidth = LOGICAL_WIDTH - 32;
  const panelHeight = clamp(contentHeight * 0.2, 104, 148);
  const aiPanelRect: Rect = Object.freeze({
    x: 16,
    y: topStart + 12,
    width: panelWidth,
    height: panelHeight,
  });
  const playerPanelRect: Rect = Object.freeze({
    x: 16,
    y: contentBottom - panelHeight - 8,
    width: panelWidth,
    height: panelHeight,
  });
  const titleHeight = 108;
  const middleTop = aiPanelRect.y + aiPanelRect.height;
  const middleBottom = playerPanelRect.y;
  const titleWidth = 420;
  const titleRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - titleWidth) / 2,
    y: middleTop + Math.max(0, (middleBottom - middleTop - titleHeight) / 2),
    width: titleWidth,
    height: titleHeight,
  });
  return Object.freeze({
    topStart,
    bottom,
    logicalHeight,
    mapRect,
    aiPanelRect,
    playerPanelRect,
    titleRect,
    skipY: bottom - 8,
  });
}

export function computeMatchIntroCamera(
  layout: MatchIntroLayout,
  progress: number,
  reducedMotion: boolean,
): BattleMapCameraView {
  return computeBattleMapEntryCamera(
    layout.mapRect,
    reducedMotion ? 1 : clamp(progress, 0, 1),
  );
}

function drawMembers(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  panel: Rect,
  heading: string,
  members: readonly MatchLineupMember[],
): void {
  fillRoundedRect(
    context,
    panel.x,
    panel.y,
    panel.width,
    panel.height,
    8,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    panel.x,
    panel.y,
    panel.width,
    panel.height,
    8,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawText(context, heading, panel.x + 18, panel.y + 16, {
    size: Math.max(20, theme.typography.caption + 2),
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "top",
    family: "serif",
  });
  const rowTop = panel.y + panel.height * 0.32;
  const slotWidth = 108;
  const startX = panel.x + 54;
  const avatarRadius = Math.min(28, panel.height * 0.24);
  for (let index = 0; index < Math.min(3, members.length); index += 1) {
    const member = members[index];
    const cx = startX + index * slotWidth;
    const cy = rowTop + avatarRadius;
    fillCircle(context, cx, cy, avatarRadius, token(theme, "bg/raised2"));
    drawText(context, member.glyph || "字", cx, cy, {
      size: Math.max(22, theme.typography.h3 - 2),
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    drawText(context, member.name, cx, cy + avatarRadius + 6, {
      size: Math.max(16, theme.typography.caption - 2),
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "top",
    });
  }
}

export function drawMatchIntro(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: MatchIntroLayout,
  camera: BattleMapCameraView,
  members: MatchIntroMembers,
  progress: number,
  reducedMotion: boolean,
  layerAlpha = 1,
): void {
  const layer = clamp(layerAlpha, 0, 1);
  const baseAlpha = context.globalAlpha * layer;
  context.save();
  context.globalAlpha = baseAlpha;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();
  context.save();
  context.globalAlpha = baseAlpha;
  drawBattleMapCamera(context, theme, layout.mapRect, camera);
  context.restore();

  const fade = smoothstep(clamp(progress / 0.3, 0, 1));
  context.save();
  context.globalAlpha =
    baseAlpha * (reducedMotion ? Math.max(0.2, fade) : fade);
  drawMembers(context, theme, layout.aiPanelRect, MATCH_INTRO_AI_LABEL, members.ai);
  drawMembers(
    context,
    theme,
    layout.playerPanelRect,
    MATCH_INTRO_PLAYER_LABEL,
    members.player,
  );
  fillRoundedRect(
    context,
    layout.titleRect.x,
    layout.titleRect.y,
    layout.titleRect.width,
    layout.titleRect.height,
    8,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    layout.titleRect.x,
    layout.titleRect.y,
    layout.titleRect.width,
    layout.titleRect.height,
    8,
    token(theme, "decor/gold"),
    theme.stroke.l2,
  );
  drawText(
    context,
    MATCH_INTRO_TITLE,
    LOGICAL_WIDTH / 2,
    layout.titleRect.y + layout.titleRect.height / 2,
    {
      size: Math.max(38, theme.typography.h2 + 4),
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  context.restore();
  context.save();
  context.globalAlpha = baseAlpha;
  drawText(context, MATCH_INTRO_SKIP_LABEL, LOGICAL_WIDTH / 2, layout.skipY, {
    size: 20,
    color: LIGHT_TEXT_SOFT,
    align: "center",
    baseline: "bottom",
  });
  context.restore();
}
